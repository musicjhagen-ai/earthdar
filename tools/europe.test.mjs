// node --test tools/europe.test.mjs : the pure parts of the Europe layers (src/europe.js Worker handlers, public/js/layers/europe.js)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { tileBBox, parseSatTime, periodSeconds, parseTimeDimension, parseRatingsListing, mergeRatings, normalizeEaRain, normalizeEaTide, normalizeHubeau, normalizeErddap, handleEurope, SAT_VIEWS } from "../src/europe.js";

const mod = { exports: {} };
new Function("module", fs.readFileSync(new URL("../public/js/layers/europe.js", import.meta.url), "utf8"))(mod);
const L = mod.exports;
const ctx = { waitUntil() {} };

test("tileBBox: the world tile and a quarter", () => {
  const w = 40075016.68557849;
  assert.deepEqual(tileBBox(0, 0, 0).map(Math.round), [-w / 2, -w / 2, w / 2, w / 2].map(Math.round));
  const q = tileBBox(1, 1, 0);
  assert.equal(Math.round(q[0]), 0); assert.equal(Math.round(q[1]), 0); assert.equal(Math.round(q[2]), Math.round(w / 2)); assert.equal(Math.round(q[3]), Math.round(w / 2));
});

test("parseSatTime: real 5-minute times only, not in the future, not too old", () => {
  const now = Date.UTC(2026, 11, 10, 17, 0);
  assert.equal(parseSatTime("20261210T1640", now), "2026-12-10T16:40:00.000Z");
  assert.equal(parseSatTime("20261210T1642", now), null);
  assert.equal(parseSatTime("20261211T1640", now), null);
  assert.equal(parseSatTime("20261201T1640", now), null);
  assert.equal(parseSatTime("20261231T2500", now), null);
  assert.equal(parseSatTime("2026-12-10", now), null);
  assert.equal(parseSatTime("20260231T1200", Date.UTC(2026, 2, 1)), null);
});

test("periodSeconds", () => {
  assert.equal(periodSeconds("PT10M"), 600); assert.equal(periodSeconds("PT1H"), 3600); assert.equal(periodSeconds("P1D"), 86400); assert.equal(periodSeconds("PT1H30M"), 5400); assert.equal(periodSeconds("junk"), 0);
});

test("parseTimeDimension: reads the layer's own dimension, not the next layer's", () => {
  const xml = `<Layer><Name>mtg_fd:a</Name><Dimension name="time" units="ISO8601" default="x">2024-09-23T00:00:00.000Z/2026-12-10T16:40:00.000Z/PT10M</Dimension></Layer>
  <Layer><Name>mtg_fd:b</Name><Title>no time</Title></Layer>
  <Layer><Name>mtg_fd:c</Name><Dimension name="time" units="ISO8601">2020-09-01T00:00:00.000Z/2026-12-10T16:45:00.000Z/PT15M</Dimension></Layer>`;
  assert.deepEqual(parseTimeDimension(xml, "mtg_fd:a"), { start: "2024-09-23T00:00:00.000Z", end: "2026-12-10T16:40:00.000Z", step: 600 });
  assert.equal(parseTimeDimension(xml, "mtg_fd:b"), null);
  assert.equal(parseTimeDimension(xml, "mtg_fd:c").step, 900);
  assert.equal(parseTimeDimension(xml, "nope"), null);
});

test("the satellite allow-list has only EUMETSAT layer names", () => {
  for (const v of Object.values(SAT_VIEWS)) assert.match(v.layer, /^(mtg_fd|msg_fes):[a-z0-9_]+$/);
});

