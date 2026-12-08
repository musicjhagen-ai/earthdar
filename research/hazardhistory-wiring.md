# Hazard history maps: wiring (for the manager)

Top-50 idea #37: Tornado History Map (#322) and Storm Reports (#325). Hurricane history was not built: the `storms` layer in `hazards.js` already draws active storms and
storm pages (`/hurricanes/<year>/<name>`) draw single tracks; a full IBTrACS archive would be a different, much larger job (about 14,000 storms), so nothing was duplicated. Earthquake history already exists.

Files built (no shared file was edited, `build-pages.mjs` was not run, nothing committed):

| File | What |
|---|---|
| `public/js/layers/hazardhistory.js` | layers `tornado-history` and `storm-reports` (`E.register` like places.js) |
| `pipeline/static/build-hazardhistory.mjs` | the re-runnable builder (`node pipeline/static/build-hazardhistory.mjs [year]`; downloads cached in `~/.cache/earthdar-build/hazard`) |
| `public/data/static/tornado-history-1950s.json` ... `-2020s.json` (8 files, 195-527 KB each, 2.4 MB in all, about 0.7 MB gzipped) | rows of numbers, coordinates in hundredths of a degree |
| `public/data/static/storm-reports-2025-tornado.json` (52 KB), `-hail.json` (365 KB), `-wind.json` (847 KB) | rows of numbers |
| `tools/hazardhistory.test.mjs` | `node --test tools/hazardhistory.test.mjs` (6 tests: pure functions plus a sanity check of every data file) |

Source: NOAA Storm Prediction Center severe weather database, https://www.spc.noaa.gov/wcm/#data (files `1950-2025_actual_tornadoes.csv`, `2025_torn.csv`, `2025_hail.csv`, `2025_wind.csv`).
License: NOAA / NWS web content "is in the public domain, unless specifically annotated otherwise, and may be used freely" (weather.gov/disclaimer, read 2026-12-07); the rule is not to present modified data as official government material, so the site says "from" the SPC, not "official". The SPC page itself carries no separate license text (I could not fetch a separate SPC disclaimer page), so this rests on the NWS statement.
The latest full year in the SPC files is 2025 (the data lists have no 2026 files yet). To refresh: run the builder with the new year and change `YEAR` in `reportsOn` and the 2025 in the copy below.

Counts: 73,458 tornadoes 1950-2025 (60 rated EF5/F5; 1,546 not rated; 6,341 deaths, 99,311 injuries; 33,720 with a start-to-end line, the other 39,738 are points). Reports of 2025: 1,383 tornado (whole tracks only, state segments of multi-state tracks are not counted twice), 9,361 hail (0.75 inch and up), 22,333 wind.
Skipped as bad rows: 7 tornado reports with no location, 1 wind report in Guam with a wrong position, 540 tornado end points more than 1.5 times the stated length away from the start (treated as typos: the tornado stays as a dot), 6 hail reports under 0.75 inch.

How it behaves:
- Tornado page: every decade loads (8 small files, drawn once); chips for Decade (50s ... 20s) and Rating (EF0 ... EF5, ?); none selected = all. Filtering uses map filters, so a click is instant. A dot at each start point (small and faint when zoomed out, so density shows); from zoom 4 (EF2+) and 6 (EF0-1) the track is a line from start to end. Colors by rating. A click (also near a dot, there is an invisible larger hit layer from zoom 3.5) opens date, rating, length, width, deaths, injuries, state, start and end, and draws that track in yellow. The list holds the notable tornadoes of the chosen range (deadliest 120, strongest 120, longest 60, joined, about 200), sortable by Deadliest, Strongest, Longest, Newest. The bar counts all tornadoes, deaths and injuries of the range.
- Ratings are F before February 1, 2007 and EF after (the detail says which); the chip tooltip says so.
- Storm Reports page: archive of 2025 (not live). Type chips (Tornado red, Hail green, Wind blue), Month chips. Thinned by severity as you zoom (tornadoes, hail 2 in+, wind 65 kt+ and anything with casualties from the start; hail 1.5 in+ and wind 58 kt+ from zoom 4; everything from 5.5). List: reports with casualties plus the biggest of each type (about 360).
- Saved in the browser: `hazard.tornado.dec`, `hazard.tornado.ef`, `hazard.reports.type`, `hazard.reports.mo`.
- No phone-specific code: the filter bar scrolls sideways and the panel is the core's bottom sheet, as on the energy pages.

## (a)

```js
  // ads: NOAA National Weather Service Storm Prediction Center severe weather database (public domain)
  "tornado-history": { cat: "earth", label: "Tornado History", title: "Tornado History Map", ads: true },
  "storm-reports": { cat: "earth", label: "Storm Reports", title: "Storm Reports Map", ads: true },
```

