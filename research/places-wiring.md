# Places layers: wiring (for the manager)

Files built: `public/js/layers/places.js` (layer ids `national-parks`, `parks-checklist`, `airports-world`), `pipeline/static/build-parks.mjs`,
`pipeline/static/build-airports-world.mjs`, `public/data/static/parks.json` (43 KB), `public/data/static/airports-world.json` (291 KB, 113 KB gzipped).

Note: `pipeline/static/build-airports.mjs` (and `airports.json` for the airport weather map) already existed and were left untouched. The world map needs
a continent and only airports with an IATA code and scheduled service, so it has its own script and file, `build-airports-world.mjs`.

## (a) LAYERS entries (src/catalog.js, in the earth block)

```js
  // ads: National Park Service data is a US government work (public domain); airports from OurAirports ("released to the Public Domain, no restrictions")
  "national-parks": { cat: "earth", label: "National Parks", title: "US National Parks Map", ads: true },
  "parks-checklist": { cat: "earth", label: "Parks Checklist", title: "National Parks Checklist", ads: true },
  "airports-world": { cat: "earth", label: "World Airports", title: "Airports of the World Map", ads: true },
```

## (b) LAYER_FILES line (and ORDER in build-pages.mjs)

```js
  places: ["national-parks", "parks-checklist", "airports-world"],
```
ORDER: add `"places"` anywhere after the core files (it uses no other layer file's globals; the airport detail only links to the `/airport-weather` page).

## (c) PAGES entries

```js
  { slug: "us-national-parks-map", title: "US National Parks Map", seoTitle: "US National Parks Map: All 63 Parks and Units | Earthdar", menu: "National Parks", cat: "earth", tag: "Static",
    description: "Map of the 63 US national parks, with a switch to show every National Park System unit: click one for its state, designation and a link to its NPS page.",
    layers: ["national-parks"], extras: [], view: { center: [-98, 40], zoom: 3.2 },
    keywords: "us national parks map national parks list 63 national parks national park service units national monuments seashores historic sites map of national parks" },
  { slug: "national-parks-checklist", title: "National Parks Checklist", seoTitle: "National Parks Checklist: Track Parks Visited | Earthdar", menu: "Parks Checklist", cat: "earth", tag: "Static",
    description: "Checklist map of the 63 US national parks: mark the ones you have visited, see your count out of 63, visited parks turn green. Saved in your browser.",
    layers: ["parks-checklist"], extras: [], view: { center: [-98, 40], zoom: 3.2 },
    keywords: "national parks checklist national parks visited tracker 63 national parks list national parks passport how many national parks have i visited scratch off map" },
  { slug: "airports-of-the-world-map", title: "Airports of the World Map", seoTitle: "Airports of the World Map: Search by IATA Code | Earthdar", menu: "World Airports", cat: "earth", tag: "Static",
    description: "Map of the world's large and medium airports with scheduled service: search by IATA code or name, filter by size, continent or country, click for details.",
    layers: ["airports-world"], extras: [], view: { center: [10, 25], zoom: 1.8 },
    keywords: "airports of the world map world airports map airport codes iata icao list of airports by country airport finder largest airports" },
```
(`extras: []` is fine; add `"timezones"` if you want. Pages are not in a Transport group on purpose: cat is "earth" as asked.)

Optional, `src/seo.js` CREDITS: `"national-parks": ["National Park Service (public domain)", "https://www.nps.gov"],` and the same for `"parks-checklist"`;
`"airports-world": ["OurAirports (public domain)", "https://ourairports.com"],`.

## (d) Layer-info text (src/layer-info/C.js format)

```js
  "national-parks": { what: "The 63 US national parks as green dots. Switch to All units to add the other National Park System units (national monuments, seashores, historic sites, preserves and more) as orange dots.", from: "National Park Service land-resources data (US government, public domain): one point per unit, with its type and states. New River Gorge, listed by the park service as a National Park and Preserve, is counted as a national park. No established dates or acreage: the data has none. A fixed map, not a live feed.", how: "Click a dot for the unit's name, designation, states and a link to its page on nps.gov. Choose National Parks or All units in the bar; the list in the side panel sorts by name or state." },
  "parks-checklist": { what: "The 63 US national parks, gray until you mark them visited, then green. The bar counts how many you have visited out of 63.", from: "National Park Service land-resources data (US government, public domain). Your marks are saved only in this browser, not on our servers. A fixed map, not a live feed.", how: "Click a park, then Mark visited (click again to undo). Choose All, Visited or Not visited in the bar. The side-panel list sorts by name or state and shows which parks you have visited." },
  "airports-world": { what: "Every large and medium airport with scheduled service and an IATA code, grouped into numbered clusters that open as you zoom in. Large airports are dark blue, medium ones light blue.", from: "OurAirports (public domain): the type, codes, city, country and elevation as it lists them. Only airports with an IATA code and scheduled service are shown; continents are OurAirports' own assignment. A fixed map, not a live feed.", how: "Filter by size or continent in the bar, or press Find to search by IATA or ICAO code, name or city and pick a country. Click an airport for its codes, city, country, elevation and type, with links to the airport weather map and its METAR." },
```

## (e) public/sources.html rows

```html
    <tr><td>US national parks and National Park System units</td><td><a href="https://www.nps.gov">National Park Service</a> land-resources boundary and tract data service (unit points, types and states; links go to nps.gov)</td><td>US government work, public domain</td></tr>
    <tr><td>Airports of the world</td><td><a href="https://ourairports.com">OurAirports</a> (airport names, IATA and ICAO codes, locations, elevation, size, continent)</td><td>Public domain</td></tr>
```

## src/products.js (add after the atlas layers; one row per layer, same shape as `countries`)

```js
  "national-parks": { label: "National Parks", std: false, tip: "The 63 US national parks, or every park service unit", absorbs: { "national-parks": "self" } },
  "parks-checklist": { label: "Parks Checklist", std: false, tip: "Mark the national parks you have visited", absorbs: { "parks-checklist": "self" } },
  "airports-world": { label: "World Airports", std: false, tip: "Airports with scheduled service: search by code or name", absorbs: { "airports-world": "self" } },
```

## Notes
- Park data: NPS ArcGIS feature service (keyless): layer 0 gives one point per unit (437 units; 63 typed "National Park" after counting New River Gorge, which the service types "National Preserve"), layer 2 (boundaries, read without shapes) gives the states of multi-state units (Yellowstone: Idaho, Montana, Wyoming). The state field is free text in the source, so the build keeps only valid postal codes (and maps SAMOA, GUAM, NMI). Established dates and acreage are not in this service and are not shown (Wikidata was tried: too inconsistent to join, so no invented values). Link pattern: `https://www.nps.gov/<unit code lowercase>/index.htm`. Dual-designation units (Denali, Glacier Bay, Katmai ... park plus preserve) are two points at one spot in All units mode, both linking to the same page.
- The "Parks Checklist" saves to `earthdar.parks.visited` (JSON list of unit codes). The scope/filter choices are saved as `parks.scope`, `parks.show`, and `airports-world.size / .cont / .country`.
- Airports: 3,245 (1,149 large, 2,096 medium), all with an IATA code and scheduled_service = yes in OurAirports. The airport detail links to `/airport-weather` (the whole map; there is no per-airport deep link there) and to aviationweather.gov for the ICAO code, as aviation.js does.
- The core list has no search box and shows only 200 rows, so "Find" (a filter-bar button) opens a panel with its own search field and country selector (IATA/ICAO code first, then name, then city; 60 results). The Country choice there also filters the map. The tab "Find" is a one-option filter group used as a button: check it does not stay highlighted (the code resets it with `bar.set("find", "")`).
- Not run in a browser (no servers allowed); a node mock ran `on()` of all three layers against the real data files (item counts, filters, detail rows). Please check at 1400 and 375: the three filter groups of the airports bar on a phone, cluster look, label collisions with the basemap, the Find panel, and the Mark visited button strip in the detail.
