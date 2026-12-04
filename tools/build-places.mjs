// Builds pipeline/extremes/places.json, the place-name list the extremes build uses to say "near Oymyakon, Russia" for a point on the map.
//   node tools/build-places.mjs <folder with cities1000.txt, admin1CodesASCII.txt, countryInfo.txt>     (all from https://download.geonames.org/export/dump/)
// Source: GeoNames cities1000 (CC BY 4.0, https://www.geonames.org, credited on /sources). Not all 170,000 places are kept: every place of 5,000 people or more,
// plus smaller ones only where no kept place lies within 40 km (so a desert oasis or a polar village still gets its name, a suburb of London does not).
// Output: { codes: { ISO code: country name }, countries: [name ...], regions: [name ...], places: [[name, countryIndex, regionIndex (-1 = none), lat, lon, population]] }, lat and lon to 2 decimals.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = process.argv[2];
if (!dir) { console.error("usage: node tools/build-places.mjs <geonames folder>"); process.exit(1); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => fs.readFileSync(path.join(dir, f), "utf8").split("\n").filter((l) => l && !l.startsWith("#")).map((l) => l.split("\t"));
const cname = {}; for (const r of read("countryInfo.txt")) cname[r[0]] = r[4];
const NAMES = { "Russian Federation": "Russia", "Hashemite Kingdom of Jordan": "Jordan", "Czechia": "Czechia", "Republic of the Congo": "Congo", "Democratic Republic of the Congo": "DR Congo", "Myanmar [Burma]": "Myanmar", "Macedonia": "North Macedonia", "Timor Leste": "Timor-Leste", "Ivory Coast": "Ivory Coast", "Vatican City": "Vatican City", "Palestinian Territory": "Palestine", "Falkland Islands": "Falkland Islands", "Swaziland": "Eswatini", "Brunei": "Brunei", "Laos": "Laos", "Syria": "Syria", "South Korea": "South Korea", "North Korea": "North Korea" };
const admin1 = {}; for (const r of read("admin1CodesASCII.txt")) admin1[r[0]] = r[2];
const latin = /^[\p{Script=Latin}\p{M}\s.'’-]+$/u;
const rows = read("cities1000.txt").map((c) => ({ name: latin.test(c[1]) ? c[1] : c[2], lat: +c[4], lon: +c[5], cc: c[8], a1: c[10], pop: +c[14], fc: c[7] }))
  .filter((r) => r.name && r.fc !== "PPLX").sort((a, b) => b.pop - a.pop);
const cell = new Map(), key = (i, j) => i + "," + j, DEG = 0.4;   // 0.4 degree cells: about 45 km, so a 40 km check looks at the 3 x 3 cells around
const near = (r) => {
  const ci = Math.floor(r.lon / DEG), cj = Math.floor(r.lat / DEG), k = Math.cos(r.lat * Math.PI / 180);
  for (let di = -1; di <= 1; di++) for (let dj = -1; dj <= 1; dj++) for (const q of cell.get(key(ci + di, cj + dj)) || []) {
    const dx = (q.lon - r.lon) * k * 111.2, dy = (q.lat - r.lat) * 111.2; if (dx * dx + dy * dy < 1600) return true;
  }
  return false;
};
const kept = [];
for (const r of rows) {
  if (r.pop < 5000 && near(r)) continue;
  kept.push(r);
  const k = key(Math.floor(r.lon / DEG), Math.floor(r.lat / DEG)); if (!cell.has(k)) cell.set(k, []); cell.get(k).push(r);
}
const countries = [], regions = [], ci = new Map(), ri = new Map();
const idx = (list, map, v) => { if (!map.has(v)) { map.set(v, list.length); list.push(v); } return map.get(v); };
const places = kept.map((r) => {
  const cn = NAMES[cname[r.cc]] || cname[r.cc] || r.cc, rg = admin1[r.cc + "." + r.a1];
  return [r.name, idx(countries, ci, cn), rg && rg !== r.name ? idx(regions, ri, rg) : -1, +r.lat.toFixed(2), +r.lon.toFixed(2), r.pop];
});
const out = path.join(root, "pipeline", "extremes", "places.json");
fs.mkdirSync(path.dirname(out), { recursive: true });
const codes = {}; for (const c of Object.keys(cname)) codes[c] = NAMES[cname[c]] || cname[c];
fs.writeFileSync(out, JSON.stringify({ source: "GeoNames cities1000 (CC BY 4.0), thinned by tools/build-places.mjs", codes, countries, regions, places }));
console.log(rows.length + " places read, " + places.length + " kept, " + countries.length + " countries, " + regions.length + " regions, " + (fs.statSync(out).size / 1e6).toFixed(2) + " MB -> " + out);
