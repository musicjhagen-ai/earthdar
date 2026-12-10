# Audit G5: ocean, air quality, radio (28 pages, 2026-12-10)

Counts: OK 3 / FIX 23 / BROKEN 2. Checked: crawl JSON and screenshot of every page, `src/radio.js`, `public/js/layers/{radio,air,airfc,ocean,ocean-tides,ocean-gibs,gibs,niche}.js`, `src/products.js`, `src/catalog.js`, and live `/api/radio/spots`, `/data/air/aq.json`, `/data/air/sensors.json`.

## Top 10 issues
1. `ham-radio-spots`: `/api/radio/spots` answers 502 intermittently (body is `spot source unavailable (NNN)`, i.e. PSK Reporter answered with a non-200 to the Worker). I hit it twice at 17:00 UTC: first 502, then 200 with 1,716 reports. The page then shows an empty globe and "Radio spots unavailable". See that page's section for the fix.
2. `smoke-and-dust`: the globe is blank at load. The default date (Dec 9, "-33 h") requests a GIBS tile that returns 404 (`MODIS_Terra_Aerosol_Optical_Depth_3km/default/2026-12-09`). The legend "-1 ... 5" has no name or unit.
3. `air-quality`: the first view shows citizen sensors, not the official stations. The page view center [-30,42] is outside every box in `OFFICIAL_AQ` (products.js:383), so Auto falls back to Sensor.Community: Europe only, "8,947 sensors", unvalidated. The 2,261 official stations (US 1,629, UK 511, Canada AQHI) are not drawn until the visitor pans. The page has no pollutant, AQI-threshold or station-type filter for the official layer.
4. Air quality coverage: official stations in `aq.json` are AirNow plus UK-AIR only. Japan has 1 station, Australia 0, continental EU 0 (the "Europe 512" in my box count is the UK). Missing networks: EEA (e-Reporting), Japan Soramame/AEROS, Australian state EPAs (NSW, VIC, QLD, SA, WA). All need new sources.
5. Ocean field legends are scaled to the extreme, so typical values look empty. `waves`, `swell` and `surf` run 0 to 66 ft and the whole open ocean is one pale blue. `no2-map` runs 0 to 2x10^16 /cm2 and is a pale yellow wash. Rescale or add a log or percentile ramp.
6. `buoys`: the list opens with NOAA CO-OPS "Coastal station" rows (Viola Turning Basin, Tule Lake Visibility...) that have a "-" badge, i.e. no wave data. These are tide gauges, not buoys. The page has no type filter and no non-US buoys (UK, Japan, Australia, Europe).
7. Base map: nearly every ocean and radio page is on `streets` (land hillshade, labels) under the data. Radio propagation, ducting, ham spots and ground stations should open on `dark`. Ocean fields should open on `light`. Only 13 layers set `base` today, none in G5.
8. Consistency of the sea tab set: `sea-temperature`, `sea-ice` and `chlorophyll` share a TEMPERATURE / ANOMALY / PLANKTON / SEA ICE legend switch, but `salinity`, `coral-bleaching` and `marine-heatwaves` do not. Sea temperature has only °C (no °F for US visitors).
9. Jargon unexplained in the UI: MUF, TEC, D-RAP, SFI, Kp, "SWELL 1/2/3", "TROPOMI / TEMPO", "PSU", "°C-weeks", "Bending / Duct", "%" badge on ground stations, "AQHI". The labels need to make sense alone (hover tooltips can add detail).
10. `pollen-map`: Dec 10 shows a blank Europe, no notice and no "out of season" state. The page is Europe only. US, Japan, Canada and Australia have no pollen map.

## Ocean

### sea-temperature
Verdict: FIX
- C: legend "0 ... 32 °C" has no °F option. Time shows "Dec 8, 2026 -2 d" (fine).
- B/D: the layer strip offers STORM TRACKS (ok as a hurricane companion). Missing: marine heatwaves and currents as extras; a point probe is not visible.
- E: base `streets` under a 1 km raster. Use `light`.
- F: global, covers all six regions.
Fix: layer gibs.js `sst`: add °F unit button; catalog.js page `sea-temperature`: extras add `mheatwave`, `coralheat`, `buoys`; base: light (ocean field, keep land quiet).

