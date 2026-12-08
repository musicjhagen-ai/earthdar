// Five US-state statistics as one small static file: public/data/static/state-stats.json (one block per metric, 50 states + DC)
//   gas-prices-state       EIA Gasoline and Diesel Fuel Update, weekly retail regular gasoline (public domain): the nine states EIA prices itself,
//                          every other state carries its EIA region (PADD sub-region) average and is marked as such (no state-level public-domain source exists)
//   min-wage-state         US Department of Labor, State Minimum Wage Laws table (public domain), plus the 2024 rate from DOL's history table
//   cost-of-living-state   BEA Regional Price Parities by state, all items (public domain), latest year, plus the housing index
//   property-tax-state     Census ACS 5-year, B25103 (median real estate taxes paid) / B25077 (median home value) (public domain)
//   rent-state             Census ACS 5-year, B25064 median gross rent (public domain)
// The ACS comes from the Census table-based summary files (the keyless API now asks for a key).
// Downloads are cached outside the repo (EARTHDAR_CACHE or ~/.cache/earthdar-statestats); weekly and yearly sources are re-fetched when the cache is older
// than its limit, and the stale copy is used when a download fails. Re-run any time:
//   node pipeline/static/build-state-stats.mjs            (--refresh: ignore the cache)

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.join(root, "public/data/static/state-stats.json");
const cache = process.env.EARTHDAR_CACHE || path.join(os.homedir(), ".cache", "earthdar-statestats");
const REFRESH = process.argv.includes("--refresh");
fs.mkdirSync(cache, { recursive: true });
async function cached(name, url, maxHours) {
  const f = path.join(cache, name);
  const fresh = fs.existsSync(f) && !REFRESH && (Date.now() - fs.statSync(f).mtimeMs) / 3.6e6 < maxHours;
  if (!fresh) {
    try {
      const r = await fetch(url, { headers: { "User-Agent": "earthdar-build/1.0" } });
      if (!r.ok) throw new Error(url + " " + r.status);
      const b = Buffer.from(await r.arrayBuffer());
      if (b.length < 500) throw new Error(url + " is empty");
      fs.writeFileSync(f, b);
    } catch (e) {
      if (!fs.existsSync(f)) throw e;
      console.warn("download failed, using the cached copy of " + name + ": " + e.message);
    }
  }
  return fs.readFileSync(f);
}
const today = new Date().toISOString().slice(0, 10);

/* ---------- the 50 states and DC: FIPS, abbreviation, name ---------- */
const S = `01 AL Alabama|02 AK Alaska|04 AZ Arizona|05 AR Arkansas|06 CA California|08 CO Colorado|09 CT Connecticut|10 DE Delaware|11 DC District of Columbia|12 FL Florida|13 GA Georgia|15 HI Hawaii|16 ID Idaho|17 IL Illinois|18 IN Indiana|19 IA Iowa|20 KS Kansas|21 KY Kentucky|22 LA Louisiana|23 ME Maine|24 MD Maryland|25 MA Massachusetts|26 MI Michigan|27 MN Minnesota|28 MS Mississippi|29 MO Missouri|30 MT Montana|31 NE Nebraska|32 NV Nevada|33 NH New Hampshire|34 NJ New Jersey|35 NM New Mexico|36 NY New York|37 NC North Carolina|38 ND North Dakota|39 OH Ohio|40 OK Oklahoma|41 OR Oregon|42 PA Pennsylvania|44 RI Rhode Island|45 SC South Carolina|46 SD South Dakota|47 TN Tennessee|48 TX Texas|49 UT Utah|50 VT Vermont|51 VA Virginia|53 WA Washington|54 WV West Virginia|55 WI Wisconsin|56 WY Wyoming`;
const STATES = S.split("|").map((x) => { const [fips, ab, ...n] = x.split(" "); return { fips, ab, n: n.join(" ") }; });
const ABS = STATES.map((s) => s.ab);
const byFips = Object.fromEntries(STATES.map((s) => [s.fips, s]));
const byName = Object.fromEntries(STATES.map((s) => [s.n.toLowerCase(), s]));
if (STATES.length !== 51) throw new Error("51 states expected");
const blank = () => Object.fromEntries(ABS.map((a) => [a, null]));
const round = (x, d) => Math.round(x * 10 ** d) / 10 ** d;
const text = (h) => h.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<[^>]+>/g, " ").replace(/&amp;/g, "&").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

