import { listBufferChannels, type BufferChannel } from "@/lib/buffer/client";
import {
  discoverBufferChannels,
  selectBufferChannel,
} from "@/app/settings/buffer-actions";

export async function BufferSettings({ discover }: { discover: boolean }) {
  const configured = Boolean(process.env.BUFFER_API_KEY?.trim());
  let channels: BufferChannel[] = [];
  let error = false;
  if (configured && discover) {
    try {
      channels = await listBufferChannels();
    } catch {
      error = true;
    }
  }
  return (
    <section className="panel spaced">
      <div className="section-heading">
        <h2>Publish through Buffer</h2>
        <span className="tag">NO META DEVELOPER APP</span>
      </div>
      <p>
        Connect your Instagram Creator account in Buffer, then choose it here.
        Keep your Hindi voiceover and English or Hinglish captions.
      </p>
      <ol>
        <li>
          <a
            href="https://publish.buffer.com/settings/channels"
            target="_blank"
            rel="noreferrer"
          >
            Open Buffer channels ↗
          </a>{" "}
          and connect the correct Instagram professional account using Instagram
          login.
        </li>
        <li>
          <a
            href="https://publish.buffer.com/settings/api"
            target="_blank"
            rel="noreferrer"
          >
            Create a personal Buffer API key ↗
          </a>{" "}
          with account/channel read, post read and post create access.
        </li>
        <li>
          Save it privately as <code>BUFFER_API_KEY</code> on Vercel and the
          worker, then redeploy. Never enter Instagram passwords here.
        </li>
      </ol>
      <p className="notice">
        {configured
          ? "Buffer API key is configured. Load your channels to check access."
          : "Waiting for BUFFER_API_KEY in the hosting environment."}
      </p>
      {configured ? (
        <form action={discoverBufferChannels}>
          <button className="button secondary">
            Load Instagram channels from Buffer
          </button>
        </form>
      ) : null}
      {error ? (
        <p role="alert">
          Could not load Buffer channels. Check your key permissions and Buffer
          connection, then try again.
        </p>
      ) : null}
      {discover && configured && !error && !channels.length ? (
        <p>
          No Instagram channels found. Connect a Creator or Business account in
          Buffer first.
        </p>
      ) : null}
      {channels.map((c) => (
        <article key={c.id} className="account-card">
          <h3>@{c.name.replace(/^@/, "")}</h3>
          <p>
            {c.isDisconnected
              ? "Reconnect this channel in Buffer"
              : c.isLocked
                ? "Channel is locked in Buffer"
                : c.isQueuePaused
                  ? "Connected; Buffer queue is paused"
                  : "Instagram channel available"}
          </p>
          <form action={selectBufferChannel}>
            <input type="hidden" name="channel" value={c.id} />
            <button
              disabled={c.isDisconnected || c.isLocked}
              className="button primary"
            >
              Use @{c.name.replace(/^@/, "")} via Buffer
            </button>
          </form>
        </article>
      ))}
      <p className="muted">
        The studio keeps your schedule until the due worker run, then asks
        Buffer to publish. Pausing or editing before handoff stays under studio
        control. After handoff, manage the post in Buffer. Accepted posts remain
        pending until Buffer reports them sent.
      </p>
      <p className="muted">
        Original Hindi audio is embedded in your video. Native music, custom
        video covers and Buffer analytics import are not included in this
        integration. View performance in Buffer; unavailable studio metrics
        remain empty.
      </p>
    </section>
  );
}
