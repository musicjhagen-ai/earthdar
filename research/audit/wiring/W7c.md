# W7c wiring note: US and Canada weather and disaster layers (2026-12-10)

New files only: `public/js/layers/noaa-services.js` (10 layers), `src/noaa-services.js` (3 Worker routes), `tools/noaa-services.test.mjs` (13 tests, pass).
Nothing existing was edited. Not built: step 4 (storm history: `storm-reports` already has year/date range), SWPC strip (see section 7).

| layer id | what | source (all keyless, CORS ok from the browser) | licence |
|---|---|---|---|
| `us-precip-totals` | rain + melted snow totals: Source (Radar 1 h-72 h MRMS / Gauges 24 h-30 days RFC) x Period; unit button in/mm; click = value | mapservices.weather.noaa.gov `obs/mrms_qpe` (ImageServer exportImage + mosaicRule), `obs/rfc_qpe` | NOAA public domain |
| `us-snow-depth` | Measure: Depth / Water in snow (NOHRSC), unit button in/cm; click = value | `snow/NOHRSC_Snow_Analysis` | PD |
| `us-winter-severity` | WSSI: Hazard (Overall, Snow, Ice, Snow load, Blowing snow) x Day (1, 2, 3, 1-3); click = impact | `outlooks/wpc_wssi` | PD |
| `us-flash-flood` | flash flood guidance: 1/3/6/12/24 h; unit button in/mm; click = value | `precip/rfc_gridded_ffg` | PD |
| `us-outlooks` | Outlook: Temperature / Precipitation (6-10 or 8-14 days), Drought (month / season), Storm discussions (SPC MCDs as polygons + list, 5 min refresh) | `outlooks/cpc_6_10_day_outlk`, `cpc_8_14_day_outlk`, `cpc_drought_outlk`, `spc_mesoscale_discussion` | PD |
| `us-nhc` | Hurricane map: Track and cone / Wind / Arrival time / Storm surge / 7-day outlook; active-storm list from `/api/nhc-storms`; "No active storms right now" notice | `tropical/NHC_tropical_weather` (15 storm slots), nhc.noaa.gov CurrentStorms.json via the Worker | PD |
| `canada-lightning` | ECCC lightning flash density, timeline of the last 3 h in 10 min steps | geo.weather.gc.ca/geomet `Lightning_2.5km_Density` | ECCC open licence (commercial use ok) |
| `ca-hrdps` | 2.5 km model, Forecast: Temperature (C/F button) / Precipitation (mm/in) / Wind (arrows, kt), hourly timeline about 48 h | `HRDPS.CONTINENTAL_TT` (style TEMPERATURE-LINEAR), `_PR`, `_UU` (style WINDARROW) | same |
| `ca-aq-forecast` | PM2.5 forecast, hourly timeline about 72 h | `RAQDPS.SFC_PM2.5` (style PM2.5_0to100ugm3_Dis) | same |
| `us-airport-delays` | dots by worst problem (ground stop red, ground delay orange, delay amber, closure grey), Show toggles (closures off by default: the FAA list holds months-long GA notices), list of airports, 2 min refresh | `/api/faa-delays` (nasstatus.faa.gov XML) + `/data/static/airports.json` | US gov |

Verified on 2026-12-10 with curl (HTTP 200, PNG): MRMS exportImage (24H, a real rain picture), NOHRSC depth, RFC QPE, FFG, WSSI, CPC 6-10, MCD, NHC export (2.2 KB, no storms), HRDPS TT 89 KB / PR 10.8 KB / UU 7.9 KB, RAQDPS PM2.5 4.9 KB, Lightning 334 B (empty in winter); CORS echo `access-control-allow-origin` on mapservices and geo.weather.gc.ca; NHC and FAA send none (hence the Worker). GeoMet layer names come from each layer's own `GetCapabilities&layer=<name>` (the full capabilities times out; the ECCC docs page https://eccc-msc.github.io/open-data/msc-geomet/readme_en/ does not list names). Invalid GeoMet names answer 200 with a 477-byte XML error, not a PNG. `HRDPS.CONTINENTAL_PR` is titled "Precipitation accumulation [mm]" (tooltip says "accumulated by the time shown"; its exact accumulation window was not confirmed). GeoMet is slow (10-100 s per request when several run at once): the layers draw the newest frame at once and swap in the timeline when `/api/geomet-times` answers.

