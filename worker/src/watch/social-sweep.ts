/**
 * EE AI Builders Watch — LinkedIn Social Sweep (attended step of every loop run).
 * Run: npx tsx worker/src/watch/social-sweep.ts --runId <N>
 *
 * Not-getting-caught rules (mandatory, do not relax):
 * - Real headed browser with the user's REAL session (.pw-profile persistent
 *   context). First run: a window opens, the user logs in once; the profile
 *   keeps the session for every later run.
 * - READ-ONLY forever: no likes, follows, connects, or messages.
 * - Randomized player order, human dwell (20–60s) with gentle scrolling.
 * - Hard abort on any challenge/checkpoint/captcha screen — the whole sweep
 *   stops immediately; the run continues on website data only.
 * - Cursor-gated: only posts newer than watch_players.last_seen_post_at are
 *   inserted (first sweep: newest MAX_POSTS_FIRST per player as baseline);
 *   text the player already has is skipped (undated posts never move the cursor).
 * - Reposts are stored as "[repost of <author>] <text>".
 * - Long tail (quiet TAIL_QUIET_DAYS, or undated-only) is swept on even run
 *   ids or with --all, so a sweep stays human-sized as the field grows.
 *
 * ponytail: post extraction reads POST_CARD cards (LinkedIn's Dec 2026 markup:
 * [role=listitem] with a data-testid text box; class names are hashed now) and
 * parses relative timestamps — brittle to LinkedIn DOM changes. A player with
 * zero cards is reported as "unparsed", never guessed; if EVERY player is
 * unparsed the sweep exits 3 (markup changed again — fix POST_CARD).
 */
import { config } from "dotenv";
config({ path: ".env.local" });

import { createRequire } from "node:module";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";
import type { Locator } from "playwright";

const require = createRequire(
  "C:/Users/Kasutaja/AppData/Roaming/npm/node_modules/playwright/package.json",
);
// eslint-disable-next-line @typescript-eslint/no-require-imports
const { chromium } = require("playwright");

const sql = neon(process.env.DATABASE_URL_EEWATCH!);

const MAX_POSTS_FIRST = 5;
const MAX_POSTS_PER_RUN = 10;
const DWELL_MIN_MS = 20000;
const DWELL_MAX_MS = 60000;
const LOGIN_WAIT_MS = 5 * 60 * 1000;
const POST_CARD = '[role="listitem"]:has([data-testid="expandable-text-box"])';
const POST_BODY = '[data-testid="expandable-text-box"]';
const POST_MORE = '[data-testid="expandable-text-button"]';
const TAIL_QUIET_DAYS = 90;

const runIdArg = process.argv.indexOf("--runId");
const runId = runIdArg > -1 ? Number(process.argv[runIdArg + 1]) : NaN;
if (!Number.isFinite(runId)) {
  console.error("Usage: npx tsx worker/src/watch/social-sweep.ts --runId <N>");
  process.exit(1);
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const jitter = (min: number, max: number) =>
  min + Math.floor(Math.random() * (max - min));

/** Identity of a stored post: first 300 chars of the body, repost tag removed. */
const postKey = (text: string) => text.replace(/^\[repost of [^\]]*\] /, "").slice(0, 300);

function isChallenge(url: string): boolean {
  return /checkpoint|challenge|captcha|authwall|uas\/login-submit/i.test(url);
}

/** "3h" | "2d" | "1w" | "3mo" | "1y" (+ Estonian variants) → Date */
function parseRelativeDate(label: string): Date | null {
  const m = label.trim().match(/^(\d+)\s*(h|d|w|mo|y|t|p|n|k|a)/i);
  if (!m) return null;
  const n = Number(m[1]);
  const unit = m[2].toLowerCase();
  const ms: Record<string, number> = {
    h: 3600e3, t: 3600e3,          // hours (t = tundi)
    d: 86400e3, p: 86400e3,        // days (p = päeva)
    w: 604800e3, n: 604800e3,      // weeks (n = nädalat)
    mo: 2592000e3, k: 2592000e3,   // months (k = kuud)
    y: 31536000e3, a: 31536000e3,  // years (a = aastat)
  };
  if (!(unit in ms)) return null;
  return new Date(Date.now() - n * ms[unit]);
}

