// node --test tools/energy.test.mjs : the pure parts of the energy maps (public/js/layers/energy.js, pipeline/static/energy-lib.mjs) and a sanity check of the built data files
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fuelFromGppd, fuelFromEia, FUELS, csvRows, km, table, wikidataStatus, wktPoint, yearOf, median, mode } from "../pipeline/static/energy-lib.mjs";
// the layer file is a classic script (no window here, so it only exports its helpers)
const mod = { exports: {} };
new Function("module", fs.readFileSync(new URL("../public/js/layers/energy.js", import.meta.url), "utf8"))(mod);
const L = mod.exports;
const data = (n) => JSON.parse(fs.readFileSync(new URL("../public/data/static/" + n, import.meta.url), "utf8"));

test("power formatting: MW, GW, TW", () => {
  assert.equal(L.fmtPower(0), ""); assert.equal(L.fmtPower(2.46), "2.5 MW"); assert.equal(L.fmtPower(250), "250 MW");
  assert.equal(L.fmtPower(1056), "1.1 GW"); assert.equal(L.fmtPower(22500), "22.5 GW"); assert.equal(L.fmtPower(391000), "391 GW"); assert.equal(L.fmtPower(8400000), "8.4 TW");
  assert.equal(L.badgeOf(250), "250"); assert.equal(L.badgeOf(6809), "6.8G");
});
test("zoom tiers: the biggest plants first, every plant in exactly one tier", () => {
  const tiers = L.CFG["power-plants"].tiers, r = L.tierRanges(tiers);
  assert.equal(r[0].hi, Infinity); for (let k = 1; k < r.length; k++) assert.equal(r[k].hi, r[k - 1].lo);
  assert.equal(r[r.length - 1].lo, 0);
  for (const mw of [1, 14.9, 15, 59, 60, 199, 200, 499, 500, 999, 1000, 22500]) assert.equal(r.filter((t) => mw >= t.lo && mw < t.hi).length, 1, "mw " + mw);
  assert.equal(L.visibleAt(22500, tiers, 0), true); assert.equal(L.visibleAt(50, tiers, 6), false); assert.equal(L.visibleAt(50, tiers, 6.5), true); assert.equal(L.visibleAt(2, tiers, 7.4), false); assert.equal(L.visibleAt(2, tiers, 7.5), true);
  for (const c of Object.values(L.CFG)) { assert.equal(c.tiers[c.tiers.length - 1][0], 0); for (let k = 1; k < c.tiers.length; k++) { assert.ok(c.tiers[k][0] < c.tiers[k - 1][0]); assert.ok(c.tiers[k][1] >= c.tiers[k - 1][1]); } }
});
test("filters: none selected = all; a selection keeps those; size is a minimum", () => {
  const rows = [{ k: 1, mw: 50 }, { k: 3, mw: 500 }, { k: 3, mw: 5 }];
  assert.equal(rows.filter((r) => L.passes(r, { k: new Set(), size: 0 })).length, 3);
  assert.equal(rows.filter((r) => L.passes(r, { k: new Set([3]), size: 0 })).length, 2);
  assert.equal(rows.filter((r) => L.passes(r, { k: new Set([3]), size: 100 })).length, 1);
  assert.deepEqual(L.totals(rows), { n: 3, mw: 555 }); assert.equal(L.top(rows, 1)[0].mw, 500);
});
test("fuel groups: WRI names and EIA codes", () => {
  assert.equal(FUELS[fuelFromGppd("Petcoke")], "Coal"); assert.equal(FUELS[fuelFromGppd("Cogeneration")], "Gas"); assert.equal(FUELS[fuelFromGppd("Waste")], "Biomass"); assert.equal(fuelFromGppd("Storage"), null);
  assert.equal(FUELS[fuelFromEia("SUB")], "Coal"); assert.equal(FUELS[fuelFromEia("NG")], "Gas"); assert.equal(FUELS[fuelFromEia("LFG")], "Biomass"); assert.equal(FUELS[fuelFromEia("NUC")], "Nuclear"); assert.equal(fuelFromEia("MWH"), null); assert.equal(FUELS[fuelFromEia("???")], "Other");
});
test("builder helpers", () => {
  assert.deepEqual([...csvRows('a,"b,c",d\r\n1,"x ""q""",3\n')], [["a", "b,c", "d"], ["1", 'x "q"', "3"]]);
  assert.ok(Math.abs(km(40.7128, -74.006, 51.5074, -0.1278) - 5567) < 25);
  const t = table(); assert.equal(t.id(""), 0); assert.equal(t.id(" Duke  Energy "), 1); assert.equal(t.id("Duke Energy"), 1); assert.deepEqual(t.list, ["", "Duke Energy"]);
  assert.equal(wikidataStatus("in use"), 0); assert.equal(wikidataStatus("building or structure under construction"), 1); assert.equal(wikidataStatus("decommissioned"), 2); assert.equal(wikidataStatus("cancelled"), null); assert.equal(wikidataStatus("", 2011), 2); assert.equal(wikidataStatus("", 0), null);
  assert.deepEqual(wktPoint("Point(6.5 46.5)"), [46.5, 6.5]); assert.equal(wktPoint(""), null); assert.equal(yearOf("1982-01-01T00:00:00Z"), 1982); assert.equal(yearOf(""), 0);
  assert.equal(median([3, 1, 2]), 2); assert.equal(mode(["a", "b", "b", ""]), "b");
});
test("data files: small, well formed, plausible totals", () => {
  const files = ["plants-us", "world", "world-wind", "world-solar", "wind-us", "solar-us", "nuclear"];
  for (const f of files) {
    const n = "energy-" + f + ".json", size = fs.statSync(new URL("../public/data/static/" + n, import.meta.url)).size, d = data(n);
    assert.ok(size < 3e6, n + " is " + size + " bytes");
    assert.ok(d.rows.length > 100 && d.credit && d.fields.length === d.rows[0].length, n);
    for (const r of d.rows) { assert.ok(r[1] >= -90 && r[1] <= 90 && r[2] >= -180 && r[2] <= 180 && r[3] > 0 || n === "energy-nuclear.json", n + " " + r[0]); }
  }
  // US plants add up: about 1.3 TW of operating capacity (nameplate)
  const us = data("energy-plants-us.json"), tot = us.rows.reduce((s, r) => s + r[3], 0);
  assert.ok(tot > 1.1e6 && tot < 1.6e6, "US total " + tot);
  // parsers
  const rows = L.PARSE.plants(us, "x"); assert.equal(rows.length, us.rows.length); assert.equal(rows[0].ll.length, 2); assert.ok(rows.every((r) => r.k >= 0 && r.k < FUELS.length));
  const w = L.PARSE.windUS(data("energy-wind-us.json"), "x"); assert.ok(w.every((r) => r.k === 5 && r.extra.length === 4));
  const s = L.PARSE.solarUS(data("energy-solar-us.json"), "x"); assert.ok(s.every((r) => r.k === 6));
  const nuc = data("energy-nuclear.json"), n = L.PARSE.nuclear(nuc, "x"), c = [0, 0, 0]; n.forEach((r) => c[r.k]++);
  assert.ok(c[0] > 150 && c[1] > 5 && c[2] > 30, "status counts " + c);
  assert.equal(n.filter((r) => r.country === "United States" && r.k === 0).length > 50, true);
});
test("dedupe, country chips, year and setting filters", () => {
  const mk = (name, ll, extra, o) => Object.assign({ name, ll, mw: 800, k: 5, year: 2025, country: "United States", extra: extra || [] }, o);
  const a = mk("Vineyard Wind", [-70.44, 41.05], [["Turbines", "33"]]), b = mk("Vineyard Wind", [-70.5, 41.1], [["Turbines", "1"]]), c = mk("Vineyard Wind", [10, 50], [], { country: "Germany" });
  const out = L.dedupe([a, b, c]); assert.equal(out.length, 2); assert.equal(a.extra[0][1], "34");
  assert.deepEqual(L.topCountries([a, c, mk("x", [0, 0], [], { country: "Japan" })], 2).length, 2);
  assert.equal(L.passes({ k: 1, mw: 5, country: "Japan", year: 0 }, { country: "Japan" }), true);
  assert.equal(L.passes({ k: 1, mw: 5, country: "Japan", year: 0 }, { yr: [1990, 2000] }), false);
  assert.equal(L.passes({ k: 1, mw: 5, country: "Japan", year: 1995 }, { yr: [1990, 2000] }), true);
  assert.equal(L.passes({ k: 1, mw: 5, off: 1 }, { set: "on" }), false); assert.equal(L.passes({ k: 1, mw: 5, off: 1 }, { set: "off" }), true);
});
