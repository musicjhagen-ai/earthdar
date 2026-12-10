# Wiring note W1a (hazard event maps), 2026-12-10

## 1. Catalog (src/catalog.js, not edited by W1a)
- Page `earthquakes` (line ~447): `extras: ["au-quakes", "nz-quakes", "uk-quakes"]` -> `extras: ["plates", "volcanoes", "tsunami", "au-quakes", "nz-quakes", "uk-quakes"]`; add `base: "dark"` if page-level base is supported.
- Page `japan-earthquakes`: no change needed (region box is in quakes.js `REGION`); optional `base: "dark"`. JMA list is NOT built (needs a Worker proxy; see skipped).
- Page `volcanoes`: `extras: ["events", "nz-volcano", "quakes"]` -> add `"plates"`.
- Page `hurricanes`: optional `params: { storms: { basin: "NA" } }` (storms.js reads `ctx.params.basin`: all, NA, EP, WP, NI, SI, SP). Left on All because Atlantic is empty in December. Same for `typhoon-tracker`: `params: { storms: { basin: "WP" } }` is safe (Western Pacific tab is shown).
- Page `floods`: add extras `"rivers"`, `"alerts"`. Page `heat-stress`, `australia-bushfires` (replace `af-fires` by `fire-detections`: ask Joe, removes an extra), `uk-weather-warnings` (`uk-floods` as a default layer) as in the audit; none done by W1a.
- Page titles/labels: none changed.

## 2. products.js
Nothing new (no new layers). The new filter groups are inside existing layers.

## 3. Worker (W6 builds it)
- Route `GET /api/gdacs` returns the upstream body unchanged: `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC,FL,VO,DR,WF,EQ&fromdate=<today-14d, YYYY-MM-DD>&alertlevel=Orange;Red` (GeoJSON `{features:[...]}`), cached about 30 min, serve stale on upstream failure. Client (hazards.js `gdacsFetch`) calls `/api/gdacs` with a 20 s limit, then falls back to upstream twice (40 s each). It treats any non-OK status or a body without `features` as failure.

## 4. CSS / core.js
None. Uses `ctx.range`, `ctx.filters` (with `title` option tooltips and `set`), existing.

## 5. Visual check (pages and states)
- earthquakes: Time range chips now Hour Day Week Month Year 1900+ (6 chips), Magnitude All 2.5+ 4.5+ 6+, Depth chips, a Source group, count readout; date slider appears for Week/Month/Year/1900+ (check bar width at 375, group row scrolls). japan-earthquakes: list scoped to the box 122,24,150,46.
- volcanoes: chips 10/50/100/500 years + VEI group + year slider; tsunami-alerts opens on 10 years (visitors who saved "Now" keep it) + 100 years chip + year slider.
- hurricanes, typhoon-tracker: Ocean basin (7 chips) and Strength groups, 4 sorts.
- disaster-alerts (+8 pages with the gdacs extra): Alert level "Orange and red / Red only", Kind adds Drought, Fire, Volcano; notices "Showing alerts from X".
- natural-events: new "Started within" group. weather-alerts (alerts layer): Severity gets All, new "Type of warning" group (9 chips). river-levels: "Flood stage" group. australia-bushfires: State and Warning level groups. Legends of quakes (all regions) read "Depth 0 km".
