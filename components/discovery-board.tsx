"use client";
import { useActionState, useState } from "react";
import {
  refreshDiscovery,
  useSuggestion,
  type DiscoveryActionState,
} from "@/app/ideas/discovery-actions";
import type { Candidate, DiscoveryFeed } from "@/lib/research/suggestions";
import { GenerateContent, type GenerationAccount } from "./generate-content";
const initial: DiscoveryActionState = {};
const categories = {
  all: "All ideas",
  trending: "Trending signals",
  potential: "Promising angles",
  evergreen: "Evergreen",
  demo: "Demo",
} as const;
function SuggestionCard({
  candidate: c,
  rank,
  accounts,
}: {
  candidate: Candidate;
  rank: number;
  accounts: GenerationAccount[];
}) {
  const [state, action, pending] = useActionState(useSuggestion, initial);
  return (
    <article className="suggestion-card">
      <div className="suggestion-meta">
        <span className={`idea-kind kind-${c.kind}`}>{categories[c.kind]}</span>
        <span
          className="opportunity-score"
          title="An editorial prioritization score, not a percentage chance of virality"
        >
          {c.sources.length ? (
            <>
              {c.score}
              <small>/100 editorial priority</small>
            </>
          ) : (
            <small>Unscored · research needed</small>
          )}
        </span>
      </div>
      <span className="eyebrow">
        {String(rank).padStart(2, "0")} / {c.pillar}
      </span>
      <h3>{c.topic}</h3>
      <div className="suggested-hook">
        <span className="eyebrow">TRY THIS OPENING</span>
        <p>“{c.hook}”</p>
      </div>
      <p className="suggestion-angle">{c.angle}</p>
      <h4>Why it’s worth testing</h4>
      <ul className="suggestion-reasons">
        {c.reasons.map((reason) => (
          <li key={reason}>{reason}</li>
        ))}
      </ul>
      <details className="suggestion-evidence">
        <summary>
          Evidence & limits · {c.sources.length} source
          {c.sources.length === 1 ? "" : "s"}
        </summary>
        {c.sources.map((s) => (
          <div className="source" key={s.url}>
            <a href={s.url} target="_blank" rel="noreferrer">
              {s.publisher ?? new URL(s.url).hostname}: {s.title} ↗
            </a>
            {s.publishedAt ? (
              <small>
                Published{" "}
                {new Date(s.publishedAt)
                  .toISOString()
                  .slice(0, 16)
                  .replace("T", " ")}{" "}
                UTC
              </small>
            ) : null}
            {s.traction ? (
              <p>
                {s.traction.points} points · {s.traction.comments} comments on{" "}
                {s.traction.platform}
                {s.discussionUrl ? (
                  <>
                    {" "}
                    ·{" "}
                    <a href={s.discussionUrl} target="_blank" rel="noreferrer">
                      View discussion ↗
                    </a>
                  </>
                ) : null}
              </p>
            ) : null}
            {s.fixture ? (
              <p className="error">Demonstration source, not live evidence.</p>
            ) : null}
          </div>
        ))}
        <ul>
          {c.limitations.map((note) => (
            <li key={note}>{note}</li>
          ))}
        </ul>
      </details>
      <GenerateContent
        topic={c.topic}
        format={c.format}
        candidateId={c.id}
        accounts={accounts}
      />
      <details>
        <summary>Optional: edit concepts first</summary>
        <form action={action} className="suggestion-action">
          <input type="hidden" name="candidateId" value={c.id} />
          <label>
            Make it a
            <select name="format" defaultValue={c.format}>
              <option value="reel">Reel</option>
              <option value="carousel">Carousel</option>
              <option value="image">Image</option>
            </select>
          </label>
          <button className="button primary" disabled={pending}>
            {pending ? "Creating concepts…" : "Develop this idea ↗"}
          </button>
          {state.error ? (
            <p role="alert" className="error">
              {state.error}
            </p>
          ) : null}
        </form>
      </details>
    </article>
  );
}
export function DiscoveryBoard({
  feed,
  suggestions,
  generationMode,
  paidSearchAvailable,
  accounts,
}: {
  feed: DiscoveryFeed | null;
  suggestions: Candidate[];
  generationMode: string;
  paidSearchAvailable: boolean;
  accounts: GenerationAccount[];
}) {
  const [filter, setFilter] = useState<keyof typeof categories>("all");
  const [state, action, pending] = useActionState(refreshDiscovery, initial);
  const visible = suggestions.filter(
      (c) => filter === "all" || c.kind === filter,
    ),
    trending = suggestions.filter((c) => c.kind === "trending").length;
  return (
    <section
      className="discovery-panel panel"
      aria-labelledby="discovery-heading"
    >
      <div className="discovery-heading">
        <div>
          <span className="eyebrow">
            A GOOD POST STARTS WITH A GOOD OPPORTUNITY
          </span>
          <h2 id="discovery-heading">What should you post next?</h2>
          <p>
            Specific questions and source-backed topics for your audience. Pick
            an idea to research and generate.
          </p>
        </div>
        <form action={action} className="discovery-refresh">
          <input type="hidden" name="mode" value="live" />
          <button className="button primary" disabled={pending}>
            {pending ? "Finding fresh topics…" : "Find trending ideas ↗"}
          </button>
          {paidSearchAvailable ? (
            <label className="checkbox">
              <input type="checkbox" name="paid" />
              Include configured paid search within my budget
            </label>
          ) : (
            <small>
              Public news and community feeds · no paid model needed
            </small>
          )}
        </form>
      </div>
      <div className="discovery-summary">
        <span>
          <strong>{suggestions.length}</strong> ideas to explore
        </span>
        <span>
          <strong>{trending}</strong> with recent trend signals
        </span>
        <span>
          {feed
            ? `${feed.mode === "demo" ? "Demo shortlist" : "Live sources checked"} · ${new Date(feed.collectedAt).toISOString().slice(0, 16).replace("T", " ")} UTC`
            : "Run live discovery for current trend evidence"}
        </span>
      </div>
      <p className="discovery-explainer">
        Scores prioritize source-backed ideas for testing; unsourced ideas stay
        unscored. They are not viral probabilities. News and community traction
        do not establish that a post is viral on Instagram.
      </p>
      {generationMode === "mock" ? (
        <div className="notice">
          <strong>Demo content generation</strong>
          <span>
            You can discover real topics here. Developing them creates demo
            concepts until live generation providers are configured.
          </span>
        </div>
      ) : null}
      {state.error ? (
        <p role="alert" className="error">
          {state.error}
        </p>
      ) : null}
      {state.message ? (
        <p role="status" className="muted">
          {state.message}
        </p>
      ) : null}
      {feed ? (
        <details className="discovery-warnings">
          <summary>Source availability & coverage</summary>
          {feed.warnings.map((w) => (
            <p key={w}>{w}</p>
          ))}
          <p>
            Public news discovery currently uses an English-language feed.
            Source coverage can differ from your audience’s language or
            location.
          </p>
        </details>
      ) : null}
      <div
        className="discovery-filters"
        role="group"
        aria-label="Filter suggestions"
      >
        {Object.entries(categories)
          .filter(
            ([key]) =>
              key !== "demo" || suggestions.some((c) => c.kind === "demo"),
          )
          .map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={filter === key}
              onClick={() => setFilter(key as keyof typeof categories)}
              className={
                filter === key ? "filter-chip selected" : "filter-chip"
              }
            >
              {label}
              {key === "all"
                ? ` (${suggestions.length})`
                : ` (${suggestions.filter((c) => c.kind === key).length})`}
            </button>
          ))}
      </div>
      {visible.length ? (
        <div className="suggestion-grid">
          {visible.map((c) => (
            <SuggestionCard
              key={c.id}
              accounts={accounts}
              candidate={c}
              rank={suggestions.findIndex((s) => s.id === c.id) + 1}
            />
          ))}
        </div>
      ) : (
        <div className="suggestion-empty">
          <h3>
            {filter === "trending"
              ? "No verified trend signals in this shortlist yet"
              : "No ideas in this category yet"}
          </h3>
          <p>
            Try live discovery, check your content pillars, or explore an
            evergreen angle. Empty feeds are not treated as evidence of a trend.
          </p>
        </div>
      )}
      {!feed ? (
        <form action={action} className="actions spaced">
          <input type="hidden" name="mode" value="demo" />
          <button className="text-button" disabled={pending}>
            Preview demo suggestions
          </button>
        </form>
      ) : null}
    </section>
  );
}
