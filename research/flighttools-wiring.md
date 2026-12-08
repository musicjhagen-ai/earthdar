# Flight tools: wiring (for the manager)

Files written (nothing else was touched):

- `public/js/layers/flighttools.js` registers the two layers `flight-path` and `flight-duration`.
- `public/js/geomath2.js` is the new pure math (`window.GeoMath2`, and `module.exports` in Node): destination point, circles, final bearing, vertex (highest latitude), flight-time bands, airport search. It needs `geomath.js` loaded first (in Node it finds it in `globalThis.__GeoMath`, or by `require` in plain CommonJS).
- `tools/flighttools.test.mjs` is the test (`node --test tools/flighttools.test.mjs`, 12 tests).
- Data read at runtime: `public/data/static/airports.json` (OurAirports, public domain; the layer keeps the rows that have an IATA code). Nothing new was downloaded.

## Needed outside this agent's files

1. **Load the math before the layer file.** In `build-pages.mjs` (line ~236, `for (const f of files) { if (f === "geotools") tags.push('<script src="/js/geomath.js"></script>'); ... }`) make flighttools load both scripts, in this order, once per page:
   `<script src="/js/geomath.js"></script>` then `<script src="/js/geomath2.js"></script>` then `<script src="/js/layers/flighttools.js"></script>`. If a page can have both `geotools` and `flighttools`, add geomath.js only once. `flighttools.js` returns quietly if either global is missing.
2. **src/products.js**: `tools/check-catalog.mjs` requires every layer to be in a product. Suggested rows (std: false, each absorbs itself):

```js
  "flight-path": { label: "Flight Path", std: false, tip: "Great-circle route between airports with distance and flight time", absorbs: { "flight-path": "self" } },
  "flight-duration": { label: "Flight Duration", std: false, tip: "Flight-time rings around an airport and the airports in each band", absorbs: { "flight-duration": "self" } },
```

3. **Category**: `earth`, as for geotools. If a `tools` category appears, change `cat` in (a), (c) and the two `register` lines in `flighttools.js`.
4. The duration page uses the map's own clicks (crosshair cursor): the page must NOT list the `forecast` layer.
5. No `ids` conflict: sources and layers are all prefixed `ft-`.

## (a) LAYERS entries (src/catalog.js)

The register lines in `flighttools.js` match these exactly (id, cat, label, title, kind overlay).

```js
  "flight-path":     { cat: "earth", label: "Flight Path", title: "Flight Path: Great Circle Map", ads: true },
  "flight-duration": { cat: "earth", label: "Flight Duration", title: "Flight Duration Map", ads: true },
```

## (b) LAYER_FILES

```js
  flighttools: ["flight-path", "flight-duration"],
```

## (c) PAGES (PAGE_DEFS entries)

```js
  { slug: "flight-path-map", title: "Flight Path: Great Circle Map", seoTitle: "Flight Path Map: Great Circle Route Calculator | Earthdar", menu: "Flight Path", cat: "earth", tag: "Tool",
    description: "Draw the great-circle route between two airports with distance in miles, km and nautical miles, approximate flight time, bearings and highest latitude.",
    layers: ["flight-path"], extras: [], view: { center: [-30, 35], zoom: 1.6 },
    keywords: "flight path map great circle map great circle calculator flight distance calculator airport to airport distance flight time calculator shortest flight route great circle route multi city route" },
  { slug: "flight-duration-map", title: "Flight Duration Map", seoTitle: "Flight Duration Map: How Far Can You Fly? | Earthdar", menu: "Flight Duration", cat: "earth", tag: "Tool",
    description: "Pick an airport to see rings for 1, 2, 4, 6, 8 and 10 hours of flying, with the major airports inside each band and the distance and time to each.",
    layers: ["flight-duration"], extras: [], view: { center: [-30, 35], zoom: 1.6 },
    keywords: "flight duration map flight time map how far can i fly in 4 hours flight time from airport nonstop flight range map flight time rings airports within hours of flying" },
```

Lengths: seoTitle 57 and 52 characters; descriptions 151 and 146 (all within 60 and 155). Menu: after "City Distance" in the `earth` group.

## (d) layer-info (src/layer-info/C.js format: id: { what, from, how })

```js
  "flight-path": { what: "The shortest route over the Earth's surface (the great circle) between airports, drawn on the map. A panel gives the distance in miles, kilometers and nautical miles, an approximate flight time, the bearing at the start and at the end, and the highest latitude the route reaches. A dashed straight line on the flat map can be added for comparison, and stops can be added for a route with several legs.", from: "Calculated in your browser on a sphere of 6,371 km radius, so it can differ from a flown distance and by up to about 0.5 percent from distances on the true Earth shape. Flight time is the distance at 500 mph plus 30 minutes for each leg, an estimate only. Airports: OurAirports (public domain).", how: "Type an airport code, such as JFK, or a city in From and To and pick it from the list. Add stop adds a leg; the cross removes a stop; Clear starts over. Tick Straight line to see the flat-map line." },
  "flight-duration": { what: "Rings around an airport for flights of 1, 2, 4, 6, 8 and 10 hours, each labeled with its hours. The panel lists the large airports inside each band, nearest first, with the distance.", from: "Calculated in your browser. The rings are circles on the globe at the distance a plane covers in that time at 500 mph, after 30 minutes for takeoff and landing, so the times are approximate and ignore winds, routes and stops. Airports: OurAirports (public domain); the large airports of its list are shown.", how: "Type an airport code or city, or click the map to take the nearest large airport. Click an airport in the list to draw the route to it and see its distance and flight time." },
```

## (e) sources.html row (Layer / Data / License)

```html
    <tr><td>Flight path, flight duration</td><td>Calculated in your browser. Airports (names, codes, positions): <a href="https://ourairports.com">OurAirports</a></td><td>Public domain</td></tr>
```

## Things to know

- The airports file has only two size classes, `L` (large, about 1,170 with an IATA code) and `M`; there is no passenger or ranking field. The duration page therefore lists the `L` airports, nearest first, 10 per band with a "Show all" button. A click on the map picks the nearest `L` airport.
- The vertex of JFK to HKG is about 84 N (nearly over the pole), checked in the tests. When a route's top lies outside the route (for example a short northeast hop) the farther endpoint is reported.
- The great-circle line and the rings are split at the antimeridian; a ring around a pole is cut once. The dashed straight line is drawn the short way round (longitudes unwrapped), which MapLibre draws as a flat line; in globe mode it follows the globe.
- Not browser-tested (no server was started, as asked): `node --check` and the Node tests only. Please open each page once, in globe and flat mode, at about 1400 and 375 wide, and run the visual check.
