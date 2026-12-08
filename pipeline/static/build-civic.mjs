// Three US "civic" data files for public/js/layers/civic.js. All sources are public domain or CC0:
//   congress-districts.json  the 119th Congress: Census cartographic boundary file cb_2024_us_cd119_20m (public domain, US Census Bureau)
//                            + the sitting members from the congress-legislators dataset (CC0, github.com/unitedstates/congress-legislators)
//   zip-codes.json           every ZIP Code Tabulation Area (ZCTA): Census 2024 Gazetteer (centroid), ACS 5-year B01003 (population),
//                            Census 2020 ZCTA relationship files (county and place with the most land): all public domain
//   area-codes.json          US area codes: the places that list each code on Wikidata (CC0, one query per leading digit); the state of a code comes from the nearest ZCTA (Census). Toll-free, N11 and other non-geographic codes are dropped.
//   node pipeline/static/build-civic.mjs [--refresh]     downloads are cached in ~/.cache/earthdar-civic (outside the repo)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { readShapefile, simplifyRing, STATE_BY_FIPS } from "./civic-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.join(root, "public", "data", "static");
const cache = path.join(os.homedir(), ".cache", "earthdar-civic");
fs.mkdirSync(cache, { recursive: true });
const refresh = process.argv.includes("--refresh");
const built = new Date().toISOString().slice(0, 10);
const UA = { "User-Agent": "earthdar-build/1.0 (static data build)" };

async function cached(name, url, hours = 24 * 30) {
  const f = path.join(cache, name);
  if (!refresh && fs.existsSync(f) && Date.now() - fs.statSync(f).mtimeMs < hours * 3600e3) return fs.readFileSync(f);
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(name + " " + r.status);
  const b = Buffer.from(await r.arrayBuffer());
  fs.writeFileSync(f, b);
  return b;
}
function unzip(buf, want) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a zip");
  let p = buf.readUInt32LE(e + 16);
  const n = buf.readUInt16LE(e + 10);
  for (let i = 0; i < n; i++) {
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), xl = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lh = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nl);
    if (want.test(name)) {
      const ln = buf.readUInt16LE(lh + 26), lx = buf.readUInt16LE(lh + 28), ds = lh + 30 + ln + lx, raw = buf.subarray(ds, ds + csize);
      return method === 0 ? raw : zlib.inflateRawSync(raw);
    }
    p += 46 + nl + xl + cl;
  }
  throw new Error("file not in zip: " + want);
}
const write = (name, obj) => { const t = JSON.stringify(obj); fs.writeFileSync(path.join(out, name), t); console.log("wrote " + name + " " + (t.length / 1024).toFixed(0) + " KB"); };

