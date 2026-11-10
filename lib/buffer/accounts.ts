import type { Database } from "../db";
import { getBufferChannel } from "./client";
export async function connectBufferAccount(db: Database, channelId: string) {
  if (!channelId || channelId.length > 200)
    throw new Error("Choose an Instagram channel");
  const channel = await getBufferChannel(channelId);
  const id = `buffer:${channel.id}`;
  await db.query(
    `INSERT INTO accounts(id,username,mode,provider,capabilities)
    VALUES($1,$2,'live','buffer',$3::jsonb) ON CONFLICT(id) DO UPDATE SET username=excluded.username,
    state='connected',capabilities=excluded.capabilities,updated_at=now()`,
    [
      id,
      channel.name.replace(/^@/, ""),
      JSON.stringify({
        channelId: channel.id,
        organizationId: channel.organizationId,
        queuePaused: channel.isQueuePaused,
        checkedAt: new Date().toISOString(),
        publishing: "Buffer; live publication not yet verified",
        insights:
          "View performance in Buffer; studio insights are not imported",
      }),
    ],
  );
  return id;
}
