# Joe's Earthdar requests vs. what is live (audit, 2026-12-10)

How this was made. Joe's own messages (2026-11-30 to 2026-12-10, about 190 non-agent messages after the Earthdar start; the earlier ones are other projects) were read in full; agent reports were ignored as requests. "What exists" = `research/audit/catalog-summary.md` (172 layers, 201 pages) plus a read of the code in `public/js/*.js`, `public/js/layers/*.js`, `src/*.js` and the research notes. Nothing was opened in a browser, nothing on earthdar.com was fetched: every EXISTS below means "present in the catalog or code", not "looked at on screen".

Status words: EXISTS (page slug or layer id given), PARTIAL (what is missing is said), MISSING, N/A (a question or a reverted/paused item, not counted).

Not in Joe's messages (so not listed as his requests): a date-range slider on history maps, a "dark map under aurora" rule, a rule for label wording beyond the ones below. The tornado history map has decade + EF-rating chips (no continuous slider); aurora has no `base` set in the catalog. If those rules came from an image he attached or a chat I could not see, they are not covered here.

Dates are the first request; "again" = a later reminder.

## 1. Maps asked for

| # | What Joe asked (short) | First asked | Status | Where / what is missing |
|---|---|---|---|---|
| M1 | "Build everything people want; match or beat competitors' layers" | 11-30 | PARTIAL | 172 layers. Competitor gaps still open: lightning, ocean currents, storm surge, hurricane model/spaghetti plots, multiple forecast models, upper-air winds by altitude (only jet 250 hPa + 500 hPa thickness), turbulence/icing, UV index, CO2/methane, forest loss, radiation, power outages, grid carbon intensity (see rows below) |
| M2 | Radar: smoother, sharper, more HD (interpolate the blocks) | 12-01 | EXISTS | `radar-smooth.js` + `radar-smooth-worker.js` (wxr:// tile smoothing); `hdradar`, 18 per-country radar pages |
| M3 | More detailed, less grainy weather map | 11-30 | EXISTS | `hdradar` (NOAA, ECCC, DWD, JMA), `radar`, `satrain` |
| M4 | Other fast-updating public data sets: precipitation detection, radio-station interference | 11-30 | EXISTS | `satrain` (IMERG), `radio-iono`, `radio-spots`, `radio-duct`, `radio-receivers` |
| M5 | Topographic lines | 12-01 | EXISTS | `contours`, `hillshade`, `elevation`, `terrain3d`; pages `topographic-map`, `terrain`, `elevation` |
| M6 | Traffic | 12-01 | PARTIAL | `traffic` only Finland, Netherlands, California, New South Wales; "traffic worldwide" (12-08) skipped: TomTom/INRIX not open |
| M7 | Live trains | (competitor list) | PARTIAL | `trains` only Finland and Norway |
| M8 | Public transport, "all we can worldwide" | 12-09 | PARTIAL | `transit` / `public-transport`: 41 open feeds (Europe, USA, Canada, Australia, Malaysia, Japan, Amtrak/VIA). No Africa, Latin America, most of Asia; research/transit-feeds*.md lists what else exists |
| M9 | Global ships ("start on global ships") and "calculate boat positions from radio signals" | 12-04, again 12-09 | PARTIAL | `ships` covers the Baltic/Finland only. Blocked: no free global AIS (aisstream.io shuts down 2026-12-31; MarineTraffic/Spire paid; Global Fishing Watch is non-commercial). Norway (Kystverket/BarentsWatch) not built |
| M10 | Drought maps | 12-09 | EXISTS | `drought-world` (page `drought-map`, Copernicus GDO) and `drought` (US Monitor) |
| M11 | Live flights; a free source other than the 500/day one; email at 400 requests | 12-07 / 12-08 | EXISTS | `flights` (adsb.lol), `src/quota.js` warns at 400 of 500 per day |
| M12 | Constellation / star map, solar system, moon phase | 12-03 | EXISTS | tool pages `star-map`, `solar-system`, `moon-phase` |
| M13 | Rocket launches (if public) | 12-03 | EXISTS | `launches`, page `rocket-launches` |
| M14 | Ticket (speed/red-light) cameras, Flock (license plate) cameras | 12-04 | EXISTS | `speed-cams`, `plate-cams` |
| M15 | Other location-pin maps | 12-04 | PARTIAL | many built (national parks, 14ers, stadiums, ski, hot springs, power/nuclear/wind/solar, airports, EV chargers hidden by Joe). Large idea files remain unbuilt (section 6) |
| M16 | Geology map | 12-04 | PARTIAL | `plates`, `faults-us`, `landslide-risk` exist; no rock/geology map (Macrostrat idea #15 in ideas-resources.md not built) |
| M17 | Topography | 12-04 | EXISTS | see M5 |
| M18 | Biomes | 12-04 | PARTIAL | `landcover` (forest, crops, grass, cities), `climate-zones` (Koppen); no biome/ecoregion map |
| M19 | Water quality map | 12-04 | PARTIAL | `tap-water`, `pfas`: US only. No world water-quality map |
| M20 | Water table / aquifer map | 12-04 | PARTIAL | `aquifers` (transboundary aquifers, IGRAC). No groundwater-level map |
| M21 | Light pollution map calculated from night lights + terrain | 12-04 | PARTIAL | `nightlights` serves as the "light pollution" page; no calculated Bortle/dark-sky/Milky Way map (ideas #215-219 in Top 50) |
| M22 | Lava flow maps | 12-05 | MISSING | HVO data not downloadable in a usable form (research/niche-hazards.md #14); `volcanoes`, `nz-volcano`, `so2` exist |
| M23 | Aquifer maps | 12-05 | EXISTS | `aquifers` |
| M24 | Tornado history maps | 12-05 | EXISTS | `tornado-history` (1950-present, decade + EF filters), `storm-reports` |
| M25 | Hurricane history maps | 12-05 | PARTIAL | `storms` (live) + 262 storm pages (2024-2026); no multi-decade IBTrACS history map (idea #1 in niche-hazards.md, 333 MB source) |
| M26 | Space debris maps | 12-05 | MISSING | `satellites` loads only 4 CelesTrak groups (stations, weather, gps-ops, starlink); the 4 debris groups were tested (niche-space.md #4) but not added |
| M27 | Ocean floor topographic map | 12-05 | EXISTS | `seafloor`, `seasurvey` |
| M28 | Ocean current charts | 12-05 | MISSING | NOAA CoastWatch ERDDAP daily currents tested (niche-ocean.md #5), not built; GIBS currents are stale |
| M29 | Ocean temperature charts | 12-05 | EXISTS | `sst`, `mheatwave`, `coralheat` |
| M30 | Ozone layer maps | 12-05 | EXISTS | `ozone`, `stratosphere` |
| M31 | Magnetosphere maps | 12-05 | MISSING | pole-drift / geomagnetic field / space-weather panel researched (niche-space.md #5-6), not built |
| M32 | Energy usage worldwide | 12-05 | MISSING | no consumption map |
| M33 | Energy production worldwide | 12-05 | PARTIAL | `power-plants`, `nuclear-plants`, `wind-farms`, `solar-farms` (plants, not production by country) |
| M34 | Population density | 12-05, again 12-08 | MISSING | WorldPop/GHSL researched (CC BY), not built |
| M35 | Internet traffic | 12-05 | MISSING | no open source found |
| M36 | Internet (submarine) cable map | 12-05 | MISSING | TeleGeography data is a paid license (research/ideas-big-list.md) |
| M37 | Internet speed worldwide | 12-05 | MISSING | Ookla open data is non-commercial; M-Lab (CC0) / FCC suggested, not built |
| M38 | Phone towers / cell coverage | 12-05 | MISSING | Top-50 #46, not built |
| M39 | Human garbage / waste amounts | 12-08 | MISSING | ideas-human.md #2 |
| M40 | "Heat maps" (people / urban heat) | 12-08 | MISSING | ideas-human.md #3 |
| M41 | Housing costs worldwide | 12-08 | PARTIAL | `cost-of-living-world` (World Bank price level) and US state `rent-state`, `property-tax-state`, `cost-of-living-state`; no world house-price map |
| M42 | COVID tracker | 12-08 | EXISTS | `wastewater-virus` (CDC NWSS SARS-CoV-2) |
| M43 | Flu tracker | 12-08 | EXISTS | `flu-activity` (page `flu-activity-by-state`) |
| M44 | RSV tracker | 12-08 | PARTIAL | RSV is in the wastewater data CDC publishes; confirm the `wastewater-virus` tabs show RSV (health.js mentions RSV, not checked on screen); no RSV-NET hospital map |
| M45 | Obesity rates | 12-08 | MISSING | ideas-human.md #9 |
| M46 | Household income rates | 12-08 | MISSING | ideas-human.md #10 (Census ACS) |
| M47 | Average rent | 12-08 | PARTIAL | `rent-state` (US by state); no county map, no world |
| M48 | Mineral deposit maps | 12-08 | MISSING | USGS MRDS/USMIN, ideas-resources.md #1 |
| M49 | Known oil deposits | 12-08 | MISSING | ideas-resources.md #2 |
| M50 | Known gold deposits | 12-08 | MISSING | ideas-resources.md #4 |
| M51 | Known gem deposits | 12-08 | MISSING | Mindat is restricted; marked "do not build yet" |
| M52 | Meteorite locations | 12-08 | MISSING | ideas-resources.md #6a (ranked #1 to build) |
| M53 | Natural gas locations | 12-08 | MISSING | ideas-resources.md #3 |
| M54 | Fossil locations | 12-08 | MISSING | ideas-resources.md #7 (PBDB, CC BY) |
| M55 | "100s more maps"; the biggest search items of any map type | 12-08 | PARTIAL | 482-idea list written; Top 50 partly built (section 6) |
| M56 | Election results for the last 20 years | 12-08 | PARTIAL | `us-elections` has 2008, 2012, 2016, 2020, 2024 (16 years); 2004 would complete 20 years |
| M57 | AQI, allergy, particle and pollution maps | 12-07 | EXISTS | `aq-stations`, `aq-sensors`, `aq-forecast`, `smoke`, `no2`, `aerosol`, `pollen` |
| M58 | Pollen for the USA and the rest of the world ("always global") | 12-09 | PARTIAL | `pollen` is Europe only (CAMS); no US/world pollen source built |
| M59 | Japan heavy-rain warnings page | 12-07 | N/A | Joe paused it 12-07 ("JMA has probably moved warnings elsewhere ... come back to it"); not built. Japan has radar, quakes, transit |
| M60 | Live lightning | (competitor P1; Joe said "no lightning necessary" only about the Cloudflare Workers plan, 12-01) | PARTIAL | `public/js/layers/lightning.js` and `src/lightning.js` exist (GOES GLM, ECCC, DWD) but no catalog entry, so no page or layer on the site |
| M61 | Hurricane and typhoon trackers | (competitor) | EXISTS | `storms`; pages `hurricanes`, `typhoon-tracker` |
| M62 | Radar and warnings for countries around the world | 11-30 | EXISTS | 18 country radar pages (US, CA, MX, BR, UK, IE, EU, DE, FR, IT, ES, NL, JP, TW, PH, MY, AU, IN) and `warnings` for the world |
| M63 | Hide "Next 2 hours", Satellite Rain, Hong Kong, Singapore, National 1 km from the main radar; keep the best radar only | 12-08 | EXISTS | done in commits d90c255f71 / 476b715856 (page 301s to /radar) |
| M64 | Articles on how each data technology works (DART buoys etc.) | 12-05 | EXISTS | `/technology`, 46 articles in `content/technology/` |
| M65 | Daily earth-news feed; email sign-up (question) | 12-10 | N/A | `/today`, RSS `/feeds/today.xml`, `/feeds/events.xml`, push alerts exist; email sign-up not built (Resend plan noted, not started) |
| M66 | Home page shows no blank map thumbnails (use a no-data screenshot) | 12-08 | EXISTS (not verified) | Could not check the live home page |

## 2. Filters and sliders

| # | Request | First asked | Status | Notes |
|---|---|---|---|---|
| F1 | Highest-quality source as the default; other sources switchable; non-standard data in an Extras tab | 12-02, again 12-07 / 12-08 | EXISTS | Auto-first source list per product (`src/products.js`), "Extras" row on each page |
| F2 | Several layers at once, fine opacity per layer, which layer lies over which | 12-07 | EXISTS | `fader.js`: per-layer opacity slider, up/down order, "All" opacity, "Combine layers" switch |
| F3 | Only show regional layer options when the user is looking at that area | 12-01 | EXISTS | catalog `region` boxes drive it (e.g. `uk-floods`, `nz-quakes`) |
| F4 | Time scrub / play for radar and forecasts | (radar work 12-01) | EXISTS | bottom bar in `core.js` (play, step, scrubber, Now) |
| F5 | Quake filters (time range, magnitude, source) | (competitor list) | EXISTS | `quakes.js` |
| F6 | Tornado history by decade and rating | 12-05 | EXISTS | decade + EF chips; no continuous date slider |
| F7 | Election year choice | 12-08 | EXISTS | year selector in `elections.js` (see M56) |
| F8 | Stats toggles (24 h / week / month / year, comparisons) | 12-06 | EXISTS | Owner Stats, not a map filter; left out of the counts below |
| F9 | Shareable URL state (lat/lon/zoom/selection) | 12-05 (pasted advice) | PARTIAL | map view is in the URL hash (`hash: "view"`) and `?layers=` is read; time/selection in the URL not verified |

## 3. Base maps

| # | Request | First asked | Status | Notes |
|---|---|---|---|---|
| B1 | Globe view as the default | 12-01 | EXISTS | `core.js` default projection is globe |
| B2 | Black background with a realistic star chart behind the globe; the stars should move with the camera angle | 12-03 | EXISTS | `stars.js` real celestial sphere (5,044 stars, Milky Way) |
| B3 | Page background = slowly turning HD satellite Earth seen from the ISS | 12-04 | N/A | built, then Joe removed it 12-07 ("original blue, no black") |
| B4 | Site colors: light blue, black text, green buttons, square connected tabs, no clutter | 11-30 | EXISTS (not verified on screen) | code/CSS only |
| B5 | Weather colors must stand out and be logical (radar, wind etc.) | 12-05, 12-07 | EXISTS | `base: "light"` on 13 weather layers (radar, hdradar, snow, wind, gusts, rain, visibility, CAPE, jet ...), clarity pass commit 2c1832e71d |
| B6 | Base map picker (Map, Light, Dark, Satellite) | (competitor list, not Joe's words) | EXISTS | `basemaps.js` |

## 4. Labels and UI

| # | Request | First asked | Status | Notes |
|---|---|---|---|---|
| L1 | Landing page + one page per map type, SEO per page | 12-01 | EXISTS | home, 8 category hubs, 201 pages |
| L2 | No confusing buttons; clear labels ("Hong Kong Weather" not "HK Map"); more detail, fewer words | 12-01 | EXISTS | labels/titles in `catalog.js`; clarity pass 12-05 |
| L3 | Every map easy to understand, good contrast, readable data | 12-05 | PARTIAL | clarity pass done (commit 2c1832e71d) and `tools/map-audit.mjs` is new, uncommitted; not re-verified per map |
| L4 | Grandma-simple radar; no "rain soon"; no two radar sources at once; organized power-user options | 12-07 | EXISTS | Auto + product rows; Next 2 hours removed |
| L5 | An explanation under each layer that is on: what it is, where from, how it works | 12-06 | EXISTS | `layer-info.js` cards, `src/layer-info/*.js` |
| L6 | "i" menu minimized on load, with API info and sources inside | 12-01 | EXISTS (not verified on screen) | `about.js` |
| L7 | Connected square tabs, no gaps | 11-30 | EXISTS | CSS |
| L8 | Search finds any map, and any place, coordinates or point of interest; "earthquake" must not go to Australia | 12-09 | EXISTS | `site-search.js`: coordinates, every page with typo tolerance, Photon places |
| L9 | Animated radar logo on the main page, outline Earth centered on the visitor's IP | 12-02 | EXISTS | `logo.js`, `/api/geo` |
| L10 | Small triangle arrows on horizontal menus that can scroll | 12-04 | EXISTS | `.cue-l` / `.cue-r` in `earthdar.css`, `cues.js` |
| L11 | News-banner strip at top (quiet, "updated x ago") | 12-04 | EXISTS | `ticker.js`, Atom feed |
| L12 | Interface translated into the top languages (+ Chinese), buttons only | 12-04 | EXISTS | 14 languages besides English in `i18n/` (ar de es fr hi id it ja ko pt ru th zh) |
| L13 | Ads only on pages allowed to carry them; bottom strip; never over the map | 12-01, 12-06 | EXISTS | `ads.js`, `ads` flag per layer |
| L14 | Remove ads from the landslide page | 12-07 | PARTIAL | catalog still has `landslide-risk` as ads; Joe's 12-08 reply ("since it's NASA isn't that free?") reads as a question, so the answer may be open |
| L15 | Loading state before "data unavailable" so crawlers read the text (pasted advice) | 12-05 | not checked | |
| L16 | Same look and feel as competitors; familiar navigation | 12-02 | EXISTS | UX pass (research/ux-patterns.md); "proto" screens approved 12-02 |
| L17 | Switch the Dutch station source to KNMI if quality is okay | 12-07 | PARTIAL | `stations.js` still reads Buienradar; Joe asked on 12-08 to start the KNMI account; not switched |

## 5. Regional coverage

Joe's words: "look up APIs from every individual country ... too scoped on just the USA" (11-30), "all English as a first/second language countries" (11-30), "shouldn't we always be trying to do global data?" (12-09). The region-by-region view below is built from the catalog (what exists per country), not from a region list Joe wrote.

| Region | Weather / radar | Warnings and hazards | Trains / transit / traffic | Gap against what he asked |
|---|---|---|---|---|
| USA | `radar`, `hdradar`, `us-weather-radar`, SPC outlook, storm warnings | `alerts`, `drought`, fires, tornado and storm-report history, faults, tap water | Amtrak, transit feeds; traffic only California | most complete |
| Canada | `canada-weather-radar` | `ca-alerts`, `ca-tides` | VIA Rail/TTC in transit feed | no trains layer |
| UK and Ireland | `uk-/ireland-weather-radar` | `uk-warnings`, `ie-warnings`, `uk-floods` (England only), `uk-quakes` | UK transit not confirmed (no UK in the catalog's `trains` boxes) | Scotland/Wales/N. Ireland floods missing |
| Europe | `europe-/germany-/france-/italy-/spain-/netherlands-weather-radar` | MeteoAlarm via `warnings` | `trains` Finland and Norway only; transit feeds for several countries; `traffic` FI/NL | trains across Europe missing |
| Japan | `japan-weather-radar`, HD radar (JMA) | `japan-earthquakes` page; heavy-rain warnings MISSING (paused by Joe) | Japan transit feeds (Tokyo etc.) | JMA warnings page |
| Australia | `australia-weather-radar` | `au-fires`, `au-quakes` | NSW traffic, Australian transit feeds | BoM data is blocked to scripts and not licensed; no BoM warnings |
| New Zealand | none | `nz-quakes`, `nz-volcano`, `nz-alerts` | none | radar |
| India and Asia | `india-/taiwan-/philippines-/malaysia-weather-radar`, `sg-rain`, `hk-rain` | `in-alerts`, `af-alerts`, `glofas` | Malaysia transit | China, Korea, SE Asia warnings; India IMD blocked |
| Africa / Latin America | `mexico-/brazil-weather-radar` | `af-alerts`, `af-fires`, `warnings` world | none | thin; WIS2/CAP register routes researched, not built |
| World | satellite, GFS forecast layers, stations (METAR 168 countries), waves, quakes, fires, quakes, storms | `gdacs`, `warnings` | flights global; ships/trains regional | free live ships, global trains, global pollen |

## 6. Approved ideas not built

"Approved" = Joe said "build all the others" (12-04), "go ahead and build all of it" (12-08), "go with the top searched in order with the clear licenses" (12-08) and "build these into earthdar now" (12-09). The message that listed what "these" are is not in the user-message file, so the three idea files are treated as the approved list. Only the ideas-big-list Top 50 and the two other files were compared; the other ~430 numbered ideas in ideas-big-list.md (sections 1-16) were not checked one by one.

### 6a. ideas-big-list.md Top 50 (numbers = Top 50 position)

| Top 50 | Idea | Status |
|---|---|---|
| 24 | Light Pollution (#215) and Bortle Scale (#216) | MISSING (night lights page only) |
| 25 | Dark Sky (#217) and Milky Way Forecast (#219) | MISSING |
| 29 | Tick Map (#30) | MISSING (health wiring says not built) |
| 30 | UV Index Map (#44) | MISSING (Open-Meteo UV is non-commercial; GIBS UV has gaps) |
| 31 | Radon Zones (#306) | MISSING |
| 32 | Noise Map (#301) | MISSING |
| 34 | Global Temperature Anomaly (#282) | MISSING |
| 35 | CO2 Emissions (#297) | MISSING |
| 36 | Average Rainfall (#316), Average Temperature (#318), Best Time to Visit (#319) | MISSING (Climate Zones #317 is built) |
| 39 | Roman Empire (#329), Roman Roads (#330) | MISSING |
| 40 | Pangaea / Continental Drift (#347) | MISSING |
| 41 | Ghost Towns (#351) | MISSING |
| 42 | Fall Foliage (#188) | MISSING |
| 43 | Cherry Blossom (#190), Wildflower Bloom (#189) | MISSING |
| 46 | Cell Tower (#256), Cell and 5G Coverage (#257-258) | MISSING |
| 49 | Flood Zone by address (#449), Wildfire Risk by address (#307) | MISSING |
| 50 | Crime Map per city (#444), School Ratings (#446) | MISSING |

Built from the Top 50 (matched to the catalog): countries, US states, time zone city pages, continents, lat/long, distance, true size, antipodes, regional country maps, India states, national parks + checklist, world airports, flight duration, great circle, ZIP, area codes, congress districts, gas, minimum wage, cost of living, property tax, rent, eclipses, measles, flu, sea level rise, climate zones, storm reports + tornado history, reservoirs + lakes, 14ers + highest points, stadiums, power/nuclear/wind/solar, ski + hot springs.

### 6b. ideas-human.md (top-15 "build first" list)

| Rank | Idea | Status |
|---|---|---|
| 1-3 | US flu, COVID wastewater, RSV | EXISTS / EXISTS / PARTIAL (see M42-M44) |
| 4 | World and US population density | MISSING |
| 5 | US median household income by county | MISSING |
| 6 | US average rent by county | PARTIAL (state only) |
| 7 | Obesity rate (CDC PLACES + OWID) | MISSING |
| 8 | World house prices / price-to-income | MISSING |
| 9 | Life expectancy | MISSING |
| 10 | Unemployment (BLS) | MISSING |
| 11 | Cost of living | EXISTS (state + country) |
| 12 | Crime by state (FBI) | MISSING |
| 13 | Gas prices by state | EXISTS |
| 14 | "Heat map of the world" landing page | MISSING |
| 15 | Waste per person + landfills | MISSING |
| extra | Internet speed (M-Lab/FCC), poverty, birth rate, literacy/median age, A/C-heat risk | MISSING |

Joe asked on 12-09 whether "political and just-maps" pages caused the traffic drop and whether to cut human metrics; no answer from him is in the file, so these may be on hold on purpose.

### 6c. ideas-resources.md (top-15 "build first")

| Rank | Idea | Status |
|---|---|---|
| 1 | Meteorite landings | MISSING |
| 2 | Hot springs | EXISTS (`hot-springs`) |
| 3 | Fossil sites (PBDB) | MISSING |
| 4-5 | Mineral deposits / mines map, gold | MISSING |
| 6 | Volcanoes | EXISTS (`volcanoes`) |
| 7 | Caves | MISSING |
| 8 | Shipwrecks | MISSING |
| 9 | Oil and gas fields and pipelines | MISSING |
| 10 | Lithium and critical minerals | MISSING |
| 11 | Waterfalls | MISSING |
| 12 | Ghost towns and mining camps | MISSING |
| 13 | Coal | MISSING |
| 14 | Geology layer (Macrostrat) | MISSING |
| 15 | Impact craters | MISSING |
| extra | Lighthouses, archaeological sites, sinkholes/lava tubes, uranium | MISSING |
| extra | Power plants, active faults | EXISTS (`power-plants`, `faults-us`; no global faults map built) |

## 7. Could not check

- Nothing was viewed on screen or fetched live, so "EXISTS" is code/catalog presence, not that the layer loads or looks right.
- Messages that Joe typed after seeing a list (for example "Yes please", "Let's build 1-7", "build these into earthdar now") do not name their items in his own words; the lists they refer to are agent messages that were excluded. 12-04 00:13 "build 1-7", 12-04 01:50 "build 1 and 2", 12-06 21:38 "do step 1-7", 12-08 02:44 "Yes please" could hide further requests.
- Screenshots Joe attached (messages that are only an image) could not be read; they may hold requests about specific maps.
- Ideas 1-482 of ideas-big-list.md outside the Top 50 were not compared with the catalog one by one.
- The `public/js/layers/*.js` files were compared to the catalog for lightning only; other uncataloged layer files were not audited beyond that.