/* ================= 1. Congressional districts ================= */
async function districts() {
  const zip = await cached("cb_2024_us_cd119_20m.zip", "https://www2.census.gov/geo/tiger/GENZ2024/shp/cb_2024_us_cd119_20m.zip");
  const { shapes, rows } = readShapefile(unzip(zip, /\.shp$/), unzip(zip, /\.dbf$/));
  const L = JSON.parse((await cached("legislators-current.json", "https://unitedstates.github.io/congress-legislators/legislators-current.json", 24)).toString("utf8"));
  const pl = (p) => (p === "Democrat" ? "D" : p === "Republican" ? "R" : p === "Independent" ? "I" : (p || "?")[0]);
  const reps = {}, senate = {};
  for (const x of L) {
    const t = x.terms[x.terms.length - 1], nm = x.name.official_full || (x.name.first + " " + x.name.last);
    if (t.type === "rep") reps[t.state + "-" + t.district] = { m: nm, p: pl(t.party), u: t.url || "" };
    else if (t.type === "sen") (senate[t.state] = senate[t.state] || []).push([nm, pl(t.party), t.state_rank === "senior" ? 0 : 1]);
  }
  for (const k of Object.keys(senate)) senate[k] = senate[k].sort((a, b) => a[2] - b[2]).map((x) => [x[0], x[1]]);
  const features = [];
  rows.forEach((r, i) => {
    const st = STATE_BY_FIPS[r.STATEFP]; if (!st) return;
    const dn = +r.CD119FP, d = dn === 98 ? 0 : dn;                 // 00 at large; 98 = the delegate of DC and the territories
    const rep = reps[st + "-" + d];
    const g = shapes[i].map((poly) => poly.map(simplifyRing).filter((rg) => rg.length >= 4)).filter((poly) => poly.length && poly[0].length >= 4);
    if (!g.length) return;
    const geometry = g.length === 1 ? { type: "Polygon", coordinates: g[0] } : { type: "MultiPolygon", coordinates: g };
    const atLarge = dn === 0 || dn === 98;
    features.push({ type: "Feature", properties: { s: st, d: atLarge ? 0 : dn, al: atLarge ? 1 : 0, dl: dn === 98 ? 1 : 0, m: rep ? rep.m : "", p: rep ? rep.p : "", u: rep ? rep.u : "" }, geometry });
  });
  const tally = {}; features.forEach((f) => { const p = f.properties.p || "V"; tally[p] = (tally[p] || 0) + 1; });
  console.log("districts " + features.length, JSON.stringify(tally));
  if (features.length < 435) throw new Error("fewer than 435 districts");
  write("congress-districts.json", { type: "FeatureCollection", congress: 119, built, credit: "US Census Bureau cartographic boundary file cb_2024_us_cd119_20m (public domain); members: congress-legislators (CC0)", senate, features });
}

