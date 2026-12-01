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
      s.fill = ctx.store.get("plates.fill", "0") === "1";
      const root = ctx.dock("mode");
      root.innerHTML = '<div class="tabs"><button type="button" data-v="0">Boundaries</button><button type="button" data-v="1">Plates</button></div>' +
        Object.values(EDGE).map((e) => '<div class="readout">' + swatch(e[0], true) + e[1] + "</div>").join("");
      const apply = () => { root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String((b.dataset.v === "1") === s.fill))); map.setLayoutProperty("plates-fill", "visibility", s.fill ? "visible" : "none"); };
      root.querySelector(".tabs").addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (v === undefined) return; s.fill = v === "1"; ctx.store.set("plates.fill", v); apply(); });
      show(map, ["plate-edges", "plate-hit"], true); apply();
      const [pl, ed] = await Promise.all([ctx.getJSON("/data/static/plates.json"), ctx.getJSON("/data/static/plate-edges.json")]);
      if (!ctx.isOn()) return;
      const names = {}; pl.features.forEach((f, i) => { names[f.properties.code] = f.properties.name; f.properties.i = i; });
      map.getSource("plates").setData(pl); map.getSource("plate-edges").setData(ed);
      const nm = (c) => names[c] || c;
      s.un = [
        ctx.pointer("plate-hit", (e) => {
          const p = e.features[0].properties, [a, b] = String(p.n).split("-"), t = EDGE[p.t] || EDGE.transform;
          ctx.popup(e.lngLat, "<b>" + E(t[1]) + " boundary</b>" + E(nm(a)) + " and " + E(nm(b)) + "<div class='m'>" + (p.t === "divergent" ? "moving apart" : p.t === "convergent" ? "moving together" : "sliding past") + " at about " + E(p.v) + " mm a year</div>PB2002 (Bird 2003)");
        }),
        ctx.pointer("plates-fill", (e) => { if (!s.fill || map.queryRenderedFeatures(e.point, { layers: ["plate-hit"] }).length) return; const p = e.features[0].properties; ctx.popup(e.lngLat, "<b>" + E(p.name) + " plate</b>PB2002 (Bird 2003)"); }),
      ];
    },
    off(ctx) { (ctx.state.un || []).forEach((f) => f()); show(ctx.map, ["plates-fill", "plate-edges", "plate-hit"], false); },
  });

  /* ---------- time zones with a live clock ---------- */
  const ZONE_FILL = ["#ffd8a8", "#d0ebff", "#d3f9d8", "#ffec99", "#e5dbff", "#ffdeeb"];
  function offsetMin(tz, ms) {
    const p = {};
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; });
    return Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000) / 60000);
  }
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
      const root = ctx.dock("now"); root.innerHTML = '<div class="readout">UTC&nbsp;<b>--</b></div>';
      const clock = () => { root.firstChild.innerHTML = "<span>UTC <b>" + new Date().toISOString().slice(11, 19) + "</b></span>"; };
      clock(); s.t = setInterval(() => { clock(); const c = document.querySelector(".tz-clock"); if (c) c.textContent = new Date().toLocaleTimeString([], { hour12: false, timeZone: c.dataset.tz }); }, 1000);
      const d = await ctx.getJSON("/data/static/timezones.json");
      if (!ctx.isOn()) return;
      const now = Date.now(), y = new Date().getUTCFullYear();
      d.features.forEach((f) => {
        const tz = f.properties.tzid, m = offsetMin(tz, now), a = offsetMin(tz, Date.UTC(y, 0, 1)), b = offsetMin(tz, Date.UTC(y, 6, 1));
        f.properties.off = m; f.properties.label = m === 0 ? "UTC" : utc(m).slice(3); f.properties.dst = a !== b ? 1 : 0; f.properties.c = ((Math.round(m / 30) % 5) + 5) % 5;
      });
      map.getSource("timezones").setData(d);
      s.un = ctx.pointer("tz-fill", (e) => {
        const p = e.features[0].properties, tz = p.tzid, m = offsetMin(tz, Date.now()), std = Math.min(offsetMin(tz, Date.UTC(y, 0, 1)), offsetMin(tz, Date.UTC(y, 6, 1)));
        const date = new Date().toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", timeZone: tz });
        ctx.popup(e.lngLat, "<b class='tz-clock' data-tz='" + E(tz) + "'>" + E(new Date().toLocaleTimeString([], { hour12: false, timeZone: tz })) + "</b><div class='m'>" + E(date) + " · " + E(utc(m)) +
          (Number(p.dst) ? "<br>" + (m !== std ? "summer time now" : "winter time now") : "") + "</div>Time zones: timezone-boundary-builder, © OpenStreetMap contributors");
      });
    },
    off(ctx) { clearInterval(ctx.state.t); if (ctx.state.un) ctx.state.un(); show(ctx.map, ["tz-fill", "tz-line", "tz-label"], false); },
  });

  /* ---------- land cover: ESA WorldCover 2021 with OpenStreetMap land use (VersaTiles, CC BY 4.0 / ODbL) ---------- */
  const LC = [["forest", "Forest", "#3f9d4f"], ["grassland", "Grass", "#b7d77a"], ["farmland", "Crops", "#f0e08a"], ["scrub", "Scrub", "#c9c27a"], ["heath", "Heath", "#d8b9c3"], ["bare_rock", "Bare", "#bdbdb3"], ["sand", "Sand", "#f2dfae"],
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
      const root = ctx.dock("legend");
      root.innerHTML = '<div class="tabs">' + LC.filter((c) => c[0] !== "mangrove" && c[0] !== "sand").map((c) => '<button type="button" data-k="' + c[0] + '" title="' + c[1] + '">' + swatch(c[2]) + c[1] + "</button>").join("") + "</div>";
      root.addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        const k = b.dataset.k; s.only = s.only === k ? null : k;
        const keys = s.only === "marsh" ? ["marsh", "wetland"] : s.only === "bare_rock" ? ["bare_rock", "sand"] : s.only === "water" ? ["water"] : s.only ? [s.only] : null;
        map.setFilter("landcover-fill", keys ? ["in", ["get", "kind"], ["literal", keys]] : null);
        root.querySelectorAll("button").forEach((x) => x.setAttribute("aria-selected", String(x.dataset.k === s.only)));
      });
      s.un = ctx.pointer("landcover-fill", (e) => {
        const k = e.features[0].properties.kind, c = LC.find((x) => x[0] === k || (k === "wetland" && x[0] === "marsh")) || [k, String(k).replace(/_/g, " "), "#ccc"];
        ctx.popup(e.lngLat, "<b>" + E(c[1]) + "</b><div class='m'>" + E(String(k).replace(/_/g, " ")) + "</div>ESA WorldCover 2021 with OpenStreetMap land use");
      });
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); ctx.map.setFilter("landcover-fill", null); show(ctx.map, ["landcover-fill"], false); },
  });
})();
