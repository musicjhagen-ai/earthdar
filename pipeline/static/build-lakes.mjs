// US lake and reservoir water levels from the USGS Water Services daily values (US government, public domain; no key)
//   https://waterservices.usgs.gov/nwis/dv/?format=json&stateCd=XX&parameterCd=62614,62615,00062,72020&siteType=LK&period=P8D&siteStatus=active
//   62614 / 62615 / 00062 / 72020 = lake or reservoir surface elevation (feet above NGVD 1929, NAVD 1988, or the gage's own datum); the first one a site reports is used
// -> public/data/static/lake-levels.json  { credit, url, built, asOf, fields, rows }
//   row = [site number, name, state, lon, lat, elevation ft (latest daily mean), date, change in feet since the first day of the window or null, days between the two]
//   The elevation datum differs by lake, so levels are shown per lake and never compared between lakes; the change is the same in every datum.
//   Only sites whose newest value is at most 4 days old are kept.   node pipeline/static/build-lakes.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { lakeRows } from "./waterclimate-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cache = path.join(os.homedir(), ".cache", "earthdar-build");
fs.mkdirSync(cache, { recursive: true });
const STATES = "al ak az ar ca co ct de fl ga hi id il in ia ks ky la me md ma mi mn ms mo mt ne nv nh nj nm ny nc nd oh ok or pa ri sc sd tn tx ut vt va wa wv wi wy dc pr".split(" ");
const today = new Date().toISOString().slice(0, 10);
async function state(st) {
  const f = path.join(cache, "lakes-" + st + "-" + today + ".json");
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  for (let k = 0; k < 3; k++) {
    try {
      const r = await fetch("https://waterservices.usgs.gov/nwis/dv/?format=json&stateCd=" + st + "&parameterCd=62614,62615,00062,72020&siteType=LK&period=P8D&siteStatus=active", { signal: AbortSignal.timeout(90000) });
      if (!r.ok) throw new Error(String(r.status));
      const t = await r.text(); const j = JSON.parse(t); fs.writeFileSync(f, t); return j;
    } catch (e) { if (k === 2) throw new Error(st + ": " + e.message); await new Promise((r) => setTimeout(r, 2000 * (k + 1))); }
  }
}
let all = [];
for (let i = 0; i < STATES.length; i += 6) (await Promise.all(STATES.slice(i, i + 6).map(async (st) => lakeRows(await state(st))))).forEach((r) => (all = all.concat(r)));
const newest = all.map((r) => r.date).sort().pop();
const keep = all.filter((r) => Date.parse(newest) - Date.parse(r.date) <= 4 * 864e5);
const seen = new Set(), rows = [];
for (const r of keep.sort((a, b) => a.name.localeCompare(b.name))) { if (seen.has(r.id)) continue; seen.add(r.id); rows.push([r.id, r.name, r.st, Math.round(r.lon * 1e5) / 1e5, Math.round(r.lat * 1e5) / 1e5, r.ft, r.date, r.d7, r.days]); }
const out = { credit: "US Geological Survey, National Water Information System", url: "https://waterdata.usgs.gov/nwis", built: today, asOf: newest, fields: ["site", "name", "state", "lon", "lat", "elevationFt", "date", "changeFt", "days"], rows };
fs.writeFileSync(path.join(root, "public/data/static/lake-levels.json"), JSON.stringify(out));
console.log(rows.length + " lake gages, newest " + newest + ", " + (JSON.stringify(out).length / 1024).toFixed(0) + " KB");
