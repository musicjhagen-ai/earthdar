# Owner Stats tab: everything Joe asked for (2026-12-01 to 12-11), v2

Joe, 12-11: "refine the earthdar stats page until all of my requested features are restore but all redundancies are merged ... I want it robust and clean."
Rule for this page: every ask below is on the page, and every number or control appears ONCE (one toolbar, four tiles, one chart panel, one Periods
table, one Forecast table). 12-10's pruning (cce27fdb99) removed asks without merging them; this list is what it must not do again.

Status: KEPT = never gone. RESTORED = removed 12-10, back. MERGED = used to be a separate block, now part of another. CHANGED = a later ask replaced it.

How to check (from `earthdar/`): `node tools/owner-dev/serve.mjs`, open `http://localhost:8991/_dev.html?s=young` (9 days, like live) and `?s=long` (150 days), at
1400 and 375 wide, then in the page: `await (await fetch('/_sweep.js')).text()` evaluated, or a script tag `/_sweep.js`, then
`await __features()` (every ask below, clicked and read back: `{pass, fail, rows}`) and `await __sweep({oc: true, metrics: ["v"], modes: ["cal"]})`
(every state: bad text, numbers that disagree, empty panels, bars out of the plot, sideways scrolling, overlap; split it, one call may run 40 s).
Engine: `node tools/dash.test.mjs`.

## Asked, in his words (short), and where it is now
| # | Joe | Status | Where |
|---|-----|--------|-------|
| 1 | 12-01 "/owner page for stats/advertising ... password and email verification" | KEPT | /owner login; 12-07 "remember me for 30 days" is the checkbox on the login |
| 2 | 12-03 "numbers, charts, sorting, location, pages, etc all interactive"; 12-04 "page views on the owner console" | KEPT | Visits / Page views / Ad revenue switch; tiles; chart; Breakdown (sort every column, Top 5 / All, click a row = filter); map (click = filter); chips remove filters |
| 3 | 12-03 Google console stats; 12-09 "look at the google search and make sure that is good to go" | KEPT | Google clicks tile (vs before, impressions, click rate, position); Table view adds Google's columns; Search tab |
| 4 | 12-07 "the google search stats should show the actuals and a basic 7 day prediction", then 12-08 "eliminate predictions from this and instead just predict a single next slot ... 'at the current daily growth/loss pace tomorrow could be'" | CHANGED, DONE 12-11 | Search tab chart: one hatched bar for the next day (newest day + the average change a day of the last 7); tip and pin say "At this pace" and "Change a day, last 7 days"; no range, no 7-day forecast |
| 5 | 12-03 "always show the avg hrly, daily, weekly, monthly, yearly ... first"; 12-07 "make all of those averages rolling windows ... i miss my avg hourly avg daily ..."; 12-09 "Rolling avg for each hr, day, week, month, quarter, year" | RESTORED, MERGED | Periods table: a row per Hour / Today / Yesterday / Week / Month / Quarter / Year / All, with Average (24 h, 7 d, 4 w, 3 mo, 4 q, 2 y, rolling) and vs average; the tiles' "vs 3-month avg"; the chart's Average line |
| 6 | 12-06 "daily as (last 24hrs), weekly (24x7) ... exact window ... 'compared to last' ... shows 'new'" | KEPT | Rolling mode (24 H, 7 D, 30 D, 90 D, 1 Y against the same length right before); a number whenever the data reaches back |
| 7 | 12-06 "growth projection out 1 year on my chart", "projection subheader underneath the current numbers", "ad revenue ... $1-$5 per 1000 page views counting only the pages that have ads", "Keep all the real information the same", "a real algorithm" | KEPT | Ahead Off / 30 D / 90 D / 1 Y; tiles' Predicted + At pace; Ad revenue tile (Per 1,000 views range, Pages with ads, Next 30 days); Forecast table; the real numbers stay beside |
| 8 | 12-07 "prediction chart is not updating with the actuals", "carry the newest immediately known value", "starting shape should follow the current slope", 12-09 "always follow the last few day avg growth or loss", 12-10 "continue up and then level out slowly ... inverse log" | KEPT | Model (dash-lib.js: level from the actual, weekdays, capped and fading growth); Forecast panel's assumptions: Level now, Growth measured, Trend now, "Levels off near ..." |
| 9 | 12-07 "mathematical s-curve fit", "multiplier for each individual topic/page", "industry performance of a new page", "Poor, Low, Predicted, High, Highest" | RESTORED | Forecast basis "Scenarios": S-curve to a ceiling set page by page (stats-lib.js); drawn as two bands (Poor to Highest, Low to High) and the Predicted line; the Forecast table's columns Poor, Low, Predicted, High, Highest; needs 5 days of data |
| 10 | 12-07 "Poor range: $x to $y / Low range ... / Highest range ... Also allow me to see that as at any point in the graph when I click it", "touch and pin a point ... max, min and prediction levels and the statistical chance" | RESTORED | Click or touch a future bar: all five scenarios, "Poor range $x to $y" ... "Highest range", "Chance above" |
| 11 | 12-07 "I should: 1. Know what day it is 2. See what the prediction was 3. See the current actual 4. See the live changes affect the prediction 5. See the white circle dot as today's expected value at the current pace" | RESTORED | Click a bar: day, Actual, Predicted, vs predicted, At pace, vs day before, vs week before, vs 7-day average; white dot on today's bar; the live bar pulses; the pin follows live numbers |
| 12 | 12-07 "update the stats page to allow me to zoom horizontally ... auto fit vertically ... drag zoom on mobile ... scroll zoom on desktop" | RESTORED | Wheel, drag, drag-select, two-finger pinch, double-click and the Reset zoom button; the vertical scale fits what is in view |
| 13 | 12-07 "merge all of the data into one matrix table ... no confusing text ... charts and graphics should always follow the focus" | MERGED | Metric, Calendar PT / Rolling and Range at the top drive the tiles, chart, Periods and Forecast; a click on a Periods row picks that range |
| 14 | 12-07 "under the %change ... the last rolling period's amount in small text" | RESTORED | Small amount under each % in Periods; "vs day before +6.0% (1,364)" in the pin |
| 15 | 12-07 "toggle between 'todays pace' and 'today's actual'" | MERGED | Both at once: the bar is today's actual so far, the white dot is today at pace; the Pace buttons (Today, 24 H, 7 D, 30 D, 90 D) set how pace is measured (24 H when today is too young) |
| 16 | 12-09 "Always give 4 things: actual, prediction, comparison between the two and the 'at current pace' ... set by the rolling window" | KEPT | Tiles (Actual / Predicted / vs predicted / At pace), Periods columns, the pin, Table view |
| 17 | 12-09 "switch between absolute days (PCT/PST) and rolling windows"; "predictions switch based on 1. Current Actual 2. Predicted 'at this pace' 3. At this window's average" | KEPT | Calendar PT / Rolling; Forecast basis Model / Pace / Trend / Scenarios; Pace window |
| 18 | 12-09 Google's layout sketch (Rolling or Calendar, 24H to ALL, Horizon, Trend basis, Outlook, RPM low/avg/own, Search strip, views per visit) | KEPT | Toolbar, Ahead, Forecast basis + Pace, Scenarios, editable pay per 1,000 (low and high) and pages per visit in the Forecast assumptions, Google tile |
| 19 | 12-09 "bars in subdivisions of whatever the selected thing is ... hrs ... minutes", "for any chart even including the year window", "scroll to zoom" | KEPT | Bars row: every finer unit on every range (Hour range = minutes); MAX 480 bars (merged beyond) |
| 20 | 12-09 "current day on the bar chart pulse glow slowly" | KEPT | The live bar glows |
| 21 | 12-09 "where is the ad revenue per day/week/quarter/month/year projections for high and low?" | RESTORED | Forecast table in Ad revenue: Today, Tomorrow, This / Next week, month, quarter, year, Next 7 / 30 / 90 days, Next 12 months with Low, Expected, High (or the five scenarios) |
| 22 | 12-09 "a longer history ... better comparing from one day to the next, one week to the next" | KEPT | Range All and 1 Y; Previous (dashed) line; vs previous and vs earlier; Table view |
| 23 | 12-03 "Allow me to click on the bar graph to see the day by day or hr by hr numbers" | KEPT | Click a bar for its numbers; the Bars row drills down |
| 24 | 12-11 "a ton of redundancies ... merge content into one easy chart and a few metrics that are really the most important" | DONE | One chart panel (all chart controls inside it), four tiles, one Periods table, one Forecast table with its assumptions (ppv and pay inputs moved from System), no second "Ad estimate" block, no separate Averages matrix |

