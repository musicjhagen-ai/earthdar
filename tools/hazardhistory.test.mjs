// node --test tools/hazardhistory.test.mjs : the pure parts of the tornado history and storm reports maps (public/js/layers/hazardhistory.js) and a sanity check of the built data files
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const mod = { exports: {} };
new Function("module", fs.readFileSync(new URL("../public/js/layers/hazardhistory.js", import.meta.url), "utf8"))(mod);
const L = mod.exports;
const data = (n) => JSON.parse(fs.readFileSync(new URL("../public/data/static/" + n, import.meta.url), "utf8"));
const size = (n) => fs.statSync(new URL("../public/data/static/" + n, import.meta.url)).size;

test("dates, times, ratings", () => {
  assert.equal(L.fmtDate(19990503), "May 3, 1999"); assert.equal(L.fmtTime(1437), "2:37 pm"); assert.equal(L.fmtTime(5), "12:05 am"); assert.equal(L.fmtTime(1200), "12:00 pm");
  assert.equal(L.ratingOf(5, 19990503), "F5"); assert.equal(L.ratingOf(3, 20110427), "EF3"); assert.equal(L.ratingOf(1, 20070131), "F1"); assert.equal(L.ratingOf(1, 20070201), "EF1");
  assert.equal(L.ratingOf(-9, 19990503), "Not rated"); assert.equal(L.badgeRating(-9, 20200101), "?");
});
test("lengths, widths, decades", () => {
  assert.equal(L.fmtLength(158), "15.8 mi (25.4 km)"); assert.equal(L.fmtLength(0), "Under 0.1 mi"); assert.equal(L.fmtLength(2190), "219 mi (352 km)");
  assert.equal(L.fmtWidth(880), "880 yd (805 m)"); assert.equal(L.fmtWidth(0), "");
  assert.equal(L.decadeIndex(19500101), 0); assert.equal(L.decadeIndex(19991231), 4); assert.equal(L.decadeIndex(20250601), 7);
  assert.deepEqual([0, 4, 5, 7].map(L.decadeLabel), ["50s", "90s", "00s", "20s"]);
});
test("filters, totals, notable list", () => {
  const rows = [{ i: 0, d: 0, m: 1, fat: 0, inj: 2, len: 3 }, { i: 1, d: 3, m: 5, fat: 10, inj: 50, len: 9 }, { i: 2, d: 3, m: -9, fat: 0, inj: 0, len: 0 }];
  assert.equal(rows.filter((r) => L.passesT(r, { d: new Set(), m: new Set() })).length, 3);
  assert.equal(rows.filter((r) => L.passesT(r, { d: new Set([3]), m: new Set() })).length, 2);
  assert.equal(rows.filter((r) => L.passesT(r, { d: new Set([3]), m: new Set([-9]) })).length, 1);
  const yrs = [{ y: 1953, d: 0, m: 1 }, { y: 1999, d: 4, m: 3 }, { y: 2011, d: 6, m: 4 }];   // the year slider: first and last year, both included
  assert.equal(yrs.filter((r) => L.passesT(r, { d: new Set(), m: new Set(), y: [1999, 2011] })).length, 2);
  assert.equal(yrs.filter((r) => L.passesT(r, { d: new Set([4]), m: new Set(), y: [1950, 2000] })).length, 1);
  assert.equal(yrs.filter((r) => L.passesT(r, { d: new Set(), m: new Set(), y: null })).length, 3);
  assert.deepEqual(L.totalsT(rows), { n: 3, fat: 10, inj: 52 });
  assert.deepEqual(L.notable(rows, 1, 1, 1).map((r) => r.i), [1]); assert.equal(L.notable(rows, 3, 0, 0).length, 3);
  assert.equal(L.casualty({ fat: 1, inj: 0 }), "1 death"); assert.equal(L.casualty({ fat: 2, inj: 1000 }), "2 deaths, 1,000 injured"); assert.equal(L.casualty({ fat: 0, inj: 0 }), "");
});
test("storm report tiers and magnitudes", () => {
  assert.equal(L.tierOf(0, 0, 0, 0), 2); assert.equal(L.tierOf(1, 100, 0, 0), 0); assert.equal(L.tierOf(1, 175, 0, 0), 1); assert.equal(L.tierOf(1, 275, 0, 0), 2); assert.equal(L.tierOf(1, 100, 1, 0), 2);
  assert.equal(L.tierOf(2, 50, 0, 0), 0); assert.equal(L.tierOf(2, 58, 0, 0), 1); assert.equal(L.tierOf(2, 70, 0, 0), 2);
  assert.equal(L.fmtMag(1, 175), "1.75 in"); assert.equal(L.fmtMag(1, 100), "1.0 in"); assert.equal(L.fmtMag(1, 75), "0.75 in"); assert.equal(L.fmtMag(2, 65), "65 kt (75 mph)"); assert.equal(L.fmtMag(2, 0), "Not given"); assert.equal(L.fmtMag(0, 3), "EF3");
});
test("tornado data files: every decade, sane rows, each under 2 MB", () => {
  let n = 0, deaths = 0, rated = 0;
  for (const d of L.DECADES) {
    const name = "tornado-history-" + d + "s.json", f = data(name);
    assert.ok(size(name) < 2e6, name);
    assert.equal(f.fields.length, 11);
    const rows = L.parseTornado(f, 0); n += rows.length;
    for (const r of rows) {
      assert.equal(Math.floor(r.ymd / 10000 / 10) * 10, d, name + " " + r.ymd);
      assert.ok(r.ll[1] > 17 && r.ll[1] < 72 && r.ll[0] > -180 && r.ll[0] < -64, "start " + r.ymd + r.ll);
      assert.ok(r.m >= -9 && r.m <= 5 && r.m !== -8); assert.ok(r.fat >= 0 && r.inj >= 0 && r.len >= 0);
      if (r.end) assert.ok(r.end[1] > 17 && r.end[1] < 72 && r.end[0] > -180 && r.end[0] < -64, "end " + r.ymd);
      if (r.m >= 0) rated++; deaths += r.fat;
    }
  }
  assert.ok(n > 73000 && n < 75000, "count " + n); assert.ok(deaths > 5000 && deaths < 7000, "deaths " + deaths); assert.ok(rated > 70000);
});
test("storm report files", () => {
  for (const k of ["tornado", "hail", "wind"]) {
    const name = "storm-reports-2025-" + k + ".json", f = data(name);
    assert.ok(size(name) < 2e6, name); assert.equal(f.fields.length, 9);
    const rows = L.parseReports(f, 0, 0); assert.ok(rows.length > 1000, name);
    for (const r of rows) assert.ok(r.ymd >= 20241231 && r.ymd <= 20251231 && r.ll[1] > 17 && r.ll[1] < 72 && r.hhmm >= 0 && r.hhmm < 2400, name + r.ymd);
  }
  assert.ok(L.parseReports(data("storm-reports-2025-hail.json"), 1, 0).every((r) => r.mag >= 75 && r.mag <= 800));
});

