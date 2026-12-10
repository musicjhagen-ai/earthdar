/* Regional helpers for the English-speaking-country layers (uk.js, oceania.js, asia-english.js, africa.js), plus Canada.
   Load this file BEFORE the others. Sources: Canada = Environment and Climate Change Canada (ECCC licence: commercial use allowed, attribute).
   Layers that need the Worker proxy call EarthdarRegions.api("<name>") = /api/region/<name> (see src/regions.js).
   For testing against another host set window.EARTHDAR_REGION_BASE = "http://host:port/api/region/".

   How these layers use the page (core.js layer API): modes and regions = ctx.filters (the tabs in the bottom bar, a readout for layers with no list),
   color keys = ctx.legend, a click or a list row = ctx.detail / ctx.openItem (key / value rows, the official link, the credit as a "Source" row).
   Every layer gives its items to R.list (= ctx.setItems): the core merges the lists of the layers that are on into one panel list with a section per layer. */
(function () {
  "use strict";
  const empty = () => ({ type: "FeatureCollection", features: [] });
  const QUAKE_SORTS = [["Newest", (a, b) => b.time - a.time], ["Largest", (a, b) => b.mag - a.mag]];
  const ALERT_SORTS = [["Severity", (a, b) => b.rank - a.rank || b.time - a.time], ["Newest", (a, b) => b.time - a.time]];

  const R = (window.EarthdarRegions = {
    empty,
    api: (name, qs) => (window.EARTHDAR_REGION_BASE || "/api/region/") + name + (qs || ""),
    async json(url) { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.json(); },
    async text(url) { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.text(); },
    // source + layers once; layers are plain MapLibre layer specs without "source"; credit = the source's attribution (the (i) on the map)
    ensure(map, id, layers, data, credit) {
      if (map.getSource(id)) return;
      const src = { type: "geojson", data: data || empty() };
      if (credit) src.attribution = credit;
      map.addSource(id, src);
      layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l)));
    },
    show(map, ids, on) { ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); }); },
    set(map, id, features) { const s = map.getSource(id); if (s) s.setData({ type: "FeatureCollection", features }); },
    when: (t) => { const d = new Date(t); return isNaN(d) ? "" : d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); },
    ago(t) { const m = Math.round((Date.now() - new Date(t).getTime()) / 6e4); if (!isFinite(m) || m < 0) return ""; if (m < 90) return m + " min ago"; if (m < 2880) return Math.round(m / 60) + " h ago"; return Math.round(m / 1440) + " days ago"; },
    cap: (t) => String(t || "").replace(/\b([a-z])/g, (c) => c.toUpperCase()),
    // every Point and every polygon inside a (possibly nested) GeometryCollection
    flat(g, out) {
      out = out || { points: [], polys: [] };
      if (!g) return out;
      if (g.type === "GeometryCollection") g.geometries.forEach((x) => R.flat(x, out));
      else if (g.type === "Point") out.points.push(g.coordinates);
      else if (g.type === "Polygon" || g.type === "MultiPolygon") out.polys.push(g);
      return out;
    },
    // a representative [lng, lat] of any geometry: the middle of its bounding box (a point is itself)
    center(g) {
      let w = 180, s = 90, e = -180, n = -90;
      const walk = (c) => { if (typeof c[0] === "number") { w = Math.min(w, c[0]); e = Math.max(e, c[0]); s = Math.min(s, c[1]); n = Math.max(n, c[1]); } else c.forEach(walk); };
      const f = R.flat(g);
      if (f.points.length) return f.points[0].slice(0, 2);
      f.polys.forEach((p) => walk(p.coordinates));
      return e < w ? null : [(w + e) / 2, (s + n) / 2];
    },
    // colors shared by all warning layers: the usual yellow / amber / red
    LEVEL: { info: "#4dabf7", yellow: "#f59f00", orange: "#f76707", red: "#e03131" },
    // circle paint for a point layer whose features carry a "color" property
    dot: (r) => ({ "circle-radius": r || 7, "circle-color": ["get", "color"], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 1.5 }),
    // a legend gradient with hard color steps (one cell per color), for the legend bar
    stops(cols) { const n = cols.length; return "linear-gradient(90deg," + cols.map((c, i) => c + " " + (i / n * 100) + "% " + ((i + 1) / n * 100) + "%").join(",") + ")"; },
    // the depth ramp of every quake layer (km), as a legend gradient
    DEPTH: "linear-gradient(90deg,#ffd000,#ff7a00 10%,#d1001f 43%,#6a0013)",
    depthColor: (d) => (d < 70 ? "#ffd000" : d < 300 ? "#ff7a00" : d < 700 ? "#d1001f" : "#6a0013"),

    // ONE legend for every warning layer (blue, yellow, orange, red): the same key is drawn once however many layers are on; the words of each source are in the detail
    alertLegend: () => ({ key: "alert-level", lo: "Minor", hi: "Extreme", grad: "linear-gradient(90deg,#4dabf7 0 25%,#f59f00 25% 50%,#f76707 50% 75%,#e03131 75%)" }),

    // key / value rows without the empty ones
    rows: (pairs) => pairs.filter((r) => r && r[1] !== "" && r[1] !== null && r[1] !== undefined && r[1] !== "NaN").map((r) => [r[0], String(r[1])]),
    link: (href, label) => (/^https:\/\//.test(href || "") ? { href, label: label || "Details" } : null),
    // one list item (a row in the panel list) with its detail: o = { id, lngLat, time (ms), rank (0-3), mag, badge, color, title, sub, dTitle?, dSub?, rows, link }
    item(layer, o) {
      return { id: layer + ":" + o.id, lngLat: o.lngLat, time: o.time || 0, rank: o.rank || 0, mag: o.mag || 0, badge: o.badge || "", badgeColor: o.color, title: o.title, sub: o.sub || "",
        detail: { title: o.dTitle || o.title, sub: o.dSub !== undefined ? o.dSub : o.sub || "", rows: R.rows(o.rows || []), link: o.link || null } };
    },
    // this layer's items go into the page list (the core merges the lists of the layers that are on, one section each)
    list(ctx, items, opts) { ctx.setItems(items, Object.assign({ sorts: opts && opts.quakes ? QUAKE_SORTS : ALERT_SORTS }, opts)); },
    unlist() {},   // the core drops a layer's list when the layer goes
    // a click on the map: the item opens in the panel (with a back cell to the list when it is in it); "at" = where you clicked, so a big area keeps the view
    open(ctx, item, at) {
      if (!item) return;
      if (!ctx.openItem(item.id, { move: !at })) ctx.detail(Object.assign({ lngLat: item.lngLat, key: item.id, fly: !at }, item.detail));
      if (at) ctx.mark(at);
    },
  });

  /* ---------- Canada: weather alerts (ECCC), polygons ---------- */
  const CA = "Environment and Climate Change Canada";
  // the kind of an ECCC alert from its name ("tornado warning", "snowfall warning", "heat warning" ...), for the Type tabs
  const CA_TYPES = [["wind", "Wind"], ["rain", "Rain"], ["winter", "Winter"], ["heat", "Heat"], ["storm", "Storm"], ["fog", "Fog"]];
  function caType(name) {
    const n = String(name || "").toLowerCase();
    if (/tornado|thunderstorm|funnel|waterspout|hail/.test(n)) return "storm";
    if (/snow|blizzard|winter|freezing|frost|biceb|flurr|squall|wind chill|cold/.test(n)) return "winter";
    if (/heat|humidex/.test(n)) return "heat";
    if (/fog|smoke|air quality|dust/.test(n)) return "fog";
    if (/wind|gale|storm|hurricane|tropical|surge/.test(n)) return "wind";
    if (/rain|flood|precipitation|shower|drizzle/.test(n)) return "rain";
    return "other";
  }
  Earthdar.register({
    id: "ca-alerts", cat: "hazards", label: "Canada Alerts", title: "Canada Weather Alerts", kind: "overlay", help: "Canada: weather warnings, advisories and statements (Environment and Climate Change Canada)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      R.ensure(map, "ca-alerts", [
        { id: "ca-alerts-fill", type: "fill", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.55 } },
        { id: "ca-alerts-line", type: "line", paint: { "line-color": "#000", "line-width": 1 } },
      ], null, CA);
      R.show(map, ["ca-alerts-fill", "ca-alerts-line"], true);
      s.mode = ctx.store.get("ca.alerts", "warning"); s.byId = {};
      s.legend = ctx.legend(R.alertLegend());
      s.kind = ctx.store.get("ca.alerts.type", "all");
      s.bar = ctx.filters([
        { key: "mode", label: "Show", value: s.mode, options: [["warning", "Warnings"], ["all", "All Alerts"]], onChange: (v) => { s.mode = v; ctx.store.set("ca.alerts", v); load(); } },
        { key: "type", label: "Type", value: s.kind, options: [["all", "All"]].concat(CA_TYPES.map((t) => [t[0], t[1]])), onChange: (v) => { s.kind = v; ctx.store.set("ca.alerts.type", v); load(); } },
      ]);
      async function load() {
        try {
          const d = await ctx.getJSON("https://api.weather.gc.ca/collections/weather-alerts/items?f=json&limit=1000");
          if (!ctx.isOn()) return;
          const feats = [], items = []; s.byId = {};
          d.features.filter((f) => f.geometry && f.properties.status_en !== "ended" && (s.mode === "all" || f.properties.alert_type === "warning") && (s.kind === "all" || caType(f.properties.alert_name_en) === s.kind)).forEach((f, i) => {
            const p = f.properties, c = p.risk_colour_en, color = R.LEVEL[c] || R.LEVEL.info, name = R.cap(p.alert_name_en), area = [p.feature_name_en, p.province].filter(Boolean).join(", ");
            const it = R.item("ca-alerts", { id: i, lngLat: R.center(f.geometry), time: Date.parse(p.publication_datetime), rank: { red: 3, orange: 2, yellow: 1 }[c] || 0, color, title: name, sub: area + (p.expiration_datetime ? " · until " + R.when(p.expiration_datetime) : ""),
              rows: [["Area", area], ["Level", c ? R.cap(c) : R.cap(p.alert_type)], ["Issued", R.when(p.publication_datetime)], ["Until", R.when(p.event_end_datetime || p.expiration_datetime)], ["Details", String(p.alert_text_en || "").replace(/\s+/g, " ").trim()], ["Source", CA]],
              link: R.link("https://weather.gc.ca/warnings/index_e.html", "Environment Canada") });
            if (!it.lngLat) return;
            s.byId[it.id] = it;
            feats.push({ type: "Feature", geometry: f.geometry, properties: { iid: it.id, color } }); items.push(it);
          });
          R.set(map, "ca-alerts", feats);
          R.list(ctx, items, { noun: s.mode === "all" ? "alerts" : "warnings", empty: s.mode === "all" ? "No active alerts in Canada" : "No active warnings in Canada" }); ctx.notice("");
        } catch (e) { ctx.notice("Canada alerts unavailable"); }
      }
      load(); s.refresh = setInterval(load, 180000);
      s.un = ctx.pointer("ca-alerts-fill", (e) => R.open(ctx, s.byId[e.features[0].properties.iid], e.lngLat));
    },
    off(ctx) {
      const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove();
      R.show(ctx.map, ["ca-alerts-fill", "ca-alerts-line"], false); R.unlist(ctx);
    },
  });
  // for tools/regions.test.mjs
  if (typeof module !== "undefined" && module.exports) module.exports = { caType };
})();
