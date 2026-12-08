# Civic maps: ZIP Codes, Area Codes, Congressional Districts (wiring, for the manager)

Files built: `public/js/layers/civic.js` (three layers), `pipeline/static/build-civic.mjs` + `pipeline/static/civic-lib.mjs` (re-runnable: `node pipeline/static/build-civic.mjs [districts|zip|area] [--refresh]`; downloads cached in `~/.cache/earthdar-civic`),
`public/data/static/congress-districts.json` (566 KB), `zip-codes.json` (1.7 MB), `area-codes.json` (358 KB), `tools/civic.test.mjs` (`node --test tools/civic.test.mjs`, 5 tests pass).
Not run in a browser and `build-pages.mjs` not run. The layer code ran clean against a stub map (3 layers on/off, 437 / 0 / 370 list items).

Data and licenses (every one is public domain or CC0; nothing is estimated):
- Districts: US Census Bureau cartographic boundary file `cb_2024_us_cd119_20m` (119th Congress, 1:20,000,000, public domain), rounded to 3 decimals. 437 shapes = 435 voting districts + the delegates of DC and Puerto Rico (the file has no other territory). Members and party: `unitedstates/congress-legislators` `legislators-current.json` (CC0), downloaded 2026-12-07: R 218, D 216, 1 Independent (CA-3), 2 vacant (FL-20, TX-23) as that dataset stands; plus both senators per state for the detail. Rebuild after any special election.
- ZIP: Census 2024 Gazetteer ZCTA file (centroid), ACS 5-year 2020-2024 table B01003 (population, from the table-based summary file used by the state-stat maps), Census 2020 ZCTA relationship files (county and place with the most land in the ZCTA), 2024 Gazetteer places (nearest place of the state for the ZCTAs that no place overlaps, mostly rural). All public domain. 33,791 ZCTAs, one dot each, no polygons (33k polygons would be tens of MB). A ZCTA is the Census approximation of a ZIP Code area, not the Postal Service's own list (no PO-box-only or unique-organization ZIPs; a few ZCTAs have no population).
- Area codes: Wikidata (CC0): the US places that carry the "local dialing code" property (P473) with a coordinate, one SPARQL query per leading digit, 22,662 places and 370 geographic area codes after dropping toll-free, N11, x00 and other non-geographic codes. State per place from the nearest Census ZCTA. NANPA's own report pages were not reachable from the build machine and carry no clear license, so they are not used; the libphonenumber geocoding list (Apache 2.0) was checked and not used (2013 data, no coordinates). Consequences: area codes appear as dots of the places that list them (colored so that neighboring codes differ), not as polygons; 85 of the 370 codes have fewer than 3 places on Wikidata (new overlays); Canadian and Caribbean NANP codes are not included (US only). Time zones: the page offers the existing `timezones` layer as an extra rather than shipping a derived (ODbL) time-zone field.

## (a) LAYERS entries (src/catalog.js, in the earth block)

```js
  // ads: US Census Bureau (public domain), congress-legislators (CC0) and Wikidata (CC0) data
  "congress-districts": { cat: "earth", label: "Congress Districts", title: "Congressional District Map", ads: true },
  "zip-codes": { cat: "earth", label: "ZIP Codes", title: "ZIP Code Map", ads: true },
  "area-codes": { cat: "earth", label: "Area Codes", title: "Area Code Map", ads: true },
```
(The register lines in civic.js read `id: "...", cat: "earth", label: "...", title: "..."` with `kind: "overlay"` for districts and `kind: "points"` for the other two, identical to these.)

## (b) LAYER_FILES line (and ORDER in build-pages.mjs, anywhere after the core files, e.g. after "statestats")

```js
  civic: ["congress-districts", "zip-codes", "area-codes"],
```

## (c) PAGES entries

```js
  { slug: "congressional-district-map", title: "Congressional District Map", seoTitle: "Congressional District Map: 119th Congress by Party", menu: "Congress Districts", cat: "earth", tag: "Static",
    description: "Map of the 435 US House districts of the 119th Congress colored by party. Click a district for its member, party and senators, or find a state or member.",
    layers: ["congress-districts"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "congressional district map us house districts map 119th congress districts who is my representative congressional districts by state house of representatives map by party" },
  { slug: "zip-code-map", title: "ZIP Code Map", seoTitle: "ZIP Code Map: Find a ZIP Code, City, County and Population", menu: "ZIP Codes", cat: "earth", tag: "Static",
    description: "Find any US ZIP code on a map: its city, county, state and population from the Census, or search a city to list its ZIP codes. One dot for every ZIP area.",
    layers: ["zip-codes"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "zip code map zip code lookup zip code finder zip codes by city zip code population what county is my zip code in find zip code zcta map" },
  { slug: "area-code-map", title: "Area Code Map", seoTitle: "Area Code Map: Find a US Area Code by Code or State", menu: "Area Codes", cat: "earth", tag: "Static",
    description: "Map of US telephone area codes: dots colored by code, find a code or list the codes of a state, and switch on time zones to see where they meet.",
    layers: ["area-codes"], extras: ["timezones"], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "area code map usa area code lookup area codes by state what state is area code area code time zone map us area codes list overlay area codes" },
```

## (d) Layer-info text (src/layer-info/C.js format)

