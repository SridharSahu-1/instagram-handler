# Project instructions

- This app is independent. Do not import from or modify sibling projects, including X Handler.
- Read BUILD-PLAN.md and docs/PROGRESS.md before continuing phase work. Update verified status honestly after each phase.
- Check the installed Next.js documentation under node_modules/next/dist/docs before changing framework-dependent behavior. Cookies are asynchronous in this version.
- Use `pnpm typecheck`, `pnpm lint`, relevant tests, and `pnpm build` for implementation changes. FFmpeg media tests require local ffmpeg/ffprobe. Browser checks require a running mock server and Playwright browser.
- Keep fixtures distinguishable from real account data. Do not treat a critic score as observed performance or invent missing insight values.
- Never commit credentials. Do not run paid provider or public publication smoke checks implicitly as part of tests. Preserve revision approval, pause, budget, and reconciliation behavior.
- PGlite allows one process per directory. Use isolated in-memory databases in tests and external Postgres for concurrent web/worker processes.
- Default live-content standard: reviewed photographic images/clips matched to each exact sentence or slide, natural-speed narration, measured subtitle timing, and clear generated-media provenance. Missing or stale visual review blocks production; do not silently fall back to generic diagrams, unrelated imagery, stretched speech, paid providers, or unapproved publication. Keep fixtures explicitly labeled.

- Owner update, 12 November 2026: Generate must automatically research, find licensed photographs, inspect actual images for each statement, and render posts/Reels without requiring uploads or manual scene selection. Distinguish automated checks from owner review. Retain final revision-bound publishing approval, truthful source/credit metadata and all spend/pause/reconciliation controls. Manual uploads are optional advanced controls.

- Owner-approved exception, 12 November 2026: abstract topics may automatically use clearly labeled explanatory diagrams when photographs cannot show the exact relationship. Use bounded structured plans and local rendering, check the actual rendered diagram against its exact sentence, preserve generated/illustrative provenance, and retain final revision-bound publishing approval. Concrete subjects still use matched photographs; generic or unrelated visuals remain disallowed.

- Owner quality/quota feedback, 12 November 2026: favor specific curiosity questions over generic pillar templates, never present unsourced filler scores as observed performance, and structure new Reels around a hook, concrete example, mechanism and payoff. Preserve free quotas during debugging with mocked providers/cached media where practical; disclose quota-consuming live retries separately from finished exports.

<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->
