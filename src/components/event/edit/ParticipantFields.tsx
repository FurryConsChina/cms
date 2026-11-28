import { useState } from "react";
import { useSWRConfig } from "swr";
import { customAlphabet } from "nanoid";
import { IconPlus, IconRefresh } from "@tabler/icons-react";
import {
  App,
  Button,
  Col,
  Divider,
  Flex,
  Form,
  Input,
  InputNumber,
  Modal,
  Row,
  Select,
  Space,
  Switch,
  Tooltip,
  type FormInstance,
} from "antd";
import { ProfileAPI, profileSchema } from "@/api/cms/profile";
import { DateListInput } from "@/components/common/Fields";
import GalleryFields from "@/components/media/GalleryFields";
import OrganizationSelector from "@/components/organization/OrganizationSelector";
import ProfileSelector from "@/components/profile/ProfileSelector";
import { toOptions } from "@/consts/labels";
import { publishStatusLabels } from "@/consts/publishStatus";
import useAuthStore from "@/stores/auth";
import { apiErrorMessage } from "@/utils/apiError";
import { toNullable } from "@/utils/form";
import { isPlatform } from "@/utils/permissions";

const roles = { guest: "嘉宾", exhibitor: "展商", sponsor: "赞助商", media: "媒体" };
const profileKinds = { individual: "个人", group: "团体", brand: "品牌", media: "媒体" };

const generateSlug = customAlphabet("abcdefghijklmnopqrstuvwxyz0123456789", 8);

