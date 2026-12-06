import { mkdtemp, readFile, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { expect, it } from "vitest";
import sharp from "sharp";
import { automaticInput } from "../lib/content/automatic";
import { reelScriptTarget } from "../lib/content/reel-options";
import { renderCatAnimation } from "../lib/media/cat-animation";
import {
  ffmpeg,
  fixtureWav,
  joinReelScenes,
  reelSceneFrames,
  renderReelScene,
  type Segment,
} from "../lib/media/video";

it("accepts the Reel range and budgets enough complete narration segments for a three-minute script", () => {
  const options = {
    requestId: "0d728fad-b10a-4735-9d4e-c1d46c5fee6e",
    topic: "An original fictional cat story",
    format: "reel",
    accountId: "fixture-account",
  };
  for (const seconds of [15, 30, 60, 180]) {
    const target = reelScriptTarget(seconds);
    expect(target.maxSegments * 12).toBeGreaterThanOrEqual(target.maxWords);
    expect(
      automaticInput.safeParse({
        ...options,
        reel: { targetSeconds: seconds, visualStyle: "animated_cat" },
      }).success,
    ).toBe(true);
  }
  for (const seconds of [14, 181, 20.5]) {
    expect(
      automaticInput.safeParse({
        ...options,
        reel: { targetSeconds: seconds, visualStyle: "footage" },
      }).success,
    ).toBe(false);
  }
});

it("encodes in-scene character animation and joins reviewed scenes up to 180 seconds", async () => {
  const scratch = await mkdtemp(join(tmpdir(), "ih-test-reel-"));
  try {
    const clip = await renderCatAnimation({
      location: "garden",
      action: "jump",
      prop: "none",
      rain: false,
    });
    const segment: Segment = {
      video: clip,
      duration: 6,
      text: "LOCAL FIXTURE · The cat jumps.",
      audio: fixtureWav(6),
    };
    const scene = await renderReelScene(segment, reelSceneFrames(0, 6), true, {
      width: 360,
      height: 640,
    });
    const path = join(scratch, "animation.mp4");
    await writeFile(path, scene);
    const frames: Buffer[] = [];
    for (const seconds of ["0.45", "2.3"]) {
      const frame = join(scratch, `${seconds}.png`);
      await ffmpeg(["-y", "-ss", seconds, "-i", path, "-frames:v", "1", frame]);
      frames.push(
        await sharp(await readFile(frame))
          .extract({ left: 25, top: 225, width: 310, height: 215 })
          .raw()
          .toBuffer(),
      );
    }
    const difference =
      frames[0].reduce(
        (sum, pixel, i) => sum + Math.abs(pixel - frames[1][i]),
        0,
      ) / frames[0].length;
    expect(difference).toBeGreaterThan(2);
    const result = await joinReelScenes(
      Array.from({ length: 30 }, () => segment),
      async () => scene,
    );
    expect(result.duration).toBeCloseTo(180, 1);
    expect(result.info.streams).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ codec_name: "h264" }),
        expect.objectContaining({ codec_name: "aac", sample_rate: "48000" }),
      ]),
    );
    expect(result.timeline.at(-1)).toMatchObject({ start: 174, end: 180 });
    await expect(
      joinReelScenes([{ ...segment, duration: 180.01 }], async () => scene),
    ).rejects.toThrow(/180 seconds/);
    await expect(
      renderReelScene({ ...segment, duration: 11 }, 330, true),
    ).rejects.toThrow(/shorter than its narration/);
  } finally {
    await rm(scratch, { recursive: true, force: true });
  }
}, 100_000);
