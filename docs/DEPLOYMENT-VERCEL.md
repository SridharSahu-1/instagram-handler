# Vercel deployment plan

Status: Buffer-key redeployment `dpl_5XyzhjyLGmjzfmGnvUtxcV52tozW` (application commit `67c72d8`) is READY at https://instagram-handler.vercel.app. Production migrations completed through 0007. Anonymous health/readiness return 200 and the app opens owner login. R2 environment setup is complete; object access is untested. Buffer key is included; channel authorization/discovery, worker hosting, generation providers and a real publication pilot remain pending. DRY_RUN=1.

Earlier checkpoints below document setup history; this status is the current verified state.

## Architecture

| Service                              | Responsibility                                         | Owner input                                                    |
| ------------------------------------ | ------------------------------------------------------ | -------------------------------------------------------------- |
| Vercel                               | Next.js dashboard, authentication, OAuth, API handlers | Vercel account/team                                            |
| External Postgres                    | Accounts, encrypted tokens, approvals, jobs, analytics | Database connection URL; pooled connection recommended for web |
| Private S3-compatible bucket         | Original and final media                               | HTTPS endpoint, bucket, region, access key, secret key         |
| Separate continuously running worker | FFmpeg rendering, generation, due publishing, metrics  | A computer kept awake or a container host                      |
| Meta                                 | Instagram connection and publishing                    | Professional Instagram account and Meta developer app          |

Vercel does not replace the persistent worker. A local worker stops when its computer sleeps. Web and worker must share the database, storage, app URL and token-encryption key. Keep the app independent of X Handler.

## 1. Prepare services and credentials

Create a Postgres database and a private S3-compatible bucket. Configure these server-side values privately in Vercel project environment variables and the worker environment:

```dotenv
APP_URL=https://instagram-handler.vercel.app
DATABASE_URL=YOUR-EXTERNAL-POSTGRES-CONNECTION
SESSION_SECRET=YOUR-INDEPENDENT-RANDOM-SECRET-AT-LEAST-32-CHARACTERS
TOKEN_ENCRYPTION_KEY=YOUR-DIFFERENT-RANDOM-SECRET-AT-LEAST-32-CHARACTERS
OWNER_PASSWORD=YOUR-STRONG-PASSWORD-AT-LEAST-12-CHARACTERS
PROVIDER_MODE=live
DRY_RUN=1
MEDIA_STORAGE=s3
S3_ENDPOINT=https://YOUR-STORAGE-ENDPOINT
S3_BUCKET=YOUR-PRIVATE-BUCKET
S3_REGION=YOUR-STORAGE-REGION
S3_ACCESS_KEY=YOUR-ACCESS-KEY
S3_SECRET_KEY=YOUR-SECRET-KEY
```

Do not reuse the local demo password or X Handler secrets. Retain the encryption key in a private backup: changing it makes stored Instagram tokens unreadable. Do not paste credentials into chat or commit environment files. Live mode does not itself enable paid generation: provider keys, models and nonzero budgets are separate requirements.

## 2. Deploy the web shell

Use the connected Vercel deployment tools when available. If they are unavailable, an owner can run the installed Vercel CLI in a normal local terminal:

```sh
cd /Users/sridharsahu/Codes/Practice/instagram-handler
vercel login
vercel deploy --prod
```

Select the intended account/team and create a separate project for this folder. The checked-in `vercel.json` specifies Next.js and a frozen pnpm install. `.vercelignore` excludes local credentials, media and database directories. Never upload `.env.local` as source.

An unconfigured deployment should display `/setup`, which only lists configuration labels. This is a web-shell deployment, not evidence the content pipeline works. Once the stable production URL exists, set `APP_URL` to it, configure the environment and redeploy. Keep preview deployments disconnected from the production database, bucket and Instagram account.

## 3. Database and worker

The Vercel release command `pnpm build:vercel` runs the existing checksummed migrations before building when `VERCEL_ENV=production` and a database URL is configured. Previews and unconfigured shells do not run migrations. Deploy production releases serially. You can also run `pnpm db:migrate`, then `pnpm smoke`, from a trusted environment configured for the production database. Stop the embedded local database first; production must use external Postgres.

Start `pnpm worker` from an environment with Node, dependencies, FFmpeg and ffprobe, or deploy `Dockerfile.worker` on an always-on container host. Keep automatic generation/publication off until setup and budgets are reviewed. Verify `/api/readiness`, owner login and the worker heartbeat in Operations. `/api/health` alone only proves liveness.

## 4. Required media adaptation before full Vercel release

The current manual upload action sends files through the web server, and `/api/media/[id]` buffers stored files into its response. These paths require adaptation for large videos on Vercel: direct browser-to-storage uploads and streamed or signed storage downloads. Raising Next.js's body-size setting does not bypass Vercel's platform limit. Do not call a successful shell deployment a complete video deployment.

