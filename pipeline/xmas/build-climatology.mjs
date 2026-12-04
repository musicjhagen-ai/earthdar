// White Christmas odds: one-time offline climatology builder.
//
//   node pipeline/xmas/build-climatology.mjs --cache <scratch dir>
//
// Turns free, public NOAA data into  public/data/static/white-christmas.json : for every Northern Hemisphere city of
// src/cities.js with lat >= 24, the chance (percent of years, 1991-2020) that Dec 25 has snow DEPTH on the ground of at
// least 1 inch (25 mm, 2.5 cm). That is NOAA NCEI's own definition of a white Christmas: snow lying, not snow falling.
//
// Options
//   --cache <dir>     where every download is kept (default: <system temp>/earthdar-xmas-clim). Re-runs read from here and
//                     download nothing. Use a NEW directory (or --refresh) to pick up newer data (GHCN-D grows daily).
//   --out <file>      output file (default public/data/static/white-christmas.json)
//   --refresh         ignore the cache and download everything again
//   --no-probes       skip the extra method probes (Buffalo, Anchorage, Moscow, Seoul, Beijing, Zurich: cities that are
//                     not in cities.js, run through the same code only to sanity-check the method; never written out)
//   --table           also print one line per city
//   --explain <slug>  show the candidate stations of one city in order, with what each gave, then stop (to see why a city
//                     got the station it got; also works for the probes: buffalo, anchorage, moscow, seoul, beijing, zurich)
//
// What it downloads (all public, no keys, at most 4 requests at a time, retried, User-Agent "earthdar-climatology/1.0")
//   ~11 MB   ghcnd-stations.txt   station coordinates, elevation, name
//   ~36 MB   ghcnd-inventory.txt  which station has which element (SNWD, TMAX, TMIN, TAVG) in which years
//   ~2 MB    normals-daily/1991-2020/access/ (directory listing: which stations have a Daily Normals file)
//   ~0.5 MB  one Daily Normals CSV per tried U.S. candidate station (a few per U.S. city)
//   ~1-6 MB  one GHCN-D .dly file per station that is evaluated (snow depth and/or temperature)
// First run: about 620 files and 650 MB, 1 to 2 minutes on a fast connection (the network is the bottleneck; the script itself
// needs about 10 seconds). Re-run from the cache: about 10 seconds, nothing downloaded. Disk: the cache is about 660 MB.
//
// ---------------------------------------------------------------------------------------------------------------------
// METHOD (three tiers, best first; the city's "m" field says which one was used)
//
// 1. "ncei"  (U.S. cities). NOAA NCEI 1991-2020 Daily Normals, column DLY-SNWD-PCTALL-GE001WI (WI = whole inches: the
//    percent of years 1991-2020 with snow depth >= 1 inch), row 12-25. NCEI's official figure, used as is. (The column
//    names end in WI, not TI: TI is the snowfall family, DLY-SNOW-PCTALL-GE001TI = snowfall of >= 0.1 inch.) The normals
//    files do not have the same columns for every station (a warm station has no SNWD columns at all), so the column is
//    looked up by name in each file's header. Station choice: the best file within 40 km and 150 m of the city's elevation
//    that has a usable value (>= 15 years behind it), where a station that is not a first-order airport station (id USW...)
//    costs 12 km. (A hill station is not the city: Blue Hill, +176 m, says 37% for Boston, Logan airport about 20%; Logan has
//    no snow depth normals, so Boston falls through to method 2 with the Logan record.) Station coordinates and elevations
//    come from ghcnd-stations.txt.
//
// 2. "ghcn"  (everywhere else, and U.S. cities with no usable normals station). Computed from GHCN-D daily snow depth
//    (SNWD, mm). From the nearest stations with a long SNWD record (at least 15 years inside 1991-2020 with data around
//    Dec 25; within 60 km and 300 m of the city's elevation, else within 100 km and 500 m, flagged "far":1):
//      P = (number of valid (year, day) pairs with SNWD >= 25 mm) / (number of valid pairs), pooled over Dec 22-28 of
//    1991-2020. Pooling a 7-day window instead of the single day cuts the small-sample noise (30 single days give a
//    standard error of up to 9 points) at the price of a little smoothing (snow cover is persistent, so the bias is small).
//    A year counts as valid when at least 4 of the 7 days have a value; at least 15 valid years are required. Values with
//    a quality flag are ignored. Whole-centimeter stations report 20 or 30 mm, never 25, so >= 25 mm means "2.5 cm or more
//    after rounding to the nearest cm". The same record gives "last" (most recent year up to 2025 in which Dec 25 itself
//    had SNWD >= 25 mm) and "cm" (median depth of those snowy Dec 25s of 1991-2025, whole cm).
//    Station choice: candidates are ordered by  km + 0.05 * max(0, |elevation difference| - 100 m) + 0.5 * (30 - years of
//    record in 1991-2020)  (a tier-1 candidate always comes before a tier-2 one). Of the first up to 3 that pass the 15-year
//    test, the one with the best  score - valid years  wins (a station 10 km farther with 30 years beats a nearer one with
//    16); the search stops at the first one with 25 or more valid years; at most 10 files are downloaded per city. A station
//    more than 25 km or 150 m away is only accepted when its mean December temperature is within 1 C of the city's (same
//    climate: Okayama must not borrow snowy Tottori across the mountains).
//    SNOW-ONLY REPORTERS: many stations (Japan, Poland, Czechia, much of Canada and Scandinavia) send a snow depth only
//    while snow is lying, so a bare day is a missing value, not a 0; read literally their record is snowy days only and P
//    comes out far too high (or the station has too few valid years). A station is treated as a snow-only reporter when its
//    Nov-Mar record of 1991-2020 has under 2% zeros; then a missing day counts as 0 in every December in which the station
//    demonstrably worked (>= 20 days of TMAX, TMIN, TAVG or PRCP) and sent at least one snow depth that winter, except
//    inside a snowy spell (>= 25 mm within 10 days before and after: a gap, not bare ground). Stations that report zeros are
//    used as they are: missing means missing. Known bias: a winter in which a snow-only station never reported at all is
//    dropped (it cannot be told from a gap), so P is slightly high for marginal climates.
//
// 3. "estimate"  (no usable snow depth station). Logistic curve  P = 1 / (1 + exp(-(a + b * T)))  where T = mean December
//    temperature in C of the nearest GHCN-D station with TMAX and TMIN: for each Dec of 1991-2020 with >= 25 days that
//    have both values, (mean TMAX + mean TMIN) / 2; then the mean over >= 15 such Decembers. A station whose TMAX/TMIN are
//    too patchy (many WMO synoptic stations, Japan) falls back to its daily mean TAVG with the same rule. a and b are fitted by
//    least squares (own Levenberg-Marquardt, below) on all cities that have a measured value (ncei or ghcn). Two optional
//    elevation terms (city minus station elevation, and the city's own elevation) are tried and kept only if they lower
//    the leave-one-out error by at least 10 percent. The result is capped to 0..95 and rounded to a whole percent. A city
//    with no temperature station either (within 150 km / 800 m) is left out and listed.
//
// DATA LICENCES
//  * NOAA NCEI U.S. Climate Normals and GHCN-D: produced by the U.S. Government, public domain, free to download, no key.
//    NCEI asks that GHCN-D be cited (Menne et al. 2012, doi:10.1175/JTECH-D-11-00103.1; doi:10.7289/V5D21VHZ) and gives no warranty.
//  * GHCN-D also contains non-U.S. station data that reached NOAA through the WMO exchange. NCEI's Comparative Climatic
//    Data page states that data exchanged under WMO Resolution 40 (Cg-XII) may carry restrictions on re-export for commercial
//    purposes outside the receiving country: "For non-U.S. locations, the data or any derived product shall not be provided to
//    other users or be used for their re-export for commercial services." The GHCN-D product page itself shows no such notice
//    today, but the dataset mixes both kinds of source. See the report that came with this script before publishing.
//  * src/cities.js comes from GeoNames cities15000, CC BY 4.0 (https://www.geonames.org): credit GeoNames.
//  * Everything is read as text and numbers only; nothing downloaded is ever executed.
// ---------------------------------------------------------------------------------------------------------------------

