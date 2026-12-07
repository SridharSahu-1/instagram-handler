// Assembles a prototype Reel: pnpm assemble <prototype dir> [--music file]
// Uses the owner's picked voice takes from <dir>/takes.json ({lineId: file}) when present.
import { access, readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
const { assemble } = await import("../lib/factory/assemble");
import type { Script } from "../lib/factory/writers-room";

const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { music: { type: "string" } },
});
const dir = resolve(positionals[0] ?? "");
const job = JSON.parse(await readFile(resolve(dir, "script.json"), "utf8")) as { script: Script; passed: boolean };
if (!job.passed) throw new Error("This script did not pass the critic; do not assemble it.");
const picks = (await readFile(resolve(dir, "takes.json"), "utf8").then(JSON.parse, () => ({}))) as Record<string, string>;
const missing: string[] = [];
for (const shot of job.script.shots)
  await access(resolve(dir, "images", `${shot.id}.png`)).catch(() => missing.push(shot.id));
if (missing.length) throw new Error(`Missing reviewed images for shots: ${missing.join(", ")}`);
// Shots the visual review marked illustrative carry an on-screen label (generated-media provenance).
const review = (await readFile(resolve(dir, "images", "review.json"), "utf8").then(JSON.parse, () => ({}))) as {
  picks?: Record<string, { illustrative?: boolean }>;
};
const labels = Object.fromEntries(
  Object.entries(review.picks ?? {}).flatMap(([id, p]) => (p.illustrative ? [[id, "Illustration"]] : [])),
);
const result = await assemble({
  dir,
  script: job.script,
  take: (id, takes) => (picks[id] && takes.includes(picks[id]) ? picks[id] : takes[0]),
  music: values.music && resolve(values.music),
  fontsDir: resolve("assets/fonts"),
  labels,
});
console.log(`[assemble] ${result.out} (${result.seconds.toFixed(1)} s)`);
