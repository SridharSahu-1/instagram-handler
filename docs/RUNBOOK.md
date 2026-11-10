# Setup, release, and recovery

## Local operation

1. `pnpm install --frozen-lockfile`.
2. Copy `.env.example` to `.env.local`; generate independent random session/encryption secrets and set an owner password.
3. Run `pnpm db:migrate`, then `pnpm smoke`. Optional: `pnpm demo` creates one fixture carousel with no paid calls.
4. Run `pnpm dev` and open http://localhost:3100. Set up audience and connect a simulated account to explore.
5. In embedded mode, use **Run due jobs locally** from the calendar. Do not launch a separate worker/migration process while the embedded database is open in the web process.
6. For web and worker together, use external Postgres. `POSTGRES_PASSWORD=... docker compose up -d db` starts a local Postgres service on port 5434. Set DATABASE_URL accordingly; run migrations before starting web/worker.

The sandbox used during implementation cannot bind a local socket or access Docker. Browser and Docker checks must be completed in an unrestricted local/CI environment; source files are not evidence those checks passed.

## Live provider setup

- Configure a professional Instagram account, Meta app ID/secret, HTTPS APP_URL, exact callback URL, required scopes/access, and pinned API version. Complete OAuth and the read-only probe from Settings.
- Set `PROVIDER_MODE=live`, configure search/text/Gemini image/TTS models and keys, and verify the selected providers' current prices and API compatibility. The image and TTS adapters target the documented Gemini Interactions API.
- Set maximum per-call USD-cent estimates conservatively, then explicit per-content/daily/monthly caps in Settings. Report actual billed costs in Operations; unresolved requests continue consuming their reservations.
- Enable real posting only by deliberately setting `DRY_RUN=0`. Mock/fixture content is rejected by the live publishing path even if dry-run is later disabled.
- Configure a separate Telegram bot, owner/chat IDs, and random webhook secret. Register the webhook with Telegram's `setWebhook`, using `/api/telegram` and the same secret token. This registration is an explicit operator action, not an unauthenticated setup endpoint.
- Owner-enable daily generation only after direction/costs are configured. Unattended publication additionally requires five manually approved real posts and a passing source-grounded editorial review. A critic is not proof of factual correctness or viral potential.

## Production release

1. Provision separate managed Postgres, private S3-compatible bucket, web service, and always-on worker. Use environment secrets, not files committed to Git.
2. Set production mode, HTTPS APP_URL, live providers, and `MEDIA_STORAGE=s3` with bucket/endpoint/region/credentials. Final delivery uses `/api/media/<opaque-id>`; private originals return 404 through this route.
3. Run `pnpm db:migrate` exactly once as a release step. Do not modify already-applied migrations.
4. Build `Dockerfile.web` and `Dockerfile.worker`. Run `/api/readiness` and inspect the worker heartbeat. Web and worker must point to the same Postgres/bucket and encryption key.
5. Run typecheck/lint/tests/build; run `pnpm test:e2e` against a separate local mock environment with a matching Playwright browser. `PLAYWRIGHT_EXECUTABLE_PATH` is optional for an explicitly installed browser; use the matching Playwright release where possible.
6. Review actual test content and obtain deliberate authorization before publishing image/carousel/Reel smoke posts. Verify their IDs, media, captions, and metrics; record outcomes.
7. Keep reviewed operation until timing, costs, and recovery are demonstrated. Enable unattended posting only with the owner's explicit setting after the pilot.

Docker and CI definitions have been prepared, but cloud resources and a live deployment have not been provisioned or verified by the implementation session.

## Uncertain publication

Pause publication first. Inspect the account, the known media containers, and the stored attempt. Do not click retry because a request timed out.

If a post exists, enter its numeric media ID in Operations, confirm it is the actual post, and reconcile. The app verifies that ID appears among the connected account's latest 100 media before updating local records. If not found or identity is uncertain, investigate manually; the app does not guess from similar captions.

If a request was never accepted, preserve the original attempt record, inspect current container state, and prepare a fresh reviewed revision after investigation. No automatic reset of a possibly successful attempt is provided.

## Failed production and billing

Inspect worker error, provider response audit ID, cached assets, and cost reservations. Completed asset keys are reused. A request with unknown billing retains its reservation and cannot be blindly replayed under the same key. Recover output from the provider using a recorded interaction ID where possible; otherwise reconcile billing and create a new reviewed idea. Production retries are deliberately not a generic UI button.

An orphaned uploaded file can remain after a storage/database failure. Inventory it against the assets table before deleting it. Never delete active delivery assets, and retain media long enough for Meta processing/retries. Private bucket permissions must remain enabled.

## Backup and restore

- Production: use provider point-in-time recovery plus `pg_dump --format=custom` and a documented `pg_restore` procedure into a separate empty database. Enable object versioning/retention separately and retain the token-encryption key in the secret manager. Database backup alone cannot restore media or decrypt tokens without that key.
- Embedded local mode: stop web/worker, then run `pnpm backup:local`. Restore a PGlite tar snapshot into a **new** data directory using its `loadDataDir` option; never overwrite the active database. Copy `.local/assets` as a separate private backup.
- Pause before restoration. Compare restored queued/publishing attempts against actual Instagram media before resuming. The local PGlite snapshot/load mechanism is exercised by an automated test. Production-provider backup/PITR and bucket restore are still external acceptance checks.

## Health and alerts

`/api/health` reports process liveness; `/api/readiness` checks environment and database migration access. Operations displays worker heartbeat, failed jobs, uncertain publications, and pending costs. Connect hosting alerts to readiness/worker failure; no external alert destination has been configured here.

Check expired/revoked tokens, missing metrics, and quota errors before interpreting low reach as a content problem. Late posts are skipped, not released in an outage-recovery burst.
