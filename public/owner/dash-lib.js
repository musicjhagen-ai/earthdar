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

/** the key of the day, week (its Sunday), month, quarter or year that a day belongs to */
export const bucketKey = (by, d) => (by === "year" ? d.slice(0, 4) : by === "quarter" ? d.slice(0, 4) + "-Q" + (Math.floor((+d.slice(5, 7) - 1) / 3) + 1) : by === "month" ? d.slice(0, 7) : by === "week" ? shiftDay(d, -weekday(d)) : d);

/** the days as buckets of a day, a week (Sunday to Saturday), a month, a quarter or a year, oldest first:
    { key, label, from, to (day keys), n, v, days, complete, open } ; `complete` = every day of the bucket is in the data and complete */
/** first day, number of days and label of the bucket `key` (from bucketKey) */
export function bucketSpan(by, key) {
  if (by === "year") return { from: key + "-01-01", len: dayNum(+key + 1 + "-01-01") - dayNum(key + "-01-01"), label: key };
  if (by === "quarter") { const y = +key.slice(0, 4), q = +key.slice(6), from = y + "-" + pad((q - 1) * 3 + 1) + "-01", next = q === 4 ? y + 1 + "-01-01" : y + "-" + pad(q * 3 + 1) + "-01"; return { from, len: dayNum(next) - dayNum(from), label: "Q" + q + " " + y }; }
  if (by === "month") return { from: key + "-01", len: daysInMonth(key), label: monthLabel(key) };
  if (by === "week") return { from: key, len: 7, label: dayLabel(key, false) + " – " + dayLabel(shiftDay(key, 6), false) };
  return { from: key, len: 1, label: dayLabel(key) };
}
export function group(days, by) {
  const out = []; let cur = null;
  const span = (key) => bucketSpan(by, key);
  for (const d of days) {
    const key = bucketKey(by, d.d);
    if (!cur || cur.key !== key) {
      const sp = span(key);
      cur = { key, from: sp.from, to: shiftDay(sp.from, sp.len - 1), len: sp.len, n: 0, v: 0, days: 0, full: 0, open: false, complete: false, c: { n: 0, v: 0 }, label: sp.label };   // c: the complete days only
      out.push(cur);
    }
    cur.n += d.n; cur.v += d.v; cur.days++; if (d.complete) { cur.full++; cur.c.n += d.n; cur.c.v += d.v; } if (d.open) cur.open = true;
  }
  for (const b of out) b.complete = b.full === b.len;
  return out;
}

/** every full hour of the history as a bucket of its own (the current, unfinished hour is not in it) */
export function hourly(hist, dayOf = localDay) {
  if (!hist || hist.h0 == null || !(hist.to > hist.h0)) return [];
  const out = [];
  for (let h = hist.h0; h < hist.to; h++) {
    const i = h - hist.h0, d = dayOf(h * HOUR), hh = new Date(h * HOUR).getHours(), n = hist.n[i] || 0, v = hist.vis[i] || 0;
    out.push({ key: String(h), h, from: d, to: d, len: 1, n, v, days: 1, full: 1, open: false, complete: true, c: { n, v }, label: dayLabel(d) + " " + ((hh % 12) || 12) + (hh < 12 ? " AM" : " PM") });
  }
  return out;
}

/** the rolling average of each bucket: the mean of it and the k - 1 before it, all complete; null elsewhere */
export const ROLL = { hour: 24, day: 7, week: 4, month: 3, quarter: 4, year: 2 };
export function rolling(all, k, m) {
  return all.map((b, i) => {
    if (i < k - 1) return null;
    let s = 0; for (let q = i - k + 1; q <= i; q++) { if (!all[q].complete) return null; s += all[q][m]; }
    return s / k;
  });
}

/** the averages table: totals over the last 24 hours, 7, 30, 90 and 365 days and everything counted, each against the same number of hours right before,
    and the average per hour, day, week, month, quarter and year of each (a unit longer than the window is left out). All of it plain sums of the hours. */
