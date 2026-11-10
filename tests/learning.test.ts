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
import { connect, migrate, type Database } from "../lib/db";
import {
  nextSlot,
  localDate,
  recommendWindow,
  beta,
} from "../lib/learning/timing";
import {
  saveAutomation,
  ensureRecurringJobs,
  planDaily,
  maybeAutopublish,
} from "../lib/learning/automation";
import { saveBrand } from "../lib/content/brand";
import { normalizeMetrics } from "../lib/instagram/insights";
import { evaluate } from "../lib/learning/evaluate";
let db: Database;
describe("account-specific planning", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
  });
  beforeEach(async () => {
    vi.stubEnv(
      "SESSION_SECRET",
      "planning-test-key-with-at-least-32-characters",
    );
    vi.stubEnv(
      "TOKEN_ENCRYPTION_KEY",
      "planning-test-key-with-at-least-32-characters",
    );
    vi.stubEnv("OWNER_PASSWORD", "testing-password");
    vi.stubEnv("PROVIDER_MODE", "mock");
    vi.stubEnv("DRY_RUN", "1");
    await db.exec(
      "TRUNCATE accounts,drafts,ideas,jobs,settings,learning_evaluations CASCADE",
    );
    await db.query(
      "INSERT INTO accounts(id,username,mode) VALUES('account','studio','mock')",
    );
    await saveBrand(db, {
      niche: "Useful developer tools",
      audience: "Developers learning practical examples",
      language: "English",
      timezone: "Asia/Kolkata",
      pillars: ["Original demos", "Workflows"],
    });
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    await db.close();
  });
  it("finds future local slots including half-hour offsets and daylight-saving gaps", () => {
    expect(localDate(new Date("2026-11-08T20:00:00Z"), "Asia/Kolkata")).toBe(
      "2026-11-09",
    );
    expect(
      nextSlot(
        "Asia/Kolkata",
        8,
        new Date("2026-11-08T00:00:00Z"),
      ).toISOString(),
    ).toBe("2026-11-08T02:30:00.000Z");
    expect(
      nextSlot(
        "America/New_York",
        2,
        new Date("2026-03-08T00:00:00Z"),
        0,
      ).toISOString(),
    ).toBe("2026-03-09T06:00:00.000Z");
  });
  it("rotates windows during cold start and keeps posterior samples bounded", () => {
    expect([0, 1, 2].map((i) => recommendWindow([], 0, i).hour)).toEqual([
      8, 13, 19,
    ]);
    for (let i = 0; i < 20; i++) {
      const sample = beta(4, 3);
      expect(sample).toBeGreaterThan(0);
      expect(sample).toBeLessThan(1);
    }
  });
  it("deduplicates recurring jobs and builds a daily plan that stays in review in mock mode", async () => {
    await saveAutomation(db, {
      dailyGeneration: true,
      autoPublish: false,
      accountId: "account",
      formats: ["carousel"],
    });
    await ensureRecurringJobs(db);
    await ensureRecurringJobs(db);
    expect(
      await db.query("SELECT * FROM jobs WHERE type='daily_plan'"),
    ).toHaveLength(1);
    await planDaily(db);
    const [idea] = await db.query<{
      state: string;
      brief: {
        assignment: { scheduledAt: string };
        quality: { passed: boolean };
      };
    }>("SELECT * FROM ideas");
    expect(idea.state).toBe("producing");
    expect(idea.brief.quality.passed).toBe(false);
    expect(
      new Date(idea.brief.assignment.scheduledAt).getTime(),
    ).toBeGreaterThan(Date.now());
    expect(await maybeAutopublish(db, "not-a-draft")).toBe(false);
  });
  it("refuses unattended publication before the real reviewed pilot", async () => {
    await expect(
      saveAutomation(db, {
        dailyGeneration: true,
        autoPublish: true,
        accountId: "account",
        formats: ["reel"],
      }),
    ).rejects.toThrow(/five/);
  });
  it("recomputes corrected rewards without counting a post twice", async () => {
    for (let i = 0; i < 7; i++) {
      const draft = `draft-${i}`,
        schedule = `schedule-${i}`,
        media = `media-${i}`;
      await db.query(
        "INSERT INTO drafts(id,topic,format,account_id,revision_hash,brief) VALUES($1,$1,'image','account','hash','{\"pillar\":\"Original demos\"}')",
        [draft],
      );
      await db.query(
        "INSERT INTO scheduled_posts(id,draft_id,revision,revision_hash,scheduled_at,status) VALUES($1,$2,1,'hash',now(),'published')",
        [schedule, draft],
      );
      await db.query(
        "INSERT INTO published_media(id,scheduled_id,draft_id,published_at) VALUES($1,$2,$3,now()-($4*interval '1 day'))",
        [media, schedule, draft, 10 - i],
      );
      await db.query(
        "INSERT INTO metric_snapshots(media_id,checkpoint,metrics,api_version,age_hours) VALUES($1,'72h',$2::jsonb,'v27.0',72)",
        [
          media,
          JSON.stringify(
            normalizeMetrics([
              { name: "reach", values: [{ value: i === 6 ? 200 : 100 }] },
            ]),
          ),
        ],
      );
    }
    const first = await evaluate(db, "account"),
      second = await evaluate(db, "account");
    expect(second).toEqual(first);
    expect(await db.query("SELECT * FROM learning_evaluations")).toHaveLength(
      2,
    );
    const corrected = normalizeMetrics([
      { name: "reach", values: [{ value: 50 }] },
    ]);
    await db.query(
      "UPDATE metric_snapshots SET metrics=$1::jsonb WHERE media_id='media-6'",
      [JSON.stringify(corrected)],
    );
    await evaluate(db, "account");
    const [row] = await db.query<{ reward: number }>(
      "SELECT reward FROM learning_evaluations WHERE media_id='media-6'",
    );
    expect(row.reward).toBe(0);
    expect(await db.query("SELECT * FROM learning_evaluations")).toHaveLength(
      2,
    );
  });
});
