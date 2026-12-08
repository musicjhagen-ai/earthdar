// node --test tools/waterclimate.test.mjs : the water and climate layers (public/js/layers/waterclimate.js), their builders' pure functions (pipeline/static/waterclimate-lib.mjs) and the data files they read
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseReport, parseMeta, pickReadings, lakeRows, siteName } from "../pipeline/static/waterclimate-lib.mjs";

const root = new URL("../", import.meta.url);
const data = (n) => JSON.parse(fs.readFileSync(new URL("public/data/static/" + n, root), "utf8"));
const registered = [], mod = { exports: {} };
new Function("module", "window", fs.readFileSync(new URL("public/js/layers/waterclimate.js", root), "utf8"))(mod, { Earthdar: { register: (l) => registered.push(l) } });
const L = mod.exports;

test("four layers register with the catalog fields on one line", () => {
  assert.deepEqual(registered.map((l) => l.id), ["reservoir-levels", "lake-levels", "sea-level-rise", "climate-zones"]);
  const text = fs.readFileSync(new URL("public/js/layers/waterclimate.js", root), "utf8").split("\n");
  for (const l of registered) {
    const line = text.find((x) => x.includes('id: "' + l.id + '",') && x.includes("label:"));
    assert.ok(line && /cat: "earth"/.test(line) && /title: "/.test(line) && /kind: "/.test(line), l.id);
    assert.ok(/title: "([^"]*)"/.exec(line)[1].length + " | Earthdar".length <= 60 + 100);
  }
});

