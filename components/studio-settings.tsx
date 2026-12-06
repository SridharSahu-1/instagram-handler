import { database } from "@/lib/db";
import { getBrand } from "@/lib/content/brand";
import { saveStudio, saveBudget } from "@/app/settings/studio-actions";
export async function StudioSettings() {
  const db = await database();
  const [brand, budgets] = await Promise.all([
    getBrand(db),
    db.query<{
      daily_limit_cents: number;
      monthly_limit_cents: number;
      post_limit_cents: number;
      daily_used_cents: number;
      monthly_used_cents: number;
    }>("SELECT * FROM budgets WHERE id='owner'"),
  ]);
  const b = budgets[0];
  return (
    <div className="two-column spaced">
      <section className="panel">
        <h2>Your audience & point of view</h2>
        <p className="notice">
          Default style: photographs for concrete subjects and labeled
          explanatory diagrams for abstract topics, matched to each statement.
          Reels use natural-speed narration and sentence-synced captions.
          Generate automatically prepares and checks each visual; manual uploads
          are optional. The finished content needs your approval.
        </p>
        <form action={saveStudio} className="stack">
          <label>
            Niche
            <input
              name="niche"
              required
              minLength={3}
              maxLength={180}
              defaultValue={brand?.niche ?? ""}
              placeholder="e.g. Practical AI tools for developers"
            />
          </label>
          <label>
            Who are you creating for?
            <textarea
              name="audience"
              required
              minLength={5}
              maxLength={400}
              defaultValue={brand?.audience ?? ""}
            />
          </label>
          <div className="form-grid">
            <label>
              Spoken language
              <input
                name="language"
                required
                defaultValue={brand?.language ?? "English"}
              />
            </label>
            <label>
              Audience timezone
              <input
                name="timezone"
                required
                defaultValue={brand?.timezone ?? "UTC"}
                placeholder="Asia/Kolkata"
              />
            </label>
          </div>
          <div className="form-grid">
            {(
              [
                ["captionLanguage", "Post caption style"],
                ["subtitleLanguage", "Video subtitle style"],
              ] as const
            ).map(([field, label]) => (
              <label key={field}>
                {label}
                <select
                  name={field}
                  defaultValue={brand?.[field] ?? "Original"}
                >
                  <option value="Original">Same as spoken language</option>
                  <option value="English">English</option>
                  <option value="Romanized Hindi">
                    Hindi in English letters
                  </option>
                  <option value="Mixed">
                    Mostly English, occasional Hindi in English letters
                  </option>
                </select>
              </label>
            ))}
          </div>
          <p className="muted">
            Written captions and subtitles are separate from the voiceover
            language.
          </p>
          <label>
            Content pillars (one per line)
            <textarea
              name="pillars"
              required
              defaultValue={brand?.pillars.join("\n") ?? ""}
            />
          </label>
          <label>
            Tone
            <input
              name="tone"
              defaultValue={brand?.tone ?? "Clear, useful, specific"}
            />
          </label>
          <label>
            Accent color
            <input
              type="color"
              name="color"
              defaultValue={brand?.color ?? "#e7814f"}
            />
          </label>
          <button className="button primary">Save creative direction</button>
        </form>
      </section>
      <section className="panel">
        <h2>Generation budget</h2>
        <p>
          Set explicit USD limits before using live providers. Pending requests
          retain their reservation until their billing is reconciled.
        </p>
        <form action={saveBudget} className="stack">
          {[
            ["daily", "Daily", b.daily_limit_cents],
            ["monthly", "Monthly", b.monthly_limit_cents],
            ["post", "Per content item", b.post_limit_cents],
          ].map(([key, label, value]) => (
            <label key={key}>
              $ {label} limit
              <input
                name={String(key)}
                type="number"
                min="0"
                max="10000"
                step="0.01"
                required
                defaultValue={Number(value) / 100}
              />
            </label>
          ))}
          <button className="button secondary">Save spend limits</button>
        </form>
        <p className="muted">
          Paid generation is disabled at $0. Mock generation does not call paid
          providers.
        </p>
      </section>
    </div>
  );
}
