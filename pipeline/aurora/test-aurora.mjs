// Tests of the aurora maths and the storm alert (no network, no dependencies):  node pipeline/aurora/test-aurora.mjs
// With AURORA_RAW=<folder of saved NOAA files> it also reads the real files (products_alerts.json, products_noaa-planetary-k-index-forecast.json, ...).
import assert from "node:assert/strict";
import { readFileSync, existsSync } from "node:fs";
import { AuroraCalc as A } from "../../src/aurora-lib.js";
import { PLACES, placeBySlug, nearest } from "../../src/aurora-places.js";
import { parseKp, parseMessages, parseHemiPower, parseScales, evaluate, stormAlertFor, stormPayload } from "../../src/aurora-alert.js";

let n = 0;
const ok = (name, fn) => { try { fn(); n++; } catch (e) { console.error("FAIL " + name + "\n  " + e.message); process.exitCode = 1; } };
const H = 36e5, T0 = Date.UTC(2026, 11, 4, 0, 25);
const iso = (ms) => new Date(ms).toISOString();

/* ---------------- the maths ---------------- */
ok("the Sun: Seattle sunrise and sunset on 2025-12-21 (7:55 and 16:20 PST)", () => {
  const p = placeBySlug.seattle, s = A.darkSpans(p.lat, p.lon, Date.UTC(2025, 11, 21, 6), Date.UTC(2025, 11, 22, 12), -0.833);
  assert.ok(Math.abs(s[0][1] - Date.UTC(2025, 11, 21, 15, 55)) < 3 * 6e4, iso(s[0][1]));
  assert.ok(Math.abs(s[1][0] - Date.UTC(2025, 11, 22, 0, 20)) < 3 * 6e4, iso(s[1][0]));
});
ok("the Sun: no darkness at midsummer in Tromso, a long night in December", () => {
  const p = placeBySlug.tromso;
  assert.equal(A.tonight(p.lat, p.lon, Date.UTC(2026, 5, 21, 12)).mode, "none");
  const t = A.tonight(p.lat, p.lon, Date.UTC(2026, 11, 20, 12));
  assert.equal(t.mode, "dark"); assert.ok((t.b - t.a) / H > 15);
});
ok("the Moon: full on 2026-11-24 and new on 2026-12-09, within a day", () => {
  assert.ok(A.moonIllum(Date.UTC(2026, 10, 24, 14)) > 0.97);
  assert.ok(A.moonIllum(Date.UTC(2026, 11, 9, 0)) < 0.03);
});
ok("geomagnetic latitude near the corrected values (Tromso 66, Reykjavik 65, London 50, Seattle 52, Hobart -52)", () => {
  const g = (s) => A.geomagLat(placeBySlug[s].lat, placeBySlug[s].lon);
  assert.ok(Math.abs(g("tromso") - 66) < 1.5); assert.ok(Math.abs(g("reykjavik") - 65) < 1.5); assert.ok(Math.abs(g("london") - 50) < 1.5);
  assert.ok(Math.abs(g("seattle") - 52) < 1.5); assert.ok(Math.abs(g("hobart") + 52) < 1.5);
});
ok("the Kp needed rises toward the equator and the push alert uses the same rule", () => {
  const k = (s) => A.kpNeeded(placeBySlug[s].lat, placeBySlug[s].lon);
  assert.equal(k("tromso"), 0); assert.ok(k("edinburgh") < k("london")); assert.ok(k("minneapolis") < k("chicago")); assert.ok(k("seattle") >= 5 && k("seattle") <= 7);
  for (const p of PLACES) assert.ok(Math.abs(A.geomagLat(p.lat, p.lon)) >= A.reach(Math.max(0, A.kpNeedRaw(p.lat, p.lon))) - 1e-9 || A.kpNeedRaw(p.lat, p.lon) <= 0, p.slug);
});
ok("direction: toward the pole, NNE from Seattle, NNW from Edinburgh, SSW from Dunedin; inside the oval at Kp 3 from Tromso is overhead or equatorward", () => {
  assert.equal(A.dirShort(A.bearingToPole(placeBySlug.seattle.lat, placeBySlug.seattle.lon)), "NNE");
  assert.equal(A.dirShort(A.bearingToPole(placeBySlug.edinburgh.lat, placeBySlug.edinburgh.lon)), "NNW");
  assert.equal(A.dirShort(A.bearingToPole(placeBySlug.dunedin.lat, placeBySlug.dunedin.lon)), "SSW");
  const t = placeBySlug.tromso; assert.notEqual(A.lookAt(A.geomagLat(t.lat, t.lon), t.lat, t.lon, 3).mode, "pole");
});