Verify the final storage delivery URL is fetchable by Meta, originals remain private, large uploads and playback work, and replacement uploads cannot mutate an approved revision. [Vercel Functions limits](https://vercel.com/docs/functions/limitations).

## 5. Connect Instagram and optional providers

Configure `META_APP_ID`, `META_APP_SECRET` and the supported API version. Register the exact callback `${APP_URL}/api/instagram/callback` in the Meta developer app. Complete Instagram OAuth from Settings using a professional account and verify the read-only capability probe.

For AI generation, configure text endpoint/key/model, Gemini image and speech models/key, conservative per-call estimates, and explicit per-post/daily/monthly caps. See `.env.example` for names. Public-feed idea discovery does not require paid generation credentials. Telegram notifications additionally require a dedicated bot, owner/chat IDs and webhook secret; they are optional for dashboard use.

## 6. Acceptance before live operation

- Pass typecheck, lint, relevant tests and production build.
- Verify production database migrations, login, storage, large-media upload/playback and worker heartbeat.
- Complete browser checks and a worker restart/recovery exercise.
- Verify provider compatibility and costs before deliberately running paid requests.
- Review actual image/carousel/Reel content and authorize each public smoke test before setting `DRY_RUN=0`.
- Verify publication IDs, captions, timing and supported insights; then run a reviewed pilot with a spend cap.
- Configure database/bucket backups and alerts before unattended operation.

No public publication, paid generation, successful cloud deployment or production storage validation is implied by local tests. Hosting, storage and generation may incur charges; select plans and budgets before enabling them.

## Current owner inputs

The generated session secret, token-encryption key and owner password are retained in `deploy/private/production-access.env` with mode 0600. After explicit owner permission, they were stored as sensitive variables in Instagram Handler’s Vercel production environment. No credential values were printed in chat or included in the source archive. Production settings use `DRY_RUN=1`.

Media bucket credentials, Meta authorization and generation provider settings remain owner inputs. Database migrations, worker deployment and large-media adaptation remain release tasks.

For Telegram, create a dedicated bot using [BotFather](https://t.me/BotFather), send `/newbot`, and save its token in `TELEGRAM_BOT_TOKEN` in the ignored private `deploy/private/telegram.env` file. Open the new bot and press Start. The owner/chat IDs can then be obtained from the new bot’s updates. A random webhook secret has already been generated in that private file. Do not paste the token into chat or reuse the X bot. Configure the token, IDs and secret in production/worker environments, then deliberately register the HTTPS `/api/telegram` webhook after database readiness passes. Telegram remains unconnected until those steps are performed.

Implemented Telegram behavior: final-review messages with a dashboard preview link and revision-bound Approve/Skip buttons; owner/chat-restricted `/pause` and `/resume`; `/status`, `/new` and `/stats` provide dashboard links. The bot does not currently generate content directly from a Telegram message.

Official setup reference: [Telegram bot tutorial](https://core.telegram.org/bots/tutorial).

Telegram setup update: verified the supplied token identifies `@Insstaa98_bot`, and saved the token and generated webhook secret as sensitive production Vercel variables. Owner/chat IDs are waiting for the owner to send `/start` to the bot. No webhook registration or owner-directed test message has been performed yet.

Latest Telegram checkpoint: production database migrations are verified complete and readiness returns 200. Owner/chat IDs were obtained from the owner’s new `/start` update and saved in Vercel. A verification message was accepted by Telegram. `/start` and `/help` welcome replies have been implemented and locally checked. The final native upload to the existing project is waiting for Vercel email identity verification; the webhook is still intentionally unregistered until the final owner-allowlisted deployment is live.

Server-side registration: `pnpm telegram:setup` uses the production environment directly, checks readiness and bot identity, refuses to overwrite a different webhook, preserves pending updates, registers owner-scoped commands and exercises the deployed owner `/help` handler. The production-only `TELEGRAM_SETUP_ON_DEPLOY=1` flag runs this once after the release build; set it back to 0 after success. Never place bot credentials in a browser page global. The private `telegram.env` remains the local backup; runtime secrets stay in Vercel.

Canonical production URL: use `https://instagram-handler.vercel.app` for APP_URL, Instagram OAuth and Telegram webhook registration. The team-suffixed alias redirects anonymous clients to Vercel SSO under this project’s protection settings. Public readiness was verified with an isolated browser session; keep the protected aliases for deployment access. The owner dashboard still enforces its app password.

Final verified Telegram state: connected to `https://instagram-handler.vercel.app/api/telegram`, with owner/chat allowlisting and `/start`, `/help`, `/status`, `/new`, `/stats`, `/pause`, `/resume` command menu. `/new`, `/status` and `/stats` link to the studio; direct conversational content generation is not implemented. The authenticated owner help-response check succeeded in production. `TELEGRAM_SETUP_ON_DEPLOY=0` prevents repeat setup on ordinary releases.

## Caption release checkpoint

Production release `dpl_B99QYUqfg8SuUW2QTo6AK8mQAHrK` is READY on https://instagram-handler.vercel.app. Cloud migration/build logs passed through migration 0006 (mostly English post captions/subtitles with occasional Romanized Hindi; Hindi narration retained). Anonymous health/readiness/setup return 200; unsigned Telegram returns 401. Source package JSON SHA256: `60c6b7022744aa3d4e4ed886b80a05a067ee816ef91cfc74ed3cb1d8d1e9b0c6`. Validation: 76 tests, typecheck, lint, production build. Storage configuration, generation providers/spend limits, worker hosting and Instagram authorization remain pending.

## Buffer branch (not deployed)

`feature/buffer-publishing` adds migration 0007, Buffer channel selection and due-worker publishing through a server-only BUFFER_API_KEY configured on both hosts. Follow [BUFFER.md](./BUFFER.md) before release. Local verification passed 96 tests, typecheck, lint and build; browser verification is blocked by local socket permissions. Current production remains unchanged. R2 credentials are present in Vercel, but successful redeployment/storage access is still unverified.

## Buffer release verification

Released application commit `67c72d8` on 10 November 2026. Cloud migrations, compilation and build passed; primary alias assigned. Anonymous health/readiness 200, root/Settings redirect to login, unsigned Telegram 401. No Buffer API key is configured yet. See [BUFFER.md](./BUFFER.md) for the remaining setup. The prior “not deployed” entry records the implementation checkpoint before this release.
