// Earthdar regional data proxy: English-speaking countries.
// Wire it in worker.js with one route, for example:
//
//   import { regionProxy } from "./regions.js";
//   if (url.pathname.startsWith("/api/region/")) return regionProxy(url, env, ctx);
//
// Routes (GET, name is the last path segment): /api/region/<name>[?params]
//   uk-warnings   Met Office warnings (RSS, no CORS upstream)           -> { items: [{ level, type, region, title, valid, link }] }
//   nz-alerts     MetService NZ CAP alerts with polygons (CC BY 4.0)   -> GeoJSON
//   in-alerts     India NDMA SACHET CAP alerts with polygons            -> GeoJSON
//   au-qld        Queensland Fire Dept bushfire warnings (lon/lat, or EPSG:3857 when the feed sends it) -> GeoJSON (lon/lat)
//   au-vic        Emergency Victoria events (CORS-blocked for browsers at times) -> GeoJSON as published
//   hk-rain       Hong Kong Observatory 30-minute rainfall nowcast grid -> { time, windows: [{ end, cells: [[lat, lon, mm]] }] } (rain accumulated from time until end, 4 steps of 30 min)
//   af-fires      NASA FIRMS VIIRS hotspots, last 24 h, one region      -> { count, fires: [[lat, lon, frp MW, hours since the satellite saw it]] }   ?region=africa|southasia|oceania|caribbean|world
//   alerthub      WMO Alert Hub CAP feeds of English-speaking countries -> GeoJSON (only alerts that carry a polygon or circle)
//
// Only the hosts in ALLOW are ever fetched (no open proxy). Every upstream call has a timeout, and every answer carries
// CORS and Cache-Control headers so Cloudflare's cache absorbs the traffic and the government servers are not hammered.

const UA = "Earthdar/1.0 (+https://earthdar.com)";
const TIMEOUT_MS = 20000;

// Upstream hosts this module may call.
const ALLOW = new Set([
  "www.metoffice.gov.uk",
  "alerts.metservice.com",
  "sachet.ndma.gov.in",
  "publiccontent-gis-psba-qld-gov-au.s3.amazonaws.com",
  "emergency.vic.gov.au",
  "data.weather.gov.hk",
  "firms.modaps.eosdis.nasa.gov",
  "cap-sources.s3.amazonaws.com",
]);

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" };

function reply(body, maxAge, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": status === 200 ? `public, max-age=${maxAge}` : "no-store" },
  });
}

async function up(url, ttl = 60, as = "text", timeout = TIMEOUT_MS) {
  const host = new URL(url).hostname;
  if (!ALLOW.has(host)) throw new Error("host not allowed: " + host);
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "*/*" }, signal: AbortSignal.timeout(timeout), cf: { cacheTtl: ttl, cacheEverything: true } });
  if (!r.ok) throw new Error(host + " answered " + r.status);
  return as === "json" ? r.json() : r.text();
}

// run fn over items, at most n at a time (Workers allow a limited number of simultaneous subrequests)
async function pool(items, n, fn) {
  const out = new Array(items.length);
  let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => {
    while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = null; } }
  }));
  return out;
}

const decode = (s) => String(s || "").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&#39;/g, "'").replace(/&amp;/g, "&").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
const tag = (xml, name) => { const m = xml.match(new RegExp("<" + name + "[^>]*>([\\s\\S]*?)</" + name + ">", "i")); return m ? decode(m[1]) : ""; };
const tags = (xml, name) => [...xml.matchAll(new RegExp("<" + name + "[^>]*>([\\s\\S]*?)</" + name + ">", "gi"))].map((m) => m[1]);
const stripNs = (xml) => xml.replace(/<(\/?)cap:/g, "<$1");

