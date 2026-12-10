# Audit G2: weather (31 pages, 2026-12-10)

Counts: OK 9, FIX 21, BROKEN 1. All 31 screenshots looked at (contact sheets of the .jpg files) and all 31 JSON files read.
Rules used: A-F of RUBRIC.md. "ask Joe" = would remove or narrow something.

## 10 most important issues

1. BROKEN `snow`: the page is blank (screenshot: plain map, no snow; legend "1 100"; console 404). Cause and fix in the "GIBS snow 404" section below.
2. Radar and HD radar offer only US warnings (group "Official National Weather Service warnings" TORNADO/WIND/SEVERE/MARINE/FLOOD) on a WORLD radar. The layers for Canada, UK, Ireland, NZ, India, Africa and the all-agency `warnings` product are already in the code (catalog `ca-alerts`, `uk-warnings`, `ie-warnings`, `nz-alerts`, `in-alerts`, `af-alerts`) but are not offered here.
3. `public/js/layers/lightning.js` (GOES GLM + Canada + Germany density) exists, but the catalog has no lightning layer or extra (no row in catalog-summary.md). Radar, HD radar and thunderstorm-risk have no lightning companion. Data is in the code; it needs a LAYERS entry and extras.
4. No forecast page shows which model draws it. The GFS / ECMWF / ICON choice lives only in the Layers panel (core.js, "Source cell" moved there 2026-12-07); the page, legend row and title say nothing. The crawl shows GFS only. Attribution is in the (i).
5. Forecast horizon is 72 h at 3 h steps (`/data/gfs/latest.json`, hours 0..72) while the snowfall page promises "7 DAYS" (separate pipeline) and GFS/ECMWF run 10 to 16 days. The time label "+15 h" means hours after the model run, not from now, and sits beside a "NOW" button: confusing.
6. Base map inconsistent: wind, rain, gusts, fog, CAPE, jet, radar are `light`, but temp, feels, humidity, pressure, clouds, snow level, thickness, snowfall, forecast, stations, extremes open on streets (no `base:`). White cloud cover on streets is washed out.
7. Station pages: `weather-stations`, `temperature-now`, `wind-now` use the same layer (`stations`, about 13,970 features, "7,679 stations") and differ only in the preselected tab. They also offer FORECAST rows (Temperature, Wind, Pressure) on a page about observations, plus a "Measurement" tab row that repeats them. List rows show ICAO codes (LFKJ, LFKC) with no place name.
8. `windiest-place-on-earth`: popup opens on Alaska but the map stays on the South Atlantic (no marker visible in the screenshot); the winner is only 47 mph (model, 25 km grid), a weak headline.
9. Units inconsistent between page families: forecast and extremes follow en-US (°F, mph, inHg); stations show °C and km/h; `infrared-satellite` legend is °C with no unit switch; `snow` legend has no unit at all.
10. Single-option groups used as toggles with an unclear name: "Isobars" (pressure), "Lines" (snow-level, upper-air). "Lines" is not clear on its own.

## GIBS snow 404: diagnosis and fallback

Code: `public/js/layers/gibs.js` line 79: `make({ id: "snow", ... lagDays: 1, count: 14, sources: [{ layer: "MODIS_Terra_NDSI_Snow_Cover", level: 8 }] })`.
`daily(lagDays, count)` (lines 18-22) builds frames from UTC midnight today minus (i + lagDays) days, so the newest frame is YESTERDAY (UTC). The crawl ran Dec 10 about 09:00 UTC; the timeline showed "Dec 9, 2026 -33 h", so the active frame was Dec 9 and its tiles did not exist yet (404, blank map; MODIS Terra NDSI is published with more than a one-day lag). `build()` opens the timeline on the last frame and nothing checks that the tiles exist, so one missing day blanks the whole page. The same `lagDays: 1` is used by `clouds` (Observed Clouds), `aerosol`, `stratosphere`, `so2` and `truecolor`, which will fail the same way on a slow day (not crawled in G2).
Fix, in `gibs.js` `make()`:
1. Set `lagDays: 2` for snow as a quick patch (and consider 3).
2. Real fix: before `build()` calls `ctx.timeline`, probe the newest frame and drop dates until a tile answers. Sketch: a helper `probe(src, d)` returns a promise that loads one low-zoom tile as an `Image` (for example `{z}=3, y=2, x=4`, Europe and Asia, which has land; MODIS NDSI has no data for ocean-only tiles, so do not probe over sea) and resolves true on `onload`, false on `onerror`. In `on(ctx)`: `let ds = dates; for (let k = 0; k < 3 && !(await probe(src, ds[ds.length - 1])); k++) ds = ds.slice(0, -1);` then `frames(src, ds, ...)`. Make `build` async, and probe per source (sources can differ). Keep the older frames so the loop still plays.
3. Then the timeline label shows the real latest day ("Dec 8"), which is honest; add a legend unit ("Snow cover, %").
4. Optional: add VIIRS NOAA-20 snow (`VIIRS_NOAA20_NDSI_Snow_Cover`) as a second source (lag is shorter) and note that north of about 66 N there is no data in December (polar night), so a blank Arctic is expected.

