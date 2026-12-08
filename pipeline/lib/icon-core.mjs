/* DWD ICON global (13 km, CC BY 4.0) -> the same browser-ready products as lib/gfs-core.mjs (same PRODUCTS, PNG encoding and manifest).
   Source: https://opendata.dwd.de/weather/nwp/v1/m/icon/p/<VAR>/r/<YYYY-MM-DDTHH:00>/s/PT<hhh>H00M.grib2, one file per variable and hour (about 3.3 MB each),
   CCSDS / AEC packed (lib/aec.mjs) on ICON's icosahedral grid (2,949,120 cells, GRIB2 grid template 3.101). The cell centres are in the files
   CLAT and CLON (r/<run>/s/PT000H00M.grib2, degrees). They are mapped once per process onto the 0.5 degree working grid of gfs-core (720 x 361,
   longitude 0..359.5, latitude 90..-90) by nearest cell, with a bin search; the working grid is the same point sampling GFS and ECMWF get from their 0.25 degree fields.
   Products ICON's open data cannot make without model-level or pressure-level fields are absent from the manifest: jet, z500, thick, thunder, snowlevel,
   stargaze, visibility, orog. */
import { readGrib2 } from "./grib2.mjs";
import { PRODUCTS, buildRun, runId, runDate } from "./gfs-core.mjs";
import { feelsC, wetbulbC, cloudBaseM, fogIndex, hdwIndex, wbgtC } from "./derive.mjs";

const ROOT = "https://opendata.dwd.de/weather/nwp/v1/m/icon/p";
const stamp = (id) => `${id.slice(0, 4)}-${id.slice(4, 6)}-${id.slice(6, 8)}T${id.slice(8, 10)}%3A00`;
const url = (v, id, step) => `${ROOT}/${v}/r/${stamp(id)}/s/PT${String(step).padStart(3, "0")}H00M.grib2`;
// the variables of every frame hour; TOT_PREC (precipitation since the start of the run, mm) is read at three hours for rate and 3 h total
const VARS = ["U_10M", "V_10M", "VMAX_10M", "T_2M", "TD_2M", "RELHUM_2M", "PMSL", "CLCT", "CAPE_ML"];

async function retry(fn, tries = 5) {
  let err;
  for (let i = 0; i < tries; i++) { try { return await fn(); } catch (e) { err = e; await new Promise((r) => setTimeout(r, 1000 * (i + 1))); } }
  throw err;
}

/** Newest run whose last needed forecast hour is already published (all the variables used). ICON runs at 00, 06, 12 and 18 UTC; its data is on the server 3 to 4 h later. */
export async function findRun(fetchFn, lastHour, now = new Date(), force = null, log = () => {}) {
  if (force) return force;
  const b = Math.floor(now.getTime() / 21600000) * 21600000;
  for (let i = 0; i < 5; i++) {
    const id = runId(new Date(b - i * 21600000));
    try {
      const rs = await Promise.all([...VARS, "TOT_PREC"].map((v) => retry(() => fetchFn(url(v, id, lastHour), { method: "HEAD" }), 2)));
      if (rs.every((r) => r.ok)) return id;
    } catch (e) { /* try the previous run */ }
    log(`run ${id}: f${lastHour} not published yet`);
  }
  throw new Error("no ICON run with all forecast hours found");
}

async function field(fetchFn, v, id, step) {
  const buf = new Uint8Array(await retry(async () => { const r = await fetchFn(url(v, id, step)); if (!r.ok) throw new Error(`${v} f${step}: ${r.status}`); return r.arrayBuffer(); }));
  const f = readGrib2(buf);
  if (f.length !== 1 || f[0].gridTemplate !== 101 || f[0].npts !== 2949120) throw new Error(`${v} f${step}: unexpected message (${f.length} messages, grid ${f[0] && f[0].gridTemplate})`);
  return f[0].decode();
}

// ---------- icosahedral cells -> 0.5 degree working grid ----------
let tablePromise = null;
/** Index of the nearest ICON cell for every node of the 720 x 361 grid (Int32Array). Built from CLAT / CLON of the run, once per process. */
export function nearestTable(fetchFn, id) {
  if (!tablePromise) tablePromise = (async () => {
    const [lat, lon] = await Promise.all([field(fetchFn, "CLAT", id, 0), field(fetchFn, "CLON", id, 0)]);
    return buildTable(lat, lon);
  })();
  tablePromise.catch(() => { tablePromise = null; });
  return tablePromise;
}
/** lat, lon: cell centres in degrees. Bins of 0.5 degree hold the cell numbers (counting sort); each node looks at the bins around it, wider in longitude near the poles. */
export function buildTable(lat, lon) {
  const n = lat.length, NB = 720 * 360, R = Math.PI / 180;
  const bin = new Int32Array(n), cnt = new Int32Array(NB + 1);
  const bj = (la) => Math.min(359, Math.max(0, Math.floor((90 - la) * 2)));
  const bi = (lo) => (((Math.floor(lo * 2) % 720) + 720) % 720);
  for (let c = 0; c < n; c++) { const b = bj(lat[c]) * 720 + bi(lon[c]); bin[c] = b; cnt[b + 1]++; }
  for (let b = 0; b < NB; b++) cnt[b + 1] += cnt[b];
  const fill = cnt.slice(0, NB), cells = new Int32Array(n);
  for (let c = 0; c < n; c++) cells[fill[bin[c]]++] = c;
  const x = new Float32Array(n), y = new Float32Array(n), z = new Float32Array(n);
  for (let c = 0; c < n; c++) { const la = lat[c] * R, lo = lon[c] * R, cl = Math.cos(la); x[c] = cl * Math.cos(lo); y[c] = cl * Math.sin(lo); z[c] = Math.sin(la); }
  const out = new Int32Array(720 * 361);
  for (let j = 0; j < 361; j++) {
    const la = 90 - j * 0.5, cl = Math.max(Math.cos(la * R), 0.001), win = Math.min(360, Math.ceil(1 / cl) + 1), jj = bj(la);
    for (let i = 0; i < 720; i++) {
      const lo = i * 0.5, px = cl * Math.cos(lo * R), py = cl * Math.sin(lo * R), pz = Math.sin(la * R), i0 = bi(lo);
      let best = -1, bd = -2;
      for (let dj = -1; dj <= 1; dj++) {
        const j2 = jj + dj; if (j2 < 0 || j2 > 359) continue;
        for (let di = -win; di <= win; di++) {
          const b = j2 * 720 + (((i0 + di) % 720) + 720) % 720;
          for (let k = cnt[b]; k < cnt[b + 1]; k++) { const c = cells[k], d = x[c] * px + y[c] * py + z[c] * pz; if (d > bd) { bd = d; best = c; } }
        }
      }
      if (best < 0) throw new Error("no ICON cell near " + la + ", " + lo);
      out[j * 720 + i] = best;
    }
  }
  return out;
}
const remap = (v, table) => { const o = new Float32Array(table.length); for (let i = 0; i < o.length; i++) { const x = v[table[i]]; o[i] = x !== x ? 0 : x; } return o; };

