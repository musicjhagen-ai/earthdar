// Highest point of each of the 50 US states: name and elevation (feet) as the USGS and the National Geodetic Survey publish them (US government, public domain; the values differ by a few feet
// from one survey to the next, these are the ones in common use, as listed on Wikipedia's list of states by elevation on 2026-12-07), position from Wikidata ("highest point", P610; CC0).
// -> public/data/static/high-points.json  { credit, built, fields: [state, ab, name, ft, lat, lon, note], rows }   (rows by elevation, highest first)
//   node pipeline/static/build-highpoints.mjs     (the Wikidata answer is cached in ~/.cache/earthdar-build; delete it to refresh)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sparql, parseWkt, qid } from "./outdoors-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// [abbreviation, state, highest point, feet, note (what the point is, when it is not a summit), Wikidata name when it differs]
const HP = [
  ["AL", "Alabama", "Cheaha Mountain", 2405], ["AK", "Alaska", "Denali", 20310], ["AZ", "Arizona", "Humphreys Peak", 12637], ["AR", "Arkansas", "Mount Magazine", 2753],
  ["CA", "California", "Mount Whitney", 14505], ["CO", "Colorado", "Mount Elbert", 14440], ["CT", "Connecticut", "Mount Frissell (south slope)", 2386, "The summit is in Massachusetts: the high point is on its south slope", "Mount Frissell"],
  ["DE", "Delaware", "Ebright Azimuth", 449, "On a road in Brandywine Hundred"], ["FL", "Florida", "Britton Hill", 345], ["GA", "Georgia", "Brasstown Bald", 4784], ["HI", "Hawaii", "Mauna Kea", 13803],
  ["ID", "Idaho", "Borah Peak", 12668], ["IL", "Illinois", "Charles Mound", 1235], ["IN", "Indiana", "Hoosier Hill", 1257], ["IA", "Iowa", "Hawkeye Point", 1671], ["KS", "Kansas", "Mount Sunflower", 4041],
  ["KY", "Kentucky", "Black Mountain", 4139], ["LA", "Louisiana", "Driskill Mountain", 535], ["ME", "Maine", "Katahdin", 5270], ["MD", "Maryland", "Hoye-Crest", 3370], ["MA", "Massachusetts", "Mount Greylock", 3489],
  ["MI", "Michigan", "Mount Arvon", 1979], ["MN", "Minnesota", "Eagle Mountain", 2302], ["MS", "Mississippi", "Woodall Mountain", 807], ["MO", "Missouri", "Taum Sauk Mountain", 1772], ["MT", "Montana", "Granite Peak", 12807],
  ["NE", "Nebraska", "Panorama Point", 5432], ["NV", "Nevada", "Boundary Peak", 13147], ["NH", "New Hampshire", "Mount Washington", 6286], ["NJ", "New Jersey", "High Point", 1802], ["NM", "New Mexico", "Wheeler Peak", 13167],
  ["NY", "New York", "Mount Marcy", 5343], ["NC", "North Carolina", "Mount Mitchell", 6684], ["ND", "North Dakota", "White Butte", 3506], ["OH", "Ohio", "Campbell Hill", 1548], ["OK", "Oklahoma", "Black Mesa", 4975],
  ["OR", "Oregon", "Mount Hood", 11249], ["PA", "Pennsylvania", "Mount Davis", 3213], ["RI", "Rhode Island", "Jerimoth Hill", 811], ["SC", "South Carolina", "Sassafras Mountain", 3554], ["SD", "South Dakota", "Black Elk Peak", 7244],
  ["TN", "Tennessee", "Kuwohi (Clingmans Dome)", 6643, "", "Kuwohi"], ["TX", "Texas", "Guadalupe Peak", 8751], ["UT", "Utah", "Kings Peak", 13534, "", "King's Peak"], ["VT", "Vermont", "Mount Mansfield", 4395],
  ["VA", "Virginia", "Mount Rogers", 5711], ["WA", "Washington", "Mount Rainier", 14400], ["WV", "West Virginia", "Spruce Knob", 4862], ["WI", "Wisconsin", "Timms Hill", 1951], ["WY", "Wyoming", "Gannett Peak", 13809],
];
const q = `SELECT ?stLabel ?hp ?hpLabel ?coord WHERE { ?st wdt:P31 wd:Q35657 ; wdt:P610 ?hp . ?hp wdt:P625 ?coord . SERVICE wikibase:label { bd:serviceParam wikibase:language "en". } }`;
const b = await sparql("wd-state-highpoints.json", q);
const at = {};
for (const x of b) { const k = x.stLabel.value; if (!at[k]) at[k] = []; at[k].push({ label: x.hpLabel.value, ll: parseWkt(x.coord.value), id: qid(x.hp.value) }); }
const rows = [];
for (const [ab, state, name, ft, note = "", wdName] of HP) {
  const c = (at[state] || []).filter((p) => p.ll);
  const hit = c.find((p) => p.label === (wdName || name)) || c[0];
  if (!hit) throw new Error("no position for " + state);
  rows.push([state, ab, name, ft, hit.ll[0], hit.ll[1], note]);
}
if (rows.length !== 50 || new Set(rows.map((r) => r[1])).size !== 50) throw new Error("not 50 states");
rows.sort((a, b2) => b2[3] - a[3]);
const out = path.join(root, "public/data/static/high-points.json");
fs.writeFileSync(out, JSON.stringify({ credit: "USGS / NGS elevations (US government, public domain); positions from Wikidata (CC0)", built: new Date().toISOString().slice(0, 10), fields: ["state", "ab", "name", "ft", "lat", "lon", "note"], rows }));
console.log(rows.length, "high points,", fs.statSync(out).size, "bytes; highest", rows[0][2], rows[0][3], "lowest", rows[49][2], rows[49][3]);
