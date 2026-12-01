// Tectonic plates from PB2002 (Bird 2003), as two small static files in public/data/static/:
//   plates.json       54 plate polygons {code, name}                     (mapshaper simplified to about 50 KB)
//   plate-edges.json  plate boundaries as lines {n: "AF-AN", t: divergent|convergent|transform, v: mm/yr, k: class}, merged from the 5,824 PB2002 steps
// License: Open Data Commons Attribution License 1.0. Credit: "Hugo Ahlenius, Nordpil and Peter Bird" (data: github.com/fraxen/tectonicplates, Bird 2003).
//   node pipeline/static/build-plates.mjs     (needs mapshaper on the PATH for the polygons)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.join(root, "public/data/static"), tmp = path.join(root, "pipeline/out/static-tmp");
fs.mkdirSync(out, { recursive: true }); fs.mkdirSync(tmp, { recursive: true });
const BASE = "https://raw.githubusercontent.com/fraxen/tectonicplates/master/GeoJSON/";
const get = async (f) => { const r = await fetch(BASE + f); if (!r.ok) throw new Error(f + " " + r.status); return r.text(); };
const ATTR = "Plate model PB2002 (Bird 2003); GeoJSON by Hugo Ahlenius, Nordpil and Peter Bird. Open Data Commons Attribution License 1.0";

// polygons
fs.writeFileSync(path.join(tmp, "plates-raw.json"), await get("PB2002_plates.json"));
const MAPSHAPER = process.env.MAPSHAPER_JS || path.resolve("node_modules/mapshaper/bin/mapshaper");   // npm install --no-save mapshaper
const mapshaper = (...a) => execFileSync(process.execPath, [MAPSHAPER, ...a], { stdio: "inherit" });
mapshaper(path.join(tmp, "plates-raw.json"), "-simplify", "visvalingam", "15%", "keep-shapes", "-clean", "-o", path.join(tmp, "plates-small.json"), "format=geojson", "precision=0.01");
const pl = JSON.parse(fs.readFileSync(path.join(tmp, "plates-small.json"), "utf8"));
pl.features.forEach((f) => { f.properties = { code: f.properties.Code, name: f.properties.PlateName }; });
pl.attribution = ATTR;
fs.writeFileSync(path.join(out, "plates.json"), JSON.stringify(pl));

// boundaries: the steps carry the class of every 100 km piece; neighbours of one group on one boundary are joined into a line
const steps = JSON.parse(await get("PB2002_steps.json")).features;
const GROUP = { OSR: "divergent", CRB: "divergent", OTF: "transform", CTF: "transform", OCB: "convergent", CCB: "convergent", SUB: "convergent" };
const r2 = (x) => Math.round(x * 20) / 20;
const lines = [];
let cur = null;
for (const s of steps) {
  const p = s.properties, g = GROUP[p.STEPCLASS];
  if (!g) continue;
  const a = [r2(p.STARTLONG), r2(p.STARTLAT)], b = [r2(p.FINALLONG), r2(p.FINALLAT)];
  if (Math.abs(a[0] - b[0]) > 180) { cur = null; continue; }   // a step over the date line: left out (a gap of about 100 km) so that no line is drawn around the world
  const joins = cur && cur.n === p.PLATEBOUND && cur.t === g && cur.pts[cur.pts.length - 1][0] === a[0] && cur.pts[cur.pts.length - 1][1] === a[1] && Math.abs(a[0] - b[0]) < 30;
  if (!joins) { cur = { n: p.PLATEBOUND, t: g, k: p.STEPCLASS, vs: [], pts: [a] }; lines.push(cur); }
  cur.pts.push(b); cur.vs.push(p.VELOCITYLE);
}
const feats = lines.filter((l) => l.pts.length > 1).map((l) => ({ type: "Feature", properties: { n: l.n, t: l.t, k: l.k, v: Math.round(l.vs.reduce((x, y) => x + y, 0) / l.vs.length) },
  geometry: { type: "LineString", coordinates: l.pts } }));
fs.writeFileSync(path.join(out, "plate-edges.json"), JSON.stringify({ type: "FeatureCollection", attribution: ATTR, features: feats }));
for (const f of ["plates.json", "plate-edges.json"]) console.log(f, fs.statSync(path.join(out, f)).size, "bytes");
fs.rmSync(tmp, { recursive: true });
