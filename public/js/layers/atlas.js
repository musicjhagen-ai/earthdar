/* Atlas layers: countries of the world, continents and oceans, US states and capitals, India states. Data: Natural Earth (public domain), small static files in /data/static/
   (atlas-countries.json, atlas-us-states.json, atlas-india-states.json), built by pipeline/static/build-atlas.mjs. Population of the states: 2020 US census. No live feed. */
(function () {
  "use strict";
  const E = window.Earthdar;
  if (!E) return;
  const NE = '<a href="https://www.naturalearthdata.com" target="_blank" rel="noopener">Natural Earth</a> (public domain)';
  const FILL = ["#ffd8a8", "#d0ebff", "#d3f9d8", "#ffec99", "#e5dbff", "#ffdeeb", "#c5f6fa", "#e9ecef"];
  const nf = (n) => Math.round(n).toLocaleString();
  const sqmi = (km) => nf(km * 0.386102) + " sq mi (" + nf(km) + " km²)";
  const ft = (m) => nf(m) + " m (" + nf(m * 3.28084) + " ft)";
  const colorExpr = ["match", ["get", "c"]].concat(FILL.slice(0, 7).flatMap((c, i) => [i, c]), FILL[7]);
  const hoverOp = ["case", ["boolean", ["feature-state", "hover"], false], 0.95, 0.72];
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  function ensure(map, id, layers, before, extra) {
    if (map.getSource(id)) return;
    map.addSource(id, Object.assign({ type: "geojson", data: { type: "FeatureCollection", features: [] } }, extra || {}));
    layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l), before));
  }
  /* a label point inside the biggest part of a shape: the centroid of its largest outline */
  function labelPoint(g) {
    const ps = g.type === "Polygon" ? [g.coordinates] : g.coordinates; let best = null, ba = -1;
    for (const p of ps) { const r = p[0]; let a = 0, cx = 0, cy = 0; for (let i = 0; i < r.length - 1; i++) { const f = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; a += f; cx += (r[i][0] + r[i + 1][0]) * f; cy += (r[i][1] + r[i + 1][1]) * f; } if (Math.abs(a) > ba) { ba = Math.abs(a); best = a ? [cx / (3 * a), cy / (3 * a)] : r[0]; } }
    return best;
  }
  const row = (k, v) => (v === undefined || v === null || v === "" ? null : [k, v]);
  const rows = (a) => a.filter(Boolean);

  /* the basemap draws its own country and state names: hidden while an atlas layer shows its own */
  const baseNames = (map, hide) => ["label_country_1", "label_country_2", "label_country_3", "label_state"].forEach((l) => { if (map.getLayer(l)) map.setLayoutProperty(l, "visibility", hide ? "none" : "visible"); });
  /* one layer of areas (countries, states): colored shapes with a hover highlight, names, a list in the panel and a detail for a click */
  function areas(o) {
    E.register({
      id: o.id, cat: "earth", label: o.label, title: o.title, kind: "overlay", help: o.help,
      async on(ctx) {
        const map = ctx.map, s = ctx.state, P = o.id + "-";
        baseNames(map, true);
        ensure(map, o.id, [
          { id: P + "fill", type: "fill", paint: { "fill-color": colorExpr, "fill-opacity": hoverOp } },
          { id: P + "line", type: "line", paint: { "line-color": "#000", "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.5, 6, 1.2], "line-opacity": 0.7 } },
        ], ctx.firstSymbol(), { attribution: "Map: " + NE + (o.credit || "") });
        if (o.caps && !map.getSource(o.id + "-cap")) map.addSource(o.id + "-cap", { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "" });
        ensure(map, o.id + "-pt", [
          { id: P + "label", type: "symbol", layout: Object.assign({ "text-font": ["Noto Sans Bold"], "text-allow-overlap": false, "symbol-sort-key": ["get", "r"] }, o.label_layout), paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } },
        ].concat(o.caps ? [
          { id: P + "cap", type: "circle", minzoom: o.capZoom, source: o.id + "-cap", paint: { "circle-radius": 3.5, "circle-color": "#000", "circle-stroke-color": "#fff", "circle-stroke-width": 1.2 } },
          { id: P + "cap-label", type: "symbol", minzoom: o.capZoom + 0.6, source: o.id + "-cap", layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-anchor": "top", "text-offset": [0, 0.6] }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } },
        ] : []), undefined, { attribution: "" });
        const all = [P + "fill", P + "line", P + "label"].concat(o.caps ? [P + "cap", P + "cap-label"] : []);
        show(map, all, true);
        s.un = [];
        const d = await ctx.getJSON("/data/static/" + o.file);
        if (!ctx.isOn()) return;
        d.features.forEach((f, i) => { f.id = i; f.properties.r = f.properties.lr == null ? -f.properties.a / 1e6 : f.properties.lr + i / 1000; });
        const pts = d.features.map((f) => { const p = Object.assign({}, f.properties), q = p.lx != null ? [p.lx, p.ly] : labelPoint(f.geometry); return { type: "Feature", properties: p, geometry: { type: "Point", coordinates: q } }; });
        if (o.caps && d.capitals) map.getSource(o.id + "-cap").setData({ type: "FeatureCollection", features: d.capitals });
        /* hover */
        let hov = null;
        const move = (e) => { const f = map.queryRenderedFeatures(e.point, { layers: [P + "fill"] })[0]; const id = f ? f.id : null; if (id === hov) return; if (hov !== null) map.setFeatureState({ source: o.id, id: hov }, { hover: false }); hov = id; if (id !== null) map.setFeatureState({ source: o.id, id }, { hover: true }); };
        const leave = () => { if (hov !== null) map.setFeatureState({ source: o.id, id: hov }, { hover: false }); hov = null; };
        map.on("mousemove", move); map.getCanvas().addEventListener("mouseleave", leave);
        s.un.push(() => { map.off("mousemove", move); map.getCanvas().removeEventListener("mouseleave", leave); leave(); });
        /* the list and the click */
        const detail = (p, ll) => ({ lngLat: ll, key: o.id + ":" + p.n, title: o.title_of ? o.title_of(p) : p.n, sub: o.sub(p), rows: rows(o.rows(p)) });
        if (o.derive) d.features.forEach((f) => o.derive(f.properties));
        map.getSource(o.id).setData(d);
        pts.forEach((f, i) => { if (o.derive) o.derive(f.properties); });
        map.getSource(o.id + "-pt").setData({ type: "FeatureCollection", features: pts });
        const items = pts.map((f) => { const p = f.properties; return { id: o.id + ":" + p.n, lngLat: f.geometry.coordinates, badge: o.badge(p), badgeColor: FILL[p.c % 8], title: o.title_of ? o.title_of(p) : p.n, sub: o.sub(p), detail: () => detail(p, f.geometry.coordinates), p }; });
        const num = (k) => (a, b) => (b.p[k] || 0) - (a.p[k] || 0);
        const sorts = [["Name", (a, b) => a.title.localeCompare(b.title)], ["Population", num("pop")], ["Area", num("a")]].filter((x) => x[0] !== "Population" || d.features.some((f) => f.properties.pop));
        const setList = (list) => ctx.setItems(list, { noun: o.noun, empty: "Nothing here", sorts });
        setList(items);
        s.un.push(ctx.pointer(P + "fill", (e) => { const p = e.features[0].properties; ctx.detail(Object.assign(detail(p, [e.lngLat.lng, e.lngLat.lat]), { fly: false })); }));
        if (o.caps) s.un.push(ctx.pointer(P + "cap", (e) => { const p = e.features[0].properties, f = d.features.find((x) => x.properties.n === p.st); if (f) { ctx.detail(Object.assign(detail(f.properties, [e.lngLat.lng, e.lngLat.lat]), { fly: false })); } }));
        /* filters: each group narrows the map and the list together; a page can open on one (ctx.params.continent) */
        const groups = (o.filter ? [{ key: "f", label: o.filter.label, options: o.filter.options, resets: o.filter.resets, test: (p, v) => p[o.filter.prop] === v, expr: (v) => ["==", ["get", o.filter.prop], v] }] : []).concat(o.extra || []);
        const vals = {};
        const want = ctx.params && ctx.params[o.paramKey || "continent"];
        if (o.filter && want && o.filter.options.some((x) => x[0] === want)) vals.f = want;
        const apply = () => {
          const act = groups.filter((g) => vals[g.key]);
          const exprs = act.map((g) => g.expr(vals[g.key]));
          const f = exprs.length ? ["all"].concat(exprs) : null;
          [P + "fill", P + "line", P + "label"].forEach((l) => { if (map.getLayer(l)) map.setFilter(l, f); });
          setList(items.filter((it) => act.every((g) => g.test(it.p, vals[g.key]))));
        };
        const build = () => {
          if (s.bar) s.bar.remove();
          const gs = groups.map((g) => { const opts = typeof g.options === "function" ? g.options(d, vals) : g.options; return opts && opts.length ? { key: g.key, label: g.label, value: vals[g.key] || "all", options: [["all", "All"]].concat(opts), onChange: (v) => {
            if (v === "all") delete vals[g.key]; else vals[g.key] = v;
            if (g.resets) g.resets.forEach((k) => delete vals[k]);
            apply(); if (g.resets) build();
          } } : null; }).filter(Boolean);
          s.bar = gs.length ? ctx.filters(gs) : null;
        };
        build(); apply();
      },
      off(ctx) {
        const P = o.id + "-", s = ctx.state;
        baseNames(ctx.map, false);
        (s.un || []).forEach((f) => f()); if (s.bar) { s.bar.remove(); s.bar = null; }
        [P + "fill", P + "line", P + "label"].forEach((l) => { if (ctx.map.getLayer(l)) ctx.map.setFilter(l, null); });
        show(ctx.map, [P + "fill", P + "line", P + "label", P + "cap", P + "cap-label"], false);
      },
    });
  }

  const POP_BAND = { "100m": [1e8, 1e13], "10m": [1e7, 1e8], "1m": [1e6, 1e7], "0": [0, 1e6] };
  const inBand = (pop, v) => (pop || 0) >= POP_BAND[v][0] && (pop || 0) < POP_BAND[v][1];
  // US Census regions
  const REGION = {}; [["Northeast", "CT ME MA NH RI VT NJ NY PA"], ["Midwest", "IL IN MI OH WI IA KS MN MO NE ND SD"], ["South", "DE FL GA MD NC SC VA DC WV AL KY MS TN AR LA OK TX"], ["West", "AZ CO ID MT NV NM UT WY AK CA HI OR WA"]].forEach(([r, l]) => l.split(" ").forEach((a) => { REGION[a] = r; }));
  const CONT = ["Africa", "Asia", "Europe", "North America", "South America", "Oceania"];
  areas({
    id: "countries", label: "Countries", title: "Countries of the World Map", help: "Every country on the map: click one for its capital, population, area, continent and region",
    file: "atlas-countries.json", noun: "countries", badge: (p) => p.iso,
    label_layout: { "text-field": ["get", "n"], "text-size": ["interpolate", ["linear"], ["zoom"], 1, 8, 4, 11, 7, 14] },
    title_of: (p) => p.ln || p.n, sub: (p) => [p.cap, p.ct].filter(Boolean).join(" · "),
    rows: (p) => [row("Capital", p.cap), row("Population", p.pop ? nf(p.pop) : null), row("Area", sqmi(p.a)), row("Continent", p.ct), row("Region", p.rg), row("Code", p.iso), row("Source", "Natural Earth")],
    filter: { label: "Continent", prop: "ct", options: CONT.map((c) => [c, c]), resets: ["rg"] },
    extra: [
      // sub-regions of the chosen continent (Western Europe, Caribbean ...): shown once a continent is picked
      { key: "rg", label: "Region", options: (d, vals) => (vals.f ? [...new Set(d.features.filter((f) => f.properties.ct === vals.f).map((f) => f.properties.rg))].sort().map((r) => [r, r]) : null), test: (p, v) => p.rg === v, expr: (v) => ["==", ["get", "rg"], v] },
      { key: "pop", label: "Population", options: [["100m", "100M+"], ["10m", "10M to 100M"], ["1m", "1M to 10M"], ["0", "Under 1M"]], test: (p, v) => inBand(p.pop, v), expr: (v) => ["all", [">=", ["coalesce", ["get", "pop"], 0], POP_BAND[v][0]], ["<", ["coalesce", ["get", "pop"], 0], POP_BAND[v][1]]] },
    ],
  });
  areas({
    id: "us-states", label: "US States", title: "US States and Capitals Map", help: "The 50 states and DC with their capitals: click for population, area and statehood year",
    file: "atlas-us-states.json", noun: "states", badge: (p) => p.ab, caps: true, capZoom: 3,
    label_layout: { "text-field": ["step", ["zoom"], ["get", "ab"], 5, ["get", "n"]], "text-size": ["interpolate", ["linear"], ["zoom"], 2, 9, 6, 14] },
    sub: (p) => (p.cap ? "Capital: " + p.cap : ""),
    derive: (p) => { p.rgn = REGION[p.ab] || ""; },
    extra: [{ key: "rgn", label: "Region", options: [["Northeast", "Northeast"], ["Midwest", "Midwest"], ["South", "South"], ["West", "West"]], test: (p, v) => p.rgn === v, expr: (v) => ["==", ["get", "rgn"], v] }],
    rows: (p) => [row("Capital", p.cap), row("Region", p.rgn), row("Abbreviation", p.ab), row("Population", nf(p.pop) + " (2020 census)"), row("Area", sqmi(p.a)), row("Statehood", p.yr), row("Source", "Natural Earth, US Census Bureau")],
  });
  areas({
    id: "india-states", label: "India States", title: "India States and Union Territories Map", help: "India's states and union territories with their capitals: click for the capital, type and area",
    file: "atlas-india-states.json", noun: "states and territories", badge: (p) => p.ab || "", caps: true, capZoom: 4,
    credit: ", borders as drawn by Natural Earth",
    label_layout: { "text-field": ["get", "n"], "text-size": ["interpolate", ["linear"], ["zoom"], 3, 9, 6, 13], "text-max-width": 6 },
    sub: (p) => p.t,
    rows: (p) => [row("Capital", p.cap), row("Type", p.t), row("Code", p.ab), row("Area", sqmi(p.a)), row("Source", "Natural Earth")],
    filter: { label: "Type", prop: "t", options: [["State", "States"], ["Union Territory", "Union Territories"]] },
  });

  /* ---------- continents and oceans ---------- */
  const CC = { Africa: "#ffd8a8", Asia: "#ffec99", Europe: "#e5dbff", "North America": "#d3f9d8", "South America": "#ffdeeb", Oceania: "#c5f6fa", Antarctica: "#e9ecef" };
  /* areas in km2 and highest points: standard reference figures; deepest points named only */
  const CONTINENTS = {
    Africa: { a: 30370000, hi: ["Kilimanjaro", 5895], at: [20, 3] }, Asia: { a: 44580000, hi: ["Mount Everest", 8849], at: [90, 45] }, Europe: { a: 10180000, hi: ["Mount Elbrus", 5642], at: [15, 51] },
    "North America": { a: 24710000, hi: ["Denali", 6190], at: [-100, 48] }, "South America": { a: 17840000, hi: ["Aconcagua", 6961], at: [-60, -14] },
    Oceania: { a: 8526000, hi: ["Puncak Jaya", 4884], at: [140, -25] }, Antarctica: { a: 14200000, hi: ["Vinson Massif", 4892], at: [20, -80] },
  };
  const OCEANS = {
    Pacific: { a: 165250000, deep: "Challenger Deep, Mariana Trench", at: [-150, 5] }, Atlantic: { a: 106460000, deep: "Puerto Rico Trench", at: [-35, 20] },
    Indian: { a: 70560000, deep: "Java Trench", at: [80, -25] }, Southern: { a: 21960000, deep: "South Sandwich Trench", at: [100, -58] }, Arctic: { a: 15558000, at: [-30, 84] },
  };
  E.register({
    id: "continents", cat: "earth", label: "Continents", title: "Continents and Oceans of the World", kind: "overlay", help: "The seven continents and five oceans: click one for its area and facts",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E2 = ctx.esc;
      baseNames(map, true);
      ensure(map, "continents", [
        { id: "cont-fill", type: "fill", filter: ["!=", ["get", "ct"], "Open ocean"], paint: { "fill-color": ["match", ["get", "ct"]].concat(Object.keys(CC).flatMap((k) => [k, CC[k]]), "#e9ecef"), "fill-opacity": hoverOp, "fill-antialias": false } },
      ], ctx.firstSymbol(), { attribution: "Map: " + NE });
      ensure(map, "continent-labels", [
        { id: "cont-hit", type: "circle", paint: { "circle-radius": 34, "circle-color": "#fff", "circle-opacity": 0 } },
        { id: "cont-label", type: "symbol", layout: { "text-field": ["upcase", ["get", "n"]], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 1, 11, 4, 18], "text-letter-spacing": 0.12, "text-allow-overlap": true, "text-max-width": 7 },
          paint: { "text-color": ["case", ["==", ["get", "k"], "ocean"], "#1864ab", "#000"], "text-halo-color": "#fff", "text-halo-width": 1.8 } },
      ], undefined, { attribution: "" });
      show(map, ["cont-fill", "cont-hit", "cont-label"], true);
      s.un = [];
      const d = await ctx.getJSON("/data/static/atlas-countries.json");
      if (!ctx.isOn()) return;
      d.features.forEach((f, i) => { f.id = i; });
      const label = (k, n, at) => ({ type: "Feature", properties: { n: n, k: k }, geometry: { type: "Point", coordinates: at } });
      const labels = Object.keys(CONTINENTS).map((n) => label("continent", n, CONTINENTS[n].at)).concat(Object.keys(OCEANS).map((n) => label("ocean", n + " Ocean", OCEANS[n].at)));
      map.getSource("continents").setData(d); map.getSource("continent-labels").setData({ type: "FeatureCollection", features: labels });
      let hov = null;
      const move = (e) => { const f = map.queryRenderedFeatures(e.point, { layers: ["cont-fill"] })[0], ct = f ? f.properties.ct : null; if (ct === hov) return; hov = ct; d.features.forEach((x) => { if (x.properties.ct !== "Open ocean") map.setFeatureState({ source: "continents", id: x.id }, { hover: x.properties.ct === ct }); }); };
      map.on("mousemove", move); s.un.push(() => map.off("mousemove", move));
      /* facts */
      const mine = (n) => d.features.filter((f) => f.properties.ct === n).map((f) => f.properties);
      const contDetail = (n, ll) => {
        const c = CONTINENTS[n], m = mine(n), big = m.slice().sort((a, b) => b.a - a.a)[0];
        return { lngLat: ll, key: "cont:" + n, fly: false, title: n, sub: "Continent", rows: rows([row("Area", sqmi(c.a)), row("Highest point", c.hi[0] + ", " + ft(c.hi[1])), row("Countries and territories", m.length ? String(m.length) : null), row("Largest", big && n !== "Antarctica" ? (big.ln || big.n) : null), row("Source", "Natural Earth")]) };
      };
      const oceanDetail = (n, ll) => { const o = OCEANS[n]; return { lngLat: ll, key: "ocean:" + n, fly: false, title: n + " Ocean", sub: "Ocean", rows: rows([row("Area", sqmi(o.a)), row("Deepest point", o.deep)]) }; };
      const items = Object.keys(CONTINENTS).map((n) => ({ id: "cont:" + n, lngLat: CONTINENTS[n].at, badge: "C", badgeColor: CC[n], title: n, sub: "Continent", detail: () => contDetail(n, CONTINENTS[n].at), a: CONTINENTS[n].a }))
        .concat(Object.keys(OCEANS).map((n) => ({ id: "ocean:" + n, lngLat: OCEANS[n].at, badge: "O", badgeColor: "#a5d8ff", title: n + " Ocean", sub: "Ocean", detail: () => oceanDetail(n, OCEANS[n].at), a: OCEANS[n].a })));
      ctx.setItems(items, { noun: "continents and oceans", empty: "Nothing here", sorts: [["Name", (a, b) => a.title.localeCompare(b.title)], ["Area", (a, b) => b.a - a.a]] });
      s.un.push(ctx.pointer("cont-fill", (e) => { const n = e.features[0].properties.ct; if (CONTINENTS[n]) ctx.detail(contDetail(n, [e.lngLat.lng, e.lngLat.lat])); }));
      s.un.push(ctx.pointer("cont-hit", (e) => { const n = e.features[0].properties.n; if (CONTINENTS[n]) ctx.detail(contDetail(n, [e.lngLat.lng, e.lngLat.lat])); else { const k = n.replace(" Ocean", ""); if (OCEANS[k]) ctx.detail(oceanDetail(k, [e.lngLat.lng, e.lngLat.lat])); } }));
    },
    off(ctx) { baseNames(ctx.map, false); (ctx.state.un || []).forEach((f) => f()); show(ctx.map, ["cont-fill", "cont-hit", "cont-label"], false); },
  });
})();
