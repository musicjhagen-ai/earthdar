# US state statistics layers: wiring (for the manager)

Files built: `public/js/layers/statestats.js` (five layers), `pipeline/static/build-state-stats.mjs`, `public/data/static/state-stats.json` (14 KB). The layers also load `atlas-us-states.json` (shapes), so it must stay.
Rebuild any time with `node pipeline/static/build-state-stats.mjs` (`--refresh` ignores the cache; downloads are cached in `~/.cache/earthdar-statestats`, gas is re-fetched when older than 20 h). The gas page shows its data week, so re-run it weekly (EIA posts Mondays/Tuesdays).

Data (all downloaded, nothing estimated; all public domain):
- Gas: EIA Gasoline and Diesel Fuel Update, week of 2026-11-30. EIA prices only nine states (CA CO FL MA MN NY OH TX WA); the other 42 shapes carry their EIA region average (PADD sub-region), drawn paler and marked "Region average: ..." in the detail, not ranked.
- Minimum wage: US Department of Labor, State Minimum Wage Laws table (updated Nov 5, 2026); 2024 rate from DOL's history table. Shows the rate that applies (state or the federal $7.25 when the state is lower or has no law). No "year of last change" (DOL's history stops at 2024), so the second figure is the 2024 rate.
- Cost of living: BEA Regional Price Parities, all items, 2024 (US = 100); second figure the housing index.
- Property tax: Census ACS 5-year 2020-2024, B25103 / B25077 (ratio of medians), plus the median tax and home value.
- Rent: Census ACS 5-year 2020-2024, B25064 (with margin of error).
The ACS comes from the Census table-based summary files (www2.census.gov/programs-surveys/acs/summary_file), because api.census.gov now redirects every keyless request to "missing key".

## (a) LAYERS entries (src/catalog.js, in the earth block)

```js
  // ads: EIA, US Department of Labor, BEA and Census Bureau data are public domain; shapes are Natural Earth (public domain)
  "gas-prices-state": { cat: "earth", label: "Gas Prices", title: "Gas Prices by State", ads: true },
  "min-wage-state": { cat: "earth", label: "Minimum Wage", title: "Minimum Wage by State", ads: true },
  "cost-of-living-state": { cat: "earth", label: "Cost of Living", title: "Cost of Living by State", ads: true },
  "property-tax-state": { cat: "earth", label: "Property Tax", title: "Property Tax Rates by State", ads: true },
  "rent-state": { cat: "earth", label: "Rent", title: "Rent by State", ads: true },
```
(The register lines in statestats.js read `id: "...", cat: "earth", label: "...", title: "..."` with `kind: "overlay"`, identical to these.)

## (b) LAYER_FILES line (and ORDER in build-pages.mjs, anywhere after the core files, e.g. after "elections")

```js
  statestats: ["gas-prices-state", "min-wage-state", "cost-of-living-state", "property-tax-state", "rent-state"],
```

## (c) PAGES entries

```js
  { slug: "gas-prices-by-state", title: "Gas Prices by State", seoTitle: "Gas Prices by State: Weekly Map and Ranking", menu: "Gas Prices", cat: "earth", tag: "Static",
    description: "Map of regular gas prices by US state from the US Energy Information Administration, weekly: state prices where reported, region averages elsewhere.",
    layers: ["gas-prices-state"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "gas prices by state gas prices map average gas price by state cheapest gas states most expensive gas states gasoline prices today eia gas prices" },
  { slug: "minimum-wage-by-state", title: "Minimum Wage by State", seoTitle: "Minimum Wage by State: 2026 Map and Ranking", menu: "Minimum Wage", cat: "earth", tag: "Static",
    description: "Map of the minimum wage in every US state and DC against the federal $7.25, from the Department of Labor. Click a state for its rate, rank and 2024 rate.",
    layers: ["min-wage-state"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "minimum wage by state minimum wage map state minimum wage 2026 highest minimum wage states federal minimum wage 7.25 states with no minimum wage" },
  { slug: "cost-of-living-by-state", title: "Cost of Living by State", seoTitle: "Cost of Living by State: Map and Ranking (2024)", menu: "Cost of Living", cat: "earth", tag: "Static",
    description: "Map of the cost of living in every US state and DC from BEA Regional Price Parities, US average = 100. Click a state for its index, housing index and rank.",
    layers: ["cost-of-living-state"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "cost of living by state cost of living map most expensive states cheapest states to live regional price parities bea cost of living index by state" },
  { slug: "property-tax-rates-by-state", title: "Property Tax Rates by State", seoTitle: "Property Tax Rates by State: Map and Ranking (2024)", menu: "Property Tax", cat: "earth", tag: "Static",
    description: "Map of effective property tax rates by US state and DC from Census data: median tax paid over median home value. Click a state for the rate, tax and rank.",
    layers: ["property-tax-state"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "property tax rates by state property tax map effective property tax rate states with highest property taxes lowest property taxes by state median property tax" },
  { slug: "rent-by-state", title: "Rent by State", seoTitle: "Median Rent by State: Map and Ranking (2024)", menu: "Rent", cat: "earth", tag: "Static",
    description: "Map of the median gross rent in every US state and DC from Census ACS 5-year data. Click a state for its median rent and rank, or sort the list.",
    layers: ["rent-state"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "rent by state median rent by state average rent map most expensive states to rent cheapest states to rent median gross rent acs" },
```

