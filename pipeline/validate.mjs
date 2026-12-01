#!/usr/bin/env node
/* Checks for the GFS products (nothing is uploaded or written):
   1. the formulas in lib/derive.mjs against published reference values,
   2. a round trip: the PNGs written by build-wind.mjs decoded here and compared with the values they were made from,
   3. spot checks of the model values at a few cities against independent services (MET Norway locationforecast, Open-Meteo GFS).
   Usage: node pipeline/validate.mjs [--out pipeline/out/gfs-next] [--hour 6] */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";
import { loadHour, loadOrog, fetchFields, PRODUCTS, thin } from "./lib/gfs-core.mjs";
import * as D from "./lib/derive.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1]] : null)).filter(Boolean));
const out = path.resolve(args.out || path.join(here, "out", "gfs-next"));
const fh = Number(args.hour || 6);
let bad = 0;
const near = (name, got, want, tol) => { const ok = Math.abs(got - want) <= tol; if (!ok) bad++; console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${got.toFixed(2)} (reference ${want}, tolerance ${tol})`); };

console.log("== 1. formulas against reference values");
near("heat index 95 F / 50 % (Rothfusz regression by hand: 105.2 F = 40.7 C)", D.heatIndexC(35, 50), 40.7, 0.3);
near("heat index 90 F / 60 % (NWS chart: 100 F = 37.8 C)", D.heatIndexC(32.2, 60), 37.8, 0.6);
near("heat index 100 F / 40 % (NWS chart: 109 F = 42.8 C)", D.heatIndexC(37.8, 40), 42.8, 0.8);
near("heat index 32.2 C (90 F) / 70 % (NWS table: 105 F = 40.6 C)", D.heatIndexC(32.2, 70), 40.6, 0.6);
near("heat index 80 F / 40 % (NWS chart: 80 F = 26.7 C)", D.heatIndexC(26.7, 40), 26.7, 0.6);
near("wind chill -10 C, 20 km/h (Environment Canada chart: -18)", D.windChillC(-10, 20), -18, 1);
near("wind chill -20 C, 30 km/h (EC chart: -33)", D.windChillC(-20, 30), -33, 1);
near("wind chill 0 C, 10 km/h (EC chart: -3)", D.windChillC(0, 10), -3, 1);
near("dew point 20 C / 50 % (known 9.3 C)", D.dewpointC(20, 50), 9.3, 0.1);
near("dew point 30 C / 70 % (known 23.9 C)", D.dewpointC(30, 70), 23.9, 0.2);
near("dew point 0 C / 100 % (= 0)", D.dewpointC(0, 100), 0, 0.01);
near("wet bulb 20 C / 50 % (Stull's own example: 13.7 C)", D.wetbulbC(20, 50), 13.7, 0.1);
near("wet bulb 35 C / 50 % (psychrometric tables: 26.2 C)", D.wetbulbC(35, 50), 26.2, 0.5);
near("wet bulb 0 C / 100 % ", D.wetbulbC(0, 100), 0, 0.5);
near("saturation vapour pressure 20 C (23.4 hPa)", D.satVapour(20), 23.4, 0.1);
near("cloud base T 20, Td 10 -> 1250 m", D.cloudBaseM(20, 10), 1250, 0.1);
near("HDW 35 C, 15 %, 8 m/s (VPD 47.8 hPa x 8)", D.hdwIndex(35, 15, 8), 382.4, 1);
near("WBGT 35 C / 50 % (BoM approximation, about 34.8)", D.wbgtC(35, 50), 34.8, 0.2);
near("feels-like at 20 C, 50 %, 2 m/s = Steadman apparent temperature (BoM formula by hand: 20 + 0.33*11.7 - 1.4 - 4 = 18.5)", D.feelsC(20, 50, 2), 18.5, 0.1);
near("feels-like at 35 C / 50 % in calm air is the heat index", D.feelsC(35, 50, 0), D.heatIndexC(35, 50), 0.01);
near("feels-like at 10 C is the wind chill", D.feelsC(10, 50, 5.56), D.windChillC(10, 20), 0.01);
near("snow level for a freezing level of 1500 m", D.snowLevelM(1500), 1200, 0);
near("snow level for a freezing level of 200 m (sea level)", D.snowLevelM(200), 0, 0);
near("thunder score CAPE 2500, CIN -10, PWAT 35", D.thunderScore(2500, -10, 35), 75.4, 0.5);
near("thunder score CAPE 2500, CIN -200 (capped)", D.thunderScore(2500, -200, 35), 15.1, 0.5);
near("snow fraction: -5 C at 2 m and 850, freezing level at terrain", D.snowFraction(-5, -8, 0, 0), 1, 0);
near("snow fraction: 8 C, freezing level 2500 m", D.snowFraction(8, 4, 2500, 100), 0, 0);
near("snow fraction: -2 C at 2 m, +3 C at 850 (freezing rain = 0.5)", D.snowFraction(-2, 3, 900, 0), 0.5, 0);
// continuity of the feels-like field across its blending bands
let jump = 0; for (let t = -30; t <= 33; t += 0.05) for (const w of [0, 1, 3, 8]) for (const r of [10, 50, 70]) jump = Math.max(jump, Math.abs(D.feelsC(t + 0.05, r, w) - D.feelsC(t, r, w)));
near("largest feels-like step per 0.05 C of air temperature (continuity)", jump, 0.05, 0.2);
let jumpR = 0; for (let r = 0; r < 90; r += 0.1) for (const t of [10, 20, 26, 27, 28, 32, 36]) jumpR = Math.max(jumpR, Math.abs(D.feelsC(t, r + 0.1, 3) - D.feelsC(t, r, 3)));
near("largest feels-like step per 0.1 % of relative humidity (continuity)", jumpR, 0.02, 0.1);

console.log("\n== 2. PNG round trip (decoded PNG vs the model values, quantisation error)");
function readPng(file) {
  const b = fs.readFileSync(file); let p = 8, w = 0, h = 0, ch = 1; const idat = [];
  while (p < b.length) { const len = b.readUInt32BE(p), type = b.toString("latin1", p + 4, p + 8); if (type === "IHDR") { w = b.readUInt32BE(p + 8); h = b.readUInt32BE(p + 12); ch = b[p + 17] === 0 ? 1 : 3; } if (type === "IDAT") idat.push(b.subarray(p + 8, p + 8 + len)); p += 12 + len; }
  const raw = zlib.inflateSync(Buffer.concat(idat)), stride = w * ch, px = new Uint8Array(w * h * ch);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const x = raw[y * (stride + 1) + 1 + i], a = i >= ch ? px[y * stride + i - ch] : 0, up = y ? px[(y - 1) * stride + i] : 0, c = y && i >= ch ? px[(y - 1) * stride + i - ch] : 0;
      let pred = 0; if (f === 1) pred = a; else if (f === 2) pred = up; else if (f === 3) pred = (a + up) >> 1; else if (f === 4) { const pp = a + up - c, pa = Math.abs(pp - a), pb = Math.abs(pp - up), pc = Math.abs(pp - c); pred = pa <= pb && pa <= pc ? a : pb <= pc ? up : c; }
      px[y * stride + i] = (x + pred) & 255;
    }
  }
  return { w, h, ch, px };
}
const man = JSON.parse(fs.readFileSync(path.join(out, "latest.json"), "utf8"));
const id = man.runId, fetchFn = (u, o) => fetch(u, o);
const orog = await loadOrog(fetchFn, id, 0);
const f = await loadHour(fetchFn, id, fh, orog);
const decode = (name, comp = 0) => {
  const P = PRODUCTS[name], MP = man.products[name], hi = (MP.hours || man.hours).indexOf(fh);
  const { w, h, ch, px } = readPng(path.join(out, id, MP.files[hi]));
  const o = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    if (P.enc === "ch8") { const c = P.comps[comp], q = px[i * ch + comp] / 255; o[i] = c.range[0] + (c.range[1] - c.range[0]) * Math.pow(q, c.pow || 1); }
    else if (P.enc === "rg16") o[i] = P.range[0] + (px[i * 3] * 256 + px[i * 3 + 1]) * P.quantum;
    else o[i] = P.range[0] + px[i] / 255 * (P.range[1] - P.range[0]);
  }
  return { o, w, h };
};
for (const [name, key, tol] of [["feels", "feels", 0.26], ["dewpoint", "dewpoint", 0.26], ["wetbulb", "wetbulb", 0.26], ["wbgt", "wbgt", 0.11], ["fog", "fog", 0.21], ["thunder", "thunder", 0.21], ["snowlevel", "snowlevel", 12.6], ["temp", "temp", 0.06], ["stargaze", "stargaze", 0.21], ["thick", "thick", 0.51], ["z500", "z500", 0.51]]) {
  const { o, w } = decode(name), step = PRODUCTS[name].step / 2, t = thin(f[key], step);
  const cp = PRODUCTS[name].comps ? PRODUCTS[name].comps[0].range : PRODUCTS[name].range; let mx = 0; for (let i = 0; i < o.length; i++) mx = Math.max(mx, Math.abs(o[i] - Math.min(cp[1], Math.max(cp[0], t.data[i]))));
  near(`${name} f${fh}: largest difference over ${w}x${t.ny} points`, mx, 0, tol);
}
// pow-2 encodings: the step grows with the value (v = max*(q/255)^2), so the allowed error is half the local step
const pow2 = (name, key, comp = 0, src = f[key], k = PRODUCTS[name].step / 2) => {
  const c = PRODUCTS[name].comps[comp], { o } = decode(name, comp), t = thin(src, k); let worst = 0;
  for (let i = 0; i < o.length; i++) { const x = Math.min(c.range[1], Math.max(c.range[0], t.data[i])), hi = c.range[1] - c.range[0], half = (Math.sqrt(hi * (x - c.range[0])) * 2 / 255 + hi / 65025) / 2; worst = Math.max(worst, Math.abs(o[i] - x) / (half * 1.001 + 1e-6)); }
  near(`${name} f${fh} comp ${comp}: error / half local step (must be <= 1)`, worst, 0, 1);
};
pow2("cape", "cape"); pow2("visibility", "visibility"); pow2("hdw", "hdw"); pow2("rain", "rate"); pow2("cloudbase", "cloudbase");
{ const { o } = decode("rain", 1), t = thin(f.snowfrac, 1); let mx = 0; for (let i = 0; i < o.length; i++) mx = Math.max(mx, Math.abs(o[i] - t.data[i])); near(`rain f${fh}: snow fraction channel`, mx, 0, 0.003); }
if (f.acc3) { const acc = decode("rain3", 0), t = thin(f.acc3, 1); let w = 0; for (let i = 0; i < acc.o.length; i++) { const x = Math.min(150, t.data[i]), half = (Math.sqrt(150 * x) * 2 / 255 + 150 / 65025) / 2; w = Math.max(w, Math.abs(acc.o[i] - x) / (half * 1.001 + 1e-6)); } near(`rain3 f${fh}: error / half local step`, w, 0, 1); }

console.log("\n== 3. cities at " + new Date(man.times[man.hours.indexOf(fh)]).toISOString() + " (GFS 0.5 degree grid node nearest to the place)");
const CITIES = [["London", 51.51, -0.13], ["Phoenix", 33.45, -112.07], ["Singapore", 1.35, 103.82], ["Oslo", 59.91, 10.75], ["Denver", 39.74, -104.99], ["Miami", 25.76, -80.19], ["Dubai", 25.2, 55.27], ["Reykjavik", 64.15, -21.94], ["Delhi", 28.61, 77.21], ["Sydney", -33.87, 151.21], ["Tromso", 69.65, 18.96]];
const node = (la, lo) => Math.round((90 - la) / 0.5) * 720 + Math.round((((lo % 360) + 360) % 360) / 0.5) % 720;
const when = man.times[man.hours.indexOf(fh)];
const rows = [];
for (const [name, la, lo] of CITIES) {
  const n = node(la, lo), tc = f.temp[n] - 273.15;
  const mine = { T: tc, RH: f.humidity[n], ws: Math.hypot(f.u[n], f.v[n]), feels: f.feels[n], Td: f.dewpoint[n], Tw: f.wetbulb[n], cape: f.cape[n], fz: f.fz[n], vis: f.vis[n], orog: f.orog[n], wbgt: f.wbgt[n], hdw: f.hdw[n], thunder: f.thunder[n], fog: f.fog[n], rate: f.rate[n] };
  let met = null, om = null;
  try {
    const r = await fetch(`https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=${la}&lon=${lo}`, { headers: { "User-Agent": "earthdar-pipeline-validation/1.0" } });
    const j = await r.json(), s = j.properties.timeseries.find((x) => x.time === when.slice(0, 19) + "Z");
    if (s) { const d = s.data.instant.details; met = { T: d.air_temperature, RH: d.relative_humidity, ws: d.wind_speed, Td: d.dew_point_temperature }; }
  } catch (e) { /* offline */ }
  try {
    const d0 = when.slice(0, 10);
    const r = await fetch(`https://api.open-meteo.com/v1/gfs?latitude=${la}&longitude=${lo}&hourly=temperature_2m,relative_humidity_2m,dew_point_2m,apparent_temperature,cape,freezing_level_height,visibility,wind_speed_10m&wind_speed_unit=ms&start_date=${d0}&end_date=${d0}&models=gfs_global`);
    const j = await r.json(), k = j.hourly.time.indexOf(when.slice(0, 13) + ":00");
    if (k >= 0) { const g = (v) => j.hourly[v][k]; om = { T: g("temperature_2m"), RH: g("relative_humidity_2m"), ws: g("wind_speed_10m"), Td: g("dew_point_2m"), feels: g("apparent_temperature"), cape: g("cape"), fz: g("freezing_level_height"), vis: g("visibility") }; }
  } catch (e) { /* offline */ }
  rows.push({ name, mine, met, om });
}
const fx = (v, d = 1) => (v == null || Number.isNaN(v) ? "   -  " : v.toFixed(d).padStart(6));
console.log("city        |  T mine  MET  OM |  Td mine  MET  OM | feels mine  OM | CAPE mine  OM | fz mine  OM | vis mine OM | wbgt hdw thunder fog");
for (const { name, mine: m, met, om } of rows) console.log(`${name.padEnd(11)} | ${fx(m.T)}${fx(met?.T)}${fx(om?.T)} | ${fx(m.Td)}${fx(met?.Td)}${fx(om?.Td)} | ${fx(m.feels)}${fx(om?.feels)} | ${fx(m.cape, 0)}${fx(om?.cape, 0)} | ${fx(m.fz, 0)}${fx(om?.fz, 0)} | ${fx(m.vis, 0)}${fx(om?.vis, 0)} | ${fx(m.wbgt)}${fx(m.hdw, 0)}${fx(m.thunder, 0)}${fx(m.fog, 0)}`);
const diffs = (a, b, key) => rows.filter((r) => r[a] && r[b] && r[a][key] != null && r[b][key] != null).map((r) => r[a][key] - r[b][key]);
const stat = (arr) => (arr.length ? `mean ${(arr.reduce((s, x) => s + x, 0) / arr.length).toFixed(2)}, max abs ${Math.max(...arr.map(Math.abs)).toFixed(2)} (n=${arr.length})` : "no data");
// formula check on the same inputs: my feels-like and dew point applied to Open-Meteo's own temperature, humidity and wind
const fd = [], dd = [];
for (const r of rows) if (r.om && r.om.feels != null) { fd.push(D.feelsC(r.om.T, r.om.RH, r.om.ws) - r.om.feels); dd.push(D.dewpointC(r.om.T, r.om.RH) - r.om.Td); }
console.log(`my feels-like on Open-Meteo inputs minus its apparent_temperature: ${stat(fd)}`);
console.log(`my Magnus dew point on Open-Meteo T, RH minus its dew_point_2m: ${stat(dd)}`);
for (const [b, k] of [["om", "T"], ["om", "Td"], ["om", "feels"], ["om", "cape"], ["om", "fz"], ["om", "vis"], ["met", "T"], ["met", "Td"], ["met", "RH"]]) console.log(`mine - ${b === "om" ? "Open-Meteo GFS" : "MET Norway"} ${k}: ${stat(diffs("mine", b, k))}`);
console.log("\n== 4. precipitation type guess against the model's own categorical fields (CRAIN / CSNOW / CFRZR / CICEP) where it rains or snows (> 0.2 mm/h)");
{
  const W = (k) => [new RegExp(":" + k + ":surface:(anl|[0-9]+ hour fcst):?$"), k.toLowerCase()];
  const { values: c } = await fetchFields(fetchFn, id, fh, [W("CRAIN"), W("CSNOW"), W("CFRZR"), W("CICEP")]);
  const conf = { rain: [0, 0, 0], snow: [0, 0, 0], mixed: [0, 0, 0] };   // rows = model category, columns = my class (rain, mixed, snow)
  for (let i = 0; i < f.rate.length; i++) {
    if (f.rate[i] < 0.2) continue;
    const model = c.csnow[i] > 0.5 ? "snow" : c.crain[i] > 0.5 ? "rain" : c.cfrzr[i] > 0.5 || c.cicep[i] > 0.5 ? "mixed" : null;
    if (!model) continue;
    const s = f.snowfrac[i], mine = s < 0.25 ? 0 : s > 0.75 ? 2 : 1;
    conf[model][mine]++;
  }
  for (const [k, v] of Object.entries(conf)) { const n = v[0] + v[1] + v[2]; console.log(`model says ${k.padEnd(5)} (${n} points): my guess rain ${(100 * v[0] / n).toFixed(0)} %, mixed ${(100 * v[1] / n).toFixed(0)} %, snow ${(100 * v[2] / n).toFixed(0)} %`); }
}

console.log(bad ? `\n${bad} check(s) FAILED` : "\nall formula and round-trip checks passed");
process.exit(bad ? 1 : 0);
