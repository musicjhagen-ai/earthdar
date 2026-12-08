// Ski areas of the world: OpenStreetMap (c) OpenStreetMap contributors, ODbL, through Postpass (Geofabrik's SQL API over the OSM database, https://postpass.geofabrik.de;
// commercial use is allowed there, the rules are: a descriptive user agent, no parallel requests, cached answers; the build asks for a handful of areas one after the other).
// A ski area = a named landuse=winter_sports polygon that holds at least one lift (aerialway = chair_lift, gondola, cable_car, mixed_lift, t-bar, j-bar, platter, magic_carpet,
// rope_tow, drag_lift); Nordic centers and biathlon ranges have none and are left out. The point is a point inside the polygon; lifts = the lift lines that touch it.
// Polygons of one name within 15 km are one area (their lifts add up). Country = the OSM country border (ISO 3166-1) it lies in; for the US and Canada the state or province too.
// -> public/data/static/ski-resorts.json  { credit, built, fields: [name, lat, lon, lifts, country, region, website], rows }
//   node pipeline/static/build-ski.mjs     (about 15 minutes the first time; each area's answer is cached in ~/.cache/earthdar-build, outside the repo; delete the files to refresh)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { postpass, r3, isoSub, cleanUrl, tidy } from "./outdoors-lib.mjs";
import { mergeAreas } from "./outdoors-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// boxes [west, south, east, north] that together hold the ski areas of the world; one request each
const BOXES = { na_w: [-170, 30, -100, 72], na_e: [-100, 24, -50, 72], sa: [-80, -56, -55, 10], eu_w: [-12, 35, 5, 72], alps: [5, 43, 17, 48], eu_s: [5, 35, 17, 43], eu_n: [5, 48, 17, 72], eu_e: [17, 35, 45, 72],
  asia_w: [45, 0, 100, 72], asia_e: [100, 0, 127, 72], jp: [127, 0, 180, 72], oc: [100, -60, 180, 0], af: [-25, -40, 45, 35] };
const LIFTS = "'chair_lift','gondola','cable_car','mixed_lift','t-bar','j-bar','platter','magic_carpet','rope_tow','drag_lift'";
const query = ([w, s, e, n]) => `SELECT p.osm_id, p.tags->>'name' AS name, p.tags->>'website' AS web,
 (SELECT count(*) FROM postpass_line l WHERE l.tags->>'aerialway' IN (${LIFTS}) AND l.geom && p.geom AND ST_Intersects(l.geom, p.geom)) AS lifts,
 (SELECT c.tags->>'ISO3166-1' FROM postpass_polygon c WHERE c.tags->>'boundary'='administrative' AND c.tags->>'admin_level'='2' AND c.geom && ST_PointOnSurface(p.geom) AND ST_Intersects(c.geom, ST_PointOnSurface(p.geom)) LIMIT 1) AS cc,
 (SELECT r.tags->>'ISO3166-2' FROM postpass_polygon r WHERE r.tags->>'boundary'='administrative' AND r.tags->>'admin_level'='4' AND (r.tags->>'ISO3166-2' LIKE 'US-%' OR r.tags->>'ISO3166-2' LIKE 'CA-%') AND r.geom && ST_PointOnSurface(p.geom) AND ST_Intersects(r.geom, ST_PointOnSurface(p.geom)) LIMIT 1) AS st,
 ST_PointOnSurface(p.geom) AS geom
 FROM postpass_polygon p WHERE p.tags->>'landuse'='winter_sports' AND p.tags->>'name' IS NOT NULL AND p.geom && ST_MakeEnvelope(${w},${s},${e},${n},4326)`;

const seen = new Map();
for (const [name, box] of Object.entries(BOXES)) {
  const feats = await postpass("osm-ski-" + name + ".json", query(box));
  for (const f of feats) {
    const p = f.properties, id = p.osm_id;
    if (seen.has(id) || !f.geometry) continue;
    seen.set(id, { name: tidy(p.name), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], lifts: Number(p.lifts) || 0, cc: /^[A-Z]{2}$/.test(p.cc || "") ? p.cc : "", st: isoSub(p.st), web: cleanUrl(p.web) });
  }
  console.log(name, feats.length, "polygons");
}
const areas = mergeAreas([...seen.values()].filter((a) => a.lifts >= 1 && !/\b(closed|abandoned|disused|former)\b/i.test(a.name)), 15);
const rows = areas.map((a) => [a.name, r3(a.lat), r3(a.lon), a.lifts, a.cc, a.st, a.web]).sort((x, y) => x[0].localeCompare(y[0]));
const out = path.join(root, "public/data/static/ski-resorts.json");
fs.writeFileSync(out, JSON.stringify({ credit: "Ski areas: OpenStreetMap contributors (ODbL)", built: new Date().toISOString().slice(0, 10), fields: ["name", "lat", "lon", "lifts", "country", "region", "website"], rows }));
const cc = {}; rows.forEach((r) => { cc[r[4] || "?"] = (cc[r[4] || "?"] || 0) + 1; });
console.log(rows.length, "ski areas,", rows.filter((r) => r[3] >= 10).length, "with 10 or more lifts,", JSON.stringify(cc), fs.statSync(out).size, "bytes");
