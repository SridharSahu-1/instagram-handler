import { randomBytes, createHash } from "node:crypto";
import { database } from "../db";
import { seal, unseal } from "../crypto";
import { env } from "../env";
import {
  authorizationUrl,
  exchangeCode,
  graph,
  metaRequest,
  REQUIRED_SCOPES,
  type Token,
} from "./client";

export type Account = {
  id: string;
  username: string;
  mode: string;
  provider: "instagram" | "buffer";
  scopes: string[];
  capabilities: Record<string, unknown>;
  state: string;
  token_expires_at: Date | null;
};
export async function accounts() {
  return (await database()).query<Account>(
    "SELECT id,username,mode,provider,scopes,capabilities,state,token_expires_at FROM accounts ORDER BY updated_at DESC",
  );
}
export async function connectMock() {
  if (env().PROVIDER_MODE !== "mock" || env().NODE_ENV === "production")
    throw new Error("Mock accounts are disabled");
  await (
    await database()
  ).query(
    `INSERT INTO accounts(id,username,mode,scopes,capabilities) VALUES ('mock-owner','your_studio','mock',$1::jsonb,$2::jsonb)
    ON CONFLICT(id) DO UPDATE SET updated_at=now(),state='connected'`,
    [
      JSON.stringify(REQUIRED_SCOPES),
      JSON.stringify({
        publishing: "simulated",
        insights: "fixtures",
        liveVerified: false,
      }),
    ],
  );
}
export async function beginOAuth() {
  const state = randomBytes(32).toString("base64url");
  const url = authorizationUrl(state);
  await (
    await database()
  ).query(
    "INSERT INTO oauth_states(state_hash,expires_at) VALUES ($1,now()+interval '10 minutes')",
    [createHash("sha256").update(state).digest("hex")],
  );
  return { state, url };
}
export async function finishOAuth(state: string, code: string) {
  const db = await database();
  const consumed = await db.query(
    "DELETE FROM oauth_states WHERE state_hash=$1 AND expires_at>now() RETURNING state_hash",
    [createHash("sha256").update(state).digest("hex")],
  );
  if (consumed.length !== 1)
    throw new Error("OAuth state expired or already used");
  const token = await exchangeCode(code);
  const user = await graph<{ id: string; username: string }>(
    "me",
    token.access_token,
    { fields: "id,username" },
  );
  const missing = REQUIRED_SCOPES.filter((s) => !token.scopes.includes(s));
  await db.query(
    `INSERT INTO accounts(id,username,mode,scopes,token_encrypted,token_issued_at,token_expires_at,state,capabilities)
    VALUES ($1,$2,'live',$3::jsonb,$4,now(),$5,$6,$7::jsonb)
    ON CONFLICT(id) DO UPDATE SET username=excluded.username, scopes=excluded.scopes,token_encrypted=excluded.token_encrypted,
    token_issued_at=now(),token_expires_at=excluded.token_expires_at,state=excluded.state,capabilities=excluded.capabilities,updated_at=now()`,
    [
      user.id,
      user.username,
      JSON.stringify(token.scopes),
      seal(token.access_token),
      new Date(Date.now() + token.expires_in * 1000),
      missing.length ? "missing_permissions" : "connected",
      JSON.stringify({ missingScopes: missing, liveVerified: false }),
    ],
  );
}
export async function accountToken(id: string) {
  const [row] = await (
    await database()
  ).query<{
    token_encrypted: string;
    token_expires_at: Date;
    mode: string;
    state: string;
  }>(
    "SELECT token_encrypted,token_expires_at,mode,state FROM accounts WHERE id=$1",
    [id],
  );
  if (
    !row ||
    row.mode !== "live" ||
    row.state !== "connected" ||
    !row.token_encrypted ||
    new Date(row.token_expires_at).getTime() <= Date.now()
  )
    throw new Error("Reconnect the Instagram account");
  return unseal(row.token_encrypted);
}
export async function probeAccount(id: string) {
  const token = await accountToken(id);
  const limit = await graph<{ data: unknown[] }>(
    `${id}/content_publishing_limit`,
    token,
    { fields: "quota_usage,config" },
  );
  const capabilities = {
    checkedAt: new Date().toISOString(),
    publishingLimit: limit.data,
    liveVerified: false,
    note: "Read-only probe passed. Publication and media insights still require an authorized test post.",
  };
  await (
    await database()
  ).query(
    "UPDATE accounts SET capabilities=$2::jsonb,updated_at=now() WHERE id=$1",
    [id, JSON.stringify(capabilities)],
  );
  return capabilities;
}
export async function refreshAccount(id: string) {
  const db = await database();
  const [row] = await db.query<{ token_issued_at: Date }>(
    "SELECT token_issued_at FROM accounts WHERE id=$1",
    [id],
  );
  if (!row || Date.now() - new Date(row.token_issued_at).getTime() < 86400000)
    throw new Error("Token must be at least 24 hours old before refresh");
  const token = await accountToken(id);
  const u = new URL("https://graph.instagram.com/refresh_access_token");
  u.search = new URLSearchParams({
    grant_type: "ig_refresh_token",
    access_token: token,
  }).toString();
  const fresh = await metaRequest<Token>(u);
  if (!fresh.access_token || !(fresh.expires_in > 0))
    throw new Error("Invalid refresh response");
  await db.query(
    "UPDATE accounts SET token_encrypted=$2,token_issued_at=now(),token_expires_at=$3,updated_at=now() WHERE id=$1",
    [
      id,
      seal(fresh.access_token),
      new Date(Date.now() + fresh.expires_in * 1000),
    ],
  );
}
