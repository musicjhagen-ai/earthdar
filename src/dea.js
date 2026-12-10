// Australian open data for the layers in public/js/layers/australia.js.
//
//   /api/dea/hotspots?hours=6|24|72&conf=all|50|80[&bbox=w,s,e,n]
//        Geoscience Australia DEA Hotspots (Himawari-9 every 10 minutes plus the polar satellites; CC BY 4.0, credit Geoscience Australia; not for safety of life).
//        The service holds 100,000+ points for three days in summer, has no CORS headers, and the browser cannot draw that many, so this passes ONE filtered request through
//        (newest first, at most MAX_HOTSPOTS, only the fields the map uses) and the answer says how many matched (numberMatched) so the map can say it shows the newest part.
//        The body is not parsed here (it streams through), so it costs the Worker no CPU.
//   /api/dea/waves
//        Queensland Coastal Data System, observed waves and sea temperature, last 7 days, 30-minute readings (CC BY 4.0, State of Queensland).
//        1 MB of CSV -> { updated, sites: [{ name, id, lat, lon, t (s since epoch), hs, hmax, tp, tz, sst, dir, series: [[t, hs], ...] hourly, last 48 h }] }.
//
// Wire it in worker.js:   import { deaRoute } from "./dea.js";
//                         if (url.pathname.startsWith("/api/dea/")) return deaRoute(request, env, ctx);

const UA = "Earthdar/1.0 (+https://earthdar.com)";
const TIMEOUT_MS = 20000;
const WFS = "https://hotspots.dea.ga.gov.au/geoserver/public/wfs";
const WAVES = "https://apps.des.qld.gov.au/data-sets/waves/wave-7dayopdata.csv";
export const MAX_HOTSPOTS = 6000;
const HOURS = [6, 24, 72];
const AU_BOX = [110, -45, 156, -8];

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" };

/** the DEA WFS request for the parameters (all validated; anything else falls back to a default). now = ms, rounded down to 10 minutes so the cache key repeats */
export function hotspotUrl(params, now) {
  const get = (k) => (params instanceof URLSearchParams ? params.get(k) : params[k]);
  let hours = Number(get("hours")); if (!HOURS.includes(hours)) hours = 6;
  const confRaw = String(get("conf") || "all"), conf = confRaw === "50" || confRaw === "80" ? Number(confRaw) : 0;
  let box = AU_BOX;
  const b = String(get("bbox") || "").split(",").map(Number);
  if (b.length === 4 && b.every(Number.isFinite) && b[0] < b[2] && b[1] < b[3]) box = [Math.max(AU_BOX[0], b[0]), Math.max(AU_BOX[1], b[1]), Math.min(AU_BOX[2], b[2]), Math.min(AU_BOX[3], b[3])];
  if (box[0] >= box[2] || box[1] >= box[3]) box = AU_BOX;
  const since = new Date(Math.floor((now - hours * 3600e3) / 600e3) * 600e3).toISOString().replace(/\.\d+Z$/, "Z");
  const cql = ["datetime>'" + since + "'", conf ? "confidence>=" + conf : "", "BBOX(location," + box.map((v) => Number(v.toFixed(1))).join(",") + ",'EPSG:4326')"].filter(Boolean).join(" AND ");
  const q = new URLSearchParams({
    service: "WFS", version: "2.0.0", request: "GetFeature", typeName: "public:hotspots_three_days", outputFormat: "application/json",
    propertyName: "location,datetime,confidence,satellite,power,australian_state", sortBy: "datetime D", count: String(MAX_HOTSPOTS), cql_filter: cql,
  });
  return WFS + "?" + q.toString();
}

/** one CSV line -> fields (the Queensland file has no quoted commas; names are trimmed) */
export function parseWaves(csv, nowMs) {
  const lines = String(csv).split(/\r?\n/);
  const head = lines.findIndex((l) => /^Site\s*,/.test(l));
  if (head < 0) return { updated: "", sites: [] };
  const num = (v) => { const n = Number(v); return Number.isFinite(n) && n > -90 ? n : null; };   // -99.9 = no reading
  const bySite = new Map();
  for (let i = head + 1; i < lines.length; i++) {
    const c = lines[i].split(",");
    if (c.length < 12) continue;
    const t = Number(c[2]);
    if (!Number.isFinite(t)) continue;
    const name = c[0].trim();
    let s = bySite.get(name);
    if (!s) bySite.set(name, (s = { name, id: c[1].trim(), rows: [] }));
    s.rows.push({ t, lat: Number(c[4]), lon: Number(c[5]), hs: num(c[6]), hmax: num(c[7]), tp: num(c[8]), tz: num(c[9]), sst: num(c[10]), dir: num(c[11]) });
  }
  const sites = [];
  let newest = 0;
  for (const s of bySite.values()) {
    s.rows.sort((a, b) => a.t - b.t);
    const last = s.rows[s.rows.length - 1];
    if (!last || !Number.isFinite(last.lat) || !Number.isFinite(last.lon)) continue;
    newest = Math.max(newest, last.t);
    const from = last.t - 48 * 3600, series = [];
    let lastHour = -1;
    for (const r of s.rows) { const h = Math.floor(r.t / 3600); if (r.t >= from && r.hs !== null && h !== lastHour) { series.push([r.t, r.hs]); lastHour = h; } }
    sites.push({ name: s.name, id: s.id, lat: last.lat, lon: last.lon, t: last.t, hs: last.hs, hmax: last.hmax, tp: last.tp, tz: last.tz, sst: last.sst, dir: last.dir, series });
  }
  sites.sort((a, b) => a.name.localeCompare(b.name));
  return { updated: newest ? new Date(newest * 1000).toISOString() : "", sites };
}

function reply(body, status, maxAge) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": status === 200 ? "public, max-age=" + maxAge : "no-store" } });
}

async function upstream(url, ttl) {
  return fetch(url, { headers: { "user-agent": UA, accept: "*/*" }, signal: AbortSignal.timeout(TIMEOUT_MS), cf: { cacheTtl: ttl, cacheEverything: true } });
}

export async function deaRoute(request, env, ctx) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "GET") return reply({ error: "GET only" }, 405);
  const name = url.pathname.replace(/^\/api\/dea\//, "").replace(/\/$/, "");
  if (name !== "hotspots" && name !== "waves") return reply({ error: "not found" }, 404);
  const cache = caches.default, now = Date.now();
  const target = name === "hotspots" ? hotspotUrl(url.searchParams, now) : WAVES;
  const key = new Request(url.origin + url.pathname + "?" + (name === "hotspots" ? target.split("?")[1] : ""), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    const ttl = name === "hotspots" ? 600 : 900;
    const r = await upstream(target, ttl);
    if (!r.ok) return reply({ error: "source answered " + r.status }, 502);
    let res;
    if (name === "hotspots") {
      res = new Response(r.body, { status: 200, headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=" + ttl } });
    } else {
      res = reply(parseWaves(await r.text(), now), 200, ttl);
    }
    if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) {
    return reply({ error: "source unreachable" }, 502);
  }
}