### waves
Verdict: FIX
- A/C: legend 0 to 66 ft makes the whole screenshot a uniform pale blue; only a few purple patches near Greenland. Wave direction ticks are sparse, thin black dashes.
- C: "ft" is a lone button (is it a unit toggle?). Tabs HEIGHT / SWELL / PERIOD are fine. Time label "Thu 1:00 AM +15 h" does not say relative to what.
- D: no "highest waves now" or hurricane-style warning overlay; buoys are only an extra (ok).
Fix: ocean.js `waves`: cap legend near 30 ft or use a nonlinear ramp; label the unit button "ft | m"; base: light.

### swell
Verdict: FIX
- C: filter group "Swell" with "SWELL 1 | SWELL 2 | SWELL 3 | WIND WAVES" is not clear. Joe's ask: SWAN-style numbering unexplained. Rename "Primary swell / Secondary swell / Third swell / Wind waves" (tooltip: the three longest-period wave trains).
- B: the group sits in the bottom bar next to the NOW button and the HEIGHT/SWELL/PERIOD legend tabs, so two "swell" controls compete.
- A: same 0 to 66 ft problem; screenshot shows almost no signal.
- D: missing a period filter (e.g. min 12 s).
Fix: catalog/ocean.js `swell` labels as above; share the waves legend fix; base: light.

### surf
Verdict: FIX
- A: surf spots come from OpenStreetMap, clustered; at the load view the clusters (17, 14, 15...) show North/South America but the globe shows no spots in Europe, Japan or Australia because of the view, not the data. Source n=80 (crawl count, probably clustered; check count in `/data/static/surf-spots.json`).
- B: no filter for break type or skill level. Surf score is "x/5" with a tooltip only.
- D: missing: spot list sorted by today's score, wind (offshore/onshore) filter, tide stage.
- F: view [-100,25] shows Americas only. Add a region button or a UK, Japan, Australia fly-to set.
Fix: ocean.js `surf`: add Score filter (3+/5), add a LIST tab sorted by score; base: light.

### tides
Verdict: FIX
- A: US NOAA stations are dense (clusters of 100-340 on the coasts). Good.
- B: extras `ca-tides`, `world-tides`, `waves`, `surf`, `buoys`. `waves`/`surf` are only loosely related; fine as companions.
- C: bottom bar "LIST | FT | M" mixes a tab and a unit pair. Panel title "80 STATIONS NEAR CENTER" ok.
- D: missing: observed water level versus prediction (NOAA CO-OPS has it), next high/low in the list rows, station type filter.
- F: UK, Japan, Australia only via computed `world-tides` constants (no real gauges: UK National Tide Gauge Network/BODC, JMA, BoM/AusTides). Canada via CHS (noCommercial).
Fix: ocean-tides.js `tides`: list rows show "Next high 3:12 PM, 4.1 ft"; add `Observed now` toggle (needs NOAA CO-OPS water_level API, already used for the US). New source needed for UK/JP/AU observed levels.

### canada-tides
Verdict: FIX
- A: `world-tides` layer filtered by the view. Screenshot shows Churchill etc. and a US cluster on the south edge. 214 features.
- B/C: the layer row says "TIDES" while the page is about Canada; the CHS-based `ca-tides` is only an extra (the primary layer is `world-tides`, i.e. computed constants, not Canadian gauges). Page and layer disagree.
- D: no observed water levels.
Fix: catalog.js page `canada-tides`: decide the primary layer (`ca-tides` is noCommercial; the page is `noAds` so it fits). Ask Joe before swapping. Base: light.

### world-tides
Verdict: FIX
- A: opens on Europe/Atlantic globe; heavy clustering (146, 148, 134...). List is sorted by "near center" only.
- C: `ft` default for a world page; unit pair "FT | M" ok. Country code badges in list (IT, ES, FR) fine.
- D: no search by port name (the global search box does it); no filter by country.
Fix: layer tides-world.js: remember unit by locale (m outside the US); base: light.

### buoys
Verdict: FIX
- A: 2,522 features, dense in US coast, Great Lakes, a few Pacific/Atlantic moorings. Sparse or none for UK, Japan, Australia, Europe at this view (the Americas are shown). The list is full of CO-OPS "Coastal station" rows (no wave data, "-" badge).
- B: STORM TRACKS and SEA SURFACE rows ok. No filter.
- C: legend "0 ... 20+ ft" covers wave height only; gray dots (no wave data) are not in the legend. Tabs "ft | LIST" unclear.
- D: missing filters: type (buoy, tide gauge, tsunami buoy), variable (wave, wind, water temp). Missing sources: UK CEFAS WaveNet and Met Office, Japan NOWPHAS, Australia IMOS/BoM waverider, Canada ECCC buoys, EMODnet/CMEMS in Europe.
Fix: ocean-tides.js `buoys`: add `Type` group (All / Wave buoys / Coastal / Tsunami), default to ones with wave data; move CO-OPS rows to the tides page.

