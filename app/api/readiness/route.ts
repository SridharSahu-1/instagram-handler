import { database } from "@/lib/db";
import { env } from "@/lib/env";
export const dynamic = "force-dynamic";
export async function GET() {
  try {
    env();
    await (await database()).query("SELECT id FROM migrations LIMIT 1");
    return Response.json({ status: "ready" });
  } catch {
    return Response.json({ status: "not_ready" }, { status: 503 });
  }
}
