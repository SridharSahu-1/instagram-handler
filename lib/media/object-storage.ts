import { createHash, createHmac } from "node:crypto";
const hash = (body: Buffer | string) =>
  createHash("sha256").update(body).digest("hex");
const hmac = (key: Buffer | string, message: string) =>
  createHmac("sha256", key).update(message).digest();
export type StorageConfig = {
  endpoint: string;
  bucket: string;
  region: string;
  accessKey: string;
  secretKey: string;
};
export function storageConfig(): StorageConfig {
  const endpoint = process.env.S3_ENDPOINT,
    bucket = process.env.S3_BUCKET,
    accessKey = process.env.S3_ACCESS_KEY,
    secretKey = process.env.S3_SECRET_KEY,
    region = process.env.S3_REGION ?? "auto";
  if (!endpoint?.startsWith("https://") || !bucket || !accessKey || !secretKey)
    throw new Error("Configure HTTPS S3-compatible storage and credentials");
  return { endpoint, bucket, accessKey, secretKey, region };
}
export function signedObjectRequest(
  config: StorageConfig,
  method: "GET" | "PUT",
  key: string,
  bytes: Buffer = Buffer.alloc(0),
  mime = "application/octet-stream",
  now = new Date(),
) {
  if (!/^[a-f0-9-]{36}$/.test(key)) throw new Error("Invalid object key");
  const url = new URL(config.endpoint);
  if (url.protocol !== "https:" || url.search || url.username || url.password)
    throw new Error("Invalid storage endpoint");
  url.pathname = `${url.pathname.replace(/\/$/, "")}/${encodeURIComponent(config.bucket)}/${key}`;
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ""),
    day = amzDate.slice(0, 8),
    payloadHash = hash(bytes);
  const headers: Record<string, string> = {
    "content-type": mime,
    host: url.host,
    "x-amz-content-sha256": payloadHash,
    "x-amz-date": amzDate,
  };
  const names = Object.keys(headers).sort(),
    signed = names.join(";"),
    canonicalHeaders = names.map((n) => `${n}:${headers[n].trim()}\n`).join("");
  const canonical = [
      method,
      url.pathname,
      "",
      canonicalHeaders,
      signed,
      payloadHash,
    ].join("\n"),
    scope = `${day}/${config.region}/s3/aws4_request`;
  const stringToSign = `AWS4-HMAC-SHA256\n${amzDate}\n${scope}\n${hash(canonical)}`;
  const signing = hmac(
    hmac(hmac(hmac(`AWS4${config.secretKey}`, day), config.region), "s3"),
    "aws4_request",
  );
  headers.authorization = `AWS4-HMAC-SHA256 Credential=${config.accessKey}/${scope}, SignedHeaders=${signed}, Signature=${createHmac("sha256", signing).update(stringToSign).digest("hex")}`;
  return { url, headers };
}
export async function putObject(key: string, bytes: Buffer, mime: string) {
  const request = signedObjectRequest(storageConfig(), "PUT", key, bytes, mime);
  try {
    const response = await fetch(request.url, {
      method: "PUT",
      headers: request.headers,
      body: new Uint8Array(bytes),
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) throw new Error();
  } catch {
    throw new Error(
      "Object upload failed; check storage connectivity and credentials",
    );
  }
}
export async function getObject(key: string) {
  const request = signedObjectRequest(storageConfig(), "GET", key);
  try {
    const response = await fetch(request.url, {
      headers: request.headers,
      signal: AbortSignal.timeout(60000),
    });
    if (!response.ok) throw new Error();
    return Buffer.from(await response.arrayBuffer());
  } catch {
    throw new Error(
      "Object download failed; check storage connectivity and credentials",
    );
  }
}

// Stream final exports through the stable studio URL; never expose S3 credentials
// or make the bucket (including private narration originals) publicly readable.
export async function streamObject(key: string, range: string | null) {
  const request = signedObjectRequest(storageConfig(), "GET", key);
  try {
    const response = await fetch(request.url, {
      headers: { ...request.headers, ...(range ? { Range: range } : {}) },
      signal: AbortSignal.timeout(60000),
      redirect: "error",
      cache: "no-store",
    });
    if (![200, 206, 416].includes(response.status)) throw new Error();
    return response;
  } catch {
    throw new Error(
      "Object streaming failed; check storage connectivity and credentials",
    );
  }
}
