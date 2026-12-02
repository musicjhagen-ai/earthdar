/* Earthquakes: USGS worldwide feed or EMSC. The quakes are a list in the side panel (ctx.setItems); a dot or a row opens the detail there; the filters are the bottom bar (ctx.filters).
   params.source ("usgs" | "emsc"): the Earthquakes product chooses the feed in its Source cell (core.js), so the layer shows no Source tabs of its own. */
Earthdar.register({
  id: "quakes", cat: "hazards", label: "Earthquakes", title: "Live Earthquake Map", kind: "points", help: "Earthquakes colored by depth and sized by magnitude (USGS or EMSC)",
  on(ctx) {
    const map = ctx.map, s = ctx.state;
    s.range = ctx.store.get("q.range", "day"); s.min = ctx.store.get("q.min", "2.5"); s.src = ctx.params.source === "emsc" || ctx.params.source === "usgs" ? ctx.params.source : ctx.store.get("q.src", "usgs");
    if (!map.getSource("quakes")) {
      map.addSource("quakes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "quakes", type: "circle", source: "quakes", paint: {
        "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "mag"], 0], 1, 3, 3, 6, 5, 14, 7, 30],
        "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "depth"], 0], 0, "#ffd000", 70, "#ff7a00", 300, "#d1001f", 700, "#6a0013"],
        "circle-opacity": 0.8, "circle-stroke-color": "#000", "circle-stroke-width": 1 } });
    }
    map.setLayoutProperty("quakes", "visibility", "visible");
    ctx.legend({ key: "quake-depth", lo: "0 km", hi: "700 km", grad: "linear-gradient(90deg,#ffd000,#ff7a00 10%,#d1001f 43%,#6a0013)" });
    s.filters = ctx.filters([
      { key: "range", label: "Time range", value: s.range, options: [["hour", "Hour"], ["day", "Day"], ["week", "Week"], ["month", "Month"]], onChange: (v) => { s.range = v; ctx.store.set("q.range", v); load(); } },
      { key: "min", label: "Magnitude", value: s.min, options: [["all", "All"], ["2.5", "2.5+"], ["4.5", "4.5+"]], onChange: (v) => { s.min = v; ctx.store.set("q.min", v); load(); } },
    ].concat(ctx.params.source ? [] : [{ key: "src", label: "Source", value: s.src, options: [["usgs", "USGS"], ["emsc", "EMSC"]], onChange: (v) => { s.src = v; ctx.store.set("q.src", v); load(); } }]));
    async function emsc(s) {
      const ms = { hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6 }[s.range], mm = s.min === "all" ? 0 : s.min;
      const r = await ctx.getJSON("https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=1000&orderby=time&minmag=" + mm + "&starttime=" + new Date(Date.now() - ms).toISOString().slice(0, 19));
      const features = r.features.map((f) => ({ type: "Feature", id: f.id, geometry: { type: "Point", coordinates: [f.geometry.coordinates[0], f.geometry.coordinates[1]] },
        properties: { id: String(f.id || f.properties.source_id), mag: f.properties.mag, place: f.properties.flynn_region, time: Date.parse(f.properties.time), depth: f.properties.depth, tsunami: 0, url: "https://www.emsc-csem.org/Earthquake_information/earthquake.php?id=" + f.properties.source_id } }));
      return { type: "FeatureCollection", count: features.length, features };
    }
    async function usgs(s) {
      const d = await ctx.getJSON("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/" + s.min + "_" + s.range + ".geojson");
      const features = d.features.map((f) => ({ type: "Feature", id: f.id, geometry: f.geometry,
        properties: { id: String(f.id), mag: f.properties.mag, place: f.properties.place, time: f.properties.time, depth: f.geometry && f.geometry.coordinates ? f.geometry.coordinates[2] : null, tsunami: f.properties.tsunami || 0, url: f.properties.url } }));
      return { type: "FeatureCollection", count: features.length, features };
    }
    const depthColor = (d) => (d < 70 ? "#ffd000" : d < 300 ? "#ff7a00" : d < 700 ? "#d1001f" : "#6a0013");
    const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; };
    const item = (f) => { const p = f.properties, E = ctx.esc; return {
      id: p.id, lngLat: f.geometry.coordinates, time: p.time, mag: p.mag || 0,
      badge: Number(p.mag).toFixed(1), badgeColor: depthColor(p.depth || 0), title: p.place || "Unknown place", sub: ago(p.time) + " · " + Math.round(p.depth || 0) + " km deep",
      detail: { title: "M" + Number(p.mag).toFixed(1), sub: p.place || "", rows: [["Time", new Date(p.time).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })], ["Depth", Math.round(p.depth || 0) + " km"], ["Location", f.geometry.coordinates[1].toFixed(2) + ", " + f.geometry.coordinates[0].toFixed(2)]].concat(Number(p.tsunami) ? [["Tsunami", "Message issued"]] : []), link: /^https:\/\//.test(p.url || "") ? { href: p.url, label: "Details" } : null },
    }; };
    async function load() {
      try {
        const d = s.src === "emsc" ? await emsc(s) : await usgs(s);
        map.getSource("quakes").setData(d);
        ctx.setItems(d.features.map(item), { noun: "quakes", empty: "No quakes in this range", sorts: [["Newest", (a, b) => b.time - a.time], ["Largest", (a, b) => b.mag - a.mag]] });
        ctx.notice("");
      } catch (e) { ctx.notice("Earthquakes unavailable"); }
    }
    load();
    s.refresh = setInterval(load, 60000);
    s.un = ctx.pointer("quakes", (e) => {
      ctx.openItem(e.features[0].properties.id);
    });
  },
  off(ctx) {
    clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un();
    if (ctx.map.getLayer("quakes")) ctx.map.setLayoutProperty("quakes", "visibility", "none");
  },
});
