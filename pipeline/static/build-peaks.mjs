// The 14,000-foot peaks ("14ers") of the United States: the 58 Colorado fourteeners, and the others that count by the usual rule (14,000 feet and 300 feet of prominence;
// 500 feet in Alaska): 12 in California, 2 in Washington, 16 in Alaska.
//   Names, ranges and elevations: the list is written in this file (peaks and heights are facts; the elevations are the ones of the Colorado Fourteeners Initiative / USGS
//   revision, as listed on Wikipedia on 2026-12-07; five Colorado peaks that the lists keep unranked, North Maroon, Conundrum, Cameron, El Diente and North Eolus, are
//   in the 58 and carry the elevation published for them).
//   Positions: OpenStreetMap (c) OpenStreetMap contributors, ODbL, through Postpass (Geofabrik's SQL API over the OSM database, https://postpass.geofabrik.de): one request.
//   Each peak is matched by name; the OSM elevation is only used to pick the right node when a name repeats, never shown.
// -> public/data/static/peaks.json  { credit, built, fields: [name, lat, lon, ft, state, range, kind], rows }   kind: "c" Colorado ranked, "u" Colorado unranked (in the 58), "o" elsewhere
//   node pipeline/static/build-peaks.mjs     (the download is cached in ~/.cache/earthdar-build, outside the repo; delete it to refresh)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { postpass, r3, eleMeters, isoSub, FT } from "./outdoors-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// [name, feet, range, state, kind, other names in OSM]
const CO = (name, ft, range, kind = "c", alt = []) => [name, ft, range, "CO", kind, alt];
const LIST = [
  CO("Mount Elbert", 14440, "Sawatch Range"), CO("Mount Massive", 14428, "Sawatch Range"), CO("Mount Harvard", 14421, "Sawatch Range"), CO("Blanca Peak", 14351, "Sangre de Cristo Range"),
  CO("La Plata Peak", 14343, "Sawatch Range"), CO("Uncompahgre Peak", 14321, "San Juan Mountains"), CO("Crestone Peak", 14300, "Sangre de Cristo Range"), CO("Mount Lincoln", 14293, "Mosquito Range"),
  CO("Castle Peak", 14279, "Elk Mountains"), CO("Grays Peak", 14278, "Front Range"), CO("Mount Antero", 14276, "Sawatch Range"), CO("Torreys Peak", 14275, "Front Range"),
  CO("Quandary Peak", 14271, "Mosquito Range"), CO("Mount Blue Sky", 14271, "Front Range", "c", ["Mount Evans"]), CO("Longs Peak", 14259, "Front Range"), CO("Mount Wilson", 14252, "San Miguel Mountains"),
  CO("Mount Shavano", 14231, "Sawatch Range"), CO("Mount Princeton", 14204, "Sawatch Range"), CO("Mount Belford", 14203, "Sawatch Range"), CO("Crestone Needle", 14203, "Sangre de Cristo Range"),
  CO("Mount Yale", 14200, "Sawatch Range"), CO("Mount Bross", 14178, "Mosquito Range"), CO("Kit Carson Peak", 14171, "Sangre de Cristo Range", "c", ["Kit Carson Mountain"]), CO("Maroon Peak", 14163, "Elk Mountains"),
  CO("Tabeguache Peak", 14162, "Sawatch Range"), CO("Mount Oxford", 14160, "Sawatch Range"), CO("Mount Sneffels", 14158, "Sneffels Range"), CO("Mount Democrat", 14155, "Mosquito Range"),
  CO("Capitol Peak", 14137, "Elk Mountains"), CO("Pikes Peak", 14115, "Front Range"), CO("Snowmass Mountain", 14099, "Elk Mountains"), CO("Windom Peak", 14093, "San Juan Mountains"),
  CO("Mount Eolus", 14090, "San Juan Mountains"), CO("Challenger Point", 14087, "Sangre de Cristo Range"), CO("Mount Columbia", 14077, "Sawatch Range"), CO("Missouri Mountain", 14074, "Sawatch Range"),
  CO("Humboldt Peak", 14070, "Sangre de Cristo Range"), CO("Mount Bierstadt", 14065, "Front Range"), CO("Sunlight Peak", 14065, "San Juan Mountains"), CO("Handies Peak", 14058, "San Juan Mountains"),
  CO("Culebra Peak", 14053, "Sangre de Cristo Range"), CO("Ellingwood Point", 14048, "Sangre de Cristo Range"), CO("Mount Lindsey", 14048, "Sangre de Cristo Range"), CO("Little Bear Peak", 14043, "Sangre de Cristo Range"),
  CO("Mount Sherman", 14043, "Mosquito Range"), CO("Redcloud Peak", 14041, "San Juan Mountains"), CO("Pyramid Peak", 14025, "Elk Mountains"), CO("Wilson Peak", 14023, "San Juan Mountains"),
  CO("San Luis Peak", 14022, "San Juan Mountains"), CO("Wetterhorn Peak", 14021, "San Juan Mountains"), CO("Mount of the Holy Cross", 14011, "Sawatch Range"), CO("Huron Peak", 14010, "Sawatch Range"),
  CO("Sunshine Peak", 14007, "San Juan Mountains"),
  CO("Mount Cameron", 14238, "Mosquito Range", "u"), CO("El Diente Peak", 14159, "San Juan Mountains", "u"), CO("Conundrum Peak", 14060, "Elk Mountains", "u"), CO("North Eolus", 14039, "San Juan Mountains", "u"),
  CO("North Maroon Peak", 14014, "Elk Mountains", "u"),
  ["Mount Whitney", 14505, "Sierra Nevada", "CA", "o", []], ["Mount Williamson", 14379, "Sierra Nevada", "CA", "o", []], ["White Mountain Peak", 14252, "White Mountains", "CA", "o", []],
  ["North Palisade", 14248, "Sierra Nevada", "CA", "o", []], ["Mount Shasta", 14179, "Cascade Range", "CA", "o", []], ["Mount Sill", 14159, "Sierra Nevada", "CA", "o", []],
  ["Mount Russell", 14094, "Sierra Nevada", "CA", "o", []], ["Split Mountain", 14064, "Sierra Nevada", "CA", "o", []], ["Mount Langley", 14032, "Sierra Nevada", "CA", "o", []],
  ["Mount Tyndall", 14025, "Sierra Nevada", "CA", "o", []], ["Mount Muir", 14018, "Sierra Nevada", "CA", "o", []], ["Middle Palisade", 14018, "Sierra Nevada", "CA", "o", []],
  ["Mount Rainier", 14400, "Cascade Range", "WA", "o", ["Columbia Crest"]], ["Liberty Cap", 14118, "Cascade Range", "WA", "o", []],
  ["Denali", 20310, "Alaska Range", "AK", "o", []], ["Mount Saint Elias", 18009, "Saint Elias Mountains", "AK", "o", ["Mount St. Elias"]], ["Mount Foraker", 17400, "Alaska Range", "AK", "o", []],
  ["Mount Bona", 16550, "Saint Elias Mountains", "AK", "o", []], ["Mount Blackburn", 16390, "Wrangell Mountains", "AK", "o", ["Mount Blackburn East Summit"]], ["Mount Sanford", 16237, "Wrangell Mountains", "AK", "o", []],
  ["Mount Churchill", 15638, "Saint Elias Mountains", "AK", "o", []], ["Mount Fairweather", 15325, "Fairweather Range", "AK", "o", []], ["Mount Hubbard", 14951, "Saint Elias Mountains", "AK", "o", []],
  ["Mount Bear", 14831, "Saint Elias Mountains", "AK", "o", []], ["Mount Hunter", 14573, "Alaska Range", "AK", "o", []], ["Mount Alverstone", 14500, "Saint Elias Mountains", "AK", "o", []],
  ["University Peak", 14470, "Saint Elias Mountains", "AK", "o", []], ["Aello Peak", 14445, "Saint Elias Mountains", "AK", "o", []], ["Mount Wrangell", 14163, "Wrangell Mountains", "AK", "o", ["Wrangell"]],
  ["Mount Augusta", 14070, "Saint Elias Mountains", "AK", "o", []],
];
const names = [...new Set(LIST.flatMap((p) => [p[0], ...p[5]]))];
const sq = (s) => "'" + s.replace(/'/g, "''") + "'";
const q = `SELECT p.osm_id, p.tags->>'name' AS name, p.tags->>'ele' AS ele, s.tags->>'ISO3166-2' AS st, p.geom FROM postpass_point p LEFT JOIN postpass_polygon s ON ST_Within(p.geom, s.geom) AND s.tags->>'boundary'='administrative' AND s.tags->>'admin_level'='4' AND s.tags->>'ISO3166-2' LIKE 'US-%' WHERE p.tags->>'natural' IN ('peak','volcano') AND p.tags->>'name' IN (${names.map(sq).join(",")}) AND ST_Intersects(p.geom, ST_MakeEnvelope(-180,18,-66,72,4326))`;
const feats = await postpass("osm-peaks14.json", q);
const found = feats.map((f) => ({ name: f.properties.name, m: eleMeters(f.properties.ele), st: isoSub(f.properties.st), lon: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }));
const rows = [], missing = [];
for (const [name, ft, range, st, kind, alt] of LIST) {
  const want = ft * FT;
  // a few Alaska summits sit on the Canadian border: a node outside every US state still counts there
  const hits = found.filter((f) => [name, ...alt].includes(f.name) && (f.st === st || (st === "AK" && f.st === "" && f.lon < -128 && f.lat > 54)));
  // nearest to the listed elevation; a node with no elevation counts as a poor match
  hits.sort((a, b) => (a.m == null ? 9999 : Math.abs(a.m - want)) - (b.m == null ? 9999 : Math.abs(b.m - want)));
  const h = hits[0];
  if (!h || (h.m != null && Math.abs(h.m - want) > 200)) { missing.push(name + (h ? " (OSM " + Math.round(h.m / FT) + " ft)" : "")); continue; }
  rows.push([name, r3(h.lat), r3(h.lon), ft, st, range, kind]);
}
if (missing.length) throw new Error("no good OpenStreetMap match for: " + missing.join("; "));
rows.sort((a, b) => b[3] - a[3]);
const co = rows.filter((r) => r[4] === "CO").length;
if (co !== 58) throw new Error(co + " Colorado peaks, expected 58");
const out = path.join(root, "public/data/static/peaks.json");
fs.writeFileSync(out, JSON.stringify({ credit: "Peaks: OpenStreetMap contributors (ODbL); names and elevations from the Colorado Fourteeners Initiative and USGS lists", built: new Date().toISOString().slice(0, 10), fields: ["name", "lat", "lon", "ft", "state", "range", "kind"], rows }));
console.log(rows.length, "peaks,", co, "in Colorado,", fs.statSync(out).size, "bytes");
