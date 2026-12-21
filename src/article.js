// The About text of a page (content/articles/<slug>.json, written to research/ARTICLE-BRIEF.md): headline, plain paragraphs and the list of sources.
// Used by build-pages.mjs, src/sky-pages.js and src/sat-pages.js; a page without a file keeps its older text.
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
  // plain text for a beginner (Joe, 2026-12-21): paragraphs, then a short list of where the facts come from; no citation marks, no figures panel
  const paras = a.about.split(/\n\s*\n/).map((b) => "<p>" + esc(b.trim()) + "</p>").join("");
  const src = a.sources.map((s) => '<li translate="no"><a href="' + esc(s.url) + '" rel="noopener">' + esc(s.title) + "</a>, " + esc(s.publisher) + (s.year ? ", " + s.year : "") + "</li>").join("");
  return '<section class="about article" id="about"><h2 class="tx">' + esc(a.headline) + '</h2><div class="about-in">' + paras + '<h3>Where this comes from</h3><ul class="srcs">' + src + "</ul>" + (creditHtml || "") + "</div></section>";
}
