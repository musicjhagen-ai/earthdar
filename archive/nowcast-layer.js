/* Next 2 hours (the layer was called "Rain Soon" until 2026-12-07; it is the second view of the Radar row): Earthdar's own short-term rain forecast. It follows how the rain on the radar has been moving over the last 30 minutes and carries it forward, 2 hours ahead in 10 minute steps.
   Click anywhere for the minute-by-minute timeline at that spot: "Rain starts in 14 min", "Rain ends in 25 min" or "Dry for 2 h+".
   The math lives in js/nowcast-math.js, the heavy lifting runs in js/nowcast-worker.js (Web Worker). Radar tiles are the very ones the Radar layer uses (cached in the browser). */
(function () {
  const SRC = (document.currentScript && document.currentScript.src) || "";
  const VQ = SRC.indexOf("?") >= 0 ? SRC.slice(SRC.indexOf("?")) : "";
  const ROOT = SRC ? SRC.replace(/\/js\/layers\/nowcast\.js.*$/, "") : "";
  function loadMath() {
    if (window.NowcastMath) return Promise.resolve();
    return new Promise((ok, no) => { const s = document.createElement("script"); s.src = ROOT + "/js/nowcast-math.js" + VQ; s.onload = ok; s.onerror = () => no(new Error("nowcast-math.js")); document.head.appendChild(s); });
  }
  const STYLE =
    ".ns-head{font:700 1.05rem/1.2 var(--font-head,sans-serif);letter-spacing:.04em;text-transform:uppercase}" +
    ".ns-bars{display:flex;align-items:flex-end;gap:1px;height:48px;margin:8px 0 2px;border-bottom:1px solid #000;width:288px;max-width:100%}" +
    ".ns-bars i{display:block;flex:1 1 0;background:#000;min-height:1px}" +
    ".ns-bars i.dry{opacity:.25}" +
    ".ns-axis{display:flex;justify-content:space-between;width:288px;max-width:100%;font:400 .75rem/1.3 var(--font-mono,monospace)}";
  const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

  Earthdar.register({
    id: "nowcast", cat: "weather", label: "Next 2 Hours", title: "Rain in the Next 2 Hours", kind: "field", help: "Rain forecast for the next 2 hours from the radar; click a spot for its timeline",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      await loadMath();
      if (!ctx.isOn()) return;
      const M = window.NowcastMath, STEPS = M.CFG.horizonMin / M.CFG.stepMin;
      s.on = true; s.buildId = 0; s.idx = 0; s.model = null; s.timer = null;
      const st = document.createElement("style"); st.textContent = STYLE; document.head.appendChild(st); s.style = st;

      /* ----- the timeline bar: slider across Now .. +120 min ----- */
      const tr = ctx.transport({ count: STEPS + 1, nowIndex: 0, onScrub: (i) => { stop(); show(i); }, onToggle: () => play(), onStep: (d) => { stop(); show(s.idx + d); }, onNow: () => { stop(); show(0); } });
      s.tr = tr;
      s.legend = ctx.legend({ key: "rain", lo: "Light", hi: "Heavy", grad: "linear-gradient(90deg,#8fd97a,#4cbb3f 10%,#127a22 26%,#f5e23a 36%,#ff8c00 50%,#e01b12 64%,#a8070b 74%,#f23cc4 86%,#6e0080)" });   // the colors of the Radar layer
      const clock = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

      /* ----- the picture: one image source whose picture is swapped per step; each step is encoded once (PNG blob) when first needed ----- */
      const canvas = document.createElement("canvas"), c2d = canvas.getContext("2d"), lut = M.displayLUT();
      let imgData = null, u32 = null, made = {}, gen = 0;
      function removeImage() {
        if (map.getLayer("nowcast-img")) map.removeLayer("nowcast-img");
        if (map.getSource("nowcast-img")) map.removeSource("nowcast-img");
        if (map.getLayer("nowcast-credit")) map.removeLayer("nowcast-credit");
        if (map.getSource("nowcast-credit")) map.removeSource("nowcast-credit");
        Object.keys(made).forEach((k) => { if (made[k].url) URL.revokeObjectURL(made[k].url); });
        made = {}; gen++;
      }
      function addImage(m) {
        removeImage();
        canvas.width = m.W; canvas.height = m.H; imgData = c2d.createImageData(m.W, m.H); u32 = new Uint32Array(imgData.data.buffer);
        const d = m.dom, nw = M.worldToLngLat(d.x0 * 512, d.y0 * 512, d.z), se = M.worldToLngLat((d.x0 + d.nx) * 512, (d.y0 + d.ny) * 512, d.z);
        m.coords = [[nw.lng, nw.lat], [se.lng, nw.lat], [se.lng, se.lat], [nw.lng, se.lat]];
      }
      // the picture of step i as a blob URL
      function ensure(i) {
        if (i < 0 || i > STEPS || !s.model) return Promise.resolve(null);
        if (made[i]) return made[i].ready;
        const g = gen, rec = made[i] = { url: null, ready: null }, f = s.model.frames[i];
        for (let k = 0; k < f.length; k++) u32[k] = lut[f[k]];
        c2d.putImageData(imgData, 0, 0);
        rec.ready = new Promise((ok) => canvas.toBlob((blob) => { if (g !== gen || !blob) return ok(null); rec.url = URL.createObjectURL(blob); ok(rec.url); }));
        return rec.ready;
      }
      async function show(i) {
        s.idx = Math.max(0, Math.min(STEPS, i));
        const m = s.model; if (!m) return;
        const want = s.idx, g = gen;
        tr.update({ index: want, text: clock(m.builtAt + want * 600000), sub: want ? "+" + want * 10 + " min" : "Now" });
        const url = await ensure(want);
        if (!url || g !== gen || want !== s.idx || !ctx.isOn()) return;
        const src = map.getSource("nowcast-img");
        if (src) src.updateImage({ url, coordinates: m.coords });
        else {
          map.addSource("nowcast-img", { type: "image", url, coordinates: m.coords });   // an image source takes no "attribution" (MapLibre refuses the whole source): the credit rides on the empty source below
          map.addLayer({ id: "nowcast-img", type: "raster", source: "nowcast-img", paint: { "raster-opacity": 0.9, "raster-fade-duration": 0, "raster-resampling": "linear" } }, ctx.firstSymbol());
          if (!map.getSource("nowcast-credit")) {
            map.addSource("nowcast-credit", { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: 'Forecast from weather data via <a href="https://librewxr.net" target="_blank" rel="noopener">LibreWXR (librewxr.net)</a>' });
            map.addLayer({ id: "nowcast-credit", type: "line", source: "nowcast-credit" });
          }
        }
      }
      function stop() { clearInterval(s.timer); s.timer = null; tr.update({ playing: false }); }
      function play() {
        if (s.timer) return stop();
        tr.update({ playing: true });
        s.timer = setInterval(() => show(s.idx >= STEPS ? 0 : s.idx + 1), 600);
      }

      /* ----- building the forecast ----- */
      let worker = null, pending = {};
      function startWorker() {
        try {
          worker = new Worker(ROOT + "/js/nowcast-worker.js" + VQ);
          worker.onmessage = (e) => {
            const m = e.data, p = pending[m.id]; if (!p) return;
            if (m.type === "progress") { p.progress && p.progress(m.p, m.text); return; }
            delete pending[m.id]; if (m.type === "done") p.ok(m.model); else p.no(new Error(m.message));
          };
          worker.onerror = () => { Object.keys(pending).forEach((k) => { pending[k].no(new Error("worker failed")); delete pending[k]; }); worker = null; };
        } catch (e) { worker = null; }
      }
      let msgId = 0;
      function runBuild(params, progress) {
        if (!worker) startWorker();
        if (worker) return new Promise((ok, no) => { const id = ++msgId; pending[id] = { ok, no, progress }; worker.postMessage({ type: "build", id, params }); });
        const getBytes = async (url) => { const r = await fetch(url); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; };
        return M.build(params, { getBytes, progress }); // no worker available: same code on the main thread
      }
      async function frameList() {
        const d = await ctx.getJSON("https://api.librewxr.net/public/weather-maps.json");   // straight from LibreWXR (CORS open), not through our Worker
        const past = (d.radar && d.radar.past) || [];
        return { past, host: d.host };
      }
      function domainFor() {
        const b = map.getBounds();
        return M.planDomain({ west: Math.max(-180, b.getWest()), east: Math.min(180, b.getEast()), north: Math.min(85, b.getNorth()), south: Math.max(-85, b.getSouth()) }, map.getZoom());
      }
      async function rebuild(why) {
        const id = ++s.buildId; ctx.notice("Forecast: loading radar");
        try {
          const list = await frameList(); if (!ctx.isOn() || id !== s.buildId) return;
          const dom = domainFor(); let past = list.past.slice(), model = null;
          for (let attempt = 0; attempt < 3 && past.length >= 3; attempt++) {
            const use = past.slice(-M.CFG.flowFrames);
            const params = { dom, nowSec: Date.now() / 1000, scheme: M.CFG.scheme, ds: M.CFG.ds, frames: use.map((f) => ({ time: f.time, tpl: list.host + f.path + "/512/{z}/{x}/{y}/" + M.CFG.scheme + "/1_1.png" })) };
            model = await runBuild(params, (p, t) => { if (id === s.buildId) ctx.notice("Forecast: " + t.toLowerCase()); });
            if (!ctx.isOn() || id !== s.buildId) return;
            if (model.missing < model.tileCount * 0.5) break; // newest frame not rendered yet upstream: use the one before
            past = past.slice(0, -1);
          }
          if (!model) throw new Error("no radar");
          model.builtAt = Date.now(); s.model = model; s.popupCache = null;
          addImage(model); show(Math.min(s.idx, STEPS));
          (async () => { for (let i = 0; i <= STEPS && s.model === model; i++) { await ensure(i); await new Promise((r) => setTimeout(r, 0)); } })(); // the rest of the steps are encoded in the background so playing is smooth
          ctx.notice(model.missing ? "Forecast: some radar tiles missing" : "");
          if (model.missing) setTimeout(() => { if (ctx.isOn()) ctx.notice(""); }, 5000);
        } catch (e) { console.error("nowcast", e); if (id === s.buildId) ctx.notice("The 2-hour forecast is not available right now"); }
      }

      /* ----- keep it current: rebuild when the view leaves the area we computed, or a newer radar frame appears ----- */
      function inside() {
        const m = s.model; if (!m) return false;
        const plan = domainFor(); if (plan.z !== m.dom.z) return false;
        const b = map.getBounds(), a = M.lngLatToWorld(Math.max(-180, b.getWest()), Math.min(85, b.getNorth()), m.dom.z), c = M.lngLatToWorld(Math.min(180, b.getEast()), Math.max(-85, b.getSouth()), m.dom.z), d = m.dom;
        return a.x >= d.x0 * 512 - 4 && c.x <= (d.x0 + d.nx) * 512 + 4 && a.y >= d.y0 * 512 - 4 && c.y <= (d.y0 + d.ny) * 512 + 4;
      }
      s.moved = () => { clearTimeout(s.mt); s.mt = setTimeout(() => { if (ctx.isOn() && !inside()) rebuild("moved"); }, 700); };
      map.on("moveend", s.moved);
      s.poll = setInterval(async () => {
        try { const l = await frameList(); const m = s.model; if (m && l.past.length && l.past[l.past.length - 1].time > m.times[m.times.length - 1] + 1) rebuild("new frame"); } catch (e) {}
      }, 5 * 60 * 1000);

      /* ----- click: the timeline at one spot ----- */
      function popupHtml(lngLat) {
        const m = s.model, w = M.lngLatToWorld(lngLat.lng, lngLat.lat, m.dom.z);
        const x = (w.x - m.dom.x0 * 512) / m.ds, y = (w.y - m.dom.y0 * 512) / m.ds;
        const head = "<div class='m'>" + lngLat.lat.toFixed(2) + ", " + lngLat.lng.toFixed(2) + "</div>";
        if (x < 0 || y < 0 || x > m.W - 1 || y > m.H - 1) return "<b>Next 2 hours</b>Outside the area computed. Pan the map and click again." + head;
        const live = Object.assign({}, m, { lag: m.lag + (Date.now() - m.builtAt) / 60000 }), series = M.pointSeries(live, x, y), sum = M.summarize(series);
        const N = M.CFG.horizonMin, BAR = 5, nb = N / BAR, bars = [];
        for (let b = 0; b < nb; b++) {
          let r = 0, ch = 0; for (let k = b * BAR; k < b * BAR + BAR; k++) { r = Math.max(r, series.rate[k]); ch = Math.max(ch, series.chance[k]); }
          const wet = ch >= 0.5, h = wet ? Math.max(6, Math.round(100 * Math.min(1, Math.log10(1 + r * 10) / 2))) : 0;
          bars.push("<i class='" + (wet ? "" : "dry") + "' style='height:" + (wet ? h + "%" : "2px") + "' title='" + E("+" + b * BAR + " to +" + (b * BAR + BAR) + " min: " + r.toFixed(r < 1 ? 2 : 1) + " mm/h, " + Math.round(ch * 100) + "% chance") + "'></i>");
        }
        const f = M.flowAt(m.flow, x, y), kmCell = M.kmPerCell(m.dom.z, m.ds, lngLat.lat), speed = Math.hypot(f[0], f[1]) * kmCell * 60;
        const bearing = (Math.atan2(f[0], -f[1]) * 180 / Math.PI + 360) % 360;
        const move = speed < 3 ? "Rain nearby is nearly stationary" : "Rain nearby moves toward " + COMPASS[Math.round(bearing / 22.5) % 16] + " at " + Math.round(speed) + " km/h";
                const conf = "Confidence: good to +30 min, fair to +60, low after" + (sum.minutes != null ? ". Timing &plusmn;" + sum.timing + " min" : "");
        const peak = sum.peak ? "Peak " + (sum.peak < 1 ? sum.peak.toFixed(2) : sum.peak.toFixed(1)) + " mm/h (" + sum.peakWord + ") around +" + sum.peakAt + " min" : (sum.kind === "unknown" ? "" : "No measurable rain in the next 2 h");
        return "<div class='ns-head'>" + E(sum.text) + "</div>" +
          "<div class='m'>" + E(peak) + "</div>" +
          "<div class='ns-bars'>" + bars.join("") + "</div>" +
          "<div class='ns-axis'><span>now</span><span>+30</span><span>+1 h</span><span>+90</span><span>+2 h</span></div>" +
          "<div class='m' style='margin-top:6px'>" + E(move) + "</div>" +
          "<div class='m'>" + conf + "</div>" + head;
      }
      s.click = (e) => {
        if (!s.model) return;
        if (map.queryRenderedFeatures(e.point, { layers: ["quakes", "flights", "events", "gdacs", "storms-pts", "sats", "alerts-fill"].filter((l) => map.getLayer(l)) }).length) return;
        if (s.popup) s.popup.remove();
        s.popup = ctx.popup(e.lngLat, popupHtml(e.lngLat), "330px");
      };
      s.removeImage = removeImage;
      map.on("click", s.click);
      map.getCanvas().style.cursor = "crosshair";

      // tools for testing from the console: Earthdar.nowcast.hindcast() returns the skill table for the area on screen
      Earthdar.nowcast = {
        model: () => s.model,
        pointAt: (lng, lat) => { const m = s.model, w = M.lngLatToWorld(lng, lat, m.dom.z); return M.pointSeries(Object.assign({}, m, { lag: m.lag + (Date.now() - m.builtAt) / 60000 }), (w.x - m.dom.x0 * 512) / m.ds, (w.y - m.dom.y0 * 512) / m.ds); },
        hindcast: async (opts) => {
          const list = await frameList(), dom = s.model ? s.model.dom : domainFor(), past = list.past.slice(0, -1); // the newest frame may not be rendered yet
          const params = { dom, scheme: M.CFG.scheme, ds: M.CFG.ds, frames: past.map((f) => ({ time: f.time, tpl: list.host + f.path + "/512/{z}/{x}/{y}/" + M.CFG.scheme + "/1_1.png" })) };
          if (!worker) startWorker();
          return new Promise((ok, no) => { const id = ++msgId; pending[id] = { ok, no }; worker.postMessage({ type: "hindcast", id, params, opts }); });
        },
      };
      rebuild("start");
    },
    off(ctx) {
      const s = ctx.state, map = ctx.map;
      s.on = false; s.buildId = -1; clearInterval(s.timer); clearInterval(s.poll); clearTimeout(s.mt);
      if (s.moved) map.off("moveend", s.moved);
      if (s.click) map.off("click", s.click);
      if (s.popup) s.popup.remove();
      if (s.removeImage) s.removeImage();
      if (s.tr) s.tr.destroy();
      if (s.legend) s.legend.remove();
      if (s.style) s.style.remove();
      map.getCanvas().style.cursor = "";
      delete Earthdar.nowcast;
    },
  });
})();
