/* Owner dashboard, Stats tab. One source for every number on it: the hourly history (/api/owner/history, kept for good), summed here into calendar
   days of this device's time zone, weeks (Sunday to Saturday) and months (dash-lib.js). The breakdown tables and the map come from /api/owner/stats for the
   same complete days, with the period right before for the change column. Google clicks per day come from Search Console (/api/owner/search?range=16m).
     Now        today so far against yesterday by the same hour, yesterday, the last 7 and 28 complete days against the ones before, all time
     Today      so far against yesterday by the same hour, the day at its current pace (the usual hour-by-hour shape), the forecast and the usual day
     Trend      a bar per hour, day, week, month, quarter or year; the rolling average; the period before as a dashed line; today hatched (unfinished); the forecast ahead, outlined, with its low to high range
     Averages   24 hours, 7, 30, 90, 365 days and all time against the same length before, and the average hour, day, week, month, quarter and year of each
     Compare    the same buckets as a table, newest first, each against the one before (and a day against the same weekday a week earlier); CSV of all of it
     Forecast   a graph (hover or tap a day) and a table of visits, page views and ad revenue for the next 7, 30, 90 and 365 days as low / expected / high, with every assumption listed under it */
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
  const NAMES = { v: "Visits", n: "Page views" }, GROUP_NAMES = { hour: "hour", day: "day", week: "week", month: "month", quarter: "quarter", year: "year" }, ROLL_NAMES = { hour: "24-hour", day: "7-day", week: "4-week", month: "3-month", quarter: "4-quarter", year: "2-year" };
  const DIM_NAMES = { path: "Page", country: "Country", referrer: "Referrer", device: "Device", browser: "Browser", os: "OS" };
  const GROUPS = [["path", "Pages"], ["country", "Countries"], ["referrer", "Referrers"], ["device", "Devices"], ["browser", "Browsers"], ["os", "Operating systems"]];
  const keep = (k, v) => { try { if (v === undefined) return localStorage.getItem("ed-dash-" + k); localStorage.setItem("ed-dash-" + k, v); } catch (e) { /* storage blocked */ } return null; };
  let metric = keep("metric") === "n" ? "n" : "v", period = ["7", "28", "90", "all"].includes(keep("period")) ? keep("period") : "28", grp = ["hour", "day", "week", "month", "quarter", "year"].includes(keep("group")) ? keep("group") : "day";
  let compare = keep("compare") !== "0", projDays = [30, 90, 365].includes(Number(keep("proj"))) ? Number(keep("proj")) : 365, fcMemo = null;
  let siteH0 = null;   // the first counted hour of the whole site (a filtered history starts later)
  let filters = [], hist = null, days = [], gsc = null, cur = null, prev = null, win = null, seq = 0, allRows = false, pinned = null;
  let ppvUser = Number(keep("ppv")) > 0 ? Number(keep("ppv")) : null, rpmUser = (() => { try { const r = JSON.parse(keep("rpm") || "null"); return Array.isArray(r) && r[0] > 0 && r[1] >= r[0] ? r : null; } catch (e) { return null; } })();
  const expanded = new Set();
  const errObj = (e) => ({ error: e.message, connected: false });
  const need = (d) => (d && d.need && d.need.length ? "Needs: " + d.need.join(", ") : d && d.error ? d.error : "Not connected");
  const money = (x) => "$" + (x < 100 ? x.toFixed(2) : fmt(Math.round(x)));
  const round = (x) => fmt(Math.round(x));
  const x1 = (x) => (Math.round(x * 10) / 10).toFixed(1);
  const tz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone.replace(/_/g, " "); } catch (e) { return "local time"; } })();
  const upDown = (d) => (!d || d.pct == null || Math.abs(d.pct) < 0.0005 ? "" : d.pct > 0 ? " up" : " down");
  const longDay = (key) => new Date(D.dayNum(key) * D.DAY).toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

  /* ---------- the window of complete days the breakdown and the map show ---------- */
  const midnightH = (key) => Math.floor(new Date(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)).getTime() / D.HOUR);
  function windowOf() {
    if (!hist || hist.connected !== true || hist.h0 == null) return null;
    const today = D.localDay(hist.to * D.HOUR), span = days.length - 1;   // days before today that hold any data
    const len = Math.max(1, Math.min(period === "all" ? 90 : Number(period), span));   // never wider than the days that hold data
    const from = D.shiftDay(today, -len), toH = midnightH(today), fromH = midnightH(from), prevFromH = midnightH(D.shiftDay(from, -len));
    if (!(toH > fromH)) return null;
    const start = siteH0 != null ? siteH0 : hist.h0;   // a comparison needs the period before to be inside the counted history
    return { len, from, to: D.shiftDay(today, -1), fromH, toH, prevFromH, hasPrev: start <= prevFromH };
  }
  const periodLabel = () => (win ? "Last " + (win.len === 1 ? "day" : win.len + " days") + " · " + D.dayLabel(win.from, false) + " – " + D.dayLabel(win.to, false) : "");

  /* ---------- Now: the tiles ---------- */
  function paintKpis() {
    const box = $("d-kpis"); box.replaceChildren();
    if (!hist || hist.connected !== true) { box.append(kpi(NAMES[metric], hist ? "Not connected" : "Loading", null, { off: true, tip: hist ? need(hist) : "" })); return; }
    const s = D.summary(days, metric), sf = D.soFar(hist), name = NAMES[metric].toLowerCase();
    // today
    if (sf) {
      const c = sf.today[metric], y = sf.yesterday ? sf.yesterday[metric] : null, d = D.delta(c, y);
      box.append(kpi("Today so far", fmt(c), y == null ? "No yesterday to compare" : D.pctText(d) + " vs yesterday by now", { subClass: upDown(d).trim(),
        tip: "Since midnight (" + tz + "): " + sf.hours + " full hour" + (sf.hours === 1 ? "" : "s") + (y == null ? "" : ". Yesterday by the same hour: " + fmt(y)) }));
    }
    // yesterday
    if (s.yesterday) {
      const a = D.delta(s.d.yesterday, s.d.dayBefore), b = D.delta(s.d.yesterday, s.d.weekAgo);
      const parts = [a ? D.pctText(a) + " vs " + D.dayLabel(s.dayBefore.d).slice(0, 3) : null, b ? D.pctText(b) + " vs last " + D.dayLabel(s.weekAgo.d).slice(0, 3) : null].filter(Boolean);
      box.append(kpi("Yesterday", fmt(s.d.yesterday), parts.join(" · ") || "First full day", { subClass: upDown(a).trim(),
        tip: longDay(s.yesterday.d) + (s.dayBefore ? "\nDay before: " + fmt(s.d.dayBefore) : "") + (s.weekAgo ? "\nSame weekday a week earlier: " + fmt(s.d.weekAgo) : "") }));
    } else box.append(kpi("Yesterday", "–", "No full day yet", { off: true }));
    for (const [label, w, len] of [["Last 7 days", s.w7, 7], ["Last 28 days", s.w28, 28]]) {
      if (w.cur == null) { box.append(kpi(label, "–", s.fullDays + " of " + len + " full days", { off: true, tip: "Shown once " + len + " full days are counted" })); continue; }
      const d = D.delta(w.cur, w.prev);
      box.append(kpi(label, fmt(w.cur), d ? D.pctText(d) + " vs " + len + " days before" : "No earlier " + len + " days", { subClass: upDown(d).trim(),
        tip: D.dayLabel(w.from, false) + " – " + D.dayLabel(w.to, false) + ", full days only" + (w.prev != null ? "\nThe " + len + " days before: " + fmt(w.prev) : "") + "\nAverage a day: " + x1(w.cur / len) }));
    }
    box.append(kpi("All time", fmt(s.all), s.first ? "since " + D.dayLabel(s.first, false) + " · " + days.length + " days" : "", { tip: "Every " + name.replace(/s$/, "") + " counted, today included" + (s.best ? "\nBest day: " + fmt(s.best[metric]) + " · " + longDay(s.best.d) : "") }));
    // Google
    const g = gscWindow(7);
    if (filters.length) box.append(kpi("Google clicks · 7 d", "–", "Not filtered", { off: true, tip: "Google's numbers cannot be filtered by the filters above" }));
    else if (gsc && gsc.connected === true && g) {
      const d = D.delta(g.cur.c, g.prev ? g.prev.c : null);
      box.append(kpi("Google clicks · 7 d", fmt(g.cur.c), d ? D.pctText(d) + " vs 7 days before" : "No earlier 7 days", { subClass: upDown(d).trim(),
        tip: D.dayLabel(g.from, false) + " – " + D.dayLabel(g.to, false) + " (Google runs 2 days behind)\nImpressions: " + fmt(g.cur.i) + "\nAverage position: " + (g.cur.pos == null ? "–" : x1(g.cur.pos)) }));
    } else box.append(kpi("Google clicks · 7 d", gsc && gsc.connected !== true ? "Not connected" : "–", null, { off: true, tip: gsc && gsc.connected !== true ? need(gsc) : "No Google data yet" }));
  }
  /* Search Console days, summed over the last `len` complete Google days and the `len` before */
  function gscWindow(len) {
    if (!gsc || gsc.connected !== true || !gsc.to) return null;
    const by = gscByDay(), to = gsc.to, from = D.shiftDay(to, -(len - 1)), pFrom = D.shiftDay(from, -len);
    const add = (a) => { const o = { c: 0, i: 0, pw: 0 }; for (let k = 0; k < len; k++) { const d = by.get(D.shiftDay(a, k)); if (d) { o.c += d.c; o.i += d.i; o.pw += (d.pos || 0) * d.i; } } o.pos = o.i ? o.pw / o.i : null; return o; };
    const first = gsc.days && gsc.days.length ? gsc.days[0].d : null;
    return { from, to, cur: add(from), prev: first && first <= pFrom ? add(pFrom) : null };
  }
  let gscMap = null;
  const gscByDay = () => { if (!gscMap) { gscMap = new Map(); for (const d of (gsc && gsc.days) || []) gscMap.set(d.d, d); } return gscMap; };

  /* ---------- the buckets the chart and the table share ---------- */
  function buckets() {
    const all = grp === "hour" ? D.hourly(hist) : D.group(days, grp), by = gscByDay(), gTo = gsc && gsc.connected === true ? gsc.to : null, gFrom = gsc && gsc.days && gsc.days.length ? gsc.days[0].d : null;
    for (const b of all) {
      // Google: only when every day of the bucket is inside Google's complete days
      b.g = null;
      if (grp !== "hour" && gTo && !filters.length && b.to <= gTo && gFrom && (b.from >= gFrom || b.complete)) {
        const o = { c: 0, i: 0, pw: 0 }; for (let k = D.dayNum(b.from); k <= D.dayNum(b.to); k++) { const d = by.get(D.dayKey(k)); if (d) { o.c += d.c; o.i += d.i; o.pw += (d.pos || 0) * d.i; } }
        o.pos = o.i ? o.pw / o.i : null; b.g = o;
      }
    }
    const back = grp === "hour" ? 24 : grp === "day" ? 7 : 0;   // an hour against the same hour a day before, a day against the same weekday a week before
    all.forEach((b, i) => {
      const p = all[i - 1], ok = b.complete && p && p.complete;
      b.dv = ok ? D.delta(b.v, p.v) : null; b.dn = ok ? D.delta(b.n, p.n) : null;
      if (back) { const w = all[i - back]; b.wv = b.complete && w && w.complete ? D.delta(b.v, w.v) : null; b.wn = b.complete && w && w.complete ? D.delta(b.n, w.n) : null; }
    });
    const rv = D.rolling(all, D.ROLL[grp], "v"), rn = D.rolling(all, D.ROLL[grp], "n");
    all.forEach((b, i) => { b.rv = rv[i]; b.rn = rn[i]; });
    return all;
  }
  const state = (b) => (b.open ? "so far" : !b.complete ? "partial" : "");
  const avgText = (x) => (x < 10 ? x1(x) : round(x));
  const rollKey = () => (metric === "v" ? "rv" : "rn");
  const rollName = () => ROLL_NAMES[grp] + " average";
  const hourText = (h) => ((h % 12) || 12) + (h < 12 ? " AM" : " PM");
  const tipOf = (lines) => lines.filter(Boolean).join("\n");
  const pinSpans = (lines) => lines.filter(Boolean).map((t) => { const i = t.indexOf(": "); return el("span", {}, i > 0 ? el("em", { text: t.slice(0, i) }) : null, el("b", { text: i > 0 ? t.slice(i + 2) : t })); });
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

  /* ---------- Trend: the chart ---------- */
  function fcBuckets(fc, lastComplete) {   // the forecast as buckets of the current grouping, starting the day after the last complete day
    if (!fc) return [];
    const fd = [], min = grp === "day" ? (period === "7" ? 7 : 14) : grp === "week" ? 28 : grp === "month" ? 62 : grp === "quarter" ? 92 : 1;   // then on to the end of that week, month, quarter or year, so no forecast bar is a part of one
    const edge = (d) => { const nx = D.shiftDay(d, 1); return grp === "day" || (grp === "week" ? D.weekday(d) === 6 : grp === "month" ? nx.slice(8) === "01" : grp === "quarter" ? nx.slice(8) === "01" && ["01", "04", "07", "10"].includes(nx.slice(5, 7)) : nx.slice(5) === "01-01"); };
    for (let i = 0; i < fc.mid.length && i < 366; i++) {
      const d = D.shiftDay(lastComplete, i + 1); fd.push({ d, lo: fc.lo[i], mid: fc.mid[i], hi: fc.hi[i] });
      if (i + 1 >= min && edge(d)) break;
    }
    const out = []; let c = null;
    for (const d of fd) {
      const key = D.bucketKey(grp, d.d);
      if (!c || c.key !== key) { c = { key, lo: 0, mid: 0, hi: 0, days: 0, from: d.d, to: d.d }; out.push(c); }
      c.lo += d.lo; c.mid += d.mid; c.hi += d.hi; c.days++; c.to = d.d;
    }
    return out;
  }
  function paintChart() {
    const box = $("d-chart"), sum = $("d-sum"); box.replaceChildren(); sum.replaceChildren();
    const st = { node: null };
    $("d-trend-h").textContent = NAMES[metric] + " per " + GROUP_NAMES[grp];
    if (!hist || hist.connected !== true) { box.append(el("p", { class: "none-line", text: hist ? need(hist) : "Loading" })); return; }
    if (!days.length) { box.append(el("p", { class: "none-line", text: "No data yet" })); return; }
    const all = buckets(), today = D.localDay(hist.to * D.HOUR), pos = new Map(all.map((b, i) => [b, i]));
    let firstDay;
    if (grp === "quarter" || grp === "year") firstDay = days[0].d;
    else if (grp === "hour") firstDay = D.shiftDay(today, -(Math.min(period === "all" ? 7 : Number(period), 7) - 1));
    else firstDay = period === "all" ? days[0].d : D.shiftDay(today, -(Number(period) - (grp === "day" ? 1 : 0)));
    const shown = all.filter((b) => b.to >= firstDay), cnt = shown.length;
    // the forecast is in visits; page views = visits x pages per visit. Hours have none.
    const model = grp === "hour" ? null : forecastOf(), k = metric === "v" ? 1 : model ? model.ppv : 1, pc = D.pace(hist, metric), rk = rollKey();
    const ahead = model ? fcBuckets(model.fc, model.fc.lastKey) : [];
    // a bucket that is still open holds real days and forecast days: the forecast part is drawn on top of the real part
    const byKey = new Map(ahead.map((a) => [a.key, a]));
    const whole = (b, a, q) => Math.max(b[metric], b.c[metric] + a[q] * k);   // an open bucket: its complete days + the forecast of the rest, never under what is already counted
    // the period before: the same number of buckets earlier, whole ones only
    const prevOf = (b) => { if (!compare) return null; const j = pos.get(b) - cnt, q = j >= 0 ? all[j] : null; return q && q.complete ? q : null; };
    const bars = shown.map((b) => { const a = b.open ? byKey.get(b.key) : null; return { b, p: prevOf(b), add: a ? { lo: whole(b, a, "lo"), mid: whole(b, a, "mid"), hi: whole(b, a, "hi") } : null }; });
    const later = ahead.filter((a) => !shown.some((b) => b.key === a.key));
    const top = Math.max(1, ...bars.map((x) => Math.max(x.add ? x.add.hi : x.b[metric], x.p ? x.p[metric] : 0)), ...later.map((a) => a.hi * k));
    const nice = niceMax(top), pct = (v) => (v <= 0 ? 0 : Math.max(0.6, v / nice * 100));
    const count = bars.length + later.length, tight = count > 34;
    const plot = el("div", { class: "plot dplot" }), row = el("div", { class: "cbars dbars" + (tight ? " tight" : "") + (count > 90 ? " dense" : "") });
    const dm = metric === "v" ? "dv" : "dn", wm = metric === "v" ? "wv" : "wn", unit = GROUP_NAMES[grp];
    for (const { b, p, add } of bars) {
      const val = b[metric], old = metric === "n" && b.from < PV_FIX, dp = p && b.complete ? D.delta(val, p[metric]) : null;
      const lines = [b.label + (state(b) ? " (" + state(b) + ")" : ""), NAMES[metric] + ": " + fmt(val),
        b[dm] ? "vs " + unit + " before: " + D.pctText(b[dm]) + " (" + (b[dm].abs >= 0 ? "+" : "−") + fmt(Math.abs(b[dm].abs)) + ")" : null,
        b[wm] ? "vs a " + (grp === "hour" ? "day" : "week") + " before: " + D.pctText(b[wm]) : null,
        p ? "Previous period: " + fmt(p[metric]) + (dp ? " (" + D.pctText(dp) + ")" : "") + " · " + p.label : null,
        b[rk] != null ? rollName() + ": " + avgText(b[rk]) : null,
        metric === "v" ? "Page views: " + fmt(b.n) : "Visits: " + fmt(b.v),
        b.open && grp === "day" && pc && pc.est != null ? "At current pace: " + round(pc.est) : null,
        add ? "Forecast for the whole " + unit + ": " + round(add.mid) + " (" + round(add.lo) + " to " + round(add.hi) + ")" : null,
        old ? "Counted map moves too (before " + D.dayLabel(PV_FIX, false) + ")" : null];
      const cell = el("div", { class: "dcol" });
      if (add) { cell.append(colNode(st, "d-pin", "fc", pct(add.mid), null, lines)); whisker(cell, pct(add.lo), pct(add.hi)); }
      cell.append(colNode(st, "d-pin", (b.open ? "open" : b.complete ? "" : "part") + (old ? " old" : "") + (val ? "" : " zero"), pct(val), tight ? null : fmt(val), lines));
      row.append(cell);
    }
    for (const a of later) {
      const label = grp === "day" ? D.dayLabel(a.from) : grp === "week" ? D.dayLabel(a.from, false) + " – " + D.dayLabel(a.to, false) : grp === "month" ? D.monthLabel(a.key) : grp === "quarter" ? "Q" + a.key.slice(6) + " " + a.key.slice(0, 4) : a.key;
      const lines = [label + " (forecast)", NAMES[metric] + ": " + round(a.mid * k), "Range: " + round(a.lo * k) + " to " + round(a.hi * k)];
      const cell = el("div", { class: "dcol" }); cell.append(colNode(st, "d-pin", "fc", pct(a.mid * k), tight ? null : round(a.mid * k), lines)); whisker(cell, pct(a.lo * k), pct(a.hi * k)); row.append(cell);
    }
    plot.append(row);
    // the period before, as a dashed step line behind the rolling average
    if (bars.some((x) => x.p)) {
      let d = "", pen = false;
      bars.forEach((x, i) => { if (!x.p) { pen = false; return; } const y = (100 - x.p[metric] / nice * 100).toFixed(2); d += (pen ? "L" : "M") + i + " " + y + "L" + (i + 1) + " " + y; pen = true; });
      plot.append(lineSvg("prevline", count, d));
    }
    // the rolling average of the complete buckets, over the bars
    const pts = []; bars.forEach((x, i) => { const v = x.b[rk]; if (v != null) pts.push([(i + 0.5) / count * 100, 100 - v / nice * 100]); });
    if (pts.length > 1) plot.append(lineSvg("avgline", 100, "M" + pts.map((q) => q[0].toFixed(2) + " " + q[1].toFixed(2)).join("L")));
    const firstL = shown.length ? shown[0].label : "", lastB = later.length ? later[later.length - 1] : null;
    const lastL = lastB ? (grp === "month" ? D.monthLabel(lastB.key) : grp === "quarter" ? "Q" + lastB.key.slice(6) + " " + lastB.key.slice(0, 4) : grp === "year" ? lastB.key : D.dayLabel(lastB.to, grp === "day")) : shown.length ? shown[shown.length - 1].label : "";
    box.append(el("div", { class: "yaxis", "aria-hidden": "true" }, el("span", { text: fmt(nice) }), el("span", { text: fmt(nice / 2) }), el("span", { text: "0" })), plot,
      el("div", { class: "xaxis" }, el("span", { text: firstL }), el("span", { text: later.length ? "Forecast from " + D.dayLabel(D.shiftDay(model.fc.lastKey, 1), false) : "" }), el("span", { text: lastL })),
      el("div", { class: "cpin", id: "d-pin" }));
    // the key
    const key = $("d-key"); key.replaceChildren(el("span", { class: "k-bar", text: "Full " + unit }), el("span", { class: "k-open", text: "So far" }));
    if (ahead.length) key.append(el("span", { class: "k-fc", text: "Forecast, low to high" }));
    key.append(el("span", { class: "k-avg", text: rollName() }));
    if (bars.some((x) => x.p)) key.append(el("span", { class: "k-prev", text: "Previous period" }));
    if (metric === "n" && shown.some((b) => b.from < PV_FIX)) key.append(el("span", { class: "k-old", text: "Map moves counted", title: "Before " + D.dayLabel(PV_FIX, false) + " every map move was counted as a page view. Visits were not affected." }));
    // the line under it: totals of what is shown, against the period before
    const done = bars.filter((x) => x.b.complete), tot = bars.reduce((s, x) => s + x.b[metric], 0), totDone = done.reduce((s, x) => s + x.b[metric], 0);
    const withP = done.filter((x) => x.p), dTot = withP.length ? D.delta(withP.reduce((s, x) => s + x.b[metric], 0), withP.reduce((s, x) => s + x.p[metric], 0)) : null;
    const best = done.reduce((a, x) => (!a || x.b[metric] > a.b[metric] ? x : a), null), lastR = [...done].reverse().find((x) => x.b[rk] != null);
    const item = (a, b) => el("span", {}, el("em", { text: a }), el("b", { text: b }));
    sum.append(item("Total", fmt(tot)));
    if (dTot) sum.append(item("Previous period", fmt(withP.reduce((s, x) => s + x.p[metric], 0)) + " · " + D.pctText(dTot)));
    if (done.length) sum.append(item("Average per " + unit, avgText(totDone / done.length)));
    if (lastR) sum.append(item(rollName(), avgText(lastR.b[rk])));
    if (best && best.b[metric]) sum.append(item("Best " + unit, fmt(best.b[metric]) + " · " + best.b.label));
  }
  function whisker(cell, lo, hi) { const w = el("u", { class: "whisk" }); w.style.bottom = lo + "%"; w.style.height = Math.max(0.5, hi - lo) + "%"; cell.append(w); }
  function niceMax(v) { const p = Math.pow(10, Math.floor(Math.log10(v))), m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 4 ? 4 : m <= 5 ? 5 : m <= 8 ? 8 : 10) * p; }

  /* ---------- Today: the day so far, at its current pace ---------- */
  function paintToday() {
    const k = $("d-today-k"), box = $("d-today-chart"), key = $("d-today-key"); k.replaceChildren(); box.replaceChildren(); key.replaceChildren();
    if (!hist || hist.connected !== true) { box.append(el("p", { class: "none-line", text: hist ? need(hist) : "Loading" })); return; }
    const dayWords = (p) => p.days + (p.basis === "same weekday" ? " same weekday" + (p.days === 1 ? "" : "s") : " day" + (p.days === 1 ? "" : "s"));
    const P = D.pace(hist, metric), sf = D.soFar(hist), m = forecastOf(), kk = metric === "v" ? 1 : m ? m.ppv : 1;
    if (!P) { box.append(el("p", { class: "none-line", text: "No data yet" })); return; }
    const y = sf && sf.yesterday ? sf.yesterday[metric] : null, dBy = D.delta(P.so, y), name = NAMES[metric].toLowerCase();
    const paceTip = "Today so far ÷ the part of a usual day that is over by now" + (P.share != null ? " (" + Math.round(P.share * 100) + "%)" : "") + ". A usual day: the hour-by-hour shape of the last " + dayWords(P) + ". Shown once a quarter of a usual day is over.";
    if (P.est != null) { const d = P.usual ? D.delta(P.est, P.usual) : null; k.append(kpi("At current pace", round(P.est), d ? D.pctText(d) + " vs a usual day" : "", { subClass: upDown(d).trim(), tip: paceTip })); }
    else k.append(kpi("At current pace", "–", P.share == null ? "No usual day yet" : "After a quarter of the day", { off: true, tip: paceTip }));
    if (m) k.append(kpi("Forecast", round(m.fc.mid[0] * kk), round(m.fc.lo[0] * kk) + " to " + round(m.fc.hi[0] * kk), { tip: "The model's number for today (level, growth and weekday, listed under the forecast table), moved toward the pace as the day goes: a third of the day over = a third of the way" + (m.fc.base0 != null ? "\nThe model alone: " + round(m.fc.base0 * kk) : "") }));
    else k.append(kpi("Forecast", "–", "Needs 7 full days", { off: true }));
    k.append(kpi("Usual day", P.usual != null ? round(P.usual) : "–", P.days ? dayWords(P) : "No full day yet", { off: P.usual == null, tip: "The average of the last " + dayWords(P) + " before today, " + name }));
    k.append(kpi("Yesterday by now", y != null ? fmt(y) : "–", y != null ? "so far today " + fmt(P.so) + " · " + D.pctText(dBy) : P.hours + " full hour" + (P.hours === 1 ? "" : "s") + " so far today: " + fmt(P.so), { off: y == null, subClass: upDown(dBy).trim(), tip: "Since midnight (" + tz + "): " + P.hours + " full hour" + (P.hours === 1 ? "" : "s") + (y == null ? "" : ". Yesterday by the same hour: " + fmt(y)) }));
    const proj = P.est != null && P.usual > 0 ? P.est / P.usual : null, st = { node: null };
    const cols = []; let run = 0;
    for (let i = 0; i < 24; i++) { const act = i < P.hours ? P.today[i] : null; if (act != null) run += act; cols.push({ i, act, exp: proj != null && i >= P.hours && P.shape ? P.shape[i] * proj : null, usual: P.shape ? P.shape[i] : null, run }); }
    const top = Math.max(1, ...cols.map((c) => Math.max(c.act || 0, c.exp || 0, c.usual || 0))), nice = niceMax(top), pct = (v) => (v <= 0 ? 0 : Math.max(0.6, v / nice * 100));
    const plot = el("div", { class: "plot dplot" }), row = el("div", { class: "cbars dbars tight" });
    for (const c of cols) {
      const when = hourText(c.i) + " – " + hourText((c.i + 1) % 24), val = c.act != null ? c.act : c.exp;
      const lines = [when, c.act != null ? NAMES[metric] + ": " + fmt(c.act) : c.exp != null ? "At current pace: " + round(c.exp) : null, c.usual != null ? "Usual: " + avgText(c.usual) : null,
        c.act != null ? "So far by then: " + fmt(c.run) : P.curve && proj != null ? "Day by then, at pace: " + round(P.curve[c.i + 1] * P.est) : null];
      const cell = el("div", { class: "dcol" });
      if (val != null) cell.append(colNode(st, "d-tpin", (c.act != null ? "" : "fc") + (val ? "" : " zero"), pct(val), null, lines));
      else { const n = el("i", { class: "zero" }); cell.append(n); }
      row.append(cell);
    }
    plot.append(row);
    if (P.shape) plot.append(lineSvg("avgline", 100, "M" + cols.map((c) => ((c.i + 0.5) / 24 * 100).toFixed(2) + " " + (100 - c.usual / nice * 100).toFixed(2)).join("L")));
    box.append(el("div", { class: "yaxis", "aria-hidden": "true" }, el("span", { text: fmt(nice) }), el("span", { text: fmt(nice / 2) }), el("span", { text: "0" })), plot,
      el("div", { class: "xaxis" }, el("span", { text: "12 AM" }), el("span", { text: "12 PM" }), el("span", { text: "11 PM" })), el("div", { class: "cpin", id: "d-tpin" }));
    key.append(el("span", { class: "k-bar", text: "Hour so far" }));
    if (proj != null) key.append(el("span", { class: "k-fc", text: "At current pace" }));
    if (P.shape) key.append(el("span", { class: "k-avg", text: "Usual day" }));
  }

  /* ---------- Averages: every window against the one before, and the average hour, day, week, month, quarter and year of each ---------- */
  function paintAverages() {
    const t = $("d-avg"); t.replaceChildren();
    if (!hist || hist.connected !== true || hist.h0 == null) { t.append(el("tbody", {}, el("tr", {}, el("td", { class: "none", text: hist && hist.connected !== true ? need(hist) : "Loading" })))); return; }
    const total = hist.to - hist.h0, W = D.WINDOWS.map(([h, label]) => ({ h, label, w: D.windowTotals(hist, h) }));
    t.append(el("thead", {}, el("tr", {}, el("th", { class: "name", scope: "col", text: "" }), ...W.map((x) => el("th", { class: "num", scope: "col", text: x.label,
      title: x.h ? "The last " + x.label + ", ending at the last full hour; the change is against the same length right before" : "Everything counted: " + (Math.round(total / 24 * 10) / 10) + " days" })))));
    const body = el("tbody"), ncol = W.length + 1; t.append(body);
    const cell = (x, f, extra) => {
      if (!x.w) return el("td", { class: "num", text: "–", title: "Needs " + (x.h / 24) + " days of counting, " + Math.floor(total / 24) + " so far" });
      return f(x, extra);
    };
    for (const [key, name] of [["v", "Visits"], ["n", "Page views"]]) {
      body.append(el("tr", { class: "grp" }, el("th", { colspan: String(ncol), scope: "colgroup" }, el("span", { text: name }))));
      const old = (x) => key === "n" && D.localDay(x.w.from * D.HOUR) < PV_FIX, flag = (x) => (old(x) ? { class: "num old", title: "Counts map moves too (before " + D.dayLabel(PV_FIX, false) + ")" } : { class: "num" });
      body.append(el("tr", {}, el("th", { class: "name", scope: "row", text: "Total" }), ...W.map((x) => cell(x, () => el("td", { ...flag(x), text: fmt(x.w.cur[key]) })))));
      body.append(el("tr", {}, el("th", { class: "name", scope: "row", text: "Change" }), ...W.map((x) => cell(x, () => {
        const d = x.w.prev ? D.delta(x.w.cur[key], x.w.prev[key]) : null;
        return el("td", { class: "num" + upDown(d), text: d ? D.pctText(d) : "–", title: d ? "The " + x.label + " before: " + fmt(x.w.prev[key]) : x.h ? "No earlier " + x.label + " counted" : "Nothing before it" });
      }))));
      for (const [unit, uh] of D.UNITS) {
        body.append(el("tr", {}, el("th", { class: "name", scope: "row", text: "Per " + unit }), ...W.map((x) => cell(x, () => {
          const a = D.perUnit(x.w.cur[key], x.w.hours, uh);
          return a == null ? el("td", { class: "num dim", text: "·", title: "A " + unit + " is longer than this window" }) : el("td", { ...flag(x), text: avgText(a), title: fmt(x.w.cur[key]) + " ÷ " + (Math.round(x.w.hours / uh * 100) / 100) + " " + unit + "s" });
        }))));
      }
    }
  }

  /* ---------- Compare: the table ---------- */
  function paintCompare() {
    const head = $("d-chead"), body = $("d-cbody"); head.replaceChildren(); body.replaceChildren();
    $("d-compare-h").textContent = { hour: "Hour by hour", day: "Day by day", week: "Week by week", month: "Month by month", quarter: "Quarter by quarter", year: "Year by year" }[grp];
    if (!hist || hist.connected !== true || !days.length) { body.append(el("tr", {}, el("td", { class: "none", text: hist && hist.connected !== true ? need(hist) : "No data yet" }))); $("d-more-wrap").hidden = true; return; }
    const cap = grp === "hour" ? 672 : Infinity, every = buckets().slice().reverse(), all = every.slice(0, cap), unit = GROUP_NAMES[grp], th = (t, cls, tip) => el("th", { scope: "col", class: cls || null, title: tip || null, text: t });
    const sel = (m) => (metric === m ? " sel" : ""), g = grp !== "hour", back = grp === "hour" || grp === "day", backName = grp === "hour" ? "vs day before" : "vs week before";
    head.append(...[th(unit[0].toUpperCase() + unit.slice(1), "name"),
      th("Visits", "num" + sel("v")), th("vs " + unit + " before", "num" + sel("v"), "Change against the " + unit + " right before; full " + unit + "s only"),
      back ? th(backName, "num" + sel("v"), "Change against the same " + (grp === "hour" ? "hour a day" : "weekday a week") + " earlier") : null,
      th("Page views", "num" + sel("n")), th("vs " + unit + " before", "num" + sel("n")), th("Per visit", "num", "Page views divided by visits"),
      th(ROLL_NAMES[grp] + " avg", "num sel", "The average of the last " + D.ROLL[grp] + " full " + unit + "s, this one included (" + NAMES[metric].toLowerCase() + ")"),
      g ? th("Google clicks", "num", "Clicks from Google Search (Search Console; complete Google days only)") : null, g ? th("Impressions", "num", "Times earthdar.com showed up in Google results") : null, g ? th("Position", "num", "Average position in Google results; 1 is the top") : null].filter(Boolean));
    const cols = head.children.length, ch = (d) => el("td", { class: "num" + upDown(d), text: d ? D.pctText(d) : "–", title: d ? (d.abs >= 0 ? "+" : "−") + fmt(Math.abs(d.abs)) : null });
    const rows = allRows ? all : all.slice(0, grp === "hour" ? 24 : grp === "day" ? 14 : grp === "quarter" || grp === "year" ? 12 : 12), rk = rollKey();
    for (const b of rows) {
      const old = b.from < PV_FIX;
      body.append(el("tr", { class: b.complete ? null : "soft" },
        el("th", { scope: "row", class: "name" }, el("span", { text: b.label }), state(b) ? el("small", { text: state(b) }) : null),
        el("td", { class: "num" + sel("v"), text: fmt(b.v) }), ch(b.dv), back ? ch(b.wv) : null,
        el("td", { class: "num" + sel("n") + (old ? " old" : ""), text: fmt(b.n), title: old ? "Counted map moves too (before " + D.dayLabel(PV_FIX, false) + ")" : null }), ch(b.dn),
        el("td", { class: "num" + (old ? " old" : ""), text: b.v ? (b.n / b.v).toFixed(2) : "–" }),
        el("td", { class: "num sel", text: b[rk] != null ? avgText(b[rk]) : "–" }),
        g ? el("td", { class: "num", text: b.g ? fmt(b.g.c) : "–" }) : null, g ? el("td", { class: "num", text: b.g ? fmt(b.g.i) : "–" }) : null, g ? el("td", { class: "num", text: b.g && b.g.pos != null ? x1(b.g.pos) : "–" }) : null));
    }
    if (!rows.length) body.append(el("tr", {}, el("td", { colspan: String(cols), class: "none", text: "No data yet" })));
    const more = $("d-more"); $("d-more-wrap").hidden = all.length <= rows.length && !allRows;
    more.textContent = allRows ? "Show fewer" : "Show all " + all.length; more.setAttribute("aria-pressed", String(allRows));
  }
  function downloadCsv() {
    if (!days.length) return;
    const all = buckets(), unit = GROUP_NAMES[grp], p = (d) => (d && d.pct != null ? (d.pct * 100).toFixed(1) : ""), back = grp === "hour" || grp === "day", g = grp !== "hour";
    const rows = [[unit, "from", "to", "status", "visits", "visits_change_pct", ...(back ? [grp === "hour" ? "visits_change_vs_day_before_pct" : "visits_change_vs_week_before_pct"] : []), "page_views", "page_views_change_pct", "page_views_per_visit",
      "rolling_" + D.ROLL[grp] + "_" + unit + "_avg_visits", "rolling_" + D.ROLL[grp] + "_" + unit + "_avg_page_views", ...(g ? ["google_clicks", "google_impressions", "google_position"] : [])]];
    for (const b of all) rows.push([b.label, b.from, b.to, state(b) || "full", b.v, p(b.dv), ...(back ? [p(b.wv)] : []), b.n, p(b.dn), b.v ? (b.n / b.v).toFixed(3) : "",
      b.rv != null ? b.rv.toFixed(2) : "", b.rn != null ? b.rn.toFixed(2) : "", ...(g ? [b.g ? b.g.c : "", b.g ? b.g.i : "", b.g && b.g.pos != null ? b.g.pos.toFixed(2) : ""] : [])]);
    const a = el("a", { href: URL.createObjectURL(new Blob([D.csv(rows)], { type: "text/csv" })), download: "earthdar-stats-by-" + unit + ".csv" });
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
  function forecastOf() {
    if (!fcMemo || fcMemo.hist !== hist || fcMemo.days !== days) {
      const full = days.filter((d) => d.complete);
      let v = null;
      if (full.length >= D.MODEL.minDays) {
        const vals = full.map((d) => d.v), lastKey = full[full.length - 1].d; let fc = D.forecast(vals, lastKey, 365);
        if (fc) {
          // today (the first day ahead) follows the day: never under what it has, and moved toward the pace once a quarter of a usual day is over (a third of the day gone = a third of the way);
          // the gap fades by 10% a day
          const pc = D.pace(hist, "v"), mid0 = fc.mid[0];
          let gap = 0; if (pc && pc.est != null) gap = (Math.max(pc.so, mid0 + (pc.est - mid0) * Math.min(1, pc.share)) - mid0);
          const adj = (arr) => arr.map((x, d) => Math.max(d === 0 && pc ? pc.so : 0, x + gap * Math.pow(0.9, d)));
          fc = { ...fc, base0: mid0, lo: adj(fc.lo), mid: adj(fc.mid), hi: adj(fc.hi), pace: pc };
          v = { fc, measured: D.pagesPerVisit(days, PV_FIX), bt: D.backtest(vals, lastKey, 7), full: full.length };
        }
      }
      fcMemo = { hist, days, v };
    }
    if (!fcMemo.v) return null;
    return { ...fcMemo.v, ppv: ppvUser || (fcMemo.v.measured ? fcMemo.v.measured.value : PPV_DEFAULT) };
  }
  function paintForecast() {
    const table = $("d-fc"), rows = $("d-assume"); table.replaceChildren(); rows.replaceChildren();
    if (!hist || hist.connected !== true) { table.append(el("tbody", {}, el("tr", {}, el("td", { class: "none", text: hist ? need(hist) : "Loading" })))); return; }
    const full = days.filter((d) => d.complete).length, m = forecastOf();
    if (!m) { table.append(el("tbody", {}, el("tr", {}, el("td", { class: "none", text: full + " of " + D.MODEL.minDays + " full days" })))); return; }
    const { fc, ppv } = m, H = [[7, "Next 7 days"], [30, "Next 30 days"], [90, "Next 90 days"], [365, "Next 12 months"]];
    const rate = payRate(), rpm = rpmUser || (rate ? [rate.lo, rate.hi] : null), share = adShare(), a = adsState();
    const rpmMid = rpm ? Math.sqrt(rpm[0] * rpm[1]) : null, sh = share == null ? 1 : share;
    const sum = (k, n) => D.total(fc[k], 0, n);
    table.append(el("thead", {}, el("tr", {}, el("th", { class: "name", scope: "col", text: "" }), ...H.map(([, t]) => el("th", { class: "num", scope: "col", text: t })))));
    const body = el("tbody"); table.append(body);
    const grpRow = (t, tip) => body.append(el("tr", { class: "grp" }, el("th", { colspan: "5", scope: "colgroup", title: tip || null }, el("span", { text: t }))));
    const line = (name, f, strong) => body.append(el("tr", { class: strong ? "strong" : null }, el("th", { class: "name", scope: "row", text: name }), ...H.map(([n]) => el("td", { class: "num", text: f(n) }))));
    grpRow("Visits");
    line("Low", (n) => round(sum("lo", n))); line("Expected", (n) => round(sum("mid", n)), true); line("High", (n) => round(sum("hi", n)));
    grpRow("Page views", "Visits x pages per visit");
    line("Low", (n) => round(sum("lo", n) * ppv)); line("Expected", (n) => round(sum("mid", n) * ppv), true); line("High", (n) => round(sum("hi", n) * ppv));
    grpRow(a.adsOn ? "Ad revenue" : "Ad revenue, if ads were on", "Page views on pages with ads x the pay per 1,000 page views. Low: low traffic at the low rate. High: high traffic at the high rate.");
    if (rpm) { line("Low", (n) => money(sum("lo", n) * ppv * sh * rpm[0] / 1000)); line("Expected", (n) => money(sum("mid", n) * ppv * sh * rpmMid / 1000), true); line("High", (n) => money(sum("hi", n) * ppv * sh * rpm[1] / 1000)); }
    else body.append(el("tr", {}, el("td", { colspan: "5", class: "none", text: "Needs the country table" })));
    // every assumption, as a row
    const wk = (r) => (Math.abs(r) < 0.0005 ? "0" : (r > 0 ? "+" : "−") + String(Math.round(Math.abs(r) * 1000) / 10)) + "% a week";
    const row = (k, v, tip) => rows.append(el("div", { class: "row", title: tip || null }, el("span", { text: k }), v instanceof Node ? v : el("span", { text: v })));
    row("Level now", (fc.level >= 100 ? round(fc.level) : x1(fc.level)) + " visits a day", "Where the forecast starts: a weighted average of the full days, the newest counting most (yesterday 40%, the day before 24%, then 14%, ...)");
    if (fc.pace && fc.pace.est != null) row("Today", "Pace " + round(fc.pace.est) + " · " + Math.round(fc.pace.share * 100) + "% of a usual day over", "Today so far ÷ the part of a usual day that is over by now. The forecast for today moves toward it as the day goes (a third of the day over = a third of the way), and the gap fades by 10% a day.");
    row("Growth measured", fc.gObs == null ? m.full + " of " + D.MODEL.trendDays + " full days" : wk(fc.gObs), "The last 7 full days against the 7 before");
    row("Growth used", wk(fc.g) + " (" + wk(fc.g - fc.spread).replace(" a week", "") + " to " + wk(fc.g + fc.spread).replace(" a week", "") + ")", "The measured growth, held between −25% and +10% a week. The weekly rate shrinks by 10% every week, so it levels off. Low and High are " + Math.round(fc.spread * 100) + " points under and over.");
    row("Weekdays", fc.seasonal ? "From the last 28 days" : m.full + " of " + D.MODEL.seasonDays + " full days", "Each weekday's usual share of its week; until 28 full days are counted every weekday counts the same");
    row("Past error", m.bt ? "±" + Math.round(m.bt.median * 100) + "% on 7-day forecasts · " + m.bt.count + " tests" : "Not testable yet", "The forecast of the next 7 days, made again at every earlier day with only what was known then, against what happened: the median miss. Needs 26 full days.");
    const num = (id, value, step, onInput) => el("input", { id, type: "number", min: "0", step, value, inputmode: "decimal", "aria-label": id, on: { change: onInput } });
    row("Pages per visit", el("span", { class: "inl" }, num("d-ppv", ppv.toFixed(2), "0.05", (e) => { const v = Number(e.target.value); ppvUser = v > 0 ? v : null; keep("ppv", ppvUser ? String(ppvUser) : ""); paintForecast(); paintChart(); paintToday(); paintProj(); }),
      el("small", { text: ppvUser ? "set by you" : m.measured ? "measured, " + m.measured.days + " days" : "assumed" })),
      "Page views per visit. Measured from full days since " + D.dayLabel(PV_FIX, false) + " (3 are needed); before that day map moves were counted as page views, so the old ratio is not used. Clear the box to go back to the measured value.");
    if (rpm) row("Pay per 1,000 page views", el("span", { class: "inl" }, el("small", { text: "$" }), num("d-rpm-lo", rpm[0].toFixed(2), "0.1", setRpm), el("small", { text: "to $" }), num("d-rpm-hi", rpm[1].toFixed(2), "0.1", setRpm), el("small", { text: rpmUser ? "set by you" : "by country mix" })),
      "Low and high pay for 1,000 page views. Default: $" + US_RPM[0] + " to $" + US_RPM[1] + " for US visitors, less for other countries" + (rate ? " (your mix pays " + Math.round(rate.f * 100) + "% of the US rate)" : "") + ". Expected uses the middle of the two (their geometric mean). Replace with your real AdSense page RPM once you have it; clear both boxes to reset.");
    row("Pages with ads", share == null ? "–" : Math.round(share * 100) + "% of page views", "The share of page views on the home page, category pages and the map pages whose ads are On" + (a.adsOn ? "" : " (ads are off: the pages that could carry them)"));
    row("Ads", a.adsOn ? "On" : "Off");
  }
  function setRpm() {
    const lo = Number($("d-rpm-lo").value), hi = Number($("d-rpm-hi").value);
    rpmUser = lo > 0 && hi >= lo ? [lo, hi] : null; keep("rpm", rpmUser ? JSON.stringify(rpmUser) : ""); paintForecast(); paintProj();
  }

  /* ---------- Forecast: the graph ---------- */
  function paintProj() {
    const box = $("d-proj"), pin = $("d-proj-pin"); box.replaceChildren(); pin.replaceChildren();
    press("d-proj-range", "data-days", String(projDays));
    $("d-proj-h").textContent = "Forecast · " + NAMES[metric].toLowerCase() + " per day";
    if (!hist || hist.connected !== true) { box.append(el("p", { class: "none-line", text: hist ? need(hist) : "Loading" })); return; }
    const m = forecastOf(), fullDays = days.filter((d) => d.complete);
    if (!m) { box.append(el("p", { class: "none-line", text: fullDays.length + " of " + D.MODEL.minDays + " full days" })); return; }
    const k = metric === "v" ? 1 : m.ppv, lastKey = m.fc.lastKey, H = Math.min(60, fullDays.length), past = fullDays.slice(-H).map((d) => d[metric]);
    const N = projDays, mid = m.fc.mid.slice(0, N).map((v) => v * k), lo = m.fc.lo.slice(0, N).map((v) => v * k), hi = m.fc.hi.slice(0, N).map((v) => v * k);
    const T = H + N, nice = niceMax(Math.max(1, ...past, ...hi)), X = (i) => i / (T - 1) * 100, Y = (v) => 100 - Math.min(1, v / nice) * 100;
    const NS = "http://www.w3.org/2000/svg", svg = document.createElementNS(NS, "svg");
    svg.setAttribute("class", "projsvg"); svg.setAttribute("viewBox", "0 0 100 100"); svg.setAttribute("preserveAspectRatio", "none"); svg.setAttribute("aria-hidden", "true");
    const path = (cls, d) => { const p = document.createElementNS(NS, "path"); p.setAttribute("class", cls); p.setAttribute("d", d); svg.append(p); };
    const f2 = (x, y) => x.toFixed(2) + " " + y.toFixed(2);
    path("pj-band", "M" + hi.map((v, j) => f2(X(H + j), Y(v))).join("L") + "L" + lo.map((v, j) => f2(X(H + j), Y(v))).reverse().join("L") + "Z");
    if (past.length > 1) path("pj-hist", "M" + past.map((v, i) => f2(X(i), Y(v))).join("L"));
    if (past.length) path("pj-link", "M" + f2(X(H - 1), Y(past[H - 1])) + "L" + f2(X(H), Y(mid[0])));
    path("pj-med", "M" + mid.map((v, j) => f2(X(H + j), Y(v))).join("L"));
    const plot = el("div", { class: "plot dplot proj" }); plot.append(svg);
    const today = el("i", { class: "pj-pin" }, el("span", { class: "pj-chip", text: "Today" })); today.style.left = X(H) + "%"; plot.append(today);
    const hov = el("i", { class: "pj-pin hov" }), dot = el("i", { class: "pj-dot" }); hov.hidden = dot.hidden = true; plot.append(hov, dot);
    const rate = payRate(), rpm = rpmUser || (rate ? [rate.lo, rate.hi] : null), share = adShare(), rpmMid = rpm ? Math.sqrt(rpm[0] * rpm[1]) : null, sh = share == null ? 1 : share;
    let run = 0; const cum = mid.map((v) => (run += v));
    const linesAt = (i) => {
      const day = D.shiftDay(lastKey, i - H + 1), past_ = i < H, j = i - H, v = past_ ? past[i] : mid[j], pv = metric === "v" ? v * m.ppv : v;
      return [D.dayLabel(day) + (i === H ? " (today)" : ""), past_ ? NAMES[metric] + ": " + fmt(v) : "Expected: " + round(v), !past_ ? "Range: " + round(lo[j]) + " to " + round(hi[j]) : null,
        !past_ ? "Total from today: " + round(cum[j]) : null, !past_ && rpmMid != null ? "Ad revenue: " + money(pv * sh * rpmMid / 1000) : null];
    };
    const at = (ev) => { const r = plot.getBoundingClientRect(), i = Math.max(0, Math.min(T - 1, Math.round((ev.clientX - r.left) / r.width * (T - 1)))); return i; };
    const place = (i) => { const v = i < H ? past[i] : mid[i - H]; hov.style.left = dot.style.left = X(i) + "%"; dot.style.top = Y(v) + "%"; hov.hidden = dot.hidden = false; };
    plot.addEventListener("pointermove", (ev) => { const i = at(ev); place(i); showTip(ev, tipOf(linesAt(i))); });
    plot.addEventListener("pointerleave", () => { hov.hidden = dot.hidden = true; hideTip(); });
    plot.addEventListener("click", (ev) => { const i = at(ev); place(i); pin.replaceChildren(...pinSpans(linesAt(i))); });
    const dl = (i) => D.dayLabel(D.shiftDay(lastKey, i - H + 1), false);
    box.append(el("div", { class: "yaxis", "aria-hidden": "true" }, el("span", { text: fmt(nice) }), el("span", { text: fmt(nice / 2) }), el("span", { text: "0" })), plot,
      el("div", { class: "xaxis" }, el("span", { text: dl(0) }), el("span", { text: dl(T - 1) })));
  }

  /* ---------- Breakdown and map (the last N complete days, against the N before) ---------- */
  const filterOf = (k) => { const f = filters.find((x) => x[0] === k); return f ? f[1] : undefined; };
  function paintTable() {
    const head = $("thead"), body = $("tbody"), s = cur, mk = metric === "v" ? "visits" : "views";
    $("table-h").textContent = "Breakdown" + (win ? " · " + periodLabel() : "");
    head.replaceChildren(el("th", { class: "name", scope: "col", text: "" }), el("th", { class: "num" + (metric === "v" ? " sel" : ""), scope: "col", text: "Visits" }), el("th", { class: "num" + (metric === "n" ? " sel" : ""), scope: "col", text: "Page views" }),
      el("th", { class: "num share", scope: "col", text: "Share" }), el("th", { class: "num", scope: "col", text: "Change", title: "Against the " + (win ? win.len : "") + " days before" }));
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
          el("td", { class: "num" + upDown(d), text: d ? D.pctText(d, 0) : "–", title: d ? "The " + win.len + " days before: " + fmt(was.get(r.k) || 0) : null })));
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
    row("Page view", "One page load. Before " + D.dayLabel(PV_FIX, false) + ", 2026 map moves were counted too");
    row("Not counted", "Automated browsers, this device unless Count Me is on, visitors who block counters");
    row("Day", "Midnight to midnight, " + tz);
    row("Week", "Sunday to Saturday");
    row("Quarter", "January to March, April to June, July to September, October to December");
    row("Average", "The mean of the last full hours, days, weeks, months, quarters or years: 24, 7, 4, 3, 4 or 2 of them");
    row("At current pace", "Today so far ÷ the part of a usual day that is over by now; the usual day is the hour-by-hour shape of the last days (the same weekday when there are 3 or more)");
    row("Change", "Full periods only, against the period right before");
    row("Sampling", !ok ? "–" : hist.sampling > 1.02 ? "Cloudflare read 1 in " + hist.sampling.toFixed(2) + " page loads of the newest days and scaled up" : "Every page load of the newest days was read");
    row("History", !ok || hist.h0 == null ? "–" : "Since " + longDay(D.localDay(hist.h0 * D.HOUR)) + (hist.live ? " (filtered: the last 13 weeks, read live)" : ", saved for good" + (hist.more ? " (older weeks still loading)" : "")));
    const load = cur && cur.connected === true && cur.load ? S.loadMs(cur.load.p50) : null;
    row("Median page load", load == null ? "–" : S.msText(load) + (win ? " · " + periodLabel() : "") + (cur.parts > 1 ? ", average of the " + cur.parts + " weekly medians" : ""));
    row("Google", "Search Console, Pacific days; the newest 2 days are left out until Google finishes them");
    row("Forecast", "Level x growth x weekday, every input listed under the forecast table");
  }

  /* ---------- loading ---------- */
  function paintMain() { paintChips(); paintKpis(); paintToday(); paintChart(); paintAverages(); paintCompare(); paintForecast(); paintProj(); paintNotes(); }
  function paintSide() { paintTable(); paintMap(); paintForecast(); paintProj(); paintNotes(); }
  function press(id, attr, value) { $(id).querySelectorAll("[" + attr + "]").forEach((b) => b.setAttribute("aria-pressed", String(b.getAttribute(attr) === value))); }
  function paintControls() { press("d-metric", "data-metric", metric); press("d-period", "data-period", period); press("d-group", "data-group", grp); $("d-compare-btn").setAttribute("aria-pressed", String(compare)); }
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
    const [c, p] = await Promise.all([statsWindow(win.fromH, win.toH, fresh), win.hasPrev ? statsWindow(win.prevFromH, win.fromH, fresh) : Promise.resolve(null)]);
    if (my !== seq) return;
    cur = c; prev = p; paintSide();
  }
  async function load(fresh) {
    const my = ++seq, btn = $("refresh");
    btn.disabled = true; btn.setAttribute("aria-pressed", "true"); $("v-stats").classList.add("loading"); paintControls();
    let hst = await api("history" + qs(null, fresh)).catch(errObj);
    for (let i = 0; i < 3 && hst.connected === true && hst.more; i++) { const nx = await api("history" + qs(null, true)).catch(errObj); if (nx.connected !== true) break; hst = nx; }   // older weeks, 12 a call
    if (my !== seq) return;
    btn.disabled = false; btn.setAttribute("aria-pressed", "false"); $("v-stats").classList.remove("loading");
    if (hst.error === "Signed out") return;
    hist = hst; days = hist.connected === true ? D.daily(hist) : [];
    if (hist.connected === true && !hist.live && hist.h0 != null) siteH0 = hist.h0;
    $("updated").textContent = hist.connected === true ? "Updated " + new Date(Date.parse(hist.at) || Date.now()).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
    paintMain();
    loadSide(my, fresh);
    if (!gsc || fresh || Date.now() - gscAt > 3600e3) { const g = await api("search?range=16m" + (fresh ? "&fresh=1" : "")).catch(errObj); gsc = g; gscMap = null; gscAt = Date.now(); if (my === seq) { paintKpis(); paintChart(); paintCompare(); } }
    if (onLoaded) onLoaded(fresh);
  }
  let gscAt = 0;

  $("d-metric").addEventListener("click", (e) => { const b = e.target.closest("[data-metric]"); if (!b) return; metric = b.dataset.metric; keep("metric", metric); paintControls(); paintMain(); paintTable(); paintMap(); });
  $("d-period").addEventListener("click", (e) => { const b = e.target.closest("[data-period]"); if (!b) return; period = b.dataset.period; keep("period", period); allRows = false; paintControls(); paintMain(); loadSide(seq); });
  $("d-group").addEventListener("click", (e) => { const b = e.target.closest("[data-group]"); if (!b) return; grp = b.dataset.group; keep("group", grp); allRows = false; paintControls(); paintChart(); paintCompare(); });
  $("d-compare-btn").addEventListener("click", () => { compare = !compare; keep("compare", compare ? "1" : "0"); paintControls(); paintChart(); });
  $("d-proj-range").addEventListener("click", (e) => { const b = e.target.closest("[data-days]"); if (!b) return; projDays = Number(b.dataset.days); keep("proj", String(projDays)); paintProj(); });
  $("d-jump").addEventListener("click", (e) => { const b = e.target.closest("[data-to]"); if (b) $(b.dataset.to).scrollIntoView({ behavior: "smooth", block: "start" }); });
  $("d-more").addEventListener("click", () => { allRows = !allRows; paintCompare(); });
  $("d-csv").addEventListener("click", downloadCsv);
  $("refresh").addEventListener("click", () => load(true));
  // the numbers keep following the site: every 5 minutes while the tab is in view
  setInterval(() => { if (!document.hidden && !$("v-stats").hidden && hist) load(); }, 300e3);

  return { load, repaint: () => { paintForecast(); paintProj(); } };
}