// "lat,lon lat,lon ..." -> [[lon, lat], ...] (thinned to at most `max` points)
function ring(text, max = 80) {
  const pts = text.trim().split(/\s+/).map((p) => p.split(",").map(Number)).filter((p) => p.length >= 2 && isFinite(p[0]) && isFinite(p[1])).map((p) => [Math.round(p[1] * 1e4) / 1e4, Math.round(p[0] * 1e4) / 1e4]);
  if (pts.length > max) { const step = pts.length / max; const t = []; for (let i = 0; i < max; i++) t.push(pts[Math.floor(i * step)]); pts.length = 0; pts.push(...t); }
  if (pts.length && (pts[0][0] !== pts[pts.length - 1][0] || pts[0][1] !== pts[pts.length - 1][1])) pts.push(pts[0]);
  return pts;
}
function circle(text, steps = 24) {
  const m = text.trim().match(/^(-?[\d.]+),(-?[\d.]+)\s+([\d.]+)/); if (!m) return null;
  const lat = +m[1], lon = +m[2], rKm = +m[3] || 1, pts = [];
  for (let i = 0; i <= steps; i++) { const a = (i / steps) * 2 * Math.PI; pts.push([Math.round((lon + (rKm / (111.32 * Math.cos(lat * Math.PI / 180))) * Math.cos(a)) * 1e4) / 1e4, Math.round((lat + (rKm / 110.57) * Math.sin(a)) * 1e4) / 1e4]); }
  return pts;
}

// One CAP 1.2 alert (XML text) -> GeoJSON features, preferring the English <info> block. extraPolygons: polygons from elsewhere.
function capFeatures(xmlRaw, source, extraPolygons) {
  const xml = stripNs(xmlRaw);
  const infos = tags(xml, "info");
  if (!infos.length) return [];
  const info = infos.find((i) => /<language>\s*en/i.test(i)) || infos[0];
  const expires = tag(info, "expires");
  if (expires && Date.parse(expires) < Date.now()) return [];
  const sentT = Date.parse(tag(xml, "sent"));
  if (!expires && !(sentT > Date.now() - 3 * 864e5)) return [];   // no end time: only alerts of the last 3 days
  const props = {
    id: tag(xml, "identifier"), source, sender: tag(xml, "sender"), event: tag(info, "event"), severity: tag(info, "severity"), urgency: tag(info, "urgency"),
    headline: tag(info, "headline"), description: tag(info, "description").slice(0, 500), instruction: tag(info, "instruction").slice(0, 300),
    sent: tag(xml, "sent"), onset: tag(info, "onset") || tag(info, "effective"), expires, area: tags(info, "areaDesc").map(decode).join("; ").slice(0, 200),
  };
  const polys = [];
  tags(info, "polygon").forEach((p) => { const r = ring(p); if (r.length > 3) polys.push(r); });
  tags(info, "circle").forEach((c) => { const r = circle(c); if (r) polys.push(r); });
  (extraPolygons || []).forEach((p) => { const r = ring(p); if (r.length > 3) polys.push(r); });
  if (!polys.length) return [];
  return [{ type: "Feature", properties: props, geometry: polys.length === 1 ? { type: "Polygon", coordinates: [polys[0]] } : { type: "MultiPolygon", coordinates: polys.map((r) => [r]) } }];
}

// ---------- handlers ----------

async function ukWarnings() {
  const xml = await up("https://www.metoffice.gov.uk/public/data/PWSCache/WarningsRSS/Region/UK", 120);
  const items = tags(xml, "item").map((it) => {
    const title = tag(it, "title"), desc = tag(it, "description");
    const m = title.match(/^(Yellow|Amber|Red) warning of (.+?) affecting (.+)$/i);
    const v = desc.match(/valid from (.+)$/i);
    return { level: m ? m[1].toLowerCase() : "yellow", type: m ? m[2] : "weather", region: m ? m[3] : "", title, desc, valid: v ? v[1] : "", link: tag(it, "link") };
  });
  return reply({ items, copyright: "Met Office, Crown copyright" }, 120);
}

async function nzAlerts() {
  const rss = await up("https://alerts.metservice.com/cap/rss", 120);
  const links = tags(rss, "item").map((i) => tag(i, "link")).filter((l) => l.startsWith("https://alerts.metservice.com/")).slice(0, 40);
  const xmls = await pool(links, 6, (l) => up(l, 120));
  const features = xmls.flatMap((x) => (x ? capFeatures(x, "MetService NZ") : []));
  return reply({ type: "FeatureCollection", features, attribution: "MetService NZ, CC BY 4.0" }, 120);
}

