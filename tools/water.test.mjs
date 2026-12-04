// Tests of the tap water pieces: CSV and date parsing, matching a city to its water systems, the PFAS wording, and the generated city records.
//   node tools/water.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { csvLine, isoDate, normPlace, placeOfSystemName, pickSystems, inGeometry, pfasLabel, violationLabel, pfasClass, monthYear, PFAS_LIMITS } from "../src/water-lib.js";
import { WATER_CITIES } from "../src/water-cities.js";

test("csvLine: quotes, empty fields, commas inside quotes", () => {
  assert.deepEqual(csvLine('"2026Q3","TX1010013","CITY OF HOUSTON",,"CWS"'), ["2026Q3", "TX1010013", "CITY OF HOUSTON", "", "CWS"]);
  assert.deepEqual(csvLine('"A, B","say ""hi""",x,'), ["A, B", 'say "hi"', "x", ""]);
  assert.deepEqual(csvLine("a,b,,d"), ["a", "b", "", "d"]);
  assert.deepEqual(csvLine('"x",,'), ["x", "", ""]);
});

test("isoDate: SDWIS and UCMR dates", () => {
  assert.equal(isoDate("09/28/2026"), "2026-09-28");
  assert.equal(isoDate("9/27/2023"), "2023-09-27");
  assert.equal(isoDate(""), "");
  assert.equal(isoDate("2026-09-28"), "");
});

test("normPlace: city names meet the way utilities write them", () => {
  assert.equal(normPlace("Saint Paul"), "ST PAUL");
  assert.equal(normPlace("St. Paul"), "ST PAUL");
  assert.equal(normPlace("CITY OF HOUSTON"), "HOUSTON");
  assert.equal(normPlace("Fort Worth"), normPlace("FT WORTH"));
  assert.equal(normPlace("Winston-Salem"), "WINSTON SALEM");
  assert.equal(normPlace("Coeur d'Alene"), "COEUR DALENE");
  assert.equal(normPlace("Arlington Heights Village"), "ARLINGTON HEIGHTS");
});

test("placeOfSystemName: the place a utility is named after", () => {
  assert.equal(placeOfSystemName("CITY OF HOUSTON"), "HOUSTON");
  assert.equal(placeOfSystemName("FLINT, CITY OF"), "FLINT");
  assert.equal(placeOfSystemName("PHOENIX CITY OF"), "PHOENIX");
  assert.equal(placeOfSystemName("TOWN OF CARY WATER DEPARTMENT"), "CARY");
  assert.equal(placeOfSystemName("AUSTIN WATER"), "AUSTIN");
  assert.equal(placeOfSystemName("CFPUA-WILMINGTON"), "");
  assert.equal(placeOfSystemName("OAKLEY MHP"), "");
});

test("pickSystems: the biggest match leads, tiny neighbors are dropped, none matched gives none", () => {
  const c = [
    { id: "A", pop: 2000000, boundary: true, listed: true },
    { id: "B", pop: 1100, boundary: true, listed: false },        // a mobile home park inside the city
    { id: "C", pop: 150000, boundary: false, listed: true },      // a real second system
    { id: "D", pop: 90000, boundary: false, listed: false },      // matched by nothing
    { id: "E", pop: 0, boundary: true, listed: false },
  ];
  const r = pickSystems(c);
  assert.deepEqual(r.systems.map((s) => s.id), ["A", "C"]);
  assert.equal(r.more, 1);
  assert.deepEqual(pickSystems([{ id: "D", pop: 5, boundary: false, listed: false }]), { systems: [], more: 0 });
  assert.equal(pickSystems(Array.from({ length: 9 }, (_, i) => ({ id: "S" + i, pop: 100000 - i, boundary: true, listed: false })), 4).systems.length, 4);
});

test("inGeometry: polygon with a hole, multipolygon", () => {
  const sq = [[0, 0], [10, 0], [10, 10], [0, 10], [0, 0]], hole = [[4, 4], [6, 4], [6, 6], [4, 6], [4, 4]];
  assert.equal(inGeometry(2, 2, { type: "Polygon", coordinates: [sq, hole] }), true);
  assert.equal(inGeometry(5, 5, { type: "Polygon", coordinates: [sq, hole] }), false);
  assert.equal(inGeometry(11, 5, { type: "Polygon", coordinates: [sq] }), false);
  assert.equal(inGeometry(21, 5, { type: "MultiPolygon", coordinates: [[sq], [sq.map(([x, y]) => [x + 20, y])]] }), true);
  assert.equal(inGeometry(1, 1, null), false);
});

