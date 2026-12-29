import { useRef, useState } from "react";
import { useSearchParams } from "react-router";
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
  IconCirclePlus,
  IconEdit,
  IconKeyOff,
  IconMenu,
  IconRefresh,
  IconRotate,
  IconShieldLock,
  IconTrash,
} from "@tabler/icons-react";
import dayjs from "dayjs";
import { AdminApplicationApi } from "@/api/cms/admin/application";
import { AdminUserApi } from "@/api/cms/admin/user";
import ApplicationEditor from "@/components/application/ApplicationEditor";
import {
  ApplicationScopeTags,
  ApplicationScopesSelector,
} from "@/components/application/ApplicationScopesField";
import TableFilterDropdown from "@/components/common/TableFilterDropdown";
import DefaultContainer from "@/components/layout/Container";
import { useAdminApplicationsList } from "@/hooks/api/application/useAdminApplicationsList";
import { useApplicationScopes } from "@/hooks/api/application/useApplicationScopes";
import {
  applicationScopeLabels,
  type Application,
  type ApplicationScope,
  type ApplicationStatusFilter,
} from "@/types/application";
import { apiErrorMessage } from "@/utils/apiError";

const { Title, Text } = Typography;

const statusOptions: { value: ApplicationStatusFilter; label: string }[] = [
  { value: "active", label: "已启用" },
  { value: "disabled", label: "已禁用" },
];

