import { apiErrorMessage } from "@/utils/apiError";
import { useMatch, useNavigate, useParams, useSearchParams } from "react-router";
import { lazy, Suspense, useState } from "react";
import useSWR from "swr";
import { IconArrowLeft } from "@tabler/icons-react";
import { pickBy } from "es-toolkit";
import dayjs from "dayjs";
import {
  Alert,
  Badge,
  Button,
  Divider,
  Typography,
  Flex,
  App,
  Form,
  Space,
  Spin,
  Tabs,
  Tag,
} from "antd";
import { Region } from "@/types/region";
import { EditEventApiBody, EventAPI } from "@/api/cms/event";
import { OfferAPI } from "@/api/cms/offer";
import { ParticipantAPI } from "@/api/cms/participant";
import DefaultContainer from "@/components/layout/Container";
import useUnsavedChangesGuard from "@/hooks/useUnsavedChangesGuard";
import { useZodValidateData as validateData } from "@/utils/form";
import EventVisibility from "@/components/event/EventVisibility";
import LoadError from "@/components/layout/LoadError";
import useAuthStore from "@/stores/auth";
import { isAdmin } from "@/utils/permissions";

import BasicInfo from "./components/BasicInfo";
import GeographicInfo from "./components/GeographicInfo";
import EventAdditionalInfo from "./components/EventAdditionalInfo";
import EventSources from "./components/EventSources";
import TicketChannels from "./components/TicketChannels";
import EventMedia from "./components/EventMedia";

import "dayjs/locale/zh-cn";

import {
  type EditableEvent,
  type EventItem,
  EventStatus,
  EventType,
  EventScale,
  EventLocationType,
} from "@/types/event";

dayjs.locale("zh-cn");

const { Title } = Typography;

const OfferPanel = lazy(() => import("@/components/event/edit/OfferPanel"));
const ParticipantPanel = lazy(() => import("@/components/event/edit/ParticipantPanel"));
const ParticipantEditor = lazy(() => import("@/components/event/edit/ParticipantEditor"));
const PosterRecognitionPanel = lazy(() => import("@/components/event/edit/PosterRecognitionPanel"));

