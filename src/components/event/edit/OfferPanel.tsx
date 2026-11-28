import { useState, useEffect, useRef } from "react";
import { useNavigate } from "react-router";
import useSWR, { useSWRConfig } from "swr";
import { IconCopy, IconPlus } from "@tabler/icons-react";
import type { ColumnsType } from "antd/es/table";
import { apiErrorMessage } from "@/utils/apiError";
import { toNullable } from "@/utils/form";
import useUnsavedChangesGuard from "@/hooks/useUnsavedChangesGuard";
import {
  App,
  Button,
  Card,
  Col,
  Divider,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Row,
  Segmented,
  Select,
  Space,
  Switch,
  Tag,
  Typography,
} from "antd";
import { BenefitAPI, OfferAPI, offerSchema, toOfferInput } from "@/api/cms/offer";
import type { Benefit, Offer } from "@/types/participant";
import type { List } from "@/types/request";
import BenefitSelector from "@/components/benefit/BenefitSelector";
import DefaultContainer from "@/components/layout/Container";
import { IsoDateTimeInput, IsoDateTimeListInput } from "@/components/common/Fields";
import { toOptions } from "@/consts/labels";
import { publishStatusLabels } from "@/consts/publishStatus";
import type { PublishStatus } from "@/types/publishStatus";
import BenefitPanel from "./BenefitPanel";
import SortableTable from "./SortableTable";

const availability = { upcoming: "待售", onSale: "售卖中", soldOut: "售罄", ended: "已结束" };
const availabilityColors: Record<Offer["availability"], string> = {
  upcoming: "blue",
  onSale: "green",
  soldOut: "orange",
  ended: "default",
};
const currencies = [
  { value: "CNY", label: "人民币（CNY）" },
  { value: "HKD", label: "港币（HKD）" },
  { value: "TWD", label: "新台币（TWD）" },
  { value: "USD", label: "美元（USD）" },
  { value: "JPY", label: "日元（JPY）" },
  { value: "EUR", label: "欧元（EUR）" },
];

export default function EventOfferPanel({
  eventId,
  initialView = "offers",
}: {
  eventId: string;
  initialView?: "offers" | "benefits";
}) {
  const navigate = useNavigate();
  const [view, setView] = useState<"offers" | "benefits">(initialView);
  useEffect(() => {
    setView(initialView);
  }, [initialView]);

  const { data: offerCount } = useSWR<List<Offer>, Error>(["offer-total", eventId], () =>
    OfferAPI.list({ eventId, current: 1, pageSize: 1 }),
  );
  const { data: benefitCount } = useSWR<List<Benefit>, Error>(["benefit-total", eventId], () =>
    BenefitAPI.list({ eventId, current: 1, pageSize: 1 }),
  );

  const handleViewChange = (next: "offers" | "benefits") => {
    setView(next);
    const target = `/dashboard/event/${eventId}/${next}`;
    Promise.resolve(navigate(target, { replace: true })).catch(() => undefined);
  };

  return (
    <DefaultContainer className="space-y-4">
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Segmented<"offers" | "benefits">
          value={view}
          onChange={handleViewChange}
          options={[
            {
              value: "offers",
              label: `票档列表${offerCount ? ` (${offerCount.total})` : ""}`,
            },
            {
              value: "benefits",
              label: `票档权益库${benefitCount ? ` (${benefitCount.total})` : ""}`,
            },
          ]}
        />
      </Flex>

      {view === "benefits" ? (
        <BenefitPanel eventId={eventId} embedded />
      ) : (
        <OfferListView eventId={eventId} />
      )}
    </DefaultContainer>
  );
}

