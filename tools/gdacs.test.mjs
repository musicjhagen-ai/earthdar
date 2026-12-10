import test from "node:test";
import assert from "node:assert/strict";
import { gdacsUrl, validGdacs, fetchGdacs, refreshGdacs, gdacsRoute, FRESH_S } from "../src/gdacs.js";
import { sachetTime, sachetAlerts } from "../src/regions.js";
import { pskRequest, storedResponse } from "../src/radio.js";

const GOOD = JSON.stringify({ type: "FeatureCollection", features: [] });
const res = (status, body) => ({ ok: status < 400, status, text: async () => body });
const fakeR2 = () => { const m = new Map(); return { m, async get(k) { const v = m.get(k); return v ? { customMetadata: v.o.customMetadata, uploaded: new Date(), text: async () => v.t } : null; }, async put(k, t, o) { m.set(k, { t, o }); } }; };

test("gdacsUrl keeps the query the client used", () => {
  const u = gdacsUrl(Date.UTC(2026, 11, 10));
  assert.match(u, /eventlist=TC,FL,VO,DR,WF,EQ&fromdate=2026-11-26&alertlevel=Orange;Red$/);
});
test("validGdacs rejects the pool-timeout body", () => {
  assert.equal(validGdacs(GOOD), true);
  assert.equal(validGdacs('{"Message":"Timeout expired"}'), false);
  assert.equal(validGdacs("<html>"), false);
});
test("fetchGdacs retries once after a 400", async () => {
  let n = 0;
  const f = async () => (++n === 1 ? res(400, "Timeout expired") : res(200, GOOD));
  assert.equal(await fetchGdacs(0, f, async () => {}), GOOD); assert.equal(n, 2);
});
test("fetchGdacs gives up after two failures", async () => {
  await assert.rejects(fetchGdacs(0, async () => { throw new Error("aborted"); }, async () => {}), /unavailable/);
});
test("a failed refresh keeps the stored copy; the route serves it stale", async () => {
  const env = { GFS: fakeR2() };
  env.GFS.m.set("gdacs/events.json", { t: GOOD, o: { customMetadata: { fetched: String(Math.floor(Date.now() / 1000) - FRESH_S - 100) } } });
  const r = await refreshGdacs(env, Date.now(), async () => res(400, "x"));
  assert.equal(r.ok, false); assert.equal(env.GFS.m.get("gdacs/events.json").t, GOOD);
  const origFetch = globalThis.fetch; globalThis.fetch = async () => res(400, "x");
  try { const out = await gdacsRoute({}, env, { waitUntil() {} }); assert.equal(out.status, 200); assert.equal(out.headers.get("x-gdacs-stale"), "1"); } finally { globalThis.fetch = origFetch; }
});
test("no copy and no upstream: 502 json", async () => {
  const origFetch = globalThis.fetch; globalThis.fetch = async () => res(400, "x");
  try { const out = await gdacsRoute({}, { GFS: fakeR2() }, {}); assert.equal(out.status, 502); assert.equal((await out.json()).retryAfter, 30); } finally { globalThis.fetch = origFetch; }
});

test("sachetTime converts IST to UTC", () => {
  assert.equal(sachetTime("Thu Dec 10 17:55:00 IST 2026"), "2026-12-10T12:25:00Z");
  assert.equal(sachetTime("nonsense"), "");
});
test("sachetAlerts maps colors and drops expired alerts", () => {
  const now = Date.UTC(2026, 11, 10, 12);
  const list = [
    { identifier: 1, effective_start_time: "Thu Dec 10 17:55:00 IST 2026", effective_end_time: "Fri Dec 11 08:30:00 IST 2026", disaster_type: "Heavy Snow", severity_color: "orange", centroid: "77.4,32.2", area_covered: "100", area_description: "Kullu", alert_source: "HP SDMA" },
    { identifier: 2, effective_start_time: "Wed Dec 09 17:55:00 IST 2026", effective_end_time: "Wed Dec 09 20:00:00 IST 2026", disaster_type: "Fog", severity_color: "yellow" },
  ];
  const out = sachetAlerts(list, now);
  assert.equal(out.length, 1); assert.equal(out[0].props.severity, "Severe"); assert.deepEqual(out[0].centroid, [77.4, 32.2]);
});

test("PSK Reporter contact goes in the query and the agent when set", () => {
  const a = pskRequest("20", { RADIO_CONTACT: "me@example.com" });
  assert.match(a.q, /appcontact=me%40example\.com/); assert.match(a.ua, /contact me@example\.com/);
  const b = pskRequest("20", {}); assert.doesNotMatch(b.q, /appcontact/); assert.equal(b.ua, "Earthdar/1.0 (+https://earthdar.com)");
});
test("storedResponse marks stale copies with their age", async () => {
  const body = { band: 20, generated: 1000, spots: [] };
  const j = await storedResponse(body, 1000 + 7 * 60, true).json();
  assert.equal(j.stale, true); assert.equal(j.updatedMinAgo, 7);
});

// ---- severe cron (src/severe-cron.js), offline: the saved SPC samples answer the requests
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { severeCron } from "../src/severe-cron.js";
test("severeCron builds from the saved samples and writes severe/spc.json once; a fresh file is not rebuilt", async () => {
  const RAW = path.join(path.dirname(fileURLToPath(import.meta.url)), "severe-fixtures", "raw");
  const f = async (url) => { const n = String(url).split("?")[0].split("/").pop(); const p = path.join(RAW, n); return fs.existsSync(p) ? { ok: true, status: 200, arrayBuffer: async () => { const b = fs.readFileSync(p); return b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength); } } : { ok: false, status: 404 }; };
  const puts = new Map();
  const env = { GFS: { async get(k) { const v = puts.get(k); return v ? { json: async () => JSON.parse(v) } : null; }, async put(k, v) { puts.set(k, v); } } };
  const r = await severeCron(env, Date.now(), f);
  assert.equal(r.written, true); assert.ok(JSON.parse(puts.get("severe/spc.json")).days["1"]);
  const r2 = await severeCron(env, Date.now(), f);
  assert.equal(r2.skipped, "fresh");
});