test("PFAS wording: records with dates, never a verdict", () => {
  assert.equal(PFAS_LIMITS.PFOA, 4); assert.equal(PFAS_LIMITS.PFOS, 4);
  const over = { n: 8, y0: "2023", y1: "2024", over: [{ c: "PFOA", v: 6.2, d: "2024-03-02" }], det: [] };
  assert.equal(pfasLabel(over), "PFOA at or above EPA's 4.0 ppt limit in 2024 test");
  assert.equal(pfasClass(over), 3);
  const two = { n: 8, y0: "2023", y1: "2024", over: [{ c: "PFOA", v: 6.2, d: "2023-03-02" }, { c: "PFOS", v: 5, d: "2024-03-02" }], det: [] };
  assert.equal(pfasLabel(two), "PFOA and PFOS at or above EPA's 4.0 ppt limit in 2023 and 2024 tests");
  const other = { n: 3, y0: "2024", y1: "2024", over: [{ c: "PFHxS", v: 12, d: "2024-05-01" }], det: [] };
  assert.equal(pfasClass(other), 4);
  assert.match(pfasLabel(other), /above the 2024 EPA limit \(10 ppt\)/);
  assert.equal(pfasClass({ n: 1, y0: "2025", y1: "2025", over: [], det: [{ c: "PFBS", v: 4.6, d: "2025-07-23" }] }), 2);
  assert.equal(pfasClass({ n: 1, y0: "2025", y1: "2025", over: [], det: [] }), 1);
  assert.equal(pfasClass(null), 0);
  assert.match(pfasLabel(null), /No UCMR 5/);
  for (const t of [pfasLabel(over), pfasLabel(other), pfasLabel(null), violationLabel([], "September 2021")]) assert.doesNotMatch(t, /\b(un)?safe\b/i);
});

test("violationLabel: counts and the latest month", () => {
  assert.equal(violationLabel([], "September 2021"), "No health-based violations reported since September 2021");
  const v = [{ c: "Arsenic", t: "MCL", n: 2, from: "2022-01-01", to: "2022-06-30", open: false }, { c: "Nitrate", t: "MCL", n: 1, from: "2024-07-01", to: "2024-07-31", open: false }];
  assert.equal(violationLabel(v, "September 2021"), "3 health-based violations reported since September 2021, the latest in July 2024");
  assert.equal(monthYear("2024-07-31"), "July 2024");
});

test("the city list: 1,000 US places with unique slugs", () => {
  assert.equal(WATER_CITIES.length, 1000);
  assert.equal(new Set(WATER_CITIES.map((c) => c.slug)).size, 1000);
  for (const slug of ["houston-tx", "flint-mi", "wilmington-nc", "new-york-city-ny", "los-angeles-ca"]) assert.ok(WATER_CITIES.some((c) => c.slug === slug), slug);
});

const FILE = new URL("../src/generated/water-cities.json", import.meta.url);
test("the generated city records are consistent", { skip: !fs.existsSync(FILE) }, () => {
  const w = JSON.parse(fs.readFileSync(FILE, "utf8"));
  assert.ok(w.sdwisAsOf && w.ucmrAsOf && w.since);
  const slugs = new Set(WATER_CITIES.map((c) => c.slug));
  for (const [slug, rec] of Object.entries(w.cities)) {
    assert.ok(slugs.has(slug), slug + " is not in the city list");
    assert.ok(rec.ids.length >= 1 && rec.ids.length <= 4, slug);
    for (const id of rec.ids) {
      const s = w.systems[id]; assert.ok(s, slug + ": " + id + " has no record");
      assert.match(s.st, /^[A-Z]{2}$/);   // the id prefix can differ from the state code: a system with an Indiana id may sit in Kentucky
      for (const x of s.v) assert.ok(x.n >= 1 && x.from, id);
      if (s.pf) for (const o of s.pf.over) assert.ok(o.v >= PFAS_LIMITS[o.c], id + " " + o.c);
    }
    assert.ok(w.systems[rec.ids[0]].pop >= w.systems[rec.ids[rec.ids.length - 1]].pop, slug + ": biggest first");
  }
  assert.ok(Object.keys(w.cities).length >= 950, "most of the 1,000 cities are matched");
  // the three cities of the brief are matched to the system everybody expects
  assert.equal(w.cities["houston-tx"].ids[0], "TX1010013");
  assert.equal(w.cities["flint-mi"].ids[0], "MI0002310");
  assert.equal(w.cities["wilmington-nc"].ids[0], "NC0465010");
});