## 1. src/catalog.js LAYERS (next to `hdradar` / `ca-alerts`; `US` is the const at line 52)
```js
  "us-precip-totals":   { base: "light", cat: "weather", label: "Rain Totals", title: "US Rain and Snow Totals", region: US, ads: true },   // NOAA / NWS public domain
  "us-snow-depth":      { base: "light", cat: "weather", label: "Snow Depth", title: "US Snow Depth Map", region: US, ads: true },   // NOAA NOHRSC, public domain
  "us-winter-severity": { base: "light", cat: "weather", label: "Winter Severity", title: "US Winter Storm Severity", region: US, ads: true },   // NOAA WPC, public domain
  "us-flash-flood":     { base: "light", cat: "weather", label: "Flash Flood Risk", title: "US Flash Flood Guidance", region: US, ads: true },   // NOAA RFCs, public domain
  "us-outlooks":        { base: "light", cat: "weather", label: "Outlooks", title: "US Weather Outlooks", region: US, ads: true },   // NOAA CPC / SPC, public domain
  "us-nhc":             { base: "light", cat: "hazards", label: "Hurricane Cone", title: "Hurricane Forecast Cone and Surge", ads: true },   // NOAA NHC, public domain
  "canada-lightning":   { base: "dark", cat: "weather", label: "Canada Lightning", title: "Canada Lightning Map", region: [-142, 41, -52, 84], ads: true },   // ECCC open data licence
  "ca-hrdps":           { base: "light", cat: "weather", label: "Canada Model", title: "Canada High-Resolution Forecast (HRDPS)", region: [-142, 41, -52, 84], ads: true },   // ECCC
  "ca-aq-forecast":     { base: "light", cat: "air", label: "Canada Air Forecast", title: "Canada Air Quality Forecast (PM2.5)", region: [-142, 41, -52, 84], ads: true },   // ECCC RAQDPS covers North America
  "us-airport-delays":  { base: "light", cat: "transport", label: "Airport Delays", title: "US Airport Delays", region: US, ads: true },   // FAA NAS status: terms page not read (US government data)
```
`LAYER_FILES` (catalog.js ~line 318): add `"noaa-services": ["us-precip-totals", "us-snow-depth", "us-winter-severity", "us-flash-flood", "us-outlooks", "us-nhc", "canada-lightning", "ca-hrdps", "ca-aq-forecast", "us-airport-delays"],`
`build-pages.mjs` line 67 `ORDER`: add `"noaa-services"` after `"snow"` (it needs nothing from regions.js, so it is not in REGIONAL_FILES).

## 2. src/products.js (next to `"storm-reports"`; one product each, `std: false` = the Extras row)
```js
  "us-precip-totals": { label: "Rain Totals", std: false, tip: "Rain and melted snow that fell in the last hour to 30 days: radar and gauges", absorbs: { "us-precip-totals": "self" } },
  "us-snow-depth": { label: "Snow Depth", std: false, tip: "Measured snow depth and the water in the snow, lower 48", absorbs: { "us-snow-depth": "self" } },
  "us-winter-severity": { label: "Winter Severity", std: false, tip: "How much a winter storm will disrupt travel, days 1 to 3", absorbs: { "us-winter-severity": "self" } },
  "us-flash-flood": { label: "Flash Flood Risk", std: false, tip: "The rain that would start flash flooding, 1 to 24 hours", absorbs: { "us-flash-flood": "self" } },
  "us-outlooks": { label: "Outlooks", std: false, tip: "Temperature, precipitation and drought outlooks, and storm discussions", absorbs: { "us-outlooks": "self" } },
  "us-nhc": { label: "Hurricane Cone", std: false, tip: "Forecast track and cone, wind field, arrival time and storm surge of active storms", absorbs: { "us-nhc": "self" } },
  "canada-lightning": { label: "Canada Lightning", std: false, tip: "Lightning over Canada, last 3 hours", absorbs: { "canada-lightning": "self" } },
  "ca-hrdps": { label: "Canada Model", std: false, tip: "2.5 km temperature, precipitation and wind forecast for Canada", absorbs: { "ca-hrdps": "self" } },
  "ca-aq-forecast": { label: "Canada Air Forecast", std: false, tip: "PM2.5 air quality forecast, next 72 hours", absorbs: { "ca-aq-forecast": "self" } },
  "us-airport-delays": { label: "Airport Delays", std: false, tip: "Ground stops, delay programs and closures at US airports", absorbs: { "us-airport-delays": "self" } },
```

## 3. src/catalog.js PAGES: extras on existing pages (append the ids to the `extras` array; a page that lists "forecast" or has cat "weather" opens the place forecast on click and the layers add their value)
- `hd-radar` (US + Canada radar): extras add `"us-precip-totals", "us-flash-flood", "us-outlooks", "canada-lightning", "ca-hrdps"`.
- `radar`: extras add `"us-precip-totals", "canada-lightning"`.
- `rain-forecast`: extras add `"us-precip-totals", "ca-hrdps"`.
- `snow`: extras add `"us-snow-depth", "us-winter-severity"`; `snow-level`: extras add `"us-snow-depth"`.
- `thunderstorm-risk` (the severe-weather page): extras add `"us-outlooks", "us-flash-flood", "canada-lightning"`.
- `hurricanes`: extras add `"us-nhc"`.
- `canada-weather-alerts`: extras add `"canada-lightning", "ca-hrdps", "ca-aq-forecast"`.
- `flights`: extras add `"us-airport-delays"`.
- `floods`: extras add `"us-flash-flood", "us-precip-totals"`.

