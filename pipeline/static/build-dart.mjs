// DART tsunami buoy positions (76 stations) from NOAA NDBC's active station list -> public/data/static/dart.json  [[id, lat, lon, name], ...]
// NDBC data is U.S. government work (public domain). NDBC sends no CORS headers, so the list is stored as a static file; the buoys hardly ever move.
//   node pipeline/static/build-dart.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const xml = await (await fetch("https://www.ndbc.noaa.gov/activestations.xml")).text();
const rows = [];
for (const m of xml.matchAll(/<station\b([^>]*)\/>/g)) {
  const a = Object.fromEntries([...m[1].matchAll(/(\w+)="([^"]*)"/g)].map((x) => [x[1], x[2]]));
  if (a.type === "dart" || a.dart === "y") rows.push([a.id, Number(a.lat), Number(a.lon), a.name]);
}
const out = path.join(root, "public/data/static/dart.json");
fs.writeFileSync(out, JSON.stringify({ credit: "DART buoys: NOAA National Data Buoy Center", rows }));
console.log(rows.length, "DART stations", fs.statSync(out).size, "bytes");
