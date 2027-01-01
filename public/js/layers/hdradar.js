/* HD radar: the newest national 1 km radar picture of each country, drawn only where it has coverage.
   USA: NOAA/NWS MRMS (public domain) · Canada: Environment and Climate Change Canada · Germany: DWD · Japan: JMA nowcast.
   All keyless and open to browsers. Latest frame only.

   ONE COLOR SCHEME (2026-12-07). Every service paints its picture in its own colors: NOAA draws light rain blue, Canada light blue then bright green,
   Germany cyan, Japan white and blue. On the map those read as four different things, and blue is snow in the Earthdar legend. So no national picture is
   shown as it comes: natradar:// fetches the tile, reads the rain strength back out of each pixel's color (the palettes below, checked against each
   service's own legend) and paints it again with the ramp of the world radar (js/radar-smooth-worker.js: RAIN_SHOW). Green is light rain and red is heavy
   rain on every radar of this site. A pixel whose color is in no palette (a coverage shade, a range ring, a border) is cleared. */
(function () {
  "use strict";
  // the ramp of the world radar: band k is centered on 12 + 5k dBZ (keep in step with radar-smooth-worker.js and the legend in layers/radar.js)
  const RAIN_SHOW = [0x8fd97a, 0x4cbb3f, 0x23992c, 0x127a22, 0xf5e23a, 0xffbf1f, 0xff8c00, 0xff5a00, 0xe01b12, 0xa8070b, 0xff74d4, 0xf23cc4, 0xd010b0, 0xa0009a, 0x6e0080];
  const LUT = new Uint8ClampedArray(192 * 3), ALPHA = new Uint8ClampedArray(192);   // per 0.5 dBZ, 0..95.5
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  for (let i = 0; i < 192; i++) {
    const dbz = i / 2, pos = (dbz - 12) / 5, k = Math.max(0, Math.min(RAIN_SHOW.length - 1, Math.floor(pos))), k2 = Math.min(RAIN_SHOW.length - 1, k + 1), t = Math.max(0, Math.min(1, pos - k));
    for (let c = 0; c < 3; c++) { const sh = 16 - 8 * c; LUT[i * 3 + c] = ((RAIN_SHOW[k] >> sh) & 255) * (1 - t) + ((RAIN_SHOW[k2] >> sh) & 255) * t; }
    ALPHA[i] = 255 * (0.62 + 0.36 * smooth(10, 40, dbz));
  }
  const C = window.EarthdarRadarColors, storm = !!C && !!window.Earthdar && Earthdar.page.ui === "radar";   // the main radar page paints every radar in the hard steps of js/radar-colors.js
  if (storm) { const L = C.luts(C.storm); LUT.set(L.rain); ALPHA.set(L.alpha); }
  const rgb = (h) => [h >> 16, (h >> 8) & 255, h & 255];
  const dbzOfRate = (mm) => 23 + 16 * Math.log10(mm);   // Marshall-Palmer: Z = 200 R^1.6

  /* ----- what each service's colors mean ----- */
  // NOAA (conus_bref_qcd): a continuous color bar, 5 dBZ per segment from -25 dBZ; [first color, last color] of each segment, read from its GetLegendGraphic
  // and checked against the world radar's own dBZ for the same pixels (2026-12-07: within 1 dBZ from 20 to 40 dBZ)
  const NOAA = [[0x8d817f, 0x959053], [0x969154, 0xb2b284], [0xb4b486, 0xd1d3b3], [0xd1d3b4, 0xafb5b4], [0xaeb4b4, 0x939ab5], [0x9198b4, 0x6275a7], [0x6174a7, 0x435e9f], [0x435fa0, 0x5dabce], [0x5dadce, 0x52d5a2],
    [0x50d69f, 0x0fd617], [0x0ed413, 0x0b870f], [0x0a850e, 0x095f09], [0x0d6008, 0xfadf00], [0xfee101, 0xeab42d], [0xeab32d, 0xfeb101], [0xfd0000, 0xa41010], [0xa20f10, 0xb00000], [0xfefcff, 0xe377fc], [0xe374fc, 0xfe75ff], [0xaa00fb, 0x5a00d3]]
    .map((s, i) => ({ a: rgb(s[0]), b: rgb(s[1]), lo: -25 + 5 * i, hi: -20 + 5 * i }));
  // the others: flat colors, each one a band of rain rate in mm/h [color, from, to]; a band is drawn at its middle (geometric) rate
  const bands = (list) => list.map(([c, lo, hi]) => ({ c: rgb(c), dbz: dbzOfRate(Math.sqrt(lo * hi)) }));
  const CANADA = bands([[0x98cbfe, 0.1, 1], [0x0098fe, 1, 2], [0x00fe66, 2, 4], [0x00cb00, 4, 8], [0x009800, 8, 12], [0x006600, 12, 16], [0xfefe00, 16, 24], [0xfecb00, 24, 32], [0xfe9800, 32, 50], [0xfe6600, 50, 64],
    [0xfe0000, 64, 100], [0xfe0298, 100, 125], [0x9833cb, 125, 200], [0x660098, 200, 320]]);            // style Radar-Rain_Dis-14colors
  const GERMANY = bands([[0x33ffff, 0.1, 0.2], [0x1acc9a, 0.2, 0.4], [0x019934, 0.4, 1], [0x4db31b, 1, 2], [0x99cc01, 2, 3], [0xcce601, 3, 5], [0xffff01, 5, 7.5], [0xffc401, 7.5, 10], [0xff8901, 10, 15], [0xff4501, 15, 30],
    [0xfe0000, 30, 45], [0xe5004c, 45, 75], [0xcc0098, 75, 100], [0x6600cb, 100, 150], [0x0000fe, 150, 270]]);   // the SLD of dwd:Niederschlagsradar
  const JAPAN = bands([[0xf2f2ff, 0.25, 1], [0xa0d2ff, 1, 5], [0x218cff, 5, 10], [0x0041ff, 10, 20], [0xfaf500, 20, 30], [0xff9900, 30, 50], [0xff2800, 50, 80], [0xb40068, 80, 125]]);   // JMA nowcast (hrpns)

  /** color -> dBZ, or -1 when the color is not in the palette; remembered per 15-bit color */
  function reader(kind, table) {
    const memo = new Float32Array(32768).fill(NaN);
    const find = (r, g, b) => {
      let best = 1e9, out = -1;
      if (kind === "ramp") {
        for (const s of table) {
          const dx = s.b[0] - s.a[0], dy = s.b[1] - s.a[1], dz = s.b[2] - s.a[2], len = dx * dx + dy * dy + dz * dz;
          const t = len ? Math.max(0, Math.min(1, ((r - s.a[0]) * dx + (g - s.a[1]) * dy + (b - s.a[2]) * dz) / len)) : 0;
          const d = (r - s.a[0] - t * dx) ** 2 + (g - s.a[1] - t * dy) ** 2 + (b - s.a[2] - t * dz) ** 2;
          if (d < best) { best = d; out = s.lo + t * (s.hi - s.lo); }
        }
        return best > 900 ? -1 : out < 5 ? -1 : out;       // below 5 dBZ is haze and ground clutter, not rain
      }
      for (const s of table) { const d = (r - s.c[0]) ** 2 + (g - s.c[1]) ** 2 + (b - s.c[2]) ** 2; if (d < best) { best = d; out = s.dbz; } }
      return best > 2500 ? -1 : out;
    };
    return (r, g, b) => { const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3); let v = memo[k]; if (v !== v) v = memo[k] = find(r, g, b); return v; };
  }
  const SERVICES = {
    us: { host: "opengeo.ncep.noaa.gov", read: reader("ramp", NOAA) },
    ca: { host: "geo.weather.gc.ca", read: reader("flat", CANADA) },
    de: { host: "maps.dwd.de", read: reader("flat", GERMANY) },
    jp: { host: "www.jma.go.jp", read: reader("flat", JAPAN) },
  };

  const canvasOf = (w, h) => { if (typeof OffscreenCanvas !== "undefined") return new OffscreenCanvas(w, h); const c = document.createElement("canvas"); c.width = w; c.height = h; return c; };
  const pngOf = (cv) => (cv.convertToBlob ? cv.convertToBlob({ type: "image/png" }) : new Promise((ok) => cv.toBlob(ok, "image/png"))).then((b) => b.arrayBuffer());
  if (window.maplibregl && !window.__natRadar) {
    window.__natRadar = 1;
    maplibregl.addProtocol("natradar", async (params) => {
      const rest = params.url.slice("natradar://".length), cut = rest.indexOf("/"), svc = SERVICES[rest.slice(0, cut)], u = "https://" + rest.slice(cut + 1);
      if (!svc || new URL(u).hostname !== svc.host) throw new Error("national radar tiles only");
      const r = await fetch(u);
      if (!r.ok) throw new Error(String(r.status));
      const bmp = await createImageBitmap(await r.blob());
      const cv = canvasOf(bmp.width, bmp.height), g = cv.getContext("2d", { willReadFrequently: true });
      g.drawImage(bmp, 0, 0);
      const im = g.getImageData(0, 0, bmp.width, bmp.height), d = im.data;
      for (let i = 0; i < d.length; i += 4) {
        const a = d[i + 3];
        if (!a) continue;
        const dbz = a < 100 ? -1 : svc.read(d[i], d[i + 1], d[i + 2]);   // a faint pixel is a coverage shade or a soft edge, never rain
        if (dbz < 0) { d[i + 3] = 0; continue; }
        const k = Math.min(191, Math.round(dbz * 2));
        d[i] = LUT[k * 3]; d[i + 1] = LUT[k * 3 + 1]; d[i + 2] = LUT[k * 3 + 2]; d[i + 3] = ALPHA[k] * a / 255;
      }
      g.putImageData(im, 0, 0);
      return { data: await pngOf(cv) };
    });
  }

  Earthdar.register({
    id: "hdradar", cat: "weather", label: "HD Radar", title: "High-Resolution Weather Radar", kind: "field", help: "The newest 1 km radar picture of the USA, Canada, Germany and Japan",
    async on(ctx) {
      const map = ctx.map, ids = [];
      ctx.state.ids = ids;
      function add(id, spec, bounds) {
        map.addSource(id, Object.assign({ type: "raster", tileSize: 512, bounds, attribution: spec.attribution }, spec.src));
        map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": 0.9, "raster-fade-duration": 0, "raster-resampling": "linear" } }, ctx.firstSymbol());
        ids.push(id);
      }
      const wms = (svc, url, layer, style) => ({ tiles: ["natradar://" + svc + "/" + url + "?service=WMS&version=1.3.0&request=GetMap&layers=" + layer + "&styles=" + (style || "") + "&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true"], maxzoom: 12 });
      if (storm) ctx.state.legend = ctx.legend({ key: "rain", lo: (window.t || ((k, en) => en))("ui.rain", "Rain"), hi: "", grad: C.bar(C.storm.rain) });
      else ctx.state.legend = ctx.legend({ key: "rain", lo: "Light", hi: "Heavy", grad: "linear-gradient(90deg,#8fd97a,#4cbb3f 10%,#127a22 26%,#f5e23a 36%,#ff8c00 50%,#e01b12 64%,#a8070b 74%,#f23cc4 86%,#6e0080)" });
      add("hd-us", { src: wms("us", "opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows", "conus_bref_qcd"), attribution: "Radar: NOAA / NWS" }, [-125, 24, -66, 50]);
      add("hd-ca", { src: wms("ca", "geo.weather.gc.ca/geomet", "RADAR_1KM_RRAI", "Radar-Rain_Dis-14colors"), attribution: "Radar: Environment and Climate Change Canada" }, [-141, 41, -52, 70]);
      add("hd-de", { src: wms("de", "maps.dwd.de/geoserver/dwd/wms", "dwd:Niederschlagsradar"), attribution: "Radar: Deutscher Wetterdienst" }, [5.5, 47, 15.5, 55.5]);
      try {
        const t = await ctx.getJSON("https://www.jma.go.jp/bosai/jmatile/data/nowc/targetTimes_N1.json");
        if (!ctx.isOn()) return;
        const f = t[0];  // newest first
        add("hd-jp", { src: { tiles: ["natradar://jp/www.jma.go.jp/bosai/jmatile/data/nowc/" + f.basetime + "/none/" + f.validtime + "/surf/hrpns/{z}/{x}/{y}.png"], tileSize: 256, maxzoom: 10 }, attribution: "Radar: Japan Meteorological Agency" }, [122, 20, 150, 47]);
      } catch (e) { /* Japan unavailable: the other regions still work */ }
    },
    off(ctx) {
      if (ctx.state.legend) ctx.state.legend.remove();
      (ctx.state.ids || []).forEach((id) => { if (ctx.map.getLayer(id)) ctx.map.removeLayer(id); if (ctx.map.getSource(id)) ctx.map.removeSource(id); });
    },
  });
})();
