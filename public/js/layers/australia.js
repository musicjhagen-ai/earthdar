/* Australia, more layers (au-fires and au-quakes are in oceania.js).
   au-hotspots  Geoscience Australia DEA Hotspots: fire detections of Himawari-9 (a new look every 10 minutes) and the polar satellites, last 6 hours, 24 hours or 3 days,
                All | Medium+ | High confidence. CC BY 4.0, credit Geoscience Australia. Not for safety of life: official fire warnings are in the Australia Fires layer.
                The service has no CORS headers and holds 100,000+ points for three days, so the Worker (src/dea.js: /api/dea/hotspots) passes one filtered request through
                (newest first, at most 6,000) and the map says when it shows only the newest part.
   au-waves     Queensland Coastal Data System: observed wave height and sea temperature at about 27 buoys, readings every 30 minutes (CC BY 4.0, State of Queensland).
                Through the Worker (src/dea.js: /api/dea/waves), which cuts the 1 MB CSV down to the latest reading per site plus a 48 hour series.
   Needs regions.js loaded first (for the list and detail helpers). */
(function () {
  "use strict";
  const R = typeof window !== "undefined" ? window.EarthdarRegions : null;
  const E = typeof Earthdar !== "undefined" ? Earthdar : null;

  /* ---------- pure helpers (tested in tools/jma-dea.test.mjs) ---------- */
  /** hours between two times (ms) */
  const ageHours = (then, now) => (now - then) / 36e5;
  const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  /** a direction in degrees -> "NE" */
  const compass = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
  /** a small line chart as inline SVG from [[t, value], ...] (w x h px) */
  function spark(series, w, h) {
    if (!series || series.length < 2) return "";
    const t0 = series[0][0], t1 = series[series.length - 1][0], vs = series.map((p) => p[1]), lo = 0, hi = Math.max(0.5, Math.max.apply(null, vs));
    const pts = series.map((p) => ((p[0] - t0) / (t1 - t0 || 1) * (w - 4) + 2).toFixed(1) + "," + (h - 2 - (p[1] - lo) / (hi - lo) * (h - 4)).toFixed(1)).join(" ");
    return '<svg viewBox="0 0 ' + w + " " + h + '" width="' + w + '" height="' + h + '" role="img" aria-label="Wave height, last 48 hours"><polyline fill="none" stroke="#1971c2" stroke-width="2" points="' + pts + '"/></svg>' +
      '<div style="display:flex;justify-content:space-between;font-size:11px;opacity:.7"><span>48 h ago</span><span>max ' + hi.toFixed(1) + " m</span><span>now</span></div>";
  }
  const fmt1 = (v) => (v === null || v === undefined ? "" : (Math.round(v * 10) / 10).toFixed(1));

  /* ---------- bushfire hotspots (Himawari-9 and polar satellites) ---------- */
  const HOURS = [["6", "6 hours"], ["24", "24 hours"], ["72", "3 days"]];
  const CONF = [["all", "All"], ["50", "Medium+", { title: "Confidence 50 or more" }], ["80", "High", { title: "Confidence 80 or more" }]];
  const DEA_CREDIT = "Geoscience Australia, CC BY 4.0";
  const HOT_AGE = ["interpolate", ["linear"], ["get", "a"], 0, "#fff3b0", 0.25, "#ffc233", 0.6, "#ff6a00", 1, "#b3120a"];

  if (E && R) E.register({
    id: "au-hotspots", cat: "hazards", label: "Australia Hotspots", title: "Australia Bushfire Hotspots", kind: "points", help: "Australia: fire detections from the Himawari-9 and polar satellites, updated every 10 minutes (Geoscience Australia). Not for safety of life",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.hours = ctx.store.get("au.hot.hours", "6"); if (!HOURS.some((h) => h[0] === s.hours)) s.hours = "6";
      s.conf = ctx.store.get("au.hot.conf", "all"); if (!CONF.some((c) => c[0] === s.conf)) s.conf = "all";
      s.key = ""; s.gen = 0;
      R.ensure(map, "au-hotspots", [{ id: "au-hotspots", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, ["+", 1.2, ["*", 0.5, ["sqrt", ["coalesce", ["get", "p"], 1]]]], 6, ["+", 3, ["*", 0.9, ["sqrt", ["coalesce", ["get", "p"], 1]]]], 10, ["+", 6, ["*", 1.4, ["sqrt", ["coalesce", ["get", "p"], 1]]]]],
        "circle-color": HOT_AGE, "circle-opacity": 0.85, "circle-stroke-color": "rgba(0,0,0,0.55)", "circle-stroke-width": 0.5 } }], null, DEA_CREDIT);
      R.show(map, ["au-hotspots"], true);
      s.legend = ctx.legend({ key: "au-hot-age", lo: "Newest", hi: "Oldest", grad: "linear-gradient(90deg,#fff3b0,#ffc233 25%,#ff6a00 60%,#b3120a)" });
      s.bar = ctx.filters([
        { key: "hours", label: "How far back", value: s.hours, options: HOURS, onChange: (v) => { s.hours = v; ctx.store.set("au.hot.hours", v); load(true); } },
        { key: "conf", label: "Detection confidence", value: s.conf, options: CONF, onChange: (v) => { s.conf = v; ctx.store.set("au.hot.conf", v); load(true); } },
      ], { readout: true });
      // a zoomed-in view asks only for its own box (whole degrees, so Cloudflare's cache is shared)
      const box = () => {
        if (map.getZoom() < 5) return "";
        const b = map.getBounds();
        return [Math.floor(b.getWest()), Math.floor(b.getSouth()), Math.ceil(b.getEast()), Math.ceil(b.getNorth())].join(",");
      };
      async function load(force) {
        const bb = box(), key = s.hours + "|" + s.conf + "|" + bb;
        if (!force && key === s.key) return;
        s.key = key; const gen = ++s.gen;
        try {
          const d = await ctx.getJSON("/api/dea/hotspots?hours=" + s.hours + "&conf=" + s.conf + (bb ? "&bbox=" + bb : ""));
          if (!ctx.isOn() || gen !== s.gen) return;
          const now = Date.now(), win = Number(s.hours), feats = [];
          s.byId = {};
          (d.features || []).forEach((f, i) => {
            const p = f.properties, when = Date.parse(p.datetime), a = Math.min(1, Math.max(0, ageHours(when, now) / win));
            feats.push({ type: "Feature", geometry: f.geometry, properties: { i, a, p: p.power, c: p.confidence, t: when, sat: p.satellite, st: String(p.australian_state || "").trim() } });
          });
          R.set(map, "au-hotspots", feats);
          s.feats = feats;
          const total = d.numberMatched || feats.length, capped = total > feats.length;
          s.bar.readout(feats.length.toLocaleString("en-US") + (capped ? " of " + total.toLocaleString("en-US") : "") + " hotspots", capped ? "Only the newest are drawn; zoom in or raise the confidence to see the rest" : "");
          ctx.notice(capped ? "Newest " + feats.length.toLocaleString("en-US") + " of " + total.toLocaleString("en-US") + " shown" : "");
          const top = feats.slice().sort((x, y) => (y.properties.p || 0) - (x.properties.p || 0)).slice(0, 80).map((f) => item(f));
          R.list(ctx, top, { noun: "hotspots", empty: "No hotspots in this time", sorts: [["Strongest", (x, y) => y.mag - x.mag], ["Newest", (x, y) => y.time - x.time]] });
        } catch (e) { if (ctx.isOn() && gen === s.gen) ctx.notice("Geoscience Australia hotspots unavailable"); }
      }
      function item(f) {
        const p = f.properties, c = f.geometry.coordinates;
        return R.item("au-hotspots", { id: p.i, lngLat: c, time: p.t, mag: p.p || 0, rank: 0, badge: String(p.c), color: "#ff6a00", title: (p.st || "Australia") + " · " + (R.ago(p.t) || R.when(p.t)),
          sub: "Power " + fmt1(p.p) + " MW · " + p.sat, dTitle: "Fire hotspot", dSub: (p.st || "Australia") + " · " + (R.ago(p.t) || ""),
          rows: [["Detected", R.when(p.t)], ["Confidence", p.c + " of 100"], ["Fire power", fmt1(p.p) + " MW"], ["Satellite", p.sat], ["State", p.st], ["Location", c[1].toFixed(3) + ", " + c[0].toFixed(3)], ["Accuracy", "About 1 km"], ["Source", "Geoscience Australia DEA Hotspots"], ["Credit", DEA_CREDIT]],
          link: R.link("https://hotspots.dea.ga.gov.au/", "DEA Hotspots") });
      }
      load(true);
      s.refresh = setInterval(() => load(true), 600000);
      s.onMove = () => { clearTimeout(s.mt); s.mt = setTimeout(() => load(false), 700); };
      map.on("moveend", s.onMove);
      s.un = ctx.pointer("au-hotspots", (e) => { const f = (s.feats || [])[e.features[0].properties.i]; if (f) R.open(ctx, item(f), e.lngLat); });
    },
    off(ctx) {
      const s = ctx.state; clearInterval(s.refresh); clearTimeout(s.mt); s.gen++; if (s.onMove) ctx.map.off("moveend", s.onMove); if (s.un) s.un();
      if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["au-hotspots"], false); R.unlist(ctx); ctx.notice("");
    },
  });

  /* ---------- Queensland observed waves and sea temperature ---------- */
  const QLD_CREDIT = "Queensland Government Coastal Data System, CC BY 4.0";
  const HS_COLOR = ["interpolate", ["linear"], ["coalesce", ["get", "hs"], 0], 0, "#6ec1ff", 1, "#2f9e44", 2, "#f5c518", 3, "#ff7a00", 4, "#d1001f", 6, "#6a0013"];
  const SST_COLOR = ["interpolate", ["linear"], ["coalesce", ["get", "sst"], 20], 18, "#3b82f6", 22, "#2f9e44", 26, "#f5c518", 29, "#ff7a00", 32, "#d1001f"];
  if (E && R) E.register({
    id: "au-waves", cat: "ocean", label: "Queensland Waves", title: "Queensland Wave and Sea Temperature Buoys", kind: "points", help: "Queensland: wave height, period and sea temperature measured by about 27 buoys, every 30 minutes (Queensland Government)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.mode = ctx.store.get("au.waves", "hs"); if (s.mode !== "hs" && s.mode !== "sst") s.mode = "hs";
      s.byId = {};
      R.ensure(map, "au-waves", [
        { id: "au-waves", type: "circle", paint: { "circle-radius": 11, "circle-color": HS_COLOR, "circle-opacity": 0.92, "circle-stroke-color": "#000", "circle-stroke-width": 1.5 } },
        { id: "au-waves-label", type: "symbol", layout: { "text-field": ["get", "lab"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-allow-overlap": true, "text-ignore-placement": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } },
        { id: "au-waves-name", type: "symbol", minzoom: 6, layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1.7], "text-allow-overlap": false }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } },
      ], null, QLD_CREDIT);
      R.show(map, ["au-waves", "au-waves-label", "au-waves-name"], true);
      s.bar = ctx.filters([{ key: "mode", label: "Show", value: s.mode, options: [["hs", "Wave Height"], ["sst", "Sea Temperature"]], onChange: (v) => { s.mode = v; ctx.store.set("au.waves", v); paint(); } }], { readout: true });
      function paint() {
        map.setPaintProperty("au-waves", "circle-color", s.mode === "hs" ? HS_COLOR : SST_COLOR);
        map.setLayoutProperty("au-waves-label", "text-field", ["get", s.mode === "hs" ? "lab" : "labt"]);
        if (s.leg) s.leg.remove();
        s.leg = s.mode === "hs" ? ctx.legend({ key: "au-wave-hs", lo: "0 m", hi: "6 m", grad: "linear-gradient(90deg,#6ec1ff,#2f9e44 17%,#f5c518 33%,#ff7a00 50%,#d1001f 67%,#6a0013)" })
          : ctx.legend({ key: "au-wave-sst", lo: "18 °C", hi: "32 °C", grad: "linear-gradient(90deg,#3b82f6,#2f9e44 29%,#f5c518 57%,#ff7a00 79%,#d1001f)" });
      }
      async function load() {
        try {
          const d = await ctx.getJSON("/api/dea/waves");
          if (!ctx.isOn()) return;
          const feats = [], list = []; s.byId = {};
          (d.sites || []).forEach((w) => {
            const when = w.t * 1000, dir = w.dir === null || w.dir === undefined ? "" : compass(w.dir) + " (" + Math.round(w.dir) + "°)";
            const it = R.item("au-waves", { id: w.id || w.name, lngLat: [w.lon, w.lat], time: when, mag: w.hs || 0, rank: 0, badge: w.hs === null ? "?" : fmt1(w.hs), color: "#2f9e44", title: w.name,
              sub: [w.hs === null ? "" : fmt1(w.hs) + " m", w.tp === null ? "" : fmt1(w.tp) + " s", w.sst === null ? "" : fmt1(w.sst) + " °C"].filter(Boolean).join(" · "), dTitle: w.name, dSub: R.ago(when),
              rows: [["Wave height", w.hs === null ? "" : fmt1(w.hs) + " m"], ["Highest wave", w.hmax === null ? "" : fmt1(w.hmax) + " m"], ["Wave period", w.tp === null ? "" : fmt1(w.tp) + " s"], ["Wave direction", dir],
                ["Sea temperature", w.sst === null ? "" : fmt1(w.sst) + " °C"], ["Reading", R.when(when)], ["Source", "Queensland Government"], ["Credit", QLD_CREDIT]],
              link: R.link("https://www.qld.gov.au/environment/coasts-waterways/beach/monitoring", "Queensland Coastal Data") });
            it.detail.body = spark(w.series, 240, 56);
            s.byId[it.id] = it; list.push(it);
            feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [w.lon, w.lat] }, properties: { iid: it.id, name: w.name, hs: w.hs, sst: w.sst, lab: w.hs === null ? "" : fmt1(w.hs), labt: w.sst === null ? "" : String(Math.round(w.sst)) } });
          });
          R.set(map, "au-waves", feats);
          R.list(ctx, list, { noun: "buoys", empty: "No buoy readings", sorts: [["Highest waves", (a, b) => b.mag - a.mag], ["Name", (a, b) => a.title.localeCompare(b.title)]] });
          s.bar.readout(d.updated ? "Latest " + R.when(Date.parse(d.updated)) : "");
          const age = (Date.now() - Date.parse(d.updated)) / 36e5;
          ctx.notice(isFinite(age) && age > 6 ? "Newest reading " + R.when(Date.parse(d.updated)) : "");
        } catch (e) { if (ctx.isOn()) ctx.notice("Queensland wave data unavailable"); }
      }
      paint(); load(); s.refresh = setInterval(load, 900000);
      s.un = ctx.pointer("au-waves", (e) => R.open(ctx, s.byId[e.features[0].properties.iid]));
    },
    off(ctx) {
      const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.bar) s.bar.remove(); if (s.leg) s.leg.remove();
      R.show(ctx.map, ["au-waves", "au-waves-label", "au-waves-name"], false); R.unlist(ctx); ctx.notice("");
    },
  });

  // for tools/jma-dea.test.mjs
  if (typeof module !== "undefined" && module.exports) module.exports = { ageHours, compass, spark };
})();
