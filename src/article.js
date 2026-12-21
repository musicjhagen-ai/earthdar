// The article of a page (content/articles/<slug>.json, written to research/ARTICLE-BRIEF.md): headline, standfirst, key numbers, text with numbered
// citations, questions, and the list of sources. Used by build-pages.mjs, src/sky-pages.js and src/sat-pages.js; a page without a file keeps its older text.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../content/articles");
const ALL = new Map();
if (!process.env.NO_ARTICLES && fs.existsSync(DIR)) for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith(".json")).sort()) ALL.set(f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")));
let on = true;
/** builds a page with its older text: the translated copies keep that (it is translated) until an article is listed in content/articles/translated.txt */
export function withoutArticles(f) { on = false; try { return f(); } finally { on = true; } }
export const articleOf = (slug) => (on && ALL.get(slug)) || null;
const TR = path.join(DIR, "translated.txt");
const DONE = new Set(fs.existsSync(TR) ? fs.readFileSync(TR, "utf8").split(/\s+/).filter(Boolean) : []);
export const waits = (slug) => ALL.has(slug) && !DONE.has(slug) && !process.env.I18N_EXTRACT;

export function articleHtml(slug, esc, creditHtml) {
  const a = articleOf(slug); if (!a) return "";
  const cite = (n) => { if (!a.sources[n - 1]) throw new Error("content/articles/" + slug + ".json: no source " + n); return '<sup><a href="#src-' + n + '">' + n + "</a></sup>"; };
  const rich = (t) => esc(t).replace(/\s*((?:\[\d+\])+)/g, (m, g) => [...g.matchAll(/\d+/g)].map((x) => cite(+x[0])).join(""));
  const block = (b) => { if (b.startsWith("## ")) return "<h3>" + esc(b.slice(3)) + "</h3>"; const h = rich(b); return (h.includes("<sup>") ? '<p class="txb">' : "<p>") + h + "</p>"; };
  const blocks = a.about.split(/\n\s*\n/).map((b) => b.trim()).filter(Boolean);
  // the numbers sit after the opening section, before the second heading
  let seen = 0; const at = blocks.findIndex((b) => b.startsWith("## ") && ++seen === 2);
  const nums = '<dl class="nums">' + a.numbers.map(([v, t, n]) => '<div><dt class="tx">' + esc(v) + '</dt><dd><span class="tx">' + esc(t) + "</span>" + cite(n) + "</dd></div>").join("") + "</dl>";
  const out = blocks.map(block); out.splice(at < 0 ? 1 : at, 0, nums);
  const src = a.sources.map((s, i) => '<li id="src-' + (i + 1) + '" translate="no">' + esc(s.publisher) + (s.year ? " (" + s.year + "). " : ". ") + '<a href="' + esc(s.url) + '" rel="noopener">' + esc(s.title) + "</a></li>").join("");
  return '<section class="about article" id="about"><h2 class="tx">' + esc(a.headline) + '</h2><p class="dek tx">' + esc(a.dek) + '</p><div class="about-in">' + out.join("") +
    '<h3>Questions</h3><dl class="faq">' + a.faq.map(([q, t]) => '<dt class="tx">' + esc(q) + '</dt><dd class="tx">' + esc(t.replace(/\s*\[\d+\]/g, "")) + "</dd>").join("") + "</dl>" +
    '<h3>Sources</h3><ol class="srcs">' + src + "</ol>" + (creditHtml || "") + "</div></section>";
}
