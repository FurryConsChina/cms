import useAuthStore from "@/stores/auth";
import { isAdmin, isPlatform } from "@/utils/permissions";
import { cleanPageCache } from "@/api/cms/cache";
import { EventAPI } from "@/api/cms/event";
import DefaultContainer from "@/components/layout/Container";
import {
  EventCompletenessFieldLabel,
  EventScaleLabel,
  EventStatusColor,
  EventStatusLabel,
} from "@/consts/event";
import { EventCompletenessField, type EventItem } from "@/types/event";
import {
  IconAlertCircle,
  IconCheck,
  IconCirclePlus,
  IconCopy,
  IconEdit,
  IconFilter,
  IconLink,
  IconMenu,
  IconRefresh,
  IconSearch,
  IconTrash,
} from "@tabler/icons-react";
import {
  App,
  Button,
  Dropdown,
  Flex,
  Input,
  InputNumber,
  MenuProps,
  Popover,
  Progress,
  Select,
  Space,
  Table,
  TableColumnType,
  Tag,
  Tooltip,
  Typography,
} from "antd";
import { ColumnsType, FilterDropdownProps } from "antd/es/table/interface";
import dayjs from "dayjs";
import {
  parseAsArrayOf,
  parseAsInteger,
  parseAsString,
  parseAsStringLiteral,
  useQueryStates,
} from "nuqs";
import { useEffect, useState } from "react";
import { useNavigate } from "react-router";
import { useEventsList } from "@/hooks/api/event/useEventsList";
import { apiErrorMessage } from "@/utils/apiError";

const { Title } = Typography;

type SearchField = "id" | "search" | "orgSearch" | "regionName" | "placeName" | "placeAddress";

const completenessFieldValues = Object.values(EventCompletenessField);
const completenessOrderValues = ["asc", "desc"] as const;

const completenessPresets: Array<{ label: string; min: number; max: number }> = [
  { label: "未完善 (<100%)", min: 0, max: 99 },
  { label: "< 60%", min: 0, max: 59 },
  { label: "60%–79%", min: 60, max: 79 },
  { label: "80%–99%", min: 80, max: 99 },
  { label: "已完善 (100%)", min: 100, max: 100 },
];

const completenessFieldOptions = completenessFieldValues.map((field) => ({
  value: field,
  label: EventCompletenessFieldLabel[field],
}));

function getCompletenessColor(score: number) {
  if (score >= 100) return "#52c41a";
  if (score >= 60) return "#1677ff";
  if (score >= 40) return "#fa8c16";
  return "#ff4d4f";
}

function getCompletenessTargetPath(eventId: string, field: EventCompletenessField, admin: boolean) {
  if (admin && field === EventCompletenessField.Offers) return `/dashboard/event/${eventId}/offers`;
  if (admin && field === EventCompletenessField.Participants) {
    return `/dashboard/event/${eventId}/participants`;
  }
  return `/dashboard/event/${eventId}`;
}

