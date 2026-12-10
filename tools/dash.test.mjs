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
check(fu.gObs > 0.49 && fu.gObs < 0.51 && fu.trend > 0 && fu.trend <= D.MODEL.trendUp * fu.level + 1e-9 && fu.mid[0] > fu.level, "measured growth of 50% a week goes on, with the trend held to the cap");
check(fu.mid[27] - fu.mid[26] < fu.mid[1] - fu.mid[0] && fu.mid[27] > fu.mid[0], "a rise goes on but each day adds less: it levels off");
// a young site (8 full days) that climbed fast: the line keeps climbing and flattens, never dives back below where it stands
const young = [14, 34, 46, 86, 190, 336, 320, 300], fy = D.forecast(young, "2026-12-08", 60);
check(fy.mid[0] > 300 && fy.mid.every((x, i) => i === 0 || x >= fy.mid[i - 1] - 1e-9), "after a steep climb the expected line does not fall");
check(fy.mid[59] - fy.mid[44] < (fy.mid[14] - fy.mid[0]) / 5 && fy.mid[59] < 3 * young[7] && fy.lo[59] < fy.mid[59] && fy.hi[59] > fy.mid[59], "... it flattens out, inside a range");
const down = Array.from({ length: 21 }, (_, i) => 100 * Math.pow(0.9, i / 7)), fd = D.forecast(down, "2026-12-21", 28);
check(fd.gObs < -0.09 && fd.gObs > -0.11 && fd.trend < 0 && fd.mid[27] < fd.level && fd.mid[27] > 0 && fd.mid[27] - fd.mid[26] > fd.mid[1] - fd.mid[0], "a fall is followed, and slows");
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


