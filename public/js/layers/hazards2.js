/* More hazard layers: US Drought Monitor, flood detections from satellite (NASA GIBS), volcanoes (NOAA NCEI eruptions + USGS alert levels), tsunami alerts (NWS/PTWC bulletins, NOAA NCEI tsunami history, DART buoys).
   All sources are open to browsers (CORS) except the DART station list and the drought file, which are static files of ours. Smithsonian GVP is NOT used (its terms forbid commercial use). */
(function () {
  "use strict";
  const empty = () => ({ type: "FeatureCollection", features: [] });
  function ensure(map, id, layers, before) {
    if (map.getSource(id)) return;
    map.addSource(id, { type: "geojson", data: empty() });
    layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l), before));
  }
  function show(map, ids, on) { ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); }); }
  const link = (E, u, t) => (/^https:\/\//.test(u || "") ? "<a href='" + E(u) + "' target='_blank' rel='noopener'>" + (t || "Details") + "</a>" : "");
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dateOf = (y, m, d) => (m ? (d ? d + " " : "") + MON[m - 1] + " " : "") + y;
  const ago = (t) => { const h = (Date.now() - t) / 36e5; return h < 1 ? Math.max(1, Math.round(h * 60)) + " min ago" : h < 48 ? Math.round(h) + " h ago" : Math.round(h / 24) + " days ago"; };
  // connected tabs that choose one value, remembered per layer
  function tabs(ctx, name, key, def, options, onPick) {
    const root = ctx.dock(name), cur = { v: ctx.store.get(key, def) };
    if (!options.some((o) => o[0] === cur.v)) cur.v = def;
    root.innerHTML = '<div class="tabs">' + options.map((o) => '<button type="button" data-v="' + o[0] + '">' + o[1] + "</button>").join("") + "</div>";
    const mark = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === cur.v)));
    root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v || v === cur.v) return; cur.v = v; ctx.store.set(key, v); mark(); onPick(v); });
    mark();
    return cur;
  }

  /* ---------- US Drought Monitor (weekly; file built by pipeline/build-drought.mjs, 340 KB) ---------- */
  const DM = [["D0", "Abnormally dry", "#ffff00"], ["D1", "Moderate", "#fcd37f"], ["D2", "Severe", "#ffaa00"], ["D3", "Extreme", "#e60000"], ["D4", "Exceptional", "#730000"]];
  Earthdar.register({
    id: "drought", cat: "hazards", label: "Drought", title: "US Drought Monitor", kind: "overlay", help: "Drought across the United States, updated every Thursday (US Drought Monitor: NDMC, USDA, NOAA)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      ensure(map, "drought", [
        { id: "drought-fill", type: "fill", paint: { "fill-color": ["match", ["get", "DM"], 0, DM[0][2], 1, DM[1][2], 2, DM[2][2], 3, DM[3][2], DM[4][2]], "fill-opacity": 0.72 } },
        { id: "drought-line", type: "line", paint: { "line-color": "#000", "line-width": 0.6, "line-opacity": 0.5 } },
      ], ctx.firstSymbol());
      show(map, ["drought-fill", "drought-line"], true);
      const root = ctx.dock("legend");
      root.innerHTML = DM.map((d) => '<div class="readout" title="' + d[0] + " " + d[1] + '"><i style="flex:none;display:inline-block;width:14px;height:14px;background:' + d[2] + ';border:1px solid #000;margin-right:6px"></i>' + d[0] + "</div>").join("") + '<div class="readout" id="drought-date">--</div>';
      let d;
      try { d = await ctx.getJSON("/data/gfs/hazards/usdm.json"); } catch (e) { d = await ctx.getJSON("/data/static/usdm.json"); }   // R2 (refreshed weekly), else the file shipped with the site
      if (!ctx.isOn()) return;
      map.getSource("drought").setData(d);
      const when = d.updated ? new Date(d.updated).toLocaleDateString([], { month: "short", day: "numeric" }) : "";
      root.lastChild.innerHTML = "<span>USA · " + (when ? "<b>" + when + "</b>" : "") + "</span>";
      s.un = ctx.pointer("drought-fill", (e) => {
        const top = e.features.reduce((a, f) => (f.properties.DM > a ? f.properties.DM : a), 0), c = DM[top], E = ctx.esc;
        ctx.popup(e.lngLat, "<b>" + c[0] + " " + E(c[1]) + "</b>US Drought Monitor<div class='m'>" + (when ? "map of " + E(when) : "") + "</div>" + link(E, "https://droughtmonitor.unl.edu/", "droughtmonitor.unl.edu"));
      });
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); show(ctx.map, ["drought-fill", "drought-line"], false); },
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
      const s = ctx.state, days = [];
      addFloodProtocol();
      const t = new Date(); t.setUTCHours(0, 0, 0, 0);
      for (let i = 9; i >= 0; i--) { const d = new Date(t.getTime() - i * 864e5); days.push(d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate())); }
      const build = (src) => {
        if (s.tl) s.tl.destroy();
        const layer = src + "_Combined_Flood_3-Day";
        const frames = days.map((d) => ({ time: Date.parse(d + "T00:00:00Z") / 1000, tiles: [floodProtocol ? "gibsflood://" + layer + "/" + d + "/{z}/{y}/{x}" : GIBS + layer + "/default/" + d + "/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png"] }));
        // the satellite also marks open water: the flood pictures go under the map's own water, so that only water on land (floods) shows
        s.tl = ctx.timeline("t", frames, { maxzoom: 9, opacity: 0.95, before: ctx.map.getLayer("water") ? "water" : undefined, attribution: 'Flood detections: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA LANCE / GIBS</a>',
          fmt: (sec) => "3 days to " + new Date(sec * 1000).toLocaleDateString([], { month: "short", day: "numeric", timeZone: "UTC" }) });
      };
      s.src = tabs(ctx, "src", "flood.src", "VIIRS", [["VIIRS", "VIIRS"], ["MODIS", "MODIS"]], build);
      build(s.src.v);
    },
    off(ctx) { if (ctx.state.tl) ctx.state.tl.destroy(); ctx.state.tl = null; },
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
  const VEI_NAME = ["Gentle", "Gentle", "Explosive", "Severe", "Cataclysmic", "Paroxysmal", "Colossal", "Super-colossal"];
  Earthdar.register({
    id: "volcanoes", cat: "hazards", label: "Volcanoes", title: "Volcanoes: Eruptions and Alert Levels", kind: "points", help: "Significant eruptions of the last 10, 50 or 100 years (NOAA NCEI) and US volcano alert levels (USGS)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      ensure(map, "volc-us", [{ id: "volc-us", type: "circle", paint: { "circle-radius": ["get", "r"], "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 1.5, "circle-opacity": 0.9 } }]);
      ensure(map, "volc-erupt", [{ id: "volc-erupt", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "vei"], 2], 0, 5, 3, 9, 5, 14, 7, 20],
        "circle-color": ["match", ["coalesce", ["get", "vei"], -1], -1, "#868e96", 0, "#fcc419", 1, "#fcc419", 2, "#f59f00", 3, "#e8590c", 4, "#c92a2a", 5, "#7a1f1f", "#3b0a0a"],
        "circle-stroke-color": "#000", "circle-stroke-width": 1.5, "circle-opacity": 0.88 } }]);
      show(map, ["volc-us", "volc-erupt"], true);
      const out = ctx.dock("n"); out.innerHTML = '<div class="readout">--</div>';
      const now = new Date().getUTCFullYear();
      let usHot = 0, eruptCount = 0;
      const paint = () => { out.firstChild.innerHTML = "<span><b>" + eruptCount + "</b> eruptions" + (usHot ? " · <b>" + usHot + "</b> US elevated" : "") + "</span>"; };
      async function loadEruptions(years) {
        const items = await allPages(ctx, "volcanoes", "minYear=" + (now - Number(years)));
        if (!ctx.isOn()) return;
        const feats = items.filter((i) => i.latitude != null && i.longitude != null).map((i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [i.longitude, i.latitude] },
          properties: { name: i.name, country: i.country, vei: i.vei == null ? null : i.vei, date: dateOf(i.year, i.month, i.day), morph: i.morphology || "", elev: i.elevation, deaths: i.deathsAmountOrderTotal || 0 } }));
        map.getSource("volc-erupt").setData({ type: "FeatureCollection", features: feats });
        eruptCount = feats.length; paint();
      }
      s.years = tabs(ctx, "years", "volc.years", "10", [["10", "10 years"], ["50", "50 years"], ["100", "100 years"]], (v) => loadEruptions(v).catch(() => ctx.notice("Eruption data unavailable")));
      const us = async () => {
        const [list, mon] = await Promise.all([ctx.getJSON("https://volcanoes.usgs.gov/hans-public/api/volcano/getUSVolcanoes"), ctx.getJSON("https://volcanoes.usgs.gov/hans-public/api/volcano/getMonitoredVolcanoes")]);
        if (!ctx.isOn()) return;
        const lvl = {}; mon.forEach((m) => { lvl[m.vnum] = m; });
        const feats = list.filter((v) => v.latitude != null).map((v) => {
          const m = lvl[v.vnum], a = ALERT[m ? m.color_code : ""] || null;
          return { type: "Feature", geometry: { type: "Point", coordinates: [v.longitude, v.latitude] },
            properties: { name: v.volcano_name, region: v.region, elev: v.elevation_meters, color: a ? a[0] : "#ced4da", r: a ? a[1] : 3.5, code: m ? m.color_code : "", level: m ? m.alert_level : "Not monitored", obs: v.obs_fullname, url: v.volcano_url, threat: v.nvews_threat || "" } };
        });
        map.getSource("volc-us").setData({ type: "FeatureCollection", features: feats });
        usHot = feats.filter((f) => f.properties.code && f.properties.code !== "GREEN").length; paint();
      };
      await Promise.all([loadEruptions(s.years.v), us().catch(() => ctx.notice("USGS alert levels unavailable"))]).catch(() => ctx.notice("Eruption data unavailable"));
      const E = ctx.esc;
      s.un = [
        ctx.pointer("volc-erupt", (e) => {
          const p = e.features[0].properties, v = p.vei == null || p.vei === "null" ? null : Number(p.vei);
          ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.name) + "</b>" + E(p.country || "") + "<div class='m'>" + E(p.date) + (v === null ? "" : "<br>VEI " + v + " " + E(VEI_NAME[Math.min(7, v)])) + (p.morph ? "<br>" + E(p.morph) : "") + (p.elev ? " · " + Number(p.elev).toLocaleString() + " m" : "") + "</div>NOAA NCEI significant eruptions");
        }),
        ctx.pointer("volc-us", (e) => {
          const p = e.features[0].properties;
          ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.name) + "</b>" + E(p.region || "") + "<div class='m'>" + (p.code ? E(p.code) + " · " + E(p.level) : "Not monitored") + "<br>" + (p.elev ? Number(p.elev).toLocaleString() + " m · " : "") + E(p.threat) + "<br>" + E(p.obs || "") + "</div>" + link(E, p.url, "Observatory page"));
        }),
      ];
    },
    off(ctx) { (ctx.state.un || []).forEach((f) => f()); show(ctx.map, ["volc-us", "volc-erupt"], false); },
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
  Earthdar.register({
    id: "tsunami", cat: "hazards", label: "Tsunami Alerts", title: "Tsunami Alerts and DART Buoys", kind: "points", help: "Current tsunami bulletins (PTWC and NTWC), DART buoys and past tsunamis (NOAA)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      ensure(map, "tsu-hist", [{ id: "tsu-hist", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "h"], 0], 0, 4, 1, 6, 5, 10, 30, 18], "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "h"], 0], 0, "#74c0fc", 1, "#339af0", 5, "#1864ab", 15, "#862e9c"],
        "circle-stroke-color": "#000", "circle-stroke-width": 1, "circle-opacity": 0.8 } }], ctx.firstSymbol());
      ensure(map, "tsu-dart", [{ id: "tsu-dart", type: "circle", paint: { "circle-radius": 4.5, "circle-color": "#fff", "circle-stroke-color": "#000", "circle-stroke-width": 2 } }]);
      ensure(map, "tsu-now", [{ id: "tsu-now", type: "circle", paint: { "circle-radius": 11, "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 2.5 } }]);
      show(map, ["tsu-hist", "tsu-dart", "tsu-now"], true);
      const out = ctx.dock("n"); out.innerHTML = '<div class="readout">--</div>';
      let banner = "", hist = "";
      const paint = () => { out.firstChild.innerHTML = "<span>" + banner + hist + "</span>"; };
      async function loadHistory(v) {
        if (v === "now") { map.getSource("tsu-hist").setData(empty()); hist = ""; paint(); return; }
        const items = await allPages(ctx, "tsunamis/events", "minYear=" + (new Date().getUTCFullYear() - Number(v)));
        if (!ctx.isOn() || s.years.v !== v) return;
        const feats = items.filter((i) => i.latitude != null && i.longitude != null && (i.eventValidity == null || i.eventValidity >= 3)).map((i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [i.longitude, i.latitude] },
          properties: { h: i.maxWaterHeight == null ? null : i.maxWaterHeight, date: dateOf(i.year, i.month, i.day), place: [i.locationName, i.country].filter(Boolean).join(", "), cause: CAUSE[i.causeCode] || "", mag: i.eqMagnitude == null ? "" : i.eqMagnitude, runups: i.numRunups || 0, deaths: i.deathsTotal || 0 } }));
        map.getSource("tsu-hist").setData({ type: "FeatureCollection", features: feats });
        hist = " · <b>" + feats.length + "</b>&nbsp;tsunamis"; paint();
      }
      s.years = tabs(ctx, "years", "tsu.years", "now", [["now", "Now"], ["10", "10 years"], ["30", "30 years"]], (v) => loadHistory(v).catch(() => ctx.notice("Tsunami history unavailable")));
      async function loadNow() {
        const list = await ctx.getJSON("https://api.weather.gov/products/types/TSU");
        const recent = (list["@graph"] || []).filter((x) => Date.now() - Date.parse(x.issuanceTime) < 72 * 36e5);
        const pick = [], seen = {};
        recent.forEach((x) => { seen[x.issuingOffice] = (seen[x.issuingOffice] || 0) + 1; if (seen[x.issuingOffice] <= 4) pick.push(x); });
        const msgs = (await Promise.all(pick.map((x) => ctx.getJSON("https://api.weather.gov/products/" + x.id).then(parseBulletin).catch(() => null)))).filter(Boolean).sort((a, b) => b.time - a.time);
        if (!ctx.isOn()) return;
        const feats = [], byEvent = {};
        msgs.forEach((m) => { if (m.lat === null) return; const k = m.origin + "|" + m.loc; if (byEvent[k]) return; byEvent[k] = 1;
          feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [m.lon, m.lat] }, properties: { color: TL[m.level][0], level: TL[m.level][1], head: m.head, office: m.office, time: m.time, mag: m.mag || "", loc: m.loc, origin: m.origin } }); });
        map.getSource("tsu-now").setData({ type: "FeatureCollection", features: feats });
        const order = ["threat", "warning", "advisory", "watch", "info", "none"], top = msgs.length ? order.find((l) => msgs.some((m) => m.level === l)) : null;
        banner = !msgs.length ? "No bulletins in 3 days" : top === "none" || top === "info" ? "<b>No active alerts</b>" : "<b>" + TL[top][1] + "</b>";
        if (msgs.length) banner += " · " + ago(msgs[0].time);
        paint();
      }
      try { const d = await ctx.getJSON("/data/static/dart.json"); map.getSource("tsu-dart").setData({ type: "FeatureCollection", features: d.rows.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r[2], r[1]] }, properties: { id: r[0], name: r[3] } })) }); } catch (e) { /* buoys are optional */ }
      await Promise.all([loadNow().catch(() => ctx.notice("Tsunami bulletins unavailable")), loadHistory(s.years.v).catch(() => ctx.notice("Tsunami history unavailable"))]);
      s.refresh = setInterval(() => loadNow().catch(() => {}), 5 * 60000);
      s.un = [
        ctx.pointer("tsu-now", (e) => { const p = e.features[0].properties;
          ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.level) + "</b>" + E(p.loc || p.head) + "<div class='m'>" + (p.mag ? "M " + E(p.mag) + "<br>" : "") + E(p.head) + "<br>" + E(p.office === "PHEB" ? "PTWC" : p.office) + " · " + ago(Number(p.time)) + "</div>" + link(E, "https://www.tsunami.gov/", "tsunami.gov")); }),
        ctx.pointer("tsu-dart", (e) => { const p = e.features[0].properties;
          ctx.popup(e.features[0].geometry.coordinates, "<b>DART " + E(p.id) + "</b>" + E(p.name.trim()) + "<div class='m'>deep-ocean tsunami buoy</div>" + link(E, "https://www.ndbc.noaa.gov/station_page.php?station=" + encodeURIComponent(p.id), "Live readings")); }),
        ctx.pointer("tsu-hist", (e) => { const p = e.features[0].properties;
          ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.place || "Tsunami") + "</b>" + E(p.date) + "<div class='m'>" + E(p.cause) + (p.mag !== "" ? " M " + E(p.mag) : "") + "<br>" + (p.h !== undefined && p.h !== null && p.h !== "null" ? "max water height " + E(p.h) + " m" : "no height recorded") + (Number(p.runups) ? "<br>" + E(p.runups) + " run-ups" : "") + (Number(p.deaths) ? "<br>" + E(p.deaths) + " deaths" : "") + "</div>NOAA NCEI"); }),
      ];
    },
    off(ctx) { clearInterval(ctx.state.refresh); (ctx.state.un || []).forEach((f) => f()); show(ctx.map, ["tsu-hist", "tsu-dart", "tsu-now"], false); },
  });
})();
