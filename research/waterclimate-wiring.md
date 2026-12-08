# Water and climate layers: wiring (for the manager)

Files built: `public/js/layers/waterclimate.js` (layer ids `reservoir-levels`, `lake-levels`, `sea-level-rise`, `climate-zones`), `pipeline/static/build-reservoirs.mjs`,
`pipeline/static/build-lakes.mjs`, `pipeline/static/build-koppen.py` (Python + Pillow + numpy), `pipeline/static/waterclimate-lib.mjs` (pure functions of the builders),
`tools/waterclimate.test.mjs` (13 tests), and in `public/data/static/`: `reservoirs.json` (4 KB), `lake-levels.json` (39 KB), `koppen.json` (4 KB), `koppen.png` (235 KB) and `koppen-a.png` to `koppen-e.png` (56 to 97 KB each).

## (a) LAYERS entries (src/catalog.js, in the earth block)

```js
  // ads: CDEC reservoir data (California DWR public data), USGS (public domain), NOAA Office for Coastal Management (public domain), Koppen-Geiger classes by Beck et al. (CC BY 4.0, credited in the map attribution)
  "reservoir-levels": { cat: "earth", label: "Reservoir Levels", title: "California Reservoir Levels Map", ads: true },
  "lake-levels": { cat: "earth", label: "Lake Levels", title: "US Lake Levels Map", ads: true },
  "sea-level-rise": { cat: "earth", label: "Sea Level Rise", title: "Sea Level Rise Map", ads: true },
  "climate-zones": { cat: "earth", label: "Climate Zones", title: "Climate Zones Map", ads: true },
```

## (b) LAYER_FILES line (and ORDER in build-pages.mjs)

