import { useState } from "react";
import { useNavigate, useParams } from "react-router";
import useSWR from "swr";
import {
  Alert,
  App,
  Button,
  Descriptions,
  Form,
  Flex,
  Input,
  Modal,
  Space,
  Table,
  Tabs,
  Tag,
  Typography,
} from "antd";
import { AccessAPI } from "@/api/cms/access";
import type { EntityKind, Invitation, Member } from "@/types/access";
import { auditActionLabel, targetTypeLabels } from "@/consts/labels";
import useAuthStore from "@/stores/auth";
import { apiErrorMessage } from "@/utils/apiError";
import DefaultContainer from "@/components/layout/Container";
import { IconArrowLeft, IconCirclePlus } from "@tabler/icons-react";

const inviteLink = (kind: EntityKind, token: string) =>
  `${window.location.origin}/dashboard/access?kind=${kind}&token=${encodeURIComponent(token)}`;

export function OrganizationAccessPage() {
  return <EntityAccess kind="organization" />;
}
export function ProfileAccessPage() {
  return <EntityAccess kind="profile" />;
}
export default function EntityAccess({ kind }: { kind: EntityKind }) {
  const { entityId } = useParams();
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const user = useAuthStore((state) => state.user);
  const memberLabel = kind === "profile" ? "协作者" : "成员";
  const id = entityId!;
  const [memberPage, setMemberPage] = useState(1);
  const [auditPage, setAuditPage] = useState(1);
  const [tab, setTab] = useState("members");
  const [inviteOpen, setInviteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [createdToken, setCreatedToken] = useState<string>();
  const [form] = Form.useForm();
  const {
    data: entity,
    error: entityError,
    isValidating: validatingEntity,
    mutate: refreshEntity,
  } = useSWR<Awaited<ReturnType<typeof AccessAPI.entityName>>, unknown>(
    ["access-entity", kind, id],
    () => AccessAPI.entityName(kind, id),
    {
      shouldRetryOnError: false,
      onError: (error: unknown) => {
        message.error(`加载实体失败：${apiErrorMessage(error)}`);
      },
    },
  );
  const {
    data: members,
    error: membersError,
    isLoading: loadingMembers,
    isValidating: validatingMembers,
    mutate: refreshMembers,
  } = useSWR<Awaited<ReturnType<typeof AccessAPI.members>>, unknown>(
    ["members", kind, id, memberPage],
    () => AccessAPI.members(kind, id, { current: memberPage, pageSize: 20 }),
    {
      shouldRetryOnError: false,
      onError: (error: unknown) => {
        message.error(`加载${memberLabel}失败：${apiErrorMessage(error)}`);
      },
    },
  );
  const canManage = !!members && !membersError;
  const currentMember = members?.records.find((member) => member.userId === user?.id);
  const showLeaveButton = !canManage || !!currentMember;
  const {
    data: invitations,
    error: invitesError,
    isValidating: validatingInvites,
    mutate: refreshInvites,
  } = useSWR<Awaited<ReturnType<typeof AccessAPI.invitations>>, unknown>(
    canManage ? ["invitations", kind, id] : null,
    () => AccessAPI.invitations(kind, id),
    {
      shouldRetryOnError: false,
      onError: (error: unknown) => {
        message.error(`加载邀请失败：${apiErrorMessage(error)}`);
      },
    },
  );
  const {
    data: audit,
    error: auditError,
    isValidating: validatingAudit,
    mutate: refreshAudit,
  } = useSWR<Awaited<ReturnType<typeof AccessAPI.auditLogs>>, unknown>(
    tab === "audit" && kind === "organization" && canManage ? ["audit", id, auditPage] : null,
    () => AccessAPI.auditLogs(id, { current: auditPage, pageSize: 20 }),
    {
      shouldRetryOnError: false,
      onError: (error: unknown) => {
        message.error(`加载操作日志失败：${apiErrorMessage(error)}`);
      },
    },
  );
  const run = async (work: () => Promise<unknown>, refresh: () => unknown) => {
    try {
      await work();
      message.success("操作成功");
      await refresh();
    } catch (e) {
      message.error(apiErrorMessage(e));
      throw e;
    }
  };
  if (entityError)
    return (
      <DefaultContainer>
        <Button
          loading={validatingEntity}
          onClick={() => {
            refreshEntity().catch((error: unknown) => message.error(apiErrorMessage(error)));
          }}
        >
          重试
        </Button>
      </DefaultContainer>
    );
  return (
    <div className="space-y-4">
      <DefaultContainer className="sticky top-0 z-20">
        <Flex justify="space-between" align="center" wrap gap={12}>
          <Space align="center">
            <Button
              type="text"
              aria-label="返回列表"
              icon={<IconArrowLeft size={18} />}
              onClick={() => void navigate(`/dashboard/${kind}`)}
            />
            <Typography.Title level={3} className="m-0">
              {entity?.name ?? `${memberLabel}管理`}
            </Typography.Title>
          </Space>
          <Space wrap>
            {canManage && (
              <Button
                type="primary"
                icon={<IconCirclePlus size={16} stroke={1.5} />}
                onClick={() => setInviteOpen(true)}
              >
                邀请{memberLabel}
              </Button>
            )}
            {showLeaveButton && (
              <Button
                danger
                disabled={currentMember?.role === "owner"}
                onClick={() =>
                  modal.confirm({
                    title: "退出此实体？",
                    content: "退出后将失去相应管理权限。所有者不能通过此入口退出。",
                    onOk: async () => {
                      await run(
                        () => AccessAPI.leave(kind, id),
                        () => {},
                      );
                      void navigate(`/dashboard/${kind}`);
                    },
                  })
                }
              >
                退出{memberLabel}关系
              </Button>
            )}
          </Space>
        </Flex>
      </DefaultContainer>
      <Alert
        type="info"
        title={`所有者可邀请和移除${memberLabel}；所有者转移暂不支持。普通${memberLabel}可以主动退出。`}
      />
      <Tabs
        activeKey={tab}
        onChange={setTab}
        items={[
          {
            key: "members",
            label: memberLabel,
            children: (
              <Table<Member>
                rowKey="id"
                title={
                  membersError
                    ? () => (
                        <Button
                          loading={validatingMembers}
                          onClick={() => {
                            refreshMembers().catch((error: unknown) =>
                              message.error(apiErrorMessage(error)),
                            );
                          }}
                        >
                          重试
                        </Button>
                      )
                    : undefined
                }
                locale={membersError ? { emptyText: null } : undefined}
                loading={loadingMembers}
                dataSource={members?.records ?? []}
                pagination={{
                  current: memberPage,
                  pageSize: 20,
                  total: members?.total,
                  onChange: setMemberPage,
                  showSizeChanger: false,
                }}
                columns={[
                  { title: "名称", dataIndex: "name" },
                  { title: "邮箱", dataIndex: "email" },
                  {
                    title: "角色",
                    render: (_, v) => <Tag>{v.role === "owner" ? "所有者" : memberLabel}</Tag>,
                  },
                  {
                    title: "操作",
                    render: (_, v) => (
                      <Button
                        danger
                        disabled={!canManage || v.role === "owner" || v.userId === user?.id}
                        onClick={() =>
                          modal.confirm({
                            title: `移除${memberLabel} ${v.name}？`,
                            onOk: () =>
                              run(() => AccessAPI.removeMember(kind, id, v.id), refreshMembers),
                          })
                        }
                      >
                        移除
                      </Button>
                    ),
                  },
                ]}
              />
            ),
          },
          {
            key: "invitations",
            label: "邀请",
            disabled: !canManage,
            children: (
              <>
                {invitesError && (
                  <Button
                    className="mb-4"
                    loading={validatingInvites}
                    onClick={() => {
                      refreshInvites().catch((error: unknown) =>
                        message.error(apiErrorMessage(error)),
                      );
                    }}
                  >
                    重试
                  </Button>
                )}
                <Table<Invitation>
                  rowKey="id"
                  locale={invitesError ? { emptyText: null } : undefined}
                  dataSource={invitations ?? []}
                  columns={[
                    { title: "邮箱", dataIndex: "email" },
                    {
                      title: "有效期",
                      render: (_, v) => new Date(v.expiresAt).toLocaleString("zh-CN"),
                    },
                    {
                      title: "状态",
                      render: (_, v) =>
                        v.revokedAt
                          ? "已撤销"
                          : v.acceptedAt
                            ? "已接受"
                            : new Date(v.expiresAt).getTime() < Date.now()
                              ? "已过期"
                              : "待接受",
                    },
                    {
                      title: "操作",
                      render: (_, v) => (
                        <Button
                          danger
                          disabled={
                            !!v.revokedAt ||
                            !!v.acceptedAt ||
                            new Date(v.expiresAt).getTime() <= Date.now()
                          }
                          onClick={() =>
                            modal.confirm({
                              title: "撤销邀请？",
                              onOk: () =>
                                run(() => AccessAPI.revokeInvitation(kind, v.id), refreshInvites),
                            })
                          }
                        >
                          撤销
                        </Button>
                      ),
                    },
                  ]}
                />
              </>
            ),
          },
          ...(kind === "organization"
            ? [
                {
                  key: "audit",
                  label: "操作日志",
                  disabled: !canManage,
                  children: (
                    <>
                      {auditError && (
                        <Button
                          className="mb-4"
                          loading={validatingAudit}
                          onClick={() => {
                            refreshAudit().catch((error: unknown) =>
                              message.error(apiErrorMessage(error)),
                            );
                          }}
                        >
                          重试
                        </Button>
                      )}
                      <Table
                        rowKey="id"
                        locale={auditError ? { emptyText: null } : undefined}
                        dataSource={audit?.records ?? []}
                        pagination={{
                          current: auditPage,
                          pageSize: 20,
                          total: audit?.total,
                          onChange: setAuditPage,
                          showSizeChanger: false,
                        }}
                        columns={[
                          {
                            title: "时间",
                            render: (_, v) => new Date(v.createdAt).toLocaleString("zh-CN"),
                          },
                          { title: "操作", render: (_, v) => auditActionLabel(v.action) },
                          {
                            title: "操作者",
                            render: (_, v) => v.actor?.name ?? v.actor?.email ?? "系统",
                          },
                          {
                            title: "对象",
                            render: (_, v) => targetTypeLabels[v.targetType] ?? v.targetType,
                          },
                        ]}
                        expandable={{
                          expandedRowRender: (v) => (
                            <Descriptions
                              column={1}
                              items={Object.entries(v.metadata).map(([label, value]) => ({
                                key: label,
                                label,
                                children:
                                  typeof value === "object" ? JSON.stringify(value) : String(value),
                              }))}
                            />
                          ),
                        }}
                      />
                    </>
                  ),
                },
              ]
            : []),
        ]}
      />
      <Modal
        title={`邀请${memberLabel}`}
        open={inviteOpen}
        onCancel={() => setInviteOpen(false)}
        onOk={() => form.submit()}
        confirmLoading={busy}
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={async ({ email }: { email: string }) => {
            setBusy(true);
            try {
              const result = await AccessAPI.invite(kind, id, email);
              setCreatedToken(result.token);
              setInviteOpen(false);
              form.resetFields();
              await refreshInvites();
            } catch (e) {
              message.error(apiErrorMessage(e));
            } finally {
              setBusy(false);
            }
          }}
        >
          <Form.Item
            label={`${memberLabel}邮箱`}
            name="email"
            rules={[{ required: true }, { type: "email" }, { max: 254 }]}
          >
            <Input />
          </Form.Item>
        </Form>
      </Modal>
      <Modal
        title="邀请已生成"
        open={!!createdToken}
        onCancel={() => setCreatedToken(undefined)}
        footer={<Button onClick={() => setCreatedToken(undefined)}>完成</Button>}
      >
        <Alert
          type="warning"
          showIcon
          title="这个链接只显示一次。关闭前请复制并发给对方。"
          className="mb-4"
        />
        <Typography.Paragraph>
          对方使用被邀请的邮箱登录后，打开链接即可接受邀请。
        </Typography.Paragraph>
        {createdToken && (
          <Typography.Paragraph copyable={{ tooltips: ["复制邀请链接", "已复制"] }} code>
            {inviteLink(kind, createdToken)}
          </Typography.Paragraph>
        )}
      </Modal>
    </div>
  );
}
