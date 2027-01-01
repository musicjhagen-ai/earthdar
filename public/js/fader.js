/* The Layers panel: one button in the map controls (under the Alerts bell). It lists every layer that is on, the top of the pile first, and for each one
     - an opacity slider of its own (100% = the layer as designed),
     - up / down, to choose which layer lies over which,
     - its Source, when the layer has more than one (Auto first),
     - a clock, when two layers have a time bar: the bar at the bottom follows the one you pick;
   under them: "All" (the opacity of every picture and area at once, as before: the default is 75%, so the base map shows through) and "Combine layers"
   (off: choosing a map replaces the one that was on; on: every row of the layer list is a check box and the maps pile up).
   The list, the order and the sources come from Earthdar.stack (core.js). This file draws the panel and does the opacity.

   Opacity, how: map.addLayer and map.setPaintProperty are wrapped, so a layer added later, or a timeline frame switched on, gets its factor too. The value the
   layer asked for is remembered and the shown value is that times the factor; zoom expressions have their output stops scaled.
     pictures and areas (raster, fill, heatmap, fill-extrusion):  "All" x the layer's own slider
     lines, points and labels (line, circle, symbol):             the layer's own slider only, and they are left untouched while it is at 100%
   The base map's layers are never touched. The overlay canvases (wind particles, wave crests) carry data-layer and follow the same factors. */
