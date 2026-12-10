# Visual check list (merged from W1a, W1b, W2, W3, W4, W6, W7a, W7b), 2026-12-10

Check each page at 1400 and 375 wide, longest real value in place, `tools/overlap-check.js` until clean. W5 and W7c are not in this list yet.

## All pages that got new extras (check the Extras row length at 375)
radar, hd-radar, satellite, infrared-satellite, thunderstorm-risk, severe-weather-outlook, wind, temperature, rain-forecast, clouds, pressure, fog-visibility, wind-now, earthquakes, volcanoes, floods, sea-temperature, wildfires, fire-perimeters, fire-weather, river-levels, buoys, tides, japan-earthquakes, typhoon-tracker (also opens on the Western Pacific tab), australia-bushfires, oceania-weather-warnings, asia-weather-warnings, europe-weather-warnings, uk-weather-warnings, and the 16 radar-by-country pages below.

## New pages (all states)
- europe-satellite (6 views, the loop), europe-lightning, avalanche-danger (date today / 7 days back / tomorrow, level chips, legend), europe-gauges (4 types x age filter, legend per type, list tab; first river request is slow)
- japan-weather-warnings (level chips each off, longest area name, stale-report notice), japan-satellite (3 picture tabs, loop bar, JST label), japan-landslide-flood-risk (3 tabs, blank is normal)
- australia-bushfire-hotspots (both filter groups + readout + "Newest 6,000 of N shown" notice, click a point), queensland-waves (Wave Height / Sea Temperature tabs, 48 h graph)

## Weather
- Lightning (new layer, bar with two tab groups + legend): radar, hd-radar, satellite, infrared-satellite, thunderstorm-risk, severe-weather-outlook, us/canada/mexico/brazil/germany-weather-radar. The GOES tab says "Lightning unavailable" until the R2 bucket and cron exist; Canada and Germany tabs work.
- Radar by country (extras and opening layers changed): us (opens with Storm Warnings on), canada (new view, Canada Alerts on), mexico, brazil, uk (UK Warnings on), ireland (Ireland Warnings on), europe (World Warnings on), germany, france, italy, spain, netherlands (zoom 7.0), japan, malaysia, australia (Australia Fires on), india (India Alerts on). Check that the layer that opens "on" really draws and the Extras row fits.
- Group label on storm warnings (radar, hd-radar, severe-weather-outlook): "US warnings" (tooltip only).
- snow, clouds (extra "Observed Clouds"), smoke-and-dust, ozone-layer, stratosphere, volcanic SO2, true color, night lights, sea temperature: GIBS date probe; time label shows the real newest day, map not blank; snow legend "Snow cover 0% ... 100%".
- satellite, infrared-satellite: timeline text ends with the satellite name; infrared legend "Cold ... Warm" with a degrees C/F button.
- every forecast page (wind, temperature, pressure, rain-forecast, snow-level, upper-air, thunderstorm-risk, fog-visibility): time readout "in 6 h - GFS"; "Contours" / "Isobars" toggle; mode tabs with tooltips; longest label "Thickness (rain or snow)" must fit at 375.
- snowfall-forecast (ramp ends at 40 in), white-christmas (legend "0% chance ... 100%", list sub "normal odds 77%").
- weather-stations, temperature-now, wind-now: place names in the list, units F / mph / inHg for en-US.
- windiest-place-on-earth and the other extremes pages: map flies to place 1; tabs "Forecast model", Land, Sea, Stations.

## Hazards
- earthquakes: Time range chips Hour Day Week Month Year 1900+, Magnitude, Depth, Source group, count readout, date slider for Week and longer (bar width at 375). japan-earthquakes: list scoped to the box 122,24,150,46.
- volcanoes: 10/50/100/500 years chips + VEI group + year slider. tsunami-alerts: opens on 10 years, 100 years chip, year slider.
- hurricanes, typhoon-tracker: Ocean basin (7 chips), Strength group, 4 sorts.
- disaster-alerts and the 8 pages with the gdacs extra: Alert level, Kind (Drought, Fire, Volcano), notice "Showing alerts from X".
- natural-events ("Started within"), weather-alerts (Severity All, "Type of warning" 9 chips), river-levels ("Flood stage"), australia-bushfires (State, Warning level).
- Legends of quakes read "Depth 0 km". storm-reports-map: Year, State, Type, Month, slider, readout (no wrap at 1400, scrolls at 375; selects max 170 px).
- europe/africa/asia/latin-america/oceania/north-america-weather-warnings: rows start with the country name. severe-weather-outlook: groups "Hazard" / "Overlays", readout "Issued 8:30 am - 0 watches - 0 discussions". canada-weather-alerts: new Type group. india-weather-alerts: 15 alerts, empty text.
- fire-perimeters (Canada on: polygons or notice "Canada fire polygons unavailable"), fire-detections / wildfires: "Minimum power" chip group beside "Age of the hotspots" (bar at 375); wildfires and fire-perimeters with Europe Fire Danger on (Fire danger timeline, Burnt areas two-handle range) and Australia Hotspots.
- ham-radio-spots, ground-stations, severe-weather-outlook (date in the notice).

