# Energy maps: wiring (for the manager)

Top-50 idea #47: Power Plants (#241), Nuclear Plants (#242), Wind Farms (#243), Solar Farms (#244).

Files built (nothing in shared files was edited, `build-pages.mjs` was not run, nothing committed):

| File | What |
|---|---|
| `public/js/layers/energy.js` | the four layers `power-plants`, `nuclear-plants`, `wind-farms`, `solar-farms` (one file, `E.register` like places.js) |
| `pipeline/static/build-energy.mjs` | the one re-runnable builder (`node pipeline/static/build-energy.mjs`; downloads cached in `~/.cache/earthdar-build/energy`) |
| `pipeline/static/energy-lib.mjs`, `xlsx-lite.mjs`, `energy-nuclear.rq` | fuel groups / CSV / helpers, a dependency-free zip + xlsx reader (EIA-860 is xlsx), the Wikidata query |
| `public/data/static/energy-*.json` (7 files) | see below; every file is under 1 MB (about 1.2 MB gzipped in all, loaded per page) |
| `tools/energy.test.mjs` | `node --test tools/energy.test.mjs` (6 tests: pure functions plus a sanity check of the data) |

Data files and counts (built 2026-12-07):

| File | Rows | Bytes | Source and license |
|---|---|---|---|
| `energy-plants-us.json` | 13,788 US plants, all fuels | 995 KB | EIA Form 860, 2025 release: US government, public domain (eia.gov "Copyrights and Reuse") |
| `energy-world.json` | 13,348 plants outside the US (coal, gas, oil, hydro, biomass, geothermal, other) | 806 KB | WRI Global Power Plant Database v1.3 (data of 2021): CC BY 4.0 (README.txt of the download and the dataset page both say so) |
| `energy-world-wind.json` / `energy-world-solar.json` | 4,205 / 7,382 | 256 / 411 KB | same WRI database |
| `energy-wind-us.json` | 1,886 US wind projects (76,000 turbines grouped), owner joined from EIA-860 | 134 KB | USGS US Wind Turbine Database v9.1 (2026-09-28): "free and in the public domain" (energy.usgs.gov/uswtdb) |
| `energy-solar-us.json` | 6,611 US large-scale solar facilities (1 MW and up) | 436 KB | USGS / LBNL Large-Scale Solar PV Database v4.0 (2026-04-14): "free and in the public domain" (energy.usgs.gov/uspvdb) |
| `energy-nuclear.json` | 255 plants: 176 operating, 14 under construction, 65 shut down | 18 KB | US: EIA-860 (units operable / under construction / retired). Elsewhere: WRI database, status and extra plants from Wikidata (CC0, wikidata.org Licensing page) |

Totals on the maps: power plants 38,843 plants and 5.8 TW (US 1.3 TW from EIA 2025 plus the rest of the world from 2021 data, so the world is understated); wind 6,091 farms, 350 GW; solar 13,993 farms, 282 GW; nuclear 381 GW operating.

How it behaves: dots colored by fuel (nuclear: by status) and sized by capacity (radius from sqrt of MW, growing with zoom). **No clustering** (it would hide the fuel colors). Instead the map **thins by capacity**: one map layer per tier, each with its own `minzoom` (power plants: 1 GW+ from the start, 500 MW from zoom 3.5, 200 MW at 4.5, 60 MW at 5.5, 15 MW at 6.5, everything at 7.5), so 39,000 dots stay readable and fast. A filter change re-sends the GeoJSON in about 30 ms (measured in the browser pane with all 38,843 points). The list in the panel shows the 300 largest of what passes the filters (sort by capacity, name, country, newest). Filter chips: fuel (or status for nuclear), a minimum size (All / 100+ MW / 1 GW+; wind and solar All / 50+ / 200+); none selected = all. The bottom bar counts plants and total MW (nuclear: operating / building / shut down counts and operating GW). Click shows name, capacity, fuel or status, owner, commissioning year, state, country, source (wind: turbines, hub height, maker, onshore/offshore; solar: DC capacity, technology, mounting, area; nuclear: units, shut-down year where known).

