import { useEffect, useRef, useState } from "react";
import { Empty, Flex, Image, Tag, Typography, theme } from "antd";
import { imageUrl } from "@/utils/imageLoader";
import type { NormalizedRegion } from "./posterRecognition";

export interface RegionOverlayItem {
  id: string;
  label: string;
  region: NormalizedRegion;
  active?: boolean;
  onSelect?: () => void;
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

/** 展示 AI 识别出的局部裁切切片与整张原海报高亮位置，便于人工复核。 */
export default function PosterRegionViewer({
  src,
  label,
  region,
  imageWidth,
  imageHeight,
  overlays = [],
  fullMaxHeight = 460,
}: {
  src?: string;
  label?: string;
  region: NormalizedRegion | null;
  imageWidth?: number;
  imageHeight?: number;
  overlays?: RegionOverlayItem[];
  fullMaxHeight?: number;
}) {
  const { token } = theme.useToken();
  const [naturalSize, setNaturalSize] = useState<{ width: number; height: number } | undefined>(
    imageWidth && imageHeight ? { width: imageWidth, height: imageHeight } : undefined,
  );
  const activeBoxRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (imageWidth && imageHeight) {
      setNaturalSize({ width: imageWidth, height: imageHeight });
    }
  }, [imageWidth, imageHeight, src]);

  const hasRegion = Boolean(region);
  const regionX = region?.x;
  const regionY = region?.y;
  const regionWidth = region?.width;
  const regionHeight = region?.height;

  useEffect(() => {
    if (!hasRegion || !activeBoxRef.current) return;
    activeBoxRef.current.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [hasRegion, regionX, regionY, regionWidth, regionHeight, src]);

  if (!src) {
    return <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="暂无原海报图片" />;
  }

  const resolvedSrc = imageUrl(src);
  const aspectRatio = naturalSize ? naturalSize.width / naturalSize.height : 0.75;

  // 局部切片在原始定位框四周外扩上下文边距，避免文字贴边难辨认。
  const cropBox = region
    ? (() => {
        const padX = Math.max(0.04, region.width * 0.12);
        const padY = Math.max(0.015, region.height * 0.18);
        const x1 = clamp(region.x - padX, 0, 1);
        const y1 = clamp(region.y - padY, 0, 1);
        const x2 = clamp(region.x + region.width + padX, 0, 1);
        const y2 = clamp(region.y + region.height + padY, 0, 1);
        const width = Math.max(0.05, x2 - x1);
        const height = Math.max(0.02, y2 - y1);
        return { x: x1, y: y1, width, height };
      })()
    : null;

  const realCropAspect = cropBox ? (cropBox.width / cropBox.height) * aspectRatio : 2;
  const cropMaxWidth = Math.max(180, Math.round(220 * realCropAspect));

  return (
    <Flex vertical gap={12}>
      <div>
        <Flex justify="space-between" align="center" gap={8} style={{ marginBottom: 6 }}>
          <Typography.Text strong>AI 识别区域</Typography.Text>
          {region ? (
            <Tag color="blue" style={{ marginInlineEnd: 0 }}>
              已定位
            </Tag>
          ) : (
            <Tag style={{ marginInlineEnd: 0 }}>模型未返回坐标</Tag>
          )}
        </Flex>
        {cropBox && region ? (
          <div
            style={{
              position: "relative",
              width: "100%",
              maxWidth: cropMaxWidth,
              aspectRatio: String(realCropAspect),
              overflow: "hidden",
              borderRadius: token.borderRadiusLG,
              border: `1px solid ${token.colorPrimaryBorder}`,
              background: token.colorFillQuaternary,
            }}
          >
            <img
              src={resolvedSrc}
              alt={`${label ?? "海报"}识别局部`}
              style={{
                width: `${100 / cropBox.width}%`,
                maxWidth: "none",
                height: "auto",
                display: "block",
                transform: `translate(-${cropBox.x * 100}%, -${cropBox.y * 100}%)`,
              }}
            />
            <div
              style={{
                position: "absolute",
                left: `${((region.x - cropBox.x) / cropBox.width) * 100}%`,
                top: `${((region.y - cropBox.y) / cropBox.height) * 100}%`,
                width: `${(region.width / cropBox.width) * 100}%`,
                height: `${(region.height / cropBox.height) * 100}%`,
                border: `2px solid ${token.colorPrimary}`,
                borderRadius: 4,
                boxShadow: "0 0 0 1px rgba(255,255,255,0.85) inset",
                pointerEvents: "none",
              }}
            />
          </div>
        ) : (
          <div
            style={{
              padding: "10px 12px",
              borderRadius: token.borderRadiusLG,
              background: token.colorFillAlter,
              border: `1px dashed ${token.colorBorder}`,
            }}
          >
            <Typography.Text type="secondary" style={{ fontSize: 12 }}>
              当前模型未输出该条目的坐标框，请对照下方原海报核对内容。
            </Typography.Text>
          </div>
        )}
      </div>

      <div>
        <Flex justify="space-between" align="center" gap={8} style={{ marginBottom: 6 }}>
          <Typography.Text strong>{label || "原海报上下文"}</Typography.Text>
          <Typography.Text type="secondary" style={{ fontSize: 12 }}>
            点击图片可放大查看
          </Typography.Text>
        </Flex>
        <div
          style={{
            maxHeight: fullMaxHeight,
            overflowY: "auto",
            borderRadius: token.borderRadiusLG,
            border: `1px solid ${token.colorBorderSecondary}`,
            background: token.colorFillQuaternary,
          }}
        >
          <div style={{ position: "relative", width: "100%" }}>
            <Image
              src={resolvedSrc}
              alt={label ?? "活动海报"}
              width="100%"
              style={{ display: "block" }}
              onLoad={(event) => {
                const img = event.currentTarget;
                if (img.naturalWidth && img.naturalHeight) {
                  setNaturalSize({ width: img.naturalWidth, height: img.naturalHeight });
                }
              }}
            />
            {overlays.map((item) => (
              <div
                key={item.id}
                onClick={item.onSelect}
                title={item.label}
                style={{
                  position: "absolute",
                  left: `${item.region.x * 100}%`,
                  top: `${item.region.y * 100}%`,
                  width: `${item.region.width * 100}%`,
                  height: `${item.region.height * 100}%`,
                  border: item.active
                    ? `2px solid ${token.colorPrimary}`
                    : "1px dashed rgba(22, 119, 255, 0.55)",
                  background: item.active ? "rgba(22, 119, 255, 0.14)" : "rgba(22, 119, 255, 0.04)",
                  borderRadius: 4,
                  cursor: item.onSelect ? "pointer" : "default",
                  pointerEvents: item.onSelect ? "auto" : "none",
                  zIndex: item.active ? 2 : 1,
                }}
              />
            ))}
            {region && (
              <div
                ref={activeBoxRef}
                style={{
                  position: "absolute",
                  left: `${region.x * 100}%`,
                  top: `${region.y * 100}%`,
                  width: `${region.width * 100}%`,
                  height: `${region.height * 100}%`,
                  border: `2px solid ${token.colorPrimary}`,
                  background: "rgba(22, 119, 255, 0.18)",
                  boxShadow: "0 0 0 2px rgba(255, 255, 255, 0.9)",
                  borderRadius: 4,
                  pointerEvents: "none",
                  zIndex: 3,
                }}
              />
            )}
          </div>
        </div>
      </div>
    </Flex>
  );
}
