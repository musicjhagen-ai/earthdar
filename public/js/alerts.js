/* Earthdar alerts: a bell in the map controls column (after Base map). It opens a small menu of three check boxes; the first box switched on asks the
   browser for permission, subscribes this browser to web push (public/sw.js) and saves the choices with POST /api/push (src/push.js); the last one
   switched off unsubscribes (DELETE /api/push). The Worker takes the location from Cloudflare (whole degrees, like /api/geo); the page also sends
   /api/geo's answer for local development. The sending runs hourly in a GitHub Action (pipeline/push/send-push.mjs).
   Shown only where web push works (on an iPhone: only in the installed app) and once /data/site.json carries the public key (push.key).
   Self-mounting: needs core.js first. Remembers the saved choices in localStorage "earthdar.alerts". */
(function () {
  "use strict";
  if (window.__edAlerts) return; window.__edAlerts = 1;
  if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window) || !window.isSecureContext) return;

  const tr = window.t || ((key, en, vars) => (vars ? en.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : en));   // t() of public/js/i18n.js on translated pages
  const ITEMS = [["storms", tr("ui.alert_storms", "Hurricanes near me")], ["quakes", tr("ui.alert_quakes", "Big earthquakes near me")], ["aurora", tr("ui.alert_aurora", "Aurora tonight")]];
  const KEY = "earthdar.alerts";
  const load = () => { try { const v = JSON.parse(localStorage.getItem(KEY) || "null"); return v && typeof v === "object" ? v : {}; } catch (e) { return {}; } };
  const keep = (v) => { try { if (ITEMS.some(([k]) => v[k])) localStorage.setItem(KEY, JSON.stringify(v)); else localStorage.removeItem(KEY); } catch (e) { /* private mode */ } };
  let saved = load(), busy = false, vapid = null, btn = null, menu = null, note = "";

  const b64 = (s) => { const p = "=".repeat((4 - (s.length % 4)) % 4), raw = atob((s + p).replace(/-/g, "+").replace(/_/g, "/")); return Uint8Array.from(raw, (c) => c.charCodeAt(0)); };
  const anyOn = (c) => ITEMS.some(([k]) => c[k] === true);

  const listeners = [];   // window.EarthdarAlerts.onChange: the aurora city pages show their own Aurora alerts button
  function paint() {
    listeners.forEach((f) => { try { f(); } catch (e) { /* a listener must not break the bell */ } });
    if (!btn) return;
    const on = anyOn(saved);
    btn.setAttribute("aria-pressed", String(on));
    btn.title = note || tr("ui.alerts", "Alerts");
    if (!menu) return;
    menu.querySelectorAll("[data-k]").forEach((b) => b.setAttribute("aria-checked", String(saved[b.dataset.k] === true)));
    menu.setAttribute("aria-busy", String(busy));
  }

  async function registration() {
    const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/" });
    await navigator.serviceWorker.ready;
    return reg;
  }
  async function send(method, body) {
    const r = await fetch("/api/push", { method, headers: { "content-type": "application/json" }, body: JSON.stringify(body), credentials: "same-origin" });
    if (!r.ok) { let j = {}; try { j = await r.json(); } catch (e) {} throw new Error(j.error || "Error " + r.status); }
    return r.json();
  }
  async function where() {
    try { const r = await fetch("/api/geo"); const j = await r.json(); return j && j.lat != null ? j : {}; } catch (e) { return {}; }
  }

  async function change(k) {
    if (busy) return;
    const next = Object.assign({}, saved); next[k] = !(saved[k] === true);
    busy = true; note = ""; paint();
    try {
      if (anyOn(next)) {
        const perm = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
        if (perm !== "granted") { note = tr("ui.alerts_blocked", "Alerts blocked in this browser"); throw new Error("denied"); }
        const reg = await registration();
        const sub = (await reg.pushManager.getSubscription()) || (await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: b64(vapid) }));
        const j = sub.toJSON(), at = await where();
        const c = {}; ITEMS.forEach(([x]) => { c[x] = next[x] === true; });
        await send("POST", { endpoint: j.endpoint, keys: j.keys, c, lat: at.lat, lon: at.lon });
        saved = c;
      } else {
        const reg = await navigator.serviceWorker.getRegistration("/");
        const sub = reg && (await reg.pushManager.getSubscription());
        if (sub) { try { await send("DELETE", { endpoint: sub.endpoint }); } finally { await sub.unsubscribe(); } }
        saved = {};
      }
      keep(saved);
    } catch (e) {
      if (!note) note = e.message === "Full" ? tr("ui.alerts_full", "Alerts are full") : tr("ui.alerts_not_saved", "Alerts could not be saved");
      console.warn("Earthdar alerts:", e.message);
    }
    busy = false; paint();
  }

  /** the browser may have dropped the subscription (site data cleared, permission taken back): then nothing is on */
  async function sync() {
    if (!anyOn(saved)) return;
    try {
      const reg = await navigator.serviceWorker.getRegistration("/");
      const sub = reg && (await reg.pushManager.getSubscription());
      if (!sub || Notification.permission !== "granted") { saved = {}; keep(saved); paint(); }
    } catch (e) { /* leave it */ }
  }

  function close() { if (menu) menu.hidden = true; if (btn) btn.setAttribute("aria-expanded", "false"); }
  function open() {
    const stage = document.querySelector(".stage");
    if (!menu) {
      menu = document.createElement("div");
      menu.id = "alerts-menu"; menu.setAttribute("role", "menu"); menu.setAttribute("aria-label", tr("ui.alerts", "Alerts")); menu.hidden = true;
      menu.innerHTML = ITEMS.map(([k, label]) => '<button type="button" role="menuitemcheckbox" data-k="' + k + '" aria-checked="false" title="' + label + '"><span class="ck" aria-hidden="true"></span><span>' + label + "</span></button>").join("");
      menu.addEventListener("click", (e) => { const b = e.target.closest("[data-k]"); if (b) change(b.dataset.k); });
      stage.appendChild(menu);
      document.addEventListener("click", (e) => { if (menu && !menu.hidden && !menu.contains(e.target) && !btn.contains(e.target)) close(); });
      document.addEventListener("keydown", (e) => { if (e.key === "Escape" && menu && !menu.hidden) close(); });
    }
    const inPanel = btn.closest("#options");   // the Options panel (js/mapui.js): the choices open under the button
    if (inPanel) { btn.closest(".ctrl-alerts").after(menu); menu.classList.add("inline"); menu.hidden = false; btn.setAttribute("aria-expanded", "true"); paint(); sync(); return; }
    const a = btn.getBoundingClientRect(), s = stage.getBoundingClientRect();
    menu.style.right = (s.right - a.left + 6) + "px"; menu.style.top = (a.top - s.top) + "px";
    menu.hidden = false; btn.setAttribute("aria-expanded", "true");
    paint(); sync();
  }

  class AlertsControl {
    onAdd() {
      const c = (this.el = document.createElement("div"));
      c.className = "maplibregl-ctrl maplibregl-ctrl-group ctrl-alerts";
      c.innerHTML = '<button type="button" title="' + tr("ui.alerts", "Alerts") + '" aria-label="' + tr("ui.alerts", "Alerts") + '" aria-haspopup="true" aria-expanded="false" aria-pressed="false"><svg viewBox="0 0 20 20" fill="none" stroke="#000" stroke-width="1.5" aria-hidden="true"><path d="M5 14.5V9a5 5 0 0 1 10 0v5.5l1.5 1.5h-13z"/><path d="M8.3 17.2a1.8 1.8 0 0 0 3.4 0"/></svg></button>';
      btn = c.firstChild;
      btn.onclick = (e) => { e.stopPropagation(); if (menu && !menu.hidden) close(); else open(); };
      paint();
      return c;
    }
    onRemove() { this.el.remove(); }
  }

  function start() {
    const map = window.Earthdar.map;
    const site = window.__edSite || (window.__edSite = fetch("/data/site.json", { credentials: "omit" }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
    site.then((c) => {
      const k = c && c.push && c.push.key;
      if (!/^[A-Za-z0-9_-]{80,100}$/.test(k || "")) return;
      vapid = k;
      window.EarthdarAlerts = { has: (x) => saved[x] === true, toggle: (x) => change(x), onChange: (f) => { listeners.push(f); } };   // for the buttons on the aurora city pages
      document.dispatchEvent(new CustomEvent("earthdar:alerts"));
      // after the Base map button (basemaps.js adds it once the style has loaded); a control needs no style, so after 8 s it goes in anyway
      const t0 = Date.now();
      (function place() {
        if (!document.querySelector(".ctrl-basebtn") && Date.now() - t0 < 8000) return setTimeout(place, 100);
        map.addControl(new AlertsControl(), "top-right"); sync();
      })();
    });
  }
  (function wait() { if (window.Earthdar && window.Earthdar.map) start(); else setTimeout(wait, 30); })();
})();
