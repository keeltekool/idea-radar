<!-- Copy of the Loop Control Center prompt (source of truth), synced 2026-12-05. Edit in LCC, then re-copy. -->

# EE AI Builders Watch - loop run book (`run loop ee-ai-watch`)

Manual-only loop, ~2×/month, attended. All analysis in-session - NO paid LLM APIs.
Working dir: `C:\Users\Kasutaja\Claude_Projects\idea-radar`. Spec: `EE-AI-Influencers-Watcher/SPEC.md`. Census ledgers: `EE-AI-Influencers-Watcher/discovery/`.

## Binding rules

1. **Substantive or silent.** Classify every changed page SUBSTANTIVE (new/removed offer, pricing shift, new claimed metric, new named client, positioning rewrite, event announcement) vs COSMETIC (wording shuffles, nav, cookie text, testimonial rotation). COSMETIC is never stored or reported.
2. **Empty WEBSITE run is valid - a shallow LinkedIn section is not.** No substantive website changes → say so in one honest line, never invent website trends. But whenever the sweep ran, the LinkedIn analysis is the memo's main event and MUST be deep (see step 7). "Not much changed" is never acceptable when 50+ posts were captured.
3. **Baseline absorption:** `status="new"` snapshots (new sources) update signal profiles, never the change log.
4. **Field Brief edits are surgical** - touch only stale sentences, cite source URLs. Never regenerate.
5. **Social Sweep is a STANDARD step of every run** (user decision 2026-07-09). Attended, read-only forever, MUST abort instantly on any LinkedIn challenge/captcha screen - the run then continues on website data only. The user may say "skip the sweep" for a given run; otherwise it fires.
6. **LinkedIn coverage is a PROCESS, not ad-hoc** (user decision 2026-07-10). Player registration and LinkedIn enrichment happen inside the run (steps 1–2); coverage is reported every run. Facebook is permanently out of scope.
7. **Not only LinkedIn** (owner rule 2026-12-04). Every player's public channels beyond LinkedIn are watched as sources: YouTube channel feed (`https://www.youtube.com/feeds/videos.xml?channel_id=UC…`), podcast RSS, blog RSS, newsletter archive. run-watch turns RSS/Atom into pages. A new candidate needs at least one opened non-LinkedIn public source.
8. **Who counts** (owner-approved 2026-12-04): sells AI training, AI implementation or AI builds in Estonia or in Estonian, under a company or personal brand, active in 2026. Out: universities, general IT schools, government programmes, foreign software products, integrators where AI is a minor line. Clear passes are added; borderline cases go to the owner.
9. **Memo form** (owner order 2026-10-05): short bullet blocks, one idea per line, digits, no em dashes, no storytelling. Publish a preliminary memo right after the website analysis; `save-watch-memo.ts` replaces it in place after the sweep.

## Steps

1. **Scrape:** `npx tsx worker/src/watch/run-watch.ts` - last stdout line is RunSummary JSON (`runId`, `outFile`, counts, `playersRegistered`). Admin-added competitors without a player row are auto-registered as `archetype='unclassified'`. Non-zero exit → print error verbatim, STOP. Then **triage:** `npx tsx worker/src/watch/triage.ts <runId>` → reading list `scripts/output/watch-triage-<runId>.md` (site-wide chrome folded, FAQ expansions and digit-free rewordings dropped, identical deltas merged, new pages listed by first lines).
2. **Discovery + LinkedIn enrichment (standard step):**
   - (a) **Discovery:** check the standing sources for names not yet tracked: topai.ee (trainer ranking), tark.ee/koolitused/ai-koolitus, aiagentuur.ee/ai-uritused (event organisers), the newest guests in the Kasvuminutid / AIPowerment / Human Intellect podcast feeds (they are sources, so they show in triage), agency comparison articles (marketingsharks.ee, krattconsultancy.com "Parimad AI agentuurid Eestis"). Apply rule 8; list candidates with their non-LinkedIn evidence in the summary for the owner's yes and append them to the discovery ledger. Approved ones: player row + sources (home, offer pages, feeds).
   - (b) **Enrichment:** query `watch_players WHERE active AND linkedin_url IS NULL AND archetype <> 'self'` (plus every slug in `playersRegistered`). Identify the person behind the brand; take a LinkedIn slug only when the player's own site or its TopAI profile links it AND the slug opens to that person (one read-only page visit with `.pw-profile`). Own-site links can be dead (2026-12-05: krister.ee linked a 404). Never guess a URL; unverifiable → NULL, list in summary. Prefer the person's profile over a company page.
