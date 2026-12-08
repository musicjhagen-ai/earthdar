/* GFS -> browser-ready products. Environment independent: the caller supplies fetch, a deflate function and a "put" function
   (Node: write a file; Worker: write to R2). Used by pipeline/build-wind.mjs (Node) and src/gfs.js (Cloudflare Worker).
   Source: NOAA GFS 0.25 degree (public domain) from the NOAA open-data bucket, using the .idx byte ranges so only the needed
   fields are downloaded (about 14 MB per forecast hour). All fields are thinned to a 0.5 degree working grid right after decoding
   (the formulas are pointwise, so computing on the thinned grid gives exactly the thinned result of computing on the full one). */
import { readGrib2 } from "./grib2.mjs";
import { encodePng } from "./png.mjs";
import { deriveAll } from "./derive.mjs";

export const BUCKET = "https://noaa-gfs-bdp-pds.s3.amazonaws.com";

/** What goes into the browser. enc: "uv8" = R u, G v (8 bit each, keys = the two fields); "u8" = one 8-bit value (gray PNG);
   "rg16" = 16 bit integer q, R high byte, G low byte, value = range[0] + q * quantum (coarse steps keep the low byte smooth, so it compresses);
   "ch8" = 1 to 3 values, one 8-bit channel each (gray when one, RGB when two or three, unused channels 0): value = lo + (hi - lo) * (q/255)^pow
   (pow 2 gives fine steps near zero, which is what rain, CAPE, visibility and snow depth need), comps = [{ key, range, pow }].
   Ranges are fixed on purpose: every run and every frame uses the same scale, and a Worker can encode one frame at a time.
   step: thinning from the 0.5 degree working grid (2 = 0.5 degree, 4 = 1 degree). when(h): which forecast hours are written (default all);
   the browser takes the newest frame at or before the time on its clock, so a product with fewer frames still follows the slider. */
const TR = [-70, 57.5];   // temperature-like fields in C: 0.5 C per 8-bit step
export const PRODUCTS = {
  // --- the first six (encodings unchanged) ---
  wind:     { enc: "uv8",  unit: "m/s", step: 4, range: [-50, 50],   keys: ["u", "v"], label: "10 m wind (u, v)" },
  temp:     { enc: "rg16", unit: "K",   step: 2, range: [200, 330],  quantum: 0.1, label: "2 m temperature" },
  pressure: { enc: "rg16", unit: "hPa", step: 4, range: [870, 1090], quantum: 0.1, label: "Mean sea level pressure" },
  humidity: { enc: "u8",   unit: "%",   step: 2, range: [0, 100],    label: "2 m relative humidity" },
  cloud:    { enc: "u8",   unit: "%",   step: 2, range: [0, 100],    label: "Total cloud cover" },
  gust:     { enc: "u8",   unit: "m/s", step: 2, range: [0, 63.75],  label: "Surface wind gust" },
  // --- direct GFS fields ---
  rain:      { enc: "ch8", unit: "mm/h", step: 2, comps: [{ key: "rate", range: [0, 80], pow: 2 }, { key: "snowfrac", range: [0, 1] }], label: "Precipitation rate (instant) + snow fraction" },
  rain3:     { enc: "ch8", unit: "mm",   step: 2, comps: [{ key: "acc3", range: [0, 150], pow: 2 }, { key: "snowfrac", range: [0, 1] }], when: (h) => h >= 3, label: "3 h precipitation total ending at the time + snow fraction" },
  snowdepth: { enc: "ch8", unit: "m",    step: 2, comps: [{ key: "snod", range: [0, 5], pow: 2 }], when: (h) => h % 12 === 0, label: "Snow depth" },
  visibility:{ enc: "ch8", unit: "m",    step: 2, comps: [{ key: "visibility", range: [0, 24200], pow: 2 }], label: "Visibility" },
  cape:      { enc: "ch8", unit: "J/kg", step: 2, comps: [{ key: "cape", range: [0, 6400], pow: 2 }], label: "CAPE (surface based)" },
  jet:       { enc: "uv8", unit: "m/s",  step: 4, range: [-100, 100], keys: ["u250", "v250"], label: "250 hPa wind (u, v)" },
  z500:      { enc: "rg16", unit: "m",   step: 4, range: [4000, 6200], quantum: 1, label: "500 hPa height" },
  thick:     { enc: "rg16", unit: "m",   step: 4, range: [4000, 6500], quantum: 1, label: "1000-500 hPa thickness" },
  // --- derived (lib/derive.mjs) ---
  feels:     { enc: "ch8", unit: "C", step: 2, comps: [{ key: "feels", range: TR }], label: "Feels-like temperature" },
  dewpoint:  { enc: "ch8", unit: "C", step: 2, comps: [{ key: "dewpoint", range: TR }], label: "Dew point (Magnus)" },
  wetbulb:   { enc: "ch8", unit: "C", step: 2, comps: [{ key: "wetbulb", range: TR }], label: "Wet-bulb temperature (Stull 2011)" },
  cloudbase: { enc: "ch8", unit: "m", step: 4, comps: [{ key: "cloudbase", range: [0, 8000], pow: 2 }], label: "Cloud base above ground" },
  fog:       { enc: "ch8", unit: "index", step: 2, comps: [{ key: "fog", range: [0, 100] }], label: "Fog risk index" },
  thunder:   { enc: "ch8", unit: "index", step: 2, comps: [{ key: "thunder", range: [0, 100] }], label: "Thunderstorm potential" },
  hdw:       { enc: "ch8", unit: "hPa m/s", step: 2, comps: [{ key: "hdw", range: [0, 1000], pow: 2 }], label: "Hot-Dry-Windy index" },
  wbgt:      { enc: "ch8", unit: "C", step: 2, comps: [{ key: "wbgt", range: [0, 51] }], label: "WBGT estimate" },
  snowlevel: { enc: "ch8", unit: "m", step: 2, comps: [{ key: "snowlevel", range: [0, 6375] }], label: "Snow level (0 = sea level)" },
  stargaze:  { enc: "ch8", unit: "index", step: 2, comps: [{ key: "stargaze", range: [0, 100] }], label: "Stargazing quality before night and Moon" },
  // --- static: model terrain height, written once per run ---
  orog:      { enc: "rg16", unit: "m", step: 2, range: [-500, 9500], quantum: 1, static: true, label: "GFS terrain height" },
};
// product name -> key of the field it reads, for the older single-field encodings (the name itself unless listed)
const FIELD_OF = { wind: null, jet: null, cloud: "cloud", gust: "gust", temp: "temp", pressure: "pressure", humidity: "humidity", z500: "z500", thick: "thick", orog: "orog" };

