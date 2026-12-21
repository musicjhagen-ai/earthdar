/* Africa, South Asia and the Caribbean/Pacific (countries with no open national feed that browsers can reach).
   glofas      River flood alerts worldwide from GloFAS (Copernicus Emergency Management Service, WMS): Nigeria, Kenya, Ghana, Uganda, Tanzania,
               Zambia, Zimbabwe, Botswana, Namibia, South Africa, India, Pakistan, Bangladesh, Sri Lanka, Nepal, Jamaica, PNG and more
   af-fires    NASA FIRMS VIIRS hotspots, last 24 h, for one region at a time (Worker: /api/region/af-fires?region=...)
   af-alerts   WMO Alert Hub: current official CAP alerts of English-speaking African, South Asian and Pacific agencies that include an area
               (Worker: /api/region/alerthub). Often empty: agencies only push alerts when they issue them.
   Fires: the region tabs and a readout in the bar, a click = the detail in the panel. Alerts: items in the panel list. River floods: the legend.
   Needs regions.js loaded first. */
(function () {
  "use strict";
  const R = window.EarthdarRegions;

  /* ---------- GloFAS river flood alerts (raster WMS) ---------- */
  Earthdar.register({
    id: "glofas", cat: "hazards", label: "River Floods", title: "River Flood Alerts (GloFAS)", kind: "overlay", help: "River flood alerts worldwide (GloFAS); useful for Africa, India, Pakistan, Bangladesh, Sri Lanka, Nepal, the Caribbean and the Pacific",
    on(ctx) {
      const map = ctx.map;
      // the WMS needs a forecast date; the run of the day before is always published
      const day = new Date(Date.now() - 864e5).toISOString().slice(0, 10);
      const src = { type: "raster", tileSize: 512, maxzoom: 9, attribution: "Flood alerts: GloFAS, Copernicus Emergency Management Service",
        tiles: ["https://ows.globalfloods.eu/glofas-ows/ows.py?service=WMS&version=1.3.0&request=GetMap&layers=reportingPoints&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true&time=" + day] };
      if (!map.getSource("glofas")) map.addSource("glofas", src);
      if (!map.getLayer("glofas")) map.addLayer({ id: "glofas", type: "raster", source: "glofas", paint: { "raster-opacity": 0.95, "raster-fade-duration": 0, "raster-resampling": "nearest" } }, ctx.firstSymbol());
      R.show(map, ["glofas"], true);
      ctx.state.legend = ctx.legend({ key: "glofas-level", lo: "2-year", hi: "20-year", grad: "linear-gradient(90deg,#ffff66 0 33.4%,#ff0000 33.4% 66.7%,#cc08ff 66.7%)" });   // the colors the GloFAS reporting points really use: yellow 2-year, red 5-year, purple 20-year flood level (ECMWF documentation, WMS tiles)
    },
    off(ctx) { if (ctx.state.legend) ctx.state.legend.remove(); R.show(ctx.map, ["glofas"], false); },
  });

  /* ---------- NASA FIRMS hotspots by region ---------- */
  const REG = { africa: [20, 5, 3.4], southasia: [80, 22, 3.6], oceania: [145, -27, 2.8], seasia: [112, 8, 3.4], caribbean: [-75, 18, 4.4] };
  const FIRMS = "NASA FIRMS, VIIRS satellite";
  Earthdar.register({
    id: "af-fires", cat: "hazards", label: "Fires 24 h", title: "Fire Hotspots, Last 24 Hours (NASA FIRMS)", kind: "points", help: "Satellite fire hotspots of the last 24 hours for Africa, South Asia, Oceania, South-East Asia or the Caribbean (NASA FIRMS)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.region = ctx.store.get("af.region", "africa");
      R.ensure(map, "af-fires", [{ id: "af-fires", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 1.6, 6, 3.5, 10, 8],
        "circle-color": ["interpolate", ["linear"], ["get", "frp"], 0, "#ffd000", 20, "#ff7a00", 80, "#d1001f", 300, "#6a0013"],
        "circle-opacity": 0.8, "circle-stroke-color": "#000", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 2, 0, 7, 0.8] } }], null, "NASA FIRMS");
      R.show(map, ["af-fires"], true);
      s.legend = ctx.legend({ key: "af-fires", lo: "0 MW", hi: "300 MW", grad: "linear-gradient(90deg,#ffd000,#ff7a00 7%,#d1001f 27%,#6a0013)" });
      s.bar = ctx.filters([{ key: "region", label: "Region", value: s.region, options: [["africa", "Africa"], ["southasia", "South Asia"], ["oceania", "Oceania"], ["seasia", "Southeast Asia"], ["caribbean", "Caribbean"]],
        onChange: (v) => { s.region = v; ctx.store.set("af.region", v); fly(); load(); } }], { readout: true });
      s.bar.readout("--");
      async function load() {
        try {
          s.bar.readout("Loading");
          const reg = s.region, d = await R.json(R.api("af-fires", "?region=" + reg));
          if (!ctx.isOn() || reg !== s.region) return;
          R.set(map, "af-fires", d.fires.map((f) => ({ type: "Feature", geometry: { type: "Point", coordinates: [f[1], f[0]] }, properties: { frp: f[2], hours: f[3] } })));
          s.bar.readout(d.fires.length ? "<b>" + d.fires.length.toLocaleString() + "</b>&nbsp;hotspots, 24 h" : "No hotspots in 24 h"); ctx.notice("");
        } catch (e) { s.bar.readout("--"); ctx.notice("Fire hotspots unavailable"); }
      }
      function fly() { const r = REG[s.region]; if (r) map.easeTo({ center: [r[0], r[1]], zoom: r[2], duration: 800 }); }
      load(); s.refresh = setInterval(load, 1800000);
      s.un = ctx.pointer("af-fires", (e) => {
        const p = e.features[0].properties;
        ctx.detail({ lngLat: e.features[0].geometry.coordinates, title: "Fire Hotspot", sub: "Last 24 hours",
          rows: R.rows([["Power", Math.round(p.frp) + " MW"], ["Seen", (p.hours < 1 ? "less than an hour" : Math.round(p.hours) + " h") + " ago"], ["Source", FIRMS]]), link: R.link("https://firms.modaps.eosdis.nasa.gov/map/", "NASA FIRMS") });
      });
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["af-fires"], false); },
  });

  /* ---------- WMO Alert Hub: official CAP alerts with an area ---------- */
  const SEV = { Extreme: "#e03131", Severe: "#f76707", Moderate: "#f59f00", Minor: "#4dabf7", Unknown: "#4dabf7" };
  Earthdar.register({
    id: "af-alerts", cat: "hazards", label: "Official Alerts", title: "Official Weather Alerts for Africa, South Asia and the Pacific", kind: "overlay", help: "Africa, South Asia and the Pacific: current alerts from national agencies, where one has published (WMO Alert Hub)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.byId = {};
      R.ensure(map, "af-alerts", [
        { id: "af-alerts-fill", type: "fill", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.55 } },
        { id: "af-alerts-line", type: "line", paint: { "line-color": "#000", "line-width": 1 } },
      ], null, "WMO Alert Hub, issuing national agency named on each alert");
      R.show(map, ["af-alerts-fill", "af-alerts-line"], true);
      s.legend = ctx.legend(R.alertLegend());
      async function load() {
        try {
          const d = await R.json(R.api("alerthub"));
          if (!ctx.isOn()) return;
          const list = []; s.byId = {};
          d.features.forEach((f, k) => {
            const p = f.properties, c = R.center(f.geometry); if (!c) return;
            const color = SEV[p.severity] || SEV.Unknown, by = p.sender || p.source || "the national agency";
            const it = R.item("af-alerts", { id: p.id || k, lngLat: c, time: Date.parse(p.sent || p.onset), rank: { Extreme: 3, Severe: 2, Moderate: 1 }[p.severity] || 0, color, title: p.event || p.headline, sub: [p.severity, p.area].filter(Boolean).join(" · "),
              dTitle: p.event || "Alert", dSub: [p.severity, by].filter(Boolean).join(" · "),
              rows: [["Headline", p.headline], ["Area", p.area], ["Severity", p.severity], ["From", R.when(p.onset)], ["Until", R.when(p.expires)], ["Details", p.description], ["Action", p.instruction], ["Source", by + " via WMO Alert Hub"]],
              link: R.link("https://alert-hub.s3.amazonaws.com/", "WMO Alert Hub") });
            s.byId[it.id] = it; list.push(it);
            f.properties = { iid: it.id, color };
          });
          R.set(map, "af-alerts", d.features.filter((f) => f.properties.iid));
          R.list(ctx, list, { noun: "alerts", empty: "No active alerts" + (d.checked ? " from the " + d.checked + " agencies checked" : "") }); ctx.notice("");
        } catch (e) { ctx.notice("WMO Alert Hub unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("af-alerts-fill", (e) => R.open(ctx, s.byId[e.features[0].properties.iid], e.lngLat));
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["af-alerts-fill", "af-alerts-line"], false); R.unlist(ctx); },
  });
})();
