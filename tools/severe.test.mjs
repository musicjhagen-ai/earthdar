// Tests for the severe-weather data job and its fixtures:  node tools/severe.test.mjs   (no network, no secret, writes nothing)
// Part 1 the parsers of pipeline/severe/build-severe.mjs against real saved samples (tools/severe-fixtures/raw/): outlook GeoJSON, KMZ, watch and MD pages.
// Part 2 geometry (rounding, simplifying, holes, small rings). Part 3 the whole build, offline, from the saved samples (--fixture mode).
// Part 4 the committed fixtures (tools/severe-fixtures/outbreak-2023-03-31/) against the schema of severe/spc.json and the shape of api.weather.gov/alerts/active.
// Part 5 the NWS text and alert builders of tools/severe-fixtures/build-fixture.mjs. Prints "ok - ..." lines and exits 1 on the first group of failures.
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  unzip, kmzToKml, simplify, cleanRing, cleanGeometry, parseOutlook, parseOutlookKml, parseLatLon, parseWatch, parseWatchKml, parseMd, threatsOf, activeMdNumbers, activeWatchNumbers,
  resolveDay, resolveEnd, headerDate, normTime, preBlocks, makeSource, build,
} from "../pipeline/severe/build-severe.mjs";
import { SAMPLE, parseNwsText, buildAlert, countyLine, bulletAreas, alertParameters } from "./severe-fixtures/build-fixture.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const RAW = path.join(here, "severe-fixtures", "raw");
const FIX = path.join(here, "severe-fixtures", "outbreak-2023-03-31");
const raw = (f) => fs.readFileSync(path.join(RAW, f));
const rawText = (f) => raw(f).toString("utf8");
const rawJson = (f) => JSON.parse(rawText(f));
let failed = 0;
async function check(name, fn) {
  try { await fn(); console.log("ok - " + name); } catch (e) { failed++; console.log("FAIL - " + name + "\n  " + String(e && e.message || e).split("\n").join("\n  ")); }
}

const ISO = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;
const ISO_OFF = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(Z|[+-]\d{2}:\d{2})$/;
const decimals = (x) => (String(x).split(".")[1] || "").length;

/* ------------------------------------------------------------------ schema checks shared by the live-build test and the fixture test */
function checkRing(r, what) {
  assert.ok(Array.isArray(r) && r.length >= 4, `${what}: a ring needs 4 points, has ${r && r.length}`);
  assert.deepEqual(r[0], r[r.length - 1], `${what}: ring is not closed`);
  for (const c of r) {
    assert.ok(Array.isArray(c) && c.length === 2 && typeof c[0] === "number" && typeof c[1] === "number", `${what}: bad point ${JSON.stringify(c)}`);
    assert.ok(c[0] >= -180 && c[0] <= 180 && c[1] >= -90 && c[1] <= 90, `${what}: point out of range ${JSON.stringify(c)}`);
  }
}
function checkGeometry(g, what) {
  assert.ok(g && (g.type === "Polygon" || g.type === "MultiPolygon"), `${what}: geometry ${g && g.type}`);
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  assert.ok(polys.length >= 1, `${what}: no polygon`);
  for (const poly of polys) { assert.ok(poly.length >= 1, `${what}: polygon without ring`); poly.forEach((r, i) => checkRing(r, `${what} ring ${i}`)); }
}
function checkProduct(p, what, { prob = false } = {}) {
  for (const k of ["issue", "valid", "expire"]) assert.match(p[k], ISO, `${what}.${k}`);
  assert.equal(typeof p.by, "string", `${what}.by`);
  assert.ok(Array.isArray(p.areas) && Array.isArray(p.sig), `${what}: areas and sig are arrays`);
  let last = -1;
  for (const a of p.areas) {
    assert.ok(Number.isFinite(a.dn) && a.dn > 0, `${what}: dn ${a.dn}`); assert.ok(a.dn >= last, `${what}: areas not ordered by dn`); last = a.dn;
    assert.equal(typeof a.label, "string"); assert.equal(typeof a.name, "string"); assert.equal(typeof a.stroke, "string"); assert.equal(typeof a.fill, "string");
    if (prob) assert.match(a.label, /^0\.\d{2}$/, `${what}: probability label ${a.label}`);
    checkGeometry(a.g, `${what} ${a.label}`);
  }
  for (const s of p.sig) { assert.match(s.label, /^(SIGN|CIG\d)$/, `${what}: sig label ${s.label}`); assert.equal(typeof s.name, "string"); checkGeometry(s.g, `${what} sig ${s.label}`); }
}
function checkSpc(f, { minDays = 1 } = {}) {
  assert.equal(f.v, 1); assert.ok(Number.isInteger(f.t) && f.t > 1.6e9, "t is unix seconds");
  assert.deepEqual(Object.keys(f).sort(), ["days", "mds", "t", "v", "watches"]);
  const days = Object.keys(f.days); assert.ok(days.length >= minDays, "days");
  for (const [d, prods] of Object.entries(f.days)) {
    assert.ok(["1", "2", "3"].includes(d), "day key " + d);
    for (const [k, p] of Object.entries(prods)) {
      assert.ok(d === "3" ? ["cat", "prob"].includes(k) : ["cat", "torn", "hail", "wind"].includes(k), `product ${d}.${k}`);
      checkProduct(p, `day ${d} ${k}`, { prob: k !== "cat" });
    }
  }
  const seen = new Set();
  for (const w of f.watches) {
    assert.ok(Number.isInteger(w.n) && w.n > 0 && !seen.has(w.n), "watch number"); seen.add(w.n);
    assert.ok(w.type === "TOR" || w.type === "SVR", "watch type " + w.type); assert.equal(typeof w.pds, "boolean");
    assert.match(w.from, ISO); assert.match(w.to, ISO); assert.ok(w.from < w.to, "watch from < to");
    assert.equal(typeof w.states, "string"); assert.equal(typeof w.threats, "string"); checkRing(w.ring, "watch " + w.n); assert.match(w.url, /^https:\/\/www\.spc\.noaa\.gov\/products\/watch\/(\d{4}\/)?ww\d{4}\.html$/);
  }
  const seenMd = new Set();
  for (const m of f.mds) {
    assert.ok(Number.isInteger(m.n) && m.n > 0 && !seenMd.has(m.n), "md number"); seenMd.add(m.n);
    assert.match(m.from, ISO); assert.match(m.to, ISO); assert.ok(m.from < m.to, "md from < to");
    assert.equal(typeof m.areas, "string"); assert.equal(typeof m.concerning, "string"); assert.ok(m.watch === null || (Number.isInteger(m.watch) && m.watch >= 0 && m.watch <= 100), "md watch percent");
    assert.ok(typeof m.summary === "string" && m.summary.length <= 400 && !/\n/.test(m.summary), "md summary one line, 400 characters"); checkRing(m.ring, "md " + m.n); assert.match(m.url, /^https:\/\/www\.spc\.noaa\.gov\/products\/md\/(\d{4}\/)?md\d{4}\.html$/);
  }
}

