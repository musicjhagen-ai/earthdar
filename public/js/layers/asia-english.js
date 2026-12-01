/* English-speaking Asia.
   sg-rain   Singapore: NEA rain gauges (5 minute totals) and the 2-hour forecast by area (data.gov.sg, Singapore Open Data Licence v1.0)
   sg-air    Singapore: PSI and PM2.5 by region (NEA via data.gov.sg)
   hk-rain   Hong Kong: Observatory rainfall nowcast, 1 km grid, next 2 hours (Worker: /api/region/hk-rain)
   in-alerts India: NDMA SACHET disaster alerts with polygons, mostly IMD weather warnings (Worker: /api/region/in-alerts)
   Needs regions.js loaded first. */
(function () {
  "use strict";
  const R = window.EarthdarRegions;
  const SG = "https://api-open.data.gov.sg/v2/real-time/api/";

  // one color ramp for every rain layer: mm of rain
  const RAIN = ["interpolate", ["linear"], ["get", "mm"], 0, "#9fb4c4", 0.2, "#74c0fc", 1, "#1c7ed6", 4, "#7048e8", 10, "#c2255c", 25, "#7d0b7d"];

  /* ---------- Singapore: rain gauges and 2-hour forecast ---------- */
  const fcColor = (t) => (/thunder/i.test(t) ? "#7048e8" : /heavy|moderate/i.test(t) ? "#1c7ed6" : /rain|shower/i.test(t) ? "#74c0fc" : /cloudy|overcast|hazy/i.test(t) ? "#adb5bd" : /fair|sunny/i.test(t) ? "#ffe066" : "#dee2e6");
  Earthdar.register({
    id: "sg-rain", cat: "weather", label: "Singapore Rain", title: "Singapore Rain Gauges and Forecast", kind: "points", help: "Singapore: rain gauges (last 5 minutes) and the 2-hour forecast by area (National Environment Agency)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.mode = ctx.store.get("sg.rain", "gauge");
      R.ensure(map, "sg-rain", [{ id: "sg-rain", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, ["case", ["==", ["get", "kind"], "fc"], 9, 5], 12, ["case", ["==", ["get", "kind"], "fc"], 20, 12]],
        "circle-color": ["case", ["==", ["get", "kind"], "fc"], ["get", "color"], RAIN], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 1.5 } }]);
      R.show(map, ["sg-rain"], true);
      const root = ctx.dock("mode");
      root.innerHTML = '<div class="tabs"><button data-v="gauge">Gauges</button><button data-v="fc">2-hour forecast</button></div><div class="readout">Singapore · --</div>';
      const out = root.querySelector(".readout");
      const marks = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === s.mode)));
      async function load() {
        try {
          let feats = [];
          if (s.mode === "gauge") {
            const j = (await ctx.getJSON(SG + "rainfall")).data, val = {};
            ((j.readings[0] && j.readings[0].data) || []).forEach((r) => { val[r.stationId] = r.value; });
            feats = j.stations.filter((st) => val[st.id] !== undefined).map((st) => ({ type: "Feature", geometry: { type: "Point", coordinates: [st.location.longitude, st.location.latitude] }, properties: { kind: "gauge", name: st.name, mm: val[st.id], time: j.readings[0].timestamp } }));
            const wet = feats.filter((f) => f.properties.mm > 0).length;
            out.innerHTML = "Singapore · <b>" + wet + "</b>&nbsp;of " + feats.length + " gauges wet";
          } else {
            const j = (await ctx.getJSON(SG + "two-hr-forecast")).data, it = j.items[0], loc = {};
            j.area_metadata.forEach((a) => { loc[a.name] = a.label_location; });
            feats = it.forecasts.filter((f) => loc[f.area]).map((f) => ({ type: "Feature", geometry: { type: "Point", coordinates: [loc[f.area].longitude, loc[f.area].latitude] }, properties: { kind: "fc", name: f.area, fc: f.forecast, color: fcColor(f.forecast), valid: it.valid_period.text } }));
            out.innerHTML = "Singapore · " + E(it.valid_period.text);
          }
          if (!ctx.isOn()) return;
          R.set(map, "sg-rain", feats); ctx.notice("");
        } catch (e) { ctx.notice("Singapore NEA data unavailable"); }
      }
      root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s.mode = v; ctx.store.set("sg.rain", v); marks(); load(); });
      marks(); load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("sg-rain", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.features[0].geometry.coordinates, p.kind === "fc"
          ? "<b>" + E(p.name) + "</b>" + E(p.fc) + "<div class='m'>" + E(p.valid) + "<br>Source: NEA Singapore (data.gov.sg)</div>"
          : "<b>" + E(p.name) + "</b>" + Number(p.mm).toFixed(1) + " mm in 5 minutes<div class='m'>" + E(R.when(p.time)) + "<br>Source: NEA Singapore (data.gov.sg)</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["sg-rain"], false); },
  });

  /* ---------- Singapore: air quality ---------- */
  const PSI = ["step", ["get", "v"], "#2f9e44", 51, "#f59f00", 101, "#f76707", 201, "#e03131", 301, "#7d0b7d"];
  const PM = ["step", ["get", "v"], "#2f9e44", 13, "#f59f00", 56, "#f76707", 151, "#e03131", 251, "#7d0b7d"];   // PM2.5 24-hour bands used by NEA
  Earthdar.register({
    id: "sg-air", cat: "air", label: "Singapore Air", title: "Singapore Air Quality", kind: "points", help: "Singapore: PSI and PM2.5 by region (National Environment Agency)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.mode = ctx.store.get("sg.air", "psi");
      R.ensure(map, "sg-air", [
        { id: "sg-air", type: "circle", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 16, 12, 30], "circle-color": ["case", ["==", ["get", "mode"], "psi"], PSI, PM], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
        { id: "sg-air-val", type: "symbol", layout: { "text-field": ["to-string", ["get", "v"]], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-allow-overlap": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } },
      ]);
      R.show(map, ["sg-air", "sg-air-val"], true);
      const root = ctx.dock("mode");
      root.innerHTML = '<div class="tabs"><button data-v="psi">PSI</button><button data-v="pm25">PM2.5</button></div><div class="readout">Singapore · --</div>';
      const out = root.querySelector(".readout");
      const marks = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === s.mode)));
      async function load() {
        try {
          const j = (await ctx.getJSON(SG + "psi")).data, it = j.items[0], key = s.mode === "psi" ? "psi_twenty_four_hourly" : "pm25_twenty_four_hourly", r = it.readings[key], loc = {};
          j.regionMetadata.forEach((m) => { loc[m.name] = m.labelLocation; });
          if (!ctx.isOn()) return;
          const feats = Object.keys(r).filter((k) => loc[k]).map((k) => ({ type: "Feature", geometry: { type: "Point", coordinates: [loc[k].longitude, loc[k].latitude] }, properties: { mode: s.mode, region: k, v: r[k], time: it.updatedTimestamp } }));
          R.set(map, "sg-air", feats);
          out.innerHTML = "Singapore · " + (s.mode === "psi" ? "24-hour PSI" : "24-hour PM2.5 µg/m³"); ctx.notice("");
        } catch (e) { ctx.notice("Singapore NEA data unavailable"); }
      }
      root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s.mode = v; ctx.store.set("sg.air", v); marks(); load(); });
      marks(); load(); s.refresh = setInterval(load, 600000);
      s.un = ctx.pointer("sg-air", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.region[0].toUpperCase() + p.region.slice(1)) + " Singapore</b>" + (p.mode === "psi" ? "PSI " : "PM2.5 ") + E(p.v) + "<div class='m'>updated " + E(R.when(p.time)) + "<br>Source: NEA Singapore (data.gov.sg)</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["sg-air", "sg-air-val"], false); },
  });

  /* ---------- Hong Kong: rainfall nowcast ---------- */
  Earthdar.register({
    id: "hk-rain", cat: "weather", label: "Hong Kong Rain", title: "Hong Kong Rain Forecast", kind: "points", help: "Hong Kong and the Pearl River Delta: rain expected in the next 2 hours, 1 km grid (Hong Kong Observatory)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.w = Number(ctx.store.get("hk.w", "3"));
      R.ensure(map, "hk-rain", [{ id: "hk-rain", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 2, 9, 5, 11, 14], "circle-color": RAIN, "circle-opacity": 0.75 } }]);
      R.show(map, ["hk-rain"], true);
      const root = ctx.dock("w");
      root.innerHTML = '<div class="tabs"><button data-v="0">30 min</button><button data-v="1">1 h</button><button data-v="2">1.5 h</button><button data-v="3">2 h</button></div><div class="readout">Hong Kong · --</div>';
      const out = root.querySelector(".readout");
      const marks = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(Number(b.dataset.v) === s.w)));
      function draw() {
        const w = s.data && s.data.windows[s.w]; if (!w) return;
        R.set(map, "hk-rain", w.cells.map((c) => ({ type: "Feature", geometry: { type: "Point", coordinates: [c[1], c[0]] }, properties: { mm: c[2], end: w.end } })));
        const hm = (t) => t.slice(8, 10) + ":" + t.slice(10, 12);
        out.innerHTML = "<b>" + w.cells.length + "</b>&nbsp;wet km² · rain from " + hm(s.data.time) + " to " + hm(w.end) + " HKT";
      }
      async function load() {
        try { s.data = await R.json(R.api("hk-rain")); if (!ctx.isOn()) return; draw(); ctx.notice(""); } catch (e) { ctx.notice("Hong Kong Observatory data unavailable"); }
      }
      root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (v === undefined) return; s.w = Number(v); ctx.store.set("hk.w", v); marks(); draw(); });
      marks(); load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("hk-rain", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.features[0].geometry.coordinates, "<b>" + Number(p.mm).toFixed(1) + " mm</b>expected by " + E(String(p.end).slice(8, 10) + ":" + String(p.end).slice(10, 12)) + " HKT<div class='m'>Source: Hong Kong Observatory</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["hk-rain"], false); },
  });

  /* ---------- India: NDMA SACHET alerts ---------- */
  const INC = { Extreme: "#e03131", Severe: "#f76707", Moderate: "#f59f00", Minor: "#4dabf7", Unknown: "#4dabf7" };
  Earthdar.register({
    id: "in-alerts", cat: "hazards", label: "India Alerts", title: "India Weather and Disaster Alerts", kind: "overlay", help: "India: disaster and weather alerts (NDMA SACHET, IMD and state agencies)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      R.ensure(map, "in-alerts", [
        { id: "in-alerts-fill", type: "fill", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.4 } },
        { id: "in-alerts-line", type: "line", paint: { "line-color": "#000", "line-width": 1 } },
      ]);
      R.show(map, ["in-alerts-fill", "in-alerts-line"], true);
      const root = ctx.dock("n"); root.innerHTML = '<div class="readout">India · <b>--</b></div>';
      async function load() {
        try {
          const d = await R.json(R.api("in-alerts"));
          if (!ctx.isOn()) return;
          d.features.forEach((f) => { f.properties.color = INC[f.properties.severity] || "#f59f00"; });
          R.set(map, "in-alerts", d.features);
          root.innerHTML = '<div class="readout">India · <b>' + d.features.length + "</b>&nbsp;active " + (d.features.length === 1 ? "alert" : "alerts") + "</div>"; ctx.notice("");
        } catch (e) { ctx.notice("India NDMA alerts unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("in-alerts-fill", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.lngLat, "<b>" + E(p.event) + " · " + E(p.severity) + "</b>" + E(p.headline) + "<div class='m'>" + E(p.area) + "<br>" + E(R.when(p.onset)) + " to " + E(R.when(p.expires)) + "<br>Source: NDMA SACHET, issued by " + E(p.sender) + "</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["in-alerts-fill", "in-alerts-line"], false); },
  });
})();
