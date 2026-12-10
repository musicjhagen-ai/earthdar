// node --test tools/noaa-services.test.mjs : the parsers of src/noaa-services.js and the pure helpers of public/js/layers/noaa-services.js
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { parseFaaStatus, parseNhcStorms, parseGeometTime, GEOMET_LAYERS } from "../src/noaa-services.js";
const mod = { exports: {} };
new Function("module", "window", fs.readFileSync(new URL("../public/js/layers/noaa-services.js", import.meta.url), "utf8"))(mod);
const L = mod.exports;

// a shortened copy of the live answer of nasstatus.faa.gov (2026-12-10)
const FAA = `<AIRPORT_STATUS_INFORMATION><Update_Time>Thu Dec 10 17:20:19 2026 GMT</Update_Time><Delay_type><Name>Ground Delay Programs</Name><Ground_Delay_List><Ground_Delay><ARPT>LAS</ARPT><Reason>runway construction</Reason><Avg>48 minutes</Avg><Max>2 hours and 31 minutes</Max></Ground_Delay></Ground_Delay_List></Delay_type><Delay_type><Name>General Arrival/Departure Delay Info</Name><Arrival_Departure_Delay_List><Delay><ARPT>IAH</ARPT><Reason>WX:Wind</Reason><Arrival_Departure Type="Departure"><Min>31 minutes</Min><Max>45 minutes</Max><Trend>Increasing</Trend></Arrival_Departure></Delay><Delay><ARPT>SEA</ARPT><Reason>VOL:Compacted Demand</Reason><Arrival_Departure Type="Departure"><Min>16 minutes</Min><Max>30 minutes</Max><Trend>Increasing</Trend></Arrival_Departure></Delay></Arrival_Departure_Delay_List></Delay_type><Delay_type><Name>Ground Stops</Name><Ground_Stop_List><Program><ARPT>EWR</ARPT><Reason>thunderstorms</Reason><End_Time>2:45 pm EST</End_Time></Program></Ground_Stop_List></Delay_type><Delay_type><Name>Airport Closures</Name><Airport_Closure_List><Airport><ARPT>SNA</ARPT><Reason>!SNA 12/024 AP CLSD</Reason><Start>Dec 08 at 07:30 UTC.</Start><Reopen>Dec 12 at 14:15 UTC.</Reopen></Airport></Airport_Closure_List></Delay_type><Delay_type><Name>Airport Closures</Name><Airport_Closure_List><Airport><ARPT>HNL</ARPT><Reason>!HNL 11/427 &amp; test</Reason><Start>Nov 26 at 12:48 UTC.</Start><Reopen>Dec 29 at 18:00 UTC.</Reopen></Airport></Airport_Closure_List></Delay_type></AIRPORT_STATUS_INFORMATION>`;

test("FAA XML: every kind is read, closures last of the blocks, entities decoded", () => {
  const r = parseFaaStatus(FAA);
  assert.equal(r.updated, "Thu Dec 10 17:20:19 2026 GMT");
  assert.equal(r.items.length, 6);
  const by = Object.fromEntries(r.items.map((i) => [i.arpt, i]));
  assert.deepEqual([by.LAS.kind, by.LAS.avg, by.LAS.max], ["ground-delay", 48, 151]);
  assert.deepEqual([by.IAH.kind, by.IAH.dir, by.IAH.min, by.IAH.max, by.IAH.trend], ["delay", "Departure", 31, 45, "Increasing"]);
  assert.deepEqual([by.EWR.kind, by.EWR.end], ["ground-stop", "2:45 pm EST"]);
  assert.equal(by.SNA.kind, "closure"); assert.equal(by.SNA.reopen, "Dec 12 at 14:15 UTC.");
  assert.match(by.HNL.reason, /& test/);
});
test("FAA XML: an empty or broken answer gives no items, not an error", () => {
  assert.deepEqual(parseFaaStatus("").items, []);
  assert.deepEqual(parseFaaStatus("<html>502</html>").items, []);
});
test("FAA time and reasons read as people say them", () => {
  assert.equal(L.parseFaaTime("Thu Dec 10 17:20:19 2026 GMT"), Date.UTC(2026, 11, 10, 17, 20, 19));
  assert.equal(L.parseFaaTime("nonsense"), null);
  assert.equal(L.reasonText("WX:Wind"), "Weather: Wind");
  assert.equal(L.reasonText("VOL:Compacted Demand"), "Volume: Compacted Demand");
  assert.equal(L.reasonText("TM Initiatives:MIT:VOL"), "Traffic management: miles in trail, volume");
  assert.equal(L.reasonText(""), "");
});
test("airports are joined by IATA code, one entry each, worst kind first", () => {
  const rows = [["KLAS", "LAS", "Harry Reid International", 36.08, -115.15, 2181, "L", "US", "Las Vegas"], ["KIAH", "IAH", "Bush Intercontinental", 29.98, -95.34, 97, "L", "US", "Houston"]];
  const st = { items: [{ arpt: "LAS", kind: "delay", reason: "WX:Wind", dir: "Departure" }, { arpt: "LAS", kind: "ground-stop" }, { arpt: "XXX", kind: "delay" }, { arpt: "IAH", kind: "closure" }] };
  const out = L.airportsWithDelays(st, rows);
  assert.equal(out.length, 2);
  const las = out.find((a) => a.iata === "LAS");
  assert.equal(las.items.length, 2); assert.equal(las.worst, "ground-stop"); assert.deepEqual([las.lng, las.lat], [-115.15, 36.08]);
  assert.match(L.faaSummary({ kind: "delay", dir: "Departure", min: 31, max: 45, trend: "Increasing" }), /^Departure delay · 31-45 min · increasing$/);
});

