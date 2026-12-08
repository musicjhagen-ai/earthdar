// Atlas data from Natural Earth (public domain), as static files in public/data/static/:
//   atlas-countries.json     242 countries and territories (1:50m admin-0): name, capital, population, area, continent, region, color, label point
//   atlas-us-states.json     50 states + DC (1:50m admin-1) as polygons, and the 51 capitals as points (hand-checked table below + populated places)
//   atlas-india-states.json  28 states and 8 union territories (1:50m admin-1), and their capitals as points
// Sources: https://github.com/nvkelso/natural-earth-vector (geojson/ne_50m_admin_0_countries, ne_50m_admin_1_states_provinces, ne_10m_populated_places_simple).
// Natural Earth is in the public domain. Area is computed here from the (unsimplified) outlines, in square kilometers; population is Natural Earth's POP_EST for
// countries and the 2020 US census for states. Statehood years and the state capitals are a small hand-written table (US) / (India).
// Polygons are simplified (Douglas-Peucker, no tool needed) and rounded to 2 decimals.
//   node pipeline/static/build-atlas.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.join(root, "public/data/static");
fs.mkdirSync(out, { recursive: true });
const BASE = "https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/";
const get = async (f) => { const r = await fetch(BASE + f + ".geojson"); if (!r.ok) throw new Error(f + " " + r.status); return r.json(); };

