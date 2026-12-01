// Builds the compact air-quality, smoke and fire files for the Air Quality, Sensors, Wildfire Smoke and Active Fires maps.
//   node pipeline/air/build-air.mjs [--out pipeline/out/air] [--only aq,sensors,smoke,fires] [--upload]
// Needs only Node 18+ (no npm install). Every dataset is built on its own: if one source is down the others are still written (and uploaded),
// and the file of the failed one simply stays as it was (each file carries its own build time "t").
//
//   aq.json       official stations: AirNow (US EPA: US, Canada, Mexico, US embassies) + UK DEFRA UK-AIR. US AQI is computed here with the EPA
//                 breakpoints (May 2024 PM2.5 table; NowCast for PM2.5 and PM10 over the last 12 h; 8-hour mean for ozone).
//   sensors.json  Sensor.Community outdoor PM sensors of the last 30 min (citizen sensors, unvalidated)
//   smoke.json    NOAA HMS smoke polygons of today and yesterday (GeoJSON, light / medium / heavy)
//   fires.bin     NASA FIRMS VIIRS (NOAA-20 + NOAA-21) hotspots of the last 24 h, 8 bytes each (format in the header comment of the encoder below)
//
// --upload writes the files to the R2 bucket earthdar-gfs under air/ with the Cloudflare REST API (CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID
// in the environment); the Worker serves them at /data/air/<file>.
import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

const argv = process.argv.slice(2);
const arg = (k, d) => { const i = argv.indexOf("--" + k); return i < 0 ? d : (argv[i + 1] && !argv[i + 1].startsWith("--") ? argv[i + 1] : true); };
const OUT = resolve(arg("out", "pipeline/out/air"));
const ONLY = String(arg("only", "aq,sensors,smoke,fires")).split(",");
const UPLOAD = !!arg("upload", false);
const UA = "Earthdar/1.0 (+https://earthdar.com)";
const NOW = Date.now();
const HOUR = 3600e3;
const t0 = Date.now();
const log = (...a) => console.log(((Date.now() - t0) / 1000).toFixed(1).padStart(5) + "s", ...a);

async function get(url, opts = {}) {
  for (let tries = 0; ; tries++) {
    try {
      const r = await fetch(url, { ...opts, headers: { "user-agent": UA, ...(opts.headers || {}) }, signal: AbortSignal.timeout(opts.timeout || 45000) });
      if (r.status === 404 && opts.soft404) return null;
      if (!r.ok) throw new Error(r.status + " " + url);
      return r;
    } catch (e) { if (tries >= 1 || (opts.soft404 && /404/.test(String(e)))) { if (opts.soft404) return null; throw e; } }
  }
}
async function pmap(items, n, fn) {
  const out = new Array(items.length); let i = 0;
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; out[k] = await fn(items[k], k); } }));
  return out;
}