### sea-ice
Verdict: FIX
- A: screenshot shows the pole artifact: red fan rays converging at the top (polar projection seam), and concentration drawn over Greenland and the Canadian archipelago land (pink/red haze on land). Antarctica is not the default.
- B/C: title says "Arctic and Antarctic", view is Arctic only; no hemisphere switch. Source group "CONCENTRATION | EXTENT | MODIS" mixes a measure with a sensor name ("MODIS").
- D: missing: ice edge versus the 1981-2010 median, extent chart/graph, year-over-year dates (history slider back to 1979).
Fix: ocean-gibs.js `seaice`: mask land; add "Arctic | Antarctic" fly-to buttons; rename source group to "Concentration | Extent | Satellite photo". Base: light (the layer is an overlay; ice on streets land reads badly).

### chlorophyll
Verdict: FIX
- A: daily swaths with large gaps (cloud, orbit): South Atlantic shows a purple/red box edge, open North Atlantic blue-black.
- C: source group "VIIRS | PACE | SENTINEL-3" names satellites, not products. "mg/m³" ok.
- D: offer 8-day and monthly composites to fill gaps.
Fix: ocean-gibs.js `chlorophyll`: add "Daily | 8-day" group; base: dark (high-contrast field) or light.

### salinity
Verdict: FIX
- C: legend "0 ... 40 PSU" is unexplained (practical salinity units); range 0 to 40 compresses the 32-37 ocean range, the map is a rainbow of noise.
- B: no TEMPERATURE/ANOMALY tab set (inconsistent with sibling pages). The timeline strip is empty of source choices (ok, single source).
Fix: ocean-gibs.js `salinity`: legend 30 to 38 PSU; tooltip "PSU: grams of salt per kilogram of water (about)"; base: light.

### coral-bleaching
Verdict: FIX
- A: the whole Pacific is colored, not just reefs; bleaching only matters near reefs. No reef locations.
- C: "°C-weeks" unit unexplained; view group "HEAT STRESS | ALERT LEVEL" fine but legend 0.5 to 20 does not show the alert levels.
- D: add a coral reefs overlay (e.g. NOAA/UNEP-WCMC reef polygons, CC), 4-level alert legend.
Fix: niche.js `coralheat`: add reef outline layer; legend labeled "Degree heating weeks (°C-weeks)"; base: light.

### marine-heatwaves
Verdict: FIX
- A: field covers the oceans; some orange tint over African and South American land (screenshot) suggests the raster is not clipped to water.
- C: legend "Moderate ... Extreme+" lacks the 4 category names (Moderate, Strong, Severe, Extreme).
Fix: niche.js `mheatwave`: use a land mask or draw below the land layer; 4 cell legend; base: light.

### seafloor-depth
Verdict: OK
- Notes: base `streets` is overridden by the GEBCO raster (opaque). Legend 0 to -10,000 m has no ft option; add m | ft unit button.

### seafloor-surveys
Verdict: OK
- Notes: no legend (green = multibeam tracks); add a one-item legend "Mapped by multibeam sonar". Opaque green lines on the globe are dense but valid.

### highest-waves-right-now
Verdict: FIX
- A: only 19 features; the initial globe view (South Atlantic, Antarctica) shows 2 clusters, while the auto-selected item (Indian Ocean, 34 ft) is out of view; the map does not frame the data.
- C: unit group "METRIC | US" differs from "FT | M" elsewhere; layer row "EXTREMES" should say "Highest waves". Legend "20 ft ... 34 ft" ok.
- D: no region filter (e.g. North Atlantic) or storm link.
Fix: extremes.js: fit bounds to the top 10 on load; unify to "FT | M".

## Air quality

### air-quality
Verdict: FIX
- A: see Top 3. At load the readout says "8,947 sensors . 12 h ago" and shows Europe only (screenshot). US is almost blank, though AirNow has 1,629 stations in `aq.json`. A visitor reads "Air Quality: Live AQI" and sees an unvalidated European sensor cloud.
- B: strip rows AIR QUALITY / SMOKE & DUST / FIRES / EXTRAS(1) fine. The "Pollutant: PM2.5 | PM10" group belongs to the sensors only.
- C: legend end "300+ US AQI" is the unit toggle button (US AQI | µg/m³) but looks like a label.
- D: missing: Pollutant filter for the official layer (Overall AQI, PM2.5, Ozone, PM10, NO2: the data is in `aq.json`), AQI threshold ("only above 100"), station-type filter, history (24 h trend) in the detail panel. EU AQI (EEA scale) and Canada AQHI scale are only partly present.
- F: US yes, UK yes, Canada AQHI yes; Japan 1, Australia 0, EU mainland 0 official. Needs EEA, Soramame (Japan), state EPAs (NSW/VIC/QLD/SA/WA).
Fix: catalog.js page `air-quality`: view center [-96,40] zoom 3 (or make `products.js` Auto draw stations first and sensors as a second, smaller layer); `air.js` `aq-stations`: add `ctx.filters` "Pollutant" and "Minimum AQI". New source for EU and AU stations.
Base: light (colored dots; land quiet).