test("percent full and its colors", () => {
  assert.equal(L.pctFull(50, 200), 25);
  assert.equal(L.pctFull(5, 0), null);
  assert.equal(L.fullColor(10), "#c92a2a"); assert.equal(L.fullColor(25), "#f59f00"); assert.equal(L.fullColor(95), "#1b4f9c"); assert.equal(L.fullColor(null), "#9aa0a6");
  assert.deepEqual([10, 49.9, 50, 89.9, 90, 101].map(L.levelOf), ["low", "low", "mid", "mid", "high", "high"]);
  assert.match(L.stepGrad(L.FULL_BANDS, 100), /^linear-gradient\(90deg,#c92a2a 0% 25%,.*#1b4f9c 90% 100%\)$/);
});

test("lake change colors and filter kinds agree at the edges", () => {
  assert.deepEqual([-3, -2, -0.5, -0.49, 0, 0.49, 0.5, 1.99, 2, null].map(L.changeKind), ["fall", "fall", "fall", "steady", "steady", "steady", "rise", "rise", "rise", ""]);
  assert.equal(L.changeColor(-2), "#c92a2a"); assert.equal(L.changeColor(-0.5), "#f59f00"); assert.equal(L.changeColor(0), "#adb5bd"); assert.equal(L.changeColor(0.5), "#4dabf7"); assert.equal(L.changeColor(2), "#1864ab");
  assert.equal(L.feetText(-5.28), "-5.28 ft"); assert.equal(L.feetText(12.34), "+12.3 ft"); assert.equal(L.feetText(null), "");
});

test("sea level slider steps, services and tile URLs", () => {
  assert.deepEqual([0, 1, 2, 12, 13, -1].map(L.slrFeet), [0, 0.5, 1, 6, 6, 0]);
  assert.equal(L.slrStep(3), 6); assert.equal(L.slrStep(2.5), 5); assert.equal(L.slrStep(9), 12);
  assert.equal(L.slrService(0), "slr_0ft"); assert.equal(L.slrService(2.5), "slr_2_5ft"); assert.equal(L.slrService(6), "slr_6ft");
  assert.equal(L.slrTiles(3.5), "https://coast.noaa.gov/arcgis/rest/services/dc_slr/slr_3_5ft/MapServer/tile/{z}/{y}/{x}");
  assert.equal(L.feetLabel(3), "3 ft"); assert.equal(L.feetLabel(2.5), "2.5 ft");
});

test("mercator pixel of the climate picture", () => {
  assert.deepEqual(L.mercatorPixel(-180, 85.0511, 4096), [0, 0]);
  assert.deepEqual(L.mercatorPixel(0, 0, 4096), [2048, 2048]);
  const [x, y] = L.mercatorPixel(-87.6, 41.9, 4096); assert.deepEqual([x, y], [1051, 1522]);   // checked against the picture: Chicago is class Dfa
  assert.deepEqual(L.mercatorPixel(180, -90, 4096)[1], 4095);
});

test("palette colors map to class numbers", () => {
  const f = L.classByRgb([{ n: 4, color: "#ff0000" }, { n: 29, color: "#b2b2b2" }]);
  assert.equal(f(255, 0, 0, 255), 4); assert.equal(f(178, 178, 178, 255), 29); assert.equal(f(255, 0, 0, 0), 0); assert.equal(f(1, 2, 3, 255), 0);
});

test("names and dates", () => {
  assert.equal(L.titleCase("MC CLURE (EXCHEQUER)"), "McClure (Exchequer)"); assert.equal(L.titleCase("DONNELL'S"), "Donnell's");
  assert.equal(L.dayText("2026-12-06"), "Dec 6, 2026");
  assert.equal(siteName("ALISAL RES NR SOLVANG"), "Alisal Reservoir near Solvang"); assert.equal(siteName("Lake Powell at Glen Canyon Dam"), "Lake Powell at Glen Canyon Dam");
});

test("CDEC report, station page and readings", () => {
  const html = '<tr><th colspan="12">SACRAMENTO RIVER</th></tr><tr><td>SHASTA</td><td><A>SHA</A></td><td>4,552,000</td><td>---</td><td>---</td><td>---</td><td>---</td><td>2,486,741</td><td>---</td><td>---</td><td>---</td><td>2,682,693</td></tr> Ending at midnight - 12/06/2026 ';
  const r = parseReport(html);
  assert.equal(r.date, "2026-12-06"); assert.deepEqual(r.rows, [{ id: "SHA", name: "SHASTA", basin: "SACRAMENTO", capacity: 4552000, avg: 2486741 }]);
  assert.deepEqual(parseMeta("<td>Latitude</td> 40.718000&#176 <td>Longitude</td> -122.420000&#176"), { lat: 40.718, lon: -122.42 });
  assert.equal(parseMeta("Latitude 10.0 Longitude 20.0"), null);
  const rd = pickReadings([{ date: "2026-11-30 00:00", value: 100 }, { date: "2026-12-1 00:00", value: 110 }, { date: "2026-12-6 00:00", value: 130 }, { date: "2026-12-7 00:00", value: -9999 }]);
  assert.deepEqual(rd, { value: 130, date: "2026-12-06", weekAgo: 100 });
  assert.equal(pickReadings([{ date: "2026-12-7 00:00", value: -9999 }]), null);
});

test("USGS daily values to lake rows", () => {
  const ts = (code, vals) => ({ variable: { variableCode: [{ value: code }], noDataValue: -999999 }, sourceInfo: { siteCode: [{ value: "093" }], siteName: "LAKE POWELL AT GLEN CANYON DAM, AZ", geoLocation: { geogLocation: { latitude: 36.9, longitude: -111.4 } } }, values: [{ value: vals.map(([d, v]) => ({ dateTime: d + "T00:00:00.000", value: v })) }] });
  const rows = lakeRows({ value: { timeSeries: [ts("62615", [["2026-11-30", "3544.0"], ["2026-12-06", "3544.3"]]), ts("62614", [["2026-11-30", "3541.0"], ["2026-12-03", "-999999"], ["2026-12-06", "3541.4"]])] } });
  assert.equal(rows.length, 1);
  assert.deepEqual([rows[0].st, rows[0].name, rows[0].ft, rows[0].d7, rows[0].days, rows[0].code], ["AZ", "Lake Powell at Glen Canyon Dam", 3541.4, 0.4, 6, "62614"]);
});

test("the reservoir file", () => {
  const d = data("reservoirs.json");
  assert.ok(d.rows.length >= 40 && /^\d{4}-\d\d-\d\d$/.test(d.asOf) && d.fields.length === d.rows[0].length);
  for (const r of d.rows) { assert.ok(r[3] < -113 && r[3] > -125 && r[4] > 31 && r[4] < 43, r[0]); assert.ok(r[5] > 0 && r[6] > 0 && r[6] <= r[5] * 1.1, r[0] + " storage"); }
  assert.equal(new Set(d.rows.map((r) => r[0])).size, d.rows.length);
});

test("the lake file", () => {
  const d = data("lake-levels.json");
  assert.ok(d.rows.length >= 300 && d.fields.length === d.rows[0].length);
  for (const r of d.rows) { assert.ok(r[3] > -180 && r[3] < -60 && r[4] > 15 && r[4] < 72, r[0]); assert.ok(r[5] > -500 && r[5] < 20000, r[0]); assert.ok(r[7] === null || Math.abs(r[7]) < 100, r[0] + " change"); }
  assert.equal(new Set(d.rows.map((r) => r[0])).size, d.rows.length);
  assert.ok(fs.statSync(new URL("public/data/static/lake-levels.json", root)).size < 3e6);
});

test("the climate files", () => {
  const k = data("koppen.json");
  assert.equal(k.classes.length, 30); assert.equal(k.size, 4096);
  assert.ok(Math.abs(k.classes.reduce((a, c) => a + c.share, 0) - 100) < 0.1);
  assert.equal(new Set(k.classes.map((c) => c.color)).size, 30);
  for (const f of ["koppen.png", "koppen-a.png", "koppen-b.png", "koppen-c.png", "koppen-d.png", "koppen-e.png"]) {
    const b = fs.readFileSync(new URL("public/data/static/" + f, root));
    assert.equal(b.readUInt32BE(16), 4096); assert.equal(b.readUInt32BE(20), 4096); assert.equal(b[25], 3, f + " is paletted"); assert.ok(b.length < 3e6);
  }
});

test("a mock run of the four layers on the real data", async () => {
  const calls = { items: 0, legend: 0, filters: 0, tr: 0 };
  const sources = {}, layers = {};
  const map = { getSource: (i) => sources[i], getLayer: (i) => layers[i], addSource: (i, o) => { sources[i] = Object.assign({ setData() {}, updateImage() {} }, o); }, addLayer: (o) => { layers[o.id] = o; }, removeLayer: (i) => { delete layers[i]; }, removeSource: (i) => { delete sources[i]; },
    setLayoutProperty() {}, on() {}, off() {}, queryRenderedFeatures: () => [] };
  const mk = (id) => ({ map, state: {}, isOn: () => true, store: { get: (k, d) => d, set() {} }, firstSymbol: () => undefined, esc: String, pointer: () => () => {},
    getJSON: async (u) => { if (!u.endsWith(".json")) throw new Error(u); return data(u.split("/").pop()); },
    setItems: (it) => { calls.items = it.length; }, legend: () => { calls.legend++; return { remove() {}, update() {} }; },
    filters: () => { calls.filters++; return { readout() {}, remove() {}, set() {} }; },
    transport: () => { calls.tr++; return { update() {}, destroy() {} }; }, detail() {}, panel: {} });
  globalThis.Image = class { set src(v) { this.src_ = v; setTimeout(() => this.onload && this.onload(), 0); } };
  globalThis.document = { createElement: () => ({ getContext: () => ({}) }) };
  for (const l of registered) { const c = mk(l.id); await l.on(c); assert.ok(calls.items > 0, l.id); assert.ok(c.state.legend, l.id); l.off(c); calls.items = 0; }
  assert.equal(calls.tr, 1);
});
