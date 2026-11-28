import { useState } from "react";
import { useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  App,
  Button,
  Dropdown,
  Flex,
  Modal,
  Select,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
  type MenuProps,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import {
  IconBan,
  IconCheck,
  IconCode,
  IconKeyOff,
  IconLogout,
  IconMenu,
  IconRefresh,
  IconUserCog,
} from "@tabler/icons-react";
import dayjs from "dayjs";
import { AdminApplicationApi } from "@/api/cms/admin/application";
import { AdminUserApi } from "@/api/cms/admin/user";
import TableFilterDropdown from "@/components/common/TableFilterDropdown";
import DefaultContainer from "@/components/layout/Container";
import useAuthStore from "@/stores/auth";
import { UserRole, UserRoleText, type AdminUser, type UserStatusFilter } from "@/types/user";
import { apiErrorMessage } from "@/utils/apiError";
import { isAdmin } from "@/utils/permissions";

const { Title, Text } = Typography;

const roleOptions = Object.values(UserRole).map((role) => ({
  value: role,
  label: UserRoleText[role],
}));

const roleTagColor: Record<UserRole, string> = {
  [UserRole.Admin]: "purple",
  [UserRole.Editor]: "blue",
  [UserRole.User]: "default",
};

const statusOptions: { value: UserStatusFilter; label: string }[] = [
  { value: "active", label: "已启用" },
  { value: "pending_approval", label: "待审批" },
  { value: "pending_verification", label: "待验证邮箱" },
  { value: "disabled", label: "已禁用" },
];

const isPendingApproval = (user: AdminUser) =>
  !user.disabledAt && !!user.emailVerifiedAt && !user.approvedAt;

export default function AdminUsersPage() {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const currentUserId = useAuthStore((state) => state.user?.id);
  const admin = useAuthStore((state) => isAdmin(state.user?.role));

  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState<string | undefined>();
  const [role, setRole] = useState<UserRole | undefined>();
  const [status, setStatus] = useState<UserStatusFilter | undefined>();
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [roleEditingUser, setRoleEditingUser] = useState<AdminUser | null>(null);
  const [nextRole, setNextRole] = useState<UserRole>(UserRole.User);

  const { data, isPending, isFetching, refetch } = useQuery({
    queryKey: ["admin-user-list", current, pageSize, search ?? "", role ?? "", status ?? ""],
    queryFn: () =>
      AdminUserApi.list({
        current,
        pageSize,
        search,
        role,
        status,
      }),
    enabled: !!currentUserId && admin,
  });

  const selectedIncludesSelf = !!currentUserId && selectedRowKeys.includes(currentUserId);
  const selectedPendingApprovalIds = (data?.records ?? [])
    .filter((user) => selectedRowKeys.includes(user.id) && isPendingApproval(user))
    .map((user) => user.id);

  const resetFilters = () => {
    setSearch(undefined);
    setRole(undefined);
    setStatus(undefined);
    setCurrent(1);
    setSelectedRowKeys([]);
  };

  const handleApprove = (userIds: string[]) => {
    if (!userIds.length) return;
    const isBatch = userIds.length > 1;
    modal.confirm({
      title: isBatch ? `确认审批通过选中的 ${userIds.length} 名用户吗？` : "确认审批通过该用户吗？",
      content: "审批通过后，目标用户将可以正常登录并使用开发者功能。",
      okText: "确认通过",
      cancelText: "取消",
      onOk: async () => {
        setBusy(true);
        try {
          const result = await AdminUserApi.batchApprove({ userIds });
          message.success(`已审批通过 ${result.approvedCount} 名用户`);
          setSelectedRowKeys((prev) => prev.filter((id) => !userIds.includes(id)));
          await refetch();
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleUpdateStatus = (userIds: string[], disabled: boolean) => {
    const isBatch = userIds.length > 1;
    modal.confirm({
      title: disabled
        ? isBatch
          ? `确认禁用选中的 ${userIds.length} 名用户吗？`
          : "确认禁用该用户吗？"
        : isBatch
          ? `确认启用选中的 ${userIds.length} 名用户吗？`
          : "确认启用该用户吗？",
      content: disabled
        ? "禁用后将同步清除目标用户的全部登录会话，目标用户将无法继续访问系统。"
        : "启用后目标用户将可以正常登录系统。",
      okText: disabled ? "确认禁用" : "确认启用",
      okButtonProps: disabled ? { danger: true } : undefined,
      cancelText: "取消",
      onOk: async () => {
        setBusy(true);
        try {
          const result = await AdminUserApi.batchStatus({ userIds, disabled });
          if (disabled) {
            message.success(
              `已禁用 ${result.updatedCount} 名用户，吊销 ${result.revokedSessions ?? 0} 个登录会话`,
            );
          } else {
            message.success(`已启用 ${result.updatedCount} 名用户`);
          }
          setSelectedRowKeys((prev) => prev.filter((id) => !userIds.includes(id)));
          await refetch();
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleRevokeSessions = (userIds: string[]) => {
    const isBatch = userIds.length > 1;
    modal.confirm({
      title: isBatch
        ? `确认吊销选中的 ${userIds.length} 名用户的登录会话吗？`
        : "确认吊销该用户的登录会话吗？",
      content: "目标用户的全部登录令牌将立即失效，需重新登录。",
      okText: "确认吊销",
      okButtonProps: { danger: true },
      cancelText: "取消",
      onOk: async () => {
        setBusy(true);
        try {
          const result = await AdminUserApi.batchRevokeTokens({ userIds });
          message.success(`已吊销 ${result.revokedCount} 个登录会话`);
          setSelectedRowKeys((prev) => prev.filter((id) => !userIds.includes(id)));
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleRevokeAppTokens = (userIds: string[]) => {
    const isBatch = userIds.length > 1;
    modal.confirm({
      title: isBatch
        ? `确认吊销选中的 ${userIds.length} 名用户的应用访问令牌吗？`
        : "确认吊销该用户全部应用的访问令牌吗？",
      content: "目标用户名下所有应用的有效访问令牌将被禁用，使用这些令牌的接口请求将立即失效。",
      okText: "确认吊销",
      okButtonProps: { danger: true },
      cancelText: "取消",
      onOk: async () => {
        setBusy(true);
        try {
          const result = await AdminApplicationApi.batchRevokeTokens({ userIds });
          message.success(`已禁用 ${result.revokedCount} 个应用访问令牌`);
          setSelectedRowKeys((prev) => prev.filter((id) => !userIds.includes(id)));
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleSubmitRole = async () => {
    if (!roleEditingUser || (roleEditingUser.role as UserRole) === nextRole) return;
    setBusy(true);
    try {
      await AdminUserApi.updateRole(roleEditingUser.id, { role: nextRole });
      message.success("用户角色已更新");
      setRoleEditingUser(null);
      await refetch();
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const columns: ColumnsType<AdminUser> = [
    {
      title: "用户名",
      dataIndex: "name",
      key: "name",
      filteredValue: search ? [search] : null,
      filterDropdown: (props) => (
        <TableFilterDropdown {...props} placeholder="搜索用户名或邮箱" confirmText="搜索" />
      ),
      render: (_, record) => (
        <Space size={6}>
          <Text strong>{record.name}</Text>
          {record.id === currentUserId && <Tag color="blue">当前账号</Tag>}
        </Space>
      ),
    },
    {
      title: "邮箱",
      dataIndex: "email",
      key: "email",
      render: (value: string) => <Text copyable>{value}</Text>,
    },
    {
      title: "角色",
      dataIndex: "role",
      key: "role",
      width: 110,
      filters: roleOptions.map(({ value, label }) => ({ text: label, value })),
      filterMultiple: false,
      filteredValue: role ? [role] : null,
      render: (value: string) => {
        const userRole = value as UserRole;
        return (
          <Tag color={roleTagColor[userRole] ?? "default"}>{UserRoleText[userRole] ?? value}</Tag>
        );
      },
    },
    {
      title: "状态",
      dataIndex: "disabledAt",
      key: "status",
      width: 120,
      filters: statusOptions.map(({ value, label }) => ({ text: label, value })),
      filterMultiple: false,
      filteredValue: status ? [status] : null,
      render: (_, record) => {
        if (record.disabledAt) {
          return (
            <Tooltip title={`禁用时间：${dayjs(record.disabledAt).format("YYYY/MM/DD HH:mm:ss")}`}>
              <Tag color="red">已禁用</Tag>
            </Tooltip>
          );
        }
        if (!record.emailVerifiedAt) {
          return <Tag color="default">待验证邮箱</Tag>;
        }
        if (!record.approvedAt) {
          return (
            <Tooltip
              title={`邮箱验证时间：${dayjs(record.emailVerifiedAt).format("YYYY/MM/DD HH:mm:ss")}`}
            >
              <Tag color="orange">待审批</Tag>
            </Tooltip>
          );
        }
        return (
          <Tooltip title={`审批时间：${dayjs(record.approvedAt).format("YYYY/MM/DD HH:mm:ss")}`}>
            <Tag color="green">已启用</Tag>
          </Tooltip>
        );
      },
    },
    {
      title: "创建时间",
      dataIndex: "createdAt",
      key: "createdAt",
      width: 180,
      render: (value: string | null) => (value ? dayjs(value).format("YYYY/MM/DD HH:mm:ss") : "—"),
    },
    {
      title: "更新时间",
      dataIndex: "updatedAt",
      key: "updatedAt",
      width: 180,
      render: (value: string | null) => (value ? dayjs(value).format("YYYY/MM/DD HH:mm:ss") : "—"),
    },
    {
      title: "操作",
      key: "action",
      width: 150,
      render: (_, record) => {
        const isSelf = record.id === currentUserId;
        const isDisabled = !!record.disabledAt;
        const pendingApproval = isPendingApproval(record);
        const menuItems: MenuProps["items"] = [
          {
            key: "change-role",
            icon: <IconUserCog size={14} />,
            label: "修改角色",
            disabled: isSelf,
            onClick: () => {
              setRoleEditingUser(record);
              setNextRole(record.role as UserRole);
            },
          },
          ...(pendingApproval
            ? [
                {
                  key: "disable",
                  icon: <IconBan size={14} />,
                  label: "禁用",
                  danger: true,
                  disabled: isSelf,
                  onClick: () => handleUpdateStatus([record.id], true),
                },
              ]
            : []),
          {
            key: "revoke-sessions",
            icon: <IconLogout size={14} />,
            label: "吊销登录会话",
            onClick: () => handleRevokeSessions([record.id]),
          },
          {
            key: "revoke-app-tokens",
            icon: <IconKeyOff size={14} />,
            label: "吊销应用令牌",
            onClick: () => handleRevokeAppTokens([record.id]),
          },
          {
            key: "view-apps",
            icon: <IconCode size={14} />,
            label: "查看名下应用",
            onClick: () => void navigate(`/admin/application?userId=${record.id}`),
          },
        ];

        const primaryBtn = pendingApproval ? (
          <Button
            size="small"
            type="primary"
            disabled={busy}
            icon={<IconCheck size={14} />}
            onClick={() => handleApprove([record.id])}
          >
            审批通过
          </Button>
        ) : isDisabled ? (
          <Button
            size="small"
            type="primary"
            ghost
            disabled={busy}
            icon={<IconCheck size={14} />}
            onClick={() => handleUpdateStatus([record.id], false)}
          >
            启用
          </Button>
        ) : (
          <Button
            size="small"
            danger
            disabled={isSelf || busy}
            icon={<IconBan size={14} />}
            onClick={() => handleUpdateStatus([record.id], true)}
          >
            禁用
          </Button>
        );

        return (
          <Space size="small">
            {isSelf && !isDisabled && !pendingApproval ? (
              <Tooltip title="不能禁用当前登录账号">{primaryBtn}</Tooltip>
            ) : (
              primaryBtn
            )}
            <Dropdown menu={{ items: menuItems }} trigger={["click"]}>
              <Button size="small" icon={<IconMenu size={14} />} disabled={busy} />
            </Dropdown>
          </Space>
        );
      },
    },
  ];

  const hasFilters = !!(search || role || status);

  return (
    <>
      <DefaultContainer className="sticky top-0 z-20">
        <Flex justify="space-between" align="center" wrap gap={12}>
          <Title level={3} className="m-0">
            用户管理
          </Title>

          <Space>
            {hasFilters && <Button onClick={resetFilters}>重置筛选</Button>}
            <Button
              icon={<IconRefresh size={16} stroke={1.5} />}
              loading={isFetching}
              onClick={() => void refetch()}
            >
              刷新
            </Button>
          </Space>
        </Flex>
      </DefaultContainer>

      <div className="shadow-sm mt-4 p-4 rounded-xl bg-white space-y-4">
        {selectedRowKeys.length > 0 && (
          <Flex
            justify="space-between"
            align="center"
            wrap
            gap={12}
            className="px-3 py-2 rounded-lg bg-slate-50 border border-slate-200"
          >
            <Space>
              <Text>已选择 {selectedRowKeys.length} 名用户</Text>
              <Button type="link" size="small" onClick={() => setSelectedRowKeys([])}>
                取消选择
              </Button>
            </Space>
            <Space wrap>
              {selectedPendingApprovalIds.length > 0 ? (
                <Button
                  size="small"
                  type="primary"
                  disabled={busy}
                  icon={<IconCheck size={14} />}
                  onClick={() => handleApprove(selectedPendingApprovalIds)}
                >
                  批量审批 ({selectedPendingApprovalIds.length})
                </Button>
              ) : (
                <Tooltip title="所选用户中没有待审批账号">
                  <Button size="small" type="primary" disabled icon={<IconCheck size={14} />}>
                    批量审批
                  </Button>
                </Tooltip>
              )}
              <Button
                size="small"
                type="primary"
                ghost
                disabled={busy}
                icon={<IconCheck size={14} />}
                onClick={() => handleUpdateStatus(selectedRowKeys, false)}
              >
                批量启用
              </Button>
              {selectedIncludesSelf ? (
                <Tooltip title="所选用户包含当前登录账号，无法批量禁用">
                  <Button size="small" danger disabled icon={<IconBan size={14} />}>
                    批量禁用
                  </Button>
                </Tooltip>
              ) : (
                <Button
                  size="small"
                  danger
                  disabled={busy}
                  icon={<IconBan size={14} />}
                  onClick={() => handleUpdateStatus(selectedRowKeys, true)}
                >
                  批量禁用
                </Button>
              )}
              <Button
                size="small"
                disabled={busy}
                icon={<IconLogout size={14} />}
                onClick={() => handleRevokeSessions(selectedRowKeys)}
              >
                批量吊销登录会话
              </Button>
              <Button
                size="small"
                disabled={busy}
                icon={<IconKeyOff size={14} />}
                onClick={() => handleRevokeAppTokens(selectedRowKeys)}
              >
                批量吊销应用令牌
              </Button>
            </Space>
          </Flex>
        )}

        <Table
          rowKey={(row) => row.id}
          columns={columns}
          loading={isPending}
          dataSource={data?.records ?? []}
          onChange={(_pagination, values, _sorter, extra) => {
            if (extra.action !== "filter") return;
            setSearch((values.name?.[0] as string | undefined)?.trim() || undefined);
            setRole((values.role?.[0] as UserRole | undefined) || undefined);
            setStatus((values.status?.[0] as UserStatusFilter | undefined) || undefined);
            setCurrent(1);
            setSelectedRowKeys([]);
          }}
          rowSelection={{
            selectedRowKeys,
            onChange: (keys) => setSelectedRowKeys(keys as string[]),
          }}
          pagination={{
            current,
            pageSize,
            total: data?.total,
            showSizeChanger: true,
            pageSizeOptions: [20, 50, 100],
            showTotal: (total) => `共 ${total} 名用户`,
            onChange: (page, nextPageSize) => {
              setCurrent(nextPageSize !== pageSize ? 1 : page);
              setPageSize(nextPageSize);
              setSelectedRowKeys([]);
            },
          }}
          scroll={{ x: "max-content" }}
        />
      </div>

      <Modal
        open={!!roleEditingUser}
        title="修改用户角色"
        okText="确认修改"
        cancelText="取消"
        confirmLoading={busy}
        okButtonProps={{
          disabled: !roleEditingUser || (roleEditingUser.role as UserRole) === nextRole,
        }}
        onCancel={() => {
          if (!busy) setRoleEditingUser(null);
        }}
        onOk={() => void handleSubmitRole()}
        destroyOnHidden
      >
        {roleEditingUser && (
          <Space orientation="vertical" size="middle" style={{ width: "100%" }}>
            <div>
              <Text type="secondary">目标用户：</Text>
              <Text strong>{roleEditingUser.name}</Text>
              <Text type="secondary">（{roleEditingUser.email}）</Text>
            </div>
            <div>
              <Text type="secondary">当前角色：</Text>
              <Tag color={roleTagColor[roleEditingUser.role as UserRole] ?? "default"}>
                {UserRoleText[roleEditingUser.role as UserRole] ?? roleEditingUser.role}
              </Tag>
            </div>
            <Flex align="center" gap={8}>
              <Text>新角色：</Text>
              <Select
                value={nextRole}
                options={roleOptions}
                disabled={busy}
                style={{ width: 160 }}
                onChange={setNextRole}
              />
            </Flex>
          </Space>
        )}
      </Modal>
    </>
  );
}
