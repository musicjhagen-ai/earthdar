/* Earthdar nowcast worker: downloads and decodes the radar tiles, finds the motion and moves the rain forward, off the main thread.
   Messages in:  { type: "build", id, params }   (params as in NowcastMath.build)  |  { type: "hindcast", id, params, opts }
   Messages out: { type: "progress", id, p, text } | { type: "done", id, model } | { type: "error", id, message } */
importScripts("/js/nowcast-math.js" + (self.location.search || ""));

async function getBytes(url) {
  const r = await fetch(url);
  if (!r.ok) return null;
  return new Uint8Array(await r.arrayBuffer());
}

self.onmessage = async (e) => {
  const m = e.data;
  try {
    if (m.type === "build") {
      const model = await NowcastMath.build(m.params, { getBytes, progress: (p, text) => self.postMessage({ type: "progress", id: m.id, p, text }) });
      const tr = [model.latest.buffer, model.flow.vx.buffer, model.flow.vy.buffer, model.flow.known.buffer].concat(model.frames.map((f) => f.buffer));
      self.postMessage({ type: "done", id: m.id, model }, tr);
    } else if (m.type === "hindcast") {
      const p = m.params, fields = [];
      for (const f of p.frames) fields.push((await NowcastMath.loadField(p.dom, p.ds || NowcastMath.CFG.ds, f.tpl, p.scheme || NowcastMath.CFG.scheme, getBytes)).data);
      const W = p.dom.nx * 512 / (p.ds || NowcastMath.CFG.ds), H = p.dom.ny * 512 / (p.ds || NowcastMath.CFG.ds);
      const lat = NowcastMath.worldToLngLat(0, (p.dom.y0 + p.dom.ny / 2) * 512, p.dom.z).lat;
      self.postMessage({ type: "done", id: m.id, model: NowcastMath.hindcast(fields, W, H, Object.assign({ z: p.dom.z, lat, ds: p.ds || NowcastMath.CFG.ds }, m.opts || {})) });
    }
  } catch (err) {
    self.postMessage({ type: "error", id: m.id, message: String(err && err.message || err) });
  }
};
