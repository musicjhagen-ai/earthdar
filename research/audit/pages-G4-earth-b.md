# Audit G4: earth, second half (31 pages, 2026-12-10)

Counts: OK 8, FIX 23, BROKEN 0. Every screenshot was looked at; JSON from the desktop crawl.

## 10 most important issues
1. **tectonic-plates `plates` n=0 is a crawl artifact, not a data fault.** `public/data/static/plates.json` has 54 features and is served (200, 37 KB). `plates-fill` is hidden in the default "Boundaries" mode, so `querySourceFeatures`-style counting finds 0 features (a likely cause, not verified in the crawler). Fix the crawler (count `getSource().serialize().data`), not the page. Real issues on that page: default view shows only the Pacific rim, plate names are never drawn.
2. **Gas prices by state shows regional averages as states.** Alabama and Arkansas are both $3.07 with "region" in the rank column, and Alaska and Arizona are both $4.13. Only about 10 states have their own number. Label or replace it.
3. **Units missing on almost every US statistic** (gas, min wage, rent, property tax, cost of living, measles, Lyme legends and lists): no "per gallon", "per hour", "per month", "of home value", "per 100,000", "cases".
4. **Sea level rise: the slider is labeled "Time"** but it is feet above high tide (bar reads "3 ft above high tide" at slider value 6 of 0 to 12), and it has Play and "NOW" buttons that make no sense. US only.
5. **Night lights opens on the streets base map** and shows a white and blue swath artifact over Chad to Angola (daily VIIRS gap). Use a dark base and a monthly or annual composite as default.
6. **Filter group names are not visible in the bottom bar** (screenshots of airports, tectonic plates, terrain, measles). Airports shows "ALL LARGE MEDIUM ALL AFRICA ..." with two unlabeled "ALL" chips; terrain shows "1X 1.5X 2X" with no word "Exaggeration".
7. **Mixed or stale vintages**: cost-of-living-by-country mixes 2021 and 2025 rows (Bermuda, Cayman, Barbados, Guam, New Caledonia are 2021); lyme is fixed at 2023 with no year choice; measles offers only 2024 to 2026.
8. **Almost everything is US-only with no counterpart for UK, Japan, Europe, Australia, Canada**: parks, lake and reservoir levels, travel advisories (only US State Dept), growing zones, frost dates, gas, wage, measles, flu, wastewater, Lyme, sea level rise. Government sources exist for most (see per page).
9. **Counts in panel headers are wrong**: "52 STATES" includes the "United States" row (50 + DC + US); flu and wastewater say "51 STATES". Make all "51 STATES" or "50 STATES + DC".
10. **True color and night lights timelines say "NOW" while the readout says "-33 h" and "-2 d"**. Rename "NOW" to "Latest" or show the real date.

## Cross-cutting (apply to several pages)
- Six near-identical US state pages (gas, min wage, cost of living, rent, property tax, plus the disease pages): ask Joe whether to add one "US state statistics" page with a measure picker next to them (never remove the existing ones).
- Temperature pages (growing zones, frost) are °F only; Canada, UK, Japan, Europe, Australia read °C. Add a °C/°F toggle.
- Hillshade/contours use `M|FT` as a filter group on topographic-map but a bare `m` button in elevation; terrain has none. One style.

---

### measles-cases-by-state
Verdict: FIX
- A: data full (164 features, 52 rows). Years offered 2024 to 2026 only; CDC also has 2019 to 2023.
- C: legend "0 ... 1,000+" has no unit; header "52 STATES" counts the US row.
- D: no per-capita toggle (cases per 100,000), no weekly timeline or date range slider for the 2025 to 2026 outbreak, no county or outbreak layer.
- F: US only. Canada (PHAC weekly measles), UK (UKHSA), Europe (ECDC), Japan (NIID), Australia (NNDSS): feasible, new sources.
Fix: layer file for `measles-map`: add a "Measure: Cases | Per 100,000" group; legend label "cases"; extend Year to 2019+; header count excludes the US row. Base: streets is fine; light would let the choropleth read better ("light" because filled polygons, no terrain meaning).

