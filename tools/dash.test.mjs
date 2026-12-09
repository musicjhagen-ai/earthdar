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

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
