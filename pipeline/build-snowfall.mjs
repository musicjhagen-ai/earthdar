#!/usr/bin/env node
/* Builds the Snowfall Forecast map data (next 1, 3 and 7 days of snow) for earthdar.com from NOAA GFS 0.25 degree (public domain, no key).
   Usage:  node pipeline/build-snowfall.mjs [--out snowfall-out] [--run 2026120318] [--upload]
   Output: {out}/snow1.png, snow3.png, snow7.png and {out}/latest.json (the manifest the browser loads). With --upload the files go to the R2 bucket earthdar-gfs
   under snowfall/ (served at /data/gfs/snowfall/..., no Worker change needed); the manifest goes last. The names are fixed (the manifest carries the run id,
   the browser adds it as ?v= to the file names), so there is nothing to delete later.

   What a frame is: snowfall in meters of snow (10:1, see lib/windows.mjs) accumulated over a window that starts at forecast hour h0 of the run and lasts 24, 72 and
   168 hours. h0 is the 6-hour boundary nearest to "now" (the run is already 4 to 10 hours old when it is published, so a window that started at the run time
   would be partly in the past). The manifest carries the exact start and end times, which the page shows. Same encoding as the GFS products: 0.5 degree grid, one 8-bit
   channel, value = 3 m * (q/255)^2 (fine steps near zero), rows north to south from 90, columns west to east from lon 0 (wrap).
   Cost: 28 windows x 2 GRIB messages (about 0.6 MB each), under a minute, about 20 MB downloaded; the PNGs are about 60 KB each. */
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { BUCKET, runId, runDate } from "./lib/gfs-core.mjs";
import { sumWindows } from "./lib/windows.mjs";
import { encodePng } from "./lib/png.mjs";
import { putR2 } from "./lib/r2.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "1"] : null)).filter(Boolean));
const out = path.resolve(args.out || path.join(here, "out", "snowfall"));
const log = (m) => console.log(new Date().toISOString().slice(11, 19), m);
const deflate = (raw) => new Promise((res, rej) => zlib.deflate(raw, { level: 9 }, (e, b) => (e ? rej(e) : res(new Uint8Array(b)))));
const SPANS = [[1, 24], [3, 72], [7, 168]];   // [days, hours]
const RANGE = 3, DAY = 864e5;

/** The newest run that already has the last hour this build needs. Returns { id, h0 }. */
async function findRunFor(now) {
  const base = Math.floor(now / 21600000) * 21600000;
  for (let i = 0; i < 6; i++) {
    const t = base - i * 21600000, id = runId(new Date(t));
    const h0 = Math.max(6, Math.round((now - t) / 21600000) * 6), last = h0 + 168;
    if (args.run && args.run !== id) continue;
    try {
      const r = await fetch(`${BUCKET}/gfs.${id.slice(0, 8)}/${id.slice(8, 10)}/atmos/gfs.t${id.slice(8, 10)}z.pgrb2.0p25.f${String(last).padStart(3, "0")}.idx`, { method: "HEAD" });
      if (r.ok) return { id, h0 };
    } catch (e) { /* the run before */ }
    log(`run ${id}: f${last} not published yet`);
  }
  throw new Error("no GFS run with all the forecast hours found");
}

const t0 = Date.now();
const { id, h0 } = await findRunFor(Date.now());
log(`GFS run ${id}, windows start at f${String(h0).padStart(3, "0")}`);
const run = runDate(id).getTime(), iso = (h) => new Date(run + h * 3600000).toISOString();
const ends = []; for (let h = h0 + 6; h <= h0 + 168; h += 6) ends.push(h);

// accumulate in order of the days: 1 day = the first 4 windows, 3 days = the first 12, 7 days = all 28
const first = await sumWindows(fetch, id, ends.slice(0, 4), {}, 4, () => {});
const mid = await sumWindows(fetch, id, ends.slice(4, 12), {}, 4, () => {});
const rest = await sumWindows(fetch, id, ends.slice(12), {}, 4, log);
const add = (a, b) => { const o = new Float32Array(a.length); for (let i = 0; i < a.length; i++) o[i] = a[i] + b[i]; return o; };
const snowWe = { 1: first.snow, 3: add(first.snow, mid.snow) };
snowWe[7] = add(snowWe[3], rest.snow);

await fs.mkdir(out, { recursive: true });
const grid = { nx: 720, ny: 361, lon0: 0, lat0: 90, dlon: 0.5, dlat: 0.5 };
const products = {};
const files = {};
for (const [days, hrs] of SPANS) {
  const we = snowWe[days], px = new Uint8Array(720 * 361);
  let mx = 0;
  for (let i = 0; i < px.length; i++) {
    const m = we[i] / 100;   // mm of water -> m of snow at 10:1 (x10 mm, /1000 m)
    if (m > mx) mx = m;
    px[i] = Math.round(Math.sqrt(Math.min(1, m / RANGE)) * 255);
  }
  const png = await encodePng(px, 720, 361, 1, deflate), name = `snow${days}.png`;
  await fs.writeFile(path.join(out, name), png);
  files[name] = png;
  products["snow" + days] = {
    enc: "ch8", unit: "m", grid, comps: [{ key: "snow", range: [0, RANGE], pow: 2 }], files: [name + "?v=" + id], days, from: iso(h0), to: iso(h0 + hrs),
    max: +mx.toFixed(2), bytes: png.length, label: `Snowfall, next ${days === 1 ? "24 hours" : days + " days"}`,
  };
  log(`snow${days}: ${iso(h0)} to ${iso(h0 + hrs)}, largest ${mx.toFixed(2)} m, ${(png.length / 1e3).toFixed(0)} KB`);
}
const manifest = {
  model: "NOAA GFS 0.25 degree, thinned to 0.5 degree", source: "NOAA/NCEP Global Forecast System (public domain), via the NOAA Open Data Dissemination bucket",
  method: "snowfall = 6-hour precipitation x the model's snow share of the window x 10 (10 mm of snow per mm of water); windows start at the 6-hour boundary nearest to the build time",
  run: iso(0), runId: id, generated: new Date().toISOString(), base: "/data/gfs/snowfall/", products,
};
await fs.writeFile(path.join(out, "latest.json"), JSON.stringify(manifest));
if (args.upload) {
  for (const [name, png] of Object.entries(files)) await putR2("snowfall/" + name, png, "image/png", "public, max-age=31536000, immutable");   // the ?v= in the manifest makes a new run a new URL
  await putR2("snowfall/latest.json", JSON.stringify(manifest), "application/json", "public, max-age=300");
  log("uploaded to R2 snowfall/");
}
log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${out}`);
