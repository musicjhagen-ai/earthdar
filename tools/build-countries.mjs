// Builds public/owner/countries-110m.json (the country shapes of the owner Stats map, public/owner/owner.js) from Natural Earth 110m admin-0 countries
// (public domain, https://www.naturalearthdata.com; ne_110m_admin_0_countries.geojson from github.com/nvkelso/natural-earth-vector).
//   node tools/build-countries.mjs <ne_110m_admin_0_countries.geojson>
// Output: { "_": credit, "c": { "<ISO 3166 alpha-2>": [ring, ring, ...] } }; a ring is ONE flat list of whole numbers in tenths of a degree,
// [lon0, lat0, dlon1, dlat1, ...], each step relative to the point before (closed by the page). Rings are simplified (Douglas-Peucker, TOL degrees).
// The key is ISO_A2_EH (it fills France and Norway, which ISO_A2 leaves as -99); N. Cyprus and Somaliland join Cyprus and Somalia (Cloudflare reports those codes).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = process.argv[2];
if (!src) { console.error("usage: node tools/build-countries.mjs <ne_110m_admin_0_countries.geojson>"); process.exit(1); }
const TOL = 0.15;
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const JOIN = { "N. Cyprus": "CY", Somaliland: "SO" };

function dp(pts, tol) {
  if (pts.length < 4) return pts.slice();
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const stack = [[0, pts.length - 1]];
  while (stack.length) {
    const [a, b] = stack.pop(); let md = 0, mi = -1;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, L = Math.hypot(dx, dy) || 1e-9;
    for (let i = a + 1; i < b; i++) { const d = Math.abs(dy * (pts[i][0] - ax) - dx * (pts[i][1] - ay)) / L; if (d > md) { md = d; mi = i; } }
    if (md > tol) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const gj = JSON.parse(fs.readFileSync(src, "utf8"));
const out = {};
for (const f of gj.features) {
  const p = f.properties, code = JOIN[p.NAME] || p.ISO_A2_EH;
  if (!/^[A-Z]{2}$/.test(code || "")) { console.warn("skipped " + p.NAME + " (" + code + ")"); continue; }
  const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  for (const poly of polys) {
    const ring = poly[0];   // outer rings only: the 110m set has no lakes worth a hole at this size
    let pts = dp(ring.slice(0, -1), TOL).map(([x, y]) => [Math.round(x * 10), Math.round(y * 10)]);
    pts = pts.filter((q, i) => i === 0 || q[0] !== pts[i - 1][0] || q[1] !== pts[i - 1][1]);
    if (pts.length < 3) continue;
    const flat = [pts[0][0], pts[0][1]];
    for (let i = 1; i < pts.length; i++) flat.push(pts[i][0] - pts[i - 1][0], pts[i][1] - pts[i - 1][1]);
    (out[code] = out[code] || []).push(flat);
  }
}
const file = path.join(root, "public", "owner", "countries-110m.json");
fs.writeFileSync(file, JSON.stringify({ _: "Country shapes: Natural Earth 110m admin-0 countries (public domain, naturalearthdata.com), simplified by tools/build-countries.mjs", c: out }));
console.log(Object.keys(out).length + " countries, " + fs.statSync(file).size + " bytes -> " + file);
