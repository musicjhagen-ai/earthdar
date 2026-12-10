# Audit G1: hazards (36 pages), 2026-12-10

Counts: OK 3 / FIX 29 / BROKEN 4 (disaster-alerts, india-weather-alerts, severe-weather-outlook (stale data), fire-perimeters (Canada layer)).
Method: all 36 screenshots viewed (contact sheets), every JSON read, upstream feeds and the Worker re-tested with curl at 17:00 UTC.

## Top 10 issues
1. disaster-alerts (GDACS) is BROKEN in practice: the API call is slow and unreliable. I measured 18 to 39 s and HTTP 400 "Timeout expired ... connection pool" (203-byte body) on repeat calls; one call returned data. `hazards.js` line 127 calls it once with no retry, timeout or cached copy. At 7 s the page is an empty globe with readout "--". The same layer is an extra on 8 other pages (typhoon, hurricanes, natural-events, floods, europe/africa/asia/oceania/latin-america warnings).
2. india-weather-alerts is BROKEN: NDMA SACHET changed `rss/rss_india.xml` into an HTML page, so `inAlerts()` in `src/regions.js` finds no `<guid>` and returns 0 features. The Worker answers `{"features":[]}` while upstream `https://sachet.ndma.gov.in/cap_public_website/FetchAllAlertDetails` holds 15 live alerts right now (Heavy Snow, Himachal SDMA, and so on). Page and panel say "No active alerts in India": false.
3. severe-weather-outlook: the SPC data is really stale. `/data/gfs/severe/spc.json` has `t` = 12 h old. `.github/workflows/severe.yml` is scheduled every 5 minutes, but GitHub is running it only about every 10 to 14 h (last runs 12-08 16:20, 12-09 01:56, 12-09 14:16, 12-10 05:05). The on-page notice "SPC data may be out of date" is correct. Fix: refresh from a Cloudflare cron trigger on the Worker, or read the SPC GeoJSON directly in the browser.
4. fire-perimeters: the Canada layer (CWFIS WMS) fails. Root cause: MapLibre loads raster tiles with `fetch`, so the browser needs CORS headers, and `cwfis.cfs.nrcan.gc.ca/geoserver/public/wms` returned a gateway 502 (Azure Application Gateway, no `Access-Control-Allow-Origin`) when I tested it. A 502 from the gateway shows up in the browser as a CORS error. Whether the normal 200 answer has CORS headers is not confirmed. Fix: route the tiles through the Worker (like `natradar://` in `hdradar.js`) or a Worker tile route with edge cache, and show a notice when tiles fail.
5. Japan: japan-earthquakes lists 44 quakes worldwide (Alaska at the top) beside a Japan map; there is no JMA data anywhere (no JMA warnings, no JMA quake list or intensity). No Japan weather warnings page exists.
6. The regional warning pages (europe, africa, asia, latin-america, oceania, north-america) do not scope their list to the region: the bar says "1,302 warnings, 51 countries" on every one. North America lists Colombian "Forest fire warning Atlantico"; Latin America and Oceania list US Maricopa and Jackson flood warnings; Europe, Africa and Asia list the same Arabic dust warnings and Russian avalanche warnings. Texts are untranslated (Arabic, Russian).
7. No history filters anywhere: quake pages go only up to 1 month; no year/date range slider and no depth filter; volcanoes, tsunami and wildfires have chips, not sliders. Tornado history exists elsewhere (`hazardhistory.js`), but none of the quake, hurricane, flood or fire pages has an archive.
8. hurricanes and typhoon-tracker have no filters at all (basin, category, season/year, wind speed); the list is only "Strongest/Newest". No forecast cone or past-track season slider.
9. tsunami-alerts opens on "Now": 0 tsunamis, empty list, only the 189 DART buoys (white dots). The data is real (NWS TSU list is empty, `tsu-now` and `tsu-hist` are 0 by design). The default page looks empty: default to 10 years.
10. Base map: everything opens on streets, on a globe, with the list covering half of it (earthquakes, wildfires, natural-events, all warnings). Fires/hotspots and quakes should be dark; weather-colored fields light; see E lines.

