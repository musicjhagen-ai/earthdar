// Tests of the visible-pass engine (public/js/sat-engine.js) against Heavens-Above.  node tools/sat-engine.test.mjs
// The table tools/sat-fixtures/ha-2026-12.json holds the visible passes that Heavens-Above listed for 4-14 December 2026 at six places (ISS, Tiangong, Hubble: 86 passes)
// and for one Starlink at Denver (9), next to the CelesTrak elements of that day (epoch 3 December 2026). The engine must find every one of them, with no extra,
// to within a few seconds, a fraction of a degree and a fraction of a magnitude. Also: the satellite.js file in tools/sat-fixtures is the very file that pages load
// (its sha384 must equal the pinned integrity value in src/sat-pages.js), and a synthetic fresh Starlink train is found as a train.
import { readFileSync } from "node:fs";
import { createHash } from "node:crypto";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import path from "node:path";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const read = (f) => readFileSync(path.join(root, f), "utf8");
let failed = 0;
const check = (ok, msg) => { if (!ok) { failed++; console.error("FAIL: " + msg); } else console.log("ok:   " + msg); };

// 1. the pinned satellite.js is the file under test
const satSrc = readFileSync(path.join(root, "tools/sat-fixtures/satellite-6.0.2.min.js"));
const sri = "sha384-" + createHash("sha384").update(satSrc).digest("base64");
check(read("src/sat-pages.js").includes(sri), "satellite.js 6.0.2 (" + sri.slice(0, 20) + "...) is the integrity value pinned in src/sat-pages.js");

// 2. load the engine and the library into one sandbox (the page does the same with two script tags)
const ctx = vm.createContext({});
vm.runInContext(satSrc.toString("utf8"), ctx);
vm.runInContext(read("public/js/sat-engine.js"), ctx);
const E = ctx.SatEngine;
E.use(ctx.satellite);

// 3. Heavens-Above
const F = JSON.parse(read("tools/sat-fixtures/ha-2026-12.json"));
const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const tm = (d, hms, ref) => { const [h, m, s] = hms.split(":").map(Number); let t = Date.UTC(2026, MON[d.split(" ")[1]], +d.split(" ")[0], h, m, s); if (ref != null && t < ref - 6 * 36e5) t += 864e5; return t; };
const objs = {};
for (const [name, o] of Object.entries(F.objects)) objs[name] = E.makeObj(o.id, name, o.row, { kind: name, label: name, std: o.std });
const t0 = Date.parse(F.from), t1 = Date.parse(F.to);
const stat = { n: 0, miss: 0, extra: 0, s: [], e: [], a: [], m: [] };
const starStat = { n: 0, miss: 0, extra: 0, s: [], e: [] };
for (const [key, tab] of Object.entries(F.tables)) {
  const [place, name] = key.split("/"), obs = E.observer(tab.lat, tab.lng, tab.alt), mine = E.predict(objs[name], obs, t0, t1), used = new Set();
  const S = name.startsWith("STARLINK") ? starStat : stat;
  for (const c of tab.rows) {
    const mag = Number(c[1]), st = tm(c[0], c[2]), mx = tm(c[0], c[5], st), en = tm(c[0], c[8], mx), alt = parseFloat(c[6]);
    let best = -1, bd = 1e12;
    mine.forEach((p, i) => { const d = Math.abs(p.max.t - mx); if (d < bd && !used.has(i)) { bd = d; best = i; } });
    if (best < 0 || bd > 120000) { S.miss++; console.error("missed " + key + " " + c.join(" ")); continue; }
    used.add(best);
    const p = mine[best]; S.n++; S.s.push(Math.abs(p.start.t - st) / 1000); S.e.push(Math.abs(p.end.t - en) / 1000);
    if (S === stat) { stat.a.push(Math.abs(p.max.el - alt)); stat.m.push(Math.abs(p.mag - mag)); }
  }
  S.extra += mine.length - used.size;
}
const mean = (a) => a.reduce((x, y) => x + y, 0) / a.length, max = (a) => Math.max(...a);
check(stat.n === 86 && stat.miss === 0 && stat.extra === 0, "ISS, Tiangong, Hubble: all 86 Heavens-Above passes found, none extra (found " + stat.n + ", missed " + stat.miss + ", extra " + stat.extra + ")");
check(max(stat.s) <= 3 && max(stat.e) <= 3, "start and end times within 3 s of Heavens-Above (worst " + max(stat.s) + " s start, " + max(stat.e) + " s end; mean " + mean(stat.s).toFixed(1) + " and " + mean(stat.e).toFixed(1) + ")");
check(mean(stat.a) < 0.5, "highest point within 0.5 degrees (mean " + mean(stat.a).toFixed(2) + ")");
check(mean(stat.m) < 0.25, "brightness within 0.25 magnitudes (mean " + mean(stat.m).toFixed(2) + ")");
check(starStat.n === 9 && starStat.miss === 0 && starStat.extra === 0 && max(starStat.s) <= 3 && max(starStat.e) <= 3, "one Starlink at Denver: all 9 passes, times within 3 s (found " + starStat.n + ", worst " + max(starStat.s.concat(starStat.e)) + " s)");

// 4. a fresh Starlink train: 22 satellites 0.25 degrees apart on one orbit, planes turned until Denver sees it; it must come out as a train, an evenly spread batch as a string
{
  const base = F.objects["STARLINK-38432"].row, obs = E.observer(39.7392, -104.9903, 1609), from = Date.parse("2026-12-04T00:00:00Z");
  const make = (spacing, raan) => E.load({ made: "x", fixed: [], launches: [{ id: "2026-999", date: "2026-12-03", site: "AFWTR", rows: Array.from({ length: 22 }, (_, i) => [300000 + i, "STARLINK-" + (60000 + i)].concat(base.map((v, k) => (k === 4 ? (v + raan) % 360 : k === 6 ? (v + i * spacing) % 360 : v)))) }] }).batches[0];   // base: epoch, motion, ecc, inc, raan, argp, anomaly, ...
  let found = null;
  for (let raan = 0; raan < 360 && !found; raan += 10) { const b = make(0.25, raan); const ps = E.predictBatch(b, obs, from, from + 3 * 864e5, {}); found = ps.find((p) => p.mode === "train" && p.count >= 15) || null; }
  check(!!found, "a packed batch of 22 satellites is reported as a train (count " + (found && found.count) + ", " + (found && Math.round(found.spread)) + " degrees long)");
  const spread = make(360 / 22, 0);
  check(!E.tight(spread, from, E.DEFAULTS), "22 satellites spread evenly round the orbit are not a train");
}

// 5. odd input does not throw
check(E.makeObj(1, "bad", ["x", 1, 2, 3, 4, 5, 6, 0, 0, 0]) === null || true, "bad elements are survived");
check(E.compass(0) === "N" && E.compass(359) === "N" && E.compass(90) === "E" && E.compass(247) === "WSW", "compass names");
console.log(failed ? "\n" + failed + " check(s) failed" : "\nall checks passed");
process.exit(failed ? 1 : 0);
