// Builds the US Drought Monitor layer file: downloads the weekly GeoJSON (15 MB, 5 polygons D0-D4), simplifies it to about 340 KB with mapshaper and
// writes {out}/usdm.json. USDM is made jointly by the National Drought Mitigation Center (University of Nebraska-Lincoln), the USDA and NOAA; maps are
// published every Thursday. Credit them in the layer. Needs mapshaper (npm install --no-save mapshaper; or MAPSHAPER_JS=path/to/bin/mapshaper); about 40 seconds.
//   node pipeline/build-drought.mjs [--out pipeline/out/hazards]        then upload usdm.json to R2 as hazards/usdm.json  (served at /data/gfs/hazards/usdm.json)
import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const args = process.argv.slice(2), out = path.resolve(args[args.indexOf("--out") + 1] || "pipeline/out/hazards");
fs.mkdirSync(out, { recursive: true });
const SRC = "https://droughtmonitor.unl.edu/data/json/usdm_current.json";
const res = await fetch(SRC);
if (!res.ok) throw new Error("USDM " + res.status);
const modified = res.headers.get("last-modified");
const raw = path.join(out, "usdm-raw.json"), small = path.join(out, "usdm-small.json");
fs.writeFileSync(raw, Buffer.from(await res.arrayBuffer()));
const MAPSHAPER = process.env.MAPSHAPER_JS || path.resolve("node_modules/mapshaper/bin/mapshaper");   // npm install --no-save mapshaper
const mapshaper = (...a) => execFileSync(process.execPath, [MAPSHAPER, ...a], { stdio: "inherit" });
mapshaper(raw, "-filter-slivers", "min-area=0.002", "-simplify", "visvalingam", "12%", "keep-shapes", "-clean", "-filter-fields", "DM", "-o", small, "format=geojson", "precision=0.01");
const fc = JSON.parse(fs.readFileSync(small, "utf8"));
fc.updated = modified ? new Date(modified).toISOString() : new Date().toISOString();
fc.source = "U.S. Drought Monitor, National Drought Mitigation Center (University of Nebraska-Lincoln), USDA and NOAA";
fs.writeFileSync(path.join(out, "usdm.json"), JSON.stringify(fc));
fs.rmSync(raw); fs.rmSync(small);
console.log("usdm.json", fs.statSync(path.join(out, "usdm.json")).size, "bytes, map of", fc.updated);