/* ---------------- tonight's outlook ---------------- */
const stateFor = (kpVals, cloud) => ({
  kp: { t0: iso(T0 - 24 * H - (T0 % (3 * H))), step: 3, v: kpVals, s: "p".repeat(kpVals.length) },
  cloud: { t0: iso(T0 - (T0 % (3 * H)) - 24 * H), step: 3, n: 25 },
  places: Object.fromEntries(PLACES.map((p) => [p.slug, { o: 0, c: new Array(25).fill(cloud) }])),
});
ok("outlook: a Kp far above the need and clear skies is High; far below is Very low; thick cloud lowers it", () => {
  const p = placeBySlug.seattle, need = A.kpNeeded(p.lat, p.lon), len = 33;
  const hi = A.outlook(p, stateFor(new Array(len).fill(9), 10), Date.UTC(2026, 11, 4, 1)), lo = A.outlook(p, stateFor(new Array(len).fill(1), 10), Date.UTC(2026, 11, 4, 1)), cl = A.outlook(p, stateFor(new Array(len).fill(9), 95), Date.UTC(2026, 11, 4, 1));
  assert.equal(hi.label, "High"); assert.equal(lo.label, "Very low"); assert.ok(cl.idx < hi.idx, cl.label); assert.equal(hi.need, need);
  assert.ok(hi.best && hi.best[0] < hi.b);
});
ok("outlook: midsummer in the Arctic has no darkness", () => {
  const p = placeBySlug.tromso, o = A.outlook(p, stateFor(new Array(33).fill(5), 20), Date.UTC(2026, 5, 21, 12));
  assert.equal(o.mode, "none"); assert.equal(o.label, "None");
});

