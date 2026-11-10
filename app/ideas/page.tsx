import Link from "next/link";
import { Candidates } from "@/components/candidates";
import { ProductionControl } from "@/components/production-control";
import { Shell } from "@/components/shell";
import { requireOwner } from "@/lib/auth/session";
import { database } from "@/lib/db";
import { type Idea } from "@/lib/content/generate";
import { getBrand } from "@/lib/content/brand";
import { newIdea, selectConcept } from "./actions";
export const dynamic = "force-dynamic";
export default async function Ideas() {
  await requireOwner();
  const db = await database();
  const [brand, ideas] = await Promise.all([
    getBrand(db),
    db.query<Idea>("SELECT * FROM ideas ORDER BY created_at DESC LIMIT 20"),
  ]);
  return (
    <Shell active="ideas">
      <div className="page-heading">
        <div>
          <span className="eyebrow">A SPECIFIC VIEWER. A USEFUL IDEA.</span>
          <h1>
            Ideas & research<span className="accent">.</span>
          </h1>
          <p>
            Discover a promising topic, choose an original angle, then create
            your post.
          </p>
        </div>
      </div>
      <Candidates />
      <section className="panel spaced">
        <h2>Have your own topic?</h2>
        {brand ? (
          <form action={newIdea} className="idea-form">
            <label>
              Your next topic
              <input
                name="topic"
                required
                maxLength={180}
                placeholder={`An original angle on ${brand.niche}`}
              />
            </label>
            <label>
              Format
              <select name="format">
                <option value="carousel">Carousel</option>
                <option value="image">Image</option>
                <option value="reel">Reel</option>
              </select>
            </label>
            <button className="button primary">
              Research & create 3 concepts ↗
            </button>
          </form>
        ) : (
          <p>
            <Link href="/settings">Complete your audience setup first ↗</Link>
          </p>
        )}
      </section>
      {ideas.map((idea) => (
        <section className="panel spaced" id={idea.id} key={idea.id}>
          <div className="section-heading">
            <h2>{idea.topic}</h2>
            <span className="tag">
              {idea.mock ? "LOCAL FIXTURE" : idea.state.replaceAll("_", " ")}
            </span>
          </div>
          <p>
            {String(idea.brief.audience)} · {idea.format}
          </p>
          <details>
            <summary>Source pack — review before production</summary>
            {idea.source_pack.map((s) => (
              <article className="source" key={s.url}>
                <a href={s.url} rel="noreferrer" target="_blank">
                  {s.title} ↗
                </a>
                <p>{s.excerpt}</p>
                {s.fixture ? (
                  <strong className="error">
                    Demonstration data, not live research
                  </strong>
                ) : null}
              </article>
            ))}
          </details>
          <div className="concept-grid">
            {idea.concepts.map((c, index) => (
              <form
                action={selectConcept}
                className="concept-card stack"
                key={index}
              >
                <input type="hidden" name="id" value={idea.id} />
                <input type="hidden" name="index" value={index} />
                <span className="eyebrow">
                  CONCEPT 0{index + 1}
                  {idea.brief.chosen === index ? " / SELECTED" : ""}
                </span>
                <label>
                  Opening hook
                  <textarea name="hook" defaultValue={c.hook} maxLength={160} />
                </label>
                <p>{c.payoff}</p>
                <details>
                  <summary>Outline</summary>
                  {c.slides.map((s, i) => (
                    <p key={i}>
                      <strong>{s.title}</strong>
                      <br />
                      {s.body}
                    </p>
                  ))}
                </details>
                <label>
                  Caption
                  <textarea
                    name="caption"
                    defaultValue={c.caption}
                    maxLength={2200}
                  />
                </label>
                {c.subtitleSegments ? (
                  <details>
                    <summary>Review voice and translated subtitles</summary>
                    {c.subtitleSegments.map((segment, segmentIndex) => (
                      <div className="stack" key={segmentIndex}>
                        <label>
                          Voice segment {segmentIndex + 1}
                          <textarea
                            name={`spoken_${segmentIndex}`}
                            defaultValue={segment.spoken}
                            maxLength={300}
                            required
                          />
                        </label>
                        <label>
                          Subtitle {segmentIndex + 1}
                          <textarea
                            name={`subtitle_${segmentIndex}`}
                            defaultValue={segment.caption}
                            maxLength={200}
                            required
                          />
                        </label>
                      </div>
                    ))}
                  </details>
                ) : (
                  <label>
                    Reel narration
                    <textarea
                      name="narration"
                      defaultValue={c.narration}
                      maxLength={1500}
                    />
                  </label>
                )}
                <p className="muted">Experiment: {c.hypothesis}</p>
                <label className="checkbox">
                  <input type="checkbox" name="reviewed" required />I reviewed
                  the claims and sources.
                </label>
                <button
                  className="button secondary"
                  disabled={
                    !["concept_review", "concept_selected"].includes(idea.state)
                  }
                >
                  Save & select this concept
                </button>
              </form>
            ))}
          </div>
          <ProductionControl idea={idea} />
        </section>
      ))}
    </Shell>
  );
}
