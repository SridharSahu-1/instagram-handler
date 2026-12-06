import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import sharp from "sharp";
import { connect, migrate, type Database } from "../lib/db";
import { brandSchema, saveBrand } from "../lib/content/brand";
import { generateIdea, type Idea } from "../lib/content/generate";
import { prepareAutomaticVisual } from "../lib/media/automatic-visuals";
import {
  diagramSchema,
  diagramSvg,
  renderDiagram,
} from "../lib/media/diagrams";
import {
  visualUnits,
  visualBindings,
  reviewedVisuals,
  saveVisualBinding,
} from "../lib/media/visual-policy";
import { requestProduction, produceImages } from "../lib/media/production";
import { assetBytes, getAsset } from "../lib/media/store";
vi.mock("../lib/content/free-text", () => ({ generateFreeJson: vi.fn() }));
import { generateFreeJson } from "../lib/content/free-text";
const brand = brandSchema.parse({
  niche: "LOCAL DIAGRAM FIXTURE",
  audience: "Isolated tests",
  language: "English",
  timezone: "UTC",
  pillars: ["Fixtures"],
});
const diagram = diagramSchema.parse({
  title: "Data changes model weights",
  steps: [
    { label: "Training data", detail: "The input changes" },
    { label: "Model weights", detail: "Variables change with data" },
  ],
  links: [{ label: "changes", style: "arrow" }],
  supportingQuote: "Data changes model weights",
});
let db: Database;
async function ideaFixture() {
  const id = await generateIdea(
    db,
    "LOCAL FIXTURE weight-space programming",
    "image",
  );
  const [idea] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [id]);
  idea.concepts[0].hook = "Data changes model weights";
  idea.concepts[0].payoff = "Model-weight variables change with the data.";
  await db.query(
    'UPDATE ideas SET concepts=$2::jsonb,mock=false,state=\'concept_selected\',brief=brief||\'{"chosen":0,"automaticGeneration":{"selectedBy":"automatic","finalOwnerReviewRequired":true}}\'::jsonb WHERE id=$1',
    [id, JSON.stringify(idea.concepts)],
  );
  return (await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [id]))[0];
}
function mockModels(idea: Idea, accept = true, grounded = true) {
  const units = visualUnits(idea, brand);
  vi.mocked(generateFreeJson).mockImplementation(async (_db, request) => ({
    value: request.parse(
      request.images
        ? {
            matches: accept,
            readable: true,
            illustrativeLabel: true,
            subject: "Generated diagram showing data changing model weights",
            reason: accept
              ? "The exact relationship is shown"
              : "The diagram reverses the relationship",
          }
        : request.maxTokens === 950
          ? {
              ...diagram,
              supportingQuote: grounded
                ? diagram.supportingQuote
                : "Invented source claim",
            }
          : {
              shots: units.map((unit) => ({
                key: unit.key,
                kind: "diagram",
                query: "abstract diagram",
                alternate: "abstract diagram",
              })),
            },
    ),
    provider: "gemini",
    model: "fixture-free-vision",
    free: true,
  }));
}
describe("approved explanatory diagrams", () => {
  beforeAll(async () => {
    db = await connect("pglite:");
    await migrate(db);
  });
  beforeEach(async () => {
    vi.stubEnv("PROVIDER_MODE", "mock");
    vi.stubEnv("MEDIA_STORAGE", "local");
    vi.stubEnv("SESSION_SECRET", "s".repeat(40));
    vi.stubEnv("TOKEN_ENCRYPTION_KEY", "k".repeat(40));
    vi.stubEnv("OWNER_PASSWORD", "fixture-password-123");
    await db.exec("TRUNCATE accounts,ideas,drafts,assets,settings CASCADE");
    await saveBrand(db, brand);
    await db.query(
      "INSERT INTO accounts(id,username,mode) VALUES('diagram-fixture','LOCAL_FIXTURE','mock')",
    );
    vi.mocked(generateFreeJson).mockReset();
    vi.stubGlobal(
      "fetch",
      vi.fn(() => {
        throw new Error(
          "Diagram path must not fetch photos or external images",
        );
      }),
    );
  });
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });
  afterAll(async () => {
    await db.close();
  });
  it("renders escaped structured text and distinguishes a blocked relationship", async () => {
    const value = {
      ...diagram,
      title: "<script>not executable</script>",
      links: [{ label: "cannot alone", style: "blocked" as const }],
    };
    const svg = diagramSvg(value, "#6cdcff");
    expect(svg).not.toContain("<script>");
    expect(svg).toContain("&lt;script&gt;");
    expect(svg).toContain("GENERATED EXPLANATORY DIAGRAM");
    const metadata = await sharp(
      await renderDiagram(value, "#6cdcff"),
    ).metadata();
    expect(metadata).toMatchObject({
      width: 1080,
      height: 1080,
      format: "jpeg",
    });
    expect(() => diagramSchema.parse({ ...diagram, links: [] })).toThrow();
  });
  it("checks rendered pixels, stores generated provenance and renders a post awaiting approval", async () => {
    const idea = await ideaFixture();
    mockModels(idea);
    expect(await prepareAutomaticVisual(db, idea, async () => {})).toBe(true);
    const [saved] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      idea.id,
    ]);
    const [visual] = await reviewedVisuals(db, saved, brand);
    expect(visual.asset.metadata).toMatchObject({
      mediaKind: "diagram",
      provenance: "generated",
      illustrative: true,
      unitKey: visual.unit.key,
    });
    expect(
      vi.mocked(generateFreeJson).mock.calls.at(-1)?.[1].images?.[0],
    ).toMatch(/^data:image\/jpeg;base64,/);
    expect(fetch).not.toHaveBeenCalled();
    await requestProduction(db, idea.id, "diagram-fixture");
    await produceImages(db, idea.id, "diagram-fixture", async () => {});
    const [draft] = await db.query<{ caption: string; manifest: string[] }>(
      "SELECT caption,manifest FROM drafts WHERE idea_id=$1",
      [idea.id],
    );
    expect(draft.caption).toContain(
      "Includes AI-planned, locally rendered explanatory diagrams",
    );
    expect(await db.query("SELECT * FROM approvals")).toHaveLength(0);
    expect(await db.query("SELECT * FROM published_media")).toHaveLength(0);
    const asset = await getAsset(db, draft.manifest[0]);
    expect(await sharp(await assetBytes(asset)).metadata()).toMatchObject({
      width: 1080,
      height: 1350,
    });
    expect(visualBindings(saved)).toHaveLength(1);
  });
  it("uses a diagram blueprint from the shared scene plan without another planning call", async () => {
    const idea = await ideaFixture(),
      unit = visualUnits(idea, brand)[0];
    vi.mocked(generateFreeJson).mockImplementation(async (_db, input) => ({
      value: input.parse(
        input.images
          ? {
              matches: true,
              readable: true,
              illustrativeLabel: true,
              subject: "The exact data-to-weights relationship",
              reason: "Mocked rendered-pixel correspondence check",
            }
          : {
              shots: [
                {
                  key: unit.key,
                  kind: "diagram",
                  query: "abstract diagram",
                  alternate: "abstract diagram",
                  diagram,
                },
              ],
            },
      ),
      provider: "gemini",
      model: "fixture-free-vision",
      free: true,
    }));
    expect(await prepareAutomaticVisual(db, idea, async () => {})).toBe(true);
    expect(vi.mocked(generateFreeJson)).toHaveBeenCalledTimes(2);
    expect(
      vi
        .mocked(generateFreeJson)
        .mock.calls.some(([, input]) => input.maxTokens === 950),
    ).toBe(false);
  });
  it("rejects unsupported grounding or a mismatched rendered diagram before binding", async () => {
    const idea = await ideaFixture();
    mockModels(idea, true, false);
    await expect(
      prepareAutomaticVisual(db, idea, async () => {}),
    ).rejects.toThrow(/quote its exact sentence/);
    mockModels(idea, false);
    await expect(
      prepareAutomaticVisual(db, idea, async () => {}),
    ).rejects.toThrow(/did not pass its content check/);
    const [saved] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      idea.id,
    ]);
    expect(visualBindings(saved)).toHaveLength(0);
    expect(await db.query("SELECT id FROM assets")).toHaveLength(0);
  });
  it("refuses to bind a checked diagram to a different sentence or changed text", async () => {
    const idea = await ideaFixture();
    mockModels(idea);
    await prepareAutomaticVisual(db, idea, async () => {});
    const [saved] = await db.query<Idea>("SELECT * FROM ideas WHERE id=$1", [
      idea.id,
    ]);
    const binding = visualBindings(saved)[0];
    saved.concepts[0].hook = "A different abstract relationship";
    await db.query("UPDATE ideas SET concepts=$2::jsonb WHERE id=$1", [
      idea.id,
      JSON.stringify(saved.concepts),
    ]);
    const changedKey = visualUnits(saved, brand)[0].key;
    await expect(
      saveVisualBinding(
        db,
        idea.id,
        changedKey,
        binding.assetId,
        binding.subject,
        { model: "fixture-free-vision" },
      ),
    ).rejects.toThrow(/valid review for this exact statement/);
  });
});
