// The aurora data job: what the "Northern lights tonight in <city>" pages and the aurora push alert read. Runs hourly in .github/workflows/events.yml
// (its own step, before the push step), never in the Worker.
//   node pipeline/aurora/build-aurora.mjs [--dry] [--dir <folder>] [--src <folder>] [--gfs-url <address>] [--now <ISO time>] [--out <folder>]
// Reads (all public domain, NOAA; nothing is fetched per visitor, this is the only reader):
//   NOAA SWPC  products/noaa-planetary-k-index-forecast.json   Kp, observed / estimated / predicted, 3-hour blocks, about 3 days ahead
//              products/noaa-scales.json, products/alerts.json  the G scale per day and the WATCH / WARNING / ALERT messages
//              json/ovation_aurora_latest.json                  the OVATION aurora probability, 1 degree grid, valid 30 to 90 minutes ahead (about 150 KB gzipped)
//              text/aurora-nowcast-hemi-power.txt               OVATION hemispheric power (GW), every 5 minutes
//              json/rtsw/rtsw_mag_1m.json, rtsw_wind_1m.json    solar wind Bz and speed at L1 (about 300 KB, only the newest reading is kept)
//   NOAA GFS   total cloud cover frames of the newest run (R2 <run>/cloud_fNNN.png, written by .github/workflows/gfs.yml), sampled at every place; only when a
//              new GFS run is out (every 6 hours), the samples are kept in R2 aurora/cloud.json meanwhile
// Writes (R2 earthdar-gfs, served as /data/aurora/*; --dir for a folder laid out like the bucket, --out to also write the files into a folder to look at):
//   aurora/state.json   what the city pages read: the Kp series (from 24 hours ago to 3 days ahead), OVATION and cloud cover at every place (src/aurora-places.js)
//   aurora/alert.json   the storm alert state (src/aurora-alert.js): active, status, storm { id, peakKp, peakG, ... }, the best places tonight. The push sender and
//                       other features (bots, a daily page) read this one: it is small and its fields are stable (v: 1)
//   aurora/cloud.json   the cloud cache described above
// Without CLOUDFLARE_API_TOKEN / --dir it reads and prints only (a dry run); with --gfs-url https://earthdar.com/data/gfs it reads the cloud frames from the live site.
import { readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { PLACES, placePath } from "../../src/aurora-places.js";
import { parseKp, parseMessages, parseHemiPower, parseScales, evaluate } from "../../src/aurora-alert.js";
import { AuroraCalc } from "../../src/aurora-lib.js";
import { apiStore, dirStore, urlStore, http } from "../lib/r2store.mjs";
import { decodePng } from "../lib/png-read.mjs";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true; };
const DIR = arg("dir", null), SRC = arg("src", null), GFS_URL = arg("gfs-url", null), OUT = arg("out", null);
const NOW = arg("now", null) ? Date.parse(arg("now", null)) : Date.now();
let DRY = !!arg("dry", false);
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const warn = (...a) => console.log("::warning::" + a.join(" "));
const SWPC = "https://services.swpc.noaa.gov/";
const FILE = { kp: "products_noaa-planetary-k-index-forecast.json", scales: "products_noaa-scales.json", alerts: "products_alerts.json", ovation: "json_ovation_aurora_latest.json", hp: "text_aurora-nowcast-hemi-power.txt", mag: "json_rtsw_rtsw_mag_1m.json", wind: "json_rtsw_rtsw_wind_1m.json" };
const PATH = { kp: "products/noaa-planetary-k-index-forecast.json", scales: "products/noaa-scales.json", alerts: "products/alerts.json", ovation: "json/ovation_aurora_latest.json", hp: "text/aurora-nowcast-hemi-power.txt", mag: "json/rtsw/rtsw_mag_1m.json", wind: "json/rtsw/rtsw_wind_1m.json" };

/** one NOAA file: from --src (a folder of saved copies) or the network; null when it cannot be had (logged) */
async function noaa(name, text) {
  try {
    if (SRC) { const t = readFileSync(join(SRC, FILE[name]), "utf8"); return text ? t : JSON.parse(t); }
    const r = await http(SWPC + PATH[name], { headers: { "accept-encoding": "gzip" } });
    if (!r.ok) throw new Error("HTTP " + r.status);
    return text ? await r.text() : await r.json();
  } catch (e) { warn("NOAA " + name + ": " + e.message); return null; }
}

