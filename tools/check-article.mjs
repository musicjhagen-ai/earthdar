// node tools/check-article.mjs [--links] <slug> ...   checks content/articles/<slug>.json against research/ARTICLE-BRIEF.md; --links also opens every source
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../content/articles"), links = process.argv.includes("--links");
let slugs = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!slugs.length) slugs = fs.readdirSync(dir, { recursive: true }).map((f) => String(f).replace(/\\/g, "/")).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
const words = (s) => s.split(/\s+/).filter(Boolean).length;
const STYLE = [[/—/, "em dash"], [/<\w|\*\*|\[\d|\]\(|^## /m, "markup or citation"], [/\b(?:actual|actually|really|truly)\b/i, "actually/really"], [/\b(?:lakhs?|crores?|cusecs?)\b/i, "word an American reader may not know"], [/\b(?:grey|colou?r(?<=colour)|metres?|kilometres?|litres?|harbour|spectre|theatre)\b/, "British spelling"], [/\b\d{1,2} (?:January|February|March|April|May|June|July|August|September|October|November|December)\b/, "British date (write July 4, 1999)"], [/\d ?(?:mm|cm|m|km|°C|meters|kilometers|centimeters|millimeters|km\/h|hectares) \((?:about |roughly )?-?[\d.,]+ ?(?:in|inch(?:es)?|ft|feet|miles?|°F|mph|acres)\b/, "metric first (run node tools/units-first.mjs <slug>)"], [/\b(?:isn't|aren't|not) (?:just|only|merely|simply)\b/i, "not just X"],
  [/\b(?:it|this|that)(?:'s| is) not [^.,;]{2,50}[,;] (?:it|this)(?:'s| is)\b/i, "not X, it's Y"], [/\b(?:each|every) \w+ (?:has|gets|carries) its own\b/i, "each X has its own Y"], [/\b(?:why|what|how) [^.?]{1,40}\bmatters?\b/i, "why X matters"], [/in today's|delve|tapestry|testament to|game.chang/i, "stock phrase"]];
let bad = 0;
for (const slug of slugs) {
  const p = [], a = JSON.parse(fs.readFileSync(path.join(dir, slug + ".json"), "utf8")), n = words(a.about), place = !!a.facts, secs = a.sections || [], items = a.facts ? a.facts.items : [], text = [a.headline, a.about, ...secs.flatMap((x) => [x.title, x.text]), ...(a.facts ? [a.facts.title] : []), ...items.flat()].join("\n").replace(/[\u2018\u2019]/g, "'");
  if (!place && (n < 310 || n > 650)) p.push("words " + n + " (310 to 650)");
  if (place) {   // a page that came back: a short text about the map, the climate with its table, the weather history, 10 facts (research/PLACE-BRIEF.md)
    const s = words(secs.map((x) => x.text).join(" "));
    if (n < 90 || n > 420) p.push("about " + n + " words (90 to 420)");
    if (secs.length < 2) p.push("needs a climate section and a history section"); if (s < 200 || s > 620) p.push("sections " + s + " words (200 to 620)");
    if (!secs.some((x) => x.table)) p.push("no climate table");
    if (items.length !== 10) p.push(items.length + " facts, not 10");
    items.forEach((x, i) => { if (!Array.isArray(x) || x.length !== 2 || !x[0] || !x[1]) p.push("fact " + (i + 1) + " is not [lead, rest]"); else { if (words(x[0]) > 20) p.push("fact " + (i + 1) + ": lead over 20 words"); const w = words(x.join(" ")); if (w < 22 || w > 80) p.push("fact " + (i + 1) + ": " + w + " words (22 to 80)"); } });
    if (/wikipedia\.org/.test(JSON.stringify(a.sources))) p.push("Wikipedia as a source: use the page it cites");
  }
  if (!a.headline || words(a.headline) > 14) p.push("headline"); if (!a.sources || a.sources.length < 3) p.push("sources");
  for (const [re, w] of STYLE) { const m = re.exec(text); if (m) p.push(w + ": " + text.slice(Math.max(0, m.index - 40), m.index + 60).replace(/\n/g, " ")); }
  for (const x of text.split(/(?<=[.!?])\s+|\n+/)) if (words(x) > 46) p.push("long sentence: " + x.slice(0, 90));
  if (links) for (const s of a.sources) { try { const r = await fetch(s.url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) }); if ([404, 410].includes(r.status) || r.status >= 500) p.push("HTTP " + r.status + " " + s.url); } catch (e) { p.push("unreachable " + s.url); } }
  if (p.length) bad++;
  console.log(slug.padEnd(26), n + " words", a.sources.length + " sources" + (place ? ", " + items.length + " facts" : ""), p.length ? "PROBLEMS: " + p.join("; ") : "OK");
}
process.exit(bad ? 1 : 0);