## 4. NEW pages (copy the shape of `hd-radar`; `on` = the layer to switch on; every one is a single-topic page for search)
```js
  { slug: "rain-totals-map", title: "US Rain and Snow Totals Map", seoTitle: "Rainfall Totals Map: How Much Rain Fell, Last 24 to 72 Hours | Earthdar", menu: "Rain Totals", cat: "weather", tag: "Live",
    description: "How much rain and melted snow fell in the last hour, 24, 48 and 72 hours, 7 and 30 days across the United States, from NOAA radar and rain gauges. Click the map for the total.",
    layers: ["us-precip-totals"], extras: ["hdradar", "us-flash-flood", "storm-warn"], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "rainfall totals last 24 hours 48 72 hour rain amount precipitation accumulation map usa noaa mrms qpe" },
  { slug: "snow-depth-map", title: "US Snow Depth Map", seoTitle: "Snow Depth Map: Current Snow on the Ground in the US | Earthdar", menu: "Snow Depth", cat: "weather", tag: "Daily",
    description: "Current snow depth and snow water equivalent across the lower 48 states from the NOAA snow analysis, updated every 6 hours.",
    layers: ["us-snow-depth"], extras: ["us-winter-severity", "snowdepth", "snow"], view: { center: [-100, 41], zoom: 3.6 },
    keywords: "snow depth map current snow on the ground inches nohrsc snow water equivalent swe usa" },
  { slug: "winter-storm-severity-map", title: "Winter Storm Severity Map", seoTitle: "Winter Storm Severity Index Map: Snow, Ice and Travel Impacts | Earthdar", menu: "Winter Storm Severity", cat: "weather", tag: "Live",
    description: "The NOAA Winter Storm Severity Index for the next 3 days: overall impact, snow amount, ice, snow load and blowing snow.",
    layers: ["us-winter-severity"], extras: ["us-snow-depth", "hdradar", "storm-warn"], view: { center: [-96, 40], zoom: 3.6 },
    keywords: "wssi winter storm severity index wpc snow ice blizzard travel impacts forecast map usa" },
  { slug: "flash-flood-map", title: "Flash Flood Guidance Map", seoTitle: "Flash Flood Map: Rain Needed to Flood Small Streams | Earthdar", menu: "Flash Flood Risk", cat: "weather", tag: "Live",
    description: "How much rain in 1, 3, 6, 12 or 24 hours would cause flash flooding, from the NOAA River Forecast Centers.",
    layers: ["us-flash-flood"], extras: ["us-precip-totals", "hdradar", "storm-warn", "rivers"], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "flash flood guidance ffg map rainfall needed flood threshold river forecast center usa" },
  { slug: "weather-outlook-8-14-day", title: "8-14 Day Weather Outlook Map", seoTitle: "8-14 Day Weather Outlook Map: Temperature and Precipitation | Earthdar", menu: "Weather Outlooks", cat: "weather", tag: "Daily",
    description: "The NOAA Climate Prediction Center 6-10 and 8-14 day temperature and precipitation outlooks, the drought outlook and Storm Prediction Center storm discussions.",
    layers: ["us-outlooks"], extras: ["spc", "drought", "hdradar"], params: { "us-outlooks": { window: "8-14" } }, view: { center: [-96, 38], zoom: 3.4 },
    keywords: "8 14 day outlook 6 10 day outlook cpc temperature precipitation drought outlook mesoscale discussion map" },
  { slug: "canada-lightning-map", title: "Canada Lightning Map", seoTitle: "Canada Lightning Map: Live Strikes in the Last 3 Hours | Earthdar", menu: "Canada Lightning", cat: "weather", tag: "Live",
    description: "Lightning flash density over Canada in 10-minute steps for the last 3 hours, from Environment and Climate Change Canada.",
    layers: ["canada-lightning"], extras: ["hdradar", "ca-alerts", "ca-hrdps"], view: { center: [-96, 55], zoom: 3.2 },
    keywords: "canada lightning map live strikes thunderstorm eccc flash density" },
  { slug: "canada-weather-forecast-map", title: "Canada High-Resolution Weather Forecast Map", seoTitle: "Canada Weather Forecast Map: 2.5 km Temperature, Rain and Wind | Earthdar", menu: "Canada Forecast", cat: "weather", tag: "Live",
    description: "The 2.5 km Canadian weather model (HRDPS): temperature, precipitation and wind for the next 48 hours.",
    layers: ["ca-hrdps"], extras: ["canada-lightning", "ca-aq-forecast", "ca-alerts", "hdradar"], view: { center: [-96, 55], zoom: 3.2 },
    keywords: "canada weather forecast map hrdps 2.5 km temperature precipitation wind eccc model" },
  { slug: "canada-air-quality-forecast", title: "Canada Air Quality Forecast Map", seoTitle: "Canada Air Quality Forecast: PM2.5 and Wildfire Smoke, Next 72 Hours | Earthdar", menu: "Canada Air Forecast", cat: "air", tag: "Live",
    description: "PM2.5 air pollution and wildfire smoke forecast for Canada and North America for the next 72 hours, from Environment and Climate Change Canada.",
    layers: ["ca-aq-forecast"], extras: ["smoke", "fire-detections", "ca-alerts"], view: { center: [-96, 55], zoom: 3.2 },
    keywords: "canada air quality forecast pm2.5 smoke map raqdps eccc wildfire smoke forecast" },
  { slug: "airport-delays-map", title: "US Airport Delays Map", seoTitle: "Airport Delays Today: Live FAA Ground Stops and Delay Map | Earthdar", menu: "Airport Delays", cat: "transport", tag: "Live",
    description: "Live map of US airport ground stops, ground delay programs, delays and closures from the FAA, with the reason and average delay.",
    layers: ["us-airport-delays"], extras: ["flights", "airports", "hdradar", "storm-warn"], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "airport delays today faa ground stop ground delay program flight delays map usa" },
```
Check `extras` ids exist in LAYERS (`smoke`, `fire-detections`, `drought`, `rivers`, `snowdepth`, `spc` do; tools/check-catalog.mjs will say if one is missing: drop it). Hurricane season note: `hurricanes` page keeps `storms` first; `us-nhc` shows "No active storms right now" in the off-season (that is the real state).