## (d) Layer-info text (src/layer-info/C.js format)

```js
  "gas-prices-state": { what: "The 50 states and DC shaded by the price of a gallon of regular gasoline, from pale yellow (cheapest) to dark red. Nine states have their own price; the rest show the average of their region and are paler.", from: "U.S. Energy Information Administration, Gasoline and Diesel Fuel Update (public domain), weekly retail prices with all taxes. EIA prices CA, CO, FL, MA, MN, NY, OH, TX and WA itself; other states take the average of their EIA region (PADD sub-region), marked as such. Shapes are Natural Earth (public domain). A fixed file rebuilt weekly, not a live feed.", how: "Click a state for the price, its basis (state or region), rank among the nine priced states and the change from a week and a year ago. The bar names the week of the data. Sort the list by name, value or rank." },
  "min-wage-state": { what: "The 50 states and DC shaded by the minimum wage that applies there, from pale green to dark green. A state with no law, or a rate under the federal $7.25, shows the federal rate.", from: "U.S. Department of Labor, Wage and Hour Division, State Minimum Wage Laws (public domain), as updated November 5, 2026, with the 2024 rate from its history table. Shapes are Natural Earth (public domain). A fixed map, not a live feed. City and county minimums are not shown.", how: "Click a state for its rate, the state law, how far it is over the federal rate, its rank and its 2024 rate. Sort the list by name, value or rank." },
  "cost-of-living-state": { what: "The 50 states and DC shaded by how much the same basket of goods and services costs, with the US average at 100, from pale to dark purple.", from: "U.S. Bureau of Economic Analysis, Regional Price Parities by state, all items, 2024 (public domain). Shapes are Natural Earth (public domain). A fixed map, not a live feed.", how: "Click a state for its index, how far it is from the US average, its housing index and its rank. Sort the list by name, value or rank." },
  "property-tax-state": { what: "The 50 states and DC shaded by the effective property tax rate, the tax a typical owner pays as a share of a typical home's value, from pale to dark teal.", from: "U.S. Census Bureau, American Community Survey 5-year estimates 2020-2024 (public domain): median real estate taxes paid (B25103) divided by median home value (B25077) for owner-occupied homes. A ratio of two medians, so an approximation. Shapes are Natural Earth (public domain). A fixed map, not a live feed.", how: "Click a state for the rate, the median tax paid, the median home value and the rank (1 is the highest rate). Sort the list by name, value or rank." },
  "rent-state": { what: "The 50 states and DC shaded by median gross rent, rent plus utilities, from pale to dark blue.", from: "U.S. Census Bureau, American Community Survey 5-year estimates 2020-2024, table B25064 (public domain). Shapes are Natural Earth (public domain). A fixed map, not a live feed.", how: "Click a state for its median monthly rent, the margin of error and its rank. Sort the list by name, value or rank." },
```

## (e) public/sources.html rows