import fs from "node:fs";
import path from "node:path";
import os from "node:os";
import { fileURLToPath } from "node:url";
import { CITIES } from "../../src/cities.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const argv = process.argv.slice(2);
const argVal = (n, d) => { const i = argv.indexOf(n); return i >= 0 && argv[i + 1] ? argv[i + 1] : d; };
const CACHE = path.resolve(argVal("--cache", path.join(os.tmpdir(), "earthdar-xmas-clim")));
const OUT = path.resolve(argVal("--out", path.join(ROOT, "public/data/static/white-christmas.json")));
const FORCE = argv.includes("--refresh");
const PROBES = !argv.includes("--no-probes");
const TABLE = argv.includes("--table");

const UA = "earthdar-climatology/1.0 (offline climatology build; +https://earthdar.com)";
const NCEI = "https://www.ncei.noaa.gov";
const URLS = {
  stations: NCEI + "/pub/data/ghcn/daily/ghcnd-stations.txt",
  inventory: NCEI + "/pub/data/ghcn/daily/ghcnd-inventory.txt",
  listing: NCEI + "/data/normals-daily/1991-2020/access/",
  normals: (id) => `${NCEI}/data/normals-daily/1991-2020/access/${id}.csv`,
  dly: (id) => `${NCEI}/pub/data/ghcn/daily/all/${id}.dly`,
};

const Y0 = 1991, Y1 = 2020, LAST_YEAR = 2025;      // climatology period; "last white Christmas" looks up to 2025
const SNOW_MM = 25;                                 // 1 inch, as GHCN-D stores it
const MIN_YEARS = 15;
const TEMP_MATCH_C = 1.0;                           // a far snow station must match the city's December temperature this closely
const MAX_TRIES = 10;                               // station files downloaded per city and kind, at most
const t0 = Date.now();
const log = (...a) => console.error(((Date.now() - t0) / 1000).toFixed(0).padStart(5) + "s", ...a);

// ------------------------------------------------------------------------------------------------ download + cache
class Gate {
  constructor(n) { this.n = n; this.waiters = []; }
  async run(fn) {
    while (this.n <= 0) await new Promise((r) => this.waiters.push(r));
    this.n--;
    try { return await fn(); } finally { this.n++; const w = this.waiters.shift(); if (w) w(); }
  }
}
const gate = new Gate(4);                           // never more than 4 requests in flight
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const stat = { netBytes: 0, netFiles: 0, cacheFiles: 0, cacheBytes: 0, failed: 0, notFound: 0 };
const inflight = new Map();

/** Path of the cached file for url (downloaded when missing); null when the server says 404 or every retry failed. */
function fetchFile(url, rel) {
  const file = path.join(CACHE, rel);
  if (inflight.has(file)) return inflight.get(file);
  const job = (async () => {
    const miss = file + ".404";
    if (!FORCE) {                                  // with --refresh every file is fetched once per run (inflight dedupes)
      if (fs.existsSync(file) && fs.statSync(file).size > 0) { stat.cacheFiles++; stat.cacheBytes += fs.statSync(file).size; return file; }
      if (fs.existsSync(miss)) return null;
    }
    fs.mkdirSync(path.dirname(file), { recursive: true });
    return gate.run(async () => {
      for (let attempt = 1; attempt <= 5; attempt++) {
        try {
          const res = await fetch(url, { headers: { "User-Agent": UA }, signal: AbortSignal.timeout(240000) });
          if (res.status === 404) { fs.writeFileSync(miss, ""); stat.notFound++; return null; }
          if (!res.ok) throw new Error("HTTP " + res.status);
          const buf = Buffer.from(await res.arrayBuffer());
          if (!buf.length) throw new Error("empty body");
          fs.writeFileSync(file + ".part", buf);
          fs.renameSync(file + ".part", file);
          stat.netBytes += buf.length; stat.netFiles++;
          return file;
        } catch (e) {
          if (attempt === 5) { stat.failed++; log("download failed after 5 tries:", url, String(e.message || e)); return null; }
          await sleep(1500 * 2 ** (attempt - 1));
        }
      }
      return null;
    });
  })();
  inflight.set(file, job);
  return job;
}

// ------------------------------------------------------------------------------------------------ small helpers
function distKm(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * 6371.0088 * Math.asin(Math.min(1, Math.sqrt(a)));
}
const median = (a) => { const s = [...a].sort((x, y) => x - y), m = s.length >> 1; return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2; };
const mean = (a) => a.reduce((s, x) => s + x, 0) / a.length;

/** One CSV line with quoted fields (the NCEI station name contains a comma). */
function csvLine(l) {
  const o = []; let i = 0;
  while (i <= l.length) {
    if (l[i] === '"') { const j = l.indexOf('"', i + 1); o.push(l.slice(i + 1, j)); i = j + 2; }
    else { let j = l.indexOf(",", i); if (j < 0) j = l.length; o.push(l.slice(i, j)); i = j + 1; }
  }
  return o;
}

