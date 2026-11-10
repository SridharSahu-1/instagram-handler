import Link from "next/link";
import { Shell } from "@/components/shell";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { paused } from "@/lib/content/drafts";
import { env } from "@/lib/env";
import { togglePause, tickWorker, cancelScheduled } from "../drafts/actions";
export const dynamic = "force-dynamic";
export default async function Calendar() {
  await requireOwner();
  const db = await database();
  const [isPaused, list, jobs] = await Promise.all([
    paused(db),
    db.query<{
      id: string;
      topic: string;
      draft_id: string;
      scheduled_at: Date;
      status: string;
    }>(
      "SELECT s.*,d.topic FROM scheduled_posts s JOIN drafts d ON d.id=s.draft_id ORDER BY scheduled_at DESC LIMIT 50",
    ),
    db.query<{
      id: string;
      type: string;
      status: string;
      error: string | null;
    }>(
      "SELECT id,type,status,error FROM jobs ORDER BY created_at DESC LIMIT 20",
    ),
  ]);
  return (
    <Shell active="calendar">
      <div className="page-heading">
        <div>
          <span className="eyebrow">A LITTLE AHEAD OF THE MOMENT</span>
          <h1>
            Publishing calendar<span className="accent">.</span>
          </h1>
          <p>Schedule, pause, and follow each publication.</p>
        </div>
        <div className="actions">
          <form action={togglePause}>
            <input type="hidden" name="pause" value={isPaused ? "0" : "1"} />
            <button className="button primary">
              {isPaused ? "Resume publishing" : "Pause publishing"}
            </button>
          </form>
          {env().NODE_ENV !== "production" ? (
            <form action={tickWorker}>
              <button className="button secondary">Run due jobs locally</button>
            </form>
          ) : null}
        </div>
      </div>
      <div className="notice">
        <span className="dot" />
        <strong>{isPaused ? "Publishing is paused" : "Queue is active"}</strong>
        <span>
          Requests already accepted by Instagram or Buffer cannot be recalled by
          pausing. Manage handed-off posts in the publishing provider.
        </span>
      </div>
      <section className="panel">
        <h2>Scheduled content</h2>
        {list.length ? (
          list.map((s) => (
            <div className="draft-row" key={s.id}>
              <div>
                <Link href={`/drafts/${s.draft_id}`}>
                  <h3>{s.topic}</h3>
                </Link>
                <small>
                  {new Date(s.scheduled_at)
                    .toISOString()
                    .replace("T", " ")
                    .slice(0, 16)}{" "}
                  UTC
                </small>
              </div>
              <span className="status-pill">
                {s.status.replaceAll("_", " ")}
              </span>
              {["scheduled", "preparing"].includes(s.status) ? (
                <form action={cancelScheduled}>
                  <input type="hidden" name="id" value={s.id} />
                  <button className="text-button">Cancel</button>
                </form>
              ) : null}
            </div>
          ))
        ) : (
          <p>No scheduled posts yet.</p>
        )}
      </section>
      <section className="panel spaced">
        <h2>Worker activity</h2>
        {jobs.map((j) => (
          <div className="draft-row" key={j.id}>
            <span>{j.type}</span>
            <span>{j.status}</span>
            {j.error ? <small>{j.error}</small> : null}
          </div>
        ))}
        {!jobs.length ? <p>No jobs yet.</p> : null}
      </section>
    </Shell>
  );
}
