import { env } from "../env";
import { sourceSchema, type Source } from "../content/concepts";
import { reserve, settle } from "../costs/ledger";
import type { Database } from "../db";
export async function research(
  db: Database,
  topic: string,
  subject: string,
): Promise<Source[]> {
  if (env().PROVIDER_MODE === "mock")
    return [
      {
        title: "Demonstration source pack",
        url: "https://example.com/local-fixture",
        excerpt: `LOCAL FIXTURE. Topic: ${topic}. Demonstrate a specific problem, show a reproducible example, and explain limitations. This source is not live research.`,
        retrievedAt: new Date().toISOString(),
        fixture: true,
      },
    ];
  if (!process.env.TAVILY_API_KEY)
    throw new Error("Configure a search provider before live research");
  const charge = await reserve(
    db,
    subject,
    "tavily",
    `research:${subject}`,
    Number(process.env.SEARCH_MAX_CALL_CENTS ?? 0),
  );
  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        Authorization: `Bearer ${process.env.TAVILY_API_KEY}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        query: topic,
        search_depth: "basic",
        max_results: 5,
      }),
      signal: AbortSignal.timeout(20000),
    });
    if (!response.ok)
      throw new Error(
        "Search provider failed; the cost reservation remains pending",
      );
    const body = (await response.json()) as {
      results?: { title: string; url: string; content: string }[];
    };
    const sources = (body.results ?? [])
      .map((s) =>
        sourceSchema.parse({
          title: s.title.slice(0, 300),
          url: s.url,
          excerpt: (s.content ?? "").slice(0, 12000),
          retrievedAt: new Date().toISOString(),
          fixture: false,
        }),
      )
      .filter((s) => new URL(s.url).protocol === "https:");
    if (!sources.length)
      throw new Error(
        "No reliable search results were returned; provide a better topic",
      );
    // A configured per-call ceiling is conservatively charged until billing is reconciled.
    await settle(db, charge, null);
    return sources;
  } catch {
    await settle(db, charge, null);
    throw new Error(
      "Research did not complete. Check provider configuration and reconcile any pending charge before retrying.",
    );
  }
}
