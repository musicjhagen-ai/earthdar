# Health maps: wiring (for the manager)

Files built: `public/js/layers/health.js` (four layers), `pipeline/static/build-health.mjs`, `pipeline/static/build-us-counties.mjs`, `tools/health.test.mjs` (`node --test tools/health.test.mjs`, 6 tests, all pass), data `public/data/static/health.json` (14 KB), `lyme-counties.json` (19 KB), `atlas-us-counties.json` (1.35 MB, 3,141 counties; also loaded by the Lyme layer, so it must stay). The state layers also load `atlas-us-states.json`.

Layers: `measles-map` (Measles), `flu-activity` (Flu Activity), `wastewater-virus` (Wastewater), `lyme-disease` (Lyme Disease). Ideas #28, #27, #29, #33. **#30 Tick Map is NOT built**, see "Not built" below.

## Data, licenses, as-of dates (built 2026-12-07)

- Measles: CDC "Measles Cases and Outbreaks" (cdc.gov/measles/data-research). The map reads the JSON file behind CDC's own state map, `https://www.cdc.gov/wcms/vizdata/measles/MeaslesCasesMap.json` (state cases for 2024, 2025, 2026). Data as of Dec 3, 2026: 6,943 confirmed cases in 2026 (6,924 among residents in 47 jurisdictions, 19 international visitors), 43 new outbreaks (page text). New York State and New York City are reported apart by CDC; the map adds them (New York 351 = 344 + 7) and the detail shows both. 51 states with data. CDC page content is public domain (US government work); the JSON file is not a documented API, so the builder fails loudly if its shape changes.
- Flu (ER visits tab): data.cdc.gov `f3zz-zga5`, Level of Acute Respiratory Illness (ARI) Activity by State, week ending Nov 28, 2026, 51 states, five levels (very low to very high) plus percent of ER visits. This replaced the retired ILINet state map (dataset `6svj-q4zv`, archived Oct 2024), so the page says "respiratory illness", not "flu", for this tab. Updated Fridays.
- Flu (Flu in sewage tab) and Wastewater: data.cdc.gov `atcp-73re`, CDC Wastewater Viral Activity Level for SARS-CoV-2, Influenza A and RSV (one row per sampling site, weekly, Fridays). Newest week with most sites in: week ending Nov 21, 2026 (flu 918 sites, COVID 952, RSV 873; the Nov 28 week had only 638/671/609 sites so far, and the builder skips a newest week that has under 85% of the week before). A state's level = the population-weighted median of its sites (a few sites report extreme values, so no mean), put in CDC's five categories with cutoffs read from the sites' own categories (each is a fixed WVAL range, asserted by the builder). 50 states + DC minus North Dakota (no sites reporting; drawn gray, "No data").
- Lyme disease: data.cdc.gov `x5j9-wybp`, "Lyme disease public use aggregated data with geography, 2022-2023" (CDC NCEZID/DVBD, updated Aug 19, 2025), cases by county of residence, confirmed + probable; the map shows 2023 (84,241 cases in 679 counties; 2022 in the detail) per 100,000 with Census county population estimates 2023 (`co-est2023-alldata.csv`). The builder picks the newest "aggregated data with geography" range from the data.cdc.gov catalog each run. Gaps: CDC suppresses small cells (about 2,000 cases in 2023 have no county); Connecticut's 2023 rows use new planning regions that match no county shape (3,230 cases, shown gray as "Not by county"); 8 counties have no population match (colored gray, cases still shown).
- Licenses: all of the above are US government works. data.cdc.gov marks the datasets license `USGOV_WORKS`. Census population is public domain. County shapes: US Census cartographic boundaries (public domain) as packaged in `us-atlas` (counties-10m, ISC packaging), rounded to 0.01 degree. State shapes: Natural Earth (public domain).

## Not built: #30 Tick Map (needs Joe's decision)

CDC's county tick data (Ixodes scapularis and I. pacificus status by county, plus tick pathogens by county) is published as two public xlsx downloads on cdc.gov/ticks/data-research/facts-stats/tick-surveillance-data-sets.html (`Public_Use_Ixodes_County_Table_2026_03252026.xlsx`, 3,110 counties, and a pathogen table). Both files open with "Data release guidelines": access "is limited to the Requestor who downloads these data. These data should not be provided to other persons", and publications must reference the ArboNET Tick Module and send CDC a copy. A static county snapshot on Earthdar would redistribute the data, so it is not clear-license and I did not ship it. Options: (1) Joe asks ticksurveillance@cdc.gov for written permission (the guidelines point there) and then I build it in an hour (the reader, an xlsx parser, is already worked out: the file is a plain zip with sheet3 holding FIPS, state, county, status); (2) keep the Lyme map (which is clear-license) as the tick-borne-disease page and word it "Lyme disease" only. CDC's own map is also a picture (not data), so nothing else is machine-readable.

## Refresh

