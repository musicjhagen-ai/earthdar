#!/usr/bin/env node
/* White Christmas forecast: the chance of 1 inch (2.5 cm) of snow on the ground on Dec 25, from the NOAA GEFS ensemble (31 members, public domain, no key).
   Usage:  node pipeline/xmas/build-forecast.mjs [--out xmas-out] [--upload] [--year 2026]
   Writes {out}/latest.json; with --upload it goes to R2 as xmas/latest.json (served at /data/gfs/xmas/latest.json). Runs in .github/workflows/gfs.yml every 6 hours.

   How: the target is Dec 25 12:00 UTC. GEFS reaches 384 hours (16 days) ahead, so the first run that sees it is the Dec 9 12:00 UTC run; before that the file says
   available:false and the page shows only the normal odds. For the newest run that reaches the target, the snow depth (SNOD) of each of the 31 members (control c00 and
   p01..p30, the 0.5 degree "a" files, one 80 KB range request each) is read at the target hour for every city of public/data/static/white-christmas.json: the one of the 4
   surrounding grid nodes whose model terrain is closest to the city's height (no interpolation; GEFS leaves the open sea out, which is read as "no snow"); a city whose best node is more than 350 m
   away in height gets no forecast (Vancouver sits next to mountain nodes). A city's chance = the share of members with
   at least 1 inch (0.0254 m). This is a raw ensemble share, not a calibrated probability: a model's snow depth at a 50 km grid point can be wrong for a city in the mountains
   or on a coast, and 31 members give steps of 3 points. The page says so in its tooltip. cm = the median depth of the members (0 when under half of them have snow).

   File  xmas/latest.json:  { schema: 1, generated, season: true, target: ISO, available: boolean, firstRun: ISO (the first run that reaches the target), run: ISO | null,
                              members: 31, hoursAhead: number | null, thresholdM: 0.0254, cities: { "<city id>": [chance in whole percent, median depth in cm] } }
   Outside the season (after Dec 26 until Nov 1) it writes { season: false }. */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { readGrib2 } from "../lib/grib2.mjs";
import { putR2 } from "../lib/r2.mjs";
import { findRun as findGfsRun, loadOrog } from "../lib/gfs-core.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "1"] : null)).filter(Boolean));
const out = path.resolve(args.out || path.join(here, "..", "out", "xmas"));
const log = (m) => console.log(new Date().toISOString().slice(11, 19), m);
const BASE = "https://noaa-gefs-pds.s3.amazonaws.com", HOUR = 3600000, THRESH = 0.0254;
const MEMBERS = ["gec00", ...Array.from({ length: 30 }, (_, i) => "gep" + String(i + 1).padStart(2, "0"))];
const now = new Date(), year = Number(args.year) || now.getUTCFullYear();
const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, "Z");
const url = (run, m, h) => `${BASE}/gefs.${run.slice(0, 8)}/${run.slice(8, 10)}/atmos/pgrb2ap5/${m}.t${run.slice(8, 10)}z.pgrb2a.0p50.f${String(h).padStart(3, "0")}`;
const runId = (t) => { const d = new Date(t); return d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0") + String(d.getUTCHours()).padStart(2, "0"); };
async function retry(fn, tries = 4) { let err; for (let i = 0; i < tries; i++) { try { return await fn(); } catch (e) { err = e; await new Promise((r) => setTimeout(r, 800 * (i + 1))); } } throw err; }

const target = args.target ? Date.parse(args.target) : Date.UTC(year, 11, 25, 12);   // --target 2026-12-10T12:00Z tests the real path before Dec 9
const inSeason = now.getTime() >= Date.UTC(year, 10, 1) && now.getTime() <= Date.UTC(year, 11, 26, 23);
const firstRun = Math.ceil((target - 384 * HOUR) / (6 * HOUR)) * 6 * HOUR;
const write = async (obj) => {
  await fs.mkdir(out, { recursive: true });
  const body = JSON.stringify(obj); await fs.writeFile(path.join(out, "latest.json"), body);
  if (args.upload) { await putR2("xmas/latest.json", body, "application/json", "public, max-age=1800"); log("uploaded xmas/latest.json"); }
  log(`wrote latest.json (${body.length} bytes)`);
};
if (!inSeason) { await write({ schema: 1, generated: iso(now), season: false }); process.exit(0); }

const cities = JSON.parse(await fs.readFile(path.join(here, "..", "..", "public", "data", "static", "white-christmas.json"), "utf8")).cities;
const head = { schema: 1, generated: iso(now), season: true, target: iso(target), firstRun: iso(firstRun), members: MEMBERS.length, thresholdM: THRESH };

// the newest run that reaches the target and is complete (its last member's file is there)
let run = null;
for (let t = Math.floor(now.getTime() / (6 * HOUR)) * 6 * HOUR, i = 0; i < 6 && t >= firstRun; t -= 6 * HOUR, i++) {
  const h = (target - t) / HOUR;
  if (h < 0 || h > 384) continue;
  try { const r = await fetch(url(runId(t), "gep30", h) + ".idx", { method: "HEAD" }); if (r.ok) { run = { id: runId(t), t, h }; break; } } catch (e) { /* the run before */ }
}
if (!run) { log("no GEFS run reaches Dec 25 yet (first: " + iso(firstRun) + ")"); await write({ ...head, available: false, run: null, hoursAhead: null, cities: {} }); process.exit(0); }
log(`GEFS run ${run.id}, f${run.h}, ${MEMBERS.length} members`);

/** SNOD of one member as Float32Array(720 x 361), NaN = no value (read as no snow) */
async function member(m) {
  const u = url(run.id, m, run.h);
  const idx = (await retry(async () => { const r = await fetch(u + ".idx"); if (!r.ok) throw new Error("idx " + r.status); return r.text(); })).split("\n").filter(Boolean);
  const i = idx.findIndex((l) => l.includes(":SNOD:surface:"));
  if (i < 0) throw new Error(m + ": no SNOD");
  const a = +idx[i].split(":")[1], b = +idx[i + 1].split(":")[1] - 1;
  const buf = new Uint8Array(await retry(async () => { const r = await fetch(u, { headers: { Range: `bytes=${a}-${b}` } }); if (r.status !== 206 && r.status !== 200) throw new Error("range " + r.status); return r.arrayBuffer(); }));
  const f = readGrib2(buf)[0];
  if (!f || f.ni !== 720 || f.nj !== 361 || f.scan !== 0) throw new Error(m + ": unexpected grid");
  return f.decode();
}
const grids = [], q = MEMBERS.slice();
await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const m = q.shift(); grids.push(await member(m)); } }));