/* ---------------------------------------------------------------- US AQI (EPA, technical assistance document, May 2024 PM2.5 table) */
const BP = {
  pm25: [[0, 9.0, 0, 50], [9.1, 35.4, 51, 100], [35.5, 55.4, 101, 150], [55.5, 125.4, 151, 200], [125.5, 225.4, 201, 300], [225.5, 325.4, 301, 500]],
  pm10: [[0, 54, 0, 50], [55, 154, 51, 100], [155, 254, 101, 150], [255, 354, 151, 200], [355, 424, 201, 300], [425, 604, 301, 500]],
  o3: [[0, 0.054, 0, 50], [0.055, 0.070, 51, 100], [0.071, 0.085, 101, 150], [0.086, 0.105, 151, 200], [0.106, 0.200, 201, 300]],   // 8-hour mean, ppm
  no2: [[0, 53, 0, 50], [54, 100, 51, 100], [101, 360, 101, 150], [361, 649, 151, 200], [650, 1249, 201, 300], [1250, 1649, 301, 400], [1650, 2049, 401, 500]],   // ppb
  so2: [[0, 35, 0, 50], [36, 75, 51, 100], [76, 185, 101, 150], [186, 304, 151, 200], [305, 604, 201, 300], [605, 804, 301, 400], [805, 1004, 401, 500]],   // ppb
  co: [[0, 4.4, 0, 50], [4.5, 9.4, 51, 100], [9.5, 12.4, 101, 150], [12.5, 15.4, 151, 200], [15.5, 30.4, 201, 300], [30.5, 40.4, 301, 400], [40.5, 50.4, 401, 500]],   // 8-hour mean, ppm
};
const TRUNC = { pm25: (c) => Math.floor(c * 10) / 10, pm10: Math.floor, o3: (c) => Math.floor(c * 1000) / 1000, no2: Math.floor, so2: Math.floor, co: (c) => Math.floor(c * 10) / 10 };
export function aqi(kind, c) {
  if (c == null || !isFinite(c) || c < 0) return null;
  c = TRUNC[kind](c);
  for (const [lo, hi, a, b] of BP[kind]) if (c <= hi) return Math.round(((b - a) / (hi - lo)) * (c - lo) + a);
  return 500;
}
/** EPA NowCast for PM: v = concentrations newest first (null = missing), at most 12 */
export function nowcast(v) {
  v = v.slice(0, 12);
  if (v[0] == null || v.slice(0, 3).filter((x) => x != null).length < 2) return null;
  const ok = v.filter((x) => x != null), max = Math.max(...ok), min = Math.min(...ok);
  if (max <= 0) return 0;
  let w = 1 - (max - min) / max; if (w <= 0.5) w = 0.5;
  let num = 0, den = 0;
  v.forEach((c, i) => { if (c != null) { const f = Math.pow(w, i); num += c * f; den += f; } });
  return num / den;
}
const mean8 = (v) => { const ok = v.slice(0, 8).filter((x) => x != null); return ok.length >= 6 ? ok.reduce((a, b) => a + b, 0) / ok.length : null; };
const cat = (a) => (a <= 50 ? 0 : a <= 100 ? 1 : a <= 150 ? 2 : a <= 200 ? 3 : a <= 300 ? 4 : 5);
const r1 = (x) => (x == null ? null : Math.round(x * 10) / 10);
const r0 = (x) => (x == null ? null : Math.round(x));
const title = (s) => (s === s.toUpperCase() ? s.toLowerCase().replace(/(^|[\s(\-/])([a-z])/g, (m, a, b) => a + b.toUpperCase()) : s);
const COUNTRY = { CA: "Canada", MX: "Mexico" };   // FIPS codes of AirNow; US sites get their state, the others (embassy monitors) are named by their city

/** series: { pm25, pm10, o3 (ppb), no2 (ppb), so2 (ppb), co (ppm) } each newest-first arrays (index 0 = the newest hour of the station).
 *  Returns the compact row part [aqi, pm25, pm10, o3, no2, so2, co] or null when the station has nothing. */
function summarize(s) {
  const first = (a) => (a ? a.find((x) => x != null) : null);
  const pm25 = first(s.pm25), pm10 = first(s.pm10), o3 = first(s.o3), no2 = first(s.no2), so2 = first(s.so2), co = first(s.co);
  const cand = [
    ["PM2.5", s.pm25 ? aqi("pm25", nowcast(s.pm25)) : null],
    ["PM10", s.pm10 ? aqi("pm10", nowcast(s.pm10)) : null],
    ["O3", s.o3 ? aqi("o3", mean8(s.o3) == null ? null : mean8(s.o3) / 1000) : null],
    ["NO2", no2 == null ? null : aqi("no2", no2)],
    ["SO2", so2 == null ? null : aqi("so2", so2)],
    ["CO", s.co ? aqi("co", mean8(s.co)) : null],
  ].filter((c) => c[1] != null);
  const best = cand.sort((a, b) => b[1] - a[1])[0];
  if (pm25 == null && !best) return null;
  return { aqi: best ? best[1] : null, main: best ? best[0] : "", pm25: r1(pm25), pm10: r0(pm10), o3: r0(o3), no2: r0(no2), so2: r0(so2), co: r1(co) };
}

/* ---------------------------------------------------------------- AirNow */
const AN = "https://files.airnowtech.org/airnow/";
async function buildAirnow() {
  const H = Math.floor(NOW / HOUR);
  const stamp = (h) => new Date(h * HOUR).toISOString().replace(/[-:T]/g, "").slice(0, 10);   // YYYYMMDDHH
  const [sitesRes, ...files] = await Promise.all([
    get(AN + "today/Monitoring_Site_Locations_V2.dat"),
    ...Array.from({ length: 13 }, (_, i) => get(AN + "today/HourlyData_" + stamp(H - i) + ".dat", { soft404: true }).then((r) => (r ? r.arrayBuffer() : null)).catch(() => null)),
  ]);
  const sites = new Map();
  (await sitesRes.text()).split("\n").slice(1).forEach((l) => {
    const c = l.split("|"); if (c.length < 20) return;
    const lat = Number(c[11]), lon = Number(c[12]);
    if (!isFinite(lat) || !isFinite(lon) || (Math.abs(lat) < 0.01 && Math.abs(lon) < 0.01) || c[7] !== "Active") return;
    const rec = { lat, lon, name: c[6], st: c[19], agency: c[9], cc: c[15] };
    sites.set(c[0], rec); sites.set(c[1], rec);
  });
  const dec = new TextDecoder("latin1");
  const KIND = { "PM2.5": "pm25", PM10: "pm10", OZONE: "o3", NO2: "no2", SO2: "so2", CO: "co" };
  const st = new Map();   // site record -> { raw: {kind: Array(13)} }
  let have = 0;
  files.forEach((buf, i) => {
    if (!buf) return; have++;
    dec.decode(buf).split("\n").forEach((l) => {
      const p = l.split("|"); const kind = KIND[p[5]]; if (!kind) return;
      const v = parseFloat(p[7]); if (!isFinite(v) || v < 0) return;
      const site = sites.get(p[2]); if (!site) return;
      let e = st.get(site); if (!e) st.set(site, (e = { raw: {} }));
      (e.raw[kind] = e.raw[kind] || new Array(13).fill(null))[i] = v;   // i = hours before the current hour
    });
  });
  log("airnow: " + have + " hourly files, " + st.size + " stations");
  const rows = [];
  for (const [site, e] of st) {
    // newest hour of this station (at most 3 h old), then every series is cut to start there
    let k = 0; const ex = Object.values(e.raw);
    while (k < 3 && !ex.some((a) => a[k] != null)) k++;
    if (k >= 3) continue;
    const s = {}; for (const [kind, a] of Object.entries(e.raw)) s[kind] = a.slice(k);
    const sum = summarize(s); if (!sum) continue;
    const t = Math.round(((H - k) * HOUR) / 6e4);
    rows.push([Math.round(site.lat * 1e4) / 1e4, Math.round(site.lon * 1e4) / 1e4, (title(site.name.replace(/[\s-]+$/, "")) + (site.cc === "US" && site.st ? ", " + site.st : COUNTRY[site.cc] ? ", " + COUNTRY[site.cc] : "")).replace(/\s+/g, " ").trim(), 0, t, sum.aqi, sum.pm25, sum.pm10, sum.o3, sum.no2, sum.so2, sum.co, sum.main]);
  }
  return rows;
}

/* ---------------------------------------------------------------- UK DEFRA UK-AIR (SOS REST API, Open Government Licence v3.0) */
const DF = "https://uk-air.defra.gov.uk/sos-ukair/api/v1/";
async function buildDefra() {
  const PH = { pm25: 6001, pm10: 5, no2: 8, o3: 7 }, UG = { no2: 1.88, o3: 1.96 };   // ug/m3 per ppb at 25 C
  const stations = new Map();
  const endIso = new Date(NOW).toISOString();
  await Promise.all(Object.entries(PH).map(async ([kind, ph]) => {
    const ts = await (await get(DF + "timeseries?phenomenon=" + ph + "&expanded=true&force_latest_values=true&status_intervals=false&rendering_hints=false")).json();
    const live = ts.filter((t) => t.lastValue && NOW - t.lastValue.timestamp < 6 * HOUR && t.station && t.station.geometry && Array.isArray(t.station.geometry.coordinates) && isFinite(t.station.geometry.coordinates[0]));
    if (!live.length) return;
    const data = await (await get(DF + "timeseries/getData", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ timeseries: live.map((t) => t.id), timespan: "PT13H/" + endIso }) })).json();
    live.forEach((t) => {
      const vals = ((data[t.id] && data[t.id].values) || []).filter((v) => v.value != null && isFinite(v.value) && v.value >= 0);
      if (!vals.length) return;
      const newest = Math.max(...vals.map((v) => v.timestamp));
      const arr = new Array(13).fill(null);
      vals.forEach((v) => { const i = Math.round((newest - v.timestamp) / HOUR); if (i >= 0 && i < 13) arr[i] = kind in UG ? v.value / UG[kind] : v.value; });
      const [lat, lon] = t.station.geometry.coordinates;
      const id = t.station.properties.id;
      let e = stations.get(id); if (!e) stations.set(id, (e = { lat, lon, name: String(t.station.properties.label).replace(/-(Particulate|Nitrogen|Ozone|Sulphur|Carbon).*$/i, ""), series: {}, newest: 0 }));
      e.series[kind] = arr; e.newest = Math.max(e.newest, newest);
    });
  }));
  const rows = [];
  for (const e of stations.values()) {
    // align the series: every array starts at its own newest value; drop a pollutant that is more than 3 h older than the station's newest
    const s = {};
    for (const [k, a] of Object.entries(e.series)) s[k] = a;
    const sum = summarize(s); if (!sum) continue;
    rows.push([Math.round(e.lat * 1e4) / 1e4, Math.round(e.lon * 1e4) / 1e4, e.name.replace(/\s+/g, " ").trim() + ", UK", 1, Math.round(e.newest / 6e4), sum.aqi, sum.pm25, sum.pm10, sum.o3, sum.no2, null, null, sum.main]);
  }
  log("defra: " + rows.length + " stations");
  return rows;
}

