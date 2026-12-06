# Instagram Handler: executable build plan

Status: ready for implementation. Updated: 8 November 2026.

Quota/quality checkpoint, 12 November 2026: repair saves research and validated results, queues bounded free-provider waits, reduces image/planning calls, removes generic scored fillers and improves new Reel story/motion treatment. Mock/browser/local-render evidence is in [docs/PROGRESS.md](./docs/PROGRESS.md); no quota-consuming live AI probe was used for this repair. Release `dpl_Cscr2mbfU6kALARMcDaogLBPPKX1` is promoted. Focused tests, typecheck, lint, build, mock browser and production shortlist/telemetry/playback checks passed; no live model call was used for this repair.

Owner-approved diagram checkpoint, 12 November 2026: abstract claims may use clearly labeled, locally rendered explanatory diagrams checked against each exact sentence. Concrete subjects retain matched photographs and final publishing approval is unchanged. All 25 focused tests, typecheck, lint and build passed; four diagram tests passed again after rejection-cache cleanup. Release `dpl_FrnWgxKam9YqCvqWUrds6ZBfavuV` is promoted. The reported real Reel completed narration and rendering as draft `43a3ab80-c454-490c-9d47-5d14161b8ea4`; production playback/range checks passed, with final publishing approval still pending. Details are tracked in [docs/PROGRESS.md](./docs/PROGRESS.md).

Photo discovery recovery checkpoint, 12 November 2026: added keyless Wikimedia Commons alongside bounded Openverse searches, saved progress and one simpler-query recovery plan. Enabled the existing free Groq Qwen vision route with three-image batches and saved quota waits. All 30 focused tests, typecheck, lint and build passed. Release `dpl_AYKHFwu5bQQphXw9HvfnDiLXx5gc` is promoted and production login/dashboard verification passed. Live retries verified scene 1 and quota-aware continuation; the abstract-topic Reel outcome is tracked in [docs/PROGRESS.md](./docs/PROGRESS.md). No live Reel completion is claimed from source discovery alone.

Login reliability checkpoint, 12 November 2026: production logs reproduced stale Server Action IDs causing HTTP 409 before password verification. Login now uses a stable native `/api/login` POST with existing authentication/lockout, same-origin enforcement and HTTP 303 navigation. All 11 focused authentication tests, typecheck, lint, build and isolated browser verification passed. Release `dpl_8p9aPiQNWpf1WDsmG2pSC3VwcibM` is promoted; real staged and production owner login/dashboard verification passed. Details are in [docs/PROGRESS.md](./docs/PROGRESS.md). Live Reel acceptance remains separate.

This is the implementation sequence for the fully standalone app. It supersedes the delivery outline in PLAN.md; PLAN.md remains the product/architecture context and ALGORITHM-RESEARCH.md remains the source-backed ranking research.

Extended Reel checkpoint, 26 November 2026: Ideas accepts 15–180-second targets, checked photographic motion clips, animated diagrams and an original 2D cat-story workflow. The local renderer caches individual shots and uses measured dialogue for the final edit. See [docs/PROGRESS.md](./docs/PROGRESS.md) for verification and deployment status.

## 1. Release contract

The first production release must complete this loop:

```text
Audience + brand setup
  -> research + ranked ideas
  -> three concept options
  -> one image / carousel / narrated Reel
  -> final preview + revision-bound approval
  -> scheduled Instagram publication
  -> measured performance + next-content recommendations
```

Required: single-image posts, image carousels, original generated illustrations, narrated video composition, dashboard, Telegram, scheduling, manual handoff, insights, cost limits, and account-specific experimentation.

The video MVP generates finished videos from scripts, images, original recordings, animation, narration, and subtitles. Fully generative text-to-video clips are an optional later enhancement. Generated images are part of the MVP, alongside precise template rendering.

The initial user is one owner operating one Instagram professional account. Niche, audience geography, and language are onboarding fields. AI/coding in English is only a demo preset. Production generation remains disabled until the owner completes these fields and sets a spend limit.