export const WINDOWS = [[24, "24 hours"], [168, "7 days"], [720, "30 days"], [2160, "90 days"], [8760, "365 days"], [0, "All time"]];
export const UNITS = [["hour", 1], ["day", 24], ["week", 168], ["month", 730], ["quarter", 2190], ["year", 8760]];
export function windowTotals(hist, hours) {
  if (!hist || hist.h0 == null || !(hist.to > hist.h0)) return null;
  const total = hist.to - hist.h0, len = hours || total;
  if (len > total) return null;
  const sum = (a, b) => { const o = { n: 0, v: 0 }; for (let h = a; h < b; h++) { o.n += hist.n[h - hist.h0] || 0; o.v += hist.vis[h - hist.h0] || 0; } return o; };
  return { hours: len, from: hist.to - len, cur: sum(hist.to - len, hist.to), prev: hours && total >= 2 * len ? sum(hist.to - 2 * len, hist.to - len) : null };
}
/** the average of a window total per unit; null when the unit is longer than the window */
export const perUnit = (total, windowHours, unitHours) => (windowHours >= unitHours ? total / (windowHours / unitHours) : null);

/** Today at the current pace. The usual day: the hourly shape of the last complete days (the same weekday when there are 3 or more of them, else every day);
    share = the part of a usual day that is over by now; pace = what today has so far / share. Without a quarter of a usual day gone there is no pace.
    metric "v" or "n". Returns { so, hours, share, est, usual, days, basis, today[] (hours of today), shape[] (the usual hour values), curve[] (cumulative share after 0..24 hours) } or null. */