test("storm reports: day of year, date labels, date and state filters, every year file", () => {
  assert.equal(L.dayOfYear(20250101), 1); assert.equal(L.dayOfYear(20251231), 365); assert.equal(L.dayOfYear(20240301), 61); assert.equal(L.dayOfYear(20241231, 2025), 0);
  assert.equal(L.fmtDay(2025, 1), "Jan 1"); assert.equal(L.fmtDay(2024, 60), "Feb 29"); assert.equal(L.fmtDay(2025, 366), "Dec 31");
  const rows = [{ t: 0, mo: 3, doy: 70, st: "TX" }, { t: 1, mo: 5, doy: 130, st: "OK" }, { t: 2, mo: 5, doy: 140, st: "TX" }];
  const n = (sel) => rows.filter((r) => L.passesR(r, sel)).length;
  assert.equal(n({ t: new Set(), mo: new Set(), doy: null, st: "" }), 3);
  assert.equal(n({ t: new Set(), mo: new Set(), doy: [100, 366], st: "" }), 2);
  assert.equal(n({ t: new Set(), mo: new Set(), doy: [100, 135], st: "TX" }), 0);
  assert.equal(n({ t: new Set([2]), mo: new Set([5]), doy: [1, 366], st: "TX" }), 1);
  const idx = data("storm-reports-years.json");
  assert.ok(idx.years.length >= 1);
  for (const y of idx.years) for (const k of ["tornado", "hail", "wind"]) { const f = data("storm-reports-" + y + "-" + k + ".json"); assert.ok(f.rows.length > 100, y + k); assert.ok(f.rows.filter((r) => Math.floor(r[0] / 10000) !== y).length <= 3, y + k + " rows outside the year"); assert.equal(f.year, y); }
});
