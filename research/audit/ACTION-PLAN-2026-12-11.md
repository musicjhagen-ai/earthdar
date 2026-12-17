> SUPERSEDED 2026-12-16: Joe cut the site to a 22-page core (research/audit/CORE-SITE-2026-12-16.md). Most items below are moot: Japan warnings, ham radio, ground stations, EV, Canada, traffic, flights and the lightning map are no longer pages. Kept for the sources and the backlog list (section D).

# Earthdar health check and action plan (2026-12-11)

Checked live on earthdar.com: all 215 map pages crawled at 1400 wide with the overlap check (none found), 40 random sitemap pages (all 200), 25 data files and 16 API routes, every scheduled GitHub workflow, the unit tests.

## A. Broken or stale now

| # | Problem | Evidence | Fix | Needs Joe |
|---|---|---|---|---|
| 1 | **Scheduled jobs run about every 12 hours, not every 5 to 60 minutes.** GitHub throttles `schedule:` runs on this repo. Lightning has never run on its own; traffic, air quality and natural events run every 6 to 17 h (cron says 30 to 60 min); GFS, orbits, waves, icon every 9 to 19 h (cron says 6 h). | `gh run list` gaps; `/data/lightning/latest.json` built 18:54Z, 11 h old, so the Lightning map shows nothing | The Cloudflare cron (reliable, already runs every minute) starts the GitHub workflows with `workflow_dispatch` on their real schedule | Yes: a GitHub token (fine-grained, this repo only, Actions read and write) saved as a Worker secret. Joe makes it. |
| 2 | **Japan warnings are frozen at 28 May 2026.** JMA stopped updating `bosai/warning/data/warning/*.json` (Last-Modified 28 May); its XML feed is current to the minute. | curl of `map.json`; `extra.xml` updated today | Rebuild `src/jma.js` on the XML feed (VPWW54 per prefecture) | No |
| 3 | **Ham Radio Spots dead.** PSK Reporter answers 429 to Cloudflare's shared addresses (200 from other addresses); no stored copy exists. | `/api/radio/spots` 502, page says "unavailable" | A workflow fetches the spots and writes `radio/spots-<band>.json` to R2 (the Worker already reads that copy) | No |
| 4 | **Ground Stations (SatNOGS) dead.** The upstream API times out; our route hangs 40 s. | `/api/radio/receivers` 40 s, no answer | Same pattern: a workflow with retries stores the list in R2; route serves it | No |
| 5 | **Lightning map empty** (follows from 1). It says "N min old" but never says "hours old". | live crawl | Fix 1; a stale notice on every live layer when its data is older than twice its normal age | No |
| 6 | **Canada fire perimeters unavailable.** CWFIS server returns 502 (down upstream, also from my machine). | `/api/cwfis` 502 | Research a second source (CIFFC / NRCan open data); the stale copy logic keeps the last good answer | No |
| 7 | **EV Charging page is empty and still linked from the home page.** No Open Charge Map key; the weekly workflow fails. | `/data/ev/manifest.json` 404; `ev.yml` failed 12-06 | Take the link off the home page (sitemap already omits it) and turn the workflow off until a key exists, or Joe makes the key | Optional: free OCM key |

## B. Works but poor

8. Canada forecast and air quality pages: GeoMet tiles take 9 to 50 s and answer 429 under bursts. Fix: a workflow stores small forecast snapshots, or the layer asks for fewer tiles at once.
9. Wildfire Smoke opens on TODAY with "0 plumes" in the early morning (NOAA analysts post by day). Open on the newest day that has plumes. Check other "today" defaults the same way.
10. Traffic opens on Finland with "0 incidents" although California and New South Wales have some. Open on a region with incidents, or show the total.
11. Hong Kong rain stayed on "Loading" after 6 s (unverified; maybe only slow).
12. Tornado history decade chips duplicate the year slider (offer to remove).
13. Tide gauges returned 502 earlier and 200 now (3 to 5 s); Europe gauges are slow (5 s river). Watch; add a stored copy if it recurs.
14. Cosmetic: "1 airports"; the Lightning layer asks `/api/lightning/` first and logs two 404s before `/data/lightning/`; satellite pages ask for the newest picture a step too early (a few 404 tiles); Cloudflare analytics shows an "integrity" console error on every page in my test browser (check that visits still count: the Stats numbers say yes).

## C. Repo and build hygiene

15. Nine `.claude/worktrees/agent-*` folders are committed as git links (no `.gitmodules`), which makes GitHub Actions print a fatal warning on cleanup. Remove from the index, add `.claude/worktrees/` to `.gitignore`.
16. Every deploy commits about 11,000 rebuilt page files; git reports too many loose objects. Run `git gc`; consider not committing generated pages.
17. Two failing unit tests (`i18n`, `waterclimate`); both fail at the earlier commit too. Fix the test mocks.
18. Workflows that never ran or missed a run: `transit` (monthly, never; new feeds show no trains until it runs), `garden`, `hazards-data` (missed this Thursday), `water` (dispatch only).

## D. Still to build or decide (from the audit round)

- Sources needing sign-ups or keys: ODPT (Tokyo), Transport for NSW, PTV, UK BODS / Rail Data Marketplace, Met Office, KNMI, Frost, Trafiklab, Meteo-France, NTA, 511 Ontario and Alberta, aisstream, CAMS UV, Barentswatch AIS, Open Charge Map, avalanche.org / Avalanche Canada permission.
- Licenses to confirm in writing: EUMETSAT, EFFIS, TfL, Autobahn, Hub'Eau, gtfs.de, ARPANSA, JARTIC, QLD and NSW air quality, IEM; held-back feeds (SEPTA, NYC LIRR and Metro-North, York).
- Skipped "ask Joe" items: forecast rows on station pages; Weather, GPS and Starlink buttons on the ISS page; `af-fires` on Australia bushfires; `ca-tides` vs `world-tides`; rename UK Floods; remove `au-quakes`.
- Not built: JMA volcano levels, thunder nowcast and Japan quakes with Shindo; `de-roads`; hurricane history (IBTrACS); election years before 2008; US and Canada trains outside transit; regional ski, hot spring and stadium equivalents.
- No free source: pollen for the US and world; global ship positions.

## Plan

1. **Reliable scheduler** (items 1, 5; unlocks 3, 4): Joe makes the token; I add the Worker cron dispatcher, a stale-data notice, then move traffic, air, events, lightning, GFS, orbits and waves onto it. Check each file's age after a day.
2. **Dead feeds** (2, 3, 4, 6, 7): Japan XML rebuild; radio spots and SatNOGS through R2; CWFIS second source; EV link off.
3. **Defaults and polish** (8 to 14): smoke and traffic defaults, Canada forecast load, wording, 404 noise.
4. **Hygiene** (15 to 18): git links, tests, workflows.
5. **Backlog** (D): Joe's sign-ups and license answers first; build what is unblocked.
Every step: both widths, overlap check, deploy, live check, commit.
