import { spawn } from "node:child_process";
import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
export type Segment = {
  text: string;
  audio: Buffer;
  image: Buffer;
  duration: number;
};
export async function command(
  executable: string,
  args: string[],
  cwd?: string,
  timeout = 180000,
) {
  return new Promise<string>((resolve, reject) => {
    const child = spawn(executable, args, {
      cwd,
      stdio: ["ignore", "pipe", "pipe"],
    });
    let output = "",
      errors = "",
      done = false;
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
    }, timeout);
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
        code === 0
          ? undefined
          : new Error(`Media process failed (${code}). ${errors.slice(-500)}`),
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
export async function probe(path: string) {
  return JSON.parse(
    await command(process.env.FFPROBE_PATH ?? "ffprobe", [
      "-v",
      "error",
      "-show_format",
      "-show_streams",
      "-of",
      "json",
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
export function narrationSegments(text: string) {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length < 15 || words.length > 100)
    throw new Error("For the initial Reel preset, use 15–100 narration words");
  const result: string[] = [];
  for (let i = 0; i < words.length; i += 12)
    result.push(words.slice(i, i + 12).join(" "));
  return result;
}
const stamp = (seconds: number) => {
  const cent = Math.round(seconds * 100);
  return `${Math.floor(cent / 360000)}:${String(Math.floor(cent / 6000) % 60).padStart(2, "0")}:${String(Math.floor(cent / 100) % 60).padStart(2, "0")}.${String(cent % 100).padStart(2, "0")}`;
};
export function captionAss(segments: Pick<Segment, "text" | "duration">[]) {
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
      return `Dialogue: 0,${stamp(start)},${stamp(time)},Default,,0,0,0,,${safe}`;
    })
    .join("\n");
  return `[Script Info]\nScriptType: v4.00+\nPlayResX: 1080\nPlayResY: 1920\nWrapStyle: 0\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: Default,${font},42,&H00FFFFFF,&H00FFFFFF,&H00242623,&H80242623,0,0,0,0,100,100,0,0,3,2,0,2,90,150,270,1\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n${events}\n`;
}
export async function composeVideo(
  segments: Segment[],
  dimensions = { width: 1080, height: 1920 },
) {
  const total = segments.reduce((sum, s) => sum + s.duration, 0);
  if (!segments.length || total > 45 || segments.some((s) => s.duration <= 0))
    throw new Error(
      "Reel duration must be positive and no more than 45 seconds",
    );
  const duration = Math.max(15, total),
    dir = await mkdtemp(join(tmpdir(), "ih-render-"));
  try {
    const imageList: string[] = [],
      audioList: string[] = [];
    for (let i = 0; i < segments.length; i++) {
      await writeFile(join(dir, `scene-${i}.jpg`), segments[i].image);
      await writeFile(join(dir, `voice-${i}.wav`), segments[i].audio);
      imageList.push(
        `file 'scene-${i}.jpg'\nduration ${(segments[i].duration + (i === segments.length - 1 ? duration - total : 0)).toFixed(3)}`,
      );
      audioList.push(`file 'voice-${i}.wav'`);
    }
    imageList.push(`file 'scene-${segments.length - 1}.jpg'`);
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
        `fps=30,scale=${dimensions.width}:${dimensions.height},zoompan=z='min(zoom+0.0002,1.02)':d=1:s=${dimensions.width}x${dimensions.height}:fps=30,ass=captions.ass`,
        "-af",
        `apad=whole_dur=${duration},loudnorm=I=-16:TP=-1.5:LRA=11`,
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
    return {
      bytes: await readFile(join(dir, "output.mp4")),
      info,
      captions: captionAss(segments),
      duration: Number(info.format.duration),
    };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