(function () {
  "use strict";
  const tr = window.t || ((key, en, vars) => (vars ? en.replace(/{(w+)}/g, (m, k) => (k in vars ? vars[k] : m)) : en));   // t() of public/js/i18n.js on translated pages
  const FADE = { raster: ["raster-opacity"], fill: ["fill-opacity"], heatmap: ["heatmap-opacity"], "fill-extrusion": ["fill-extrusion-opacity"] };
  const SOLID = { line: ["line-opacity"], circle: ["circle-opacity", "circle-stroke-opacity"], symbol: ["icon-opacity", "text-opacity"] };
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
    const E = window.Earthdar, map = E.map, S = E.stack, esc = E.esc;
    const isBase = (l) => (window.EarthdarBase && window.EarthdarBase.isBaseLayer ? window.EarthdarBase.isBaseLayer(l) : l.type === "background");
    let f = E.page.ui ? 1 : Number(E.store.get("fade", 0.75));   // the main radar shows its colors at full strength; each layer has its own slider there
    if (!(f >= 0 && f <= 1)) f = 0.75;
    const want = new Map();      // "layer|prop" -> the value the layer asked for
    const touched = new Set();   // "layer|prop" of a line, point or label layer that is shown below its own value
    const rawSet = map.setPaintProperty.bind(map), rawAdd = map.addLayer.bind(map);
    const propsOf = (type) => FADE[type] || SOLID[type];
    const factor = (id, type) => (FADE[type] ? f : 1) * S.factorOf(id);
    const dataType = (id) => { const l = map.getLayer(id); return l && propsOf(l.type) && !isBase({ type: l.type, source: l.source }) ? l.type : null; };

    map.setPaintProperty = function (id, prop, value, opts) {
      const type = dataType(id);
      if (!type || !propsOf(type).includes(prop)) return rawSet(id, prop, value, opts);
      const k = id + "|" + prop, fac = factor(id, type);
      want.set(k, value);
      if (SOLID[type] && fac === 1 && !touched.has(k)) return rawSet(id, prop, value, opts);
      if (SOLID[type]) touched.add(k);
      return rawSet(id, prop, scale(value, fac), opts);
    };
    map.addLayer = function (layer, before) {
      const props = layer && propsOf(layer.type);
      if (props && !isBase(layer)) {
        const fac = factor(layer.id, layer.type), paint = Object.assign({}, layer.paint);
        props.forEach((prop) => {
          const k = layer.id + "|" + prop, v = layer.paint && layer.paint[prop];
          want.set(k, v); touched.delete(k);
          if (SOLID[layer.type] && fac === 1) return;
          if (SOLID[layer.type]) touched.add(k);
          paint[prop] = scale(v, fac);
        });
        layer = Object.assign({}, layer, { paint });
      }
      return rawAdd(layer, before);
    };
    const canvases = () => [...map.getCanvasContainer().querySelectorAll("canvas")].filter((c) => c !== map.getCanvas());
    const fadeCanvases = () => canvases().forEach((c) => { const v = String(Math.round(f * (c.dataset.layer ? S.factorOfLayer(c.dataset.layer) : 1) * 1000) / 1000); if (c.style.opacity !== v) c.style.opacity = v; });
    function apply() {
      let ids = []; try { ids = map.getLayersOrder ? map.getLayersOrder() : map.getStyle().layers.map((l) => l.id); } catch (e) { /* the style is not there yet */ }
      for (const id of ids) {
        const type = dataType(id); if (!type) continue;
        const fac = factor(id, type);
        for (const prop of propsOf(type)) {
          const k = id + "|" + prop;
          if (!want.has(k)) want.set(k, map.getPaintProperty(id, prop));
          if (SOLID[type]) {
            if (fac === 1 && !touched.has(k)) continue;
            if (fac === 1) { touched.delete(k); rawSet(id, prop, want.get(k) == null ? 1 : want.get(k)); continue; }
            touched.add(k);
          }
          try { rawSet(id, prop, scale(want.get(k), fac)); } catch (e) { /* a value this layer type does not take */ }
        }
      }
      fadeCanvases();
    }
    map.on("styledata", fadeCanvases);
    new MutationObserver(fadeCanvases).observe(map.getCanvasContainer(), { childList: true });
    if (map.isStyleLoaded()) apply(); else map.once("load", apply);
    window.addEventListener("earthdar:opacity", apply);

    /* ---------- the panel ---------- */
    const I = {
      btn: '<svg viewBox="0 0 20 20" aria-hidden="true"><g fill="none" stroke="#000" stroke-width="1.6"><path d="M3 6h14M3 10h14M3 14h14"/></g><g fill="#fff" stroke="#000" stroke-width="1.6"><circle cx="7" cy="6" r="2"/><circle cx="13" cy="10" r="2"/><circle cx="8" cy="14" r="2"/></g></svg>',
      up: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 8l4-4 4 4z"/></svg>', down: '<svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 4l4 4 4-4z"/></svg>',
      clock: '<svg viewBox="0 0 12 12" aria-hidden="true"><circle cx="6" cy="6" r="4.5" fill="none" stroke="#000" stroke-width="1.4"/><path d="M6 3.4V6l1.9 1.2" fill="none" stroke="#000" stroke-width="1.4"/></svg>',
    };
    const pct = (v) => Math.round(v * 100) + "%";
    class LayersControl {
      onAdd() {
        const c = (this.el = document.createElement("div"));
        c.className = "maplibregl-ctrl maplibregl-ctrl-group ctrl-fade";
        const label = tr("ui.layer_settings", "Layers: opacity, order, source");
        c.innerHTML = '<button type="button" class="lp-btn" aria-haspopup="true" aria-expanded="false">' + I.btn + '</button><div class="lay-pop" hidden></div>';
        const btn = c.firstChild, pop = c.lastChild;
        btn.title = label; btn.setAttribute("aria-label", label);
        let drag = false;
        const slider = (v, name) => '<div class="lp-op"><input type="range" min="0" max="100" step="5" value="' + Math.round(v * 100) + '" aria-label="' + esc(name) + '" title="' + esc(tr("ui.opacity", "Opacity")) + '"><b>' + pct(v) + "</b></div>";
        const draw = () => {
          if (pop.hidden || drag) return;
          const items = S.items(), clocks = items.filter((it) => it.tl).length > 1;
          pop.innerHTML = '<div class="lp-h"><b>' + esc(tr("chrome.layers", "Layers")) + '</b><button type="button" data-a="reset" title="' + esc(tr("ui.reset_tip", "The order and the opacity as designed")) + '">' + esc(tr("ui.reset", "Reset")) + "</button></div>" +
            items.map((it, i) => '<div class="lp-row" data-k="' + esc(it.key) + '"><div class="lp-top"><span class="lp-name">' + esc(it.label) + "</span>" +
              (clocks && it.tl ? '<button type="button" data-a="clock" aria-pressed="' + it.tlOn + '" title="' + esc(tr("ui.time_follows", "The time bar follows this layer")) + '">' + I.clock + "</button>" : "") +
              '<button type="button" data-a="up" title="' + esc(tr("ui.move_up", "Move up")) + '" aria-label="' + esc(tr("ui.move_up", "Move up")) + '"' + (i === 0 ? " disabled" : "") + ">" + I.up + '</button><button type="button" data-a="down" title="' + esc(tr("ui.move_down", "Move down")) + '" aria-label="' + esc(tr("ui.move_down", "Move down")) + '"' + (i === items.length - 1 ? " disabled" : "") + ">" + I.down + "</button></div>" +
              slider(it.opacity, it.label) +
              (it.sources ? '<label class="lp-src"><span>' + esc(tr("ui.source", "Source")) + '</span><select title="' + esc(it.source === "auto" && it.resolved ? tr("ui.auto_now", "Auto, now {name}", { name: it.resolved }) : tr("ui.source", "Source")) + '">' + it.sources.map((s) => '<option value="' + esc(s.id) + '"' + (s.id === it.source ? " selected" : "") + ' title="' + esc(s.title) + '">' + esc(s.label) + "</option>").join("") + "</select></label>" : "") +
              "</div>").join("") +
            '<div class="lp-row lp-all" data-k=""><div class="lp-top"><span class="lp-name">' + esc(tr("ui.all", "All")) + "</span></div>" + slider(f, tr("ui.data_opacity", "Data opacity")) + "</div>" +
            '<button type="button" class="lp-multi" data-a="multi" aria-pressed="' + S.multi() + '" title="' + esc(tr("ui.combine_tip", "Keep several maps on at once")) + '"><span>' + esc(tr("ui.combine", "Combine layers")) + '</span><i class="ck"></i></button>';
          place();
        };
        // the panel opens to the left of the button and never runs below the map
        const place = () => { pop.style.top = "-1px"; const st = map.getContainer().getBoundingClientRect(), r = pop.getBoundingClientRect(), over = r.bottom - (st.bottom - 8); if (over > 0) pop.style.top = (-1 - Math.min(over, r.top - st.top - 4)) + "px"; };
        const open = (v) => { pop.hidden = !v; btn.setAttribute("aria-expanded", String(v)); if (v) draw(); };
        btn.onclick = (e) => { e.stopPropagation(); open(pop.hidden); };
        pop.onclick = (e) => {
          e.stopPropagation();
          const b = e.target.closest("button[data-a]"); if (!b || b.disabled) return;
          const row = b.closest(".lp-row"), k = row ? row.dataset.k : "", a = b.dataset.a;
          if (a === "up") S.move(k, 1); else if (a === "down") S.move(k, -1); else if (a === "clock") S.focus(k);
          else if (a === "multi") S.setMulti(!S.multi());
          else if (a === "reset") { f = 0.75; E.store.set("fade", f); S.reset(); }
          draw();
        };
        pop.addEventListener("input", (e) => {
          const t = e.target; if (t.type !== "range") return;
          const row = t.closest(".lp-row"), v = Number(t.value) / 100; drag = true;
          t.nextSibling.textContent = pct(v);
          if (row.dataset.k) S.setOpacity(row.dataset.k, v, false); else { f = v; apply(); }
        });
        pop.addEventListener("change", (e) => {
          const t = e.target, row = t.closest(".lp-row"); drag = false;
          if (t.type === "range") { if (row.dataset.k) S.setOpacity(row.dataset.k, Number(t.value) / 100, true); else E.store.set("fade", f); }
          else if (t.tagName === "SELECT") S.setSource(row.dataset.k, t.value);
        });
        window.addEventListener("earthdar:stack", draw);
        window.addEventListener("earthdar:opacity", () => { if (!drag) draw(); });
        document.addEventListener("click", () => { if (!pop.hidden) open(false); });
        document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !pop.hidden) open(false); });
        return c;
      }
      onRemove() { this.el.remove(); }
    }
    // after the Alerts bell when there is one (alerts.js adds it once the site settings load), else after the Base map button
    const t0 = Date.now();
    (function place() {
      if (!document.querySelector(".ctrl-alerts") && Date.now() - t0 < 3000) return setTimeout(place, 100);
      map.addControl(new LayersControl(), "top-right");
    })();
  }
  (function wait() { if (window.Earthdar && window.Earthdar.map && window.Earthdar.store && window.Earthdar.stack) start(); else setTimeout(wait, 20); })();
})();
