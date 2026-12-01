/* Earthdar core: the map (a 3D globe by default, or flat), the layer registry, the layer strip, the dock, and a reusable timeline for animated layers.
   Every map page is static HTML (build-pages.mjs) that carries its own configuration as JSON in <script id="earthdar-page">:
     { slug, title, cat, layers: [ids switched on at open], extras: [ids offered as tabs], view: {center, zoom}, params: {layerId: {...}}, defs: {id: {label, title, region?}} }
   The strip shows this page's layers and extras; a regional one (it has a region) only while you look at or around that region (or while it is on).
   A layer is registered by its own file (js/layers/*.js):
     Earthdar.register({ id, cat, label, title, kind: "field" | "overlay" | "points", help?, on(ctx), off(ctx) })
   "field" layers cover the map (radar, wind, satellite...): only one at a time. Others sit on top, any number.
   ctx gives a layer everything it needs: map, getJSON, notice, esc, store, params, dock (its own control strip), timeline(), popup(), isGlobe(). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const RAD = Math.PI / 180;
  const store = {
    get(k, d) { try { const v = localStorage.getItem("earthdar." + k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("earthdar." + k, v); } catch (e) {} },
  };
  async function getJSON(url) { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.json(); }

  let CFG;
  try { CFG = JSON.parse($("earthdar-page").textContent); } catch (e) { CFG = { slug: "radar", layers: ["radar"], extras: [], view: { center: [-30, 25], zoom: 1.9 }, params: {}, defs: {} }; }
  const defs = {};            // id -> definition (registered by the layer files)
  const order = [];           // registration order
  const on = new Set();       // active layer ids
  const noticeTimers = {};

  /* ---------- the map ---------- */
  let proj = store.get("proj", "globe") === "flat" ? "mercator" : "globe";
  const box = $("map"), W = box.clientWidth || window.innerWidth, H = box.clientHeight || window.innerHeight;
  const startZoom = CFG.view.zoom < 3 ? CFG.view.zoom + Math.log2(Math.max(0.45, Math.min(1.5, Math.min(W, H) / 730))) : CFG.view.zoom;   // a whole-Earth view is scaled to the screen
  const minZ = () => (proj === "globe" ? 0.4 : 1);
  const map = new maplibregl.Map({
    container: "map",
    style: "https://tiles.openfreemap.org/styles/liberty",
    center: CFG.view.center, zoom: Math.max(minZ(), startZoom), minZoom: minZ(), maxZoom: 14,
    attributionControl: { compact: true, customAttribution: 'Provided as is, no warranty. Not for safety-critical use. · <a href="/terms">Terms</a> · <a href="/sources">Sources</a> · <a href="/api" rel="nofollow">API</a>' },
    hash: "view",
  });
  // the style is ready: draw as a globe (or flat), and let the layers start (they do not wait for every background tile)
  let styleReady = false, onStyle = null;
  map.once("style.load", () => { map.setProjection({ type: proj }); styleReady = true; if (onStyle) onStyle(); });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

  // Globe | Flat: one connected pair in the zoom group, remembered
  class ProjControl {
    onAdd() {
      const c = (this.el = document.createElement("div"));
      c.className = "maplibregl-ctrl maplibregl-ctrl-group ctrl-proj";
      const ico = (inner) => '<svg viewBox="0 0 20 20" fill="none" stroke="#000" stroke-width="1.5" aria-hidden="true">' + inner + "</svg>";
      c.innerHTML =
        '<button type="button" data-p="globe" title="Globe" aria-label="Globe">' + ico('<circle cx="10" cy="10" r="7.5"/><ellipse cx="10" cy="10" rx="3.2" ry="7.5"/><path d="M2.5 10h15"/>') + "</button>" +
        '<button type="button" data-p="mercator" title="Flat map" aria-label="Flat map">' + ico('<rect x="2.5" y="4.5" width="15" height="11"/><path d="M2.5 10h15M8 4.5v11M13 4.5v11"/>') + "</button>";
      c.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setProj(b.dataset.p); });
      this.paint();
      return c;
    }
    onRemove() { this.el.remove(); }
    paint() { this.el.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.p === proj))); }
  }
  const projCtl = new ProjControl();
  map.addControl(projCtl, "top-right");
  map.addControl(new maplibregl.GeolocateControl({ trustedOrigin: true }), "top-right");
  function setProj(p) {
    if (p === proj) return;
    proj = p; store.set("proj", p === "globe" ? "globe" : "flat");
    map.setMinZoom(minZ()); if (map.getZoom() < minZ()) map.setZoom(minZ());
    map.setProjection({ type: p }); projCtl.paint();
    map.fire("earthdar:projection", { type: p });
    map.triggerRepaint();
  }
  // true while the map is drawn as a globe (the globe turns into the flat map by itself when you zoom in close)
  const isGlobe = () => (map.transform && typeof map.transform.isGlobeRendering === "boolean" ? map.transform.isGlobeRendering : proj === "globe");

  function notice(key, text) {
    const n = $("notice");
    if (text) noticeTimers[key] = text; else delete noticeTimers[key];
    const all = Object.values(noticeTimers);
    n.hidden = !all.length; n.textContent = all.join(" · ");
  }

  /* ---------- timeline: lazy frames, play/pause, slider, readout ---------- */
  // frames: [{ time (seconds), tiles: [url] | url-fn }], opts: { tileSize, maxzoom, opacity, fmt(time) }
  function timeline(ctx, key, frames, opts) {
    opts = opts || {};
    const made = new Set();
    let idx = 0, timer = null;
    const root = ctx.dock("tl-" + key);
    root.innerHTML =
      '<div class="tabs"><button data-a="prev" aria-label="Earlier frame">&#9664;</button><button data-a="play" aria-label="Play">&#9654;</button><button data-a="next" aria-label="Later frame">&#9654;&#9654;</button></div>' +
      '<input type="range" min="0" max="' + Math.max(0, frames.length - 1) + '" value="0" aria-label="Time">' +
      '<div class="readout">--</div>';
    const range = root.querySelector("input"), label = root.querySelector(".readout"), playBtn = root.querySelector('[data-a="play"]');
    const lid = (i) => key + "-f" + i;
    function ensure(i) {
      if (i < 0 || i >= frames.length || made.has(i)) return;
      made.add(i);
      map.addSource(lid(i), { type: "raster", tiles: frames[i].tiles, tileSize: opts.tileSize || 256, maxzoom: opts.maxzoom || 7, attribution: opts.attribution || "" });
      map.addLayer({ id: lid(i), type: "raster", source: lid(i), paint: { "raster-opacity": 0, "raster-fade-duration": 0, "raster-resampling": opts.resampling || "linear" } }, opts.before === undefined ? firstSymbol() : opts.before);
    }
    function show(i) {
      if (!frames.length) return;
      idx = Math.max(0, Math.min(frames.length - 1, i));
      ensure(idx); ensure(idx + 1);
      range.value = idx;
      made.forEach((k) => { if (map.getLayer(lid(k))) map.setPaintProperty(lid(k), "raster-opacity", k === idx ? (opts.opacity || 0.85) : 0); });
      label.innerHTML = "<b>" + esc((opts.fmt || defaultFmt)(frames[idx].time)) + "</b>" + (frames[idx].label ? "&nbsp;" + esc(frames[idx].label) : "");
    }
    function stop() { clearInterval(timer); timer = null; playBtn.innerHTML = "&#9654;"; playBtn.setAttribute("aria-label", "Play"); }
    function play() {
      if (timer) return stop();
      playBtn.innerHTML = "&#10074;&#10074;"; playBtn.setAttribute("aria-label", "Pause");
      for (let i = 0; i < frames.length; i++) ensure(i);   // the whole loop is fetched only when you press play
      timer = setInterval(() => show(idx >= frames.length - 1 ? 0 : idx + 1), 700);
    }
    root.querySelector('[data-a="prev"]').onclick = () => { stop(); show(idx - 1); };
    root.querySelector('[data-a="next"]').onclick = () => { stop(); show(idx + 1); };
    playBtn.onclick = play;
    range.oninput = () => { stop(); show(Number(range.value)); };
    show(opts.start != null ? opts.start : frames.length - 1);
    return {
      stop, show,
      destroy() {
        stop();
        made.forEach((k) => { if (map.getLayer(lid(k))) map.removeLayer(lid(k)); if (map.getSource(lid(k))) map.removeSource(lid(k)); });
        made.clear(); root.remove();
      },
    };
  }
  function firstSymbol() { const l = map.getStyle().layers.find((x) => x.type === "symbol"); return l && l.id; }
  function defaultFmt(t) { return new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }

  /* ---------- popups ---------- */
  let popup = null;
  function showPopup(lngLat, html, maxWidth) {
    if (popup) popup.remove();
    popup = new maplibregl.Popup({ maxWidth: maxWidth || "270px" }).setLngLat(lngLat).setHTML(html).addTo(map);
    return popup;
  }
  const hand = () => { map.getCanvas().style.cursor = "pointer"; };
  const unhand = () => { map.getCanvas().style.cursor = ""; };
  function pointer(layerId, handler) {
    map.on("click", layerId, handler); map.on("mouseenter", layerId, hand); map.on("mouseleave", layerId, unhand);
    return () => { map.off("click", layerId, handler); map.off("mouseenter", layerId, hand); map.off("mouseleave", layerId, unhand); };
  }

  /* ---------- registry ---------- */
  function makeCtx(id) {
    let row = null;
    const c = {
      id, map, esc, store, getJSON, isOn: () => on.has(id), isGlobe,
      params: (CFG.params && CFG.params[id]) || {},
      notice: (t) => notice(id, t),
      popup: showPopup, pointer, firstSymbol,
      timeline: (key, frames, opts) => timeline(c, id + "-" + key, frames, opts),
      dock(name) {
        if (!row) { row = document.createElement("div"); row.className = "dock-row"; row.dataset.layer = id; $("dock").appendChild(row); }
        const el = document.createElement("div");
        el.className = "dock-part"; el.dataset.name = name;
        row.appendChild(el); syncDock();
        return el;
      },
      clearDock() { if (row) row.remove(); row = null; syncDock(); },
      state: {},
    };
    return c;
  }
  function syncDock() { $("dock").hidden = ![...$("dock").children].some((r) => !r.hidden); }
  // the map's credits and buttons sit above the dock, whatever height it has
  if (window.ResizeObserver) new ResizeObserver(() => { const d = $("dock"); document.documentElement.style.setProperty("--dock-h", (d.hidden ? 0 : d.offsetHeight) + "px"); }).observe($("dock"));
  function register(def) { defs[def.id] = def; order.push(def.id); def.ctx = null; }
  function activate(id) {
    const d = defs[id]; if (!d || on.has(id)) return;
    if (d.kind === "field") order.forEach((o) => { if (defs[o].kind === "field" && on.has(o)) deactivate(o); });
    on.add(id);
    d.ctx = makeCtx(id);
    const fail = (e) => { console.error(id, e); if (d.ctx) d.ctx.notice("This layer failed to load"); };
    try { const r = d.on(d.ctx); if (r && r.catch) r.catch(fail); } catch (e) { fail(e); }
    saveState(); renderStrip(true);
  }
  function deactivate(id) {
    const d = defs[id]; if (!d || !on.has(id)) return;
    try { d.off(d.ctx); } catch (e) { console.error(id, e); }
    d.ctx.notice(""); d.ctx.clearDock(); d.ctx = null; on.delete(id);
    saveState(); renderStrip(true);
  }
  function toggle(id) { on.has(id) ? deactivate(id) : activate(id); }
  // what you switched on is remembered per page (the page's own layers always open on)
  let booting = true;
  function saveState() { if (!booting) store.set("on." + CFG.slug, [...on].filter((id) => CFG.extras.includes(id)).join(",")); }

  /* ---------- the strip: this page's layers and extras; a regional one only near its region ---------- */
  const info = (id) => { const d = defs[id] || {}, c = CFG.defs[id] || {}; return { label: c.label || d.label || id, title: c.title || d.title || c.label || d.label || id, region: c.region || null, help: d.help || "" }; };
  const lonHit = (a0, a1, b0, b1) => [-360, 0, 360].some((k) => a0 + k <= b1 && a1 + k >= b0);
  /** is the view on or around one of the region boxes [w, s, e, n]: they overlap, and the view is not wider than about 4x the region (regions count as at least 6 degrees) */
  function nearRegion(boxes) {
    const b = map.getBounds(), c = map.getCenter(), w = b.getWest(), s = b.getSouth(), n = b.getNorth();
    let e = b.getEast(); if (e < w) e += 360;
    const view = Math.max((e - w) * Math.cos(c.lat * RAD), n - s);
    return boxes.some(([bw, bs, be, bn]) => {
      const size = Math.max((be - bw) * Math.cos(((bs + bn) / 2) * RAD), bn - bs, 6);
      return view <= 4 * size && lonHit(w, e, bw, be) && s <= bn && n >= bs;
    });
  }
  let stripSig = "";
  function renderStrip(force) {
    const nav = $("strip");
    const ids = CFG.layers.concat(CFG.extras).filter((id) => defs[id] && (on.has(id) || !info(id).region || nearRegion(info(id).region)));
    on.forEach((id) => { if (!ids.includes(id)) ids.push(id); });
    const sig = ids.map((id) => id + (on.has(id) ? "1" : "0")).join(",");
    if (sig === stripSig && !force) return;
    stripSig = sig; nav.innerHTML = "";
    ids.forEach((id) => {
      const i = info(id), b = document.createElement("button");
      b.type = "button"; b.textContent = i.label; b.setAttribute("aria-pressed", String(on.has(id)));
      b.title = i.help ? i.title + ": " + i.help : i.title;
      b.onclick = () => toggle(id);
      nav.appendChild(b);
    });
  }

  function reload(id) { if (on.has(id)) { deactivate(id); activate(id); } }
  window.Earthdar = { map, register, activate, deactivate, reload, esc, store, getJSON, notice, page: CFG, isGlobe, RAD };
  window.addEventListener("DOMContentLoaded", boot);
  if (document.readyState !== "loading") setTimeout(boot, 0);
  let booted = false;
  function boot() {
    if (booted) return; booted = true;
    // layers register in their own files, which load after this one; start them once the style is ready
    const start = () => {
      const q = new URLSearchParams(location.search).get("layers");
      if (q) q.split(",").filter((x) => defs[x]).forEach(activate);
      else {
        CFG.layers.forEach(activate);
        store.get("on." + CFG.slug, "").split(",").filter((x) => CFG.extras.includes(x) && defs[x]).forEach(activate);
      }
      booting = false; saveState(); renderStrip(true);
      // regional layers come and go with the view: after every move, and once the map has its real size (first idle)
      map.on("moveend", () => renderStrip(false)); map.on("idle", () => renderStrip(false)); map.on("resize", () => renderStrip(false));
    };
    if (styleReady) start(); else onStyle = start;
    // the (i) starts minimized; Terms, Sources and API live inside it
    const closeAttrib = () => { const at = document.querySelector(".maplibregl-ctrl-attrib"); if (at) { at.classList.remove("maplibregl-compact-show"); at.removeAttribute("open"); } };
    closeAttrib(); map.once("load", closeAttrib); map.once("idle", closeAttrib);
  }
})();
