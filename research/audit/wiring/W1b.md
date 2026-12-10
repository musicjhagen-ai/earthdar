# W1b wiring note (storm reports and warnings)

## 1. Catalog / page edits
None required. The regional warning pages are scoped by page slug inside `warnings.js` (`regionOfSlug`); a page may override with `params: { warnings: { region: "europe" } }`.
Optional (src/catalog.js, not mine):
- `weather-warnings` and regional pages: nothing.
- `australia-bushfires` etc.: not in my area.

## 2. products.js
None.

## 3. Worker
None. Server tasks for W6 that my client work depends on:
- `/api/region/in-alerts` (India): the client now accepts the new SACHET detail fields (`severity_color`, `disaster_type`, `area_description`) as well as the old CAP ones (`severity`, `event`, `area`); either shape works.
- SPC data age: `severe.js` reads `t` (seconds) of `/data/gfs/severe/spc.json` and shows "data N h old" in the bar and a notice at 2 h or more.

## 4. CSS / core.js
None. The storm reports Year and State pickers are `<select>` elements inserted at the front of the bottom filter bar (inline style, `var(--sky-2)`).

## 5. Data files (new, already written)
`public/data/static/storm-reports-<2016..2024>-<tornado|hail|wind>.json` (27 files, about 11 MB together, loaded one year at a time) and `storm-reports-years.json` (`{"years":[2025,...,2016]}`, read by the Year picker). 2015 is not usable (the SPC file has no header row and no hail/wind rows in the same format), so the picker starts at 2016. `public/data/static/storm-reports-2025-*.json` were rebuilt too (same source, may differ slightly).
Build more years or refresh: `node pipeline/static/build-hazardhistory.mjs --reports 2016-2025` (reports only; the tornado history files are untouched). A year past 2025 is added the same way once the SPC publishes it.

## 6. Other labels outside my files (apply when convenient)
- `public/js/layers/hazards.js` line 349: filter label `"Official National Weather Service warnings"` -> `"NWS warnings"` (severe-weather-outlook bottom bar).
- Not done (needs data): Day 4-8 outlook, UK "make uk-floods default layer" (catalog), uk.js "No warnings in force" text (the page already says "No Met Office warnings in force").

## 7. Visual check
- storm-reports-map: bar now has Year, State, Type, Month, date slider, readout; check it does not wrap at ~1400 and scrolls at 375 (selects are `max-width:170px`).
- europe/africa/asia/latin-america/oceania/north-america-weather-warnings: list rows now start with the country name; severity group label tooltip changed.
- severe-weather-outlook: group labels "Hazard" / "Overlays", readout `Issued 8:30 am · 0 watches · 0 discussions`.
- canada-weather-alerts: new Type group; india-weather-alerts: empty text.
