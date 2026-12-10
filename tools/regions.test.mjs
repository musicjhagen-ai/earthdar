// node --test tools/regions.test.mjs : the Canada alert type of public/js/layers/regions.js
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const mod = { exports: {} };
new Function("module", "window", "Earthdar", fs.readFileSync(new URL("../public/js/layers/regions.js", import.meta.url), "utf8"))(mod, {}, { register() {} });
test("Canada alert types", () => {
  const c = mod.exports.caType;
  assert.equal(c("tornado warning"), "storm"); assert.equal(c("snowfall warning"), "winter"); assert.equal(c("extreme cold warning"), "winter"); assert.equal(c("heat warning"), "heat");
  assert.equal(c("wind warning"), "wind"); assert.equal(c("rainfall warning"), "rain"); assert.equal(c("fog advisory"), "fog"); assert.equal(c("special weather statement"), "other"); assert.equal(c("freezing rain warning"), "winter");
});