### flu-activity-by-state
Verdict: FIX
- B: duplicates the wastewater page: the "Flu in sewage" option is the same data as wastewater "FLU A". Keep both (ask Joe), but link them.
- C: header "51 STATES" vs "52 STATES" elsewhere; "Measure: Flu in sewage | ER visits" good; legend "Very low ... Very high" has no grey "No data" swatch though North Dakota is grey.
- D: no week slider or season chart (history), no subtype (A/B).
- F: US only. FluNet / ECDC ERVISS (Europe), UKHSA, FluWatch (Canada), NIID (Japan), Australian Respiratory Surveillance Report: feasible.
Fix: layer `flu-activity`: add "No data" legend swatch; week selector.

### wastewater-virus-levels-by-state
Verdict: FIX
- C: "Flu A" not plain ("Influenza A"); legend lacks "No data" (ND is grey).
- D: no week slider; no site-level dots (CDC NWSS has sites); no trend arrow (rising/falling).
- F: US only. Europe (EU Wastewater Observatory), Canada (PHAC), Australia, UK (UKHSA): feasible.
Fix: layer `wastewater-virus`: rename option; add "No data" swatch; add Trend filter.

### lyme-disease-map
Verdict: FIX
- A: 10,248 county features, map full for NE and upper Midwest, empty elsewhere (correct). List shows only 400 of about 3,100 counties.
- C: legend "None ... 200+" has no unit (it is per 100,000) while the list sorts by CASES by default, so list order and map colors disagree. Bar reads "Cases in 2023" and nothing else.
- D: no Year group (CDC publishes 2008 to 2023, a year slider would be the natural control), no state filter.
- F: US only. UK (UKHSA), Canada (PHAC by province), Europe (ECDC tick-borne): feasible.
Fix: layer `lyme-disease`: add two-handle or single year control; default list sort to PER 100,000; unit in legend; panel header "TOP 400 COUNTIES".

### california-reservoir-levels
Verdict: FIX
- A: 48 reservoirs shown, good.
- C: filter group "Percent full: ALL | UNDER 50% | 50 TO 90% | OVER 90%" good; legend "0% ... 100% full" fine. Sort tab "SIZE" gives the capacity order, rename "CAPACITY". The row "51%" colored dots on the same red-orange scale look alike in the screenshot (orange 43% vs green 51%): legend bands and the filter chips use different colors than the list badges; check.
- D: no "percent of historical average" mode, no date or year control, no click history chart.
- F: California only. The title promises one state; the same layer logic could cover Colorado River (Mead, Powell), Texas (TWDB), UK (Environment Agency reservoir stocks), Australia (state dam levels), Canada (provincial), Japan (MLIT dam data). Feasible, new sources. Add a "US reservoirs" page.
Fix: layer `reservoir-levels` (`waterclimate.js`): add "Compare to: Today | Average" group; rename SIZE to CAPACITY.

### us-lake-levels-map
Verdict: FIX
- A: 412 lakes but heavily Texas, NE and Pacific NW; large gaps in the Midwest and Mountain West (screenshot). No Great Lakes level at all.
- C: list shows "-0.08 ft · 363.4 ft" without saying one is weekly change and the other is level above datum; "Change in the past week" group label is fine but not visible in the bar. Some names are raw USGS ("Aquilla Lk abv Aquilla", "Applegate Lake near Copper, Or.").
- D: state filter, "Find a lake", units toggle (ft/m), history chart, level vs. normal pool.
- F: US only. Canada (WSC real-time water levels), UK (EA hydrology), Australia (state dam sites), Japan (MLIT): feasible.
Fix: layer `lake-levels`: add State group; clean names; add Great Lakes (NOAA GLERL) as a second source.

