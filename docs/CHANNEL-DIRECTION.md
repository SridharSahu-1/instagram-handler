# Channel direction: fun Hindi learning

Owner request: informative content that makes learning fun, uses current trends to explain ideas, and narrates videos in Hindi.

## Creative direction

- Audience: curious Hindi-speaking learners; initial audience timezone Asia/Kolkata.
- Language: natural spoken Hindi, written in Devanagari for reliable narration. Useful English technical terms can remain.
- Voice: warm, expressive storytelling with natural pacing and clear pronunciation.
- Structure: verified timely hook -> funny relatable analogy -> simple explanation -> memorable takeaway.
- Default presentation: faceless original diagrams, illustrations, readable text and captioned Reels. The existing Reel preset is 15–45 seconds.

## Topic pillars

1. Science and space.
2. Technology and AI.
3. Psychology and human behaviour.
4. Everyday science and systems.
5. History and culture.

Illustrative angles, not claims of current trends:

- When an AI feature trends: “AI जवाब बनाता कैसे है?”
- When a space story trends: “रॉकेट उड़ता कैसे है?”
- When an optical illusion trends: “हमारा दिमाग ऐसा क्यों देखता है?”
- When a gadget trends: “इस तकनीक के पीछे असली विज्ञान क्या है?”

## Research and generation

Discovery searches recent pillar-related India news in English and relevant public community sources. The source language and Hindi narration language are separate. Recent publication dates, relevance, duplicate filtering and explicit evergreen labels are retained. This is public-source discovery, not access to Instagram's private trend or audio-ranking data.

The concept prompt follows the configured Hindi language/tone. Hindi Reel scripts are checked for predominantly Devanagari narration before speech generation. Delivery directions are passed through the provider's speech_metadata annotation, separate from the verbatim spoken transcript. Speech cache identity includes language, style, voice and model.

The channel profile is applied once through migration 0005. Later owner edits in Settings remain editable and are not reset by subsequent deployments.

## Verification and open gates

73 local tests, typecheck and lint passed after the Hindi changes. A real Hindi JPEG fixture was rendered and visually checked. The production build passed and release dpl_5t41VXSucFWX7Xoxejt9namMBNWN reached READY after owner identity verification. The cloud build confirms migrations completed, applying the Hindi profile. The owner confirmed both Instagram post captions and video subtitles should be mostly English, with occasional Hindi written in English letters. Caption policy is implemented and tested; production migration 0006 was applied by release `dpl_B99QYUqfg8SuUW2QTo6AK8mQAHrK`, verified READY with successful cloud migration/build logs. The complete caption suite passed 76 tests plus typecheck, lint and production build; anonymous public health/readiness checks passed. No real synthesized Hindi speech or paid provider generation has been run. Provider credentials, explicit spend caps, media storage, worker hosting and Instagram authorization remain required before live operation. The worker Dockerfile includes Noto fonts for Devanagari; the container image has not been built in this restricted session.

Official speech configuration reference: https://ai.google.dev/gemini-api/docs/speech-generation

## Written-language policy

Voiceover remains Hindi in Devanagari. Instagram captions and video subtitles each have an independent Settings control: original language, English, Hindi in English letters, or a mostly-English mix with occasional Romanized Hindi. The initial profile uses the mixed policy for both; a stable topic-based choice favours English without presenting that mix as a measured growth strategy.

Examples: English “Learn one useful idea with a simple example.” Romanized Hindi “Aaj kuch naya seekhte hain!” These are illustrative captions, not current trend claims.

Translated subtitles are generated as paired spoken/subtitle segments. Spoken segments must concatenate to the Hindi narration exactly. Each audio segment is synthesized from its Hindi text, and its translated subtitle is displayed for the measured audio duration. Missing translations, stale narration pairs and Devanagari text in English/Latin-script captions are rejected before rendering. Owner review includes editable paired voice and subtitle text. Translation semantics still require review; script/timing validation alone does not prove translation accuracy.

Bilingual concept packs request a larger text output allowance to include both the transcript and aligned translations. Configure conservative provider estimates and spend caps before live generation. No paid calls were made during this change.
