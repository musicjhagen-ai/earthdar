// US National Park System units from the National Park Service land-resources service (US government work, public domain; no key needed)
//   https://services1.arcgis.com/fBc8EJBxQRMcHlei/arcgis/rest/services/NPS_Land_Resources_Division_Boundary_and_Tract_Data_Service/FeatureServer
//   layer 0 = one point per unit (code, name, type, region), layer 2 = the boundaries (read here without shapes, only for the list of states)
// -> public/data/static/parks.json  { credit, built, fields: [code, name, type, states, lon, lat, region, park], rows }
//   park = 1 for the 63 units that are National Parks. New River Gorge (NERI) is listed by the NPS as a National Park and Preserve but typed National Preserve in this
//   service, so it is counted as a National Park here by its unit code. No established dates or acreage: this service does not carry them.
//   node pipeline/static/build-parks.mjs     (downloads are cached in ~/.cache/earthdar-build, outside the repo; delete the folder to refresh)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cache = path.join(os.homedir(), ".cache", "earthdar-build");
fs.mkdirSync(cache, { recursive: true });
const BASE = "https://services1.arcgis.com/fBc8EJBxQRMcHlei/arcgis/rest/services/NPS_Land_Resources_Division_Boundary_and_Tract_Data_Service/FeatureServer";
async function get(name, url) {
  const f = path.join(cache, name);
  if (fs.existsSync(f)) return JSON.parse(fs.readFileSync(f, "utf8"));
  const r = await fetch(url);
  if (!r.ok) throw new Error(name + " " + r.status);
  const t = await r.text();
  const j = JSON.parse(t);
  if (j.error) throw new Error(name + " " + JSON.stringify(j.error));
  if (j.exceededTransferLimit) throw new Error(name + ": more than one page");
  fs.writeFileSync(f, t);
  return j;
}
const pts = await get("nps-centroids.json", BASE + "/0/query?where=1%3D1&outFields=UNIT_CODE,UNIT_NAME,UNIT_TYPE,STATE,REGION&outSR=4326&f=geojson&resultRecordCount=2000");
const bnd = await get("nps-boundary-states.json", BASE + "/2/query?where=1%3D1&outFields=UNIT_CODE,STATE&returnGeometry=false&f=json&resultRecordCount=2000");
// the state field is free text ("FL 6/", "TO", "SAMOA", "GUAM"): keep only real postal codes
const VALID = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC PR VI AS GU MP".split(" "));
const ALIAS = { SAMOA: "AS", GUAM: "GU", NMI: "MP" };
const clean = (s) => String(s || "").toUpperCase().split(/[^A-Z]+/).map((t) => ALIAS[t] || t).filter((t) => VALID.has(t));
const states = {};
for (const f of bnd.features) { const a = f.attributes; if (a.UNIT_CODE) clean(a.STATE).forEach((t) => (states[a.UNIT_CODE] = states[a.UNIT_CODE] || new Set()).add(t)); }
const rows = [], seen = new Set();
for (const f of pts.features) {
  const p = f.properties, code = p.UNIT_CODE;
  if (!code || !f.geometry || seen.has(code + "|" + p.UNIT_NAME)) continue;
  seen.add(code + "|" + p.UNIT_NAME);
  const own = clean(p.STATE), st = [...new Set([...own, ...(states[code] || [])])].sort().join("-");
  const park = p.UNIT_TYPE === "National Park" || code === "NERI" ? 1 : 0;
  rows.push([code, p.UNIT_NAME, park && code === "NERI" ? "National Park" : p.UNIT_TYPE, st, Math.round(f.geometry.coordinates[0] * 1e4) / 1e4, Math.round(f.geometry.coordinates[1] * 1e4) / 1e4, p.REGION || "", park]);
}
rows.sort((a, b) => b[7] - a[7] || a[1].localeCompare(b[1]));
const n = rows.filter((r) => r[7]).length;
if (n !== 63) console.warn("WARNING: " + n + " national parks, expected 63");
const out = path.join(root, "public/data/static/parks.json");
fs.writeFileSync(out, JSON.stringify({ credit: "National Park Service (US government, public domain)", built: new Date().toISOString().slice(0, 10), fields: ["code", "name", "type", "states", "lon", "lat", "region", "park"], rows }));
console.log(rows.length, "units,", n, "national parks,", fs.statSync(out).size, "bytes");
