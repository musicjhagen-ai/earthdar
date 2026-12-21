/* Wildfire layers (cat "hazards"):
   fire-detections  Active fires: NASA FIRMS VIIRS hotspots of the last 24 h worldwide (NOAA-20, NOAA-21 and Suomi NPP, 8 bytes each, built hourly by
                    pipeline/air/build-air.mjs into /data/air/fires.bin), colored by fire radiative power; and the GOES fire temperature picture of
                    NASA GIBS, every 10 minutes (GOES-East: Americas and Atlantic; GOES-West: Pacific and the west coast), straight from GIBS.
   fire-perimeters  Current wildfire perimeters: US incidents (NIFC WFIGS, ArcGIS service, polygons, CORS open), Canada (CWFIS M3 satellite fire polygons,
                    WMS), Europe and the Mediterranean (EFFIS burnt areas, WMS).
   The bottom bar holds the filter tabs (ctx.filters) and the legend (ctx.legend, with a units button where there is a choice); a hotspot or a Canadian polygon opens a key / value detail
   (ctx.detail), the US perimeters are a list in the side panel (ctx.setItems: Largest, Updated).
   For testing against another host set window.EARTHDAR_AIR_BASE = "http://host:port/data/air/". */
(function () {
  "use strict";
  const BASE = () => window.EARTHDAR_AIR_BASE || "/data/air/";
  const empty = () => ({ type: "FeatureCollection", features: [] });
  const num = (n) => Number(n).toLocaleString();
  const when = (ms) => new Date(ms).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  function ago(ms) { const m = Math.round((Date.now() - ms) / 6e4); if (!isFinite(m) || m < 0) return ""; if (m < 90) return m + " min ago"; if (m < 2880) return Math.round(m / 60) + " h ago"; return Math.round(m / 1440) + " days ago"; }
  const where = (c) => Math.abs(c[1]).toFixed(2) + (c[1] >= 0 ? "° N" : "° S") + ", " + Math.abs(c[0]).toFixed(2) + (c[0] >= 0 ? "° E" : "° W");
  const centre = (geo) => {   // the middle of the bounding box of a polygon
    let w = 1e9, s = 1e9, e = -1e9, n = -1e9;
    (function walk(a) { if (typeof a[0] === "number") { if (a[0] < w) w = a[0]; if (a[0] > e) e = a[0]; if (a[1] < s) s = a[1]; if (a[1] > n) n = a[1]; } else a.forEach(walk); })(geo.coordinates);
    return [(w + e) / 2, (s + n) / 2];
  };
  const lite = (hex) => {   // dark data colors are lightened so that the black badge text stays readable
    const v = parseInt(hex.slice(1), 16), c = [v >> 16, (v >> 8) & 255, v & 255], k = (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 < 0.5 ? 0.55 : 0;
    return "#" + c.map((x) => Math.round(x + (255 - x) * k).toString(16).padStart(2, "0")).join("");
  };
  const bands = (cols) => "linear-gradient(90deg," + cols.map((c, i) => c + " " + (i * 100 / cols.length) + "% " + ((i + 1) * 100 / cols.length) + "%").join(",") + ")";
  function ensure(map, id, source, layers) {
    if (map.getSource(id)) return;
    map.addSource(id, Object.assign({ type: "geojson", data: empty() }, source));
    layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l)));
  }
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });

  /* ================================================================ active fires */
  const FRP_COL = ["#ffd000", "#ff9d00", "#ff4d00", "#d1001f", "#6a0013"], FRP_AT = [5, 20, 80, 300];
  const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/";
  const FD = "fire-det";
  /** newest-last list of 10-minute slots, as gibs.js does (GOES FireTemp trails real time by about an hour) */
  const slots = (n) => { const end = Math.floor((Date.now() - 60 * 6e4) / 6e5) * 6e5; return Array.from({ length: n }, (_, i) => end - (n - 1 - i) * 6e5); };
  Earthdar.register({
    id: "fire-detections", cat: "hazards", label: "Active Fires", title: "Active Fires (Satellite Hotspots)", kind: "points", help: "Fire hotspots seen by satellites: VIIRS for the last 24 hours worldwide, and the GOES fire picture every 10 minutes over the Americas",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      // params.mode: the Fires product chooses VIIRS / GOES-East / GOES-West in its Source cell (core.js), so the layer shows no Source tabs of its own
      const fixed = ["viirs", "East", "West"].includes(ctx.params.mode) ? ctx.params.mode : null;
      s.mode = fixed || (["viirs", "East", "West"].includes(ctx.store.get("fire.mode", "viirs")) ? ctx.store.get("fire.mode", "viirs") : "viirs");
      s.age = ["180", "720", "1440"].includes(ctx.store.get("fire.age", "1440")) ? Number(ctx.store.get("fire.age", "1440")) : 1440; s.built = 0; s.count = 0;
      s.frp = ["0", "20", "80", "300"].includes(ctx.store.get("fire.frp", "0")) ? Number(ctx.store.get("fire.frp", "0")) : 0;
      const fdFilter = () => ["all", ["<=", ["get", "age"], s.age], [">=", ["get", "frp"], s.frp]];
      ensure(map, FD, { attribution: 'Fires: <a href="https://firms.modaps.eosdis.nasa.gov" target="_blank" rel="noopener">NASA FIRMS</a> (VIIRS)' }, [
        { id: FD, type: "circle", filter: fdFilter(), layout: { "circle-sort-key": ["get", "frp"] }, paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 1.2, 4, 2.2, 8, 5, 12, 10], "circle-opacity": 0.85,
          "circle-color": ["step", ["get", "frp"], FRP_COL[0], FRP_AT[0], FRP_COL[1], FRP_AT[1], FRP_COL[2], FRP_AT[2], FRP_COL[3], FRP_AT[3], FRP_COL[4]],
          "circle-stroke-color": "#000", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0, 8, 0.8] } },
      ]);
      const readout = () => { if (s.filters && s.mode === "viirs") s.filters.readout(s.count ? "<b>" + num(s.count) + "</b>&nbsp;hotspots" + (s.built ? " · " + ago(s.built * 1000) : "") : "--"); };
      // VIIRS: the points with their age tabs, the legend and the count; GOES: the picture with its timeline
      function sync() {
        const v = s.mode === "viirs";
        if (s.filters) s.filters.remove();
        if (s.legend) { s.legend.remove(); s.legend = null; }
        const groups = fixed ? [] : [{ key: "mode", label: "Source", value: s.mode, options: [["viirs", "VIIRS"], ["East", "GOES East"], ["West", "GOES West"]], onChange: (x) => { if (x === s.mode) return; s.mode = x; ctx.store.set("fire.mode", x); sync(); } }];
        if (v) groups.push({ key: "age", label: "Age of the hotspots", value: String(s.age), options: [["180", "3 h"], ["720", "12 h"], ["1440", "24 h"]], onChange: (x) => { s.age = Number(x); ctx.store.set("fire.age", x); map.setFilter(FD, fdFilter()); } });
        if (v) groups.push({ key: "frp", label: "Minimum power", value: String(s.frp), options: [["0", "All"], ["20", "20+ MW"], ["80", "80+ MW"], ["300", "300+ MW"]], onChange: (x) => { s.frp = Number(x); ctx.store.set("fire.frp", x); map.setFilter(FD, fdFilter()); } });
        s.filters = ctx.filters(groups, { readout: v });
        if (v) s.legend = ctx.legend({ key: "fire-frp", lo: "5 MW", hi: "300+ MW", grad: bands(FRP_COL) });
        show(map, [FD], v); if (v) readout();
        if (s.tl) { s.tl.destroy(); s.tl = null; }
        if (!v) {
          const layer = "GOES-" + s.mode + "_ABI_FireTemp", iso = (t) => new Date(t).toISOString().replace(/\.\d+Z$/, "Z");
          s.tl = ctx.timeline("goes" + s.mode, slots(12).map((t) => ({ time: t / 1000, tiles: [GIBS + layer + "/default/" + iso(t) + "/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png"] })), {
            tileSize: 256, maxzoom: 7, opacity: 0.9, before: map.getLayer(FD) ? FD : undefined, attribution: 'GOES fire temperature: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a>',
            fmt: (t) => new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
          });
        }
      }
      sync();

      async function load() {
        try {
          const r = await fetch(BASE() + "fires.bin"); if (!r.ok) throw new Error(r.status);
          const buf = await r.arrayBuffer(); if (!ctx.isOn()) return;
          const dv = new DataView(buf), u8 = new Uint8Array(buf);
          if (u8[0] !== 70 || u8[1] !== 82 || u8[2] !== 49) throw new Error("format");
          s.built = dv.getUint32(4, true);
          const n = dv.getUint32(8, true), feats = new Array(n);
          for (let i = 0, o = 12; i < n; i++, o += 8) {
            const la = (u8[o] | (u8[o + 1] << 8) | (u8[o + 2] << 16)) / 16777215 * 180 - 90, lo = (u8[o + 3] | (u8[o + 4] << 8) | (u8[o + 5] << 16)) / 16777215 * 360 - 180;
            feats[i] = { type: "Feature", geometry: { type: "Point", coordinates: [lo, la] }, properties: { frp: Math.round((Math.pow(2, u8[o + 6] / 20) - 1) * 10) / 10, age: u8[o + 7] * 6 } };
          }
          s.count = n; map.getSource(FD).setData({ type: "FeatureCollection", features: feats });
          ctx.notice(""); readout();
        } catch (e) { ctx.notice("Fire hotspots unavailable"); if (s.mode === "viirs" && s.filters) s.filters.readout("Unavailable"); }
      }
      load(); s.refresh = setInterval(() => { load(); if (s.mode !== "viirs") sync(); }, 900000);
      s.un = ctx.pointer(FD, (e) => {
        const p = e.features[0].properties, c = e.features[0].geometry.coordinates, t = s.built * 1000 - p.age * 6e4, frp = Number(p.frp);
        ctx.detail({ lngLat: c, title: "Fire hotspot", sub: "VIIRS satellite", rows: [["Power", Math.round(frp) + " MW"], ["Seen", when(t) + " (" + ago(t) + ")"], ["Satellite", "NOAA-20, NOAA-21 or Suomi NPP"], ["Location", where(c)]], link: { href: "https://firms.modaps.eosdis.nasa.gov/map/", label: "NASA FIRMS" } });
      });
    },
    off(ctx) {
      const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.tl) s.tl.destroy(); s.tl = null;
      if (s.filters) s.filters.remove(); if (s.legend) s.legend.remove(); show(ctx.map, [FD], false);
    },
  });

  /* ================================================================ fire perimeters */
  const NIFC = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters_Current/FeatureServer/0/query";
  const EFFIS = (p) => "https://maps.effis.emergency.copernicus.eu/effis?service=WMS&version=1.3.0&request=GetMap&layers=modis.ba." + p + "&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true";
  // The CWFIS server sends no CORS headers and fails now and then, so the Worker relays it (src/proxy-cwfis.js, cached; the same WMS parameters)
  const CWFIS = location.origin + "/api/cwfis";
  const CWFIS_TILES = CWFIS + "?service=WMS&version=1.3.0&request=GetMap&layers=public:m3_polygons_current&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true";
  const PM = "perim", PML = [PM + "-fill", PM + "-line", PM + "-name"];
  const PERIOD = [["week", "7 days"], ["month", "30 days"], ["season", "Season"]];
  const REGIONS = [["us", "United States"], ["ca", "Canada"], ["eu", "Europe"]];
  const COL = { fire: "#e8590c", rx: "#4a6fa5" };
  const merc = (lng, lat) => [lng * 20037508.34 / 180, Math.log(Math.tan((90 + lat) * Math.PI / 360)) / (Math.PI / 180) * 20037508.34 / 180];
  Earthdar.register({
    id: "fire-perimeters", cat: "hazards", label: "Fire Perimeters", title: "Wildfire Perimeters", kind: "overlay", help: "Current wildfire perimeters: United States (NIFC), Canada (CWFIS satellite fire polygons) and Europe (EFFIS burnt areas)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      const on = (k) => ctx.store.get("perim." + k, "1") !== "0";
      s.us = on("us"); s.ca = on("ca"); s.eu = on("eu"); s.period = PERIOD.some((p) => p[0] === ctx.store.get("perim.period", "season")) ? ctx.store.get("perim.period", "season") : "season"; s.n = null;
      s.ha = ctx.store.get("perim.unit", "acres") === "ha"; s.feats = [];
      ensure(map, PM, { attribution: 'US perimeters: <a href="https://data-nifc.opendata.arcgis.com" target="_blank" rel="noopener">NIFC WFIGS</a>' }, [
        { id: PM + "-fill", type: "fill", paint: { "fill-color": ["match", ["get", "type"], "RX", COL.rx, COL.fire], "fill-opacity": 0.35 } },
        { id: PM + "-line", type: "line", paint: { "line-color": ["match", ["get", "type"], "RX", "#2b4a78", "#a63d00"], "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.8, 8, 2] } },
        { id: PM + "-name", type: "symbol", minzoom: 7, layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 11 }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } },
      ]);
      const area = (ac) => (s.ha ? num(Math.round(ac * 0.404686)) + " ha" : num(Math.round(ac)) + " acres");
      const areaHa = (ha) => (s.ha ? num(Math.round(ha)) + " ha" : num(Math.round(ha * 2.47105)) + " acres");
      const short = (ac) => { const v = s.ha ? ac * 0.404686 : ac; return v >= 1e6 ? (v / 1e6).toFixed(1) + "M" : v >= 1e4 ? Math.round(v / 1e3) + "K" : v >= 1e3 ? (v / 1e3).toFixed(1) + "K" : String(Math.round(v)); };

      // the bar: one group of three region toggles (each lit while its region is on), the period of the European burnt areas, the count
      const readout = () => { if (s.filters) s.filters.readout(s.us ? (s.n == null ? "--" : "<b>" + num(s.n) + "</b>&nbsp;US perimeters") : ""); };
      function bar() {
        if (s.filters) s.filters.remove();
        const groups = [{ key: "regions", label: "Regions", multi: true, value: REGIONS.filter((r) => s[r[0]]).map((r) => r[0]), options: REGIONS.map((r) => [r[0], r[1]]), onChange: (k, on) => {
          s[k] = on; ctx.store.set("perim." + k, on ? "1" : "0");
          if (k === "us" && s.us && !s.loaded) load();
          if (k === "eu") bar();
          sync();
        } }];
        if (s.eu) groups.push({ key: "period", label: "Europe: burnt areas of the last", value: s.period, options: PERIOD, onChange: (v) => { s.period = v; ctx.store.set("perim.period", v); sync(); } });
        s.filters = ctx.filters(groups, { readout: true }); readout();
      }
      function legend() {
        if (s.legend) { s.legend.remove(); s.legend = null; }
        if (s.us) s.legend = ctx.legend({ lo: "Wildfire", hi: "Prescribed", grad: bands([COL.fire, COL.rx]), unit: s.ha ? "ha" : "acres", onUnit: () => { s.ha = !s.ha; ctx.store.set("perim.unit", s.ha ? "ha" : "acres"); legend(); publish(); } });
      }

      // raster layers (WMS) for Canada and Europe, under the labels
      function raster(id, tiles, attribution) {
        if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id);
        map.addSource(id, { type: "raster", tiles: [tiles], tileSize: 512, minzoom: 1, maxzoom: 12, attribution });
        if (id === "perim-ca") s.caOk = true;
        map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": 0.8, "raster-fade-duration": 0 } }, ctx.firstSymbol());
      }
      function sync() {
        show(map, PML, s.us);
        if (s.ca) { if (!map.getSource("perim-ca")) raster("perim-ca", CWFIS_TILES, 'Canada: <a href="https://cwfis.cfs.nrcan.gc.ca" target="_blank" rel="noopener">CWFIS</a>, Natural Resources Canada (Open Government Licence - Canada)'); show(map, ["perim-ca"], true); } else show(map, ["perim-ca"], false);
        if (s.eu) { if (s.euPeriod !== s.period || !map.getSource("perim-eu")) { s.euPeriod = s.period; raster("perim-eu", EFFIS(s.period), 'Europe: <a href="https://effis.jrc.ec.europa.eu" target="_blank" rel="noopener">EFFIS</a>, European Commission (CC BY 4.0)'); } show(map, ["perim-eu"], true); } else show(map, ["perim-eu"], false);
        legend(); readout(); publish();
      }

      const item = (f) => {
        const p = f.properties, rx = p.type === "RX", ac = Number(p.acres) || 0, cont = p.cont != null && p.cont !== "null" ? Math.round(p.cont) : null;
        const rows = [["Type", rx ? "Prescribed fire" : "Wildfire"], ["Size", area(ac)]];
        if (cont !== null) rows.push(["Contained", cont + "%"]);
        if (p.st) rows.push(["State", p.st]);
        if (p.disc) rows.push(["Discovered", when(Number(p.disc))]);
        if (p.cause) rows.push(["Cause", String(p.cause).toLowerCase()]);
        if (p.upd) rows.push(["Updated", when(Number(p.upd)) + " (" + ago(Number(p.upd)) + ")"]);
        return { id: p.id, lngLat: centre(f.geometry), acres: ac, upd: Number(p.upd) || 0, badge: short(ac), badgeColor: lite(rx ? COL.rx : COL.fire), title: p.name || "Fire", sub: [area(ac), p.st, cont !== null ? cont + "% contained" : ""].filter(Boolean).join(" · "),
          detail: { title: p.name || "Fire", sub: rx ? "Prescribed fire" : "Wildfire", rows, link: { href: "https://data-nifc.opendata.arcgis.com/", label: "NIFC" } } };
      };
      function publish() {
        ctx.setItems(s.us ? s.feats.map(item) : [], { noun: "perimeters", empty: s.us ? "No perimeters" : "United States is off", sorts: [["Largest", (a, b) => b.acres - a.acres], ["Updated", (a, b) => b.upd - a.upd]] });
      }

      async function load() {
        if (!s.us) return;
        try {
          const q = new URLSearchParams({ where: "poly_GISAcres>=10", outFields: "poly_IncidentName,poly_GISAcres,poly_PolygonDateTime,attr_PercentContained,attr_FireDiscoveryDateTime,attr_POOState,attr_IncidentTypeCategory,attr_FireCause", outSR: "4326", geometryPrecision: "3", maxAllowableOffset: "0.001", resultRecordCount: "2000", f: "geojson" });
          const d = await ctx.getJSON(NIFC + "?" + q);
          if (!ctx.isOn()) return;
          const feats = d.features.filter((f) => f.geometry).map((f, i) => { const p = f.properties; return { type: "Feature", geometry: f.geometry, properties: { id: String(i), name: p.poly_IncidentName, acres: p.poly_GISAcres, upd: p.poly_PolygonDateTime, cont: p.attr_PercentContained, disc: p.attr_FireDiscoveryDateTime, st: String(p.attr_POOState || "").replace(/^US-/, ""), type: p.attr_IncidentTypeCategory, cause: p.attr_FireCause } }; });
          map.getSource(PM).setData({ type: "FeatureCollection", features: feats }); s.feats = feats; s.n = feats.length; s.loaded = true; ctx.notice(""); readout(); publish();
        } catch (e) { ctx.notice("US fire perimeters unavailable"); if (s.us && s.filters) s.filters.readout("Unavailable"); }
      }
      // a failed Canada tile (the relay answers 502 when CWFIS is down and nothing is stored): say so; the next good tile clears it
      s.onError = (e) => { if (e && e.sourceId === "perim-ca" && s.ca) { s.caOk = false; ctx.notice("Canada fire polygons unavailable"); } };
      s.onData = (e) => { if (e && e.sourceId === "perim-ca" && e.tile && s.ca && !s.caOk) { s.caOk = true; ctx.notice(""); } };
      map.on("error", s.onError); map.on("data", s.onData);
      bar(); legend(); load(); s.refresh = setInterval(load, 900000); sync();

      s.un = ctx.pointer(PM + "-fill", (e) => ctx.openItem(e.features[0].properties.id));
      // Canada is a picture (WMS): ask the server what is under the click
      s.onClick = async (e) => {
        if (!s.ca || map.queryRenderedFeatures(e.point, { layers: [PM + "-fill"] }).length) return;
        const { lng, lat } = e.lngLat; if (lat < 41 || lat > 84 || lng > -50 || lng < -142) return;
        const [x, y] = merc(lng, lat), res = 78271.5 / Math.pow(2, map.getZoom()), h = res * 50;
        const q = new URLSearchParams({ service: "WMS", version: "1.3.0", request: "GetFeatureInfo", layers: "public:m3_polygons_current", query_layers: "public:m3_polygons_current", crs: "EPSG:3857", bbox: [x - h, y - h, x + h, y + h].join(","), width: "101", height: "101", i: "50", j: "50", info_format: "application/json" });
        try {
          const d = await ctx.getJSON(CWFIS + "?" + q), f = d.features && d.features[0]; if (!f) return;
          const p = f.properties, rows = [];
          if (p.area != null) rows.push(["Size", areaHa(Number(p.area))]);
          if (p.hcount) rows.push(["Hotspots", num(p.hcount)]);
          if (p.firstdate) rows.push(["First seen", when(Date.parse(p.firstdate))]);
          if (p.lastdate) rows.push(["Last seen", when(Date.parse(p.lastdate))]);
          rows.push(["Location", where([lng, lat])]);
          ctx.detail({ lngLat: [lng, lat], title: "Fire polygon", sub: "Satellite hotspots grouped by CWFIS", rows, link: { href: "https://cwfis.cfs.nrcan.gc.ca/", label: "CWFIS" } });
        } catch (err) { /* no answer: no detail */ }
      };
      map.on("click", s.onClick);
    },
    off(ctx) {
      const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.onClick) ctx.map.off("click", s.onClick);
      if (s.onError) ctx.map.off("error", s.onError); if (s.onData) ctx.map.off("data", s.onData);
      if (s.filters) s.filters.remove(); if (s.legend) s.legend.remove();
      show(ctx.map, PML.concat(["perim-ca", "perim-eu"]), false);
    },
  });
})();
