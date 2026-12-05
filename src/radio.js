// Earthdar radio routes. Not wired into worker.js yet: see research/radio-sources.md ("Wiring").
//   /api/radio/spots?band=160|80|60|40|30|20|17|15|12|10|6    amateur-radio reception reports of the last hour (PSK Reporter), compact JSON, cached 5 min
//   /api/radio/iono                                           NOAA SWPC GloTEC grid: TEC, foF2 and MUF estimate, compact JSON, cached 10 min
//   /api/radio/receivers                                      online SatNOGS ground stations (CC BY-SA 4.0), compact JSON, cached 1 h
// worker.js needs:  import { radio } from "./radio.js";   and in the switch:  case "/api/radio/spots": case "/api/radio/iono": case "/api/radio/receivers": return radio(url, env, ctx);
// Each function returns a Response, caches itself (Cache API in a Worker, a small Map elsewhere) and never sends a visitor's request to the source.
// Optional env var RADIO_CONTACT (an e-mail address): sent to PSK Reporter as appcontact=, which that site asks heavy users to do.

const UA = "Earthdar/1.0 (+https://earthdar.com)";
const HEADERS = { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*" };

const json = (body, maxAge = 300, status = 200) => new Response(JSON.stringify(body), { status, headers: { ...HEADERS, "cache-control": `public, max-age=${maxAge}` } });
const bad = (message, status = 400) => json({ error: message }, 0, status);

// ---------- cache: Cloudflare Cache API when it exists, otherwise a Map (local tests) ----------
const memory = new Map();
// A fresh copy is kept for `ttl` seconds. A second copy (key + "#stale") is kept for an hour and served when the source fails or answers 429,
// so a source hiccup shows slightly old dots instead of an error.
async function memo(url, ttl, ctx, make) {
  const key = new Request(url.toString(), { method: "GET" });
  const stale = new Request(url.toString() + "#stale", { method: "GET" });
  const c = typeof caches !== "undefined" && caches.default ? caches.default : null;
  const get = async (k) => {
    if (c) return (await c.match(k)) || null;
    const m = memory.get(k.url);
    return m && m.until > Date.now() ? new Response(m.body, { headers: m.headers }) : null;
  };
  const put = async (k, res, seconds) => {
    if (c) { const p = c.put(k, res); if (ctx && ctx.waitUntil) ctx.waitUntil(p); else await p; }
    else memory.set(k.url, { until: Date.now() + seconds * 1000, body: await res.text(), headers: Object.fromEntries(res.headers) });
  };
  const hit = await get(key);
  if (hit) return hit;
  let res = null;
  try { res = await make(); } catch (e) { res = null; }
  if (res && res.ok) {
    const copy = new Response(res.body, res);
    copy.headers.set("cache-control", `public, max-age=${ttl}`);
    await put(key, copy.clone(), ttl);
    const old = copy.clone(); old.headers.set("cache-control", "public, max-age=3600");
    await put(stale, old, 3600);
    return copy;
  }
  const old = await get(stale);
  if (old) { const r = new Response(old.body, old); r.headers.set("cache-control", "public, max-age=60"); r.headers.set("x-stale", "1"); return r; }
  return res || bad("source unreachable", 502);
}

// ---------- HF spots (PSK Reporter) ----------
// frequency ranges in Hz (amateur allocations, all regions merged)
export const BANDS = {
  160: [1800000, 2000000], 80: [3500000, 4000000], 60: [5250000, 5450000], 40: [7000000, 7300000], 30: [10100000, 10150000], 20: [14000000, 14350000],
  17: [18068000, 18168000], 15: [21000000, 21450000], 12: [24890000, 24990000], 10: [28000000, 29700000], 6: [50000000, 54000000],
};
const MAX_SPOTS = 1500;

/** Maidenhead locator (4, 6, 8 or 10 characters) -> centre of its cell, or null. */
export function locator(s) {
  if (!/^[A-Ra-r]{2}([0-9]{2}([A-Xa-x]{2}([0-9]{2}([A-Xa-x]{2})?)?)?)?$/.test(s || "") || s.length < 4) return null;
  let lon = -180, lat = -90, w = 20, h = 10;
  const up = s.toUpperCase();
  lon += (up.charCodeAt(0) - 65) * w; lat += (up.charCodeAt(1) - 65) * h;
  w /= 10; h /= 10; lon += +up[2] * w; lat += +up[3] * h;
  if (up.length >= 6) { w /= 24; h /= 24; lon += (up.charCodeAt(4) - 65) * w; lat += (up.charCodeAt(5) - 65) * h; }
  if (up.length >= 8) { w /= 10; h /= 10; lon += +up[6] * w; lat += +up[7] * h; }
  if (up.length >= 10) { w /= 24; h /= 24; lon += (up.charCodeAt(8) - 65) * w; lat += (up.charCodeAt(9) - 65) * h; }
  return [lat + h / 2, lon + w / 2];
}
const rad = Math.PI / 180;
export function km(a, b) {
  const dLat = (b[0] - a[0]) * rad, dLon = (b[1] - a[1]) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a[0] * rad) * Math.cos(b[0] * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.min(1, Math.sqrt(x)));
}
const attrs = (tag) => { const o = {}; tag.replace(/(\w+)="([^"]*)"/g, (_, k, v) => { o[k] = v; return ""; }); return o; };