/* ================================================================== 1. parsers on real samples */
await check("kmz: ActiveWW.kmz is a zip, kmzToKml gives the KML, one active watch (707)", () => {
  const files = unzip(raw("ActiveWW.kmz")); assert.deepEqual(Object.keys(files), ["ActiveWW.kml"]);
  const kml = kmzToKml(raw("ActiveWW.kmz")); assert.match(kml, /<NetworkLink>/); assert.match(kml, /Tornado Watch 707 Active Till 20261204\/0400UTC/);
  assert.deepEqual(activeWatchNumbers(kml), [707]);
});
await check("kmz: a plain KML passes through kmzToKml unchanged", () => { assert.equal(kmzToKml(Buffer.from("<kml>x</kml>")), "<kml>x</kml>"); });
await check("md list: ActiveMD.kmz without MDs gives none ('No Active MDs')", () => {
  const kml = kmzToKml(raw("ActiveMD.kmz")); assert.match(kml, /No Active MDs/); assert.deepEqual(activeMdNumbers(kml), []);
});
await check("md list: numbers are found in links, names and titles (synthetic KML snippets: the real MD list with MDs was not seen)", () => {
  const kml = `<Placemark><name>MD 2484</name><description><![CDATA[<a href="https://www.spc.noaa.gov/products/md/md2484.html">x</a>]]></description></Placemark>
    <NetworkLink><name>Mesoscale Discussion 2485</name><Link><href>https://www.spc.noaa.gov/products/md/MD2486.kmz</href></Link></NetworkLink><name>No Active MDs yet</name>`;
  assert.deepEqual(activeMdNumbers(kml), [2484, 2485, 2486]);
  assert.deepEqual(activeMdNumbers("<name>SPC Active MDs as of Fri Dec  4 01:45:02 UTC 2026</name>"), []);
});
await check("watch 707 (live page): type TOR, not PDS, states, times, threats, polygon", () => {
  const w = parseWatch(rawText("ww0707.html"), { now: Date.UTC(2026, 11, 4) });
  assert.equal(w.n, 707); assert.equal(w.type, "TOR"); assert.equal(w.pds, false); assert.equal(w.states, "AR LA TX");
  assert.equal(w.from, "2026-12-03T20:30:00Z"); assert.equal(w.to, "2026-12-04T04:00:00Z");
  assert.equal(w.threats, "A few tornadoes and a couple intense tornadoes possible; Scattered damaging wind gusts to 70 mph possible; Isolated large hail events to 1 inch in diameter possible");
  assert.deepEqual(w.ring, [[-95.56, 30.29], [-94, 33.07], [-91.41, 33.07], [-93.04, 30.29], [-95.56, 30.29]]);
  assert.equal(w.url, "https://www.spc.noaa.gov/products/watch/ww0707.html");
});
await check("watch 707: the polygon of the page equals the per-watch KMZ (WW0707_SAW.kmz), and the KMZ fallback parser agrees", () => {
  const kml = kmzToKml(raw("WW0707_SAW.kmz"));
  const fromKml = kml.match(/<coordinates>([\s\S]*?)<\/coordinates>/)[1].trim().split(/\s+/).map((l) => l.split(",").slice(0, 2).map(Number));
  const w = parseWatch(rawText("ww0707.html"), { now: Date.UTC(2026, 11, 4) });
  assert.deepEqual(w.ring, fromKml);
  const k = parseWatchKml(kml, { now: Date.UTC(2026, 11, 4) });
  assert.equal(k.n, 707); assert.equal(k.type, "TOR"); assert.equal(k.states, "AR LA TX"); assert.equal(k.from, w.from); assert.equal(k.to, w.to); assert.deepEqual(k.ring, w.ring); assert.equal(k.threats, "");
});
await check("watch 97 of 31 March 2023 (a PDS watch, year in the page path): PDS true, date from the page header", () => {
  const w = parseWatch(rawText("ww0097.html"), { now: Date.UTC(2030, 0, 1) });   // `now` must not matter: the page has its date
  assert.equal(w.n, 97); assert.equal(w.pds, true); assert.equal(w.type, "TOR"); assert.equal(w.states, "AL MS TN");
  assert.equal(w.from, "2023-03-31T22:55:00Z"); assert.equal(w.to, "2023-04-01T06:00:00Z");
  assert.deepEqual(w.ring, [[-91.01, 33.79], [-88.54, 36.74], [-85.47, 36.74], [-88.05, 33.79], [-91.01, 33.79]]);   // the polygon IEM has for watch 97
  assert.match(w.threats, /^Several tornadoes and a few intense tornadoes likely; /);
});
await check("watch text: severe thunderstorm watch type, a wrapped threat line, longitude 100 and over", () => {
  const html = `<pre>\n   SEL3\n\n   Severe Thunderstorm Watch Number 123\n   NWS Storm Prediction Center Norman OK\n   230 PM CST Thu Dec 31 2026\n\n   * Primary threats include...\n     Scattered damaging wind gusts to 70 mph possible\n       and some more words on a second line\n     Scattered large hail events to 1.5 inches in diameter possible\n\n   SUMMARY...x\n</pre>\n<pre>\n   SAW3 \n   WW 123 SEVERE TSTM NM TX 311930Z - 010200Z\n   AXIS..60 STATUTE MILES\n\n   LAT...LON 33291039 34131013 32490231 31631026\n</pre>`;
  const w = parseWatch(html);
  assert.equal(w.type, "SVR"); assert.equal(w.states, "NM TX"); assert.equal(w.from, "2026-12-31T19:30:00Z"); assert.equal(w.to, "2027-01-01T02:00:00Z");
  assert.equal(w.threats, "Scattered damaging wind gusts to 70 mph possible and some more words on a second line; Scattered large hail events to 1.5 inches in diameter possible");
  assert.deepEqual(w.ring[0], [-110.39, 33.29]); assert.deepEqual(w.ring[2], [-102.31, 32.49]); assert.deepEqual(w.ring[0], w.ring[w.ring.length - 1]);
});
await check("md 2484 (real page): number, times, areas, concerning, summary, 11 corners closed", () => {
  const m = parseMd(rawText("md2484.html"), { now: Date.UTC(2026, 11, 4) });
  assert.equal(m.n, 2484); assert.equal(m.from, "2026-12-04T00:21:00Z"); assert.equal(m.to, "2026-12-04T01:45:00Z");
  assert.equal(m.areas, "Northeast Louisiana and southwest Mississippi"); assert.equal(m.concerning, "Tornado Watch 707"); assert.equal(m.watch, null);
  assert.ok(m.summary.startsWith("The tornado threat is expected to focus across parts of northeast Louisiana") && m.summary.length <= 400 && !m.summary.includes("\n"), m.summary);
  assert.equal(m.ring.length, 12); assert.deepEqual(m.ring[0], [-90.58, 31.48]); assert.deepEqual(m.ring[0], m.ring[11]);
  assert.equal(m.url, "https://www.spc.noaa.gov/products/md/md2484.html");
});
await check("md text: 'Probability of Watch Issuance', a long SUMMARY cut at 400, many corners, year rollover (synthetic page in the layout of the real one)", () => {
  const corners = Array.from({ length: 30 }, (_, i) => String(3000 + i * 5) + String(9000 + i * 3)).join(" ").replace(/((?:\d{8} ){5})/g, "$1\n               ");
  const html = `<pre>\n\n   Mesoscale Discussion 0007\n   NWS Storm Prediction Center Norman OK\n   0620 PM CST Thu Dec 31 2026\n\n   Areas affected...Eastern Texas\n\n   Concerning...Severe potential...Watch unlikely\n\n   Valid 010020Z - 010215Z\n\n   Probability of Watch Issuance...20 percent\n\n   SUMMARY...${"Isolated storms are possible. ".repeat(30)}\n\n   DISCUSSION...x\n\n   LAT...LON   ${corners}\n\n   MOST PROBABLE PEAK WIND GUST...UP TO 60 MPH\n</pre>`;
  const m = parseMd(html);
  assert.equal(m.n, 7); assert.equal(m.from, "2027-01-01T00:20:00Z"); assert.equal(m.to, "2027-01-01T02:15:00Z"); assert.equal(m.watch, 20);
  assert.equal(m.concerning, "Severe potential...Watch unlikely"); assert.equal(m.areas, "Eastern Texas");
  assert.equal(m.summary.length, 400); assert.equal(m.ring.length, 31); assert.deepEqual(m.ring[0], m.ring[30]); assert.deepEqual(m.ring[1], [-90.03, 30.05]);
});
await check("times: month and year turn, 31st in a 30-day month, end after start", () => {
  assert.equal(new Date(resolveDay("010100", Date.UTC(2023, 2, 31, 12))).toISOString(), "2023-04-01T01:00:00.000Z");
  assert.equal(new Date(resolveDay("312359", Date.UTC(2023, 3, 1, 12))).toISOString(), "2023-03-31T23:59:00.000Z");
  assert.equal(new Date(resolveDay("010100", Date.UTC(2026, 11, 31, 12))).toISOString(), "2027-01-01T01:00:00.000Z");
  assert.equal(new Date(resolveDay("312359", Date.UTC(2027, 0, 1, 12))).toISOString(), "2026-12-31T23:59:00.000Z");
  assert.equal(new Date(resolveEnd("020100", Date.UTC(2023, 0, 31, 23))).toISOString(), "2023-02-02T01:00:00.000Z");
  assert.equal(headerDate("   230 PM CST Thu Dec 3 2026"), Date.UTC(2026, 11, 3, 12)); assert.equal(headerDate("0621 PM CST Thu Dec 03 2026"), Date.UTC(2026, 11, 3, 12)); assert.equal(headerDate("no date"), null);
  assert.equal(normTime("2026-12-04T00:51:00+00:00"), "2026-12-04T00:51:00Z"); assert.equal(normTime("", "202612040051"), "2026-12-04T00:51:00Z"); assert.equal(normTime("", ""), "");
});
await check("lat/lon text: hundredths of a degree, west longitude, 100+ rule, stops at the first line without corners", () => {
  assert.deepEqual(parseLatLon("LAT...LON 30299556 33079400\n  33079141\n\nTHIS IS 12345678"), [[-95.56, 30.29], [-94, 33.07], [-91.41, 33.07], [-95.56, 30.29]]);
  assert.deepEqual(parseLatLon("LAT...LON 33291039 34131013 32490231"), [[-110.39, 33.29], [-110.13, 34.13], [-102.31, 32.49], [-110.39, 33.29]]);
  assert.deepEqual(parseLatLon("LAT...LON 30299556 30299556"), []);   // fewer than 3 corners
  assert.equal(threatsOf("no threats here"), "");
});
await check("html text: tags and entities are removed from the <pre> blocks", () => {
  assert.deepEqual(preBlocks('x<pre>a <a href="b">B</a> &amp; c &lt;1&gt;</pre><PRE class="y">d</PRE>'), ["a B & c <1>", "d"]);
});

