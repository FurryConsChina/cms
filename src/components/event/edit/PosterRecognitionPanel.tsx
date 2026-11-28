import { useEffect, useMemo, useRef, useState } from "react";
import { uniqBy } from "es-toolkit";
import {
  IconCheck,
  IconCopy,
  IconFocus2,
  IconPlayerPlay,
  IconSettings,
  IconSparkles,
  IconX,
} from "@tabler/icons-react";
import {
  Alert,
  App,
  AutoComplete,
  Button,
  Card,
  Checkbox,
  Divider,
  Drawer,
  Empty,
  Flex,
  Form,
  Image,
  Input,
  Modal,
  Select,
  Space,
  Tag,
  Typography,
  theme,
} from "antd";
import useSWR, { useSWRConfig } from "swr";
import { BenefitAPI, OfferAPI, offerSchema } from "@/api/cms/offer";
import { ParticipantAPI, participantSchema } from "@/api/cms/participant";
import DefaultContainer from "@/components/layout/Container";
import useMediaBusy from "@/components/media/useMediaBusy";
import { publishStatusLabels } from "@/consts/publishStatus";
import useUnsavedChangesGuard from "@/hooks/useUnsavedChangesGuard";
import type { EventItem } from "@/types/event";
import type { MediaBinding } from "@/types/media";
import type { Benefit, Offer, Participant } from "@/types/participant";
import type { PublishStatus } from "@/types/publishStatus";
import type { List } from "@/types/request";
import { apiErrorMessage } from "@/utils/apiError";
import { toNullable } from "@/utils/form";
import { imageUrl } from "@/utils/imageLoader";
import { OfferFields } from "./OfferPanel";
import ParticipantFields from "./ParticipantFields";
import PosterRegionViewer, { type RegionOverlayItem } from "./PosterRegionViewer";
import {
  listModels,
  modelEndpoint,
  recognizePoster,
  type LocalModelSettings,
  type PosterRecognitionResult,
  type RecognizedOffer,
  type RecognizedOfferBenefit,
  type RecognizedParticipant,
} from "./posterRecognition";

const normalizeBenefitName = (name: string) => name.trim().toLowerCase();

const formatRecognizedBenefit = (benefit: RecognizedOfferBenefit) => {
  const qty = benefit.quantity && benefit.quantity > 1 ? ` ×${benefit.quantity}` : "";
  const note = benefit.note ? `（${benefit.note}）` : "";
  return `${benefit.name}${qty}${note}`;
};

const settingsKey = "poster-recognition-model";
const recognitionTimeoutMs = 5 * 60 * 1000;
const defaultSettings = { baseUrl: "http://127.0.0.1:3425", model: "codex/gpt-6-astra" };

function sessionStateKey(eventId: string) {
  return `poster-recognition-state:${eventId}`;
}

interface PersistedRecognitionState {
  result: PosterRecognitionResult;
  createdIds: string[];
  recognizedAssetIds: string[];
  hasRecognized: boolean;
}

function loadSessionState(eventId: string): PersistedRecognitionState {
  try {
    const raw = sessionStorage.getItem(sessionStateKey(eventId));
    if (!raw) {
      return {
        result: { offers: [], participants: [] },
        createdIds: [],
        recognizedAssetIds: [],
        hasRecognized: false,
      };
    }
    const parsed = JSON.parse(raw) as Partial<PersistedRecognitionState>;
    return {
      result: {
        offers: Array.isArray(parsed.result?.offers)
          ? parsed.result.offers.map((offer) => ({
              ...offer,
              benefits: Array.isArray(offer.benefits) ? offer.benefits : [],
            }))
          : [],
        participants: Array.isArray(parsed.result?.participants) ? parsed.result.participants : [],
      },
      createdIds: Array.isArray(parsed.createdIds) ? parsed.createdIds : [],
      recognizedAssetIds: Array.isArray(parsed.recognizedAssetIds) ? parsed.recognizedAssetIds : [],
      hasRecognized: Boolean(parsed.hasRecognized),
    };
  } catch {
    return {
      result: { offers: [], participants: [] },
      createdIds: [],
      recognizedAssetIds: [],
      hasRecognized: false,
    };
  }
}

function initialSettings(): LocalModelSettings {
  try {
    const value: unknown = JSON.parse(localStorage.getItem(settingsKey) ?? "null");
    if (value && typeof value === "object" && "baseUrl" in value && "model" in value) {
      const { baseUrl, model } = value;
      const token = "token" in value && typeof value.token === "string" ? value.token : "";
      if (typeof baseUrl === "string" && typeof model === "string")
        return { baseUrl, model, token };
    }
  } catch {
    // 浏览器不允许存储时仍可使用默认配置。
  }
  return { ...defaultSettings, token: "" };
}

type Selection =
  | { kind: "offer"; value: RecognizedOffer }
  | { kind: "participant"; value: RecognizedParticipant };

type FocusedItem =
  | { kind: "offer"; value: RecognizedOffer }
  | { kind: "participant"; value: RecognizedParticipant };

const participantRoles = { guest: "嘉宾", exhibitor: "展商", sponsor: "赞助商", media: "媒体" };

