// Time and unit tools: the pair list, the time difference text, and the weather formulas against NWS reference values.   node --test tools/timetools.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PAIRS, PAIR_CITIES, pairSlug, clockSignature } from "../src/timediff-pairs.js";
import { segments, bestWindow, clockText } from "../src/timediff-pages.js";
import { CITIES } from "../src/cities.js";
import "../public/js/weather-units.js";

const W = globalThis.WeatherUnits;
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const city = (s) => CITIES.find((c) => c.slug === s);
const near = (a, b, tol) => assert.ok(Math.abs(a - b) <= tol, a + " is not within " + tol + " of " + b);

test("the pair list: 190 to 300 pages, biggest city first, no duplicate, no pair that always agrees", () => {
  assert.ok(PAIRS.length >= 190 && PAIRS.length <= 300, "pairs: " + PAIRS.length);
  const slugs = PAIRS.map(([a, b]) => pairSlug(a, b));
  assert.equal(new Set(slugs).size, slugs.length);
  const rank = (c) => PAIR_CITIES.indexOf(c);
  for (const [a, b] of PAIRS) { assert.ok(rank(a) < rank(b), "order " + a.slug + " " + b.slug); assert.notEqual(clockSignature(a.tz), clockSignature(b.tz)); }
  for (const s of ["new-york-city", "los-angeles", "london", "paris", "tokyo", "sydney", "singapore", "mumbai", "toronto", "chicago", "berlin"]) assert.ok(PAIR_CITIES.some((c) => c.slug === s), s);
  const top20 = CITIES.slice().sort((x, y) => y.pop - x.pop).slice(0, 20);
  for (const c of top20) assert.ok(PAIR_CITIES.some((p) => p.tz === c.tz), "the zone of " + c.slug + " has a page");
});

test("New York and London: 5 hours in standard time, 4 while only the US is on summer time", () => {
  const ny = city("new-york-city"), lo = city("london");
  const seg = segments(lo, ny);   // London minus New York, in minutes
  const year = new Date().getUTCFullYear();
  if (year !== 2026) return;      // the dates below are those of 2026
  assert.deepEqual(seg.map((s) => s.d), [300, 240, 300, 240, 300]);
  assert.equal(seg[0].to, "March 8");      // the US moves first, on the second Sunday of March
  assert.equal(seg[1].to, "March 29");     // the UK, the last Sunday of March
  assert.equal(seg[2].to, "October 25");
  assert.equal(seg[3].to, "November 1");   // the US moves back a week after the UK
});

test("pair pages say the offsets, the dates and the FAQ", () => {
  const f = path.join(root, "public/time-difference/london-new-york-city.html");
  if (!fs.existsSync(f)) return;   // not built yet
  const t = fs.readFileSync(f, "utf8");
  for (const s of ["London is 5 hours ahead of New York City in standard time", "What is the time difference between London and New York City?", "When does the time difference between London and New York City change?", "What is the best time to call London from New York City?"]) assert.ok(t.includes(s), s);
});

test("a pair with no clock changes keeps one difference all year; half hours are shown", () => {
  const seg = segments(city("tokyo"), city("singapore"));
  assert.equal(seg.length, 1); assert.equal(seg[0].d, 60);
  assert.deepEqual(segments(city("mumbai"), city("singapore")).map((s) => s.d), [-150]);
  assert.equal(clockText(13.5, true), "1:30 PM"); assert.equal(clockText(13.5, false), "13:30"); assert.equal(clockText(0, true), "12:00 AM");
});

test("best window to meet", () => {
  const w = bestWindow(300);   // A is 5 hours ahead of B
  assert.deepEqual(w.a, [14, 17]); assert.deepEqual(w.b, [9, 12]); assert.equal(w.kind, "work");
  assert.equal(bestWindow(0).hours, 8);
  assert.equal(bestWindow(540).kind, "early");   // 9 hours apart: only the early and late hours overlap
  assert.equal(bestWindow(900), null);           // 15 hours apart: nothing
});

test("heat index agrees with the NWS chart", () => {
  near(W.heatIndexF(90, 70), 106, 1);
  near(W.heatIndexF(96, 65), 121, 1);
  near(W.heatIndexF(80, 40), 80, 1);
  near(W.heatIndexF(100, 40), 109, 1);
  near(W.heatIndexF(70, 50), 69, 1.5);   // below 80 F: the simple formula
});

test("wind chill agrees with the NWS chart and stops outside the formula", () => {
  near(W.windChillF(0, 15), -19, 0.6);
  near(W.windChillF(30, 10), 21, 0.6);
  near(W.windChillF(-20, 30), -53, 0.6);
  assert.equal(W.windChillF(55, 10), null);
  assert.equal(W.windChillF(20, 3), null);
});

test("dew point by Magnus with the Alduchov-Eskridge constants", () => {
  near(W.dewPointC(25, 60), 16.7, 0.1);
  near(W.dewPointC(30, 100), 30, 0.001);
  near(W.dewPointC(20, 50), 9.3, 0.1);
  near(W.dewPointC(0, 80), -3.0, 0.2);
  assert.equal(W.dewPointC(20, 0), null);
});

test("Beaufort boundaries (WMO, m/s)", () => {
  const at = (v) => W.beaufort(v);
  assert.equal(at(0), 0); assert.equal(at(0.2), 0); assert.equal(at(0.3), 1);
  assert.equal(at(1.5), 1); assert.equal(at(1.6), 2);
  assert.equal(at(3.3), 2); assert.equal(at(3.4), 3);
  assert.equal(at(10.7), 5); assert.equal(at(10.8), 6);
  assert.equal(at(24.4), 9); assert.equal(at(24.5), 10);
  assert.equal(at(32.6), 11); assert.equal(at(32.7), 12); assert.equal(at(80), 12);
  assert.equal(W.beaufortText(0), "Calm"); assert.equal(W.beaufortText(12), "Hurricane force");
  assert.equal(at(W.convert("wind", "kn", "ms", 64)), 12);   // 64 knots is force 12
  assert.equal(at(W.convert("wind", "kn", "ms", 63)), 11);
});

test("unit conversions", () => {
  near(W.convert("temperature", "c", "f", 100), 212, 1e-9); near(W.convert("temperature", "f", "c", -40), -40, 1e-9); near(W.convert("temperature", "c", "k", 0), 273.15, 1e-9);
  near(W.convert("wind", "kmh", "ms", 36), 10, 1e-9); near(W.convert("wind", "kn", "kmh", 1), 1.852, 1e-9); near(W.convert("wind", "mph", "kmh", 60), 96.56064, 1e-6);
  near(W.convert("pressure", "hpa", "inhg", 1013.25), 29.9213, 1e-3); near(W.convert("pressure", "hpa", "mmhg", 1013.25), 760, 0.01); near(W.convert("pressure", "kpa", "mb", 101.325), 1013.25, 1e-9);
  near(W.convert("precip", "in", "mm", 1), 25.4, 1e-9); near(W.convert("distance", "nmi", "km", 1), 1.852, 1e-9); near(W.convert("distance", "mi", "km", 1), 1.609344, 1e-9);
  assert.ok(Number.isNaN(W.convert("wind", "kmh", "mph", NaN)));
});
