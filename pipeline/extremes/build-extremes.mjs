#!/usr/bin/env node
/* "Extremes right now": the hottest, coldest, windiest, rainiest and snowiest places on Earth, the highest waves and the biggest earthquakes of the week.
   Usage:  node pipeline/extremes/build-extremes.mjs [--out extremes-out] [--upload] [--waves-base https://earthdar.com/data/waves]
   Writes {out}/latest.json; with --upload it also goes to the R2 bucket earthdar-gfs as extremes/latest.json (served at /data/extremes/latest.json, one small file).
   Runs every hour in .github/workflows/events.yml (plain Node 22, no npm install, about 40 seconds, about 15 MB downloaded). Everything it reads is public domain:
   NOAA GFS (model, 0.25 degree), NOAA Aviation Weather Center METARs (measured), NOAA GFS-Wave (our own published wave frames) and the USGS earthquake feed.

   THE FILE  extremes/latest.json  (schema 1; every list is already sorted, rank 1 first, and has at most 10 entries, no two within a few hundred km of each other)
   {
     schema: 1, generated: ISO time, sources: [ { name, url, license } ],
     model:  { run: ISO time of the GFS run, now: ISO time the "right now" fields are valid, from, to: ISO times of the 24 h rain and snow window },
     hottest: { unit: "C",  model: [item], observed: [item] },     coldest: same,
     windiest: { unit: "m/s", land: [item], sea: [item], observed: [item] },
     rainiest: { unit: "mm", from, to, items: [item] },            snowiest: { unit: "cm", from, to, items: [item] },
     waves:   { unit: "m", at: ISO time, run: ISO time, items: [item] },
     quakes:  { unit: "M", since: ISO time, items: [item] }
   }
   item = { rank, v (the number, in the list's unit), lat, lon, place, where, ... }  place = what to print first ("Furnace Creek", "120 km NE of Pahrump", "Southern Ocean"),
          where = region and country ("California, United States"), plus per list:
          hottest, coldest (model):  elev (m, model terrain)           (observed): station (ICAO id), elev, dew (C), time (ISO)
          windiest (model):          gust (m/s), elev (land only)      (observed): station, gust (m/s or null), time
          rainiest, snowiest:        rain (mm of water), snow (cm of snow, 10:1)    "v" is the one the list is about
          waves:                     period (s), dir (degrees the waves come from)
          quakes:                    time (ms), depth (km), mag (= v), url (USGS), tsunami (0/1), sig, id, page (path of the Earthdar page, M6+ or significance 600+ only)
   "model" lists are the NOAA GFS model on a 0.25 degree grid (land only, except windiest.sea and waves): values are what the model says for a 25 km square, a real
   thermometer can read a few degrees more or less. "observed" lists are airport METARs of the last 100 minutes (about 5,000 stations, none in most of Antarctica,
   the Sahara or Siberia). Whoever uses the file should say which one a number is. */
