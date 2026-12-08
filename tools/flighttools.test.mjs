// node --test tools/flighttools.test.mjs : the sphere math of public/js/geomath2.js (the flight tools)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
// both files are classic scripts: run them with a CommonJS-style module (geomath2.js finds geomath.js in globalThis.__GeoMath)
const m1 = { exports: {} };
new Function("module", "window", fs.readFileSync(new URL("../public/js/geomath.js", import.meta.url), "utf8"))(m1);
const G = m1.exports; globalThis.__GeoMath = G;
const m2 = { exports: {} };
new Function("module", "window", fs.readFileSync(new URL("../public/js/geomath2.js", import.meta.url), "utf8"))(m2);
const F = m2.exports;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " " + a + " vs " + b);
const rel = (a, b, r, msg) => near(a, b, Math.abs(b) * r, msg);
const JFK = { lat: 40.639, lon: -73.779 }, LHR = { lat: 51.471, lon: -0.46 }, HKG = { lat: 22.312, lon: 113.915 }, SYD = { lat: -33.946, lon: 151.177 }, LAX = { lat: 33.942, lon: -118.408 };

test("JFK to LHR is about 3,451 mi (5,554 km) within 0.5%", () => {
  const km = G.haversineKm(JFK.lat, JFK.lon, LHR.lat, LHR.lon);
  rel(km, 5554, 0.005, "km"); rel(km / G.KM_PER_MI, 3451, 0.005, "mi"); rel(km / F.KM_PER_NM, 2999, 0.005, "nm");
});
test("destination: due east on the equator, and round trip with distance and bearing", () => {
  const p = F.destination(0, 0, 90, 1000); near(p.lat, 0, 1e-9); near(p.lon, 1000 / G.R_KM * G.DEG, 1e-9);
  const q = F.destination(JFK.lat, JFK.lon, G.bearing(JFK.lat, JFK.lon, LHR.lat, LHR.lon), G.haversineKm(JFK.lat, JFK.lon, LHR.lat, LHR.lon));
  near(q.lat, LHR.lat, 1e-6); near(q.lon, LHR.lon, 1e-6);
});
test("a circle of radius r: every point is r from the center (several centers, one near the antimeridian, one near a pole)", () => {
  for (const c of [JFK, HKG, SYD, { lat: 89, lon: 10 }, { lat: 0, lon: 179.9 }, { lat: -60, lon: -179.5 }]) {
    for (const r of [250, 2000, 7644]) {
      const ring = F.circlePoints(c.lat, c.lon, r, 120);
      assert.equal(ring.length, 121);
      for (const [lon, lat] of ring) near(G.haversineKm(c.lat, c.lon, lat, lon), r, r * 1e-6 + 1e-6, "radius");
      assert.deepEqual(ring[0], ring[ring.length - 1]);
    }
  }
  assert.deepEqual(F.circlePoints(0, 0, 0, 10), []); assert.deepEqual(F.circlePoints(0, 0, 21000, 10), []);
});
test("circle line is cut at the antimeridian: parts stay inside -180..180 with no jump over 180", () => {
  const parts = F.circleLine(0, 179, 1500, 180);
  assert.ok(parts.length >= 2);
  for (const p of parts) for (let i = 0; i < p.length; i++) { assert.ok(Math.abs(p[i][0]) <= 180 + 1e-9); if (i) assert.ok(Math.abs(p[i][0] - p[i - 1][0]) < 30); }
  const far = F.circleLine(40, 0, 1500, 180); assert.equal(far.length, 1);   // away from 180: one closed line
});
test("a circle around the pole is one line that closes on itself", () => {
  const parts = F.circleLine(89, 10, 500, 120);
  for (const p of parts) for (let i = 1; i < p.length; i++) assert.ok(Math.abs(p[i][0] - p[i - 1][0]) < 180 + 1e-9);
});
test("vertex: JFK to HKG goes far north (about 84 N, nearly over the pole), the vertex is on the route", () => {
  const v = F.vertex(JFK, HKG); assert.ok(v.onRoute); near(v.lat, 84, 1, "lat"); assert.ok(v.lat > 70);
  // the vertex is on the great circle: its distance from both ends adds up to the route
  const d = G.haversineKm(JFK.lat, JFK.lon, v.lat, v.lon) + G.haversineKm(v.lat, v.lon, HKG.lat, HKG.lon);
  rel(d, G.haversineKm(JFK.lat, JFK.lon, HKG.lat, HKG.lon), 1e-3);
});
test("vertex: south for Sydney to Santiago-like routes, and endpoint when the top is off the route", () => {
  const v = F.vertex(SYD, { lat: -33.39, lon: -70.79 }); assert.ok(v.lat < -33 && v.onRoute);
  const w = F.vertex(JFK, LAX); assert.ok(w.lat >= 40.639 - 1e-9 && w.lat < 45);   // JFK to LAX bulges slightly north of JFK
  const s = F.vertex({ lat: 10, lon: 0 }, { lat: 20, lon: 5 }); assert.equal(s.onRoute, false); near(s.lat, 20, 1e-9);
  const e = F.vertex({ lat: 0, lon: 0 }, { lat: 0, lon: 90 }); near(e.lat, 0, 1e-9);
});
test("antimeridian: Tokyo to Los Angeles is cut once, the line ends at +-180, and the vertex longitude is normalized", () => {
  const NRT = { lat: 35.765, lon: 140.386 };
  const parts = G.greatCircleLine(NRT, LAX, 1); assert.equal(parts.length, 2);
  near(parts[0][parts[0].length - 1][0], 180, 1e-9); near(parts[1][0][0], -180, 1e-9);
  const v = F.vertex(NRT, LAX); assert.ok(v.lon <= 180 && v.lon > -180); assert.ok(v.lat > 35.765);
  const km = F.routeLegs([NRT, LAX]); rel(km[0], 8800, 0.02);
});
test("final bearing: due east on the equator is 90; JFK to LHR arrives heading about 108", () => {
  near(F.finalBearing(0, 0, 0, 10), 90, 1e-9);
  near(F.finalBearing(JFK.lat, JFK.lon, LHR.lat, LHR.lon), 108, 2);
  near(F.finalBearing(10, 10, 20, 10), 0, 1e-9);
});
test("flight time bands: 500 mph plus 30 minutes, radii round trip, bandOf", () => {
  near(F.hoursToKm(1) / G.KM_PER_MI, 250, 1e-9); near(F.hoursToKm(10) / G.KM_PER_MI, 4750, 1e-6); assert.equal(F.hoursToKm(0.25), 0);
  for (const h of F.BAND_HOURS) near(G.flightMinutes(F.hoursToKm(h)), h * 60, 1);
  assert.equal(F.bandOf(100), 0); assert.equal(F.bandOf(F.hoursToKm(2) - 5), 1); assert.equal(F.bandOf(F.hoursToKm(10) + 100), 6);
  assert.equal(F.hm(440), "7 h 20 min"); assert.equal(F.tripMinutes([0, 0]), 60);
});
test("airport search: code first, then city, then name", () => {
  const list = [{ iata: "LHR", name: "London Heathrow Airport", city: "London", type: "L" }, { iata: "LCY", name: "London City Airport", city: "London", type: "M" },
    { iata: "JFK", name: "John F. Kennedy International Airport", city: "New York", type: "L" }, { iata: "LGA", name: "La Guardia Airport", city: "New York", type: "L" }];
  assert.equal(F.searchAirports(list, "jfk")[0].iata, "JFK"); assert.equal(F.searchAirports(list, "london")[0].iata, "LHR");
  assert.equal(F.searchAirports(list, "kennedy")[0].iata, "JFK"); assert.deepEqual(F.searchAirports(list, "zzz"), []);
  assert.equal(F.nearest(list.map((a, i) => Object.assign({ lat: i, lon: i }, a)), 2.2, 2.2).airport.iata, "JFK");
});
test("real airport file: JFK, LHR, HKG are there as large airports", () => {
  const j = JSON.parse(fs.readFileSync(new URL("../public/data/static/airports.json", import.meta.url), "utf8")), f = j.fields.indexOf("iata");
  for (const c of ["JFK", "LHR", "HKG", "SYD"]) assert.ok(j.rows.some((r) => r[f] === c && r[j.fields.indexOf("type")] === "L"), c);
});
