/* Air-quality and pollen forecasts from Copernicus CAMS (CC BY 4.0): frames built daily by pipeline/airfc/build_airfc.py, read with the GFS field code
   (window.EarthdarGfs from wind.js) from their own manifests. They follow the same forecast clock as the weather layers, by time.
   Registers: aq-forecast (AQI, PM2.5, PM10, ozone, NO2, dust; worldwide) and pollen (overall level and six kinds; Europe). */
(function () {
  "use strict";
  const G = window.EarthdarGfs;
  if (!G) return;
  const ATTR = 'Generated using <a href="https://atmosphere.copernicus.eu/" target="_blank" rel="noopener">Copernicus Atmosphere Monitoring Service</a> information ' + new Date().getUTCFullYear();
  const nf = G.fmt.nf, sig = G.fmt.sig;

  /** paint component k of a multi-value frame through a color ramp (pow as in lutFrom: finer steps near the low end) */
  function compPaint(k, stops, pow, conv) {
    const lut = G.lutFrom(stops, 512, pow), lo = stops[0][0], hi = stops[stops.length - 1][0], nl = 511, ip = pow ? 1 / pow : 1;
    return (cv, g) => G.paintMulti(cv, g, () => (v) => {
      const x = conv ? conv(v) : v[k], u = (x - lo) / (hi - lo);
      let t = u <= 0 ? 0 : Math.round(Math.pow(u, ip) * nl);
      if (t > nl) t = nl;
      return lut[t];
    });
  }

  /* ---------- air quality ---------- */
  // US EPA AQI (PM2.5 breakpoints of the 2024 revision); ozone uses the 8-hour table on the forecast value of the hour, so it is an estimate
  const AQI_AT = [0, 50, 100, 150, 200, 300, 500];
  const BP = { pm25: [0, 9, 35.4, 55.4, 125.4, 225.4, 325.4], pm10: [0, 54, 154, 254, 354, 424, 604], o3: [0, 54, 70, 85, 105, 200, 300] };
  function sub(c, bp) {
    if (!(c > 0)) return 0;
    for (let i = 1; i < bp.length; i++) if (c <= bp[i]) return AQI_AT[i - 1] + (AQI_AT[i] - AQI_AT[i - 1]) * (c - bp[i - 1]) / (bp[i] - bp[i - 1]);
    return 500;
  }
  const aqiOf = (v) => Math.max(sub(v[0], BP.pm25), sub(v[1], BP.pm10), sub(v[2], BP.o3));
  const AQI_CAT = [[50, "Good"], [100, "Moderate"], [150, "Unhealthy for sensitive groups"], [200, "Unhealthy"], [300, "Very unhealthy"], [1e9, "Hazardous"]];
  const catOf = (a) => AQI_CAT.find((c) => a <= c[0])[1];
  // EPA colors, softened at the clean end so the map stays readable
  const AQI_STOPS = [[0, 0, 200, 70, 120], [50, 0, 210, 60, 150], [51, 245, 220, 0, 175], [100, 245, 210, 0, 185], [101, 255, 126, 0, 200], [150, 255, 126, 0, 205],
    [151, 235, 20, 20, 210], [200, 235, 20, 20, 215], [201, 143, 63, 151, 220], [300, 143, 63, 151, 225], [301, 126, 0, 35, 230], [500, 126, 0, 35, 235]];
  const PM_STOPS = [[0, 0, 200, 70, 0], [5, 0, 200, 70, 110], [12, 245, 220, 0, 170], [35, 255, 126, 0, 200], [55, 235, 20, 20, 210], [125, 143, 63, 151, 225], [250, 126, 0, 35, 235]];
  const PM10_STOPS = [[0, 0, 200, 70, 0], [10, 0, 200, 70, 110], [54, 245, 220, 0, 170], [154, 255, 126, 0, 200], [254, 235, 20, 20, 210], [354, 143, 63, 151, 225], [600, 126, 0, 35, 235]];
  const O3_STOPS = [[0, 60, 120, 220, 0], [20, 60, 160, 220, 110], [40, 0, 200, 120, 150], [54, 245, 220, 0, 175], [70, 255, 126, 0, 200], [85, 235, 20, 20, 215], [120, 143, 63, 151, 230]];
  const NO2_STOPS = [[0, 255, 240, 200, 0], [2, 255, 230, 160, 90], [8, 255, 190, 80, 150], [20, 240, 110, 40, 190], [53, 200, 30, 40, 215], [100, 120, 0, 60, 235]];
  const DUST_STOPS = [[0, 230, 200, 140, 0], [0.05, 230, 200, 140, 60], [0.2, 220, 170, 90, 140], [0.5, 200, 120, 40, 190], [1, 160, 70, 20, 220], [2.5, 100, 30, 10, 240]];
  const ug = (v) => sig(v) + " µg/m³";
  G.field({
    id: "aq-forecast", cat: "air", label: "AQI Forecast", modeLabel: "Pollutant", help: "Air quality forecast for the whole world, every 3 hours for 4 days (Copernicus CAMS)", opacity: 0.8,
    manifest: "/data/airfc/aq/latest.json", attr: ATTR,
    modes: [
      { key: "aqi", label: "AQI", prod: "aq", title: "Air Quality Index (US)", ramp: AQI_STOPS,
        paint: compPaint(0, AQI_STOPS, 0, aqiOf),
        popup: (x, ex, v) => { const a = Math.round(aqiOf(v)); return "AQI " + a + " · " + catOf(a) + "<br>PM2.5 " + ug(v[0]) + " · PM10 " + ug(v[1]) + " · Ozone " + nf(v[2]) + " ppb"; },
        legend: () => ({ stops: AQI_STOPS, text: (v) => String(v), unit: "US AQI" }) },
      { key: "pm25", label: "PM2.5", prod: "aq", title: "PM2.5", ramp: PM_STOPS, paint: compPaint(0, PM_STOPS, 2),
        popup: (x, ex, v) => ug(v[0]) + " · AQI " + Math.round(sub(v[0], BP.pm25)), legend: () => ({ stops: PM_STOPS, pow: 2, text: (v) => String(v), unit: "µg/m³" }) },
      { key: "pm10", label: "PM10", prod: "aq", title: "PM10", ramp: PM10_STOPS, paint: compPaint(1, PM10_STOPS, 2),
        popup: (x, ex, v) => ug(v[1]) + " · AQI " + Math.round(sub(v[1], BP.pm10)), legend: () => ({ stops: PM10_STOPS, pow: 2, text: (v) => String(v), unit: "µg/m³" }) },
      { key: "o3", label: "Ozone", prod: "aq", title: "Ozone near the ground", ramp: O3_STOPS, paint: compPaint(2, O3_STOPS),
        popup: (x, ex, v) => nf(v[2]) + " ppb", legend: () => ({ stops: O3_STOPS, text: (v) => String(v), unit: "ppb" }) },
      { key: "no2", label: "NO2", prod: "aq2", title: "Nitrogen dioxide near the ground", ramp: NO2_STOPS, paint: compPaint(0, NO2_STOPS, 2),
        popup: (x, ex, v) => sig(v[0]) + " ppb", legend: () => ({ stops: NO2_STOPS, pow: 2, text: (v) => String(v), unit: "ppb" }) },
      { key: "dust", label: "Dust", prod: "aq2", title: "Desert dust (optical depth)", ramp: DUST_STOPS, paint: compPaint(1, DUST_STOPS, 2),
        popup: (x, ex, v) => "Dust optical depth " + sig(v[1]), legend: () => ({ stops: DUST_STOPS, pow: 2, text: (v) => String(v), unit: "AOD" }) },
    ],
  });

  /* ---------- pollen (Europe) ---------- */
  // grains per m3 where low, moderate, high and very high begin (the same numbers as pipeline/airfc/build_airfc.py)
  const LEVELS = { alder: [1, 10, 50, 200], birch: [1, 10, 50, 200], olive: [1, 10, 50, 200], grass: [1, 10, 30, 150], mugwort: [1, 5, 20, 50], ragweed: [1, 5, 20, 50] };
  const WORD = ["None", "Low", "Moderate", "High", "Very high"];
  const word = (kind, g) => { const t = LEVELS[kind]; let k = 0; t.forEach((x, i) => { if (g >= x) k = i + 1; }); return WORD[k]; };
  const LVL_STOPS = [[0, 120, 200, 90, 0], [0.9, 120, 200, 90, 0], [1, 120, 200, 90, 120], [2, 245, 215, 0, 175], [3, 255, 120, 0, 205], [4, 200, 20, 60, 230]];
  const grainStops = (t) => [[0, 120, 200, 90, 0], [t[0], 120, 200, 90, 110], [t[1], 245, 215, 0, 170], [t[2], 255, 120, 0, 205], [t[3], 200, 20, 60, 230], [t[3] * 5, 120, 0, 90, 240]];
  /** the highest value of component k of a frame ({ d, c }: c values per node), sampled every few nodes */
  function gridMax(g, k) {
    if (!g || !g.d || !g.c) return null;
    let m = -Infinity; const step = Math.max(1, Math.floor(g.d.length / g.c / 40000));
    for (let i = k; i < g.d.length; i += g.c * step) { const v = g.d[i]; if (v > m) m = v; }
    return m === -Infinity ? null : m;
  }
  const seen = { max: null, lim: 0, name: "" };   // the last frame painted: its highest value and where "low" begins (the notice below reads it after each frame)
  const watch = (paint, k, lim, name) => (cv, g) => { seen.max = gridMax(g, k); seen.lim = lim; seen.name = name; return paint(cv, g); };
  const kind = (key, label, prod, k) => {
    const stops = grainStops(LEVELS[key]);
    return { key, label, prod, title: label + " pollen", ramp: stops, paint: watch(compPaint(k, stops, 2), k, LEVELS[key][0], label.toLowerCase() + " "),
      popup: (x, ex, v) => word(key, v[k]) + " · " + nf(v[k]) + " grains/m³", legend: () => ({ stops, pow: 2, text: (v) => String(Math.round(v)), unit: "grains/m³" }) };
  };
  G.field({
    id: "pollen", cat: "air", label: "Pollen", modeLabel: "Pollen type",
    // a short notice when the whole forecast frame is below "low": out of season, not a failed map
    extra: (ctx) => ({ update: () => ctx.notice(seen.max !== null && seen.max < seen.lim ? "No " + seen.name + "pollen in the forecast right now" : ""), off: () => ctx.notice("") }),
    help: "Pollen forecast for Europe: birch, grass, ragweed, alder, olive and mugwort, every 3 hours for 4 days (Copernicus CAMS)", opacity: 0.82,
    manifest: "/data/airfc/pollen/latest.json", attr: ATTR,
    modes: [
      { key: "all", label: "All", prod: "pollenlvl", title: "Pollen level", ramp: LVL_STOPS, paint: watch(compPaint(0, LVL_STOPS), 0, 1, ""),
        popup: (x) => WORD[Math.max(0, Math.min(4, Math.floor(x + 1e-6)))] + " (the highest of the six kinds)",
        legend: () => ({ stops: LVL_STOPS, text: (v) => (v < 0.5 ? "None" : v > 3.5 ? "Very high" : String(v)), unit: "" }) },
      kind("birch", "Birch", "pollen1", 1), kind("grass", "Grass", "pollen1", 2), kind("ragweed", "Ragweed", "pollen2", 2),
      kind("alder", "Alder", "pollen1", 0), kind("olive", "Olive", "pollen2", 1), kind("mugwort", "Mugwort", "pollen2", 0),
    ],
  });
  // for tools/w3-ocean-air.test.mjs
  if (typeof module !== "undefined" && module.exports) module.exports = { gridMax };
})();