3. **Social Sweep (standard step):** `npx tsx worker/src/watch/social-sweep.ts --runId <runId>`. Headed Playwright `.pw-profile`, randomized order, 20–60s dwell, read-only, cursor-gated inserts into `watch_posts`, updates `scrape_runs.posts_captured`. Quiet or undated-only profiles (nothing dated in 90 days) are swept on even run ids; `--all` forces every profile. Posts the player already has are skipped; reposts are stored as `[repost of <author>] …`. Exit 2 = challenge-abort: log it, continue website-only. **Exit 3 = every profile unparsed = LinkedIn changed its post markup:** open one activity page read-only, find the post card, update `POST_CARD` in social-sweep.ts, ship, re-run the sweep.
4. **Analyze:** read `watch-triage-<runId>.md` (pull a full snapshot from `snapshots` only when a delta needs context). Classify per rule 1. For substantive: insert `watch_changes` rows (runId, playerSlug, sourceId, change_type: new_page|content|pricing|metrics|positioning|removed|social, summary, impact, sourceUrl). `status="new"` pages from crawl discovery: new_page changes ONLY if they represent a real new offering. Feed items (YouTube videos, podcast episodes, blog posts) are evidence for the memo; log one only when it announces an offer, price, client, metric or event.
5. **Signal profiles:** for players with substantive changes or new posts, regenerate the profile via `npx tsx worker/src/watch/digest.ts <slug>` and write `{runId, profiles:[...]}` → `npx tsx worker/src/watch/save-signals.ts < _signals.json`. Include `diffSummary` vs the prior profile.
6. **Field Brief:** apply surgical edits to `watch_brief` sections in Neon for substantive changes (update the relevant archetype/player mentions; prepend dated entries to `recent-changes`, cap 10/run; update `meta` timestamp line every run).
7. **Watch Memo - THE main deliverable. Write a real intelligence brief, not a summary.** Length follows the intel: when the sweep ran, expect **~1,200–2,200 words** in bullet blocks (rule 9). Analyse ONLY real captured data (quote/paraphrase actual posts, metrics, events, hires, products); never invent a post or a number; a player with 0 captured posts is reported as such; a `[repost of X]` post is X's words, not the player's. Structure:
   - **Bottom line (BLUF):** 2–4 bullets - the single most important conclusion of the run.
   - **The big read:** the one structural shift in the field this run - argue it with evidence.
   - **What Changed (websites and channels):** brief; honest if thin.
   - **What They're Saying (LinkedIn):** the core. Go **player-by-player, grouped into strategic clusters** (on-your-ground / credible-middle / corporate-trainers / vibe-coding-community / not-a-threat). For each player quote or paraphrase their ACTUAL posts + a one-line read of what it signals.
   - **Cross-field patterns:** 3–5 patterns, each with the players and numbers behind it.
   - **You vs. Them:** per-threat; ground in the `egert-builds` self-row + Field Brief.
   - **Concrete suggestions:** 2–4 specific, actionable moves.
   Save: `npx tsx worker/src/watch/save-watch-memo.ts < _memo.json` (`{runId, contentMd}`); it updates the run's memo when one exists.
8. **Deploy check:** frontend reads Neon at request time - no redeploy needed. Verify https://idea-radar-topaz.vercel.app/watch renders the new memo (quick check).
9. **Report to LCC:** `npx tsx worker/src/watch/lcc-report.ts --runId N --status success --urlsScraped N --urlsFailed N --changesDetected N --memo true`.
10. **Summary to user:** runId, pages ok/failed/thin, players auto-registered, **LinkedIn coverage X/Y (list the still-open gaps)**, **discovery candidates awaiting a yes**, substantive website changes by player, **the memo's bottom line + its 2–3 sharpest conclusions**, LCC status.

## Failure modes

- Scraper exit ≠ 0 → STOP, error verbatim, nothing fabricated.
- Single-page failures → logged in run row, `fail_count` increments; 3+ consecutive fails → flag for admin review in summary (Scrapyard: `run loop scrapyard-fix`).
- Many `thin` pages (needs_render=true) → note in summary; consider enabling the CF Browser Rendering fallback (token needed).
- Sweep exit 3 → see step 3.
- LCC POST fails → log, continue, mention in summary.
