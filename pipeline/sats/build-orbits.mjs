// The small orbit file for the visible-pass pages (/satellite-passes, /satellite-passes/<city>, /starlink-train; src/orbits.js, public/js/sat-engine.js).
//   node pipeline/sats/build-orbits.mjs [--out pipeline/out/orbits] [--upload] [--seed public/data/static/orbits-seed.json] [--local <folder>] [--no-satcat]
// Plain Node 20+ (no npm install). Writes orbits.json into --out; with --upload it also writes R2 earthdar-gfs orbits/orbits.json (Cloudflare REST API,
// CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID, the same as pipeline/events); /api/orbits serves it. --seed also writes a copy that is committed as the page's fallback.
//
// WHAT IT KEEPS (about 40 KB, 12 KB gzipped):
//   fixed     the ISS, Tiangong (CSS, Tianhe core module) and the Hubble Space Telescope: one element set each, with a standard magnitude for the brightness estimate
//   launches  the newest 12 Starlink launches (by international designator) with every satellite of each: these are the "trains" while the satellites are packed
//             together at a low altitude after launch. Each launch has its date and site (CelesTrak SATCAT).
//
// SOURCE AND TERMS: CelesTrak (celestrak.org), GP data in the OMM CSV format. CelesTrak's usage policy (celestrak.org/usage-policy.php, read 2026-12-03):
//   GP data updates every 2 hours and may be downloaded ONCE PER UPDATE (the Starlink list is limited that way: a second download in the same window gets a 403);
//   take only what you need; request compressed data (gzip, which Node's fetch does); stop at the first answer that is not HTTP 200 and report it to a person;
//   no attribution or redistribution terms are stated; the pages credit CelesTrak anyway. This job runs 4 times a day (every 6 hours) and makes, per run:
//   one request for the Brightest group (10 KB), one for the Starlink group (about 400 KB gzipped) and, only for a launch it has not seen before, one SATCAT query.
//   Nothing is retried: a 403, 404, 301 or 5xx ends the CelesTrak requests of the run. A visitor's browser never talks to CelesTrak.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true; };
const OUT = arg("out", "pipeline/out/orbits"), UPLOAD = !!arg("upload", false), SEED = arg("seed", ""), LOCAL = arg("local", ""), NO_SATCAT = !!arg("no-satcat", false);
const UA = "Earthdar/1.0 (+https://earthdar.com)";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const KEY = "orbits/orbits.json", LAUNCHES = 12, MAX_AGE_DAYS = 7;
const BASE = process.env.CELESTRAK_BASE || "https://celestrak.org";   // only a test points it elsewhere (a local stand-in server)

// what the brightness estimate needs: standard magnitude (1000 km, 90 degree phase), fitted to Heavens-Above (public/js/sat-engine.js magnitude())
const FIXED = [
  { id: 25544, kind: "iss", name: "ISS", std: -1.75 },
  { id: 48274, kind: "tiangong", name: "Tiangong", std: 0.05 },
  { id: 20580, kind: "hubble", name: "Hubble", std: 2.27 },
];

/* ---------------------------------------------------------------- CelesTrak: one request, no retry */
class Stop extends Error {}
async function celestrak(url) {
  const r = await fetch(url, { headers: { "user-agent": UA, "accept-encoding": "gzip, br" }, signal: AbortSignal.timeout(60000), redirect: "manual" });
  if (r.status !== 200) throw new Stop("CelesTrak answered " + r.status + " to " + url + " (their policy: stop and tell a person, do not repeat the request)");
  return r.text();
}
function csv(text) {
  const rows = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line) continue;
    const c = []; let cur = "", q = false;
    for (const ch of line) { if (ch === '"') q = !q; else if (ch === "," && !q) { c.push(cur); cur = ""; } else cur += ch; }
    c.push(cur); rows.push(c);
  }
  const head = rows.shift();
  return rows.map((r) => Object.fromEntries(head.map((k, i) => [k, r[i]])));
}
const num = (s) => Number(s);
const el = (r) => [r.EPOCH.replace(/(\.\d{3})\d*$/, "$1"), num(r.MEAN_MOTION), num(r.ECCENTRICITY), num(r.INCLINATION), num(r.RA_OF_ASC_NODE), num(r.ARG_OF_PERICENTER), num(r.MEAN_ANOMALY), num(r.BSTAR), num(r.MEAN_MOTION_DOT), num(r.MEAN_MOTION_DDOT)];
const altKm = (r) => { const a = Math.cbrt(398600.4418 / Math.pow((num(r.MEAN_MOTION) * 2 * Math.PI) / 86400, 2)); return a * (1 + num(r.ECCENTRICITY)) - 6378.137; };