// ------------------------------------------------------------------------------------------------ index files
/** ghcnd-stations.txt, fixed width: ID 1-11, LAT 13-20, LON 22-30, ELEV 32-37, STATE 39-40, NAME 42-71. */
function parseStations(text) {
  const m = new Map();
  for (const l of text.split("\n")) {
    if (l.length < 41) continue;
    const elev = parseFloat(l.slice(31, 37));
    m.set(l.slice(0, 11), { id: l.slice(0, 11), lat: parseFloat(l.slice(12, 20)), lon: parseFloat(l.slice(21, 30)), elev: elev <= -999 ? null : elev, name: l.slice(41, 71).trim() });
  }
  return m;
}
/** ghcnd-inventory.txt: ID 1-11, LAT, LON, ELEMENT 32-35, FIRSTYEAR 37-40, LASTYEAR 42-45. Keeps SNWD, TMAX, TMIN, TAVG only. */
function parseInventory(text) {
  const el = { SNWD: new Map(), TMAX: new Map(), TMIN: new Map(), TAVG: new Map() };
  for (const l of text.split("\n")) {
    if (l.length < 45) continue;
    const e = el[l.slice(31, 35)];
    if (e) e.set(l.slice(0, 11), [+l.slice(36, 40), +l.slice(41, 45)]);
  }
  // Temperature stations: TMAX and TMIN together, or (for stations whose TMAX/TMIN are patchy, e.g. many WMO synoptic
  // stations and Japan) the daily mean TAVG. The year range kept is the one of the better of the two for 1991-2020.
  const overlap = (r) => Math.min(r[1], Y1) - Math.max(r[0], Y0) + 1;
  const temp = new Map();
  for (const [id, a] of el.TMAX) { const b = el.TMIN.get(id); if (b) temp.set(id, [Math.max(a[0], b[0]), Math.min(a[1], b[1])]); }
  for (const [id, r] of el.TAVG) { const t = temp.get(id); if (!t || overlap(r) > overlap(t)) temp.set(id, r); }
  return { snow: el.SNWD, temp };
}

// ------------------------------------------------------------------------------------------------ station data
/** GHCN-D .dly: ID 1-11, YEAR 12-15, MONTH 16-17, ELEMENT 18-21, then 31 x (VALUE 5, MFLAG 1, QFLAG 1, SFLAG 1). -9999 = missing.
 *  Kept: the Decembers 1991+ of SNWD, TMAX, TMIN, TAVG and PRCP as Float64Array(31) (NaN = missing or quality flagged), and,
 *  for SNWD in Nov-Mar of 1991-2020, how many days are exactly 0 and how many are above 0 (to recognize stations that only
 *  report snow depth while there is snow, see snowStats). */
const DEC_ELEMENTS = ["SNWD", "TMAX", "TMIN", "TAVG", "PRCP"];
function parseDly(text) {
  const dec = Object.fromEntries(DEC_ELEMENTS.map((e) => [e, new Map()]));
  let zero = 0, pos = 0, p = 0;
  const winters = new Set();                                          // winters (named by the year of their December) with any SNWD value
  while (p < text.length) {
    let e = text.indexOf("\n", p); if (e < 0) e = text.length;
    if (e - p >= 269) {
      const month = +text.slice(p + 15, p + 17), year = +text.slice(p + 11, p + 15);
      if ((month === 12 || month <= 3 || month === 11) && year >= Y0 && year <= LAST_YEAR) {
        const el = text.slice(p + 17, p + 21);
        const isDec = month === 12 && Object.hasOwn(dec, el);
        const winterSnow = el === "SNWD" && year <= Y1;
        if (isDec || winterSnow) {
          const a = isDec ? new Float64Array(31).fill(NaN) : null;
          for (let d = 0; d < 31; d++) {
            const o = p + 21 + d * 8, v = +text.slice(o, o + 5);
            if (v === -9999 || text.charCodeAt(o + 6) !== 32) continue;                                   // missing, or a quality flag is set
            if (a) a[d] = v;
            if (winterSnow) { if (v === 0) zero++; else if (v > 0) pos++; winters.add(month >= 11 ? year : year - 1); }
          }
          if (isDec) dec[el].set(year, a);
        }
      }
    }
    p = e + 1;
  }
  return { dec, zero, pos, winters };
}
const dlyCache = new Map();
function getDly(id) {
  if (!dlyCache.has(id)) dlyCache.set(id, (async () => {
    const f = await fetchFile(URLS.dly(id), `dly/${id}.dly`);
    return f ? parseDly(fs.readFileSync(f, "latin1")) : null;
  })());
  return dlyCache.get(id);
}

const validDays = (a) => { let n = 0; if (a) for (let d = 0; d < 31; d++) if (!Number.isNaN(a[d])) n++; return n; };
/** Snow statistics from the December SNWD rows. window = Dec 22-28 (day index 21..27), Dec 25 = index 24.
 *
 *  SNOW-ONLY REPORTERS. Many stations (Japan, Poland, most of the Czech and Slovak network, parts of Canada and Scandinavia...)
 *  send a snow depth only on days with snow on the ground: a snow-free day is a missing value, not a 0. Read literally, the
 *  record then holds snowy days only and any share computed from it is far too high (Sapporo would be 94% from 13 "valid" years
 *  and a bare Tokyo would have no valid year at all). Such a station is recognized by its Nov-Mar record in 1991-2020 having
 *  (almost) no 0 at all (under 2% of its days, at least 20 snowy days). For it, a missing SNWD day counts as 0 in every
 *  December in which the station demonstrably operated (at least 20 days of TMAX, TMIN, TAVG or PRCP in that month) and
 *  sent at least one snow depth somewhere in that winter (Nov-Mar; otherwise the whole element is simply absent that
 *  winter, as in Sapporo's gap years), except inside a snowy spell (see insideSpell). Stations that do report zeros are
 *  used as they are: missing means missing. */
