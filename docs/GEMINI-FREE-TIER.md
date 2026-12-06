# Google AI Studio free-tier setup

## Four-model text routing

Set FREE_LLM_MODE=1 to route concept generation and editorial checks through these four supported models. Keep GEMINI_FREE_TIER_ONLY=1 for free-tier speech and template visuals. Requests try configured models in the listed order.

Automatic generation now uses licensed photographs and actual image checks rather than requiring template visuals or owner uploads. Vision requests exclude text-only routes, check OpenRouter's image modality/free pricing, and can fall back from Flash-Lite to the explicitly allowlisted free `gemini-3.8-flash` model with the existing Google key. This vision-only route requires `GEMINI_FREE_TIER_ONLY=1` and reserves zero cents. It does not change the four selectable text routes or promise independent/unlimited quotas. See [AUTOMATIC-GENERATION.md](./AUTOMATIC-GENERATION.md).

| Model | Provider model ID | Environment key |
| --- | --- | --- |
| Gemini 3.5 Flash-Lite | gemini-3.5-flash-lite | GEMINI_API_KEY or GOOGLE_GENERATIVE_AI_API_KEY |
| Qwen 3.8 27B | qwen/qwen3.8-27b | GROQ_API_KEY |
| GPT-OSS 120B | openai/gpt-oss-120b | GROQ_API_KEY |
| Gemma 4 31B | google/gemma-4-31b-it:free | OPENROUTER_API_KEY |

Three keys cover the four models. Google and Groq keys must belong to free/unbilled projects. The two Groq models share account limits. Reusing X Handler's keys also shares provider quotas with X Handler. GOOGLE_GENERATIVE_AI_API_KEY is accepted directly for text and speech.

Optional FREE_TEXT_MODELS selects and orders the supported aliases, for example `gemini-flash-lite,groq-qwen,groq-gpt-oss,openrouter-gemma`. Unsupported or repeated entries produce a configuration error. In this mode, endpoints and provider model IDs come from the fixed catalog.

Each attempt validates its output and records zero-cent usage and sanitized diagnostics. Quota errors create a persisted provider cooldown. OpenRouter's current public catalog must confirm zero input/output pricing and JSON support. Its request disables provider fallback and caps token prices at zero. The router tries only configured free models and reports a failure when they are unavailable. The Settings panel shows key presence, which still needs a live request to establish access.

Run `pnpm check:models` explicitly to send one small JSON probe per configured model. It uses an isolated in-memory database and reports sanitized status. Builds and fixture tests run independently of this diagnostic command. Vercel Secret/Sensitive values are write-only after saving, so reusing an existing project's credentials requires the original values from the owner's password manager or local source.

The three model keys are now saved in Instagram Handler Production and activated by deployment `dpl_9iEQG1P5qFcLAFamt3ceLXRCkSfy`. Live Gemini/Groq JSON and Gemini Hindi speech requests succeeded locally; OpenRouter returned 429. Automatic Reel scripts still failed validation and production rendering remains dependent on a separate worker. See [FREE-REEL-SOURCES.md](./FREE-REEL-SOURCES.md) for the verified scope and free media research. Workerless rendering, Pexels integration and remote Buffer scheduling are described in FREE-CLOUD-PLAN.md.

Provider references checked 11 November 2026 include [Groq free-plan models](https://console.groq.com/docs/rate-limits), [OpenRouter's model catalog](https://openrouter.ai/api/v1/models), [OpenRouter free variants](https://openrouter.ai/docs/guides/routing/model-variants/free) and [Vercel Secret variables](https://vercel.com/docs/environment-variables/sensitive-environment-variables).

## Single-provider setup

The studio can use one Gemini API key for concept writing, editorial checks and Hindi speech. A premium subscription is not required. The key must belong to an **unbilled Free-tier Google AI Studio project**. A generic Google API key needs access to the Gemini Developer API.

Save these privately in Vercel project `instagram-handler`, Production environment, and in the separate worker environment:

```dotenv
GEMINI_API_KEY=<your-private-Gemini-key>
GEMINI_FREE_TIER_ONLY=1
```

Redeploy the web application and restart the worker after changing their environments. No separate TEXT_API_KEY is needed in this mode. Defaults are `gemini-3.5-flash-lite` for text and `gemini-3.8-flash-lite-tts` for speech. TTS_VOICE defaults to Kore. Optional TEXT_MODEL, CRITIC_MODEL and TTS_MODEL overrides must be on the explicit free-tier allowlist. Leave TEXT_BASE_URL unset or use exactly `https://generativelanguage.googleapis.com/v1beta/openai`.

Keep Studio spending limits at zero. Paid adapters still require positive reservations and budget headroom. Free text and speech requests create deduplicated zero-cent ledger entries, settled at zero even on provider failure; free quota use is not monetary billing uncertainty. A 429 stops the request with a quota message. There is no automatic retry or fallback to a paid model.

The application **cannot determine a key's billing tier**. The flag is an owner assertion, not a Google billing control. Free-tier models can cost money on billed projects. Keep billing disabled on the Google project; don't enable billing to resolve a quota error. Model availability and quotas depend on Google's current project limits. A successful model-list response does not establish free quota or billing status.

Images and carousels use local templates instead of paid AI illustration generation in this mode. Reels already use template scenes; narration uses Gemini speech. These are composed explainers, not generative video clips. Source validation, Hindi narration, English/occasional Romanized Hindi captions, review, approval, dry-run and scheduling safeguards remain in place.

Use **Find trending ideas → Develop this idea** to reuse the free public-source evidence pack. Ad-hoc Tavily research remains a separate adapter and is blocked by zero spend caps. Rendering and scheduled publishing still require the separate always-running worker with FFmpeg, the shared database, R2 credentials and provider settings. Vercel currently hosts the web interface only.

Locally verified with stubbed provider responses: text/critic results at zero budget, one-request quota failure without paid fallback, rejection of unrelated endpoints/paid models/missing keys, paid budget gates, request deduplication, speech response handling and template image production without remote image calls. These tests do not establish live model access, natural Hindi speech quality or worker hosting.

Official references checked 10 November 2026: [Gemini compatibility](https://ai.google.dev/gemini-api/docs/openai), [model pricing/free-tier availability](https://ai.google.dev/gemini-api/docs/pricing), [AI Studio API keys](https://aistudio.google.com/api-keys).
