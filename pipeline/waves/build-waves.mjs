#!/usr/bin/env node
/* Builds the ocean wave layers for earthdar.com from NOAA GFS-Wave (WaveWatch III, global 0.25 degree, public domain, no key).
   Usage:  node pipeline/waves/build-waves.mjs [--out waves-out] [--run 2026120106] [--hours 0-72/3] [--keep 2] [--jobs 3] [--skip-if-run 2026120106]
   Needs Node 22 and Python 3 with Pillow (pip install pillow): GFS-Wave GRIB2 is JPEG2000 packed, see j2k_decode.py.
   Output: {out}/{run}/{product}_fNNN.png and {out}/latest.json (the manifest the browser loads), the same layout as the GFS build (pipeline/build-wind.mjs),
   so pipeline/upload-r2.mjs uploads it:  node pipeline/upload-r2.mjs waves-out waves   (bucket earthdar-gfs, prefix waves/, served at /data/waves/).

   Products (0.5 degree, 720 x 361, rows north to south from 90, columns from lon 0 eastward, like the GFS products), RGB PNG, 8 bit per channel:
     wave, swell1, swell2, swell3, windwave : R = significant height (0..26 m, value = 26 * (q/255)^2, q = 0 means land or no data),
                                              G = period (0..32 s), B = direction the waves come FROM (0..360 degrees, 1.4 degree steps)
     wvwind                                  : R = 10 m wind u, G = v (-50..50 m/s), B = 0 (GFS-Wave's own wind field, 0 over land)
   Source fields (.idx names): HTSGW PERPW DIRPW (combined), WVHGT WVPER WVDIR (wind waves), SWELL/SWPER/SWDIR 1..3 (swell partitions), UGRD VGRD. */
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { encodePng } from "../lib/png.mjs";
import { J2kPool, parseMessages, decodeMessage } from "./wavegrib.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "1"] : null)).filter(Boolean));
const out = path.resolve(args.out || path.join(here, "..", "out", "waves"));
const [h0, h1, hs] = (args.hours || "0-72/3").split(/[-/]/).map(Number);
const hours = []; for (let h = h0; h <= h1; h += hs) hours.push(h);
const keep = Number(args.keep || 2), jobs = Number(args.jobs || 3);
const log = (m) => console.log(new Date().toISOString().slice(11, 19), m);
const deflate = (raw) => new Promise((res, rej) => zlib.deflate(raw, { level: 9 }, (e, b) => (e ? rej(e) : res(new Uint8Array(b)))));

const BUCKET = "https://noaa-gfs-bdp-pds.s3.amazonaws.com";
const url = (id, fh) => `${BUCKET}/gfs.${id.slice(0, 8)}/${id.slice(8, 10)}/wave/gridded/gfswave.t${id.slice(8, 10)}z.global.0p25.f${String(fh).padStart(3, "0")}.grib2`;
const runId = (d) => d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0") + String(d.getUTCHours()).padStart(2, "0");
const runDate = (id) => new Date(Date.UTC(+id.slice(0, 4), +id.slice(4, 6) - 1, +id.slice(6, 8), +id.slice(8, 10)));
async function retry(fn, tries = 4) { let err; for (let i = 0; i < tries; i++) { try { return await fn(); } catch (e) { err = e; await new Promise((r) => setTimeout(r, 800 * (i + 1))); } } throw err; }

// idx line -> field key
const WANT = [
  [/:UGRD:surface:/, "u"], [/:VGRD:surface:/, "v"],
  [/:HTSGW:surface:/, "hs"], [/:PERPW:surface:/, "tp"], [/:DIRPW:surface:/, "dir"],
  [/:WVHGT:surface:/, "wvhs"], [/:WVPER:surface:/, "wvtp"], [/:WVDIR:surface:/, "wvdir"],
  [/:SWELL:1 in sequence:/, "s1hs"], [/:SWELL:2 in sequence:/, "s2hs"], [/:SWELL:3 in sequence:/, "s3hs"],
  [/:SWPER:1 in sequence:/, "s1tp"], [/:SWPER:2 in sequence:/, "s2tp"], [/:SWPER:3 in sequence:/, "s3tp"],
  [/:SWDIR:1 in sequence:/, "s1dir"], [/:SWDIR:2 in sequence:/, "s2dir"], [/:SWDIR:3 in sequence:/, "s3dir"],
];

async function findRun() {
  if (args.run) return args.run;
  const base = Math.floor(Date.now() / 21600000) * 21600000;
  for (let i = 0; i < 5; i++) {
    const id = runId(new Date(base - i * 21600000));
    try { const r = await fetch(url(id, hours[hours.length - 1]) + ".idx", { method: "HEAD" }); if (r.ok) return id; } catch (e) { /* previous run */ }
    log(`run ${id}: f${hours[hours.length - 1]} not published yet`);
  }
  throw new Error("no GFS-Wave run with all forecast hours found");
}