```js
  "congress-districts": { what: "The US House districts of the 119th Congress, each shaded by the party of its member: red for Republican, blue for Democrat, purple for Independent, gray for a vacant seat. Labels give state and district number (AL is the one seat of a state, Del a delegate).", from: "District boundaries: US Census Bureau cartographic boundary file cb_2024_us_cd119_20m, 1:20,000,000 (public domain). Members and parties: the congress-legislators dataset (CC0), as of December 2026; the file holds the 435 voting districts plus the delegates of DC and Puerto Rico. A fixed file, not a live feed: a special election or party change shows after the next rebuild. The boundaries are generalized, so use the official lookup of the House for an address.", how: "Click a district for its member, party, the state's senators and the member's website. Filter by party, find a member or state, or sort the list by district, member or state." },
  "zip-codes": { what: "Every ZIP Code Tabulation Area in the US, one dot at its center, from about zoom 5; the ZIP code is written beside the dot when you zoom in. Find a ZIP code or a city to see where it is.", from: "US Census Bureau (public domain): 2024 Gazetteer ZCTA centers, American Community Survey 5-year 2020-2024 population (B01003), the 2020 ZCTA relationship files for county and place, and the 2024 Gazetteer places. A ZCTA is the Census approximation of a ZIP Code area, not the Postal Service's list: PO-box-only and single-organization ZIP codes are missing, and for a rural ZCTA the place is the nearest Census place. A fixed file, not a live feed.", how: "Press Find, type a ZIP code (or its first digits) or a city, and pick a result: the map moves to it and the panel shows place, county, state and population. Click any dot for the same." },
  "area-codes": { what: "US telephone area codes as dots, one for every place that lists the code, colored so that neighboring codes differ; the code is written over the middle of its dots. Find a code or all the codes of a state.", from: "Wikidata (CC0): places with a local dialing code and a location, 22,662 places and 370 geographic area codes, state from the nearest Census ZCTA (public domain). Toll-free and special codes, and Canadian and Caribbean codes, are not included. Only places that Wikidata lists are drawn, so a recent overlay code may show few dots and areas are not outlined. A fixed file, not a live feed.", how: "Press Find and type a code or a state, or click a dot or a code on the map: its dots stay lit, the rest fade, and the panel names its states and the number of places. Switch on Time Zones in the extras to see where the zones cross the codes." },
```

## (e) public/sources.html rows

```html
    <tr><td>Congressional district map</td><td><a href="https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html">US Census Bureau, cartographic boundary file cb_2024_us_cd119_20m</a> (119th Congress districts); members from <a href="https://github.com/unitedstates/congress-legislators">congress-legislators</a></td><td>Public domain (US government); congress-legislators CC0</td></tr>
    <tr><td>ZIP code map</td><td><a href="https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html">US Census Bureau, 2024 Gazetteer files</a> (ZCTA centers and places), <a href="https://www.census.gov/geographies/reference-files/time-series/geo/relationship-files.2020.html">2020 ZCTA relationship files</a> and <a href="https://data.census.gov/table/ACSDT5Y2024.B01003">American Community Survey 5-year 2020-2024, table B01003</a></td><td>Public domain (US government)</td></tr>
    <tr><td>Area code map</td><td><a href="https://www.wikidata.org">Wikidata</a> (places with a local dialing code, property P473); state from the <a href="https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html">US Census Bureau Gazetteer</a></td><td>CC0 (Wikidata); public domain (US government)</td></tr>
```

Optional, `src/seo.js` CREDITS: `"congress-districts": ["US Census Bureau (public domain), congress-legislators (CC0)", "https://github.com/unitedstates/congress-legislators"],` `"zip-codes": ["US Census Bureau (public domain)", "https://www.census.gov/geographies/reference-files/time-series/geo/gazetteer-files.html"],` `"area-codes": ["Wikidata (CC0), US Census Bureau (public domain)", "https://www.wikidata.org"],`

## src/products.js additions  (SEPARATE BLOCK, placed after the five blocks; pattern `countries: { label, std:false, tip, absorbs:{countries:"self"} }`)

```js
  "congress-districts": { label: "Congress Districts", std: false, tip: "US House districts by party, 119th Congress", absorbs: { "congress-districts": "self" } },
  "zip-codes": { label: "ZIP Codes", std: false, tip: "Find a ZIP code: place, county, population", absorbs: { "zip-codes": "self" } },
  "area-codes": { label: "Area Codes", std: false, tip: "US area codes by place and state", absorbs: { "area-codes": "self" } },
```

## Notes
- Checked: node tests (data counts, party counts, ZIP prefix / city / "city, ST" search, area code and state search); 90210 = Los Angeles, CA (the place with the most land in that ZCTA, not Beverly Hills), 10001 New York, 82001 Cheyenne, 59001 Absarokee; 212 = 52 places in NY; 808 HI; 787 PR.
- To check in a browser at 1400 and 375 wide (visual-check skill): the district labels (zoom 4.6 up) against the basemap labels, the Find panel as a bottom sheet with the keyboard, the filter bar (Party tabs + Find + readout) on the phone, 33,791 ZIP dots drawn from zoom 4.5 (performance on a phone), area-code labels at zoom 3.4. `?zip=90210` on the ZIP page opens that ZIP.
- Layers add no base-map label hiding. District fills sit under the base labels (`ctx.firstSymbol()`); ZIP and area-code dots sit on top.
- The party filter is saved in `congress.party`. The Find panel (a search box, a state list on districts and area codes) follows the airports Find in places.js.
- Unverified: the dataset's idea of "current" members at the moment of a rebuild; whether the Wikidata set drifts as editors change it (rebuild, then run the tests: they require > 300 codes); the layer look in a real browser.