Checked in the browser pane at 1400 and 375 wide (a temporary copy of the places page pointing at energy.js; deleted): all four pages, filter chips, list, detail panel; `tools/overlap-check.js` returned nothing on all four at both widths. On a phone the bar is one row that scrolls sideways (core behavior), so the count at its end shows after scrolling; the list header ("300 largest plants") is visible at once. Not checked: the real built pages (the manager builds them), the translated pages.

## (a) LAYERS entries (src/catalog.js, in the earth block)

```js
  // ads: EIA (US government, public domain), USGS (public domain), WRI Global Power Plant Database (CC BY 4.0, credited), Wikidata (CC0)
  "power-plants": { cat: "earth", label: "Power Plants", title: "Power Plants Map", ads: true },
  "nuclear-plants": { cat: "earth", label: "Nuclear Plants", title: "Nuclear Power Plants Map", ads: true },
  "wind-farms": { cat: "earth", label: "Wind Farms", title: "Wind Farms Map", ads: true },
  "solar-farms": { cat: "earth", label: "Solar Farms", title: "Solar Farms Map", ads: true },
```

## (b) LAYER_FILES line (and ORDER in build-pages.mjs)

```js
  energy: ["power-plants", "nuclear-plants", "wind-farms", "solar-farms"],
```
ORDER: add `"energy"` anywhere after the core files (it uses no other layer file's globals).

## (c) PAGES entries

```js
  { slug: "power-plants-map", title: "Power Plants Map", seoTitle: "Power Plants Map: Every Plant by Fuel and Capacity | Earthdar", menu: "Power Plants", cat: "earth", tag: "Static",
    description: "Map of about 39,000 power plants worldwide, colored by fuel and sized by capacity: filter coal, gas, hydro, nuclear, wind, solar and more, click one for its owner, megawatts and year.",
    layers: ["power-plants"], extras: [], view: { center: [10, 30], zoom: 1.8 },
    keywords: "power plants map power plants near me power plant locations map power plants in the us power plant map by fuel coal power plants map natural gas power plants map hydroelectric dams map electricity generation map" },
  { slug: "nuclear-power-plants-map", title: "Nuclear Power Plants Map", seoTitle: "Nuclear Power Plants Map: Operating, Building, Shut Down | Earthdar", menu: "Nuclear Plants", cat: "earth", tag: "Static",
    description: "Map of the world's nuclear power plants: operating, under construction and shut down, with capacity, owner and year. Click a plant for details.",
    layers: ["nuclear-plants"], extras: [], view: { center: [10, 30], zoom: 1.8 },
    keywords: "nuclear power plants map nuclear plants near me nuclear reactors map nuclear power plants in the us nuclear power plants in the world list of nuclear power plants shut down nuclear plants" },
  { slug: "wind-farms-map", title: "Wind Farms Map", seoTitle: "Wind Farms Map: US and World Wind Farms by Capacity | Earthdar", menu: "Wind Farms", cat: "earth", tag: "Static",
    description: "Map of wind farms: every US project from the USGS turbine database plus wind farms around the world, sized by megawatts. Click one for its owner, turbines and year.",
    layers: ["wind-farms"], extras: [], view: { center: [-30, 42], zoom: 2.2 },
    keywords: "wind farms map wind farms near me wind turbines map us wind turbine map offshore wind farms map wind farms uk map wind farms europe map wind farm locations" },
  { slug: "solar-farms-map", title: "Solar Farms Map", seoTitle: "Solar Farms Map: US and World Solar Farms by Capacity | Earthdar", menu: "Solar Farms", cat: "earth", tag: "Static",
    description: "Map of solar farms: every large US solar facility from the USGS database plus solar farms around the world, sized by megawatts. Click one for its owner, capacity and year.",
    layers: ["solar-farms"], extras: [], view: { center: [10, 30], zoom: 1.8 },
    keywords: "solar farms map solar farms near me solar power plants map us solar farm map solar farms australia map solar farms uk map large scale solar map solar farm locations" },
```

Optional, `src/seo.js` CREDITS (the credit lines the licenses ask for):
```js
  "power-plants": ["EIA (public domain), WRI Global Power Plant Database (CC BY 4.0)", "https://datasets.wri.org/dataset/globalpowerplantdatabase"],
  "nuclear-plants": ["EIA (public domain), WRI Global Power Plant Database (CC BY 4.0), Wikidata (CC0)", "https://datasets.wri.org/dataset/globalpowerplantdatabase"],
  "wind-farms": ["USGS US Wind Turbine Database (public domain), WRI Global Power Plant Database (CC BY 4.0)", "https://energy.usgs.gov/uswtdb"],
  "solar-farms": ["USGS and LBNL Large-Scale Solar PV Database (public domain), WRI Global Power Plant Database (CC BY 4.0)", "https://energy.usgs.gov/uspvdb"],
```

## (d) Layer-info text (src/layer-info/C.js format)

```js
  "power-plants": { what: "Power plants around the world as dots, colored by fuel (coal, gas, oil, hydro, nuclear, wind, solar, biomass, geothermal, other) and sized by capacity. The biggest plants show first and smaller ones appear as you zoom in.", from: "US plants: the US Energy Information Administration's Form EIA-860, 2025 release (public domain). Everywhere else: the WRI Global Power Plant Database v1.3 (CC BY 4.0), which reflects 2021 and covers about 72% of the world's capacity. A plant is one grid connection point; its fuel is the one with the most capacity there and its year is the first unit's. Battery storage is left out. A fixed map, not a live feed.", how: "Press fuel names in the bar to show only those (none pressed shows all) and choose a minimum size. The bar counts the plants shown and their total capacity. Click a dot for the plant's name, capacity, fuel, owner, year, state and country; the side-panel list holds the 300 largest and sorts by capacity, name, country or year." },
  "nuclear-plants": { what: "Nuclear power plants around the world: green dots are operating, orange are under construction, gray are shut down. Dot size is capacity.", from: "US plants: the EIA Form EIA-860 (2025, public domain), which lists operating, under-construction and retired units. Elsewhere: the WRI Global Power Plant Database (CC BY 4.0, 2021) with status and some added plants from Wikidata (CC0). Status outside the US can lag: a plant under construction at a site that already runs is shown as operating, and new builds may be missing. A fixed map, not a live feed.", how: "Press Operating, Building or Shut down in the bar to show only those. The bar counts each kind and the operating capacity. Click a plant for its status, capacity, owner, first year, state and country (US plants also list their units)." },
  "wind-farms": { what: "Wind farms as dots sized by capacity. The biggest show first and smaller ones appear as you zoom in.", from: "US: the USGS US Wind Turbine Database v9.1 (public domain, with the American Clean Power Association and Lawrence Berkeley National Laboratory), turbines grouped into projects, with owners from EIA-860. Elsewhere: the WRI Global Power Plant Database (CC BY 4.0, 2021), whose coverage of wind is partial. A fixed map, not a live feed.", how: "Choose a minimum size in the bar; it counts the farms shown and their total capacity. Click a dot for the farm's name, capacity, owner, year, state or country and, for US farms, the number of turbines, hub height, maker and whether it is offshore." },
  "solar-farms": { what: "Solar farms as dots sized by capacity. The biggest show first and smaller ones appear as you zoom in.", from: "US: the USGS and Lawrence Berkeley National Laboratory Large-Scale Solar Photovoltaic Database v4.0 (public domain), facilities of 1 megawatt and up, with owners from EIA-860. Elsewhere: the WRI Global Power Plant Database (CC BY 4.0, 2021), where coverage is partial. A fixed map, not a live feed.", how: "Choose a minimum size in the bar; it counts the farms shown and their total capacity. Click a dot for the farm's name, capacity, owner, year, state or country and, for US farms, the DC capacity, technology, mounting and area." },
```

## (e) public/sources.html rows

```html
    <tr><td>US power plants</td><td><a href="https://www.eia.gov/electricity/data/eia860/">US Energy Information Administration, Form EIA-860</a> (2025 release: plant locations, owners, capacity, fuel, first year; the 2025 file also gives US nuclear status)</td><td>US government work, public domain</td></tr>
    <tr><td>Power plants outside the US, world wind and solar farms</td><td><a href="https://datasets.wri.org/dataset/globalpowerplantdatabase">WRI Global Power Plant Database</a> v1.3 (World Resources Institute and data contributors; data of 2021)</td><td>CC BY 4.0</td></tr>
    <tr><td>US wind farms</td><td><a href="https://energy.usgs.gov/uswtdb">US Wind Turbine Database</a> (USGS, American Clean Power Association, Lawrence Berkeley National Laboratory)</td><td>Public domain</td></tr>
    <tr><td>US solar farms</td><td><a href="https://energy.usgs.gov/uspvdb">US Large-Scale Solar Photovoltaic Database</a> (USGS and Lawrence Berkeley National Laboratory)</td><td>Public domain</td></tr>
    <tr><td>Nuclear plant status outside the US</td><td><a href="https://www.wikidata.org">Wikidata</a> (shut-down and under-construction nuclear plants)</td><td>CC0</td></tr>
```

## src/products.js (add after the places layers; one row per layer, same shape as `countries`). NOT part of the five blocks above.

```js
  "power-plants": { label: "Power Plants", std: false, tip: "Power plants of the world by fuel and capacity", absorbs: { "power-plants": "self" } },
  "nuclear-plants": { label: "Nuclear Plants", std: false, tip: "Nuclear plants: operating, building, shut down", absorbs: { "nuclear-plants": "self" } },
  "wind-farms": { label: "Wind Farms", std: false, tip: "Wind farms sized by capacity", absorbs: { "wind-farms": "self" } },
  "solar-farms": { label: "Solar Farms", std: false, tip: "Solar farms sized by capacity", absorbs: { "solar-farms": "self" } },
```

## Notes and things not verified

- **Attribution:** WRI asks for the citation "Global Energy Observatory, Google, KTH Royal Institute of Technology in Stockholm, Enipedia, World Resources Institute. 2019. Global Power Plant Database" (README.txt); the map attribution and layer-info credit WRI and the license. USGS asks for "provided by the U.S. Geological Survey, American Clean Power Association, and Lawrence Berkeley National Laboratory via https://energy.usgs.gov/uswtdb" (wind) and the same with LBNL via `/uspvdb` (solar): the source rows above carry it, add the exact sentence wherever the site's credits page lists sources, if you want it verbatim.
- **Not used:** the NRC reactor list and OSM. EIA-860 already has every US reactor with a status (retired and proposed sheets included), so NRC was not needed; OSM (ODbL, share-alike) was left out on purpose.
- **Nuclear outside the US is the weak spot.** WRI is from 2021 and has no status; Wikidata is patchy. Shut-down status and new plants come from Wikidata (65 shut down in total, 14 under construction, against roughly 60 under construction in the world today), so the "Building" chip is incomplete outside the US, and a site with some units building and some running shows as operating. Wikidata items with no coordinates, country or label are skipped; "cancelled" and "proposed" are not shown. Many German plants show shut down (Wikidata says decommissioned); I did not check each Wikidata match by hand. Capacity is blank ("Not listed") for a few Wikidata-only plants.
- WRI 2021 means newer plants outside the US (and everything that closed since) are not on the power, wind and solar maps; US data is 2025. The layer-info says so.
- US plant `mw` is the nameplate sum of operable units (operating, standby, out of service), batteries and flywheels left out; the plant's year is its oldest unit's. A plant is one EIA plant code, so a big site with several codes shows as several dots.
- The USGS wind database has no owner field: owners come from joining the EIA plant code (`eia_id`) where it exists (some projects have none, then no owner row). Project position is the median turbine position.
- Press-only check on a phone: the bar scrolls sideways, so the count sits past the last chip. Fuel chip names Geothermal and Biomass are shortened to Geo and Bio (full name in the tooltip).
- `.claude/launch.json`: no entry needed (static pages served like the other maps); no new shared files.
- To refresh: delete `~/.cache/earthdar-build/energy` and run the builder (the EIA URL is `eia860<year>.zip`; change the year in `build-energy.mjs` when EIA publishes 2026).
