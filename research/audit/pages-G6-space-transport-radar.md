# Audit G6: space, transport, radar by country (2026-12-10)

Pages: 39. OK 6 (stargazing, airport-weather, mexico, brazil, taiwan, philippines) / FIX 31 / BROKEN 2 (ozone-layer, ev-charging).
Method: every screenshot viewed, every JSON read, code in src/catalog.js, src/radar-regions.js, src/transit-feeds.js, public/js/layers/{space,gibs,transport,lightning}.js, research/transit-feeds*.md. Nothing was changed.

## Top 10 issues

1. ozone-layer is blank: the default frame (Dec 4) 404s on NASA GIBS. I checked the tiles: the newest OMI day that exists is Nov 29 (Dec 1 to 9 all 404), so the layer's `lagDays: 6` (gibs.js line 96) is 5 or more days short. The screenshot shows empty Antarctica.
2. Trains and transit are thin and hard to find. `trains` = Finland + Norway only. `public-transport` has 41 feeds in code, but only 12 have a Region button, so 29 feeds (all of France, Japan, Malaysia, Warsaw, Szczecin, Cairns, Edmonton, Hamilton, Victoria, Snohomish, Milwaukee, St. Louis) have no button. No UK, no Germany, no Italy, no Sydney or Melbourne, no Tokyo. See "Trains and transit inventory" below.
3. public-transport bottom bar wraps onto 3 rows over the map; the count "3,494 vehicles" breaks into "3,4 / vehicl / 94 / es" in the screenshot.
4. Aurora opens on the light streets map (the aurora overlay is almost invisible) and has no forecast-time control (no timeline, no slider, one Kp number only).
5. The World Warnings layer (`warnings`: MeteoAlarm for 30+ European countries, DWD, KMA, AEMET and more) already exists but is offered on none of the Europe, Germany, France, Italy, Spain, Netherlands radar pages. Europe's radar page offers only UK and Irish warnings. Japan and Australia have no official warnings at all.
6. The lightning layer (GOES GLM, ECCC, DWD in public/js/layers/lightning.js, research/lightning-sources.md) is built and registered in JS, but has no entry in `LAYERS` in src/catalog.js, so no page offers it. No radar page has lightning.
7. US and Canada radar pages open on the coarse LibreWXR composite; the 1 km HD radar (`hdradar`, NOAA MRMS and ECCC) is only in Extras and is not on at load. US warning polygons are also not on at load (`on:` is missing; /radar uses `on: ["storm-warn"]`). No satellite on US, Canada, UK, Europe, Japan, Australia.
8. ev-charging shows "Charging station data is not published yet" with a 404 on /data/ev/manifest.json. The page is `hidden` (a stub), so it is only in the crawl, but it is still reachable.
9. satellites and iss-tracker: the 12 stations are in the list but I see no dot on the globe in the screenshot, and `sat-orbit` has 0 features, so the "path for the next 110 minutes" the ISS page promises is not drawn until a click. The two pages are otherwise the same view.
10. Dark base map is not used for any space page (aurora, satellites, launches, meteors, day-night are all on streets). Only `base: "light"` is used anywhere in the catalog.

## Trains and transit inventory (Joe's priority)

Live trains or transit that exist on the site today:

| Region | Where | What |
|---|---|---|
| Finland | `trains` (Digitraffic) plus HSL Helsinki on public-transport | all trains incl. freight; Helsinki bus, tram, metro, commuter train, ferry |
| Norway | `trains` (Entur GraphQL, query is trains only) | all Norwegian trains |
| Netherlands | public-transport feed `nl` (OVapi) | all operators, buses, trams, metro, trains, ferries |
| Czechia | Prague (PID) | all modes |
| Poland | Krakow, Szczecin, Warsaw | bus and tram |
| Spain | Renfe Cercanias (commuter trains only) | trains |
| France | 11 feeds: Nice, Rouen, Brest, Normandy (Atoumod), Metz, Dijon, Le Mans, Amiens, Tours, Toulon, Avignon | city bus and tram |
| Australia | Adelaide, Brisbane + South East Queensland, Cairns | bus, tram, train, ferry |
| Malaysia | Johor Bahru, Alor Setar, Kuching | BAS.MY buses |
| Canada | Toronto TTC, Calgary, Edmonton, Hamilton, Victoria (BC Transit) | bus, tram, subway |
| USA | Seattle (King County Metro), Snohomish (Community Transit), Milwaukee, Austin, St. Louis | bus and rail where in the feed |
| USA and Canada | Amtrak, VIA Rail, Brightline (Amtraker JSON) | intercity trains |
| Japan | Sendai, Aomori, Hakodate, Okayama, Gunma, Kumamoto (Sankobus) | small city and regional buses |

Filters that exist: `trains` has Region (Finland / Norway) and Trains (All / Moving), list sorted Late first / A to Z. `public-transport` has Region (12 buttons) and Type (All / Bus / Tram / Metro / Train / Ferry), list sorted Nearest / Fastest / A to Z. There is no operator filter, no line/route filter or search, no delay filter on transit (GTFS-RT VehiclePositions has no delay; TripUpdates would), no passenger/freight/commuter type on trains, no stations layer, no rail lines on `trains` (the transit layer has `transit-lines` from timetables but it was empty, n = 0, at load because it only draws from zoom 9).

