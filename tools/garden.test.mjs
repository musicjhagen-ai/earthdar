// Growing zones and frost dates: the math (src/garden-lib.js) and the built data (public/data/static/garden-*.json).   node --test tools/garden.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zoneOf, zoneRange, zoneIndex, ZONES, mmddToDoy, doyText, doyShort, doyParts, km, nearestStation, meanAnnualMin, zoneColor, fToC } from "../src/garden-lib.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");

test("zoneOf cuts the average yearly low into 5 degree half zones", () => {
  assert.equal(zoneOf(-60), "1a");
  assert.equal(zoneOf(-55.1), "1a");
  assert.equal(zoneOf(-55), "1b");
  assert.equal(zoneOf(-16.9), "5a");      // Minneapolis
  assert.equal(zoneOf(-10), "6a");
  assert.equal(zoneOf(-5.01), "6a");
  assert.equal(zoneOf(-5), "6b");
  assert.equal(zoneOf(-0.1), "6b");
  assert.equal(zoneOf(0), "7a");
  assert.equal(zoneOf(5), "7b");
  assert.equal(zoneOf(40), "11a");
  assert.equal(zoneOf(45), "11b");
  assert.equal(zoneOf(69.9), "13b");
  assert.equal(zoneOf(-80), "1a");        // clamped
  assert.equal(zoneOf(95), "13b");
  assert.equal(zoneOf(NaN), null);
  assert.equal(zoneOf("x"), null);
});
test("zoneRange is the inverse of zoneOf", () => {
  assert.deepEqual(zoneRange("6b"), [-5, 0]);
  assert.deepEqual(zoneRange("1a"), [-60, -55]);
  assert.deepEqual(zoneRange("13b"), [65, 70]);
  assert.equal(zoneRange("x"), null);
  assert.equal(ZONES.length, 26);
  for (const z of ZONES) { const [lo, hi] = zoneRange(z); assert.equal(zoneOf(lo), z); assert.equal(zoneOf(hi - 0.01), z); }
  assert.equal(zoneIndex("1a"), 0); assert.equal(zoneIndex("13b"), 25);
});
test("dates are days of a non-leap year", () => {
  assert.equal(mmddToDoy("01/01"), 1);
  assert.equal(mmddToDoy("05/04"), 124);
  assert.equal(mmddToDoy("12/31"), 365);
  assert.equal(mmddToDoy("02/29"), null);
  assert.equal(mmddToDoy("13/01"), null);
  assert.equal(mmddToDoy(" -9999.0"), null);
  assert.equal(mmddToDoy(null), null);
  assert.equal(doyText(124), "May 4");
  assert.equal(doyText(281), "October 8");
  assert.equal(doyShort(365), "Dec 31");
  assert.equal(doyText(0), null);
  assert.deepEqual(doyParts(32), { month: 1, day: 1 });
  for (let d = 1; d <= 365; d++) { const p = doyParts(d); assert.equal(mmddToDoy(String(p.month + 1).padStart(2, "0") + "/" + String(p.day).padStart(2, "0")), d); }
});
test("meanAnnualMin ignores missing years and wants enough of them", () => {
  const v = Array.from({ length: 30 }, (_, i) => (i % 2 ? "-10" : "-20"));
  assert.equal(meanAnnualMin(v), -15);
  assert.equal(meanAnnualMin(v.map((x, i) => (i < 6 ? "M" : x)), 24), -15);
  assert.equal(meanAnnualMin(v.map((x, i) => (i < 7 ? "M" : x)), 24), null);
  assert.equal(meanAnnualMin(["-5", 5, "T", "M"], 2), 0);
});
test("distance and the nearest station", () => {
  assert.ok(Math.abs(km(0, 0, 0, 1) - 111.19) < 0.1);
  const st = [{ lat: 40, lon: -105, elev: 1600, a: 1 }, { lat: 40.3, lon: -105, elev: 1650, a: 1 }, { lat: 40.05, lon: -105, elev: 3000, a: 1 }, { lat: 40.01, lon: -105, elev: 1600, a: 0 }];
  const best = nearestStation(st, 40.02, -105, 1620, (s) => s.a === 1, 80);
  assert.equal(best.s.lat, 40);                // the mountain station is nearer than the second one but 1,400 m higher
  assert.equal(nearestStation(st, 10, 10, 0, () => true, 80), null);
  assert.ok(zoneColor("6b").startsWith("#") && zoneColor("1a") !== zoneColor("13b"));
  assert.ok(Math.abs(fToC(-5) - -20.556) < 0.01);
});

// the built data: spot checks against known values
const D = path.join(root, "public/data/static/garden-cities.json");
test("built data: three known cities", { skip: !fs.existsSync(D) }, () => {
  const d = JSON.parse(fs.readFileSync(D, "utf8")), by = (s) => d.cities.find((c) => c.slug === s);
  const den = by("denver-co"), mia = by("miami-fl"), msp = by("minneapolis-mn");
  assert.ok(["6a", "6b", "7a"].includes(den.zone), "Denver zone " + den.zone);
  assert.ok(den.l50 >= mmddToDoy("04/25") && den.l50 <= mmddToDoy("05/20"), "Denver last frost " + doyText(den.l50));
  assert.ok(den.f50 > den.l50 && den.gsl > 120 && den.gsl < 200);
  assert.ok(["10b", "11a", "11b"].includes(mia.zone), "Miami zone " + mia.zone);
  assert.equal(mia.gsl, 365);
  assert.ok(["4b", "5a", "5b"].includes(msp.zone), "Minneapolis zone " + msp.zone);
  assert.ok(msp.l50 >= mmddToDoy("04/15") && msp.l50 <= mmddToDoy("05/10"), "Minneapolis last frost " + doyText(msp.l50));
  // every city: last frost comes before first frost unless the winters are mild, and the 10% date is not before the 50% date
  for (const c of d.cities) {
    if (c.fs && c.gsl < 300) { assert.ok(c.l10 >= c.l50, c.slug + " last-frost order"); assert.ok(c.f10 <= c.f50, c.slug + " first-frost order"); assert.ok(c.f50 > c.l50, c.slug); }
    if (c.zone) assert.equal(c.zone, zoneOf(c.minF), c.slug);
  }
  assert.ok(d.cities.length >= 990);
  assert.ok(fs.statSync(D).size < 1e6);
});
test("built data: the station file is small and well formed", { skip: !fs.existsSync(path.join(root, "public/data/static/garden-stations.json")) }, () => {
  const f = path.join(root, "public/data/static/garden-stations.json"), s = JSON.parse(fs.readFileSync(f, "utf8"));
  assert.ok(fs.statSync(f).size < 3e6);
  assert.ok(s.stations.length > 5000);
  for (const r of s.stations) { assert.equal(r.length, 15); assert.ok(r[3] > 15 && r[3] < 75 && r[4] > -180 && r[4] < 180, r[0]); if (r[6] !== null) assert.ok(r[6] > -70 && r[6] < 75, r[0]); }
});
