// Europe for Earthdar (Worker handlers): the Meteosat / MTG satellite pictures and lightning from EUMETSAT, avalanche danger from the EAWS bulletins,
// and river / rain / tide / wave gauges for France, England and Ireland. Every response is cached at the edge for 10 to 30 minutes.
//
//   WIRING (src/worker.js), one line inside fetch(), before the 404:
//     import { handleEurope } from "./europe.js";
//     if (url.pathname.startsWith("/api/eu/")) return handleEurope(request, env, ctx);
//   Routes (all GET, same origin, CORS open):
//     /api/eu/sat/times                                  the newest picture time and the step of each satellite view
//     /api/eu/sat/<view>/<YYYYMMDDTHHMM>/<z>/<x>/<y>.png one 256 px web-mercator tile (EUMETView WMS has no CORS and allows 20 requests, so it is proxied and cached)
//     /api/eu/avalanche?date=YYYY-MM-DD                  danger level 0-5 by EAWS micro-region id, every bulletin of that day merged
//     /api/eu/gauges?type=river|rain|tide|wave           one reading per gauge: river level (France), rain (England), tide (England), wave buoys (Ireland)
//   Data: EUMETSAT EUMETView (free, credit "Contains modified EUMETSAT data"), EAWS avalanche.report (CC BY 4.0), Hub'Eau (Licence Ouverte 2.0),
//   Environment Agency (Open Government Licence v3), Marine Institute Ireland (CC BY 4.0).

const UA = "Earthdar/1.0 (+https://earthdar.com)";
const EUM = "https://view.eumetsat.int/geoserver/ows";
const AVA = "https://static.avalanche.report/eaws_bulletins/";
const EA = "https://environment.data.gov.uk/flood-monitoring/";
const HUB = "https://hubeau.eaufrance.fr/api/v2/hydrometrie/";
const ERDDAP = "https://erddap.marine.ie/erddap/tabledap/IWBNetwork.json";

/** The satellite views the proxy will fetch: a strict allow-list, nothing else reaches EUMETSAT. `step` = seconds between pictures. */
export const SAT_VIEWS = {
  color: { layer: "mtg_fd:rgb_geocolour", step: 600 },
  ir: { layer: "mtg_fd:ir105_hrfi", step: 600 },
  dust: { layer: "mtg_fd:rgb_dust", step: 600 },
  fog: { layer: "mtg_fd:rgb_fog", step: 600 },
  airmass: { layer: "msg_fes:rgb_airmass", step: 900 },
  storms: { layer: "msg_fes:rgb_convection", step: 900 },
  lightning: { layer: "mtg_fd:li_afa", step: 300 },
};

const json = (obj, status = 200, ttl = 0) => new Response(JSON.stringify(obj), {
  status,
  headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": ttl ? `public, max-age=${ttl}` : "no-store" },
});
const bad = (msg, status = 400) => json({ error: msg }, status);

/** Cache API wrapper (the same URL is answered from Cloudflare's cache for `ttl` seconds; only a good answer is stored). */
export async function edgeCached(request, ctx, ttl, make) {
  const cache = typeof caches !== "undefined" ? caches.default : null;
  const key = new Request(new URL(request.url).toString(), { method: "GET" });
  if (cache) { const hit = await cache.match(key); if (hit) return hit; }
  const res = await make();
  if (res.ok && cache) {
    const copy = new Response(res.body, res);
    copy.headers.set("cache-control", `public, max-age=${ttl}`);
    ctx.waitUntil(cache.put(key, copy.clone()));
    return copy;
  }
  return res;
}

async function get(url, init = {}, tries = 2) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const res = await fetch(url, { ...init, headers: { "user-agent": UA, ...(init.headers || {}) }, signal: AbortSignal.timeout(init.timeout || 28000) });
      if (res.ok || (res.status < 500 && res.status !== 429)) return res;
      last = res;
    } catch (e) { last = null; }
    if (i < tries - 1) await new Promise((r) => setTimeout(r, 800));
  }
  return last || new Response(null, { status: 502 });
}

// ---------------------------------------------------------------- pure helpers (tested in tools/europe.test.mjs)

