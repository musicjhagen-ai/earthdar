/* English-speaking Asia.
   sg-rain   Singapore: NEA rain gauges (5 minute totals) and the 2-hour forecast by area (data.gov.sg, Singapore Open Data Licence v1.0)
   sg-air    Singapore: PSI and PM2.5 by region (NEA via data.gov.sg)
   hk-rain   Hong Kong: Observatory rainfall nowcast, 1 km grid, next 2 hours (Worker: /api/region/hk-rain)
   in-alerts India: NDMA SACHET disaster alerts with polygons, mostly IMD weather warnings (Worker: /api/region/in-alerts)
   Rain and air layers: the modes are tabs in the bar with a readout, a click = the detail in the panel (source as a row). India: items in the panel list.
   Needs regions.js loaded first. */
(function () {
  "use strict";
  const R = window.EarthdarRegions;
  const SG = "https://api-open.data.gov.sg/v2/real-time/api/";
  const SG_CREDIT = "National Environment Agency via data.gov.sg, Singapore Open Data Licence v1.0";
  const SG_LINK = R.link("https://www.weather.gov.sg/", "Weather.gov.sg");

  // one color ramp for every rain layer: mm of rain
  const RAIN = ["interpolate", ["linear"], ["get", "mm"], 0, "#9fb4c4", 0.2, "#74c0fc", 1, "#1c7ed6", 4, "#7048e8", 10, "#c2255c", 25, "#7d0b7d"];
  const RAIN_LEGEND = { lo: "0 mm", hi: "25 mm", grad: "linear-gradient(90deg,#9fb4c4,#74c0fc 1%,#1c7ed6 4%,#7048e8 16%,#c2255c 40%,#7d0b7d)" };

  /* ---------- Singapore: rain gauges and 2-hour forecast ---------- */
  const fcColor = (t) => (/thunder/i.test(t) ? "#7048e8" : /heavy|moderate/i.test(t) ? "#1c7ed6" : /rain|shower/i.test(t) ? "#74c0fc" : /cloudy|overcast|hazy/i.test(t) ? "#adb5bd" : /fair|sunny/i.test(t) ? "#ffe066" : "#dee2e6");
  const FC_LEGEND = { lo: "Fair", hi: "Thunder", grad: R.stops(["#ffe066", "#adb5bd", "#74c0fc", "#1c7ed6", "#7048e8"]) };
  Earthdar.register({
    id: "sg-rain", cat: "weather", label: "Singapore Rain", title: "Singapore Rain Gauges and Forecast", kind: "points", help: "Singapore: rain gauges (last 5 minutes) and the 2-hour forecast by area (National Environment Agency)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.mode = ctx.store.get("sg.rain", "gauge");
      R.ensure(map, "sg-rain", [{ id: "sg-rain", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, ["case", ["==", ["get", "kind"], "fc"], 9, 5], 12, ["case", ["==", ["get", "kind"], "fc"], 20, 12]],
        "circle-color": ["case", ["==", ["get", "kind"], "fc"], ["get", "color"], RAIN], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 1.5 } }], null, "National Environment Agency, Singapore (data.gov.sg)");
      R.show(map, ["sg-rain"], true);
      s.legend = ctx.legend(Object.assign({ key: "sg-rain" }, s.mode === "gauge" ? RAIN_LEGEND : FC_LEGEND));
      s.bar = ctx.filters([{ key: "mode", label: "Show", value: s.mode, options: [["gauge", "Gauges"], ["fc", "2-Hour Forecast"]], onChange: (v) => { s.mode = v; ctx.store.set("sg.rain", v); s.bar.readout(""); s.legend.update(v === "gauge" ? RAIN_LEGEND : FC_LEGEND); load(); } }], { readout: true });
      async function load() {
        const mode = s.mode;
        try {
          let feats = [], text = "";
          if (mode === "gauge") {
            const j = (await ctx.getJSON(SG + "rainfall")).data, val = {};
            ((j.readings[0] && j.readings[0].data) || []).forEach((r) => { val[r.stationId] = r.value; });
            feats = j.stations.filter((st) => val[st.id] !== undefined).map((st) => ({ type: "Feature", geometry: { type: "Point", coordinates: [st.location.longitude, st.location.latitude] }, properties: { kind: "gauge", name: st.name, mm: val[st.id], time: j.readings[0].timestamp } }));
            text = "<b>" + feats.filter((f) => f.properties.mm > 0).length + "</b>&nbsp;of " + feats.length + " gauges wet";
          } else {
            const j = (await ctx.getJSON(SG + "two-hr-forecast")).data, it = j.items[0], loc = {};
            j.area_metadata.forEach((a) => { loc[a.name] = a.label_location; });
            feats = it.forecasts.filter((f) => loc[f.area]).map((f) => ({ type: "Feature", geometry: { type: "Point", coordinates: [loc[f.area].longitude, loc[f.area].latitude] }, properties: { kind: "fc", name: f.area, fc: f.forecast, color: fcColor(f.forecast), valid: it.valid_period.text } }));
            text = E(it.valid_period.text);
          }
          if (!ctx.isOn() || mode !== s.mode) return;
          R.set(map, "sg-rain", feats); s.bar.readout(text); ctx.notice("");
        } catch (e) { ctx.notice("Singapore NEA data unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("sg-rain", (e) => {
        const p = e.features[0].properties, at = e.features[0].geometry.coordinates;
        ctx.detail(p.kind === "fc"
          ? { lngLat: at, title: p.name, sub: "2-hour forecast", rows: R.rows([["Forecast", p.fc], ["Valid", p.valid], ["Source", "National Environment Agency, Singapore"], ["Credit", SG_CREDIT]]), link: SG_LINK }
          : { lngLat: at, title: p.name, sub: "Rain gauge", rows: R.rows([["Last 5 minutes", Number(p.mm).toFixed(1) + " mm"], ["Reading", R.when(p.time)], ["Source", "National Environment Agency, Singapore"], ["Credit", SG_CREDIT]]), link: SG_LINK });
      });
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["sg-rain"], false); },
  });

  /* ---------- Singapore: air quality ---------- */
  const AIRC = ["#2f9e44", "#f59f00", "#f76707", "#e03131", "#7d0b7d"];
  const PSI = ["step", ["get", "v"], AIRC[0], 51, AIRC[1], 101, AIRC[2], 201, AIRC[3], 301, AIRC[4]];
  const PM = ["step", ["get", "v"], AIRC[0], 13, AIRC[1], 56, AIRC[2], 151, AIRC[3], 251, AIRC[4]];   // PM2.5 24-hour bands used by NEA
  const PSI_BANDS = [[51, "Good"], [101, "Moderate"], [201, "Unhealthy"], [301, "Very unhealthy"], [1e9, "Hazardous"]];
  const PM_BANDS = [[13, "Band I (normal)"], [56, "Band II (elevated)"], [151, "Band III (high)"], [251, "Band IV (very high)"], [1e9, "Band V (critical)"]];
  const band = (list, v) => (list.find((b) => v < b[0]) || list[list.length - 1])[1];
  const AIR_LEGEND = { psi: { lo: "Good", hi: "Hazardous", grad: R.stops(AIRC) }, pm25: { lo: "Normal", hi: "Critical", grad: R.stops(AIRC) } };
  Earthdar.register({
    id: "sg-air", cat: "air", label: "Singapore Air", title: "Singapore Air Quality", kind: "points", help: "Singapore: PSI and PM2.5 by region (National Environment Agency)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.mode = ctx.store.get("sg.air", "psi");
      R.ensure(map, "sg-air", [
        { id: "sg-air", type: "circle", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 8, 16, 12, 30], "circle-color": ["case", ["==", ["get", "mode"], "psi"], PSI, PM], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
        { id: "sg-air-val", type: "symbol", layout: { "text-field": ["to-string", ["get", "v"]], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-allow-overlap": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } },
      ], null, "National Environment Agency, Singapore (data.gov.sg)");
      R.show(map, ["sg-air", "sg-air-val"], true);
      s.legend = ctx.legend(Object.assign({ key: "sg-air" }, AIR_LEGEND[s.mode]));
      s.bar = ctx.filters([{ key: "mode", label: "Show", value: s.mode, options: [["psi", "PSI"], ["pm25", "PM2.5"]], onChange: (v) => { s.mode = v; ctx.store.set("sg.air", v); s.bar.readout(""); s.legend.update(AIR_LEGEND[v]); load(); } }], { readout: true });
      async function load() {
        const mode = s.mode;
        try {
          const j = (await ctx.getJSON(SG + "psi")).data, it = j.items[0], key = mode === "psi" ? "psi_twenty_four_hourly" : "pm25_twenty_four_hourly", r = it.readings[key], loc = {};
          j.regionMetadata.forEach((m) => { loc[m.name] = m.labelLocation; });
          if (!ctx.isOn() || mode !== s.mode) return;
          const feats = Object.keys(r).filter((k) => loc[k]).map((k) => ({ type: "Feature", geometry: { type: "Point", coordinates: [loc[k].longitude, loc[k].latitude] }, properties: { mode, region: k, v: r[k], time: it.updatedTimestamp } }));
          R.set(map, "sg-air", feats);
          s.bar.readout(mode === "psi" ? "24-hour PSI" : "24-hour PM2.5 µg/m³"); ctx.notice("");
        } catch (e) { ctx.notice("Singapore NEA data unavailable"); }
      }
      load(); s.refresh = setInterval(load, 600000);
      s.un = ctx.pointer("sg-air", (e) => {
        const p = e.features[0].properties, v = Number(p.v), name = p.region[0].toUpperCase() + p.region.slice(1) + " Singapore";
        ctx.detail({ lngLat: e.features[0].geometry.coordinates, title: name, sub: p.mode === "psi" ? "24-hour PSI" : "24-hour PM2.5",
          rows: R.rows([[p.mode === "psi" ? "PSI" : "PM2.5", p.mode === "psi" ? v : v + " µg/m³"], ["Band", band(p.mode === "psi" ? PSI_BANDS : PM_BANDS, v)], ["Updated", R.when(p.time)], ["Source", "National Environment Agency, Singapore"], ["Credit", SG_CREDIT]]), link: R.link("https://www.haze.gov.sg/", "Haze.gov.sg") });
      });
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["sg-air", "sg-air-val"], false); },
  });

  /* ---------- Hong Kong: rainfall nowcast ---------- */
  const HKO = "Hong Kong Observatory";
  const hm = (t) => String(t).slice(8, 10) + ":" + String(t).slice(10, 12);
  Earthdar.register({
    id: "hk-rain", cat: "weather", label: "Hong Kong Rain", title: "Hong Kong Rain Forecast", kind: "points", help: "Hong Kong and the Pearl River Delta: rain expected in the next 2 hours, 1 km grid (Hong Kong Observatory)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.w = Number(ctx.store.get("hk.w", "3"));
      R.ensure(map, "hk-rain", [{ id: "hk-rain", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 2, 9, 5, 11, 14], "circle-color": RAIN, "circle-opacity": 0.75 } }], null, HKO);
      R.show(map, ["hk-rain"], true);
      s.legend = ctx.legend(Object.assign({ key: "hk-rain" }, RAIN_LEGEND));
      s.bar = ctx.filters([{ key: "w", label: "Rain expected within", value: String(s.w), options: [["0", "30 Min"], ["1", "1 Hour"], ["2", "1.5 Hours"], ["3", "2 Hours"]], onChange: (v) => { s.w = Number(v); ctx.store.set("hk.w", v); draw(); } }], { readout: true });
      s.bar.readout("Loading");
      function draw() {
        const w = s.data && s.data.windows[s.w]; if (!w) return;
        R.set(map, "hk-rain", w.cells.map((c) => ({ type: "Feature", geometry: { type: "Point", coordinates: [c[1], c[0]] }, properties: { mm: c[2], end: w.end } })));
        s.bar.readout(w.cells.length ? "<b>" + w.cells.length.toLocaleString() + "</b>&nbsp;wet km² · " + hm(s.data.time) + " to " + hm(w.end) + " HKT" : "No rain expected by " + hm(w.end) + " HKT");
      }
      async function load() {
        try { s.data = await R.json(R.api("hk-rain")); if (!ctx.isOn()) return; draw(); ctx.notice(""); } catch (e) { s.bar.readout("--"); ctx.notice("Hong Kong Observatory data unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("hk-rain", (e) => {
        const p = e.features[0].properties;
        ctx.detail({ lngLat: e.features[0].geometry.coordinates, title: Number(p.mm).toFixed(1) + " mm", sub: "Rain expected by " + hm(p.end) + " HKT", rows: R.rows([["Rain", Number(p.mm).toFixed(1) + " mm"], ["By", hm(p.end) + " HKT"], ["Grid", "1 km"], ["Source", HKO]]), link: R.link("https://www.hko.gov.hk/en/index.html", HKO) });
      });
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["hk-rain"], false); },
  });

  /* ---------- India: NDMA SACHET alerts ---------- */
  const INC = { Extreme: "#e03131", Severe: "#f76707", Moderate: "#f59f00", Minor: "#4dabf7", Unknown: "#4dabf7" };
  Earthdar.register({
    id: "in-alerts", cat: "hazards", label: "India Alerts", title: "India Weather and Disaster Alerts", kind: "overlay", help: "India: disaster and weather alerts (NDMA SACHET, IMD and state agencies)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.byId = {};
      R.ensure(map, "in-alerts", [
        { id: "in-alerts-fill", type: "fill", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.55 } },
        { id: "in-alerts-line", type: "line", paint: { "line-color": "#000", "line-width": 1 } },
      ], null, "NDMA SACHET (IMD and state agencies)");
      R.show(map, ["in-alerts-fill", "in-alerts-line"], true);
      s.legend = ctx.legend(R.alertLegend());
      async function load() {
        try {
          const d = await R.json(R.api("in-alerts"));
          if (!ctx.isOn()) return;
          const list = []; s.byId = {};
          d.features.forEach((f, k) => {
            const p = f.properties, c = R.center(f.geometry); if (!c) return;
            const sevName = p.severity || { red: "Severe", orange: "Severe", yellow: "Moderate" }[String(p.severity_color || "").toLowerCase()] || "";   // the new SACHET detail feed names the color, not the CAP severity
            const color = INC[sevName] || INC.Unknown; p.event = p.event || p.disaster_type; p.area = p.area || p.area_description;
            const it = R.item("in-alerts", { id: p.id || k, lngLat: c, time: Date.parse(p.sent), rank: { Extreme: 3, Severe: 2, Moderate: 1 }[sevName] || 0, color, title: p.event, sub: [sevName, p.area].filter(Boolean).join(" · "),
              dTitle: p.event, dSub: [sevName, p.sender].filter(Boolean).join(" · "),
              rows: [["Area", p.area], ["Severity", sevName], ["Urgency", p.urgency], ["From", R.when(p.onset)], ["Until", R.when(p.expires)], ["Details", [p.headline, p.description].filter(Boolean).join(" ")], ["Action", p.instruction], ["Source", "NDMA SACHET, issued by " + (p.sender || "the state agency")]],
              link: R.link("https://sachet.ndma.gov.in/", "NDMA SACHET") });
            s.byId[it.id] = it; list.push(it);
            f.properties = { iid: it.id, color };
          });
          R.set(map, "in-alerts", d.features.filter((f) => f.properties.iid));
          R.list(ctx, list, { noun: "alerts", empty: "No active alerts in India right now" }); ctx.notice("");
        } catch (e) { ctx.notice("India NDMA alerts unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("in-alerts-fill", (e) => R.open(ctx, s.byId[e.features[0].properties.iid], e.lngLat));
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["in-alerts-fill", "in-alerts-line"], false); R.unlist(ctx); },
  });
})();
