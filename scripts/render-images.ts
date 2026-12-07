// Generates candidate images per shot: pnpm render:images <prototype dir> [--seeds 1,2] [--shot shot_3]
// Uses FLUX.2 klein 4B (Apache-2.0) on Cloudflare Workers AI's free daily allowance.
// Candidates land in <dir>/images/candidates; a reviewed pick is copied to images/<shotId>.png.
// Needs CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in .env.local.
import nextEnv from "@next/env";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
import { bibles } from "../lib/factory/bible";
import type { Script } from "../lib/factory/writers-room";
nextEnv.loadEnvConfig(process.cwd());

export const IMAGE_MODEL = "@cf/black-forest-labs/flux-2-klein-4b";
const { positionals, values } = parseArgs({
  allowPositionals: true,
  options: { seeds: { type: "string", default: "1,2" }, shot: { type: "string" } },
});
const dir = resolve(positionals[0] ?? "");
const job = JSON.parse(await readFile(resolve(dir, "script.json"), "utf8")) as {
  channel: "comedy" | "education";
  script: Script;
  passed: boolean;
};
if (!job.passed) throw new Error("This script did not pass the critic; do not spend render quota on it.");
const { CLOUDFLARE_ACCOUNT_ID: account, CLOUDFLARE_API_TOKEN: token } = process.env;
if (!account || !token) throw new Error("Set CLOUDFLARE_ACCOUNT_ID and CLOUDFLARE_API_TOKEN in .env.local");
const bible = bibles[job.channel];
const out = resolve(dir, "images", "candidates");
await mkdir(out, { recursive: true });

const prompts: Record<string, { prompt: string; model: string; seeds: number[] }> = {};
for (const shot of job.script.shots) {
  if (values.shot && shot.id !== values.shot) continue;
  // Image models write gibberish on signs and posters, so the prompt keeps every surface free of text.
  const prompt = `Vertical 9:16 frame. ${shot.visual}. Style: ${bible.visualStyle}. No text, letters, signage, posters, logos or watermarks anywhere.`;
  const seeds = values.seeds.split(",").map(Number);
  prompts[shot.id] = { prompt, model: IMAGE_MODEL, seeds };
  for (const seed of seeds) {
    const form = new FormData();
    form.set("prompt", prompt);
    form.set("width", "768");
    form.set("height", "1344");
    form.set("seed", String(seed));
    const response = await fetch(`https://api.cloudflare.com/client/v4/accounts/${account}/ai/run/${IMAGE_MODEL}`, {
      method: "POST",
      headers: { Authorization: `Bearer ${token}` },
      body: form,
      signal: AbortSignal.timeout(120000),
    });
    const body = (await response.json()) as { success?: boolean; result?: { image?: string }; errors?: { message: string }[] };
    if (!response.ok || !body.result?.image)
      throw new Error(`Workers AI ${response.status}: ${body.errors?.map((e) => e.message).join("; ") ?? "no image"}`);
    await writeFile(resolve(out, `${shot.id}_s${seed}.jpg`), Buffer.from(body.result.image, "base64"));
    console.log(`[images] ${shot.id} seed ${seed}`);
  }
}
// Provenance: exact prompt and model per shot, kept beside the candidates.
const file = resolve(out, "prompts.json");
const previous = await readFile(file, "utf8").then(JSON.parse, () => ({}));
await writeFile(file, JSON.stringify({ ...previous, ...prompts }, null, 2));