test("parseRatingsListing and mergeRatings", () => {
  const html = '<a href="./2026-12-10-AD.json">x</a><a href="./2026-12-10-AD.ratings.json">r</a><a href="./2026-12-10-AT-02.ratings.json">r</a><a href="./2026-12-10-ES-CT-L.ratings.json">r</a><a href="./2026-12-09-GB.ratings.json">old</a>';
  assert.deepEqual(parseRatingsListing(html, "2026-12-10"), ["AD", "AT-02", "ES-CT-L"]);
  const m = mergeRatings([{ maxDangerRatings: { "AT-02-01": 3, "AT-02-01:high": 4, "AT-02-01:am": 3, "GB-SCT-2": 1, bad: 9 } }, null, { maxDangerRatings: { "NO-3003": 2, "GB-SCT-3": 0 } }]);
  assert.deepEqual(m, { "AT-02-01": 3, "GB-SCT-2": 1, "NO-3003": 2, "GB-SCT-3": 0 });
});

test("normalizeEaRain: joins stations and 15-minute readings, names unnamed gauges", () => {
  const st = [{ stationReference: "E7050", label: "Rainfall station", lat: 52.18, long: -1.17, gridReference: "SP567545" }, { stationReference: "E1", label: "Cobham", lat: 51.3, long: -0.4 }, { stationReference: "E2", label: "No reading", lat: 51, long: 0 }];
  const rd = [{ measure: ".../measures/E7050-rainfall-tipping_bucket_raingauge-t-15_min-mm", dateTime: "2026-12-10T16:45:00Z", value: 0.2 }, { measure: ".../measures/E1-rainfall-tipping_bucket_raingauge-t-15_min-mm", dateTime: "2026-12-10T16:30:00Z", value: 0 }, { measure: ".../measures/E1-rainfall-x-1_d-mm", dateTime: "2026-12-10T16:30:00Z", value: 9 }];
  const out = normalizeEaRain(st, rd);
  assert.equal(out.length, 2);
  assert.equal(out[0].n, "Rain gauge E7050 (SP567545)"); assert.equal(out[0].v, 0.2); assert.equal(out[1].n, "Cobham"); assert.equal(out[1].v, 0);
});

test("normalizeEaTide: measures may be one object or a list", () => {
  const st = [{ stationReference: "E70039", label: "Lowestoft", lat: 52.47, long: 1.75, measures: { unitName: "mAOD" } }, { stationReference: "E1", label: "Dover", lat: 51.1, long: 1.3, measures: [{ unitName: "mAOD" }] }];
  const rd = [{ measure: "x/E70039-level-tidal_level-Mean-15_min-mAOD", dateTime: "2026-12-10T16:30:00Z", value: -0.081 }];
  const out = normalizeEaTide(st, rd);
  assert.deepEqual(out.map((o) => [o.n, o.v, o.u]), [["Lowestoft", -0.08, "mAOD"]]);
});

test("normalizeHubeau: latest height in meters and the change over the window", () => {
  const obs = [
    { code_station: "A1", date_obs: "2026-12-10T17:10:00Z", resultat_obs: 911, longitude: 6.68, latitude: 47.9 },
    { code_station: "A1", date_obs: "2026-12-10T16:40:00Z", resultat_obs: 891, longitude: 6.68, latitude: 47.9 },
    { code_station: "B2", date_obs: "2026-12-10T17:00:00Z", resultat_obs: 500, longitude: 2, latitude: 48 },
    { code_station: "C3", date_obs: "2026-12-10T17:00:00Z", resultat_obs: null, longitude: 2, latitude: 48 },
  ];
  const out = normalizeHubeau(obs, { A1: { n: "La Saône à Port", r: "La Saône" } });
  assert.equal(out.length, 2);
  const a = out.find((o) => o.i === "fr-A1");
  assert.equal(a.v, 0.911); assert.equal(a.d, 0.02); assert.equal(a.n, "La Saône à Port"); assert.equal(a.x.river, "La Saône");
  const b = out.find((o) => o.i === "fr-B2"); assert.equal(b.d, null); assert.equal(b.n, "B2");
});