function snowStats(dly) {
  const sn = dly.dec.SNWD, snowOnly = dly.pos >= 20 && dly.zero < 0.02 * (dly.zero + dly.pos);
  const operating = new Map();
  const isOperating = (y) => {
    if (!operating.has(y)) operating.set(y, dly.winters.has(y) && DEC_ELEMENTS.some((e) => e !== "SNWD" && validDays(dly.dec[e].get(y)) >= 20));
    return operating.get(y);
  };
  // A missing day inside a snowy spell (a value of >= 25 mm in the 10 days before AND in the 10 days after) is a gap in the
  // record, not bare ground: it stays missing instead of becoming a 0.
  const insideSpell = (a, d) => {
    if (!a) return false;
    let before = false, after = false;
    for (let k = Math.max(0, d - 10); k < d; k++) if (a[k] >= SNOW_MM) before = true;
    for (let k = d + 1; k <= Math.min(30, d + 10); k++) if (a[k] >= SNOW_MM) after = true;
    return before && after;
  };
  let filled = 0;
  const val = (y, d, count) => {
    const a = sn.get(y), v = a ? a[d] : NaN;
    if (!Number.isNaN(v)) return v;
    if (snowOnly && isOperating(y) && !insideSpell(a, d)) { if (count) filled++; return 0; }
    return NaN;
  };
  let validYears = 0, pairs = 0, hits = 0;
  for (let y = Y0; y <= Y1; y++) {
    let v = 0, h = 0, f0 = filled;
    for (let d = 21; d <= 27; d++) { const x = val(y, d, true); if (!Number.isNaN(x)) { v++; if (x >= SNOW_MM) h++; } }
    if (v >= 4) { validYears++; pairs += v; hits += h; } else filled = f0;
  }
  let day25Years = 0, day25Hits = 0;
  for (let y = Y0; y <= Y1; y++) { const x = val(y, 24, false); if (!Number.isNaN(x)) { day25Years++; if (x >= SNOW_MM) day25Hits++; } }
  let last = null; const depths = [];
  for (let y = LAST_YEAR; y >= Y0; y--) {
    const x = val(y, 24, false); if (Number.isNaN(x) || x < SNOW_MM) continue;
    if (last === null) last = y;
    depths.push(x / 10);
  }
  return { years: validYears, pairs, hits, p: pairs ? (100 * hits) / pairs : null, snowOnly, filled: pairs ? filled / pairs : 0,
    day25: day25Years ? (100 * day25Hits) / day25Years : null, day25Years, last, cm: depths.length ? Math.max(1, Math.round(median(depths))) : null };
}
/** Mean December temperature in C (tenths of C in the files): the mean over Decembers of (mean TMAX + mean TMIN) / 2, a
 *  December counting when it has >= 25 days with both values. A station whose TMAX/TMIN are too patchy for that (many WMO
 *  synoptic stations, Japan) falls back to the daily mean TAVG with the same rule (>= 25 days). TAVG and (TMAX+TMIN)/2 differ
 *  by a few tenths of a degree in December, which moves an estimate by at most a point or two. */
function tempStats(dly) {
  const ys = [];
  for (let y = Y0; y <= Y1; y++) {
    const mx = dly.dec.TMAX.get(y), mn = dly.dec.TMIN.get(y); if (!mx || !mn) continue;
    let n = 0, sx = 0, sn = 0;
    for (let d = 0; d < 31; d++) if (!Number.isNaN(mx[d]) && !Number.isNaN(mn[d])) { n++; sx += mx[d]; sn += mn[d]; }
    if (n >= 25) ys.push((sx / n + sn / n) / 2 / 10);
  }
  if (ys.length >= MIN_YEARS) return { T: mean(ys), years: ys.length, src: "tmax/tmin" };
  const ya = [];
  for (let y = Y0; y <= Y1; y++) {
    const a = dly.dec.TAVG.get(y); if (!a || validDays(a) < 25) continue;
    let s = 0, n = 0; for (let d = 0; d < 31; d++) if (!Number.isNaN(a[d])) { s += a[d]; n++; }
    ya.push(s / n / 10);
  }
  return ya.length >= MIN_YEARS ? { T: mean(ya), years: ya.length, src: "tavg" } : null;
}

// ------------------------------------------------------------------------------------------------ NCEI daily normals
/** The 12-25 value of the >= 1 inch snow depth column, from one normals CSV; null when the file has no usable value. */
async function normalsValue(id) {
  const f = await fetchFile(URLS.normals(id), `normals/${id}.csv`);
  if (!f) return null;
  const text = fs.readFileSync(f, "utf8");
  const nl = text.indexOf("\n");
  const head = csvLine(text.slice(0, nl).replace(/\r$/, ""));
  const ci = head.indexOf("DLY-SNWD-PCTALL-GE001WI");
  if (ci < 0) return null;
  const key = `"${id}","12-25"`, at = text.indexOf("\n" + key);
  if (at < 0) return null;
  const end = text.indexOf("\n", at + 1);
  const row = csvLine(text.slice(at + 1, end < 0 ? text.length : end).replace(/\r$/, ""));
  const v = parseFloat(row[ci]), years = parseInt(row[ci + 3], 10);
  if (!(v >= 0 && v <= 100) || !(years >= MIN_YEARS)) return null;
  return { p: v, years, name: row[5] };
}

// ------------------------------------------------------------------------------------------------ station choice
let stations, inv, normalsIds, normalsPool;
const TIERS_SNOW = [[60, 300], [100, 500]];
const TIERS_TEMP = [[60, 300], [100, 500], [150, 800]];

function candidates(city, pool, tiers, withOverlap) {
  const out = [], maxKm = tiers[tiers.length - 1][0];
  for (const [id, rng] of pool) {
    const s = stations.get(id); if (!s || Math.abs(s.lat - city.lat) > maxKm / 100) continue;           // 1 degree of latitude = 111 km
    const km = distKm(city.lat, city.lon, s.lat, s.lon); if (km > maxKm) continue;
    const dz = s.elev == null ? 0 : Math.abs(s.elev - city.elev);
    const tier = tiers.findIndex(([k, z]) => km <= k && dz <= z) + 1; if (!tier) continue;
    let overlap = 30;
    if (withOverlap) { overlap = Math.min(rng[1], Y1) - Math.max(rng[0], Y0) + 1; if (overlap < MIN_YEARS) continue; }
    out.push({ id, km, dz, tier, score: km + 0.05 * Math.max(0, dz - 100) + 0.5 * (30 - overlap) });
  }
  return out.sort((a, b) => a.tier - b.tier || a.score - b.score);
}
/** First candidate (in order) whose evaluate() gives a result. */
async function firstGood(list, evaluate) {
  let tries = 0;
  for (const c of list) {
    const r = await evaluate(c.id, c);
    if (r) return { ...c, res: r };
    if (++tries >= MAX_TRIES) break;
  }
  return null;
}
/** Like firstGood, but a thin record is not accepted too eagerly: of the first (at most 3) usable candidates the one with the
 *  best  score - years of valid data  wins, and the search stops as soon as one has 25 or more valid years. A station 10 km
 *  farther with 30 years beats a nearer one with 16: with 16 years a share has a standard error of about 11 points. */
