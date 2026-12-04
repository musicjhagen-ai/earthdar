// Parsing and grouping for the speed camera and license plate camera layers (pipeline/cameras/build-cameras.mjs, tools/cameras.test.mjs).
// Source: OpenStreetMap (c) OpenStreetMap contributors, ODbL, read through the Overpass API. Pure functions only: no network, no files.
//
// What counts as a camera (tags as OpenStreetMap documents them):
//   speed        highway=speed_camera (enforcement=maxspeed or no enforcement tag), or a member with role "device" of a relation type=enforcement +
//                enforcement=maxspeed; man_made=surveillance with enforcement=maxspeed
//   average      the same with enforcement=average_speed (section control: two or more cameras measure the average speed)
//   red light    enforcement=traffic_signals (or red_light) on a highway=speed_camera / man_made=surveillance node, or on the relation it belongs to
//   plate reader man_made=surveillance with surveillance:type=ALPR (DeFlock.me and the OSM wiki; ANPR is the same thing in the UK and Europe)
// Output rows (arrays, to keep the files small):
//   speed  [lon, lat, type ("s" speed, "a" average speed, "r" red light), maxspeed text, direction text, operator, osm id ("n123", "w45", "r6")]
//   plate  [lon, lat, direction text, brand, operator, osm id]
// Both are cut into 10-degree cells: cells/<x>_<y>.json with x = floor((lon + 180) / 10), y = floor((lat + 90) / 10).

export const CELL = 10;
export const COLS = ["::type", "::id", "::lat", "::lon", "highway", "man_made", "enforcement", "surveillance:type", "maxspeed", "direction", "camera:direction", "operator", "brand", "manufacturer"];
const COL_LIST = COLS.map((c) => (c.startsWith("::") ? c : '"' + c + '"')).join(",");

const HEAD = '[out:csv(' + COL_LIST + ';false;"\\t")][timeout:900][maxsize:2147483648];';
const ENF = "^(maxspeed|average_speed|traffic_signals|red_light)$";
const REL_ENF = "^(maxspeed|average_speed|traffic_signals|red_light)$";
/** the three Overpass requests (one global query each) */
export const QUERIES = {
  speed: HEAD + '(nwr["highway"="speed_camera"];nwr["man_made"="surveillance"]["enforcement"~"' + ENF + '"];);out center;',
  plates: HEAD + '(nwr["surveillance:type"~"^(ALPR|ANPR|alpr|anpr)$"];);out center;',
  devices: HEAD + 'rel["type"="enforcement"]["enforcement"~"' + REL_ENF + '"]->.r;node(r.r:"device");out;',
  relations: '[out:json][timeout:900][maxsize:2147483648];rel["type"="enforcement"]["enforcement"~"' + REL_ENF + '"];out body;',
};

