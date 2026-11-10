import Link from "next/link";
import { Shell } from "@/components/shell";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { observations, summarize } from "@/lib/learning/reporting";
import { engagementRates } from "@/lib/instagram/insights";
import { makeReport, backfillMetrics } from "./actions";
export const dynamic = "force-dynamic";
const number = (v: number | null) =>
  v === null ? "—" : v.toLocaleString("en-US");
export default async function Analytics() {
  await requireOwner();
  const db = await database();
  const [rows, media, reports, costs] = await Promise.all([
    observations(db),
    db.query<{
      id: string;
      draft_id: string;
      topic: string;
      simulated: boolean;
      published_at: Date;
      permalink: string | null;
      remote_id: string | null;
    }>(
      "SELECT m.*,d.topic FROM published_media m JOIN drafts d ON d.id=m.draft_id ORDER BY published_at DESC LIMIT 50",
    ),
    db.query<{ body: { notes: string[] }; created_at: Date }>(
      "SELECT body,created_at FROM reports WHERE kind='weekly' ORDER BY created_at DESC LIMIT 3",
    ),
    db.query<{ reserved: string; actual: string; pending: string }>(
      "SELECT coalesce(sum(reserved_cents),0) AS reserved,coalesce(sum(actual_cents),0) AS actual,count(*) FILTER(WHERE status<>'settled') AS pending FROM cost_events",
    ),
  ]);
  return (
    <Shell active="analytics">
      <div className="page-heading">
        <div>
          <span className="eyebrow">OBSERVE. COMPARE. TRY AGAIN.</span>
          <h1>
            Audience & outcomes<span className="accent">.</span>
          </h1>
          <p>Comparable results, with missing data kept visible.</p>
        </div>
        <form action={makeReport}>
          <button className="button primary">
            Create performance report ↗
          </button>
        </form>
      </div>
      <div className="notice">
        Insights can arrive late. These summaries compare organic, non-trial
        posts at the 72h checkpoint, observed between 72–96h. Simulations are
        excluded.
      </div>
      <section className="stats-grid">
        {summarize(rows).map((s) => (
          <article className="stat-card" key={s.format}>
            <span className="eyebrow">
              {s.format.toUpperCase()} / MEDIAN REACH
            </span>
            <strong>{number(s.medianReach)}</strong>
            <small>
              {s.sample} comparable posts · median views {number(s.medianViews)}
            </small>
          </article>
        ))}
        <article className="stat-card">
          <span className="eyebrow">PROVIDER SPEND</span>
          <strong>${(Number(costs[0].actual) / 100).toFixed(2)}</strong>
          <small>
            {costs[0].pending} unresolved reservations; reserved total $
            {(Number(costs[0].reserved) / 100).toFixed(2)}
          </small>
        </article>
      </section>
      <section className="panel">
        <h2>Published content</h2>
        {media.length ? (
          media.map((m) => {
            const observation = rows.find((r) => r.id === m.id),
              rates = observation ? engagementRates(observation.metrics) : null;
            return (
              <article className="draft-row" key={m.id}>
                <div>
                  <Link href={`/drafts/${m.draft_id}`}>
                    <h3>{m.topic}</h3>
                  </Link>
                  <small>
                    {m.simulated
                      ? "SIMULATION / no public metrics"
                      : m.remote_id
                        ? `Instagram media ${m.remote_id}`
                        : "Awaiting media ID"}
                  </small>
                  {observation ? (
                    <p className="muted">
                      Reach {number(observation.metrics.reach)} · Views{" "}
                      {number(observation.metrics.views)} · Shares/reach{" "}
                      {rates?.shares === null
                        ? "—"
                        : `${((rates?.shares ?? 0) * 100).toFixed(2)}%`}{" "}
                      · Watch time {number(observation.metrics.watchTimeRaw)}{" "}
                      (raw provider units)
                    </p>
                  ) : null}
                </div>
                {m.simulated ? null : (
                  <form action={backfillMetrics} className="actions">
                    <input name="id" type="hidden" value={m.id} />
                    <select name="checkpoint" aria-label="Insight checkpoint">
                      <option value="72h">72h checkpoint</option>
                      <option value="7d">7d checkpoint</option>
                      <option value="24h">24h checkpoint</option>
                    </select>
                    <button className="button secondary">
                      Refresh insights
                    </button>
                  </form>
                )}
              </article>
            );
          })
        ) : (
          <p>
            Publish your first approved post to start collecting audience
            response.
          </p>
        )}
      </section>
      <section className="panel spaced">
        <h2>Performance reports</h2>
        {reports.map((r, i) => (
          <article key={i}>
            <small>{new Date(r.created_at).toISOString().slice(0, 10)}</small>
            {r.body.notes.map((note) => (
              <p key={note}>{note}</p>
            ))}
          </article>
        ))}
        {!reports.length ? (
          <p>
            No report yet. Reports show uncertainty until enough comparable
            posts exist.
          </p>
        ) : null}
      </section>
    </Shell>
  );
}
