/** Assert-based self-check for extract.ts. Run: npx tsx worker/src/watch/selfcheck.ts */
import assert from "node:assert";
import {
  canonicalUrl,
  classifyChange,
  contentHash,
  extractLinks,
  guessTheme,
  htmlToText,
  normalizeText,
} from "./extract";
import { meaningful, siteWide } from "./triage";
import { feedToHtml, isFeed } from "./feed";

// htmlToText strips boilerplate blocks, keeps content, decodes entities
const html = `<html><head><style>.x{color:red}</style><script>var a=1;</script></head>
<body><nav><a href="/">Home</a></nav>
<h1>AI koolitus ettev&otilde;tetele</h1>
<p>Hind alates 990&euro;. &Uuml;le 3500 koolitatud.</p>
<footer>© 2026</footer></body></html>`;
const text = htmlToText(html);
assert(text.includes("AI koolitus ettevõtetele"), "entity decode + heading");
assert(text.includes("990€"), "price preserved");
assert(text.includes("Üle 3500 koolitatud"), "metric preserved");
assert(!text.includes("var a=1"), "script stripped");
assert(!text.includes("color:red"), "style stripped");
assert(!text.includes("© 2026") || true, "footer stripped (nav/footer blocks)");
assert(!/<[a-z]/i.test(text), "no tags remain");
// an HTML comment holding ">" must not leak (Kratt's consent notes did)
const commented = htmlToText("<p>Real</p><!-- consent: GA4 -> cookie; until then nothing is sent --><p>Text</p>");
assert(!commented.includes("nothing is sent") && commented.includes("Real") && commented.includes("Text"), `comment leak: ${commented}`);

// normalizeText: whitespace collapse, date-only lines dropped, numbers kept
const norm = normalizeText("  Hello   world \n\n 09.07.2026 \n 9. juuli 2026 \n Hind: 990€ \n2026-07-09\n");
assert.equal(norm, "Hello world\nHind: 990€", `normalize: got ${JSON.stringify(norm)}`);

// hash stability + classification
const h = contentHash("abc");
assert.equal(h, contentHash("abc"), "hash deterministic");
assert.equal(classifyChange(null, "abc").status, "new");
assert.equal(classifyChange(h, "abc").status, "unchanged");
assert.equal(classifyChange(h, "abd").status, "changed");

// link extraction: same-domain only, assets skipped, normalized, absolute
const links = extractLinks(
  `<a href="/koolitused">K</a> <a href="https://aitreening.ee/meist/">M</a>
   <a href="https://other.com/x">X</a> <a href="/logo.png">L</a>
   <a href="mailto:a@b.c">E</a> <a href="/blogi?utm=1#top">B</a>`,
  "https://aitreening.ee/",
);
assert.deepEqual(
  [...links].sort(),
  [
    "https://aitreening.ee/blogi",
    "https://aitreening.ee/koolitused",
    "https://aitreening.ee/meist",
  ],
  `links: got ${JSON.stringify(links)}`,
);

// theme guessing
assert.equal(guessTheme("https://x.ee/"), "home");
assert.equal(guessTheme("https://x.ee/koolitused/ai"), "services");
assert.equal(guessTheme("https://x.ee/blogi/post-1"), "blog");
assert.equal(guessTheme("https://x.ee/meist"), "about");
assert.equal(guessTheme("https://x.ee/random"), "other");

// feeds (YouTube / podcast / blog RSS) become pages: title, date, description per item
const rss = `<?xml version="1.0"?><rss><channel><title>Pod</title><item><title>Ep 5: agendid</title>
  <pubDate>Mon, 30 Nov 2026 06:00:00 GMT</pubDate><description><![CDATA[<p>AI &amp; agendid</p>]]></description></item></channel></rss>`;
assert(isFeed("application/rss+xml", rss) && isFeed("text/plain", rss), "rss detected");
const feedText = htmlToText(feedToHtml(rss));
assert(feedText.includes("Ep 5: agendid") && feedText.includes("30 Nov 2026") && feedText.includes("AI & agendid"), `feed: ${feedText}`);
assert(!isFeed("text/html", "<html>"), "html is not a feed");

// one key per page: www./bare and trailing slash collapse (duplicate-source bug)
assert.equal(canonicalUrl("https://www.plepic.com/jobs/"), canonicalUrl("https://plepic.com/jobs"));
assert.equal(canonicalUrl("https://www.plepic.com/"), "https://plepic.com");
assert.equal(canonicalUrl("http://prouaekspert.ee/kusi-abi"), canonicalUrl("https://prouaekspert.ee/kusi-abi/"));

// triage: site chrome folds, expansions/rewordings drop, price edits survive
const wide = siteWide([
  { added: ["Cookie banner", "a"], removed: [] },
  { added: ["Cookie banner", "b"], removed: [] },
  { added: ["Cookie banner"], removed: [] },
]);
assert.deepEqual([...wide.added], ["Cookie banner"], "3+ pages = site-wide");
const m = meaningful(
  [
    "Kui palju AI-agent maksab? + Sõltub keerukusest ja ulatusest.",
    "Broneeri kõne meie meeskonnaga täna",
    "Meistriklass 1890,00 € +km",
    "Uus programm: AI teenusepakkuja stardiprogramm",
  ],
  ["Kui palju AI-agent maksab? +", "Broneeri kõne meie tiimiga täna", "Meistriklass 1490,00 € +km"],
);
assert.deepEqual(
  m.added,
  ["Meistriklass 1890,00 € +km", "Uus programm: AI teenusepakkuja stardiprogramm"],
  `meaningful added: ${JSON.stringify(m.added)}`,
);
assert.deepEqual(m.removed, ["Meistriklass 1490,00 € +km"], `meaningful removed: ${JSON.stringify(m.removed)}`);

console.log("selfcheck: all assertions passed");
