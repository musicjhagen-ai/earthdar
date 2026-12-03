/* Owner dashboard: sign in (password, then the emailed code), Stats and Ads. Talks only to /api/owner/*; every number and setting lives on the server. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  function el(tag, props, ...kids) {
    const n = document.createElement(tag);
    for (const [k, v] of Object.entries(props || {})) {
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
  const VIEWS = ["setup", "login", "code", "stats", "ads"];
  let view = "stats";
  function show(name) {
    $("boot").hidden = true;
    for (const v of VIEWS) $("v-" + v).hidden = v !== name;
    const app = name === "stats" || name === "ads";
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
      await api("login", { password: $("password").value }, { quiet: true });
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
  $("nav").addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (b) { show(b.dataset.view); if (b.dataset.view === "stats") loadStats(); } });

  /* ---------- Stats ---------- */
  let range = "7d";
  const need = (d) => (d && d.need && d.need.length ? "Needs: " + d.need.join(", ") : d && d.error ? d.error : "");
  function kpi(label, value, sub, meter, off, tip) {
    return el("div", { class: "kpi" + (off ? " off" : ""), title: tip || null },
      el("span", { class: "k", text: label }), el("span", { class: "v", text: value }),
      sub ? el("span", { class: "s", text: sub }) : null,
      meter != null ? el("span", { class: "meter" }, el("i")) : null);
  }
  function meterTile(label, value, sub, frac, tip) {
    const t = kpi(label, value, sub, frac, false, tip);
    const i = t.querySelector(".meter > i"); if (i) i.style.width = Math.max(1, Math.min(100, frac * 100)) + "%";
    return t;
  }
  function panel(title, rows, empty) {
    const max = Math.max(1, ...rows.map((r) => r.n));
    const body = rows.length ? rows.map((r) => {
      const bar = el("i"); bar.style.width = (r.n / max * 100) + "%";
      return el("div", { class: "row" }, bar, el("span", { text: r.k }), el("span", { text: fmt(r.n) }));
    }) : [el("p", { class: "none-line", text: empty || "No data" })];
    return el("div", { class: "panel" }, el("h2", { text: title }), el("div", { class: "rows" }, body));
  }
  async function loadStats() {
    $("ranges").querySelectorAll("[data-range]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.range === range)));
    const kp = $("kpis"), lists = $("lists");
    // 24 h is the last 24 hours; 7 d and 30 d are whole local days (today plus the days before), so the totals and the bars cover the same time
    const days = range === "30d" ? 30 : range === "7d" ? 7 : 0, start = new Date();
    if (days) { start.setHours(0, 0, 0, 0); start.setDate(start.getDate() - (days - 1)); } else start.setTime(start.getTime() - 24 * 3600e3);
    const [s, u, j] = await Promise.all([api("stats?range=" + range + "&from=" + encodeURIComponent(start.toISOString())).catch(errObj), api("usage").catch(errObj), api("jobs").catch(errObj)]);
    if (s.error && s.error === "Signed out") return;
    kp.replaceChildren();
    const sOff = s.connected !== true;
    kp.append(
      kpi("Views", sOff ? "Not connected" : fmt(s.views), null, null, sOff, "Page views in the selected range (Cloudflare Web Analytics, sampled). " + need(s)),
      kpi("Visits", sOff ? "Not connected" : fmt(s.visits), null, null, sOff, "Cloudflare counts visits, not people. " + need(s)),
    );
    if (u.connected === true && u.requests != null) kp.append(meterTile("Requests today", fmt(u.requests), "of " + fmt(u.limit) + " free" + (u.errors ? " · " + fmt(u.errors) + " errors" : ""), u.requests / u.limit, "Worker requests since 00:00 UTC; the free plan allows " + fmt(u.limit) + " a day"));
    else kp.append(kpi("Requests today", "Not connected", null, null, true, need(u) || u.requestsError || ""));
    if (u.connected === true && u.r2 != null) kp.append(meterTile("R2 storage", bytes(u.r2), "of " + bytes(u.r2Limit) + " free", u.r2 / u.r2Limit, u.buckets.map((b) => b.name + " " + bytes(b.bytes)).join(", ")));
    else kp.append(kpi("R2 storage", "Not connected", null, null, true, need(u) || u.r2Error || ""));
    $("stats-note").textContent = sOff ? "" : s.clean ? "Estimates · bots and your devices left out" : "Estimates";
    $("stats-note").title = "Cloudflare Web Analytics samples page loads, so the numbers are estimates. " + (s.clean ? "Automated (headless) browsers and other host names are left out; " : "") + "devices signed in to /owner are not counted (Count Me). Ad and tracker blockers also hide some real visitors.";

    const ser = $("series");
    ser.replaceChildren();
    // one bar per local hour (24 h) or local day (7 d, 30 d), empty ones included, from the hourly rows the Worker sends
    const bars = [];
    if (!sOff && s.hours) {
      const step = days ? 0 : 3600e3, t0 = start.getTime();
      if (days) for (let i = 0; i < days; i++) { const d = new Date(start); d.setDate(d.getDate() + i); bars.push({ at: d, n: 0 }); }
      else { const h0 = Math.ceil(t0 / step) * step; for (let t = h0 - step; t <= Date.now(); t += step) bars.push({ at: new Date(t), n: 0 }); }
      for (const h of s.hours) {
        const t = Date.parse(h.t); if (!(t >= 0)) continue;
        let i = -1;
        if (days) { const d = new Date(t); d.setHours(0, 0, 0, 0); i = bars.findIndex((b) => b.at.getTime() === d.getTime()); }
        else i = bars.findIndex((b) => t >= b.at.getTime() && t < b.at.getTime() + step);
        if (i >= 0) bars[i].n += h.n;
      }
    }
    const label = (d) => days ? d.toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" }) : d.toLocaleString("en-US", { weekday: "short", hour: "numeric" });
    if (bars.length > 1) {
      const max = Math.max(1, ...bars.map((x) => x.n));
      for (const x of bars) { const b = el("i", { title: label(x.at) + ": " + fmt(x.n) + " views" }); if (x.n) b.style.height = Math.max(2, x.n / max * 100) + "%"; else b.className = "zero"; ser.append(b); }
      $("series-h").textContent = range === "24h" ? "Views per hour" : "Views per day";
      $("p-series").hidden = false;
    } else $("p-series").hidden = true;

    lists.replaceChildren();
    if (!sOff) lists.append(panel("Top pages", s.pages), panel("Countries", s.countries), panel("Referrers", s.referrers), panel("Devices", s.devices));

    const jobs = $("jobs");
    jobs.replaceChildren();
    for (const r of j.jobs || []) {
      jobs.append(el("div", { class: "row", title: r.key + (r.at ? " · " + new Date(r.at).toLocaleString("en-US") : "") },
        el("span", { text: r.name + (r.detail ? " (" + r.detail + ")" : "") }), el("span", { class: "dim", text: ago(r.at) })));
    }
    if (!(j.jobs || []).length) jobs.append(el("p", { class: "none-line", text: j.error || "No data" }));
  }
  const errObj = (e) => ({ error: e.message, connected: false });
  $("ranges").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; if (b.dataset.range) range = b.dataset.range; loadStats(); });

  /* ---------- Ads and settings ---------- */
  let site = null, pages = [], placements = [], on = new Set(), adsOn = false, fallback = false;
  const SLOT_NAMES = { "landing-top": "Landing top", "landing-bottom": "Landing bottom", category: "Category", "map-corner": "Map corner" };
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
    $("pub").value = site.ads.pub || ""; $("amazon").value = (site.aff && site.aff.amazon) || ""; $("a-token").value = site.stats.token || ""; $("a-tag").value = site.stats.tag || "";
    const slots = $("slots"); slots.replaceChildren();
    for (const p of placements) slots.append(el("label", { class: "fld", title: "AdSense ad unit ID for " + SLOT_NAMES[p] }, el("span", { text: SLOT_NAMES[p] || p }),
      el("input", { id: "slot-" + p, value: site.ads.slots[p] || "", autocomplete: "off", spellcheck: "false", inputmode: "numeric", placeholder: "1234567890", on: { input: () => dirty(true) } })));
    $("fallback").hidden = !fallback;
    paintOn(); paintPages(); dirty(false);
  }
  async function loadSite() {
    const d = await api("site");
    site = d.site; pages = d.pages; placements = d.placements; fallback = d.fallback;
    paintSite();
  }
  async function save(noteId) {
    const slots = {}; for (const p of placements) slots[p] = $("slot-" + p).value.trim();
    const body = { ads: { on: adsOn, pub: $("pub").value.trim(), slots, pages: [...on] }, aff: { amazon: $("amazon").value.trim() }, stats: { token: $("a-token").value.trim(), tag: $("a-tag").value.trim() } };
    const note = $(noteId); note.textContent = "Saving";
    try { const r = await api("site", body); site = r.site; paintSite(); $("ads-note").textContent = $("conn-note").textContent = "Saved " + clock(); }
    catch (e) { note.textContent = e.message; }
  }
  $("ads-on").addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; adsOn = b.dataset.on === "true"; paintOn(); dirty(true); });
  $("pub").addEventListener("input", () => dirty(true));
  $("amazon").addEventListener("input", () => dirty(true));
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

  /* ---------- start ---------- */
  // the owner's own visits are not counted: signing in marks this browser (every page reads earthdar.nocount and drops the analytics report)
  const NOCOUNT = "earthdar.nocount";
  function paintCount() { let c = false; try { c = localStorage.getItem(NOCOUNT) === "0"; } catch (e) {} $("count-me").setAttribute("aria-pressed", String(c)); }
  $("count-me").addEventListener("click", () => { try { localStorage.setItem(NOCOUNT, localStorage.getItem(NOCOUNT) === "0" ? "1" : "0"); } catch (e) {} paintCount(); });
  async function enter() {
    try { if (localStorage.getItem(NOCOUNT) === null) localStorage.setItem(NOCOUNT, "1"); } catch (e) {}
    paintCount();
    show("stats");
    await Promise.all([loadSite().catch(() => {}), loadStats()]);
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