// the .idx lines we want -> [regex, field key, optional?]. Only the instantaneous version of a field is wanted, not the "0-6 hour ave" one.
const WANT = [
  [/:UGRD:10 m above ground:/, "u"], [/:VGRD:10 m above ground:/, "v"],
  [/:TMP:2 m above ground:/, "temp"], [/:PRMSL:mean sea level:/, "pressure"],
  [/:RH:2 m above ground:/, "humidity"], [/:GUST:surface:/, "gust"],
  [/:TCDC:entire atmosphere:(anl|\d+ hour fcst):?$/, "cloud"],
  [/:CAPE:surface:/, "cape"], [/:CIN:surface:/, "cin"], [/:VIS:surface:/, "vis"],
  [/:PRATE:surface:(anl|\d+ hour fcst):?$/, "prate"],               // instantaneous precipitation rate, kg m-2 s-1
  [/:APCP:surface:/, "apcp", true],                                  // accumulation since the last 0/6 h boundary; not in f000
  [/:SNOD:surface:/, "snod"], [/:HGT:0C isotherm:/, "fz"],
  [/:PWAT:entire atmosphere \(considered as a single layer\):/, "pwat"],
  [/:LCDC:low cloud layer:(anl|\d+ hour fcst):?$/, "lcdc"], [/:MCDC:middle cloud layer:(anl|\d+ hour fcst):?$/, "mcdc"], [/:HCDC:high cloud layer:(anl|\d+ hour fcst):?$/, "hcdc"],
  [/:UGRD:250 mb:/, "u250"], [/:VGRD:250 mb:/, "v250"],
  [/:HGT:500 mb:/, "z500"], [/:HGT:1000 mb:/, "z1000"], [/:TMP:850 mb:/, "t850"],
  [/:HGT:surface:/, "orog"],
];

export const runId = (d) => d.getUTCFullYear() + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0") + String(d.getUTCHours()).padStart(2, "0");
export const runDate = (id) => new Date(Date.UTC(+id.slice(0, 4), +id.slice(4, 6) - 1, +id.slice(6, 8), +id.slice(8, 10)));
const fileUrl = (id, fh) => `${BUCKET}/gfs.${id.slice(0, 8)}/${id.slice(8, 10)}/atmos/gfs.t${id.slice(8, 10)}z.pgrb2.0p25.f${String(fh).padStart(3, "0")}`;

