/* ECMWF IFS open data (0.25 degree, CC BY 4.0) -> the same browser-ready products as lib/gfs-core.mjs (same PRODUCTS, PNG encoding and manifest).
   Source: https://data.ecmwf.int/forecasts/{YYYYMMDD}/{HH}z/ifs/0p25/oper/{YYYYMMDDHH}0000-{step}h-oper-fc.grib2, mirrored (same paths, no connection limit) at
   https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com/. Every file has a sibling .index (JSON lines with param, levtype, levelist, _offset, _length), so single
   fields are fetched with an HTTP Range request (about 5 MB per forecast hour out of 96 MB). The messages use CCSDS / AEC packing (lib/aec.mjs).
   ECMWF grids run from 180 W to 179.75 E, north to south: the columns are rolled by 180 degrees to GFS's 0..360 layout before anything else happens.
   Products IFS open data cannot provide are absent from the manifest (thunder: no CIN; snowlevel: no freezing-level height; visibility; orog: no surface height). */
import { readGrib2 } from "./grib2.mjs";
import { PRODUCTS, buildRun, runId, runDate } from "./gfs-core.mjs";
import { dewpointC, feelsC, wetbulbC, cloudBaseM, fogIndex, hdwIndex, wbgtC, stargazeQuality, satVapour } from "./derive.mjs";

export const BUCKET = "https://ecmwf-forecasts.s3.eu-central-1.amazonaws.com";
export const ORIGIN = "https://data.ecmwf.int/forecasts";   // ECMWF's own server: the same files at the same paths, byte for byte
const HOSTS = [BUCKET, ORIGIN];
const base = (id, host = BUCKET) => `${host}/${id.slice(0, 8)}/${id.slice(8, 10)}z/ifs/0p25/oper/${id.slice(0, 8)}${id.slice(8, 10)}0000-`;
const fileUrl = (id, fh, host) => `${base(id, host)}${fh}h-oper-fc.grib2`;

/** fn(host) is tried on the mirror and ECMWF's own server in turn, waiting 2, 4, 8, 16, then 30 s between tries (about 2 minutes in all with 8 tries).
    The S3 mirror answers 503 "slow down" now and then, sometimes for a minute: two runs on 2026-12-17 failed after the old 21 s of retries on one host. */
async function retry(fn, tries = 8) {
  let err;
  for (let i = 0; i < tries; i++) {
    try { return await fn(HOSTS[i % HOSTS.length]); } catch (e) { err = e; if (i < tries - 1) await new Promise((r) => setTimeout(r, Math.min(30000, 2000 * 2 ** i))); }
  }
  throw err;
}

/** Newest run whose last needed forecast hour is already published. ECMWF runs at 00, 06, 12 and 18 UTC (the 06 and 18 runs only go to 90 h: fine for 72). */
export async function findRun(fetchFn, lastHour, now = new Date(), force = null, log = () => {}) {
  if (force) return force;
  const b = Math.floor(now.getTime() / 21600000) * 21600000;
  for (let i = 0; i < 6; i++) {
    const id = runId(new Date(b - i * 21600000));
    try {
      const r = await retry(async (host) => {
        const r = await fetchFn(fileUrl(id, lastHour, host).replace(/grib2$/, "index"), { method: "HEAD" });
        if (r.status >= 500) throw new Error("head " + r.status);   // a busy server is not "not published": ask the other host
        return r;
      }, 2);
      if (r.ok) return id;
    } catch (e) { /* try the previous run */ }
    log(`run ${id}: f${lastHour} not published yet`);
  }
  throw new Error("no ECMWF run with all forecast hours found");
}

// field key -> what to find in the .index
const SFC = { u: "10u", v: "10v", gust: "10fg", temp: "2t", dew: "2d", pressure: "msl", cloud: "tcc", lcdc: "lcc", mcdc: "mcc", hcdc: "hcc",
  prate: "tprate", tp: "tp", ptype: "ptype", sd: "sd", rsn: "rsn", cape: "mucape", pwat: "tcwv" };
