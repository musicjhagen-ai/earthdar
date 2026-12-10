// node --test tools/hazards-w1a.test.mjs : the pure parts of the quake archive, volcano / tsunami year range, storm filters and GDACS parsing
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const load = (f) => { const mod = { exports: {} }; const E = { register() {}, page: { slug: "x" } };
  new Function("module", "Earthdar", "window", fs.readFileSync(new URL("../public/js/layers/" + f, import.meta.url), "utf8"))(mod, E, { Earthdar: E, matchMedia: () => ({}) }); return mod.exports; };

test("quakes: usgs features, depth classes, region box", () => {
  const Q = load("quakes.js");
  const f = Q.usgsFeatures({ features: [{ id: "a", geometry: { coordinates: [140, 35, 12] }, properties: { mag: 6.1, place: "x", time: 1, tsunami: 1, url: "u" } }] });
  assert.equal(f[0].properties.depth, 12); assert.equal(f[0].properties.id, "a"); assert.equal(f[0].properties.tsunami, 1);
  assert.ok(Q.DEPTH.shallow[0] < 0 && Q.DEPTH.shallow[1] === Q.DEPTH.mid[0] && Q.DEPTH.mid[1] === Q.DEPTH.deep[0]);
  assert.deepEqual(Q.REGION["japan-earthquakes"], [122, 24, 150, 46]);
  assert.ok(Q.RANGES.some((r) => r[0] === "year") && Q.RANGES.some((r) => r[0] === "decades"));
});
test("year filter expression", () => {
  const V = load("hazards2.js");
  assert.equal(V.yearFilter(null, "y", "vei", 0), null);
  assert.deepEqual(V.yearFilter([1900, 1950], "y", "vei", 3), ["all", [">=", ["coalesce", ["get", "vei"], -1], 3], [">=", ["coalesce", ["get", "y"], 0], 1900], ["<=", ["coalesce", ["get", "y"], 0], 1950]]);
  assert.equal(V.yearText(-500), "500 BC"); assert.equal(V.yearText(1980), "1980");
});
test("storm filters and GDACS parsing", () => {
  const H = load("hazards.js");
  assert.ok(H.stormPasses({ basin: "WP", kt: 70 }, "WP", 64)); assert.ok(!H.stormPasses({ basin: "WP", kt: 40 }, "WP", 64)); assert.ok(!H.stormPasses({ basin: "NA", kt: 90 }, "WP", 0)); assert.ok(H.stormPasses({ basin: "NA", kt: 0 }, "all", 0));
  const d = { features: [{ geometry: { type: "Point", coordinates: [1, 2] }, properties: { eventtype: "DR", eventid: 7, name: "Drought", alertlevel: "Red", fromdate: "2026-12-01T00:00:00", url: { report: "https://x" } } }, { geometry: { type: "Polygon" }, properties: {} }] };
  const f = H.gdacsFeatures(d);
  assert.equal(f.length, 1); assert.equal(f[0].properties.id, "DR7"); assert.equal(f[0].properties.type, "Drought"); assert.ok(f[0].properties.from.endsWith("Z"));
  assert.deepEqual(H.gdacsFeatures(null), []);
});
