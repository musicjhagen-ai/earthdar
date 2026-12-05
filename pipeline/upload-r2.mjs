// Uploads a built GFS run (pipeline/out/gfs/{runId}/ + latest.json) to the R2 bucket earthdar-gfs with wrangler, manifest last.
//   node pipeline/upload-r2.mjs [out-dir]        (default pipeline/out/gfs; needs `wrangler login`)
import { readdirSync, readFileSync } from "node:fs";
import { execFile } from "node:child_process";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const out = resolve(process.argv[2] || "pipeline/out/gfs");
const prefix = process.argv[3] ? process.argv[3].replace(/\/+$/, "") + "/" : "";   // e.g. "radio/duct" for the ducting data
const latest = JSON.parse(readFileSync(join(out, "latest.json"), "utf8"));
const dir = join(out, latest.runId);
const files = readdirSync(dir);
const type = (f) => (f.endsWith(".png") ? "image/png" : "application/json");
const put = (key, file, t, cache) =>
  run(process.execPath, [resolve("node_modules/wrangler/bin/wrangler.js"), "r2", "object", "put", `earthdar-gfs/${prefix}${key}`, "--file", file, "--content-type", t, "--cache-control", cache, "--remote"], { cwd: process.cwd() });
// R2's API sometimes answers 502 for a moment: each file gets up to 5 tries before the job fails
const wr = async (key, file, t, cache) => {
  for (let i = 1; ; i++) {
    try { return await put(key, file, t, cache); }
    catch (e) { if (i >= 5) throw e; console.log(`retry ${i}: ${key}`); await new Promise((r) => setTimeout(r, 3000 * i)); }
  }
};

let done = 0;
const queue = files.slice();
async function worker() {
  while (queue.length) {
    const f = queue.shift();
    await wr(`${latest.runId}/${f}`, join(dir, f), type(f), "public, max-age=31536000, immutable");
    if (++done % 20 === 0) console.log(`${done}/${files.length}`);
  }
}
await Promise.all(Array.from({ length: 6 }, worker));
await wr("latest.json", join(out, "latest.json"), "application/json", "public, max-age=300");
console.log(`uploaded ${files.length} files + latest.json for run ${latest.runId}`);
