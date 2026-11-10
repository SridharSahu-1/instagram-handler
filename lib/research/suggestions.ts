import { createHash } from "node:crypto";
import type { Brand } from "../content/brand";
import type { Source } from "../content/concepts";
import { topicWords, relevance } from "./public-trends";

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
  version: 2;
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
  const groups: Source[][] = [];
  for (const source of sources) {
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
            { ...brand, pillars: [b] },
            b,
          ) -
          relevance(
            `${topic} ${group[0].excerpt}`,
            { ...brand, pillars: [a] },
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
        hook: `What “${topic}” changes for you`.slice(0, 160),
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
  for (const p of pillar ? [pillar] : brand.pillars) {
    for (const [topic, hook, format] of [
      [
        `The most common mistake when using ${p}`,
        `Before you try ${p}, check this first`,
        "reel",
      ],
      [
        `A before-and-after example of ${p}`,
        `Same task, two approaches to ${p}`,
        "reel",
      ],
      [
        `A practical checklist for ${p}`,
        `Save these steps for your next ${p} project`,
        "carousel",
      ],
    ] as const) {
      const title = topic.slice(0, 180);
      if (
        recent.some((r) => similar(r, title)) ||
        candidates.some((c) => similar(c.topic, title))
      )
        continue;
      candidates.push({
        id: id(title, p),
        topic: title,
        pillar: p,
        kind: "evergreen",
        fit: 20,
        score: 40,
        hook: hook.slice(0, 160),
        angle: angle(title, p, format),
        format,
        reasons: [
          `Built around your ${p} pillar`,
          "Concrete examples or checklists offer a natural reason to share",
        ],
        limitations: [
          "Creative hypothesis; no observed trend or viral-post evidence",
          "Research the specific claims before production",
        ],
        sources: [],
      });
    }
  }
  return candidates.sort((a, b) => b.score - a.score).slice(0, 12);
}
