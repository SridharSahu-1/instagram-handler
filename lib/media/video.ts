import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, readdir, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { motionFps, renderMotionFrame, type MotionScene } from "./motion";
import type { SkySubject } from "./storyboard";
import { mediaFonts, renderTimeRemaining } from "./runtime";
import { maxReelSeconds } from "../content/reel-options";
import { Deferred } from "../jobs/deferred";
export type Segment = {
  text: string;
  audio: Buffer;
  image?: Buffer;
  video?: Buffer;
  credit?: string;
  creditUrl?: string;
  spoken?: string;
  visualAssetId?: string;
  visualDescription?: string;
  subject?: SkySubject;
  videoSubject?: SkySubject;
  motion?: MotionScene;
  duration: number;
};
export async function command(
  executable: string,
  args: string[],
  cwd?: string,
  timeout = 180000,
) {
  const remaining = renderTimeRemaining() - 5000;
  if (remaining <= 0)
    throw new Deferred(
      "Render time limit reached; resume cached work",
      new Date(),
    );
  return new Promise<string>((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "",
      errors = "",
      done = false;
    let timedOut = false;
    const timer = setTimeout(
      () => {
        timedOut = true;
        child.kill("SIGKILL");
      },
      Math.min(timeout, remaining),
    );
    child.stdout.on("data", (b) => {
      output = (output + b.toString()).slice(-1024 * 1024);
    });
    child.stderr.on("data", (b) => {
      errors = (errors + b.toString()).slice(-4000);
    });
    const finish = (error?: Error) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      if (error) reject(error);
      else resolve(output);
    };
    child.on("error", () =>
      finish(
        new Error("Media executable unavailable; install FFmpeg and ffprobe"),
      ),
    );
    child.on("close", (code) =>
      finish(
        timedOut && remaining < timeout
          ? new Deferred(
              "Render time limit reached; resume cached work",
              new Date(),
            )
          : code === 0
            ? undefined
            : new Error(
                `Media process failed (${code}). ${errors.slice(-500)}`,
              ),
      ),
    );
  });
}
export const ffmpeg = (args: string[], cwd?: string) =>
  command(
    process.env.FFMPEG_PATH ?? "ffmpeg",
    ["-hide_banner", "-loglevel", "error", "-nostdin", ...args],
    cwd,
  );