Out of first release: multi-user SaaS/billing, automated follows/likes/DMs, automatic comment posting, Stories, native music selection, competitor-private analytics, and unverified viral prediction scores.

Owner default, 12 November 2026: all new live media follows the approved photographic, speech-synced standard in [docs/PRODUCTION-STANDARD.md](./docs/PRODUCTION-STANDARD.md). Production requires reviewed source media for each exact sentence/slide and waits when it is missing. Existing approved content is preserved; fixtures stay distinguishable.

Release checkpoint, 12 November 2026: Vercel on-demand rendering deployed and promoted as `dpl_FaHCfDuRiY5vQWVRJgP3gtJeACBR`. Full suite passed 133 tests; final focused render/queue tests, typecheck, lint, build and the owner browser Render-to-draft flow passed. The exact cloud build rendered a 1080 × 1920 H.264/48 kHz AAC synthetic Reel and verified private storage writes/reads. Owner-requested rendering no longer needs a standalone worker. Unattended scheduling still does; live reviewed speech/content acceptance, public publication and M7 remain open. See [docs/VERCEL-RENDERING.md](./docs/VERCEL-RENDERING.md) and [docs/PROGRESS.md](./docs/PROGRESS.md).

## 2. Independence and repository

Latest owner instruction, 12 November 2026: the Generate action must automatically research, select and inspect licensed photographs, then render finished posts/carousels/Reels without uploads or scene-by-scene owner selection. Automated image checks replace mandatory manual source review for that path; final revision-bound publishing approval and all provider/budget/pause protections remain. Manual upload/editing stays optional.

Automatic workflow implementation checkpoint: default UI, keyless source discovery, per-scene pixel review, source attribution and Vercel job continuation are implemented. Full suite passed 142 tests before the final reliability additions; final focused suite passed 30 tests and the mock browser completed automatic image/Reel drafts. Live free-provider acceptance remains open following HTTP 503/429 and source-selection failures; do not equate fixture/browser success with a completed real narrated Reel. See [docs/PROGRESS.md](./docs/PROGRESS.md).

Automatic workflow deployed: `dpl_HbMBMrWnshhTQsRWT8F1mrDEMMm6` is READY and promoted to the canonical Vercel URL. Authenticated production verification confirms an enabled automatic Generate action with no required upload or review checkbox inputs, healthy web/database, private owner authentication and dry-run preserved. The external live generation gate described above is still open.

Everything lives in `instagram-handler/`: package manifest and lockfile, application code, migrations, worker, Docker files, tests, configuration, documentation, and CI. No imports, credentials, database tables, jobs, or deployment dependencies are shared with `x-handler/`.

Use an independent repository boundary when creating the Git repository; do not initialize a repository inside an existing tracked repository without inspecting the workspace first. The acceptance check is an isolated install/build/run with the X project absent.

```text
instagram-handler/
  app/                       dashboard, authentication, API handlers
  components/                previews, calendar, analytics, settings forms
  lib/
    auth/                    owner sessions and action authorization
    db/                      schema, migrations access, transactions
    jobs/                    queue, leases, state transitions, retries
    instagram/               OAuth, API client, capabilities, publication, insights
    research/                source adapters and source packs
    content/                 briefs, concepts, scripts, captions, quality checks
    media/                   templates, provider contracts, storage, validation
    learning/                comparisons, experiments, recommendations
    telegram/                bot, previews, owner callbacks
    costs/                   reservation, ledger, reconciliation
  worker/                    job runner and rendering subprocesses
  scripts/                   migrate, smoke, render samples, capability probe
  tests/                     unit, integration, failure cases, end-to-end
  drizzle/                   generated migrations
  Dockerfile.web
  Dockerfile.worker
  compose.yaml
  .env.example
```

## 3. Technical decisions

