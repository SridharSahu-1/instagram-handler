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
import { reserve, settle } from "../lib/costs/ledger";
import { saveBrand, brandSchema } from "../lib/content/brand";
import { generateIdea, mockConcepts, type Idea } from "../lib/content/generate";
import { validateEvidence, conceptPackSchema } from "../lib/content/concepts";
let db: Database;
const brand = {
  niche: "Developer tools",
  audience: "Developers learning practical automation",
  language: "English",
  timezone: "Asia/Kolkata",
  pillars: ["Useful workflows", "Original demos"],
};
describe("research and spend controls", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
  });
  beforeEach(async () => {
    vi.stubEnv("SESSION_SECRET", "research-testing-secret-with-32-characters");
    vi.stubEnv(
      "TOKEN_ENCRYPTION_KEY",
      "research-testing-secret-with-32-characters",
    );
    vi.stubEnv("OWNER_PASSWORD", "testing-password");
    vi.stubEnv("PROVIDER_MODE", "mock");
    await db.exec(
      "TRUNCATE ideas,settings,cost_subjects,cost_events CASCADE; UPDATE budgets SET daily_limit_cents=10,monthly_limit_cents=30,post_limit_cents=10,daily_used_cents=0,monthly_used_cents=0,day=current_date,month=to_char(current_date,'YYYY-MM')",
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    await db.close();
  });
  it("validates audience configuration rather than assuming local timezone", () => {
    expect(brandSchema.parse(brand).timezone).toBe("Asia/Kolkata");
    expect(() =>
      brandSchema.parse({ ...brand, timezone: "not-a-zone" }),
    ).toThrow();
    expect(() => brandSchema.parse({ ...brand, pillars: [] })).toThrow();
  });
  it("requires setup, then produces three clearly marked fixture concepts without remote calls", async () => {
    const network = vi.fn();
    vi.stubGlobal("fetch", network);
    await expect(
      generateIdea(db, "A reproducible workflow", "carousel"),
    ).rejects.toThrow(/setup/);
    await saveBrand(db, brand);
    const id = await generateIdea(db, "A reproducible workflow", "carousel");
    const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      id,
    ]);
    expect(idea.mock).toBe(true);
    expect(
      conceptPackSchema.parse({ concepts: idea.concepts }).concepts,
    ).toHaveLength(3);
    expect(idea.source_pack[0].fixture).toBe(true);
    expect(network).not.toHaveBeenCalled();
    await expect(
      generateIdea(db, "A REPRODUCIBLE workflow!", "carousel"),
    ).rejects.toThrow(/recently/);
  });
  it("rejects fabricated citations and unsupported guarantees", () => {
    const source = {
      title: "Original source",
      url: "https://example.com/source",
      excerpt: "Evidence",
      retrievedAt: new Date().toISOString(),
      fixture: false,
    };
    const concepts = mockConcepts("Useful workflow", [source]);
    concepts[0].sourceUrls = ["https://fabricated.example.com"];
    expect(() => validateEvidence(concepts, [source])).toThrow(/unverified/);
    concepts[0].sourceUrls = [source.url];
    concepts[0].hook = "Guaranteed viral in one hour";
    expect(() => validateEvidence(concepts, [source])).toThrow(/guarantee/);
  });
  it("serializes concurrent reservations and rolls back rejected reservations", async () => {
    const results = await Promise.allSettled([
      reserve(db, "a", "text", "one", 6),
      reserve(db, "b", "text", "two", 6),
    ]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
    const [budget] = await db.query<{ daily_used_cents: number }>(
      "SELECT * FROM budgets",
    );
    expect(budget.daily_used_cents).toBe(6);
    expect(await db.query("SELECT * FROM cost_events")).toHaveLength(1);
  });
  it("retains uncertain billing, deduplicates requests, and settles only once", async () => {
    const id = await reserve(db, "post", "image", "request", 8);
    await settle(db, id, null);
    await expect(reserve(db, "post", "image", "request", 1)).rejects.toThrow(
      /already reserved/,
    );
    let [budget] = await db.query<{ daily_used_cents: number }>(
      "SELECT * FROM budgets",
    );
    expect(budget.daily_used_cents).toBe(8);
    await settle(db, id, 3);
    await settle(db, id, 3);
    [budget] = await db.query<{ daily_used_cents: number }>(
      "SELECT * FROM budgets",
    );
    expect(budget.daily_used_cents).toBe(3);
  });
  it("checks per-post caps and zero spending caps before any provider request", async () => {
    await reserve(db, "post", "text", "first", 7);
    await expect(reserve(db, "post", "image", "second", 4)).rejects.toThrow(
      /Per-post/,
    );
    await db.query("UPDATE budgets SET daily_limit_cents=0");
    await expect(reserve(db, "other", "text", "third", 1)).rejects.toThrow(
      /spending limit/,
    );
    await expect(reserve(db, "other", "text", "fourth", 0)).rejects.toThrow(
      /positive/,
    );
  });
});