function CompletenessFilterDropdown({
  visible,
  min,
  max,
  missingFields,
  onApply,
  onReset,
  onClose,
}: {
  visible: boolean;
  min: number | null;
  max: number | null;
  missingFields: EventCompletenessField[] | null;
  onApply: (next: {
    completenessMin: number | null;
    completenessMax: number | null;
    missingFields: EventCompletenessField[] | null;
  }) => void;
  onReset: () => void;
  onClose: () => void;
}) {
  const [draftMin, setDraftMin] = useState<number | null>(min);
  const [draftMax, setDraftMax] = useState<number | null>(max);
  const [draftMissing, setDraftMissing] = useState<EventCompletenessField[]>(missingFields ?? []);

  useEffect(() => {
    if (!visible) return;
    setDraftMin(min);
    setDraftMax(max);
    setDraftMissing(missingFields ?? []);
  }, [visible, min, max, missingFields]);

  const handleApply = () => {
    let nextMin = draftMin;
    let nextMax = draftMax;
    if (nextMin != null && nextMax != null && nextMin > nextMax) {
      [nextMin, nextMax] = [nextMax, nextMin];
    }
    onApply({
      completenessMin: nextMin,
      completenessMax: nextMax,
      missingFields: draftMissing.length ? draftMissing : null,
    });
  };

  return (
    <div style={{ padding: 12, width: 300 }} onKeyDown={(e) => e.stopPropagation()}>
      <Flex vertical gap={10}>
        <div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            快捷档位
          </Typography.Text>
          <Flex wrap gap={6} style={{ marginTop: 6 }}>
            {completenessPresets.map((preset) => {
              const active = draftMin === preset.min && draftMax === preset.max;
              return (
                <Button
                  key={preset.label}
                  size="small"
                  type={active ? "primary" : "default"}
                  onClick={() => {
                    if (active) {
                      setDraftMin(null);
                      setDraftMax(null);
                    } else {
                      setDraftMin(preset.min);
                      setDraftMax(preset.max);
                    }
                  }}
                >
                  {preset.label}
                </Button>
              );
            })}
          </Flex>
        </div>

        <div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            自定义百分比范围
          </Typography.Text>
          <Flex align="center" gap={8} style={{ marginTop: 6 }}>
            <InputNumber
              min={0}
              max={100}
              precision={0}
              placeholder="最小 %"
              value={draftMin}
              onChange={(value) => setDraftMin(typeof value === "number" ? value : null)}
              style={{ flex: 1 }}
            />
            <Typography.Text type="secondary">至</Typography.Text>
            <InputNumber
              min={0}
              max={100}
              precision={0}
              placeholder="最大 %"
              value={draftMax}
              onChange={(value) => setDraftMax(typeof value === "number" ? value : null)}
              style={{ flex: 1 }}
            />
          </Flex>
        </div>

        <div>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            按缺失项筛选（缺少任一所选项）
          </Typography.Text>
          <Select
            mode="multiple"
            allowClear
            maxTagCount="responsive"
            placeholder="选择缺失项"
            options={completenessFieldOptions}
            value={draftMissing}
            onChange={(values) => setDraftMissing(values)}
            style={{ width: "100%", marginTop: 6 }}
          />
        </div>

        <Space>
          <Button size="small" type="primary" onClick={handleApply}>
            筛选
          </Button>
          <Button size="small" onClick={onReset}>
            重置
          </Button>
          <Button size="small" type="text" onClick={onClose}>
            关闭
          </Button>
        </Space>
      </Flex>
    </div>
  );
}