/** Web-mercator bbox [minx, miny, maxx, maxy] (meters) of an XYZ tile. */
export function tileBBox(z, x, y) {
  const W = 40075016.68557849, size = W / 2 ** z;
  return [-W / 2 + x * size, W / 2 - (y + 1) * size, -W / 2 + (x + 1) * size, W / 2 - y * size];
}

/** "20261210T1640" -> "2026-12-10T16:40:00.000Z"; null unless it is a real time on a 5-minute mark, not in the future and at most `maxAgeH` hours old. */
export function parseSatTime(s, nowMs = Date.now(), maxAgeH = 72) {
  const m = /^(\d{4})(\d{2})(\d{2})T(\d{2})(\d{2})$/.exec(String(s));
  if (!m) return null;
  const [y, mo, d, h, mi] = m.slice(1).map(Number);
  if (mi % 5 || h > 23 || mo < 1 || mo > 12 || d < 1 || d > 31) return null;
  const t = Date.UTC(y, mo - 1, d, h, mi);
  if (new Date(t).getUTCDate() !== d) return null;
  if (t > nowMs + 600000 || t < nowMs - maxAgeH * 3600000) return null;
  return new Date(t).toISOString();
}

/** The seconds of an ISO 8601 period such as PT10M, PT1H, P1D. */
export function periodSeconds(p) {
  const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(String(p || ""));
  if (!m) return 0;
  return (Number(m[1]) || 0) * 86400 + (Number(m[2]) || 0) * 3600 + (Number(m[3]) || 0) * 60 + (Number(m[4]) || 0);
}

/** The time dimension of one layer in a WMS GetCapabilities text: { start, end, step } (ISO strings, seconds) or null. */
export function parseTimeDimension(xml, layer) {
  const at = xml.indexOf("<Name>" + layer + "</Name>");
  if (at < 0) return null;
  let end = xml.indexOf("<Layer", at + 10); if (end < 0) end = xml.length;
  const m = /<Dimension[^>]*name="time"[^>]*>([^<]*)<\/Dimension>/.exec(xml.slice(at, end));
  if (!m) return null;
  const parts = m[1].trim().split(",").pop().split("/");
  if (parts.length < 3 || !Number.isFinite(Date.parse(parts[1]))) return null;
  return { start: parts[0], end: parts[1], step: periodSeconds(parts[2]) };
}

/** The group codes of a day's avalanche bulletins from the directory listing: ["AD", "AT-02", "CH", ...]. */
export function parseRatingsListing(html, date) {
  const re = new RegExp('href="\\./' + date + '-([A-Za-z0-9-]+)\\.ratings\\.json"', "g");
  const out = new Set();
  let m;
  while ((m = re.exec(html))) out.add(m[1]);
  return [...out].sort();
}

/** Merge the maxDangerRatings of several ratings files into { regionId: level }; the elevation / half-day keys ("AT-02-01-01:high:am") are dropped. */
export function mergeRatings(files) {
  const out = {};
  for (const f of files) {
    const r = f && f.maxDangerRatings;
    if (!r) continue;
    for (const k of Object.keys(r)) {
      if (k.includes(":")) continue;
      const v = Number(r[k]);
      if (Number.isInteger(v) && v >= 0 && v <= 5) out[k] = v;
    }
  }
  return out;
}

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const secs = (iso) => { const t = Date.parse(iso); return Number.isFinite(t) ? Math.round(t / 1000) : null; };
const idPart = (measure, marker) => { const s = String(measure).split("/").pop(); const i = s.indexOf(marker); return i > 0 ? s.slice(0, i) : null; };
const one = (v) => (Array.isArray(v) ? v[0] : v);

