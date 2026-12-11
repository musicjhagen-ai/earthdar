/* Owner dashboard, Stats tab (simplified 2026-12-10: Joe, "merge content into one easy chart and a few metrics that are really the most important").
   One source for every number: the hourly history (/api/owner/history, kept for good), cut by dash-lib.js (calc) into Pacific calendar hours, days, weeks,
   months, quarters and years. The breakdown and the map come from /api/owner/stats for the hours of the chosen range. Google comes from Search Console.
     Tiles   Visits, Page views (a click picks the chart's metric), Ad revenue, Google clicks: the range so far against the one before
     Chart   a bar per hour, day, week, month, quarter or year of the range; dashed: the range before; light: the forecast ahead; white dot: the bar
             still running at the current pace. Hover or click a bar: actual, predicted, the comparisons, the forecast. CSV of every bar.
   Removed from the page that day (in git before it): Calendar/Rolling switch, the rolling-averages row, Periods, Ad revenue ahead and the five scenarios,
   the Day by day table, the Averages matrix, the separate Forecast graph and its Model/Pace/Trend and pace-window switches. */
import * as S from "./stats-lib.js";
import * as D from "./dash-lib.js";

/* Page views are one per page load from this day on. Before it the counter also counted every map move (a map page rewrites its address on each move). */
const PV_FIX = "2026-12-10";
const PPV_DEFAULT = 1.6;
/* what 1,000 page views pay, by where the visitor is. US_RPM is for this kind of site (a map with one or two ads), a judgment: blogs quote $12 to $35 for the US,
   which is for content pages with several ad units. The other countries pay a share of the US rate (third-party AdSense guides; Google publishes no table). */
const US_RPM = [2, 8], OTHER_SHARE = 0.3;
const PAY_SHARE = { US: 1, GB: 0.8, CA: 0.85, AU: 0.85, NZ: 0.7, IE: 0.8, DE: 0.7, NL: 0.7, CH: 0.8, NO: 0.8, SE: 0.7, DK: 0.7, AT: 0.7, FR: 0.6, IT: 0.45, ES: 0.45, JP: 0.55, KR: 0.5, SG: 0.5, HK: 0.5, TW: 0.4, AE: 0.4, IL: 0.5,
  BR: 0.17, MX: 0.2, AR: 0.15, CL: 0.2, CO: 0.15, TR: 0.15, PL: 0.3, RU: 0.12, TH: 0.12, MY: 0.2, ID: 0.1, PH: 0.1, VN: 0.1, IN: 0.08, PK: 0.06, BD: 0.05, NG: 0.05, EG: 0.08, ZA: 0.2 };

