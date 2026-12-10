// node --test tools/w3-ocean-air.test.mjs : the pure logic of the ocean, air quality and radio layers (air.js, airfc.js, ocean.js, radio.js, ocean-tides.js)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";

const root = new URL("../", import.meta.url);
const doc = { getElementById: () => ({}), createElement: () => ({}), head: { appendChild() {} }, querySelector: () => ({}) };
const registered = [];
const Earthdar = { register: (l) => registered.push(l) };
const G = { fmt: { nf: (n, d) => Number(n).toFixed(d || 0), sig: (v) => String(v) }, field: (d) => registered.push(d), unit: { factor: () => 3.28084, label: () => "ft" }, lutFrom: () => new Uint32Array(8) };
function load(file, extra = {}) {
  const mod = { exports: {} };
  const win = Object.assign({ Earthdar, EarthdarGfs: G, fetch: () => {}, matchMedia: () => ({ matches: false }), addEventListener() {} }, extra);
  new Function("module", "window", "document", "Earthdar", "navigator", "matchMedia", fs.readFileSync(new URL("public/js/layers/" + file, root), "utf8"))(mod, win, doc, Earthdar, { language: "en-US" }, win.matchMedia);
  return mod.exports;
}
const air = load("air.js"), airfc = load("airfc.js"), ocean = load("ocean.js", { Earthdar }), radio = load("radio.js"), tides = load("ocean-tides.js");

test("air station values: overall, particles, gases", () => {
  const row = [40, -100, "X", 0, 1, 120, 40, 80, 60, 70, null, null, "PM2.5", null];
  assert.deepEqual(air.stationValue(row, "aqi", "aqi"), { v: 120, c: 2, label: 120 });
  assert.equal(air.stationValue(row, "pm25", "ug").label, 40);
  assert.equal(air.stationValue(row, "pm25", "aqi").v, air.toAqi("pm25", 40));
  assert.equal(air.stationValue(row, "o3", "aqi").c, 1);          // 60 ppb: 55 to 70 is moderate
});
test("air: ozone 60 ppb is moderate, NO2 70 ppb is moderate", () => {
  const row = [0, 0, "X", 0, 1, null, null, null, 60, 70];
  assert.equal(air.stationValue(row, "o3", "aqi").c, 1);
  assert.equal(air.stationValue(row, "no2", "aqi").c, 1);
  assert.equal(air.stationValue(row, "aqi", "aqi"), null);       // no index: not drawn
});
test("air: AQHI rows only on the overall index in AQI units", () => {
  const row = [50, -100, "Y", 2, 1, null, null, null, null, null, null, null, "", 7];
  assert.equal(air.stationValue(row, "aqi", "aqi").c, 3);
  assert.equal(air.stationValue(row, "aqi", "ug"), null);
  assert.equal(air.stationValue(row, "pm25", "aqi"), null);
});
test("air legend: the unit button names both units, active first", () => {
  assert.equal(air.legendSpec("aqi", "pm25").unit, "US AQI | µg/m³");
  assert.equal(air.legendSpec("ug", "pm25").unit, "µg/m³ | US AQI");
  assert.equal(air.legendSpec("aqi", "pm25", "o3").unit, "ppb");
});
test("pollen: highest value of a component", () => {
  assert.equal(airfc.gridMax({ d: new Float32Array([0, 5, 1, 7, 2, 3]), c: 2 }, 1), 7);
  assert.equal(airfc.gridMax({ d: new Float32Array([0, 0, 0, 0]), c: 1 }, 0), 0);
  assert.equal(airfc.gridMax(null, 0), null);
});
test("waves: ramp tops out near 30 ft and the legend says so", () => {
  const top = ocean.HS[ocean.HS.length - 1][0];
  assert.ok(top * 3.28084 >= 28 && top * 3.28084 <= 32);
  const l = ocean.legendOf(ocean.HS, "ft", 3.28084);
  assert.equal(l.unit, "ft | m");
  assert.equal(l.text(top), "30+");
  assert.equal(l.text(0), "0");
  assert.equal(ocean.legendOf(ocean.HS, "m", 1).unit, "m | ft");
});
test("surf score colors and words", () => {
  assert.equal(ocean.scoreColor(5), "#16a34a"); assert.equal(ocean.scoreWord(4), "Good"); assert.equal(ocean.scoreWord(0), "");
});
test("swell tabs have plain names", () => {
  const sw = registered.find((l) => l.id === "swell");
  assert.deepEqual(sw.modes.map((m) => m.label), ["Primary swell", "Secondary swell", "Tertiary swell", "Wind waves"]);
  assert.ok(sw.modes.every((m) => m.tip));
});
test("radio: mode filter", () => {
  assert.ok(radio.modeMatch("FT8", "")); assert.ok(radio.modeMatch("ft8", "FT8")); assert.ok(!radio.modeMatch("CW", "FT8"));
  assert.ok(radio.modeMatch("JS8", "other")); assert.ok(!radio.modeMatch("FT4", "other"));
});
test("radio: ground station bands are normalized and duplicates dropped", () => {
  assert.deepEqual(radio.normBands("VHF/UHF/UHF, L"), ["VHF", "UHF", "L"]);
  assert.deepEqual(radio.normBands(""), []);
  const rows = [[1, "MAUSyagi", 35.1, 139.2, "UHF", 10], [2, "MAUSyagi", 35.1, 139.2, "UHF", 99], [3, "Other", 1, 2, "VHF", 5]];
  const out = radio.dedupeStations(rows);
  assert.equal(out.length, 2); assert.equal(out.find((r) => r[1] === "MAUSyagi")[0], 2);
});
test("radio: ducting words and the empty-frame test", () => {
  assert.equal(radio.ductWord(10), "Normal"); assert.equal(radio.ductWord(100), "Extended range"); assert.equal(radio.ductWord(200), "Ducting");
  assert.equal(radio.ductMax({ v: new Float32Array(30) }), 0);
  assert.ok(radio.ductMax({ v: Float32Array.from({ length: 30 }, (_, i) => (i === 14 ? 200 : 0)) }) >= 200);
});
test("radio: the ionosphere layers are named in words", () => {
  assert.deepEqual(radio.MODES.map((m) => m[1]), ["Usable frequency", "Electron content", "Radio blackout"]);
  assert.deepEqual(radio.WINDOWS.map((w) => w[1]), ["Last 15 min", "Last hour"]);
});
test("buoys: the Type choice", () => {
  assert.ok(tides.passType("wave", "b", false)); assert.ok(!tides.passType("wave", "f", false)); assert.ok(tides.passType("wave", "f", true));
  assert.ok(tides.passType("coastal", "f", false)); assert.ok(tides.passType("tsunami", "d", false)); assert.ok(!tides.passType("wave", "d", true)); assert.ok(tides.passType("all", "x", false));
});