function OfferListView({ eventId }: { eventId: string }) {
  const [status, setStatus] = useState<Offer["availability"]>();
  const [publishStatus, setPublishStatus] = useState<PublishStatus>();
  const { message, modal } = App.useApp();
  const { mutate: mutateGlobal } = useSWRConfig();
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  useEffect(() => {
    setCurrent(1);
  }, [eventId, status, publishStatus]);
  const { data, isLoading, mutate } = useSWR<List<Offer>, Error>(
    ["offers", eventId, status, publishStatus, current, pageSize],
    () => OfferAPI.list({ current, pageSize, eventId, availability: status, publishStatus }),
    {
      onError: (error) => {
        message.error(apiErrorMessage(error));
      },
      shouldRetryOnError: false,
    },
  );
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState<Offer>();
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [openingId, setOpeningId] = useState<string>();
  const [sorting, setSorting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string>();
  const [publishingAll, setPublishingAll] = useState(false);
  const [form] = Form.useForm();
  const { confirmationModal } = useUnsavedChangesGuard({
    dirty: opened && (dirty || form.isFieldsTouched()),
    busy: saving || submitting.current,
  });

  const revalidateRelated = async () => {
    await Promise.all([
      mutate(),
      mutateGlobal(["offer-total", eventId]),
      mutateGlobal(["event-tab-summary", eventId]),
    ]);
  };

  const refresh = () => {
    mutate().catch((error: unknown) => {
      message.error(apiErrorMessage(error));
    });
  };

  const fill = (record?: Offer, duplicate = false) => {
    form.resetFields();
    const values = record
      ? {
          ...toOfferInput(record),
          name: duplicate ? `${record.name}（副本）` : record.name,
          publishStatus: duplicate ? ("draft" as const) : record.publishStatus,
          benefits: record.benefitLinks.map((v) => ({
            benefitId: v.benefitId,
            quantity: v.quantity,
            note: v.note,
          })),
        }
      : {
          eventId,
          availability: "upcoming" as const,
          publishStatus: "published" as const,
          currency: "CNY",
          sortOrder: data?.total ?? 0,
          price: null,
          admissionDates: [],
          benefits: [],
        };
    form.setFieldsValue(values);
    form.setFields(Object.keys(values).map((name) => ({ name, touched: false })));
    setEditing(duplicate ? undefined : record);
    setDirty(false);
  };

  const open = async (record?: Offer, duplicate = false) => {
    try {
      setOpeningId(record?.id);
      const needsTotal = (!record || duplicate) && (status || publishStatus || duplicate);
      const total = needsTotal
        ? (await OfferAPI.list({ eventId, current: 1, pageSize: 1 })).total
        : undefined;
      fill(record, duplicate);
      if (total !== undefined) form.setFieldValue("sortOrder", total);
      setOpened(true);
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setOpeningId(undefined);
    }
  };

  const close = () => {
    if (submitting.current) return;
    if (!dirty && !form.isFieldsTouched()) return setOpened(false);
    modal.confirm({
      title: "放弃未保存的修改？",
      okText: "放弃",
      okButtonProps: { danger: true },
      cancelText: "继续编辑",
      onOk: () => setOpened(false),
    });
  };

  const submit = async (values: Record<string, unknown>) => {
    if (submitting.current) return;
    const parsed = offerSchema.safeParse(toNullable(values));
    if (!parsed.success) {
      form.setFields(
        parsed.error.issues
          .filter((issue) => issue.path.length)
          .map((issue) => ({ name: issue.path as (string | number)[], errors: [issue.message] })),
      );
      message.error(parsed.error.issues[0]?.message ?? "请检查表单内容");
      return;
    }
    submitting.current = true;
    setSaving(true);
    try {
      await OfferAPI.save(editing?.id, parsed.data);
      await revalidateRelated();
      message.success(editing ? "已保存" : "已创建");
      setOpened(false);
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  const records = data?.records ?? [];
  const draftRecords = records.filter((item) => item.publishStatus === "draft");
  const canReorder = !status && !publishStatus;

  const handleReorder = async (next: Offer[]) => {
    const base = (current - 1) * pageSize;
    setSorting(true);
    try {
      for (const [index, record] of next.entries()) {
        if (record.sortOrder !== base + index) {
          await OfferAPI.save(record.id, { ...toOfferInput(record), sortOrder: base + index });
        }
      }
      message.success("排序已更新");
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setSorting(false);
      await revalidateRelated();
    }
  };

  const patchOfferInline = async (
    record: Offer,
    patch: Partial<Pick<Offer, "publishStatus" | "availability">>,
    successText: string,
  ) => {
    setUpdatingId(record.id);
    try {
      await OfferAPI.save(record.id, { ...toOfferInput(record), ...patch });
      message.success(successText);
      await revalidateRelated();
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setUpdatingId(undefined);
    }
  };

  const publishAllDrafts = async () => {
    setPublishingAll(true);
    try {
      const { records: allDrafts } = await OfferAPI.list({
        eventId,
        publishStatus: "draft",
        current: 1,
        pageSize: 100,
      });
      if (!allDrafts.length) {
        message.info("当前没有草稿票档");
        return;
      }
      for (const record of allDrafts) {
        await OfferAPI.save(record.id, { ...toOfferInput(record), publishStatus: "published" });
      }
      message.success(`已发布 ${allDrafts.length} 个草稿票档`);
      await revalidateRelated();
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setPublishingAll(false);
    }
  };

  const columns: ColumnsType<Offer> = [
    {
      title: "票档",
      dataIndex: "name",
      render: (name: string, record) => (
        <div>
          <Typography.Text strong>{name}</Typography.Text>
          {record.priceNote && (
            <Typography.Text type="secondary" style={{ display: "block", fontSize: 12 }}>
              {record.priceNote}
            </Typography.Text>
          )}
        </div>
      ),
    },
    {
      title: "价格",
      width: 120,
      render: (_, v) => (v.price == null ? "待公布" : `${v.price} ${v.currency}`),
    },
    {
      title: "售卖状态",
      key: "availability",
      width: 130,
      filters: Object.entries(availability).map(([value, text]) => ({ value, text })),
      filterMultiple: false,
      filteredValue: status ? [status] : null,
      render: (_, record) => (
        <Select<Offer["availability"]>
          size="small"
          variant="borderless"
          value={record.availability}
          loading={updatingId === record.id}
          disabled={updatingId === record.id}
          style={{ width: 104 }}
          popupMatchSelectWidth={false}
          options={Object.entries(availability).map(([value, label]) => ({
            value: value as Offer["availability"],
            label: <Tag color={availabilityColors[value as Offer["availability"]]}>{label}</Tag>,
          }))}
          labelRender={({ value }) => {
            const key = value as Offer["availability"];
            return <Tag color={availabilityColors[key]}>{availability[key]}</Tag>;
          }}
          onChange={(nextAvailability) => {
            patchOfferInline(
              record,
              { availability: nextAvailability },
              `售卖状态已改为${availability[nextAvailability]}`,
            ).catch((error: unknown) => message.error(apiErrorMessage(error)));
          }}
        />
      ),
    },
    {
      title: "发布状态",
      key: "publishStatus",
      width: 110,
      filters: Object.entries(publishStatusLabels).map(([value, text]) => ({ value, text })),
      filterMultiple: false,
      filteredValue: publishStatus ? [publishStatus] : null,
      render: (_, record) => (
        <Switch
          size="small"
          checked={record.publishStatus === "published"}
          loading={updatingId === record.id}
          checkedChildren="已发布"
          unCheckedChildren="草稿"
          onChange={(checked) => {
            patchOfferInline(
              record,
              { publishStatus: checked ? "published" : "draft" },
              checked ? "已发布" : "已设为草稿",
            ).catch((error: unknown) => message.error(apiErrorMessage(error)));
          }}
        />
      ),
    },
    {
      title: "包含权益",
      render: (_, v) =>
        v.benefitLinks.length ? (
          <Flex wrap gap={4}>
            {v.benefitLinks.map((link) => (
              <Tag key={link.benefitId} style={{ marginInlineEnd: 0 }}>
                {link.benefit?.name ?? "权益"}
                {link.quantity && link.quantity > 1 ? ` ×${link.quantity}` : ""}
              </Tag>
            ))}
          </Flex>
        ) : (
          "—"
        ),
    },
    {
      title: "操作",
      key: "actions",
      width: 200,
      render: (_, record) => (
        <Space size={6} wrap>
          <Button size="small" loading={openingId === record.id} onClick={() => void open(record)}>
            编辑
          </Button>
          <Button
            size="small"
            icon={<IconCopy size={13} />}
            loading={openingId === record.id}
            onClick={() => void open(record, true)}
          >
            复制
          </Button>
          <Button
            size="small"
            danger
            onClick={() =>
              modal.confirm({
                title: "确认删除这条票档？",
                content: "删除后将不再展示。",
                okButtonProps: { danger: true },
                onOk: async () => {
                  try {
                    await OfferAPI.delete(record.id);
                    message.success("已删除");
                    await revalidateRelated();
                  } catch (error) {
                    message.error(apiErrorMessage(error));
                    throw error;
                  }
                },
              })
            }
          >
            删除
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <div className="space-y-4">
      {confirmationModal}
      <Flex justify="flex-end" align="center" wrap gap={8}>
        {draftRecords.length > 0 && (
          <Button
            loading={publishingAll}
            onClick={() => {
              publishAllDrafts().catch((error: unknown) => message.error(apiErrorMessage(error)));
            }}
          >
            一键发布全部草稿
          </Button>
        )}
        <Button onClick={refresh}>刷新</Button>
        <Button type="primary" onClick={() => void open()}>
          新建票档
        </Button>
      </Flex>

      <SortableTable<Offer>
        sortable={canReorder}
        sortDisabled={sorting}
        onReorder={(next) => {
          handleReorder(next).catch((error: unknown) => message.error(apiErrorMessage(error)));
        }}
        columns={columns}
        dataSource={records}
        loading={isLoading || sorting}
        scroll={{ x: "max-content" }}
        onChange={(_pagination, values, _sorter, extra) => {
          if (extra.action !== "filter") return;
          setStatus(values.availability?.[0] as Offer["availability"] | undefined);
          setPublishStatus(values.publishStatus?.[0] as PublishStatus | undefined);
        }}
        pagination={{
          current,
          pageSize,
          total: data?.total,
          showSizeChanger: true,
          onChange: (page, size) => {
            setCurrent(page);
            setPageSize(size);
          },
        }}
      />

      <Drawer
        title={editing ? "编辑票档" : "新建票档"}
        open={opened}
        onClose={close}
        size={680}
        destroyOnHidden
        footer={
          <Flex justify="flex-end" gap={8}>
            <Button onClick={close} disabled={saving}>
              取消
            </Button>
            <Button type="primary" loading={saving} onClick={() => form.submit()}>
              {editing ? "保存" : "创建"}
            </Button>
          </Flex>
        }
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values: Record<string, unknown>) => {
            submit(values).catch((error: unknown) => message.error(apiErrorMessage(error)));
          }}
          onValuesChange={() => setDirty(true)}
          scrollToFirstError
        >
          <OfferFields eventId={eventId} showPublishStatus />
        </Form>
      </Drawer>
    </div>
  );
}

export function OfferFields({
  eventId,
  showPublishStatus = false,
}: {
  eventId: string;
  showPublishStatus?: boolean;
}) {
  const { message } = App.useApp();
  const { mutate: mutateGlobal } = useSWRConfig();
  const [quickBenefitName, setQuickBenefitName] = useState("");
  const [creatingBenefit, setCreatingBenefit] = useState(false);

  const handleBenefitsError = (error: Error) => {
    message.error(apiErrorMessage(error, "权益加载失败，请刷新后重试"));
  };
  const { data, error, isValidating, mutate } = useSWR<List<Benefit>, Error>(
    ["offer-benefit-options", eventId],
    () => BenefitAPI.list({ eventId, current: 1, pageSize: 100 }),
    { onError: handleBenefitsError, shouldRetryOnError: false },
  );

  const handleQuickCreateBenefit = async (
    addBenefit: (value: { benefitId: string; quantity: number }) => void,
  ) => {
    const trimmed = quickBenefitName.trim();
    if (!trimmed || creatingBenefit) return;
    setCreatingBenefit(true);
    try {
      const created = await BenefitAPI.save(undefined, {
        eventId,
        name: trimmed,
        publishStatus: "published",
        sortOrder: data?.total ?? 0,
      });
      await Promise.all([
        mutate(),
        mutateGlobal(["benefit-total", eventId]),
        mutateGlobal(
          (key: unknown) => Array.isArray(key) && key[0] === "benefits" && key[1] === eventId,
        ),
      ]);
      addBenefit({ benefitId: created.id, quantity: 1 });
      setQuickBenefitName("");
      message.success(`已创建并添加权益“${created.name}”`);
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setCreatingBenefit(false);
    }
  };

  return (
    <>
      <Form.Item name="eventId" hidden>
        <Input />
      </Form.Item>
      <Form.Item name="sortOrder" hidden>
        <InputNumber />
      </Form.Item>
      <Row gutter={16}>
        <Col xs={24} sm={showPublishStatus ? 14 : 24}>
          <Form.Item
            label="票档名称"
            name="name"
            rules={[{ required: true, message: "请填写票档名称" }]}
          >
            <Input placeholder="例如 普通票、赞助票" />
          </Form.Item>
        </Col>
        {showPublishStatus && (
          <Col xs={24} sm={10}>
            <Form.Item
              label="发布状态"
              name="publishStatus"
              rules={[{ required: true, message: "请选择发布状态" }]}
            >
              <Select options={toOptions(publishStatusLabels)} />
            </Form.Item>
          </Col>
        )}
      </Row>
      <Row gutter={16}>
        <Col xs={24} sm={12}>
          <Form.Item label="价格">
            <Space.Compact block>
              <Form.Item
                name="currency"
                noStyle
                rules={[{ required: true, message: "请选择币种" }]}
              >
                <Select
                  placeholder="选择币种"
                  style={{ width: 148, flexShrink: 0 }}
                  options={currencies}
                />
              </Form.Item>
              <Form.Item name="price" noStyle>
                <InputNumber min={0} style={{ width: "100%", minWidth: 0 }} placeholder="待公布" />
              </Form.Item>
            </Space.Compact>
          </Form.Item>
        </Col>
        <Col xs={24} sm={12}>
          <Form.Item
            label="售卖状态"
            name="availability"
            rules={[{ required: true, message: "请选择售卖状态" }]}
          >
            <Select placeholder="选择售卖状态" options={toOptions(availability)} />
          </Form.Item>
        </Col>
      </Row>
      <Form.Item label="价格说明" name="priceNote">
        <Input placeholder="例如 早鸟价，限前 100 名" />
      </Form.Item>
      <Form.Item label="描述" name="description">
        <Input.TextArea autoSize={{ minRows: 2 }} placeholder="选填，补充票档说明" />
      </Form.Item>

      <Divider titlePlacement="start">售票与入场时间</Divider>
      <Row gutter={16}>
        <Col xs={24} sm={12}>
          <Form.Item label="开始售票" name="saleStartAt">
            <IsoDateTimeInput />
          </Form.Item>
        </Col>
        <Col xs={24} sm={12}>
          <Form.Item label="结束售票" name="saleEndAt">
            <IsoDateTimeInput />
          </Form.Item>
        </Col>
      </Row>
      <Form.Item label="可入场时间" name="admissionDates" extra="留空表示不限入场时间">
        <IsoDateTimeListInput />
      </Form.Item>

      <Divider titlePlacement="start">包含的权益</Divider>
      {error && (
        <Button
          className="mb-2"
          loading={isValidating}
          onClick={() => {
            mutate().catch((error: unknown) => message.error(apiErrorMessage(error)));
          }}
        >
          重试加载权益
        </Button>
      )}
      <Form.List name="benefits">
        {(fields, { add, remove }) => (
          <div className="space-y-2">
            {fields.map((field) => (
              <Card key={field.key} size="small">
                <Flex gap={8} wrap align="start">
                  <Form.Item
                    name={[field.name, "benefitId"]}
                    rules={[{ required: true, message: "请选择权益" }]}
                    style={{ flex: 1, minWidth: 200, marginBottom: 0 }}
                  >
                    <BenefitSelector eventId={eventId} />
                  </Form.Item>
                  <Form.Item name={[field.name, "quantity"]} style={{ marginBottom: 0 }}>
                    <InputNumber min={1} precision={0} prefix="×" style={{ width: 96 }} />
                  </Form.Item>
                  <Button danger type="text" onClick={() => remove(field.name)}>
                    移除
                  </Button>
                </Flex>
                <Form.Item name={[field.name, "note"]} style={{ marginBottom: 0, marginTop: 8 }}>
                  <Input placeholder="备注（可选）" />
                </Form.Item>
              </Card>
            ))}
            <Button
              type="dashed"
              block
              disabled={!data?.records.length}
              onClick={() => add({ quantity: 1 })}
            >
              {data?.records.length ? "从权益库添加" : "权益库暂无权益，可在下方直接快速新建"}
            </Button>
            <Space.Compact block style={{ marginTop: 8 }}>
              <Input
                value={quickBenefitName}
                placeholder="找不到权益？输入名称快速新建并添加到此票档"
                disabled={creatingBenefit}
                onChange={(event) => setQuickBenefitName(event.target.value)}
                onPressEnter={(event) => {
                  event.preventDefault();
                  void handleQuickCreateBenefit(add);
                }}
              />
              <Button
                icon={<IconPlus size={14} />}
                loading={creatingBenefit}
                disabled={!quickBenefitName.trim()}
                onClick={() => void handleQuickCreateBenefit(add)}
              >
                新建并添加
              </Button>
            </Space.Compact>
          </div>
        )}
      </Form.List>
    </>
  );
}
