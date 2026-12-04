// Speed cameras, red-light cameras and license plate cameras (ALPR / ANPR) from OpenStreetMap, as 10-degree cell files the browser loads for the area on screen,
// and the camera counts of the cities that have their own page.
//   node pipeline/cameras/build-cameras.mjs --out cameras-out [--upload] [--snapshot src/cameras-cities.json]
//   node pipeline/cameras/build-cameras.mjs --out cameras-out --raw <folder>     read (and, when missing, save) the Overpass answers in that folder instead of asking again
// Runs weekly in .github/workflows/cameras.yml.
//
// Data: (c) OpenStreetMap contributors, ODbL (https://www.openstreetmap.org/copyright). The data is community-mapped and incomplete; the pages say so.
// Source: the Overpass API, FOUR global requests one minute apart (usage policy: https://wiki.openstreetmap.org/wiki/Overpass_API#Public_Overpass_API_instances):
//   speed      highway=speed_camera, and man_made=surveillance with enforcement=maxspeed | average_speed | traffic_signals
//   plates     surveillance:type=ALPR (what DeFlock.me contributors map) or ANPR
//   relations  relations type=enforcement (the speed or red-light rule) ...
//   devices    ... and their device members (the camera nodes), which are not always tagged as cameras themselves
// A polite User-Agent without personal data, a wait and a retry with a longer wait on 429 / 5xx / timeouts, and a second public server when the first stays busy.
// Exit 3 (nothing published) when an answer is far smaller than expected, so a bad run never replaces good data.
//
// Output (same for both layers, in <out>/speed/ and <out>/plates/):
//   manifest.json  { v, t, n, cell: 10, cells: ["x_y", ...], by: {...counts by kind} }
//   cells/<x>_<y>.json   rows, see pipeline/cameras/lib.mjs
//   <out>/cities.json    the cities that have a page (also written to --snapshot, which build-pages.mjs reads: src/cameras-cities.json)
// R2 keys: cams/speed/... and cams/plates/... (served at /data/cams/speed/... and /data/cams/plates/..., the prefix "cams" is already a Worker route).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { QUERIES, parseCsv, speedRows, plateRows, relationInfo, groupCells, CELL, countByPlace, thinPlaces, slugify, regionCode } from "./lib.mjs";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true); };
const OUT = path.resolve(arg("out", "cameras-out"));
const RAW = arg("raw", "") && path.resolve(arg("raw"));
const SNAP = arg("snapshot", "") && path.resolve(arg("snapshot"));
const UPLOAD = process.argv.includes("--upload");
const MIN = { speed: Number(process.env.CAMERAS_MIN_SPEED) || 20000, plates: Number(process.env.CAMERAS_MIN_PLATES) || 5000 };   // a smaller answer is a failed run
const UA = "Earthdar (https://earthdar.com)";
const SERVERS = ["https://overpass-api.de/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter"];
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../..");

async function overpass(name, query) {
  if (RAW) { const f = path.join(RAW, name + ".txt"); if (fs.existsSync(f)) { console.log(name + ": from " + f); return fs.readFileSync(f, "utf8"); } }
  let wait = 30000, last = "";
  for (let attempt = 0; attempt < 10; attempt++) {
    const server = SERVERS[attempt % SERVERS.length];
    try {
      const t0 = Date.now();
      const r = await fetch(server, { method: "POST", headers: { "user-agent": UA, "content-type": "application/x-www-form-urlencoded", accept: "*/*" }, body: "data=" + encodeURIComponent(query), signal: AbortSignal.timeout(20 * 60 * 1000) });
      const text = await r.text();
      if (r.ok && !/<remark>.*(runtime error|timed out)|^\s*<\?xml|<html/i.test(text.slice(0, 600))) {
        console.log(name + ": " + (text.length / 1e6).toFixed(1) + " MB in " + Math.round((Date.now() - t0) / 1000) + " s from " + new URL(server).host);
        if (RAW) { fs.mkdirSync(RAW, { recursive: true }); fs.writeFileSync(path.join(RAW, name + ".txt"), text); }
        return text;
      }
      last = "HTTP " + r.status + " " + text.replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").slice(0, 160);
    } catch (e) { last = e.message; }
    console.log(name + ": attempt " + (attempt + 1) + " failed (" + last + "), waiting " + Math.round(wait / 1000) + " s");
    await sleep(wait); wait = Math.min(wait * 2, 10 * 60 * 1000);
  }
  throw new Error(name + ": Overpass kept failing: " + last);
}

const t0 = Date.now();
const texts = {};
for (const [name, q] of Object.entries(QUERIES)) {
  const cached = RAW && fs.existsSync(path.join(RAW, name + ".txt"));
  texts[name] = await overpass(name, q);
  if (!cached) await sleep(60000);   // one request a minute at most
}
const rel = relationInfo(JSON.parse(texts.relations));
const speed = speedRows(parseCsv(texts.speed), rel, parseCsv(texts.devices));
const plates = plateRows(parseCsv(texts.plates));
const by = (rows, i, v) => rows.filter((r) => r[i] === v).length;
const bySpeed = { speed: by(speed, 2, "s"), average: by(speed, 2, "a"), red: by(speed, 2, "r") };
const flock = by(plates, 3, "Flock Safety");
console.log("speed cameras " + bySpeed.speed + ", average speed " + bySpeed.average + ", red light " + bySpeed.red + " (" + rel.size + " enforcement devices); plate readers " + plates.length + " (" + flock + " Flock Safety)");
if (speed.length < MIN.speed || plates.length < MIN.plates) { console.error("answers too small (" + speed.length + " < " + MIN.speed + " or " + plates.length + " < " + MIN.plates + "): nothing published"); process.exit(3); }