// NDMA SACHET: the RSS list (rss/rss_india.xml) became an HTML page in late 2026; the list is now the JSON FetchAllAlertDetails (about 15 live alerts), one object per
// alert: identifier, effective_start_time / effective_end_time ("Thu Dec 10 17:55:00 IST 2026"), disaster_type, area_description, warning_message, severity_color
// (red / orange / yellow / green), severity (ALERT / WATCH / MEDIUM / LOW), centroid "lon,lat", alert_source, area_covered (km2). The polygon comes from
// FetchPolygonXMLFile?identifier=<id>; an alert without one is drawn as a circle around its centroid.
const MONTH3 = { Jan: 1, Feb: 2, Mar: 3, Apr: 4, May: 5, Jun: 6, Jul: 7, Aug: 8, Sep: 9, Oct: 10, Nov: 11, Dec: 12 };
const TZ_MIN = { IST: 330, UTC: 0, GMT: 0 };
/** "Thu Dec 10 17:55:00 IST 2026" -> "2026-12-10T12:25:00Z" ("" when it is not in that form) */
export function sachetTime(t) {
  const m = /^\w{3}\s+(\w{3})\s+(\d{1,2})\s+(\d{2}):(\d{2}):(\d{2})\s+(\w+)\s+(\d{4})$/.exec(String(t || "").trim());
  if (!m || !MONTH3[m[1]]) return "";
  const ms = Date.UTC(+m[7], MONTH3[m[1]] - 1, +m[2], +m[3], +m[4], +m[5]) - (TZ_MIN[m[6]] == null ? 330 : TZ_MIN[m[6]]) * 60000;
  return new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
}
const IN_LEVEL = { red: "Extreme", orange: "Severe", yellow: "Moderate", green: "Minor" };
/** the FetchAllAlertDetails array -> GeoJSON features without geometry yet ({ props, id, centroid, area }) */
export function sachetAlerts(list, now = Date.now()) {
  const out = [];
  for (const a of Array.isArray(list) ? list : []) {
    if (!a || !a.identifier) continue;
    const expires = sachetTime(a.effective_end_time), onset = sachetTime(a.effective_start_time);
    if (expires && Date.parse(expires) < now) continue;
    const c = String(a.centroid || "").split(",").map(Number);
    const sev = IN_LEVEL[String(a.severity_color || "").toLowerCase()] || "Minor";
    out.push({ id: String(a.identifier), centroid: c.length === 2 && isFinite(c[0]) && isFinite(c[1]) ? c : null, area: Number(a.area_covered) || 0, props: {
      id: String(a.identifier), source: "NDMA SACHET (IMD and state agencies)", sender: a.alert_source || "", event: a.disaster_type || "Alert", severity: sev, urgency: "",
      headline: "", description: String(a.warning_message || "").slice(0, 500), instruction: "", sent: onset, onset, expires, area: String(a.area_description || "").slice(0, 200),
    } });
  }
  return out;
}
async function inAlerts() {
  const list = await up("https://sachet.ndma.gov.in/cap_public_website/FetchAllAlertDetails", 120, "json");
  const alerts = sachetAlerts(list);
  const feats = await pool(alerts.slice(0, 40), 6, async (a) => {
    let poly = [];
    try { const p = await up("https://sachet.ndma.gov.in/cap_public_website/FetchPolygonXMLFile?identifier=" + a.id, 300); poly = tags(p, "polygon").map((x) => ring(x)).filter((r) => r.length > 3); } catch (e) { /* the circle below stands in */ }
    if (!poly.length && a.centroid) { const r = circle(a.centroid[1] + "," + a.centroid[0] + " " + Math.min(60, Math.max(8, Math.sqrt(a.area / Math.PI) || 15)), 24); if (r) poly = [r]; }
    if (!poly.length) return null;
    return { type: "Feature", properties: a.props, geometry: poly.length === 1 ? { type: "Polygon", coordinates: [poly[0]] } : { type: "MultiPolygon", coordinates: poly.map((r) => [r]) } };
  });
  return reply({ type: "FeatureCollection", features: feats.filter(Boolean), attribution: "NDMA SACHET, India" }, 180);
}

