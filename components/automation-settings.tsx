import { database } from "@/lib/db";
import { accounts } from "@/lib/instagram/accounts";
import { getAutomation } from "@/lib/learning/automation";
import { getBrand } from "@/lib/content/brand";
import { learnedStats } from "@/lib/learning/evaluate";
import { recommendWindow, nextSlot } from "@/lib/learning/timing";
import { configureAutomation } from "@/app/settings/automation-actions";
export async function AutomationSettings() {
  const db = await database();
  const [config, list, brand] = await Promise.all([
    getAutomation(db),
    accounts(),
    getBrand(db),
  ]);
  let recommendation: null | ReturnType<typeof recommendWindow> = null;
  if (brand) {
    const learned = await learnedStats(db, config?.accountId);
    recommendation = recommendWindow(learned.stats, learned.maturePosts, 0);
  }
  return (
    <section className="panel spaced">
      <div className="section-heading">
        <h2>Planning & autopilot</h2>
        <span className="tag">START WITH REVIEW</span>
      </div>
      <p>
        Daily planning creates at most one new idea per audience-local day.
        Autopublishing stays locked until five owner-approved real posts have
        completed.
      </p>
      {list.length ? (
        <form action={configureAutomation} className="stack">
          <label>
            Account
            <select name="account" defaultValue={config?.accountId}>
              {list.map((a) => (
                <option key={a.id} value={a.id}>
                  @{a.username} ({a.mode})
                </option>
              ))}
            </select>
          </label>
          <label>
            Allowed formats
            <select
              name="formats"
              multiple
              defaultValue={config?.formats ?? ["carousel", "reel"]}
            >
              <option value="image">Image</option>
              <option value="carousel">Carousel</option>
              <option value="reel">Reel</option>
            </select>
          </label>
          <label className="checkbox">
            <input
              name="daily"
              type="checkbox"
              defaultChecked={config?.dailyGeneration ?? false}
            />
            Enable daily research, concept selection, and production
          </label>
          <label className="checkbox">
            <input
              name="auto"
              type="checkbox"
              defaultChecked={config?.autoPublish ?? false}
            />
            Enable unattended publication after the reviewed pilot and all
            quality checks
          </label>
          <button className="button secondary">
            Save automation preferences
          </button>
        </form>
      ) : (
        <p>Connect an account before configuring automation.</p>
      )}
      {brand && recommendation ? (
        <div className="notice spaced">
          <strong>
            Suggested experimental window: {recommendation.hour}:00
          </strong>
          <span>
            {brand.timezone} · {recommendation.reason} · next eligible slot{" "}
            {nextSlot(brand.timezone, recommendation.hour).toISOString()}
          </span>
          <small>{recommendation.confidence}</small>
        </div>
      ) : null}
      <p className="muted">
        Quality checks are editorial estimates. Missing evidence, uncertain
        billing limits, late renders, or a failed critic keep publication in
        review or skip the slot.
      </p>
    </section>
  );
}