| Concern | Decision |
| --- | --- |
| Web application | Next.js App Router, TypeScript, React, Tailwind; locally owned modules |
| Data | Postgres + Drizzle migrations |
| Jobs and scheduling | Postgres-backed job table, leased polling worker, persisted workflow transitions |
| Media | Satori/Resvg-style layout rendering, final image conversion, FFmpeg + ffprobe in worker |
| Text generation | Provider adapter using the existing X project's fallback approach as a reference |
| Image and speech generation | Separate configurable image-generation and TTS adapters; choose supported providers in milestone M0 |
| Storage | S3-compatible object storage; private originals and Meta-fetchable final delivery URLs |
| Notifications | Separate Telegram bot, owner allowlist, dashboard as source of truth |
| Packaging | Separate web/worker containers; local Postgres through Docker Compose |
| Verification | Typecheck, lint, unit/integration tests, browser end-to-end tests, sample rendering |

Use one orchestration mechanism for v1: the database job runner. Do not add Redis, a second workflow engine, or a workflow SaaS alongside it. This reduces moving parts at single-account volume. The worker also performs short publishing/metrics jobs; rendering runs in a bounded subprocess with a heartbeat so a long render cannot starve due publication work.

Production target: an always-on container host for web and worker, managed Postgres, and object storage. Select the actual host and providers in M0 after checking current capabilities, prices, and account availability. Do not promise a free deployment or quote unverified prices.

Resolve and pin package versions at implementation, read current official documentation for the selected libraries, and record the decisions in `docs/DECISIONS.md`. Existing X package versions are reference data, not automatic dependency pins for this app.

## 4. Persisted contracts

Use explicit, validated structured objects between steps:

- `ContentBrief`: audience, problem, pillar, source IDs, format, language, payoff, freshness, experiment hypothesis.
- `Concept`: hook, outline, caption direction, visual approach, editorial critique, estimated production cost.
- `Storyboard`: ordered scenes, narration, source assets, timing, captions, safe-area preset, music provenance.
- `ContentRevision`: immutable script/caption/asset-manifest version with content hash.
- `PublishPlan`: account, revision, scheduled UTC time, audience timezone, allowed lateness, approval mode.
- `MetricsSnapshot`: media, post age, observed timestamp, capability/version, raw values, normalized nullable values.

Minimum schema:

| Tables | Essential fields/invariants |
| --- | --- |
| `accounts`, `oauth_credentials` | Instagram ID, mode, scopes, encrypted tokens, expiry, connection state |
| `brand_profiles`, `settings` | audience, language, timezone, visual presets, caps, pause and approval settings |
| `sources`, `ideas` | URL, retrieval date, extract, audience fit, novelty, pillar, research status |
| `drafts`, `content_revisions` | format, current revision, immutable revision hash, sources, hypothesis |
| `assets` | revision, kind, object key, checksum, dimensions, duration, provider/job ID, provenance |
| `jobs` | type, due time, dedupe key, lease owner/expiry, heartbeat, attempt, status, error |
| `approvals`, `scheduled_posts` | approved revision hash, actor, scheduled time, current state, cancellation |
| `publish_attempts`, `published_media` | container IDs, attempt state, remote media ID, permalink, actual time |
| `metric_snapshots`, `learning_evaluations` | unique media/checkpoint, raw response, nullable metrics, evaluation version |
| `experiments`, `model_state` | assignment, comparison group, baseline, observations, uncertainty |
| `cost_reservations`, `cost_events`, `audit_logs` | estimated/actual spend, job/action ID, actor, result |

Use uniqueness and transactions to enforce job deduplication, one active publish attempt per scheduled post, one publication record per revision/account, and one learning evaluation per media/model version. A remote publication can still have an ambiguous outcome; local constraints do not provide external exactly-once delivery.

## 5. Screens and owner actions

1. **Setup:** owner login, connect Instagram, brand/audience, providers, spend caps, test mode.
2. **Overview:** connection health, today's work, next post, render failures, spend, pause switch.
3. **Ideas:** research evidence, relevance/novelty, choose or reject idea, enter own topic.
4. **Draft studio:** concept selection, script/caption editor, slide ordering, Reel preview, regenerate with feedback.
5. **Review:** final revision, quality issues, sources, cost, slot explanation; approve, reject, edit, post now, export.
6. **Calendar:** scheduled posts, audience-local time, reschedule, cancel, readiness warnings.
7. **Posts and analytics:** actual publication, supported metrics, mature comparisons, experiment results.
8. **Settings and operations:** providers, credentials status, cadence, learning, caps, logs, reconnect.

