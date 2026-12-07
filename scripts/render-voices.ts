// Voices a prototype script on Kaggle: pnpm render:voices <prototype dir> [--gpu]
// Embeds the job in kaggle/render-voices/render.py, pushes it, waits, and downloads one WAV per line.
// Needs the Kaggle CLI (KAGGLE_CLI, default "kaggle") authenticated as KAGGLE_OWNER.
import { execFile } from "node:child_process";
import { mkdir, readFile, writeFile, readdir, rm } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs, promisify } from "node:util";
const { bibles } = await import("../lib/factory/bible");
import type { Script } from "../lib/factory/writers-room";

const run = promisify(execFile);
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { gpu: { type: "boolean", default: false }, takes: { type: "string", default: "2" } },
});
const dir = resolve(positionals[0] ?? "");
const job = JSON.parse(await readFile(resolve(dir, "script.json"), "utf8")) as {
  channel: "comedy" | "education";
  script: Script;
  passed: boolean;
};
if (!job.passed) throw new Error("This script did not pass the critic; do not spend render time on it.");
const bible = bibles[job.channel];
const lines = job.script.shots.flatMap((shot) =>
  shot.lines.map((line, i) => {
    const character = bible.cast.find((c) => c.id === line.speaker) ?? bible.cast[0];
    return {
      id: `${shot.id}_l${i + 1}`.replace(/[^\w-]/g, ""),
      text: line.text,
      engine: character.voice.engine,
      speaker: character.voice.speaker,
      // The script's per-line emotion steers delivery; the bible keeps the character's voice stable.
      style: character.voice.style.replace(/^speaks in an? .+? tone/, `speaks in a ${line.emotion} tone`),
    };
  }),
);
const owner = process.env.KAGGLE_OWNER ?? "sridharsahu";
const cli = process.env.KAGGLE_CLI ?? "kaggle";
const kernel = `${owner}/reel-factory-render-voices`;
const work = resolve(".local/kaggle/render-voices");
await mkdir(work, { recursive: true });
const template = await readFile(resolve("kaggle/render-voices/render.py"), "utf8");
await writeFile(
  resolve(work, "render.py"),
  template.replace("__JOB__", JSON.stringify({ lines, takes: Number(values.takes) })),
);
await writeFile(
  resolve(work, "kernel-metadata.json"),
  JSON.stringify({
    id: kernel,
    title: "reel-factory-render-voices",
    code_file: "render.py",
    language: "python",
    kernel_type: "script",
    is_private: true,
    enable_gpu: values.gpu,
    enable_internet: true,
    dataset_sources: [],
    competition_sources: [],
    kernel_sources: [`${owner}/reel-factory-model-cache`],
  }),
);
console.log(`[voices] ${lines.length} lines → ${kernel} (${values.gpu ? "GPU" : "CPU"})`);
console.log((await run(cli, ["kernels", "push", "-p", work])).stdout.trim().split("\n").at(-1));
await new Promise((r) => setTimeout(r, 30000));
for (const started = Date.now(); ; ) {
  const status = await run(cli, ["kernels", "status", kernel]).then((r) => r.stdout, () => "");
  if (/KernelWorkerStatus\.(COMPLETE|ERROR|CANCEL)/.test(status)) {
    console.log(`[voices] ${status.trim().split("\n").at(-1)}`);
    break;
  }
  if (Date.now() - started > 90 * 60000) throw new Error("Voice render did not finish within 90 minutes");
  await new Promise((r) => setTimeout(r, 20000));
}
const out = resolve(dir, "voices");
await rm(out, { recursive: true, force: true });
await run(cli, ["kernels", "output", kernel, "-p", out]);
const wavs = (await readdir(out)).filter((f) => f.endsWith(".wav"));
console.log(`[voices] downloaded ${wavs.length} takes to ${out}`);
const missing = lines.filter((l) => !wavs.some((w) => w.startsWith(`${l.id}_t`)));
if (missing.length) throw new Error(`Missing voice lines: ${missing.map((l) => l.id).join(", ")}`);
