#!/usr/bin/env node
/* Builds the global forecast-model layers for earthdar.com from NOAA GFS (public domain, no key).
   Usage:  node pipeline/build-wind.mjs [--out public/data/gfs] [--run 2026113018] [--hours 0-72/3] [--keep 2]
     --keep = how many run folders to leave in --out.
   Output: {out}/{run}/{product}_fNNN.png + meta.json, and {out}/latest.json (the manifest the browser loads). */
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { buildRun, findRun } from "./lib/gfs-core.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "1"] : null)).filter(Boolean));
const out = path.resolve(args.out || path.join(here, "..", "public", "data", "gfs"));
const [h0, h1, hs] = (args.hours || "0-72/3").split(/[-/]/).map(Number);
const hours = []; for (let h = h0; h <= h1; h += hs) hours.push(h);
const keep = Number(args.keep || 2);
const log = (m) => console.log(new Date().toISOString().slice(11, 19), m);
const deflate = (raw) => new Promise((res, rej) => zlib.deflate(raw, { level: 9 }, (e, b) => (e ? rej(e) : res(new Uint8Array(b)))));

const t0 = Date.now();
const id = await findRun(fetch, hours[hours.length - 1], new Date(), args.run, log);
log(`GFS run ${id}, ${hours.length} frames`);
const dir = path.join(out, id + ".tmp");
await fs.rm(dir, { recursive: true, force: true });
await fs.mkdir(dir, { recursive: true });
const manifest = await buildRun({
  fetch, deflate, id, hours, log, parallel: 4,
  put: (p, data) => fs.writeFile(path.join(dir, p), data),
});
// publish: move the finished folder into place, then point latest.json at it (so the browser never sees a half-built run)
await fs.rm(path.join(out, id), { recursive: true, force: true });
await fs.rename(dir, path.join(out, id));
await fs.writeFile(path.join(out, "latest.json"), JSON.stringify(manifest));
// prune older runs
const runs = (await fs.readdir(out)).filter((d) => /^\d{10}$/.test(d)).sort().reverse();
for (const old of runs.slice(keep)) await fs.rm(path.join(out, old), { recursive: true, force: true });

let total = 0;
for (const [name, p] of Object.entries(manifest.products)) { total += p.bytes; log(`${name.padEnd(10)} ${String(p.files.length).padStart(2)} frames  ${(p.bytes / 1e6).toFixed(2).padStart(6)} MB  (${(p.bytes / p.files.length / 1e3).toFixed(0).padStart(3)} KB each)  seen ${p.seen.join(" .. ")} ${p.unit}`); }
log(`total ${(total / 1e6).toFixed(2)} MB for run ${id} in ${((Date.now() - t0) / 1000).toFixed(0)} s -> ${path.join(out, id)}`);
