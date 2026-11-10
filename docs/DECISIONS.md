# Implementation decisions

- Standalone Next.js 16.4.3 / React 19.3.0 app, with a lockfile and no imports from sibling projects.
- Exact initial dependency versions are available in the machine's package cache; packages were copied into an independent installation, not linked to X Handler.
- Postgres is the production database; PGlite is a single-process local/test implementation of the same SQL contracts. All migrations are checksummed and applied explicitly.
- The SQL migration files are authoritative; Drizzle table definitions describe application schema. Concurrent production migrations must be run once as a release step.
- Database-backed job orchestration is the chosen production approach. Rendering uses a separate worker/container.
- No external hosting, Meta account, or paid provider was configured by the scaffold. Live provider choice/cost verification and public smoke checks remain open gates.
- Superdesign CLI could not initialize with registry access blocked; the locally authored foundation UI uses a small CSS system without remote fonts/assets. Canvas review remains unperformed.
- Relevant references: installed Next.js documentation (cookies, server actions), [Meta OAuth guide](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login).
