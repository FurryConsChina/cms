import { useState } from "react";
import { useNavigate } from "react-router";
import { useQuery } from "@tanstack/react-query";
import {
  App,
  Button,
  Dropdown,
  Flex,
  Input,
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
} from "@tabler/icons-react";
import dayjs from "dayjs";
import { AdminApplicationApi } from "@/api/cms/admin/application";
import { AdminUserApi } from "@/api/cms/admin/user";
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

const statusOptions: { value: UserStatusFilter; label: string }[] = [
  { value: "active", label: "已启用" },
  { value: "disabled", label: "已禁用" },
];

export default function AdminUsersPage() {
  const { message, modal } = App.useApp();
  const navigate = useNavigate();
  const currentUserId = useAuthStore((state) => state.user?.id);
  const admin = useAuthStore((state) => isAdmin(state.user?.role));

  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [searchInput, setSearchInput] = useState("");
  const [search, setSearch] = useState<string | undefined>();
  const [role, setRole] = useState<UserRole | undefined>();
  const [status, setStatus] = useState<UserStatusFilter | undefined>();
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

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

  const resetFilters = () => {
    setSearchInput("");
    setSearch(undefined);
    setRole(undefined);
    setStatus(undefined);
    setCurrent(1);
    setSelectedRowKeys([]);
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

  const handleUpdateRole = (record: AdminUser, nextRole: UserRole) => {
    if ((record.role as UserRole) === nextRole) return;
    modal.confirm({
      title: "确认修改用户角色吗？",
      content: `将用户「${record.name}」的角色从「${UserRoleText[record.role as UserRole] ?? record.role}」修改为「${UserRoleText[nextRole]}」。`,
      okText: "确认修改",
      cancelText: "取消",
      onOk: async () => {
        setBusy(true);
        try {
          await AdminUserApi.updateRole(record.id, { role: nextRole });
          message.success("用户角色已更新");
          await refetch();
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const columns: ColumnsType<AdminUser> = [
    {
      title: "用户名",
      dataIndex: "name",
      key: "name",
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
      width: 150,
      render: (_, record) => {
        const isSelf = record.id === currentUserId;
        const select = (
          <Select
            size="small"
            value={record.role as UserRole}
            options={roleOptions}
            disabled={isSelf || busy}
            style={{ width: 112 }}
            onChange={(value) => handleUpdateRole(record, value)}
          />
        );
        return isSelf ? <Tooltip title="不能修改当前登录账号的角色">{select}</Tooltip> : select;
      },
    },
    {
      title: "状态",
      dataIndex: "disabledAt",
      key: "disabledAt",
      width: 120,
      render: (_, record) =>
        record.disabledAt ? (
          <Tooltip title={`禁用时间：${dayjs(record.disabledAt).format("YYYY/MM/DD HH:mm:ss")}`}>
            <Tag color="red">已禁用</Tag>
          </Tooltip>
        ) : (
          <Tag color="green">已启用</Tag>
        ),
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
        const menuItems: MenuProps["items"] = [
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

        const statusBtn = isDisabled ? (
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
            {isSelf && !isDisabled ? (
              <Tooltip title="不能禁用当前登录账号">{statusBtn}</Tooltip>
            ) : (
              statusBtn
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

          <Button
            icon={<IconRefresh size={16} stroke={1.5} />}
            loading={isFetching}
            onClick={() => void refetch()}
          >
            刷新
          </Button>
        </Flex>
      </DefaultContainer>

      <div className="shadow-sm mt-4 p-4 rounded-xl bg-white space-y-4">
        <Flex justify="space-between" align="center" wrap gap={12}>
          <Space wrap>
            <Input.Search
              allowClear
              placeholder="搜索用户名或邮箱"
              value={searchInput}
              onChange={(e) => {
                const value = e.target.value;
                setSearchInput(value);
                if (!value) {
                  setSearch(undefined);
                  setCurrent(1);
                  setSelectedRowKeys([]);
                }
              }}
              onSearch={(value) => {
                setSearch(value.trim() || undefined);
                setCurrent(1);
                setSelectedRowKeys([]);
              }}
              style={{ width: 240 }}
            />
            <Select
              allowClear
              placeholder="按角色筛选"
              value={role}
              options={roleOptions}
              style={{ width: 140 }}
              onChange={(value) => {
                setRole(value);
                setCurrent(1);
                setSelectedRowKeys([]);
              }}
            />
            <Select
              allowClear
              placeholder="按状态筛选"
              value={status}
              options={statusOptions}
              style={{ width: 140 }}
              onChange={(value) => {
                setStatus(value);
                setCurrent(1);
                setSelectedRowKeys([]);
              }}
            />
            {hasFilters && <Button onClick={resetFilters}>重置筛选</Button>}
          </Space>
        </Flex>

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
    </>
  );
}
