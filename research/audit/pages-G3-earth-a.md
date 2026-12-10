# Audit G3 earth (first half): 31 pages (2026-12-10)

Counts: OK 9 / FIX 21 / BROKEN 1 (zip-code-map opens blank). All 31 screenshots and JSONs looked at. No failed requests and no console errors on any page (apart from crawl noise).

## Ten most important issues
1. zip-code-map: opens as an empty map. Dots start at zoom 4.5 (`civic.js` zip-codes, `minzoom: 4.5`) but the page opens at zoom 3.4; the crawl shows `zip-codes` n = 0 and the panel is only "◀×". Open zoomed in, or show something (state-level counts) at the national view.
2. tornado-history-map: no date range slider. Only eight decade toggles (all on), so 73,458 tornadoes become one dark brown blob. The bottom bar also wraps to two rows and the map is cut short (map ends y=758). Add a two-handle year slider 1950-2024 plus a state filter.
3. storm-reports-map: one year only, and the year is never shown ("The year's reports", list dated 2025). Needs a year selector and a two-handle date slider (day of year), plus a state filter.
4. Regional equivalents are missing almost everywhere: 14ers, highest points, stadiums, hot springs, tornadoes, storm reports, congressional districts, elections, area codes, ZIP codes are US-only. No UK/Japan/Europe/Australia/Canada versions (see per page).
5. The six continent pages (europe/africa/asia/south-america/north-america/oceania-countries-map) all open with the filter on ALL and the list of all 242 countries. The Europe page lists Afghanistan first. Preselect the page's continent and zoom to it.
6. Oceania page opens on a 3D globe with black space; Europe is flat. Inconsistent first view across sibling pages; use a flat view for all continent pages.
7. wind-farms-map: duplicate entries ("Vineyard Wind" twice) and the state shows "NA" ("NA, United States"). Clean the data and hide "NA".
8. solar-farms-map: source has 26,838 features but the bar says 13,993 farms, and the opening globe shows very few points over Europe, Africa and the Middle East. Check that the filter (50 MW+?) is not hiding the smaller farms by default.
9. us-presidential-election-results-map: only five elections (2008-2024), no slider, legend has no scale (just "Republican ... Democratic").
10. stadiums-map: very long title; badge says "CFB" but the filter says "COLLEGE" (basketball arenas missing); only North America (no Premier League, NPB, AFL/NRL, Bundesliga).

## Pages

### countries-map
Verdict: FIX
- D: Missing filters: region/subregion, population range, landlocked, island. Only Continent. Missing layer: capitals as points (data is in code: `countries-pt`).
- B: Extras "Time zones" and "Plates" (tectonic plates) on a political map: plates is unrelated. Ask Joe before dropping; move to the time zones group only if he agrees.
- C: "Maps" tab next to the title and "EXTRAS 2" fine. List rows show a continent for some ("Europe") and the capital for others; make every row "Capital · continent".
- E: base streets (opens on globe, space background). Fine; light is quieter for colored country fills, but visitor choice wins.
- F: Global, OK.
Fix: `atlas.js` countries: add Population and Area range filters and a Region filter; `catalog.js` page countries-map: keep extras but make list rows uniform.

### europe-countries-map
Verdict: FIX
- A/B: Filter group "Continent" opens on ALL and the list shows 242 countries starting with Afghanistan, although the map is zoomed on Europe. The tabs AFRICA/ASIA/... on a Europe page are unrelated.
- D: Missing EU / Schengen / Eurozone / NATO membership filter; sub-region (Western, Eastern, Nordic) filter.
Fix: `catalog.js` page europe-countries-map: add a `params` value (e.g. continent: "Europe") so the filter opens on EUROPE; add group "Membership" (EU, Eurozone, Schengen, NATO) with data from the code's country list (needs a small new field).

### africa-countries-map
Verdict: FIX
- A/B: Same as Europe: filter on ALL, list starts with Afghanistan/Åland. Opens on a 3D globe with black space.
- D: Missing African Union / region (North, West, East, Central, Southern) filter.
Fix: preselect continent Africa; add Region group from the existing region field.

### asia-countries-map
Verdict: FIX
- A/B: Same as Europe (filter ALL, whole world list).
- D: Missing sub-region (East, South, Southeast, Central, West) filter; ASEAN.
Fix: preselect continent Asia; Region group.