const clean = (s, n) => String(s == null ? "" : s).replace(/[\t\r\n]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
const r5 = (x) => Math.round(Number(x) * 1e5) / 1e5;

/** Overpass CSV text (tab separated, no header, columns COLS) into objects; a row with the wrong number of columns or no position is skipped */
export function parseCsv(text) {
  const out = [];
  for (const line of String(text).split("\n")) {
    if (!line) continue;
    const f = line.split("\t");
    if (f.length !== COLS.length) continue;
    const lat = parseFloat(f[2]), lon = parseFloat(f[3]);
    if (!isFinite(lat) || !isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180 || (lat === 0 && lon === 0)) continue;
    const o = { type: f[0], id: f[1], lat, lon };
    for (let i = 4; i < COLS.length; i++) o[COLS[i]] = f[i];
    out.push(o);
  }
  return out;
}

/** "n123" for node 123, "w45" for a way, "r6" for a relation (the way the OpenStreetMap editor links are made) */
export const osmId = (o) => (o.type === "node" ? "n" : o.type === "way" ? "w" : "r") + o.id;
export const osmUrl = (id) => "https://www.openstreetmap.org/" + ({ n: "node", w: "way", r: "relation" }[id[0]] || "node") + "/" + id.slice(1);
export const osmEditUrl = (id) => "https://www.openstreetmap.org/edit?" + ({ n: "node", w: "way", r: "relation" }[id[0]] || "node") + "=" + id.slice(1);

/** what kind of enforcement a camera does: "s" speed, "a" average speed (section control), "r" red light, or null when it is none of them */
export function speedType(tags, relEnforcement) {
  const e = String(relEnforcement || tags.enforcement || "").toLowerCase();
  if (e === "traffic_signals" || e === "red_light") return "r";
  if (e === "average_speed") return "a";
  if (e === "maxspeed" || (!e && tags.highway === "speed_camera")) return "s";
  if (tags.highway === "speed_camera" && !e) return "s";
  return null;
}
const isPlateTag = (v) => /^(alpr|anpr)$/i.test(String(v || ""));

/** a direction as the map shows it: degrees ("90") or a compass word, trimmed; the OpenStreetMap values forward / backward are kept as they are */
export function cleanDir(v) {
  const s = clean(v, 14).toLowerCase();
  if (!s) return "";
  if (/^-?\d+(\.\d+)?$/.test(s)) { const d = ((Math.round(Number(s)) % 360) + 360) % 360; return String(d); }
  return s;
}
/** "Flock Safety", "flock safety inc." and "FLOCK" are one brand; other names are kept as written (title case when typed in capitals) */
export function brandName(v) {
  const s = clean(v, 40);
  if (!s) return "";
  if (/\bflock\b/i.test(s)) return "Flock Safety";
  if (/motorola|vigilant/i.test(s)) return /vigilant/i.test(s) ? "Vigilant (Motorola Solutions)" : "Motorola Solutions";
  if (/axon|fleetcam/i.test(s)) return "Axon";
  if (/genetec/i.test(s)) return "Genetec";
  if (/leonardo|elsag/i.test(s)) return "Leonardo (Elsag)";
  if (/rekor/i.test(s)) return "Rekor";
  if (/neology/i.test(s)) return "Neology";
  if (s === s.toUpperCase() && s.length > 4) return s.toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
  return s;
}

/**
 * Speed rows from the main query rows (plus the relation info).
 *   rel: Map node id ("123") -> { enf, maxspeed } from the enforcement relations; devices: the node rows of the "device" members
 * A camera is listed once, by its OpenStreetMap id.
 */
export function speedRows(nodeRows, rel = new Map(), devices = []) {
  const seen = new Set(), out = [];
  for (const o of nodeRows.concat(devices)) {
    const id = osmId(o);
    if (seen.has(id)) continue;
    const r = o.type === "node" ? rel.get(o.id) : null;
    const t = speedType({ highway: o.highway, enforcement: o.enforcement }, r && r.enf);
    if (!t) continue;
    if (isPlateTag(o["surveillance:type"]) && o.highway !== "speed_camera" && !r) continue;   // a plate reader with a stray enforcement tag is a plate reader
    seen.add(id);
    const ms = clean(o.maxspeed || (r && r.maxspeed), 12);
    out.push([r5(o.lon), r5(o.lat), t, ms, cleanDir(o.direction || o["camera:direction"]), clean(o.operator, 50), id]);
  }
  return out;
}
/** plate reader rows */
export function plateRows(rows) {
  const seen = new Set(), out = [];
  for (const o of rows) {
    if (!isPlateTag(o["surveillance:type"])) continue;
    const id = osmId(o);
    if (seen.has(id)) continue;
    seen.add(id);
    out.push([r5(o.lon), r5(o.lat), cleanDir(o.direction || o["camera:direction"]), brandName(o.manufacturer || o.brand), clean(o.operator, 50), id]);
  }
  return out;
}
/** relation JSON from Overpass into Map member node id -> { enf, maxspeed } (members with role "device") */
export function relationInfo(json) {
  const m = new Map();
  for (const e of (json && json.elements) || []) {
    if (e.type !== "relation") continue;
    const tags = e.tags || {};
    for (const mem of e.members || []) if (mem.type === "node" && mem.role === "device") m.set(String(mem.ref), { enf: tags.enforcement, maxspeed: tags.maxspeed || "" });
  }
  return m;
}

export const cellKey = (lon, lat, size = CELL) => Math.floor((lon + 180) / size) + "_" + Math.floor((lat + 90) / size);
/** rows into Map cell key -> rows */
export function groupCells(rows, size = CELL) {
  const g = new Map();
  for (const r of rows) { const k = cellKey(r[0], r[1], size); if (!g.has(k)) g.set(k, []); g.get(k).push(r); }
  return g;
}

// ---------------------------------------------------------------------------------------------------------------- cities
const STATES = {
  US: { Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT", Delaware: "DE", "District of Columbia": "DC", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN", Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR", Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY" },
  CA: { Alberta: "AB", "British Columbia": "BC", Manitoba: "MB", "New Brunswick": "NB", "Newfoundland and Labrador": "NL", "Nova Scotia": "NS", Ontario: "ON", "Prince Edward Island": "PE", Quebec: "QC", Saskatchewan: "SK" },
  AU: { "New South Wales": "NSW", Victoria: "VIC", Queensland: "QLD", "Western Australia": "WA", "South Australia": "SA", Tasmania: "TAS", "Australian Capital Territory": "ACT", "Northern Territory": "NT" },
};
/** "AZ" for Arizona (US states, Canadian provinces, Australian states), else the region as it is */
export const regionCode = (cc, region) => (STATES[cc] && STATES[cc][region]) || "";
export const slugify = (s) => String(s).normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/ß/g, "ss").replace(/ø/g, "o").replace(/æ/g, "ae").replace(/ł/g, "l").replace(/đ/g, "d").toLowerCase().replace(/&/g, " and ").replace(/['’.]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
/** "Phoenix, AZ" in the US, Canada and Australia; "Leeds, United Kingdom" elsewhere (the country is spelled out) */
export function placeLabel(c) { return c.name + ", " + (c.code || c.country); }

const KM = 111.195;
export const distKm = (lat1, lon1, lat2, lon2) => { const dx = (lon2 - lon1) * Math.cos(((lat1 + lat2) / 2) * Math.PI / 180), dy = lat2 - lat1; return KM * Math.sqrt(dx * dx + dy * dy); };

/** the search radius (km) that counts for a place of this size: a big city has a big built-up area */
export const radiusFor = (pop) => (pop >= 2e6 ? 25 : pop >= 6e5 ? 18 : pop >= 2e5 ? 13 : 9);

/**
 * Cameras per place. places: [{ name, cc, country, region, lat, lon, pop }]; groups: { name: rows }. Returns copies of the places with one count per group.
 * A camera counts for ONE place: the one whose search radius (radiusFor) it lies deepest inside, so a suburb does not count again what its city has.
 */
export function countByPlace(places, groups) {
  const G = 0.25, REACH = 4;   // degrees per index cell; cells to look around (more than the biggest radius, up to 60 degrees north)
  const out = places.map((p) => { const o = { ...p }; for (const n of Object.keys(groups)) o[n] = 0; return o; });
  const pidx = new Map();
  places.forEach((p, i) => { const k = Math.floor(p.lon / G) + "," + Math.floor(p.lat / G); if (!pidx.has(k)) pidx.set(k, []); pidx.get(k).push(i); });
  for (const [name, rows] of Object.entries(groups)) {
    for (const r of rows) {
      const cx = Math.floor(r[0] / G), cy = Math.floor(r[1] / G);
      let best = -1, bd = 1e9;
      for (let dx = -REACH; dx <= REACH; dx++) for (let dy = -REACH; dy <= REACH; dy++) for (const i of pidx.get((cx + dx) + "," + (cy + dy)) || []) {
        const p = places[i], share = distKm(r[1], r[0], p.lat, p.lon) / radiusFor(p.pop);
        if (share <= 1 && share < bd) { bd = share; best = i; }
      }
      if (best >= 0) out[best][name]++;
    }
  }
  return out;
}

/** drop a place that lies within `km` of a bigger one that is kept (Mesa stays next to Phoenix at 25 km; a village 6 km from a city goes) */
export function thinPlaces(places, km = 12) {
  const kept = [];
  for (const p of places) if (!kept.some((q) => Math.abs(q.lat - p.lat) < 0.3 && distKm(q.lat, q.lon, p.lat, p.lon) < km)) kept.push(p);
  return kept;
}