export default function AdminApplicationsPage() {
  const { message, modal } = App.useApp();
  const [searchParams, setSearchParams] = useSearchParams();

  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState<string | undefined>();
  const [status, setStatus] = useState<ApplicationStatusFilter | undefined>();
  const [scope, setScope] = useState<ApplicationScope | undefined>();
  const [userId, setUserId] = useState<string | undefined>(
    () => searchParams.get("userId") || undefined,
  );
  const [userSearch, setUserSearch] = useState("");
  const [selectedRowKeys, setSelectedRowKeys] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);

  const editingApplication = useRef<Application>(null);
  const [opened, setOpened] = useState(false);
  const [scopesModalApp, setScopesModalApp] = useState<Application | null>(null);
  const [draftScopes, setDraftScopes] = useState<ApplicationScope[]>([]);

  const { scopes: scopeDefinitions } = useApplicationScopes();

  const { data, isPending, isFetching, refetch } = useAdminApplicationsList({
    current,
    pageSize,
    search,
    userId,
    status,
    scope,
  });

  const { data: userOptionsData, isFetching: userOptionsFetching } = useQuery({
    queryKey: ["admin-user-options", userSearch],
    queryFn: () =>
      AdminUserApi.list({
        current: 1,
        pageSize: 20,
        search: userSearch.trim() || undefined,
      }),
  });

  const userOptions = (() => {
    const items = (userOptionsData?.records ?? []).map((user) => ({
      value: user.id,
      label: `${user.name} (${user.email})`,
    }));
    if (userId && !items.some((item) => item.value === userId)) {
      const matchedOwner = data?.records.find((app) => app.owner?.id === userId)?.owner;
      items.unshift({
        value: userId,
        label: matchedOwner ? `${matchedOwner.name} (${matchedOwner.email})` : userId,
      });
    }
    return items;
  })();

  const syncUserId = (nextUserId?: string) => {
    setUserId(nextUserId);
    setCurrent(1);
    setSelectedRowKeys([]);
    const nextParams = new URLSearchParams(searchParams);
    if (nextUserId) {
      nextParams.set("userId", nextUserId);
    } else {
      nextParams.delete("userId");
    }
    setSearchParams(nextParams, { replace: true });
  };

  const resetFilters = () => {
    setSearch(undefined);
    setStatus(undefined);
    setScope(undefined);
    setUserSearch("");
    syncUserId(undefined);
  };

  const handleSaveScopes = async () => {
    if (!scopesModalApp) return;
    setBusy(true);
    try {
      await AdminApplicationApi.updateScopes(scopesModalApp.id, draftScopes);
      message.success("权限范围已更新");
      setScopesModalApp(null);
      await refetch();
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setBusy(false);
    }
  };

  const handleBatchStatus = (applicationIds: string[], disabled: boolean) => {
    const isBatch = applicationIds.length > 1;
    modal.confirm({
      title: disabled
        ? isBatch
          ? `确认禁用选中的 ${applicationIds.length} 个应用吗？`
          : "确认禁用这个应用吗？"
        : isBatch
          ? `确认启用选中的 ${applicationIds.length} 个应用吗？`
          : "确认启用这个应用吗？",
      content: disabled
        ? "禁用后将同步禁用对应应用的访问令牌，相关接口调用将立即被拒绝。"
        : "启用后将同步恢复对应应用访问令牌的可用状态。",
      okText: disabled ? "确认禁用" : "确认启用",
      okButtonProps: disabled ? { danger: true } : undefined,
      cancelText: "取消",
      onOk: async () => {
        setBusy(true);
        try {
          const result = await AdminApplicationApi.batchStatus({ applicationIds, disabled });
          message.success(
            disabled
              ? `已禁用 ${result.updatedCount} 个应用`
              : `已启用 ${result.updatedCount} 个应用`,
          );
          setSelectedRowKeys((prev) => prev.filter((id) => !applicationIds.includes(id)));
          await refetch();
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleDelete = (id: string) => {
    modal.confirm({
      title: "确认删除这个应用吗？",
      content: "删除后将同步吊销其访问令牌且不可恢复，请谨慎操作。",
      okText: "确认删除",
      okButtonProps: { danger: true },
      cancelText: "取消",
      onOk: async () => {
        setBusy(true);
        try {
          await AdminApplicationApi.deleteApplication(id);
          message.success("删除应用成功");
          setSelectedRowKeys((prev) => prev.filter((key) => key !== id));
          if (current > 1 && data?.records.length === 1) {
            setCurrent(current - 1);
          } else {
            await refetch();
          }
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleBatchDelete = (applicationIds: string[]) => {
    modal.confirm({
      title: `确认删除选中的 ${applicationIds.length} 个应用吗？`,
      content: "批量软删除后将同步吊销这些应用的访问令牌且不可恢复，请谨慎操作。",
      okText: "确认删除",
      okButtonProps: { danger: true },
      cancelText: "取消",
      onOk: async () => {
        setBusy(true);
        try {
          const result = await AdminApplicationApi.batchDelete({ applicationIds });
          message.success(`已删除 ${result.deletedCount} 个应用`);
          setSelectedRowKeys([]);
          if (current > 1 && (data?.records.length ?? 0) <= applicationIds.length) {
            setCurrent(current - 1);
          } else {
            await refetch();
          }
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleRevokeTokens = (payload: { applicationIds?: string[]; userIds?: string[] }) => {
    const isByUser = !!payload.userIds?.length && !payload.applicationIds?.length;
    const count = payload.applicationIds?.length ?? payload.userIds?.length ?? 0;
    modal.confirm({
      title: isByUser
        ? "确认吊销当前筛选用户全部应用的访问令牌吗？"
        : count > 1
          ? `确认吊销选中的 ${count} 个应用的访问令牌吗？`
          : "确认吊销该应用的访问令牌吗？",
      content:
        "被吊销的访问令牌将被禁用，使用该令牌的接口调用将立即失败。如需恢复请轮换令牌或重新启用应用。",
      okText: "确认吊销",
      okButtonProps: { danger: true },
      cancelText: "取消",
      onOk: async () => {
        setBusy(true);
        try {
          const result = await AdminApplicationApi.batchRevokeTokens(payload);
          message.success(`已禁用 ${result.revokedCount} 个访问令牌`);
          if (payload.applicationIds?.length) {
            setSelectedRowKeys((prev) =>
              prev.filter((id) => !payload.applicationIds?.includes(id)),
            );
          }
          await refetch();
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const handleRotateToken = (record: Application) => {
    modal.confirm({
      title: `确认轮换应用「${record.name}」的访问令牌吗？`,
      content: "旧的访问令牌将立即作废，并生成新的访问令牌。",
      okText: "确认轮换",
      okButtonProps: { danger: true },
      cancelText: "取消",
      onOk: async () => {
        setBusy(true);
        try {
          const updated = await AdminApplicationApi.rotateToken(record.id);
          message.success("访问令牌已轮换");
          await refetch();
          if (updated.accessToken) {
            modal.info({
              title: "新的访问令牌已生成",
              content: (
                <Space orientation="vertical" className="w-full mt-2">
                  <Text type="secondary">应用：{updated.name}</Text>
                  <Text copyable code>
                    {updated.accessToken}
                  </Text>
                </Space>
              ),
              okText: "知道了",
            });
          }
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusy(false);
        }
      },
    });
  };

  const columns: ColumnsType<Application> = [
    {
      title: "应用名称",
      dataIndex: "name",
      key: "name",
      filteredValue: search ? [search] : null,
      filterDropdown: (props) => (
        <TableFilterDropdown {...props} placeholder="搜索应用名称或描述" confirmText="搜索" />
      ),
    },
    {
      title: "应用描述",
      dataIndex: "description",
      key: "description",
      render: (value: string | null) => value || "—",
    },
    {
      title: "所属用户",
      key: "owner",
      width: 220,
      filteredValue: userId ? [userId] : null,
      filterDropdown: ({ selectedKeys, setSelectedKeys, confirm, clearFilters }) => (
        <div style={{ padding: 8 }} onKeyDown={(event) => event.stopPropagation()}>
          <Space orientation="vertical">
            <Select
              allowClear
              showSearch={{
                filterOption: false,
                onSearch: setUserSearch,
              }}
              loading={userOptionsFetching}
              placeholder="搜索并选择所属用户"
              value={selectedKeys[0] as string | undefined}
              options={userOptions}
              onChange={(value) => setSelectedKeys(value ? [value] : [])}
              style={{ width: 260 }}
            />
            <Space>
              <Button type="primary" size="small" onClick={() => confirm({ closeDropdown: true })}>
                筛选
              </Button>
              <Button
                size="small"
                onClick={() => {
                  setUserSearch("");
                  clearFilters?.({ confirm: true, closeDropdown: true });
                }}
              >
                重置
              </Button>
            </Space>
          </Space>
        </div>
      ),
      render: (_, record) => {
        if (!record.owner) return "—";
        return (
          <Space orientation="vertical" size={0}>
            <Space size={6}>
              <Text>{record.owner.name}</Text>
              {record.owner.disabledAt && <Tag color="red">用户已禁用</Tag>}
            </Space>
            <Text type="secondary" className="text-xs">
              {record.owner.email}
            </Text>
          </Space>
        );
      },
    },
    {
      title: "访问令牌",
      dataIndex: "accessToken",
      key: "accessToken",
      width: 240,
      render: (_, record) => (
        <Space orientation="vertical" size={2} style={{ maxWidth: 220 }}>
          <Text copyable={!!record.accessToken} ellipsis style={{ maxWidth: 220 }}>
            {record.accessToken || "暂无可用令牌"}
          </Text>
          {record.accessTokenDisabledAt && (
            <Tooltip
              title={`令牌禁用时间：${dayjs(record.accessTokenDisabledAt).format("YYYY/MM/DD HH:mm:ss")}`}
            >
              <Tag color="orange">令牌已禁用</Tag>
            </Tooltip>
          )}
        </Space>
      ),
    },
    {
      title: "当前 RPM（近 60 秒）",
      dataIndex: "currentRpm",
      key: "currentRpm",
      width: 170,
      render: (_, record) =>
        record.currentRpm === null || record.currentRpm === undefined
          ? "—"
          : record.currentRpm.toLocaleString(),
    },
    {
      title: "权限范围",
      dataIndex: "scopes",
      key: "scopes",
      filters: scopeDefinitions.map((item) => ({
        text: applicationScopeLabels[item.scope] ?? item.scope,
        value: item.scope,
      })),
      filterMultiple: false,
      filteredValue: scope ? [scope] : null,
      render: (_, record) => (
        <ApplicationScopeTags scopes={record.scopes} definitions={scopeDefinitions} />
      ),
    },
    {
      title: "状态",
      dataIndex: "disabledAt",
      key: "status",
      width: 110,
      filters: statusOptions.map(({ value, label }) => ({ text: label, value })),
      filterMultiple: false,
      filteredValue: status ? [status] : null,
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
      title: "创建日期",
      key: "createdAt",
      width: 175,
      render: (_, record) => dayjs(record.createdAt).format("YYYY/MM/DD HH:mm:ss"),
    },
    {
      title: "操作",
      key: "action",
      width: 140,
      render: (_, record) => {
        const isDisabled = !!record.disabledAt;
        const menuItems: MenuProps["items"] = [
          {
            key: "edit-scopes",
            icon: <IconShieldLock size={14} />,
            label: "调整权限范围",
            onClick: () => {
              setScopesModalApp(record);
              setDraftScopes(record.scopes ?? []);
            },
          },
          {
            key: "rotate-token",
            icon: <IconRotate size={14} />,
            label: "轮换令牌",
            onClick: () => handleRotateToken(record),
          },
          {
            key: "toggle-status",
            icon: isDisabled ? <IconCheck size={14} /> : <IconBan size={14} />,
            label: isDisabled ? "启用应用" : "禁用应用",
            onClick: () => handleBatchStatus([record.id], !isDisabled),
          },
          {
            key: "revoke-token",
            icon: <IconKeyOff size={14} />,
            label: "吊销令牌",
            disabled: !!record.accessTokenDisabledAt,
            onClick: () => handleRevokeTokens({ applicationIds: [record.id] }),
          },
          { type: "divider" },
          {
            key: "delete",
            icon: <IconTrash size={14} />,
            label: "删除",
            danger: true,
            onClick: () => handleDelete(record.id),
          },
        ];

        return (
          <Space size="small">
            <Button
              type="primary"
              ghost
              size="small"
              disabled={busy}
              onClick={() => {
                editingApplication.current = record;
                setOpened(true);
              }}
              icon={<IconEdit size={14} />}
            >
              编辑
            </Button>

            <Dropdown menu={{ items: menuItems }} trigger={["click"]}>
              <Button size="small" icon={<IconMenu size={14} />} disabled={busy} />
            </Dropdown>
          </Space>
        );
      },
    },
  ];

  const hasFilters = !!(search || status || scope || userId);

  return (
    <>
      <DefaultContainer className="sticky top-0 z-20">
        <Flex justify="space-between" align="center" wrap gap={12}>
          <Title level={3} className="m-0">
            应用管理
          </Title>

          <Space wrap>
            {userId && (
              <Button
                danger
                disabled={busy}
                icon={<IconKeyOff size={15} />}
                onClick={() => handleRevokeTokens({ userIds: [userId] })}
              >
                吊销该用户全部应用令牌
              </Button>
            )}
            {hasFilters && <Button onClick={resetFilters}>重置筛选</Button>}
            <Button
              icon={<IconRefresh size={16} stroke={1.5} />}
              loading={isFetching}
              onClick={() => void refetch()}
            >
              刷新
            </Button>
            <Button
              type="primary"
              icon={<IconCirclePlus size={16} stroke={1.5} />}
              onClick={() => {
                editingApplication.current = null;
                setOpened(true);
              }}
            >
              添加应用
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
              <Text>已选择 {selectedRowKeys.length} 个应用</Text>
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
                onClick={() => handleBatchStatus(selectedRowKeys, false)}
              >
                批量启用
              </Button>
              <Button
                size="small"
                danger
                disabled={busy}
                icon={<IconBan size={14} />}
                onClick={() => handleBatchStatus(selectedRowKeys, true)}
              >
                批量禁用
              </Button>
              <Button
                size="small"
                disabled={busy}
                icon={<IconKeyOff size={14} />}
                onClick={() => handleRevokeTokens({ applicationIds: selectedRowKeys })}
              >
                批量吊销令牌
              </Button>
              <Button
                size="small"
                danger
                type="primary"
                disabled={busy}
                icon={<IconTrash size={14} />}
                onClick={() => handleBatchDelete(selectedRowKeys)}
              >
                批量删除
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
            setStatus((values.status?.[0] as ApplicationStatusFilter | undefined) || undefined);
            setScope((values.scopes?.[0] as ApplicationScope | undefined) || undefined);
            const nextUserId = (values.owner?.[0] as string | undefined) || undefined;
            if (nextUserId !== userId) {
              syncUserId(nextUserId);
            } else {
              setCurrent(1);
              setSelectedRowKeys([]);
            }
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
            showTotal: (total) => `共 ${total} 个应用`,
            onChange: (page, nextPageSize) => {
              setCurrent(nextPageSize !== pageSize ? 1 : page);
              setPageSize(nextPageSize);
              setSelectedRowKeys([]);
            },
          }}
          scroll={{ x: "max-content" }}
        />
      </div>

      <ApplicationEditor
        opened={opened}
        onClose={() => {
          setOpened(false);
          void refetch();
        }}
        editingApplication={editingApplication.current}
        isAdminMode
        onSave={(value, id) =>
          id
            ? AdminApplicationApi.updateApplication(id, value)
            : AdminApplicationApi.createApplication(value)
        }
      />

      <Modal
        open={!!scopesModalApp}
        title={scopesModalApp ? `调整权限范围：${scopesModalApp.name}` : "调整权限范围"}
        okText="保存"
        cancelText="取消"
        confirmLoading={busy}
        centered
        destroyOnHidden
        width={560}
        onCancel={() => setScopesModalApp(null)}
        onOk={() => void handleSaveScopes()}
      >
        <div className="pt-2">
          <ApplicationScopesSelector
            value={draftScopes}
            onChange={setDraftScopes}
            definitions={scopeDefinitions}
            isAdminMode
            disabled={busy}
          />
        </div>
      </Modal>
    </>
  );
}