Weekly snapshots, no worker changes: `node pipeline/static/build-health.mjs` (cache in `~/.cache/earthdar-health`, `--refresh` ignores it) rewrites `health.json` and `lyme-counties.json`; CDC posts respiratory and wastewater data on Fridays and measles on Wednesdays/Thursdays, so running it Friday afternoon (US Eastern) keeps every page within a week. A scheduled refresh would be a weekly cron that runs the builder and redeploys the static files (a Worker could instead fetch the same three sources at request time, but that needs `src/worker.js` and was not done). Until then every page shows its own "as of" date (readout in the bar and the "As of" row of every detail). `node pipeline/static/build-us-counties.mjs` rebuilds the county shapes (rarely needed).

## (a) LAYERS entries (src/catalog.js, in the earth block)

```js
  // ads: CDC and Census Bureau data are public domain; state shapes are Natural Earth (public domain), county shapes are Census cartographic boundaries (public domain)
  "measles-map": { cat: "earth", label: "Measles", title: "Measles Cases by State", ads: true },
  "flu-activity": { cat: "earth", label: "Flu Activity", title: "Flu Activity by State", ads: true },
  "wastewater-virus": { cat: "earth", label: "Wastewater", title: "Wastewater Virus Levels by State", ads: true },
  "lyme-disease": { cat: "earth", label: "Lyme Disease", title: "Lyme Disease Cases by County", ads: true },
```

## (b) LAYER_FILES line (and ORDER in build-pages.mjs, anywhere after the core files, e.g. after "statestats")

```js
  health: ["measles-map", "flu-activity", "wastewater-virus", "lyme-disease"],
```

## (c) PAGES entries

```js
  { slug: "measles-cases-by-state", title: "Measles Cases by State", seoTitle: "Measles Cases by State: 2026 Map and Counts", menu: "Measles", cat: "earth", tag: "Static",
    description: "Map of confirmed measles cases in every US state from the CDC, for 2026, 2025 and 2024. Click a state for its cases and rank, or sort the list.",
    layers: ["measles-map"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "measles map measles outbreak map measles cases by state measles map usa 2026 measles cases today cdc measles cases states with measles" },
  { slug: "flu-activity-by-state", title: "Flu Activity by State", seoTitle: "Flu Activity Map by State: Weekly Levels", menu: "Flu Activity", cat: "earth", tag: "Static",
    description: "Map of flu activity in every US state from CDC data, weekly: influenza A in wastewater and respiratory illness in ER visits, very low to very high.",
    layers: ["flu-activity"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "flu map flu map today flu activity by state flu map usa flu levels by state influenza activity map respiratory illness activity map flu in wastewater" },
  { slug: "wastewater-virus-levels-by-state", title: "Wastewater Virus Levels by State", seoTitle: "Wastewater Virus Map: COVID, Flu and RSV by State", menu: "Wastewater", cat: "earth", tag: "Static",
    description: "Map of COVID-19, flu and RSV levels in wastewater for every US state, weekly from the CDC. Click a state for its level, sites and last week.",
    layers: ["wastewater-virus"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "wastewater map covid wastewater map covid levels by state wastewater surveillance map sewage covid map rsv wastewater flu wastewater cdc nwss" },
  { slug: "lyme-disease-map", title: "Lyme Disease Cases by County", seoTitle: "Lyme Disease Map by County: 2023 Cases", menu: "Lyme Disease", cat: "earth", tag: "Static",
    description: "Map of Lyme disease cases per 100,000 people in every US county from CDC public-use data for 2023. Click a county for its cases, rate and 2022 count.",
    layers: ["lyme-disease"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "lyme disease map lyme disease map by county lyme disease cases by county lyme disease states highest lyme disease incidence lyme disease map usa cdc lyme" },
```

## (d) Layer-info text (src/layer-info/C.js format)

```js
  "measles-map": { what: "The 50 states and DC shaded by confirmed measles cases, from pale (none) to dark red (1,000 or more). Choose 2026, 2025 or 2024.", from: "U.S. Centers for Disease Control and Prevention, Measles Cases and Outbreaks (public domain), cases reported by health departments. New York State and New York City are added together. Shapes are Natural Earth (public domain). A fixed snapshot with its date, not a live feed.", how: "Click a state for its cases, the other two years and its rank. The first row of the list is the United States total. Sort the list by cases or name." },
  "flu-activity": { what: "The 50 states and DC shaded from very low to very high, in two views: influenza A found in sewage, or respiratory illness (colds, flu, RSV and COVID-19 together) in emergency room visits.", from: "U.S. Centers for Disease Control and Prevention (public domain): the National Wastewater Surveillance System viral activity level for influenza A, and Respiratory Illness Activity by state (it replaced the old flu-like illness map). Weekly. Shapes are Natural Earth (public domain). A fixed snapshot with its week, not a live feed.", how: "Click a state for its level, the week before and the other measure. States with no sampling sites show gray. Sort the list by value or name." },
  "wastewater-virus": { what: "The 50 states and DC shaded by how much COVID-19, influenza A or RSV virus is found in sewage, from very low to very high. A state shows the middle value of its sampling sites.", from: "U.S. Centers for Disease Control and Prevention, National Wastewater Surveillance System, viral activity level (public domain), weekly from health departments, CDC's testing contract and WastewaterSCAN. Shapes are Natural Earth (public domain). A fixed snapshot with its week, not a live feed.", how: "Click a state for its level, activity value, number of sites, the week before and the other two viruses. North Dakota has no sites. Sort the list by value or name." },
  "lyme-disease": { what: "Every US county shaded by reported Lyme disease cases per 100,000 people in 2023, from pale yellow to dark maroon. Counties with no reported cases are light gray.", from: "U.S. Centers for Disease Control and Prevention, Lyme disease public use aggregated data with geography 2022-2023 (public domain), confirmed and probable cases by county of residence, and U.S. Census Bureau population estimates 2023 (public domain). CDC leaves out counts too small to share, and Connecticut reports by planning region, so it shows gray. County shapes are Census Bureau boundaries (public domain). A fixed snapshot, not a live feed.", how: "Click a county for its cases, rate and 2022 count. The list shows the 400 counties with the most cases; sort it by cases, rate or name." },
```

