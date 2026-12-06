import { AsyncLocalStorage } from "node:async_hooks";
import { resolve } from "node:path";
import { Deferred } from "../jobs/deferred";

const deadline = new AsyncLocalStorage<number>();
export const withRenderDeadline = <T>(
  milliseconds: number,
  work: () => Promise<T>,
) => deadline.run(Date.now() + milliseconds, work);
export const renderTimeRemaining = () =>
  (deadline.getStore() ?? Infinity) - Date.now();
export function renderCheckpoint(requiredMilliseconds: number) {
  if (renderTimeRemaining() < requiredMilliseconds)
    throw new Deferred(
      "Render checkpoint saved; continue in another request",
      new Date(),
    );
}
export const mediaFonts = () => resolve(process.cwd(), "assets/fonts");
export function initializeMediaRuntime() {
  if (process.env.VERCEL !== "1") return;
  process.env.FFMPEG_PATH ??= resolve(
    process.cwd(),
    "node_modules/@ffmpeg-installer/linux-x64/ffmpeg",
  );
  process.env.FFPROBE_PATH ??= resolve(
    process.cwd(),
    "node_modules/@ffprobe-installer/linux-x64/ffprobe",
  );
  process.env.FONTCONFIG_FILE ??= resolve(mediaFonts(), "fonts.conf");
}