/* ---------------------------------------------------------------- sampling */
/** bilinear value of a grid (rows north to south from lat0, columns west to east from 0 degrees, wrapping) */
function sample(data, nx, ny, step, lat, lon, lat0) {
  const x = (((lon % 360) + 360) % 360) / step, y = Math.min(ny - 1.0001, Math.max(0, (lat0 - lat) / step));
  const x0 = Math.floor(x) % nx, x1 = (x0 + 1) % nx, y0 = Math.floor(y), y1 = y0 + 1, fx = x - Math.floor(x), fy = y - y0;
  return (data[y0 * nx + x0] * (1 - fx) + data[y0 * nx + x1] * fx) * (1 - fy) + (data[y1 * nx + x0] * (1 - fx) + data[y1 * nx + x1] * fx) * fy;
}
function ovationGrid(j) {
  const g = new Float32Array(360 * 181);
  for (const c of j.coordinates || []) { const lo = Math.round(c[0]) % 360, la = Math.round(c[1]) + 90; if (la >= 0 && la <= 180) g[la * 360 + lo] = c[2]; }
  return g;
}

/** total cloud cover (%) at every place for every frame of the newest GFS run: { runId, t0, step, n, places: { slug: [..] } } */
async function cloudSamples(read, prev) {
  const m = await read.get("latest.json");
  if (!m || !m.products || !m.products.cloud) throw new Error("no GFS manifest");
  if (prev && prev.runId === m.runId && PLACES.every((p) => prev.places[p.slug])) return { cache: prev, fresh: false };
  const files = m.products.cloud.files, t0 = m.times[0], hours = m.hours, step = hours.length > 1 ? hours[1] - hours[0] : 3;
  const places = Object.fromEntries(PLACES.map((p) => [p.slug, new Array(files.length).fill(null)]));
  const queue = files.map((f, i) => [f, i]);
  await Promise.all(Array.from({ length: 5 }, async () => {
    while (queue.length) {
      const [f, i] = queue.shift();
      const bytes = await read.getBytes(m.runId + "/" + f);
      if (!bytes) { warn("cloud frame missing: " + f); continue; }
      const png = decodePng(bytes);
      if (png.channels !== 1) throw new Error("cloud frame is not gray");
      const g = m.products.cloud.grid, rg = m.products.cloud.range || [0, 100];
      for (const p of PLACES) places[p.slug][i] = Math.round(rg[0] + (sample(png.data, png.w, png.h, g.dlon, p.lat, p.lon, g.lat0) / 255) * (rg[1] - rg[0]));
    }
  }));
  return { cache: { runId: m.runId, t0, step, n: files.length, places }, fresh: true };
}

/* ---------------------------------------------------------------- run */
const store = DIR ? dirStore(DIR) : process.env.CLOUDFLARE_API_TOKEN ? apiStore() : null;
if (!store && !DRY) { log("no CLOUDFLARE_API_TOKEN and no --dir: dry run (nothing is written)"); DRY = true; }
const read = GFS_URL ? urlStore(GFS_URL) : store;
const tryGet = async (k) => { try { return store ? await store.get(k) : null; } catch (e) { warn("read " + k + ": " + e.message); return null; } };

const [prevAlert, prevState, prevCloud] = await Promise.all([tryGet("aurora/alert.json"), tryGet("aurora/state.json"), tryGet("aurora/cloud.json")]);
const [kpJson, scalesJson, alertsJson, ovJson, hpText, magJson, windJson] = await Promise.all(["kp", "scales", "alerts", "ovation", "hp", "mag", "wind"].map((n) => noaa(n, n === "hp")));

// Kp: this run's forecast, or (when NOAA does not answer) the series of the last state
let kp = kpJson ? parseKp(kpJson) : [];
if (!kp.length && prevState) { kp = AuroraCalc.kpRows(prevState).map((r) => ({ t: r.t, kp: r.kp, src: r.src })); warn("Kp forecast unavailable: using the previous series"); }
if (!kp.length) { warn("no Kp series at all: nothing written"); process.exit(0); }

const power = hpText ? parseHemiPower(hpText) : [];
const newest = (rows, key) => { let best = null; for (const r of rows || []) if (r.active && r[key] != null && (!best || r.time_tag > best.time_tag)) best = r; return best; };
const bz = newest(magJson, "bz_gsm"), sw = newest(windJson, "proton_speed");
const wind = bz || sw ? { bz: bz ? Math.round(bz.bz_gsm * 10) / 10 : null, speed: sw ? Math.round(sw.proton_speed) : null } : null;

const alert = evaluate({ now: NOW, kp, msgs: parseMessages(alertsJson, NOW), power, hist: (prevAlert && prevAlert.hist) || [], scales: parseScales(scalesJson), wind, prev: prevAlert });

// OVATION at every place
const ov = ovJson ? ovationGrid(ovJson) : null;
let cloud = null, cloudFresh = false;
try { const c = await cloudSamples(read, prevCloud); cloud = c.cache; cloudFresh = c.fresh; } catch (e) { warn("cloud cover: " + e.message); cloud = prevCloud; }

