# Zero-cost cloud operation target

Owner requirement, 11 November 2026: access the deployed studio from any device, generate and publish images/Reels, no premium model keys, no paid worker, no local computer requirement. Treat zero cost as a constraint, not permission to start a trial or attach billing. Pause at service quotas; do not silently upgrade or switch to paid models.

## What is feasible

The baseline is short composed explainers: free public evidence, Gemini free-tier scripts/editorial checks/Hindi speech, local templates and animations, optional Pexels footage, English/occasional Romanized Hindi written captions, and owner approval. Fully generative images/video can be optional quota-limited providers; they cannot be promised as unlimited free cloud compute.

The existing Vercel studio already provides remote browser access. Its current production renderer and scheduler still depend on an external polling worker. The free-tier Gemini change does not remove that dependency. Do not claim the full cloud workflow is complete merely because the website is online.

## Required implementation phases

1. **Cloud render feasibility probe.** Package Linux FFmpeg/ffprobe and needed fonts for a dedicated authenticated Vercel Node route. Verify the actual function bundle, memory and render duration against Hobby limits (currently 250 MB bundle, 2 GB memory/1 vCPU, 300 seconds). Test a short template Reel in the deployed runtime; don't infer feasibility from a laptop render. No real posting. No premium APIs. If it fails, use a resumable browser-rendering path with explicit mobile constraints or stop and report the limitation; don't provision paid compute.
2. **Bounded on-demand rendering.** Split production into persisted, cached stages and return progress to the UI. Preserve job leases and idempotency, handle function termination, and let a later device resume the job. Bound duration, scenes, bytes and concurrent jobs. Generate on request rather than assuming a continuously running worker. Verify owner auth, private assets, Hindi/translated-caption alignment, retries and no duplicate drafts. Add provider quota errors and zero-spend enforcement before release.
3. **Free media sources.** Add Pexels search, preview and attribution with documented API limits and licensed asset provenance. Keep synthetic/illustrative material distinct from evidence of actual events. No copied social videos or fabricated footage presented as factual. AI image/video providers are optional and disabled unless a genuinely usable free quota is verified for the owner's account.
4. **Remote scheduling.** Submit an approved immutable revision to Buffer using customScheduled/dueAt so Buffer owns the future publishing clock. The existing implementation uses shareNow only when the polling worker wakes at the due time; it must not simply be relabeled as workerless scheduling. Implement remote edit/cancel, ambiguous-result reconciliation, slot limits and quota-aware status refresh. Explain that a local pause cannot stop a post already handed to Buffer unless remote cancellation succeeds. Never duplicate an uncertain mutation or record Buffer acceptance as actual publication.
5. **Free-quota controls and acceptance.** Verify the actual hosting/database/provider account plans. Add storage accounting and conservative retention; protect all referenced scheduled media until successful publication. Bound R2 reads/writes and uploads; the R2 allowance is not a provider-enforced zero-spend cap. Stop before app limits, show reset dates, avoid background database polling, and never delete active media just to reclaim quota. Test from phone and desktop, including leaving the site before Buffer's due time. Paid/public smoke checks still require explicit authorization.

## Current service constraints

- Vercel Hobby is personal/non-commercial and quota-limited. A monetized/business use needs a different eligible hosting arrangement; don't label Hobby a universal free commercial host.
- Gemini free-tier-only mode assumes a Google project with billing disabled. The app cannot infer billing status from an API key. Model quotas and access must be checked live.
- Buffer Free currently includes 3 channels, 10 scheduled slots/channel and API access (1,000 requests/channel/month). Cache status and avoid frequent polling. Scheduling slots refill; this is not a 10-post monthly limit.
- R2 Standard includes 10 GB-month, 1 million Class A and 10 million Class B operations per month. Overages can be billed, so current R2 deployment is not a proof of guaranteed zero total cost.
- Neon has a Free tier; confirm the actual project plan and usage instead of assuming its DATABASE_URL implies free hosting.
- Hugging Face ZeroGPU offers shared, quota-limited GPU access. Free hosting eligibility depends on account status; it is an optional experiment, not a guaranteed always-on rendering worker.

## Owner inputs still missing

The owner supplied Google, Groq, OpenRouter and Tavily keys on 11 November 2026; they are now saved privately and activated in production. Authenticated Settings confirmed model-key presence. Local Gemini/Groq JSON and Gemini Hindi speech requests succeeded; automatic Reel script validation and hosted rendering remain open. Pexels/Pixabay adapters would require separate PEXELS_API_KEY/PIXABAY_API_KEY values and implementation. See [FREE-REEL-SOURCES.md](./FREE-REEL-SOURCES.md) for current free-source research and exact verification scope. Existing Buffer and R2 settings are separate from generation credentials.

## Sources checked 11 November 2026

- https://vercel.com/docs/functions/limitations
- https://vercel.com/docs/plans/hobby
- https://buffer.com/pricing
- https://developers.buffer.com/examples/create-scheduled-post.html
- https://developers.cloudflare.com/r2/pricing/
- https://neon.com/pricing
- https://huggingface.co/docs/hub/spaces-zerogpu
- https://www.pexels.com/api/documentation/

This is an implementation plan with unverified deployment probes, not a claim that the full zero-cost pipeline is already live.