export default function EventPage() {
  const navigate = useNavigate();
  const role = useAuthStore((state) => state.user?.role);
  const platform = isPlatform(role);
  const admin = isAdmin(role);
  const { message, modal } = App.useApp();

  const [filters, setFilters] = useQueryStates({
    id: parseAsString,
    search: parseAsString,
    orgSearch: parseAsString,
    regionName: parseAsString,
    placeName: parseAsString,
    placeAddress: parseAsString,
    completenessMin: parseAsInteger,
    completenessMax: parseAsInteger,
    missingFields: parseAsArrayOf(parseAsStringLiteral(completenessFieldValues)),
    orderByCompleteness: parseAsStringLiteral(completenessOrderValues),
    currentPage: parseAsInteger.withDefault(1),
    pageSize: parseAsInteger.withDefault(20),
  });
  const { currentPage, pageSize } = filters;

  const { data, isLoading, isValidating, mutate } = useEventsList(
    {
      pageSize,
      current: currentPage,
      id: filters.id?.trim() || undefined,
      search: filters.search?.trim() || undefined,
      orgSearch: filters.orgSearch?.trim() || undefined,
      regionName: filters.regionName?.trim() || undefined,
      placeName: filters.placeName?.trim() || undefined,
      placeAddress: filters.placeAddress?.trim() || undefined,
      completenessMin: filters.completenessMin ?? undefined,
      completenessMax: filters.completenessMax ?? undefined,
      missingFields: filters.missingFields?.length ? filters.missingFields : undefined,
      orderByCompleteness: filters.orderByCompleteness ?? undefined,
    },
    {
      onError: (error: unknown) => {
        message.error(apiErrorMessage(error));
      },
      shouldRetryOnError: false,
    },
  );

  const handleDeleteEvent = async (id: string) => {
    try {
      await EventAPI.deleteEvent(id);
      message.success("删除活动成功，如果是误操作请马上联系管理员。");
      mutate();
    } catch (error) {
      message.error(apiErrorMessage(error, "删除活动失败，请稍后重试。"));
    }
  };

  const handleRefreshPage = async (slug: string) => {
    await cleanPageCache(`${slug}`);
    message.success("刷新页面缓存成功");
  };

  const handleSearch = (
    selectedKeys: string[],
    confirm: FilterDropdownProps["confirm"],
    field: SearchField,
  ) => {
    void setFilters({ [field]: selectedKeys[0]?.trim() || null, currentPage: 1 });
    confirm();
  };

  const handleReset = (
    clearFilters: () => void,
    confirm: FilterDropdownProps["confirm"],
    field: SearchField,
  ) => {
    void setFilters({ [field]: null, currentPage: 1 });
    clearFilters();
    confirm();
  };

  const getColumnSearchProps = (
    field: SearchField,
    searchPlaceholder?: string,
  ): TableColumnType<EventItem> => ({
    filteredValue: filters[field] ? [filters[field]] : null,
    filterDropdown: ({ setSelectedKeys, selectedKeys, confirm, clearFilters, close }) => (
      <div style={{ padding: 8 }} onKeyDown={(e) => e.stopPropagation()}>
        <Space orientation="vertical">
          <Input
            placeholder={searchPlaceholder}
            value={selectedKeys[0]}
            allowClear
            onChange={(e) => setSelectedKeys(e.target.value ? [e.target.value] : [])}
            onPressEnter={() => handleSearch(selectedKeys as string[], confirm, field)}
          />
          <Space>
            <Button
              onClick={() => handleSearch(selectedKeys as string[], confirm, field)}
              icon={<IconSearch size={14} />}
              size="small"
              type="primary"
              style={{ width: 90 }}
            >
              搜索
            </Button>
            <Button
              onClick={() => clearFilters && handleReset(clearFilters, confirm, field)}
              size="small"
            >
              重置
            </Button>
            <Button
              size="small"
              type="text"
              onClick={() => {
                close();
              }}
            >
              关闭
            </Button>
          </Space>
        </Space>
      </div>
    ),
    filterIcon: (filtered: boolean) => (
      <IconSearch size={14} style={{ color: filtered ? "#1677ff" : undefined }} />
    ),
  });

  const columns: ColumnsType<EventItem> = [
    {
      title: "ID",
      dataIndex: "id",
      key: "id",
      width: 150,
      render: (id: string) => (
        <Typography.Text
          code
          copyable={{ text: id }}
          ellipsis={{ tooltip: id }}
          style={{ maxWidth: 120 }}
        >
          {id}
        </Typography.Text>
      ),
      ...getColumnSearchProps("id", "请输入活动 ID"),
    },
    {
      title: "展商",
      render: (_, event) => {
        const exhibitors = event.organizers.map(({ organization }) => organization);
        if (exhibitors.length <= 1) return exhibitors[0]?.name;

        return (
          <Popover
            content={
              <Flex vertical gap={4}>
                {exhibitors.map(({ id, name }) => (
                  <Typography.Text key={id}>{name}</Typography.Text>
                ))}
              </Flex>
            }
          >
            <Typography.Text>
              {exhibitors[0].name} 等 {exhibitors.length} 家
            </Typography.Text>
          </Popover>
        );
      },
      key: "organizationName",
      ...getColumnSearchProps("orgSearch", "请输入展商名称"),
    },
    {
      title: "展会名称",
      dataIndex: "name",
      key: "name",
      ...getColumnSearchProps("search", "请输入展会名称"),
    },
    {
      title: "日期",
      key: "date",
      render: (_, record) => (
        <Space>
          <Tag>
            {dayjs(record.startAt).format("YYYY/MM/DD")}-{dayjs(record.endAt).format("MM/DD")}
          </Tag>
        </Space>
      ),
    },
    {
      title: "状态",
      dataIndex: "status",
      key: "status",
      render: (status) => (
        <Tooltip title={EventStatusLabel[status]}>
          <Tag color={EventStatusColor[status]}>{EventStatusLabel[status]}</Tag>
        </Tooltip>
      ),
    },
    {
      title: "完整度",
      key: "completeness",
      width: 140,
      sorter: true,
      sortOrder:
        filters.orderByCompleteness === "asc"
          ? "ascend"
          : filters.orderByCompleteness === "desc"
            ? "descend"
            : null,
      filtered:
        filters.completenessMin != null ||
        filters.completenessMax != null ||
        Boolean(filters.missingFields?.length),
      filterIcon: (filtered: boolean) => (
        <IconFilter size={14} style={{ color: filtered ? "#1677ff" : undefined }} />
      ),
      filterDropdown: ({ visible, confirm, close }) => (
        <CompletenessFilterDropdown
          visible={visible}
          min={filters.completenessMin}
          max={filters.completenessMax}
          missingFields={filters.missingFields}
          onApply={(next) => {
            void setFilters({ ...next, currentPage: 1 });
            confirm();
          }}
          onReset={() => {
            void setFilters({
              completenessMin: null,
              completenessMax: null,
              missingFields: null,
              currentPage: 1,
            });
            confirm();
          }}
          onClose={close}
        />
      ),
      render: (_, record) => {
        const completeness = record.completeness;
        if (!completeness) return "—";
        const applicableItems = completeness.items.filter((item) => item.applicable);
        const color = getCompletenessColor(completeness.score);

        return (
          <Popover
            title={
              <Flex justify="space-between" align="center" gap={16}>
                <span>信息完整度 {completeness.score}%</span>
                <Typography.Text type="secondary" style={{ fontSize: 12, fontWeight: 400 }}>
                  {completeness.missing.length
                    ? `缺少 ${completeness.missing.length} 项`
                    : "已全部完善"}
                </Typography.Text>
              </Flex>
            }
            content={
              <Flex vertical gap={6} style={{ minWidth: 240 }}>
                {applicableItems.map((item) => {
                  const label =
                    item.field === EventCompletenessField.Poster
                      ? `${EventCompletenessFieldLabel[item.field]}（${item.current ?? 0}/${item.target ?? completeness.posterTarget}）`
                      : EventCompletenessFieldLabel[item.field];
                  return (
                    <Flex key={item.field} justify="space-between" align="center" gap={12}>
                      <Space size={6}>
                        {item.completed ? (
                          <IconCheck size={14} color="#52c41a" />
                        ) : (
                          <IconAlertCircle size={14} color="#fa8c16" />
                        )}
                        <Typography.Text type={item.completed ? undefined : "warning"}>
                          {label}
                        </Typography.Text>
                      </Space>
                      <Space size={8}>
                        <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                          {item.score}/{item.weight}
                        </Typography.Text>
                        {!item.completed && (
                          <Button
                            type="link"
                            size="small"
                            style={{ padding: 0, height: "auto" }}
                            onClick={() => {
                              window.open(getCompletenessTargetPath(record.id, item.field, admin));
                            }}
                          >
                            补充
                          </Button>
                        )}
                      </Space>
                    </Flex>
                  );
                })}
              </Flex>
            }
          >
            <div style={{ cursor: "pointer" }}>
              <Progress
                percent={completeness.score}
                size="small"
                strokeColor={color}
                style={{ width: 100, marginBottom: 0 }}
              />
            </div>
          </Popover>
        );
      },
    },
    {
      title: "规模",
      dataIndex: "scale",
      key: "scale",
      render: (scale) => EventScaleLabel[scale],
    },
    {
      title: "地区",
      dataIndex: ["region", "name"],
      key: "city",
      ...getColumnSearchProps("regionName", "请输入地区名称（含下级地区）"),
    },
    {
      title: "地点",
      dataIndex: ["place", "name"],
      key: "place",
      ...getColumnSearchProps("placeName", "请输入地点名称"),
    },
    {
      title: "地址",
      dataIndex: "address",
      key: "address",
      ...getColumnSearchProps("placeAddress", "请输入地点地址"),
    },
    {
      title: "创建时间",
      key: "createdAt",
      render: (_, record) =>
        record.createdAt ? (
          <Tooltip title={dayjs(record.createdAt).format("YYYY/MM/DD HH:mm:ss")}>
            <span>{dayjs(record.createdAt).format("YYYY/MM/DD HH:mm")}</span>
          </Tooltip>
        ) : (
          "—"
        ),
    },
    {
      title: "更新时间",
      key: "updatedAt",
      render: (_, record) =>
        record.updatedAt ? (
          <Tooltip title={dayjs(record.updatedAt).format("YYYY/MM/DD HH:mm:ss")}>
            <span>{dayjs(record.updatedAt).format("YYYY/MM/DD HH:mm")}</span>
          </Tooltip>
        ) : (
          "—"
        ),
    },
    {
      title: "操作",
      key: "action",
      fixed: "right",
      render: (_, record) => {
        const menuItems: MenuProps["items"] = [
          {
            key: "copy",
            icon: <IconCopy style={{ width: 14, height: 14 }} />,
            label: "复制活动",
            onClick: () => {
              void navigate(`/dashboard/event/create?copyFrom=${encodeURIComponent(record.id)}`);
            },
          },
          {
            key: "refresh",
            disabled: !platform,
            icon: <IconRefresh style={{ width: 14, height: 14 }} />,
            label: "刷新",
            onClick: () => {
              handleRefreshPage(`/event/${record.urlKey}`);
            },
          },
          {
            key: "view",
            icon: <IconLink style={{ width: 14, height: 14 }} />,
            label: "在网站上查看",
            onClick: () => {
              window.open(`https://www.furrycons.cn/event/${record.urlKey}`, "_blank");
            },
          },
          { type: "divider" },
          {
            key: "delete",
            disabled: !platform,
            icon: <IconTrash style={{ width: 14, height: 14 }} />,
            label: "删除",
            danger: true,
            onClick: () => {
              modal.confirm({
                title: `确认删除活动“${record.name}”？`,
                onOk: () => handleDeleteEvent(record.id),
              });
            },
          },
        ];

        return (
          <Space size="middle" wrap>
            <Button
              type="primary"
              ghost
              onClick={() => {
                window.open(`/dashboard/event/${record.id}`);
              }}
              icon={<IconEdit size={14} />}
            >
              编辑
            </Button>

            <Dropdown menu={{ items: menuItems }} trigger={["click"]}>
              <Button icon={<IconMenu size={14} stroke={1.5} />} />
            </Dropdown>
          </Space>
        );
      },
    },
  ];

  return (
    <>
      <DefaultContainer className="sticky top-0 z-20">
        <Flex justify="space-between" align="center">
          <Title level={3} className="m-0">
            展会列表
          </Title>

          <Space>
            <Button
              icon={<IconRefresh size={16} stroke={1.5} />}
              loading={isValidating}
              onClick={() => {
                mutate().catch((error: unknown) => message.error(apiErrorMessage(error)));
              }}
            >
              刷新
            </Button>
            <Button
              type="primary"
              icon={<IconCirclePlus size={16} stroke={1.5} />}
              onClick={() => {
                void navigate("/dashboard/event/create");
              }}
            >
              添加展会
            </Button>
          </Space>
        </Flex>
      </DefaultContainer>

      <div className="shadow-sm mt-4 p-4 rounded-xl bg-white">
        <Table
          rowKey={(row) => row.id}
          columns={columns}
          loading={isLoading}
          dataSource={data?.records || []}
          scroll={{ x: "max-content" }}
          pagination={{
            pageSize: pageSize,
            total: data?.total,
            current: currentPage,
          }}
          onChange={(pagination, _filters, sorter, extra) => {
            if (extra.action === "paginate") {
              void setFilters({
                currentPage: pagination.pageSize !== pageSize ? 1 : (pagination.current ?? 1),
                pageSize: pagination.pageSize ?? pageSize,
              });
              return;
            }
            if (extra.action === "sort") {
              const currentSorter = Array.isArray(sorter) ? sorter[0] : sorter;
              const nextOrder =
                currentSorter?.columnKey === "completeness"
                  ? currentSorter.order === "ascend"
                    ? "asc"
                    : currentSorter.order === "descend"
                      ? "desc"
                      : null
                  : null;
              void setFilters({
                orderByCompleteness: nextOrder,
                currentPage: 1,
              });
            }
          }}
        />
      </div>
    </>
  );
}
