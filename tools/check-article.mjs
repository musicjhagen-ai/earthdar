// node tools/check-article.mjs [--links] <slug> ...   checks content/articles/<slug>.json against research/ARTICLE-BRIEF.md; --links also opens every source
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../content/articles"), links = process.argv.includes("--links");
let slugs = process.argv.slice(2).filter((a) => !a.startsWith("--"));
if (!slugs.length) slugs = fs.readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => f.slice(0, -5));
const words = (s) => s.split(/\s+/).filter(Boolean).length;
const STYLE = [[/—/, "em dash"], [/<\w|\*\*|\[\d|\]\(|^## /m, "markup or citation"], [/\b(?:actual|actually|really|truly)\b/i, "actually/really"], [/\b(?:isn't|aren't|not) (?:just|only|merely|simply)\b/i, "not just X"],
  [/\b(?:it|this|that)(?:'s| is) not [^.,;]{2,50}[,;] (?:it|this)(?:'s| is)\b/i, "not X, it's Y"], [/\b(?:each|every) \w+ (?:has|gets|carries) its own\b/i, "each X has its own Y"], [/\b(?:why|what|how) [^.?]{1,40}\bmatters?\b/i, "why X matters"], [/in today's|delve|tapestry|testament to|game.chang/i, "stock phrase"]];
let bad = 0;
for (const slug of slugs) {
  const p = [], a = JSON.parse(fs.readFileSync(path.join(dir, slug + ".json"), "utf8")), n = words(a.about), text = (a.headline + "\n" + a.about).replace(/[\u2018\u2019]/g, "'");
  if (n < 310 || n > 650) p.push("words " + n + " (310 to 650)");
  if (!a.headline || words(a.headline) > 14) p.push("headline"); if (!a.sources || a.sources.length < 3) p.push("sources");
  for (const [re, w] of STYLE) { const m = re.exec(text); if (m) p.push(w + ": " + text.slice(Math.max(0, m.index - 40), m.index + 60).replace(/\n/g, " ")); }
  for (const x of text.split(/(?<=[.!?])\s+|\n+/)) if (words(x) > 46) p.push("long sentence: " + x.slice(0, 90));
  if (links) for (const s of a.sources) { try { const r = await fetch(s.url, { headers: { "user-agent": "Mozilla/5.0" }, signal: AbortSignal.timeout(20000) }); if ([404, 410].includes(r.status) || r.status >= 500) p.push("HTTP " + r.status + " " + s.url); } catch (e) { p.push("unreachable " + s.url); } }
  if (p.length) bad++;
  console.log(slug.padEnd(26), n + " words", a.sources.length + " sources", p.length ? "PROBLEMS: " + p.join("; ") : "OK");
}
process.exit(bad ? 1 : 0);
