/* More hazard layers: US Drought Monitor, flood detections from satellite (NASA GIBS), volcanoes (NOAA NCEI eruptions + USGS alert levels), tsunami alerts (NWS/PTWC bulletins, NOAA NCEI tsunami history, DART buoys).
   All sources are open to browsers (CORS) except the DART station list and the drought file, which are static files of ours. Smithsonian GVP is NOT used (its terms forbid commercial use).
   Volcanoes and tsunamis are live feeds: a list in the side panel (ctx.setItems), a detail with a source link, filter tabs and the count in the bottom bar, the colors as the legend. */
(function () {
  "use strict";
  const empty = () => ({ type: "FeatureCollection", features: [] });
  function ensure(map, id, layers, before) {
    if (map.getSource(id)) return;
    map.addSource(id, { type: "geojson", data: empty() });
    layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l), before));
  }
  function show(map, ids, on) { ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); }); }
  const https = (u) => /^https:\/\//.test(u || "");
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dateOf = (y, m, d) => (m ? (d ? d + " " : "") + MON[m - 1] + " " : "") + y;
  const timeOf = (y, m, d) => Date.UTC(y, (m || 1) - 1, d || 1);
  const when = (t) => (t ? new Date(t).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
  const ago = (t) => { const h = (Date.now() - t) / 36e5; return h < 1 ? Math.max(1, Math.round(h * 60)) + " min ago" : h < 48 ? Math.round(h) + " h ago" : Math.round(h / 24) + " days ago"; };
  const where = (c) => Math.abs(c[1]).toFixed(2) + (c[1] >= 0 ? "° N" : "° S") + ", " + Math.abs(c[0]).toFixed(2) + (c[0] >= 0 ? "° E" : "° W");
  /** the color of a list badge: dark data colors are lightened so that the black badge text stays readable */
  const lite = (hex) => {
    const v = parseInt(hex.slice(1), 16), c = [v >> 16, (v >> 8) & 255, v & 255], k = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 < 0.5 ? 0.55 : 0;
    return "#" + c.map((x) => Math.round(x + (255 - x) * k).toString(16).padStart(2, "0")).join("");
  };
  /** a legend gradient with hard edges: one equal band per color */
  const bands = (cols) => "linear-gradient(90deg," + cols.map((c, i) => c + " " + (i * 100 / cols.length) + "% " + ((i + 1) * 100 / cols.length) + "%").join(",") + ")";

  /** the year range of a history map: a slider from the first year of what is loaded to this year; onSel(null | [from, to], final): null = the whole range. Returns the slider (or null when there is nothing to slide). */
  function yearSlider(ctx, years, onSel) {
    const ys = years.filter((y) => isFinite(y));
    if (!ctx.range || ys.length < 2) return null;
    const last = new Date().getUTCFullYear(), first = Math.min.apply(null, ys);
    if (first >= last) return null;
    return ctx.range({ min: first, max: last, step: 1, value: [first, last], label: "Years", from: "First year", to: "Last year", fmt: yearText, sub: (a, b) => (a === first && b === last ? "" : b - a + 1 + " years"),
      onChange: (v, final) => onSel(v[0] <= first && v[1] >= last ? null : [v[0], v[1]], final) });
  }
  const yearText = (y) => (y < 0 ? -y + " BC" : String(y));
  /** the map filter of a year range and a minimum size: [sizeKey, min] (min 0 = any) */
  function yearFilter(sel, yKey, sizeKey, min) {
    const f = ["all"];
    if (min > 0) f.push([">=", ["coalesce", ["get", sizeKey], -1], min]);
    if (sel) { f.push([">=", ["coalesce", ["get", yKey], 0], sel[0]]); f.push(["<=", ["coalesce", ["get", yKey], 0], sel[1]]); }
    return f.length > 1 ? f : null;
  }

  /* ---------- US Drought Monitor (weekly; file built by pipeline/build-drought.mjs, 340 KB) ---------- */
  const DM = [["D0", "Abnormally dry", "#ffff00"], ["D1", "Moderate drought", "#fcd37f"], ["D2", "Severe drought", "#ffaa00"], ["D3", "Extreme drought", "#e60000"], ["D4", "Exceptional drought", "#730000"]];
  Earthdar.register({
    id: "drought", cat: "hazards", label: "Drought", title: "US Drought Monitor", kind: "overlay", help: "Drought across the United States, updated every Thursday (US Drought Monitor: NDMC, USDA, NOAA)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      ensure(map, "drought", [
        { id: "drought-fill", type: "fill", paint: { "fill-color": ["match", ["get", "DM"], 0, DM[0][2], 1, DM[1][2], 2, DM[2][2], 3, DM[3][2], DM[4][2]], "fill-opacity": 0.72 } },
        { id: "drought-line", type: "line", paint: { "line-color": "#000", "line-width": 0.6, "line-opacity": 0.5 } },
      ], ctx.firstSymbol());
      show(map, ["drought-fill", "drought-line"], true);
      s.legend = ctx.legend({ lo: "D0 Dry", hi: "D4 Exceptional", grad: bands(DM.map((d) => d[2])) });
      s.filters = ctx.filters([], { readout: true }); s.filters.readout("USA");
      let d;
      try { d = await ctx.getJSON("/data/gfs/hazards/usdm.json"); } catch (e) { d = await ctx.getJSON("/data/static/usdm.json"); }   // R2 (refreshed weekly), else the file shipped with the site
      if (!ctx.isOn()) return;
      map.getSource("drought").setData(d);
      const day = d.updated ? new Date(d.updated).toLocaleDateString([], { month: "short", day: "numeric" }) : "";
      s.filters.readout("USA" + (day ? " · <b>" + ctx.esc(day) + "</b>" : ""));
      s.un = ctx.pointer("drought-fill", (e) => {
        const top = e.features.reduce((a, f) => (f.properties.DM > a ? f.properties.DM : a), 0), c = DM[top];
        ctx.detail({ lngLat: [e.lngLat.lng, e.lngLat.lat], title: c[0] + " " + c[1], sub: "US Drought Monitor", rows: [["Level", c[0] + " " + c[1]], ["Map of", day || "--"], ["Location", where([e.lngLat.lng, e.lngLat.lat])]], link: { href: "https://droughtmonitor.unl.edu/", label: "droughtmonitor.unl.edu" } });
      });
    },
    off(ctx) { const s = ctx.state; if (s.un) s.un(); if (s.filters) s.filters.remove(); if (s.legend) s.legend.remove(); show(ctx.map, ["drought-fill", "drought-line"], false); },
  });

  /* ---------- drought worldwide: Copernicus Global Drought Observatory (JRC). WMS pictures of the newest 10-day map; no TIME = the newest one ---------- */
  const GDO = "https://drought.emergency.copernicus.eu/api/wms";
  // the rain picture is opaque white where rain was normal, and it covers the sea: the ocean mask is laid over it and the protocol "gdoclear://" turns white transparent
  const GDO_MODES = [
    { key: "soil", label: "Soil Moisture", name: "smang", layers: "smang", lo: "Dry", hi: "Wet", cols: ["#b35806", "#f1a340", "#fee0b6", "#f4f4f4", "#d1e5f0", "#67a9cf", "#2166ac"] },
    { key: "risk", label: "Crop Risk", name: "rdria", layers: "rdria", lo: "Low", hi: "High", cols: ["#ffff00", "#ffcd00", "#ff0000"] },
    { key: "rain", label: "Rainfall", name: "spaST", layers: "spaST,ne_10m_ocean_mask&SELECTED_TIMESCALE=03", clear: true, lo: "Dry", hi: "Wet", cols: ["#ff0000", "#ffaa00", "#ffff00", "#f4f4f4", "#e9ccf9", "#c980c6", "#833393"] },
    { key: "plants", label: "Vegetation", name: "fpanv", layers: "fpanv", lo: "Stressed", hi: "Lush", cols: ["#d73063", "#fc8d95", "#fee0c7", "#afed51", "#4ba600", "#136f00"] },
  ];
  let gdoProtocol = false, gdoDates = null;
  function addGdoProtocol() {
    if (gdoProtocol || !window.maplibregl || !maplibregl.addProtocol) return;
    gdoProtocol = true;
    maplibregl.addProtocol("gdoclear", async (params, abort) => {
      const res = await fetch("https://" + params.url.slice("gdoclear://".length), { signal: abort.signal });
      if (!res.ok) throw new Error(res.status);
      const bmp = await createImageBitmap(await res.blob()), cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const im = g.getImageData(0, 0, bmp.width, bmp.height), d = im.data;
      for (let i = 0; i < d.length; i += 4) if (d[i] > 244 && d[i + 1] > 244 && d[i + 2] > 244) d[i + 3] = 0;   // white (normal) and the ocean mask
      g.putImageData(im, 0, 0);
      return { data: await (await cv.convertToBlob({ type: "image/png" })).arrayBuffer() };
    });
  }
  /** the date of the newest map of every layer, from the service's own list (once per visit) */
  function gdoLatest() {
    if (!gdoDates) gdoDates = fetch(GDO + "?SERVICE=WMS&REQUEST=GetCapabilities&VERSION=1.1.1").then((r) => r.text()).then((x) => {
      const out = {};
      GDO_MODES.forEach((m) => { const i = x.indexOf("<Name>" + m.name + "</Name>"), e = i < 0 ? null : /<Extent name="time"[^>]*>[^<\/]*\/(\d{4}-\d\d-\d\d)\//.exec(x.slice(i, i + 6000)); if (e) out[m.key] = e[1]; });
      return out;
    }).catch(() => { gdoDates = null; return {}; });
    return gdoDates;
  }
  Earthdar.register({
    id: "drought-world", cat: "hazards", label: "Drought", title: "Global Drought Map", kind: "overlay", help: "Drought worldwide, a new map every 10 days: soil moisture, risk to crops, rainfall and vegetation against normal (Copernicus Global Drought Observatory)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, ID = "drought-world";
      addGdoProtocol();
      s.mode = GDO_MODES.some((m) => m.key === ctx.store.get("droughtw.mode", "soil")) ? ctx.store.get("droughtw.mode", "soil") : "soil";
      function draw() {
        const m = GDO_MODES.find((x) => x.key === s.mode);
        if (map.getLayer(ID)) map.removeLayer(ID); if (map.getSource(ID)) map.removeSource(ID);
        const url = (m.clear ? GDO.replace("https://", "gdoclear://") : GDO) + "?SERVICE=WMS&VERSION=1.1.1&REQUEST=GetMap&LAYERS=" + m.layers + "&STYLES=&SRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=512&HEIGHT=512&FORMAT=image/png&TRANSPARENT=true";
        map.addSource(ID, { type: "raster", tiles: [url], tileSize: 512, minzoom: 0, maxzoom: 7, attribution: '<a href="https://drought.emergency.copernicus.eu" target="_blank" rel="noopener">Copernicus Emergency Management Service</a>, Global Drought Observatory' });
        map.addLayer({ id: ID, type: "raster", source: ID, paint: { "raster-opacity": 0.85, "raster-fade-duration": 0, "raster-resampling": "nearest" } }, ctx.firstSymbol());
        if (s.legend) s.legend.remove();
        s.legend = ctx.legend({ lo: m.lo, hi: m.hi, grad: bands(m.cols) });
        s.filters.readout("World");
        gdoLatest().then((d) => {
          if (!ctx.isOn() || s.mode !== m.key || !d[m.key]) return;
          s.filters.readout("World · <b>" + ctx.esc(new Date(d[m.key] + "T00:00:00Z").toLocaleDateString([], { month: "short", day: "numeric", timeZone: "UTC" })) + "</b>");
        });
      }
      s.filters = ctx.filters([{ key: "mode", label: "Map", value: s.mode, options: GDO_MODES.map((m) => [m.key, m.label]), onChange: (v) => { s.mode = v; ctx.store.set("droughtw.mode", v); draw(); } }], { readout: true });
      draw();
    },
    off(ctx) { const s = ctx.state; if (s.filters) s.filters.remove(); if (s.legend) s.legend.remove(); s.legend = null; show(ctx.map, ["drought-world"], false); },
  });

  /* ---------- flood detections from satellite: NASA LANCE VIIRS and MODIS 3-day composites on GIBS ---------- */
  const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/";
  const pad = (n) => String(n).padStart(2, "0");
  // GIBS paints everything it could not judge (clouds, no data) opaque grey over the map; the protocol "gibsflood://" turns that grey transparent so that only detected flood water (cyan) stays
  let floodProtocol = false;
  function addFloodProtocol() {
    if (floodProtocol || !window.maplibregl || !maplibregl.addProtocol) return;
    floodProtocol = true;
    maplibregl.addProtocol("gibsflood", async (params, abort) => {
      const [layer, day, z, y, x] = params.url.slice("gibsflood://".length).split("/");
      const res = await fetch(GIBS + layer + "/default/" + day + "/GoogleMapsCompatible_Level9/" + z + "/" + y + "/" + x + ".png", { signal: abort.signal });
      if (!res.ok) throw new Error(res.status);
      const bmp = await createImageBitmap(await res.blob()), cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext("2d");
      g.drawImage(bmp, 0, 0);
      const im = g.getImageData(0, 0, bmp.width, bmp.height), d = im.data;
      for (let i = 0; i < d.length; i += 4) if (d[i + 3] && Math.abs(d[i] - d[i + 1]) < 6 && Math.abs(d[i + 1] - d[i + 2]) < 6) d[i + 3] = 0;   // grey
      g.putImageData(im, 0, 0);
      return { data: await (await cv.convertToBlob({ type: "image/png" })).arrayBuffer() };
    });
  }
  Earthdar.register({
    id: "floodmap", cat: "hazards", label: "Flood Map", title: "Flood Map from Satellite", kind: "overlay", help: "Flood water seen by the VIIRS and MODIS satellites over the last 3 days, last 10 days as a loop (clouds hide floods)",
    on(ctx) {
      const s = ctx.state, days = []; s.dead = false; s.gen = 0;
      addFloodProtocol();
      const t = new Date(); t.setUTCHours(0, 0, 0, 0);
      for (let i = 9; i >= 0; i--) { const d = new Date(t.getTime() - i * 864e5); days.push(d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate())); }
      /** does NASA have tiles for this day? (a small low-zoom tile, loaded as an image; a day that is not published yet answers 404) */
      const probe = (layer, d) => new Promise((ok) => { const im = new Image(), tm = setTimeout(() => { im.src = ""; ok(false); }, 7000); im.onload = () => { clearTimeout(tm); ok(true); }; im.onerror = () => { clearTimeout(tm); ok(false); }; im.src = GIBS + layer + "/default/" + d + "/GoogleMapsCompatible_Level9/3/2/5.png"; });
      const build = async (src) => {
        const my = ++s.gen;
        if (s.tl) { s.tl.destroy(); s.tl = null; }
        const layer = src + "_Combined_Flood_3-Day";
        // today (UTC) is not published until later in the day: open on the newest of the last three days that has tiles (it was a blank map before)
        let n = days.length;
        for (let k = 0; k < 3 && n > 1; k++) { if (await probe(layer, days[n - 1])) break; n--; }
        if (my !== s.gen || s.dead || !ctx.isOn()) return;
        const frames = days.slice(0, n).map((d) => ({ time: Date.parse(d + "T00:00:00Z") / 1000, label: src, tiles: [floodProtocol ? "gibsflood://" + layer + "/" + d + "/{z}/{y}/{x}" : GIBS + layer + "/default/" + d + "/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png"] }));
        // the satellite also marks open water: the flood pictures go under the map's own water, so that only water on land (floods) shows
        s.tl = ctx.timeline("t", frames, { maxzoom: 9, opacity: 0.95, before: ctx.map.getLayer("water") ? "water" : undefined, attribution: 'Flood detections: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA LANCE / GIBS</a>',
          fmt: (sec) => "3 days to " + new Date(sec * 1000).toLocaleDateString([], { month: "short", day: "numeric", timeZone: "UTC" }) });
      };
      const saved = ctx.store.get("flood.src", "VIIRS"), src = saved === "MODIS" ? "MODIS" : "VIIRS";
      s.legend = ctx.legend({ lo: "Flood water", hi: "", grad: "linear-gradient(90deg,#00e1ff,#00e1ff)" });
      s.filters = ctx.filters([{ key: "src", label: "Satellite", value: src, options: [["VIIRS", "VIIRS"], ["MODIS", "MODIS"]], onChange: (v) => { ctx.store.set("flood.src", v); build(v); } }]);
      build(src);
    },
    off(ctx) { const s = ctx.state; s.dead = true; if (s.tl) s.tl.destroy(); s.tl = null; if (s.filters) s.filters.remove(); if (s.legend) s.legend.remove(); },
  });

  /* ---------- volcanoes: NOAA NCEI significant eruptions + USGS alert levels (US) ---------- */
  const NGDC = "https://www.ngdc.noaa.gov/hazel/hazard-service/api/v1/";
  async function allPages(ctx, path, q) {
    const first = await ctx.getJSON(NGDC + path + "?" + q + "&page=1");
    const rest = [];
    for (let p = 2; p <= (first.totalPages || 1); p++) rest.push(ctx.getJSON(NGDC + path + "?" + q + "&page=" + p).catch(() => ({ items: [] })));
    return first.items.concat(...(await Promise.all(rest)).map((r) => r.items));
  }
  const ALERT = { GREEN: ["#2fb457", 4.5], YELLOW: ["#ffd43b", 7], ORANGE: ["#fd7e14", 9], RED: ["#e03131", 11] };
  const ALERT_RANK = { GREEN: 1, YELLOW: 2, ORANGE: 3, RED: 4 };
  const VEI_NAME = ["Gentle", "Gentle", "Explosive", "Severe", "Cataclysmic", "Paroxysmal", "Colossal", "Super-colossal"];
  const VEI_COL = ["#fcc419", "#fcc419", "#f59f00", "#e8590c", "#c92a2a", "#7a1f1f", "#3b0a0a"];
  const NCEI_VOLC = "https://www.ncei.noaa.gov/products/natural-hazards/tsunamis-earthquakes-volcanoes/volcanoes";
  Earthdar.register({
    id: "volcanoes", cat: "hazards", label: "Volcanoes", title: "Volcanoes: Eruptions and Alert Levels", kind: "points", help: "Significant eruptions of the last 10, 50, 100 or 500 years (NOAA NCEI) and US volcano alert levels (USGS)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      ensure(map, "volc-us", [{ id: "volc-us", type: "circle", paint: { "circle-radius": ["get", "r"], "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 1.5, "circle-opacity": 0.9 } }]);
      ensure(map, "volc-erupt", [{ id: "volc-erupt", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "vei"], 2], 0, 5, 3, 9, 5, 14, 7, 20],
        "circle-color": ["match", ["coalesce", ["get", "vei"], -1], -1, "#868e96", 0, "#fcc419", 1, "#fcc419", 2, "#f59f00", 3, "#e8590c", 4, "#c92a2a", 5, "#7a1f1f", "#3b0a0a"],
        "circle-stroke-color": "#000", "circle-stroke-width": 1.5, "circle-opacity": 0.88 } }]);
      show(map, ["volc-us", "volc-erupt"], true);
      const now = new Date().getUTCFullYear();
      s.erupt = []; s.us = []; s.byId = new Map(); s.years = ["10", "50", "100", "500"].includes(ctx.store.get("volc.years", "10")) ? ctx.store.get("volc.years", "10") : "10"; s.vei = "all"; s.sel = null; s.slider = null;
      s.legend = ctx.legend({ lo: "Size unknown", hi: "VEI 5+", grad: bands(["#868e96"].concat(VEI_COL.slice(1, 6))) });   // eruptions: gray when the size is not known
      s.legend2 = ctx.legend({ key: "volc-alert", lo: "US alert", hi: "Red", grad: bands([ALERT.GREEN[0], ALERT.YELLOW[0], ALERT.ORANGE[0], ALERT.RED[0]]) });   // US volcanoes: the USGS alert color
      s.filters = ctx.filters([
        { key: "years", label: "Eruptions of the last", value: s.years, options: [["10", "10 years"], ["50", "50 years"], ["100", "100 years"], ["500", "500 years"]], onChange: (v) => { s.years = v; ctx.store.set("volc.years", v); loadEruptions(v).catch(() => ctx.notice("Eruption data unavailable")); } },
        { key: "vei", label: "Eruption size (VEI, the Volcanic Explosivity Index)", value: "all", options: [["all", "All"], ["3", "VEI 3+", { title: "Large: 3 on the Volcanic Explosivity Index and up" }], ["5", "VEI 5+", { title: "Very large: 5 on the Volcanic Explosivity Index and up" }]], onChange: (v) => { s.vei = v; paint(); publish(); } },
      ], { readout: true });
      s.filters.readout("--");
      const eItem = (f) => {
        const p = f.properties, c = f.geometry.coordinates, v = p.vei == null || p.vei === "null" ? null : Number(p.vei), t = timeOf(p.y, p.m, p.d);
        const rows = [["Date", p.date], ["VEI", v === null ? "Unknown" : v + " " + VEI_NAME[Math.min(7, v)]]];
        if (p.morph) rows.push(["Type", p.morph]);
        if (p.elev) rows.push(["Elevation", Number(p.elev).toLocaleString() + " m"]);
        if (p.country) rows.push(["Country", p.country]);
        if (Number(p.deaths)) rows.push(["Deaths", Number(p.deaths).toLocaleString()]);
        rows.push(["Location", where(c)]);
        return { id: p.id, lngLat: c, time: t, score: v === null ? 0 : v, listed: true, badge: v === null ? "?" : String(v), badgeColor: lite(VEI_COL[v === null ? 0 : Math.min(6, v)]), title: p.name, sub: [p.country, p.date, v === null ? "" : "VEI " + v].filter(Boolean).join(" · "),
          detail: { title: p.name, sub: "Eruption" + (p.country ? " · " + p.country : ""), rows, link: { href: NCEI_VOLC, label: "NOAA NCEI" } } };
      };
      const uItem = (f) => {
        const p = f.properties, c = f.geometry.coordinates, hot = p.code && p.code !== "GREEN";
        const rows = [["Alert level", p.code ? p.code[0] + p.code.slice(1).toLowerCase() + " · " + p.level : "Not monitored"]];
        if (p.region) rows.push(["Region", p.region]);
        if (p.elev) rows.push(["Elevation", Number(p.elev).toLocaleString() + " m"]);
        if (p.threat) rows.push(["Threat", p.threat]);
        if (p.obs) rows.push(["Observatory", p.obs]);
        rows.push(["Location", where(c)]);
        return { id: p.id, lngLat: c, time: hot ? Date.now() : 0, score: hot ? 10 + (ALERT_RANK[p.code] || 0) : 0, listed: !!hot, badge: p.code ? p.code[0] + p.code.slice(1).toLowerCase() : "?", badgeColor: lite((ALERT[p.code] || ["#ced4da"])[0]), title: p.name, sub: (p.code ? p.code[0] + p.code.slice(1).toLowerCase() + " alert" : "Not monitored") + (p.region ? " · " + p.region : ""),
          detail: { title: p.name, sub: "US volcano" + (p.region ? " · " + p.region : ""), rows, link: https(p.url) ? { href: p.url, label: "Observatory page" } : null } };
      };
      const shownErupt = () => s.erupt.filter((f) => { const p = f.properties, v = p.vei == null || p.vei === "null" ? -1 : Number(p.vei); return v >= (s.vei === "all" ? -1 : Number(s.vei)) && (!s.sel || (p.y >= s.sel[0] && p.y <= s.sel[1])); });
      const paint = () => { if (map.getLayer("volc-erupt")) map.setFilter("volc-erupt", yearFilter(s.sel, "y", "vei", s.vei === "all" ? 0 : Number(s.vei))); };
      function publish() {
        const hot = s.us.filter((f) => f.properties.code && f.properties.code !== "GREEN").length;
        const er = shownErupt();
        s.filters.readout("<b>" + er.length.toLocaleString() + "</b>&nbsp;" + (er.length === 1 ? "eruption" : "eruptions") + (hot ? " · <b>" + hot + "</b>&nbsp;US elevated" : ""));
        const all = er.map(eItem).concat(s.us.map(uItem));
        s.byId = new Map(all.map((x) => [x.id, x]));
        ctx.setItems(all.filter((x) => x.listed), { noun: "volcanoes", empty: "No eruptions in this range", sorts: [["Newest", (a, b) => b.time - a.time], ["Strongest", (a, b) => b.score - a.score || b.time - a.time]] });
      }
      async function loadEruptions(years) {
        const items = await allPages(ctx, "volcanoes", "minYear=" + (now - Number(years)));
        if (!ctx.isOn() || s.years !== years) return;
        const feats = items.filter((i) => i.latitude != null && i.longitude != null).map((i, n) => ({ type: "Feature", geometry: { type: "Point", coordinates: [i.longitude, i.latitude] },
          properties: { id: "e" + (i.id != null ? i.id : n), name: i.name, country: i.country, vei: i.vei == null ? null : i.vei, y: i.year, m: i.month, d: i.day, date: dateOf(i.year, i.month, i.day), morph: i.morphology || "", elev: i.elevation, deaths: i.deathsAmountOrderTotal || 0 } }));
        map.getSource("volc-erupt").setData({ type: "FeatureCollection", features: feats });
        s.erupt = feats; s.sel = null; paint();
        if (s.slider) s.slider.destroy();
        s.slider = yearSlider(ctx, feats.map((f) => f.properties.y), (sel, final) => { s.sel = sel; paint(); if (final) publish(); });
        publish();
      }
      const us = async () => {
        const [list, mon] = await Promise.all([ctx.getJSON("https://volcanoes.usgs.gov/hans-public/api/volcano/getUSVolcanoes"), ctx.getJSON("https://volcanoes.usgs.gov/hans-public/api/volcano/getMonitoredVolcanoes")]);
        if (!ctx.isOn()) return;
        const lvl = {}; mon.forEach((m) => { lvl[m.vnum] = m; });
        const feats = list.filter((v) => v.latitude != null).map((v) => {
          const m = lvl[v.vnum], a = ALERT[m ? m.color_code : ""] || null;
          return { type: "Feature", geometry: { type: "Point", coordinates: [v.longitude, v.latitude] },
            properties: { id: "u" + v.vnum, name: v.volcano_name, region: v.region, elev: v.elevation_meters, color: a ? a[0] : "#ced4da", r: a ? a[1] : 3.5, code: m ? m.color_code : "", level: m ? m.alert_level : "Not monitored", obs: v.obs_fullname, url: v.volcano_url, threat: v.nvews_threat || "" } };
        });
        map.getSource("volc-us").setData({ type: "FeatureCollection", features: feats });
        s.us = feats; publish();
      };
      await Promise.all([loadEruptions(s.years), us().catch(() => ctx.notice("USGS alert levels unavailable"))]).catch(() => { ctx.notice("Eruption data unavailable"); s.filters.readout("Unavailable"); });
      const open = (e) => { const it = s.byId.get(e.features[0].properties.id); if (!it) return; if (it.listed) ctx.openItem(it.id); else ctx.detail(Object.assign({ lngLat: it.lngLat }, it.detail)); };
      s.un = [ctx.pointer("volc-erupt", open), ctx.pointer("volc-us", open)];
    },
    off(ctx) { const s = ctx.state; (s.un || []).forEach((f) => f()); if (s.slider) s.slider.destroy(); if (s.filters) s.filters.remove(); if (s.legend) s.legend.remove(); if (s.legend2) s.legend2.remove(); show(ctx.map, ["volc-us", "volc-erupt"], false); },
  });

  /* ---------- tsunami alerts: PTWC and NTWC bulletins (NWS API), NCEI tsunami history, DART buoys ---------- */
  const TL = { threat: ["#e03131", "Tsunami threat"], warning: ["#e03131", "Tsunami warning"], advisory: ["#f59f00", "Tsunami advisory"], watch: ["#ffd43b", "Tsunami watch"], info: ["#4dabf7", "Information"], none: ["#868e96", "No threat"] };
  function levelOf(text) {
    const t = text.toUpperCase();
    if (/NO (LONGER )?(A )?TSUNAMI (THREAT|DANGER)|HAS NOW PASSED|IS CANCELL?ED|NO DESTRUCTIVE TSUNAMI/.test(t)) return "none";
    if (/HAZARDOUS TSUNAMI WAVES ARE POSSIBLE|TSUNAMI THREAT EXISTS/.test(t)) return "threat";
    if (/TSUNAMI WARNING (IS|REMAINS) IN EFFECT/.test(t)) return "warning";
    if (/TSUNAMI ADVISORY (IS|REMAINS) IN EFFECT/.test(t)) return "advisory";
    if (/TSUNAMI WATCH (IS|REMAINS) IN EFFECT/.test(t)) return "watch";
    return "info";
  }
  function parseBulletin(p) {
    const text = p.productText || "", head = (/\.\.\.([^.\n][^\n]*?)\.\.\./.exec(text) || [])[1] || (/TSUNAMI [A-Z ]*(MESSAGE|STATEMENT|BULLETIN)/i.exec(text) || [])[0] || "Tsunami message";
    const c = /COORDINATES\s+([\d.]+)\s+(NORTH|SOUTH)\s+([\d.]+)\s+(EAST|WEST)/.exec(text), mag = /MAGNITUDE\s+([\d.]+)/.exec(text), loc = /LOCATION\s+(.+)/.exec(text), org = /ORIGIN TIME\s+(.+)/.exec(text);
    return { office: p.issuingOffice, time: Date.parse(p.issuanceTime), head: head.trim().replace(/\s+/g, " "), level: levelOf(text),
      lat: c ? (c[2] === "SOUTH" ? -1 : 1) * Number(c[1]) : null, lon: c ? (c[4] === "WEST" ? -1 : 1) * Number(c[3]) : null, mag: mag ? Number(mag[1]) : null, loc: loc ? loc[1].replace(/\s+/g, " ").trim() : "", origin: org ? org[1].trim() : "" };
  }
  const CAUSE = ["", "Earthquake", "Earthquake (questionable)", "Earthquake and landslide", "Volcano", "Volcano and earthquake", "Volcano and landslide", "Landslide", "Meteorological", "Explosion", "Astronomical tide"];
  const WAVE_COL = ["#74c0fc", "#339af0", "#1864ab", "#862e9c"], waveCol = (h) => (h >= 15 ? WAVE_COL[3] : h >= 5 ? WAVE_COL[2] : h >= 1 ? WAVE_COL[1] : WAVE_COL[0]);
  const NCEI_TSU = "https://www.ncei.noaa.gov/products/natural-hazards/tsunamis-earthquakes-volcanoes/tsunamis";
  Earthdar.register({
    id: "tsunami", cat: "hazards", label: "Tsunami Alerts", title: "Tsunami Alerts and DART Buoys", kind: "points", help: "Current tsunami bulletins (PTWC and NTWC), DART buoys and past tsunamis (NOAA)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      ensure(map, "tsu-hist", [{ id: "tsu-hist", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "h"], 0], 0, 4, 1, 6, 5, 10, 30, 18], "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "h"], 0], 0, "#74c0fc", 1, "#339af0", 5, "#1864ab", 15, "#862e9c"],
        "circle-stroke-color": "#000", "circle-stroke-width": 1, "circle-opacity": 0.8 } }], ctx.firstSymbol());
      ensure(map, "tsu-dart", [{ id: "tsu-dart", type: "circle", paint: { "circle-radius": 4.5, "circle-color": "#fff", "circle-stroke-color": "#000", "circle-stroke-width": 2 } }]);
      ensure(map, "tsu-now", [{ id: "tsu-now", type: "circle", paint: { "circle-radius": 11, "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 2.5 } }]);
      show(map, ["tsu-hist", "tsu-dart", "tsu-now"], true);
      s.now = []; s.hist = []; s.byId = new Map(); s.banner = ""; s.metric = ctx.store.get("tsu.unit", "m") !== "ft";
      s.years = ["now", "10", "30", "100"].includes(ctx.store.get("tsu.years", "10")) ? ctx.store.get("tsu.years", "10") : "10"; s.sel = null; s.slider = null;
      const height = (m) => (s.metric ? (m >= 10 ? Math.round(m) : Math.round(m * 10) / 10) + " m" : Math.round(m * 3.28084) + " ft");
      const legend = () => {
        if (s.legend) { s.legend.remove(); s.legend = null; }
        if (s.years === "now") return;
        s.legend = ctx.legend({ lo: "0 " + (s.metric ? "m" : "ft"), hi: s.metric ? "30 m" : "98 ft", grad: "linear-gradient(90deg," + WAVE_COL.join(",") + ")", unit: s.metric ? "m" : "ft", onUnit: () => { s.metric = !s.metric; ctx.store.set("tsu.unit", s.metric ? "m" : "ft"); legend(); publish(); } });
      };
      s.filters = ctx.filters([{ key: "years", label: "Tsunami history", value: s.years, options: [["now", "Now"], ["10", "10 years"], ["30", "30 years"], ["100", "100 years"]], onChange: (v) => { s.years = v; ctx.store.set("tsu.years", v); legend(); loadHistory(v).catch(() => ctx.notice("Tsunami history unavailable")); } }], { readout: true });
      s.filters.readout("--"); legend();
      const bItem = (f) => {
        const p = f.properties, c = f.geometry.coordinates, t = Number(p.time), lv = p.level, office = p.office === "PHEB" ? "PTWC" : p.office;
        const rows = [["Alert", lv]];
        if (p.mag !== "" && p.mag != null) rows.push(["Magnitude", "M " + p.mag]);
        if (p.loc) rows.push(["Place", p.loc]);
        if (p.origin) rows.push(["Origin", p.origin]);
        rows.push(["Issued", when(t) + " (" + ago(t) + ")"], ["By", office], ["Message", p.head], ["Location", where(c)]);
        return { id: p.id, lngLat: c, time: t, score: 1e3 + (p.mag === "" ? 0 : Number(p.mag)), listed: true, badge: p.mag === "" || p.mag == null ? "--" : Number(p.mag).toFixed(1), badgeColor: lite(p.color), title: p.loc || p.head, sub: lv + " · " + office + " · " + ago(t),
          detail: { title: lv, sub: p.loc || p.head, rows, link: { href: "https://www.tsunami.gov/", label: "tsunami.gov" } } };
      };
      const hItem = (f) => {
        const p = f.properties, c = f.geometry.coordinates, h = p.h === null || p.h === undefined || p.h === "null" ? null : Number(p.h), t = timeOf(p.y, p.m, p.d);
        const rows = [["Date", p.date]];
        if (p.cause) rows.push(["Cause", p.cause]);
        if (p.mag !== "" && p.mag != null) rows.push(["Magnitude", "M " + p.mag]);
        rows.push(["Max wave", h === null ? "Not recorded" : height(h)]);
        if (Number(p.runups)) rows.push(["Run-ups", String(p.runups)]);
        if (Number(p.deaths)) rows.push(["Deaths", Number(p.deaths).toLocaleString()]);
        rows.push(["Location", where(c)]);
        return { id: p.id, lngLat: c, time: t, score: h === null ? 0 : h, listed: true, badge: h === null ? "--" : (h >= 10 ? Math.round(h) : Math.round(h * 10) / 10).toString(), badgeColor: lite(waveCol(h || 0)), title: p.place || "Tsunami", sub: [p.date, p.cause, h === null ? "" : height(h)].filter(Boolean).join(" · "),
          detail: { title: p.place || "Tsunami", sub: p.date, rows, link: { href: NCEI_TSU, label: "NOAA NCEI" } } };
      };
      const shownHist = () => (s.years === "now" ? [] : s.hist.filter((f) => !s.sel || (f.properties.y >= s.sel[0] && f.properties.y <= s.sel[1])));
      const paint = () => { if (map.getLayer("tsu-hist")) map.setFilter("tsu-hist", yearFilter(s.sel, "y", "h", 0)); };
      function publish() {
        const hs = shownHist(), nowItems = s.now.map(bItem), histItems = hs.map(hItem), all = nowItems.concat(histItems);
        s.byId = new Map(all.map((x) => [x.id, x]));
        s.filters.readout(s.banner + (s.years !== "now" ? " · <b>" + hs.length.toLocaleString() + "</b>&nbsp;tsunamis" : ""));
        ctx.setItems(all, { noun: "tsunamis", empty: "No active tsunami alerts", sorts: [["Newest", (a, b) => b.time - a.time], ["Largest", (a, b) => b.score - a.score]] });
      }
      async function loadHistory(v) {
        if (s.slider) { s.slider.destroy(); s.slider = null; } s.sel = null; paint();
        if (v === "now") { map.getSource("tsu-hist").setData(empty()); s.hist = []; publish(); return; }
        const items = await allPages(ctx, "tsunamis/events", "minYear=" + (new Date().getUTCFullYear() - Number(v)));
        if (!ctx.isOn() || s.years !== v) return;
        const feats = items.filter((i) => i.latitude != null && i.longitude != null && (i.eventValidity == null || i.eventValidity >= 3)).map((i, n) => ({ type: "Feature", geometry: { type: "Point", coordinates: [i.longitude, i.latitude] },
          properties: { id: "h" + (i.id != null ? i.id : n), h: i.maxWaterHeight == null ? null : i.maxWaterHeight, y: i.year, m: i.month, d: i.day, date: dateOf(i.year, i.month, i.day), place: [i.locationName, i.country].filter(Boolean).join(", "), cause: CAUSE[i.causeCode] || "", mag: i.eqMagnitude == null ? "" : i.eqMagnitude, runups: i.numRunups || 0, deaths: i.deathsTotal || 0 } }));
        map.getSource("tsu-hist").setData({ type: "FeatureCollection", features: feats });
        s.hist = feats;
        s.slider = yearSlider(ctx, feats.map((f) => f.properties.y), (sel, final) => { s.sel = sel; paint(); if (final) publish(); });
        publish();
      }
      async function loadNow() {
        const list = await ctx.getJSON("https://api.weather.gov/products/types/TSU");
        const recent = (list["@graph"] || []).filter((x) => Date.now() - Date.parse(x.issuanceTime) < 72 * 36e5);
        const pick = [], seen = {};
        recent.forEach((x) => { seen[x.issuingOffice] = (seen[x.issuingOffice] || 0) + 1; if (seen[x.issuingOffice] <= 4) pick.push(x); });
        const msgs = (await Promise.all(pick.map((x) => ctx.getJSON("https://api.weather.gov/products/" + x.id).then(parseBulletin).catch(() => null)))).filter(Boolean).sort((a, b) => b.time - a.time);
        if (!ctx.isOn()) return;
        const feats = [], byEvent = {};
        msgs.forEach((m) => { if (m.lat === null) return; const k = m.origin + "|" + m.loc; if (byEvent[k]) return; byEvent[k] = 1;
          feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [m.lon, m.lat] }, properties: { id: "b" + feats.length, color: TL[m.level][0], level: TL[m.level][1], head: m.head, office: m.office, time: m.time, mag: m.mag || "", loc: m.loc, origin: m.origin } }); });
        map.getSource("tsu-now").setData({ type: "FeatureCollection", features: feats });
        const order = ["threat", "warning", "advisory", "watch", "info", "none"], top = msgs.length ? order.find((l) => msgs.some((m) => m.level === l)) : null;
        s.banner = !msgs.length ? "No bulletins in 3 days" : top === "none" || top === "info" ? "<b>No active alerts</b>" : "<b>" + TL[top][1] + "</b>";
        if (msgs.length) s.banner += " · " + ago(msgs[0].time);
        s.now = feats; publish();
      }
      try { const d = await ctx.getJSON("/data/static/dart.json"); map.getSource("tsu-dart").setData({ type: "FeatureCollection", features: d.rows.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r[2], r[1]] }, properties: { id: r[0], name: r[3] } })) }); } catch (e) { /* buoys are optional */ }
      await Promise.all([loadNow().catch(() => ctx.notice("Tsunami bulletins unavailable")), loadHistory(s.years).catch(() => ctx.notice("Tsunami history unavailable"))]);
      s.refresh = setInterval(() => loadNow().catch(() => {}), 5 * 60000);
      const open = (e) => { const it = s.byId.get(e.features[0].properties.id); if (it) ctx.openItem(it.id); };
      s.un = [
        ctx.pointer("tsu-now", open), ctx.pointer("tsu-hist", open),
        ctx.pointer("tsu-dart", (e) => { const p = e.features[0].properties, c = e.features[0].geometry.coordinates;
          ctx.detail({ lngLat: c, title: "DART " + p.id, sub: String(p.name || "").trim(), rows: [["Type", "Deep-ocean tsunami buoy"], ["Station", p.id], ["Location", where(c)]], link: { href: "https://www.ndbc.noaa.gov/station_page.php?station=" + encodeURIComponent(p.id), label: "Live readings" } }); }),
      ];
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); (s.un || []).forEach((f) => f()); if (s.slider) s.slider.destroy(); if (s.filters) s.filters.remove(); if (s.legend) s.legend.remove(); show(ctx.map, ["tsu-hist", "tsu-dart", "tsu-now"], false); },
  });
  if (typeof module !== "undefined" && module.exports) module.exports = { yearFilter, yearText };
})();