export function pace(hist, metric = "v", dayOf = localDay) {
  if (!hist || hist.h0 == null || !(hist.to > hist.h0)) return null;
  const arr = metric === "n" ? hist.n : hist.vis, at = (h) => arr[h - hist.h0] || 0;
  const today = dayOf(hist.to * HOUR); let start = hist.to;
  while (start - 1 >= hist.h0 && dayOf((start - 1) * HOUR) === today) start--;
  const hours = hist.to - start, todayHours = []; let so = 0;
  for (let h = start; h < hist.to; h++) { todayHours.push(at(h)); so += at(h); }
  const byDay = new Map();
  for (let h = hist.h0; h < start; h++) { const k = dayOf(h * HOUR); if (!byDay.has(k)) byDay.set(k, []); byDay.get(k).push(at(h)); }
  const full = [...byDay.entries()].filter(([, a]) => a.length === 24);   // a stub day, or a day of 23 or 25 hours (clock change), is not a usual day
  const same = full.filter(([k]) => weekday(k) === weekday(today)), basis = same.length >= 3 ? "same weekday" : "every day";
  const use = (basis === "same weekday" ? same.slice(-8) : full.slice(-28)).map(([, a]) => a);
  if (!use.length) return { so, hours, share: null, est: null, usual: null, days: 0, basis, today: todayHours, shape: null, curve: null };
  const shape = new Array(24).fill(0); for (const a of use) a.forEach((x, i) => { shape[i] += x / use.length; });
  const usual = shape.reduce((p, q) => p + q, 0), curve = [0]; for (let i = 0; i < 24; i++) curve.push(curve[i] + (usual > 0 ? shape[i] / usual : 0));
  const share = usual > 0 ? curve[Math.min(24, hours)] : null;
  return { so, hours, share, est: share != null && share >= 0.25 ? so / share : null, usual, days: use.length, basis, today: todayHours, shape, curve };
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
   Deliberately simple, so that every number can be checked by hand. A damped trend (Holt's method with Gardner and McKenzie's damping), so that growth
   goes on and then levels off, instead of dropping back toward an average that trails the climb:
     weekdays  from 28 complete days on, each weekday's usual share of its week (before that every weekday counts the same)
     level     where the site stands now, found day by day over the last 56 complete days (each divided by its weekday's share): the newest day counts most
               (a half while the site is under 28 days old, 30% after)
     trend     visits added a day, smoothed the same way from the level's change; held between -8% and +15% of the level a day
     ahead     day d = level + trend x (0.9 + 0.9^2 + ... + 0.9^d): each day adds 90% of what the one before added, so a rise goes on and flattens out at
               about 9 x the trend above the level (a fall the same way), then x the weekday's share
     range     Low and High: 0.35 and 1.65 times the trend (the other way round for a fall), and the level times e^(+-spread), the spread being
               5 points a week, each week's share 10% smaller than the one before
   Nothing here knows about seasons, news or Google updates: the range is the honest part. */
export const MODEL = { alpha: 0.5, beta: 0.3, alphaLate: 0.3, betaLate: 0.1, phi: 0.9, trendUp: 0.15, trendDown: -0.08, lowShare: 0.35, highShare: 1.65, spread: 0.05, spreadEarly: 0.05, fade: 0.9, minDays: 7, trendDays: 14, seasonDays: 28, window: 56 };
const clamp = (x, a, b) => Math.max(a, Math.min(b, x));

/** vals: the complete days in order, the last one being day `lastKey`. Returns null with fewer than 7 days.
    { lo, mid, hi: a number a day from the day after lastKey; level, trend (a day, now), gObs (the last 7 days against the 7 before; null under 14 days),
      g (the first week's rate the trend gives), spread, seasonal, f, n, lastKey } */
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
  const late = n >= MODEL.seasonDays, a = late ? MODEL.alphaLate : MODEL.alpha, b = late ? MODEL.betaLate : MODEL.beta, phi = MODEL.phi;
  const start = Math.max(0, n - MODEL.window), z = (i) => vals[i] / f[wd(i)], k0 = Math.min(3, n - 1 - start);
  let level = z(start), trend = k0 > 0 ? (z(start + k0) - z(start)) / k0 : 0;
  for (let i = start + 1; i < n; i++) { const was = level; level = a * z(i) + (1 - a) * (was + phi * trend); trend = b * (level - was) + (1 - b) * phi * trend; }
  trend = clamp(trend, MODEL.trendDown * level, MODEL.trendUp * level);
  let gObs = null;
  if (n >= MODEL.trendDays) { let s1 = 0, s0 = 0; for (let i = n - 7; i < n; i++) s1 += vals[i]; for (let i = n - 14; i < n - 7; i++) s0 += vals[i]; if (s0 > 0) gObs = s1 / s0 - 1; }
  const spread = late ? MODEL.spread : MODEL.spreadEarly, g = level > 0 ? 7 * trend / level : 0;
  const run = (share, sign) => {
    const out = new Array(horizon); let gain = 0, p = 1;
    for (let d = 1; d <= horizon; d++) {
      p *= phi; gain += p;
      const weeks = (1 - Math.pow(MODEL.fade, d / 7)) / (1 - MODEL.fade);   // the weekly spread, each week's share 10% smaller
      out[d - 1] = Math.max(0, level + trend * share * gain) * Math.exp(sign * spread * weeks) * f[(wLast + d) % 7];
    }
    return out;
  };
  const rising = trend >= 0;
  return { lo: run(rising ? MODEL.lowShare : MODEL.highShare, -1), mid: run(1, 0), hi: run(rising ? MODEL.highShare : MODEL.lowShare, 1), level, trend, gObs, g, spread, seasonal, f, n, lastKey };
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

/* ---------- Pacific time (America/Los_Angeles) without Intl, by the US rule in force since 2007:
   daylight time from the second Sunday of March, 10:00 UTC, to the first Sunday of November, 9:00 UTC. Hours are counted since 1970, UTC. ---------- */
const PT_T = (() => { const t = []; for (let y = 2015; y <= 2060; y++) { const mar1 = new Date(Date.UTC(y, 2, 1)).getUTCDay(), nov1 = new Date(Date.UTC(y, 10, 1)).getUTCDay(); t.push(Date.UTC(y, 2, 1 + ((7 - mar1) % 7) + 7, 10) / HOUR, Date.UTC(y, 10, 1 + ((7 - nov1) % 7), 9) / HOUR); } return t; })();
let ptLo = 0, ptHi = 0, ptOff = -8;
/** Pacific time minus UTC at hour h, in hours: -8 (standard) or -7 (daylight) */
export function ptOffH(h) {
  if (h >= ptLo && h < ptHi) return ptOff;
  let k = 0; while (k < PT_T.length && PT_T[k] <= h) k++;
  ptLo = k ? PT_T[k - 1] : -Infinity; ptHi = k < PT_T.length ? PT_T[k] : Infinity; ptOff = k % 2 ? -7 : -8;
  return ptOff;
}
export const ptDayNum = (h) => Math.floor((h + ptOffH(h)) / 24);                                   // the Pacific day of hour h, as days since 1970
export const ptHourOf = (h) => { const x = h + ptOffH(h); return x - 24 * Math.floor(x / 24); };   // its hour of the day, 0 to 23
export const ptDay = (ms) => dayKey(ptDayNum(Math.floor(ms / HOUR)));
/** the hour at which the Pacific day `key` begins */
export function ptMidnightH(key) { const b = dayNum(key) * 24; return ptOffH(b + 8) === -8 ? b + 8 : b + 7; }
export const hourText = (h) => ((h % 12) || 12) + (h < 12 ? " AM" : " PM");

/* ---------- the engine of the Stats tab: every number on it for any span of hours ----------
   Two ways to cut time:
     calendar   Pacific hours, days, weeks (Sunday to Saturday), months, quarters and years; the one that holds now is open ("so far")
     rolling    blocks that end now: the last hour, 24 hours, 7, 30, 90 and 365 days, and the same lengths before and after; none is open
   For a bucket [a, e) of hours and a metric ("v" visits, "n" page views), four() gives the four numbers:
     actual     the hours counted (an open bucket: so far)
     pred       what the forecast model said going in: made from the full days before the bucket's first day, spread over the hours by the usual
                hour-of-day shares. predNow = its part up to now (an open bucket), which is what `diff` compares the actual with.
                Page views = visits x pages per visit. An open bucket that began before 7 full days were counted has no going-in forecast:
                then pred = so far + the model for the rest (est: true), and there is no diff.
     pace       the bucket at the current pace. The pace is a rate per day set by the window: "today" = today so far / the part of a usual day
                that is over (pace()); 24, 168, 720, 2160 = the last so many hours. An open bucket: so far + the rate for the hours left;
                any other: the rate x its length.
   and the comparisons, an open bucket always against the same part of the other one ("by now"):
     prev       the bucket right before          back   BACK buckets before (the same hour a day before, the same weekday a week before, ...)
     avg        the mean of the ROLL buckets before
   forward() is what lies ahead, per day, on one of three bases:
     model      the forecast (today moved toward its pace as the day goes, as before), with its low to high range
     pace       every day at the current pace
     trend      a straight line: the window's average a day, changing every window by what it changed against the window before */
export const UNIT_H = { hour: 1, day: 24, week: 168, month: 720, quarter: 2160, year: 8760 };
export const BACK = { hour: 24, day: 7, week: 4, month: 12, quarter: 4, year: 0 };
const REL = { hour: ["hour", (k) => k + " h"], day: ["24 h", (k) => k + " d"], week: ["7 d", (k) => k + " w"], month: ["30 d", (k) => 30 * k + " d"], quarter: ["90 d", (k) => 90 * k + " d"], year: ["365 d", (k) => k + " y"] };
/** the name of the rolling block k steps from now: -1 the last one, 0 the next one */
export const relLabel = (unit, k) => (k === -1 ? "Last " + REL[unit][0] : k === 0 ? "Next " + REL[unit][0] : k < 0 ? REL[unit][1](-k - 1) + " ago" : "+" + REL[unit][1](k));
const FLAT = new Array(24).fill(1 / 24), HORIZON = 400;

export function calc(hist, opts = {}) {
  const h0 = hist.h0, to = hist.to, N = to - h0;
  const P = { n: new Float64Array(N + 1), v: new Float64Array(N + 1) };
  for (let i = 0; i < N; i++) { P.n[i + 1] = P.n[i] + (hist.n[i] || 0); P.v[i + 1] = P.v[i] + (hist.vis[i] || 0); }
  /** the hours counted in [a, e) */
  const sum = (m, a, e) => { a = Math.max(a, h0); e = Math.min(e, to); return e > a ? P[m][e - h0] - P[m][a - h0] : 0; };
  const days = daily(hist, ptDay), full = days.filter((d) => d.complete), fullNum0 = full.length ? dayNum(full[0].d) : 0, vals = full.map((d) => d.v);
  const todayNum = ptDayNum(to), today = dayKey(todayNum), todayH = ptMidnightH(today);
  const pc = { v: pace(hist, "v", ptDay), n: pace(hist, "n", ptDay) };
  const sh = {}, gone = {};
  for (const m of ["v", "n"]) {
    const p = pc[m];
    sh[m] = p && p.shape && p.usual > 0 ? p.shape.map((x) => x / p.usual) : FLAT;
    gone[m] = p && p.share != null ? p.share : Math.min(1, (to - todayH) / 24);
  }
  // opts.fixKey: the Pacific day from which page views are one per page load. Before it they were counted differently (map moves too), so a prediction
  // of page views for those hours uses the ratio the old hours really had (oldK), not the pages per visit of today.
  const fixH = opts.fixKey ? ptMidnightH(opts.fixKey) : -Infinity, oldV = sum("v", h0, fixH), oldK = oldV > 0 ? sum("n", h0, fixH) / oldV : null;
  const kOf = (m, h, ppv) => (m === "v" ? 1 : h < fixH && oldK != null ? oldK : ppv);
  const hourLabel = (h) => dayLabel(dayKey(ptDayNum(h))) + " " + hourText(ptHourOf(h));
  const spanText = (a, e) => (e - a === 1 ? hourLabel(a) : e - a <= 24 && ptDayNum(a) === ptDayNum(e - 1) && ptHourOf(a) === 0 ? dayLabel(dayKey(ptDayNum(a))) : hourLabel(a) + " – " + hourLabel(e));

  /* buckets */
  function cal(unit, h) {
    if (unit === "hour") return { a: h, e: h + 1, label: hourLabel(h) };
    const sp = bucketSpan(unit, bucketKey(unit, dayKey(ptDayNum(h))));
    return { a: ptMidnightH(sp.from), e: ptMidnightH(shiftDay(sp.from, sp.len)), label: sp.label };
  }
  function roll(unit, h) { const L = UNIT_H[unit], k = Math.floor((h - to) / L); return { a: to + k * L, e: to + (k + 1) * L, label: relLabel(unit, k) }; }
  /** the bucket that holds hour h */
  const at = (rolling, unit, h) => (rolling ? roll : cal)(unit, h);
  /** every bucket that touches [a, e), oldest first */
  const list = (rolling, unit, a, e) => { const out = []; for (let b = at(rolling, unit, a); b.a < e; b = at(rolling, unit, b.e)) out.push(b); return out; };
  /** the bucket k steps before b */
  const before = (rolling, unit, b, k = 1) => { let x = b; for (let i = 0; i < k; i++) x = at(rolling, unit, x.a - 1); return x; };
  /** "open": holds now (calendar only); "future": begins now or later; "part": began before counting did; else "" */
  const state = (b) => (b.a >= to ? "future" : b.e > to ? "open" : b.a < h0 ? "part" : "");

  /* the pace */
  const rate = (m, win) => (win === "today" ? (pc[m] ? pc[m].est : null) : to - win >= h0 ? sum(m, to - win, to) / (win / 24) : null);
  const restShare = (m, x, e) => { let s = 0; for (let h = x; h < e; h++) s += sh[m][ptHourOf(h)]; return s; };

  /* the model, going in */
  const fcMemo = new Map();
  const fcAt = (count) => { if (!fcMemo.has(count)) fcMemo.set(count, forecast(vals.slice(0, count), full[count - 1].d, HORIZON)); return fcMemo.get(count); };
  /** what the model expected for [a, e), made from the full days before the day of hour a; null without 7 of them or past its horizon */
  function predict(a, e, m = "v", ppv = 1) {
    const count = Math.max(0, Math.min(full.length, ptDayNum(a) - fullNum0));
    if (count < MODEL.minDays) return null;
    const fc = fcAt(count), base = fullNum0 + count; let s = 0;
    for (let h = a; h < e; h++) { const di = ptDayNum(h) - base; if (di >= HORIZON) return null; s += fc.mid[di] * sh.v[ptHourOf(h)] * kOf(m, h, ppv); }
    return s;
  }

  /* what lies ahead */
  const fwMemo = new Map();
  function forward(m, basis, win, ppv) {
    const id = m + basis + win + (m === "n" && basis === "model" ? ppv : "");
    if (fwMemo.has(id)) return fwMemo.get(id);
    const so = sum(m, todayH, to), g = gone[m]; let out = null;
    if (basis === "model") {
      if (full.length >= MODEL.minDays) {
        const fc = fcAt(full.length), off = todayNum - (fullNum0 + full.length), p = pc.v, soV = sum("v", todayH, to);   // off: 0 unless a day is missing
        const mid0 = fc.mid[off], gap = p && p.est != null ? Math.max(soV, mid0 + (p.est - mid0) * Math.min(1, p.share)) - mid0 : 0;
        // today's whole-day estimate is one more day for the model: the days after it start from the level it moves to (the gap does not fade back to a trailing average)
        const fc2 = off === 0 && p && p.est != null ? forecast([...vals, mid0 + gap], today, HORIZON) : null;
        const adj = (arr, nxt) => arr.slice(off).map((x, d) => Math.max(d === 0 ? soV : 0, fc2 ? (d === 0 ? x + gap : nxt[d - 1]) : x + gap * Math.pow(0.9, d)) * kOf(m, todayH + d * 24 + 12, ppv));
        const lo = adj(fc.lo, fc2 && fc2.lo), mid = adj(fc.mid, fc2 && fc2.mid), hi = adj(fc.hi, fc2 && fc2.hi);
        out = { basis, today: { lo: lo[0], mid: mid[0], hi: hi[0] }, next: { lo: lo.slice(1), mid: mid.slice(1), hi: hi.slice(1) }, fc, base0: mid0 * kOf(m, todayH + 12, ppv), pace: p };
      }
    } else {
      const W = win === "today" ? 24 : win, r = basis === "pace" ? (rate(m, win) ?? rate(m, 24)) : rate(m, W);
      if (r != null) {
        const before_ = basis === "trend" && to - 2 * W >= h0 ? sum(m, to - 2 * W, to - W) / (W / 24) : null, step = before_ == null ? 0 : r - before_;   // the change from one window to the next
        const lvl = (d) => (basis === "trend" ? Math.max(0, r + step * (0.5 + d / (W / 24))) : r);   // the window's average sits half a window back
        const t = so + (1 - g) * lvl(0), nx = Array.from({ length: HORIZON }, (_, j) => lvl(j + 1));
        out = { basis, today: { lo: t, mid: t, hi: t }, next: { lo: nx, mid: nx, hi: nx }, rate: r, before: before_, step, W };
      }
    }
    fwMemo.set(id, out); return out;
  }
  /** the hours [x, e) ahead (x >= now) of a forward(): { lo, mid, hi }, or null past the horizon */
  function ahead(F, m, x, e) {
    if (!F) return null;
    const so = sum(m, todayH, to), g = gone[m], o = { lo: 0, mid: 0, hi: 0 };
    for (let h = Math.max(x, to); h < e; h++) {
      const di = ptDayNum(h) - todayNum, w = sh[m][ptHourOf(h)];
      if (di > HORIZON - 1) return null;
      for (const k of ["lo", "mid", "hi"]) o[k] += di === 0 ? (g < 1 ? Math.max(0, F.today[k] - so) * w / (1 - g) : 0) : F.next[k][di - 1] * w;
    }
    return o;
  }
  /** a forward() as one number per Pacific day, today (whole) first */
  const perDay = (F, key, n) => (F ? [F.today[key], ...F.next[key].slice(0, n - 1)] : null);

  /* the four numbers and the comparisons of a bucket */
  function four(rolling, unit, b, m, win, ppv) {
    const st = state(b), open = st === "open", end = Math.min(b.e, to), el_ = end - b.a;
    const o = { state: st, actual: sum(m, b.a, end), pred: null, predNow: null, est: false, diff: null, pace: null, prev: null, dPrev: null, back: null, dBack: null, avg: null, dAvg: null };
    if (st === "future") return o;
    const pv = st === "part" ? null : predict(b.a, b.e, m, ppv);
    if (pv != null) { o.pred = pv; o.predNow = open ? predict(b.a, to, m, ppv) : pv; o.diff = delta(o.actual, o.predNow); }
    else if (open) { const rest = ahead(forward(m, "model", win, ppv), m, to, b.e); if (rest) { o.pred = o.actual + rest.mid; o.est = true; } }
    const r = unit === "all" ? null : rate(m, rolling && win === "today" ? 24 : win);
    if (r != null) o.pace = open ? o.actual + r * restShare(m, to, b.e) : r * (b.e - b.a) / 24;
    if (unit === "all" || st === "part") return o;
    const part = (x) => (x.a >= h0 ? sum(m, x.a, Math.min(x.e, x.a + el_)) : null);
    const p1 = before(rolling, unit, b); o.prev = part(p1); o.dPrev = delta(o.actual, o.prev); o.prevLabel = p1.label;
    if (BACK[unit]) { const pb = before(rolling, unit, b, BACK[unit]); o.back = part(pb); o.dBack = delta(o.actual, o.back); o.backLabel = pb.label; }
    let x = b, s = 0, c = 0; for (; c < ROLL[unit]; c++) { x = before(rolling, unit, x); const q = part(x); if (q == null) break; s += q; }
    if (c === ROLL[unit]) { o.avg = s / c; o.dAvg = delta(o.actual, o.avg); }
    return o;
  }
  /** the rolling average at a bucket: the mean of it and the ROLL - 1 before, all of them over and counted from their first hour; else null */
  function rollAvg(rolling, unit, b, m) {
    if (b.e > to) return null;
    let x = b, s = 0; const k = ROLL[unit];
    for (let i = 0; i < k; i++) { if (x.a < h0) return null; s += sum(m, x.a, x.e); if (i < k - 1) x = before(rolling, unit, x); }
    return s / k;
  }
  return { h0, to, days, full, today, todayH, pc, sh, gone, oldK, sum, at, list, before, state, rate, restShare, predict, forward, ahead, perDay, four, rollAvg, spanText, hourLabel };
}

/* ---------- the newest hour by the minute (the Stats tab's Hour range) ----------
   min = { res, s0, n[], vis[], to }: slots of `res` minutes (1, 5 or 15) counted from 1970; the slots [s0, to) are over, the one that holds now is
   left out (as the running hour is in the hourly history). C = calc(hist) gives what minutes cannot: the model's number for an hour (spread evenly
   over its slots), the pace, the same hour yesterday and the 24-hour average.
     range(rolling)   calendar: the Pacific hour that holds now (open); rolling: the 60 minutes that end now
     four(...)        the four numbers of that range, as calc().four gives them
     bars(...)        one bar per slot, in the shape the chart draws (calendar: the slots still to come are forecast bars) */
export function minuteCalc(min, C) {
  const res = min.res || 1, sph = 60 / res, s0 = min.s0, to = min.to, AVG = res === 1 ? 10 : sph;
  const arr = (m) => (m === "n" ? min.n : min.vis) || [];
  const has = (s) => s >= s0 && s < to;
  const val = (m, s) => (has(s) ? arr(m)[s - s0] || 0 : 0);
  const sum = (m, x, y) => { let t = 0; for (let s = Math.max(x, s0), e = Math.min(y, to); s < e; s++) t += arr(m)[s - s0] || 0; return t; };
  const hourOf = (s) => Math.floor(s / sph);
  const memo = new Map();
  const hourPred = (m, H, ppv) => { const k = m + "|" + H + "|" + ppv; if (!memo.has(k)) memo.set(k, C.predict(H, H + 1, m, ppv)); return memo.get(k); };
  const pred = (m, x, y, ppv) => { let t = 0; for (let s = x; s < y; s++) { const p = hourPred(m, hourOf(s), ppv); if (p == null) return null; t += p / sph; } return t; };
  const hourly = (m, x, y, shift) => { let t = 0; for (let s = x; s < y; s++) { const H = hourOf(s) - shift; if (H < C.h0 || H >= C.to) return null; t += C.sum(m, H, H + 1) / sph; } return t; };
  /* what one slot holds at the current pace. shaped: by the usual share of its hour of the day (what is left of a running hour); else an even day */
  const paceSlot = (m, s, win, shaped) => { const r = C.rate(m, win); return r == null ? null : shaped ? r * C.restShare(m, hourOf(s), hourOf(s) + 1) / sph : r / 24 / sph; };
  const clock = (s) => { const H = hourOf(s), mm = (s - H * sph) * res; return hourText(ptHourOf(H)).replace(" ", ":" + String(mm).padStart(2, "0") + " "); };
  const label = (rolling, s) => (rolling ? (to - s) * res + " min ago" : clock(s));
  const range = (rolling) => { const a = rolling ? to - sph : hourOf(to) * sph; return { a, e: a + sph, label: rolling ? "Last 60 minutes" : "This hour" }; };
  function four(rolling, m, win, ppv) {
    const b = range(rolling), open = b.e > to, x = Math.min(b.e, to), len = x - b.a, w = rolling && win === "today" ? 24 : win;
    const o = { state: open ? "open" : "", actual: sum(m, b.a, x), pred: pred(m, b.a, b.e, ppv), predNow: null, est: false, diff: null, pace: null, prev: null, dPrev: null, back: null, dBack: null, avg: null, dAvg: null };
    if (o.pred != null) { o.predNow = open ? pred(m, b.a, x, ppv) : o.pred; o.diff = delta(o.actual, o.predNow); }
    const r = C.rate(m, w);
    if (r != null) { if (open) { let p = o.actual; for (let s = x; s < b.e; s++) p += paceSlot(m, s, w, true); o.pace = p; } else o.pace = r / 24; }
    if (has(b.a - sph)) { o.prev = sum(m, b.a - sph, b.a - sph + len); o.dPrev = delta(o.actual, o.prev); o.prevLabel = rolling ? "The 60 minutes before" : "The hour before"; }
    const bk = len ? hourly(m, b.a, x, 24) : null;
    if (bk != null) { o.back = bk; o.dBack = delta(o.actual, bk); o.backLabel = rolling ? "The same minutes a day earlier (from hours)" : "The same hour yesterday (from its whole hour)"; }
    const H0 = hourOf(b.a);
    if (len && H0 - 24 >= C.h0 && H0 <= C.to) { o.avg = C.sum(m, H0 - 24, H0) / 24 * len / sph; o.dAvg = delta(o.actual, o.avg); }
    return o;
  }
  function bars(rolling, m, win, ppv, basis, compare) {
    const b = range(rolling), w = rolling && win === "today" ? 24 : win, out = [];
    for (let s = b.a; s < b.e; s++) {
      const bk = { a: s, e: s + 1, label: label(rolling, s) }, hasP = compare && has(s - sph), p = hasP ? val(m, s - sph) : null, pLabel = hasP ? label(rolling, s - sph) : null;
      const hp = hourPred(m, hourOf(s), ppv), pr = hp != null ? hp / sph : null;
      if (s >= to) { const mid = basis === "model" ? pr : paceSlot(m, s, w, true); out.push({ b: bk, st: "future", live: s === to, fut: mid != null ? { lo: mid, mid, hi: mid } : null, p, pLabel }); continue; }
      const actual = val(m, s);
      const f = { state: "", actual, pred: pr, predNow: pr, est: false, diff: pr != null ? delta(actual, pr) : null, pace: paceSlot(m, s, w, false), prev: null, dPrev: null, back: null, dBack: null, avg: null, dAvg: null };
      if (has(s - 1)) { f.prev = val(m, s - 1); f.dPrev = delta(actual, f.prev); f.prevLabel = label(rolling, s - 1); }
      if (has(s - AVG)) { f.avg = sum(m, s - AVG, s) / AVG; f.dAvg = delta(actual, f.avg); }
      out.push({ b: bk, st: "", f, roll: has(s - AVG + 1) ? sum(m, s - AVG + 1, s + 1) / AVG : null, v: val("v", s), n: val("n", s), p, pLabel });
    }
    return out;
  }
  return { res, sph, s0, to, avgN: AVG, sum, range, four, bars, label, clock };
}
