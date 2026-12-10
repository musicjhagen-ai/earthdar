# W7a wiring note: Japan and Australia layers (2026-12-10)

New files (nothing existing was edited): `public/js/layers/japan.js` (jma-warnings, jma-satellite, jma-risk), `public/js/layers/australia.js` (au-hotspots, au-waves),
`src/jma.js` (`jmaRoute`), `src/dea.js` (`deaRoute`), `tools/jma-dea.test.mjs` (7 tests, pass).
Not built: JMA volcano alert levels and thunder nowcast (JMA thunder/risk tiles were blank when tested, so no real tile colors could be read; volcano alert-level endpoint still unfound).

## 1. build-pages.mjs
- line 68 list: add `"japan", "australia"` after `"oceania"` (they need `regions.js` loaded first, which comes earlier in that list).
- line 69: `const REGIONAL_FILES = new Set(["uk", "oceania", "asia-english", "africa", "japan", "australia"]);`

## 2. src/catalog.js LAYERS (add next to `au-quakes` / `ca-alerts`)
```js
  "jma-warnings": { base: "light", cat: "hazards", label: "Japan Warnings", title: "Japan Weather Warnings", region: [122, 20, 150, 47], ads: true },   // JMA Public Data License v1.0 (CC BY compatible), credit "Source: Japan Meteorological Agency website"
  "jma-satellite": { cat: "weather", label: "Japan Satellite", title: "Himawari Satellite over Japan", region: [100, 0, 180, 60], ads: true },   // JMA PDL; satellite pictures are opaque, base map irrelevant
  "jma-risk": { base: "light", cat: "hazards", label: "Japan Rain Risk", title: "Japan Landslide and Flood Risk", region: [122, 20, 150, 47], ads: true },   // JMA PDL
  "au-hotspots": { base: "dark", cat: "hazards", label: "Australia Hotspots", title: "Australia Bushfire Hotspots", region: [112, -44, 155, -9], ads: true },   // Geoscience Australia CC BY 4.0
  "au-waves": { base: "light", cat: "ocean", label: "Queensland Waves", title: "Queensland Wave and Sea Temperature Buoys", region: [138, -29.5, 155, -9.5], ads: true },   // Queensland Government CC BY 4.0
```
Layer-file table (catalog.js line 318, file -> layer ids): add two keys `japan: ["jma-warnings", "jma-satellite", "jma-risk"], australia: ["au-hotspots", "au-waves"],` (the files are `japan.js` / `australia.js`).
Licence notes: JMA is open with credit (kept in each layer's map attribution). DEA hotspots: "not for safety of life" is in the layer help and the detail rows.

## 3. src/catalog.js PAGES
New pages (copy the shape of `japan-earthquakes`):
```js
  { slug: "japan-weather-warnings", title: "Japan Weather Warnings Map", seoTitle: "Japan Weather Warnings: Live JMA Alerts Map | Earthdar", menu: "Japan Warnings", cat: "hazards", tag: "Live",
    description: "Live map of Japan Meteorological Agency weather warnings, advisories and emergency warnings by forecast area, with the municipalities and warning types.",
    layers: ["jma-warnings"], extras: ["jma-risk", "jma-satellite", "hdradar", "storms"], view: { center: [137, 37], zoom: 4.4 },
    keywords: "japan weather warnings advisory jma alert map typhoon heavy rain 気象警報 注意報 特別警報 日本" },
  { slug: "japan-satellite", title: "Japan Satellite Map", seoTitle: "Japan Satellite: Live Himawari Clouds Every 2.5 Minutes | Earthdar", menu: "Japan Satellite", cat: "weather", tag: "Live",
    description: "Live Himawari-9 satellite pictures of Japan every 2.5 minutes, infrared, visible and true color, with a 2-hour loop.",
    layers: ["jma-satellite"], extras: ["hdradar", "jma-warnings", "storms"], view: { center: [137, 36], zoom: 4.4 },
    keywords: "japan satellite himawari live clouds map typhoon weather satellite 衛星画像 ひまわり" },
  { slug: "japan-landslide-flood-risk", title: "Japan Landslide and Flood Risk Map", seoTitle: "Japan Landslide and Flood Risk: Live Kikikuru Map | Earthdar", menu: "Japan Rain Risk", cat: "hazards", tag: "Live",
    description: "Live JMA risk maps for Japan: landslide, river flood and inundation risk now and over the last 6 hours.",
    layers: ["jma-risk"], extras: ["jma-warnings", "hdradar"], view: { center: [137, 36], zoom: 4.4 },
    keywords: "japan landslide flood risk kikikuru jma heavy rain map 危険度分布 キキクル" },
  { slug: "australia-bushfire-hotspots", title: "Australia Bushfire Hotspots Map", seoTitle: "Australia Bushfire Hotspots: Live Satellite Fire Map | Earthdar", menu: "Australia Hotspots", cat: "hazards", tag: "Live",
    description: "Satellite fire detections over Australia from Himawari-9 and the polar satellites, updated every 10 minutes: last 6 hours, 24 hours or 3 days, by confidence.",
    layers: ["au-hotspots"], extras: ["au-fires", "af-fires", "smoke"], view: { center: [134, -27], zoom: 3.4 },
    keywords: "australia bushfire hotspots satellite fire map himawari dea geoscience australia fires near me live" },
  { slug: "queensland-waves", title: "Queensland Waves and Sea Temperature Map", seoTitle: "Queensland Waves: Live Buoy Wave Height and Sea Temperature | Earthdar", menu: "Queensland Waves", cat: "ocean", tag: "Live",
    description: "Observed wave height, period and sea temperature at the Queensland buoys, every 30 minutes, with a 48-hour graph.",
    layers: ["au-waves"], extras: ["waves", "swell", "sst"], view: { center: [151, -23], zoom: 4.6 },
    keywords: "queensland waves buoy wave height sea temperature gold coast brisbane cairns surf live" },
```
(check `cat` values and that `ocean` is a page category; use the one `waves` pages use.) Extras on EXISTING pages (add only):
- `japan-earthquakes` extras: `["storms"]` -> `["storms", "jma-warnings", "jma-risk"]`
- `typhoon-tracker` extras (line ~453): add `"jma-warnings", "jma-satellite"`
- `australia-bushfires` extras: `["au-quakes", "af-fires"]` -> `["au-hotspots", "au-quakes", "af-fires"]`
- `australia-weather-radar` extras: add `"au-hotspots"` only if that page lists fires; otherwise skip.
- `japan-weather-radar` page (if present): add `"jma-satellite", "jma-warnings"`.
- fire pages (`wildfires` etc. whose extras list `"au-fires"`): add `"au-hotspots"` next to `"au-fires"`.
- `oceania-weather-warnings` extras: add `"au-hotspots"`; `asia` warnings page (line ~550): add `"jma-warnings"`.

## 4. src/products.js
- `warnings` sources: add `{ key: "jp", label: "Japan", layers: ["jma-warnings"], tip: "Japan Meteorological Agency warnings, advisories and emergency warnings by forecast area", box: [[122, 20, 150, 47]] },` and in its `absorbs`: `"jma-warnings": "jp"`.
- `fires` sources: add `{ key: "auhot", label: "Australia hotspots", layers: ["au-hotspots"], tip: "Geoscience Australia: satellite hotspots every 10 minutes (Himawari-9)", box: [[112, -44, 155, -9]] },` and in `absorbs`: `"au-hotspots": "auhot"`.
- Standalone entries (copy the `landslide-risk` / `buoys` shape):
  `"jma-satellite": { label: "Japan Satellite", std: false, tip: "Himawari-9 pictures of Japan every 2.5 minutes", absorbs: { "jma-satellite": "self" } },`
  `"jma-risk": { label: "Japan Rain Risk", std: false, tip: "JMA landslide, flood and inundation risk, now and the last 6 hours", absorbs: { "jma-risk": "self" } },`
  `"au-waves": { label: "Queensland Waves", std: false, tip: "Observed wave height and sea temperature at Queensland buoys", absorbs: { "au-waves": "self" } },`
  (Alternative for jma-satellite: add a Japan source to the `satellite` product; it has Auto/Americas/Pacific/Asia sources, a "Japan 2.5 min" source with layers ["jma-satellite"] and box [[100,0,180,60]] fits, with `absorbs: { ..., "jma-satellite": "jp" }`. The single standalone row above is the safe choice.)
- `quakes` is untouched (Shindo intensity is not built).

## 5. src/worker.js
Imports: `import { jmaRoute } from "./jma.js";` and `import { deaRoute } from "./dea.js";`
Routes, next to the `/api/region/` line (before the `!startsWith("/api/")` fallback):
```js
    if (url.pathname.startsWith("/api/jma/")) return jmaRoute(request, env, ctx);
    if (url.pathname.startsWith("/api/dea/")) return deaRoute(request, env, ctx);
```
Both handle their own cache (Cache API) and CORS; no wrangler.toml trigger, no secret, no new host list. They are GET-only and answer 404 for unknown names. If `/api` documentation (src/seo or an API page) lists routes, add `/api/jma/warnings`, `/api/dea/hotspots?hours=6|24|72&conf=all|50|80&bbox=w,s,e,n`, `/api/dea/waves`.
CPU note (free plan 10 ms): `/api/jma/warnings` parses 150 KB + 260 KB JSON and measured 12 ms on a cold Node run (about 3 ms warm); it is cached 5 minutes. If it trips the limit, drop the `m` (municipalities) part in `parseWarnings`. `/api/dea/hotspots` streams the upstream body without parsing; `/api/dea/waves` splits a 1 MB CSV (about 10 ms in Node).

## 6. CSS / core.js
None.

## 7. Visual check (pages and states)
- jma-warnings: japan-weather-warnings at 1400 and 375; level chips (Advisory / Warning / Emergency Warning) with each toggled off; list with the longest area name ("Kagoshima Prefecture ..." and municipality rows up to 14); the stale-report notice ("Newest JMA report: ...") which shows today because JMA's map.json currently holds a report dated 2026-05-28.
- jma-satellite: three picture tabs, loop bar, JST label; night view is dark. jma-risk: three tabs; blank is normal when no rain risk. No tile bounds: tiles outside the Himawari area 404 (console noise, not a defect).
- au-hotspots: both filter groups plus the readout and the notice "Newest 6,000 of N shown" at 1400 and 375; click a point, list rows. au-waves: Wave Height / Sea Temperature tabs, label text on dots, detail with the 48 h graph.