// ---------- Pacific time and the engine (calc) ----------
check(D.ptDay(Date.UTC(2026, 11, 9, 7, 59)) === "2026-12-08" && D.ptDay(Date.UTC(2026, 11, 9, 8)) === "2026-12-09", "a Pacific day begins at 08:00 UTC in winter");
check(D.ptDay(Date.UTC(2026, 6, 4, 6, 59)) === "2026-07-03" && D.ptDay(Date.UTC(2026, 6, 4, 7)) === "2026-07-04", "and at 07:00 UTC in summer");
check(D.ptMidnightH("2026-11-01") * D.HOUR === Date.UTC(2026, 10, 1, 7) && D.ptMidnightH("2026-11-02") - D.ptMidnightH("2026-11-01") === 25, "the day the clocks go back has 25 hours");
check(D.ptMidnightH("2026-03-09") - D.ptMidnightH("2026-03-08") === 23, "the day they go forward has 23");
{
  // 5 hours of a stub day, 28 full Pacific days at 10 visits and 20 page views an hour, then 12 hours of today
  const a0 = D.ptMidnightH("2026-11-10"), H0 = a0 - 5, TO = a0 + 28 * 24 + 12, V = [], Nn = [];
  for (let h = H0; h < TO; h++) { V.push(10); Nn.push(20); }
  const C = D.calc({ h0: H0, to: TO, vis: V, n: Nn }), near2 = (x, y) => Math.abs(x - y) < 1e-6;
  check(C.today === "2026-12-08" && C.full.length === 28 && C.sum("v", C.todayH, TO) === 120, "calc: Pacific days, today so far");
  const day = C.at(false, "day", TO), f = C.four(false, "day", day, "v", "today", 2);
  check(C.state(day) === "open" && day.e - day.a === 24 && day.label === "Tue Dec 8", "the calendar day that holds now is open");
  check(f.actual === 120 && near2(f.pred, 240) && near2(f.predNow, 120) && near2(f.diff.abs, 0), "today: actual so far, the model's day, and the comparison by now");
  check(near2(f.pace, 240) && f.prev === 120 && f.back === 120 && near2(f.avg, 120), "today at its pace; yesterday, last week and the 7-day average by the same hour");
  check(near2(C.four(false, "day", day, "n", 24, 2).pace, 240 + 240) && near2(C.four(false, "day", day, "n", 24, 2).pred, 480), "page views: pace from their own hours, prediction = visits x pages per visit");
  const wk = C.at(false, "week", TO), fwk = C.four(false, "week", wk, "v", 168, 2);
  check(D.ptDay(wk.a * D.HOUR) === "2026-12-06" && wk.e - wk.a === 168 && fwk.actual === 2 * 240 + 120 && near2(fwk.pace, 7 * 240) && near2(fwk.pred, 7 * 240), "this week: so far, at pace, predicted");
  const yr = C.at(false, "year", TO), fy = C.four(false, "year", yr, "v", 24, 2);
  check(C.state(yr) === "open" && fy.est && fy.diff === null && fy.pred > fy.actual, "a period that began before counting: so far + the model for the rest, no comparison");
  const r24 = C.at(true, "day", TO - 1), fr = C.four(true, "day", r24, "v", "today", 2);
  check(r24.a === TO - 24 && r24.e === TO && r24.label === "Last 24 h" && C.state(r24) === "" && fr.actual === 240 && near2(fr.pred, 240) && near2(fr.pace, 240) && fr.prev === 240, "rolling: the last 24 hours end now and are never open");
  check(C.at(true, "week", TO).label === "Next 7 d" && C.before(true, "day", r24).label === "1 d ago" && C.list(true, "day", TO - 72, TO + 24).length === 4, "rolling blocks before and after now");
  check(C.list(false, "day", H0, TO).length === 30 && C.state(C.at(false, "day", H0)) === "part" && near2(C.rollAvg(false, "day", C.before(false, "day", day), "v"), 240), "calendar buckets over the history; the 7-day average");
  const Fm = C.forward("v", "model", "today", 2), Fp = C.forward("n", "pace", 24, 2), Ft = C.forward("v", "trend", 168, 2);
  check(near2(Fm.today.mid, 240) && near2(Fm.next.mid[0], 240) && Fm.next.lo[100] < Fm.next.hi[100], "forward, model: flat history, a range around it");
  check(near2(Fp.today.mid, 480) && near2(Fp.next.mid[5], 480) && near2(Ft.next.mid[10], 240) && Ft.step === 0, "forward, pace and trend: flat");
  check(near2(C.ahead(Fm, "v", TO, day.e).mid, 120) && near2(C.ahead(Fp, "n", day.e, day.e + 48).mid, 960) && near2(C.perDay(Fm, "mid", 3).reduce((x, y) => x + y, 0), 720), "the hours ahead add up to the days");
  // the last 24 hours at double: the 24-hour trend rises by a day's difference every day
  const V2 = V.slice(); for (let i = V2.length - 24; i < V2.length; i++) V2[i] = 20;
  const C2 = D.calc({ h0: H0, to: TO, vis: V2, n: Nn }), T2 = C2.forward("v", "trend", 24, 2);
  check(near2(T2.rate, 480) && near2(T2.before, 240) && near2(T2.next.mid[0], 480 + 240 * 1.5) && near2(C2.forward("v", "pace", 24, 2).next.mid[0], 480), "trend: the window's average, moved every window by its change");
}
{
  // minutes: 28 flat days at 10 visits an hour, 12 hours into a day; the minute feed has 1 visit in every even minute of the last 200
  const H0 = D.ptMidnightH("2026-11-10"), TO = D.ptMidnightH("2026-12-08") + 12, V = new Array(TO - H0).fill(10), Nn = V.map((x) => x * 2);
  const C = D.calc({ h0: H0, to: TO, vis: V, n: Nn }), near2 = (x, y) => Math.abs(x - y) < 1e-6;
  const to = TO * 60 + 20, s0 = to - 200, vis = [], n = []; for (let s = s0; s <= to; s++) { vis.push(s % 2 === 0 ? 1 : 0); n.push(s % 2 === 0 ? 2 : 0); }
  const M = D.minuteCalc({ res: 1, s0, n, vis, to }, C), rc = M.range(false), rr = M.range(true);
  check(rc.a === TO * 60 && rc.e - rc.a === 60 && rr.a === to - 60 && rr.e === to && M.sph === 60, "minutes: this Pacific hour, and the 60 minutes that end now");
  const fc = M.four(false, "v", 24, 2), fr = M.four(true, "v", 24, 2);
  check(fc.state === "open" && fc.actual === 10 && near2(fc.pred, 10) && near2(fc.predNow, 10 / 3) && fc.prev === 10 && near2(fc.back, 10 / 3) && near2(fc.avg, 10 / 3), "this hour: so far, the model's hour, by now; the hour before, yesterday and the 24-hour average by now");
  check(near2(fc.pace, 10 + 240 * (1 / 24) * 40 / 60) && fr.state === "" && fr.actual === 30 && near2(fr.pred, 10) && near2(fr.pace, 10) && fr.prev === 30, "this hour at pace (so far + the rate for the minutes left); the last 60 minutes are over");
  const bc = M.bars(false, "v", 24, 2, "model", true), br = M.bars(true, "n", 24, 2, "pace", true);
  check(bc.length === 60 && bc[0].st === "" && bc[0].f.actual === 1 && near2(bc[0].f.pred, 1 / 6) && bc[0].p === 1 && bc[20].st === "future" && bc[20].live && near2(bc[20].fut.mid, 1 / 6) && !bc[21].live && bc[0].b.label === "12:00 PM", "a bar a minute: actual, the model's share, the hour before; the minutes to come are forecast");
  check(br.length === 60 && br.every((x) => x.st === "") && br[59].n === 0 && br[58].f.actual === 2 && near2(br[58].roll, 1) && br[59].b.label === "1 min ago" && near2(br[0].f.pace, 480 / 24 / 60), "rolling minutes: none open, a 10-minute average, the pace of a minute");
  const M5 = D.minuteCalc({ res: 5, s0: Math.floor(s0 / 5), n: new Array(41).fill(4), vis: new Array(41).fill(2), to: Math.floor(to / 5) }, C);
  check(M5.sph === 12 && M5.bars(false, "v", 24, 2, "model", false).length === 12 && M5.four(false, "v", 24, 2).actual === 8 && M5.range(false).a * 5 === TO * 60, "5-minute slots work the same way");
}
console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
