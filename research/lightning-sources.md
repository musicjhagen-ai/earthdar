# Lightning sources (checked 2026-11-30 / 2026-12-01 UTC)

Question: which free lightning feeds exist worldwide, what is each one's license, and can an ad-supported site use it?
"VERIFIED" = I called it with curl and saw the answer described. Everything else says what it is based on.

## What Earthdar uses

| Source | Covers | How | License / ads | Status |
|---|---|---|---|---|
| **NOAA GOES GLM L2 (GLM-L2-LCFA)**, GOES-19 (East) and GOES-18 (West) | Americas, Atlantic west of ~20 W, Pacific. About 55 S to 55 N. | Raw 20 s NetCDF4 files on AWS Open Data. We decode them (`pipeline/lightning/glm-core.mjs`) and publish flashes as JSON. | US government work, public domain (NOAA Open Data Dissemination). Ads fine. Credit "NOAA/NASA GOES-R GLM". | VERIFIED: S3 listings, decoded files, 80k flashes per hour tonight |
| **Environment and Climate Change Canada, CLDN flash density** (WMS layer `Lightning_2.5km_Density`) | Canada plus 250 km beyond the borders | WMS tiles in the browser, 10 min steps, `*` CORS | Open Government Licence - Canada (see weather-sources.md, ECCC row). Commercial OK with the attribution line. | VERIFIED: GetMap 200 PNG, CORS `*`, capabilities `time` 3 h back at PT10M. Tonight's tiles are empty (winter, no storms) so I could not see strikes drawn |
| **DWD NowCastMIX `dwd:Blitzdichte`** | Germany and neighbors (47-55 N, 1.7-18.5 E) | WMS tiles in the browser, 5 min steps, last 15 min of strikes, `*` CORS | DWD legal notice (read today): geodata and geoservices "dürfen unter den Bedingungen der Lizenz Creative Commons BY 4.0 unter Beigabe eines Quellenvermerks weiterverwendet werden". Ads fine. Credit "Quelle: Deutscher Wetterdienst". | VERIFIED: GetMap 200 PNG, CORS `*`, layer present with time `PT5M`. Tiles empty tonight |

## Does NOAA publish a ready-made GLM map? (the cheap route)

No usable one. I checked each:

| Candidate | Result |
|---|---|
| AWS `noaa-goes19` / `noaa-goes18` | Root listing has only `GLM-L2-LCFA/` for lightning. No gridded, flash-extent-density or tile product. `noaa-goes16`/`noaa-goes17` return zero files now. VERIFIED |
| NASA GIBS WMTS (5.8 MB capabilities) | No GLM layer. Lightning layers are LIS/OTD climatologies and old DMSP OLS only. VERIFIED |
| NOAA STAR CDN `cdn.star.nesdis.noaa.gov/GOES19/GLM/` | Directory index of `CONUS/ FD/ MESO/ SECTOR/` loops and pictures in satellite projection, not georeferenced tiles. Not usable in MapLibre. VERIFIED listing |
| nowCOAST WMS `lightning_detection:ldn_lightning_strike_density` | Keyless, CORS `*`, 15 min, 8 km, 25 S-80 N, `time` dimension. But it is NLDN/GLD360 data from Vaisala, a "level 5 derived product ... appropriate for public distribution". Provenance is Vaisala, so I did NOT add it. Ask nowcoast.team@noaa.gov in writing before using it with ads. VERIFIED |
| mapservices.weather.noaa.gov raster/vector folders | No lightning service in `obs`, `hazards`, `precip`. VERIFIED |

So for GOES only raw NetCDF4 exists, and it is decoded by us.

## Every other free source, worldwide

