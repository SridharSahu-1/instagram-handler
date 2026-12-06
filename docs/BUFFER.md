# Buffer publishing for The Why Club

This integration uses Buffer's current GraphQL API at `https://api.buffer.com`, with a personal API key for this owner's account. Your own Meta developer registration is not required. Buffer still needs a valid Instagram authorization; it cannot bypass an Instagram checkpoint or a disconnected channel.

## Owner setup

1. Sign in to Buffer and open https://publish.buffer.com/settings/channels. Connect **@the_why_club1** as a Professional channel using Instagram login. Confirm the correct Instagram account is active in that browser before authorizing.
2. At https://publish.buffer.com/settings/api create a personal key with permission to read your account/organizations, channels and posts, and create posts. Use Buffer's current scope labels. Do not put the key in chat or commit it.
3. Set `BUFFER_API_KEY` as a server-only secret on **both** Vercel production and the standalone worker. Keep previews separate. Redeploy/restart after setting it. Do not prefix it with `NEXT_PUBLIC_`.
4. Run migration `0007_buffer.sql` through the existing release migration command. Do not change previously applied migrations. The migration adds provider identities and a durable submission ledger without changing existing direct-Meta accounts or schedules.
5. In **Settings → Publish through Buffer**, choose **Load Instagram channels from Buffer**, then **Use @the_why_club1 via Buffer**. The server verifies the chosen channel belongs to the API key and is an active Instagram channel. No key or Instagram password is collected in the form.
6. Select that Buffer account during rendering or draft upload. Review the final caption and media. **Approve & schedule** binds approval to that revision. The form uses UTC.
7. Start the standalone worker. First use `DRY_RUN=1`: the due post becomes **simulated**, with no Buffer create request. Simulation is never counted as actual reach/publication. Paid content generation is separately gated by generation credentials and budgets.
8. After explicitly reviewing an actual public pilot, set `DRY_RUN=0` on both hosts and restart/redeploy. Approve a fresh real draft. Do not reuse fixture content. Verify the published post on Instagram and delivery status in Buffer.

## Scheduling and handoff

The studio stores the schedule locally; it does not preload an independent Buffer queue. At the due worker run, it submits one automatic `shareNow` post through Buffer. This preserves pause, cancellation and revision edits **before** handoff and avoids two independent schedules drifting. The worker must remain running; provider processing can add delay. The configured lateness window still applies before first submission. A paused Buffer channel defers the handoff within that window.

Images and ordered JPEG carousels use Instagram `post` metadata. Reels use a video asset and `reel` metadata, sharing to feed. Hindi narration and English/Romanized Hindi subtitles are already embedded by the media pipeline. AI-generated media is disclosed through the API input. Custom covers and native music insertion are not implemented here.

The studio persists intent before creating a remote post. A successful API response is recorded as **buffer pending** until a read-only query reports **sent** with a valid time. Only then is a real publication recorded. A Buffer post ID is never treated as an Instagram media ID.

Pausing after handoff cannot recall an accepted post. Manage pending/failed posts directly in Buffer. Editing media or captions there can change the eventual post outside the studio's original approval; inspect the final post in Buffer/Instagram. Disconnecting an account with pending or uncertain publications is blocked.

## Media delivery

Buffer requires stable public HTTPS file URLs through publication time. The integration uses `/api/media/<asset UUID>` on the canonical public app domain. Keep that domain accessible without Vercel SSO/bot protection. The bucket remains private; the route signs upstream R2 requests and **streams** final exports, including byte ranges, without buffering entire videos in Vercel. Private narration/original assets remain unavailable through this route. Storage/media reachability must be verified on the real deployment before live publishing.

Manual browser uploads still pass through a Server Action and therefore remain subject to Vercel's request-body limit; a Next body-size setting does not remove that limit. Worker-generated Reels upload directly to R2. Large manual uploads need a separate direct-upload flow and are not claimed complete by this branch.

## Failure and recovery

- Read-only Buffer errors contain no key, provider response text or token-bearing URL. Recheck the key/channel permissions in Buffer.
- A timeout, interrupted response, partial GraphQL error or malformed success may follow a successful mutation. The studio marks the outcome **needs reconciliation**, never automatically creates another post, and blocks edits/blind job retries.
- In **Operations**, inspect the exact channel, caption **and media** in Buffer, then enter the actual **Buffer post ID** and confirm that inspection. The server also checks the channel, caption and approved revision before adopting that existing post. A worker poll then confirms delivery. Reconciliation does not create a post.
- A rejected or failed remote submission is terminal in the studio. Investigate and resolve it in Buffer; automatically recreating it could duplicate a post. A corrected post can be prepared as a separately reviewed fresh draft.
- If a crash occurs after intent but before the response is stored, inspect Buffer even if the request may never have arrived. There is no automatic assumption that a missing response means a safe retry.

## Analytics and remaining production gates

The studio does not import Buffer metrics in this version. Its experimental metric surface is not a drop-in replacement for Meta insights. View performance in Buffer; studio metrics remain missing rather than fabricated. Buffer publications are excluded from Meta insights jobs. Research, generation and budget controls remain available, but timing recommendations without account performance are still cold-start estimates.

Buffer is the owner's selected production path as of 11 November 2026; direct Meta developer registration is not required. The recorded production checkpoints in [DEPLOYMENT-VERCEL.md](./DEPLOYMENT-VERCEL.md) confirm the Buffer integration was deployed and @the_why_club1 connected through live read-only discovery. Worker hosting, generation providers, real storage/media verification and a deliberately authorized public pilot remain pending. `DRY_RUN=1` remains the recorded production setting; a connected channel does not establish successful publication.

## Verification

`pnpm test` covers real isolated Postgres migrations and mocked API handoff/recovery, dry-run/pause/stale approval, media order and disclosure, fixture/private asset rejection, authenticated actions, credential-safe failures and streamed media delivery. `pnpm typecheck`, `pnpm lint` and `pnpm build` are required.

`pnpm test:buffer:e2e` launches an isolated local mock Next server and uses a **fixture-only** Buffer read adapter. It checks login, discovery, account selection, upload, revision approval, dry-run simulation and mobile layout. It never connects to a real Buffer channel or creates a Buffer post. Set `PLAYWRIGHT_EXECUTABLE_PATH` if a matching browser is not installed. It uses a separate PGlite directory, closes migration access before launching the web server and stops the server afterward.

## API references checked 10 November 2026

- https://developers.buffer.com/guides/getting-started.html
- https://developers.buffer.com/examples/get-organizations.html
- https://developers.buffer.com/examples/get-channels.html
- https://developers.buffer.com/guides/posts-and-scheduling.html
- https://developers.buffer.com/examples/create-image-post.html
- https://developers.buffer.com/examples/create-video-post.html
- https://developers.buffer.com/guides/hosting-media.html
- https://developers.buffer.com/reference