### sea-level-rise-map
Verdict: FIX
- A: raster `slr-6` visible along the US coast; list "17 PLACES" all say "Low-lying coast" (no information).
- B: play, previous and next, "NOW" buttons do not fit a depth slider.
- C: slider labeled "Time" (`ranges`); real meaning is feet above high tide, 0 to 12 (value 6 reads "3 ft", so steps are half feet). Legend "Shallow ... Deep water" is hard to read.
- D: scenario choice (NOAA intermediate, high), year (2050, 2100) missing; no flood-depth legend in feet.
- F: US only. UK, Europe, Japan, Australia, Canada: Climate Central CoastalDEM or Copernicus DEM based inundation tiles would be new sources.
Fix: `ctx.timeline` for sea-level-rise: label "Feet above high tide", drop Play and NOW (ask Joe), subtitle in list = elevation threshold or population affected.

### climate-zones-map
Verdict: OK
- A: climate-zones image layer renders full (screenshot). No click value check possible in crawl.
- C: panel has 30 Köppen classes with plain names, good. Legend gradient "Tropical ... Polar" is generic; per-class swatches are in the list.
- D: no period toggle (1991 to 2020 vs 2071 to 2099 projections, Beck et al.), no "Find my zone".
- E: opaque image, base irrelevant.
- F: global.

### us-national-parks-map
Verdict: OK
- A: 63 parks drawn, list full.
- C: "Show units: National Parks | All Units" ("units" is NPS jargon): "National Park Service sites".
- D: state filter, "Find a park", visitor count or fee, region (Alaska/Hawaii/PR placement fine).
- F: US only. Parks Canada, UK national parks (15), Japan (34), Australia (NPWS/Parks Australia), Europe (Natura 2000 / national parks): OSM or protected-planet data feasible. Page title says US, so add sibling pages.
- E: streets is right; satellite as an optional choice.

### national-parks-checklist
Verdict: OK
- B: same 63 parks and same list as the map page above; differs only by Visited toggle. Fine, ask Joe before merging.
- A: "0 of 63 visited" is the empty state by design.
- D: no visited date, no "Mark all in state".
- F: same as the parks map.

### airports-of-the-world-map
Verdict: FIX
- A: 3,245 airports (large and medium), 124 clusters on globe, good.
- B: "Find an airport: FIND" is a one-option group acting as a button; make it a visible search box. Two "ALL" chips in a row without group names (see cross-cutting).
- C: list tab "ELEVATION" is cut off at the panel edge at 1400 px; elevation has no unit (ft or m). Size "ALL" means large + medium only, small airports are missing, so "ALL" is wrong.
- D: add Small airports (OurAirports has them), country filter, hub/international flag, runway length.
- F: global.

### gas-prices-by-state
Verdict: FIX
- A: most states show a PADD region value, not their own (AL $3.07 = AR $3.07; AK $4.13 = AZ $4.13; rank column says "region").
- C: no "per gallon", no fuel grade; bar "Week of Nov 30, 2026". "region" in the list is unexplained.
- D: fuel type (Regular, Mid, Premium, Diesel), week slider or history.
- F: US only. UK (DESNZ weekly road fuel), Canada (NRCan), Europe (EU Weekly Oil Bulletin), Australia (FuelWatch, NSW FuelCheck), Japan (METI): all free government data.
Fix: layer `gas-prices-state`: show real per-state data (AAA state averages need a license check) or grey out region-filled states; add "$ per gallon (regular)" to legend.

### minimum-wage-by-state
Verdict: FIX
- C: values "$7.25" lack "per hour"; bar "Federal $7.25" has no "As of" date.
- D: no tipped-wage or "state above federal" filter; no city-level layer.
- F: US only. Japan prefecture minimum wages (very mappable), UK (national rates), Canada (provincial), Australia (national), Europe (per country): feasible.
Fix: layer `min-wage-state`: legend "$ per hour", bar "As of Jan 1, 2026".

### currency-map
Verdict: FIX
- A: 240 countries, full (screenshot).
- C: "Shared" is unclear (currency shared by several countries but not the euro, dollar or franc); the bar says "ECB rates of Dec 9, 2026" but the list shows no rate anywhere visible. Title "Currency map" is vague next to "exchange rates".
- D: rate vs a chosen base currency (USD, EUR, GBP, JPY, AUD, CAD) as a color mode is the obvious missing layer; the ECB data is already loaded.
- F: global.
Fix: layer `currency-map`: add "Base currency" select and show "1 USD = x" in the list.

