# Implementation decisions

- Standalone Next.js 16.4.3 / React 19.3.0 app, with a lockfile and no imports from sibling projects.
- Exact initial dependency versions are available in the machine's package cache; packages were copied into an independent installation, not linked to X Handler.
- Postgres is the production database; PGlite is a single-process local/test implementation of the same SQL contracts. All migrations are checksummed and applied explicitly.
- The SQL migration files are authoritative; Drizzle table definitions describe application schema. Concurrent production migrations must be run once as a release step.
- Database-backed job orchestration is the chosen production approach. As of 12 November 2026, owner-requested rendering can run in a bounded Vercel Node function using the same jobs and leases; no second queue or workflow engine is added. The standalone worker remains supported and is still required for unattended scheduling/planning. See [VERCEL-RENDERING.md](./VERCEL-RENDERING.md).
- No external hosting, Meta account, or paid provider was configured by the scaffold. Live provider choice/cost verification and public smoke checks remain open gates.
- Superdesign CLI could not initialize with registry access blocked; the locally authored foundation UI uses a small CSS system without remote fonts/assets. Canvas review remains unperformed.
- Relevant references: installed Next.js documentation (cookies, server actions), [Meta OAuth guide](https://developers.facebook.com/docs/instagram-platform/instagram-api-with-instagram-login/business-login).

## Reel Factory tool shortlist — 6 December 2026

Channels will be monetized, so only tools whose code and weights allow commercial use are eligible. The Phase 0 bake-off (docs/REEL-FACTORY-PLAN.md) picks by listening/watching; licenses below are from web research and must be re-read on each model card before adoption.

| Need | Candidates (license as reported) | Excluded |
| --- | --- | --- |
| Hindi/English voice | Kokoro-82M (Apache-2.0), AI4Bharat Indic Parler-TTS (Apache-2.0), NVIDIA Magpie TTS Multilingual (commercial-permitting), AI4Bharat IndicF5 (MIT; commercial use stated informally), Chatterbox multilingual (MIT; maintenance status unclear) | XTTS-v2, MMS-TTS (non-commercial), Fish Speech (revenue cap, no API hosting) |
| Lip-sync | MuseTalk (MIT code and weights), LatentSync (Apache-2.0 code; OpenRAIL++ weights, use restrictions) | Wav2Lip (non-commercial) |
| Image-to-video hero shots | Wan 2.x (Apache-2.0), LTX-2.x (community license, reported free under $10M revenue; verify) | — |
| Images | FLUX.1-schnell (Apache-2.0) via Cloudflare Workers AI | FLUX.1-dev (non-commercial) |
| Music / SFX | ACE-Step (license not confirmed yet), Stable Audio Open (community license; verify revenue terms), CC0 libraries | MusicGen weights (CC-BY-NC) |
| Subtitle timing | faster-whisper (MIT) + Whisper weights (MIT) | — |

Reference reads: [lip-sync license guide](https://tomodahinata.com/en/blog/ai-lip-sync-talking-head-model-selection-guide-2026), [MuseTalk repository](https://github.com/TMElyralab/MuseTalk), [open-source Hindi TTS licences](https://www.sonexlabs.com/blog/best-open-source-hindi-tts), [open-source TTS by license](https://www.cartesia.ai/learn/open-source-tts).

## Voice bake-off result — 7 December 2026

Owner listened to 25 samples (round 1 Kokoro-82M, round 2 Indic Parler-TTS with per-role style prompts; scripts in `kaggle/`) and approved this pool. Everything else from the two rounds is rejected.

| Role | Approved voices | Default |
| --- | --- | --- |
| Comedy mom (Hindi) | Parler Rani, Kokoro hm_psi | Parler Rani |
| Comedy son (Hindi) | Parler Rohit, Kokoro hm_psi | Parler Rohit |
| Hinglish education | Parler Divya, Parler Rohit, Kokoro hm_psi | Parler Divya |
| English education | Kokoro af_heart, Parler Mary | Kokoro af_heart |

Defaults favor Parler for comedy because two characters need two distinct voices in one scene (Kokoro hm_psi was approved for both mom and son) and Parler takes acting-style prompts. Kokoro hm_psi stays as the fast fallback. The education defaults are provisional until the Phase 0.5 prototype Reels are reviewed. Parler takes ~2 min per clip on Kaggle CPU, so production renders it on the T4 GPU.

Kaggle constraints found: API-started runs cannot read notebook secrets (HTTP 400), so gated weights are cached once by the owner-run `kaggle/model-cache` notebook and attached as a kernel source. The batch GPU queue holds at most 2 sessions, and queued versions count against that limit. Never pass `--accelerator` on push: with `NvidiaTeslaT4` every GPU job stayed queued for 10+ hours, while plain `enable_gpu: true` starts within seconds on T4 ×2 (verified 7 December 2026).
