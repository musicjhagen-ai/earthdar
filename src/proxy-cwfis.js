// GET /api/cwfis?<WMS parameters>: the Canadian Wildland Fire Information System (CWFIS, Natural Resources Canada) WMS, relayed by the Worker.
// Why: MapLibre loads raster tiles with fetch, so the browser needs CORS headers, and the CWFIS gateway sends none (and answers 502 now and then).
// Only these WMS calls are relayed (no open proxy): GetMap (a PNG tile) and GetFeatureInfo (JSON) for the layer public:m3_polygons_current.
// Caching: a good answer is kept at the edge for 30 minutes (Cache-Control) and a second copy for 24 hours; when CWFIS fails, that older copy is
// served with the header x-cwfis-stale: 1. With no copy at all the answer is 502 (no body, never cached), which MapLibre reports as a source error:
// the client shows "Canada fire polygons unavailable" (public/js/layers/fire.js).
const UA = "Earthdar/1.0 (+https://earthdar.com)";
const UPSTREAM = "https://cwfis.cfs.nrcan.gc.ca/geoserver/public/wms";
const LAYERS = new Set(["public:m3_polygons_current"]);
const PARAMS = ["service", "version", "request", "layers", "query_layers", "styles", "crs", "bbox", "width", "height", "format", "transparent", "info_format", "i", "j", "feature_count"];
const FRESH_S = 1800, STALE_S = 86400, TIMEOUT_MS = 15000;

/** The upstream URL for a request's parameters, or null when the call is not one we relay. */
export function cwfisUpstream(search) {
  const p = new URLSearchParams(search), q = new URLSearchParams();
  for (const k of PARAMS) { const v = p.get(k); if (v != null) q.set(k, v); }
  const req = (q.get("request") || "").toLowerCase(), svc = (q.get("service") || "WMS").toUpperCase();
  if (svc !== "WMS" || (req !== "getmap" && req !== "getfeatureinfo")) return null;
  const layers = (q.get(req === "getmap" ? "layers" : "query_layers") || "").split(",");
  if (!layers.length || !layers.every((l) => LAYERS.has(l))) return null;
  if (!/^-?[\d.]+(,-?[\d.]+){3}$/.test(q.get("bbox") || "")) return null;
  for (const k of ["width", "height"]) { const n = Number(q.get(k)); if (!Number.isInteger(n) || n < 1 || n > 1024) return null; }
  const fmt = req === "getmap" ? q.get("format") : q.get("info_format");
  if (req === "getmap" && fmt !== "image/png") return null;
  if (req === "getfeatureinfo" && fmt !== "application/json") return null;
  q.set("service", "WMS");
  return UPSTREAM + "?" + q.toString();
}

export async function cwfisProxy(request, ctx) {
  const up = cwfisUpstream(new URL(request.url).search);
  if (!up) return new Response("bad WMS request", { status: 400, headers: { "cache-control": "no-store" } });
  const cache = caches.default;
  const key = new Request("https://earthdar.internal/cwfis?" + encodeURIComponent(up), { method: "GET" });
  const keyStale = new Request(key.url + "#stale", { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;
  let res = null;
  try { res = await fetch(up, { headers: { "user-agent": UA, accept: "image/png,application/json,*/*" }, signal: AbortSignal.timeout(TIMEOUT_MS) }); } catch (e) { console.log("cwfis: " + e.message); }
  const type = res && res.headers.get("content-type") || "";
  // a GeoServer error comes as XML with status 200: only an image or JSON counts
  if (res && res.ok && /^(image\/png|application\/json)/.test(type)) {
    const body = await res.arrayBuffer();
    const mk = (age) => new Response(body, { headers: { "content-type": type.split(";")[0], "access-control-allow-origin": "*", "cache-control": "public, max-age=" + age } });
    if (ctx && ctx.waitUntil) { ctx.waitUntil(cache.put(key, mk(FRESH_S))); ctx.waitUntil(cache.put(keyStale, mk(STALE_S))); }
    return mk(FRESH_S);
  }
  console.log("cwfis: upstream " + (res ? res.status + " " + type : "failed"));
  const old = await cache.match(keyStale);
  if (old) { const r = new Response(old.body, old); r.headers.set("cache-control", "public, max-age=120"); r.headers.set("x-cwfis-stale", "1"); return r; }
  return new Response(null, { status: 502, headers: { "cache-control": "no-store", "access-control-allow-origin": "*" } });
}
