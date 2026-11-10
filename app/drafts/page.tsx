import Link from "next/link";
import { Shell } from "@/components/shell";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { accounts } from "@/lib/instagram/accounts";
import { type Draft } from "@/lib/content/drafts";
import { uploadDraft } from "./actions";
export const dynamic = "force-dynamic";
export default async function Drafts() {
  await requireOwner();
  const [list, connected] = await Promise.all([
    (await database()).query<Draft>(
      "SELECT * FROM drafts ORDER BY created_at DESC LIMIT 50",
    ),
    accounts(),
  ]);
  return (
    <Shell active="drafts">
      <div className="page-heading">
        <div>
          <span className="eyebrow">FROM IDEA TO SOMETHING REAL</span>
          <h1>
            Draft studio<span className="accent">.</span>
          </h1>
          <p>Preview the exact content before it reaches your audience.</p>
        </div>
      </div>
      <div className="two-column">
        <section className="panel">
          <h2>Your drafts</h2>
          {list.length ? (
            list.map((d) => (
              <Link href={`/drafts/${d.id}`} className="draft-row" key={d.id}>
                <div>
                  <h3>{d.topic}</h3>
                  <small>
                    {d.format} · revision {d.revision}
                  </small>
                </div>
                <span className="status-pill">
                  {d.state.replaceAll("_", " ")}
                </span>
              </Link>
            ))
          ) : (
            <p>
              No drafts yet. Upload your first finished asset to test the
              publishing workflow.
            </p>
          )}
        </section>
        <section className="panel">
          <h2>Upload finished content</h2>
          {connected.length ? (
            <form action={uploadDraft} className="stack">
              <label>
                Topic
                <input name="topic" required maxLength={200} />
              </label>
              <label>
                Account
                <select name="account">
                  {connected.map((a) => (
                    <option value={a.id} key={a.id}>
                      @{a.username} ({a.mode})
                    </option>
                  ))}
                </select>
              </label>
              <label>
                Format
                <select name="format">
                  <option value="image">Single image</option>
                  <option value="carousel">Image carousel (2–8 images)</option>
                  <option value="reel">Reel</option>
                </select>
              </label>
              <label>
                Final JPEG images or MP4 video
                <input
                  name="media"
                  type="file"
                  accept="image/jpeg,video/mp4"
                  multiple
                  required
                />
              </label>
              <label>
                Caption
                <textarea name="caption" maxLength={2200} />
              </label>
              <button className="button primary">Create review draft ↗</button>
            </form>
          ) : (
            <p>
              <Link href="/settings">Connect an account first ↗</Link>
            </p>
          )}
        </section>
      </div>
    </Shell>
  );
}
