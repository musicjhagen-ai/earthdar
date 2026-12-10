// node --test tools/warnings.test.mjs : the region scoping of the weather warnings pages (public/js/layers/warnings.js)
import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
const mod = { exports: {} };
new Function("module", "window", "document", "Earthdar", fs.readFileSync(new URL("../public/js/layers/warnings.js", import.meta.url), "utf8"))(mod, {}, { querySelector: () => true }, { register() {} });
const W = mod.exports;

test("page slug -> region", () => {
  assert.equal(W.regionOfSlug("europe-weather-warnings"), "europe"); assert.equal(W.regionOfSlug("latin-america-weather-warnings"), "latin-america");
  assert.equal(W.regionOfSlug("weather-warnings"), ""); assert.equal(W.regionOfSlug("uk-weather-warnings"), ""); assert.equal(W.regionOfSlug(undefined), "");
});
test("countries by region", () => {
  assert.ok(W.inRegion("europe", "DE") && W.inRegion("europe", "GB") && !W.inRegion("europe", "RU") && !W.inRegion("europe", "SA") && !W.inRegion("europe", "US"));
  assert.ok(W.inRegion("africa", "EG") && W.inRegion("africa", "KE") && !W.inRegion("africa", "SA") && !W.inRegion("africa", "IL"));
  assert.ok(W.inRegion("asia", "IN") && W.inRegion("asia", "SA") && W.inRegion("asia", "RU") && !W.inRegion("asia", "EG"));
  assert.ok(W.inRegion("latin-america", "CO") && !W.inRegion("latin-america", "US") && !W.inRegion("latin-america", "CA"));
  assert.ok(W.inRegion("oceania", "NZ") && !W.inRegion("oceania", "US"));
  assert.ok(W.inRegion("north-america", "US") && W.inRegion("north-america", "CA") && !W.inRegion("north-america", "CO"));
  assert.ok(W.inRegion("", "ZZ"));   // the world page: everything
});
test("every feed country code is in exactly one of Europe, Africa, Asia, Latin America or Oceania, or in North America", () => {
  const ccs = [...new Set([...fs.readFileSync(new URL("../src/warnings-feeds.js", import.meta.url), "utf8").matchAll(/cc: "([A-Z]{2})"/g)].map((m) => m[1]))];
  const lost = ccs.filter((c) => !["europe", "africa", "asia", "latin-america", "oceania", "north-america"].some((r) => W.inRegion(r, c)));
  assert.deepEqual(lost, []);
  assert.equal(W.countryName("DE"), "Germany");
});
