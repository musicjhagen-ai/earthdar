// GET /api/orbits: the small orbit file of the visible-pass pages (/satellite-passes, /satellite-passes/<city>, /starlink-train; public/js/sat-view.js).
// pipeline/sats/build-orbits.mjs (GitHub Actions, .github/workflows/orbits.yml, every 6 hours) writes R2 earthdar-gfs orbits/orbits.json from CelesTrak: the ISS, Tiangong,
// Hubble and the newest Starlink launches, about 45 KB (15 KB gzipped). The Worker only passes it on: the first request in a data center reads R2, the rest of the
// half hour is answered from the Cache API, and no visitor's browser ever asks CelesTrak. Until the first run has written the file this answers 404 and the page
// falls back to the copy committed with the site (/data/static/orbits-seed.json).
const KEY = "orbits/orbits.json";
const HEADERS = { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=1800" };

export async function orbitsRoute(request, env, ctx) {
  const cache = caches.default, key = new Request(new URL("/api/orbits", request.url).toString(), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;
  const obj = env.GFS ? await env.GFS.get(KEY) : null;
  if (!obj) return new Response(JSON.stringify({ error: "no orbit data yet" }), { status: 404, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60" } });
  const res = new Response(obj.body, { headers: HEADERS });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}

// GET /api/iss: only the ISS element set from the same R2 orbit file (about 200 bytes), for the moving Earth background of the site pages
// (public/js/earthbg.js). Cached like /api/orbits; 404 until the orbit job has run (the background then uses the element set it carries).
export async function issRoute(request, env, ctx) {
  const cache = caches.default, key = new Request(new URL("/api/iss", request.url).toString(), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;
  const obj = env.GFS ? await env.GFS.get(KEY) : null;
  const iss = obj ? ((await obj.json()).fixed || []).find((f) => f.id === 25544) : null;
  if (!iss) return new Response(JSON.stringify({ error: "no orbit data yet" }), { status: 404, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=60" } });
  const res = new Response(JSON.stringify({ row: iss.row }), { headers: HEADERS });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}
