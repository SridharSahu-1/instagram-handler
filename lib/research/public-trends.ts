import { parseStringPromise } from "xml2js";
import { sourceSchema, type Source } from "../content/concepts";
import type { Brand } from "../content/brand";

const STOP = new Set(
  "a an and are as at be by for from how in is it of on or the this to with your you practical useful original example examples tools latest news".split(
    " ",
  ),
);
export function topicWords(text: string) {
  return [...new Set(text.toLowerCase().match(/[\p{L}\p{N}+#.]+/gu) ?? [])]
    .filter((w) => w.length >= 2 && !STOP.has(w))
    .map((w) =>
      w.length > 4 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w,
    );
}
export function relevance(text: string, brand: Brand, pillar?: string) {
  const words = new Set(topicWords(text)),
    keywords = topicWords(
      `${brand.niche} ${pillar ?? brand.pillars.join(" ")}`,
    );
  return keywords.filter((w) => words.has(w)).length;
}
async function boundedText(url: string) {
  const response = await fetch(url, {
    headers: {
      Accept:
        "application/json, application/rss+xml, application/xml, text/xml",
      "User-Agent": "InstagramHandler/1.0",
    },
    signal: AbortSignal.timeout(10000),
    redirect: "error",
    cache: "no-store",
  });
  if (
    !response.ok ||
    Number(response.headers.get("content-length") ?? 0) > 1024 * 1024
  )
    throw new Error("Public feed unavailable");
  if (!response.body) throw new Error("Empty public feed");
  const reader = response.body.getReader(),
    parts: Uint8Array[] = [];
  let length = 0;
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.length;
      if (length > 1024 * 1024) throw new Error("Feed too large");
      parts.push(value);
    }
  } finally {
    await reader.cancel();
  }
  return Buffer.concat(parts).toString("utf8");
}
function https(value: unknown): string | undefined {
  try {
    const url = new URL(String(value));
    return url.protocol === "https:" ? url.toString() : undefined;
  } catch {
    return undefined;
  }
}
function clean(value: unknown) {
  return typeof value === "string"
    ? value
        .replace(/<[^>]*>/g, " ")
        .replace(/\s+/g, " ")
        .trim()
    : "";
}
export async function parseNews(
  xml: string,
  now = new Date(),
): Promise<Source[]> {
  if (xml.length > 1024 * 1024 || /<!DOCTYPE|<!ENTITY/i.test(xml))
    throw new Error("Unsupported feed document");
  const parsed = (await parseStringPromise(xml, {
    explicitArray: false,
    trim: true,
    strict: true,
  })) as { rss?: { channel?: { item?: unknown } } };
  const items = parsed.rss?.channel?.item,
    rows = Array.isArray(items) ? items : items ? [items] : [];
  return rows.slice(0, 25).flatMap((raw) => {
    if (typeof raw !== "object" || raw === null) return [];
    const item = raw as {
      title?: unknown;
      link?: unknown;
      description?: unknown;
      pubDate?: unknown;
      source?: { _?: unknown; $?: { url?: unknown } };
    };
    const url = https(item.link),
      title = clean(item.title).slice(0, 300),
      date = new Date(String(item.pubDate));
    if (
      !url ||
      !title ||
      !Number.isFinite(date.getTime()) ||
      date.getTime() > now.getTime() + 300000 ||
      now.getTime() - date.getTime() > 7 * 86400000
    )
      return [];
    return [
      sourceSchema.parse({
        title,
        url,
        excerpt: (clean(item.description) || title).slice(0, 6000),
        retrievedAt: now.toISOString(),
        publishedAt: date.toISOString(),
        publisher: clean(item.source?._) || new URL(url).hostname,
        fixture: false,
      }),
    ];
  });
}
export async function newsTrends(
  brand: Brand,
  pillar?: string,
  now = new Date(),
) {
  const url = new URL("https://news.google.com/rss/search");
  const indianAudience = brand.timezone === "Asia/Kolkata";
  const keywords = topicWords(pillar ?? brand.pillars[0]).slice(0, 6);
  url.search = new URLSearchParams({
    q: `(${keywords.map((word) => `"${word}"`).join(" OR ")}) when:7d`,
    hl: indianAudience ? "en-IN" : "en-US",
    gl: indianAudience ? "IN" : "US",
    ceid: indianAudience ? "IN:en" : "US:en",
  }).toString();
  // This is an English-language public discovery feed, not Instagram performance data.
  return parseNews(await boundedText(url.toString()), now);
}
export async function hackerNewsTrends(
  brand: Brand,
  pillar?: string,
  now = new Date(),
): Promise<Source[]> {
  const ids = JSON.parse(
    await boundedText("https://hacker-news.firebaseio.com/v0/topstories.json"),
  );
  if (!Array.isArray(ids)) throw new Error("Invalid community feed");
  const sources: Source[] = [];
  for (let offset = 0; offset < Math.min(ids.length, 30); offset += 6) {
    const results = await Promise.allSettled(
      ids
        .slice(offset, offset + 6)
        .filter((id) => Number.isSafeInteger(id) && id > 0)
        .map(async (id) => {
          const item = JSON.parse(
            await boundedText(
              `https://hacker-news.firebaseio.com/v0/item/${id}.json`,
            ),
          );
          if (
            item.type !== "story" ||
            item.deleted ||
            item.dead ||
            typeof item.title !== "string" ||
            !Number.isFinite(item.time)
          )
            return null;
          const title = clean(item.title),
            published = new Date(item.time * 1000),
            discussionUrl = `https://news.ycombinator.com/item?id=${id}`;
          if (
            !relevance(title, brand, pillar) ||
            published.getTime() > now.getTime() + 300000 ||
            now.getTime() - published.getTime() > 7 * 86400000
          )
            return null;
          return sourceSchema.parse({
            title: title.slice(0, 300),
            url: https(item.url) ?? discussionUrl,
            excerpt: `Community discussion of ${title}. Verify article claims before scripting.`,
            retrievedAt: now.toISOString(),
            publishedAt: published.toISOString(),
            publisher: "Hacker News",
            discussionUrl,
            fixture: false,
            traction: {
              platform: "Hacker News",
              points:
                Number.isSafeInteger(item.score) && item.score >= 0
                  ? item.score
                  : 0,
              comments:
                Number.isSafeInteger(item.descendants) && item.descendants >= 0
                  ? item.descendants
                  : 0,
            },
          });
        }),
    );
    for (const r of results)
      if (r.status === "fulfilled" && r.value) sources.push(r.value);
  }
  return sources;
}
export async function publicTrends(
  brand: Brand,
  pillar?: string,
  now = new Date(),
) {
  const sources: Source[] = [],
    warnings: string[] = [];
  const results = await Promise.allSettled([
    Promise.allSettled(
      (pillar ? [pillar] : brand.pillars.slice(0, 3)).map((p) =>
        newsTrends(brand, p, now),
      ),
    ).then((results) => {
      const successful = results
        .filter((r) => r.status === "fulfilled")
        .flatMap((r) => (r.status === "fulfilled" ? r.value : []));
      if (!results.some((r) => r.status === "fulfilled"))
        throw new Error("News feeds unavailable");
      return successful;
    }),
    /developer|programmer|coding|software engineer|researcher/i.test(
      `${brand.niche} ${brand.audience}`,
    )
      ? hackerNewsTrends(brand, pillar, now)
      : Promise.resolve([]),
  ]);
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    if (r.status === "fulfilled") sources.push(...r.value);
    else
      warnings.push(
        `${i === 0 ? "News" : "Community"} feed unavailable. No trend evidence was inferred from the failure.`,
      );
  }
  return { sources, warnings };
}
