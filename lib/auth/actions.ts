"use server";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { deploymentIssues } from "../deployment";
import { authenticateOwner } from "./owner-login";
import { cookieOptions, createSession, SESSION_COOKIE } from "./session";

export async function login(form: FormData) {
  if (deploymentIssues().length) redirect("/setup");
  const error = await authenticateOwner(form);
  if (error) redirect(`/login?error=${error}`);
  (await cookies()).set(SESSION_COOKIE, await createSession(), cookieOptions());
  redirect("/");
}
export async function logout() {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}
