# Owner Stats tab: everything Joe asked for (from the chat, 2026-12-01 to 12-10)

Status key: OK = on the page and checked, FIX = bug found, ADD = was asked for, missing since the 12-09 rebuild.
Check with: `node tools/owner-dev/serve.mjs`, open `http://localhost:8991/_dev.html?s=young` (9 days, like live) and `?s=long`, run `eval(await (await fetch('/_sweep.js')).text()); await __sweep({quick:true})`.

## Asked, in his words (short)
- R1 /owner with password + emailed code; stats and advertising. OK
- R2 Accurate stats; visits AND page views (page views on the owner console). OK
- R3 Google Search Console stats on the owner page. OK (Search strip + Search tab)
- R4 "avg hourly, daily, weekly, monthly, yearly visits as the first thing on the page in a 5 box table"; averages are ROLLING windows (hour = last 24 h / 24, day = last 7 days / 7 ...), for hour, day, week, month, quarter, year. ADD (only inside the closed Averages fold)
- R5 Window buttons: daily = last 24 h, weekly = 24x7, monthly = 24x30, yearly = 24x365, compared with the exact window before; "compared to last" must show a number, not "new". OK (Rolling mode)
- R6 Growth projection on the chart (1 year), a projection sub-line under the current numbers, ad revenue projection $1-$5 per 1,000 page views counting only pages with ads; real algorithm; keeps the real numbers beside it. OK (Ahead 30D/90D/1Y, tiles, Ad revenue ahead)
- R7 Prediction follows the last days' growth/loss, a standard algorithm; updates with the actuals; starts from today's actual. OK (MODEL in dash-lib.js; today moves toward its pace)
- R8 FIVE scenarios: Poor, Low, Predicted, High, Highest, each "range $x to $y"; shown for any point on the graph when clicked; an S-curve toward a ceiling set from competitors/industry. ADD (the 12-07 version had it, stats-lib.js still has demandForecast/PLATEAU/chanceAbove)
- R9 Clicking a day: which day, what was predicted, the actual, live changes feed the prediction, a WHITE DOT = today's expected value at the current pace. ADD white dot
- R10 One matrix with categories, professional, no unlabeled text, charts follow the focus. OK (tiles, Periods, tables)
- R11 Under a % change, the last rolling period's amount in small text. ADD (tooltips only now)
- R12 Compact, fold-out sections; at-pace for visitors and page views; predicted by the algorithm; click chart: actual, predicted, difference, at pace, vs yesterday / last week etc. OK
- R13 Always 4 things (actual, prediction, the two compared, at pace set by the rolling window); Calendar PT vs Rolling; prediction basis switch (Model / Pace / Trend by window 24 h, 7 d ...). OK
- R14 Ad revenue per day/week/month/quarter/year, low and high. OK (Ad revenue ahead)
- R15 Bars always a cut of the range; every finer unit on every range; scroll-zoom; live bar glows. OK, but FIX: weeks stick out of a month/quarter (chart total != tile)
- R16 Hour range by the minute. OK on mock; live feed (datetimeMinute) untested against Cloudflare
- R17 Count Me, filters (click a row), map, breakdown, CSV, Refresh, Definitions, System. OK
- R18 Rolling average line, previous-range dashed line, "Previous" toggle. OK

## Bugs found by the sweep (fix list)
1. Month/Quarter cut into weeks: edge weeks overhang the range (chart total 14,180 vs tile 12,063). Also rolling month/quarter in weeks.
2. Pace windows longer than the data (30 d, 90 d on a 9-day site): Trend/Pace silently draws nothing; message says "Needs 24 hours".

## 2026-12-10: simplified (Joe: "there are a ton of redundancies and it's getting very confusing. Please simplify any redundancies and merge content into one easy chart and a few metrics that are really the most important.")
This supersedes R4, R8, R11, R13 (Calendar/Rolling and the Model/Pace/Trend switches), R14 and R18 above. The page is now:
- Range buttons, Refresh, Count Me.
- Four tiles: Visits and Page views (vs the period before, at pace or predicted, per day; a click picks the chart), Ad revenue (so far, at pace, next 30 days), Google clicks (vs before, impressions, position).
- One chart: actual, so far, white at-pace dot, range before (dashed), forecast ahead (Off / 30 D / 90 D / 1 Y); click a bar for actual, predicted, the comparisons and the forecast; CSV.
- Map and Breakdown (filters), Definitions, System (the ad estimate's pages per visit and pay per 1,000 moved here).
Removed: the rolling-averages row, the Search strip (now a tile), Periods, Ad revenue ahead + five scenarios, Day by day table, Averages matrix, the separate Forecast graph, the rolling-average and pace lines and the predicted ticks on the chart. stats-lib.js still has demandForecast for the scenarios if Joe wants them back.
