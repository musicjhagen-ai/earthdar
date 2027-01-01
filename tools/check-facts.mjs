// node tools/check-facts.mjs <slug> ...    opens every page named in research/facts/<slug>.json and looks for the words and numbers that carry each claim
//   node tools/check-facts.mjs --dupes     no fact on two pages: compares the facts of every article
// research/facts/<slug>.json (not published): { "claims": [{ "for": "fact 1", "url": "https://...", "find": ["158.1", "midnight"] }, ...] }
//   "for": "fact 1" to "fact 10" (all ten must be there), "climate" or "history 1", "history 2" ...; "find": 2 to 5 short words or numbers that stand on that page
// Pages are kept in pipeline/out/facts/ (not in git), so a second run is quick; --fresh opens them again. PDFs are read with pdftotext.
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), ART = path.join(root, "content/articles"), EV = path.join(root, "research/facts"), CACHE = path.join(root, "pipeline/out/facts");
const fresh = process.argv.includes("--fresh"), dupes = process.argv.includes("--dupes"), slugs = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const readJson = (f) => JSON.parse(fs.readFileSync(f, "utf8"));
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", deg: "°", ndash: "-", mdash: "-", rsquo: "'", lsquo: "'", ldquo: '"', rdquo: '"', minus: "-" };
const plain = (s) => s.replace(/<(script|style|noscript)[\s\S]*?<\/\1>/gi, " ").replace(/<[^>]+>/g, " ").replace(/&#x([0-9a-f]+);/gi, (m, x) => String.fromCodePoint(parseInt(x, 16))).replace(/&#(\d+);/g, (m, x) => String.fromCodePoint(+x)).replace(/&(\w+);/g, (m, k) => ENT[k] || m);
const norm = (s) => s.normalize("NFKC").replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/[\u2010-\u2015\u2212]/g, "-").replace(/\s+/g, " ").toLowerCase();
async function textOf(url) {
  const f = path.join(CACHE, crypto.createHash("sha1").update(url).digest("hex").slice(0, 16) + ".txt");
  if (!fresh && fs.existsSync(f)) return fs.readFileSync(f, "utf8");
  const r = await fetch(url, { headers: { "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/130 Safari/537.36", accept: "text/html,application/pdf,*/*" }, signal: AbortSignal.timeout(45000) });
  if (!r.ok) throw new Error("HTTP " + r.status);
  const buf = Buffer.from(await r.arrayBuffer()); let t;
  fs.mkdirSync(CACHE, { recursive: true });
  if (buf.subarray(0, 5).toString() === "%PDF-") { const p = f.replace(/txt$/, "pdf"); fs.writeFileSync(p, buf); execFileSync("pdftotext", ["-q", p, f]); t = norm(fs.readFileSync(f, "utf8")); fs.unlinkSync(p); }
  else t = norm(plain(buf.toString("utf8")));
  fs.writeFileSync(f, t); return t;
}
let bad = 0;
if (dupes) {
  const all = [];
  for (const f of fs.readdirSync(ART, { recursive: true }).map((x) => String(x).replace(/\\/g, "/")).filter((x) => x.endsWith(".json"))) {
    const a = readJson(path.join(ART, f)), slug = f.slice(0, -5), ev = fs.existsSync(path.join(EV, f)) ? readJson(path.join(EV, f)).claims : [];
    for (const [i, x] of (a.facts ? a.facts.items : []).entries()) {
      const w = norm(x.join(" ")).replace(/[^a-z0-9. ]/g, " ").split(/\s+/).filter(Boolean), sh = new Set(); for (let k = 0; k + 4 <= w.length; k++) sh.add(w.slice(k, k + 4).join(" "));
      all.push({ slug, n: i + 1, sh, lead: x[0], ev: ev.filter((c) => c.for === "fact " + (i + 1)) });
    }
  }
  // the paragraphs too: two pages may not share their sentences
  for (const f of fs.readdirSync(ART, { recursive: true }).map((x) => String(x).replace(/\\/g, "/")).filter((x) => x.endsWith(".json"))) {
    const a = readJson(path.join(ART, f)); if (!a.facts) continue;
    [a.about, ...a.sections.map((x) => x.text)].join("\n\n").split(/\n\s*\n/).forEach((t, k) => { const w = norm(t).replace(/[^a-z0-9. ]/g, " ").split(/\s+/).filter(Boolean), sh = new Set(); for (let i = 0; i + 4 <= w.length; i++) sh.add(w.slice(i, i + 4).join(" ")); all.push({ slug: f.slice(0, -5), n: "paragraph " + (k + 1), sh, lead: t.slice(0, 60), ev: [] }); });
  }
  for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
    const a = all[i], b = all[j]; if (a.slug === b.slug) continue; let c = 0; for (const s of a.sh) if (b.sh.has(s)) c++;
    const sim = c / Math.max(1, Math.min(a.sh.size, b.sh.size)), same = a.ev.some((x) => b.ev.some((y) => x.url === y.url && x.find.filter((q) => y.find.map(norm).includes(norm(q))).length >= 2));
    if (sim > 0.2 || same) { bad++; console.log("SAME FACT? " + a.slug + " " + a.n + ' "' + a.lead + '"  /  ' + b.slug + " " + b.n + ' "' + b.lead + '"'); }
  }
  console.log(all.length + " facts and paragraphs compared, " + bad + " pair(s) to look at"); process.exit(bad ? 1 : 0);
}
for (const slug of slugs) {
  const p = [], f = path.join(EV, slug + ".json");
  if (!fs.existsSync(f)) { console.log(slug + "  PROBLEMS: no research/facts/" + slug + ".json"); bad++; continue; }
  const { claims } = readJson(f), a = readJson(path.join(ART, slug + ".json")), listed = new Set(a.sources.map((s) => s.url));
  for (let i = 1; i <= 10; i++) if (!claims.some((c) => c.for === "fact " + i)) p.push("fact " + i + " has no source on file");
  for (const c of claims) {
    if (!listed.has(c.url)) p.push(c.for + ": " + c.url + " is not in the article's sources");
    if (!Array.isArray(c.find) || c.find.length < 2) { p.push(c.for + ": needs at least 2 things to find"); continue; }
    try { const t = await textOf(c.url); const miss = c.find.filter((x) => !t.includes(norm(String(x)))); if (miss.length) p.push(c.for + ": not on the page: " + miss.join(" | ") + "  (" + c.url + ")"); }
    catch (e) { p.push(c.for + ": cannot open " + c.url + " (" + (e.message || e) + ")"); }
  }
  if (p.length) bad++;
  console.log(slug + "  " + claims.length + " claims  " + (p.length ? "PROBLEMS:\n  - " + p.join("\n  - ") : "OK"));
}
process.exit(bad ? 1 : 0);
