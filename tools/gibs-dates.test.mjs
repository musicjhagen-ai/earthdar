// node --test tools/gibs-dates.test.mjs : the date stepping of the NASA GIBS daily layers (public/js/layers/gibs.js)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
// the layer file is a plain browser script that hands its pure helpers to `module.exports` when it finds one
const mod = { exports: {} };
vm.runInNewContext(fs.readFileSync(new URL("../public/js/layers/gibs.js", import.meta.url), "utf8"), { module: mod, Date, Image: function () {} });
const { findNewest, frameDates, searchDepth } = mod.exports;

const days = (n) => Array.from({ length: n }, (_, i) => i);   // 0 = oldest ... n-1 = newest

test("the newest day answers: one request only", async () => {
  const asked = [];
  const at = await findNewest(days(10), async (d) => { asked.push(d); return true; }, 5);
  assert.equal(at, 9); assert.deepEqual(asked, [9]);
});
test("steps back to the newest day that answers", async () => {
  const at = await findNewest(days(20), async (d) => d <= 14, 10);
  assert.equal(at, 14);
});
test("does not look further back than the depth", async () => {
  const at = await findNewest(days(20), async (d) => d <= 5, 6);   // newest 19, looks at 19..13
  assert.equal(at, -1);
  assert.equal(await findNewest(days(20), async (d) => d <= 13, 6), 13);
});
test("a probe that throws counts as no", async () => {
  const at = await findNewest(days(5), async (d) => { if (d > 2) throw new Error("x"); return true; }, 4);
  assert.equal(at, 2);
});
test("depth larger than the list, an empty list", async () => {
  assert.equal(await findNewest(days(3), async (d) => d === 0, 50), 0);
  assert.equal(await findNewest([], async () => true, 5), -1);
});
test("frameDates keeps `count` frames ending at the answer", () => {
  assert.deepEqual(frameDates(days(20), 14, 5), [10, 11, 12, 13, 14]);
  assert.deepEqual(frameDates(days(20), 2, 5), [0, 1, 2]);
  assert.deepEqual(frameDates(days(8), -1, 5), [3, 4, 5, 6, 7]);   // nothing answered: the list as it was
});
test("searchDepth defaults to 3 and is capped", () => {
  assert.equal(searchDepth({}), 3); assert.equal(searchDepth({ depth: 16 }), 16); assert.equal(searchDepth({ depth: 500 }), 40); assert.equal(searchDepth({ depth: 0 }), 0);
});
