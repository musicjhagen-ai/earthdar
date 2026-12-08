// US county shapes for the county maps: public/data/static/atlas-us-counties.json (GeoJSON, about 3,100 counties of the 50 states and DC)
//   Source: US Census Bureau cartographic boundary files (public domain), as packaged by us-atlas (counties-10m, TopoJSON, ISC-licensed packaging of the Census data).
//   Each feature: { f: 5-digit FIPS, n: county name, st: state abbreviation }. Coordinates are rounded to 0.01 degree (about 1 km) so the file stays small.
// Re-run any time (shapes change about once a decade):  node pipeline/static/build-us-counties.mjs   (--refresh: ignore the cache)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.join(root, "public/data/static/atlas-us-counties.json");
const cache = process.env.EARTHDAR_CACHE ? path.join(process.env.EARTHDAR_CACHE, "health") : path.join(os.homedir(), ".cache", "earthdar-health");
fs.mkdirSync(cache, { recursive: true });
const f = path.join(cache, "counties-10m.topo.json");
if (!fs.existsSync(f) || process.argv.includes("--refresh")) {
  const r = await fetch("https://cdn.jsdelivr.net/npm/us-atlas@3/counties-10m.json", { headers: { "User-Agent": "earthdar-build/1.0" } });
  if (!r.ok) throw new Error("us-atlas download failed: " + r.status);
  fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
}
const topo = JSON.parse(fs.readFileSync(f, "utf8"));
const { scale, translate } = topo.transform;
// decode every arc once (delta-encoded, quantized)
const arcs = topo.arcs.map((a) => { let x = 0, y = 0; return a.map(([dx, dy]) => { x += dx; y += dy; return [x * scale[0] + translate[0], y * scale[1] + translate[1]]; }); });
const arc = (i) => (i >= 0 ? arcs[i] : arcs[~i].slice().reverse());
const ring = (idx) => { const pts = []; for (const i of idx) { const a = arc(i); for (let k = pts.length ? 1 : 0; k < a.length; k++) pts.push(a[k]); } return pts; };
const R = (n) => Math.round(n * 100) / 100;
const clean = (pts) => { const o = []; for (const [x, y] of pts) { const p = [R(x), R(y)]; const l = o[o.length - 1]; if (!l || l[0] !== p[0] || l[1] !== p[1]) o.push(p); } if (o.length > 1 && (o[0][0] !== o[o.length - 1][0] || o[0][1] !== o[o.length - 1][1])) o.push(o[0]); return o.length >= 4 ? o : null; };
const AB = { "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY" };
const features = [];
for (const g of topo.objects.counties.geometries) {
  const st = AB[g.id.slice(0, 2)]; if (!st) continue;
  const polys = g.type === "Polygon" ? [g.arcs] : g.arcs;
  const coords = polys.map((p) => p.map((r) => clean(ring(r))).filter(Boolean)).filter((p) => p.length);
  if (!coords.length) continue;
  features.push({ type: "Feature", properties: { f: g.id, n: g.properties.name, st }, geometry: coords.length === 1 ? { type: "Polygon", coordinates: coords[0] } : { type: "MultiPolygon", coordinates: coords } });
}
features.sort((a, b) => a.properties.f.localeCompare(b.properties.f));
fs.writeFileSync(out, JSON.stringify({ type: "FeatureCollection", attribution: "US Census Bureau cartographic boundaries (public domain), via us-atlas", features }));
console.log(features.length + " counties, " + Math.round(fs.statSync(out).size / 1024) + " KB -> " + path.relative(root, out));
