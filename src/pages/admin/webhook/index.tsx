import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  App,
  Button,
  Dropdown,
  Flex,
  Space,
  Table,
  Tabs,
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
  IconHistory,
  IconMenu,
  IconRefresh,
  IconSend,
  IconTrash,
} from "@tabler/icons-react";
import dayjs from "dayjs";
import { AdminWebhookApi } from "@/api/cms/admin/webhook";
import TableFilterDropdown from "@/components/common/TableFilterDropdown";
import DefaultContainer from "@/components/layout/Container";
import {
  FALLBACK_WEBHOOK_EVENT_DEFINITIONS,
  WEBHOOK_PROVIDERS,
  isQqBotConfig,
  qqBotTargetTypeLabels,
  webhookDeliveryStatusMeta,
  webhookProviderLabels,
  type WebhookDeliveryDetail,
  type WebhookEvent,
  type WebhookItem,
  type WebhookProvider,
  type WebhookStatusFilter,
} from "@/types/webhook";
import { apiErrorMessage } from "@/utils/apiError";
import WebhookDeliveriesPanel from "./WebhookDeliveriesPanel";
import WebhookEditorModal from "./WebhookEditorModal";

const { Title, Text } = Typography;

const statusOptions: { value: WebhookStatusFilter; label: string }[] = [
  { value: "active", label: "已启用" },
  { value: "disabled", label: "已禁用" },
];

