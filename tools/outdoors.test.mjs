// node --test tools/outdoors.test.mjs : the outdoors layers (public/js/layers/outdoors.js), their builders' pure functions (pipeline/static/outdoors-lib.mjs) and the data files they read
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { parseWkt, eleMeters, isoSub, cleanUrl, titleCase, springTemp, parseSprings, mergeVenues, isSeasonItem, mergeAreas, distKm, unzip, xlsxRows, r3, toFeet } from "../pipeline/static/outdoors-lib.mjs";

const root = new URL("../", import.meta.url);
const XLSX = path.join(os.homedir(), ".cache", "earthdar-build", "ncei-thermal-springs.xlsx");
const data = (n) => JSON.parse(fs.readFileSync(new URL("public/data/static/" + n, root), "utf8"));
const have = (n) => fs.existsSync(new URL("public/data/static/" + n, root));

/* ---------- the layer file: load it with a fake window ---------- */
const registered = [];
const mod = { exports: {} };
new Function("module", "window", fs.readFileSync(new URL("public/js/layers/outdoors.js", root), "utf8"))(mod, { Earthdar: { register: (l) => registered.push(l) } });
const L = mod.exports;

test("the five layers register with the catalog fields on one line", () => {
  assert.deepEqual(registered.map((l) => l.id), ["fourteeners", "high-points", "stadiums", "ski-resorts", "hot-springs"]);
  const text = fs.readFileSync(new URL("public/js/layers/outdoors.js", root), "utf8");
  for (const l of registered) {
    assert.equal(l.cat, "earth"); assert.equal(l.kind, "points"); assert.ok(l.label && l.title && l.help);
    assert.ok(text.split("\n").some((x) => x.includes('id: "' + l.id + '",') && x.includes('label: "' + l.label + '"') && x.includes('title: "' + l.title + '"') && x.includes('kind: "points"') && x.includes('cat: "earth"')), l.id + " definition line");
  }
});

test("elevation text, colors and sizes", () => {
  assert.equal(L.elevText(14440), "14,440 ft (4,401 m)");
  assert.equal(L.elevText(null), "");
  assert.match(L.elevColor(0), /^rgb\(47,158,68\)$/);
  assert.equal(L.elevColor(14000), "rgb(224,49,49)");
  assert.equal(L.elevColor(99999), "rgb(134,46,156)");
  assert.equal(L.elevColor(-5), L.elevColor(0));
  assert.equal(L.skiSize(0), "S"); assert.equal(L.skiSize(3), "S"); assert.equal(L.skiSize(4), "M"); assert.equal(L.skiSize(9), "M"); assert.equal(L.skiSize(10), "L");
});

test("hot spring bands, colors and text", () => {
  assert.equal(L.springBand(103, ""), "warm"); assert.equal(L.springBand(104, ""), "hot"); assert.equal(L.springBand(null, "H"), "hot"); assert.equal(L.springBand(null, "B"), "hot"); assert.equal(L.springBand(null, "W"), "warm"); assert.equal(L.springBand(null, ""), "warm");
  assert.equal(L.springColor(200, ""), "#c92a2a"); assert.equal(L.springColor(120, ""), "#f76707"); assert.equal(L.springColor(90, ""), "#fcc419");
  assert.equal(L.springTempText(198, 92, ""), "198 °F (92 °C)"); assert.equal(L.springTempText(null, null, "B"), "Boiling"); assert.equal(L.springTempText(null, null, ""), "");
  assert.ok(L.springSort(200, "") > L.springSort(null, "H") && L.springSort(null, "H") > L.springSort(null, "W") && L.springSort(null, "W") > L.springSort(null, ""));
});