## Region coverage (F), all weather pages together

- US: radar, HD radar (1 km), warnings (NWS), SPC outlook extra, stations: good. Missing on the radar pages: lightning (data in code), snow depth observed, UV.
- Canada: HD radar 1 km and `ca-alerts` exist but `ca-alerts` is not offered on the radar pages; ECCC lightning density exists inside lightning.js (unreachable from the catalog).
- UK: no Met Office radar of its own (the world composite covers "Europe" without naming the UK); `uk-warnings` and `uk-floods` exist but are not offered here; stations covered by METARs only.
- Japan: composite and HD radar include Japan; JMA stations are merged into stations; JMA warnings not offered (new source).
- Europe: DWD radar and Germany lightning exist; Meteosat satellite is missing (see satellite pages). Europe sits on the limb of GOES-East and Himawari.
- Australia: only satellite-derived rain (IMERG); no BoM radar in the composite; `au-fires` has warnings but no weather warnings or lightning. New source needed (BoM terms are restrictive: ask Joe before any scraping).
- UV index: no layer in the catalog at all (new source: for example Open-Meteo or CAMS; ask whether a UV map is wanted).

## Pages

### radar
Verdict: FIX
- A: sources `radar-radar-f10/f11` rasters load, no failures; the world composite looks thin over Europe and empty over Asia and Australia in the screenshot (nothing wrong, rain is where radars are).
- B/C: filter group "Official National Weather Service warnings" (TORNADO, WIND, SEVERE, MARINE, FLOOD, MORE) is US-only but sits on a world page; the label is long and the group name reads like a sentence.
- D: no lightning, no all-agency warnings, no satellite beside the radar (satellite page exists).
- E: `light` is right (colored raster).
- F: see regions above.
Fix: catalog.js page radar: add extras `warnings` (all agencies) and `lightning` (after it is registered); rename the filter group label to "US warnings" in the storm-warn layer file (`severe.js` / `warnings.js`, wherever "Official National Weather Service warnings" is set); the label itself could be a tooltip.

### hd-radar
Verdict: FIX
- A: no loop and no timeline (by design, "latest picture only"); opens zoomed on North America so Canada, Germany and Japan, which the page title covers, are off screen.
- B/C: same US-only warnings group label as `radar`; extras include `radar` (World radar) which is fine.
- D: no lightning, no Canada alerts here (`ca-alerts` exists).
- E: `light` is right.
Fix: catalog.js page hd-radar: extras add `ca-alerts`, `lightning`; consider view presets (US / Canada / Germany / Japan) as quick jumps (ask Joe).

### satellite
Verdict: FIX
- A: GeoColor loads, full disc visible; time bar "Dec 10, 12:10 AM -60 min" is a clear label but nothing says why it is an hour old (GIBS delay).
- B/D: no extras at all: no lightning, warnings, radar or storm tracks on top of a live satellite picture (all but lightning exist: `storms`, `radar`, `alerts`). No water vapor band. Europe and Africa are on the limb of GOES-East and Himawari (products.js says so); Meteosat (EUMETSAT) is missing (new source).
- C: the three satellites are chosen automatically; the page never says which one is shown.
- E: opaque imagery, base map irrelevant.
Fix: catalog.js page satellite: extras `radar`, `storms`, `lightning`, `infrared`; add the satellite name to the legend or timeline label ("GOES-East", "Himawari"); Meteosat as a new source.

