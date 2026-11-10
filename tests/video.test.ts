import { describe, it, expect } from "vitest";
import { writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { renderSlide } from "../lib/media/images";
import {
  fixtureWav,
  audioDuration,
  narrationSegments,
  captionAss,
  composeVideo,
} from "../lib/media/video";
const brand = {
  niche: "Practical tools",
  audience: "Developers",
  language: "English",
  timezone: "UTC",
  pillars: ["Examples"],
  tone: "Clear",
  color: "#e7814f",
  narrator: "neutral",
  facePreference: "faceless" as const,
};
describe("Reel rendering", () => {
  it("rejects oversized scripts and makes bounded narration segments", () => {
    expect(() => narrationSegments("too short")).toThrow();
    expect(() => narrationSegments("word ".repeat(101))).toThrow();
    const parts = narrationSegments(
      "One useful demonstration can show your audience how a small change makes a real difference in their work.",
    );
    expect(parts.length).toBe(2);
    expect(parts.every((p) => p.split(" ").length <= 12)).toBe(true);
  });
  it("uses measured segment boundaries and escapes subtitle control characters", () => {
    const ass = captionAss([
      { text: "Hello {\\pos(1,1)} world", duration: 2.5 },
      { text: "A second scene", duration: 3 },
    ]);
    expect(ass).toContain("0:00:02.50,0:00:05.50");
    expect(ass).not.toContain("{\\pos");
    expect(ass).toContain("PlayResX: 1080");
  });
  it("probes actual audio and renders a playable H264/AAC video with captions", async () => {
    const audio = fixtureWav(3);
    expect(await audioDuration(audio)).toBeCloseTo(3, 1);
    const image = await renderSlide({
      brand,
      slide: {
        title: "Show the useful part first.",
        body: "An original example gives your audience something concrete to understand.",
      },
      index: 0,
      total: 1,
      portrait: true,
      fixture: true,
    });
    const rendered = await composeVideo(
      [
        {
          text: "Local preview: fixture tone, not synthesized speech.",
          audio,
          image,
          duration: 3,
        },
      ],
      { width: 360, height: 640 },
    );
    const stream = rendered.info.streams.find((s) => s.codec_type === "video");
    expect(stream).toMatchObject({
      codec_name: "h264",
      width: 360,
      height: 640,
    });
    expect(rendered.duration).toBeGreaterThanOrEqual(15);
    expect(rendered.bytes.length).toBeGreaterThan(10000);
    const dir = resolve(process.cwd(), ".local/samples");
    await mkdir(dir, { recursive: true });
    await writeFile(resolve(dir, "reel-preview.mp4"), rendered.bytes);
  }, 180000);
});
