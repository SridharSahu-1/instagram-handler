import { describe, it, expect } from "vitest";
import { writeFile, mkdir } from "node:fs/promises";
import { resolve } from "node:path";
import { renderSlide } from "../lib/media/images";
import sharp from "sharp";
import {
  motionSvg,
  renderMotionFrame,
  type MotionScene,
} from "../lib/media/motion";
import {
  fixtureWav,
  audioDuration,
  narrationSegments,
  captionAss,
  composeVideo,
  ffmpeg,
} from "../lib/media/video";
import { skySubjectForSpeech } from "../lib/media/storyboard";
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
  it("grounds sky visuals in the actual spoken line and rejects mismatched media", async () => {
    expect(
      skySubjectForSpeech(
        "सूरज की रोशनी में कई रंग होते हैं।",
        "Sunlight contains many colours.",
      ),
    ).toBe("sunlight");
    expect(
      skySubjectForSpeech(
        "हवा नीली रोशनी को अधिक बिखेरती है।",
        "Air scatters blue light more.",
      ),
    ).toBe("scattering");
    expect(
      skySubjectForSpeech(
        "इसलिए दिन में आसमान नीला दिखता है।",
        "That is why the daytime sky looks blue.",
      ),
    ).toBe("sky");
    expect(
      skySubjectForSpeech("An unrelated example", "Another point"),
    ).toBeUndefined();
    expect(
      skySubjectForSpeech("Earth is a planet", "Earth is a planet"),
    ).toBeUndefined();
    expect(() =>
      skySubjectForSpeech(
        "सूरज की रोशनी में कई रंग होते हैं।",
        "The sky looks blue.",
      ),
    ).toThrow(/different visual subjects/);
    const photo = await sharp({
      create: { width: 10, height: 10, channels: 3, background: "#888888" },
    })
      .jpeg()
      .toBuffer();
    expect(() =>
      motionSvg(
        {
          ...motion,
          subject: "sunlight",
          plate: {
            image: photo,
            mime: "image/jpeg",
            framing: "earth",
            origin: "photograph",
            credit: "Earth source",
            subject: "sunlight",
          },
        },
        1,
        4,
      ),
    ).toThrow(/does not match/);
    await expect(
      composeVideo([
        {
          text: "Sunlight contains many colours.",
          audio: fixtureWav(1),
          duration: 1,
          video: Buffer.from("fixture"),
          subject: "sunlight",
          videoSubject: "sky",
        },
      ]),
    ).rejects.toThrow(/does not match/);
  });
  const motion: MotionScene = {
    title: "Blue light scatters through the air",
    label: "The Why Club",
    accent: "#e7814f",
    index: 1,
    total: 3,
    kind: "scattering",
    fixture: true,
  };
  it("escapes creative text and moves the diagram within a scene", async () => {
    const svg = motionSvg(
      {
        ...motion,
        title: '<script>alert("x")</script>',
        accent: '"/><script>',
      },
      1,
      4,
    );
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).toContain("NOT TO SCALE");
    const pixels = async (time: number) =>
      sharp(await renderMotionFrame(motion, time, 4))
        .extract({ left: 180, top: 270, width: 320, height: 350 })
        .raw()
        .toBuffer();
    const first = await pixels(0.75),
      second = await pixels(1.75);
    const difference =
      first.reduce(
        (sum, value, index) => sum + Math.abs(value - second[index]),
        0,
      ) / first.length;
    expect(difference).toBeGreaterThan(1);
  });
  it("rejects oversized scripts and makes bounded narration segments", () => {
    expect(() => narrationSegments("too short")).toThrow();
    expect(() => narrationSegments("word ".repeat(101))).toThrow();
    const parts = narrationSegments(
      "One useful demonstration can show your audience how a small change makes a real difference in their work.",
    );
    expect(parts.length).toBe(2);
    expect(parts.every((p) => p.split(" ").length <= 12)).toBe(true);
  });
  it("rejects non-image plates and escapes image credits", async () => {
    expect(() =>
      motionSvg(
        {
          ...motion,
          plate: {
            image: Buffer.from("<svg><script/></svg>"),
            mime: "image/jpeg",
            framing: "landscape",
            origin: "generated",
            credit: "test",
          },
        },
        1,
        4,
      ),
    ).toThrow(/signature/);
    const image = await sharp({
      create: { width: 10, height: 10, channels: 3, background: "#888888" },
    })
      .jpeg()
      .toBuffer();
    const svg = motionSvg(
      {
        ...motion,
        plate: {
          image,
          mime: "image/jpeg",
          framing: "landscape",
          origin: "generated",
          credit: "<script>test</script>",
        },
      },
      1,
      4,
    );
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("AI-generated plate");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).toContain("data:image/jpeg;base64,");
  });
  it("uses measured segment boundaries and escapes subtitle control characters", () => {
    const ass = captionAss([
      { text: "Hello {\\pos(1,1)} world", duration: 2.5 },
      { text: "A second scene", duration: 3 },
    ]);
    expect(ass).toContain("0:00:02.50,0:00:05.50");
    expect(ass).not.toContain("{\\pos");
    expect(ass).toContain("PlayResX: 1080");
    const credited = captionAss([
      { text: "Preview", duration: 3, credit: "LTX {\\pos(1,1)} test" },
    ]);
    expect(credited).toContain("LTX");
    expect(credited).not.toContain("LTX {\\pos");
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
        {
          text: "Moving illustrative diagram; fixture audio only.",
          audio,
          motion,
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
    expect(rendered.duration).toBeCloseTo(6, 1);
    expect(
      rendered.info.streams.find((s) => s.codec_type === "audio")?.sample_rate,
    ).toBe("48000");
    expect(rendered.timeline.map((s) => [s.start, s.end])).toEqual([
      [0, 3],
      [3, 6],
    ]);
    expect(rendered.captions).toContain("0:00:03.00,0:00:06.00");
    expect(rendered.bytes.length).toBeGreaterThan(10000);
    const dir = resolve(process.cwd(), ".local/samples");
    await mkdir(dir, { recursive: true });
    await writeFile(resolve(dir, "reel-preview.mp4"), rendered.bytes);
    // Decode the actual MP4, not just source SVGs: motion must survive encoding.
    const frames: Buffer[] = [];
    for (const time of [4, 5]) {
      const path = resolve(dir, `motion-${time}.png`);
      await ffmpeg([
        "-y",
        "-ss",
        String(time),
        "-i",
        resolve(dir, "reel-preview.mp4"),
        "-frames:v",
        "1",
        path,
      ]);
      frames.push(
        await sharp(path)
          .extract({ left: 120, top: 180, width: 200, height: 240 })
          .raw()
          .toBuffer(),
      );
    }
    const difference =
      frames[0].reduce(
        (sum, value, index) => sum + Math.abs(value - frames[1][index]),
        0,
      ) / frames[0].length;
    expect(difference).toBeGreaterThan(1);
    const imported = await composeVideo(
      [
        {
          audio: fixtureWav(6),
          video: rendered.bytes,
          duration: 6,
          text: "Imported clip with its original audio replaced.",
          credit: "Fixture video; no live footage",
        },
      ],
      { width: 360, height: 640 },
    );
    expect(
      imported.info.streams.find((s) => s.codec_type === "video"),
    ).toMatchObject({ codec_name: "h264", width: 360, height: 640 });
    expect(
      imported.info.streams.some(
        (s) => s.codec_type === "audio" && s.codec_name === "aac",
      ),
    ).toBe(true);
    expect(imported.duration).toBeCloseTo(6, 1);
    expect(imported.captions).toContain("Fixture video");
    const importedPath = resolve(dir, "imported-reel-preview.mp4");
    await writeFile(importedPath, imported.bytes);
    const decoded: Buffer[] = [];
    for (const time of [4, 5]) {
      const path = resolve(dir, `imported-${time}.png`);
      await ffmpeg([
        "-y",
        "-ss",
        String(time),
        "-i",
        importedPath,
        "-frames:v",
        "1",
        path,
      ]);
      decoded.push(
        await sharp(path)
          .extract({ left: 120, top: 180, width: 200, height: 240 })
          .raw()
          .toBuffer(),
      );
    }
    const importedDifference =
      decoded[0].reduce((sum, v, i) => sum + Math.abs(v - decoded[1][i]), 0) /
      decoded[0].length;
    expect(importedDifference).toBeGreaterThan(1);
  }, 180000);
});
