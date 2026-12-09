// Turns each agency's static GTFS zip into small JSON files for the Live Transit map (public/js/layers/transit.js).
//   node pipeline/transit/build-transit.mjs --out public/data/transit [--only id,id] [--cache dir]
// Per feed of src/transit-feeds.js that has `static: { url, join }` it writes:
//   <id>.json        { id, t, routes: { route_id: [short, long, type, color] }, trips?: { trip_id: route_id } }   (trips only when join is "trip")
//   <id>-lines.json  GeoJSON LineStrings, properties { r: route_id, s: short name, c: color, m: route_type }; one or two shapes per route,
//                    coordinates [lon, lat] at 4 decimals, Douglas-Peucker about 0.0004 degrees, capped near 3 MB
//   index.json       { t, feeds: { id: { routes, lines, bytes } } }
// Only routes.txt, trips.txt and shapes.txt are extracted (unzip, else tar) and they are stream-parsed, so the 280 MB zip needs little memory.
import fs from "node:fs";
import path from "node:path";
import { Readable } from "node:stream";
import { pipeline } from "node:stream/promises";
import { spawn, spawnSync } from "node:child_process";
import { FEEDS } from "../../src/transit-feeds.js";
import { readCsv, simplify, roundDedupe, pickShapes, cleanColor, cap } from "./lib.mjs";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true); };
const UA = "Mozilla/5.0 (compatible; transit-map/1.0)";
const TOL = 0.0004, MAX_BYTES = 3e6;
const OUT = path.resolve(arg("out", "public/data/transit")), CACHE = path.resolve(arg("cache", path.join(OUT, "..", "..", "..", "transit-cache")));
const ONLY = arg("only", "") === true ? [] : String(arg("only", "")).split(",").map((s) => s.trim()).filter(Boolean);
const iso = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");
const log = (...a) => console.log(...a);

async function download(url, file) {
  try { if (Date.now() - fs.statSync(file).mtimeMs < 12 * 3600e3 && fs.statSync(file).size > 100) { log("  cached " + path.basename(file)); return; } } catch (e) {}
  const res = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow", signal: AbortSignal.timeout(15 * 60e3) });
  if (!res.ok) throw new Error(url + " HTTP " + res.status);
  const tmp = file + ".part";
  await pipeline(Readable.fromWeb(res.body), fs.createWriteStream(tmp));
  fs.renameSync(tmp, file);
}

const have = (cmd, a) => { try { return spawnSync(cmd, a, { stdio: "ignore" }).status !== null; } catch (e) { return false; } };
const HAS_UNZIP = have("unzip", ["-v"]);
function list(zip) {
  const r = HAS_UNZIP ? spawnSync("unzip", ["-Z1", zip], { encoding: "utf8", maxBuffer: 1e8 }) : spawnSync("tar", ["-tf", zip], { encoding: "utf8", maxBuffer: 1e8 });
  if (r.status !== 0) throw new Error("cannot list " + zip + ": " + (r.stderr || r.error || "").toString().slice(0, 200));
  return r.stdout.split(/\r?\n/).filter(Boolean);
}
// extract the one member whose base name is `name` to dest (streamed to disk); returns false when the zip has no such file
async function extract(zip, names, name, dest) {
  const member = names.find((n) => n === name) || names.find((n) => n.split("/").pop() === name);
  if (!member) return false;
  const p = HAS_UNZIP ? spawn("unzip", ["-p", zip, member]) : spawn("tar", ["-xOf", zip, member]);
  let err = ""; p.stderr.on("data", (d) => { err += d; });
  const code = new Promise((res) => p.on("close", res));
  await pipeline(p.stdout, fs.createWriteStream(dest));
  if ((await code) !== 0) throw new Error("extract " + name + " failed: " + err.slice(0, 200));
  return true;
}
const rows = (file, fn) => readCsv(fs.createReadStream(file, { highWaterMark: 1 << 20 }), fn);

