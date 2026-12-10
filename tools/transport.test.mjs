// Test of the pure helpers of public/js/layers/transport.js (the layer is loaded with a stub page) and of src/transit-feeds.js.   node tools/transport.test.mjs
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { FEEDS, HELD_FEEDS, FEED_BY_ID } from "../src/transit-feeds.js";

const dir = path.dirname(fileURLToPath(import.meta.url));
const mod = { exports: {} };
const sandbox = { module: mod, window: { matchMedia: () => ({ matches: false }) }, document: { querySelector: () => ({}), createElement: () => ({}), head: { appendChild() {} } }, Earthdar: { register() {} }, console };
vm.createContext(sandbox);
vm.runInContext(fs.readFileSync(path.join(dir, "../public/js/layers/transport.js"), "utf8"), sandbox);
const T = mod.exports;

test("amtrakDelay: minutes late from the last stop the train left", () => {
  const t = { stations: [
    { status: "Departed", schDep: "2026-12-09T09:00:00-06:00", dep: "2026-12-09T09:00:00-06:00", schArr: "2026-12-09T09:00:00-06:00" },
    { status: "Departed", schDep: "2026-12-09T10:30:00-06:00", dep: "2026-12-09T10:35:00-06:00", schArr: "2026-12-09T10:30:00-06:00" },
    { status: "Enroute", schArr: "2026-12-09T11:56:00-06:00", arr: "2026-12-09T12:08:00-06:00" }] };
  assert.equal(T.amtrakDelay(t), 5);
  assert.equal(T.amtrakDelay({ stations: [{ status: "Enroute", schArr: "2026-12-09T11:56:00-06:00", arr: "2026-12-09T12:08:00-06:00" }] }), 12, "no stop left yet: the next one");
  assert.equal(T.amtrakDelay({ stations: [{ status: "Departed", schDep: "2026-12-09T10:30:00-06:00", dep: "2026-12-09T10:25:00-06:00" }] }), -5, "early");
  assert.equal(T.amtrakDelay({ stations: [] }), null);
  assert.equal(T.amtrakDelay({}), null);
});

test("delayText and hayOf", () => {
  assert.equal(T.delayText(null), "--");
  assert.equal(T.delayText(7), "7 min late");
  assert.equal(T.delayText(-3), "3 min early");
  assert.equal(T.delayText(0), "On time");
  const h = T.hayOf({ lb: "R13", nm: "Oslo S - Lillehammer", vl: "", op: "Vy", dst: null });
  assert.ok(h.includes("r13") && h.includes("lillehammer") && h.includes("vy"));
});

test("modeOf: GTFS and extended route types", () => {
  assert.equal(T.modeOf(2), 2); assert.equal(T.modeOf(109), 2); assert.equal(T.modeOf(702), 3); assert.equal(T.modeOf(1000), 4);
});

test("transit feeds: unique ids, sane boxes, urls, static entries, rail flags", () => {
  const ids = new Set();
  for (const f of FEEDS.concat(HELD_FEEDS)) {
    assert.ok(!ids.has(f.id), "duplicate id " + f.id); ids.add(f.id);
    const [s, w, n, e] = f.bbox;
    assert.ok(s >= -90 && n <= 90 && s < n && w >= -180 && e <= 180 && w < e, f.id + " bbox");
    assert.ok(f.name && f.country && f.licence && f.credit, f.id + " has name, country, licence, credit");
    if (!f.kind) { assert.ok(f.urls.length > 0 && f.urls.every((u) => /^https?:\/\//.test(u)), f.id + " urls"); }
    if (f.static) assert.ok([].concat(f.static.url).every((u) => /^https:\/\//.test(u)), f.id + " static url");
  }
  assert.ok(FEEDS.length >= 55);
  assert.ok(HELD_FEEDS.every((f) => !FEED_BY_ID.has(f.id)), "held feeds are not served");
  const rail = FEEDS.filter((f) => f.trains);
  assert.ok(rail.some((f) => f.id === "amtraker" && f.trains === "only") && rail.some((f) => f.id === "renfe" && f.trains === "only") && rail.some((f) => f.id === "mbta"));
  assert.ok(FEED_BY_ID.get("entur").kind === "entur" && FEED_BY_ID.get("amtraker").minZoom === 3);
});