export default function EventEditPage() {
  const { eventId, participantId } = useParams();
  const [searchParams] = useSearchParams();
  const copyFrom = !eventId ? searchParams.get("copyFrom")?.trim() || undefined : undefined;
  const sectionMatch = useMatch("/dashboard/event/:eventId/:section/*");
  const section = sectionMatch?.params.section ?? "basic";
  const navigate = useNavigate();
  const { message } = App.useApp();
  const admin = isAdmin(useAuthStore((state) => state.user?.role));
  const {
    data: event,
    error,
    mutate,
  } = useSWR<EventItem, Error>(
    eventId ? ["event-detail", eventId] : null,
    () => EventAPI.getEventDetail({ id: eventId! }),
    { revalidateOnFocus: false, revalidateOnReconnect: false },
  );
  const {
    data: copySource,
    error: copyError,
    isLoading: copyLoading,
  } = useSWR<EventItem, Error>(
    copyFrom ? ["event-copy-source", copyFrom] : null,
    () => EventAPI.getEventDetail({ id: copyFrom! }, { includeMedia: false }),
    { revalidateOnFocus: false, revalidateOnReconnect: false, shouldRetryOnError: false },
  );
  const { data: tabSummary } = useSWR(
    admin && eventId ? ["event-tab-summary", eventId] : null,
    async ([, id]: [string, string]) => {
      const [offers, draftOffers, participants, draftParticipants] = await Promise.all([
        OfferAPI.list({ eventId: id, current: 1, pageSize: 1 }),
        OfferAPI.list({ eventId: id, publishStatus: "draft", current: 1, pageSize: 1 }),
        ParticipantAPI.list({ eventId: id, current: 1, pageSize: 1 }),
        ParticipantAPI.list({ eventId: id, publishStatus: "draft", current: 1, pageSize: 1 }),
      ]);
      return {
        offerTotal: offers.total,
        offerDrafts: draftOffers.total,
        participantTotal: participants.total,
        participantDrafts: draftParticipants.total,
      };
    },
    { revalidateOnFocus: false },
  );
  const reloadEvent = async () => {
    const refreshed = await EventAPI.getEventDetail({ id: eventId! });
    await mutate(refreshed, { revalidate: false });
    return refreshed;
  };
  const loading = (
    <DefaultContainer>
      <Flex justify="center" align="center">
        <Spin aria-label="正在加载编辑内容" />
      </Flex>
    </DefaultContainer>
  );

  if (error) return <LoadError />;

  if (!eventId) {
    return (
      <div className="space-y-4">
        <DefaultContainer className="sticky top-0 z-20">
          <Flex align="center" gap={12} wrap>
            <Title level={3} className="m-0">
              新建展会
            </Title>
            {copySource && (
              <Typography.Text type="secondary">基于「{copySource.name}」预填</Typography.Text>
            )}
          </Flex>
        </DefaultContainer>
        {copyFrom && copyLoading ? (
          loading
        ) : (
          <DefaultContainer>
            {copyFrom && copyError && (
              <Alert
                className="mb-4"
                type="warning"
                showIcon
                title={`无法读取原活动信息（${apiErrorMessage(copyError)}），已切换为空白表单。`}
              />
            )}
            <EventEditorContent
              key={copySource ? `copy-${copySource.id}` : "create"}
              template={copySource}
            />
          </DefaultContainer>
        )}
      </div>
    );
  }

  const basePath = `/dashboard/event/${eventId}`;

  return (
    <div className="space-y-4">
      <DefaultContainer className="sticky top-0 z-20">
        <Flex justify="space-between" align="center" wrap gap={12}>
          <Space align="center">
            <Button
              type="text"
              aria-label="返回展会列表"
              icon={<IconArrowLeft size={18} />}
              onClick={() => {
                Promise.resolve(navigate("/dashboard/event")).catch((error: unknown) => {
                  message.error(apiErrorMessage(error));
                });
              }}
            />
            <div className="flex flex-col">
              <Space size={8} align="center">
                <Title level={3} className="m-0">
                  {event?.name ?? "编辑展会"}
                </Title>
                {event && (
                  <Tag color={event.isSuspended ? "red" : event.isPublished ? "green" : "default"}>
                    {event.isSuspended ? "平台暂停" : event.isPublished ? "已发布" : "已下架"}
                  </Tag>
                )}
              </Space>
              {event && (event.organizers.length > 0 || event.startAt) && (
                <Space size={12} wrap>
                  {event.organizers.length > 0 && (
                    <Typography.Text type="secondary">
                      {event.organizers.map(({ organization }) => organization.name).join("、")}
                    </Typography.Text>
                  )}
                  {event.startAt && (
                    <Typography.Text type="secondary">
                      {dayjs(event.startAt).format("YYYY年M月D日")}
                      {event.endAt ? ` 至 ${dayjs(event.endAt).format("M月D日")}` : ""}
                    </Typography.Text>
                  )}
                </Space>
              )}
            </div>
          </Space>
          {event && (
            <EventVisibility
              event={event}
              onChange={() => {
                reloadEvent().catch((error: unknown) => message.error(apiErrorMessage(error)));
              }}
            />
          )}
        </Flex>
      </DefaultContainer>
      {admin && (
        <nav aria-label="展会编辑导航">
          <Tabs
            activeKey={
              section === "basic"
                ? basePath
                : section === "benefits"
                  ? `${basePath}/offers`
                  : `${basePath}/${section}`
            }
            className="[&_.ant-tabs-nav]:mb-0 [&_.ant-tabs-nav::before]:border-b-0"
            items={[
              { key: basePath, label: "基础资料" },
              {
                key: `${basePath}/offers`,
                label: (
                  <Space size={6}>
                    <span>票务{tabSummary ? ` (${tabSummary.offerTotal})` : ""}</span>
                    {tabSummary && tabSummary.offerDrafts > 0 && (
                      <Badge
                        color="orange"
                        title={`有 ${tabSummary.offerDrafts} 个草稿票档待发布`}
                      />
                    )}
                  </Space>
                ),
              },
              {
                key: `${basePath}/participants`,
                label: (
                  <Space size={6}>
                    <span>参加者{tabSummary ? ` (${tabSummary.participantTotal})` : ""}</span>
                    {tabSummary && tabSummary.participantDrafts > 0 && (
                      <Badge
                        color="orange"
                        title={`有 ${tabSummary.participantDrafts} 位草稿参加者待发布`}
                      />
                    )}
                  </Space>
                ),
              },
              {
                key: `${basePath}/poster-recognition`,
                label: `识别海报${event ? ` (${event.poster.length})` : ""}`,
              },
            ]}
            onChange={(path) => {
              Promise.resolve(navigate(path)).catch((error: unknown) => {
                message.error(apiErrorMessage(error));
              });
            }}
          />
        </nav>
      )}
      {event ? (
        <Suspense key={eventId} fallback={loading}>
          {section === "offers" || section === "benefits" ? (
            <OfferPanel
              eventId={eventId}
              initialView={section === "benefits" ? "benefits" : "offers"}
            />
          ) : section === "poster-recognition" ? (
            <PosterRecognitionPanel event={event} />
          ) : section === "participants" ? (
            participantId ? (
              <ParticipantEditor eventId={eventId} participantId={participantId} />
            ) : (
              <ParticipantPanel eventId={eventId} />
            )
          ) : (
            <DefaultContainer>
              <EventEditorContent event={event} onSaved={reloadEvent} />
            </DefaultContainer>
          )}
        </Suspense>
      ) : (
        loading
      )}
    </div>
  );
}

