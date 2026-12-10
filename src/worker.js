import { serveGfs } from "./gfs.js";
import { radio } from "./radio.js";
import { regionProxy } from "./regions.js";
import { transitRoute } from "./transit.js";   // /api/transit/<feed>: live transit vehicle positions relayed as GTFS-Realtime bytes
import { ownerRoute, archiveStats } from "./owner.js";
import { stationsApi } from "./stations.js";
import { metar } from "./aviation.js";
import { ocean } from "./ocean.js";
import { warningsCron, serveWarnings } from "./warnings.js";
import { eventsRoute } from "./events-route.js";
import { pushRoute } from "./push.js";
import { todayRoute } from "./today-route.js";   // /today, /today/<date>, /today/archive, /feeds/*.xml, /sitemap-today.xml (R2 today/*)
import { orbitsRoute, issRoute } from "./orbits.js";
import { fx, advisories } from "./worldstats.js";   // /api/fx (ECB rates) and /api/advisories (US State Department), cached 6 h
import { gdacsRoute, refreshGdacs } from "./gdacs.js";   // /api/gdacs: GDACS alerts kept in R2, refreshed by the cron, served stale-while-revalidate
import { cwfisProxy } from "./proxy-cwfis.js";   // /api/cwfis?<WMS params>: Canadian fire polygons (CWFIS WMS) relayed with CORS and a stale copy
import { countUpstream, ADSB } from "./quota.js";   // counts our real requests to adsb.lol per day; one email to the owner at 400
import { jmaRoute } from "./jma.js";   // /api/jma/warnings: Japan Meteorological Agency warnings, cached 5 minutes
import { deaRoute } from "./dea.js";   // /api/dea/hotspots, /api/dea/waves: Geoscience Australia hotspots and Queensland wave buoys
import { handleEurope } from "./europe.js";   // /api/eu/*: Meteosat and MTG pictures, avalanche bulletins, gauges
import { serveNoaaServices } from "./noaa-services.js";   // /api/faa-delays, /api/nhc-storms, /api/geomet-times

// Earthdar API. Every route is a GET that fetches one free public source, trims it, and lets Cloudflare's cache absorb the traffic.
//   /api/status                          what is on, and where each layer's data comes from
//   /api/geo                             the visitor's approximate position {lat, lon} in whole degrees, private to the browser (the landing page logo)
//   /api/push                            POST / DELETE: save or remove one browser's push alerts (src/push.js; the sending runs in a GitHub Action)
//   /api/quakes?range=hour|day|week|month&min=all|1.0|2.5|4.5|significant     USGS earthquakes (public domain)
//   /api/flights?lat=&lon=&dist=         aircraft near a point, max 250 nautical miles (adsb.lol, ODbL)
//   /api/fx                              euro reference rates (European Central Bank), cached 6 h; /api/advisories: US travel advisories (State Department), cached 6 h (src/worldstats.js)
//   /api/gdacs                           GDACS orange/red alerts (GeoJSON), stored in R2, refreshed every 30 min (src/gdacs.js)
//   /api/cwfis?<WMS params>              Canadian fire polygons, CWFIS WMS relayed (src/proxy-cwfis.js)
//   /api/radar/maps                      radar frame list (LibreWXR, RainViewer-compatible); tiles are proxied below
//   /api/radar/tile/<path>               one radar tile
// Event pages filled from R2: /hurricanes/<year>[/<name>], /earthquakes/<date-mag-place>, /earthquakes/significant, /sitemap-events.xml (src/events-route.js).
// Today on Earth, filled from R2: /today, /today/<date>, /today/archive[/<year>], /feeds/today.xml, /feeds/events.xml, /sitemap-today.xml (src/today-route.js).
// Everything else is served from ./public.

const R2_DATA = new Set(["gfs", "radio", "cams", "traffic", "ev", "air", "airfc", "waves", "aurora", "water", "ecmwf", "icon", "lightning"]);   // /data/<prefix>/... files kept in R2 (wrangler.toml run_worker_first must list the same prefixes)
const RADAR_ORIGIN_DEFAULT = "https://api.librewxr.net";
const UA = "Earthdar/1.0 (+https://earthdar.com)";

