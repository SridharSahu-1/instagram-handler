import { execFile } from "node:child_process";
import { mkdir, readdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import type { Script } from "./writers-room";

// Assembles a factory Reel from generated parts: one image per shot, one WAV per spoken line,
// optional music bed and SFX. Shot timing follows measured voice durations (never stretched speech).
const run = promisify(execFile);
const FPS = 30;
const W = 1080;
const H = 1920;
const GAP = 0.22; // breath between lines
const ffmpeg = (args: string[]) =>
  run(process.env.FFMPEG_PATH ?? "ffmpeg", ["-hide_banner", "-loglevel", "error", "-nostdin", "-y", ...args], {
    maxBuffer: 1 << 26,
    timeout: 600000,
  });
export async function duration(file: string) {
  const { stdout } = await run(process.env.FFPROBE_PATH ?? "ffprobe", [
    "-v", "error", "-show_entries", "format=duration", "-of", "csv=p=0", file,
  ]);
  const seconds = Number(stdout.trim());
  if (!Number.isFinite(seconds) || seconds <= 0) throw new Error(`Unreadable audio: ${file}`);
  return seconds;
}

// Camera moves as zoompan expressions over a 2× source; `on` is the output frame, `d` the shot length in frames.
function camera(move: Script["shots"][number]["camera"], frames: number) {
  const p = `(on/${Math.max(frames - 1, 1)})`;
  const centre = { x: "iw/2-(iw/zoom/2)", y: "ih/2-(ih/zoom/2)" };
  switch (move) {
    case "push_in":
      return { z: `1+0.16*${p}`, ...centre };
    case "pull_out":
      return { z: `1.16-0.16*${p}`, ...centre };
    case "pan_left":
      return { z: "1.14", x: `(iw-iw/zoom)*(1-${p})`, y: centre.y };
    case "pan_right":
      return { z: "1.14", x: `(iw-iw/zoom)*${p}`, y: centre.y };
    case "zoom_punch":
      return { z: `if(lt(on,8),1+0.3*on/8,1.3+0.03*${p})`, ...centre };
    case "shake":
      return { z: "1.1", x: `${centre.x}+18*sin(on*2.1)`, y: `${centre.y}+14*cos(on*2.7)` };
    default:
      return { z: `1+0.05*${p}`, ...centre };
  }
}

const assTime = (t: number) => {
  const cs = Math.round(t * 100);
  return `${Math.floor(cs / 360000)}:${String(Math.floor(cs / 6000) % 60).padStart(2, "0")}:${String(Math.floor(cs / 100) % 60).padStart(2, "0")}.${String(cs % 100).padStart(2, "0")}`;
};
const assText = (s: string) => s.replace(/[{}\\\r\n]/g, " ").trim();
// Captions pop in word groups (≤3 words) across each line's measured duration.
// Labels (e.g. "Illustration") sit top-right for their shot's span.
function captions(cues: { start: number; end: number; text: string }[], hook: string, labels: { start: number; end: number; text: string }[]) {
  const events: string[] = [
    `Dialogue: 1,${assTime(0)},${assTime(2.6)},Hook,,0,0,0,,{\\fad(0,200)}${assText(hook)}`,
    ...labels.map((l) => `Dialogue: 1,${assTime(l.start)},${assTime(l.end)},Label,,0,0,0,,${assText(l.text)}`),
  ];
  for (const cue of cues) {
    const words = assText(cue.text).split(/\s+/).filter(Boolean);
    const groups: string[] = [];
    for (let i = 0; i < words.length; i += 3) groups.push(words.slice(i, i + 3).join(" "));
    const span = (cue.end - cue.start) / groups.length;
    groups.forEach((g, i) =>
      events.push(
        `Dialogue: 0,${assTime(cue.start + i * span)},${assTime(cue.start + (i + 1) * span)},Caption,,0,0,0,,{\\fscx80\\fscy80\\t(0,90,\\fscx100\\fscy100)}${g}`,
      ),
    );
  }
  return `[Script Info]
ScriptType: v4.00+
PlayResX: ${W}
PlayResY: ${H}
WrapStyle: 0
[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Caption,Noto Sans Black,100,&H00FFFFFF,&H00FFFFFF,&H00101010,&H64000000,0,0,0,0,100,100,0,0,1,8,3,2,70,70,600,1
Style: Hook,Noto Sans Devanagari,76,&H00FFFFFF,&H00FFFFFF,&H40000000,&H40000000,-1,0,0,0,100,100,0,0,3,22,0,8,90,90,230,1
Style: Label,Noto Sans,38,&H00FFFFFF,&H00FFFFFF,&H00000000,&H80000000,-1,0,0,0,100,100,1,0,3,10,0,9,50,50,120,1
[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
${events.join("\n")}
`;
}

export type AssembleInput = {
  dir: string; // contains images/<shotId>.png and voices/<lineId>_t<n>.wav
  script: Script;
  take?: (lineId: string, takes: string[]) => string; // choose a voice take; default first
  music?: string;
  fontsDir: string;
  labels?: Record<string, string>; // shotId → on-screen provenance label
};
export async function assemble({ dir, script, take = (_, t) => t[0], music, fontsDir, labels = {} }: AssembleInput) {
  const work = resolve(dir, "build");
  await mkdir(work, { recursive: true });
  const voiceFiles = await readdir(resolve(dir, "voices"));
  let clock = 0;
  const clips: string[] = [];
  const voices: { file: string; at: number }[] = [];
  const cues: { start: number; end: number; text: string }[] = [];
  const sfx: { name: string; at: number }[] = [];
  const shotLabels: { start: number; end: number; text: string }[] = [];
  for (const shot of script.shots) {
    const start = clock;
    let t = clock + 0.12;
    for (const [i, line] of shot.lines.entries()) {
      const id = `${shot.id}_l${i + 1}`.replace(/[^\w-]/g, "");
      const takes = voiceFiles.filter((f) => f.startsWith(`${id}_t`)).sort();
      if (!takes.length) throw new Error(`Missing voice for ${id}`);
      const file = resolve(dir, "voices", take(id, takes));
      const len = await duration(file);
      voices.push({ file, at: t });
      cues.push({ start: t, end: t + len, text: line.caption });
      t += len + GAP;
    }
    if (shot.sfx) sfx.push({ name: shot.sfx, at: start });
    clock = Math.max(t, start + 1.5);
    if (labels[shot.id]) shotLabels.push({ start, end: clock, text: labels[shot.id] });
    const frames = Math.round((clock - start) * FPS);
    const c = camera(shot.camera, frames);
    const clip = resolve(work, `${shot.id}.mp4`);
    await ffmpeg([
      "-loop", "1", "-framerate", String(FPS), "-i", resolve(dir, "images", `${shot.id}.png`),
      "-vf", `scale=${W * 2}:${H * 2}:force_original_aspect_ratio=increase,crop=${W * 2}:${H * 2},zoompan=z='${c.z}':x='${c.x}':y='${c.y}':d=${frames}:s=${W}x${H}:fps=${FPS},format=yuv420p`,
      "-frames:v", String(frames), "-c:v", "libx264", "-preset", "medium", "-crf", "18", clip,
    ]);
    clips.push(clip);
  }
  const total = clock;
  await writeFile(resolve(work, "clips.txt"), clips.map((c) => `file '${c}'`).join("\n"));
  await ffmpeg(["-f", "concat", "-safe", "0", "-i", resolve(work, "clips.txt"), "-c", "copy", resolve(work, "picture.mp4")]);
  await writeFile(resolve(work, "captions.ass"), captions(cues, script.hookText, shotLabels));

  // Voice lines at their cue times; music (if any) ducks under speech; then two-pass loudness to −14 LUFS / −1 dBTP.
  const inputs = voices.flatMap((v) => ["-i", v.file]);
  const placed = voices.map((v, i) => `[${i}:a]aresample=48000,adelay=${Math.round(v.at * 1000)}:all=1[v${i}]`);
  const mixVoices = `${voices.map((_, i) => `[v${i}]`).join("")}amix=inputs=${voices.length}:normalize=0,apad=whole_dur=${total.toFixed(3)}[voice]`;
  const graph = music
    ? [...placed, mixVoices, `[voice]asplit=2[vk][vm]`, `[${voices.length}:a]aresample=48000,aloop=-1:2e9,atrim=0:${total.toFixed(3)},volume=0.35,afade=t=out:st=${Math.max(total - 1.2, 0).toFixed(3)}:d=1.2[bed]`, `[bed][vk]sidechaincompress=threshold=0.03:ratio=8:attack=20:release=350[ducked]`, `[vm][ducked]amix=inputs=2:normalize=0[a]`]
    : [...placed, mixVoices, `[voice]anull[a]`];
  const mix = resolve(work, "mix.wav");
  await ffmpeg([...inputs, ...(music ? ["-i", music] : []), "-filter_complex", graph.join(";"), "-map", "[a]", "-ar", "48000", "-t", total.toFixed(3), mix]);
  const target = "I=-14:TP=-1:LRA=11";
  const { stderr } = await run(process.env.FFMPEG_PATH ?? "ffmpeg", ["-hide_banner", "-nostdin", "-i", mix, "-af", `loudnorm=${target}:print_format=json`, "-f", "null", "-"], { maxBuffer: 1 << 26 });
  const m = JSON.parse(stderr.slice(stderr.lastIndexOf("{"), stderr.lastIndexOf("}") + 1)) as Record<string, string>;
  await ffmpeg(["-i", mix, "-af", `loudnorm=${target}:measured_I=${m.input_i}:measured_TP=${m.input_tp}:measured_LRA=${m.input_lra}:measured_thresh=${m.input_thresh}:offset=${m.target_offset}:linear=true,aresample=48000`, resolve(work, "audio.wav")]);
  const out = resolve(dir, "reel.mp4");
  await ffmpeg([
    "-i", resolve(work, "picture.mp4"), "-i", resolve(work, "audio.wav"),
    "-vf", `ass=${resolve(work, "captions.ass")}:fontsdir=${fontsDir}`,
    "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-profile:v", "high", "-pix_fmt", "yuv420p", "-r", String(FPS),
    "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest", out,
  ]);
  return { out, seconds: total, sfxCues: sfx };
}
