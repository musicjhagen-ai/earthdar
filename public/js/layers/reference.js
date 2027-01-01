/* Earth reference layers: tectonic plates (PB2002, Bird 2003, ODC-BY), time zones (timezone-boundary-builder, ODbL) with a live clock, land cover (ESA WorldCover 2021 via VersaTiles, CC BY 4.0).
   Plates and time zones are small static files in /data/static/ (see pipeline/static/). */
(function () {
  "use strict";
  const empty = () => ({ type: "FeatureCollection", features: [] });
  const pad = (n) => String(n).padStart(2, "0");
  function ensure(map, id, layers, before, extra) {
    if (map.getSource(id)) return;
    map.addSource(id, Object.assign({ type: "geojson", data: empty() }, extra || {}));
    layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l), before));
  }
  function show(map, ids, on) { ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); }); }
  const swatch = (c, line) => '<i style="flex:none;display:inline-block;width:' + (line ? 18 : 12) + "px;height:" + (line ? 4 : 12) + "px;margin-right:6px;vertical-align:middle;border:" + (line ? 0 : "1px solid #000") + ";background:" + c + '"></i>';

  /* ---------- tectonic plates ---------- */
  const EDGE = { divergent: ["#1c7ed6", "Divergent"], convergent: ["#e03131", "Convergent"], transform: ["#2f9e44", "Transform"] };
  const PLATE_FILL = ["#ffd8a8", "#d0ebff", "#d3f9d8", "#ffec99", "#e5dbff", "#ffdeeb", "#c5f6fa", "#ffe8cc"];
  Earthdar.register({
    id: "plates", cat: "earth", label: "Tectonic Plates", title: "Tectonic Plates and Plate Boundaries", kind: "overlay", help: "The 52 tectonic plates and where they spread, collide and slide (PB2002, Bird 2003)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc, attr = 'Plates: PB2002 (Bird 2003), <a href="https://github.com/fraxen/tectonicplates" target="_blank" rel="noopener">Hugo Ahlenius, Nordpil and Peter Bird</a> (ODC-BY)';
      ensure(map, "plates", [{ id: "plates-fill", type: "fill", paint: { "fill-color": ["match", ["%", ["get", "i"], 8], 0, PLATE_FILL[0], 1, PLATE_FILL[1], 2, PLATE_FILL[2], 3, PLATE_FILL[3], 4, PLATE_FILL[4], 5, PLATE_FILL[5], 6, PLATE_FILL[6], PLATE_FILL[7]], "fill-opacity": 0.45 } }], ctx.firstSymbol(), { attribution: attr });
      ensure(map, "plate-edges", [
        { id: "plate-hit", type: "line", paint: { "line-width": 14, "line-opacity": 0 } },
        { id: "plate-edges", type: "line", layout: { "line-cap": "round" }, paint: { "line-width": ["interpolate", ["linear"], ["zoom"], 1, 1.8, 6, 4], "line-color": ["match", ["get", "t"], "divergent", EDGE.divergent[0], "convergent", EDGE.convergent[0], EDGE.transform[0]] } },
      ], undefined, { attribution: attr });
      if (!map.getLayer("plates-name")) map.addLayer({ id: "plates-name", type: "symbol", source: "plates", maxzoom: 5, layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 1, 9, 4, 13], "text-max-width": 7, "text-optional": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } });
      s.fill = ctx.store.get("plates.fill", "0") === "1";
      const apply = () => { map.setLayoutProperty("plates-fill", "visibility", s.fill ? "visible" : "none"); };
      const edgeFilter = (v) => { const f = v === "all" ? null : ["==", ["get", "t"], v]; map.setFilter("plate-edges", f); map.setFilter("plate-hit", f); };
      s.bar = ctx.filters([
        { key: "mode", label: "Show", value: s.fill ? "1" : "0", options: [["0", "Boundaries"], ["1", "Plates"]], onChange: (v) => { s.fill = v === "1"; ctx.store.set("plates.fill", v); apply(); } },
        { key: "edge", label: "Boundary type", value: "all", options: [["all", "All"]].concat(Object.keys(EDGE).map((k) => [k, EDGE[k][1], { color: EDGE[k][0] }])), onChange: edgeFilter },
      ]);
      show(map, ["plate-edges", "plate-hit", "plates-name"], true); apply();
      const [pl, ed] = await Promise.all([ctx.getJSON("/data/static/plates.json"), ctx.getJSON("/data/static/plate-edges.json")]);
      if (!ctx.isOn()) return;
      const names = {}; pl.features.forEach((f, i) => { names[f.properties.code] = f.properties.name; f.properties.i = i; });
      map.getSource("plates").setData(pl); map.getSource("plate-edges").setData(ed);
      const nm = (c) => names[c] || c;
      s.un = [
        ctx.pointer("plate-hit", (e) => {
          const p = e.features[0].properties, [a, b] = String(p.n).split(/[-\\/]/), t = EDGE[p.t] || EDGE.transform;
          ctx.detail({ lngLat: [e.lngLat.lng, e.lngLat.lat], fly: false, title: t[1] + " boundary", sub: nm(a) + " and " + nm(b), rows: [["Motion", p.t === "divergent" ? "Moving apart" : p.t === "convergent" ? "Moving together" : "Sliding past"], ["Rate", "about " + p.v + " mm a year"], ["Source", "PB2002 (Bird 2003)"]] });
        }),
        ctx.pointer("plates-fill", (e) => { if (!s.fill || map.queryRenderedFeatures(e.point, { layers: ["plate-hit"] }).length) return; const p = e.features[0].properties; ctx.detail({ lngLat: [e.lngLat.lng, e.lngLat.lat], fly: false, title: p.name + " plate", sub: p.code, rows: [["Source", "PB2002 (Bird 2003)"]] }); }),
      ];
    },
    off(ctx) { (ctx.state.un || []).forEach((f) => f()); if (ctx.state.bar) ctx.state.bar.remove(); ctx.map.setFilter("plate-edges", null); ctx.map.setFilter("plate-hit", null); show(ctx.map, ["plates-fill", "plate-edges", "plate-hit", "plates-name"], false); },
  });

  /* ---------- time zones with a live clock ---------- */
  const ZONE_FILL = ["#ffd8a8", "#d0ebff", "#d3f9d8", "#ffec99", "#e5dbff", "#ffdeeb"];
  function offsetMin(tz, ms) {
    const p = {};
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; });
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000) / 60000);
  }
  // Zones are the "now" set of timezone-boundary-builder 2026f: places that share their clock from now on share one zone (Vancouver is in America/Phoenix, Winnipeg in America/Lima, Rabat in
  // Africa/Abidjan: British Columbia, Alberta, Manitoba and Morocco stopped changing their clocks in 2026). Cuba stays on UTC-4 until 2027-11-07 (tz database 2026f), which browsers with
  // older time zone data do not know yet, so it is read from Caracas until then.
  const live = (tz) => (tz === "America/Havana" && Date.now() < Date.UTC(2027, 10, 7, 5) ? "America/Caracas" : tz);
  const utc = (m) => { const a = Math.abs(m); return "UTC" + (m < 0 ? "-" : "+") + Math.floor(a / 60) + (a % 60 ? ":" + pad(a % 60) : ""); };
  Earthdar.register({
    id: "timezones", cat: "earth", label: "Time Zones", title: "World Time Zones with Live Clocks", kind: "overlay", help: "Time zones with their UTC offset; click a zone for its clock (timezone-boundary-builder, ODbL)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      ensure(map, "timezones", [
        { id: "tz-fill", type: "fill", paint: { "fill-color": ["match", ["get", "c"], 0, ZONE_FILL[0], 1, ZONE_FILL[1], 2, ZONE_FILL[2], 3, ZONE_FILL[3], 4, ZONE_FILL[4], ZONE_FILL[5]], "fill-opacity": 0.55 } },
        { id: "tz-line", type: "line", paint: { "line-color": "#000", "line-width": 0.9, "line-opacity": 0.7 } },
        { id: "tz-label", type: "symbol", minzoom: 1, layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": false }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } },
      ], ctx.firstSymbol(), { attribution: "Time zones: timezone-boundary-builder, © OpenStreetMap contributors (ODbL)" });
      show(map, ["tz-fill", "tz-line", "tz-label"], true);
      const bar = ctx.filters([{ key: "dst", label: "Daylight saving time", value: "all", options: [["all", "All zones"], ["1", "Observes DST", { title: "Zones whose clocks change in summer" }]], onChange: (v) => { const f = v === "all" ? null : ["==", ["get", "dst"], 1]; ["tz-fill", "tz-line", "tz-label"].forEach((l) => map.setFilter(l, f)); } }], { readout: true }); s.bar = bar;
      const clock = () => { bar.readout("UTC&nbsp;<b>" + new Date().toISOString().slice(11, 19) + "</b>"); };
      clock(); s.t = setInterval(() => { clock(); const c = document.querySelector(".tz-clock"); if (c) c.textContent = new Date().toLocaleTimeString([], { hour12: false, timeZone: c.dataset.tz }); }, 1000);
      const d = await ctx.getJSON("/data/static/timezones.json");
      if (!ctx.isOn()) return;
      const now = Date.now(), y = new Date().getUTCFullYear();
      d.features.forEach((f) => {
        const tz = live(f.properties.tzid), m = offsetMin(tz, now), a = offsetMin(tz, Date.UTC(y, 0, 1)), b = offsetMin(tz, Date.UTC(y, 6, 1));
        f.properties.off = m; f.properties.label = m === 0 ? "UTC" : utc(m).slice(3); f.properties.dst = a !== b ? 1 : 0; f.properties.c = ((Math.round(m / 30) % 5) + 5) % 5;
      });
      map.getSource("timezones").setData(d);
      s.un = ctx.pointer("tz-fill", (e) => {
        const p = e.features[0].properties, tz = live(p.tzid), m = offsetMin(tz, Date.now()), std = Math.min(offsetMin(tz, Date.UTC(y, 0, 1)), offsetMin(tz, Date.UTC(y, 6, 1)));
        const date = new Date().toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", timeZone: tz });
        const rows = [["Date", date]].concat(p.tzid.startsWith("Etc/") ? [] : [["Same as", p.tzid.split("/").pop().replace(/_/g, " ")]], Number(p.dst) ? [["Clocks", m !== std ? "Summer time" : "Winter time"]] : []);
        ctx.panel.open({ title: m === 0 ? "UTC" : utc(m), lngLat: [e.lngLat.lng, e.lngLat.lat],
          body: '<div class="sect"><div class="now"><b class="tz-clock" data-tz="' + E(tz) + '">' + E(new Date().toLocaleTimeString([], { hour12: false, timeZone: tz })) + "</b></div>" + '<dl class="kv">' + rows.map((r) => "<dt>" + E(r[0]) + "</dt><dd>" + E(r[1]) + "</dd>").join("") + "</dl></div>" });
      });
    },
    off(ctx) { clearInterval(ctx.state.t); if (ctx.state.un) ctx.state.un(); if (ctx.state.bar) ctx.state.bar.remove(); ["tz-fill", "tz-line", "tz-label"].forEach((l) => { if (ctx.map.getLayer(l)) ctx.map.setFilter(l, null); }); show(ctx.map, ["tz-fill", "tz-line", "tz-label"], false); },
  });

  /* ---------- land cover: ESA WorldCover 2021 with OpenStreetMap land use (VersaTiles, CC BY 4.0 / ODbL) ---------- */
  const LC = [["forest", "Forest", "#3f9d4f"], ["grassland", "Grass", "#b7d77a"], ["farmland", "Crops", "#f0e08a"], ["scrub", "Scrub", "#c9c27a"], ["heath", "Shrub and heath", "#d8b9c3"], ["bare_rock", "Bare", "#bdbdb3"], ["sand", "Sand", "#f2dfae"],
    ["glacier", "Ice", "#f4fbff"], ["marsh", "Wetland", "#6cc7b5"], ["mangrove", "Mangrove", "#1f7a5a"], ["water", "Water", "#7fb6e8"], ["residential", "Built-up", "#e07b6e"]];
  const lcColor = ["match", ["get", "kind"]].concat(LC.flatMap((c) => [c[0], c[2]]), ["wetland", "#6cc7b5", "#ccc"]);
  Earthdar.register({
    id: "landcover", cat: "earth", label: "Land Cover", title: "Land Cover: Forest, Crops, Grass and Cities", kind: "overlay", help: "What covers the land: forest, grass, crops, bare ground, snow, water and cities (ESA WorldCover 2021)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      if (!map.getSource("landcover")) {
        map.addSource("landcover", { type: "vector", tiles: ["https://tiles.versatiles.org/tiles/landcover-vector/{z}/{x}/{y}"], minzoom: 0, maxzoom: 10,
          attribution: '© <a href="https://esa-worldcover.org/en/data-access" target="_blank" rel="noopener">ESA WorldCover 2021</a> (CC BY 4.0), © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a>' });
        map.addLayer({ id: "landcover-fill", type: "fill", source: "landcover", "source-layer": "landcover", paint: { "fill-color": lcColor, "fill-opacity": 0.8, "fill-antialias": false } }, ctx.firstSymbol());
      }
      show(map, ["landcover-fill"], true);
      s.only = null;
      const shown = LC.filter((c) => c[0] !== "mangrove" && c[0] !== "sand");
      s.bar = ctx.filters([{ key: "cover", label: "Type", value: "all", options: [["all", "All"]].concat(shown.map((c) => [c[0], c[1], { color: c[2] }])), onChange: (v) => {
        s.only = v === "all" ? null : v;
        const keys = s.only === "marsh" ? ["marsh", "wetland"] : s.only === "bare_rock" ? ["bare_rock", "sand"] : s.only === "water" ? ["water"] : s.only ? [s.only] : null;
        map.setFilter("landcover-fill", keys ? ["in", ["get", "kind"], ["literal", keys]] : null);
      } }]);
      s.un = ctx.pointer("landcover-fill", (e) => {
        const k = e.features[0].properties.kind, c = LC.find((x) => x[0] === k || (k === "wetland" && x[0] === "marsh")) || [k, String(k).replace(/_/g, " "), "#ccc"];
        ctx.detail({ lngLat: [e.lngLat.lng, e.lngLat.lat], fly: false, title: c[1], sub: String(k).replace(/_/g, " "), rows: [["Source", "ESA WorldCover 2021, OpenStreetMap land use"]] });
      });
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); if (ctx.state.bar) ctx.state.bar.remove(); ctx.map.setFilter("landcover-fill", null); show(ctx.map, ["landcover-fill"], false); },
  });
})();