/* ================= 1. Gas prices (EIA) ================= */
async function gas() {
  const h = (await cached("eia-gasdiesel.html", "https://www.eia.gov/petroleum/gasdiesel/", 20)).toString("utf8");
  const a = h.indexOf("U.S. Regular Gasoline Prices"), b = h.indexOf("U.S. On-Highway Diesel", a);
  if (a < 0 || b < 0) throw new Error("EIA page layout changed (gasoline table not found)");
  const rows = [...h.slice(a, b).matchAll(/<tr[\s\S]*?<\/tr>/gi)].map((m) => [...m[0].matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gi)].map((c) => text(c[1]))).filter((r) => r.length);
  const dateRow = rows.find((r) => r.filter((c) => /^\d\d\/\d\d\/\d\d$/.test(c)).length >= 3);
  if (!dateRow) throw new Error("EIA dates not found");
  const ds = dateRow.filter((c) => /^\d\d\/\d\d\/\d\d$/.test(c)), last = ds[ds.length - 1];
  const [mm, dd, yy] = last.split("/"), date = "20" + yy + "-" + mm + "-" + dd;
  const rel = (h.match(/Gasoline Release Date:[\s\S]{0,200}?([A-Z][a-z]+ \d{1,2}, \d{4})/) || [])[1] || null;
  const area = {};
  for (const r of rows) {
    if (r.length !== 7 || r.slice(1).some((c) => !/^-?\d+(\.\d+)?$/.test(c))) continue;
    const n = r.slice(1).map(Number), tag = (r[0].match(/PADD[0-9A-C]*/) || [""])[0];
    const k = /less California/.test(r[0]) ? "PADD5xCA" : tag || r[0];
    if (!area[k]) area[k] = { name: r[0], v: n[2], wk: n[5], yr: n[4] };   // three weekly prices, then changes from 2 years, 1 year, 1 week ago
  }
  const stateNames = ["California", "Colorado", "Florida", "Massachusetts", "Minnesota", "New York", "Ohio", "Texas", "Washington"];
  const own = {};
  for (const n of stateNames) { const s = byName[n.toLowerCase()]; if (!area[n]) throw new Error("EIA state row missing: " + n); own[s.ab] = area[n]; }
  /* EIA's regions (PADD sub-regions), by the standard definition */
  const REG = {
    PADD1A: "CT ME MA NH RI VT", PADD1B: "DE DC MD NJ NY PA", PADD1C: "FL GA NC SC VA WV",
    PADD2: "IL IN IA KS KY MI MN MO NE ND OH OK SD TN WI", PADD3: "AL AR LA MS NM TX", PADD4: "CO ID MT UT WY", PADD5xCA: "AK AZ HI NV OR WA",
  };
  const REGNAME = { PADD1A: "New England (PADD 1A)", PADD1B: "Central Atlantic (PADD 1B)", PADD1C: "Lower Atlantic (PADD 1C)", PADD2: "Midwest (PADD 2)", PADD3: "Gulf Coast (PADD 3)", PADD4: "Rocky Mountain (PADD 4)", PADD5xCA: "West Coast less California (PADD 5)" };
  const regOf = {};
  for (const [k, v] of Object.entries(REG)) for (const ab of v.split(" ")) regOf[ab] = k;
  if (ABS.some((a) => !own[a] && !regOf[a])) throw new Error("region table does not cover the 51");
  const d = blank();
  for (const ab of ABS) {
    if (own[ab]) d[ab] = { v: own[ab].v, wk: own[ab].wk, yr: own[ab].yr, s: 1 };
    else { const r = area[regOf[ab]]; if (!r) throw new Error("EIA region missing: " + regOf[ab]); d[ab] = { v: r.v, wk: r.wk, yr: r.yr, s: 0, reg: REGNAME[regOf[ab]] }; }
  }
  const us = area["U.S."];
  if (!us) throw new Error("EIA US row missing");
  return {
    id: "gas-prices-state", name: "Gas Prices by State", unit: "$ per gallon", metric: "Regular gasoline, retail, all taxes included",
    source: "U.S. Energy Information Administration, Gasoline and Diesel Fuel Update", url: "https://www.eia.gov/petroleum/gasdiesel/", license: "Public domain (US government)",
    dataYear: +date.slice(0, 4), dataDate: date, released: rel, retrieved: today,
    note: "EIA prices nine states itself; every other state shows the average of its EIA region, marked as such. Weekly, Monday prices.",
    us: { v: us.v, wk: us.wk, yr: us.yr }, d,
  };
}