test("normalizeErddap: newest row per buoy, units kept", () => {
  const j = { table: { columnNames: ["station_id", "longitude", "latitude", "time", "WaveHeight", "Hmax", "WavePeriod", "SeaTemperature", "WindSpeed"], rows: [
    ["M2", -5.43, 53.48, "2026-12-10T15:00:00Z", 1.641, 2.813, 4.219, 13.044, 26.413],
    ["M2", -5.43, 53.48, "2026-12-10T16:00:00Z", 1.7, 2.656, 4.2, 13.087, 27.551],
    ["M6", -15.88, 53.07, "2026-12-10T16:00:00Z", null, 4.375, 7.383, 12.557, 12.523],
  ] } };
  const out = normalizeErddap(j);
  assert.equal(out.length, 1);
  assert.deepEqual([out[0].n, out[0].v, out[0].x.hmax, out[0].x.wind, out[0].x.sst], ["Buoy M2", 1.7, 2.7, 28, 13.1]);
});

test("the router refuses anything else", async () => {
  const r = (p, m = "GET") => handleEurope(new Request("https://earthdar.com" + p, { method: m }), {}, ctx);
  assert.equal((await r("/api/eu/nope")).status, 404);
  assert.equal((await r("/api/eu/gauges?type=evil")).status, 400);
  assert.equal((await r("/api/eu/gauges?type=rain", "POST")).status, 405);
  assert.equal((await r("/api/eu/avalanche?date=2026-12-10x")).status, 400);
  assert.equal((await r("/api/eu/avalanche?date=2001-01-01")).status, 400);
  assert.equal((await r("/api/eu/sat/color/20261210T1640/1/0/0.jpg")).status, 400);
  assert.equal((await r("/api/eu/sat/evil/20261210T1640/1/0/0.png")).status, 400);
  assert.equal((await r("/api/eu/sat/color/20200101T0000/1/0/0.png")).status, 400);
  assert.equal((await r("/api/eu/sat/color/" + L.compactTime(Date.now() - 600000) + "/2/9/0.png")).status, 400);
});

test("layer helpers: compact time, frames, days, expressions, age", () => {
  assert.equal(L.compactTime(Date.UTC(2026, 11, 10, 16, 40)), "20261210T1640");
  const f = L.frameTimes(Date.UTC(2026, 11, 10, 16, 40), 600, 1800, 8);
  assert.equal(f.length, 8); assert.equal(f[7] - f[6], 1800000); assert.equal(f[7], Date.UTC(2026, 11, 10, 16, 40));
  const f15 = L.frameTimes(Date.UTC(2026, 11, 10, 16, 45), 900, 1000, 3);   // 1000 s rounds up to two steps of 15 min
  assert.equal(f15[2] - f15[1], 1800000);
  const days = L.avaDays(Date.UTC(2026, 11, 10, 12), 13);
  assert.equal(days.length, 15); assert.equal(days[13], "2026-12-10"); assert.equal(days[14], "2026-12-11"); assert.equal(days[0], "2026-11-27");
  const fw = L.fwiDays(Date.UTC(2026, 11, 10, 12)); assert.equal(fw.length, 7); assert.equal(fw[3], "2026-12-10");
  const e = L.levelExpr({ A: 1, B: 1, C: 3, D: 0, E: 5 });
  assert.deepEqual(e.slice(0, 2), ["match", ["get", "id"]]); assert.deepEqual(e[2], ["A", "B"]); assert.equal(e[3], "#ccff66"); assert.deepEqual(e[4], ["C"]); assert.equal(e[e.length - 1], "rgba(0,0,0,0)");
  assert.equal(L.levelExpr({ D: 0 }), "rgba(0,0,0,0)");
  assert.equal(L.levelExpr({ A: 1, C: 3 }, [3]).length, 5);
  assert.match(L.effisUrl("mf010.fwi", "2026-12-10"), /layers=mf010\.fwi.*&time=2026-12-10$/);
  const g = [{ t: 1000 }, { t: 1000 - 4 * 3600 }, { t: 1000 - 30 * 3600 }];
  assert.equal(L.withinAge(g, 1000, 6).length, 2); assert.equal(L.withinAge(g, 1000, 0).length, 3);
  assert.equal(L.fmtAgo(1000, 1000), "just now"); assert.equal(L.fmtAgo(1000 - 600, 1000), "10 min ago"); assert.equal(L.fmtAgo(1000 - 7200, 1000), "2 h ago");
});