test("NHC: no active storms is an empty list; a storm keeps its position", () => {
  assert.deepEqual(parseNhcStorms('{"activeStorms": []}'), { storms: [] });
  const r = parseNhcStorms(JSON.stringify({ activeStorms: [{ id: "al012026", name: "Arlene", classification: "HU", intensity: "75", pressure: "980", latitudeNumeric: 25.1, longitudeNumeric: -80.2, movementDir: 340, movementSpeed: 9, lastUpdate: "2026-08-01T15:00:00.000Z" }, { id: "bad" }] }));
  assert.equal(r.storms.length, 1); assert.deepEqual([r.storms[0].lat, r.storms[0].lon, r.storms[0].name], [25.1, -80.2, "Arlene"]);
});

test("GeoMet capabilities: the time range, step and default are read", () => {
  const xml = `<Layer><Name>HRDPS.CONTINENTAL_TT</Name><Dimension name="time" units="ISO8601" default="2026-12-10T17:00:00Z" nearestValue="0">2026-12-10T12:00:00Z/2026-12-12T12:00:00Z/PT1H</Dimension></Layer>`;
  assert.deepEqual(parseGeometTime(xml), { start: "2026-12-10T12:00:00Z", end: "2026-12-12T12:00:00Z", stepMin: 60, def: "2026-12-10T17:00:00Z" });
  const lx = `<Dimension name="time" units="ISO8601" default="2026-12-10T17:10:00Z" nearestValue="0">2026-12-10T14:10:00Z/2026-12-10T17:10:00Z/PT10M</Dimension>`;
  assert.equal(parseGeometTime(lx).stepMin, 10);
  assert.throws(() => parseGeometTime("<xml/>"));
  assert.ok(GEOMET_LAYERS.has("Lightning_2.5km_Density") && !GEOMET_LAYERS.has("anything"));
});
test("frames: a forecast covers the whole range and 'now' is the last step not after now; observations end at the default", () => {
  const info = { start: "2026-12-10T12:00:00Z", end: "2026-12-12T12:00:00Z", stepMin: 60, def: "2026-12-10T17:00:00Z" };
  const f = L.geometFrames(info, {});
  assert.equal(f.length, 49); assert.equal(f[0].iso, "2026-12-10T12:00:00Z");
  assert.equal(L.nowIndex(f, Date.parse("2026-12-10T17:20:00Z"), false), 5);
  assert.equal(L.nowIndex(f, Date.parse("2026-12-01T00:00:00Z"), false), 0);
  const lt = L.geometFrames({ start: "2026-12-10T14:10:00Z", end: "2026-12-10T17:10:00Z", stepMin: 10, def: "2026-12-10T17:10:00Z" }, { latest: true, hours: 3 });
  assert.equal(lt.length, 19); assert.equal(lt[lt.length - 1].iso, "2026-12-10T17:10:00Z"); assert.equal(L.nowIndex(lt, 0, true), 18);
  assert.deepEqual(L.geometFrames({ start: "bad", end: "bad", stepMin: 10 }, {}), []);
  assert.match(L.geometTiles("HRDPS.CONTINENTAL_TT", "TEMPERATURE-LINEAR", "2026-12-10T17:00:00Z"), /layers=HRDPS\.CONTINENTAL_TT&styles=TEMPERATURE-LINEAR&.*bbox=\{bbox-epsg-3857\}.*&time=2026-12-10T17%3A00%3A00Z$/);
});