// The Queensland feed has been published in Web Mercator (meters) and in lon/lat; whatever it sends, a position that cannot be lon/lat (more than 180 / 90) is converted, one that can is kept.
function mercToLonLat(x, y) { const R = 6378137; return [Math.round((x / R) * 180 / Math.PI * 1e5) / 1e5, Math.round((2 * Math.atan(Math.exp(y / R)) - Math.PI / 2) * 180 / Math.PI * 1e5) / 1e5]; }
const toLonLat = (p) => (Math.abs(p[0]) > 180 || Math.abs(p[1]) > 90 ? mercToLonLat(p[0], p[1]) : [p[0], p[1]]);
const mapCoords = (c) => (typeof c[0] === "number" ? toLonLat(c) : c.map(mapCoords));
async function auQld() {
  const j = JSON.parse(await up("https://publiccontent-gis-psba-qld-gov-au.s3.amazonaws.com/content/Feeds/BushfireCurrentIncidents/bushfireAlert.json", 120));
  const features = (j.features || []).filter((f) => f.geometry && f.geometry.coordinates).map((f) => {
    const p = f.properties || {};
    // a point (and a polygon) with a usable Latitude / Longitude of its own is placed there
    const geometry = f.geometry.type === "Point" && Number.isFinite(p.Latitude) && Number.isFinite(p.Longitude) && p.Latitude !== 0 ? { type: "Point", coordinates: [p.Longitude, p.Latitude] } : { type: f.geometry.type, coordinates: mapCoords(f.geometry.coordinates) };
    return { type: "Feature", geometry, properties: { title: p.WarningTitle, level: p.WarningLevel, text: String(p.WarningText || p.CallToAction || "").slice(0, 400), updated: p.PublishDate || p.PublishDateLocal_ISO || p.LastUpdate || "", id: p.UniqueID } };
  });
  return reply({ type: "FeatureCollection", features, attribution: "Queensland Fire Department, CC BY 4.0" }, 120);
}

// Emergency Victoria: the feed is public but its CORS headers come and go, so the browser asks us (cached 2 minutes at the edge)
async function auVic() {
  const j = JSON.parse(await up("https://emergency.vic.gov.au/public/events-geojson.json", 120, "text", 25000));
  return reply(j, 120);
}

async function hkRain() {
  // The file holds one grid (about 1 km, 121 x 121 cells) per forecast step; every step is the rain accumulated from "time" until "end".
  const csv = await up("https://data.weather.gov.hk/weatherAPI/hko_data/F3/Gridded_rainfall_nowcast_tc.csv", 240, "text", 45000);
  const lines = csv.trim().split(/\r?\n/); lines.shift();
  const by = new Map();
  let time = "";
  for (const l of lines) {
    const c = l.split(","); if (c.length < 5) continue;
    const mm = Number(c[4]); time = time || c[0];
    if (!by.has(c[1])) by.set(c[1], []);
    if (mm > 0) by.get(c[1]).push([Number(c[2]), Number(c[3]), mm]);
  }
  const windows = [...by.entries()].sort((x, y) => (x[0] < y[0] ? -1 : 1)).map(([end, cells]) => ({ end, cells }));
  return reply({ time, windows, attribution: "Hong Kong Observatory" }, 240);
}

