/* Owner Stats, the arithmetic (no DOM): shared by public/owner/dash.js and tools/dash.test.mjs.
   Input: the hourly history from /api/owner/history, { h0, n[], vis[], to }: page views and visits of every hour from hour h0 (hours since 1970, UTC)
   up to, not including, hour `to` (the current, unfinished hour). Everything here is plain sums of those hours.
     day      a calendar day in the viewer's time zone (dayOf); a day is "complete" once its last hour is over. The very first day is a stub when
              counting began partway through it, and the current day is open: neither is used in a comparison, an average or the forecast.
     week     Sunday to Saturday; month: the calendar month. Complete when every day in it is complete.
     change   against the period right before of the same length; null when that period is not fully covered by the data (never "+4915%" against a stub). */

export const HOUR = 3600e3, DAY = 86400e3;
const pad = (n) => String(n).padStart(2, "0");
export const localDay = (ms) => { const d = new Date(ms); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()); };
export const utcDay = (ms) => new Date(ms).toISOString().slice(0, 10);
/** a day key as days since 1970 (calendar arithmetic, no time zone) and back */
export const dayNum = (key) => Date.UTC(+key.slice(0, 4), +key.slice(5, 7) - 1, +key.slice(8, 10)) / DAY;
export const dayKey = (num) => new Date(num * DAY).toISOString().slice(0, 10);
export const shiftDay = (key, by) => dayKey(dayNum(key) + by);
export const weekday = (key) => new Date(dayNum(key) * DAY).getUTCDay();   // 0 = Sunday

/** the days of the history, oldest first, none left out: { d, n, v, hours, complete, stub?, open? } */
export function daily(hist, dayOf = localDay) {
  if (!hist || hist.h0 == null || !(hist.to > hist.h0)) return [];
  const days = []; let cur = null;
  for (let h = hist.h0; h < hist.to; h++) {
    const k = dayOf(h * HOUR);
    if (!cur || cur.d !== k) { cur = { d: k, n: 0, v: 0, hours: 0, complete: true }; days.push(cur); }
    const i = h - hist.h0; cur.n += hist.n[i] || 0; cur.v += hist.vis[i] || 0; cur.hours++;
  }
  const last = days[days.length - 1];
  if (dayOf(hist.to * HOUR) === last.d) { last.complete = false; last.open = true; }
  if (dayOf((hist.h0 - 1) * HOUR) === days[0].d) { days[0].complete = false; days[0].stub = true; }   // counting began partway through the first day
  return days;
}

/** today so far against the same number of hours of yesterday (both counted from local midnight) */
export function soFar(hist, dayOf = localDay) {
  if (!hist || hist.h0 == null) return null;
  const today = dayOf(hist.to * HOUR), yest = shiftDay(today, -1);
  const t = { n: 0, v: 0 }, y = { n: 0, v: 0 }; let hours = 0, yh = 0, yAll = 0;
  for (let h = hist.to - 1; h >= hist.h0 && dayOf(h * HOUR) === today; h--) { t.n += hist.n[h - hist.h0] || 0; t.v += hist.vis[h - hist.h0] || 0; hours++; }
  // yesterday's hours in order: the first `hours` of them
  const list = [];
  for (let h = hist.to - 1 - hours; h >= hist.h0 && dayOf(h * HOUR) === yest; h--) list.push(h);
  list.reverse(); yAll = list.length;
  for (const h of list.slice(0, hours)) { y.n += hist.n[h - hist.h0] || 0; y.v += hist.vis[h - hist.h0] || 0; yh++; }
  const whole = yAll >= 23 && dayOf((list[0] - 1) * HOUR) !== yest;   // yesterday is in the data from its first hour
  return { day: today, hours, today: t, yesterday: whole && yh === hours ? y : null };
}

