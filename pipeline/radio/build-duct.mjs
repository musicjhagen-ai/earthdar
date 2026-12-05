#!/usr/bin/env node
/* Tropospheric ducting from NOAA GFS 0.25 degree (public domain, no key). Reuses ../lib (read only), writes into its own folder.
   Usage:  node pipeline/radio/build-duct.mjs [--out pipeline/radio/out/duct] [--run 2026113018] [--hours 0-48/6] [--keep 2]
   Output: {out}/{run}/duct_fNNN.png, {out}/latest.json (manifest read by public/js/layers/radio.js).

   What it computes, per 0.5 degree cell and forecast hour (see research/radio-sources.md, section E):
     e  = RH/100 * 6.1121 exp(17.502 Tc / (240.97 + Tc))                 water vapour pressure, hPa (Buck 1981)
     N  = 77.6 / T * (P + 4810 e / T)                                    radio refractivity, N-units (ITU-R P.453)
     G  = -dN/dh between neighbouring levels of the profile, N-units/km  (positive = N falls with height)
   The profile is the 2 m values plus the pressure levels 1000, 975, 950, 925, 900 and 850 hPa that are above the ground at that cell.
   The PNG holds the strongest G found anywhere in the profile, one gray byte = 2 N-units/km (so 0..510).
   Standard atmosphere: G = 39.  Super-refraction: G >= 79.  Trapping (a duct): G >= 157 (dN/dh <= -157 N/km, which is dM/dh <= 0). */
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { BUCKET, findRun, runDate } from "../lib/gfs-core.mjs";
import { readGrib2 } from "../lib/grib2.mjs";
import { encodePng } from "../lib/png.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "1"] : null)).filter(Boolean));
const out = path.resolve(args.out || path.join(here, "out", "duct"));
const [h0, h1, hs] = (args.hours || "0-48/6").split(/[-/]/).map(Number);
const hours = []; for (let h = h0; h <= (h1 ?? h0); h += hs || 6) hours.push(h);
const keep = Number(args.keep || 2);
const log = (m) => console.log(new Date().toISOString().slice(11, 19), m);
const deflate = (raw) => new Promise((res, rej) => zlib.deflate(raw, { level: 9 }, (e, b) => (e ? rej(e) : res(new Uint8Array(b)))));

const LEVELS = [1000, 975, 950, 925, 900, 850];
const url = (id, fh) => `${BUCKET}/gfs.${id.slice(0, 8)}/${id.slice(8, 10)}/atmos/gfs.t${id.slice(8, 10)}z.pgrb2.0p25.f${String(fh).padStart(3, "0")}`;
const retry = async (fn, n = 4) => { let e; for (let i = 0; i < n; i++) { try { return await fn(); } catch (x) { e = x; await new Promise((r) => setTimeout(r, 800 * (i + 1))); } } throw e; };

/** the fields of one forecast hour: { sp (hPa), hs (m), t2, rh2, T[level], RH[level], Z[level] } as 1440x721 Float32Arrays */
async function load(id, fh) {
  const u = url(id, fh);
  const idx = (await retry(async () => { const r = await fetch(u + ".idx"); if (!r.ok) throw new Error("idx " + r.status); return r.text(); })).split("\n").filter(Boolean);
  const offs = idx.map((l) => +l.split(":")[1]);
  const want = [["sp", "PRES", "surface"], ["hs", "HGT", "surface"], ["t2", "TMP", "2 m above ground"], ["rh2", "RH", "2 m above ground"]];
  for (const L of LEVELS) want.push(["T" + L, "TMP", L + " mb"], ["RH" + L, "RH", L + " mb"], ["Z" + L, "HGT", L + " mb"]);
  const f = {};
  await Promise.all(want.map(async ([key, v, lev]) => {
    const i = idx.findIndex((l) => l.split(":")[3] === v && l.split(":")[4] === lev);
    if (i < 0) throw new Error(`f${fh}: ${v} ${lev} missing`);
    const end = i + 1 < offs.length ? offs[i + 1] - 1 : "";
    const buf = new Uint8Array(await retry(async () => { const r = await fetch(u, { headers: { Range: `bytes=${offs[i]}-${end}` } }); if (r.status !== 206 && r.status !== 200) throw new Error("range " + r.status); return r.arrayBuffer(); }));
    const g = readGrib2(buf)[0];
    if (g.gridTemplate !== 0 || g.ni !== 1440 || g.nj !== 721 || g.scan !== 0) throw new Error("unexpected grid");
    f[key] = g.decode();
  }));
  for (let i = 0; i < f.sp.length; i++) f.sp[i] /= 100;   // Pa -> hPa
  return f;
}

const es = (tK) => 6.1121 * Math.exp(17.502 * (tK - 273.15) / (240.97 + tK - 273.15));
const refr = (tK, p, rh) => (77.6 / tK) * (p + 4810 * (Math.min(100, Math.max(0, rh)) / 100) * es(tK) / tK);