### infrared-satellite
Verdict: FIX
- A: loads; screenshot shows colored cloud tops over the Americas.
- C: legend "-92.1 ... 56.9 °C" has decimals and no unit switch while other pages are °F for en-US; no hint that colder (blue/white) means higher cloud tops.
- D: same missing companions as `satellite`; no storm tracks, which is the classic use of infrared.
Fix: infrared layer (gibs.js `infrared`): round the legend ends and follow the visitor's temperature unit; catalog.js page infrared-satellite: extras `storms`, `lightning`, `radar`.

### wind
Verdict: FIX
- A: particles render, no failures.
- D: extras only `pressure`; related and missing: wave height (`waves`), storm tracks (`storms`), `gusts` and `jet` are their own pages but could be extras (they were taken off by the 2026-12 "one view per page" change: ask Joe), ocean buoys.
- C: time label "Thu 1:00 AM +15 h" beside NOW: "+15 h" is hours after the model run. Show "in 6 h" or "run +15 h".
- E: `light`: fine for the particles; on dark the particles are more legible, but the visitor chooses (no change).
Fix: catalog.js page wind: extras add `waves`, `storms`; wind.js clock label: relative to now.

### temperature
Verdict: FIX
- D: no extras. Related: feels-like, dew point, observed stations (`stations`), snow cover.
- E: opens on streets; colored raster should be `light`: layer `temp` in catalog.js: add `base: "light"`.
- C: legend "-40 ... 122 °F" is fine.
Fix: catalog.js layer temp: `base: "light"`; page temperature: extras `stations`, `feels`.

### rain-forecast
Verdict: FIX
- A: screenshot shows almost nothing at the opening hour (very faint green, scale 0 to 3.1 in/h); legend "Rain 0 3.1 · Snow in/h" mixes two ramps and a unit in one string.
- B/D: extra `snow` is the satellite snow COVER, not snowfall, on a rain and snow forecast page: confusing next to the Rain & Snow row. Add `radar` (rain now) and `snowfall` as the natural companions (both exist).
- C: "RATE" and "3 H TOTAL" are clear.
- E: `light` right.
Fix: catalog.js page rain-forecast: extras replace nothing, add `radar`, `snowfall`; (ask Joe) the `snow` extra could be renamed "Snow cover (satellite)" in its layer label.

### snow
Verdict: BROKEN
- A: blank map in the screenshot, console 404, legend "1 100" without a unit; see the diagnosis above.
- C: legend needs "Snow cover (%)" and the date label "Dec 9, 2026 -33 h" shows the missing day.
- D: snow depth observed (NOHRSC for the US, Canada) is missing; `snowdepth` extra is a forecast.
Fix: gibs.js as described; the legend unit in gibs.js snow `cm`/legend text.

### clouds
Verdict: FIX
- A: screenshot: very pale white-gray on blue streets, hard to read the pattern.
- E: streets is the worst base for white clouds: use `dark` (or `satellite`). Layer cloudcover in catalog.js: `base: "dark"` (reason: white on light/streets disappears).
- D: extras `clouds` (observed), `satellite`, `infrared`: good set; add `radar`.
- B: strip rows "CLOUDS / SATELLITE / EXTRAS 1": fine.
Fix: catalog.js layer cloudcover `base: "dark"`; page clouds: extras add `radar`.

### pressure
Verdict: FIX
- A: isobars 1,181 features, field renders; good.
- C: single-option group "Isobars [ISOBARS*]" is a toggle in disguise and the group name repeats its only option; legend "28.3 ... 31.3 inHg" fine.
- D: related: wind (present), fronts (no source), storm tracks (`storms`, in code).
- E: streets; `light` recommended (colored field).
Fix: pressure layer (wind.js, group "Isobars"): make it a checkbox toggle "Isobars"; catalog.js layer pressure `base: "light"`; page pressure extras add `storms`.

### humidity
Verdict: OK
- A: renders. D: extra `dewpoint` is right. E: streets, `light` better (catalog.js layer humidity: `base: "light"`). Minor.

### fog-visibility
Verdict: FIX
- C: group label "Visibility" repeats its first option "VISIBILITY" (VISIBILITY | FOG RISK | CLOUD BASE); legend "0 15 mi" fine.
- B: the strip rows read "CLOUDS / TEMPERATURE" for the extra `humidity`; Humidity lives under Temperature, which is a hidden link: label the row or move humidity to its own named row.
- A: screenshot shows pink streaks over Europe and Russia: readable.
- D: add `wind` (fog needs calm) and observed `stations` (visibility tab exists there: data in code).
Fix: rename the group to "Show"; catalog.js page fog-visibility: extras add `stations`.

