/* Forecast model layers from NOAA GFS (public domain): animated Wind particles, Temperature, Pressure (with isobars), Humidity, Cloud cover, Gusts.
   Data: /data/gfs/latest.json -> small PNG frames built by pipeline/build-wind.mjs (scalars or u/v encoded in the PNG's channels).
   Registers: wind (overlay, can sit on top of anything), temp, pressure, humidity, cloudcover, gusts (fields, one at a time).
   All of them share one forecast clock: the first one switched on shows the play/slider, the rest follow it.
   The helpers (manifest, frames, sampling, clock, legend, field(), windLayer(), elevation lookup) are exposed as window.EarthdarGfs
   for js/layers/indices.js, which adds the derived layers (rain, feels like, snow level, storm energy, jet stream, fire weather, stargazing ...). */
(function () {
  "use strict";
  const MANIFEST = "/data/gfs/latest.json";
  const RAD = Math.PI / 180;
  const MAXLAT = 85.0511287798;
  const REDUCED = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const US = /^en-US/i.test(navigator.language || "");
  const ATTR = 'Model: <a href="https://www.nco.ncep.noaa.gov/pmb/products/gfs/" target="_blank" rel="noopener">NOAA GFS</a>';
  // the other forecast models of the Source cell (src/products.js), built by pipeline/build-model.mjs into the same format; a layer's ctx.params.model names one
  const MODELS = {
    ecmwf: { name: "ECMWF", url: "/data/ecmwf/latest.json", attr: '© <a href="https://www.ecmwf.int/" target="_blank" rel="noopener">ECMWF</a>, <a href="https://creativecommons.org/licenses/by/4.0/" target="_blank" rel="noopener">CC BY 4.0</a>' },
    icon: { name: "DWD ICON", url: "/data/icon/latest.json", attr: 'Data: <a href="https://www.dwd.de/" target="_blank" rel="noopener">Deutscher Wetterdienst (DWD)</a>' },
  };

  /* ---------- units ---------- */
  const UNITS = {
    wind: [["ms", "m/s", 1], ["kmh", "km/h", 3.6], ["mph", "mph", 2.2369363], ["kt", "kt", 1.9438445]],
    temp: [["c", "°C"], ["f", "°F"]],
    press: [["hpa", "hPa", 1], ["inhg", "inHg", 0.0295300]],
    alt: [["m", "m", 1], ["ft", "ft", 3.28084]],                    // from metres
    vis: [["km", "km", 0.001], ["mi", "mi", 0.000621371]],          // from metres
    rain: [["mm", "mm", 1], ["in", "in", 0.0393701]],               // from millimetres
    depth: [["cm", "cm", 100], ["in", "in", 39.3701]],              // from metres
  };
  const prefs = { wind: US ? "mph" : "kmh", temp: US ? "f" : "c", press: US ? "inhg" : "hpa", alt: US ? "ft" : "m", vis: US ? "mi" : "km", rain: US ? "in" : "mm", depth: US ? "in" : "cm" };
  let prefsLoaded = false;
  function loadPrefs(store) { if (prefsLoaded) return; prefsLoaded = true; for (const k in prefs) { const v = store.get("gfs." + k, prefs[k]); if (UNITS[k].some((u) => u[0] === v)) prefs[k] = v; } }
  const factor = (key) => UNITS[key].find((u) => u[0] === prefs[key])[2];
  const unitLabel = (key) => UNITS[key].find((u) => u[0] === prefs[key])[1];
  const windFactor = () => factor("wind");
  const windLabel = () => unitLabel("wind");
  const nf = (n, d) => n.toLocaleString(undefined, { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 });
  const fmtTemp = (k) => (prefs.temp === "f" ? ((k - 273.15) * 9 / 5 + 32).toFixed(0) + "°F" : (k - 273.15).toFixed(1) + "°C");
  const fmtC = (c) => (prefs.temp === "f" ? (c * 9 / 5 + 32).toFixed(0) + "°F" : c.toFixed(1) + "°C");        // a Celsius value in the chosen unit
  const fmtPress = (h) => (prefs.press === "inhg" ? (h * 0.0295300).toFixed(2) + " inHg" : h.toFixed(1) + " hPa");
  const fmtSpeed = (ms) => { const f = windFactor(); const v = ms * f; return (v < 10 ? v.toFixed(1) : v.toFixed(0)) + " " + windLabel(); };
  const fmtAlt = (m, step) => { const v = m * factor("alt"), s = step || (prefs.alt === "ft" ? 10 : 10); return nf(Math.round(v / s) * s) + " " + unitLabel("alt"); };
  const fmtVis = (m) => {
    if (prefs.vis === "mi") { const v = m * 0.000621371; return (v >= 10 ? nf(Math.round(v)) : v >= 1 ? nf(v, 1) : nf(v, 2)) + " mi"; }
    return m >= 10000 ? nf(Math.round(m / 1000)) + " km" : m >= 1000 ? nf(m / 1000, 1) + " km" : nf(Math.round(m / 10) * 10) + " m";
  };
  const sig = (v) => (v === 0 ? "0" : v >= 10 ? nf(Math.round(v)) : v >= 1 ? nf(v, 1) : v >= 0.1 ? nf(v, 2) : nf(v, 3));
  const fmtRain = (mm) => sig(mm * factor("rain")) + " " + unitLabel("rain");
  const fmtDepth = (m) => { const v = m * factor("depth"); return (v >= 10 ? nf(Math.round(v)) : nf(v, 1)) + " " + unitLabel("depth"); };
  const bus = new Set();   // called when a unit changes
  const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

  /* ---------- manifest and frames ---------- */
  // one manifest per data set: NOAA GFS by default; other forecast sets in the same format (CAMS air quality and pollen, /data/airfc/...) pass their own url
  const mans = new Map();
  function manifest(url) {
    url = url || MANIFEST;
    let e = mans.get(url);
    if (!e || Date.now() - e.at > 30 * 60000) {
      e = { at: Date.now(), p: null }; mans.set(url, e);
      e.p = fetch(url, { cache: "no-cache" }).then((r) => { if (!r.ok) throw new Error("manifest " + r.status); return r.json(); }).catch((err) => { mans.delete(url); throw err; });
    }
    return e.p;
  }
  /** Frame of product `prod` to show at clock index `ci`: products with their own hours list (3 h totals, snow depth every 12 h, the static terrain)
      use the newest frame at or before the clock time (the first one when the clock is earlier). Returns an index into that product's files. */
  function frameFor(man, prod, ci) {
    const P = man.products[prod];
    if (!P) return 0;
    if (P.static) return 0;
    if (!P.hours) return Math.max(0, Math.min(P.files.length - 1, ci));
    const t = man.hours[ci]; let k = 0;
    for (let i = 0; i < P.hours.length; i++) if (P.hours[i] <= t) k = i;
    return k;
  }
  /** The manifest a layer draws from: the model chosen in its product's Source cell (ctx.params.model) when its data is there and holds what the layer needs
      (need(man) -> bool); otherwise NOAA GFS (or the layer's own def.manifest), without a word. Returns { man, attr } (attr: the credit of the data in use). */
  async function pickManifest(ctx, def, need) {
    const m = MODELS[ctx.params && ctx.params.model];
    if (m && !def.manifest) { try { const man = await manifest(m.url); if (need(man)) return { man, attr: m.attr, model: m.name }; } catch (e) { /* no such data (yet): GFS */ } }
    return { man: await manifest(def.manifest), attr: def.attr, model: def.manifest ? "" : "GFS" };
  }
  const frameCache = new Map();
  let cacheBytes = 0;
  function getFrame(man, prod, idx) {
    const key = man.base + prod + "/" + idx;   // the base holds the model and the run: GFS and ECMWF runs can have the same id
    if (frameCache.has(key)) { const v = frameCache.get(key); frameCache.delete(key); frameCache.set(key, v); return v.p; }
    const e = { p: null, bytes: 0 };
    e.p = decodeFrame(man, prod, idx).then((g) => { e.bytes = g.d.byteLength; cacheBytes += e.bytes; return g; });
    frameCache.set(key, e); e.p.catch(() => frameCache.delete(key));
    // keep the decoded frames under about 110 MB, oldest first (a frame is 1 to 3 MB)
    while (cacheBytes > 110e6 && frameCache.size > 1) { const k = frameCache.keys().next().value, old = frameCache.get(k); cacheBytes -= old.bytes; frameCache.delete(k); }
    return e.p;
  }
  async function decodeFrame(man, prod, idx) {
    const P = man.products[prod];
    const r = await fetch(new URL(man.base + P.files[idx], location.href));
    if (!r.ok) throw new Error("frame " + r.status);
    const bmp = await createImageBitmap(await r.blob(), { colorSpaceConversion: "none", premultiplyAlpha: "none" });
    const w = bmp.width, h = bmp.height, cv = document.createElement("canvas");
    cv.width = w; cv.height = h;
    const c2 = cv.getContext("2d", { willReadFrequently: true });
    c2.drawImage(bmp, 0, 0); if (bmp.close) bmp.close();
    const px = c2.getImageData(0, 0, w, h).data, n = w * h;
    let comps, d;
    if (P.enc === "ch8") {
      comps = P.comps.length; d = new Float32Array(n * comps);
      P.comps.forEach((c, k) => {
        const lut = new Float32Array(256), pw = c.pow || 1;
        for (let q = 0; q < 256; q++) lut[q] = c.range[0] + (c.range[1] - c.range[0]) * (pw === 1 ? q / 255 : Math.pow(q / 255, pw));
        for (let i = 0; i < n; i++) d[i * comps + k] = lut[px[i * 4 + k]];
      });
    } else {
      const lo = P.range[0], span = P.range[1] - P.range[0];
      comps = P.enc === "uv8" ? 2 : 1; d = new Float32Array(n * comps);
      if (P.enc === "uv8") for (let i = 0; i < n; i++) { d[i * 2] = lo + px[i * 4] / 255 * span; d[i * 2 + 1] = lo + px[i * 4 + 1] / 255 * span; }
      else if (P.enc === "u8") for (let i = 0; i < n; i++) d[i] = lo + px[i * 4] / 255 * span;
      else for (let i = 0; i < n; i++) d[i] = lo + (px[i * 4] * 256 + px[i * 4 + 1]) * P.quantum;
    }
    return { nx: w, ny: h, c: comps, d, dlon: 360 / w, dlat: 180 / (h - 1) };
  }
  /** Bilinear sample at lon/lat (degrees; longitude wraps). Writes into out[0..c-1]. */
  function sample(g, lon, lat, out) {
    const sx = (((lon % 360) + 360) % 360) / g.dlon, i0f = Math.floor(sx), fx = sx - i0f;
    const i0 = i0f % g.nx, i1 = (i0 + 1) % g.nx;
    let sy = (90 - lat) / g.dlat; if (sy < 0) sy = 0; if (sy > g.ny - 1) sy = g.ny - 1;
    let j0 = Math.floor(sy); if (j0 > g.ny - 2) j0 = g.ny - 2;
    const fy = sy - j0, c = g.c, d = g.d, a = (j0 * g.nx + i0) * c, b = (j0 * g.nx + i1) * c, e = ((j0 + 1) * g.nx + i0) * c, f = ((j0 + 1) * g.nx + i1) * c;
    for (let k = 0; k < c; k++) out[k] = (d[a + k] * (1 - fx) + d[b + k] * fx) * (1 - fy) + (d[e + k] * (1 - fx) + d[f + k] * fx) * fy;
    return out;
  }

  /* ---------- terrain height at a clicked point: AWS Terrarium DEM tile (zoom 10, about 150 m pixels) against the model's own terrain ---------- */
  const DEM_Z = 10, demTiles = new Map();
  function demTile(tx, ty) {
    const key = tx + "/" + ty;
    if (!demTiles.has(key)) {
      const p = fetch("https://s3.amazonaws.com/elevation-tiles-prod/terrarium/" + DEM_Z + "/" + tx + "/" + ty + ".png", { mode: "cors" })
        .then((r) => { if (!r.ok) throw new Error("dem " + r.status); return r.blob(); })
        .then((b) => createImageBitmap(b, { colorSpaceConversion: "none", premultiplyAlpha: "none" }))
        .then((bmp) => { const cv = document.createElement("canvas"); cv.width = cv.height = 256; const g = cv.getContext("2d", { willReadFrequently: true }); g.drawImage(bmp, 0, 0); if (bmp.close) bmp.close(); return g.getImageData(0, 0, 256, 256).data; });
      p.catch(() => demTiles.delete(key));
      demTiles.set(key, p);
      while (demTiles.size > 10) demTiles.delete(demTiles.keys().next().value);
    }
    return demTiles.get(key);
  }
  /** Ground height in m at a point (Terrarium: h = R*256 + G + B/256 - 32768; bilinear between the four nearest pixels). null when the tile cannot be loaded. */
  async function demHeight(lon, lat) {
    try {
      const n = 1 << DEM_Z, s = Math.sin(Math.max(-MAXLAT, Math.min(MAXLAT, lat)) * RAD);
      const x = (((lon + 180) / 360) % 1 + 1) % 1 * n, y = (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * n;
      const tx = Math.floor(x), ty = Math.floor(y), px = await demTile(tx, ty);
      const u = (x - tx) * 256 - 0.5, v = (y - ty) * 256 - 0.5, i0 = Math.floor(u), j0 = Math.floor(v), fx = u - i0, fy = v - j0;
      const at = (i, j) => { i = Math.max(0, Math.min(255, i)); j = Math.max(0, Math.min(255, j)); const o = (j * 256 + i) * 4; return px[o] * 256 + px[o + 1] + px[o + 2] / 256 - 32768; };
      return (at(i0, j0) * (1 - fx) + at(i0 + 1, j0) * fx) * (1 - fy) + (at(i0, j0 + 1) * (1 - fx) + at(i0 + 1, j0 + 1) * fx) * fy;
    } catch (e) { return null; }
  }
  const LAPSE = 0.0065;   // K per m
  /** Real ground height of a point against the height of the model grid there. Returns { h (m), hg (m, model terrain), dT (K to add to a model temperature, 6.5 K/km), tK (model 2 m temperature, K) } or null. */
  async function elevInfo(man, ll, ci) {
    let om = man;
    if (!man.products.orog) { try { om = await manifest(); } catch (e) { return null; } if (!om.products.orog) return null; }   // a model without terrain height: the GFS one is close enough for the 6.5 K/km correction
    const [h, og] = await Promise.all([demHeight(ll.lng, ll.lat), getFrame(om, "orog", 0)]);
    if (h == null) return null;
    const hg = sample(og, ll.lng, ll.lat, [0])[0];
    let tK = null;
    try { if (man.products.temp) tK = sample(await getFrame(man, "temp", frameFor(man, "temp", ci)), ll.lng, ll.lat, [0])[0]; } catch (e) { /* no temperature */ }
    const hh = Math.max(h, 0);
    return { h: hh, hg, dT: -LAPSE * (hh - hg), tK };
  }
  /** The popup lines about the point's real height and the air temperature there. */
  function elevLines(ex) {
    if (!ex) return "";
    let s = "<br>Your point " + fmtAlt(ex.h, 1) + " (model terrain " + fmtAlt(ex.hg, 1) + ")";
    if (ex.tK != null) s += "<br>Air there ≈ " + fmtC(ex.tK - 273.15 + ex.dT);
    return s;
  }

  /* ---------- colors ---------- */
  /** stops: [[value, r, g, b, a?]] -> Uint32Array(n) of ABGR over [first value, last value]; pow > 1 spaces the entries like value = lo + span * t^pow (used for squared 8-bit scales). */
  function lutFrom(stops, n, pow) {
    const lo = stops[0][0], hi = stops[stops.length - 1][0], out = new Uint32Array(n), b8 = new Uint8Array(out.buffer), p = pow || 1;
    let s = 0;
    for (let i = 0; i < n; i++) {
      const v = lo + (hi - lo) * Math.pow(i / (n - 1), p);
      while (s < stops.length - 2 && v > stops[s + 1][0]) s++;
      const a = stops[s], b = stops[s + 1], t = Math.max(0, Math.min(1, (v - a[0]) / (b[0] - a[0] || 1)));
      for (let k = 0; k < 3; k++) b8[i * 4 + k] = Math.round(a[1 + k] + (b[1 + k] - a[1 + k]) * t);
      const aa = a[4] == null ? 255 : a[4], ab = b[4] == null ? 255 : b[4];
      b8[i * 4 + 3] = Math.round(aa + (ab - aa) * t);
    }
    return out;
  }
  // black -> green, readable on a pale blue map
  const WIND_STOPS = [[0, 30, 36, 33], [3, 20, 70, 48], [7, 8, 104, 58], [12, 14, 140, 66], [18, 24, 176, 78], [25, 40, 206, 88], [32, 110, 226, 64]];
  const RAMPS = {
    temp: [[-40, 94, 44, 140], [-25, 52, 70, 186], [-10, 60, 142, 222], [0, 150, 216, 236], [8, 128, 212, 150], [16, 206, 232, 96], [24, 252, 204, 56], [32, 242, 126, 44], [40, 204, 44, 44], [50, 124, 12, 44]],
    pressure: [[960, 92, 44, 140], [985, 62, 104, 204], [1000, 112, 182, 232], [1013, 236, 242, 246], [1026, 250, 216, 152], [1040, 226, 132, 72], [1060, 162, 52, 42]],
    humidity: [[0, 196, 160, 110], [30, 226, 206, 152], [50, 192, 226, 172], [70, 104, 192, 152], [90, 44, 134, 172], [100, 22, 72, 152]],
    cloud: [[0, 255, 255, 255, 0], [15, 238, 242, 248, 70], [45, 214, 222, 234, 150], [75, 170, 182, 204, 195], [100, 128, 142, 168, 225]],
    gust: [[0, 240, 246, 235, 0], [8, 204, 232, 156, 120], [14, 250, 222, 84, 190], [20, 246, 152, 52, 220], [28, 222, 62, 52, 235], [38, 152, 22, 112, 245], [50, 82, 12, 82, 250]],
  };

  /* ---------- the shared forecast clock ---------- */
  const clock = { man: null, idx: 0, members: [], playing: false, timer: null, token: 0, model: "" };
  function nearestIdx(man) {
    const now = Date.now(); let best = 0;
    man.times.forEach((t, i) => { if (Date.parse(t) <= now + 90 * 60000) best = i; });
    return best;
  }
  /** the forecast hour against the clock on the wall: "now", "in 6 h", "in 2 d" (the +N h of the model run is in the popup) */
  function relNow(i) {
    const h = Math.round((Date.parse(clock.man.times[i]) - Date.now()) / 3600000), k = Math.abs(h);
    if (k < 2) return "now";
    const t = k < 48 ? k + " h" : Math.round(k / 24) + " d";
    return h > 0 ? "in " + t : t + " ago";
  }
  const fmtValid = (i) => new Date(clock.man.times[i]).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
  /** a member whose data set is not the one driving the clock: its own frame at the clock's time (the newest at or before it, else the first) */
  function localIdx(man, i) {
    const cm = clock.man; if (!cm || cm === man || cm.runId === man.runId && cm.base === man.base) return i;
    const t = Date.parse(cm.times[i]); let k = 0;
    man.times.forEach((x, j) => { if (Date.parse(x) <= t) k = j; });
    return k;
  }
  async function go(i) {
    const n = clock.man.hours.length; clock.idx = Math.max(0, Math.min(n - 1, i)); const tok = ++clock.token;
    clock.members.forEach((m) => m.sync());
    await Promise.all(clock.members.map((m) => m.show(clock.idx, tok).catch((e) => console.error(m.id, e))));
  }
  function stop() { clock.playing = false; clearTimeout(clock.timer); clock.members.forEach((m) => m.sync()); }
  function play() {
    if (clock.playing) return stop();
    clock.playing = true; clock.members.forEach((m) => m.sync());
    const step = async () => { if (!clock.playing) return; await go((clock.idx + 1) % clock.man.hours.length); if (clock.playing) clock.timer = setTimeout(step, 650); };
    step();
  }
  async function onMapClick(e) {
    const map = Earthdar.map;
    if (map.queryRenderedFeatures(e.point).some((f) => f.source !== "openmaptiles" && !/^gfs-/.test(f.source))) return;   // another layer's point was hit
    const members = clock.members.slice(), idx = clock.idx;
    const parts = (await Promise.all(members.map((m) => Promise.resolve().then(() => m.popup(e.lngLat)).catch((err) => { console.error(m.id, err); return ""; })))).filter(Boolean);
    if (!parts.length || !members[0]) return;
    const cfg = Earthdar.page, weatherMap = cfg.cat === "weather" || cfg.layers.concat(cfg.extras || []).includes("forecast");
    const valid = fmtValid(idx) + " · " + (clock.model ? clock.model + " " : "") + "+" + clock.man.hours[idx] + " h after the run";
    // a weather map: the values join the place forecast (core adds them to its panel). Any other map: a key / value detail with the selected-place frame.
    if (weatherMap) return members[0].ctx.popup(e.lngLat, parts.join('<div style="height:6px"></div>') + '<div class="m" style="margin-top:6px">' + Earthdar.esc(valid) + "</div>");
    const text = (html) => { const d = document.createElement("div"); d.innerHTML = html.replace(/<br\s*\/?>/gi, " · "); return d.textContent; };
    const rows = parts.map((h) => { const m = /<b[^>]*>([\s\S]*?)<\/b>([\s\S]*)$/.exec(h); return m ? [text(m[1]).trim(), text(m[2]).trim()] : ["Forecast", text(h).trim()]; });
    rows.push(["Valid", valid]);
    const lat = e.lngLat.lat, lng = e.lngLat.lng;
    members[0].ctx.detail({ lngLat: e.lngLat, fly: false, title: Math.abs(lat).toFixed(2) + (lat >= 0 ? "° N" : "° S") + ", " + Math.abs(lng).toFixed(2) + (lng >= 0 ? "° E" : "° W"), rows });
  }
  function join(ctx, man, m, model) {
    m.ctx = ctx; m.id = ctx.id;
    if (!clock.members.length) { clock.model = model || ""; clock.man = man; const first = !clock.opened && m.openAt ? m.openAt(man, nearestIdx(man)) : null; clock.opened = true; clock.idx = first == null ? nearestIdx(man) : first; clock.token++; Earthdar.map.on("click", onMapClick); }
    const tr = ctx.transport({
      count: clock.man.hours.length, nowIndex: nearestIdx(clock.man),
      onScrub: (i) => { stop(); go(i); }, onToggle: play, onStep: (d) => { stop(); go(clock.idx + d); }, onNow: () => { stop(); go(nearestIdx(clock.man)); },
    });
    m.sync = () => tr.update({ index: clock.idx, playing: clock.playing, text: fmtValid(clock.idx), sub: clock.man.hours[clock.idx] != null ? relNow(clock.idx) + (clock.model ? " · " + clock.model : "") : "" });
    m.tr = tr;
    clock.members.push(m); m.sync();
  }
  function leave(m) {
    const i = clock.members.indexOf(m); if (i < 0) return;
    clock.members.splice(i, 1);
    if (!clock.members.length) { stop(); Earthdar.map.off("click", onMapClick); }
    if (m.tr) { m.tr.destroy(); m.tr = null; }
  }

  // the attribution line comes from a source; wind particles and image rasters are not map sources, so each layer adds an empty one that carries the credit
  function addAttr(map, id, attr) {
    map.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: attr || ATTR });
    map.addLayer({ id, type: "line", source: id });
  }
  function dropAttr(map, id) { if (map.getLayer(id)) map.removeLayer(id); if (map.getSource(id)) map.removeSource(id); }

  /* ---------- the legend (ctx.legend): a color bar with the low and high value; the unit is the legend's unit button ---------- */
  /** Step the unit of family `key` (wind, temp, press ...) to the next one, remember it, and redraw every legend. */
  function cycleUnit(ctx, key) {
    const list = UNITS[key], i = list.findIndex((u) => u[0] === prefs[key]);
    prefs[key] = list[(i + 1) % list.length][0]; ctx.store.set("gfs." + key, prefs[key]); bus.forEach((f) => f());
  }
  /** spec(): { stops, text(v), unit, pow?, extra?: { stops, label } } is called again whenever units change; extra adds a second, shorter bar (rain and snow share one legend).
      unitKey: the unit family the unit button cycles (a unit with no family is written after the high value instead). */
  function legend(ctx, spec, unitKey) {
    const bar = (c, stops, pow, x0, w) => {
      const g = c.getContext("2d"), lut = lutFrom(stops, w, pow), b8 = new Uint8Array(lut.buffer);
      for (let x = 0; x < w; x++) { g.fillStyle = "rgba(" + b8[x * 4] + "," + b8[x * 4 + 1] + "," + b8[x * 4 + 2] + "," + b8[x * 4 + 3] / 255 + ")"; g.fillRect(x0 + x, 0, 1, c.height); }
    };
    const view = () => {
      const s = spec(), btn = !!(unitKey && s.unit), tail = s.unit && !btn ? (s.unit === "%" ? "%" : " " + s.unit) : "";
      return { lo: (s.extra ? "Rain " : "") + s.text(s.stops[0][0]), hi: s.text(s.stops[s.stops.length - 1][0]) + tail + (s.extra ? " · " + s.extra.label.charAt(0).toUpperCase() + s.extra.label.slice(1) : ""),   // rain and snow: "Rain 0 [rain bar][snow bar] 3.1 · Snow"
        unit: btn ? s.unit : "", onUnit: btn ? () => cycleUnit(ctx, unitKey) : null,   // (these two sat inside the comment above: no legend had its unit button)
        draw: (c) => { const g = c.getContext("2d"); g.fillStyle = "#eaf6ff"; g.fillRect(0, 0, c.width, c.height); if (s.extra) { bar(c, s.stops, s.pow, 0, 100); bar(c, s.extra.stops, s.pow, 104, 46); } else bar(c, s.stops, s.pow, 0, c.width); } };
    };
    const h = ctx.legend(view());
    const paint = () => h.update(view());
    bus.add(paint);
    return () => { bus.delete(paint); h.remove(); };
  }

  /* ---------- Wind particles (wind at 10 m, jet stream at 250 hPa) ---------- */
  function windLayer(def) {
    Earthdar.register({
      id: def.id, cat: def.cat || "weather", label: def.label, kind: "overlay", help: def.help,
      async on(ctx) {
        loadPrefs(ctx.store);
        let man, attr, model; try { ({ man, attr, model } = await pickManifest(ctx, def, (m) => !!m.products[def.prod])); } catch (e) { ctx.notice("Forecast data is not available right now"); return; }
        if (!ctx.isOn() || ctx.state.dead) return;
        if (!man.products[def.prod]) { ctx.notice("This layer needs the newer forecast data"); return; }
        const map = ctx.map, s = ctx.state, vmax = def.vmax;
        const stopsLut = lutFrom(def.stops, 64);
        const css = []; for (let i = 0; i < 64; i++) { const b = new Uint8Array(stopsLut.buffer, i * 4, 4); css.push("rgb(" + b[0] + "," + b[1] + "," + b[2] + ")"); }
        const NB = 10, bucketOf = (sp) => Math.min(NB - 1, Math.floor(sp / (vmax / NB)));
        const bucketColor = (b) => css[Math.min(63, Math.round((b + 0.5) / NB * 63))];

        // overlay canvas, just above the map's own canvas
        const cv = document.createElement("canvas");
        cv.setAttribute("aria-hidden", "true"); cv.dataset.layer = ctx.id;   // data-layer: the Layers panel fades this canvas with its layer (js/fader.js)
        cv.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none";
        map.getCanvasContainer().insertBefore(cv, map.getCanvas().nextSibling);
        const g2 = cv.getContext("2d");
        let cw = 0, ch = 0, dpr = 1, grid = null, raf = 0, last = 0, moved = true, n = 0;
        let lon, lat, age, xs, ys, segs, seg, bk;
        const uv = [0, 0];
        // how many particles: fewer on a globe, where they fill a disc instead of the whole rectangle
        const wantN = () => Math.round(Math.max(5000, Math.min(8000, cw * ch / 95)) * (globe ? 0.62 : 1));
        function resize() {
          const c = map.getContainer(); cw = c.clientWidth; ch = c.clientHeight; dpr = Math.min(window.devicePixelRatio || 1, 2);
          cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); g2.setTransform(dpr, 0, 0, dpr, 0, 0);
          globe = Earthdar.isGlobe();
          const want = wantN();
          if (want !== n) { n = want; lon = new Float64Array(n); lat = new Float64Array(n); age = new Int16Array(n); xs = new Float32Array(n); ys = new Float32Array(n); segs = new Float32Array(n * 4); bk = new Uint8Array(n); view(); for (let i = 0; i < n; i++) spawn(i, true); }
          moved = true;
        }
        // view <-> pixels. Flat map with no tilt or rotation: plain Web Mercator arithmetic (fast). Otherwise (tilted, rotated, or drawn as a globe) ask the map;
        // on a globe a point on the far side of the Earth is not drawn, and the pixels per degree depend on the latitude (the globe is scaled to match Mercator at the center latitude).
        let ws = 512, clng = 0, cym = 0, simple = true, globe = false, clat = 0;
        const mercY = (la) => 0.5 - Math.log(Math.tan(Math.PI / 4 + la * RAD / 2)) / (2 * Math.PI);
        function view() {
          const c = map.getCenter(); ws = 512 * Math.pow(2, map.getZoom()); clng = c.lng; clat = Math.max(-MAXLAT, Math.min(MAXLAT, c.lat)); cym = mercY(clat) * ws;
          globe = Earthdar.isGlobe(); simple = !globe && map.getPitch() === 0 && map.getBearing() === 0;
        }
        const ll = { lng: 0, lat: 0 };
        /** pixel position of a point; false when it cannot be seen (far side of the globe) */
        function project(lo, la, out) {
          if (simple) { out[0] = cw / 2 + (lo - clng) / 360 * ws; out[1] = ch / 2 + mercY(la) * ws - cym; return true; }
          if (globe) { ll.lng = lo; ll.lat = la; if (map.transform.isLocationOccluded(ll)) return false; }
          const p = map.project([lo, la]); out[0] = p.x; out[1] = p.y; return true;
        }
        /** the point under a pixel; false when the pixel is not on the Earth (sky around a globe) */
        function unproject(px, py, out) {
          if (simple) { out[0] = clng + (px - cw / 2) / 360 * ws; const y = (cym + py - ch / 2) / ws; out[1] = (Math.atan(Math.sinh(Math.PI * (1 - 2 * y)))) / RAD; return true; }
          const p = map.unproject([px, py]); out[0] = p.lng; out[1] = p.lat;
          if (!globe) return true;
          ll.lng = p.lng; ll.lat = p.lat;
          if (map.transform.isLocationOccluded(ll)) return false;
          const q = map.project([p.lng, p.lat]); return Math.abs(q.x - px) < 2 && Math.abs(q.y - py) < 2;   // a pixel off the globe lands on the limb: not the same pixel
        }
        const tmp = [0, 0];
        function spawn(i) {
          for (let k = 0; k < 10; k++) { if (unproject(Math.random() * cw, Math.random() * ch, tmp)) break; if (k === 9) { tmp[0] = clng; tmp[1] = clat; } }
          lon[i] = tmp[0]; lat[i] = Math.max(-MAXLAT, Math.min(MAXLAT, tmp[1])); age[i] = 40 + Math.floor(Math.random() * 90);
          if (project(lon[i], lat[i], tmp)) { xs[i] = tmp[0]; ys[i] = tmp[1]; } else { xs[i] = -99; ys[i] = -99; }
        }
        const K = def.speedK;   // pixels per frame for 1 m/s
        function frame(t) {
          raf = requestAnimationFrame(frame);
          if (t - last < 30 || !grid) return; last = t;
          const wasGlobe = globe; view();
          if (globe !== wasGlobe) { resize(); }
          if (moved) {
            moved = false; g2.clearRect(0, 0, cw, ch);
            for (let i = 0; i < n; i++) { if (!project(lon[i], lat[i], tmp) || tmp[0] < -20 || tmp[0] > cw + 20 || tmp[1] < -20 || tmp[1] > ch + 20) spawn(i); else { xs[i] = tmp[0]; ys[i] = tmp[1]; } }
          } else { g2.globalCompositeOperation = "destination-out"; g2.fillStyle = "rgba(0,0,0,0.065)"; g2.fillRect(0, 0, cw, ch); g2.globalCompositeOperation = "source-over"; }
          const ppd = ws / 360, cc = Math.cos(clat * RAD); seg = 0;
          for (let i = 0; i < n; i++) {
            if (--age[i] <= 0) { spawn(i); continue; }
            sample(grid, lon[i], lat[i], uv);
            const sp = Math.hypot(uv[0], uv[1]);
            if (globe) { const c = Math.cos(lat[i] * RAD); lon[i] += uv[0] * K * cc / (ppd * Math.max(0.1, c)); lat[i] += uv[1] * K * cc / ppd; }
            else { lon[i] += uv[0] * K / ppd; lat[i] += uv[1] * K * Math.cos(lat[i] * RAD) / ppd; }
            if (lat[i] > MAXLAT || lat[i] < -MAXLAT) { spawn(i); continue; }
            if (!project(lon[i], lat[i], tmp)) { spawn(i); continue; }
            const x = tmp[0], y = tmp[1];
            if (x < -20 || x > cw + 20 || y < -20 || y > ch + 20) { spawn(i); continue; }
            const o = seg * 4; segs[o] = xs[i]; segs[o + 1] = ys[i]; segs[o + 2] = x; segs[o + 3] = y; bk[seg++] = bucketOf(sp);
            xs[i] = x; ys[i] = y;
          }
          g2.lineCap = "round";
          for (let b = 0; b < NB; b++) {
            g2.beginPath();
            for (let k = 0; k < seg; k++) if (bk[k] === b) { g2.moveTo(segs[k * 4], segs[k * 4 + 1]); g2.lineTo(segs[k * 4 + 2], segs[k * 4 + 3]); }
            g2.strokeStyle = bucketColor(b); g2.lineWidth = 1.1 + b * 0.09; g2.stroke();
          }
        }
        // reduced motion: a still field of arrows instead
        let arrowTimer = 0;
        function arrows() {
          arrowTimer = 0; if (!grid) return; view(); g2.clearRect(0, 0, cw, ch);
          const gap = 54, o = [0, 0];
          for (let py = gap / 2; py < ch; py += gap) for (let px = gap / 2; px < cw; px += gap) {
            if (!unproject(px, py, o) || Math.abs(o[1]) > MAXLAT) continue;
            sample(grid, o[0], o[1], uv); const sp = Math.hypot(uv[0], uv[1]);
            const len = Math.min(34, 8 + sp * 1.3 * 32 / vmax), ang = Math.atan2(-uv[1], uv[0]), cx = Math.cos(ang) * len / 2, cy = Math.sin(ang) * len / 2;
            g2.strokeStyle = css[Math.min(63, Math.round(sp / vmax * 63))]; g2.lineWidth = 1.6; g2.lineCap = "round";
            g2.beginPath(); g2.moveTo(px - cx, py - cy); g2.lineTo(px + cx, py + cy);
            const hx = Math.cos(ang - 2.6) * 6, hy = Math.sin(ang - 2.6) * 6, kx = Math.cos(ang + 2.6) * 6, ky = Math.sin(ang + 2.6) * 6;
            g2.moveTo(px + cx + hx, py + cy + hy); g2.lineTo(px + cx, py + cy); g2.lineTo(px + cx + kx, py + cy + ky); g2.stroke();
          }
        }
        const later = () => { if (!arrowTimer) arrowTimer = requestAnimationFrame(arrows); };
        const onMove = () => { moved = true; if (REDUCED) later(); };
        const onResize = () => { resize(); if (REDUCED) later(); };
        map.on("move", onMove); map.on("resize", onResize); map.on("earthdar:projection", onResize);
        s.off = () => { cancelAnimationFrame(raf); cancelAnimationFrame(arrowTimer); map.off("move", onMove); map.off("resize", onResize); map.off("earthdar:projection", onResize); cv.remove(); };
        resize();
        if (!REDUCED) raf = requestAnimationFrame(frame);

        // attribution (the particles are not a map source)
        addAttr(map, "gfs-attr-" + def.id, attr);

        const member = {
          async show(i, tok) {
            i = localIdx(man, i);
            const fi = frameFor(man, def.prod, i), g = await getFrame(man, def.prod, fi); if (tok !== clock.token) return;
            grid = g; if (REDUCED) later();
            if (i + 1 < man.hours.length) getFrame(man, def.prod, frameFor(man, def.prod, i + 1)).catch(() => {});
          },
          popup(ll) {
            if (!grid) return "";
            sample(grid, ll.lng, ll.lat, uv); const sp = Math.hypot(uv[0], uv[1]);
            const from = (270 - Math.atan2(uv[1], uv[0]) / RAD + 360) % 360;
            return "<b style=\"padding-right:18px\">" + def.title + "</b><span class=\"m\">" + fmtSpeed(sp) + " from " + COMPASS[Math.round(from / 22.5) % 16] + " (" + Math.round(from) + "°)</span>";
          },
        };
        join(ctx, man, member, model);
        s.un2 = legend(ctx, () => ({ stops: def.stops, text: (v) => String(Math.round(v * windFactor())), unit: windLabel() }), "wind");
        s.member = member;
        await member.show(clock.idx, clock.token);
      },
      off(ctx) {
        const s = ctx.state; s.dead = true;
        if (s.off) s.off(); if (s.un2) s.un2(); if (s.member) leave(s.member);
        dropAttr(ctx.map, "gfs-attr-" + def.id);
      },
    });
  }
  windLayer({ id: "wind", prod: "wind", label: "Wind", title: "Wind", help: "Animated wind at 10 m (NOAA GFS forecast)", stops: WIND_STOPS, vmax: 32, speedK: 0.2 });

  /* ---------- Fields: temperature, pressure, humidity, cloud cover, gusts, and the derived layers of indices.js ---------- */
  const BLANK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=";
  const SZ = 1024;   // the raster is a square in Web Mercator, so latitudes are not stretched
  const mercRow = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / RAD;   // y in 0..1 -> latitude

  /** Column and row tables shared by the painters: for every pixel column the two grid columns and the weight, for every row the grid rows. */
  function tables(g) {
    const xi0 = new Int32Array(SZ), xi1 = new Int32Array(SZ), xf = new Float32Array(SZ);
    for (let x = 0; x < SZ; x++) { const sx = ((((x + 0.5) / SZ * 360 - 180) + 360) % 360) / g.dlon, i0 = Math.floor(sx); xi0[x] = i0 % g.nx; xi1[x] = (i0 + 1) % g.nx; xf[x] = sx - i0; }
    return { xi0, xi1, xf };
  }
  function rowOf(g, y) {
    let sy = (90 - mercRow((y + 0.5) / SZ)) / g.dlat; if (sy < 0) sy = 0; if (sy > g.ny - 1) sy = g.ny - 1;
    let j0 = Math.floor(sy); if (j0 > g.ny - 2) j0 = g.ny - 2;
    return { j0, fy: sy - j0 };
  }
  /** One-component grid -> ramp colors. pow > 1: the lookup axis is squared (value = lo + span * t^pow), which matches the fine low end of the 8-bit squared encodings. */
  function paintField(cv, g, lut, lo, hi, conv, pow) {
    const c2 = cv.getContext("2d"), img = c2.createImageData(SZ, SZ), out = new Uint32Array(img.data.buffer), nl = lut.length - 1;
    const { xi0, xi1, xf } = tables(g);
    const d = g.d, nx = g.nx, k = nl / (hi - lo), ip = pow ? 1 / pow : 0;
    for (let y = 0; y < SZ; y++) {
      const { j0, fy } = rowOf(g, y), r0 = j0 * nx, r1 = r0 + nx, row = y * SZ;
      for (let x = 0; x < SZ; x++) {
        const fx = xf[x], a = xi0[x], b = xi1[x];
        const v = conv((d[r0 + a] * (1 - fx) + d[r0 + b] * fx) * (1 - fy) + (d[r1 + a] * (1 - fx) + d[r1 + b] * fx) * fy);
        let t;
        if (ip) { const u = (v - lo) / (hi - lo); t = u <= 0 ? 0 : Math.round(Math.pow(u, ip) * nl); } else t = Math.round((v - lo) * k);
        if (t < 0) t = 0; else if (t > nl) t = nl;
        out[row + x] = lut[t];
      }
    }
    c2.putImageData(img, 0, 0);
  }
  /** Several components per grid node (rain and its snow fraction, ...). factory(env) is called once per paint and returns fn(vals, x, y) -> ABGR;
      env = { lonX, latY (degrees of every pixel column / row), SZ } so a painter can add its own per-pixel math (stargazing: sun and moon height). */
  function paintMulti(cv, g, factory) {
    const c2 = cv.getContext("2d"), img = c2.createImageData(SZ, SZ), out = new Uint32Array(img.data.buffer);
    const { xi0, xi1, xf } = tables(g);
    const lonX = new Float32Array(SZ), latY = new Float32Array(SZ);
    for (let x = 0; x < SZ; x++) lonX[x] = (x + 0.5) / SZ * 360 - 180;
    for (let y = 0; y < SZ; y++) latY[y] = mercRow((y + 0.5) / SZ);
    const fn = factory({ lonX, latY, SZ }), d = g.d, nx = g.nx, c = g.c, vals = new Float32Array(c);
    for (let y = 0; y < SZ; y++) {
      const { j0, fy } = rowOf(g, y), r0 = j0 * nx, r1 = r0 + nx, row = y * SZ;
      for (let x = 0; x < SZ; x++) {
        const fx = xf[x], a = (r0 + xi0[x]) * c, b = (r0 + xi1[x]) * c, e = (r1 + xi0[x]) * c, f = (r1 + xi1[x]) * c;
        for (let k = 0; k < c; k++) vals[k] = (d[a + k] * (1 - fx) + d[b + k] * fx) * (1 - fy) + (d[e + k] * (1 - fx) + d[f + k] * fx) * fy;
        out[row + x] = fn(vals, x, y);
      }
    }
    c2.putImageData(img, 0, 0);
  }

  /** Contour lines of a one-component grid (marching squares on the grid, the little segments joined into long lines so they can carry labels).
      step: spacing in the grid's units; bold(k, L): heavier line; label(L): text; labeled(k, L): which lines get a label (default: the bold ones). Level L = k * step. */
  function contours(g, step, bold, label, labeled) {
    const d = g.d, nx = g.nx, ny = g.ny, dl = g.dlon, byLevel = new Map();
    const H = (i, j) => (j * nx + (i % nx)) * 2, V = (i, j) => (j * nx + (i % nx)) * 2 + 1;   // ids of cell edges, shared by neighbours
    for (let j = 0; j < ny - 1; j++) for (let i = 0; i < nx; i++) {
      const i1 = (i + 1) % nx, tl = d[j * nx + i], tr = d[j * nx + i1], br = d[(j + 1) * nx + i1], bl = d[(j + 1) * nx + i];
      const mn = Math.min(tl, tr, br, bl), mx = Math.max(tl, tr, br, bl);
      for (let kk = Math.ceil(mn / step); kk * step <= mx; kk++) {
        const L = kk * step;
        const code = (tl >= L ? 8 : 0) | (tr >= L ? 4 : 0) | (br >= L ? 2 : 0) | (bl >= L ? 1 : 0);
        if (code === 0 || code === 15) continue;
        // edge 0 top, 1 right, 2 bottom, 3 left -> [id, x, y]
        const e = (k) => k === 0 ? [H(i, j), i + (L - tl) / (tr - tl), j] : k === 1 ? [V(i + 1, j), i + 1, j + (L - tr) / (br - tr)] : k === 2 ? [H(i, j + 1), i + (L - bl) / (br - bl), j + 1] : [V(i, j), i, j + (L - tl) / (bl - tl)];
        let ps = { 1: [[3, 2]], 2: [[2, 1]], 3: [[3, 1]], 4: [[0, 1]], 6: [[0, 2]], 7: [[3, 0]], 8: [[0, 3]], 9: [[0, 2]], 11: [[0, 1]], 12: [[3, 1]], 13: [[2, 1]], 14: [[3, 2]] }[code];
        if (code === 5 || code === 10) { const hiC = (tl + tr + br + bl) / 4 >= L; ps = (code === 5) === hiC ? [[3, 0], [2, 1]] : [[3, 2], [0, 1]]; }
        let arr = byLevel.get(kk); if (!arr) byLevel.set(kk, (arr = []));
        for (const [a, b] of ps) arr.push([e(a), e(b)]);
      }
    }
    const feats = [];
    byLevel.forEach((segs, kk) => {
      const L = kk * step, ends = new Map(), used = new Uint8Array(segs.length);
      segs.forEach((s, k) => { for (const p of s) { const a = ends.get(p[0]); if (a) a.push(k); else ends.set(p[0], [k]); } });
      const other = (k, id) => (segs[k][0][0] === id ? segs[k][1] : segs[k][0]);
      const next = (id, from) => { const a = ends.get(id); if (!a) return -1; for (const k of a) if (k !== from && !used[k]) return k; return -1; };
      for (let k0 = 0; k0 < segs.length; k0++) {
        if (used[k0]) continue; used[k0] = 1;
        const pts = [segs[k0][0], segs[k0][1]];
        for (let dir = 0; dir < 2; dir++) {
          let tail = dir ? pts[0] : pts[pts.length - 1], from = k0;
          for (;;) {
            const k = next(tail[0], from); if (k < 0) break;
            used[k] = 1; const o = other(k, tail[0]);
            if (dir) pts.unshift(o); else pts.push(o);
            tail = o; from = k;
          }
        }
        // to lon/lat; cut the line where it crosses the 180 degree seam
        let cur = [], prevLon = null;
        const flush = () => { if (cur.length > 1) feats.push({ type: "Feature", properties: { major: bold(kk, L) ? 1 : 0, lab: bold(kk, L) || (labeled && labeled(kk, L)) ? 1 : 0, l: label(L) }, geometry: { type: "LineString", coordinates: cur } }); cur = []; };
        for (const p of pts) {
          let lon = (p[1] * dl) % 360; if (lon > 180) lon -= 360;
          if (prevLon !== null && Math.abs(lon - prevLon) > 180) flush();
          cur.push([+lon.toFixed(2), +(90 - p[2] * g.dlat).toFixed(2)]); prevLon = lon;
        }
        flush();
      }
    });
    return { type: "FeatureCollection", features: feats };
  }

  /** A color-ramped raster layer from one or more PNG products.
      def: { id, cat?, label, help, opacity, kind? ("field"), + the mode fields below, or modes: [ { key, label, ...mode fields } ] (shown as connected tabs) }
      mode fields: prod, ramp [[value, r, g, b, a?]] (in display values), toRamp(raw) -> display value, pow (squared 8-bit axis), popup(v0, extra, vals) -> html, legend() -> spec,
        unitKey, contour { step(), bold(k, L), label(L), toggle, storeKey }, elev (popup needs the clicked point's real height), paint(cv, grid, date) (own painter), title.
      def.extra(ctx, api) -> { update(date), off() }: a hook for layers with their own readout in the bar (stargazing). */
  function field(def) {
    const modes = def.modes ? def.modes.map((m) => Object.assign({}, def, m)) : [def];
    Earthdar.register({
      id: def.id, cat: def.cat || "weather", label: def.label, kind: "field", help: def.help,
      async on(ctx) {
        loadPrefs(ctx.store);
        let man, attr, model; try { ({ man, attr, model } = await pickManifest(ctx, def, (m) => modes.some((x) => m.products[x.prod]))); } catch (e) { ctx.notice("Forecast data is not available right now"); return; }
        if (!ctx.isOn() || ctx.state.dead) return;
        const avail = modes.filter((m) => man.products[m.prod]);
        if (!avail.length) { ctx.notice("This layer needs the newer forecast data"); return; }
        const map = ctx.map, s = ctx.state, srcId = "gfs-" + def.id, linesId = "gfs-lines-" + def.id, labelsId = linesId + "-labels";   // own ids per field: two fields with contour lines can be on at once (Combine layers)
        let mi = Math.max(0, avail.findIndex((m) => m.key === ctx.store.get("gfs.mode." + def.id, avail[0].key)));
        const luts = new Map();
        const lutOf = (m) => { if (!luts.has(m)) luts.set(m, lutFrom(m.ramp, 512, m.pow)); return luts.get(m); };
        const cv = document.createElement("canvas"); cv.width = cv.height = SZ;
        const COORDS = [[-180, MAXLAT], [180, MAXLAT], [180, -MAXLAT], [-180, -MAXLAT]];
        map.addSource(srcId, { type: "image", url: BLANK, coordinates: COORDS });
        addAttr(map, "gfs-attr-" + def.id, attr);
        map.addLayer({ id: srcId, type: "raster", source: srcId, paint: { "raster-opacity": def.opacity, "raster-fade-duration": 0, "raster-resampling": "linear" } }, ctx.firstSymbol());
        s.srcId = srcId;
        let grid = null, validDate = null, extra = null;
        const hasLines = avail.some((m) => m.contour);
        if (hasLines) {
          map.addSource(linesId, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
          map.addLayer({ id: linesId, type: "line", source: linesId, layout: { "line-cap": "round" }, paint: { "line-color": "#000", "line-opacity": 0.55, "line-width": ["case", ["==", ["get", "major"], 1], 1.6, 0.8] } }, ctx.firstSymbol());
          map.addLayer({ id: labelsId, type: "symbol", source: linesId, filter: ["==", ["get", "lab"], 1], layout: { "symbol-placement": "line", "symbol-spacing": 420, "text-field": ["get", "l"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-keep-upright": true }, paint: { "text-color": "#000", "text-halo-color": "rgba(255,255,255,0.85)", "text-halo-width": 1.5 } });
        }
        let linesOn = true;
        const drawLines = () => {
          const m = avail[mi], src = map.getSource(linesId);
          if (!hasLines || !src) return;
          for (const id of [linesId, labelsId]) map.setLayoutProperty(id, "visibility", m.contour && linesOn ? "visible" : "none");
          src.setData(m.contour && linesOn && grid && grid.c === 1 ? contours(grid, m.contour.step(), m.contour.bold, m.contour.label, m.contour.labeled) : { type: "FeatureCollection", features: [] });
        };
        if (hasLines) bus.add(drawLines);
        let lastUrl = null;
        const redraw = () => new Promise((done) => {   // paint the Mercator raster, hand it to the map as an image
          if (!grid) return done();
          const m = avail[mi];
          if (m.paint) m.paint(cv, grid, validDate); else paintField(cv, grid, lutOf(m), m.ramp[0][0], m.ramp[m.ramp.length - 1][0], m.toRamp || ((v) => v), m.pow);
          cv.toBlob((blob) => {
            const src = map.getSource(srcId);
            if (!blob || !src) return done();
            const url = URL.createObjectURL(blob), old = lastUrl; lastUrl = url;
            src.updateImage({ url, coordinates: COORDS });
            if (old) setTimeout(() => URL.revokeObjectURL(old), 3000);
            done();
          });
        });
        const member = {
          openAt: def.openAt,   // (man, nowIdx) -> the hour the page opens on, or null for now (stargazing: tonight)
          async show(i, tok) {
            const m = avail[mi];
            i = localIdx(man, i);
            validDate = new Date(man.times[i]);
            const g = await getFrame(man, m.prod, frameFor(man, m.prod, i)); if (tok !== clock.token) return;
            grid = g; await redraw(); drawLines();
            if (extra) extra.update(validDate);
            if (i + 1 < man.hours.length) getFrame(man, m.prod, frameFor(man, m.prod, i + 1)).catch(() => {});
          },
          async popup(ll) {
            if (!grid) return "";
            const m = avail[mi], vals = sample(grid, ll.lng, ll.lat, new Float32Array(grid.c));
            const ex = m.elev ? await elevInfo(man, ll, localIdx(man, clock.idx)) : null;
            return "<b style=\"padding-right:18px\">" + (m.title || def.label) + "</b><span class=\"m\">" + m.popup(vals[0], ex, vals, ll, validDate) + "</span>";
          },
        };
        join(ctx, man, member, model);
        // the bar: [transport] [mode tabs] [line toggle] and the legend (with the unit button) above it; the line toggle and the legend are rebuilt when the mode changes
        let tail = [], modeTabs = null;
        if (avail.length > 1) {
          modeTabs = ctx.filters([{ key: "mode", label: def.modeLabel || "Show", value: String(mi), options: avail.map((m, k) => [String(k), m.label, m.tip ? { title: m.tip } : undefined]),
            onChange: async (v) => { const k = Number(v); if (k === mi) return; mi = k; ctx.store.set("gfs.mode." + def.id, avail[k].key); grid = null; buildTail(); await member.show(clock.idx, clock.token); } }]);
        }
        function buildTail() {
          tail.forEach((f) => f()); tail = [];
          const m = avail[mi];
          if (m.contour) {
            const key = m.contour.storeKey || "gfs.lines." + def.id + "." + m.key, name = m.contour.toggle || "Contours";
            linesOn = ctx.store.get(key, "1") === "1";
            const f = ctx.filters([{ key: "lines", label: "Show or hide " + name.toLowerCase(), value: linesOn ? "1" : "0", options: [["1", name, m.contour.tip ? { title: m.contour.tip } : undefined]],
              onChange: () => { linesOn = !linesOn; ctx.store.set(key, linesOn ? "1" : "0"); f.set("lines", linesOn ? "1" : "0"); drawLines(); } }]);
            tail.push(() => f.remove());
          }
          tail.push(legend(ctx, () => avail[mi].legend(), m.unitKey));
        }
        buildTail();
        if (def.extra) extra = def.extra(ctx, { map, man, clock, validDate: () => validDate });
        s.member = member;
        s.free = () => { if (lastUrl) URL.revokeObjectURL(lastUrl); if (extra) extra.off(); tail.forEach((f) => f()); tail = []; if (modeTabs) modeTabs.remove(); if (hasLines) bus.delete(drawLines); };
        await member.show(clock.idx, clock.token);
      },
      off(ctx) {
        const s = ctx.state, map = ctx.map; s.dead = true;
        if (s.free) s.free();
        if (s.member) leave(s.member);
        dropAttr(map, "gfs-attr-" + def.id);
        for (const id of [s.srcId, s.srcId && s.srcId.replace(/^gfs-/, "gfs-lines-") + "-labels", s.srcId && s.srcId.replace(/^gfs-/, "gfs-lines-")]) { if (id && map.getLayer(id)) map.removeLayer(id); if (id && map.getSource(id)) map.removeSource(id); }
      },
    });
  }

  const tf = (c) => (prefs.temp === "f" ? Math.round(c * 9 / 5 + 32) : Math.round(c));
  field({
    id: "temp", prod: "temp", label: "Temperature", help: "Air temperature at 2 m (NOAA GFS forecast)", opacity: 0.78, unitKey: "temp", elev: true,
    ramp: RAMPS.temp, toRamp: (k) => k - 273.15,
    popup: (k, ex) => fmtTemp(k) + " (" + (prefs.temp === "f" ? ((k - 273.15)).toFixed(1) + "°C" : ((k - 273.15) * 9 / 5 + 32).toFixed(0) + "°F") + ")" + (ex ? "<br>Your point " + fmtAlt(ex.h, 1) + " (model terrain " + fmtAlt(ex.hg, 1) + ")<br>Air there ≈ " + fmtTemp(k + ex.dT) : ""),
    legend: () => ({ stops: RAMPS.temp, text: (v) => String(tf(v)), unit: prefs.temp === "f" ? "°F" : "°C" }),
  });
  field({
    id: "pressure", prod: "pressure", label: "Pressure", help: "Sea-level pressure and isobars (NOAA GFS forecast)", opacity: 0.7, unitKey: "press",
    contour: { step: () => 4, bold: (k) => k % 5 === 0, toggle: "Isobars", tip: "Lines of equal sea-level pressure; the bold ones are every 20 hPa", storeKey: "gfs.isobars", label: (L) => (prefs.press === "inhg" ? (L * 0.02953).toFixed(2) : String(L)) },
    ramp: RAMPS.pressure, toRamp: (h) => h, popup: (h) => fmtPress(h),
    legend: () => ({ stops: RAMPS.pressure, text: (v) => (prefs.press === "inhg" ? (v * 0.02953).toFixed(1) : String(v)), unit: prefs.press === "inhg" ? "inHg" : "hPa" }),
  });
  field({
    id: "humidity", prod: "humidity", label: "Humidity", help: "Relative humidity at 2 m (NOAA GFS forecast)", opacity: 0.78,
    ramp: RAMPS.humidity, toRamp: (v) => v, popup: (v) => Math.round(v) + "% relative humidity",
    legend: () => ({ stops: RAMPS.humidity, text: String, unit: "%" }),
  });
  field({
    id: "cloudcover", prod: "cloud", label: "Cloud Forecast", help: "Total cloud cover (NOAA GFS forecast)", opacity: 0.95,
    ramp: RAMPS.cloud, toRamp: (v) => v, popup: (v) => Math.round(v) + "% of the sky",
    legend: () => ({ stops: RAMPS.cloud, text: String, unit: "%" }),
  });
  field({
    id: "gusts", prod: "gust", label: "Gusts", help: "Wind gusts at the surface (NOAA GFS forecast)", opacity: 0.85, unitKey: "wind",
    ramp: RAMPS.gust, toRamp: (v) => v, popup: (v) => fmtSpeed(v),
    legend: () => ({ stops: RAMPS.gust, text: (v) => String(Math.round(v * windFactor())), unit: windLabel() }),
  });

  window.EarthdarGfs = {
    field, windLayer, paintMulti, lutFrom, manifest, getFrame, frameFor, sample, elevInfo, elevLines, clock, prefs, loadPrefs, bus, RAMPS, SZ, RAD,
    fmt: { c: fmtC, temp: fmtTemp, speed: fmtSpeed, alt: fmtAlt, vis: fmtVis, rain: fmtRain, depth: fmtDepth, nf, sig },
    unit: { factor, label: unitLabel, windFactor, windLabel, tf },
  };
})();