## (e) public/sources.html rows

```html
    <tr><td>Measles cases by state</td><td><a href="https://www.cdc.gov/measles/data-research/index.html">CDC, Measles Cases and Outbreaks</a> (confirmed cases by state, 2024 to 2026); shapes from <a href="https://www.naturalearthdata.com">Natural Earth</a></td><td>Public domain (US government)</td></tr>
    <tr><td>Flu activity by state</td><td><a href="https://data.cdc.gov/d/f3zz-zga5">CDC, Level of Acute Respiratory Illness Activity by State</a> and <a href="https://data.cdc.gov/d/atcp-73re">CDC Wastewater Viral Activity Level</a> (influenza A); shapes from <a href="https://www.naturalearthdata.com">Natural Earth</a></td><td>Public domain (US government)</td></tr>
    <tr><td>Wastewater virus levels by state</td><td><a href="https://data.cdc.gov/d/atcp-73re">CDC, National Wastewater Surveillance System, viral activity level</a> (SARS-CoV-2, influenza A, RSV); shapes from <a href="https://www.naturalearthdata.com">Natural Earth</a></td><td>Public domain (US government)</td></tr>
    <tr><td>Lyme disease by county</td><td><a href="https://data.cdc.gov/d/x5j9-wybp">CDC, Lyme disease public use aggregated data with geography</a>, <a href="https://www.census.gov/data/datasets/time-series/demo/popest/2020s-counties-total.html">Census Bureau county population estimates</a>; county shapes from <a href="https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html">Census Bureau cartographic boundaries</a></td><td>Public domain (US government)</td></tr>
```

Optional, `src/seo.js` CREDITS: `"measles-map": ["CDC (public domain), Natural Earth (public domain)", "https://www.cdc.gov/measles/data-research/index.html"],` and likewise `"flu-activity"` and `"wastewater-virus"` (`https://www.cdc.gov/nwss/`), `"lyme-disease"` (CDC, Census Bureau; `https://data.cdc.gov/d/x5j9-wybp`).

## src/products.js additions (pattern `countries: { label, std:false, tip, absorbs:{countries:"self"} }`)

```js
  "measles-map": { label: "Measles", std: false, tip: "Measles cases by state (CDC)", absorbs: { "measles-map": "self" } },
  "flu-activity": { label: "Flu Activity", std: false, tip: "Flu and respiratory illness by state, weekly (CDC)", absorbs: { "flu-activity": "self" } },
  "wastewater-virus": { label: "Wastewater", std: false, tip: "COVID-19, flu and RSV in wastewater by state (CDC)", absorbs: { "wastewater-virus": "self" } },
  "lyme-disease": { label: "Lyme Disease", std: false, tip: "Lyme disease cases per 100,000 by county (CDC)", absorbs: { "lyme-disease": "self" } },
```

## Notes
- Not run in a browser (the layers are not in the catalog yet, and no servers were started). The stub-map smoke test passes for all four (features, colors, list items, legend, readout, detail, click, off). Before deploy, per the visual-check rule: 1400 and 375 wide, every tab (Measles 2026/2025/2024, Flu both views, Wastewater all three, Lyme), the longest detail (New York measles with the NYC rows; a wastewater state with all site levels; "District of Columbia" labels), and `tools/overlap-check.js`. The bar carries one tab group plus the readout ("Week ending Nov 21, 2026"); check it wraps on a phone.
- The Lyme layer keeps the basemap's state labels on (county shapes are drawn under them) and adds a dark state outline line layer (`lyme-disease-states`) from atlas-us-states.json.
- Rank: 1 = highest value, equal values share a rank; Lyme has no rank (small-county rates are noisy), its list is the 400 counties with the most cases.
- Colors: measles and Lyme use fixed classes (cutoffs 0/1/10/50/200/1,000 cases; 0/0.1/10/25/50/100/200 per 100,000), levels use one five-step yellow-to-maroon ramp; the legend bar is a hard-stop strip with end labels. Gray = no data.
- Unverified: the wastewater tab labels the median-of-sites state level, which is Earthdar's summary (CDC publishes its own state level on its dashboard); the percent in ARI is CDC's `percent_visits_ari` (its column has no description beyond the dataset text, "emergency department visits").