function EventEditorContent({
  event,
  onSaved,
  template,
}:
  | { event: EventItem; onSaved: () => Promise<EventItem>; template?: never }
  | { event?: undefined; onSaved?: never; template?: EventItem }) {
  const navigate = useNavigate();
  const { message, modal } = App.useApp();
  const cleanedEvent = event ? pickBy(event, (v) => v !== "" && v != null) : {};
  const source = event ?? template;

  const [selectedRegion, setSelectedRegion] = useState<Region | undefined>(
    source?.region ?? undefined,
  );

  const defaultStartAt = new Date(new Date().setHours(10, 0, 0, 0)).toISOString();
  const defaultEndAt = new Date(new Date().setHours(18, 0, 0, 0)).toISOString();

  const [form] = Form.useForm();

  const initialValues = {
    name: cleanedEvent.name,
    startAt: cleanedEvent.startAt
      ? dayjs(cleanedEvent.startAt)
      : event
        ? null
        : dayjs(defaultStartAt),
    endAt: cleanedEvent.endAt ? dayjs(cleanedEvent.endAt) : event ? null : dayjs(defaultEndAt),
    placeId: event ? cleanedEvent.placeId : (template?.placeId ?? undefined),
    locationNotes: cleanedEvent.locationNotes,
    regionId: event ? cleanedEvent.regionId : (template?.regionId ?? undefined),
    features: cleanedEvent.features || [],
    cover: cleanedEvent.cover || null,
    poster: cleanedEvent.poster || [],
    organizations:
      source?.organizers?.map(({ organization, isPrimary }) => ({
        id: organization.id,
        isPrimary,
      })) ?? [],
    detail: cleanedEvent.detail,
    status: cleanedEvent.status || EventStatus.EventScheduled,
    type: source?.type || EventType.AllInCon,
    scale: source?.scale || EventScale.Cosy,
    locationType: source?.locationType || EventLocationType.Hotel,
    sources: cleanedEvent.sources || [],
    ticketChannels: cleanedEvent.ticketChannels || [],
    extra: cleanedEvent.extra || {},
  };

  const [saving, setSaving] = useState(false);
  const [mediaUploading, setMediaUploading] = useState(false);
  const [dirty, setDirty] = useState(false);
  Form.useWatch([], form);
  const { allowNavigation, clearAllowedNavigation, confirmationModal } = useUnsavedChangesGuard({
    dirty: dirty || form.isFieldsTouched(),
    busy: saving || mediaUploading,
  });
  const onSubmit = async (value: EditableEvent) => {
    if (saving) return;
    setSaving(true);
    try {
      if (event) {
        await EventAPI.updateEvent(event.id, value);
        const refreshed = await onSaved();
        form.setFieldValue("features", refreshed.features);
        form.setFields(form.getFieldsError().map(({ name }) => ({ name, touched: false })));
        setDirty(false);
        message.success("已保存");
      } else {
        const res = await EventAPI.createEvent(value);
        message.success("活动已创建");
        const destination = `/dashboard/event/${res.id}`;
        allowNavigation(destination);
        await navigate(destination);
      }
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      clearAllowedNavigation();
      setSaving(false);
    }
  };

  const handleFinish = (value: typeof initialValues) => {
    if (mediaUploading) {
      message.warning("请等待图片上传完成后再保存");
      return;
    }
    const processedValues = validateData(
      {
        ...value,
        startAt: value.startAt instanceof dayjs ? value.startAt.toISOString() : value.startAt,
        endAt: value.endAt instanceof dayjs ? value.endAt.toISOString() : value.endAt,
        features: (value.features || []).map((feature) => {
          const original = event?.features.find((item) => item.id === feature.id);
          return feature.id && (feature.isPublic || original?.name === feature.name)
            ? { id: feature.id }
            : { name: feature.name };
        }),
      },
      EditEventApiBody,
    );

    if (processedValues.errors.length > 0) {
      modal.warning({
        title: "接口数据校验失败",
        content: processedValues.prettyErrors,
      });
      return;
    }
    if (processedValues.values) {
      onSubmit(processedValues.values).catch((error: unknown) => {
        message.error(apiErrorMessage(error));
      });
    }
    return;
  };

  return (
    <Form
      form={form}
      onFinish={handleFinish}
      onValuesChange={() => setDirty(true)}
      layout="vertical"
      initialValues={initialValues}
    >
      {confirmationModal}
      <BasicInfo organizations={source?.organizers.map(({ organization }) => organization) ?? []} />

      <Divider dashed size="small" />

      <GeographicInfo
        form={form}
        event={event}
        initialPlace={template?.place}
        selectedRegion={selectedRegion}
        setSelectedRegion={setSelectedRegion}
      />

      <Divider dashed size="small" />

      <EventAdditionalInfo />

      <Divider dashed size="small" />

      <EventSources form={form} />

      <Divider dashed size="small" />

      <TicketChannels form={form} />

      <Divider dashed size="small" />

      <EventMedia disabled={saving} onBusyChange={setMediaUploading} />

      <Flex justify="flex-end" style={{ marginTop: 16 }}>
        <Button type="primary" htmlType="submit" loading={saving} disabled={mediaUploading}>
          {event?.id ? "保存" : "创建活动"}
        </Button>
      </Flex>
    </Form>
  );
}