## Diagnoses asked for
- fire-perimeters CWFIS: see issue 4 (`public/js/layers/fire.js` lines 108-109, 154-157: raster source `perim-ca`, tiles `...wms?...layers=public:m3_polygons_current`). The Canada checkbox is on by default so every visit logs the error.
- plates `plates` 0 features: not in this group. Related layers here: us-faults (raster `faults-us-still`, fine), biggest-earthquake-this-week and landslide-risk list `plates` as an extra; if `plates` is 0 there, those extras show nothing.
- gdacs 0: broken (slow/erroring API, issue 1), not "nothing active": the one call that succeeded returned Orange/Red events (e.g. Drought Belize).
- tsu-hist / tsu-now 0: real. Filter is "Now", history loads only for 10/30 years; NWS `products/types/TSU` returns no products. NGDC history API works (CORS *).
- uk-weather-warnings 0: real. The Met Office RSS (`WarningsRSS/Region/UK`) has no `<item>`; Worker `/api/region/uk-warnings` returns `items: []`. Page text "No Met Office warnings in force" is right.
- india-weather-alerts 0: broken, issue 2.
- severe-weather-outlook SPC sources: `spc-areas` 2 (TSTM and one polygon) is plausible in December; `spc-sig`, `spc-md`, `spc-watch` 0 are plausible with no watches, but the file is 12 h old, issue 3.

## Regional coverage (F), hazards
- US: NWS alerts, SPC outlook, drought, fire perimeters, quakes: yes. Missing: NHC advisories/cone, US flood outlook (WPC excessive rainfall), heat risk.
- UK: Met Office warnings (empty now, real), Environment Agency floods (extra), BGS quakes (extra). Missing: SEPA (Scotland) floods, wildfire danger.
- Japan: no JMA. Missing: JMA warnings, JMA earthquake list with shindo intensity, JMA typhoon/volcano warnings (API json is open at jma.go.jp/bosai/warning), Hi-net.
- Europe: MeteoAlarm page exists (1,581 polygons); quakes EMSC is a source option. Missing: EFAS flood forecasts, EFFIS fire danger (EFFIS burnt areas are in fire-perimeters).
- Australia: bushfires (263 features, good), BoM warnings missing (only fire/hazard feeds), no BoM cyclone or flood warnings page.
- Canada: ECCC alerts (86 features, good), CWFIS perimeters broken, no CWFIS fire danger (FWI) or active-fire page.

## Pages

### earthquakes
Verdict: FIX
- A: 104 quakes in the 2.5+/day view; fine.
- B: filter groups are "Time range" and "Magnitude" with a hidden USGS/EMSC source option.
- C: the chip "ALL" next to "2.5+", "4.5+" is not labeled as magnitude in the bar (group label only above). OK.
- D: missing: depth filter, date-range slider with years (USGS has full history), significant-only (M6+), tsunami flag, plates/faults/volcano overlays (extras exist: au/nz/uk quakes only). Add `plates`, `faults-us`, `volcanoes`, `tsunami` to extras (data in code).
- E: streets; recommend dark (glowing colored points), or satellite.
- F: global; extras exist for AU, NZ, UK. Missing JP (JMA), CA (NRCan), EU (EMSC page).
Fix: quakes.js: add M6+ chip and a two-handle date slider (week/month/year/decade via USGS fdsnws); add depth chip (shallow/intermediate/deep) because the legend is already depth. catalog.js page earthquakes: add extras plates, volcanoes, tsunami; base: dark.

### typhoon-tracker
Verdict: FIX
- A: 10 storms from `storms` source, list shows Bertrand (South Indian) and Kaani (North Indian): the page opens on West Pacific with nothing in view (off-season), so it looks empty.
- B: extras gdacs, hdradar, wind, satellite fine; gdacs broken (issue 1).
- D: no season/year slider, no basin chips, no category filter; no forecast track or cone.
- E: streets; recommend dark (satellite and wind extras glow) or light for wind.
- F: Japan: no JMA typhoon bulletins.
Fix: storms layer (hazards.js): add basin chips (West Pacific, Atlantic, East Pacific, North Indian, South Indian, South Pacific), category chip, and a year slider from IBTrACS (already the source). When no storm is in view, show the last storm of the basin (a "Last storm" row).