async function retry(fn, tries = 4) {
  let err;
  for (let i = 0; i < tries; i++) { try { return await fn(); } catch (e) { err = e; await new Promise((r) => setTimeout(r, 800 * (i + 1))); } }
  throw err;
}

/** Newest run whose last needed forecast hour is already published (falls back to earlier runs). */
export async function findRun(fetchFn, lastHour, now = new Date(), force = null, log = () => {}) {
  if (force) return force;
  const base = Math.floor(now.getTime() / 21600000) * 21600000;
  for (let i = 0; i < 5; i++) {
    const id = runId(new Date(base - i * 21600000));
    try {
      const r = await fetchFn(fileUrl(id, lastHour) + ".idx", { method: "HEAD" });
      if (r.ok) return id;
    } catch (e) { /* try the previous run */ }
    log(`run ${id}: f${lastHour} not published yet`);
  }
  throw new Error("no GFS run with all forecast hours found");
}

/** Keep every k-th node of the 0.5 degree working grid (720 x 361): k 1 = 0.5 degree, 2 = 1 degree. Longitudes 0..360 west to east, latitudes 90..-90. */
export function thin(v, k) {
  if (k === 1) return { data: v, nx: 720, ny: 361 };
  const nx = 720 / k, ny = 360 / k + 1, o = new Float32Array(nx * ny);
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) o[j * nx + i] = v[j * k * 720 + i * k];
  return { data: o, nx, ny };
}
const thin05 = (v) => { const o = new Float32Array(720 * 361); for (let j = 0; j < 361; j++) for (let i = 0; i < 720; i++) o[j * 720 + i] = v[j * 2 * 1440 + i * 2]; return o; };   // 0.25 -> 0.5 degree

/** Download and decode some fields of one forecast hour. want = subset of WANT. Returns { values: {key: Float32Array 720x361}, meta: {key: grib field info} }.
    Neighbouring messages in the file are fetched with one range request.
    opts.full = true keeps the full 0.25 degree grid (1440 x 721, row 0 = 90 N, column 0 = 0 E) instead of thinning to the 0.5 degree working grid (the extremes build uses it). */
export async function fetchFields(fetchFn, id, fh, want, opts = {}) {
  const url = fileUrl(id, fh);
  const idx = await retry(async () => { const r = await fetchFn(url + ".idx"); if (!r.ok) throw new Error("idx " + r.status); return r.text(); });
  const lines = idx.split("\n").filter(Boolean).map((l) => ({ off: +l.split(":")[1], line: l }));
  const picks = [], seen = new Set();
  lines.forEach((l, i) => {
    for (const [re, key] of want) if (re.test(l.line) && !seen.has(key)) { seen.add(key); picks.push({ key, start: l.off, end: i + 1 < lines.length ? lines[i + 1].off - 1 : Infinity }); break; }
  });
  const missing = want.filter((w) => !seen.has(w[1]) && !w[2]).map((w) => w[1]);
  if (missing.length) throw new Error("f" + fh + ": missing " + missing.join(","));
  picks.sort((a, b) => a.start - b.start);
  const groups = [];
  for (const p of picks) { const g = groups[groups.length - 1]; if (g && p.start === g.end + 1) { g.end = p.end; g.keys.push(p.key); } else groups.push({ start: p.start, end: p.end, keys: [p.key] }); }
  const values = {}, meta = {};
  for (const g of groups) {
    const buf = new Uint8Array(await retry(async () => {
      const r = await fetchFn(url, { headers: { Range: `bytes=${g.start}-${g.end === Infinity ? "" : g.end}` } });
      if (r.status !== 206 && r.status !== 200) throw new Error("range " + r.status);
      return r.arrayBuffer();
    }));
    const fields = readGrib2(buf);
    if (fields.length !== g.keys.length) throw new Error("f" + fh + ": expected " + g.keys.length + " messages, got " + fields.length);
    fields.forEach((f, n) => {
      if (f.gridTemplate !== 0 || f.ni !== 1440 || f.nj !== 721 || f.scan !== 0) throw new Error("unexpected grid");
      const key = g.keys[n], v = f.decode();
      if (key === "pressure") for (let i = 0; i < v.length; i++) v[i] /= 100;      // Pa -> hPa
      if (key === "snod") for (let i = 0; i < v.length; i++) if (v[i] !== v[i]) v[i] = 0;   // snow depth has a bitmap (no value over open sea): no snow
      values[key] = opts.full ? v : thin05(v); meta[key] = f;
    });
  }
  return { values, meta };
}

/** All fields of one forecast hour as 720 x 361 Float32Arrays (base fields, then every derived one, see lib/derive.mjs; acc3 = precipitation of the 3 h ending now, mm, or null).
    orog = the model terrain height (static, from f000). */