/** { abs, pct } of cur against prev; null without a previous value; pct null when the previous value is 0 */
export function delta(cur, prev) {
  if (cur == null || prev == null) return null;
  return { abs: cur - prev, pct: prev ? (cur - prev) / prev : null };
}
export function pctText(d, digits) {
  if (!d) return "";
  if (d.pct == null) return d.abs ? "new" : "±0%";
  if (d.pct >= 9) { const x = 1 + d.pct; return (x < 100 ? x.toFixed(1) : Math.round(x).toLocaleString("en-US")) + "×"; }   // ten times and more reads better as a multiple: 30.5× (not +2,950%)
  const p = d.pct * 100, a = Math.abs(p), t = a >= 999.5 ? Math.round(a).toLocaleString("en-US") : a < 10 && digits !== 0 ? a.toFixed(1) : String(Math.round(a));
  return (Number(t.replace(/,/g, "")) === 0 ? "±" : p > 0 ? "+" : "−") + t + "%";
}

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"], WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export const dayLabel = (key, withWeekday = true) => (withWeekday ? WD[weekday(key)] + " " : "") + MON[+key.slice(5, 7) - 1] + " " + +key.slice(8, 10);
export const monthLabel = (key) => MON[+key.slice(5, 7) - 1] + " " + key.slice(0, 4);
const daysInMonth = (key) => new Date(Date.UTC(+key.slice(0, 4), +key.slice(5, 7), 0)).getUTCDate();

/** the days as buckets of a day, a week (Sunday to Saturday) or a month, oldest first:
    { key, label, from, to (day keys), n, v, days, complete, open } ; `complete` = every day of the bucket is in the data and complete */
export function group(days, by) {
  const out = []; let cur = null;
  for (const d of days) {
    const key = by === "month" ? d.d.slice(0, 7) : by === "week" ? shiftDay(d.d, -weekday(d.d)) : d.d;
    if (!cur || cur.key !== key) {
      const from = by === "month" ? key + "-01" : key, len = by === "month" ? daysInMonth(key) : by === "week" ? 7 : 1, to = shiftDay(from, len - 1);
      cur = { key, from, to, len, n: 0, v: 0, days: 0, full: 0, open: false, complete: false, c: { n: 0, v: 0 },   // c: the complete days only
        label: by === "month" ? monthLabel(key) : by === "week" ? dayLabel(from, false) + " – " + dayLabel(to, false) : dayLabel(d.d) };
      out.push(cur);
    }
    cur.n += d.n; cur.v += d.v; cur.days++; if (d.complete) { cur.full++; cur.c.n += d.n; cur.c.v += d.v; } if (d.open) cur.open = true;
  }
  for (const b of out) b.complete = b.full === b.len;
  return out;
}

/** the headline numbers for one metric ("v" visits, "n" page views). Every comparison is between complete days only. */
export function summary(days, m) {
  const full = days.filter((d) => d.complete), L = full.length, val = (d) => (d ? d[m] : null);
  const at = (i) => (i >= 0 && i < L ? full[i] : null), sum = (a, b) => { let s = 0; for (let i = a; i < b; i++) s += full[i][m]; return s; };
  const win = (len) => ({ cur: L >= len ? sum(L - len, L) : null, prev: L >= 2 * len ? sum(L - 2 * len, L - len) : null, from: L >= len ? full[L - len].d : null, to: L ? full[L - 1].d : null });
  return {
    yesterday: at(L - 1), dayBefore: at(L - 2), weekAgo: at(L - 8),
    d: { yesterday: val(at(L - 1)), dayBefore: val(at(L - 2)), weekAgo: val(at(L - 8)) },
    w7: win(7), w28: win(28),
    all: days.reduce((s, d) => s + d[m], 0), first: days.length ? days[0].d : null, fullDays: L,
    best: full.reduce((b, d) => (!b || d[m] > b[m] ? d : b), null),
  };
}

/* ---------- the forecast ----------
   Deliberately simple, so that every number can be checked by hand:
     level     where the site stands now: a weighted average of the complete days, the newest counting most (yesterday 40%, the day before 24%, ...)
     weekdays  from 28 complete days on, each weekday's usual share of its week (before that every weekday counts the same)
     growth    the last 7 complete days against the 7 before, as a rate per week; held between -25% and +10% a week; without 14 complete days: 0
     fade      the weekly rate shrinks by 10% every week, so growth (or a fall) levels off instead of compounding forever
     range     Low and High use the weekly rate minus and plus `spread` (7 points with under 28 days of history, 5 after)
   Nothing here knows about seasons, news or Google updates: the range is the honest part. */