/* ================= 2. ZIP codes (ZCTA) ================= */
const trimPlace = (n) => n.replace(/\s+(metropolitan|consolidated|unified|urban)\s.*$/i, "").replace(/\s+(city|town|village|CDP|borough|municipality|township|comunidad|zona urbana|plantation)(\s*\(.*\))?$/i, "").replace(/\s+\(balance\)$/i, "").trim();
async function zips() {
  const gaz = unzip(await cached("2024_Gaz_zcta_national.zip", "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_Gaz_zcta_national.zip"), /\.txt$/).toString("utf8").split(/\r?\n/);
  const acs = (await cached("acs5-b01003.dat", "https://www2.census.gov/programs-surveys/acs/summary_file/2024/table-based-SF/data/5YRData/acsdt5y2024-b01003.dat", 24 * 90)).toString("utf8").split(/\r?\n/);
  const pop = {}; for (const l of acs) if (l.startsWith("860Z200US")) { const c = l.split("|"); pop[l.slice(9, 14)] = c[1] === "" || /^[-*]/.test(c[1]) ? null : +c[1]; }
  const REL = "https://www2.census.gov/geo/docs/maps-data/data/rel2020/zcta520/";
  const best = (text, nameIdx, idIdx) => {
    const res = {};
    for (const l of text.split(/\r?\n/).slice(1)) {
      const c = l.split("|"); const z = c[1]; if (!z || z.length !== 5) continue;
      if (!c[idIdx]) continue; const a = +c[16] || 0; if (!res[z] || a > res[z].a) res[z] = { a, id: c[idIdx], n: c[nameIdx] };
    }
    return res;
  };
  const cty = best((await cached("zcta-county.txt", REL + "tab20_zcta520_county20_natl.txt")).toString("utf8").replace(/^\uFEFF/, ""), 10, 9);
  const plc = best((await cached("zcta-place.txt", REL + "tab20_zcta520_place20_natl.txt")).toString("utf8").replace(/^\uFEFF/, ""), 10, 9);
  /* a ZCTA no Census place overlaps (most rural ones) takes the nearest place of its state: the Gazetteer's place centroids, a 1-degree grid */
  const gp = unzip(await cached("2024_Gaz_place_national.zip", "https://www2.census.gov/geo/docs/maps-data/data/gazetteer/2024_Gazetteer/2024_Gaz_place_national.zip"), /\.txt$/).toString("utf8").split(/\r?\n/).slice(1).map((l) => l.split("\t")).filter((c) => c.length > 11)
    .map((c) => ({ st: c[0].trim(), n: trimPlace(c[3].trim()), lat: +c[10], lon: +c[11] })).filter((p) => isFinite(p.lat));
  const pg = new Map(); for (const p of gp) { const k = Math.floor(p.lon) + "," + Math.floor(p.lat); if (!pg.has(k)) pg.set(k, []); pg.get(k).push(p); }
  const nearPlace = (lat, lon, st) => {
    for (let rad = 0; rad <= 3; rad++) {
      let best = null, bd = Infinity;
      for (let dx = -rad; dx <= rad; dx++) for (let dy = -rad; dy <= rad; dy++) {
        if (rad && Math.abs(dx) !== rad && Math.abs(dy) !== rad) continue;
        for (const p of pg.get((Math.floor(lon) + dx) + "," + (Math.floor(lat) + dy)) || []) { if (p.st !== st) continue; const d = ((p.lon - lon) * Math.cos((lat * Math.PI) / 180)) ** 2 + (p.lat - lat) ** 2; if (d < bd) { bd = d; best = p; } }
      }
      if (best) return best.n;
    }
    return "";
  };
  const cities = [], cityIx = new Map(), counties = [], countyIx = new Map();
  const ix = (arr, map, key, val) => { if (!map.has(key)) { map.set(key, arr.length); arr.push(val); } return map.get(key); };
  const rows = [];
  for (const l of gaz.slice(1)) {
    const c = l.split("\t"); if (c.length < 7) continue;
    const z = c[0].trim(), lat = +c[5], lon = +c[6]; if (!/^\d{5}$/.test(z) || !isFinite(lat)) continue;
    const co = cty[z]; if (!co) continue;
    const st = STATE_BY_FIPS[co.id.slice(0, 2)] || "";
    const cn = ix(counties, countyIx, co.id, [co.n, st]);
    const pn = (plc[z] && plc[z].n ? trimPlace(plc[z].n) : "") || nearPlace(lat, lon, st);
    const ci = pn ? ix(cities, cityIx, pn + "|" + st, pn) : -1;
    rows.push([z, Math.round(lat * 1000) / 1000, Math.round(lon * 1000) / 1000, pop[z] == null ? 0 : pop[z], ci, cn]);
  }
  rows.sort((a, b) => (a[0] < b[0] ? -1 : 1));
  console.log("zcta rows " + rows.length + ", cities " + cities.length + ", counties " + counties.length);
  if (rows.length < 32000) throw new Error("too few ZCTAs");
  write("zip-codes.json", { credit: "US Census Bureau: 2024 Gazetteer, ACS 5-year 2020-2024 B01003, 2020 ZCTA relationship files (public domain)", built, fields: ["zip", "lat", "lon", "pop", "city", "county"], cities, counties, rows });
  return { rows, cities, counties };
}