test("precipitation totals: radar periods and gauge periods pick the right service and sublayer", () => {
  const r = L.precipSpec({ source: "radar", period: "24" });
  assert.match(r.tiles, /obs\/mrms_qpe\/ImageServer\/exportImage\?.*bbox=\{bbox-epsg-3857\}/);
  assert.ok(decodeURIComponent(r.tiles).includes("name LIKE '%_QPE_24H'"));
  assert.ok(decodeURIComponent(L.precipSpec({ source: "radar", period: "1" }).tiles).includes("'%_QPE_01H'"));
  const g = L.precipSpec({ source: "gauge", period: "7d" });
  assert.match(g.tiles, /obs\/rfc_qpe\/MapServer\/export\?.*layers=show:56$/);
  const sel = L.precipFix({ source: "radar", period: "7d" });   // 7 days is a gauge period
  assert.equal(sel.period, "24");
  assert.equal(L.precipPeriods("radar").length, 7); assert.equal(L.precipPeriods("gauge").length, 6);
});
test("winter severity picks Day 1-3 and Days 1-3 sublayers of the service", () => {
  assert.equal(L.wssiLayer("overall", "1"), 1); assert.equal(L.wssiLayer("overall", "all"), 4);
  assert.equal(L.wssiLayer("snow", "2"), 7); assert.equal(L.wssiLayer("ice", "3"), 18); assert.equal(L.wssiLayer("load", "all"), 14); assert.equal(L.wssiLayer("blowing", "1"), 24);
  assert.equal(L.wssiLayer("nonsense", "nonsense"), 1);
});
test("hurricane sublayers: 15 storm slots, the offsets match the service's layer list (AT1 = 4)", () => {
  assert.equal(L.nhcLayerIds("cone").length, 90);
  const cone = L.nhcLayerIds("cone");
  assert.deepEqual(cone.slice(0, 6), [6, 7, 8, 9, 11, 12]);          // AT1 forecast points, track, cone, watch-warning, past points, past track
  assert.deepEqual(L.nhcLayerIds("wind").slice(0, 2), [16, 17]);      // AT1 forecast wind radii, advisory wind field
  assert.deepEqual(L.nhcLayerIds("arrival").slice(0, 2), [19, 20]);
  assert.equal(L.nhcLayerIds("surge")[0], 25);                        // Image_Inun_AT1
  assert.equal(L.nhcLayerIds("surge")[14], 4 + 26 * 14 + 21);         // CP5 = 368 + 21 = 389 (Image_Inun_CP5)
  assert.deepEqual(L.nhcLayerIds("outlook"), [1, 2, 3, 398]);
});
test("outlooks, snow and flood choose their services", () => {
  assert.match(L.outlookSpec({ product: "temp", window: "8-14" }).tiles, /cpc_8_14_day_outlk\/MapServer\/export\?.*layers=show:0/);
  assert.match(L.outlookSpec({ product: "precip", window: "6-10" }).tiles, /cpc_6_10_day_outlk.*layers=show:1/);
  assert.match(L.outlookSpec({ product: "drought", dwindow: "seasonal" }).tiles, /cpc_drought_outlk.*layers=show:4/);
  assert.equal(L.outlookSpec({ product: "mcd" }).mcd, true);
  assert.match(L.snowSpec({ product: "swe" }).tiles, /NOHRSC_Snow_Analysis\/MapServer\/export\?.*layers=show:7/);
  assert.match(L.floodSpec({ period: "24" }).tiles, /rfc_gridded_ffg\/MapServer\/export\?.*layers=show:19/);
});
test("probe results: pixel value and query attributes", () => {
  assert.equal(L.pixelValue({ results: [{ attributes: { "Service Pixel Value": "0.03" } }] }), 0.03);
  assert.equal(L.pixelValue({ value: "1.25" }), 1.25);
  assert.equal(L.pixelValue({ value: "NoData" }), null);
  assert.deepEqual(L.attrRows({ cat: "Above", prob: 40 }), [["Outlook", "Above, 40%"]]);
  assert.deepEqual(L.attrRows({ impact: "Minor_Impacts" }), [["Impact", "Minor Impacts"]]);
  assert.equal(L.valueText(1, "rain"), "1 in (25.4 mm)"); assert.equal(L.valueText(10, "snow"), "10 in (25.4 cm)");
  assert.equal(L.legendNum(0.01, "rain", true), "0.25"); assert.equal(L.legendNum(8, "rain", false), "8");
});
test("legends and projection", () => {
  assert.match(L.stepGrad(["#000", "#fff"]), /#000 0\.0%,#000 50\.0%,#fff 50\.0%,#fff 100\.0%/);
  const [x, y] = L.mercator(-100, 40);
  assert.ok(Math.abs(x + 11131949.08) < 1 && Math.abs(y - 4865942.28) < 1);
});