/* ------------------------------------------------------------------ outlooks */
await check("outlook cat (live sample): bands ordered by dn, SPC colors, rounded coordinates, closed rings, issue/valid/expire", () => {
  const p = parseOutlook(rawJson("day1otlk_cat.nolyr.geojson"), null);
  assert.deepEqual(p.areas.map((a) => [a.dn, a.label, a.name]), [[2, "TSTM", "General Thunderstorms Risk"], [3, "MRGL", "Marginal Risk"], [4, "SLGT", "Slight Risk"]]);
  assert.equal(p.areas[1].stroke, "#005500"); assert.equal(p.areas[1].fill, "#66A366");
  assert.equal(p.issue, "2026-12-04T00:51:00Z"); assert.equal(p.valid, "2026-12-04T01:00:00Z"); assert.equal(p.expire, "2026-12-04T12:00:00Z"); assert.equal(p.by, "Broyles"); assert.deepEqual(p.sig, []);
  checkProduct(p, "day1 cat");
  assert.equal(p.areas[0].g.type, "MultiPolygon");
  for (const a of p.areas) for (const poly of a.g.type === "Polygon" ? [a.g.coordinates] : a.g.coordinates) for (const r of poly) for (const c of r) assert.ok(decimals(c[0]) <= 2 && decimals(c[1]) <= 2, "2 decimals: " + c);
});
await check("outlook probabilities: dn is the percent, label '0.02', name of LABEL2; hatched areas from the cig file", () => {
  const t = parseOutlook(rawJson("day1otlk_torn.nolyr.geojson"), rawJson("day1otlk_cigtorn.nolyr.geojson"));
  assert.deepEqual(t.areas.map((a) => [a.dn, a.label, a.name]), [[2, "0.02", "2% Tornado Risk"], [5, "0.05", "5% Tornado Risk"]]);
  assert.equal(t.areas[0].g.type, "Polygon"); assert.equal(t.areas[0].g.coordinates.length, 2, "the hole of the 2% band is kept"); assert.deepEqual(t.sig, []);
  const p = parseOutlook(rawJson("day3otlk_prob.nolyr.geojson"), rawJson("day3otlk_cigprob.nolyr.geojson"));
  assert.deepEqual(p.areas.map((a) => a.dn), [5, 15, 30]); assert.equal(p.sig.length, 1); assert.equal(p.sig[0].label, "CIG1"); assert.match(p.sig[0].name, /Conditional Intensity Group 1/);
  checkProduct(p, "day3 prob", { prob: true });
});
await check("outlook: an empty product (GeometryCollection, LABEL '' or 'Less Than 5% All Areas') has zero areas but keeps its times", () => {
  for (const f of ["day1otlk_cigtorn.nolyr.geojson", "day2otlk_hail.nolyr.geojson"]) {
    const p = parseOutlook(rawJson(f), null); assert.deepEqual(p.areas, []); assert.deepEqual(p.sig, []); assert.match(p.issue, ISO); assert.match(p.expire, ISO);
  }
  assert.equal(parseOutlook(rawJson("day2otlk_hail.nolyr.geojson")).by, "SPC");
  assert.equal(parseOutlook({ nope: 1 }), null);
});
await check("outlook archive KMZ (31 March 2023, 1630Z): HIGH risk, tornado/hail/wind bands, hatched areas, DN = percent", () => {
  const folders = parseOutlookKml(kmzToKml(raw("day1otlk_20230331_1630.kmz")));
  assert.deepEqual(Object.keys(folders).sort(), ["cat", "hail", "sighail", "sigtorn", "sigwind", "torn", "wind"]);
  const cat = parseOutlook(folders.cat, null);
  assert.deepEqual(cat.areas.map((a) => a.label), ["TSTM", "MRGL", "SLGT", "ENH", "MDT", "HIGH"]); assert.deepEqual(cat.areas.map((a) => a.dn), [2, 3, 4, 5, 6, 8]);
  assert.equal(cat.issue, "2023-03-31T16:30:00Z"); assert.equal(cat.expire, "2023-04-01T12:00:00Z"); checkProduct(cat, "archive cat");
  const torn = parseOutlook(folders.torn, folders.sigtorn); assert.deepEqual(torn.areas.map((a) => a.dn), [2, 5, 10, 15, 30]); assert.equal(torn.sig.length, 1); assert.equal(torn.sig[0].label, "SIGN"); checkProduct(torn, "archive torn", { prob: true });
  const day3 = parseOutlook(parseOutlookKml(kmzToKml(raw("day3otlk_20230331_0730.kmz"))).prob, null); assert.deepEqual(day3.areas, []);
});

