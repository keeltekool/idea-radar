/**
 * RSS / Atom → plain HTML, so YouTube channel feeds, podcast RSS and blog
 * feeds are watched by the same snapshot/diff pipeline as web pages.
 * One <h2>title</h2><p>date</p><p>description</p> block per item, newest
 * MAX_ITEMS only (older items scrolling off would otherwise read as removals).
 * ponytail: regex parsing, enough for well-formed feeds; swap for an XML
 * parser if a feed with nested same-name tags shows up.
 */
const MAX_ITEMS = 15;

export function isFeed(contentType: string, body: string): boolean {
  return /xml|rss|atom/i.test(contentType) || /^\s*(<\?xml|<rss|<feed)/i.test(body);
}

const tag = (block: string, names: string[]) => {
  for (const n of names) {
    const m = block.match(new RegExp(`<${n}(?:\\s[^>]*)?>([\\s\\S]*?)</${n}>`, "i"));
    if (m) return m[1];
  }
  return "";
};

const clean = (s: string) =>
  s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/<[^>]+>/g, " ")
    .replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();

export function feedToHtml(xml: string): string {
  const items = [...xml.matchAll(/<(item|entry)(?:\s[^>]*)?>([\s\S]*?)<\/\1>/gi)].slice(0, MAX_ITEMS);
  const feedTitle = clean(tag(xml.replace(/<(item|entry)[\s\S]*$/i, ""), ["title"]));
  const blocks = items.map(([, , b]) => {
    const title = clean(tag(b, ["title"]));
    const date = clean(tag(b, ["pubDate", "published", "updated", "dc:date"]));
    const desc = clean(tag(b, ["media:description", "description", "summary", "content:encoded", "itunes:summary", "content"])).slice(0, 600);
    return `<h2>${title}</h2><p>${date}</p><p>${desc}</p>`;
  });
  return `<html><body><h1>${feedTitle}</h1>${blocks.join("")}</body></html>`;
}
