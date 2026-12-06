import { cookies } from "next/headers";
import { authenticateOwner } from "@/lib/auth/owner-login";
import {
  cookieOptions,
  createSession,
  SESSION_COOKIE,
} from "@/lib/auth/session";
import { deploymentIssues } from "@/lib/deployment";

export const runtime = "nodejs";

function redirectAfterPost(location: string) {
  return new Response(null, {
    status: 303,
    headers: { Location: location, "Cache-Control": "no-store" },
  });
}

export async function POST(request: Request) {
  const url = new URL(request.url);
  const host = request.headers.get("host") ?? url.host;
  const protocol =
    request.headers.get("x-forwarded-proto") ?? url.protocol.slice(0, -1);
  if (request.headers.get("origin") !== `${protocol}://${host}`)
    return Response.json(
      { error: "Same-origin request required" },
      { status: 403 },
    );
  if (deploymentIssues().length) return redirectAfterPost("/setup");
  const form = await request.formData().catch(() => null);
  if (!form)
    return Response.json({ error: "Invalid login form" }, { status: 400 });
  const error = await authenticateOwner(form);
  if (error) return redirectAfterPost(`/login?error=${error}`);
  (await cookies()).set(SESSION_COOKIE, await createSession(), cookieOptions());
  return redirectAfterPost("/");
}
