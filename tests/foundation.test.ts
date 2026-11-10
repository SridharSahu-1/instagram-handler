import { describe, it, expect, afterEach, vi } from "vitest";
import { seal, unseal, passwordMatches } from "../lib/crypto";
import { parseEnv } from "../lib/env";
import { createSession, verifySession } from "../lib/auth/session";
import { connect, migrate, type Database } from "../lib/db";
import {
  exchangeCode,
  metaRequest,
  InstagramError,
} from "../lib/instagram/client";
const secret = "test-secret-with-at-least-32-characters";
const base = {
  SESSION_SECRET: secret,
  TOKEN_ENCRYPTION_KEY: secret,
  OWNER_PASSWORD: "testing-password",
};
describe("foundation", () => {
  let db: Database | undefined;
  afterEach(async () => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    await db?.close();
    db = undefined;
  });
  it("rejects unsafe production configuration and missing secrets", () => {
    expect(() => parseEnv({})).toThrow();
    expect(() => parseEnv({ ...base, NODE_ENV: "production" })).toThrow(
      /Production/,
    );
    expect(parseEnv(base).DRY_RUN).toBe("1");
  });
  it("encrypts credentials with authenticated encryption", () => {
    const value = seal("private-access-token", secret);
    expect(value).not.toContain("private");
    expect(unseal(value, secret)).toBe("private-access-token");
    expect(() => unseal(value, "other-secret")).toThrow();
    expect(() => unseal(value.slice(0, -3) + "bad", secret)).toThrow();
  });
  it("rejects incorrect passwords, signed-session tampering and wrong signing key", async () => {
    expect(passwordMatches("wrong", "correct-password")).toBe(false);
    expect(passwordMatches("correct-password", "correct-password")).toBe(true);
    const token = await createSession(secret);
    expect(await verifySession(token, secret)).toBe(true);
    expect(await verifySession(token + "tamper", secret)).toBe(false);
    expect(await verifySession(token, secret + "different")).toBe(false);
    expect(await verifySession(undefined, secret)).toBe(false);
  });
  it("applies the migration to real embedded Postgres idempotently", async () => {
    db = await connect("pglite:");
    await migrate(db);
    await migrate(db);
    expect(await db.query("SELECT * FROM accounts")).toEqual([]);
    const rows = await db.query<{ id: string }>("SELECT * FROM migrations");
    expect(rows.filter((r) => r.id === "0000")).toHaveLength(1);
  });
  it("rolls back both schema and ledger when a migration fails, then retries cleanly", async () => {
    db = await connect("pglite:");
    const real = db;
    const interrupted: Database = {
      ...real,
      transaction: (fn) =>
        real.transaction((tx) =>
          fn({
            ...tx,
            exec: async (sql) => {
              await tx.exec(sql);
              if (sql.includes("CREATE TABLE accounts"))
                throw new Error("Interrupted migration");
            },
          }),
        ),
    };
    await expect(migrate(interrupted)).rejects.toThrow("Interrupted migration");
    expect(await real.query("SELECT * FROM migrations")).toEqual([]);
    const [row] = await real.query<{ name: string | null }>(
      "SELECT to_regclass('accounts')::text AS name",
    );
    expect(row.name).toBeNull();
    await migrate(real);
    expect(await real.query("SELECT * FROM accounts")).toEqual([]);
  });
  it("exchanges both documented token envelope formats without exposing credentials", async () => {
    Object.entries(base).forEach(([k, v]) => vi.stubEnv(k, v));
    vi.stubEnv("META_APP_ID", "123");
    vi.stubEnv("META_APP_SECRET", "app-secret");
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(
        Response.json({
          data: [
            {
              access_token: "short",
              user_id: "123",
              permissions: "instagram_business_basic",
            },
          ],
        }),
      )
      .mockResolvedValueOnce(
        Response.json({ access_token: "long", expires_in: 5184000 }),
      );
    vi.stubGlobal("fetch", fetcher);
    const result = await exchangeCode("one-use-code");
    expect(result.id).toBe("123");
    expect(result.access_token).toBe("long");
    expect(result.scopes).toEqual(["instagram_business_basic"]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("redacts remote errors and marks transient failures for bounded retry", async () => {
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          new Response("secret-token-in-response", { status: 503 }),
        ),
    );
    try {
      await metaRequest("https://graph.instagram.com");
      throw new Error("should fail");
    } catch (e) {
      expect(e).toBeInstanceOf(InstagramError);
      expect(String(e)).not.toContain("secret-token");
      expect((e as InstagramError).retryable).toBe(true);
    }
  });
});
