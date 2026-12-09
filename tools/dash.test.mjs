// Tests of public/owner/dash-lib.js (the Stats tab's arithmetic): node tools/dash.test.mjs
import * as D from "../public/owner/dash-lib.js";
let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok:   " : "FAIL: ") + what); if (!ok) failed++; };
const near = (a, b, e = 1e-9) => Math.abs(a - b) <= e;

// a history in UTC days: starts 2026-11-30 23:00 (a stub day of one hour), then whole days, and ends 5 hours into the last day
const h0 = Date.UTC(2026, 10, 30, 23) / D.HOUR, fullDays = 30, to = h0 + 1 + fullDays * 24 + 5;
const n = [], vis = [];
for (let h = h0; h < to; h++) { const day = Math.floor((h - h0 - 1) / 24); vis.push(h === h0 ? 10 : 10 + day); n.push(h === h0 ? 20 : 2 * (10 + day)); }
const hist = { h0, n, vis, to };
const days = D.daily(hist, D.utcDay);
check(days.length === fullDays + 2, "one row per calendar day, none left out");
check(days[0].stub && !days[0].complete && days[0].hours === 1 && days[0].v === 10, "the first day is a stub when counting began partway through it");
check(days[1].complete && days[1].hours === 24 && days[1].v === 240 && days[1].n === 480, "a full day is the sum of its 24 hours");
const last = days[days.length - 1];
check(last.open && !last.complete && last.hours === 5, "the current day is open");
check(days.reduce((s, d) => s + d.v, 0) === vis.reduce((a, b) => a + b, 0), "the days add up to the hours");

const sf = D.soFar(hist, D.utcDay);
check(sf.hours === 5 && sf.today.v === 5 * (10 + fullDays) && sf.yesterday.v === 5 * (10 + fullDays - 1), "today so far against the same hours of yesterday");
const one = D.soFar({ h0, n: n.slice(0, 4), vis: vis.slice(0, 4), to: h0 + 4 }, D.utcDay);
check(one.yesterday === null, "no comparison with a yesterday that is only a stub");

const s = D.summary(days, "v");
check(s.fullDays === fullDays && s.d.yesterday === 24 * (10 + fullDays - 1) && s.d.dayBefore === 24 * (10 + fullDays - 2), "yesterday and the day before are complete days");
check(s.d.weekAgo === 24 * (10 + fullDays - 8), "the same weekday a week earlier");
const sum7 = (endDay) => { let t = 0; for (let d = endDay - 6; d <= endDay; d++) t += 24 * (10 + d); return t; };
check(s.w7.cur === sum7(fullDays - 1) && s.w7.prev === sum7(fullDays - 8), "the last 7 full days and the 7 before");
check(s.w28.cur != null && s.w28.prev === null, "no change shown when the period before is not fully counted");
check(D.summary(days.slice(0, 5), "v").w7.cur === null, "no 7-day total before 7 full days");

check(D.delta(120, 100).pct === 0.2 && D.pctText(D.delta(120, 100)) === "+20%" && D.pctText(D.delta(95, 100)) === "−5.0%", "change in percent");
check(D.pctText(D.delta(305, 10)) === "30.5×" && D.pctText(D.delta(99, 10)) === "+890%", "ten times and more is shown as a multiple");
check(D.delta(5, 0).pct === null && D.pctText(D.delta(5, 0)) === "new" && D.delta(5, null) === null, "no percent against zero or nothing");

const weeks = D.group(days, "week"), months = D.group(days, "month");
check(weeks.every((w) => D.weekday(w.from) === 0 && w.len === 7), "weeks run Sunday to Saturday");
check(weeks.reduce((t, w) => t + w.v, 0) === days.reduce((t, d) => t + d.v, 0), "the weeks add up to the days");
check(!weeks[0].complete && weeks[1].complete && !weeks[weeks.length - 1].complete, "a week is complete only with 7 complete days");
check(months[0].key === "2026-11" && !months[0].complete && months[1].key === "2026-12" && months[1].len === 31, "months are calendar months");
check(months[1].c.v === days.filter((d) => d.complete && d.d.startsWith("2026-12")).reduce((t, d) => t + d.v, 0), "a bucket knows the sum of its complete days");

// forecast: flat history -> flat forecast, range around it; growth is held to the cap; a fall is followed
const flat = new Array(30).fill(100), f = D.forecast(flat, "2026-12-30", 365);
check(near(f.level, 100) && f.g === 0 && f.mid.every((x) => near(x, 100, 1e-6)), "a flat history gives a flat expected line at its level");
check(f.lo[364] < 100 && f.hi[364] > 100 && f.lo[364] > 40 && f.hi[364] < 250, "low and high spread around it and level off");
check(D.forecast(flat.slice(0, 6), "2026-12-06") === null, "no forecast before 7 full days");
const up = Array.from({ length: 21 }, (_, i) => 100 * Math.pow(1.5, i / 7)), fu = D.forecast(up, "2026-12-21", 28);
check(fu.gObs > 0.49 && fu.gObs < 0.51 && fu.g === D.MODEL.capUp, "measured growth of 50% a week is held to the cap");
const down = Array.from({ length: 21 }, (_, i) => 100 * Math.pow(0.9, i / 7)), fd = D.forecast(down, "2026-12-21", 28);
check(fd.g < -0.09 && fd.g > -0.11 && fd.mid[27] < fd.level, "a fall is followed");
check(D.forecast(flat.slice(0, 10), "2026-12-10").gObs === null, "no growth measured before 14 full days");
// weekday shares: Saturdays and Sundays at half
const wk = Array.from({ length: 28 }, (_, i) => { const w = (D.weekday("2026-12-01") + i) % 7; return w === 0 || w === 6 ? 50 : 100; }), fw = D.forecast(wk, D.shiftDay("2026-12-01", 27), 14);
check(fw.seasonal && fw.mid.every((x, i) => { const w = D.weekday(D.shiftDay("2026-12-01", 28 + i)); return near(x, w === 0 || w === 6 ? 50 : 100, 2.5); }), "weekday shares are kept in the forecast");
const bt = D.backtest(flat.concat(flat), "2027-01-29", 7);
check(bt && near(bt.median, 0, 1e-6) && bt.count >= 5, "a flat history backtests with no error");
check(D.backtest(flat.slice(0, 20), "2026-12-20") === null, "no backtest without enough history");
check(D.pagesPerVisit(days, days[5].d).days === fullDays - 4 && near(D.pagesPerVisit(days, days[5].d).value, 2), "pages per visit from the complete days after a date");
check(D.pagesPerVisit(days, days[days.length - 3].d) === null, "pages per visit needs 3 full days");
check(D.csv([["a", "b"], ["x,y", 'q"r']]) === 'a,b\r\n"x,y","q""r"\r\n', "CSV quoting");

