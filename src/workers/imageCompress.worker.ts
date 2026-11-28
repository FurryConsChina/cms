import decodeJpeg, { init as initJpegDecode } from "@jsquash/jpeg/decode";
import encodeJpeg, { init as initJpegEncode } from "@jsquash/jpeg/encode";
import decodePng, { init as initPngDecode } from "@jsquash/png/decode";
import encodeWebp, { init as initWebpEncode } from "@jsquash/webp/encode";

const WEBP_MAX_DIMENSION = 16383;
const JPEG_MAX_DIMENSION = 65535;
const BMP_CANVAS_MAX_DIMENSION = 16384;

const pngDecodeWasmUrl = new URL("@jsquash/png/codec/pkg/squoosh_png_bg.wasm", import.meta.url);
const jpegDecodeWasmUrl = new URL("@jsquash/jpeg/codec/dec/mozjpeg_dec.wasm", import.meta.url);
const jpegEncodeWasmUrl = new URL("@jsquash/jpeg/codec/enc/mozjpeg_enc.wasm", import.meta.url);
const webpEncodeWasmUrl = new URL("@jsquash/webp/codec/enc/webp_enc.wasm", import.meta.url);
const webpEncodeSimdWasmUrl = new URL(
  "@jsquash/webp/codec/enc/webp_enc_simd.wasm",
  import.meta.url,
);

export interface ImageCompressRequest {
  id: number;
  buffer: ArrayBuffer;
  mimeType: string;
  quality: number;
}

export interface ImageCompressResponse {
  id: number;
  ok: boolean;
  buffer?: ArrayBuffer;
  mimeType?: "image/jpeg" | "image/webp";
  width?: number;
  height?: number;
  hasAlpha?: boolean;
  error?: string;
}

let pngDecodeReady: Promise<unknown> | undefined;
let jpegDecodeReady: Promise<unknown> | undefined;
let jpegEncodeReady: Promise<unknown> | undefined;
let webpEncodeReady: Promise<unknown> | undefined;

function ensurePngDecode() {
  if (!pngDecodeReady) {
    pngDecodeReady = initPngDecode(pngDecodeWasmUrl).catch((error: unknown) => {
      pngDecodeReady = undefined;
      throw error;
    });
  }
  return pngDecodeReady;
}

function ensureJpegDecode() {
  if (!jpegDecodeReady) {
    jpegDecodeReady = initJpegDecode({
      locateFile: () => jpegDecodeWasmUrl.href,
    }).catch((error: unknown) => {
      jpegDecodeReady = undefined;
      throw error;
    });
  }
  return jpegDecodeReady;
}

function ensureJpegEncode() {
  if (!jpegEncodeReady) {
    jpegEncodeReady = initJpegEncode({
      locateFile: () => jpegEncodeWasmUrl.href,
    }).catch((error: unknown) => {
      jpegEncodeReady = undefined;
      throw error;
    });
  }
  return jpegEncodeReady;
}

function ensureWebpEncode() {
  if (!webpEncodeReady) {
    webpEncodeReady = initWebpEncode({
      locateFile: (path: string) =>
        path.includes("simd") ? webpEncodeSimdWasmUrl.href : webpEncodeWasmUrl.href,
    }).catch((error: unknown) => {
      webpEncodeReady = undefined;
      throw error;
    });
  }
  return webpEncodeReady;
}

async function decodeBmp(buffer: ArrayBuffer): Promise<ImageData> {
  if (typeof createImageBitmap !== "function" || typeof OffscreenCanvas === "undefined") {
    throw new Error("当前浏览器不支持在后台解码 BMP 图片");
  }
  const bitmap = await createImageBitmap(new Blob([buffer], { type: "image/bmp" }));
  try {
    if (bitmap.width > BMP_CANVAS_MAX_DIMENSION || bitmap.height > BMP_CANVAS_MAX_DIMENSION) {
      throw new Error("BMP 图片尺寸超出处理上限");
    }
    const canvas = new OffscreenCanvas(bitmap.width, bitmap.height);
    const context = canvas.getContext("2d");
    if (!context) throw new Error("无法创建 BMP 解码上下文");
    context.drawImage(bitmap, 0, 0);
    return context.getImageData(0, 0, bitmap.width, bitmap.height);
  } finally {
    bitmap.close();
  }
}

async function decodeImage(buffer: ArrayBuffer, mimeType: string): Promise<ImageData> {
  if (mimeType === "image/png") {
    await ensurePngDecode();
    return decodePng(buffer);
  }
  if (mimeType === "image/jpeg") {
    await ensureJpegDecode();
    return decodeJpeg(buffer, { preserveOrientation: true });
  }
  if (mimeType === "image/bmp") {
    return decodeBmp(buffer);
  }
  throw new Error(`不支持压缩的图片格式：${mimeType}`);
}

function hasTransparentPixel(data: Uint8ClampedArray): boolean {
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 255) return true;
  }
  return false;
}

function flattenTransparencyOnWhite(data: Uint8ClampedArray) {
  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha === 255) continue;
    const ratio = alpha / 255;
    const inverse = 1 - ratio;
    data[i] = Math.round(data[i] * ratio + 255 * inverse);
    data[i + 1] = Math.round(data[i + 1] * ratio + 255 * inverse);
    data[i + 2] = Math.round(data[i + 2] * ratio + 255 * inverse);
    data[i + 3] = 255;
  }
}

interface WorkerScope {
  addEventListener: (
    type: "message",
    listener: (event: MessageEvent<ImageCompressRequest>) => void,
  ) => void;
  postMessage: (message: ImageCompressResponse, transfer?: Transferable[]) => void;
}

const workerScope = self as unknown as WorkerScope;

workerScope.addEventListener("message", (event) => {
  const { id, buffer, mimeType, quality } = event.data;
  void (async () => {
    try {
      const imageData = await decodeImage(buffer, mimeType);
      const { width, height } = imageData;
      const hasAlpha = mimeType !== "image/jpeg" && hasTransparentPixel(imageData.data);

      if (hasAlpha && width <= WEBP_MAX_DIMENSION && height <= WEBP_MAX_DIMENSION) {
        await ensureWebpEncode();
        const encoded = await encodeWebp(imageData, {
          quality,
          method: 4,
          alpha_quality: 100,
          use_sharp_yuv: 1,
        });
        workerScope.postMessage(
          {
            id,
            ok: true,
            buffer: encoded,
            mimeType: "image/webp",
            width,
            height,
            hasAlpha,
          },
          [encoded],
        );
        return;
      }

      if (width > JPEG_MAX_DIMENSION || height > JPEG_MAX_DIMENSION) {
        throw new Error("图片尺寸超过 JPEG 最大限制");
      }

      if (hasAlpha) {
        flattenTransparencyOnWhite(imageData.data);
      }

      await ensureJpegEncode();
      const encoded = await encodeJpeg(imageData, {
        quality,
        progressive: true,
        optimize_coding: true,
        auto_subsample: false,
        chroma_subsample: 1,
      });

      workerScope.postMessage(
        {
          id,
          ok: true,
          buffer: encoded,
          mimeType: "image/jpeg",
          width,
          height,
          hasAlpha,
        },
        [encoded],
      );
    } catch (error) {
      workerScope.postMessage({
        id,
        ok: false,
        error: error instanceof Error ? error.message : String(error),
      });
    }
  })();
});