### smoke-and-dust
Verdict: BROKEN
- A: blank at load: 404 for `MODIS_Terra_Aerosol_Optical_Depth_3km/default/2026-12-09` (crawl `bad`). The timeline defaults to the newest day, which GIBS has not published.
- C: legend "-1 ... 5" has no name or unit (it is aerosol optical depth); the page title says "Smoke and Dust" with no hint. Layer label "SMOKE & DUST".
- D: no dust-only layer (e.g. CAMS dust in `aq-forecast` exists as an extra elsewhere).
Fix: gibs.js `aerosol`: `lagDays: 2` (or fall back to the previous day when a tile 404s); legend "Aerosol optical depth"; base: dark (haze visible on dark) or light.

### singapore-air-quality
Verdict: OK
- Notes: dense (12 NEA regions in 4 clusters), legend ok. Layer row labelled "RADAR" for `sg-rain` (rain gauges, forecast): rename "Rain". F: UK, Canada, Japan equivalents do not exist; consider `uk-air-quality` (UK-AIR, 511 stations) and `canada-air-quality` (AQHI) pages from data already in `aq.json`.

### air-quality-sensors
Verdict: FIX
- C: h1 "Citizen Air Quality Sensor Map (PM2.5)" contradicts the PM2.5 | PM10 toggle; "US AQI" legend button as above.
- A: 8,902 sensors, 8,574 in Europe, US 44, Australia 26, Japan 3, Canada 4. Fine for the title ("mostly Europe") but the opening view should say so: it does (view [10,50]).
- D: no density/cluster mode; no minimum-reading filter; no "last updated" filter (stale sensors); US PurpleAir not licensed.
Fix: catalog.js page title: drop "(PM2.5)"; air.js `aq-sensors`: add "Updated within 1 h | 6 h" filter; base: light.

### wildfire-smoke
Verdict: FIX
- A: NOAA HMS is North America only ("32 plumes . 12 h ago"). Large gray-blue polygons over Pacific/Gulf are the tan fill over ocean; legend swatches (tan to brown) do not match what is seen.
- B: TODAY | YESTERDAY group fine.
- D: missing: Europe/Australia smoke (CAMS organic matter or PM2.5 forecast), active fires and wind as default companions (FIRES is in the strip).
- F: US and Canada yes; Australia/Europe/Japan no.
Fix: air.js `smoke`: stronger fill contrast; add "Source" fallback to CAMS smoke forecast outside North America; base: light.

### no2-map
Verdict: FIX
- A: world is a pale yellow wash; hot spots (Europe, India, China) barely stand out (screenshot). Date "Dec 5, -5 d".
- C: legend "0 ... 2x10^16 /cm²" is unreadable for the public; page title "Nitrogen Dioxide (NO2)" ok; source "TROPOMI DAILY | TEMPO HOURLY" is jargon: "Worldwide, daily | North America, hourly".
- D: add a surface (ground-level) NO2 option (CAMS, already in `aq-forecast`).
Fix: air.js `no2`: legend "Low ... High" with a tooltip carrying the unit; stretch the ramp; base: dark (emissive/pollution plumes on dark).

### air-quality-forecast
Verdict: FIX
- A: opens at "+33 h", not now; field fills the globe with plausible values.
- C: filter group label "AQI Forecast" repeats the layer name: use "Pollutant". Legend "0 ... 500 AQI" is unlabeled as to scale (US? European?) while the live page says "US AQI". Bar order: NOW | AQI | PM2.5 | PM10 | OZONE | NO2 | DUST.
- D: missing SO2, CO, smoke; no threshold. 
Fix: airfc.js `aq-forecast`: rename group, legend "US AQI" and units per pollutant (µg/m³); start at the NOW frame.

