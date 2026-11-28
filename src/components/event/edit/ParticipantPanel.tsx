import { useState, useEffect, useRef } from "react";
import useSWR, { useSWRConfig } from "swr";
import { IconSearch } from "@tabler/icons-react";
import type { ColumnsType } from "antd/es/table";
import { App, Button, Drawer, Flex, Form, Input, Segmented, Space, Switch, Tag } from "antd";
import { publishStatusLabels } from "@/consts/publishStatus";
import type { PublishStatus } from "@/types/publishStatus";
import { ParticipantAPI, participantSchema, toParticipantInput } from "@/api/cms/participant";
import type { Participant } from "@/types/participant";
import type { List } from "@/types/request";
import DefaultContainer from "@/components/layout/Container";
import useMediaBusy from "@/components/media/useMediaBusy";
import useUnsavedChangesGuard from "@/hooks/useUnsavedChangesGuard";
import { apiErrorMessage } from "@/utils/apiError";
import { toNullable } from "@/utils/form";
import ParticipantFields from "./ParticipantFields";
import SortableTable from "./SortableTable";

const roles = { guest: "嘉宾", exhibitor: "展商", sponsor: "赞助商", media: "媒体" };
const roleColors: Record<Participant["role"], string> = {
  guest: "purple",
  exhibitor: "blue",
  sponsor: "gold",
  media: "cyan",
};

const participantName = (v: Participant) => v.profile?.name || v.organization?.name || "未命名";

