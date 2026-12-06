import { Shell } from "@/components/shell";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import {
  reconcilePublication,
  retryJob,
  reconcileCost,
  reconcileBuffer,
} from "./actions";
export const dynamic = "force-dynamic";
export default async function Operations() {
  await requireOwner();
  const db = await database();
  const [heartbeat, jobs, uncertain, costs, renderCheck, aiRequests] =
    await Promise.all([
      db.query<{ value: string; age: string }>(
        "SELECT value,extract(epoch FROM (now()-updated_at)) AS age FROM settings WHERE key='worker_heartbeat'",
      ),
      db.query<{ id: string; type: string; error: string }>(
        "SELECT * FROM jobs WHERE status='failed' ORDER BY updated_at DESC LIMIT 20",
      ),
      db.query<{ id: string; topic: string; buffer: boolean }>(
        "SELECT s.id,d.topic,EXISTS(SELECT 1 FROM buffer_submissions b WHERE b.scheduled_id=s.id) AS buffer FROM scheduled_posts s JOIN drafts d ON d.id=s.draft_id WHERE s.status='needs_reconciliation'",
      ),
      db.query<{ id: string; provider: string; reserved_cents: number }>(
        "SELECT * FROM cost_events WHERE status<>'settled' ORDER BY created_at DESC LIMIT 30",
      ),
      db.query<{ value: { verifiedAt: string } }>(
        "SELECT value FROM settings WHERE key='vercel_render_check'",
      ),
      db.query<{ provider: string; requests: string; vision: string }>(
        "SELECT detail->>'provider' AS provider,count(*)::text AS requests,count(*) FILTER(WHERE detail->>'kind'='vision')::text AS vision FROM audit_logs WHERE action='free_text_request' AND created_at>now()-interval '24 hours' GROUP BY detail->>'provider' ORDER BY provider",
      ),
    ]);
  const age = heartbeat[0] ? Math.floor(Number(heartbeat[0].age)) : null;
  return (
    <Shell active="operations">
      <div className="page-heading">
        <div>
          <span className="eyebrow">KEEP THE STUDIO RUNNING</span>
          <h1>
            Operations & recovery<span className="accent">.</span>
          </h1>
          <p>Investigate uncertain outcomes before retrying external work.</p>
        </div>
      </div>
      <div className="notice">
        <strong>On-demand rendering on Vercel</strong>
        <span>
          {renderCheck[0]
            ? `Render and storage check passed (synthetic fixture): ${renderCheck[0].value.verifiedAt}`
            : "Use Render selected concept in Ideas. Cloud render/storage acceptance has not been verified yet."}{" "}
          Live narration requires configured providers and reviewed visuals.
        </span>
      </div>
      <div className="notice">
        <strong>Worker heartbeat</strong>
        <span>
          {age === null
            ? "No scheduling worker heartbeat yet. On-demand rendering runs separately on Vercel."
            : `${age} seconds ago${age > 120 ? " — check the worker" : ""}`}
        </span>
      </div>
      <section className="panel">
        <h2>Recorded AI requests · last 24 hours</h2>
        <p>
          One Reel uses separate script, planning and image-check requests.
          Providers limit requests and tokens rather than exported video
          duration. Counts begin with this tracking update and include failed
          attempts.
        </p>
        {aiRequests.length ? (
          <table>
            <thead>
              <tr>
                <th>Provider</th>
                <th>Requests</th>
                <th>Image checks</th>
              </tr>
            </thead>
            <tbody>
              {aiRequests.map((row) => (
                <tr key={row.provider}>
                  <td>{row.provider}</td>
                  <td>{row.requests}</td>
                  <td>{row.vision}</td>
                </tr>
              ))}
            </tbody>
          </table>
        ) : (
          <p>No requests recorded since tracking was enabled.</p>
        )}
      </section>
      <section className="panel">
        <h2>Uncertain publications</h2>
        {uncertain.map((s) => (
          <form
            key={s.id}
            action={s.buffer ? reconcileBuffer : reconcilePublication}
            className="stack account-card"
          >
            <h3>{s.topic}</h3>
            <input type="hidden" name="id" value={s.id} />
            <label>
              {s.buffer ? "Actual Buffer post ID" : "Actual Instagram media ID"}
              <input
                name="remote"
                required
                inputMode={s.buffer ? "text" : "numeric"}
                pattern={s.buffer ? undefined : "[0-9]+"}
              />
            </label>
            <label className="checkbox">
              <input name="confirmed" type="checkbox" required />I checked
              {s.buffer
                ? "the channel, caption and media in Buffer and this is the submitted post."
                : "Instagram and this is the post that actually published."}
            </label>
            <button className="button secondary">
              Verify account ownership & reconcile
            </button>
          </form>
        ))}
        {!uncertain.length ? <p>No uncertain publications.</p> : null}
      </section>
      <div className="two-column spaced">
        <section className="panel">
          <h2>Failed jobs</h2>
          {jobs.map((j) => (
            <article key={j.id} className="account-card">
              <h3>{j.type}</h3>
              <p>{j.error}</p>
              {!["produce", "daily_plan"].includes(j.type) ? (
                <form action={retryJob}>
                  <input name="id" type="hidden" value={j.id} />
                  <button className="text-button">
                    Retry after investigation
                  </button>
                </form>
              ) : (
                <p className="muted">
                  Inspect cached outputs and provider reservations before
                  creating fresh production.
                </p>
              )}
            </article>
          ))}
          {!jobs.length ? <p>No failed jobs.</p> : null}
        </section>
        <section className="panel">
          <h2>Pending provider costs</h2>
          {costs.map((c) => (
            <form
              action={reconcileCost}
              key={c.id}
              className="stack account-card"
            >
              <h3>
                {c.provider} · ${(c.reserved_cents / 100).toFixed(2)} reserved
              </h3>
              <input type="hidden" name="id" value={c.id} />
              <label>
                Verified actual cost (USD)
                <input
                  type="number"
                  name="dollars"
                  min="0"
                  max="10000"
                  step="0.01"
                  required
                />
              </label>
              <label className="checkbox">
                <input type="checkbox" name="confirmed" required />I verified
                the provider’s billed amount.
              </label>
              <button className="button secondary">Settle reservation</button>
            </form>
          ))}
          {!costs.length ? <p>No unresolved provider costs.</p> : null}
        </section>
      </div>
    </Shell>
  );
}
