/* HD radar: national 1 km radar composites laid over the global radar, each only where it has coverage.
   USA: NOAA/NWS MRMS (public domain) · Canada: Environment and Climate Change Canada · Germany: DWD · Japan: JMA nowcast.
   All keyless and open to browsers. Latest frame only. */
// DWD's radar picture carries its coverage area (a see-through gray) and the radars' range outline (bright magenta) drawn into it; neither is rain,
// and on the map they read as data. dwdclean:// fetches the tile and clears those pixels. DWD's rain colors never use either color.
if (window.maplibregl && !window.__dwdClean) {
  window.__dwdClean = 1;
  maplibregl.addProtocol("dwdclean", async (params) => {
    const u = "https://" + params.url.slice("dwdclean://".length);
    if (!u.startsWith("https://maps.dwd.de/")) throw new Error("DWD tiles only");
    const r = await fetch(u);
    if (!r.ok) throw new Error(String(r.status));
    const bmp = await createImageBitmap(await r.blob());
    const cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext("2d", { willReadFrequently: true });
    g.drawImage(bmp, 0, 0);
    const im = g.getImageData(0, 0, bmp.width, bmp.height), d = im.data;
    for (let i = 0; i < d.length; i += 4) {
      const R = d[i], G = d[i + 1], B = d[i + 2], A = d[i + 3];
      if (!A) continue;
      const gray = Math.abs(R - G) < 6 && Math.abs(G - B) < 6 && A < 200;          // the coverage shade
      const ring = Math.abs(R - B) < 16 && R > 120 && G < R - 40;                   // the range outline and its soft edge
      if (gray || ring) d[i + 3] = 0;
    }
    g.putImageData(im, 0, 0);
    return { data: await (await cv.convertToBlob({ type: "image/png" })).arrayBuffer() };
  });
}
Earthdar.register({
  id: "hdradar", cat: "weather", label: "HD Radar", title: "High-Resolution Weather Radar", kind: "overlay", help: "Sharp 1 km national radar for the USA, Canada, Germany and Japan",
  async on(ctx) {
    const map = ctx.map, ids = [];
    ctx.state.ids = ids;
    const before = ctx.firstSymbol();
    function add(id, spec, bounds) {
      map.addSource(id, Object.assign({ type: "raster", tileSize: 512, bounds, attribution: spec.attribution }, spec.src));
      map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": 0.9, "raster-fade-duration": 0, "raster-resampling": "linear" } }, before);
      ids.push(id);
    }
    const wms = (url, layer, extra) => ({ tiles: [url + "?service=WMS&version=1.3.0&request=GetMap&layers=" + layer + "&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true" + (extra || "")], maxzoom: 12 });
    add("hd-us", { src: wms("https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows", "conus_bref_qcd"), attribution: "Radar: NOAA / NWS" }, [-125, 24, -66, 50]);
    add("hd-ca", { src: wms("https://geo.weather.gc.ca/geomet", "RADAR_1KM_RRAI"), attribution: "Radar: Environment and Climate Change Canada" }, [-141, 41, -52, 70]);
    add("hd-de", { src: wms("dwdclean://maps.dwd.de/geoserver/dwd/wms", "dwd:Niederschlagsradar"), attribution: "Radar: Deutscher Wetterdienst" }, [5.5, 47, 15.5, 55.5]);
    try {
      const t = await ctx.getJSON("https://www.jma.go.jp/bosai/jmatile/data/nowc/targetTimes_N1.json");
      if (!ctx.isOn()) return;
      const f = t[0];  // newest first
      add("hd-jp", { src: { tiles: ["https://www.jma.go.jp/bosai/jmatile/data/nowc/" + f.basetime + "/none/" + f.validtime + "/surf/hrpns/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 10 }, attribution: "Radar: Japan Meteorological Agency" }, [122, 20, 150, 47]);
    } catch (e) { /* Japan unavailable: the other regions still work */ }
    ctx.state.legend = ctx.legend({ key: "rain", lo: "Light", hi: "Heavy", grad: "linear-gradient(90deg,#8fd97a,#4cbb3f 10%,#127a22 26%,#f5e23a 36%,#ff8c00 50%,#e01b12 64%,#a8070b 74%,#f23cc4 86%,#6e0080)" });
  },
  off(ctx) {
    if (ctx.state.legend) ctx.state.legend.remove();
    (ctx.state.ids || []).forEach((id) => { if (ctx.map.getLayer(id)) ctx.map.removeLayer(id); if (ctx.map.getSource(id)) ctx.map.removeSource(id); });
  },
});
