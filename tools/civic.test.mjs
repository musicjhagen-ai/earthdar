// node --test tools/civic.test.mjs : the pure functions of public/js/layers/civic.js and a sanity check of its three data files
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const reg = [];
const E = { register: (l) => reg.push(l), __test: {} };
vm.runInNewContext(fs.readFileSync(path.join(root, "public/js/layers/civic.js"), "utf8"), { window: { Earthdar: E }, document: {}, location: { search: "" } });
const C = E.__test.civic;
const plain = (x) => JSON.parse(JSON.stringify(x));
const data = (n) => JSON.parse(fs.readFileSync(path.join(root, "public/data/static", n), "utf8"));

test("registers the three layers", () => {
  assert.deepEqual(plain(reg.map((l) => l.id)), ["congress-districts", "zip-codes", "area-codes"]);
  assert.ok(reg.every((l) => l.cat === "earth" && l.label && l.title && l.kind));
});
test("party and seat labels", () => {
  assert.equal(C.partyName("D"), "Democratic"); assert.equal(C.partyName(""), "Vacant"); assert.equal(C.partyColor(""), "#9aa0a6");
  assert.equal(C.seatLabel("CA", 12, 0, 0), "CA-12"); assert.equal(C.seatLabel("AK", 0, 1, 0), "AK-AL"); assert.equal(C.seatLabel("DC", 0, 1, 1), "DC-Del");
  assert.equal(C.seatName("AK", 0, 1, 0), "Alaska (at large)"); assert.equal(C.seatName("TX", 23, 0, 0), "Texas 23");
  assert.deepEqual(plain(C.partyCounts([{ p: "D" }, { p: "R" }, { p: "R" }, { p: "" }, { p: "I" }])), { D: 1, R: 2, I: 1, V: 1, total: 5 });
  assert.ok(C.partyKeep("all", "") && C.partyKeep("O", "") && C.partyKeep("O", "I") && !C.partyKeep("O", "D") && C.partyKeep("R", "R") && !C.partyKeep("R", "D"));
});
test("congress data: 435 voting seats, members, party split", () => {
  const d = data("congress-districts.json"), f = d.features.map((x) => x.properties);
  const voting = f.filter((p) => !p.dl);
  assert.equal(voting.length, 435); assert.equal(d.features.length, 437);
  assert.equal(new Set(f.map((p) => p.s + "-" + p.d)).size, 437);
  const c = C.partyCounts(f); assert.equal(c.total, 437);
  assert.ok(c.R > 200 && c.D > 200 && c.V <= 10);
  assert.equal(f.filter((p) => p.s === "CA").length, 52); assert.equal(f.filter((p) => p.s === "TX").length, 38);
  assert.equal(Object.keys(d.senate).length, 50); assert.ok(d.senate.CA.length === 2);
  for (const x of d.features) assert.ok(["Polygon", "MultiPolygon"].includes(x.geometry.type));
});
test("zip data and search", () => {
  const Z = data("zip-codes.json");
  assert.ok(Z.rows.length > 33000);
  const r = Z.rows.find((x) => x[0] === "90210"); assert.equal(Z.counties[r[5]][1], "CA"); assert.ok(r[3] > 10000);
  assert.equal(C.zipSearch(Z, "9021", 5)[0][0], "90210");
  assert.equal(C.zipSearch(Z, "10001", 5).length, 1);
  const ny = C.zipSearch(Z, "new york, ny", 10); assert.ok(ny.length && ny.every((x) => Z.counties[x[5]][1] === "NY"));
  const sp = C.zipSearch(Z, "springfield il", 5); assert.ok(sp.length && Z.cities[sp[0][4]] === "Springfield");
  assert.equal(C.zipSearch(Z, "", 5).length, 0); assert.equal(C.zipSearch(Z, "zzzzzz", 5).length, 0);
  for (const x of Z.rows) assert.ok(x[1] > -20 && x[1] < 72 && x[2] > -180 && x[2] < 180);
});
test("area code data and search", () => {
  const A = data("area-codes.json");
  assert.ok(A.codes.length > 300);
  assert.deepEqual(plain(C.areaSearch(A.codes, "212", 5).map((a) => a.c)), ["212"]);
  assert.ok(C.areaSearch(A.codes, "21", 10).every((a) => a.c.startsWith("21")));
  const ca = C.areaSearch(A.codes, "california", 100); assert.ok(ca.length > 20 && ca.every((a) => a.st.includes("CA")));
  assert.ok(C.areaSearch(A.codes, "ny", 100).some((a) => a.c === "718"));
  assert.ok(A.codes.every((a) => /^[2-9]\d\d$/.test(a.c) && a.st.length && a.pts.length === a.n));
  assert.ok(!A.codes.some((a) => ["800", "888", "911"].includes(a.c)));
  assert.equal(C.acColor(0), C.acColor(10));
});
