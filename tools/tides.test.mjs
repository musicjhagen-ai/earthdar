/* Tide predictor check: public/js/tide-predict.js against NOAA CO-OPS (US public domain).
   For five stations of different tide types the harmonic constants are read from the NOAA metadata API, the high and low waters of the next 7 days are
   computed with tide-predict.js and compared with NOAA's own predictions (datum MSL, GMT). Target: within 10 minutes and 5 cm.
   Run: node tools/tides.test.mjs      (needs the network; every test skips cleanly when NOAA cannot be reached)
   With public/data/static/tides-world.json present, a station of that file near a NOAA station is checked the same way (TICON constants instead of NOAA's). */
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
await import(new URL("../public/js/tide-predict.js", import.meta.url).href);
const TP = globalThis.TidePredict;

const MAX_MIN = 10, MAX_CM = 5;
const STATIONS = [
  ["8518750", "The Battery NY (semidiurnal)"], ["9414290", "San Francisco CA (mixed)"], ["8443970", "Boston MA (large semidiurnal)"],
  ["8724580", "Key West FL (mixed, small)"], ["9447130", "Seattle WA (mixed, large)"],
];
const API = "https://api.tidesandcurrents.noaa.gov";
async function getJSON(url) {
  const r = await fetch(url, { signal: AbortSignal.timeout(20000), headers: { "user-agent": "Earthdar-tests/1.0" } });
  if (!r.ok) throw new Error(url + " " + r.status);
  return r.json();
}
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");
let online = null;
async function isOnline() {
  if (online === null) online = await getJSON(API + "/mdapi/prod/webapi/stations/8518750.json").then(() => true, () => false);
  return online;
}
/** NOAA's high and low waters for [t0, t1) (UTC ms), datum MSL, metric */
async function noaaExtremes(id, t0, t1) {
  const j = await getJSON(API + "/api/prod/datagetter?product=predictions&application=earthdar.com&datum=MSL&units=metric&time_zone=gmt&format=json&interval=hilo&station=" + id + "&begin_date=" + ymd(t0) + "&end_date=" + ymd(t1 - 1));
  return j.predictions.map((x) => ({ t: Date.parse(x.t.replace(" ", "T") + ":00Z"), v: +x.v, hi: x.type === "H" })).filter((x) => x.t >= t0 && x.t < t1);
}
/** compare two lists of extremes: every NOAA event must have ours of the same kind within 60 minutes */
function compare(ref, mine) {
  let maxMin = 0, maxCm = 0, missing = 0, sumMin = 0, sumCm = 0;
  for (const r of ref) {
    let best = null;
    for (const m of mine) if (m.hi === r.hi && Math.abs(m.t - r.t) < 3600000 && (!best || Math.abs(m.t - r.t) < Math.abs(best.t - r.t))) best = m;
    if (!best) { missing++; continue; }
    const dm = Math.abs(best.t - r.t) / 60000, dc = Math.abs(best.v - r.v) * 100;
    maxMin = Math.max(maxMin, dm); maxCm = Math.max(maxCm, dc); sumMin += dm; sumCm += dc;
  }
  const n = ref.length - missing;
  return { n: ref.length, missing, extra: mine.length - n, maxMin, maxCm, meanMin: sumMin / (n || 1), meanCm: sumCm / (n || 1) };
}
const line = (name, c) => console.log(name.padEnd(34) + " events " + String(c.n).padStart(3) + "  max " + c.maxMin.toFixed(1).padStart(5) + " min " + c.maxCm.toFixed(1).padStart(5) + " cm   mean " + c.meanMin.toFixed(1) + " min " + c.meanCm.toFixed(1) + " cm");

const day0 = Math.floor(Date.now() / 86400000) * 86400000, t0 = day0, t1 = day0 + 7 * 86400000;

for (const [id, name] of STATIONS) {
  test("NOAA " + id + " " + name, async (t) => {
    if (!(await isOnline())) return t.skip("NOAA is not reachable");
    const hc = await getJSON(API + "/mdapi/prod/webapi/stations/" + id + "/harcon.json?units=metric");
    const st = { c: {}, z0: 0 };
    for (const x of hc.HarmonicConstituents) st.c[x.name] = [x.amplitude, x.phase_GMT];
    const ref = await noaaExtremes(id, t0, t1), mine = TP.extremes(st, t0, t1), c = compare(ref, mine);
    line(id + " " + name, c);
    assert.ok(ref.length >= 20, "NOAA gave " + ref.length + " events");
    assert.equal(c.missing, 0, "events NOAA has and we do not");
    assert.ok(c.extra <= 1, "extra events: " + c.extra);
    assert.ok(c.maxMin <= MAX_MIN, "time error " + c.maxMin.toFixed(1) + " min");
    assert.ok(c.maxCm <= MAX_CM, "height error " + c.maxCm.toFixed(1) + " cm");
  });
}

test("the height series and the high/low list agree", () => {
  const st = { c: { M2: [1, 0], S2: [0.3, 40], K1: [0.2, 100], O1: [0.15, 80] } };
  const s = TP.series(st, t0, t0 + 2 * 86400000, 600000), ex = TP.extremes(st, t0, t0 + 2 * 86400000);
  assert.ok(ex.length >= 6 && ex.length <= 10);
  for (const e of ex) {
    const i = Math.round((e.t - t0) / 600000);
    assert.ok(Math.abs(s.h[i] - e.v) < 0.05, "series vs extreme at " + new Date(e.t).toISOString());
    assert.ok(e.hi ? s.h[i] >= s.h[i - 1] - 1e-9 && s.h[i] >= s.h[i + 1] - 1e-9 : s.h[i] <= s.h[i - 1] + 1e-9 && s.h[i] <= s.h[i + 1] + 1e-9);
  }
  for (let i = 1; i < ex.length; i++) assert.notEqual(ex[i].hi, ex[i - 1].hi, "highs and lows alternate");
});

// the world file (TICON-4 constants): a station of it that is a NOAA station too; the constants are another analysis of other years, so the limits are looser
const worldFile = path.join(root, "public", "data", "static", "tides-world.json");
if (fs.existsSync(worldFile)) {
  const w = JSON.parse(fs.readFileSync(worldFile, "utf8")), toStation = (r) => { const c = {}; for (let i = 0; i < r[6].length; i += 3) c[w.cons[r[6][i]]] = [r[6][i + 1] / 1000, r[6][i + 2]]; return { c }; };
  for (const [id, name, lon, lat] of [["8518750", "The Battery NY", -74.014, 40.7], ["8443970", "Boston MA", -71.053, 42.355], ["9414290", "San Francisco CA", -122.465, 37.807]]) {
    test("world file near NOAA " + id + " " + name, async (t) => {
      if (!(await isOnline())) return t.skip("NOAA is not reachable");
      let best = null;
      for (const r of w.s) { const k = Math.hypot((r[0] - lon) * Math.cos(lat * Math.PI / 180), r[1] - lat) * 111; if (k < 5 && (!best || k < best.k)) best = { r, k }; }
      if (!best) return t.skip("no station of the world file within 5 km");
      const ref = await noaaExtremes(id, t0, t1), c = compare(ref, TP.extremes(toStation(best.r), t0, t1));
      line("world " + best.r[3] + " (" + best.k.toFixed(1) + " km)", c);
      assert.ok(c.maxMin <= 30 && c.maxCm <= 15 && c.missing <= 1, "time " + c.maxMin.toFixed(1) + " min, height " + c.maxCm.toFixed(1) + " cm");
    });
  }
}
