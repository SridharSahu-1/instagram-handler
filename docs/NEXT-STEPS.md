# Reel Factory: next steps (paused 8 December 2026)

Phase 0.5 prototype is paused here. Read this together with `docs/PROGRESS.md` and `docs/DECISIONS.md` before resuming.

## Where things stand

- **Education Reel #1, "Why are yawns contagious?"** is in `.local/prototype/education-202612071110/` (local only, not committed, not published).
  - Script passed the critic. Sources were corrected to Wikipedia "Yawn" and "Emotional contagion", and every edit is logged in `script.json` → `edits`.
  - Voice: Parler Divya. The owner picked these takes (`takes.json`): shot 1 t1, shot 2 t2, shot 3 t2, shot 4 t2, shot 5 t1, shot 6 t2.
  - Images: FLUX.2 klein 4B on Cloudflare Workers AI, reviewed per line (`images/review.json`).
  - Assembled with `pnpm assemble` to `reel.mp4`: 43 s, 1080×1920, −14.7 LUFS.
  - **Owner verdict: "just images with caption".** A slideshow of stills does not meet the bar.
- **Wan 2.2 TI2V-5B image-to-video test** (Kaggle T4, `kaggle/video-test/`). The test ran, but the owner rejected the result.
  - Each 3.4 s clip at 480×832 took about 12 minutes.
  - **Owner verdict: "not that great … fingers look AI generated from a cheap model".** Free AI video of realistic people is below the bar.

## Decided direction (owner to confirm on resume)

1. **Education:** use real, commercially licensed stock footage from Pexels and Pixabay, matched to each exact line and visually reviewed.
   - AI images are used only for what a camera cannot show, and carry an on-screen "Illustration" label.
   - The existing Wikimedia footage search (`lib/media/automatic-footage.ts`) has too little everyday footage to be enough on its own.
2. **Comedy:** stylized 3D animated look, where small imperfections read as style.
   - Use mostly still, high-quality character frames with subtle motion: blinks, head turns and lip-sync.
   - Avoid large hand movements.
   - Test one shot and get owner approval before building more.

## Waiting on the owner

- [ ] Create free **Pexels** and **Pixabay** API keys and add `PEXELS_API_KEY` and `PIXABAY_API_KEY` to `.env.local`. Never paste keys into chat or commit them.
- [ ] Rotate the **Cloudflare Workers AI token** that was pasted in chat on 7 December 2026, then update `CLOUDFLARE_API_TOKEN` in `.env.local`.
- [ ] Rotate the **Kaggle token** that was pasted in chat earlier.
- [ ] Watch `~/Downloads/reel-factory-prototypes/education-1-why-yawns-are-contagious.mp4` and say which non-video parts to change: caption style, hook box, pacing, voice.

## Next build steps

1. **Stock footage search:** add Pexels and Pixabay video search to `lib/media/` (free keys, commercial use, no attribution required). Record the provider, creator, source URL and license for each clip.
   - Allow only the providers' video CDN hosts.
   - Pick portrait or croppable clips, at least 1080 px tall.
2. **Footage review:** build `pnpm render:footage <dir>`.
   - For each shot, search 3–5 candidate clips from the shot's visual description and line.
   - Extract key frames and review them against the exact spoken line, as was done for the images. Use the free vision model, plus a recorded Claude review during the prototype.
   - Store picks in `footage/review.json`.
3. **Assembler:** let `lib/factory/assemble.ts` take video clips per shot.
   - Trim each clip to the measured voice duration; slow it down or hold the last frame when a clip is too short, and never stretch speech.
   - Keep the Ken Burns stills only for illustration shots.
4. **Re-render** education Reel #1 with real footage and send it to the owner.
5. **Music:** run the ACE-Step 1.5 (MIT) bed music test on Kaggle GPU. The code is in `kaggle/media-bakeoff/media.py` (the music part). Add music ducking (already supported via `--music`) and SFX mixing (cues exist as `sfxCues`, not mixed yet).
6. **Comedy:**
   - Raise script quality until it passes and is genuinely funny (owner judges).
   - Generate a 3D character sheet and a consistent scene with FLUX.2 klein reference images.
   - Test a subtle-motion and lip-sync option on one shot (MuseTalk or similar, commercially licensed only), then get owner approval.
7. Produce 3 education and 3 comedy prototype Reels for owner approval. Then wire the factory into the app's existing revision approval, publishing, budget and pause flow (Phase 1).

## Operational notes learned

- **Kaggle GPU:**
  - Never pass `--accelerator`. That made jobs queue for 10+ hours. Plain `enable_gpu: true` gives T4 ×2 at once.
  - New versions of an existing GPU kernel often stay QUEUED, while a **new kernel slug** starts immediately.
  - Deleting a kernel cancels its queued run; the CLI has no cancel command.
  - At most 2 batch GPU sessions are allowed, and queued runs count toward that.
- **Wan on T4:** run the UMT5 text encoder on GPU 1, then drop it. Use fp16, because bf16 falls back to math attention and runs out of memory. Enable VAE tiling.
- **Workers AI FLUX.2 klein 4B:** about 7 s per 768×1344 image. Prompts must forbid text, signage and posters, or the model writes gibberish.
- **Education research:** `lib/factory/research.ts` has the free model name exact Wikipedia articles, fetching one page per request (full extracts are only returned one page at a time).
- **Commands:**
  - `pnpm prototype --channel comedy|education --topic "…"`
  - `pnpm render:voices <dir>`
  - `pnpm render:images <dir> [--shot id --seeds 1,2]`
  - `pnpm assemble <dir> [--music file]`
