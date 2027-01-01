/* Registers the "wxr://" tile protocol: a radar tile (fetched straight from api.librewxr.net) that has been smoothed in a Web Worker (see radar-smooth-worker.js).
   If the browser cannot do it (no Worker or OffscreenCanvas) or the worker fails, the plain radar tile is used instead. */
(function () {
  "use strict";
  const ok = typeof Worker !== "undefined" && typeof OffscreenCanvas !== "undefined" && typeof createImageBitmap !== "undefined";
  const POOL = Math.max(2, Math.min(4, (navigator.hardwareConcurrency || 4) - 1));
  let workers = null, next = 0, seq = 0;
  const pending = new Map();

  function start() {
    workers = [];
    for (let k = 0; k < POOL; k++) {
      const w = new Worker("/js/radar-smooth-worker.js");
      w.onmessage = (e) => {
        const p = pending.get(e.data.id); if (!p) return; pending.delete(e.data.id);
        e.data.png ? p.res(e.data.png) : p.rej(new Error(e.data.error || "smoothing failed"));
      };
      w.onerror = () => { pending.forEach((p) => p.rej(new Error("worker error"))); pending.clear(); workers = null; };
      workers.push(w);
    }
  }

  async function plain(base, q) {          // the stock picture, colored and lightly blurred by the radar server
    const r = await fetch(base + "/2/1_1.png" + q);
    if (!r.ok) throw new Error(String(r.status));
    return r.arrayBuffer();
  }

  maplibregl.addProtocol("wxr", async (params) => {
    const u = new URL(params.url.slice("wxr://".length));
    if (u.origin !== "https://api.librewxr.net") throw new Error("radar tiles come from LibreWXR only");
    const base = u.origin + u.pathname, q = u.search, look = u.hash.slice(1);   // ...?run=<time>#storm
    if (ok) {
      try {
        if (!workers) start();
        const data = await new Promise((res, rej) => { const id = ++seq; pending.set(id, { res, rej }); workers[next++ % workers.length].postMessage({ id, base, q, look }); });
        return { data };
      } catch (e) { /* fall through to the plain tile */ }
    }
    return { data: await plain(base, q) };
  });
  window.RadarSmooth = { ok };
})();