### cost-of-living-by-country
Verdict: FIX
- A: 208 countries but vintage mixed (2021 and 2025 in the list: Bermuda, Cayman, Barbados, Turks and Caicos, New Caledonia, Guam 2021; Iceland, Switzerland 2025).
- C: legend "16 ... 144" has no label (index, US = 100 only in the bar); trailing "· 2021" in list is cryptic.
- D: no year filter; hide or grey 2021 rows (ask Joe).
- F: global.
Fix: layer `cost-of-living-world`: legend "Price level index (US = 100)"; list shows "Prices from 2021".

### travel-advisories
Verdict: FIX
- A: 209 countries, full.
- B: source is only the US State Department.
- C: filter chips "Level 1 to 4" have no names (Exercise normal precautions, Exercise increased caution, Reconsider travel, Do not travel); legend empty.
- D: no continent or "level changed recently" filter.
- F: add UK FCDO, Canada, Australia Smartraveller, Japan MOFA as a "Source" group: all publish country advice, feasible.

### cost-of-living-by-state
Verdict: FIX
- C: legend "86.9 ... 110.7" no label; "US = 100" only in bar; source and year absent; "52 STATES" includes US row.
- D: none beyond what the national page has (housing, groceries, utilities breakdown).
- F: US only; UK, Canada, Australia regional price levels (ONS, StatCan, ABS): feasible.
Fix: layer `cost-of-living-state`: legend "Regional price index (US = 100)", year in bar.

### property-tax-rates-by-state
Verdict: FIX
- C: values "0.94%" have no meaning given (effective rate on home value); bar "ACS 2020-2024" is cryptic.
- D: county layer, median tax paid ($), not only rate.
- F: US only. Canada (provincial), UK (council tax bands), Japan, Australia (rates): different systems, low priority.
Fix: layer `property-tax-state`: legend "Effective rate, % of home value", bar "Census ACS 5-year, 2020 to 2024".

### rent-by-state
Verdict: FIX
- C: "$1,413" has no "per month"; "median gross rent" unsaid; bar "ACS 2020-2024".
- D: bedroom count, city or ZIP layer, rent vs income.
- F: US only. UK (ONS private rents by local authority), Canada (CMHC), Australia, Japan, Europe (Eurostat): feasible.
Fix: layer `rent-state`: legend "Median rent per month".

### glaciers
Verdict: FIX
- A: static raster `glaciers-still` draws red outlines (screenshot), view only shows the Arctic at load.
- B: strip rows "Sea surface" and "Relief" are category names for the extras (sea ice, snow, hillshade); "Sea surface" does not say sea ice.
- C: no legend at all: red = glacier outlines is not stated.
- D: size or region filter, glacier name on click, change over time (retreat, mass balance), Antarctica.
- F: global (RGI).
Fix: catalog.js page glaciers: add a legend entry "Glacier outlines"; rename the row label in `src/products.js`.

### aquifers
Verdict: FIX
- A: image layer renders but the default globe is tiny with a large empty black area (view zoom 1.9).
- C: no legend: green shades are aquifer type (major, complex, local), not explained.
- D: groundwater level change (GRACE) layer, US principal aquifers (Ogallala), no click details.
- F: global; US, Europe, Australia (GAB) shown as global classes only.
Fix: catalog.js page aquifers: view zoom about 2.6 centered 20,20; add legend.

### true-color-earth
Verdict: FIX
- A: image renders; Arctic is black (polar night, correct for December).
- C: timeline "NOW" but readout "-33 h". Rename "Latest".
- D: add date picker; sensor choice (MODIS Terra, Aqua, VIIRS); resolution zoom.
- E: opaque, irrelevant.
- F: global.

