// tools/shared-text.mjs: how much of each published page's visible text (7-word runs, menus and footers left out) also appears on another published English page.
// 2026-12-16 (Joe: no repeated text across pages). Use after a build:  node tools/shared-text.mjs public
// How much of each page's visible text (7-word runs) also appears on another published English page.
// usage: node shared-text.mjs <publicDir>   (reads sitemap-pages.xml for the page list)
import fs from "node:fs";
import path from "node:path";
const pub = process.argv[2];
const sm = fs.readFileSync(path.join(pub, "sitemap-pages.xml"), "utf8");
const urls = [...sm.matchAll(/<loc>https:\/\/earthdar\.com([^<]*)<\/loc>/g)].map((m) => m[1] || "/");
const pageFile = (u) => (u === "/" ? "index.html" : u.slice(1) + (fs.existsSync(path.join(pub, u.slice(1) + ".html")) ? ".html" : "/index.html"));
const text = (html) => html
  .replace(/<script[\s\S]*?<\/script>/g, " ").replace(/<style[\s\S]*?<\/style>/g, " ").replace(/<template[\s\S]*?<\/template>/g, " ")
  .replace(/<nav[\s\S]*?<\/nav>/g, " ").replace(/<header[\s\S]*?<\/header>/g, " ").replace(/<footer[\s\S]*?<\/footer>/g, " ")
  .replace(/<[^>]+>/g, " ").replace(/&[a-z#0-9]+;/g, " ").toLowerCase().replace(/[^a-z0-9' ]+/g, " ").split(/\s+/).filter(Boolean);
const N = 7, pages = [];
for (const u of urls) {
  const f = path.join(pub, pageFile(u));
  if (!fs.existsSync(f)) { console.log("missing", u); continue; }
  const w = text(fs.readFileSync(f, "utf8")), sh = new Set();
  for (let i = 0; i + N <= w.length; i++) sh.add(w.slice(i, i + N).join(" "));
  pages.push({ u, words: w.length, sh });
}
const count = new Map();
for (const p of pages) for (const s of p.sh) count.set(s, (count.get(s) || 0) + 1);
const rows = pages.map((p) => { let shared = 0; for (const s of p.sh) if (count.get(s) > 1) shared++; return { u: p.u, words: p.words, pct: p.sh.size ? Math.round((100 * shared) / p.sh.size) : 0 }; });
rows.sort((a, b) => b.pct - a.pct);
for (const r of rows) console.log(String(r.pct).padStart(3) + "%  " + String(r.words).padStart(5) + " words  " + r.u);
