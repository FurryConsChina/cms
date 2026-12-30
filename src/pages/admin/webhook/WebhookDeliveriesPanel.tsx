import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import {
  App,
  Button,
  Descriptions,
  Flex,
  Modal,
  Space,
  Table,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import type { ColumnsType } from "antd/es/table";
import { IconEye, IconRefresh, IconRotateClockwise } from "@tabler/icons-react";
import dayjs from "dayjs";
import { AdminWebhookApi } from "@/api/cms/admin/webhook";
import TableDateRangeFilterDropdown from "@/components/common/TableDateRangeFilterDropdown";
import {
  WEBHOOK_DELIVERY_STATUSES,
  WEBHOOK_DELIVERY_TRIGGERS,
  WEBHOOK_TEST_EVENT,
  webhookDeliveryStatusMeta,
  webhookDeliveryTriggerLabels,
  webhookProviderLabels,
  type WebhookDeliveryDetail,
  type WebhookDeliveryListItem,
  type WebhookDeliveryStatus,
  type WebhookDeliveryTrigger,
  type WebhookEventDefinition,
  type WebhookEventName,
} from "@/types/webhook";
import { apiErrorMessage } from "@/utils/apiError";

const { Text } = Typography;

export default function WebhookDeliveriesPanel({
  webhookId,
  webhookName,
  onClearWebhookFilter,
  eventDefinitions,
  externalDetail,
  onExternalDetailClose,
}: {
  webhookId?: string;
  webhookName?: string;
  onClearWebhookFilter?: () => void;
  eventDefinitions: readonly WebhookEventDefinition[];
  externalDetail?: WebhookDeliveryDetail | null;
  onExternalDetailClose?: () => void;
}) {
  const { message, modal } = App.useApp();
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [event, setEvent] = useState<WebhookEventName | undefined>();
  const [status, setStatus] = useState<WebhookDeliveryStatus | undefined>();
  const [trigger, setTrigger] = useState<WebhookDeliveryTrigger | undefined>();
  const [range, setRange] = useState<{ createdFrom?: string; createdTo?: string }>({});
  const [detail, setDetail] = useState<WebhookDeliveryDetail | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  const eventLabelMap = new Map<WebhookEventName, string>([
    ...eventDefinitions.map((item): [WebhookEventName, string] => [item.event, item.label]),
    [WEBHOOK_TEST_EVENT, "连通性测试"],
  ]);

  const { data, isPending, isFetching, refetch } = useQuery({
    queryKey: [
      "admin-webhook-deliveries",
      current,
      pageSize,
      webhookId ?? "",
      event ?? "",
      status ?? "",
      trigger ?? "",
      range.createdFrom ?? "",
      range.createdTo ?? "",
    ],
    queryFn: () =>
      AdminWebhookApi.listDeliveries({
        current,
        pageSize,
        webhookId: webhookId || undefined,
        event,
        status,
        trigger,
        createdFrom: range.createdFrom,
        createdTo: range.createdTo,
      }),
  });

  const activeDetail = detail ?? externalDetail ?? null;
  const closeDetail = () => {
    setDetail(null);
    onExternalDetailClose?.();
  };

  const openDetail = (id: string) => {
    setBusyId(id);
    void AdminWebhookApi.deliveryDetail(id)
      .then((result) => {
        setDetail(result);
      })
      .catch((error: unknown) => {
        message.error(apiErrorMessage(error));
      })
      .finally(() => {
        setBusyId(null);
      });
  };

  const handleRetry = (record: WebhookDeliveryListItem) => {
    modal.confirm({
      title: "确认手动重试这条投递记录吗？",
      content: "系统将创建一条新的重试投递任务并加入异步队列，原记录会继续保留。",
      okText: "确认重试",
      cancelText: "取消",
      onOk: async () => {
        setBusyId(record.id);
        try {
          const retried = await AdminWebhookApi.retryDelivery(record.id);
          message.success(
            retried.status === "failed"
              ? `重试入队失败：${retried.errorMessage ?? "未知错误"}`
              : "重试任务已入队",
          );
          await refetch();
        } catch (error) {
          message.error(apiErrorMessage(error));
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const hasFilters = !!(webhookId || event || status || trigger || range.createdFrom);

  const resetFilters = () => {
    setEvent(undefined);
    setStatus(undefined);
    setTrigger(undefined);
    setRange({});
    setCurrent(1);
    onClearWebhookFilter?.();
  };

  const columns: ColumnsType<WebhookDeliveryListItem> = [
    {
      title: "Webhook",
      key: "webhook",
      width: 200,
      render: (_, record) =>
        record.webhook ? (
          <Space orientation="vertical" size={0}>
            <Text>{record.webhook.name}</Text>
            <Text type="secondary" className="text-xs">
              {webhookProviderLabels[record.webhook.provider] ?? record.webhook.provider}
            </Text>
          </Space>
        ) : (
          <Text type="secondary">{record.webhookId}</Text>
        ),
    },
    {
      title: "事件",
      dataIndex: "event",
      key: "event",
      width: 190,
      filters: [
        ...eventDefinitions.map((item) => ({
          text: `${item.label} (${item.event})`,
          value: item.event,
        })),
        { text: `连通性测试 (${WEBHOOK_TEST_EVENT})`, value: WEBHOOK_TEST_EVENT },
      ],
      filterMultiple: false,
      filteredValue: event ? [event] : null,
      render: (value: WebhookEventName) => (
        <Space orientation="vertical" size={0}>
          <Text>{eventLabelMap.get(value) ?? value}</Text>
          <Text type="secondary" className="text-xs">
            {value}
          </Text>
        </Space>
      ),
    },
    {
      title: "触发方式",
      dataIndex: "trigger",
      key: "trigger",
      width: 110,
      filters: WEBHOOK_DELIVERY_TRIGGERS.map((value) => ({
        text: webhookDeliveryTriggerLabels[value],
        value,
      })),
      filterMultiple: false,
      filteredValue: trigger ? [trigger] : null,
      render: (value: WebhookDeliveryTrigger) => (
        <Tag style={{ marginInlineEnd: 0 }}>{webhookDeliveryTriggerLabels[value] ?? value}</Tag>
      ),
    },
    {
      title: "状态",
      dataIndex: "status",
      key: "status",
      width: 110,
      filters: WEBHOOK_DELIVERY_STATUSES.map((value) => ({
        text: webhookDeliveryStatusMeta[value].label,
        value,
      })),
      filterMultiple: false,
      filteredValue: status ? [status] : null,
      render: (value: WebhookDeliveryStatus) => {
        const meta = webhookDeliveryStatusMeta[value];
        return <Tag color={meta?.color}>{meta?.label ?? value}</Tag>;
      },
    },
    {
      title: "响应 / 耗时",
      key: "metrics",
      width: 150,
      render: (_, record) => (
        <Space orientation="vertical" size={0}>
          <Text>
            HTTP {record.responseStatus ?? "—"} · 第 {record.attemptCount} 次
          </Text>
          <Text type="secondary" className="text-xs">
            {record.durationMs !== null ? `${record.durationMs} ms` : "—"}
          </Text>
        </Space>
      ),
    },
    {
      title: "错误信息",
      dataIndex: "errorMessage",
      key: "errorMessage",
      width: 220,
      render: (value: string | null) =>
        value ? (
          <Tooltip title={value}>
            <Text type="danger" ellipsis style={{ maxWidth: 200 }}>
              {value}
            </Text>
          </Tooltip>
        ) : (
          "—"
        ),
    },
    {
      title: "创建时间",
      key: "createdAt",
      width: 175,
      filteredValue:
        range.createdFrom && range.createdTo ? [range.createdFrom, range.createdTo] : null,
      filterDropdown: (props) => <TableDateRangeFilterDropdown {...props} showTime />,
      render: (_, record) => dayjs(record.createdAt).format("YYYY/MM/DD HH:mm:ss"),
    },
    {
      title: "操作",
      key: "action",
      width: 160,
      render: (_, record) => {
        const inProgress = record.status === "pending" || record.status === "retrying";
        return (
          <Space size="small">
            <Button
              size="small"
              icon={<IconEye size={14} />}
              loading={busyId === record.id}
              onClick={() => openDetail(record.id)}
            >
              详情
            </Button>
            <Button
              size="small"
              icon={<IconRotateClockwise size={14} />}
              disabled={inProgress || busyId !== null}
              onClick={() => handleRetry(record)}
            >
              重试
            </Button>
          </Space>
        );
      },
    },
  ];

  return (
    <div className="space-y-3">
      <Flex justify="space-between" align="center" wrap gap={8}>
        <Space wrap>
          {webhookId && (
            <Tag
              closable
              color="blue"
              onClose={() => {
                setCurrent(1);
                onClearWebhookFilter?.();
              }}
            >
              Webhook：{webhookName || webhookId}
            </Tag>
          )}
        </Space>
        <Space wrap>
          {hasFilters && <Button onClick={resetFilters}>重置筛选</Button>}
          <Button
            icon={<IconRefresh size={16} stroke={1.5} />}
            loading={isFetching}
            onClick={() => void refetch()}
          >
            刷新记录
          </Button>
        </Space>
      </Flex>

      <Table
        rowKey="id"
        columns={columns}
        loading={isPending}
        dataSource={data?.records ?? []}
        onChange={(_pagination, values, _sorter, extra) => {
          if (extra.action !== "filter") return;
          setEvent((values.event?.[0] as WebhookEventName | undefined) || undefined);
          setStatus((values.status?.[0] as WebhookDeliveryStatus | undefined) || undefined);
          setTrigger((values.trigger?.[0] as WebhookDeliveryTrigger | undefined) || undefined);
          setRange({
            createdFrom: values.createdAt?.[0] as string | undefined,
            createdTo: values.createdAt?.[1] as string | undefined,
          });
          setCurrent(1);
        }}
        pagination={{
          current,
          pageSize,
          total: data?.total,
          showSizeChanger: true,
          pageSizeOptions: [20, 50, 100],
          showTotal: (total) => `共 ${total} 条投递记录`,
          onChange: (page, nextPageSize) => {
            setCurrent(nextPageSize !== pageSize ? 1 : page);
            setPageSize(nextPageSize);
          },
        }}
        scroll={{ x: "max-content" }}
      />

      <Modal
        open={!!activeDetail}
        title="投递详情"
        width={760}
        onCancel={closeDetail}
        footer={[
          activeDetail &&
          activeDetail.status !== "pending" &&
          activeDetail.status !== "retrying" ? (
            <Button
              key="retry"
              icon={<IconRotateClockwise size={14} />}
              onClick={() => handleRetry(activeDetail)}
            >
              重新投递
            </Button>
          ) : null,
          <Button key="close" type="primary" onClick={closeDetail}>
            关闭
          </Button>,
        ]}
      >
        {activeDetail && (
          <Descriptions
            column={2}
            size="small"
            bordered
            items={[
              { key: "id", label: "投递 ID", children: activeDetail.id, span: 2 },
              {
                key: "webhook",
                label: "Webhook",
                children: activeDetail.webhook
                  ? `${activeDetail.webhook.name}（${webhookProviderLabels[activeDetail.webhook.provider] ?? activeDetail.webhook.provider}）`
                  : activeDetail.webhookId,
              },
              {
                key: "event",
                label: "事件",
                children: `${eventLabelMap.get(activeDetail.event) ?? activeDetail.event}（${activeDetail.event}）`,
              },
              {
                key: "trigger",
                label: "触发方式",
                children:
                  webhookDeliveryTriggerLabels[activeDetail.trigger] ?? activeDetail.trigger,
              },
              {
                key: "status",
                label: "状态",
                children: (
                  <Tag color={webhookDeliveryStatusMeta[activeDetail.status]?.color}>
                    {webhookDeliveryStatusMeta[activeDetail.status]?.label ?? activeDetail.status}
                  </Tag>
                ),
              },
              { key: "attempts", label: "尝试次数", children: activeDetail.attemptCount },
              {
                key: "responseStatus",
                label: "HTTP 状态 / 耗时",
                children: `${activeDetail.responseStatus ?? "—"} / ${activeDetail.durationMs !== null ? `${activeDetail.durationMs} ms` : "—"}`,
              },
              {
                key: "createdAt",
                label: "创建时间",
                children: dayjs(activeDetail.createdAt).format("YYYY/MM/DD HH:mm:ss"),
              },
              {
                key: "completedAt",
                label: "完成时间",
                children: activeDetail.completedAt
                  ? dayjs(activeDetail.completedAt).format("YYYY/MM/DD HH:mm:ss")
                  : "—",
              },
              ...(activeDetail.errorMessage
                ? [
                    {
                      key: "errorMessage",
                      label: "错误信息",
                      span: 2,
                      children: <Text type="danger">{activeDetail.errorMessage}</Text>,
                    },
                  ]
                : []),
              {
                key: "requestPayload",
                label: "请求载荷",
                span: 2,
                children: (
                  <pre className="m-0 max-h-60 overflow-auto rounded bg-slate-50 p-2 text-xs">
                    {JSON.stringify(activeDetail.requestPayload, null, 2)}
                  </pre>
                ),
              },
              {
                key: "responseBody",
                label: "响应内容",
                span: 2,
                children: activeDetail.responseBody ? (
                  <pre className="m-0 max-h-48 overflow-auto whitespace-pre-wrap break-all rounded bg-slate-50 p-2 text-xs">
                    {activeDetail.responseBody}
                  </pre>
                ) : (
                  "—"
                ),
              },
            ]}
          />
        )}
      </Modal>
    </div>
  );
}
