// Reads what tools/page-data-check.mjs saved and decides, for every page of the home page, whether it shows data.
//   node tools/page-data-report.mjs <folder>        writes <folder>/REPORT.md, <folder>/verdicts.json and <folder>/index.html (a gallery: one screenshot per page, its verdict and why)
// Verdicts: OK (data on screen) | EMPTY (nothing to see, or "unavailable") | BUG (does not load, script error, data request fails) | SLOW (map still loading) | STALE (data is old) | CHECK (a person should look)
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { PAGES } from "../src/catalog.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "package.json"));
const sharp = require("sharp");
const dir = path.resolve(process.argv[2] || "");
if (!process.argv[2] || !fs.existsSync(path.join(dir, "_all.json"))) { console.log("usage: node tools/page-data-report.mjs <folder with _all.json>"); process.exit(1); }
const all = JSON.parse(fs.readFileSync(path.join(dir, "_all.json"), "utf8"));
const meta = Object.fromEntries(PAGES.map((p) => [p.slug, p]));
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const NOISE_ERR = /integrity|Failed to load resource|favicon/i;
const HELPER = /^\/(data\/static\/|data\/site\.json|api\/geo)/;
const NOTICE_BAD = /unavailable|no data|failed|error|could not|couldn.t|try again|not available|nothing to show|temporarily|no (active|current|recent)|none right now|not enough|^no|^nothing/i;
const NOTICE_OLD = /\b(old|stale|behind|delayed|hours?)\b/i;
const ZERO = /\b0 (plumes|incidents|events|quakes|earthquakes|storms|reports|fires|alerts|warnings|spots|stations|flights|vessels|ships|items|results|trains|vehicles|strikes|sites|cameras|airports|volcanoes|hotspots|outages|launches)\b/i;

