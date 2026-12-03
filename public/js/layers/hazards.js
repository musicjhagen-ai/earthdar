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
      s.all = [];
      ensure(map, "events", [{ id: "events", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 5, 6, 9], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 1.5,
        "circle-color": ["match", ["get", "cat"], ...Object.entries(CAT).flat(), "#666"] } }]);
      show(map, ["events"], true);
      s.filters = ctx.filters(only ? [] : [{ key: "grp", label: "Kind", value: s.grp, options: GROUPS, onChange: (v) => { s.grp = v; ctx.store.set("events.grp", v); draw(); } }], { readout: true });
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
        const shown = s.all.filter((f) => s.grp === "all" || grpOf(f.properties.cat) === s.grp);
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
  const GD_GROUP = [["all", "All"], ["TC", "Cyclone"], ["FL", "Flood"], ["EQ", "Quake"], ["other", "Other"]];
  const GD_COL = { Red: "#e03131", Orange: "#f59f00" };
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
        { key: "lvl", label: "Alert level", value: s.lvl, options: [["all", "All"], ["Red", "Red"]], onChange: (v) => { s.lvl = v; ctx.store.set("gdacs.lvl", v); draw(); } },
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
        const shown = s.all.filter((f) => (s.lvl === "all" || f.properties.level === s.lvl) && (s.typ === "all" || (s.typ === "other" ? !["TC", "FL", "EQ"].includes(f.properties.code) : f.properties.code === s.typ)));
        map.getSource("gdacs").setData({ type: "FeatureCollection", features: shown });
        s.filters.readout(shown.length ? "<b>" + shown.length + "</b>&nbsp;" + (shown.length === 1 ? "alert" : "alerts") : "No alerts");
        ctx.setItems(shown.map(item), { noun: "alerts", empty: "No alerts of this kind", sorts: [["Severity", (a, b) => b.red - a.red || b.time - a.time], ["Newest", (a, b) => b.time - a.time]] });
      }
      async function load() {
        try {
          const from = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
          const d = await ctx.getJSON("https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC,FL,VO,DR,WF,EQ&fromdate=" + from + "&alertlevel=Orange;Red");
          if (!ctx.isOn()) return;
          s.all = (d.features || []).filter((f) => f.geometry && f.geometry.type === "Point").map((f) => { const p = f.properties; return { type: "Feature", geometry: f.geometry,
            properties: { id: p.eventtype + p.eventid, name: p.name, code: p.eventtype, type: GD[p.eventtype] || p.eventtype, level: p.alertlevel, from: p.fromdate + (/Z$/.test(p.fromdate) ? "" : "Z"), sev: p.severitydata && p.severitydata.severitytext || "", url: p.url && p.url.report } }; });
          ctx.notice(""); draw();
        } catch (e) { ctx.notice("Disaster alerts unavailable"); s.filters.readout("Unavailable"); }
      }
      await load();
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
  const WIND = [["kt", 1, "kt"], ["mph", 1.15078, "mph"], ["km/h", 1.852, "km/h"]];
  const nice = (n) => (/^(UNNAMED|NOT[_ ]NAMED)$/i.test(n || "") || !n ? "Unnamed" : n.toLowerCase().replace(/(^|[ -])(\w)/g, (m, a, b) => a + b.toUpperCase()));
  Earthdar.register({
    id: "storms", cat: "hazards", label: "Storm Tracks", title: "Hurricane, Typhoon and Cyclone Tracks", kind: "points", help: "Active hurricanes, typhoons and cyclones worldwide (NOAA IBTrACS)",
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
      s.filters = ctx.filters([], { readout: true }); s.filters.readout("--");
      const item = (p) => {
        const c = [p.lon, p.lat], t = Date.parse(p.time);
        const rows = [["Class", p.cls], ["Wind", spd(p.kt)]];
        if (p.pres) rows.push(["Pressure", Number(p.pres) + " mb"]);
        rows.push(["Basin", BASIN[p.basin] || p.basin || "--"], ["Position", where(c)], ["Observed", when(t) + " (" + ago(t) + ")"]);
        const nhc = p.basin === "NA" || p.basin === "EP";
        return { id: p.id, lngLat: c, time: t, kt: p.kt, badge: SHORT_SS[p.cls], badgeColor: lite(p.color), title: nice(p.name), sub: p.cls + " · " + spd(p.kt) + " · " + (BASIN[p.basin] || ""),
          detail: { title: nice(p.name), sub: p.cls, rows, link: nhc ? { href: "https://www.nhc.noaa.gov/", label: "National Hurricane Center" } : { href: "https://www.ncei.noaa.gov/products/international-best-track-archive", label: "NOAA IBTrACS" } } };
      };
      function publish() {
        const n = s.list.length;
        s.filters.readout(n ? "<b>" + n + "</b>&nbsp;active " + (n === 1 ? "storm" : "storms") : "No active storms");
        ctx.setItems(s.list.map(item), { noun: "storms", empty: "No active storms", sorts: [["Strongest", (a, b) => b.kt - a.kt], ["Newest", (a, b) => b.time - a.time]] });
      }
      async function load() {
        try {
          const r = await fetch("https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/csv/ibtracs.ACTIVE.list.v04r01.csv");
          if (!r.ok) throw new Error(r.status);
          const txt = await r.text();
          if (!ctx.isOn()) return;
          const rows = txt.trim().split("\n").slice(2).map((r) => r.split(","));
          const by = {};
          rows.forEach((c) => { (by[c[0]] = by[c[0]] || []).push(c); });
          const feats = [];
          s.list = [];
          Object.values(by).forEach((pts) => {
            pts.sort((a, b) => (a[6] < b[6] ? -1 : 1));
            const last = pts[pts.length - 1], t = new Date(last[6].replace(" ", "T") + "Z");
            if (Date.now() - t.getTime() > 10 * 864e5) return;   // finished storms
            const kt = Number(last[23]) || Number(last[10]) || 0, c = ssOf(kt);
            feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: pts.map((c) => [Number(c[9]), Number(c[8])]).filter((c) => isFinite(c[0]) && isFinite(c[1])) }, properties: { now: 0 } });
            feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [Number(last[9]), Number(last[8])] }, properties: { now: 1, id: last[0], name: (last[5] || "UNNAMED"), kt, cls: c[2], color: c[1], pres: last[24] || last[11] || "", time: t.toISOString() } });
            s.list.push({ id: last[0], name: last[5], basin: last[3], lat: Number(last[8]), lon: Number(last[9]), kt, cls: c[2], color: c[1], pres: (last[24] || last[11] || "").trim(), time: t.toISOString() });
          });
          map.getSource("storms").setData({ type: "FeatureCollection", features: feats });
          ctx.notice(""); publish();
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

  /* ---------- US severe weather alerts (NWS) ---------- */
  const SEV = { Extreme: [4, "#e03131", "Extreme"], Severe: [3, "#f76707", "Severe"], Moderate: [2, "#fcc419", "Moderate"] }, SEV_MIN = [1, "#74c0fc", "Minor"];
  Earthdar.register({
    id: "alerts", cat: "hazards", label: "US Alerts", title: "US Severe Weather Alerts", kind: "overlay", help: "US severe and extreme weather warnings (National Weather Service)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.sev = ctx.store.get("alerts.sev", "Extreme,Severe"); if (!["Extreme,Severe", "Extreme,Severe,Moderate"].includes(s.sev)) s.sev = "Extreme,Severe";
      ensure(map, "alerts", [
        { id: "alerts-fill", type: "fill", paint: { "fill-color": ["match", ["get", "severity"], "Extreme", "#e03131", "Severe", "#f76707", "#f59f00"], "fill-opacity": 0.35 } },
        { id: "alerts-line", type: "line", paint: { "line-color": "#000", "line-width": 1 } },
      ]);
      show(map, ["alerts-fill", "alerts-line"], true);
      s.legend = ctx.legend({ lo: "Moderate", hi: "Extreme", grad: bands([SEV.Moderate[1], SEV.Severe[1], SEV.Extreme[1]]) });
      s.filters = ctx.filters([{ key: "sev", label: "Severity", value: s.sev, options: [["Extreme,Severe", "Severe+"], ["Extreme,Severe,Moderate", "Moderate+"]], onChange: (v) => { s.sev = v; ctx.store.set("alerts.sev", v); load(); } }], { readout: true });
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
          map.getSource("alerts").setData({ type: "FeatureCollection", features: feats });
          const list = feats.map(item); s.items = new Map(list.map((x) => [x.id, x]));
          s.filters.readout("USA · " + (feats.length ? "<b>" + feats.length.toLocaleString() + "</b>&nbsp;" + (feats.length === 1 ? "warning" : "warnings") : "No warnings"));
          ctx.setItems(list, { noun: "warnings", empty: "No warnings right now", sorts: [["Severity", (a, b) => b.rank - a.rank || a.ends - b.ends], ["Ends soon", (a, b) => a.ends - b.ends]] });
          ctx.notice("");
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
})();