export type Probe = {
  format: { duration: string };
  streams: {
    codec_type: string;
    codec_name: string;
    width?: number;
    height?: number;
    r_frame_rate?: string;
    sample_rate?: string;
  }[];
};
export async function probe(
  path: string,
  inputFormat?: "mp4" | "webm" | "ogg",
) {
  return JSON.parse(
    await command(process.env.FFPROBE_PATH ?? "ffprobe", [
      "-v",
      "error",
      "-show_format",
      "-show_streams",
      "-of",
      "json",
      ...(inputFormat
        ? ["-f", inputFormat, "-protocol_whitelist", "file"]
        : []),
      path,
    ]),
  ) as Probe;
}
export function fixtureWav(seconds: number) {
  const samples = Math.floor(seconds * 24000),
    data = Buffer.alloc(44 + samples * 2);
  data.write("RIFF", 0);
  data.writeUInt32LE(36 + samples * 2, 4);
  data.write("WAVEfmt ", 8);
  data.writeUInt32LE(16, 16);
  data.writeUInt16LE(1, 20);
  data.writeUInt16LE(1, 22);
  data.writeUInt32LE(24000, 24);
  data.writeUInt32LE(48000, 28);
  data.writeUInt16LE(2, 32);
  data.writeUInt16LE(16, 34);
  data.write("data", 36);
  data.writeUInt32LE(samples * 2, 40);
  for (let i = 0; i < samples; i++)
    data.writeInt16LE(
      Math.round(Math.sin((2 * Math.PI * 220 * i) / 24000) * 120),
      44 + i * 2,
    );
  return data;
}
export async function audioDuration(bytes: Buffer) {
  const dir = await mkdtemp(join(tmpdir(), "ih-audio-"));
  try {
    const file = join(dir, "audio.wav");
    await writeFile(file, bytes);
    const p = await probe(file);
    const seconds = Number(p.format.duration);
    if (!Number.isFinite(seconds) || seconds <= 0 || seconds > 45)
      throw new Error("Narration segment has invalid duration");
    return seconds;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
export function narrationSegments(text: string, maxWords = 100) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 15 || words.length > maxWords)
    throw new Error(`Use 15–${maxWords} narration words`);
  const result: string[] = [];
  for (let i = 0; i < words.length; i += 12)
    result.push(words.slice(i, i + 12).join(" "));
  return result;
}
const stamp = (seconds: number) => {
  const cent = Math.round(seconds * 100);
  return `${Math.floor(cent / 360000)}:${String(Math.floor(cent / 6000) % 60).padStart(2, "0")}:${String(Math.floor(cent / 100) % 60).padStart(2, "0")}.${String(cent % 100).padStart(2, "0")}`;
};
export function captionAss(
  segments: Pick<Segment, "text" | "duration" | "credit" | "creditUrl">[],
) {
  const font = segments.some((s) => /\p{Script=Devanagari}/u.test(s.text))
    ? "Noto Sans Devanagari"
    : "Arial";
  let time = 0;
  const events = segments
    .map((s) => {
      const start = time;
      time += s.duration;
      const safe = s.text
        .replace(/[{}\\\r\n]/g, " ")
        .replace(/(.{1,40})(?:\s|$)/g, "$1\\N")
        .replace(/\\N$/, " ");
      const credit = s.credit?.replace(/[{}\\\r\n]/g, " ").slice(0, 100);
      const creditUrl = s.creditUrl?.replace(/[{}\\\r\n]/g, " ").slice(0, 145);
      return (
        `Dialogue: 0,${stamp(start)},${stamp(time)},Default,,0,0,0,,${safe}` +
        (credit
          ? `\nDialogue: 0,${stamp(start)},${stamp(time)},Default,,0,0,0,,{\\an1\\pos(86,1760)\\fs20\\b0\\bord0}${credit}`
          : "") +
        (creditUrl
          ? `\nDialogue: 0,${stamp(start)},${stamp(time)},Default,,0,0,0,,{\\an1\\pos(86,1795)\\fs19\\b0\\bord1}${creditUrl}`
          : "")
      );
    })
    .join("\n");
  return `[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 0\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,${font},54,&H00FFFFFF,&H00FFFFFF,&H00242623,&H80242623,-1,0,0,0,100,100,0,0,3,2,0,2,90,150,270,1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${events}\n`;
}
function validateSegments(segments: Segment[]) {
  const total = segments.reduce((sum, s) => sum + s.duration, 0);
  if (
    !segments.length ||
    !Number.isFinite(total) ||
    total > maxReelSeconds ||
    segments.some(
      (s) =>
        !Number.isFinite(s.duration) ||
        s.duration <= 0 ||
        (!s.image && !s.motion && !s.video),
    )
  )
    throw new Error(
      `Reel duration must be positive and no more than ${maxReelSeconds} seconds`,
    );
  for (const segment of segments) {
    if (
      segment.subject &&
      segment.video &&
      segment.videoSubject !== segment.subject
    )
      throw new Error(
        "Video clip does not match the narrated visual subject; review this shot",
      );
    if (
      segment.subject &&
      segment.motion &&
      segment.motion.subject !== segment.subject
    )
      throw new Error(
        "Motion scene does not match the narrated visual subject; review this shot",
      );
  }
  return total;
}
export async function composeVideo(
  segments: Segment[],
  dimensions = { width: 1080, height: 1920 },
) {
  const total = validateSegments(segments);
  // Preserve the voice's natural pace and end with the measured narration.
  const duration = total,
    dir = await mkdtemp(join(tmpdir(), "ih-render-"));
  try {
    const imageList: string[] = [],
      audioList: string[] = [];
    for (let i = 0; i < segments.length; i++) {
      await writeFile(join(dir, `voice-${i}.wav`), segments[i].audio);
      const sceneDuration = segments[i].duration;
      const scene = segments[i];
      if (scene.video) {
        if (scene.video.length > 100 * 1024 * 1024)
          throw new Error("Source video exceeds the size limit");
        const path = join(dir, `source-${i}.mp4`);
        await writeFile(path, scene.video);
        const info = await probe(path);
        const sourceDuration = Number(info.format.duration);
        if (
          !Number.isFinite(sourceDuration) ||
          sourceDuration <= 0 ||
          !info.streams.some((s) => s.codec_type === "video")
        )
          throw new Error("Source video is invalid");
        // Hold a short tail rather than looping a camera move back to its start.
        await ffmpeg([
          "-y",
          "-i",
          path,
          "-an",
          "-vf",
          `scale=720:1280:force_original_aspect_ratio=increase,crop=720:1280,setsar=1,fps=${motionFps},tpad=stop_mode=clone:stop_duration=${sceneDuration}`,
          "-t",
          String(sceneDuration),
          "-q:v",
          "3",
          join(dir, `clip-${i}-%06d.jpg`),
        ]);
        const files = (await readdir(dir))
          .filter(
            (name) => name.startsWith(`clip-${i}-`) && name.endsWith(".jpg"),
          )
          .sort();
        if (!files.length) throw new Error("Source video produced no frames");
        for (let frame = 0; frame < files.length; frame++) {
          const remaining = sceneDuration - frame / motionFps;
          if (remaining > 0)
            imageList.push(
              `file '${files[frame]}'\nduration ${Math.min(1 / motionFps, remaining).toFixed(8)}`,
            );
        }
      } else if (scene.motion) {
        const frames = Math.ceil(sceneDuration * motionFps);
        for (let frame = 0; frame < frames; frame++) {
          const name = `scene-${i}-${frame}.jpg`;
          await writeFile(
            join(dir, name),
            await renderMotionFrame(
              scene.motion,
              frame / motionFps,
              sceneDuration,
            ),
          );
          imageList.push(
            `file '${name}'\nduration ${Math.min(1 / motionFps, sceneDuration - frame / motionFps).toFixed(8)}`,
          );
        }
      } else {
        await writeFile(join(dir, `scene-${i}.jpg`), scene.image!);
        imageList.push(
          `file 'scene-${i}.jpg'\nduration ${sceneDuration.toFixed(8)}`,
        );
      }
      audioList.push(`file 'voice-${i}.wav'`);
    }
    // Repeat the final frame so the concat demuxer honors its duration.
    imageList.push(imageList.at(-1)!.split("\n")[0]);
    await writeFile(join(dir, "images.txt"), imageList.join("\n"));
    await writeFile(join(dir, "audio.txt"), audioList.join("\n"));
    await writeFile(join(dir, "captions.ass"), captionAss(segments));
    await ffmpeg(
      [
        "-y",
        "-f",
        "concat",
        "-safe",
        "1",
        "-i",
        "audio.txt",
        "-ac",
        "1",
        "-ar",
        "24000",
        "narration.wav",
      ],
      dir,
    );
    await ffmpeg(
      [
        "-y",
        "-f",
        "concat",
        "-safe",
        "1",
        "-i",
        "images.txt",
        "-i",
        "narration.wav",
        "-vf",
        `fps=30,scale=${dimensions.width}:${dimensions.height},ass=captions.ass${process.env.VERCEL === "1" ? `:fontsdir=${mediaFonts()}` : ""}`,
        "-af",
        // -t below bounds padding to the measured narration duration. Plain
        // apad also works with the pinned Linux FFmpeg used by Vercel.
        "apad,loudnorm=I=-16:TP=-1.5:LRA=11",
        "-t",
        String(duration),
        "-c:v",
        "libx264",
        "-preset",
        "ultrafast",
        "-crf",
        "24",
        "-pix_fmt",
        "yuv420p",
        "-threads",
        "2",
        "-c:a",
        "aac",
        "-ar",
        "48000",
        "-b:a",
        "128k",
        "-movflags",
        "+faststart",
        "output.mp4",
      ],
      dir,
    );
    const info = await probe(join(dir, "output.mp4"));
    if (
      info.streams.find((s) => s.codec_type === "video")?.codec_name !==
        "h264" ||
      !info.streams.some(
        (s) => s.codec_type === "audio" && s.codec_name === "aac",
      )
    )
      throw new Error("Video encoding validation failed");
    let cursor = 0;
    const timeline = segments.map((segment) => {
      const start = cursor;
      cursor += segment.duration;
      return {
        start,
        end: cursor,
        caption: segment.text,
        spoken: segment.spoken ?? null,
        visualAssetId: segment.visualAssetId ?? null,
        visualDescription: segment.visualDescription ?? null,
        subject: segment.subject ?? segment.motion?.subject ?? null,
      };
    });
    return {
      bytes: await readFile(join(dir, "output.mp4")),
      info,
      captions: captionAss(segments),
      duration: Number(info.format.duration),
      timeline,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export const stagedReelRenderer = "scene-encode-v1";
const stagedFps = 30;

export function reelSceneFrames(start: number, end: number) {
  return Math.round(end * stagedFps) - Math.round(start * stagedFps);
}

// Encode one silent scene at a time so a resumed job can reuse completed shots.
export async function renderReelScene(
  segment: Segment,
  frames: number,
  strictMotion: boolean,
  dimensions = { width: 1080, height: 1920 },
) {
  validateSegments([segment]);
  if (!Number.isInteger(frames) || frames < 1)
    throw new Error("A Reel scene needs at least one video frame");
  const dir = await mkdtemp(join(tmpdir(), "ih-scene-"));
  try {
    await writeFile(join(dir, "captions.ass"), captionAss([segment]));
    const duration = frames / stagedFps;
    const scale = `scale=${dimensions.width}:${dimensions.height}:force_original_aspect_ratio=increase:out_range=tv:out_color_matrix=bt709,crop=${dimensions.width}:${dimensions.height},setsar=1`;
    let input: string[];
    let sourceFilter: string;
    if (segment.video) {
      await writeFile(join(dir, "shot.mp4"), segment.video);
      const info = await probe(join(dir, "shot.mp4"));
      if (!info.streams.some((stream) => stream.codec_type === "video"))
        throw new Error("The reviewed clip has no video track");
      const savedLength = Number(info.format.duration);
      if (
        strictMotion &&
        (!Number.isFinite(savedLength) || savedLength + 0.09 < duration)
      )
        throw new Error(
          "The reviewed moving clip is shorter than its narration. Choose a longer clip.",
        );
      input = ["-i", "shot.mp4"];
      sourceFilter = `${scale},fps=${stagedFps},tpad=stop_mode=clone:stop_duration=${strictMotion ? 0.1 : duration}`;
    } else if (segment.motion) {
      const count = Math.ceil(duration * motionFps) + 1;
      for (let frame = 0; frame < count; frame++) {
        const filename = `frame-${String(frame).padStart(5, "0")}.jpg`;
        const seconds = Math.min(
          frame / motionFps,
          Math.max(0, segment.duration - 1 / motionFps),
        );
        await writeFile(
          join(dir, filename),
          await renderMotionFrame(segment.motion, seconds, segment.duration),
        );
      }
      input = ["-framerate", String(motionFps), "-i", "frame-%05d.jpg"];
      sourceFilter = `${scale},fps=${stagedFps}`;
    } else {
      await writeFile(join(dir, "shot.jpg"), segment.image!);
      input = ["-loop", "1", "-framerate", String(stagedFps), "-i", "shot.jpg"];
      sourceFilter = scale;
    }
    const fonts = process.env.VERCEL === "1" ? `:fontsdir=${mediaFonts()}` : "";
    await ffmpeg(
      [
        "-y",
        ...input,
        "-frames:v",
        String(frames),
        "-an",
        "-vf",
        `${sourceFilter},ass=captions.ass${fonts}`,
        "-c:v",
        "libx264",
        "-preset",
        "veryfast",
        "-crf",
        "24",
        "-maxrate",
        "3300k",
        "-bufsize",
        "4000k",
        "-threads",
        "2",
        "-pix_fmt",
        "yuv420p",
        "scene.mp4",
      ],
      dir,
    );
    return await readFile(join(dir, "scene.mp4"));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

export async function joinReelScenes(
  segments: Segment[],
  clipAt: (index: number) => Promise<Buffer>,
) {
  const duration = validateSegments(segments);
  const dir = await mkdtemp(join(tmpdir(), "ih-finish-reel-"));
  try {
    const videoFiles: string[] = [],
      voiceFiles: string[] = [];
    let cursor = 0;
    const timeline = [];
    for (const [index, segment] of segments.entries()) {
      const end = cursor + segment.duration;
      const movie = `scene-${index}.mp4`,
        voice = `voice-${index}.wav`;
      await writeFile(join(dir, movie), await clipAt(index));
      await writeFile(join(dir, voice), segment.audio);
      videoFiles.push(
        `file '${movie}'\nduration ${(reelSceneFrames(cursor, end) / stagedFps).toFixed(8)}`,
      );
      voiceFiles.push(`file '${voice}'`);
      timeline.push({
        start: cursor,
        end,
        caption: segment.text,
        spoken: segment.spoken ?? null,
        visualAssetId: segment.visualAssetId ?? null,
        visualDescription: segment.visualDescription ?? null,
        subject: segment.subject ?? segment.motion?.subject ?? null,
      });
      cursor = end;
    }
    await writeFile(join(dir, "video.txt"), videoFiles.join("\n"));
    await writeFile(join(dir, "voice.txt"), voiceFiles.join("\n"));
    await ffmpeg(
      [
        "-y",
        "-f",
        "concat",
        "-safe",
        "1",
        "-i",
        "video.txt",
        "-f",
        "concat",
        "-safe",
        "1",
        "-i",
        "voice.txt",
        "-map",
        "0:v:0",
        "-map",
        "1:a:0",
        "-c:v",
        "copy",
        "-af",
        "loudnorm=I=-16:TP=-1.5:LRA=11",
        "-c:a",
        "aac",
        "-ar",
        "48000",
        "-b:a",
        "128k",
        "-t",
        String(duration),
        "-movflags",
        "+faststart",
        "output.mp4",
      ],
      dir,
    );
    const output = join(dir, "output.mp4");
    const info = await probe(output);
    return {
      bytes: await readFile(output),
      info,
      captions: captionAss(segments),
      duration: Number(info.format.duration),
      timeline,
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