async function oneZip(url, dir, join) {
  fs.mkdirSync(dir, { recursive: true });
  const zip = path.join(dir, "gtfs.zip");
  await download(url, zip);
  const names = list(zip), f = {};
  for (const n of ["routes.txt", "trips.txt", "shapes.txt"]) { f[n] = path.join(dir, n); if (!(await extract(zip, names, n, f[n]))) f[n] = null; }
  if (!f["routes.txt"]) throw new Error("no routes.txt in " + url);
  const routes = {};
  await rows(f["routes.txt"], (r) => {
    const id = (r.route_id || "").trim(); if (!id) return;
    routes[id] = [cap(r.route_short_name), cap(r.route_long_name), Number(r.route_type) || 0, cleanColor(r.route_color)];
  });
  const trips = {}, tripShape = [];
  if (f["trips.txt"]) await rows(f["trips.txt"], (r) => {
    const tid = (r.trip_id || "").trim(), rid = (r.route_id || "").trim();
    if (join === "trip" && tid && rid) trips[tid] = rid;
    if (r.shape_id) tripShape.push({ route_id: rid, direction_id: r.direction_id, shape_id: r.shape_id });
  });
  const picks = pickShapes(tripShape); tripShape.length = 0;
  const wanted = new Set(); for (const l of picks.values()) for (const s of l) wanted.add(s);
  const pts = new Map();
  if (f["shapes.txt"] && wanted.size) await rows(f["shapes.txt"], (r) => {
    const s = (r.shape_id || "").trim(); if (!wanted.has(s)) return;
    const lat = parseFloat(r.shape_pt_lat), lon = parseFloat(r.shape_pt_lon); if (!isFinite(lat) || !isFinite(lon)) return;
    let a = pts.get(s); if (!a) pts.set(s, a = []);
    a.push([parseFloat(r.shape_pt_sequence) || 0, lon, lat]);
  });
  const lines = [];   // { r, shape: [[lon,lat]...] } with 4-decimal dedupe applied
  for (const [rid, shapes] of picks) for (const s of shapes) {
    const a = pts.get(s); if (!a) continue;
    a.sort((x, y) => x[0] - y[0]);
    const c = roundDedupe(a.map((p) => [p[1], p[2]]));
    if (c.length >= 2) lines.push({ r: rid, pts: c });
  }
  for (const n of Object.values(f)) if (n) fs.rmSync(n, { force: true });   // keep the zip (cache), drop the big text files
  return { routes, trips, lines };
}

const featuresFor = (lines, routes, tol) => {
  const out = [];
  for (const l of lines) {
    const g = simplify(l.pts, tol); if (g.length < 2) continue;
    const ro = routes[l.r] || ["", "", 0, ""];
    out.push({ type: "Feature", properties: { r: l.r, s: ro[0], c: ro[3], m: ro[2] }, geometry: { type: "LineString", coordinates: g } });
  }
  return out;
};

async function buildFeed(feed) {
  const urls = [].concat(feed.static.url), join = feed.static.join || "";
  const routes = {}, trips = {}; let lines = [];
  for (let i = 0; i < urls.length; i++) {
    const z = await oneZip(urls[i], path.join(CACHE, feed.id, String(i)), join);
    Object.assign(routes, z.routes); Object.assign(trips, z.trips); lines = lines.concat(z.lines);
  }
  const t = iso();
  const main = { id: feed.id, t, routes }; if (join === "trip") main.trips = trips;
  let tol = TOL, fc, body;
  for (let k = 0; k < 40; k++) {
    fc = { type: "FeatureCollection", features: featuresFor(lines, routes, tol) };
    body = JSON.stringify(fc);
    if (Buffer.byteLength(body) <= MAX_BYTES) break;
    tol *= 1.5;
  }
  const mainBody = JSON.stringify(main);
  fs.writeFileSync(path.join(OUT, feed.id + ".json"), mainBody);
  fs.writeFileSync(path.join(OUT, feed.id + "-lines.json"), body);
  const bytes = Buffer.byteLength(mainBody) + Buffer.byteLength(body);
  log(feed.id.padEnd(14) + Object.keys(routes).length + " routes, " + fc.features.length + " lines, " + (bytes / 1024).toFixed(0) + " KB" + (tol > TOL ? " (tolerance " + tol.toFixed(4) + ")" : "") + (join === "trip" ? ", " + Object.keys(trips).length + " trips" : ""));
  return { routes: Object.keys(routes).length, lines: fc.features.length, bytes };
}

async function main() {
  fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(CACHE, { recursive: true });
  let index = { feeds: {} };
  try { index = JSON.parse(fs.readFileSync(path.join(OUT, "index.json"), "utf8")); } catch (e) {}
  index.feeds = index.feeds || {};
  let failed = 0;
  for (const feed of FEEDS) {
    if (!feed.static || (ONLY.length && !ONLY.includes(feed.id))) continue;
    try { index.feeds[feed.id] = await buildFeed(feed); }
    catch (e) { failed++; console.error(feed.id.padEnd(14) + "FAILED: " + (e && e.message || e)); }
  }
  const sorted = {}; for (const k of Object.keys(index.feeds).sort()) sorted[k] = index.feeds[k];
  fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify({ t: iso(), feeds: sorted }));
  if (failed) { console.error(failed + " feed(s) failed"); process.exit(1); }
}
if (import.meta.url === new URL(process.argv[1], "file:///").href || process.argv[1]?.endsWith("build-transit.mjs")) main();
