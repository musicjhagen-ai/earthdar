// Earthdar live stations: Worker routes for the sources that have no CORS (the browser cannot call them directly).
// Wire it in worker.js with one route, for example:
//
//   import { stationsApi } from "./stations.js";
//   if (url.pathname.startsWith("/api/stations/")) return stationsApi(url, env, ctx);
//
// Routes (GET):
//   /api/stations/buoys   NOAA NDBC latest observations: moored buoys, C-MAN coastal stations and ships' fixed platforms, about 800 points
//                         -> { time, fields: ["id","lat","lon","t","td","wdir","wspd","wgst","p","wt","wh","vis","obs"], rows: [[...]] }
//                            t / td / wt degrees C, wdir degrees, wspd / wgst m/s, p hPa, wh wave height m, vis km, obs seconds since 1970 (UTC)
//
// Everything else the stations and rivers layers need (JMA, IMGW, GeoSphere Austria, MeteoSwiss, SMHI, Buienradar, ECCC, NWS river gauges,
// PEGELONLINE, Environment Agency) is called by the browser directly (all of them send CORS headers).
//
// Source: NOAA National Data Buoy Center, public domain ("NOAA/NWS data are in the public domain", weather.gov/disclaimer).
// Cost: one upstream call per 10 minutes (Cloudflare caches the answer), one Worker request per visitor per 10 minutes at most
// (the layer asks no more often than that). The free plan counts every Worker request against its 100,000 a day.

const UA = "Earthdar/1.0 (+https://earthdar.com)";
const TTL = 600;
const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" };

function reply(body, maxAge, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": status === 200 ? `public, max-age=${maxAge}, stale-while-revalidate=600` : "no-store" },
  });
}

const FIELDS = ["id", "lat", "lon", "t", "td", "wdir", "wspd", "wgst", "p", "wt", "wh", "vis", "obs"];

/** latest_obs.txt (two header lines, then fixed whitespace columns, "MM" = missing) -> compact rows */
export function parseNdbc(text) {
  const num = (s, d = 1) => { if (s === undefined || s === "MM" || s === "") return null; const v = Number(s); return Number.isFinite(v) ? Math.round(v * 10 ** d) / 10 ** d : null; };
  const rows = [];
  for (const line of text.split("\n")) {
    if (!line || line[0] === "#") continue;
    const c = line.trim().split(/\s+/);
    if (c.length < 19) continue;
    const lat = num(c[1], 3), lon = num(c[2], 3);
    if (lat === null || lon === null) continue;
    const obs = Date.UTC(+c[3], +c[4] - 1, +c[5], +c[6], +c[7]) / 1000;
    const vis = num(c[20]);
    const row = [c[0], lat, lon, num(c[17]), num(c[19]), num(c[8], 0), num(c[9]), num(c[10]), num(c[15]), num(c[18]), num(c[11]), vis === null ? null : Math.round(vis * 1.852 * 10) / 10, obs];
    if (row.slice(3, 11).every((v) => v === null)) continue;   // a platform that reported nothing useful
    rows.push(row);
  }
  return { fields: FIELDS, rows };
}

async function buoys() {
  const r = await fetch("https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt", { headers: { "user-agent": UA }, signal: AbortSignal.timeout(20000), cf: { cacheTtl: TTL, cacheEverything: true } });
  if (!r.ok) throw new Error("ndbc answered " + r.status);
  const out = parseNdbc(await r.text());
  const newest = out.rows.reduce((m, x) => Math.max(m, x[12] || 0), 0);
  return { time: newest, ...out };
}

export async function stationsApi(url, env, ctx) {
  const route = url.pathname.replace(/\/+$/, "").split("/").pop();
  if (route !== "buoys") return reply({ error: "not found" }, 0, 404);
  try {
    const key = new Request(url.origin + "/api/stations/buoys", { method: "GET" });
    const cache = typeof caches !== "undefined" ? caches.default : null;
    const hit = cache && (await cache.match(key));
    if (hit) return hit;
    const res = reply(await buoys(), TTL);
    if (cache && ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) {
    return reply({ error: "buoy source unavailable" }, 0, 502);
  }
}
