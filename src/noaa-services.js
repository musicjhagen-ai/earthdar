// Worker handlers for the US / Canada weather layers in public/js/layers/noaa-services.js (builder W7c, 2026-12-10).
// Only what a browser cannot fetch itself goes through here (no CORS header on the source) or what is slow enough to deserve a shared cache:
//    GET /api/faa-delays       FAA airport status (nasstatus.faa.gov XML, no CORS) as JSON         cached 2 min
//    GET /api/nhc-storms       NHC CurrentStorms.json (no CORS)                                     cached 10 min
//    GET /api/geomet-times     the time steps of one ECCC GeoMet WMS layer (GetCapabilities of ONE layer takes 10 to 70 s)  cached 30 min
// The NOAA ArcGIS map services (mapservices.weather.noaa.gov) and ECCC GeoMet tiles send CORS headers: the browser calls them directly.
//
// WIRING (src/worker.js), inside fetch():
//   import { serveNoaaServices } from "./noaa-services.js";
//   if (/^\/api\/(faa-delays|nhc-storms|geomet-times)$/.test(url.pathname)) return serveNoaaServices(request, env, ctx);
// Every handler is (request, env, ctx) => Response and never throws: a failed source answers 502 with { error }.

const UA = "Mozilla/5.0 (compatible; Earthdar/1.0; +https://earthdar.com)";
const JSON_HEADERS = (maxAge) => ({ "content-type": "application/json; charset=utf-8", "cache-control": "public, max-age=" + maxAge, "access-control-allow-origin": "*" });
const reply = (obj, maxAge, status = 200) => new Response(JSON.stringify(obj), { status, headers: status === 200 ? JSON_HEADERS(maxAge) : { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "access-control-allow-origin": "*" } });

/** one shared edge cache for every handler: fetch `upstream` once per ttl seconds, build the answer with `make(text)` */
async function cached(request, ctx, ttl, upstream, make, fetchOpts = {}) {
  const store = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request(new URL(request.url).toString(), { method: "GET" });
  if (store) { const hit = await store.match(key); if (hit) return hit; }
  let text;
  try {
    const r = await fetch(upstream, { headers: { "user-agent": UA, accept: "*/*" }, cf: { cacheTtl: ttl, cacheEverything: true }, signal: AbortSignal.timeout(fetchOpts.timeout || 20000) });
    if (!r.ok) return reply({ error: "source answered " + r.status }, 0, 502);
    text = await r.text();
  } catch (e) { return reply({ error: "source not reachable" }, 0, 502); }
  let out;
  try { out = make(text); } catch (e) { return reply({ error: "source not readable" }, 0, 502); }
  const res = reply(out, ttl);
  if (store && ctx && ctx.waitUntil) ctx.waitUntil(store.put(key, res.clone()));
  return res;
}

/* ------------------------------------------------------------------ FAA airport status */

const tag = (s, name) => { const m = new RegExp("<" + name + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + name + ">").exec(s); return m ? decode(m[1].trim()) : ""; };
const decode = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");
const minutes = (s) => { // "2 hours and 31 minutes" -> 151, "45 minutes" -> 45, "" -> null
  if (!s) return null;
  const h = /(\d+)\s*hour/.exec(s), m = /(\d+)\s*min/.exec(s);
  if (!h && !m) return null;
  return (h ? Number(h[1]) * 60 : 0) + (m ? Number(m[1]) : 0);
};

/** nasstatus.faa.gov/api/airport-status-information (XML) -> { updated, items: [{ arpt, kind, reason, avg?, max?, trend?, dir?, start?, reopen?, end? }] }
 *  kind: "ground-stop" | "ground-delay" | "delay" | "closure" | "other". Closures are notices (NOTAMs) that often run for months: they come last.
 *  Several Delay_type blocks may share a name (closures appear twice): they are all read. */
