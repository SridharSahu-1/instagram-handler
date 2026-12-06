# Default production standard

New scripts explain one beginner-friendly idea with familiar words, short complete sentences and one clear takeaway. Define necessary technical terms; use analogies only when the source supports the actual mechanism. Reels aim for 30–55 spoken words in 4–6 sentence-aligned shots; native speech determines the runtime. This is an editorial generation/review policy, not a measured comprehension score.

Owner-approved exception, 12 November 2026: abstract topics may use clearly labeled explanatory diagrams when a photograph cannot show the exact relationship. The app plans bounded text/relationships, renders trusted shapes locally, checks the actual pixels against the exact sentence, and stores generated/illustrative provenance. Existing matched photographs are retained. Diagrams do not constitute independent factual evidence. Final publishing approval remains required.

The owner's approved standard applies to every new live image post, carousel and Reel: relevant photographic imagery, restrained motion/VFX, normal conversational narration, accurate captions, and explicit source review. Missing media does not authorize a generic-arrow or unrelated-image fallback. Existing approved drafts and published posts are not rewritten.

## Creating content

Owner update, 12 November 2026: **Generate automatically** is the default. It researches the topic (or uses a stored suggestion's sources), selects an initial concept, plans photographic subjects, searches Openverse for source-attributed photos, and checks downloaded image pixels against each exact scene using the configured free vision route. It then renders on Vercel and opens the finished draft for final approval. No upload or per-scene checkbox is required for this path. Automatic checks are model judgments, not human review or a guarantee of factual accuracy/rights clearance. Missing, unsuitable or rate-limited results stop with an explanation. No generic or paid fallback is enabled.

The following manual workflow remains under **Optional: upload or choose visuals yourself**:

1. Research and select a concept after checking its claims and source pack. Headlines and slide bodies can be edited in Ideas.
2. In **Match visuals to the content**, inspect each displayed sentence or slide. Upload a photograph/short clip or inspect and select an existing private source. Source files are limited to 3 MB; photos must be at least 540 pixels on both sides. MP4 sources are available for Reels; image/carousel slots require JPEG or PNG.
3. For a new source, record whether it is original, licensed/public, or generated. Add its credit and an HTTPS source URL for licensed/public media. Describe what it actually shows, and confirm that it matches the displayed content. This is owner review, not an automated guarantee of factual accuracy or rights clearance.
4. Once all slots are reviewed, **Render selected concept** becomes available. Editing the concept's text, captions or narration invalidates its visual bindings. Production freezes the selected text, brand and reviewed assets.
5. Posts/carousels use full-frame photographic layouts with readable text and source labels. Every slide receives its own reviewed image. Reels use their reviewed images/clips, measured native voice segments and synchronized subtitles; narration is not stretched to a fixed runtime. Reel covers use the first reviewed visual.
6. Review the final media and captions, then use the existing revision-bound approval/scheduling controls. Buffer publishing, pause, budgets, dry-run and reconciliation behavior remain in place.

Generated images/clips remain illustrative; a photograph of a related object is not proof of an event or a substitute for the actual narrated subject. The Sun/Earth regression has an extra bounded subject check, while other topics depend on the explicit per-statement review. Reusing the same file across slots still requires a separate review for each statement.

## Missing media and automation

Live rendering waits for complete, current visual checks, supplied either by the automatic image-inspection path or optional owner review. Daily planning still waits for its source checks rather than generating basic substitutes. Fixture/mock demonstrations remain visibly separate and never establish real publication or provider performance.

The built-in imagegen tool and public LTX demo used for the approved sample are not background providers inside this web application. This change does not promise automatic, unlimited free photographic/video generation. Sources can be original files, properly licensed/public media, or explicitly generated material prepared outside the studio. The private visual library supports reuse. No paid image fallback is triggered by rendering.

Owner-requested rendering runs on Vercel with bundled FFmpeg; automatic source discovery uses the same Postgres queue and leases. Unattended scheduling still needs the scheduling worker. This change does not raise budgets, turn off dry-run, or authorize public smoke publication. Third-party source and model quotas still apply.

## Verification

`pnpm test:visuals:e2e` starts an isolated mock server and Playwright browser, verifies owner login, missing-source gating, private upload/review, source privacy, text-edit invalidation and mobile layout, then stops the server. The database is isolated from real account data and closed before the web process opens it. No provider generation or public publication occurs.

Unit/integration coverage checks every format's media requirements, stale review tokens, production locking, photographic carousel output, native Reel timing, invalid source clips before narration calls, and authenticated-only source access. Private source files remain unavailable through the public final-media endpoint.

Released to the existing production app on 12 November 2026 as `dpl_3YEu3rDb7CEpXvjrEbh993AbFLzT`. Verified the photographic default in authenticated Settings, Buffer connected and dry-run enabled. Local validation: 127 tests, focused policy tests, mock-browser desktop/mobile workflow, typecheck, lint and production build passed. Production worker/render acceptance remains open. A subsequent production test draft verified finished-media upload, storage readback, range requests and browser playback; see docs/PROGRESS.md.