Telegram supports `/new`, `/status`, `/pause`, `/resume`, `/stats` and the same revision-bound approval actions. Use authenticated dashboard links for large video playback. Bot callbacks carry opaque action IDs; the server verifies owner, current state, and revision.

## 6. Build sequence

### M0 — Bootstrap and prove integration access

Tasks:

- Create the isolated project, environment validation, basic owner login, database migration tooling, and health endpoint.
- Configure the Meta app and professional account; implement OAuth state verification, encrypted token storage, expiry handling, and disconnect.
- Build an Instagram capability probe for scopes, account ID, publication readiness, media requirements, and supported insights.
- Select text, image, and speech providers using current documentation and prices; record budgets and capability constraints.
- Create fixture media locally. Test image and Reel publication on a designated account only after deliberate authorization for the specific public test content.

Done when: the app connects and reads capabilities; permitted public smoke tests return media IDs/permalinks and supported insights. If external account access is pending, keep that gate explicitly open and build fixture/manual paths in parallel. Unavailable live tests must not be reported as passed.

### M1 — Reliable job and publishing foundation

Depends on: bootstrap/schema; real API path depends on M0 access.

- Implement due-job polling, leases, heartbeat, crash recovery, bounded retries, backoff, and failed-job inspection.
- Add the state machine: `researching -> concept_review -> producing -> final_review -> approved -> scheduled -> preparing -> publishing -> published`, plus `failed`, `canceled`, and `needs_reconciliation`.
- Add draft revisions, approval binding, pause/cancel behavior, timezone conversion, and event logging.
- Implement manual upload of an image/Reel and scheduled publication before AI generation.
- Persist media containers, poll readiness, check current publishing-limit usage, and reconcile ambiguous publication responses before retrying.
- Add basic metric snapshots from the first published fixtures so later features have real data.

Done when: an uploaded, approved asset survives a web/worker restart and publishes once in the normal path; ambiguous outcomes enter reconciliation; old approvals cannot publish edited content.

### M2 — Research, branding, and concept generation

Depends on: M1 foundations. Can proceed with mocked provider results while account access is pending.

- Build brand/audience onboarding and editable niche presets.
- Adapt relevant search/RSS/source-pack patterns from X into local modules.
- Create daily candidate collection, evidence storage, deduplication, freshness checks, and an evergreen fallback.
- Generate three structured concepts, critique them, and select one before rendering.
- Add source checking, unsupported-claim detection, novelty review, edit history, and owner feedback.
- Tag every selected idea with a viewer, payoff, and testable creative hypothesis.

Done when: a topic produces three editable concepts with supporting sources; weak research is surfaced or skipped instead of fabricated.

### M3 — Complete image and carousel vertical slice

Depends on: M1 + M2.

- Implement brand templates for one image and 5–8-slide carousels, with exact text/layout composition.
- Integrate real image generation for supporting original visuals; separate generated artwork from rendered typography.
- Render and validate final JPEGs, slide order, dimensions, asset provenance, caption, and supported alt text.
- Add previews, regeneration feedback, Telegram notifications, approval, scheduling, and downloadable manual handoff.
- For carousels, implement child containers and a parent publication; retain recovery state for each.

Done when: a researched idea becomes a generated image/carousel, receives final approval, is published, and appears in analytics. A revision edit cancels the stale scheduled revision and requires renewed approval.

### M4 — Complete narrated Reel vertical slice

Depends on: M3 pipeline; shares job infrastructure from M1.

