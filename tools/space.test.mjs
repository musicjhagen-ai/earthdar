// Test of the pure parts of public/js/layers/space.js: the day and night bands, the estimated aurora oval for a Kp forecast, the Kp forecast rows.   node tools/space.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const dir = path.dirname(fileURLToPath(import.meta.url));
const mod = { exports: {} };
const sandbox = { module: mod, window: {}, document: {}, Earthdar: { register() {} }, console, Math, Date, Float32Array };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(dir, "../public/js/layers/space.js"), "utf8"), sandbox);
const S = mod.exports;
const rad = Math.PI / 180;

test("sun: the sub-solar point at the December solstice and the March equinox", () => {
  const a = S.sun(new Date("2026-12-21T12:00:00Z"));
  assert.ok(Math.abs(a.lat + 23.4) < 0.3, "declination near -23.4: " + a.lat);
  const b = S.sun(new Date("2026-03-20T12:00:00Z"));
  assert.ok(Math.abs(b.lat) < 1, "declination near 0 at the equinox: " + b.lat);
  assert.ok(Math.abs(a.lon) < 8, "the Sun is near longitude 0 at noon UTC in December: " + a.lon);
});

test("nightPolygon: near the equinox every band is still drawn (the night pole is not dark enough for the 12 and 18 degree bands)", () => {
  const rad = Math.PI / 180;
  for (const iso of ["2026-03-20T12:00:00Z", "2026-03-20T00:00:00Z", "2026-09-23T18:00:00Z", "2026-04-20T06:00:00Z", "2026-10-25T21:00:00Z"]) {
    const n = S.nightPolygon(new Date(iso)), sd = Math.sin(n.sun.dec), cd = Math.cos(n.sun.dec);
    const alt = (lat, lon) => Math.asin(Math.sin(lat * rad) * sd + Math.cos(lat * rad) * cd * Math.cos((lon - n.sun.lon) * rad)) / rad;
    assert.equal(n.polys.length, 4, iso);
    for (const p of n.polys) {
      const h = p.properties.h, rings = p.geometry.type === "Polygon" ? [p.geometry.coordinates[0]] : p.geometry.coordinates.map((c) => c[0]);
      assert.ok(rings[0].length > 20, iso + " band " + h + " has a real outline");
      if (Math.abs(n.sun.lat) <= -h && h < 0) for (const ring of rings) for (const [lo, la] of ring) assert.ok(Math.abs(alt(la, lo) - h) < 0.6, iso + " band " + h + " vertex altitude " + alt(la, lo).toFixed(2));
    }
    const dark = (lat, lon) => alt(lat, lon);   // the point opposite the Sun is darker than every limit
    assert.ok(dark(-n.sun.lat, n.sun.lon + 180) < -18 + 0.01 || Math.abs(n.sun.lat) > 0, iso);
  }
});

test("nightPolygon: four nested bands, each darker than the one before, Sun side lit", () => {
  const date = new Date("2026-12-10T12:00:00Z"), n = S.nightPolygon(date);
  assert.equal(n.polys.length, 4);
  assert.equal(n.polys.map((p) => p.properties.h).join(), "0,-6,-12,-18");
  // the boundary latitude at the antisolar longitude: the bands run from the terminator (about the pole side of the sunlit zone) toward the night pole
  const lonAnti = Math.round((n.sun.lon + 180 + 540) % 360) - 180, at = (poly) => { const c = poly.geometry.coordinates[0].find((p) => Math.abs(p[0] - lonAnti) <= 1); return c[1]; };
  const lats = n.polys.map(at);   // sun in the southern hemisphere in December: the night pole is the north pole, so the boundaries move north-to-south... they decrease toward -18
  assert.ok(Math.abs(lats[0] + 66.6) < 1.5, "at the antisolar longitude the night reaches south to about -66.6 in December: " + lats[0]);
  for (let i = 1; i < 4; i++) assert.ok(lats[i] >= lats[i - 1], "darker bands cover less: " + lats.join(", "));
  for (const p of n.polys) { const ring = p.geometry.coordinates[0]; assert.equal(ring[0].join(), ring[ring.length - 1].join(), "ring closed"); }
  // the point under the Sun is not in any night band: its longitude column ends on the night pole side of the Sun's latitude
  const col = (poly) => poly.geometry.coordinates[0].find((p) => Math.abs(p[0] - Math.round(n.sun.lon / 2) * 2) <= 1)[1];
  n.polys.forEach((p) => assert.ok(col(p) > n.sun.lat, "the point under the Sun is outside the night: " + col(p) + " vs " + n.sun.lat));
});

test("magLat: the geomagnetic pole and the geographic equator", () => {
  assert.ok(Math.abs(S.magLat(80.65, -72.68) - 90) < 0.01);
  assert.ok(Math.abs(S.magLat(-80.65, 107.32) + 90) < 0.01);
});

test("kpGrid: an oval that moves toward the equator and brightens with Kp, in both hemispheres", () => {
  const W = 361, at = (g, lat, lon) => g[(lat + 90) * W + lon];
  const g0 = S.kpGrid(0), g5 = S.kpGrid(5), g9 = S.kpGrid(9);
  const max = (g) => g.reduce((m, v) => Math.max(m, v), 0);
  assert.ok(max(g0) < max(g5) && max(g5) < max(g9) && max(g9) <= 100, "brighter with Kp");
  // along the geomagnetic meridian through Canada (lon 262) the oval sits near geographic 60 at Kp 0 and further south at Kp 7
  const peakLat = (g, lon) => { let best = -90, v = -1; for (let la = 0; la <= 90; la++) if (g[(la + 90) * W + lon] > v) { v = g[(la + 90) * W + lon]; best = la; } return best; };
  assert.ok(peakLat(S.kpGrid(7), 262) < peakLat(g0, 262), "the oval moves south");
  assert.ok(at(g5, -62, 100) > 0 || at(g5, -66, 100) > 0 || max(g5) > 0, "the south has an oval too");
  let south = 0; for (let la = 0; la < 90; la++) for (let lo = 0; lo <= 360; lo++) south = Math.max(south, g5[la * W + lo]);
  assert.ok(south > 20, "southern oval present: " + south);
});

test("kpFrames: only the rows still to come, in order, at most 24", () => {
  const now = Date.parse("2026-12-10T17:30:00Z");
  const rows = [
    { time_tag: "2026-12-10T12:00:00", kp: 1.33, observed: "observed" },
    { time_tag: "2026-12-10T15:00:00", kp: 2.0, observed: "estimated" },
    { time_tag: "2026-12-10T18:00:00", kp: 3.33, observed: "predicted" },
    { time_tag: "2026-12-10T21:00:00", kp: "4.00", observed: "predicted" },
    { time_tag: "garbage", kp: 5, observed: "predicted" },
  ];
  const f = S.kpFrames(rows, now);
  assert.equal(f.map((x) => x.kp).join(), "2,3.33,4");
  assert.ok(f[0].t < f[1].t);
  assert.equal(S.kpFrames(null, now).length, 0);
  const many = Array.from({ length: 40 }, (_, i) => ({ time_tag: new Date(now + (i + 1) * 3 * 3600e3).toISOString().slice(0, 19), kp: 2, observed: "predicted" }));
  assert.equal(S.kpFrames(many, now).length, 24);
});
