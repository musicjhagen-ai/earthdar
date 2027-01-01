/* The furniture of a map page (2026-12-21, Joe: the map gets the whole window, one button opens everything else, the text waits under the bottom edge).
     Options   one button (top left): Layers, Filters, Map style, Alerts, Layer settings. The rows are drawn by core.js, the opacity list by fader.js; the controls that other
               files add to MapLibre's corner (projection, base map, alerts, opacity) are moved in here as they appear.
     About     the article under the map is a sheet: tap or drag the tab at the bottom edge, or scroll while over the bottom bar. The text is plain HTML in the page, never fetched. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id), tr = window.t || ((k, en) => en);
  const stage = document.querySelector(".stage"), narrow = () => window.matchMedia("(max-width: 640px)").matches;

  /* ---------- Options ---------- */
  const btn = $("opt-btn"), opt = $("options"), panel = $("panel") || $("sky-panel");
  function options() {
    const show = (v) => { opt.hidden = !v; btn.setAttribute("aria-expanded", String(v)); document.body.classList.toggle("has-options", v); if (v && narrow()) { const x = panel && panel.querySelector(".x"); if (x && !panel.hidden) x.click(); } };
    btn.onclick = () => show(opt.hidden);
    opt.querySelector(".x").onclick = () => { show(false); btn.focus(); };
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !opt.hidden) show(false); });
    // on a phone a tap on the map puts the panel away (on a wide screen it stays: it covers little)
    if (stage) stage.addEventListener("pointerdown", (e) => { if (!opt.hidden && narrow() && e.target.closest("#map, canvas")) show(false); });
    // a detail opened from the map takes the phone's bottom half: Options steps aside
    new MutationObserver(() => { if (!panel.hidden && narrow() && !opt.hidden) show(false); }).observe(panel, { attributes: true, attributeFilter: ["hidden"] });

    const box = opt.querySelector(".map-opts"), more = opt.querySelector(".more-opts");
    const row = (label, node, cls) => { const r = document.createElement("div"); r.className = "mrow " + (cls || ""); const l = document.createElement("div"); l.className = "fl"; l.textContent = label; r.append(l, node); return r; };
    let base = null;
    function baseRow() {
      const B = window.EarthdarBase; if (base || !B || !B.current || !document.querySelector(".ctrl-basebtn")) return;
      const names = { streets: tr("ui.base_streets", "Streets"), light: tr("ui.base_light", "Light"), dark: tr("ui.base_dark", "Dark"), satellite: tr("ui.base_satellite", "Satellite") };
      const t = document.createElement("div"); t.className = "tabs"; t.setAttribute("role", "group"); t.setAttribute("aria-label", tr("ui.base_map_button", "Base map"));
      const L = Array.isArray(B.list) ? B.list : typeof B.list === "function" ? B.list() : [];
      t.innerHTML = Object.keys(names).map((k) => { const b = L.find((x) => x.id === k); return '<button type="button" data-v="' + k + '"><span></span></button>'.replace("<span></span>", "<span>" + ((b && b.label) || names[k]) + "</span>"); }).join("");
      const paint = () => t.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.v === B.current())));
      t.onclick = (e) => { const b = e.target.closest("button"); if (b) Promise.resolve(B.set(b.dataset.v)).then(paint); };
      paint(); window.Earthdar.map.on("earthdar:basemap", paint);
      base = row(tr("ui.base_map_button", "Base map"), t); box.appendChild(base);
    }
    const corner = () => document.querySelector(".maplibregl-ctrl-top-right");
    function gather() {
      const c = corner(); if (!c) return;
      const proj = c.querySelector(".ctrl-proj"); if (proj) { proj.querySelectorAll("button").forEach((b) => { if (!b.querySelector("span")) b.insertAdjacentHTML("beforeend", "<span>" + b.title + "</span>"); }); box.prepend(row(tr("ui.view", "View"), proj)); }
      baseRow();
      const al = c.querySelector(".ctrl-alerts"); if (al) { const b = al.querySelector("button"); b.insertAdjacentHTML("beforeend", "<span>" + b.title + "</span>"); box.appendChild(row(tr("ui.notifications", "Notifications"), al, "al")); }
      const fade = c.querySelector(".ctrl-fade"); if (fade) { more.appendChild(fade); fade.querySelector(".lp-btn").hidden = true; const d = more.closest("details"); const open = () => { const p = fade.querySelector(".lay-pop"); if (d.open && p.hidden) fade.querySelector(".lp-btn").click(); }; d.addEventListener("toggle", open); opt.addEventListener("click", () => setTimeout(open, 0)); }
    }
    if (box) (function wait() { const c = corner(); if (!c) return setTimeout(wait, 30); gather(); new MutationObserver(gather).observe(c, { childList: true }); })();
    // a section with nothing in it is not shown; one heading per layer only when several layers have filters
    const ctl = opt.querySelector(".slot-ctl"), sec = opt.querySelector('[data-s="filters"]');
    if (!ctl) return;
    const tidy = () => { const kids = [...ctl.children].filter((k) => !k.hidden); sec.hidden = !kids.length; ctl.classList.toggle("many", new Set(kids.map((k) => k.dataset.title)).size > 1); let last = ""; kids.forEach((k) => { k.classList.toggle("first", k.dataset.title !== last); last = k.dataset.title; }); };
    new MutationObserver(tidy).observe(ctl, { childList: true, subtree: true, attributes: true, attributeFilter: ["hidden"] }); tidy();
  }
  if (btn && opt) options();

  /* ---------- About: the sheet ---------- */
  // On the main radar there is no tab: the "i" on the map opens the sheet (js/radar-ui.js, 2027-01-01), so `tab` is that button and a tap is all it does.
  const info = $("r-info"), tab = $("about-tab") || info, sheet = $("sheet"); if (!tab || !sheet) return;
  document.documentElement.classList.add("has-sheet");
  const body = sheet.querySelector(".sh-body"), head = sheet.querySelector(".sh-head");
  let open = false;
  const H = () => sheet.offsetHeight;
  function set(v) {
    open = v; sheet.style.transition = ""; sheet.style.transform = ""; sheet.classList.toggle("open", v); sheet.inert = !v; tab.setAttribute("aria-expanded", String(v));
    document.body.classList.toggle("sheet-open", v);
    if (v) { window.dispatchEvent(new CustomEvent("earthdar:sheet")); body.focus({ preventScroll: true }); }
  }
  body.tabIndex = -1;
  window.EarthdarSheet = { open: () => set(true), close: () => set(false) };
  // drag: the tab up, the head down; a tap toggles
  function drag(el, base) {
    let y0 = null, dy = 0, t0 = 0;
    el.addEventListener("pointerdown", (e) => { if (e.button || e.target.closest(".x")) return; y0 = e.clientY; dy = 0; t0 = e.timeStamp; try { el.setPointerCapture(e.pointerId); } catch (x) { /* gone */ } sheet.style.transition = "none"; });
    el.addEventListener("pointermove", (e) => { if (y0 === null) return; dy = e.clientY - y0; sheet.classList.add("drag"); sheet.style.transform = "translateY(" + Math.max(0, base() + dy) + "px)"; });
    const end = (e) => { if (y0 === null) return; y0 = null; sheet.classList.remove("drag"); const v = dy / Math.max(1, e.timeStamp - t0); if (Math.abs(dy) < 6) return set(!open); set(open ? !(dy > 90 || v > 0.5) : dy < -60 || v < -0.4); };
    el.addEventListener("pointerup", end); el.addEventListener("pointercancel", end);
  }
  if (tab === info) tab.addEventListener("click", () => set(!open)); else { drag(tab, () => H()); tab.addEventListener("click", (e) => { if (e.detail === 0) set(!open); }); }   // detail 0: the keyboard
  drag(head, () => 0);
  head.querySelector(".x").onclick = () => { set(false); tab.focus(); };
  // scrolling down over the bottom edge opens it; over-scrolling up at the top of the text closes it
  let pull = 0;
  const wheelOpen = (e) => { if (!open && e.deltaY > 0 && !e.ctrlKey) { e.preventDefault(); pull += e.deltaY; if (pull > 40) { pull = 0; set(true); } } };
  (tab === info ? [] : [tab, $("bottom"), $("time-bar")]).forEach((el) => el && el.addEventListener("wheel", wheelOpen, { passive: false }));
  let top0 = 0;
  body.addEventListener("wheel", (e) => { if (body.scrollTop <= 0 && e.deltaY < 0) { top0 -= e.deltaY; if (top0 > 260) { top0 = 0; set(false); } } else top0 = 0; }, { passive: true });
  let ty = null;
  body.addEventListener("touchstart", (e) => { ty = body.scrollTop <= 0 ? e.touches[0].clientY : null; }, { passive: true });
  body.addEventListener("touchend", (e) => { if (ty !== null && body.scrollTop <= 0 && e.changedTouches[0].clientY - ty > 110) set(false); ty = null; }, { passive: true });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape" && open) set(false); });
  if (stage) stage.addEventListener("pointerdown", (e) => { if (open && !e.target.closest("#about-tab, #r-info")) set(false); });
  document.querySelectorAll("[data-top]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); set(false); }));
  set(location.hash === "#about");
})();
