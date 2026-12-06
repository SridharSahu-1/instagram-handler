# Instagram Handler

A standalone Instagram content studio. No files, runtime services, credentials, or database are shared with X Handler.

The app now includes audience setup, research/concepts, image/carousel and Reel production, final review, calendar, Telegram hooks, publishing, insights, daily planning, spending controls, and recovery screens. Local mock paths and media renders have been exercised. Live integrations and production deployment remain separate acceptance gates; see the verification log before enabling real publication.

On **Ideas & research**, the app suggests topics before you enter one yourself. Click **Find trending ideas** to discover relevant public news and Hacker News discussions without a paid model. Suggestions include hooks, original angles, recommended formats, source dates, available community traction, and an editorial opportunity score. Use **Develop this idea** to carry its evidence into concept generation. Public-feed availability is not guaranteed; unavailable feeds and evergreen fallbacks are labeled. These signals do not verify that a topic is viral on Instagram. Public news discovery currently uses an English-language feed. Live shortlists expire after six hours; the app does not perform paid research during discovery unless you opt into configured search.

## Local setup

```sh
pnpm install --frozen-lockfile
cp .env.example .env.local
# Replace the password and both secrets in .env.local.
pnpm db:migrate
pnpm smoke
pnpm dev
```

Open http://localhost:3100 and use your configured owner password. For this workspace's initial local setup the password is `local-instagram-studio`; change it before exposing the app. Dry-run and mocked providers are enabled. A simulated Instagram connection is explicitly labeled and cannot publish to Instagram.

Embedded PGlite runs genuine Postgres locally without Docker. It permits only one process per database directory: stop the web/worker before running migration or smoke commands. Production uses external Postgres. Never run multiple PGlite processes against the same directory.

This workspace already has a local mock account, audience profile, and rendered carousel awaiting approval. To populate a new local database, run `pnpm demo` before starting the web process. In embedded mode use **Run due jobs locally** from the calendar. For concurrent web and worker operation, use external Postgres and `pnpm worker`.

Mock Reels contain a fixture tone rather than real speech. Live narration and illustrations require configured providers and spending limits. The live publisher rejects fixture drafts even if dry-run is later switched off.

## Verification

```sh
pnpm typecheck
pnpm lint
pnpm test
pnpm build
pnpm test:e2e # needs pnpm dev running and a matching Playwright browser
```

Tests use isolated in-memory databases and mocked network responses. No paid provider calls or public posts run in tests.

## Default content style

New live posts, carousels and Reels use the photographic standard: matching media, natural-speed narration, measured captions and source provenance. **Generate automatically** researches, finds and checks licensed photographs, then renders finished content on Vercel without uploads or scene checkboxes. Manual editing/uploading remains optional; final publishing approval is retained. Missing or unsuitable sources stop generation without a generic or paid fallback. Existing approved drafts remain unchanged. See [docs/AUTOMATIC-GENERATION.md](./docs/AUTOMATIC-GENERATION.md) and [docs/PRODUCTION-STANDARD.md](./docs/PRODUCTION-STANDARD.md).

## Connect Instagram

**Buffer:** Connect your Creator/Business Instagram account in Buffer, create a personal API key and save `BUFFER_API_KEY` privately on both the web app and worker. In Settings, choose **Load Instagram channels from Buffer**, then select the exact channel. No personal Meta developer app is needed. The studio retains scheduling/approval until the due worker run, then hands off to Buffer; a handoff is not counted as publication until Buffer reports `sent`. Keep `DRY_RUN=1` during setup. Full instructions and limits: [docs/BUFFER.md](./docs/BUFFER.md).

**Direct Meta (alternative):** Configure your own Meta Instagram app ID/secret, a professional account, and the exact `${APP_URL}/api/instagram/callback` redirect URI. Configure supported scopes/access in the Meta dashboard, then connect from Settings. The read-only capability probe does not claim to verify publication or all metrics. Publication smoke tests require deliberate authorization for actual public content.

Credentials are encrypted at rest; remote API failures do not expose token-bearing URLs or upstream response bodies. Production rejects mock providers, embedded Postgres, placeholder credentials, and non-HTTPS configuration.

See [BUILD-PLAN.md](./BUILD-PLAN.md), [ALGORITHM-RESEARCH.md](./ALGORITHM-RESEARCH.md), and [docs/PROGRESS.md](./docs/PROGRESS.md) for scope and verified phase status.

Deployment, provider configuration, and recovery procedures: [docs/RUNBOOK.md](./docs/RUNBOOK.md). Reviewed content can render on demand in Vercel from Ideas; see [docs/VERCEL-RENDERING.md](./docs/VERCEL-RENDERING.md). Production uses external Postgres, HTTPS, and private S3-compatible storage. Scheduled publication and unattended planning still need the separate scheduling worker. No public posts or paid provider calls were made during the build.
