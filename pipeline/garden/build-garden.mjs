// Growing zones and frost dates: builds public/data/static/garden-stations.json (US weather stations with a zone and/or frost dates).
//   node pipeline/garden/build-garden.mjs [--out public/data/static/garden-stations.json] [--cache <folder>]
// Run it once a year (or never: the 1991-2020 normals do not change until 2031). Needs Node 18+, no packages, about 5 minutes and 60 MB of downloads.
//
// 1. FROST DATES: NOAA NCEI U.S. Climate Normals 1991-2020, annual/seasonal product (public domain, U.S. government work). The by-station archive is streamed and, for each
//    station, the 32 F fields ANN-TMIN-PRBLST-T32FP{10,50,90} (last spring freeze), ANN-TMIN-PRBFST-T32FP{10,50,90} (first fall freeze) and ANN-TMIN-PRBGSL-T32FP50 (growing season) are kept.
//    FP50 = the 50% date. For the last spring freeze the FP10 date is the later one (only a 10% chance of a freeze after it); for the first fall freeze FP10 is the earlier one.
// 2. HARDINESS ZONES: calculated by Earthdar, NOT the USDA map. For each station the lowest temperature of each year 1991-2020 (daily minimums from GHCN-Daily, read
//    through the NOAA Regional Climate Centers' ACIS web service, https://www.rcc-acis.org, public domain) is averaged; a station needs 24 of 30 valid years. The average
//    is cut into 5 degree F half zones (src/garden-lib.js zoneOf).
// Output: { v, built, stations: [[id, name, state, lat, lon, elevM, avgMinF, last50, last10, last90, first50, first10, first90, gsl50, minYears]] }
// day numbers are days of a non-leap year, 0 = no freeze in a normal year (Miami), null = not available.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { Readable } from "node:stream";
import { fileURLToPath } from "node:url";
import { mmddToDoy, meanAnnualMin } from "../../src/garden-lib.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i > 0 ? process.argv[i + 1] : d; };
const OUT = path.resolve(root, arg("out", "public/data/static/garden-stations.json"));
const CACHE = arg("cache", "");
const TAR = "https://www.ncei.noaa.gov/data/normals-annualseasonal/1991-2020/archive/us-climate-normals_1991-2020_v1.0.1_annualseasonal_multivariate_by-station_c20230404.tar.gz";
const ACIS = "https://data.rcc-acis.org/MultiStnData";
const STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA PR RI SC SD TN TX UT VT VA WA WV WI WY".split(" ");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const title = (s) => s.toLowerCase().replace(/(^|[\s\/(-])([a-z])/g, (m, a, b) => a + b.toUpperCase()).replace(/\s+(Wsfo|Wso|Wfo|Wsmo)\b/g, "").replace(/\b(Ap|Arpt)\b/g, "Airport").replace(/\bAfb\b/g, "AFB").replace(/\bRvr\b/g, "River")
  .replace(/(\d) (N|S|E|W|Ne|Nw|Se|Sw|Nne|Ene|Ese|Sse|Ssw|Wsw|Wnw|Nnw)\b/g, (m, d, c) => d + " " + c.toUpperCase()).replace(/\s+/g, " ").trim();
const MAXMISS = Number(arg("maxmissing", "30")), MINYEARS = Number(arg("minyears", "22"));   // a year counts with up to MAXMISS missing days; a station needs MINYEARS such years of 30
const cache = (name) => (CACHE ? path.join(CACHE, name) : "");