### thunderstorm-risk
Verdict: FIX
- C: "CAPE" and "J/kg" are unexplained codes; label "Storm energy (CAPE)" and a tooltip "Convective energy: higher means stronger storms". Group label "Storm Energy [CAPE | THUNDER RISK]".
- D: no lightning (see issue 3), no SPC outlook/storm warnings (`spc`, `storm-warn` exist), no radar. These three are the obvious companions.
- A: screenshot: orange band across the tropics, little elsewhere in December: normal.
- E: `light`: right.
Fix: catalog.js page thunderstorm-risk: extras `radar`, `storm-warn`, `lightning`, keep `jet`.

### feels-like
Verdict: OK
- Minor: streets base (`base: "light"` for layer feels); extras `wind` is right (wind chill).

### jet-stream
Verdict: OK
- 250 hPa title "Jet stream" is clear; legend "0 224 mph". Minor D: add `pressure` already; thickness present. ECMWF only for jet (MODEL_VIEWS): GFS/ECMWF choice is hidden (issue 4).

### snow-level
Verdict: FIX
- C: single-option group "Lines [LINES*]" is unclear (lines of what?). Name it "Freezing level lines" or make it a toggle.
- A: field fine; 1,415 line features.
- D: no ICON/ECMWF source for snow level (products.js says the open data lacks the freezing level): fine.
- E: streets, strong gradient hides the map: `light`.
Fix: snowlevel layer in indices.js: rename group; catalog.js layer snowlevel `base: "light"`.

### wind-gusts
Verdict: OK
- Minor: extra `pressure` only; consider `waves` and `storms`; legend "0 112 mph" fine.

### weather-forecast
Verdict: OK
- Page is the point-forecast tool; the screenshot is a plain temperature map with no cue that clicking gives a forecast (C: add a short tooltip on the title or a map hint, not a sentence in the UI: ask Joe). Extras temp, rain, wind good. E: `light`.

### upper-air
Verdict: FIX
- C: title "500 HPA AND THICKNESS MAPS" and the options THICKNESS / 500 HPA / LINES are jargon for most visitors; label "500 hPa height" and "Thickness (rain or snow)"; legend "480 ... 590 dam" is correct but "dam" is unexplained.
- C/B: group "Thickness" with options THICKNESS | 500 HPA repeats itself; "Lines" is a single option toggle.
- D: extra `jet` good.
Fix: thickness layer (indices.js): group names "Show: 1000-500 hPa thickness | 500 hPa height", toggle "Contour lines"; tooltips for the codes.

### hong-kong-weather
Verdict: FIX
- A: the layer list on the left is missing in the screenshot (layerRows empty), so the extra `radar` cannot be reached; the page shows 574 grid cells but they are nearly invisible (very pale squares around Hong Kong, legend 0-25 mm) with "158 wet km2".
- C: "Rain expected within [30 MIN | 1 HOUR | 1.5 HOURS | 2 HOURS]" is clear.
- F: the nearest national radar page for Hong Kong is the same observatory data.
Fix: check why the strip is hidden when a page has one layer with a regional box (core.js layer list); hk-rain layer: stronger color for light rain, minimum alpha.

### singapore-weather
Verdict: FIX
- A: 221 features in total (91 gauges + areas); dots are gray when dry: the screenshot reads as "empty"; the bar "3 of 91 gauges wet" is the useful line.
- B: extra `sg-air` (Air quality) is regional but unrelated to rain; ok (ask Joe).
- C: group "Show [GAUGES | 2-HOUR FORECAST]" fine.
Fix: sg-rain layer: label the gauge dots with mm values when wet; bring the 2-hour forecast to the opening view if gauges are dry.

### weather-stations
Verdict: FIX
- A: 13,972 map features but the bar says 7,679 stations (explain: remove duplicates or count differently). Screenshot: dense over Europe, sparse over Africa.
- B: rows TEMPERATURE / WIND / PRESSURE are forecast model layers placed under observations, and the "Measurement" tab row (TEMP, WIND, GUSTS, PRESSURE, HUMIDITY, VISIBILITY) does the same job twice. Extra `rivers` is not a weather station.
- C: list rows show ICAO codes (LFKJ) and "Airports (METAR) 12 min ago" without the place name; the value has no unit in the list.
- D: observed UV, precipitation, snow depth tabs are missing (data: METAR has no UV; NWS and DWD have; new source).
Fix: stations.js: list row shows station name; page weather-stations: keep the forecast rows as extras only (ask Joe, do not delete), rename them "Forecast temperature" etc.

