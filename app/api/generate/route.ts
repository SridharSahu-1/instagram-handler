import { cookies } from "next/headers";
import { z } from "zod";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { automaticInput, queueAutomatic } from "@/lib/content/automatic";
import { runOne } from "@/lib/jobs/runner";
import { paused } from "@/lib/content/drafts";
import type { Idea } from "@/lib/content/generate";
import {
  initializeMediaRuntime,
  withRenderDeadline,
} from "@/lib/media/runtime";
import { getBrand } from "@/lib/content/brand";
import { missingVisuals, visualUnits } from "@/lib/media/visual-policy";
export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";
const schema = z.discriminatedUnion("mode", [
  automaticInput.extend({ mode: z.literal("start") }).strict(),
  z.object({ mode: z.literal("continue"), jobId: z.uuid() }).strict(),
]);
export async function POST(request: Request) {
  if (!(await verifySession((await cookies()).get(SESSION_COOKIE)?.value)))
    return Response.json({ error: "Owner login required" }, { status: 401 });
  const url = new URL(request.url),
    host = request.headers.get("host") ?? url.host;
  const protocol =
    request.headers.get("x-forwarded-proto") ?? url.protocol.slice(0, -1);
  if (request.headers.get("origin") !== `${protocol}://${host}`)
    return Response.json(
      { error: "Same-origin request required" },
      { status: 403 },
    );
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json(
      { error: "Invalid generation request" },
      { status: 400 },
    );
  try {
    const db = await database(),
      input = parsed.data;
    const jobId =
      input.mode === "start" ? await queueAutomatic(db, input) : input.jobId;
    const [before] = await db.query(
      "SELECT id FROM jobs WHERE id=$1 AND type='automatic'",
      [jobId],
    );
    if (!before)
      return Response.json(
        { error: "Generation job not found" },
        { status: 404 },
      );
    if (await paused(db)) return Response.json({ jobId, status: "paused" });
    initializeMediaRuntime();
    await withRenderDeadline(260000, () => runOne(db, ["automatic"], jobId));
    const [job] = await db.query<{
      status: string;
      error: string | null;
      payload: { ideaId?: string };
      due_at: Date;
    }>("SELECT status,error,payload,due_at FROM jobs WHERE id=$1", [jobId]);
    const idea = job.payload.ideaId
      ? (
          await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
            job.payload.ideaId,
          ])
        )[0]
      : undefined;
    const brand = idea ? await getBrand(db) : undefined;
    const remaining =
      idea && brand && !idea.mock ? missingVisuals(idea, brand).length : 0;
    const total = idea && brand ? visualUnits(idea, brand).length : 0;
    const retryAfterMs =
      job.status === "queued"
        ? Math.max(0, new Date(job.due_at).getTime() - Date.now())
        : 0;
    return Response.json(
      {
        jobId,
        status: job.status,
        retryAfterMs,
        error: job.status === "failed" ? job.error : null,
        ideaId: idea?.id,
        draftId: idea?.brief.draftId,
        readyToRender: Boolean(
          idea && ["producing", "produced"].includes(idea.state),
        ),
        message:
          job.status === "failed"
            ? "Generation stopped. Your saved concept is available to retry."
            : retryAfterMs > 1000
              ? idea
                ? `Waiting for free provider capacity: ${total - remaining}/${total} visuals ready. Your work is saved.`
                : "Waiting for free AI capacity. Your research is saved and generation will resume automatically."
              : !idea
                ? "Researching and writing your content…"
                : remaining
                  ? `Preparing and checking visuals: ${total - remaining}/${total} ready…`
                  : "Visuals ready. Preparing your finished content…",
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error(
      "Automatic generation request failed before job execution or while reading status",
    );
    return Response.json(
      {
        error:
          error instanceof Error
            ? error.message
            : "Could not start generation. Check Operations.",
      },
      { status: 400 },
    );
  }
}
