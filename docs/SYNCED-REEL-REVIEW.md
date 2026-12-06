# Normal-speed narration and sentence-synced shots — 11 November 2026

This replaces the prior photographic review. That review incorrectly showed Earth while the narrator described sunlight, slowed an earlier voice clip with `atempo=0.62`, and divided it into visual slots without matching spoken sentence boundaries. Those choices were not acceptable semantic alignment.

## Corrected local output

`.local/synced-review/sky-synced-normal-voice.mp4` is 10.84 seconds at normal voice speed, 1080 × 1920, H.264/AAC. Three exact Hindi sentences were generated separately with the configured Gemini free-tier speech adapter; their actual WAV durations determine both captions and shot boundaries. No speed filter, arbitrary equal partition, or 15-second silent fill is used.

| Time         | Spoken sentence                    | English caption                         | Selected visual                                                 |
| ------------ | ---------------------------------- | --------------------------------------- | --------------------------------------------------------------- |
| 0.00–3.40 s  | सूरज की रोशनी में कई रंग होते हैं। | Sunlight contains many colours.         | Visible daylight Sun in a photographic-style illustrative plate |
| 3.40–7.48 s  | हवा नीली रोशनी को अधिक बिखेरती है। | Air scatters blue light more.           | Photographic sky with a schematic light-scattering overlay      |
| 7.48–10.84 s | इसलिए दिन में आसमान नीला दिखता है। | That is why the daytime sky looks blue. | Previously verified LTX sky/landscape clip                      |

There is no Earth image in this output. The selected video clip is 3.04 seconds; its last frame holds for the remaining approximately 0.32 seconds of the final sentence, with no camera loop or voice stretching. Captions are aligned at sentence/clip boundaries. No forced word-level alignment or automatic transcription verification is claimed.

Native voice files, measured storyboard, exported frames and the encoded stream/timeline report are retained under `.local/synced-review/`. These are diagnostic assets, not production account data or a published post.

Verification: all 20 relevant media/video/Hindi tests passed, and a subsequently added focused pre-provider mismatch test passed separately. Typecheck, lint, production build and `git diff --check` passed. Decoded shot entries and midpoints were inspected against this table. Rendering duration equals the measured 10.84-second narration.

## Implementation

- The composer ends at measured narration length and returns its actual scene timeline. Existing voice segmentation, duration caps, credit handling, approval and publishing gates remain intact.
- For this bounded Sun/blue-sky explanation, the actual spoken text selects sunlight, scattering or sky. This replaces scene selection by position or elapsed fraction. Unknown narration uses neutral illustrative visuals; this routing rule is not a general semantic fact-checker.
- Caption/voice subjects are checked before any speech request. Explicitly bound plates/clips must match the expected subject; an Earth plate is rejected for the Sun/sky shots even if mislabeled as sunlight.
- Default sunlight scenery no longer renders the Earth globe. Reel headings use the actual paired caption. Renderer version is `motion-v4`; produced/approved drafts are unchanged.
- This local preview deliberately supplies the reviewed plates and clip. Automatic photographic-asset selection and a production LTX provider remain unimplemented.

## Prompts and sources

The new Sun plate was created with the **built-in imagegen tool**, copied into `.local/synced-review/sunlight-plate.png`. Exact prompt:

> Use case: photorealistic-natural. Asset type: vertical photographic background plate for an educational Reel. Primary request: show SUNLIGHT, because the spoken line says 'Sunlight contains many colours'. One portrait 9:16 documentary photograph of the real-looking daytime sun shining through very thin high cloud into a blue sky. The sun itself must be clearly visible as a modest white overexposed disk with natural glare in the upper-middle right, not a huge fantasy orb. The upper 70 percent is a believable blue daytime sky with delicate thin clouds; a small soft silhouetted tree canopy frames the bottom corners. Natural exposure, restrained contrast, realistic organic cloud textures, subtle warm sunlight bloom, 50mm cinema-camera appearance. Give enough dark blue sky in the upper left for later headlines. Photographic nature-documentary realism. Do not add text, labels, diagrams, spectrum graphics, planets, Earth, space, stars, lens-flare circles, multiple suns, oversized sun, saturated orange sunset, or neon glowing effects. This must be sunlight seen from the ground in daytime, and not a view of Earth or outer space. A clean realistic image plate that can support gentle camera motion.

Each Hindi sentence above was passed verbatim to the existing Gemini speech adapter, using voice Kore and this separate speech-direction annotation:

> Read this exact Hindi sentence at a NORMAL natural conversational pace with clear pronunciation and a calm friendly voice. No slow or dramatic delivery, no extra words, no long pauses. Do not speak the instructions.

The photographic atmosphere plate and LTX clip are reused from [REALISTIC-REEL-REVIEW.md](./REALISTIC-REEL-REVIEW.md), which retains their exact prompts and origin. Generated images/clips remain labeled illustrative. No new LTX call, paid fallback, public post or production deployment occurred.
