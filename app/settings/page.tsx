import Link from "next/link";
import { BufferSettings } from "@/components/buffer-settings";
import { GenerationSettings } from "@/components/generation-settings";
import { Shell } from "@/components/shell";
import { requireOwner } from "@/lib/auth/session";
import { accounts } from "@/lib/instagram/accounts";
import { env } from "@/lib/env";
import { AutomationSettings } from "@/components/automation-settings";
import { StudioSettings } from "@/components/studio-settings";
import {
  addMockAccount,
  disconnectAccount,
  probeConnection,
  refreshConnection,
} from "./actions";
export const dynamic = "force-dynamic";
export default async function Settings({
  searchParams,
}: {
  searchParams: Promise<{ buffer?: string }>;
}) {
  await requireOwner();
  const list = await accounts();
  const e = env();
  const query = await searchParams;
  return (
    <Shell active="settings">
      <div className="page-heading">
        <div>
          <span className="eyebrow">MAKE IT YOURS</span>
          <h1>
            Setup & connections<span className="accent">.</span>
          </h1>
          <p>Your account, your creative direction, your controls.</p>
        </div>
      </div>
      <div className="two-column">
        <section className="panel">
          <div className="section-heading">
            <h2>Instagram accounts</h2>
            <span className="tag">PROFESSIONAL</span>
          </div>
          {list.length ? (
            list.map((a) => (
              <article className="account-card" key={a.id}>
                <h3>@{a.username}</h3>
                <p>
                  {a.provider === "buffer"
                    ? "Publishing through Buffer"
                    : "Direct Instagram connection"}
                </p>
                <span className="status-pill">
                  {a.mode === "mock" ? "Simulated connection" : a.state}
                </span>
                <p>
                  {a.mode === "mock"
                    ? "Fixture data only. This is not a real Instagram account."
                    : a.provider === "buffer"
                      ? "Connection checked through Buffer; use Load Instagram channels to refresh."
                      : a.token_expires_at
                        ? `Token expires ${new Date(a.token_expires_at).toLocaleDateString("en-GB", { timeZone: "UTC" })} UTC`
                        : "Check token readiness"}
                </p>
                <details>
                  <summary>Connection capabilities</summary>
                  <pre>{JSON.stringify(a.capabilities, null, 2)}</pre>
                </details>
                <form action={disconnectAccount}>
                  <input type="hidden" name="id" value={a.id} />
                  <button className="text-button">Disconnect locally</button>
                </form>
              </article>
            ))
          ) : (
            <p>No account connected yet.</p>
          )}
          <div className="actions">
            {e.PROVIDER_MODE === "mock" ? (
              <form action={addMockAccount}>
                <button className="button secondary">
                  Connect simulated account
                </button>
              </form>
            ) : null}
            {e.META_APP_ID && e.META_APP_SECRET ? (
              <Link className="button primary" href="/api/instagram/connect">
                Connect Instagram ↗
              </Link>
            ) : (
              <p className="muted">
                Use Buffer below, or configure a Meta developer app for direct
                Instagram authorization.
              </p>
            )}
          </div>
          {list.some((a) => a.mode === "live" && a.provider === "instagram") ? (
            <div className="actions">
              <form action={probeConnection}>
                <button className="button secondary">Check API access</button>
              </form>
              <form action={refreshConnection}>
                <button className="button secondary">Refresh token</button>
              </form>
            </div>
          ) : null}
        </section>
        <section className="panel">
          <h2>Operating mode</h2>
          <dl>
            <dt>Providers</dt>
            <dd>{e.PROVIDER_MODE}</dd>
            <dt>Publishing</dt>
            <dd>
              {e.DRY_RUN === "1"
                ? "Dry-run (no public posts)"
                : "Live, subject to approval"}
            </dd>
            <dt>Storage</dt>
            <dd>
              {e.DATABASE_URL.startsWith("pglite:")
                ? "Embedded local Postgres"
                : "External Postgres"}
            </dd>
            <dt>Meta API version</dt>
            <dd>{e.META_API_VERSION}</dd>
          </dl>
          <p className="muted">
            Connection checks are read-only. A successful probe does not verify
            publication or guarantee access to every insight.
          </p>
          <p className="muted">
            Disconnect removes this app’s stored credentials. Revoke permissions
            in Instagram as well if you want to withdraw the app’s grant.
          </p>
        </section>
      </div>
      <BufferSettings discover={query.buffer === "discover"} />
      <GenerationSettings />
      <StudioSettings />
      <AutomationSettings />
    </Shell>
  );
}
