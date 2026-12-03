// Storm and earthquake data for the event pages (/hurricanes/<year>/<name>, /earthquakes/<date-mag-place>, served by src/events-route.js).
//   node pipeline/events/build-events.mjs [--only storms,quakes] [--out pipeline/out/events] [--upload] [--full]
// Plain Node 18+ (no npm install). Writes into the R2 bucket earthdar-gfs (no expiry rule matches events/), with the Cloudflare REST API
// (CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID, as pipeline/air does); without --upload it reads and writes the --out folder only (a dry run).
//   events/storms/index.json                every named storm since 2024: name, basin, dates, peak, active, slug (no tracks)
//   events/storms/<year>/<slug>.json        one storm with its track [[lon, lat, kt, mb, time]]
//   events/quakes/index.json                every quake of magnitude 6+ or USGS significance 600+ since 2024, plus aliases (old slug -> new slug)
//   events/quakes/e/<slug>.json             one quake
// Only files whose content changed are uploaded. A page, once made, is kept: storms and quakes are never removed from the index.
//
// SOURCES (all US federal government work, public domain; credited on the pages and on /sources):
//   NOAA NCEI IBTrACS v04r01 (the same feed as the Storm Tracks layer): ACTIVE every run, last3years when it has changed (weekly), all basins
//   NOAA NHC ATCF best tracks (ftp.nhc.noaa.gov/atcf/btk) and CurrentStorms.json: Atlantic, East and Central Pacific, updated every 6 hours
//   JTWC (US Navy / Air Force) RSS and warning texts: which West Pacific, Indian Ocean and Southern Hemisphere storms are active now, and their latest position
//   USGS earthquake catalog (FDSN event service): magnitude 6+ and significance 600+ (the "significant" feed's rule), since 2024
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { createHash } from "node:crypto";
import { quakeSlug, slugify } from "../../src/events.js";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true; };
const ONLY = String(arg("only", "storms,quakes")).split(",");
const OUT = arg("out", "pipeline/out/events");
const UPLOAD = !!arg("upload", false), FULL = !!arg("full", false);
const SINCE = 2024;
const UA = "Earthdar/1.0 (+https://earthdar.com)";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

async function get(url, opts = {}) {
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { ...opts, headers: { "user-agent": UA, ...(opts.headers || {}) }, signal: AbortSignal.timeout(opts.timeout || 60000) });
      if (r.ok || r.status === 404) return r;
      if (i === 2) return r;
    } catch (e) { if (i === 2) throw e; }
    await new Promise((res) => setTimeout(res, 3000 * (i + 1)));
  }
}
const text = async (url, opts) => { const r = await get(url, opts); if (!r.ok) throw new Error(url + ": " + r.status); return r.text(); };

/* ---------------------------------------------------------------- R2 (or the --out folder in a dry run) */
const API = () => { const t = process.env.CLOUDFLARE_API_TOKEN, a = process.env.CLOUDFLARE_ACCOUNT_ID; if (!t || !a) throw new Error("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed for --upload"); return ["https://api.cloudflare.com/client/v4/accounts/" + a + "/r2/buckets/earthdar-gfs/objects/", t]; };
async function readStore(key) {
  if (!UPLOAD) { const f = join(OUT, key); return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null; }
  const [base, token] = API();
  const r = await get(base + encodeURIComponent(key), { headers: { authorization: "Bearer " + token } });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error("R2 read " + key + ": " + r.status + " " + (await r.text()).slice(0, 200));
  return r.json();
}
let writes = 0;
async function writeStore(key, obj, maxAge) {
  const body = JSON.stringify(obj), f = join(OUT, key);
  mkdirSync(dirname(f), { recursive: true }); writeFileSync(f, body);
  writes++;
  if (!UPLOAD) return;
  const [base, token] = API();
  const r = await get(base + encodeURIComponent(key), { method: "PUT", headers: { authorization: "Bearer " + token, "content-type": "application/json", "cache-control": "public, max-age=" + maxAge }, body });
  if (!r.ok) throw new Error("R2 write " + key + ": " + r.status + " " + (await r.text()).slice(0, 200));
}
async function deleteStore(key) {
  if (!UPLOAD) return;
  const [base, token] = API();
  await get(base + encodeURIComponent(key), { method: "DELETE", headers: { authorization: "Bearer " + token } });
}
/** run jobs at most n at a time */
async function pool(list, n, fn) { const q = list.slice(); await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); })); }
const hashOf = (o) => createHash("sha1").update(JSON.stringify(o)).digest("hex").slice(0, 12);

