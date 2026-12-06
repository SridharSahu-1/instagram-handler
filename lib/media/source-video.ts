import { mkdtemp, writeFile, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ffmpeg, probe } from "./video";
export async function inspectSourceVideo(bytes: Buffer) {
  const dir = await mkdtemp(join(tmpdir(), "ih-source-"));
  try {
    const path = join(dir, "input.mp4");
    await writeFile(path, bytes);
    const info = await probe(path),
      duration = Number(info.format.duration),
      video = info.streams.find((s) => s.codec_type === "video");
    if (
      !Number.isFinite(duration) ||
      duration <= 0 ||
      duration > 60 ||
      !video?.width ||
      !video.height ||
      video.width > 4096 ||
      video.height > 4096
    )
      throw new Error(
        "Use a valid source clip of at most 60 seconds and 4096 pixels per side",
      );
    const poster = join(dir, "poster.jpg");
    await ffmpeg([
      "-y",
      "-i",
      path,
      "-frames:v",
      "1",
      "-vf",
      "scale=1080:1920:force_original_aspect_ratio=increase,crop=1080:1920",
      poster,
    ]);
    return { duration, poster: await readFile(poster) };
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