export default function ParticipantFields({
  form,
  disabled,
  onBusyChange,
  suggestedName,
  showPublishStatus = false,
}: {
  form: FormInstance;
  disabled: boolean;
  onBusyChange: (key: string, busy: boolean) => void;
  suggestedName?: string;
  showPublishStatus?: boolean;
}) {
  const { message } = App.useApp();
  const { mutate } = useSWRConfig();
  const platform = isPlatform(useAuthStore((state) => state.user?.role));
  const subjectType = Form.useWatch("subjectType", form) as "profile" | "organization" | undefined;

  const [quickCreateOpen, setQuickCreateOpen] = useState(false);
  const [creatingProfile, setCreatingProfile] = useState(false);
  const [quickForm] = Form.useForm();

  const openQuickCreate = () => {
    quickForm.resetFields();
    quickForm.setFieldsValue({
      name: suggestedName ?? "",
      slug: generateSlug(),
      kind: "individual",
      status: "active",
      publishStatus: "published",
      description: "",
    });
    setQuickCreateOpen(true);
  };

  const handleQuickCreate = async (values: Record<string, unknown>) => {
    if (creatingProfile) return;
    const parsed = profileSchema.safeParse(
      toNullable({
        ...values,
        status: "active",
        avatar: null,
        portrait: [],
        gallery: [],
      }),
    );
    if (!parsed.success) {
      quickForm.setFields(
        parsed.error.issues
          .filter((issue) => issue.path.length)
          .map((issue) => ({ name: issue.path as (string | number)[], errors: [issue.message] })),
      );
      message.error(parsed.error.issues[0]?.message ?? "请检查填写内容");
      return;
    }
    setCreatingProfile(true);
    try {
      const created = await ProfileAPI.create(parsed.data, platform);
      await mutate((key: unknown) => Array.isArray(key) && key[0] === "profile-selector");
      form.setFields([
        { name: "subjectType", value: "profile", touched: true },
        { name: "profileId", value: created.id, touched: true },
        { name: "organizationId", value: null, touched: true },
      ]);
      message.success(`已创建并选中“${created.name}”`);
      setQuickCreateOpen(false);
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setCreatingProfile(false);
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

      <Form.Item
        label={
          <Flex align="center" gap={8}>
            <span>参加者</span>
            {subjectType !== "organization" && (
              <Button
                type="link"
                size="small"
                icon={<IconPlus size={13} />}
                disabled={disabled}
                style={{ padding: 0, height: "auto" }}
                onClick={openQuickCreate}
              >
                快速新建嘉宾 / 品牌
              </Button>
            )}
          </Flex>
        }
        required
      >
        <Space.Compact block>
          <Form.Item name="subjectType" noStyle>
            <Select
              aria-label="参加者来源"
              style={{ width: 132, flexShrink: 0 }}
              options={[
                { value: "profile", label: "嘉宾 / 品牌" },
                { value: "organization", label: "展会主办方" },
              ]}
            />
          </Form.Item>
          {subjectType === "organization" ? (
            <Form.Item
              name="organizationId"
              noStyle
              rules={[{ required: true, message: "请选择展会主办方" }]}
            >
              <OrganizationSelector
                initialSearch={suggestedName}
                antdSelectProps={{ allowClear: true, style: { width: "100%" } }}
              />
            </Form.Item>
          ) : (
            <Form.Item
              name="profileId"
              noStyle
              rules={[{ required: true, message: "请选择嘉宾 / 品牌" }]}
            >
              <ProfileSelector
                initialSearch={suggestedName}
                antdSelectProps={{ style: { width: "100%" } }}
              />
            </Form.Item>
          )}
        </Space.Compact>
      </Form.Item>

      <Row gutter={16}>
        <Col xs={24} sm={showPublishStatus ? 12 : 24}>
          <Form.Item
            label="参加角色"
            name="role"
            rules={[{ required: true, message: "请选择参加角色" }]}
          >
            <Select options={toOptions(roles)} placeholder="请选择参加角色" />
          </Form.Item>
        </Col>
        {showPublishStatus && (
          <Col xs={24} sm={12}>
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

      <Form.Item label="出席日期" name="appearanceDates" extra="留空表示全部日期">
        <DateListInput />
      </Form.Item>

      <Row gutter={16}>
        <Col xs={24} sm={10}>
          <Form.Item label="摊位号" name="booth">
            <Input maxLength={64} placeholder="例如 A12" />
          </Form.Item>
        </Col>
        <Col xs={24} sm={10}>
          <Form.Item label="级别" name="tier">
            <Input maxLength={64} placeholder="例如 金牌赞助" />
          </Form.Item>
        </Col>
        <Col xs={24} sm={4}>
          <Form.Item label="重点展示" name="isFeatured" valuePropName="checked">
            <Switch />
          </Form.Item>
        </Col>
      </Row>

      <Form.Item label="参展介绍" name="description">
        <Input.TextArea autoSize={{ minRows: 3 }} placeholder="选填" />
      </Form.Item>

      <Divider titlePlacement="start">图片</Divider>
      <GalleryFields
        name="portrait"
        label="形象图"
        layout="list"
        disabled={disabled}
        onBusyChange={onBusyChange}
      />
      <GalleryFields
        name="gallery"
        label="相册"
        layout="list"
        disabled={disabled}
        onBusyChange={onBusyChange}
      />

      <Modal
        title="快速新建嘉宾 / 品牌"
        open={quickCreateOpen}
        onCancel={() => !creatingProfile && setQuickCreateOpen(false)}
        onOk={() => quickForm.submit()}
        okText="创建并选中"
        cancelText="取消"
        confirmLoading={creatingProfile}
        destroyOnHidden
      >
        <Form
          form={quickForm}
          layout="vertical"
          onFinish={(values: Record<string, unknown>) => {
            handleQuickCreate(values).catch((error: unknown) =>
              message.error(apiErrorMessage(error)),
            );
          }}
        >
          <Form.Item label="名称" name="name" rules={[{ required: true, message: "请填写名称" }]}>
            <Input placeholder="例如 嘉宾昵称、社团或品牌名称" />
          </Form.Item>
          <Row gutter={12}>
            <Col span={12}>
              <Form.Item label="唯一标识（slug）" required>
                <Space.Compact block>
                  <Form.Item
                    name="slug"
                    noStyle
                    rules={[
                      { required: true, message: "请填写标识" },
                      { min: 2, message: "至少需要 2 个字符" },
                      {
                        pattern: /^[a-zA-Z0-9-]+$/,
                        message: "仅支持字母、数字和连字符",
                      },
                    ]}
                  >
                    <Input maxLength={64} placeholder="例如 alpha-studio" />
                  </Form.Item>
                  <Tooltip title="随机生成">
                    <Button
                      icon={<IconRefresh size={15} />}
                      aria-label="随机生成唯一标识"
                      disabled={creatingProfile}
                      onClick={() => quickForm.setFieldValue("slug", generateSlug())}
                    />
                  </Tooltip>
                </Space.Compact>
              </Form.Item>
            </Col>
            <Col span={12}>
              <Form.Item
                label="类型"
                name="kind"
                rules={[{ required: true, message: "请选择类型" }]}
              >
                <Select options={toOptions(profileKinds)} />
              </Form.Item>
            </Col>
          </Row>
          <Form.Item
            label="发布状态"
            name="publishStatus"
            rules={[{ required: true, message: "请选择发布状态" }]}
          >
            <Select options={toOptions(publishStatusLabels)} />
          </Form.Item>
          <Form.Item label="简介" name="description">
            <Input.TextArea autoSize={{ minRows: 2 }} placeholder="选填" />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