/** England rain gauges: stations + latest readings (mm in the last 15 minutes). */
export function normalizeEaRain(stations, readings) {
  const val = new Map();
  for (const r of readings || []) {
    const id = idPart(r.measure, "-rainfall");
    if (!id || typeof r.value !== "number" || !/15_min/.test(String(r.measure))) continue;
    const t = secs(r.dateTime);
    if (t && (!val.has(id) || t > val.get(id).t)) val.set(id, { v: r.value, t });
  }
  const items = [];
  for (const s of stations || []) {
    const id = s.stationReference || s.notation, r = val.get(id);
    if (!r || typeof s.lat !== "number" || typeof s.long !== "number") continue;
    const generic = !s.label || /^rainfall station$/i.test(s.label);
    items.push({ i: "ea-r-" + id, n: generic ? "Rain gauge " + id + (s.gridReference ? " (" + s.gridReference + ")" : "") : s.label, la: r4(s.lat), lo: r4(s.long), v: Math.round(r.v * 10) / 10, t: r.t });
  }
  return items;
}

/** England tide gauges: stations + latest tidal level (meters above Ordnance Datum Newlyn). */
export function normalizeEaTide(stations, readings) {
  const val = new Map();
  for (const r of readings || []) {
    const id = idPart(r.measure, "-level");
    if (!id || typeof r.value !== "number") continue;
    const t = secs(r.dateTime);
    if (t && (!val.has(id) || t > val.get(id).t)) val.set(id, { v: r.value, t });
  }
  const items = [];
  for (const s of stations || []) {
    const id = s.stationReference || s.notation, r = val.get(id);
    if (!r || typeof s.lat !== "number" || typeof s.long !== "number") continue;
    const m = one(s.measures), unit = m && m.unitName ? m.unitName : "mAOD";
    items.push({ i: "ea-t-" + id, n: s.label || id, la: r4(s.lat), lo: r4(s.long), v: Math.round(r.v * 100) / 100, t: r.t, u: unit });
  }
  return items;
}

/** France river gauges from Hub'Eau observations (mm, newest first or any order) and the station list { code: {n, r} }: latest height in meters and the change over the window. */
export function normalizeHubeau(obs, names) {
  const by = new Map();
  for (const o of obs || []) {
    if (typeof o.resultat_obs !== "number" || typeof o.latitude !== "number" || typeof o.longitude !== "number") continue;
    const t = secs(o.date_obs); if (!t) continue;
    let g = by.get(o.code_station);
    if (!g) { g = { la: o.latitude, lo: o.longitude, first: { t, v: o.resultat_obs }, last: { t, v: o.resultat_obs } }; by.set(o.code_station, g); }
    if (t > g.last.t) g.last = { t, v: o.resultat_obs };
    if (t < g.first.t) g.first = { t, v: o.resultat_obs };
  }
  const items = [];
  for (const [code, g] of by) {
    const nm = names && names[code], span = g.last.t - g.first.t;
    items.push({ i: "fr-" + code, n: nm ? nm.n : code, la: r4(g.la), lo: r4(g.lo), v: Math.round(g.last.v) / 1000, t: g.last.t, d: span >= 900 ? Math.round(g.last.v - g.first.v) / 1000 : null, x: nm && nm.r ? { river: nm.r } : undefined });
  }
  return items;
}

/** Irish buoys (ERDDAP table JSON): the newest row of each station. */
export function normalizeErddap(j) {
  const t = j && j.table; if (!t || !t.rows) return [];
  const c = {}; t.columnNames.forEach((n, i) => { c[n] = i; });
  const best = new Map();
  for (const r of t.rows) {
    const id = r[c.station_id], ts = secs(r[c.time]);
    if (!id || !ts || typeof r[c.latitude] !== "number" || typeof r[c.longitude] !== "number") continue;
    const old = best.get(id);
    if (!old || ts > old.t) best.set(id, { r, t: ts });
  }
  const items = [];
  for (const [id, { r, t: ts }] of best) {
    const n = (k) => (typeof r[c[k]] === "number" ? r[c[k]] : null);
    const hs = n("WaveHeight");
    if (hs === null) continue;
    const x = {};
    if (n("Hmax") !== null) x.hmax = Math.round(n("Hmax") * 10) / 10;
    if (n("WavePeriod") !== null) x.tp = Math.round(n("WavePeriod") * 10) / 10;
    if (n("SeaTemperature") !== null) x.sst = Math.round(n("SeaTemperature") * 10) / 10;
    if (n("WindSpeed") !== null) x.wind = Math.round(n("WindSpeed"));
    items.push({ i: "ie-" + id, n: "Buoy " + id, la: r4(r[c.latitude]), lo: r4(r[c.longitude]), v: Math.round(hs * 10) / 10, t: ts, x });
  }
  return items;
}

