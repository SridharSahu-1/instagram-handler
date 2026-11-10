# Project instructions

- This app is independent. Do not import from or modify sibling projects, including X Handler.
- Read BUILD-PLAN.md and docs/PROGRESS.md before continuing phase work. Update verified status honestly after each phase.
- Check the installed Next.js documentation under node_modules/next/dist/docs before changing framework-dependent behavior. Cookies are asynchronous in this version.
- Use `pnpm typecheck`, `pnpm lint`, relevant tests, and `pnpm build` for implementation changes. FFmpeg media tests require local ffmpeg/ffprobe. Browser checks require a running mock server and Playwright browser.
- Keep fixtures distinguishable from real account data. Do not treat a critic score as observed performance or invent missing insight values.
- Never commit credentials. Do not run paid provider or public publication smoke checks implicitly as part of tests. Preserve revision approval, pause, budget, and reconciliation behavior.
- PGlite allows one process per directory. Use isolated in-memory databases in tests and external Postgres for concurrent web/worker processes.
