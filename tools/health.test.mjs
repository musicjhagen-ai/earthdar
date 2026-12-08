// node --test tools/health.test.mjs : the pure functions of public/js/layers/health.js, a sanity check of its two data files, and a smoke run of every layer against a stub map
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reg = [];
const E = { register: (l) => reg.push(l), __test: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, "public/js/layers/health.js"), "utf8"), { window: { Earthdar: E }, document: {}, location: { origin: "http://x" } });
const H = E.__test.health;
const data = (n) => JSON.parse(fs.readFileSync(path.join(root, "public/data/static", n), "utf8"));
const D = data("health.json"), L = data("lyme-counties.json");
const plain = (x) => JSON.parse(JSON.stringify(x));

test("registers the four layers", () => {
  assert.deepEqual(plain(reg.map((l) => l.id)), ["measles-map", "flu-activity", "wastewater-virus", "lyme-disease"]);
  assert.ok(reg.every((l) => l.cat === "earth" && l.kind === "overlay" && l.label && l.title));
});
test("classes and legend", () => {
  assert.equal(H.classOf(H.M_BREAKS, 0), 0); assert.equal(H.classOf(H.M_BREAKS, 1), 1); assert.equal(H.classOf(H.M_BREAKS, 9), 1); assert.equal(H.classOf(H.M_BREAKS, 10), 2); assert.equal(H.classOf(H.M_BREAKS, 5000), 5);
  assert.equal(H.classOf(H.L_BREAKS, 0), 0); assert.equal(H.classOf(H.L_BREAKS, 0.1), 1); assert.equal(H.classOf(H.L_BREAKS, 250), 6);
  assert.equal(H.hardGradient(["#111", "#222"]), "linear-gradient(90deg,#111 0%,#111 50%,#222 50%,#222 100%)");
  assert.equal(H.siteLevels([0, 2, 0, 1, 0]), "2 low, 1 high"); assert.equal(H.dayText("2026-12-03"), "Dec 3, 2026"); assert.equal(H.dayText(""), "");
});
test("measles data and view", () => {
  const m = D.measles; assert.equal(Object.keys(m.d).length, 51);
  assert.equal(Object.values(m.d).reduce((a, c) => a + c.v, 0), m.us.residents);
  assert.equal(m.d.NY.v, m.d.NY.nyc + m.d.NY.st);
  const view = H.DEFS["measles-map"].view(D, "2026");
  const e = view.ent({ key: "TX", st: "TX" }); assert.equal(e.v, m.d.TX.v); assert.equal(e.cls, H.classOf(H.M_BREAKS, m.d.TX.v)); assert.ok(e.rows.length >= 3);
  assert.match(view.nat.text, /cases/); assert.equal(H.DEFS["measles-map"].view(D, "2024").ent({ key: "TX" }).v, m.d.TX.y24);
});
test("flu, ARI and wastewater data and views", () => {
  assert.equal(Object.keys(D.ari.d).length, 51);
  for (const k of ["covid", "flu", "rsv"]) {
    const p = D.wastewater.pathogens[k]; assert.ok(Object.keys(p.d).length >= 49); assert.equal(p.cuts.length, 4); assert.deepEqual(plain(p.cuts), plain([...p.cuts].sort((a, b) => a - b)));
    for (const c of Object.values(p.d)) { assert.ok(c.lv >= 0 && c.lv <= 4); assert.equal(c.cats.reduce((a, b) => a + b, 0), c.n); }
    const v = H.DEFS["wastewater-virus"].view(D, k); assert.ok(v.ent({ key: "CA" }).cls >= 0);
  }
  const nd = H.DEFS["wastewater-virus"].view(D, "covid").ent({ key: "ND" }); assert.equal(nd.cls, -1);
  for (const mode of ["flu", "ari"]) { const e = H.DEFS["flu-activity"].view(D, mode).ent({ key: "CA" }); assert.ok(e.cls >= 0 && e.rows.length >= 3); }
});
test("lyme data and view", () => {
  const shapes = data("atlas-us-counties.json").features; assert.ok(shapes.length > 3100);
  const known = new Set(shapes.map((f) => f.properties.f));
  for (const f of Object.keys(L.d)) assert.ok(known.has(f), f + " has no shape");
  assert.equal(Object.values(L.d).reduce((a, x) => a + x[0], 0), L.mapped);
  const v = H.DEFS["lyme-disease"].view(L);
  assert.equal(v.ent({ key: "36103", st: "NY" }).v, L.d["36103"][0]);
  assert.equal(v.ent({ key: "01001", st: "AL" }).cls, 0); assert.equal(v.ent({ key: "09001", st: "CT" }).cls, -1);
});
test("every layer runs against a stub map", async () => {
  const files = { "/data/static/health.json": D, "/data/static/lyme-counties.json": L, "/data/static/atlas-us-states.json": data("atlas-us-states.json"), "/data/static/atlas-us-counties.json": data("atlas-us-counties.json") };
  for (const lay of reg) {
    const src = {}, lyr = {}, vis = {}; let items = [], detail = null, legend = null, readout = "";
    const map = { getSource: (i) => src[i] && { setData: (d) => { src[i].d = d; } }, addSource: (i) => { src[i] = {}; }, addLayer: (l) => { lyr[l.id] = l; }, getLayer: (i) => lyr[i], setLayoutProperty: (i, k, v) => { vis[i] = v; }, on() {}, off() {}, getCanvas: () => ({ addEventListener() {}, removeEventListener() {} }), queryRenderedFeatures: () => [], setFeatureState() {} };
    const bar = { readout: (t) => { readout = t; }, remove() {} };
    let click;
    const ctx = { map, state: {}, isOn: () => true, getJSON: async (u) => files[u], firstSymbol: () => undefined, store: { get: () => null, set() {} }, panel: { close() {} },
      setItems: (it) => { items = it; }, filters: () => bar, legend: (spec) => (legend = { spec, update: (s) => { legend.spec = s; }, remove() {} }), pointer: (id, fn) => { click = fn; return () => {}; }, detail: (d) => { detail = d; } };
    await lay.on(ctx);
    const feats = src[lay.id].d.features; assert.ok(feats.length > 50, lay.id);
    assert.ok(feats.every((f) => /^#/.test(f.properties.c)), lay.id + " colors");
    assert.ok(items.length > 20 && items.every((i) => i.title && i.sub != null && i.badge), lay.id + " items");
    assert.ok(legend.spec.grad.includes("linear-gradient") && readout, lay.id + " legend");
    const it = items.find((i) => !i.nat); const dd = it.detail(); assert.ok(dd.title && dd.rows.some((r) => r[0] === "As of") && dd.rows.some((r) => r[0] === "Source"), lay.id + " detail");
    click({ features: [{ properties: { k: feats[5].properties.k } }], lngLat: { lng: -90, lat: 40 } }); assert.ok(detail && detail.title, lay.id + " click");
    lay.off(ctx);
  }
});
