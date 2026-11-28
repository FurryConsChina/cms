import { useState } from "react";
import { Button, Flex, Space, Typography, App, Table } from "antd";
import PlaceEditor, { placeKinds } from "@/components/place/PlaceEditor";
import PlaceTransferModal from "@/components/place/PlaceTransferModal";
import { IconCirclePlus, IconRefresh, IconSearch } from "@tabler/icons-react";
import DefaultContainer from "@/components/layout/Container";

import useSWR, { useSWRConfig } from "swr";
import { type ColumnsType } from "antd/es/table";
import type { SortOrder } from "antd/es/table/interface";
import { apiErrorMessage } from "@/utils/apiError";
import TableFilterDropdown from "@/components/common/TableFilterDropdown";
import { PlaceAPI } from "@/api/cms/place";
import type { Place } from "@/types/place";
import useAuthStore from "@/stores/auth";
import { isPlatform } from "@/utils/permissions";

export default function PlacePage() {
  const platform = isPlatform(useAuthStore((state) => state.user?.role));
  const [search, setSearch] = useState("");
  const [regionId, setRegionId] = useState<string | null>(null);
  const [kind, setKind] = useState<Place["kind"]>();
  const { message, modal } = App.useApp();
  const { mutate: invalidateCache } = useSWRConfig();
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [eventCountSort, setEventCountSort] = useState<SortOrder>(null);
  const { data, isLoading, mutate } = useSWR(
    ["places", search, regionId, kind, eventCountSort, current, pageSize],
    () =>
      PlaceAPI.list({
        current,
        pageSize,
        name: search || undefined,
        regionId: regionId || undefined,
        kind,
        sortBy: eventCountSort ? "eventCount" : undefined,
        sortOrder:
          eventCountSort === "ascend" ? "asc" : eventCountSort === "descend" ? "desc" : undefined,
      }),
    {
      onError: (error: unknown) => {
        message.error(apiErrorMessage(error));
      },
      shouldRetryOnError: false,
    },
  );
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState<Place>();
  const [transferSource, setTransferSource] = useState<Place>();
  const open = (record?: Place) => {
    setEditing(record);
    setOpened(true);
  };
  const records = data?.records ?? [];
  const columns: ColumnsType<Place> = [
    {
      title: "名称",
      dataIndex: "name",
      key: "name",
      filteredValue: search ? [search] : null,
      filterDropdown: (props) => <TableFilterDropdown {...props} placeholder="搜索地点名称" />,
      filterIcon: () => <IconSearch size={14} />,
    },
    {
      title: "类型",
      key: "kind",
      render: (_, v) => placeKinds[v.kind],
      filters: Object.entries(placeKinds).map(([value, text]) => ({ value, text })),
      filterMultiple: false,
      filteredValue: kind ? [kind] : null,
    },
    {
      title: "地区",
      key: "regionId",
      render: (_, v) => v.region?.name,
      filteredValue: regionId ? [regionId] : null,
      filterDropdown: (props) => <TableFilterDropdown {...props} region placeholder="选择地区" />,
    },
    { title: "地址", dataIndex: "address" },
    {
      title: "坐标",
      render: (_, v) => (v.latitude == null ? "未设置" : `${v.latitude}, ${v.longitude}`),
    },
    {
      title: "关联活动数",
      dataIndex: "eventCount",
      key: "eventCount",
      sorter: true,
      sortOrder: eventCountSort,
      render: (value: number | undefined) => value ?? 0,
    },
    {
      title: "操作",
      key: "actions",
      render: (_, record) => (
        <Space wrap>
          {platform && <Button onClick={() => open(record)}>编辑</Button>}
          {platform && <Button onClick={() => setTransferSource(record)}>转移活动</Button>}

          {platform && (
            <Button
              danger
              onClick={() =>
                modal.confirm({
                  title: "确认删除这条记录？",
                  content: "删除后将不再展示。如果其他内容引用了这条记录，删除会失败。",
                  okButtonProps: { danger: true },
                  onOk: async () => {
                    try {
                      await PlaceAPI.delete(record.id);
                      message.success("已删除");
                      await mutate();
                    } catch (error) {
                      message.error(apiErrorMessage(error));
                      throw error;
                    }
                  },
                })
              }
            >
              删除
            </Button>
          )}
        </Space>
      ),
    },
  ];
  return (
    <div className="space-y-4">
      <DefaultContainer className="sticky top-0 z-20">
        <Flex className="md:flex-row flex-col gap-2" justify="space-between" align="center">
          <Typography.Title level={3} className="m-0">
            地点列表
          </Typography.Title>
          <Space>
            <Button icon=<IconRefresh size={16} stroke={1.5} /> onClick={() => void mutate()}>
              刷新
            </Button>
            {platform && (
              <Button
                type="primary"
                icon=<IconCirclePlus size={16} stroke={1.5} />
                onClick={() => void open()}
              >
                添加地点
              </Button>
            )}
          </Space>
        </Flex>
      </DefaultContainer>
      <Table
        rowKey="id"
        columns={columns}
        dataSource={records}
        loading={isLoading}
        scroll={{ x: "max-content" }}
        onChange={(pagination, values, sorter, extra) => {
          const activeSorter = Array.isArray(sorter) ? sorter[0] : sorter;
          setSearch((values.name?.[0] as string | undefined)?.trim() ?? "");
          setKind(values.kind?.[0] as Place["kind"] | undefined);
          setRegionId((values.regionId?.[0] as string | undefined) ?? null);
          setEventCountSort(
            activeSorter?.columnKey === "eventCount" ? (activeSorter.order ?? null) : null,
          );
          setCurrent(
            extra.action === "paginate" && pagination.pageSize === pageSize
              ? (pagination.current ?? 1)
              : 1,
          );
          setPageSize(pagination.pageSize ?? pageSize);
        }}
        pagination={{
          current,
          pageSize,
          total: data?.total,
          showSizeChanger: true,
        }}
      />
      {platform && opened && (
        <PlaceEditor
          place={editing}
          regionId={regionId}
          onCancel={() => setOpened(false)}
          onSaved={() => {
            setOpened(false);
            void mutate();
          }}
        />
      )}
      {platform && transferSource && (
        <PlaceTransferModal
          place={transferSource}
          onCancel={() => setTransferSource(undefined)}
          onTransfer={async (targetPlaceId) => {
            const { transferredCount } = await PlaceAPI.transferEvents(
              transferSource.id,
              targetPlaceId,
            );
            setTransferSource(undefined);
            if (transferredCount === 0) {
              message.info("该地点没有可转移的活动");
            } else {
              message.success(`已转移 ${transferredCount} 个活动`);
              void mutate();
            }
            invalidateCache(
              (key) =>
                Array.isArray(key) &&
                typeof key[0] === "string" &&
                ["event-list", "event-detail", "event-selector", "event-selector-value"].includes(
                  key[0],
                ),
              undefined,
              { revalidate: true },
            ).catch(() => message.warning("活动已转移，请刷新活动页面"));
          }}
        />
      )}
    </div>
  );
}
