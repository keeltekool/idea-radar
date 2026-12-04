/**
 * Turn a run's raw change file into a reading list for step 4 (Analyze).
 * Usage: npx tsx worker/src/watch/triage.ts <runId>
 * Reads scripts/output/watch-changes-<runId>.json, diffs every "changed" page
 * line by line against its prior snapshot, folds lines that changed on 3+
 * pages of the same player into one site-wide block (nav, sidebars, cookie
 * banners, latest-post widgets), drops expansions and digit-free rewordings,
 * and lists "new" pages by their first lines.
 * Writes scripts/output/watch-triage-<runId>.md and prints counts.
 *
 * ponytail: filters after detection (runs flag chrome edits as "changed");
 * moving the site-wide rule into crawl-time hashing would re-hash every page.
 */
import { config } from "dotenv";
config({ path: ".env.local" });

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { neon } from "@neondatabase/serverless";

type Change = {
  sourceId: number; player: string; url: string; theme: string;
  status: "changed" | "new" | "failed"; prevHash?: string; contentMd?: string;
};
type Delta = { added: string[]; removed: string[] };
type Page = Delta & { url: string; theme: string };

// contentMd is stored normalizeText()-ed (one trimmed line per row), so a split is enough.
const lineSet = (s: string) => new Set(s.split("\n").filter((l) => l.length > 2));

function diffLines(prev: string, next: string): Delta {
  const a = lineSet(prev), b = lineSet(next);
  return { added: [...b].filter((l) => !a.has(l)), removed: [...a].filter((l) => !b.has(l)) };
}

const stem = (l: string) => l.replace(/(\s*(\+|…|\[…\]|\.\.\.|Read More »|Loe edasi →?))+$/u, "").trim();
const tokens = (l: string) => new Set(l.toLowerCase().split(/[^\p{L}\p{N}€%]+/u).filter(Boolean));

/**
 * Drop pairs that are not news: a line shown longer or shorter (FAQ answer
 * expanded, excerpt truncated) and a rewording that keeps 60%+ of its words
 * while every differing word is digit-free (so 1490 → 1890 always survives).
 */
export function meaningful(added: string[], removed: string[]): Delta {
  const prep = (l: string) => ({ line: l, stem: stem(l), tokens: tokens(l) });
  const a = added.map(prep), r = removed.map(prep);
  for (let i = r.length - 1; i >= 0; i--) {
    const x = r[i];
    const j = a.findIndex((y) => {
      if (Math.min(x.stem.length, y.stem.length) >= 20 && (y.stem.startsWith(x.stem) || x.stem.startsWith(y.stem))) return true;
      const diff = [...y.tokens].filter((t) => !x.tokens.has(t)).concat([...x.tokens].filter((t) => !y.tokens.has(t)));
      const shared = (x.tokens.size + y.tokens.size - diff.length) / 2;
      return shared / Math.max(x.tokens.size, y.tokens.size, 1) >= 0.6 && !diff.some((t) => /\d/.test(t));
    });
    if (j > -1) { a.splice(j, 1); r.splice(i, 1); }
  }
  return { added: a.map((p) => p.line), removed: r.map((p) => p.line) };
}

/** Lines that changed on 3+ pages of one player are site chrome, not news. */
export function siteWide(pages: Delta[]) {
  const count = (k: keyof Delta) => {
    const m = new Map<string, number>();
    for (const p of pages) for (const l of p[k]) m.set(l, (m.get(l) ?? 0) + 1);
    const out = new Set<string>();
    for (const [l, n] of m) if (n >= 3) out.add(l);
    return out;
  };
  return { added: count("added"), removed: count("removed") };
}

async function main() {
  const runId = Number(process.argv[2]);
  if (!Number.isFinite(runId)) {
    console.error("Usage: npx tsx worker/src/watch/triage.ts <runId>");
    process.exit(1);
  }
  const sql = neon(process.env.DATABASE_URL_EEWATCH!);
  const outDir = join(process.cwd(), "scripts", "output");
  const { changes } = JSON.parse(readFileSync(join(outDir, `watch-changes-${runId}.json`), "utf8")) as { changes: Change[] };

  const changed = changes.filter((c) => c.status === "changed");
  const prior = (await sql`
    SELECT s.source_id, s.content_hash, s.content_md
    FROM snapshots s
    JOIN unnest(${changed.map((c) => c.sourceId)}::int[], ${changed.map((c) => c.prevHash ?? "")}::text[]) AS k(id, hash)
      ON s.source_id = k.id AND s.content_hash = k.hash
  `) as Array<{ source_id: number; content_hash: string; content_md: string }>;
  const priorText = new Map(prior.map((p) => [`${p.source_id}:${p.content_hash}`, p.content_md]));

  const byPlayer = new Map<string, Page[]>();
  for (const c of changed) {
    const d = diffLines(priorText.get(`${c.sourceId}:${c.prevHash}`) ?? "", c.contentMd ?? "");
    byPlayer.set(c.player, [...(byPlayer.get(c.player) ?? []), { url: c.url, theme: c.theme, ...d }]);
  }

  const out: string[] = [`# Triage, run #${runId}`, ""];
  let toRead = 0;
  for (const [player, pages] of byPlayer) {
    const wide = siteWide(pages);
    // Same delta on several URLs (e.g. /et and root) = one page to read.
    const merged = new Map<string, Page>();
    for (const p of pages) {
      const d = meaningful(p.added.filter((l) => !wide.added.has(l)), p.removed.filter((l) => !wide.removed.has(l)));
      if (!d.added.length && !d.removed.length) continue;
      const key = JSON.stringify(d);
      const same = merged.get(key);
      if (same) same.url += ` + ${p.url}`;
      else merged.set(key, { ...p, ...d });
    }
    toRead += merged.size;
    out.push(`## ${player}: ${pages.length} changed, ${merged.size} to read`);
    if (wide.added.size || wide.removed.size) {
      out.push("", "Site-wide (ignore unless it is an offer):");
      for (const l of [...wide.added].slice(0, 8)) out.push(`- + ${l.slice(0, 200)}`);
      for (const l of [...wide.removed].slice(0, 5)) out.push(`- - ${l.slice(0, 160)}`);
    }
    for (const p of merged.values()) {
      out.push("", `### [${p.theme}] ${p.url} (+${p.added.length} -${p.removed.length})`);
      for (const l of p.added.slice(0, 12)) out.push(`- + ${l.slice(0, 280)}`);
      for (const l of p.removed.slice(0, 8)) out.push(`- - ${l.slice(0, 180)}`);
    }
    out.push("");
  }

  const fresh = changes.filter((c) => c.status === "new");
  out.push(`## New pages (${fresh.length})`, "");
  for (const c of fresh) {
    const head = (c.contentMd ?? "").split("\n").filter(Boolean).slice(0, 4).join(" | ");
    out.push(`- ${c.player} [${c.theme}] ${c.url}: ${head.slice(0, 300)}`);
  }
  const failed = changes.filter((c) => c.status === "failed");
  out.push("", `## Failed (${failed.length})`, "", ...failed.map((c) => `- ${c.player} ${c.url}`));

  const file = join(outDir, `watch-triage-${runId}.md`);
  writeFileSync(file, out.join("\n"));
  console.log(JSON.stringify({ file, changedPages: changed.length, toRead, newPages: fresh.length, failed: failed.length }));
}

if (process.argv[1]?.endsWith("triage.ts")) main().catch((e) => { console.error(e); process.exit(1); });