/* ================= 2. Minimum wage (DOL) ================= */
async function minwage() {
  const cur = (await cached("dol-state-minwage.html", "https://www.dol.gov/agencies/whd/minimum-wage/state", 24 * 3)).toString("utf8");
  const hist = (await cached("dol-minwage-history.html", "https://www.dol.gov/agencies/whd/state/minimum-wage/history", 24 * 30)).toString("utf8");
  const m = cur.match(/vMinStateData = (\[[\s\S]*?\]);/);
  if (!m) throw new Error("DOL page layout changed (vMinStateData not found)");
  const rowsJs = [...m[1].matchAll(/\{\s*State:\s*"([A-Z]+)",\s*Wage:\s*"([^"]*)",\s*Type:\s*"([^"]*)"/g)].map((x) => ({ ab: x[1] === "WDC" ? "DC" : x[1], wage: x[2] ? +x[2].replace(/[$,]/g, "") : null, type: x[3] }));
  const upd = (text(cur).match(/Updated ([A-Z][a-z]+ \d{1,2}, \d{4})/) || [])[1] || null;
  const FED = 7.25;
  const fed = (text(cur).match(/current Federal minimum wage of \$([0-9.]+)/) || [])[1];
  if (+fed !== FED) throw new Error("federal minimum wage on the DOL page is " + fed + ", not 7.25: update FED");
  /* the 2024 column of the history table (the last table, 2020 to 2024) */
  const t = hist.slice(hist.lastIndexOf("<table"));
  const h24 = {};
  for (const r of [...t.matchAll(/<tr[\s\S]*?<\/tr>/gi)]) {
    const c = [...r[0].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) => text(x[1]));
    if (c.length < 6) continue;
    const s = byName[c[0].toLowerCase()]; if (!s) continue;
    const v = c[c.length - 1].match(/^\$?(\d+\.\d+)/);
    h24[s.ab] = v ? +v[1] : null;
  }
  const d = blank();
  for (const ab of ABS) {
    const r = rowsJs.find((x) => x.ab === ab);
    if (!r) throw new Error("DOL row missing: " + ab);
    const state = r.wage;                          // null: no state law
    const eff = Math.max(state == null ? FED : state, FED);
    d[ab] = { v: eff, st: state, f: state == null || state <= FED ? (state == null ? "none" : state < FED ? "lower" : "same") : "higher", y24: h24[ab] ?? null };
  }
  return {
    id: "min-wage-state", name: "Minimum Wage by State", unit: "$ per hour", metric: "Minimum wage that applies (the higher of the state and the federal rate)",
    source: "U.S. Department of Labor, Wage and Hour Division, State Minimum Wage Laws (and its history table)", url: "https://www.dol.gov/agencies/whd/minimum-wage/state", license: "Public domain (US government)",
    dataYear: upd ? +upd.slice(-4) : +today.slice(0, 4), dataDate: upd, retrieved: today,
    note: "Federal rate $7.25. A state below it, or with no state law, shows the federal rate. Rates in effect on the date DOL last updated its table; the 2024 rate is from DOL's history table.",
    federal: FED, d,
  };
}

