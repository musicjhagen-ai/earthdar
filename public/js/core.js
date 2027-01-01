/* Earthdar core: the map (a 3D globe by default, or flat), the layer registry, and the whole map-page interface.

   THE INTERFACE (one shell for every map page; nothing in a layer file needs to draw its own chrome)
     top bar   brand | page title | Maps | search                       (template)
     left      #layers   the layer list: one row per PRODUCT (Radar, Satellite, Warnings ...; see PRODUCTS below), then one collapsed Extras row with the
                         rest as check boxes. Active = green. A phone shows one chip (bottom bar, names the active product) that opens the list upward.
                         Hidden when the page has one row.
     bottom    #legend   the color bar, a unit button, the view tabs of a product (Visible | Infrared ...) and its Source cell (a menu: Auto first)
     right     map controls, one connected column: + - | Globe Flat | Locate | Base map (basemaps.js adds the last one)
     right     #panel    ONE side panel (a bottom sheet on a phone): place forecast, item list, item detail. Esc = back, then close.
     bottom    #bar      ONE bar: timeline (Play, step, scrubber, time + age, Now) and/or the filter tabs of a live feed
     bottom    #legend   directly above the bar, bottom-right: color bar + a unit button that cycles units
   Every map page is static HTML (build-pages.mjs) that carries its configuration as JSON in <script id="earthdar-page">:
     { slug, title, cat, layers: [ids switched on at open], extras: [ids offered in the list], view: {center, zoom}, params: {layerId: {...}}, defs: {id: {label, title, region?}} }
   and its products in <script id="earthdar-products"> (src/products.js, pageProducts): the layer list is built from those; without them, from layers and extras.
   A regional layer (it has a region) is offered only while you look at or around that region (or while it is on).
   Clicking a weather map (cat "weather", or a page that lists the "forecast" layer) opens the place forecast in the panel: there is no forecast layer to switch on.

   A LAYER is registered by its own file (js/layers/*.js):
     Earthdar.register({ id, cat, label, title, kind: "field" | "overlay" | "points", help?, on(ctx), off(ctx) })
   "field" layers cover the map (radar, satellite, one temperature map ...): only one at a time. Others sit on top, any number.

   THE LAYER-FACING API (ctx, given to on(ctx) and off(ctx))
     ctx.map, ctx.esc(s), ctx.store.get/set(k, v), ctx.getJSON(url), ctx.params, ctx.state (yours), ctx.isOn(), ctx.isGlobe(), ctx.notice(text) (a short message over the map; "" clears)
     ctx.pointer(layerId, handler)         map click + hand cursor on a map layer; returns an unsubscribe function. Clicks on it never open the place forecast.
     ctx.timeline(key, frames, opts)       raster frames: frames [{ time (s), tiles: [url], label? }], opts { tileSize, maxzoom, opacity, start (index of "now"), fmt(time), attribution, before }.
                                           Draws the bottom timeline bar (Play, step, scrubber, time + age, Now), keys Space / Left / Right / Home. Returns { show(i), stop(), destroy() }.
     ctx.transport({ count, nowIndex, onScrub(i), onToggle(), onStep(d), onNow(), label? })
                                           the same bar for a layer that draws its own frames (wind fields, nowcast). Returns { update({ index, playing, text, sub }), destroy() }.
     ctx.range({ min, max, step?, value: [from, to], fmt(v), sub?(from, to), label?, from?, to?, all?, onChange([from, to], final) })
                                           a two-handle range slider (a date range, a year range) in the time area of the bar, for a history map that has no timeline: the green part is what
                                           is shown. fmt(v) = the text of one end ("1998"); sub(from, to) = the small line under the two ends; label = the tooltip of the bar; from / to = the tooltips
                                           of the two handles; all = the text of the reset button (default "All", which puts the range back to min - max). onChange runs while a handle moves
                                           (final = false) and when it is let go (final = true): keep the first cheap (a map filter), do the slow work (the list) on the second.
                                           Returns { el, set([from, to], silent?), get(), destroy() }.
     ctx.legend({ key?, lo, hi, grad | draw(canvas) | gibs, unit, onUnit() })
                                           the color bar above the bar. grad = CSS gradient; draw(canvas) paints your own (150 x 12); lo / hi = the end labels; gibs = the name of a NASA GIBS
                                           colormap ("GHRSST_Sea_Surface_Temperature"): the core fetches it and draws its bar with the end values and units. unit = the label of the unit button
                                           (it keeps its case; click calls onUnit(), then update({ unit })). A legend with the same key on two layers is drawn once. Returns { update(spec), remove() }.
     ctx.filters([{ key, label, options: [[value, text, { color, title }?], ...], value, multi?, phone?, onChange }], { readout: true })
                                           the filter tabs of a live feed in the bottom bar: one connected group per entry (label = the tooltip). A group calls onChange(value, all);
                                           multi = every option is a toggle (value = an array, onChange(value, isOn, all)); option.color = a small square of the data color in front of the word;
                                           option.title = its tooltip; phone: false hides the group on a phone (the bar there is one row that scrolls sideways).
                                           With readout a text cell follows. Returns { set(key, value), get(key), readout(html, title?), remove() }.
     ctx.setItems(items, { noun, label?, sorts: [[name, compare]], empty, onOpen(item), quiet? })
                                           this layer's items as a LIST in the panel. Every layer has its own list: with more than one layer on, the core shows them in one list with a section
                                           per layer (label = the section name, default the layer's name); sort tabs are shared by name. A re-sent list keeps the scroll position. A List tab is added to the bar.
                                           quiet = a list that never opens the panel by itself and is dropped again while it is empty (the storm warnings that are on by default on the radar pages).
                                           item = { id (unique on the page), lngLat, badge, badgeColor, badgeText? (default: black or white by contrast), title, sub, detail }; detail = an object or a function(item)
                                           called when the item opens (it may draw its own map state).
     ctx.openItem(id, { move? })           opens an item of any list in the panel (the map moves to it unless move is false); returns false when no list has it.
     ctx.showList()                        shows the list again (true), false when there is none.
     ctx.detail({ lngLat, key?, title, sub, rows: [[label, value]], body (html), node, render(el), first, link: { href, label }, track, fly, onClose(), onBack() })
                                           one thing in the panel. body / node / render(el) = rich content under the rows (first: above them): a picture, a chart, a long text.
                                           The same key (or track: true with the same title) shown again updates the panel in place (scroll kept, the map not moved): for things that move or load.
                                           A selected-item frame is drawn on the map (hidden on the far side of the globe). onClose runs when the panel closes or goes back to the list; onBack, when set, is the back cell.
     ctx.panel.open({ title, body (html) | node, footer (html), onBack(), onClose(), list, lngLat, fly })   your own panel content; list: true = the back cell goes to the list.
     ctx.panel.close(), ctx.panel.isOpen(), ctx.panel.key() (the key of the detail shown now, or null)
     ctx.mark(lngLat) / ctx.unmark()       the selected-item frame alone.
     ctx.popup(lngLat, html)               LEGACY: the html (first <b>..</b> = the title) goes into the panel. On weather maps a layer's value (wind speed ...) is added to the place forecast.
     ctx.dock(name)                        LEGACY: a bare element in the bottom bar. By name: "tl*" the timeline area, "legend" / "units" the legend area (a "units" row of tabs becomes one cycling
                                           button), anything else the filter area. New code uses the calls above.
   Window API: Earthdar.map, .register, .activate, .deactivate, .reload, .esc, .store, .getJSON, .notice, .page, .isGlobe, .openMenu(anchor, items, pick, side) (a small list menu, used by basemaps.js). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const RAD = Math.PI / 180;
  // tr(key, English, {vars}): the text in the page's language (public/js/i18n.js and /i18n/<lang>.js are on translated pages only; the English text is the fallback)
  const tr = window.t || ((key, en, vars) => (vars ? en.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : en));
  const T_ = tr;   // the same words where `tr` is the time bar (timeline())
  const LOCALE = window.t ? window.t.locale : undefined;   // the language of a translated page, for numbers and dates (undefined: the browser's own)
  const store = {
    get(k, d) { try { const v = localStorage.getItem("earthdar." + k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("earthdar." + k, v); } catch (e) {} },
  };
  async function getJSON(url) { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.json(); }
  const phone = () => window.matchMedia("(max-width: 640px)").matches;

  // icons: square, solid, 20 px
  const ico = (d) => '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + d + '"/></svg>';
  const I = window.EdIcons = {
    play: ico("M6 3.5v13l11-6.5z"), pause: ico("M5 3.5h4v13H5zM11 3.5h4v13h-4z"),
    prev: ico("M4 3.5h2v13H4zM17 3.5v13L7 10z"), next: ico("M14 3.5h2v13h-2zM3 3.5v13l10-6.5z"),
  };

  let CFG;
  try { CFG = JSON.parse($("earthdar-page").textContent); } catch (e) { CFG = { slug: "radar", cat: "weather", layers: ["radar"], extras: [], view: { center: [-30, 25], zoom: 1.9 }, params: {}, defs: {} }; }
  const defs = {}, order = [], on = new Set(), noticeTimers = {};

  /* ---------- the map ---------- */
  let proj = store.get("proj", CFG.proj === "flat" ? "flat" : "globe") === "flat" ? "mercator" : "globe";   // a page may open flat (CFG.proj) until the visitor has picked
  const box = $("map"), W = box.clientWidth || window.innerWidth, H = box.clientHeight || window.innerHeight;
  // a whole-Earth view is scaled to the free part of the screen (the bottom bar takes about 70 px)
  // on an upright phone a globe view opens as wide as the screen (2026-12-21): a small ball in a black window wasted most of it
  const wide = W < 641 && H > W ? Math.log2(1.06 * W * Math.PI * Math.cos(CFG.view.center[1] * Math.PI / 180) / 512) : -9;
  const startZoom = CFG.view.zoom < 3 ? Math.max(wide, CFG.view.zoom + Math.log2(Math.max(0.45, Math.min(1.7, Math.min(W, H - 70) / 740)))) : CFG.view.zoom < 5 ? CFG.view.zoom + Math.log2(Math.max(0.3, Math.min(1, W / 1000))) : CFG.view.zoom;   // a country or region view (3 to 5) is also scaled down on a narrow screen
  const minZ = () => (proj === "globe" ? 0.4 : 1);
  window.EARTHDAR_LINK_VIEW = /view=/.test(location.hash);   // the visitor's link carried a place on the map; read here, because the map writes its own #view= as soon as it starts
  // view.near (the radar; Joe, 2027-01-01): the page opens on the visitor's own area, where the rain and the warnings can be read, and not on the whole globe. The place comes from
  // /api/geo?near=1 (the nearest town, no permission asked), or is the place the visitor chose last (earthdar.radar.place). A link that carries a place, or a visitor who moved the map, comes first.
  const nearZoom = CFG.view.near || 0, okGeo = (g) => !!g && Number.isFinite(g.lat) && Number.isFinite(g.lon) && Math.abs(g.lat) <= 85;
  let near = null;
  if (nearZoom && !window.EARTHDAR_LINK_VIEW) try { near = JSON.parse(store.get("radar.place", "null")) || JSON.parse(sessionStorage.getItem("earthdar-near")); } catch (e) { near = null; }
  if (!okGeo(near)) near = null;
  const map = new maplibregl.Map({
    container: "map", style: "https://tiles.openfreemap.org/styles/liberty",
    center: near ? [near.lon, near.lat] : CFG.view.center, zoom: near ? nearZoom : Math.max(minZ(), startZoom), minZoom: minZ(), maxZoom: 14,
    attributionControl: { compact: true, customAttribution: esc(tr("ui.attribution", "Provided as is, no warranty. Not for safety-critical use.")) + ' · <a href="/terms">' + esc(tr("chrome.terms", "Terms")) + '</a> · <a href="/privacy">' + esc(tr("chrome.privacy", "Privacy")) + '</a> · <a href="/sources">' + esc(tr("chrome.sources", "Sources")) + '</a> · <a href="/api" rel="nofollow">' + esc(tr("chrome.api", "API")) + "</a>" },
    hash: "view",
  });
  if (nearZoom && !near && !window.EARTHDAR_LINK_VIEW) {
    let moved = false; map.on("movestart", (e) => { if (e.originalEvent) moved = true; });
    getJSON("/api/geo?near=1").then((g) => {
      if (!okGeo(g)) return;
      near = { lat: g.lat, lon: g.lon, cc: g.cc, name: g.place || "" };
      try { sessionStorage.setItem("earthdar-near", JSON.stringify(near)); } catch (e) { /* private window */ }
      if (!moved) map.jumpTo({ center: [g.lon, g.lat], zoom: nearZoom });
      window.dispatchEvent(new CustomEvent("earthdar:near"));
    }).catch(() => {});   // unknown: the globe stays
  }
  let styleReady = false, onStyle = null;
  // space is black with real stars behind the map (js/stars.js): the only "sky" is MapLibre's thin atmosphere glow at the edge of the globe (it fades out by zoom 7); no sky or fog colors
  map.once("style.load", () => { map.setProjection({ type: proj }); map.setSky({ "atmosphere-blend": ["interpolate", ["linear"], ["zoom"], 0, 1, 5, 1, 7, 0] }); styleReady = true; if (onStyle) onStyle(); });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

  class ProjControl {
    onAdd() {
      const c = (this.el = document.createElement("div"));
      c.className = "maplibregl-ctrl maplibregl-ctrl-group ctrl-proj";
      const ic = (inner) => '<svg viewBox="0 0 20 20" fill="none" stroke="#000" stroke-width="1.5" aria-hidden="true">' + inner + "</svg>";
      c.innerHTML =
        '<button type="button" data-p="globe" title="' + esc(tr("ui.globe", "Globe")) + '" aria-label="' + esc(tr("ui.globe", "Globe")) + '">' + ic('<circle cx="10" cy="10" r="7.5"/><ellipse cx="10" cy="10" rx="3.2" ry="7.5"/><path d="M2.5 10h15"/>') + "</button>" +
        '<button type="button" data-p="mercator" title="' + esc(tr("ui.flat_map", "Flat map")) + '" aria-label="' + esc(tr("ui.flat_map", "Flat map")) + '">' + ic('<rect x="2.5" y="4.5" width="15" height="11"/><path d="M2.5 10h15M8 4.5v11M13 4.5v11"/>') + "</button>";
      c.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setProj(b.dataset.p); });
      this.paint(); return c;
    }
    onRemove() { this.el.remove(); }
    paint() { this.el.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.p === proj))); }
  }
  const projCtl = new ProjControl();
  map.addControl(projCtl, "top-right");
  // My location: a weather map stops where the weather around you can be read, about 170 km across on a phone (it went in to the street, zoom 14, until 2027-01-01)
  const geoCtl = new maplibregl.GeolocateControl({ trustedOrigin: true, fitBoundsOptions: { maxZoom: CFG.view.near || (CFG.cat === "weather" ? 7.2 : 11) } });
  map.addControl(geoCtl, "top-right");
  function setProj(p) {
    if (p === proj) return;
    proj = p; store.set("proj", p === "globe" ? "globe" : "flat");
    map.setMinZoom(minZ()); if (map.getZoom() < minZ()) map.setZoom(minZ());
    map.setProjection({ type: p }); projCtl.paint(); map.fire("earthdar:projection", { type: p }); map.triggerRepaint();
  }
  const isGlobe = () => (map.transform && typeof map.transform.isGlobeRendering === "boolean" ? map.transform.isGlobeRendering : proj === "globe");

  function notice(key, text) {
    const n = $("notice");
    if (text) noticeTimers[key] = text; else delete noticeTimers[key];
    const all = Object.values(noticeTimers);
    n.hidden = !all.length; n.textContent = all.join(" · ");
  }

  /* ---------- the page furniture (static in templates/map.html) ---------- */
  const stage = document.querySelector(".stage");
  const slot = { time: stage.querySelector(".slot-time"), ctl: stage.querySelector(".slot-ctl"), chip: stage.querySelector(".slot-chip") };
  const legendEl = $("legend"), barEl = $("bar"), panelEl = $("panel"), menuEl = $("menu"), bottomEl = $("bottom");
  const rootStyle = document.documentElement.style;
  const panelOpen = () => !panelEl.hidden;
  const panelW = () => (panelOpen() && !phone() ? 340 : 0);
  // the free part of the map: the panel (right, or the sheet on a phone) and the bottom bar are not free
  const targetPad = () => CFG.ui ? { top: 0, left: 0, right: 0, bottom: panelOpen() && phone() ? panelEl.offsetHeight : 0 } : ({ top: 0, left: 0, right: panelW(), bottom: Math.max(0, bottomEl.offsetHeight - 20 + (panelOpen() && phone() ? panelEl.offsetHeight : 0)) });
  let lastPad = "";
  const pad = () => {
    const p = targetPad(), k = JSON.stringify(p); if (k === lastPad) return;
    if (map.isMoving()) { map.once("moveend", pad); return; }   // setting the padding would stop a move in progress
    lastPad = k; map.setPadding(p);
  };
  let groupLegend = null;   // set by the stack section: with two or more layers in the legend row, each layer's parts sit together under its name
  const sync = () => {
    const has = (el) => [...el.children].some((c) => !c.hidden);
    if (groupLegend) groupLegend();
    legendEl.hidden = !has(legendEl);
    barEl.hidden = !has(slot.time);   // the filters live in the Options panel (js/mapui.js) since 2026-12-21; the bar carries the time only
    rootStyle.setProperty("--barh", (barEl.hidden ? 0 : barEl.offsetHeight) + "px");
    rootStyle.setProperty("--dock-h", bottomEl.offsetHeight + "px");   // also here: the observer below can miss the first size, and the phone panel sits above the dock
  };
  if (window.ResizeObserver) {
    new ResizeObserver(() => { rootStyle.setProperty("--dock-h", bottomEl.offsetHeight + "px"); rootStyle.setProperty("--barh", (barEl.hidden ? 0 : barEl.offsetHeight) + "px"); pad(); }).observe(bottomEl);
    new ResizeObserver(() => rootStyle.setProperty("--barh", (barEl.hidden ? 0 : barEl.offsetHeight) + "px")).observe(barEl);
    new ResizeObserver(() => { if (panelOpen() && phone()) pad(); }).observe(panelEl);
  }
  // the observers can miss a bar that wraps to a second row after the first paint (a tall chip bar): measure again after the load, the fonts and a moment later
  const measureBars = () => { rootStyle.setProperty("--dock-h", bottomEl.offsetHeight + "px"); rootStyle.setProperty("--barh", (barEl.hidden ? 0 : barEl.offsetHeight) + "px"); pad(); };
  window.addEventListener("load", measureBars); if (document.fonts && document.fonts.ready) document.fonts.ready.then(measureBars);
  setTimeout(measureBars, 700); setTimeout(measureBars, 2500);

  /* ---------- small popup menu (base map, ...) ---------- */
  let menuAnchor = null;
  function closeMenu() { menuEl.hidden = true; menuAnchor = null; }
  function openMenu(anchor, items, pick, side, place) {
    if (menuAnchor === anchor && !menuEl.hidden) return closeMenu();
    menuAnchor = anchor;
    // item = { id, label, title?, on?, note? (small text on the right), sep? (a heavy rule before it) }
    menuEl.innerHTML = items.map((it) => (it.sep ? "<hr>" : "") + '<button type="button" role="menuitem"' + (it.dim ? ' class="dim"' : "") + ' data-id="' + esc(it.id) + '" aria-pressed="' + !!it.on + '" title="' + esc(it.title || it.label) + '"><span>' + esc(it.label) + "</span>" + (it.note ? '<i class="note">' + esc(it.note) + "</i>" : "") + "</button>").join("");
    menuEl.hidden = false;
    const a = (place || anchor).getBoundingClientRect(), ax = anchor.getBoundingClientRect(), s = stage.getBoundingClientRect();   // place: where the menu sits (the whole legend row), so it covers no control
    menuEl.style.left = menuEl.style.right = menuEl.style.top = menuEl.style.bottom = "auto";
    if (side === "right") { menuEl.style.right = (s.right - a.left + 6) + "px"; menuEl.style.top = (a.top - s.top) + "px"; }
    else {
      const w = menuEl.offsetWidth; menuEl.style.left = Math.max(0, Math.min(ax.left - s.left, s.width - panelW() - w)) + "px"; menuEl.style.bottom = (s.bottom - a.top + 6) + "px";
      menuEl.style.maxHeight = Math.max(120, a.top - s.top - 12) + "px";
    }
    menuEl.onclick = (e) => { const b = e.target.closest("button"); if (!b) return; pick(b.dataset.id); closeMenu(); };
  }
  document.addEventListener("click", (e) => { if (!menuEl.hidden && !menuEl.contains(e.target) && !(menuAnchor && menuAnchor.contains(e.target))) closeMenu(); });

  /* ---------- the side panel (bottom sheet on a phone) ---------- */
  const P = { mode: null, list: false, point: null, sections: {}, marker: null, ring: null, owner: null, onBack: null, onClose: null, last: null, detail: null };
  function setPanel(open) {
    panelEl.hidden = !open;
    rootStyle.setProperty("--panel-w", panelW() + "px");
    document.body.classList.toggle("has-panel", open);
    pad(); syncListBtn();
  }
  function header(title, back) { const h = panelEl.querySelector("h2"); h.textContent = title; h.title = title; panelEl.querySelector(".back").hidden = !back; }
  function clearMarks() { if (P.marker) { P.marker.remove(); P.marker = null; } if (P.ring) { P.ring.remove(); P.ring = null; } }
  function reset() { P.mode = null; P.point = null; P.sections = {}; P.owner = null; P.onBack = null; P.onClose = null; P.detail = null; pointSeq++; clearMarks(); }
  function closePanel() {
    const cb = P.onClose; const wasList = P.mode === "list" || P.mode === "detail";
    reset(); setPanel(false); if (wasList && P.list) store.set("list.closed", "1");
    if (cb) try { cb(); } catch (e) { console.error(e); }
  }
  // the selected-item frame: a square on the map (hidden by MapLibre while its place is on the far side of the globe)
  function frame(lngLat) {
    const el = document.createElement("div"); el.className = "sel-ring";
    return new maplibregl.Marker({ element: el, opacityWhenCovered: "0" }).setLngLat(lngLat).addTo(map);
  }
  function mark(lngLat) { if (P.ring) P.ring.remove(); P.ring = frame(lngLat); }
  function unmark() { if (P.ring) { P.ring.remove(); P.ring = null; } }
  panelEl.querySelector(".x").onclick = closePanel;
  panelEl.querySelector(".back").onclick = () => back();
  // back: a layer's own onBack, else (a detail that came from the list) the list again; the layer is told so it can drop its selection
  function back() {
    const own = P.onBack, done = P.onClose;
    if (own) { P.onClose = null; P.onBack = null; own(); return; }
    if (P.mode === "detail" && lists.size) { P.onClose = null; if (done) try { done(); } catch (e) { console.error(e); } showList(); return; }
    closePanel();
  }
  const bodyEl = () => panelEl.querySelector(".pb"), footEl = () => panelEl.querySelector(".pf");
  // the map moves to an item (the panel's padding is part of the move: setting the padding alone would cancel it)
  function focus(lngLat) { map.easeTo({ center: lngLat, padding: targetPad(), duration: 500 }); }

  /** the generic panel: ctx.panel.open({ title, body | node, footer, onBack, onClose, list, lngLat, fly }) */
  function openPanel(owner, o) {
    reset(); P.mode = "custom"; P.owner = owner; P.onClose = o.onClose || null;
    P.onBack = o.onBack || (o.list && lists.size ? () => { if (P.onClose) { const f = P.onClose; P.onClose = null; try { f(); } catch (e) { console.error(e); } } showList(); } : null);
    header(o.title || "", !!P.onBack);
    const pb = bodyEl(); pb.onclick = null; pb.innerHTML = "";
    if (o.node) pb.appendChild(o.node); else pb.innerHTML = o.body || "";
    const pf = footEl(); pf.onclick = null; pf.hidden = !o.footer; pf.innerHTML = o.footer || "";
    if (o.lngLat) mark(o.lngLat);
    setPanel(true);
    if (o.lngLat && o.fly !== false) focus(o.lngLat);
  }
  // a key / value detail (quake, aircraft ...), with room for rich content: body (html) / node / render(el); track = the thing moves, update it in place
  function showDetail(d, fromList, owner) {
    const again = P.mode === "detail" && P.detail && (d.key != null ? P.detail.key === d.key : d.track && P.detail.title === d.title);
    const keep = again ? bodyEl().scrollTop : 0;
    reset(); P.mode = "detail"; P.owner = owner || null; P.onClose = d.onClose || null; P.onBack = d.onBack || null; P.detail = d;
    header(d.title, !!(P.onBack || (fromList && lists.size)));
    const pb = bodyEl(); pb.onclick = null;
    pb.innerHTML = (d.sub ? '<p class="sub">' + esc(d.sub) + "</p>" : "") +
      ((d.rows || []).length ? '<dl class="kv">' + d.rows.map((r) => "<dt>" + esc(r[0]) + "</dt><dd>" + esc(r[1]) + "</dd>").join("") + "</dl>" : "");
    // rich content: body (html) / node / render(el); first = above the key / value rows
    if (d.body || d.node || d.render) {
      const w = document.createElement("div"); w.className = "rich";
      if (d.body) w.innerHTML = d.body;
      if (d.node) w.appendChild(d.node);
      if (d.first) pb.insertBefore(w, pb.firstChild); else pb.appendChild(w);
      if (d.render) try { d.render(w); } catch (e) { console.error(e); }
    }
    if (d.link && /^https:\/\//.test(d.link.href)) { const a = document.createElement("a"); a.className = "ext"; a.href = d.link.href; a.target = "_blank"; a.rel = "noopener"; a.innerHTML = esc(d.link.label || tr("chrome.details", "Details")) + " &#8599;"; pb.appendChild(a); }
    const pf = footEl(); pf.hidden = true; pf.innerHTML = ""; pf.onclick = null;
    if (d.lngLat) mark(d.lngLat);
    setPanel(true);
    pb.scrollTop = keep;
    if (d.lngLat && d.fly !== false && !again) focus(d.lngLat);
  }

  /* ---------- lists: one per layer, merged into the panel list ---------- */
  const lists = new Map();   // layer id -> { items, opts }
  let sortLabel = null, listBtn = null;
  const ownerLabel = (id, o) => (o && o.label) || (defs[id] && info(id).label) || id;
  function contrast(c) {   // black or white text for a badge color (named, hex, rgb)
    try {
      const cv = contrast.cv || (contrast.cv = document.createElement("canvas").getContext("2d", { willReadFrequently: true }));
      cv.canvas.width = cv.canvas.height = 1; cv.clearRect(0, 0, 1, 1); cv.fillStyle = "#000"; cv.fillStyle = String(c).split(";")[0]; cv.fillRect(0, 0, 1, 1);
      const [r, g, b] = cv.getImageData(0, 0, 1, 1).data; return 0.299 * r + 0.587 * g + 0.114 * b > 150 ? "#000" : "#fff";
    } catch (e) { return "#000"; }
  }
  function showList(keep) {
    const was = P.mode === "list" ? bodyEl().scrollTop : 0;
    reset(); P.mode = "list";
    const owners = [...lists.entries()], multi = owners.length > 1;
    const total = owners.reduce((n, [, l]) => n + l.items.length, 0);
    const first = owners.length ? owners[0][1].opts : {};
    header(multi ? tr("ui.n_items", "{n} items", { n: total.toLocaleString(LOCALE) }) : total.toLocaleString(LOCALE) + " " + (first.noun || tr("ui.items", "items")), false);
    const labels = []; owners.forEach(([, l]) => (l.opts.sorts || []).forEach((s) => { if (!labels.includes(s[0])) labels.push(s[0]); }));
    if (!labels.includes(sortLabel)) sortLabel = labels[0] || null;
    const pb = bodyEl();
    const rowOf = (it) => '<button type="button" class="row" data-id="' + esc(it.id) + '"><i class="badge" style="background:' + esc(String(it.badgeColor || "var(--sky-2)").split(";")[0]) + ";color:" + esc(it.badgeText || (it.badgeColor ? contrast(it.badgeColor) : "#000")) + '">' + esc(it.badge) + '</i><span class="t">' + esc(it.title) + '</span><span class="s">' + esc(it.sub) + "</span></button>";
    let html = labels.length > 1 ? '<div class="tabs sorts" role="group" aria-label="' + esc(tr("ui.sort", "Sort")) + '">' + labels.map((s) => '<button type="button" data-s="' + esc(s) + '" aria-pressed="' + (s === sortLabel) + '">' + esc(s) + "</button>").join("") + "</div>" : "";
    let shown = 0;
    owners.forEach(([id, l]) => {
      const sorts = l.opts.sorts || [], cmp = (sorts.find((s) => s[0] === sortLabel) || sorts[0] || [])[1];
      const arr = l.items.slice(); if (cmp) arr.sort(cmp);
      if (multi) html += '<div class="lh"><span>' + esc(ownerLabel(id, l.opts)) + "</span><b>" + arr.length.toLocaleString(LOCALE) + "</b></div>";
      if (arr.length) html += '<div class="rows">' + arr.slice(0, 200).map(rowOf).join("") + "</div>";
      else if (multi) html += '<p class="sub empty">' + esc(l.opts.empty || tr("ui.nothing_to_show", "Nothing to show")) + "</p>";
      shown += arr.length;
    });
    if (!shown && !multi) html += '<p class="sub empty">' + esc(first.empty || tr("ui.nothing_to_show", "Nothing to show")) + "</p>";
    pb.innerHTML = html;
    pb.onclick = (e) => {
      const so = e.target.closest(".sorts button"); if (so) { sortLabel = so.dataset.s; return showList(true); }
      const r = e.target.closest(".row"); if (r) openItem(r.dataset.id);
    };
    const pf = footEl(); pf.hidden = true; pf.onclick = null;
    setPanel(true);
    if (keep) pb.scrollTop = was;
  }
  /** open an item of any list in the panel (the map moves to it unless move is false); false when no list has it */
  function openItem(id, o) {
    let it = null, own = null;
    for (const [k, l] of lists) { it = l.items.find((x) => x.id === id); if (it) { own = k; break; } }
    if (!it) return false;
    const det = typeof it.detail === "function" ? it.detail(it) : it.detail;
    showDetail(Object.assign({ lngLat: it.lngLat, key: it.id, fly: !(o && o.move === false) }, det), true, own);
    const op = lists.get(own).opts.onOpen; if (op) try { op(it); } catch (e) { console.error(e); }
    return true;
  }
  function syncListBtn() { if (listBtn) listBtn.setAttribute("aria-pressed", String(panelOpen() && P.mode === "list")); }
  function setItems(owner, newItems, opts) {
    if (opts && opts.quiet && !newItems.length) return dropItems(owner);
    lists.set(owner, { items: newItems, opts: opts || {} }); P.list = true;
    if (!listBtn) {
      const w = document.createElement("div"); w.className = "dock-part list-tab";
      w.innerHTML = '<div class="tabs"><button type="button" title="' + esc(tr("ui.list", "List")) + '">' + esc(tr("ui.list", "List")) + "</button></div>";
      w.dataset.name = "list"; legendEl.appendChild(w); listBtn = w.querySelector("button"); sync();
      listBtn.onclick = () => { if (panelOpen() && P.mode === "list") closePanel(); else { store.set("list.closed", "0"); showList(); } };
    }
    if (P.mode === "list") showList(true);
    else if (!P.mode && !phone() && !(opts && opts.quiet) && store.get("list.closed", "1") !== "1") showList();   // closed until the visitor opens it: the map has the window (2026-12-21)
    syncListBtn();
  }
  function dropItems(owner) {
    if (!lists.has(owner)) return;
    lists.delete(owner);
    if (lists.size) { if (P.mode === "list") showList(true); return; }
    P.list = false;
    if (listBtn) { listBtn.closest(".list-tab").remove(); listBtn = null; sync(); }
    if (P.mode === "list" || P.mode === "detail") { reset(); setPanel(false); }
  }

  /* ---------- the place forecast: what is at the place you clicked ---------- */
  const units = { t: store.get("u.t", "C"), w: store.get("u.w", "kmh") };
  const T = (c) => (units.t === "F" ? Math.round(c * 1.8 + 32) + "°" : Math.round(c) + "°");
  const WU = { kmh: [3.6, "km/h"], mph: [2.23694, "mph"], kt: [1.94384, "kt"], ms: [1, "m/s"] };
  const Wd = (m) => Math.round(m * WU[units.w][0]);
  const sym = (x) => (x || "").replace(/_(day|night|polartwilight)$/, "").replace(/partlycloudy/, "partly cloudy").replace(/clearsky/, "clear sky").replace(/([a-z])and([a-z])/g, "$1 and $2").replace(/^(light|heavy)/, "$1 ").replace(/(rain|snow|sleet)(showers?)/, "$1 $2").replace(/^(.)/, (c) => c.toUpperCase());
  let pointSeq = 0;
  async function showPoint(lngLat) {
    reset(); const seq = pointSeq; P.mode = "point"; P.point = lngLat;
    const el = document.createElement("div"); el.className = "sel-pin"; P.marker = new maplibregl.Marker({ element: el, anchor: "bottom" }).setLngLat(lngLat).addTo(map);
    const coords = Math.abs(lngLat.lat).toFixed(2) + (lngLat.lat >= 0 ? "° N" : "° S") + ", " + Math.abs(lngLat.lng).toFixed(2) + (lngLat.lng >= 0 ? "° E" : "° W");
    header(coords, false);
    const pb = bodyEl(); pb.onclick = null; pb.innerHTML = '<div class="sect"><p class="sub">' + esc(tr("ui.loading", "Loading")) + "</p></div>";
    const pf = footEl(); pf.hidden = false;
    pf.innerHTML = '<div class="tabs"><button type="button" class="cycle" data-u="t" title="' + esc(tr("ui.units", "Units")) + '">' + (units.t === "F" ? "°F" : "°C") + '</button><button type="button" class="cycle" data-u="w" title="' + esc(tr("ui.units", "Units")) + '">' + WU[units.w][1] + '</button></div><span class="src"></span>';
    pf.onclick = (e) => {
      const b = e.target.closest(".cycle"); if (!b) return;
      if (b.dataset.u === "t") units.t = units.t === "C" ? "F" : "C"; else { const k = Object.keys(WU); units.w = k[(k.indexOf(units.w) + 1) % k.length]; }
      store.set("u.t", units.t); store.set("u.w", units.w); showPointData(P.last, seq);
      pf.querySelector('[data-u="t"]').textContent = units.t === "F" ? "°F" : "°C"; pf.querySelector('[data-u="w"]').textContent = WU[units.w][1];
    };
    setPanel(true);
    fetch("https://photon.komoot.io/reverse?lang=en&lat=" + lngLat.lat.toFixed(3) + "&lon=" + lngLat.lng.toFixed(3)).then((r) => r.json()).then((d) => {
      if (seq !== pointSeq || !d.features || !d.features[0]) return; const p = d.features[0].properties;
      const name = [p.name || p.city || p.county, p.state || p.country].filter(Boolean).join(", "); if (name) header(name, false);
    }).catch(() => {});
    try {
      const d = await getJSON("/api/point?lat=" + lngLat.lat.toFixed(2) + "&lon=" + lngLat.lng.toFixed(2));
      if (seq !== pointSeq) return; P.last = d; showPointData(d, seq);
    } catch (e) { if (seq === pointSeq) setSection("9", '<p class="sub">' + esc(tr("ui.forecast_unavailable", "Forecast unavailable here")) + "</p>"); }
  }
  function showPointData(d, seq) {
    if (!d || seq !== pointSeq) return;
    const now = d.series[0], rows = d.series.filter((_, i) => i % 3 === 0).slice(0, 9);
    setSection("9",
      '<div class="now"><b>' + T(now.temp) + "</b><span>" + esc(sym(now.symbol)) + "</span></div>" +
      '<dl class="kv"><dt>' + esc(tr("ui.wind", "Wind")) + "</dt><dd>" + Wd(now.wind) + " " + WU[units.w][1] + "</dd><dt>" + esc(tr("ui.humidity", "Humidity")) + "</dt><dd>" + Math.round(now.rh) + "%</dd><dt>" + esc(tr("ui.pressure", "Pressure")) + "</dt><dd>" + Math.round(now.pres) + " hPa</dd><dt>" + esc(tr("ui.cloud", "Cloud")) + "</dt><dd>" + Math.round(now.cloud) + "%</dd></dl>" +
      '<table class="fc"><tr><th>' + esc(tr("ui.time", "Time")) + "</th><th>" + esc(tr("ui.temp", "Temp")) + "</th><th>" + esc(tr("ui.wind", "Wind")) + "</th><th>" + esc(tr("ui.rain", "Rain")) + "</th></tr>" + rows.map((r) => "<tr><td>" + new Date(r.time).toLocaleTimeString(LOCALE, { hour: "numeric" }) + "</td><td>" + T(r.temp) + "</td><td>" + Wd(r.wind) + "</td><td>" + (r.precip ? r.precip.toFixed(1) + " mm" : "") + "</td></tr>").join("") + "</table>");
    const src = footEl().querySelector(".src"); if (src) src.textContent = d.credit || "";
  }
  function setSection(key, html) {
    P.sections[key] = html;
    bodyEl().innerHTML = Object.keys(P.sections).sort().map((k) => '<div class="sect">' + P.sections[k] + "</div>").join("");
  }
  // a layer popup (legacy): on a weather map a value joins the place forecast, anywhere else the html fills the panel
  function popup(lngLat, html) {
    const m = /^\s*<b[^>]*>([\s\S]*?)<\/b>([\s\S]*)$/.exec(html);
    const near = P.mode === "point" && P.point && Math.abs(P.point.lat - lngLat.lat) < 0.01 && Math.abs(P.point.lng - lngLat.lng) < 0.01;
    if (near) { setSection("0" + (m ? m[1].replace(/<[^>]+>/g, "") : "layer"), '<div class="layer-val">' + (m ? '<span class="lbl">' + m[1] + "</span>" + m[2] : html) + "</div>"); return { remove() {} }; }
    reset(); P.mode = "html";
    header(m ? m[1].replace(/<[^>]+>/g, "") : tr("chrome.details", "Details"), false);
    const pb = bodyEl(); pb.onclick = null; pb.innerHTML = '<div class="sect layer-val">' + (m ? m[2] : html) + "</div>";
    const pf = footEl(); pf.hidden = true; pf.onclick = null;
    mark(lngLat); setPanel(true);
    return { remove() { if (P.mode === "html") closePanel(); } };
  }
  const placeForecast = CFG.cat === "weather" || CFG.layers.concat(CFG.extras).includes("forecast");
  const pointerLayers = new Set(["quakes", "flights", "events", "gdacs", "storms-pts", "sats", "alerts-fill"]);
  map.on("click", (e) => {
    if (!placeForecast || booting) return;
    if (map.queryRenderedFeatures(e.point, { layers: [...pointerLayers].filter((l) => map.getLayer(l)) }).length) return;
    showPoint(e.lngLat);
  });

  /* ---------- the transport: play, step, scrubber, time and age, Now ---------- */
  const ctrls = [];                         // the controllers the keys can drive (the newest wins)
  let current = null;
  // only the newest timeline is shown (Rain Soon over Radar, a second wind field over the first); the older ones come back when it goes
  function showNewest() { ctrls.forEach((k, i) => { k.root.hidden = i < ctrls.length - 1; }); sync(); stackChanged(); }
  /** with several layers on, the time bar can follow another one of them (the Layers panel): its timeline becomes the newest */
  function focusTimeline(ids) {
    let at = -1; ctrls.forEach((k, i) => { if (ids.includes(k.root.dataset.layer)) at = i; });
    if (at < 0 || at === ctrls.length - 1) return;
    const k = ctrls.splice(at, 1)[0]; ctrls.push(k); current = k; showNewest();
  }
  // layers on the same time steps (two forecast fields combined) move together: the others follow the one the bar shows
  let following = false;
  function follow(from) {
    if (following || from !== current || ctrls.length < 2) return;
    following = true;
    try { ctrls.forEach((k) => { if (k !== from && k.count === from.count && k.nowIdx === from.nowIdx && k.at !== from.at) k.scrub(from.at); }); } finally { following = false; }
  }
  function transport(ctx, o) {
    const root = ctx.dock("tl");
    root.innerHTML =
      '<div class="tabs"><button type="button" data-a="prev" title="' + esc(tr("ui.back_key", "Back (Left arrow)")) + '" aria-label="' + esc(tr("chrome.back", "Back")) + '">' + I.prev + '</button><button type="button" data-a="play" class="play" title="' + esc(tr("ui.play_key", "Play (Space)")) + '" aria-label="' + esc(tr("ui.play", "Play")) + '">' + I.play + '</button><button type="button" data-a="next" title="' + esc(tr("ui.forward_key", "Forward (Right arrow)")) + '" aria-label="' + esc(tr("ui.forward", "Forward")) + '">' + I.next + "</button></div>" +
      '<div class="scrub"><input type="range" min="0" max="' + Math.max(0, o.count - 1) + '" value="0" aria-label="' + esc(o.label || tr("ui.time", "Time")) + '"' + (o.label ? ' title="' + esc(o.label) + '"' : '') + '><i class="now-mark"></i></div>' +
      '<div class="readout">--</div><div class="tabs"><button type="button" data-a="now" title="' + esc(tr("ui.now_key", "Now (Home)")) + '">' + esc(tr("ui.now", "Now")) + "</button></div>";
    const range = root.querySelector("input"), label = root.querySelector(".readout"), playBtn = root.querySelector('[data-a="play"]'), nowBtn = root.querySelector('[data-a="now"]'), mk = root.querySelector(".now-mark");
    const nowIdx = o.nowIndex != null ? o.nowIndex : o.count - 1;
    mk.style.setProperty("--f", o.count > 1 ? nowIdx / (o.count - 1) : 1);
    if (o.ends) { const sc = root.querySelector(".scrub"); sc.dataset.a = o.ends[0]; sc.dataset.b = o.ends[1]; sc.style.setProperty("--n", Math.max(1, o.count - 1)); sc.style.setProperty("--f", o.count > 1 ? nowIdx / (o.count - 1) : 1); }   // the first and the last time under the bar (css/radar-ui.css)
    const ctl = { toggle: () => o.onToggle(), step: (d) => o.onStep(d), now: () => o.onNow(), scrub: (i) => o.onScrub(i), count: o.count, nowIdx, at: -1 };
    root.querySelector('[data-a="prev"]').onclick = () => ctl.step(-1);
    root.querySelector('[data-a="next"]').onclick = () => ctl.step(1);
    nowBtn.onclick = ctl.now; playBtn.onclick = ctl.toggle;
    range.oninput = () => o.onScrub(Number(range.value));
    ctrls.push(ctl); current = ctl; ctl.root = root; showNewest();
    return {
      el: root,
      update(s) {
        if (s.index != null) { range.value = s.index; nowBtn.setAttribute("aria-pressed", String(s.index === nowIdx)); ctl.at = s.index; follow(ctl); }
        if (s.playing != null) { playBtn.innerHTML = s.playing ? I.pause : I.play; playBtn.setAttribute("aria-label", s.playing ? tr("ui.pause", "Pause") : tr("ui.play", "Play")); }
        if (s.text != null) label.innerHTML = "<b>" + esc(s.text) + "</b>" + (s.sub ? '<span class="sub">' + esc(s.sub) + "</span>" : "");
      },
      destroy() { const i = ctrls.indexOf(ctl); if (i >= 0) ctrls.splice(i, 1); current = ctrls[ctrls.length - 1] || null; root.remove(); showNewest(); sync(); },
    };
  }
  /* ---------- a two-handle range: the date range of a history map (ctx.range) ---------- */
  function range(ctx, o) {
    const root = ctx.dock("tl"), min = o.min, max = o.max, step = o.step || 1, fmt = o.fmt || String;
    const clamp = (v) => Math.min(max, Math.max(min, Number(v)));
    root.innerHTML =
      '<div class="scrub rng"' + (o.label ? ' title="' + esc(o.label) + '"' : "") + '><i class="rng-track"></i><i class="rng-fill"></i>' +
      '<input type="range" class="lo" min="' + min + '" max="' + max + '" step="' + step + '" aria-label="' + esc(o.from || tr("ui.from", "From")) + '" title="' + esc(o.from || tr("ui.from", "From")) + '">' +
      '<input type="range" class="hi" min="' + min + '" max="' + max + '" step="' + step + '" aria-label="' + esc(o.to || tr("ui.to", "To")) + '" title="' + esc(o.to || tr("ui.to", "To")) + '"></div>' +
      '<div class="readout"></div><div class="tabs"><button type="button" data-a="all" aria-pressed="true">' + esc(o.all || tr("ui.all", "All")) + "</button></div>";
    const box = root.querySelector(".rng"), lo = root.querySelector(".lo"), hi = root.querySelector(".hi"), label = root.querySelector(".readout"), allBtn = root.querySelector('[data-a="all"]');
    let a = clamp((o.value || [min, max])[0]), b = clamp((o.value || [min, max])[1]);
    if (a > b) { const t = a; a = b; b = t; }
    const frac = (v) => (max > min ? (v - min) / (max - min) : 0);
    const paint = () => {
      lo.value = a; hi.value = b;
      box.style.setProperty("--a", frac(a)); box.style.setProperty("--b", 1 - frac(b));
      lo.style.zIndex = frac(a) > 0.5 ? 3 : 1; hi.style.zIndex = 2;   // when both handles sit at one end, the one that can still move is on top
      label.innerHTML = "<b>" + esc(a === b ? fmt(a) : fmt(a) + " – " + fmt(b)) + "</b>" + (o.sub ? '<span class="sub">' + esc(o.sub(a, b) || "") + "</span>" : "");
      allBtn.setAttribute("aria-pressed", String(a === min && b === max));
    };
    const emit = (final) => { if (o.onChange) o.onChange([a, b], final); };
    lo.oninput = () => { a = Math.min(Number(lo.value), b); paint(); emit(false); };
    hi.oninput = () => { b = Math.max(Number(hi.value), a); paint(); emit(false); };
    lo.onchange = hi.onchange = () => emit(true);
    allBtn.onclick = () => { a = min; b = max; paint(); emit(false); emit(true); };
    paint();
    return {
      el: root,
      get: () => [a, b],
      set(v, silent) { a = clamp(v[0]); b = clamp(v[1]); if (a > b) { const t = a; a = b; b = t; } paint(); if (!silent) { emit(false); emit(true); } },
      destroy() { root.remove(); sync(); },
    };
  }
  // raster frames with their own play loop
  function timeline(ctx, key, frames, opts) {
    opts = opts || {};
    const made = new Set();
    let idx = 0, timer = null;
    const nowIdx = opts.start != null ? opts.start : frames.length - 1;
    const lid = (i) => key + "-f" + i;
    function ensure(i) {
      if (i < 0 || i >= frames.length || made.has(i)) return;
      made.add(i);
      map.addSource(lid(i), { type: "raster", tiles: frames[i].tiles, tileSize: opts.tileSize || 256, maxzoom: opts.maxzoom || 7, attribution: opts.attribution || "" });
      ownerOf.set(lid(i), ctx.id);
      map.addLayer({ id: lid(i), type: "raster", source: lid(i), paint: { "raster-opacity": 0, "raster-fade-duration": 0, "raster-resampling": opts.resampling || "linear" } }, opts.before === undefined ? firstSymbol() : opts.before);
      queueStack();   // a frame added while the loop plays must not land on top of the warnings drawn over the radar
    }
    function rel(t) { const m = Math.round((t - Date.now() / 1000) / 60), k = Math.abs(m); if (k < 3) return ""; return (m < 0 ? "−" : "+") + (k < 100 ? k + " min" : k < 2880 ? Math.round(k / 60) + " h" : Math.round(k / 1440) + " d"); }
    const clock = (t) => new Date(t * 1000).toLocaleTimeString(LOCALE, { hour: "numeric", minute: "2-digit" });
    const tr = transport(ctx, {
      count: frames.length, nowIndex: nowIdx, ends: opts.ends && frames.length ? [clock(frames[0].time), clock(frames[frames.length - 1].time)] : null,
      onScrub: (i) => { stop(); show(i); }, onToggle: () => play(), onStep: (d) => { stop(); show(idx + d); }, onNow: () => { stop(); show(nowIdx); },
    });
    let shown = -1, wait = null;
    const loaded = (k) => { try { return map.isSourceLoaded(lid(k)); } catch (e) { return true; } };
    const paint = (i) => { shown = i; made.forEach((k) => { if (map.getLayer(lid(k))) map.setPaintProperty(lid(k), "raster-opacity", k === i ? (opts.opacity || 0.85) : 0); }); };
    function show(i) {
      if (!frames.length) return;
      idx = Math.max(0, Math.min(frames.length - 1, i));
      ensure(idx); ensure(idx + 1); clearInterval(wait);
      const head = { index: idx, text: (opts.fmt || defaultFmt)(frames[idx].time), sub: frames[idx].label || rel(frames[idx].time) };
      // the main radar: the picture on the map stays until the new one is complete (6 s at most), because a half picture ends in a straight line that looks like a fault in the rain
      if (opts.ends && shown >= 0 && shown !== idx && !loaded(idx)) {
        const want = idx; let n = 0;
        tr.update(Object.assign({}, head, { sub: T_("ui.loading", "Loading") }));
        wait = setInterval(() => { if (!loaded(want) && ++n < 60) return; clearInterval(wait); paint(want); tr.update(head); }, 100);
        return;
      }
      paint(idx); tr.update(head);
    }
    function stop() { clearInterval(timer); timer = null; tr.update({ playing: false }); }
    function play() {
      if (timer) return stop();
      tr.update({ playing: true });
      for (let i = 0; i < frames.length; i++) ensure(i);
      // the next picture is shown once its tiles are there (or after 3 s), so the rain moves without blinking; the last picture stays a little longer before the loop starts again
      let waited = 0, hold = 0;
      timer = setInterval(() => {
        const last = idx >= frames.length - 1, next = last ? 0 : idx + 1;
        if (last && hold++ < 2) return;
        let ready = true; try { ready = map.isSourceLoaded(lid(next)); } catch (e) { ready = true; }
        if (!ready && waited++ < 5) return;
        waited = 0; hold = 0; show(next);
      }, opts.ends ? 500 : 700);
    }
    show(nowIdx);
    return { stop, show, destroy() { stop(); clearInterval(wait); tr.destroy(); made.forEach((k) => { ownerOf.delete(lid(k)); if (map.getLayer(lid(k))) map.removeLayer(lid(k)); if (map.getSource(lid(k))) map.removeSource(lid(k)); }); made.clear(); } };
  }
  function firstSymbol() { const l = map.getStyle().layers.find((x) => x.type === "symbol"); return l && l.id; }
  function defaultFmt(t) { return new Date(t * 1000).toLocaleString(LOCALE, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }

  /* ---------- the legend ---------- */
  const shared = {};   // legends with the same key (the radar ramp of Radar and HD Radar) are drawn once
  // a NASA GIBS colormap (spec.gibs = "GHRSST_Sea_Surface_Temperature") becomes a color bar with its end values and units; fetched once
  const cmaps = {};
  function gibsSpec(name) {
    return cmaps[name] || (cmaps[name] = fetch("https://gibs.earthdata.nasa.gov/colormaps/v1.3/" + encodeURIComponent(name) + ".xml").then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((t) => {
      const doc = new DOMParser().parseFromString(t, "text/xml"), maps = [...doc.getElementsByTagName("ColorMap")];
      const cm = maps.sort((x, y) => y.getElementsByTagName("ColorMapEntry").length - x.getElementsByTagName("ColorMapEntry").length)[0];
      const es = [...cm.getElementsByTagName("ColorMapEntry")].filter((e) => e.getAttribute("transparent") !== "true" && e.getAttribute("nodata") !== "true");
      if (es.length < 2) throw new Error("colormap");
      const nums = (e) => (e.getAttribute("value") || "").replace(/[\[\]()]/g, "").split(",").map(Number).filter(isFinite);
      const f = nums(es[0]), fmt = (v) => (Math.abs(v) >= 100 ? Math.round(v).toLocaleString(LOCALE) : String(Math.round(v * 100) / 100));
      // the last entry is often an open-ended cap (999999, 1e9 ...): then the bar ends at the last real step, shown with a "+"
      let l = nums(es[es.length - 1]), plus = "";
      const l2 = es.length > 2 ? nums(es[es.length - 2]) : [];
      if (l.length && l2.length && Math.abs(l[l.length - 1]) > 20 * Math.max(1, Math.abs(l2[l2.length - 1]))) { l = [l2[l2.length - 1]]; plus = "+"; }
      const units = cm.getAttribute("units") || "", n = Math.min(es.length, 48), cols = [];
      for (let i = 0; i < n; i++) cols.push("rgb(" + es[Math.round(i * (es.length - 1) / (n - 1))].getAttribute("rgb") + ")");
      return { lo: f.length ? fmt(f[0]) : tr("ui.low", "Low"), hi: (l.length ? fmt(l[l.length - 1]) + plus : tr("ui.high", "High")) + (units ? " " + units : ""), grad: "linear-gradient(90deg," + cols.join(",") + ")" };
    }));
  }
  function legend(ctx, spec) {
    if (spec.gibs && !spec.key) spec.key = "gibs:" + spec.gibs;
    if (spec.key && shared[spec.key]) { shared[spec.key].n++; const sh = shared[spec.key]; return { update() {}, remove() { if (--sh.n <= 0) { sh.h.remove(); delete shared[spec.key]; } } }; }
    const el = ctx.dock("legend");
    const paint = (s) => {
      spec = Object.assign(spec, s || {});
      el.innerHTML = '<div class="readout lg"><span class="lo">' + esc(spec.lo || "") + "</span>" + (spec.draw ? '<canvas width="150" height="12" aria-hidden="true"></canvas>' : '<i class="grad" style="background:' + esc(spec.grad || "none") + '"></i>') + '<span class="hi">' + esc(spec.hi || "") + "</span></div>" +
        (spec.unit ? '<button type="button" class="cycle" title="' + esc(tr("ui.units", "Units")) + '">' + esc(spec.unit) + "</button>" : "");
      if (spec.draw) spec.draw(el.querySelector("canvas"));
      const cy = el.querySelector(".cycle"); if (cy) cy.onclick = () => { if (spec.onUnit) spec.onUnit(); };
    };
    let gone = false;
    if (spec.gibs) { el.hidden = true; sync(); gibsSpec(spec.gibs).then((g) => { if (gone) return; paint(g); el.hidden = false; sync(); }, () => { if (!gone) el.remove(); sync(); }); } else paint();
    const h = { update: paint, remove() { gone = true; if (spec.key && shared[spec.key]) { if (--shared[spec.key].n > 0) return; delete shared[spec.key]; } el.remove(); sync(); } };
    if (spec.key) shared[spec.key] = { n: 1, h };
    return h;
  }

  /* ---------- the filter tabs of a live feed ---------- */
  // groups: [{ key, label (tooltip), options: [[value, text, { color, title }?]], value (a multi group: an array of values), multi, phone (false = hidden on a phone), onChange }]
  // a single group calls onChange(value, all), a multi group (every option a toggle) calls onChange(value, isOn, all) with all = { key: value | [values] }
  function filters(ctx, groups, opts) {
    const el = ctx.dock("filters"), val = {}, status = opts && opts.readout ? ctx.dock("status") : null;   // the readout ("214 quakes, 3 min ago") stays on the map, beside the legend
    const short = (s) => { const t = String(s || "").split(":")[0]; return t; };
    if (!groups.length) el.hidden = true;
    const snap = () => { const o = {}; Object.keys(val).forEach((k) => { o[k] = val[k] instanceof Set ? [...val[k]] : val[k]; }); return o; };
    groups.forEach((g) => { val[g.key] = g.multi ? new Set((g.value || []).map(String)) : g.value; });
    el.innerHTML = groups.map((g) => (g.label ? '<div class="fl">' + esc(short(g.label)) + "</div>" : "") + '<div class="tabs' + (g.multi ? " multi" : "") + (g.phone === false ? " no-phone" : "") + '" data-g="' + esc(g.key) + '" role="group" aria-label="' + esc(g.label || "") + '" title="' + esc(g.label || "") + '">' +
      g.options.map((o) => { const m = o[2] || {}; return '<button type="button" data-v="' + esc(o[0]) + '" aria-pressed="false"' + (m.title ? ' title="' + esc(m.title) + '"' : "") + ">" + (m.color ? '<i class="sw" style="background:' + esc(m.color) + '"></i>' : "") + "<span>" + esc(o[1]) + "</span></button>"; }).join("") + "</div>").join("") +
"";
    if (status) { status.innerHTML = '<div class="readout"></div>'; status.hidden = true; }
    sync();
    const paint = () => el.querySelectorAll(".tabs").forEach((t) => { const v = val[t.dataset.g]; t.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(v instanceof Set ? v.has(b.dataset.v) : b.dataset.v === String(v)))); });
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-v]"); if (!b) return;
      const k = b.parentElement.dataset.g, g = groups.find((x) => x.key === k);
      if (g.multi) { const on = !val[k].has(b.dataset.v); on ? val[k].add(b.dataset.v) : val[k].delete(b.dataset.v); paint(); if (g.onChange) g.onChange(b.dataset.v, on, snap()); }
      else { val[k] = b.dataset.v; paint(); if (g.onChange) g.onChange(b.dataset.v, snap()); }
    });
    paint();
    return {
      el,
      set(k, v) { const g = groups.find((x) => x.key === k); val[k] = g && g.multi ? new Set([].concat(v).map(String)) : v; paint(); },
      get(k) { return val[k] instanceof Set ? [...val[k]] : val[k]; },
      readout(html, title) {   // the text sits in one span, so it can wrap as a whole; only the " · " between the parts is breakable (a number stays with its label)
        const r = status && status.firstChild;
        if (r) { status.hidden = !html; sync(); r.innerHTML = '<span class="rd">' + String(html).replace(/&nbsp;·&nbsp;| · /g, " · ") + "</span>"; if (title !== undefined) r.title = title || ""; }
      },
      remove() { el.remove(); if (status) status.remove(); sync(); },
    };
  }

  /* ---------- keyboard ---------- */
  document.addEventListener("keydown", (e) => {
    const tg = e.target, typing = tg && (tg.tagName === "TEXTAREA" || tg.tagName === "SELECT" || (tg.tagName === "INPUT" && tg.type !== "range"));
    if (e.key === "Escape") {
      if (!menuEl.hidden) return closeMenu();
      const lay = $("layers"); if (lay.classList.contains("open")) return lay.classList.remove("open");
      if (panelOpen() && !typing) return back();
      return;
    }
    if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !e.altKey) { const i = document.querySelector("#search input"); if (i) { e.preventDefault(); if (phone()) $("search").classList.add("open"); i.focus(); } return; }
    if (typing || e.ctrlKey || e.metaKey || e.altKey || !current) return;
    if (e.key === " " && tg.tagName !== "BUTTON") { e.preventDefault(); current.toggle(); }
    else if (e.key === "ArrowLeft" && tg.tagName !== "INPUT") { e.preventDefault(); for (let n = e.shiftKey ? 6 : 1; n > 0; n--) current.step(-1); }
    else if (e.key === "ArrowRight" && tg.tagName !== "INPUT") { e.preventDefault(); for (let n = e.shiftKey ? 6 : 1; n > 0; n--) current.step(1); }
    else if (e.key === "Home") { e.preventDefault(); current.now(); }
  });

  /* ---------- registry ---------- */
  function makeCtx(id) {
    const parts = [];
    const c = {
      id, map: ownedMap(id), esc, store, getJSON, isOn: () => on.has(id), isGlobe,
      params: (CFG.params && CFG.params[id]) || {},
      notice: (t) => notice(id, t),
      popup, pointer, firstSymbol,
      timeline: (key, frames, opts) => timeline(c, id + "-" + key, frames, opts),
      transport: (o) => transport(c, o),
      range: (o) => range(c, o),
      legend: (spec) => legend(c, spec),
      filters: (groups, opts) => filters(c, groups, opts),
      setItems: (list, opts) => setItems(id, list, opts), openItem: (itemId, o) => openItem(itemId, o), showList: () => { if (!lists.size) return false; showList(); return true; },
      detail: (d) => showDetail(d, false, id),
      mark, unmark,
      panel: { open: (o) => openPanel(id, o), close: () => { if (panelOpen()) closePanel(); }, isOpen: () => panelOpen(), key: () => (P.mode === "detail" && P.detail ? P.detail.key || null : null) },
      dock(name) {
        const el = document.createElement("div");
        el.className = "dock-part"; el.dataset.name = name; el.dataset.layer = id; el.dataset.title = (PRO && PRO.fwd[id] && PRO.products[PRO.fwd[id][0]] ? PRO.products[PRO.fwd[id][0]].label : info(id).label);
        const target = /^tl/.test(name) ? slot.time : /^(legend|units|status)$/.test(name) ? legendEl : slot.ctl;
        target.appendChild(el); parts.push(el);
        if (name === "units") cycleUnits(el);
        sync(); return el;
      },
      clearDock() { parts.forEach((p) => p.remove()); parts.length = 0; sync(); },
      state: {},
    };
    return c;
  }
  // a row of unit tabs (legacy dock("units")) becomes one cell that cycles through them
  function cycleUnits(el) {
    const build = () => {
      const tabs = el.querySelector(".tabs"); if (!tabs) return;
      const btns = [...tabs.querySelectorAll("button")]; if (!btns.length) return;
      let cy = el.querySelector(".cycle");
      if (!cy) { cy = document.createElement("button"); cy.type = "button"; cy.className = "cycle"; cy.title = tr("ui.units", "Units"); el.classList.add("cycled"); el.appendChild(cy); cy.onclick = () => { const bs = [...el.querySelectorAll(".tabs button")], i = bs.findIndex((b) => b.getAttribute("aria-pressed") === "true"); bs[(i + 1) % bs.length].click(); }; }
      const cur = btns.find((b) => b.getAttribute("aria-pressed") === "true") || btns[0];
      if (cy.textContent !== cur.textContent) cy.textContent = cur.textContent;
    };
    new MutationObserver(build).observe(el, { childList: true, subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
    build();
  }
  const hand = () => { map.getCanvas().style.cursor = "pointer"; };
  const unhand = () => { map.getCanvas().style.cursor = ""; };
  function pointer(layerId, handler) {
    pointerLayers.add(layerId);
    map.on("click", layerId, handler); map.on("mouseenter", layerId, hand); map.on("mouseleave", layerId, unhand);
    return () => { map.off("click", layerId, handler); map.off("mouseenter", layerId, hand); map.off("mouseleave", layerId, unhand); };
  }
  // the layers that are on changed: js/layer-info.js shows the explanation of each one below the map
  function announce() { try { window.dispatchEvent(new CustomEvent("earthdar:layers", { detail: { on: Array.from(on) } })); } catch (e) { /* old browser */ } }
  // (stackChanged, below, tells the Layers panel; it is called from here too once the stack exists)
  function register(def) { defs[def.id] = def; order.push(def.id); def.ctx = null; }
  function activate(id) {
    const d = defs[id]; if (!d || on.has(id)) return;
    // one field at a time: a field that belongs to another product switches that whole product off (its row goes gray)
    if (d.kind === "field" && !multi) order.forEach((o) => { if (defs[o].kind !== "field" || !on.has(o)) return; const k = PRO && productOf(o); if (k && k !== applying) stopProduct(k); else deactivate(o); });
    on.add(id);
    announce();
    d.ctx = makeCtx(id);
    const fail = (e) => { console.error(id, e); if (d.ctx) d.ctx.notice(tr("ui.layer_failed", "This layer failed to load")); };
    try { const r = d.on(d.ctx); if (r && r.catch) r.catch(fail); } catch (e) { fail(e); }
    saveState(); renderLayers(true);
  }
  function deactivate(id) {
    const d = defs[id]; if (!d || !on.has(id)) return;
    try { d.off(d.ctx); } catch (e) { console.error(id, e); }
    if (P.owner === id && panelOpen()) closePanel();
    dropItems(id);
    d.ctx.notice(""); d.ctx.clearDock(); d.ctx = null; on.delete(id);
    announce();
    saveState(); renderLayers(true);
  }
  function toggle(id) { on.has(id) ? deactivate(id) : activate(id); }
  let booting = true;
  // what is on is remembered per page (earthdar.on.<slug>: layer ids, as before the products): the products switched on by hand, by one of their layer ids
  function saveState() {
    if (booting) return;
    if (PRO) store.set("on." + CFG.slug, Object.keys(pst).filter((k) => pst[k].on && !PRO.start.includes(k)).map(tokenOf).filter(Boolean).join(","));
    else store.set("on." + CFG.slug, [...on].filter((id) => CFG.extras.includes(id)).join(","));
  }

  /* ---------- PRODUCTS ----------
     One row per product in the layer list (src/products.js). A product has views (connected tabs in the legend row: Visible | Infrared ...), sources (ONE cell in the
     legend row that opens a menu; the first is "Auto", which picks the best source for the place in view) and may sit in the Extras row. Underneath it switches the
     layers (radar, hdradar, gibs ...) on and off; they keep their ids, so ?layers=hdradar, stored state and Earthdar.activate("hdradar") are forwarded (PRO.fwd).
     <script id="earthdar-products">: { start: [keys on at open], soft: [keys of extras on at open that the visitor can switch off for good], std: [keys], extras: [keys], open: { key: { view?, views?, source? } }, fwd: { layerId: [key, role, viewOrSourceKey] },
       products: { key: { label, tip, box?, multi?, layers?, views?: [{ key, label, tip, layers, params?, ads?, sources? }], sources?: [{ key, label, tip, layers?, params?, box?, ads?, name?, pick?, gate? }] } } }
     pick = how Auto chooses: { type: "box", rules: [{ box: [[w,s,e,n]...], minZoom?, name, layers?, params? }], fallback } or { type: "lon", rules: [{ lon, name, params }] } (nearest sub-satellite longitude)
     multi = the views are options that can be on together (Relief: 3D + Shading).
     ads: false = not offered on a page whose ads flag is true (CFG.ads) and never picked by Auto there (build-pages.mjs leaves them out already; this is the second guard). */
  let PRO = null;
  try { PRO = JSON.parse($("earthdar-products").textContent); } catch (e) { PRO = null; }
  if (PRO) { PRO.fwd = PRO.fwd || {}; PRO.open = PRO.open || {}; }
  const pst = {};      // key -> { on, view, views (multi), source, active: [layer ids], psig: {id: params json}, resolved, pctx, srcEl, viewsEl, gate }
  let extrasOpen = store.get("extras." + CFG.slug, "0") === "1", applying = null;
  const boxHit = (c, boxes) => boxes.some((b) => c.lat >= b[1] && c.lat <= b[3] && [-360, 0, 360].some((k) => c.lng + k >= b[0] && c.lng + k <= b[2]));
  const lonGap = (a, b) => Math.abs(((a - b + 540) % 360) - 180);
  const okAds = (x) => !(CFG.ads && x.ads === false);
  const viewsOf = (P) => (P.views || []).filter(okAds);
  const viewOf = (P, st) => { const v = viewsOf(P); return v.find((x) => x.key === st.view) || v[0] || null; };
  const sourcesOf = (P, st) => { const v = P.multi ? null : viewOf(P, st); return ((v && v.sources) || P.sources || []).filter(okAds); };
  const dflt = (P, st) => (sourcesOf(P, st)[0] || { key: "auto" }).key;   // the source a product opens on: its first (Auto, or GFS on the forecast models)
  const productOf = (id) => Object.keys(pst).find((k) => pst[k].on && pst[k].active.includes(id));
  /** the layer id that stands for a product in earthdar.on.<slug> (its own layer, else its first) */
  function tokenOf(key) {
    const ids = Object.keys(PRO.fwd).filter((id) => PRO.fwd[id][0] === key);
    return ids.find((id) => PRO.fwd[id][1] === "self" || PRO.fwd[id][1] === "auto") || ids[0] || "";
  }
  function pickRule(pk) {
    const c = map.getCenter(), z = map.getZoom();
    const rules = pk.rules.filter(okAds);
    if (pk.type === "lon") { let best = null; rules.forEach((r) => { const d = lonGap(c.lng, r.lon); if (!best || d < best.d) best = { d, r }; }); return best ? best.r : pk.fallback || {}; }
    return rules.find((r) => boxHit(c, r.box) && (!r.minZoom || z >= r.minZoom)) || pk.fallback || {};
  }
  /** what is switched on for this product now: { layers, params, name, gate } */
  function resolve(key) {
    const P = PRO.products[key], st = pst[key];
    if (P.multi) {   // options: every chosen view at once
      const vs = viewsOf(P).filter((v) => st.views.includes(v.key)), layers = [], params = {};
      vs.forEach((v) => { v.layers.forEach((id) => { if (!layers.includes(id)) layers.push(id); }); Object.assign(params, v.params || {}); });
      return { layers, params, name: P.label, gate: null };
    }
    const v = viewOf(P, st), list = sourcesOf(P, st);
    const s = list.find((x) => x.key === st.source) || list[0] || {};
    let layers = s.layers || (v && v.layers) || P.layers || [], params = Object.assign({}, v && v.params, s.params), name = s.name || s.label || P.label;
    if (s.pick) { const hit = pickRule(s.pick); if (hit.name) name = hit.name; if (hit.layers) layers = hit.layers; if (hit.params) params = Object.assign({}, v && v.params, hit.params); }
    return { layers, params, name, gate: s.gate || null };
  }
  /** switch a product on; over = { view?, views?, source? } (an old link: ?layers=hdradar opens Radar on National 1 km); user = a click on its row */
  function startProduct(key, over, user) {
    const P = PRO.products[key]; if (!P || pst[key] && pst[key].on) return;
    const open = Object.assign({}, PRO.open[key] || {}, over || {}), k = "p." + CFG.slug + "." + key;
    const st = pst[key] = { on: true, view: store.get(k + ".view", open.view || (viewsOf(P)[0] || {}).key), source: store.get(k + ".source", open.source || "auto"), active: [], psig: {}, resolved: "" };
    if (open.view) st.view = open.view; if (open.source) st.source = open.source;   // the page's own topic (or the link) wins over what was remembered
    if (!viewsOf(P).some((x) => x.key === st.view)) st.view = (viewsOf(P)[0] || {}).key;
    if (!sourcesOf(P, st).some((x) => x.key === st.source)) st.source = dflt(P, st);
    if (P.multi) {
      const saved = store.get(k + ".views", ""), keys = viewsOf(P).map((v) => v.key);
      st.views = (open.views || (saved ? saved.split(",") : [keys[0]])).filter((x) => keys.includes(x));
      if (!st.views.length) st.views = keys.slice(0, 1);
    }
    st.pctx = makeCtx("product:" + key);
    // a regional product switched on by hand far from its region: the map flies there
    if (user && P.box && P.box.length === 1 && !nearRegion(P.box) && !boxHit(map.getCenter(), P.box)) { const b = P.box[0]; map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40, duration: 900, maxZoom: 8 }); }
    paintViews(key); applyProduct(key); saveState(); renderLayers(true);
  }
  function stopProduct(key) {
    const st = pst[key]; if (!st || !st.on) return;
    st.on = false;
    st.active.forEach((id) => deactivate(id)); st.active = []; st.psig = {};
    st.pctx.clearDock(); st.srcEl = null; st.viewsEl = null; delete pst[key]; saveState(); paintSources(); renderLayers(true); setGate();
  }
  function applyProduct(key) {
    const st = pst[key]; if (!st || !st.on) return;
    const r = resolve(key), ps = (id) => JSON.stringify(r.params[id] || {});
    applying = key;
    try {
      st.active.filter((id) => !r.layers.includes(id) || st.psig[id] !== ps(id)).forEach((id) => { deactivate(id); delete st.psig[id]; });
      st.active = st.active.filter((id) => on.has(id));
      Object.keys(r.params).forEach((id) => { CFG.params[id] = Object.assign({}, CFG.params[id] || {}, r.params[id]); });
      r.layers.forEach((id) => { if (!on.has(id)) activate(id); st.psig[id] = ps(id); if (!st.active.includes(id)) st.active.push(id); });
      st.active = r.layers.filter((id) => on.has(id));
    } finally { applying = null; }
    st.gate = r.gate; st.resolved = r.name;
    paintSources(); setGate(); renderLayers(true);
  }
  /** Auto sources follow the view: after a move, pick again (only a product whose source is Auto) */
  function refreshAuto() { Object.keys(pst).forEach((k) => { const st = pst[k]; if (st.on && !PRO.products[k].multi && st.source === "auto" && sourcesOf(PRO.products[k], st).length) applyProduct(k); }); }
  /** an old layer id (a link, stored state, Earthdar.activate) switches on its product on the view or source it stands for */
  function forward(id) {
    const f = PRO.fwd[id], key = f[0], P = PRO.products[key], over = {};
    if (f[1] === "view") { if (P.multi) over.views = [f[2]]; else over.view = f[2]; }
    else if (f[1] === "source" || f[1] === "auto") over.source = f[2];
    const st = pst[key];
    if (!st || !st.on) return startProduct(key, over);
    if (P.multi) { if (!st.views.includes(f[2]) && over.views) st.views.push(f[2]); }
    else { if (over.view) st.view = over.view; if (over.source) st.source = over.source; if (!sourcesOf(P, st).some((x) => x.key === st.source)) st.source = dflt(P, st); }
    paintViews(key); applyProduct(key);
  }

  // view tabs: connected tabs in the legend row, left of the Source cell (the bar under it stays the time). A multi product: each tab is an option (on / off).
  function paintViews(key) {
    const P = PRO.products[key], st = pst[key], vs = viewsOf(P);
    if (st.viewsEl) { st.viewsEl.remove(); st.viewsEl = null; }
    if (P.noTabs || vs.length < 2) return;   // noTabs: each page of the product is one view; the others have their own pages (Joe, 2026-12-08)
    const el = st.viewsEl = st.pctx.dock("views"); slot.ctl.prepend(el); el.dataset.title = P.label;
    const pressed = (v) => (P.multi ? st.views.includes(v.key) : v.key === st.view);
    el.innerHTML = '<div class="fl">' + esc(tr("ui.view", "View")) + '</div><div class="tabs' + (P.multi ? " multi" : "") + '" role="group" aria-label="' + esc(tr("ui.view_of", "{name} view", { name: P.label })) + '">' + vs.map((v) => '<button type="button" data-v="' + esc(v.key) + '" aria-pressed="' + pressed(v) + '" title="' + esc(v.tip) + '"><span>' + esc(v.label) + "</span></button>").join("") + "</div>";
    el.onclick = (e) => {
      const b = e.target.closest("button[data-v]"); if (!b) return;
      const k = "p." + CFG.slug + "." + key;
      if (P.multi) {
        const i = st.views.indexOf(b.dataset.v);
        if (i >= 0) { if (st.views.length < 2) return; st.views.splice(i, 1); } else st.views.push(b.dataset.v);   // one option always stays on
        store.set(k + ".views", st.views.join(","));
      } else {
        if (b.dataset.v === st.view) return;
        st.view = b.dataset.v; if (!(P.keepSource && sourcesOf(P, st).some((x) => x.key === st.source))) st.source = dflt(P, st);   // the forecast models (keepSource) stay chosen from view to view
        store.set(k + ".view", st.view); store.set(k + ".source", st.source);
      }
      el.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(P.multi ? st.views.includes(x.dataset.v) : x === b)));
      applyProduct(key);
    };
  }
  // The sources of a product are chosen in the Layers panel (js/fader.js, through Earthdar.stack), with the opacity and the order of each layer: the legend row
  // carries the colors, the units and the views only. (Until 2026-12-07 a "Source" cell sat in the legend row of every map.)
  function paintSources() { Object.keys(pst).forEach((k) => { const st = pst[k]; if (st.srcEl) { st.srcEl.remove(); st.srcEl = null; } }); sync(); stackChanged(); }
  function pickSource(k, id) {
    const st = pst[k]; if (!st || !st.on) return;
    const s = sourcesOf(PRO.products[k], st).find((x) => x.key === id); if (!s) return;
    st.source = id; store.set("p." + CFG.slug + "." + k + ".source", id);
    // a regional source: fly there when the view is somewhere else
    if (s.box && s.box.length === 1 && !boxHit(map.getCenter(), s.box)) { const bx = s.box[0]; map.fitBounds([[bx[0], bx[1]], [bx[2], bx[3]]], { padding: 40, duration: 900, maxZoom: 8 }); }
    applyProduct(k);
  }
  // a gated source (national 1 km radar has no loop): its map layers show only while the timeline is at Now
  if (PRO) new MutationObserver(() => setGate()).observe(slot.time, { subtree: true, attributes: true, attributeFilter: ["aria-pressed"] });
  function setGate() {
    if (!PRO) return;
    const ids = [];
    Object.keys(pst).forEach((k) => { if (pst[k].on && pst[k].gate) ids.push(...pst[k].gate); });
    if (!ids.length) return;
    const now = slot.time.querySelector('[data-a="now"]'), atNow = !now || now.getAttribute("aria-pressed") !== "false";
    ids.forEach((id) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", atNow ? "visible" : "none"); });
  }
  if (PRO) map.on("idle", () => setGate());

  // the layer list: standard rows, then one Extras row that opens the rest (check boxes)
  let proSig = "", extrasTouched = false;
  // PRO.soft = the extras that a page switches on at open but lets the visitor switch off for good (the storm warnings on the radar pages)
  const isSoft = (k) => !!(PRO && PRO.soft && PRO.soft.includes(k));
  const softOff = () => { const a = store.get("off." + CFG.slug, "").split(",").filter(Boolean); return PRO && PRO.soft ? a.filter((k) => PRO.soft.includes(k)) : []; };
  function softMark(k, off) { const a = softOff().filter((x) => x !== k); if (off) a.push(k); store.set("off." + CFG.slug, a.join(",")); }
  function renderProducts() {
    const nav = $("layers");
    const sig = PRO.std.concat(PRO.extras).map((k) => k + (pst[k] && pst[k].on ? 1 : 0)).join(",") + extrasOpen + extrasTouched + multi;   // moves and idles call this often: redraw only on a change (a tooltip over a row must survive)
    if (sig === proSig && nav.children.length) return;
    proSig = sig; nav.innerHTML = "";
    const rows = PRO.std.length + (PRO.extras.length ? 1 : 0);
    nav.hidden = rows < 2; slot.chip.hidden = true;
    const row = (key, overlay) => {
      const P = PRO.products[key], b = document.createElement("button");
      b.type = "button"; b.setAttribute("aria-pressed", String(!!(pst[key] && pst[key].on))); b.title = P.tip;
      b.className = overlay ? "sw-row" : "ra-row"; b.innerHTML = "<span>" + esc(P.label) + "</span><i></i>";
      b.onclick = () => { const was = !!(pst[key] && pst[key].on); was ? stopProduct(key) : startProduct(key, null, true); if (isSoft(key)) softMark(key, was); if (phone()) nav.classList.remove("open"); };
      return b;
    };
    PRO.std.forEach((k) => nav.appendChild(row(k, multi)));   // combined layers: every row is a check box (it adds to the map instead of replacing it)
    if (PRO.extras.length) {
      const h = document.createElement("div"); h.className = "xhead"; h.textContent = tr("ui.add_to_map", "Add to the map"); h.title = tr("ui.extras_tip", "Layers that are not part of the standard set, in one place");
      nav.appendChild(h); PRO.extras.forEach((k) => nav.appendChild(row(k, true)));
    }
    const act = PRO.std.concat(PRO.extras).find((k) => pst[k] && pst[k].on);
    slot.chip.innerHTML = '<button type="button" class="chip" aria-haspopup="true" title="' + esc(tr("chrome.layers", "Layers")) + '"><span>' + esc(act ? PRO.products[act].label : tr("chrome.layers", "Layers")) + '</span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 8l4-4 4 4z"/></svg></button>';
    slot.chip.firstChild.onclick = (e) => { e.stopPropagation(); nav.classList.toggle("open"); };
    sync();
  }

  /* ---------- the layer list ---------- */
  const info = (id) => { const d = defs[id] || {}, c = CFG.defs[id] || {}; return { label: c.label || d.label || id, title: c.title || d.title || c.label || d.label || id, region: c.region || null, help: d.help || "", kind: d.kind }; };
  const lonHit = (a0, a1, b0, b1) => [-360, 0, 360].some((k) => a0 + k <= b1 && a1 + k >= b0);
  /** is the view on or around one of the region boxes [w, s, e, n]: they overlap, and the view is not wider than about 4x the region (regions count as at least 6 degrees) */
  function nearRegion(boxes) {
    const b = map.getBounds(), c = map.getCenter(), w = b.getWest(), s = b.getSouth(), n = b.getNorth();
    let e = b.getEast(); if (e < w) e += 360;
    const view = Math.max((e - w) * Math.cos(c.lat * RAD), n - s);
    return boxes.some(([bw, bs, be, bn]) => { const size = Math.max((be - bw) * Math.cos(((bs + bn) / 2) * RAD), bn - bs, 6); return view <= 4 * size && lonHit(w, e, bw, be) && s <= bn && n >= bs; });
  }
  let sig = "";
  function renderLayers(force) {
    if (force) stackChanged();
    if (PRO) return renderProducts(force);
    const nav = $("layers");
    const ids = CFG.layers.concat(CFG.extras).filter((id) => id !== "forecast" && defs[id] && (on.has(id) || !info(id).region || nearRegion(info(id).region)));
    on.forEach((id) => { if (!ids.includes(id) && id !== "forecast") ids.push(id); });
    const s = ids.map((id) => id + (on.has(id) ? "1" : "0")).join(",") + multi;
    if (s === sig && !force) return;
    sig = s; nav.innerHTML = "";
    nav.hidden = ids.length < 2; slot.chip.hidden = true;
    // one exclusive group first (the maps of this page), then the overlays you can add (check boxes)
    const first = ids.filter((id) => info(id).kind === "field" || CFG.layers.includes(id)), rest = ids.filter((id) => !first.includes(id));
    const mk = (id, overlay) => {
      const i = info(id), b = document.createElement("button");
      b.type = "button"; b.setAttribute("aria-pressed", String(on.has(id))); b.title = i.help ? i.title + ": " + i.help : i.title;
      b.className = overlay ? "sw-row" : "ra-row"; b.innerHTML = "<span>" + esc(i.label) + "</span><i></i>";
      b.onclick = () => { toggle(id); if (phone()) nav.classList.remove("open"); };
      return b;
    };
    first.forEach((id) => nav.appendChild(mk(id, multi)));
    if (rest.length && first.length) nav.appendChild(document.createElement("hr"));
    rest.forEach((id) => nav.appendChild(mk(id, true)));
    // the phone chip names what is on
    const act = first.find((id) => on.has(id)) || ids.find((id) => on.has(id));
    slot.chip.innerHTML = '<button type="button" class="chip" aria-haspopup="true" title="' + esc(tr("chrome.layers", "Layers")) + '"><span>' + esc(act ? info(act).label : tr("chrome.layers", "Layers")) + '</span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 8l4-4 4 4z"/></svg></button>';
    slot.chip.firstChild.onclick = (e) => { e.stopPropagation(); nav.classList.toggle("open"); };
    sync();
  }
  document.addEventListener("click", (e) => { const nav = $("layers"); if (nav.classList.contains("open") && !nav.contains(e.target) && !slot.chip.contains(e.target)) nav.classList.remove("open"); });


  /* ---------- the stack: every layer that is on, with its place in the pile and its own opacity ----------
     Earthdar.stack is what the Layers panel (js/fader.js) shows and changes. One item per product that is on (per layer on a page without products).
       items()                 top first: { key, label, opacity (0..1), layers: [layer ids], sources?: [{ id, label, title, far }], source?, resolved?, tl (has a time bar), tlOn (its time bar is the one shown) }
       move(key, +1 | -1)      one place up or down the pile        setOpacity(key, 0..1, done)       setSource(key, id)       focus(key) the time bar follows this item
       multi() / setMulti(b)   combine layers: a map (a "field") adds to the others instead of replacing them       reset() the order and the opacities as designed
       factorOf(mapLayerId), factorOfLayer(layerId)   the opacity factor of the item a map layer belongs to (fader.js multiplies it in)
     Who owns a map layer: every layer file adds its layers through ctx.map, which is the map behind a thin Proxy that notes the owner (ownedMap); the frames of a
     timeline are noted in timeline(). The order of the pile, bottom to top, when the visitor has not arranged it: pictures of the ground and the clouds, forecast
     fields, rain pictures, lines and areas, points. So the radar lies over the satellite picture and the warnings lie over the radar, whatever was switched on first.
     restack() moves the map layers into that order, each within its band (under the base map's labels, or over them: where its layer file put it). */
  const ownerOf = new Map();          // map layer id -> registry layer id
  let multi = CFG.ui ? true : store.get("multi", "0") === "1";   // the main radar: every layer is a switch of its own (js/radar-ui.js)
  const readJ = (k) => { try { const o = JSON.parse(store.get(k, "{}")); return o && typeof o === "object" ? o : {}; } catch (e) { return {}; } };
  const opac = readJ("op"), savedRank = readJ("rank");
  function ownedMap(id) {
    if (typeof Proxy === "undefined" || /^product:/.test(id)) return map;
    const bound = new Map();
    const add = (layer, before) => { if (layer && layer.id) ownerOf.set(layer.id, id); const r = map.addLayer(layer, before); queueStack(); return r; };
    const remove = (lid) => { ownerOf.delete(lid); return map.removeLayer(lid); };
    return new Proxy(map, { get(t, k) {
      if (k === "addLayer") return add;
      if (k === "removeLayer") return remove;
      const v = t[k];
      if (typeof v !== "function") return v;
      let f = bound.get(k); if (!f || f.src !== v) { f = v.bind(t); f.src = v; bound.set(k, f); }   // fader.js and basemaps.js replace methods of the map: follow them
      return f;
    } });
  }
  const BASE_PIC = /^(satellite|infrared|truecolor|nightlights|seafloor|landcover|hillshade|elevation|terrain3d|contours|snow|clouds|sst|chlorophyll|salinity)$/, RAIN_PIC = /^(radar|hdradar|nowcast|satrain|hk-rain|sg-rain)$/;
  const rankOfLayer = (id) => (BASE_PIC.test(id) ? 10 : RAIN_PIC.test(id) ? 30 : (defs[id] || {}).kind === "field" ? 20 : (defs[id] || {}).kind === "points" ? 50 : 40);
  const keyOfLayer = (id) => (PRO && productOf(id)) || id;
  function stackItems() {
    const items = [];
    if (PRO) Object.keys(pst).forEach((k) => {
      const st = pst[k]; if (!st.on || !st.active.length) return;
      const it = { key: k, label: PRO.products[k].label, layers: st.active.slice() }, list = PRO.products[k].multi ? [] : sourcesOf(PRO.products[k], st);
      if (list.length > 1) { it.sources = list.map((x) => ({ id: x.key, label: x.key === "auto" ? tr("ui.auto", "Auto") : x.label, title: x.tip || "", far: !!(x.box && !nearRegion(x.box)) })); it.source = (list.find((x) => x.key === st.source) || list[0]).key; it.resolved = st.resolved || ""; }
      items.push(it);
    });
    const used = new Set(); items.forEach((it) => it.layers.forEach((l) => used.add(l)));
    on.forEach((id) => { if (!used.has(id) && defs[id]) items.push({ key: id, label: info(id).label, layers: [id] }); });
    const shown = ctrls.length ? ctrls[ctrls.length - 1].root.dataset.layer : null, timed = new Set(ctrls.map((k) => k.root.dataset.layer));
    items.forEach((it, i) => {
      it.rank = savedRank[it.key] != null ? Number(savedRank[it.key]) : Math.max.apply(null, it.layers.map(rankOfLayer)); it.at = i;
      it.opacity = opac[it.key] != null ? Math.max(0, Math.min(1, Number(opac[it.key]))) : 1;
      it.tl = it.layers.some((l) => timed.has(l)); it.tlOn = it.layers.includes(shown);
    });
    return items.sort((x, y) => y.rank - x.rank || y.at - x.at);
  }
  let stackQ = 0, stackT = 0;
  groupLegend = () => {
    const kids = [...legendEl.children];
    kids.forEach((c) => { c.style.order = ""; c.removeAttribute("data-group"); });
    const vis = kids.filter((c) => !c.hidden && c.dataset.layer), keyOf = (c) => (/^product:/.test(c.dataset.layer) ? c.dataset.layer.slice(8) : keyOfLayer(c.dataset.layer));
    const items = stackItems(), order = items.map((it) => it.key), at = (k) => (order.indexOf(k) < 0 ? 99 : order.indexOf(k)), keys = [];
    vis.forEach((c) => { const k = keyOf(c); if (!keys.includes(k)) keys.push(k); });
    legendEl.classList.toggle("groups", keys.length > 0);   // always named: a color bar without a name says nothing
    const base = (c) => ({ units: 2, views: 4, source: 5 })[c.dataset.name] || 0;
    keys.sort((a, b) => at(a) - at(b)).forEach((k, gi) => {
      const mine = vis.filter((c) => keyOf(c) === k).sort((a, b) => base(a) - base(b)), it = items[at(k)];
      mine.forEach((c) => { c.style.order = String(gi * 10 + base(c)); });
      mine[0].dataset.group = (it && it.label) || (defs[k] || {}).label || k;
    });
  };
  function queueStack() { if (stackQ) return; stackQ = requestAnimationFrame(() => { stackQ = 0; restack(); }); }
  function stackChanged() { if (stackT) return; stackT = setTimeout(() => { stackT = 0; queueStack(); groupLegend(); try { window.dispatchEvent(new CustomEvent("earthdar:stack")); } catch (e) { /* old browser */ } }, 0); }
  // Two bands: under the base map's labels (pictures: the radar, a forecast field) and over them (areas, lines and points drawn on top: warnings, quakes). A layer
  // stays in the band its layer file put it in (home), with one exception: an item placed BELOW an item that has layers under the labels goes under the labels too,
  // or it could not be below it (the warnings moved under the radar). Within an item the layers keep the order their file gave them.
  const home = new Map();   // map layer id -> 0 (under the labels) | 1 (over them), as first seen
  function restack() {
    if (!ownerOf.size) return;
    let ids; try { ids = map.getLayersOrder ? map.getLayersOrder() : map.getStyle().layers.map((l) => l.id); } catch (e) { return; }
    const cut = ids.findIndex((id) => { if (ownerOf.has(id)) return false; const l = map.getLayer(id); return !!l && l.type === "symbol"; });   // the base map's first label layer
    ids.forEach((id, i) => { if (ownerOf.has(id) && !home.has(id)) home.set(id, CFG.ui && /^(line|fill)$/.test((map.getLayer(id) || {}).type) ? 0 : cut < 0 || i > cut ? 1 : 0); });   // the main radar: the outlines of warnings pass under the town names
    if (home.size > ownerOf.size + 40) home.forEach((v, id) => { if (!ownerOf.has(id)) home.delete(id); });
    const under = [], over = []; let ceil = 1;
    stackItems().forEach((it) => {   // top first
      const mine = ids.filter((id) => it.layers.includes(ownerOf.get(id))), u = [], o = [];
      mine.forEach((id) => { (cut >= 0 && Math.min(home.get(id), ceil) === 0 ? u : o).push(id); });
      under.unshift.apply(under, u); over.unshift.apply(over, o);
      if (u.length) ceil = 0;
    });
    const placed = new Set(under.concat(over)), same = (x, y) => x.length === y.length && x.every((id, i) => id === y[i]);
    const curU = cut < 0 ? [] : ids.slice(0, cut).filter((id) => placed.has(id)), curO = (cut < 0 ? ids : ids.slice(cut + 1)).filter((id) => placed.has(id));
    try {
      if (!same(under, curU)) under.forEach((id) => map.moveLayer(id, ids[cut]));
      if (!same(over, curO)) over.forEach((id) => map.moveLayer(id));
    } catch (e) { console.error("restack", e); }
  }
  const saveStack = () => { store.set("op", JSON.stringify(opac)); store.set("rank", JSON.stringify(savedRank)); };
  const opacityChanged = () => { try { window.dispatchEvent(new CustomEvent("earthdar:opacity")); } catch (e) { /* old browser */ } };
  const stack = {
    items: stackItems,
    move(key, dir) {
      const list = stackItems().reverse(), i = list.findIndex((x) => x.key === key), j = i + dir;   // bottom to top
      if (i < 0 || j < 0 || j >= list.length) return;
      const x = list[i]; list[i] = list[j]; list[j] = x;
      list.forEach((it, n) => { savedRank[it.key] = (n + 1) * 10; });
      saveStack(); restack(); stackChanged();
    },
    setOpacity(key, v, done) { v = Math.max(0, Math.min(1, Number(v))); if (v === 1) delete opac[key]; else opac[key] = v; if (done) saveStack(); opacityChanged(); },
    setSource(key, id) { if (PRO) pickSource(key, id); },
    focus(key) { const it = stackItems().find((x) => x.key === key); if (it) focusTimeline(it.layers); },
    multi: () => multi,
    setMulti(v) {
      multi = !!v; store.set("multi", multi ? "1" : "0");
      if (!multi) {   // back to one map at a time: the newest one stays
        const f = [...on].filter((o) => defs[o] && defs[o].kind === "field"), keep = f[f.length - 1], kk = keep && PRO && productOf(keep);
        f.slice(0, -1).forEach((o) => { if (!on.has(o)) return; const k = PRO && productOf(o); if (k && k === kk) return; if (k) stopProduct(k); else deactivate(o); });
      }
      proSig = ""; renderLayers(true); stackChanged();
    },
    reset() { Object.keys(opac).forEach((k) => delete opac[k]); Object.keys(savedRank).forEach((k) => delete savedRank[k]); saveStack(); restack(); opacityChanged(); stackChanged(); },
    factorOfLayer: (id) => { const v = opac[keyOfLayer(id)]; return v != null ? Math.max(0, Math.min(1, Number(v))) : 1; },
    factorOf: (mapLayerId) => { const o = ownerOf.get(mapLayerId); return o ? stack.factorOfLayer(o) : 1; },
  };

  /* ---------- tooltips: the one-line title of a row, tab, source or menu item, drawn in our own square box; on touch there is no hover ---------- */
  (function () {
    const tip = document.createElement("div"); tip.id = "tip"; tip.setAttribute("role", "tooltip"); tip.hidden = true; stage.appendChild(tip);
    let timer = null, cur = null;
    const hide = () => { clearTimeout(timer); if (cur && cur.dataset.tip) { cur.setAttribute("title", cur.dataset.tip); delete cur.dataset.tip; } cur = null; tip.hidden = true; };
    const show = () => {
      if (!cur || !cur.isConnected) return hide();
      const txt = cur.getAttribute("title"); if (!txt) return;
      cur.dataset.tip = txt; cur.removeAttribute("title"); tip.textContent = txt; tip.hidden = false;
      const a = cur.getBoundingClientRect(), s = stage.getBoundingClientRect(), w = tip.offsetWidth, h = tip.offsetHeight;
      const side = cur.closest("#layers") && !phone();
      let left = side ? a.right - s.left + 6 : a.left - s.left + a.width / 2 - w / 2, top = side ? a.top - s.top + (a.height - h) / 2 : a.top - s.top - h - 8;
      if (!side && top < 4) top = a.bottom - s.top + 8;
      tip.style.left = Math.max(4, Math.min(left, s.width - w - 4)) + "px"; tip.style.top = Math.max(4, top) + "px";
    };
    document.addEventListener("mouseover", (e) => { if (phone() || window.matchMedia("(hover: none)").matches) return; const t = e.target.closest && e.target.closest("#layers [title], #menu [title], #legend [title], #bar [title]"); if (t === cur) return; hide(); if (!t) return; cur = t; timer = setTimeout(show, 350); });
    document.addEventListener("mouseout", (e) => { if (cur && !cur.contains(e.relatedTarget)) hide(); });
    document.addEventListener("click", hide, true);
  })();

  function reload(id) { if (on.has(id)) { deactivate(id); activate(id); } }
  // the public activate / deactivate take the old layer ids: on a page with products they switch the product of that layer (on its view or source)
  const apiActivate = (id) => { if (PRO && PRO.fwd[id] && PRO.products[PRO.fwd[id][0]]) forward(id); else activate(id); };
  const apiDeactivate = (id) => { const k = PRO && PRO.fwd[id] && PRO.fwd[id][0]; if (k && pst[k] && pst[k].on) stopProduct(k); else deactivate(id); };
  // the switches of the main radar's Layers panel (js/radar-ui.js): every product of the page, and the product a part of a layer belongs to
  const products = () => (PRO ? PRO.std.concat(PRO.extras).map((k) => ({ key: k, label: PRO.products[k].label, tip: PRO.products[k].tip || "", on: !!(pst[k] && pst[k].on) })) : []);
  const toggleProduct = (k) => { const was = !!(pst[k] && pst[k].on); was ? stopProduct(k) : startProduct(k, null, true); if (isSoft(k)) softMark(k, was); };
  const keyOf = (layer) => (/^product:/.test(layer) ? layer.slice(8) : (PRO && productOf(layer)) || (PRO && PRO.fwd[layer] && PRO.fwd[layer][0]) || layer);
  window.Earthdar = { products, toggleProduct, keyOf, near: () => near, locate: geoCtl, openPanel: (o) => openPanel("ui", o), closePanel: () => { if (panelOpen()) closePanel(); }, map, active: () => Array.from(on), register, activate: apiActivate, deactivate: apiDeactivate, reload, esc, store, getJSON, notice, page: CFG, isGlobe, RAD, openMenu, stack };
  window.addEventListener("DOMContentLoaded", boot);
  if (document.readyState !== "loading") setTimeout(boot, 0);
  let booted = false;
  function boot() {
    if (booted) return; booted = true;
    // layers register in their own files, which load after this one; start them once the style is ready
    const start = () => {
      const q = new URLSearchParams(location.search).get("layers");
      if (PRO) {
        // an old link (?layers=hdradar) opens the product of that layer on its view or source; otherwise the page's products, then what was switched on by hand
        let linked = false;
        if (q) q.split(",").forEach((id) => { if (PRO.fwd[id] && PRO.products[PRO.fwd[id][0]]) { forward(id); linked = true; } else if (defs[id] && !PRO.fwd[id]) { activate(id); linked = true; } });
        if (!linked) {
          CFG.layers.filter((id) => !PRO.fwd[id] && defs[id]).forEach(activate);   // a layer with no product (the retired Point Forecast) runs as before
          const off = softOff();   // a default-on extra that the visitor switched off stays off (earthdar.off.<slug>)
          PRO.start.forEach((k) => { if (!off.includes(k)) startProduct(k); });
          store.get("on." + CFG.slug, "").split(",").forEach((id) => { const f = PRO.fwd[id]; if (f && PRO.products[f[0]] && !(pst[f[0]] && pst[f[0]].on)) startProduct(f[0]); });
        }
      }
      else if (q) q.split(",").filter((x) => defs[x]).forEach(activate);
      else { CFG.layers.forEach(activate); store.get("on." + CFG.slug, "").split(",").filter((x) => CFG.extras.includes(x) && defs[x]).forEach(activate); }
      booting = false; saveState(); renderLayers(true);
      if (PRO) { let t = null; map.on("moveend", () => { clearTimeout(t); t = setTimeout(refreshAuto, 350); }); }
      // regional layers come and go with the view: after every move, and once the map has its real size (first idle)
      map.on("moveend", () => renderLayers(false)); map.on("idle", () => renderLayers(false)); map.on("resize", () => { renderLayers(false); sync(); });
    };
    if (styleReady) start(); else onStyle = start;
    // the (i) starts minimized; Terms, Sources and API live inside it
    const closeAttrib = () => { const at = document.querySelector(".maplibregl-ctrl-attrib"); if (at) { at.classList.remove("maplibregl-compact-show"); at.removeAttribute("open"); } };
    closeAttrib(); map.once("load", closeAttrib); map.once("idle", closeAttrib);
  }
})();
