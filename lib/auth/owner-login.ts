import { env } from "../env";
import { passwordMatches } from "../crypto";
import { database } from "../db";

// Shared by the stable HTTP endpoint and legacy Server Action forms.
export async function authenticateOwner(form: FormData) {
  const db = await database();
  const [rate] = await db.query<{ attempts: number }>(
    `INSERT INTO login_attempts(key,attempts,reset_at) VALUES ('owner',1,now()+interval '15 minutes')
    ON CONFLICT(key) DO UPDATE SET attempts=CASE WHEN login_attempts.reset_at<now() THEN 1 ELSE login_attempts.attempts+1 END,
    reset_at=CASE WHEN login_attempts.reset_at<now() THEN now()+interval '15 minutes' ELSE login_attempts.reset_at END RETURNING attempts`,
  );
  if (rate.attempts > 10) return "limited" as const;
  const password = form.get("password");
  if (
    typeof password !== "string" ||
    !passwordMatches(password, env().OWNER_PASSWORD)
  )
    return "invalid" as const;
  await db.query("DELETE FROM login_attempts WHERE key='owner'");
  return null;
}
