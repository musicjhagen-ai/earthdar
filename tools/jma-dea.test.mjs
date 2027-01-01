// node --test tools/jma-dea.test.mjs   (src/jma.js, src/dea.js and the pure helpers at the end of public/js/layers/japan.js and australia.js)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseWarnings, activeOf, isActive, isStale, WARNING } from "../src/jma.js";
import { hotspotUrl, parseWaves, MAX_HOTSPOTS } from "../src/dea.js";
const load = (n) => { const mod = { exports: {} }; new Function("module", fs.readFileSync(new URL("../public/js/layers/" + n, import.meta.url), "utf8"))(mod); return mod.exports; };

const AREA = {
  class20s: { "0110000": { name: "札幌市", enName: "Sapporo City", parent: "016012" }, "0120200": { name: "函館市", enName: "Hakodate City", parent: "017012" } },
  class15s: { "016012": { parent: "016000" }, "017012": { parent: "017000" } },
};
const MAP = [
  { reportDatetime: "2026-12-10T10:00:00+09:00", dataTypeCode: "VPWW61", warning: {
    class10Items: [{ areaCode: "016000", kinds: [{ code: "14", status: "発表" }] }, { areaCode: "017000", kinds: [{ status: "発表警報・注意報はなし" }] }],
    class20Items: [{ areaCode: "0110000", kinds: [{ code: "14", status: "継続" }, { code: "20", status: "解除" }] }, { areaCode: "0120200", kinds: [{ code: "15", status: "解除" }] }] } },
  { reportDatetime: "2026-12-10T10:30:00+09:00", dataTypeCode: "VPWW56", warning: {   // the same area in the report of another hazard
    class10Items: [{ areaCode: "016000", kinds: [{ code: "49", status: "継続" }] }], class20Items: [{ areaCode: "0110000", kinds: [{ code: "49", status: "継続" }] }] } },
  { reportDatetime: "2026-12-10T11:00:00+09:00", dataTypeCode: "VPWW55", warning: { class10Items: [{ areaCode: "130000", kinds: [{ code: "33", status: "発表" }] }], class20Items: [] } },
];

test("a canceled or empty entry is not active", () => {
  assert.equal(isActive({ code: "14", status: "発表" }), true);
  assert.equal(isActive({ code: "14", status: "解除" }), false);
  assert.equal(isActive({ status: "発表警報・注意報はなし" }), false);
});

test("activeOf puts the strongest first", () => {
  const a = activeOf([{ code: "14", status: "発表" }, { code: "33", status: "発表" }, { code: "03", status: "継続" }]);
  assert.deepEqual(a.map((x) => x[0]), ["33", "03", "14"]);
  assert.equal(WARNING["33"][1], 4);
  assert.equal(WARNING["43"][1], 3);
});

test("parseWarnings keeps active areas and puts municipalities under their forecast area", () => {
  const r = parseWarnings(MAP, AREA);
  assert.equal(r.updated, "2026-12-10T11:00:00+09:00");
  assert.deepEqual(Object.keys(r.areas).sort(), ["016000", "130000"]);
  assert.deepEqual(r.areas["016000"].w, [["49", "継続"], ["14", "発表"]]);
  assert.deepEqual(r.areas["016000"].m, [["Sapporo City", ["14", "49"]]]);
  assert.deepEqual(r.areas["130000"].w, [["33", "発表"]]);
});

test("a feed that stopped is stale, never shown as current", () => {
  const now = Date.parse("2026-12-10T12:00:00+09:00");
  assert.equal(isStale("2026-12-10T11:00:00+09:00", now), false);
  assert.equal(isStale("2026-05-28T11:31:00+09:00", now), true);
  assert.equal(isStale("", now), true);
});

test("parseWarnings survives garbage", () => {
  assert.deepEqual(parseWarnings(null, null), { updated: "", areas: {} });
  assert.deepEqual(parseWarnings([{ reportDatetime: "x" }], {}), { updated: "x", areas: {} });
});