| Source | Access | Cadence / area | License | Ads allowed? | Status |
|---|---|---|---|---|---|
| **EUMETSAT MTG-I1 Lightning Imager, EUMETView WMS** `https://view.eumetsat.int/geoserver/ows`, layer `mtg_fd:li_afa` (Accumulated Flash Area) | Keyless WMS, 5 min `time` steps, -70..70 lat and lon (Europe, Africa, Atlantic) | 5 min | EUMETSAT data policy: free for all users, attribution "Contains modified EUMETSAT data" (EUMETSAT page confirms a data policy and licences; I did not find a separate EUMETView terms page) | Probably yes with attribution, confirm in writing | VERIFIED works (GetMap 200 PNG), BUT no CORS header and a rate limit (`x-rate-limit 20`, 8 concurrent, "delay excess requests"). Needs a tile proxy in the Worker with caching. Not added to the layer |
| **EUMETSAT Data Store, MTG LI L2 flashes** `https://api.eumetsat.int` | Search works with no key (product `EO:EUM:DAT:0691`, 128,703 results); download needs a free key | 10 s files | same | same | VERIFIED search; download key not tried. Same pipeline idea as GOES, but needs a key secret |
| **JMA, thunder nowcast** (`thns` in `jmatile/data/nowc/targetTimes_N3.json`) | Keyless tiles, CORS `*`. Japan only. It is a thunder activity level 1-4 nowcast, not strikes | 10 min | JMA Terms of Use (compatible with CC BY, commercial use allowed, source credit) | Yes with credit | VERIFIED a tile answers 200 (empty now); the tile API is undocumented, so not added |
| **FMI (Finland), open data WFS** `fmi::observations::lightning::simple` | Keyless, CORS `*`. Finland, Baltic, Fennoscandia strikes | seconds, query by time | FMI open data licence, CC BY 4.0 | Yes with credit | VERIFIED (6,988 rows for 10 minutes on 2025-07-15; 0 tonight). XML, needs a parser. Candidate for a "Finland" tab |
| **SMHI (Sweden)** `opendata-download-lightning.smhi.se` | Keyless, CORS `*`, daily JSON of strokes | The catalog says "historiska arkivdata" (archive) | CC BY 4.0 (SMHI open data) | Yes with credit | VERIFIED the JSON (2025-07-15) but it is an archive, not live. Not usable |
| **Blitzortung** | Site text (read today): raw positions "free accessible ... for all users that transmit their data", "station owners can use the raw data for all non-commercial purposes". No data API for non-contributors | seconds, global | contributor, non-commercial | **No** (ads are commercial; written permission needed) | VERIFIED terms |
| **WWLLN** (University of Washington) | Site text: archival data copyrighted, available "at nominal cost"; real time via a commercial reseller; 10 min research feed | global | copyrighted, paid | **No** | VERIFIED terms |
| **ENTLN (Earth Networks / Spire)** | Commercial API with a contract | global | paid | Only under contract | UNVERIFIED (site up, product pages not read) |
| **Vaisala GLD360 / NLDN** | Commercial | global / US | paid | Only under contract. Data also appears inside NOAA nowCOAST (see above) | UNVERIFIED (the product URL I tried was 404) |
| **KNMI (Netherlands) lightning** | Data Platform needs a free key (API answered 401 `Authorization field missing`) | 5 min | CC BY 4.0 (from memory) | Yes with credit | VERIFIED gated |
| **DMI (Denmark) lightning** | `dmigw.govcloud.dk` did not answer from here; it asked for a key in the past | | | | UNVERIFIED |
| **Meteo-France, Met Office, AEMET, BoM** | Keys, portals or no public strike feed | | | | UNVERIFIED, none keyless |
| **NASA LIS / ISS, GIBS** | Climatology maps only (no live) | | public domain | yes | VERIFIED in the GIBS capabilities |

## Pipeline notes for GOES GLM (what I measured)

- Satellites: GOES-19 is East (bucket `noaa-goes19`, ~ -75.2), GOES-18 is West (bucket `noaa-goes18`, ~ -137.0).
  Key: `GLM-L2-LCFA/YYYY/DDD/HH/OR_GLM-L2-LCFA_G19_sYYYYDDDHHMMSSt_e..._c....nc`, 3 files a minute per satellite, ~350 KB each, the newest is available about 20-25 s after its end.
- Decoder: `jsfive` 0.4.2 (public domain, a port of pyfive) with `pako` (MIT). One 20 s file decodes in ~17 ms in Node. jsfive does not read the packing attributes of these files, so the GOES-R constants are applied in code (time = unsigned16 * 0.0003814756 - 5 s after product_time; the decoded times land in -1.6 .. 19.5 s of each file, which confirms them). Energy is kept as the raw 16-bit value (relative brightness only, not joules).
- Only quality flag 0 flashes are kept (about 3% dropped).
- East and West overlap over the western Americas. Each flash is kept only from the satellite nearest to it (split at about -106 and 74 degrees), so nothing is counted twice.
- GLM false source: 1,864 "flashes" in one hour at exactly 21.29 N, 28.68 W (open Atlantic, low energy). A position repeated more than 300 times an hour (real storm cores top out near 90) is dropped and remembered in `mask`.
- Measured with `node pipeline/lightning/build-lightning.mjs` for a full hour: 357 files, 98 MB downloaded, 80,853 good flashes, 77,448 kept, `latest.json` 1.5 MB (433 KB gzip), `density.json` 14 KB, 10 s. Summer peaks will be several times larger; the page already filters to the chosen 5/15/60 minute window.
- Worker bundle of `src/lightning.js` + decoder: 201 KiB (42 KiB gzip) by `wrangler deploy --dry-run`. One incremental run (3 new files after 30 s) took 1.8 s wall in Node.

## Worker cron or GitHub Action?

Chosen: **Worker Cron Trigger every 2 minutes writing to R2** (`src/lightning.js`).
- GitHub Actions cron has a 5 minute minimum and often runs 10+ minutes late, so a 2 minute refresh cannot be promised, and committing data every few minutes is wrong anyway.
- A cron Worker run is incremental (about 6 new files per satellite, 12 files a run). CPU of the decode is about 20 ms a file (about 0.3 s a run, a few times that in a stormy summer), well inside the 30 s default CPU limit of cron triggers on Workers Paid.
- It does NOT fit the Workers Free plan (10 ms CPU, 50 subrequests a run). On Free, run `node pipeline/lightning/build-lightning.mjs` from any machine on a 5 minute schedule and upload the two files to R2 instead.
- Not measured in workerd: its local run hung in my tests, so CPU time in the real runtime is an estimate from Node timing.