const JSON_HEADERS = {
  "content-type": "application/json; charset=utf-8",
  "access-control-allow-origin": "*",
};

function json(body, status = 200, maxAge = 60) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...JSON_HEADERS, "cache-control": `public, max-age=${maxAge}` },
  });
}

function bad(message, status = 400) {
  return json({ error: message }, status, 0);
}

// The storms active now, with their tracks [[lon, lat, kt, mb, time]], from what the events job keeps in R2 (pipeline/events/build-events.mjs: IBTrACS,
// NHC and JTWC). NOAA's IBTrACS "ACTIVE" file the Storm Tracks layer used to read in the browser is gone (404 since late 2026).
async function activeStorms(env) {
  const get = async (k) => { const o = await env.GFS.get(k); return o ? o.json() : null; };
  const idx = await get("events/storms/index.json");
  const act = ((idx && idx.storms) || []).filter((s) => s.active);
  const recs = await Promise.all(act.map((s) => get("events/storms/" + s.year + "/" + s.slug + ".json").catch(() => null)));
  const storms = recs.filter((r) => r && r.track && r.track.length).map((r) => ({ id: r.key, name: r.name, basin: r.basin, track: r.track, page: "/hurricanes/" + r.year + "/" + r.slug }));
  return json({ storms, generated: idx && idx.generated }, 200, 600);
}