test("search score, scope, labels, same-spot spread, places", () => {
  assert.equal(L.textScore("Mount Elbert", "mount elbert"), 0); assert.equal(L.textScore("Mount Elbert", "mount"), 1); assert.equal(L.textScore("Mount Elbert", "elb"), 2); assert.equal(L.textScore("Mount Elbert", "bert"), 3); assert.equal(L.textScore("Mount Elbert", "x"), 9); assert.equal(L.textScore("Los Angeles Lakers", "laker"), 2);
  assert.equal(L.inScope({ st: "CO" }, "co"), true); assert.equal(L.inScope({ st: "AK" }, "co"), false); assert.equal(L.inScope({ st: "AK" }, "all"), true);
  assert.equal(L.shortLabel("Mount Elbert"), "Mt Elbert"); assert.equal(L.shortLabel("Longs Peak"), "Longs Peak");
  const s = L.spread([[1, 2], [1, 2], [3, 4], [1, 2]], 0.001);
  assert.deepEqual(s[0], [1, 2]); assert.ok(Math.abs(s[1][0] - 1.001) < 1e-12 && s[1][1] === 2); assert.deepEqual(s[2], [3, 4]); assert.ok(Math.abs(s[3][0] - 1.002) < 1e-12);
  assert.equal(L.placeName("CO"), "Colorado"); assert.equal(L.placeName("BC", "CA"), "British Columbia"); assert.equal(L.placeName("ZZ"), "ZZ"); assert.equal(L.placeName(""), "");
  const o = L.osmLink([-106.445, 39.118]); assert.match(o.href, /mlat=39\.118&mlon=-106\.445#map=14\/39\.118\/-106\.445$/);
});

/* ---------- the builders' helpers ---------- */
test("Wikidata points, OSM elevations, ISO codes, links", () => {
  assert.deepEqual(parseWkt("Point(-106.445277777 39.117777777)"), [39.118, -106.445]);
  assert.equal(parseWkt("Point(200 10)"), null); assert.equal(parseWkt("nonsense"), null); assert.equal(parseWkt(undefined), null);
  assert.equal(eleMeters("4401.2"), 4401.2); assert.equal(eleMeters("4401 m"), 4401); assert.ok(Math.abs(eleMeters("14439 ft") - 4401.1) < 0.2); assert.equal(eleMeters("high"), null); assert.equal(eleMeters(""), null);
  assert.equal(isoSub("US-CO"), "CO"); assert.equal(isoSub("CA-BC"), "BC"); assert.equal(isoSub("MX-JAL"), ""); assert.equal(isoSub(null), "");
  assert.equal(cleanUrl("https://www.vail.com/"), "https://www.vail.com/"); assert.equal(cleanUrl("vail.com"), "https://vail.com/"); assert.equal(cleanUrl("http://a.example.org/x?y=1"), "https://a.example.org/x?y=1");
  assert.equal(cleanUrl("javascript:alert(1)"), ""); assert.equal(cleanUrl("mailto:a@b.co"), ""); assert.equal(cleanUrl("localhost"), ""); assert.equal(cleanUrl(""), "");
  assert.equal(r3(1.23456), 1.235); assert.equal(toFeet(4401.2), 14440);
});

test("names in capitals become names", () => {
  assert.equal(titleCase("BAILEY HOT SPRING"), "Bailey Hot Spring"); assert.equal(titleCase("HOT SPRINGS NEAR GEYSER BIGHT"), "Hot Springs Near Geyser Bight"); assert.equal(titleCase("WARM SPRING OF THE EAST"), "Warm Spring of the East");
  assert.equal(titleCase("McCOY'S SPRING"), "McCoy's Spring"); assert.equal(titleCase("FUMAROLES ON KANAGA ISLAND  "), "Fumaroles on Kanaga Island");
});

test("spring temperatures: numbers, letter classes, nothing", () => {
  assert.deepEqual(springTemp("198", "92"), { f: 198, c: 92 }); assert.deepEqual(springTemp("198", "null"), { f: 198, c: 92 }); assert.deepEqual(springTemp("null", "50"), { f: 122, c: 50 });
  assert.deepEqual(springTemp("H", "H"), { cls: "H" }); assert.deepEqual(springTemp("null", "null"), { cls: "" });
  const rows = parseSprings([
    { row: 5, cells: { A: "SC", C: "x" } },                                                             // the header
    { row: 6, cells: { A: "AK", C: "55.983", E: "-131.661", G: "BAILEY HOT SPRING", J: "198", L: "92" } },
    { row: 7, cells: { A: "CA", C: "41.659", E: "-123.319", G: "SULPHUR SPRINGS", I: "84", K: "29" } },   // temperatures in the other columns
    { row: 8, cells: { A: "NV", C: "40.1", E: "-117.2", G: "HOT ONE", J: "H", L: "H" } },
    { row: 9, cells: { A: "NV", C: "0", E: "0", G: "NO POSITION", J: "100", L: "38" } },                  // no position: skipped
    { row: 10, cells: { A: "NV", C: "40.1", E: "-117.2" } },                                              // no name: skipped
  ]);
  assert.equal(rows.length, 3);
  assert.deepEqual(rows[0], ["Bailey Hot Spring", 55.983, -131.661, "AK", 198, 92, ""]);
  assert.deepEqual(rows[1], ["Sulphur Springs", 41.659, -123.319, "CA", 84, 29, ""]);
  assert.deepEqual(rows[2], ["Hot One", 40.1, -117.2, "NV", null, null, "H"]);
});

test("venues: one row per venue, teams together, the larger capacity", () => {
  const m = mergeVenues([
    { vid: "Q1", venue: "SoFi Stadium", lat: 33.95, lon: -118.34, cap: 70240, city: "Inglewood", st: "California", team: "Los Angeles Rams" },
    { vid: "Q1", venue: "SoFi Stadium", lat: 33.95, lon: -118.34, cap: 70000, city: "Inglewood", st: "California", team: "Los Angeles Chargers" },
    { vid: "Q1", venue: "SoFi Stadium", lat: 33.95, lon: -118.34, cap: null, city: "Inglewood", st: "California", team: "Los Angeles Rams" },
    { vid: "Q2", venue: "Lambeau Field", lat: 44.5, lon: -88.06, cap: 81441, city: "Green Bay", st: "Wisconsin", team: "Green Bay Packers" },
  ]);
  assert.equal(m.length, 2); assert.deepEqual(m[0].teams, ["Los Angeles Rams", "Los Angeles Chargers"]); assert.equal(m[0].cap, 70240);
  assert.equal(isSeasonItem("2025 Washington Commanders season"), true); assert.equal(isSeasonItem("Washington Commanders"), false); assert.equal(isSeasonItem("2026 NFL draft"), true);
});

test("ski areas: one name within 15 km is one area, the same name far away is two", () => {
  assert.ok(Math.abs(distKm({ lat: 0, lon: 0 }, { lat: 0, lon: 1 }) - 111.2) < 0.5);
  const m = mergeAreas([
    { name: "Breckenridge", lat: 39.48, lon: -106.07, lifts: 30, cc: "US", st: "CO", web: "" },
    { name: "breckenridge", lat: 39.5, lon: -106.05, lifts: 3, cc: "", st: "", web: "https://x.example/" },
    { name: "Breckenridge", lat: 51.1, lon: -114.0, lifts: 2, cc: "CA", st: "AB", web: "" },
    { name: "Vail", lat: 39.6, lon: -106.37, lifts: 33, cc: "US", st: "CO", web: "" },
  ], 15);
  assert.equal(m.length, 3);
  const b = m.find((x) => x.lifts === 33 && x.name === "Breckenridge") || m.find((x) => x.name === "Breckenridge" && x.cc === "US");
  assert.equal(b.lifts, 33); assert.equal(b.web, "https://x.example/"); assert.ok(b.lat > 39.48 && b.lat < 39.5);
});

test("an .xlsx can be unzipped and read (the NCEI thermal springs file, when it is cached)", { skip: !fs.existsSync(new URL(".cache/earthdar-build/ncei-thermal-springs.xlsx", "file:///" + process.env.USERPROFILE.replace(/\\/g, "/") + "/")) }, () => {
  const buf = fs.readFileSync(process.env.USERPROFILE + "/.cache/earthdar-build/ncei-thermal-springs.xlsx");
  const z = unzip(buf); assert.ok(z.has("xl/worksheets/sheet1.xml") && z.has("xl/sharedStrings.xml"));
  const rows = xlsxRows(buf); assert.ok(rows.length > 1600);
  assert.ok(parseSprings(rows).length > 1600);
});

/* ---------- the data files ---------- */
test("peaks.json: 88 peaks, 58 in Colorado, sorted, inside the US, no repeats", { skip: !have("peaks.json") }, () => {
  const d = data("peaks.json"); assert.equal(d.rows.length, 88);
  assert.equal(d.rows.filter((r) => r[4] === "CO").length, 58); assert.equal(d.rows.filter((r) => r[6] === "u").length, 5); assert.equal(d.rows.filter((r) => r[6] === "c").length, 53);
  assert.equal(new Set(d.rows.map((r) => r[0])).size, 88);
  for (let i = 1; i < d.rows.length; i++) assert.ok(d.rows[i - 1][3] >= d.rows[i][3]);
  for (const [name, lat, lon, ft, st] of d.rows) {
    assert.ok(ft >= 14000, name + " is under 14,000 ft");
    if (st === "CO") assert.ok(lat > 36.9 && lat < 41.1 && lon > -109.1 && lon < -102, name + " is outside Colorado");
    if (st === "AK") assert.ok(lat > 54 && lon < -129, name + " is outside Alaska");
    if (st === "CA") assert.ok(lat > 32 && lat < 42.1 && lon > -124.5 && lon < -114, name + " is outside California");
  }
  assert.equal(d.rows[0][0], "Denali"); assert.equal(d.rows.find((r) => r[4] === "CO")[0], "Mount Elbert");
  assert.ok(JSON.stringify(d).length < 3e6);
});

test("high-points.json: the 50 states, each once, with an elevation and a position inside the US", { skip: !have("high-points.json") }, () => {
  const d = data("high-points.json"); assert.equal(d.rows.length, 50); assert.equal(new Set(d.rows.map((r) => r[1])).size, 50);
  assert.equal(d.rows[0][2], "Denali"); assert.equal(d.rows[49][2], "Britton Hill");
  for (let i = 1; i < 50; i++) assert.ok(d.rows[i - 1][3] >= d.rows[i][3]);
  for (const [state, ab, name, ft, lat, lon] of d.rows) {
    assert.ok(ft > 300 && ft < 20400, name); assert.ok(lat > 18 && lat < 72 && lon < -66 && lon > -180 || lon > 170 && ab === "AK", name + " position");
  }
  const by = Object.fromEntries(d.rows.map((r) => [r[1], r])); assert.ok(by.HI[5] < -154 && by.HI[4] < 21); assert.ok(by.CO[3] > 14000);
});

test("stadiums.json: the five leagues and the FBS, venues with positions in North America", { skip: !have("stadiums.json") }, () => {
  const d = data("stadiums.json"), n = {}; d.rows.forEach((r) => { n[r[6]] = (n[r[6]] || 0) + 1; });
  assert.equal(n.NFL, 30); assert.equal(n.MLB, 30); assert.equal(n.MLS, 30); assert.equal(n.NHL, 32); assert.equal(n.NBA, 29); assert.ok(n.FBS >= 130 && n.FBS <= 145, "FBS " + n.FBS);
  for (const [venue, lat, lon, cap, city, st, lg, teams] of d.rows) {
    assert.ok(venue && teams && st, venue); assert.ok(lat > 20 && lat < 56 && lon < -60 && lon > -158, venue + " position " + lat + "," + lon); assert.ok(!/^Q\d+$/.test(venue), "unlabeled venue " + venue); assert.ok(cap === null || cap > 1000, venue + " capacity");
  }
  const t = (lg) => d.rows.filter((r) => r[6] === lg).map((r) => r[7]).join(" / ");
  assert.match(t("NFL"), /Green Bay Packers/); assert.match(t("MLB"), /Texas Rangers/); assert.match(t("NHL"), /Montreal Canadiens/); assert.match(t("FBS"), /Stanford Cardinal/); assert.match(t("FBS"), /Michigan Wolverines/);
  assert.equal(d.rows.find((r) => r[7] === "Texas Rangers")[0], "Globe Life Field");
  assert.ok(JSON.stringify(d).length < 3e6);
});

test("hot-springs.json: about 1,650 springs in 23 states, positions in the US", { skip: !have("hot-springs.json") }, () => {
  const d = data("hot-springs.json"); assert.ok(d.rows.length > 1600 && d.rows.length < 1700); assert.equal(new Set(d.rows.map((r) => r[3])).size, 23);
  for (const [name, lat, lon, st, tf, tc, cls] of d.rows) {
    assert.ok(name && /^[A-Z]{2}$/.test(st)); assert.ok(lat > 18 && lat < 72 && lon < -66 && lon > -180 || lon > 170, name + " position");
    assert.ok(tf === null || (tf > 30 && tf < 400), name + " temperature " + tf); assert.ok(["", "B", "H", "W"].includes(cls));
  }
  assert.ok(d.rows.filter((r) => r[4] !== null).length > 1400);
  assert.ok(JSON.stringify(d).length < 3e6);
});

test("ski-resorts.json: ski areas with lifts, a position, a country", { skip: !have("ski-resorts.json") }, () => {
  const d = data("ski-resorts.json"); assert.ok(d.rows.length > 800, "areas " + d.rows.length);
  for (const [name, lat, lon, lifts, cc, rg, web] of d.rows) {
    assert.ok(name && lifts >= 1); assert.ok(Math.abs(lat) <= 90 && Math.abs(lon) <= 180); assert.ok(cc === "" || /^[A-Z]{2}$/.test(cc)); assert.ok(web === "" || /^https:\/\//.test(web), name + " " + web);
  }
  const big = d.rows.filter((r) => r[3] >= 10).length; assert.ok(big > 100, "large areas " + big);
  assert.ok(d.rows.some((r) => r[4] === "US" && r[5] === "CO") && d.rows.some((r) => r[4] === "CH") && d.rows.some((r) => r[4] === "JP"));
  assert.ok(JSON.stringify(d).length < 3e6);
});

/* ---------- each layer's on() and off() against the real data, with a stand-in for the map and the panel ---------- */
function fakeCtx(files) {
  const layers = new Map(), sources = new Map(), store = new Map(), log = { items: null, filters: null, detail: null, legend: false, pointer: [], flights: [], bounds: [] };
  const map = {
    getSource: (id) => sources.get(id), getLayer: (id) => layers.get(id),
    addSource: (id, spec) => sources.set(id, Object.assign({ spec, data: null, setData(dd) { this.data = dd; }, getClusterExpansionZoom: () => Promise.resolve(5) }, {})),
    addLayer: (spec) => layers.set(spec.id, Object.assign({ vis: "visible" }, spec)), setLayoutProperty: (id, k, v) => { layers.get(id).vis = v; },
    flyTo: (o) => log.flights.push(o), fitBounds: (b) => log.bounds.push(b), easeTo: () => {},
  };
  let bar = null;
  const ctx = {
    map, state: {}, esc: (x) => String(x).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c])), isOn: () => true,
    store: { get: (k, d) => (store.has(k) ? store.get(k) : d), set: (k, v) => store.set(k, v) },
    getJSON: async (u) => JSON.parse(fs.readFileSync(new URL("public" + u, root), "utf8")),
    setItems: (items, o) => { log.items = { items, o }; },
    filters: (groups) => { const vals = Object.fromEntries(groups.map((g) => [g.key, g.value])); bar = { groups, vals, set: (k, v) => { vals[k] = v; }, readoutText: "", readout(t) { this.readoutText = t; }, remove() { log.barRemoved = true; } }; log.filters = bar; return bar; },
    detail: (d) => { log.detail = d; }, pointer: (id, fn) => { log.pointer.push([id, fn]); return () => {}; },
    legend: () => { log.legend = true; return { remove() { log.legendRemoved = true; } }; }, panel: { open: () => {} },
  };
  return { ctx, log, layers, sources, store };
}
const layer = (id) => registered.find((l) => l.id === id);
const need = { fourteeners: "peaks.json", "high-points": "high-points.json", stadiums: "stadiums.json", "ski-resorts": "ski-resorts.json", "hot-springs": "hot-springs.json" };
for (const id of Object.keys(need)) {
  test(id + ": on() draws the data, the list and the bar; off() hides it", { skip: !have(need[id]) }, async () => {
    const { ctx, log, layers, sources } = fakeCtx();
    await layer(id).on(ctx);
    const src = sources.get(id); assert.ok(src, "source"); assert.ok(src.data.features.length > 0, "features");
    assert.ok(log.items && log.items.items.length === src.data.features.length, "list matches the map");
    for (const f of src.data.features) { assert.ok(Math.abs(f.geometry.coordinates[0]) <= 180 && Math.abs(f.geometry.coordinates[1]) <= 90); assert.ok(f.properties.c && f.properties.r > 0 && f.properties.lab); }
    for (const it of log.items.items) { assert.ok(it.id && it.title && it.badge && it.badgeColor && it.sub !== undefined); const det = it.detail(); assert.ok(det.title && det.rows.length >= 2 && det.lngLat.length === 2); }
    assert.ok(log.items.o.sorts.length >= 3 && log.items.o.noun);
    assert.ok(log.filters.groups.length >= 1 && log.filters.readoutText.includes("<b>"));
    assert.ok(log.pointer.some(([p]) => p === id + "-pt"));
    assert.ok(layers.get(id + "-pt").vis === "visible" && layers.get(id + "-name"));
    layer(id).off(ctx);
    assert.equal(layers.get(id + "-pt").vis, "none"); assert.ok(log.barRemoved);
    await layer(id).on(ctx);   // on again after off: no second source
    assert.equal(layers.get(id + "-pt").vis, "visible");
  });
}
test("14ers: the Colorado 58 first, All US adds the rest, the checklist counts and saves", { skip: !have("peaks.json") }, async () => {
  const { ctx, log, sources, store } = fakeCtx();
  await layer("fourteeners").on(ctx);
  assert.equal(sources.get("fourteeners").data.features.length, 58); assert.match(log.filters.readoutText, /<b>0<\/b>&nbsp;of&nbsp;<b>58<\/b>/);
  const g = (k) => log.filters.groups.find((x) => x.key === k);
  g("scope").onChange("all"); assert.equal(sources.get("fourteeners").data.features.length, 88); assert.equal(store.get("fourteeners.scope"), "all"); assert.match(log.filters.readoutText, /of&nbsp;<b>88/); assert.ok(log.flights.length === 1);
  const first = log.items.items.find((x) => x.title === "Mount Elbert"), det = first.detail(), host = { kids: [], appendChild(e) { this.kids.push(e); } };
  const made = []; globalThis.document = { createElement: () => { const e = { children: [], appendChild(c) { this.children.push(c); }, setAttribute() {} }; made.push(e); return e; } };
  det.render(host); const btn = made[1]; assert.equal(btn.textContent, "Mark climbed"); btn.onclick(); assert.equal(btn.textContent, "Climbed");
  assert.deepEqual(JSON.parse(store.get("fourteeners.climbed")), ["Mount Elbert"]); assert.match(log.filters.readoutText, /<b>1<\/b>/);
  g("show").onChange("done"); assert.equal(sources.get("fourteeners").data.features.length, 1); g("show").onChange("todo"); assert.equal(sources.get("fourteeners").data.features.length, 87);
  delete globalThis.document;
});
test("stadiums: the league chip filters; every chip has venues", { skip: !have("stadiums.json") }, async () => {
  const { ctx, log, sources } = fakeCtx();
  await layer("stadiums").on(ctx);
  const g = log.filters.groups.find((x) => x.key === "league"), all = sources.get("stadiums").data.features.length;
  assert.deepEqual(g.options.map((o) => o[1]), ["All", "NFL", "MLB", "NBA", "NHL", "MLS", "College football"]);
  let sum = 0; for (const [v] of g.options.slice(1)) { g.onChange(v); const n = sources.get("stadiums").data.features.length; assert.ok(n > 0, v); sum += n; }
  assert.equal(sum, all);
});
test("hot springs and ski areas: the filter chips narrow the map", { skip: !have("hot-springs.json") || !have("ski-resorts.json") }, async () => {
  let k = fakeCtx(); await layer("hot-springs").on(k.ctx);
  const all = k.sources.get("hot-springs").data.features.length, t = k.log.filters.groups.find((x) => x.key === "temp");
  t.onChange("hot"); const hot = k.sources.get("hot-springs").data.features.length; t.onChange("warm"); const warm = k.sources.get("hot-springs").data.features.length; assert.equal(hot + warm, all); assert.ok(hot > 100 && warm > 100);
  k = fakeCtx(); await layer("ski-resorts").on(k.ctx);
  const a = k.sources.get("ski-resorts").data.features.length, z = k.log.filters.groups.find((x) => x.key === "size");
  let s = 0; for (const v of ["L", "M", "S"]) { z.onChange(v); s += k.sources.get("ski-resorts").data.features.length; } assert.equal(s, a);
});