Missing, by region (S = source already researched in research/transit-feeds*.md; K = free key needed; N = new source):
- US: only 5 city agencies plus Amtrak. In research but not offered (licence "unknown" or "broad", all keyless, listed in transit-feeds-americas.md 2c): Boston MBTA, Minneapolis Metro Transit (CORS open), Denver RTD, Cleveland, Utah UTA, Sound Transit, Nashville, Atlanta MARTA, Pittsburgh bus and rail, Charlotte, Raleigh, Cincinnati, Broward, Orlando, Fairfax, Sacramento, Riverside, Santa Cruz, RIPTA, Tri-Rail, VRE, MARC, NYC Ferry; about 130 small agencies on Availtec/Passio hosts. Restricted (do not use): NYC MTA, SEPTA. Key needed (K): BART/SFMTA/AC Transit (511.org), WMATA, CTA Chicago, TriMet, LA Metro, Miami-Dade. No commuter-rail layer except Amtrak (Metra, NJ Transit, Caltrain, Metrolink need K or N).
- UK: nothing live. K: Bus Open Data Service (all England buses, OGL, the single most valuable feed), TfL Unified API (key recommended, OGL), National Rail / Darwin. The Worker can hold a free key. Traffic cameras already carry TfL JamCam.
- Japan: 6 small bus feeds only. K: ODPT consumer key (free) unlocks Tokyo, Kansai, most operators. In research, keyless and verified but not in code: Keisei Transit Bus, Keifuku Bus (Fukui), Tosaden (Kochi) plus 4 small Kochi operators, Kumamoto Bus / Toshibus / Dentetsu, Mie Kotsu, Toyama Chitetsu bus and tram, Manyosen tram (transit-feeds-asia.md section 1, items 4, 7 to 9, 11 to 13). No train positions (JR) anywhere.
- Europe: in research but not offered: Turku Foli (CC BY 4.0, verified, `data.foli.fi`, JSON not GTFS-RT), Malaysia's other 5 BAS.MY networks (Kota Bharu, Melaka, Kangar, Kuala Terengganu, Seremban). Licence unclear, keyless: Tampere Nysse, Lisbon Carris and Carris Metropolitana, Rome, Venice ACTV, Turin GTT, BusOne proxies (Tuscany, Lazio, Veneto, Alto Adige, Friuli, Romagna), Vilnius, Kaunas, Sofia, Bucharest, Cluj/Iasi/Chisinau, Kyiv, Lviv, Rzeszow, Malaga, Cordoba, Bilbao metro. ODbL (share-alike, held back): Rennes, Montpellier, Angers, Lille, Le Havre, Beziers, Occitanie, Centre-Val de Loire. Restricted: Belgium national. K: Ireland NTA, Switzerland, Sweden Trafiklab, Denmark Rejseplanen, Finland Waltti cities (Oulu, Jyvaskyla, Lahti, Kuopio), Luxembourg. N: Germany (gtfs.de realtime is CC BY-SA, 16 MB, in feature-sources.md), Deutsche Bahn and SNCF train positions, Austria, Italy national rail. Europe has no national train positions outside FI, NO and Renfe Cercanias.
- Australia: Adelaide, SEQ, Cairns only. K: Transport for NSW (Sydney, free key), Public Transport Victoria (Melbourne, key), Perth (N), NZ Auckland and Wellington (K).
- Canada: Toronto, Calgary, Edmonton, Hamilton, Victoria. In research, keyless, licence to read: Halifax, MiWay, York Region, Durham, London LTC, Kingston, Guelph, Burlington, Barrie, plus VIA's own tracker. K: Vancouver TransLink, Montreal STM, Ottawa OC Transpo, Winnipeg. Other BC Transit systems (about 40, Kelowna etc.) use the same URL with another operatorIds value.

Quick wins that need no new research: add Region buttons for every feed already in `src/transit-feeds.js` (regions list in public/js/layers/transport.js line 500, 12 entries now); group the buttons by country (a Country select plus a City select) once there are more than about 20; add a line/route search; turn rail lines on at lower zoom.

## Space

### satellites
Verdict: FIX
- A: no dots visible on the globe in the screenshot, although `sats` has 24 features and the list shows 12; check that the markers draw at load. Only the Stations group (12 objects) opens; page text says "thousands of other satellites" and the groups are Stations / Weather / GPS / Starlink.
- B: single-purpose page, fine. Page has no extras at all (no Sun & Moon, no day-night).
- C: "Satellite group" label is clear; "STATIONS" is OK; names like "CSS (MENGTIAN)", "DUPLEX", "SZ-21 MODULE" are raw catalog names (add a type or country badge).
- D: missing: orbit line of the selected object shown at load (data in code, `sat-orbit` is empty), search by name or NORAD number, Hubble / science group, Visible-tonight group, footprint circle. "Passes tonight" exists as /satellite-passes but is not linked from this page's controls.
- E: base streets now. Dark: orbits and satellites are emissive points over a black sky; the globe on streets is bright.
- F: global; fine.
Fix: layer space.js `satellites`: draw all stations' dots at load (verify the `sats` source renders), add a `base: "dark"` on the layer in src/catalog.js, add a Search field in the bottom bar (group select plus name search), add extras ["daynight"] to the page.

