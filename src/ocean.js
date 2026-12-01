/* Ocean routes for the Worker: NOAA NDBC buoy observations and DART tsunami buoys (both public domain, neither answers cross-origin requests, so a small cached Worker route).
   Everything else in the ocean layers is client-direct (NOAA CO-OPS and Canada CHS tide predictions, NASA GIBS) or static (public/data/static/*.json, built by pipeline/waves/*).

   Wire-up in worker.js (wrangler.toml already sends /api/* to the Worker first):
     import { ocean } from "./ocean.js";
     // in fetch(request, env, ctx), with the other /api routes:
     if (url.pathname.startsWith("/api/ocean/")) { const r = await ocean(request, env, ctx); if (r) return r; }
   Routes:
     GET /api/ocean/buoys     { updated, cols, o: { stationId: [time (unix s), wdir, wspd, gst, wvht, dpd, apd, mwd, pres, atmp, wtmp, dewp] } }   (null = missing; m/s, m, s, deg, hPa, C)
     GET /api/ocean/dart?id=52401   { id, t: [unix s...], h: [water column height m...] }   newest first, the last 12 samples (15 minute spacing)
   CPU: the buoy route splits a 97 KB text file (about 810 lines) once per 10 minutes per data center, the rest is served from the Cloudflare cache; the DART route reads one tiny file. */

const UA = "Earthdar/1.0 (+https://earthdar.com)";
const CORS = { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" };
const json = (body, maxAge) => new Response(JSON.stringify(body), { headers: { ...CORS, "cache-control": `public, max-age=${maxAge}` } });
const fail = (msg, status) => new Response(JSON.stringify({ error: msg }), { status, headers: { ...CORS, "cache-control": "no-store" } });

async function cached(request, ctx, ttl, make) {
  const cache = caches.default, key = new Request(new URL(request.url).toString(), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await make();
  if (res.ok) { const copy = new Response(res.body, res); copy.headers.set("cache-control", `public, max-age=${ttl}`); ctx.waitUntil(cache.put(key, copy.clone())); return copy; }
  return res;
}

/* latest_obs.txt columns: STN LAT LON YYYY MM DD hh mm WDIR WSPD GST WVHT DPD APD MWD PRES PTDY ATMP WTMP DEWP VIS TIDE ("MM" = missing) */
const PICK = [8, 9, 10, 11, 12, 13, 14, 15, 17, 18, 19];   // WDIR WSPD GST WVHT DPD APD MWD PRES ATMP WTMP DEWP
export async function buoys(request, ctx) {
  return cached(request, ctx, 600, async () => {
    const r = await fetch("https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt", { headers: { "user-agent": UA }, cf: { cacheTtl: 300 } });
    if (!r.ok) return fail("NDBC unavailable", 502);
    const o = {};
    for (const line of (await r.text()).split("\n")) {
      if (!line || line[0] === "#") continue;
      const c = line.trim().split(/\s+/);
      if (c.length < 20) continue;
      const vals = PICK.map((i) => (c[i] === "MM" ? null : +c[i]));
      if (vals.every((v) => v === null)) continue;
      o[c[0]] = [Date.UTC(+c[3], +c[4] - 1, +c[5], +c[6], +c[7]) / 1000, ...vals];
    }
    return json({ updated: new Date().toISOString(), cols: ["time", "wdir", "wspd", "gst", "wvht", "dpd", "apd", "mwd", "pres", "atmp", "wtmp", "dewp"], o }, 600);
  });
}

export async function dart(request, ctx) {
  const id = new URL(request.url).searchParams.get("id") || "";
  if (!/^[0-9A-Za-z]{5}$/.test(id)) return fail("id must be a 5 character station id", 400);
  return cached(request, ctx, 600, async () => {
    const r = await fetch(`https://www.ndbc.noaa.gov/data/realtime2/${id}.dart`, { headers: { "user-agent": UA }, cf: { cacheTtl: 300 } });
    if (!r.ok) return fail("no DART data for this station", 404);
    const t = [], h = [];
    for (const line of (await r.text()).split("\n")) {
      if (!line || line[0] === "#") continue;
      const c = line.trim().split(/\s+/);   // YY MM DD hh mm ss T HEIGHT
      if (c.length < 8 || t.length >= 12) continue;
      t.push(Date.UTC(+c[0], +c[1] - 1, +c[2], +c[3], +c[4]) / 1000); h.push(+c[7]);
    }
    return json({ id, t, h }, 600);
  });
}

/** Router for /api/ocean/*: returns a Response, or null for an unknown path. */
export async function ocean(request, env, ctx) {
  const p = new URL(request.url).pathname;
  if (request.method !== "GET") return null;
  if (p === "/api/ocean/buoys") return buoys(request, ctx);
  if (p === "/api/ocean/dart") return dart(request, ctx);
  return null;
}