function judge(r) {
  const why = []; let level = 0, kind = "OK";
  const bump = (l, k, text) => { why.push(text); if (l > level) { level = l; kind = k; } };
  if (r.error) bump(3, "BUG", "did not load: " + r.error.slice(0, 120));
  else if (r.status && r.status !== 200) bump(3, "BUG", "page answered " + r.status);
  for (const e of r.errors || []) if (/^pageerror/.test(e)) bump(3, "BUG", e.slice(0, 140));
  const failed = (r.answers || []).filter((a) => a.status >= 400 && !HELPER.test(a.url));
  for (const a of failed) bump(/lightning\/(latest|density)/.test(a.url) && (r.answers || []).some((b) => /\/data\/lightning\//.test(b.url) && b.status < 400) ? 1 : 3, /lightning\//.test(a.url) ? "CHECK" : "BUG", "data request " + a.status + " " + a.url);
  for (const b of (r.bad || []).filter((x) => /earthdar\.com\/(data|api)\//.test(x))) if (!failed.length) bump(3, "BUG", b);
  const empties = (r.answers || []).filter((a) => a.status < 400 && !HELPER.test(a.url) && (a.n === 0 || (a.bytes != null && a.bytes < 30)));
  for (const a of empties) bump(2, "CHECK", "answer holds 0 items: " + a.url);
  if (r.notice && NOTICE_BAD.test(r.notice)) bump(3, "EMPTY", "notice: " + r.notice);
  else if (r.notice && NOTICE_OLD.test(r.notice)) bump(2, "STALE", "notice: " + r.notice);
  const zero = [r.legend, r.bar, r.panel].map((t) => (t || "").match(ZERO)).find(Boolean);
  if (zero) bump(3, "EMPTY", 'reads "' + zero[0] + '"');
  if (r.hasMap && r.dataLayers) {
    const d = r.diff && r.diff.diffPct;
    const sureCounts = (r.sources || []).filter((s) => s.n != null);
    // (the two canvases every page has are the star field and the glow, not data)
    if (d != null && d < 0.05 && !r.customLayers && !r.markers) bump(3, "EMPTY", "the data layers draw nothing in the opening view (" + d + "% of the picture)");
    else if (d != null && d < 1.5 && !r.customLayers) bump(2, "CHECK", "very little data in the opening view (" + d + "% of the picture): look at the screenshot");
    if (sureCounts.length && sureCounts.every((s) => s.n === 0) && !(d > 0.5)) bump(3, "EMPTY", "every data source in view holds 0 features");
  }
  if (r.hasMap && r.loaded === false) bump(2, "SLOW", "the map was still loading after " + Math.round((r.ms || 0) / 1000) + " s");
  if (!r.hasMap && !r.error) {
    const len = (r.bodyText || "").length;
    if (len < 80 && !r.mainRows) bump(3, "EMPTY", "the page has hardly any content");
  }
  if (/\bloading\b/i.test((r.notice || "") + " " + (r.legend || "") + " " + (r.panel || "")) && !why.length) bump(2, "SLOW", "still says Loading");
  const other = (r.errors || []).filter((e) => !NOISE_ERR.test(e) && !/^pageerror/.test(e));
  if (other.length) bump(1, "CHECK", "console: " + other[0].slice(0, 120));
  const mapBad = (r.bad || []).filter((x) => !/earthdar\.com\/(data|api)\//.test(x));
  if (mapBad.length && level < 2) bump(1, "CHECK", mapBad.length + " tile or file request failed: " + mapBad.slice(0, 2).join(", "));
  return { kind, level, why };
}

// the pages the live site shows ads on (data/site.json is public): an ad next to an empty or broken page is what AdSense calls low value content
let adPages = new Set();
try { const s = await (await fetch("https://earthdar.com/data/site.json")).json(); adPages = new Set((s.ads && s.ads.on ? s.ads.pages : []) || []); } catch (e) { console.log("could not read the live ad list:", String(e).slice(0, 80)); }
const rows = [];
for (const r of all) {
  const p = meta[r.slug] || {}, v = judge(r);
  const thumbFile = path.join(root, "public/og/thumbs", r.slug + ".webp");
  rows.push({ slug: r.slug, ads: adPages.has(r.slug), cat: r.cat, title: p.title || r.title, tool: !!r.tool, hidden: !!p.hidden, kind: v.kind, level: v.level, why: v.why, diff: r.diff && r.diff.diffPct, thumb: fs.existsSync(thumbFile), jpg: fs.existsSync(path.join(dir, r.slug + ".jpg")) });
}
// thumbnails that are nearly one colour show nothing
for (const x of rows) {
  if (!x.thumb) continue;
  try { const s = await sharp(path.join(root, "public/og/thumbs", x.slug + ".webp")).stats(); x.thumbSd = Math.round(s.channels.slice(0, 3).reduce((a, c) => a + c.stdev, 0) / 3 * 10) / 10; } catch (e) { x.thumbSd = null; }
}
fs.writeFileSync(path.join(dir, "verdicts.json"), JSON.stringify(rows, null, 1));

const count = (k) => rows.filter((x) => x.kind === k).length;
const kinds = ["BUG", "EMPTY", "STALE", "SLOW", "CHECK", "OK"];
const sorted = [...rows].sort((a, b) => b.level - a.level || a.cat.localeCompare(b.cat) || a.slug.localeCompare(b.slug));
const md = ["# Page data check " + path.basename(dir), "", rows.length + " pages: " + kinds.map((k) => count(k) + " " + k).join(", ") + ". Pages on the home page with no thumbnail: " + rows.filter((x) => !x.thumb && !x.hidden).length + ".", ""];
for (const k of kinds.filter((k) => k !== "OK")) {
  const list = sorted.filter((x) => x.kind === k); if (!list.length) continue;
  md.push("## " + k + " (" + list.length + ")", "");
  for (const x of list) md.push("- **" + x.slug + "** (" + x.cat + (x.hidden ? ", hidden from the home page" : "") + "): " + x.why.join("; "));
  md.push("");
}
const adBad = rows.filter((x) => x.ads && (x.kind === "EMPTY" || x.kind === "BUG" || x.kind === "SLOW"));
md.push("## Ads are on (live list of " + adPages.size + " pages) while the page is empty, broken or slow (" + adBad.length + ")", "", adBad.map((x) => x.slug + " (" + x.kind + ")").join(", ") || "none", "");
md.push("## No thumbnail on the home page", "", rows.filter((x) => !x.thumb && !x.hidden).map((x) => x.slug).join(", ") || "none", "");
md.push("## Nearly blank thumbnails (colour spread under 14)", "", rows.filter((x) => x.thumb && x.thumbSd != null && x.thumbSd < 14).map((x) => x.slug + " (" + x.thumbSd + ")").join(", ") || "none", "");
fs.writeFileSync(path.join(dir, "REPORT.md"), md.join("\n"));

const colour = { OK: "#2fb457", EMPTY: "#c0392b", BUG: "#c0392b", STALE: "#d98a00", SLOW: "#d98a00", CHECK: "#d98a00" };
const cards = sorted.map((x) => '<a class="c ' + x.kind + '" href="https://earthdar.com/' + x.slug + '" target="_blank" rel="noopener" data-k="' + x.kind + '">' +
  (x.jpg ? '<img loading="lazy" src="' + x.slug + '.jpg" alt="' + esc(x.title) + '">' : '<div class="noimg">no screenshot</div>') +
  '<div class="t"><b style="background:' + colour[x.kind] + '">' + x.kind + "</b> " + esc(x.title) + '<small>' + esc(x.slug) + " · " + esc(x.cat) + (x.thumb ? "" : " · no tile picture") + "</small>" + (x.why.length ? "<em>" + esc(x.why.join(" · ")) + "</em>" : "") + "</div></a>").join("\n");
fs.writeFileSync(path.join(dir, "index.html"), `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Earthdar: does every page show data?</title>
<style>:root{--sky:#cfe9fb;--sky2:#eaf6ff;--ink:#000;--green:#2fb457}*{box-sizing:border-box}body{margin:0;background:var(--sky);color:var(--ink);font:15px/1.35 system-ui,sans-serif}
header{position:sticky;top:0;z-index:2;display:flex;flex-wrap:wrap;gap:8px 14px;align-items:center;padding:10px 16px;background:var(--sky2);border-bottom:1px solid var(--ink)}h1{margin:0;font-size:1.1rem;letter-spacing:.04em;text-transform:uppercase}
button{font:inherit;padding:6px 12px;border:1px solid var(--ink);background:var(--sky);color:var(--ink);cursor:pointer;border-radius:0}button[aria-pressed=true]{background:var(--green)}
main{display:grid;grid-template-columns:repeat(auto-fill,minmax(320px,1fr));gap:12px;padding:14px 16px}.c{display:block;border:1px solid var(--ink);background:var(--sky2);color:inherit;text-decoration:none}.c.hide{display:none}
.c img,.noimg{display:block;width:100%;aspect-ratio:14/9;object-fit:cover;background:#fff}.noimg{display:grid;place-items:center;color:#555}.t{padding:8px 10px}.t b{display:inline-block;margin-right:6px;padding:1px 6px;color:#fff;font-size:.75rem;letter-spacing:.05em}
.t small{display:block;color:#333;font-size:.78rem}.t em{display:block;margin-top:4px;font-style:normal;font-size:.82rem;color:#7a1f14}.c.OK .t em{display:none}</style></head><body>
<header><h1>Does every page show data?</h1><span id="n"></span><span style="flex:1"></span><span id="btns"></span></header><main id="g">
${cards}
</main><script>
const cs=[...document.querySelectorAll('.c')],kinds={};cs.forEach(c=>kinds[c.dataset.k]=(kinds[c.dataset.k]||0)+1);
const bad=cs.filter(c=>c.dataset.k!=='OK').length;document.getElementById('n').textContent=cs.length+' pages · '+(cs.length-bad)+' show data · '+bad+' to look at';
const btns=document.getElementById('btns');
[['All',()=>true],['To look at',c=>c.dataset.k!=='OK'],['OK',c=>c.dataset.k==='OK']].forEach(([t,f],i)=>{const b=document.createElement('button');b.textContent=t;b.setAttribute('aria-pressed',i===0);b.onclick=()=>{btns.querySelectorAll('button').forEach(x=>x.setAttribute('aria-pressed','false'));b.setAttribute('aria-pressed','true');cs.forEach(c=>c.classList.toggle('hide',!f(c)))};btns.append(b)});
</script></body></html>`);
console.log(rows.length + " pages: " + kinds.map((k) => count(k) + " " + k).join(", "));
console.log("report:", path.join(dir, "REPORT.md"), "\ngallery:", path.join(dir, "index.html"));
