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
  const MASK = BASE + "OSM_Land_Mask/default/GoogleMapsCompatible_Level9/{z}/{y}/{x}.png";   // NASA's land mask: dark gray land, sea transparent
  const POLES = [["arctic", "Arctic", [0, 82]], ["antarctic", "Antarctic", [0, -76]]];
  const ago = (n) => { const t = new Date(); t.setUTCHours(0, 0, 0, 0); return new Date(t.getTime() - n * 86400000); };
  function make(def) {
    Earthdar.register({
      id: def.id, cat: "ocean", label: def.label, title: def.title, kind: def.kind, help: def.help,
      on(ctx) {
        const s = ctx.state, sources = def.sources, map = ctx.map, maskId = def.id + "-land";
        s.idx = Math.max(0, Number(ctx.store.get("ocean." + def.id, "0")) || 0); if (s.idx >= sources.length) s.idx = 0;
        s.span = def.composite && ctx.store.get("ocean." + def.id + ".span", "1") === "8" ? 8 : 1;
        s.stack = [];
        if (def.mask) {   // land drawn over the picture: sea ice and the like only mean something on water
          map.addSource(maskId, { type: "raster", tiles: [MASK], tileSize: 256, maxzoom: 9, attribution: ATTR });
          map.addLayer({ id: maskId, type: "raster", source: maskId, paint: { "raster-opacity": 1, "raster-fade-duration": 0 } }, ctx.firstSymbol());
        }
        const clearStack = () => { s.stack.forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id); }); s.stack = []; };
        function build() {
          if (s.tl) { s.tl.destroy(); s.tl = null; }
          clearStack();
          const src = sources[s.idx], t = new Date(Date.now() - (src.lag === 1 ? 12 * 3600000 : 0)); t.setUTCHours(0, 0, 0, 0);   // yesterday's picture is complete about 12 hours into the day
          if (s.span === 8) {
            // 8-day: the newest 8 daily pictures stacked, oldest at the bottom; a day's gaps (cloud, orbit) show the day before
            for (let i = 7; i >= 0; i--) {
              const id = def.id + "-d" + i, d = ago(i + src.lag);
              map.addSource(id, { type: "raster", tiles: [BASE + src.layer + "/default/" + day(d) + "/GoogleMapsCompatible_Level" + src.level + "/{z}/{y}/{x}.png"], tileSize: 256, maxzoom: src.level, attribution: ATTR });
              map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": 1, "raster-fade-duration": 0 } }, def.mask ? maskId : ctx.firstSymbol());
              s.stack.push(id);
            }
          } else {
            const frames = [];
            for (let i = (def.count || 14) - 1; i >= 0; i--) { const d = new Date(t.getTime() - (i + src.lag) * 86400000); frames.push({ time: d.getTime() / 1000, tiles: [BASE + src.layer + "/default/" + day(d) + "/GoogleMapsCompatible_Level" + src.level + "/{z}/{y}/{x}.png"] }); }
            s.tl = ctx.timeline(def.id + s.idx, frames, { tileSize: 256, maxzoom: src.level, opacity: def.opacity, fmt: fmtDay, attribution: ATTR, before: def.mask ? maskId : undefined });
          }
          if (s.leg) { s.leg.remove(); s.leg = null; }
          if (src.cm) s.leg = ctx.legend({ gibs: src.cm });
        }
        const groups = [];
        if (sources.length > 1) {
          groups.push({ key: "src", label: "Source", value: String(s.idx), options: sources.map((x, i) => [String(i), x.name, x.tip ? { title: x.tip } : undefined]),
            onChange: (v) => { s.idx = Number(v); ctx.store.set("ocean." + def.id, v); build(); } });
        }
        if (def.composite) {
          groups.push({ key: "span", label: "Daily picture or the last 8 days combined (fills the gaps between satellite passes)", value: String(s.span), options: [["1", "Daily"], ["8", "8-day", { title: "The last 8 days stacked, newest on top: fills the gaps between satellite passes" }]],
            onChange: (v) => { s.span = Number(v); ctx.store.set("ocean." + def.id + ".span", v); build(); } });
        }
        if (def.poles) {
          groups.push({ key: "go", label: "Go to a pole", value: "", options: POLES.map((p) => [p[0], p[1]]),
            onChange: (v) => { const p = POLES.find((x) => x[0] === v); if (p) map.easeTo({ center: p[2], zoom: 2.2, pitch: 0, bearing: 0 }); s.filters.set("go", ""); } });
        }
        if (groups.length) s.filters = ctx.filters(groups);
        build();
        s.refresh = setInterval(() => Earthdar.reload(def.id), 6 * 3600000);
      },
      off(ctx) {
        const s = ctx.state, map = ctx.map; clearInterval(s.refresh); if (s.leg) s.leg.remove(); if (s.tl) s.tl.destroy(); if (s.filters) s.filters.remove();
        (s.stack || []).forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id); });
        const m = def.id + "-land"; if (map.getLayer(m)) map.removeLayer(m); if (map.getSource(m)) map.removeSource(m);
      },
    });
  }
  make({ id: "seaice", label: "Sea Ice", title: "Sea Ice Concentration and Extent", kind: "overlay", help: "Sea ice around both poles, daily: concentration (GHRSST MUR) and extent (VIIRS, MODIS)", count: 14, opacity: 0.9, mask: true, poles: true,
    sources: [
      { name: "Concentration", tip: "How much of each area is ice, in percent (GHRSST MUR)", layer: "GHRSST_L4_MUR_Sea_Ice_Concentration", cm: "GHRSST_Sea_Ice_Concentration", level: 7, lag: 2 },
      { name: "Extent", tip: "Where there is ice at all (satellite sensor VIIRS)", layer: "VIIRS_NOAA20_Sea_Ice", level: 7, lag: 1 },
      { name: "Satellite photo", tip: "Ice as seen in the satellite photo (MODIS)", layer: "MODIS_Aqua_Sea_Ice", level: 7, lag: 1 },
    ] });
  make({ id: "chlorophyll", label: "Chlorophyll", title: "Ocean Chlorophyll from Satellite", kind: "field", help: "Chlorophyll in the sea surface, daily or combined over 8 days: plankton blooms (VIIRS, PACE, Sentinel-3)", count: 14, opacity: 0.95, composite: true,
    sources: [
      { name: "VIIRS", tip: "Satellite sensor VIIRS (NOAA-20)", layer: "VIIRS_NOAA20_Chlorophyll_a", cm: "VIIRS_Chlorophyll", level: 7, lag: 1 },
      { name: "PACE", tip: "Satellite PACE (NASA)", layer: "OCI_PACE_Chlorophyll_a", cm: "MODIS_Chlorophyll", level: 7, lag: 1 },
      { name: "Sentinel-3", tip: "Satellite Sentinel-3 (ESA)", layer: "S3A_OLCI_Chlorophyll_a", cm: "VIIRS_Chlorophyll", level: 7, lag: 2 },
    ] });
  make({ id: "salinity", label: "Salinity", title: "Sea Surface Salinity from Satellite", kind: "field", help: "Salt in the sea surface, 8-day running mean (NASA SMAP). PSU: practical salinity units, about grams of salt per kilogram of water; the open ocean is 32 to 37", count: 14, opacity: 0.9,
    sources: [{ name: "SMAP", layer: "SMAP_L3_Sea_Surface_Salinity_CAP_8Day_RunningMean", cm: "SMAP_Sea_Surface_Salinity", level: 6, lag: 5 }] });
})();
