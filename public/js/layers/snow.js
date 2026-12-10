/* Snowfall forecast: how much snow falls in the next 24 hours, 3 days and 7 days (NOAA GFS, public domain). Load this file after wind.js: it uses window.EarthdarGfs (frames, painter, units).
   Data: /data/gfs/snowfall/latest.json and three small PNGs, written by pipeline/build-snowfall.mjs every 6 hours. A PNG holds the snow in meters (3 m = 255, squared scale) accumulated
   over the window that the manifest names; the method (6-hour windows, the model's snow share, 10 inches of snow per inch of water) is at the top of pipeline/lib/windows.mjs. */
(function () {
  "use strict";
  const G = window.EarthdarGfs;
  if (!G || !window.Earthdar) return;
  const { getFrame, sample, paintMulti, lutFrom, prefs, loadPrefs, bus } = G;
  const { depth: fmtDepth, sig } = G.fmt, { factor, label: unitLabel } = G.unit;
  const MAXLAT = 85.0511287798, COORDS = [[-180, MAXLAT], [180, MAXLAT], [180, -MAXLAT], [-180, -MAXLAT]];
  const BLANK = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
  const RANGE = 1.02;   // meters at the top of the color scale (40 in); the data file itself is encoded up to 3 m (squared 8-bit), a 3 m snowfall paints in the top color
  const STOPS = [[0, 255, 255, 255, 0], [0.004, 232, 238, 252, 110], [0.02, 190, 205, 250, 165], [0.05, 140, 165, 240, 200], [0.1, 100, 120, 225, 220], [0.25, 95, 80, 205, 236], [0.5, 110, 50, 170, 246], [0.75, 85, 20, 120, 252], [1.02, 50, 8, 70, 255]];
  const SPANS = [["snow1", "24 h", "Next 24 hours"], ["snow3", "3 days", "Next 3 days"], ["snow7", "7 days", "Next 7 days"]];
  const ATTR = 'Model: <a href="https://www.nco.ncep.noaa.gov/pmb/products/gfs/" target="_blank" rel="noopener">NOAA GFS</a>';
  const when = (iso) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

  Earthdar.register({
    id: "snowfall", cat: "weather", label: "Snowfall", title: "Snowfall Forecast", kind: "field", help: "Snow of the next 24 hours, 3 days and 7 days (NOAA GFS forecast)",
    async on(ctx) {
      loadPrefs(ctx.store);
      let man;
      try { const r = await fetch("/data/gfs/snowfall/latest.json", { cache: "no-cache" }); if (!r.ok) throw new Error(r.status); man = await r.json(); } catch (e) { ctx.notice("The snowfall forecast is not available right now"); return; }
      if (!ctx.isOn() || ctx.state.dead) return;
      const map = ctx.map, s = ctx.state, srcId = "gfs-snowfall", attrId = "gfs-attr-snowfall";
      let mi = Math.max(0, SPANS.findIndex((x) => x[0] === ctx.store.get("snow.span", "snow1")));
      const lut = lutFrom(STOPS, 256, 2), cv = document.createElement("canvas"); cv.width = cv.height = G.SZ;
      map.addSource(srcId, { type: "image", url: BLANK, coordinates: COORDS });
      map.addSource(attrId, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: ATTR });
      map.addLayer({ id: attrId, type: "line", source: attrId });
      map.addLayer({ id: srcId, type: "raster", source: srcId, paint: { "raster-opacity": 0.88, "raster-fade-duration": 0, "raster-resampling": "linear" } }, ctx.firstSymbol());
      let lastUrl = null, grid = null;
      const readout = () => { const P = man.products[SPANS[mi][0]]; f.readout("<b>" + ctx.esc(when(P.from)) + "</b>&nbsp;to&nbsp;<b>" + ctx.esc(when(P.to)) + "</b>", "The window of the forecast, in your time zone. Snow at 10 inches per inch of water."); };
      async function show() {
        const P = man.products[SPANS[mi][0]]; if (!P) return;
        grid = await getFrame(man, SPANS[mi][0], 0); if (!ctx.isOn() || s.dead) return;
        paintMulti(cv, grid, () => (v) => { const m = v[0]; return m < 0.002 ? 0 : lut[Math.min(255, Math.round(Math.sqrt(Math.min(1, m / RANGE)) * 255))]; });
        cv.toBlob((blob) => {
          const src = map.getSource(srcId); if (!blob || !src) return;
          const url = URL.createObjectURL(blob), old = lastUrl; lastUrl = url;
          src.updateImage({ url, coordinates: COORDS }); if (old) setTimeout(() => URL.revokeObjectURL(old), 3000);
        });
        readout();
      }
      const f = ctx.filters([{ key: "span", label: "Snowfall window", value: String(mi), options: SPANS.map((x, k) => [String(k), x[1], { title: x[2] }]), onChange: (v) => { mi = Number(v); ctx.store.set("snow.span", SPANS[mi][0]); show(); } }], { readout: true });
      // the legend: the color bar, with its top value and the unit button (cm | in) that the other snow layers share
      const spec = () => ({ lo: "0", hi: sig(RANGE * factor("depth")), unit: unitLabel("depth"), onUnit: () => { prefs.depth = prefs.depth === "cm" ? "in" : "cm"; ctx.store.set("gfs.depth", prefs.depth); bus.forEach((g) => g()); },
        draw: (c) => { const g = c.getContext("2d"), l = lutFrom(STOPS, c.width, 2), b8 = new Uint8Array(l.buffer); g.fillStyle = "#eaf6ff"; g.fillRect(0, 0, c.width, c.height); for (let x = 0; x < c.width; x++) { g.fillStyle = "rgba(" + b8[x * 4] + "," + b8[x * 4 + 1] + "," + b8[x * 4 + 2] + "," + b8[x * 4 + 3] / 255 + ")"; g.fillRect(x, 0, 1, c.height); } } });
      const leg = ctx.legend(spec()), repaint = () => leg.update(spec());
      bus.add(repaint);
      // a click: the snow of all three windows at that point joins the place forecast
      const onClick = async (e) => {
        if (map.queryRenderedFeatures(e.point).some((x) => x.source !== "openmaptiles" && !/^gfs-/.test(x.source))) return;
        try {
          const vals = await Promise.all(SPANS.map(async (x) => sample(await getFrame(man, x[0], 0), e.lngLat.lng, e.lngLat.lat, [0])[0]));
          const row = (k) => SPANS[k][2] + ": " + (vals[k] < 0.005 ? "none" : fmtDepth(vals[k]));
          ctx.popup(e.lngLat, "<b>Snowfall forecast</b><br>" + [0, 1, 2].map(row).join("<br>"));
        } catch (err) { /* no popup */ }
      };
      map.on("click", onClick);
      s.free = () => { map.off("click", onClick); bus.delete(repaint); leg.remove(); f.remove(); if (lastUrl) URL.revokeObjectURL(lastUrl); };
      await show();
    },
    off(ctx) {
      const s = ctx.state, map = ctx.map; s.dead = true;
      if (s.free) s.free();
      for (const id of ["gfs-snowfall", "gfs-attr-snowfall"]) { if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id); }
    },
  });
})();
