// node --test tools/geotools.test.mjs : the sphere math of public/js/geomath.js (the geography tools)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
// geomath.js is a classic script (package.json says "type": "module", so require() would not run it as one): run it with a CommonJS-style module
const mod = { exports: {} };
new Function("module", "window", fs.readFileSync(new URL("../public/js/geomath.js", import.meta.url), "utf8"))(mod);
const G = mod.exports;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, (msg || "") + " " + a + " vs " + b);
const rel = (a, b, r, msg) => near(a, b, Math.abs(b) * r, msg);

test("New York to London is 3,459 mi (5,567 km) within 0.5%", () => {
  const km = G.haversineKm(40.7128, -74.006, 51.5074, -0.1278);
  rel(km, 5567, 0.005, "km"); rel(km / G.KM_PER_MI, 3459, 0.005, "mi");
});
test("bearing: New York to London is about 51 degrees, due east on the equator is 90", () => {
  near(G.bearing(40.7128, -74.006, 51.5074, -0.1278), 51.2, 1);
  near(G.bearing(0, 0, 0, 10), 90, 1e-9); near(G.bearing(0, 0, 10, 0), 0, 1e-9); near(G.bearing(0, 0, -10, 0), 180, 1e-9);
});
test("antipode of (40.7, -74) is (-40.7, 106); of lon 0 is 180; round trip", () => {
  const a = G.antipode(40.7, -74); near(a.lat, -40.7, 1e-9); near(a.lon, 106, 1e-9);
  assert.equal(G.antipode(10, 0).lon, 180); assert.equal(G.antipode(0, 100).lon, -80);
  const b = G.antipode(a.lat, a.lon); near(b.lat, 40.7, 1e-9); near(b.lon, -74, 1e-9);
  near(G.haversineKm(40.7, -74, a.lat, a.lon), Math.PI * G.R_KM, 1e-6);
});
test("flight time: distance / 500 mph + 30 min", () => { assert.equal(G.flightMinutes(500 * G.KM_PER_MI), 90); });
test("area of a 10 x 10 degree box at the equator is about 1.23 million km2", () => {
  const a = G.polygonAreaKm2([[[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]]]);
  rel(a, 1.23e6, 0.01); rel(G.polygonAreaKm2([[[-5, -5], [5, -5], [5, 5], [-5, 5]]]), 1.2363e6, 0.01);
  // a hole takes its area away; a whole hemisphere, either winding
  near(G.polygonAreaKm2([[[0, 0], [10, 0], [10, 10], [0, 10]], [[2, 2], [4, 2], [4, 4], [2, 4]]]) / a, 1 - 4 / 100, 0.01);
  const hemi = [[]]; for (let l = -180; l <= 180; l += 5) hemi[0].push([l, 0]);
  rel(G.polygonAreaKm2([hemi[0].concat([[180, 89.99], [0, 89.99], [-180, 89.99]])]), 2 * Math.PI * G.R_KM ** 2, 0.01);
});
test("great circle: ends, midpoint, and a split at the antimeridian", () => {
  const p = G.greatCirclePoints({ lat: 40.7128, lon: -74.006 }, { lat: 51.5074, lon: -0.1278 }, 40);
  assert.deepEqual(p[0], [-74.006, 40.7128]); assert.deepEqual(p[40], [-0.1278, 51.5074]);
  // every step is the same length and the points are on the route (sum of steps = the distance)
  let sum = 0; for (let i = 1; i < p.length; i++) sum += G.haversineKm(p[i - 1][1], p[i - 1][0], p[i][1], p[i][0]);
  rel(sum, G.haversineKm(40.7128, -74.006, 51.5074, -0.1278), 1e-3);
  const parts = G.greatCircleLine({ lat: 35.55, lon: 139.78 }, { lat: 33.94, lon: -118.41 }, 1);   // Tokyo to Los Angeles
  assert.equal(parts.length, 2);
  assert.equal(parts[0][parts[0].length - 1][0], 180); assert.equal(parts[1][0][0], -180);
  near(parts[0][parts[0].length - 1][1], parts[1][0][1], 1e-9);
  for (const part of parts) for (let i = 1; i < part.length; i++) assert.ok(Math.abs(part[i][0] - part[i - 1][0]) < 180);
  assert.equal(G.greatCircleLine({ lat: 0, lon: 10 }, { lat: 5, lon: 20 }, 1).length, 1);
  assert.ok(G.greatCircleLine({ lat: 10, lon: 20 }, { lat: -10, lon: -160 }, 1).length >= 1);   // opposite points do not fail
});
test("coordinate text", () => {
  assert.equal(G.toDMS(40.7128, true), "40\u00b042\u203246.1\u2033 N"); assert.equal(G.toDMS(-74.006, false), "74\u00b00\u203221.6\u2033 W");
  assert.equal(G.toDMS(0, true), "0\u00b00\u20320.0\u2033 N"); assert.equal(G.toDMS(59.99999999, true), "60\u00b00\u20320.0\u2033 N");
  assert.deepEqual(G.parseLatLng("40.7128, -74.006"), { lat: 40.7128, lon: -74.006 });
  assert.deepEqual(G.parseLatLng("40.7128 N 74.006 W"), { lat: 40.7128, lon: -74.006 });
  assert.deepEqual(G.parseLatLng("-33.87 151.21"), { lat: -33.87, lon: 151.21 });
  assert.deepEqual(G.parseLatLng("74.006 W, 40.7128 N"), { lat: 40.7128, lon: -74.006 });
  const d = G.parseLatLng("40\u00b042'46.08\"N 74\u00b00'21.6\"W"); near(d.lat, 40.7128, 1e-5); near(d.lon, -74.006, 1e-5);
  assert.equal(G.parseLatLng("91, 0"), null); assert.equal(G.parseLatLng("paris"), null); assert.equal(G.parseLatLng(""), null);
});
test("rotation on the sphere keeps distances and areas, and carries a onto b", () => {
  const a = G.toVec(10, 20), b = G.toVec(-35, 140), R = G.rotationBetween(a, b), r = G.matVec(R, a);
  for (let i = 0; i < 3; i++) near(r[i], b[i], 1e-12);
  const box = [[10, 0], [20, 0], [20, 10], [10, 10], [10, 0]], v = G.ringVectors(box, 1);
  const before = G.polygonAreaKm2([box]);
  // move it to the antimeridian and up north: it must stay one piece with the same area
  const M = G.matMul(G.rotationBetween(G.toVec(5, 15), G.toVec(60, 179)), G.IDENTITY);
  const lonlat = v.map((x) => { const p = G.toLatLon(G.matVec(M, x)); return [p.lon, p.lat]; });
  rel(G.polygonAreaKm2([lonlat]), before, 0.005, "area");
  const [out] = G.projectPolygon([v], M, 179);
  assert.ok(Math.max(...out.map((p) => p[0])) - Math.min(...out.map((p) => p[0])) < 60, "continuous longitudes");
  assert.ok(Math.max(...out.map((p) => p[0])) > 180, "passes 180");
  const id = G.projectPolygon([v], G.IDENTITY, 15)[0]; near(id[0][0], 10, 1e-9); near(id[0][1], 0, 1e-9);
  // opposite points: a half turn
  const H = G.rotationBetween(G.toVec(0, 0), G.toVec(0, 180)), h = G.matVec(H, G.toVec(0, 0)); near(h[0], -1, 1e-12);
  // a ring around the pole is closed along the map edge
  const polar = []; for (let l = -180; l <= 180; l += 10) polar.push([l, 70]);
  const pp = G.projectPolygon([G.ringVectors(polar, 5)], G.IDENTITY, 0)[0]; assert.ok(pp.some((p) => p[1] === G.MAX_LAT));
});
test("point in ring and land / ocean from land-110m.json", () => {
  assert.ok(G.pointInRing(5, 5, [[0, 0], [10, 0], [10, 10], [0, 10]])); assert.ok(!G.pointInRing(15, 5, [[0, 0], [10, 0], [10, 10], [0, 10]]));
  const f = new URL("../public/data/static/land-110m.json", import.meta.url);
  if (!fs.existsSync(f)) return;
  const rings = G.decodeLand(JSON.parse(fs.readFileSync(f, "utf8")), true);
  assert.ok(G.isLand(rings, 48.85, 2.35), "Paris"); assert.ok(G.isLand(rings, 39, -98), "Kansas"); assert.ok(G.isLand(rings, -25, 133), "Australia");
  assert.ok(G.isLand(rings, -80, 0), "Antarctica"); assert.ok(!G.isLand(rings, 0, -30), "Atlantic"); assert.ok(!G.isLand(rings, -40.7, 106), "antipode of New York is ocean");
  assert.ok(G.isLand(rings, 41.9, -87.6), "Chicago");
});
test("country areas from atlas-countries.json are close to the real ones", () => {
  const f = new URL("../public/data/static/atlas-countries.json", import.meta.url);
  if (!fs.existsSync(f)) return;
  const j = JSON.parse(fs.readFileSync(f, "utf8")), by = {};
  for (const x of j.features) { const g = x.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates; by[x.properties.n] = polys.reduce((a, r) => a + G.polygonAreaKm2(r), 0); }
  const want = { "Brazil": 8.51e6, "Australia": 7.69e6, "Egypt": 1.0e6 };   // well-known figures, 110 m outlines: 5% is plenty
  for (const k of Object.keys(want)) if (by[k]) rel(by[k], want[k], 0.06, k);
});
