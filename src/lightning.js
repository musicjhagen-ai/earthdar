// Lightning for Earthdar: GOES-East (GOES-19) and GOES-West (GOES-18) GLM flashes, rebuilt every 2 minutes by a Cron Trigger.
//    WIRING (src/worker.js, wrangler.toml):
//      import { buildLightning, serveLightning } from "./lightning.js";
//      export default {
//        ...,                                                  // the existing fetch handler
//        scheduled(event, env, ctx) { ctx.waitUntil(buildLightning(env)); },
//      };
//      and inside fetch():  if (url.pathname.startsWith("/api/lightning")) return serveLightning(request, env);
//      wrangler.toml:
//        [[r2_buckets]]
//        binding = "LIGHTNING"            # the name used below: env.LIGHTNING
//        bucket_name = "earthdar-lightning"   # create once: npx wrangler r2 bucket create earthdar-lightning
//        [triggers]
//        crons = ["*/2 * * * *"]
//        # Workers Paid plan needed (Free allows 10 ms CPU and 50 subrequests per run; one run here decodes about 12 files = 0.2 to 1 s CPU).
//        # Optional [vars] LIGHTNING_BACKFILL_MIN = "20" (minutes loaded on the very first run; it fills up to 60 as the cron keeps running).
//    The run is incremental: it reads the previous latest.json from R2, lists only the S3 files newer than the last one it saw, decodes those,
//    drops flashes older than 60 minutes and writes latest.json + density.json back. The browser reads /api/lightning/latest.json and /density.json.
//    Data: NOAA GOES-R GLM L2 (public domain), AWS Open Data buckets noaa-goes19 and noaa-goes18, no key.
import { SATS, listKeys, loadKeys, ownFlashes, buildOutputs } from "../pipeline/lightning/glm-core.mjs";

const WINDOW = 3600;
const K_LATEST = "lightning/latest.json", K_DENSITY = "lightning/density.json";

export async function buildLightning(env, nowMs = Date.now()) {
  const t0 = Date.now();
  const gen = Math.floor(nowMs / 1000);
  const prevObj = await env.LIGHTNING.get(K_LATEST);
  let prev = null;
  try { prev = prevObj ? await prevObj.json() : null; } catch (e) { prev = null; }
  // carry over what is still inside the window (absolute times rebuilt from the previous ages)
  const cols = { lat: [], lon: [], t: [], e: [] };
  if (prev && prev.gen && gen - prev.gen < WINDOW) {
    for (let i = 0; i < prev.n; i++) {
      const t = prev.gen - prev.age[i];
      if (t > gen - WINDOW) { cols.lat.push(prev.lat[i]); cols.lon.push(prev.lon[i]); cols.t.push(t); cols.e.push(prev.e[i]); }
    }
  } else prev = null;
  const backfill = Math.min(60, Number(env.LIGHTNING_BACKFILL_MIN) || 20) * 60;
  const sats = {};
  let fetched = 0;
  for (const sat of Object.keys(SATS)) {
    const last = prev && prev.sats && prev.sats[sat] && prev.sats[sat].lastKey;
    const from = last ? gen - WINDOW : gen - backfill;
    let keys = [];
    try { keys = await listKeys(sat, from, gen, last); } catch (e) { console.log("lightning list failed", sat, String(e)); }
    let files = [];
    try { files = await loadKeys(sat, keys, { concurrency: 6 }); } catch (e) { console.log("lightning load failed", sat, String(e)); files = []; }
    // only advance lastKey over the files that really arrived, so a failed file is tried again next time
    const got = files.length === keys.length ? files : [];
    const own = ownFlashes(sat, got);
    for (const k of Object.keys(cols)) cols[k].push(...own[k]);
    fetched += got.length;
    const lastDone = got.length ? got[got.length - 1] : null;
    sats[sat] = { sat: SATS[sat].tag, files: got.length, last: lastDone ? lastDone.end : (prev && prev.sats && prev.sats[sat] ? prev.sats[sat].last : null), lastKey: lastDone ? lastDone.key : (last || null) };
  }
  const { latest, density } = buildOutputs(cols, gen, WINDOW, sats, prev && prev.mask || []);
  const opt = { httpMetadata: { contentType: "application/json" } };
  await Promise.all([env.LIGHTNING.put(K_LATEST, JSON.stringify(latest), opt), env.LIGHTNING.put(K_DENSITY, JSON.stringify(density), opt)]);
  const info = { n: latest.n, newFiles: fetched, cells: density.x.length, ms: Date.now() - t0 };
  console.log("lightning", JSON.stringify(info));
  return info;
}

/** GET /api/lightning/latest.json and /api/lightning/density.json */
export async function serveLightning(request, env) {
  const name = new URL(request.url).pathname.endsWith("density.json") ? K_DENSITY : K_LATEST;
  const obj = await env.LIGHTNING.get(name);
  if (!obj) return new Response("{}", { status: 404, headers: { "content-type": "application/json" } });
  return new Response(obj.body, { headers: { "content-type": "application/json", "cache-control": "public, max-age=60", etag: obj.httpEtag } });
}