### south-america-countries-map
Verdict: FIX
- A/B: Same as Europe.
- D: Missing Mercosur / Andean group; territories (French Guiana, Falklands) flagged.
Fix: preselect continent South America.

### north-america-countries-map
Verdict: FIX
- A/B: Same as Europe. Also this page should show US states / Canadian provinces / Mexican states as a companion layer; only countries now.
- D: Missing sub-region (Caribbean, Central America) filter.
- F: Canada and US covered as countries only; no province layer.
Fix: preselect continent North America; Region group; offer a provinces/states extra (needs new source for Canada/Mexico, Natural Earth admin-1 is already used for India/US).

### oceania-countries-map
Verdict: FIX
- A/B: Same as Europe. Opens on a 3D globe in black space with Australia in the middle: fine, but different from the flat Europe page.
- D: Missing Melanesia/Micronesia/Polynesia filter; Australian states layer.
- F: Australia only as one country; add Australian states and territories (new page or extra).
Fix: preselect continent Oceania; Region group.

### continents-and-oceans
Verdict: OK
- C: The list badges "C" / "O" are unclear on their own; use "Continent"/"Ocean" tooltip or icons (tooltip only).
- D: Extras "Plates" fine here. Missing: countries per continent count and population columns in the list (only Name and Area).
- E: base streets on a globe; fine.
Fix: `atlas.js` continents: add Population column if data exists (optional).

### us-states-and-capitals
Verdict: FIX
- A: 51 rows (50 + DC) fine; opening view hides Alaska and Hawaii (map is cropped to the lower 48); the Alaska dot is not seen at first.
- D: No filters at all. Missing: region (Northeast, South, Midwest, West), admission year, state flag/nickname columns, a territories extra (Puerto Rico, Guam, etc.; the 5 territories have capitals).
- C: The map shows state codes and black capital dots; capital names do not show until you zoom. Labels of the capital dots are missing at the opening zoom.
- F: US only. Equivalents missing: Canada provinces and capitals, UK countries/counties, Japan prefectures, Australia states and capitals, European countries by capital. India states exists, which shows the pattern is possible: add `canada-provinces-map`, `australia-states-map`, `japan-prefectures-map`, `uk-counties-map` (Natural Earth admin-1, already in code for India/US).
Fix: `catalog.js` page us-states-and-capitals: add `Region` filter and capital labels at zoom >= 3.5; add the four regional state pages listed above.

### india-states-map
Verdict: OK
- D: Filter "Type" (States / Union Territories) good. Could add Region (North, South, East, West).
- F: Cross-reference: this is the only non-US states page; see the others above.
- E: streets, fine.
Fix: optional Region group.

### latitude-longitude-finder
Verdict: OK
- A: Empty until the user searches or clicks; expected.
- C: Panel header "LATITUDE LONGITUDE" should be "Latitude and Longitude". "Lat DMS / Lng DMS" are short but understandable.
- E: globe in space with streets; fine.
Fix: `catalog.js` panel title wording only.

### distance-between-cities
Verdict: OK
- A: No default example (empty); showing an example (New York to London) would prove the tool at once.
- D: Missing: unit toggle (mi / km / nautical mi), driving distance not needed.
- C: Panel title "CITY DISTANCE" vs page title "Distance between cities": make equal.
Fix: add a unit toggle group `Unit: mi | km | nmi` in the distance layer.

### antipodes-map
Verdict: OK
- C: "Is" rows are cut ("Is" with nothing, meaning "Is: Ocean / land") and unclear. Rename "Is" to "Located in" or "Land or ocean".
- D: Missing: show both points on the map at opening (starts empty).
Fix: antipodes layer file: label "Is" -> "Located in".