/** All fields of one forecast hour on the 720 x 361 grid in the units of lib/gfs-core.mjs, with the derived ones ICON's own fields allow. */
export async function loadHour(fetchFn, id, fh) {
  const table = await nearestTable(fetchFn, id);
  const need = [...VARS.filter((v) => v !== "VMAX_10M" || fh > 0).map((v) => [v, fh]), ["TOT_PREC", fh]];   // no gust file at hour 0
  if (fh >= 1) need.push(["TOT_PREC", fh - 1]);
  if (fh >= 3) need.push(["TOT_PREC", fh - 3]);
  if (fh % 12 === 0) need.push(["H_SNOW", fh]);
  const raw = {};
  for (let i = 0; i < need.length; i += 4) {   // four files at a time (about 13 MB)
    await Promise.all(need.slice(i, i + 4).map(async ([v, s]) => { raw[v + "@" + s] = remap(await field(fetchFn, v, id, s), table); }));
  }
  const g = (v, s = fh) => raw[v + "@" + s];
  const n = 720 * 361, f = { fh };
  f.u = g("U_10M"); f.v = g("V_10M"); f.gust = g("VMAX_10M") || new Float32Array(720 * 361); f.temp = g("T_2M"); f.humidity = g("RELHUM_2M"); f.cloud = g("CLCT"); f.cape = g("CAPE_ML");
  f.pressure = g("PMSL").map((x) => x / 100);
  f.ws = new Float32Array(n); f.snowfrac = new Float32Array(n);
  for (const k of ["feels", "dewpoint", "wetbulb", "cloudbase", "fog", "hdw", "wbgt"]) f[k] = new Float32Array(n);
  const td2 = g("TD_2M");
  for (let i = 0; i < n; i++) {
    const tc = f.temp[i] - 273.15, td = Math.min(tc, td2[i] - 273.15), rh = Math.min(100, Math.max(0, f.humidity[i])), ws = Math.hypot(f.u[i], f.v[i]);
    f.ws[i] = ws;
    f.feels[i] = feelsC(tc, rh, ws); f.dewpoint[i] = td; f.wetbulb[i] = wetbulbC(tc, rh); f.cloudbase[i] = cloudBaseM(tc, td);
    f.fog[i] = fogIndex(tc, td, rh, ws); f.hdw[i] = hdwIndex(tc, rh, ws); f.wbgt[i] = wbgtC(tc, rh);
    f.snowfrac[i] = Math.min(1, Math.max(0, (3 - tc) / 3));   // no freezing-level or 850 hPa field in the surface files: the 2 m part of the GFS rule (1 at 0 C and colder, 0 at 3 C and warmer)
  }
  // precipitation: TOT_PREC is the total since the start of the run (kg m-2 = mm). Rate = last hour, 3 h total = last three hours.
  f.rate = null; f.acc3 = null;
  const tp = g("TOT_PREC");
  if (fh >= 1) { const t1 = g("TOT_PREC", fh - 1); f.rate = new Float32Array(n); for (let i = 0; i < n; i++) f.rate[i] = Math.max(0, tp[i] - t1[i]); }
  if (fh >= 3) { const t3 = g("TOT_PREC", fh - 3); f.acc3 = new Float32Array(n); for (let i = 0; i < n; i++) f.acc3[i] = Math.max(0, tp[i] - t3[i]); }
  if (fh % 12 === 0) f.snod = g("H_SNOW");
  return f;
}

const MAKES = ["wind", "temp", "pressure", "humidity", "cloud", "gust", "rain", "rain3", "snowdepth", "cape", "feels", "dewpoint", "wetbulb", "cloudbase", "fog", "hdw", "wbgt"];
const has = (name, fh) => (name === "gust" || name === "rain" ? fh > 0 : PRODUCTS[name].when ? PRODUCTS[name].when(fh) : true);

/** Same shape as gfs-core's buildRun, for ICON. */
export function build(opts) {
  return buildRun({ ...opts, source: {
    loadHour, loadOrog: null, has, products: MAKES,
    model: "DWD ICON global 13 km (0.5 degree working grid)", text: "Deutscher Wetterdienst (DWD) ICON open data (CC BY 4.0), remapped to a regular grid by nearest cell",
    base: "/data/icon/",
  } });
}
export { runId, runDate };
