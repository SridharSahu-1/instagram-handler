# Free AI capacity and saved work

Providers count requests and tokens, not exported Reels or seconds of video. Script generation, scene planning, pixel review and narration are separate requests. Failed attempts and live debugging also consume capacity; a single completed export does not describe the total usage. Groq applies organization-level quotas, so its two configured models are not two independent accounts. Provider capacity and availability cannot be increased by application code.

The application keeps free-only routing and its existing budget, pause, approval and reconciliation guards. It now saves research, selected creative direction and a stable generation ID before requesting a script. Validated JSON results are cached for the same exact input for 24 hours and revalidated before reuse. Source or prompt changes invalidate that cache. Schema repair instructions contain only safe schema paths/static rule identifiers and survive a deferred retry.

Groq remaining-token/reset headers inform admission before a correction request. Known 429 responses create a provider cooldown; temporary outages create a model cooldown. Temporary capacity failures queue the existing job and retain completed work. The browser observes the saved retry time while open. After four saved provider retries without progress, the job stops with an explanation; it does not loop indefinitely or enable paid fallback. Completed checkpoints reset the consecutive wait count.

Replay of a failed free request is permitted only when every previous attempt in that operation is settled at zero cost and has a recorded failure. Pending, uncertain or completed uncached results still require reconciliation; no reservation is silently cleared. Successful cached results do not create another provider request or reservation.

Planning can include diagram blueprints for multiple scenes in one request. Photo candidates are combined into one bounded, numbered contact sheet for comparison, while the selected original and its credits remain separate. This reduces image input count without removing exact-scene pixel review. Diagram review still checks actual rendered pixels and disclosure. Narration remains a separate free Google route and can have its own limit.

Operations shows actual outbound text/vision attempts recorded since this update, over the last 24 hours. Cache hits and skipped models are not outbound requests. Earlier historical usage cannot be reconstructed exactly from these new counters, and the app does not invent it.

References: [Groq rate limits](https://console.groq.com/docs/rate-limits), [OpenRouter limits](https://openrouter.ai/docs/api/reference/limits).

## Reel Factory free-capacity check — 6 December 2026

Web research only; no provider was called. Most figures come from secondary sources and several conflict, so each must be confirmed in the provider console before the factory relies on it. Limits are per project/organization, not per API key.

| Provider | Reported free limit | Confidence | Factory need (8 Reels/day) |
| --- | --- | --- | --- |
| Gemini Flash-Lite (text + image input) | ~10–15 RPM, ~500 requests/day | Medium (several Oct 2026 readings) | Primary for ~130 text + ~110 vision calls/day: fits |
| Gemini Flash | ~5 RPM, ~20 requests/day | Medium | Critic/final checks only |
| Gemini TTS | Not found | Low | Not relied on; local TTS instead |
| Groq | 30 RPM / 1,000 per day per model today; one source reports a cut to 10 RPM / 100 per day per model from 14 Dec 2026 | Low (unconfirmed by Groq) | Fallback only; re-check after 14 Dec |
| OpenRouter `:free` | ~50 requests/day without credits | Low | Last fallback |
| Cloudflare Workers AI | 10,000 neurons/day shared across models; FLUX.1-schnell ~4.8 neurons per 512² tile | High (official pricing page) | Backgrounds/props: fits |
| Kaggle | 30 GPU h/week confirmed via `kaggle quota` on 7 Dec 2026 (resets Saturday 00:00 UTC); 12 h sessions; only GPU is T4 ×2 (P100 retired per Kaggle CLI 2.2.5). GPU access requires Kaggle identity (Persona) verification in addition to phone verification; unverified API-pushed GPU runs stay QUEUED with no error | High | Hero shots, music, lip-sync: tight, measured in Phase 0.5 |
| GitHub Actions (public repo) | Unlimited standard-runner minutes | High | Orchestration |
| Buffer free | 3 channels, 10 scheduled posts per channel at a time; API 1 key, ~3,000 requests/30 days | Medium | 2 channels × 3–4/day: fits if submitted daily |

Sources: [Gemini rate limits (official)](https://aistudio.google.com/docs/rate-limits), [memetik Gemini free tier](https://www.memetik.ai/guides/gemini-api-free-tier-limits), [imisofts Gemini Flash 20 RPD](https://imisofts.com/blog/gemini-api-free-tier-limits/), [klymentiev Groq](https://klymentiev.com/blog/groq-pricing), [activepieces Groq](https://www.activepieces.com/blog/groq-free-tier-daily-request-limits-2026-guide), [Cloudflare Workers AI pricing](https://developers.cloudflare.com/workers-ai/platform/pricing/), [gpuperhour free GPUs](https://gpuperhour.com/blog/free-cloud-gpus-and-credits), [Buffer plans FAQ](https://buffer.com/faq/plans-pricing/).