async function main() {
  const candidates = (await sql`
    SELECT p.slug, p.name, p.linkedin_url, p.last_seen_post_at, w.n_posts, w.newest
    FROM watch_players p
    LEFT JOIN (
      SELECT player_slug, count(*)::int AS n_posts, max(posted_at) AS newest
      FROM watch_posts GROUP BY player_slug
    ) w ON w.player_slug = p.slug
    WHERE p.active AND p.linkedin_url IS NOT NULL AND p.archetype <> 'self'
  `) as Array<{ slug: string; name: string; linkedin_url: string; last_seen_post_at: string | null; n_posts: number | null; newest: string | null }>;

  // Long tail = swept before but nothing dated in TAIL_QUIET_DAYS (quiet or
  // undated-only profiles). Swept on even run ids or with --all; new players
  // (no posts yet) are always core so they get their baseline.
  // ponytail: run-id parity, not a per-player last_swept_at; fine at ~2 runs/month.
  const tailCutoff = Date.now() - TAIL_QUIET_DAYS * 86400e3;
  const sweepTail = process.argv.includes("--all") || runId % 2 === 0;
  const players: typeof candidates = [];
  const skippedTail: string[] = [];
  for (const p of candidates) {
    const tail = !!p.n_posts && (!p.newest || new Date(p.newest).getTime() < tailCutoff);
    if (tail && !sweepTail) skippedTail.push(p.slug);
    else players.push(p);
  }

  if (players.length === 0) {
    console.log(JSON.stringify({ postsCaptured: 0, note: "no players with linkedin_url" }));
    return;
  }

  // Randomized order every run
  players.sort(() => Math.random() - 0.5);

  const ctx = await chromium.launchPersistentContext(
    join(process.cwd(), ".pw-profile"),
    { headless: false, viewport: { width: 1366, height: 850 } },
  );
  const page = ctx.pages()[0] ?? (await ctx.newPage());

  let captured = 0;
  const perPlayer: Record<string, number | string> = {};
  let aborted: string | null = null;

  try {
    // Session check — first run requires a one-time manual login.
    await page.goto("https://www.linkedin.com/feed/", { waitUntil: "domcontentloaded" });
    if (/login|authwall|signup/i.test(page.url())) {
      console.log("LOGIN REQUIRED — log into LinkedIn in the opened window (waiting up to 5 min)...");
      const deadline = Date.now() + LOGIN_WAIT_MS;
      while (Date.now() < deadline && /login|authwall|signup|checkpoint/i.test(page.url())) {
        await sleep(3000);
      }
      if (/login|authwall|signup/i.test(page.url())) {
        throw new Error("login-timeout: user did not complete LinkedIn login in 5 min");
      }
      console.log("Login detected — session saved to .pw-profile.");
    }

    for (const player of players) {
      if (aborted) break;
      const activityUrl =
        player.linkedin_url.replace(/\/$/, "") + "/recent-activity/all/";
      await page.goto(activityUrl, { waitUntil: "domcontentloaded" });
      await sleep(jitter(3000, 6000));

      if (isChallenge(page.url())) {
        aborted = `challenge screen at ${player.slug} — sweep aborted`;
        break;
      }

      // Human-paced dwell with gentle scrolling
      const dwellEnd = Date.now() + jitter(DWELL_MIN_MS, DWELL_MAX_MS);
      while (Date.now() < dwellEnd) {
        await page.mouse.wheel(0, jitter(250, 700));
        await sleep(jitter(1200, 3200));
        if (isChallenge(page.url())) break;
      }
      if (isChallenge(page.url())) {
        aborted = `challenge screen at ${player.slug} — sweep aborted`;
        break;
      }

      const cursor = player.last_seen_post_at
        ? new Date(player.last_seen_post_at)
        : null;
      const cap = cursor ? MAX_POSTS_PER_RUN : MAX_POSTS_FIRST;

      // Expand "…more" on the cards we read so the body isn't a 2-line preview
      // (inline expand, read-only).
      const cards: Locator[] = (await page.locator(POST_CARD).all()).slice(0, cap * 2);
      for (const card of cards) {
        const more = card.locator(POST_MORE).first();
        if (await more.isVisible().catch(() => false)) {
          await more.click({ timeout: 2000 }).catch(() => {});
          await sleep(jitter(300, 900));
        }
      }
      const rawPosts = await Promise.all(
        cards.map(async (card) => ({
          all: await card.innerText().catch(() => ""),
          body: await card.locator(POST_BODY).first().innerText().catch(() => ""),
        })),
      );

      if (rawPosts.length === 0) {
        perPlayer[player.slug] = "unparsed (0 post containers)";
        continue;
      }

      let inserted = 0;
      let newestSeen: Date | null = cursor;
      // Undated posts never move the cursor: skip bodies this player already has
      // (keyed without the repost tag so older untagged reposts still match).
      const seen = new Set(
        ((await sql`SELECT text FROM watch_posts WHERE player_slug = ${player.slug}`) as Array<{ text: string }>)
          .map((r) => postKey(r.text)),
      );

      for (const raw of rawPosts) {
        if (inserted >= cap) break;
        const lines = raw.all.split("\n").map((l) => l.trim()).filter(Boolean);
        // Relative timestamp is typically within the first lines ("3d •", "1w •")
        const dateLine = lines.find((l) => /^\d+\s*(h|d|w|mo|y|t|p|n|k|a)\b/i.test(l));
        const postedAt = dateLine ? parseRelativeDate(dateLine) : null;
        if (cursor && postedAt && postedAt <= cursor) continue;

        // Body: the post's own text box; fallback = long lines minus boilerplate.
        const body = (
          raw.body.trim() ||
          lines
            .filter((l) => l.length > 40 && !/followers|reposted|comment|like|jälgijat/i.test(l))
            .slice(0, 4)
            .join(" ")
        )
          .replace(/\s+/g, " ")
          .slice(0, 2000);
        if (!body) continue;
        // A repost card reads "<player> reposted this" then the original author.
        const rp = lines.slice(0, 4).findIndex((l) => /reposted this$/i.test(l));
        const text = rp > -1 ? `[repost of ${lines[rp + 1] ?? "?"}] ${body}` : body;
        if (seen.has(postKey(text))) continue;
        seen.add(postKey(text));

        await sql`
          INSERT INTO watch_posts (player_slug, run_id, posted_at, text, source)
          VALUES (${player.slug}, ${runId}, ${postedAt}, ${text}, 'linkedin')
        `;
        inserted++;
        captured++;
        if (postedAt && (!newestSeen || postedAt > newestSeen)) newestSeen = postedAt;
      }

      if (newestSeen) {
        await sql`
          UPDATE watch_players SET last_seen_post_at = ${newestSeen.toISOString()}
          WHERE slug = ${player.slug}
        `;
      }
      perPlayer[player.slug] = inserted;
    }
  } finally {
    await ctx.close();
  }

  await sql`
    UPDATE scrape_runs SET posts_captured = ${captured}, social_sweep_ran = ${!aborted}
    WHERE id = ${runId}
  `;

  console.log(JSON.stringify({ runId, postsCaptured: captured, perPlayer, skippedTail, aborted }));
  if (aborted) process.exit(2);
  const parsed = Object.values(perPlayer).filter((v) => typeof v === "number").length;
  if (players.length >= 3 && parsed === 0) {
    console.error(`every player unparsed: LinkedIn markup changed, update POST_CARD`);
    process.exit(3);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