async function buildAq() {
  const [an, df] = await Promise.allSettled([buildAirnow(), buildDefra()]);
  const rows = [];
  if (an.status === "fulfilled") rows.push(...an.value); else console.log("::warning::AirNow failed: " + an.reason);
  if (df.status === "fulfilled") rows.push(...df.value); else console.log("::warning::DEFRA failed: " + df.reason);
  if (!rows.length) throw new Error("no air quality stations");
  return JSON.stringify({
    t: Math.round(NOW / 1000),
    src: ["AirNow (US EPA and partner agencies)", "UK-AIR (Defra)"],
    // [lat, lon, name, src, observed (unix minutes), US AQI, PM2.5 ug/m3, PM10 ug/m3, ozone ppb, NO2 ppb, SO2 ppb, CO ppm, main pollutant]
    cols: ["lat", "lon", "name", "src", "min", "aqi", "pm25", "pm10", "o3", "no2", "so2", "co", "main"],
    s: rows,
  });
}

/* ---------------------------------------------------------------- Sensor.Community */
async function buildSensors() {
  const j = await (await get("https://data.sensor.community/static/v2/data.dust.min.json", { timeout: 90000 })).json();
  const OK = /^(SDS011|SDS021|PMS\d+|SPS30|HPM|NextPM|SEN5x)$/;   // laser sensors; the PPD42NS is not a mass sensor
  const seen = new Map();
  j.forEach((r) => {
    if (!r.location || r.location.indoor || !OK.test(r.sensor.sensor_type.name)) return;
    const ts = Date.parse(r.timestamp.replace(" ", "T") + "Z"); if (!isFinite(ts) || NOW - ts > 30 * 60e3 || ts - NOW > 10 * 60e3) return;
    let p1 = null, p2 = null;
    r.sensordatavalues.forEach((v) => { if (v.value_type === "P1") p1 = parseFloat(v.value); else if (v.value_type === "P2") p2 = parseFloat(v.value); });
    if (p1 == null || p2 == null || !isFinite(p1) || !isFinite(p2) || p2 < 0 || p2 > 1000 || p1 > 2000 || p2 > p1 + 5) return;   // impossible readings
    const lat = Number(r.location.latitude), lon = Number(r.location.longitude);
    if (!isFinite(lat) || !isFinite(lon)) return;
    seen.set(r.location.id + "/" + r.sensor.id, [Math.round(lat * 1e3) / 1e3, Math.round(lon * 1e3) / 1e3, r1(p2), r1(p1), Math.max(0, Math.round((NOW - ts) / 6e4))]);
  });
  let rows = [...seen.values()];
  // a lone sensor far above its neighbors is a faulty or fog-soaked one (laser sensors read hundreds in fog): drop it. A real smoke event raises the neighbors too, so those stay.
  const grid = new Map(), key = (la, lo) => Math.floor(la * 4) + "," + Math.floor(lo * 4);   // 0.25 degree cells
  rows.forEach((r) => { const k = key(r[0], r[1]); (grid.get(k) || grid.set(k, []).get(k)).push(r[2]); });
  const before = rows.length;
  rows = rows.filter((r) => {
    if (r[2] < 100) return true;
    const cy = Math.floor(r[0] * 4), cx = Math.floor(r[1] * 4), near = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) near.push(...(grid.get((cy + dy) + "," + (cx + dx)) || []));
    if (near.length < 6) return true;
    near.sort((a, b) => a - b);
    return r[2] <= 3 * near[near.length >> 1] + 30;
  });
  log("sensors: " + rows.length + " of " + j.length + " records (" + (before - rows.length) + " outliers dropped)");
  if (rows.length < 500) throw new Error("too few sensors: " + rows.length);
  return JSON.stringify({ t: Math.round(NOW / 1000), cols: ["lat", "lon", "pm25", "pm10", "ageMin"], s: rows });
}