/* ================================================================== 2. geometry */
await check("geometry: round to 2 decimals, drop repeats, closed ring, never under 4 points", () => {
  const r = cleanRing([[-95.123456, 30.2], [-95.121, 30.2], [-94, 33.071], [-91.41, 33.07], [-93.04, 30.29], [-95.123456, 30.2]]);
  assert.deepEqual(r[0], [-95.12, 30.2]); assert.deepEqual(r[r.length - 1], r[0]); assert.ok(r.length >= 4);
  assert.equal(cleanRing([[1, 1], [2, 2], [1, 1]]), null); assert.equal(cleanRing([[1, 1], [1.001, 1.001], [1.002, 1], [1, 1]]), null, "no area left"); assert.equal(cleanRing([[0, 0], [1, 1], [2, 2], [0, 0]]), null, "collinear");
  assert.equal(cleanRing([]), null);
});
await check("geometry: Douglas-Peucker 0.01 removes a point 0.005 off the line and keeps one 0.05 off", () => {
  assert.equal(simplify([[0, 0], [1, 0.005], [2, 0]], 0.01).length, 2); assert.equal(simplify([[0, 0], [1, 0.05], [2, 0]], 0.01).length, 3); assert.equal(simplify([[0, 0], [1, 1]], 0.01).length, 2);
  const square = [[0, 0], [0, 1], [0.5, 1.004], [1, 1], [1, 0], [0, 0]];
  assert.equal(cleanRing(square).length, 5, "the 0.004 bump goes, the 4 corners stay");
});
await check("geometry: holes kept, a hole that is too small is dropped, a polygon whose outer ring is too small is dropped, a one-polygon MultiPolygon becomes a Polygon", () => {
  const outer = [[0, 0], [0, 4], [4, 4], [4, 0], [0, 0]], hole = [[1, 1], [3, 1], [3, 3], [1, 3], [1, 1]], speck = [[2, 2], [2.001, 2], [2.001, 2.001], [2, 2]];
  assert.equal(cleanGeometry({ type: "Polygon", coordinates: [outer, hole, speck] }).coordinates.length, 2);
  const m = cleanGeometry({ type: "MultiPolygon", coordinates: [[outer], [speck]] }); assert.equal(m.type, "Polygon");
  assert.equal(cleanGeometry({ type: "MultiPolygon", coordinates: [[outer], [[[10, 10], [10, 14], [14, 14], [14, 10], [10, 10]]]] }).type, "MultiPolygon");
  assert.equal(cleanGeometry({ type: "Polygon", coordinates: [speck] }), null); assert.equal(cleanGeometry({ type: "GeometryCollection", geometries: [] }), null); assert.equal(cleanGeometry(null), null);
});

