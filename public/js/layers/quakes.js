/* Earthquakes: USGS worldwide feed or EMSC. The quakes are a list in the side panel (ctx.setItems); a dot or a row opens the detail there; the filters are the bottom bar (ctx.filters).
   params.source ("usgs" | "emsc"): the Earthquakes product chooses the feed in its Source cell (core.js), so the layer shows no Source tabs of its own. */
const RANGES = [["hour", "Hour"], ["day", "Day"], ["week", "Week"], ["month", "Month"], ["year", "Year", { title: "The last 365 days, magnitude 4.5 and up (USGS archive)" }], ["decades", "1900+", { title: "Every magnitude 6 and larger quake since 1900 (USGS archive)" }]];
const DEPTH = { shallow: [-100, 70], mid: [70, 300], deep: [300, 1000] };
// pages of one region list only their own quakes: [west, south, east, north]; they open on a week, because a day can be empty there
const REGION = { "japan-earthquakes": [122, 24, 150, 46] };
// the USGS GeoJSON (feed or FDSN) as the layer's features
const usgsFeatures = (d) => d.features.map((f) => ({ type: "Feature", id: f.id, geometry: f.geometry,
  properties: { id: String(f.id), mag: f.properties.mag, place: f.properties.place, time: f.properties.time, depth: f.geometry && f.geometry.coordinates ? f.geometry.coordinates[2] : null, tsunami: f.properties.tsunami || 0, url: f.properties.url } }));
