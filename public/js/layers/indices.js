/* More forecast layers from NOAA GFS (public domain), built on the helpers of wind.js (window.EarthdarGfs). Load this file after wind.js.
   Weather:  Rain & snow (rate, 3 h total), Feels like, Dew point (+ wet bulb), Snow level, Snow depth, Visibility (+ fog risk, cloud base),
             Storm energy (CAPE + thunderstorm risk), Jet stream (250 hPa particles), Thickness (+ 500 hPa height)
   Hazards:  Fire weather (Hot-Dry-Windy index), Heat stress (WBGT estimate)
   Space:    Stargazing (cloud, moisture and jet stream from the model, night and Moon computed here)
   The numbers are built by pipeline/build-wind.mjs (formulas: pipeline/lib/derive.mjs and pipeline/README.md). */
(function () {
  "use strict";
  const G = window.EarthdarGfs;
  if (!G || !window.Earthdar) return;
  const { field, windLayer, paintMulti, lutFrom, prefs, elevLines, RAMPS, RAD } = G;
  const { c: fmtC, alt: fmtAlt, vis: fmtVis, rain: fmtRain, depth: fmtDepth, nf, sig } = G.fmt;
  const { factor, label: unitLabel, tf } = G.unit;
  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
  const cat = (v, list) => { for (const [lim, name] of list) if (v < lim) return name; return list[list.length - 1][1]; };
  const dTdew = (ex) => -0.0018 * (ex.h - ex.hg);   // dew point lapse of about 1.8 K per km

  /* ---------- color ramps (display units; alpha 0 = see through) ---------- */
  const mk = (stops, k) => stops.map((s) => [s[0] * k].concat(s.slice(1)));
  const RAIN = [[0, 255, 255, 255, 0], [0.05, 170, 235, 170, 80], [0.3, 110, 210, 120, 150], [1, 50, 170, 80, 195], [2.5, 240, 230, 60, 215], [6, 245, 160, 40, 230], [12, 235, 70, 50, 240], [25, 190, 30, 120, 248], [50, 130, 10, 150, 252], [80, 80, 0, 90, 255]];
  const SNOW = [[0, 255, 255, 255, 0], [0.05, 235, 235, 255, 120], [0.3, 205, 215, 255, 170], [1, 160, 180, 255, 205], [2.5, 115, 135, 250, 225], [6, 80, 90, 235, 240], [12, 60, 55, 200, 248], [25, 45, 30, 150, 252], [50, 35, 20, 110, 254], [80, 25, 10, 80, 255]];
  const RAIN3 = mk(RAIN, 150 / 80), SNOW3 = mk(SNOW, 150 / 80);
  const DEW = [[-30, 190, 160, 110], [-10, 215, 190, 140], [0, 205, 225, 170], [8, 150, 210, 155], [13, 95, 192, 140], [18, 50, 170, 170], [22, 40, 130, 190], [26, 60, 90, 200], [30, 110, 50, 170]];
  const SNOWLEVEL = [[0, 120, 60, 170], [300, 95, 85, 205], [800, 65, 135, 220], [1500, 90, 200, 205], [2500, 150, 222, 135], [3500, 240, 222, 95], [4500, 240, 150, 60], [5500, 205, 70, 60], [6375, 150, 30, 60]];
  const SNOWDEPTH = [[0, 255, 255, 255, 0], [0.01, 225, 225, 250, 90], [0.05, 185, 190, 245, 150], [0.15, 140, 150, 235, 195], [0.4, 100, 100, 215, 220], [0.8, 85, 60, 185, 238], [1.5, 95, 35, 145, 246], [3, 70, 15, 95, 252], [5, 45, 5, 60, 255]];
  const VIS = [[0, 150, 30, 120, 235], [200, 190, 50, 90, 225], [1000, 230, 120, 60, 205], [4000, 240, 200, 80, 160], [10000, 170, 215, 130, 90], [24200, 200, 235, 200, 0]];
  const FOG = [[0, 255, 255, 255, 0], [20, 205, 215, 235, 70], [40, 175, 195, 225, 140], [60, 135, 160, 210, 190], [80, 95, 115, 190, 225], [100, 60, 70, 160, 245]];
  const CLOUDBASE = [[0, 70, 60, 170, 230], [300, 95, 115, 205, 215], [1000, 140, 185, 215, 170], [2500, 205, 230, 215, 110], [5000, 235, 240, 225, 50], [8000, 245, 245, 235, 0]];
  const CAPE = [[0, 255, 255, 255, 0], [100, 215, 232, 150, 110], [500, 250, 222, 90, 170], [1000, 250, 172, 60, 205], [2000, 240, 100, 50, 225], [3000, 208, 40, 60, 240], [4500, 140, 20, 110, 250], [6400, 90, 10, 90, 255]];
  const THUNDER = [[0, 255, 255, 255, 0], [10, 230, 232, 150, 100], [25, 250, 206, 80, 170], [50, 245, 140, 50, 215], [75, 215, 50, 60, 240], [100, 120, 15, 110, 250]];
  const THICK = [[4800, 70, 50, 150], [5100, 60, 105, 210], [5300, 110, 190, 235], [5400, 190, 232, 190], [5500, 240, 226, 120], [5700, 242, 152, 60], [5900, 205, 50, 50]];
  const Z500 = [[4900, 70, 50, 150], [5200, 60, 105, 210], [5400, 110, 190, 235], [5600, 190, 232, 190], [5750, 240, 226, 120], [5850, 242, 152, 60], [5950, 205, 50, 50]];
  const HDW = [[0, 255, 255, 255, 0], [25, 232, 226, 150, 110], [50, 250, 210, 90, 170], [100, 250, 150, 60, 210], [200, 235, 80, 50, 235], [350, 180, 30, 70, 245], [600, 100, 10, 100, 252]];
  const WBGT = [[18, 255, 255, 255, 0], [22, 240, 235, 150, 95], [26, 250, 215, 90, 165], [28, 250, 170, 60, 200], [30, 240, 110, 50, 225], [32, 210, 50, 50, 240], [35, 130, 15, 80, 250]];
  const STAR = [[0, 120, 110, 150, 150], [30, 100, 110, 190, 185], [55, 60, 150, 200, 210], [75, 40, 185, 170, 225], [100, 70, 225, 110, 240]];
  const JET = [[0, 52, 40, 110], [15, 80, 55, 155], [30, 120, 50, 170], [45, 165, 45, 160], [60, 200, 40, 130], [80, 225, 45, 90], [100, 170, 20, 40]];

  const plain = (v) => nf(Math.round(v));
  const altText = (v) => nf(Math.round(v * factor("alt") / 100) * 100);

  /* ---------- Rain & snow ---------- */
  // two values per point: the precipitation rate (mm/h, instantaneous) or the 3 h total (mm), and the snow fraction (0 rain .. 1 snow, guessed from 2 m T, 850 hPa T and the freezing level)
  function rainPaint(rain, snow, hi, min) {
    return (cv, g) => paintMulti(cv, g, () => {
      const R = new Uint8Array(lutFrom(rain, 256, 2).buffer), S = new Uint8Array(lutFrom(snow, 256, 2).buffer), px = new Uint32Array(1), o = new Uint8Array(px.buffer);
      return (v) => {
        const r = v[0]; if (r < min) return 0;
        const k = Math.min(255, Math.round(Math.sqrt(r / hi) * 255)) * 4, sf = clamp(v[1], 0, 1);
        for (let c = 0; c < 4; c++) o[c] = R[k + c] * (1 - sf) + S[k + c] * sf;
        return px[0];
      };
    });
  }
  const kindOf = (sf) => (sf < 0.25 ? "Rain" : sf > 0.75 ? "Snow" : sf > 0.4 && sf < 0.6 ? "Mixed or freezing rain" : "Mixed");
  field({
    id: "rain", label: "Rain & Snow", help: "Precipitation rate and 3 hour totals, as rain, snow or mixed (NOAA GFS forecast)", opacity: 0.9, unitKey: "rain",
    modes: [
      { key: "rate", label: "Rate", tip: "How hard it rains or snows at that hour", prod: "rain", ramp: RAIN, pow: 2, paint: rainPaint(RAIN, SNOW, 80, 0.08),
        popup: (r, ex, v) => (r < 0.05 ? "No precipitation" : kindOf(v[1]) + " " + fmtRain(r) + "/h" + (v[1] > 0.4 ? "<br>Snowfall ≈ " + fmtDepth(r * v[1] / 100) + "/h" : "")),
        legend: () => ({ stops: RAIN, pow: 2, text: (v) => sig(v * factor("rain")), unit: unitLabel("rain") + "/h", extra: { stops: SNOW, label: "snow" } }) },
      { key: "total", label: "3 h total", tip: "All the rain or snow in the 3 hours up to that time", prod: "rain3", ramp: RAIN3, pow: 2, paint: rainPaint(RAIN3, SNOW3, 150, 0.25),
        popup: (r, ex, v) => (r < 0.1 ? "No precipitation in the 3 h to +" + Math.max(3, G.clock.man.hours[G.clock.idx]) + " h" : kindOf(v[1]) + " " + fmtRain(r) + " in the 3 h to +" + Math.max(3, G.clock.man.hours[G.clock.idx]) + " h" + (v[1] > 0.4 ? "<br>Snowfall ≈ " + fmtDepth(r * v[1] / 100) : "")),
        legend: () => ({ stops: RAIN3, pow: 2, text: (v) => sig(v * factor("rain")), unit: unitLabel("rain"), extra: { stops: SNOW3, label: "snow" } }) },
    ],
  });

  /* ---------- Feels like ---------- */
  field({
    id: "feels", label: "Feels Like", help: "Wind chill when cold, heat index when hot (NOAA GFS forecast)", opacity: 0.78, unitKey: "temp", elev: true,
    prod: "feels", ramp: RAMPS.temp,
    popup: (v, ex) => fmtC(v) + (ex ? elevLines(ex) + "<br>Feels like there ≈ " + fmtC(v + ex.dT) : ""),
    legend: () => ({ stops: RAMPS.temp, text: (v) => String(tf(v)), unit: prefs.temp === "f" ? "°F" : "°C" }),
  });

  /* ---------- Dew point and wet bulb ---------- */
  field({
    id: "dewpoint", label: "Dew Point", help: "Dew point and wet-bulb temperature at 2 m (NOAA GFS forecast)", opacity: 0.78, unitKey: "temp", elev: true, ramp: DEW,
    legend: () => ({ stops: DEW, text: (v) => String(tf(v)), unit: prefs.temp === "f" ? "°F" : "°C" }),
    modes: [
      { key: "dew", label: "Dew point", prod: "dewpoint",
        popup: (v, ex) => fmtC(v) + " · " + cat(v, [[10, "dry"], [16, "comfortable"], [18, "a little humid"], [21, "humid"], [24, "oppressive"], [99, "miserable"]]) + (ex ? elevLines(ex) + "<br>Dew point there ≈ " + fmtC(v + dTdew(ex)) : "") },
      { key: "wet", label: "Wet bulb", prod: "wetbulb", title: "Wet bulb",
        popup: (v, ex) => fmtC(v) + " · " + cat(v, [[24, "no heat stress"], [28, "hot and humid"], [31, "severe heat stress"], [35, "extreme, hard to survive for long"], [99, "beyond what people can endure"]]) + (ex ? elevLines(ex) : "") },
    ],
  });

  /* ---------- Snow level ---------- */
  // the freezing level minus 300 m; 0 = snow all the way down ("sea level")
  const slStep = () => (prefs.alt === "ft" ? 609.6 : 500);
  field({
    id: "snowlevel", label: "Snow Level", help: "Height where falling snow turns to rain: freezing level minus 300 m (NOAA GFS forecast)", opacity: 0.8, unitKey: "alt", elev: true,
    prod: "snowlevel", ramp: SNOWLEVEL,
    contour: { step: slStep, bold: (k) => k % 2 === 0, labeled: () => true, toggle: "Contours", tip: "Lines of equal snow level height", label: (L) => nf(Math.round(L * factor("alt") / (prefs.alt === "ft" ? 100 : 10)) * (prefs.alt === "ft" ? 100 : 10)) + " " + unitLabel("alt") },
    popup: (v, ex) => {
      const lvl = v < 15 ? "Snow level: sea level" : "Snow level " + fmtAlt(v, prefs.alt === "ft" ? 100 : 10);
      if (!ex) return lvl;
      const side = v < 15 ? "Snow likely at any height" : ex.h >= v ? "Your point is above the snow level: snow likely" : "Your point is below the snow level: rain likely";
      return lvl + "<br>" + side + elevLines(ex);
    },
    legend: () => ({ stops: SNOWLEVEL, text: altText, unit: unitLabel("alt") }),
  });

  /* ---------- Snow depth ---------- */
  field({
    id: "snowdepth", label: "Snow Depth", help: "Snow depth on the ground, every 12 hours (NOAA GFS forecast)", opacity: 0.85, unitKey: "depth", prod: "snowdepth", ramp: SNOWDEPTH, pow: 2,
    popup: (v) => (v < 0.005 ? "No snow on the ground" : fmtDepth(v)),
    legend: () => ({ stops: SNOWDEPTH, pow: 2, text: (v) => sig(v * factor("depth")), unit: unitLabel("depth") }),
  });

  /* ---------- Visibility, fog risk, cloud base ---------- */
  field({
    id: "visibility", label: "Visibility", help: "Visibility, fog risk and cloud base (NOAA GFS forecast)", opacity: 0.85,
    modes: [
      { key: "vis", label: "Visibility", tip: "How far you can see", prod: "visibility", ramp: VIS, pow: 2, unitKey: "vis",
        popup: (v) => fmtVis(v) + " · " + cat(v, [[1000, "fog"], [4000, "mist"], [10000, "haze"], [999999, "clear"]]),
        legend: () => ({ stops: VIS, pow: 2, text: (v) => nf(v * factor("vis")), unit: unitLabel("vis") }) },
      { key: "fog", label: "Fog risk", tip: "Chance of fog, from low to high", prod: "fog", ramp: FOG, title: "Fog risk",
        popup: (v) => Math.round(v) + " of 100 · " + cat(v, [[15, "low"], [40, "moderate"], [70, "high"], [999, "very high"]]),
        legend: () => ({ stops: FOG, text: (v) => (v <= FOG[0][0] ? "Low" : "High"), unit: "" }) },
      { key: "base", label: "Cloud base", tip: "Height of the lowest cloud above the ground", prod: "cloudbase", ramp: CLOUDBASE, pow: 2, unitKey: "alt", title: "Cloud base",
        popup: (v) => (v > 7000 ? "No low cloud: dry air" : fmtAlt(v, prefs.alt === "ft" ? 100 : 10) + " above the ground"),
        legend: () => ({ stops: CLOUDBASE, pow: 2, text: altText, unit: unitLabel("alt") }) },
    ],
  });

  /* ---------- Storm energy ---------- */
  field({
    id: "cape", label: "Storm Energy", help: "CAPE and thunderstorm risk (NOAA GFS forecast)", opacity: 0.85,
    modes: [
      { key: "cape", label: "Storm energy (CAPE)", tip: "CAPE, the energy in rising air, in J/kg: higher means stronger storms", prod: "cape", ramp: CAPE, pow: 2, title: "Storm energy (CAPE)",
        popup: (v) => nf(Math.round(v)) + " J/kg · " + cat(v, [[100, "none"], [1000, "weak"], [2500, "moderate"], [4000, "strong"], [99999, "extreme"]]),
        legend: () => ({ stops: CAPE, pow: 2, text: plain, unit: "J/kg" }) },
      { key: "risk", label: "Thunder risk", tip: "Chance of thunderstorms, from low to extreme", prod: "thunder", ramp: THUNDER, title: "Thunder risk",
        popup: (v) => cat(v, [[10, "None"], [25, "Low"], [50, "Moderate"], [75, "High"], [999, "Extreme"]]) + " (" + Math.round(v) + " of 100)",
        legend: () => ({ stops: THUNDER, text: (v) => (v <= THUNDER[0][0] ? "Low" : "High"), unit: "" }) },
    ],
  });

  /* ---------- Jet stream ---------- */
  windLayer({ id: "jet", prod: "jet", label: "Jet Stream", title: "Jet stream 250 hPa", help: "Animated wind at 250 hPa, about 10 km up (NOAA GFS forecast)", stops: JET, vmax: 100, speedK: 0.06 });

  /* ---------- Thickness ---------- */
  const dam = (L) => String(Math.round(L / 10));
  field({
    id: "thickness", label: "Thickness", help: "1000-500 hPa thickness (540 dam is the rain-snow line) and 500 hPa height (NOAA GFS forecast)", opacity: 0.7,
    modes: [
      { key: "thick", label: "Thickness (rain or snow)", tip: "Thickness of the air layer between 1000 and 500 hPa: below 540 dam is cold enough for snow", prod: "thick", ramp: THICK, title: "Thickness",
        contour: { step: () => 60, bold: (k, L) => L === 5400, labeled: (k) => k % 2 === 0, toggle: "Contours", tip: "Lines of equal thickness, in dam (10 m); the bold line, 540 dam, is the usual rain and snow line", label: dam },
        popup: (v) => Math.round(v / 10) + " dam · " + (v < 5400 ? "cold air, snow-prone" : "mild air, rain-prone"),
        legend: () => ({ stops: THICK, text: (v) => dam(v), unit: "dam (10 m)" }) },
      { key: "z500", label: "500 hPa height", tip: "Height of the 500 hPa pressure level (about 5.5 km up): ridges are high, troughs are low", prod: "z500", ramp: Z500, title: "500 hPa height",
        contour: { step: () => 60, bold: (k) => k % 5 === 0, labeled: (k) => k % 5 === 0, toggle: "Contours", tip: "Lines of equal 500 hPa height, in dam (10 m)", label: dam },
        popup: (v) => Math.round(v / 10) + " dam (" + nf(Math.round(v)) + " m)",
        legend: () => ({ stops: Z500, text: (v) => dam(v), unit: "dam (10 m)" }) },
    ],
  });

  /* ---------- Fire weather ---------- */
  field({
    id: "firewx", cat: "hazards", label: "Fire Weather", help: "Hot-Dry-Windy index: vapor pressure deficit times wind speed, a surface estimate (NOAA GFS forecast)", opacity: 0.85,
    prod: "hdw", ramp: HDW, pow: 2,
    popup: (v) => nf(Math.round(v)) + " hPa·m/s · " + cat(v, [[25, "low"], [50, "moderate"], [100, "elevated"], [200, "high"], [350, "very high"], [99999, "extreme"]]),
    legend: () => ({ stops: HDW, pow: 2, text: plain, unit: "hPa·m/s" }),
  });

  /* ---------- Heat stress ---------- */
  field({
    id: "heat", cat: "hazards", label: "Heat Stress", help: "WBGT estimate in sun with light wind (NOAA GFS forecast); shade is cooler", opacity: 0.85, unitKey: "temp",
    prod: "wbgt", ramp: WBGT, title: "Heat stress",
    popup: (v) => (v < 18 ? "WBGT estimate " + fmtC(v) + " · low" : "WBGT estimate " + fmtC(v) + " · " + cat(v, [[25, "low"], [28, "moderate"], [31, "high"], [33, "very high"], [99, "extreme"]])),
    legend: () => ({ stops: WBGT, text: (v) => String(tf(v)), unit: prefs.temp === "f" ? "°F" : "°C" }),
  });

  /* ---------- Stargazing: sun and Moon (computed here, standard low-precision formulas) ---------- */
  const dayMs = 864e5;
  function sunPos(date) {   // the same math as js/layers/space.js (Astronomical Almanac low-precision Sun)
    const n = date.getTime() / dayMs - 10957.5;
    const L = (280.46 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * RAD;
    const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * RAD, eps = (23.439 - 4e-7 * n) * RAD;
    const dec = Math.asin(Math.sin(eps) * Math.sin(lam)), ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
    const gmst = ((280.46061837 + 360.98564736629 * n) % 360) * RAD;
    let lon = (ra - gmst) / RAD; lon = ((lon + 540) % 360) - 180;
    return { dec, lon, lam };
  }
  /** Moon: ecliptic longitude and latitude from the main terms of the lunar series (Meeus, "Astronomical Algorithms" ch. 47, truncated; about 0.3 degrees),
      turned into declination and the longitude where the Moon is overhead. Illuminated fraction k = (1 - cos(elongation)) / 2. */
  function moonPos(date) {
    const n = date.getTime() / dayMs - 10957.5, s = (deg) => Math.sin(deg * RAD);
    const Lm = 218.316 + 13.176396 * n, Mm = 134.963 + 13.064993 * n, F = 93.272 + 13.22935 * n, D = 297.85 + 12.190749 * n, Ms = 357.529 + 0.98560028 * n;
    const lam = (Lm + 6.289 * s(Mm) + 1.274 * s(2 * D - Mm) + 0.658 * s(2 * D) + 0.214 * s(2 * Mm) - 0.186 * s(Ms) - 0.114 * s(2 * F)) * RAD;
    const bet = (5.128 * s(F) + 0.281 * s(Mm + F) + 0.278 * s(Mm - F) + 0.173 * s(2 * D - F)) * RAD;
    const eps = (23.439 - 4e-7 * n) * RAD;
    const dec = Math.asin(Math.sin(bet) * Math.cos(eps) + Math.cos(bet) * Math.sin(eps) * Math.sin(lam));
    const ra = Math.atan2(Math.sin(lam) * Math.cos(eps) - Math.tan(bet) * Math.sin(eps), Math.cos(lam));
    const gmst = ((280.46061837 + 360.98564736629 * n) % 360) * RAD;
    let lon = (ra - gmst) / RAD; lon = ((lon + 540) % 360) - 180;
    const sun = sunPos(date), cosEl = Math.cos(bet) * Math.cos(lam - sun.lam);
    return { dec, lon, illum: clamp((1 - cosEl) / 2, 0, 1), waxing: Math.sin(lam - sun.lam) > 0 };
  }
  const sinAlt = (body, lat, lon) => Math.sin(lat * RAD) * Math.sin(body.dec) + Math.cos(lat * RAD) * Math.cos(body.dec) * Math.cos((lon - body.lon) * RAD);
  const altDeg = (body, lat, lon) => Math.asin(sinAlt(body, lat, lon)) / RAD;
  const SIN6 = Math.sin(6 * RAD), SIN18 = Math.sin(18 * RAD);
  const phaseName = (m) => (m.illum < 0.03 ? "new" : m.illum > 0.97 ? "full" : (m.waxing ? "waxing " : "waning ") + (m.illum < 0.45 ? "crescent" : m.illum > 0.55 ? "gibbous" : "half"));

  function starPaint(cv, g, date) {
    const t = date || new Date(), S = sunPos(t), M = moonPos(t);
    paintMulti(cv, g, (env) => {
      const n = env.SZ, cs = new Float32Array(n), cm = new Float32Array(n), sp = new Float32Array(n), cp = new Float32Array(n);
      for (let x = 0; x < n; x++) { cs[x] = Math.cos((env.lonX[x] - S.lon) * RAD); cm[x] = Math.cos((env.lonX[x] - M.lon) * RAD); }
      for (let y = 0; y < n; y++) { sp[y] = Math.sin(env.latY[y] * RAD); cp[y] = Math.cos(env.latY[y] * RAD); }
      const sS = Math.sin(S.dec), cS = Math.cos(S.dec), sM = Math.sin(M.dec), cM = Math.cos(M.dec), lut = lutFrom(STAR, 256), px = new Uint32Array(1), o = new Uint8Array(px.buffer);
      return (v, x, y) => {
        const sa = sp[y] * sS + cp[y] * cS * cs[x];                                   // sine of the Sun's height
        let dark = (-SIN6 - sa) / (SIN18 - SIN6); if (dark <= 0) return 0;              // 0 in daylight and civil twilight, 1 from 18 degrees below the horizon
        dark = Math.min(1, dark); dark = dark * dark * (3 - 2 * dark);
        const moon = M.illum * clamp((sp[y] * sM + cp[y] * cM * cm[x]) / 0.34, 0, 1);  // lit Moon above about 20 degrees counts fully
        const score = clamp(v[0] * (1 - 0.65 * moon), 0, 100);
        px[0] = lut[Math.round(score * 2.55)]; o[3] = Math.round(o[3] * dark);
        return px[0];
      };
    });
  }
  field({
    id: "stargaze", cat: "space", label: "Stargazing", help: "Where the night sky is clearest: cloud, moisture, jet stream and the Moon (NOAA GFS forecast); night side only", opacity: 0.85,
    prod: "stargaze", ramp: STAR, paint: starPaint, title: "Stargazing",
    // a page about one place opens on tonight: by day the map there is empty, so the clock starts at the first fully dark hour (the darkest one where the night stays bright)
    openAt(man, now) {
      const v = Earthdar.page.view; if (!v || !(v.zoom >= 4)) return null;
      const sun = (i) => altDeg(sunPos(new Date(man.times[i])), v.center[1], v.center[0]);
      if (sun(now) < -12) return null;
      const end = Date.parse(man.times[now]) + 24 * 3600000; let best = now;
      for (let i = now; i < man.times.length && Date.parse(man.times[i]) <= end; i++) { if (sun(i) < -18) return i; if (sun(i) < sun(best)) best = i; }
      return sun(best) < -6 ? best : null;
    },
    popup: (q, ex, vals, ll, date) => {
      const t = date || new Date(), S = sunPos(t), M = moonPos(t), sa = altDeg(S, ll.lat, ll.lng), ma = altDeg(M, ll.lat, ll.lng);
      if (sa > -6) return "Daytime here" + (sa < 0 ? " (twilight)" : "") + ": stargazing is shown on the night side";
      const moon = "Moon " + Math.round(M.illum * 100) + "% lit, " + (ma > 0 ? Math.round(ma) + "° up" : "below the horizon");
      const score = Math.round(clamp(q * (1 - 0.65 * M.illum * clamp(Math.sin(ma * RAD) / 0.34, 0, 1)), 0, 100));
      return score + " of 100 · " + cat(score, [[25, "poor"], [50, "fair"], [75, "good"], [999, "excellent"]]) + (sa > -18 ? "<br>Not fully dark yet" : "") + "<br>" + moon;
    },
    legend: () => ({ stops: STAR, text: (v) => (v <= STAR[0][0] ? "Poor" : "Excellent"), unit: "" }),   // the score of the popup: poor, fair, good, excellent
    extra(ctx, api) {
      const f = ctx.filters([], { readout: true });
      let date = null;
      const upd = (d) => {
        if (d) date = d; if (!date) return;
        const M = moonPos(date), S = sunPos(date), c = api.map.getCenter(), sa = altDeg(S, c.lat, c.lng);
        f.readout("Moon&nbsp;<b>" + Math.round(M.illum * 100) + "%</b>" + (sa > 0 ? "&nbsp;·&nbsp;<b>Day</b>" : sa > -6 ? "&nbsp;·&nbsp;<b>Twilight</b>" : ""), "Moon " + phaseName(M) + (sa > -6 ? ", daylight at the map center" : ""));
      };
      const onMove = () => upd();
      api.map.on("moveend", onMove);
      return { update: upd, off() { api.map.off("moveend", onMove); f.remove(); } };
    },
  });

  window.EarthdarGfs.astro = { sunPos, moonPos, altDeg, phaseName };
})();