## Robustness (12-11 "robust and clean")
- 9-day data: a comparison that does not exist yet (earlier month, 7-day average before day 7, a day before the model's 5 days) shows "–", never NaN or blank; the Average line and its key appear only when a full window exists; Scenarios need 5 days; Pace falls back to 24 H while today is under a quarter over.
- 150-day data: 480-bar cap merges bars; every range and every Bars unit; Year and All; table view with Show all.
- Phone (375, down to 320): the page never scrolls sideways; the toolbar wraps (Refresh, Updated and Count Me move as one group); wide tables keep their first column; the Forecast assumptions stack (label above, boxes under); the pin sits inside the screen; two-finger pinch.
- Tablet (768, 1024): the numbers on the bars show only as many as fit side by side (every 2nd or 3rd, none past that) and follow the chart's width.
- Filters (country, page, referrer, device, browser, OS): chips with a way out; history and stats are asked again with the filter.
- `__features()` 45/45 on young and long at 320, 375, 768, 1024 and 1400; `__sweep` clean (the mock answers the Hour range with made-up minutes); `node tools/dash.test.mjs` all passed. The browser pane may be hidden: run the sweep as a background job in the page and poll `window.__done` / `window.__outs` (a single call is cut off at 45 s).

## Not verifiable here
- The live minute feed (Cloudflare `datetimeMinute`) for the Hour range, and the live owner login: only the mock answers locally.
- Scenarios use Search Console's search interest per page; with no data they fall back to the model.
