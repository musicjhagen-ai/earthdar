// The SPC severe weather file (R2 severe/spc.json, served as /data/gfs/severe/spc.json) built by the Worker itself, on its own Cloudflare cron.
// Why: .github/workflows/severe.yml is scheduled every 5 minutes but GitHub runs it only every 10 to 14 hours, so the file was 12 h old. The workflow stays
// (when it does run it writes the same file); this cron makes the file fresh whatever GitHub does.
// It reuses pipeline/severe/build-severe.mjs (one implementation of the parsing): that module imports node:fs, node:zlib ..., so wrangler.toml needs
// compatibility_flags = ["nodejs_compat"] (the Worker never touches the file system: no cache folder and no fixture folder are given to makeSource).
// Safety:
//   - a run writes only when the build is not fatal and produced at least one outlook day; a failed run leaves the file in R2 as it is (nothing is deleted);
//   - the Workers Free plan allows 50 subrequests per run: the request budget below stops the build at 45, and a run that hit it writes nothing;
//   - a file built less than 3 minutes ago (by the workflow, or by the previous run) is not rebuilt.
// CPU: about 20 requests and the parsing of 14 GeoJSON files. In Node it is a few hundred ms including the TLS handshakes; the parsing alone is less.
// On the Free plan (10 ms CPU a run) it may be cut off: then the run fails by itself, harmlessly, and wrangler tail shows "exceeded CPU". See research/audit/wiring/W6.md.
import { build, makeSource } from "../pipeline/severe/build-severe.mjs";

export const SEVERE_KEY = "severe/spc.json";
const MAX_SUBREQUESTS = 45, MIN_AGE_S = 180;

/** how much a file holds: outlook products, watches and discussions (a run that lost some of them must not replace a good file) */
export const weight = (f) => Object.values((f && f.days) || {}).reduce((n, d) => n + Object.keys(d).length, 0) + ((f && f.watches) || []).length + ((f && f.mds) || []).length;

export async function severeCron(env, now = Date.now(), fetchImpl = fetch) {
  try {
    const cur = await env.GFS.get(SEVERE_KEY);
    let old = null;
    if (cur) {
      try { old = await cur.json(); } catch (e) { old = null; }
      const t = old && old.t || 0;
      if (t && Math.floor(now / 1000) - t < MIN_AGE_S) return { skipped: "fresh", t };
    }
    let used = 0, over = false;
    const counted = (url, init) => { if (++used > MAX_SUBREQUESTS) { over = true; return Promise.reject(new Error("subrequest budget used")); } return fetchImpl(url, init); };
    const source = makeSource({ fetchImpl: counted, log: (m) => console.log("severe: " + m) });
    const { file, failures, fatal } = await build(source, { now });
    if (fatal || over || !Object.keys(file.days).length) { console.log("severe: nothing written (" + (fatal ? "every source failed" : over ? "request budget" : "no outlook") + "); " + failures.slice(0, 5).join(" | ")); return { written: false, failures: failures.length }; }
    // sources failed and the file in R2 is under 2 hours old and holds more: keep it (the next run tries again)
    if (failures.length && old && now / 1000 - (old.t || 0) < 7200 && weight(file) < weight(old)) { console.log("severe: kept the stored file, this run lost sources: " + failures.slice(0, 3).join(" | ")); return { written: false, kept: true, failures: failures.length }; }
    const text = JSON.stringify(file);
    await env.GFS.put(SEVERE_KEY, text, { httpMetadata: { contentType: "application/json", cacheControl: "public, max-age=60" } });
    if (failures.length) console.log("severe: written with " + failures.length + " failed source(s): " + failures.slice(0, 5).join(" | "));
    return { written: true, bytes: text.length, failures: failures.length, t: file.t };
  } catch (e) { console.log("severe cron failed: " + (e && e.message || e)); return { written: false, error: String(e && e.message || e) }; }
}