### night-lights
Verdict: FIX
- A: a white and blue swath artifact over Chad to Angola in the screenshot (gap or edge of the daily VIIRS swath).
- C: legend unit "nW/(cm² sr)" is technical, label it "Radiance". "NOW" vs "-2 d".
- D: monthly and annual composites (Black Marble), date picker.
- E: base: dark (glowing data, and the gap shows the base).
- F: global.
Fix: catalog.js `nightlights`: add `base: "dark"`; default to a composite layer.

### terrain
Verdict: FIX
- C: "Exaggeration" group label invisible; tabs "3D, Shading, Contours, Height" and "Height" means elevation colors: rename "Elevation".
- B: view toggles in the corner overlay the map bottom right and touch the screen edge.
- D: no unit toggle (the elevation and topographic pages have one), no tilt/rotate hint.
- E: streets; offer satellite as a drape when 3D is on (real terrain looks best there).
- F: global (opens on the Alps, nothing for US or Japan unless searched).

### topographic-map
Verdict: OK
- Light base is right. Unit group "Unit: M | FT" fine. "every 100 m" in bar. Default view is Yosemite: good for US, add no change.
- D: contour interval choice (20, 50, 100 m) missing.

### elevation
Verdict: OK
- A: global elevation shows well. Legend fixed 0 to 6,000 m, so the Himalaya saturate; sea floor depth missing (see `seafloor` page).
- C: unit control is a bare "m" button in a strip with view toggles, while topographic uses an M/FT group.
- D: min/max elevation range slider (two handles) would suit this page.
- E: base light, fine.

### tectonic-plates
Verdict: FIX
- A: not broken. `plates` source n=0 in the crawl because `plates-fill` is hidden in "Boundaries" mode (file `public/data/static/plates.json`, 54 features, served 200). Boundaries n=3,720 fine.
- B: ok. Extras (earthquakes, volcanoes, time zones): time zones does not belong; ask Joe.
- C: "Show: Boundaries | Plates" group name not visible; plate names are not drawn on the map; boundary legend is only in the chips.
- D: plate names as labels, plate motion arrows, fault lines, "hover shows rate" (rate exists in click).
- E: streets, but dark or light would make colored lines pop; reason: thin colored lines on a busy streets map.
- F: global.
Fix: layer `plates` (`public/js/layers/reference.js`): add symbol layer of plate names at low zoom; default view center [160,10] shows Pacific only: use center [30,20] or a flat map.

### time-zones
Verdict: OK
- C: bar readout "UTC09:19:02" is missing a space ("UTC 09:19:02") (`bar.readout("UTC <b>"` renders without it in the screenshot).
- D: DST filter (zones that observe DST, `dst` is already in the data), "Your time" clock, meeting planner.
- F: global.

### land-cover
Verdict: OK
- C: group "Land cover" repeats the layer name: "Type". "Heath" is a UK word: "Shrub and heath". No legend besides the chips.
- D: year (WorldCover 2020 vs 2021) and area stats missing; US NLCD detail.
- E: light base would calm labels; satellite for comparison is in extras.
- F: global.

### growing-zones
Verdict: FIX
- A: gz-src has 11,832 stations, list 1,000; `gz-place` 0 is a helper.
- C: "°F" in the list is the average coldest winter temperature, unlabeled; legend "1a ... 13b" has no title ("USDA zone").
- D: zone filter (min zone, max zone), state filter, "Find a city".
- F: US only (plus Puerto Rico). Canada (NRCan hardiness 0 to 9), UK (RHS H1 to H7), Europe (USDA zones Europe), Australia (ANBG), Japan: need new sources.
Fix: layer `growzone`: legend "USDA hardiness zone"; list suffix "avg. coldest night 8.7 °F"; °C toggle.

### frost-dates
Verdict: OK
- A: 20,705 stations map, list 1,000; "No freeze" at top is right for CA, FL, HI.
- D: probability (10, 50, 90 percent) and threshold (28, 32 °F) selectors missing; the bar hardcodes "32 °F, 50% chance".
- F: US only. UK (Met Office frost days), Canada (ECCC), Europe (E-OBS), Australia (BoM frost), Japan (JMA): new sources.
- E: streets, fine.