/* ---------------------------------------------------------------- R2 (or the --out folder) */
const API = () => { const t = process.env.CLOUDFLARE_API_TOKEN, a = process.env.CLOUDFLARE_ACCOUNT_ID; if (!t || !a) throw new Error("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed for --upload"); return ["https://api.cloudflare.com/client/v4/accounts/" + a + "/r2/buckets/earthdar-gfs/objects/", t]; };
async function readPrev() {
  try {
    if (!UPLOAD) { const f = join(OUT, "orbits.json"); return existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null; }
    const [base, token] = API();
    const r = await fetch(base + encodeURIComponent(KEY), { headers: { authorization: "Bearer " + token }, signal: AbortSignal.timeout(30000) });
    return r.ok ? await r.json() : null;
  } catch (e) { log("no earlier file:", e.message); return null; }
}
async function write(body) {
  mkdirSync(OUT, { recursive: true }); writeFileSync(join(OUT, "orbits.json"), body);
  if (SEED) { mkdirSync(dirname(SEED), { recursive: true }); writeFileSync(SEED, body); log("seed written:", SEED); }
  if (!UPLOAD) return;
  const [base, token] = API();
  const r = await fetch(base + encodeURIComponent(KEY), { method: "PUT", headers: { authorization: "Bearer " + token, "content-type": "application/json", "cache-control": "public, max-age=900" }, body, signal: AbortSignal.timeout(60000) });
  if (!r.ok) throw new Error("R2 write " + KEY + ": " + r.status + " " + (await r.text()).slice(0, 200));
  log("uploaded", KEY, body.length, "bytes");
}

/* ---------------------------------------------------------------- the run */
const prev = await readPrev();
const now = Date.now(), fresh = (r) => now - Date.parse(r.EPOCH + "Z") < MAX_AGE_DAYS * 864e5;
let problem = null;

// 1. ISS, Tiangong, Hubble: the Brightest group
let fixed = prev && prev.fixed ? prev.fixed : [];
try {
  const text = LOCAL ? readFileSync(join(LOCAL, "visual.csv"), "utf8") : await celestrak(BASE + "/NORAD/elements/gp.php?GROUP=visual&FORMAT=csv");
  const rows = csv(text), got = [];
  for (const f of FIXED) { const r = rows.find((x) => num(x.NORAD_CAT_ID) === f.id); if (r && fresh(r)) got.push({ id: f.id, kind: f.kind, name: f.name, label: f.name, std: f.std, row: el(r) }); else log("missing or stale:", f.name); }
  if (got.length) fixed = got;
  log("fixed objects:", got.map((g) => g.name).join(", "));
} catch (e) { problem = e; log("the Brightest group failed:", e.message); }

// 2. Starlink: the newest launches
let launches = prev && prev.launches ? prev.launches : [];
if (!(problem instanceof Stop)) {
  try {
    const text = LOCAL ? readFileSync(join(LOCAL, "starlink.csv"), "utf8") : await celestrak(BASE + "/NORAD/elements/gp.php?GROUP=starlink&FORMAT=csv");
    const by = {};
    for (const r of csv(text)) { if (!/^STARLINK/.test(r.OBJECT_NAME) || !fresh(r) || altKm(r) > 700) continue; (by[r.OBJECT_ID.slice(0, 8)] = by[r.OBJECT_ID.slice(0, 8)] || []).push(r); }
    const ids = Object.keys(by).filter((k) => by[k].length >= 4).sort().reverse().slice(0, LAUNCHES);
    const meta = Object.fromEntries((prev && prev.launches || []).map((l) => [l.id, l]));
    const out = [];
    for (const id of ids) {
      let { date, site } = meta[id] || {};
      if (!date && !NO_SATCAT && !(problem instanceof Stop)) {
        try {   // a launch seen for the first time: its date and site from the SATCAT (one small query)
          const rows = csv(await celestrak(BASE + "/satcat/records.php?INTDES=" + id + "&FORMAT=csv"));
          if (rows[0]) { date = rows[0].LAUNCH_DATE; site = rows[0].LAUNCH_SITE; }
          await new Promise((res) => setTimeout(res, 1500));
        } catch (e) { problem = e; log("SATCAT failed:", e.message); }
      }
      const sats = by[id].sort((a, b) => num(a.NORAD_CAT_ID) - num(b.NORAD_CAT_ID));
      out.push({ id, date: date || null, site: site || null, rows: sats.map((r) => [num(r.NORAD_CAT_ID), r.OBJECT_NAME].concat(el(r))) });
    }
    if (out.length) launches = out;
    log("launches:", out.map((l) => l.id + " (" + l.rows.length + ")").join(", "));
  } catch (e) { problem = problem || e; log("the Starlink group failed:", e.message); }
}

if (!fixed.length) { console.error("nothing to write: no orbit data at all"); process.exit(1); }
// "made" says how old the data is: when a part failed it keeps the time of the earlier file instead of claiming a fresh one
const file = { v: 1, made: problem && prev && prev.made ? prev.made : new Date(now).toISOString().slice(0, 19) + "Z", src: "CelesTrak GP data", fixed, launches };
const body = JSON.stringify(file);
await write(body);
log("orbits.json:", body.length, "bytes,", fixed.length, "fixed objects,", launches.length, "launches,", launches.reduce((n, l) => n + l.rows.length, 0), "satellites");
// a problem leaves the older data of that part in the file (the pages show how old the orbits are) and shows up as a warning in the run's summary
if (problem) console.log("::warning::" + problem.message);