/* ================================================================== 3. the whole build, offline from the saved samples */
await check("build --fixture mode: reads the saved samples, files that are not in the folder are reported and left out, the result matches the schema and stays small", async () => {
  const { file, failures, fatal } = await build(makeSource({ fixture: RAW }), { now: Date.UTC(2026, 11, 4, 2, 0) });
  assert.equal(fatal, false); assert.ok(failures.length > 5, "missing files are reported, not thrown: " + failures.length);
  checkSpc(file); assert.equal(file.t, Math.floor(Date.UTC(2026, 11, 4, 2, 0) / 1000));
  assert.deepEqual(Object.keys(file.days).sort(), ["1", "2", "3"]); assert.deepEqual(Object.keys(file.days["1"]), ["cat", "torn"]); assert.deepEqual(Object.keys(file.days["2"]), ["hail"]); assert.deepEqual(Object.keys(file.days["3"]), ["prob"]);
  assert.deepEqual(file.days["2"].hail.areas, [], "an empty product has zero areas and keeps its times"); assert.match(file.days["2"].hail.issue, ISO);
  assert.equal(file.watches.length, 1); assert.equal(file.watches[0].n, 707); assert.deepEqual(file.mds, []);
  assert.ok(file.days["1"].torn.areas.length === 2 && file.days["3"].prob.sig.length === 1);
  assert.ok(JSON.stringify(file).length < 40000);
});
await check("build: when every source fails the result is fatal (no file would be written)", async () => {
  const { fatal, file } = await build(makeSource({ fixture: path.join(RAW, "nothing-here") }), {});
  assert.equal(fatal, true); assert.deepEqual(file.days, {});
});

