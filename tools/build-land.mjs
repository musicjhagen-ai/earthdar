// Builds public/data/static/land-110m.json (the coastlines of the animated radar-globe logo, public/js/logo.js) from Natural Earth 110m land
// (public domain, https://www.naturalearthdata.com; ne_110m_land.geojson from github.com/nvkelso/natural-earth-vector).
//   node tools/build-land.mjs <ne_110m_land.geojson>
// Every ring is simplified (Douglas-Peucker, TOL degrees), rounded to 0.1 degree and written as ONE flat list of whole numbers:
//   [lon0, lat0, dlon1, dlat1, dlon2, dlat2, ...]  in tenths of a degree, each step relative to the point before. A path is open: a ring is closed
// by repeating its first point, and the edges that only run along the cut at +-180 (an artifact of the data set) are left out, which splits a ring.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const src = process.argv[2];
if (!src) { console.error("usage: node tools/build-land.mjs <ne_110m_land.geojson>"); process.exit(1); }
const TOL = 0.3, MIN_SPAN = 1.2;   // degrees: simplification, and the smallest island (extent) that is kept
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

function dp(pts, tol) {   // Douglas-Peucker on an open polyline
  if (pts.length < 3) return pts.slice();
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
const rings = [];
for (const f of gj.features) {
  const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  for (const poly of polys) for (const ring of poly) rings.push(ring);
}
const paths = [];
for (const ring of rings) {
  const xs = ring.map((p) => p[0]), ys = ring.map((p) => p[1]);
  if (Math.max(...xs) - Math.min(...xs) < MIN_SPAN && Math.max(...ys) - Math.min(...ys) < MIN_SPAN) continue;
  // split at the artificial edges along +-180
  let cur = [ring[0]];
  const parts = [];
  for (let i = 1; i < ring.length; i++) {
    const a = ring[i - 1], b = ring[i];
    if (Math.abs(a[0]) > 179.99 && Math.abs(b[0]) > 179.99) { if (cur.length > 1) parts.push(cur); cur = [b]; } else cur.push(b);
  }
  if (cur.length > 1) parts.push(cur);
  for (const p of parts) {
    let s;
    const closed = p[0][0] === p[p.length - 1][0] && p[0][1] === p[p.length - 1][1];
    if (closed) {   // a closed ring has no baseline: split it at the point farthest from its start, simplify both halves
      let fi = 1, fd = -1; for (let i = 1; i < p.length - 1; i++) { const d = Math.hypot(p[i][0] - p[0][0], p[i][1] - p[0][1]); if (d > fd) { fd = d; fi = i; } }
      s = dp(p.slice(0, fi + 1), TOL).concat(dp(p.slice(fi), TOL).slice(1));
    } else s = dp(p, TOL);
    if (s.length >= 3) paths.push(s);
  }
}
const flat = paths.map((p) => {
  const q = p.map(([x, y]) => [Math.round(x * 10), Math.round(y * 10)]), out = [q[0][0], q[0][1]];
  for (let i = 1; i < q.length; i++) out.push(q[i][0] - q[i - 1][0], q[i][1] - q[i - 1][1]);
  return out;
});
const text = '{"v":1,"unit":0.1,"paths":[\n' + flat.map((p) => "[" + p.join(",") + "]").join(",\n") + "\n]}\n";
const out = path.join(root, "public/data/static/land-110m.json");
fs.writeFileSync(out, text);
console.log(out, text.length, "bytes,", flat.length, "paths,", paths.reduce((n, p) => n + p.length, 0), "points");