// hours, quarters and years
const hq0 = Date.UTC(2026, 8, 1) / D.HOUR, hq1 = Date.UTC(2027, 0, 5) / D.HOUR, hqN = [], hqV = [];
for (let h = hq0; h < hq1; h++) { hqN.push(2); hqV.push(1); }
const hq = { h0: hq0, to: hq1, n: hqN, vis: hqV }, hqDays = D.daily(hq, D.utcDay);
const qs = D.group(hqDays, "quarter"), ys = D.group(hqDays, "year");
check(qs.map((q) => q.key).join() === "2026-Q3,2026-Q4,2027-Q1" && qs[1].len === 92 && qs[1].from === "2026-10-01" && qs[1].to === "2026-12-31", "quarters are calendar quarters");
check(qs[1].complete && qs[1].v === 92 * 24 && !qs[0].complete && !qs[2].complete && qs[1].label === "Q4 2026", "a quarter is complete with all its days; Q3 starts before the data");
check(ys.map((y) => y.key).join() === "2026,2027" && ys[0].len === 365 && !ys[0].complete && ys[0].label === "2026", "years are calendar years");
check(ys.reduce((t, y) => t + y.v, 0) === hqV.length && qs.reduce((t, q) => t + q.n, 0) === hqN.length * 2, "quarters and years add up to the hours");
const hrs = D.hourly(hq);
check(hrs.length === hq1 - hq0 && hrs.every((b) => b.complete && b.v === 1 && b.n === 2) && hrs[0].h === hq0, "an hour bucket for every full hour");
const rl = D.rolling([1, 2, 3, 4, 5].map((x) => ({ v: x, complete: true })).concat([{ v: 9, complete: false }]), 3, "v");
check(rl[0] === null && rl[1] === null && rl[2] === 2 && rl[4] === 4 && rl[5] === null, "rolling average: mean of the last k complete buckets, none through an open one");

// averages over windows
const wt = D.windowTotals(hist, 24), wa = D.windowTotals(hist, 0), wb = D.windowTotals(hist, 24 * 30);
check(wt.cur.v === vis.slice(-24).reduce((a, b) => a + b, 0) && wt.prev.v === vis.slice(-48, -24).reduce((a, b) => a + b, 0), "a 24-hour window and the 24 hours before");
check(wa.cur.v === vis.reduce((a, b) => a + b, 0) && wa.prev === null && wa.hours === n.length, "all time has no earlier period");
check(D.windowTotals(hist, 24 * 90) === null && wb.hours === 720, "a window longer than the history is not shown");
check(D.perUnit(720, 720, 24) === 24 && D.perUnit(720, 720, 168) === 720 / (720 / 168) && D.perUnit(100, 24, 168) === null && D.perUnit(720, 720, 720) === 720, "average per unit; none when the unit is longer than the window");

// today at the current pace: ten days that are busy in their first 12 hours, a today with 6 busy hours so far
const p0 = Date.UTC(2026, 11, 1) / D.HOUR, pn = [], pv = [];
for (let d = 0; d < 10; d++) for (let i = 0; i < 24; i++) { pv.push(i < 12 ? 10 : 0); pn.push(i < 12 ? 20 : 0); }
for (let i = 0; i < 6; i++) { pv.push(20); pn.push(40); }
const ph = { h0: p0, to: p0 + 10 * 24 + 6, n: pn, vis: pv }, pc = D.pace(ph, "v", D.utcDay);
check(pc.hours === 6 && pc.so === 120 && pc.days === 10 && pc.basis === "every day" && near(pc.usual, 120), "pace: today so far, 10 usual days of 120");
check(near(pc.share, 0.5) && near(pc.est, 240), "pace: half a usual day is over, so the day is 240 at this pace");
check(near(D.pace(ph, "n", D.utcDay).est, 480) && pc.curve.length === 25 && near(pc.curve[24], 1) && pc.shape[0] === 10, "pace: page views and the shape of a usual day");
check(D.pace({ ...ph, to: p0 + 10 * 24 + 2, n: pn.slice(0, -4), vis: pv.slice(0, -4) }, "v", D.utcDay).est === null, "pace: not before a quarter of a usual day is over");
check(D.pace({ h0: p0, to: p0 + 5, n: pn.slice(0, 5), vis: pv.slice(0, 5) }, "v", D.utcDay).est === null, "pace: not without a full usual day");
const wkh = D.pace({ h0: p0, to: p0 + 30 * 24 + 6, n: [], vis: new Array(30 * 24 + 6).fill(1) }, "v", D.utcDay);
check(wkh.basis === "same weekday" && wkh.days === 4, "pace: the same weekday when there are 3 or more of them");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