const now = new Date().toISOString().replace(/\.\d+Z$/, "Z");
const files = new Map();   // R2 key -> { file, cache }
function write(kind, rows, extra) {
  const g = groupCells(rows, CELL), dir = path.join(OUT, kind);
  fs.rmSync(dir, { recursive: true, force: true });
  fs.mkdirSync(path.join(dir, "cells"), { recursive: true });
  let big = 0;
  for (const [k, list] of g) { const s = JSON.stringify(list); big = Math.max(big, s.length); fs.writeFileSync(path.join(dir, "cells", k + ".json"), s); files.set("cams/" + kind + "/cells/" + k + ".json", { file: path.join(dir, "cells", k + ".json"), cache: "public, max-age=86400" }); }
  const man = { v: 1, t: now, n: rows.length, cell: CELL, cells: [...g.keys()], by: extra };
  fs.writeFileSync(path.join(dir, "manifest.json"), JSON.stringify(man));
  files.set("cams/" + kind + "/manifest.json", { file: path.join(dir, "manifest.json"), cache: "public, max-age=3600" });
  const total = [...g.values()].reduce((a, l) => a + JSON.stringify(l).length, 0);
  console.log(kind + ": " + rows.length + " rows in " + g.size + " cells, " + (total / 1e6).toFixed(1) + " MB, biggest cell " + (big / 1e6).toFixed(2) + " MB");
}
write("speed", speed, bySpeed);
write("plates", plates, { flock });

// ------------------------------------------------------------------------------------------------ the cities that have a page
{
  const P = JSON.parse(fs.readFileSync(path.join(root, "pipeline/extremes/places.json"), "utf8"));
  const ccOf = {}; for (const [cc, name] of Object.entries(P.codes)) ccOf[name] = cc;
  const NAMES = { "United States": "United States", "Russian Federation": "Russia" };
  let places = P.places.filter((p) => p[5] >= 15000).sort((a, b) => b[5] - a[5]).map((p) => {
    const country = P.countries[p[1]], region = p[2] >= 0 ? P.regions[p[2]] : "", cc = ccOf[country] || "";
    return { name: p[0], cc, country: NAMES[country] || country, region, code: regionCode(cc, region), lat: p[3], lon: p[4], pop: p[5] };
  });
  places = thinPlaces(places, 12);
  const counted = countByPlace(places, { s: speed.filter((r) => r[2] === "s"), a: speed.filter((r) => r[2] === "a"), r: speed.filter((r) => r[2] === "r"), p: plates, f: plates.filter((r) => r[3] === "Flock Safety") });
  const sp = (c) => c.s + c.a + c.r;
  const pickS = counted.filter((c) => sp(c) >= 5).sort((a, b) => sp(b) - sp(a) || b.pop - a.pop).slice(0, 500);
  const pickP = counted.filter((c) => c.p >= 5).sort((a, b) => b.p - a.p || b.pop - a.pop).slice(0, 500);
  const chosen = new Set([...pickS, ...pickP]), used = new Set(), cities = [];
  for (const c of counted) {
    if (!chosen.has(c)) continue;
    const base = slugify(c.name) + (c.code ? "-" + c.code.toLowerCase() : "");
    let slug = base;
    if (used.has(slug)) slug = base + "-" + c.cc.toLowerCase();
    for (let i = 2; used.has(slug); i++) slug = base + "-" + c.cc.toLowerCase() + i;
    used.add(slug);
    cities.push({ slug, name: c.name, cc: c.cc, country: c.country, region: c.region, code: c.code, lat: c.lat, lon: c.lon, pop: c.pop, s: c.s, a: c.a, r: c.r, p: c.p, f: c.f, ks: pickS.includes(c) ? 1 : 0, kp: pickP.includes(c) ? 1 : 0 });
  }
  const snap = { t: now, totals: { speed: bySpeed.speed, average: bySpeed.average, red: bySpeed.red, plates: plates.length, flock }, cities };
  fs.writeFileSync(path.join(OUT, "cities.json"), JSON.stringify(snap));
  if (SNAP) { fs.mkdirSync(path.dirname(SNAP), { recursive: true }); fs.writeFileSync(SNAP, JSON.stringify(snap, null, 0).replace(/\},\{/g, "},\n{") + "\n"); }
  files.set("cams/cities.json", { file: path.join(OUT, "cities.json"), cache: "public, max-age=3600" });
  console.log("cities: " + pickS.length + " speed camera pages, " + pickP.length + " plate camera pages, " + cities.length + " places");
}

if (UPLOAD) {
  const { putR2 } = await import("../lib/r2.mjs");
  const q = [...files].filter(([k]) => !k.endsWith("manifest.json") && k !== "cams/cities.json"), n = q.length;
  await Promise.all(Array.from({ length: 8 }, async () => { while (q.length) { const [k, f] = q.shift(); await putR2(k, fs.readFileSync(f.file), "application/json", f.cache); } }));
  for (const [k, f] of files) if (k.endsWith("manifest.json") || k === "cams/cities.json") await putR2(k, fs.readFileSync(f.file), "application/json", f.cache);   // manifests last: they name the cells
  console.log("uploaded to R2: " + (n + 3) + " files");
}
console.log("done in " + Math.round((Date.now() - t0) / 1000) + " s");
