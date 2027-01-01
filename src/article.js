// The About text of a page (content/articles/<slug>.json, written to research/ARTICLE-BRIEF.md): headline, plain paragraphs and the list of sources.
// Used by build-pages.mjs, src/sky-pages.js and src/sat-pages.js; a page without a file keeps its older text.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../content/articles");
const ALL = new Map();
// a page of a family sits in a folder: content/articles/sky-tonight/mumbai.json is /sky-tonight/mumbai
if (!process.env.NO_ARTICLES && fs.existsSync(DIR)) for (const f of fs.readdirSync(DIR, { recursive: true }).map((x) => String(x).replace(/\\/g, "/")).filter((x) => x.endsWith(".json")).sort()) ALL.set(f.slice(0, -5), JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8")));
const NF = path.join(DIR, "../climate/normals.json");
const NORMALS = fs.existsSync(NF) ? JSON.parse(fs.readFileSync(NF, "utf8")) : {};   // pipeline/climate/build-normals.mjs
let on = true;
/** builds a page with its older text: the translated copies keep that (it is translated) until an article is listed in content/articles/translated.txt */
export function withoutArticles(f) { on = false; try { return f(); } finally { on = true; } }
export const articleOf = (slug) => (on && ALL.get(slug)) || null;
const TR = path.join(DIR, "translated.txt");
const DONE = new Set(fs.existsSync(TR) ? fs.readFileSync(TR, "utf8").split(/\s+/).filter(Boolean) : []);
export const waits = (slug) => ALL.has(slug) && !DONE.has(slug) && !process.env.I18N_EXTRACT;

/* ---------- the climate table ----------
   table: { city: "mumbai", cols: ["max", "min", "rain", "cloud"] } reads content/climate/normals.json; { head: [...], rows: [[...], ...], note: "..." } is written out in the file. */
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const two = (a, b) => "<span>" + a + "</span> <span>" + b + "</span>";   // each unit stays on one line; a phone puts the second one below the first
const temp = (c) => two(Math.round(c * 9 / 5 + 32) + "&deg;F", "(" + c.toFixed(1) + "&deg;C)");
const rain = (mm) => two((mm / 25.4).toFixed(1) + " in", "(" + Math.round(mm).toLocaleString("en-US") + " mm)");
const avg = (v) => v.reduce((a, b) => a + b, 0) / 12;
const COLS = {
  max: ["Average high", temp, avg], min: ["Average low", temp, avg], rain: ["Rain", rain, (v) => v.reduce((a, b) => a + b, 0)],
  cloud: ["Cloud cover", (x) => Math.round(x) + "%", avg], sun: ["Sunshine", (x) => Math.round(x) + " h", (v) => v.reduce((a, b) => a + b, 0)],
};
const stationName = (s) => s.replace(/_/g, " ").toLowerCase().replace(/\b[a-z]/g, (x) => x.toUpperCase());
export function tableHtml(t, esc) {
  let head, rows, note = t.note || "";
  if (t.city) {
    const n = NORMALS[t.city], cols = (t.cols || ["max", "min", "rain"]).filter((k) => n && n[k]);
    if (!cols.length) throw new Error("no climate numbers for " + t.city);
    head = ["Month"].concat(cols.map((k) => COLS[k][0]));
    rows = MONTH.map((m, i) => [m.length > 3 ? m.slice(0, 3) + "<i>" + m.slice(3) + "</i>" : m].concat(cols.map((k) => COLS[k][1](n[k][i])))).concat([["Year"].concat(cols.map((k) => COLS[k][1](COLS[k][2](n[k]))))]);
    if (!note) note = [n.max && cols.some((k) => k !== "cloud") ? "Averages for 1991 to 2020 at the " + (t.station || stationName(n.station)) + " weather station" + (n.km > 3 ? ", about " + Math.round(n.km * 0.6214) + " miles (" + n.km + " km) from the city center" : "") + "." : "",
      cols.includes("cloud") ? "Cloud cover is the share of the sky hidden by cloud, measured by satellites from 2001 to 2025." : ""].filter(Boolean).join(" ");
  } else { head = t.head; rows = t.rows.map((r) => r.map((x) => { const m = /^(.+?) (\([^)]*\))$/.exec(x); return m ? two(esc(m[1]), esc(m[2])) : esc(x); })); }
  // a column of numbers stands on the right, a column of words on the left
  const num = head.map((h, i) => i > 0 && rows.filter((r) => /^(<span>)?[-−+~]?[\d.]/.test(r[i])).length > rows.length / 2);
  return '<div class="clim-box"><table class="fc clim"><thead><tr>' + head.map((x, i) => (i && !num[i] ? '<th scope="col" class="tx">' : '<th scope="col">') + esc(x) + "</th>").join("") + "</tr></thead><tbody>" +
    rows.map((r) => (/^(Year|Total|World)\b/.test(r[0]) ? '<tr class="sum">' : "<tr>") + r.map((x, i) => (i ? (num[i] ? "<td>" : '<td class="tx">') + x + "</td>" : '<th scope="row">' + x + "</th>")).join("") + "</tr>").join("") + "</tbody></table></div>" + (note ? '<p class="note">' + esc(note) + "</p>" : "");
}

/** headline, text, then (pages that came back from 2027-01-04 on) sections: [{ title, text, table }], facts: { title, items: [[first sentence, the rest], ...] }, and the sources */
export function articleHtml(slug, esc, creditHtml) {
  const a = articleOf(slug); if (!a) return "";
  // plain text for a beginner (Joe, 2026-12-21): paragraphs, then a short list of where the facts come from; no citation marks, no figures panel
  const paras = (t) => t.split(/\n\s*\n/).map((b) => "<p>" + esc(b.trim()) + "</p>").join("");
  const glue = (t) => t.replace(/ (\S+)$/, "&nbsp;$1");   // the last two words stay together, so no fact ends in a line of one word
  const sections = (a.sections || []).map((x) => "<h3>" + esc(x.title) + "</h3>" + paras(x.text) + (x.table ? tableHtml(x.table, esc) : "")).join("");
  const facts = a.facts ? "<h3>" + glue(esc(a.facts.title)) + '</h3><ol class="facts">' + a.facts.items.map(([lead, rest]) => "<li><strong>" + esc(lead) + "</strong> " + glue(esc(rest)) + "</li>").join("") + "</ol>" : "";
  const src = a.sources.map((s) => '<li translate="no"><a href="' + esc(s.url) + '" rel="noopener">' + esc(s.title) + "</a>, " + esc(s.publisher) + (s.year ? ", " + s.year : "") + "</li>").join("");
  return '<section class="about article" id="about"><h2 class="tx">' + esc(a.headline) + '</h2><div class="about-in">' + paras(a.about) + sections + facts + '<h3>Where this comes from</h3><ul class="srcs">' + src + "</ul>" + (creditHtml || "") + "</div></section>";
}
