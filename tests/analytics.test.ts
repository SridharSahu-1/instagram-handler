import {
  beforeAll,
  beforeEach,
  afterAll,
  afterEach,
  describe,
  it,
  expect,
  vi,
} from "vitest";
import { randomUUID } from "node:crypto";
import { connect, migrate, type Database } from "../lib/db";
import {
  normalizeMetrics,
  engagementRates,
  collectMetrics,
  ensureMetricJobs,
} from "../lib/instagram/insights";
import { summarize, type Observation } from "../lib/learning/reporting";
import { seal } from "../lib/crypto";
import { overview } from "../lib/queries";
let db: Database;
const secret = "analytics-test-key-at-least-32-characters";
async function realMedia(simulated = false) {
  await db.query(
    "INSERT INTO accounts(id,username,mode,token_encrypted,token_expires_at) VALUES('account','studio','live',$1,now()+interval '1 day')",
    [seal("token", secret)],
  );
  const draft = randomUUID(),
    schedule = randomUUID(),
    id = randomUUID();
  await db.query(
    "INSERT INTO drafts(id,topic,format,account_id,revision_hash) VALUES($1,'Original demo','reel','account','hash')",
    [draft],
  );
  await db.query(
    "INSERT INTO scheduled_posts(id,draft_id,revision,revision_hash,scheduled_at,status) VALUES($1,$2,1,'hash',now()-interval '72 hours','published')",
    [schedule, draft],
  );
  await db.query(
    "INSERT INTO published_media(id,scheduled_id,draft_id,remote_id,simulated,published_at) VALUES($1,$2,$3,'remote-media',$4,now()-interval '72 hours')",
    [id, schedule, draft, simulated],
  );
  return id;
}
describe("truthful analytics", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
  });
  beforeEach(async () => {
    vi.stubEnv("SESSION_SECRET", secret);
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", secret);
    vi.stubEnv("OWNER_PASSWORD", "test-password-123");
    vi.stubEnv("PROVIDER_MODE", "live");
    await db.exec(
      "TRUNCATE accounts,drafts,scheduled_posts,published_media,metric_snapshots,learning_evaluations,jobs CASCADE",
    );
    (globalThis as unknown as { instagramDb: Promise<Database> }).instagramDb =
      Promise.resolve(db);
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    delete (globalThis as unknown as { instagramDb?: Promise<Database> })
      .instagramDb;
    await db.close();
  });
  it("distinguishes missing, zero, invalid values and rates with no denominator", () => {
    const m = normalizeMetrics([
      { name: "views", values: [{ value: 0 }] },
      { name: "reach", total_value: { value: 100 } },
      { name: "shares", values: [{ value: 4 }] },
      { name: "likes", values: [{ value: -5 }] },
    ]);
    expect(m.views).toBe(0);
    expect(m.likes).toBeNull();
    expect(m.saves).toBeNull();
    expect(engagementRates(m).shares).toBe(0.04);
    expect(engagementRates({ ...m, reach: null }).shares).toBeNull();
    expect(engagementRates({ ...m, reach: 0 }).shares).toBeNull();
  });
  it("upserts cumulative snapshots instead of adding or duplicating them", async () => {
    const id = await realMedia();
    let views = 100;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (input: URL) => {
        const metric = input.searchParams.get("metric");
        return Response.json({
          data:
            metric === "saved"
              ? []
              : [
                  {
                    name: metric,
                    values: [{ value: metric === "views" ? views : 10 }],
                  },
                ],
        });
      }),
    );
    await collectMetrics(db, id, "72h");
    views = 140;
    await collectMetrics(db, id, "72h");
    const rows = await db.query<{
      metrics: { views: number; saves: null };
      unavailable: Record<string, string>;
    }>("SELECT * FROM metric_snapshots WHERE media_id=$1", [id]);
    expect(rows).toHaveLength(1);
    expect(rows[0].metrics.views).toBe(140);
    expect(rows[0].metrics.saves).toBeNull();
    expect(rows[0].unavailable.saved).toBeTruthy();
    await ensureMetricJobs(db);
    await ensureMetricJobs(db);
    expect(
      await db.query("SELECT id FROM jobs WHERE type='metrics'"),
    ).toHaveLength(5);
  });
  it("never creates audience measurements for simulated posts", async () => {
    const id = await realMedia(true);
    const remote = vi.fn();
    vi.stubGlobal("fetch", remote);
    await collectMetrics(db, id, "72h");
    await ensureMetricJobs(db);
    expect(await db.query("SELECT * FROM metric_snapshots")).toHaveLength(0);
    expect(await db.query("SELECT * FROM jobs")).toHaveLength(0);
    expect(remote).not.toHaveBeenCalled();
    const summary = await overview(db);
    expect(Number(summary.real_posts)).toBe(0);
    expect(summary.views).toBeNull();
  });
  it("marks a revoked token as reconnect-required instead of treating every metric as empty", async () => {
    const id = await realMedia();
    vi.stubGlobal(
      "fetch",
      vi
        .fn()
        .mockResolvedValue(
          Response.json(
            { error: { code: 190, message: "sensitive upstream message" } },
            { status: 400 },
          ),
        ),
    );
    await expect(collectMetrics(db, id, "72h")).rejects.toThrow(/Reconnect/);
    const [row] = await db.query<{ state: string }>(
      "SELECT state FROM accounts",
    );
    expect(row.state).toBe("needs_reconnect");
  });
  it("keeps formats, paid/trial cohorts, and post-age windows separate", () => {
    const m = normalizeMetrics([{ name: "reach", values: [{ value: 100 }] }]);
    const base: Observation = {
      id: "1",
      topic: "Example",
      format: "reel",
      published_at: new Date(),
      checkpoint: "72h",
      metrics: m,
      brief: {},
      age_hours: 72,
      manifest: [],
    };
    const summary = summarize([
      base,
      {
        ...base,
        id: "2",
        brief: { paid: true },
        metrics: { ...m, reach: 99999 },
      },
      { ...base, id: "3", age_hours: 200 },
      { ...base, id: "4", format: "image", metrics: { ...m, reach: 10 } },
    ]);
    expect(summary.find((s) => s.format === "reel")).toMatchObject({
      sample: 1,
      medianReach: 100,
    });
    expect(summary.find((s) => s.format === "image")).toMatchObject({
      sample: 1,
      medianReach: 10,
    });
  });
});
