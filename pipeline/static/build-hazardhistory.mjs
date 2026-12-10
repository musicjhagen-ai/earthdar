// Tornado history (1950 to the latest full year) and the storm reports archive of that year, from the NOAA Storm Prediction Center severe weather database
//   https://www.spc.noaa.gov/wcm/#data   (NOAA / NWS web content is in the public domain: https://www.weather.gov/disclaimer)
//   <FIRST>-<YEAR>_actual_tornadoes.csv   one row per tornado (state segments of a multi-state track joined), start and end point, rating, length, width, injuries, deaths
//   <YEAR>_torn.csv, <YEAR>_hail.csv, <YEAR>_wind.csv   the raw reports of the year (tornado rows: only whole tracks, sg 1 and -9)
// -> public/data/static/tornado-history-<decade>s.json  { credit, built, years, fields, states, rows }   rows are arrays of numbers (coordinates in hundredths of a degree)
//    tornado fields: [ymd, mag, slat, slon, dlat, dlon, len10 (tenths of a mile), wid (yards), inj, fat, state]; mag -9 = not rated; dlat/dlon = end minus start (0, 0 = no end point)
//    storm-reports-<YEAR>-<tornado|hail|wind>.json  fields: [ymd, hhmm, lat, lon, mag, inj, fat, state, measured]; mag = EF (tornado), hundredths of an inch (hail), knots (wind; 0 = not given)
//   node pipeline/static/build-hazardhistory.mjs [year]      tornado history to <year> plus that year's storm reports (default 2025)
//   node pipeline/static/build-hazardhistory.mjs --reports 2015-2024    ONLY the storm reports of those years (the tornado history files are not touched); a single year works too
//   Either way storm-reports-years.json { years: [...] } (every year that has its three files) is rewritten: the Year picker of the storm reports map reads it.
//   (downloads are cached in ~/.cache/earthdar-build/hazard; delete the folder to refresh)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cache = path.join(os.homedir(), ".cache", "earthdar-build", "hazard");
fs.mkdirSync(cache, { recursive: true });
const ri = process.argv.indexOf("--reports");
const REPORTS_ONLY = ri > 0;
const RANGE = REPORTS_ONLY ? String(process.argv[ri + 1]).split("-").map(Number) : null;
const YEAR = REPORTS_ONLY ? RANGE[RANGE.length - 1] : Number(process.argv[2] || 2025);
const YEARS = REPORTS_ONLY ? Array.from({ length: YEAR - RANGE[0] + 1 }, (_, k) => RANGE[0] + k) : [YEAR];
const BASE = "https://www.spc.noaa.gov/wcm/data/";
const out = path.join(root, "public/data/static");
async function get(name) {
  const f = path.join(cache, name);
  if (!fs.existsSync(f)) { const r = await fetch(BASE + name); if (!r.ok) throw new Error(name + " " + r.status); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); }
  return fs.readFileSync(f, "utf8");
}
// the files hold no quoted fields
function csv(text) {
  const lines = text.split(/\r?\n/).filter(Boolean), head = lines[0].split(",");
  return lines.slice(1).map((l) => { const c = l.split(","), o = {}; head.forEach((h, i) => { o[h] = c[i]; }); return o; });
}
const STATES = "AL AK AZ AR CA CO CT DE DC FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY PR VI GU".split(" ");
const st = (s) => { const i = STATES.indexOf(s); if (i < 0) throw new Error("state " + s); return i; };
// a point must lie in the US and its territories (a few source rows have a wrong sign or digits)
const inUS = (lat, lon, state) => lat >= 13 && lat <= 72 && (lon < -60 || (state === "GU" && lon > 143 && lon < 146));
const c2 = (v) => Math.round(Number(v) * 100);
const ymd = (o) => Number(o.date.replace(/-/g, ""));
const built = new Date().toISOString().slice(0, 10);
const write = (name, j) => { const t = JSON.stringify(j); fs.writeFileSync(path.join(out, name), t); console.log(name, j.rows.length, "rows", (t.length / 1024).toFixed(0) + " KB"); };
const CREDIT = "NOAA National Weather Service, Storm Prediction Center, severe weather database (public domain)";

