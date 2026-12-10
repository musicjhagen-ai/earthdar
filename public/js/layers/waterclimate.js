/* Water and climate: California reservoir storage, US lake levels, sea level rise, and Koppen-Geiger climate zones.
   Data (small static files in /data/static/, plus one live tile service):
     reservoirs.json    California Department of Water Resources, CDEC (public data), built by pipeline/static/build-reservoirs.mjs
     lake-levels.json   USGS Water Services daily values (US government, public domain), built by pipeline/static/build-lakes.mjs
     koppen*.png/.json  Beck et al. 2018 (CC BY 4.0), built by pipeline/static/build-koppen.py
     sea level rise     NOAA Office for Coastal Management tile service (public domain), 0 to 6 feet above mean higher high water in half-foot steps; tiles are fetched from coast.noaa.gov
   Saved in the browser (ctx.store): reservoirs.level, lakes.change, slr.ft, climate.group. */
(function () {
  "use strict";
  const E = typeof window !== "undefined" ? window.Earthdar : null;

  /* ---------- pure functions (tools/waterclimate.test.mjs) ---------- */
  const nf = (n) => Math.round(n).toLocaleString("en-US");
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dayText = (iso) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ""); return m ? MON[+m[2] - 1] + " " + +m[3] + ", " + m[1] : iso || ""; };
  const signed = (n, d) => (n < 0 ? "-" : "+") + Math.abs(n).toFixed(d);
  /** "MC CLURE (EXCHEQUER)" -> "McClure (Exchequer)", "DONNELL'S" -> "Donnell's" */
  const titleCase = (s) => String(s).toLowerCase().replace(/(^|[\s(\-\/])([a-z])/g, (m, a, c) => a + c.toUpperCase()).replace(/\bMc ([A-Z])/g, "Mc$1");
  /** percent full (0 to 100 and a little over) or null */
  const pctFull = (storage, capacity) => (capacity > 0 && storage >= 0 ? (storage / capacity) * 100 : null);
  const FULL_BANDS = [[25, "#c92a2a"], [50, "#f59f00"], [75, "#94d82d"], [90, "#1c9ac9"], [Infinity, "#1b4f9c"]];
  /** color of a percent-full value: red (low) to deep blue (full) */
  const fullColor = (p) => { if (p == null) return "#9aa0a6"; for (const b of FULL_BANDS) if (p < b[0]) return b[1]; return "#1b4f9c"; };
  /** the level filter of the reservoirs: all | low (under 50%) | mid (50 to 90%) | high (90% and over) */
  const levelOf = (p) => (p == null ? "" : p < 50 ? "low" : p < 90 ? "mid" : "high");
  /** a stepped CSS gradient from [[upper bound, color]] bands (the last bound is the top of the scale) */
  function stepGrad(bands, top) {
    let lo = 0; const out = [];
    bands.forEach((b) => { const hi = Math.min(100, (Math.min(b[0], top) / top) * 100); out.push(b[1] + " " + lo + "% " + hi + "%"); lo = hi; });
    return "linear-gradient(90deg," + out.join(",") + ")";
  }
  const CHG_BANDS = [[-2, "#c92a2a"], [-0.5, "#f59f00"], [0.5, "#adb5bd"], [2, "#4dabf7"], [Infinity, "#1864ab"]];
  /** color of a one-week change in feet: falling red and orange, steady gray, rising blue */
  const changeColor = (d) => (d == null ? "#9aa0a6" : d <= -2 ? CHG_BANDS[0][1] : d <= -0.5 ? CHG_BANDS[1][1] : d < 0.5 ? CHG_BANDS[2][1] : d < 2 ? CHG_BANDS[3][1] : CHG_BANDS[4][1]);
  /** the change filter of the lakes: fall (0.5 ft or more down) | steady | rise (0.5 ft or more up) */
  const changeKind = (d) => (d == null ? "" : d <= -0.5 ? "fall" : d >= 0.5 ? "rise" : "steady");
  const feetText = (d) => (d == null ? "" : signed(d, Math.abs(d) < 10 ? 2 : 1) + " ft");
  /** the slider step i (0 to 12) -> feet (0, 0.5 ... 6), and the NOAA service and tile URL of a height */
  const slrFeet = (i) => Math.max(0, Math.min(12, Math.round(i))) / 2;
  const slrStep = (ft) => Math.max(0, Math.min(12, Math.round(ft * 2)));
  const slrService = (ft) => "slr_" + String(ft).replace(".", "_") + "ft";
  const slrTiles = (ft) => "https://coast.noaa.gov/arcgis/rest/services/dc_slr/" + slrService(ft) + "/MapServer/tile/{z}/{y}/{x}";
  const feetLabel = (ft) => (Number.isInteger(ft) ? String(ft) : ft.toFixed(1)) + " ft";
  /** lon/lat -> the pixel of the square web-mercator picture of side n (latitude clipped to +-85.0511) */
  function mercatorPixel(lon, lat, n) {
    const L = 85.0511287798, la = (Math.max(-L, Math.min(L, lat)) * Math.PI) / 180;
    const x = Math.floor((((lon + 180) % 360 + 360) % 360 / 360) * n), y = Math.floor((0.5 - Math.log(Math.tan(Math.PI / 4 + la / 2)) / (2 * Math.PI)) * n);
    return [Math.max(0, Math.min(n - 1, x)), Math.max(0, Math.min(n - 1, y))];
  }
  const GROUPS = { A: ["Tropical", "#0078ff"], B: ["Dry", "#f5a500"], C: ["Temperate", "#64c864"], D: ["Cold", "#5a78dc"], E: ["Polar", "#b2b2b2"] };
  /** a palette color -> the class number, via the color list of koppen.json ("#rrggbb" -> n) */
  const classByRgb = (classes) => { const m = {}; classes.forEach((c) => { m[c.color.toLowerCase()] = c.n; }); return (r, g, b, a) => (a < 128 ? 0 : m["#" + [r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")] || 0); };
  const LIB = { titleCase, nf, dayText, signed, pctFull, fullColor, levelOf, stepGrad, changeColor, changeKind, feetText, slrFeet, slrStep, slrService, slrTiles, feetLabel, mercatorPixel, classByRgb, FULL_BANDS, CHG_BANDS, GROUPS };
  if (typeof module !== "undefined" && module.exports) module.exports = LIB;   // for tools/waterclimate.test.mjs
  if (!E) return;

  const CDEC = '<a href="https://cdec.water.ca.gov" target="_blank" rel="noopener">California DWR, CDEC</a>';
  const USGS = '<a href="https://waterdata.usgs.gov/nwis" target="_blank" rel="noopener">USGS</a> (public domain)';
  const NOAA = '<a href="https://coast.noaa.gov/slr/" target="_blank" rel="noopener">NOAA Office for Coastal Management</a> (public domain)';
  const BECK = '<a href="https://doi.org/10.1038/sdata.2018.214" target="_blank" rel="noopener">Beck et al. 2018</a> (CC BY 4.0)';
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const halo = { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 };
  const dropLayers = (map, ids, srcs) => { ids.forEach((i) => { if (map.getLayer(i)) map.removeLayer(i); }); (srcs || []).forEach((i) => { if (map.getSource(i)) map.removeSource(i); }); };
  const af = (n) => (n >= 1e6 ? (n / 1e6).toFixed(2) + " million" : nf(n)) + " AF";

  /* ---------- reservoir levels (California, CDEC) ---------- */
  const RV = "reservoir-levels";
  E.register({
    id: "reservoir-levels", cat: "earth", label: "Reservoir Levels", title: "California Reservoir Levels Map", kind: "points", help: "How full California's reservoirs are today: color is percent of capacity, click one for storage, capacity and the average for the date",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.un = [];
      if (!map.getSource(RV)) {
        map.addSource(RV, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Reservoirs: " + CDEC });
        const sz = ["interpolate", ["linear"], ["get", "r"], 0, 5, 1, 10, 2.2, 17];
        map.addLayer({ id: RV + "-pt", type: "circle", source: RV, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, ["*", 0.75, sz], 8, ["*", 1.3, sz]], "circle-color": ["get", "c"], "circle-stroke-color": "#000", "circle-stroke-width": 1.2, "circle-opacity": 0.92 } });
        map.addLayer({ id: RV + "-name", type: "symbol", source: RV, minzoom: 6, layout: { "text-field": ["get", "lab"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 6, 10, 9, 13], "text-offset": [0, 1.3], "text-anchor": "top", "text-optional": true, "text-max-width": 9 }, paint: halo });
      }
      show(map, [RV + "-pt", RV + "-name"], true);
      const d = await ctx.getJSON("/data/static/reservoirs.json");
      if (!ctx.isOn()) return;
      const rows = d.rows.map((r, i) => ({ i, id: r[0], name: titleCase(r[1]), basin: titleCase(r[2]), ll: [r[3], r[4]], cap: r[5], st: r[6], date: r[7], avg: r[8], wk: r[9], p: pctFull(r[6], r[5]) }));
      let level = ctx.store.get("reservoirs.level", "all");
      if (!["all", "low", "mid", "high"].includes(level)) level = "all";
      let bar = null;
      const detailOf = (r, ll) => ({
        lngLat: ll || r.ll, key: RV + ":" + r.id, title: r.name, sub: Math.round(r.p) + "% full",
        rows: [["Storage", af(r.st)], ["Capacity", af(r.cap)], ["Full", r.p.toFixed(1) + "%"],
          r.avg ? ["Against the average", Math.round((r.st / r.avg) * 100) + "% of the average for the date (" + af(r.avg) + ")"] : null,
          r.wk != null ? ["Past week", (r.st - r.wk >= 0 ? "+" : "-") + nf(Math.abs(r.st - r.wk)) + " AF"] : null,
          ["River basin", r.basin], ["As of", dayText(r.date)], ["Source", "California DWR, CDEC"]].filter(Boolean),
        link: { href: "https://cdec.water.ca.gov/dynamicapp/staMeta?station_id=" + encodeURIComponent(r.id), label: "CDEC station page" },
      });
      function draw() {
        const list = rows.filter((r) => level === "all" || levelOf(r.p) === level);
        map.getSource(RV).setData({ type: "FeatureCollection", features: list.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: r.ll }, properties: { i: r.i, c: fullColor(r.p), r: Math.sqrt(r.cap / 1e6), lab: r.name + " " + Math.round(r.p) + "%" } })) });
        ctx.setItems(list.map((r) => ({ id: RV + ":" + r.id, lngLat: r.ll, badge: Math.round(r.p) + "%", badgeColor: fullColor(r.p), badgeText: "#000", title: r.name, sub: af(r.st) + " of " + af(r.cap), detail: () => detailOf(r), r })),
          { noun: "reservoirs", empty: "Nothing here", sorts: [["Capacity", (a, b) => b.r.cap - a.r.cap], ["Percent full", (a, b) => b.r.p - a.r.p], ["Name", (a, b) => a.title.localeCompare(b.title)]] });
        const tc = rows.reduce((a, r) => a + r.cap, 0), ts = rows.reduce((a, r) => a + r.st, 0);
        if (bar) bar.readout("<b>" + Math.round((ts / tc) * 100) + "%</b>&nbsp;full&nbsp;overall&nbsp;<b>" + list.length + "</b>&nbsp;shown", "Storage of all " + rows.length + " reservoirs against their capacity, as of " + dayText(d.asOf));
      }
      bar = ctx.filters([{ key: "level", label: "Percent full", value: level, options: [["all", "All"], ["low", "Under 50%", { color: "#f59f00" }], ["mid", "50 to 90%", { color: "#94d82d" }], ["high", "Over 90%", { color: "#1b4f9c" }]], onChange: (v) => { level = v; ctx.store.set("reservoirs.level", v); draw(); } }], { readout: true });
      s.bar = bar;
      s.legend = ctx.legend({ key: RV, lo: "0%", hi: "100% full", grad: stepGrad(FULL_BANDS, 100) });
      s.un.push(ctx.pointer(RV + "-pt", (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(Object.assign(detailOf(r, e.features[0].geometry.coordinates), { fly: false })); }));
      draw();
    },
    off(ctx) {
      const s = ctx.state;
      (s.un || []).forEach((f) => f()); s.un = [];
      if (s.bar) { s.bar.remove(); s.bar = null; }
      if (s.legend) { s.legend.remove(); s.legend = null; }
      show(ctx.map, [RV + "-pt", RV + "-name"], false);
    },
  });

  /* ---------- lake levels (USGS) ---------- */
  const LK = "lake-levels";
  E.register({
    id: "lake-levels", cat: "earth", label: "Lake Levels", title: "US Lake Levels Map", kind: "points", help: "US lakes and reservoirs with a USGS water level gage: color is the change over the past week, click one for its level",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.un = [];
      if (!map.getSource(LK)) {
        map.addSource(LK, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Lake levels: " + USGS });
        map.addLayer({ id: LK + "-pt", type: "circle", source: LK, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 3, 6, 6, 10, 9], "circle-color": ["get", "c"], "circle-stroke-color": "#000", "circle-stroke-width": 0.9, "circle-opacity": 0.92 } });
        map.addLayer({ id: LK + "-name", type: "symbol", source: LK, minzoom: 7, layout: { "text-field": ["get", "lab"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1], "text-anchor": "top", "text-optional": true, "text-max-width": 9 }, paint: halo });
      }
      show(map, [LK + "-pt", LK + "-name"], true);
      const d = await ctx.getJSON("/data/static/lake-levels.json");
      if (!ctx.isOn()) return;
      const rows = d.rows.map((r, i) => ({ i, id: r[0], name: String(r[1]).replace(/\bLk\b/g, "Lake").replace(/\bRes\b/g, "Reservoir").replace(/\babv\b/gi, "above").replace(/\bblw\b/gi, "below").replace(/\bnr\b/gi, "near").replace(/,\s*[A-Za-z]{2}\.?$/, ""), st: r[2], ll: [r[3], r[4]], ft: r[5], date: r[6], d7: r[7], days: r[8] }));
      let kind = ctx.store.get("lakes.change", "all");
      if (!["all", "fall", "steady", "rise"].includes(kind)) kind = "all";
      let bar = null;
      const detailOf = (r, ll) => ({
        lngLat: ll || r.ll, key: LK + ":" + r.id, title: r.name, sub: r.d7 == null ? r.ft.toFixed(2) + " ft" : feetText(r.d7) + " in " + r.days + " days",
        rows: [["Water level", r.ft.toFixed(2) + " ft"], r.d7 == null ? null : ["Change", feetText(r.d7) + " over " + r.days + " days"], ["State", r.st], ["Site number", r.id], ["As of", dayText(r.date) + " (daily mean)"], ["Source", "US Geological Survey"]].filter((x) => x && x[1] !== ""),
        link: { href: "https://waterdata.usgs.gov/monitoring-location/" + encodeURIComponent(r.id) + "/", label: "USGS gage page" },
      });
      function draw() {
        const list = rows.filter((r) => kind === "all" || changeKind(r.d7) === kind);
        map.getSource(LK).setData({ type: "FeatureCollection", features: list.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: r.ll }, properties: { i: r.i, c: changeColor(r.d7), lab: r.name } })) });
        ctx.setItems(list.map((r) => ({ id: LK + ":" + r.id, lngLat: r.ll, badge: r.st || "US", badgeColor: changeColor(r.d7), badgeText: "#000", title: r.name, sub: r.d7 == null ? "level " + r.ft.toFixed(1) + " ft" : feetText(r.d7) + " this week · level " + r.ft.toFixed(1) + " ft", detail: () => detailOf(r), r })),
          { noun: "lakes", empty: "Nothing here", sorts: [["Name", (a, b) => a.title.localeCompare(b.title)], ["Change", (a, b) => (a.r.d7 == null) - (b.r.d7 == null) || (a.r.d7 || 0) - (b.r.d7 || 0)], ["State", (a, b) => (a.r.st || "~").localeCompare(b.r.st || "~") || a.title.localeCompare(b.title)]] });
        if (bar) bar.readout("<b>" + nf(list.length) + "</b>&nbsp;of&nbsp;<b>" + nf(rows.length) + "</b>&nbsp;lakes", "Daily means to " + dayText(d.asOf) + ". Change is over the days shown for each lake.");
      }
      bar = ctx.filters([{ key: "chg", label: "Change in the past week", value: kind, options: [["all", "All"], ["fall", "Falling", { color: "#f59f00" }], ["steady", "Steady", { color: "#adb5bd" }], ["rise", "Rising", { color: "#4dabf7" }]], onChange: (v) => { kind = v; ctx.store.set("lakes.change", v); draw(); } }], { readout: true });
      s.bar = bar;
      s.legend = ctx.legend({ key: LK, lo: "Falling", hi: "Rising", grad: stepGrad(CHG_BANDS.map((b, i) => [i + 1, b[1]]), 5) });
      s.un.push(ctx.pointer(LK + "-pt", (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(Object.assign(detailOf(r, e.features[0].geometry.coordinates), { fly: false })); }));
      draw();
    },
    off(ctx) {
      const s = ctx.state;
      (s.un || []).forEach((f) => f()); s.un = [];
      if (s.bar) { s.bar.remove(); s.bar = null; }
      if (s.legend) { s.legend.remove(); s.legend = null; }
      show(ctx.map, [LK + "-pt", LK + "-name"], false);
    },
  });

  /* ---------- sea level rise (NOAA tiles, slider 0 to 6 ft) ---------- */
  const SL = "slr-";
  const SLR_PLACES = [["Miami Beach", "FL", -80.13, 25.79], ["Key West", "FL", -81.78, 24.56], ["Tampa Bay", "FL", -82.6, 27.8], ["New Orleans", "LA", -90.07, 29.95], ["Galveston", "TX", -94.8, 29.3], ["Charleston", "SC", -79.93, 32.78],
    ["Savannah", "GA", -81.1, 32.05], ["Outer Banks", "NC", -75.6, 35.6], ["Norfolk", "VA", -76.29, 36.85], ["Annapolis", "MD", -76.49, 38.98], ["Atlantic City", "NJ", -74.42, 39.36], ["Lower Manhattan", "NY", -74.01, 40.71],
    ["Boston", "MA", -71.05, 42.36], ["San Francisco Bay", "CA", -122.25, 37.7], ["Long Beach", "CA", -118.2, 33.77], ["Seattle", "WA", -122.35, 47.6], ["Honolulu", "HI", -157.87, 21.3]];
  const SLR_STATE = { FL: "Florida", LA: "Louisiana", TX: "Texas", SC: "South Carolina", GA: "Georgia", NC: "North Carolina", VA: "Virginia", MD: "Maryland", NJ: "New Jersey", NY: "New York", MA: "Massachusetts", CA: "California", WA: "Washington", HI: "Hawaii" };
  E.register({
    id: "sea-level-rise", cat: "earth", label: "Sea Level Rise", title: "Sea Level Rise Map", kind: "overlay", help: "US coastal areas that would flood with 0 to 6 feet of sea level rise above the highest tides (NOAA): move the slider",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.un = []; s.added = s.added || new Set();
      let step = slrStep(Number(ctx.store.get("slr.ft", "3")));
      let timer = null;
      const lid = (i) => SL + i;
      function show1(i) {
        i = Math.max(0, Math.min(12, i)); step = i;
        ctx.store.set("slr.ft", String(slrFeet(i)));
        if (!s.added.has(i)) {
          s.added.add(i);
          map.addSource(lid(i), { type: "raster", tiles: [slrTiles(slrFeet(i))], tileSize: 256, minzoom: 0, maxzoom: 16, bounds: [-180, -20, 180, 72], attribution: "Sea level rise: " + NOAA });
          map.addLayer({ id: lid(i), type: "raster", source: lid(i), paint: { "raster-opacity": 0.78, "raster-fade-duration": 0, "raster-resampling": "linear" } }, ctx.firstSymbol());
        }
        for (let k = 0; k <= 12; k++) if (s.added.has(k)) show(map, [lid(k)], k === i);
        tr.update({ index: i, text: feetLabel(slrFeet(i)), sub: "above high tide" });
      }
      const stop = () => { if (timer) { clearInterval(timer); timer = null; tr.update({ playing: false }); } };
      const play = () => {
        if (timer) return stop();
        if (step >= 12) show1(0);
        tr.update({ playing: true });
        timer = setInterval(() => { if (step >= 12) return stop(); show1(step + 1); }, 1100);
      };
      const tr = ctx.transport({ label: "Feet above high tide", count: 13, nowIndex: 0, onScrub: (i) => { stop(); show1(i); }, onToggle: play, onStep: (dd) => { stop(); show1(step + dd); }, onNow: () => { stop(); show1(0); } });
      s.tr = tr; s.stop = stop;
      s.legend = ctx.legend({ key: "slr", lo: "Shallow flood", hi: "Deep flood", grad: "linear-gradient(90deg,#4762cb,#3d18a6)" });
      ctx.setItems(SLR_PLACES.map((p, k) => ({ id: SL + "p" + k, lngLat: [p[2], p[3]], badge: p[1], badgeColor: "#4762cb", badgeText: "#fff", title: p[0], sub: SLR_STATE[p[1]] || p[1],
        detail: () => ({ lngLat: [p[2], p[3]], key: SL + "p" + k, title: p[0] + ", " + p[1], sub: feetLabel(slrFeet(step)) + " above high tide", rows: [["Shown", feetLabel(slrFeet(step)) + " above mean higher high water"], ["Source", "NOAA Office for Coastal Management"]], link: { href: "https://coast.noaa.gov/slr/", label: "NOAA Sea Level Rise Viewer" } }) })),
        { noun: "places", empty: "Nothing here", sorts: [["Name", (a, b) => a.title.localeCompare(b.title)], ["State", (a, b) => a.badge.localeCompare(b.badge) || a.title.localeCompare(b.title)]] });
      show1(step);
    },
    off(ctx) {
      const s = ctx.state, map = ctx.map;
      if (s.stop) s.stop();
      (s.un || []).forEach((f) => f()); s.un = [];
      if (s.tr) { s.tr.destroy(); s.tr = null; }
      if (s.legend) { s.legend.remove(); s.legend = null; }
      const ids = []; (s.added || new Set()).forEach((i) => ids.push(SL + i));
      dropLayers(map, ids, ids); s.added = new Set();
    },
  });

  /* ---------- climate zones (Koppen-Geiger, Beck et al.) ---------- */
  const KG = "climate-zones", KSZ = 4096, KCOORDS = [[-180, 85.0511287798], [180, 85.0511287798], [180, -85.0511287798], [-180, -85.0511287798]];
  const loadImage = (url) => new Promise((res, rej) => { const im = new Image(); im.onload = () => res(im); im.onerror = () => rej(new Error("image")); im.src = url; });
  E.register({
    id: "climate-zones", cat: "earth", label: "Climate Zones", title: "Climate Zones Map", kind: "overlay", help: "The 30 Koppen-Geiger climate classes of the world, 1980 to 2016: click anywhere on land for its class",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.un = [];
      const [K, img] = await Promise.all([ctx.getJSON("/data/static/koppen.json"), loadImage("/data/static/koppen.png")]);
      if (!ctx.isOn()) return;
      const byN = {}; K.classes.forEach((c) => { byN[c.n] = c; });
      const rgbToN = classByRgb(K.classes);
      const px = document.createElement("canvas"); px.width = px.height = 1;
      const pg = px.getContext("2d", { willReadFrequently: true });
      const classAt = (lng, lat) => { const p = mercatorPixel(lng, lat, KSZ); pg.clearRect(0, 0, 1, 1); pg.drawImage(img, p[0], p[1], 1, 1, 0, 0, 1, 1); const v = pg.getImageData(0, 0, 1, 1).data; return rgbToN(v[0], v[1], v[2], v[3]); };
      let group = ctx.store.get("climate.group", "all");
      if (group !== "all" && !GROUPS[group]) group = "all";
      const urlOf = (g) => "/data/static/koppen" + (g === "all" ? "" : "-" + g.toLowerCase()) + ".png";
      // "nearest" resampling and the paletted PNG both drew the land black; the picture goes through a 2048 canvas as plain RGBA and is drawn linear
      const rgba = async (g) => { const im = g === "all" ? img : await loadImage(urlOf(g)), cv = document.createElement("canvas"); cv.width = cv.height = KSZ / 2; const cg = cv.getContext("2d"); cg.drawImage(im, 0, 0, KSZ / 2, KSZ / 2); return cv.toDataURL("image/png"); };
      const kurl = await rgba(group);
      if (!ctx.isOn()) return;
      if (!map.getSource(KG)) map.addSource(KG, { type: "image", url: kurl, coordinates: KCOORDS });   // no attribution here: an image source does not take one (the credit is in the layer info and the sources page)
      else map.getSource(KG).updateImage({ url: kurl, coordinates: KCOORDS });
      if (!map.getLayer(KG)) map.addLayer({ id: KG, type: "raster", source: KG, paint: { "raster-opacity": 0.8, "raster-fade-duration": 0, "raster-resampling": "linear" } }, ctx.firstSymbol());
      show(map, [KG], true);
      let bar = null;
      const inGroup = (c) => group === "all" || c.code[0] === group;
      const detailOf = (c, ll) => ({
        lngLat: ll || [c.lon, c.lat], key: KG + ":" + c.n, title: c.code + ": " + c.name, sub: GROUPS[c.code[0]][0] + " climate",
        rows: [["Class", c.code], ["Type", c.name], ["Group", GROUPS[c.code[0]][0]], ["Share of land", (c.share < 0.01 ? "under 0.01" : c.share.toFixed(c.share < 1 ? 2 : 1)) + "%"], ["Period", K.period], ["Source", "Beck et al. 2018"]],
        link: { href: K.url, label: "Beck et al. 2018" },
      });
      function draw() {
        const list = K.classes.filter(inGroup);
        ctx.setItems(list.map((c) => ({ id: KG + ":" + c.n, lngLat: [c.lon, c.lat], badge: c.code, badgeColor: c.color, title: c.name, sub: (c.share < 1 ? c.share.toFixed(2) : c.share.toFixed(1)) + "% of land", detail: () => detailOf(c), c })),
          { noun: "classes", empty: "Nothing here", sorts: [["Share", (a, b) => b.c.share - a.c.share], ["Code", (a, b) => a.c.n - b.c.n]] });
        if (bar) bar.readout("<b>" + list.length + "</b>&nbsp;classes", "Koppen-Geiger classes, " + K.period);
      }
      const opts = [["all", "All"]].concat(Object.keys(GROUPS).map((g) => [g, GROUPS[g][0], { color: GROUPS[g][1] }]));
      bar = ctx.filters([{ key: "group", label: "Climate group", value: group, options: opts, onChange: async (v) => { group = v; ctx.store.set("climate.group", v); const u = await rgba(v); if (ctx.isOn() && group === v && map.getSource(KG)) map.getSource(KG).updateImage({ url: u, coordinates: KCOORDS }); draw(); } }], { readout: true });
      s.bar = bar;
      s.legend = ctx.legend({ key: KG, lo: "Tropical", hi: "Polar", draw: (cv) => { const g = cv.getContext("2d"), w = cv.width / 5; Object.keys(GROUPS).forEach((k, i) => { g.fillStyle = GROUPS[k][1]; g.fillRect(i * w, 0, w + 1, cv.height); }); } });
      const click = (e) => {
        if (map.queryRenderedFeatures(e.point).some((x) => x.source !== "openmaptiles" && x.source !== KG)) return;
        const n = classAt(e.lngLat.lng, e.lngLat.lat), c = byN[n];
        if (c && inGroup(c)) ctx.detail(Object.assign(detailOf(c, [e.lngLat.lng, e.lngLat.lat]), { fly: false }));
      };
      map.on("click", click);
      s.un.push(() => map.off("click", click));
      draw();
    },
    off(ctx) {
      const s = ctx.state;
      (s.un || []).forEach((f) => f()); s.un = [];
      if (s.bar) { s.bar.remove(); s.bar = null; }
      if (s.legend) { s.legend.remove(); s.legend = null; }
      show(ctx.map, [KG], false);
    },
  });
})();