/** Download the wanted messages of one forecast hour (neighbouring messages in one range request) and decode them: { key: Float32Array(1440*721) } */
async function loadHour(pool, id, fh) {
  const u = url(id, fh);
  const idx = await retry(async () => { const r = await fetch(u + ".idx"); if (!r.ok) throw new Error("idx " + r.status); return r.text(); });
  const lines = idx.split("\n").filter(Boolean).map((l) => ({ off: +l.split(":")[1], line: l }));
  const picks = [];
  lines.forEach((l, i) => { for (const [re, key] of WANT) if (re.test(l.line)) { picks.push({ key, start: l.off, end: i + 1 < lines.length ? lines[i + 1].off - 1 : Infinity }); break; } });
  if (picks.length !== WANT.length) throw new Error(`f${fh}: found ${picks.length} of ${WANT.length} fields`);
  picks.sort((a, b) => a.start - b.start);
  const groups = [];
  for (const p of picks) { const g = groups[groups.length - 1]; if (g && p.start === g.end + 1) { g.end = p.end; g.keys.push(p.key); } else groups.push({ start: p.start, end: p.end, keys: [p.key] }); }
  const f = {};
  for (const g of groups) {
    const buf = new Uint8Array(await retry(async () => {
      const r = await fetch(u, { headers: { Range: `bytes=${g.start}-${g.end === Infinity ? "" : g.end}` } });
      if (r.status !== 206 && r.status !== 200) throw new Error("range " + r.status);
      return r.arrayBuffer();
    }));
    const msgs = parseMessages(buf);
    if (msgs.length !== g.keys.length) throw new Error(`f${fh}: expected ${g.keys.length} messages, got ${msgs.length}`);
    const vals = await Promise.all(msgs.map((m) => decodeMessage(m, pool)));
    g.keys.forEach((k, n) => (f[k] = vals[n]));
  }
  return f;
}

/** 0.25 -> 0.5 degree: a 3x3 window (weights 1 2 1) centered on every 0.5 degree node, over the cells that have a value. The node is wet when its own cell has a value
    or the valid weight is at least a half (so narrow coastal water is kept). mode "dir" averages directions as vectors. Returns Float32Array(720*361), NaN = dry. */
const W3 = [1, 2, 1];
function down(v, mode) {
  const o = new Float32Array(720 * 361);
  for (let b = 0; b < 361; b++) for (let a = 0; a < 720; a++) {
    const ci = 2 * a, cj = 2 * b, centerOk = v[cj * 1440 + ci] === v[cj * 1440 + ci];
    let sw = 0, s = 0, sx = 0, sy = 0;
    for (let dj = -1; dj <= 1; dj++) {
      const j = cj + dj; if (j < 0 || j > 720) continue;
      for (let di = -1; di <= 1; di++) {
        const x = v[j * 1440 + (ci + di + 1440) % 1440]; if (x !== x) continue;
        const w = W3[dj + 1] * W3[di + 1]; sw += w;
        if (mode === "dir") { const r = x * Math.PI / 180; sx += w * Math.sin(r); sy += w * Math.cos(r); } else s += w * x;
      }
    }
    if (!sw || (!centerOk && sw < 8)) { o[b * 720 + a] = NaN; continue; }
    o[b * 720 + a] = mode === "dir" ? ((Math.atan2(sx, sy) * 180 / Math.PI) + 360) % 360 : s / sw;
  }
  return o;
}

const HS_MAX = 26, TP_MAX = 32;
const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
async function wavePng(hs, tp, dir) {
  const px = new Uint8Array(720 * 361 * 3);
  let nwet = 0, mx = 0;
  for (let i = 0; i < 720 * 361; i++) {
    if (hs[i] !== hs[i]) continue;   // land: all zero
    nwet++; if (hs[i] > mx) mx = hs[i];
    px[i * 3] = clamp(Math.round(Math.sqrt(clamp(hs[i], 0, HS_MAX) / HS_MAX) * 255), 1, 255);
    px[i * 3 + 1] = tp[i] === tp[i] ? Math.round(clamp(tp[i], 0, TP_MAX) / TP_MAX * 255) : 0;
    px[i * 3 + 2] = dir[i] === dir[i] ? Math.round(dir[i] / 360 * 255) : 0;
  }
  return { bytes: await encodePng(px, 720, 361, 3, deflate), nwet, max: mx };
}
async function windPng(u, v) {
  const px = new Uint8Array(720 * 361 * 3);
  for (let i = 0; i < 720 * 361; i++) {
    if (u[i] !== u[i] || v[i] !== v[i]) { px[i * 3] = px[i * 3 + 1] = 128; continue; }   // 128 = about 0 m/s
    px[i * 3] = Math.round(clamp((u[i] + 50) / 100, 0, 1) * 255); px[i * 3 + 1] = Math.round(clamp((v[i] + 50) / 100, 0, 1) * 255);
  }
  return { bytes: await encodePng(px, 720, 361, 3, deflate) };
}