// Cache API wrapper: the same URL within `ttl` seconds is answered from Cloudflare's cache and never reaches the source.
async function cached(request, ctx, ttl, make) {
  const cache = caches.default;
  const key = new Request(new URL(request.url).toString(), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;
  const res = await make();
  if (res.ok) {
    const copy = new Response(res.body, res);
    copy.headers.set("cache-control", `public, max-age=${ttl}`);
    ctx.waitUntil(cache.put(key, copy.clone()));
    return copy;
  }
  return res;
}

async function upstream(url, init = {}) {
  return fetch(url, { ...init, headers: { "user-agent": UA, ...(init.headers || {}) }, cf: { cacheTtl: 30 } });
}

// ---------- earthquakes ----------
const QUAKE_RANGES = new Set(["hour", "day", "week", "month"]);
const QUAKE_MINS = new Set(["all", "1.0", "2.5", "4.5", "significant"]);

async function quakes(url) {
  const range = url.searchParams.get("range") || "day";
  const min = url.searchParams.get("min") || "2.5";
  if (!QUAKE_RANGES.has(range)) return bad("range must be hour, day, week or month");
  if (!QUAKE_MINS.has(min)) return bad("min must be all, 1.0, 2.5, 4.5 or significant");
  const res = await upstream(`https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/${min}_${range}.geojson`);
  if (!res.ok) return bad("earthquake source unavailable", 502);
  const data = await res.json();
  const features = (data.features || []).map((f) => ({
    type: "Feature",
    id: f.id,
    geometry: f.geometry,
    properties: {
      mag: f.properties.mag,
      place: f.properties.place,
      time: f.properties.time,
      depth: f.geometry && f.geometry.coordinates ? f.geometry.coordinates[2] : null,
      tsunami: f.properties.tsunami || 0,
      url: f.properties.url,
    },
  }));
  return json({ type: "FeatureCollection", generated: data.metadata && data.metadata.generated, count: features.length, features }, 200, 60);
}

// ---------- flights ----------
async function flights(url, env, ctx) {
  const lat = Number(url.searchParams.get("lat"));
  const lon = Number(url.searchParams.get("lon"));
  const dist = Math.min(250, Math.max(1, Number(url.searchParams.get("dist")) || 100));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return bad("lat and lon are required");
  const res = await upstream(`https://api.adsb.lol/v2/point/${lat.toFixed(2)}/${lon.toFixed(2)}/${Math.round(dist)}`);
  if (res.headers.get("cf-cache-status") !== "HIT") ctx.waitUntil(countUpstream(env, ADSB));   // only requests that reached adsb.lol
  if (!res.ok) return bad("flight source unavailable", 502);
  const data = await res.json();
  const aircraft = (data.ac || [])
    .filter((a) => typeof a.lat === "number" && typeof a.lon === "number")
    .map((a) => ({
      hex: a.hex,
      flight: (a.flight || "").trim(),
      type: a.t || "",
      reg: a.r || "",
      lat: a.lat,
      lon: a.lon,
      alt: a.alt_baro === "ground" ? 0 : a.alt_baro ?? null,
      gs: a.gs ?? null,
      track: a.track ?? a.true_heading ?? 0,
    }));
  return json({ now: data.now, count: aircraft.length, aircraft }, 200, 10);
}

// ---------- weather radar ----------
async function radarMaps(url, env) {
  const origin = env.RADAR_ORIGIN || RADAR_ORIGIN_DEFAULT;
  const res = await upstream(`${origin}/public/weather-maps.json`);
  if (!res.ok) return bad("radar source unavailable", 502);
  const data = await res.json();
  data.host = `${url.origin}/api/radar/tile`;
  return json(data, 200, 120);
}

async function radarTile(url, env) {
  const origin = env.RADAR_ORIGIN || RADAR_ORIGIN_DEFAULT;
  const path = url.pathname.slice("/api/radar/tile".length);
  if (!/^\/[A-Za-z0-9_\/.-]+\.(png|webp)$/.test(path) || path.includes("..")) return bad("bad tile path");
  const res = await upstream(`${origin}${path}`);
  if (!res.ok) return new Response(null, { status: res.status === 404 ? 404 : 502 });
  return new Response(res.body, {
    headers: {
      "content-type": res.headers.get("content-type") || "image/png",
      "access-control-allow-origin": "*",
      "cache-control": "public, max-age=300",
    },
  });
}

// ---------- point forecast (MET Norway Locationforecast: global, CC BY 4.0 / NLOD, commercial use allowed with credit) ----------
async function point(url) {
  const lat = Number(url.searchParams.get("lat")), lon = Number(url.searchParams.get("lon"));
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return bad("lat and lon are required");
  const res = await upstream(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${lat.toFixed(2)}&lon=${lon.toFixed(2)}`);
  if (!res.ok) return bad("forecast source unavailable", 502);
  const d = await res.json();
  const ts = (d.properties && d.properties.timeseries) || [];
  const series = ts.slice(0, 72).map((t) => {
    const i = t.data.instant.details, n1 = t.data.next_1_hours, n6 = t.data.next_6_hours;
    return {
      time: t.time, temp: i.air_temperature, wind: i.wind_speed, dir: i.wind_from_direction, gust: i.wind_speed_of_gust ?? null, rh: i.relative_humidity, pres: i.air_pressure_at_sea_level, cloud: i.cloud_area_fraction,
      precip: n1 ? n1.details.precipitation_amount : n6 ? n6.details.precipitation_amount / 6 : null, symbol: n1 ? n1.summary.symbol_code : n6 ? n6.summary.symbol_code : null,
    };
  });
  return json({ lat, lon, updated: d.properties && d.properties.meta && d.properties.meta.updated_at, credit: "Weather data: MET Norway", series }, 200, 600);
}

// ---------- satellites (CelesTrak orbits, cached 2 h: they ask for one download per group every few hours) ----------
const SAT_GROUPS = new Set(["stations", "weather", "gps-ops", "starlink"]);
async function sats(url) {
  const group = url.searchParams.get("group") || "stations";
  if (!SAT_GROUPS.has(group)) return bad("unknown satellite group");
  const res = await upstream(`https://celestrak.org/NORAD/elements/gp.php?GROUP=${group}&FORMAT=tle`);
  if (!res.ok) return bad("satellite source unavailable", 502);
  return new Response(res.body, { headers: { "content-type": "text/plain; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "public, max-age=7200" } });
}

// ---------- visitor location (the radar-globe logo on the landing page, public/js/logo.js) ----------
// Where Cloudflare puts the visitor, to whole degrees (about 100 km): no city, no IP, nothing logged or stored. It must never be cached for everyone:
// the answer is private to the visitor's browser (cache-control: private) and this route does not use the shared cache. Cost: one Worker request per
// landing visit (the free plan allows 100,000 a day); the browser keeps the answer in sessionStorage and the HTTP cache for an hour, so a visit that
// comes back within the session does not ask again.
function geo(request) {
  const cf = request.cf || {}, lat = Math.round(parseFloat(cf.latitude)), lon = Math.round(parseFloat(cf.longitude));
  const ok = Number.isFinite(lat) && Number.isFinite(lon), cc = /^[A-Z]{2}$/.test(String(cf.country || "")) ? cf.country : "";   // cc: the country code only (the Amazon gear strip shows in the US)
  return new Response(JSON.stringify(ok ? { lat, lon, cc } : { lat: null, lon: null, cc }), {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": ok ? "private, max-age=3600" : "private, no-store" },
  });
}

// ---------- status ----------
function status() {
  return json(
    {
      name: "Earthdar",
      layers: [
        { id: "weather", source: "LibreWXR radar and NOAA satellite precipitation", license: "per-source; see /sources" },
        { id: "quakes", source: "USGS Earthquake Hazards Program", license: "public domain" },
        { id: "flights", source: "adsb.lol", license: "ODbL 1.0, attribution required" },
        { id: "satellites", source: "CelesTrak", license: "free, cached" },
      ],
      basemap: { source: "OpenFreeMap / OpenStreetMap", license: "ODbL, attribution required" },
    },
    200,
    3600,
  );
}

const inner = {
  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { headers: { "access-control-allow-origin": "*", "access-control-allow-methods": "GET", "access-control-max-age": "86400" } });
    }
    const owned = await ownerRoute(request, env, ctx);   // /owner, /api/owner/*, /data/site.json, /ads.txt (src/owner.js)
    if (owned) return owned;
    if (url.pathname === "/api/push") return pushRoute(request, env);   // push alert subscriptions (src/push.js)
    if (url.pathname.startsWith("/data/warnings/")) return serveWarnings(request, env);   // R2 warnings/ (src/warnings.js, filled by the cron)
    // R2-backed data written by the GitHub Actions (pipeline/): /data/<prefix>/... is stored under the key <prefix>/... (gfs/ is stored without a prefix)
    if (url.pathname.startsWith("/data/") && R2_DATA.has(url.pathname.split("/")[2])) return serveGfs(request, env);
    if (url.pathname.startsWith("/api/radio/")) return radio(url, env, ctx);
    if (url.pathname.startsWith("/api/region/")) return regionProxy(url, env, ctx);
    if (url.pathname.startsWith("/api/lightning/")) return env.LIGHTNING ? import("./lightning.js").then((m) => m.serveLightning(request, env)) : new Response("{}", { status: 404, headers: { "content-type": "application/json" } });   // loaded only here (it pulls in the GLM decoder). No R2 bucket yet: 404, the layer then reads /data/lightning/ (the filling cron and the LIGHTNING bucket are not wired: needs the Workers Paid plan, see research/audit/wiring/W2.md)
    if (url.pathname.startsWith("/api/jma/")) return jmaRoute(request, env, ctx);
    if (url.pathname.startsWith("/api/dea/")) return deaRoute(request, env, ctx);
    if (url.pathname.startsWith("/api/eu/")) return handleEurope(request, env, ctx);
    if (/^\/api\/(faa-delays|nhc-storms|geomet-times)$/.test(url.pathname)) return serveNoaaServices(request, env, ctx);
    if (url.pathname.startsWith("/api/transit/")) return transitRoute(url, request, ctx);
    if (!url.pathname.startsWith("/api/")) { const ev = (await todayRoute(request, env, ctx)) || (await eventsRoute(request, env, ctx)); return ev || env.ASSETS.fetch(request); }
    if (request.method !== "GET") return bad("GET only", 405);
    try {
      if (url.pathname.startsWith("/api/stations/")) return await stationsApi(url, env, ctx);   // NDBC buoys (src/stations.js, caches itself)
      if (url.pathname === "/api/metar") return await metar(url, env, ctx);                      // airport weather reports (src/aviation.js, caches itself)
      if (url.pathname.startsWith("/api/ocean/")) { const r = await ocean(request, env, ctx); if (r) return r; }   // NDBC buoys and DART (src/ocean.js)
      switch (url.pathname) {
        case "/api/status": return status();
        case "/api/geo": return geo(request);
        case "/api/quakes": return await cached(request, ctx, 60, () => quakes(url));
        case "/api/flights": return await cached(request, ctx, 10, () => flights(url, env, ctx));
        case "/api/radar/maps": return await cached(request, ctx, 120, () => radarMaps(url, env));
        case "/api/sats": return await cached(request, ctx, 7200, () => sats(url));
        case "/api/orbits": return await orbitsRoute(request, env, ctx);   // the visible-pass pages' orbit file (src/orbits.js)
        case "/api/iss": return await issRoute(request, env, ctx);
        case "/api/storms/active": return await cached(request, ctx, 600, () => activeStorms(env));   // the Storm Tracks layer (public/js/layers/hazards.js)   // the ISS element set for the site background (public/js/earthbg.js)
        case "/api/fx": return await cached(request, ctx, 21600, () => fx());
        case "/api/advisories": return await cached(request, ctx, 21600, () => advisories());
        case "/api/point": return await cached(request, ctx, 600, () => point(url));
        case "/api/gdacs": return await gdacsRoute(request, env, ctx);     // src/gdacs.js (stores and refreshes itself)
        case "/api/cwfis": return await cwfisProxy(request, ctx);          // src/proxy-cwfis.js (caches itself)
      }
      if (url.pathname.startsWith("/api/radar/tile/")) return await cached(request, ctx, 300, () => radarTile(url, env));
      return bad("not found", 404);
    } catch (e) {
      return bad("source unreachable", 502);
    }
  },
  // Every minute (wrangler.toml [triggers]): the few most overdue weather warning feeds into R2 (src/warnings.js). The GFS build does NOT run here: it needs far more
  // than the free plan's 10 ms of CPU and runs in the GitHub Action .github/workflows/gfs.yml.
  async scheduled(event, env, ctx) {
    // the second cron ("*/5 * * * *") only builds the SPC severe weather file, in an invocation of its own so that a cut-off there can never stop the warnings cron
    if (event.cron === "*/5 * * * *") {
      ctx.waitUntil(import("./severe-cron.js").then((m) => m.severeCron(env)).catch((e) => console.log("severe cron: " + e)));   // loaded only here (it needs nodejs_compat)
      return;
    }
    ctx.waitUntil(warningsCron(env, ctx));
    // twice a day: the owner's hourly visit history into its bucket (Cloudflare deletes its own after 26 weeks)
    const at = new Date(event.scheduledTime || Date.now());
    if (at.getUTCMinutes() % 30 === 3) ctx.waitUntil(refreshGdacs(env));   // GDACS alerts into R2 every 30 minutes (src/gdacs.js)
    if (at.getUTCMinutes() === 7 && at.getUTCHours() % 12 === 3) ctx.waitUntil(archiveStats(env));
  },
};

// Other websites may not embed Earthdar or use its data routes from their pages: cross-site requests to /api and /data get 403, and CORS is
// granted only to earthdar.com, www.earthdar.com and local development.
const OK_ORIGIN = /^https?:\/\/(?:(?:www\.)?earthdar\.com|localhost(?::\d+)?|127\.0\.0\.1(?::\d+)?)$/;
export default {
  async fetch(request, env, ctx) {
    const path = new URL(request.url).pathname;
    // pages taken down (Joe, 2026-12-08): their address goes to the page that does the job better
    const gone = /^((?:\/[a-z]{2})?)\/rain-next-2-hours\/?$/.exec(path);
    if (gone) return Response.redirect(new URL(gone[1] + "/radar", request.url).toString(), 301);
    const guarded = path.startsWith("/api/") || path.startsWith("/data/");
    if (guarded && request.headers.get("sec-fetch-site") === "cross-site") return new Response("Forbidden", { status: 403 });
    const res = await inner.fetch(request, env, ctx);
    if (!guarded) return res;
    const out = new Response(res.body, res), origin = request.headers.get("origin");
    if (origin && OK_ORIGIN.test(origin)) { out.headers.set("access-control-allow-origin", origin); out.headers.append("vary", "Origin"); }
    else out.headers.delete("access-control-allow-origin");
    return out;
  },
  scheduled: inner.scheduled,
};
