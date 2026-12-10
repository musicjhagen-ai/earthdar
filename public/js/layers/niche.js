/* Niche raster layers (keyless, CORS open, EPSG:3857 tiles; every URL curl-tested 2026-12-05):
   Coral Heat Stress and Marine Heatwaves (NOAA Coral Reef Watch, PacIOOS THREDDS WMS, daily at 12:00 UTC), Seafloor Depth (GEBCO WMS), Glaciers (GLIMS RGI 7 WMS),
   Aquifers (IGRAC WMS), US Faults (USGS Qfaults export), Seafloor Surveys (NOAA NCEI multibeam coverage export), Landslide Risk (NASA SEDAC through GIBS).
   One make() per layer; a source with `days` is a daily timeline (lag = days behind today), a source without is one still picture. More than one source = tabs.
   Legends are drawn here (`legend`: lo, hi, grad) unless the source has a GIBS colormap name in `cm`. */
(function () {
  "use strict";
  if (!window.Earthdar) return;
  const GIBS = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/";
  const PAC = "https://pae-paha.pacioos.hawaii.edu/thredds/wms/";
  const pad = (n) => String(n).padStart(2, "0");
  const day = (d) => d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  const fmtDay = (t) => new Date(t * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const link = (href, text) => '<a href="' + href + '" target="_blank" rel="noopener">' + text + "</a>";
  // hard-edged color bands for a category scale: stops = ["#hex", ...] -> a CSS gradient with equal steps
  const steps = (cols) => "linear-gradient(90deg," + cols.map((c, i) => c + " " + (i * 100 / cols.length) + "% " + ((i + 1) * 100 / cols.length) + "%").join(",") + ")";
  const YLORRD = ["#ffffcc", "#fed976", "#fd8c3c", "#e2191c", "#800026"];   // the 5 bands the THREDDS ylorrd style draws with numcolorbands=5
  // Coral Reef Watch / THREDDS (ncWMS): style and scale chosen here; belowmincolor=transparent so "no stress" shows the map underneath
  const crw = (dataset, layer, range, bands) => (d) => PAC + dataset + "?service=WMS&version=1.3.0&request=GetMap&layers=" + layer + "&styles=boxfill/ylorrd&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&format=image/png&transparent=true&colorscalerange=" + range + (bands ? "&numcolorbands=" + bands : "") + "&belowmincolor=transparent&abovemaxcolor=extend&time=" + day(d) + "T12:00:00.000Z";
  const CRW = link("https://coralreefwatch.noaa.gov", "NOAA Coral Reef Watch") + " via " + link("https://www.pacioos.hawaii.edu", "PacIOOS");

  function make(def) {
    Earthdar.register({
      id: def.id, cat: def.cat, label: def.label, title: def.title, kind: def.kind, help: def.help,
      on(ctx) {
        const s = ctx.state, map = ctx.map, sources = def.sources;
        s.idx = Math.max(0, Number(ctx.store.get("niche." + def.id, "0")) || 0); if (s.idx >= sources.length) s.idx = 0;
        const sid = () => def.id + "-still", maskId = def.id + "-land";
        if (def.mask) {   // NASA's land mask over the picture: an ocean field has no business on land
          map.addSource(maskId, { type: "raster", tiles: [GIBS + "OSM_Land_Mask/default/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png"], tileSize: 256, maxzoom: 9, attribution: link("https://earthdata.nasa.gov/gibs", "NASA GIBS") });
          map.addLayer({ id: maskId, type: "raster", source: maskId, paint: { "raster-opacity": 1, "raster-fade-duration": 0 } }, ctx.firstSymbol());
        }
        function clear() {
          if (s.tl) { s.tl.destroy(); s.tl = null; }
          if (map.getLayer(sid())) map.removeLayer(sid());
          if (map.getSource(sid())) map.removeSource(sid());
          if (s.leg) { s.leg.remove(); s.leg = null; }
        }
        function build() {
          clear();
          const src = sources[s.idx], opacity = src.opacity || def.opacity || 0.85;
          if (src.days) {
            const t = new Date(); t.setUTCHours(0, 0, 0, 0);
            const frames = [];
            for (let i = src.days.count - 1; i >= 0; i--) { const d = new Date(t.getTime() - (i + src.days.lag) * 86400000); frames.push({ time: d.getTime() / 1000, tiles: [src.url(d)] }); }
            s.tl = ctx.timeline(def.id + s.idx, frames, { tileSize: 256, maxzoom: src.maxzoom, opacity, fmt: fmtDay, attribution: src.attr, before: def.mask ? maskId : undefined });
          } else {
            map.addSource(sid(), { type: "raster", tiles: [src.url], tileSize: 256, maxzoom: src.maxzoom, attribution: src.attr });
            map.addLayer({ id: sid(), type: "raster", source: sid(), paint: { "raster-opacity": opacity, "raster-fade-duration": 0, "raster-resampling": "linear" } }, def.mask ? maskId : ctx.firstSymbol());
          }
          if (src.cm) s.leg = ctx.legend({ gibs: src.cm });
          else if (src.legend) s.leg = ctx.legend({ key: def.id + s.idx, lo: src.legend.lo, hi: src.legend.hi, grad: src.legend.grad });
        }
        if (sources.length > 1) {
          s.filters = ctx.filters([{ key: "src", label: "View", value: String(s.idx), options: sources.map((x, i) => [String(i), x.name]),
            onChange: (v) => { s.idx = Number(v); ctx.store.set("niche." + def.id, v); build(); } }]);
        }
        build();
        if (sources.some((x) => x.days)) s.refresh = setInterval(() => Earthdar.reload(def.id), 6 * 3600000);
      },
      off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.leg) ctx.state.leg.remove(); if (ctx.state.tl) ctx.state.tl.destroy(); if (ctx.state.filters) ctx.state.filters.remove(); const m = ctx.map, id = def.id + "-still"; if (m.getLayer(id)) m.removeLayer(id); if (m.getSource(id)) m.removeSource(id); const lm = def.id + "-land"; if (m.getLayer(lm)) m.removeLayer(lm); if (m.getSource(lm)) m.removeSource(lm); },
    });
  }

  make({ id: "coralheat", cat: "ocean", label: "Coral Heat Stress", title: "Coral Reef Heat Stress and Bleaching Alerts", kind: "overlay", help: "Heat stress on coral reefs, daily. Degree heating weeks (°C-weeks) add up how far and how long the water has been above the usual summer maximum: 4 means bleaching is likely, 8 means widespread bleaching and some coral death. Alert levels: Watch, Warning, Alert 1, 2 and 3 (NOAA Coral Reef Watch)", opacity: 0.85,
    sources: [
      { name: "Heat stress (°C-weeks)", url: crw("dhw_5km", "CRW_DHW", "0.5,20"), days: { lag: 3, count: 14 }, maxzoom: 7, attr: "Coral heat stress: " + CRW, legend: { lo: "0.5 °C-weeks", hi: "20 °C-weeks", grad: "linear-gradient(90deg,#ffffcc,#fed976,#fd8c3c,#e2191c,#800026)" } },
      { name: "Alert level", url: crw("dhw_5km", "CRW_BAA", "0.5,5.5", 5), days: { lag: 3, count: 14 }, maxzoom: 7, attr: "Coral bleaching alerts: " + CRW, legend: { lo: "Watch", hi: "Alert level 3", grad: steps(YLORRD) } },
    ] });
  make({ id: "mheatwave", cat: "ocean", label: "Marine Heatwaves", title: "Marine Heatwave Category Map", kind: "overlay", help: "Ocean heatwaves by category, daily: Moderate, Strong, Severe, Extreme and beyond (NOAA Coral Reef Watch)", opacity: 0.85, mask: true,
    sources: [{ name: "Category", url: crw("mhw_5km", "heatwave_category", "0.5,5.5", 5), days: { lag: 3, count: 14 }, maxzoom: 7, attr: "Marine heatwaves: " + CRW, legend: { lo: "Moderate", hi: "Extreme+", grad: steps(YLORRD) } }] });
  make({ id: "seafloor", cat: "ocean", label: "Seafloor Depth", title: "Seafloor Depth Map (GEBCO Bathymetry)", kind: "field", help: "Depth of the seafloor and height of the land, 15 arc-second grid (GEBCO)", opacity: 1,
    sources: [{ name: "GEBCO", url: "https://wms.gebco.net/mapserv?SERVICE=WMS&VERSION=1.3.0&REQUEST=GetMap&LAYERS=GEBCO_LATEST_2&STYLES=&CRS=EPSG:3857&BBOX={bbox-epsg-3857}&WIDTH=256&HEIGHT=256&FORMAT=image/png", maxzoom: 10,
      attr: "Imagery reproduced from the " + link("https://www.gebco.net", "GEBCO") + " 2026 Grid, GEBCO Compilation Group (2026). Not for navigation", legend: { lo: "0 m", hi: "-10,000 m", grad: "linear-gradient(90deg,#a3f5ec,#3fb1e6,#0c63b4,#0a2f78)" } }] });
  make({ id: "glaciers", cat: "earth", label: "Glaciers", title: "Glacier Outlines of the World (RGI 7)", kind: "overlay", help: "Outlines of the world's glaciers (GLIMS and the Randolph Glacier Inventory 7)", opacity: 0.9,
    sources: [{ name: "RGI 7", url: "https://www.glims.org/geoserver/GLIMS/wms?service=WMS&version=1.1.1&request=GetMap&layers=RGI70&styles=&srs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&format=image/png&transparent=true", maxzoom: 12,
      attr: "Glaciers: " + link("https://www.glims.org", "GLIMS") + " and the Randolph Glacier Inventory 7 (RGI Consortium)" }] });
  make({ id: "aquifers", cat: "earth", label: "Aquifers", title: "Transboundary Aquifers of the World", kind: "overlay", help: "Groundwater aquifers that cross borders (IGRAC)", opacity: 0.8,
    sources: [{ name: "IGRAC", url: "https://ggis.un-igrac.org/geoserver/wms?service=WMS&version=1.3.0&request=GetMap&layers=geonode:tba_map_2025&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&format=image/png&transparent=true", maxzoom: 10,
      attr: "Aquifers: " + link("https://www.un-igrac.org", "IGRAC") + ", Transboundary Aquifers of the World 2025" }] });
  make({ id: "faults-us", cat: "hazards", label: "US Faults", title: "US Quaternary Faults (USGS)", kind: "overlay", help: "Faults and folds active in the last 1.6 million years in the United States (USGS Qfaults)", opacity: 0.95,
    sources: [{ name: "USGS", url: "https://earthquake.usgs.gov/arcgis/rest/services/haz/Qfaults/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&f=image", maxzoom: 12,
      attr: "Faults: " + link("https://www.usgs.gov/programs/earthquake-hazards/faults", "USGS Quaternary Fault and Fold Database") }] });
  make({ id: "seasurvey", cat: "ocean", label: "Seafloor Surveys", title: "Seafloor Mapping Coverage (Multibeam Surveys)", kind: "overlay", help: "Where ships have mapped the seafloor with multibeam sonar (NOAA NCEI)", opacity: 0.85,
    sources: [{ name: "Multibeam", url: "https://gis.ngdc.noaa.gov/arcgis/rest/services/web_mercator/multibeam_dynamic/MapServer/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=256,256&format=png32&transparent=true&f=image", maxzoom: 12,
      attr: "Surveys: " + link("https://www.ncei.noaa.gov/products/multibeam-bathymetry", "NOAA NCEI multibeam bathymetry"), legend: { lo: "", hi: "Mapped by multibeam sonar", grad: "linear-gradient(90deg,#2fb457,#2fb457)" } }] });
  make({ id: "landslide-risk", cat: "hazards", label: "Landslide Risk", title: "Global Landslide Hazard Map", kind: "overlay", help: "Where landslides are most likely, ranked in 10 classes (NASA SEDAC)", opacity: 0.8,
    sources: [{ name: "SEDAC", url: GIBS + "NDH_Landslide_Hazard_Distribution_2000/default/default/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png", maxzoom: 7, cm: "NDH_Landslide_Hazard_Distribution_2000",
      attr: "Landslide hazard: " + link("https://sedac.ciesin.columbia.edu", "NASA SEDAC") + " through " + link("https://earthdata.nasa.gov/gibs", "NASA GIBS") }] });
})();