```html
    <tr><td>Gas prices by state</td><td><a href="https://www.eia.gov/petroleum/gasdiesel/">U.S. Energy Information Administration, Gasoline and Diesel Fuel Update</a> (weekly retail regular gasoline; nine states priced by EIA, other states carry their EIA region average); shapes from <a href="https://www.naturalearthdata.com">Natural Earth</a></td><td>Public domain (US government)</td></tr>
    <tr><td>Minimum wage by state</td><td><a href="https://www.dol.gov/agencies/whd/minimum-wage/state">U.S. Department of Labor, Wage and Hour Division, State Minimum Wage Laws</a> and its <a href="https://www.dol.gov/agencies/whd/state/minimum-wage/history">history table</a>; shapes from <a href="https://www.naturalearthdata.com">Natural Earth</a></td><td>Public domain (US government)</td></tr>
    <tr><td>Cost of living by state</td><td><a href="https://www.bea.gov/data/prices-inflation/regional-price-parities-state-and-metro-area">U.S. Bureau of Economic Analysis, Regional Price Parities</a> (2024); shapes from <a href="https://www.naturalearthdata.com">Natural Earth</a></td><td>Public domain (US government)</td></tr>
    <tr><td>Property tax rates by state</td><td><a href="https://data.census.gov/table/ACSDT5Y2024.B25103">U.S. Census Bureau, American Community Survey 5-year 2020-2024</a>, tables B25103 and B25077; shapes from <a href="https://www.naturalearthdata.com">Natural Earth</a></td><td>Public domain (US government)</td></tr>
    <tr><td>Rent by state</td><td><a href="https://data.census.gov/table/ACSDT5Y2024.B25064">U.S. Census Bureau, American Community Survey 5-year 2020-2024</a>, table B25064; shapes from <a href="https://www.naturalearthdata.com">Natural Earth</a></td><td>Public domain (US government)</td></tr>
```

Optional, `src/seo.js` CREDITS: `"gas-prices-state": ["U.S. Energy Information Administration (public domain), Natural Earth (public domain)", "https://www.eia.gov/petroleum/gasdiesel/"],` and likewise for the other four (DOL `https://www.dol.gov/agencies/whd/minimum-wage/state`, BEA `https://www.bea.gov/data/prices-inflation/regional-price-parities-state-and-metro-area`, Census `https://data.census.gov/table/ACSDT5Y2024.B25103`, `https://data.census.gov/table/ACSDT5Y2024.B25064`).

## src/products.js additions (pattern `countries: { label, std:false, tip, absorbs:{countries:"self"} }`)

```js
  "gas-prices-state": { label: "Gas Prices", std: false, tip: "Gas price by state, weekly (EIA)", absorbs: { "gas-prices-state": "self" } },
  "min-wage-state": { label: "Minimum Wage", std: false, tip: "Minimum wage by state against the federal rate", absorbs: { "min-wage-state": "self" } },
  "cost-of-living-state": { label: "Cost of Living", std: false, tip: "Cost of living by state, US = 100 (BEA)", absorbs: { "cost-of-living-state": "self" } },
  "property-tax-state": { label: "Property Tax", std: false, tip: "Effective property tax rate by state", absorbs: { "property-tax-state": "self" } },
  "rent-state": { label: "Rent", std: false, tip: "Median gross rent by state", absorbs: { "rent-state": "self" } },
```

## Notes
- Checked by node assertion after the build: 51 values per metric; CA minimum wage $16.90 > federal; AL, GA (state $5.15) and the no-law states show $7.25; DC, HI, CA cost of living above 100 (110.7 is the highest, CA); Arkansas 86.9 is the lowest, Mississippi 87.0 second (the data, not Mississippi); property tax NJ 2.11% highest, HI 0.27% lowest; CA rent $2,036 highest; CA gas $5.19 highest of the nine EIA states.
- Smoke test of the layer code against a stub map ran clean for all five (51 shapes, list items, detail, legend, readout). Not run in a browser (no servers allowed): check at 1400 and 375 wide that the legend and the readout fit, that the basemap labels stay hidden, and that the two-line labels (name and value from zoom 5) do not collide. The gas page draws region-average states at lower opacity.
- Layers use `ctx.filters([], { readout: true })` only for the readout text (data week, federal rate, ACS span); no tabs.
- Rank is 1 = highest value; tied values share a rank (many states are at $7.25). Gas ranks only the nine EIA-priced states.
- The "year of last change" for the minimum wage was not available from DOL's public tables for 2025-2026, so none is shown.
