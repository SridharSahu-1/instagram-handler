import { randomUUID } from "node:crypto";
import type { Database } from "../db";
import { getBrand } from "../content/brand";
import { env } from "../env";
import { research } from "./search";
import { publicTrends } from "./public-trends";
import {
  brandFingerprint,
  discoveryVersion,
  rankSuggestions,
  type DiscoveryFeed,
  type Candidate,
} from "./suggestions";
export async function readDiscovery(db: Database) {
  const [brand, rows] = await Promise.all([
    getBrand(db),
    db.query<{ value: DiscoveryFeed }>(
      "SELECT value FROM settings WHERE key='candidates'",
    ),
  ]);
  const feed = rows[0]?.value;
  if (
    feed?.mode === "live" &&
    (!Number.isFinite(new Date(feed.collectedAt).getTime()) ||
      Date.now() - new Date(feed.collectedAt).getTime() > 6 * 3600000)
  )
    return null;
  return brand &&
    feed?.version === discoveryVersion &&
    feed.brandFingerprint === brandFingerprint(brand)
    ? feed
    : null;
}
export async function discoverIdeas(
  db: Database,
  options: {
    mode?: "live" | "demo";
    pillar?: string;
    paidSearch?: boolean;
  } = {},
) {
  const brand = await getBrand(db);
  if (!brand)
    throw new Error(
      "Complete your audience and content pillars in Settings first",
    );
  const mode =
    options.mode ?? (env().PROVIDER_MODE === "mock" ? "demo" : "live");
  const previous = await readDiscovery(db);
  // A short cooldown avoids duplicate requests from repeated clicks; daily jobs get their requested pillar.
  if (
    previous &&
    previous.mode === mode &&
    Date.now() - new Date(previous.collectedAt).getTime() < 60000 &&
    !options.paidSearch &&
    (!options.pillar ||
      previous.candidates.every((c) => c.pillar === options.pillar))
  )
    return previous;
  const recent = await db.query<{ topic: string }>(
    "SELECT topic FROM ideas WHERE created_at>now()-interval '30 days'",
  );
  const now = new Date();
  const gathered =
    mode === "demo"
      ? {
          sources: brand.pillars.slice(0, 3).map((p) => ({
            title: `A practical comparison of ${p}`,
            url: `https://example.com/demo/${encodeURIComponent(p)}`,
            excerpt: `Demonstration only: compare two approaches to ${p} for ${brand.audience}. No live trend has been observed.`,
            retrievedAt: now.toISOString(),
            fixture: true,
          })),
          warnings: [
            "Demo suggestions. No live trends or engagement measurements were fetched.",
          ],
        }
      : await publicTrends(brand, options.pillar, now);
  if (mode === "live" && options.paidSearch) {
    if (env().PROVIDER_MODE !== "live")
      throw new Error(
        "Paid search requires live provider configuration and explicit spending limits",
      );
    try {
      gathered.sources.push(
        ...(await research(
          db,
          `${brand.niche}: ${options.pillar ?? brand.pillars[0]} new developments this week`,
          randomUUID(),
        )),
      );
    } catch {
      gathered.warnings.push(
        "Configured search did not complete. Public-feed results are shown; check any pending research reservation in Operations.",
      );
    }
  }
  const candidates = rankSuggestions(
    brand,
    gathered.sources,
    recent.map((r) => r.topic),
    now,
    options.pillar,
  );
  if (mode === "live" && !candidates.some((c) => c.sources.length))
    gathered.warnings.push(
      "No matching live evidence was found. The suggestions below are evergreen hypotheses, not observed trends.",
    );
  const feed: DiscoveryFeed = {
    version: discoveryVersion,
    mode,
    collectedAt: now.toISOString(),
    brandFingerprint: brandFingerprint(brand),
    candidates,
    warnings: gathered.warnings,
  };
  await db.query(
    "INSERT INTO settings(key,value) VALUES('candidates',$1::jsonb) ON CONFLICT(key) DO UPDATE SET value=excluded.value,updated_at=now()",
    [JSON.stringify(feed)],
  );
  return feed;
}
export async function suggestionById(
  db: Database,
  id: string,
): Promise<Candidate> {
  const feed = await readDiscovery(db);
  if (!feed) {
    const brand = await getBrand(db);
    if (brand) {
      const recent = await db.query<{ topic: string }>(
        "SELECT topic FROM ideas WHERE created_at>now()-interval '30 days'",
      );
      const fallback = rankSuggestions(
        brand,
        [],
        recent.map((r) => r.topic),
      ).find((c) => c.id === id);
      if (fallback) return fallback;
    }
  }
  if (!feed || Date.now() - new Date(feed.collectedAt).getTime() > 24 * 3600000)
    throw new Error(
      "Refresh your suggestions first; this shortlist is missing or more than 24 hours old",
    );
  const candidate = feed.candidates.find((c) => c.id === id);
  if (!candidate)
    throw new Error(
      "Suggestion changed. Refresh the shortlist and choose again",
    );
  return candidate;
}