### japan-earthquakes
Verdict: FIX
- A: map source has 20 quakes, but the list shows 44 quakes worldwide (Attu, Adak, Alaska) next to a Japan map: the list is not scoped to the region.
- C: title promises a Japan map, data is USGS 2.5+, so Japanese small quakes are absent.
- D: no depth/date/shindo filter; missing JMA intensity.
- E: streets; dark or satellite for quakes.
- F: Japan data is global USGS; JMA feed (jma.go.jp/bosai/quake/data/list.json) would add all M1+.
Fix: quakes.js: when the page has a bbox, scope list and count to it; add JMA list as a source (shindo); base dark.

### hurricanes
Verdict: FIX
- A: 3 features; storms shown are Indian Ocean; Atlantic/E Pacific view is empty (December, real).
- B: no filter group at all; "kt" unit tab is fine.
- D: missing: season/year slider, basin, category, forecast cone, sea-surface temperature, NHC advisories. Satellite and wind extras exist; add `sst` if a layer exists (ocean.js).
- E: streets; dark (wind/satellite) or light.
- F: US NHC cone missing, Japan/Australia via typhoon page.
Fix: same as typhoon-tracker; hurricanes should default to Atlantic basin and offer "Past seasons" with year slider (IBTrACS).

### wildfires
Verdict: FIX
- A: 343,195 detections loaded, 95,342 shown at 24 h: OK. Visible dense in Africa and South America.
- B: only an age group (3 H, 12 H, 24 H); label "Age of the hotspots" unclear; use "Last".
- C: legend "5 MW to 300+ MW" fine (fire radiative power; tooltip needed for "MW").
- D: missing: date slider (7-day history), confidence filter, satellite filter, power (FRP) threshold; perimeters, smoke, fire weather are extras (data present).
- E: streets; recommend dark (emissive hotspots), with smoke extra.
- F: global; extras for AU and Africa; US/Canada perimeters via fire-perimeters.
Fix: fire.js: add chips "24 h / 48 h / 7 d" and a minimum FRP chip; move `fire-perimeters`, `smoke`, `firewx` from extras to the strip if room; base: dark.

### volcanoes
Verdict: FIX
- A: 195 eruptions + 364 US volcanoes; list good.
- C: legend "VEI ?" unclear; "US alert" fine.
- D: eruptions filter only 10/50/100 years; add a two-handle year slider back to 1900 or earlier (NCEI has the record), VEI filter, status filter (erupting now, alert color). Extras events, nz-volcano, quakes; missing tectonic `plates`, ash advisories (VAAC), SO2 (volcanic-so2 page exists).
- E: streets; satellite or streets for terrain: keep streets, add satellite hint.
- F: Only US alert levels; Japan JMA alert levels (vlcanic warnings), Iceland IMO, Italy INGV, Indonesia PVMBG, NZ GeoNet (extra, ok).
Fix: hazards2.js volcanoes: add VEI chips (all / 3+ / 5+) and `plates` extra; replace the 10/50/100 chips by a year slider (ask Joe: chips are his feature, add slider beside).

### natural-events
Verdict: FIX
- A: 594 events (NASA EONET); screenshot shows no visible markers on the globe at 7 s although the list has 400 rows: verify that points render at zoom 1.9.
- B: Kind group includes FIRES, STORMS, FLOODS, VOLCANOES, OTHER; "OTHER" lumps icebergs, dust, snow.
- D: missing status (open/closed), date range (last 7/30/90 d), magnitude where given.
- E: streets; light.
- F: global.
Fix: add date chips and an "Open only" chip; list sort "Kind" kept.

