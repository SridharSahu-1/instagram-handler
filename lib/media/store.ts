import { randomUUID, createHash } from "node:crypto";
import { mkdir, writeFile, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import type { Database } from "../db";
import { env } from "../env";
import { putObject, getObject } from "./object-storage";
export type Asset = {
  id: string;
  object_key: string;
  mime: string;
  bytes: number;
  metadata: Record<string, unknown>;
};
export const assetRoot = () => resolve(process.cwd(), ".local/assets");
export async function storeAsset(
  db: Database,
  bytes: Buffer,
  mime: string,
  origin = "owner_upload",
  metadata: Record<string, unknown> = {},
) {
  if (!bytes.length || bytes.length > 100 * 1024 * 1024)
    throw new Error("Media must be between 1 byte and 100 MB");
  if (
    mime === "image/jpeg" &&
    !(bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255)
  )
    throw new Error("Invalid JPEG signature");
  if (mime === "video/mp4" && bytes.subarray(4, 8).toString() !== "ftyp")
    throw new Error("Invalid MP4 signature");
  if (
    mime === "audio/wav" &&
    (!metadata.privateOriginal ||
      bytes.subarray(0, 4).toString() !== "RIFF" ||
      bytes.subarray(8, 12).toString() !== "WAVE")
  )
    throw new Error("Invalid private WAV asset");
  if (!["image/jpeg", "video/mp4", "audio/wav"].includes(mime))
    throw new Error("Use JPEG images or MP4 videos");
  const id = randomUUID(),
    key = randomUUID();
  const storage = process.env.MEDIA_STORAGE ?? "local";
  if (storage === "s3") await putObject(key, bytes, mime);
  else {
    await mkdir(assetRoot(), { recursive: true });
    await writeFile(resolve(assetRoot(), key), bytes, {
      flag: "wx",
      mode: 0o600,
    });
  }
  await db.query(
    "INSERT INTO assets(id,object_key,mime,bytes,checksum,origin,metadata) VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb)",
    [
      id,
      key,
      mime,
      bytes.length,
      createHash("sha256").update(bytes).digest("hex"),
      origin,
      JSON.stringify({ ...metadata, storage }),
    ],
  );
  return id;
}
export async function getAsset(db: Database, id: string) {
  const [row] = await db.query<Asset>("SELECT * FROM assets WHERE id=$1", [id]);
  if (!row) throw new Error("Media not found");
  return row;
}
export async function assetBytes(asset: Asset) {
  if (!/^[a-f0-9-]{36}$/.test(asset.object_key))
    throw new Error("Invalid asset key");
  if (asset.metadata.storage === "s3") return getObject(asset.object_key);
  return readFile(resolve(assetRoot(), asset.object_key));
}
export function deliveryUrl(id: string) {
  return `${env().APP_URL}/api/media/${id}`;
}
