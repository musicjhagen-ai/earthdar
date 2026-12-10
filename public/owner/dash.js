/* Owner dashboard, Stats tab. One source for every number on it: the hourly history (/api/owner/history, kept for good), cut by dash-lib.js (calc) either into
   Pacific calendar hours, days, weeks, months, quarters and years (Calendar PT) or into windows that end now (Rolling). The breakdown tables and the map come
   from /api/owner/stats for the hours of the chosen range, with the same part of the range before for the change column. Google comes from Search Console.
     Tiles      the chosen range, visits and page views: actual, predicted, the two compared, at the current pace, against the range before and the average;
                the average a day; ad revenue
     Search     Google clicks, impressions, click rate and position
     Chart      a bar per hour, day, week, month, quarter or year of the range; a click on a bar pins its numbers (actual, predicted, the difference, at pace,
                against the bar before, a week before, the average, the range before). Dashed: the range before. Line: the rolling average. Ticks: predicted.
                Ahead: the forecast past the range, on the chosen basis (model, pace, trend)
     Periods    every range at once, the same numbers
     Table      the chart's buckets as rows, newest first, with Google's numbers; CSV of all of it
     Averages   24 hours, 7, 30, 90, 365 days and all time against the same length before, and the average hour, day, week, month, quarter and year of each
     Forecast   a graph (hover or tap a day) and a table of visits, page views and ad revenue for the next 7, 30, 90 and 365 days, with every assumption listed */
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
  let metric = pick("metric", ["v", "n"], "v"), rolling = keep("mode") === "roll", range = pick("range", RANGES, "month"), grp = pick("group", UNITS.concat("minute"), "day");
  let compare = keep("compare") !== "0", horizon = [0, 30, 90, 365].includes(Number(keep("ahead"))) ? Number(keep("ahead")) : 0, basis = pick("basis", ["model", "pace", "trend"], "model");
  let pwin = [24, 168, 720, 2160].includes(Number(keep("win"))) ? Number(keep("win")) : "today", projDays = [30, 90, 365].includes(Number(keep("proj"))) ? Number(keep("proj")) : 365;
  let siteH0 = null;   // the first counted hour of the whole site (a filtered history starts later)
  let filters = [], hist = null, C = null, measured = null, btMemo = null, gsc = null, cur = null, prev = null, win = null, seq = 0, allRows = false, mins = null, MC = null, zoom = null, view = null, bsMemo = null;
  let ppvUser = Number(keep("ppv")) > 0 ? Number(keep("ppv")) : null, rpmUser = (() => { try { const r = JSON.parse(keep("rpm") || "null"); return Array.isArray(r) && r[0] > 0 && r[1] >= r[0] ? r : null; } catch (e) { return null; } })();
  const expanded = new Set();
  /* the five scenarios (Poor, Low, Predicted, High, Highest): page by page from Search Console (what Google shows now, what it will find), an S-curve toward a ceiling set
     from competitors and SEO studies (stats-lib.js demandForecast, PLATEAU), the seasons of the topics. Joe's 12-07 forecast, kept beside the model. */
  const SCN = [["poor", "Poor"], ["lo", "Low"], ["med", "Predicted"], ["hi", "High"], ["great", "Highest"]];
  const demand = { gsc: null, seasons: null, paths: null, pf: null, mult: null, at: 0 };
  let scn = keep("scn") === "1", scnMemo = null;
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

  /* ---------- the tiles: the range in four numbers, for visits and page views; the average; ad revenue ---------- */
  const kl = (rows) => el("span", { class: "kls" }, rows.filter(Boolean).map(([k, v, tip, cls]) => el("span", { class: "kl", title: tip || null }, el("em", { text: k }), el("b", { class: (cls || "").trim() || null, text: v }))));
  const paceTip = () => "The current pace is set by " + WIN_NAMES[W()] + (W() === "today" ? " ÷ the part of a usual day that is over by now (shown once a quarter of it is over)" : "") + ". A period still running: so far + that pace for the hours left.";
  /* the rows every period gets: predicted, the two compared, at pace, then what it is compared with */
  function fourRows(f, u, now) {
    const open = f.state === "open";
    return [
      ["Predicted", f.pred != null ? round(f.pred) : "–", f.pred == null ? "The model needs 7 full days before the period" : f.est ? "So far + the model for the rest (counting began after this period started)" : "The forecast model's number for the whole period, made before it began" + (open ? ". By now: " + round(f.predNow) : "")],
      ["vs predicted", f.diff ? D.pctText(f.diff) : "–", f.diff ? "Actual " + fmt(f.actual) + " against " + round(f.predNow) + " predicted" + (open ? " by now" : "") + ": " + signed(f.diff.abs) : null, upDown(f.diff)],
      ["At pace", f.pace != null ? round(f.pace) : "–", paceTip()],
      f.dPrev ? ["vs " + prevName(u, now), D.pctText(f.dPrev), f.prevLabel + (open ? " by now" : "") + ": " + fmt(f.prev), upDown(f.dPrev)] : null,
      f.dBack ? ["vs " + backName(u, now), D.pctText(f.dBack), f.backLabel + (open ? " by now" : "") + ": " + fmt(f.back), upDown(f.dBack)] : null,
      f.dAvg ? ["vs " + ROLL_NAMES[u] + " avg", D.pctText(f.dAvg), "The mean of the " + D.ROLL[u] + " before" + (open ? ", by now" : "") + ": " + avgText(f.avg), upDown(f.dAvg)] : null];
  }
  function paintKpis() {
    const box = $("d-kpis"); box.replaceChildren();
    if (!hist || hist.connected !== true || !C) { box.append(kpi(NAMES[metric], !hist ? "Loading" : hist.connected !== true ? "Not connected" : "No data yet", null, { off: true, tip: hist && hist.connected !== true ? need(hist) : "" })); return; }
    const hr = range === "hour";
    if (hr && !MC) { box.append(kpi(NAMES[metric], !mins ? "Loading" : mins.connected !== true ? "Not connected" : "No data yet", null, { off: true, tip: mins && mins.connected !== true ? need(mins) : "" })); return; }
    const R = hr ? { ...MC.range(rolling), unit: "hour" } : rangeOf();
    const F = hr ? { v: MC.four(rolling, "v", W(), ppv()), n: MC.four(rolling, "n", W(), ppv()) } : { v: C.four(rolling, R.unit, R, "v", W(), ppv()), n: C.four(rolling, R.unit, R, "n", W(), ppv()) };
    for (const m of ["v", "n"]) {
      const f = F[m], old = !hr && m === "n" && isOld(Math.max(R.a, C.h0));
      box.append(el("button", { type: "button", class: "kpi kx" + (metric === m ? " on" : ""), "aria-pressed": String(metric === m), title: old ? oldTip : null, on: { click: () => setMetric(m) } },
        el("span", { class: "k" }, NAMES[m], stateWord(f.state) ? el("small", { text: stateWord(f.state) }) : null), el("span", { class: "v", text: fmt(f.actual) }), kl(fourRows(f, R.unit, true))));
    }
    // the average: per day of the hours counted (a range of one day: per hour)
    const mn = hr ? (Math.min(R.e, MC.to) - R.a) * MC.res : 0, hours = hr ? mn / 60 : Math.min(R.e, C.to) - Math.max(R.a, C.h0), small = hours <= 24;
    const per = (x) => (hr ? (mn > 0 ? x / mn : null) : hours > 0 ? x / (small ? hours : hours / 24) : null), un = hr ? "a minute" : small ? "an hour" : "a day";
    const last = rolling ? C.at(true, "day", C.to - 1) : C.before(false, "day", C.at(false, "day", C.to)), r7 = C.rollAvg(rolling, "day", last, metric), a = per(F[metric].actual);
    box.append(el("div", { class: "kpi kx", title: "The range ÷ the " + (hr ? "minutes" : small ? "hours" : "days") + " counted in it (" + (hr ? mn : small ? hours : x1(hours / 24)) + ")" },
      el("span", { class: "k", text: "Average " + un }), el("span", { class: "v", text: a == null ? "–" : avgText(a) }),
      kl([["Visits " + un, a == null ? "–" : avgText(per(F.v.actual))], ["Page views " + un, a == null ? "–" : avgText(per(F.n.actual))], ["Per visit", F.v.actual ? (F.n.actual / F.v.actual).toFixed(2) : "–", "Page views ÷ visits"],
        ["7-day average", r7 == null ? "–" : avgText(r7), "The mean of the last 7 full " + (rolling ? "24-hour windows" : "days") + ", " + NAMES[metric].toLowerCase()]])));
    // ad revenue: page views on pages with ads x the pay per 1,000
    const rate = payRate(), rpm = rpmUser || (rate ? [rate.lo, rate.hi] : null), share = adShare(), ads = adsState(), name = ads.adsOn ? "Ad revenue" : "Ad revenue, if on";
    if (!rpm) { box.append(kpi(name, cur ? "–" : "Loading", cur ? "Needs the country table" : null, { off: true })); return; }
    const mid = Math.sqrt(rpm[0] * rpm[1]), sh = share == null ? 1 : share, val = (pv) => money(pv * sh * mid / 1000), Fn = C.forward("n", basis, W(), ppv()), d30 = Fn ? D.total(C.perDay(Fn, "mid", 30), 0, 30) : null;
    box.append(el("div", { class: "kpi kx", title: "Page views on pages with ads x the pay per 1,000 page views (the middle of low and high). An estimate; your real numbers are in AdSense." },
      el("span", { class: "k" }, name, stateWord(F.n.state) ? el("small", { text: stateWord(F.n.state) }) : null), el("span", { class: "v", text: val(F.n.actual) }),
      kl([["At pace", F.n.pace != null ? val(F.n.pace) : "–", paceTip()], ["Next 30 days", d30 != null ? val(d30) : "–", "The forecast (" + basis + ") of the next 30 days, today included"],
        ["Per 1,000 views", "$" + rpm[0].toFixed(2) + " – $" + rpm[1].toFixed(2), rpmUser ? "Set by you, under Forecast" : "By country mix; set your own under Forecast"], ["Pages with ads", share == null ? "–" : Math.round(share * 100) + "%", "The share of page views on pages that carry ads" + (ads.adsOn ? "" : " (ads are off: the pages that could)")]])));
  }

  /* ---------- the rolling averages: hourly, daily, weekly, monthly, quarterly, yearly, each against the same length before ---------- */
  const AVG_TAG = { hour: "24 h", day: "7 d", week: "4 w", month: "3 mo", quarter: "4 q", year: "2 y" }, AVG_NAME = { hour: "Hourly", day: "Daily", week: "Weekly", month: "Monthly", quarter: "Quarterly", year: "Yearly" };
  function paintAvgs() {
    const box = $("d-avgs"); box.replaceChildren(); box.hidden = !(hist && hist.connected === true && C);
    if (box.hidden) return;
    const m = metric, to = C.to, hrs = to - C.h0;
    for (const u of UNITS) {
      const k = D.ROLL[u], L = D.UNIT_H[u], last = rolling ? C.at(true, u, to - 1) : C.before(false, u, C.at(false, u, to));
      let val = C.rollAvg(rolling, u, last, m), was = null, d = null, soFar = false;
      if (val != null) { const pv = C.rollAvg(rolling, u, C.before(rolling, u, last, k), m); if (pv != null) { was = pv; d = D.delta(val, pv); } }
      else if (hrs >= L) { val = C.sum(m, C.h0, to) / (hrs / L); soFar = true; }
      const start = Math.max(C.before(rolling, u, last, k - 1).a, C.h0), old = m === "n" && isOld(start);
      const whole = k + " " + (rolling ? ROLL_UNIT[u] : u) + (k > 1 ? "s" : "") + (rolling ? "" : " (calendar)");
      const tip = val == null ? "Needs " + (L >= 168 ? Math.round(L / 24 / 7 * 10) / 10 + " weeks" : L / 24 + " day") + " of counting, " + counted() + " days so far"
        : soFar ? "Fewer than " + whole + " are counted: the mean of everything counted so far (" + x1(hrs / L) + " " + u + "s)"
        : "The mean of the last " + whole + " ending at the last full " + u + (was != null ? ". The " + whole + " before: " + avgText(was) : ". The " + whole + " before are not all counted") + (old ? ". " + oldTip : "");
      box.append(el("div", { class: "kpi kx av" + (soFar ? " sofar" : ""), title: tip },
        el("span", { class: "k" }, AVG_NAME[u] + " avg", el("small", { text: soFar ? "so far" : AVG_TAG[u] })),
        el("span", { class: "v" + (old ? " old" : ""), text: val == null ? "–" : avgText(val) }),
        el("span", { class: "kls" }, el("span", { class: "kl" }, el("em", { text: "vs before" }), el("b", { class: upDown(d).trim() || null }, d ? D.pctText(d) : "–", d && was != null ? el("small", { text: "was " + avgText(was) }) : null)))));
    }
  }

  /* ---------- Search: Google's numbers for the newest complete Google days ---------- */
  function gscWindow(len) {
    if (!gsc || gsc.connected !== true || !gsc.to) return null;
    const by = gscByDay(), to = gsc.to, from = D.shiftDay(to, -(len - 1)), pFrom = D.shiftDay(from, -len);
    const add = (a) => { const o = { c: 0, i: 0, pw: 0 }; for (let k = 0; k < len; k++) { const d = by.get(D.shiftDay(a, k)); if (d) { o.c += d.c; o.i += d.i; o.pw += (d.pos || 0) * d.i; } } o.pos = o.i ? o.pw / o.i : null; return o; };
    const first = gsc.days && gsc.days.length ? gsc.days[0].d : null;
    return { from, to, cur: add(from), prev: first && first <= pFrom ? add(pFrom) : null };
  }
  let gscMap = null;
  const gscByDay = () => { if (!gscMap) { gscMap = new Map(); for (const d of (gsc && gsc.days) || []) gscMap.set(d.d, d); } return gscMap; };
  function paintGsc() {
    const box = $("d-gsc"); box.replaceChildren();
    const len = { hour: 7, day: 7, week: 7, month: 28, quarter: 90, year: 365 }[range] || Math.max(1, ((gsc && gsc.days) || []).length);
    const item = (k, v, d, tip) => el("span", { class: "gi", title: tip || null }, el("em", { text: k }), el("b", { text: v }), d ? el("i", { class: d[1], text: d[0] }) : null);
    box.append(el("b", { class: "gh", text: "Search" }));
    if (filters.length) { box.append(el("span", { class: "gi", text: "Not filtered", title: "Google's numbers cannot be filtered by the filters above" })); return; }
    if (!gsc) { box.append(el("span", { class: "gi", text: "Loading" })); return; }
    const g = gscWindow(len);
    if (gsc.connected !== true || !g) { box.append(el("span", { class: "gi", text: gsc.connected !== true ? "Not connected" : "No Google data yet", title: gsc.connected !== true ? need(gsc) : null })); return; }
    const c = g.cur, p = g.prev, ch = (x, y) => { const d = p ? D.delta(x, y) : null; return d ? [D.pctText(d), upDown(d).trim()] : null; }, ctr = (o) => (o.i ? o.c / o.i : null);
    const pts = p && ctr(p) != null && ctr(c) != null ? (ctr(c) - ctr(p)) * 100 : null, mv = p && p.pos != null && c.pos != null ? p.pos - c.pos : null;   // a lower position number is better
    const before = "The " + len + " days before: ";
    box.append(el("span", { class: "gi", title: D.dayLabel(g.from, false) + " – " + D.dayLabel(g.to, false) + ", the newest complete Google days" }, el("em", { text: len + " d" })),
      item("Clicks", fmt(c.c), ch(c.c, p && p.c), p ? before + fmt(p.c) : null), item("Impressions", fmt(c.i), ch(c.i, p && p.i), p ? before + fmt(p.i) : null),
      item("Click rate", ctr(c) == null ? "–" : (ctr(c) * 100).toFixed(1) + "%", pts == null || Math.abs(pts) < 0.05 ? null : [(pts > 0 ? "+" : "−") + Math.abs(pts).toFixed(1), pts > 0 ? "up" : "down"], p && ctr(p) != null ? before + (ctr(p) * 100).toFixed(1) + "%" : null),
      item("Position", c.pos == null ? "–" : x1(c.pos), mv == null || Math.abs(mv) < 0.05 ? null : [(mv > 0 ? "▲" : "▼") + Math.abs(mv).toFixed(1), mv > 0 ? "up" : "down"], "Average position in results; 1 is the top" + (p && p.pos != null ? ". " + before + x1(p.pos) : "")));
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
    let anyFc = false, anyPred = false, anyOld = false, anyDot = false;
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
        if (x.f.pred != null && !x.f.est) { anyPred = true; const t = el("u", { class: "ptick" }); t.style.bottom = pct(x.f.pred) + "%"; cell.append(t); }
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
    // the current pace, as a dotted line across
    if (paceBar != null && paceBar <= nice) { const y = (100 - paceBar / nice * 100).toFixed(2); plot.append(lineSvg("paceline", 100, "M0 " + y + "L100 " + y)); }
    // the rolling average of the full buckets, over the bars
    const pts = []; bars.forEach((x, i) => { if (x.roll != null) pts.push([(i + 0.5) / count * 100, 100 - Math.min(1, x.roll / nice) * 100]); });
    if (pts.length > 1) plot.append(lineSvg("avgline", 100, "M" + pts.map((q) => q[0].toFixed(2) + " " + q[1].toFixed(2)).join("L")));
    const firstFut = bars.find((x) => x.st === "future" && x.fut);
    box.append(el("div", { class: "yaxis", "aria-hidden": "true" }, el("span", { text: fmt(nice) }), el("span", { text: fmt(nice / 2) }), el("span", { text: "0" })), plot,
      el("div", { class: "xaxis" }, el("span", { text: count ? bars[0].b.label : "" }), el("span", { text: firstFut ? "Forecast from " + firstFut.b.label : "" }), el("span", { text: count > 1 ? bars[count - 1].b.label : "" })),
      el("div", { class: "cpin", id: "d-pin" }));
    // the key
    key.append(el("span", { class: "k-bar", text: "Actual" }));
    if (bars.some((x) => x.st === "open")) key.append(el("span", { class: "k-open", text: "So far" }));
    if (anyFc) key.append(el("span", { class: "k-fc", text: "Forecast" + (basis === "model" ? "" : " · " + basis), title: { model: "The forecast model, low to high", pace: "Every day at the current pace", trend: "The pace window's average, changing as it did" }[basis] }));
    if (anyPred) key.append(el("span", { class: "k-pred", text: "Predicted", title: "The forecast model's number for each bar, made before the bar began" }));
    if (pts.length > 1) key.append(el("span", { class: "k-avg", text: avgName(u) }));
    if (anyDot) key.append(el("span", { class: "k-dot", text: "At pace", title: "The bar that is still running, whole, at the current pace: what it has so far + the rate for the time left" }));
    if (paceBar != null && paceBar <= nice) key.append(el("span", { class: "k-pace", text: "Pace", title: paceTip() }));
    if (bars.some((x) => x.p != null)) key.append(el("span", { class: "k-prev", text: "Range before" }));
    if (anyOld) key.append(el("span", { class: "k-old", text: "Map moves counted", title: "Before " + D.dayLabel(PV_FIX, false) + " every map move was counted as a page view. Visits were not affected." }));
    // the line under it: totals of what is shown, against the range before
    const act = (x) => (x.f ? x.f.actual : x.tot), begun = bars.filter((x) => x.f || x.tot != null), done = begun.filter((x) => x.st === ""), tot = begun.reduce((s, x) => s + act(x), 0), totDone = done.reduce((s, x) => s + act(x), 0), nDone = done.reduce((s, x) => s + (x.merged || 1), 0);
    const withP = done.filter((x) => x.p != null), pTot = withP.reduce((s, x) => s + x.p, 0), dTot = withP.length ? D.delta(withP.reduce((s, x) => s + act(x), 0), pTot) : null;
    const best = done.filter((x) => x.f).reduce((q, x) => (!q || x.f.actual > q.f.actual ? x : q), null), lastR = [...done].reverse().find((x) => x.roll != null), fcTot = bars.reduce((s, x) => s + (x.fut ? x.fut.mid * (x.merged || 1) : x.whole ? x.whole.mid - x.f.actual : 0), 0);
    const item = (k, v) => el("span", {}, el("em", { text: k }), el("b", { text: v }));
    sumBox.append(item("Total", fmt(tot)));
    if (dTot) sumBox.append(item("Range before", fmt(pTot) + " · " + D.pctText(dTot)));
    if (nDone) sumBox.append(item("Average per " + unit, avgText(totDone / nDone)));
    if (lastR) sumBox.append(item(avgName(u), avgText(lastR.roll)));
    if (best && best.f.actual) sumBox.append(item("Best", fmt(best.f.actual) + " · " + best.b.label));
    if (anyFc) sumBox.append(item("Forecast ahead", round(fcTot)));
    if (!F && (horizon || bars.some((x) => x.st === "open"))) sumBox.append(item("Forecast", noForecast()));
  }

  /* ---------- Periods: every range at once ---------- */
  function paintPeriods() {
    const head = $("d-phead"), body = $("d-pbody"); head.replaceChildren(); body.replaceChildren();
    $("d-periods-h").textContent = "Periods · " + NAMES[metric].toLowerCase();
    if (!hist || hist.connected !== true || !C) { body.append(el("tr", {}, el("td", { class: "none", text: !hist ? "Loading" : hist.connected !== true ? need(hist) : "No data yet" }))); return; }
    const th = (t, cls, tip) => el("th", { scope: "col", class: cls || null, title: tip || null, text: t });
    head.append(th("", "name"), th("Actual", "num"), th("Predicted", "num", "The forecast model's number for the whole period, made before it began"), th("vs predicted", "num", "Actual against predicted; a period still running: against what was predicted by now"),
      th("At pace", "num", paceTip()), th("vs previous", "num", "Against the period right before; a period still running: against the same part of it"), th("vs earlier", "num", "Today against the same weekday a week ago, a week against 4 weeks ago, a month or quarter against a year ago"), th("vs average", "num", "Against the mean of the periods before: 7 days, 4 weeks, 3 months, 4 quarters, 2 years"));
    const rows = RANGES.filter((k) => k !== "hour" || MC).map((k) => ({ k, R: k === "hour" ? { ...MC.range(rolling), unit: "hour", min: true } : rangeOf(k), name: (rolling ? ROLL_RANGE : CAL_RANGE)[k] }));
    if (!rolling) { const y = C.before(false, "day", C.at(false, "day", C.to)); rows.splice(rows.findIndex((x) => x.k === "day") + 1, 0, { k: null, R: { ...y, unit: "day", all: false }, name: "Yesterday" }); }
    const ch = (d, tip, was) => el("td", { class: "num" + upDown(d), title: d ? tip : null }, d ? D.pctText(d) : "–", d && was != null ? el("small", { class: "was", text: avgText(was) }) : null);   // the amount it is compared with, small, under the %
    for (const { k, R, name } of rows) {
      const f = R.min ? MC.four(rolling, metric, W(), ppv()) : C.four(rolling, R.unit, R, metric, W(), ppv()), open = f.state === "open", by = open ? " by now" : "", old = !R.min && metric === "n" && isOld(Math.max(R.a, C.h0));
      const go = k ? { click: () => setRange(k), keydown: (ev) => { if (ev.key === "Enter" || ev.key === " ") { ev.preventDefault(); setRange(k); } } } : null;
      body.append(el("tr", { class: (k === range ? "on" : "") + (k ? " pick" : "") || null, tabindex: k ? "0" : null, title: k ? (k === range ? null : "Show this range") : null, on: go },
        el("th", { scope: "row", class: "name" }, el("span", { text: name }), stateWord(f.state) ? el("small", { text: stateWord(f.state) }) : null),
        el("td", { class: "num sel" + (old ? " old" : ""), text: fmt(f.actual), title: R.min ? "Up to the last full minute" : (R.all ? "Since " + longDay(D.ptDay(C.h0 * D.HOUR)) : C.spanText(R.a, Math.min(R.e, C.to))) + (old ? "\n" + oldTip : "") }),
        el("td", { class: "num", text: f.pred != null ? round(f.pred) : "–", title: f.pred == null ? null : f.est ? "So far + the model for the rest (counting began after this period started)" : open ? "By now: " + round(f.predNow) : null }),
        ch(f.diff, f.diff ? signed(f.diff.abs) + " against " + round(f.predNow) + " predicted" + by : null, f.predNow), el("td", { class: "num", text: f.pace != null ? round(f.pace) : "–" }),
        ch(f.dPrev, f.dPrev ? f.prevLabel + by + ": " + fmt(f.prev) : null, f.prev), ch(f.dBack, f.dBack ? f.backLabel + by + ": " + fmt(f.back) : null, f.back), ch(f.dAvg, f.dAvg ? "The " + D.ROLL[R.unit] + " before" + by + ": " + avgText(f.avg) : null, f.avg)));
    }
  }

  /* ---------- the scenarios ---------- */
  async function sitePaths() {
    const locs = (x) => [...x.matchAll(/<loc>([^<]+)<\/loc>/g)].map((mm) => mm[1]);
    const idx = await fetch("/sitemap.xml").then((r) => r.text()), files = locs(idx).filter((u) => /sitemap[^/]*\.xml$/.test(u));
    const lists = await Promise.all(files.map((u) => fetch(new URL(u).pathname).then((r) => r.text()).then(locs).catch(() => [])));
    const out = (files.length ? lists.flat() : locs(idx)).map((u) => { try { return new URL(u).pathname; } catch (e) { return u; } });
    return out.length ? out : null;
  }
  async function loadDemand() {
    if (Date.now() - demand.at < 3600e3) return;
    demand.at = Date.now();
    const [g, se, paths] = await Promise.all([api("search?range=28d&pages=all").catch(errObj), fetch("/owner/seasons.json").then((r) => (r.ok ? r.json() : null)).catch(() => null), sitePaths().catch(() => null)]);
    demand.gsc = g; demand.seasons = se; demand.paths = paths;
    demand.pf = g && g.connected ? S.pagePortfolio(g, paths) : null;   // about 1,000 pages x 366 days x 5: once an hour
    demand.mult = demand.pf ? Object.fromEntries(["poor", "lo", "exp", "med", "hi"].map((k) => [k, S.clickMultiplier(demand.pf, k)])) : null;
    scnMemo = null; paintRevenue(); paintScenarios(); paintForecast(); paintProj();
  }
  /** per day from today on (today whole): { poor, lo, med, hi, great, params }; poor and great only with the page-by-page data; null before 5 full days */
  function scenarios() {
    if (!C || C.full.length < S.FORECAST_MIN_DAYS) return null;
    if (scnMemo && scnMemo.C === C && scnMemo.cur === cur && scnMemo.at === demand.at) return scnMemo.v;
    const m = cur && cur.connected === true ? S.scaleMode(cur) : null, g = demand.gsc && demand.gsc.connected ? demand.gsc : null, lm = S.searchLift(g, 3);
    const opts = { horizon: 366, season: m ? S.siteSeason(demand.seasons, cur.tables && cur.tables.path, m) : null, share: m ? S.searchShare(cur.tables && cur.tables.referrer, m) : undefined,
      lift: lm ? { lo: S.searchLift(g, 10), med: lm, hi: S.searchLift(g, 1) } : null, mult: demand.mult, age: demand.pf ? demand.pf.age : undefined };
    let v = null; try { v = S.demandForecast(C.full.map((d) => d.v), new Date(C.today + "T12:00:00"), opts); } catch (e) { v = null; }
    scnMemo = { C, cur, at: demand.at, v }; return v;
  }
  const scnRows = (v) => SCN.filter(([k]) => v[k]);
  const scnTip = "Poor, Low, Predicted, High and Highest are read as the 10th, 25th, 50th, 75th and 90th percentile of how a site like this grows: an S-curve from today's level toward a ceiling set page by page from Google's data, competitors and SEO studies, plus internet growth and the seasons of the topics. Scenarios, not measured percentiles.";

  /* ---------- Ad revenue ahead: low, expected and high for every period, the running one and the next ---------- */
  function paintRevenue() {
    const head = $("d-rhead"), body = $("d-rbody"); head.replaceChildren(); body.replaceChildren();
    const ads = adsState();
    $("d-rev-h").textContent = (ads.adsOn ? "Ad revenue" : "Ad revenue, if on") + " · ahead";
    const none = (t) => body.append(el("tr", {}, el("td", { class: "none", text: t })));
    if (!hist || hist.connected !== true || !C) { none(!hist ? "Loading" : hist.connected !== true ? need(hist) : "No data yet"); return; }
    const rate = payRate(), rpm = rpmUser || (rate ? [rate.lo, rate.hi] : null);
    if (!rpm) { none(cur ? "Needs the country table" : "Loading"); return; }
    const share = adShare(), sh = share == null ? 1 : share, mid = Math.sqrt(rpm[0] * rpm[1]), Fn = C.forward("n", basis, W(), ppv());
    if (!Fn) { none(noForecast()); return; }
    const th = (t, cls, tip) => el("th", { scope: "col", class: cls || null, title: tip || null, text: t });
    head.append(th("", "name"), th("So far", "num", "Page views counted so far in the period x pages with ads x the middle pay per 1,000"), th("Low", "num", "Low traffic at the low pay: $" + rpm[0].toFixed(2) + " per 1,000 page views"),
      th("Expected", "num", "Expected traffic at the middle pay"), th("High", "num", "High traffic at the high pay: $" + rpm[1].toFixed(2) + " per 1,000 page views"), th("At pace", "num", paceTip()));
    const money1 = (pv, k) => money(pv * sh * k / 1000), r = C.rate("n", W());
    const NEXT = { day: ["Today", "Tomorrow"], week: ["This week", "Next week"], month: ["This month", "Next month"], quarter: ["This quarter", "Next quarter"], year: ["This year", "Next year"] };
    const ROLL_NEXT = { day: ["Last 24 hours", "Next 24 hours"], week: ["Last 7 days", "Next 7 days"], month: ["Last 30 days", "Next 30 days"], quarter: ["Last 90 days", "Next 90 days"], year: ["Last 365 days", "Next 365 days"] };
    const cell = (t, cls, tip) => el("td", { class: "num" + (cls ? " " + cls : ""), text: t, title: tip || null });
    for (const u of ["day", "week", "month", "quarter", "year"]) {
      const cur0 = rolling ? C.at(true, u, C.to - 1) : C.at(false, u, C.to), nxt = rolling ? C.at(true, u, C.to) : C.at(false, u, cur0.e), names = (rolling ? ROLL_NEXT : NEXT)[u];
      const f = C.four(rolling, u, cur0, "n", W(), ppv()), open = f.state === "open", old = isOld(Math.max(cur0.a, C.h0));
      const rest = open ? C.ahead(Fn, "n", C.to, cur0.e) : null, whole = open && rest ? { lo: f.actual + rest.lo, mid: f.actual + rest.mid, hi: f.actual + rest.hi } : null;
      body.append(el("tr", { class: "pick" + (u === (range === "all" ? "" : range) ? " on" : ""), title: C.spanText(cur0.a, Math.min(cur0.e, C.to)) + (old ? String.fromCharCode(10) + oldTip : "") },
        el("th", { scope: "row", class: "name" }, el("span", { text: names[0] }), stateWord(f.state) ? el("small", { text: stateWord(f.state) }) : null),
        cell(money1(f.actual, mid), "sel" + (old ? " old" : "")),
        cell(whole ? money1(whole.lo, rpm[0]) : "–"), cell(whole ? money1(whole.mid, mid) : "–", whole ? "sel" : ""), cell(whole ? money1(whole.hi, rpm[1]) : "–"),
        cell(f.pace != null ? money1(f.pace, mid) : "–")));
      const fu = C.ahead(Fn, "n", nxt.a, nxt.e);
      body.append(el("tr", { title: C.spanText(nxt.a, nxt.e) },
        el("th", { scope: "row", class: "name" }, el("span", { text: names[1] })), cell("–"),
        cell(fu ? money1(fu.lo, rpm[0]) : "–"), cell(fu ? money1(fu.mid, mid) : "–", fu ? "sel" : ""), cell(fu ? money1(fu.hi, rpm[1]) : "–"),
        cell(r != null ? money1(r * (nxt.e - nxt.a) / 24, mid) : "–")));
    }
  }

  function paintScenarios() {
    const t = $("d-scn"), wrap = $("d-scn-wrap"); t.replaceChildren();
    const v = !hist || hist.connected !== true || !C ? null : scenarios(), rate = payRate(), rpm = rpmUser || (rate ? [rate.lo, rate.hi] : null);
    wrap.hidden = !v || !rpm; if (wrap.hidden) return;
    const share = adShare(), sh = share == null ? 1 : share, HZ = [[30, "Next 30 days"], [90, "Next 90 days"], [365, "Next 12 months"]], rows = scnRows(v), kk = ppv();
    const sum = (arr, n) => D.total(arr, 0, n);
    t.append(el("thead", {}, el("tr", {}, el("th", { class: "name", scope: "col", text: "" }), ...HZ.map(([, x]) => el("th", { class: "num", scope: "col", text: x })))));
    const body = el("tbody"); t.append(body);
    body.append(el("tr", { class: "grp" }, el("th", { colspan: "4", scope: "colgroup", title: scnTip }, el("span", { text: "Visits" }))));
    for (const [k, name] of rows) body.append(el("tr", { class: k === "med" ? "strong" : null }, el("th", { class: "name", scope: "row", text: name }), ...HZ.map(([n]) => el("td", { class: "num", text: round(sum(v[k], n)) }))));
    body.append(el("tr", { class: "grp" }, el("th", { colspan: "4", scope: "colgroup", title: "Page views on pages with ads x the pay per 1,000 page views, low to high pay. " + scnTip }, el("span", { text: adsState().adsOn ? "Ad revenue" : "Ad revenue, if on" }))));
    for (const [k, name] of rows) body.append(el("tr", { class: k === "med" ? "strong" : null }, el("th", { class: "name", scope: "row", text: name + " range" }),
      ...HZ.map(([n]) => { const pv = sum(v[k], n) * kk * sh / 1000; return el("td", { class: "num", text: money(pv * rpm[0]) + " to " + money(pv * rpm[1]) }); })));
  }

  /* ---------- Averages: every window against the one before, and the average hour, day, week, month, quarter and year of each ---------- */
  function paintAverages() {
    const t = $("d-avg"); t.replaceChildren();
    if (!hist || hist.connected !== true || hist.h0 == null) { t.append(el("tbody", {}, el("tr", {}, el("td", { class: "none", text: hist && hist.connected !== true ? need(hist) : "Loading" })))); return; }
    const total = hist.to - hist.h0, WN = D.WINDOWS.map(([hh, label]) => ({ h: hh, label, w: D.windowTotals(hist, hh) }));
    t.append(el("thead", {}, el("tr", {}, el("th", { class: "name", scope: "col", text: "" }), ...WN.map((x) => el("th", { class: "num", scope: "col", text: x.label,
      title: x.h ? "The last " + x.label + ", ending at the last full hour; the change is against the same length right before" : "Everything counted: " + (Math.round(total / 24 * 10) / 10) + " days" })))));
    const body = el("tbody"), ncol = WN.length + 1; t.append(body);
    const cell = (x, f) => (x.w ? f(x) : el("td", { class: "num", text: "–", title: "Needs " + (x.h / 24) + " days of counting, " + Math.floor(total / 24) + " so far" }));
    for (const [key, name] of [["v", "Visits"], ["n", "Page views"]]) {
      body.append(el("tr", { class: "grp" }, el("th", { colspan: String(ncol), scope: "colgroup" }, el("span", { text: name }))));
      const flag = (x) => (key === "n" && isOld(x.w.from) ? { class: "num old", title: oldTip } : { class: "num" });
      body.append(el("tr", {}, el("th", { class: "name", scope: "row", text: "Total" }), ...WN.map((x) => cell(x, () => el("td", { ...flag(x), text: fmt(x.w.cur[key]) })))));
      body.append(el("tr", {}, el("th", { class: "name", scope: "row", text: "Change" }), ...WN.map((x) => cell(x, () => {
        const d = x.w.prev ? D.delta(x.w.cur[key], x.w.prev[key]) : null;
        return el("td", { class: "num" + upDown(d), title: d ? "The " + x.label + " before: " + fmt(x.w.prev[key]) : x.h ? "No earlier " + x.label + " counted" : "Nothing before it" }, d ? D.pctText(d) : "–", d ? el("small", { class: "was", text: fmt(x.w.prev[key]) }) : null);
      }))));
      for (const [unit, uh] of D.UNITS) {
        body.append(el("tr", {}, el("th", { class: "name", scope: "row", text: "Per " + unit }), ...WN.map((x) => cell(x, () => {
          const av = D.perUnit(x.w.cur[key], x.w.hours, uh);
          return av == null ? el("td", { class: "num dim", text: "·", title: "A " + unit + " is longer than this window" }) : el("td", { ...flag(x), text: avgText(av), title: fmt(x.w.cur[key]) + " ÷ " + (Math.round(x.w.hours / uh * 100) / 100) + " " + unit + "s" });
        }))));
      }
    }
  }

  /* ---------- Table: the chart's buckets as rows, newest first ---------- */
  const gOf = (b) => {   // Google's numbers of a calendar bucket: only when every day of it is inside Google's complete days
    if (rolling || grp === "hour" || filters.length || !gsc || gsc.connected !== true || !gsc.to || !gsc.days || !gsc.days.length) return null;
    const from = D.ptDay(b.a * D.HOUR), to = D.ptDay((b.e - 1) * D.HOUR); if (to > gsc.to || from < gsc.days[0].d) return null;
    const by = gscByDay(), o = { c: 0, i: 0, pw: 0 }; for (let k = D.dayNum(from); k <= D.dayNum(to); k++) { const d = by.get(D.dayKey(k)); if (d) { o.c += d.c; o.i += d.i; o.pw += (d.pos || 0) * d.i; } }
    o.pos = o.i ? o.pw / o.i : null; return o;
  };
  const allBuckets = () => C.list(rolling, grp, C.h0, C.to).reverse();
  function paintCompare() {
    const head = $("d-chead"), body = $("d-cbody"); head.replaceChildren(); body.replaceChildren();
    const u = grp, unit = unitWord(u);
    $("d-compare-h").textContent = "Table · per " + unit;
    if (!hist || hist.connected !== true || !C) { body.append(el("tr", {}, el("td", { class: "none", text: hist && hist.connected !== true ? need(hist) : "No data yet" }))); $("d-more-wrap").hidden = true; return; }
    const minute = u === "minute";
    if (minute && !MC) { body.append(el("tr", {}, el("td", { class: "none", text: !mins ? "Loading" : mins.connected !== true ? need(mins) : "No data yet" }))); $("d-more-wrap").hidden = true; return; }
    const all = minute ? MC.bars(rolling, metric, W(), ppv(), basis, false).filter((x) => x.st !== "future").reverse() : allBuckets().slice(0, u === "hour" ? 672 : 1200), th = (t, cls, tip) => el("th", { scope: "col", class: cls || null, title: tip || null, text: t });
    const sel = (mm) => (metric === mm ? " sel" : ""), g = !rolling && u !== "hour" && !minute, back = !!D.BACK[u], other = metric === "v" ? "n" : "v";
    head.append(...[th(rolling ? "Window" : u[0].toUpperCase() + u.slice(1), "name"),
      th(NAMES[metric], "num sel"), th("Predicted", "num", "The forecast model's number, made before the " + (rolling ? "window" : u) + " began"), th("vs predicted", "num"), th("At pace", "num", paceTip()),
      th("vs " + prevName(u), "num", "Full ones only; one still running: against the same part of the one before"), back ? th("vs " + backName(u), "num") : null,
      th(rollName(u) + " avg", "num", "The mean of the last " + (minute ? MC.avgN : D.ROLL[u]) + ", this one included"),
      th(NAMES[other], "num"), th("Per visit", "num", "Page views divided by visits"),
      g ? th("Google clicks", "num", "Clicks from Google Search (Search Console; complete Google days only)") : null, g ? th("Impressions", "num", "Times earthdar.com showed up in Google results") : null, g ? th("Position", "num", "Average position in Google results; 1 is the top") : null].filter(Boolean));
    const cols = head.children.length, ch = (d, tip) => el("td", { class: "num" + upDown(d), text: d ? D.pctText(d) : "–", title: d ? tip : null });
    const rows = allRows ? all : all.slice(0, u === "hour" ? 24 : minute ? 15 : u === "day" ? 14 : 12);
    for (const it of rows) {
      const x = minute ? it : bucketInfo(it, u), b = x.b, f = x.f, old = !minute && isOld(Math.max(b.a, C.h0)), gg = g ? gOf(b) : null, open = x.st === "open";
      body.append(el("tr", { class: x.st ? "soft" : null },
        el("th", { scope: "row", class: "name", title: rolling && !minute ? C.spanText(b.a, b.e) : null }, el("span", { text: b.label }), stateWord(x.st) ? el("small", { text: stateWord(x.st) }) : null),
        el("td", { class: "num sel" + (old && metric === "n" ? " old" : ""), text: fmt(f.actual), title: old && metric === "n" ? oldTip : null }),
        el("td", { class: "num", text: f.pred != null ? numU(u, f.pred) : "–", title: f.est ? "So far + the model for the rest" : open && f.pred != null ? "By now: " + round(f.predNow) : null }),
        ch(f.diff, f.diff ? signed(f.diff.abs) : null), el("td", { class: "num", text: f.pace != null ? numU(u, f.pace) : "–" }),
        ch(f.dPrev, f.dPrev ? fmt(f.prev) : null), back ? ch(f.dBack, f.dBack ? fmt(f.back) : null) : null,
        el("td", { class: "num", text: x.roll != null ? avgText(x.roll) : "–" }),
        el("td", { class: "num" + (old && other === "n" ? " old" : ""), text: fmt(x[other]), title: old && other === "n" ? oldTip : null }), el("td", { class: "num" + (old ? " old" : ""), text: x.v ? (x.n / x.v).toFixed(2) : "–" }),
        g ? el("td", { class: "num", text: gg ? fmt(gg.c) : "–" }) : null, g ? el("td", { class: "num", text: gg ? fmt(gg.i) : "–" }) : null, g ? el("td", { class: "num", text: gg && gg.pos != null ? x1(gg.pos) : "–" }) : null));
    }
    if (!rows.length) body.append(el("tr", {}, el("td", { colspan: String(cols), class: "none", text: "No data yet" })));
    const more = $("d-more"); $("d-more-wrap").hidden = all.length <= rows.length && !allRows;
    more.textContent = allRows ? "Show fewer" : "Show all " + all.length; more.setAttribute("aria-pressed", String(allRows));
  }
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
  const backtest = () => { if (!btMemo || btMemo.C !== C) btMemo = { C, v: C.full.length ? D.backtest(C.full.map((d) => d.v), C.full[C.full.length - 1].d, 7) : null }; return btMemo.v; };
  const counted = () => Math.floor((C.to - C.h0) / 24);
  const noForecast = () => (basis === "model" ? C.full.length + " of " + D.MODEL.minDays + " full days" : W() === 24 || W() === "today" ? "Needs 24 hours of counting" : "Needs " + W() / 24 + " days of counting, " + counted() + " so far");
  function paintForecast() {
    const table = $("d-fc"), rows = $("d-assume"); table.replaceChildren(); rows.replaceChildren();
    if (!hist || hist.connected !== true || !C) { table.append(el("tbody", {}, el("tr", {}, el("td", { class: "none", text: !hist ? "Loading" : hist.connected !== true ? need(hist) : "No data yet" })))); return; }
    const pv = ppv(), Fv = C.forward("v", basis, W(), pv), Fn = C.forward("n", basis, W(), pv), SV = scn ? scenarios() : null;
    if (!SV && (!Fv || !Fn)) { table.append(el("tbody", {}, el("tr", {}, el("td", { class: "none", text: noForecast() })))); return; }
    const H = [[7, "Next 7 days"], [30, "Next 30 days"], [90, "Next 90 days"], [365, "Next 12 months"]], flat = basis !== "model";
    const rate = payRate(), rpm = rpmUser || (rate ? [rate.lo, rate.hi] : null), share = adShare(), a = adsState();
    const rpmMid = rpm ? Math.sqrt(rpm[0] * rpm[1]) : null, sh = share == null ? 1 : share;
    const sum = (F, k, n) => D.total(C.perDay(F, k, 365), 0, n);
    table.append(el("thead", {}, el("tr", {}, el("th", { class: "name", scope: "col", text: "" }), ...H.map(([, t]) => el("th", { class: "num", scope: "col", text: t })))));
    const body = el("tbody"); table.append(body);
    if (SV) {   // the five scenarios: visits, page views, and the ad revenue as a range (low pay to high pay)
      const rowsS = scnRows(SV), tot = (arr, n) => D.total(arr, 0, n);
      const gS = (t, tip) => body.append(el("tr", { class: "grp" }, el("th", { colspan: "5", scope: "colgroup", title: tip || null }, el("span", { text: t }))));
      const lS = (name, f, strong) => body.append(el("tr", { class: strong ? "strong" : null }, el("th", { class: "name", scope: "row", text: name }), ...H.map(([n]) => el("td", { class: "num", text: f(n) }))));
      gS("Visits", scnTip); for (const [k, nm] of rowsS) lS(nm, (n) => round(tot(SV[k], n)), k === "med");
      gS("Page views"); for (const [k, nm] of rowsS) lS(nm, (n) => round(tot(SV[k], n) * pv), k === "med");
      gS(a.adsOn ? "Ad revenue" : "Ad revenue, if ads were on", "Page views on pages with ads x the pay per 1,000 page views, low pay to high pay");
      if (rpm) for (const [k, nm] of rowsS) lS(nm + " range", (n) => { const x = tot(SV[k], n) * pv * sh / 1000; return money(x * rpm[0]) + " to " + money(x * rpm[1]); }, k === "med");
      else body.append(el("tr", {}, el("td", { colspan: "5", class: "none", text: "Needs the country table" })));
    } else {
    const grpRow = (t, tip) => body.append(el("tr", { class: "grp" }, el("th", { colspan: "5", scope: "colgroup", title: tip || null }, el("span", { text: t }))));
    const line = (name, f, strong) => body.append(el("tr", { class: strong ? "strong" : null }, el("th", { class: "name", scope: "row", text: name }), ...H.map(([n]) => el("td", { class: "num", text: f(n) }))));
    const three = (F, k) => { if (!flat) line("Low", (n) => round(sum(F, "lo", n) * k)); line("Expected", (n) => round(sum(F, "mid", n) * k), true); if (!flat) line("High", (n) => round(sum(F, "hi", n) * k)); };
    grpRow("Visits"); three(Fv, 1);
    grpRow("Page views", basis === "model" ? "Visits x pages per visit" : "From the page views' own pace"); three(Fn, 1);
    grpRow(a.adsOn ? "Ad revenue" : "Ad revenue, if ads were on", "Page views on pages with ads x the pay per 1,000 page views. Low: low traffic at the low rate. High: high traffic at the high rate.");
    if (rpm) { line("Low", (n) => money(sum(Fn, "lo", n) * sh * rpm[0] / 1000)); line("Expected", (n) => money(sum(Fn, "mid", n) * sh * rpmMid / 1000), true); line("High", (n) => money(sum(Fn, "hi", n) * sh * rpm[1] / 1000)); }
    else body.append(el("tr", {}, el("td", { colspan: "5", class: "none", text: "Needs the country table" })));
    }
    // every assumption, as a row
    const wk = (r) => (Math.abs(r) < 0.0005 ? "0" : (r > 0 ? "+" : "−") + String(Math.round(Math.abs(r) * 1000) / 10)) + "% a week";
    const row = (k, v, tip) => rows.append(el("div", { class: "row", title: tip || null }, el("span", { text: k }), v instanceof Node ? v : el("span", { text: v })));
    const wName = Fv ? WIN_NAMES[Fv.W ? Fv.W : W()] || WIN_NAMES[W()] : "";
    if (SV) {
      const gp = SV.params || {}, pf = demand.pf;
      row("Level now", round(gp.level || 0) + " visits a day", "Where the line through the last 7 full days ends");
      row("Growth, last 7 days", wk(gp.weekNow || 0), "The last 7 days' slope, at most doubling or halving a week; the rise then follows an S-curve toward the plateau");
      if (gp.plateau) row("Plateau a day", scnRows(SV).map(([k, nm]) => nm.toLowerCase() + " " + round(gp.plateau[k] || 0)).join(" · "), "Visits a day each scenario levels off at. " + scnTip);
      if (gp.t90) row("90% there", "about " + Math.round(gp.t90 / 30.44) + " months", "How long the Predicted line takes to cover 90% of the way from today to its plateau");
      row("Pages in Google", pf ? fmt(pf.found) + " of " + fmt(pf.total) : demand.at ? "Not read" : "Loading", "Pages Search Console shows in results, of every page in the sitemap: the page-by-page ceiling comes from them");
    } else if (basis === "model") {
      const fc = Fv.fc, bt = backtest(), full = C.full.length;
      row("Level now", (fc.level >= 100 ? round(fc.level) : x1(fc.level)) + " visits a day", "Where the site stands after the last full day: the full days smoothed with the trend, the newest counting most (a half while the site is under 28 days old, 30% after)");
      if (Fv.pace && Fv.pace.est != null) row("Today", "Pace " + round(Fv.pace.est) + " · " + Math.round(Fv.pace.share * 100) + "% of a usual day over", "Today so far ÷ the part of a usual day that is over by now. The forecast for today moves toward it as the day goes (a third of the day over = a third of the way), and the days after start from the level that gives.");
      row("Growth measured", fc.gObs == null ? full + " of " + D.MODEL.trendDays + " full days" : wk(fc.gObs), "The last 7 full days against the 7 before");
      row("Trend now", (fc.trend >= 0 ? "+" : "−") + (Math.abs(fc.trend) >= 10 ? fmt(Math.round(Math.abs(fc.trend))) : x1(Math.abs(fc.trend))) + " visits a day", "The smoothed change from one day to the next, held between −8% and +15% of the level a day. Each day ahead adds 90% of what the day before added, so a rise goes on and levels off (a fall the same way).");
      row("Levels off near", round(Math.max(0, fc.level + fc.trend * D.MODEL.phi / (1 - D.MODEL.phi))) + " visits a day", "The level + 9 x the trend, before weekday shares. Low and High: 0.35 and 1.65 times the trend, and " + Math.round(fc.spread * 100) + " points a week on the level, each week's share 10% smaller.");
      row("Weekdays", fc.seasonal ? "From the last 28 days" : full + " of " + D.MODEL.seasonDays + " full days", "Each weekday's usual share of its week; until 28 full days are counted every weekday counts the same");
      row("Past error", bt ? "±" + Math.round(bt.median * 100) + "% on 7-day forecasts · " + bt.count + " tests" : "Not testable yet", "The forecast of the next 7 days, made again at every earlier day with only what was known then, against what happened: the median miss. Needs 26 full days.");
    } else if (basis === "pace") {
      row("Pace", avgText(Fv.rate) + " visits a day", "Set by " + wName + (W() === "today" && C.rate("v", "today") == null ? " (today is too young: the last 24 hours instead)" : "") + ". Every day ahead gets this number.");
      row("Page views", avgText(Fn.rate) + " a day", "The same, from the page views' own hours");
    } else {
      row("Average", avgText(Fv.rate) + " visits a day", "The mean a day of " + wName);
      row("Window before", Fv.before == null ? "Not counted yet" : avgText(Fv.before) + " visits a day", "The same length right before. Without it the line is flat.");
      row("Change a window", Fv.before == null ? "–" : signed(Fv.step) + " visits a day", "The line rises or falls by this much every window, never under 0. A straight line: the shorter the window, the jumpier.");
    }
    const num = (id, value, step, onInput) => el("input", { id, type: "number", min: "0", step, value, inputmode: "decimal", "aria-label": id, on: { change: onInput } });
    row("Pages per visit", el("span", { class: "inl" }, num("d-ppv", pv.toFixed(2), "0.05", (e) => { const v = Number(e.target.value); ppvUser = v > 0 ? v : null; keep("ppv", ppvUser ? String(ppvUser) : ""); paintMain(); }),
      el("small", { text: ppvUser ? "set by you" : measured ? "measured, " + measured.days + " days" : "assumed" })),
      "Page views per visit: what turns the model's visits into predicted page views. Measured from full days since " + D.dayLabel(PV_FIX, false) + " (3 are needed); before that day map moves were counted as page views, so the old ratio is not used. Clear the box to go back to the measured value.");
    if (rpm) row("Pay per 1,000 page views", el("span", { class: "inl" }, el("small", { text: "$" }), num("d-rpm-lo", rpm[0].toFixed(2), "0.1", setRpm), el("small", { text: "to $" }), num("d-rpm-hi", rpm[1].toFixed(2), "0.1", setRpm), el("small", { text: rpmUser ? "set by you" : "by country mix" })),
      "Low and high pay for 1,000 page views. Default: $" + US_RPM[0] + " to $" + US_RPM[1] + " for US visitors, less for other countries" + (rate ? " (your mix pays " + Math.round(rate.f * 100) + "% of the US rate)" : "") + ". Expected uses the middle of the two (their geometric mean). Replace with your real AdSense page RPM once you have it; clear both boxes to reset.");
    row("Pages with ads", share == null ? "–" : Math.round(share * 100) + "% of page views", "The share of page views on the home page, category pages and the map pages whose ads are On" + (a.adsOn ? "" : " (ads are off: the pages that could carry them)"));
    row("Ads", a.adsOn ? "On" : "Off");
  }
  function setRpm() {
    const lo = Number($("d-rpm-lo").value), hi = Number($("d-rpm-hi").value);
    rpmUser = lo > 0 && hi >= lo ? [lo, hi] : null; keep("rpm", rpmUser ? JSON.stringify(rpmUser) : ""); paintKpis(); paintRevenue(); paintScenarios(); paintForecast(); paintProj();
  }

  /* ---------- Forecast: the graph ---------- */
  function paintProj() {
    const box = $("d-proj"), pin = $("d-proj-pin"); box.replaceChildren(); pin.replaceChildren();
    $("d-proj-h").textContent = "Forecast · " + NAMES[metric].toLowerCase() + " per day";
    if (!hist || hist.connected !== true) { box.append(el("p", { class: "none-line", text: hist ? need(hist) : "Loading" })); return; }
    if (!C) { box.append(el("p", { class: "none-line", text: "No data yet" })); return; }
    const SV = scn ? scenarios() : null, F = C.forward(metric, basis, W(), ppv()), Fn = C.forward("n", basis, W(), ppv());
    if (!SV && (!F || !Fn)) { box.append(el("p", { class: "none-line", text: noForecast() })); return; }
    const H = Math.min(60, C.full.length), past = C.full.slice(-H).map((d) => d[metric]), N = projDays, kk = metric === "v" ? 1 : ppv(), sc = (arr) => arr.slice(0, N).map((x) => x * kk);
    const mid = SV ? sc(SV.med) : C.perDay(F, "mid", N), lo = SV ? sc(SV.lo) : C.perDay(F, "lo", N), hi = SV ? sc(SV.hi) : C.perDay(F, "hi", N), pvMid = SV ? null : C.perDay(Fn, "mid", N);
    const poor = SV && SV.poor ? sc(SV.poor) : null, great = SV && SV.great ? sc(SV.great) : null;
    const T = H + N, nice = niceMax(Math.max(1, ...past, ...(great || hi))), X = (i) => i / (T - 1) * 100, Y = (v) => 100 - Math.min(1, v / nice) * 100;
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "projsvg"); svg.setAttribute("viewBox", "0 0 100 100"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("aria-hidden", "true");
    const path = (cls, d) => { const p = document.createElementNS(NS, "path"); p.setAttribute("class", cls); p.setAttribute("d", d); svg.append(p); };
    const f2 = (x, y) => x.toFixed(2) + " " + y.toFixed(2);
    const band = (top, bot, cls) => path(cls, "M" + top.map((v, j) => f2(X(H + j), Y(v))).join("L") + "L" + bot.map((v, j) => f2(X(H + j), Y(v))).reverse().join("L") + "Z");
    if (poor && great) band(great, poor, "pj-band pj-out");   // poor to highest, lightly
    if (SV || basis === "model") band(hi, lo, "pj-band");
    if (past.length > 1) path("pj-hist", "M" + past.map((v, i) => f2(X(i), Y(v))).join("L"));
    if (past.length) path("pj-link", "M" + f2(X(H - 1), Y(past[H - 1])) + "L" + f2(X(H), Y(mid[0])));
    path("pj-med", "M" + mid.map((v, j) => f2(X(H + j), Y(v))).join("L"));
    const plot = el("div", { class: "plot dplot proj" }); plot.append(svg);
    const todayPin = el("i", { class: "pj-pin" }, el("span", { class: "pj-chip", text: "Today" })); todayPin.style.left = X(H) + "%"; plot.append(todayPin);
    const hov = el("i", { class: "pj-pin hov" }), dot = el("i", { class: "pj-dot" }); hov.hidden = dot.hidden = true; plot.append(hov, dot);
    const rate = payRate(), rpm = rpmUser || (rate ? [rate.lo, rate.hi] : null), share = adShare(), rpmMid = rpm ? Math.sqrt(rpm[0] * rpm[1]) : null, sh = share == null ? 1 : share;
    let run = 0; const cum = mid.map((v) => (run += v));
    const nowLevel = past.slice(-7).reduce((q, x) => q + x, 0) / Math.max(1, Math.min(7, past.length)), pctC = (x) => (x >= 0.995 ? ">99%" : x < 0.005 ? "<1%" : Math.round(x * 100) + "%");
    const linesAt = (i) => {
      const day = D.shiftDay(C.today, i - H), past_ = i < H, j = i - H, v = past_ ? past[i] : mid[j];
      if (SV && !past_) {   // every scenario at that day, the ad revenue a month at that level as a range, and the chance of passing today's level
        const arrs = scnRows(SV).map(([k, nm]) => [k, nm, SV[k][j] * kk]), at = {}; for (const [k, , x] of arrs) at[k] = x;
        return [D.dayLabel(day) + (j === 0 ? " (today)" : "") + " · " + j + (j === 1 ? " day" : " days") + " ahead", ...arrs.map(([, nm, x]) => nm + ": " + round(x)),
          ...(rpm ? ["Ad revenue a month at that level", ...scnRows(SV).map(([k, nm]) => { const mo = SV[k][j] * ppv() * 30.44 * sh / 1000; return nm + " range: " + money(mo * rpm[0]) + " to " + money(mo * rpm[1]); })] : []),
          at.poor && at.great ? "Chance above today's level (" + round(nowLevel) + "): " + pctC(S.chanceAbove(at, nowLevel)) : null];
      }
      return [D.dayLabel(day) + (i === H ? " (today)" : ""), past_ ? NAMES[metric] + ": " + fmt(v) : "Expected: " + round(v), !past_ && hi[j] - lo[j] >= 1 ? "Range: " + round(lo[j]) + " to " + round(hi[j]) : null,
        !past_ ? "Total from today: " + round(cum[j]) : null, !past_ && rpmMid != null ? "Ad revenue: " + money(pvMid[j] * sh * rpmMid / 1000) : null];
    };
    // today's two marks: black = what it has so far, white = the whole day at the current pace
    const soT = C.sum(metric, C.todayH, C.to), paceT = C.pc[metric] && C.pc[metric].est != null ? C.pc[metric].est : null;
    for (const [val, cls] of [[soT, ""], [paceT, " est"]]) if (val != null) { const dt = el("i", { class: "pj-dot" + cls, title: cls ? "Today at the current pace: " + round(val) : "Today so far: " + round(val) }); dt.style.left = X(H) + "%"; dt.style.top = Y(val) + "%"; plot.append(dt); }
    const at = (ev) => { const r = plot.getBoundingClientRect(); return Math.max(0, Math.min(T - 1, Math.round((ev.clientX - r.left) / r.width * (T - 1)))); };
    const place = (i) => { const v = i < H ? past[i] : mid[i - H]; hov.style.left = dot.style.left = X(i) + "%"; dot.style.top = Y(v) + "%"; hov.hidden = dot.hidden = false; };
    plot.addEventListener("pointermove", (ev) => { const i = at(ev); place(i); showTip(ev, tipOf(linesAt(i))); });
    plot.addEventListener("pointerleave", () => { hov.hidden = dot.hidden = true; hideTip(); });
    plot.addEventListener("click", (ev) => { const i = at(ev); place(i); pin.replaceChildren(...pinSpans(linesAt(i))); });
    const dl = (i) => D.dayLabel(D.shiftDay(C.today, i - H), false);
    box.append(el("div", { class: "yaxis", "aria-hidden": "true" }, el("span", { text: fmt(nice) }), el("span", { text: fmt(nice / 2) }), el("span", { text: "0" })), plot,
      el("div", { class: "xaxis" }, el("span", { text: dl(0) }), el("span", { text: dl(T - 1) })));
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
    row("Calendar PT", "Pacific time. A day runs midnight to midnight, a week Sunday to Saturday. The current one is shown so far and compared with the same part of the one before");
    row("Rolling", "Windows that end at the last full hour: 24 hours, 7, 30, 90 and 365 days, each against the same length right before");
    row("Predicted", "The forecast model's number for a period, made from the full days before it began and spread over the hours by the usual shape of a day");
    row("vs predicted", "Actual against predicted; a period still running: against what was predicted by now");
    row("At pace", "The period at the current pace. The pace is a rate a day set by the Pace window: today so far ÷ the part of a usual day that is over, or the last 24 hours, 7, 30 or 90 days. A period still running: so far + that rate for the hours left");
    row("Forecast", "Model: a damped trend (growth goes on, each day adding a bit less, then levels off) x weekday, with a low to high range. Pace: every day at the current pace. Trend: a straight line from the Pace window's average and its change against the window before");
    row("Average", "The mean of the last full hours, days, weeks, months, quarters or years: 24, 7, 4, 3, 4 or 2 of them. The row at the top shows each against the same length before, with that earlier amount in small type under the %. Fewer counted than that: the mean so far");
    row("Scenarios", "Poor, Low, Predicted, High and Highest: an S-curve from today's level toward a plateau set page by page from Google's data, competitors and SEO studies, plus internet growth and the seasons of the topics. Ad revenue is shown as a range, low pay to high pay. Choose Scenarios under Lines in the Forecast; a click on the graph shows every one for that day");
    row("White dot", "The bar still running, whole, at the current pace: what it has so far + the rate for the time left");
    row("Sampling", !ok ? "–" : hist.sampling > 1.02 ? "Cloudflare read 1 in " + hist.sampling.toFixed(2) + " page loads of the newest days and scaled up" : "Every page load of the newest days was read");
    row("History", !ok || hist.h0 == null ? "–" : "Since " + longDay(D.ptDay(hist.h0 * D.HOUR)) + (hist.live ? " (filtered: the last 13 weeks, read live)" : ", saved for good" + (hist.more ? " (older weeks still loading)" : "")));
    const load = cur && cur.connected === true && cur.load ? S.loadMs(cur.load.p50) : null;
    row("Median page load", load == null ? "–" : S.msText(load) + (win ? " · " + periodLabel() : "") + (cur.parts > 1 ? ", average of the " + cur.parts + " weekly medians" : ""));
    row("Google", "Search Console, Pacific days; the newest 2 days are left out until Google finishes them");
  }

  /* ---------- loading ---------- */
  function paintMain() { paintControls(); paintChips(); paintAvgs(); paintKpis(); paintGsc(); paintChart(); paintPeriods(); paintRevenue(); paintScenarios(); paintCompare(); paintAverages(); paintForecast(); paintProj(); paintNotes(); }
  function paintSide() { paintTable(); paintMap(); paintKpis(); paintRevenue(); paintScenarios(); paintForecast(); paintProj(); paintNotes(); }
  const pressIn = (root, attr, value) => root.querySelectorAll("[" + attr + "]").forEach((b) => b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value)));
  function paintControls() {
    const root = $("v-stats");
    if (!SUB[range].includes(grp)) grp = defaultGroup(range);
    pressIn($("d-metric"), "data-metric", metric); pressIn($("d-mode"), "data-mode", rolling ? "roll" : "cal"); pressIn($("d-range"), "data-range", range); pressIn($("d-group"), "data-group", grp);
    pressIn($("d-horizon"), "data-ahead", String(horizon)); pressIn($("d-proj-range"), "data-days", String(projDays)); pressIn(root, "data-basis", basis); pressIn(root, "data-win", String(W())); pressIn(root, "data-scn", scn ? "1" : "0");
    $("d-compare-btn").setAttribute("aria-pressed", String(compare));
    $("d-range").querySelectorAll("[data-range]").forEach((b) => { const k = b.dataset.range; b.textContent = (rolling ? ROLL_BTN : CAL_BTN)[k]; if (k !== "all") b.title = (rolling ? ROLL_RANGE : CAL_RANGE)[k] + (rolling ? "" : ", so far"); });
    root.querySelectorAll('[data-win="today"]').forEach((b) => { b.hidden = rolling; });
    root.querySelectorAll("[data-win]").forEach((b) => {   // a window longer than the days counted has no pace yet: dimmed, with the reason
      const k = b.dataset.win, hrs = k === "today" ? 0 : Number(k), short = !!(C && hrs && C.to - hrs < C.h0);
      if (b.dataset.t0 === undefined) b.dataset.t0 = b.title;
      b.classList.toggle("dim", short); b.title = short ? "Needs " + hrs / 24 + " days of counting, " + counted() + " so far" : b.dataset.t0;
    });
    $("d-group").querySelectorAll("[data-group]").forEach((b) => {
      const k = b.dataset.group; b.hidden = !SUB[range].includes(k);
      b.textContent = k === "minute" ? (MC && MC.res > 1 ? MC.res + " Min" : rolling ? "1 Min" : "Minute") : rolling ? { hour: "1 H", day: "24 H", week: "7 D", month: "30 D", quarter: "90 D", year: "1 Y" }[k] : k[0].toUpperCase() + k.slice(1);
    });
    $("d-horizon").parentElement.hidden = range === "hour";   // an hour has its own minutes ahead, nothing past it
  }
  function setMetric(m) { metric = m; keep("metric", m); paintMain(); paintTable(); paintMap(); }
  function setRange(r) { range = r; keep("range", r); grp = defaultGroup(r); keep("group", grp); allRows = false; paintMain(); loadSide(seq); }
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
    paintControls(); paintPeriods();
    if (range === "hour") { paintKpis(); paintChart(); paintCompare(); }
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
    loadMinutes(fresh); loadDemand();
    if (!gsc || fresh || Date.now() - gscAt > 3600e3) { const g = await api("search?range=16m" + (fresh ? "&fresh=1" : "")).catch(errObj); gsc = g; gscMap = null; gscAt = Date.now(); if (my === seq) { paintGsc(); paintCompare(); } }
    if (onLoaded) onLoaded(fresh);
  }
  let gscAt = 0;

  const on = (id, attr, fn) => $(id).addEventListener("click", (e) => { const b = e.target.closest("[" + attr + "]"); if (b) fn(b.getAttribute(attr)); });
  on("d-metric", "data-metric", setMetric);
  on("d-mode", "data-mode", (v) => { rolling = v === "roll"; keep("mode", v); allRows = false; paintMain(); loadSide(seq); });
  on("d-range", "data-range", setRange);
  on("d-group", "data-group", (v) => { grp = v; keep("group", v); allRows = false; paintControls(); paintChart(); paintCompare(); });
  on("d-horizon", "data-ahead", (v) => { horizon = Number(v); keep("ahead", v); paintControls(); paintChart(); });
  on("d-proj-range", "data-days", (v) => { projDays = Number(v); keep("proj", v); paintControls(); paintProj(); });
  on("v-stats", "data-basis", (v) => { basis = v; keep("basis", v); paintControls(); paintKpis(); paintChart(); paintForecast(); paintProj(); });
  on("v-stats", "data-scn", (v) => { scn = v === "1"; keep("scn", v); paintControls(); paintForecast(); paintProj(); });
  on("v-stats", "data-win", (v) => { pwin = v === "today" ? "today" : Number(v); keep("win", v); paintMain(); });
  $("d-compare-btn").addEventListener("click", () => { compare = !compare; keep("compare", compare ? "1" : "0"); paintControls(); paintChart(); });
  $("d-more").addEventListener("click", () => { allRows = !allRows; paintCompare(); });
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
  // the sections fold; each remembers whether it was left open
  $("v-stats").querySelectorAll("details.fold[id]").forEach((d) => { const s = keep("fold-" + d.id); if (s === "1") d.open = true; else if (s === "0") d.open = false; d.addEventListener("toggle", () => keep("fold-" + d.id, d.open ? "1" : "0")); });
  // the numbers keep following the site: every 5 minutes while the tab is in view
  setInterval(() => { if (!document.hidden && !$("v-stats").hidden && hist) load(); }, 300e3);
  setInterval(() => { if (!document.hidden && !$("v-stats").hidden && hist && range === "hour") loadMinutes(); }, 60e3);   // the Hour range follows by the minute

  return { load, repaint: () => { paintAvgs(); paintKpis(); paintRevenue(); paintScenarios(); paintForecast(); paintProj(); } };
}
