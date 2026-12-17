/* Owner dashboard: sign in (password, then the emailed code), Stats (dash.js), Search (search.js) and Ads. Talks only to /api/owner/*; every number and setting lives on the server. */
import { createDash } from "./dash.js";
import { createSearch } from "./search.js";

(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
      if (v == null || v === false) continue;
      if (k === "class") n.className = v; else if (k === "text") n.textContent = v; else if (k === "on") for (const [e, f] of Object.entries(v)) n.addEventListener(e, f);
      else if (v === true) n.setAttribute(k, ""); else if (v !== false && v != null) n.setAttribute(k, v);
    }
    for (const c of kids.flat()) if (c != null) n.append(c);
    return n;
  }
  const fmt = (n) => (n == null ? "-" : Number(n).toLocaleString("en-US"));
  const bytes = (n) => (n == null ? "-" : n >= 1e9 ? (n / 1e9).toFixed(2) + " GB" : n >= 1e6 ? (n / 1e6).toFixed(1) + " MB" : Math.max(1, Math.round(n / 1e3)) + " KB");
  function ago(iso) {
    if (!iso) return "never";
    const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
    return s < 90 ? "just now" : s < 5400 ? Math.round(s / 60) + " min ago" : s < 129600 ? Math.round(s / 3600) + " h ago" : Math.round(s / 86400) + " d ago";
  }
  const clock = () => new Date().toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });

  /* ---------- server calls ---------- */
  async function api(path, body, opts) {
    const init = { credentials: "same-origin", cache: "no-store" };
    if (body !== undefined) Object.assign(init, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const r = await fetch("/api/owner/" + path, init);
    let j = {}; try { j = await r.json(); } catch (e) { /* not JSON */ }
    if (r.status === 401 && j.error === "Sign in" && !(opts && opts.quiet)) { show("login"); throw new Error("Signed out"); }
    if (!r.ok) { const e = new Error(j.error || "Error " + r.status); e.data = j; e.status = r.status; throw e; }
    return j;
  }

  /* ---------- views ---------- */
  const VIEWS = ["setup", "login", "code", "stats", "search", "ads"];
  let view = "stats";
  function show(name) {
    $("boot").hidden = true;
    for (const v of VIEWS) $("v-" + v).hidden = v !== name;
    const app = name === "stats" || name === "search" || name === "ads";
    $("nav").hidden = !app;
    if (app) { view = name; $("nav").querySelectorAll("[data-view]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.view === name))); }
    const first = { login: "password", code: "code" }[name];
    if (first) setTimeout(() => $(first).focus(), 0);
  }
  const say = (id, text, err) => { const n = $(id); n.textContent = text || ""; n.className = "msg" + (err ? " err" : ""); };
  const retry = (e) => (e.data && e.data.retryAfter ? " Try again in " + Math.ceil(e.data.retryAfter / 60) + " min." : "");

  /* ---------- sign in ---------- */
  $("f-login").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = ev.target.querySelector(".go"); btn.disabled = true; say("m-login", "");
    try {
      await api("login", { password: $("password").value, remember: $("remember").checked }, { quiet: true });
      $("password").value = ""; say("m-code", ""); show("code");
    } catch (e) { say("m-login", e.message + retry(e) + (e.data && e.data.left != null ? " (" + e.data.left + " left)" : ""), true); }
    btn.disabled = false;
  });
  $("f-code").addEventListener("submit", async (ev) => {
    ev.preventDefault();
    const btn = ev.target.querySelector(".go"); btn.disabled = true; say("m-code", "");
    try {
      await api("code", { code: $("code").value.trim() }, { quiet: true });
      $("code").value = ""; await enter();
    } catch (e) {
      say("m-code", e.message + retry(e) + (e.data && e.data.left != null ? " (" + e.data.left + " left)" : ""), true);
      if (e.data && e.data.restart) setTimeout(() => show("login"), 1200);
      $("code").value = "";
    }
    btn.disabled = false;
  });
  $("code-back").addEventListener("click", () => { say("m-login", ""); show("login"); });
  $("logout").addEventListener("click", async () => { try { await api("logout", {}, { quiet: true }); } catch (e) { /* the cookie is cleared by the server when it can */ } show("login"); });
  $("nav").addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (b) { show(b.dataset.view); if (b.dataset.view === "stats") dash.load(); if (b.dataset.view === "search") G.load(); } });

  /* ---------- shared pieces: a number tile, the tooltip ---------- */
  const need = (d) => (d && d.need && d.need.length ? "Needs: " + d.need.join(", ") : d && d.error ? d.error : "");
  const errObj = (e) => ({ error: e.message, connected: false });
  function kpi(label, value, sub, opts) {
    const o = opts || {};
    const t = el(o.click ? "button" : "div", { type: o.click ? "button" : null, class: "kpi" + (o.off ? " off" : "") + (o.active ? " on" : ""), title: o.tip || null, "aria-pressed": o.click ? String(!!o.active) : null, on: o.click ? { click: o.click } : null },
      el("span", { class: "k", text: label }), el("span", { class: "v" + (String(value).length > 13 ? " long" : ""), text: value }),
      sub ? el("span", { class: "s" + (o.subClass ? " " + o.subClass : ""), text: sub, title: o.subTip || null }) : null,
      o.meter != null ? el("span", { class: "meter" }, el("i")) : null);
    if (o.meter != null) t.querySelector(".meter > i").style.width = Math.max(1, Math.min(100, o.meter * 100)) + "%";
    return t;
  }
  const tipEl = $("s-tip");
  function showTip(ev, text) {
    tipEl.textContent = text; tipEl.hidden = false;
    const w = tipEl.offsetWidth, h = tipEl.offsetHeight, vw = document.documentElement.clientWidth;
    let x = ev.clientX + 14, y = ev.clientY - h - 12;
    if (x + w > vw - 8) x = Math.max(8, ev.clientX - w - 14);
    if (y < 8) y = ev.clientY + 18;
    tipEl.style.left = x + "px"; tipEl.style.top = y + "px";
  }
  const hideTip = () => { tipEl.hidden = true; };

  /* ---------- System (under the Stats tab): Worker requests, storage, when each data job last ran ---------- */
  let usageData = {}, jobsData = {};
  function paintSystem() {
    const kp = $("sys-kpis"), u = usageData;
    kp.replaceChildren();
    if (u.connected === true && u.requests != null) kp.append(kpi("Requests today", fmt(u.requests), "of " + fmt(u.limit) + " free" + (u.errors ? " · " + fmt(u.errors) + " errors" : ""), { meter: u.requests / u.limit, tip: "Worker requests since 00:00 UTC; the free plan allows " + fmt(u.limit) + " a day" }));
    else kp.append(kpi("Requests today", "Not connected", null, { off: true, tip: need(u) || u.requestsError || "" }));
    if (u.connected === true && u.r2 != null) kp.append(kpi("R2 storage", bytes(u.r2Own != null ? u.r2Own : u.r2), "account " + bytes(u.r2) + " of " + bytes(u.r2Limit) + " free", { meter: u.r2 / u.r2Limit, tip: "Big number: Earthdar's own buckets. The free " + bytes(u.r2Limit) + " is shared by every site on the account. " + u.buckets.map((b) => b.name + " " + bytes(b.bytes)).join(", ") }));
    else kp.append(kpi("R2 storage", "Not connected", null, { off: true, tip: need(u) || u.r2Error || "" }));
  }

  function paintJobs() {
    const jobs = $("jobs"), j = jobsData;
    jobs.replaceChildren();
    for (const r of j.jobs || []) {
      jobs.append(el("div", { class: "row", title: r.key + (r.at ? " · " + new Date(r.at).toLocaleString("en-US") : "") },
        el("span", { text: r.name + (r.detail ? " (" + r.detail + ")" : "") }), el("span", { class: "dim", text: ago(r.at) })));
    }
    if (!(j.jobs || []).length) jobs.append(el("p", { class: "none-line", text: j.error || "No data" }));
  }
  async function loadSystem(fresh) {
    if (!fresh && usageData.connected) return;
    const [u, j] = await Promise.all([api("usage").catch(errObj), api("jobs").catch(errObj)]);
    usageData = u; jobsData = j; paintSystem(); paintJobs();
  }

  /* ---------- Ads and settings ---------- */
  let site = null, pages = [], placements = [], on = new Set(), adsOn = false, fallback = false;
  const SLOT_NAMES = { "landing-top": "Landing top", "landing-bottom": "Landing bottom", category: "Category", "map-corner": "Map", "map-strip": "Map (override)" };   // both feed the strip under the map (public/js/ads.js); "map-strip" wins when set
  const dirty = (yes) => { $("ads-note").textContent = yes ? "Unsaved" : ""; $("conn-note").textContent = yes ? "Unsaved" : ""; };
  function paintOn() { $("ads-on").querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.on === "true") === adsOn))); }
  function paintPages() {
    const q = $("pages-filter").value.trim().toLowerCase(), body = $("pages-body");
    const list = pages.filter((p) => !q || (p.title + " " + p.slug + " " + p.cat).toLowerCase().includes(q));
    body.replaceChildren();
    for (const p of list.slice(0, 300)) {
      const isOn = on.has(p.slug);
      const act = p.ads
        ? el("div", { class: "tabs", role: "group", "aria-label": "Ads on " + p.title },
            el("button", { type: "button", "aria-pressed": String(isOn), text: "On", on: { click: () => { on.add(p.slug); dirty(true); paintPages(); } } }),
            el("button", { type: "button", "aria-pressed": String(!isOn), text: "Off", on: { click: () => { on.delete(p.slug); dirty(true); paintPages(); } } }))
        : el("div", { class: "tabs", title: "These data sources do not allow ads, so ads cannot be switched on" }, el("button", { type: "button", disabled: true, "aria-pressed": "true", text: "Off" }));
      body.append(el("tr", { class: p.ads ? "yes" : "no" },
        el("td", { class: "slug" }, el("b", { text: p.title }), el("span", { text: "/" + p.slug })),
        el("td", { class: "lic", title: p.ads ? "Every data source allows ad-supported use" : "Blocked by: " + p.blockedBy.join(", ") , text: p.ads ? "Yes" : "No" }),
        el("td", { class: "act" }, act)));
    }
    $("pages-count").textContent = list.length > 300 ? "300 of " + list.length : String(list.length);
  }
  function paintSite() {
    adsOn = site.ads.on === true; on = new Set(site.ads.pages);
    $("pub").value = site.ads.pub || ""; $("amazon").value = (site.aff && site.aff.amazon) || ""; $("gyg").value = (site.aff && site.aff.gyg) || ""; $("a-token").value = site.stats.token || ""; $("a-tag").value = site.stats.tag || "";
    const slots = $("slots"); slots.replaceChildren();
    for (const p of placements) slots.append(el("label", { class: "fld", title: "AdSense ad unit ID for " + SLOT_NAMES[p] }, el("span", { text: SLOT_NAMES[p] || p }),
      el("input", { id: "slot-" + p, value: site.ads.slots[p] || "", autocomplete: "off", spellcheck: "false", inputmode: "numeric", placeholder: "1234567890", on: { input: () => dirty(true) } })));
    $("fallback").hidden = !fallback;
    paintOn(); paintPages(); dirty(false);
  }
  async function loadSite() {
    const d = await api("site");
    site = d.site; pages = d.pages; placements = d.placements; fallback = d.fallback;
    paintSite(); dash.repaint();
  }
  async function save(noteId) {
    const slots = {}; for (const p of placements) slots[p] = $("slot-" + p).value.trim();
    const body = { ads: { on: adsOn, pub: $("pub").value.trim(), slots, pages: [...on] }, aff: { amazon: $("amazon").value.trim(), gyg: $("gyg").value.trim() }, stats: { token: $("a-token").value.trim(), tag: $("a-tag").value.trim() } };
    const note = $(noteId); note.textContent = "Saving";
    try { const r = await api("site", body); site = r.site; paintSite(); $("ads-note").textContent = $("conn-note").textContent = "Saved " + clock(); }
    catch (e) { note.textContent = e.message; }
  }
  $("ads-on").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; adsOn = b.dataset.on === "true"; paintOn(); dirty(true); });
  $("pub").addEventListener("input", () => dirty(true));
  $("amazon").addEventListener("input", () => dirty(true));
  $("gyg").addEventListener("input", () => dirty(true));
  for (const id of ["a-token", "a-tag"]) $(id).addEventListener("input", () => dirty(true));
  $("pages-filter").addEventListener("input", paintPages);
  const bulk = (yes) => {
    const q = $("pages-filter").value.trim().toLowerCase();
    for (const p of pages) if (p.ads && (!q || (p.title + " " + p.slug + " " + p.cat).toLowerCase().includes(q))) yes ? on.add(p.slug) : on.delete(p.slug);
    dirty(true); paintPages();
  };
  $("all-on").addEventListener("click", () => bulk(true));
  $("all-off").addEventListener("click", () => bulk(false));
  $("save-ads").addEventListener("click", () => save("ads-note"));
  $("save-conn").addEventListener("click", () => save("conn-note"));

  /* ---------- Search (Google Search Console) ---------- */
  const G = createSearch({ $, el, api, kpi, fmt, showTip, hideTip });

  /* ---------- Stats (dash.js) ---------- */
  const dash = createDash({ $, el, api, kpi, fmt, showTip, hideTip, adsState: () => ({ site, pages, adsOn, on }), onLoaded: loadSystem });

  /* ---------- start ---------- */
  // the owner's own visits are not counted: signing in marks this browser (every page reads earthdar.nocount and drops the analytics report)
  const NOCOUNT = "earthdar.nocount";
  function paintCount() { let c = false; try { c = localStorage.getItem(NOCOUNT) === "0"; } catch (e) {} $("count-me").setAttribute("aria-pressed", String(c)); }
  $("count-me").addEventListener("click", () => { try { localStorage.setItem(NOCOUNT, localStorage.getItem(NOCOUNT) === "0" ? "1" : "0"); } catch (e) {} paintCount(); });
  async function enter() {
    try { if (localStorage.getItem(NOCOUNT) === null) localStorage.setItem(NOCOUNT, "1"); } catch (e) {}
    paintCount();
    show("stats");
    await Promise.all([loadSite().catch(() => {}), dash.load()]);
  }
  (async function boot() {
    try {
      const s = await api("session", undefined, { quiet: true });
      if (!s.configured) return show("setup");
      if (s.state === "in") return enter();
      show(s.state === "code" ? "code" : "login");
    } catch (e) { $("boot").textContent = "Cannot reach the server"; }
  })();
})();