async function bestRecord(list, evaluate) {
  let tries = 0, best = null, usable = 0;
  for (const c of list) {
    const r = await evaluate(c.id, c);
    if (r) {
      usable++;
      const adj = c.score - r.years;
      if (!best || adj < best.adj) best = { ...c, res: r, adj };
      if (best.res.years >= 25 || usable >= 3) break;
    }
    if (++tries >= MAX_TRIES) break;
  }
  return best;
}
const snowEval = async (id) => { const d = await getDly(id); if (!d) return null; const s = snowStats(d); return s.years >= MIN_YEARS ? s : null; };
const tempEval = async (id) => { const d = await getDly(id); return d ? tempStats(d) : null; };
const stInfo = (c) => { const s = stations.get(c.id); return { st: c.id, stName: s.name, km: c.km, far: c.tier > 1 }; };

async function resolveSnow(city) {
  if (city.cc === "US") {                                           // tier 1: NCEI Daily Normals
    const list = [];
    for (const s of normalsPool) {
      if (Math.abs(s.lat - city.lat) > 0.4) continue;
      const km = distKm(city.lat, city.lon, s.lat, s.lon); if (km > 40) continue;
      const dz = s.elev == null ? 0 : Math.abs(s.elev - city.elev); if (dz > 150) continue;     // a hill station is not the city (Boston: Blue Hill, +176 m, 37% against 20% at the airport)
      list.push({ id: s.id, km, dz, tier: 1, score: km + (s.id.startsWith("USW") ? 0 : 12) });
    }
    list.sort((a, b) => a.score - b.score);
    const g = await firstGood(list, normalsValue);
    if (g) return { m: "ncei", p: Math.round(g.res.p), pExact: g.res.p, n: 30, ...stInfo(g) };
  }
  // A snow station that is not close (over 25 km or 150 m of elevation away) must have about the same December climate as the
  // city: its mean December temperature has to be within 1 C of the city's (so Okayama does not borrow snowy Tottori across the mountains).
  const cityT = () => (city.tNearest ||= resolveTemp(city, []));
  const ev = async (id, c) => {
    const r = await snowEval(id); if (!r) return null;
    if (c.km <= 25 && c.dz <= 150) return r;
    const [ct, st] = await Promise.all([cityT(), tempEval(id)]);
    return ct && st && Math.abs(ct.T - st.T) <= TEMP_MATCH_C ? r : null;
  };
  const g = await bestRecord(candidates(city, inv.snow, TIERS_SNOW, true), ev);   // tier 2: GHCN-D snow depth
  if (g) return { m: "ghcn", p: Math.round(g.res.p), pExact: g.res.p, n: g.res.years, last: g.res.last, cm: g.res.cm, snowOnly: g.res.snowOnly, filled: g.res.filled, ...stInfo(g) };
  return null;
}
async function resolveTemp(city, preferIds) {
  for (const id of preferIds) {                                     // the snow station itself, when it has temperatures too
    if (!id || !inv.temp.has(id)) continue;
    const r = await tempEval(id);
    if (r) { const s = stations.get(id); return { st: id, stName: s.name, km: distKm(city.lat, city.lon, s.lat, s.lon), T: r.T, years: r.years, dz: s.elev == null ? 0 : city.elev - s.elev }; }
  }
  const g = await firstGood(candidates(city, inv.temp, TIERS_TEMP, true), tempEval);
  if (!g) return null;
  const s = stations.get(g.id);
  return { st: g.id, stName: s.name, km: g.km, T: g.res.T, years: g.res.years, dz: s.elev == null ? 0 : city.elev - s.elev, far: g.tier > 1 };
}

// ------------------------------------------------------------------------------------------------ logistic fit
const sigmoid = (z) => 1 / (1 + Math.exp(-z));
function solve(A, b) {                                              // Gaussian elimination with partial pivoting
  const n = b.length, M = A.map((r, i) => [...r, b[i]]);
  for (let c = 0; c < n; c++) {
    let p = c; for (let r = c + 1; r < n; r++) if (Math.abs(M[r][c]) > Math.abs(M[p][c])) p = r;
    if (Math.abs(M[p][c]) < 1e-300) return null;
    [M[c], M[p]] = [M[p], M[c]];
    for (let r = c + 1; r < n; r++) { const f = M[r][c] / M[c][c]; for (let k = c; k <= n; k++) M[r][k] -= f * M[c][k]; }
  }
  const x = new Array(n).fill(0);
  for (let r = n - 1; r >= 0; r--) { let s = M[r][n]; for (let k = r + 1; k < n; k++) s -= M[r][k] * x[k]; x[r] = s / M[r][r]; }
  return x;
}
/** Least squares fit of y ~ sigmoid(X theta), y in 0..1: Levenberg-Marquardt, several starting points, best kept. */
function fitLogistic(X, y) {
  const k = X[0].length, n = X.length;
  const sse = (th) => { let s = 0; for (let i = 0; i < n; i++) { let z = 0; for (let j = 0; j < k; j++) z += th[j] * X[i][j]; const r = y[i] - sigmoid(z); s += r * r; } return s; };
  let best = null;
  for (const b0 of [-0.15, -0.4, -0.9]) {
    let th = new Array(k).fill(0); th[1] = b0; let cur = sse(th), lam = 1e-2;
    for (let it = 0; it < 300; it++) {
      const JtJ = Array.from({ length: k }, () => new Array(k).fill(0)), Jtr = new Array(k).fill(0);
      for (let i = 0; i < n; i++) {
        let z = 0; for (let j = 0; j < k; j++) z += th[j] * X[i][j];
        const f = sigmoid(z), g = f * (1 - f), r = y[i] - f;
        for (let a = 0; a < k; a++) { Jtr[a] += g * X[i][a] * r; for (let c = 0; c < k; c++) JtJ[a][c] += g * g * X[i][a] * X[i][c]; }
      }
      let moved = false;
      for (let tries = 0; tries < 30; tries++) {
        const A = JtJ.map((row, a) => row.map((v, c) => v + (a === c ? lam * (JtJ[a][a] + 1e-9) + 1e-9 : 0)));
        const d = solve(A, Jtr);
        if (d) {
          const th2 = th.map((v, j) => v + d[j]), s2 = sse(th2);
          if (s2 < cur) { const step = Math.max(...d.map(Math.abs)); th = th2; cur = s2; lam = Math.max(lam / 3, 1e-12); moved = step > 1e-9; break; }
        }
        lam *= 4;
      }
      if (!moved) break;
    }
    if (!best || cur < best.sse) best = { theta: th, sse: cur };
  }
  return best;
}
const predictPct = (theta, x) => Math.max(0, Math.min(95, 100 * sigmoid(theta.reduce((s, t, j) => s + t * x[j], 0))));
function evalModel(rows, feat) {                                    // rows: {T, dz, elev, pExact}
  const X = rows.map(feat), y = rows.map((r) => r.pExact / 100);
  const full = fitLogistic(X, y);
  const err = rows.map((r, i) => Math.abs(predictPct(full.theta, X[i]) - r.pExact));
  const loo = rows.map((r, i) => {
    const f = fitLogistic(X.filter((_, j) => j !== i), y.filter((_, j) => j !== i));
    return Math.abs(predictPct(f.theta, X[i]) - r.pExact);
  });
  return { theta: full.theta, n: rows.length, mae: mean(err), loo: mean(loo), rmse: Math.sqrt(mean(err.map((e) => e * e))), maxErr: Math.max(...err) };
}