/* ---------------------------------------------------------------- NOAA HMS smoke */
async function buildSmoke() {
  const HMS = "https://satepsanone.nesdis.noaa.gov/pub/FIRE/web/HMS/Smoke_Polygons/KML/";
  const feats = [];
  for (let back = 0; back < 3; back++) {
    const d = new Date(NOW - back * 864e5), Y = d.getUTCFullYear(), M = String(d.getUTCMonth() + 1).padStart(2, "0"), D = String(d.getUTCDate()).padStart(2, "0");
    const r = await get(HMS + Y + "/" + M + "/hms_smoke" + Y + M + D + ".kml", { soft404: true }); if (!r) continue;
    const kml = await r.text();
    for (const pm of kml.split("<Placemark").slice(1)) {
      const dens = (pm.match(/Density:\s*(\w+)/) || [])[1], level = { Light: 1, Medium: 2, Heavy: 3 }[dens]; if (!level) continue;
      const time = (s) => { const m = String(s || "").match(/(\d{4})(\d{3})\s+(\d{2})(\d{2})UTC/); return m ? Math.round(Date.UTC(+m[1], 0, +m[2], +m[3], +m[4]) / 1000) : null; };
      const start = time((pm.match(/Start Time:\s*([^<]*)/) || [])[1]), end = time((pm.match(/End Time:\s*([^<]*)/) || [])[1]), sat = (pm.match(/Satellite:\s*([^<\]]*)/) || [])[1];
      const polys = [];
      for (const poly of pm.split("<Polygon").slice(1)) {
        const rings = [...poly.matchAll(/<coordinates>([^<]*)<\/coordinates>/g)].map((m) => m[1].trim().split(/\s+/).map((c) => c.split(",").slice(0, 2).map((x) => Math.round(parseFloat(x) * 1e3) / 1e3)).filter((c) => c.length === 2 && isFinite(c[0]) && isFinite(c[1])));
        const good = rings.filter((rg) => rg.length >= 4); if (good.length) polys.push(good);
      }
      if (!polys.length) continue;
      feats.push({ type: "Feature", properties: { d: level, s: start, e: end, sat: (sat || "").trim(), day: back }, geometry: polys.length === 1 ? { type: "Polygon", coordinates: polys[0] } : { type: "MultiPolygon", coordinates: polys } });
    }
    if (back >= 1 && feats.length) break;   // today and yesterday are enough; a day that has no file yet is skipped
  }
  feats.sort((a, b) => a.properties.d - b.properties.d);
  log("smoke: " + feats.length + " polygons");
  if (!feats.length) throw new Error("no smoke polygons");
  return JSON.stringify({ type: "FeatureCollection", t: Math.round(NOW / 1000), features: feats });
}

