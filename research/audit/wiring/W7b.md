# Wiring note W7b: UK and Europe layers (2026-12-10)

New files only: `src/europe.js` (Worker handlers), `public/js/layers/europe.js` (5 layers), `tools/europe.test.mjs` (12 tests, pass). No existing file was edited.
Every layer id below must be added to `LAYERS` or `tools/check-catalog.mjs` fails.
Script loading (needed, or `build-pages.mjs` throws "no script file for layer"):
- `src/catalog.js` `LAYER_FILES`: add `europe: ["eu-satellite", "eu-lightning", "eu-firedanger", "eu-avalanche", "eu-gauges"],`
- `build-pages.mjs` line 67 `ORDER`: add `"europe"` at the end of the list (after `"garden"`). It is not a REGIONAL file (the layers are regional by `region` in `LAYERS`, no `regions.js` helper needed).
- Layer-info cards: `src/layer-info/index.js` may want one card per new id (what it shows, source, how it works); not checked whether a missing card fails the build.

## 1. Catalog (`src/catalog.js`)

Add near the other regional constants (line ~54): `const EU = [-25, 34, 45, 72];`

New `LAYERS` lines:
```js
  "eu-satellite":  { cat: "weather", label: "Europe Satellite", title: "Europe Satellite: Meteosat and MTG", region: EU, ads: false },   // EUMETSAT licence page was 403 to the research check: not confirmed for ads; credit "Contains modified EUMETSAT data"
  "eu-lightning":  { base: "dark", cat: "hazards", label: "Europe Lightning", title: "Europe Lightning: Last Hour", region: EU, ads: false },   // same EUMETSAT source as eu-satellite
  "eu-firedanger": { cat: "hazards", label: "Europe Fire Danger", title: "Europe Fire Danger and Burnt Areas", region: EU, ads: true },   // EFFIS / Copernicus: free reuse with credit (legal-notice page 404 on 2026-12-10, confirm; set ads:false if Joe wants it certain)
  "eu-avalanche":  { cat: "hazards", label: "Avalanche Danger", title: "Europe Avalanche Danger", region: EU, ads: true },   // EAWS bulletins CC BY 4.0 (avalanche.report; wording to confirm)
  "eu-gauges":     { base: "light", cat: "hazards", label: "Europe Gauges", title: "Europe Gauges: Rivers, Rain, Tides and Waves", region: [[-5.5, 41.2, 9.8, 51.2], [-16.5, 49.8, 2, 55.9]], ads: true },   // Hub'Eau Licence Ouverte 2.0, Environment Agency OGL v3, Marine Institute CC BY 4.0
```
`eu-satellite` is a `field` layer (one at a time, like `satellite`/`radar`); `eu-lightning` has `base: "dark"` (glowing data), `eu-gauges` `light`.

Page edits (find each page by slug in `PAGE_DEFS`; append to `extras`, nothing removed):
- `satellite`: extras `[]` -> `["eu-satellite", "eu-lightning"]`
- `infrared-satellite`: add extra `"eu-satellite"` (its Infrared view is a tab inside)
- `wildfires`: add `"eu-firedanger"` to extras; `fire-perimeters`: add `"eu-firedanger"` (its description already promises EFFIS burnt areas, and this delivers them)
- `fire-weather`: add `"eu-firedanger"`
- `river-levels`: add `"eu-gauges"`; `buoys`: add `"eu-gauges"`; `tides`: add `"eu-gauges"`
- `europe-weather-warnings`: add `"eu-satellite", "eu-lightning", "eu-avalanche"`; `uk-weather-warnings`: add `"eu-satellite", "eu-gauges", "eu-lightning"`
- Radar region pages (`europe-weather-radar`, `uk-weather-radar` etc. come from `src/radar-regions.js` REGIONS `extras`): add `"eu-satellite"` and `"eu-lightning"` to the `extras` of the Europe, UK, Ireland, Germany, France, Italy, Spain regions (the extras lists are in `radar-regions.js`, which I may not edit).
- Lightning page (no `lightning` slug exists; whichever page lists the `lightning` layer): add `"eu-lightning"` to its extras.

