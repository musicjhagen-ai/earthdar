/* NASA GIBS ocean layers (open data, keyless): Sea Ice (GHRSST MUR concentration, VIIRS and MODIS extent) and Chlorophyll (VIIRS, PACE, Sentinel-3 OLCI), one picture per day.
   Same tile service as gibs.js: https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/{layer}/default/{day}/GoogleMapsCompatible_Level{n}/{z}/{y}/{x}.png
   Layer ids checked against the GIBS capabilities on 2026-12-01 (tile requests for the newest days returned 200). Each source has its own lag in days (the newest day it is certain to have). */
(function () {
  "use strict";
  if (!window.Earthdar) return;
  const BASE = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/";
  const ATTR = 'Imagery: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a>';
  const pad = (n) => String(n).padStart(2, "0");
  const day = (d) => d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());
  const fmtDay = (t) => new Date(t * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  function make(def) {
    Earthdar.register({
      id: def.id, cat: "ocean", label: def.label, title: def.title, kind: def.kind, help: def.help,
      on(ctx) {
        const s = ctx.state, sources = def.sources;
        s.idx = Math.max(0, Number(ctx.store.get("ocean." + def.id, "0")) || 0); if (s.idx >= sources.length) s.idx = 0;
        function build() {
          if (s.tl) s.tl.destroy();
          const src = sources[s.idx], t = new Date(); t.setUTCHours(0, 0, 0, 0);
          const frames = [];
          for (let i = (def.count || 14) - 1; i >= 0; i--) { const d = new Date(t.getTime() - (i + src.lag) * 86400000); frames.push({ time: d.getTime() / 1000, tiles: [BASE + src.layer + "/default/" + day(d) + "/GoogleMapsCompatible_Level" + src.level + "/{z}/{y}/{x}.png"] }); }
          s.tl = ctx.timeline(def.id + s.idx, frames, { tileSize: 256, maxzoom: src.level, opacity: def.opacity, fmt: fmtDay, attribution: ATTR });
          if (s.leg) { s.leg.remove(); s.leg = null; }
          if (src.cm) s.leg = ctx.legend({ gibs: src.cm });
        }
        if (sources.length > 1) {
          s.filters = ctx.filters([{ key: "src", label: "Source", value: String(s.idx), options: sources.map((x, i) => [String(i), x.name]),
            onChange: (v) => { s.idx = Number(v); ctx.store.set("ocean." + def.id, v); build(); } }]);
        }
        build();
        s.refresh = setInterval(() => Earthdar.reload(def.id), 6 * 3600000);
      },
      off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.leg) ctx.state.leg.remove(); if (ctx.state.tl) ctx.state.tl.destroy(); if (ctx.state.filters) ctx.state.filters.remove(); },
    });
  }
  make({ id: "seaice", label: "Sea Ice", title: "Sea Ice Concentration and Extent", kind: "overlay", help: "Sea ice around both poles, daily: concentration (GHRSST MUR) and extent (VIIRS, MODIS)", count: 14, opacity: 0.9,
    sources: [
      { name: "Concentration", layer: "GHRSST_L4_MUR_Sea_Ice_Concentration", cm: "GHRSST_Sea_Ice_Concentration", level: 7, lag: 2 },
      { name: "Extent", layer: "VIIRS_NOAA20_Sea_Ice", level: 7, lag: 1 },
      { name: "MODIS", layer: "MODIS_Aqua_Sea_Ice", level: 7, lag: 1 },
    ] });
  make({ id: "chlorophyll", label: "Chlorophyll", title: "Ocean Chlorophyll from Satellite", kind: "field", help: "Chlorophyll in the sea surface, daily: plankton blooms (VIIRS, PACE, Sentinel-3)", count: 14, opacity: 0.95,
    sources: [
      { name: "VIIRS", layer: "VIIRS_NOAA20_Chlorophyll_a", cm: "VIIRS_Chlorophyll", level: 7, lag: 1 },
      { name: "PACE", layer: "OCI_PACE_Chlorophyll_a", cm: "MODIS_Chlorophyll", level: 7, lag: 1 },
      { name: "Sentinel-3", layer: "S3A_OLCI_Chlorophyll_a", cm: "VIIRS_Chlorophyll", level: 7, lag: 2 },
    ] });
  make({ id: "salinity", label: "Salinity", title: "Sea Surface Salinity from Satellite", kind: "field", help: "Salt in the sea surface, 8-day running mean (NASA SMAP)", count: 14, opacity: 0.9,
    sources: [{ name: "SMAP", layer: "SMAP_L3_Sea_Surface_Salinity_CAP_8Day_RunningMean", cm: "SMAP_Sea_Surface_Salinity", level: 6, lag: 5 }] });
})();
