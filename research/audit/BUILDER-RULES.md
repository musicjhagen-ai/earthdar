# Rules for builders of the map audit round (2026-12-10)

Project: Earthdar, `C:\Users\JoeHa\Claude Code\earthdar` (Cloudflare Worker `src/worker.js` + static pages built from `src/catalog.js`; layer code in `public/js/layers/*.js`; the layer API is the header of `public/js/core.js`). Live at earthdar.com. Joe's goal: no empty or weird data, no unrelated buttons, everything labeled clearly, every map has the filters people expect (history maps: a date/year range slider), the base map matches the data, and the six top regions (US, UK, Japan, Europe, Australia, Canada) are covered with the main map types (weather, trains/transit, natural disasters, ocean, air).

## Read first
- The audit report(s) for your area (named in your brief): each page has a verdict, findings tagged A-F and `Fix:` lines. Do the Fix lines in priority order: broken pages first, then missing filters/sliders, then labels/units, then coverage gaps. Skip a Fix line marked "ask Joe" and list it in your report instead.
- `research/audit/RUBRIC.md` (what the checks mean), and for a new data source the matching `research/country/*.md` (verified endpoints, licenses) and `research/*.md`.
- The header of `public/js/core.js` (the layer API: ctx.filters, ctx.timeline, ctx.range = a NEW two-handle range slider just added, ctx.legend, ctx.setItems, ctx.detail).

## What you may touch
- ONLY the files your brief lists, plus NEW files you create (a new layer file, a new `src/<name>.js`, new tests).
- NEVER edit these shared files (other builders and the manager work on them; a clash loses work): `src/catalog.js`, `src/products.js`, `src/worker.js`, `wrangler.toml`, `build-pages.mjs`, `public/js/core.js`, `public/js/basemaps.js`, `public/css/earthdar.css`, `src/seasonal.js`, `src/severe.js`, any file not in your brief. If you need a change there (a new layer in the catalog, a new extra on a page, a new route in the worker, a new CSS rule, a base map), write it into your wiring note (below), exactly enough for someone to apply it without thinking.
- Do not run `node build-pages.mjs`, `npm run deploy`, `wrangler`, a dev server, a browser, `git commit`, `git add`, `git checkout`, `git stash` or anything else that changes the repo outside your files. Check your JS with `node --check <file>` and run the unit tests that exist for it (`node --test tools/<name>.test.mjs`). The manager builds and looks at the pages afterwards.
- Joe's rules: never delete or narrow an existing feature (only add; if a Fix line removes something, skip it and report it); American English; UI labels short and plain (no explainer sentences in the interface: explanations go in hover tooltips `title`); never rename stored values (ids, localStorage keys); no AI-sounding words in the UI; no new third-party keys, sign-ups or paid services: a source that needs a key goes in the report as "needs Joe".
- Pure helpers go at the end of a layer file and are exported for tests as the existing files do (`if (typeof module !== "undefined" ...)`); add a small test for new pure logic in `tools/`.
- A layer registers with `Earthdar.register({ id, ... })`; the id must exist in `LAYERS` in `src/catalog.js` (tools/check-catalog.mjs enforces it): for a NEW layer id put the catalog line in your wiring note.

## Wiring note (required)
Write `research/audit/wiring/<your-name>.md` listing, as exact patches:
1. Catalog: new `LAYERS` lines (id: { cat, label, title, region?, ads, base? }), page edits (`extras`, `layers`, `on`, `view`, `params`, `base`, page title), each with the file and the existing line it replaces.
2. `src/products.js` entries a new layer needs (read how an existing similar layer is listed there first).
3. Worker routes/crons: the route string, handler function name, file, any wrangler.toml trigger.
4. CSS rules and core.js additions you need.
5. Anything for the visual check (which pages and states changed).

## Report (your final reply, at most 250 words)
What you fixed (page or layer id, one line each), what you skipped and why, files changed, tests run and their result, the wiring note path, anything unverified. Say plainly what you could not test (you cannot open a browser).
