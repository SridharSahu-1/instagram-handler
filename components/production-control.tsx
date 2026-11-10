import Link from "next/link";
import { accounts } from "@/lib/instagram/accounts";
import type { Idea } from "@/lib/content/generate";
import { produceConcept } from "@/app/ideas/produce-action";
export async function ProductionControl({ idea }: { idea: Idea }) {
  if (idea.state === "produced" && typeof idea.brief.draftId === "string")
    return (
      <p className="spaced">
        <Link className="button primary" href={`/drafts/${idea.brief.draftId}`}>
          Review finished content ↗
        </Link>
      </p>
    );
  if (idea.state === "producing")
    return (
      <p className="notice spaced">
        Production queued or running. Check worker activity in the calendar.
      </p>
    );
  if (idea.state !== "concept_selected") return null;
  const list = await accounts();
  return list.length ? (
    <form action={produceConcept} className="actions spaced">
      <input type="hidden" name="id" value={idea.id} />
      <label>
        Publish to
        <select name="account">
          {list.map((a) => (
            <option key={a.id} value={a.id}>
              @{a.username} ({a.provider === "buffer" ? "Buffer" : a.mode})
            </option>
          ))}
        </select>
      </label>
      <button className="button primary">Render selected concept ↗</button>
      <small>The finished media will need your final approval.</small>
    </form>
  ) : (
    <p>
      <Link href="/settings">Connect an account to render this concept ↗</Link>
    </p>
  );
}