Earthdar.register({
  id: "quakes", cat: "hazards", label: "Earthquakes", title: "Live Earthquake Map", kind: "points", help: "Earthquakes colored by depth and sized by magnitude (USGS or EMSC)",
  on(ctx) {
    const map = ctx.map, s = ctx.state;
    s.range = ctx.store.get("q.range", REGION[(window.Earthdar.page || {}).slug] ? "week" : "day"); s.min = ctx.store.get("q.min", "2.5");
    if (!RANGES.some((r) => r[0] === s.range)) s.range = "day";
    if (!["all", "2.5", "4.5", "6"].includes(s.min)) s.min = "2.5";
    s.depth = "all"; s.sel = null; s.all = []; s.slider = null; s.sliderKey = "";
    // a page of one region (japan-earthquakes, or params.bbox = [west, south, east, north]) lists and counts only its own quakes
    const bbox = Array.isArray(ctx.params.bbox) && ctx.params.bbox.length === 4 ? ctx.params.bbox : (REGION[(window.Earthdar.page || {}).slug] || null); s.src = ctx.params.source === "emsc" || ctx.params.source === "usgs" ? ctx.params.source : ctx.store.get("q.src", "usgs");
    // an earthquake page (/earthquakes/<date-mag-place>) marks its quake (params.event: { id, lon, lat, mag, depth, time, place }) and opens on a range that holds it
    const ev = ctx.params.event && isFinite(ctx.params.event.lon) && isFinite(ctx.params.event.lat) ? ctx.params.event : null;
    if (ev) { const age = Date.now() - ev.time; s.range = age < 864e5 ? "day" : age < 6048e5 ? "week" : "month"; s.min = age < 6048e5 ? "2.5" : "4.5"; }
    if (!map.getSource("quakes")) {
      map.addSource("quakes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "quakes", type: "circle", source: "quakes", paint: {
        "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "mag"], 0], 1, 3, 3, 6, 5, 14, 7, 30],
        "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "depth"], 0], 0, "#ffd000", 70, "#ff7a00", 300, "#d1001f", 700, "#6a0013"],
        "circle-opacity": 0.8, "circle-stroke-color": "#000", "circle-stroke-width": 1 } });
    }
    map.setLayoutProperty("quakes", "visibility", "visible");
    if (ev) {
      if (!map.getSource("quake-ev")) {
        map.addSource("quake-ev", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        const r = ["+", ["interpolate", ["linear"], ["get", "mag"], 1, 3, 3, 6, 5, 14, 7, 30], 7];
        map.addLayer({ id: "quake-ev", type: "circle", source: "quake-ev", paint: { "circle-radius": r, "circle-opacity": 0, "circle-stroke-color": "#000", "circle-stroke-width": 4 } });
        map.addLayer({ id: "quake-ev-in", type: "circle", source: "quake-ev", paint: { "circle-radius": r, "circle-opacity": 0, "circle-stroke-color": "#2fb457", "circle-stroke-width": 2 } });
        map.addLayer({ id: "quake-ev-name", type: "symbol", source: "quake-ev", layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-offset": [0, 2.2], "text-anchor": "top", "text-allow-overlap": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 2 } });
      }
      map.getSource("quake-ev").setData({ type: "Feature", geometry: { type: "Point", coordinates: [ev.lon, ev.lat] }, properties: { mag: Number(ev.mag) || 0, label: "M" + Number(ev.mag).toFixed(1) } });
      ["quake-ev", "quake-ev-in", "quake-ev-name"].forEach((id) => map.setLayoutProperty(id, "visibility", "visible"));
      s.unEv = ctx.pointer("quake-ev", () => {
        if (ctx.openItem(String(ev.id))) return;   // in the feed: its own detail
        ctx.detail({ lngLat: [ev.lon, ev.lat], title: "M" + Number(ev.mag).toFixed(1), sub: ev.place || "", rows: [["Time", new Date(ev.time).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })], ["Depth", Math.round(ev.depth || 0) + " km"], ["Location", ev.lat.toFixed(2) + ", " + ev.lon.toFixed(2)]] });
      });
    }
    ctx.legend({ key: "quake-depth", lo: "Depth 0 km", hi: "700 km", grad: "linear-gradient(90deg,#ffd000,#ff7a00 10%,#d1001f 43%,#6a0013)" });
    const eff = () => (s.range === "decades" ? "6" : s.range === "year" && (s.min === "all" || s.min === "2.5") ? "4.5" : s.min);
    s.filters = ctx.filters([
      { key: "range", label: "Time range", value: s.range, options: RANGES, onChange: (v) => { s.range = v; if (!ev) ctx.store.set("q.range", v); s.filters.set("min", eff()); load(); } },
      { key: "min", label: "Magnitude", value: eff(), options: [["all", "All"], ["2.5", "2.5+"], ["4.5", "4.5+"], ["6", "6+", { title: "Magnitude 6 and larger: the strong and major earthquakes" }]], onChange: (v) => { s.min = v; if (!ev) ctx.store.set("q.min", v); s.filters.set("min", eff()); load(); } },
      { key: "depth", label: "Depth", value: "all", options: [["all", "All"], ["shallow", "Shallow", { title: "Under 70 km" }], ["mid", "Mid", { title: "70 to 300 km" }], ["deep", "Deep", { title: "300 km and deeper" }]], onChange: (v) => { s.depth = v; apply(true); } },
    ].concat(ctx.params.source ? [] : [{ key: "src", label: "Source", value: s.src, options: [["usgs", "USGS"], ["emsc", "EMSC"]], onChange: (v) => { s.src = v; ctx.store.set("q.src", v); load(); } }]), { readout: true });
    async function emsc(s) {
      const ms = { hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6 }[s.range], mm = s.min === "all" ? 0 : s.min;
      const r = await ctx.getJSON("https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=1000&orderby=time&minmag=" + mm + "&starttime=" + new Date(Date.now() - ms).toISOString().slice(0, 19));
      const features = r.features.map((f) => ({ type: "Feature", id: f.id, geometry: { type: "Point", coordinates: [f.geometry.coordinates[0], f.geometry.coordinates[1]] },
        properties: { id: String(f.id || f.properties.source_id), mag: f.properties.mag, place: f.properties.flynn_region, time: Date.parse(f.properties.time), depth: f.properties.depth, tsunami: 0, url: "https://www.emsc-csem.org/Earthquake_information/earthquake.php?id=" + f.properties.source_id } }));
      return { type: "FeatureCollection", count: features.length, features };
    }
    async function usgs(s) {
      const d = await ctx.getJSON("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/" + (s.min === "6" ? "4.5" : s.min) + "_" + s.range + ".geojson");
      const features = usgsFeatures(d).filter((f) => !(Number(s.min) >= 6) || f.properties.mag >= 6);
      return { type: "FeatureCollection", count: features.length, features };
    }
    const depthColor = (d) => (d < 70 ? "#ffd000" : d < 300 ? "#ff7a00" : d < 700 ? "#d1001f" : "#6a0013");
    const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + " min ago" : m < 1440 ? Math.round(m / 60) + " h ago" : m < 86400 ? Math.round(m / 1440) + " d ago" : new Date(t).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" }); };
    const item = (f) => { const p = f.properties, E = ctx.esc; return {
      id: p.id, lngLat: f.geometry.coordinates, time: p.time, mag: p.mag || 0,
      badge: Number(p.mag).toFixed(1), badgeColor: depthColor(p.depth || 0), title: p.place || "Unknown place", sub: ago(p.time) + " · " + Math.round(p.depth || 0) + " km deep",
      detail: { title: "M" + Number(p.mag).toFixed(1), sub: p.place || "", rows: [["Time", new Date(p.time).toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "numeric", minute: "2-digit" })], ["Depth", Math.round(p.depth || 0) + " km"], ["Location", f.geometry.coordinates[1].toFixed(2) + ", " + f.geometry.coordinates[0].toFixed(2)]].concat(Number(p.tsunami) ? [["Tsunami", "Message issued"]] : []), link: /^https:\/\//.test(p.url || "") ? { href: p.url, label: "Details" } : null },
    }; };
    // the USGS archive (FDSN event service, public domain): a year of M4.5+ or every M6+ since 1900, for a visitor who goes back past the live feeds
    async function archive(s, minmag) {
      const start = s.range === "decades" ? "1900-01-01" : new Date(Date.now() - 365 * 864e5).toISOString().slice(0, 10);
      const b = bbox ? "&minlongitude=" + bbox[0] + "&minlatitude=" + bbox[1] + "&maxlongitude=" + bbox[2] + "&maxlatitude=" + bbox[3] : "";
      const d = await ctx.getJSON("https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&orderby=time&limit=20000&minmagnitude=" + minmag + "&starttime=" + start + b);
      return usgsFeatures(d);
    }
    // what the slider and the filters leave: the time range (days), the depth class and the magnitude
    const lo = () => Number(eff() === "all" ? 0 : eff());
    const dayMs = 864e5;
    function expr() {
      const f = ["all"];
      if (lo() > 0) f.push([">=", ["coalesce", ["get", "mag"], 0], lo()]);
      const dp = DEPTH[s.depth];
      if (dp) { f.push([">=", ["coalesce", ["get", "depth"], 0], dp[0]]); f.push(["<", ["coalesce", ["get", "depth"], 0], dp[1]]); }
      if (s.sel) { f.push([">=", ["get", "time"], s.sel[0] * dayMs]); f.push(["<", ["get", "time"], (s.sel[1] + 1) * dayMs]); }
      return f.length > 1 ? f : null;
    }
    function shown() {
      const dp = DEPTH[s.depth];
      return s.all.filter((f) => { const p = f.properties, m = p.mag || 0, d = p.depth || 0;
        return m >= lo() && (!dp || (d >= dp[0] && d < dp[1])) && (!s.sel || (p.time >= s.sel[0] * dayMs && p.time < (s.sel[1] + 1) * dayMs)); });
    }
    // final = false while a slider handle moves (only the map filter), true when it is let go or something else changed (the list and the count too)
    function apply(final) {
      if (map.getLayer("quakes")) map.setFilter("quakes", expr());
      if (!final) return;
      const list = shown(), n = list.length;
      s.filters.readout(n ? "<b>" + n.toLocaleString() + "</b>&nbsp;" + (n === 1 ? "quake" : "quakes") + (n >= 20000 ? "+" : "") : "No quakes", s.range === "year" ? "A year shows magnitude 4.5 and up" : s.range === "decades" ? "Since 1900 shows magnitude 6 and up (USGS archive)" : "");
      ctx.setItems(list.map(item), { noun: "quakes", empty: "No quakes in this range", sorts: [["Newest", (a, b) => b.time - a.time], ["Largest", (a, b) => b.mag - a.mag]] });
    }
    // the slider spans the days of the loaded data (not shown for an hour or a day); it is made again only when the range, source or magnitude changed
    function slider() {
      const key = s.range + "|" + s.src + "|" + eff() + "|" + (s.all.length ? 1 : 0);
      if (s.sliderKey === key) return;
      s.sliderKey = key;
      if (s.slider) { s.slider.destroy(); s.slider = null; }
      s.sel = null;
      if (!ctx.range || s.range === "hour" || s.range === "day" || !s.all.length) return;
      const today = Math.floor(Date.now() / dayMs);
      let first = today; s.all.forEach((f) => { const d = Math.floor(f.properties.time / dayMs); if (d < first) first = d; });
      if (s.range === "decades") first = Math.floor(Date.UTC(1900, 0, 1) / dayMs);
      const long = today - first > 800, fmtDay = (d) => new Date(d * dayMs).toLocaleDateString([], long ? { year: "numeric", month: "short", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" });
      const full = (d) => new Date(d * dayMs).toLocaleDateString([], { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" });
      s.slider = ctx.range({ min: first, max: today, step: 1, value: [first, today], label: "Dates", from: "From", to: "To", fmt: fmtDay,
        sub: (a, b) => (a === first && b === today ? "" : full(a) + " to " + full(b)),
        onChange: (v, final) => { s.sel = v[0] <= first && v[1] >= today ? null : [v[0], v[1]]; apply(final); } });
    }
    async function load() {
      try {
        let feats;
        if (s.range === "year" || s.range === "decades") feats = await archive(s, s.range === "decades" ? 6 : 4.5);
        else { const d = s.src === "emsc" ? await emsc(s) : await usgs(s); feats = d.features; }
        if (bbox) feats = feats.filter((f) => { const c = f.geometry.coordinates; return c[0] >= bbox[0] && c[0] <= bbox[2] && c[1] >= bbox[1] && c[1] <= bbox[3]; });
        s.all = feats;
        map.getSource("quakes").setData({ type: "FeatureCollection", features: feats });
        slider();
        apply(true);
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
    clearInterval(ctx.state.refresh); if (ctx.state.slider) ctx.state.slider.destroy(); if (ctx.state.filters) ctx.state.filters.remove(); if (ctx.state.un) ctx.state.un(); if (ctx.state.unEv) ctx.state.unEv();
    ["quakes", "quake-ev", "quake-ev-in", "quake-ev-name"].forEach((id) => { if (ctx.map.getLayer(id)) ctx.map.setLayoutProperty(id, "visibility", "none"); });
  },
});

if (typeof module !== "undefined" && module.exports) module.exports = { usgsFeatures, DEPTH, REGION, RANGES };