### temperature-now
Verdict: FIX
- Same layer as weather-stations with TEMP preselected (duplicate page; ask Joe whether to differentiate with a "feels like now" or "warmest and coldest now" list).
- B: extras `temp` (forecast), `feels`, `humidity` mix forecast fields into "now". 
- C: legend "-40 ... 44 °C" while forecast pages open in °F: unify through one unit preference.
Fix: catalog.js page temperature-now: label extras as forecast, add stations `HIGHEST` list as default tab; unit preference shared with gfs prefs.

### wind-now
Verdict: FIX
- Same findings as temperature-now; legend "0 130 km/h" (wind barbs) while the wind forecast uses mph for the same visitor.
- A: map shows barbs; Africa and Asia thin.
Fix: as temperature-now; add `gusts` already present; add `storms`.

### white-christmas
Verdict: FIX
- A: 460 features for 245 cities, US/Canada/Europe/Japan only (screenshot: Europe plus North America, nothing in Australia, South America, Africa where there is no snow anyway).
- C: list column "normal 77%" is not labeled as the climate average; the bar "Dec 25 forecast · run Dec 9, 4:00 AM" good. Group "Dot shows [FORECAST | NORMAL]" good.
- D: no date for other days (Dec 24/26) or Christmas-in-July for the south: no.
- E: streets: dots on streets are fine; `light` would make the blue ramp readable.
Fix: xmas.js: header "chance of 1 inch or more of snow on the ground" as tooltip, base `light`.

### snowfall-forecast
Verdict: FIX
- A: screenshot shows barely visible violet streaks; the legend goes to "118 in" (a 3 m scale on a squared ramp), so ordinary snowfall is almost invisible. Cap the ramp near 40 in.
- C: tab "in" only; the window buttons "24 H / 3 DAYS / 7 DAYS" are good; the bar text "Dec 9, 4:00 PM to Dec 10, 4:00 PM" is good.
- D: it promises 7 days from a 72 h model run (separate pipeline); confirm the 7-day total is not extrapolated.
Fix: snow.js: RANGE and LUT (`lutFrom`) to a legend maximum of about 40 in (100 cm).

### hottest-place-on-earth
Verdict: OK
- Works: 16 features, top 10 list, Model / Stations toggle, Metric / US toggle, valid time shown. Minor: legend "106 °F - 110 °F" lacks an obvious scale; "model" 25 km grid means the winner is a model cell, so the tooltip "Model" should say "forecast model".

### coldest-place-on-earth
Verdict: OK
- Works (Oymyakon, -56 °F). Minor as above. Extras `temp`, `feels`, `stations` good.

### windiest-place-on-earth
Verdict: FIX
- A: the popup shows "730 km SW of Unalaska" but the map stays on the South Atlantic with no marker in view (the other extremes pages fly to the top place). Winner is only 47 mph (model), so the legend "35-47 mph" is not a headline.
- B: group "Source [LAND | SEA | STATIONS]" is right.
Fix: extremes.js: fly to the first feature on load for kind `windiest`; for LAND vs SEA vs STATIONS show the top gust, not only the sustained wind.

### rainiest-place-on-earth
Verdict: OK
- Works (153 mm next 24 h). Minor: legend "3.0 in 6.0 in" starts at 3 in; fine. Extra `satrain` and `radar` good.

### snowiest-place-on-earth
Verdict: OK
- Works (98 cm). Minor: the detail table "All precipitati on" wraps the word (C: widen the label column in extremes.js).

## Cross-page recommendations (new vs in code)

- In code: lightning layer, all-agency warnings, regional alerts, storms, waves, stations, snow depth forecast, `ca-alerts` for the radar pages. New source needed: Meteosat view, BoM radar, UV index, observed snow depth.
- Add `base: "light"` to catalog.js layers temp, pressure, humidity, feels, snowlevel, thickness, snowfall, forecast, xmas, stations, extremes; `base: "dark"` to cloudcover.
- Time: show the model name and run in the legend row (for example "GFS, run 18 UTC") and extend the horizon to at least 120 h at 6 h steps (pipeline/build-wind.mjs; ask Joe about file size).
