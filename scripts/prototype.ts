// Phase 0.5 quality prototype: trend/topic → premises → best-of-two script with critic rewrites.
// Usage: pnpm prototype --channel comedy|education [--topic "<trend or question>"] [--premise N]
// Uses an isolated local PGlite database (.local/prototype-db) so free-model responses are cached
// for reruns and nothing touches the production database.
import nextEnv from "@next/env";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { parseArgs } from "node:util";
nextEnv.loadEnvConfig(process.cwd());
// Creative writing quality depends on the model; weaker free routes write broken Hindi.
process.env.FREE_TEXT_MODELS =
  process.env.FACTORY_TEXT_MODELS ?? "gemini-flash,gemini-flash-lite,groq-gpt-oss";
const { connect, migrate } = await import("../lib/db");
const { bibles } = await import("../lib/factory/bible");
const { ideate, writersRoom, passes } = await import("../lib/factory/writers-room");
const { parseNews } = await import("../lib/research/public-trends");
const { researchQuestion } = await import("../lib/factory/research");
const { FreeProviderWait } = await import("../lib/content/free-provider-wait");

const { values } = parseArgs({
  options: {
    channel: { type: "string" },
    topic: { type: "string" },
    premise: { type: "string", default: "0" },
  },
});
const channel = values.channel;
if (channel !== "comedy" && channel !== "education")
  throw new Error("Use --channel comedy or --channel education");
const bible = bibles[channel];
const log = (s: string) => console.log(`[prototype] ${s}`);

// Free providers rate-limit and spike; wait as told instead of failing (bounded to 20 minutes).
async function patiently<T>(step: () => Promise<T>): Promise<T> {
  const deadline = Date.now() + 20 * 60000;
  for (;;) {
    try {
      return await step();
    } catch (error) {
      if (!(error instanceof FreeProviderWait) || Date.now() > deadline) throw error;
      const ms = Math.min(Math.max((error.retryAt?.getTime() ?? 0) - Date.now(), 5000), 120000);
      log(`free providers busy; retrying in ${Math.round(ms / 1000)}s`);
      await new Promise((r) => setTimeout(r, ms));
    }
  }
}

// Public discovery feeds only; this is inspiration, not Instagram performance data.
async function headlines(query: string) {
  const url = new URL("https://news.google.com/rss/search");
  url.search = new URLSearchParams({ q: `${query} when:7d`, hl: "en-IN", gl: "IN", ceid: "IN:en" }).toString();
  const response = await fetch(url, { signal: AbortSignal.timeout(15000) });
  if (!response.ok) throw new Error(`Trend feed returned ${response.status}`);
  return (await parseNews(await response.text())).slice(0, 12);
}
// What India is searching right now (Google Trends daily RSS): search terms plus the linked news headline.
async function searchTrends() {
  const response = await fetch("https://trends.google.com/trending/rss?geo=IN", { signal: AbortSignal.timeout(15000) });
  if (!response.ok) return [];
  const xml = await response.text();
  return [...xml.matchAll(/<item>([\s\S]*?)<\/item>/g)].slice(0, 20).map(([, item]) => {
    const tag = (name: string) => item.match(new RegExp(`<${name}>([^<]*)</${name}>`))?.[1]?.trim() ?? "";
    return { title: `Trending search in India: ${tag("title")}`, url: tag("ht:news_item_url") || undefined, summary: tag("ht:news_item_title") };
  });
}

const db = await connect(`pglite:${resolve(".local/prototype-db")}`);
await migrate(db);
try {
  const topic =
    values.topic ??
    (channel === "comedy" ? "viral meme India family school exams" : "why science everyday India");
  const inspiration =
    channel === "education"
      ? await patiently(() => researchQuestion(db, topic))
      : [
          ...(await headlines(topic)).map((s) => ({ title: s.title, url: s.url, summary: s.excerpt.slice(0, 1500) })),
          ...(await searchTrends()),
        ];
  log(`${inspiration.length} ${channel === "education" ? "research sources" : "trend items"} for "${topic}"`);
  const premises = await patiently(() => ideate(db, bible, topic, inspiration));
  premises.forEach((p, i) => log(`premise ${i}: ${p.premise} [${p.format}]`));
  const premise = premises[Number(values.premise)] ?? premises[0];
  const best = await patiently(() => writersRoom(db, bible, premise, inspiration, log));
  const slug = `${channel}-${new Date().toISOString().slice(0, 16).replace(/\D/g, "")}`;
  const dir = resolve(".local/prototype", slug);
  await mkdir(dir, { recursive: true });
  await writeFile(
    resolve(dir, "script.json"),
    JSON.stringify({ channel, series: bible.series, topic, premise, sources: inspiration, ...best, passed: passes(best.critique) }, null, 2),
  );
  log(`${passes(best.critique) ? "PASSED" : "NOT PASSED (do not render)"} ${JSON.stringify(best.critique.scores)}`);
  log(`saved ${dir}/script.json`);
} finally {
  await db.close();
}