/* ---------------- the NOAA parsers (the real files of 2026-12-04, when kept next to the tests) ---------------- */
const raw = (process.env.AURORA_RAW || "").replace(/\/?$/, "/");   // a folder with saved NOAA files (products_alerts.json ...): AURORA_RAW=<folder> node pipeline/aurora/test-aurora.mjs
if (process.env.AURORA_RAW && existsSync(raw + "products_alerts.json")) ok("the parsers read NOAA's real files", () => {
  const now = Date.UTC(2026, 11, 4, 0, 25);
  const m = parseMessages(JSON.parse(readFileSync(raw + "products_alerts.json", "utf8")), now);
  assert.equal(m.watch.g, 1); assert.deepEqual(m.watch.days, { "2026-12-03": 0, "2026-12-04": 1, "2026-12-05": 1 });
  const kp = parseKp(JSON.parse(readFileSync(raw + "products_noaa-planetary-k-index-forecast.json", "utf8")));
  assert.ok(kp.length > 60 && kp[0].t < kp[1].t && kp.every((r) => r.src === "o" || r.src === "e" || r.src === "p"));
  const hp = parseHemiPower(readFileSync(raw + "text_aurora-nowcast-hemi-power.txt", "utf8")); assert.ok(hp.length >= 3 && hp[0].north > 0);
  const sc = parseScales(JSON.parse(readFileSync(raw + "products_noaa-scales.json", "utf8"))); assert.equal(sc.days["2026-12-05"], 1);
  const a = evaluate({ now, kp, msgs: m, power: hp, scales: sc }); assert.equal(a.status, "none"); assert.equal(a.storm, null);
});
ok("parseMessages: WATCH, WARNING and ALERT texts in NOAA's format", () => {
  const msg = (code, time, body) => ({ message: "Space Weather Message Code: " + code + "\r\nSerial Number: 1\r\nIssue Time: " + time + " UTC\r\n\r\n" + body, issue_datetime: "2026-12-04 00:00:00" });
  const m = parseMessages([
    msg("WATA30", "2026 Dec 04 0100", "WATCH: Geomagnetic Storm Category G3 Predicted \nHighest Storm Level Predicted by Day:\nDec 04:  G1 (Minor)   Dec 05:  G3 (Strong)   Dec 06:  G2 (Moderate)   \nTHIS SUPERSEDES ANY/ALL PRIOR WATCHES IN EFFECT\n"),
    msg("WARK06", "2026 Dec 04 0200", "WARNING: Geomagnetic K-index of 6 expected \nValid From: 2026 Dec 04 0155 UTC\nValid To: 2026 Dec 04 0600 UTC\n"),
    msg("ALTK06", "2026 Dec 04 0300", "ALERT: Geomagnetic K-index of 6 \nThreshold Reached: 2026 Dec 04 0258 UTC\n"),
  ], Date.UTC(2026, 11, 4, 3, 30));
  assert.equal(m.watch.g, 3); assert.equal(m.watch.days["2026-12-05"], 3); assert.equal(m.warning.kp, 6); assert.equal(m.alert.kp, 6); assert.equal(m.alert.at, Date.UTC(2026, 11, 4, 2, 58));
  const wrap = parseMessages([msg("WATA20", "2026 Dec 30 1200", "WATCH: Geomagnetic Storm Category G2 Predicted \nHighest Storm Level Predicted by Day:\nDec 31:  G1 (Minor)   Jan 01:  G2 (Moderate)   Jan 02:  None (Below G1)   \n")], Date.UTC(2026, 11, 30, 13));
  assert.equal(wrap.watch.days["2027-01-01"], 2);
  const cancel = parseMessages([msg("WATA20", "2026 Dec 04 0100", "WATCH: Geomagnetic Storm Category G2 Predicted \nHighest Storm Level Predicted by Day:\nDec 05:  G2 (Moderate)\n"), msg("CANCEL", "2026 Dec 04 0900", "CANCEL WATCH: Geomagnetic Storm Category G2 Predicted\n")], Date.UTC(2026, 11, 4, 10));
  assert.ok(cancel.watch.cancelled);
});