export default function AdminWebhookPage() {
  const { message, modal } = App.useApp();
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState<"webhooks" | "deliveries">("webhooks");
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [search, setSearch] = useState<string | undefined>();
  const [provider, setProvider] = useState<WebhookProvider | undefined>();
  const [status, setStatus] = useState<WebhookStatusFilter | undefined>();
  const [event, setEvent] = useState<WebhookEvent | undefined>();
  const [busyId, setBusyId] = useState<string | null>(null);

  const [editorOpen, setEditorOpen] = useState(false);
  const [editingWebhook, setEditingWebhook] = useState<WebhookItem | null>(null);
  const [deliveryFilterWebhook, setDeliveryFilterWebhook] = useState<{
    id: string;
    name: string;
  } | null>(null);
  const [testResultDetail, setTestResultDetail] = useState<WebhookDeliveryDetail | null>(null);

  const { data: eventsData } = useQuery({
    queryKey: ["admin-webhook-events"],
    queryFn: () => AdminWebhookApi.listEvents(),
    staleTime: 5 * 60 * 1000,
  });

  const eventDefinitions = eventsData ?? FALLBACK_WEBHOOK_EVENT_DEFINITIONS;
  const eventLabelMap = new Map(eventDefinitions.map((item) => [item.event, item.label]));

  const { data, isPending, isFetching, refetch } = useQuery({
    queryKey: [
      "admin-webhooks",
      current,
      pageSize,
      search ?? "",
      provider ?? "",
      status ?? "",
      event ?? "",
    ],
    queryFn: () =>
      AdminWebhookApi.list({
        current,
        pageSize,
        search: search || undefined,
        provider,
        status,
        event,
      }),
  });

  const handleToggleStatus = (record: WebhookItem) => {
    const nextDisabled = !record.disabledAt;
    modal.confirm({
      title: nextDisabled
        ? `确认禁用 Webhook「${record.name}」吗？`
        : `确认启用 Webhook「${record.name}」吗？`,
      content: nextDisabled
        ? "禁用后将暂停向该渠道推送新的事件通知，历史投递记录会继续保留。"
        : "启用后将恢复接收订阅事件的异步通知。",
      okText: nextDisabled ? "确认禁用" : "确认启用",
      okButtonProps: nextDisabled ? { danger: true } : undefined,
      cancelText: "取消",
      onOk: async () => {
        setBusyId(record.id);
        try {
          await AdminWebhookApi.update(record.id, { disabled: nextDisabled });
          message.success(nextDisabled ? "Webhook 已禁用" : "Webhook 已启用");
          await refetch();
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleDelete = (record: WebhookItem) => {
    modal.confirm({
      title: `确认删除 Webhook「${record.name}」吗？`,
      content: "删除后将清除其加密密钥并停止通知，历史投递记录仍会保留用于排查。",
      okText: "确认删除",
      okButtonProps: { danger: true },
      cancelText: "取消",
      onOk: async () => {
        setBusyId(record.id);
        try {
          await AdminWebhookApi.delete(record.id);
          message.success("Webhook 已删除");
          if (current > 1 && data?.records.length === 1) {
            setCurrent(current - 1);
          } else {
            await refetch();
          }
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleTest = (record: WebhookItem) => {
    setBusyId(record.id);
    void AdminWebhookApi.test(record.id)
      .then(async (delivery) => {
        if (delivery.status === "succeeded") {
          message.success("测试消息发送成功");
        } else {
          message.warning(`测试消息发送失败：${delivery.errorMessage ?? "请查看详情"}`);
        }
        setTestResultDetail(delivery);
        setActiveTab("deliveries");
        setDeliveryFilterWebhook({ id: record.id, name: record.name });
        await Promise.all([
          refetch(),
          queryClient.invalidateQueries({ queryKey: ["admin-webhook-deliveries"] }),
        ]);
      })
      .catch((error: unknown) => {
        message.error(apiErrorMessage(error));
      })
      .finally(() => {
        setBusyId(null);
      });
  };

  const hasFilters = !!(search || provider || status || event);

  const resetFilters = () => {
    setSearch(undefined);
    setProvider(undefined);
    setStatus(undefined);
    setEvent(undefined);
    setCurrent(1);
  };

  const columns: ColumnsType<WebhookItem> = [
    {
      title: "名称",
      dataIndex: "name",
      key: "name",
      width: 220,
      filteredValue: search ? [search] : null,
      filterDropdown: (props) => (
        <TableFilterDropdown {...props} placeholder="搜索名称或描述" confirmText="搜索" />
      ),
      render: (_, record) => (
        <Space orientation="vertical" size={0}>
          <Text strong>{record.name}</Text>
          {record.description && (
            <Text type="secondary" className="text-xs">
              {record.description}
            </Text>
          )}
        </Space>
      ),
    },
    {
      title: "渠道",
      dataIndex: "provider",
      key: "provider",
      width: 140,
      filters: WEBHOOK_PROVIDERS.map((value) => ({
        text: webhookProviderLabels[value],
        value,
      })),
      filterMultiple: false,
      filteredValue: provider ? [provider] : null,
      render: (value: WebhookProvider, record) => (
        <Space orientation="vertical" size={2}>
          <Tag color="blue" style={{ marginInlineEnd: 0 }}>
            {webhookProviderLabels[value] ?? value}
          </Tag>
          {value !== "wecom" && (
            <Text type="secondary" className="text-xs">
              {record.hasSecret ? "已配置密钥" : "无密钥"}
            </Text>
          )}
        </Space>
      ),
    },
    {
      title: "目标配置",
      key: "config",
      width: 240,
      render: (_, record) => {
        if (isQqBotConfig(record.config)) {
          return (
            <Space orientation="vertical" size={0}>
              <Text>AppID：{record.config.appId}</Text>
              <Text type="secondary" className="text-xs">
                {qqBotTargetTypeLabels[record.config.targetType]} · {record.config.targetId}
                {record.config.sandbox ? "（沙箱）" : ""}
              </Text>
            </Space>
          );
        }
        return (
          <Tooltip title={record.config.url}>
            <Text ellipsis style={{ maxWidth: 220 }}>
              {record.config.url}
            </Text>
          </Tooltip>
        );
      },
    },
    {
      title: "订阅事件",
      dataIndex: "events",
      key: "events",
      width: 240,
      filters: eventDefinitions.map((item) => ({
        text: item.label,
        value: item.event,
      })),
      filterMultiple: false,
      filteredValue: event ? [event] : null,
      render: (events: WebhookEvent[]) => (
        <Flex wrap gap={4} style={{ maxWidth: 230 }}>
          {events.map((item) => (
            <Tooltip key={item} title={item}>
              <Tag style={{ marginInlineEnd: 0 }}>{eventLabelMap.get(item) ?? item}</Tag>
            </Tooltip>
          ))}
        </Flex>
      ),
    },
    {
      title: "最近投递",
      key: "lastDelivery",
      width: 170,
      render: (_, record) => {
        if (!record.lastTriggeredAt && !record.lastDeliveryStatus) return "—";
        const meta = record.lastDeliveryStatus
          ? webhookDeliveryStatusMeta[record.lastDeliveryStatus]
          : undefined;
        return (
          <Space orientation="vertical" size={2}>
            {meta && (
              <Tag color={meta.color} style={{ marginInlineEnd: 0 }}>
                {meta.label}
              </Tag>
            )}
            {record.lastTriggeredAt && (
              <Text type="secondary" className="text-xs">
                {dayjs(record.lastTriggeredAt).format("YYYY/MM/DD HH:mm:ss")}
              </Text>
            )}
          </Space>
        );
      },
    },
    {
      title: "状态",
      dataIndex: "disabledAt",
      key: "status",
      width: 100,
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
      title: "操作",
      key: "action",
      width: 210,
      render: (_, record) => {
        const isDisabled = !!record.disabledAt;
        const menuItems: MenuProps["items"] = [
          {
            key: "deliveries",
            icon: <IconHistory size={14} />,
            label: "查看投递记录",
            onClick: () => {
              setDeliveryFilterWebhook({ id: record.id, name: record.name });
              setActiveTab("deliveries");
            },
          },
          {
            key: "toggle-status",
            icon: isDisabled ? <IconCheck size={14} /> : <IconBan size={14} />,
            label: isDisabled ? "启用" : "禁用",
            onClick: () => handleToggleStatus(record),
          },
          { type: "divider" },
          {
            key: "delete",
            icon: <IconTrash size={14} />,
            label: "删除",
            danger: true,
            onClick: () => handleDelete(record),
          },
        ];

        return (
          <Space size="small">
            <Button
              size="small"
              type="primary"
              ghost
              icon={<IconEdit size={14} />}
              disabled={busyId !== null}
              onClick={() => {
                setEditingWebhook(record);
                setEditorOpen(true);
              }}
            >
              编辑
            </Button>
            <Button
              size="small"
              icon={<IconSend size={14} />}
              loading={busyId === record.id}
              disabled={busyId !== null && busyId !== record.id}
              onClick={() => handleTest(record)}
            >
              测试
            </Button>
            <Dropdown menu={{ items: menuItems }} trigger={["click"]}>
              <Button size="small" icon={<IconMenu size={14} />} disabled={busyId !== null} />
            </Dropdown>
          </Space>
        );
      },
    },
  ];

  return (
    <>
      <DefaultContainer className="sticky top-0 z-20">
        <Flex justify="space-between" align="center" wrap gap={12}>
          <Title level={3} className="m-0">
            Webhook 回调
          </Title>

          <Space wrap>
            {activeTab === "webhooks" && hasFilters && (
              <Button onClick={resetFilters}>重置筛选</Button>
            )}
            {activeTab === "webhooks" && (
              <Button
                icon={<IconRefresh size={16} stroke={1.5} />}
                loading={isFetching}
                onClick={() => void refetch()}
              >
                刷新
              </Button>
            )}
            <Button
              type="primary"
              icon={<IconCirclePlus size={16} stroke={1.5} />}
              onClick={() => {
                setEditingWebhook(null);
                setEditorOpen(true);
              }}
            >
              新建 Webhook
            </Button>
          </Space>
        </Flex>
      </DefaultContainer>

      <div className="shadow-sm mt-4 p-4 rounded-xl bg-white">
        <Tabs
          activeKey={activeTab}
          onChange={(key) => setActiveTab(key as "webhooks" | "deliveries")}
          items={[
            {
              key: "webhooks",
              label: "回调配置",
              children: (
                <Table
                  rowKey="id"
                  columns={columns}
                  loading={isPending}
                  dataSource={data?.records ?? []}
                  onChange={(_pagination, values, _sorter, extra) => {
                    if (extra.action !== "filter") return;
                    setSearch((values.name?.[0] as string | undefined)?.trim() || undefined);
                    setProvider((values.provider?.[0] as WebhookProvider | undefined) || undefined);
                    setStatus((values.status?.[0] as WebhookStatusFilter | undefined) || undefined);
                    setEvent((values.events?.[0] as WebhookEvent | undefined) || undefined);
                    setCurrent(1);
                  }}
                  pagination={{
                    current,
                    pageSize,
                    total: data?.total,
                    showSizeChanger: true,
                    pageSizeOptions: [20, 50, 100],
                    showTotal: (total) => `共 ${total} 个 Webhook`,
                    onChange: (page, nextPageSize) => {
                      setCurrent(nextPageSize !== pageSize ? 1 : page);
                      setPageSize(nextPageSize);
                    },
                  }}
                  scroll={{ x: "max-content" }}
                />
              ),
            },
            {
              key: "deliveries",
              label: "投递记录",
              children: (
                <WebhookDeliveriesPanel
                  key={deliveryFilterWebhook?.id ?? "all"}
                  webhookId={deliveryFilterWebhook?.id}
                  webhookName={deliveryFilterWebhook?.name}
                  onClearWebhookFilter={() => setDeliveryFilterWebhook(null)}
                  eventDefinitions={eventDefinitions}
                  externalDetail={testResultDetail}
                  onExternalDetailClose={() => setTestResultDetail(null)}
                />
              ),
            },
          ]}
        />
      </div>

      <WebhookEditorModal
        open={editorOpen}
        editingWebhook={editingWebhook}
        eventDefinitions={eventDefinitions}
        onClose={() => setEditorOpen(false)}
        onSaved={() => void refetch()}
      />
    </>
  );
}
