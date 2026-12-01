/* Africa, South Asia and the Caribbean/Pacific (countries with no open national feed that browsers can reach).
   glofas      River flood alerts worldwide from GloFAS (Copernicus Emergency Management Service, WMS): Nigeria, Kenya, Ghana, Uganda, Tanzania,
               Zambia, Zimbabwe, Botswana, Namibia, South Africa, India, Pakistan, Bangladesh, Sri Lanka, Nepal, Jamaica, PNG and more
   af-fires    NASA FIRMS VIIRS hotspots, last 24 h, for one region at a time (Worker: /api/region/af-fires?region=...)
   af-alerts   WMO Alert Hub: current official CAP alerts of English-speaking African, South Asian and Pacific agencies that include an area
               (Worker: /api/region/alerthub). Often empty: agencies only push alerts when they issue them.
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
      ctx.dock("legend").innerHTML = '<div class="readout">Triangles: yellow = medium, orange = high, red = severe flood alert · grey = river gauge points</div>';
    },
    off(ctx) { R.show(ctx.map, ["glofas"], false); },
  });

  /* ---------- NASA FIRMS hotspots by region ---------- */
  const REG = { africa: [20, 5, 3.4], southasia: [80, 22, 3.6], oceania: [145, -27, 2.8], seasia: [112, 8, 3.4], caribbean: [-75, 18, 4.4] };
  Earthdar.register({
    id: "af-fires", cat: "hazards", label: "Fires 24 h", title: "Fire Hotspots, Last 24 Hours (NASA FIRMS)", kind: "points", help: "Satellite fire hotspots of the last 24 hours for Africa, South Asia, Oceania, South-East Asia or the Caribbean (NASA FIRMS)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.region = ctx.store.get("af.region", "africa");
      R.ensure(map, "af-fires", [{ id: "af-fires", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 1.6, 6, 3.5, 10, 8],
        "circle-color": ["interpolate", ["linear"], ["get", "frp"], 0, "#ffd000", 20, "#ff7a00", 80, "#d1001f", 300, "#6a0013"],
        "circle-opacity": 0.8, "circle-stroke-color": "#000", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 2, 0, 7, 0.8] } }]);
      R.show(map, ["af-fires"], true);
      const root = ctx.dock("region");
      root.innerHTML = '<div class="tabs"><button data-v="africa">Africa</button><button data-v="southasia">S Asia</button><button data-v="oceania">Oceania</button><button data-v="seasia">SE Asia</button><button data-v="caribbean">Caribbean</button></div><div class="readout">--</div>';
      const out = root.querySelector(".readout");
      const marks = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === s.region)));
      async function load() {
        try {
          out.innerHTML = "loading…";
          const reg = s.region, d = await R.json(R.api("af-fires", "?region=" + reg));
          if (!ctx.isOn() || reg !== s.region) return;
          R.set(map, "af-fires", d.fires.map((f) => ({ type: "Feature", geometry: { type: "Point", coordinates: [f[1], f[0]] }, properties: { frp: f[2], hours: f[3] } })));
          out.innerHTML = "<b>" + d.fires.length.toLocaleString() + "</b>&nbsp;hotspots, 24 h"; ctx.notice("");
        } catch (e) { out.innerHTML = "--"; ctx.notice("Fire hotspots unavailable"); }
      }
      function fly() { const r = REG[s.region]; if (r) map.easeTo({ center: [r[0], r[1]], zoom: r[2], duration: 800 }); }
      root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s.region = v; ctx.store.set("af.region", v); marks(); fly(); load(); });
      marks(); load(); s.refresh = setInterval(load, 1800000);
      s.un = ctx.pointer("af-fires", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.features[0].geometry.coordinates, "<b>Fire hotspot</b>power " + Math.round(p.frp) + " MW<div class='m'>seen " + (p.hours < 1 ? "less than an hour" : Math.round(p.hours) + " h") + " ago<br>NASA FIRMS, VIIRS satellite</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["af-fires"], false); },
  });

  /* ---------- WMO Alert Hub: official CAP alerts with an area ---------- */
  const SEV = { Extreme: "#e03131", Severe: "#f76707", Moderate: "#f59f00", Minor: "#4dabf7", Unknown: "#4dabf7" };
  Earthdar.register({
    id: "af-alerts", cat: "hazards", label: "Official Alerts", title: "Official Weather Alerts for Africa, South Asia and the Pacific", kind: "overlay", help: "Africa, South Asia and the Pacific: current alerts from national agencies, where one has published (WMO Alert Hub)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      R.ensure(map, "af-alerts", [
        { id: "af-alerts-fill", type: "fill", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.4 } },
        { id: "af-alerts-line", type: "line", paint: { "line-color": "#000", "line-width": 1 } },
      ]);
      R.show(map, ["af-alerts-fill", "af-alerts-line"], true);
      const root = ctx.dock("n"); root.innerHTML = '<div class="readout"><b>--</b></div>';
      async function load() {
        try {
          const d = await R.json(R.api("alerthub"));
          if (!ctx.isOn()) return;
          d.features.forEach((f) => { f.properties.color = SEV[f.properties.severity] || "#f59f00"; });
          R.set(map, "af-alerts", d.features);
          root.innerHTML = '<div class="readout"><b>' + d.features.length + "</b>&nbsp;active " + (d.features.length === 1 ? "alert" : "alerts") + " from " + d.checked + " agencies</div>"; ctx.notice("");
        } catch (e) { ctx.notice("WMO Alert Hub unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("af-alerts-fill", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.lngLat, "<b>" + E(p.event) + " · " + E(p.severity) + "</b>" + E(p.headline) + "<div class='m'>" + E(p.description) + "<br>" + E(p.area) + "<br>until " + E(R.when(p.expires)) + "<br>Issued by " + E(p.sender || p.source) + " via WMO Alert Hub</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["af-alerts-fill", "af-alerts-line"], false); },
  });
})();
