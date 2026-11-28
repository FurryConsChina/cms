import type { ImageCompressRequest, ImageCompressResponse } from "@/workers/imageCompress.worker";

const KB = 1024;
const MB = 1024 * KB;

const PASTE_LOSSLESS_THRESHOLD = 512 * KB;
const FILE_LOSSLESS_THRESHOLD = 1 * MB;
const JPEG_REENCODE_THRESHOLD = 4 * MB;

const LOSSLESS_QUALITY = 88;
const JPEG_REENCODE_QUALITY = 86;
const JPEG_MIN_SAVINGS_RATIO = 0.85;

// 单张图片超过 1.2 亿像素时（RGBA 约 480 MB）跳过浏览器内 WASM 解码，避免内存溢出。
const MAX_SAFE_PIXELS = 120_000_000;

export interface OptimizeImageResult {
  file: File;
  compressed: boolean;
  originalSize: number;
  finalSize: number;
  fallbackReason?: string;
}

export function formatFileSize(bytes: number): string {
  if (bytes >= MB) return `${(bytes / MB).toFixed(bytes >= 10 * MB ? 1 : 2)} MB`;
  if (bytes >= KB) return `${Math.round(bytes / KB)} KB`;
  return `${bytes} B`;
}

function readPngDimensions(header: Uint8Array): { width: number; height: number } | null {
  if (header.length < 24) return null;
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  if (!signature.every((byte, index) => header[index] === byte)) return null;
  // IHDR chunk starts at byte 12 ("IHDR"), width at 16..19, height at 20..23 (big-endian).
  if (header[12] !== 0x49 || header[13] !== 0x48 || header[14] !== 0x44 || header[15] !== 0x52) {
    return null;
  }
  const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
  return {
    width: view.getUint32(16, false),
    height: view.getUint32(20, false),
  };
}

function replaceExtension(fileName: string, mimeType: "image/jpeg" | "image/webp"): string {
  const ext = mimeType === "image/webp" ? "webp" : "jpg";
  const base = fileName.replace(/\.[^.]+$/, "") || "image";
  return `${base}.${ext}`;
}

let workerInstance: Worker | undefined;
let requestCounter = 0;
let workerQueue: Promise<void> = Promise.resolve();

function getCompressionWorker(): Worker {
  if (!workerInstance) {
    workerInstance = new Worker(new URL("../workers/imageCompress.worker.ts", import.meta.url), {
      type: "module",
    });
  }
  return workerInstance;
}

function resetCompressionWorker() {
  if (workerInstance) {
    workerInstance.terminate();
    workerInstance = undefined;
  }
}

function runWorkerCompression(
  buffer: ArrayBuffer,
  mimeType: string,
  quality: number,
): Promise<ImageCompressResponse> {
  const task = workerQueue.then(
    () =>
      new Promise<ImageCompressResponse>((resolve, reject) => {
        const worker = getCompressionWorker();
        const id = ++requestCounter;

        const cleanup = () => {
          worker.removeEventListener("message", onMessage);
          worker.removeEventListener("error", onError);
        };

        const onMessage = (event: MessageEvent<ImageCompressResponse>) => {
          if (event.data.id !== id) return;
          cleanup();
          resolve(event.data);
        };

        const onError = (event: ErrorEvent) => {
          cleanup();
          resetCompressionWorker();
          reject(new Error(event.message || "图片压缩线程执行失败"));
        };

        worker.addEventListener("message", onMessage);
        worker.addEventListener("error", onError);

        const request: ImageCompressRequest = { id, buffer, mimeType, quality };
        worker.postMessage(request, [buffer]);
      }),
  );

  // 保持队列串行且不因单次失败中断后续任务。
  workerQueue = task.then(
    () => undefined,
    () => undefined,
  );
  return task;
}

function getCompressionPlan(
  file: File,
  fromPaste: boolean,
): {
  quality: number;
  minRatio: number;
} | null {
  if (file.type === "image/png" || file.type === "image/bmp") {
    const threshold = fromPaste ? PASTE_LOSSLESS_THRESHOLD : FILE_LOSSLESS_THRESHOLD;
    if (file.size <= threshold) return null;
    return { quality: LOSSLESS_QUALITY, minRatio: 1 };
  }

  if (file.type === "image/jpeg") {
    if (file.size <= JPEG_REENCODE_THRESHOLD) return null;
    return { quality: JPEG_REENCODE_QUALITY, minRatio: JPEG_MIN_SAVINGS_RATIO };
  }

  // GIF、WebP、AVIF 默认保持原文件，避免破坏动图或产生无收益二次压缩。
  return null;
}

export async function optimizeImageForUpload(
  file: File,
  options: { fromPaste?: boolean } = {},
): Promise<OptimizeImageResult> {
  const originalSize = file.size;
  const plan = getCompressionPlan(file, Boolean(options.fromPaste));
  if (!plan || typeof Worker === "undefined") {
    return { file, compressed: false, originalSize, finalSize: originalSize };
  }

  if (file.type === "image/png") {
    const header = new Uint8Array(await file.slice(0, 24).arrayBuffer());
    const dims = readPngDimensions(header);
    if (dims && dims.width * dims.height > MAX_SAFE_PIXELS) {
      return {
        file,
        compressed: false,
        originalSize,
        finalSize: originalSize,
        fallbackReason: "图片像素过大，已跳过自动压缩并上传原图",
      };
    }
  }

  try {
    const buffer = await file.arrayBuffer();
    const response = await runWorkerCompression(buffer, file.type, plan.quality);
    if (!response.ok || !response.buffer || !response.mimeType) {
      return {
        file,
        compressed: false,
        originalSize,
        finalSize: originalSize,
        fallbackReason: response.error ?? "图片压缩失败，已回退上传原图",
      };
    }

    const finalSize = response.buffer.byteLength;
    const isSmallerEnough =
      plan.minRatio < 1 ? finalSize <= originalSize * plan.minRatio : finalSize < originalSize;

    if (!isSmallerEnough) {
      return { file, compressed: false, originalSize, finalSize: originalSize };
    }

    const optimizedFile = new File(
      [response.buffer],
      replaceExtension(file.name, response.mimeType),
      {
        type: response.mimeType,
        lastModified: file.lastModified,
      },
    );

    return {
      file: optimizedFile,
      compressed: true,
      originalSize,
      finalSize,
    };
  } catch (error) {
    return {
      file,
      compressed: false,
      originalSize,
      finalSize: originalSize,
      fallbackReason:
        error instanceof Error
          ? `${error.message}，已回退上传原图`
          : "图片压缩失败，已回退上传原图",
    };
  }
}
