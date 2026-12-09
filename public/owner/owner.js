/* Owner dashboard: sign in (password, then the emailed code), Stats, Search (search.js) and Ads. Talks only to /api/owner/*; every number and setting lives on the server. */
import * as S from "./stats-lib.js";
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
  $("nav").addEventListener("click", (e) => { const b = e.target.closest("[data-view]"); if (b) { show(b.dataset.view); if (b.dataset.view === "stats") loadStats(); if (b.dataset.view === "search") G.load(); } });

  /* ---------- Stats ---------- */
  // state: range, metric, comparison, filters ([key, value], one per key, AND), the breakdown tab and its sort; the last answer is kept to repaint
  let range = "7d", metric = "visits", compare = true, filters = [];
  let data = null, mode = "none", seq = 0, shapes = null;
  let projecting = false, projToday = "pace";   // projToday: "pace" | "actual", where the projection line starts today (kept on this device)
  try { if (localStorage.getItem("ed-proj-today") === "actual") projToday = "actual"; } catch (e) {}
  const DIM_NAMES = { path: "Page", country: "Country", referrer: "Referrer", device: "Device", browser: "Browser", os: "OS" };
  const METRIC_NAMES = { visits: "Visits", views: "Page views" };
  const SPAN = { "24h": "24 hours", "7d": "7 days (168 hours)", "30d": "30 days (720 hours)", "365d": "365 days (8,760 hours)" };
  const need = (d) => (d && d.need && d.need.length ? "Needs: " + d.need.join(", ") : d && d.error ? d.error : "");
  const errObj = (e) => ({ error: e.message, connected: false });
  const panelErr = (p) => (data && data.errors && data.errors[p]) || "";
  function kpi(label, value, sub, opts) {
    const o = opts || {};
    const t = el(o.click ? "button" : "div", { type: o.click ? "button" : null, class: "kpi" + (o.off ? " off" : "") + (o.active ? " on" : ""), title: o.tip || null, "aria-pressed": o.click ? String(!!o.active) : null, on: o.click ? { click: o.click } : null },
      el("span", { class: "k", text: label }), el("span", { class: "v" + (String(value).length > 13 ? " long" : ""), text: value }),
      sub ? el("span", { class: "s" + (o.subClass ? " " + o.subClass : ""), text: sub, title: o.subTip || null }) : null,
      o.meter != null ? el("span", { class: "meter" }, el("i")) : null);
    if (o.meter != null) t.querySelector(".meter > i").style.width = Math.max(1, Math.min(100, o.meter * 100)) + "%";
    return t;
  }
  let usageData = {}, jobsData = {};
  const RANGES = ["24h", "7d", "30d", "365d"];
  const RANGE_LABEL = { "24h": "Last 24 hours", "7d": "Last 7 days", "30d": "Last 30 days", "365d": "Last 365 days" };
  function paintSystem() {
    const kp = $("sys-kpis"), u = usageData;
    kp.replaceChildren();
    if (u.connected === true && u.requests != null) kp.append(kpi("Requests today", fmt(u.requests), "of " + fmt(u.limit) + " free" + (u.errors ? " · " + fmt(u.errors) + " errors" : ""), { meter: u.requests / u.limit, tip: "Worker requests since 00:00 UTC; the free plan allows " + fmt(u.limit) + " a day" }));
    else kp.append(kpi("Requests today", "Not connected", null, { off: true, tip: need(u) || u.requestsError || "" }));
    if (u.connected === true && u.r2 != null) kp.append(kpi("R2 storage", bytes(u.r2Own != null ? u.r2Own : u.r2), "account " + bytes(u.r2) + " of " + bytes(u.r2Limit) + " free", { meter: u.r2 / u.r2Limit, tip: "Big number: Earthdar's own buckets. The free " + bytes(u.r2Limit) + " is shared by every site on the account. " + u.buckets.map((b) => b.name + " " + bytes(b.bytes)).join(", ") }));
    else kp.append(kpi("R2 storage", "Not connected", null, { off: true, tip: need(u) || u.r2Error || "" }));
  }

  /* the Performance matrix: one table. Columns = the four rolling windows (24 h, 7 d, 30 d, 365 d; each ends at the last full hour), rows = Visits and Page views
     with the total, the change against the same length before, and the averages per hour, day, week and month (a unit as long as the window or longer is left out),
     then views per visit. The selected range is the highlighted column and the selected metric the highlighted group: the chart, the map and the breakdown follow them. */
  function paintMatrix() {
    const t = $("matrix"), c = cmpData || {}, note = $("matrix-note");
    t.replaceChildren();
    const head = el("tr", {}, el("th", { class: "name", scope: "col", text: "" }), ...RANGES.map((r) => el("th", { class: "num" + (r === range ? " sel" : ""), scope: "col" },
      el("button", { type: "button", class: "sort", "aria-pressed": String(r === range), title: "Show " + RANGE_LABEL[r].toLowerCase() + " in the chart, map and breakdown", text: RANGE_LABEL[r], on: { click: () => { range = r; loadStats(); } } }))));
    t.append(el("thead", {}, head));
    const body = el("tbody"); t.append(body);
    if (c.connected !== true || !c.windows) { body.append(el("tr", {}, el("td", { colspan: "5", class: "none", text: need(c) || (cmpData ? "Not available" : "Loading") }))); note.textContent = ""; return; }
    const m = S.scaleMode(avgData && avgData.connected === true ? avgData : data || {});
    const W = {}; for (const w of c.windows) W[w.hours] = w;
    const show = (x) => (x < 10 ? x.toFixed(1) : fmt(Math.round(x)));
    const cell = (r, text, o) => el("td", { class: "num" + (r === range ? " sel" : "") + (o && o.cls ? " " + o.cls : ""), title: (o && o.tip) || null, text });
    const row = (label, fn) => body.append(el("tr", {}, el("th", { class: "name", scope: "row", text: label }), ...RANGES.map((r) => fn(r, W[S.RANGE_HOURS[r]], S.RANGE_HOURS[r]))));
    // rolling averages, one per window: per hour = last 24 hours / 24, per day = last 7 days / 7, per week = last 30 days / (30 / 7), per month = last 365 days / 12
    const AVG = { "24h": [24, "per hour", "24"], "7d": [7, "per day", "7"], "30d": [30 / 7, "per week", "30 ÷ 7 = 4.29"], "365d": [12, "per month", "12"] };
    for (const [mk, name, key] of [["visits", "Visits", "v"], ["views", "Page views", "n"]]) {
      body.append(el("tr", { class: "grp" + (metric === mk ? " on" : "") }, el("th", { colspan: "5", scope: "colgroup" },
        el("button", { type: "button", class: "sort", "aria-pressed": String(metric === mk), title: "Show " + name.toLowerCase() + " in the chart, map and breakdown", text: name, on: { click: () => setMetric(mk) } }))));
      row("Total", (r, w) => cell(r, w && w.cur ? fmt(S.est(w.cur, m)[key]) : "–"));
      if (compare) row("Change", (r, w) => {
        if (!w || !w.cur || !w.prev) return cell(r, "–");
        const cu = S.est(w.cur, m)[key], pv = S.est(w.prev, m)[key];
        const td = cell(r, pv ? S.change(cu, pv) : cu ? "New" : "–", { cls: cu > pv ? "up" : cu < pv ? "down" : "", tip: "The " + fmt(S.RANGE_HOURS[r]) + " hours before: " + fmt(pv) });
        td.append(el("span", { class: "unit", text: "was " + fmt(pv) })); return td;
      });
      row("Average", (r, w) => {
        if (!w || !w.cur || !AVG[r]) return cell(r, "–");
        const td = cell(r, show(S.est(w.cur, m)[key] / AVG[r][0]), { tip: RANGE_LABEL[r] + " ÷ " + AVG[r][2] });
        td.append(el("span", { class: "unit", text: AVG[r][1] })); return td;
      });
    }
    body.append(el("tr", { class: "grp" }, el("th", { colspan: "5", scope: "colgroup" }, el("span", { text: "Engagement" }))));
    row("Views per visit", (r, w) => { if (!w || !w.cur) return cell(r, "–"); const e = S.est(w.cur, m); return cell(r, e.v ? (e.n / e.v).toFixed(2) : "–"); });
    const sd = data || {};
    note.textContent = "Windows end at the last full hour; change is against the same length before. " + (mode === "none" ? "Sampled estimates" : "Estimates") + (sd.clean ? ", bots and your devices left out." : ".");
    note.title = "Cloudflare Web Analytics samples page loads, so the numbers are estimates. Visits are page views that came from another site or were typed in; Cloudflare counts visits, not people. Devices signed in to /owner are not counted (Count Me). Ad and tracker blockers also hide some real visitors.";
  }

  /* the chart: one bar per local hour or day, the previous period as a faint step line */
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
  function paintChart() {
    const box = $("chart"), s = data || {};
    box.replaceChildren();
    $("series-h").textContent = METRIC_NAMES[metric] + (range === "24h" ? " per hour" : " per day") + " \u00b7 " + RANGE_LABEL[range];
    if (s.connected !== true) { box.append(el("p", { class: "none-line", text: need(s) || "Not connected" })); return; }
    if (!s.hours) { box.append(el("p", { class: "none-line", text: "Not available", title: panelErr("hours") })); return; }
    const now = new Date(Date.parse(s.to) || Date.now()), start = new Date(Date.parse(s.from));
    const cur = S.buckets(s.hours, range, start, now, mode), key = metric === "visits" ? "v" : "n";
    const prev = compare && s.prev ? S.buckets(s.prev, range, start, now, mode, S.RANGE_MS[range]) : null;
    const max = Math.max(1, ...cur.map((b) => b[key]), ...(prev ? prev.map((b) => b[key]) : []));
    const label = (d) => (range === "24h" ? d.toLocaleString("en-US", { weekday: "short", hour: "numeric" }) : d.toLocaleString("en-US", { weekday: "short", month: "short", day: "numeric", hour: "numeric", ...(range === "365d" ? { year: "numeric" } : {}) }));
    const bars = el("div", { class: "cbars" + (cur.length > 120 ? " vdense" : "") });
    cur.forEach((b) => { const i = el("i"); if (b[key]) { i.style.height = Math.max(1.5, b[key] / max * 100) + "%"; i.append(el("b", { text: fmt(b[key]) })); } else i.className = "zero"; bars.append(i); });
    const plot = el("div", { class: "plot" }, bars);
    if (prev) {
      const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), path = document.createElementNS(NS, "path");
      svg.setAttribute("viewBox", "0 0 " + cur.length + " 100"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("class", "prevline"); svg.setAttribute("aria-hidden", "true");
      let d = ""; prev.forEach((b, i) => { const y = (100 - b[key] / max * 100).toFixed(2); d += (i ? "L" : "M") + i + " " + y + "L" + (i + 1) + " " + y; });
      path.setAttribute("d", d); path.setAttribute("vector-effect", "non-scaling-stroke"); svg.append(path); plot.append(svg);
    }
    const pick = (ev) => { const r = bars.getBoundingClientRect(); return Math.max(0, Math.min(cur.length - 1, Math.floor((ev.clientX - r.left) / r.width * cur.length))); };
    let lit = null;
    plot.addEventListener("pointermove", (ev) => {
      const i = pick(ev), b = cur[i];
      if (lit) lit.classList.remove("hi"); lit = bars.children[i]; lit.classList.add("hi");
      showTip(ev, label(b.at) + "\n" + METRIC_NAMES[metric] + " " + fmt(b[key]) + (prev ? "\nPrevious " + fmt(prev[i][key]) : ""));
    });
    plot.addEventListener("pointerleave", () => { if (lit) lit.classList.remove("hi"); lit = null; hideTip(); });
    // click (or tap) a bar to pin its numbers under the chart; click it again for the period summary
    const unit = range === "24h" ? "hour" : "day", total = cur.reduce((a, b) => a + b[key], 0), prevTotal = prev ? prev.reduce((a, b) => a + b[key], 0) : null;
    const peak = cur.reduce((a, b) => (b[key] > a[key] ? b : a), cur[0]);
    const pinLine = el("div", { class: "cpin", "aria-live": "polite" });
    let pinned = -1;
    const avg = (x) => (x < 10 ? x.toFixed(1) : fmt(Math.round(x)));
    const summary = () => [["Total", fmt(total) + (prevTotal != null ? " (previous " + fmt(prevTotal) + ")" : "")], ["Avg per " + unit, avg(total / cur.length)],
      ...(range === "30d" || range === "365d" ? [["Avg per week", avg(total / cur.length * 7)]] : []), ["Peak", peak[key] ? fmt(peak[key]) + " · " + label(peak.at) : "–"], ...(s.load && S.loadMs(s.load.p50) != null ? [["Median load time", S.msText(S.loadMs(s.load.p50))]] : [])];
    const paintPin = () => {
      const rows = pinned < 0 ? summary() : [[label(cur[pinned].at), METRIC_NAMES[metric] + " " + fmt(cur[pinned][key])], ...(prev ? [["Previous", fmt(prev[pinned][key])]] : []), ["Share", total ? (cur[pinned][key] / total * 100).toFixed(1) + "%" : "–"]];
      pinLine.replaceChildren(...rows.map((r) => el("span", {}, el("em", { text: r[0] }), el("b", { text: r[1] }))));
      Array.prototype.forEach.call(bars.children, (c, j) => c.classList.toggle("on", j === pinned));
    };
    plot.addEventListener("click", (ev) => { const i = pick(ev); pinned = pinned === i ? -1 : i; paintPin(); });
    paintPin();
    const axis = el("div", { class: "xaxis" }, el("span", { text: label(cur[0].at) }), el("span", { text: label(cur[Math.floor((cur.length - 1) / 2)].at) }), el("span", { text: label(cur[cur.length - 1].at) }));
    box.append(el("div", { class: "ymax", text: fmt(max) }), plot, axis, pinLine);
    // numbers on the bars only when each bar is wide enough to hold one
    const need = Math.max(...cur.map((b) => fmt(b[key]).length)) * 7 + 8, fit = () => bars.classList.toggle("tight", bars.clientWidth / cur.length < need);
    fit(); if (window.ResizeObserver) new ResizeObserver(fit).observe(bars);
  }

  /* Projection panel: under the real chart, never in place of it. Needs the averages row's 30 d data (avgData) and the ads settings (pages, on, adsOn).
     Forecast: S.forecast (damped trend fitted to the site's own daily numbers); ad revenue: $1-$5 per 1,000 page views on the pages that carry ads. */
  /* what a thousand page views pay, by where the visitor is. US_RPM is for this kind of site (a map with one or two ads, 1.6 page views a visit), my judgment:
     blogs quote $12-$35 for the US, which is for content pages with several ad units. The other countries pay a share of the US rate; shares from the third-party
     AdSense guides' ranges (US $12-$35, UK $9-$28, Japan $6-$20, Singapore $6-$18, Brazil $2-$6; no official country table exists, Google reports your own). */
  const US_RPM = [2, 8], OTHER_SHARE = 0.3, REV_ROWS = [["poor", "Poor"], ["lo", "Low"], ["med", "Predicted"], ["hi", "High"], ["great", "Highest"]];
  const PAY_SHARE = { US: 1, GB: 0.8, CA: 0.85, AU: 0.85, NZ: 0.7, IE: 0.8, DE: 0.7, NL: 0.7, CH: 0.8, NO: 0.8, SE: 0.7, DK: 0.7, AT: 0.7, FR: 0.6, IT: 0.45, ES: 0.45, JP: 0.55, KR: 0.5, SG: 0.5, HK: 0.5, TW: 0.4, AE: 0.4, IL: 0.5,
    BR: 0.17, MX: 0.2, AR: 0.15, CL: 0.2, CO: 0.15, TR: 0.15, PL: 0.3, RU: 0.12, TH: 0.12, MY: 0.2, ID: 0.1, PH: 0.1, VN: 0.1, IN: 0.08, PK: 0.06, BD: 0.05, NG: 0.05, EG: 0.08, ZA: 0.2 };
  /** the pay for 1,000 page views as [low, high], weighted by the 30-day page views of each country (the top rows of the country table); null when there is no table */
  function payRate(a, m) {
    const rows = a.tables && a.tables.country; if (!rows || !rows.length) return null;
    let tot = 0, w = 0; for (const r of rows) { const n = S.est(r, m).n; tot += n; w += n * (PAY_SHARE[String(r.k).toUpperCase()] ?? OTHER_SHARE); }
    if (!(tot > 0)) return null; const f = w / tot; return { lo: US_RPM[0] * f, hi: US_RPM[1] * f, f };
  }
  const money = (x) => "$" + (x < 100 ? x.toFixed(2).replace(/\.00$/, "") : fmt(Math.round(x)));
  const short = (x) => (x >= 1e6 ? (x / 1e6).toFixed(1).replace(/\.0$/, "") + "M" : x >= 1e4 ? Math.round(x / 1e3) + "k" : fmt(Math.round(x)));
  /* the share of page views that land on a page with ads: the landing page (landing slots), category pages (category slot) and the map pages that are On (map-corner or
     category slot); with ads switched off it is the pages that COULD carry ads. Counted from the 30 d table of pages (the top 100 pages). */
  function adShare(a, m) {
    const rows = a.tables && a.tables.path;
    if (!rows || !pages.length) return null;
    const strip = (p) => { p = String(p || "/").split("?")[0].replace(/^\/(es|pt|de|ja|fr|zh|ar|ko|id|th|ru|it)(?=\/|$)/, "") || "/"; return p.length > 1 ? p.replace(/\/+$/, "") : p; };
    const slots = (site && site.ads && site.ads.slots) || {}, has = (k) => !adsOn || /^\d{6,20}$/.test(slots[k] || "");
    const cats = new Set(pages.map((p) => p.cat)), ok = new Map(pages.filter((p) => p.ads && (!adsOn || on.has(p.slug))).map((p) => ["/" + p.slug, true]));
    let all = 0, ad = 0;
    for (const r of rows) {
      const n = S.est(r, m).n, p = strip(r.k); all += n;
      if ((p === "/" && (has("landing-top") || has("landing-bottom"))) || (cats.has(p.slice(1)) && has("category")) || (ok.has(p) && (has("map-corner") || has("map-strip") || has("category")))) ad += n;
    }
    return all ? { share: ad / all, all } : null;
  }
  function paintProjToday() { for (const b of $("proj-today").querySelectorAll("button")) b.setAttribute("aria-pressed", String(b.dataset.today === projToday)); }
  function paintProj() {
    const panel = $("proj"); panel.hidden = !projecting;
    if (!projecting) return;
    const kp = $("proj-kpis"), box = $("proj-chart"), a = avgData || {}; kp.replaceChildren(); box.replaceChildren();
    $("proj-h").textContent = "Projection: " + METRIC_NAMES[metric].toLowerCase() + " per day, next 12 months";
    if (a.connected !== true || !a.hours) { box.append(el("p", { class: "none-line", text: need(a) || "Not available" })); return; }
    const m = S.scaleMode(a), now = new Date(Date.parse(a.to) || Date.now());
    // history: this 30-day window and the 30 days before it (the whole life of a young site)
    const rows = [...(a.prev || []), ...a.hours], vs = S.dailySeries(rows, m, now, "v"), ns = S.dailySeries(rows, m, now, "n");
    const today = new Date(now.getTime()); today.setHours(0, 0, 0, 0);
    // search demand (Search Console queries at rank 10 / 3 / 1), the share of visits from search, and the seasons of the site's topics
    const g = demand.gsc && demand.gsc.connected ? demand.gsc : null, liftMed = S.searchLift(g, 3);
    const lift = liftMed ? { lo: S.searchLift(g, 10), med: liftMed, hi: S.searchLift(g, 1) } : null;
    const season = S.siteSeason(demand.seasons, a.tables && a.tables.path, m), share = S.searchShare(a.tables && a.tables.referrer, m);
    const fopts = { season, share, lift, mult: demand.mult };
    const age0 = demand.pf && demand.pf.age;
    // what the model said for today and after, from the full days only (yesterday and before)
    const F0 = S.demandForecast(vs.values, today, { horizon: 366, ...fopts, age: age0 });
    if (!F0) { box.append(el("p", { class: "none-line", text: "Needs " + S.FORECAST_MIN_DAYS + " full days of visits (" + vs.values.length + " so far)" })); return; }
    // live: today is part of a day (the data ends at the last full hour). Once enough of the day has passed to say how it will go (a quarter of a usual day), today's pace joins the
    // data as its latest day and the model is fitted again, so the projection follows the live numbers (they are fetched every 5 minutes). Before that, today's actual so far
    // moves the projection only when it is already above it.
    const paceV = S.dayPace(a.hours, m, now, "v"), paceN = S.dayPace(a.hours, m, now, "n"), tv = paceV.so, tn = paceN.so;
    // Today's pace / Today's actual (the toggle in the panel's heading): "pace" starts the line ahead from the whole day at the pace of its hours so far (the white dot),
    // "actual" from what today really has so far (the black dot), also when that is below the prediction (in "pace" mode before a quarter of the day it moves the line only once above)
    const canPace = !!(paceV.est && paceV.share >= 0.25), live = canPace && projToday === "pace";
    const KEYS = F0.poor ? ["med", "lo", "hi", "poor", "great"] : ["med", "lo", "hi"], front = (arr, v) => [v, ...arr];
    let f = F0, anchored = false;
    if (live) {
      const tomorrow = new Date(today); tomorrow.setDate(tomorrow.getDate() + 1);
      // the model gets the pace only as far as the day has gone: a third of the day done = a third of the way from the prediction to the pace (an early burst is often not the whole day)
      const todayIn = Math.max(tv, F0.med[0] + (paceV.est - F0.med[0]) * Math.min(1, paceV.share));
      const F1 = S.demandForecast([...vs.values, todayIn], tomorrow, { horizon: 365, ...fopts, age: age0 != null ? age0 + 1 : undefined });
      if (F1) {
        // the line ahead starts from today's pace and eases into the model over about ten days (the gap fades by 0.9 a day), so it follows the actual instead of dropping away from the white dot;
        // the weight is how far into the day we are (half a day or more = fully)
        const gap = (paceV.est - F1.med[0]) * Math.min(1, paceV.share * 2);
        anchored = true; f = { params: F1.params }; for (const kk of KEYS) f[kk] = front(F1[kk].map((v, d) => Math.max(0, v + gap * Math.pow(0.9, d + 1))), paceV.est);
      }
    } else if (vs.values.length && (projToday === "actual" || tv > F0.med[0])) {   // Today's actual: the line starts at what today has so far, above or below the prediction
      const Pa = S.anchorForecast(F0, tv - F0.med[0]); anchored = true; f = { params: F0.params }; for (const kk of KEYS) f[kk] = front(Pa[kk], tv);
    }
    const sum = (x) => x.reduce((p, q) => p + q, 0), ratio = sum(vs.values.slice(-7)) ? sum(ns.values.slice(-7)) / sum(vs.values.slice(-7)) : 1;   // page views per visit, last 7 days
    const k = metric === "visits" ? 1 : ratio, hist = (metric === "visits" ? vs : ns).values, H = hist.length, N = H + f.med.length;
    // today's own marks: the black dot is what it has so far, the white dot the whole day at the usual pace of those hours; the dotted green line is what the model
    // predicted the day before for each past day (the model run again on the days before it) and for today (made from yesterday and before)
    // page views: the line starts at today's page views (the black dot, or the white dot at pace), not at visits x the 7-day ratio, so the gap between the two is carried ahead and fades like the visits gap does
    const pvStart = !anchored || metric === "visits" ? null : live ? paceN.est : tn, adj0 = pvStart != null ? pvStart - f.med[0] * k : 0, decay = live ? 0.9 : (f.params && f.params.phi > 0 ? f.params.phi : 0.9);
    const P = (arr, d) => Math.max(0, arr[d] * k + adj0 * Math.pow(decay, d));
    const todayNow = metric === "visits" ? tv : tn, todayEst = live ? P(f.med, 0) : null, paceDay = canPace ? (metric === "visits" ? paceV.est : paceN.est || paceV.est * k) : null, predToday = F0.med[0] * k;
    const back = new Array(H).fill(null);
    for (let i = Math.max(S.FORECAST_MIN_DAYS, H - 45); i < H; i++) {
      const di = new Date(vs.start); di.setDate(di.getDate() + i);
      const Fi = S.demandForecast(vs.values.slice(0, i), di, { horizon: 1, ...fopts, age: age0 != null ? age0 - (H - i) : undefined });
      if (Fi) back[i] = Fi.med[0] * k;
    }
    const backAt = (i) => (i < H ? back[i] : i === H ? predToday : null);
    const hourText = (h) => (h % 12 || 12) + (h < 12 ? " AM" : " PM");
    // tiles: now (real, average of the days we have) against the projection
    const perMonth = (arr, i, kk) => arr[i] * 30.44 * kk, now30 = (v) => sum(v.slice(-7)) / Math.min(7, v.length) * 30.44;   // now = the last 7 full days
    const vNow = now30(vs.values), pNow = now30(ns.values), vEnd = perMonth(f.med, 364, 1), pEnd = vEnd * ratio;
    const range = (arr, kk) => short(perMonth(arr, 364, kk));
    const pc = (x) => (x >= 0 ? "+" : "") + Math.round(x * 1000) / 10 + "%", gp = f.params || {}, x1 = (v) => "×" + (Math.round(v * 10) / 10);
    const pf = demand.pf, mEnd = demand.mult ? (demand.mult.exp || demand.mult.med)[349] : null;
    const tip = pf ? "Page by page: " + fmt(pf.found) + " of " + fmt(pf.total) + " pages shown in Google so far (" + fmt(Math.round(pf.perDay)) + " impressions a day). " +
      "Starts at yesterday (" + fmt(Math.round(gp.level || 0)) + " visits) and follows the last 7 days' growth or loss, at most doubling or halving a week (now " + pc(gp.weekNow || 0) + " a week): a damped-trend forecast, the standard exponential smoothing method (Gardner and McKenzie 1985; Hyndman, Forecasting: Principles and Practice, ETS A,Ad,N), run on log visits. The trend fades by 15% a day (half-life about 4 days), so a rise or a fall carries on for a week or two and then flattens, and it is re-read from the newest 7 days every time. The PREDICTED line cannot pass the plateau of " + fmt(Math.round((gp.plateau && gp.plateau.med) || 0)) + " visits a day (from the page-by-page data, 90% there in about " + Math.round((gp.t90 || 0) / 30.44) + " months). " +
      "The other lines are growth scenarios up to a plateau of " + fmt(Math.round((gp.plateau && gp.plateau.poor) || 0)) + " (poor), " + fmt(Math.round((gp.plateau && gp.plateau.lo) || 0)) + " (low), " + fmt(Math.round((gp.plateau && gp.plateau.hi) || 0)) + " (high) and " + fmt(Math.round((gp.plateau && gp.plateau.great) || 0)) + " (highest) visits a day. "+
      "Five scenarios, read as the 10th, 25th, 50th, 75th and 90th percentile: plateau 2.5x, 5x, 10x, 20x and 60x the first weeks. High and highest follow the competitors that made it (Semrush 2025: niche weather maps 1.5-3.5M visits a month, zoom.earth 13-19M, all years old); " +
      "predicted is half of high because those are the survivors (Ahrefs 2023: only 1.7% of new pages reach the top 10 in a year; Semrush: 4.2% of new domains keep a top-10 keyword for 13 months), while Earthdar starts above a typical new site. A judgment from those figures, not measured percentiles. " +
      "The page-by-page ceiling for a typical page is " + x1(mEnd) + " today's search clicks in a year (the plateau above). Plus internet growth (+19% a year, Cloudflare Radar 2025)" + (season ? " and seasons (Wikipedia page views of your topics)" : "") + ". Page views = visits x " + (Math.round(ratio * 10) / 10) + " (last 7 days)."
      : (lift ? "Search demand: your Search Console queries (28 days) at rank 3 would bring " + x1(lift.med) + " today's search clicks (rank 10 to 1: " + x1(lift.lo) + " to " + x1(lift.hi) + "). " :
      "Search Console not answering: no demand ceiling. ") +
      "Search is " + Math.round((gp.share ?? 0.5) * 100) + "% of visits; that part rises on an S-curve at today's growth (" + pc(gp.weekNow || 0) + " a week, at most 10%), the rest and the ceiling grow with the internet (+19% a year, Cloudflare Radar 2025)." +
      (season ? " Seasons: Wikipedia page views of your topics, " + season.months.map((v) => Math.round(v * 100)).join(" ") + " (Jan to Dec)." : "") + " Now = the last 7 days.";
    kp.append(kpi("Visits per month, in a year", fmt(Math.round(vEnd)), "now " + fmt(Math.round(vNow)) + " · low to high " + range(f.lo, 1) + "–" + range(f.hi, 1), { tip }),
      kpi("Page views per month, in a year", fmt(Math.round(pEnd)), "now " + fmt(Math.round(pNow)) + " · low to high " + range(f.lo, ratio) + "–" + range(f.hi, ratio), { tip }));
    const yr365 = (arr) => sum(arr.slice(0, 365)), yearV = yr365(f.med), yearP = yearV * ratio;
    kp.append(kpi("Next 12 months", fmt(Math.round(yearV)) + " visits", fmt(Math.round(yearP)) + " page views · " + short(yr365(f.lo)) + "–" + short(yr365(f.hi)) + " visits", { tip }));
    const as = adShare(a, m), pay = payRate(a, m);
    if (!as || !pay) kp.append(kpi("Ad revenue, next 12 months", "-", null, { off: true, tip: "Needs the page list from the Ads tab and the country table" }));
    else {
      const yr = (arr) => yr365(arr) * ratio * as.share / 1000, pctAds = Math.round(as.share * 100) + "% of page views have ads";
      const lines = REV_ROWS.map(([key, name]) => [name + " range", money(yr(key === "great" ? f.great || f.hi : f[key] || f.lo) * pay.lo) + " to " + money(yr(key === "great" ? f.great || f.hi : f[key] || f.lo) * pay.hi)]);
      kp.append(el("div", { class: "kpi wide", title: "Ad revenue in the next 12 months for each traffic line, at " + money(pay.lo) + " to " + money(pay.hi) + " per 1,000 page views. The rate follows where your visitors are (last 30 days): " +
          "the US pays most (about " + money(US_RPM[0]) + " to " + money(US_RPM[1]) + " here), Japan about half of that, Brazil about a sixth, and the rest in between, so your mix pays " + Math.round(pay.f * 100) + "% of the US rate. " +
          "Only the pages that show ads count (" + pctAds + "; " + (adsOn ? "the pages switched On in the Ads tab, the landing page and the category pages" : "ads are off: every page that could carry ads") + "). A guess, not a measurement: your AdSense report by country gives the real rate once ads run." },
        el("span", { class: "k", text: "Ad revenue, next 12 months" + (adsOn ? "" : " (ads off)") }),
        el("div", { class: "revlist" }, ...lines.map((l) => el("div", { class: "rl" }, el("em", { text: l[0] }), el("b", { text: l[1] }))))));
    }
    // chart: real days (solid line), then the projection (dashed) with its range. Zoom across time: mouse wheel, or drag over a span (mouse);
    // pinch (touch). One finger or shift + wheel moves along; double-click or Reset shows it all. The height always fits the days in view.
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", "0 0 1000 100"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("class", "projsvg"); svg.setAttribute("aria-hidden", "true");
    const plot = el("div", { class: "plot proj" }), selBox = el("div", { class: "pj-sel", hidden: true }), pinMark = el("div", { class: "pj-pin", hidden: true }, el("span", { class: "pj-chip" })), todayDot = el("div", { class: "pj-dot", hidden: true }), todayEst_ = el("div", { class: "pj-dot est", hidden: true }); plot.append(svg, selBox, pinMark, todayDot, todayEst_);
    let pinned = -1;
    const day = (i) => { const d = new Date(vs.start); d.setDate(d.getDate() + i); return d; }, fmtD = (d) => d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const hiTop = f.great || f.hi, valAt = (i) => (i < H ? Math.max(hist[i], back[i] || 0) : Math.max(P(hiTop, i - H), i === H ? todayNow : 0));
    const ymax = el("div", { class: "ymax" }), axis = el("div", { class: "xaxis" }), MINW = 7;
    let a0 = 0, a1 = N;
    if (projView) { const w = Math.max(MINW, Math.min(N, projView[1] - projView[0])), s = Math.max(0, Math.min(N - w, projView[0])); a0 = s; a1 = s + w; }
    const reset = projResetBtn();
    // tap or click a day to pin its numbers. "Chance" treats the low and high lines as the ends of an 80% range (10th and 90th percentile) of a lognormal spread
    // around the expected line: a rough reading, because the five lines are growth scenarios, not a measured error band.
    const nowLevel = sum(hist.slice(-7)) / Math.min(7, hist.length), pct = (p) => (p >= 0.995 ? ">99%" : p < 0.005 ? "<1%" : Math.round(p * 100) + "%");
    const pinLine = el("div", { class: "cpin", "aria-live": "polite" });
    const paintPin = () => {
      pinMark.hidden = pinned < 0;
      if (pinned < 0) { pinLine.replaceChildren(el("span", {}, el("em", { text: "Tap a day" }), el("b", { text: "for its levels, ad revenue and chance" }))); draw(); return; }
      const i = pinned, groups = [], longD = day(i).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" }), unitN = METRIC_NAMES[metric].toLowerCase();
      pinMark.firstChild.textContent = i === H ? "Today" : day(i).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric" });
      const list = (title, sub, rows) => el("div", { class: "pgrp" }, el("h3", { text: title }), sub ? el("p", { class: "pj-sub", text: sub }) : null, ...rows.filter(Boolean).map((r) => el("div", { class: "rl" }, el("em", { text: r[0] }), el("b", { text: r[1] }))));
      const vs0 = (x, y) => (y > 0 ? (x >= y ? "+" : "") + Math.round((x - y) / y * 100) + "%" : "–");
      if (i < H) {
        const pb = back[i];
        groups.push(list(longD, "Past day", [["Actual", fmt(Math.round(hist[i]))], pb != null ? ["Predicted the day before", fmt(Math.round(pb))] : ["Predicted the day before", "too early to predict"], pb != null ? ["Actual against predicted", vs0(hist[i], pb)] : null]));
      } else if (i === H) {
        groups.push(list(longD, "Today, so far (to " + hourText(paceV.hours) + ")", [["Actual so far", fmt(Math.round(todayNow))], ["Predicted for today", fmt(Math.round(predToday))],
          canPace ? ["Whole day at this pace", fmt(Math.round(paceDay))] : ["Whole day at this pace", "needs more of today"], canPace ? ["Pace against predicted", vs0(paceDay, predToday)] : null]));
      } else {
        const d = i - H, src = { poor: f.poor || f.lo, lo: f.lo, med: f.med, hi: f.hi, great: f.great || f.hi }, v = {};
        for (const [kk] of REV_ROWS) v[kk] = P(src[kk], d);
        groups.push(list(longD, d + (d === 1 ? " day" : " days") + " ahead: " + unitN + " per day", REV_ROWS.map(([kk, name]) => [name, fmt(Math.round(v[kk]))])));
        if (as && pay) {   // the ad revenue a month at that day's level (page views a day x 30.44 x pages with ads x the pay rate)
          const mo = (kk) => src[kk][d] * ratio * 30.44 * as.share / 1000;
          groups.push(list("Ad revenue a month at that level", null, REV_ROWS.map(([kk, name]) => [name + " range", money(mo(kk) * pay.lo) + " to " + money(mo(kk) * pay.hi)])));
        }
        groups.push(list("Chance", null, [["Above today's level (" + fmt(Math.round(nowLevel)) + ")", pct(S.chanceAbove(v, nowLevel))], ["Above 10x today", pct(S.chanceAbove(v, nowLevel * 10))]]));
      }
      pinLine.replaceChildren(...groups);
      pinLine.title = "Poor, low, predicted, high and highest are read as the 10th, 25th, 50th, 75th and 90th percentile; the chance is a rough estimate from that spread, not a guarantee. Revenue: your page views at that level, on the pages with ads, at the pay rate from your visitor countries.";
      draw();
    };
    function draw() {
      const w = a1 - a0, i0 = Math.max(0, Math.floor(a0)), i1 = Math.min(N, Math.ceil(a1));
      let max = 1; for (let i = i0; i < i1; i++) max = Math.max(max, valAt(i));
      max *= 1.04;
      const X = (i) => ((i + 0.5 - a0) / w * 1000).toFixed(1), Y = (v) => (100 - Math.max(0, Math.min(1, v / max)) * 100).toFixed(2);
      const mkp = (cls, d) => { const p = document.createElementNS(NS, "path"); p.setAttribute("class", cls); p.setAttribute("d", d); p.setAttribute("vector-effect", "non-scaling-stroke"); svg.append(p); };
      svg.replaceChildren();
      const p0 = Math.max(0, i0 - 1 - H), p1 = Math.min(f.med.length, i1 + 1 - H);   // projected days in view (one more each side so the lines reach the edges)
      if (p1 > p0) {
        const ds = []; for (let d = p0; d < p1; d++) ds.push(d);
        if (f.poor) mkp("pj-band pj-out", "M" + ds.map((d) => X(H + d) + " " + Y(P(f.great, d))).join("L") + "L" + ds.slice().reverse().map((d) => X(H + d) + " " + Y(P(f.poor, d))).join("L") + "Z");
        mkp("pj-band", "M" + ds.map((d) => X(H + d) + " " + Y(P(f.hi, d))).join("L") + "L" + ds.slice().reverse().map((d) => X(H + d) + " " + Y(P(f.lo, d))).join("L") + "Z");
        mkp("pj-med", "M" + ds.map((d) => X(H + d) + " " + Y(P(f.med, d))).join("L"));
      }
      const h0 = Math.max(0, i0 - 1), h1 = Math.min(H, i1 + 1);
      // what was predicted (dotted green), then the actual days (solid), a dotted link to today's pace, and today's two dots
      const bi = []; for (let i = Math.max(0, i0 - 1); i <= Math.min(H, i1); i++) if (backAt(i) != null) bi.push(i);
      if (bi.length > 1) mkp("pj-prev", "M" + bi.map((i) => X(i) + " " + Y(backAt(i))).join("L"));
      if (h1 > h0) mkp("pj-hist", "M" + hist.slice(h0, h1).map((v, j) => X(h0 + j) + " " + Y(v)).join("L"));
      if (H > 0 && H >= i0 - 1 && H - 1 <= i1) mkp("pj-link", "M" + X(H - 1) + " " + Y(hist[H - 1]) + "L" + X(H) + " " + Y((todayEst != null ? todayEst : Math.max(todayNow, P(f.med, 0)))));
      const dotAt = (el0, v) => { const u = (H + 0.5 - a0) / w; el0.hidden = v == null || u < 0 || u > 1; el0.style.left = (u * 100) + "%"; el0.style.top = Y(v || 0) + "%"; };
      dotAt(todayDot, todayNow); dotAt(todayEst_, todayEst);
      ymax.textContent = fmt(Math.round(max)) + " per day";
      const last = Math.max(i0, i1 - 1);
      axis.replaceChildren(el("span", { text: fmtD(day(i0)) }), el("span", { text: fmtD(day(Math.round((i0 + last) / 2))) }), el("span", { text: fmtD(day(last)) }));
      const zoomed = w < N - 0.5; reset.hidden = !zoomed; projView = zoomed ? [a0, a1] : null;
      const pp = pinned >= 0 ? (pinned + 0.5 - a0) / w : -1; pinMark.hidden = pp < 0 || pp > 1; pinMark.style.left = (pp * 100) + "%";
    }
    const setView = (s, e) => { const w = Math.max(MINW, Math.min(N, e - s)); s = Math.max(0, Math.min(N - w, s)); a0 = s; a1 = s + w; hideTip(); draw(); };
    reset.onclick = () => setView(0, N);
    const frac = (x) => { const r = plot.getBoundingClientRect(); return Math.max(0, Math.min(1, (x - r.left) / r.width)); };
    const idx = (x) => Math.max(0, Math.min(N - 1, Math.floor(a0 + frac(x) * (a1 - a0))));
    const tipAt = (ev) => { const i = idx(ev.clientX), r0 = (x) => fmt(Math.round(x));
      showTip(ev, fmtD(day(i)) + (i < H ? "\nActual " + r0(hist[i]) + (back[i] != null ? "\nPredicted " + r0(back[i]) : "") : i === H ? "\nToday so far " + r0(todayNow) + "\nPredicted " + r0(predToday) + (todayEst != null ? "\nAt this pace " + r0(todayEst) : "") : "\nPredicted " + r0(P(f.med, i - H)) + "\nLow to high " + r0(P(f.lo, i - H)) + "–" + r0(P(f.hi, i - H)))); };
    plot.addEventListener("wheel", (ev) => {
      const w = a1 - a0, r = plot.getBoundingClientRect();
      if (ev.shiftKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) {   // move along
        if (w >= N - 0.5) return;
        ev.preventDefault(); const dx = ev.deltaX || ev.deltaY; setView(a0 + dx / r.width * w, a1 + dx / r.width * w); return;
      }
      if (ev.deltaY > 0 && w >= N - 0.5) return;   // all in view already: let the page scroll
      if (ev.deltaY < 0 && w <= MINW) return;
      ev.preventDefault();
      const fx = frac(ev.clientX), c = a0 + fx * w, nw = Math.max(MINW, Math.min(N, w * Math.exp(ev.deltaY * (ev.deltaMode ? 0.05 : 0.0015))));
      setView(c - fx * nw, c - fx * nw + nw);
    }, { passive: false });
    // pointers: mouse drag = select a span; touch: one finger moves along, two fingers pinch
    const pts = new Map(), cap = (ev) => { try { plot.setPointerCapture(ev.pointerId); } catch (e) { /* pointer already gone */ } }; let drag = null;
    plot.addEventListener("pointerdown", (ev) => {
      pts.set(ev.pointerId, ev.clientX);
      if (ev.pointerType === "mouse") { if (ev.button !== 0) return; drag = { kind: "sel", x: ev.clientX }; cap(ev); return; }
      cap(ev);
      if (pts.size === 2) { const [x1, x2] = [...pts.values()]; drag = { kind: "pinch", d: Math.max(20, Math.abs(x2 - x1)), m: frac((x1 + x2) / 2), s: a0, w: a1 - a0 }; }
      else drag = { kind: "pan", x: ev.clientX, s: a0, w: a1 - a0 };
    });
    plot.addEventListener("pointermove", (ev) => {
      if (pts.has(ev.pointerId)) pts.set(ev.pointerId, ev.clientX);
      if (!drag) { tipAt(ev); return; }
      const r = plot.getBoundingClientRect();
      if (drag.kind === "sel") {
        if (Math.abs(ev.clientX - drag.x) < 6) { selBox.hidden = true; tipAt(ev); return; }
        hideTip(); const x0 = Math.min(drag.x, ev.clientX) - r.left, x1 = Math.max(drag.x, ev.clientX) - r.left;
        selBox.hidden = false; selBox.style.left = Math.max(0, x0) + "px"; selBox.style.width = (Math.min(r.width, x1) - Math.max(0, x0)) + "px";
      } else if (drag.kind === "pan") {
        const s = drag.s - (ev.clientX - drag.x) / r.width * drag.w; setView(s, s + drag.w);
      } else if (pts.size >= 2) {
        const [x1, x2] = [...pts.values()], nw = drag.w * drag.d / Math.max(20, Math.abs(x2 - x1)), c = drag.s + drag.m * drag.w, m = frac((x1 + x2) / 2);
        setView(c - m * Math.min(N, Math.max(MINW, nw)), c - m * Math.min(N, Math.max(MINW, nw)) + Math.min(N, Math.max(MINW, nw)));
      }
    });
    const end = (ev) => {
      pts.delete(ev.pointerId);
      if (drag && drag.kind === "sel") {
        selBox.hidden = true;
        if (ev.type === "pointerup" && Math.abs(ev.clientX - drag.x) < 6) { const i = idx(ev.clientX); pinned = pinned === i ? -1 : i; paintPin(); }
        if (ev.type === "pointerup" && Math.abs(ev.clientX - drag.x) >= 6) { const s = a0 + frac(Math.min(drag.x, ev.clientX)) * (a1 - a0), e = a0 + frac(Math.max(drag.x, ev.clientX)) * (a1 - a0); setView(s, e); }
        drag = null; return;
      }
      if (drag && drag.kind === "pan" && !drag.multi && ev.type === "pointerup" && Math.abs(ev.clientX - drag.x) < 6) { const i = idx(ev.clientX); pinned = pinned === i ? -1 : i; paintPin(); }
      if (drag && drag.kind === "pinch" && pts.size === 1) { const [x] = pts.values(); drag = { kind: "pan", x, s: a0, w: a1 - a0, multi: true }; return; }
      if (!pts.size) drag = null;
    };
    plot.addEventListener("pointerup", end); plot.addEventListener("pointercancel", end);
    plot.addEventListener("pointerleave", (ev) => { if (ev.pointerType === "mouse" && !drag) hideTip(); });
    plot.addEventListener("dblclick", () => { pinned = -1; setView(0, N); paintPin(); });
    draw();
    const kitem = (a1_, b1_) => el("span", {}, el("em", { text: a1_ }), el("b", { text: b1_ }));
    const key = el("div", { class: "cpin" }, kitem("Black line", "actual, " + H + " full days"), kitem("Black dot", "today so far, " + fmt(Math.round(todayNow))), ...(live ? [kitem("White dot", "today at this pace, " + fmt(Math.round(todayEst)))] : canPace ? [] : [kitem("White dot", "appears once a quarter of a usual day has passed")]),
      ...(back.some((x) => x != null) ? [kitem("Dotted green", "predicted the day before")] : []), kitem("Dashed green", "predicted ahead, " + (live ? "starting from today's pace" : projToday === "actual" ? "from today's actual" : "from yesterday")), kitem("Dark band", "low to high"), kitem("Light band", "poor to highest"));
    box.append(ymax, plot, axis, pinLine, key);
    paintPin();
  }
  // the projection's zoom (day span in view) is kept across the 5-minute refreshes; Reset sits in the panel's heading row
  let projView = null, projReset = null;
  $("proj-today").addEventListener("click", (ev) => {
    const b = ev.target.closest("button[data-today]"); if (!b) return;
    projToday = b.dataset.today; try { localStorage.setItem("ed-proj-today", projToday); } catch (e) {}
    paintProjToday(); paintProj();
  });
  paintProjToday();
  function projResetBtn() {
    if (!projReset) { projReset = el("nav", { class: "tabs", "aria-label": "Zoom" }, el("button", { type: "button", text: "Reset zoom", title: "Show all 12 months (or double-click the chart)" })); projReset.hidden = true; $("proj-h").parentElement.append(projReset); }   // the click lands on the nav (reset.onclick)
    return projReset;
  }
  $("project").addEventListener("click", () => { projecting = !projecting; $("project").setAttribute("aria-pressed", String(projecting)); if (projecting) loadAvgs(); paintProj(); });
  // the averages and an open projection keep following the real numbers: every 5 minutes (tab visible) the data is fetched again
  setInterval(() => { if (document.hidden) return; loadCompare(); if (projecting) loadAvgs(); }, 300000);

  /* the breakdown table */
  const totalFor = () => { const s = data || {}; const t = s.hours ? S.sum(s.hours, mode) : S.est(s.total || {}, mode); return metric === "visits" ? t.v : t.n; };
  const filterOf = (k) => { const f = filters.find((x) => x[0] === k); return f ? f[1] : undefined; };
  const GROUPS = [["path", "Pages"], ["country", "Countries"], ["referrer", "Referrers"], ["device", "Devices"], ["browser", "Browsers"], ["os", "Operating systems"]];
  const TOP = 5;
  const expanded = new Set();
  function paintTable() {
    const head = $("thead"), body = $("tbody"), s = data || {};
    $("table-h").textContent = "Breakdown \u00b7 " + RANGE_LABEL[range];
    const colBtn = (mk, text) => el("th", { class: "num" + (metric === mk ? " sel" : ""), scope: "col" }, el("button", { type: "button", class: "sort", "aria-pressed": String(metric === mk), title: "Rank by " + text.toLowerCase(), text, on: { click: () => setMetric(mk) } }));
    head.replaceChildren(el("th", { class: "name", scope: "col", text: "" }), colBtn("visits", "Visits"), colBtn("views", "Page views"), el("th", { class: "num share", scope: "col", text: "% of " + (metric === "visits" ? "visits" : "page views") }));
    body.replaceChildren();
    if (s.connected !== true) { body.append(el("tr", {}, el("td", { colspan: "4", class: "none", text: need(s) || "Not connected" }))); return; }
    const total = totalFor(), other = metric === "visits" ? "views" : "visits";
    for (const [dk, name] of GROUPS) {
      const rows = s.tables && s.tables[dk], err = panelErr("t_" + dk);
      const all = rows ? S.tableRows(rows, dk, metric, mode, total) : [];
      const oth = new Map(rows ? S.tableRows(rows, dk, other, mode, total).map((r) => [r.k, r.c]) : []);
      const open = expanded.has(dk), shown = open ? all : all.slice(0, TOP), active = filterOf(dk);
      const more = all.length > TOP ? el("button", { type: "button", class: "more", "aria-pressed": String(open), title: open ? "Show the top " + TOP : "Show all " + all.length, text: open ? "Top " + TOP : "All " + all.length, on: { click: () => { if (open) expanded.delete(dk); else expanded.add(dk); paintTable(); } } }) : null;
      body.append(el("tr", { class: "grp" }, el("th", { colspan: "4", scope: "colgroup" }, el("span", { text: name }), more)));
      if (!rows) { body.append(el("tr", {}, el("td", { colspan: "4", class: "none", text: "Not available", title: err || null }))); continue; }
      if (!all.length) body.append(el("tr", {}, el("td", { colspan: "4", class: "none", text: "No data" })));
      for (const r of shown) {
        const on = active !== undefined && active === r.k, vis = metric === "visits" ? r.c : oth.get(r.k) || 0, pv = metric === "visits" ? oth.get(r.k) || 0 : r.c;
        const bar = el("i", { class: "sharebar" }); bar.style.width = (Math.min(1, r.share) * 100).toFixed(1) + "%";
        body.append(el("tr", { tabindex: "0", class: on ? "on" : null, title: on ? "Remove this filter" : "Filter everything by " + r.name,
          on: { click: () => toggleFilter(dk, r.k), keydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleFilter(dk, r.k); } } } },
          el("td", { class: "name" }, el("span", { text: r.name })), el("td", { class: "num" + (metric === "visits" ? " sel" : ""), text: fmt(vis) }), el("td", { class: "num" + (metric === "views" ? " sel" : ""), text: fmt(pv) }),
          el("td", { class: "num share" }, bar, el("span", { text: (r.share * 100).toFixed(r.share < 0.1 ? 1 : 0) + "%" }))));
      }
    }
  }

  /* the map: visits by country (Equal Earth projection; shapes: Natural Earth 110m, /owner/countries-110m.json) */
  const MAP_W = 560, MAP_TOP = 84, MAP_BOTTOM = -56;
  function project(lon, lat) {
    const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
    const l = lon * Math.PI / 180, t = Math.asin(M * Math.sin(lat * Math.PI / 180)), t2 = t * t, t6 = t2 * t2 * t2;
    return [l * Math.cos(t) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2))), t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2))];
  }
  let mapSvg = null, mapPaths = {};
  async function buildMap() {
    if (mapSvg) return mapSvg;
    if (!shapes) { const r = await fetch("/owner/countries-110m.json", { credentials: "same-origin" }); if (!r.ok) throw new Error("map " + r.status); shapes = (await r.json()).c; }
    const k = MAP_W / 2 / project(180, 0)[0], top = project(0, MAP_TOP)[1] * k, bottom = project(0, MAP_BOTTOM)[1] * k;
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", (-MAP_W / 2) + " " + (-top).toFixed(1) + " " + MAP_W + " " + (top - bottom).toFixed(1));
    svg.setAttribute("class", "world"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "Visits by country");
    const list = [];
    for (const [code, rings] of Object.entries(shapes)) {
      if (code === "AQ") continue;
      let d = "", area = 0;
      for (const flat of rings) {
        let x = flat[0], y = flat[1]; const pts = [];
        for (let i = 0; i < flat.length; i += 2) { if (i) { x += flat[i]; y += flat[i + 1]; } const p = project(x / 10, y / 10); pts.push([p[0] * k, -p[1] * k]); }
        let a = 0; for (let i = 0; i < pts.length; i++) { const [x1, y1] = pts[i], [x2, y2] = pts[(i + 1) % pts.length]; a += x1 * y2 - x2 * y1; }
        area += Math.abs(a / 2);
        d += "M" + pts.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join("L") + "Z";
      }
      list.push({ code, d, area });
    }
    list.sort((a, b) => b.area - a.area);   // big ones first, so an enclave (Lesotho in South Africa) is drawn on top
    for (const c of list) { const p = document.createElementNS(NS, "path"); p.setAttribute("d", c.d); p.dataset.code = c.code; svg.append(p); mapPaths[c.code] = p; }
    let lit = null;
    svg.addEventListener("pointermove", (ev) => {
      const p = ev.target.closest && ev.target.closest("path");
      if (lit && lit !== p) lit.classList.remove("hi");
      if (!p) { lit = null; hideTip(); return; }
      lit = p; p.classList.add("hi");
      const c = mapCounts[p.dataset.code] || 0;
      showTip(ev, S.countryName(p.dataset.code) + "\n" + METRIC_NAMES[metric] + " " + fmt(c));
    });
    svg.addEventListener("pointerleave", () => { if (lit) lit.classList.remove("hi"); lit = null; hideTip(); });
    svg.addEventListener("click", (ev) => { const p = ev.target.closest && ev.target.closest("path"); if (p) toggleFilter("country", p.dataset.code); });
    mapSvg = svg;
    return svg;
  }
  let mapCounts = {};
  async function paintMap() {
    const box = $("s-map"), legend = $("s-legend"), s = data || {}, rows = s.tables && s.tables.country;
    legend.replaceChildren();
    $("p-map").querySelector("h2").textContent = METRIC_NAMES[metric] + " by country \u00b7 " + RANGE_LABEL[range];
    if (s.connected !== true || !rows) {
      box.replaceChildren(el("p", { class: "none-line", text: s.connected !== true ? (need(s) || "Not connected") : "Not available", title: panelErr("t_country") || null }));
      return;
    }
    let svg;
    try { svg = await buildMap(); } catch (e) { console.error("owner stats map: " + e.message); box.replaceChildren(el("p", { class: "none-line", text: "Map not available", title: e.message })); return; }
    if (svg.parentNode !== box) box.replaceChildren(svg);
    mapCounts = {};
    for (const r of S.tableRows(rows, "country", metric, mode, 0)) mapCounts[String(r.k).toUpperCase()] = (mapCounts[String(r.k).toUpperCase()] || 0) + r.c;
    const max = Math.max(0, ...Object.values(mapCounts)), active = filterOf("country");
    for (const [code, p] of Object.entries(mapPaths)) {
      p.setAttribute("class", "c" + S.mapClass(mapCounts[code] || 0, max) + (active === code ? " sel" : ""));
    }
    // the legend: square steps, each with its range in a tooltip
    const edges = [0, 1, 2, 3, 4, 5].map((i) => Math.ceil(max * (i / 5) ** 2));
    legend.append(el("span", { class: "lo", text: "0" }));
    for (let i = 0; i <= 5; i++) {
      const tipText = i === 0 ? "None" : fmt(Math.max(1, edges[i - 1] + (i > 1 ? 1 : 0))) + " to " + fmt(edges[i]);
      legend.append(el("i", { class: "c" + i, title: tipText }));
    }
    legend.append(el("span", { class: "hi", text: fmt(max) }));
  }

  /* filters */
  function toggleFilter(key, value) {
    const i = filters.findIndex((f) => f[0] === key);
    if (i >= 0 && filters[i][1] === value) filters.splice(i, 1);
    else if (i >= 0) filters[i] = [key, value];
    else filters.push([key, value]);
    loadStats();
  }
  function paintChips() {
    const box = $("chips");
    box.replaceChildren();
    box.hidden = !filters.length;
    for (const [k, v] of filters) {
      box.append(el("button", { type: "button", class: "fchip", title: "Remove this filter", on: { click: () => toggleFilter(k, v) } },
        el("span", { text: DIM_NAMES[k] + ": " }), el("b", { text: S.label(k, v) }), el("span", { class: "x", text: "\u00d7", "aria-hidden": "true" })));
    }
    if (filters.length > 1) box.append(el("button", { type: "button", class: "fchip clear", text: "Clear", title: "Remove all filters", on: { click: () => { filters = []; loadStats(); } } }));
  }

  function paintAll() {
    paintSystem(); paintMatrix(); paintChart(); paintTable(); paintMap(); paintChips();
    const s = data || {};
    $("stats-note").textContent = "";
  }
  function setMetric(m) {
    metric = m; paintProj();
    $("metric").querySelectorAll("[data-metric]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.metric === m)));
    paintAll();
  }
  $("metric").addEventListener("click", (e) => { const b = e.target.closest("[data-metric]"); if (b) setMetric(b.dataset.metric); });
  $("compare").addEventListener("click", () => { compare = !compare; $("compare").setAttribute("aria-pressed", String(compare)); paintAll(); });

  async function loadStats(fresh) {
    const my = ++seq;
    $("ranges").querySelectorAll("[data-range]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.range === range)));
    const btn = $("refresh"); btn.disabled = true; btn.setAttribute("aria-pressed", "true"); $("v-stats").classList.add("loading");
    const q = new URLSearchParams({ range });   // the Worker sets the exact window: whole hours, ending at the last full hour
    for (const [k, v] of filters) q.set(k, v);
    if (fresh) q.set("fresh", "1");
    const calls = [api("stats?" + q.toString()).catch(errObj)];
    if (fresh || !usageData.connected) calls.push(api("usage").catch(errObj), api("jobs").catch(errObj));
    const [s, u, j] = await Promise.all(calls);
    if (my !== seq) return;   // a newer request (another range or filter) is on its way
    btn.disabled = false; btn.setAttribute("aria-pressed", "false"); $("v-stats").classList.remove("loading");
    if (s.error === "Signed out") return;
    data = s; mode = S.scaleMode(s);
    if (u) usageData = u;
    if (j) jobsData = j;
    $("updated").textContent = s.connected === true ? "Updated " + new Date(Date.parse(s.at) || Date.now()).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
    paintAll();
    paintJobs();
    loadAvgs(fresh, range === "30d" && !filters.length && !fresh ? s : null);
    loadCompare(fresh);
  }
  /* "N more than the window before": Day, Week, Month and Year (24, 168, 720, 8,760 whole hours) against the same number of hours right before; whole site, whatever range is shown */
  let cmpData = null, cmpSeq = 0, cmpAt = 0;
  async function loadCompare(fresh) {
    const my = ++cmpSeq;
    if (fresh || !cmpData || cmpData.connected !== true || Date.now() - cmpAt > AVG_MAX_AGE) { const c = await api("stats-compare" + (fresh ? "?fresh=1" : "")).catch(errObj); if (my !== cmpSeq) return; cmpData = c; cmpAt = Date.now(); }
    paintMatrix();
  }
  let avgData = null, avgSeq = 0, avgAt = 0;
  // what the projection adds to the stats: Search Console's queries (cached 1 h by the Worker) and the topic seasons (a static file)
  const demand = { gsc: null, seasons: null, paths: null, mult: null, pf: null, at: 0 };
  // every page of the site: the sitemaps (an index of sitemap files)
  async function sitePaths() {
    const locs = (x) => [...x.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1]);
    const idx = await fetch("/sitemap.xml").then((r) => r.text());
    const files = locs(idx).filter((u) => /sitemap[^/]*\.xml$/.test(u));
    const lists = await Promise.all((files.length ? files : []).map((u) => fetch(new URL(u).pathname).then((r) => r.text()).then(locs).catch(() => [])));
    const out = (files.length ? lists.flat() : locs(idx)).map((u) => { try { return new URL(u).pathname; } catch (e) { return u; } });
    return out.length ? out : null;
  }
  async function loadDemand() {
    if (Date.now() - demand.at < 3600e3) return;
    demand.at = Date.now();
    const [g, se, paths] = await Promise.all([api("search?range=28d&pages=all").catch(errObj), fetch("/owner/seasons.json").then((r) => (r.ok ? r.json() : null)).catch(() => null), sitePaths().catch(() => null)]);
    demand.gsc = g; demand.seasons = se; demand.paths = paths;
    // page by page: worked out once per load (about 1,000 pages x 366 days x 3)
    demand.pf = g && g.connected ? S.pagePortfolio(g, paths) : null;
    demand.mult = demand.pf ? { poor: S.clickMultiplier(demand.pf, "poor"), lo: S.clickMultiplier(demand.pf, "lo"), exp: S.clickMultiplier(demand.pf, "exp"), med: S.clickMultiplier(demand.pf, "med"), hi: S.clickMultiplier(demand.pf, "hi") } : null;
    paintProj();
  }
  const AVG_MAX_AGE = 300000;   // same as the Worker cache (STATS_TTL): data older than 5 minutes is fetched again, so the projection follows the new actual days
  async function loadAvgs(fresh, reuse) {
    const my = ++avgSeq;
    if (reuse) { avgData = reuse; avgAt = Date.now(); }
    else if (fresh || !avgData || Date.now() - avgAt > AVG_MAX_AGE) { const a = await api("stats?" + new URLSearchParams({ range: "30d" }).toString() + (fresh ? "&fresh=1" : "")).catch(errObj); if (my !== avgSeq) return; avgData = a; avgAt = Date.now(); }
    paintMatrix(); paintProj();
    if (projecting) loadDemand();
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
  $("ranges").addEventListener("click", (e) => { const b = e.target.closest("[data-range]"); if (!b) return; range = b.dataset.range; loadStats(); });
  $("refresh").addEventListener("click", () => loadStats(true));

  /* ---------- Ads and settings ---------- */
  let site = null, pages = [], placements = [], on = new Set(), adsOn = false, fallback = false;
  const SLOT_NAMES = { "landing-top": "Landing top", "landing-bottom": "Landing bottom", category: "Category", "map-corner": "Map corner", "map-strip": "Map strip (phone)" };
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
    paintSite(); paintProj();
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