// ---------------------------------------------------------------- 1. frost, from the normals archive
function csvLine(line) { const out = []; const re = /"((?:[^"]|"")*)"|([^,]+)/g; let m; while ((m = re.exec(line))) out.push(m[1] !== undefined ? m[1] : m[2]); return out; }
async function* tarFiles(stream) {
  let buf = Buffer.alloc(0), name = null, size = 0, got = [], need = 0, skip = 0;
  for await (const chunk of stream) {
    buf = buf.length ? Buffer.concat([buf, chunk]) : chunk;
    for (;;) {
      if (name === null) {
        if (skip) { const n = Math.min(skip, buf.length); buf = buf.subarray(n); skip -= n; if (skip) break; }
        if (buf.length < 512) break;
        const h = buf.subarray(0, 512); buf = buf.subarray(512);
        if (h.every((b) => b === 0)) continue;
        const nm = h.subarray(0, 100).toString("latin1").replace(/\0.*$/, ""), sz = parseInt(h.subarray(124, 136).toString("latin1").replace(/\0.*$/, "").trim() || "0", 8), type = String.fromCharCode(h[156] || 48);
        const pad = (512 - (sz % 512)) % 512;
        if ((type === "0" || type === "\0") && nm.endsWith(".csv")) { name = nm; size = sz; need = sz + pad; got = []; } else { skip = sz + pad; }
      } else {
        if (buf.length < need) { got.push(buf); need -= buf.length; buf = Buffer.alloc(0); break; }
        got.push(buf.subarray(0, need)); buf = buf.subarray(need);
        yield [name, Buffer.concat(got).subarray(0, size).toString("latin1")]; name = null;
      }
    }
  }
}
const num = (s) => { const n = Number(String(s).trim()); return isFinite(n) ? n : null; };
/** the frost fields of one normals file: a date (day number), 0 = never freezes, null = missing */
function frostOf(h, v) {
  const col = (k) => { const i = h.indexOf(k); return i < 0 ? null : v[i]; };
  const date = (k) => { const s = col(k); if (s == null) return null; const n = num(s); if (n !== null && n <= -9000) return 0; return mmddToDoy(s); };
  const rec = { lat: num(v[1]), lon: num(v[2]), elev: num(v[3]), name: v[4] || "" };
  rec.last50 = date("ANN-TMIN-PRBLST-T32FP50"); rec.last10 = date("ANN-TMIN-PRBLST-T32FP10"); rec.last90 = date("ANN-TMIN-PRBLST-T32FP90");
  rec.first50 = date("ANN-TMIN-PRBFST-T32FP50"); rec.first10 = date("ANN-TMIN-PRBFST-T32FP10"); rec.first90 = date("ANN-TMIN-PRBFST-T32FP90");
  const g = num(col("ANN-TMIN-PRBGSL-T32FP50")); rec.gsl50 = g !== null && g > 0 && g <= 366 ? Math.round(g) : null;
  return rec;
}
async function readNormals() {
  const cf = cache("normals-frost.json");
  if (cf && fs.existsSync(cf)) return JSON.parse(fs.readFileSync(cf, "utf8"));
  console.log("normals: streaming the by-station archive (54 MB)");
  const res = await fetch(TAR); if (!res.ok) throw new Error("normals " + res.status);
  const out = {}; let n = 0;
  for await (const [name, text] of tarFiles(Readable.fromWeb(res.body).pipe(zlib.createGunzip()))) {
    const id = path.basename(name, ".csv"); const nl = text.indexOf("\n"), nl2 = text.indexOf("\n", nl + 1);
    if (!/^(US|PR)/.test(id) && !/^[A-Z]{2}[CW]\d/.test(id)) continue;
    const h = csvLine(text.slice(0, nl)), v = csvLine(text.slice(nl + 1, nl2 < 0 ? undefined : nl2));
    if (!v.length) continue;
    const r = frostOf(h, v); if (r.lat === null || r.lon === null) continue;
    if (r.last50 === null && r.first50 === null) continue;
    out[id] = r; n++;
  }
  console.log("normals: " + n + " stations with frost dates");
  if (cf) { fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(cf, JSON.stringify(out)); }
  return out;
}