// ---------------------------------------------------------------- satellite

async function capsText() {
  const res = await get(`${EUM}?service=WMS&version=1.3.0&request=GetCapabilities`, {}, 2);
  return res.ok ? res.text() : null;
}

export async function euSatTimes(request, env, ctx) {
  return edgeCached(request, ctx, 600, async () => {
    const xml = await capsText();
    if (!xml) return bad("satellite source unavailable", 502);
    const layers = {};
    for (const [k, v] of Object.entries(SAT_VIEWS)) {
      const d = parseTimeDimension(xml, v.layer);
      if (d) layers[k] = { latest: d.end, step: d.step || v.step };
    }
    return json({ layers }, 200, 600);
  });
}

export async function euSatTile(request, env, ctx) {
  const url = new URL(request.url);
  const m = /^\/api\/eu\/sat\/([a-z]+)\/(\d{8}T\d{4})\/(\d{1,2})\/(\d{1,6})\/(\d{1,6})\.png$/.exec(url.pathname);
  if (!m) return bad("bad tile path");
  const view = SAT_VIEWS[m[1]], iso = parseSatTime(m[2]), z = Number(m[3]), x = Number(m[4]), y = Number(m[5]);
  if (!Object.prototype.hasOwnProperty.call(SAT_VIEWS, m[1]) || !iso) return bad("bad view or time");
  if (z > 8 || x >= 2 ** z || y >= 2 ** z) return bad("bad tile");
  const age = Date.now() - Date.parse(iso);
  return edgeCached(request, ctx, age < 3600000 ? 600 : 1800, async () => {
    const b = tileBBox(z, x, y).map((v) => v.toFixed(2)).join(",");
    const res = await get(`${EUM}?service=WMS&version=1.3.0&request=GetMap&layers=${encodeURIComponent(view.layer)}&styles=&crs=EPSG:3857&bbox=${b}&width=256&height=256&format=image/png&transparent=true&time=${encodeURIComponent(iso)}`, {}, 2);
    const type = res.headers.get("content-type") || "";
    if (!res.ok || !type.startsWith("image/")) return new Response(null, { status: res.status === 429 ? 503 : 502, headers: { "retry-after": "20" } });
    return new Response(res.body, { headers: { "content-type": "image/png", "access-control-allow-origin": "*" } });
  });
}

// ---------------------------------------------------------------- avalanche

export async function euAvalanche(request, env, ctx) {
  const url = new URL(request.url), date = url.searchParams.get("date") || "";
  const t = /^\d{4}-\d{2}-\d{2}$/.test(date) ? Date.parse(date + "T00:00:00Z") : NaN;
  if (!Number.isFinite(t) || t > Date.now() + 2 * 86400000 || t < Date.now() - 400 * 86400000) return bad("date must be YYYY-MM-DD, within the last year");
  return edgeCached(request, ctx, 1800, async () => {
    const list = await get(`${AVA}${date}/`, {}, 2);
    if (list.status === 404) return json({ date, n: 0, ratings: {} }, 200, 1800);
    if (!list.ok) return bad("avalanche source unavailable", 502);
    const groups = parseRatingsListing(await list.text(), date);
    const files = await Promise.all(groups.map(async (g) => {
      try { const r = await get(`${AVA}${date}/${date}-${g}.ratings.json`, {}, 2); return r.ok ? await r.json() : null; } catch (e) { return null; }
    }));
    const ratings = mergeRatings(files);
    return json({ date, groups: groups.length, n: Object.keys(ratings).length, ratings }, 200, 1800);
  });
}

// ---------------------------------------------------------------- gauges

const GAUGE_INFO = {
  river: { unit: "m", label: "River level", credit: "Hub'Eau, Licence Ouverte 2.0 (France)" },
  rain: { unit: "mm", label: "Rainfall in the last 15 minutes", credit: "Environment Agency real-time data, Open Government Licence v3 (England)" },
  tide: { unit: "m", label: "Tide level", credit: "Environment Agency real-time data, Open Government Licence v3 (England)" },
  wave: { unit: "m", label: "Wave height", credit: "Marine Institute, Irish Weather Buoy Network, CC BY 4.0 (Ireland)" },
};