/* ---------- geometry helpers ---------- */
const RAD = Math.PI / 180, R = 6371.0088;
function ringArea(r) { let s = 0; for (let i = 0; i < r.length - 1; i++) { const [x1, y1] = r[i], [x2, y2] = r[i + 1]; s += (x2 - x1) * RAD * (2 + Math.sin(y1 * RAD) + Math.sin(y2 * RAD)); } return Math.abs(s) * R * R / 2; }
const polys = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates);
const areaKm2 = (g) => polys(g).reduce((a, p) => a + ringArea(p[0]) - p.slice(1).reduce((b, h) => b + ringArea(h), 0), 0);
function dp(pts, tol) {
  const keep = new Uint8Array(pts.length); keep[0] = keep[pts.length - 1] = 1;
  const st = [[0, pts.length - 1]];
  while (st.length) {
    const [a, b] = st.pop(); let m = -1, md = 0;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, L = dx * dx + dy * dy;
    for (let i = a + 1; i < b; i++) {
      let t = L ? ((pts[i][0] - ax) * dx + (pts[i][1] - ay) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
      const ex = pts[i][0] - (ax + t * dx), ey = pts[i][1] - (ay + t * dy), d = ex * ex + ey * ey;
      if (d > md) { md = d; m = i; }
    }
    if (m >= 0 && md > tol * tol) { keep[m] = 1; st.push([a, m], [m, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}
const r2 = (x) => Math.round(x * 100) / 100;
function simplify(g, tol, minArea) {
  const ps = polys(g).map((p) => p.map((ring) => {
    let s = dp(ring, tol).map((c) => [r2(c[0]), r2(c[1])]);
    s = s.filter((c, i) => i === 0 || c[0] !== s[i - 1][0] || c[1] !== s[i - 1][1]);
    return s.length >= 4 ? s : null;
  }));
  let kept = ps.filter((p) => p[0] && ringArea(p[0]) > minArea).map((p) => [p[0]].concat(p.slice(1).filter((h) => h && ringArea(h) > minArea)));
  if (!kept.length) { const b = ps.filter((p) => p[0]).sort((a, c) => ringArea(c[0]) - ringArea(a[0]))[0]; if (b) kept = [[b[0]]]; }
  return kept.length === 1 ? { type: "Polygon", coordinates: kept[0] } : { type: "MultiPolygon", coordinates: kept };
}
const write = (name, obj) => { const s = JSON.stringify(obj); fs.writeFileSync(path.join(out, name), s); console.log(name, (s.length / 1024).toFixed(0) + " KB"); };
const rnd = (n, k) => Math.round(n / k) * k;
const ATTR = "Natural Earth (public domain), naturalearthdata.com";

const places = (await get("ne_10m_populated_places_simple")).features;
const place = (name, iso, adm1) => places.find((f) => f.properties.nameascii.replace(/\s+/g, " ") === name && f.properties.iso_a2 === iso && (!adm1 || f.properties.adm1name === adm1));

/* ---------- countries ---------- */
{
  const src = (await get("ne_50m_admin_0_countries")).features;
  const caps = {};
  for (const f of places) {
    const p = f.properties;
    if (p.featurecla === "Admin-0 capital") (caps[p.adm0_a3] = caps[p.adm0_a3] || []).push(p.nameascii.replace(/\s+/g, " "));
  }
  // the "alt" capitals of Natural Earth are not all seats of government: South Africa's three are set by hand, and a few dependencies that have a capital town
  caps.ZAF = ["Pretoria", "Bloemfontein", "Cape Town"];
  const EXTRA = { SSD: "Juba", NRU: "Yaren", GRL: "Nuuk", ABW: "Oranjestad", CUW: "Willemstad", PRI: "San Juan", BMU: "Hamilton", FLK: "Stanley", CYM: "George Town", IMN: "Douglas", JEY: "Saint Helier", GGY: "Saint Peter Port", FRO: "Tórshavn", ALA: "Mariehamn", NCL: "Nouméa", PYF: "Papeete", NIU: "Alofi", COK: "Avarua", GUM: "Hagåtña", SXM: "Philipsburg" };
  for (const k in EXTRA) if (!caps[k]) caps[k] = [EXTRA[k]];
  const features = src.filter((f) => f.properties.CONTINENT !== "Seven seas (open ocean)" || true).map((f) => {
    const p = f.properties, a3 = p.ADM0_A3, o = {};
    o.n = p.NAME; if (p.NAME_LONG && p.NAME_LONG !== p.NAME) o.ln = p.NAME_LONG;
    const c = caps[a3]; if (c) o.cap = c.join(", ");
    if (p.POP_EST > 0) o.pop = p.POP_EST;
    o.a = rnd(areaKm2(f.geometry), areaKm2(f.geometry) > 100000 ? 1000 : areaKm2(f.geometry) > 1000 ? 10 : 1);
    o.ct = p.CONTINENT === "Seven seas (open ocean)" ? "Open ocean" : p.CONTINENT;
    if (p.SUBREGION) o.rg = p.SUBREGION;
    o.iso = a3; o.c = (p.MAPCOLOR7 || 1) - 1;
    if (p.LABEL_X != null) { o.lx = r2(p.LABEL_X); o.ly = r2(p.LABEL_Y); }
    o.lr = p.LABELRANK;
    return { type: "Feature", id: undefined, properties: o, geometry: simplify(f.geometry, 0.04, 0.0006) };
  });
  write("atlas-countries.json", { type: "FeatureCollection", attribution: ATTR, features });
}

/* ---------- admin-1 (US and India) ---------- */
const admin1 = (await get("ne_50m_admin_1_states_provinces")).features;

// US: statehood year [year], 2020 census population, capital (name as in Natural Earth's populated places where it differs: "Saint Paul")
const US = {
  AL: [1819, 5024279, "Montgomery"], AK: [1959, 733391, "Juneau"], AZ: [1912, 7151502, "Phoenix"], AR: [1836, 3011524, "Little Rock"], CA: [1850, 39538223, "Sacramento"],
  CO: [1876, 5773714, "Denver"], CT: [1788, 3605944, "Hartford"], DE: [1787, 989948, "Dover"], FL: [1845, 21538187, "Tallahassee"], GA: [1788, 10711908, "Atlanta"],
  HI: [1959, 1455271, "Honolulu"], ID: [1890, 1839106, "Boise"], IL: [1818, 12812508, "Springfield"], IN: [1816, 6785528, "Indianapolis"], IA: [1846, 3190369, "Des Moines"],
  KS: [1861, 2937880, "Topeka"], KY: [1792, 4505836, "Frankfort"], LA: [1812, 4657757, "Baton Rouge"], ME: [1820, 1362359, "Augusta"], MD: [1788, 6177224, "Annapolis"],
  MA: [1788, 7029917, "Boston"], MI: [1837, 10077331, "Lansing"], MN: [1858, 5706494, "St. Paul"], MS: [1817, 2961279, "Jackson"], MO: [1821, 6154913, "Jefferson City"],
  MT: [1889, 1084225, "Helena"], NE: [1867, 1961504, "Lincoln"], NV: [1864, 3104614, "Carson City"], NH: [1788, 1377529, "Concord"], NJ: [1787, 9288994, "Trenton"],
  NM: [1912, 2117522, "Santa Fe"], NY: [1788, 20201249, "Albany"], NC: [1789, 10439388, "Raleigh"], ND: [1889, 779094, "Bismarck"], OH: [1803, 11799448, "Columbus"],
  OK: [1907, 3959353, "Oklahoma City"], OR: [1859, 4237256, "Salem"], PA: [1787, 13002700, "Harrisburg"], RI: [1790, 1097379, "Providence"], SC: [1788, 5118425, "Columbia"],
  SD: [1889, 886667, "Pierre"], TN: [1796, 6910840, "Nashville"], TX: [1845, 29145505, "Austin"], UT: [1896, 3271616, "Salt Lake City"], VT: [1791, 643077, "Montpelier"],
  VA: [1788, 8631393, "Richmond"], WA: [1889, 7705281, "Olympia"], WV: [1863, 1793716, "Charleston"], WI: [1848, 5893718, "Madison"], WY: [1890, 576851, "Cheyenne"],
  DC: [null, 689545, "Washington"],
};
{
  const feats = [], pts = [];
  for (const f of admin1.filter((x) => x.properties.admin === "United States of America")) {
    const p = f.properties, t = US[p.postal]; if (!t) throw new Error("US? " + p.name);
    const km = areaKm2(f.geometry);
    const o = { n: p.name, ab: p.postal, pop: t[1], a: rnd(km, 10), cap: t[2] === "St. Paul" ? "Saint Paul" : t[2], c: (p.mapcolor9 || 1) - 1 };
    if (t[0]) o.yr = t[0];
    feats.push({ type: "Feature", properties: o, geometry: simplify(f.geometry, 0.03, 0.0004) });
    const pl = places.find((q) => q.properties.iso_a2 === "US" && /capital/.test(q.properties.featurecla) && q.properties.adm1name === p.name);
    if (!pl) throw new Error("capital? " + p.name);
    pts.push({ type: "Feature", properties: { n: o.cap, st: p.name, ab: p.postal }, geometry: { type: "Point", coordinates: [r2(pl.geometry.coordinates[0]), r2(pl.geometry.coordinates[1])] } });
  }
  write("atlas-us-states.json", { type: "FeatureCollection", attribution: ATTR, features: feats, capitals: pts });
}

// India: capital by NE state name (hand-written; Natural Earth's populated places assign some capitals to old state names). Two-capital states keep both.
const IN = {
  "Andhra Pradesh": "Amaravati", "Arunachal Pradesh": "Itanagar", Assam: "Dispur", Bihar: "Patna", Chhattisgarh: "Raipur", Goa: "Panaji", Gujarat: "Gandhinagar", Haryana: "Chandigarh",
  "Himachal Pradesh": "Shimla", Jharkhand: "Ranchi", Karnataka: "Bengaluru", Kerala: "Thiruvananthapuram", "Madhya Pradesh": "Bhopal", Maharashtra: "Mumbai", Manipur: "Imphal",
  Meghalaya: "Shillong", Mizoram: "Aizawl", Nagaland: "Kohima", Odisha: "Bhubaneswar", Punjab: "Chandigarh", Rajasthan: "Jaipur", Sikkim: "Gangtok", "Tamil Nadu": "Chennai",
  Telangana: "Hyderabad", Tripura: "Agartala", "Uttar Pradesh": "Lucknow", Uttarakhand: "Dehradun", "West Bengal": "Kolkata",
  "Andaman and Nicobar": "Port Blair", Chandigarh: "Chandigarh", "Dadra and Nagar Haveli and Daman and Diu": "Daman", Delhi: "New Delhi", "Jammu and Kashmir": "Srinagar, Jammu",
  Ladakh: "Leh", Lakshadweep: "Kavaratti", Puducherry: "Puducherry",
};
const INPLACE = { Dehradun: "Dehra Dun", Shimla: "Simla", Mumbai: "Mumbai", Daman: "Daman", Panaji: "Panaji", Srinagar: "Srinagar", Bhubaneswar: "Bhubaneshwar" };
{
  const feats = [], pts = [], seen = new Set();
  for (const f of admin1.filter((x) => x.properties.admin === "India")) {
    const p = f.properties, cap = IN[p.name]; if (!cap) throw new Error("India? " + p.name);
    const o = { n: p.name === "Andaman and Nicobar" ? "Andaman and Nicobar Islands" : p.name, t: p.type_en === "Union Territory" && p.name !== "Himachal Pradesh" ? "Union Territory" : "State", cap, a: rnd(areaKm2(f.geometry), 10) };
    if (p.postal && p.postal !== "null") o.ab = p.postal; else if (p.iso_3166_2) o.ab = p.iso_3166_2.replace("IN-", "");
    feats.push({ type: "Feature", properties: o, geometry: simplify(f.geometry, 0.03, 0.0004) });
    for (const cn of cap.split(", ")) {
      if (seen.has(cn)) continue; seen.add(cn);
      const q = places.find((x) => x.properties.iso_a2 === "IN" && (x.properties.nameascii === cn || x.properties.nameascii === INPLACE[cn]));
      if (!q) { console.warn("no point for", cn); continue; }
      pts.push({ type: "Feature", properties: { n: cn, st: p.name }, geometry: { type: "Point", coordinates: [r2(q.geometry.coordinates[0]), r2(q.geometry.coordinates[1])] } });
    }
  }
  // Natural Earth has one map color for every Indian state: a greedy coloring over shared outline points instead
  const key = (c) => c[0].toFixed(2) + "," + c[1].toFixed(2), owners = new Map(), srcGeom = admin1.filter((x) => x.properties.admin === "India");
  srcGeom.forEach((f, i) => polys(f.geometry).forEach((pl) => pl.forEach((r) => r.forEach((c) => { const k = key(c); (owners.get(k) || owners.set(k, new Set()).get(k)).add(i); }))));
  const nb = srcGeom.map(() => new Set()); owners.forEach((set) => { if (set.size > 1) for (const a of set) for (const b of set) if (a !== b) nb[a].add(b); });
  const col = []; srcGeom.forEach((_, i) => { let c = 0; while ([...nb[i]].some((j) => col[j] === c)) c++; col[i] = c; feats[i].properties.c = c % 8; });
  write("atlas-india-states.json", { type: "FeatureCollection", attribution: ATTR + ". Borders as drawn by Natural Earth", features: feats, capitals: pts });
}