- Generate a script and storyboard with a clear opening and demonstrated payoff.
- Support owner-uploaded recordings, generated images, diagrams, and template animation.
- Generate narration at its natural rate, create verified word/segment timing using provider alignment or a transcription/alignment step, and compose captions. Bind each shot to its spoken segment; do not infer visual subjects from equal time slots or stretch speech to fill a preset runtime. Shorter scripts keep their natural length without silent padding.
- Compose at 1080 × 1920 with owner-selectable 15–180-second targets for new automatic Reels. Use measured natural speech and cache encoded scenes independently.
- Add cover creation, phone-sized preview, audio-level checks, missing-frame checks, encoding validation, and final asset upload.
- Allow scene-specific regeneration and cache unchanged intermediate assets.
- Connect final approval, scheduled Reel publishing, metrics, and manual export.

Done when: a sourced brief produces a complete narrated video with synchronized subtitles; a worker crash resumes safely without automatically regenerating completed paid assets.

### M5 — Analytics and experiment reporting

Depends on: M3/M4 published posts; metric ingestion begins in M1.

- Collect +1h, +6h, +24h, +72h, and +7d snapshots with backfill and provider-aware rate budgets.
- Keep unavailable metrics null; retain raw data and selected API version for audit/debugging.
- Show views/reach, supported watch metrics, likes/reach, shares/reach, saves/reach, and cost.
- Compare posts of the same format, age, and appropriate duration band. Separate trial/normal and paid/organic observations.
- Add weekly reports with observations, uncertainty, failed experiments, and proposed next actions.
- Exclude manual posts from model training until sufficient metrics are provided; mark manual entries with provenance.

Done when: delayed/missing/corrected metrics produce truthful reports, and cumulative snapshots are neither summed nor learned from repeatedly.

### M6 — Adaptive planning and optional autopilot

Depends on: M5; meaningful optimization additionally depends on enough mature account data.

- Begin with balanced topic/format rotation and a few audience-local posting windows.
- After a provisional 20–30 mature-post checkpoint, evaluate whether evidence supports learning recommendations; retain rotation when it does not.
- Add pooled timing estimates and a conservative topic/format bandit using an account-relative mature-performance outcome. Store reward definitions/model versions and keep outliers from dominating.
- Maintain approximately 20% exploration as an initial configurable policy, not a platform rule. Explain recommendations with sample counts and comparable results.
- Add an explicit owner-enabled autopilot mode after reviewed runs pass. Enable only approved content categories and configured quality/spend/cadence limits.
- When autopilot cannot establish readiness or quality, skip the slot and explain why.

Done when: the system can explain a recommendation from observations, corrections do not double-count rewards, and insufficient evidence is shown honestly. Do not hold the core app release until 30 days of results exist.

### M7 — Production release and recovery exercise

Depends on: M0 live access, M1–M5, and operational checks. M6 may remain in cold-start mode.

- Deploy isolated web/worker/database/storage, run migrations, verify backups and restore, and configure alerts.
- Verify persistent job timing on an always-on worker; measure actual publication lateness and enforce allowed windows.
- Complete one authorized live image/carousel/Reel cycle as supported by the test account and record results.
- Run a short reviewed pilot with a capped cadence and spend limit. Promote to unattended operation only through the explicit setting.
- Publish setup, provider replacement, reconnect, restore, job replay/reconciliation, and pause runbooks.

Done when: release checklist passes and unresolved external limitations are visible in the app/runbook.

## 7. Scheduling, publication, and retry rules

- Keep UTC instants plus an IANA audience timezone; distinguish one-time rescheduling from recurring local-time slots.
- Generate ahead of time. Separate render readiness from the publication deadline. Create external containers within their validated lifetime and allow processing lead time.
- Recheck account, approved revision, pause, cancellation, readiness, and publishing allowance immediately before the API request.
- If the allowed window is missed, notify and reschedule/skip. Do not release several overdue posts in a burst after an outage.
- A pause prevents future outbound attempts; it cannot recall a request already accepted by Instagram. Display in-flight status truthfully.
- Retry generation only within cost limits; retry API reads on transient errors. For a publication timeout with possible success, reconcile first and escalate uncertain state to owner review.
- Use readiness/expiry-based URL lifetimes so Meta can fetch assets throughout processing; cleanup must not remove active delivery assets.

