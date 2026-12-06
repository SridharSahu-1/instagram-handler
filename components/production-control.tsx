import { VisualReview, visualReviewContext } from "./visual-review";
import { missingVisuals } from "@/lib/media/visual-policy";
import Link from "next/link";
import { accounts } from "@/lib/instagram/accounts";
import type { Idea } from "@/lib/content/generate";
import { RenderProduction } from "./render-production";
import { GenerateContent } from "./generate-content";
import { database } from "@/lib/db";
export async function ProductionControl({ idea }: { idea: Idea }) {
  if (idea.state === "produced" && typeof idea.brief.draftId === "string")
    return (
      <p className="spaced">
        <Link className="button primary" href={`/drafts/${idea.brief.draftId}`}>
          Review finished content ↗
        </Link>
      </p>
    );
  if (idea.state === "producing") {
    const jobId = (
      idea.brief.automaticGeneration as { jobId?: string } | undefined
    )?.jobId;
    return jobId ? (
      <GenerateContent
        topic={idea.topic}
        format={idea.format}
        ideaId={idea.id}
        jobId={jobId}
        accounts={[]}
      />
    ) : (
      <RenderProduction ideaId={idea.id} queued />
    );
  }
  if (!["concept_review", "concept_selected"].includes(idea.state)) return null;
  const list = await accounts();
  const context = idea.mock ? undefined : await visualReviewContext();
  const waiting =
    idea.state === "concept_selected" &&
    !idea.mock &&
    (!context?.brand || missingVisuals(idea, context.brand).length > 0);
  const automaticJobId = (
    idea.brief.automaticGeneration as { jobId?: string } | undefined
  )?.jobId;
  const [automaticJob] = automaticJobId
    ? await (
        await database()
      ).query<{ id: string; status: string; error: string | null }>(
        "SELECT id,status,error FROM jobs WHERE id=$1 AND type='automatic'",
        [automaticJobId],
      )
    : [];
  return (
    <>
      <GenerateContent
        topic={idea.topic}
        format={idea.format}
        ideaId={idea.id}
        accounts={list
          .filter((a) => a.state === "connected")
          .map((a) => ({ id: a.id, username: a.username }))}
        jobId={
          automaticJob && ["queued", "running"].includes(automaticJob.status)
            ? automaticJob.id
            : undefined
        }
      />
      {automaticJob?.status === "failed" ? (
        <p className="error">{automaticJob.error}</p>
      ) : null}
      {idea.state === "concept_selected" ? (
        <details>
          <summary>Optional: upload or choose visuals yourself</summary>
          <VisualReview idea={idea} />
          {list.length ? (
            <RenderProduction
              ideaId={idea.id}
              waiting={waiting}
              accounts={list.map((a) => ({
                id: a.id,
                username: a.username,
                label: a.provider === "buffer" ? "Buffer" : a.mode,
              }))}
            />
          ) : (
            <p>
              <Link href="/settings">
                Connect an account to render this concept ↗
              </Link>
            </p>
          )}
        </details>
      ) : null}
    </>
  );
}
