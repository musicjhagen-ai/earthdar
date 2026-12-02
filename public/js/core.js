/* Earthdar core: the map (a 3D globe by default, or flat), the layer registry, and the whole map-page interface.

   THE INTERFACE (one shell for every map page; nothing in a layer file needs to draw its own chrome)
     top bar   brand | page title | Maps | search                       (template)
     left      #layers   the layer list: one connected vertical strip, active = green; overlays have a check box. A phone shows one chip
                         (bottom bar, names the active layer) that opens the same list upward. Hidden when the page has one layer.
     right     map controls, one connected column: + - | Globe Flat | Locate | Base map (basemaps.js adds the last one)
     right     #panel    ONE side panel (a bottom sheet on a phone): place forecast, item list, item detail. Esc = back, then close.
     bottom    #bar      ONE bar: timeline (Play, step, scrubber, time + age, Now) and/or the filter tabs of a live feed
     bottom    #legend   directly above the bar, bottom-right: color bar + a unit button that cycles units
   Every map page is static HTML (build-pages.mjs) that carries its configuration as JSON in <script id="earthdar-page">:
     { slug, title, cat, layers: [ids switched on at open], extras: [ids offered in the list], view: {center, zoom}, params: {layerId: {...}}, defs: {id: {label, title, region?}} }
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
     ctx.transport({ count, nowIndex, onScrub(i), onToggle(), onStep(d), onNow() })
                                           the same bar for a layer that draws its own frames (wind fields, nowcast). Returns { update({ index, playing, text, sub }), destroy() }.
     ctx.legend({ key?, lo, hi, grad | draw(canvas) | gibs, unit, onUnit() })
                                           the color bar above the bar. grad = CSS gradient; draw(canvas) paints your own (150 x 12); lo / hi = the end labels; gibs = the name of a NASA GIBS
                                           colormap ("GHRSST_Sea_Surface_Temperature"): the core fetches it and draws its bar with the end values and units. unit = the label of the unit button
                                           (it keeps its case; click calls onUnit(), then update({ unit })). A legend with the same key on two layers is drawn once. Returns { update(spec), remove() }.
     ctx.filters([{ key, label, options: [[value, text, { color, title }?], ...], value, multi?, phone?, onChange }], { readout: true })
                                           the filter tabs of a live feed in the bottom bar: one connected group per entry (label = the tooltip). A group calls onChange(value, all);
                                           multi = every option is a toggle (value = an array, onChange(value, isOn, all)); option.color = a small square of the data color in front of the word;
                                           option.title = its tooltip; phone: false hides the group on a phone (the bar there is one row that scrolls sideways).
                                           With readout a text cell follows. Returns { set(key, value), get(key), readout(html, title?), remove() }.
     ctx.setItems(items, { noun, label?, sorts: [[name, compare]], empty, onOpen(item) })
                                           this layer's items as a LIST in the panel. Every layer has its own list: with more than one layer on, the core shows them in one list with a section
                                           per layer (label = the section name, default the layer's name); sort tabs are shared by name. A re-sent list keeps the scroll position. A List tab is added to the bar.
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
  let proj = store.get("proj", "globe") === "flat" ? "mercator" : "globe";
  const box = $("map"), W = box.clientWidth || window.innerWidth, H = box.clientHeight || window.innerHeight;
  // a whole-Earth view is scaled to the free part of the screen (the bottom bar takes about 70 px)
  const startZoom = CFG.view.zoom < 3 ? CFG.view.zoom + Math.log2(Math.max(0.45, Math.min(1.7, Math.min(W, H - 70) / 740))) : CFG.view.zoom;
  const minZ = () => (proj === "globe" ? 0.4 : 1);
  const map = new maplibregl.Map({
    container: "map", style: "https://tiles.openfreemap.org/styles/liberty",
    center: CFG.view.center, zoom: Math.max(minZ(), startZoom), minZoom: minZ(), maxZoom: 14,
    attributionControl: { compact: true, customAttribution: 'Provided as is, no warranty. Not for safety-critical use. · <a href="/terms">Terms</a> · <a href="/sources">Sources</a> · <a href="/api" rel="nofollow">API</a>' },
    hash: "view",
  });
  let styleReady = false, onStyle = null;
  map.once("style.load", () => { map.setProjection({ type: proj }); styleReady = true; if (onStyle) onStyle(); });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");

  class ProjControl {
    onAdd() {
      const c = (this.el = document.createElement("div"));
      c.className = "maplibregl-ctrl maplibregl-ctrl-group ctrl-proj";
      const ic = (inner) => '<svg viewBox="0 0 20 20" fill="none" stroke="#000" stroke-width="1.5" aria-hidden="true">' + inner + "</svg>";
      c.innerHTML =
        '<button type="button" data-p="globe" title="Globe" aria-label="Globe">' + ic('<circle cx="10" cy="10" r="7.5"/><ellipse cx="10" cy="10" rx="3.2" ry="7.5"/><path d="M2.5 10h15"/>') + "</button>" +
        '<button type="button" data-p="mercator" title="Flat map" aria-label="Flat map">' + ic('<rect x="2.5" y="4.5" width="15" height="11"/><path d="M2.5 10h15M8 4.5v11M13 4.5v11"/>') + "</button>";
      c.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) setProj(b.dataset.p); });
      this.paint(); return c;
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
  const targetPad = () => ({ top: 0, left: 0, right: panelW(), bottom: Math.max(0, bottomEl.offsetHeight - 20 + (panelOpen() && phone() ? panelEl.offsetHeight : 0)) });
  let lastPad = "";
  const pad = () => {
    const p = targetPad(), k = JSON.stringify(p); if (k === lastPad) return;
    if (map.isMoving()) { map.once("moveend", pad); return; }   // setting the padding would stop a move in progress
    lastPad = k; map.setPadding(p);
  };
  const sync = () => {
    const has = (el) => [...el.children].some((c) => !c.hidden);
    legendEl.hidden = !has(legendEl);
    barEl.hidden = !(has(slot.time) || has(slot.ctl) || (!slot.chip.hidden && phone()));
    rootStyle.setProperty("--barh", (barEl.hidden ? 0 : barEl.offsetHeight) + "px");
  };
  if (window.ResizeObserver) {
    new ResizeObserver(() => { rootStyle.setProperty("--dock-h", bottomEl.offsetHeight + "px"); rootStyle.setProperty("--barh", (barEl.hidden ? 0 : barEl.offsetHeight) + "px"); pad(); }).observe(bottomEl);
    new ResizeObserver(() => rootStyle.setProperty("--barh", (barEl.hidden ? 0 : barEl.offsetHeight) + "px")).observe(barEl);
    new ResizeObserver(() => { if (panelOpen() && phone()) pad(); }).observe(panelEl);
  }

  /* ---------- small popup menu (base map, ...) ---------- */
  let menuAnchor = null;
  function closeMenu() { menuEl.hidden = true; menuAnchor = null; }
  function openMenu(anchor, items, pick, side) {
    if (menuAnchor === anchor && !menuEl.hidden) return closeMenu();
    menuAnchor = anchor;
    menuEl.innerHTML = items.map((it) => '<button type="button" role="menuitem" data-id="' + esc(it.id) + '" aria-pressed="' + !!it.on + '" title="' + esc(it.title || it.label) + '">' + esc(it.label) + "</button>").join("");
    menuEl.hidden = false;
    const a = anchor.getBoundingClientRect(), s = stage.getBoundingClientRect();
    menuEl.style.left = menuEl.style.right = menuEl.style.top = menuEl.style.bottom = "auto";
    if (side === "right") { menuEl.style.right = (s.right - a.left + 6) + "px"; menuEl.style.top = (a.top - s.top) + "px"; }
    else { menuEl.style.left = (a.left - s.left) + "px"; menuEl.style.bottom = (s.bottom - a.top + 6) + "px"; }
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
    if (d.link && /^https:\/\//.test(d.link.href)) { const a = document.createElement("a"); a.className = "ext"; a.href = d.link.href; a.target = "_blank"; a.rel = "noopener"; a.innerHTML = esc(d.link.label || "Details") + " &#8599;"; pb.appendChild(a); }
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
    header(multi ? total.toLocaleString() + " items" : total.toLocaleString() + " " + (first.noun || "items"), false);
    const labels = []; owners.forEach(([, l]) => (l.opts.sorts || []).forEach((s) => { if (!labels.includes(s[0])) labels.push(s[0]); }));
    if (!labels.includes(sortLabel)) sortLabel = labels[0] || null;
    const pb = bodyEl();
    const rowOf = (it) => '<button type="button" class="row" data-id="' + esc(it.id) + '"><i class="badge" style="background:' + esc(String(it.badgeColor || "var(--sky-2)").split(";")[0]) + ";color:" + esc(it.badgeText || (it.badgeColor ? contrast(it.badgeColor) : "#000")) + '">' + esc(it.badge) + '</i><span class="t">' + esc(it.title) + '</span><span class="s">' + esc(it.sub) + "</span></button>";
    let html = labels.length > 1 ? '<div class="tabs sorts" role="group" aria-label="Sort">' + labels.map((s) => '<button type="button" data-s="' + esc(s) + '" aria-pressed="' + (s === sortLabel) + '">' + esc(s) + "</button>").join("") + "</div>" : "";
    let shown = 0;
    owners.forEach(([id, l]) => {
      const sorts = l.opts.sorts || [], cmp = (sorts.find((s) => s[0] === sortLabel) || sorts[0] || [])[1];
      const arr = l.items.slice(); if (cmp) arr.sort(cmp);
      if (multi) html += '<div class="lh"><span>' + esc(ownerLabel(id, l.opts)) + "</span><b>" + arr.length.toLocaleString() + "</b></div>";
      if (arr.length) html += '<div class="rows">' + arr.slice(0, 200).map(rowOf).join("") + "</div>";
      else if (multi) html += '<p class="sub empty">' + esc(l.opts.empty || "Nothing to show") + "</p>";
      shown += arr.length;
    });
    if (!shown && !multi) html += '<p class="sub empty">' + esc(first.empty || "Nothing to show") + "</p>";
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
    lists.set(owner, { items: newItems, opts: opts || {} }); P.list = true;
    if (!listBtn) {
      const w = document.createElement("div"); w.className = "dock-part list-tab";
      w.innerHTML = '<div class="tabs"><button type="button" title="List">List</button></div>';
      slot.ctl.insertBefore(w, slot.ctl.firstChild); listBtn = w.querySelector("button"); sync();
      listBtn.onclick = () => { if (panelOpen() && P.mode === "list") closePanel(); else { store.set("list.closed", "0"); showList(); } };
    }
    if (P.mode === "list") showList(true);
    else if (!P.mode && !phone() && store.get("list.closed", "0") !== "1") showList();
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
    const pb = bodyEl(); pb.onclick = null; pb.innerHTML = '<div class="sect"><p class="sub">Loading</p></div>';
    const pf = footEl(); pf.hidden = false;
    pf.innerHTML = '<div class="tabs"><button type="button" class="cycle" data-u="t" title="Units">' + (units.t === "F" ? "°F" : "°C") + '</button><button type="button" class="cycle" data-u="w" title="Units">' + WU[units.w][1] + '</button></div><span class="src"></span>';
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
    } catch (e) { if (seq === pointSeq) setSection("9", '<p class="sub">Forecast unavailable here</p>'); }
  }
  function showPointData(d, seq) {
    if (!d || seq !== pointSeq) return;
    const now = d.series[0], rows = d.series.filter((_, i) => i % 3 === 0).slice(0, 9);
    setSection("9",
      '<div class="now"><b>' + T(now.temp) + "</b><span>" + esc(sym(now.symbol)) + "</span></div>" +
      '<dl class="kv"><dt>Wind</dt><dd>' + Wd(now.wind) + " " + WU[units.w][1] + "</dd><dt>Humidity</dt><dd>" + Math.round(now.rh) + "%</dd><dt>Pressure</dt><dd>" + Math.round(now.pres) + " hPa</dd><dt>Cloud</dt><dd>" + Math.round(now.cloud) + "%</dd></dl>" +
      '<table class="fc"><tr><th>Time</th><th>Temp</th><th>Wind</th><th>Rain</th></tr>' + rows.map((r) => "<tr><td>" + new Date(r.time).toLocaleTimeString([], { hour: "numeric" }) + "</td><td>" + T(r.temp) + "</td><td>" + Wd(r.wind) + "</td><td>" + (r.precip ? r.precip.toFixed(1) + " mm" : "") + "</td></tr>").join("") + "</table>");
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
    header(m ? m[1].replace(/<[^>]+>/g, "") : "Details", false);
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
  function showNewest() { ctrls.forEach((k, i) => { k.root.hidden = i < ctrls.length - 1; }); sync(); }
  function transport(ctx, o) {
    const root = ctx.dock("tl");
    root.innerHTML =
      '<div class="tabs"><button type="button" data-a="prev" title="Back (Left arrow)" aria-label="Back">' + I.prev + '</button><button type="button" data-a="play" class="play" title="Play (Space)" aria-label="Play">' + I.play + '</button><button type="button" data-a="next" title="Forward (Right arrow)" aria-label="Forward">' + I.next + "</button></div>" +
      '<div class="scrub"><input type="range" min="0" max="' + Math.max(0, o.count - 1) + '" value="0" aria-label="Time"><i class="now-mark"></i></div>' +
      '<div class="readout">--</div><div class="tabs"><button type="button" data-a="now" title="Now (Home)">Now</button></div>';
    const range = root.querySelector("input"), label = root.querySelector(".readout"), playBtn = root.querySelector('[data-a="play"]'), nowBtn = root.querySelector('[data-a="now"]'), mk = root.querySelector(".now-mark");
    const nowIdx = o.nowIndex != null ? o.nowIndex : o.count - 1;
    mk.style.setProperty("--f", o.count > 1 ? nowIdx / (o.count - 1) : 1);
    const ctl = { toggle: () => o.onToggle(), step: (d) => o.onStep(d), now: () => o.onNow() };
    root.querySelector('[data-a="prev"]').onclick = () => ctl.step(-1);
    root.querySelector('[data-a="next"]').onclick = () => ctl.step(1);
    nowBtn.onclick = ctl.now; playBtn.onclick = ctl.toggle;
    range.oninput = () => o.onScrub(Number(range.value));
    ctrls.push(ctl); current = ctl; ctl.root = root; showNewest();
    return {
      el: root,
      update(s) {
        if (s.index != null) { range.value = s.index; nowBtn.setAttribute("aria-pressed", String(s.index === nowIdx)); }
        if (s.playing != null) { playBtn.innerHTML = s.playing ? I.pause : I.play; playBtn.setAttribute("aria-label", s.playing ? "Pause" : "Play"); }
        if (s.text != null) label.innerHTML = "<b>" + esc(s.text) + "</b>" + (s.sub ? '<span class="sub">' + esc(s.sub) + "</span>" : "");
      },
      destroy() { const i = ctrls.indexOf(ctl); if (i >= 0) ctrls.splice(i, 1); current = ctrls[ctrls.length - 1] || null; root.remove(); showNewest(); sync(); },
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
      map.addLayer({ id: lid(i), type: "raster", source: lid(i), paint: { "raster-opacity": 0, "raster-fade-duration": 0, "raster-resampling": opts.resampling || "linear" } }, opts.before === undefined ? firstSymbol() : opts.before);
    }
    function rel(t) { const m = Math.round((t - Date.now() / 1000) / 60), k = Math.abs(m); if (k < 3) return ""; return (m < 0 ? "−" : "+") + (k < 100 ? k + " min" : k < 2880 ? Math.round(k / 60) + " h" : Math.round(k / 1440) + " d"); }
    const tr = transport(ctx, {
      count: frames.length, nowIndex: nowIdx,
      onScrub: (i) => { stop(); show(i); }, onToggle: () => play(), onStep: (d) => { stop(); show(idx + d); }, onNow: () => { stop(); show(nowIdx); },
    });
    function show(i) {
      if (!frames.length) return;
      idx = Math.max(0, Math.min(frames.length - 1, i));
      ensure(idx); ensure(idx + 1);
      made.forEach((k) => { if (map.getLayer(lid(k))) map.setPaintProperty(lid(k), "raster-opacity", k === idx ? (opts.opacity || 0.85) : 0); });
      tr.update({ index: idx, text: (opts.fmt || defaultFmt)(frames[idx].time), sub: frames[idx].label || rel(frames[idx].time) });
    }
    function stop() { clearInterval(timer); timer = null; tr.update({ playing: false }); }
    function play() {
      if (timer) return stop();
      tr.update({ playing: true });
      for (let i = 0; i < frames.length; i++) ensure(i);
      timer = setInterval(() => show(idx >= frames.length - 1 ? 0 : idx + 1), 700);
    }
    show(nowIdx);
    return { stop, show, destroy() { stop(); tr.destroy(); made.forEach((k) => { if (map.getLayer(lid(k))) map.removeLayer(lid(k)); if (map.getSource(lid(k))) map.removeSource(lid(k)); }); made.clear(); } };
  }
  function firstSymbol() { const l = map.getStyle().layers.find((x) => x.type === "symbol"); return l && l.id; }
  function defaultFmt(t) { return new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }); }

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
      const f = nums(es[0]), l = nums(es[es.length - 1]), fmt = (v) => (Math.abs(v) >= 100 ? String(Math.round(v)) : String(Math.round(v * 100) / 100));
      const units = cm.getAttribute("units") || "", n = Math.min(es.length, 48), cols = [];
      for (let i = 0; i < n; i++) cols.push("rgb(" + es[Math.round(i * (es.length - 1) / (n - 1))].getAttribute("rgb") + ")");
      return { lo: f.length ? fmt(f[0]) : "Low", hi: (l.length ? fmt(l[l.length - 1]) : "High") + (units ? " " + units : ""), grad: "linear-gradient(90deg," + cols.join(",") + ")" };
    }));
  }
  function legend(ctx, spec) {
    if (spec.gibs && !spec.key) spec.key = "gibs:" + spec.gibs;
    if (spec.key && shared[spec.key]) { shared[spec.key].n++; const sh = shared[spec.key]; return { update() {}, remove() { if (--sh.n <= 0) { sh.h.remove(); delete shared[spec.key]; } } }; }
    const el = ctx.dock("legend");
    const paint = (s) => {
      spec = Object.assign(spec, s || {});
      el.innerHTML = '<div class="readout lg"><span class="lo">' + esc(spec.lo || "") + "</span>" + (spec.draw ? '<canvas width="150" height="12" aria-hidden="true"></canvas>' : '<i class="grad" style="background:' + esc(spec.grad || "none") + '"></i>') + '<span class="hi">' + esc(spec.hi || "") + "</span></div>" +
        (spec.unit ? '<button type="button" class="cycle" title="Units">' + esc(spec.unit) + "</button>" : "");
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
    const el = ctx.dock("filters"), val = {};
    const snap = () => { const o = {}; Object.keys(val).forEach((k) => { o[k] = val[k] instanceof Set ? [...val[k]] : val[k]; }); return o; };
    groups.forEach((g) => { val[g.key] = g.multi ? new Set((g.value || []).map(String)) : g.value; });
    el.innerHTML = groups.map((g) => '<div class="tabs' + (g.multi ? " multi" : "") + (g.phone === false ? " no-phone" : "") + '" data-g="' + esc(g.key) + '" role="group" aria-label="' + esc(g.label || "") + '" title="' + esc(g.label || "") + '">' +
      g.options.map((o) => { const m = o[2] || {}; return '<button type="button" data-v="' + esc(o[0]) + '" aria-pressed="false"' + (m.title ? ' title="' + esc(m.title) + '"' : "") + ">" + (m.color ? '<i class="sw" style="background:' + esc(m.color) + '"></i>' : "") + "<span>" + esc(o[1]) + "</span></button>"; }).join("") + "</div>").join("") +
      (opts && opts.readout ? '<div class="readout"></div>' : "");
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
      readout(html, title) { const r = el.querySelector(".readout"); if (r) { r.innerHTML = html; if (title !== undefined) r.title = title || ""; } },
      remove() { el.remove(); sync(); },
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
      id, map, esc, store, getJSON, isOn: () => on.has(id), isGlobe,
      params: (CFG.params && CFG.params[id]) || {},
      notice: (t) => notice(id, t),
      popup, pointer, firstSymbol,
      timeline: (key, frames, opts) => timeline(c, id + "-" + key, frames, opts),
      transport: (o) => transport(c, o),
      legend: (spec) => legend(c, spec),
      filters: (groups, opts) => filters(c, groups, opts),
      setItems: (list, opts) => setItems(id, list, opts), openItem: (itemId, o) => openItem(itemId, o), showList: () => { if (!lists.size) return false; showList(); return true; },
      detail: (d) => showDetail(d, false, id),
      mark, unmark,
      panel: { open: (o) => openPanel(id, o), close: () => { if (panelOpen()) closePanel(); }, isOpen: () => panelOpen(), key: () => (P.mode === "detail" && P.detail ? P.detail.key || null : null) },
      dock(name) {
        const el = document.createElement("div");
        el.className = "dock-part"; el.dataset.name = name; el.dataset.layer = id;
        const target = /^tl/.test(name) ? slot.time : /^(legend|units)$/.test(name) ? legendEl : slot.ctl;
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
      if (!cy) { cy = document.createElement("button"); cy.type = "button"; cy.className = "cycle"; cy.title = "Units"; el.classList.add("cycled"); el.appendChild(cy); cy.onclick = () => { const bs = [...el.querySelectorAll(".tabs button")], i = bs.findIndex((b) => b.getAttribute("aria-pressed") === "true"); bs[(i + 1) % bs.length].click(); }; }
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
  function register(def) { defs[def.id] = def; order.push(def.id); def.ctx = null; }
  function activate(id) {
    const d = defs[id]; if (!d || on.has(id)) return;
    if (d.kind === "field") order.forEach((o) => { if (defs[o].kind === "field" && on.has(o)) deactivate(o); });
    on.add(id);
    d.ctx = makeCtx(id);
    const fail = (e) => { console.error(id, e); if (d.ctx) d.ctx.notice("This layer failed to load"); };
    try { const r = d.on(d.ctx); if (r && r.catch) r.catch(fail); } catch (e) { fail(e); }
    saveState(); renderLayers(true);
  }
  function deactivate(id) {
    const d = defs[id]; if (!d || !on.has(id)) return;
    try { d.off(d.ctx); } catch (e) { console.error(id, e); }
    if (P.owner === id && panelOpen()) closePanel();
    dropItems(id);
    d.ctx.notice(""); d.ctx.clearDock(); d.ctx = null; on.delete(id);
    saveState(); renderLayers(true);
  }
  function toggle(id) { on.has(id) ? deactivate(id) : activate(id); }
  let booting = true;
  function saveState() { if (!booting) store.set("on." + CFG.slug, [...on].filter((id) => CFG.extras.includes(id)).join(",")); }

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
    const nav = $("layers");
    const ids = CFG.layers.concat(CFG.extras).filter((id) => id !== "forecast" && defs[id] && (on.has(id) || !info(id).region || nearRegion(info(id).region)));
    on.forEach((id) => { if (!ids.includes(id) && id !== "forecast") ids.push(id); });
    const s = ids.map((id) => id + (on.has(id) ? "1" : "0")).join(",");
    if (s === sig && !force) return;
    sig = s; nav.innerHTML = "";
    nav.hidden = ids.length < 2; slot.chip.hidden = ids.length < 2;
    // one exclusive group first (the maps of this page), then the overlays you can add (check boxes)
    const first = ids.filter((id) => info(id).kind === "field" || CFG.layers.includes(id)), rest = ids.filter((id) => !first.includes(id));
    const mk = (id, overlay) => {
      const i = info(id), b = document.createElement("button");
      b.type = "button"; b.setAttribute("aria-pressed", String(on.has(id))); b.title = i.help ? i.title + ": " + i.help : i.title;
      b.innerHTML = "<span>" + esc(i.label) + "</span>" + (overlay ? '<i class="ck"></i>' : "");
      b.onclick = () => { toggle(id); if (phone()) nav.classList.remove("open"); };
      return b;
    };
    first.forEach((id) => nav.appendChild(mk(id, false)));
    if (rest.length && first.length) nav.appendChild(document.createElement("hr"));
    rest.forEach((id) => nav.appendChild(mk(id, true)));
    // the phone chip names what is on
    const act = first.find((id) => on.has(id)) || ids.find((id) => on.has(id));
    slot.chip.innerHTML = '<button type="button" class="chip" aria-haspopup="true" title="Layers"><span>' + esc(act ? info(act).label : "Layers") + '</span><svg viewBox="0 0 12 12" aria-hidden="true"><path d="M2 8l4-4 4 4z"/></svg></button>';
    slot.chip.firstChild.onclick = (e) => { e.stopPropagation(); nav.classList.toggle("open"); };
    sync();
  }
  document.addEventListener("click", (e) => { const nav = $("layers"); if (nav.classList.contains("open") && !nav.contains(e.target) && !slot.chip.contains(e.target)) nav.classList.remove("open"); });

  function reload(id) { if (on.has(id)) { deactivate(id); activate(id); } }
  window.Earthdar = { map, register, activate, deactivate, reload, esc, store, getJSON, notice, page: CFG, isGlobe, RAD, openMenu };
  window.addEventListener("DOMContentLoaded", boot);
  if (document.readyState !== "loading") setTimeout(boot, 0);
  let booted = false;
  function boot() {
    if (booted) return; booted = true;
    // layers register in their own files, which load after this one; start them once the style is ready
    const start = () => {
      const q = new URLSearchParams(location.search).get("layers");
      if (q) q.split(",").filter((x) => defs[x]).forEach(activate);
      else { CFG.layers.forEach(activate); store.get("on." + CFG.slug, "").split(",").filter((x) => CFG.extras.includes(x) && defs[x]).forEach(activate); }
      booting = false; saveState(); renderLayers(true);
      // regional layers come and go with the view: after every move, and once the map has its real size (first idle)
      map.on("moveend", () => renderLayers(false)); map.on("idle", () => renderLayers(false)); map.on("resize", () => { renderLayers(false); sync(); });
    };
    if (styleReady) start(); else onStyle = start;
    // the (i) starts minimized; Terms, Sources and API live inside it
    const closeAttrib = () => { const at = document.querySelector(".maplibregl-ctrl-attrib"); if (at) { at.classList.remove("maplibregl-compact-show"); at.removeAttribute("open"); } };
    closeAttrib(); map.once("load", closeAttrib); map.once("idle", closeAttrib);
  }
})();
