import Link from "next/link";
import { Shell } from "@/components/shell";
import { requireOwner } from "@/lib/auth/session";
import { accounts } from "@/lib/instagram/accounts";
import { env } from "@/lib/env";
import { database } from "@/lib/db";
import { overview } from "@/lib/queries";
export const dynamic = "force-dynamic";
export default async function Home() {
  await requireOwner();
  const db = await database();
  const [list, stats] = await Promise.all([accounts(), overview(db)]);
  const e = env();
  return (
    <Shell>
      <div className="page-heading">
        <div>
          <span className="eyebrow">LET’S MAKE YOUR NEXT GOOD IDEA HAPPEN</span>
          <h1>
            Your studio, at a glance<span className="accent">.</span>
          </h1>
          <p>A thoughtful workflow for content worth watching and sharing.</p>
        </div>
        <Link
          className="button primary"
          href={list.length ? "/ideas" : "/settings"}
        >
          {list.length ? "Plan your next post" : "Set up your studio"}{" "}
          <span>↗</span>
        </Link>
      </div>
      <div className="notice">
        <span className="dot" />
        <strong>
          {e.PROVIDER_MODE === "mock"
            ? "Local practice mode"
            : "Live provider mode"}
        </strong>
        <span>
          {e.DRY_RUN === "1"
            ? "Dry-run is on. Publication is disabled."
            : "Publication requires an approved revision and connected account."}
        </span>
      </div>
      <section className="stats-grid">
        {[
          [
            "CONNECTED ACCOUNTS",
            String(list.length),
            list.some((a) => a.mode === "mock")
              ? "Includes a simulated account"
              : "Your Instagram connection",
          ],
          [
            "POSTS PUBLISHED",
            String(stats.real_posts),
            `${stats.review_count} drafts awaiting review · simulations excluded`,
          ],
          [
            "MEASURED VIEWS",
            stats.views === null
              ? "—"
              : Number(stats.views).toLocaleString("en-US"),
            "Latest available snapshot per real post",
          ],
          [
            "SETTLED GENERATION SPEND",
            `$${(Number(stats.settled_cents) / 100).toFixed(2)}`,
            `${stats.pending_costs} unresolved cost reservations`,
          ],
        ].map(([title, value, note]) => (
          <article className="stat-card" key={title}>
            <span className="eyebrow">{title}</span>
            <strong>{value}</strong>
            <small>{note}</small>
          </article>
        ))}
      </section>
      <div className="two-column">
        <section className="panel getting-started">
          <div className="section-heading">
            <h2>Build your creative rhythm</h2>
            <span className="tag">START HERE</span>
          </div>
          <p>
            The foundation is ready. Connect your account and define who you’re
            creating for.
          </p>
          {[
            [
              "01",
              "Connect Instagram",
              "Use a professional account, or explore with a simulated connection.",
            ],
            [
              "02",
              "Find your audience",
              "Your niche, language, and point of view guide every idea.",
            ],
            [
              "03",
              "Make, review, publish",
              "Your final approval stays attached to the exact content revision.",
            ],
          ].map(([number, title, description]) => (
            <div className="step" key={number}>
              <span className="step-number">{number}</span>
              <div>
                <h3>{title}</h3>
                <p>{description}</p>
              </div>
            </div>
          ))}
        </section>
        <section className="panel feature-card">
          <span className="eyebrow">A BETTER FEEDBACK LOOP</span>
          <h2>
            Less guessing.
            <br />
            More learning.
          </h2>
          <div className="orbit" aria-hidden="true">
            <span>↗</span>
          </div>
          <p>
            Original ideas. Clear payoffs. Real audience response. Your studio
            will learn from what people choose to watch and share.
          </p>
          <span className="feature-foot">RESEARCH → CREATE → LEARN</span>
        </section>
      </div>
    </Shell>
  );
}
