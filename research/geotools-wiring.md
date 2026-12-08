# Geography tools: wiring (for the manager)

Files written (nothing else was touched):

- `public/js/layers/geotools.js` registers the four layers `latlng`, `distance`, `antipodes`, `truesize`.
- `public/js/geomath.js` is the pure math (`window.GeoMath`, and `module.exports` in Node).
- `public/data/static/geo-cities.json` is the city list for type-ahead (324 cities, 21 KB), built by `tools/build-geocities.mjs` from `src/cities.js` (GeoNames cities15000, CC BY 4.0). No file with city coordinates existed in `public/`; this one is derived from the site's own city pages list.
- `tools/geotools.test.mjs` is the test (`node --test tools/geotools.test.mjs`).
- Data read at runtime: `land-110m.json`, `atlas-countries.json` (falls back to the land outlines if it is missing), `geo-cities.json`. Place search in the finder and antipodes boxes uses the same Photon geocoder as the site search box.

## Needed outside this agent's files

1. **Load `geomath.js` before the layer file.** `geotools.js` needs `window.GeoMath`. In `build-pages.mjs` (line ~236, where the layer script tags are made) add, when the files include `geotools`: `<script src="/js/geomath.js"></script>` before `<script src="/js/layers/geotools.js"></script>`.
2. **src/products.js**: `tools/check-catalog.mjs` requires every layer to be in a product. Suggested rows (std: false, no `box`, each `absorbs` itself), e.g. `latlng`, `distance`, `antipodes`, `truesize` with labels as in (a).
3. **Category**: there is no "Tools" category. I used `earth` below; if you add a `tools` category, change `cat` in the four LAYERS entries, in `geotools.js` (the `cat:` on each register line) and in the PAGES entries.
4. The tools use the map's own clicks (crosshair cursor); the pages must NOT list the `forecast` layer (otherwise a click also opens the place forecast).
5. Data credit for sources.html (e) and robots: none needed.

## (a) LAYERS entries (src/catalog.js)

The register lines in `geotools.js` match these exactly (id, cat, label, title, kind).

```js
  latlng:     { cat: "earth", label: "Lat Lng Finder", title: "Latitude and Longitude Finder", ads: true },
  distance:   { cat: "earth", label: "City Distance", title: "Distance Between Cities", ads: true },
  antipodes:  { cat: "earth", label: "Antipodes", title: "Antipodes Map: The Opposite Side of the Earth", ads: true },
  truesize:   { cat: "earth", label: "True Size", title: "True Size of Countries", ads: true },
```

## (b) LAYER_FILES

```js
  geotools: ["latlng", "distance", "antipodes", "truesize"],
```

## (c) PAGES (PAGE_DEFS entries)

```js
  { slug: "latitude-longitude-finder", title: "Latitude and Longitude Finder", seoTitle: "Latitude and Longitude Finder: Click the Map | Earthdar", menu: "Lat Lng Finder", cat: "earth", tag: "Tool",
    description: "Find the latitude and longitude of any place: click the map or search, and copy the coordinates in decimal degrees or degrees, minutes, seconds. Free.",
    layers: ["latlng"], extras: [], view: { center: [-30, 25], zoom: 1.6 },
    keywords: "latitude longitude finder coordinates lat long finder gps coordinates map click map coordinates decimal degrees dms degrees minutes seconds find my latitude and longitude" },
  { slug: "distance-between-cities", title: "Distance Between Cities", seoTitle: "Distance Between Cities: Miles, km, Flight Time | Earthdar", menu: "City Distance", cat: "earth", tag: "Tool",
    description: "Distance between any two cities as the crow flies, in miles and kilometers, with the great-circle line on the map, bearing and an approximate flight time.",
    layers: ["distance"], extras: [], view: { center: [-30, 30], zoom: 1.6 },
    keywords: "distance between cities distance calculator great circle distance as the crow flies miles kilometers flight time how far is it from city to city bearing" },
  { slug: "antipodes-map", title: "Antipodes Map", seoTitle: "Antipodes Map: Opposite Side of the Earth | Earthdar", menu: "Antipodes", cat: "earth", tag: "Tool",
    description: "Click anywhere to find the antipode, the point exactly opposite on the Earth, with both coordinates and whether each one is land or ocean. Free.",
    layers: ["antipodes"], extras: [], view: { center: [0, 20], zoom: 1.4 },
    keywords: "antipodes map antipode finder opposite side of the earth directly opposite point dig a hole through the earth where would i end up antipodal point" },
  { slug: "true-size-of-countries", title: "True Size of Countries", seoTitle: "True Size of Countries: Compare on the Map | Earthdar", menu: "True Size", cat: "earth", tag: "Tool",
    description: "Drag any country across the map to see its true size next to other places. Mercator makes Greenland and Russia look huge; this shows the real shapes.",
    layers: ["truesize"], extras: [], view: { center: [10, 25], zoom: 1.5 },
    keywords: "true size of countries real size map mercator projection distortion country size comparison how big is greenland compared to africa thetruesize" },
```

