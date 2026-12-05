# EE AI Builders Watch: field census + loop upgrade (2026-12-04)

Owner-approved in chat on 2026-12-04 ("I approve all", "Go!"), with one added rule: never rely on LinkedIn alone.

## Approved defaults
1. Five phases in the order below.
2. Inclusion rule: sells AI training, AI implementation or AI builds in Estonia or in Estonian, under a company or personal brand, active in 2026. Out: universities, general IT schools, government programmes, foreign software products, big integrators where AI is a minor line.
3. Clear passes get added directly; borderline cases go to the owner.
4. LinkedIn sweep grows to about 55 to 60 profiles, split into a core set every run and a long tail every other run.
5. One-time rewrite of 3 Field Brief sections from July (field-overview, archetypes, strategic-conclusion); the surgical-edit rule returns after.
6. Merge duplicate player pairs (gerlyn-tiigemae/gerlyntiigemae, agentify/dopamin) and drop ivar-berg.
7. LCC prompt updated: discovery step, split sweep, exit 3 line, non-LinkedIn channels.
8. Loop fixes ship to idea-radar via ship.mjs (patch tier).

**Not only LinkedIn:** every census candidate needs at least one non-LinkedIn public source. Each player's other public channels (YouTube, podcast, newsletter, blog) become watched pages in `sources` (feed.ts lets the scraper read RSS/Atom).

## Phase 1: field census
- [x] Three researcher agents in parallel: A offer searches + directories, B events/media/subsidy registers, C podcasts/YouTube/newsletters/communities + channels of the tracked 28.
- [x] Merge, dedupe against tracked players, check each candidate (own site or other non-LinkedIn source; LinkedIn URL only with the two-source rule).
- [x] Ledger: `EE-AI-Influencers-Watcher/discovery/2026-12-census.md`; short list to the owner for strikes.

## Phase 2: loop fixes (worker/src/watch)
- [x] Sweep reads the Posts tab only: verified, /recent-activity/all/ already IS the Posts tab; foreign text came from reposts, now tagged "[repost of <author>]".
- [x] Undated posts stop re-inserting: skip a post whose text already exists for that player.
- [x] Split sweep: automatic, no column; profiles with nothing dated in 90 days (or undated-only) swept on even run ids or with --all.
- [x] Triage helper in the run: site-wide boilerplate lines collapsed per player, residual per-page deltas written next to the run output.
- [x] Discovery as a standing loop step (2 to 3 best census sources each run, candidates listed for the owner's yes).
- [x] LCC prompt synced.

## Phase 3: onboarding
- [x] Approved candidates: player rows (slug, name, archetype, verified linkedin_url or NULL) + website and channel pages as sources.
- [x] Channel pages for the tracked players (from census C) added as sources.
- [x] Baseline scrape + baseline sweep; status=new absorbed as baseline (rule 3).

## Phase 4: hygiene
- [x] Merge duplicate pairs, drop ivar-berg, AI Treening watched one more run.
- [ ] Scrapyard's 48 needs-attention: owner runs `run loop scrapyard-fix` separately.

## Phase 5: content re-baseline
- [x] Rewrite field-overview, archetypes, strategic-conclusion for the full field.
- [x] Run loop #8 on the full field; memo #8 = December 2026 field re-baseline.

## Done outside the original list
- Crawler keyed www./bare as two pages: canonicalUrl() key, 20 duplicate sources switched off (regression check: duplicate-groups query must stay 0 after run #8).
- Feeds (YouTube, podcast RSS, blog RSS) watched as pages (feed.ts).
- save-watch-memo.ts updates a run's memo in place.
- LinkedIn: 19 new players, 14 with a verified profile (own site or TopAI link + page opened); coverage 39/44.
- Run #8 (2026-12-05): 851 pages, 97 posts, 0 substantive changes; memo #8 = field re-baseline; Field Brief sections rewritten; HTML comments no longer leak into page text; http/https folded in the page key; dashboard memo preview starts at the bottom line.
- Open: borderline census candidates await the owner; scrapyard-fix run for the needs-attention list; LinkedIn gaps koolitusai, intraweb, kratt, hiiu-ai-studio, eluope (+ AI Akadeemia and Kodulabor profiles show no posts).