const places = {};
for (const p of PLACES) {
  const was = prevState && prevState.places && prevState.places[p.slug];
  places[p.slug] = { o: ov ? Math.round(sampleOv(ov, p.lat, p.lon)) : was ? was.o : null, c: cloud ? cloud.places[p.slug] : was ? was.c : [] };
}
/** the OVATION grid runs from latitude -90 (row 0) up to 90: its own bilinear sampler */
function sampleOv(g, lat, lon) {
  const x = ((lon % 360) + 360) % 360, y = Math.min(179.9999, Math.max(0, lat + 90));
  const x0 = Math.floor(x) % 360, x1 = (x0 + 1) % 360, y0 = Math.floor(y), fx = x - Math.floor(x), fy = y - y0;
  return (g[y0 * 360 + x0] * (1 - fx) + g[y0 * 360 + x1] * fx) * (1 - fy) + (g[(y0 + 1) * 360 + x0] * (1 - fx) + g[(y0 + 1) * 360 + x1] * fx) * fy;
}

// the Kp series of the state: from 24 hours ago to the end of the forecast, in 3-hour blocks (the file's own blocks are 3-hourly and unbroken)
const rows = kp.filter((r) => r.t + 3 * 36e5 > NOW - 24 * 36e5);
const state = {
  v: 1, updated: new Date(NOW).toISOString().replace(/\.\d+Z$/, "Z"),
  kp: { t0: new Date(rows[0].t).toISOString().replace(/\.\d+Z$/, "Z"), step: 3, v: rows.map((r) => Math.round(r.kp * 100) / 100), s: rows.map((r) => r.src).join("") },
  cloud: cloud ? { run: cloud.runId, t0: cloud.t0, step: cloud.step, n: cloud.n } : null,
  ovation: ovJson ? { obs: ovJson["Observation Time"], fc: ovJson["Forecast Time"], north: power.length ? power[power.length - 1].north : null, south: power.length ? power[power.length - 1].south : null } : (prevState && prevState.ovation) || null,
  alert: { active: alert.active, status: alert.status, headline: alert.headline, storm: alert.active && alert.storm ? { id: alert.storm.id, peakKp: alert.storm.peakKp, peakG: alert.storm.peakG } : null },
  places,
};
// consecutive blocks only: a gap in the file would shift every later value
for (let i = 1; i < rows.length; i++) if (rows[i].t - rows[i - 1].t !== 3 * 36e5) { warn("Kp blocks are not consecutive at " + new Date(rows[i].t).toISOString()); process.exit(0); }

// the best places tonight, for the alert file (bots and daily pages read it)
alert.best = PLACES.map((p) => [p, AuroraCalc.outlook(p, state, NOW)]).filter(([, o]) => o.mode !== "none" && o.kpPeak != null && o.idx >= 2).sort((a, b) => b[1].idx - a[1].idx || (b[1].kpPeak - b[1].need) - (a[1].kpPeak - a[1].need) || (a[1].cloud || 0) - (b[1].cloud || 0)).slice(0, 8)
  .map(([p, o]) => ({ slug: p.slug, name: p.name, country: p.country, path: placePath(p), chance: o.label, kpNeeded: o.need, kpTonight: Math.round(o.kpPeak * 100) / 100, cloud: o.cloud }));
alert.source = "NOAA SWPC (public domain); cloud cover NOAA GFS";

log("Kp now", alert.now.kp, "| next 24 h max", alert.next24 && alert.next24.kpMax, "| power N/S", alert.now.power && alert.now.power.north + "/" + alert.now.power.south, "| bz", wind && wind.bz, "speed", wind && wind.speed);
log("status", alert.status + (alert.storm ? " storm " + alert.storm.id + " peak Kp " + alert.storm.peakKp + " G" + alert.storm.peakG + " triggers " + alert.storm.triggers.join(",") : ""), "|", alert.headline);
log("cloud", cloud ? cloud.runId + (cloudFresh ? " (sampled now)" : " (cached)") : "none", "| places", PLACES.length, "| best tonight", alert.best.map((b) => b.slug + ":" + b.chance).join(" ") || "-");

if (OUT) { mkdirSync(join(OUT, "aurora"), { recursive: true }); writeFileSync(join(OUT, "aurora/state.json"), JSON.stringify(state)); writeFileSync(join(OUT, "aurora/alert.json"), JSON.stringify(alert, null, 1)); }
if (!DRY) {
  await store.put("aurora/state.json", state);
  await store.put("aurora/alert.json", alert);
  if (cloudFresh) await store.put("aurora/cloud.json", cloud);
  log("written: state " + JSON.stringify(state).length + " bytes, alert " + JSON.stringify(alert).length + " bytes");
}
log("done");
