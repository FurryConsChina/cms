import { useState, useEffect, useRef } from "react";
import useSWR, { useSWRConfig } from "swr";
import type { ColumnsType } from "antd/es/table";
import {
  App,
  Button,
  Drawer,
  Flex,
  Form,
  Input,
  InputNumber,
  Select,
  Space,
  Switch,
  Tag,
} from "antd";
import { BenefitAPI, benefitSchema, toBenefitInput } from "@/api/cms/offer";
import type { Benefit } from "@/types/participant";
import type { List } from "@/types/request";
import DefaultContainer from "@/components/layout/Container";
import useUnsavedChangesGuard from "@/hooks/useUnsavedChangesGuard";
import { apiErrorMessage } from "@/utils/apiError";
import { toNullable } from "@/utils/form";
import { toOptions } from "@/consts/labels";
import { publishStatusLabels } from "@/consts/publishStatus";
import type { PublishStatus } from "@/types/publishStatus";
import SortableTable from "./SortableTable";

export default function EventBenefitPanel({
  eventId,
  embedded = false,
}: {
  eventId: string;
  embedded?: boolean;
}) {
  const { message, modal } = App.useApp();
  const { mutate: mutateGlobal } = useSWRConfig();
  const [publishStatus, setPublishStatus] = useState<PublishStatus>();
  const [current, setCurrent] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  useEffect(() => {
    setCurrent(1);
  }, [eventId, publishStatus]);
  const { data, isLoading, mutate } = useSWR<List<Benefit>, Error>(
    ["benefits", eventId, publishStatus, current, pageSize],
    () => BenefitAPI.list({ current, pageSize, eventId, publishStatus }),
    {
      onError: (error) => {
        message.error(apiErrorMessage(error));
      },
      shouldRetryOnError: false,
    },
  );
  const [opened, setOpened] = useState(false);
  const [editing, setEditing] = useState<Benefit>();
  const [saving, setSaving] = useState(false);
  const submitting = useRef(false);
  const [dirty, setDirty] = useState(false);
  const [openingId, setOpeningId] = useState<string>();
  const [sorting, setSorting] = useState(false);
  const [updatingId, setUpdatingId] = useState<string>();
  const [publishingAll, setPublishingAll] = useState(false);
  const [form] = Form.useForm();
  const { confirmationModal } = useUnsavedChangesGuard({
    dirty: opened && (dirty || form.isFieldsTouched()),
    busy: saving || submitting.current,
  });

  const revalidateRelated = async () => {
    await Promise.all([
      mutate(),
      mutateGlobal(["offer-benefit-options", eventId]),
      mutateGlobal(["event-tab-summary", eventId]),
    ]);
  };

  const refresh = () => {
    mutate().catch((error: unknown) => {
      message.error(apiErrorMessage(error));
    });
  };

  const fill = (record?: Benefit) => {
    form.resetFields();
    const values = record
      ? toBenefitInput(record)
      : { eventId, publishStatus: "published" as const, sortOrder: data?.total ?? 0 };
    form.setFieldsValue(values);
    form.setFields(Object.keys(values).map((name) => ({ name, touched: false })));
    setEditing(record);
    setDirty(false);
  };

  const open = async (record?: Benefit) => {
    try {
      setOpeningId(record?.id);
      const total =
        !record && publishStatus
          ? (await BenefitAPI.list({ eventId, current: 1, pageSize: 1 })).total
          : undefined;
      fill(record);
      if (total !== undefined) form.setFieldValue("sortOrder", total);
      setOpened(true);
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setOpeningId(undefined);
    }
  };

  const close = () => {
    if (submitting.current) return;
    if (!dirty && !form.isFieldsTouched()) return setOpened(false);
    modal.confirm({
      title: "放弃未保存的修改？",
      okText: "放弃",
      okButtonProps: { danger: true },
      cancelText: "继续编辑",
      onOk: () => setOpened(false),
    });
  };

  const submit = async (values: Record<string, unknown>) => {
    if (submitting.current) return;
    const parsed = benefitSchema.safeParse(toNullable(values));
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
      await BenefitAPI.save(editing?.id, parsed.data);
      await revalidateRelated();
      message.success(editing ? "已保存" : "已创建");
      setOpened(false);
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      submitting.current = false;
      setSaving(false);
    }
  };

  const records = data?.records ?? [];
  const draftRecords = records.filter((item) => item.publishStatus === "draft");
  const canReorder = !publishStatus;

  const handleReorder = async (next: Benefit[]) => {
    const base = (current - 1) * pageSize;
    setSorting(true);
    try {
      for (const [index, record] of next.entries()) {
        if (record.sortOrder !== base + index) {
          await BenefitAPI.save(record.id, { ...toBenefitInput(record), sortOrder: base + index });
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

  const togglePublish = async (record: Benefit, checked: boolean) => {
    const nextStatus: PublishStatus = checked ? "published" : "draft";
    setUpdatingId(record.id);
    try {
      await BenefitAPI.save(record.id, { ...toBenefitInput(record), publishStatus: nextStatus });
      message.success(checked ? "已发布" : "已设为草稿");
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
      const { records: allDrafts } = await BenefitAPI.list({
        eventId,
        publishStatus: "draft",
        current: 1,
        pageSize: 100,
      });
      if (!allDrafts.length) {
        message.info("当前没有草稿权益");
        return;
      }
      for (const record of allDrafts) {
        await BenefitAPI.save(record.id, { ...toBenefitInput(record), publishStatus: "published" });
      }
      message.success(`已发布 ${allDrafts.length} 条草稿权益`);
      await revalidateRelated();
    } catch (error) {
      message.error(apiErrorMessage(error));
    } finally {
      setPublishingAll(false);
    }
  };

  const columns: ColumnsType<Benefit> = [
    { title: "名称", dataIndex: "name" },
    {
      title: "分类",
      dataIndex: "category",
      render: (value: string | null) => (value ? <Tag>{value}</Tag> : "—"),
    },
    {
      title: "描述",
      dataIndex: "description",
      ellipsis: true,
      render: (value: string | null) => value || "—",
    },
    {
      title: "发布状态",
      key: "publishStatus",
      width: 120,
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
            togglePublish(record, checked).catch((error: unknown) => {
              message.error(apiErrorMessage(error));
            });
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
          <Button size="small" loading={openingId === record.id} onClick={() => void open(record)}>
            编辑
          </Button>
          <Button
            size="small"
            danger
            onClick={() =>
              modal.confirm({
                title: "确认删除这条权益？",
                content: "删除后将不再展示。如果已有票档引用该权益，删除会失败。",
                okButtonProps: { danger: true },
                onOk: async () => {
                  try {
                    await BenefitAPI.delete(record.id);
                    message.success("已删除");
                    await revalidateRelated();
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
        </Space>
      ),
    },
  ];

  const content = (
    <div className="space-y-4">
      {confirmationModal}
      <Flex justify="flex-end" align="center" wrap gap={8}>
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
        <Button type="primary" onClick={() => void open()}>
          新建权益
        </Button>
      </Flex>

      <SortableTable<Benefit>
        sortable={canReorder}
        sortDisabled={sorting}
        onReorder={(next) => {
          handleReorder(next).catch((error: unknown) => message.error(apiErrorMessage(error)));
        }}
        columns={columns}
        dataSource={records}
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
        title={editing ? "编辑权益" : "新建权益"}
        open={opened}
        onClose={close}
        size={520}
        destroyOnHidden
        footer={
          <Flex justify="flex-end" gap={8}>
            <Button onClick={close} disabled={saving}>
              取消
            </Button>
            <Button type="primary" loading={saving} onClick={() => form.submit()}>
              {editing ? "保存" : "创建"}
            </Button>
          </Flex>
        }
      >
        <Form
          form={form}
          layout="vertical"
          onFinish={(values: Record<string, unknown>) => {
            submit(values).catch((error: unknown) => message.error(apiErrorMessage(error)));
          }}
          onValuesChange={() => setDirty(true)}
          scrollToFirstError
        >
          <Form.Item name="eventId" hidden>
            <Input />
          </Form.Item>
          <Form.Item name="sortOrder" hidden>
            <InputNumber />
          </Form.Item>
          <Form.Item
            label="名称"
            name="name"
            rules={[{ required: true, message: "请填写权益名称" }]}
          >
            <Input placeholder="例如 入场手环、限定徽章" />
          </Form.Item>
          <Form.Item
            label="发布状态"
            name="publishStatus"
            rules={[{ required: true, message: "请选择发布状态" }]}
          >
            <Select options={toOptions(publishStatusLabels)} />
          </Form.Item>
          <Form.Item label="分类" name="category">
            <Input maxLength={64} placeholder="例如 周边、入场、餐饮" />
          </Form.Item>
          <Form.Item label="描述" name="description">
            <Input.TextArea autoSize={{ minRows: 3 }} placeholder="选填，补充权益说明" />
          </Form.Item>
        </Form>
      </Drawer>
    </div>
  );

  return embedded ? content : <DefaultContainer>{content}</DefaultContainer>;
}