async function jget(url, init) { const r = await get(url, init, 2); if (!r.ok) throw new Error(String(r.status)); return r.json(); }

async function gaugeItems(type) {
  if (type === "rain") {
    const [st, rd] = await Promise.all([jget(`${EA}id/stations?parameter=rainfall&_limit=2000`), jget(`${EA}data/readings?latest&parameter=rainfall&_limit=5000`)]);
    return normalizeEaRain(st.items, rd.items);
  }
  if (type === "tide") {
    const [st, rd] = await Promise.all([jget(`${EA}id/stations?type=TideGauge&_limit=500`), jget(`${EA}data/readings?latest&parameter=level&qualifier=Tidal%20Level&_limit=2000`)]);
    return normalizeEaTide(st.items, rd.items);
  }
  if (type === "wave") {
    const j = await jget(`${ERDDAP}?station_id%2Clongitude%2Clatitude%2Ctime%2CWaveHeight%2CHmax%2CWavePeriod%2CSeaTemperature%2CWindSpeed&time%3E=now-6hours`);
    return normalizeErddap(j);
  }
  // river: the last 30 minutes of every French gauge (about 7,000 readings; the Hub'Eau answer takes 10 to 25 s, so it is cached) + the station names
  const from = new Date(Date.now() - 30 * 60000).toISOString().slice(0, 19) + "Z", H = { headers: { accept: "application/json" }, timeout: 40000 };
  const [obs, names] = await Promise.all([
    jget(`${HUB}observations_tr?grandeur_hydro=H&size=20000&date_debut_obs=${from}&fields=code_station,date_obs,resultat_obs,longitude,latitude`, H),
    gaugeNames(),
  ]);
  return normalizeHubeau(obs.data, names);
}

async function gaugeNames() {
  const cache = typeof caches !== "undefined" ? caches.default : null, key = new Request("https://earthdar.invalid/eu/hubeau-names");
  if (cache) { const hit = await cache.match(key); if (hit) return hit.json(); }
  let names = {};
  try {
    const j = await jget(`${HUB}referentiel/stations?size=5000&en_service=1&format=json&fields=code_station,libelle_station,libelle_cours_eau`, { headers: { accept: "application/json" }, timeout: 20000 });
    for (const s of j.data || []) names[s.code_station] = { n: s.libelle_station, r: s.libelle_cours_eau || "" };
  } catch (e) { names = {}; }
  if (cache && Object.keys(names).length) await cache.put(key, new Response(JSON.stringify(names), { headers: { "cache-control": "public, max-age=86400", "content-type": "application/json" } }));
  return names;
}

export async function euGauges(request, env, ctx) {
  const type = new URL(request.url).searchParams.get("type") || "";
  if (!Object.prototype.hasOwnProperty.call(GAUGE_INFO, type)) return bad("type must be river, rain, tide or wave");
  return edgeCached(request, ctx, type === "river" ? 900 : 600, async () => {
    try {
      const items = await gaugeItems(type);
      if (!items.length) return bad("no gauge readings right now", 502);
      return json({ type, ...GAUGE_INFO[type], updated: Math.round(Date.now() / 1000), n: items.length, items }, 200, 600);
    } catch (e) { return bad("gauge source unavailable", 502); }
  });
}

// ---------------------------------------------------------------- router

/** One entry for worker.js: every /api/eu/ route. */
export async function handleEurope(request, env, ctx) {
  if (request.method !== "GET" && request.method !== "HEAD") return bad("GET only", 405);
  const p = new URL(request.url).pathname;
  if (p === "/api/eu/sat/times") return euSatTimes(request, env, ctx);
  if (p.startsWith("/api/eu/sat/")) return euSatTile(request, env, ctx);
  if (p === "/api/eu/avalanche") return euAvalanche(request, env, ctx);
  if (p === "/api/eu/gauges") return euGauges(request, env, ctx);
  return bad("not found", 404);
}