// ---------------------------------------------------------------- 2. zones, from ACIS yearly minimums
async function readZones() {
  const cf = cache("acis-zones.json");
  if (cf && fs.existsSync(cf)) return JSON.parse(fs.readFileSync(cf, "utf8"));
  const out = {};   // ghcn id (or coop id) -> { name, lat, lon, elev, minF, years }
  for (const st of STATES) {
    const body = { state: st, sdate: "1991-01-01", edate: "2020-12-31", elems: [{ name: "mint", interval: "yly", duration: "yly", reduce: { reduce: "min" }, maxmissing: MAXMISS }], meta: "name,ll,elev,sids" };
    let j = null;
    for (let tr = 0; tr < 4 && !j; tr++) {
      try { const r = await fetch(ACIS, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }); if (r.ok) j = await r.json(); else await sleep(3000 * (tr + 1)); } catch { await sleep(3000 * (tr + 1)); }
    }
    if (!j || !j.data) { console.warn("acis " + st + ": no data"); continue; }
    let k = 0;
    for (const s of j.data) {
      const vals = s.data.map((x) => x[0]);
      const mean = meanAnnualMin(vals, MINYEARS); if (mean === null) continue;
      const ids = (s.meta.sids || []).map((x) => x.split(" ")), g = ids.find((x) => x[1] === "6") || ids.find((x) => x[1] === "2");
      if (!g || !s.meta.ll) continue;
      const years = vals.filter((x) => /^-?\d/.test(String(x))).length;
      out[g[0]] = { name: s.meta.name || "", lat: s.meta.ll[1], lon: s.meta.ll[0], elev: typeof s.meta.elev === "number" ? Math.round(s.meta.elev * 0.3048) : null, minF: Math.round(mean * 10) / 10, years, st }; k++;
    }
    console.log("acis " + st + ": " + k + " stations");
    await sleep(400);
  }
  if (cf) { fs.mkdirSync(CACHE, { recursive: true }); fs.writeFileSync(cf, JSON.stringify(out)); }
  return out;
}

// ---------------------------------------------------------------- join and write
const [frost, zones] = [await readNormals(), await readZones()];
const stateOf = (name) => { const m = /,\s*([A-Z]{2})\s+US\s*$/.exec(name); return m ? m[1] : ""; };
const ids = new Set([...Object.keys(frost), ...Object.keys(zones)]);
const rows = [];
for (const id of ids) {
  const f = frost[id], z = zones[id];
  const base = f || z;
  const st = (z && z.st) || stateOf(f ? f.name : "");
  if (!st || !STATES.includes(st)) continue;
  const name = f ? title(f.name.replace(/,\s*[A-Z]{2}\s+US\s*$/, "")) : title(z.name);
  const r2 = (x) => Math.round(x * 10000) / 10000;
  rows.push([id, name, st, r2(base.lat), r2(base.lon), base.elev === null || base.elev === undefined ? null : Math.round(base.elev),
    z ? z.minF : null, f ? f.last50 : null, f ? f.last10 : null, f ? f.last90 : null, f ? f.first50 : null, f ? f.first10 : null, f ? f.first90 : null, f ? f.gsl50 : null, z ? z.years : null]);
}
rows.sort((a, b) => (a[2] + a[1] < b[2] + b[1] ? -1 : 1));
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, JSON.stringify({ v: 1, built: new Date().toISOString().slice(0, 10), stations: rows }).replace(/\],\[/g, "],\n["));
console.log(rows.length + " stations (" + rows.filter((r) => r[6] !== null).length + " with a zone, " + rows.filter((r) => r[7] !== null).length + " with frost dates) -> " + path.relative(root, OUT) + " " + (fs.statSync(OUT).size / 1e6).toFixed(2) + " MB");

// the cities of src/garden-cities.json get their zone and frost dates from the nearest stations (public/data/static/garden-cities.json)
const cityFile = path.join(root, "src/garden-cities.json");
if (fs.existsSync(cityFile)) {
  const { joinCities } = await import("./join-cities.mjs");
  const J = joinCities(rows, JSON.parse(fs.readFileSync(cityFile, "utf8")), new Date().toISOString().slice(0, 10)), f = path.join(path.dirname(OUT), "garden-cities.json");
  fs.writeFileSync(f, JSON.stringify(J).replace(/\},\{/g, "},\n{"));
  console.log(J.cities.length + " cities -> " + path.relative(root, f) + " " + (fs.statSync(f).size / 1e3).toFixed(0) + " KB");
}
