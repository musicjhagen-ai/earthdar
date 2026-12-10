/* Outdoors: the 14ers of the United States (the 58 Colorado fourteeners and the other 14,000-foot peaks, with a checklist), the highest point of each state, the stadiums and arenas of
   the big leagues (NFL, MLB, NBA, NHL, MLS and college football), ski areas of the world, and the hot springs of the United States.
   Data (small static files in /data/static/, no live feed):
     peaks.json         OpenStreetMap contributors (ODbL) positions; names and elevations from the Colorado Fourteeners Initiative and USGS lists; pipeline/static/build-peaks.mjs
     high-points.json   USGS / NGS elevations (public domain), positions from Wikidata (CC0); build-highpoints.mjs
     stadiums.json      Wikidata (CC0): teams, home venues, capacity; build-stadiums.mjs
     ski-resorts.json   OpenStreetMap contributors (ODbL), through Postpass; build-ski.mjs
     hot-springs.json   NOAA National Centers for Environmental Information, Thermal Springs List for the United States (public domain); build-hotsprings.mjs
   Saved in the browser (ctx.store): fourteeners.climbed (JSON list of peak names), fourteeners.scope / .show, high-points.visited / .show, stadiums.league, ski-resorts.size / .country, hot-springs.temp / .state. */
(function () {
  "use strict";
  const E = window.Earthdar;
  if (!E) return;
  const a = (href, text) => '<a href="' + href + '" target="_blank" rel="noopener">' + text + "</a>";
  const OSMC = a("https://www.openstreetmap.org/copyright", "OpenStreetMap contributors") + " (ODbL)";
  const WIKIDATA = a("https://www.wikidata.org", "Wikidata") + " (CC0)";
  const NOAA = a("https://www.ncei.noaa.gov", "NOAA NCEI") + " (public domain)";
  const USGS = a("https://www.usgs.gov", "USGS") + " (public domain)";
  const EMPTY = { type: "FeatureCollection", features: [] };
  const GREEN = "#2f9e44", GRAY = "#adb5bd";
  const halo = { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 };
  const nf = (n) => Math.round(n).toLocaleString("en-US");
  const row = (k, v) => (v === undefined || v === null || v === "" ? null : [k, v]);
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const clamp = (v, lo, hi) => Math.max(lo, Math.min(hi, v));

  const STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
    KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
    NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
    WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", DC: "District of Columbia" };
  const PROVINCES = { AB: "Alberta", BC: "British Columbia", MB: "Manitoba", NB: "New Brunswick", NL: "Newfoundland and Labrador", NS: "Nova Scotia", NT: "Northwest Territories", NU: "Nunavut", ON: "Ontario", PE: "Prince Edward Island", QC: "Quebec", SK: "Saskatchewan", YT: "Yukon" };
  /** the name of a state (US) or province (cc = "CA") from its two letters; the code itself when unknown */
  const placeName = (code, cc) => (cc === "CA" ? PROVINCES[code] : STATES[code]) || code || "";
  let regionNames = null;
  const countryName = (c) => { try { regionNames = regionNames || new Intl.DisplayNames(["en"], { type: "region" }); return regionNames.of(c) || c; } catch (e) { return c; } };

  /* ---------- pure helpers (tested by tools/outdoors.test.mjs) ---------- */
  /** elevation as "14,440 ft (4,401 m)" */
  const elevText = (ft) => (ft == null ? "" : nf(ft) + " ft (" + nf(ft * 0.3048) + " m)");
  /** a color for an elevation in feet: green low, yellow, orange, red at 14,000 ft, purple above */
  const ELEV_STOPS = [[0, [47, 158, 68]], [3000, [148, 216, 45]], [6000, [252, 196, 25]], [10000, [253, 126, 20]], [14000, [224, 49, 49]], [20310, [134, 46, 156]]];
  function elevColor(ft) {
    const v = clamp(ft, 0, 20310);
    for (let i = 1; i < ELEV_STOPS.length; i++) {
      if (v <= ELEV_STOPS[i][0]) {
        const [x0, c0] = ELEV_STOPS[i - 1], [x1, c1] = ELEV_STOPS[i], t = (v - x0) / (x1 - x0);
        return "rgb(" + c0.map((c, k) => Math.round(c + (c1[k] - c) * t)).join(",") + ")";
      }
    }
    return "rgb(134,46,156)";
  }
  const elevGradient = () => "linear-gradient(90deg," + ELEV_STOPS.map(([ft, c]) => "rgb(" + c.join(",") + ") " + Math.round((ft / 20310) * 100) + "%").join(",") + ")";
  /** the size class of a ski area from its lift count: L 10 or more, M 4 to 9, S 1 to 3 */
  const skiSize = (lifts) => (lifts >= 10 ? "L" : lifts >= 4 ? "M" : "S");
  /** a hot spring's band: "hot" at 104 °F (40 °C) and above or a source class of H or B, else "warm" */
  const springBand = (tf, cls) => (tf != null ? (tf >= 104 ? "hot" : "warm") : cls === "H" || cls === "B" ? "hot" : "warm");
  const springColor = (tf, cls) => { const b = springBand(tf, cls); return b === "warm" ? "#fcc419" : tf != null && tf >= 160 ? "#c92a2a" : "#f76707"; };
  const springTempText = (tf, tc, cls) => (tf != null ? nf(tf) + " °F (" + nf(tc != null ? tc : (tf - 32) / 1.8) + " °C)" : cls === "B" ? "Boiling" : cls === "H" ? "Hot" : cls === "W" ? "Warm" : "");
  /** a number to sort a spring by temperature: degrees F, or a stand-in for the letter class */
  const springSort = (tf, cls) => (tf != null ? tf : cls === "B" ? 212 : cls === "H" ? 140 : cls === "W" ? 90 : -1);
  /** a link to the spot on OpenStreetMap */
  const osmLink = (ll) => ({ href: "https://www.openstreetmap.org/?mlat=" + ll[1] + "&mlon=" + ll[0] + "#map=14/" + ll[1] + "/" + ll[0], label: "OpenStreetMap" });
  /** the 14ers of a list in a scope: "co" the Colorado 58, "all" every one */
  const inScope = (r, scope) => scope === "all" || r.st === "CO";
  /** a short label for the map */
  const shortLabel = (n) => n.replace(/^Mount /, "Mt ");
  /** same-spot points (two leagues in one arena) get a small step east each, for the map only: [lon, lat] list -> [lon, lat] list */
  function spread(lls, step) {
    const seen = new Map();
    return lls.map((ll) => { const k = ll[0] + "," + ll[1], n = seen.get(k) || 0; seen.set(k, n + 1); return n ? [ll[0] + n * step, ll[1]] : ll; });
  }
  /** search score of a text against a query: 0 the whole text, 1 starts with, 2 a word starts with, 3 contains; 9 none */
  function textScore(text, q) {
    const t = String(text).toLowerCase();
    if (!q) return 5;
    if (t === q) return 0;
    if (t.startsWith(q)) return 1;
    if (t.includes(" " + q)) return 2;
    return t.includes(q) ? 3 : 9;
  }
  const LIB = { elevText, elevColor, elevGradient, skiSize, springBand, springColor, springTempText, springSort, osmLink, inScope, shortLabel, spread, textScore, placeName, nf };

  /* ---------- helpers that touch the map and the panel ---------- */
  /** the map layers of one points layer: P-pt (circles, color from "c", size from "r"), P-name (labels from "lab"), and for a clustered one P-cluster and P-count */
  function addPoints(map, P, o) {
    if (map.getSource(P)) return;
    map.addSource(P, Object.assign({ type: "geojson", data: EMPTY, attribution: o.attribution }, o.cluster ? { cluster: true, clusterRadius: 46, clusterMaxZoom: o.clusterMax || 7 } : {}));
    const single = o.cluster ? { filter: ["!", ["has", "point_count"]] } : {};
    if (o.cluster) {
      map.addLayer({ id: P + "-cluster", type: "circle", source: P, filter: ["has", "point_count"], paint: { "circle-color": o.clusterColors || ["step", ["get", "point_count"], "#a5d8ff", 25, "#74c0fc", 100, "#4dabf7"], "circle-radius": ["step", ["get", "point_count"], 13, 25, 17, 100, 22], "circle-stroke-color": "#000", "circle-stroke-width": 1.2 } });
      map.addLayer({ id: P + "-count", type: "symbol", source: P, filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": true }, paint: { "text-color": "#000" } });
    }
    const R = (k) => ["*", ["get", "r"], k];
    map.addLayer(Object.assign({ id: P + "-pt", type: "circle", source: P, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, R(0.7), 6, R(1.15), 10, R(1.6)], "circle-color": ["get", "c"], "circle-stroke-color": "#000", "circle-stroke-width": 1.1, "circle-opacity": 0.95 } }, single));
    map.addLayer(Object.assign({ id: P + "-name", type: "symbol", source: P, minzoom: o.labelMin || 7, layout: { "text-field": ["get", "lab"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 5, 10, 10, 13], "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true, "text-max-width": 8 }, paint: halo }, single));
  }
  const layerIds = (P, cluster) => [P + "-pt", P + "-name"].concat(cluster ? [P + "-cluster", P + "-count"] : []);
  /** a cluster click zooms into it */
  function clusterClick(ctx, P) {
    return ctx.pointer(P + "-cluster", (e) => {
      const c = e.features[0], at = c.geometry.coordinates.slice();
      Promise.resolve(ctx.map.getSource(P).getClusterExpansionZoom(c.properties.cluster_id)).then((z) => ctx.map.easeTo({ center: at, zoom: Math.min(z + 0.3, 13), duration: 600 })).catch(() => {});
    });
  }
  const feature = (ll, props) => ({ type: "Feature", geometry: { type: "Point", coordinates: ll }, properties: props });
  /** a saved choice that must be one of the allowed values */
  const pick = (ctx, key, ok, dflt) => { const v = ctx.store.get(key, dflt); return ok.includes(v) ? v : dflt; };
  const loadSet = (ctx, key) => { try { const l = JSON.parse(ctx.store.get(key, "[]")); return new Set(Array.isArray(l) ? l : []); } catch (e) { return new Set(); } };
  /** the mark button of a checklist, drawn into a detail panel: onChange runs after a click */
  function markButton(ctx, set, key, id, words, onChange) {
    return (el) => {
      const w = document.createElement("div"), b = document.createElement("button");
      w.className = "tabs"; b.type = "button";
      const sync = () => { const v = set.has(id); b.textContent = v ? words[1] : words[0]; b.setAttribute("aria-pressed", String(v)); };
      b.onclick = () => { if (set.has(id)) set.delete(id); else set.add(id); ctx.store.set(key, JSON.stringify([...set])); sync(); onChange(); };
      sync(); w.appendChild(b); el.appendChild(w);
    };
  }
  /** the Find panel: a search box (and an optional choice) over a list of rows; o = { title, label, rows, text(r) (what the search looks at: an array of strings, the first counts most), item(r) -> { badge, badgeColor, badgeText?, title, sub },
   *  detail(r), select?: { label, all, options: [[value, text]], value, of(r), onChange(v) } } */
  function openFind(ctx, o) {
    const E2 = ctx.esc, node = document.createElement("div");
    const box = "width:100%;box-sizing:border-box;padding:10px 12px;margin:0 0 6px;border:1px solid #000;border-radius:0;background:#fff;color:#000;font:inherit;";
    node.innerHTML = '<input type="search" aria-label="' + E2(o.label) + '" placeholder="' + E2(o.label) + '" autocomplete="off" style="' + box + '">' +
      (o.select ? '<select aria-label="' + E2(o.select.label) + '" style="' + box + '"><option value="all">' + E2(o.select.all) + "</option>" + o.select.options.map((x) => '<option value="' + E2(x[0]) + '">' + E2(x[1]) + "</option>").join("") + "</select>" : "") + '<div class="rows"></div>';
    const inp = node.querySelector("input"), sel = node.querySelector("select"), out = node.querySelector(".rows");
    if (sel) sel.value = o.select.value();
    const run = () => {
      const q = inp.value.trim().toLowerCase();
      let hits = o.rows.filter((r) => !sel || sel.value === "all" || o.select.of(r) === sel.value);
      if (q) hits = hits.map((r) => [Math.min.apply(null, o.text(r).map((t, k) => textScore(t, q) + (k ? 0.5 : 0))), r]).filter((x) => x[0] < 9).sort((x, y) => x[0] - y[0] || o.item(x[1]).title.localeCompare(o.item(y[1]).title)).map((x) => x[1]);
      else hits = hits.slice().sort((x, y) => o.item(x).title.localeCompare(o.item(y).title));
      out.innerHTML = hits.slice(0, 60).map((r) => {
        const it = o.item(r);
        return '<button type="button" class="row" data-i="' + r.i + '"><i class="badge" style="background:' + it.badgeColor + ";color:" + (it.badgeText || "#000") + '">' + E2(it.badge) + '</i><span class="t">' + E2(it.title) + '</span><span class="s">' + E2(it.sub) + "</span></button>";
      }).join("") || '<p class="sub empty">Nothing here</p>';
    };
    inp.oninput = run;
    if (sel) sel.onchange = () => { o.select.onChange(sel.value); run(); };
    out.onclick = (e) => { const b = e.target.closest(".row"); if (!b) return; const r = o.rows[+b.dataset.i]; ctx.detail(Object.assign(o.detail(r), { onBack: () => openFind(ctx, o) })); };
    run();
    ctx.panel.open({ title: o.title, node, list: true });
    if (!("ontouchstart" in window)) setTimeout(() => inp.focus(), 50);
  }
  /** the Find button of a filter bar: a one-option group that does not stay lit */
  const findTab = (label, open, getBar) => ({ key: "find", label, value: "", options: [["find", "Find"]], onChange: () => { open(); getBar().set("find", ""); } });
  function offLayer(ctx, P, cluster) {
    const s = ctx.state;
    (s.un || []).forEach((f) => f()); s.un = [];
    if (s.bar) { s.bar.remove(); s.bar = null; }
    if (s.legend) { s.legend.remove(); s.legend = null; }
    show(ctx.map, layerIds(P, cluster), false);
  }

  /* ---------- 14ers ---------- */
  const P14 = "fourteeners";
  const US_VIEW = { center: [-122, 46], zoom: 2.6 }, CO_VIEW = { center: [-106.1, 38.9], zoom: 6.4 };
  async function fourteenersOn(ctx) {
    const map = ctx.map, s = ctx.state;
    addPoints(map, P14, { attribution: "Peaks: " + OSMC, labelMin: 6.4 });
    show(map, layerIds(P14), true);
    s.un = [];
    const d = await ctx.getJSON("/data/static/peaks.json");
    if (!ctx.isOn()) return;
    const rows = d.rows.map((r, i) => ({ i, name: r[0], ll: [r[2], r[1]], ft: r[3], st: r[4], range: r[5], kind: r[6], rank: i + 1 }));
    const climbed = loadSet(ctx, "fourteeners.climbed");
    let scope = pick(ctx, "fourteeners.scope", ["co", "all"], "co"), mode = pick(ctx, "fourteeners.show", ["all", "done", "todo"], "all");
    let bar = null;
    const nIn = () => rows.filter((r) => inScope(r, scope));
    const detailOf = (r, ll) => ({
      lngLat: ll || r.ll, key: P14 + ":" + r.i, title: r.name, sub: placeName(r.st),
      rows: [row("Elevation", elevText(r.ft)), row("State", placeName(r.st)), row("Range", r.range), row("List", r.st === "CO" ? (r.kind === "u" ? "Colorado 58 (unranked)" : "Colorado 58") : "Other US"), row("Height rank", "#" + r.rank + " of " + rows.length), row("Source", "OpenStreetMap, Colorado Fourteeners Initiative, USGS")].filter(Boolean),
      link: osmLink(r.ll), first: true,
      render: markButton(ctx, climbed, "fourteeners.climbed", r.name, ["Mark climbed", "Climbed"], () => draw()),
    });
    const keep = (r) => inScope(r, scope) && (mode === "all" || (mode === "done") === climbed.has(r.name));
    function draw() {
      const list = rows.filter(keep);
      map.getSource(P14).setData({ type: "FeatureCollection", features: list.map((r) => feature(r.ll, { i: r.i, c: climbed.has(r.name) ? GREEN : GRAY, r: r.kind === "u" ? 4.5 : 6.5, lab: shortLabel(r.name) })) });
      ctx.setItems(list.map((r) => ({ id: P14 + ":" + r.i, lngLat: r.ll, badge: r.st, badgeColor: climbed.has(r.name) ? GREEN : GRAY, title: r.name, sub: (climbed.has(r.name) ? "Climbed · " : "") + nf(r.ft) + " ft · " + r.range, detail: () => detailOf(r), r })),
        { noun: "peaks", empty: "Nothing here", sorts: [["Elevation", (x, y) => y.r.ft - x.r.ft], ["Name", (x, y) => x.title.localeCompare(y.title)], ["Range", (x, y) => x.r.range.localeCompare(y.r.range) || y.r.ft - x.r.ft]] });
      const all = nIn();
      if (bar) bar.readout("<b>" + all.filter((r) => climbed.has(r.name)).length + "</b>&nbsp;of&nbsp;<b>" + all.length + "</b>&nbsp;climbed");
    }
    const go = () => { const v = scope === "co" ? CO_VIEW : US_VIEW; map.flyTo({ center: v.center, zoom: v.zoom }); };
    const find = () => openFind(ctx, { title: "Find a peak", label: "Peak name or range", rows, text: (r) => [r.name, r.range, placeName(r.st)],
      item: (r) => ({ badge: r.st, badgeColor: climbed.has(r.name) ? GREEN : GRAY, title: r.name, sub: nf(r.ft) + " ft · " + r.range }), detail: (r) => detailOf(r) });
    bar = ctx.filters([
      { key: "scope", label: "List", value: scope, options: [["co", "Colorado 58"], ["all", "All US"]], onChange: (v) => { scope = v; ctx.store.set("fourteeners.scope", v); draw(); go(); } },
      { key: "show", label: "Show", value: mode, options: [["all", "All"], ["done", "Climbed", { color: GREEN }], ["todo", "Not climbed", { color: GRAY }]], onChange: (v) => { mode = v; ctx.store.set("fourteeners.show", v); draw(); } },
      findTab("Find a peak", find, () => bar),
    ], { readout: true });
    s.bar = bar;
    s.un.push(ctx.pointer(P14 + "-pt", (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(Object.assign(detailOf(r, e.features[0].geometry.coordinates), { fly: false })); }));
    draw();
  }
  E.register({
    id: "fourteeners", cat: "earth", label: "14ers", title: "US 14ers Map", kind: "points", help: "The 58 Colorado fourteeners and the other US peaks over 14,000 feet: click one for its elevation and range, mark the ones you have climbed",
    on: (ctx) => fourteenersOn(ctx),
    off: (ctx) => offLayer(ctx, P14, false),
  });

  /* ---------- highest point of each state ---------- */
  const PHP = "high-points";
  async function highPointsOn(ctx) {
    const map = ctx.map, s = ctx.state;
    addPoints(map, PHP, { attribution: "Elevations: " + USGS + ". Positions: " + WIKIDATA, labelMin: 3.6 });
    show(map, layerIds(PHP), true);
    s.un = [];
    const d = await ctx.getJSON("/data/static/high-points.json");
    if (!ctx.isOn()) return;
    const rows = d.rows.map((r, i) => ({ i, state: r[0], ab: r[1], name: r[2], ft: r[3], ll: [r[5], r[4]], note: r[6] }));
    const visited = loadSet(ctx, "high-points.visited");
    let mode = pick(ctx, "high-points.show", ["all", "done", "todo"], "all");
    let bar = null;
    const detailOf = (r, ll) => ({
      lngLat: ll || r.ll, key: PHP + ":" + r.ab, title: r.name, sub: r.state,
      rows: [row("Elevation", elevText(r.ft)), row("State", r.state), row("Height rank", "#" + (rows.indexOf(r) + 1) + " of 50"), row("Note", r.note), row("Source", "USGS, NGS")].filter(Boolean),
      link: osmLink(r.ll), first: true,
      render: markButton(ctx, visited, "high-points.visited", r.ab, ["Mark visited", "Visited"], () => draw()),
    });
    const keep = (r) => mode === "all" || (mode === "done") === visited.has(r.ab);
    function draw() {
      const list = rows.filter(keep);
      map.getSource(PHP).setData({ type: "FeatureCollection", features: list.map((r) => feature(r.ll, { i: r.i, c: visited.has(r.ab) ? GREEN : elevColor(r.ft), r: 6.5 + clamp(r.ft / 4000, 0, 4), lab: r.ab + " " + nf(r.ft) })) });
      ctx.setItems(list.map((r) => ({ id: PHP + ":" + r.ab, lngLat: r.ll, badge: r.ab, badgeColor: elevColor(r.ft), title: r.name, sub: (visited.has(r.ab) ? "Visited · " : "") + r.state + " · " + nf(r.ft) + " ft", detail: () => detailOf(r), r })),
        { noun: "states", empty: "Nothing here", sorts: [["Elevation", (x, y) => y.r.ft - x.r.ft], ["State", (x, y) => x.r.state.localeCompare(y.r.state)], ["Name", (x, y) => x.title.localeCompare(y.title)]] });
      if (bar) bar.readout("<b>" + rows.filter((r) => visited.has(r.ab)).length + "</b>&nbsp;of&nbsp;<b>50</b>&nbsp;visited");
    }
    s.legend = ctx.legend({ key: "high-points", lo: "0 ft", hi: "20,310 ft", grad: elevGradient() });
    bar = ctx.filters([{ key: "show", label: "Show", value: mode, options: [["all", "All"], ["done", "Visited", { color: GREEN }], ["todo", "Not visited", { color: GRAY }]], onChange: (v) => { mode = v; ctx.store.set("high-points.show", v); draw(); } }], { readout: true });
    s.bar = bar;
    s.un.push(ctx.pointer(PHP + "-pt", (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(Object.assign(detailOf(r, e.features[0].geometry.coordinates), { fly: false })); }));
    draw();
  }
  E.register({
    id: "high-points", cat: "earth", label: "Highest Points", title: "Highest Points by State Map", kind: "points", help: "The highest point of each of the 50 states with its elevation: click one for details, mark the ones you have visited",
    on: (ctx) => highPointsOn(ctx),
    off: (ctx) => offLayer(ctx, PHP, false),
  });

  /* ---------- stadiums and arenas ---------- */
  const PST = "stadiums";
  const LG = { NFL: ["NFL", "#1864ab"], MLB: ["MLB", "#c92a2a"], NBA: ["NBA", "#e8590c"], NHL: ["NHL", "#0b7285"], MLS: ["MLS", "#2f9e44"], FBS: ["College football", "#7048e8"] };
  const LG_ORDER = ["NFL", "MLB", "NBA", "NHL", "MLS", "FBS"];
  async function stadiumsOn(ctx) {
    const map = ctx.map, s = ctx.state;
    addPoints(map, PST, { attribution: "Stadiums: " + WIKIDATA, labelMin: 7.2 });
    show(map, layerIds(PST), true);
    s.un = [];
    const d = await ctx.getJSON("/data/static/stadiums.json");
    if (!ctx.isOn()) return;
    const rows = d.rows.map((r, i) => ({ i, venue: r[0], ll: [r[2], r[1]], cap: r[3], city: r[4], st: r[5], lg: r[6], teams: r[7] }));
    let league = pick(ctx, "stadiums.league", ["all"].concat(LG_ORDER), "all");
    let bar = null;
    const place = (r) => [r.city, r.st].filter(Boolean).join(", ");
    const detailOf = (r, ll) => ({
      lngLat: ll || r.ll, key: PST + ":" + r.i, title: r.venue, sub: r.teams,
      rows: [row(r.teams.includes(" / ") ? "Teams" : "Team", r.teams), row("League", r.lg === "FBS" ? "College football (FBS)" : LG[r.lg][0]), row("City", r.city), row("State", r.st), row("Capacity", r.cap ? nf(r.cap) : ""), row("Source", "Wikidata")].filter(Boolean),
      link: osmLink(r.ll),
    });
    function draw() {
      const list = rows.filter((r) => league === "all" || r.lg === league);
      const lls = spread(list.map((r) => r.ll), 0.0007);
      map.getSource(PST).setData({ type: "FeatureCollection", features: list.map((r, k) => feature(lls[k], { i: r.i, c: LG[r.lg][1], r: 4 + clamp(Math.sqrt(r.cap || 15000) / 60, 0, 5), lab: r.venue })) });
      ctx.setItems(list.map((r) => ({ id: PST + ":" + r.i, lngLat: r.ll, badge: r.lg === "FBS" ? "CFB" : r.lg, badgeColor: LG[r.lg][1], badgeText: "#fff", title: r.venue, sub: r.teams + (place(r) ? " · " + place(r) : ""), detail: () => detailOf(r), r })),
        { noun: "venues", empty: "Nothing here", sorts: [["Venue", (x, y) => x.title.localeCompare(y.title)], ["Team", (x, y) => x.r.teams.localeCompare(y.r.teams)], ["Capacity", (x, y) => (y.r.cap || 0) - (x.r.cap || 0)], ["State", (x, y) => x.r.st.localeCompare(y.r.st) || x.title.localeCompare(y.title)]] });
      if (bar) bar.readout("<b>" + nf(list.length) + "</b>&nbsp;venues");
    }
    const find = () => openFind(ctx, { title: "Find a stadium", label: "Team, stadium or city", rows, text: (r) => [r.teams, r.venue, r.city, r.st],
      item: (r) => ({ badge: r.lg === "FBS" ? "CFB" : r.lg, badgeColor: LG[r.lg][1], badgeText: "#fff", title: r.venue, sub: r.teams }), detail: (r) => detailOf(r) });
    bar = ctx.filters([
      { key: "league", label: "League", value: league, options: [["all", "All"]].concat(LG_ORDER.map((k) => [k, LG[k][0], { color: LG[k][1] }])), onChange: (v) => { league = v; ctx.store.set("stadiums.league", v); draw(); } },
      findTab("Find a stadium", find, () => bar),
    ], { readout: true });
    s.bar = bar;
    s.un.push(ctx.pointer(PST + "-pt", (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(Object.assign(detailOf(r, e.features[0].geometry.coordinates), { fly: false })); }));
    draw();
  }
  E.register({
    id: "stadiums", cat: "earth", label: "Stadiums", title: "Stadiums Map", kind: "points", help: "The home stadiums and arenas of the NFL, MLB, NBA, NHL, MLS and college football teams: filter by league, find a team",
    on: (ctx) => stadiumsOn(ctx),
    off: (ctx) => offLayer(ctx, PST, false),
  });

  /* ---------- ski areas ---------- */
  const PSK = "ski-resorts";
  const SK = { L: ["Large", "#1864ab", "10 or more lifts"], M: ["Medium", "#4dabf7", "4 to 9 lifts"], S: ["Small", "#d0ebff", "1 to 3 lifts"] };
  async function skiOn(ctx) {
    const map = ctx.map, s = ctx.state;
    addPoints(map, PSK, { attribution: "Ski areas: " + OSMC, cluster: true, clusterMax: 7, labelMin: 7.5 });
    show(map, layerIds(PSK, true), true);
    s.un = [];
    const d = await ctx.getJSON("/data/static/ski-resorts.json");
    if (!ctx.isOn()) return;
    const rows = d.rows.map((r, i) => ({ i, name: r[0], ll: [r[2], r[1]], lifts: r[3], cc: r[4], rg: r[5], web: r[6], sz: skiSize(r[3]) }));
    const names = {}; rows.forEach((r) => { if (r.cc && !names[r.cc]) names[r.cc] = countryName(r.cc); });
    const countries = Object.keys(names).sort((x, y) => names[x].localeCompare(names[y]));
    let size = pick(ctx, "ski-resorts.size", ["all", "L", "M", "S"], "all"), country = pick(ctx, "ski-resorts.country", ["all"].concat(countries), "all");
    let bar = null;
    const where = (r) => [r.rg ? placeName(r.rg, r.cc) : "", names[r.cc] || ""].filter(Boolean).join(", ");
    const detailOf = (r, ll) => ({
      lngLat: ll || r.ll, key: PSK + ":" + r.i, title: r.name, sub: where(r),
      rows: [row("Lifts", String(r.lifts)), row("Size", SK[r.sz][0]), row("Country", names[r.cc]), row(r.cc === "CA" ? "Province" : "State", r.rg ? placeName(r.rg, r.cc) : ""), row("Source", "OpenStreetMap")].filter(Boolean),
      link: r.web ? { href: r.web, label: "Website" } : osmLink(r.ll),
      body: r.web ? "<p>" + a(osmLink(r.ll).href, "OpenStreetMap") + "</p>" : "",
    });
    const pass = (r) => (size === "all" || r.sz === size) && (country === "all" || r.cc === country);
    function go() {
      if (country === "all") return;
      const p = rows.filter((r) => r.cc === country); if (!p.length) return;
      const x = p.map((r) => r.ll[0]), y = p.map((r) => r.ll[1]), w = Math.min(...x), e = Math.max(...x);
      if (p.length === 1) map.flyTo({ center: p[0].ll, zoom: 9 }); else if (e - w < 170) map.fitBounds([[w, Math.min(...y)], [e, Math.max(...y)]], { padding: 60, maxZoom: 8 });
    }
    function draw() {
      const list = rows.filter(pass);
      map.getSource(PSK).setData({ type: "FeatureCollection", features: list.map((r) => feature(r.ll, { i: r.i, c: SK[r.sz][1], r: r.sz === "L" ? 7 : r.sz === "M" ? 5.5 : 4.5, lab: r.name })) });
      ctx.setItems(list.map((r) => ({ id: PSK + ":" + r.i, lngLat: r.ll, badge: r.rg || r.cc || "?", badgeColor: SK[r.sz][1], badgeText: r.sz === "L" ? "#fff" : "#000", title: r.name, sub: r.lifts + (r.lifts === 1 ? " lift" : " lifts") + (where(r) ? " · " + where(r) : ""), detail: () => detailOf(r), r })),
        { noun: "ski areas", empty: "Nothing here", sorts: [["Lifts", (x, y) => y.r.lifts - x.r.lifts || x.title.localeCompare(y.title)], ["Name", (x, y) => x.title.localeCompare(y.title)], ["Country", (x, y) => (names[x.r.cc] || "").localeCompare(names[y.r.cc] || "") || x.title.localeCompare(y.title)]] });
      if (bar) bar.readout("<b>" + nf(list.length) + "</b>&nbsp;ski areas" + (country !== "all" ? "&nbsp;·&nbsp;" + ctx.esc(names[country]) : ""));
    }
    const find = () => openFind(ctx, { title: "Find a ski area", label: "Ski area name", rows, text: (r) => [r.name, where(r)],
      select: { label: "Country", all: "All countries", options: countries.map((c) => [c, names[c]]), value: () => country, of: (r) => r.cc, onChange: (v) => { country = v; ctx.store.set("ski-resorts.country", v); draw(); go(); } },
      item: (r) => ({ badge: r.rg || r.cc || "?", badgeColor: SK[r.sz][1], badgeText: r.sz === "L" ? "#fff" : "#000", title: r.name, sub: where(r) }), detail: (r) => detailOf(r) });
    bar = ctx.filters([
      { key: "size", label: "Size", value: size, options: [["all", "All sizes"]].concat(["L", "M", "S"].map((k) => [k, SK[k][0], { color: SK[k][1], title: SK[k][2] }])), onChange: (v) => { size = v; ctx.store.set("ski-resorts.size", v); draw(); } },
      findTab("Find a ski area", find, () => bar),
    ], { readout: true });
    s.bar = bar;
    s.un.push(ctx.pointer(PSK + "-pt", (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(Object.assign(detailOf(r, e.features[0].geometry.coordinates), { fly: false })); }));
    s.un.push(clusterClick(ctx, PSK));
    draw();
  }
  E.register({
    id: "ski-resorts", cat: "earth", label: "Ski Resorts", title: "Ski Resorts Map", kind: "points", help: "Ski areas of the world with their lift counts: filter by size, find one by name and country",
    on: (ctx) => skiOn(ctx),
    off: (ctx) => offLayer(ctx, PSK, true),
  });

  /* ---------- hot springs ---------- */
  const PHS = "hot-springs";
  const HS = { hot: ["Hot", "#f76707", "104 °F (40 °C) and above"], warm: ["Warm", "#fcc419", "below 104 °F (40 °C)"] };
  async function springsOn(ctx) {
    const map = ctx.map, s = ctx.state;
    addPoints(map, PHS, { attribution: "Hot springs: " + NOAA, cluster: true, clusterMax: 8, labelMin: 8.5, clusterColors: ["step", ["get", "point_count"], "#ffe066", 25, "#ffa94d", 100, "#ff6b6b"] });
    show(map, layerIds(PHS, true), true);
    s.un = [];
    const d = await ctx.getJSON("/data/static/hot-springs.json");
    if (!ctx.isOn()) return;
    const rows = d.rows.map((r, i) => ({ i, name: String(r[0]).replace(/\[([^\]]*)\]/g, "$1").replace(/\s+/g, " ").trim(), ll: [r[2], r[1]], st: r[3], tf: r[4], tc: r[5], cls: r[6], band: springBand(r[4], r[6]) }));
    const states = [...new Set(rows.map((r) => r.st))].sort((x, y) => placeName(x).localeCompare(placeName(y)));
    let temp = pick(ctx, "hot-springs.temp", ["all", "hot", "warm"], "all"), state = pick(ctx, "hot-springs.state", ["all"].concat(states), "all");
    let bar = null;
    const detailOf = (r, ll) => ({
      lngLat: ll || r.ll, key: PHS + ":" + r.i, title: r.name, sub: placeName(r.st),
      rows: [row("Temperature", springTempText(r.tf, r.tc, r.cls)), row("State", placeName(r.st)), row("Source", "NOAA NCEI")].filter(Boolean),
      link: osmLink(r.ll),
    });
    const pass = (r) => (temp === "all" || r.band === temp) && (state === "all" || r.st === state);
    function go() {
      if (state === "all") return;
      const p = rows.filter((r) => r.st === state), x = p.map((r) => r.ll[0]), y = p.map((r) => r.ll[1]);
      if (p.length === 1) map.flyTo({ center: p[0].ll, zoom: 9 }); else if (p.length) map.fitBounds([[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]], { padding: 60, maxZoom: 8 });
    }
    function draw() {
      const list = rows.filter(pass);
      map.getSource(PHS).setData({ type: "FeatureCollection", features: list.map((r) => feature(r.ll, { i: r.i, c: springColor(r.tf, r.cls), r: 5, lab: r.name })) });
      ctx.setItems(list.map((r) => ({ id: PHS + ":" + r.i, lngLat: r.ll, badge: r.st, badgeColor: springColor(r.tf, r.cls), title: r.name, sub: [springTempText(r.tf, r.tc, r.cls), placeName(r.st)].filter(Boolean).join(" · "), detail: () => detailOf(r), r })),
        { noun: "springs", empty: "Nothing here", sorts: [["Name", (x, y) => x.title.localeCompare(y.title)], ["State", (x, y) => placeName(x.r.st).localeCompare(placeName(y.r.st)) || x.title.localeCompare(y.title)], ["Temperature", (x, y) => springSort(y.r.tf, y.r.cls) - springSort(x.r.tf, x.r.cls) || x.title.localeCompare(y.title)]] });
      if (bar) bar.readout("<b>" + nf(list.length) + "</b>&nbsp;springs" + (state !== "all" ? "&nbsp;·&nbsp;" + ctx.esc(placeName(state)) : ""));
    }
    const find = () => openFind(ctx, { title: "Find a hot spring", label: "Spring name", rows, text: (r) => [r.name, placeName(r.st)],
      select: { label: "State", all: "All states", options: states.map((c) => [c, placeName(c)]), value: () => state, of: (r) => r.st, onChange: (v) => { state = v; ctx.store.set("hot-springs.state", v); draw(); go(); } },
      item: (r) => ({ badge: r.st, badgeColor: springColor(r.tf, r.cls), title: r.name, sub: [springTempText(r.tf, r.tc, r.cls), placeName(r.st)].filter(Boolean).join(" · ") }), detail: (r) => detailOf(r) });
    bar = ctx.filters([
      { key: "temp", label: "Temperature", value: temp, options: [["all", "All"], ["hot", HS.hot[0], { color: HS.hot[1], title: HS.hot[2] }], ["warm", HS.warm[0], { color: HS.warm[1], title: HS.warm[2] }]], onChange: (v) => { temp = v; ctx.store.set("hot-springs.temp", v); draw(); } },
      findTab("Find a hot spring", find, () => bar),
    ], { readout: true });
    s.bar = bar;
    s.un.push(ctx.pointer(PHS + "-pt", (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(Object.assign(detailOf(r, e.features[0].geometry.coordinates), { fly: false })); }));
    s.un.push(clusterClick(ctx, PHS));
    draw();
  }
  E.register({
    id: "hot-springs", cat: "earth", label: "Hot Springs", title: "Hot Springs Map", kind: "points", help: "The thermal springs of the United States with their temperatures: filter hot or warm, find one by name and state",
    on: (ctx) => springsOn(ctx),
    off: (ctx) => offLayer(ctx, PHS, true),
  });

  if (typeof module !== "undefined" && module.exports) module.exports = LIB;   // for tools/outdoors.test.mjs
})();
