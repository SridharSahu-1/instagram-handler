import { cache } from "react";
import Image from "next/image";
import { VisualReviewForm } from "./visual-review-form";
import type { Idea } from "@/lib/content/generate";
import { getBrand } from "@/lib/content/brand";
import { database } from "@/lib/db";
import { visualUnits, visualBindings } from "@/lib/media/visual-policy";
import type { Asset } from "@/lib/media/store";
export const visualReviewContext = cache(async () => {
  const db = await database();
  const [brand, sources] = await Promise.all([
    getBrand(db),
    db.query<Asset>(
      "SELECT id,object_key,mime,bytes,metadata FROM assets WHERE metadata->>'visualSource'='true' AND metadata->>'privateOriginal'='true' ORDER BY created_at DESC LIMIT 60",
    ),
  ]);
  return { brand, sources };
});
export async function VisualReview({ idea }: { idea: Idea }) {
  if (idea.mock)
    return (
      <p className="notice spaced">
        Local fixture preview. Live posts and Reels require reviewed
        photographic visuals.
      </p>
    );
  const { brand, sources } = await visualReviewContext();
  if (!brand) return null;
  const units = visualUnits(idea, brand),
    bindings = new Map(visualBindings(idea).map((b) => [b.key, b]));
  return (
    <section className="spaced stack">
      <h3>Match visuals to the content</h3>
      <p>
        Every sentence or slide uses a reviewed photograph or clip. Generated
        visuals stay labeled illustrative. Text edits require a fresh visual
        review. Missing visuals pause production.
      </p>
      <details>
        <summary>Inspect existing source files</summary>
        <ul>
          {sources.map((source) => (
            <li key={source.id}>
              <a
                href={`/api/visuals/${source.id}`}
                target="_blank"
                rel="noreferrer"
              >
                {String(source.metadata.credit)} · {source.id.slice(0, 8)} ↗
              </a>
            </li>
          ))}
        </ul>
      </details>
      <div className="concept-grid">
        {units.map((unit) => {
          const binding = bindings.get(unit.key),
            asset = sources.find((s) => s.id === binding?.assetId);
          return (
            <article key={unit.key} className="concept-card stack">
              <span className="eyebrow">
                {idea.format === "reel" ? "SENTENCE" : "SLIDE"} {unit.index + 1}{" "}
                ·{" "}
                {binding
                  ? binding.reviewer === "automatic"
                    ? "AUTOMATICALLY CHECKED"
                    : "OWNER REVIEWED"
                  : "VISUAL NEEDED"}
              </span>
              <p>{unit.reference}</p>
              {unit.spoken ? (
                <p className="muted">Subtitle: {unit.caption}</p>
              ) : null}
              {asset?.mime === "image/jpeg" ? (
                <Image
                  src={`/api/visuals/${asset.id}`}
                  alt={binding?.subject ?? "Selected source"}
                  width={270}
                  height={360}
                  unoptimized
                  style={{ objectFit: "contain", maxWidth: "100%" }}
                />
              ) : asset?.mime === "video/mp4" ? (
                <video
                  src={`/api/visuals/${asset.id}`}
                  controls
                  preload="none"
                  aria-label={`Source clip for sentence ${unit.index + 1}`}
                  style={{ width: "100%", maxWidth: 270 }}
                />
              ) : null}
              <VisualReviewForm>
                <input type="hidden" name="ideaId" value={idea.id} />
                <input type="hidden" name="key" value={unit.key} />
                <label>
                  Existing source
                  <select name="existing" defaultValue={binding?.assetId ?? ""}>
                    <option value="">Upload a new visual</option>
                    {sources
                      .filter(
                        (s) =>
                          idea.format === "reel" || s.mime === "image/jpeg",
                      )
                      .map((s) => (
                        <option key={s.id} value={s.id}>
                          {String(s.metadata.credit)} ·{" "}
                          {s.mime === "video/mp4" ? "clip" : "photo"} ·{" "}
                          {s.id.slice(0, 8)}
                        </option>
                      ))}
                  </select>
                </label>
                <label>
                  Or upload a visual
                  <input
                    name="file"
                    type="file"
                    accept={
                      idea.format === "reel"
                        ? "image/jpeg,image/png,video/mp4"
                        : "image/jpeg,image/png"
                    }
                  />
                </label>
                <small>
                  Up to 3 MB per source. Images must be at least 540 × 540
                  pixels. Use short clips; narration determines the final
                  timing.
                </small>
                <details>
                  <summary>Credit for a new upload</summary>
                  <div className="stack">
                    <label>
                      Source type
                      <select name="provenance" defaultValue="generated">
                        <option value="generated">
                          AI-generated illustration
                        </option>
                        <option value="original">
                          My original photograph or recording
                        </option>
                        <option value="licensed">
                          Licensed stock or public source
                        </option>
                      </select>
                    </label>
                    <label>
                      Credit
                      <input
                        name="credit"
                        maxLength={180}
                        placeholder="Creator / source"
                      />
                    </label>
                    <label>
                      Source URL
                      <input
                        name="sourceUrl"
                        type="url"
                        placeholder="https://…"
                      />
                    </label>
                  </div>
                </details>
                <label>
                  What does this visual actually show?
                  <input
                    name="subject"
                    required
                    minLength={3}
                    maxLength={180}
                    defaultValue={binding?.subject ?? ""}
                    placeholder="e.g. Sunlight through daytime clouds"
                  />
                </label>
                <label className="checkbox">
                  <input type="checkbox" name="reviewed" required />I checked
                  the actual image or clip against this statement and can use
                  it. Illustrative media is not evidence of a real event.
                </label>
              </VisualReviewForm>
            </article>
          );
        })}
      </div>
    </section>
  );
}