// ------------------------------------------------------------------------------------------------ main
async function runPool(items, worker, size = 4) {
  let i = 0, done = 0;
  await Promise.all(Array.from({ length: size }, async () => {
    while (i < items.length) { const it = items[i++]; await worker(it); if (++done % 25 === 0) log(`  ${done}/${items.length}`); }
  }));
}
function fmtP(r) { return r.p == null ? "-" : String(r.p); }

log("cache:", CACHE);
fs.mkdirSync(CACHE, { recursive: true });
const [fSt, fInv, fList] = await Promise.all([
  fetchFile(URLS.stations, "index/ghcnd-stations.txt"), fetchFile(URLS.inventory, "index/ghcnd-inventory.txt"), fetchFile(URLS.listing, "index/normals-listing.html"),
]);
if (!fSt || !fInv || !fList) throw new Error("could not get the station index files");
stations = parseStations(fs.readFileSync(fSt, "latin1"));
inv = parseInventory(fs.readFileSync(fInv, "latin1"));
normalsIds = new Set([...fs.readFileSync(fList, "utf8").matchAll(/href="([A-Z0-9]{11})\.csv"/g)].map((m) => m[1]));
normalsPool = [...normalsIds].map((id) => stations.get(id)).filter(Boolean);
log(`stations ${stations.size}, with SNWD ${inv.snow.size}, with TMAX+TMIN ${inv.temp.size}, normals files ${normalsIds.size} (${normalsPool.length} located)`);

// The city list: Northern Hemisphere, lat >= 24 (the south, and the tropics, cannot have a white Christmas).
// GeoNames has -9999 for "no elevation" (Thessaloniki in cities.js): such a city takes the elevation of the nearest station.
const stationElevNear = (c) => { let best = null; for (const s of stations.values()) { if (s.elev == null || Math.abs(s.lat - c.lat) > 0.3) continue; const d = distKm(c.lat, c.lon, s.lat, s.lon); if (!best || d < best.d) best = { d, elev: s.elev }; } return best ? best.elev : 0; };
const scope = CITIES.filter((c) => c.lat >= 24).map((c) => ({ ...c, elev: Number.isFinite(c.elev) && c.elev > -999 ? c.elev : stationElevNear(c) }));
// Probes: well-known cities that are NOT in cities.js, run through the same code to sanity-check the method (never written out).
const PROBE_LIST = [
  { slug: "buffalo", name: "Buffalo", cc: "US", lat: 42.8864, lon: -78.8784, elev: 183 },
  { slug: "anchorage", name: "Anchorage", cc: "US", lat: 61.2181, lon: -149.9003, elev: 31 },
  { slug: "moscow", name: "Moscow", cc: "RU", lat: 55.7558, lon: 37.6173, elev: 156 },
  { slug: "seoul", name: "Seoul", cc: "KR", lat: 37.5665, lon: 126.978, elev: 38 },
  { slug: "beijing", name: "Beijing", cc: "CN", lat: 39.9042, lon: 116.4074, elev: 44 },
  { slug: "zurich", name: "Zurich", cc: "CH", lat: 47.3769, lon: 8.5417, elev: 408 },
].map((c) => ({ ...c, probe: true }));
const all = scope.concat(PROBES ? PROBE_LIST : []);

// --explain <slug>: show why a city got the station it got (candidates in order, with what each one gave), then stop.
if (argVal("--explain", "")) {
  const c = all.find((x) => x.slug === argVal("--explain", ""));
  if (!c) throw new Error("no such city or probe: " + argVal("--explain", ""));
  console.log(`${c.name} ${c.lat}, ${c.lon}, ${c.elev} m`);
  for (const [label, poolMap, tiers, ev] of [["snow", inv.snow, TIERS_SNOW, snowEval], ["temperature", inv.temp, TIERS_TEMP, tempEval]]) {
    console.log(`-- ${label}: first 12 candidates`);
    for (const k of candidates(c, poolMap, tiers, true).slice(0, 12)) {
      const r = await ev(k.id), s = stations.get(k.id), d = await getDly(k.id);
      console.log(`  tier ${k.tier} ${k.id} ${s.name.slice(0, 26).padEnd(26)} ${k.km.toFixed(0).padStart(3)} km dz ${k.dz.toFixed(0).padStart(4)} m score ${k.score.toFixed(1).padStart(5)}  ->`, r ? JSON.stringify(r) : "unusable " + (d ? JSON.stringify(label === "snow" ? snowStats(d) : tempStats(d)) : "no file"));
    }
  }
  process.exit(0);
}
log(`${scope.length} cities in scope (${CITIES.length - scope.length} skipped: south of 24 N)` + (PROBES ? ` + ${PROBE_LIST.length} probes` : ""));

// 1 + 2: measured values (ncei, then ghcn)
log("stage 1/3: snow depth (NCEI normals, GHCN-D)");
await runPool(all, async (c) => { c.snow = await resolveSnow(c); });
// 3: temperature for every city (training data for measured cities, the predictor for the rest)
log("stage 2/3: December temperature");
await runPool(all, async (c) => { c.temp = await resolveTemp(c, [c.snow?.st]); });