const REGIONS = { africa: [-26, -36, 55, 38], southasia: [60, 5, 98, 38], oceania: [110, -50, 180, 0], pacific: [-180, -30, -140, 5], caribbean: [-90, 8, -58, 28], seasia: [92, -11, 128, 24], world: [-180, -90, 180, 90] };
async function afFires(url) {
  const reg = url.searchParams.get("region") || "africa";
  const box = REGIONS[reg]; if (!box) return reply({ error: "unknown region" }, 0, 400);
  const files = ["https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv", "https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-21-viirs-c2/csv/J2_VIIRS_C2_Global_24h.csv"];
  const texts = await pool(files, 2, (f) => up(f, 1800, "text", 40000));
  const seen = new Set(), fires = [];
  for (const csv of texts) {
    if (!csv) continue;
    const lines = csv.split("\n"); lines.shift();
    for (const l of lines) {
      const c = l.split(","); if (c.length < 13) continue;
      const lat = Number(c[0]), lon = Number(c[1]);
      if (lon < box[0] || lon > box[2] || lat < box[1] || lat > box[3]) continue;
      if (c[8] === "l" || c[8] === "low") continue;                  // low confidence only
      const k = Math.round(lat * 50) + "," + Math.round(lon * 50);   // ~2 km cells, so the two satellites do not double up
      if (seen.has(k)) continue; seen.add(k);
      fires.push([Math.round(lat * 1e4) / 1e4, Math.round(lon * 1e4) / 1e4, Math.round(Number(c[11]) * 10) / 10, Math.max(0, Math.round((Date.now() - Date.UTC(+c[5].slice(0, 4), +c[5].slice(5, 7) - 1, +c[5].slice(8, 10), +c[6].slice(0, 2), +c[6].slice(2, 4))) / 36e5 * 10) / 10)]);
    }
  }
  fires.sort((a, b) => b[2] - a[2]);
  return reply({ region: reg, count: fires.length, fires: fires.slice(0, 30000), attribution: "NASA FIRMS (VIIRS)" }, 1800);
}

// WMO Alert Hub source feeds of English-speaking countries (the hub mirror lists only the alerts an agency pushed; it is often empty).
const HUB = ["bd-bmd-en", "bw-met-en", "fj-fms-en", "gh-gmet-en", "gh-nadmo-en", "in-imd-en", "jm-odpem-en", "ke-kmd-en", "lk-dmc-en", "mu-mms-en", "na-meteo-en", "ng-nimet-en", "ng-nema-en", "np-dhm-en", "pg-pngmet-en", "ph-ndrrmc-en", "pk-pmd-en", "pk-ndma-en", "sg-mss-en", "sl-slmet-en", "tt-ttms-en", "tz-tma-en", "ug-unma-en", "za-saws-en", "za-ndmc-en", "zm-zmd-en", "zw-msd-en", "my-met-en", "bb-cimh-en", "bs-meteo-en"];
async function alertHub() {
  const feeds = await pool(HUB, 8, async (s) => ({ s, xml: await up(`https://cap-sources.s3.amazonaws.com/${s}/rss.xml`, 300) }));
  const links = [];
  for (const f of feeds) if (f) tags(f.xml, "item").slice(0, 6).forEach((i) => { const l = tag(i, "link"); if (l.startsWith("https://cap-sources.s3.amazonaws.com/") && l.endsWith(".xml")) links.push([f.s, l]); });
  const caps = await pool(links.slice(0, 60), 8, async ([s, l]) => capFeatures(await up(l, 300), s));
  return reply({ type: "FeatureCollection", features: caps.flat().filter(Boolean), checked: HUB.length, attribution: "WMO Alert Hub, issuing national agency named on each alert" }, 300);
}

const ROUTES = { "uk-warnings": ukWarnings, "nz-alerts": nzAlerts, "in-alerts": inAlerts, "au-qld": auQld, "au-vic": auVic, "hk-rain": hkRain, "af-fires": afFires, alerthub: alertHub };

export async function regionProxy(url, env, ctx) {
  if (typeof url === "string") url = new URL(url);
  if (url.pathname.endsWith("/") && url.pathname.length > 1) url = new URL(url.pathname.slice(0, -1) + url.search, url);
  const name = url.pathname.split("/").pop();
  const handler = ROUTES[name];
  if (!handler) return reply({ error: "unknown region source", sources: Object.keys(ROUTES) }, 0, 404);
  try { return await handler(url, env); } catch (e) { return reply({ error: String(e && e.message || e) }, 0, 502); }
}