New pages (insert into `PAGE_DEFS`; slugs checked free; `cat`, `tag` as the neighbors):
```js
  { slug: "europe-satellite", title: "Europe Satellite Map", seoTitle: "Europe Satellite Map: Live Meteosat Clouds | Earthdar", menu: "Europe Satellite", cat: "weather", tag: "Live",
    description: "Live satellite map of Europe and Africa from the Meteosat and MTG satellites: natural color, infrared, dust, fog, air mass and storms, with a 4-hour loop.",
    layers: ["eu-satellite"], extras: ["eu-lightning", "warnings", "uk-warnings"], view: { center: [12, 48], zoom: 3.4 },
    keywords: "europe satellite meteosat mtg eumetsat clouds live map uk germany france spain italy saharan dust fog" },
  { slug: "europe-lightning", title: "Europe Lightning Map", seoTitle: "Europe Lightning Map: Live Thunderstorms | Earthdar", menu: "Europe Lightning", cat: "hazards", tag: "Live",
    description: "Live lightning map of Europe and Africa from the MTG satellite: flashes in 5-minute pictures for the last hour.",
    layers: ["eu-lightning"], extras: ["eu-satellite", "warnings"], view: { center: [12, 46], zoom: 3.6 },
    keywords: "europe lightning thunderstorm strikes live map mtg uk germany france italy spain" },
  { slug: "avalanche-danger", title: "Avalanche Danger Map", seoTitle: "Avalanche Danger Map: Europe Bulletins Today | Earthdar", menu: "Avalanche", cat: "hazards", tag: "Daily",
    description: "Avalanche danger map of Europe: today's danger level 1 to 5 by region in the Alps, Pyrenees, Scotland, Norway and more, with a 2-week date control.",
    layers: ["eu-avalanche"], extras: ["snow", "wind", "eu-satellite"], view: { center: [10, 46.5], zoom: 5 },
    keywords: "avalanche danger level bulletin alps switzerland austria france italy norway scotland eaws slf ski backcountry" },
  { slug: "europe-gauges", title: "Europe River, Rain, Tide and Wave Gauges", seoTitle: "UK and Europe Gauges: River, Rain, Tide, Wave | Earthdar", menu: "Europe Gauges", cat: "hazards", tag: "Live",
    description: "Live gauges for France, England and Ireland: river levels, rainfall, tide levels and wave buoys, with a filter for how fresh the reading is.",
    layers: ["eu-gauges"], extras: ["uk-floods", "rivers", "warnings"], view: { center: [-2, 49], zoom: 4.2 },
    keywords: "uk europe river level rain gauge tide gauge wave buoy france england ireland environment agency hub eau live map" },
```
`europe-weather-radar` and `uk-weather-radar` already exist through REGIONS; no new page for them.

Page titles worth fixing now that they have more: `river-levels` description should say "France" as a gauge type is offered nearby (`eu-gauges`): "...Poland, Canada and England; rain, tide and wave gauges for UK, France and Ireland on the Gauges extra" (optional).

## 2. `src/products.js` (standalone Extras rows; same shape as `rivers`, `buoys`)
```js
  "eu-satellite":  { label: "Europe Satellite", std: false, tip: "Meteosat and MTG pictures of Europe and Africa: natural color, infrared, dust, fog, air mass, storms", absorbs: { "eu-satellite": "self" } },
  "eu-lightning":  { label: "Europe Lightning", std: false, tip: "Lightning over Europe and Africa from the MTG satellite, last hour", absorbs: { "eu-lightning": "self" } },
  "eu-firedanger": { label: "Europe Fire Danger", std: false, tip: "Fire Weather Index (3 days back to 3 days ahead) and burnt areas since 2001", absorbs: { "eu-firedanger": "self" } },
  "eu-avalanche":  { label: "Avalanche Danger", std: false, tip: "European avalanche danger level 1 to 5 by region, one day at a time", absorbs: { "eu-avalanche": "self" } },
  "eu-gauges":     { label: "Europe Gauges", std: false, tip: "River levels in France, rain and tide gauges in England, wave buoys around Ireland", absorbs: { "eu-gauges": "self" } },
```
Optional (nicer): instead of an Extras row, make `eu-satellite` a source of the `satellite` product (`{ key: "eu", label: "Europe (Meteosat)", layers: ["eu-satellite"], ads: false, box: [-30, -40, 45, 72], tip: "Meteosat and MTG: natural color, infrared, dust, fog" }`) and `eu-lightning` a source of the lightning product; the `satellite.auto` text already says "a Meteosat source would fix this". I did not read the product code far enough to write the `pick` rule for Auto: leave Auto as is.