/* ================= ACS and BEA helpers ================= */
function acsTable(name, url) {
  return cached("acs5-" + name, url, 24 * 60).then((b) => {
    const lines = b.toString("utf8").split(/\r?\n/), head = lines[0].split("|"), res = {};
    for (const l of lines.slice(1)) {
      if (!l.startsWith("0400000US")) continue;
      const s = byFips[l.slice(9, 11)]; if (!s) continue;
      const c = l.split("|"), o = {};
      head.forEach((k, i) => { if (i) o[k] = c[i] === "" || /^[-*]/.test(c[i]) ? null : +c[i]; });
      res[s.ab] = o;
    }
    return res;
  });
}
const ACS_YEAR = 2024;
const acsUrl = (t) => "https://www2.census.gov/programs-surveys/acs/summary_file/" + ACS_YEAR + "/table-based-SF/data/5YRData/acsdt5y" + ACS_YEAR + "-" + t + ".dat";
const ACS_SRC = "U.S. Census Bureau, American Community Survey 5-year estimates " + (ACS_YEAR - 4) + "-" + ACS_YEAR;

async function rent() {
  const t = await acsTable("b25064.dat", acsUrl("b25064")), d = blank();
  for (const ab of ABS) { const r = t[ab]; if (!r || r.B25064_E001 == null) throw new Error("rent missing " + ab); d[ab] = { v: r.B25064_E001, moe: r.B25064_M001 }; }
  const us = await acsUS("b25064.dat", "B25064_E001");
  return {
    id: "rent-state", name: "Rent by State", unit: "$ per month", metric: "Median gross rent (rent plus utilities)",
    source: ACS_SRC + ", table B25064", url: "https://data.census.gov/table/ACSDT5Y" + ACS_YEAR + ".B25064", license: "Public domain (US government)",
    dataYear: ACS_YEAR, dataDate: null, retrieved: today, note: "Survey estimates with a margin of error.", us: { v: us }, d,
  };
}
async function acsUS(file, col) {
  const l = fs.readFileSync(path.join(cache, "acs5-" + file), "utf8").split(/\r?\n/), head = l[0].split("|"), r = l.find((x) => x.startsWith("0100000US|"));
  return +r.split("|")[head.indexOf(col)];
}
async function proptax() {
  const tax = await acsTable("b25103.dat", acsUrl("b25103")), val = await acsTable("b25077.dat", acsUrl("b25077")), d = blank();
  for (const ab of ABS) {
    const a = tax[ab], b = val[ab];
    if (!a || !b || a.B25103_E001 == null || b.B25077_E001 == null) throw new Error("property tax data missing " + ab);
    d[ab] = { v: round((a.B25103_E001 / b.B25077_E001) * 100, 3), tax: a.B25103_E001, home: b.B25077_E001 };
  }
  const ut = await acsUS("b25103.dat", "B25103_E001"), uh = await acsUS("b25077.dat", "B25077_E001");
  return {
    id: "property-tax-state", name: "Property Tax Rates by State", unit: "% of home value", metric: "Effective property tax rate: median real estate taxes paid divided by median home value",
    source: ACS_SRC + ", tables B25103 and B25077", url: "https://data.census.gov/table/ACSDT5Y" + ACS_YEAR + ".B25103", license: "Public domain (US government)",
    dataYear: ACS_YEAR, dataDate: null, retrieved: today, note: "Owner-occupied homes. A ratio of two medians, so it is an approximation of what a typical owner pays.",
    us: { v: round((ut / uh) * 100, 3), tax: ut, home: uh }, d,
  };
}

