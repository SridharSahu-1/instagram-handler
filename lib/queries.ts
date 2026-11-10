import type { Database } from "./db";
export async function overview(db: Database) {
  const [row] = await db.query<{
    real_posts: string;
    review_count: string;
    settled_cents: string;
    pending_costs: string;
    views: string | null;
  }>(`
    SELECT (SELECT count(*) FROM published_media WHERE simulated=false) AS real_posts,
      (SELECT count(*) FROM drafts WHERE state='final_review') AS review_count,
      (SELECT coalesce(sum(actual_cents),0) FROM cost_events) AS settled_cents,
      (SELECT count(*) FROM cost_events WHERE status<>'settled') AS pending_costs,
      (SELECT sum((metrics->>'views')::numeric) FROM (
        SELECT DISTINCT ON(s.media_id) s.metrics FROM metric_snapshots s JOIN published_media m ON m.id=s.media_id
        WHERE m.simulated=false ORDER BY s.media_id,s.observed_at DESC) latest) AS views`);
  return row;
}
