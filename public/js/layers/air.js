/* Air layers (cat "air"):
   aq-stations  Official air quality stations: AirNow (US EPA and partner agencies: US, Canada, Mexico, US embassies) and UK-AIR (Defra, OGL v3), built hourly
                by pipeline/air/build-air.mjs into /data/air/aq.json (US AQI is computed there from the EPA breakpoints); plus Environment and Climate Change
                Canada AQHI, fetched straight from the browser (hourly, CORS open).
   aq-sensors   Citizen sensors (Sensor.Community, Database Contents License 1.0): /data/air/sensors.json, PM2.5 and PM10, unvalidated.
   smoke        NOAA HMS wildfire smoke polygons (public domain): /data/air/smoke.json, today and yesterday, light / medium / heavy.
   no2          NASA GIBS nitrogen dioxide: TROPOMI daily (global) and TEMPO hourly (North America), straight from GIBS.
   One AQI color scale everywhere (US EPA: green, yellow, orange, red, purple, maroon), with its legend above the bar and its unit button (US AQI | µg/m³).
   Stations are a list in the side panel (ctx.setItems); a station, sensor or smoke plume opens its readings there (ctx.detail).
   Official stations: Pollutant (overall AQI, PM2.5, PM10, ozone, NO2) and Minimum level filters; sensors: Updated-within filter.
   For testing against another host set window.EARTHDAR_AIR_BASE = "http://host:port/data/air/". */