export default function EventParticipantPanel({ eventId }: { eventId: string }) {
  const [role, setRole] = useState<Participant["role"]>();
  const [publishStatus, setPublishStatus] = useState<PublishStatus>();
  const [keyword, setKeyword] = useState("");
  const { message, modal } = App.useApp();
  const { mutate: mutateGlobal } = useSWRConfig();
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  useEffect(() => {
    setCurrent(1);
  }, [eventId, role, publishStatus]);
  const { data, isLoading, mutate } = useSWR<List<Participant>, Error>(
    ["participants", eventId, role, publishStatus, current, pageSize],
    () => ParticipantAPI.list({ current, pageSize, eventId, role, publishStatus }),
    {
      onError: (error) => {
        message.error(apiErrorMessage(error));
      },
      shouldRetryOnError: false,
    },
  );
  const [sorting, setSorting] = useState(false);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [editing, setEditing] = useState<Participant>();
  const [openingId, setOpeningId] = useState<string>();
  const [openingCreate, setOpeningCreate] = useState(false);
  const [saving, setSaving] = useState(false);
  const [updatingId, setUpdatingId] = useState<string>();
  const [publishingAll, setPublishingAll] = useState(false);
  const [dirty, setDirty] = useState(false);
  const submitting = useRef(false);
  const [form] = Form.useForm();
  const { busy: mediaBusy, onBusyChange } = useMediaBusy();
  Form.useWatch([], form);
  const { confirmationModal } = useUnsavedChangesGuard({
    dirty: drawerOpen && (dirty || form.isFieldsTouched()),
    busy: saving || mediaBusy || submitting.current,
  });

  const revalidateRelated = async () => {
    await Promise.all([mutate(), mutateGlobal(["event-tab-summary", eventId])]);
  };

  const refresh = () => {
    mutate().catch((error: unknown) => {
      message.error(apiErrorMessage(error));
    });
  };

  const openCreate = async () => {
    if (openingCreate || openingId) return;
    setOpeningCreate(true);
    try {
      const { total } = await ParticipantAPI.list({ eventId, current: 1, pageSize: 1 });
      form.resetFields();
      const values = {
        eventId,
        role: role ?? "guest",
        publishStatus: "published" as const,
        sortOrder: total,
        isFeatured: false,
        profileId: null,
        organizationId: null,
        appearanceDates: [],
        portrait: [],
        gallery: [],
        subjectType: "profile",
      };
      form.setFieldsValue(values);
      form.setFields(Object.keys(values).map((name) => ({ name, touched: false })));
      setEditing(undefined);
      setDirty(false);
      setDrawerOpen(true);
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setOpeningCreate(false);
    }
  };

  const openEdit = async (record: Participant) => {
    if (openingCreate || openingId) return;
    setOpeningId(record.id);
    try {
      const detailed = await ParticipantAPI.detail(record);
      form.resetFields();
      const values = {
        portrait: [],
        gallery: [],
        ...detailed,
        subjectType: detailed.organizationId ? "organization" : "profile",
      };
      form.setFieldsValue(values);
      form.setFields(Object.keys(values).map((name) => ({ name, touched: false })));
      setEditing(detailed);
      setDirty(false);
      setDrawerOpen(true);
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setOpeningId(undefined);
    }
  };

  const closeDrawer = () => {
    if (submitting.current || mediaBusy) return;
    if (!dirty && !form.isFieldsTouched()) {
      setDrawerOpen(false);
      return;
    }
    modal.confirm({
      title: "放弃未保存的修改？",
      okText: "放弃",
      okButtonProps: { danger: true },
      cancelText: "继续编辑",
      onOk: () => setDrawerOpen(false),
    });
  };

  const saveParticipant = async ({ subjectType, ...values }: Record<string, unknown>) => {
    if (submitting.current || mediaBusy) return;
    const parsed = participantSchema.safeParse(
      toNullable({
        ...values,
        profileId: subjectType === "profile" ? values.profileId : null,
        organizationId: subjectType === "organization" ? values.organizationId : null,
      }),
    );
    if (!parsed.success) {
      form.setFields(
        parsed.error.issues
          .filter((issue) => issue.path.length)
          .map((issue) => ({ name: issue.path as (string | number)[], errors: [issue.message] })),
      );
      message.error(parsed.error.issues[0]?.message ?? "请检查表单内容");
      return;
    }
    submitting.current = true;
    setSaving(true);
    try {
      await ParticipantAPI.save(editing?.id, parsed.data);
      setDirty(false);
      setDrawerOpen(false);
      message.success(editing ? "已保存" : "已创建");
      await revalidateRelated();
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  const records = data?.records ?? [];
  const trimmedKeyword = keyword.trim().toLowerCase();
  const visibleRecords = trimmedKeyword
    ? records.filter((item) => {
        const name = participantName(item).toLowerCase();
        const booth = (item.booth ?? "").toLowerCase();
        const tier = (item.tier ?? "").toLowerCase();
        return (
          name.includes(trimmedKeyword) ||
          booth.includes(trimmedKeyword) ||
          tier.includes(trimmedKeyword)
        );
      })
    : records;
  const draftRecords = records.filter((item) => item.publishStatus === "draft");
  const canReorder = !role && !publishStatus && !trimmedKeyword;

  const handleReorder = async (next: Participant[]) => {
    const base = (current - 1) * pageSize;
    setSorting(true);
    try {
      for (const [index, record] of next.entries()) {
        if (record.sortOrder !== base + index) {
          await ParticipantAPI.save(record.id, {
            ...toParticipantInput(record),
            sortOrder: base + index,
          });
        }
      }
      message.success("排序已更新");
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setSorting(false);
      await revalidateRelated();
    }
  };

  const patchInline = async (
    record: Participant,
    patch: Partial<Pick<Participant, "publishStatus" | "isFeatured">>,
    successText: string,
  ) => {
    setUpdatingId(record.id);
    try {
      await ParticipantAPI.save(record.id, { ...toParticipantInput(record), ...patch });
      message.success(successText);
      await revalidateRelated();
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setUpdatingId(undefined);
    }
  };

  const publishAllDrafts = async () => {
    setPublishingAll(true);
    try {
      const { records: allDrafts } = await ParticipantAPI.list({
        eventId,
        publishStatus: "draft",
        current: 1,
        pageSize: 100,
      });
      if (!allDrafts.length) {
        message.info("当前没有草稿参加者");
        return;
      }
      for (const record of allDrafts) {
        await ParticipantAPI.save(record.id, {
          ...toParticipantInput(record),
          publishStatus: "published",
        });
      }
      message.success(`已发布 ${allDrafts.length} 位草稿参加者`);
      await revalidateRelated();
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setPublishingAll(false);
    }
  };

  const columns: ColumnsType<Participant> = [
    {
      title: "参加者",
      render: (_, v) => (
        <Space size={6}>
          <span>{participantName(v)}</span>
          <Tag style={{ marginInlineEnd: 0 }}>{v.organization ? "主办方" : "嘉宾 / 品牌"}</Tag>
        </Space>
      ),
    },
    {
      title: "角色",
      key: "role",
      width: 100,
      render: (_, v) => <Tag color={roleColors[v.role]}>{roles[v.role]}</Tag>,
    },
    {
      title: "发布状态",
      key: "publishStatus",
      width: 110,
      filters: Object.entries(publishStatusLabels).map(([value, text]) => ({ value, text })),
      filterMultiple: false,
      filteredValue: publishStatus ? [publishStatus] : null,
      render: (_, record) => (
        <Switch
          size="small"
          checked={record.publishStatus === "published"}
          loading={updatingId === record.id}
          checkedChildren="已发布"
          unCheckedChildren="草稿"
          onChange={(checked) => {
            patchInline(
              record,
              { publishStatus: checked ? "published" : "draft" },
              checked ? "已发布" : "已设为草稿",
            ).catch((error: unknown) => message.error(apiErrorMessage(error)));
          }}
        />
      ),
    },
    { title: "摊位", dataIndex: "booth", render: (value: string | null) => value || "—" },
    { title: "级别", dataIndex: "tier", render: (value: string | null) => value || "—" },
    {
      title: "重点展示",
      width: 100,
      render: (_, record) => (
        <Switch
          size="small"
          checked={record.isFeatured}
          loading={updatingId === record.id}
          onChange={(checked) => {
            patchInline(
              record,
              { isFeatured: checked },
              checked ? "已设为重点展示" : "已取消重点展示",
            ).catch((error: unknown) => message.error(apiErrorMessage(error)));
          }}
        />
      ),
    },
    {
      title: "操作",
      key: "actions",
      width: 150,
      render: (_, record) => (
        <Space wrap>
          <Button
            size="small"
            loading={openingId === record.id}
            onClick={() => void openEdit(record)}
          >
            编辑
          </Button>
          <Button
            size="small"
            danger
            onClick={() =>
              modal.confirm({
                title: "确认移除这位参加者？",
                content: "只移除当前展会的参加关系，不会删除嘉宾 / 品牌或展会主办方资料。",
                okText: "移除",
                cancelText: "取消",
                okButtonProps: { danger: true },
                onOk: async () => {
                  try {
                    await ParticipantAPI.delete(record.id);
                    message.success("已移除");
                    await revalidateRelated();
                  } catch (error) {
                    message.error(apiErrorMessage(error));
                    throw error;
                  }
                },
              })
            }
          >
            移除
          </Button>
        </Space>
      ),
    },
  ];

  return (
    <DefaultContainer className="space-y-4">
      {confirmationModal}
      <Flex justify="space-between" align="center" wrap gap={12}>
        <Flex align="center" wrap gap={10}>
          <Segmented<string>
            value={role ?? "all"}
            onChange={(value) =>
              setRole(value === "all" ? undefined : (value as Participant["role"]))
            }
            options={[
              { value: "all", label: "全部" },
              ...Object.entries(roles).map(([value, label]) => ({ value, label })),
            ]}
          />
          <Input
            allowClear
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            prefix={<IconSearch size={14} />}
            placeholder="过滤当前页姓名/摊位/级别"
            style={{ width: 220 }}
          />
        </Flex>
        <Space wrap>
          {draftRecords.length > 0 && (
            <Button
              loading={publishingAll}
              onClick={() => {
                publishAllDrafts().catch((error: unknown) => message.error(apiErrorMessage(error)));
              }}
            >
              一键发布全部草稿
            </Button>
          )}
          <Button onClick={refresh}>刷新</Button>
          <Button
            type="primary"
            loading={openingCreate}
            onClick={() => {
              openCreate().catch((error: unknown) => message.error(apiErrorMessage(error)));
            }}
          >
            新建参加者
          </Button>
        </Space>
      </Flex>

      <SortableTable<Participant>
        sortable={canReorder}
        sortDisabled={sorting}
        onReorder={(next) => {
          handleReorder(next).catch((error: unknown) => message.error(apiErrorMessage(error)));
        }}
        columns={columns}
        dataSource={visibleRecords}
        loading={isLoading || sorting}
        scroll={{ x: "max-content" }}
        onChange={(_pagination, values, _sorter, extra) => {
          if (extra.action !== "filter") return;
          setPublishStatus(values.publishStatus?.[0] as PublishStatus | undefined);
        }}
        pagination={{
          current,
          pageSize,
          total: data?.total,
          showSizeChanger: true,
          onChange: (page, size) => {
            setCurrent(page);
            setPageSize(size);
          },
        }}
      />

      <Drawer
        title={editing ? `编辑参加者：${participantName(editing)}` : "新建参加者"}
        open={drawerOpen}
        onClose={closeDrawer}
        size={720}
        destroyOnHidden
        footer={
          <Flex justify="flex-end" gap={8}>
            <Button onClick={closeDrawer} disabled={saving || mediaBusy}>
              取消
            </Button>
            <Button
              type="primary"
              loading={saving}
              disabled={mediaBusy}
              onClick={() => form.submit()}
            >
              {editing ? "保存" : "创建"}
            </Button>
          </Flex>
        }
      >
        <Form
          form={form}
          layout="vertical"
          disabled={saving}
          onFinish={(values: Record<string, unknown>) => {
            saveParticipant(values).catch((error: unknown) =>
              message.error(apiErrorMessage(error)),
            );
          }}
          onValuesChange={() => setDirty(true)}
          scrollToFirstError
        >
          <ParticipantFields
            form={form}
            showPublishStatus
            disabled={saving || mediaBusy}
            onBusyChange={onBusyChange}
          />
        </Form>
      </Drawer>
    </DefaultContainer>
  );
}