### disaster-alerts
Verdict: BROKEN
- A: `gdacs` n=0, readout "--", screenshot an empty globe. Root cause: issue 1 (slow API, pool timeout, no retry or cache).
- B: two filter groups side by side both start with "ALL" (Alert level ALL/RED and Kind ALL/...): reads as one bar; group labels do not show.
- C: "Kind" vs "Alert level": fine; "QUAKE" vs elsewhere "Earthquake".
- D: missing 14-day/30-day range, country filter; flood and drought types present in data but chips only CYCLONE/FLOOD/QUAKE/OTHER (drought, volcano, wildfire are lumped in OTHER).
- E: streets; light.
Fix: hazards.js gdacs load(): 3 tries with a 20 s timeout, keep the last good answer in localStorage, and ask the Worker to cache `geteventlist/SEARCH` for 30 min (a `/api/region/gdacs` route) so visitors never wait 30 s. Chips: add DROUGHT, FIRE, VOLCANO.

### weather-alerts
Verdict: FIX
- A: US alerts 34 features (Severe+ only); list 15 (US-wide at this hour: fine).
- B: extras list (spc, ca-alerts, uk, ie, nz, in, af) is a mix of countries: OK but "India" extra is empty (broken).
- C: title "SEVERE WEATHER ALERTS MAP" with tabs SEVERE+, MODERATE+: lowercase + is odd; labels fine.
- D: missing event type filter (tornado, flood, winter, heat, marine, fire), state filter, "all" severity (Minor).
- E: streets; light.
Fix: alerts layer (hazards.js): add a Type group (Tornado, Thunderstorm, Flood, Winter, Heat, Marine, Fire, Other) and an "All" severity.

### severe-weather-outlook
Verdict: BROKEN
- A: the SPC feed is 12 h old (issue 3); notice shown. `spc-sig/md/watch` 0 plausible. Only 2 items.
- B: bottom bar has 4 groups and 12 chips including "MORE" for warning kinds; two chips "WATCHES" and "DISCUSSIONS" both lit with identical look to the selected radio in other groups (multi toggle vs radio is unclear).
- C: "Outlook for / Also show / Official National Weather Service warnings" long; the last label is an explainer.
- D: Day 4-8 outlook missing; probability contours are covered (TORNADO/HAIL/WIND).
- E: streets; light (colored polygons); OK.
Fix: refresh path (issue 3); shorten label to "NWS warnings"; add Days 4-8.

### floods
Verdict: FIX
- A: only raster `floodmap-t-f9`; screenshot blank (no cyan visible on a global view at 7 s). Verify the tiles; flood water is sparse at world zoom.
- B: the 3-days range sits in a time bar, VIIRS/MODIS chips plus "FLOOD WATER / RIVER FORECAST" mix two products; time-bar buttons have blank labels (`''`).
- D: missing history (past floods, Dartmouth Flood Observatory archive), country/event list, river gauges as companion (river-levels exists but is not an extra), warnings.
- E: streets; light.
- F: extras: GloFAS, UK floods, GDACS; missing US NWS flood warnings (`alerts`), EU EFAS, Japan, Australia BoM, Canada.
Fix: catalog.js page floods: extras add `rivers`, `alerts`.

### heat-stress
Verdict: FIX
- A: raster only (gfs-heat); screenshot shows a heat field over Africa and Asia; fine.
- B: time bar has a blank-label button group; unit tab °F only (add °C).
- D: no extras at all: add heat warnings (`warnings`), `heat` index vs temperature; no time-of-day or "feels like" (UTCI) selector.
- E: streets; light (colored raster).
- F: global model, no regional alerts.
Fix: catalog.js heat-stress: extras warnings, temperature; unit chip °F/°C.

### fire-weather
Verdict: FIX
- A: raster only; screenshot OK.
- C: legend "0 to 600 hPa·m/s" is not a plain term (Haines/ventilation index): rename "Fire weather index" with tooltip; units unreadable.
- D: missing the standard Red Flag warnings (NWS) and SPC fire outlook; extras: fires, wind, humidity.
- E: streets; light.
- F: US-centric view, global model; Canada FWI (CWFIS) and Australia FFDI missing.
Fix: add `alerts` filtered to fire weather as an extra; add CWFIS FWI via Worker tiles.

### uk-weather-warnings
Verdict: FIX
- A: 0 features: real, Met Office has none in force; page is an empty map with the message in the list. Fine; but then the page looks dead.
- B: extras ie-warnings, uk-floods, uk-quakes, warnings fine. Legend visible with nothing.
- D: missing: show the forecast warnings of the next days, flood alerts (extra), Scottish SEPA flood warnings, NaFRA; the warnings feed returns only issued ones.
- E: streets; light.
Fix: when empty show "No warnings in force" plus a link to the Met Office page; make `uk-floods` a default layer so the page shows data.