export function createDash(h) {
  const { $, el, api, kpi, fmt, showTip, hideTip, adsState, onLoaded } = h;
  const NAMES = { v: "Visits", n: "Page views" }, UNITS = ["hour", "day", "week", "month", "quarter", "year"], RANGES = ["hour", "day", "week", "month", "quarter", "year", "all"];
  /* the bars a range can be cut into: always something smaller than the range itself (minutes exist for the newest hours only) */
  const SUB = { hour: ["minute"], day: ["hour"], week: ["hour", "day"], month: ["hour", "day", "week"], quarter: ["hour", "day", "week", "month"], year: ["hour", "day", "week", "month", "quarter"], all: ["hour", "day", "week", "month", "quarter", "year"] };
  const MAX_BARS = 480;   // more than this in view: neighbors are drawn as one bar (their average), until the zoom is close enough
  const ROLL_NAMES = { hour: "24-hour", day: "7-day", week: "4-week", month: "3-month", quarter: "4-quarter", year: "2-year" };
  const CAL_RANGE = { hour: "This hour", day: "Today", week: "This week", month: "This month", quarter: "This quarter", year: "This year", all: "All time" }, ROLL_RANGE = { hour: "Last 60 minutes", day: "Last 24 hours", week: "Last 7 days", month: "Last 30 days", quarter: "Last 90 days", year: "Last 365 days", all: "All time" };
  const CAL_BTN = { hour: "Hour", day: "Today", week: "Week", month: "Month", quarter: "Quarter", year: "Year", all: "All" }, ROLL_BTN = { hour: "1 H", day: "24 H", week: "7 D", month: "30 D", quarter: "90 D", year: "1 Y", all: "All" };
  const ROLL_UNIT = { minute: "minute", hour: "hour", day: "24 hours", week: "7 days", month: "30 days", quarter: "90 days", year: "365 days" }, WIN_NAMES = { today: "today so far", 24: "the last 24 hours", 168: "the last 7 days", 720: "the last 30 days", 2160: "the last 90 days" };
  const DIM_NAMES = { path: "Page", country: "Country", referrer: "Referrer", device: "Device", browser: "Browser", os: "OS" };
  const GROUPS = [["path", "Pages"], ["country", "Countries"], ["referrer", "Referrers"], ["device", "Devices"], ["browser", "Browsers"], ["os", "Operating systems"]];
  const keep = (k, v) => { try { if (v === undefined) return localStorage.getItem("ed-dash-" + k); localStorage.setItem("ed-dash-" + k, v); } catch (e) { /* storage blocked */ } return null; };
  const pick = (k, list, def) => (list.includes(keep(k)) ? keep(k) : def);
  let metric = pick("metric", ["v", "n"], "v"), range = pick("range", RANGES, "month"), grp = pick("group", UNITS.concat("minute"), "day");
  let horizon = [0, 30, 90, 365].includes(Number(keep("ahead"))) ? Number(keep("ahead")) : 30;
  const rolling = false, compare = true, basis = "model", pwin = "today";   // one way of counting: Pacific calendar periods, the model forecast, today's pace
  let siteH0 = null;   // the first counted hour of the whole site (a filtered history starts later)
  let filters = [], hist = null, C = null, measured = null, gsc = null, cur = null, prev = null, win = null, seq = 0, mins = null, MC = null, zoom = null, view = null, bsMemo = null;
  let ppvUser = Number(keep("ppv")) > 0 ? Number(keep("ppv")) : null, rpmUser = (() => { try { const r = JSON.parse(keep("rpm") || "null"); return Array.isArray(r) && r[0] > 0 && r[1] >= r[0] ? r : null; } catch (e) { return null; } })();
  const expanded = new Set();
  const errObj = (e) => ({ error: e.message, connected: false });
  const need = (d) => (d && d.need && d.need.length ? "Needs: " + d.need.join(", ") : d && d.error ? d.error : "Not connected");
  const money = (x) => "$" + (x < 100 ? x.toFixed(2) : fmt(Math.round(x)));
  const round = (x) => fmt(Math.round(x));
  const x1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
  const avgText = (x) => (x < 10 ? x1(x) : round(x));
  const signed = (x) => (Math.round(x) >= 0 ? "+" : "−") + fmt(Math.abs(Math.round(x)));
  const upDown = (d) => (!d || d.pct == null || Math.abs(d.pct) < 0.0005 ? "" : d.pct > 0 ? " up" : " down");
  const longDay = (key) => new Date(D.dayNum(key) * D.DAY).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
  const ppv = () => ppvUser || (measured ? measured.value : PPV_DEFAULT);
  const W = () => (rolling && pwin === "today" ? 24 : pwin);   // the pace window in use: rolling has no "today"
  const isOld = (a) => D.ptDay(a * D.HOUR) < PV_FIX;
  const oldTip = "Counted map moves too (before " + D.dayLabel(PV_FIX, false) + ")";
  const unitWord = (u) => (rolling ? ROLL_UNIT[u] : u);
  const stateWord = (st) => (st === "open" ? "so far" : st === "part" ? "partial" : "");

  /* ---------- the range: the calendar period that holds now, or the window that ends now ---------- */
  function rangeOf(key = range) {
    if (key === "all") return { a: C.h0, e: C.to, unit: "all", all: true, label: "All time" };
    if (key === "hour") return { ...C.at(true, "hour", C.to - 1), unit: "hour", all: false, hour: true, label: "Last full hour" };   // in whole hours (the tables and the map); the minutes are MC
    return { ...C.at(rolling, key, rolling ? C.to - 1 : C.to), unit: key, all: false, label: (rolling ? ROLL_RANGE : CAL_RANGE)[key] };
  }
  const defaultGroup = (r) => (r === "hour" ? "minute" : r === "day" ? "hour" : r === "week" || r === "month" ? "day" : r === "quarter" ? "week" : r === "year" ? "month" : !C || C.to - C.h0 <= 120 * 24 ? "day" : C.to - C.h0 <= 900 * 24 ? "week" : "month");
  /* what a bucket is compared with, in words. now: the range that holds now ("yesterday"); else any bar ("day before") */
  const prevName = (u, now) => (rolling ? ROLL_UNIT[u] + " before" : now ? { hour: "last hour", day: "yesterday", week: "last week", month: "last month", quarter: "last quarter", year: "last year" }[u] : u + " before");
  const backName = (u, now) => (rolling ? { hour: "24 hours", day: "7 days", week: "4 weeks", month: "360 days", quarter: "360 days" }[u] + " earlier"
    : now ? { hour: "same hour yesterday", day: "a week ago", week: "4 weeks ago", month: "a year ago", quarter: "a year ago" }[u] : { hour: "day", day: "week", week: "4 weeks", month: "year", quarter: "year" }[u] + " before");
  const rollName = (u) => (u === "minute" ? (MC ? MC.avgN * MC.res : 10) + "-minute" : ROLL_NAMES[u]);
  const avgName = (u) => rollName(u) + " average";
  const numU = (u, v) => (u === "minute" ? avgText(v) : round(v));   // a minute holds one or two: one decimal

  /* ---------- the window the breakdown and the map show: the range up to now, against the same part of the range before ---------- */
  function windowOf() {
    if (!C) return null;
    const R = rangeOf(); let fromH = Math.max(R.a, C.h0); const toH = C.to;
    if (R.all) fromH = Math.max(fromH, toH - 90 * 24);
    if (!(toH > fromH)) return null;
    const len = toH - fromH, P = R.all ? null : C.before(rolling, R.unit, R), prevFromH = P ? P.a : fromH - len, prevToH = P ? Math.min(P.e, P.a + len) : fromH;
    const start = siteH0 != null ? siteH0 : C.h0;   // a comparison needs the period before to be inside the counted history
    return { fromH, toH, prevFromH, prevToH, hasPrev: start <= prevFromH, label: R.all && fromH > C.h0 ? "Last 90 days" : R.label, prevText: R.all ? "the same length before" : R.hour ? "the hour before" : prevName(R.unit, true) + (C.state(R) === "open" ? " by now" : "") };
  }
  const periodLabel = () => (win ? win.label : "");

  /* ---------- the tiles: the four numbers that matter, each against the range before ---------- */
  const kl = (rows) => el("span", { class: "kls" }, rows.filter(Boolean).map(([k, v, tip, cls]) => el("span", { class: "kl", title: tip || null }, el("em", { text: k }), el("b", { class: (cls || "").trim() || null, text: v }))));
  const paceTip = "Today so far ÷ the part of a usual day that is over by now. A period still running: so far + that pace for the hours left.";
  const vsRow = (f, u) => (f.dPrev ? ["vs " + prevName(u, true), D.pctText(f.dPrev), f.prevLabel + (f.state === "open" ? " by now" : "") + ": " + fmt(f.prev), upDown(f.dPrev)] : ["vs " + prevName(u, true), "–", "Not counted yet"]);
  function paintKpis() {
    const box = $("d-kpis"); box.replaceChildren();
    if (!hist || hist.connected !== true || !C) { box.append(kpi(NAMES[metric], !hist ? "Loading" : hist.connected !== true ? "Not connected" : "No data yet", null, { off: true, tip: hist && hist.connected !== true ? need(hist) : "" })); return; }
    const hr = range === "hour";
    if (hr && !MC) { box.append(kpi(NAMES[metric], !mins ? "Loading" : mins.connected !== true ? "Not connected" : "No data yet", null, { off: true, tip: mins && mins.connected !== true ? need(mins) : "" })); return; }
    const R = hr ? { ...MC.range(rolling), unit: "hour" } : rangeOf();
    const F = hr ? { v: MC.four(rolling, "v", W(), ppv()), n: MC.four(rolling, "n", W(), ppv()) } : { v: C.four(rolling, R.unit, R, "v", W(), ppv()), n: C.four(rolling, R.unit, R, "n", W(), ppv()) };
    // the average a day (a range of one day or less: a minute or an hour)
    const mn = hr ? (Math.min(R.e, MC.to) - R.a) * MC.res : 0, hours = hr ? mn / 60 : Math.min(R.e, C.to) - Math.max(R.a, C.h0), small = hours <= 24;
    const per = (x) => (hr ? (mn > 0 ? x / mn : null) : hours > 0 ? x / (small ? hours : hours / 24) : null), un = hr ? "minute" : small ? "hour" : "day";
    for (const m of ["v", "n"]) {
      const f = F[m], old = !hr && m === "n" && isOld(Math.max(R.a, C.h0)), a = per(f.actual), open = f.state === "open";
      box.append(el("button", { type: "button", class: "kpi kx" + (metric === m ? " on" : ""), "aria-pressed": String(metric === m), title: (old ? oldTip + ". " : "") + "Show " + NAMES[m].toLowerCase() + " on the chart", on: { click: () => setMetric(m) } },
        el("span", { class: "k" }, NAMES[m], stateWord(f.state) ? el("small", { text: stateWord(f.state) }) : null), el("span", { class: "v", text: fmt(f.actual) }),
        kl([vsRow(f, R.unit), open && f.pace != null ? ["At pace", round(f.pace), paceTip] : ["Predicted", f.pred != null ? round(f.pred) : "–", "The forecast model's number for the period, made before it began"],
          ["Per " + un, a == null ? "–" : avgText(a), "The range ÷ the " + un + "s counted in it"]])));
    }
    // ad revenue: page views on pages with ads x the pay per 1,000
    const rate = payRate(), rpm = rpmUser || (rate ? [rate.lo, rate.hi] : null), share = adShare(), ads = adsState(), name = ads.adsOn ? "Ad revenue" : "Ad revenue, if on";
    if (!rpm) box.append(kpi(name, cur ? "–" : "Loading", cur ? "Needs the country table" : null, { off: true }));
    else {
      const mid = Math.sqrt(rpm[0] * rpm[1]), sh = share == null ? 1 : share, val = (pv) => money(pv * sh * mid / 1000), Fn = C.forward("n", basis, W(), ppv()), d30 = Fn ? D.total(C.perDay(Fn, "mid", 30), 0, 30) : null;
      box.append(el("div", { class: "kpi kx", title: "Page views on pages with ads x the pay per 1,000 page views ($" + rpm[0].toFixed(2) + " – $" + rpm[1].toFixed(2) + ", set under System). An estimate; the real numbers are in AdSense." },
        el("span", { class: "k" }, name, stateWord(F.n.state) ? el("small", { text: stateWord(F.n.state) }) : null), el("span", { class: "v", text: val(F.n.actual) }),
        kl([F.n.dPrev ? ["vs " + prevName(R.unit, true), D.pctText(F.n.dPrev), null, upDown(F.n.dPrev)] : null, F.n.state === "open" && F.n.pace != null ? ["At pace", val(F.n.pace), paceTip] : null,
          ["Next 30 days", d30 != null ? val(d30) : "–", "The forecast of the next 30 days, today included"]])));
    }
    box.append(gscTile());
  }

  /* ---------- Google: clicks for the newest complete Google days, as long as the range ---------- */
  function gscWindow(len) {
    if (!gsc || gsc.connected !== true || !gsc.to) return null;
    const by = gscByDay(), to = gsc.to, from = D.shiftDay(to, -(len - 1)), pFrom = D.shiftDay(from, -len);
    const add = (a) => { const o = { c: 0, i: 0, pw: 0 }; for (let k = 0; k < len; k++) { const d = by.get(D.shiftDay(a, k)); if (d) { o.c += d.c; o.i += d.i; o.pw += (d.pos || 0) * d.i; } } o.pos = o.i ? o.pw / o.i : null; return o; };
    const first = gsc.days && gsc.days.length ? gsc.days[0].d : null;
    return { from, to, cur: add(from), prev: first && first <= pFrom ? add(pFrom) : null };
  }
  let gscMap = null;
  const gscByDay = () => { if (!gscMap) { gscMap = new Map(); for (const d of (gsc && gsc.days) || []) gscMap.set(d.d, d); } return gscMap; };
  function gscTile() {
    const name = "Google clicks", off = (v, tip) => kpi(name, v, null, { off: true, tip: tip || "" });
    if (filters.length) return off("–", "Google's numbers cannot be filtered");
    if (!gsc) return off("Loading");
    const len = { hour: 7, day: 7, week: 7, month: 28, quarter: 90, year: 365 }[range] || Math.max(1, ((gsc && gsc.days) || []).length), g = gscWindow(len);
    if (gsc.connected !== true || !g) return off(gsc.connected !== true ? "Not connected" : "No data yet", gsc.connected !== true ? need(gsc) : "");
    const c = g.cur, p = g.prev, d = p ? D.delta(c.c, p.c) : null, mv = p && p.pos != null && c.pos != null ? p.pos - c.pos : null;   // a lower position is better
    return el("div", { class: "kpi kx", title: "Google Search Console, " + D.dayLabel(g.from, false) + " – " + D.dayLabel(g.to, false) + ": the newest complete Google days (about 2 days behind). More on the Search tab." },
      el("span", { class: "k" }, name, el("small", { text: len + " d" })), el("span", { class: "v", text: fmt(c.c) }),
      kl([["vs " + len + " d before", d ? D.pctText(d) : "–", p ? "The " + len + " days before: " + fmt(p.c) : "Not counted yet", upDown(d)], ["Impressions", fmt(c.i)],
        ["Position", c.pos == null ? "–" : x1(c.pos), "Average position in results; 1 is the top" + (p && p.pos != null ? ". Before: " + x1(p.pos) : ""), mv == null || Math.abs(mv) < 0.05 ? "" : mv > 0 ? "up" : "down"]]));
  }

  /* ---------- shared pieces of the charts ---------- */
  const tipOf = (lines) => lines.filter(Boolean).join("\n");
  const pinSpans = (lines) => lines.filter(Boolean).map((t, k) => { const i = t.indexOf(": "); return el("span", { class: k ? null : "ph" }, i > 0 ? el("em", { text: t.slice(0, i) }) : null, el("b", { text: i > 0 ? t.slice(i + 2) : t })); });
  /* one bar of a chart: hover or focus shows the lines in the tip, a click or Enter pins them under the chart (st remembers the pinned bar) */
  function colNode(st, pinId, cls, heightPct, label, lines) {
    const n = el("i", { class: cls, tabindex: "0" }, label != null ? el("b", { text: label }) : null);
    n.style.height = heightPct + "%";
    const pin = () => { if (st.node) st.node.classList.remove("on"); st.node = n; n.classList.add("on"); $(pinId).replaceChildren(...pinSpans(lines)); };
    n.addEventListener("pointermove", (ev) => showTip(ev, tipOf(lines))); n.addEventListener("pointerleave", hideTip);
    n.addEventListener("click", pin); n.addEventListener("keydown", (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); pin(); } });
    return n;
  }
  function lineSvg(cls, viewW, d) {
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg"), p = document.createElementNS(NS, "path");
    svg.setAttribute("class", cls); svg.setAttribute("viewBox", "0 0 " + viewW + " 100"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("aria-hidden", "true");
    p.setAttribute("d", d); p.setAttribute("vector-effect", "non-scaling-stroke"); svg.append(p); return svg;
  }
  function whisker(cell, lo, hi) { const w = el("u", { class: "whisk" }); w.style.bottom = lo + "%"; w.style.height = Math.max(0.5, hi - lo) + "%"; cell.append(w); }
  function niceMax(v) { const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p, steps = p >= 10 ? [1, 1.2, 1.6, 2, 2.4, 3, 4, 5, 6, 8, 10] : [1, 2, 4, 5, 8, 10]; return steps.find((x) => m <= x) * p; }

  /* ---------- the chart: the buckets of the range, and the forecast ahead ---------- */
  /* everything the chart, the table and the CSV say about one bucket that has begun */
  function bucketInfo(b, u) {
    const f = C.four(rolling, u, b, metric, W(), ppv());
    if (b.clip) { f.prev = f.dPrev = f.back = f.dBack = f.avg = f.dAvg = null; }   // a cut-off bar has no like-for-like bar before it
    return { b, st: f.state, f, roll: b.clip ? null : C.rollAvg(rolling, u, b, metric), v: C.sum("v", b.a, b.e), n: C.sum("n", b.a, b.e) };
  }
  function barLines(x, u) {
    const { b, f, st } = x, m = metric, val = f.actual, mi = u === "minute", old = !mi && m === "n" && isOld(Math.max(b.a, C.h0)), open = st === "open";
    return [b.label + (stateWord(st) ? " (" + stateWord(st) + ")" : ""), "Actual: " + fmt(val),
      "Predicted: " + (f.pred != null ? numU(u, f.pred) + (open && !f.est ? " · " + round(f.predNow) + " by now" : "") : "–"),
      "vs predicted: " + (f.diff ? (mi ? (f.diff.abs >= 0 ? "+" : "−") + avgText(Math.abs(f.diff.abs)) : signed(f.diff.abs)) + " (" + D.pctText(f.diff) + ")" : "–"),
      "At pace: " + (f.pace != null ? numU(u, f.pace) : "–"),
      f.dPrev ? "vs " + prevName(u) + ": " + D.pctText(f.dPrev) + " (" + fmt(f.prev) + ")" : null,
      f.dBack ? "vs " + backName(u) + ": " + D.pctText(f.dBack) + " (" + fmt(f.back) + ")" : null,
      f.dAvg ? "vs " + avgName(u) + ": " + D.pctText(f.dAvg) + " (" + avgText(f.avg) + ")" : null,
      x.p != null ? "Range before: " + fmt(x.p) + (st === "" ? " (" + D.pctText(D.delta(val, x.p)) + ")" : "") + " · " + x.pLabel : null,
      x.whole ? "Forecast: " + round(x.whole.mid) + (x.whole.hi - x.whole.lo >= 1 ? " (" + round(x.whole.lo) + " to " + round(x.whole.hi) + ")" : "") : null,
      m === "v" ? "Page views: " + fmt(x.n) : "Visits: " + fmt(x.v),
      rolling && !mi ? "Hours: " + C.spanText(b.a, b.e) : null, old ? oldTip : null];
  }
  function paintChart() {
    const box = $("d-chart"), sumBox = $("d-sum"), key = $("d-key"); box.replaceChildren(); sumBox.replaceChildren(); key.replaceChildren();
    const u = grp, m = metric, st = { node: null }, unit = unitWord(u);
    $("d-trend-h").textContent = NAMES[m] + " per " + (rolling ? ROLL_UNIT[u] : u);
    if (!hist || hist.connected !== true) { box.append(el("p", { class: "none-line", text: hist ? need(hist) : "Loading" })); return; }
    if (!C) { box.append(el("p", { class: "none-line", text: "No data yet" })); return; }
    const minute = u === "minute";
    if (minute && !MC) { box.append(el("p", { class: "none-line", text: !mins ? "Loading" : mins.connected !== true ? need(mins) : "No data yet" })); view = null; return; }
    const R = rangeOf(), to = C.to, F = minute ? null : C.forward(m, basis, W(), ppv()), PR = !minute && !R.all && compare ? C.before(rolling, R.unit, R) : null;
    // everything the range holds, in order: the minutes as they are, or buckets of hours (their numbers are worked out only for the ones in view)
    let items;
    if (minute) items = MC.bars(rolling, m, W(), ppv(), basis, compare).filter((x) => x.st !== "future" || x.fut || x.p != null);
    else {
      const bk = [range, u, rolling, horizon, C.h0, to, !!F, !!PR].join("|");
      if (!bsMemo || bsMemo.k !== bk) {
        const a = Math.max(R.a, C.h0), e = R.all ? to : R.e; let bs = C.list(rolling, u, a, Math.max(e, a + 1));
        // a bar that begins before the range (a week across the first of the month, a 7-day window across 30 days) counts only the hours inside it
        if (!R.all && R.a > C.h0) bs = bs.map((b) => (b.a < R.a ? { ...b, a: R.a, label: b.label + " (part)", clip: "start" } : b));
        if (horizon) { const endH = to + Math.min(horizon, u === "hour" ? 7 : 365) * 24; let last = bs[bs.length - 1]; while (last.e < endH && bs.length < 40000) { last = C.at(rolling, u, last.e); bs.push(last); } }
        if (!F && !PR) bs = bs.filter((b) => b.a < to);
        bsMemo = { k: bk, bs: bs.slice(-40000) };
      }
      items = bsMemo.bs;
    }
    // the part in view: the wheel zooms, a drag moves it, a double click shows everything again
    const total = items.length, zk = [range, u, rolling, horizon].join("|");
    if (!zoom || zoom.k !== zk || zoom.z0 >= total) zoom = { k: zk, z0: 0, z1: total, all: true };
    if (zoom.all) { zoom.z0 = 0; zoom.z1 = total; } else zoom.z1 = Math.min(zoom.z1, total);
    view = { total }; $("d-zoom").hidden = zoom.all;
    const vis = items.slice(zoom.z0, zoom.z1), per = minute ? 1 : Math.ceil(vis.length / MAX_BARS);
    let bars;
    if (minute) bars = vis;
    else if (per === 1) bars = vis.map((b) => {
      const x = C.state(b) === "future" ? { b, st: "future", fut: C.ahead(F, m, b.a, b.e) } : bucketInfo(b, u);
      if (x.st === "open") { const rest = C.ahead(F, m, to, b.e); if (rest) x.whole = { lo: x.f.actual + rest.lo, mid: x.f.actual + rest.mid, hi: x.f.actual + rest.hi }; }
      if (PR && b.a < R.e) { const q = C.at(rolling, u, Math.floor(PR.a + (b.a + b.e) / 2 - R.a)); if (q.a >= C.h0 && q.e <= to) { x.p = C.sum(m, q.a, q.e); x.pLabel = q.label; } }
      return x;
    });
    else {   // too many for one bar each: `per` neighbors share a bar, drawn at their average
      bars = [];
      for (let i = 0; i < vis.length; i += per) {
        const g = vis.slice(i, i + per), b = { a: g[0].a, e: g[g.length - 1].e, label: g[0].label + " – " + g[g.length - 1].label };
        if (b.a >= to) { const fu = C.ahead(F, m, b.a, b.e); bars.push({ b, st: "future", merged: g.length, fut: fu ? { lo: fu.lo / g.length, mid: fu.mid / g.length, hi: fu.hi / g.length } : null }); }
        else { const t = C.sum(m, b.a, Math.min(b.e, to)); bars.push({ b, st: "", merged: g.length, tot: t, mean: t / g.length }); }
      }
    }
    const count = bars.length, tight = count > 34, r = C.rate(m, W()), paceBar = r != null ? (minute ? r / 24 / MC.sph : r * D.UNIT_H[u] / 24) : null;
    const top = Math.max(1, ...bars.map((x) => Math.max(x.fut ? x.fut.hi : 0, x.whole ? x.whole.hi : 0, x.f ? x.f.actual : 0, x.f && x.f.pred != null ? x.f.pred : 0, x.p || 0, x.mean || 0, x.st === "open" && x.f && x.f.pace != null ? x.f.pace : 0)));
    const nice = niceMax(top), pct = (v) => (v <= 0 ? 0 : Math.max(0.6, Math.min(100, v / nice * 100)));
    const plot = el("div", { class: "plot dplot" + (zoom.all ? "" : " zoomed") }), row = el("div", { class: "cbars dbars" + (tight ? " tight" : "") + (count > 90 ? " dense" : "") });
    let anyFc = false, anyOld = false, anyDot = false;
    for (const x of bars) {
      const cell = el("div", { class: "dcol" });
      if (x.merged && x.st !== "future") {
        cell.append(colNode(st, "d-pin", x.mean ? "" : "zero", pct(x.mean), null, [x.b.label, "Average per " + unit + ": " + avgText(x.mean), "Total: " + fmt(x.tot), x.merged + " bars in one: zoom in"]));
        row.append(cell); continue;
      }
      if (x.live || (!minute && x.b.a <= to && to < x.b.e)) cell.classList.add("live");   // the bar that holds now glows slowly
      if (x.st === "future") {
        if (x.fut) {
          anyFc = true;
          const lines = [x.b.label + " (forecast" + (x.merged ? ", average per " + unit : "") + ")", NAMES[m] + ": " + numU(u, x.fut.mid), x.fut.hi - x.fut.lo >= 1 ? "Range: " + round(x.fut.lo) + " to " + round(x.fut.hi) : null, paceBar != null ? "At pace: " + numU(u, paceBar) : null,
            x.p != null ? "Range before: " + fmt(x.p) + " · " + x.pLabel : null, rolling && !minute ? "Hours: " + C.spanText(x.b.a, x.b.e) : null];
          cell.append(colNode(st, "d-pin", "fc", pct(x.fut.mid), tight ? null : round(x.fut.mid), lines)); if (!x.merged && x.fut.hi - x.fut.lo >= 1) whisker(cell, pct(x.fut.lo), pct(x.fut.hi));
        } else cell.append(el("i", { class: "zero" }));
      } else {
        const val = x.f.actual, old = !minute && m === "n" && isOld(Math.max(x.b.a, C.h0)), lines = barLines(x, u); anyOld = anyOld || old;
        if (x.whole) { anyFc = true; cell.append(colNode(st, "d-pin", "fc", pct(x.whole.mid), null, lines)); if (x.whole.hi - x.whole.lo >= 1) whisker(cell, pct(x.whole.lo), pct(x.whole.hi)); }
        cell.append(colNode(st, "d-pin", (x.st === "open" ? "open" : x.st === "part" ? "part" : "") + (old ? " old" : "") + (val ? "" : " zero"), pct(val), tight ? null : fmt(val), lines));
        if (x.st === "open" && x.f.pace != null) {   // the white dot: this bar, whole, at the current pace
          anyDot = true; const dt = el("u", { class: "pdot", title: "At the current pace: " + numU(u, x.f.pace) }); dt.style.bottom = pct(x.f.pace) + "%"; cell.append(dt);
        }
      }
      row.append(cell);
    }
    plot.append(row);
    // the range before, as a dashed step line
    if (bars.some((x) => x.p != null)) {
      let d = "", pen = false;
      bars.forEach((x, i) => { if (x.p == null) { pen = false; return; } const y = (100 - Math.min(1, x.p / nice) * 100).toFixed(2); d += (pen ? "L" : "M") + i + " " + y + "L" + (i + 1) + " " + y; pen = true; });
      plot.append(lineSvg("prevline", count, d));
    }
    const firstFut = bars.find((x) => x.st === "future" && x.fut);
    box.append(el("div", { class: "yaxis", "aria-hidden": "true" }, el("span", { text: fmt(nice) }), el("span", { text: fmt(nice / 2) }), el("span", { text: "0" })), plot,
      el("div", { class: "xaxis" }, el("span", { text: count ? bars[0].b.label : "" }), el("span", { text: firstFut ? "Forecast from " + firstFut.b.label : "" }), el("span", { text: count > 1 ? bars[count - 1].b.label : "" })),
      el("div", { class: "cpin", id: "d-pin" }));
    // the key
    key.append(el("span", { class: "k-bar", text: "Actual" }));
    if (bars.some((x) => x.st === "open")) key.append(el("span", { class: "k-open", text: "So far" }));
    if (anyDot) key.append(el("span", { class: "k-dot", text: "At pace", title: "The bar still running, whole, at the current pace" }));
    if (anyFc) key.append(el("span", { class: "k-fc", text: "Forecast", title: "The forecast model, low to high" }));
    if (bars.some((x) => x.p != null)) key.append(el("span", { class: "k-prev", text: "Range before" }));
    if (anyOld) key.append(el("span", { class: "k-old", text: "Map moves counted", title: "Before " + D.dayLabel(PV_FIX, false) + " every map move was counted as a page view. Visits were not affected." }));
    // the line under it: what the tiles do not say
    const act = (x) => (x.f ? x.f.actual : x.tot), done = bars.filter((x) => (x.f || x.tot != null) && x.st === ""), totDone = done.reduce((s, x) => s + act(x), 0), nDone = done.reduce((s, x) => s + (x.merged || 1), 0);
    const best = done.filter((x) => x.f).reduce((q, x) => (!q || x.f.actual > q.f.actual ? x : q), null), fcTot = bars.reduce((s, x) => s + (x.fut ? x.fut.mid * (x.merged || 1) : x.whole ? x.whole.mid - x.f.actual : 0), 0);
    const item = (k, v) => el("span", {}, el("em", { text: k }), el("b", { text: v }));
    if (nDone) sumBox.append(item("Average per " + unit, avgText(totDone / nDone)));
    if (best && best.f.actual) sumBox.append(item("Best", fmt(best.f.actual) + " · " + best.b.label));
    if (anyFc) sumBox.append(item("Forecast ahead", round(fcTot)));
    if (!F && (horizon || bars.some((x) => x.st === "open"))) sumBox.append(item("Forecast", noForecast()));
  }

  /* ---------- Table: the chart's buckets as rows, newest first ---------- */
  const gOf = (b) => {   // Google's numbers of a calendar bucket: only when every day of it is inside Google's complete days
    if (rolling || grp === "hour" || filters.length || !gsc || gsc.connected !== true || !gsc.to || !gsc.days || !gsc.days.length) return null;
    const from = D.ptDay(b.a * D.HOUR), to = D.ptDay((b.e - 1) * D.HOUR); if (to > gsc.to || from < gsc.days[0].d) return null;
    const by = gscByDay(), o = { c: 0, i: 0, pw: 0 }; for (let k = D.dayNum(from); k <= D.dayNum(to); k++) { const d = by.get(D.dayKey(k)); if (d) { o.c += d.c; o.i += d.i; o.pw += (d.pos || 0) * d.i; } }
    o.pos = o.i ? o.pw / o.i : null; return o;
  };
  const allBuckets = () => C.list(rolling, grp, C.h0, C.to).reverse();
  function saveCsv(out, name) {
    const a = el("a", { href: URL.createObjectURL(new Blob([D.csv(out)], { type: "text/csv" })), download: name });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }
  function downloadCsv() {
    if (!C) return;
    if (grp === "minute") {
      if (!MC) return;
      const out = [[rolling ? "minutes_ago" : "minute_pacific", "visits", "page_views"]];
      for (const x of MC.bars(rolling, "v", W(), ppv(), basis, false)) if (x.st !== "future") out.push([x.b.label, x.v, x.n]);
      saveCsv(out, "earthdar-stats-by-minute.csv"); return;
    }
    const u = grp, unit = unitWord(u).replace(/ /g, "_"), p = (d) => (d && d.pct != null ? (d.pct * 100).toFixed(1) : ""), n2 = (x) => (x == null ? "" : x.toFixed(2)), g = !rolling && u !== "hour", back = !!D.BACK[u];
    const keepM = metric, out = [[rolling ? "window" : u, "from_pacific", "to_pacific", "status",
      ...["visits", "page_views"].flatMap((k) => [k, k + "_predicted", k + "_vs_predicted_pct", k + "_at_pace", k + "_vs_previous_pct", ...(back ? [k + "_vs_earlier_pct"] : []), k + "_rolling_" + D.ROLL[u] + "_avg"]), "page_views_per_visit", ...(g ? ["google_clicks", "google_impressions", "google_position"] : [])]];
    for (const b of allBuckets().reverse()) {
      const line = [b.label, C.hourLabel(b.a), C.hourLabel(b.e), stateWord(C.state(b)) || "full"]; let v = 0, n = 0;
      for (const mm of ["v", "n"]) { metric = mm; const x = bucketInfo(b, u), f = x.f; v = x.v; n = x.n; line.push(f.actual, n2(f.pred), p(f.diff), n2(f.pace), p(f.dPrev), ...(back ? [p(f.dBack)] : []), n2(x.roll)); }
      metric = keepM; const gg = g ? gOf(b) : null;
      line.push(v ? (n / v).toFixed(3) : "", ...(g ? [gg ? gg.c : "", gg ? gg.i : "", gg && gg.pos != null ? gg.pos.toFixed(2) : ""] : []));
      out.push(line);
    }
    const a = el("a", { href: URL.createObjectURL(new Blob([D.csv(out)], { type: "text/csv" })), download: "earthdar-stats-by-" + unit + ".csv" });
    document.body.append(a); a.click(); setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ---------- Forecast ---------- */
  function payRate() {   // what 1,000 page views pay, [low, high], weighted by the country mix of the breakdown window
    const rows = cur && cur.connected === true && cur.tables && cur.tables.country; if (!rows || !rows.length) return null;
    const m = S.scaleMode(cur); let tot = 0, w = 0;
    for (const r of rows) { const n = S.est(r, m).n; tot += n; w += n * (PAY_SHARE[String(r.k).toUpperCase()] ?? OTHER_SHARE); }
    return tot > 0 ? { lo: US_RPM[0] * w / tot, hi: US_RPM[1] * w / tot, f: w / tot } : null;
  }
  function adShare() {   // the share of page views on pages that carry ads (or could, while ads are off)
    const a = adsState(), rows = cur && cur.connected === true && cur.tables && cur.tables.path;
    if (!rows || !a.pages.length) return null;
    const m = S.scaleMode(cur), strip = (p) => { p = String(p || "/").split("?")[0].replace(/^\/(es|pt|de|ja|fr|zh|ar|ko|id|th|ru|hi|it)(?=\/|$)/, "") || "/"; return p.length > 1 ? p.replace(/\/+$/, "") : p; };
    const slots = (a.site && a.site.ads && a.site.ads.slots) || {}, has = (k) => !a.adsOn || /^\d{6,20}$/.test(slots[k] || "");
    const cats = new Set(a.pages.map((p) => p.cat)), ok = new Set(a.pages.filter((p) => p.ads && (!a.adsOn || a.on.has(p.slug))).map((p) => "/" + p.slug));
    let all = 0, ad = 0;
    for (const r of rows) {
      const n = S.est(r, m).n, p = strip(r.k); all += n;
      if ((p === "/" && (has("landing-top") || has("landing-bottom"))) || (cats.has(p.slice(1)) && has("category")) || (ok.has(p) && (has("map-corner") || has("map-strip") || has("category")))) ad += n;
    }
    return all ? ad / all : null;
  }
  const counted = () => Math.floor((C.to - C.h0) / 24);
  const noForecast = () => (basis === "model" ? C.full.length + " of " + D.MODEL.minDays + " full days" : W() === 24 || W() === "today" ? "Needs 24 hours of counting" : "Needs " + W() / 24 + " days of counting, " + counted() + " so far");
  /* the ad estimate's two settings, under System: pages per visit and the pay per 1,000 page views */
  function paintSettings() {
    const rows = $("d-assume"); rows.replaceChildren();
    const row = (k, v, tip) => rows.append(el("div", { class: "row", title: tip || null }, el("span", { text: k }), v instanceof Node ? v : el("span", { text: v })));
    const num = (id, value, step, onInput) => el("input", { id, type: "number", min: "0", step, value, inputmode: "decimal", "aria-label": id, on: { change: onInput } });
    const rate = payRate(), rpm = rpmUser || (rate ? [rate.lo, rate.hi] : null), share = adShare(), a = adsState(), pv = ppv();
    row("Pages per visit", el("span", { class: "inl" }, num("d-ppv", pv.toFixed(2), "0.05", (e) => { const v = Number(e.target.value); ppvUser = v > 0 ? v : null; keep("ppv", ppvUser ? String(ppvUser) : ""); paintMain(); }),
      el("small", { text: ppvUser ? "set by you" : measured ? "measured, " + measured.days + " days" : "assumed" })), "Turns forecast visits into page views. Clear the box to go back to the measured value.");
    row("Pay per 1,000 page views", rpm ? el("span", { class: "inl" }, el("small", { text: "$" }), num("d-rpm-lo", rpm[0].toFixed(2), "0.1", setRpm), el("small", { text: "to $" }), num("d-rpm-hi", rpm[1].toFixed(2), "0.1", setRpm), el("small", { text: rpmUser ? "set by you" : "by country mix" })) : "Needs the country table",
      "Default: $" + US_RPM[0] + " to $" + US_RPM[1] + " for US visitors, less for other countries" + (rate ? " (your mix pays " + Math.round(rate.f * 100) + "% of the US rate)" : "") + ". Put in your real AdSense page RPM once you have it; clear both boxes to reset.");
    row("Pages with ads", share == null ? "–" : Math.round(share * 100) + "% of page views", "Home, category and map pages whose ads are On" + (a.adsOn ? "" : " (ads are off: the pages that could)"));
    row("Ads", a.adsOn ? "On" : "Off");
  }
  function setRpm() {
    const lo = Number($("d-rpm-lo").value), hi = Number($("d-rpm-hi").value);
    rpmUser = lo > 0 && hi >= lo ? [lo, hi] : null; keep("rpm", rpmUser ? JSON.stringify(rpmUser) : ""); paintKpis(); paintSettings();
  }

  /* ---------- Breakdown and map (the last N complete days, against the N before) ---------- */
  const filterOf = (k) => { const f = filters.find((x) => x[0] === k); return f ? f[1] : undefined; };
  function paintTable() {
    const head = $("thead"), body = $("tbody"), s = cur, mk = metric === "v" ? "visits" : "views";
    $("table-h").textContent = "Breakdown" + (win ? " · " + periodLabel() : "");
    head.replaceChildren(el("th", { class: "name", scope: "col", text: "" }), el("th", { class: "num" + (metric === "v" ? " sel" : ""), scope: "col", text: "Visits" }), el("th", { class: "num" + (metric === "n" ? " sel" : ""), scope: "col", text: "Page views" }),
      el("th", { class: "num share", scope: "col", text: "Share" }), el("th", { class: "num", scope: "col", text: "Change", title: win ? "Against " + win.prevText : null }));
    body.replaceChildren();
    if (!s) { body.append(el("tr", {}, el("td", { colspan: "5", class: "none", text: "Loading" }))); return; }
    if (s.connected !== true) { body.append(el("tr", {}, el("td", { colspan: "5", class: "none", text: need(s) }))); return; }
    const mode = S.scaleMode(s), pm = prev && prev.connected === true ? S.scaleMode(prev) : null;
    const tot = S.sum(s.hours || [], mode), total = (metric === "v" ? tot.v : tot.n) || 0, other = metric === "v" ? "views" : "visits";
    for (const [dk, name] of GROUPS) {
      const rows = s.tables && s.tables[dk], err = s.errors && s.errors["t_" + dk];
      const all = rows ? S.tableRows(rows, dk, mk, mode, total) : [], oth = new Map(rows ? S.tableRows(rows, dk, other, mode, total).map((r) => [r.k, r.c]) : []);
      const was = new Map(pm && prev.tables && prev.tables[dk] ? S.tableRows(prev.tables[dk], dk, mk, pm, 0).map((r) => [r.k, r.c]) : []);
      const open = expanded.has(dk), shown = open ? all : all.slice(0, 5), active = filterOf(dk);
      const more = all.length > 5 ? el("button", { type: "button", class: "more", "aria-pressed": String(open), title: open ? "Show the top 5" : "Show all " + all.length, text: open ? "Top 5" : "All " + all.length, on: { click: () => { if (open) expanded.delete(dk); else expanded.add(dk); paintTable(); } } }) : null;
      body.append(el("tr", { class: "grp" }, el("th", { colspan: "5", scope: "colgroup" }, el("span", { text: name }), more)));
      if (!rows) { body.append(el("tr", {}, el("td", { colspan: "5", class: "none", text: "Not available", title: err || null }))); continue; }
      if (!all.length) body.append(el("tr", {}, el("td", { colspan: "5", class: "none", text: "No data" })));
      for (const r of shown) {
        const on = active !== undefined && active === r.k, vis = metric === "v" ? r.c : oth.get(r.k) || 0, pv = metric === "v" ? oth.get(r.k) || 0 : r.c;
        const d = win && win.hasPrev && pm ? D.delta(r.c, was.get(r.k) || 0) : null;
        const bar = el("i", { class: "sharebar" }); bar.style.width = (Math.min(1, r.share) * 100).toFixed(1) + "%";
        body.append(el("tr", { tabindex: "0", class: on ? "on" : null, title: on ? "Remove this filter" : "Filter everything by " + r.name,
          on: { click: () => toggleFilter(dk, r.k), keydown: (e) => { if (e.key === "Enter" || e.key === " ") { e.preventDefault(); toggleFilter(dk, r.k); } } } },
          el("td", { class: "name" }, el("span", { text: r.name })), el("td", { class: "num" + (metric === "v" ? " sel" : ""), text: fmt(vis) }), el("td", { class: "num" + (metric === "n" ? " sel" : ""), text: fmt(pv) }),
          el("td", { class: "num share" }, bar, el("span", { text: (r.share * 100).toFixed(r.share < 0.1 ? 1 : 0) + "%" })),
          el("td", { class: "num" + upDown(d), text: d ? D.pctText(d, 0) : "–", title: d ? win.prevText[0].toUpperCase() + win.prevText.slice(1) + ": " + fmt(was.get(r.k) || 0) : null })));
      }
    }
  }
  /* the map: by country (Equal Earth projection; shapes: Natural Earth 110m, /owner/countries-110m.json) */
  const MAP_W = 560, MAP_TOP = 84, MAP_BOTTOM = -56;
  function project(lon, lat) {
    const A1 = 1.340264, A2 = -0.081106, A3 = 0.000893, A4 = 0.003796, M = Math.sqrt(3) / 2;
    const l = lon * Math.PI / 180, t = Math.asin(M * Math.sin(lat * Math.PI / 180)), t2 = t * t, t6 = t2 * t2 * t2;
    return [l * Math.cos(t) / (M * (A1 + 3 * A2 * t2 + t6 * (7 * A3 + 9 * A4 * t2))), t * (A1 + A2 * t2 + t6 * (A3 + A4 * t2))];
  }
  let mapSvg = null, mapPaths = {}, mapCounts = {}, shapes = null;
  async function buildMap() {
    if (mapSvg) return mapSvg;
    if (!shapes) { const r = await fetch("/owner/countries-110m.json", { credentials: "same-origin" }); if (!r.ok) throw new Error("map " + r.status); shapes = (await r.json()).c; }
    const k = MAP_W / 2 / project(180, 0)[0], top = project(0, MAP_TOP)[1] * k, bottom = project(0, MAP_BOTTOM)[1] * k;
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("viewBox", (-MAP_W / 2) + " " + (-top).toFixed(1) + " " + MAP_W + " " + (top - bottom).toFixed(1));
    svg.setAttribute("class", "world"); svg.setAttribute("role", "img"); svg.setAttribute("aria-label", "By country");
    const list = [];
    for (const [code, rings] of Object.entries(shapes)) {
      if (code === "AQ") continue;
      let d = "", area = 0;
      for (const flat of rings) {
        let x = flat[0], y = flat[1]; const pts = [];
        for (let i = 0; i < flat.length; i += 2) { if (i) { x += flat[i]; y += flat[i + 1]; } const p = project(x / 10, y / 10); pts.push([p[0] * k, -p[1] * k]); }
        let a = 0; for (let i = 0; i < pts.length; i++) { const [x1p, y1p] = pts[i], [x2p, y2p] = pts[(i + 1) % pts.length]; a += x1p * y2p - x2p * y1p; }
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
      showTip(ev, S.countryName(p.dataset.code) + "\n" + NAMES[metric] + " " + fmt(mapCounts[p.dataset.code] || 0));
    });
    svg.addEventListener("pointerleave", () => { if (lit) lit.classList.remove("hi"); lit = null; hideTip(); });
    svg.addEventListener("click", (ev) => { const p = ev.target.closest && ev.target.closest("path"); if (p) toggleFilter("country", p.dataset.code); });
    mapSvg = svg;
    return svg;
  }
  async function paintMap() {
    const box = $("s-map"), legend = $("s-legend"), s = cur, rows = s && s.tables && s.tables.country;
    legend.replaceChildren();
    $("p-map").querySelector("h2").textContent = NAMES[metric] + " by country" + (win ? " · " + periodLabel() : "");
    if (!s || s.connected !== true || !rows) { box.replaceChildren(el("p", { class: "none-line", text: !s ? "Loading" : s.connected !== true ? need(s) : "Not available" })); return; }
    let svg;
    try { svg = await buildMap(); } catch (e) { box.replaceChildren(el("p", { class: "none-line", text: "Map not available", title: e.message })); return; }
    if (svg.parentNode !== box) box.replaceChildren(svg);
    mapCounts = {};
    for (const r of S.tableRows(rows, "country", metric === "v" ? "visits" : "views", S.scaleMode(s), 0)) mapCounts[String(r.k).toUpperCase()] = (mapCounts[String(r.k).toUpperCase()] || 0) + r.c;
    const max = Math.max(0, ...Object.values(mapCounts)), active = filterOf("country");
    for (const [code, p] of Object.entries(mapPaths)) p.setAttribute("class", "c" + S.mapClass(mapCounts[code] || 0, max) + (active === code ? " sel" : ""));
    const edges = [0, 1, 2, 3, 4, 5].map((i) => Math.ceil(max * (i / 5) ** 2));
    legend.append(el("span", { class: "lo", text: "0" }));
    for (let i = 0; i <= 5; i++) legend.append(el("i", { class: "c" + i, title: i === 0 ? "None" : fmt(Math.max(1, edges[i - 1] + (i > 1 ? 1 : 0))) + " to " + fmt(edges[i]) }));
    legend.append(el("span", { class: "hi", text: fmt(max) }));
  }

  /* ---------- filters ---------- */
  function toggleFilter(key, value) {
    const i = filters.findIndex((f) => f[0] === key);
    if (i >= 0 && filters[i][1] === value) filters.splice(i, 1); else if (i >= 0) filters[i] = [key, value]; else filters.push([key, value]);
    load();
  }
  function paintChips() {
    const box = $("chips"); box.replaceChildren(); box.hidden = !filters.length;
    for (const [k, v] of filters) box.append(el("button", { type: "button", class: "fchip", title: "Remove this filter", on: { click: () => toggleFilter(k, v) } },
      el("span", { text: DIM_NAMES[k] + ": " }), el("b", { text: S.label(k, v) }), el("span", { class: "x", text: "×", "aria-hidden": "true" })));
    if (filters.length > 1) box.append(el("button", { type: "button", class: "fchip clear", text: "Clear", title: "Remove all filters", on: { click: () => { filters = []; load(); } } }));
  }

  /* ---------- Definitions: what every number is, for whoever opens this cold ---------- */
  function paintNotes() {
    const box = $("d-notes"); box.replaceChildren();
    const row = (k, v) => box.append(el("div", { class: "row" }, el("span", { text: k }), el("span", { class: "dim", text: v })));
    const ok = hist && hist.connected === true;
    row("Source", "Cloudflare Web Analytics, a cookieless counter in every page");
    row("Visit", "A page view that arrives from another site, a search or a typed address");
    row("Hour", "Counted by the minute up to the last full minute; Cloudflare still adds to the newest few. A minute's prediction is the model's hour ÷ 60");
    row("Chart", "The wheel zooms, a drag moves, a double click shows the whole range. Too many bars to draw: neighbors share one bar at their average until the zoom is closer");
    row("Page view", "One page load. Before " + D.dayLabel(PV_FIX, false) + ", 2026 map moves were counted too");
    row("Not counted", "Automated browsers, this device unless Count Me is on, visitors who block counters");
    row("Predicted", "The forecast model's number for a period, made from the full days before it began and spread over the hours by the usual shape of a day");
    row("vs predicted", "Actual against predicted; a period still running: against what was predicted by now");
    row("Periods", "Pacific time. A day runs midnight to midnight, a week Sunday to Saturday. The current one is shown so far and compared with the same part of the one before");
    row("At pace", "A period still running, whole: so far + today's pace (today so far ÷ the part of a usual day that is over) for the hours left");
    row("Forecast", "A damped trend (growth goes on, each day adding a bit less, then levels off) x weekday, with a low to high range");
    row("White dot", "The bar still running, whole, at the current pace: what it has so far + the rate for the time left");
    row("Sampling", !ok ? "–" : hist.sampling > 1.02 ? "Cloudflare read 1 in " + hist.sampling.toFixed(2) + " page loads of the newest days and scaled up" : "Every page load of the newest days was read");
    row("History", !ok || hist.h0 == null ? "–" : "Since " + longDay(D.ptDay(hist.h0 * D.HOUR)) + (hist.live ? " (filtered: the last 13 weeks, read live)" : ", saved for good" + (hist.more ? " (older weeks still loading)" : "")));
    const load = cur && cur.connected === true && cur.load ? S.loadMs(cur.load.p50) : null;
    row("Median page load", load == null ? "–" : S.msText(load) + (win ? " · " + periodLabel() : "") + (cur.parts > 1 ? ", average of the " + cur.parts + " weekly medians" : ""));
    row("Google", "Search Console, Pacific days; the newest 2 days are left out until Google finishes them");
  }

  /* ---------- loading ---------- */
  function paintMain() { paintControls(); paintChips(); paintKpis(); paintChart(); paintSettings(); paintNotes(); }
  function paintSide() { paintTable(); paintMap(); paintKpis(); paintSettings(); paintNotes(); }
  const pressIn = (root, attr, value) => root.querySelectorAll("[" + attr + "]").forEach((b) => b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value)));
  function paintControls() {
    const root = $("v-stats");
    if (!SUB[range].includes(grp)) grp = defaultGroup(range);
    pressIn($("d-range"), "data-range", range); pressIn($("d-group"), "data-group", grp); pressIn($("d-horizon"), "data-ahead", String(horizon));
    $("d-range").querySelectorAll("[data-range]").forEach((b) => { const k = b.dataset.range; b.textContent = (rolling ? ROLL_BTN : CAL_BTN)[k]; if (k !== "all") b.title = (rolling ? ROLL_RANGE : CAL_RANGE)[k] + (rolling ? "" : ", so far"); });
    $("d-group").querySelectorAll("[data-group]").forEach((b) => {
      const k = b.dataset.group; b.hidden = !SUB[range].includes(k);
      b.textContent = k === "minute" ? (MC && MC.res > 1 ? MC.res + " Min" : rolling ? "1 Min" : "Minute") : rolling ? { hour: "1 H", day: "24 H", week: "7 D", month: "30 D", quarter: "90 D", year: "1 Y" }[k] : k[0].toUpperCase() + k.slice(1);
    });
    $("d-horizon").parentElement.hidden = range === "hour";   // an hour has its own minutes ahead, nothing past it
  }
  function setMetric(m) { metric = m; keep("metric", m); paintMain(); paintTable(); paintMap(); }
  function setRange(r) { range = r; keep("range", r); grp = defaultGroup(r); keep("group", grp); paintMain(); loadSide(seq); }
  const qs = (extra, fresh) => { const q = new URLSearchParams(extra || {}); for (const [k, v] of filters) q.set(k, v); if (fresh) q.set("fresh", "1"); const t = q.toString(); return t ? "?" + t : ""; };
  /* The tables of a window, read a week at a time and added up: Cloudflare samples a long range harder (a 28-day read keeps about 1 page load in 10,
     a 7-day read nearly all), so four weekly reads are more exact than one 28-day read. Over 28 days: four equal pieces. */
  async function statsWindow(fromH, toH, fresh) {
    const days = (toH - fromH) / 24, step = (days <= 28 ? 7 : Math.ceil(days / 4)) * 24, parts = [];
    for (let a = fromH; a < toH; a += step) parts.push(api("stats" + qs({ fromH: a, toH: Math.min(toH, a + step) }, fresh)).catch(errObj));
    const got = await Promise.all(parts), bad = got.find((g) => g.connected !== true);
    if (bad) return bad;
    const out = { connected: true, total: { n: 0, v: 0, s: null }, hours: [], tables: {}, errors: {}, load: null, parts: got.length }, by = {}; let lw = 0, ln = 0;
    for (const g of got) {
      const m = S.scaleMode(g), t = S.sum(g.hours || [], m);
      out.total.n += t.n; out.total.v += t.v;
      for (const r of g.hours || []) { const e = S.est(r, m); out.hours.push({ t: r.t, n: e.n, v: e.v, s: null }); }
      for (const [dim, rows] of Object.entries(g.tables || {})) {
        if (!rows) continue;
        const map = by[dim] || (by[dim] = new Map());
        for (const r of rows) { const e = S.est(r, m), c = map.get(r.k) || { k: r.k, n: 0, v: 0, s: null }; c.n += e.n; c.v += e.v; map.set(r.k, c); }
      }
      Object.assign(out.errors, g.errors || {});
      if (g.load && g.load.p50 != null) { const w = g.load.n || t.n || 1; lw += S.loadMs(g.load.p50) * w; ln += w; }
    }
    for (const [dim, map] of Object.entries(by)) out.tables[dim] = [...map.values()];
    if (ln) out.load = { p50: lw / ln, n: ln };
    return out;
  }
  async function loadSide(my, fresh) {
    win = windowOf(); cur = null; prev = null; paintSide();
    if (!win) { cur = hist && hist.connected !== true ? hist : { connected: true, tables: {}, hours: [], total: { n: 0, v: 0, s: null } }; paintSide(); return; }
    const [c, p] = await Promise.all([statsWindow(win.fromH, win.toH, fresh), win.hasPrev && win.prevToH > win.prevFromH ? statsWindow(win.prevFromH, win.prevToH, fresh) : Promise.resolve(null)]);
    if (my !== seq) return;
    cur = c; prev = p; paintSide();
  }
  /* the newest hours by the minute: the Hour range, and the first row of Periods */
  async function loadMinutes(fresh) {
    const my = seq, g = await api("minutes" + qs(null, fresh)).catch(errObj);
    if (my !== seq || g.error === "Signed out") return;
    mins = g; MC = C && g.connected === true && g.s0 != null ? D.minuteCalc(g, C) : null;
    paintControls();
    if (range === "hour") { paintKpis(); paintChart(); }
  }
  async function load(fresh) {
    const my = ++seq, btn = $("refresh");
    btn.disabled = true; btn.setAttribute("aria-pressed", "true"); $("v-stats").classList.add("loading"); paintControls();
    let hst = await api("history" + qs(null, fresh)).catch(errObj);
    for (let i = 0; i < 3 && hst.connected === true && hst.more; i++) { const nx = await api("history" + qs(null, true)).catch(errObj); if (nx.connected !== true) break; hst = nx; }   // older weeks, 12 a call
    if (my !== seq) return;
    btn.disabled = false; btn.setAttribute("aria-pressed", "false"); $("v-stats").classList.remove("loading");
    if (hst.error === "Signed out") return;
    hist = hst; C = hist.connected === true && hist.h0 != null && hist.to > hist.h0 ? D.calc(hist, { fixKey: PV_FIX }) : null; measured = C ? D.pagesPerVisit(C.days, PV_FIX) : null;
    if (hist.connected === true && !hist.live && hist.h0 != null) siteH0 = hist.h0;
    $("updated").textContent = hist.connected === true ? "Updated " + new Date(Date.parse(hist.at) || Date.now()).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
    if (!keep("group")) grp = defaultGroup(range);
    MC = C && mins && mins.connected === true && mins.s0 != null ? D.minuteCalc(mins, C) : null;
    paintMain();
    loadSide(my, fresh);
    loadMinutes(fresh);
    if (!gsc || fresh || Date.now() - gscAt > 3600e3) { const g = await api("search?range=16m" + (fresh ? "&fresh=1" : "")).catch(errObj); gsc = g; gscMap = null; gscAt = Date.now(); if (my === seq) paintKpis(); }
    if (onLoaded) onLoaded(fresh);
  }
  let gscAt = 0;

  const on = (id, attr, fn) => $(id).addEventListener("click", (e) => { const b = e.target.closest("[" + attr + "]"); if (b) fn(b.getAttribute(attr)); });
  on("d-range", "data-range", setRange);
  on("d-group", "data-group", (v) => { grp = v; keep("group", v); paintControls(); paintChart(); });
  on("d-horizon", "data-ahead", (v) => { horizon = Number(v); keep("ahead", v); paintControls(); paintChart(); });
  $("d-csv").addEventListener("click", downloadCsv);
  /* the chart zooms with the wheel (around the pointer), moves with a drag (or a sideways scroll), and a double click or Reset shows the whole range */
  let zraf = 0, drag = null, dragged = false;
  const plotAt = (ev) => (ev.target && ev.target.closest ? ev.target.closest(".dplot") : null);
  const rezoom = (z0, len) => {
    if (!view || !zoom) return;
    const t = view.total; len = Math.max(Math.min(4, t), Math.min(t, Math.round(len))); z0 = Math.max(0, Math.min(t - len, Math.round(z0)));
    zoom.z0 = z0; zoom.z1 = z0 + len; zoom.all = len >= t; hideTip();
    if (!zraf) zraf = setTimeout(() => { zraf = 0; paintChart(); }, 16);   // a timer, not an animation frame: a frame never comes while the tab is in the background
  };
  $("d-chart").addEventListener("wheel", (ev) => {
    const plot = plotAt(ev); if (!plot || !view || !zoom || view.total < 5) return;
    const len = zoom.z1 - zoom.z0, rect = plot.getBoundingClientRect(), fx = Math.max(0, Math.min(1, (ev.clientX - rect.left) / rect.width));
    if (ev.shiftKey || Math.abs(ev.deltaX) > Math.abs(ev.deltaY)) {   // sideways: move
      if (zoom.all) return;
      ev.preventDefault(); rezoom(zoom.z0 + ((ev.deltaX || ev.deltaY) > 0 ? 1 : -1) * Math.max(1, Math.round(len * 0.1)), len); return;
    }
    if (ev.deltaY > 0 && zoom.all) return;   // everything is in view already: the page scrolls
    ev.preventDefault();
    const nl = Math.max(4, Math.min(view.total, ev.deltaY < 0 ? Math.floor(len * 0.8) : Math.ceil(len * 1.25))), at = zoom.z0 + fx * len;
    rezoom(at - fx * nl, nl);
  }, { passive: false });
  $("d-chart").addEventListener("pointerdown", (ev) => { const plot = plotAt(ev); if (!plot || !zoom || zoom.all || ev.button !== 0) return; drag = { x: ev.clientX, z0: zoom.z0, len: zoom.z1 - zoom.z0, w: plot.getBoundingClientRect().width || 1, moved: false }; });
  window.addEventListener("pointermove", (ev) => { if (!drag) return; const dx = ev.clientX - drag.x; if (Math.abs(dx) > 4) drag.moved = true; if (drag.moved) rezoom(drag.z0 - Math.round(dx / drag.w * drag.len), drag.len); });
  window.addEventListener("pointerup", () => { if (drag && drag.moved) { dragged = true; setTimeout(() => { dragged = false; }, 0); } drag = null; });
  $("d-chart").addEventListener("click", (ev) => { if (dragged) { ev.stopPropagation(); ev.preventDefault(); } }, true);   // the end of a drag is not a click on a bar
  const zoomOut = () => { if (zoom) { zoom.all = true; paintChart(); } };
  $("d-chart").addEventListener("dblclick", (ev) => { if (plotAt(ev)) zoomOut(); });
  $("d-zoom").addEventListener("click", zoomOut);
  $("refresh").addEventListener("click", () => load(true));
  // the folds remember whether they were left open
  $("v-stats").querySelectorAll("details.fold[id]").forEach((d) => { const s = keep("fold-" + d.id); if (s === "1") d.open = true; else if (s === "0") d.open = false; d.addEventListener("toggle", () => keep("fold-" + d.id, d.open ? "1" : "0")); });
  // the numbers keep following the site: every 5 minutes while the tab is in view
  setInterval(() => { if (!document.hidden && !$("v-stats").hidden && hist) load(); }, 300e3);
  setInterval(() => { if (!document.hidden && !$("v-stats").hidden && hist && range === "hour") loadMinutes(); }, 60e3);   // the Hour range follows by the minute

  return { load, repaint: () => { paintKpis(); paintSettings(); } };
}
