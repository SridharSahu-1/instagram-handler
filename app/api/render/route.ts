import { cookies } from "next/headers";
import { z } from "zod";
import { SESSION_COOKIE, verifySession } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { renderQueuedIdea } from "@/lib/jobs/render";
import { checkCloudRender, RenderCheckError } from "@/lib/media/render-check";

export const runtime = "nodejs";
export const maxDuration = 300;
export const dynamic = "force-dynamic";
const inputSchema = z.discriminatedUnion("mode", [
  z.object({ mode: z.literal("render"), ideaId: z.uuid() }).strict(),
  z.object({ mode: z.literal("check") }).strict(),
]);
export async function POST(request: Request) {
  if (!(await verifySession((await cookies()).get(SESSION_COOKIE)?.value)))
    return Response.json({ error: "Owner login required" }, { status: 401 });
  // Next can reconstruct an internal localhost URL; the Host header identifies
  // the browser-facing host (and cannot be set by cross-origin browser code).
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const protocol =
    request.headers.get("x-forwarded-proto") ?? url.protocol.slice(0, -1);
  if (request.headers.get("origin") !== `${protocol}://${host}`)
    return Response.json(
      { error: "Same-origin request required" },
      { status: 403 },
    );
  const parsed = inputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success)
    return Response.json({ error: "Invalid render request" }, { status: 400 });
  try {
    const db = await database();
    const result =
      parsed.data.mode === "check"
        ? await checkCloudRender(db)
        : await renderQueuedIdea(db, parsed.data.ideaId);
    return Response.json(result, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    if (error instanceof RenderCheckError) {
      console.error("Vercel render infrastructure check failed", {
        stage: error.stage,
        detail: error.message,
      });
      return Response.json(
        { error: error.message, stage: error.stage },
        { status: 500 },
      );
    }
    console.error(
      "Vercel render request failed; inspect the production job and provider ledger",
    );
    return Response.json(
      {
        error: "Rendering could not finish. Check Operations before retrying.",
      },
      { status: 500 },
    );
  }
}