### canada-weather-alerts
Verdict: FIX
- A: 86 features OK; polygons visible mainly in BC.
- B: "Show: WARNINGS / ALL ALERTS" fine.
- D: missing type filter (rain, wind, winter, heat, tornado), CWFIS fire danger, `fire-perimeters` (broken).
- E: streets; light.
Fix: add Type group; add `fire-perimeters` extra after the fix.

### australia-bushfires
Verdict: FIX
- A: 263 fires OK (WA, NSW, QLD, VIC).
- B: "Show: FIRES / ALL HAZARDS" fine.
- D: missing state filter, level filter (Advice, Watch and Act, Emergency Warning), BoM weather warnings, fire danger ratings; NASA hotspots (`fire-detections`) not offered, only `af-fires` (Africa!) which is unrelated.
- E: streets; dark.
- F: AU only.
Fix: catalog.js australia-bushfires: replace extra `af-fires` with `fire-detections`; ask Joe (removing). Add level chips.

### new-zealand-hazards
Verdict: FIX
- A: 342 quakes, list 100; OK.
- C: "Felt intensity ALL/FELT/STRONG" fine; legend "0 km 700 km" is depth but unlabeled: say "Depth".
- D: no magnitude/date filter; extras nz-volcano, nz-alerts.
- E: streets; dark or satellite.
Fix: add legend label "Depth (km)"; time range chips.

### india-weather-alerts
Verdict: BROKEN
- A: 0 alerts, "No active alerts in India": false (issue 2).
- D: missing IMD cyclone, GloFAS extra is okay.
Fix: `src/regions.js` `inAlerts()`: replace the RSS list with `FetchAllAlertDetails` JSON (fields severity_color, disaster_type, centroid, area_description, effective_end_time), keep the polygon route for the first N; expire old alerts.

### fire-perimeters
Verdict: BROKEN
- A: Canada raster `perim-ca` fails (issue 4); 14 US features; Europe raster has no readout of count; the screenshot shows almost no perimeters at this zoom (small polygons on a world view).
- B: "Regions" group has three toggle chips ALL lit: UNITED STATES, CANADA, EUROPE. A second group "Europe: burnt areas of the last" appears only with Europe: confusing.
- C: "acres" tab as unit toggle: add "ha".
- D: missing date/age filter and size filter for US/Canada; historical season slider (NIFC archive); Australia, EU.
- E: streets; satellite or streets (burn scars); recommend streets.
Fix: fire.js sync(): add `map.on("error")` handler for `perim-ca` raster -> notice "Canada fire polygons unavailable"; proxy WMS through the Worker.

### river-levels
Verdict: FIX
- A: 30,509 gauges; list of 61 high; mostly US (screenshot dotted over US/Europe).
- B: "Gauges ALL / HIGH" good.
- D: missing flood stage filter (Minor/Moderate/Major), country filter, trend (rising/falling).
- E: streets; light.
- F: US (USGS), UK (extra), Europe partial.
Fix: add stage chips.

### drought-map
Verdict: FIX
- A: raster; date "Nov 21" in the bottom bar, three weeks old: check stale.
- B: extras rain, heat, floodmap, aquifers fine.
- D: no time slider (drought is a history map); no US/Europe/Australia companions in extras.
- E: streets; light.
Fix: time slider over the months; extra us-drought-monitor.

### us-drought-monitor
Verdict: FIX
- A: 24 polygons; date shown "Dec 3": OK weekly.
- D: no date slider (USDM weekly archive since 2000): add two-handle slider by week/year; no state filter.
- E: streets; light.

### tsunami-alerts
Verdict: FIX
- A: 0 alert and 0 history features: real (issue 9); DART 189 buoys.
- B: "Tsunami history NOW / 10 YEARS / 30 YEARS": "Now" default leaves an empty page.
- D: add year slider (1900 to now), magnitude, cause filters; extras quakes, events.
- E: streets; dark/ocean light: light (ocean field).
Fix: hazards2.js line 273: default `tsu.years` to "10".