export default function PosterRecognitionPanel({ event }: { event: EventItem }) {
  const { message, modal } = App.useApp();
  const { token } = theme.useToken();
  const { mutate } = useSWRConfig();

  const [settings, setSettings] = useState(initialSettings);
  const [settingsDraft, setSettingsDraft] = useState(settings);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [models, setModels] = useState<string[]>([]);
  const [modelsLoading, setModelsLoading] = useState(false);
  const [modelsError, setModelsError] = useState("");
  const [modelRefresh, setModelRefresh] = useState(0);

  const images = useMemo(
    () =>
      uniqBy(
        event.poster
          .map((media, index) => ({
            ...media,
            label: media.title || `详情海报 ${index + 1}`,
          }))
          .filter((media) => media.url),
        (media) => media.mediaAssetId,
      ),
    [event.poster],
  );

  const initialPersisted = useMemo(() => loadSessionState(event.id), [event.id]);
  const [result, setResult] = useState<PosterRecognitionResult>(initialPersisted.result);
  const [createdIds, setCreatedIds] = useState<string[]>(initialPersisted.createdIds);
  const [recognizedAssetIds, setRecognizedAssetIds] = useState<string[]>(
    initialPersisted.recognizedAssetIds,
  );
  const [hasRecognized, setHasRecognized] = useState<boolean>(initialPersisted.hasRecognized);

  // 加载现有票档、权益与参加者，用于在识别结果中标出潜在重复项并自动匹配权益。
  const { data: existingOffers } = useSWR<List<Offer>, Error>(
    ["recognition-existing-offers", event.id],
    () => OfferAPI.list({ eventId: event.id, current: 1, pageSize: 100 }),
  );
  const { data: existingBenefits } = useSWR<List<Benefit>, Error>(
    ["recognition-existing-benefits", event.id],
    () => BenefitAPI.list({ eventId: event.id, current: 1, pageSize: 100 }),
  );
  const { data: existingParticipants } = useSWR<List<Participant>, Error>(
    ["recognition-existing-participants", event.id],
    () => ParticipantAPI.list({ eventId: event.id, current: 1, pageSize: 100 }),
  );

  const existingOfferNames = useMemo(
    () => new Set((existingOffers?.records ?? []).map((item) => item.name.trim().toLowerCase())),
    [existingOffers],
  );
  const existingBenefitByName = useMemo(() => {
    const map = new Map<string, Benefit>();
    for (const item of existingBenefits?.records ?? []) {
      const key = normalizeBenefitName(item.name);
      if (key && !map.has(key)) map.set(key, item);
    }
    return map;
  }, [existingBenefits]);
  const existingParticipantNames = useMemo(
    () =>
      new Set(
        (existingParticipants?.records ?? [])
          .map((item) => (item.profile?.name || item.organization?.name || "").trim().toLowerCase())
          .filter(Boolean),
      ),
    [existingParticipants],
  );

  const [selectedOfferIds, setSelectedOfferIds] = useState<string[]>([]);
  const [batchPublishStatus, setBatchPublishStatus] = useState<PublishStatus>("published");
  const [batchCreating, setBatchCreating] = useState(false);
  const [creatingOfferBenefits, setCreatingOfferBenefits] = useState(false);

  const [focusedId, setFocusedId] = useState<string>();
  const [recognizingImage, setRecognizingImage] = useState<string>();
  const [batchProgress, setBatchProgress] = useState<{ current: number; total: number }>();
  const recognitionRef = useRef<AbortController | null>(null);
  const recognitionTimerRef = useRef<number | undefined>(undefined);
  const batchCanceledRef = useRef(false);
  const recognizing = !!recognizingImage;

  const [openingId, setOpeningId] = useState<string>();
  const [selection, setSelection] = useState<Selection>();
  const [copiedName, setCopiedName] = useState<string>();
  const copyTimerRef = useRef<number | undefined>(undefined);
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [form] = Form.useForm();
  const { busy: mediaBusy, onBusyChange } = useMediaBusy();
  const { confirmationModal } = useUnsavedChangesGuard({
    dirty: !!selection && (dirty || form.isFieldsTouched()),
    busy: saving || submitting.current || mediaBusy || !!openingId || recognizing || batchCreating,
  });

  useEffect(() => {
    const next = loadSessionState(event.id);
    setResult(next.result);
    setCreatedIds(next.createdIds);
    setRecognizedAssetIds(next.recognizedAssetIds);
    setHasRecognized(next.hasRecognized);
    setSelectedOfferIds([]);
    setFocusedId(undefined);
  }, [event.id]);

  useEffect(() => {
    try {
      const payload: PersistedRecognitionState = {
        result,
        createdIds,
        recognizedAssetIds,
        hasRecognized,
      };
      sessionStorage.setItem(sessionStateKey(event.id), JSON.stringify(payload));
    } catch {
      // sessionStorage 不可用时静默降级为内存状态。
    }
  }, [event.id, result, createdIds, recognizedAssetIds, hasRecognized]);

  useEffect(() => {
    return () => {
      batchCanceledRef.current = true;
      const controller = recognitionRef.current;
      recognitionRef.current = null;
      window.clearTimeout(recognitionTimerRef.current);
      recognitionTimerRef.current = undefined;
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = undefined;
      controller?.abort();
    };
  }, []);

  const { baseUrl: draftBaseUrl, token: draftToken } = settingsDraft;
  useEffect(() => {
    if (!settingsOpen) return;
    const controller = new AbortController();
    setModels([]);
    setModelsError("");
    setModelsLoading(true);
    const timer = window.setTimeout(() => {
      listModels({ baseUrl: draftBaseUrl, token: draftToken }, controller.signal)
        .then((items) => {
          if (!controller.signal.aborted) setModels(items);
        })
        .catch((error: unknown) => {
          if (!controller.signal.aborted) setModelsError(apiErrorMessage(error));
        })
        .finally(() => {
          if (!controller.signal.aborted) setModelsLoading(false);
        });
    }, 400);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [settingsOpen, draftBaseUrl, draftToken, modelRefresh]);

  const allItems: FocusedItem[] = useMemo(
    () => [
      ...result.offers.map((value) => ({ kind: "offer" as const, value })),
      ...result.participants.map((value) => ({ kind: "participant" as const, value })),
    ],
    [result],
  );

  const focusedItem: FocusedItem | undefined = useMemo(() => {
    if (!allItems.length) return undefined;
    if (focusedId) {
      const found = allItems.find((item) => item.value.id === focusedId);
      if (found) return found;
    }
    return allItems.find((item) => item.value.sourceRegion) ?? allItems[0];
  }, [allItems, focusedId]);

  const focusedPosterOverlays: RegionOverlayItem[] = useMemo(() => {
    if (!focusedItem) return [];
    const targetAssetId = focusedItem.value.sourceMediaAssetId;
    return allItems
      .filter((item) => item.value.sourceMediaAssetId === targetAssetId && item.value.sourceRegion)
      .map((item) => ({
        id: item.value.id,
        label: `${item.kind === "offer" ? "票档" : "参与者"}：${item.value.name}`,
        region: item.value.sourceRegion!,
        active: item.value.id === focusedItem.value.id,
        onSelect: () => setFocusedId(item.value.id),
      }));
  }, [allItems, focusedItem]);

  const showAllModels = models.some((model) => model === settingsDraft.model);
  const modelOptions = showAllModels
    ? models
    : models.filter((model) => model.toLowerCase().includes(settingsDraft.model.toLowerCase()));
  const currentModelOptions = modelOptions.length ? modelOptions : models;

  const openSettings = () => {
    setSettingsDraft(settings);
    setSettingsOpen(true);
  };

  const saveSettings = () => {
    try {
      modelEndpoint(settingsDraft.baseUrl);
      if (!settingsDraft.model.trim()) throw new Error("请填写模型名称。");
      const next = {
        baseUrl: settingsDraft.baseUrl.trim(),
        model: settingsDraft.model.trim(),
        token: settingsDraft.token.trim(),
      };
      try {
        localStorage.setItem(settingsKey, JSON.stringify(next));
      } catch {
        message.error("保存失败，请检查浏览器是否允许保存数据。");
        return;
      }
      setSettings(next);
      setSettingsOpen(false);
      message.success("模型设置已保存");
    } catch (error) {
      message.error(apiErrorMessage(error));
    }
  };

  const recognizeOne = async (image: MediaBinding & { label: string }): Promise<boolean> => {
    if (recognitionRef.current) return false;
    const controller = new AbortController();
    recognitionRef.current = controller;
    setRecognizingImage(image.mediaAssetId);
    let timedOut = false;
    const timer = window.setTimeout(() => {
      if (!controller.signal.aborted) {
        timedOut = true;
        controller.abort();
      }
    }, recognitionTimeoutMs);
    recognitionTimerRef.current = timer;
    try {
      const { result: next, incomplete } = await recognizePoster(
        event,
        image,
        settings,
        controller.signal,
      );
      if (controller.signal.aborted) return false;
      setResult((current) => ({
        offers: [...current.offers, ...next.offers],
        participants: [...current.participants, ...next.participants],
      }));
      setRecognizedAssetIds((current) =>
        current.includes(image.mediaAssetId) ? current : [...current, image.mediaAssetId],
      );
      setHasRecognized(true);
      const firstNew = next.offers[0] ?? next.participants[0];
      if (firstNew) setFocusedId(firstNew.id);
      if (incomplete) {
        message.warning(`${image.label} 返回的部分结果不完整，已保留可用内容，请核对海报。`);
      } else {
        message.success(
          `${image.label} 识别完成：${next.offers.length} 个票档、${next.participants.length} 位参与者`,
        );
      }
      return true;
    } catch (error) {
      if (recognitionRef.current === controller) {
        if (controller.signal.aborted && timedOut) {
          message.error("识别超时，请检查网关和模型后重试。");
        } else if (controller.signal.aborted) {
          message.info("已取消识别。");
        } else {
          message.error(apiErrorMessage(error));
        }
      }
      return false;
    } finally {
      window.clearTimeout(timer);
      if (recognitionRef.current === controller) {
        recognitionTimerRef.current = undefined;
        recognitionRef.current = null;
        setRecognizingImage(undefined);
      }
    }
  };

  const recognizeUnprocessedAll = async () => {
    const pending = images.filter((img) => !recognizedAssetIds.includes(img.mediaAssetId));
    if (!pending.length || recognizing) return;
    batchCanceledRef.current = false;
    for (let index = 0; index < pending.length; index += 1) {
      if (batchCanceledRef.current) break;
      setBatchProgress({ current: index + 1, total: pending.length });
      const ok = await recognizeOne(pending[index]);
      if (!ok && batchCanceledRef.current) break;
    }
    setBatchProgress(undefined);
  };

  const cancelRecognition = () => {
    batchCanceledRef.current = true;
    recognitionRef.current?.abort();
  };

  const removeCandidate = (kind: "offer" | "participant", id: string) => {
    setResult((current) => ({
      offers: kind === "offer" ? current.offers.filter((item) => item.id !== id) : current.offers,
      participants:
        kind === "participant"
          ? current.participants.filter((item) => item.id !== id)
          : current.participants,
    }));
    setSelectedOfferIds((current) => current.filter((item) => item !== id));
    if (focusedId === id) setFocusedId(undefined);
  };

  const revalidateEventLists = async () => {
    await mutate(
      (key: unknown) =>
        Array.isArray(key) &&
        [
          "offers",
          "offer-total",
          "benefits",
          "benefit-total",
          "offer-benefit-options",
          "participants",
          "event-tab-summary",
          "recognition-existing-offers",
          "recognition-existing-benefits",
          "recognition-existing-participants",
        ].includes(String(key[0])) &&
        key[1] === event.id,
    );
  };

  const openCandidate = async (next: Selection) => {
    if (openingId || selection) return;
    setFocusedId(next.value.id);
    setOpeningId(next.value.id);
    try {
      const { total } =
        next.kind === "offer"
          ? await OfferAPI.list({ eventId: event.id, current: 1, pageSize: 1 })
          : await ParticipantAPI.list({ eventId: event.id, current: 1, pageSize: 1 });
      const matchedBenefits =
        next.kind === "offer"
          ? next.value.benefits.flatMap((benefit) => {
              const found = existingBenefitByName.get(normalizeBenefitName(benefit.name));
              if (!found) return [];
              return [
                {
                  benefitId: found.id,
                  quantity: benefit.quantity ?? 1,
                  note: benefit.note ?? undefined,
                },
              ];
            })
          : [];
      form.resetFields();
      const values =
        next.kind === "offer"
          ? {
              eventId: event.id,
              sortOrder: total,
              publishStatus: batchPublishStatus,
              name: next.value.name,
              description: next.value.description,
              price: next.value.priceKind === "current" ? next.value.price : null,
              priceNote: next.value.priceNote,
              currency: next.value.currency ?? "CNY",
              availability: next.value.availability ?? "upcoming",
              saleStartAt: next.value.saleStartAt,
              saleEndAt: next.value.saleEndAt,
              admissionDates: [],
              benefits: matchedBenefits,
            }
          : {
              eventId: event.id,
              sortOrder: total,
              publishStatus: batchPublishStatus,
              role: next.value.role ?? "guest",
              description: next.value.description,
              booth: next.value.booth,
              appearanceDates: next.value.appearanceDates ?? [],
              profileId: null,
              organizationId: null,
              subjectType: "profile",
              isFeatured: false,
              portrait: [],
              gallery: [],
            };
      form.setFieldsValue(values);
      form.setFields(Object.keys(values).map((name) => ({ name, touched: false })));
      setDirty(false);
      setSelection(next);
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setOpeningId(undefined);
    }
  };

  const closeCreate = () => {
    if (submitting.current || mediaBusy) return;
    if (!dirty && !form.isFieldsTouched()) {
      setSelection(undefined);
      return;
    }
    modal.confirm({
      title: "放弃未保存的修改？",
      okText: "放弃",
      cancelText: "继续编辑",
      okButtonProps: { danger: true },
      onOk: () => setSelection(undefined),
    });
  };

  const submit = async (values: Record<string, unknown>) => {
    if (!selection || submitting.current || mediaBusy) return;
    const { subjectType, ...formFields } = values;
    const fields = {
      ...formFields,
      publishStatus: (formFields.publishStatus as PublishStatus | undefined) ?? "draft",
    };
    const parsed =
      selection.kind === "offer"
        ? offerSchema.safeParse(toNullable(fields))
        : participantSchema.safeParse(
            toNullable({
              ...fields,
              profileId: subjectType === "profile" ? formFields.profileId : null,
              organizationId: subjectType === "organization" ? formFields.organizationId : null,
            }),
          );
    if (!parsed.success) {
      form.setFields(
        parsed.error.issues
          .filter((issue) => issue.path.length)
          .map((issue) => ({
            name: issue.path as (string | number)[],
            errors: [issue.message],
          })),
      );
      message.error(parsed.error.issues[0]?.message ?? "请检查表单内容");
      return;
    }
    submitting.current = true;
    setSaving(true);
    try {
      if (selection.kind === "offer") {
        const offer = offerSchema.parse(parsed.data);
        await OfferAPI.save(undefined, offer);
      } else {
        const participant = participantSchema.parse(parsed.data);
        await ParticipantAPI.save(undefined, participant);
      }
      setCreatedIds((current) => [...current, selection.value.id]);
      setSelectedOfferIds((current) => current.filter((id) => id !== selection.value.id));
      setDirty(false);
      setSelection(undefined);
      message.success(fields.publishStatus === "published" ? "已创建并发布" : "已保存为草稿");
      revalidateEventLists().catch(() => message.warning("已创建，列表刷新失败，请手动刷新"));
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  const creatableOffers = result.offers.filter((offer) => !createdIds.includes(offer.id));
  const selectedCreatableOffers = creatableOffers.filter((offer) =>
    selectedOfferIds.includes(offer.id),
  );

  const batchCreateOffers = async () => {
    if (!selectedCreatableOffers.length || batchCreating) return;
    setBatchCreating(true);
    try {
      let { total } = await OfferAPI.list({ eventId: event.id, current: 1, pageSize: 1 });
      const existingBenefitList = await BenefitAPI.list({
        eventId: event.id,
        current: 1,
        pageSize: 100,
      });
      const benefitByName = new Map<string, Benefit>();
      for (const benefit of existingBenefitList.records) {
        const key = normalizeBenefitName(benefit.name);
        if (key && !benefitByName.has(key)) benefitByName.set(key, benefit);
      }
      let nextBenefitOrder = existingBenefitList.total;
      let createdBenefitCount = 0;

      const createdNow: string[] = [];
      for (const offer of selectedCreatableOffers) {
        const linkedBenefits: {
          benefitId: string;
          quantity?: number | null;
          note?: string | null;
        }[] = [];
        const seenBenefitIds = new Set<string>();
        for (const recognized of offer.benefits) {
          const key = normalizeBenefitName(recognized.name);
          if (!key) continue;
          let target = benefitByName.get(key);
          if (!target) {
            target = await BenefitAPI.save(undefined, {
              eventId: event.id,
              publishStatus: batchPublishStatus,
              name: recognized.name.trim(),
              description: null,
              category: recognized.category ?? null,
              sortOrder: nextBenefitOrder,
            });
            nextBenefitOrder += 1;
            createdBenefitCount += 1;
            benefitByName.set(key, target);
          }
          if (seenBenefitIds.has(target.id)) continue;
          seenBenefitIds.add(target.id);
          linkedBenefits.push({
            benefitId: target.id,
            quantity: recognized.quantity ?? 1,
            note: recognized.note ?? null,
          });
        }

        const parsed = offerSchema.safeParse(
          toNullable({
            eventId: event.id,
            sortOrder: total,
            publishStatus: batchPublishStatus,
            name: offer.name,
            description: offer.description,
            price: offer.priceKind === "current" ? offer.price : null,
            priceNote: offer.priceNote,
            currency: offer.currency ?? "CNY",
            availability: offer.availability ?? "upcoming",
            saleStartAt: offer.saleStartAt,
            saleEndAt: offer.saleEndAt,
            admissionDates: [],
            benefits: linkedBenefits,
          }),
        );
        if (!parsed.success) {
          message.warning(`票档“${offer.name}”校验未通过，请点击「核对创建」手动处理`);
          continue;
        }
        await OfferAPI.save(undefined, parsed.data);
        total += 1;
        createdNow.push(offer.id);
      }
      if (createdNow.length) {
        setCreatedIds((current) => [...current, ...createdNow]);
        setSelectedOfferIds((current) => current.filter((id) => !createdNow.includes(id)));
        const benefitSuffix = createdBenefitCount ? `，并新建 ${createdBenefitCount} 项权益` : "";
        message.success(
          `已批量创建 ${createdNow.length} 个票档（${publishStatusLabels[batchPublishStatus]}${benefitSuffix}）`,
        );
        await revalidateEventLists();
      }
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setBatchCreating(false);
    }
  };

  const createMissingBenefitsForSelection = async () => {
    if (!selection || selection.kind !== "offer" || creatingOfferBenefits) return;
    const recognizedBenefits = selection.value.benefits;
    if (!recognizedBenefits.length) return;
    setCreatingOfferBenefits(true);
    try {
      const existingList = await BenefitAPI.list({ eventId: event.id, current: 1, pageSize: 100 });
      const benefitByName = new Map<string, Benefit>();
      for (const benefit of existingList.records) {
        const key = normalizeBenefitName(benefit.name);
        if (key && !benefitByName.has(key)) benefitByName.set(key, benefit);
      }
      let nextOrder = existingList.total;
      const currentLinks =
        (form.getFieldValue("benefits") as
          | { benefitId?: string; quantity?: number | null; note?: string | null }[]
          | undefined) ?? [];
      const linkedIds = new Set(
        currentLinks.map((item) => item?.benefitId).filter((id): id is string => Boolean(id)),
      );
      const addedLinks: { benefitId: string; quantity?: number | null; note?: string | null }[] =
        [];
      let createdCount = 0;

      for (const recognized of recognizedBenefits) {
        const key = normalizeBenefitName(recognized.name);
        if (!key) continue;
        let target = benefitByName.get(key);
        if (!target) {
          target = await BenefitAPI.save(undefined, {
            eventId: event.id,
            publishStatus: batchPublishStatus,
            name: recognized.name.trim(),
            description: null,
            category: recognized.category ?? null,
            sortOrder: nextOrder,
          });
          nextOrder += 1;
          createdCount += 1;
          benefitByName.set(key, target);
        }
        if (linkedIds.has(target.id)) continue;
        linkedIds.add(target.id);
        addedLinks.push({
          benefitId: target.id,
          quantity: recognized.quantity ?? 1,
          note: recognized.note ?? undefined,
        });
      }

      if (addedLinks.length) {
        form.setFieldValue("benefits", [...currentLinks, ...addedLinks]);
        setDirty(true);
      }
      await revalidateEventLists();
      message.success(
        createdCount
          ? `已新建 ${createdCount} 项权益并关联 ${addedLinks.length} 项到当前票档`
          : `已关联 ${addedLinks.length} 项已有权益到当前票档`,
      );
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setCreatingOfferBenefits(false);
    }
  };

  const copyCandidateName = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedName(text);
      window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopiedName(undefined), 1500);
      message.success("已复制");
    } catch {
      message.error("复制失败");
    }
  };

  const unparsedImageCount = images.filter(
    (img) => !recognizedAssetIds.includes(img.mediaAssetId),
  ).length;

  return (
    <DefaultContainer className="space-y-5">
      {confirmationModal}
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Typography.Title level={4} className="m-0">
          识别海报
        </Typography.Title>
        <Space>
          {unparsedImageCount > 0 && (
            <Button
              type="primary"
              icon={<IconSparkles size={15} />}
              disabled={recognizing}
              onClick={() => {
                recognizeUnprocessedAll().catch((error: unknown) =>
                  message.error(apiErrorMessage(error)),
                );
              }}
            >
              识别全部未识别海报 ({unparsedImageCount})
            </Button>
          )}
          {recognizing && (
            <Button danger onClick={cancelRecognition}>
              {batchProgress
                ? `取消识别 (${batchProgress.current}/${batchProgress.total})`
                : "取消识别"}
            </Button>
          )}
          <Button icon={<IconSettings size={16} />} disabled={recognizing} onClick={openSettings}>
            模型设置
          </Button>
        </Space>
      </Flex>

      <Modal
        title="模型设置"
        open={settingsOpen}
        onCancel={() => setSettingsOpen(false)}
        onOk={saveSettings}
        okText="保存"
        cancelText="取消"
        destroyOnHidden
      >
        <Typography.Paragraph type="secondary">
          使用支持 /v1/messages 的本地网关。请在网关设置中允许当前 CMS 页面访问。
        </Typography.Paragraph>
        <Form layout="vertical" onFinish={saveSettings}>
          <Form.Item label="本地模型地址" required>
            <Input
              aria-label="本地模型地址"
              placeholder="本地模型地址"
              value={settingsDraft.baseUrl}
              onChange={(event) =>
                setSettingsDraft((current) => ({ ...current, baseUrl: event.target.value }))
              }
            />
          </Form.Item>
          <Form.Item
            label="模型名称"
            required
            extra={
              <Flex align="center" gap={8} wrap>
                <span>
                  {modelsLoading
                    ? "正在获取模型列表…"
                    : modelsError
                      ? `${modelsError} 可手动输入。`
                      : models.length
                        ? `已获取 ${models.length} 个模型，可选择或手动输入。`
                        : "未获取到模型，可手动输入模型名称。"}
                </span>
                <Button
                  type="link"
                  size="small"
                  className="p-0"
                  disabled={modelsLoading}
                  onClick={() => setModelRefresh((current) => current + 1)}
                >
                  刷新列表
                </Button>
              </Flex>
            }
          >
            <AutoComplete
              aria-label="模型名称"
              placeholder="选择或输入模型名称"
              value={settingsDraft.model}
              options={currentModelOptions.map((model) => ({ value: model }))}
              onChange={(model) => setSettingsDraft((current) => ({ ...current, model }))}
              style={{ width: "100%" }}
            />
          </Form.Item>
          <Form.Item label="模型网关密钥" extra="选填。设置保存在当前浏览器中。">
            <Input.Password
              aria-label="模型网关密钥"
              placeholder="模型网关密钥（选填）"
              autoComplete="off"
              value={settingsDraft.token}
              onChange={(event) =>
                setSettingsDraft((current) => ({ ...current, token: event.target.value }))
              }
            />
          </Form.Item>
        </Form>
      </Modal>

      <div>
        <Typography.Title level={5} style={{ marginBottom: 12 }}>
          活动海报 ({images.length})
        </Typography.Title>
        {images.length ? (
          <Image.PreviewGroup>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-[repeat(auto-fill,minmax(160px,1fr))]">
              {images.map((image) => {
                const isDone = recognizedAssetIds.includes(image.mediaAssetId);
                const isRunning = recognizingImage === image.mediaAssetId;
                return (
                  <div key={image.mediaAssetId} className="min-w-0 space-y-2">
                    <div className="relative flex aspect-[3/4] items-center justify-center overflow-hidden rounded-xl bg-slate-100/60">
                      <Image
                        src={imageUrl(image.url!)}
                        alt={image.label}
                        width="100%"
                        height="100%"
                        style={{ objectFit: "contain" }}
                        rootClassName="h-full w-full"
                      />
                      {isDone && (
                        <Tag
                          color="green"
                          style={{
                            position: "absolute",
                            top: 8,
                            right: 8,
                            marginInlineEnd: 0,
                          }}
                        >
                          已识别
                        </Tag>
                      )}
                    </div>
                    <Typography.Text ellipsis={{ tooltip: image.label }} className="block">
                      {image.label}
                    </Typography.Text>
                    {isRunning ? (
                      <Button block danger onClick={cancelRecognition}>
                        取消识别
                      </Button>
                    ) : (
                      <Button
                        block
                        type={isDone ? "default" : "primary"}
                        icon={<IconPlayerPlay size={14} />}
                        disabled={recognizing}
                        onClick={() => {
                          recognizeOne(image).catch((error: unknown) =>
                            message.error(apiErrorMessage(error)),
                          );
                        }}
                      >
                        {isDone ? "重新识别" : "开始识别"}
                      </Button>
                    )}
                  </div>
                );
              })}
            </div>
          </Image.PreviewGroup>
        ) : (
          <Empty description="请先在基础资料中添加详情海报" />
        )}
      </div>

      <div>
        <Divider />
        <Flex justify="space-between" align="center" wrap gap={12}>
          <Typography.Title level={5} className="m-0">
            识别结果
          </Typography.Title>
          <Space wrap>
            <Select<PublishStatus>
              size="small"
              value={batchPublishStatus}
              style={{ width: 132 }}
              options={[
                { value: "published", label: "默认创建并发布" },
                { value: "draft", label: "默认存为草稿" },
              ]}
              onChange={setBatchPublishStatus}
            />
            {hasRecognized && (
              <Button
                size="small"
                disabled={recognizing || !!openingId || !!selection || batchCreating}
                onClick={() => {
                  setResult({ offers: [], participants: [] });
                  setCreatedIds([]);
                  setRecognizedAssetIds([]);
                  setSelectedOfferIds([]);
                  setFocusedId(undefined);
                  setHasRecognized(false);
                }}
              >
                清空结果
              </Button>
            )}
          </Space>
        </Flex>

        {allItems.length ? (
          <div className="mt-4 grid grid-cols-1 items-start gap-4 xl:grid-cols-[380px_minmax(0,1fr)]">
            <Card
              size="small"
              className="xl:sticky xl:top-20"
              title={focusedItem ? `复核对照：${focusedItem.value.name}` : "复核对照"}
            >
              {focusedItem ? (
                <PosterRegionViewer
                  src={focusedItem.value.sourceImageUrl}
                  label={focusedItem.value.sourceImageLabel}
                  region={focusedItem.value.sourceRegion}
                  imageWidth={focusedItem.value.sourceImageWidth}
                  imageHeight={focusedItem.value.sourceImageHeight}
                  overlays={focusedPosterOverlays}
                />
              ) : (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description="选择右侧任意条目查看区域"
                />
              )}
            </Card>

            <Flex vertical gap={16} className="min-w-0">
              <Card
                size="small"
                title={
                  <Flex justify="space-between" align="center" wrap gap={8}>
                    <Space size={8}>
                      <span>票务候选</span>
                      <Typography.Text type="secondary">{result.offers.length} 项</Typography.Text>
                    </Space>
                    {creatableOffers.length > 0 && (
                      <Space size={8} wrap>
                        <Checkbox
                          checked={
                            selectedCreatableOffers.length === creatableOffers.length &&
                            creatableOffers.length > 0
                          }
                          indeterminate={
                            selectedCreatableOffers.length > 0 &&
                            selectedCreatableOffers.length < creatableOffers.length
                          }
                          onChange={(event) => {
                            setSelectedOfferIds(
                              event.target.checked ? creatableOffers.map((item) => item.id) : [],
                            );
                          }}
                        >
                          全选未创建
                        </Checkbox>
                        <Button
                          size="small"
                          type="primary"
                          loading={batchCreating}
                          disabled={!selectedCreatableOffers.length}
                          onClick={() => {
                            batchCreateOffers().catch((error: unknown) =>
                              message.error(apiErrorMessage(error)),
                            );
                          }}
                        >
                          批量创建 ({selectedCreatableOffers.length})
                        </Button>
                      </Space>
                    )}
                  </Flex>
                }
              >
                {result.offers.length ? (
                  <Flex vertical gap={8}>
                    {result.offers.map((offer) => {
                      const isCreated = createdIds.includes(offer.id);
                      const isFocused = focusedItem?.value.id === offer.id;
                      const isDuplicate = existingOfferNames.has(offer.name.trim().toLowerCase());
                      return (
                        <div
                          key={offer.id}
                          onClick={() => setFocusedId(offer.id)}
                          style={{
                            padding: "10px 12px",
                            borderRadius: token.borderRadiusLG,
                            border: `1px solid ${isFocused ? token.colorPrimary : token.colorBorderSecondary}`,
                            background: isFocused ? token.colorPrimaryBg : token.colorBgContainer,
                            cursor: "pointer",
                            transition: "border-color 0.2s, background-color 0.2s",
                          }}
                        >
                          <Flex justify="space-between" align="start" gap={12} wrap>
                            <Flex align="start" gap={8} className="min-w-0 flex-1">
                              {!isCreated && (
                                <Checkbox
                                  checked={selectedOfferIds.includes(offer.id)}
                                  onClick={(event) => event.stopPropagation()}
                                  onChange={(event) => {
                                    setSelectedOfferIds((current) =>
                                      event.target.checked
                                        ? [...current, offer.id]
                                        : current.filter((id) => id !== offer.id),
                                    );
                                  }}
                                  style={{ marginTop: 2 }}
                                />
                              )}
                              <div className="min-w-0 flex-1 space-y-1">
                                <Flex align="center" gap={6} wrap>
                                  <Typography.Text strong>{offer.name}</Typography.Text>
                                  <Tag color="blue" style={{ marginInlineEnd: 0 }}>
                                    {offer.price === null
                                      ? "价格待确认"
                                      : `${offer.price}${offer.currency ? ` ${offer.currency}` : ""}`}
                                  </Tag>
                                  {offer.price !== null && offer.priceKind !== "current" && (
                                    <Tag color="orange" style={{ marginInlineEnd: 0 }}>
                                      价格类型待确认
                                    </Tag>
                                  )}
                                  {isDuplicate && !isCreated && (
                                    <Tag color="warning" style={{ marginInlineEnd: 0 }}>
                                      已有同名票档
                                    </Tag>
                                  )}
                                  {offer.sourceRegion && (
                                    <Tag
                                      icon={<IconFocus2 size={11} />}
                                      style={{ marginInlineEnd: 0 }}
                                    >
                                      {offer.sourceImageLabel}
                                    </Tag>
                                  )}
                                </Flex>
                                {(offer.priceNote || offer.description) && (
                                  <Typography.Text
                                    type="secondary"
                                    style={{ display: "block", fontSize: 12 }}
                                  >
                                    {[offer.priceNote, offer.description]
                                      .filter(Boolean)
                                      .join(" · ")}
                                  </Typography.Text>
                                )}
                                {offer.benefits.length > 0 && (
                                  <Flex align="center" gap={4} wrap style={{ marginTop: 4 }}>
                                    <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                                      含权益：
                                    </Typography.Text>
                                    {offer.benefits.map((benefit) => (
                                      <Tag
                                        key={benefit.name}
                                        color="geekblue"
                                        style={{ marginInlineEnd: 0, fontSize: 11 }}
                                      >
                                        {formatRecognizedBenefit(benefit)}
                                      </Tag>
                                    ))}
                                  </Flex>
                                )}
                              </div>
                            </Flex>
                            <Space size={6} onClick={(event) => event.stopPropagation()}>
                              <Button
                                size="small"
                                type={isCreated ? "default" : "primary"}
                                ghost={!isCreated}
                                loading={openingId === offer.id}
                                disabled={isCreated}
                                onClick={() => {
                                  openCandidate({ kind: "offer", value: offer }).catch(
                                    (error: unknown) => message.error(apiErrorMessage(error)),
                                  );
                                }}
                              >
                                {isCreated ? "已创建" : "核对创建"}
                              </Button>
                              {!isCreated && (
                                <Button
                                  size="small"
                                  type="text"
                                  aria-label={`忽略${offer.name}`}
                                  icon={<IconX size={14} />}
                                  onClick={() => removeCandidate("offer", offer.id)}
                                />
                              )}
                            </Space>
                          </Flex>
                        </div>
                      );
                    })}
                  </Flex>
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="未识别到票档候选" />
                )}
              </Card>

              <Card
                size="small"
                title={
                  <Space size={8}>
                    <span>参与者候选</span>
                    <Typography.Text type="secondary">
                      {result.participants.length} 项
                    </Typography.Text>
                  </Space>
                }
              >
                {result.participants.length ? (
                  <Flex vertical gap={8}>
                    {result.participants.map((participant) => {
                      const isCreated = createdIds.includes(participant.id);
                      const isFocused = focusedItem?.value.id === participant.id;
                      const isDuplicate = existingParticipantNames.has(
                        participant.name.trim().toLowerCase(),
                      );
                      return (
                        <div
                          key={participant.id}
                          onClick={() => setFocusedId(participant.id)}
                          style={{
                            padding: "10px 12px",
                            borderRadius: token.borderRadiusLG,
                            border: `1px solid ${isFocused ? token.colorPrimary : token.colorBorderSecondary}`,
                            background: isFocused ? token.colorPrimaryBg : token.colorBgContainer,
                            cursor: "pointer",
                            transition: "border-color 0.2s, background-color 0.2s",
                          }}
                        >
                          <Flex justify="space-between" align="start" gap={12} wrap>
                            <div className="min-w-0 flex-1 space-y-1">
                              <Flex align="center" gap={6} wrap>
                                <Typography.Text strong>{participant.name}</Typography.Text>
                                <Tag style={{ marginInlineEnd: 0 }}>
                                  {participant.role
                                    ? participantRoles[participant.role]
                                    : "角色待确认"}
                                </Tag>
                                {participant.booth && (
                                  <Tag style={{ marginInlineEnd: 0 }}>摊位 {participant.booth}</Tag>
                                )}
                                {isDuplicate && !isCreated && (
                                  <Tag color="warning" style={{ marginInlineEnd: 0 }}>
                                    已有同名参加者
                                  </Tag>
                                )}
                                {participant.sourceRegion && (
                                  <Tag
                                    icon={<IconFocus2 size={11} />}
                                    style={{ marginInlineEnd: 0 }}
                                  >
                                    {participant.sourceImageLabel}
                                  </Tag>
                                )}
                              </Flex>
                              {participant.description && (
                                <Typography.Text
                                  type="secondary"
                                  style={{ display: "block", fontSize: 12 }}
                                >
                                  {participant.description}
                                </Typography.Text>
                              )}
                            </div>
                            <Space size={6} onClick={(event) => event.stopPropagation()}>
                              <Button
                                size="small"
                                type={isCreated ? "default" : "primary"}
                                ghost={!isCreated}
                                loading={openingId === participant.id}
                                disabled={isCreated}
                                onClick={() => {
                                  openCandidate({ kind: "participant", value: participant }).catch(
                                    (error: unknown) => message.error(apiErrorMessage(error)),
                                  );
                                }}
                              >
                                {isCreated ? "已创建" : "核对创建"}
                              </Button>
                              {!isCreated && (
                                <Button
                                  size="small"
                                  type="text"
                                  aria-label={`忽略${participant.name}`}
                                  icon={<IconX size={14} />}
                                  onClick={() => removeCandidate("participant", participant.id)}
                                />
                              )}
                            </Space>
                          </Flex>
                        </div>
                      );
                    })}
                  </Flex>
                ) : (
                  <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="未识别到参与者候选" />
                )}
              </Card>
            </Flex>
          </div>
        ) : (
          <Empty
            className="mt-4"
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={hasRecognized ? "没有识别到票档或参与者候选" : "点击上方海报开始识别"}
          />
        )}
      </div>

      <Drawer
        title={
          selection?.kind === "offer"
            ? `核对并创建票档：${selection.value.name}`
            : selection?.kind === "participant"
              ? `核对并创建参与者：${selection.value.name}`
              : ""
        }
        open={!!selection}
        onClose={closeCreate}
        size={1040}
        destroyOnHidden
        footer={
          <Flex justify="flex-end" gap={8}>
            <Button onClick={closeCreate} disabled={saving || mediaBusy}>
              取消
            </Button>
            <Button
              type="primary"
              loading={saving}
              disabled={mediaBusy}
              onClick={() => form.submit()}
            >
              确认创建
            </Button>
          </Flex>
        }
      >
        {selection && (
          <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[380px_minmax(0,1fr)]">
            <div className="lg:sticky lg:top-0">
              <PosterRegionViewer
                src={selection.value.sourceImageUrl}
                label={selection.value.sourceImageLabel}
                region={selection.value.sourceRegion}
                imageWidth={selection.value.sourceImageWidth}
                imageHeight={selection.value.sourceImageHeight}
                fullMaxHeight={520}
              />
            </div>

            <div className="min-w-0">
              {selection.kind === "offer" &&
                selection.value.price !== null &&
                selection.value.priceKind !== "current" && (
                  <Alert
                    className="mb-4"
                    type="info"
                    showIcon
                    title={`海报价格：${selection.value.price}${selection.value.currency ? ` ${selection.value.currency}` : ""}，请对照左侧原图确认价格类型后填写。`}
                  />
                )}
              {selection.kind === "offer" && selection.value.benefits.length > 0 && (
                <Alert
                  className="mb-4"
                  type="info"
                  showIcon
                  title={`识别到 ${selection.value.benefits.length} 项票档权益`}
                  description={
                    <Flex vertical gap={8}>
                      <Flex gap={4} wrap>
                        {selection.value.benefits.map((benefit) => (
                          <Tag key={benefit.name} style={{ marginInlineEnd: 0 }}>
                            {formatRecognizedBenefit(benefit)}
                          </Tag>
                        ))}
                      </Flex>
                      <div>
                        <Button
                          size="small"
                          type="primary"
                          ghost
                          loading={creatingOfferBenefits}
                          disabled={saving}
                          onClick={() => {
                            createMissingBenefitsForSelection().catch((error: unknown) =>
                              message.error(apiErrorMessage(error)),
                            );
                          }}
                        >
                          一键补建并关联到当前票档
                        </Button>
                      </div>
                    </Flex>
                  }
                />
              )}
              {selection.kind === "participant" && (
                <Flex align="center" gap={8} className="mb-4">
                  <Typography.Text type="secondary" style={{ fontSize: 13 }}>
                    识别候选
                  </Typography.Text>
                  <button
                    type="button"
                    title="点击复制"
                    onClick={() => void copyCandidateName(selection.value.name)}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-slate-200 bg-slate-50 px-2.5 py-1 text-sm font-medium text-slate-800 transition-colors hover:border-blue-300 hover:bg-blue-50/60 hover:text-blue-600"
                  >
                    <span>{selection.value.name}</span>
                    {copiedName === selection.value.name ? (
                      <IconCheck size={14} className="text-emerald-600" />
                    ) : (
                      <IconCopy size={14} className="text-slate-400" />
                    )}
                  </button>
                </Flex>
              )}
              <Form
                form={form}
                layout="vertical"
                disabled={saving}
                onValuesChange={() => setDirty(true)}
                onFinish={(values: Record<string, unknown>) => {
                  submit(values).catch((error: unknown) => message.error(apiErrorMessage(error)));
                }}
                scrollToFirstError
              >
                {selection.kind === "offer" ? (
                  <OfferFields eventId={event.id} showPublishStatus />
                ) : (
                  <ParticipantFields
                    form={form}
                    showPublishStatus
                    disabled={saving || mediaBusy}
                    onBusyChange={onBusyChange}
                    suggestedName={selection.value.name}
                  />
                )}
              </Form>
            </div>
          </div>
        )}
      </Drawer>
    </DefaultContainer>
  );
}