async function spotsFresh(url, env) {
  const band = url.searchParams.get("band") || "20";
  if (!BANDS[band]) return bad("band must be one of " + Object.keys(BANDS).join(", "));
  const [lo, hi] = BANDS[band];
  const q = `flowStartSeconds=-3600&rronly=1&noactive=1&rptlimit=6000&frange=${lo}-${hi}` + (env && env.RADIO_CONTACT ? `&appcontact=${encodeURIComponent(env.RADIO_CONTACT)}` : "");
  const res = await fetch(`https://retrieve.pskreporter.info/query?${q}`, { headers: { "user-agent": UA, "accept-encoding": "gzip" } });
  if (!res.ok) return bad("spot source unavailable (" + res.status + ")", 502);
  const xml = await res.text();
  const pairs = new Map();   // one line per sender and receiver: the newest report
  let total = 0, newest = 0;
  for (const m of xml.matchAll(/<receptionReport\s[^>]*>/g)) {
    const a = attrs(m[0]);
    const t = +a.flowStartSeconds; if (!t) continue;
    total++; if (t > newest) newest = t;
    const k = a.senderCallsign + ">" + a.receiverCallsign;
    const old = pairs.get(k);
    if (old && old.t >= t) continue;
    pairs.set(k, { t, a });
  }
  const out = [];
  for (const { t, a } of pairs.values()) {
    const s = locator(a.senderLocator), r = locator(a.receiverLocator);
    if (!s || !r) continue;
    const d = km(s, r);
    if (d < 100) continue;                        // a ground-wave contact across town is not propagation
    out.push([t, a.sNR === undefined ? null : +a.sNR, +s[0].toFixed(2), +s[1].toFixed(2), +r[0].toFixed(2), +r[1].toFixed(2), a.senderCallsign, a.receiverCallsign, a.mode || "", Math.round(+a.frequency / 1000), Math.round(d)]);
  }
  out.sort((x, y) => y[0] - x[0]);
  return json({
    band: +band, generated: Math.floor(Date.now() / 1000), newest, window: 3600, reports: total, paths: out.length, shown: Math.min(out.length, MAX_SPOTS),
    columns: ["time", "snr", "txLat", "txLon", "rxLat", "rxLon", "tx", "rx", "mode", "kHz", "km"], credit: "PSK Reporter",
    spots: out.slice(0, MAX_SPOTS),
  }, 300);
}
export const radioSpots = (url, env, ctx) => {
  const band = url.searchParams.get("band") || "20";
  if (!BANDS[band]) return Promise.resolve(bad("band must be one of " + Object.keys(BANDS).join(", ")));
  const key = new URL(url.origin + "/api/radio/spots?band=" + band);   // one cache entry per band, whatever else is on the address
  return memo(key, 300, ctx, () => spotsFresh(url, env));
};

