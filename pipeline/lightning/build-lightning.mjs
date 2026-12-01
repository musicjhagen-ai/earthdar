/* Build public/data/lightning/latest.json and density.json from the last N minutes of GOES GLM files (East and West).
   Usage: node pipeline/lightning/build-lightning.mjs [--minutes 60] [--out public/data/lightning]
   First run once:  cd pipeline/lightning && npm install   (installs jsfive, public domain, and its dependency pako, MIT). */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { SATS, listKeys, loadKeys, ownFlashes, buildOutputs } from "./glm-core.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const arg = (n, d) => { const i = process.argv.indexOf("--" + n); return i > 0 ? process.argv[i + 1] : d; };
const minutes = Number(arg("minutes", 60));
const out = path.resolve(arg("out", path.join(here, "../../public/data/lightning")));
const t0 = performance.now();
const gen = Math.floor(Date.now() / 1000);
const cols = { lat: [], lon: [], t: [], e: [] }, sats = {};
let bytes = 0, files = 0, dropped = 0, raw = 0;

for (const sat of Object.keys(SATS)) {
  const keys = await listKeys(sat, gen - minutes * 60, gen);
  const decoded = await loadKeys(sat, keys, { onBytes: (n) => (bytes += n) });
  const own = ownFlashes(sat, decoded);
  for (const k of Object.keys(cols)) cols[k].push(...own[k]);
  files += keys.length; dropped += decoded.reduce((a, f) => a + f.dropped, 0); raw += decoded.reduce((a, f) => a + f.lat.length, 0);
  const last = decoded.length ? decoded[decoded.length - 1] : null;
  sats[sat] = { sat: SATS[sat].tag, files: keys.length, last: last ? last.end : null, lastKey: keys[keys.length - 1] || null };
  console.log(sat, SATS[sat].tag, keys.length, "files,", decoded.reduce((a, f) => a + f.lat.length, 0), "good flashes,", own.t.length, "owned");
}
const { latest, density } = buildOutputs(cols, gen, minutes * 60, sats);
fs.mkdirSync(out, { recursive: true });
const write = (name, obj) => { const s = JSON.stringify(obj); fs.writeFileSync(path.join(out, name), s); return s.length; };
const a = write("latest.json", latest), b = write("density.json", density);
console.log(`downloaded ${(bytes / 1e6).toFixed(1)} MB in ${files} files; ${raw} good flashes (${dropped} dropped by quality flag), ${latest.n} kept after East/West split`);
console.log(`latest.json ${(a / 1024).toFixed(0)} KB, density.json ${(b / 1024).toFixed(0)} KB (${density.x.length} cells); ${((performance.now() - t0) / 1000).toFixed(1)} s`);