// ---- tornadoes
if (!REPORTS_ONLY) {
const all = csv(await get("1950-" + YEAR + "_actual_tornadoes.csv"));
const byDecade = {};
let noEnd = 0, far = 0;
for (const o of all) {
  const slat = c2(o.slat), slon = c2(o.slon), elat = c2(o.elat), elon = c2(o.elon);
  if (!slat || !slon || !STATES.includes(o.st) || !inUS(o.slat, o.slon, o.st)) { console.log("skipped", o.om, o.date, o.st, o.slat, o.slon); continue; }
  let dlat = 0, dlon = 0;
  const len = Number(o.len);
  // an end point counts when it exists, the track has length and the end is not farther away than the length allows (a typo guard)
  if (elat && elon && len > 0) {
    const km = Math.hypot((elat - slat) * 111.2 / 100, (elon - slon) * 111.2 * Math.cos(slat / 100 * Math.PI / 180) / 100);
    if (km <= len * 1.609 * 1.5 + 3) { dlat = elat - slat; dlon = elon - slon; } else far++;
  } else noEnd++;
  const row = [ymd(o), Number(o.mag), slat, slon, dlat, dlon, Math.round(len * 10), Math.round(Number(o.wid)), Number(o.inj), Number(o.fat), st(o.st)];
  (byDecade[Math.floor(Number(o.yr) / 10) * 10] = byDecade[Math.floor(Number(o.yr) / 10) * 10] || []).push(row);
}
console.log("tornadoes", all.length, "without a usable end point", noEnd, "end dropped as too far", far);
for (const [d, rows] of Object.entries(byDecade)) {
  rows.sort((a, b) => a[0] - b[0]);
  write("tornado-history-" + d + "s.json", { credit: CREDIT, built, years: [Math.floor(rows[0][0] / 10000), Math.floor(rows[rows.length - 1][0] / 10000)], fields: ["ymd", "mag", "slat", "slon", "dlat", "dlon", "len10", "wid", "inj", "fat", "state"], states: STATES, rows });
}
}

// ---- storm reports of the year
const F = ["ymd", "hhmm", "lat", "lon", "mag", "inj", "fat", "state", "measured"];
for (const YR of YEARS) for (const [kind, file] of [["tornado", YR + "_torn.csv"], ["hail", YR + "_hail.csv"], ["wind", YR + "_wind.csv"]]) {
  const rows = [];
  for (const o of csv(await get(file))) {
    if (kind === "tornado" && o.sg !== "1" && o.sg !== "-9") continue;
    if (!STATES.includes(o.st) || !inUS(Number(o.slat), Number(o.slon), o.st)) { console.log("skipped", kind, o.om, o.st, o.slat, o.slon); continue; }
    const mag = kind === "hail" ? Math.round(Number(o.mag) * 100) : Math.round(Number(o.mag));
    if (kind === "hail" && mag < 75) continue;   // under 0.75 inch is not severe hail (a few odd rows)
    rows.push([ymd(o), Number(o.time.slice(0, 2) + o.time.slice(3, 5)), c2(o.slat), c2(o.slon), mag, Number(o.inj), Number(o.fat), st(o.st), kind === "wind" && /^M/.test(o.mt) ? 1 : 0]);
  }
  rows.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  write("storm-reports-" + YR + "-" + kind + ".json", { credit: CREDIT, built, year: YR, kind, fields: F, states: STATES, rows });
}

// the years that have all three files (read by the Year picker of the storm reports map)
const have = fs.readdirSync(out).map((f) => /^storm-reports-(\d{4})-(tornado|hail|wind)\.json$/.exec(f)).filter(Boolean).reduce((m, x) => { (m[x[1]] = m[x[1]] || new Set()).add(x[2]); return m; }, {});
const years = Object.keys(have).filter((y) => have[y].size === 3).map(Number).sort((a, b) => b - a);
fs.writeFileSync(path.join(out, "storm-reports-years.json"), JSON.stringify({ years }));
console.log("storm-reports-years.json", years.join(" "));