// ---------- ionosphere: NOAA SWPC GloTEC (public domain) ----------
// 72 x 72 grid, 5 degrees of longitude x 2.5 degrees of latitude, rows from -88.75 north, columns from -177.5 east.
// foF2 (MHz) = 8.98e-6 * sqrt(NmF2 per m3). MUF(3000 km) is estimated as foF2 * M, with M = 1490 / (hmF2 + 176) (Shimazaki 1955, standard approximation).
const GLOTEC = "https://services.swpc.noaa.gov/products/glotec/geojson_2d_urt/glotec_icao_";
const pad = (n) => String(n).padStart(2, "0");
async function ionoFresh() {
  const base = Math.floor((Date.now() - 5 * 60000) / 600000) * 600000 + 5 * 60000;   // frames are at hh:m5 every 10 minutes
  for (let i = 0; i < 6; i++) {
    const d = new Date(base - i * 600000);
    const name = `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}00Z.geojson`;
    const res = await fetch(GLOTEC + name, { headers: { "user-agent": UA } });
    if (!res.ok) continue;
    const g = await res.json();
    const tec = [], fo = [], muf = [];
    for (const f of g.features) {
      const p = f.properties, f2 = 8.98e-6 * Math.sqrt(Math.max(0, p.NmF2));
      tec.push(Math.round(p.tec * 10)); fo.push(Math.round(f2 * 10)); muf.push(Math.round(f2 * (1490 / (p.hmF2 + 176)) * 10));
    }
    return json({ time: g.time_tag, lat0: -88.75, dlat: 2.5, nlat: 72, lon0: -177.5, dlon: 5, nlon: 72, units: "tenths: TECU, MHz, MHz", tec, fof2: fo, muf, credit: "NOAA SWPC GloTEC" }, 600);
  }
  return bad("ionosphere source unavailable", 502);
}
export const radioIono = (url, env, ctx) => memo(new URL(url.origin + "/api/radio/iono"), 600, ctx, ionoFresh);

// ---------- receivers: SatNOGS ground stations (CC BY-SA 4.0) ----------
async function receiversFresh() {
  const res = await fetch("https://network.satnogs.org/api/stations/?format=json", { headers: { "user-agent": UA, "accept-encoding": "gzip" } });
  if (!res.ok) return bad("receiver source unavailable", 502);
  const all = await res.json();
  const rows = all.filter((s) => s.status === "Online" && isFinite(s.lat) && isFinite(s.lng))
    .map((s) => [s.id, String(s.name || "").slice(0, 40), +(+s.lat).toFixed(3), +(+s.lng).toFixed(3), [...new Set((s.antenna || []).map((a) => a.band))].join("/"), s.observations || 0, s.success_rate == null ? null : s.success_rate, (s.last_seen || "").slice(0, 16)]);
  return json({ columns: ["id", "name", "lat", "lon", "bands", "observations", "successRate", "lastSeen"], count: rows.length, credit: "SatNOGS Network, CC BY-SA 4.0", stations: rows }, 3600);
}
export const radioReceivers = (url, env, ctx) => memo(new URL(url.origin + "/api/radio/receivers"), 3600, ctx, receiversFresh);

/** One entry for worker.js. */
export async function radio(url, env, ctx) {
  try {
    switch (url.pathname) {
      case "/api/radio/spots": return await radioSpots(url, env, ctx);
      case "/api/radio/iono": return await radioIono(url, env, ctx);
      case "/api/radio/receivers": return await radioReceivers(url, env, ctx);
    }
    return bad("not found", 404);
  } catch (e) {
    return bad("source unreachable", 502);
  }
}