### pollen-map
Verdict: FIX
- A: blank in December (no pollen); no "out of season" message.
- C: title says Europe; options ALL | BIRCH | GRASS | RAGWEED | ALDER | OLIVE | MUGWORT fine. Legend "None ... Very high" ok.
- D/F: no US (NWS/NAB), Canada, Japan (cedar, JMA), Australia pollen. Only Europe (CAMS).
Fix: airfc.js `pollen`: when the max value is under a threshold show a `ctx.notice("No pollen in the forecast")`. New sources needed for other regions. Base: light.

## Radio

### radio-propagation
Verdict: FIX
- C: group "Layer: MUF | TEC | D-RAP" unexplained codes; add full names ("Max usable frequency | Electron content | Radio blackout") with tooltips. Bar text "GloTEC 08:55 UTC . SFI 119 . Kp 2.0": SFI and Kp unexplained. Legend "5 ... 45 MHz" does not say MUF(3000 km).
- A: data present (screenshot) but the field is mostly pale with one hot band over Africa. No timeline: the page cannot step the forecast or the day.
- D: missing: band/frequency picker, grey-line, a click-to-probe "can I reach X?" distance, NCDXF beacons, solar flux/flare gauge.
- E: base `streets` under a glow field. Use `dark`.
- F: global.
Fix: radio.js `radio-iono`: group labels as above; catalog.js page `radio-propagation`: `base: "dark"`.

### ham-radio-spots
Verdict: BROKEN
- A: crawl `bad`: `502 earthdar.com/api/radio/spots`; readout "--", notice "Radio spots unavailable", empty globe. I checked live: the same URL returned 502 once and 200 a few seconds later (1,716 reports, 1,500 shown). Diagnosis: `src/radio.js` `spotsFresh()` returns `bad("spot source unavailable (" + res.status + ")", 502)` when PSK Reporter answers non-200 (a 41-byte body matches this message). `memo()` then serves `#stale` only from the Cache API of the same Cloudflare colo; on a cold colo, or after the 1-hour stale copy expires, the visitor gets the 502. A PSK-side throttle is the likely cause (Worker egress IPs share limits; `RADIO_CONTACT` is optional and may be unset).
- A (client): `public/js/layers/radio.js` `load()` shows the error and waits 5 minutes before the next try.
- B: Band chips "160M ... 6M" and Time window "15 MIN | 1 H" belong. "M" should be "m".
- D: missing: "All bands" option, mode filter (FT8 / FT4 / CW / SSB), call-sign search ("who heard me"), VHF bands (2 m, 70 cm), minimum distance/SNR.
- E: base `streets`; use `dark`. F: global.
Fix: src/radio.js: on upstream failure serve a snapshot (the `radio` R2 prefix exists in worker.js `R2_DATA`: have a cron write `/data/radio/spots-<band>.json`), keep `#stale` for 24 h, set `RADIO_CONTACT`, log status; client `radio.js load()`: retry after 30 s when it fails, keep the previous data on screen; catalog.js page `ham-radio-spots`: `base: "dark"`.

### tropo-ducting
Verdict: FIX
- A: patchy by nature (a few purple blobs off West Africa and the Atlantic); the page does not say that empty means "no ducting forecast". Timeline starts "Wed 18:00 UTC" with "GFS 18:00 UTC", the first frame, a day behind the visible clock.
- C: legend "Bending | Duct" is jargon (superrefraction? ducting?); label "Normal | Bending | Duct" with tooltip.
- D: missing: band choice (VHF / UHF), refractivity gradient value on click, region presets (UK, Europe, Gulf of Mexico, Australia). Extras `radio-spots` is HF-only, so it does not match VHF ducting.
- E: base `streets`; use `dark` (consistent with other radio pages) or `light` for the translucent overlay.
Fix: radio.js `radio-duct`: legend labels; catalog.js page `tropo-ducting`: add region fly-tos; base dark.

### ground-stations
Verdict: FIX
- A: 312 online SatNOGS stations, heavily Europe and a cluster in Japan/Pacific; US, Australia and Canada very few at this view.
- C: list badge "65%" has no label (success rate); row text "VHF/UHF/UHF, L" repeats UHF (dedupe in `src/radio.js` receivers: `band` values are not normalized); "passes" is SatNOGS "observations". Two rows are both named "MAUSyagi" and "EU1AEM" (duplicate stations).
- D: missing filter by band (VHF/UHF/L/S), by last seen, by success rate; no satellite pass predictions from a station.
- E: `streets`; use `dark`.
Fix: radio.js `radio-receivers`: badge tooltip "Success rate of observations"; src/radio.js: normalize and dedupe antenna bands; add "Band" filter group.