## (b)

```js
  hazardhistory: ["tornado-history", "storm-reports"],
```
ORDER in build-pages.mjs: add `"hazardhistory"` anywhere after the core files (it uses no other layer file's globals).

## (c)

```js
  { slug: "tornado-history-map", title: "Tornado History Map", seoTitle: "Tornado History Map: Every US Tornado Since 1950 | Earthdar", menu: "Tornado History", cat: "earth", tag: "Static",
    description: "Map of every US tornado since 1950: filter by decade and EF rating, zoom in for the tracks, click one for its date, length, deaths and injuries.",
    layers: ["tornado-history"], extras: [], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "tornado history map tornado map by state tornado history by year tornado tracks map tornado map since 1950 ef5 tornadoes map deadliest tornadoes historical tornado map tornado alley map" },
  { slug: "storm-reports-map", title: "Storm Reports Map", seoTitle: "Storm Reports Map: 2025 Tornado, Hail and Wind | Earthdar", menu: "Storm Reports", cat: "earth", tag: "Static",
    description: "Map of the 2025 tornado, hail and wind storm reports in the US: filter by type and month, click a report for its size or speed, time and casualties.",
    layers: ["storm-reports"], extras: [], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "storm reports map storm reports 2025 spc storm reports tornado reports hail reports wind reports map severe weather reports map hail size reports map past storm reports" },
```

## (d)

```js
  "tornado-history": { what: "Every US tornado from 1950 to 2025, 73,458 in all, as a dot at its start and, as you zoom in, a line to where it ended. Colors run from yellow (EF0) to purple (EF5); gray tornadoes were never rated.", from: "NOAA Storm Prediction Center severe weather database (US government, public domain), the file of actual tornadoes: one record per tornado with its start and end points, rating, length, width, injuries and deaths. Tornadoes are rated F before February 1, 2007 and EF since. Some old tornadoes have no end point and show only as a dot. Early records are less complete than recent ones. A fixed archive, not a live feed.", how: "Choose decades and ratings in the bar (none chosen means all). Click a tornado for its date, rating, length, width, deaths, injuries and state; its track is drawn in yellow. The side-panel list shows the deadliest, strongest and longest of the chosen range." },
  "storm-reports": { what: "The tornado, hail and wind reports of 2025 in the US: red for tornadoes, green for hail and blue for wind. Zoomed out, the biggest reports show first; the rest appear as you zoom in.", from: "NOAA Storm Prediction Center storm reports of the year (US government, public domain): spotter, law enforcement and public reports, with hail of 0.75 inch and up. Reports are not checked one by one the way the tornado archive is, and several people can report the same storm. Wind speed is in knots, estimated unless marked measured. A fixed archive of 2025, not a live feed.", how: "Choose types and months in the bar (none chosen means all). Click a report for its time, size or speed, state, deaths and injuries. The side-panel list shows the reports with casualties and the biggest of each type." },
```

## (e)

```html
    <tr><td>US tornado history and storm reports (1950 to 2025)</td><td><a href="https://www.spc.noaa.gov/wcm/#data">NOAA National Weather Service Storm Prediction Center</a> severe weather database (tornado tracks, ratings, casualties; hail and wind reports)</td><td>US government work, public domain</td></tr>
```

## src/products.js additions

```js
  "tornado-history": { label: "Tornado History", std: false, tip: "Every US tornado since 1950: filter by decade and rating, zoom in for tracks", absorbs: { "tornado-history": "self" } },
  "storm-reports": { label: "Storm Reports", std: false, tip: "The year's tornado, hail and wind reports: filter by type and month", absorbs: { "storm-reports": "self" } },
```

## Notes
- Hail files hold only reports of 0.75 inch and up; wind reports with no speed (damage reports) have magnitude 0 and are shown as "Wind damage".
- Report times are Central Standard Time (the `tz` column is 3 on every 2025 row; the SPC specification PDF was not read to confirm the convention): the detail says so.
- Not run in a real browser (the manager runs no servers in this job): a node mock ran `on()`, a filter change and `off()` of both layers against the real data files (item counts, readouts, filter expressions, detail rows). Please check at 1400 and 375: the two chip groups on a phone (Decade + Rating, Type + Month 12 chips scroll sideways), line look and speed at zoom 4-8 with all 33,720 lines, the invisible hit layer, the yellow selected track, and `tools/overlap-check.js`.
- Lengths checked: seoTitles 59 and 57 characters, descriptions 144 and 148. `node tools/check-catalog.mjs` currently reports only "hazardhistory.js is not in LAYER_FILES" until (b) is added.