/* ================= 3. Area codes (Wikidata places that list the code) ================= */
const NOT_GEO = new Set(["200", "300", "400", "500", "600", "700", "800", "900", "822", "833", "844", "855", "866", "877", "880", "881", "882", "883", "884", "885", "886", "887", "888", "889", "976"]);
const geoCode = (c) => /^[2-9][0-8][0-9]$/.test(c) && c[1] !== c[2] && !NOT_GEO.has(c);
const STATE_NAME = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico", VI: "US Virgin Islands", GU: "Guam", AS: "American Samoa", MP: "Northern Mariana Islands" };
async function areaCodes(Z) {
  const pts = [];                                                  // [code, lon, lat]
  for (let d = 2; d <= 9; d++) {
    const q = 'SELECT ?code ?c WHERE { ?a wdt:P473 ?code . FILTER(regex(?code,"^' + d + '[0-9]{2}$")) ?a wdt:P17 wd:Q30 . ?a wdt:P625 ?c }';
    const buf = await cached("wikidata-ac-" + d + ".json", "https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(q), 24 * 30);
    const seen = new Set();
    for (const b of JSON.parse(buf.toString("utf8")).results.bindings) {
      const m = /Point\(([-0-9.]+) ([-0-9.]+)\)/.exec(b.c.value); if (!m) continue;
      const code = b.code.value; if (!geoCode(code)) continue;
      const lon = +m[1], lat = +m[2], k = code + "|" + lon.toFixed(3) + "|" + lat.toFixed(3);
      if (seen.has(k)) continue; seen.add(k); pts.push([code, lon, lat]);
    }
  }
  /* nearest ZCTA for a point: a 1-degree grid */
  const grid = new Map(), gk = (x, y) => Math.floor(x) + "," + Math.floor(y);
  Z.rows.forEach((r, i) => { const k = gk(r[2], r[1]); if (!grid.has(k)) grid.set(k, []); grid.get(k).push(i); });
  const near = (lon, lat) => {
    const k0 = Math.floor(lon), k1 = Math.floor(lat), cl = Math.cos((lat * Math.PI) / 180);
    for (let rad = 0; rad <= 4; rad++) {
      let best = -1, bd = Infinity;
      for (let dx = -rad; dx <= rad; dx++) for (let dy = -rad; dy <= rad; dy++) {
        if (rad && Math.abs(dx) !== rad && Math.abs(dy) !== rad) continue;
        for (const i of grid.get((k0 + dx) + "," + (k1 + dy)) || []) { const r = Z.rows[i], d = ((r[2] - lon) * cl) ** 2 + (r[1] - lat) ** 2; if (d < bd) { bd = d; best = i; } }
      }
      if (best >= 0 && (rad > 0 || bd < 0.04)) return bd < 4 ? best : -1;
    }
    return -1;
  };
  const by = {};
  for (const [c, lon, lat] of pts) {
    const i = near(lon, lat); if (i < 0) continue;                  // not within ~2 degrees of any ZCTA: a bad coordinate
    const r = Z.rows[i], co = Z.counties[r[5]], b = (by[c] = by[c] || { c, lon: [], lat: [], st: {}, pts: [] });
    b.lon.push(lon); b.lat.push(lat); b.pts.push([Math.round(lon * 100) / 100, Math.round(lat * 100) / 100]);
    b.st[co[1]] = (b.st[co[1]] || 0) + 1;
    const cn = r[4] >= 0 ? Z.cities[r[4]] + ", " + co[1] : ""; if (cn) 0;
  }
  const med = (a) => { const s = a.slice().sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };
  const codes = Object.values(by).map((b) => {
    const n = b.pts.length, sts = Object.entries(b.st).sort((x, y) => y[1] - x[1]).filter((e, k) => k === 0 || e[1] / n >= 0.05).map((e) => e[0]);
    return { c: b.c, ll: [Math.round(med(b.lon) * 100) / 100, Math.round(med(b.lat) * 100) / 100], n, st: sts, pts: b.pts };
  }).sort((a, b) => (a.c < b.c ? -1 : 1));
  /* a color from 10 for each code, none the same as a nearby code (greedy on the 7 nearest centers) */
  const NC = 10, col = {};
  for (const a of codes) {
    const used = new Array(NC).fill(0);
    codes.filter((b) => b !== a && col[b.c] != null).map((b) => [Math.hypot((b.ll[0] - a.ll[0]) * 0.8, b.ll[1] - a.ll[1]), b]).sort((x, y) => x[0] - y[0]).slice(0, 7).forEach(([d, b], k) => { used[col[b.c]] += 8 - k; });
    col[a.c] = used.indexOf(Math.min(...used));
    a.k = col[a.c];
  }
  const stateCount = new Set(codes.flatMap((a) => a.st));
  console.log("area codes " + codes.length + ", places " + codes.reduce((s, a) => s + a.n, 0) + ", states " + stateCount.size);
  if (codes.length < 300) throw new Error("too few area codes");
  write("area-codes.json", { credit: "Wikidata (CC0); state from the nearest Census ZCTA (public domain)", built, states: STATE_NAME, codes });
}

const which = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const all = !which.length;
if (all || which.includes("districts")) await districts();
const Z = all || which.includes("zip") || which.includes("area") ? await zips() : null;
if (all || which.includes("area")) await areaCodes(Z);