### true-size-of-countries
Verdict: OK
- A: Opens with only "Click a country"; an explainer sentence in the UI (Joe's rule: labels only). It is short; keep as tooltip text or an example country pre-selected.
- D: Missing: drag the country, show area numbers, compare two countries.
- E: terrain-style base (opaque); fine.
Fix: preselect e.g. Brazil or Australia so the page is not empty at first look (`gt-ts-copies` n = 0).

### us-presidential-election-results-map
Verdict: FIX
- A: Only 2008, 2012, 2016, 2020, 2024; list includes a row "US United States" (total) counted as the 52nd of "52 STATES". The title says "52 STATES" (51 + total).
- C: Legend is "Republican ... Democratic" with no margin scale; add "+30 / 0 / +30" ends. Column "EV" is an unexplained code (electoral votes); tooltip.
- D: Missing: year range back to 1976 or 1789, county-level view, swing vs previous election, third-party filter, Maine/Nebraska district split.
- F: US only. Equivalents: UK general election by constituency (data exists as open data), Canada federal ridings, Australia electorates, Japan prefectures. Add as new pages.
Fix: `elections.js`: add earlier years (1976-2004) as more options on the "Election year" group; fix the title to "51 STATES" + total row; legend numbers.

### flight-path-map
Verdict: OK
- A: Empty until two airports are typed. Show one example route at opening.
- C: "Straight line" checkbox is unclear; rename "Compare with straight line".
- D: Missing: distance and flight time readout (check after input), airports layer under the line, units.
Fix: flight-path layer: label "Compare straight line"; preload "LAX to LHR".

### flight-duration-map
Verdict: OK
- A: Empty at opening ("Or click the map."). An explainer sentence in the panel; change to a placeholder only. Rings n = 0 until origin is chosen.
- D: Missing: cruise speed setting; airports layer.
Fix: preselect an origin (user location or JFK) so rings show at once.

### congressional-district-map
Verdict: FIX
- A: 437 rows (435 + territories?) and the bar says 218 R, 216 D, 3 other: that totals 437 and the list says 437 districts; the real House has 435 voting seats plus 6 delegates; check whether it is 119th Congress with vacancies. Texas appears grey (no data) in the screenshot: a gap. `congress-districts-pt` n = 0.
- C: Group "Find a state or member" with option "FIND" is a button, not a filter group: confusing. Party names "DEMOCRAT" -> "Democratic".
- D: Missing: state filter, Congress number (118th, 119th), committee, margin of victory, term count; Senate pane (two per state).
- F: US only. Equivalents: UK parliamentary constituencies, Canada ridings, Australia electorates.
Fix: check Texas polygon source in the district file (grey = missing); `civic.js` congress-districts: add State dropdown group.

### zip-code-map
Verdict: BROKEN
- A: Blank at open. Crawl: `zip-codes` n = 0, panel text is only "◀×", bar says "33,791 ZIP areas" but nothing is drawn (dots minzoom 4.5, page zoom 3.4).
- B: The side panel has no list or tab at all; "FIND" is the only control.
- D: Missing: boundaries (ZCTA polygons) at zoom 8+, state filter, population filter.
- F: US only. Equivalents: UK postcode districts, Canada FSAs, Australia postcodes, Japan postal codes (7-digit).
Fix: `civic.js` zip-codes: lower `minzoom` to 3 (clustered dots, as hot springs does) or set the page view to a zoomed-in default; add state filter; add `List` tab. Add UK/Canada/Australia postcode pages (needs new source).

### area-code-map
Verdict: FIX
- A: 370 codes, 65,223 line features; fine in the screenshot. Dense point cloud at national view.
- C: List columns "CODE / STATE / PLACES": state text shows multi-state strings ("Connecticut, New York"); "places" unexplained.
- D: Missing: Canada and Caribbean (same NANP system; the page shows Canadian map but no codes), overlay codes marked, filter by state.
- B: Extra "Time zones" is related; OK.
- E: streets fine.
- F: US only. Canada area codes (NANP) missing though Canada is on the map. UK/Australia/Japan have different dialling plans: UK STD codes, Australian area codes, Japanese area codes are possible new pages.
Fix: add state filter group; add Canadian area codes to the layer (new data needed).

### power-plants-map
Verdict: FIX
- A: Global, 38,843 plants, OK.
- B: Fuel group shows 10 chips with no "ALL" option, while Size has ALL: inconsistent. Size options "100 MW+" and "1 GW+" fine.
- C: Fuel chips "BIO", "GEO", "OTHER": rename "Biomass", "Geothermal". List header "300 LARGEST PLANTS" good. Bar "5.8 TW" good.
- D: Missing: country filter, year commissioned (slider 1900-2025), capacity factor, status (under construction, retired); transmission lines extra; "Newest" sort exists.
- E: Opens on streets with black space; light base recommended (many colored dots would stand out; reason: colored markers on a quiet base).
- F: Global covers all six. A UK/Japan/Europe/Australia/Canada quick filter (country jump links) would help.
Fix: `catalog.js` page power-plants-map: `base: "light"`; add a "Country" select and a year slider; rename BIO/GEO.

### nuclear-power-plants-map
Verdict: FIX
- A: 255 plants (176 operating, 14 building, 65 shut down): fine.
- B: Only one filter, "Status" with three toggles (no ALL); acceptable.
- D: Missing: reactor count, type (PWR/BWR), startup year slider, country filter, uranium mines / enrichment facilities (new source), shutdown year.
- C: "Newest" sort fine.
- E: Opens on streets; light base would show green/orange/grey dots better.
- F: Global covers all six.
Fix: add `Country` filter and a year slider (commissioned year); `base: "light"`.

### wind-farms-map
Verdict: FIX
- A: 6,091 farms with 350 GW; duplicates ("Vineyard Wind" twice, "Wagon Wheel Wind" twice, "Vineyard Wind" listed with state "NA"). The map is heavily US-centered at the opening view.
- B: Only Size group; no fuel-like second group needed.
- C: "NA, United States" shows a bad state code. "300 LARGEST FARMS" ok.
- D: Missing: offshore vs onshore filter, year built slider, turbine count, wind speed overlay (wind speed layer exists elsewhere in the site: link as extra).
- E: streets; light base for cyan dots.
- F: Opens centered on the Atlantic; UK offshore (Hornsea) and Germany visible; Japan, Australia and Canada barely visible at the globe view. Check data coverage: Japan and Australia show no points at the opening view because they are off-globe; set the view to open on a flat world map.
Fix: wind data builder: dedupe by name+lat/lon, blank "NA"; add Onshore/Offshore group.

### solar-farms-map
Verdict: FIX
- A: Source has 26,838 features but the bar says 13,993 farms and the globe shows only about 25 dots in the visible hemisphere (Asia, Spain). Europe, US and Australia are on the far side. Suspiciously sparse for the visible part.
- D: Missing: PV vs CSP type, year slider, country filter, irradiance overlay.
- C: "ALL / 50 MW+ / 200 MW+" ok.
- E: streets; light base.
- F: Same globe-view problem as wind: open on a flat world view so all six regions are visible.
Fix: confirm the default Size = ALL really draws all 26,838; set view {center:[10,30],zoom:1.8} to a flat projection or move to the US/Europe.

### us-14ers-map
Verdict: FIX
- A: Colorado 58; "ALL US" 131 peaks (only 58 CO named, rest AK/CA/WA); fine.
- B: Three groups "List", "Show", "Find a peak": "Find a peak: FIND" is a button.
- C: "List: COLORADO 58 / ALL US" mixes a label with a count; show "Colorado (58)".
- D: Missing: difficulty class (Class 1-4), route length, trailhead, prominence, ranges filter; terrain layer.
- E: Currently outdoors-like streets; satellite or terrain would suit.
- F: US only. Equivalents: Scotland Munros (282), England Wainwrights, Canada's 11,000 ers, Japan's 100 Famous Mountains, Australia's Seven Summits (Kosciuszko), Alps 4000ers for Europe. Munros and 4000ers have open data (Database of British and Irish Hills, Wikidata).
Fix: `catalog.js`: add `munros-map`, `alps-4000ers-map`, `japan-100-mountains-map`; add Class filter.

### highest-points-by-state-map
Verdict: FIX
- A: 50 rows; fine. "0 of 50 visited" fine.
- C: Legend "0 ft ... 20,310 ft" fine; units ok. Sort "ELEVATION / STATE / NAME" fine.
- D: Missing: prominence, county high points, state lowest points, mountain range filter, "easy to hike" filter.
- E: streets; opens on a rotated globe so Alaska and Hawaii fall at the edge. Use satellite/terrain.
- F: US only. Equivalents: highest points of UK nations and counties, Japanese prefectures, Australian states, Canadian provinces, European countries (country high points).
Fix: add `country-high-points-map` (highest point of every country; data from Wikidata) and `canada-provinces-highest-points`.

### stadiums-map
Verdict: FIX
- A: 289 venues; North America only (includes Canadian clubs).
- B: Group "League" plus "Find a stadium" button.
- C: Title is 8 words long: "NFL, MLB, NBA, NHL, MLS AND COLLEGE STADIUM MAP" -> "US Stadiums Map". Badge "CFB" vs filter "COLLEGE": make consistent (the data seems to be only college football).
- D: Missing: capacity range, year opened, college basketball arenas, minor leagues, "visited" toggle like highest points.
- F: Equivalents missing: Premier League / Football League stadiums (UK), Bundesliga/La Liga/Serie A (Europe), NPB baseball (Japan), AFL/NRL (Australia), CFL/NHL arenas in Canada (partly there).
Fix: `catalog.js` title; add stadium sets for UK football and Europe (new source, Wikidata).

### ski-resorts-map
Verdict: FIX
- A: 3,350 ski areas, OK; list is sorted by Name starting with Cyrillic and quote marks (first row is "Амирсай"): odd first impression; default sort should be Lifts (biggest first).
- B: Fine: Size + Find.
- C: Size chips LARGE/MEDIUM/SMALL do not say what they mean (lifts count?). Tooltip.
- D: Missing: country filter, vertical drop, snow cover layer (snow depth layer exists elsewhere), season.
- E: opens on a globe with streets; satellite or terrain would suit; at least light.
- F: Global, includes Europe, Canada; Japan and Australia on the far side of the globe at opening.
Fix: default sort Lifts; add Country filter and a "Snow depth" extra.

### hot-springs-map
Verdict: FIX
- A: 1,656 springs, US only (NOAA). Includes entries with odd names ("[Soda Lake Area]", "[Upper] Frisco Hot Spring").
- B: Fine.
- C: List header "TEMPERATURE" shows both °F and °C: good. Clean the bracketed names.
- D: Missing: state filter, access (public / resort), developed vs wild.
- E: streets; satellite/terrain suits.
- F: Missing UK (Bath), Japan (onsen: thousands, very popular), Iceland/Europe (spa towns), Canada (BC hot springs), Australia (NZ close). Japan onsen are the most obvious missing page: open data exists (Japan National Tourism, OSM `natural=hot_spring`).
Fix: extend `hot-springs` layer to OSM global; or add `onsen-map`; add State filter.

### tornado-history-map
Verdict: FIX
- A: 73,458 tornadoes since 1950, US only. At opening everything is drawn at once: dark mass.
- B/C: Bottom bar wraps to two rows (decades then ratings), map gets only 758 px tall. "?" rating chip is unclear (unknown rating); label "Unrated". Decade chips "50S" -> "1950s".
- D: Needs a two-handle YEAR range slider (1950-2024). Add: state filter, path length filter, deaths filter, season (month) filter, and heat/density mode; tornado watch/warning layer. Data is in code (year per row, `decadeIndex`).
- E: streets; light base for dense dots.
- F: Missing: UK/Europe tornado database (ESWD), Canada (Northern Tornadoes Project), Australia, Japan (JMA). Canada is feasible (NTP open data 1980-).
Fix: `hazardhistory.js` tornado-history: replace the decade chips with a two-handle year slider via `ctx.timeline`/`ctx.filters` range; set the dots to smaller radius and lower opacity at national zoom; shorten the bar (put ratings first or make the bar one row).

### storm-reports-map
Verdict: FIX
- A: 33,077 reports of 2025; the year is not shown anywhere on the page. Casualties: "39 kt wind, California, 8 deaths" looks wrong (wind below severe threshold) check data.
- D: Needs a date range slider (from/to day) plus a year selector; add state filter, magnitude filters (hail size, wind speed), "today's reports" link to the live SPC page. Multiple years of archive are in the file naming (`storm-reports-<year>-...`), so a year picker is cheap.
- C: "CASUALTIES / SIZE / NEWEST" fine; Month row of 12 chips is long; "Type" group fine.
- E: streets; light.
- F: US only. Europe: ESWD severe weather reports; Canada: NTP; Japan: JMA tornado reports. Not easy; mention as later.
Fix: `hazardhistory.js` storm-reports: add `YEAR` select (2015-2025) and two-handle date slider replacing the 12 Month chips (keep chips as ask Joe).