export async function loadHour(fetchFn, id, fh, orog) {
  const want = WANT.filter((w) => w[1] !== "orog" || !orog);
  const { values: f, meta } = await fetchFields(fetchFn, id, fh, want);
  if (orog) f.orog = orog;
  // APCP restarts at every 6 h: f003 holds 0-3 h, f006 holds 0-6 h, f009 holds 6-9 h, f012 6-12 h, ... (the .idx labels are not reliable, the GRIB header gives the length of the interval).
  // The 3 h total ending at this hour is the interval itself when it is 3 h long, otherwise this accumulation minus the one 3 h earlier (which starts at the same time).
  let acc3 = null;
  if (f.apcp) {
    const L = meta.apcp.rangeLen;
    if (L === 3) acc3 = f.apcp;
    else if (L > 3 && fh >= 3) {
      const prev = await fetchFields(fetchFn, id, fh - 3, [[/:APCP:surface:/, "apcp"]]);
      if (prev.meta.apcp.rangeLen !== L - 3) throw new Error("f" + fh + ": APCP intervals do not line up (" + L + " and " + prev.meta.apcp.rangeLen + ")");
      acc3 = new Float32Array(f.apcp.length);
      for (let i = 0; i < acc3.length; i++) acc3[i] = Math.max(0, f.apcp[i] - prev.values.apcp[i]);
    }
  }
  const d = deriveAll(f);
  Object.assign(f, d, { fh, acc3 });
  return f;
}

/** The static terrain field (GFS orography, m) at the working grid. */
export async function loadOrog(fetchFn, id, hour = 0) {
  const { values } = await fetchFields(fetchFn, id, hour, [[/:HGT:surface:/, "orog"]]);
  return values.orog;
}

const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
const scale = (v, r, max) => Math.round(clamp((v - r[0]) / (r[1] - r[0]), 0, 1) * max);

/** Does product `name` get a frame for forecast hour fh? */
export const hasFrame = (name, fh) => !PRODUCTS[name].static && (PRODUCTS[name].when ? PRODUCTS[name].when(fh) : true);

/** Encode one product for one hour as a PNG. Returns { bytes, min, max (of the real values), nx, ny } or null when the field is not available for this hour. */
export async function encodeProduct(name, fields, deflate) {
  const P = PRODUCTS[name], k = P.step / 2;
  let mn = Infinity, mx = -Infinity, px;
  if (P.enc === "uv8") {
    const [ku, kv] = P.keys, u = thin(fields[ku], k), v = thin(fields[kv], k), nx = u.nx, ny = u.ny;
    px = new Uint8Array(nx * ny * 3);
    for (let i = 0; i < nx * ny; i++) {
      px[i * 3] = scale(u.data[i], P.range, 255); px[i * 3 + 1] = scale(v.data[i], P.range, 255);
      const s = Math.hypot(u.data[i], v.data[i]); if (s > mx) mx = s; if (s < mn) mn = s;
    }
    return { bytes: await encodePng(px, nx, ny, 3, deflate), min: mn, max: mx, nx, ny };
  }
  if (P.enc === "ch8") {
    const cs = P.comps.map((c) => fields[c.key]);
    if (cs.some((c) => !c)) return null;
    const ts = cs.map((c) => thin(c, k)), nx = ts[0].nx, ny = ts[0].ny, ch = ts.length === 1 ? 1 : 3;
    px = new Uint8Array(nx * ny * ch);
    P.comps.forEach((c, n) => {
      const inv = 1 / (c.pow || 1), d = ts[n].data, lo = c.range[0], span = c.range[1] - c.range[0];
      for (let i = 0; i < nx * ny; i++) {
        const x = d[i], t = clamp((x - lo) / span, 0, 1);
        px[i * ch + n] = Math.round((inv === 1 ? t : Math.pow(t, inv)) * 255);
        if (n === 0) { if (x > mx) mx = x; if (x < mn) mn = x; }
      }
    });
    return { bytes: await encodePng(px, nx, ny, ch, deflate), min: mn, max: mx, nx, ny };
  }
  const t = thin(fields[FIELD_OF[name] || name], k), nx = t.nx, ny = t.ny;
  if (P.enc === "u8") {
    px = new Uint8Array(nx * ny);
    for (let i = 0; i < nx * ny; i++) { const x = t.data[i]; px[i] = scale(x, P.range, 255); if (x > mx) mx = x; if (x < mn) mn = x; }
    return { bytes: await encodePng(px, nx, ny, 1, deflate), min: mn, max: mx, nx, ny };
  }
  px = new Uint8Array(nx * ny * 3);   // rg16
  for (let i = 0; i < nx * ny; i++) { const x = t.data[i], q = clamp(Math.round((x - P.range[0]) / P.quantum), 0, 65535); px[i * 3] = q >> 8; px[i * 3 + 1] = q & 255; if (x > mx) mx = x; if (x < mn) mn = x; }
  return { bytes: await encodePng(px, nx, ny, 3, deflate), min: mn, max: mx, nx, ny };
}

