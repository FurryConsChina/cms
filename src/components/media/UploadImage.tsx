import {
  useEffect,
  useRef,
  useState,
  type DragEvent,
  type FocusEvent,
  type ReactNode,
} from "react";
import {
  App,
  Button,
  Flex,
  Image,
  Progress,
  Spin,
  Tooltip,
  Typography,
  Upload,
  theme,
  type UploadProps,
} from "antd";
import { IconClipboard, IconPhotoUp, IconRefresh, IconTrash } from "@tabler/icons-react";
import ImgCrop from "antd-img-crop";
import type { MediaBinding } from "@/types/media";
import { uploadToCOS } from "@/utils/cos";
import { formatFileSize, optimizeImageForUpload } from "@/utils/imageCompress";
import { imageUrl } from "@/utils/imageLoader";
import { apiErrorMessage } from "@/utils/apiError";

const imageTypes = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif",
  "image/bmp",
];

const MAX_UPLOAD_BYTES = 50 * 1024 * 1024;
const MAX_INPUT_BYTES = 150 * 1024 * 1024;

type BusyStage = "idle" | "compressing" | "uploading";

function isMacPlatform() {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.userAgent);
}

function isEditableElement(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName;
  return tag === "INPUT" || tag === "TEXTAREA";
}

function extractImageFromDataTransfer(dataTransfer: DataTransfer | null): File | null {
  if (!dataTransfer) return null;
  for (const item of Array.from(dataTransfer.items)) {
    if (item.kind === "file" && item.type.startsWith("image/")) {
      const file = item.getAsFile();
      if (file) return file;
    }
  }
  for (const file of Array.from(dataTransfer.files)) {
    if (file.type.startsWith("image/")) return file;
  }
  return null;
}

function normalizeImageFile(file: File): File {
  if (file.name) return file;
  const ext = file.type.split("/")[1] || "png";
  return new File([file], `pasted.${ext}`, {
    type: file.type,
    lastModified: Date.now(),
  });
}

