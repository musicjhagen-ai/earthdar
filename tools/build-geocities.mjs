// Builds public/data/static/geo-cities.json (the city type-ahead of the Distance Between Cities tool, public/js/layers/geotools.js)
// from src/cities.js (GeoNames cities15000, CC BY 4.0, https://www.geonames.org): the same cities that have a page on the site.
//   node tools/build-geocities.mjs
// rows: [name, region (state or province), country, country code, lat, lon, people], biggest first.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CITIES } from "../src/cities.js";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const rows = CITIES.slice().sort((a, b) => b.pop - a.pop).map((c) => [c.name, c.region || "", c.country, c.cc, +c.lat.toFixed(4), +c.lon.toFixed(4), c.pop]);
const file = path.join(root, "public", "data", "static", "geo-cities.json");
fs.writeFileSync(file, JSON.stringify({ credit: "Cities: GeoNames cities15000 (CC BY 4.0, geonames.org)", fields: ["name", "region", "country", "cc", "lat", "lon", "pop"], rows }));
console.log(rows.length + " cities, " + fs.statSync(file).size + " bytes -> " + file);