const PL = { u250: ["u", 250], v250: ["v", 250], z500: ["gh", 500], z1000: ["gh", 1000] };
const WANT = [...Object.entries(SFC).map(([key, param]) => ({ key, param, levtype: "sfc" })), ...Object.entries(PL).map(([key, [param, levelist]]) => ({ key, param, levtype: "pl", levelist: String(levelist) }))];

/** Roll a 1440 x 721 field (lon -180..179.75) to lon 0..359.75, then keep every second node: the 720 x 361 working grid of gfs-core. */
function toWorking(v) {
  const o = new Float32Array(720 * 361);
  for (let j = 0; j < 361; j++) for (let i = 0; i < 720; i++) o[j * 720 + i] = v[j * 2 * 1440 + (i * 2 + 720) % 1440];
  return o;
}

/** Download and decode some fields of one forecast hour (want = entries of WANT). Returns { key: Float32Array 720 x 361 } in the units of the file. */
export async function fetchFields(fetchFn, id, fh, want = WANT) {
  const url = (host) => fileUrl(id, fh, host);
  const txt = await retry(async (host) => { const r = await fetchFn(url(host).replace(/grib2$/, "index")); if (!r.ok) throw new Error("index " + r.status); return r.text(); });
  const idx = txt.split("\n").filter(Boolean).map((l) => JSON.parse(l));
  const picks = [];
  for (const w of want) {
    const e = idx.find((x) => x.param === w.param && x.levtype === w.levtype && (w.levelist === undefined || x.levelist === w.levelist));
    if (!e) throw new Error(`f${fh}: ${w.param} ${w.levtype} ${w.levelist || ""} not in the index`);
    picks.push({ key: w.key, start: e._offset, end: e._offset + e._length - 1 });
  }
  picks.sort((a, b) => a.start - b.start);
  const groups = [];
  for (const p of picks) { const g = groups[groups.length - 1]; if (g && p.start === g.end + 1) { g.end = p.end; g.keys.push(p.key); } else groups.push({ start: p.start, end: p.end, keys: [p.key] }); }
  const values = {};
  for (const g of groups) {
    const buf = new Uint8Array(await retry(async (host) => {
      const r = await fetchFn(url(host), { headers: { Range: `bytes=${g.start}-${g.end}` } });
      if (r.status !== 206 && r.status !== 200) throw new Error("range " + r.status);
      return r.arrayBuffer();
    }));
    const fields = readGrib2(buf);
    if (fields.length !== g.keys.length) throw new Error("f" + fh + ": expected " + g.keys.length + " messages, got " + fields.length);
    fields.forEach((f, n) => {
      // regular lat/lon, 1440 x 721, first point 90 N, 180 W, west to east, north to south
      if (f.gridTemplate !== 0 || f.ni !== 1440 || f.nj !== 721 || f.scan !== 0 || Math.abs(f.lat1 - 90) > 1e-6 || Math.abs(f.lon1 - 180) > 1e-6) throw new Error("f" + fh + ": unexpected grid " + g.keys[n]);
      values[g.keys[n]] = toWorking(f.decode());
    });
  }
  return values;
}

// snow fraction from ECMWF's precipitation type code (table 4.201 as used by the IFS): 5 snow, 6 wet snow, 7 rain and snow mixed, 3 / 8 / 12 freezing rain, ice pellets, freezing drizzle
const SNOW_OF_PTYPE = { 5: 1, 6: 0.8, 7: 0.5, 3: 0.5, 8: 0.5, 12: 0.5 };

