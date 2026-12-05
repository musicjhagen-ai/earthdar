/* Data opacity: one button in the map controls (under the Alerts bell) with a slider, so the base map shows through the data. It scales every data
   layer's own opacity (raster, fill, heatmap, fill-extrusion; the base map's layers are left alone) and the overlay canvases (wind particles).
   100% = each layer as designed; the default is 75%; the visitor's choice is kept (Earthdar.store "fade").
   How: map.addLayer and map.setPaintProperty are wrapped, so a layer added later, or a timeline frame switched on, gets the same factor. The value
   the layer asked for is remembered and the shown value is that times the factor; zoom expressions have their output stops scaled. */
(function () {
  "use strict";
  const tr = window.t || ((key, en) => en);
  const PROP = { raster: "raster-opacity", fill: "fill-opacity", heatmap: "heatmap-opacity", "fill-extrusion": "fill-extrusion-opacity" };
  const INTERP = { interpolate: 4, "interpolate-hcl": 4, "interpolate-lab": 4, step: 2 };   // index of the first output in a zoom curve

  function scale(v, f) {
    if (v == null) return f;
    if (typeof v === "number") return Math.round(v * f * 1000) / 1000;
    if (Array.isArray(v) && INTERP[v[0]] !== undefined) {
      const out = v.slice();
      for (let i = INTERP[v[0]]; i < out.length; i += 2) out[i] = scale(out[i], f);
      return out;
    }
    if (Array.isArray(v) && !JSON.stringify(v).includes('["zoom"]')) return ["*", f, v];
    return v;   // a zoom expression of another shape cannot be wrapped: left as it is
  }

  function start() {
    const E = window.Earthdar, map = E.map;
    const isBase = (l) => (window.EarthdarBase && window.EarthdarBase.isBaseLayer ? window.EarthdarBase.isBaseLayer(l) : l.type === "background");
    let f = Number(E.store.get("fade", 0.75));
    if (!(f >= 0 && f <= 1)) f = 0.75;
    const want = new Map();   // "layer|prop" -> the value the layer asked for
    const rawSet = map.setPaintProperty.bind(map), rawAdd = map.addLayer.bind(map);
    const isData = (id) => { const l = map.getLayer(id); return l && PROP[l.type] && !isBase({ type: l.type, source: l.source }); };

    map.setPaintProperty = function (id, prop, value, opts) {
      if (isData(id) && prop === PROP[map.getLayer(id).type]) { want.set(id + "|" + prop, value); return rawSet(id, prop, scale(value, f), opts); }
      return rawSet(id, prop, value, opts);
    };
    map.addLayer = function (layer, before) {
      const prop = layer && PROP[layer.type];
      if (prop && !isBase(layer)) {
        const v = layer.paint && layer.paint[prop];
        want.set(layer.id + "|" + prop, v);
        layer = Object.assign({}, layer, { paint: Object.assign({}, layer.paint, { [prop]: scale(v, f) }) });
      }
      return rawAdd(layer, before);
    };
    const canvases = () => [...map.getCanvasContainer().querySelectorAll("canvas")].filter((c) => c !== map.getCanvas());
    function apply() {
      const style = map.getStyle && map.isStyleLoaded() ? map.getStyle() : null;
      if (style) for (const l of style.layers) {
        const prop = PROP[l.type];
        if (!prop || isBase(l)) continue;
        const k = l.id + "|" + prop;
        if (!want.has(k)) want.set(k, l.paint ? l.paint[prop] : undefined);
        rawSet(l.id, prop, scale(want.get(k), f));
      }
      canvases().forEach((c) => { c.style.opacity = f; });
    }
    map.on("styledata", () => canvases().forEach((c) => { c.style.opacity = f; }));
    new MutationObserver(() => canvases().forEach((c) => { if (c.style.opacity !== String(f)) c.style.opacity = f; })).observe(map.getCanvasContainer(), { childList: true });
    if (map.isStyleLoaded()) apply(); else map.once("load", apply);

    class FadeControl {
      onAdd() {
        const c = (this.el = document.createElement("div"));
        c.className = "maplibregl-ctrl maplibregl-ctrl-group ctrl-fade";
        const label = tr("ui.data_opacity", "Data opacity");
        c.innerHTML = '<button type="button" aria-haspopup="true" aria-expanded="false"><svg viewBox="0 0 20 20" aria-hidden="true"><circle cx="10" cy="10" r="7" fill="none" stroke="#000" stroke-width="1.5"/><path d="M10 3a7 7 0 0 1 0 14z" fill="#000"/></svg></button>' +
          '<div class="fade-pop" hidden><input type="range" min="0" max="100" step="5"><b></b></div>';
        const btn = c.firstChild, pop = c.lastChild, input = pop.firstChild, out = pop.lastChild;
        btn.title = label; btn.setAttribute("aria-label", label); input.setAttribute("aria-label", label);
        const show = () => { input.value = Math.round(f * 100); out.textContent = Math.round(f * 100) + "%"; };
        show();
        btn.onclick = (e) => { e.stopPropagation(); pop.hidden = !pop.hidden; btn.setAttribute("aria-expanded", String(!pop.hidden)); };
        input.oninput = () => { f = Number(input.value) / 100; show(); apply(); };
        input.onchange = () => E.store.set("fade", f);
        pop.onclick = (e) => e.stopPropagation();
        document.addEventListener("click", () => { if (!pop.hidden) { pop.hidden = true; btn.setAttribute("aria-expanded", "false"); } });
        return c;
      }
      onRemove() { this.el.remove(); }
    }
    // after the Alerts bell when there is one (alerts.js adds it once the site settings load), else after the Base map button
    const t0 = Date.now();
    (function place() {
      if (!document.querySelector(".ctrl-alerts") && Date.now() - t0 < 3000) return setTimeout(place, 100);
      map.addControl(new FadeControl(), "top-right");
    })();
  }
  (function wait() { if (window.Earthdar && window.Earthdar.map && window.Earthdar.store) start(); else setTimeout(wait, 20); })();
})();
