# Instagram Handler — implementation plan

Prepared: 8 November 2026. Planning document only; no app implementation or account changes.

For the actionable build sequence, technical decisions, dependencies, and release checks, use [BUILD-PLAN.md](./BUILD-PLAN.md). This document provides product context.

## 1. Product goal and initial assumptions

Build a fully standalone, single-account Instagram content operator in `instagram-handler/`, using `../x-handler` only as an implementation reference: research relevant topics, create original images and videos, recommend publishing times, publish approved content, collect insights, and improve subsequent decisions.

Optimize for qualified organic reach, views, shares, saves, and audience growth. Virality is an outcome to measure, not a promise. The system cannot know a perfect publishing time before collecting account-specific evidence.

Initial assumption: an English-language AI tools/coding account, with the audience geography selected during onboarding. Topic sources, language, visuals, and schedule must be configurable for another niche. The developer's timezone is not evidence of the audience's timezone.

First release: one professional account, Reels, image carousels, single images, Telegram approvals, dashboard, scheduled publishing, and analytics. Stories, collaboration features, and native music workflows follow after the core loop works.

Ranking research and its implementation implications are documented in [ALGORITHM-RESEARCH.md](./ALGORITHM-RESEARCH.md). Treat published mechanisms, reported guidance, and account-specific experiments separately. Content decisions must record audience fit, hook, payoff, originality, and the hypothesis being tested; timing is one experimental variable.

## 2. Standalone app boundary and X Handler reference

The existing README and implementation were inspected, including `workflows/daily-post.ts`, `lib/content/bandit.ts`, and `lib/db/schema.ts`.

| Existing component | Instagram adaptation |
| --- | --- |
| Next.js dashboard, authentication, calendar, logs | Retain patterns; add video previews, slide ordering, render progress, account connection health |
| `lib/llm/` provider fallback | Reuse abstraction for research, scripts, captions, and critique; configure current providers at implementation time |
| `lib/research/` and `lib/trends/` | Reuse source packs; replace developer-only assumptions when the niche changes |
| Voice interview and edit history | Extend with visual identity, language, narrator, target viewer, and content boundaries |
| Quality gates and novelty checks | Add storyboard, visual, audio, caption, originality, and media validation |
| Telegram approvals | Send final video/carousel preview, caption, sources, cost, and proposed slot |
| Durable workflow, pause, dry-run, publish guard | Preserve behavior; add render jobs and Instagram container processing |
| Satori/Resvg image generation | Extend to image posts and carousels; convert final publish assets to JPEG |
| Thompson sampling | Reuse the technique, with new Instagram outcomes and sparse-data handling |
| X/Buffer publishers and X engagement weights | Replace with Instagram publishing and Instagram-specific measurement |

Create an independent app in `instagram-handler/`, with its own package manifest and lockfile, configuration, authentication, dashboard, database and migrations, storage, credentials, Telegram bot/webhook, scheduled jobs, rendering worker, tests, and deployment. It must install, run, build, and deploy without `x-handler/` being present.

Use the table above as a reference for patterns to implement or adapt into locally owned modules. Do not import files from `../x-handler`, introduce a shared workspace/package, share runtime state, or modify the X app. Give Instagram Handler its own repository/deployment boundary and environment-variable template. Pausing, deploying, or breaking either app must not affect the other.

Do not inherit the X score's nominal 1,000-impression fallback. Missing Instagram reach is unknown, not an invented denominator.

## 3. Account connection and feasibility milestone

Use the official Instagram API with Instagram Login as the preferred integration. Meta documents support for professional Business and Creator accounts without a linked Facebook Page. [Instagram Login documentation](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login)

Request the smallest required scope set: `instagram_business_basic`, `instagram_business_content_publish`, and `instagram_business_manage_insights`. Meta distinguishes Standard Access for accounts owned/managed and added to the app from Advanced Access for other customers' accounts. Verify the actual dashboard configuration and review requirements before promising onboarding availability. [Insights requirements](https://developers.facebook.com/documentation/instagram-platform/insights)

Before implementing generation:

1. Manually create/configure the account and switch it to a professional account.
2. Configure a Meta developer app, OAuth callback, applicable privacy/data deletion URLs, and required account roles.
3. Connect the account, verify its ID and scopes, and implement token expiry/refresh/reconnection handling.
4. Publish one test image and one test Reel through the API, with explicit user authorization for these public tests.
5. Fetch supported insights and record unavailable fields.

Success: publishing and measurement work on this actual account. If authorization/review blocks API access, provide a downloadable media package plus caption and manual publication tracking while resolving access; label manual mode clearly.

## 4. Architecture

```text
Dashboard + Telegram
        |
Next.js API / authenticated scheduled trigger
        |
Durable content workflow -------- Postgres / Drizzle
        |                              |
Research -> Brief -> Variants -> Quality gates
        |
Persistent job queue -> Containerized media worker
                        | image generation adapter
                        | speech synthesis adapter
                        | FFmpeg composition / media validation
                        v
                    Object storage / CDN
                        |
Final review -> Scheduled publisher -> Instagram
                                         |
                          Insight polling -> Experiments -> Next plan
```

Use the X app's TypeScript/Next.js, Drizzle/Postgres, Telegram, and durable workflow patterns where practical. Read its installed Next.js documentation before adapting code, as required by its AGENTS.md.

Use a persistent queue and a dedicated worker for rendering; long video jobs must not depend on a dashboard request or serverless request lifetime. Separate queue retries from durable orchestration retries. Persist provider job IDs, asset versions, and checkpoints so restarts do not pay to regenerate completed assets.

Store source media privately; expose final assets through URLs Meta can fetch for the entire processing window. Keep object storage provider configurable. Pin the Meta API version and make upgrades explicit.

## 5. Content engine

### Onboarding

Collect niche, audience, geography/timezone, language, account goal, three content pillars, tone, colors/fonts, reference posts, allowed media sources, face/faceless preference, narrator preference, daily spend cap, publishing cadence, and approval mode.

The profile assistant proposes a bio, avatar direction, pinned content, and recurring series. The owner applies profile changes manually unless a verified API capability is added later.

### Research and selection

Collect candidates daily from niche-specific official announcements, RSS, search, and the existing trend sources where relevant. Score freshness, viewer relevance, source confidence, demonstration potential, originality, and production cost.

Keep evergreen ideas alongside trends so a weak news day does not force a weak post. Maintain source URLs, timestamps, extracts, and previous use. Competitor links supplied by the owner can inform hooks and formats; public engagement is a proxy, not access to competitor reach or retention. Do not assume the API provides a complete trending-Reels feed or private competitor analytics.

Generate three inexpensive hook/script concepts, critique them, and render one selected concept. Avoid rendering three complete videos before a concept wins review.

### Images and carousels

- Default portrait canvas: 1080 × 1350; start with 5–8 consistent-size carousel slides.
- Structure: specific promise, useful steps/examples, payoff, and a relevant next action.
- Use templates for exact typography, code, charts, and diagrams. Add generated illustrations when they improve the idea, with text composed separately for readability.
- Produce a cover, caption, alt text where supported, and relevant search terms/hashtags without stuffing.
- Keep editable source layout plus final JPEG assets; validate size, dimensions, and carousel compatibility against the selected API version.

### Reels

- Initial product preset: 1080 × 1920, approximately 15–45 seconds. These are experiment defaults, not claims about platform maximums or universal optimal duration.
- Sequence: clear opening hook, visual demonstration, concrete payoff, optional natural next action.
- Generate a script and timed storyboard, then combine original screen recordings, motion graphics, generated images, narration, captions, and licensed/original audio.
- Start with deterministic video composition using FFmpeg. Add short generative-video clips through a provider adapter after measuring quality and cost.
- Deliver MP4 with compatible video/audio encoding, cover image, caption, duration, and asset provenance. Validate actual API constraints before publication.
- Reserve screen space for Instagram controls and test caption legibility on a phone-sized preview.

Fully generated video should be an optional premium production path. Useful demonstrations and coherent editing matter more than synthetic motion alone.

### Quality gates

