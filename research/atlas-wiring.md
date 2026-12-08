# Atlas layers: wiring (for the manager)

Files built: `public/js/layers/atlas.js` (layer ids `countries`, `continents`, `us-states`, `india-states`), `pipeline/static/build-atlas.mjs`,
`public/data/static/atlas-countries.json` (559 KB), `atlas-us-states.json` (71 KB), `atlas-india-states.json` (49 KB). Source: Natural Earth 1:50m + populated places (public domain).

## (a) LAYERS entries (src/catalog.js, in the earth block)

```js
  // ads: Natural Earth is public domain; the US census population and the statehood years are facts
  countries:  { cat: "earth", label: "Countries", title: "Countries of the World Map", ads: true },
  continents: { cat: "earth", label: "Continents", title: "Continents and Oceans of the World", ads: true },
  "us-states": { cat: "earth", label: "US States", title: "US States and Capitals Map", ads: true },
  "india-states": { cat: "earth", label: "India States", title: "India States and Union Territories Map", ads: true },
```

## (b) LAYER_FILES line (and ORDER in build-pages.mjs)

```js
  atlas: ["countries", "continents", "us-states", "india-states"],
```
ORDER: add `"atlas"` anywhere after the core files (it uses no other layer file's globals), for example right after `"reference"`.

## (c) PAGES entries

Layer `countries` is one layer; the six region pages only change `view`. Every page has extras `[]` except where listed (no other layer fits; add `"timezones"` etc. if you want).

```js
  { slug: "countries-map", title: "Countries of the World Map", seoTitle: "Countries of the World Map: Click a Country | Earthdar", menu: "Countries", cat: "earth", tag: "Static",
    description: "World map of every country: click one for its capital, population, area, continent and region. Hover to highlight, filter by continent.",
    layers: ["countries"], extras: ["timezones", "plates"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "countries of the world map world map with countries political map capitals population area list of countries map" },
  { slug: "europe-countries-map", title: "Europe Countries Map", seoTitle: "Europe Countries Map: Capitals and Population | Earthdar", menu: "Europe", cat: "earth", tag: "Static",
    description: "Map of the countries of Europe: click a country for its capital, population, area and region. Hover to highlight; zoom in for small states.",
    layers: ["countries"], extras: ["timezones"], view: { center: [15, 52], zoom: 3.4 },
    keywords: "europe map countries european countries and capitals map of europe political map eu countries" },
  { slug: "africa-countries-map", title: "Africa Countries Map", seoTitle: "Africa Countries Map: Capitals and Population | Earthdar", menu: "Africa", cat: "earth", tag: "Static",
    description: "Map of the countries of Africa: click a country for its capital, population, area and region. Hover to highlight; zoom in for small countries.",
    layers: ["countries"], extras: ["timezones"], view: { center: [20, 2], zoom: 2.8 },
    keywords: "africa map countries african countries and capitals map of africa political map" },
  { slug: "asia-countries-map", title: "Asia Countries Map", seoTitle: "Asia Countries Map: Capitals and Population | Earthdar", menu: "Asia", cat: "earth", tag: "Static",
    description: "Map of the countries of Asia: click a country for its capital, population, area and region. Hover to highlight; zoom in for small states.",
    layers: ["countries"], extras: ["timezones"], view: { center: [95, 35], zoom: 2.6 },
    keywords: "asia map countries asian countries and capitals map of asia political map" },
  { slug: "south-america-countries-map", title: "South America Countries Map", seoTitle: "South America Countries Map: Capitals | Earthdar", menu: "South America", cat: "earth", tag: "Static",
    description: "Map of the countries of South America: click a country for its capital, population, area and region. Hover to highlight a country.",
    layers: ["countries"], extras: ["timezones"], view: { center: [-60, -16], zoom: 2.9 },
    keywords: "south america map countries south american countries and capitals map of south america political map" },
  { slug: "north-america-countries-map", title: "North America Countries Map", seoTitle: "North America Countries Map: Capitals | Earthdar", menu: "North America", cat: "earth", tag: "Static",
    description: "Map of the countries of North America, Central America and the Caribbean: click one for its capital, population, area and region.",
    layers: ["countries"], extras: ["timezones"], view: { center: [-95, 42], zoom: 2.5 },
    keywords: "north america map countries central america caribbean countries and capitals map of north america political map" },
  { slug: "oceania-countries-map", title: "Oceania Countries Map", seoTitle: "Oceania Countries Map: Capitals and Islands | Earthdar", menu: "Oceania", cat: "earth", tag: "Static",
    description: "Map of the countries of Oceania: Australia, New Zealand and the Pacific islands. Click one for its capital, population, area and region.",
    layers: ["countries"], extras: ["timezones"], view: { center: [155, -18], zoom: 2.6 },
    keywords: "oceania map countries pacific islands australia new zealand fiji papua new guinea countries and capitals map of oceania" },
  { slug: "continents-and-oceans", title: "Continents and Oceans Map", seoTitle: "Continents and Oceans Map of the World | Earthdar", menu: "Continents", cat: "earth", tag: "Static",
    description: "World map of the seven continents and five oceans: click a continent or ocean for its area and facts, such as the highest point.",
    layers: ["continents"], extras: ["plates"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "seven continents five oceans map world continents map oceans of the world pacific atlantic indian southern arctic" },
  { slug: "us-states-and-capitals", title: "US States and Capitals Map", seoTitle: "US States and Capitals Map: All 50 States | Earthdar", menu: "US States", cat: "earth", tag: "Static",
    description: "Map of the 50 US states and Washington, DC with their capitals: click a state for its capital, abbreviation, population, area and statehood year.",
    layers: ["us-states"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "us states and capitals map 50 states united states map state capitals list statehood year population by state" },
  { slug: "india-states-map", title: "India States and Union Territories Map", seoTitle: "India States Map: States, Capitals, Territories | Earthdar", menu: "India States", cat: "earth", tag: "Static",
    description: "Map of India's states and union territories with their capitals: click one for its capital, type and area. Borders as drawn by Natural Earth.",
    layers: ["india-states"], extras: [], view: { center: [80, 22], zoom: 4.2 },
    keywords: "india map states and capitals india states and union territories list of indian states map of india political map" },
```
(`extras: [], ` is fine; if the build wants the key absent, drop it. The six region pages use `extras: ["timezones"]`; change to `[]` if you prefer none.)

Optional, `src/seo.js` CREDITS (one per layer; the same line for all four):
`countries: ["Natural Earth (public domain)", "https://www.naturalearthdata.com"],` and the same for `continents`, `"us-states"` (add ", US Census Bureau 2020"), `"india-states"` (add ", borders as drawn by Natural Earth").

## (d) Layer-info text (src/layer-info/C.js format: `"id": { what, from, how }`)

```js
  "countries": { what: "Every country and territory, colored so neighbors differ. Hover to highlight one; names show as you zoom in.", from: "Natural Earth (public domain), 1:50m map. Capital and region come from its attributes; population is its estimate; area is measured from the outlines. A fixed map, not a live feed.", how: "Click a country for its capital, population, area, continent and region. Filter by continent, or open the list in the side panel and sort by name, population or area." },
  "continents": { what: "The continents in six colors (Antarctica in gray) and the five oceans, labeled.", from: "Natural Earth (public domain) for the shapes. Areas and highest points are standard reference figures. A fixed map, not a live feed.", how: "Click a continent or an ocean, or its label, for its area and facts such as the highest point or deepest trench. The side-panel list sorts by name or area." },
  "us-states": { what: "The 50 US states and Washington, DC, with a dot for each capital. Names show as you zoom in.", from: "Natural Earth (public domain) for the shapes and capital places. Population is the 2020 US census; statehood years and capitals are from a hand-checked table. Area is measured from the outlines.", how: "Click a state or a capital dot for the state name, capital, abbreviation, population, area and statehood year. The list in the side panel sorts by name, population or area." },
  "india-states": { what: "India's 28 states and 8 union territories, with a dot for each capital. Borders are shown as Natural Earth draws them.", from: "Natural Earth (public domain) admin-1 map and a hand-checked table of capitals. Area is measured from the outlines. A fixed map, not a live feed.", how: "Click a state or union territory, or a capital dot, for its name, capital, type, code and area. Filter by States or Union Territories, or use the list in the side panel." },
```

## (e) public/sources.html row

```html
    <tr><td>Countries, continents, US states, India states</td><td><a href="https://www.naturalearthdata.com">Natural Earth</a> 1:50m admin-0, admin-1 and populated places (map data and capitals; India borders as drawn by Natural Earth); US state population from the 2020 US census</td><td>Public domain</td></tr>
```

## Notes
- Sources of numbers: country population = Natural Earth POP_EST (mostly 2019 estimates); areas of countries, states and Indian states are measured by the build script from the unsimplified Natural Earth outlines, rounded (so they differ slightly from official figures). US state populations are the 2020 census counts; statehood years are a hand table. Continent and ocean areas, and highest points, are standard reference figures (Asia 44.58M km2 ... Pacific 165.25M km2); ocean deepest points are named without depths; Arctic has none. Indian states have no population (not sourced).
- Himachal Pradesh is typed State by hand (Natural Earth lists it as Union Territory). J&K shows "Srinagar, Jammu"; Chandigarh is listed for Punjab, Haryana and itself.
- Dependencies without a Natural Earth capital got a hand-written capital town only where sure (Greenland: Nuuk, Puerto Rico: San Juan ...); the rest show the continent in the list subtitle.
- Not run in a browser (no servers allowed): check the first load at 1400 and 375 wide, that the basemap's own country labels do not collide with the layer's names, and the list/panel behavior.