test("hotspotUrl validates its parameters", () => {
  const now = Date.parse("2026-12-10T17:13:00Z");
  const q = (u) => new URL(u).searchParams;
  let p = q(hotspotUrl({ hours: "24", conf: "80", bbox: "140,-30,150,-20" }, now));
  assert.equal(p.get("typeName"), "public:hotspots_three_days");
  assert.equal(p.get("count"), String(MAX_HOTSPOTS));
  assert.equal(p.get("cql_filter"), "datetime>'2026-12-09T17:10:00Z' AND confidence>=80 AND BBOX(location,140,-30,150,-20,'EPSG:4326')");
  p = q(hotspotUrl({ hours: "999", conf: "x; DROP", bbox: "nope" }, now));   // anything else falls back to the defaults
  assert.equal(p.get("cql_filter"), "datetime>'2026-12-10T11:10:00Z' AND BBOX(location,110,-45,156,-8,'EPSG:4326')");
  p = q(hotspotUrl({ bbox: "-10,-90,300,90" }, now));                       // clipped to Australia
  assert.match(p.get("cql_filter"), /BBOX\(location,110,-45,156,-8,/);
  p = q(hotspotUrl(new URLSearchParams("hours=72&conf=50"), now));
  assert.match(p.get("cql_filter"), /^datetime>'2026-12-07T17:10:00Z' AND confidence>=50/);
});

test("parseWaves: latest reading per site, no-data values removed, hourly series", () => {
  const csv = [
    "Wave Data provided @ 03:00hrs on 11-12-2026",
    "Site, SiteNumber, Seconds, DateTime, Latitude, Longitude, Hs, Hmax, Tp, Tz, SST, Direction, Current Speed, Current Direction",
    "Caloundra ,54,1796306400,2026-12-04T00:00:00,-26.84651,153.15471,1.034,1.680,6.670,4.598,25.75,84.40,-99.90,-99.90",
    "Caloundra ,54,1796308200,2026-12-04T00:30:00,-26.84652,153.15469,1.020,1.620,8.330,4.706,25.70,67.50,-99.90,-99.90",
    "Caloundra ,54,1796310000,2026-12-04T01:00:00,-26.84655,153.15459,0.990,1.600,7.690,4.819,-99.90,80.20,-99.90,-99.90",
    "Mackay Harbour (east),4740htx,1796918400,2026-12-11 02:00:00,-21.1125,149.2424,0.390,0.640,3.400,2.900,29.00,62.22,-99.90,-99.90",
    "",
  ].join("\n");
  const r = parseWaves(csv);
  assert.equal(r.sites.length, 2);
  const c = r.sites.find((s) => s.name === "Caloundra");
  assert.equal(c.t, 1796310000);
  assert.equal(c.hs, 0.99);
  assert.equal(c.sst, null);
  assert.equal(c.series.length, 2);   // one reading per hour
  assert.equal(r.updated, new Date(1796918400 * 1000).toISOString());
  assert.deepEqual(parseWaves("nothing here"), { updated: "", sites: [] });
});

test("japan.js and australia.js pure helpers", () => {
  const J = load("japan.js"), A = load("australia.js");
  assert.equal(J.levelOf([["14", ""], ["03", ""]]), 2);
  assert.equal(J.levelOf([["33", ""]]), 4);
  assert.deepEqual(J.parseTimes([{ basetime: "20261210170000", validtime: "20261210170000" }]), [{ base: "20261210170000", valid: "20261210170000", t: Date.UTC(2026, 11, 10, 17, 0, 0) / 1000 }]);
  assert.equal(A.ageHours(Date.parse("2026-12-10T12:00:00Z"), Date.parse("2026-12-10T15:30:00Z")), 3.5);
  assert.equal(A.compass(90), "E");
  assert.equal(A.compass(350), "N");
});