// the fit
log("stage 3/3: fit and estimates");
const training = all.filter((c) => !c.probe && c.snow && c.temp).map((c) => ({ c, T: c.temp.T, dz: c.temp.dz / 1000, elev: c.elev / 1000, pExact: c.snow.pExact }));
const models = [
  { name: "T", feat: (r) => [1, r.T] },
  { name: "T + elevation difference", feat: (r) => [1, r.T, r.dz] },
  { name: "T + city elevation", feat: (r) => [1, r.T, r.elev] },
].map((m) => ({ ...m, ...evalModel(training, m.feat) }));
let model = models[0];
for (const m of models.slice(1)) if (m.loo < 0.9 * models[0].loo && m.loo < model.loo) model = m;
for (const c of all) {
  if (c.snow || !c.temp) continue;
  const x = model.feat({ T: c.temp.T, dz: c.temp.dz / 1000, elev: c.elev / 1000 });
  const p = predictPct(model.theta, x);
  c.est = { m: "estimate", p: Math.round(p), pExact: p, n: c.temp.years, st: c.temp.st, stName: c.temp.stName, km: c.temp.km };
}

// ------------------------------------------------------------------------------------------------ cross-check
// NCEI's official number against our own GHCN-D computation at the SAME station (7-day pooled window, and Dec 25 alone).
const XCHECK_SLUGS = ["new-york-city", "boston", "chicago", "minneapolis", "denver", "detroit", "seattle"];
const XCHECK_EXTRA = [["buffalo"], ["anchorage"]];
const cross = [];
for (const slug of XCHECK_SLUGS) { const c = all.find((x) => x.slug === slug); if (c?.snow?.m === "ncei") cross.push({ label: c.name, id: c.snow.st, ncei: c.snow.pExact }); }
for (const [slug] of XCHECK_EXTRA) { const c = all.find((x) => x.slug === slug); if (c?.snow?.m === "ncei") cross.push({ label: c.name + " (probe)", id: c.snow.st, ncei: c.snow.pExact }); }
for (const x of cross) {
  const d = await getDly(x.id); x.g = d ? snowStats(d) : null;
}

// ------------------------------------------------------------------------------------------------ output
const rows = [], left = [];
for (const c of scope) {
  const r = c.snow || c.est;
  if (!r) { left.push(c); continue; }
  const o = { id: c.slug, name: c.name, cc: c.cc, region: c.region || "", lat: +c.lat.toFixed(2), lon: +c.lon.toFixed(2), elev: Math.round(c.elev), pop: c.pop,
    p: r.p, m: r.m, st: r.st, stName: r.stName, km: Math.round(r.km), n: r.n };
  if (r.m === "ghcn") { if (r.last != null) o.last = r.last; if (r.cm != null) o.cm = r.cm; }
  if (r.far && r.m === "ghcn") o.far = 1;
  rows.push(o);
}
rows.sort((a, b) => b.pop - a.pop);
const f2 = (x, d = 3) => (x < 0 ? "-" : "") + Math.abs(x).toFixed(d);
const termText = model.theta.length === 2 ? "" : model === models[1] ? " + c*(city minus station elevation in km)" : " + c*(city elevation in km)";
const coef = model.theta.map((v) => f2(v)).join(", ");
const nm = rows.filter((r) => r.m === "ncei").length, gm = rows.filter((r) => r.m === "ghcn").length, em = rows.filter((r) => r.m === "estimate").length;
const doc = {
  generated: new Date().toISOString().slice(0, 10),
  definition: "Snow depth of 1 inch (2.5 cm) or more on the ground on Dec 25",
  period: "1991-2020",
  notes: {
    ncei: "Percent of years 1991-2020 with at least 1 inch of snow on the ground on Dec 25, taken as published from NOAA NCEI's U.S. Climate Normals (column DLY-SNWD-PCTALL-GE001WI, day 12-25) at the nearest station within 40 km.",
    ghcn: "Share of days between Dec 22 and Dec 28 of 1991-2020 with 25 mm or more of snow on the ground at the nearest NOAA GHCN-Daily station with at least 15 years of snow depth data (within 60 km and 300 m of elevation, or up to 100 km and 500 m with a similar December temperature where far is 1); a missing day at a station that only reports snow while it lies counts as bare ground; last is the latest year up to 2025 with snow on Dec 25 itself and cm the median depth on such days.",
    estimate: `Logistic curve p = 1/(1+exp(-(a + b*T${termText}))) on the mean December temperature T in C (1991-2020, nearest GHCN-Daily station with TMAX and TMIN), fitted by least squares on ${model.n} cities with measured values (${["a", "b", "c"].slice(0, model.theta.length).join(", ")} = ${coef}); mean absolute error ${model.mae.toFixed(1)} points, leave-one-out ${model.loo.toFixed(1)} points; capped at 95.`,
  },
  sources: [
    { name: "NOAA NCEI U.S. Climate Normals 1991-2020, daily normals", url: "https://www.ncei.noaa.gov/products/land-based-station/us-climate-normals", license: "Public domain (U.S. Government work)" },
    { name: "NOAA NCEI Global Historical Climatology Network - Daily (GHCN-D), version 3 (Menne et al. 2012, doi:10.1175/JTECH-D-11-00103.1)", url: "https://www.ncei.noaa.gov/products/land-based-station/global-historical-climatology-network-daily", license: "Public domain (U.S. Government work); non-U.S. station data reached NOAA through the WMO exchange and may carry WMO Resolution 40 conditions on commercial re-export" },
    { name: "GeoNames cities15000", url: "https://www.geonames.org", license: "CC BY 4.0" },
  ],
  cities: rows,
};
const json = JSON.stringify(doc);
fs.mkdirSync(path.dirname(OUT), { recursive: true });
fs.writeFileSync(OUT, json);