import fs from "node:fs/promises";
import path from "node:path";
import { gunzipSync } from "node:zlib";
import { fileURLToPath } from "node:url";
import { fetchFields, BUCKET, runId, runDate } from "../lib/gfs-core.mjs";
import { sumWindows } from "../lib/windows.mjs";
import { decodePng } from "../lib/png-decode.mjs";
import { putR2 } from "../lib/r2.mjs";
import { quakeSlug } from "../../src/events.js";
import { loadNames, distKm } from "./names.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "1"] : null)).filter(Boolean));
const out = path.resolve(args.out || path.join(here, "..", "out", "extremes"));
const WAVES = args["waves-base"] || "https://earthdar.com/data/waves";
const UA = "Earthdar/1.0 (+https://earthdar.com)";
const log = (m) => console.log(new Date().toISOString().slice(11, 19), m);
const HOUR = 3600000, N = 1440 * 721;
const names = loadNames();
const r1 = (x) => Math.round(x * 10) / 10, r2 = (x) => Math.round(x * 100) / 100;
const iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, "Z");
const get = async (url, opts = {}) => {
  for (let i = 0; i < 3; i++) {
    try { const r = await fetch(url, { ...opts, headers: { "user-agent": UA, ...(opts.headers || {}) }, signal: AbortSignal.timeout(60000) }); if (r.ok) return r; if (i === 2 || r.status === 404) throw new Error(url + ": " + r.status); }
    catch (e) { if (i === 2) throw e; }
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
};
const lonOf = (i) => { const x = (i % 1440) * 0.25; return x > 180 ? x - 360 : x; }, latOf = (i) => 90 - Math.floor(i / 1440) * 0.25;

/** The n biggest (sign 1) or smallest (sign -1) values of a field, where mask(i), no two of them closer than sepKm: one entry per region, not ten grid points of one heat wave. */
function top(vals, mask, sign, n, sepKm, lat = latOf, lon = lonOf, size = N) {
  const idx = []; for (let i = 0; i < size; i++) if (mask(i) && vals[i] === vals[i]) idx.push(i);
  const order = Uint32Array.from(idx).sort((a, b) => sign * (vals[b] - vals[a]));
  const picked = [];
  for (const i of order) {
    const la = lat(i), lo = lon(i);
    if (picked.every((q) => distKm(la, lo, q.lat, q.lon) >= sepKm)) { picked.push({ i, lat: la, lon: lo }); if (picked.length === n) break; }
  }
  return picked;
}

/* ---------------- the GFS run and the hours it is read at ---------------- */
async function findRun(now) {
  const base = Math.floor(now / 21600000) * 21600000;
  for (let i = 0; i < 6; i++) {
    const t = base - i * 21600000, id = runId(new Date(t)), hNow = Math.round((now - t) / HOUR), b0 = 6 * Math.round(hNow / 6), last = b0 + 24;
    if (hNow > 110) break;
    try {
      const r = await fetch(`${BUCKET}/gfs.${id.slice(0, 8)}/${id.slice(8, 10)}/atmos/gfs.t${id.slice(8, 10)}z.pgrb2.0p25.f${String(last).padStart(3, "0")}.idx`, { method: "HEAD" });
      if (r.ok) return { id, t, hNow, b0 };
    } catch (e) { /* the run before */ }
    log(`run ${id}: f${last} not published yet`);
  }
  throw new Error("no usable GFS run");
}

async function modelLists(run) {
  const { id, hNow, b0 } = run;
  const NOW = [[/:TMP:2 m above ground:/, "t"], [/:UGRD:10 m above ground:/, "u"], [/:VGRD:10 m above ground:/, "v"], [/:GUST:surface:/, "gust"], [/:LAND:surface:/, "land"]];
  const [{ values: f }, { values: o }, acc] = await Promise.all([
    fetchFields(fetch, id, hNow, NOW, { full: true }),
    fetchFields(fetch, id, 0, [[/:HGT:surface:/, "orog"]], { full: true }),
    sumWindows(fetch, id, [b0 + 6, b0 + 12, b0 + 18, b0 + 24], { full: true }, 4, () => {}),
  ]);
  const land = (i) => f.land[i] > 0.5, sea = (i) => f.land[i] < 0.5;
  const ws = new Float32Array(N); for (let i = 0; i < N; i++) ws[i] = Math.hypot(f.u[i], f.v[i]);
  const tc = new Float32Array(N); for (let i = 0; i < N; i++) tc[i] = f.t[i] - 273.15;
  const snowCm = acc.snow;   // mm of water falling as snow = cm of snow at 10:1
  const item = (p, k, v, extra, isSea) => Object.assign({ rank: k + 1, v, lat: p.lat, lon: r2(p.lon) }, isSea ? names.sea(p.lat, p.lon) : names.land(p.lat, p.lon), extra);
  const land10 = (vals, sign, sep, round, extra) => top(vals, land, sign, 10, sep).map((p, k) => item(p, k, round(vals[p.i]), extra(p.i)));
  const elev = (i) => ({ elev: Math.round(o.orog[i]) });
  log("model fields ready");
  return {
    now: iso(run.t + hNow * HOUR), from: iso(run.t + b0 * HOUR), to: iso(run.t + (b0 + 24) * HOUR),
    hottest: land10(tc, 1, 500, r1, elev), coldest: land10(tc, -1, 500, r1, elev),
    windLand: land10(ws, 1, 500, r1, (i) => ({ gust: r1(f.gust[i]), elev: Math.round(o.orog[i]) })),
    windSea: top(ws, sea, 1, 10, 700).map((p, k) => item(p, k, r1(ws[p.i]), { gust: r1(f.gust[p.i]) }, true)),
    rain: top(acc.rain, land, 1, 10, 350).map((p, k) => item(p, k, Math.round(acc.rain[p.i]), { rain: Math.round(acc.rain[p.i]), snow: Math.round(snowCm[p.i]) })),
    snow: top(snowCm, land, 1, 10, 350).map((p, k) => item(p, k, Math.round(snowCm[p.i]), { rain: Math.round(acc.rain[p.i]), snow: Math.round(snowCm[p.i]) })),
  };
}

/* ---------------- measured: METARs ---------------- */
async function observedLists() {
  const [csv, st] = await Promise.all([get("https://aviationweather.gov/data/cache/metars.cache.csv.gz").then((r) => r.arrayBuffer()), get("https://aviationweather.gov/data/cache/stations.cache.json.gz").then((r) => r.arrayBuffer())]);
  const stations = {}; for (const s of JSON.parse(gunzipSync(Buffer.from(st)).toString("utf8"))) if (s.icaoId) stations[s.icaoId] = s;
  const lines = gunzipSync(Buffer.from(csv)).toString("utf8").split("\n"), head = lines[0].split(","), col = (n) => head.indexOf(n);
  const C = { id: col("station_id"), time: col("observation_time"), lat: col("latitude"), lon: col("longitude"), t: col("temp_c"), td: col("dewpoint_c"), w: col("wind_speed_kt"), g: col("wind_gust_kt"), el: col("elevation_m") };
  const rows = [], cutoff = Date.now() - 100 * 60000;
  for (const l of lines.slice(1)) {
    if (!l) continue;
    const c = l.slice(l.indexOf('",') + 2).split(",");   // the raw text (first column) is quoted and has no commas inside after the quote
    const idc = (i) => c[i - 1];                          // shift: the first column was removed
    const time = Date.parse(idc(C.time)), lat = +idc(C.lat), lon = +idc(C.lon), t = idc(C.t) === "" ? NaN : +idc(C.t), w = idc(C.w) === "" ? NaN : +idc(C.w) * 0.514444, g = idc(C.g) === "" ? NaN : +idc(C.g) * 0.514444;
    if (!(time >= cutoff) || !isFinite(lat) || !isFinite(lon)) continue;
    rows.push({ id: idc(C.id), time, lat, lon, t, td: idc(C.td) === "" ? null : +idc(C.td), w, g, el: idc(C.el) === "" ? null : +idc(C.el) });
  }
  const ok = rows.filter((r) => r.t > -80 && r.t < 62);
  const nameOf = (r) => {
    const s = stations[r.id], cc = s && s.country, state = s && s.state && cc === "US" ? s.state : "";
    const site = s && s.site ? s.site.replace(/\s+/g, " ").replace(/\bArpt\b/g, "Airport").replace(/\bIntl\b/g, "International").replace(/\bAp\b/g, "Airport").trim() : r.id;
    return { place: site, where: cc ? (state ? state + ", " : "") + names.countryName(cc) : names.land(r.lat, r.lon).where };
  };
  const pick = (list, key, sign, n, sep) => {
    const sorted = list.filter((r) => isFinite(key(r))).sort((a, b) => sign * (key(b) - key(a))), picked = [];
    for (const r of sorted) if (picked.every((q) => distKm(r.lat, r.lon, q.lat, q.lon) >= sep)) { picked.push(r); if (picked.length === n) break; }
    return picked;
  };
  const base = (r, k, v) => Object.assign({ rank: k + 1, v, lat: r.lat, lon: r2(r.lon) }, nameOf(r), { station: r.id, elev: r.el, time: iso(r.time) });
  const windy = rows.filter((r) => r.w < 90 && (isFinite(r.w) || isFinite(r.g)));
  log(rows.length + " METARs in the last 100 minutes");
  return {
    hottest: pick(ok, (r) => r.t, 1, 10, 300).map((r, k) => Object.assign(base(r, k, r.t), { dew: r.td })),
    coldest: pick(ok, (r) => r.t, -1, 10, 300).map((r, k) => Object.assign(base(r, k, r.t), { dew: r.td })),
    windiest: pick(windy, (r) => (isFinite(r.w) ? r.w : r.g), 1, 10, 300).map((r, k) => Object.assign(base(r, k, r1(isFinite(r.w) ? r.w : r.g)), { gust: isFinite(r.g) ? r1(r.g) : null })),
  };
}

/* ---------------- waves: our own published GFS-Wave frames ---------------- */
async function waveList() {
  const man = await (await get(WAVES + "/latest.json")).json();
  const times = man.times.map(Date.parse), now = Date.now();
  let k = 0; for (let i = 0; i < times.length; i++) if (Math.abs(times[i] - now) < Math.abs(times[k] - now)) k = i;
  const file = man.products.wave.files[k], png = decodePng(new Uint8Array(await (await get(WAVES + "/" + man.runId + "/" + file)).arrayBuffer()));
  const { w, h, data } = png;
  const hs = new Float32Array(w * h), q = (i) => data[i * 3];
  for (let i = 0; i < w * h; i++) hs[i] = q(i) === 0 ? NaN : 26 * Math.pow(q(i) / 255, 2);
  const lat = (i) => 90 - Math.floor(i / w) * 0.5, lon = (i) => { const x = (i % w) * 0.5; return x > 180 ? x - 360 : x; };
  const items = top(hs, () => true, 1, 10, 900, lat, lon, w * h).map((p, n) => Object.assign({ rank: n + 1, v: r1(hs[p.i]), lat: p.lat, lon: r2(p.lon) }, names.sea(p.lat, p.lon), { period: Math.round(data[p.i * 3 + 1] / 255 * 32), dir: Math.round(data[p.i * 3 + 2] / 255 * 360) }));
  log("waves frame f" + man.hours[k] + " of run " + man.runId + ", highest " + (items[0] ? items[0].v : "none") + " m");
  return { at: man.times[k], run: man.run, items };
}

/* ---------------- earthquakes: USGS, last 7 days ---------------- */
async function quakeList() {
  const d = await (await get("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_week.geojson")).json();
  const qs = d.features.filter((f) => f.properties.mag != null && f.properties.mag >= 4.5).sort((a, b) => b.properties.mag - a.properties.mag || b.properties.time - a.properties.time).slice(0, 10);
  return qs.map((f, k) => {
    const p = f.properties, [lon, lat, depth] = f.geometry.coordinates, q = { time: p.time, mag: p.mag, place: p.place || "" };
    const it = { rank: k + 1, v: p.mag, lat: r2(lat), lon: r2(lon), place: p.place || "Unknown place", where: "", mag: p.mag, time: p.time, depth: Math.round(depth || 0), tsunami: p.tsunami ? 1 : 0, sig: p.sig || 0, id: f.id, url: p.url };
    if (p.mag >= 6 || (p.sig || 0) >= 600) it.page = "/earthquakes/" + quakeSlug(q);
    return it;
  });
}

/* ---------------- run ---------------- */
const t0 = Date.now();
const run = await findRun(Date.now());
log(`GFS run ${run.id}, valid f${String(run.hNow).padStart(3, "0")}, rain window f${run.b0} to f${run.b0 + 24}`);
const settle = async (name, p) => { try { return await p; } catch (e) { log(name + " failed: " + e.message); return null; } };
const [model, obs, waves, quakes] = await Promise.all([modelLists(run), settle("observed", observedLists()), settle("waves", waveList()), settle("quakes", quakeList())]);
const result = {
  schema: 1, generated: iso(Date.now()),
  sources: [
    { name: "NOAA GFS 0.25 degree", url: "https://www.nco.ncep.noaa.gov/pmb/products/gfs/", license: "public domain (US government work)" },
    { name: "NOAA Aviation Weather Center METARs", url: "https://aviationweather.gov/data/api/", license: "public domain (US government work)" },
    { name: "NOAA GFS-Wave (WaveWatch III)", url: "https://polar.ncep.noaa.gov/waves/", license: "public domain (US government work)" },
    { name: "USGS Earthquake Hazards Program", url: "https://earthquake.usgs.gov/earthquakes/feed/", license: "public domain (US government work)" },
    { name: "GeoNames", url: "https://www.geonames.org", license: "CC BY 4.0 (place names)" },
  ],
  model: { run: iso(run.t), now: model.now, from: model.from, to: model.to },
  hottest: { unit: "C", model: model.hottest, observed: obs ? obs.hottest : [] },
  coldest: { unit: "C", model: model.coldest, observed: obs ? obs.coldest : [] },
  windiest: { unit: "m/s", land: model.windLand, sea: model.windSea, observed: obs ? obs.windiest : [] },
  rainiest: { unit: "mm", from: model.from, to: model.to, items: model.rain },
  snowiest: { unit: "cm", from: model.from, to: model.to, items: model.snow },
  waves: waves ? { unit: "m", at: waves.at, run: waves.run, items: waves.items } : { unit: "m", at: null, run: null, items: [] },
  quakes: { unit: "M", since: iso(Date.now() - 7 * 864e5), items: quakes || [] },
};
await fs.mkdir(out, { recursive: true });
const body = JSON.stringify(result);
await fs.writeFile(path.join(out, "latest.json"), body);
const L = (a) => (a && a[0] ? a[0].v + " " + a[0].place : "-");
log(`hottest ${L(result.hottest.model)} | coldest ${L(result.coldest.model)} | wind ${L(result.windiest.land)} | rain ${L(result.rainiest.items)} | snow ${L(result.snowiest.items)} | waves ${L(result.waves.items)} | quake ${L(result.quakes.items)}`);
if (args.upload) { await putR2("extremes/latest.json", body, "application/json", "public, max-age=300"); log("uploaded extremes/latest.json (" + body.length + " bytes)"); }
log(`done in ${((Date.now() - t0) / 1000).toFixed(0)} s, ${(body.length / 1e3).toFixed(1)} KB`);