Check claims against sources; detect duplicate topics and near-duplicate visuals; inspect opening clarity, readability, audio levels, subtitle timing, black/silent frames, and final encoding. Retain music/stock licenses and generation provenance. Record whether AI disclosure is needed; use Meta's supported disclosure parameter where applicable. Meta currently documents `is_ai_generated` for media containers. [Publishing reference](https://developers.facebook.com/documentation/instagram-platform/content-publishing)

Use review scores to choose and improve drafts, labeled as editorial estimates rather than a calibrated probability of going viral. Do not claim the critic predicts Instagram's ranking score.

## 6. Scheduling and experimentation

For a new account, begin with three audience-local windows, such as morning, lunch, and evening. Select exact windows after geography is known. Rotate formats and topics across windows so the strongest content does not always receive the same slot.

After approximately 20–30 mature posts, start making cautious recommendations using the account's observations. This is a checkpoint, not proof that a statistically reliable best time exists. Keep testing when samples are sparse.

Use a pooled timing model initially; avoid separate arms for every topic × format × weekday × hour. With one post per day, that space learns too slowly. Introduce format-specific windows as evidence grows. Preserve roughly 20% exploratory slots and surface uncertainty and sample sizes in the dashboard.

Compare posts at the same age, within format, accounting for topic, duration, follower growth, and extraordinary outliers. Organic comparisons are experiments with confounding, not controlled randomized viewer tests. Test hook or duration families across distinct original posts; avoid uploading duplicate variants to simulate A/B testing.

Store planned times in UTC with the audience's IANA timezone. Render and approve ahead of time, prepare the upload/container close enough to publication to respect expiry, poll processing status, and publish at the target slot. If processing misses the allowed window, notify and reschedule rather than publishing unexpectedly. Track scheduled-versus-actual publishing delay.

## 7. Reliable publication

State flow:

```text
idea -> researched -> scripted -> rendering -> review
     -> approved -> scheduled -> uploading -> processing -> publishing -> published
                                                      -> failed / needs_reconciliation
```

Persist each transition, asset revision, container ID, publication attempt, returned media ID, and permalink. Bind approval to the final asset/caption revision; edits after approval invalidate it.

