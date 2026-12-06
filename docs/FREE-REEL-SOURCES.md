# Free Reel sources evaluated — 11 November 2026

Recommendation: use licensed Pexels footage when an existing API key is available, then Wikimedia Commons; use the existing free text router for scripts, Gemini for Hindi narration, and local FFmpeg composition. This is an engineering recommendation from source terms, not a visual benchmark. The app searches Pexels only when `PEXELS_API_KEY` is configured and keeps Wikimedia as a keyless fallback. Pexels' API key issuance is currently paused, so this adapter may not be usable for new accounts. Generative video is not integrated: model-created scenes can change subjects or invent visual details, and a vision review cannot guarantee their absence.

## Footage for automated composition

| Source | Verified free allowance | Integration and limits |
| --- | --- | --- |
| [Pexels](https://www.pexels.com/api/documentation/) | Free API, 200 requests/hour and 20,000/month | Separate `PEXELS_API_KEY` needed. Search videos, prefer portrait files, credit the creator/source in the app, cache results and retain source/license provenance. This supplies stock footage rather than generating clips. |
| [Pixabay](https://pixabay.com/api/docs/) | Free image/video API, default 100 requests/60 seconds | Separate `PIXABAY_API_KEY` needed. Cache API results for 24 hours, show the source in search results, respect video delivery and download restrictions. Stock footage rather than generated clips. |

Use these as illustrative visuals, never as evidence that a depicted real event occurred. Review relevance, recognizable people/logos and the actual asset license before approval. Preserve the selected source URL, author, license reference and retrieval time alongside each asset. Do not claim stock footage depicts an event from the research pack.

References: [Pexels free API](https://help.pexels.com/hc/en-us/articles/47677890260761-Is-the-Pexels-API-free-to-use), [Pexels license](https://www.pexels.com/license/), [Pixabay content license](https://pixabay.com/service/license-summary/). Pexels currently pauses API limit increases; do not depend on an unlimited allowance.

## Actual AI-generated clips

### Google Flow: manual cloud option

[Google Flow](https://labs.google/fx/tools/flow) currently gives non-subscribers 50 credits/day. [Veo 3.1 Lite](https://support.google.com/flow/answer/16526234?hl=en) offers 4-, 6- or 8-second 720p clips at 10 credits/generation for non-Ultra users. That is a theoretical maximum of five generations/day before retries or multi-output requests; it is not five finished Reels or a quality guarantee. Free video generation can be unavailable at peak times. Daily unused credits do not roll over.

Flow is a consumer creation workflow. Its free credits do not establish free access through this app's Gemini API key: [Gemini API pricing](https://ai.google.dev/gemini-api/docs/pricing) lists Veo separately without a free API tier. No supported free programmatic Flow integration was verified. Treat it as generate/download/import rather than automating its browser UI.

[Google's help](https://support.google.com/flow/answer/16353333?hl=en) states outputs carry invisible SynthID and visible watermarking is automatic in India, South Korea and Vietnam unless on the specified Ultra 20x plan. Do not describe this option as watermark-free for the owner. No Flow account was connected or clip generated during this evaluation.

### Hugging Face LTX: experimental shared GPU option

The official [Lightricks LTX 2.3 demo](https://huggingface.co/spaces/Lightricks/LTX-2-3) was listed as running on ZeroGPU when checked. [ZeroGPU documentation](https://huggingface.co/docs/hub/spaces-zerogpu) currently lists five minutes/day for free authenticated accounts; quota is shared across Spaces and API usage. GPU minutes are compute time, not output-video duration. Queues, access, model licensing and output quality need an actual owner-account test. No generated output or dependable unattended API workflow is claimed.

Use only as an optional clip experiment. Stop at quota; do not buy credits or provision paid GPUs. A failed/paused community Space must not block the baseline stock/template workflow.

### Options excluded from the recurring free baseline

- [Pika's current pricing](https://pika.art/pricing) lists zero monthly credits for its Free plan, requiring purchased packs. [Its FAQ](https://pika.art/faq) also separates API billing and excludes commercial rights on Free. Older articles advertising recurring free credits are not reliable current setup instructions.
- [LTX Studio](https://ltx.io/studio/faq) advertises 800 one-time free credits for personal use, rather than a recurring free production allowance. Its [commercial-use guidance](https://help.ltx.io/hc/en-us/articles/32046651702290-Which-LTX-Studio-plans-include-a-commercial-use-license) requires a qualifying paid plan. This hosted Studio offer differs from trying an open-model Hugging Face demo.

## App verification with the supplied keys

- Keys saved locally in ignored `.env.local` (0600) and as sensitive Vercel Production variables. No values appear in these documents. `FREE_LLM_MODE=1` and `GEMINI_FREE_TIER_ONLY=1` enabled.
- Redeployed existing source as `dpl_9iEQG1P5qFcLAFamt3ceLXRCkSfy`; Vercel reports Ready on the primary alias. Authenticated Settings returned 200, four model rows showed key presence, Hindi speech key was present, Buffer remained connected and publishing showed Dry-run.
- Live JSON probes passed for Gemini and both Groq models. OpenRouter returned HTTP 429. This verifies these requests, not unlimited quota or account billing tier.
- The normal image pipeline produced a 1080 × 1350 JPEG and a final-review draft using a live Groq concept and a fetched NASA source. The critic did not establish exact claim evidence; inspection also found inaccurate/awkward science wording. Treat it as a technical rendering sample requiring corrections, not approved content.
- Automatic Hindi/English Reel concept generation failed in three bounded attempts. Observed reasons included 503 from Gemini, 429 quotas, short hypothesis strings, empty subtitle pairs and spoken segments exceeding the 12-word limit. Validation remained enforced.
- A separate live Gemini request produced 9.28 seconds of Hindi WAV narration. A manually authored diagnostic script with that narration rendered through the actual composer to a 15-second 1080 × 1920 H.264/AAC MP4. This establishes local speech/composition, not successful automatic script generation or cloud rendering.
- Tavily was saved but not exercised: its adapter requires a positive reservation and the owner's zero-spend constraint remains in force. No paid fallback, Buffer create request, Telegram message or public post was used.

Local artifacts: `.local/live-generation/post.jpg`, `narration.wav`, `reel-render-check.mp4`, and JSON reports. These are isolated diagnostic outputs outside the production database. No long-running worker was started. The production worker/cloud-render dependency remains open; adding media API keys will not remove it. See [FREE-CLOUD-PLAN.md](./FREE-CLOUD-PLAN.md).

Owner-approved abstract-topic diagrams (12 November 2026): use existing free text/vision routes to plan and check bounded diagrams, with local rendering and no paid image-generation service. Generated labels and caption disclosure remain required. This is a checked explanation of the source sentence, not independent evidence.
