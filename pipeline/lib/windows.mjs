/* Precipitation and snowfall in 6-hour windows from NOAA GFS 0.25 degree (public domain). Shared by pipeline/build-snowfall.mjs (the snowfall map) and
   pipeline/extremes/build-extremes.mjs (rainiest and snowiest place), so there is one definition of "snowfall".

   GFS writes an accumulation per 6-hour window: the field of forecast hour 6k (6, 12, 18 ...) covers the 6 hours before it (f006 = 0-6 h, f012 = 6-12 h; in the
   hours between, f009 = 6-9 h and so on, which this file does not use). Two messages per window, both with the window's own time range in the GRIB header:
     APCP:surface  "N-M hour acc fcst"   total precipitation in the window, kg m-2 = mm of water
     CSNOW:surface "N-M hour ave fcst"   the model's own categorical "snow is falling" flag, averaged over the window: the share of the window that the model calls snow
   Snowfall = precipitation x share of snow x 10 (10 mm of snow per mm of water, the same ratio the Rain & Snow popups use). The snow share is the model's own
   precipitation-type diagnosis, not the site's temperature guess in derive.mjs (which is a point-in-time rule); a 6-hour average is the better partner for a 6-hour total.
   A fixed 10:1 ratio is a simplification: dry powder in the cold is closer to 15:1 and wet snow near freezing to 7:1. */
import { fetchFields } from "./gfs-core.mjs";

const WANT = [[/:APCP:surface:\d+-\d+ hour acc fcst/, "apcp"], [/:CSNOW:surface:\d+-\d+ hour ave fcst/, "csnow"]];

/** The window ending at forecast hour fh (a multiple of 6) of run `id`. Returns { rain, snow, nx, ny } where rain = mm of water, snow = mm of water that fell as snow
    (multiply by 10 for mm of snow). opts.full keeps the 0.25 degree grid (1440 x 721); the default is the 0.5 degree working grid (720 x 361). */
export async function loadWindow(fetchFn, id, fh, opts = {}) {
  if (fh % 6 !== 0 || fh < 6) throw new Error("window ends must be multiples of 6 h, got f" + fh);
  const { values: v, meta: m } = await fetchFields(fetchFn, id, fh, WANT, opts);
  if (m.apcp.rangeLen !== 6) throw new Error("f" + fh + ": APCP covers " + m.apcp.rangeLen + " h, expected 6");
  const n = v.apcp.length, rain = new Float32Array(n), snow = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const p = v.apcp[i] > 0 ? v.apcp[i] : 0, s = v.csnow[i] > 0 ? (v.csnow[i] < 1 ? v.csnow[i] : 1) : 0;
    rain[i] = p; snow[i] = p * s;
  }
  return opts.full ? { rain, snow, nx: 1440, ny: 721 } : { rain, snow, nx: 720, ny: 361 };
}

/** Add the windows ending at hours `ends` (multiples of 6) and return the totals. Windows are fetched `parallel` at a time. */
export async function sumWindows(fetchFn, id, ends, opts = {}, parallel = 4, log = () => {}) {
  let acc = null;
  const q = ends.slice();
  async function worker() {
    while (q.length) {
      const fh = q.shift(), w = await loadWindow(fetchFn, id, fh, opts);
      if (!acc) acc = { rain: new Float32Array(w.rain.length), snow: new Float32Array(w.rain.length), nx: w.nx, ny: w.ny };
      for (let i = 0; i < w.rain.length; i++) { acc.rain[i] += w.rain[i]; acc.snow[i] += w.snow[i]; }
      log("window ending f" + String(fh).padStart(3, "0") + " done");
    }
  }
  await Promise.all(Array.from({ length: Math.min(parallel, ends.length) }, worker));
  return acc;
}