## 3. Worker (`src/worker.js`), no cron, no wrangler change
```js
import { handleEurope } from "./europe.js";
...
// inside fetch(), with the other /api/ routes:
if (url.pathname.startsWith("/api/eu/")) return handleEurope(request, env, ctx);
```
Routes: `/api/eu/sat/times`, `/api/eu/sat/<view>/<YYYYMMDDTHHMM>/<z>/<x>/<y>.png`, `/api/eu/avalanche?date=`, `/api/eu/gauges?type=river|rain|tide|wave`. Handlers set their own `cache-control` and use the Cache API (10 min recent satellite tiles, 30 min older tiles and avalanche, 10 min gauges, 15 min rivers); they need no binding or secret.
Subrequests per run: avalanche 34, gauges 2 to 3, satellite tile 1. Free plan allows 50 per request.
Known cost: the first `type=river` request after the cache expires takes 10 to 30 s (Hub'Eau is slow: 7,000 readings). A 15-minute cron that fetches `/api/eu/gauges?type=river` on the site would keep it warm (optional: `ctx.waitUntil(handleEurope(new Request("https://earthdar.com/api/eu/gauges?type=river"), env, ctx))` in `scheduled()`).
EUMETView answers 4 to 12 s per tile and allows 20 requests; the first view of a new 8-frame loop therefore loads slowly (tiles are cached after).

## 4. CSS / core.js
None. The layers use only `ctx.timeline`, `ctx.range`, `ctx.transport`, `ctx.filters`, `ctx.legend`, `ctx.setItems`, `ctx.detail`, `ctx.pointer`.
CSP: if the page sets a CSP `connect-src`/`img-src`, allow `https://static.avalanche.report` (vector tiles) and `https://maps.effis.emergency.copernicus.eu` (WMS tiles, CORS `*`). Satellite and gauge data come from the same origin.

## 5. Visual check (which pages and states)
`europe-satellite` (each of the 6 views; the loop; at 1400 and 375), `europe-lightning`, `avalanche-danger` (date control at today, 7 days back, tomorrow; filters; legend), `europe-gauges` (4 types x age filter; the legend per type; list tab), `wildfires`/`fire-perimeters` with `eu-firedanger` on (Fire danger timeline and Burnt areas two-handle range), and every page that got a new extra (the extras row length). On a phone check the bottom bar with the filter groups plus the timeline/transport. Run `tools/overlap-check.js` on each.

## 6. Not built / not verified
- `de-roads` (Autobahn roadworks/webcams): not built (budget). Endpoint verified by the research note only.
- Not seen in a browser: layer code is checked with `node --check` and the pure helpers by tests; the live proxy functions were run in Node against the real sources (see report).
- EUMETSAT and EFFIS licences remain "CONFIRM" (pages blocked); satellite and lightning are `ads:false` until Joe confirms.
- EFFIS burnt-area layer returned empty images for the current winter (no fires); `modis.ba` with a `time=from/to` range does return data (22 KB tile for 2022 in southern Europe). Not seen drawn.
- Avalanche region ids in the vector tiles (`micro-regions.id`) were matched to the ratings keys by their naming only (AT-02-01-01, CH-1111, FR-01 ...); the tiles were not decoded.
- Irish wave network returns only 4 buoys; UK wave buoys (CEFAS WaveNet) not verified.
