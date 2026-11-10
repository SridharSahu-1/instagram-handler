# Instagram ranking research and app requirements

Research date: 8 November 2026. Scope: organic discovery for a new professional account. This document informs the standalone app; it does not reproduce Instagram's proprietary model or promise maximum possible views.

## Evidence and limits

Use three labels throughout implementation:

- **Published mechanism:** described by Instagram/Meta; record the source date because behavior evolves.
- **Reported guidance:** a public statement reported or indexed elsewhere, with incomplete direct retrieval.
- **Experiment:** our proposed creative or scheduling tactic; effectiveness must be measured on this account.

Several Instagram creator pages, Mosseri's Reel, and current Transparency Center cards could not be fully retrieved through the available tools. Do not present them as directly inspected. The research below uses accessible Meta explanations, including an October 2026 clarification, and identifies the narrower verification limit around the commonly cited three-signal summary.

## 1. How discovery works

**Published mechanism.** Meta describes understanding content across modalities, retrieving candidates relevant to a viewer, then ranking and balancing recommendations. Skipping and explicit negative feedback help update preferences. This is interest matching, rather than one account-wide score that places a post identically for everyone. [Meta engineering explanation, 29 June 2023](https://ai.meta.com/blog/ai-unconnected-content-recommendations-facebook-instagram/)

**App inference:** define the intended viewer before selecting a trend. Each brief must record the viewer's problem, why this topic fits, and what the finished content delivers. Keep narration, visuals, and captions coherent. Relevant keywords aid clarity; they are not a documented substitute for viewer response.

## 2. Different surfaces have different jobs

**Published mechanism.** Instagram describes separate ranking systems. Reels emphasize discovery and entertainment, including predicted resharing and full watches. Explore predicts interest including likes, saves, and shares. Feed uses interest and interaction history; Stories emphasize established relationships. Its 2023 explanation also describes recommendation eligibility and reduced visibility for some low-quality or recycled Reels. These are historical published mechanisms, not verified current numeric weights. [Instagram Ranking Explained, 31 May 2023](https://about.instagram.com/blog/announcements/instagram-ranking-explained)

**App design:** prioritize Reels as a discovery experiment, use image carousels for useful reference material, and add Stories later for audience relationships. Compare each format against its own history. Do not declare Reels universally superior to images or compare watch-time values against carousel engagement as equivalent measurements.

## 3. What to optimize

**Reported guidance.** Search indexing of Mosseri's January 2025 Reel and secondary coverage identify average watch time, likes per reach, and sends per reach as key diagnostics. The connected/follower versus unconnected/non-follower distinction is widely reported, but direct video retrieval was blocked. Do not assign precise weights or claim a send equals a particular number of likes. [Primary statement, direct retrieval unavailable](https://www.instagram.com/reel/DFFyRp-pINJ/), [secondary coverage](https://buffer.com/resources/instagram-algorithms/)

**Published clarification.** Meta's October 2026 explanation says sharing, engagement, watch time, and competition affect distribution; follower count alone does not determine reach. It also distinguishes repeat views from unique people, and warns that more posting does not ensure more reach per post. The page addresses a Brazilian political-account dispute; these general measurement explanations do not establish universal outcomes or transfer its election-specific restrictions to this account. [Meta clarification, 22 October 2026; Portuguese](https://about.fb.com/br/news/2026/10/numero-de-seguidores-nao-determina-o-alcance/)

**App objective:** improve mature organic reach/views while tracking watch quality, sharing/saving, audience growth, and cost. Use a dashboard of outcomes before compressing them into a learning reward.

## 4. New-account distribution and originality

**Published mechanism.** Meta's April 2024 update describes showing eligible content to a small interested audience, then broadening distribution for stronger performers. It also describes favoring original content over identical reposts. This is a qualitative description, not a universal fixed-size test audience or published pass/fail threshold. [Original-creator update, 30 April 2024; Portuguese](https://about.fb.com/br/news/2024/04/ajudando-o-criador-de-conteudo-a-encontrar-novos-publicos/)

**App requirements:** create original demonstrations, explanations, examples, or stories. Keep provenance and duplicate detection. Adapt successful ideas with new substance. An AI-generated asset is not automatically a compelling original contribution; inspect the final result for usefulness and repetition.

Recommendation eligibility is a prerequisite to investigate when discovery falls, not an explanation for every low-performing post. Provide an owner checklist for checking native Account Status; do not pretend the app can read that status unless an endpoint is verified. Eligibility itself does not guarantee recommendation.

## 5. Creative experiments to implement

These are hypotheses derived from the mechanisms above, not Instagram-mandated formulas.

| Experiment | Production behavior | Evaluation |
| --- | --- | --- |
| Immediate context | Show the result/problem in the opening; avoid a generic intro | Skip rate where available, average watch time, mature reach |
| Clear payoff | Deliver the promised example before adding a call to action | Watch quality, shares/reach, substantive feedback |
| Sendable usefulness | Make a tool, explanation, joke, or insight valuable to a specific recipient | API shares/reach, honestly labeled as aggregate shares |
| Reusable information | Turn checklists, comparisons, and instructions into readable carousels | Saves/reach, shares/reach, mature reach |
| Appropriate length | Test short and medium versions of different original ideas | Compare watch time within length bands and mature reach |
| Visual evidence | Prefer a working demo or meaningful visual sequence over decorative motion | Watch quality and outcome versus matched prior content |
| Recurring series | Publish related original episodes with recognizable value | Series-level reach and account growth over several weeks |

Do not add fake suspense, duplicate uploads, unreadably fast text, or artificial loops just to inflate views. An apparently strong metric can hide a poor experience. Do not automatically delete and repost a weak first-hour result.

For the provisional AI/coding niche: compare a generic tool roundup against an original screen-recorded solution to a specific coding problem. The latter's audience fit and proof are testable advantages, not guaranteed wins.

## 6. Timing is an experiment alongside content

The evidence supports recency and competition as factors; it does not establish a universal best hour or prove timing dominates content. Rotate a few audience-local windows, balance topic/format allocation, and compare mature outcomes. Store schedule uncertainty. Do not infer a best weekday from one exceptional Reel.

Test content and timing separately where possible. A strong topic published in one slot does not establish that the slot caused its success. Preserve an exploratory share of posts and pool sparse groups instead of creating dozens of under-sampled arms.

## 7. Measurement contract

The current API reference documents views, reach, shares, saves, likes, and supported Reel watch-time metrics. It also warns of delayed/empty insights and unavailable carousel-child insights. Capability-check by format/version; keep missing values null. [Meta media insights reference](https://developers.facebook.com/documentation/instagram-platform/reference/instagram-media/insights)

Store at fixed post ages, including a later backfill:

- Organic reach and views, with paid or cross-platform totals kept separate when present.
- Likes/reach, shares/reach, saves/reach, only when the denominator is available and positive.
- Reel average watch time, duration, and supported skip-rate values.
- Supported profile/follow metrics; use account-level growth without invented per-post attribution when necessary.
- Format, topic, intended audience, hook, visual structure, length band, scheduled/actual time, creative revision, and cost.

Average watch time divided by duration is a duration-normalized indicator, not exact completion rate. Aggregate API shares are not a verified private-DM-send counter. Views can include repeat watching; report reach alongside them. Do not invent per-second retention charts from an average or per-slide drop-off from carousel totals.

## 8. Trial Reels

**Published mechanism.** Trial Reels show content to non-followers first. Meta describes initial insights at about 24 hours and an optional sharing decision based on performance within 72 hours. This is not a guarantee that every new account can use the feature or that trials are randomized controlled tests. [Meta Trial Reels announcement, 10 December 2024, subsequently updated](https://about.fb.com/news/2024/12/trial-reels-try-content-non-followers-first-see-what-perfoms-best/)

**App requirement:** capability-gate trial publication. Record trial status and graduation because its distribution differs from ordinary posts. Evaluate trials separately; never silently pool trial and normal reach histories.

## 9. Decision loop

1. Select an audience and a source-backed idea.
2. Draft three hooks; choose one before expensive rendering.
3. Review originality, opening, clarity, payoff, media quality, and sources.
4. Publish in an exploratory or exploitation slot, recording the assignment.
5. Collect provisional metrics; backfill before judging a winner.
6. Compare with comparable posts at the same age and format/length band.
7. Update the topic/format model once per evaluation epoch; recompute corrected outcomes rather than double-counting snapshots.
8. Propose the next original episode and one explicit experiment.

Keep editorial quality estimates separate from observed outcomes. A model's opinion is not measured retention or a calibrated viral probability. Use matched comparisons and uncertainty; causal claims require stronger experimental evidence.

## 10. Claims the app must not make

No secret algorithm weights, guaranteed viral scores, universal retention thresholds, fixed test audience sizes, mandatory hashtag counts, mandatory posting volume, or universal golden posting hour were established by this research. Treat them as unsupported unless new primary evidence is recorded. Prioritize learning from this account's actual audience response.