export default function UploadImage({
  value,
  onChange,
  onUploadSuccess,
  disabled,
  onBusyChange,
  hint,
  crop = false,
  aspect = 1,
  label = "图片",
  previewWidth = 120,
  previewHeight,
  fillHeight = false,
  compress = true,
}: {
  value?: MediaBinding | null;
  onChange?: (value: MediaBinding | null) => void;
  onUploadSuccess?: (asset: MediaBinding) => void;
  disabled?: boolean;
  onBusyChange?: (busy: boolean) => void;
  hint?: ReactNode;
  /** 是否在上传前裁剪图片。 */
  crop?: boolean;
  /** 裁剪框宽高比，仅在 crop 为 true 时生效。 */
  aspect?: number;
  label?: string;
  previewWidth?: number | string;
  previewHeight?: number;
  /** 撑满父级 Flex 容器的可用高度。 */
  fillHeight?: boolean;
  /** 是否在上传前自动使用 WASM 压缩超大图片。 */
  compress?: boolean;
}) {
  const { message } = App.useApp();
  const { token } = theme.useToken();
  const containerRef = useRef<HTMLDivElement>(null);
  const rejectedFiles = useRef(new WeakSet<File>());
  const pastedFiles = useRef(new WeakSet<File>());
  const pendingFromPaste = useRef(false);
  const compressionNote = useRef<string | undefined>(undefined);
  const busyRef = useRef(false);
  const hoveredRef = useRef(false);
  const dragDepthRef = useRef(0);

  const [busy, setBusy] = useState(false);
  const [stage, setStage] = useState<BusyStage>("idle");
  const [uploadPercent, setUploadPercent] = useState(0);
  const [hovered, setHovered] = useState(false);
  const [focused, setFocused] = useState(false);
  const [dragging, setDragging] = useState(false);

  const pasteShortcut = isMacPlatform() ? "⌘V" : "Ctrl+V";
  const hasImage = Boolean(value?.mediaAssetId);
  const numericWidth = typeof previewWidth === "number" ? previewWidth : undefined;
  const compact = numericWidth !== undefined && numericWidth < 180;
  const isInteractive = !disabled && !busy;
  const isReadyToPaste = isInteractive && (hovered || focused);

  const updateBusy = (next: boolean) => {
    busyRef.current = next;
    setBusy(next);
    if (!next) {
      setStage("idle");
      setUploadPercent(0);
    }
    onBusyChange?.(next);
  };

  const validate = (file: File) => {
    if (!imageTypes.includes(file.type)) {
      message.error("请选择 JPEG、PNG、WebP、GIF、AVIF 或 BMP 图片");
      return false;
    }
    const maxBytes = compress ? MAX_INPUT_BYTES : MAX_UPLOAD_BYTES;
    if (file.size > maxBytes) {
      message.error(`图片不能超过 ${Math.round(maxBytes / (1024 * 1024))} MB`);
      return false;
    }
    return true;
  };

  const dispatchFileToUpload = (file: File, fromPaste: boolean) => {
    const input = containerRef.current?.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) return;
    const normalized = normalizeImageFile(file);
    if (fromPaste) pastedFiles.current.add(normalized);
    const transfer = new DataTransfer();
    transfer.items.add(normalized);
    input.value = "";
    input.files = transfer.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  };

  const handleClipboardButtonClick = async () => {
    if (!isInteractive) return;
    if (!navigator.clipboard?.read) {
      message.info(`当前浏览器不支持按钮读取剪贴板，请悬停后按 ${pasteShortcut} 粘贴`);
      return;
    }
    try {
      const items = await navigator.clipboard.read();
      for (const item of items) {
        const imageType = item.types.find((type) => type.startsWith("image/"));
        if (!imageType) continue;
        const blob = await item.getType(imageType);
        const ext = imageType.split("/")[1] || "png";
        const file = new File([blob], `pasted.${ext}`, {
          type: imageType,
          lastModified: Date.now(),
        });
        dispatchFileToUpload(file, true);
        return;
      }
      message.info("剪贴板中没有图片");
    } catch {
      message.info(`未获取剪贴板权限，请将鼠标移到框内按 ${pasteShortcut} 粘贴`);
    }
  };

  useEffect(() => {
    if (!isReadyToPaste) return;

    const handlePaste = (event: ClipboardEvent) => {
      const imageFile = extractImageFromDataTransfer(event.clipboardData);
      if (!imageFile) return;
      if (!hoveredRef.current && isEditableElement(document.activeElement)) return;
      event.preventDefault();
      dispatchFileToUpload(imageFile, true);
    };

    window.addEventListener("paste", handlePaste);
    return () => window.removeEventListener("paste", handlePaste);
  }, [isReadyToPaste]);

  const handleDragEnter = (event: DragEvent<HTMLDivElement>) => {
    if (!isInteractive) return;
    if (!Array.from(event.dataTransfer.types).includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current += 1;
    setDragging(true);
  };

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    if (!isInteractive) return;
    if (!Array.from(event.dataTransfer.types).includes("Files")) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "copy";
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    if (!Array.from(event.dataTransfer.types).includes("Files")) return;
    event.preventDefault();
    dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
    if (dragDepthRef.current === 0) setDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    dragDepthRef.current = 0;
    setDragging(false);
    if (!isInteractive) return;
    event.preventDefault();
    const imageFile = extractImageFromDataTransfer(event.dataTransfer);
    if (!imageFile) {
      message.error("请拖入 JPEG、PNG、WebP、GIF、AVIF 或 BMP 图片");
      return;
    }
    dispatchFileToUpload(imageFile, false);
  };

  const customRequest: UploadProps["customRequest"] = (options) => {
    (async () => {
      try {
        setStage("uploading");
        setUploadPercent(0);
        const asset = await uploadToCOS({
          file: options.file as File,
          onProgress: (progress) => {
            const percent = Math.round(progress * 100);
            setUploadPercent(percent);
            options.onProgress?.({ percent });
          },
        });
        const binding = { mediaAssetId: asset.mediaAssetId, url: asset.url };
        onChange?.(value ? { ...value, ...binding } : binding);
        onUploadSuccess?.(binding);
        const note = compressionNote.current;
        compressionNote.current = undefined;
        message.success(note ? `${label}上传成功（${note}）` : `${label}上传成功`);
        options.onSuccess?.(asset);
      } finally {
        compressionNote.current = undefined;
        pendingFromPaste.current = false;
        updateBusy(false);
      }
    })().catch((error: unknown) => {
      message.error(apiErrorMessage(error, `${label}上传失败，请重试`));
      options.onError?.(error instanceof Error ? error : new Error(String(error)));
    });
  };

  const beforeUpload: UploadProps["beforeUpload"] = async (file) => {
    // beforeCrop 返回 false 时，裁剪库仍会调用 beforeUpload。
    if (rejectedFiles.current.has(file)) return Upload.LIST_IGNORE;
    const fromPaste = pastedFiles.current.has(file) || pendingFromPaste.current;
    if (!crop) {
      if (disabled || busyRef.current || !validate(file)) return Upload.LIST_IGNORE;
      updateBusy(true);
    }
    try {
      let nextFile: File = file;
      if (crop && nextFile.type !== "image/png") {
        // Canvas 不支持原格式时会导出 PNG，但裁剪库仍沿用原文件的 MIME 类型。
        const header = new Uint8Array(await nextFile.slice(0, 8).arrayBuffer());
        const pngSignature = [137, 80, 78, 71, 13, 10, 26, 10];
        if (pngSignature.every((byte, index) => header[index] === byte)) {
          nextFile = new File([nextFile], nextFile.name, { type: "image/png" });
        }
      }
      compressionNote.current = undefined;
      if (compress) {
        setStage("compressing");
        const optimized = await optimizeImageForUpload(nextFile, { fromPaste });
        nextFile = optimized.file;
        if (optimized.compressed) {
          compressionNote.current = `已压缩 ${formatFileSize(optimized.originalSize)} → ${formatFileSize(optimized.finalSize)}`;
        } else if (optimized.fallbackReason) {
          message.info(optimized.fallbackReason);
        }
      }
      if (nextFile.size > MAX_UPLOAD_BYTES) throw new Error("图片不能超过 50 MB");
      return nextFile;
    } catch (error) {
      message.error(apiErrorMessage(error));
      pendingFromPaste.current = false;
      updateBusy(false);
      return Upload.LIST_IGNORE;
    }
  };

  const renderUploadControl = (children: ReactNode, fullSize = false) => {
    const upload = (
      <Upload
        accept={imageTypes.join(",")}
        showUploadList={false}
        maxCount={1}
        customRequest={customRequest}
        disabled={disabled || busy}
        beforeUpload={beforeUpload}
        styles={
          fullSize
            ? {
                root: { width: "100%", height: "100%", display: "block" },
                trigger: { width: "100%", height: "100%", display: "block" },
              }
            : undefined
        }
      >
        {children}
      </Upload>
    );

    if (!crop) return upload;

    return (
      <ImgCrop
        aspect={aspect}
        quality={0.92}
        fillColor="transparent"
        rotationSlider
        showReset
        modalTitle={`裁剪${label}`}
        modalOk="裁剪并上传"
        modalCancel="取消"
        resetText="重置"
        beforeCrop={(file) => {
          if (disabled || busyRef.current || !validate(file)) {
            rejectedFiles.current.add(file);
            return false;
          }
          pendingFromPaste.current = pastedFiles.current.has(file);
          updateBusy(true);
          return true;
        }}
        onModalCancel={() => {
          pendingFromPaste.current = false;
          updateBusy(false);
        }}
      >
        {upload}
      </ImgCrop>
    );
  };

  const containerInteractionProps = {
    ref: containerRef,
    tabIndex: disabled ? undefined : 0,
    onMouseEnter: () => {
      hoveredRef.current = true;
      setHovered(true);
    },
    onMouseLeave: () => {
      hoveredRef.current = false;
      setHovered(false);
    },
    onFocus: () => setFocused(true),
    onBlur: (event: FocusEvent<HTMLDivElement>) => {
      if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false);
    },
    onDragEnter: handleDragEnter,
    onDragOver: handleDragOver,
    onDragLeave: handleDragLeave,
    onDrop: handleDrop,
  };

  const defaultEmptyHeight =
    previewHeight ??
    (crop && numericWidth !== undefined ? Math.round(numericWidth / aspect) : compact ? 120 : 168);

  const busyOverlay = busy ? (
    <Flex
      vertical
      align="center"
      justify="center"
      gap={8}
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 3,
        padding: 12,
        background: "rgba(255, 255, 255, 0.86)",
        backdropFilter: "blur(2px)",
      }}
    >
      {stage === "uploading" ? (
        <>
          <Progress
            type="circle"
            percent={uploadPercent}
            size={compact ? 42 : 52}
            strokeColor={token.colorPrimary}
          />
          <Typography.Text style={{ fontSize: 12 }}>正在上传...</Typography.Text>
        </>
      ) : (
        <>
          <Spin size={compact ? "small" : "default"} />
          <Typography.Text style={{ fontSize: 12 }}>
            {stage === "compressing" ? "正在压缩..." : "处理中..."}
          </Typography.Text>
        </>
      )}
    </Flex>
  ) : null;

  const dragOverlay = dragging ? (
    <Flex
      vertical
      align="center"
      justify="center"
      gap={6}
      style={{
        position: "absolute",
        inset: 0,
        zIndex: 4,
        padding: 12,
        background: token.colorPrimaryBg,
        border: `2px dashed ${token.colorPrimary}`,
        borderRadius: token.borderRadiusLG,
        color: token.colorPrimary,
        pointerEvents: "none",
      }}
    >
      <IconPhotoUp size={compact ? 22 : 28} stroke={1.5} />
      <Typography.Text strong style={{ color: token.colorPrimary, fontSize: compact ? 12 : 13 }}>
        {hasImage ? `松开以替换${label}` : `松开以上传${label}`}
      </Typography.Text>
    </Flex>
  ) : null;

  const resolvedPreviewHeight =
    previewHeight ??
    (crop && numericWidth !== undefined ? Math.round(numericWidth / aspect) : undefined);

  return (
    <Flex
      vertical
      gap={8}
      align="start"
      style={fillHeight ? { flex: 1, minHeight: 0, width: previewWidth } : { width: previewWidth }}
    >
      <div
        {...containerInteractionProps}
        style={{
          position: "relative",
          width: previewWidth,
          height: fillHeight ? "100%" : hasImage ? undefined : defaultEmptyHeight,
          minHeight: fillHeight ? 0 : undefined,
          flex: fillHeight ? 1 : undefined,
          display: "flex",
          flexDirection: "column",
          borderRadius: token.borderRadiusLG,
          overflow: "hidden",
          outline: "none",
          border: hasImage
            ? `1px solid ${dragging || isReadyToPaste ? token.colorPrimary : token.colorBorderSecondary}`
            : `1px dashed ${dragging || isReadyToPaste ? token.colorPrimary : token.colorBorder}`,
          background:
            !hasImage && (dragging || isReadyToPaste)
              ? token.colorPrimaryBg
              : hasImage
                ? token.colorBgContainer
                : token.colorFillAlter,
          transition: "border-color 0.2s, background-color 0.2s",
        }}
      >
        {hasImage ? (
          <>
            <div
              style={{
                position: "relative",
                width: "100%",
                height: fillHeight ? undefined : resolvedPreviewHeight,
                flex: fillHeight ? 1 : undefined,
                minHeight: fillHeight ? 0 : compact ? 100 : 120,
                background: token.colorFillQuaternary,
                display: "flex",
                alignItems: "center",
                justifyContent: "center",
                overflow: "hidden",
              }}
            >
              <Image
                src={value?.url ? imageUrl(value.url) : undefined}
                alt={label}
                width={previewWidth}
                height={fillHeight ? "100%" : resolvedPreviewHeight}
                preview={!busy}
                style={{
                  objectFit: "contain",
                  display: "block",
                  maxHeight: fillHeight || resolvedPreviewHeight ? undefined : 320,
                }}
              />
              {isReadyToPaste && !dragging && (
                <div
                  style={{
                    position: "absolute",
                    top: 8,
                    left: "50%",
                    transform: "translateX(-50%)",
                    padding: "2px 8px",
                    borderRadius: 999,
                    background: "rgba(0, 0, 0, 0.65)",
                    color: "#fff",
                    fontSize: 11,
                    lineHeight: 1.5,
                    whiteSpace: "nowrap",
                    pointerEvents: "none",
                    zIndex: 2,
                  }}
                >
                  {compact ? `${pasteShortcut} / 拖入替换` : `按 ${pasteShortcut} 或拖入替换`}
                </div>
              )}
              {busyOverlay}
            </div>

            <Flex
              align="center"
              justify={compact ? "space-around" : "space-between"}
              gap={4}
              style={{
                padding: compact ? "4px 4px" : "4px 8px",
                borderTop: `1px solid ${token.colorBorderSecondary}`,
                background: token.colorBgContainer,
                flexShrink: 0,
              }}
            >
              {renderUploadControl(
                compact ? (
                  <Tooltip title={`更换${label}`}>
                    <Button
                      type="text"
                      size="small"
                      aria-label={`更换${label}`}
                      icon={<IconRefresh size={15} stroke={1.6} />}
                      disabled={disabled || busy}
                    />
                  </Tooltip>
                ) : (
                  <Button
                    type="text"
                    size="small"
                    icon={<IconRefresh size={14} stroke={1.6} />}
                    disabled={disabled || busy}
                    style={{ paddingInline: 6 }}
                  >
                    更换
                  </Button>
                ),
              )}

              {compact ? (
                <Tooltip title={`粘贴替换（${pasteShortcut}）`}>
                  <Button
                    type="text"
                    size="small"
                    aria-label={`粘贴替换${label}`}
                    icon={<IconClipboard size={15} stroke={1.6} />}
                    disabled={disabled || busy}
                    onClick={() => void handleClipboardButtonClick()}
                  />
                </Tooltip>
              ) : (
                <Button
                  type="text"
                  size="small"
                  icon={<IconClipboard size={14} stroke={1.6} />}
                  disabled={disabled || busy}
                  onClick={() => void handleClipboardButtonClick()}
                  style={{ paddingInline: 6 }}
                >
                  粘贴
                </Button>
              )}

              {compact ? (
                <Tooltip title={`删除${label}`}>
                  <Button
                    type="text"
                    size="small"
                    danger
                    aria-label={`删除${label}`}
                    icon={<IconTrash size={15} stroke={1.6} />}
                    disabled={disabled || busy}
                    onClick={() => onChange?.(null)}
                  />
                </Tooltip>
              ) : (
                <Button
                  type="text"
                  size="small"
                  danger
                  icon={<IconTrash size={14} stroke={1.6} />}
                  disabled={disabled || busy}
                  onClick={() => onChange?.(null)}
                  style={{ paddingInline: 6 }}
                >
                  删除
                </Button>
              )}
            </Flex>
          </>
        ) : (
          <div style={{ position: "relative", flex: 1, minHeight: 0, width: "100%" }}>
            {renderUploadControl(
              <button
                type="button"
                disabled={disabled || busy}
                style={{
                  width: "100%",
                  height: "100%",
                  border: 0,
                  padding: compact ? 8 : 16,
                  background: "transparent",
                  color: "inherit",
                  cursor: disabled || busy ? "not-allowed" : "pointer",
                  display: "flex",
                  flexDirection: "column",
                  alignItems: "center",
                  justifyContent: "center",
                  gap: compact ? 4 : 6,
                  textAlign: "center",
                }}
              >
                <IconPhotoUp
                  size={compact ? 22 : 28}
                  stroke={1.5}
                  color={isReadyToPaste ? token.colorPrimary : token.colorTextTertiary}
                />
                <Typography.Text
                  strong={!compact}
                  style={{
                    fontSize: compact ? 12 : 14,
                    color: isReadyToPaste ? token.colorPrimary : token.colorText,
                  }}
                >
                  上传{label}
                </Typography.Text>
                <Typography.Text
                  type="secondary"
                  style={{
                    fontSize: compact ? 11 : 12,
                    lineHeight: 1.4,
                    color: isReadyToPaste ? token.colorPrimary : undefined,
                  }}
                >
                  {compact
                    ? isReadyToPaste
                      ? `按 ${pasteShortcut} 粘贴`
                      : `拖拽 / ${pasteShortcut}`
                    : isReadyToPaste
                      ? `按 ${pasteShortcut} 可直接粘贴`
                      : `点击、拖拽或按 ${pasteShortcut} 粘贴`}
                </Typography.Text>
              </button>,
              true,
            )}
            {busyOverlay}
          </div>
        )}
        {dragOverlay}
      </div>
      {hint != null && <Typography.Text type="secondary">{hint}</Typography.Text>}
    </Flex>
  );
}