/* ================================================================ STORMS */
const IB = "https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/csv/ibtracs.";
const titleCase = (n) => n.toLowerCase().replace(/(^|[ -])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
const NUMBER_NAMES = /^(INVEST|GENESIS\d*|NONAME|NOT[_ ]NAMED|UNNAMED|ONE|TWO|THREE|FOUR|FIVE|SIX|SEVEN|EIGHT|NINE|TEN|ELEVEN|TWELVE|THIRTEEN|FOURTEEN|FIFTEEN|SIXTEEN|SEVENTEEN|EIGHTEEN|NINETEEN|TWENTY|TWENTY-?\w+|THIRTY|THIRTY-?\w+|FORTY|FORTY-?\w+)(-[EC])?$/;
const r1 = (x) => Math.round(x * 10) / 10;
const lon180 = (x) => ((((x + 180) % 360) + 360) % 360) - 180;

/** IBTrACS CSV -> storms { key, sid, atcf, name, basin, track } (named storms only, from SINCE) */
function parseIbtracs(csv) {
  const lines = csv.split("\n"), head = lines[0].split(","), col = (n) => head.indexOf(n);
  const C = { sid: col("SID"), season: col("SEASON"), basin: col("BASIN"), sub: col("SUBBASIN"), name: col("NAME"), time: col("ISO_TIME"), lat: col("LAT"), lon: col("LON"), wmoW: col("WMO_WIND"), wmoP: col("WMO_PRES"), atcf: col("USA_ATCF_ID"), usaW: col("USA_WIND"), usaP: col("USA_PRES") };
  if (Object.values(C).some((i) => i < 0)) throw new Error("IBTrACS header changed: " + head.slice(0, 30).join(","));
  const by = new Map();
  for (let i = 2; i < lines.length; i++) {
    const c = lines[i].split(","); if (c.length < 20) continue;
    if (Number(c[C.season]) < SINCE) continue;
    const name = c[C.name].trim(); if (!name || NUMBER_NAMES.test(name)) continue;
    let s = by.get(c[C.sid]);
    if (!s) by.set(c[C.sid], (s = { sid: c[C.sid], name, basin: c[C.basin].trim(), atcf: "", pts: [] }));
    const atcf = c[C.atcf].trim(); if (atcf && !s.atcf) s.atcf = atcf.toUpperCase();
    const kt = Number(c[C.usaW]) || Number(c[C.wmoW]) || 0, mb = Number(c[C.usaP]) || Number(c[C.wmoP]) || 0;
    s.pts.push([r1(lon180(Number(c[C.lon]))), r1(Number(c[C.lat])), kt, mb, c[C.time].replace(" ", "T") + "Z"]);
  }
  const out = [];
  for (const s of by.values()) {
    s.pts.sort((a, b) => (a[4] < b[4] ? -1 : 1));
    // 6-hourly points (IBTrACS adds interpolated 3-hourly ones), always the last
    const pts = s.pts.filter((p, i) => /T(00|06|12|18):00/.test(p[4]) || i === s.pts.length - 1);
    let basin = s.basin;
    if (s.atcf.startsWith("CP")) basin = "CP";
    out.push({ key: s.atcf || s.sid, sid: s.sid, atcf: s.atcf, name: titleCase(s.name), basin, track: pts, src: "IBTRACS" });
  }
  return out;
}

/** NHC ATCF best track (b-deck) -> storm */
function parseBdeck(txt, atcf) {
  const by = new Map(); let name = "";
  for (const line of txt.split("\n")) {
    const f = line.split(",").map((x) => x.trim()); if (f.length < 11 || f[4] !== "BEST") continue;
    const t = f[2]; if (!/^\d{10}$/.test(t)) continue;
    const lat = Number(f[6].slice(0, -1)) / 10 * (f[6].endsWith("S") ? -1 : 1), lon = Number(f[7].slice(0, -1)) / 10 * (f[7].endsWith("W") ? -1 : 1);
    const iso = t.slice(0, 4) + "-" + t.slice(4, 6) + "-" + t.slice(6, 8) + "T" + t.slice(8, 10) + ":00:00Z";
    by.set(iso, [r1(lon), r1(lat), Number(f[8]) || 0, Number(f[9]) || 0, iso]);
    if (f[27] && !NUMBER_NAMES.test(f[27].toUpperCase())) name = f[27].toUpperCase();
  }
  if (!name || !by.size) return null;
  const basin = { AL: "NA", EP: "EP", CP: "CP" }[atcf.slice(0, 2)];
  return { key: atcf, atcf, name: titleCase(name), basin, track: [...by.values()].sort((a, b) => (a[4] < b[4] ? -1 : 1)), src: "NHC" };
}

/** JTWC RSS -> [{ atcf, name, pos?: [lon, lat, kt, 0, time] }] for the storms it has warnings out for */
async function jtwcActive() {
  const rss = await text("https://www.metoc.navy.mil/jtwc/rss/jtwc.rss");
  const out = new Map();
  for (const m of rss.matchAll(/([a-z]{2})(\d{2})(\d{2})web\.txt/gi)) {
    const b = m[1].toUpperCase(), atcf = (b === "IO" ? "IO" : b) + m[2] + "20" + m[3];
    if (!["WP", "IO", "SH"].includes(b) || out.has(atcf)) continue;
    const item = { atcf, url: m[0].startsWith("http") ? m[0] : null };
    // the warning text: position and strength now
    try {
      const href = (rss.match(new RegExp("https?://[^\"'<> ]*" + m[0], "i")) || [])[0];
      if (href) {
        const w = await text(href, { timeout: 20000 });
        const nm = /\(([A-Z][A-Z' -]+)\)/.exec(w), p = /WARNING POSITION:\s*(\d\d)(\d\d)(\d\d)Z\s*---\s*NEAR\s*([\d.]+)([NS])\s*([\d.]+)([EW])/.exec(w), v = /MAX SUSTAINED WINDS\s*-\s*(\d+)\s*KT/.exec(w);
        if (nm && !NUMBER_NAMES.test(nm[1].trim())) item.name = titleCase(nm[1].trim());
        if (p && v) {
          const now = new Date(), d = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), Number(p[1]), Number(p[2]), Number(p[3])));
          if (d - now > 5 * 864e5) d.setUTCMonth(d.getUTCMonth() - 1);   // a warning from the end of last month
          item.pos = [r1(Number(p[6]) * (p[7] === "W" ? -1 : 1)), r1(Number(p[4]) * (p[5] === "S" ? -1 : 1)), Number(v[1]), 0, d.toISOString().slice(0, 19) + "Z"];
        }
      }
    } catch (e) { log("JTWC warning text", atcf, e.message); }
    out.set(atcf, item);
  }
  return [...out.values()];
}

function summarize(s) {
  const t = s.track, peak = t.reduce((a, p) => Math.max(a, p[2] || 0), 0), pres = t.map((p) => p[3]).filter((x) => x > 800), last = t[t.length - 1];
  return { peakKt: peak, minPres: pres.length ? Math.min(...pres) : 0, start: t[0][4], end: last[4], last: [last[0], last[1]], year: Number(t[0][4].slice(0, 4)) };
}

async function storms() {
  const prev = (await readStore("events/storms/index.json")) || { storms: [] };
  const index = new Map(prev.storms.map((s) => [s.key, s]));
  const cands = new Map(), add = (s) => { if (!s || !s.track.length) return; const o = cands.get(s.key); if (!o || better(s, o)) cands.set(s.key, s); };
  const better = (a, b) => a.track[a.track.length - 1][4] > b.track[b.track.length - 1][4] || (a.track[a.track.length - 1][4] === b.track[b.track.length - 1][4] && a.src === "NHC" && b.src !== "NHC");
  // IBTrACS: last3years when it changed (or --full), ACTIVE every run
  let ibLastMod = prev.ibLastMod || null;
  try {
    const h = await get(IB + "last3years.list.v04r01.csv", { method: "HEAD" }), lm = h.headers.get("last-modified");
    if (FULL || !prev.ibLastMod || lm !== prev.ibLastMod) { const csv = await text(IB + "last3years.list.v04r01.csv", { timeout: 180000 }); const list = parseIbtracs(csv); list.forEach(add); ibLastMod = lm; log("IBTrACS last3years:", list.length, "named storms"); }
    else log("IBTrACS last3years unchanged since", lm);
  } catch (e) { log("::warning::IBTrACS last3years:", e.message); }
  try { const list = parseIbtracs(await text(IB + "ACTIVE.list.v04r01.csv")); list.forEach(add); log("IBTrACS ACTIVE:", list.length); } catch (e) { log("::warning::IBTrACS ACTIVE:", e.message); }
  // NHC: this year's best tracks (files changed in the last 20 days, or not seen yet), and what is active now
  let nhcActive = null;
  try {
    const dir = await text("https://ftp.nhc.noaa.gov/atcf/btk/"), y = new Date().getUTCFullYear();
    const files = [...dir.matchAll(/href="(b(al|ep|cp)(\d\d)(\d{4})\.dat)">[^<]*<\/a>\s+(\d{4}-\d\d-\d\d \d\d:\d\d)/g)].filter((m) => Number(m[3]) < 50 && Number(m[4]) >= Math.max(SINCE, y - 1));
    const recent = files.filter((m) => FULL || Date.now() - Date.parse(m[5].replace(" ", "T") + "Z") < 20 * 864e5 || !index.has(m[2].toUpperCase() + m[3] + m[4]));
    await pool(recent, 6, async (m) => { try { add(parseBdeck(await text("https://ftp.nhc.noaa.gov/atcf/btk/" + m[1]), m[2].toUpperCase() + m[3] + m[4])); } catch (e) { log("NHC", m[1], e.message); } });
    log("NHC best tracks read:", recent.length, "of", files.length);
    const cur = JSON.parse(await text("https://www.nhc.noaa.gov/CurrentStorms.json"));
    nhcActive = new Set((cur.activeStorms || []).map((s) => String(s.id).toUpperCase()));
  } catch (e) { log("::warning::NHC:", e.message); }
  let jtwc = null;
  try { jtwc = await jtwcActive(); log("JTWC active:", jtwc.map((j) => j.atcf).join(" ") || "none"); } catch (e) { log("::warning::JTWC:", e.message); }

  // merge: a candidate replaces the stored storm only when it reaches further in time (or the same, from NHC)
  const changed = new Map();   // key -> full storm record to write
  for (const c of cands.values()) {
    const old = index.get(c.key), sum = summarize(c);
    if (sum.year < SINCE) continue;
    if (old && (c.track[c.track.length - 1][4] < old.end || (c.track[c.track.length - 1][4] === old.end && !(c.src === "NHC" && !(old.src || []).includes("NHC")) && old.n === c.track.length))) continue;
    changed.set(c.key, Object.assign({ key: c.key, id: c.key, atcf: c.atcf || "", sid: c.sid || (old && old.sid) || "", name: c.name, basin: c.basin, src: [c.src], track: c.track, slug: old && old.slug }, sum));
  }
  // active now: NHC and JTWC lists (when a list could not be read, its storms keep what they had)
  const isNhcBasin = (s) => ["NA", "EP", "CP"].includes(s.basin);
  const jt = jtwc ? new Map(jtwc.map((j) => [j.atcf, j])) : null;
  const activeOf = (s) => (isNhcBasin(s) ? (nhcActive ? nhcActive.has(s.atcf) : !!s.active) : jt ? jt.has(s.atcf) : !!s.active);
  // a JTWC storm that is active: its latest warning position is added to the track (IBTrACS is updated once a week)
  if (jt) for (const j of jt.values()) {
    if (!j.pos) continue;
    let rec = changed.get(j.atcf);
    const old = index.get(j.atcf);
    if (!rec && old && j.pos[4] > old.end) { const f = await readStore("events/storms/" + old.year + "/" + old.slug + ".json"); if (f) rec = f; }
    if (!rec && !old && j.name) rec = { key: j.atcf, id: j.atcf, atcf: j.atcf, sid: "", name: j.name, basin: j.atcf.startsWith("WP") ? "WP" : j.atcf.startsWith("IO") ? (j.pos[0] < 78 ? "NI" : "NI") : j.pos[0] < 135 && j.pos[0] > 20 ? "SI" : "SP", src: [], track: [] };
    if (!rec) continue;
    if (!rec.track.length || j.pos[4] > rec.track[rec.track.length - 1][4]) { rec.track = rec.track.concat([j.pos]); if (!rec.src.includes("JTWC")) rec.src = rec.src.concat(["JTWC"]); Object.assign(rec, summarize(rec)); changed.set(rec.key, rec); }
  }
  // storms whose active flag flips without a new track: rewrite their file
  for (const old of index.values()) {
    if (changed.has(old.key)) continue;
    if (activeOf(old) !== !!old.active) { const f = await readStore("events/storms/" + old.year + "/" + old.slug + ".json"); if (f) changed.set(old.key, f); }
  }
  // slugs: the name, once per year (a second storm of the same name in a year gets its basin added); never changed once given
  const taken = new Set([...index.values()].map((s) => s.year + "/" + s.slug));
  const writesList = [];
  for (const rec of changed.values()) {
    rec.active = activeOf(rec);
    if (!rec.slug) { let sl = slugify(rec.name); if (taken.has(rec.year + "/" + sl)) sl += "-" + rec.basin.toLowerCase(); if (taken.has(rec.year + "/" + sl)) sl += "-" + slugify(rec.key); rec.slug = sl; taken.add(rec.year + "/" + sl); }
    const body = Object.assign({}, rec); delete body.updated;
    const h = hashOf(body), old = index.get(rec.key);
    if (old && old.h === h) continue;
    rec.updated = new Date().toISOString().slice(0, 19) + "Z";
    const { track, ...entry } = rec; entry.h = h; entry.n = track.length;
    index.set(rec.key, entry);
    writesList.push(rec);
  }
  await pool(writesList, 6, (rec) => writeStore("events/storms/" + rec.year + "/" + rec.slug + ".json", rec, rec.active ? 300 : 3600));
  const out = { updated: new Date().toISOString().slice(0, 19) + "Z", ibLastMod, storms: [...index.values()].sort((a, b) => (a.start < b.start ? -1 : 1)) };
  if (writesList.length || !prev.updated || ibLastMod !== prev.ibLastMod) await writeStore("events/storms/index.json", out, 300);
  log("storms:", out.storms.length, "in the index,", out.storms.filter((s) => s.active).length, "active,", writesList.length, "written");
}

/* ================================================================ EARTHQUAKES */
async function quakes() {
  const prev = (await readStore("events/quakes/index.json")) || { quakes: [], aliases: {} };
  const index = new Map(prev.quakes.map((q) => [q.id, q])), aliases = Object.assign({}, prev.aliases || {});
  const base = "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&eventtype=earthquake&orderby=time&limit=20000&starttime=" + SINCE + "-01-01";
  const feats = new Map();
  for (const q of ["&minmagnitude=6", "&minsig=600"]) {
    const d = JSON.parse(await text(base + q, { timeout: 120000 }));
    for (const f of d.features) feats.set(f.id, f);
  }
  log("USGS:", feats.size, "quakes (M6+ or significance 600+)");
  // two quakes with the same day, magnitude and place: the later one gets its time (UTC hhmm) added to its address
  const list = [...feats.values()].filter((f) => !f.properties.type || f.properties.type === "earthquake").sort((a, b) => a.properties.time - b.properties.time);
  const seen = new Set(), slugOf = new Map();
  for (const f of list) {
    const p = f.properties, base = quakeSlug({ time: p.time, mag: p.mag, place: p.place });
    let sl = base; if (seen.has(sl)) sl = base + "-" + new Date(p.time).toISOString().slice(11, 16).replace(":", "");
    let n = 2; while (seen.has(sl)) sl = base + "-" + n++;
    seen.add(sl); slugOf.set(f.id, sl);
  }
  const writesList = [], dels = [];
  for (const f of list) {
    const p = f.properties, c = f.geometry.coordinates;
    const rec = { id: f.id, time: p.time, updated: p.updated, mag: Math.round(p.mag * 10) / 10, magType: p.magType || "", place: p.place || "", lat: Math.round(c[1] * 1000) / 1000, lon: Math.round(c[0] * 1000) / 1000, depth: Math.round(c[2] * 10) / 10,
      tsunami: p.tsunami || 0, alert: p.alert || "", felt: p.felt || 0, mmi: p.mmi ? Math.round(p.mmi * 10) / 10 : 0, sig: p.sig || 0, url: p.url, status: p.status || "" };
    rec.slug = slugOf.get(f.id);
    const old = index.get(rec.id);
    if (old && old.slug !== rec.slug) {   // USGS revised the magnitude or the place: the old address forwards to the new one
      aliases[old.slug] = rec.slug;
      for (const [k, v] of Object.entries(aliases)) if (v === old.slug) aliases[k] = rec.slug;
      delete aliases[rec.slug];
      dels.push("events/quakes/e/" + old.slug + ".json");
    }
    const body = Object.assign({}, rec); delete body.updated;
    const h = hashOf(body);
    if (old && old.h === h) continue;
    index.set(rec.id, { id: rec.id, slug: rec.slug, time: rec.time, mag: rec.mag, place: rec.place, lat: rec.lat, lon: rec.lon, depth: rec.depth, updated: rec.updated, h });
    writesList.push(rec);
  }
  await pool(writesList, 6, (rec) => writeStore("events/quakes/e/" + rec.slug + ".json", rec, 900));
  await pool(dels, 4, deleteStore);
  const out = { updated: new Date().toISOString().slice(0, 19) + "Z", quakes: [...index.values()].sort((a, b) => b.time - a.time), aliases };
  if (writesList.length || !prev.updated) await writeStore("events/quakes/index.json", out, 300);
  log("quakes:", out.quakes.length, "in the index,", writesList.length, "written,", dels.length, "renamed");
}

mkdirSync(OUT, { recursive: true });
let failed = 0;
for (const [k, fn] of [["storms", storms], ["quakes", quakes]]) {
  if (!ONLY.includes(k)) continue;
  try { await fn(); } catch (e) { failed++; console.log("::error::" + k + ": " + (e && e.stack || e)); }
}
log("done:", writes, "files written" + (UPLOAD ? " to R2" : " to " + OUT));
process.exit(failed ? 1 : 0);
