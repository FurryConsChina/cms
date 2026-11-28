import { useEffect } from "react";
import { Button, Flex, Form, Input, Space, Typography } from "antd";
import {
  IconArrowDown,
  IconArrowUp,
  IconPhotoPlus,
  IconPlus,
  IconTrash,
} from "@tabler/icons-react";
import UploadImage from "@/components/media/UploadImage";
import type { MediaBinding } from "@/types/media";

function GalleryUploadField({
  listName,
  fieldName,
  fieldKey,
  label,
  previewWidth,
  previewHeight,
  disabled,
  onBusyChange,
}: {
  listName: string;
  fieldName: number;
  fieldKey: number;
  label: string;
  previewWidth: number | string;
  previewHeight?: number;
  disabled?: boolean;
  onBusyChange?: (key: string, busy: boolean) => void;
}) {
  const form = Form.useFormInstance();
  const busyKey = `${listName}-${fieldKey}`;
  useEffect(() => () => onBusyChange?.(busyKey, false), [busyKey, onBusyChange]);

  return (
    <>
      <Form.Item
        name={[fieldName, "mediaAssetId"]}
        style={{ marginBottom: 0 }}
        rules={[{ required: true, message: `请上传${label}` }]}
        getValueProps={(mediaAssetId: string | undefined) => ({
          value: mediaAssetId
            ? {
                mediaAssetId,
                url: form.getFieldValue([listName, fieldName, "url"]) as string | undefined,
              }
            : null,
        })}
        getValueFromEvent={(asset: MediaBinding | null) => {
          form.setFieldValue([listName, fieldName, "url"], asset?.url);
          return asset?.mediaAssetId;
        }}
      >
        <UploadImage
          label={label}
          previewWidth={previewWidth}
          previewHeight={previewHeight}
          disabled={disabled}
          onBusyChange={(next) => onBusyChange?.(busyKey, next)}
        />
      </Form.Item>
      <Form.Item name={[fieldName, "url"]} hidden>
        <Input />
      </Form.Item>
    </>
  );
}