/** The node of the 4 around a point that stands for the city: of those that have a value, the one whose model terrain is closest to the city's own height (the model's 0.5 degree
    cell can be a mountain next to a city on the coast: Vancouver, Sapporo). Not interpolated: a city would borrow the deep snow of a mountain node. Returns the index and the height
    difference in m, or null when no node has a value. */
function nodeFor(g, orog, lat, lon, elev) {
  const x = (((lon % 360) + 360) % 360) / 0.5, y = (90 - lat) / 0.5, i0 = Math.floor(x), j0 = Math.min(359, Math.floor(y));
  let best = null;
  for (const [di, dj] of [[0, 0], [1, 0], [0, 1], [1, 1]]) {
    const k = (j0 + dj) * 720 + ((i0 + di) % 720);
    if (g[k] !== g[k]) continue;
    const dz = Math.abs(orog[k] - elev);
    if (!best || dz < best.dz) best = { k, dz };
  }
  return best;
}
const orog = await loadOrog(fetch, await findGfsRun(fetch, 0, new Date()), 0);   // GFS terrain on the same 0.5 degree grid
const result = {}, MAXDZ = 350;
let skipped = 0;
for (const c of cities) {
  const node = nodeFor(grids[0], orog, c.lat, c.lon, c.elev);
  if (!node || node.dz > MAXDZ) { skipped++; continue; }   // the model's grid cell is not where the city is (a mountain next to the coast): no forecast rather than a wrong one
  const d = grids.map((g) => (g[node.k] === g[node.k] ? g[node.k] : 0)).sort((p, q2) => p - q2), n = d.length;
  const yes = d.filter((x) => x >= THRESH).length, med = (d[(n - 1) >> 1] + d[n >> 1]) / 2;
  result[c.id] = [Math.round(100 * yes / n), Math.round(med * 100)];
}
log(skipped + ' cities left without a forecast (grid terrain more than ' + MAXDZ + ' m from the city)');
await write({ ...head, available: true, run: iso(run.t), hoursAhead: run.h, cities: result });
const sample = ["chicago", "new-york-city", "denver", "minneapolis"].filter((k) => result[k]).map((k) => k + " " + result[k][0] + "%");
log("done, e.g. " + sample.join(", "));
