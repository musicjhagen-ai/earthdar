# Outdoors layers: wiring (for the manager)

Files built: `public/js/layers/outdoors.js` (layer ids `fourteeners`, `high-points`, `stadiums`, `ski-resorts`, `hot-springs`), the builders `pipeline/static/build-peaks.mjs`,
`build-highpoints.mjs`, `build-stadiums.mjs`, `build-ski.mjs`, `build-hotsprings.mjs` (with the shared pure functions in `pipeline/static/outdoors-lib.mjs`), the data files
`public/data/static/peaks.json` (6 KB), `high-points.json` (3 KB), `stadiums.json` (27 KB), `ski-resorts.json` (226 KB), `hot-springs.json` (88 KB), and the tests `tools/outdoors.test.mjs`
(`node --test tools/outdoors.test.mjs`: pure functions, the data files, and each layer's `on()` / `off()` against the real data with a stand-in for the map and the panel).

Ideas covered (research/ideas-big-list.md): #173 and #390 (14ers, highest points), #141 (ski resorts), #160 (hot springs), #411-414 (stadiums: one page with league chips instead of four).

## (a) LAYERS entries (src/catalog.js, in the earth block)

```js
  // ads: peak and ski positions from OpenStreetMap contributors (ODbL), stadiums and state high point positions from Wikidata (CC0), hot springs from NOAA NCEI (public domain)
  "fourteeners": { cat: "earth", label: "14ers", title: "US 14ers Map", ads: true },
  "high-points": { cat: "earth", label: "Highest Points", title: "Highest Points by State Map", ads: true },
  "stadiums": { cat: "earth", label: "Stadiums", title: "NFL, MLB, NBA, NHL, MLS and College Stadium Map", ads: true },
  "ski-resorts": { cat: "earth", label: "Ski Resorts", title: "Ski Resorts Map", ads: true },
  "hot-springs": { cat: "earth", label: "Hot Springs", title: "Hot Springs Map", ads: true },
```

## (b) LAYER_FILES line (and ORDER in build-pages.mjs)

```js
  outdoors: ["fourteeners", "high-points", "stadiums", "ski-resorts", "hot-springs"],
```
ORDER: add `"outdoors"` anywhere after the core files (it uses no other layer file's globals).

## (c) PAGES entries

```js
  { slug: "us-14ers-map", title: "US 14ers Map", seoTitle: "US 14ers Map: Colorado's 58 Fourteeners and Checklist | Earthdar", menu: "14ers", cat: "earth", tag: "Static",
    description: "Map of the 58 Colorado fourteeners and every other US peak over 14,000 feet: elevation, range, and a checklist of the ones you have climbed. Saved in your browser.",
    layers: ["fourteeners"], extras: [], view: { center: [-106.1, 38.9], zoom: 6.4 },
    keywords: "14ers map colorado fourteeners list 58 fourteeners colorado 14ers checklist highest peaks in the us 14000 foot peaks map fourteeners climbed tracker" },
  { slug: "highest-points-by-state-map", title: "Highest Points by State Map", seoTitle: "Highest Points by State: Map of All 50 State High Points | Earthdar", menu: "Highest Points", cat: "earth", tag: "Static",
    description: "Map of the highest point in each of the 50 US states with its elevation in feet and meters: click one for details, mark the ones you have visited.",
    layers: ["high-points"], extras: [], view: { center: [-108, 40], zoom: 2.9 },
    keywords: "highest point in each state map state high points list highpointing highest points by state elevation highest point in every state map high point checklist" },
  { slug: "stadiums-map", title: "NFL, MLB, NBA, NHL, MLS and College Stadium Map", seoTitle: "Stadiums Map: NFL, MLB, NBA, NHL, MLS and College Football | Earthdar", menu: "Stadiums", cat: "earth", tag: "Static",
    description: "Map of the home stadiums and arenas of the NFL, MLB, NBA, NHL and MLS teams and the college football teams of the FBS: filter by league, find a team, click for the venue, city and capacity.",
    layers: ["stadiums"], extras: [], view: { center: [-96, 39], zoom: 3.4 },
    keywords: "nfl stadiums map mlb ballparks map nba arenas map nhl arenas map college football stadiums map stadium capacity list mls stadiums map where does my team play" },
  { slug: "ski-resorts-map", title: "Ski Resorts Map", seoTitle: "Ski Resorts Map: Ski Areas of the World by Lift Count | Earthdar", menu: "Ski Resorts", cat: "earth", tag: "Static",
    description: "Map of the ski areas of the world with their lift counts: filter by size, find a resort by name and country, click for its state or province and website.",
    layers: ["ski-resorts"], extras: [], view: { center: [-30, 45], zoom: 1.9 },
    keywords: "ski resorts map ski areas map ski resort locations world ski resorts list ski resorts by country ski resorts near me biggest ski resorts number of lifts" },
  { slug: "hot-springs-map", title: "Hot Springs Map", seoTitle: "Hot Springs Map: Thermal Springs of the United States | Earthdar", menu: "Hot Springs", cat: "earth", tag: "Static",
    description: "Map of 1,656 thermal springs in the western United States, Alaska and Hawaii with their surface temperatures: filter hot or warm, find a spring by name and state.",
    layers: ["hot-springs"], extras: [], view: { center: [-115, 42], zoom: 3.4 },
    keywords: "hot springs map us hot springs near me natural hot springs map thermal springs map hot springs by state hot springs list geothermal springs map" },
```
(`extras: []` is fine. The 14ers page opens on Colorado; "All US" in the bar flies out to the whole country. The ski page view is the Atlantic so Europe and North America both show; change to taste.)

Optional, `src/seo.js` CREDITS: `"fourteeners": ["OpenStreetMap contributors (ODbL)", "https://www.openstreetmap.org/copyright"],` and the same for `"ski-resorts"`;
`"high-points": ["USGS and Wikidata (public domain, CC0)", "https://www.wikidata.org"],`; `"stadiums": ["Wikidata (CC0)", "https://www.wikidata.org"],`; `"hot-springs": ["NOAA NCEI (public domain)", "https://www.ncei.noaa.gov"],`.

## (d) Layer-info text (src/layer-info/C.js format)

```js
  "fourteeners": { what: "The 58 Colorado fourteeners as dots, gray until you mark them climbed, then green. Switch to All US to add the other US peaks over 14,000 feet: 12 in California, 2 in Washington and 16 in Alaska. The bar counts the ones you have climbed.", from: "Positions from OpenStreetMap contributors (ODbL). Names, ranges and elevations from the Colorado Fourteeners Initiative and USGS lists as published on Wikipedia. The 58 are the 53 ranked peaks plus five that lists keep unranked: Mount Cameron, El Diente, Conundrum Peak, North Eolus and North Maroon. Outside Colorado a peak counts with 300 feet of prominence (500 in Alaska). Your marks are saved only in this browser. A fixed map, not a live feed.", how: "Click a peak, then Mark climbed (click again to undo). Choose Colorado 58 or All US, and All, Climbed or Not climbed, in the bar. Find searches by name or range. The side-panel list sorts by elevation, name or range." },
  "high-points": { what: "The highest point of each of the 50 US states, colored by elevation from green to red to purple. Mark the ones you have visited and the bar counts them out of 50.", from: "Elevations as published by the USGS and the National Geodetic Survey (US government, public domain); they differ by a few feet from one survey to the next. Positions from Wikidata (CC0). Your marks are saved only in this browser. A fixed map, not a live feed.", how: "Click a point for its name, state and elevation in feet and meters, then Mark visited (click again to undo). Choose All, Visited or Not visited in the bar. The side-panel list sorts by elevation, state or name." },
  "stadiums": { what: "The home stadiums and arenas of every NFL, MLB, NBA, NHL and MLS team and of the college football teams of the FBS, in one color per league. The dot grows with capacity.", from: "Wikidata (CC0): each team's current home venue with its position, capacity, city and state. A venue with no capacity in Wikidata shows none. A few venue names that Wikidata keeps under an old name were corrected by hand. A venue shared by two leagues is one dot per league. A fixed map, not a live feed.", how: "Choose a league in the bar, or press Find to search by team, stadium or city. Click a dot for the venue, its teams, city, state and capacity. The side-panel list sorts by venue, team, capacity or state." },
  "ski-resorts": { what: "Ski areas of the world, grouped into numbered clusters that open as you zoom in. Large areas (10 or more lifts) are dark blue, medium ones (4 to 9) light blue, small ones (1 to 3) pale.", from: "OpenStreetMap contributors (ODbL), read through Postpass: every named winter sports area that holds at least one lift. Lifts are counted from the lift lines drawn in OpenStreetMap, so an area that is poorly mapped shows fewer. Nordic centers have no lifts and are not listed. A fixed map, not a live feed.", how: "Choose a size in the bar, or press Find to search by name and pick a country. Click a ski area for its lift count, country, state or province and website. The side-panel list sorts by name, lifts or country." },
  "hot-springs": { what: "1,656 hot and warm springs in the western United States, Alaska and Hawaii, grouped into numbered clusters that open as you zoom in. Hot springs (104 °F, 40 °C and above) are orange or red, warm ones yellow.", from: "NOAA National Centers for Environmental Information, Thermal Springs List for the United States (public domain): name, state, position and maximum surface temperature, compiled in 1980. NCEI has retired its own copy; this one is the NCEI spreadsheet as kept by the Caltech Data repository. Some springs have dried up or sit on private land, and temperatures are old. A fixed map, not a live feed.", how: "Choose Hot or Warm in the bar, or press Find to search by name and pick a state. Click a spring for its temperature and state. The side-panel list sorts by name, state or temperature." },
```

## (e) public/sources.html rows

```html
    <tr><td>US 14ers: peak positions</td><td><a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors, read through <a href="https://postpass.geofabrik.de">Postpass</a> (Geofabrik); names, ranges and elevations from the Colorado Fourteeners Initiative and USGS lists</td><td>ODbL (credit: OpenStreetMap contributors)</td></tr>
    <tr><td>Highest points by state</td><td>USGS and National Geodetic Survey elevations; positions from <a href="https://www.wikidata.org">Wikidata</a></td><td>US government work, public domain; Wikidata CC0</td></tr>
    <tr><td>NFL, MLB, NBA, NHL, MLS and college football stadiums</td><td><a href="https://www.wikidata.org">Wikidata</a> (teams, home venues, positions, capacity, city, state)</td><td>CC0</td></tr>
    <tr><td>Ski resorts of the world</td><td><a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors (winter sports areas and lifts), read through <a href="https://postpass.geofabrik.de">Postpass</a></td><td>ODbL (credit: OpenStreetMap contributors)</td></tr>
    <tr><td>Hot springs of the United States</td><td><a href="https://www.ncei.noaa.gov/products/natural-hazards/tsunamis-earthquakes-volcanoes/geothermal-energy">NOAA National Centers for Environmental Information</a>, Thermal Springs List for the United States (copy kept by the <a href="https://doi.org/10.22002/421cf-rah98">Caltech Data repository</a>)</td><td>US government work, public domain</td></tr>
```

## src/products.js (add after the atlas layers; one row per layer, same shape as `countries`)

```js
  "fourteeners": { label: "14ers", std: false, tip: "The 58 Colorado fourteeners and the other US peaks over 14,000 feet, with a checklist", absorbs: { "fourteeners": "self" } },
  "high-points": { label: "Highest Points", std: false, tip: "The highest point of each of the 50 states", absorbs: { "high-points": "self" } },
  "stadiums": { label: "Stadiums", std: false, tip: "NFL, MLB, NBA, NHL, MLS and college football stadiums", absorbs: { "stadiums": "self" } },
  "ski-resorts": { label: "Ski Resorts", std: false, tip: "Ski areas of the world with their lift counts", absorbs: { "ski-resorts": "self" } },
  "hot-springs": { label: "Hot Springs", std: false, tip: "Thermal springs of the United States with temperatures", absorbs: { "hot-springs": "self" } },
```

## Sources and licenses (each checked on its own page, 2026-12-07)

| Data | Source | License | Where checked |
|---|---|---|---|
| Hot springs (1,661 in the sheet, 1,656 with a usable position) | NOAA NCEI Thermal Springs List for the United States | US government work, public domain | NCEI record G01139 (retired May 2025) and the Caltech Data record 421cf-rah98, which lists it as public domain |
| Peak positions, ski areas | OpenStreetMap contributors via Postpass (Geofabrik) | ODbL, credit "OpenStreetMap contributors" | openstreetmap.org/copyright; postpass.geofabrik.de allows commercial use, asks for a descriptive user agent, no parallel requests, cached answers (the builders send `earthdar-build/1.0`, one request at a time, cache in `~/.cache/earthdar-build`) |
| Stadiums, venues, capacities, state high point positions | Wikidata | CC0 | wikidata.org/wiki/Wikidata:Licensing |
| State high point elevations, 14er elevations and names | USGS / NGS and the Colorado Fourteeners Initiative lists (facts), cross-read from Wikipedia list pages on 2026-12-07 | facts; the US government figures are public domain | not a database copy: the lists are typed into the builders |

USGS GNIS was not used: its summit elevations come from old topographic maps and disagree with the current values for the fourteeners, and the file is 70+ MB for 88 peaks.

## Notes

- **14ers**: 88 peaks: 58 Colorado (53 ranked, 5 unranked), 12 California, 2 Washington (Rainier, Liberty Cap), 16 Alaska (a few on the Canadian border: St. Elias, Hubbard, Alverstone, Augusta, Fairweather, Bona, Churchill). Alaska sub-summits that Wikipedia's 300-ft table lists (South Buttress, Denali North Peak ...) are left out on purpose. "All US" = these 88; there is no claim that this is every 14,000-foot summit. The `kind` field of `peaks.json` is `c` (Colorado ranked), `u` (Colorado unranked) or `o`. The checklist saves peak names to `earthdar.fourteeners.climbed`; scope and show to `fourteeners.scope`, `.show`.
- **Highest points**: 50 rows; Connecticut is "Mount Frissell (south slope)", Tennessee "Kuwohi (Clingmans Dome)", Delaware "Ebright Azimuth". Also has a Visited checklist (`high-points.visited`), an addition beyond the brief that reuses the 14ers code. Colored by elevation with a legend bar (`ctx.legend`).
- **Stadiums**: NFL 30 venues (32 teams), MLB 30, NBA 29 venues (30 teams), NHL 32, MLS 30 (2026 membership in Wikidata), college FBS 138. Wikidata's league statements are too patchy for college football, so the FBS teams are an allow-list in `build-stadiums.mjs` (138 names written from the 2026 conference lists; the build warns when Wikidata lacks one). Hand corrections, all listed at the top of the builder: venue renames (Highmark Stadium, NRG Stadium, EverBank Stadium, Children's Mercy Park, the Philadelphia and Tampa arenas Wikidata has no label for: Xfinity Mobile Arena, Benchmark International Arena), the Rangers' Globe Life Field, city and state of 24 venues, and Stanford Stadium and Ryan Field for Stanford and Northwestern (Wikidata has only demolished venue items). 8 venues have no capacity in Wikidata and show none. Venue shared by two leagues = one dot per league at the same spot: the map nudges the second dot about 60 m east so both can be clicked. The Rays are listed at Tropicana Field.
- **Ski resorts**: 3,350 areas (568 large, 10 or more lifts) in 66 countries, 430 in the US; built in 13 map boxes, one Postpass request each (about 15 minutes the first time), polygons with at least one lift, same name within 15 km merged. Countries come from OSM country borders, states and provinces from the OSM admin level 4 (US and Canada only). Lift counts are what OSM mappers drew, so a thin map area shows few.
- **Hot springs**: the sheet has temperature in two column layouts (the builder reads both); 31 rows have only a letter class (B boiling, H hot, W warm). Names were upper case in the sheet and are title-cased.
- The list panel has no search box in the core, so every layer except Highest Points (50 rows, all shown) has a **Find** button in the bar (same pattern as the airports map) with its own search field; ski and hot springs add a country or state choice, which also moves the map.
- Not run in a browser (no servers allowed). Please check at 1400 and 375: the filter bars on a phone (14ers has three groups: List, Show, Find), cluster look for ski and springs, label collisions in Colorado (labels start at zoom 6.4), the Find panel, the Mark button strip in the detail, the legend on Highest Points.
