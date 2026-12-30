import { useRef, useState } from "react";
import {
  App,
  Button,
  Checkbox,
  Flex,
  Form,
  Input,
  Modal,
  Select,
  Space,
  Switch,
  Typography,
} from "antd";
import { AdminWebhookApi } from "@/api/cms/admin/webhook";
import {
  QQ_BOT_TARGET_TYPES,
  WEBHOOK_PROVIDERS,
  isQqBotConfig,
  qqBotTargetTypeLabels,
  webhookProviderLabels,
  type CreateWebhookBody,
  type QqBotTargetType,
  type UpdateWebhookBody,
  type WebhookEvent,
  type WebhookEventDefinition,
  type WebhookItem,
  type WebhookProvider,
} from "@/types/webhook";
import { apiErrorMessage } from "@/utils/apiError";

const { Text } = Typography;

type FormValues = {
  name: string;
  description?: string;
  provider: WebhookProvider;
  url?: string;
  appId?: string;
  targetType?: QqBotTargetType;
  targetId?: string;
  sandbox?: boolean;
  secret?: string;
  clearSecret?: boolean;
  events: WebhookEvent[];
  enabled: boolean;
};

type EditorProps = {
  open: boolean;
  editingWebhook: WebhookItem | null;
  eventDefinitions: readonly WebhookEventDefinition[];
  onClose: () => void;
  onSaved: () => void;
};

export default function WebhookEditorModal({
  open,
  editingWebhook,
  eventDefinitions,
  onClose,
  onSaved,
}: EditorProps) {
  return (
    <Modal
      open={open}
      onCancel={onClose}
      title={editingWebhook ? "编辑 Webhook" : "新建 Webhook"}
      centered
      destroyOnHidden
      footer={null}
      width={640}
    >
      <WebhookEditorForm
        editingWebhook={editingWebhook}
        eventDefinitions={eventDefinitions}
        onClose={onClose}
        onSaved={onSaved}
      />
    </Modal>
  );
}

