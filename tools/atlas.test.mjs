// node --test tools/atlas.test.mjs : the filters of the atlas layers (public/js/layers/atlas.js) against a stub map: a continent page opens on its continent, region and population groups narrow the map and the list
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reg = [];
const E = { register: (l) => reg.push(l) };
vm.runInNewContext(fs.readFileSync(path.join(root, "public/js/layers/atlas.js"), "utf8"), { window: { Earthdar: E } });
const data = (n) => JSON.parse(fs.readFileSync(path.join(root, "public/data/static", n), "utf8"));

async function run(id, params) {
  const lay = reg.find((l) => l.id === id), files = { "/data/static/atlas-countries.json": data("atlas-countries.json"), "/data/static/atlas-us-states.json": data("atlas-us-states.json") };
  const src = {}, lyr = {}, filt = {}; let items = [], groups = [], bars = 0;
  const map = { getSource: (i) => src[i] && { setData: (d) => { src[i].d = d; } }, addSource: (i) => { src[i] = {}; }, addLayer: (l) => { lyr[l.id] = l; }, getLayer: (i) => lyr[i], setLayoutProperty() {}, setFilter: (i, f) => { filt[i] = f; }, on() {}, off() {}, getCanvas: () => ({ addEventListener() {}, removeEventListener() {} }), queryRenderedFeatures: () => [], setFeatureState() {} };
  const ctx = { map, params: params || {}, state: {}, isOn: () => true, getJSON: async (u) => files[u], firstSymbol: () => undefined, store: { get: (k, d) => d, set() {} }, panel: { close() {} },
    setItems: (it) => { items = it; }, filters: (g) => { groups = g; bars++; return { remove() {} }; }, pointer: () => () => {}, detail() {} };
  await lay.on(ctx);
  return { items: () => items, groups: () => groups, filt, ctx, lay };
}

test("countries: all by default, a page opens on its continent", async () => {
  const all = await run("countries");
  assert.ok(all.items().length > 230); assert.equal(all.groups().map((g) => g.key).join(),  ["f", "pop"].join());
  const eu = await run("countries", { continent: "Europe" });
  assert.equal(eu.items().length, 50); assert.ok(eu.items().every((i) => i.p.ct === "Europe"));
  assert.equal(eu.groups().map((g) => g.key).join(),  ["f", "rg", "pop"].join()); assert.equal(eu.groups()[0].value, "Europe");
  assert.ok(eu.items()[0].sub.includes("Europe"));
  assert.ok(eu.filt["countries-fill"]);
});
test("countries: region and population narrow the list", async () => {
  const eu = await run("countries", { continent: "Europe" });
  eu.groups()[1].onChange("Northern Europe");
  assert.ok(eu.items().length > 5 && eu.items().length < 30 && eu.items().every((i) => i.p.rg === "Northern Europe"));
  eu.groups()[0].onChange("Asia");   // the region group is rebuilt for Asia and its choice cleared
  assert.ok(eu.items().every((i) => i.p.ct === "Asia"));
  const g = eu.groups(); assert.equal(g.map((x) => x.key).join(),  ["f", "rg", "pop"].join());
  g[2].onChange("100m"); assert.ok(eu.items().length >= 2 && eu.items().every((i) => i.p.pop >= 1e8));
});
test("us-states: Census region group", async () => {
  const st = await run("us-states");
  assert.equal(st.groups().map((g) => g.key).join(),  ["rgn"].join());
  st.groups()[0].onChange("Northeast"); assert.equal(st.items().length, 9);
  st.groups()[0].onChange("all"); assert.equal(st.items().length, 51);
});
