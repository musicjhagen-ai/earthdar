#!/usr/bin/env node
/* Builds public/data/static/buoy-stations.json from the NDBC active station list (public domain):  node pipeline/waves/build-buoy-stations.mjs
   Format: { v:1, updated, s:[[lon, lat, "id", "Name", kind]] }  kind: "b" buoy, "f" fixed (C-MAN, pier), "o" oil rig, "t" TAO/TRITON array, "d" DART tsunami buoy, "x" other.
   The live numbers come from the Worker (src/ocean.js: /api/ocean/buoys and /api/ocean/dart). */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(process.argv[2] || path.join(here, "..", "..", "public", "data", "static", "buoy-stations.json"));
let xml = "";
for (let i = 0; i < 4 && !xml; i++) { try { const r = await fetch("https://www.ndbc.noaa.gov/activestations.xml", { headers: { "user-agent": "Earthdar/1.0 (+https://earthdar.com)" } }); if (r.ok) xml = await r.text(); } catch (e) { /* retry */ } if (!xml) await new Promise((r) => setTimeout(r, 2000)); }
if (!xml) throw new Error("activestations.xml not available");
const KIND = { buoy: "b", fixed: "f", oilrig: "o", tao: "t", dart: "d" };
const attr = (s, k) => { const m = s.match(new RegExp(" " + k + '="([^"]*)"')); return m ? m[1].replace(/&amp;/g, "&").replace(/&apos;/g, "'").replace(/&quot;/g, '"') : ""; };
const rows = [];
for (const m of xml.matchAll(/<station [^>]*\/>/g)) {
  const s = m[0], lat = +attr(s, "lat"), lon = +attr(s, "lon");
  if (!isFinite(lat) || !isFinite(lon)) continue;
  rows.push([+lon.toFixed(3), +lat.toFixed(3), attr(s, "id"), attr(s, "name") || "Station " + attr(s, "id"), KIND[attr(s, "type")] || "x"]);
}
await fs.mkdir(path.dirname(OUT), { recursive: true });
const json = JSON.stringify({ v: 1, updated: new Date().toISOString().slice(0, 10), s: rows });
await fs.writeFile(OUT, json);
console.log(`${rows.length} stations (${rows.filter((r) => r[4] === "d").length} DART), ${(json.length / 1024).toFixed(0)} KB -> ${OUT}`);
