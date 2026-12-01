/* Wildfire layers (cat "hazards"):
   fire-detections  Active fires: NASA FIRMS VIIRS hotspots of the last 24 h worldwide (NOAA-20 and NOAA-21, 8 bytes each, built hourly by
                    pipeline/air/build-air.mjs into /data/air/fires.bin), colored by fire radiative power; and the GOES fire temperature picture of
                    NASA GIBS, every 10 minutes (GOES-East: Americas and Atlantic; GOES-West: Pacific and the west coast), straight from GIBS.
   fire-perimeters  Current wildfire perimeters: US incidents (NIFC WFIGS, ArcGIS service, polygons, CORS open), Canada (CWFIS M3 satellite fire polygons,
                    WMS), Europe and the Mediterranean (EFFIS burnt areas, WMS).
   For testing against another host set window.EARTHDAR_AIR_BASE = "http://host:port/data/air/". */
(function () {
  "use strict";
  const BASE = () => window.EARTHDAR_AIR_BASE || "/data/air/";
  if (!document.getElementById("air-css")) { const l = document.createElement("link"); l.id = "air-css"; l.rel = "stylesheet"; l.href = "/css/air.css"; document.head.appendChild(l); }
  const empty = () => ({ type: "FeatureCollection", features: [] });
  const num = (n) => Number(n).toLocaleString();
  const when = (ms) => new Date(ms).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  function ago(ms) { const m = Math.round((Date.now() - ms) / 6e4); if (!isFinite(m) || m < 0) return ""; if (m < 90) return m + " min ago"; if (m < 2880) return Math.round(m / 60) + " h ago"; return Math.round(m / 1440) + " days ago"; }
  function ensure(map, id, source, layers) {
    if (map.getSource(id)) return;
    map.addSource(id, Object.assign({ type: "geojson", data: empty() }, source));
    layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l)));
  }
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const pressed = (root, test) => root.querySelectorAll("button").forEach((b) => b.setAttribute(b.hasAttribute("aria-pressed") ? "aria-pressed" : "aria-selected", String(test(b.dataset.v))));

  /* ================================================================ active fires */
  const FRP_COL = ["#ffd000", "#ff9d00", "#ff4d00", "#d1001f", "#6a0013"], FRP_AT = [5, 20, 80, 300];
  const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/";
  const FD = "fire-det";
  /** newest-last list of 10-minute slots, as gibs.js does (GOES FireTemp trails real time by about an hour) */
  const slots = (n) => { const end = Math.floor((Date.now() - 60 * 6e4) / 6e5) * 6e5; return Array.from({ length: n }, (_, i) => end - (n - 1 - i) * 6e5); };
  Earthdar.register({
    id: "fire-detections", cat: "hazards", label: "Active Fires", title: "Active Fires (Satellite Hotspots)", kind: "points", help: "Fire hotspots seen by satellites: VIIRS for the last 24 hours worldwide, and the GOES fire picture every 10 minutes over the Americas",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.mode = ["viirs", "East", "West"].includes(ctx.store.get("fire.mode", "viirs")) ? ctx.store.get("fire.mode", "viirs") : "viirs";
      s.age = ["180", "720", "1440"].includes(ctx.store.get("fire.age", "1440")) ? Number(ctx.store.get("fire.age", "1440")) : 1440; s.built = 0; s.count = 0;
      ensure(map, FD, { attribution: 'Fires: <a href="https://firms.modaps.eosdis.nasa.gov" target="_blank" rel="noopener">NASA FIRMS</a> (VIIRS)' }, [
        { id: FD, type: "circle", filter: ["<=", ["get", "age"], s.age], layout: { "circle-sort-key": ["get", "frp"] }, paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 1.2, 4, 2.2, 8, 5, 12, 10], "circle-opacity": 0.85,
          "circle-color": ["step", ["get", "frp"], FRP_COL[0], FRP_AT[0], FRP_COL[1], FRP_AT[1], FRP_COL[2], FRP_AT[2], FRP_COL[3], FRP_AT[3], FRP_COL[4]],
          "circle-stroke-color": "#000", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0, 8, 0.8] } },
      ]);
      const src = ctx.dock("src"), age = ctx.dock("age"), leg = ctx.dock("legend"), out = ctx.dock("n");
      src.innerHTML = '<div class="tabs"><button data-v="viirs" title="VIIRS hotspots of the last 24 hours, worldwide">VIIRS 24 h</button><button data-v="East" title="GOES-East fire picture every 10 minutes: the Americas and the Atlantic">GOES East</button><button data-v="West" title="GOES-West fire picture every 10 minutes: the Pacific and the west coast">GOES West</button></div>';
      age.innerHTML = '<div class="tabs"><button data-v="180">3 h</button><button data-v="720">12 h</button><button data-v="1440">24 h</button></div>';
      leg.innerHTML = '<div class="aq-legend"><span class="aq-unit" title="Fire radiative power in megawatts">MW</span>' + FRP_COL.map((c, i) => '<i style="background:' + c + (i > 2 ? ";color:#fff" : "") + '" title="' + (i === 0 ? "Below 5 MW" : i === 4 ? "Above 300 MW" : FRP_AT[i - 1] + " to " + FRP_AT[i] + " MW") + '">' + (i === 4 ? "300+" : "&lt;" + FRP_AT[i]) + "</i>").join("") + "</div>";
      out.innerHTML = '<div class="readout">--</div>';
      const readout = () => { out.innerHTML = '<div class="readout"><b>' + num(s.count) + "</b>&nbsp;hotspots" + (s.built ? " · " + ago(s.built * 1000) : "") + "</div>"; };
      // VIIRS mode: the points with their age tabs, legend and count; GOES mode: the picture with its timeline
      function sync() {
        const v = s.mode === "viirs";
        pressed(src, (x) => x === s.mode); pressed(age, (x) => Number(x) === s.age);
        age.style.display = leg.style.display = out.style.display = v ? "" : "none";
        show(map, [FD], v); if (v) readout();
        if (s.tl) { s.tl.destroy(); s.tl = null; }
        if (!v) {
          const layer = "GOES-" + s.mode + "_ABI_FireTemp", iso = (t) => new Date(t).toISOString().replace(/.d+Z$/, "Z");
          s.tl = ctx.timeline("goes" + s.mode, slots(12).map((t) => ({ time: t / 1000, tiles: [GIBS + layer + "/default/" + iso(t) + "/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png"] })), {
            tileSize: 256, maxzoom: 7, opacity: 0.9, before: map.getLayer(FD) ? FD : undefined, attribution: 'GOES fire temperature: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a>',
            fmt: (t) => new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }),
          });
        }
      }
      src.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v || v === s.mode) return; s.mode = v; ctx.store.set("fire.mode", v); sync(); });
      age.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s.age = Number(v); ctx.store.set("fire.age", v); map.setFilter(FD, ["<=", ["get", "age"], s.age]); pressed(age, (x) => Number(x) === s.age); });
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
          ctx.notice(""); if (s.mode === "viirs") readout();
        } catch (e) { ctx.notice("Fire hotspots unavailable"); }
      }
      load(); s.refresh = setInterval(() => { load(); if (s.mode !== "viirs") sync(); }, 900000);
      s.un = ctx.pointer(FD, (e) => {
        const p = e.features[0].properties, t = s.built * 1000 - p.age * 6e4;
        ctx.popup(e.features[0].geometry.coordinates, "<b>Fire hotspot</b><i class='sw' style='background:" + FRP_COL[FRP_AT.filter((x) => p.frp >= x).length] + "'></i>power " + Math.round(p.frp) + " MW" +
          "<div class='m'>seen " + E(when(t)) + " (" + E(ago(t)) + ")<br>NASA FIRMS, VIIRS satellite</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); if (ctx.state.tl) ctx.state.tl.destroy(); ctx.state.tl = null; show(ctx.map, [FD], false); },
  });

  /* ================================================================ fire perimeters */
  const NIFC = "https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters_Current/FeatureServer/0/query";
  const EFFIS = (p) => "https://maps.effis.emergency.copernicus.eu/effis?service=WMS&version=1.3.0&request=GetMap&layers=modis.ba." + p + "&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true";
  const CWFIS = "https://cwfis.cfs.nrcan.gc.ca/geoserver/public/wms";
  const CWFIS_TILES = CWFIS + "?service=WMS&version=1.3.0&request=GetMap&layers=public:m3_polygons_current&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true";
  const PM = "perim", PML = [PM + "-fill", PM + "-line", PM + "-name"];
  const PERIOD = [["week", "7 days"], ["month", "30 days"], ["season", "Season"]];
  const merc = (lng, lat) => [lng * 20037508.34 / 180, Math.log(Math.tan((90 + lat) * Math.PI / 360)) / (Math.PI / 180) * 20037508.34 / 180];
  Earthdar.register({
    id: "fire-perimeters", cat: "hazards", label: "Fire Perimeters", title: "Wildfire Perimeters", kind: "overlay", help: "Current wildfire perimeters: United States (NIFC), Canada (CWFIS satellite fire polygons) and Europe (EFFIS burnt areas)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      const on = (k) => ctx.store.get("perim." + k, "1") !== "0";
      s.us = on("us"); s.ca = on("ca"); s.eu = on("eu"); s.period = PERIOD.some((p) => p[0] === ctx.store.get("perim.period", "season")) ? ctx.store.get("perim.period", "season") : "season"; s.n = null;
      ensure(map, PM, { attribution: 'US perimeters: <a href="https://data-nifc.opendata.arcgis.com" target="_blank" rel="noopener">NIFC WFIGS</a>' }, [
        { id: PM + "-fill", type: "fill", paint: { "fill-color": ["match", ["get", "type"], "RX", "#4a6fa5", "#e8590c"], "fill-opacity": 0.35 } },
        { id: PM + "-line", type: "line", paint: { "line-color": ["match", ["get", "type"], "RX", "#2b4a78", "#a63d00"], "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.8, 8, 2] } },
        { id: PM + "-name", type: "symbol", minzoom: 7, layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 11 }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } },
      ]);
      const root = ctx.dock("src"), per = ctx.dock("eu"), leg = ctx.dock("legend"), out = ctx.dock("n");
      root.innerHTML = '<div class="tabs"><button data-v="us" aria-pressed="false" title="United States: NIFC incident perimeters">United States</button><button data-v="ca" aria-pressed="false" title="Canada: CWFIS satellite fire polygons of this season">Canada</button><button data-v="eu" aria-pressed="false" title="Europe and the Mediterranean: EFFIS burnt areas">Europe</button></div>';
      per.innerHTML = '<div class="tabs">' + PERIOD.map((p) => '<button data-v="' + p[0] + '" title="EFFIS burnt areas: ' + p[1] + '">' + p[1] + "</button>").join("") + "</div>";
      leg.innerHTML = '<div class="aq-legend"><span class="aq-unit">US</span><i style="background:#e8590c;color:#fff">Wildfire</i><i style="background:#4a6fa5;color:#fff">Prescribed</i></div>';
      out.innerHTML = '<div class="readout">--</div>';
      const readout = () => { out.innerHTML = '<div class="readout">' + (s.us ? (s.n == null ? "--" : "<b>" + num(s.n) + "</b>&nbsp;US perimeters") : "") + "</div>"; };

      // raster layers (WMS) for Canada and Europe, under the labels
      function raster(id, tiles, attribution) {
        if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id);
        map.addSource(id, { type: "raster", tiles: [tiles], tileSize: 512, minzoom: 1, maxzoom: 12, attribution });
        map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": 0.8, "raster-fade-duration": 0 } }, ctx.firstSymbol());
      }
      function sync() {
        root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(s[b.dataset.v])));
        pressed(per, (v) => v === s.period);
        per.style.display = s.eu ? "" : "none"; leg.style.display = s.us ? "" : "none";
        show(map, PML, s.us);
        if (s.ca) { if (!map.getSource("perim-ca")) raster("perim-ca", CWFIS_TILES, 'Canada: <a href="https://cwfis.cfs.nrcan.gc.ca" target="_blank" rel="noopener">CWFIS</a>, Natural Resources Canada (Open Government Licence - Canada)'); show(map, ["perim-ca"], true); } else show(map, ["perim-ca"], false);
        if (s.eu) { if (s.euPeriod !== s.period || !map.getSource("perim-eu")) { s.euPeriod = s.period; raster("perim-eu", EFFIS(s.period), 'Europe: <a href="https://effis.jrc.ec.europa.eu" target="_blank" rel="noopener">EFFIS</a>, European Commission (CC BY 4.0)'); } show(map, ["perim-eu"], true); } else show(map, ["perim-eu"], false);
        readout();
      }
      root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s[v] = !s[v]; ctx.store.set("perim." + v, s[v] ? "1" : "0"); if (v === "us" && s.us && !s.loaded) load(); sync(); });
      per.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s.period = v; ctx.store.set("perim.period", v); sync(); });

      async function load() {
        if (!s.us) return;
        try {
          const q = new URLSearchParams({ where: "poly_GISAcres>=10", outFields: "poly_IncidentName,poly_GISAcres,poly_PolygonDateTime,attr_PercentContained,attr_FireDiscoveryDateTime,attr_POOState,attr_IncidentTypeCategory,attr_FireCause", outSR: "4326", geometryPrecision: "3", maxAllowableOffset: "0.001", resultRecordCount: "2000", f: "geojson" });
          const d = await ctx.getJSON(NIFC + "?" + q);
          if (!ctx.isOn()) return;
          const feats = d.features.filter((f) => f.geometry).map((f) => { const p = f.properties; return { type: "Feature", geometry: f.geometry, properties: { name: p.poly_IncidentName, acres: p.poly_GISAcres, upd: p.poly_PolygonDateTime, cont: p.attr_PercentContained, disc: p.attr_FireDiscoveryDateTime, st: String(p.attr_POOState || "").replace(/^US-/, ""), type: p.attr_IncidentTypeCategory, cause: p.attr_FireCause } }; });
          map.getSource(PM).setData({ type: "FeatureCollection", features: feats }); s.n = feats.length; s.loaded = true; ctx.notice(""); readout();
        } catch (e) { ctx.notice("US fire perimeters unavailable"); }
      }
      load(); s.refresh = setInterval(load, 900000); sync();

      s.un = ctx.pointer(PM + "-fill", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.lngLat, "<b>" + E(p.name || "Fire") + "</b>" + (p.type === "RX" ? "Prescribed fire" : "Wildfire") +
          "<div class='m'>" + num(Math.round(p.acres)) + " acres" + (p.cont != null && p.cont !== "null" ? " · " + Math.round(p.cont) + "% contained" : "") + (p.st ? "<br>" + E(p.st) : "") +
          (p.disc && p.disc !== "null" ? "<br>discovered " + E(when(Number(p.disc))) : "") + (p.cause && p.cause !== "null" ? "<br>cause: " + E(String(p.cause).toLowerCase()) : "") + (p.upd && p.upd !== "null" ? "<br>updated " + E(ago(Number(p.upd))) : "") + "<br>NIFC WFIGS</div>");
      });
      // Canada is a picture (WMS): ask the server what is under the click
      s.onClick = async (e) => {
        if (!s.ca || map.queryRenderedFeatures(e.point, { layers: [PM + "-fill"] }).length) return;
        const { lng, lat } = e.lngLat; if (lat < 41 || lat > 84 || lng > -50 || lng < -142) return;
        const [x, y] = merc(lng, lat), res = 78271.5 / Math.pow(2, map.getZoom()), h = res * 50;
        const q = new URLSearchParams({ service: "WMS", version: "1.3.0", request: "GetFeatureInfo", layers: "public:m3_polygons_current", query_layers: "public:m3_polygons_current", crs: "EPSG:3857", bbox: [x - h, y - h, x + h, y + h].join(","), width: "101", height: "101", i: "50", j: "50", info_format: "application/json" });
        try {
          const d = await ctx.getJSON(CWFIS + "?" + q), f = d.features && d.features[0]; if (!f) return;
          const p = f.properties;
          ctx.popup(e.lngLat, "<b>Fire polygon</b>satellite hotspots grouped by CWFIS<div class='m'>" + (p.area != null ? num(Math.round(p.area)) + " ha<br>" : "") + (p.hcount ? num(p.hcount) + " hotspots<br>" : "") + (p.firstdate ? "first " + E(when(Date.parse(p.firstdate))) + "<br>" : "") + (p.lastdate ? "last " + E(when(Date.parse(p.lastdate))) + "<br>" : "") + "CWFIS, Natural Resources Canada</div>");
        } catch (err) { /* no answer: no popup */ }
      };
      map.on("click", s.onClick);
    },
    off(ctx) {
      const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.onClick) ctx.map.off("click", s.onClick);
      show(ctx.map, PML.concat(["perim-ca", "perim-eu"]), false);
    },
  });
})();
