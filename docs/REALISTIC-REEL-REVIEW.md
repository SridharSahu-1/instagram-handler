# Realistic imagery and image-to-video review — 11 November 2026

The owner requested photographic visuals and natural VFX rather than more vector diagrams. This review uses real NASA source imagery, an original photographic-style generated plate, and actual LTX image-to-video output. The generated landscape is illustrative, not evidence of an actual location or event.

## Outputs

Local workspace files, retained outside Git:

- `.local/realistic-review/himalayan-plate.png`: original photographic-style plate made with the built-in imagegen tool, not an OpenAI API key or CLI call.
- `.local/realistic-review/earth-source.jpg`: NASA image PIA18033, a 2012 Suomi NPP / VIIRS satellite composite, not a live photograph or current event. Source metadata is retained in `nasa-source.json`.
- `.local/realistic-review/ltx-mountains.mp4`: successful 3.04-second LTX 2.3 distilled output, 512 × 768, 24 fps, H.264/AAC.
- `.local/realistic-review/ltx-mountains-hq.mp4`: successful higher-resolution 3.04-second output, 1024 × 1536, 24 fps, H.264/AAC. The prompt asks for natural cloud drift and a restrained camera move.
- `.local/realistic-review/sky-realistic-vfx.mp4`: edited vertical review combining source imagery, photographic light VFX and the successful HQ clip, with reused Hindi narration. Exact codec and duration checks are in `render-report.json` after rendering.
- LTX request/result records are in `ltx-report.json`, `ltx-hq-report.json` and `ltx-final-report.json`. A final six-second HQ attempt returned the demo's generic error with null detail. Its cause is unverified; it is not recorded as a successful generation or specifically as quota exhaustion. No further retries or paid fallback.

## Prompts and tool choice

The photographic plate used the **built-in imagegen tool** with this prompt:

> Use case: photorealistic-natural. Asset type: a clean photographic background plate to be animated into a vertical science-explainer Reel about the blue daytime sky. Create one portrait 9:16 photographic image, no panels or collage. A documentary landscape photograph from a high viewpoint in the Himalayas, looking over layered mountain ridges towards a modest distant snow-covered peak, with a wide expanse of natural deep blue sky occupying the upper 60 percent. Wispy and puffy real-looking clouds in the middle distance with physically believable scale and soft shadows; dark rocky foreground ridge at the bottom to allow separate foreground parallax. Captured on a professional cinema camera with a normal 35mm lens, natural noon light, subtle atmospheric haze between ridges, tactile irregular rock and snow textures, restrained realistic contrast and colour. The feeling must be an actual location filmed for a nature documentary, not fantasy art or an AI illustration. Composition: tall portrait, clear sky near upper third for later text; mountains at bottom 35 percent; cloud shapes with organic irregular edges. Avoid: text, logos, watermarks, graphics, diagrams, fake glowing particles, oversized sun, visible planet, lens flare, neon colours, oversharpening, symmetrical mountains, plastic surfaces, excessive HDR, painterly texture. Do not draw people or buildings. Produce a high-detail photographic plate suitable for subtle camera movement and cloud drift in postproduction.

The successful LTX runs used the official public ZeroGPU demo, image conditioning, seed 42, prompt enhancement off, three-second duration, and the low/HQ dimensions above:

> A quiet natural-history documentary shot from a high Himalayan viewpoint. The camera slowly tracks sideways past the dark rocky foreground, revealing subtle foreground parallax. Real cumulus clouds drift gently across the blue sky and their shapes evolve subtly; distant mountain ridges stay geometrically stable. Daylight remains natural and stable. Preserve the photograph exactly: no new objects, no morphing terrain, no fake glow, no dramatic cinematic colour grading, no text, no speech or music. A calm real camera shot with soft wind ambience.

For the unsuccessful six-second take, the sideways tracking sentence was replaced by: “The camera makes a barely perceptible slow push forward, about one percent over six seconds. Keep the foreground ridge and distant mountain geometry stable.”

## Implementation scope

The local composer now accepts decoded video clips alongside images and motion graphics. It replaces clip audio with the selected narration, preserves clip motion, crops to the vertical frame, and holds a short end frame instead of blindly looping a camera move. Photographic plates accept bounded JPEG/PNG buffers with signature validation; credits are escaped and generated plates are labeled. No URL is fetched implicitly by the renderer. Renderer cache version is `motion-v3`.

The demo scripts are explicit local research commands. The public LTX endpoint is **not** integrated as a production provider, and there is no promise of recurring free throughput or a production availability guarantee. Automatic photo/clip selection in the studio and hosted rendering remain separate work. Existing produced/approved drafts are unchanged. No public publishing or production deployment occurred.

Final verification: the edited review is 15.07 seconds, 1080 × 1920, H.264/AAC. All 19 relevant media/video/Hindi tests passed; the focused plate test passed again after the final input/background adjustment. Typecheck, lint, production build and `git diff --check` passed. Decoded preview frames and the HQ model clip's beginning/middle/end were visually inspected. Subtitle timing remains diagnostic rather than a claim of precise speech alignment.

## Sources checked

- [Official LTX 2.3 demo](https://huggingface.co/spaces/Lightricks/LTX-2-3) and its [source](https://huggingface.co/spaces/Lightricks/LTX-2-3/blob/main/app.py): confirmed image conditioning, configurable duration/resolution and a 75-second GPU request budget in this deployment.
- [Hugging Face ZeroGPU](https://huggingface.co/docs/hub/spaces-zerogpu): shared per-user quotas also apply to API calls; these demo successes do not establish dedicated compute.
- [NASA image PIA18033](https://images.nasa.gov/details/PIA18033), [source image](https://images-assets.nasa.gov/image/PIA18033/PIA18033~orig.jpg), and [NASA media guidance](https://www.nasa.gov/nasa-brand-center/images-and-media/). Source credit is retained; NASA endorsement is not implied.