### iss-tracker
Verdict: FIX
- A: same data and screenshot as /satellites, no ISS-specific marker; the description promises "its path for the next 110 minutes" but `sat-orbit` has 0 features until a click.
- B: Satellite group buttons (Weather, GPS, Starlink) are off-topic for an ISS page; the extra "Sun & Moon" is fine.
- C: list shows 12 objects named by module ("ISS [NAUKA]", "ISS [ZARYA]") twice; Tiangong shows as 3 CSS entries. Label the ISS first.
- D: missing: auto-select the ISS, draw its orbit at load, follow-ISS toggle, crew and speed readout, a live camera link, "next pass for you" (a tool exists at /satellite-passes).
- E: dark base (same reason as /satellites).
- F: global.
Fix: catalog.js page iss-tracker: select the ISS (ZARYA) and draw its orbit at load; hide the Weather/GPS/Starlink buttons on this page (`params.satellites.group` fixed; ask Joe before hiding); base dark.

### aurora
Verdict: FIX
- A: the overlay is faint: Kp 2.0, a thin blue-green wash over Canada and Greenland, barely visible on the streets map. No data error.
- B: extras Sun & Moon, Clouds are relevant.
- C: bar says "Aurora · Kp 2.0"; "Kp" is not explained, give it a tooltip ("Kp index: geomagnetic activity, 0 to 9").
- D: missing (Joe's rule: forecast-time control): no timeline at all. OVATION has the 30 to 90 minute nowcast only (`ovation_aurora_latest.json`), but NOAA SWPC also publishes 3-day Kp forecast (`noaa-planetary-k-index-forecast.json`), which could drive a time bar of Kp bars, and a 27-day outlook. Also missing: a Northern / Southern hemisphere switch (the view is fixed at the north pole), a visibility line ("how far south you can see it" is the OVATION viewline), a cloud-free score for a clicked place (stargaze layer already has the sum).
- E: base must be dark: glowing data. Currently streets.
- F: view centered on Canada/Greenland/Europe at zoom 2.3 (Atlantic); US/Alaska is cut off at the left, Japan and Australia (southern lights) not offered: add Alaska, Scandinavia, Iceland, Canada, New Zealand/Tasmania buttons.
Fix: catalog.js LAYERS aurora: `base: "dark"`; layer space.js aurora: add a time bar (now plus Kp forecast hours) and a hemisphere toggle in the bottom bar (`ctx.filters`).

### day-night
Verdict: FIX
- A: shows only the Sun marker; at load the night side is out of the frame (centered on Africa in daylight). Nothing wrong, but the page shows no shading at first sight.
- B: extras "Night Lights" and "True Color" are shown as one row named SATELLITE; the row label does not say what it holds.
- C: bar "Sun over 23°S 40°E" is clear. Row names: "SUN & MOON" / "SATELLITE": rename the second to "Night lights"? (ask Joe).
- D: missing: twilight bands (civil, nautical, astronomical) labeled, a time slider to move the terminator (24 h), city clocks, sunrise/sunset at a click (that is /sunrise-sunset-moon).
- E: dark base: the night shade needs a dark map to read well.
- F: global.
Fix: catalog.js day-night: view center toward the terminator (e.g. [100, 20]) so both day and night show at load; base dark; add a time slider in layer daynight.

### stargazing
Verdict: OK
- A: raster present with Poor to Excellent legend and a 0 to 24 h slider.
- E: current streets base is acceptable (colored field); dark would also work since the product is a night forecast. Optional.
- D: missing: Bortle / light pollution layer (a nightlights extra exists in the catalog; offer it here), moon rise/set; a clear-sky check for a clicked place is there via the forecast.
Fix: catalog.js stargazing: extras add "nightlights".

### rocket-launches
Verdict: FIX
- A: 30 launches listed, `launch-pads` has 22 features; the pad dots at load are 6 on the visible side, fine. The list's first row is a launch from 9 hours ago ("Success", T+9h) under "Soonest", mixing past and upcoming.
- B: extras Satellites and Sun & Moon are loosely related; the row called SKY EVENTS (this layer) is a bad name for rocket launches.
- C: row "SKY EVENTS" for `launches` should read "Launches". Status badges "Go", "TBC", "Success" are short and clear; "TBC" is jargon, hover "to be confirmed". Mission names truncated.
- D: missing: filter by provider (SpaceX, NASA, Rocket Lab, China...) and by rocket, a "previous launches" history and a year range, pad names on map, a live stream link, launch-visibility cone for the viewer (the Starlink train page exists).
- E: dark base: the launch map is a space page.
- F: global; the US (Florida, California), Europe (Kourou), Japan (Tanegashima), Australia, India: pads exist in the data; fine.
Fix: layer space2.js launches: label "Launches", move past launches to a separate sort; add a provider filter group.

### sunrise-sunset-moon
Verdict: FIX
- A: only 2 markers (Sun, Moon) and the moon phase line; no sunrise/sunset time appears until a click, so the page opens looking empty.
- B: the page has the row EXTRAS (1) which holds Stargazing only; a one-item Extras menu is low value.
- C: Previous / Today / Next: "Day" group label is missing in the bar (the group is called Day in code); fine.
- D: missing: a date picker (only previous/next day), golden-hour and twilight bands on the map, daylight length labels, polar day/night regions, moon phase calendar.
- E: dark base would make the sun and moon markers readable; also fine on streets.
- F: global click map; good.
Fix: page extras: add "daynight" so the terminator shows; add a date picker in layer space2.js sunmoon.

### solar-eclipses
Verdict: FIX
- A: 32 eclipses (309 features), good. Legend "Total / Annular" omits Partial, which are in the list (grey "P"); the first row is Feb 6, 2027 annular.
- B: extras Sun & Moon, Day & Night are fine.
- C: "Eclipse: Previous / Next" group label is clear.
- D: missing: the lunar eclipse page (different slug), a year range, local circumstances for the clicked place (the 2027 pages exist: src/eclipse2027-pages.js).
- E: streets is fine; dark would also work.
- F: global.
Fix: layer legend: add a Partial swatch.

### meteor-showers
Verdict: FIX
- A: only the next 5 showers are offered (Geminids, Ursids, Quadrantids, Lyrids, Eta Aquariids): code line 299 filters ZHR >= 10 and slices 5. Perseids, Orionids, Leonids, Taurids, Draconids cannot be picked until they are among the next 5.
- B: Extras (1) holds Stargazing; the page also has Clouds and Sun & Moon rows.
- C: "Meteor shower" group; the readout "Peak Dec 14 · 150/h · Moon 25%" is clear, "150/h" could say "meteors per hour".
- D: missing: all-year shower list with a date range, radiant position, best viewing hours for a clicked place, moonlight score.
- E: dark base (the overlay is a green-blue wash on streets).
- F: global.
Fix: layer space2.js meteors: remove `.slice(0, 5)` or add a "More" choice for a full-year list (extends, not removes).

### ozone-layer
Verdict: BROKEN
- A: failed request: 404 gibs.earthdata.nasa.gov/.../OMI_Ozone_DOAS_Total_Column/default/2026-12-04/... (tiles). Screenshot: a blank Antarctica, no color anywhere. The frame default is "Dec 4, 2026 −6 d" NOW. I tested the dates: Nov 28 and Nov 29 exist, Nov 30 to Dec 9 do not.
- B: row AURORA on an ozone page and Extras (1) = Stratosphere are loosely related; Aurora is not.
- C: legend "100 to 500 DU": "DU" needs a tooltip ("Dobson units"). The ozone hole is under 220 DU: add a marker on the legend.
- D: missing: a hole-area time series (a date range of the years), the 2026 vs average, a north/south switch (page opens centered on the south pole at [0, -75], good in season).
- E: streets now; dark or light: a colored scalar field on light, with quiet land.
- F: global.
Fix: layer gibs.js line 96 `ozone`: `lagDays` from 6 to 12 (or probe the newest date that returns a tile); same check for the other OMI/OMPS layers. catalog.js ozone-layer extras: drop "aurora", add "stratosphere", "so2".

### stratosphere
Verdict: FIX
- A: the swaths are patchy: wide gaps between ribbons (the MLS orbit tracks), only a third of the polar cap covered in the screenshot, over the Arctic hole at the pole. Not an error, but "relatively empty".
- B: row AURORA is unrelated; Extras (2) = Ozone, SO2.
- C: "Source: TEMPERATURE / OZONE" fine; "190 to 240 K" needs °C or a tooltip, unit "K" is unclear to most (show °C: -83 to -33).
- D: missing: polar vortex edge line, a map pole switch, 10 hPa level, sudden warming history, a date range, an interpolated polar view instead of ribbons.
- E: light base (colored field).
- F: global.
Fix: layer gibs.js stratosphere: fill the gaps with the previous day or use the MERRA-2 / GEOS reanalysis layer; legend in °C.

## Transport

### flights
Verdict: FIX
- A: 45 aircraft in view (94 features loaded) at zoom 7 on Kansas. Data fine. The default view is a close-up of the central US, not the world.
- B: extras "Airports", "Jet Stream", "Wind" are relevant; no clutter.
- C: bar "45 aircraft" only.
- D: missing: filter by altitude, speed, airline, type, on-ground; search by callsign or flight number (the usual first need); selected flight trail; airport departure/arrival board; flight route line.
- E: light/streets fine; dark is common for flight maps but not needed.
- F: US, Europe, Japan, Australia, Canada: global ADS-B, but the view opens only on the US; add region buttons.
Fix: catalog.js flights: view to [-30, 35] zoom 2.5 or the visitor's region; layer flights.js add a callsign search and altitude/speed groups.

### traffic-cameras
Verdict: FIX
- A: 8,157 cameras listed; clusters of 3.4k, 1.2k, 824, 806, 805 at load: fine.
- B: extra Flights is off-topic here (trains, transit would not be either); a camera page should offer "Traffic" and "Speed cameras" as extras.
- C: nine Region buttons (California, Finland, London, New Zealand, Hong Kong, Singapore, British Columbia, Austin, Calgary): clear. List shows the code "UK" badge and "TfL JamCam" as sub text.
- D: missing: country/state coverage: only 9 agencies. The usual US set (NY 511, Texas, Florida, Washington WSDOT, Oregon, Colorado), Japan, Australia (NSW, Victoria), Netherlands, Germany. Filters: agency, has video vs still, direction.
- E: streets; fine.
- F: US: 3 regions (California, Austin, no other state); UK: London only; Canada: BC and Calgary; Australia: none; Japan: none; Europe: Finland only.
Fix: layer cameras.js: more agencies; extras in catalog: replace "flights" by "traffic", "speed-cams" (add, never remove: ask Joe before dropping flights).

### speed-cameras
Verdict: FIX
- A: 23,287 cameras; the list shows 300 rows named "Speed camera / Details not mapped" (9 of 12 visible rows are identical). OpenStreetMap-based; fine.
- B: Extras (1) = plate cameras / traffic cameras collapsed, fine.
- C: "Details not mapped" repeated 300 times is noise; hide the second line when unknown or show the nearest town. "Community-mapped and incomplete" in the bar is an explainer sentence: move to a hover tooltip.
- D: missing: a Region group (UK, Netherlands, France, Germany, US, Australia): the page opens on UK/Ireland/France. Missing: speed limit filter, direction. Also fixed vs mobile cameras and average-speed zones.
- E: streets is right (roads).
- F: UK ok (opening view); Europe ok; US only red-light; Japan, Australia, Canada not mentioned: check coverage (OSM has them).
Fix: layer cameras.js speedcam: tooltip for the incompleteness note, region buttons.

### license-plate-cameras
Verdict: FIX
- A: 67,870 cameras, Brand group (All / Flock / Others); US opening view; good fullness.
- B: extras speed and traffic cameras are fine.
- C: page title "License Plate Camera Map" but the SEO title is "Flock Camera Map: License Plate Readers (ALPR)": the ALPR term is not in the on-page title. List rows say "License plate camera / Flock Safety · faces 88° (E)" fine. Same explainer note in the bar.
- D: missing: operator filter beyond brand (city/police), a state filter, camera count by state.
- E: streets, fine. F: the US only in practice; UK ANPR and Canada also exist in OSM data.

### traffic
Verdict: FIX
- A: notice "Finland traffic unavailable" at load; 686 sensors, all in the Netherlands (the only cluster visible); California and New South Wales are not in the opening frame; 0 incidents, list "No incidents here". The page looks empty at load.
- B: no extras (none offered); fine.
- C: title says "Live Traffic and Road Incidents" with 0 incidents; Region buttons Finland, Netherlands, California, New South Wales.
- D: missing: incidents source for the Netherlands (NDW) and California (Caltrans/CHP) so that the incident count is above 0; a US-wide layer (Google-style road speed is not open), UK (National Highways, DfT road data are open), Germany, Japan (VICS is not open). Road works, closures.
- E: light base (roads colored by speed): light streets is the correct neutral choice; set `base: "light"`.
- F: US: California only; UK none; Canada none; Europe: NL only; Australia: NSW.
Fix: catalog.js traffic: view [5, 52] zoom 6 at load (where the data is) or open on the first Region with data; investigate the Finland failure (layer transport.js, Digitraffic).

### ships
Verdict: FIX
- A: 843 ships, Baltic only. Title and description say "Live Ship Tracker" with no region; the source is Digitraffic AIS (Baltic). The world has no ship data.
- B: Region group has a single option (Baltic Sea): it should be a toggle or hidden. Ship type has "Other" which mixes search and rescue, tug and unspecified; the help text mentions Fishing but the filter has no Fishing.
- C: unnamed ships show as "MMSI 265530840": fine. "kn" unit is not explained (knots).
- D: missing: Fishing, Sailing, Military filters; a track line for a selected ship; port arrivals; speed/size filter; global AIS needs a new source (AISHub or aisstream.io: key; Norway Kystverket is open for Norway; US MarineCadastre is historical).
- E: light base (sea and land contrast): current streets is fine.
- F: Baltic/Finland only; Norway (Kystverket AIS, open, NLOD), Denmark (DMA, open), US coastal AIS: not offered.
Fix: catalog.js ships: title "Live Ship Tracker: Baltic Sea" (ask Joe); layer transport.js: add more AIS regions (Norway, Denmark) and a Fishing group.

### trains
Verdict: FIX
- A: 228 trains (347 features), Finland and Norway only: the title promises "Live Train Tracker". The list's first rows are freight and "Empty stock" trains 113 and 111 min late, and Norway's trains are only those that appear.
- B: Extras (1) = Ships and Traffic Cams: unrelated to trains; row ROADS is a layer toggle for traffic cams. A train page needs public transport, rail lines and stations, not ships.
- C: group "Region: FINLAND / NORWAY*" with Norway pre-selected although the whole map shows both; group "Trains: ALL / MOVING": label the second "Show". List badges "MV", "T", "S", "R13" are cryptic: add a tooltip ("MV = empty stock", "T = freight", "S = Pendolino"). Delay shown as "113 min late" is good.
- D: missing: filter by operator (VR, Vy, Go-Ahead, SJ), by type (passenger / freight / commuter), by delay (late only), by line; train number search; stations and rail lines layer; every country on the inventory above.
- E: light/streets is fine.
- F: US: only via Amtrak on the other page; UK, Japan, Europe, Australia, Canada: none on this page (see the inventory).
Fix: catalog.js trains: extras ["transit", "traffic-cams"] (swap ships for transit; ask Joe before removing ships), add a delay group (All / Late) and a Type group in layer transport.js trains, move Amtrak/VIA/Renfe into this page's Region list; rename the page "Live Train Tracker" with the countries in the tab.

### public-transport
Verdict: FIX
- A: 3,494 vehicles in the Netherlands at load (7,824 features); other regions appear only after a Region click or pan. `transit-lines` n = 0 at load.
- B: Extras (1) = Trains (Finland and Norway) and traffic cams; the Roads row is traffic cams.
- C: the bar overflows: the Region (12 buttons) and Type groups wrap onto three rows, cover the list tab and the bottom of the map, and the readout "3,494 vehicles" is squeezed into a 4-line column ("3,4 vehicl 94 es"). Region labels mix cities, a country ("Netherlands", "Spain" = Renfe trains only) and an operator ("Amtrak"). "SEATTLE" button = King County Metro only.
- D: see the inventory: no operator, line, delay or search filters; 29 of 41 feeds have no button; no stops layer; Type "Train" excludes the TripUpdates delay.
- E: light/streets fine.
- F: US: Seattle, Austin, Amtrak buttons (Milwaukee, St. Louis, Snohomish have none); UK none; Japan none (feeds exist, no button); Europe partial; Australia Brisbane, Adelaide (Cairns none); Canada Toronto, Calgary (Edmonton, Hamilton, Victoria none).
Fix: layer transport.js line 500 `regions`: add buttons for every feed in src/transit-feeds.js, make the Region group a two-level control (Country select + City select) so it fits one row; make the bar scroll horizontally or collapse on overflow; put the vehicle count first.

### ev-charging
Verdict: BROKEN
- A: failed request 404 /data/ev/manifest.json; the list says "Charging station data is not published yet", 0 stations, the map is empty. In catalog.js the page has `hidden: true` ("a stub until the Open Charge Map key is set": pipeline/ev/build-ev.mjs), so it is out of menus and the sitemap.
- B/C: fine for a stub.
- D: when it goes live: filter connector (CCS, CHAdeMO, Type 2, NACS), power (kW), network, availability; AFDC for the US is public domain and keyless-ish (NREL key); EU: Open Charge Map.
- E: streets. F: none yet.
Fix: either set the OCM key and run the pipeline, or make the route return a 404 page; keep `hidden` until then. Joe's decision (ask Joe).

### airport-weather
Verdict: OK
- A: 5,117 reports of 12,122 airports (METAR current), flight category colors VFR/MVFR/IFR/LIFR, plenty of dots across the US and Caribbean.
- B: extras Flights, Clouds, Wind, Satellite are relevant.
- C: Group "Flight category" labels are industry standard; add tooltips: "VFR: visual, IFR: instrument". Bar "5,117 reports · 01:11 AM" has no timezone.
- D: missing: TAF forecast, a wind barb, runway data, ceiling/visibility filter; SIGMET/AIRMET polygons; a search by ICAO.
- E: streets at load; light is slightly better for the colored dots.
- F: US, Canada, Europe, Japan, Australia all in the METAR data; view opens on the US only.

## Radar by country (18 pages)

Common: base is light on all 18 (correct for colored radar). All 18 show the legend (Light to Heavy, Snow) and a 15-step timeline with NOW. Layer rows, view, and extras by page:

| Page | Radar source (per radar-regions.js) | Rows shown | Official warnings | HD | Satellite | Lightning |
|---|---|---|---|---|---|---|
| US | LibreWXR + NOAA MRMS (extra, off at load) | Radar, Warnings (US Alerts, not on) | yes | extra | no | no |
| Canada | LibreWXR + ECCC (extra, off) | Radar, Warnings | yes (ca-alerts) | extra | no | no |
| UK | OPERA | Radar, Warnings (UK, IE, floods) | yes | n/a | no | no |
| Europe | OPERA | Radar, Warnings (UK and IE only) | no (MeteoAlarm exists) | extra (Germany only) | no | no |
| Germany | OPERA + DWD HD | Radar | no (DWD exists) | extra | no | no |
| Japan | LibreWXR + JMA HD | Radar, Storm Tracks | no | extra | no | no |
| Australia | satellite estimate | Radar, Fires, Earthquakes | partial (fires and warnings, ads false) | no | no | no |

### us-weather-radar
Verdict: FIX
- A: radar visible (the east coast and Pacific Northwest); no warning polygons drawn in the screenshot (US Alerts not on at load), no HD radar (only `radar-f9/f10` sources), so the national picture is the soft composite. The description promises "rain and snow across the United States".
- B: only Radar and Warnings rows; clean. The extras hdradar, alerts, forecast sit inside those rows.
- C: legend "Light/Heavy" with "Snow": fine. Time bar "−10 min" to NOW.
- D: missing on a US page: HD radar on by default, storm-based warnings on by default (`storm-warn` layer exists and the /radar page switches it on), SPC outlook and watches (offered on /radar as `spc`), lightning (GOES GLM, built, not offered), GOES satellite, storm reports (`storm-reports` layer exists), radar site (NEXRAD) markers and a single-site mode, a "past 2 h" loop is present.
- E: light: correct.
- F: US only. Extend with Alaska, Hawaii and Puerto Rico buttons (view is the lower 48).
Fix: catalog.js generated page: add `on: ["hdradar", "storm-warn"]` for us-weather-radar (src/radar-regions.js `extras`: add "storm-warn", "spc", "satellite", "storm-reports", and "lightning" once it is in LAYERS).

### canada-weather-radar
Verdict: FIX
- A: radar visible, much of it over the US (the view is centered at [-95, 52] zoom 3.1, which is a wide globe showing the US east coast, Hawaii and Spain at the edges): the Canadian prairies and the north show light-green speckle (clutter or satellite estimate).
- B: Radar and Warnings rows. No HD on at load.
- C/D: missing: ECCC lightning (the WMS layer `Lightning_2.5km_Density` is already in lightning.js), hdradar on by default (ECCC 1 km is on the page's own `hd: true`), satellite (GOES East/West), wildfire smoke and the Canadian fire layers (cwfis exists in the catalog), road weather, weather alerts by province.
- E: light. F: Canada only.
Fix: radar-regions.js canada: view center [-96, 56] zoom 3.3; `on: ["hdradar", "ca-alerts"]`; extras add "satellite", "lightning".

### mexico-weather-radar
Verdict: OK
- A: satellite estimate, patchy but the day is dry; Mexican radar is not open (documented in radar-regions.js facts).
- D: missing: SMN warnings (no open feed in code), hurricane tracks present (Storm Tracks), satellite (no, extra exists but not offered; Brazil has it).
Fix: add extras "satellite" and "warnings" (World Warnings has no Mexican feed; none).

### brazil-weather-radar
Verdict: OK
- A: satellite estimate, patchy; extras Satellite is present.
- D: missing: INMET warnings (`br-` not in warnings-feeds; Brazil's SEDEC was left out for size), storm tracks (Atlantic), lightning (GOES-East covers Brazil).
- E: light. F: n/a.

### uk-weather-radar
Verdict: FIX
- A: radar is solid; the page shows the UK dry and the heavy rain over the Netherlands and Germany. Fine.
- B: rows Radar, Warnings: the Warnings row mixes UK warnings, Irish warnings and England floods; clear.
- C: fine.
- D: missing: lightning (no UK lightning source in lightning-sources.md besides the derived EU one: check the file), satellite, Met Office rainfall radar for NI/Scotland detail, SEPA (Scotland), NRW (Wales) and Northern Ireland flood warnings (only England floods are offered: "UK Floods" is titled "UK Flood Warnings (England)", mismatch between the page "UK" and the layer), river levels (rivers layer exists).
- E/F: light; UK only. The label "UK Floods" should say "England Floods".
Fix: radar-regions.js uk: extras add "satellite", "rivers"; layer label "UK Floods" to "Floods (England)" in catalog.js line 98 (a rename: ask Joe).

### ireland-weather-radar
Verdict: FIX
- A: radar visible; a single orange blob over Dublin looks like a known artifact (ground clutter, a radar "hot spot" at the Dublin radar), checked in the screenshot with no rain around it.
- B/C: extras ie-warnings, uk-warnings fine.
- D: missing: Met Eireann warnings are present; the Irish lightning, satellite, OPW river levels (waterlevel.ie).
- E/F: light. Northern Ireland is in view and covered by the UK feed.
Fix: radar-regions.js ireland: add "rivers"; check the Dublin spike (layer radar.js, clutter filter).

### europe-weather-radar
Verdict: FIX
- A: radar covers France, Benelux, Germany, UK, Scandinavia; Iberia, Italy, the Balkans and Turkey show no echoes at all (blank in the screenshot and on the Spain and Italy pages): confirm it is dry weather and not missing national radars (OPERA gaps).
- B: rows Radar, Warnings; the Warnings row has only UK and Irish warnings, so a Europe page offers warnings for 2 of ~30 countries.
- C/D: missing: MeteoAlarm Europe-wide (the `warnings` layer with `ma-*` feeds for 30+ countries, which the /europe-weather-warnings page already uses), DWD HD (Germany, offered as extra), lightning (EUMETSAT MTG-LI is open; DWD's is regional), satellite, storm tracks / European windstorm names.
- E/F: light. Europe view fine at zoom 3.5.
Fix: radar-regions.js europe: extras add "warnings", "satellite", "gdacs"; keep the existing two.

### germany-weather-radar
Verdict: FIX
- A: good detail (DWD in HD).
- B: single row "Radar" (title case differs from the other pages' uppercase labels; same label style anywhere else is uppercase from CSS: this one is "Radar" where the others show RADAR: inconsistent only in the JSON, ignore if CSS-uppercased).
- C/D: missing: DWD warnings (`de-dwd` feed is in src/warnings-feeds.js; the DWD WMS warnings), DWD lightning (`Blitzdichte` is built into lightning.js), satellite, pollen (exists for Europe), the 5-minute nowcast.
- E/F: light, Germany.
Fix: radar-regions.js germany: extras add "warnings", "lightning" (once in LAYERS), "satellite".

### france-weather-radar
Verdict: FIX
- A: radar blank over the south and west (dry day? the Spain page is also blank); the radar is OPERA.
- B: single row Radar. Extras: forecast, hdradar (hdradar here is the neighbor Germany's: the page extras list `hdradar` but France is not in HD coverage; `hd: false` in radar-regions.js, so that extra shows nothing in France).
- D: missing: Meteo-France vigilance (via MeteoAlarm `ma-fr`), lightning, satellite.
Fix: radar-regions.js france: replace the extra "hdradar" with "warnings" (France is outside HD coverage; keep the layer but ask Joe), add "satellite".

### italy-weather-radar
Verdict: FIX
- A: echoes only in the north and the Balkans, the rest blank. Code comment says Italy's DPC tiles are in the radar layer (CC BY-SA 4.0); the screenshot shows none over Italy's own territory: verify DPC loads.
- B: single row; D: missing: MeteoAlarm Italy (`ma-it`), lightning, satellite.
Fix: radar-regions.js italy: extras add "warnings", "satellite"; test the DPC tiles.

### spain-weather-radar
Verdict: FIX
- A: no radar echoes at all over Spain, Portugal, Morocco in the screenshot; `source` says "AEMET radars as part of OPERA", but AEMET is not confirmed in the composite on the Europe page either. Verify it is dry and not missing.
- B/D: missing: AEMET warnings (`es-aem` is in warnings-feeds.js, `ma-es` not present; `ma-pt` is), lightning, satellite; Portugal.
Fix: radar-regions.js spain: extras add "warnings", "satellite"; verify the source in research/weather-sources.md.

### netherlands-weather-radar
Verdict: FIX
- A: excellent detail; the map is mostly Germany and Belgium because zoom 6.6 around [5.3, 52.2] is wide.
- D: missing: KNMI warnings (`ma-nl`), lightning, buienradar-style 2 h nowcast (the forecast extra is the point forecast).
- B: single row Radar.
Fix: radar-regions.js netherlands: extras add "warnings"; zoom to 7.0.

### japan-weather-radar
Verdict: FIX
- A: radar good over Japan; patches of blocky satellite estimate over the Korean peninsula and the Pacific east of Japan (square, stair-stepped edges in the screenshot): the HD extra is not on, so this is the composite plus a satellite blend.
- B: rows Radar, Storm Tracks.
- C/D: missing: JMA warnings and advisories (no JP feed in src/warnings-feeds.js; JMA's bosai JSON is open: N), JMA HD radar is available as `hdradar` extra but is not on at load, lightning (Himawari has none; LIDEN is not open), earthquake early warning: the quakes page exists (Japan earthquakes has its own page), tsunami, volcano alerts (layers `tsunami`, `volcanoes` exist), typhoon tracks (present).
- E/F: light. Japan only.
Fix: radar-regions.js japan: `on: ["hdradar"]`, extras add "tsunami", "volcanoes", "quakes"; new source: JMA warnings JSON.

### taiwan-weather-radar
Verdict: OK
- A: patchy, but the weather is light. Rows Radar and Storm Tracks. D: missing: CWA warnings (no feed), lightning.
- F: n/a.

### philippines-weather-radar
Verdict: OK
- A: light echoes (satellite estimate where radar is not open). Rows Radar and Storm Tracks. D: missing: PAGASA warnings (no feed); typhoon tracks present.

### malaysia-weather-radar
Verdict: FIX
- A: radar good (composite) over Malaysia, Sumatra and Borneo.
- B: the extra "sg-rain" (Singapore Rain) is Singapore's layer on a Malaysia page; the row is not shown in the screenshot (single row Radar), so the extra is hidden or merged into the Radar row; check that it appears.
- D: missing: MET Malaysia warnings (not in warnings-feeds.js), the flood layer for Malaysia, typhoon tracks.
Fix: radar-regions.js malaysia: extras add "storms", "gdacs".

### australia-weather-radar
Verdict: FIX
- A: sparse, patchy echoes (a satellite rain estimate): Australia's BoM radar is not reusable (documented in radar-regions.js). The coverage looks "relatively empty" for the biggest country on the six top regions.
- B: rows Radar, Fires, Earthquakes: "Fires" and "Earthquakes" are not rain-related; Earthquakes does not belong to a weather radar page. The warnings that matter (BoM severe weather, flood, fire danger) are absent. Per "only add, never delete": ask Joe before removing "au-quakes".
- C: "Fires" row is the layer "Australia Fires" whose title is "Australia Bushfires and Warnings".
- D: missing: official warnings (state feeds: NSW RFS, Victoria VicEmergency, QLD, SA CFS, WA DFES are open; the Victoria one is in au-fires), BoM-free radar alternatives: none open, so add satellite (Himawari) and lightning (Himawari-9 does not carry it), cyclone tracks (BoM TC warnings via storms layer), flood (`floodmap`, `glofas`).
- E: light. F: Australia only.
Fix: radar-regions.js australia: extras replace "au-quakes" with "satellite", "storms", "warnings" (ask Joe about au-quakes; it can stay as an extra but should not occupy a main row), `on: ["au-fires"]`.

### india-weather-radar
Verdict: FIX
- A: nearly blank: a faint green patch over the northwestern Himalaya and nothing over the subcontinent in the screenshot (winter dry season, satellite estimate): consistent with the source, but the page looks empty.
- B: rows Radar, Warnings, Storm Tracks: fine.
- D: missing: IMD district warnings (the layer is India Alerts from NDMA SACHET, `ads: false`), IMD radar (not open), satellite (INSAT), lightning (not open), air quality overlay (a pollution page exists), monsoon onset line.
- E/F: light. Note: the view is centered at [80, 22.5], good.
Fix: radar-regions.js india: extras add "satellite", "aerosol".

## Radar consistency findings (all 18)
- Warnings coverage is uneven: US, Canada, UK, Ireland, India have it; Europe has 2 of ~30; Germany, France, Italy, Spain, Netherlands, Japan, Australia, Taiwan, Philippines, Malaysia, Mexico, Brazil have none, yet `warnings` (MeteoAlarm `ma-*`, `de-dwd`, `es-aem`, `fi-fmi`, `no-nmi`, `ie-ims`, `kr-kma`, `hk-hko`, `th-tmd`, `id-mga` and others) is already built.
- Satellite is offered on 1 of 18 pages (Brazil). Lightning on 0 of 18 (layer not in LAYERS).
- HD radar: US, Canada, Germany, Japan list it in extras but it is not on at load; France lists it although it is outside HD coverage.
- Row names mix "Warnings", "Storm Tracks", "Fires", "Earthquakes", "Satellite": fine as layers but Australia's two non-weather rows stand out.
- Labels: "Light / Heavy" legends and "NOW" are consistent; the Japan/Australia/EU time bar shows "1:20 AM" without "−10 min" (the US/CA/UK frames show "1:10 AM −10 min"): the two groups differ in step and in label.
- The six top regions: US (needs HD, warnings, SPC, lightning, satellite at load), UK (needs satellite, lightning), Europe (needs MeteoAlarm), Japan (needs JMA warnings), Australia (no radar, no warnings), Canada (needs HD, lightning, satellite). All six exist as pages.
