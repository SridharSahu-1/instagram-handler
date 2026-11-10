"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { env } from "../env";
import { passwordMatches } from "../crypto";
import { deploymentIssues } from "../deployment";
import { database } from "../db";
import { cookieOptions, createSession, SESSION_COOKIE } from "./session";

export async function login(form: FormData) {
  if (deploymentIssues().length) redirect("/setup");
  const db = await database();
  const [rate] = await db.query<{
    attempts: number;
  }>(`INSERT INTO login_attempts(key,attempts,reset_at) VALUES ('owner',1,now()+interval '15 minutes')
    ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN login_attempts.reset_at<now() THEN 1 ELSE login_attempts.attempts+1 END,
    reset_at=CASE WHEN login_attempts.reset_at<now() THEN now()+interval '15 minutes' ELSE login_attempts.reset_at END RETURNING attempts`);
  if (rate.attempts > 10) redirect("/login?error=limited");
  if (
    !passwordMatches(String(form.get("password") ?? ""), env().OWNER_PASSWORD)
  )
    redirect("/login?error=invalid");
  await db.query("DELETE FROM login_attempts WHERE key='owner'");
  (await cookies()).set(SESSION_COOKIE, await createSession(), cookieOptions());
  redirect("/");
}
export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
