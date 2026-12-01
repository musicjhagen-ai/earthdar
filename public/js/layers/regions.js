/* Regional helpers for the English-speaking-country layers (uk.js, oceania.js, asia-english.js, africa.js), plus Canada.
   Load this file BEFORE the others. Sources: Canada = Environment and Climate Change Canada (ECCC licence: commercial use allowed, attribute).
   Layers that need the Worker proxy call EarthdarRegions.api("<name>") = /api/region/<name> (see src/regions.js).
   For testing against another host set window.EARTHDAR_REGION_BASE = "http://host:port/api/region/". */
(function () {
  "use strict";
  const empty = () => ({ type: "FeatureCollection", features: [] });
  const R = (window.EarthdarRegions = {
    empty,
    api: (name, qs) => (window.EARTHDAR_REGION_BASE || "/api/region/") + name + (qs || ""),
    async json(url) { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.json(); },
    async text(url) { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.text(); },
    // source + layers once; layers are plain MapLibre layer specs without "source"
    ensure(map, id, layers, data) {
      if (map.getSource(id)) return;
      map.addSource(id, { type: "geojson", data: data || empty() });
      layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l)));
    },
    show(map, ids, on) { ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); }); },
    set(map, id, features) { const s = map.getSource(id); if (s) s.setData({ type: "FeatureCollection", features }); },
    link: (E, u, label) => (/^https:\/\//.test(u || "") ? "<a href='" + E(u) + "' target='_blank' rel='noopener'>" + (label || "Details") + "</a>" : ""),
    when: (t) => { const d = new Date(t); return isNaN(d) ? "" : d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); },
    ago(t) { const m = Math.round((Date.now() - new Date(t).getTime()) / 6e4); if (!isFinite(m) || m < 0) return ""; if (m < 90) return m + " min ago"; if (m < 2880) return Math.round(m / 60) + " h ago"; return Math.round(m / 1440) + " days ago"; },
    // every Point and every polygon inside a (possibly nested) GeometryCollection
    flat(g, out) {
      out = out || { points: [], polys: [] };
      if (!g) return out;
      if (g.type === "GeometryCollection") g.geometries.forEach((x) => R.flat(x, out));
      else if (g.type === "Point") out.points.push(g.coordinates);
      else if (g.type === "Polygon" || g.type === "MultiPolygon") out.polys.push(g);
      return out;
    },
    // colors shared by all warning layers: the usual yellow / amber / red
    LEVEL: { info: "#4dabf7", yellow: "#f59f00", orange: "#f76707", red: "#e03131" },
    // circle paint for a point layer whose features carry a "color" property
    dot: (r) => ({ "circle-radius": r || 7, "circle-color": ["get", "color"], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 1.5 }),
    // attribution line in the dock so every layer names its source
    credit(ctx, html) { const d = ctx.dock("credit"); d.innerHTML = '<div class="readout">' + html + "</div>"; return d; },
  });

  /* ---------- Canada: weather alerts (ECCC), polygons ---------- */
  Earthdar.register({
    id: "ca-alerts", cat: "hazards", label: "Canada Alerts", title: "Canada Weather Alerts", kind: "overlay", help: "Canada: weather warnings, advisories and statements (Environment and Climate Change Canada)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      R.ensure(map, "ca-alerts", [
        { id: "ca-alerts-fill", type: "fill", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.35 } },
        { id: "ca-alerts-line", type: "line", paint: { "line-color": "#000", "line-width": 1 } },
      ]);
      R.show(map, ["ca-alerts-fill", "ca-alerts-line"], true);
      s.mode = ctx.store.get("ca.alerts", "warning");
      const root = ctx.dock("mode");
      root.innerHTML = '<div class="tabs"><button data-v="warning">Warnings</button><button data-v="all">+ Advisories</button></div><div class="readout">Canada</div>';
      const out = root.querySelector(".readout");
      const marks = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === s.mode)));
      async function load() {
        try {
          const d = await ctx.getJSON("https://api.weather.gc.ca/collections/weather-alerts/items?f=json&limit=1000");
          if (!ctx.isOn()) return;
          const feats = d.features.filter((f) => f.geometry && f.properties.status_en !== "ended" && (s.mode === "all" || f.properties.alert_type === "warning")).map((f) => {
            const p = f.properties, c = p.risk_colour_en;
            return { type: "Feature", geometry: f.geometry, properties: { name: p.alert_name_en, area: p.feature_name_en, color: R.LEVEL[c] || R.LEVEL.info, level: c || p.alert_type, text: String(p.alert_text_en || "").replace(/\s+/g, " ").slice(0, 220), until: p.expiration_datetime } };
          });
          R.set(map, "ca-alerts", feats);
          out.innerHTML = "Canada · <b>" + feats.length + "</b>&nbsp;" + (s.mode === "all" ? "alerts" : "warnings"); ctx.notice("");
        } catch (e) { ctx.notice("Canada alerts unavailable"); }
      }
      root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s.mode = v; ctx.store.set("ca.alerts", v); marks(); load(); });
      marks(); load(); s.refresh = setInterval(load, 180000);
      s.un = ctx.pointer("ca-alerts-fill", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.lngLat, "<b>" + E(p.name) + "</b>" + E(p.area) + "<div class='m'>" + E(p.text) + "<br>until " + E(R.when(p.until)) + "<br>Source: Environment and Climate Change Canada</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["ca-alerts-fill", "ca-alerts-line"], false); },
  });
})();