function WebhookEditorForm({
  editingWebhook,
  eventDefinitions,
  onClose,
  onSaved,
}: Omit<EditorProps, "open">) {
  const { message } = App.useApp();
  const [form] = Form.useForm<FormValues>();
  const [submitting, setSubmitting] = useState(false);

  const initialQqConfig =
    editingWebhook && isQqBotConfig(editingWebhook.config) ? editingWebhook.config : undefined;
  const initialUrlConfig =
    editingWebhook && !isQqBotConfig(editingWebhook.config) ? editingWebhook.config : undefined;

  const initialValues: FormValues = {
    name: editingWebhook?.name ?? "",
    description: editingWebhook?.description ?? "",
    provider: editingWebhook?.provider ?? "feishu",
    url: initialUrlConfig?.url ?? "",
    appId: initialQqConfig?.appId ?? "",
    targetType: initialQqConfig?.targetType ?? "group",
    targetId: initialQqConfig?.targetId ?? "",
    sandbox: initialQqConfig?.sandbox ?? false,
    secret: "",
    clearSecret: false,
    events: editingWebhook?.events ?? [],
    enabled: editingWebhook ? !editingWebhook.disabledAt : true,
  };

  const lastTrimmedAppIdRef = useRef((initialValues.appId ?? "").trim());

  const provider = Form.useWatch("provider", form) ?? initialValues.provider;
  const appId = Form.useWatch("appId", form) ?? initialValues.appId;
  const secretValue = Form.useWatch("secret", form) ?? "";
  const clearSecret = Form.useWatch("clearSecret", form) ?? false;

  const isEditing = !!editingWebhook;
  const providerChanged = isEditing && provider !== editingWebhook.provider;
  const qqAppIdChanged =
    isEditing &&
    editingWebhook.provider === "qq_bot" &&
    provider === "qq_bot" &&
    (appId ?? "").trim() !== (initialQqConfig?.appId ?? "");
  const isSecretRequired = (
    currentProvider: WebhookProvider | undefined,
    currentAppId: string | undefined,
  ) => {
    if (currentProvider !== "qq_bot") return false;
    if (!isEditing || !editingWebhook.hasSecret) return true;
    if (currentProvider !== editingWebhook.provider) return true;
    return (currentAppId ?? "").trim() !== (initialQqConfig?.appId ?? "");
  };
  const mustProvideSecret = isSecretRequired(provider, appId);
  const canClearSecret =
    isEditing &&
    editingWebhook.hasSecret &&
    (provider === "feishu" || provider === "generic") &&
    !providerChanged;

  const resetSecretField = (nextProvider: WebhookProvider) => {
    const currentSecret = form.getFieldValue("secret") as string | undefined;
    const shouldRevalidate =
      Boolean(currentSecret?.length) ||
      form.isFieldTouched("secret") ||
      form.getFieldError("secret").length > 0;

    form.setFields([
      {
        name: "secret",
        value: "",
        errors: [],
        ...(nextProvider === "wecom" ? { touched: false } : {}),
      },
      { name: "clearSecret", value: false },
    ]);

    if (nextProvider !== "wecom" && shouldRevalidate) {
      void form.validateFields(["secret"]).catch(() => {});
    }
  };

  const handleFinish = (values: FormValues) => {
    const trimmedName = values.name.trim();
    const trimmedDescription = values.description?.trim() || null;
    const trimmedSecret = values.secret?.trim() || "";
    const disabled = !values.enabled;

    setSubmitting(true);
    const request = isEditing
      ? (() => {
          const body: UpdateWebhookBody = {
            name: trimmedName,
            description: trimmedDescription,
            provider: values.provider,
            config:
              values.provider === "qq_bot"
                ? {
                    appId: values.appId?.trim() ?? "",
                    targetType: values.targetType ?? "group",
                    targetId: values.targetId?.trim() ?? "",
                    sandbox: Boolean(values.sandbox),
                  }
                : { url: values.url?.trim() ?? "" },
            events: values.events,
            disabled,
          };

          if (values.provider !== "wecom") {
            if (trimmedSecret) {
              body.secret = trimmedSecret;
            } else if (values.clearSecret && canClearSecret) {
              body.secret = null;
            }
          }

          return AdminWebhookApi.update(editingWebhook.id, body);
        })()
      : (() => {
          let body: CreateWebhookBody;
          if (values.provider === "qq_bot") {
            body = {
              name: trimmedName,
              description: trimmedDescription,
              provider: "qq_bot",
              config: {
                appId: values.appId?.trim() ?? "",
                targetType: values.targetType ?? "group",
                targetId: values.targetId?.trim() ?? "",
                sandbox: Boolean(values.sandbox),
              },
              secret: trimmedSecret,
              events: values.events,
              disabled,
            };
          } else if (values.provider === "wecom") {
            body = {
              name: trimmedName,
              description: trimmedDescription,
              provider: "wecom",
              config: { url: values.url?.trim() ?? "" },
              events: values.events,
              disabled,
            };
          } else {
            body = {
              name: trimmedName,
              description: trimmedDescription,
              provider: values.provider,
              config: { url: values.url?.trim() ?? "" },
              ...(trimmedSecret ? { secret: trimmedSecret } : {}),
              events: values.events,
              disabled,
            };
          }
          return AdminWebhookApi.create(body);
        })();

    void request
      .then(() => {
        message.success(isEditing ? "Webhook 已更新" : "Webhook 已创建");
        onSaved();
        onClose();
      })
      .catch((error: unknown) => {
        message.error(apiErrorMessage(error));
      })
      .finally(() => {
        setSubmitting(false);
      });
  };

  return (
    <Form form={form} layout="vertical" initialValues={initialValues} onFinish={handleFinish}>
      <Form.Item
        label="名称"
        name="name"
        rules={[
          { required: true, whitespace: true, message: "请输入 Webhook 名称" },
          { max: 256, message: "名称不能超过 256 个字符" },
        ]}
      >
        <Input placeholder="例如：运营飞书群通知" maxLength={256} />
      </Form.Item>

      <Form.Item label="描述" name="description">
        <Input.TextArea placeholder="可选备注说明" autoSize={{ minRows: 2 }} maxLength={2000} />
      </Form.Item>

      <Form.Item
        label="通知渠道"
        name="provider"
        rules={[{ required: true, message: "请选择通知渠道" }]}
      >
        <Select
          options={WEBHOOK_PROVIDERS.map((value) => ({
            value,
            label: webhookProviderLabels[value],
          }))}
          onChange={(nextProvider: WebhookProvider) => {
            resetSecretField(nextProvider);
          }}
        />
      </Form.Item>

      {provider === "qq_bot" ? (
        <>
          <Form.Item
            label="QQ 机器人 AppID"
            name="appId"
            rules={[{ required: true, whitespace: true, message: "请输入 AppID" }]}
          >
            <Input
              placeholder="请输入 QQ 开放平台机器人 AppID"
              maxLength={128}
              onChange={(event) => {
                const nextTrimmedAppId = event.target.value.trim();
                if (nextTrimmedAppId === lastTrimmedAppIdRef.current) return;
                lastTrimmedAppIdRef.current = nextTrimmedAppId;
                resetSecretField("qq_bot");
              }}
            />
          </Form.Item>
          <Form.Item
            label="推送目标类型"
            name="targetType"
            rules={[{ required: true, message: "请选择推送目标类型" }]}
          >
            <Select
              options={QQ_BOT_TARGET_TYPES.map((value) => ({
                value,
                label: qqBotTargetTypeLabels[value],
              }))}
            />
          </Form.Item>
          <Form.Item
            label="推送目标 ID"
            name="targetId"
            rules={[{ required: true, whitespace: true, message: "请输入推送目标 ID" }]}
            help="群聊填写 group_openid，私聊填写 openid，频道填写子频道 channel_id。"
          >
            <Input placeholder="请输入目标 OpenID 或子频道 ID" maxLength={128} />
          </Form.Item>
          <Form.Item label="沙箱环境" name="sandbox" valuePropName="checked">
            <Switch checkedChildren="沙箱" unCheckedChildren="正式" />
          </Form.Item>
        </>
      ) : (
        <Form.Item
          label="Webhook URL"
          name="url"
          rules={[{ required: true, whitespace: true, message: "请输入 Webhook URL" }]}
          help={
            provider === "feishu"
              ? "需填写飞书自定义机器人 Webhook 地址。"
              : provider === "wecom"
                ? "需填写企业微信群机器人 Webhook 地址。"
                : "需填写可从服务端访问的 HTTPS/HTTP 回调地址。"
          }
        >
          <Input placeholder="https://..." maxLength={2048} />
        </Form.Item>
      )}

      {provider !== "wecom" && (
        <>
          <Form.Item
            label={
              provider === "qq_bot"
                ? "QQ 机器人 AppSecret"
                : provider === "feishu"
                  ? "签名校验密钥（可选）"
                  : "HMAC 签名密钥（可选）"
            }
            name="secret"
            rules={[
              ({ getFieldValue }) =>
                isSecretRequired(
                  getFieldValue("provider") as WebhookProvider | undefined,
                  getFieldValue("appId") as string | undefined,
                )
                  ? { required: true, whitespace: true, message: "请输入密钥" }
                  : { required: false },
            ]}
            help={
              providerChanged
                ? "切换渠道后不会沿用旧密钥，如需签名或鉴权请重新填写。"
                : qqAppIdChanged
                  ? "修改 AppID 后必须重新填写对应的 AppSecret。"
                  : isEditing && editingWebhook.hasSecret
                    ? "当前已配置密钥。留空将保留原密钥，填写新值将覆盖。"
                    : undefined
            }
          >
            <Input.Password
              disabled={clearSecret}
              placeholder={
                isEditing && editingWebhook.hasSecret && !mustProvideSecret
                  ? "留空则保留当前密钥"
                  : "请输入密钥"
              }
              maxLength={512}
              autoComplete="new-password"
            />
          </Form.Item>

          {canClearSecret && !secretValue.trim() && (
            <Form.Item name="clearSecret" valuePropName="checked" className="-mt-3">
              <Checkbox>清除已保存的密钥</Checkbox>
            </Form.Item>
          )}
        </>
      )}

      <Form.Item
        label="订阅事件"
        name="events"
        rules={[{ required: true, type: "array", min: 1, message: "请至少选择一个订阅事件" }]}
      >
        <Checkbox.Group className="w-full">
          <Space orientation="vertical" size={8} className="w-full">
            {eventDefinitions.map((item) => (
              <div
                key={item.event}
                className="rounded-lg border border-slate-200 px-3 py-2 bg-slate-50/50"
              >
                <Checkbox value={item.event} className="w-full">
                  <Space orientation="vertical" size={2}>
                    <Space size={6} wrap>
                      <Text strong>{item.label}</Text>
                      <Text code>{item.event}</Text>
                    </Space>
                    <Text type="secondary" className="text-xs">
                      {item.description}
                    </Text>
                  </Space>
                </Checkbox>
              </div>
            ))}
          </Space>
        </Checkbox.Group>
      </Form.Item>

      <Form.Item label="启用状态" name="enabled" valuePropName="checked">
        <Switch checkedChildren="已启用" unCheckedChildren="已禁用" />
      </Form.Item>

      <Flex justify="flex-end" gap={8} style={{ marginTop: 16 }}>
        <Button onClick={onClose} disabled={submitting}>
          取消
        </Button>
        <Button type="primary" htmlType="submit" loading={submitting}>
          {isEditing ? "保存" : "创建"}
        </Button>
      </Flex>
    </Form>
  );
}
