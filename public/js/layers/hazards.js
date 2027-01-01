/* Hazard layers: NASA EONET open events, GDACS disaster alerts, tropical cyclones (NOAA IBTrACS), US severe weather alerts (NWS). All keyless and open to browsers.
   Each one is a live feed: its things are a list in the side panel (ctx.setItems, sort tabs), a dot or a row opens the detail there (key / value rows + a source link), the filters
   and the count are the bottom bar (ctx.filters), the colors are the legend (ctx.legend). */
(function () {
  "use strict";
  const empty = () => ({ type: "FeatureCollection", features: [] });
  function ensure(map, id, layers) {
    if (map.getSource(id)) return;
    map.addSource(id, { type: "geojson", data: empty() });
    layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l)));
  }
  function show(map, ids, on) { ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); }); }
  const https = (u) => /^https:\/\//.test(u || "");
  const when = (t) => (t ? new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
  const ago = (t) => { const m = Math.round((Date.now() - t) / 6e4); if (!isFinite(m)) return ""; if (m < 0) return "soon"; if (m < 90) return Math.max(1, m) + " min ago"; if (m < 2880) return Math.round(m / 60) + " h ago"; return Math.round(m / 1440) + " days ago"; };
  const left = (t) => { const m = Math.round((t - Date.now()) / 6e4); if (!isFinite(m)) return ""; if (m < 90) return "ends in " + Math.max(1, m) + " min"; if (m < 2880) return "ends in " + Math.round(m / 60) + " h"; return "ends in " + Math.round(m / 1440) + " days"; };
  const where = (c) => Math.abs(c[1]).toFixed(2) + (c[1] >= 0 ? "° N" : "° S") + ", " + Math.abs(c[0]).toFixed(2) + (c[0] >= 0 ? "° E" : "° W");
  const centre = (geo) => {   // the middle of the bounding box of a polygon
    let w = 1e9, s = 1e9, e = -1e9, n = -1e9;
    (function walk(a) { if (typeof a[0] === "number") { if (a[0] < w) w = a[0]; if (a[0] > e) e = a[0]; if (a[1] < s) s = a[1]; if (a[1] > n) n = a[1]; } else a.forEach(walk); })(geo.coordinates);
    return [(w + e) / 2, (s + n) / 2];
  };
  /** the color of a list badge: dark data colors are lightened so that the black badge text stays readable */
  const lite = (hex) => {
    const v = parseInt(hex.slice(1), 16), c = [v >> 16, (v >> 8) & 255, v & 255], k = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 < 0.5 ? 0.55 : 0;
    return "#" + c.map((x) => Math.round(x + (255 - x) * k).toString(16).padStart(2, "0")).join("");
  };
  /** a legend gradient with hard edges: one equal band per color */
  const bands = (cols) => "linear-gradient(90deg," + cols.map((c, i) => c + " " + (i * 100 / cols.length) + "% " + ((i + 1) * 100 / cols.length) + "%").join(",") + ")";
  /** several things under one click: a list of rows, each opening its own detail */
  function choose(ctx, lngLat, list, noun) {
    const node = document.createElement("div"), E = ctx.esc; node.className = "rows";
    node.innerHTML = list.map((it) => '<button type="button" class="row" data-id="' + E(it.id) + '"><i class="badge" style="background:' + E(it.badgeColor) + '">' + E(it.badge) + '</i><span class="t">' + E(it.title) + '</span><span class="s">' + E(it.sub) + "</span></button>").join("");
    node.onclick = (e) => { const r = e.target.closest(".row"); if (r) ctx.openItem(r.dataset.id); };
    ctx.panel.open({ title: list.length + " " + noun, node, lngLat });
  }

  /* ---------- NASA EONET: wildfires, volcanoes, storms, floods, dust, ice ---------- */
  const CAT = { wildfires: "#e8590c", volcanoes: "#7a1f1f", severeStorms: "#1c7ed6", floods: "#1864ab", dustHaze: "#a9742b", seaLakeIce: "#15aabf", drought: "#d9a300", landslides: "#6d4c2f", snow: "#74c0fc", tempExtremes: "#f03e3e", earthquakes: "#444", manmade: "#555", waterColor: "#12b886" };
  const SHORT = { wildfires: "Fire", volcanoes: "Volc", severeStorms: "Storm", floods: "Flood", dustHaze: "Dust", seaLakeIce: "Ice", drought: "Dry", landslides: "Slide", snow: "Snow", tempExtremes: "Temp", earthquakes: "Quake", manmade: "Man", waterColor: "Water" };
  const GROUPS = [["all", "All"], ["wildfires", "Fires"], ["severeStorms", "Storms"], ["floods", "Floods"], ["volcanoes", "Volcanoes"], ["other", "Other"]];
  const grpOf = (cat) => (["wildfires", "severeStorms", "floods", "volcanoes"].includes(cat) ? cat : "other");
  Earthdar.register({
    id: "events", cat: "hazards", label: "Natural Events", title: "NASA Natural Events", kind: "points", help: "NASA open events: wildfires, volcanoes, storms, floods, dust and ice",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      // a page can show one kind only (the Volcano Map shows the "volcanoes" events)
      const only = ctx.params.cats, volc = !!(only && only.length === 1 && only[0] === "volcanoes");
      s.grp = ctx.store.get("events.grp", "all"); if (!GROUPS.some((g) => g[0] === s.grp) || only) s.grp = "all";
      s.all = []; s.age = ["7", "30", "90"].includes(ctx.store.get("events.age", "all")) ? ctx.store.get("events.age", "all") : "all";
      ensure(map, "events", [{ id: "events", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 5, 6, 9], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 1.5,
        "circle-color": ["match", ["get", "cat"], ...Object.entries(CAT).flat(), "#666"] } }]);
      show(map, ["events"], true);
      s.filters = ctx.filters(only ? [] : [{ key: "grp", label: "Kind", value: s.grp, options: GROUPS, onChange: (v) => { s.grp = v; ctx.store.set("events.grp", v); draw(); } },
        { key: "age", label: "Started within", value: s.age, options: [["all", "All"], ["7", "7 days"], ["30", "30 days"], ["90", "90 days"]], onChange: (v) => { s.age = v; ctx.store.set("events.age", v); draw(); } }], { readout: true });
      s.filters.readout("--");
      const item = (f) => {
        const p = f.properties, c = f.geometry.coordinates, t = Date.parse(p.date);
        const rows = [["Kind", p.catTitle], ["Date", when(t)], ["Location", where(c)]];
        if (p.mag != null && p.mag !== "") rows.splice(2, 0, ["Size", Number(p.mag).toLocaleString() + (p.unit ? " " + p.unit : "")]);
        if (p.desc) rows.push(["Note", p.desc]);
        return { id: p.id, lngLat: c, time: t, cat: p.catTitle, badge: SHORT[p.cat] || "Event", badgeColor: lite(CAT[p.cat] || "#666666"), title: p.title, sub: p.catTitle + " · " + ago(t),
          detail: { title: p.title, sub: p.catTitle, rows, link: https(p.link) ? { href: p.link, label: "NASA EONET" } : null } };
      };
      function draw() {
        const cut = s.age === "all" || only ? 0 : Date.now() - Number(s.age) * 864e5;
        const shown = s.all.filter((f) => (s.grp === "all" || grpOf(f.properties.cat) === s.grp) && (!cut || Date.parse(f.properties.date) >= cut));
        map.getSource("events").setData({ type: "FeatureCollection", features: shown });
        const noun = volc ? (shown.length === 1 ? "volcano" : "volcanoes") : shown.length === 1 ? "event" : "events";
        s.filters.readout(shown.length ? "<b>" + shown.length.toLocaleString() + "</b>&nbsp;" + noun : "No " + (volc ? "volcanoes" : "events"));
        ctx.setItems(shown.map(item), { noun: volc ? "volcanoes" : "events", empty: "No open events of this kind", sorts: [["Newest", (a, b) => b.time - a.time], ["Kind", (a, b) => (a.cat < b.cat ? -1 : a.cat > b.cat ? 1 : b.time - a.time)]] });
      }
      async function load() {
        try {
          const d = await ctx.getJSON("https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&limit=400");
          if (!ctx.isOn()) return;
          const seen = new Set(), feats = [];
          d.features.forEach((f) => {
            const p = f.properties; if (!f.geometry || f.geometry.type !== "Point" || seen.has(p.id)) return;
            seen.add(p.id); feats.push({ type: "Feature", geometry: f.geometry, properties: { id: p.id, title: p.title, cat: p.categories[0].id, catTitle: p.categories[0].title, date: p.date, link: p.link, desc: p.description || "", mag: p.magnitudeValue, unit: p.magnitudeUnit || "" } });
          });
          s.all = only ? feats.filter((f) => only.includes(f.properties.cat)) : feats;
          ctx.notice(""); draw();
        } catch (e) { ctx.notice("Natural events unavailable"); s.filters.readout("Unavailable"); }
      }
      await load();
      s.refresh = setInterval(load, 15 * 60000);
      s.un = ctx.pointer("events", (e) => ctx.openItem(e.features[0].properties.id));
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.filters) s.filters.remove(); show(ctx.map, ["events"], false); },
  });

  /* ---------- GDACS: orange and red disaster alerts ---------- */
  const GD = { TC: "Cyclone", FL: "Flood", VO: "Volcano", DR: "Drought", WF: "Wildfire", EQ: "Earthquake" };
  const GD_GROUP = [["all", "All"], ["TC", "Cyclone"], ["FL", "Flood"], ["EQ", "Earthquake"], ["DR", "Drought"], ["WF", "Fire"], ["VO", "Volcano"], ["other", "Other"]];
  const GD_COL = { Red: "#e03131", Orange: "#f59f00" };
  /** one GDACS call with a time limit; throws on a bad status or a body that is not a feature list */
  async function gdacsTry(url, ms) {
    const c = typeof AbortController !== "undefined" ? new AbortController() : null, timer = c ? setTimeout(() => c.abort(), ms) : 0;
    try {
      const r = await fetch(url, c ? { signal: c.signal } : undefined);
      if (!r.ok) throw new Error(r.status);
      const d = await r.json();
      if (!d || !Array.isArray(d.features)) throw new Error("no features");
      return d;
    } finally { clearTimeout(timer); }
  }
  /** the Worker's cached copy first (/api/gdacs), then the GDACS call itself, twice (it often answers 400 once, or takes 20 to 40 s) */
  async function gdacsFetch() {
    const from = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
    const up = "https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC,FL,VO,DR,WF,EQ&fromdate=" + from + "&alertlevel=Orange;Red";
    let d = null;
    try { d = await gdacsTry("/api/gdacs", 20000); } catch (e) { /* not there yet, or failed: the call below */ }
    for (let i = 0; !d && i < 2; i++) { try { d = await gdacsTry(up, 40000); } catch (e) { if (i) throw e; } }
    return gdacsFeatures(d);
  }
  /** the GDACS GeoJSON as the layer's point features */
  function gdacsFeatures(d) {
    return ((d && d.features) || []).filter((f) => f.geometry && f.geometry.type === "Point").map((f) => { const p = f.properties; return { type: "Feature", geometry: f.geometry,
      properties: { id: p.eventtype + p.eventid, name: p.name, code: p.eventtype, type: GD[p.eventtype] || p.eventtype, level: p.alertlevel, from: p.fromdate + (/Z$/.test(p.fromdate) ? "" : "Z"), sev: p.severitydata && p.severitydata.severitytext || "", url: p.url && p.url.report } }; });
  }
  Earthdar.register({
    id: "gdacs", cat: "hazards", label: "Disaster Alerts", title: "UN and EU Disaster Alerts (GDACS)", kind: "points", help: "UN and EU orange and red disaster alerts of the last 2 weeks",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.lvl = ctx.store.get("gdacs.lvl", "all") === "Red" ? "Red" : "all"; s.typ = ctx.store.get("gdacs.typ", "all"); if (!GD_GROUP.some((g) => g[0] === s.typ)) s.typ = "all"; s.all = [];
      ensure(map, "gdacs", [{ id: "gdacs", type: "circle", paint: {
        "circle-radius": ["match", ["get", "level"], "Red", 11, 8], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 2,
        "circle-color": ["match", ["get", "level"], "Red", "#e03131", "Orange", "#f59f00", "#2f9e44"] } }]);
      show(map, ["gdacs"], true);
      s.legend = ctx.legend({ lo: "Orange", hi: "Red", grad: bands([GD_COL.Orange, GD_COL.Red]) });
      s.filters = ctx.filters([
        { key: "lvl", label: "Alert level", value: s.lvl, options: [["all", "Orange and red"], ["Red", "Red only"]], onChange: (v) => { s.lvl = v; ctx.store.set("gdacs.lvl", v); draw(); } },
        { key: "typ", label: "Kind", value: s.typ, options: GD_GROUP, onChange: (v) => { s.typ = v; ctx.store.set("gdacs.typ", v); draw(); } },
      ], { readout: true });
      s.filters.readout("--");
      const item = (f) => {
        const p = f.properties, c = f.geometry.coordinates, t = Date.parse(p.from);
        const rows = [["Alert", p.level], ["Kind", p.type], ["Since", when(t)], ["Location", where(c)]];
        if (p.sev) rows.splice(2, 0, ["Impact", p.sev]);
        return { id: p.id, lngLat: c, time: t, red: p.level === "Red" ? 1 : 0, badge: p.code, badgeColor: lite(GD_COL[p.level] || "#2f9e44"), title: p.name || p.type, sub: p.level + " · " + p.type + " · " + ago(t),
          detail: { title: p.level + " " + p.type.toLowerCase(), sub: p.name || "", rows, link: https(p.url) ? { href: p.url, label: "GDACS report" } : null } };
      };
      function draw() {
        const shown = s.all.filter((f) => (s.lvl === "all" || f.properties.level === s.lvl) && (s.typ === "all" || (s.typ === "other" ? !["TC", "FL", "EQ", "DR", "WF", "VO"].includes(f.properties.code) : f.properties.code === s.typ)));
        map.getSource("gdacs").setData({ type: "FeatureCollection", features: shown });
        s.filters.readout(shown.length ? "<b>" + shown.length + "</b>&nbsp;" + (shown.length === 1 ? "alert" : "alerts") : "No alerts");
        ctx.setItems(shown.map(item), { noun: "alerts", empty: "No alerts of this kind", sorts: [["Severity", (a, b) => b.red - a.red || b.time - a.time], ["Newest", (a, b) => b.time - a.time]] });
      }
      // the last good answer is kept in this browser (small: only the fields drawn), so a slow or failed call still shows data
      const KEEP = "gdacs.last";
      const keep = () => { try { const v = JSON.parse(ctx.store.get(KEEP, "null")); return v && Array.isArray(v.f) && v.f.length ? v : null; } catch (e) { return null; } };
      async function load() {
        try {
          s.all = await gdacsFetch();
          if (!ctx.isOn()) return;
          s.stale = Date.now(); ctx.store.set(KEEP, JSON.stringify({ t: Date.now(), f: s.all }));
          ctx.notice(""); draw();
        } catch (e) {
          if (!ctx.isOn()) return;
          const k = keep();
          if (!s.all.length && k) { s.all = k.f; s.stale = k.t; draw(); }
          if (s.all.length) ctx.notice("Showing alerts from " + ago(s.stale) + " (update failed)");
          else { ctx.notice("Disaster alerts unavailable"); s.filters.readout("Unavailable"); }
        }
      }
      // the alerts of the last good visit are drawn at once while the slow call (GDACS takes up to 40 s) runs
      { const k = keep(); if (k) { s.all = k.f; s.stale = k.t; draw(); ctx.notice("Showing alerts from " + ago(k.t) + ", updating"); } }
      load();
      s.refresh = setInterval(load, 30 * 60000);
      s.un = ctx.pointer("gdacs", (e) => ctx.openItem(e.features[0].properties.id));
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.filters) s.filters.remove(); if (s.legend) s.legend.remove(); show(ctx.map, ["gdacs"], false); },
  });

  /* ---------- tropical cyclones: NOAA IBTrACS active storms (all basins) ---------- */
  const SS = [[137, "#7d0b7d", "Cat 5"], [113, "#c2255c", "Cat 4"], [96, "#e03131", "Cat 3"], [83, "#f76707", "Cat 2"], [64, "#f59f00", "Cat 1"], [34, "#2f9e44", "Tropical storm"], [0, "#4dabf7", "Depression"]];
  const ssOf = (kt) => SS.find((s) => kt >= s[0]);
  const SHORT_SS = { "Cat 5": "C5", "Cat 4": "C4", "Cat 3": "C3", "Cat 2": "C2", "Cat 1": "C1", "Tropical storm": "TS", Depression: "TD" };
  const BASIN = { NA: "North Atlantic", EP: "East Pacific", WP: "West Pacific", NI: "North Indian", SI: "South Indian", SP: "South Pacific", SA: "South Atlantic" };
  const BASIN_TABS = [["all", "All"], ["NA", "Atlantic"], ["EP", "E Pacific", { title: "Eastern North Pacific" }], ["WP", "W Pacific", { title: "Western North Pacific: typhoons" }], ["NI", "N Indian", { title: "North Indian Ocean" }], ["SI", "S Indian", { title: "South Indian Ocean" }], ["SP", "S Pacific", { title: "South Pacific" }]];
  /** a storm passes the basin tab ("all" or a basin code) and a minimum wind in knots */
  const stormPasses = (p, basin, minKt) => (basin === "all" || p.basin === basin) && (p.kt || 0) >= (minKt || 0);
  const WIND = [["kt", 1, "kt"], ["mph", 1.15078, "mph"], ["km/h", 1.852, "km/h"]];
  const nice = (n) => (/^(UNNAMED|NOT[_ ]NAMED)$/i.test(n || "") || !n ? "Unnamed" : n.toLowerCase().replace(/(^|[ -])(\w)/g, (m, a, b) => a + b.toUpperCase()));
  Earthdar.register({
    id: "storms", cat: "hazards", label: "Storm Tracks", title: "Hurricane, Typhoon and Cyclone Tracks", kind: "points", help: "Active hurricanes, typhoons and cyclones worldwide (NOAA IBTrACS, NHC and JTWC)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.unit = Math.max(0, WIND.findIndex((u) => u[0] === ctx.store.get("storms.unit", "kt"))); s.list = [];
      ensure(map, "storms", [
        { id: "storms-line", type: "line", paint: { "line-color": "#000", "line-width": 2, "line-dasharray": [2, 1] } },
        { id: "storms-pts", type: "circle", filter: ["==", ["get", "now"], 1], paint: { "circle-radius": 9, "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
        { id: "storms-name", type: "symbol", filter: ["==", ["get", "now"], 1], layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-offset": [0, 1.4], "text-allow-overlap": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 2 } },
      ]);
      show(map, ["storms-line", "storms-pts", "storms-name"], true);
      const spd = (kt) => Math.round(kt * WIND[s.unit][1]) + " " + WIND[s.unit][2];
      s.legend = ctx.legend({ lo: "Depression", hi: "Cat 5", grad: bands(SS.slice().reverse().map((x) => x[1])), unit: WIND[s.unit][0], onUnit: () => { s.unit = (s.unit + 1) % WIND.length; ctx.store.set("storms.unit", WIND[s.unit][0]); s.legend.update({ unit: WIND[s.unit][0] }); publish(); } });
      s.basin = BASIN_TABS.some((b) => b[0] === ctx.params.basin) ? ctx.params.basin : "all"; s.cat = "0"; s.feats = [];
      s.filters = ctx.filters([
        { key: "basin", label: "Ocean basin", value: s.basin, options: BASIN_TABS, onChange: (v) => { s.basin = v; draw(); } },
        { key: "cat", label: "Strength", value: s.cat, options: [["0", "All"], ["34", "Storm+", { title: "Tropical storm (34 kt, 39 mph) and stronger" }], ["64", "Hurricane+", { title: "Hurricane, typhoon or cyclone strength: Category 1 (64 kt, 74 mph) and stronger" }], ["96", "Major", { title: "Category 3 (96 kt, 111 mph) and stronger" }]], onChange: (v) => { s.cat = v; draw(); } },
      ], { readout: true }); s.filters.readout("--");
      const item = (p) => {
        const c = [p.lon, p.lat], t = Date.parse(p.time);
        const rows = [["Class", p.cls], ["Wind", spd(p.kt)]];
        if (p.pres) rows.push(["Pressure", Number(p.pres) + " mb"]);
        rows.push(["Basin", BASIN[p.basin] || p.basin || "--"], ["Position", where(c)], ["Observed", when(t) + " (" + ago(t) + ")"]);
        const nhc = p.basin === "NA" || p.basin === "EP";
        return { id: p.id, lngLat: c, time: t, kt: p.kt, badge: SHORT_SS[p.cls], badgeColor: lite(p.color), title: nice(p.name), sub: p.cls + " · " + spd(p.kt) + " · " + (BASIN[p.basin] || ""),
          detail: { title: nice(p.name), sub: p.cls, rows, link: nhc ? { href: "https://www.nhc.noaa.gov/", label: "National Hurricane Center" } : { href: "https://www.ncei.noaa.gov/products/international-best-track-archive", label: "NOAA IBTrACS" } } };
      };
      const shown = () => s.list.filter((p) => stormPasses(p, s.basin, Number(s.cat)));
      function publish() {
        const l = shown(), n = l.length;
        s.filters.readout(n ? "<b>" + n + "</b>&nbsp;active " + (n === 1 ? "storm" : "storms") : s.list.length ? "No storms match" : "No active storms");
        ctx.setItems(l.map(item), { noun: "storms", empty: s.list.length ? "No storms match these filters" : "No active storms", sorts: [["Strongest", (a, b) => b.kt - a.kt], ["Newest", (a, b) => b.time - a.time], ["Name", (a, b) => String(a.title).localeCompare(b.title)], ["Basin", (a, b) => String(a.basin || "").localeCompare(b.basin || "") || b.kt - a.kt]] });
      }
      // the map shows the storms that pass the basin and strength filters, with their tracks
      function draw() {
        const ids = new Set(shown().map((p) => p.id));
        map.getSource("storms").setData({ type: "FeatureCollection", features: s.feats.filter((f) => ids.has(f.properties.sid)) });
        publish();
      }
      async function load() {
        try {
          // the storms active now and their tracks, from the site's events job (NOAA IBTrACS, NHC and JTWC; src/worker.js /api/storms/active)
          const d = await ctx.getJSON("/api/storms/active");
          if (!ctx.isOn()) return;
          const feats = [];
          s.list = [];
          (d.storms || []).forEach((st) => {
            const pts = st.track.filter((c) => isFinite(c[0]) && isFinite(c[1]));
            if (!pts.length) return;
            const last = pts[pts.length - 1], t = new Date(last[4]);
            if (Date.now() - t.getTime() > 10 * 864e5) return;   // no position for 10 days: finished
            const kt = Number(last[2]) || 0, c = ssOf(kt), pres = last[3] ? String(last[3]) : "";
            feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: pts.map((c) => [c[0], c[1]]) }, properties: { now: 0, sid: st.id } });
            feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [last[0], last[1]] }, properties: { now: 1, sid: st.id, id: st.id, name: st.name || "UNNAMED", kt, cls: c[2], color: c[1], pres, time: t.toISOString() } });
            s.list.push({ id: st.id, name: st.name, basin: st.basin, lat: last[1], lon: last[0], kt, cls: c[2], color: c[1], pres, time: t.toISOString() });
          });
          s.feats = feats;
          ctx.notice(""); draw();
        } catch (e) { ctx.notice("Storm tracks unavailable"); s.filters.readout("Unavailable"); }
      }
      // a storm page (/hurricanes/<year>/<name>) draws that storm's whole track (params.event: { id, name, active, track: [[lng, lat, kt, time]] });
      // the live feed of active storms is loaded only while the storm itself is active
      const ev = ctx.params.event && Array.isArray(ctx.params.event.track) && ctx.params.event.track.length ? ctx.params.event : null;
      if (ev) {
        ensure(map, "storm-ev", [
          { id: "storm-ev-line", type: "line", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": "#000", "line-width": 2.5 } },
          { id: "storm-ev-pts", type: "circle", filter: ["==", ["get", "k"], "pt"], paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 3, 6, 6], "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 1 } },
          { id: "storm-ev-last", type: "circle", filter: ["==", ["get", "k"], "last"], paint: { "circle-radius": 9, "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
          { id: "storm-ev-name", type: "symbol", filter: ["==", ["get", "k"], "last"], layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-offset": [0, 1.4], "text-allow-overlap": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 2 } },
        ]);
        show(map, ["storm-ev-line", "storm-ev-pts", "storm-ev-last", "storm-ev-name"], true);
        // one line without jumps over the date line (longitudes continue past 180)
        let prev = null;
        const coords = ev.track.map((p) => { let x = p[0]; if (prev != null) { while (x - prev > 180) x -= 360; while (prev - x > 180) x += 360; } prev = x; return [x, p[1]]; });
        const pts = ev.track.map((p, i) => { const c = ssOf(p[2] || 0); return { type: "Feature", geometry: { type: "Point", coordinates: coords[i] }, properties: { k: i === ev.track.length - 1 ? "last" : "pt", i, color: c[1], name: nice(ev.name) } }; });
        map.getSource("storm-ev").setData({ type: "FeatureCollection", features: [{ type: "Feature", geometry: { type: "LineString", coordinates: coords }, properties: {} }].concat(pts) });
        const peak = ev.track.reduce((a, p) => Math.max(a, p[2] || 0), 0), pc = ssOf(peak), last = ev.track[ev.track.length - 1];
        const ptDetail = (i) => { const p = ev.track[i], c = ssOf(p[2] || 0); ctx.detail({ lngLat: coords[i], key: "storm-ev", title: nice(ev.name), sub: c[2], rows: [["Time", when(Date.parse(p[3]))], ["Wind", spd(p[2] || 0)], ["Class", c[2]], ["Position", where([p[0], p[1]])]] }); };
        s.evPublish = () => s.filters.readout("<b>" + ctx.esc(nice(ev.name)) + "</b> · peak " + pc[2] + " · " + spd(peak) + (ev.active ? " · Active" : ""));
        if (!ev.active) {
          s.evPublish();
          ctx.setItems([{ id: "storm-ev", lngLat: coords[coords.length - 1], time: Date.parse(last[3]), kt: peak, badge: SHORT_SS[pc[2]], badgeColor: lite(pc[1]), title: nice(ev.name), sub: pc[2] + " · " + spd(peak),
            detail: { title: nice(ev.name), sub: "Peak " + pc[2], rows: [["Peak wind", spd(peak)], ["First tracked", when(Date.parse(ev.track[0][3]))], ["Last tracked", when(Date.parse(last[3]))], ["Track points", String(ev.track.length)]] } }], { noun: "storm" });
        }
        s.unEv = ctx.pointer("storm-ev-pts", (e) => ptDetail(e.features[0].properties.i));
        s.unEv2 = ctx.pointer("storm-ev-last", () => ptDetail(ev.track.length - 1));
      }
      if (!ev || ev.active) {
        await load();
        s.refresh = setInterval(load, 30 * 60000);
        s.un = ctx.pointer("storms-pts", (e) => ctx.openItem(e.features[0].properties.id));
      }
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); [s.un, s.unEv, s.unEv2].forEach((u) => u && u()); if (s.filters) s.filters.remove(); if (s.legend) s.legend.remove(); show(ctx.map, ["storms-line", "storms-pts", "storms-name", "storm-ev-line", "storm-ev-pts", "storm-ev-last", "storm-ev-name"], false); },
  });

  /* ---------- NWS storm warnings: the official polygons of tornado, severe thunderstorm, flash flood, extreme wind and special marine warnings ----------
     The same open source as the US Alerts layer below (api.weather.gov: CORS open, public domain, edge-cached for 5 s), read by the browser itself, so nothing runs on our side.
     The polygons are the National Weather Service's own: never redrawn, merged or invented here. Only fetched while the view touches US territory. Drawn above the radar
     with a black casing, an outline and a light fill in the colors of the NWS warning displays; a click opens the warning text. The SPC outlook layer (severe.js) reuses the helpers below. */
  window.EarthdarHaz = { ensure, show, https, when, ago, left, where, centre, lite, bands, choose };
  const NWS_AREAS = [[-180, 17, -64, 72], [172, 50, 180, 56], [143, 12, 147, 21], [-171, -15, -168, -13]];   // the United States and its territories: where an NWS warning can exist
  const NWS_BASE = window.EARTHDAR_NWS_BASE || "https://api.weather.gov/alerts/active";                      // (a test can point it at a saved file)
  const SW = [   // [id, NWS event, tab label, outline color, draw order (the last is on top), list badge, tab tooltip]
    ["tor", "Tornado Warning", "Tornado", "#ff0000", 5, "TOR", "Tornado Warning: a tornado is happening or about to"],
    ["eww", "Extreme Wind Warning", "Wind", "#ff5c00", 4, "EWW", "Extreme Wind Warning: a hurricane's eyewall or a derecho is about to hit"],
    ["svr", "Severe Thunderstorm Warning", "Severe", "#ffa500", 3, "SVR", "Severe Thunderstorm Warning: wind of 58 mph or more or hail of 1 inch or more"],
    ["smw", "Special Marine Warning", "Marine", "#ffe14d", 2, "SMW", "Special Marine Warning: a storm over the water with strong wind or waterspouts"],
    ["ffw", "Flash Flood Warning", "Flood", "#0b8a38", 1, "FFW", "Flash Flood Warning: flooding is happening or about to"],
  ].map((a) => ({ id: a[0], ev: a[1], label: a[2], color: a[3], rank: a[4], badge: a[5], tip: a[6] }));
  const SW_MORE = { id: "more", label: "More", color: "#4dabf7", rank: 0, badge: "SPS", tip: "Special Weather Statements, Snow Squall and Dust Storm Warnings that have an outline", events: ["Special Weather Statement", "Snow Squall Warning", "Dust Storm Warning"] };
  const SW_BY_EV = {}; SW.forEach((t) => { SW_BY_EV[t.ev] = t; }); SW_MORE.events.forEach((e) => { SW_BY_EV[e] = SW_MORE; });
  const SW_ON = "tor,eww,svr,smw,ffw";
  // on the main radar a flash flood outline is cyan: the green of the other maps is lost on green rain
  if (window.Earthdar && Earthdar.page.ui) SW.forEach((t) => { if ((t.id || t[0]) === "ffw") { if (t.id) t.color = "#35f0ff"; else t[3] = "#35f0ff"; } });
  const nwsUrl = (events) => NWS_BASE + "?status=actual&message_type=alert,update&event=" + events.map(encodeURIComponent).join(",");
  const inNws = (map) => {
    const b = map.getBounds(), s = b.getSouth(), n = b.getNorth(); let w = b.getWest(), e = b.getEast();
    if (map.getZoom() < 2 || e < w || e - w >= 340) return true;
    return NWS_AREAS.some((a) => s <= a[3] && n >= a[1] && [-360, 0, 360].some((k) => w + k <= a[2] && e + k >= a[0]));
  };
  const cap1 = (t) => (t ? t.charAt(0).toUpperCase() + t.slice(1).toLowerCase() : "");
  /** one NWS alert (GeoJSON feature) -> what the layer draws and lists; null when it has no outline, is a cancellation or has ended */
  function swParse(f, now) {
    const p = f.properties || {}, g = f.geometry, t = SW_BY_EV[p.event];
    if (!t || !g || !/Polygon$/.test(g.type) || p.messageType === "Cancel") return null;
    const ends = Date.parse(p.ends || p.expires || "") || 0;
    if (ends && ends < now) return null;
    const par = p.parameters || {}, one = (k) => (par[k] && par[k][0]) || "", text = p.description || "";
    const vt = /\.([A-Z]{4})\.([A-Z]{2})\.([A-Z])\.(\d{4})\./.exec(one("VTEC"));
    const block = (k) => { const m = new RegExp("(?:^|\\n)\\s*" + k + "\\.\\.\\.([\\s\\S]*?)(?:\\n\\s*\\n|$)", "i").exec(text); return m ? m[1].replace(/\s+/g, " ").trim() : ""; };
    const tdmg = one("tornadoDamageThreat"), sdmg = one("thunderstormDamageThreat"), fdmg = one("flashFloodDamageThreat");
    let tag = "";
    if (tdmg === "CATASTROPHIC" || /TORNADO EMERGENCY/i.test(text)) tag = "Tornado emergency";
    else if (fdmg === "CATASTROPHIC" || /FLASH FLOOD EMERGENCY/i.test(text)) tag = "Flash flood emergency";
    else if (t.id === "tor" && (tdmg === "CONSIDERABLE" || /PARTICULARLY DANGEROUS SITUATION/i.test(text))) tag = "PDS tornado warning";
    else if (t.id === "svr" && sdmg) tag = sdmg === "DESTRUCTIVE" ? "Destructive storm" : "Considerable damage";
    else if (t.id === "ffw" && fdmg === "CONSIDERABLE") tag = "Considerable damage";
    const office = (one("AWIPSidentifier").slice(-3) || (vt ? vt[1].slice(1) : "")).toUpperCase();
    return { id: "sw:" + (p.id || f.id), key: vt ? vt[1] + vt[2] + vt[3] + vt[4] : "", t, geometry: g, p, sent: Date.parse(p.sent || p.effective || "") || 0, ends, tag, em: tag ? 1 : 0, office,
      hazard: block("HAZARD"), source: block("SOURCE"), impact: block("IMPACT"),
      det: one("tornadoDetection") || one("flashFloodDetection"), gust: one("maxWindGust"), windThreat: one("windThreat"), hail: one("maxHailSize"), hailThreat: one("hailThreat") };
  }
  Earthdar.register({
    id: "storm-warn", cat: "hazards", label: "Storm Warnings", title: "Tornado and Severe Thunderstorm Warnings (NWS)", kind: "overlay", help: "Official National Weather Service tornado, severe thunderstorm and flash flood warnings, drawn as outlines (United States)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      if (!document.querySelector('link[href="/css/severe.css"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/css/severe.css"; document.head.appendChild(l); }   // the panel's warning text
      const saved = ctx.store.get("storm-warn.on", SW_ON).split(",");
      s.shown = new Set(SW.concat([SW_MORE]).map((t) => t.id).filter((id) => saved.includes(id)));
      s.main = []; s.more = null; s.items = new Map(); s.at = 0; s.lastFetch = 0;
      ensure(map, "stormwarn", [
        { id: "sw-fill", type: "fill", paint: { "fill-color": ["get", "color"], "fill-opacity": Earthdar.page.ui ? ["case", ["==", ["get", "em"], 1], 0.14, 0.02] : ["case", ["==", ["get", "em"], 1], 0.34, 0.14] } },
        { id: "sw-casing", type: "line", layout: { "line-join": "round" }, paint: { "line-color": "#000", "line-opacity": 0.55, "line-width": ["interpolate", ["linear"], ["zoom"], 2, ["case", ["==", ["get", "em"], 1], 4.4, 2.8], 6, ["case", ["==", ["get", "em"], 1], 6.4, 4.4], 10, ["case", ["==", ["get", "em"], 1], 7.6, 5.4]] } },
        { id: "sw-line", type: "line", layout: { "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 2, ["case", ["==", ["get", "em"], 1], 2.4, 1.2], 6, ["case", ["==", ["get", "em"], 1], 4.2, 2.4], 10, ["case", ["==", ["get", "em"], 1], 5.2, 3.2]] } },
      ]);
      // zoomed out (the radar opens on the whole Atlantic) a warning is a few pixels: one dot per warning until the outline is big enough to see
      ensure(map, "stormwarn-pt", [{ id: "sw-dot", type: "circle", maxzoom: 4.9, layout: { "circle-sort-key": ["get", "rank"] }, paint: { "circle-color": ["get", "color"], "circle-stroke-color": "#000",
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, ["case", ["==", ["get", "em"], 1], 6.5, 4.5], 4.8, ["case", ["==", ["get", "em"], 1], 8, 6]], "circle-stroke-width": ["case", ["==", ["get", "em"], 1], 2.4, 1.6],
        "circle-opacity": ["interpolate", ["linear"], ["zoom"], 3.8, 1, 4.9, 0], "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 3.8, 1, 4.9, 0] } }]);
      // the main radar: thinner, so the edges that neighbors share do not add up to a thick band over the rain
      if (Earthdar.page.ui) { map.setPaintProperty("sw-line", "line-width", ["interpolate", ["linear"], ["zoom"], 4, ["case", ["==", ["get", "em"], 1], 2.4, 1.2], 10, ["case", ["==", ["get", "em"], 1], 4.4, 2.4]]); map.setPaintProperty("sw-casing", "line-width", ["interpolate", ["linear"], ["zoom"], 4, ["case", ["==", ["get", "em"], 1], 4, 2.4], 10, ["case", ["==", ["get", "em"], 1], 6.4, 4]]); }
      const LAYERS = ["sw-fill", "sw-casing", "sw-line", "sw-dot"];
      show(map, LAYERS, true);

      /* ---- the bar: one toggle per kind of warning (the swatch is the legend) and the count ---- */
      const bar = () => {
        if (s.filters) return;
        s.filters = ctx.filters([{ key: "kinds", label: "US warnings", multi: true, value: [...s.shown],
          options: SW.concat([SW_MORE]).map((t) => [t.id, t.label, { color: t.color, title: t.tip }]),
          onChange: (v, on) => { if (on) s.shown.add(v); else s.shown.delete(v); ctx.store.set("storm-warn.on", [...s.shown].join(",")); if (v === "more" && on && !s.more) load(true); else draw(); } }], { readout: true });
      };
      const noBar = () => { if (s.filters) { s.filters.remove(); s.filters = null; } };

      /* ---- data ---- */
      async function load(force) {
        if (!ctx.isOn()) return;
        if (!inNws(map)) { s.out = true; draw(); return; }
        s.out = false;
        if (!force && Date.now() - s.lastFetch < 20000) { draw(); return; }
        if (document.hidden && s.lastFetch && !force) return;
        s.lastFetch = Date.now();
        try {
          const d = await ctx.getJSON(nwsUrl(SW.map((t) => t.ev)));
          let more = s.more;
          if (s.shown.has("more")) { const m = await ctx.getJSON(nwsUrl(SW_MORE.events)); more = m.features || []; }
          if (!ctx.isOn()) return;
          s.main = d.features || []; s.more = more; s.at = Date.now(); s.failed = false; ctx.notice(""); draw();
        } catch (e) { s.lastFetch = 0; s.failed = !s.at; ctx.notice("NWS warnings unavailable"); if (s.failed) draw(); }
      }

      /* ---- drawing: the newest message of each warning (a statement that updates a warning replaces it), the most severe on top ---- */
      function draw() {
        if (!ctx.isOn()) return;
        const src = map.getSource("stormwarn"); if (!src) return;
        const dots = map.getSource("stormwarn-pt");
        if (s.out) { noBar(); src.setData(empty()); if (dots) dots.setData(empty()); ctx.setItems([], { quiet: true }); return; }
        bar();
        const now = Date.now(), byKey = new Map(), all = [];
        (s.main || []).concat(s.shown.has("more") && s.more ? s.more : []).forEach((f) => {
          const a = swParse(f, now); if (!a) return;
          const old = a.key && byKey.get(a.key);
          if (old) { if (a.sent >= old.sent) { all[all.indexOf(old)] = a; byKey.set(a.key, a); } return; }
          if (a.key) byKey.set(a.key, a);
          all.push(a);
        });
        const shown = all.filter((a) => s.shown.has(a.t.id)).sort((x, y) => x.t.rank - y.t.rank || y.ends - x.ends);
        src.setData({ type: "FeatureCollection", features: shown.map((a) => ({ type: "Feature", geometry: a.geometry, properties: { id: a.id, color: a.t.color, em: a.em } })) });
        if (dots) dots.setData({ type: "FeatureCollection", features: shown.map((a) => ({ type: "Feature", geometry: { type: "Point", coordinates: centre(a.geometry) }, properties: { id: a.id, color: a.t.color, em: a.em, rank: a.t.rank + a.em * 10 } })) });
        const list = shown.map(item); s.items = new Map(list.map((x) => [x.id, x]));
        const n = shown.length, by = {}; shown.forEach((a) => { by[a.t.label] = (by[a.t.label] || 0) + 1; });
        s.filters.readout(n ? "<b>" + n.toLocaleString() + "</b>&nbsp;" + (n === 1 ? "warning" : "warnings") : s.failed ? "Unavailable" : !s.at ? "Loading" : all.length ? "0 of " + all.length.toLocaleString() : "No warnings",   // "No warnings" only when that is known
          (n ? Object.entries(by).map(([k, v]) => v + " " + k.toLowerCase()).join(", ") + ". " : "") + "Official NWS warnings" + (s.at ? ", read " + when(s.at) : ""));
        ctx.setItems(list, { noun: "warnings", empty: "No warnings right now", quiet: true, sorts: [["Severity", (a, b) => b.rank - a.rank || a.ends - b.ends], ["Ends soon", (a, b) => a.ends - b.ends], ["Newest", (a, b) => b.sent - a.sent]] });
      }
      function item(a) {
        const p = a.p, c = centre(a.geometry), t = a.t, rows = [];
        const add = (k, v) => { if (v) rows.push([k, v]); };
        add("Alert", a.tag);
        add("Issued", a.sent ? when(a.sent) + " (" + ago(a.sent) + ")" : "");
        add("Expires", a.ends ? when(a.ends) + " · " + left(a.ends) : "Further notice");
        add("Hazard", a.hazard); add("Source", a.source.length > 200 ? a.source.slice(0, 199) + "…" : a.source);
        add("Detection", cap1(a.det));
        add("Wind", a.gust ? a.gust.toLowerCase() + (a.windThreat ? " · " + a.windThreat.toLowerCase() : "") : "");
        add("Hail", a.hail ? Number(a.hail).toFixed(2).replace(/0$/, "") + " in" + (a.hailThreat ? " · " + a.hailThreat.toLowerCase() : "") : "");
        add("Area", (p.areaDesc || "").length > 240 ? p.areaDesc.slice(0, 239) + "…" : p.areaDesc);
        add("Issued by", p.senderName);
        // the full NWS text, unchanged, closed under one heading so that the link stays in sight
        const parts = [["Warning text", p.description], ["What to do", p.instruction]].filter((x) => x[1]);
        const body = parts.length ? '<details class="txt"><summary>Warning text</summary>' + parts.map((x, i) => (i ? '<h3 class="lbl">' + E(x[0]) + "</h3>" : "") + '<p class="long">' + E(x[1]) + "</p>").join("") + "</details>" : "";
        const href = a.office ? "https://forecast.weather.gov/wwamap/wwatxtget.php?cwa=" + encodeURIComponent(a.office) + "&wwa=" + encodeURIComponent(p.event) : "https://www.weather.gov/alerts";
        return { id: a.id, lngLat: c, rank: t.rank + (a.em ? 10 : 0), ends: a.ends || 9e15, sent: a.sent, badge: t.badge, badgeColor: t.color, title: p.event + (a.tag ? " · " + a.tag : ""),
          sub: (p.areaDesc || "").split(";")[0].slice(0, 38) + (a.ends ? " · " + left(a.ends) : ""),
          detail: { title: p.event, sub: p.headline || "", rows, body, link: { href, label: "Official NWS warning text" } } };
      }

      load(true);
      s.refresh = setInterval(load, 60000); s.tick = setInterval(draw, 30000);
      const onMove = () => { if (!ctx.isOn()) return; const was = s.out; load(was && inNws(map)); };
      const onSee = () => { if (!document.hidden && ctx.isOn() && Date.now() - s.lastFetch > 60000) load(true); };
      map.on("moveend", onMove); document.addEventListener("visibilitychange", onSee);
      s.off = () => { map.off("moveend", onMove); document.removeEventListener("visibilitychange", onSee); };
      let last = null;
      const click = (e) => {   // a dot and an outline can both answer one click: handle it once, with everything under the pointer
        if (e.originalEvent === last) return; last = e.originalEvent;
        const ids = [...new Set(map.queryRenderedFeatures(e.point, { layers: ["sw-dot", "sw-fill"] }).map((f) => f.properties.id))], list = ids.map((id) => s.items.get(id)).filter(Boolean).sort((a, b) => b.rank - a.rank || a.ends - b.ends);
        if (list.length > 1) choose(ctx, e.lngLat, list, "warnings here"); else if (list.length) ctx.openItem(list[0].id, { move: false });
      };
      const un = ["sw-dot", "sw-fill"].map((l) => ctx.pointer(l, click)); s.un = () => un.forEach((f) => f());
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); clearInterval(s.tick); if (s.off) s.off(); if (s.un) s.un(); if (s.filters) s.filters.remove(); s.filters = null; show(ctx.map, ["sw-fill", "sw-casing", "sw-line", "sw-dot"], false); },
  });

  /* ---------- US severe weather alerts (NWS) ---------- */
  /** the kind of an NWS alert from its event name (a tab of the US Alerts layer) */
  const ALERT_KINDS = [["tornado", "Tornado", /tornado/i], ["storm", "Thunderstorm", /thunderstorm/i], ["flood", "Flood", /flood|hydrologic/i], ["winter", "Winter", /winter|snow|blizzard|ice|freez|frost|wind chill|sleet|lake effect/i],
    ["heat", "Heat", /heat/i], ["marine", "Marine", /marine|gale|storm warning|small craft|surf|rip current|tsunami|coastal|lakeshore|seas/i], ["fire", "Fire", /fire|red flag/i], ["wind", "Wind", /wind|dust|fog|smoke|air quality/i]];
  const alertKind = (event) => { const k = ALERT_KINDS.find((x) => x[2].test(event || "")); return k ? k[0] : "other"; };
  ALERT_KINDS.push(["other", "Other", /$^/]);
  const SEV = { Extreme: [4, "#e03131", "Extreme"], Severe: [3, "#f76707", "Severe"], Moderate: [2, "#fcc419", "Moderate"] }, SEV_MIN = [1, "#74c0fc", "Minor"];
  Earthdar.register({
    id: "alerts", cat: "hazards", label: "US Alerts", title: "US Severe Weather Alerts", kind: "overlay", help: "US severe and extreme weather warnings (National Weather Service)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.sev = ctx.store.get("alerts.sev", "Extreme,Severe"); if (!["Extreme,Severe", "Extreme,Severe,Moderate", "Extreme,Severe,Moderate,Minor"].includes(s.sev)) s.sev = "Extreme,Severe"; s.kind = "all"; s.raw = [];
      ensure(map, "alerts", [
        { id: "alerts-fill", type: "fill", paint: { "fill-color": ["match", ["get", "severity"], "Extreme", "#e03131", "Severe", "#f76707", "#f59f00"], "fill-opacity": 0.5 } },
        { id: "alerts-line", type: "line", paint: { "line-color": "#000", "line-width": 1 } },
      ]);
      show(map, ["alerts-fill", "alerts-line"], true);
      s.legend = ctx.legend({ lo: "Moderate", hi: "Extreme", grad: bands([SEV.Moderate[1], SEV.Severe[1], SEV.Extreme[1]]) });
      s.filters = ctx.filters([{ key: "sev", label: "Severity", value: s.sev, options: [["Extreme,Severe", "Severe+"], ["Extreme,Severe,Moderate", "Moderate+"], ["Extreme,Severe,Moderate,Minor", "All"]], onChange: (v) => { s.sev = v; ctx.store.set("alerts.sev", v); load(); } },
        { key: "kind", label: "Type of warning", value: "all", options: [["all", "All"]].concat(ALERT_KINDS.map((k) => [k[0], k[1]])), onChange: (v) => { s.kind = v; draw(); } }], { readout: true });
      s.filters.readout("USA");
      s.items = new Map();
      const item = (f) => {
        const p = f.properties, c = centre(f.geometry), sv = SEV[p.severity] || SEV_MIN, ends = Date.parse(p.ends || "");
        const rows = [["Severity", p.severity || "--"], ["Area", p.area || "--"], ["Until", ends ? when(ends) : "Further notice"]];
        if (p.sender) rows.push(["Issued by", p.sender]);
        return { id: p.id, lngLat: c, rank: sv[0], ends: ends || 9e15, badge: sv[2], badgeColor: sv[1], title: p.event, sub: (p.area || "").split(";")[0].slice(0, 44) + (ends ? " · " + left(ends) : ""),
          detail: { title: p.event, sub: p.headline || "", rows, link: { href: "https://www.weather.gov/alerts", label: "NWS alerts" } } };
      };
      async function load() {
        try {
          const d = await ctx.getJSON("https://api.weather.gov/alerts/active?status=actual&severity=" + s.sev);
          if (!ctx.isOn()) return;
          const feats = d.features.filter((f) => f.geometry).map((f) => ({ type: "Feature", geometry: f.geometry, properties: { id: f.id, event: f.properties.event, severity: f.properties.severity, headline: f.properties.headline, area: f.properties.areaDesc, ends: f.properties.ends || f.properties.expires, sender: f.properties.senderName } }));
          s.raw = feats; draw(); ctx.notice("");
        } catch (e) { ctx.notice("US alerts unavailable"); }
      }
      function draw() {
        try {
          const feats = s.kind === "all" ? s.raw : s.raw.filter((f) => alertKind(f.properties.event) === s.kind);
          map.getSource("alerts").setData({ type: "FeatureCollection", features: feats });
          const list = feats.map(item); s.items = new Map(list.map((x) => [x.id, x]));
          s.filters.readout("USA · " + (feats.length ? "<b>" + feats.length.toLocaleString() + "</b>&nbsp;" + (feats.length === 1 ? "warning" : "warnings") : "No warnings"));
          ctx.setItems(list, { noun: "warnings", empty: "No warnings right now", sorts: [["Severity", (a, b) => b.rank - a.rank || a.ends - b.ends], ["Ends soon", (a, b) => a.ends - b.ends]] });
        } catch (e) { ctx.notice("US alerts unavailable"); }
      }
      load(); s.refresh = setInterval(load, 120000);
      s.un = ctx.pointer("alerts-fill", (e) => {
        const ids = [...new Set(e.features.map((f) => f.properties.id))], list = ids.map((id) => s.items.get(id)).filter(Boolean).sort((a, b) => b.rank - a.rank || a.ends - b.ends);
        if (list.length > 1) choose(ctx, e.lngLat, list, "warnings here"); else if (list.length) ctx.openItem(list[0].id);
      });
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.filters) s.filters.remove(); if (s.legend) s.legend.remove(); show(ctx.map, ["alerts-fill", "alerts-line"], false); },
  });
  if (typeof module !== "undefined" && module.exports) module.exports = { gdacsFeatures, stormPasses, BASIN_TABS, alertKind };
})();
