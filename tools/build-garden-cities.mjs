// Builds src/garden-cities.json: the 1,000 largest U.S. cities, for the /growing-zone/<city> pages. Run it again only when the list should change.
//   node tools/build-garden-cities.mjs <folder with sub-est2023.csv, 2023_Gaz_place_national.txt and cities15000.txt>
// Sources: U.S. Census Bureau Vintage 2023 city population estimates (sub-est2023.csv, SUMLEV 162, incorporated places and CDPs) and the 2023 Census Gazetteer (place centers):
//   both public domain (U.S. government work). cities15000.txt (GeoNames, CC BY 4.0, already credited on /sources) only lends a ground height (dem column) to the nearest listed city within 12 km,
//   so that a station on a mountain is not picked for a city in a valley.
// Output: [{ slug: "denver-co", name: "Denver", st: "CO", state: "Colorado", lat, lon, pop, elev (m or null) }], largest first.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { km } from "../src/garden-lib.js";

const dir = process.argv[2];
if (!dir) { console.error("usage: node tools/build-garden-cities.mjs <folder>"); process.exit(1); }
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const N = 1000;

const csv = (l) => { const o = []; const re = /"((?:[^"]|"")*)"|([^,]*)(,|$)/g; let m; while ((m = re.exec(l)) && m[0] !== "") { o.push(m[1] !== undefined ? m[1] : m[2]); if (m[3] === "") break; } return o; };
const OVERRIDE = { "Urban Honolulu CDP": "Honolulu", "Nashville-Davidson metropolitan government (balance)": "Nashville", "Louisville/Jefferson County metro government (balance)": "Louisville",
  "Lexington-Fayette urban county": "Lexington", "Athens-Clarke County unified government (balance)": "Athens", "Augusta-Richmond County consolidated government (balance)": "Augusta",
  "Macon-Bibb County": "Macon", "San Buenaventura (Ventura) city": "Ventura", "Anchorage municipality": "Anchorage", "Juneau city and borough": "Juneau",
  "Indianapolis city (balance)": "Indianapolis", "Honolulu CDP": "Honolulu", "Butte-Silver Bow (balance)": "Butte", "Boise City city": "Boise" };
const clean = (n) => OVERRIDE[n] || n.replace(/\s+\(balance\)$/, "").replace(/\s+(city|town|village|borough|municipality|CDP|urban county)$/i, "").trim();
const slugOf = (name, st) => name.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") + "-" + st.toLowerCase();

const gaz = new Map();
for (const l of fs.readFileSync(path.join(dir, "2023_Gaz_place_national.txt"), "utf8").split("\n").slice(1)) {
  const c = l.split("\t"); if (c.length < 12) continue;
  gaz.set(c[1].trim(), { st: c[0], lat: Number(c[10]), lon: Number(c[11].trim()) });
}
const geo = fs.readFileSync(path.join(dir, "cities15000.txt"), "utf8").split("\n").map((l) => l.split("\t")).filter((c) => c[8] === "US").map((c) => ({ lat: Number(c[4]), lon: Number(c[5]), dem: Number(c[16]) }));

const rows = [];
for (const l of fs.readFileSync(path.join(dir, "sub-est2023.csv"), "latin1").split("\n").slice(1)) {
  const c = csv(l); if (c[0] !== "162") continue;
  const g = gaz.get(c[1] + c[3]); if (!g || g.st === "PR") continue;
  const pop = Number(c[14]); if (!(pop > 0)) continue;
  const name = clean(c[8]);
  let elev = null, bd = 12;
  for (const q of geo) { const d = km(g.lat, g.lon, q.lat, q.lon); if (d < bd && isFinite(q.dem)) { bd = d; elev = q.dem; } }
  rows.push({ name, st: g.st, state: c[9], lat: Math.round(g.lat * 1e4) / 1e4, lon: Math.round(g.lon * 1e4) / 1e4, pop, elev });
}
rows.sort((a, b) => b.pop - a.pop);
const seen = new Set(), out = [];
for (const r of rows) {
  const slug = slugOf(r.name, r.st); if (seen.has(slug)) continue; seen.add(slug);
  out.push({ slug, ...r }); if (out.length === N) break;
}
fs.writeFileSync(path.join(root, "src/garden-cities.json"), "[\n" + out.map((o) => JSON.stringify(o)).join(",\n") + "\n]\n");
console.log(out.length + " cities, smallest " + out[out.length - 1].name + ", " + out[out.length - 1].st + " (" + out[out.length - 1].pop + "); " + out.filter((o) => o.elev === null).length + " without a height");