The official publishing flow creates media containers, checks readiness, then calls `media_publish`; Meta must be able to fetch hosted media. [Publishing guide](https://developers.facebook.com/documentation/instagram-platform/content-publishing)

Use database leases/uniqueness to prevent concurrent publication. After an ambiguous timeout, reconcile the known container/account media before retrying. Do not claim exactly-once delivery from the external API. Rate-limit retries, honor backoff, query publishing-limit usage, and alert on expired credentials.

Meta's currently retrieved publishing guide contains conflicting numeric rate-limit statements. Do not hard-code those figures as product promises; validate the pinned endpoint reference and live limit response during the feasibility milestone. MVP cadence is far lower than any cited limit.

Carry forward dry-run, pause, cancellation, and a pre-publish pause check. Start with explicit approval; make unattended publishing a later owner-enabled setting with quality and spend limits. Offer manual handoff when a desired native feature, such as music selection, has not been verified in the API.

## 8. Analytics and learning

Poll insights at approximately +1h, +6h, +24h, +72h, and +7d, with correction/backfill. Meta warns metrics may lag up to 48 hours, some account metrics are unavailable below 100 followers, and missing data returns an empty dataset. Instagram Login does not support an insights webhook, so polling is necessary. [Account insights](https://developers.facebook.com/documentation/instagram-platform/insights), [media insights](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights)

Capture supported metrics by media type and API version:

- Views, reach, likes, comments, shares, and saves.
- Reel average watch time and total watch time where available; skip rate only where supported.
- Profile visits and follows only where supported; otherwise report account-level follower change without attributing it to a particular Reel.
- Cost, duration, topic, hook type, format, scheduled/actual time, and final asset revision.

Do not infer exact completion rate from average watch time divided by duration: replays and the average hide the completion distribution. Do not equate aggregate API shares with a private DM-send count. Do not promise per-slide drop-off; carousel child insights are unavailable in the current reference.

Store unavailable metrics as null with a reason and collection timestamp. Keep cumulative snapshots; never add cumulative totals together. Reconcile metrics without rewarding the same post at every checkpoint.

Add `likes/reach`, `shares/reach`, and `saved/reach` when supported, with no fabricated denominators. Track creative hypotheses and duration bands. Separate ordinary posts from Trial Reels and any paid/cross-platform totals. Do not produce a private-DM-send count, exact completion rate, per-second retention graph, or per-slide drop-off unless actual supported data provides it. Account Status checks remain an owner task until a supported integration is verified.

Dashboard: reach/views distribution, median performance by format, share/save rates where denominators exist, watch-time trends, supported follower signals, top hooks/topics, cost per post, cost per 1,000 views, and recommendation confidence.

Learning objective: improve mature organic reach while retaining meaningful sharing/saving and reasonable production cost. Use within-format, same-age outcomes and rolling baselines; any combined reward weights are our tunable heuristic, not Meta's algorithm. Evaluate reach and per-view engagement together so a tiny-reach post with one share does not become the model's ideal.

Define an internal breakout as, for example, 3× the previous comparable-post median after an adequate baseline exists. Report it as a relative account result, without implying platform-wide virality. Keep early outliers from driving the whole strategy.

## 9. Data and module outline

Tables: `accounts`, `oauth_credentials`, `brand_profiles`, `sources`, `ideas`, `drafts`, `draft_variants`, `assets`, `render_jobs`, `approvals`, `scheduled_posts`, `publish_attempts`, `published_media`, `metric_snapshots`, `experiments`, `model_state`, `cost_events`, and `audit_logs`.

Add uniqueness for account/draft revision publication, job deduplication, and media/checkpoint snapshots. Encrypt tokens, redact credentials from logs, verify OAuth state/webhook authenticity where used, and authenticate worker callbacks.

```text
app/                         dashboard and API
lib/content/                 research, brief, script, caption, gates
lib/media/                   image/video/speech provider interfaces
lib/instagram/               OAuth, API client, capabilities, publisher, insights
lib/learning/                topic/format selection, timing, evaluation
lib/telegram/                previews and approvals
lib/db/                      schema and queries
workflows/                   daily plan, production, publishing, metrics, weekly report
workers/media/               queue consumer, image layouts, FFmpeg, validation
```

## 10. Delivery sequence and acceptance criteria

| Milestone | Deliverable | Acceptance |
| --- | --- | --- |
| 0. Feasibility | Account connection, scopes, image/Reel test, insights discovery | Actual account can publish and retrieve supported metrics; blockers documented |
| 1. Image MVP | Branding, research, single images/carousels, final preview, approval, calendar | End-to-end approved image publication and manual fallback work |
| 2. Video MVP | Script/storyboard, speech, captions, rendering worker, Reel preview/publish | A restartable job produces a validated original Reel and publishes it |
| 3. Operations | Retry/reconciliation, spend caps, reconnect alerts, pause, metrics backfill | No blind duplicate retry; late/missing data remains explicit; paused jobs cannot publish |
| 4. Learning | Timing exploration, format/topic reporting, weekly recommendations | Recommendations show sample count/uncertainty; comparison uses mature same-age data |
| 5. Extensions | Optional generative clips, eligible trial Reels, Stories/native handoff | Capability and cost verified separately before enabling |

Test meaningful failure cases: render crash, duplicate queue delivery, rejected media, container not ready, token expiry, publication timeout after possible success, pause just before publishing, approval followed by edits, delayed/missing insights, and timezone conversion. Verify full staging publication with deliberate authorization before enabling scheduled production posts.

## 11. Launch experiment and operating costs

Suggested first 30 days: 4 original Reels, 2 carousels, and 1 optional single image each week; publish fewer if quality or budget falls short. Balance three pillars, alternate audience-local windows, and keep a small approved backlog. Review weekly; mature results often need several days.

Cost model per published post:

```text
research + text generation + image generation + speech
+ video generation (optional) + render compute + storage/egress
+ failed/regenerated attempts
```

Do not inherit X Handler's $0 promise. Prices and allowances must be checked for selected providers before implementation. Configure per-post and monthly caps, cap regeneration, record estimated and actual spend, and require a deliberate setting change to exceed the cap. Use template motion and original recordings as the economical default; enable generated clips selectively.

The first implementation step is Milestone 0, followed by the image MVP and deterministic Reel pipeline. Account growth should be assessed from measured audience response before expanding production volume.