/** gray bytes, 720 x 361, longitudes -180..180 west to east, latitudes 90..-90 */
export function ductGrid(f) {
  const nx = 720, ny = 361, px = new Uint8Array(nx * ny);
  const hz = new Float64Array(LEVELS.length + 1), nn = new Float64Array(LEVELS.length + 1);
  let mx = 0, trapped = 0, super_ = 0;
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) {
    const k = (j * 2) * 1440 + ((i + 360) % 720) * 2;    // source grid is 0..360, 0.25 degree
    const ps = f.sp[k];
    let n = 0;
    hz[0] = f.hs[k] + 2; nn[0] = refr(f.t2[k], ps, f.rh2[k]); n = 1;
    for (const L of LEVELS) {
      if (L >= ps - 5) continue;                          // below the ground at this cell
      const h = f["Z" + L][k];
      if (!(h > hz[n - 1] + 80)) continue;                // keep the profile rising, layers at least 80 m thick (thinner ones are model noise)
      hz[n] = h; nn[n] = refr(f["T" + L][k], L, f["RH" + L][k]); n++;
    }
    let g = 0;
    for (let q = 1; q < n; q++) { const s = -(nn[q] - nn[q - 1]) / ((hz[q] - hz[q - 1]) / 1000); if (s > g) g = s; }
    px[j * nx + i] = Math.min(255, Math.round(g / 2));
    if (g > mx) mx = g; if (g >= 157) trapped++; else if (g >= 79) super_++;
  }
  return { px, nx, ny, max: mx, trapped, super: super_ };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const t0 = Date.now();
  const id = await findRun(fetch, hours[hours.length - 1], new Date(), args.run, log);
  log(`GFS run ${id}, ${hours.length} frames`);
  const dir = path.join(out, id + ".tmp");
  await fs.rm(dir, { recursive: true, force: true });
  await fs.mkdir(dir, { recursive: true });
  const files = [], stats = [];
  const queue = hours.slice();
  await Promise.all(Array.from({ length: Math.min(3, hours.length) }, async () => {
    while (queue.length) {
      const fh = queue.shift();
      // NOAA posts the hours of a run out of order: an hour that is not there yet is left out of this build (the next run has it), not a failed job
      let f;
      try { f = await load(id, fh); } catch (e) { log(`f${String(fh).padStart(3, "0")}: skipped (${e.message})`); continue; }
      const g = ductGrid(f);
      const name = `duct_f${String(fh).padStart(3, "0")}.png`;
      await fs.writeFile(path.join(dir, name), await encodePng(g.px, g.nx, g.ny, 1, deflate));
      files[hours.indexOf(fh)] = name; stats[hours.indexOf(fh)] = { maxGradient: Math.round(g.max), cellsTrapping: g.trapped, cellsSuper: g.super };
      log(`f${String(fh).padStart(3, "0")}: strongest gradient ${Math.round(g.max)} N/km, ${g.trapped} cells trapping, ${g.super} super-refractive`);
    }
  }));
  // keep only the hours that were built, in order
  const ok = hours.map((h, i) => (files[i] ? i : -1)).filter((i) => i >= 0);
  if (!ok.length) throw new Error("no forecast hour of run " + id + " could be read");
  const okHours = ok.map((i) => hours[i]), okFiles = ok.map((i) => files[i]), okStats = ok.map((i) => stats[i]);
  hours.splice(0, hours.length, ...okHours); files.splice(0, files.length, ...okFiles); stats.splice(0, stats.length, ...okStats);
  const t = runDate(id).getTime();
  const manifest = {
    model: "NOAA GFS 0.25 degree", source: "NOAA/NCEP Global Forecast System (public domain), via the NOAA Open Data Dissemination bucket",
    run: runDate(id).toISOString(), runId: id, generated: new Date().toISOString(), hours, times: hours.map((h) => new Date(t + h * 3600000).toISOString()),
    base: `/data/radio/duct/${id}/`, files, stats,
    grid: { nx: 720, ny: 361, lon0: -180, lat0: 90, dlon: 0.5, dlat: 0.5 },
    encoding: "gray byte = 2 N-units/km of -dN/dh (strongest gradient in the lowest layers). 39 standard, 79 super-refraction, 157 trapping.",
  };
  await fs.writeFile(path.join(dir, "meta.json"), JSON.stringify(manifest));
  await fs.rm(path.join(out, id), { recursive: true, force: true });
  await fs.rename(dir, path.join(out, id));
  await fs.writeFile(path.join(out, "latest.json"), JSON.stringify(manifest));
  const runs = (await fs.readdir(out)).filter((d) => /^\d{10}$/.test(d)).sort().reverse();
  for (const old of runs.slice(keep)) await fs.rm(path.join(out, old), { recursive: true, force: true });
  log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${path.join(out, id)}`);
}