const PRODUCTS = {
  wave:     { label: "Combined sea and swell", k: ["hs", "tp", "dir"] },
  swell1:   { label: "Swell partition 1 (largest)", k: ["s1hs", "s1tp", "s1dir"] },
  swell2:   { label: "Swell partition 2", k: ["s2hs", "s2tp", "s2dir"] },
  swell3:   { label: "Swell partition 3", k: ["s3hs", "s3tp", "s3dir"] },
  windwave: { label: "Wind waves (locally generated)", k: ["wvhs", "wvtp", "wvdir"] },
};

const t0 = Date.now();
const id = await findRun();
log(`GFS-Wave run ${id}, ${hours.length} frames`);
if (args["skip-if-run"] === id) {   // already published: the workflow checks for this marker and skips the upload
  await fs.mkdir(out, { recursive: true }); await fs.writeFile(path.join(out, "SKIP"), id);
  log("this run is already published, nothing to do"); process.exit(0);
}
const dir = path.join(out, id + ".tmp");
await fs.rm(dir, { recursive: true, force: true });
await fs.mkdir(dir, { recursive: true });
const pool = new J2kPool(jobs);
const files = Object.fromEntries([...Object.keys(PRODUCTS), "wvwind"].map((p) => [p, []])), bytes = Object.fromEntries(Object.keys(files).map((p) => [p, 0]));
const seen = { hs: 0 };
let done = 0;
const queue = hours.map((h, i) => [h, i]);
async function worker() {
  while (queue.length) {
    const [fh, i] = queue.shift();
    const f = await retry(() => loadHour(pool, id, fh), 3);
    const fn = (p) => `${p}_f${String(fh).padStart(3, "0")}.png`;
    const put = async (p, e) => { await fs.writeFile(path.join(dir, fn(p)), e.bytes); files[p][i] = fn(p); bytes[p] += e.bytes.length; };
    for (const [p, def] of Object.entries(PRODUCTS)) {
      const [kh, kt, kd] = def.k, e = await wavePng(down(f[kh], "lin"), down(f[kt], "lin"), down(f[kd], "dir"));
      if (p === "wave") seen.hs = Math.max(seen.hs, e.max);
      await put(p, e);
    }
    await put("wvwind", await windPng(down(f.u, "lin"), down(f.v, "lin")));
    log(`f${String(fh).padStart(3, "0")} done (${++done}/${hours.length})`);
  }
}
await Promise.all(Array.from({ length: Math.min(2, hours.length) }, worker));
pool.close();

const t00 = runDate(id).getTime();
const grid = { nx: 720, ny: 361, lon0: 0, lat0: 90, dlon: 0.5, dlat: 0.5 };
const ch3 = [{ key: "hs", range: [0, HS_MAX], pow: 2 }, { key: "tp", range: [0, TP_MAX] }, { key: "dir", range: [0, 360] }];
const manifest = {
  model: "NOAA GFS-Wave (WaveWatch III) global 0.25 degree, thinned to 0.5 degree", source: "NOAA/NWS NCEP (public domain), via the NOAA Open Data Dissemination bucket",
  run: runDate(id).toISOString(), runId: id, generated: new Date().toISOString(),
  hours, times: hours.map((h) => new Date(t00 + h * 3600000).toISOString()),
  gridNote: "rows run north to south from lat0, columns west to east from lon0 (0..360, wrap around). wave products: R height (q = 0 is land), G period, B direction the waves come from.",
  base: `/data/waves/${id}/`,
  products: {
    ...Object.fromEntries(Object.entries(PRODUCTS).map(([p, d]) => [p, { enc: "ch8", unit: "m, s, deg", grid, comps: ch3, files: files[p], bytes: bytes[p], label: d.label }])),
    wvwind: { enc: "uv8", unit: "m/s", grid, range: [-50, 50], keys: ["u", "v"], files: files.wvwind, bytes: bytes.wvwind, label: "10 m wind (GFS-Wave's own field)" },
  },
};
await fs.writeFile(path.join(dir, "meta.json"), JSON.stringify(manifest));
await fs.rm(path.join(out, id), { recursive: true, force: true });
await fs.rename(dir, path.join(out, id));
await fs.writeFile(path.join(out, "latest.json"), JSON.stringify(manifest));
const runs = (await fs.readdir(out)).filter((d) => /^\d{10}$/.test(d)).sort().reverse();
for (const old of runs.slice(keep)) await fs.rm(path.join(out, old), { recursive: true, force: true });

let total = 0;
for (const [name, p] of Object.entries(manifest.products)) { total += p.bytes; log(`${name.padEnd(9)} ${String(p.files.length).padStart(2)} frames ${(p.bytes / 1e6).toFixed(2).padStart(6)} MB`); }
log(`total ${(total / 1e6).toFixed(2)} MB for run ${id} in ${((Date.now() - t0) / 1000).toFixed(0)} s (max Hs seen ${seen.hs.toFixed(1)} m) -> ${path.join(out, id)}`);