Where in the menu: after the last `earth` page (or after "Elevation"). `seoTitle` lengths are checked below (all 60 or fewer); descriptions 155 or fewer.

## (d) layer-info (src/layer-info/C.js format: id: { what, from, how })

```js
  "latlng": { what: "A pin you place anywhere on the map. A panel gives its latitude and longitude as decimal degrees and as degrees, minutes and seconds, each with a Copy button.", from: "Calculated in your browser from where you click. Place search uses the Photon geocoder, which runs on OpenStreetMap data. The coordinates are on the WGS 84 datum used by GPS.", how: "Click the map to drop the pin, or type a place or a pair such as 40.7128, -74.006 and press Go. Decimal degrees, degrees with N S E W, and degrees, minutes, seconds all work." },
  "distance": { what: "The shortest path over the Earth's surface between two places (the great circle), drawn on the map, with the distance in miles and kilometers, the starting compass bearing and an approximate flight time.", from: "Calculated in your browser on a sphere of 6,371 km radius, so it can differ from a road or flight distance and by up to about 0.5 percent from distances on the true Earth shape. Flight time is the distance at 500 mph plus 30 minutes, an estimate only. The city list is the 324 cities that have a page on Earthdar, from GeoNames (CC BY 4.0).", how: "Type a city in From and To and pick it from the list, or click two points on the map. Swap turns the trip around; Clear starts over." },
  "antipodes": { what: "The antipode of a place: the point exactly opposite on the Earth, found by flipping the latitude and moving the longitude 180 degrees. Both points are marked, with coordinates and whether each is land or ocean.", from: "Calculated in your browser. Land and ocean come from the Natural Earth 110 m land outlines (public domain), which leave out small islands and lakes, so a tiny island can show as ocean.", how: "Click anywhere on the map, or type a place or coordinates and press Go. Go to antipode moves the map to the opposite point." },
  "truesize": { what: "Countries you can drag around the map. The copy is turned on the globe, so its true size and shape are kept, and it is drawn in the Web Mercator map, where shapes stretch toward the poles. Each copy shows its area in km2 and mi2.", from: "Country outlines from Natural Earth (public domain), simplified, so areas are close to but not exactly the official figures. Areas are calculated in your browser on a sphere.", how: "Click a country to make a copy, then drag the copy. Add as many as you like, change a copy's color, remove one with the cross, or press Clear." },
```

## (e) sources.html rows (Layer / Data / License)

```html
    <tr><td>Latitude longitude finder, antipodes, distance, true size</td><td>Calculated in your browser. Coastlines and country outlines: <a href="https://www.naturalearthdata.com">Natural Earth</a> (land 1:110m, countries). City list for distances: <a href="https://www.geonames.org">GeoNames</a> (the cities that have an Earthdar page). Place search: <a href="https://photon.komoot.io">Photon</a> geocoder, &copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors</td><td>Public domain; CC BY 4.0; ODbL</td></tr>
```

## Things to know

- `atlas-countries.json` is read as GeoJSON with `properties.n` as the name (that is the file as it is now: 242 features, `n`, `a`, `iso`). Area is recomputed on the sphere from the outlines (Brazil, Australia, Russia, Greenland agree with the file's own `a` within about 1 percent; USA 1 percent over).
- Dragging works by rotating the country on the sphere (shortest-arc rotation that carries the grabbed point to the pointer), then drawing the rotated outline in Web Mercator, longitudes unwrapped across 180 and rings around a pole closed along the map's edge; latitudes are held to 85.05.
- The distance line and antipode line are split at the antimeridian.
- Not browser-tested in this run (no server was started, as asked): `node --check` and the Node tests only. Please open each page once, in globe and flat mode, and run the visual check.
