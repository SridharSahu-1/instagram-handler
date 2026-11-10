# Google AI Studio free-tier setup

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