/* ================================================================== 4. committed fixtures */
await check("fixture spc.json: schema v1, HIGH risk, hatched areas, watches, MDs, size", () => {
  const f = JSON.parse(fs.readFileSync(path.join(FIX, "spc.json"), "utf8")); checkSpc(f, { minDays: 3 });
  assert.equal(f.t, SAMPLE / 1000); const AT = new Date(SAMPLE).toISOString().replace(".000Z", "Z");
  assert.ok(f.days["1"].cat.areas.some((a) => a.dn === 8 && a.label === "HIGH"), "High risk");
  for (const k of ["torn", "hail", "wind"]) assert.ok(f.days["1"][k].areas.length >= 3, "day 1 " + k); assert.ok(f.days["1"].torn.sig.length >= 1 && f.days["1"].wind.sig.length >= 1, "hatched areas");
  assert.ok(f.watches.length >= 3 && f.watches.some((w) => w.pds) && f.watches.every((w) => w.from <= AT && w.to > AT), "watches in effect at t");
  assert.ok(f.mds.length >= 2 && f.mds.length <= 4, "2 to 4 MDs, has " + f.mds.length); assert.ok(f.mds.every((m) => m.from <= AT && m.to > AT), "MDs in effect at t");
  const bytes = fs.statSync(path.join(FIX, "spc.json")).size; assert.ok(bytes < 400 * 1024, "spc.json " + bytes);
});
await check("fixture nws-alerts.json: a FeatureCollection in the shape of api.weather.gov/alerts/active, 60+ real warning polygons, valid geometry and fields", () => {
  const a = JSON.parse(fs.readFileSync(path.join(FIX, "nws-alerts.json"), "utf8"));
  assert.equal(a.type, "FeatureCollection"); assert.ok(a.features.length >= 60 && a.features.length <= 250, "count " + a.features.length);
  const EVENTS = new Set(["Tornado Warning", "Severe Thunderstorm Warning", "Flash Flood Warning", "Extreme Wind Warning", "Special Marine Warning"]);
  const ids = new Set(), kinds = new Set(); let prev = "";
  for (const f of a.features) {
    const p = f.properties; assert.equal(f.type, "Feature"); assert.ok(typeof f.id === "string" && f.id === p.id && !ids.has(f.id), "unique id " + f.id); ids.add(f.id);
    checkGeometry(f.geometry, p.id); assert.ok(EVENTS.has(p.event), p.event); kinds.add(p.event);
    for (const k of ["sent", "effective", "onset", "expires", "ends"]) assert.match(p[k], ISO_OFF, `${p.id}.${k}`);
    assert.ok(Date.parse(p.expires) > Date.parse(p.sent), "expires after sent"); assert.ok(Date.parse(p.onset) >= Date.UTC(2023, 2, 31, 22, 0) && Date.parse(p.onset) <= Date.UTC(2023, 3, 1, 5, 0), "inside the window");
    assert.equal(p.status, "Actual"); assert.ok(["Alert", "Update"].includes(p.messageType)); assert.equal(p.category, "Met"); assert.ok(["Extreme", "Severe"].includes(p.severity)); assert.ok(["Observed", "Likely"].includes(p.certainty)); assert.equal(p.urgency, "Immediate");
    assert.equal(p.sender, "w-nws.webmaster@noaa.gov"); assert.match(p.senderName, /^NWS .+/); assert.match(p.headline, new RegExp("^" + p.event + " issued [A-Z][a-z]+ \\d{1,2} at \\d{1,2}:\\d{2}[AP]M [A-Z]{3,4} until \\d{1,2}:\\d{2}[AP]M [A-Z]{3,4} by NWS ")); assert.ok(p.description.length > 20, "description"); assert.equal(typeof p.instruction, "string");
    assert.ok(["Shelter", "Avoid"].includes(p.response)); assert.equal(typeof p.areaDesc, "string"); assert.ok(p.areaDesc.length > 0, "areaDesc");
    for (const k of ["AWIPSidentifier", "WMOidentifier", "VTEC"]) assert.ok(Array.isArray(p.parameters[k]) && p.parameters[k].length === 1 && typeof p.parameters[k][0] === "string", k);
    assert.match(p.parameters.VTEC[0], /^\/O\.[A-Z]{3}\.K[A-Z]{3}\.(TO|SV|FF|EW|MA)\.W\.\d{4}\.\d{6}T\d{4}Z-\d{6}T\d{4}Z\/$/); assert.match(p.parameters.WMOidentifier[0], /^[A-Z]{4}\d{2} K[A-Z]{3} \d{6}$/);
    assert.ok(p.eventCode && ["TOR", "SVR", "FFW", "EWW", "SMW"].includes(p.eventCode.SAME[0]));
    if (p.parameters.tornadoDetection) assert.ok(["OBSERVED", "RADAR INDICATED", "POSSIBLE"].includes(p.parameters.tornadoDetection[0]));
    if (p.parameters.tornadoDamageThreat) assert.ok(["CONSIDERABLE", "CATASTROPHIC"].includes(p.parameters.tornadoDamageThreat[0]));
    if (p.parameters.thunderstormDamageThreat) assert.ok(["CONSIDERABLE", "DESTRUCTIVE"].includes(p.parameters.thunderstormDamageThreat[0]));
    if (p.parameters.maxWindGust) assert.match(p.parameters.maxWindGust[0], /^\d+ (MPH|KTS)$/); if (p.parameters.maxHailSize) assert.match(p.parameters.maxHailSize[0], /^\d+\.\d{2}$/);
    for (const k of ["windThreat", "hailThreat"]) if (p.parameters[k]) assert.ok(["RADAR INDICATED", "OBSERVED"].includes(p.parameters[k][0]), k);
    assert.ok(p.onset >= "" && Date.parse(p.onset) >= Date.parse(prev || p.onset), "sorted by start time"); prev = p.onset;
  }
  assert.ok(kinds.has("Tornado Warning") && kinds.has("Severe Thunderstorm Warning"), "tornado and severe thunderstorm warnings");
  assert.ok(a.features.some((f) => f.properties.parameters.tornadoDamageThreat), "a PDS or emergency tornado warning");
  const total = fs.statSync(path.join(FIX, "spc.json")).size + fs.statSync(path.join(FIX, "nws-alerts.json")).size; assert.ok(total < 2 * 1024 * 1024, "fixtures " + total);
});