```js
  waterclimate: ["reservoir-levels", "lake-levels", "sea-level-rise", "climate-zones"],
```
ORDER: add `"waterclimate"` anywhere after the core files (it uses no other layer file's globals).

## (c) PAGES entries

```js
  { slug: "california-reservoir-levels", title: "California Reservoir Levels Map", seoTitle: "California Reservoir Levels: Percent Full | Earthdar", menu: "Reservoir Levels", cat: "earth", tag: "Static",
    description: "Map of California's major reservoirs colored by percent of capacity: click one for storage, capacity, the average for the date and the past week's change.",
    layers: ["reservoir-levels"], extras: [], view: { center: [-120.6, 37.8], zoom: 5.2 },
    keywords: "california reservoir levels shasta lake level oroville reservoir level california reservoirs percent full california water storage map reservoir capacity cdec lake shasta water level" },
  { slug: "us-lake-levels-map", title: "US Lake Levels Map", seoTitle: "US Lake Levels Map: Water Level Gages | Earthdar", menu: "Lake Levels", cat: "earth", tag: "Static",
    description: "Map of US lakes and reservoirs with a USGS water level gage: color shows rising or falling over the past week, click one for its level in feet.",
    layers: ["lake-levels"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "lake levels map lake water levels today reservoir levels us lake level gage lake powell level lake mead level usgs lake elevation rising falling lakes water level map" },
  { slug: "sea-level-rise-map", title: "Sea Level Rise Map", seoTitle: "Sea Level Rise Map: See Flooding 0 to 6 Feet | Earthdar", menu: "Sea Level Rise", cat: "earth", tag: "Static",
    description: "See which US coastal areas flood with 0 to 6 feet of sea level rise above the highest tides: move the slider, jump to Miami, New Orleans, Norfolk and more.",
    layers: ["sea-level-rise"], extras: [], view: { center: [-84, 31], zoom: 4.2 },
    keywords: "sea level rise map sea level rise viewer flood map coastal flooding map what if sea level rises 3 feet miami sea level rise noaa sea level rise map us coastline flooding" },
  { slug: "climate-zones-map", title: "Climate Zones Map", seoTitle: "Climate Zones Map: Koppen-Geiger World Climates | Earthdar", menu: "Climate Zones", cat: "earth", tag: "Static",
    description: "World map of the 30 Koppen-Geiger climate zones, 1980 to 2016: filter by tropical, dry, temperate, cold or polar and click anywhere on land for its class.",
    layers: ["climate-zones"], extras: [], view: { center: [10, 25], zoom: 1.8 },
    keywords: "climate zones map koppen climate map koppen geiger classification world climate zones what climate zone am i in tropical dry temperate continental polar climate types map" },
```
(`extras: []` is fine. All four are in `cat: "earth"` as asked; the climate and sea level pages could also carry `"timezones"` as an extra if you want.)

Optional, `src/seo.js` CREDITS:
```js
  "reservoir-levels": ["California Department of Water Resources, CDEC", "https://cdec.water.ca.gov"],
  "lake-levels": ["US Geological Survey (public domain)", "https://waterdata.usgs.gov/nwis"],
  "sea-level-rise": ["NOAA Office for Coastal Management (public domain)", "https://coast.noaa.gov/slr/"],
  "climate-zones": ["Beck et al. 2018 (CC BY 4.0)", "https://doi.org/10.1038/sdata.2018.214"],
```

## (d) Layer-info text (src/layer-info/C.js format)

```js
  "reservoir-levels": { what: "California's major reservoirs as dots sized by capacity and colored by how full they are, from red (under 25%) to deep blue (90% and over). The bar shows how full all of them are together.", from: "California Department of Water Resources, California Data Exchange Center (CDEC): daily storage and capacity of 48 reservoirs, as of the date shown. Only California is covered; other states do not publish one comparable feed. Figures are provisional. A fixed map, not a live feed.", how: "Click a dot for storage, capacity, percent full, how it compares with the average for that date and the change over the past week. Filter by percent full in the bar; the side-panel list sorts by size, percent full or name." },
  "lake-levels": { what: "US lakes and reservoirs with a USGS water level gage, as dots colored by how the level changed over the past week: orange or red for falling, gray for steady, blue for rising.", from: "US Geological Survey Water Services daily mean lake and reservoir surface elevations (US government, public domain), roughly 400 gages in the states and territories that report them. Elevations use each gage's own datum, so compare a lake with itself, not with another lake. Data are provisional. A fixed map, not a live feed.", how: "Click a dot for the water level in feet, its change over the days shown, the date and a link to the USGS gage page. Filter by falling, steady or rising in the bar; the list in the side panel sorts by name, change or state." },
  "sea-level-rise": { what: "US coastal land that would be under water at the highest tides after 0 to 6 feet of sea level rise, in half-foot steps. Blue shows flooded areas, darker where deeper; green shows low-lying land that is not connected to the sea.", from: "NOAA Office for Coastal Management Sea Level Rise Viewer (public domain), drawn as map tiles served by NOAA. The heights are above mean higher high water, the average of the higher of each day's two high tides. A screening-level view that ignores erosion, subsidence and flood defenses, not for navigation or permits.", how: "Move the slider or press Play to raise the water from 0 to 6 feet, and zoom in to your coast. Pick a place in the list to jump there." },
  "climate-zones": { what: "The world in 30 Koppen-Geiger climate classes, colored as in the published map, from tropical rainforest to polar ice cap. Filter to one main group: tropical, dry, temperate, cold or polar.", from: "Beck, Zimmermann, McVicar, Vergopolan, Berg and Wood, Present and future Koppen-Geiger climate classification maps at 1-km resolution, Scientific Data 2018 (CC BY 4.0), present-day map for 1980 to 2016. Redrawn here at about 9 km (1/12 degree) and projected for the web map, so borders are approximate. A fixed map, not a live feed.", how: "Click anywhere on land for its class, name and share of the world's land. Choose a group in the bar to show only that group; the side-panel list shows every class with its color." },
```

## (e) public/sources.html rows

```html
    <tr><td>California reservoir levels</td><td><a href="https://cdec.water.ca.gov">California Data Exchange Center</a>, California Department of Water Resources (daily reservoir storage, capacity and average storage)</td><td>Public data of the State of California; provisional</td></tr>
    <tr><td>US lake and reservoir levels</td><td><a href="https://waterservices.usgs.gov/">USGS Water Services</a> (daily mean lake and reservoir surface elevation)</td><td>US government work, public domain</td></tr>
    <tr><td>Sea level rise map</td><td><a href="https://coast.noaa.gov/slr/">NOAA Office for Coastal Management Sea Level Rise Viewer</a> (inundation map tiles, 0 to 6 feet above mean higher high water)</td><td>US government work, public domain</td></tr>
    <tr><td>Climate zones</td><td><a href="https://doi.org/10.1038/sdata.2018.214">Beck et al. 2018, Koppen-Geiger maps at 1-km resolution</a> (<a href="https://doi.org/10.6084/m9.figshare.6396959">dataset</a>)</td><td>CC BY 4.0; resampled to 1/12 degree and recolored by class, no other change</td></tr>
```

## src/products.js additions

```js
  "reservoir-levels": { label: "Reservoir Levels", std: false, tip: "How full California's reservoirs are today", absorbs: { "reservoir-levels": "self" } },
  "lake-levels": { label: "Lake Levels", std: false, tip: "US lake and reservoir water levels, rising or falling", absorbs: { "lake-levels": "self" } },
  "sea-level-rise": { label: "Sea Level Rise", std: false, tip: "US coast flooding with 0 to 6 feet of sea level rise", absorbs: { "sea-level-rise": "self" } },
  "climate-zones": { label: "Climate Zones", std: false, tip: "The 30 Koppen-Geiger climate zones of the world", absorbs: { "climate-zones": "self" } },
```

## Notes
- Reservoirs: CDEC "RES" report (names, station ids, capacity, average storage for the date) joined with the CDEC JSON data servlet (daily storage, sensor 15; the newest real value of each station within 14 days, because the report's own storage column is blank for some stations, e.g. Shasta on 2026-12-06) and each station's page (latitude, longitude). 48 reservoirs; as of 2026-12-06 and -07 (a few stations lag by days: the detail shows each one's own date). Percent full = storage / capacity, computed here. "Average for the date" is only shown when the reading is for the report's own date. The build is an HTML scrape of the report (the only place CDEC publishes capacity and average together) so a CDEC layout change makes `parseReport` return too few rows and the build stops with an error.
- Texas Water Development Board "Water Data for Texas" was tried and not used: www.waterdatafortexas.org did not accept connections from the build machine (timeouts on both addresses), so nothing could be verified. USBR RISE has an open JSON API but one item per site and parameter (8,929 storage items, capacity not in the same record), too heavy for a clean snapshot. So "Reservoir Levels" is California only, and the page title says so; Lake Levels covers the rest of the country.
- Lakes: USGS daily values (`nwis/dv`, siteType LK, parameters 62614, 62615, 00062, 72020, period P8D), one request per state (51 requests, 6 in parallel). 412 gages (31 states and territories show in the names, 14 names carry none) whose newest daily mean is at most 4 days old (newest 2026-12-07). Change = newest minus oldest value in the window (at least 4 days apart, usually 6 to 7). Elevation datums differ per lake, so nothing compares levels between lakes. Lake Mead has no gage in these parameters and is missing; Lake Powell is present. 14 site names have no state (USGS name has none).
- Sea level: tiles `https://coast.noaa.gov/arcgis/rest/services/dc_slr/slr_{N}ft/MapServer/tile/{z}/{y}/{x}` with N = 0, 0_5, 1 ... 6 (13 services). Verified by fetching tiles (HTTP 200, image/png, 1.7 to 9 KB, cached to level 16, Web Mercator, 256 px), and the server answers a cross-origin request with `Access-Control-Allow-Origin` set to the requesting origin. Not in these tiles: the marsh migration and confidence layers. The slider is `ctx.transport` (Play, step, scrubber, Now = 0 ft): its scrubber has the core's aria label "Time", which only core can change. The 13 raster layers are added the first time a height is shown and toggled by visibility. The list holds 17 coastal places to jump to (coordinates are plain city locations, no data).
- Climate: the Beck et al. 1/12 degree present-day map (`Beck_KG_V1_present_0p083.tif`, 71 MB zip cached outside the repo, never committed), reprojected to a square Web Mercator picture (4096 px) as a paletted PNG, palette index = class number. Chosen over polygons: 230 KB for the whole world against megabytes for vectorized 30-class polygons, and class lookup on click is one pixel read from the same picture. Five more PNGs hold one main group each for the filter. Resolution is about 9 km, not the full 1 km (the 1 km file is 23 MB as TIFF and could not be hosted statically in a size this small). License CC BY 4.0: the credit is in the map attribution and the sources row; the paper's page states CC BY 4.0 (the figshare API record leaves its license field empty).
- Skipped, with the reason: Lake Mead and a national percent-full map (no keyless national source with capacity found, see above); Texas reservoirs (source unreachable); the NOAA confidence and marsh layers; polygon Koppen (not needed); live refresh of reservoirs and lakes (a scheduled rebuild of the two small JSON files is enough: `node pipeline/static/build-reservoirs.mjs` and `build-lakes.mjs` re-run in under a minute, the cache in ~/.cache/earthdar-build keys by date).
- Not run in a browser (no servers, no build-pages): a node mock ran `on()` and `off()` of all four layers against the real data files, and the pure functions are tested. Please check at 1400 and 375: the four-option filter groups on a phone (the climate bar has six buttons), the sea level slider text ("3 ft above high tide") in the transport bar on a phone, dot sizes and labels of the reservoirs, the raster look of the climate picture (nearest-neighbor resampling, 80% opacity), and how the image source behaves on the globe projection. Layer-info `how` for the climate zones says "Click anywhere on land": clicks on the ocean show nothing.
- Dependency note: `build-koppen.py` needs Python with Pillow and numpy (the other builders are Node only). Run it with `python -I`.
