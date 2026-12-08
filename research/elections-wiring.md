# US presidential election results layer: wiring (for the manager)

Files built: `public/js/layers/elections.js` (layer id `us-elections`), `pipeline/static/build-elections.mjs`, `public/data/static/elections-us-president.json` (11.3 KB).
Data: MIT Election Data and Science Lab, "U.S. President 1976-2024" (CC0, Harvard Dataverse doi:10.7910/DVN/42MVDX, file `1976-2024-president.csv`) for all five years (2008, 2012, 2016, 2020, 2024); shapes from the existing `atlas-us-states.json` (Natural Earth, public domain). The layer loads both files, so `atlas-us-states.json` must stay.
No Wikipedia text is in the output (only six 2012 state counts were set to the certified numbers a Wikipedia table lists, see Notes; those are facts, not text).

## (a) LAYERS entry (src/catalog.js, in the earth block)

```js
  // ads: MIT Election Data and Science Lab data is CC0 and the shapes are Natural Earth (public domain); electoral votes are public facts
  "us-elections": { cat: "earth", label: "US Elections", title: "US Presidential Election Results Map", ads: true },
```

## (b) LAYER_FILES line (and ORDER in build-pages.mjs)

```js
  elections: ["us-elections"],
```
ORDER: add `"elections"` anywhere after the core files (it uses no other layer file's globals), for example right after `"atlas"`.

## (c) PAGES entry

```js
  { slug: "us-presidential-election-results-map", title: "US Presidential Election Results Map", seoTitle: "US Presidential Election Results Map by State 2008-2024", menu: "US Elections", cat: "earth", tag: "Static",
    description: "Map of US presidential election results by state for 2008, 2012, 2016, 2020 and 2024: winner, margin, votes and electoral votes. Click a state for details.",
    layers: ["us-elections"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "us presidential election results map election results by state electoral college map 2024 election map 2020 election map red states blue states electoral votes by state" },
```
(seoTitle has no " | Earthdar" suffix so it stays under 60 characters; add it if your build appends the brand itself or allows 60 with it: "US Presidential Election Results Map 2008-2024 | Earthdar" is 57.)

## (d) Layer-info text (src/layer-info/C.js format)

```js
  "us-elections": { what: "The 50 states and Washington, DC colored by who won the presidential election, blue for the Democratic and red for the Republican candidate, paler where the race was close. Choose a year from 2008 to 2024.", from: "MIT Election Data and Science Lab, U.S. President 1976-2024 (CC0, Harvard Dataverse), which collects the states' official counts; six 2012 states use their certified counts. Electoral votes are each state's number for that year's census apportionment. Shapes are Natural Earth (public domain). A fixed map, not a live feed.", how: "Click a state for the winner, both candidates' votes and percent, the margin and the electoral votes. The bar shows the national electoral vote total; the first item in the list gives the national popular vote. Sort the list by name, margin, votes or electoral votes." },
```

## (e) public/sources.html row

```html
    <tr><td>US presidential election results</td><td><a href="https://doi.org/10.7910/DVN/42MVDX">MIT Election Data and Science Lab, U.S. President 1976-2024</a> (state vote counts; Harvard Dataverse); state shapes from <a href="https://www.naturalearthdata.com">Natural Earth</a>; electoral votes by census apportionment</td><td>CC0 (votes), public domain (shapes)</td></tr>
```

Optional, `src/seo.js` CREDITS: `"us-elections": ["MIT Election Data and Science Lab (CC0), Natural Earth (public domain)", "https://doi.org/10.7910/DVN/42MVDX"],`

## Notes
- Checks in the build (it stops if one fails): electoral votes sum to 538 each year and match the known totals (2008 Obama 365 / McCain 173; 2012 332 / 206; 2016 pledged Trump 306 / Clinton 232, cast 304 / 227 plus 7 faithless; 2020 Biden 306 / Trump 232; 2024 Trump 312 / Harris 226); popular vote of the two nominees matches the FEC totals within 100 votes (2024 and 2012: exact; 2008 off by 57, 2016 by 25, 2020 by 16, rounding in the MIT file).
- 2012: MIT lists early counts for CO, NJ, NY, ND, OH, WI; the build sets the two nominees' counts to the certified ones (taken from Wikipedia's 2012 state table, cross-checked by the national totals now matching the FEC exactly) and moves the state's total votes by the same difference. Other candidates' counts are untouched.
- The MIT file flags every 2020 DC candidate as a write-in (a data quirk); the build keeps DC rows regardless. 2012 Washington lists Romney as "Mitt, Romney"; matched.
- Maine and Nebraska: the state row is the statewide vote; the winner gets the two at-large votes and the district winners one each. Split years: Maine 2016, 2020, 2024 (2nd district to Trump); Nebraska 2008, 2020, 2024 (2nd district to the Democrat). District vote counts are not in the file (not shown).
- 2016: the electoral vote shown per state is the pledged one; the detail adds a row where electors broke their pledge (WA 4 and HI 1 from Clinton, TX 2 from Trump); national cast total is 304 / 227 plus 7 for others.
- "Others" is everyone but the two nominees (third parties and scattering). Percent is of total votes cast for president; margin is Democratic minus Republican share, in points.
- Apportionment: 2008 uses the 2000 census, 2012-2020 the 2010 census, 2024 the 2020 census. DC has 3 every year.
- The layer uses `ctx.filters` (year tabs, with the electoral total in the readout), `ctx.legend` (red to blue bar), and `ctx.setItems` (list; the first item is the national total). The chosen year is remembered in the store key `us-elections.year`.
- Not run in a browser (no servers allowed): check at 1400 and 375 wide that the year tabs and legend fit, that the basemap's labels stay hidden, and that the label text (abbreviation, then name and margin from zoom 5) does not collide. A node smoke test of the layer code with a stub map ran clean.