export const MODEL = { alpha: 0.4, capUp: 0.10, capDown: -0.25, spread: 0.05, spreadEarly: 0.07, fade: 0.9, minDays: 7, trendDays: 14, seasonDays: 28 };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** vals: the complete days in order, the last one being day `lastKey`. Returns null with fewer than 7 days. */
export function forecast(vals, lastKey, horizon = 365) {
  const n = vals.length;
  if (n < MODEL.minDays) return null;
  const wLast = weekday(lastKey), wd = (i) => (((wLast - (n - 1 - i)) % 7) + 7) % 7;
  const f = new Array(7).fill(1); let seasonal = false;
  if (n >= MODEL.seasonDays) {
    const s = new Array(7).fill(0); let tot = 0;
    for (let i = n - 28; i < n; i++) { s[wd(i)] += vals[i]; tot += vals[i]; }
    if (tot > 0) { for (let w = 0; w < 7; w++) f[w] = clamp(s[w] / (tot / 7), 0.4, 2.5); seasonal = true; }
  }
  const a = MODEL.alpha, start = Math.max(0, n - 14);
  let level = vals[start] / f[wd(start)];
  for (let i = start + 1; i < n; i++) level = a * (vals[i] / f[wd(i)]) + (1 - a) * level;
  let gObs = null;
  if (n >= MODEL.trendDays) { let s1 = 0, s0 = 0; for (let i = n - 7; i < n; i++) s1 += vals[i]; for (let i = n - 14; i < n - 7; i++) s0 += vals[i]; if (s0 > 0) gObs = s1 / s0 - 1; }
  const g = gObs == null ? 0 : clamp(gObs, MODEL.capDown, MODEL.capUp), spread = n >= MODEL.seasonDays ? MODEL.spread : MODEL.spreadEarly;
  const run = (rate) => {
    const out = new Array(horizon); let lv = level;
    for (let d = 1; d <= horizon; d++) { lv *= Math.pow(1 + rate * Math.pow(MODEL.fade, (d - 1) / 7), 1 / 7); out[d - 1] = lv * f[(wLast + d) % 7]; }
    return out;
  };
  return { lo: run(g - spread), mid: run(g), hi: run(g + spread), level, gObs, g, spread, seasonal, f, n, lastKey };
}
export const total = (arr, from, len) => { let s = 0; for (let i = from; i < Math.min(arr.length, from + len); i++) s += arr[i]; return s; };

/** how wrong the forecast of the next `span` days was in the past: made again at every earlier day with what was known then.
    { median, count } of |forecast - actual| / actual, or null with fewer than 5 tries. */
export function backtest(vals, lastKey, span = 7) {
  const n = vals.length, errs = [];
  for (let o = MODEL.trendDays; o + span <= n; o++) {
    const fc = forecast(vals.slice(0, o), shiftDay(lastKey, o - n), span), act = total(vals, o, span);
    if (fc && act > 0) errs.push(Math.abs(total(fc.mid, 0, span) - act) / act);
  }
  if (errs.length < 5) return null;
  errs.sort((x, y) => x - y);
  return { median: errs[Math.floor(errs.length / 2)], count: errs.length };
}

/** page views per visit over the complete days from `fromKey` on (the day page views began to be counted one per page load); null with under 3 such days */
export function pagesPerVisit(days, fromKey) {
  const ok = days.filter((d) => d.complete && d.d >= fromKey);
  if (ok.length < 3) return null;
  const n = ok.reduce((s, d) => s + d.n, 0), v = ok.reduce((s, d) => s + d.v, 0);
  return v > 0 ? { value: n / v, days: ok.length } : null;
}

/** rows for a CSV file: a header and one line per bucket */
export function csv(rows) {
  const q = (x) => (x == null ? "" : /[",\n]/.test(String(x)) ? '"' + String(x).replace(/"/g, '""') + '"' : String(x));
  return rows.map((r) => r.map(q).join(",")).join("\r\n") + "\r\n";
}
