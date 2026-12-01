/* Hazard layers: NASA EONET open events, GDACS disaster alerts, tropical cyclones (NOAA IBTrACS), US severe weather alerts (NWS). All keyless and open to browsers. */
(function () {
  "use strict";
  const empty = () => ({ type: "FeatureCollection", features: [] });
  function ensure(map, id, layers) {
    if (map.getSource(id)) return;
    map.addSource(id, { type: "geojson", data: empty() });
    layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l)));
  }
  function show(map, ids, on) { ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); }); }
  const link = (E, u) => (/^https:\/\//.test(u || "") ? "<a href='" + E(u) + "' target='_blank' rel='noopener'>Details</a>" : "");

  /* ---------- NASA EONET: wildfires, volcanoes, storms, floods, dust, ice ---------- */
  const CAT = { wildfires: "#e8590c", volcanoes: "#7a1f1f", severeStorms: "#1c7ed6", floods: "#1864ab", dustHaze: "#a9742b", seaLakeIce: "#15aabf", drought: "#d9a300", landslides: "#6d4c2f", snow: "#74c0fc", tempExtremes: "#f03e3e", earthquakes: "#444", manmade: "#555", waterColor: "#12b886" };
  Earthdar.register({
    id: "events", cat: "hazards", label: "Natural Events", title: "NASA Natural Events", kind: "points", help: "NASA open events: wildfires, volcanoes, storms, floods, dust and ice",
    async on(ctx) {
      const map = ctx.map;
      ensure(map, "events", [{ id: "events", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 5, 6, 9], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 1.5,
        "circle-color": ["match", ["get", "cat"], ...Object.entries(CAT).flat(), "#666"] } }]);
      show(map, ["events"], true);
      const d = await ctx.getJSON("https://eonet.gsfc.nasa.gov/api/v3/events/geojson?status=open&limit=400");
      if (!ctx.isOn()) return;
      const seen = new Set(), feats = [];
      d.features.forEach((f) => {
        const p = f.properties; if (!f.geometry || f.geometry.type !== "Point" || seen.has(p.id)) return;
        seen.add(p.id); feats.push({ type: "Feature", geometry: f.geometry, properties: { title: p.title, cat: p.categories[0].id, catTitle: p.categories[0].title, date: p.date, link: p.link, desc: p.description || "" } });
      });
      // a page can show one kind only (the Volcano Map shows the "volcanoes" events)
      const only = ctx.params.cats, shown = only ? feats.filter((f) => only.includes(f.properties.cat)) : feats;
      map.getSource("events").setData({ type: "FeatureCollection", features: shown });
      ctx.dock("n").innerHTML = '<div class="readout"><b>' + shown.length + "</b>&nbsp;" + (only && only.length === 1 && only[0] === "volcanoes" ? "volcanoes" : "open events") + "</div>";
      ctx.state.un = ctx.pointer("events", (e) => {
        const p = e.features[0].properties, E = ctx.esc;
        ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.title) + "</b>" + E(p.catTitle) + "<div class='m'>" + new Date(p.date).toLocaleString() + "</div>" + link(E, p.link));
      });
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); show(ctx.map, ["events"], false); },
  });

  /* ---------- GDACS: orange and red disaster alerts ---------- */
  const GD = { TC: "Cyclone", FL: "Flood", VO: "Volcano", DR: "Drought", WF: "Wildfire", EQ: "Earthquake" };
  Earthdar.register({
    id: "gdacs", cat: "hazards", label: "Disaster Alerts", title: "UN and EU Disaster Alerts (GDACS)", kind: "points", help: "UN and EU orange and red disaster alerts of the last 2 weeks",
    async on(ctx) {
      const map = ctx.map;
      ensure(map, "gdacs", [{ id: "gdacs", type: "circle", paint: {
        "circle-radius": ["match", ["get", "level"], "Red", 11, 8], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 2,
        "circle-color": ["match", ["get", "level"], "Red", "#e03131", "Orange", "#f59f00", "#2f9e44"] } }]);
      show(map, ["gdacs"], true);
      const from = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
      const d = await ctx.getJSON("https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC,FL,VO,DR,WF,EQ&fromdate=" + from + "&alertlevel=Orange;Red");
      if (!ctx.isOn()) return;
      const feats = (d.features || []).filter((f) => f.geometry && f.geometry.type === "Point").map((f) => ({ type: "Feature", geometry: f.geometry,
        properties: { name: f.properties.name, type: GD[f.properties.eventtype] || f.properties.eventtype, level: f.properties.alertlevel, from: f.properties.fromdate, text: f.properties.htmldescription ? f.properties.htmldescription.replace(/<[^>]*>/g, "") : "", url: f.properties.url && f.properties.url.report } }));
      map.getSource("gdacs").setData({ type: "FeatureCollection", features: feats });
      ctx.dock("n").innerHTML = '<div class="readout"><b>' + feats.length + "</b>&nbsp;alerts</div>";
      ctx.state.un = ctx.pointer("gdacs", (e) => {
        const p = e.features[0].properties, E = ctx.esc;
        ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.level) + " " + E(p.type) + "</b>" + E(p.name || "") + "<div class='m'>" + E((p.text || "").slice(0, 180)) + "</div>" + link(E, p.url));
      });
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); show(ctx.map, ["gdacs"], false); },
  });

  /* ---------- tropical cyclones: NOAA IBTrACS active storms (all basins) ---------- */
  const SS = [[137, "#7d0b7d", "Cat 5"], [113, "#c2255c", "Cat 4"], [96, "#e03131", "Cat 3"], [83, "#f76707", "Cat 2"], [64, "#f59f00", "Cat 1"], [34, "#2f9e44", "Tropical storm"], [0, "#4dabf7", "Depression"]];
  const ssOf = (kt) => SS.find((s) => kt >= s[0]);
  Earthdar.register({
    id: "storms", cat: "hazards", label: "Storm Tracks", title: "Hurricane, Typhoon and Cyclone Tracks", kind: "points", help: "Active hurricanes, typhoons and cyclones worldwide (NOAA IBTrACS)",
    async on(ctx) {
      const map = ctx.map;
      ensure(map, "storms", [
        { id: "storms-line", type: "line", paint: { "line-color": "#000", "line-width": 2, "line-dasharray": [2, 1] } },
        { id: "storms-pts", type: "circle", filter: ["==", ["get", "now"], 1], paint: { "circle-radius": 9, "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
        { id: "storms-name", type: "symbol", filter: ["==", ["get", "now"], 1], layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-offset": [0, 1.4], "text-allow-overlap": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 2 } },
      ]);
      show(map, ["storms-line", "storms-pts", "storms-name"], true);
      const txt = await (await fetch("https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/csv/ibtracs.ACTIVE.list.v04r01.csv")).text();
      if (!ctx.isOn()) return;
      const rows = txt.trim().split("\n").slice(2).map((r) => r.split(","));
      const by = {};
      rows.forEach((c) => { (by[c[0]] = by[c[0]] || []).push(c); });
      const feats = [];
      Object.values(by).forEach((pts) => {
        pts.sort((a, b) => (a[6] < b[6] ? -1 : 1));
        const last = pts[pts.length - 1], t = new Date(last[6].replace(" ", "T") + "Z");
        if (Date.now() - t.getTime() > 10 * 864e5) return;   // finished storms
        const kt = Number(last[23]) || Number(last[10]) || 0, s = ssOf(kt);
        feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: pts.map((c) => [Number(c[9]), Number(c[8])]).filter((c) => isFinite(c[0]) && isFinite(c[1])) }, properties: { now: 0 } });
        feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [Number(last[9]), Number(last[8])] }, properties: { now: 1, name: (last[5] || "UNNAMED"), kt, cls: s[2], color: s[1], pres: last[24] || last[11] || "", time: t.toISOString() } });
      });
      map.getSource("storms").setData({ type: "FeatureCollection", features: feats });
      const n = feats.filter((f) => f.properties.now).length;
      ctx.dock("n").innerHTML = '<div class="readout"><b>' + n + "</b>&nbsp;active " + (n === 1 ? "storm" : "storms") + "</div>";
      ctx.state.un = ctx.pointer("storms-pts", (e) => {
        const p = e.features[0].properties, E = ctx.esc;
        ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.name) + "</b>" + E(p.cls) + "<div class='m'>" + Math.round(p.kt) + " kt (" + Math.round(p.kt * 1.852) + " km/h)" + (p.pres ? "<br>" + E(p.pres) + " mb" : "") + "<br>" + new Date(p.time).toLocaleString() + "</div>");
      });
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); show(ctx.map, ["storms-line", "storms-pts", "storms-name"], false); },
  });

  /* ---------- US severe weather alerts (NWS) ---------- */
  Earthdar.register({
    id: "alerts", cat: "hazards", label: "US Alerts", title: "US Severe Weather Alerts", kind: "overlay", help: "US severe and extreme weather warnings (National Weather Service)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.sev = ctx.store.get("alerts.sev", "Extreme,Severe");
      ensure(map, "alerts", [
        { id: "alerts-fill", type: "fill", paint: { "fill-color": ["match", ["get", "severity"], "Extreme", "#e03131", "Severe", "#f76707", "#f59f00"], "fill-opacity": 0.35 } },
        { id: "alerts-line", type: "line", paint: { "line-color": "#000", "line-width": 1 } },
      ]);
      show(map, ["alerts-fill", "alerts-line"], true);
      const root = ctx.dock("sev");
      root.innerHTML = '<div class="tabs"><button data-v="Extreme,Severe">Severe</button><button data-v="Extreme,Severe,Moderate">+ Moderate</button></div><div class="readout">USA</div>';
      const out = root.querySelector(".readout");
      const marks = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === s.sev)));
      async function load() {
        try {
          const d = await ctx.getJSON("https://api.weather.gov/alerts/active?status=actual&severity=" + s.sev);
          if (!ctx.isOn()) return;
          const feats = d.features.filter((f) => f.geometry).map((f) => ({ type: "Feature", geometry: f.geometry, properties: { event: f.properties.event, severity: f.properties.severity, headline: f.properties.headline, area: f.properties.areaDesc, ends: f.properties.ends || f.properties.expires } }));
          map.getSource("alerts").setData({ type: "FeatureCollection", features: feats });
          out.innerHTML = "USA · <b>" + feats.length + "</b>&nbsp;warnings"; ctx.notice("");
        } catch (e) { ctx.notice("US alerts unavailable"); }
      }
      root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s.sev = v; ctx.store.set("alerts.sev", v); marks(); load(); });
      marks(); load(); s.refresh = setInterval(load, 120000);
      s.un = ctx.pointer("alerts-fill", (e) => {
        const p = e.features[0].properties, E = ctx.esc;
        ctx.popup(e.lngLat, "<b>" + E(p.event) + "</b>" + E(p.headline || "") + "<div class='m'>" + E((p.area || "").slice(0, 160)) + "<br>until " + (p.ends ? new Date(p.ends).toLocaleString() : "further notice") + "</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); show(ctx.map, ["alerts-fill", "alerts-line"], false); },
  });
})();