export default function GalleryFields({
  name,
  label,
  layout = "grid",
  onBusyChange,
  disabled,
}: {
  name: string;
  label: string;
  layout?: "grid" | "list";
  onBusyChange?: (key: string, busy: boolean) => void;
  disabled?: boolean;
}) {
  if (layout === "list") {
    return (
      <Form.List name={name}>
        {(fields, { add, remove, move }) => (
          <div className="my-4 space-y-3">
            <Flex justify="space-between" align="center">
              <Typography.Text strong>
                {label}
                {fields.length > 0 ? ` (${fields.length})` : ""}
              </Typography.Text>
              <Button
                size="small"
                icon={<IconPlus size={14} />}
                disabled={disabled}
                onClick={() => add({})}
              >
                添加{label}
              </Button>
            </Flex>
            {fields.map((field, index) => (
              <div key={field.key} className="space-y-3 border-t border-slate-200 pt-3">
                <Flex justify="space-between" align="center" gap={8}>
                  <Typography.Text type="secondary" style={{ fontSize: 12 }}>
                    {label} {index + 1}
                  </Typography.Text>
                  <Space size={2}>
                    <Button
                      type="text"
                      size="small"
                      aria-label={`上移${label} ${index + 1}`}
                      icon={<IconArrowUp size={15} />}
                      disabled={disabled || !index}
                      onClick={() => move(index, index - 1)}
                    />
                    <Button
                      type="text"
                      size="small"
                      aria-label={`下移${label} ${index + 1}`}
                      icon={<IconArrowDown size={15} />}
                      disabled={disabled || index === fields.length - 1}
                      onClick={() => move(index, index + 1)}
                    />
                    <Button
                      type="text"
                      size="small"
                      danger
                      aria-label={`移除${label} ${index + 1}`}
                      icon={<IconTrash size={15} />}
                      disabled={disabled}
                      onClick={() => remove(field.name)}
                    />
                  </Space>
                </Flex>
                <div className="grid grid-cols-1 gap-4 sm:grid-cols-[200px_minmax(0,1fr)]">
                  <GalleryUploadField
                    listName={name}
                    fieldName={field.name}
                    fieldKey={field.key}
                    label={label}
                    previewWidth={200}
                    disabled={disabled}
                    onBusyChange={onBusyChange}
                  />
                  <div className="min-w-0 space-y-2">
                    <Form.Item
                      label="标题"
                      name={[field.name, "title"]}
                      style={{ marginBottom: 8 }}
                    >
                      <Input disabled={disabled} placeholder="选填" />
                    </Form.Item>
                    <Form.Item
                      label="描述"
                      name={[field.name, "description"]}
                      style={{ marginBottom: 8 }}
                    >
                      <Input.TextArea
                        disabled={disabled}
                        autoSize={{ minRows: 2, maxRows: 4 }}
                        placeholder="选填"
                      />
                    </Form.Item>
                    <Form.Item
                      label="替代文本"
                      name={[field.name, "altText"]}
                      style={{ marginBottom: 0 }}
                    >
                      <Input disabled={disabled} placeholder="选填" />
                    </Form.Item>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </Form.List>
    );
  }

  return (
    <Form.List name={name}>
      {(fields, { add, remove, move }) => (
        <div className="my-3 space-y-3">
          <Flex justify="space-between" align="center" gap={12}>
            <Space size={8}>
              <Typography.Text>{label}</Typography.Text>
              {fields.length > 0 && (
                <Typography.Text type="secondary">{fields.length} 张图片</Typography.Text>
              )}
            </Space>
            <Button
              type="dashed"
              size="small"
              icon={<IconPhotoPlus size={16} stroke={1.5} />}
              disabled={disabled}
              onClick={() => add({})}
            >
              添加图片
            </Button>
          </Flex>

          {fields.length === 0 ? (
            <button
              type="button"
              disabled={disabled}
              onClick={() => add({})}
              className="flex min-h-32 w-full flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-slate-300 bg-slate-50/60 text-slate-500 transition-colors hover:border-blue-400 hover:bg-blue-50/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-500 disabled:cursor-not-allowed disabled:opacity-50"
            >
              <IconPhotoPlus size={30} stroke={1.25} />
              <span>相册还没有图片</span>
              <span className="text-sm text-slate-400">添加第一张图片</span>
            </button>
          ) : (
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
              {fields.map((field, index) => (
                <div
                  key={field.key}
                  className="space-y-2 rounded-xl border border-slate-200 bg-white p-2.5"
                >
                  <GalleryUploadField
                    listName={name}
                    fieldName={field.name}
                    fieldKey={field.key}
                    label="图片"
                    previewWidth="100%"
                    previewHeight={160}
                    disabled={disabled}
                    onBusyChange={onBusyChange}
                  />
                  <div className="space-y-2">
                    <Form.Item name={[field.name, "title"]} noStyle>
                      <Input size="small" placeholder="图片标题（可选）" />
                    </Form.Item>
                    <Form.Item name={[field.name, "description"]} noStyle>
                      <Input.TextArea
                        size="small"
                        autoSize={{ minRows: 1, maxRows: 3 }}
                        placeholder="图片描述（可选）"
                      />
                    </Form.Item>
                    <Form.Item name={[field.name, "altText"]} noStyle>
                      <Input size="small" placeholder="替代文本（可选）" />
                    </Form.Item>
                    <Flex justify="space-between" align="center" gap={8}>
                      <Typography.Text type="secondary" className="text-xs">
                        第 {index + 1} 张
                      </Typography.Text>
                      <Space size={0}>
                        <Button
                          type="text"
                          size="small"
                          icon={<IconArrowUp size={16} stroke={1.5} />}
                          aria-label={`上移第 ${index + 1} 张图片`}
                          disabled={disabled || !index}
                          onClick={() => move(index, index - 1)}
                        />
                        <Button
                          type="text"
                          size="small"
                          icon={<IconArrowDown size={16} stroke={1.5} />}
                          aria-label={`下移第 ${index + 1} 张图片`}
                          disabled={disabled || index === fields.length - 1}
                          onClick={() => move(index, index + 1)}
                        />
                        <Button
                          type="text"
                          size="small"
                          danger
                          icon={<IconTrash size={16} stroke={1.5} />}
                          disabled={disabled}
                          onClick={() => remove(field.name)}
                        >
                          删除
                        </Button>
                      </Space>
                    </Flex>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </Form.List>
  );
}
