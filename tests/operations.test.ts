import { describe, it, expect, vi, afterEach } from "vitest";
import { PGlite } from "@electric-sql/pglite";
import {
  signedObjectRequest,
  putObject,
  getObject,
  type StorageConfig,
} from "../lib/media/object-storage";
import { parseEnv } from "../lib/env";
import { migrate, type Database } from "../lib/db";
import { runOne, transientError } from "../lib/jobs/runner";
const config: StorageConfig = {
  endpoint: "https://objects.example.com",
  bucket: "studio",
  region: "auto",
  accessKey: "test-key",
  secretKey: "test-secret",
};
describe("operations and storage", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
  });
  it("signs deterministic object requests, binds the body, and rejects path traversal", () => {
    const key = "11111111-1111-4111-8111-111111111111",
      now = new Date("2026-11-08T12:00:00Z");
    const request = signedObjectRequest(
      config,
      "PUT",
      key,
      Buffer.from("image"),
      "image/jpeg",
      now,
    );
    expect(request.url.pathname).toBe(`/studio/${key}`);
    expect(request.headers["x-amz-date"]).toBe("20261108T120000Z");
    expect(request.headers.authorization).toContain(
      "20261108/auto/s3/aws4_request",
    );
    expect(request.headers.authorization).toContain(
      "SignedHeaders=content-type;host;x-amz-content-sha256;x-amz-date",
    );
    expect(request.headers.authorization).not.toEqual(
      signedObjectRequest(
        config,
        "PUT",
        key,
        Buffer.from("changed"),
        "image/jpeg",
        now,
      ).headers.authorization,
    );
    expect(() => signedObjectRequest(config, "GET", "../../secret")).toThrow(
      /Invalid object key/,
    );
  });
  it("uses authenticated object requests without exposing credentials in errors", async () => {
    vi.stubEnv("S3_ENDPOINT", config.endpoint);
    vi.stubEnv("S3_BUCKET", config.bucket);
    vi.stubEnv("S3_ACCESS_KEY", config.accessKey);
    vi.stubEnv("S3_SECRET_KEY", config.secretKey);
    const mock = vi
      .fn()
      .mockResolvedValueOnce(new Response(null, { status: 200 }))
      .mockResolvedValueOnce(new Response("bytes", { status: 200 }))
      .mockRejectedValueOnce(new Error("test-secret URL failure"));
    vi.stubGlobal("fetch", mock);
    const key = "11111111-1111-4111-8111-111111111111";
    await putObject(key, Buffer.from("bytes"), "image/jpeg");
    expect((await getObject(key)).toString()).toBe("bytes");
    await expect(getObject(key)).rejects.toThrow("Object download failed");
  });
  it("rejects ephemeral storage in production", () => {
    expect(() =>
      parseEnv({
        NODE_ENV: "production",
        PROVIDER_MODE: "live",
        APP_URL: "https://studio.example.com",
        DATABASE_URL: "postgres://example",
        SESSION_SECRET: "a".repeat(40),
        TOKEN_ENCRYPTION_KEY: "b".repeat(40),
        OWNER_PASSWORD: "long-owner-password",
      }),
    ).toThrow(/durable/);
  });
  it("restores an actual embedded Postgres backup including pending work", async () => {
    const adapter = (
      client: Pick<PGlite, "query" | "exec" | "transaction">,
    ): Database => ({
      query: async <T>(text: string, params: unknown[] = []) =>
        (await client.query<T>(text, params)).rows,
      exec: async (text) => {
        await client.exec(text);
      },
      close: async () => {},
      transaction: (fn) =>
        client.transaction(async (tx) =>
          fn({
            query: async <T>(text: string, params: unknown[] = []) =>
              (await tx.query<T>(text, params)).rows,
            exec: async (text) => {
              await tx.exec(text);
            },
            close: async () => {},
            transaction: async () => {
              throw new Error("Nested transactions are not supported");
            },
          }),
        ),
    });
    const original = new PGlite();
    await original.waitReady;
    await migrate(adapter(original));
    await original.exec(`INSERT INTO accounts(id,username,mode) VALUES('restore-account','studio','mock');
      INSERT INTO drafts(id,topic,format,account_id,revision_hash,state) VALUES('restore-draft','A pending publication','image','restore-account','hash','needs_reconciliation');
      INSERT INTO scheduled_posts(id,draft_id,revision,revision_hash,scheduled_at,status) VALUES('restore-schedule','restore-draft',1,'hash',now(),'needs_reconciliation');
      INSERT INTO publish_attempts(id,scheduled_id,state,container_ids) VALUES('restore-attempt','restore-schedule','publishing','["known-container"]');
      INSERT INTO jobs(id,type,payload,dedupe_key,status,lease_token,lease_until) VALUES('restore-job','publish','{"scheduledId":"restore-schedule"}','restore-job','running','old-worker',now()-interval '1 hour');`);
    const backup = await original.dumpDataDir();
    await original.close();
    const restored = new PGlite({ loadDataDir: backup });
    await restored.waitReady;
    try {
      const remote = vi.fn();
      vi.stubGlobal("fetch", remote);
      await runOne(adapter(restored));
      const result = await restored.query<{ status: string }>(
        "SELECT status FROM scheduled_posts WHERE id='restore-schedule'",
      );
      expect(result.rows[0].status).toBe("needs_reconciliation");
      const job = await restored.query<{ status: string }>(
        "SELECT status FROM jobs WHERE id='restore-job'",
      );
      expect(job.rows[0].status).toBe("completed");
      expect(remote).not.toHaveBeenCalled();
    } finally {
      await restored.close();
    }
  }, 60000);
  it("retries only network timeouts and dropped connections as transient", () => {
    expect(transientError(new TypeError("fetch failed"))).toBe(true);
    expect(transientError(new DOMException("timed out", "TimeoutError"))).toBe(
      true,
    );
    expect(transientError(new DOMException("aborted", "AbortError"))).toBe(
      true,
    );
    expect(transientError(new TypeError("Cannot read properties"))).toBe(false);
    expect(
      transientError(new Error("Choose a concept before production")),
    ).toBe(false);
    expect(transientError("fetch failed")).toBe(false);
  });
});