/** All fields of one forecast hour as 720 x 361 Float32Arrays in the units of lib/gfs-core.mjs (K, %, m/s, hPa, mm ...), plus every derived field IFS data allows. */
export async function loadHour(fetchFn, id, fh) {
  const raw = await fetchFields(fetchFn, id, fh);
  const n = raw.temp.length, f = { fh };
  for (const k of ["u", "v", "gust", "temp", "cloud", "cape", "u250", "v250", "z500"]) f[k] = raw[k];
  f.pressure = raw.pressure.map((x) => x / 100);                      // Pa -> hPa
  f.thick = new Float32Array(n); f.humidity = new Float32Array(n); f.rate = new Float32Array(n); f.snowfrac = new Float32Array(n);
  f.snod = new Float32Array(n); f.ws = new Float32Array(n);
  for (const k of ["feels", "dewpoint", "wetbulb", "cloudbase", "fog", "hdw", "wbgt", "stargaze"]) f[k] = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const tc = raw.temp[i] - 273.15, td = raw.dew[i] - 273.15, ws = Math.hypot(raw.u[i], raw.v[i]);
    const rh = Math.min(100, Math.max(0, 100 * satVapour(td) / satVapour(tc)));   // the exact inverse of the Magnus dew point of derive.mjs
    f.humidity[i] = rh; f.ws[i] = ws;
    f.cloud[i] *= 100;                                                // fraction -> %
    f.thick[i] = raw.z500[i] - raw.z1000[i];
    f.rate[i] = raw.prate[i] * 3600;                                  // kg m-2 s-1 -> mm per hour
    f.snowfrac[i] = SNOW_OF_PTYPE[Math.round(raw.ptype[i])] || 0;
    f.snod[i] = raw.rsn[i] > 0 ? Math.min(60, raw.sd[i] * 1000 / raw.rsn[i]) : 0;   // snow depth in m of water -> m of snow (rsn = snow density, kg m-3)
    f.feels[i] = feelsC(tc, rh, ws);
    f.dewpoint[i] = dewpointC(tc, rh);
    f.wetbulb[i] = wetbulbC(tc, rh);
    f.cloudbase[i] = cloudBaseM(tc, td);
    f.fog[i] = fogIndex(tc, td, rh, ws);
    f.hdw[i] = hdwIndex(tc, rh, ws);
    f.wbgt[i] = wbgtC(tc, rh);
    f.stargaze[i] = stargazeQuality(raw.lcdc[i] * 100, raw.mcdc[i] * 100, raw.hcdc[i] * 100, raw.pwat[i], Math.hypot(raw.u250[i], raw.v250[i]));
  }
  // precipitation: tp is the total since the start of the run (m): the 3 h total ending now = tp(fh) - tp(fh - 3). The snow share is the one of the type code at this hour.
  f.acc3 = null;
  if (fh >= 3) {
    let tp0 = new Float32Array(n);
    if (fh > 3) tp0 = (await fetchFields(fetchFn, id, fh - 3, WANT.filter((w) => w.key === "tp"))).tp;
    f.acc3 = new Float32Array(n);
    for (let i = 0; i < n; i++) f.acc3[i] = Math.max(0, raw.tp[i] - tp0[i]) * 1000;
  }
  return f;
}

// the products IFS open data can make, and the hours that have them
const MAKES = ["wind", "temp", "pressure", "humidity", "cloud", "gust", "rain", "rain3", "snowdepth", "cape", "jet", "z500", "thick", "feels", "dewpoint", "wetbulb", "cloudbase", "fog", "hdw", "wbgt", "stargaze"];
const has = (name, fh) => (name === "gust" ? fh > 0 : PRODUCTS[name].when ? PRODUCTS[name].when(fh) : true);   // f000 of the gust field is empty

/** Same shape as gfs-core's buildRun, for ECMWF. opts as there: { fetch, deflate, put, id, hours, parallel, log }. */
export function build(opts) {
  const source = {
    loadHour,
    loadOrog: null, has, products: MAKES,
    model: "ECMWF IFS 0.25 degree open data", text: "ECMWF Integrated Forecasting System open data (CC BY 4.0), (c) ECMWF, via the AWS open-data mirror",
    base: "/data/ecmwf/",
  };
  return buildRun({ ...opts, source });
}
export { runId, runDate };