## Ocean
- waves, swell (new legend ramp to 30 ft, unit button, tabs Primary / Secondary / Tertiary swell / Wind waves), surf (Score, "Go to a coast", colored spots, List sorted by score), buoys (Type group, legend unit), sea-ice (land mask, "Go to a pole", Source), chlorophyll ("Daily | 8-day"), marine-heatwaves (land mask), coral-bleaching (tab "Heat stress (C-weeks)"), seafloor-surveys (one-item legend), sea-temperature (3 new extras).

## Air
- air-quality (opens on the US; Pollutant + "Minimum level" groups + readout: phone sideways scroll; legend "0 Good ... 300+ Hazardous", unit "US AQI | ug/m3"; pan to Europe: Official stations and citizen sensors together), air-quality-sensors (title now has no "(PM2.5)", "Last reading" group), wildfire-smoke, no2-map (Source group), air-quality-forecast, pollen-map ("No pollen in the forecast right now").

## Radio
- ham-radio-spots (Band "20 m", "Last 15 min / Last hour", Mode group, retry notice), radio-propagation (tabs, legend, readout), tropo-ducting ("Go to a region", notice), ground-stations (Band group, list sub text).

## Earth and statistics
- Opens flat (new `proj: "flat"`, only when the visitor has not picked a projection): wind-farms-map, solar-farms-map, europe-, africa-, asia-, south-america-, north-america-, oceania-countries-map. The continent pages open on their continent (Continent, Region, Population groups).
- tectonic-plates (view center 30, 20; plate names below zoom 5), aquifers (view zoom 2.6), terrain (strip tab now "Elevation"), stadiums-map (H1 "Stadiums Map", chip "College football").
- zip-code-map (counted clusters at zoom 3.4, State list in Find), power-plants-map, nuclear-power-plants-map, wind-farms-map, solar-farms-map (Country chips, year slider, Onshore/Offshore: bar does not wrap at 375), countries-map, us-states-and-capitals, us-presidential-election-results-map, congressional-district-map, measles-cases-by-state, flu-activity, wastewater, lyme-disease, gas / minimum wage / cost of living / property tax / rent (units), currency-map, cost-of-living-by-country, travel-advisories, time-zones, land-cover, growing-zones, flight-path-map, flight-duration-map, distance-between-cities, antipodes-map, true-size-of-countries, airports-of-the-world-map, us-national-parks-map, national-parks-checklist, ski-resorts-map, hot-springs-map, california-reservoir-levels, us-lake-levels-map, sea-level-rise-map (slider tooltip "Feet above high tide").

# Pass two: W5 (space and transport) and W7c (US and Canada)

## New pages (W7c)
rain-totals-map (Source x Period, in/mm button, click value), snow-depth-map (Depth / Water in snow, in/cm), winter-storm-severity-map (Hazard x Day groups), flash-flood-map (1-24 h), weather-outlook-8-14-day (opens on 8-14; longest bar: Days ahead; Storm discussions list "No storm discussions right now"), canada-lightning-map (mostly blank in winter), canada-weather-forecast-map (Temperature / Precipitation / Wind, C/F button), canada-air-quality-forecast (72 h timeline), airport-delays-map (4 Show toggles + readout, list tab).
New extras to look at: hd-radar, radar, rain-forecast, snow, snow-level, thunderstorm-risk, hurricanes (us-nhc must say "No active storms right now"), canada-weather-alerts, flights, floods. Extras row length at 375.

## W5 pages and states
- public-transport: one-row bar (count, Country, City, Line search, Operator, Type); phone scrolls sideways. Check Amsterdam, Oslo, Boston, Denver, Chiba, Amtrak at continent zoom; search "R13" in Oslo.
- trains: bar Country, City, search, Operator, Show, Delay, Type; trains layer now has no region (check the strip row away from Finland); new extra Transit; opening view still Finland and Norway.
- traffic (opens on the Netherlands now, light base; Finland partial failure text), aurora (Hemisphere, Kp readout, forecast time bar), day-night (opens at 100, 20; time slider, four twilight bands, legend), satellites and iss-tracker (ISS yellow, orbit, detail open), rocket-launches (provider tabs), meteor-showers (Next 5 / All year), solar-eclipses legend, sunrise-sunset-moon (date picker; extra Day & Night), stargazing (extra Night Lights).

## Needs a pipeline run
Not run by the integrator. Route names and colors for the 18 new transit feeds (without them the dots show a gray color and the mixed feeds in Boston, Denver, Utah, Cleveland and Minneapolis show no trains). Run once, then commit `public/data/transit`:

`node pipeline/transit/build-transit.mjs --out public/data/transit --only mbta,mn-metro,rtd-denver,uta,gcrta,halifax,miway,my-kota-bharu,my-melaka,my-kangar,my-kuala-terengganu,my-seremban,jp-keisei,jp-keifuku,jp-kochi,jp-kumamoto-city,jp-mie,jp-toyama`

(or start the GitHub Action `transit.yml` with "Run workflow").
