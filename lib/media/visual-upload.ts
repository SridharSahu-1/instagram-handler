import sharp from "sharp";
import { z } from "zod";
import type { Database } from "../db";
import { storeAsset } from "./store";
import { maxVisualUpload } from "./visual-policy";
const provenanceSchema = z.object({
  provenance: z.enum(["original", "licensed", "generated"]),
  credit: z.string().trim().min(3).max(180),
  sourceUrl: z.union([z.literal(""), z.url()]),
});
export async function uploadVisual(
  db: Database,
  input: {
    bytes: Buffer;
    mime: string;
    provenance: string;
    credit: string;
    sourceUrl: string;
  },
) {
  if (!input.bytes.length || input.bytes.length > maxVisualUpload)
    throw new Error("Use a visual up to 3 MB");
  const source = provenanceSchema.parse(input);
  if (source.sourceUrl && !source.sourceUrl.startsWith("https://"))
    throw new Error("Use an HTTPS source URL");
  if (source.provenance === "licensed" && !source.sourceUrl)
    throw new Error("Add the licensed media source URL");
  const metadata = { ...source, privateOriginal: true, visualSource: true };
  if (["image/jpeg", "image/png"].includes(input.mime)) {
    const image = sharp(input.bytes, { limitInputPixels: 25000000 });
    const info = await image.metadata();
    if (
      !["jpeg", "png"].includes(info.format ?? "") ||
      !info.width ||
      !info.height ||
      info.width < 540 ||
      info.height < 540
    )
      throw new Error("Use a JPEG or PNG at least 540 pixels on each side");
    const bytes = await image
      .rotate()
      .resize({
        width: 1600,
        height: 1920,
        fit: "inside",
        withoutEnlargement: true,
      })
      .jpeg({ quality: 92 })
      .toBuffer();
    return storeAsset(db, bytes, "image/jpeg", "visual_source", {
      ...metadata,
      width: info.width,
      height: info.height,
    });
  }
  if (
    input.mime === "video/mp4" &&
    input.bytes.subarray(4, 8).toString() === "ftyp"
  )
    return storeAsset(db, input.bytes, "video/mp4", "visual_source", metadata);
  throw new Error("Use JPEG, PNG or MP4 visual sources");
}
