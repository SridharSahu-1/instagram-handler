import Link from "next/link";
import { database } from "@/lib/db";
import { env } from "@/lib/env";
import { getBrand } from "@/lib/content/brand";
import { readDiscovery } from "@/lib/research/discovery";
import { rankSuggestions } from "@/lib/research/suggestions";
import { DiscoveryBoard } from "./discovery-board";
import { accounts } from "@/lib/instagram/accounts";
export async function Candidates() {
  const db = await database();
  const [brand, feed, recent, accountList] = await Promise.all([
    getBrand(db),
    readDiscovery(db),
    db.query<{ topic: string }>(
      "SELECT topic FROM ideas WHERE created_at>now()-interval '30 days'",
    ),
    accounts(),
  ]);
  if (!brand)
    return (
      <section className="panel spaced">
        <h2>Discover your next post</h2>
        <p>
          <Link href="/settings">
            Set your niche, audience, and content pillars
          </Link>{" "}
          to get relevant post suggestions.
        </p>
      </section>
    );
  return (
    <DiscoveryBoard
      accounts={accountList
        .filter((a) => a.state === "connected")
        .map((a) => ({ id: a.id, username: a.username }))}
      feed={feed}
      suggestions={
        feed?.candidates ??
        rankSuggestions(
          brand,
          [],
          recent.map((r) => r.topic),
        )
      }
      generationMode={env().PROVIDER_MODE}
      paidSearchAvailable={
        Boolean(process.env.TAVILY_API_KEY) && env().PROVIDER_MODE === "live"
      }
    />
  );
}