/** Build a whole run. put(path, Uint8Array|string, contentType) stores one file under the run's folder. Returns the manifest. */
export async function buildRun({ fetch: fetchFn, deflate, put, id, hours, products = Object.keys(PRODUCTS), parallel = 3, log = () => {}, source = null }) {
  // source: another forecast model with the same output (lib/ecmwf-core.mjs, lib/icon-core.mjs): { loadHour(fetch, id, fh, orog), loadOrog(fetch, id, hour) | null,
  //   has(name, fh), model, text, base, products? (the ones it can make) }. Without it this is the GFS build, unchanged.
  const has = source && source.has ? source.has : hasFrame;
  if (source && source.products) products = products.filter((p) => source.products.includes(p));
  const phours = Object.fromEntries(products.map((p) => [p, PRODUCTS[p].static ? [hours[0]] : hours.filter((h) => has(p, h))]));
  const files = Object.fromEntries(products.map((p) => [p, []]));
  const bytes = Object.fromEntries(products.map((p) => [p, 0]));
  const seen = Object.fromEntries(products.map((p) => [p, [Infinity, -Infinity]]));
  const grids = {};
  const store = async (name, fh, fields) => {
    const e = await encodeProduct(name, fields, deflate);
    if (!e) return;
    const path = PRODUCTS[name].static ? `${name}.png` : `${name}_f${String(fh).padStart(3, "0")}.png`;
    await put(path, e.bytes, "image/png");
    files[name][phours[name].indexOf(fh)] = path; bytes[name] += e.bytes.length;
    grids[name] = { nx: e.nx, ny: e.ny, lon0: 0, lat0: 90, dlon: 360 / e.nx, dlat: 180 / (e.ny - 1) };
    seen[name][0] = Math.min(seen[name][0], e.min); seen[name][1] = Math.max(seen[name][1], e.max);
  };
  const orog = source ? (source.loadOrog ? await source.loadOrog(fetchFn, id, hours[0]) : null) : await loadOrog(fetchFn, id, hours[0]);
  for (const name of products) if (PRODUCTS[name].static) await store(name, hours[0], { orog });
  let done = 0;
  const queue = hours.slice();
  async function worker() {
    while (queue.length) {
      const fh = queue.shift();
      const f = await (source ? source.loadHour : loadHour)(fetchFn, id, fh, orog);
      for (const name of products) if (has(name, fh)) await store(name, fh, f);
      log(`f${String(fh).padStart(3, "0")} done (${++done}/${hours.length})`);
    }
  }
  await Promise.all(Array.from({ length: Math.min(parallel, hours.length) }, worker));
  const t0 = runDate(id).getTime();
  const manifest = {
    model: source ? source.model : "NOAA GFS 0.25 degree", source: source ? source.text : "NOAA/NCEP Global Forecast System (public domain), via the NOAA Open Data Dissemination bucket",
    run: runDate(id).toISOString(), runId: id, generated: new Date().toISOString(),
    hours, times: hours.map((h) => new Date(t0 + h * 3600000).toISOString()),
    gridNote: "every product has its own grid: rows run north to south from lat0, columns west to east from lon0 (0..360, wrap around). A product with its own hours list has fewer frames: use the newest one at or before the clock time (the first one if none).",
    base: source ? source.base + id + "/" : `/data/gfs/${id}/`,
    products: Object.fromEntries(products.filter((p) => files[p].some(Boolean)).map((p) => [p, {
      enc: PRODUCTS[p].enc, unit: PRODUCTS[p].unit, grid: grids[p], range: PRODUCTS[p].range, quantum: PRODUCTS[p].quantum, comps: PRODUCTS[p].comps,
      hours: phours[p].length === hours.length ? undefined : phours[p], static: PRODUCTS[p].static || undefined,
      seen: seen[p].map((x) => +x.toFixed(2)), files: files[p], bytes: bytes[p], label: PRODUCTS[p].label,
    }])),
  };
  await put("meta.json", JSON.stringify(manifest), "application/json");
  return manifest;
}
