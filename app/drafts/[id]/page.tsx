import { notFound } from "next/navigation";
import Image from "next/image";
import { Shell } from "@/components/shell";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import type { StockPhoto } from "@/lib/media/stock-search";
import { type Draft } from "@/lib/content/drafts";
import { saveCaption, scheduleDraft } from "../actions";
export const dynamic = "force-dynamic";
export default async function DraftPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  await requireOwner();
  const { id } = await params;
  const [draft] = await (
    await database()
  ).query<Draft>("SELECT * FROM drafts WHERE id=$1", [id]);
  if (!draft) notFound();
  const mediaCredits =
    (draft.brief?.mediaCredits as StockPhoto[] | undefined) ?? [];
  const editable = [
    "final_review",
    "scheduled",
    "canceled",
    "missed",
    "failed",
  ].includes(draft.state);
  return (
    <Shell active="drafts">
      <div className="page-heading">
        <div>
          <span className="eyebrow">
            FINAL REVIEW / REVISION {draft.revision}
          </span>
          <h1>{draft.topic}</h1>
          <p>
            {draft.format} · {draft.state.replaceAll("_", " ")}
          </p>
        </div>
      </div>
      <div className="two-column">
        <section className="panel">
          <h2>Final media</h2>
          <div className="media-grid">
            {draft.manifest.map((asset, i) =>
              draft.format === "reel" ? (
                <video
                  className="media-preview"
                  controls
                  preload="metadata"
                  key={asset}
                  src={`/api/media/${asset}`}
                />
              ) : (
                <a
                  key={asset}
                  href={`/api/media/${asset}`}
                  target="_blank"
                  rel="noreferrer"
                >
                  <Image
                    unoptimized
                    width={1080}
                    height={1350}
                    className="media-preview"
                    src={`/api/media/${asset}`}
                    alt={`Final slide ${i + 1}`}
                  />
                </a>
              ),
            )}
          </div>
          {mediaCredits.length ? (
            <details>
              <summary>Visual sources and credits</summary>
              <ul>
                {mediaCredits.map((source) => (
                  <li key={source.sourceUrl}>
                    <a href={source.sourceUrl}>{source.title}</a> by{" "}
                    {source.creator} ·{" "}
                    <a href={source.licenseUrl}>{source.license}</a>
                  </li>
                ))}
              </ul>
            </details>
          ) : null}
        </section>
        <section className="panel">
          <h2>Caption & approval</h2>
          <form action={saveCaption} className="stack">
            <input type="hidden" name="id" value={id} />
            <input type="hidden" name="revision" value={draft.revision} />
            <label>
              Caption
              <textarea
                name="caption"
                defaultValue={draft.caption}
                maxLength={2200}
                disabled={!editable}
              />
            </label>
            {editable ? (
              <button className="button secondary">
                Save as a new revision
              </button>
            ) : null}
          </form>
          {draft.state === "final_review" ? (
            <form action={scheduleDraft} className="stack approval-form">
              <input type="hidden" name="id" value={id} />
              <input type="hidden" name="revision" value={draft.revision} />
              <input type="hidden" name="hash" value={draft.revision_hash} />
              <label>
                Publishing time (UTC)
                <input name="when" type="datetime-local" />
              </label>
              <p className="muted">
                Leave blank for the next worker run. Approval applies to this
                exact caption and media revision.
              </p>
              <button className="button primary">Approve & schedule ↗</button>
            </form>
          ) : (
            <p className="muted">
              Editing scheduled content requires a new approval. Simulation
              results never count as public Instagram posts.
            </p>
          )}
        </section>
      </div>
    </Shell>
  );
}
