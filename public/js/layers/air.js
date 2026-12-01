/* Air layers (cat "air"):
   aq-stations  Official air quality stations: AirNow (US EPA and partner agencies: US, Canada, Mexico, US embassies) and UK-AIR (Defra, OGL v3), built hourly
                by pipeline/air/build-air.mjs into /data/air/aq.json (US AQI is computed there from the EPA breakpoints); plus Environment and Climate Change
                Canada AQHI, fetched straight from the browser (hourly, CORS open).
   aq-sensors   Citizen sensors (Sensor.Community, Database Contents License 1.0): /data/air/sensors.json, PM2.5 and PM10, unvalidated.
   smoke        NOAA HMS wildfire smoke polygons (public domain): /data/air/smoke.json, today and yesterday, light / medium / heavy.
   no2          NASA GIBS nitrogen dioxide: TROPOMI daily (global) and TEMPO hourly (North America), straight from GIBS.
   One AQI color scale everywhere (US EPA: green, yellow, orange, red, purple, maroon), with its legend in the dock and a unit tab (US AQI | µg/m³).
   For testing against another host set window.EARTHDAR_AIR_BASE = "http://host:port/data/air/". */
(function () {
  "use strict";
  const BASE = () => window.EARTHDAR_AIR_BASE || "/data/air/";
  if (!document.getElementById("air-css")) { const l = document.createElement("link"); l.id = "air-css"; l.rel = "stylesheet"; l.href = "/css/air.css"; document.head.appendChild(l); }

  /* ---------- the one color scale ---------- */
  const COL = ["#00e400", "#ffff00", "#ff7e00", "#ff0000", "#8f3f97", "#7e0023"];
  const NAME = ["Good", "Moderate", "Unhealthy for sensitive groups", "Unhealthy", "Very unhealthy", "Hazardous"];
  const TOPS = { aqi: [50, 100, 150, 200, 300], pm25: [9, 35.4, 55.4, 125.4, 225.4], pm10: [54, 154, 254, 354, 424], aqhi: [3, 6, 10, 10, 10] };
  const catOf = (v, tops) => { for (let i = 0; i < tops.length; i++) if (v <= tops[i]) return i; return 5; };
  const AQHI_CAT = (v) => (v <= 3 ? 0 : v <= 6 ? 1 : v <= 10 ? 3 : 5);   // low risk, moderate, high, very high on the common scale
  const AQHI_NAME = (v) => (v <= 3 ? "Low risk" : v <= 6 ? "Moderate risk" : v <= 10 ? "High risk" : "Very high risk");
  const BPS = {
    pm25: [[0, 9, 0, 50], [9.1, 35.4, 51, 100], [35.5, 55.4, 101, 150], [55.5, 125.4, 151, 200], [125.5, 225.4, 201, 300], [225.5, 325.4, 301, 500]],
    pm10: [[0, 54, 0, 50], [55, 154, 51, 100], [155, 254, 101, 150], [255, 354, 151, 200], [355, 424, 201, 300], [425, 604, 301, 500]],
  };
  function toAqi(kind, c) {
    c = kind === "pm25" ? Math.floor(c * 10) / 10 : Math.floor(c);
    for (const [lo, hi, a, b] of BPS[kind]) if (c <= hi) return Math.round(((b - a) / (hi - lo)) * (c - lo) + a);
    return 500;
  }
  const num = (n) => Number(n).toLocaleString();
  const when = (ms) => new Date(ms).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  function ago(ms) { const m = Math.round((Date.now() - ms) / 6e4); if (!isFinite(m) || m < 0) return ""; if (m < 90) return m + " min ago"; if (m < 2880) return Math.round(m / 60) + " h ago"; return Math.round(m / 1440) + " days ago"; }
  const empty = () => ({ type: "FeatureCollection", features: [] });
  function ensure(map, id, source, layers) {
    if (map.getSource(id)) return;
    map.addSource(id, Object.assign({ type: "geojson", data: empty() }, source));
    layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l)));
  }
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const setData = (map, id, features) => { const s = map.getSource(id); if (s) s.setData({ type: "FeatureCollection", features }); };
  const marks = (root, test) => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(test(b.dataset.v))));

  /** the legend strip for one unit: six connected cells, labeled with the upper bound of each class */
  function legendHtml(unit, kind) {
    const tops = unit === "ug" ? TOPS[kind] : TOPS.aqi;
    const lab = tops.map((t) => String(Math.round(t))).concat(String(Math.round(tops[4])) + "+");
    return '<div class="aq-legend">' +
      COL.map((c, i) => '<i style="background:' + c + (i > 3 ? ";color:#fff" : "") + '" title="' + NAME[i] + (i === 5 ? ", above " + lab[4].replace("+", "") : ", up to " + lab[i]) + '">' + lab[i] + "</i>").join("") + "</div>";
  }
  function unitTabs(root, s, ctx, onChange) {
    root.innerHTML = '<div class="tabs"><button data-v="aqi" title="US AQI">US AQI</button><button data-v="ug" title="Micrograms per cubic meter">µg/m³</button></div>';
    marks(root, (v) => v === s.unit);
    root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s.unit = v; ctx.store.set("air.unit", v); marks(root, (x) => x === v); onChange(); });
  }

  /* ================================================================ stations */
  const ST = "aq-stations", STL = [ST, ST + "-val"];
  const STATION_CREDIT = 'Air quality: <a href="https://www.airnow.gov" target="_blank" rel="noopener">AirNow</a> (US EPA and partner agencies), <a href="https://uk-air.defra.gov.uk" target="_blank" rel="noopener">UK-AIR</a> (Defra, Open Government Licence v3.0), <a href="https://weather.gc.ca/airquality" target="_blank" rel="noopener">Environment and Climate Change Canada</a>';
  Earthdar.register({
    id: "aq-stations", cat: "air", label: "Air Stations", title: "Air Quality Stations", kind: "points", help: "Air quality index and PM2.5 at official monitoring stations: US, Canada, UK and more (AirNow, UK-AIR, Environment Canada)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.unit = ctx.store.get("air.unit", "aqi") === "ug" ? "ug" : "aqi"; s.rows = []; s.built = 0;
      ensure(map, ST, { attribution: STATION_CREDIT }, [
        { id: ST, type: "circle", layout: { "circle-sort-key": ["get", "v"] }, paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 3, 4, 5.5, 8, 9, 12, 13], "circle-color": ["get", "color"], "circle-opacity": 0.92,
          "circle-stroke-color": "#000", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 6, 1.2] } },
        { id: ST + "-val", type: "symbol", minzoom: 5.5, layout: { "text-field": ["to-string", ["get", "label"]], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-allow-overlap": false }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1 } },
      ]);
      show(map, STL, true);
      const root = ctx.dock("unit"), leg = ctx.dock("legend"), out = ctx.dock("n");
      out.innerHTML = '<div class="readout">--</div>';
      const drawLegend = () => { leg.innerHTML = legendHtml(s.unit, "pm25"); };
      unitTabs(root, s, ctx, () => { drawLegend(); paint(); });
      drawLegend();

      function paint() {
        const feats = [];
        s.rows.forEach((r, i) => {
          let v, c, label;
          if (r[3] === 2) {   // Environment Canada AQHI: its own number, drawn on the common colors; not a concentration
            if (s.unit === "ug") return;
            v = r[13]; c = AQHI_CAT(v); label = Math.max(1, Math.round(v));
          } else if (s.unit === "ug") { if (r[6] == null) return; v = r[6]; c = catOf(v, TOPS.pm25); label = Math.round(v); }
          else { if (r[5] == null) return; v = r[5]; c = catOf(v, TOPS.aqi); label = Math.round(v); }
          feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [r[1], r[0]] }, properties: { i, v, label, color: COL[c] } });
        });
        setData(map, ST, feats);
        const n = feats.length, ts = s.built ? " · " + ago(s.built * 1000) : "";
        out.innerHTML = '<div class="readout"><b>' + num(n) + "</b>&nbsp;stations" + ts + "</div>";
      }
      async function load() {
        const [a, c] = await Promise.allSettled([
          ctx.getJSON(BASE() + "aq.json"),
          ctx.getJSON("https://api.weather.gc.ca/collections/aqhi-observations-realtime/items?f=json&latest=true&limit=1000&properties=location_id,location_name_en,observation_datetime,aqhi"),
        ]);
        if (!ctx.isOn()) return;
        const rows = a.status === "fulfilled" ? a.value.s : [];
        s.built = a.status === "fulfilled" ? a.value.t : 0; s.src = a.status === "fulfilled" ? a.value.src : [];
        if (c.status === "fulfilled") {
          // one cell of 0.04 degrees per station: an AQHI station that has an AirNow station next to it is not drawn twice
          const cell = new Set(rows.map((r) => Math.round(r[0] * 25) + "," + Math.round(r[1] * 25)));
          const near = (la, lo) => { const y = Math.round(la * 25), x = Math.round(lo * 25); for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (cell.has(y + dy + "," + (x + dx))) return true; return false; };
          c.value.features.forEach((f) => {
            const p = f.properties, g = f.geometry && f.geometry.coordinates, t = Date.parse(p.observation_datetime);
            if (!g || p.aqhi == null || !(Date.now() - t < 8 * 36e5) || near(g[1], g[0])) return;
            rows.push([g[1], g[0], p.location_name_en, 2, Math.round(t / 6e4), null, null, null, null, null, null, null, "", p.aqhi]);
          });
        }
        if (!rows.length) { ctx.notice("Air quality data unavailable"); return; }
        ctx.notice(a.status === "fulfilled" ? "" : "Official stations unavailable, showing Canada only");
        s.rows = rows; paint();
      }
      load(); s.refresh = setInterval(load, 900000);
      s.un = ctx.pointer(ST, (e) => {
        const r = s.rows[e.features[0].properties.i]; if (!r) return;
        const t = r[4] * 6e4;
        if (r[3] === 2) {
          const v = Math.max(1, Math.round(r[13])), c = AQHI_CAT(r[13]);
          ctx.popup([r[1], r[0]], "<b>" + E(r[2]) + "</b><i class='sw' style='background:" + COL[c] + "'></i>AQHI " + v + (r[13] > 10 ? "+" : "") + " · " + AQHI_NAME(r[13]) +
            "<div class='m'>Canada's Air Quality Health Index<br>" + when(t) + " (" + ago(t) + ")<br>Environment and Climate Change Canada</div>");
          return;
        }
        const aqi = r[5], c = aqi == null ? null : catOf(aqi, TOPS.aqi);
        const vals = [["PM2.5", r[6], "µg/m³"], ["PM10", r[7], "µg/m³"], ["Ozone", r[8], "ppb"], ["NO2", r[9], "ppb"], ["SO2", r[10], "ppb"], ["CO", r[11], "ppm"]].filter((x) => x[1] != null).map((x) => x[0] + " " + x[1] + " " + x[2]);
        ctx.popup([r[1], r[0]], "<b>" + E(r[2]) + "</b>" + (aqi == null ? "" : "<i class='sw' style='background:" + COL[c] + "'></i>US AQI " + aqi + " · " + NAME[c]) +
          "<div class='m'>" + (r[12] ? "Main pollutant " + E(r[12]) + "<br>" : "") + vals.join("<br>") + "<br>" + when(t) + " (" + ago(t) + ")<br>" + E((s.src && s.src[r[3]]) || "") + ", preliminary</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); show(ctx.map, STL, false); },
  });

  /* ================================================================ citizen sensors */
  const SN = "aq-sensors";
  Earthdar.register({
    id: "aq-sensors", cat: "air", label: "Citizen Sensors", title: "Citizen Air Quality Sensors", kind: "points", help: "PM2.5 and PM10 from low-cost citizen sensors, not validated (Sensor.Community)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.unit = ctx.store.get("air.unit", "aqi") === "ug" ? "ug" : "aqi"; s.pol = ctx.store.get("air.pol", "pm25") === "pm10" ? "pm10" : "pm25"; s.rows = []; s.built = 0;
      ensure(map, SN, { attribution: 'Sensors: <a href="https://sensor.community" target="_blank" rel="noopener">Sensor.Community</a> contributors (<a href="https://opendatacommons.org/licenses/dbcl/1-0/" target="_blank" rel="noopener">DbCL</a>)' }, [
        { id: SN, type: "circle", layout: { "circle-sort-key": ["get", "v"] }, paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 1.6, 5, 3.2, 9, 6, 13, 10], "circle-color": ["get", "color"], "circle-opacity": 0.85,
          "circle-stroke-color": "#000", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0, 8, 0.8] } },
      ]);
      show(map, [SN], true);
      const pol = ctx.dock("pol"), root = ctx.dock("unit"), leg = ctx.dock("legend"), out = ctx.dock("n");
      pol.innerHTML = '<div class="tabs"><button data-v="pm25">PM2.5</button><button data-v="pm10">PM10</button></div>';
      marks(pol, (v) => v === s.pol);
      out.innerHTML = '<div class="readout">--</div>';
      const drawLegend = () => { leg.innerHTML = legendHtml(s.unit, s.pol); };
      unitTabs(root, s, ctx, () => drawLegend());
      drawLegend();
      pol.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s.pol = v; ctx.store.set("air.pol", v); marks(pol, (x) => x === v); drawLegend(); paint(); });
      function paint() {
        const k = s.pol === "pm10" ? 3 : 2, tops = TOPS[s.pol], feats = [];
        s.rows.forEach((r, i) => { const v = r[k]; if (v == null) return; feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [r[1], r[0]] }, properties: { i, v, color: COL[catOf(v, tops)] } }); });
        setData(map, SN, feats);
        out.innerHTML = '<div class="readout"><b>' + num(feats.length) + "</b>&nbsp;sensors" + (s.built ? " · " + ago(s.built * 1000) : "") + "</div>";
      }
      async function load() {
        try {
          const d = await ctx.getJSON(BASE() + "sensors.json");
          if (!ctx.isOn()) return;
          s.rows = d.s; s.built = d.t; ctx.notice(""); paint();
        } catch (e) { ctx.notice("Citizen sensor data unavailable"); }
      }
      load(); s.refresh = setInterval(load, 900000);
      s.un = ctx.pointer(SN, (e) => {
        const r = s.rows[e.features[0].properties.i]; if (!r) return;
        const t = s.built * 1000 - r[4] * 6e4, line = (name, kind, v) => {
          if (v == null) return ""; const c = catOf(v, TOPS[kind]), a = toAqi(kind, v);
          return "<i class='sw' style='background:" + COL[c] + "'></i>" + name + " " + (s.unit === "ug" ? v + " µg/m³" : "US AQI " + a) + " · " + NAME[c] + "<br>";
        };
        ctx.popup([r[1], r[0]], "<b>Citizen sensor</b>" + line("PM2.5", "pm25", r[2]) + line("PM10", "pm10", r[3]) +
          "<div class='m'>" + (s.unit === "ug" ? "US AQI " + toAqi("pm25", r[2]) + " (PM2.5)<br>" : "PM2.5 " + r[2] + " µg/m³<br>") + when(t) + "<br>Not validated · Sensor.Community contributors</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); show(ctx.map, [SN], false); },
  });

  /* ================================================================ wildfire smoke (NOAA HMS) */
  const SM = "smoke", SML = [SM + "-fill", SM + "-line"];
  const SMOKE = [["#cdb48a", 0.6, "Light"], ["#94683a", 0.68, "Medium"], ["#46280f", 0.78, "Heavy"]];
  Earthdar.register({
    id: "smoke", cat: "air", label: "Wildfire Smoke", title: "Wildfire Smoke Plumes", kind: "overlay", help: "Smoke plumes drawn by NOAA analysts from satellite images: light, medium and heavy (NOAA HMS)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.day = ctx.store.get("smoke.day", "0") === "1" ? 1 : 0; s.built = 0; s.n = 0;
      ensure(map, SM, { attribution: 'Smoke: <a href="https://www.ospo.noaa.gov/products/land/hms.html" target="_blank" rel="noopener">NOAA Hazard Mapping System</a>' }, [
        { id: SM + "-fill", type: "fill", paint: { "fill-color": ["match", ["get", "d"], 1, SMOKE[0][0], 2, SMOKE[1][0], SMOKE[2][0]], "fill-opacity": ["match", ["get", "d"], 1, SMOKE[0][1], 2, SMOKE[1][1], SMOKE[2][1]] } },
        { id: SM + "-line", type: "line", paint: { "line-color": "#3b2a1a", "line-width": 0.8, "line-opacity": 0.55 } },
      ]);
      // under the labels, over the base map
      const before = ctx.firstSymbol();
      if (before) SML.forEach((id) => { try { map.moveLayer(id, before); } catch (e) {} });
      show(map, SML, true);
      const root = ctx.dock("day"), leg = ctx.dock("legend"), out = ctx.dock("n");
      root.innerHTML = '<div class="tabs"><button data-v="0">Today</button><button data-v="1">Yesterday</button></div>';
      leg.innerHTML = '<div class="aq-legend"><span class="aq-unit">Smoke</span>' + SMOKE.map((c) => '<i style="background:' + c[0] + (c[2] === "Heavy" ? ";color:#fff" : "") + '">' + c[2] + "</i>").join("") + "</div>";
      out.innerHTML = '<div class="readout">--</div>';
      marks(root, (v) => v === String(s.day));
      function paint() {
        if (!s.data) return;
        const f = s.data.features.filter((x) => x.properties.day === s.day);
        setData(map, SM, f); s.n = f.length;
        out.innerHTML = '<div class="readout"><b>' + f.length + "</b>&nbsp;" + (f.length === 1 ? "plume" : "plumes") + (s.built ? " · " + ago(s.built * 1000) : "") + "</div>";
      }
      async function load() {
        try {
          const d = await ctx.getJSON(BASE() + "smoke.json");
          if (!ctx.isOn()) return;
          s.data = d; s.built = d.t; ctx.notice(""); paint();
        } catch (e) { ctx.notice("Smoke data unavailable"); }
      }
      root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (v == null) return; s.day = Number(v); ctx.store.set("smoke.day", v); marks(root, (x) => x === v); paint(); });
      load(); s.refresh = setInterval(load, 900000);
      s.un = ctx.pointer(SM + "-fill", (e) => {
        const p = e.features[0].properties, hm = (t) => new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
        ctx.popup(e.lngLat, "<b>Smoke · " + SMOKE[p.d - 1][2] + "</b><div class='m'>" + (p.s ? hm(p.s) + (p.e ? " to " + new Date(p.e * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "") + "<br>" : "") + (p.sat ? "Seen by " + E(p.sat) + "<br>" : "") + "NOAA Hazard Mapping System</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); show(ctx.map, SML, false); },
  });

  /* ================================================================ nitrogen dioxide (NASA GIBS) */
  const G = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/", LEG = "https://gibs.earthdata.nasa.gov/legends/";
  const NO2 = [
    { name: "TROPOMI daily", layer: "TROPOMI_L2_Nitrogen_Dioxide_Tropospheric_Column", level: 6, daily: true, legend: "OMI_Nitrogen_Dioxide_Tropo_Column_H.png", tip: "Worldwide, once a day (Sentinel-5P TROPOMI)" },
    { name: "TEMPO hourly", layer: "TEMPO_L3_NO2_Vertical_Column_Troposphere", level: 7, daily: false, legend: "TEMPO_NO2_Vertical_Column_Troposphere_H.png", tip: "North America, hourly in daylight (NASA TEMPO, provisional)" },
  ];
  const STEP = (p) => { const m = /^P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?(?:(\d+)S)?)?$/.exec(p || ""); return m ? ((+m[1] || 0) * 86400 + (+m[2] || 0) * 3600 + (+m[3] || 0) * 60 + (+m[4] || 0)) * 1000 : 0; };
  /** the times a GIBS layer really has, from its Domains list ("start/end/period,..."), oldest first */
  async function times(src, days) {
    const d = (x) => new Date(x).toISOString().slice(0, 10);
    const txt = await (await fetch(G + "1.0.0/" + src.layer + "/default/GoogleMapsCompatible_Level" + src.level + "/all/" + d(Date.now() - days * 864e5) + "--" + d(Date.now() + 864e5) + ".xml")).text();
    const out = [], m = /<Domain>([^<]*)<\/Domain>/.exec(txt);
    ((m && m[1]) || "").split(",").forEach((x) => {
      const [a, b, p] = x.split("/"), t0 = Date.parse(a), t1 = Date.parse(b || a), st = STEP(p) || 864e5;
      if (!isFinite(t0) || !isFinite(t1)) return;
      for (let t = t0, n = 0; t <= t1 && n < 400; t += st, n++) out.push(t);
    });
    return out.sort((x, y) => x - y);
  }
  Earthdar.register({
    id: "no2", cat: "air", label: "Nitrogen Dioxide", title: "Nitrogen Dioxide from Satellite", kind: "overlay", help: "Nitrogen dioxide in the air column from satellites: traffic, power plants and industry (TROPOMI daily worldwide, TEMPO hourly over North America)",
    on(ctx) {
      const s = ctx.state, E = ctx.esc;
      s.idx = Math.max(0, Number(ctx.store.get("no2.src", "0")) || 0);
      if (typeof ctx.params.source === "number") s.idx = ctx.params.source;
      if (s.idx >= NO2.length) s.idx = 0;
      const root = ctx.dock("src"), leg = ctx.dock("legend");
      root.innerHTML = '<div class="tabs">' + NO2.map((x, i) => '<button data-i="' + i + '" title="' + E(x.tip) + '">' + E(x.name) + "</button>").join("") + "</div>";
      const mark = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(Number(b.dataset.i) === s.idx)));
      let seq = 0;
      async function build() {
        const my = ++seq, src = NO2[s.idx]; mark();
        if (s.tl) { s.tl.destroy(); s.tl = null; }
        leg.innerHTML = '<div class="aq-img"><img alt="Nitrogen dioxide color scale, mol/cm²" src="' + LEG + src.legend + '"></div>';
        try {
          const all = await times(src, src.daily ? 40 : 10), list = all.slice(src.daily ? -10 : -12);
          if (my !== seq || !ctx.isOn()) return;
          if (!list.length) { ctx.notice("No " + src.name + " images yet"); return; }
          ctx.notice("");
          const frames = list.map((t) => ({ time: t / 1000, tiles: [G + src.layer + "/default/" + (src.daily ? new Date(t).toISOString().slice(0, 10) : new Date(t).toISOString().replace(/\.\d+Z$/, "Z")) + "/GoogleMapsCompatible_Level" + src.level + "/{z}/{y}/{x}.png"] }));
          s.tl = ctx.timeline("no2-" + s.idx, frames, {
            tileSize: 256, maxzoom: src.level, opacity: 0.85, attribution: 'NO2: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a> (' + (src.daily ? "ESA Copernicus Sentinel-5P TROPOMI" : "NASA TEMPO") + ")",
            fmt: src.daily ? (t) => new Date(t * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : (t) => new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
          });
        } catch (e) { if (my === seq) ctx.notice("Nitrogen dioxide images unavailable"); }
      }
      root.addEventListener("click", (e) => { const i = e.target.dataset && e.target.dataset.i; if (i == null) return; s.idx = Number(i); ctx.store.set("no2.src", String(s.idx)); build(); });
      build();
      s.refresh = setInterval(build, 3600000);
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.tl) ctx.state.tl.destroy(); ctx.state.tl = null; },
  });
})();
