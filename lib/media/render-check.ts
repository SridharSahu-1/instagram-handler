import { createHash } from "node:crypto";
import sharp from "sharp";
import type { Database } from "../db";
import { initializeMediaRuntime, withRenderDeadline } from "./runtime";
import { composeVideo, fixtureWav } from "./video";
import { assetBytes, getAsset, storeAsset } from "./store";

export class RenderCheckError extends Error {
  constructor(
    public stage: string,
    error: unknown,
  ) {
    const detail =
      error instanceof Error &&
      /^(Media executable|Media process|Object upload|Object download|Render storage)/.test(
        error.message,
      )
        ? error.message
        : "Infrastructure check failed; inspect deployment configuration";
    super(detail);
  }
}

// Explicit owner-only infrastructure check: synthetic media, no model or publishing calls.
export async function checkCloudRender(db: Database) {
  initializeMediaRuntime();
  return withRenderDeadline(270000, async () => {
    let stage = "compose";
    try {
      const image = await sharp(
        Buffer.from(
          '<svg width="1080" height="1920"><rect width="1080" height="1920" fill="#203348"/><text x="90" y="500" font-family="Noto Sans" font-size="66" fill="white">RENDER TEST FIXTURE</text><text x="90" y="620" font-family="Noto Sans" font-size="36" fill="white">Not real account content</text></svg>',
        ),
      )
        .jpeg()
        .toBuffer();
      const rendered = await composeVideo([
        {
          image,
          text: "FIXTURE: rendering and subtitles",
          audio: fixtureWav(1.5),
          duration: 1.5,
        },
        {
          image,
          text: "परीक्षण · synthetic tone only",
          audio: fixtureWav(1.5),
          duration: 1.5,
        },
      ]);
      stage = "storage_write";
      const assetId = await storeAsset(
        db,
        rendered.bytes,
        "video/mp4",
        "render_test_fixture",
        {
          fixture: true,
          privateOriginal: true,
          purpose: "Vercel render infrastructure check",
        },
      );
      stage = "storage_read";
      const readBack = await assetBytes(await getAsset(db, assetId));
      const checksum = (b: Buffer) =>
        createHash("sha256").update(b).digest("hex");
      if (checksum(readBack) !== checksum(rendered.bytes))
        throw new Error("Render storage verification failed");
      const result = {
        verifiedAt: new Date().toISOString(),
        fixture: true,
        assetId,
        storage: "write/read checksum verified",
        duration: rendered.duration,
        streams: rendered.info.streams,
        timeline: rendered.timeline,
      };
      stage = "record_check";
      await db.query(
        "INSERT INTO settings(key,value) VALUES('vercel_render_check',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()",
        [JSON.stringify(result)],
      );
      return result;
    } catch (error) {
      throw new RenderCheckError(stage, error);
    }
  });
}