## 8. Cost and provider controls

Before a paid call, atomically reserve an estimate against per-post, daily, and monthly caps. Record the provider request/job ID; settle actual cost when available. Unknown billing after a timeout remains a conservative pending reservation until reconciliation, rather than being treated as free.

Use provider timeouts, circuit breakers, bounded fallback, and maximum regeneration counts. Do not fall back to a materially more expensive provider beyond the approved cap. Cache research and approved assets. Surface provider failure separately from content rejection.

No new real-provider generation runs automatically in local development or CI. Use mock adapters and committed small fixtures; provider smoke runs are explicit commands with a stated cost ceiling.

## 9. Acceptance and failure tests

| Area | Required proof |
| --- | --- |
| Independence | Build and start in an isolated checkout without X Handler |
| Authorization | Unauthenticated/other-owner actions fail; Telegram replay or stale approval fails |
| OAuth | Invalid state rejected; expired/revoked token requires reconnect; secrets redacted |
| Jobs | Duplicate delivery, expired lease, stale worker, and restart do not corrupt state |
| Media | Real sample carousel and Reel render; ffprobe validation; readable captions and correct slide order |
| Publication | Processing error, rejected asset, quota error, ambiguous success, and missed window are handled |
| Controls | Pause/cancel before a request prevents it; in-flight state is surfaced |
| Budget | Concurrent jobs cannot over-reserve a cap; timeouts cannot silently spend twice |
| Metrics | Null, zero, delay, corrections, and cumulative values remain distinct |
| Learning | Same-age/format comparisons, one evaluation per version, no fabricated retention/DM metrics |
| Recovery | Database restore and reconciliation of a pending publication are demonstrated |

CI gates: typecheck, lint, necessary unit/integration tests, production build, and browser end-to-end flow with fixtures. Keep live-account and paid-provider checks outside routine CI. Validate normal and meaningful failure behavior rather than writing tests that merely mirror helper implementations.

## 10. Initial deployment configuration

Configuration groups, with exact provider keys finalized in M0:

- Database URL, owner authentication secret, token-encryption key, app base URL.
- Meta app ID/secret, redirect URL, pinned API version, applicable webhook verification settings.
- Dedicated Telegram token, allowed owner/chat IDs, webhook secret.
- Text/image/TTS provider IDs and credentials; optional generative-video provider later.
- Object-storage endpoint/bucket/credentials and delivery URL policy.
- Worker identity/concurrency, lease/heartbeat, allowed lateness, retry limits.
- `DRY_RUN`, mock-provider mode, global pause, approval mode, post cadence, spend caps.

Deployments start in dry-run with manual approval. Production must reject mock adapters. OAuth credentials and object-store credentials stay server-side; never include them in public client configuration or logs.

## 11. Follow-on backlog

Only after core publication and measurement work:

1. Capability-gated Trial Reels with separate analytics and graduation tracking.
2. Optional generative video clips with explicit cost estimates and scene-level caching.
3. Stories and supported native-feature handoffs.
4. Better series planning, duration/hook experiments, and provider cost optimization.
5. Additional accounts only if the product scope expands; account IDs in the schema provide isolation without building SaaS now.

## 12. Execution order and open inputs

Critical path: `M0 bootstrap -> M1 -> M2 -> M3 -> M4 -> M5 -> M7`.

Live account authorization can proceed alongside fixture-backed engineering; it is a gate for live API validation and release. `M5 -> M6` begins adaptive planning, but account evidence determines when learned recommendations become trustworthy.

Owner inputs needed before real production: Instagram professional account and Meta app access, niche/audience/language, target geography, narrator/face preference, permitted media, provider credentials, spend ceiling, and approval preference. These are setup fields, not reasons to stop building mock/local paths.

Next implementation task: create the standalone scaffold, database schema, owner authentication, mocked job runner, and integration capability probe in M0/M1. No implementation or external publication has been performed by this planning step.
