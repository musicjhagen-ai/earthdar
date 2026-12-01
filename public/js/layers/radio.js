/* Radio layers (category "radio"): amateur-radio spots by band, ionosphere (MUF, TEC, D-region absorption, day and night), tropospheric ducting, receivers.
   Data: /api/radio/spots, /api/radio/iono, /api/radio/receivers (src/radio.js, PSK Reporter, NOAA SWPC GloTEC, SatNOGS),
   NOAA SWPC D-RAP, solar flux and Kp straight from SWPC (open to browsers), /data/radio/duct/latest.json (pipeline/radio/build-duct.mjs, NOAA GFS).
   Licenses and the reasons behind every choice: research/radio-sources.md. */
(function () {
  "use strict";
  const rad = Math.PI / 180;
  const empty = () => ({ type: "FeatureCollection", features: [] });
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const SWPC = "https://services.swpc.noaa.gov";
  const SZ = 1024;                                         // rasters are squares in Web Mercator, so latitudes are not stretched
  const LAT_MAX = 85.0511287798;
  const COORDS = [[-180, LAT_MAX], [180, LAT_MAX], [180, -LAT_MAX], [-180, -LAT_MAX]];
  const BLANK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=";
  const mercLat = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / rad;   // y 0..1 (top..bottom) -> latitude
  const fmtLat = (v) => Math.abs(v).toFixed(0) + "°" + (v >= 0 ? "N" : "S");
  const fmtLon = (v) => Math.abs(v).toFixed(0) + "°" + (v >= 0 ? "E" : "W");
  const hhmm = (d) => String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0") + " UTC";

  (function css() {
    const s = document.createElement("style");
    s.textContent =
      ".rd-legend{gap:8px}.rd-legend canvas{display:block;width:120px;height:12px;border:1px solid #000;flex:none}" +
      ".rd-legend span,.rd-key span{font:400 .8rem/1 var(--font-mono);font-variant-numeric:tabular-nums}" +
      ".rd-key{gap:6px}.rd-key i{display:inline-block;width:12px;height:12px;border:1px solid #000;flex:none}.rd-key i+span{margin-right:8px}" +
      ".dock .rd-bands .tabs>button{min-width:46px;padding:0 10px}" +
      "@media (max-width:640px){.rd-legend canvas{width:80px}.rd-legend,.rd-key{padding:0 10px}.dock .rd-bands .tabs>button{min-width:40px;padding:0 6px}}";
    document.head.appendChild(s);
  })();

  /* ---------- small helpers ---------- */
  function ensure(map, id, source, layers) {
    if (map.getSource(id)) return;
    map.addSource(id, source);
    layers.forEach((l) => { const { before, ...spec } = l; map.addLayer(Object.assign({ source: id }, spec), before); });
  }
  /** a row of connected tabs; value() is the selected key, onPick(key) when one is pressed */
  function tabs(root, items, get, onPick) {
    root.innerHTML = '<div class="tabs">' + items.map((i) => '<button data-v="' + i[0] + '">' + i[1] + "</button>").join("") + "</div>";
    const mark = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === String(get()))));
    root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (v == null) return; onPick(v); mark(); });
    mark();
    return mark;
  }
  /** stops [[value, "#rrggbb", alpha 0..1]] -> Uint32Array lookup (RGBA bytes, little endian) of n entries */
  function lut(stops, n) {
    const out = new Uint32Array(n), b8 = new Uint8ClampedArray(out.buffer), lo = stops[0][0], hi = stops[stops.length - 1][0];
    const rgb = stops.map((s) => [parseInt(s[1].slice(1, 3), 16), parseInt(s[1].slice(3, 5), 16), parseInt(s[1].slice(5, 7), 16), s[2] == null ? 1 : s[2]]);
    for (let i = 0; i < n; i++) {
      const v = lo + (hi - lo) * i / (n - 1);
      let k = 1; while (k < stops.length - 1 && stops[k][0] < v) k++;
      const a = stops[k - 1], b = stops[k], f = Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0] || 1))), A = rgb[k - 1], B = rgb[k];
      for (let c = 0; c < 3; c++) b8[i * 4 + c] = A[c] + (B[c] - A[c]) * f;
      b8[i * 4 + 3] = (A[3] + (B[3] - A[3]) * f) * 255;
    }
    return out;
  }
  /** bilinear sample of a lat/lon grid { lat0, dlat, nlat, lon0, dlon, nlon, v } (rows from lat0 northward, columns from lon0 eastward, longitudes wrap) */
  function sample(g, lon, lat) {
    let sy = (lat - g.lat0) / g.dlat; sy = Math.max(0, Math.min(g.nlat - 1, sy));
    let j0 = Math.floor(sy); if (j0 > g.nlat - 2) j0 = g.nlat - 2;
    const fy = sy - j0;
    let sx = (((lon - g.lon0) % 360) + 360) % 360 / g.dlon; const i0 = Math.floor(sx), fx = sx - i0, a = i0 % g.nlon, b = (i0 + 1) % g.nlon;
    const r0 = j0 * g.nlon, r1 = r0 + g.nlon, v = g.v;
    return (v[r0 + a] * (1 - fx) + v[r0 + b] * fx) * (1 - fy) + (v[r1 + a] * (1 - fx) + v[r1 + b] * fx) * fy;
  }
  /** paint a grid into a Mercator canvas; colorOf(v) -> uint32 pixel (0 = nothing) */
  function paintGrid(cv, g, colorOf) {
    cv.width = cv.height = SZ;
    const c2 = cv.getContext("2d"), img = c2.createImageData(SZ, SZ), px = new Uint32Array(img.data.buffer);
    for (let y = 0; y < SZ; y++) {
      const lat = mercLat((y + 0.5) / SZ);
      for (let x = 0; x < SZ; x++) px[y * SZ + x] = colorOf(sample(g, (x + 0.5) / SZ * 360 - 180, lat));
    }
    c2.putImageData(img, 0, 0);
    return cv;
  }
  /** the raster as an image source + layer; returns { set(canvas), show(bool) } */
  function rasterLayer(ctx, id, attribution, opacity) {
    const map = ctx.map;
    if (!map.getSource(id)) {
      map.addSource(id, { type: "image", url: BLANK, coordinates: COORDS });
      map.addLayer({ id, type: "raster", source: id, paint: { "raster-opacity": opacity, "raster-fade-duration": 0, "raster-resampling": "linear" } }, ctx.firstSymbol());
      // an image source has no credit line of its own: an empty one carries it
      map.addSource(id + "-attr", { type: "geojson", data: empty(), attribution });
      map.addLayer({ id: id + "-attr", type: "line", source: id + "-attr" });
    }
    show(map, [id, id + "-attr"], true);
    return { set: (cv) => map.getSource(id).updateImage({ url: cv.toDataURL("image/png"), coordinates: COORDS }), hide: () => show(map, [id, id + "-attr"], false) };
  }
  function legend(root, stops, text, unit) {
    root.innerHTML = '<div class="readout rd-legend"><span class="lo"></span><canvas width="120" height="12"></canvas><span class="hi"></span></div>';
    const cv = root.querySelector("canvas"), g = cv.getContext("2d"), l = lut(stops, cv.width), b8 = new Uint8Array(l.buffer);
    g.fillStyle = "#eaf6ff"; g.fillRect(0, 0, cv.width, cv.height);
    for (let x = 0; x < cv.width; x++) { g.fillStyle = "rgba(" + b8[x * 4] + "," + b8[x * 4 + 1] + "," + b8[x * 4 + 2] + "," + b8[x * 4 + 3] / 255 + ")"; g.fillRect(x, 0, 1, cv.height); }
    root.querySelector(".lo").textContent = text(stops[0][0]);
    root.querySelector(".hi").textContent = text(stops[stops.length - 1][0]) + (unit ? " " + unit : "");
  }
  const link = (E, u) => (/^https:\/\//.test(u || "") ? "<a href='" + E(u) + "' target='_blank' rel='noopener'>Details</a>" : "");

  /* ======================================================================================================================
     1. HF spots: PSK Reporter reception reports of the last hour, one band at a time
     ====================================================================================================================== */
  const BANDS = [[160, "#6a3d9a"], [80, "#3b4cc0"], [60, "#1f78b4"], [40, "#00a5b5"], [30, "#1b9e5a"], [20, "#7cc02b"], [17, "#d8c400"], [15, "#f59f00"], [12, "#f76707"], [10, "#e03131"], [6, "#c2255c"]];
  const WINDOWS = [[15, "15 min"], [60, "1 h"]];

  /** points of the great circle between a and b ([lon, lat]), split where it crosses the antimeridian */
  function arc(a, b, km) {
    const p1 = a[1] * rad, l1 = a[0] * rad, p2 = b[1] * rad, l2 = b[0] * rad;
    const d = 2 * Math.asin(Math.min(1, Math.sqrt(Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin((l2 - l1) / 2) ** 2)));
    if (d < 1e-6) return [[a, b]];
    const n = Math.max(4, Math.min(48, Math.ceil(km / 400))), lines = []; let cur = [], prev = null;
    for (let i = 0; i <= n; i++) {
      const f = i / n, A = Math.sin((1 - f) * d) / Math.sin(d), B = Math.sin(f * d) / Math.sin(d);
      const x = A * Math.cos(p1) * Math.cos(l1) + B * Math.cos(p2) * Math.cos(l2), y = A * Math.cos(p1) * Math.sin(l1) + B * Math.cos(p2) * Math.sin(l2), z = A * Math.sin(p1) + B * Math.sin(p2);
      const pt = [Math.atan2(y, x) / rad, Math.atan2(z, Math.hypot(x, y)) / rad];
      if (prev !== null && Math.abs(pt[0] - prev) > 180) { lines.push(cur); cur = []; }
      cur.push(pt); prev = pt[0];
    }
    lines.push(cur);
    return lines.filter((l) => l.length > 1);
  }

  Earthdar.register({
    id: "radio-spots", cat: "radio", label: "Radio Spots", title: "Live Ham Radio Spots (HF)", kind: "points", help: "Amateur-radio signals heard in the last hour, by band (PSK Reporter)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.band = Number(ctx.store.get("radio.band", "20")); if (!BANDS.some((b) => b[0] === s.band)) s.band = 20;
      s.win = Number(ctx.store.get("radio.win", "15")); if (!WINDOWS.some((w) => w[0] === s.win)) s.win = 15;
      s.data = null;
      ensure(map, "radio-spots", { type: "geojson", data: empty(), attribution: "Spots: PSK Reporter" }, [
        { id: "radio-spots-hit", type: "line", layout: { "line-cap": "round" }, paint: { "line-width": 12, "line-opacity": 0 } },
        { id: "radio-spots-line", type: "line", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 1, 1.1, 6, 2], "line-opacity": 0.5 } },
      ]);
      ensure(map, "radio-spots-pts", { type: "geojson", data: empty() }, [
        { id: "radio-spots-end", type: "circle", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 1.8, 6, 4], "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 0.6, "circle-opacity": 0.9 } },
      ]);
      show(map, ["radio-spots-hit", "radio-spots-line", "radio-spots-end"], true);

      const lo = ctx.dock("band-a"), hi = ctx.dock("band-b"), wn = ctx.dock("win"), out = ctx.dock("n");
      lo.classList.add("rd-bands"); hi.classList.add("rd-bands");
      out.innerHTML = '<div class="readout">--</div>';
      const marks = [];
      const pickBand = (v) => { s.band = Number(v); ctx.store.set("radio.band", v); marks.forEach((m) => m()); load(); };
      marks.push(tabs(lo, BANDS.slice(0, 6).map((b) => [b[0], b[0] + "m"]), () => s.band, pickBand));
      marks.push(tabs(hi, BANDS.slice(6).map((b) => [b[0], b[0] + "m"]), () => s.band, pickBand));
      lo.querySelectorAll("button").forEach((b, i) => { b.style.boxShadow = "inset 0 -4px 0 " + BANDS[i][1]; });
      hi.querySelectorAll("button").forEach((b, i) => { b.style.boxShadow = "inset 0 -4px 0 " + BANDS[i + 6][1]; });
      tabs(wn, WINDOWS, () => s.win, (v) => { s.win = Number(v); ctx.store.set("radio.win", v); draw(); });

      function draw() {
        const d = s.data; if (!d) return;
        const color = (BANDS.find((b) => b[0] === d.band) || BANDS[5])[1], since = Date.now() / 1000 - s.win * 60, lines = [], pts = [];
        d.spots.forEach((r) => {
          if (r[0] < since) return;
          const props = { color, tx: r[6], rx: r[7], snr: r[1], mode: r[8], khz: r[9], km: r[10], t: r[0] };
          arc([r[3], r[2]], [r[5], r[4]], r[10]).forEach((l) => lines.push({ type: "Feature", geometry: { type: "LineString", coordinates: l }, properties: props }));
          pts.push({ type: "Feature", geometry: { type: "Point", coordinates: [r[3], r[2]] }, properties: { color } }, { type: "Feature", geometry: { type: "Point", coordinates: [r[5], r[4]] }, properties: { color } });
        });
        map.getSource("radio-spots").setData({ type: "FeatureCollection", features: lines });
        map.getSource("radio-spots-pts").setData({ type: "FeatureCollection", features: pts });
        const n = new Set(lines.map((f) => f.properties.tx + ">" + f.properties.rx)).size;
        out.firstChild.innerHTML = "<b>" + n.toLocaleString() + "</b>&nbsp;paths&nbsp;·&nbsp;" + d.band + "&nbsp;m";
      }
      async function load() {
        const band = s.band;
        out.firstChild.innerHTML = "<b>…</b>&nbsp;" + band + "&nbsp;m";
        try {
          const d = await ctx.getJSON("/api/radio/spots?band=" + band);
          if (!ctx.isOn() || band !== s.band) return;
          s.data = d; draw(); ctx.notice("");
        } catch (e) { if (ctx.isOn() && band === s.band) { s.data = null; out.firstChild.innerHTML = "--"; ctx.notice("Radio spots unavailable"); } }
      }
      load(); s.refresh = setInterval(() => { draw(); load(); }, 300000);
      s.un = ctx.pointer("radio-spots-hit", (e) => {
        const p = e.features[0].properties, E = ctx.esc, ago = Math.max(0, Math.round((Date.now() / 1000 - p.t) / 60));
        ctx.popup(e.lngLat, "<b>" + E(p.tx) + " &rarr; " + E(p.rx) + "</b><div class='m'>" + (p.khz / 1000).toFixed(3) + " MHz " + E(p.mode) + "<br>" + (p.snr == null || p.snr === "null" ? "" : "SNR " + p.snr + " dB · ") + Number(p.km).toLocaleString() + " km<br>" + ago + " min ago</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); ctx.state.data = null; show(ctx.map, ["radio-spots-hit", "radio-spots-line", "radio-spots-end"], false); },
  });

  /* ======================================================================================================================
     2. Ionosphere: MUF estimate, total electron content, D-region absorption; the night side shaded
     ====================================================================================================================== */
  const MODES = [
    ["muf", "MUF", [[5, "#2b83ba", 0.75], [12, "#abdda4", 0.75], [20, "#ffffbf", 0.75], [28, "#fdae61", 0.75], [36, "#d7191c", 0.8], [45, "#7f0000", 0.85]], "MHz", (v) => v.toFixed(0)],
    ["tec", "TEC", [[0, "#30123b", 0.75], [12, "#4662d7", 0.75], [24, "#36aaf9", 0.75], [36, "#1ae4b6", 0.75], [48, "#a4fc3b", 0.75], [64, "#f9ba38", 0.8], [80, "#e8590c", 0.85], [100, "#7a0403", 0.9]], "TECU", (v) => v.toFixed(0)],
    ["drap", "D-RAP", [[0, "#ffe066", 0], [1, "#ffe066", 0.55], [8, "#f59f00", 0.65], [15, "#e8590c", 0.75], [25, "#c92a2a", 0.85], [35, "#7a1f1f", 0.9]], "MHz", (v) => v.toFixed(0)],
  ];
  function sun(date) {
    const n = date.getTime() / 864e5 - 10957.5, L = (280.46 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * rad;
    const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, eps = (23.439 - 4e-7 * n) * rad;
    const dec = Math.asin(Math.sin(eps) * Math.sin(lam)), ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
    const gmst = ((280.46061837 + 360.98564736629 * n) % 360) * rad;
    let lon = (ra - gmst) / rad; lon = ((lon + 540) % 360) - 180;
    return { lat: dec / rad, lon, dec };
  }
  function night(date) {
    const s = sun(date), pts = [];
    for (let lon = -180; lon <= 180; lon += 2) pts.push([lon, Math.atan(-Math.cos((lon - s.lon) * rad) / Math.tan(s.dec || 1e-6)) / rad]);
    const pole = s.dec > 0 ? -89.9 : 89.9;
    return { type: "Feature", geometry: { type: "Polygon", coordinates: [pts.concat([[180, pole], [-180, pole], pts[0]])] }, properties: {} };
  }
  /** SWPC D-RAP text table -> grid (highest frequency in MHz that suffers 1 dB of absorption), rows from the south */
  function parseDrap(txt) {
    const lines = txt.split("\n"), head = lines.find((l) => /^\s+-?\d+(\s+-?\d+)+\s*$/.test(l));
    const cols = head.trim().split(/\s+/).map(Number), rows = [];
    lines.forEach((l) => { const m = l.match(/^\s*(-?\d+)\s*\|(.*)$/); if (m) rows.push([+m[1], m[2].trim().split(/\s+/).map(Number)]); });
    rows.sort((a, b) => a[0] - b[0]);
    const v = new Float32Array(rows.length * cols.length); rows.forEach((r, j) => r[1].forEach((x, i) => { v[j * cols.length + i] = x; }));
    const valid = (txt.match(/Product Valid At : ([\d-]+ [\d:]+) UTC/) || [])[1];
    return { lat0: rows[0][0], dlat: rows[1][0] - rows[0][0], nlat: rows.length, lon0: cols[0], dlon: cols[1] - cols[0], nlon: cols.length, v, valid: valid ? new Date(valid.replace(" ", "T") + "Z") : null };
  }

  Earthdar.register({
    id: "radio-iono", cat: "radio", label: "Ionosphere", title: "Ionosphere: MUF, TEC and Radio Absorption", kind: "overlay", help: "Where HF signals can bounce: maximum usable frequency, electron content, flare absorption (NOAA SWPC)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.mode = ctx.store.get("radio.iono", "muf"); if (!MODES.some((m) => m[0] === s.mode)) s.mode = "muf";
      s.grids = {};
      ensure(map, "radio-night", { type: "geojson", data: empty() }, [{ id: "radio-night", type: "fill", paint: { "fill-color": "#0b1d3a", "fill-opacity": 0.18 }, before: ctx.firstSymbol() }]);
      const ras = rasterLayer(ctx, "radio-iono", "Ionosphere: NOAA SWPC", 0.85); s.ras = ras;
      // the raster is added below the night shade: move the shade up again so the dark side stays visible
      if (map.getLayer("radio-night")) map.moveLayer("radio-night", ctx.firstSymbol());
      show(map, ["radio-night"], true);

      const mt = ctx.dock("mode"), lg = ctx.dock("legend"), ro = ctx.dock("now"), sp = ctx.dock("sw");
      ro.innerHTML = '<div class="readout">--</div>'; sp.innerHTML = '<div class="readout">--</div>';
      const marks = tabs(mt, MODES.map((m) => [m[0], m[1]]), () => s.mode, (v) => { s.mode = v; ctx.store.set("radio.iono", v); render(); });
      const spec = () => MODES.find((m) => m[0] === s.mode);

      function nightTick() { map.getSource("radio-night").setData({ type: "FeatureCollection", features: [night(new Date())] }); }
      async function needed() {
        if (s.mode === "drap") {
          if (!s.grids.drap) { const t = await (await fetch(SWPC + "/text/drap_global_frequencies.txt")).text(); s.grids.drap = parseDrap(t); }
        } else if (!s.grids.iono) {
          const d = await ctx.getJSON("/api/radio/iono");
          s.grids.iono = { lat0: d.lat0, dlat: d.dlat, nlat: d.nlat, lon0: d.lon0, dlon: d.dlon, nlon: d.nlon, tec: Float32Array.from(d.tec, (x) => x / 10), muf: Float32Array.from(d.muf, (x) => x / 10), fof2: Float32Array.from(d.fof2, (x) => x / 10), time: new Date(d.time) };
        }
      }
      function valueAt(lon, lat) {
        const m = s.mode, g = s.grids[m === "drap" ? "drap" : "iono"]; if (!g) return null;
        return sample(Object.assign({}, g, { v: m === "drap" ? g.v : g[m] }), lon, lat);
      }
      async function render() {
        const sp0 = spec(), mode = s.mode;
        legend(lg, sp0[2], (v) => sp0[4](v), sp0[3]);
        try { await needed(); } catch (e) { if (ctx.isOn()) ctx.notice("Ionosphere data unavailable"); return; }
        if (!ctx.isOn() || mode !== s.mode) return;
        ctx.notice("");
        const g = s.grids[mode === "drap" ? "drap" : "iono"], v = mode === "drap" ? g.v : g[mode], L = lut(sp0[2], 256), lo = sp0[2][0][0], hi = sp0[2][sp0[2].length - 1][0];
        const cv = document.createElement("canvas"); paintGrid(cv, Object.assign({}, g, { v }), (x) => { const t = Math.round((x - lo) / (hi - lo) * 255); return L[t < 0 ? 0 : t > 255 ? 255 : t]; });
        ras.set(cv);
        const t = mode === "drap" ? g.valid : g.time;
        ro.firstChild.innerHTML = (mode === "drap" ? "D-RAP" : "GloTEC") + " " + (t ? hhmm(t) : "");
        if (mode === "drap" && !g.v.some((x) => x > 0.5)) ro.firstChild.innerHTML += "&nbsp;·&nbsp;<b>no absorption</b>";
      }
      async function flux() {
        try {
          const [f, k] = await Promise.all([ctx.getJSON(SWPC + "/products/summary/10cm-flux.json"), ctx.getJSON(SWPC + "/products/noaa-planetary-k-index.json")]);
          if (!ctx.isOn()) return;
          const last = k[k.length - 1];
          sp.firstChild.innerHTML = "SFI&nbsp;<b>" + Math.round(Number(f[0] ? f[0].flux : f.flux)) + "</b>&nbsp;·&nbsp;Kp&nbsp;<b>" + Number(last.Kp != null ? last.Kp : last[1]).toFixed(1) + "</b>";
        } catch (e) { sp.hidden = true; }
      }
      s.hover = (e) => {
        if (s.raf) return; s.raf = requestAnimationFrame(() => {
          s.raf = 0; const v = valueAt(e.lngLat.lng, e.lngLat.lat); if (v == null || !ctx.isOn()) return;
          const sp1 = spec(); ro.firstChild.innerHTML = "<b>" + (s.mode === "drap" ? v.toFixed(1) : v.toFixed(s.mode === "tec" ? 0 : 1)) + "</b>&nbsp;" + sp1[3] + "&nbsp;·&nbsp;" + fmtLat(e.lngLat.lat) + " " + fmtLon(e.lngLat.lng);
        });
      };
      s.leave = () => { if (ctx.isOn()) { const sp1 = spec(), g = s.grids[s.mode === "drap" ? "drap" : "iono"], t = g && (s.mode === "drap" ? g.valid : g.time); ro.firstChild.innerHTML = (s.mode === "drap" ? "D-RAP" : "GloTEC") + " " + (t ? hhmm(t) : ""); } };
      map.on("mousemove", s.hover); map.getCanvas().addEventListener("mouseleave", s.leave);
      nightTick(); render(); flux();
      s.t = setInterval(nightTick, 60000);
      s.refresh = setInterval(() => { s.grids = {}; render(); flux(); }, 600000);
    },
    off(ctx) {
      const s = ctx.state; clearInterval(s.t); clearInterval(s.refresh);
      if (s.hover) ctx.map.off("mousemove", s.hover); if (s.leave) ctx.map.getCanvas().removeEventListener("mouseleave", s.leave);
      show(ctx.map, ["radio-night"], false); if (s.ras) s.ras.hide();
    },
  });

  /* ======================================================================================================================
     3. Tropospheric ducting: strongest refractivity gradient in the lowest 1.5 km, from NOAA GFS (pipeline/radio/build-duct.mjs)
     ====================================================================================================================== */
  const DUCT_STOPS = [[0, "#ffe066", 0], [78, "#ffe066", 0], [79, "#ffe066", 0.4], [157, "#f59f00", 0.6], [158, "#e03131", 0.7], [260, "#a61e1e", 0.8], [400, "#5c0b0b", 0.9]];
  const MANIFEST = "/data/radio/duct/latest.json";
  async function ductFrame(base, file) {
    const r = await fetch(base + file); if (!r.ok) throw new Error(r.status);
    const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    const c = document.createElement("canvas"); c.width = bmp.width; c.height = bmp.height;
    const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(bmp, 0, 0);
    const px = g.getImageData(0, 0, bmp.width, bmp.height).data, v = new Float32Array(bmp.width * bmp.height);
    for (let i = 0; i < v.length; i++) v[i] = px[i * 4] * 2;      // one gray byte = 2 N-units per km
    return { lat0: -90, dlat: 180 / (bmp.height - 1), nlat: bmp.height, lon0: -180, dlon: 360 / bmp.width, nlon: bmp.width, v: flipRows(v, bmp.width, bmp.height) };
  }
  function flipRows(v, w, h) { const o = new Float32Array(v.length); for (let j = 0; j < h; j++) o.set(v.subarray(j * w, (j + 1) * w), (h - 1 - j) * w); return o; }   // file rows run north to south, grids run south to north

  Earthdar.register({
    id: "radio-duct", cat: "radio", label: "Tropo Ducting", title: "VHF and UHF Tropospheric Ducting Forecast", kind: "overlay", help: "Where the lower atmosphere can trap VHF and UHF signals (NOAA GFS forecast)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.frames = {}; s.idx = 0;
      const ras = rasterLayer(ctx, "radio-duct", "Ducting: NOAA GFS", 1); s.ras = ras;
      let man;
      try { man = await ctx.getJSON(MANIFEST); } catch (e) { ctx.notice("Ducting forecast not built yet"); return; }
      if (!ctx.isOn()) return;
      s.man = man;
      const tl = ctx.dock("tl"), key = ctx.dock("key"), ro = ctx.dock("now");
      tl.innerHTML = '<div class="tabs"><button data-a="prev" aria-label="Earlier">&#9664;</button><button data-a="next" aria-label="Later">&#9654;</button></div>' +
        '<input type="range" min="0" max="' + Math.max(0, man.hours.length - 1) + '" value="0" aria-label="Time"><div class="readout">--</div>';
      key.innerHTML = '<div class="readout rd-key"><i style="background:#f5c34a"></i><span>Bending</span><i style="background:#e03131"></i><span>Duct</span></div>';
      ro.innerHTML = '<div class="readout">--</div>';
      const range = tl.querySelector("input"), label = tl.querySelector(".readout");
      async function show1(i) {
        i = Math.max(0, Math.min(man.hours.length - 1, i)); s.idx = i; range.value = i;
        label.innerHTML = "<b>" + new Date(man.times[i]).toLocaleString("en-US", { weekday: "short", timeZone: "UTC" }) + " " + hhmm(new Date(man.times[i])) + "</b>";
        try {
          const f = s.frames[i] || (s.frames[i] = await ductFrame(man.base, man.files[i]));
          if (!ctx.isOn() || i !== s.idx) return;
          const L = lut(DUCT_STOPS, 401), cv = document.createElement("canvas");
          paintGrid(cv, f, (x) => L[Math.max(0, Math.min(400, Math.round(x)))]);
          ras.set(cv); ctx.notice("");
        } catch (e) { if (ctx.isOn()) ctx.notice("Ducting frame unavailable"); }
      }
      tl.querySelector('[data-a="prev"]').onclick = () => show1(s.idx - 1);
      tl.querySelector('[data-a="next"]').onclick = () => show1(s.idx + 1);
      range.oninput = () => show1(Number(range.value));
      s.hover = (e) => {
        if (s.raf) return; s.raf = requestAnimationFrame(() => {
          s.raf = 0; const f = s.frames[s.idx]; if (!f || !ctx.isOn()) return;
          const v = sample(f, e.lngLat.lng, e.lngLat.lat), c = v >= 157 ? "duct" : v >= 79 ? "bending" : "normal";
          ro.firstChild.innerHTML = "<b>" + Math.round(v) + "</b>&nbsp;N/km&nbsp;·&nbsp;" + c + "&nbsp;·&nbsp;" + fmtLat(e.lngLat.lat) + " " + fmtLon(e.lngLat.lng);
        });
      };
      map.on("mousemove", s.hover);
      ro.firstChild.textContent = "GFS " + hhmm(new Date(man.run));
      show1(0);
    },
    off(ctx) { const s = ctx.state; if (s.hover) ctx.map.off("mousemove", s.hover); if (s.ras) s.ras.hide(); },
  });

  /* ======================================================================================================================
     4. Receivers: SatNOGS ground stations that are online now (KiwiSDR and WebSDR lists may not be reused: see research/radio-sources.md)
     ====================================================================================================================== */
  Earthdar.register({
    id: "radio-receivers", cat: "radio", label: "Ground Stations", title: "Satellite Ground Stations (SatNOGS)", kind: "points", help: "Satellite ground stations that are online now (SatNOGS)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      ensure(map, "radio-rx", { type: "geojson", data: empty(), attribution: 'Stations: <a href="https://satnogs.org" target="_blank" rel="noopener">SatNOGS</a> CC BY-SA 4.0' }, [
        { id: "radio-rx", type: "circle", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 4, 6, 8], "circle-color": "#1c7ed6", "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 1.5 } },
      ]);
      show(map, ["radio-rx"], true);
      const out = ctx.dock("n"); out.innerHTML = '<div class="readout">--</div>';
      const d = await ctx.getJSON("/api/radio/receivers");
      if (!ctx.isOn()) return;
      const feats = d.stations.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r[3], r[2]] }, properties: { id: r[0], name: r[1], bands: r[4], obs: r[5], ok: r[6], seen: r[7] } }));
      map.getSource("radio-rx").setData({ type: "FeatureCollection", features: feats });
      out.firstChild.innerHTML = "<b>" + feats.length + "</b>&nbsp;stations online";
      s.un = ctx.pointer("radio-rx", (e) => {
        const p = e.features[0].properties, E = ctx.esc;
        ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.name) + "</b><div class='m'>" + E(p.bands || "") + "<br>" + Number(p.obs).toLocaleString() + " passes" + (p.ok !== "null" && p.ok != null ? " · " + p.ok + "% good" : "") + "</div>" + link(E, "https://network.satnogs.org/stations/" + encodeURIComponent(p.id) + "/"));
      });
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); show(ctx.map, ["radio-rx"], false); },
  });
})();