/* ---------------------------------------------------------------- FIRMS VIIRS hotspots
   fires.bin: 12-byte header  "FR1\0" | uint32 build time (unix s) | uint32 count   (little endian)
   then count records of 8 bytes: lat uint24 ((lat+90)/180*16777215) | lon uint24 ((lon+180)/360*16777215) | frp uint8 (round(log2(1+MW)*20)) | age uint8 (minutes since the satellite saw it / 6)
   decode: lat = q/16777215*180-90, lon = q/16777215*360-180, frp = 2^(q/20)-1 MW, age minutes = q*6 */
async function buildFires() {
  const FI = "https://firms.modaps.eosdis.nasa.gov/data/active_fire/";
  const srcs = ["noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv", "noaa-21-viirs-c2/csv/J2_VIIRS_C2_Global_24h.csv", "suomi-npp-viirs-c2/csv/SUOMI_VIIRS_C2_Global_24h.csv"];
  const texts = await Promise.allSettled(srcs.map(async (s) => (await get(FI + s, { timeout: 120000 })).text()));
  const pts = [];
  texts.forEach((t, k) => {
    if (t.status !== "fulfilled") { console.log("::warning::FIRMS " + srcs[k] + " failed: " + t.reason); return; }
    const lines = t.value.split("\n"); const h = lines[0].trim().split(",");
    const iLat = h.indexOf("latitude"), iLon = h.indexOf("longitude"), iD = h.indexOf("acq_date"), iT = h.indexOf("acq_time"), iC = h.indexOf("confidence"), iF = h.indexOf("frp");
    if (iLat < 0 || iF < 0) return;
    for (let i = 1; i < lines.length; i++) {
      const c = lines[i].split(","); if (c.length < h.length) continue;
      if (/^l/i.test(c[iC])) continue;   // low confidence
      const lat = +c[iLat], lon = +c[iLon], frp = +c[iF]; if (!isFinite(lat) || !isFinite(lon)) continue;
      const ts = Date.parse(c[iD] + "T" + c[iT].slice(0, 2) + ":" + c[iT].slice(2, 4) + ":00Z");
      const age = Math.round((NOW - ts) / 36e4); if (!isFinite(age) || age < 0 || age > 240) continue;
      pts.push([lat, lon, frp, age]);
    }
  });
  log("fires: " + pts.length + " hotspots");
  if (pts.length < 1000) throw new Error("too few hotspots: " + pts.length);
  const buf = Buffer.alloc(12 + pts.length * 8);
  buf.write("FR1\0", 0, "latin1"); buf.writeUInt32LE(Math.round(NOW / 1000), 4); buf.writeUInt32LE(pts.length, 8);
  const u24 = (b, o, v) => { b[o] = v & 255; b[o + 1] = (v >> 8) & 255; b[o + 2] = (v >> 16) & 255; };
  pts.forEach(([lat, lon, frp, age], i) => {
    const o = 12 + i * 8;
    u24(buf, o, Math.round(((lat + 90) / 180) * 16777215)); u24(buf, o + 3, Math.round(((lon + 180) / 360) * 16777215));
    buf[o + 6] = Math.max(0, Math.min(255, Math.round(Math.log2(1 + Math.max(0, frp)) * 20))); buf[o + 7] = age;
  });
  return buf;
}

