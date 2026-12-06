import { sourceSchema, type Source } from "../content/concepts";

export const publicApiHeaders = {
  "User-Agent": "InstagramHandler/0.1 (licensed media and source discovery)",
};
export async function freeResearch(topic: string): Promise<Source[]> {
  const url = new URL("https://en.wikipedia.org/w/api.php");
  url.search = new URLSearchParams({
    action: "query",
    generator: "search",
    gsrsearch: topic.slice(0, 180),
    gsrlimit: "3",
    prop: "extracts|info",
    inprop: "url",
    exintro: "1",
    explaintext: "1",
    exchars: "4000",
    format: "json",
  }).toString();
  const response = await fetch(url, {
    headers: publicApiHeaders,
    redirect: "error",
    signal: AbortSignal.timeout(15000),
  });
  if (!response.ok)
    throw new Error(
      `Free research is unavailable (HTTP ${response.status}). Try again later.`,
    );
  const body = (await response.json()) as {
    query?: {
      pages?: Record<
        string,
        { title?: string; fullurl?: string; extract?: string }
      >;
    };
  };
  const sources = Object.values(body.query?.pages ?? {}).flatMap((p) => {
    if (
      !p.title ||
      !p.fullurl?.startsWith("https://en.wikipedia.org/wiki/") ||
      !p.extract ||
      p.extract.length < 100
    )
      return [];
    return [
      sourceSchema.parse({
        title: p.title.slice(0, 300),
        url: p.fullurl,
        excerpt: p.extract.slice(0, 4000),
        retrievedAt: new Date().toISOString(),
        publisher: "Wikipedia · background research, verify before publication",
        fixture: false,
      }),
    ];
  });
  if (!sources.length)
    throw new Error(
      "No useful background sources found. Try a more specific topic.",
    );
  return sources;
}
