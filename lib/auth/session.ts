import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "../env";
import { deploymentIssues } from "../deployment";
export const SESSION_COOKIE = "ih_session";
export async function createSession(secret = env().SESSION_SECRET) {
  return new SignJWT({ role: "owner" })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("owner")
    .setIssuer("instagram-handler")
    .setAudience("dashboard")
    .setIssuedAt()
    .setExpirationTime("12h")
    .sign(new TextEncoder().encode(secret));
}
export async function verifySession(
  token: string | undefined,
  secret = env().SESSION_SECRET,
) {
  if (!token) return false;
  try {
    const { payload } = await jwtVerify(
      token,
      new TextEncoder().encode(secret),
      {
        algorithms: ["HS256"],
        issuer: "instagram-handler",
        audience: "dashboard",
        subject: "owner",
      },
    );
    return payload.role === "owner";
  } catch {
    return false;
  }
}
export async function requireOwner() {
  if (deploymentIssues().length) redirect("/setup");
  if (!(await verifySession((await cookies()).get(SESSION_COOKIE)?.value)))
    redirect("/login");
}
export function cookieOptions() {
  return {
    httpOnly: true,
    secure: env().NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge: 43200,
  };
}