/* ================================================================== 5. NWS text and alert builders */
await check("nws text (new tornado warning, real): office, time zone, areas, narrative, instruction, VTEC", () => {
  const q = parseNwsText(rawText("nwstext-tor-new.txt"));
  assert.equal(q.office, "Memphis TN"); assert.equal(q.tz, "CDT"); assert.equal(q.action, "NEW"); assert.equal(q.vtec, "/O.NEW.KMEG.TO.W.0041.230401T0009Z-230401T0100Z/");
  assert.deepEqual(q.areas, ["Lee, AR", "St. Francis, AR", "Phillips, AR", "Crittenden, AR", "DeSoto, MS", "Tunica, MS", "Tate, MS"]);
  assert.ok(q.description.startsWith("At 708 PM CDT, a confirmed large and extremely dangerous tornado was located near St Francis National Park, moving east at 55 mph."), q.description.slice(0, 120));
  assert.match(q.description, /HAZARD\.\.\.Damaging tornado\./); assert.ok(!/PRECAUTIONARY|^\*/m.test(q.description) && !q.description.includes("LAT...LON"), "no leftovers in the description");
  assert.ok(q.instruction.startsWith("To repeat") || q.instruction.length > 20, q.instruction.slice(0, 60)); assert.ok(!/PRECAUTIONARY/.test(q.instruction));
});
await check("nws text (statement, real): county line names, narrative after the 'remains in effect' paragraph", () => {
  const q = parseNwsText(rawText("nwstext-svs-con.txt"));
  assert.equal(q.action, "CON"); assert.deepEqual(q.areas, ["Lee, AR", "St. Francis, AR", "Crittenden, AR", "DeSoto, MS", "Tunica, MS", "Tate, MS"]);
  assert.ok(q.description.startsWith("At 728 PM CDT, a confirmed large and extremely dangerous tornado"), q.description.slice(0, 80)); assert.match(q.description, /PARTICULARLY DANGEROUS SITUATION/);
  assert.equal(q.tags["TORNADO DAMAGE THREAT"], "CONSIDERABLE");
});
await check("nws text helpers: hyphenated county, no state code, marine area bullets, a county in a named part of a state", () => {
  assert.deepEqual(countyLine("Miami-Dade FL-Lee AR-"), ["Miami-Dade, FL", "Lee, AR"]); assert.equal(countyLine("Morgan-"), null);
  assert.deepEqual(bulletAreas("* Tornado Warning for...\n  Lewis County in Middle Tennessee...\n  Western Pulaski County in central Arkansas...\n\n* Until 800 PM CDT."), ["Lewis, TN", "Pulaski, AR"]);
  const marine = parseNwsText("WHUS53 KLOT 010047\nSMWLOT\nLMZ740>745-010245-\n/O.NEW.KLOT.MA.W.0006.230401T0047Z-230401T0245Z/\n\nBULLETIN\nSpecial Marine Warning\nNational Weather Service Chicago/Romeoville\n747 PM CDT Fri Mar 31 2023\n\n* Special Marine Warning for...\n\n  Nearshore Waters from Winthrop Harbor to Calumet Harbor...\n  Open Waters from Winthrop Harbor to Michigan City out to Mid\nLake...\n\n* Until 945 PM CDT.\n\n* At 747 PM CDT, storms were located.\n\n  HAZARD...Waterspouts.\n\nPRECAUTIONARY/PREPAREDNESS ACTIONS...\n\nMove to safe harbor.\n\n&&\n");
  assert.deepEqual(marine.areas, ["Nearshore Waters from Winthrop Harbor to Calumet Harbor", "Open Waters from Winthrop Harbor to Michigan City out to Mid Lake"]);
  assert.equal(marine.description, "At 747 PM CDT, storms were located.\n\nHAZARD...Waterspouts."); assert.equal(marine.instruction, "Move to safe harbor.");
});
await check("alert from a real IEM record (Memphis, PDS tornado warning, statement) with the real text: fields, headline, parameters", () => {
  const rec = rawJson("sbw-meg-to-41.json"), a = buildAlert(rec, rawText("nwstext-svs-con.txt"));
  const p = a.properties;
  assert.equal(a.id, "urn:oid:iem.202304010029-KMEG-WWUS54-SVSMEG.41"); assert.equal(p.id, a.id); assert.equal(p.event, "Tornado Warning"); assert.equal(p.messageType, "Update"); assert.equal(p.severity, "Extreme"); assert.equal(p.certainty, "Observed");
  assert.equal(p.headline, "Tornado Warning issued March 31 at 7:09PM CDT until 8:00PM CDT by NWS Memphis TN"); assert.equal(p.senderName, "NWS Memphis TN");
  assert.equal(p.sent, "2023-03-31T19:29:00-05:00"); assert.equal(p.expires, "2023-03-31T20:00:00-05:00"); assert.equal(p.areaDesc, "Lee, AR; St. Francis, AR; Crittenden, AR; DeSoto, MS; Tunica, MS; Tate, MS");
  assert.deepEqual(p.parameters, { AWIPSidentifier: ["SVSMEG"], WMOidentifier: ["WWUS54 KMEG 010029"], tornadoDetection: ["OBSERVED"], tornadoDamageThreat: ["CONSIDERABLE"], maxHailSize: ["1.75"], VTEC: ["/O.CON.KMEG.TO.W.0041.000000T0000Z-230401T0100Z/"] });
  assert.deepEqual(p.eventCode, { SAME: ["TOR"] }); assert.equal(p.response, "Shelter");
});
await check("alert without the product text: description only from the real tags, VTEC and office from the record", () => {
  const rec = rawJson("sbw-meg-to-41.json"), a = buildAlert(rec, null);
  assert.equal(a.properties.description, "TORNADO...OBSERVED\nTORNADO DAMAGE THREAT...CONSIDERABLE\nMAX HAIL SIZE...1.75 IN"); assert.equal(a.properties.instruction, ""); assert.equal(a.properties.areaDesc, "");
  assert.equal(a.properties.senderName, "NWS MEG"); assert.match(a.properties.headline, /^Tornado Warning issued April 1 at 12:09AM UTC until 1:00AM UTC by NWS MEG$/);
  assert.equal(a.properties.parameters.VTEC[0], "/O.CON.KMEG.TO.W.0041.000000T0000Z-230401T0100Z/");
  const emergency = alertParameters({ ...rec.properties, is_emergency: true, is_pds: true }, "TO.W", null); assert.deepEqual(emergency.tornadoDamageThreat, ["CATASTROPHIC"]);
  assert.deepEqual(alertParameters({ windtag: 70, hailtag: 1.75, tornadotag: "POSSIBLE", windthreat: "RADAR INDICATED", hailthreat: "OBSERVED", damagetag: "DESTRUCTIVE" }, "SV.W", null), { tornadoDetection: ["POSSIBLE"], thunderstormDamageThreat: ["DESTRUCTIVE"], windThreat: ["RADAR INDICATED"], hailThreat: ["OBSERVED"], maxWindGust: ["70 MPH"], maxHailSize: ["1.75"] });
});

if (failed) { console.log(`\n${failed} check(s) failed`); process.exit(1); }
console.log("\nall severe checks passed");