export function parseFaaStatus(xml) {
  const items = [];
  const blocks = String(xml).match(/<Delay_type>[\s\S]*?<\/Delay_type>/g) || [];
  for (const b of blocks) {
    const name = tag(b, "Name"), lower = name.toLowerCase();
    if (/ground stop/.test(lower)) {
      for (const e of b.match(/<Program>[\s\S]*?<\/Program>/g) || []) items.push({ arpt: tag(e, "ARPT"), kind: "ground-stop", reason: tag(e, "Reason"), end: tag(e, "End_Time") });
    } else if (/ground delay/.test(lower)) {
      for (const e of b.match(/<Ground_Delay>[\s\S]*?<\/Ground_Delay>/g) || []) items.push({ arpt: tag(e, "ARPT"), kind: "ground-delay", reason: tag(e, "Reason"), avg: minutes(tag(e, "Avg")), max: minutes(tag(e, "Max")) });
    } else if (/arrival\/departure|delay info/.test(lower)) {
      for (const e of b.match(/<Delay>[\s\S]*?<\/Delay>/g) || []) {
        const ad = /<Arrival_Departure\s+Type="([^"]*)"/.exec(e);
        items.push({ arpt: tag(e, "ARPT"), kind: "delay", reason: tag(e, "Reason"), dir: ad ? ad[1] : "", min: minutes(tag(e, "Min")), max: minutes(tag(e, "Max")), trend: tag(e, "Trend") });
      }
    } else if (/closure/.test(lower)) {
      for (const e of b.match(/<Airport>[\s\S]*?<\/Airport>/g) || []) items.push({ arpt: tag(e, "ARPT"), kind: "closure", reason: tag(e, "Reason"), start: tag(e, "Start"), reopen: tag(e, "Reopen") });
    } else {
      for (const e of b.match(/<ARPT>[\s\S]*?<\/ARPT>/g) || []) items.push({ arpt: decode(e.replace(/<[^>]*>/g, "")), kind: "other", reason: name });
    }
  }
  return { updated: tag(xml, "Update_Time"), items: items.filter((i) => /^[A-Z0-9]{3,4}$/.test(i.arpt)) };
}

export function serveFaaDelays(request, env, ctx) {
  return cached(request, ctx, 120, "https://nasstatus.faa.gov/api/airport-status-information", parseFaaStatus);
}

/* ------------------------------------------------------------------ NHC active storms */

/** CurrentStorms.json -> the fields the map list needs (an empty list in the off-season is normal) */
export function parseNhcStorms(text) {
  const j = JSON.parse(text);
  const storms = (j.activeStorms || []).map((s) => ({
    id: s.id, name: s.name, classification: s.classification, intensity: s.intensity, pressure: s.pressure,
    lat: s.latitudeNumeric, lon: s.longitudeNumeric, dir: s.movementDir, speed: s.movementSpeed, updated: s.lastUpdate,
  })).filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon));
  return { storms };
}
export function serveNhcStorms(request, env, ctx) {
  return cached(request, ctx, 600, "https://www.nhc.noaa.gov/CurrentStorms.json", parseNhcStorms);
}

/* ------------------------------------------------------------------ ECCC GeoMet time steps */

// Layer names are taken from the ECCC layer list / the layers' own GetCapabilities; only these may be asked (an open proxy is not wanted)
export const GEOMET_LAYERS = new Set(["HRDPS.CONTINENTAL_TT", "HRDPS.CONTINENTAL_PR", "HRDPS.CONTINENTAL_UU", "RAQDPS.SFC_PM2.5", "Lightning_2.5km_Density"]);

/** the time dimension of a GetCapabilities answer ("2026-12-10T12:00:00Z/2026-12-12T12:00:00Z/PT1H") -> { start, end, stepMin, def } (ISO strings) */
export function parseGeometTime(xml) {
  const m = /<Dimension\s+name="time"[^>]*?(?:default="([^"]*)")?[^>]*>([^<]*)</.exec(String(xml));
  if (!m) throw new Error("no time dimension");
  const def = m[1] || (/default="([^"]*)"/.exec(m[0]) || [])[1] || "";
  const first = m[2].trim().split(",")[0].split("/");
  if (first.length < 3) throw new Error("not a range");
  const last = m[2].trim().split(",").pop().split("/");
  const step = /^PT(?:(\d+)H)?(?:(\d+)M)?$/.exec(first[2]);
  if (!step) throw new Error("unknown step " + first[2]);
  return { start: first[0], end: last[1] || first[1], stepMin: (Number(step[1] || 0) * 60) + Number(step[2] || 0), def };
}

export function serveGeometTimes(request, env, ctx) {
  const layer = new URL(request.url).searchParams.get("layer") || "";
  if (!GEOMET_LAYERS.has(layer)) return Promise.resolve(reply({ error: "unknown layer" }, 0, 400));
  const up = "https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetCapabilities&layer=" + encodeURIComponent(layer);
  return cached(request, ctx, 1800, up, parseGeometTime, { timeout: 90000 });
}

/* ------------------------------------------------------------------ router */

export function serveNoaaServices(request, env, ctx) {
  const p = new URL(request.url).pathname;
  if (p === "/api/faa-delays") return serveFaaDelays(request, env, ctx);
  if (p === "/api/nhc-storms") return serveNhcStorms(request, env, ctx);
  if (p === "/api/geomet-times") return serveGeometTimes(request, env, ctx);
  return Promise.resolve(new Response("not found", { status: 404 }));
}
