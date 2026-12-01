// Uploads a built pipeline/out/air folder to the R2 bucket earthdar-gfs under air/ with wrangler (needs `wrangler login`; for hand use, the Action uploads by itself).
//   node pipeline/air/build-air.mjs && node pipeline/air/upload-air.mjs [out-dir]
import { readdirSync } from "node:fs";
import { execFile } from "node:child_process";
import { join, resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const out = resolve(process.argv[2] || "pipeline/out/air");
const type = (f) => (f.endsWith(".bin") ? "application/octet-stream" : "application/json");
for (const f of readdirSync(out)) {
  await run(process.execPath, [resolve("node_modules/wrangler/bin/wrangler.js"), "r2", "object", "put", `earthdar-gfs/air/${f}`, "--file", join(out, f), "--content-type", type(f), "--cache-control", "public, max-age=300", "--remote"]);
  console.log("uploaded air/" + f);
}
