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

  /* ---------- small helpers ---------- */
  function ensure(map, id, source, layers) {
    if (map.getSource(id)) return;
    map.addSource(id, source);
    layers.forEach((l) => { const { before, ...spec } = l; map.addLayer(Object.assign({ source: id }, spec), before); });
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
  /** paints a color ramp (stops as for lut) into a legend canvas, over the sky color so a see-through end shows */
  function paintLegend(cv, stops) {
    const g = cv.getContext("2d"), l = lut(stops, cv.width), b8 = new Uint8Array(l.buffer);
    g.fillStyle = "#eaf6ff"; g.fillRect(0, 0, cv.width, cv.height);
    for (let x = 0; x < cv.width; x++) { g.fillStyle = "rgba(" + b8[x * 4] + "," + b8[x * 4 + 1] + "," + b8[x * 4 + 2] + "," + b8[x * 4 + 3] / 255 + ")"; g.fillRect(x, 0, 1, cv.height); }
  }

  /* ======================================================================================================================
     1. HF spots: PSK Reporter reception reports of the last hour, one band at a time
     ====================================================================================================================== */
  const BANDS = [[160, "#6a3d9a"], [80, "#3b4cc0"], [60, "#1f78b4"], [40, "#00a5b5"], [30, "#1b9e5a"], [20, "#7cc02b"], [17, "#d8c400"], [15, "#f59f00"], [12, "#f76707"], [10, "#e03131"], [6, "#c2255c"]];
  const WINDOWS = [[15, "Last 15 min"], [60, "Last hour"]];
  const MODE_OPTS = [["", "All modes"], ["FT8", "FT8"], ["FT4", "FT4"], ["CW", "CW"], ["other", "Other"]];
  const RETRY_MS = 30000, QUICK_TRIES = 6;   // a failed or empty answer is asked again after 30 s (6 times, then the normal 5 minute round)
  /** does a spot's mode (FT8, CW, ...) pass the mode filter ("" = all, "other" = none of the named ones) */
  function modeMatch(mode, sel) {
    if (!sel) return true;
    const m = String(mode || "").toUpperCase();
    return sel === "other" ? !MODE_OPTS.some((o) => o[0] && o[0] !== "other" && o[0] === m) : m === sel;
  }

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
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.band = Number(ctx.store.get("radio.band", "20")); if (!BANDS.some((b) => b[0] === s.band)) s.band = 20;
      s.win = Number(ctx.store.get("radio.win", "15")); if (!WINDOWS.some((w) => w[0] === s.win)) s.win = 15;
      s.data = null; s.good = {}; s.mode = ctx.store.get("radio.mode", ""); if (!MODE_OPTS.some((o) => o[0] === s.mode)) s.mode = ""; s.fails = 0;
      ensure(map, "radio-spots", { type: "geojson", data: empty(), attribution: "Spots: PSK Reporter" }, [
        { id: "radio-spots-hit", type: "line", layout: { "line-cap": "round" }, paint: { "line-width": 12, "line-opacity": 0 } },
        { id: "radio-spots-line", type: "line", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": ["interpolate", ["linear"], ["zoom"], 1, 1.1, 6, 2], "line-opacity": 0.5 } },
      ]);
      ensure(map, "radio-spots-pts", { type: "geojson", data: empty() }, [
        { id: "radio-spots-end", type: "circle", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 1.8, 6, 4], "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 0.6, "circle-opacity": 0.9 } },
      ]);
      ensure(map, "radio-spots-sel", { type: "geojson", data: empty() }, [
        { id: "radio-spots-sel", type: "line", layout: { "line-cap": "round", "line-join": "round" }, paint: { "line-color": "#000", "line-width": 3 } },
      ]);
      show(map, ["radio-spots-hit", "radio-spots-line", "radio-spots-end", "radio-spots-sel"], true);

      s.bar = ctx.filters([
        { key: "band", label: "Amateur radio band, named by wavelength in meters", value: String(s.band), options: BANDS.map((b) => [String(b[0]), b[0] + " m", { title: b[0] + " meter band" }]),
          onChange: (v) => { s.band = Number(v); ctx.store.set("radio.band", v); clearSel(); s.fails = 0; s.data = s.good[s.band] || null; if (s.data) draw(); else clearMap(); load(); } },
        { key: "win", label: "Show signals heard within this time", value: String(s.win), options: WINDOWS.map((w) => [String(w[0]), w[1]]), onChange: (v) => { s.win = Number(v); ctx.store.set("radio.win", v); draw(); } },
        { key: "mode", label: "Transmission mode", value: s.mode, options: MODE_OPTS.map((o) => [o[0], o[1]]), onChange: (v) => { s.mode = v; ctx.store.set("radio.mode", v); draw(); } },
      ], { readout: true });
      const bar = s.bar;

      const clearSel = () => map.getSource("radio-spots-sel").setData(empty());
      const ago = (t) => Math.max(0, Math.round((Date.now() / 1000 - t) / 60));
      const item = (r, i, color) => ({
        id: String(i), lngLat: [r[3], r[2]], time: r[0], km: r[10], snr: r[1] == null ? -99 : r[1],
        badge: r[1] == null ? "--" : String(r[1]), badgeColor: color, title: r[6] + " → " + r[7], sub: (r[9] / 1000).toFixed(3) + " MHz" + (r[8] ? " " + r[8] : "") + " · " + Number(r[10]).toLocaleString() + " km · " + ago(r[0]) + " min",
        detail: () => {
          map.getSource("radio-spots-sel").setData({ type: "FeatureCollection", features: arc([r[3], r[2]], [r[5], r[4]], r[10]).map((l) => ({ type: "Feature", geometry: { type: "LineString", coordinates: l }, properties: {} })) });
          return {
            title: r[6] + " → " + r[7], sub: (r[9] / 1000).toFixed(3) + " MHz" + (r[8] ? " " + r[8] : ""),
            onClose: clearSel,
            rows: [["Band", s.band + " m"], ["Frequency", (r[9] / 1000).toFixed(3) + " MHz"], ["Mode", r[8] || "--"], ["SNR", r[1] == null ? "--" : r[1] + " dB"], ["Distance", Number(r[10]).toLocaleString() + " km (" + Math.round(r[10] * 0.621371).toLocaleString() + " mi)"], ["Heard", ago(r[0]) + " min ago"]],
          };
        },
      });
      const clearMap = () => { map.getSource("radio-spots").setData(empty()); map.getSource("radio-spots-pts").setData(empty()); ctx.setItems([], { noun: "spots", empty: "No spots yet" }); };
      function draw() {
        const d = s.data; if (!d) return;
        const color = (BANDS.find((b) => b[0] === d.band) || BANDS[5])[1], since = Date.now() / 1000 - s.win * 60, lines = [], pts = [], items = [];
        d.spots.forEach((r, i) => {
          if (r[0] < since || !modeMatch(r[8], s.mode)) return;
          const props = { color, i };
          arc([r[3], r[2]], [r[5], r[4]], r[10]).forEach((l) => lines.push({ type: "Feature", geometry: { type: "LineString", coordinates: l }, properties: props }));
          pts.push({ type: "Feature", geometry: { type: "Point", coordinates: [r[3], r[2]] }, properties: { color } }, { type: "Feature", geometry: { type: "Point", coordinates: [r[5], r[4]] }, properties: { color } });
          items.push(item(r, i, color));
        });
        map.getSource("radio-spots").setData({ type: "FeatureCollection", features: lines });
        map.getSource("radio-spots-pts").setData({ type: "FeatureCollection", features: pts });
        const n = new Set(items.map((x) => x.title)).size;
        bar.readout("<b>" + n.toLocaleString() + "</b>&nbsp;paths&nbsp;·&nbsp;" + d.band + "&nbsp;m");
        ctx.setItems(items, { noun: "spots", empty: "No spots on this band", sorts: [["Newest", (a, b) => b.time - a.time], ["Farthest", (a, b) => b.km - a.km], ["Strongest", (a, b) => b.snr - a.snr]] });
      }
      async function load() {
        const band = s.band; clearTimeout(s.retryT);
        bar.readout("<b>…</b>&nbsp;" + band + "&nbsp;m");
        let d = null, why = "";
        try { d = await ctx.getJSON("/api/radio/spots?band=" + band); if (!d || !Array.isArray(d.spots) || !d.spots.length) { why = "empty"; d = null; } }
        catch (e) { why = "failed"; }
        if (!ctx.isOn() || band !== s.band) return;
        if (d) { s.fails = 0; s.good[band] = d; s.data = d; draw(); ctx.notice(""); return; }
        // failed or empty: the last good spots of this band stay on screen, and the same question is asked again soon
        s.fails++;
        if (s.data) draw(); else { bar.readout("--"); clearMap(); }
        if (s.fails <= QUICK_TRIES) {
          ctx.notice((why === "empty" ? "No spots yet" : "Radio spots unavailable") + (s.data ? ", showing the last ones" : "") + ", trying again in 30 s");
          s.retryT = setTimeout(load, RETRY_MS);
        } else ctx.notice(why === "empty" ? "No spots on this band right now" : "Radio spots unavailable right now");
      }
      load(); s.refresh = setInterval(() => { draw(); s.fails = 0; load(); }, 300000);
      s.un = ctx.pointer("radio-spots-hit", (e) => { ctx.openItem(String(e.features[0].properties.i)); });
    },
    off(ctx) { clearInterval(ctx.state.refresh); clearTimeout(ctx.state.retryT); if (ctx.state.un) ctx.state.un(); if (ctx.state.bar) ctx.state.bar.remove(); ctx.state.data = null; show(ctx.map, ["radio-spots-hit", "radio-spots-line", "radio-spots-end", "radio-spots-sel"], false); },
  });

  /* ======================================================================================================================
     2. Ionosphere: MUF estimate, total electron content, D-region absorption; the night side shaded
     ====================================================================================================================== */
  const MODES = [
    ["muf", "Usable frequency", [[5, "#2b83ba", 0.75], [12, "#abdda4", 0.75], [20, "#ffffbf", 0.75], [28, "#fdae61", 0.75], [36, "#d7191c", 0.8], [45, "#7f0000", 0.85]], "MHz", (v) => v.toFixed(0)],
    ["tec", "Electron content", [[0, "#30123b", 0.75], [12, "#4662d7", 0.75], [24, "#36aaf9", 0.75], [36, "#1ae4b6", 0.75], [48, "#a4fc3b", 0.75], [64, "#f9ba38", 0.8], [80, "#e8590c", 0.85], [100, "#7a0403", 0.9]], "TECU", (v) => v.toFixed(0)],
    ["drap", "Radio blackout", [[0, "#ffe066", 0], [1, "#ffe066", 0.55], [8, "#f59f00", 0.65], [15, "#e8590c", 0.75], [25, "#c92a2a", 0.85], [35, "#7a1f1f", 0.9]], "MHz", (v) => v.toFixed(0)],
  ];
  // what the three layers mean, in words (the codes stay in the tooltips)
  const MODE_TIPS = { muf: "MUF: the maximum usable frequency, the highest frequency that bounces off the ionosphere for a 3,000 km path. Higher means more bands are open.", tec: "TEC: total electron content, in TEC units. More free electrons mean a denser ionosphere.", drap: "D-RAP: the D-region absorption prediction. The highest frequency that loses 1 dB to a solar flare blackout; radio below it fades out." };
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
      s.grids = {}; s.main = ""; s.flux = "";
      ensure(map, "radio-night", { type: "geojson", data: empty() }, [{ id: "radio-night", type: "fill", paint: { "fill-color": "#0b1d3a", "fill-opacity": 0.18 }, before: ctx.firstSymbol() }]);
      const ras = rasterLayer(ctx, "radio-iono", "Ionosphere: NOAA SWPC", 0.85); s.ras = ras;
      // the raster is added below the night shade: move the shade up again so the dark side stays visible
      if (map.getLayer("radio-night")) map.moveLayer("radio-night", ctx.firstSymbol());
      show(map, ["radio-night"], true);

      const spec = () => MODES.find((m) => m[0] === s.mode);
      const bar = ctx.filters([{ key: "mode", label: "What the map shows", value: s.mode, options: MODES.map((m) => [m[0], m[1], { title: MODE_TIPS[m[0]] }]), onChange: (v) => { s.mode = v; ctx.store.set("radio.iono", v); render(); } }], { readout: true });
      s.bar = bar;
      const put = () => bar.readout([s.main, s.flux].filter(Boolean).join(" · "), "Solar flux: the 10.7 cm solar flux index (higher means a stronger ionosphere). Kp: the planetary geomagnetic activity index, 0 calm to 9 storm.");
      const legendSpec = () => { const sp0 = spec(), st = sp0[2]; return { lo: sp0[4](st[0][0]) + " " + sp0[3], hi: sp0[4](st[st.length - 1][0]) + " " + sp0[3], draw: (cv) => paintLegend(cv, st) }; };
      s.leg = ctx.legend(legendSpec());
      const head = () => { const g = s.grids[s.mode === "drap" ? "drap" : "iono"], t = g && (s.mode === "drap" ? g.valid : g.time); return (s.mode === "drap" ? "Updated " : "Updated ") + (t ? hhmm(t) : ""); };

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
        s.leg.update(legendSpec());
        try { await needed(); } catch (e) { if (ctx.isOn()) ctx.notice("Ionosphere data unavailable"); return; }
        if (!ctx.isOn() || mode !== s.mode) return;
        ctx.notice("");
        const g = s.grids[mode === "drap" ? "drap" : "iono"], v = mode === "drap" ? g.v : g[mode], L = lut(sp0[2], 256), lo = sp0[2][0][0], hi = sp0[2][sp0[2].length - 1][0];
        const cv = document.createElement("canvas"); paintGrid(cv, Object.assign({}, g, { v }), (x) => { const t = Math.round((x - lo) / (hi - lo) * 255); return L[t < 0 ? 0 : t > 255 ? 255 : t]; });
        ras.set(cv);
        s.main = head();
        if (mode === "drap" && !g.v.some((x) => x > 0.5)) s.main += "&nbsp;·&nbsp;<b>no radio blackout</b>";
        put();
      }
      async function flux() {
        try {
          const [f, k] = await Promise.all([ctx.getJSON(SWPC + "/products/summary/10cm-flux.json"), ctx.getJSON(SWPC + "/products/noaa-planetary-k-index.json")]);
          if (!ctx.isOn()) return;
          const last = k[k.length - 1];
          s.flux = "Solar flux&nbsp;<b>" + Math.round(Number(f[0] ? f[0].flux : f.flux)) + "</b>&nbsp;·&nbsp;Kp&nbsp;<b>" + Number(last.Kp != null ? last.Kp : last[1]).toFixed(1) + "</b>"; put();
        } catch (e) { s.flux = ""; }
      }
      s.hover = (e) => {
        if (s.raf) return; s.raf = requestAnimationFrame(() => {
          s.raf = 0; const v = valueAt(e.lngLat.lng, e.lngLat.lat); if (v == null || !ctx.isOn()) return;
          const sp1 = spec(); s.main = "<b>" + (s.mode === "drap" ? v.toFixed(1) : v.toFixed(s.mode === "tec" ? 0 : 1)) + "</b>&nbsp;" + sp1[3] + "&nbsp;·&nbsp;" + fmtLat(e.lngLat.lat) + " " + fmtLon(e.lngLat.lng); put();
        });
      };
      s.leave = () => { if (ctx.isOn()) { s.main = head(); put(); } };
      // a click gives every value the loaded data has for that place (a phone has no hover)
      s.click = (e) => {
        const ii = s.grids.iono, dr = s.grids.drap, lng = e.lngLat.lng, lat = e.lngLat.lat, rows = [];
        if (!ii && !dr) return;
        if (ii) { const at = (k) => sample(Object.assign({}, ii, { v: ii[k] }), lng, lat); rows.push(["Max usable frequency (MUF)", at("muf").toFixed(1) + " MHz"], ["Critical frequency (foF2)", at("fof2").toFixed(1) + " MHz"], ["Electron content (TEC)", at("tec").toFixed(0) + " TECU"]); }
        if (dr) rows.push(["Radio blackout (D-RAP)", sample(dr, lng, lat).toFixed(1) + " MHz"]);
        ctx.detail({ lngLat: [lng, lat], fly: false, title: fmtLat(lat) + " " + fmtLon(lng), sub: head(), rows });
      };
      map.on("mousemove", s.hover); map.getCanvas().addEventListener("mouseleave", s.leave); map.on("click", s.click);
      nightTick(); render(); flux();
      s.t = setInterval(nightTick, 60000);
      s.refresh = setInterval(() => { s.grids = {}; render(); flux(); }, 600000);
    },
    off(ctx) {
      const s = ctx.state; clearInterval(s.t); clearInterval(s.refresh);
      if (s.hover) ctx.map.off("mousemove", s.hover); if (s.leave) ctx.map.getCanvas().removeEventListener("mouseleave", s.leave); if (s.click) ctx.map.off("click", s.click);
      if (s.bar) s.bar.remove(); if (s.leg) s.leg.remove();
      show(ctx.map, ["radio-night"], false); if (s.ras) s.ras.hide();
    },
  });

  /* ======================================================================================================================
     3. Tropospheric ducting: strongest refractivity gradient in the lowest 1.5 km, from NOAA GFS (pipeline/radio/build-duct.mjs)
     ====================================================================================================================== */
  const DUCT_STOPS = [[0, "#ffe066", 0], [78, "#ffe066", 0], [79, "#ffe066", 0.4], [157, "#f59f00", 0.6], [158, "#e03131", 0.7], [260, "#a61e1e", 0.8], [400, "#5c0b0b", 0.9]];
  const MANIFEST = "/data/radio/duct/latest.json";
  const DUCT_REGIONS = [["uk", "UK", [-11, 49, 3, 61]], ["eu", "Europe", [-12, 35, 35, 62]], ["gulf", "Gulf of Mexico", [-100, 17, -75, 32]], ["au", "Australia", [110, -45, 155, -9]], ["jp", "Japan", [125, 28, 148, 46]]];
  /** the strongest gradient of a frame, to tell "no ducting anywhere in this hour" from a map that did not load */
  const ductMax = (f) => { let m = 0; if (f && f.v) for (let i = 0; i < f.v.length; i += 7) if (f.v[i] > m) m = f.v[i]; return m; };
  const ductWord = (v) => (v >= 157 ? "Ducting" : v >= 79 ? "Extended range" : "Normal");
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
      const bar = ctx.filters([{ key: "go", label: "Go to a region", value: "", options: DUCT_REGIONS.map((r) => [r[0], r[1]]),
        onChange: (v) => { const r = DUCT_REGIONS.find((x) => x[0] === v); if (r) map.fitBounds([[r[2][0], r[2][1]], [r[2][2], r[2][3]]], { padding: 30, maxZoom: 6 }); bar.set("go", ""); } }], { readout: true }); s.bar = bar;
      s.leg = ctx.legend({ key: "duct", lo: "Extended range", hi: "Ducting", grad: "linear-gradient(90deg,#f5c34a 50%,#e03131 50%)" });
      const n = man.hours.length;
      const stop = () => { clearInterval(s.timer); s.timer = null; tr.update({ playing: false }); };
      const tr = ctx.transport({
        count: n, nowIndex: 0,
        onScrub: (i) => { stop(); show1(i); }, onStep: (d) => { stop(); show1(s.idx + d); }, onNow: () => { stop(); show1(0); },
        onToggle: () => { if (s.timer) return stop(); tr.update({ playing: true }); s.timer = setInterval(() => show1(s.idx >= n - 1 ? 0 : s.idx + 1), 1200); },
      });
      s.tr = tr;
      let main = "";
      async function show1(i) {
        i = Math.max(0, Math.min(n - 1, i)); s.idx = i;
        const t = new Date(man.times[i]);
        tr.update({ index: i, text: t.toLocaleString("en-US", { weekday: "short", timeZone: "UTC" }) + " " + hhmm(t).replace(" UTC", ""), sub: (i ? "+" + man.hours[i] + " h · " : "") + "UTC" });
        try {
          const f = s.frames[i] || (s.frames[i] = await ductFrame(man.base, man.files[i]));
          if (!ctx.isOn() || i !== s.idx) return;
          const L = lut(DUCT_STOPS, 401), cv = document.createElement("canvas");
          paintGrid(cv, f, (x) => L[Math.max(0, Math.min(400, Math.round(x)))]);
          ras.set(cv); ctx.notice(ductMax(f) < 79 ? "No ducting forecast for this hour" : "");
        } catch (e) { if (ctx.isOn()) ctx.notice("Ducting frame unavailable"); }
      }
      const kind = ductWord;
      s.hover = (e) => {
        if (s.raf) return; s.raf = requestAnimationFrame(() => {
          s.raf = 0; const f = s.frames[s.idx]; if (!f || !ctx.isOn()) return;
          const v = sample(f, e.lngLat.lng, e.lngLat.lat);
          bar.readout("<b>" + Math.round(v) + "</b>&nbsp;N/km&nbsp;·&nbsp;" + kind(v).toLowerCase() + "&nbsp;·&nbsp;" + fmtLat(e.lngLat.lat) + " " + fmtLon(e.lngLat.lng));
        });
      };
      s.leave = () => bar.readout(main);
      s.click = (e) => {
        const f = s.frames[s.idx]; if (!f) return;
        const v = sample(f, e.lngLat.lng, e.lngLat.lat);
        ctx.detail({ lngLat: [e.lngLat.lng, e.lngLat.lat], fly: false, title: fmtLat(e.lngLat.lat) + " " + fmtLon(e.lngLat.lng), sub: "GFS " + hhmm(new Date(man.run)) + " +" + man.hours[s.idx] + " h", rows: [["Refractivity gradient", Math.round(v) + " N/km"], ["Condition", kind(v)]] });
      };
      map.on("mousemove", s.hover); map.getCanvas().addEventListener("mouseleave", s.leave); map.on("click", s.click);
      main = "GFS " + hhmm(new Date(man.run)); bar.readout(main);
      show1(0);
    },
    off(ctx) {
      const s = ctx.state; clearInterval(s.timer);
      if (s.hover) ctx.map.off("mousemove", s.hover); if (s.leave) ctx.map.getCanvas().removeEventListener("mouseleave", s.leave); if (s.click) ctx.map.off("click", s.click);
      if (s.bar) s.bar.remove(); if (s.leg) s.leg.remove(); if (s.tr) s.tr.destroy();
      if (s.ras) s.ras.hide();
    },
  });

  /* ======================================================================================================================
     4. Receivers: SatNOGS ground stations that are online now (KiwiSDR and WebSDR lists may not be reused: see research/radio-sources.md)
     ====================================================================================================================== */
  const RX_BANDS = [["", "All bands"], ["VHF", "VHF", "About 144 MHz"], ["UHF", "UHF", "About 430 MHz"], ["L", "L-band", "About 1.7 GHz"], ["S", "S-band", "About 2.2 GHz"]];
  /** "VHF/UHF/UHF, L" -> ["VHF", "UHF", "L"]: each band once, in the order of the radio spectrum */
  function normBands(txt) {
    const seen = new Set(String(txt || "").split(/[\s,\/;]+/).map((x) => x.toUpperCase()).filter(Boolean));
    return ["HF", "VHF", "UHF", "L", "S", "C", "X", "KU", "KA"].filter((b) => seen.has(b));
  }
  /** the same station listed twice (same name and the same spot to 0.01 degrees): keep the one with the most observations */
  function dedupeStations(rows) {
    const by = new Map();
    (rows || []).forEach((r) => { const k = String(r[1]).trim().toLowerCase() + "|" + Number(r[2]).toFixed(2) + "|" + Number(r[3]).toFixed(2), o = by.get(k); if (!o || Number(r[5]) > Number(o[5])) by.set(k, r); });
    return Array.from(by.values());
  }
  Earthdar.register({
    id: "radio-receivers", cat: "radio", label: "Ground Stations", title: "Satellite Ground Stations (SatNOGS)", kind: "points", help: "Satellite ground stations that are online now (SatNOGS)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      ensure(map, "radio-rx", { type: "geojson", data: empty(), attribution: 'Stations: <a href="https://satnogs.org" target="_blank" rel="noopener">SatNOGS</a> CC BY-SA 4.0' }, [
        { id: "radio-rx", type: "circle", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 4, 6, 8], "circle-color": "#1c7ed6", "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 1.5 } },
      ]);
      show(map, ["radio-rx"], true);
      s.band = ctx.store.get("radio.rxband", ""); if (!RX_BANDS.some((b) => b[0] === s.band)) s.band = "";
      const bar = ctx.filters([{ key: "band", label: "Frequency band the station listens on", value: s.band, options: RX_BANDS.map((b) => [b[0], b[1], b[2] ? { title: b[2] } : undefined]),
        onChange: (v) => { s.band = v; ctx.store.set("radio.rxband", v); draw(); } }], { readout: true }); s.bar = bar; bar.readout("--");
      let d; try { d = await ctx.getJSON("/api/radio/receivers"); } catch (e) { if (ctx.isOn()) { bar.readout("--"); ctx.notice("Ground stations unavailable right now"); } return; }
      if (!ctx.isOn()) return;
      ctx.notice("");
      const all = dedupeStations(d.stations);
      function draw() {
        const list = all.filter((r) => !s.band || normBands(r[4]).includes(s.band));
        map.getSource("radio-rx").setData({ type: "FeatureCollection", features: list.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r[3], r[2]] }, properties: { id: r[0], name: r[1], bands: normBands(r[4]).join(", "), obs: r[5], ok: r[6], seen: r[7] } })) });
        bar.readout("<b>" + list.length + "</b>&nbsp;stations online", "Success rate is the share of this station's observations that returned a usable signal");
        ctx.setItems(list.map((r) => ({
          id: String(r[0]), lngLat: [r[3], r[2]], obs: r[5], badge: r[6] == null ? "--" : r[6] + "%", badgeColor: "#1c7ed6", title: r[1], sub: (normBands(r[4]).join(", ") || "Band unknown") + " · " + Number(r[5]).toLocaleString() + " observations · " + (r[6] == null ? "no" : r[6] + "%") + " success",
          detail: { title: r[1], sub: "SatNOGS station " + r[0], rows: [["Bands", normBands(r[4]).join(", ") || "--"], ["Observations", Number(r[5]).toLocaleString()], ["Success rate", r[6] == null ? "--" : r[6] + "%"], ["Last seen", r[7] ? String(r[7]).replace("T", " ") + " UTC" : "--"]], link: { href: "https://network.satnogs.org/stations/" + encodeURIComponent(r[0]) + "/", label: "SatNOGS" } },
        })), { noun: "stations", empty: "No stations online", sorts: [["Most observations", (a, b) => b.obs - a.obs], ["Name", (a, b) => a.title.localeCompare(b.title)]] });
      }
      draw();
      s.un = ctx.pointer("radio-rx", (e) => { ctx.openItem(String(e.features[0].properties.id)); });
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); if (ctx.state.bar) ctx.state.bar.remove(); show(ctx.map, ["radio-rx"], false); },
  });
  // for tools/w3-ocean-air.test.mjs
  if (typeof module !== "undefined" && module.exports) module.exports = { modeMatch, normBands, dedupeStations, ductMax, ductWord, WINDOWS, MODES };
})();