// ------------------------------------------------------------------------------------------------ report (stdout)
const out = (...a) => console.log(...a);
out(`\nwrote ${path.relative(ROOT, OUT)}: ${rows.length} cities, ${(json.length / 1024).toFixed(1)} KB`);
const byCc = {};
for (const r of rows) { const o = (byCc[r.cc] ||= { ncei: 0, ghcn: 0, estimate: 0 }); o[r.m]++; }
out(`\ncoverage: ncei ${nm}, ghcn ${gm}, estimate ${em}, left out ${left.length} (of ${scope.length} in scope; ${CITIES.length - scope.length} south of 24 N skipped)`);
out("by country (ncei/ghcn/estimate):  " + Object.entries(byCc).sort((a, b) => (b[1].ncei + b[1].ghcn + b[1].estimate) - (a[1].ncei + a[1].ghcn + a[1].estimate)).map(([k, o]) => `${k} ${o.ncei}/${o.ghcn}/${o.estimate}`).join("  "));
const soCities = scope.filter((c) => c.snow?.snowOnly);
out(`snow-only reporting stations (missing = no snow, see snowStats): ${soCities.length} cities, share of days filled with 0 averages ${soCities.length ? (100 * mean(soCities.map((c) => c.snow.filled))).toFixed(0) : 0}%`);
out(`far (relaxed to 100 km / 500 m): ${rows.filter((r) => r.far).map((r) => r.id).join(", ") || "none"}`);
if (left.length) out("left out (no snow depth and no temperature station): " + left.map((c) => `${c.name} (${c.cc})`).join(", "));
out("\nestimate fit, chosen model: " + model.name);
for (const m of models) out(`  ${m.name.padEnd(26)} n ${m.n}  coef [${m.theta.map((v) => f2(v)).join(", ")}]  MAE ${m.mae.toFixed(2)}  RMSE ${m.rmse.toFixed(2)}  max ${m.maxErr.toFixed(1)}  leave-one-out MAE ${m.loo.toFixed(2)}`);
{ // optimizer check: no point of a small grid around the fitted coefficients may have a lower squared error
  const X = training.map(model.feat), y = training.map((r) => r.pExact / 100), sse = (th) => X.reduce((s, x, i) => s + (y[i] - sigmoid(th.reduce((z, t, j) => z + t * x[j], 0))) ** 2, 0);
  const base = sse(model.theta); let better = 0;
  const walk = (i, th) => { if (i === th.length) { if (sse(th) < base - 1e-9) better++; return; } for (const d of [-0.04, -0.02, 0, 0.02, 0.04]) walk(i + 1, th.map((v, j) => (j === i ? v + d : v))); };
  walk(0, model.theta);
  out(`optimizer check: ${better === 0 ? "no better point on a 5^k grid around the fit" : "WARNING " + better + " better grid points"}`);
}
const resid = training.map((r) => ({ name: r.c.name, cc: r.c.cc, m: r.c.snow.m, T: r.T, p: r.pExact, fit: predictPct(model.theta, model.feat(r)) })).sort((a, b) => Math.abs(b.fit - b.p) - Math.abs(a.fit - a.p));
out("largest fit residuals (city, method, T, measured/fitted): " + resid.slice(0, 8).map((r) => `${r.name} ${r.cc} ${r.m} ${r.T.toFixed(1)}C ${r.p.toFixed(0)}/${r.fit.toFixed(0)}`).join("; "));
out("\ncross-check at the NCEI station (percent): NCEI official | GHCN-D 7-day pooled (years) | GHCN-D Dec 25 only (years) | diff pooled - NCEI");
for (const x of cross) out(`  ${x.label.padEnd(22)} ${x.id}  ${x.ncei.toFixed(1).padStart(5)} | ${x.g ? x.g.p.toFixed(1).padStart(5) + " (" + x.g.years + ")" : "no data"} | ${x.g && x.g.day25 != null ? x.g.day25.toFixed(1).padStart(5) + " (" + x.g.day25Years + ")" : "-"} | ${x.g ? (x.g.p - x.ncei >= 0 ? "+" : "") + (x.g.p - x.ncei).toFixed(1) : "-"}`);
if (cross.length) { const dd = cross.filter((x) => x.g).map((x) => Math.abs(x.g.p - x.ncei)); out(`  mean absolute difference ${mean(dd).toFixed(1)} points, largest ${Math.max(...dd).toFixed(1)}`); }

// sanity table; ranges are my rough expectations, not official numbers
const EXPECT = {
  "new-york-city": [8, 20, "NOAA about 12-15"], boston: [12, 30, "about 20"], chicago: [30, 50, "about 40"], minneapolis: [62, 82, "70-75"], denver: [12, 30, "about 20"],
  seattle: [0, 8, "about 3"], detroit: [40, 60, "about 50"], buffalo: [45, 70, "50-60"], anchorage: [75, 95, "80-90"],
  toronto: [20, 55, "rough"], montreal: [50, 85, "rough"], ottawa: [55, 90, "rough"], winnipeg: [80, 100, "rough"], calgary: [40, 75, "rough"], vancouver: [0, 10, "<10"],
  moscow: [70, 100, ">=70"], helsinki: [50, 100, ">=50"], stockholm: [20, 70, "rough"], oslo: [40, 90, "rough"], berlin: [5, 35, "rough"], london: [0, 10, "<10"],
  paris: [0, 10, "rough"], zurich: [10, 45, "rough"], munich: [25, 70, "rough"], vienna: [10, 45, "rough"], prague: [15, 50, "rough"], warsaw: [25, 70, "rough"],
  sapporo: [80, 100, "rough"], seoul: [5, 35, "rough"], beijing: [0, 15, "rough"],
};
out("\nsanity table: city | p | method | station (km) | years | expected range | flag");
const missing = [];
for (const [slug, [lo, hi, note]] of Object.entries(EXPECT)) {
  const c = all.find((x) => x.slug === slug);
  if (!c) { missing.push(slug); continue; }
  const r = c.snow || c.est;
  if (!r) { out(`  ${c.name.padEnd(14)} no result`); continue; }
  const flag = r.p < lo || r.p > hi ? "  <-- CHECK" : "";
  out(`  ${(c.name + (c.probe ? "*" : "")).padEnd(14)} ${String(r.p).padStart(3)}%  ${r.m.padEnd(8)} ${r.stName.slice(0, 28).padEnd(28)} ${String(Math.round(r.km)).padStart(3)} km  ${String(r.n).padStart(2)} y  ${lo}-${hi} (${note})${r.far ? " far" : ""}${flag}`);
}
out("  (* = not in cities.js, computed with the same code only as a check; not in the output file)" + (missing.length ? `; not in cities.js and not probed: ${missing.join(", ")}` : ""));

if (TABLE) { out("\nall cities:"); for (const r of rows) out(`  ${r.id.padEnd(22)} ${r.cc} ${String(r.p).padStart(3)}% ${r.m.padEnd(8)} ${r.st} ${r.stName.slice(0, 26).padEnd(26)} ${String(r.km).padStart(3)} km n ${r.n}${r.last ? " last " + r.last : ""}${r.cm ? " cm " + r.cm : ""}${r.far ? " far" : ""}`); }
const mb = (b) => (b / 1048576).toFixed(0) + " MB";
out(`\nruntime ${((Date.now() - t0) / 1000).toFixed(0)} s; downloaded ${stat.netFiles} files, ${mb(stat.netBytes)} this run (cache hits ${stat.cacheFiles} files, ${mb(stat.cacheBytes)}); not found ${stat.notFound}, failed ${stat.failed}`);