/* ---------------------------------------------------------------- run */
const JOBS = { aq: ["aq.json", buildAq, "application/json"], sensors: ["sensors.json", buildSensors, "application/json"], smoke: ["smoke.json", buildSmoke, "application/json"], fires: ["fires.bin", buildFires, "application/octet-stream"] };
async function upload(name, data, type) {
  const token = process.env.CLOUDFLARE_API_TOKEN, acct = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!token || !acct) throw new Error("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed for --upload");
  const r = await fetch("https://api.cloudflare.com/client/v4/accounts/" + acct + "/r2/buckets/earthdar-gfs/objects/" + encodeURIComponent("air/" + name), {
    method: "PUT", headers: { authorization: "Bearer " + token, "content-type": type }, body: data,
  });
  if (!r.ok) throw new Error("R2 upload " + name + ": " + r.status + " " + (await r.text()).slice(0, 200));
}
mkdirSync(OUT, { recursive: true });
const done = [], failed = [];
await Promise.all(ONLY.filter((k) => JOBS[k]).map(async (k) => {
  const [file, fn, type] = JOBS[k];
  try {
    const data = await fn();
    writeFileSync(join(OUT, file), data);
    log("wrote " + file + " " + (data.length / 1024).toFixed(0) + " KB");
    if (UPLOAD) await upload(file, data, type);
    done.push(file);
  } catch (e) { failed.push(file); console.log("::error::" + file + ": " + (e && e.message || e)); }
}));
log("done: " + done.join(", ") + (failed.length ? "  FAILED: " + failed.join(", ") : ""));
if (!done.length) process.exit(1);