(function () {
  "use strict";
  const BASE = () => window.EARTHDAR_AIR_BASE || "/data/air/";
  if (!document.getElementById("air-css")) { const l = document.createElement("link"); l.id = "air-css"; l.rel = "stylesheet"; l.href = "/css/air.css"; document.head.appendChild(l); }

  /* ---------- the one color scale ---------- */
  const COL = ["#00e400", "#ffff00", "#ff7e00", "#ff0000", "#8f3f97", "#7e0023"];
  const NAME = ["Good", "Moderate", "Unhealthy for sensitive groups", "Unhealthy", "Very unhealthy", "Hazardous"];
  const TOPS = { aqi: [50, 100, 150, 200, 300], pm25: [9, 35.4, 55.4, 125.4, 225.4], pm10: [54, 154, 254, 354, 424], aqhi: [3, 6, 10, 10, 10] };
  const PPB_TOPS = { o3: [54, 70, 85, 105, 200], no2: [53, 100, 360, 649, 1249] };   // US EPA breakpoints (ozone 8 h, NO2 1 h) in ppb: the first five category ends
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
  /** the color bar of the AQI scale (six cells) and its unit */
  const CELLS = "linear-gradient(90deg," + COL.map((c, i) => c + " " + (i * 100 / 6).toFixed(2) + "% " + ((i + 1) * 100 / 6).toFixed(2) + "%").join(",") + ")";
  /** the unit button reads "active | other" (US AQI | µg/m³); the end labels name the first and last cell of the scale */
  const legendSpec = (unit, kind, pol) => {
    if (pol === "o3" || pol === "no2") return { lo: "0", hi: Math.round(PPB_TOPS[pol][4]) + "+", grad: CELLS, unit: "ppb" };
    return { lo: unit === "ug" ? "0" : "0 Good", hi: Math.round(unit === "ug" ? TOPS[kind][4] : TOPS.aqi[4]) + "+" + (unit === "ug" ? "" : " Hazardous"), grad: CELLS, unit: unit === "ug" ? "µg/m³ | US AQI" : "US AQI | µg/m³" };
  };
  /** the stations, sensors ... nearest to the center of the view (pts: { lon, lat }), at most cap: { all: how many are in view, list: [{ i, d }] } */
  function nearView(map, pts, cap) {
    const b = map.getBounds(), c = map.getCenter(), w = b.getWest(), e = b.getEast(), so = b.getSouth(), n = b.getNorth(), wide = e - w >= 360 || map.getZoom() < 1.5, out = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (p.lat < so || p.lat > n) continue;
      if (!wide) { const dx = (((p.lon - w) % 360) + 360) % 360; if (dx > ((e - w) % 360 || 360)) continue; }
      const dx = (((p.lon - c.lng + 540) % 360) - 180) * Math.cos(c.lat * Math.PI / 180), dy = p.lat - c.lat;
      out.push({ i, d: dx * dx + dy * dy });
    }
    out.sort((a, b) => a.d - b.d);
    return { all: out.length, list: out.slice(0, cap) };
  }
  const CAP = 80;
  const unitBus = new Set();   // the stations and the sensors share one unit: a change in one layer reaches the other
  const setUnit = (ctx, u) => { ctx.store.set("air.unit", u); unitBus.forEach((f) => f(u)); };

  /** one station row as { v, c, label } for a pollutant ("aqi" overall, "pm25", "pm10", "o3", "no2") and unit ("aqi" | "ug"), or null when the row has no value for it.
      Row: [lat, lon, name, source (2 = Environment Canada AQHI), minutes, AQI, PM2.5, PM10, ozone ppb, NO2 ppb, SO2, CO, main pollutant, AQHI]. */
  function stationValue(r, pol, unit) {
    if (pol === "o3" || pol === "no2") { const v = r[pol === "o3" ? 8 : 9]; return v == null ? null : { v, c: catOf(v, PPB_TOPS[pol]), label: Math.round(v) }; }
    if (pol === "pm25" || pol === "pm10") {
      const v = r[pol === "pm25" ? 6 : 7]; if (r[3] === 2 || v == null) return null;
      if (unit === "ug") return { v, c: catOf(v, TOPS[pol]), label: Math.round(v) };
      const a = toAqi(pol, v); return { v: a, c: catOf(a, TOPS.aqi), label: a };
    }
    if (r[3] === 2) { if (unit === "ug") return null; const v = r[13]; return { v, c: AQHI_CAT(v), label: Math.max(1, Math.round(v)) }; }   // AQHI: its own number, on the common colors
    if (unit === "ug") return r[6] == null ? null : { v: r[6], c: catOf(r[6], TOPS.pm25), label: Math.round(r[6]) };
    return r[5] == null ? null : { v: r[5], c: catOf(r[5], TOPS.aqi), label: Math.round(r[5]) };
  }
  const LEVELS = [["0", "All"], ["1", "Moderate and up", "US AQI above 50"], ["2", "Unhealthy for some and up", "US AQI above 100: unhealthy for sensitive groups and worse"], ["3", "Unhealthy and up", "US AQI above 150"]];

  /* ================================================================ stations */
  const ST = "aq-stations", STL = [ST, ST + "-val"];
  const STATION_CREDIT = 'Air quality: <a href="https://www.airnow.gov" target="_blank" rel="noopener">AirNow</a> (US EPA and partner agencies), <a href="https://uk-air.defra.gov.uk" target="_blank" rel="noopener">UK-AIR</a> (Defra, Open Government Licence v3.0), <a href="https://weather.gc.ca/airquality" target="_blank" rel="noopener">Environment and Climate Change Canada</a>';
  Earthdar.register({
    id: "aq-stations", cat: "air", label: "Air Stations", title: "Air Quality Stations", kind: "points", help: "Air quality index and PM2.5 at official monitoring stations: US, Canada, UK and more (AirNow, UK-AIR, Environment Canada)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.unit = ctx.store.get("air.unit", "aqi") === "ug" ? "ug" : "aqi"; s.rows = []; s.built = 0;
      s.pol = ctx.store.get("air.stpol", "aqi"); if (!["aqi", "pm25", "pm10", "o3", "no2"].includes(s.pol)) s.pol = "aqi";
      s.min = Number(ctx.store.get("air.stmin", "0")) || 0; if (s.min < 0 || s.min > 3) s.min = 0;
      ensure(map, ST, { attribution: STATION_CREDIT }, [
        { id: ST, type: "circle", layout: { "circle-sort-key": ["get", "v"] }, paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 3, 4, 5.5, 8, 9, 12, 13], "circle-color": ["get", "color"], "circle-opacity": 0.92,
          "circle-stroke-color": "#000", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 6, 1.2] } },
        { id: ST + "-val", type: "symbol", minzoom: 5.5, layout: { "text-field": ["to-string", ["get", "label"]], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-allow-overlap": false }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1 } },
      ]);
      show(map, STL, true);
      const spec = () => legendSpec(s.unit, "pm25", s.pol);
      s.apply = (u) => { s.unit = u; s.legend.update(spec()); paint(); }; unitBus.add(s.apply);
      s.legend = ctx.legend(Object.assign(spec(), { onUnit: () => { if (s.pol !== "o3" && s.pol !== "no2") setUnit(ctx, s.unit === "aqi" ? "ug" : "aqi"); } }));
      s.out = ctx.filters([
        { key: "pol", label: "Pollutant", value: s.pol, options: [["aqi", "Overall", { title: "The overall US AQI: the worst pollutant at each station" }], ["pm25", "PM2.5", { title: "Fine particles, under 2.5 micrometers" }], ["pm10", "PM10", { title: "Coarse particles, under 10 micrometers" }], ["o3", "Ozone"], ["no2", "NO2", { title: "Nitrogen dioxide" }]],
          onChange: (v) => { s.pol = v; ctx.store.set("air.stpol", v); s.legend.update(spec()); paint(); } },
        { key: "min", label: "Minimum level: hide stations below this US AQI level", value: String(s.min), options: LEVELS.map((l) => [l[0], l[1], l[2] ? { title: l[2] } : undefined]),
          onChange: (v) => { s.min = Number(v); ctx.store.set("air.stmin", v); paint(); } },
      ], { readout: true }); s.out.readout("--");

      let shown = [];   // the rows drawn now: { i, v, c, label }
      function paint() {
        const feats = []; shown = [];
        s.rows.forEach((r, i) => {
          const x = stationValue(r, s.pol, s.unit); if (!x || x.c < s.min) return;
          feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [r[1], r[0]] }, properties: { i, v: x.v, label: x.label, color: COL[x.c] } });
          shown.push({ i, v: x.v, c: x.c, label: x.label, lat: r[0], lon: r[1] });
        });
        setData(map, ST, feats);
        const n = feats.length, ts = s.built ? " · " + ago(s.built * 1000) : "";
        s.out.readout("<b>" + num(n) + "</b>&nbsp;stations" + ts);
        if (!n && s.rows.length) { ctx.notice("No stations with a value at this level"); s.lvlNote = true; } else if (s.lvlNote) { ctx.notice(""); s.lvlNote = false; }
        push(true);
      }
      /** one station as the panel's key / value detail */
      function detailOf(r) {
        const t = r[4] * 6e4, src = (s.src && s.src[r[3]]) || "";
        if (r[3] === 2) {
          const v = Math.max(1, Math.round(r[13]));
          return { title: r[2], sub: "AQHI " + v + (r[13] > 10 ? "+" : "") + " · " + AQHI_NAME(r[13]), rows: [["Updated", when(t) + " (" + ago(t) + ")"], ["Source", "Environment and Climate Change Canada"]] };
        }
        const aqi = r[5], c = aqi == null ? null : catOf(aqi, TOPS.aqi);
        const rows = [];
        if (r[12]) rows.push(["Main pollutant", r[12]]);
        [["PM2.5", r[6], "µg/m³"], ["PM10", r[7], "µg/m³"], ["Ozone", r[8], "ppb"], ["NO2", r[9], "ppb"], ["SO2", r[10], "ppb"], ["CO", r[11], "ppm"]].filter((x) => x[1] != null).forEach((x) => rows.push([x[0], x[1] + " " + x[2]]));
        rows.push(["Updated", when(t) + " (" + ago(t) + ")"]); rows.push(["Source", (src ? src + ", " : "") + "preliminary"]);
        return { title: r[2], sub: aqi == null ? "No index" : "US AQI " + aqi + " · " + NAME[c], rows };
      }
      // the list: the stations nearest to the center of the view, worst first
      let sig = "", timer = 0;
      const sorts = [["Worst", (a, b) => (b.c - a.c) || (b.v - a.v)], ["Nearest", (a, b) => a.d - b.d]];
      function push(force) {
        timer = 0; if (!shown.length) return;
        const v = nearView(map, shown, CAP), key = v.list.map((x) => x.i).join(",") + "|" + s.unit + "|" + s.built + "|" + s.pol + "|" + s.min;
        if (key === sig && !force) return; sig = key;
        const items = v.list.map((x, n) => {
          const q = shown[x.i], r = s.rows[q.i], t = r[4] * 6e4;
          return { id: String(q.i), lngLat: [r[1], r[0]], d: n, c: q.c, v: q.v, badge: String(q.label), badgeColor: COL[q.c], title: r[2], sub: (r[3] === 2 ? AQHI_NAME(r[13]) : r[12] ? r[12] : NAME[q.c].split(" ")[0]) + " · " + ago(t), detail: detailOf(r) };
        });
        s.listed = new Set(items.map((x) => x.id));
        ctx.setItems(items, { noun: v.all > CAP ? "stations near center" : "stations in view", empty: "No stations in view", sorts });
      }
      const later = () => { if (!timer) timer = setTimeout(push, 250); };
      map.on("moveend", later);
      s.stop = () => { map.off("moveend", later); clearTimeout(timer); };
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
      const un = ctx.pointer(ST, (e) => {
        const i = e.features[0].properties.i, r = s.rows[i]; if (!r) return;
        if (s.listed && s.listed.has(String(i))) ctx.openItem(String(i)); else ctx.detail(Object.assign({ lngLat: [r[1], r[0]] }, detailOf(r)));
      });
      s.un = () => { un(); s.stop(); };
    },
    off(ctx) { clearInterval(ctx.state.refresh); unitBus.delete(ctx.state.apply); if (ctx.state.un) ctx.state.un(); if (ctx.state.legend) ctx.state.legend.remove(); if (ctx.state.out) ctx.state.out.remove(); show(ctx.map, STL, false); },
  });

  /* ================================================================ citizen sensors */
  const SN = "aq-sensors";
  Earthdar.register({
    id: "aq-sensors", cat: "air", label: "Citizen Sensors", title: "Citizen Air Quality Sensors", kind: "points", help: "PM2.5 and PM10 from low-cost citizen sensors, not validated (Sensor.Community)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.unit = ctx.store.get("air.unit", "aqi") === "ug" ? "ug" : "aqi"; s.pol = ctx.store.get("air.pol", "pm25") === "pm10" ? "pm10" : "pm25"; s.rows = []; s.built = 0;
      s.fresh = Number(ctx.store.get("air.fresh", "0")) || 0; if (![0, 60, 360].includes(s.fresh)) s.fresh = 0;
      ensure(map, SN, { attribution: 'Sensors: <a href="https://sensor.community" target="_blank" rel="noopener">Sensor.Community</a> contributors (<a href="https://opendatacommons.org/licenses/dbcl/1-0/" target="_blank" rel="noopener">DbCL</a>)' }, [
        { id: SN, type: "circle", layout: { "circle-sort-key": ["get", "v"] }, paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 1.6, 5, 3.2, 9, 6, 13, 10], "circle-color": ["get", "color"], "circle-opacity": 0.85,
          "circle-stroke-color": "#000", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0, 8, 0.8] } },
      ]);
      show(map, [SN], true);
      s.apply = (u) => { s.unit = u; s.legend.update(legendSpec(s.unit, s.pol)); }; unitBus.add(s.apply);
      s.legend = ctx.legend(Object.assign(legendSpec(s.unit, s.pol), { onUnit: () => setUnit(ctx, s.unit === "aqi" ? "ug" : "aqi") }));
      s.out = ctx.filters([{ key: "pol", label: "Pollutant", value: s.pol, options: [["pm25", "PM2.5"], ["pm10", "PM10"]],
        onChange: (v) => { s.pol = v; ctx.store.set("air.pol", v); s.legend.update(legendSpec(s.unit, s.pol)); paint(); } },
        { key: "fresh", label: "Last reading", value: String(s.fresh), options: [["0", "Any"], ["60", "Within 1 h", { title: "Only sensors that reported in the last hour" }], ["360", "Within 6 h", { title: "Only sensors that reported in the last 6 hours" }]],
          onChange: (v) => { s.fresh = Number(v); ctx.store.set("air.fresh", v); paint(); } }], { readout: true });
      s.out.readout("--");
      function paint() {
        const k = s.pol === "pm10" ? 3 : 2, tops = TOPS[s.pol], feats = [];
        s.rows.forEach((r, i) => { const v = r[k]; if (v == null || (s.fresh && r[4] > s.fresh)) return; feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [r[1], r[0]] }, properties: { i, v, color: COL[catOf(v, tops)] } }); });
        setData(map, SN, feats);
        s.out.readout("<b>" + num(feats.length) + "</b>&nbsp;sensors" + (s.built ? " · " + ago(s.built * 1000) : ""));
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
        const t = s.built * 1000 - r[4] * 6e4, rows = [];
        const line = (name, kind, v) => { if (v != null) rows.push([name, (s.unit === "ug" ? v + " µg/m³" : "US AQI " + toAqi(kind, v)) + " · " + NAME[catOf(v, TOPS[kind])]]); };
        line("PM2.5", "pm25", r[2]); line("PM10", "pm10", r[3]);
        rows.push(["Updated", when(t)]); rows.push(["Source", "Sensor.Community contributors, not validated"]);
        ctx.detail({ lngLat: [r[1], r[0]], title: "Citizen sensor", sub: r[2] != null ? (s.unit === "ug" ? "US AQI " + toAqi("pm25", r[2]) + " (PM2.5)" : "PM2.5 " + r[2] + " µg/m³") : "", rows });
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); unitBus.delete(ctx.state.apply); if (ctx.state.un) ctx.state.un(); if (ctx.state.legend) ctx.state.legend.remove(); if (ctx.state.out) ctx.state.out.remove(); show(ctx.map, [SN], false); },
  });

  /* ================================================================ wildfire smoke (NOAA HMS) */
  const SM = "smoke", SML = [SM + "-fill", SM + "-line"];
  const SMOKE = [["#d9b46a", 0.78, "Light"], ["#a8641e", 0.84, "Medium"], ["#5a2a0a", 0.9, "Heavy"]];   // more opaque than before: a tan fill over blue sea read as gray
  Earthdar.register({
    id: "smoke", cat: "air", label: "Wildfire Smoke", title: "Wildfire Smoke Plumes", kind: "overlay", help: "Smoke plumes drawn by NOAA analysts from satellite images: light, medium and heavy (NOAA HMS)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.day = ctx.store.get("smoke.day", "0") === "1" ? 1 : 0; s.built = 0; s.n = 0;
      ensure(map, SM, { attribution: 'Smoke: <a href="https://www.ospo.noaa.gov/products/land/hms.html" target="_blank" rel="noopener">NOAA Hazard Mapping System</a>' }, [
        { id: SM + "-fill", type: "fill", paint: { "fill-color": ["match", ["get", "d"], 1, SMOKE[0][0], 2, SMOKE[1][0], SMOKE[2][0]], "fill-opacity": ["match", ["get", "d"], 1, SMOKE[0][1], 2, SMOKE[1][1], SMOKE[2][1]] } },
        { id: SM + "-line", type: "line", paint: { "line-color": "#3b2a1a", "line-width": 1.1, "line-opacity": 0.8 } },
      ]);
      // under the labels, over the base map
      const before = ctx.firstSymbol();
      if (before) SML.forEach((id) => { try { map.moveLayer(id, before); } catch (e) {} });
      show(map, SML, true);
      s.legend = ctx.legend({ lo: "Light smoke", hi: "Heavy smoke", grad: "linear-gradient(90deg," + SMOKE.map((c, i) => c[0] + " " + (i * 100 / 3).toFixed(2) + "% " + ((i + 1) * 100 / 3).toFixed(2) + "%").join(",") + ")" });
      s.out = ctx.filters([{ key: "day", label: "Day", value: String(s.day), options: [["0", "Today"], ["1", "Yesterday"]], onChange: (v) => { s.day = Number(v); ctx.store.set("smoke.day", v); paint(); } }], { readout: true });
      s.out.readout("--");
      function paint() {
        if (!s.data) return;
        const f = s.data.features.filter((x) => x.properties.day === s.day);
        setData(map, SM, f); s.n = f.length;
        s.out.readout("<b>" + f.length + "</b>&nbsp;" + (f.length === 1 ? "plume" : "plumes") + (s.built ? " · " + ago(s.built * 1000) : ""), "NOAA analysts map smoke over North America only");
      }
      async function load() {
        try {
          const d = await ctx.getJSON(BASE() + "smoke.json");
          if (!ctx.isOn()) return;
          s.data = d; s.built = d.t; ctx.notice(""); paint();
        } catch (e) { ctx.notice("Smoke data unavailable"); }
      }
      load(); s.refresh = setInterval(load, 900000);
      s.un = ctx.pointer(SM + "-fill", (e) => {
        const p = e.features[0].properties, hm = (t) => new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }), rows = [];
        if (p.s) rows.push(["Time", hm(p.s) + (p.e ? " to " + new Date(p.e * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }) : "")]);
        if (p.sat) rows.push(["Seen by", p.sat]);
        rows.push(["Source", "NOAA Hazard Mapping System"]);
        ctx.detail({ lngLat: e.lngLat, title: "Smoke · " + SMOKE[p.d - 1][2], rows, fly: false });
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); if (ctx.state.legend) ctx.state.legend.remove(); if (ctx.state.out) ctx.state.out.remove(); show(ctx.map, SML, false); },
  });

  /* ================================================================ nitrogen dioxide (NASA GIBS) */
  const G = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/", LEG = "https://gibs.earthdata.nasa.gov/legends/";
  const NO2 = [
    { layer: "TROPOMI_L2_Nitrogen_Dioxide_Tropospheric_Column", level: 6, daily: true, legend: "OMI_Nitrogen_Dioxide_Tropo_Column_H.png", name: "Worldwide, daily", tip: "Worldwide, once a day (Sentinel-5P TROPOMI satellite). Tropospheric NO2 column in molecules per cm²: 0 to 2×10¹⁶", hi: "2×10¹⁶ /cm²" },
    { name: "North America, hourly", layer: "TEMPO_L3_NO2_Vertical_Column_Troposphere", level: 7, daily: false, legend: "TEMPO_NO2_Vertical_Column_Troposphere_H.png", tip: "North America, hourly in daylight (NASA TEMPO satellite, provisional). Tropospheric NO2 column in molecules per cm²: 0 to 3×10¹⁶", hi: "3×10¹⁶ /cm²" },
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
      // the color bar is cut out of NASA's own legend picture (the bar sits at the same place in both)
      const pics = NO2.map((x) => { const im = new Image(); im.src = LEG + x.legend; return im; });
      const barOf = (i) => (c) => { const im = pics[i], go = () => c.getContext("2d").drawImage(im, 34, 36, 352, 12, 0, 0, c.width, c.height); if (im.complete && im.naturalWidth) go(); else im.addEventListener("load", go, { once: true }); };
      s.legend = ctx.legend({ lo: "Low", hi: "High", draw: barOf(s.idx) });
      s.src = ctx.filters([{ key: "src", label: "Source: worldwide daily or North America hourly", value: String(s.idx), options: NO2.map((x, i) => [String(i), x.name, { title: x.tip }]), onChange: (v) => { s.idx = Number(v); ctx.store.set("no2.src", v); build(); } }]);
      let seq = 0;
      async function build() {
        const my = ++seq, src = NO2[s.idx];
        if (s.tl) { s.tl.destroy(); s.tl = null; }
        s.legend.update({ lo: "Low", hi: "High", draw: barOf(s.idx) });
        try {
          const all = await times(src, src.daily ? 40 : 10), list = all.slice(src.daily ? -10 : -12);
          if (my !== seq || !ctx.isOn()) return;
          if (!list.length) { ctx.notice("No nitrogen dioxide images yet"); return; }
          ctx.notice("");
          const frames = list.map((t) => ({ time: t / 1000, tiles: [G + src.layer + "/default/" + (src.daily ? new Date(t).toISOString().slice(0, 10) : new Date(t).toISOString().replace(/\.\d+Z$/, "Z")) + "/GoogleMapsCompatible_Level" + src.level + "/{z}/{y}/{x}.png"] }));
          s.tl = ctx.timeline("no2-" + s.idx, frames, {
            tileSize: 256, maxzoom: src.level, opacity: 0.85, attribution: 'NO2: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a> (' + (src.daily ? "ESA Copernicus Sentinel-5P TROPOMI" : "NASA TEMPO") + ")",
            fmt: src.daily ? (t) => new Date(t * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" }) : (t) => new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
          });
        } catch (e) { if (my === seq) ctx.notice("Nitrogen dioxide images unavailable"); }
      }
      build();
      s.refresh = setInterval(build, 3600000);
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.tl) ctx.state.tl.destroy(); ctx.state.tl = null; if (ctx.state.legend) ctx.state.legend.remove(); if (ctx.state.src) ctx.state.src.remove(); },
  });
  // for tools/w3-ocean-air.test.mjs
  if (typeof module !== "undefined" && module.exports) module.exports = { stationValue, legendSpec, toAqi, catOf, PPB_TOPS, TOPS };
})();
