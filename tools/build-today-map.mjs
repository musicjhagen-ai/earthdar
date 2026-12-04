// Makes public/img/today-land.svg, the land under the small world map of the Today on Earth page (src/today.js mapHtml), from the coastlines the radar-globe logo
// already uses (public/data/static/land-110m.json = Natural Earth 110m, public domain). One equirectangular picture, 360 x 180 degrees, so the page only has to
// put dots on it: the Worker draws no land.
//   node tools/build-today-map.mjs
// The data (tools/build-land.mjs) cuts every ring that crosses +-180 into open pieces and leaves out the edge along the cut, which suits a line drawing but
// not a filled map: here each piece is joined to the piece that continues it and the ring is closed along the edge (Antarctica: down to the pole).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const j = JSON.parse(fs.readFileSync(path.join(root, "public/data/static/land-110m.json"), "utf8")), k = 0.1 / (j.unit || 0.1);
// every path -> absolute points [lon, lat] in tenths of a degree
const rings = j.paths.map((p) => { const pts = [[p[0] * k, p[1] * k]]; for (let i = 2; i < p.length; i += 2) { const q = pts[pts.length - 1]; pts.push([q[0] + p[i] * k, q[1] + p[i + 1] * k]); } return pts; });
const same = (a, b) => Math.abs(a[0] - b[0]) < 1 && Math.abs(a[1] - b[1]) < 1;
const closed = (r) => same(r[0], r[r.length - 1]);
// join open pieces: a piece whose last point is the first point of another continues into it
let open = rings.filter((r) => !closed(r)), done = rings.filter(closed);
for (let again = true; again;) {
  again = false;
  for (const a of open) {
    const b = open.find((x) => x !== a && same(a[a.length - 1], x[0]));
    if (b) { open = open.filter((x) => x !== a && x !== b); open.push(a.concat(b.slice(1))); again = true; break; }
  }
}
for (const r of open) {
  const a = r[0], z = r[r.length - 1];
  if (same(a, z)) { done.push(r); continue; }
  if (Math.abs(a[0] - z[0]) > 1800) r.push([z[0], z[1] < 0 ? -900 : 900], [a[0], a[1] < 0 ? -900 : 900]);   // opposite edges: around the pole
  done.push(r);
}
const d = done.map((r) => "M" + (r[0][0] + 1800) + " " + (900 - r[0][1]) + "l" + r.slice(1).map((q, i) => (q[0] - r[i][0]) + " " + (r[i][1] - q[1])).join(" ") + "z").join("");
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 3600 1800" preserveAspectRatio="none"><path fill="#eaf6ff" stroke="#000" stroke-width="1" vector-effect="non-scaling-stroke" stroke-linejoin="round" d="' + d + '"/></svg>\n';
fs.mkdirSync(path.join(root, "public/img"), { recursive: true });
fs.writeFileSync(path.join(root, "public/img/today-land.svg"), svg);
console.log("public/img/today-land.svg:", svg.length, "bytes,", done.length, "shapes (" + open.length + " joined from pieces)");