/* a minimal zip reader (deflate or stored) so no archive tool is needed */
function unzipOne(buf, want) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a zip");
  let p = buf.readUInt32LE(e + 16);
  const n = buf.readUInt16LE(e + 10);
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lh = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nl);
    if (want.test(name)) {
      const ln = buf.readUInt16LE(lh + 26), lx = buf.readUInt16LE(lh + 28), ds = lh + 30 + ln + lx, raw = buf.subarray(ds, ds + csize);
      return (method === 0 ? raw : zlib.inflateRawSync(raw)).toString("utf8");
    }
    p += 46 + nl + xl + cl;
  }
  throw new Error("file not in zip: " + want);
}

/* ================= 3. Cost of living (BEA RPP) ================= */
async function costofliving() {
  const zip = await cached("bea-sarpp.zip", "https://apps.bea.gov/regional/zip/SARPP.zip", 24 * 30);
  const csv = unzipOne(zip, /SARPP_STATE_[0-9_]+\.csv$/);
  const lines = csv.split(/\r?\n/), head = lines[0].split(",").map((x) => x.trim());
  const years = head.filter((x) => /^\d{4}$/.test(x)).map(Number), ly = Math.max(...years), col = head.indexOf(String(ly));
  const d = blank(); let us = null;
  for (const l of lines.slice(1)) {
    const c = l.match(/("[^"]*"|[^,]*)(,|$)/g); if (!l.trim()) continue;
    const f = l.split(",").map((x) => x.trim().replace(/^"|"$/g, ""));
    const line = +f[4], v = parseFloat(f[col]);
    if (f[0] === "00000" && line === 1) us = v;
    const s = byFips[f[0].slice(0, 2)]; if (!s || f[0].slice(2) !== "000" || isNaN(v)) continue;
    if (line === 1) d[s.ab] = Object.assign(d[s.ab] || {}, { v: round(v, 1) });
    if (line === 3) d[s.ab] = Object.assign(d[s.ab] || {}, { h: round(v, 1) });
    void c;
  }
  for (const ab of ABS) if (!d[ab] || d[ab].v == null || d[ab].h == null) throw new Error("BEA data missing " + ab);
  if (us !== 100) throw new Error("US index is not 100: " + us);
  return {
    id: "cost-of-living-state", name: "Cost of Living by State", unit: "index, US = 100", metric: "Regional price parity, all items (what the same basket costs, US average = 100)",
    source: "U.S. Bureau of Economic Analysis, Regional Price Parities by state (table SARPP)", url: "https://www.bea.gov/data/prices-inflation/regional-price-parities-state-and-metro-area", license: "Public domain (US government)",
    dataYear: ly, dataDate: null, retrieved: today, note: "The housing index is the RPP for housing services.", us: { v: 100 }, d,
  };
}

/* ================= build ================= */
const metrics = {};
const jobs = [["gas-prices-state", gas], ["min-wage-state", minwage], ["cost-of-living-state", costofliving], ["property-tax-state", proptax], ["rent-state", rent]];
for (const [id, fn] of jobs) {
  try { metrics[id] = await fn(); console.log("ok  " + id + " (" + (metrics[id].dataDate || metrics[id].dataYear) + ")"); } catch (e) { console.error("FAIL " + id + ": " + e.message); process.exitCode = 1; }
}
const file = { attribution: "EIA, US Department of Labor, BEA and US Census Bureau (all public domain)", built: today, states: Object.fromEntries(STATES.map((s) => [s.ab, s.n])), metrics };
if (process.exitCode) { console.error("not written: fix the failures above (an old file stays in place)"); process.exit(1); }
fs.writeFileSync(out, JSON.stringify(file));
console.log("wrote " + path.relative(root, out) + " (" + (fs.statSync(out).size / 1024).toFixed(1) + " KB)");
