export const WEBHOOK_PROVIDERS = ["feishu", "wecom", "qq_bot", "generic"] as const;
export type WebhookProvider = (typeof WEBHOOK_PROVIDERS)[number];

export const QQ_BOT_TARGET_TYPES = ["group", "c2c", "channel"] as const;
export type QqBotTargetType = (typeof QQ_BOT_TARGET_TYPES)[number];

export const WEBHOOK_EVENTS = [
  "user.registered",
  "user.pending_approval",
  "feedback.created",
  "event.created",
  "event.visibility_changed",
] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const WEBHOOK_TEST_EVENT = "webhook.test" as const;
export type WebhookEventName = WebhookEvent | typeof WEBHOOK_TEST_EVENT;

export const WEBHOOK_DELIVERY_TRIGGERS = ["event", "test", "manual_retry"] as const;
export type WebhookDeliveryTrigger = (typeof WEBHOOK_DELIVERY_TRIGGERS)[number];

export const WEBHOOK_DELIVERY_STATUSES = ["pending", "retrying", "succeeded", "failed"] as const;
export type WebhookDeliveryStatus = (typeof WEBHOOK_DELIVERY_STATUSES)[number];

export type WebhookStatusFilter = "active" | "disabled";

export type WebhookEventDefinition = {
  event: WebhookEvent;
  label: string;
  description: string;
};

export const FALLBACK_WEBHOOK_EVENT_DEFINITIONS: readonly WebhookEventDefinition[] = [
  {
    event: "user.registered",
    label: "新用户注册",
    description: "新用户提交注册且等待邮箱验证时触发",
  },
  {
    event: "user.pending_approval",
    label: "新用户待审批",
    description: "用户完成邮箱验证码激活并进入管理员待审批队列时触发",
  },
  {
    event: "feedback.created",
    label: "新反馈提交",
    description: "官网或开放接口收到新的反馈记录时触发",
  },
  {
    event: "event.created",
    label: "新建活动",
    description: "后台或授权成员新建活动时触发",
  },
  {
    event: "event.visibility_changed",
    label: "活动可见性变更",
    description: "活动的发布状态或暂停状态发生实际变化时触发",
  },
];

export const webhookProviderLabels: Record<WebhookProvider, string> = {
  feishu: "飞书机器人",
  wecom: "企业微信机器人",
  qq_bot: "QQ 机器人",
  generic: "通用 Webhook",
};

export const qqBotTargetTypeLabels: Record<QqBotTargetType, string> = {
  group: "群聊（group）",
  c2c: "私聊（c2c）",
  channel: "频道子频道（channel）",
};

export const webhookDeliveryTriggerLabels: Record<WebhookDeliveryTrigger, string> = {
  event: "事件触发",
  test: "手动测试",
  manual_retry: "手动重试",
};

export const webhookDeliveryStatusMeta: Record<
  WebhookDeliveryStatus,
  { label: string; color: string }
> = {
  pending: { label: "待投递", color: "default" },
  retrying: { label: "重试中", color: "processing" },
  succeeded: { label: "成功", color: "green" },
  failed: { label: "失败", color: "red" },
};

export type UrlWebhookConfig = {
  url: string;
};

export type QqBotWebhookConfig = {
  appId: string;
  targetType: QqBotTargetType;
  targetId: string;
  sandbox: boolean;
};

export type WebhookConfig = UrlWebhookConfig | QqBotWebhookConfig;

export type WebhookItem = {
  id: string;
  name: string;
  description: string | null;
  provider: WebhookProvider;
  config: WebhookConfig;
  hasSecret: boolean;
  events: WebhookEvent[];
  disabledAt: string | null;
  lastTriggeredAt: string | null;
  lastDeliveryStatus: WebhookDeliveryStatus | null;
  createdByUserId: string | null;
  createdAt: string;
  updatedAt: string;
};

export type WebhookDeliveryListItem = {
  id: string;
  webhookId: string;
  webhook: { id: string; name: string; provider: WebhookProvider } | null;
  event: WebhookEventName;
  trigger: WebhookDeliveryTrigger;
  status: WebhookDeliveryStatus;
  attemptCount: number;
  responseStatus: number | null;
  errorMessage: string | null;
  durationMs: number | null;
  lastAttemptAt: string | null;
  completedAt: string | null;
  createdAt: string;
};

export type WebhookDeliveryDetail = WebhookDeliveryListItem & {
  requestPayload: {
    id: string;
    event: WebhookEventName;
    occurredAt: string;
    data: Record<string, unknown>;
  };
  responseBody: string | null;
  updatedAt: string;
};

export type CreateWebhookBody =
  | {
      name: string;
      description?: string | null;
      provider: "feishu" | "generic";
      config: UrlWebhookConfig;
      secret?: string | null;
      events: WebhookEvent[];
      disabled?: boolean;
    }
  | {
      name: string;
      description?: string | null;
      provider: "wecom";
      config: UrlWebhookConfig;
      events: WebhookEvent[];
      disabled?: boolean;
    }
  | {
      name: string;
      description?: string | null;
      provider: "qq_bot";
      config: QqBotWebhookConfig;
      secret: string;
      events: WebhookEvent[];
      disabled?: boolean;
    };

export type UpdateWebhookBody = {
  name?: string;
  description?: string | null;
  provider?: WebhookProvider;
  config?: WebhookConfig;
  secret?: string | null;
  events?: WebhookEvent[];
  disabled?: boolean;
};

export function isQqBotConfig(config: WebhookConfig): config is QqBotWebhookConfig {
  return "appId" in config;
}