/* ---------------- the storm alert ---------------- */
const blocks = (from, kps, src = "p") => kps.map((kp, i) => ({ t: from + i * 3 * H, kp, src }));
const base = Date.UTC(2026, 11, 4, 0), quiet = (from = base - 24 * H, n = 33) => blocks(from, new Array(n).fill(2));
const withBlock = (rows, at, kp, src = "p") => rows.map((r) => (r.t === at ? { ...r, kp, src } : r));
ok("alert: a quiet day is none", () => {
  const a = evaluate({ now: T0, kp: quiet() });
  assert.equal(a.active, false); assert.equal(a.status, "none"); assert.equal(a.storm, null);
});
ok("alert: Kp 6 forecast inside the next 30 hours is a watch with one id; 40 hours ahead is nothing", () => {
  const a = evaluate({ now: T0, kp: withBlock(quiet(), base + 18 * H, 6.33) });
  assert.equal(a.status, "watch"); assert.equal(a.storm.id, "aurora-20261204"); assert.equal(a.storm.peakG, 2); assert.deepEqual(a.storm.triggers, ["kp"]);
  const far = evaluate({ now: T0, kp: withBlock(quiet(), base + 42 * H, 7.33) });
  assert.equal(far.active, false);
});
ok("alert: Kp 5- (4.67) is Kp 5 and not a storm; 5.67 is Kp 6 and is", () => {
  assert.equal(evaluate({ now: T0, kp: withBlock(quiet(), base + 6 * H, 5.0) }).active, false);
  assert.equal(evaluate({ now: T0, kp: withBlock(quiet(), base + 6 * H, 5.67) }).active, true);
});
ok("alert: one storm, one id, however the hours go (watch, live, a pause, a return) and a new one after a day", () => {
  let a = evaluate({ now: T0, kp: withBlock(quiet(), base + 12 * H, 6.67) }); const id = a.storm.id;
  a = evaluate({ now: T0 + 3 * H, kp: withBlock(quiet(), base + 12 * H, 6.67), prev: a }); assert.equal(a.storm.id, id); assert.equal(a.status, "watch");
  a = evaluate({ now: base + 13 * H, kp: withBlock(quiet(), base + 12 * H, 7.33, "e"), prev: a }); assert.equal(a.storm.id, id); assert.equal(a.status, "live"); assert.equal(a.storm.peakG, 3);
  const calm = quiet();
  a = evaluate({ now: base + 25 * H, kp: calm, prev: a }); assert.equal(a.active, false); assert.equal(a.storm.id, id); assert.ok(a.storm.ended);
  a = evaluate({ now: base + 30 * H, kp: withBlock(quiet(), base + 33 * H, 6.0), prev: a }); assert.equal(a.storm.id, id, "within 24 hours of the last sighting: the same storm");
  a = evaluate({ now: base + 40 * H, kp: calm, prev: a });
  const later = evaluate({ now: base + 80 * H, kp: withBlock(quiet(base + 60 * H), base + 87 * H, 6.67), prev: a }); assert.notEqual(later.storm.id, id); assert.equal(later.storm.id, "aurora-" + new Date(base + 87 * H).toISOString().slice(0, 10).replace(/-/g, ""));
});
ok("alert: a G2 watch for tomorrow, a warning, an alert and a power surge each trigger on their own", () => {
  const msg = (code, time, body) => ({ message: "Space Weather Message Code: " + code + "\r\nIssue Time: " + time + " UTC\r\n\r\n" + body });
  let m = parseMessages([msg("WATA20", "2026 Dec 04 0100", "WATCH: Geomagnetic Storm Category G2 Predicted \nHighest Storm Level Predicted by Day:\nDec 04:  G1 (Minor)   Dec 05:  G2 (Moderate)   Dec 06:  None (Below G1)   \n")], T0);
  let a = evaluate({ now: T0, kp: quiet(), msgs: m }); assert.equal(a.status, "watch"); assert.deepEqual(a.storm.triggers, ["watch"]); assert.equal(a.storm.id, "aurora-20261205");
  m = parseMessages([msg("WATA20", "2026 Dec 04 0100", "WATCH: Geomagnetic Storm Category G2 Predicted \nHighest Storm Level Predicted by Day:\nDec 04:  G1 (Minor)   Dec 05:  G1 (Minor)   Dec 06:  G2 (Moderate)   \n")], T0);
  assert.equal(evaluate({ now: T0, kp: quiet(), msgs: m }).active, false, "a G2 day beyond 30 hours is not yet an alert");
  m = parseMessages([msg("ALTK06", "2026 Dec 04 0010", "ALERT: Geomagnetic K-index of 6 \nThreshold Reached: 2026 Dec 04 0008 UTC\n")], T0);
  a = evaluate({ now: T0, kp: quiet(), msgs: m }); assert.equal(a.status, "live"); assert.ok(a.storm.triggers.includes("alert"));
  const power = [{ t: T0 - 5 * 6e4, north: 120, south: 20 }];
  a = evaluate({ now: T0, kp: quiet(), power }); assert.equal(a.status, "live"); assert.ok(a.storm.triggers.includes("power"));
  const surge = [{ t: T0 - 60 * 6e4, north: 25, south: 20 }, { t: T0 - 30 * 6e4, north: 60, south: 20 }, { t: T0 - 5 * 6e4, north: 85, south: 20 }];
  a = evaluate({ now: T0, kp: quiet(), power: surge }); assert.equal(a.status, "live", "a rise of 60 GW to 85 GW");
  const slow = [{ t: T0 - 60 * 6e4, north: 60, south: 20 }, { t: T0 - 5 * 6e4, north: 85, south: 20 }];
  assert.equal(evaluate({ now: T0, kp: quiet(), power: slow }).active, false, "a rise of 25 GW is not a surge");
  assert.equal(evaluate({ now: T0, kp: quiet(), power: [{ t: T0 - 5 * 36e5, north: 150, south: 20 }] }).active, false, "a stale reading is ignored");
});
ok("push: one alert per storm and browser (stable key), only for browsers that reach it, in their own daytime or night", () => {
  const alert = evaluate({ now: T0, kp: withBlock(quiet(), base + 18 * H, 7.33) });
  const sub = { c: { aurora: true }, lat: 48, lon: -122 };       // Seattle: 20:00 PST on Dec 3 (04:25 UTC Dec 4)
  const at = Date.UTC(2026, 11, 4, 4, 25);
  const a1 = stormAlertFor(sub, alert, at); assert.ok(a1, "Seattle at 20:25 local gets the forecast"); assert.equal(a1.key, "aurora-storm:" + alert.storm.id);
  assert.equal(stormAlertFor(sub, alert, at + 12 * H).key, a1.key, "the key does not change from run to run");
  assert.equal(a1.payload.url, "/northern-lights/seattle"); assert.match(a1.payload.title, /^Aurora storm expected · G3/); assert.ok(a1.also[0].startsWith("aurora:"));
  assert.equal(stormAlertFor({ c: { aurora: false }, lat: 48, lon: -122 }, alert, at), null, "not opted in");
  assert.equal(stormAlertFor({ c: { aurora: true }, lat: 30, lon: -90 }, alert, at), null, "New Orleans is too far south for Kp 7");
  assert.equal(stormAlertFor(sub, alert, Date.UTC(2026, 11, 4, 11, 0)), null, "a forecast does not wake Seattle at 3:00");
  const live = evaluate({ now: base + 13 * H, kp: withBlock(quiet(), base + 12 * H, 7.33, "e") });
  assert.equal(stormAlertFor({ c: { aurora: true }, lat: 52, lon: 0 }, live, base + 13 * H), null, "a live storm waits for the evening in London (13:00)");
  const night = stormAlertFor({ c: { aurora: true }, lat: 52, lon: 0 }, live, base + 19 * H); assert.ok(night); assert.match(night.payload.title, /^Aurora storm now · G3 · Kp 7/);
  assert.equal(night.payload.url, "/northern-lights/london");
  assert.equal(stormAlertFor(sub, { ...alert, active: false }, at), null, "no storm, no alert");
});
ok("push: the text is short", () => {
  const alert = evaluate({ now: T0, kp: withBlock(quiet(), base + 18 * H, 6.67) });
  const p = stormPayload(alert, placeBySlug.seattle, "north-northeast");
  assert.ok(p.title.length < 50 && p.body.length < 80, p.title + " | " + p.body);
});
ok("places: slugs are unique, every place has a time zone and the nearest list is sorted", () => {
  assert.equal(new Set(PLACES.map((p) => p.slug)).size, PLACES.length);
  for (const p of PLACES) { assert.ok(p.tz && p.note && Math.abs(p.lat) <= 90 && Math.abs(p.lon) <= 180, p.slug); new Intl.DateTimeFormat("en-US", { timeZone: p.tz }); }
  const nr = nearest(placeBySlug.london.lat, placeBySlug.london.lon, 3); assert.ok(nr[0][1] <= nr[1][1] && nr[1][1] <= nr[2][1]);
});
console.log(n + " aurora tests passed" + (process.exitCode ? " (some FAILED)" : ""));