### weather-warnings
Verdict: FIX
- A: 100 polygons + 1,406 points; fine.
- B: severity group fine. extras list long (8).
- C: "This severity and above" is a sentence; use "Severity".
- D: missing type filter, country filter.
- E: streets; light.
- F: US, CA, UK, IE, NZ, IN present; Japan JMA, Australia BoM missing.

### europe-weather-warnings
Verdict: FIX
- A: 1,581 polygons; list 1,005; includes Arabic and Russian items (issue 6).
- D: type filter (wind, rain, snow, thunderstorm, fire, coastal), country filter; MeteoAlarm languages (title shown in local language).
- E: streets; light.
Fix: filter warnings list to the region bbox; show English event type.

### africa-weather-warnings
Verdict: FIX
- A: list 935, mostly Arabic/Middle East text, Russian; sparse south of Sahara (real: few services publish).
- D/E/F: as europe; coverage notes: says Africa but data is mostly Egypt, Morocco, Saudi (Middle East).
Fix: scope list; rename title or note coverage.

### asia-weather-warnings
Verdict: FIX
- A: dense in Russia and Middle East; China, Japan, Korea, Indonesia, Philippines: none visible. Page promises Asia.
- D: missing JMA, KMA, CMA, PAGASA, BMKG feeds; list not scoped.
Fix: add JMA (Japan) as a feed in `src/warnings-feeds.js`.

### latin-america-weather-warnings
Verdict: FIX
- A: list includes US warnings; only Colombia and Paraguay polygons visible; Brazil, Mexico, Chile, Argentina absent.
- D: INMET (Brazil), CONAGUA/SMN (Mexico), SMN (Argentina) feeds.

### oceania-weather-warnings
Verdict: FIX
- A: list includes US warnings (Maricopa); NZ and Indonesia dots, Australia (BoM) none.
- D: BoM warnings; Pacific cyclones.

### north-america-weather-warnings
Verdict: FIX
- A: list includes Colombian warnings; US items few (list of 397). CA and US polygons there.
- D: Mexico (CONAGUA) missing.

### volcanic-so2
Verdict: FIX
- A: raster plus time bar to -33 h; screenshot dotted South Atlantic (Sentinel passes), sparse.
- C: legend unit "DU" explain in tooltip; "SO2" in the title is a code ("sulfur dioxide" better).
- D: extras volcanoes, aerosol, stratosphere; time bar blank labels.
- E: streets; dark (glowing plumes): recommend dark.

### landslide-risk
Verdict: FIX
- A: static raster; view centered on Asia, legend "2 to 8+" has no meaning (susceptibility index).
- D: missing rainfall-triggered nowcast (NASA LHASA), earthquake overlay is an extra, nothing from USGS landslide inventory.
- E: streets; terrain: satellite or streets keep.

### us-faults
Verdict: FIX
- A: raster `faults-us-still`; dense, no legend; screenshot: rainbow fault lines hard to read.
- C: legend empty; faults colored by age class unexplained.
- D: extras quakes, plates, landslide-risk; add `volcanoes`.
- E: streets, good; satellite alternative.
- F: US only; no UK, Japan (active faults), Europe (EFSM), Canada.

### biggest-earthquake-this-week
Verdict: OK
- A: 24 features; list of top quakes; detail panel opened on Fiji M6.4.
- C: "Depth 355 mi" fine for US units.
- E: streets; dark.
Fix (minor): add M-range label to the dots; ok.

### tap-water
Verdict: FIX
- A: 125,132 water systems; list says "0 SYSTEMS, Zoom in to list": the page opens with an empty list.
- B: single group (ALL / VIOLATIONS) with one chip visible "VIOLATIONS" in colors.
- C: legend "No violations to 6 or more": unit unclear (violations in 5 years?).
- F: US only.
Fix: list: show worst 20 nationally before zoom.

### pfas-map
Verdict: FIX
- A: 125,132 systems; empty list at start.
- C: "4 PPT OR MORE" and "PFAS FOUND": "ppt" unexplained; use "At or above 4 ppt (EPA limit)".
- F: US only.
