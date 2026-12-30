import { confirmUpload, getUploadSignature } from "@/api/cms/upload";

function camSafeUrlEncode(value: string): string {
  return encodeURIComponent(value)
    .replace(/!/g, "%21")
    .replace(/'/g, "%27")
    .replace(/\(/g, "%28")
    .replace(/\)/g, "%29")
    .replace(/\*/g, "%2A");
}

function serializeSignParams(params: Record<string, string>): {
  serialized: string;
  keyList: string;
} {
  const entries = Object.entries(params)
    .map<[string, string]>(([key, value]) => [
      camSafeUrlEncode(key).toLowerCase(),
      camSafeUrlEncode(value),
    ])
    .sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));

  return {
    serialized: entries.map(([key, value]) => `${key}=${value}`).join("&"),
    keyList: entries.map(([key]) => key).join(";"),
  };
}

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

async function sha1Hex(message: string): Promise<string> {
  const encoder = new TextEncoder();
  const digest = await crypto.subtle.digest("SHA-1", encoder.encode(message));
  return toHex(digest);
}

async function hmacSha1Hex(secret: string, message: string): Promise<string> {
  const encoder = new TextEncoder();
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-1" },
    false,
    ["sign"],
  );
  const signature = await crypto.subtle.sign("HMAC", cryptoKey, encoder.encode(message));
  return toHex(signature);
}

async function createCosAuthorization({
  secretId,
  secretKey,
  method,
  pathname,
  keyTime,
  headers,
  query,
}: {
  secretId: string;
  secretKey: string;
  method: string;
  pathname: string;
  keyTime: string;
  headers: Record<string, string>;
  query?: Record<string, string>;
}): Promise<string> {
  const signKey = await hmacSha1Hex(secretKey, keyTime);
  const encodedQuery = serializeSignParams(query ?? {});
  const encodedHeaders = serializeSignParams(headers);
  const formatString = [
    method.toLowerCase(),
    pathname,
    encodedQuery.serialized,
    encodedHeaders.serialized,
    "",
  ].join("\n");
  const hashedFormat = await sha1Hex(formatString);
  const stringToSign = ["sha1", keyTime, hashedFormat, ""].join("\n");
  const signature = await hmacSha1Hex(signKey, stringToSign);

  return [
    "q-sign-algorithm=sha1",
    `q-ak=${secretId}`,
    `q-sign-time=${keyTime}`,
    `q-key-time=${keyTime}`,
    `q-header-list=${encodedHeaders.keyList}`,
    `q-url-param-list=${encodedQuery.keyList}`,
    `q-signature=${signature}`,
  ].join("&");
}

function putObjectWithXHR({
  url,
  file,
  authorization,
  securityToken,
  onProgress,
}: {
  url: string;
  file: File;
  authorization: string;
  securityToken?: string;
  onProgress?: (percent: number) => void;
}): Promise<{ ETag: string }> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("PUT", url, true);
    xhr.setRequestHeader("Authorization", authorization);
    if (file.type) {
      xhr.setRequestHeader("Content-Type", file.type);
    }
    if (securityToken) {
      xhr.setRequestHeader("x-cos-security-token", securityToken);
    }

    xhr.upload.onprogress = (event) => {
      if (event.lengthComputable && event.total > 0) {
        onProgress?.(Math.min(1, event.loaded / event.total));
      }
    };

    xhr.onload = () => {
      if (xhr.status >= 200 && xhr.status < 300) {
        const etag = xhr.getResponseHeader("etag") ?? "";
        if (!etag) {
          reject(new Error("文件上传失败"));
          return;
        }
        onProgress?.(1);
        resolve({ ETag: etag });
        return;
      }
      reject(new Error(`文件上传失败（HTTP ${xhr.status}）`));
    };

    xhr.onerror = () => {
      reject(new Error("网络异常或跨域请求被拦截，文件上传失败"));
    };

    xhr.onabort = () => {
      reject(new Error("文件上传已取消"));
    };

    xhr.ontimeout = () => {
      reject(new Error("文件上传超时，请重试"));
    };

    xhr.send(file);
  });
}

export async function uploadToCOS({
  file,
  onProgress,
}: {
  file: File;
  onProgress?: (percent: number) => void;
}) {
  // 后端仅使用扩展名识别类型；裁剪后的 MIME 类型可能与原文件名不同。
  const fileName = `image.${file.type.split("/")[1]}`;
  const signedKey = await getUploadSignature({ fileName });

  const { tempSecretId, tempSecretKey, sessionToken, startTime, expiredTime, bucket, region, key } =
    signedKey;
  const normalizedKey = key.startsWith("/") ? key.slice(1) : key;
  const host = `${bucket}.cos.${region}.myqcloud.com`;
  const pathname = `/${normalizedKey}`;
  const encodedPath = camSafeUrlEncode(normalizedKey).replace(/%2F/g, "/");
  const requestUrl = `https://${host}/${encodedPath}`;
  const now = Math.floor(Date.now() / 1000) - 1;
  const keyTime = startTime && expiredTime ? `${startTime};${expiredTime}` : `${now};${now + 900}`;

  const authorization = await createCosAuthorization({
    secretId: tempSecretId,
    secretKey: tempSecretKey,
    method: "PUT",
    pathname,
    keyTime,
    headers: { Host: host },
  });

  const uploadRes = await putObjectWithXHR({
    url: requestUrl,
    file,
    authorization,
    securityToken: sessionToken,
    onProgress,
  });

  await confirmUpload(signedKey.mediaAssetId);
  return { ...uploadRes, mediaAssetId: signedKey.mediaAssetId, url: signedKey.url };
}