## 5. Worker (src/worker.js), inside `fetch()` next to the other `/api/` routes
```js
import { serveNoaaServices } from "./noaa-services.js";
...
if (/^\/api\/(faa-delays|nhc-storms|geomet-times)$/.test(url.pathname)) return serveNoaaServices(request, env, ctx);
```
No wrangler.toml trigger, no binding, no secret. Caches: faa 2 min, nhc 10 min, geomet-times 30 min (edge cache + `caches.default`). `geomet-times` only answers for 5 layer names (allowlist `GEOMET_LAYERS` in the file); it waits up to 90 s for ECCC, so the first call after a cold cache is slow and later ones are instant.

## 6. CSS and core.js
None. Uses only `ctx.filters` (one multi-toggle group), `ctx.legend` (with unit button), `ctx.timeline`, `ctx.setItems`, `ctx.pointer`, `ctx.popup`, `ctx.detail` rows via item `detail`, `ctx.notice`.

## 7. Space weather (aurora page), data shape only (no layer built)
Both are browser-direct (SWPC sends `Access-Control-Allow-Origin: *`): `https://services.swpc.noaa.gov/products/alerts.json` = array of `{ product_id, issue_datetime: "2026-12-10 08:34:00.077", message: "Space Weather Message Code: ALTEF3\r\nSerial Number: 3788\r\nIssue Time: ...\r\n\r\nCONTINUED ALERT: ..." }` (22 KB, newest first; the product_id prefix tells the kind: ALT = alert, WAR = warning, WAT = watch, SUM = summary, EF3 electron flux, K0x = geomagnetic K index, etc.); `https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json` = array of `{ time_tag: "2026-12-03T00:00:00", Kp: 1.33, a_running: 5, station_count: 8 }` every 3 hours (about 4.7 KB, last 7 days). A Kp strip (bars colored green below 5, amber 5, red 6+) and the alert list would be one new layer file on the aurora page; say so if wanted.

## 8. Visual check (manager, after build)
Pages: the 8 new pages above and the changed extras on `hd-radar`, `snow`, `hurricanes`, `flights`. States: each layer's filter groups at 1400 and 375 wide (the longest: us-outlooks with Days ahead, us-winter-severity with two groups, us-airport-delays with 4 toggles and the readout); legend unit buttons (in/mm, in/cm, C/F); the list tab of `us-airport-delays` and `us-outlooks` (Storm discussions, empty in quiet weather: "No storm discussions right now"); `us-nhc` in December must show the notice "No active storms right now" and an empty list; `canada-lightning` is mostly blank in winter (honest, a valid picture). I could not open a browser: the raster pictures were fetched with curl and read as images (MRMS 24 h shows real rain), the layer code was run against a stub of `ctx` in Node (every layer turns on and off cleanly, no leftover map layers) but not on a real map.
