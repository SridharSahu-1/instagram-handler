import { createHash } from "node:crypto";
import type { Brand } from "../content/brand";
import type { Source } from "../content/concepts";
import { topicWords, relevance } from "./public-trends";
import { evergreenSeeds } from "./evergreen";
export const discoveryVersion = 4 as const;

export type Candidate = {
  id: string;
  topic: string;
  pillar: string;
  kind: "trending" | "potential" | "evergreen" | "demo";
  fit: number;
  score: number;
  hook: string;
  angle: string;
  format: "image" | "carousel" | "reel";
  reasons: string[];
  limitations: string[];
  sources: Source[];
  publishedAt?: string;
};
export type DiscoveryFeed = {
  version: typeof discoveryVersion;
  mode: "live" | "demo";
  collectedAt: string;
  brandFingerprint: string;
  candidates: Candidate[];
  warnings: string[];
};
export function brandFingerprint(brand: Brand) {
  return createHash("sha256")
    .update(
      JSON.stringify([
        brand.niche,
        brand.audience,
        brand.language,
        brand.pillars,
      ]),
    )
    .digest("hex");
}
export function similar(a: string, b: string) {
  const left = new Set(topicWords(a)),
    right = new Set(topicWords(b));
  if (!left.size || !right.size)
    return a.trim().toLowerCase() === b.trim().toLowerCase();
  const intersection = [...left].filter((w) => right.has(w)).length;
  return (
    intersection / Math.min(left.size, right.size) >= 0.8 &&
    intersection / Math.max(left.size, right.size) >= 0.55
  );
}
function id(topic: string, pillar: string) {
  return createHash("sha256")
    .update(`${pillar}:${topic.toLowerCase()}`)
    .digest("hex")
    .slice(0, 24);
}
function angle(topic: string, pillar: string, format: Candidate["format"]) {
  return format === "reel"
    ? `Demonstrate one concrete implication of “${topic}” for ${pillar}. Show a before/after, then explain one limitation.`
    : `Turn “${topic}” into a short checklist for ${pillar}: what changed, a practical example, and what to verify before trying it.`;
}
export function rankSuggestions(
  brand: Brand,
  sources: Source[],
  recent: string[],
  now = new Date(),
  pillar?: string,
): Candidate[] {
  const broadAudience =
    !/developer|programmer|coding|software engineer|researcher/i.test(
      `${brand.niche} ${brand.audience}`,
    );
  const groups: Source[][] = [];
  for (const source of sources) {
    if (
      broadAudience &&
      !source.fixture &&
      !/\bwhy\b|\bhow\b|\?|myster|discover/i.test(source.title) &&
      /\bprizes?\b|\bawards?\b|conference|summit|launches.{0,40}movement|welcome.{0,40}astronaut|appoints?|announces?.{0,30}partnership/i.test(
        source.title,
      )
    )
      continue;
    if (source.publishedAt) {
      const age = now.getTime() - new Date(source.publishedAt).getTime();
      if (!Number.isFinite(age) || age > 7 * 86400000 || age < -300000)
        continue;
    }
    if (
      !relevance(`${source.title} ${source.excerpt}`, brand, pillar) &&
      !source.fixture
    )
      continue;
    const existing = groups.find((g) =>
      g.some((s) => s.url === source.url || similar(s.title, source.title)),
    );
    if (existing) {
      const duplicate = existing.findIndex((s) => s.url === source.url);
      if (duplicate < 0) existing.push(source);
      else {
        const previous = existing[duplicate];
        existing[duplicate] = {
          ...previous,
          ...source,
          publisher: previous.publisher ?? source.publisher,
          traction: source.traction ?? previous.traction,
          discussionUrl: source.discussionUrl ?? previous.discussionUrl,
        };
      }
    } else groups.push([source]);
  }
  const candidates: Candidate[] = groups.flatMap((group) => {
    const first = group[0],
      suffix = first.publisher ? ` - ${first.publisher}` : "";
    const topic = (
      suffix && first.title.endsWith(suffix)
        ? first.title.slice(0, -suffix.length)
        : first.title
    ).slice(0, 180);
    if (recent.some((r) => similar(r, topic))) return [];
    const chosenPillar =
      pillar ??
      [...brand.pillars].sort(
        (a, b) =>
          relevance(
            `${topic} ${group[0].excerpt}`,
            { ...brand, niche: "", pillars: [b] },
            b,
          ) -
          relevance(
            `${topic} ${group[0].excerpt}`,
            { ...brand, niche: "", pillars: [a] },
            a,
          ),
      )[0];
    const fixture = group.some((s) => s.fixture),
      dates = group
        .filter((s) => s.publishedAt)
        .map((s) => new Date(s.publishedAt!).getTime())
        .filter(Number.isFinite);
    const latest = dates.length ? Math.max(...dates) : null,
      age = latest === null ? null : (now.getTime() - latest) / 3600000;
    if (age !== null && (age > 168 || age < -0.1)) return [];
    const fresh = age !== null && age <= 72 && age >= 0;
    const traction = group.flatMap((s) => (s.traction ? [s.traction] : [])),
      points = Math.max(0, ...traction.map((t) => t.points)),
      comments = Math.max(0, ...traction.map((t) => t.comments));
    const recentGroup = group.filter(
      (s) =>
        s.publishedAt &&
        now.getTime() - new Date(s.publishedAt).getTime() <= 72 * 3600000 &&
        now.getTime() >= new Date(s.publishedAt).getTime(),
    );
    const freshTraction = recentGroup.flatMap((s) =>
      s.traction ? [s.traction] : [],
    );
    const coverage = new Set(
      recentGroup
        .filter((s) => !s.traction)
        .map((s) => (s.publisher ?? new URL(s.url).hostname).toLowerCase()),
    ).size;
    const trending =
      !fixture &&
      fresh &&
      (freshTraction.some((t) => t.points >= 100 || t.comments >= 30) ||
        coverage >= 2);
    const fit = Math.min(
      30,
      relevance(
        `${topic} ${group.map((s) => s.excerpt).join(" ")}`,
        brand,
        chosenPillar,
      ) * 6,
    );
    const score = Math.min(
      95,
      fit +
        (fresh ? 20 : age !== null ? 8 : 0) +
        Math.min(
          25,
          Math.log10(1 + points) * 8 + Math.log10(1 + comments) * 4,
        ) +
        Math.min(10, coverage * 3) +
        10,
    );
    const format: Candidate["format"] =
      /(compar|versus|\bvs\b|checklist|guide|mistake)/i.test(topic)
        ? "carousel"
        : "reel";
    const reasons = [
      `Fits your ${chosenPillar} pillar`,
      ...(fresh ? [`Published within ${age! < 24 ? "24" : "72"} hours`] : []),
      ...(points || comments
        ? [`${points} points and ${comments} comments on Hacker News`]
        : []),
      ...(coverage >= 2
        ? [`${coverage} distinct publishers cover this topic`]
        : []),
      format === "reel"
        ? "A concrete demonstration gives viewers a reason to watch"
        : "A practical checklist gives viewers a reason to save or share",
    ];
    const limitations = [
      ...(age === null
        ? ["Publication date unavailable; this is not classified as trending"]
        : []),
      "Community/news attention is not verified Instagram reach",
      ...(!points && !comments
        ? ["No observed community engagement counts"]
        : []),
    ];
    return [
      {
        id: id(topic, chosenPillar),
        topic,
        pillar: chosenPillar,
        kind: fixture ? "demo" : trending ? "trending" : "potential",
        fit,
        score: Math.round(fixture ? Math.min(score, 60) : score),
        hook: (topic.endsWith("?")
          ? topic
          : `${topic} — the simple explanation`
        ).slice(0, 160),
        angle: angle(topic, chosenPillar, format),
        format,
        reasons,
        limitations,
        sources: group,
        ...(latest !== null
          ? { publishedAt: new Date(latest).toISOString() }
          : {}),
      },
    ];
  });
  const pillars = pillar ? [pillar] : brand.pillars;
  // Round-robin concrete questions across pillars; no generic scored filler.
  for (let round = 0; round < 5; round++)
    for (const p of pillars) {
      const entry = evergreenSeeds(p)[round];
      if (
        !entry ||
        recent.some((r) => similar(r, entry.topic)) ||
        candidates.some((c) => similar(c.topic, entry.topic))
      )
        continue;
      candidates.push({
        id: id(entry.topic, p),
        topic: entry.topic,
        pillar: p,
        kind: "evergreen",
        fit: Math.min(30, relevance(entry.topic, brand, p) * 6),
        score: 0,
        hook: entry.hook,
        angle: entry.angle,
        format: entry.format,
        reasons: [
          "A specific everyday question with a concrete visual opening",
          "An editorial starting point for your audience; research is still required",
        ],
        limitations: [
          "Unscored editorial idea; no trend or performance evidence",
          "Research the exact explanation before production",
        ],
        sources: [],
      });
    }
  const ranked = candidates.sort((a, b) => b.score - a.score);
  if (!broadAudience) return ranked.slice(0, 12);
  const sourced = ranked.filter((c) => c.sources.length).slice(0, 6);
  const questions = ranked.filter((c) => !c.sources.length);
  const blended: Candidate[] = [];
  for (
    let index = 0;
    blended.length < 12 && index < Math.max(sourced.length, questions.length);
    index++
  ) {
    if (sourced[index]) blended.push(sourced[index]);
    if (questions[index] && blended.length < 12) blended.push(questions[index]);
  }
  return blended;
}
