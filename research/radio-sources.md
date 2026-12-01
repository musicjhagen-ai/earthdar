# Earthdar: radio data sources (research, 2026-11-30)

Method: every URL was called with `curl` (and `Origin: https://earthdar.com` to see CORS) on 2026-11-30, from a Windows PC. VERIFIED = real data came back in that call. UNVERIFIED = not reached (bot wall, login, key), or terms not found. "CORS yes" = the response carried `Access-Control-Allow-Origin`; "no" = route it through the Worker. Quotes are short pieces of the sources' own wording. "Ads?" = go / no-go for an ad-supported site.

Short version:
- **Built (data allowed and reachable):** HF spots (PSK Reporter, conditional go), Ionosphere (NOAA SWPC GloTEC + D-RAP, public domain), Tropo ducting (NOAA GFS, public domain), Receivers (SatNOGS, CC BY-SA).
- **Blocked by license:** wspr.live (explicitly no commercial use), GIRO ionosondes (CC BY-NC-SA), KiwiSDR directory ("may not be used elsewhere without permission"), Receiverbook (no terms, scrape only), FMLIST (login, non-commercial).
- **Blocked by access:** FCC, Ofcom, ACMA databases (bot walls to scripted clients), Reverse Beacon Network (no live HTTP feed).
- **Watch out:** PSK Reporter answers HTTP 429 to a burst of big queries (see A1). The Worker caches 5 min per band and serves a 1-hour stale copy on any failure.

---

## A. HF / VHF amateur-radio propagation spots

| # | Source | URL / template | Format, size | Cadence | Terms (quoted) | CORS | Status | Ads? |
|---|---|---|---|---|---|---|---|---|
| A1 | **PSK Reporter retrieve API** | `https://retrieve.pskreporter.info/query?flowStartSeconds=-3600&rronly=1&noactive=1&rptlimit=6000&frange=14000000-14350000&appcontact=<email>` (also `mode=`, `callsign=`, `lastseqno=`) | XML, one `<receptionReport receiverCallsign receiverLocator senderCallsign senderLocator frequency flowStartSeconds mode sNR .../>` per spot. Max about 1,715 reports (about 500 KB) per call, whatever the window or `rptlimit` (20 m, 40 m and 160 m all stopped at 1712-1715). About 0.5 s | Seconds (receivers report every 5 min) | No license or commercial text on pskdev.html. Rules: "Users are encouraged to retrieve reception data no more often than once every five minutes." and "I reserve right to block or rate limit anybody who imposes a significant load on my system." Asks for `appcontact=` an e-mail so he can contact heavy users | no | **VERIFIED** (XML parsed; 20 m: 1,712 reports, 1,691 distinct sender>receiver pairs in the last hour) | **Conditional go.** The only live spot source with no stated ban on commercial use. Before ads: write to the operator (pskreporter.info/contact, Philip Gladstone) and get a yes in writing. Rate limit seen: a burst of about 12 big queries gave `429 "Your IP has made too many queries too often"` for several minutes; small queries every 30 s were fine. src/radio.js: one cached query per band per 5 min, stale copy kept 1 h, optional `RADIO_CONTACT` var |
| A2 | PSK Reporter MQTT | `ws://mqtt.pskreporter.info:1885/mqtt`, `wss://mqtt.pskreporter.info:1886/mqtt` (MQTT 3.1.1 over WebSocket, subprotocol `mqtt`); topic `pskr/filter/v2/{band}/{mode}/{txcall}/{rxcall}/{txloc}/{rxloc}/{txDXCC}/{rxDXCC}`, e.g. subscribe `pskr/filter/v2/20m/FT8/#` | JSON per spot: `{"sq":..,"f":14076327,"md":"FT8","rp":-17,"t":1796082615,"sc":"ND9M","sl":"EM70lt","rc":"RST38H","rl":"FN42kk","sa":291,"ra":54,"b":"20m"}` | Live push. 1,078 messages in 12 s for 20 m FT8 alone (about 90 per second) | None found for MQTT specifically | n/a (WebSocket, handshake accepted from a plain client) | **VERIFIED** technically (hand-written CONNECT/SUBSCRIBE worked, CONNACK 0, spots arrived). Terms UNVERIFIED | **Conditional go**, same operator, same permission question. This is the right feed for a true live view (the HTTP API only gives the newest 1,700 reports per band). Needs either a browser client or a Durable Object that keeps a rolling hour. Not built |
| A3 | wspr.live (db1.wspr.live, ClickHouse over HTTP) | `https://db1.wspr.live/?query=SELECT time,band,tx_sign,tx_loc,rx_sign,rx_loc,distance,snr,frequency FROM wspr.rx WHERE time>now()-INTERVAL 15 MINUTE LIMIT 3 FORMAT JSONCompact` | JSON, spots to within minutes (e.g. "2026-11-30 23:44:00", band 0..., tx/rx call and grid, distance km, snr) | Scraped from wsprnet every few minutes | "You are not allowed to use this service for any commercial or profit oriented use cases." ("accessable free of charge for everyone" is the condition for research use). Only `?query=` GET is passed through | yes (`*`) | **VERIFIED** (CORS, live rows) | **No-go** for an ad-supported site. (WSPR spots also arrive in PSK Reporter with `mode=WSPR`, so A1 already includes them) |
| A4 | wsprnet.org | `https://www.wsprnet.org/drupal/wsprnet/spots` and `/olddb` redirect (302) to a Drupal login/page; downloads page needs a login | HTML / CSV after login | n/a | No terms text reachable | n/a | **UNVERIFIED** | No-go (nothing keyless to call; use A1) |
| A5 | Reverse Beacon Network | `https://www.reversebeacon.net/` (web UI, jQuery tables); live data only by telnet servers (CW/RTTY skimmers); daily archives `https://data.reversebeacon.net/rbn_history/YYYYMMDD.zip` (listed on /raw_data/); a guessed `spots.php` answered `{"error":888}` | zip of CSV; telnet text | telnet live; zips daily | No license text found | n/a | **UNVERIFIED** (page and zip links exist; no live HTTP/JSON API found; telnet would need a socket server) | No-go for now (CW and RTTY skimmers only, and no keyless live feed) |
| A6 | WSJT-X | Software, not a data source: it uploads decodes to PSK Reporter and WSPRnet | n/a | n/a | n/a | n/a | n/a | n/a |

Band edges used by src/radio.js (Hz): 160 m 1.8-2.0 MHz, 80 m 3.5-4.0, 60 m 5.25-5.45, 40 m 7.0-7.3, 30 m 10.10-10.15, 20 m 14.0-14.35, 17 m 18.068-18.168, 15 m 21.0-21.45, 12 m 24.89-24.99, 10 m 28.0-29.7, 6 m 50-54. Paths shorter than 100 km are dropped (ground wave across town is not propagation), newest 1,500 shown, one line per sender and receiver pair.

## B. Ionosphere and space weather

| # | Source | URL / template | Format, size | Cadence | License | CORS | Status | Ads? |
|---|---|---|---|---|---|---|---|---|
| B1 | **NOAA SWPC GloTEC** (global TEC, plus hmF2 and NmF2) | index `https://services.swpc.noaa.gov/products/glotec/geojson_2d_urt.json` (510 KB, 4,465 frames); one frame `.../products/glotec/geojson_2d_urt/glotec_icao_20261130T232500Z.geojson` (2.5 MB, frames at hh:m5 every 10 min, newest was 23:25 at 23:49) | GeoJSON, 5,184 points (72 x 72, 5 deg lon x 2.5 deg lat, from -177.5/-88.75), properties `tec` (TECU, max seen 52.5), `anomaly`, `hmF2` (km), `NmF2` (el/m3), `quality_flag` | 10 min | NOAA / NWS: "may be used without charge for any lawful purpose" (not claimed as your own, no implied endorsement). Public domain | yes (`*`) | **VERIFIED** | **Go.** Via the Worker (route `iono`): 2.5 MB is cut to 55 KB (TEC, foF2, MUF in tenths). foF2 (MHz) = 8.98e-6 x sqrt(NmF2). MUF(3000 km) is estimated as foF2 x 1490 / (hmF2 + 176) (Shimazaki), so it is an estimate, not an ionosonde measurement (range seen: foF2 2.1-12.3 MHz) |
| B2 | **SWPC D-RAP** (D-region absorption) | `https://services.swpc.noaa.gov/text/drap_global_frequencies.txt` (42 KB text table, 90 x 90 cells, columns -178..178 every 4 deg, rows 89..-89 every 2 deg, value = highest frequency in MHz with 1 dB absorption). PNG frames in `/images/animations/d-rap/global/` | text | 1 min | same (NOAA) | yes (`*`) | **VERIFIED** (parsed in the browser). All 8,100 cells were 0.0 at 23:48 UTC (quiet sun), so only the "no absorption" state was seen on screen; the colored state is untested against a flare | **Go.** Read directly by the browser, no Worker |
| B3 | SWPC solar flux and Kp | `.../products/summary/10cm-flux.json` (`[{"flux":102,...}]`), `.../products/noaa-planetary-k-index.json` (`Kp` 3-hourly) | JSON | 1-3 h | NOAA | yes (`*`) | **VERIFIED** | **Go** (shown as SFI and Kp in the Ionosphere layer) |
| B4 | SWPC CTIPe TEC / US-TEC | `.../images/animations/ctipe/tec/latest.png`, `.../products/animations/ctipe-tec.json` | PNG | n/a | NOAA | yes | **VERIFIED but stale**: newest file 2026-04-01; US-TEC frozen at 2022-07-14 | Do not use (GloTEC replaces it) |
| B5 | GIRO / LGDC DIDBase (ionosonde foF2, MUF) | `https://giro.uml.edu/didbase/`, `https://lgdc.uml.edu/common/DIDB...` | text | 15 min | Rules of the Road: "released to public under CC BY-NC-SA 4.0" and "Data are not used or shared for commercial purpose" | restricted to giro.uml.edu | **VERIFIED** (terms page and station year list load) | **No-go** (NC) |

## C. Public receivers

| # | Source | URL | Format, size | License / terms | CORS | Status | Ads? |
|---|---|---|---|---|---|---|---|
| C1 | **SatNOGS Network stations** | `https://network.satnogs.org/api/stations/?format=json` (3.5 MB, 4,602 stations: 318 Online, 50 Testing, 4,234 Offline; fields `id name lat lng antenna[band] observations success_rate status last_seen`) | JSON | network.satnogs.org/about: "Creative Commons Atribution-Share Alike license." (CC BY-SA). Commercial use allowed with credit; the share-alike covers the data, not our code | no | **VERIFIED** | **Go with credit** ("SatNOGS, CC BY-SA 4.0"). Built (route `receivers`: 318 stations, 23 KB). Links to `network.satnogs.org/stations/<id>/` |
| C2 | SatNOGS DB | `https://db.satnogs.org/api/transmitters/?format=json&alive=true` (2.3 MB), `/api/tle/?format=json` (520 KB), `/api/satellites/` | JSON | same CC BY-SA | no | **VERIFIED** reachable | Go with credit; not used (satellites layer already uses CelesTrak) |
| C3 | **KiwiSDR public list** | `http://kiwisdr.com/public/` answers a captcha shell page ("rx.kiwisdr.com", JS handshake with `x-kiwi-auth`). The TDoA helper list `http://kiwisdr.com/tdoa/files/kiwi.gps.json` (118 KB, 438 receivers with host, port, lat, lon, users, name) loads and has CORS `*`, but is plain http | JSON | kiwisdr.com home page: "The content of these pages are not open source and may not be used elsewhere without permission." | yes (`*`) | **VERIFIED** reachable, **terms block it** | **No-go** until John Seamons (KiwiSDR) agrees in writing. Plain link-outs to http://rx.kiwisdr.com are fine |
| C4 | rx.linkfanel.net/kiwisdr_com.js | `http://rx.linkfanel.net/kiwisdr_com.js` (886 KB, "Automatically generated from http://kiwisdr.com/public/") | JS array | derived copy of C3, no license | n/a | **VERIFIED** | **No-go** (same restriction) |
| C5 | Receiverbook | `https://www.receiverbook.de/map` has 1,242 receivers inline (709 KiwiSDR, 434 OpenWebRX, 99 WebSDR) with `url` and coordinates; no JSON API (`/api/receivers`, `/receivers.json` all 404); only an Impressum page | HTML with inline JSON | no terms found | n/a | **VERIFIED** data, **UNVERIFIED** terms | **No-go** until the maintainer allows it (ask via the site; OpenWebRX project). Best future source because it merges all three kinds |
| C6 | WebSDR (websdr.org), sdr.hu, rx-tx.info | websdr.org main page is 400 bytes (a link page); sdr.hu says "The SDR.hu project has been finished"; rx-tx.info/table-sdr-points is an HTML table | HTML | none found | sdr.hu yes | **UNVERIFIED** | No-go (no list to call) |

## D. Broadcast station databases, coverage, terrain

| # | Source | URL | Result | License | Status | Ads? |
|---|---|---|---|---|---|---|
| D1 | **Radio-Browser.info** (internet radio streams, 53,616 stations, many with geo lat/long) | `https://all.api.radio-browser.info/json/stats`, `.../json/stations/search?has_geo_info=true&order=clickcount&reverse=true&limit=N` | JSON, CORS `*`, sample station record returned | api.radio-browser.info: "completely free and open source" and "You may use it in free and non free software." (their asks: pick a server by DNS lookup, set a User-Agent) | **VERIFIED** | **Go.** Streams, not RF coverage. Not built (not asked as a layer; good next step: "Internet radio" dots with a play link) |
| D2 | **FCC** FM/AM/TV (LMS, CDBS, FM Query) | `transition.fcc.gov/fcc-bin/fmq...`, `www.fcc.gov/media/radio/fm-query`, `enterpriseefiling.fcc.gov/dataentry/public/tv/lmsDatabase.html`, `data.fcc.gov/download/...` | All answered Akamai "Access Denied" 403 to curl. `opendata.fcc.gov` is reachable but a catalog search for FM stations returned 0 datasets. `geo.fcc.gov/api/census/area` works (unrelated) | US government data (public domain) | **UNVERIFIED** (data is free, access is bot-walled) | License go, access blocked. Would need a browser-grade download job (nightly, CI) to fetch the LMS dumps |
| D3 | Ofcom (UK FM/AM transmitter list) | `www.ofcom.org.uk/...radio-technical-parameters`, the xlsx | Cloudflare challenge 403 | Ofcom: not read | **UNVERIFIED** | Unknown |
| D4 | ACMA (Australia) | `www.acma.gov.au/radiocomms-licence-data` rejected by its WAF; a data.gov.au record "Australian Communication and Media Authority Data" points to an ArcGIS FeatureServer on `portal.data.nsw.gov.au` | `license_id: notspecified` | **UNVERIFIED** | Unknown |
| D5 | ISED Canada | `ised-isde.canada.ca/site/spectrum-management-system/en/spectrum-management-system-data` loads ("Download data for radio authorizations") | page only; files not fetched | **UNVERIFIED** | Probably Open Government Licence - Canada, confirm |
| D6 | FMLIST.org | `https://www.fmlist.org/` (login page; no API: `/fm_api.php` 404) | n/a | not read | **UNVERIFIED** | No-go (login, community data) |
| D7 | Open global FM transmitter list | none found. Idea: OpenStreetMap towers tagged `tower:type=communication` / `communication:radio=fm` (ODbL via Overpass), untested | n/a | ODbL | **UNVERIFIED** | Possible, untested |
| D8 | **AWS Terrain Tiles (Terrarium)** | `https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png` (z4: 84 KB, z6: 91 KB) | PNG, height in m = R x 256 + G + B / 256 - 32768, CORS `*`, no key | registry.opendata.aws: license is the Tilezen attribution page; required text includes "United States 3DEP ... and global GMTED2010 and SRTM terrain data courtesy of the U.S. Geological Survey", "Europe ... Copernicus data", "Australia ... Geoscience Australia", etc. | **VERIFIED** | **Go with the attribution list.** Use z8-z10 tiles in the browser for path-loss profiles |
| D9 | Copernicus GLO-30 on AWS | `https://copernicus-dem-30m.s3.amazonaws.com/Copernicus_DSM_COG_10_N34_00_W119_00_DEM/...tif` (42.7 MB per 1 degree tile, cloud-optimized GeoTIFF) | GeoTIFF, 200 OK | registry: "available on a free basis for the general public" under the Copernicus DEM licence; credit "Contains modified Copernicus data" | **VERIFIED** reachable | Go with credit; too heavy for a browser, only for a server-side job |

A path-loss layer (FM/TV coverage) needs a transmitter table (power, antenna height, frequency, pattern) first, and D2-D6 are not reachable. So no coverage layer was built; D8 is ready when one of D2/D5/D7 is.

## E. Tropospheric ducting from weather-model refractivity

**Formulas (ITU-R P.453):**

```
e   = RH/100 * 6.1121 * exp(17.502 * Tc / (240.97 + Tc))        hPa (Buck), Tc in deg C, RH in %
N   = 77.6 / T * (P + 4810 * e / T)                              N-units, T in kelvin, P and e in hPa
dN/dh between two levels, per km of height (HGT in gpm / 1000)
modified refractivity M = N + 157 * h(km), so  dM/dh < 0  <=>  dN/dh < -157 N/km
 dN/dh >  -40  (standard atmosphere is -39)   normal
 dN/dh <= -79                                 super-refraction (signals bend about twice as far as normal)
 dN/dh <= -157                                trapping: a duct
 dN/dh >   0                                  sub-refraction
```

**Grid needed from the GFS:** 0.25 degree (thinned to 0.5), at 2 m and the pressure levels 1000, 975, 950, 925, 900 and 850 hPa: `TMP`, `RH`, `HGT` at each level, plus `PRES:surface` and `HGT:surface` (a level whose pressure is above the surface pressure is under ground and is skipped). That is 22 GRIB2 messages, about 19 MB per forecast hour, found in the `.idx` of `noaa-gfs-bdp-pds` (all of them present: checked in `gfs.t18z.pgrb2.0p25.f000.idx`). The existing GFS pipeline only downloads 2 m fields, so this needs its own job.

**Built (VERIFIED end to end):** `pipeline/radio/build-duct.mjs` (reads `pipeline/lib` without changing it): for each cell it builds the profile (2 m, then each valid level at least 80 m higher than the one before), takes the strongest -dN/dh, and writes a gray PNG, one byte = 2 N/km, 720 x 361, lon -180..180. `node pipeline/radio/build-duct.mjs --hours 0-48/6` took 13 s, 125 KB per frame, 1.1 MB for 9 frames. Check against known climatology: the strongest ducts fall on the Gulf of California / Baja, the Mediterranean and Red Sea, Persian Gulf, Angola-Namibia coast, Peru-Chile coast, Western Australia and the Indian Ocean, and the Gulf of Mexico: all well known duct areas. Run 2026113018 f000: 5,784 cells trapping (2.2 %), 69,987 super-refractive (27 %) of 259,920.

Limits to say out loud: GFS levels are 25 hPa apart (about 200-250 m), so thin ducts and evaporation ducts (the lowest 10-40 m over warm sea) are not resolved, and the gradient across the 2 m to first level step can exaggerate over land at night. It shows where ducting is likely, not that a specific path will open.

## F. Wiring (nothing here was done: worker.js, index.html, core.js and the CSS were not touched)

1. `public/js/core.js`: add the category, for example `["space", "Space"], ["radio", "Radio"],` in the `CATS` list (one line: `["radio", "Radio"]`). A tab only shows when a registered layer has that category.
2. `public/index.html`: `<script src="/js/layers/radio.js"></script>` after the other layer scripts.
3. `src/worker.js`: `import { radio } from "./radio.js";` and in the switch `case "/api/radio/spots": case "/api/radio/iono": case "/api/radio/receivers": return radio(url, env, ctx);` (the functions cache themselves; do not wrap them in `cached`). Optional variable `RADIO_CONTACT` (an e-mail address) so PSK Reporter can contact us.
4. Ducting data: serve `/data/radio/duct/` (the layer reads `/data/radio/duct/latest.json` and the PNGs under the `base` it names). Either `node pipeline/radio/build-duct.mjs --out public/data/radio/duct` and deploy (1.1 MB), or run it on the schedule of the GFS job (04:40, 10:40, 16:40, 22:40 UTC) and upload to the same R2 bucket under `radio/duct/`, adding a route prefix next to `/data/gfs/`.
5. Credits for /sources: PSK Reporter (spots), NOAA SWPC and NOAA GFS (public domain), SatNOGS (CC BY-SA 4.0). The layers add these to the map's credit line themselves.
6. Before ads: ask PSK Reporter for written permission (A1/A2).

Local test pieces: `node pipeline/radio/dev-server.mjs 8961` serves the three routes and the duct data with CORS so the page on :8960 can use them through a one-line fetch shim.

## G. Go / no-go for an ad-supported site

| Source | Go? | Why |
|---|---|---|
| PSK Reporter HTTP and MQTT | Conditional | No stated commercial ban, but no license either; rate limits seen; ask in writing before ads |
| NOAA SWPC (GloTEC, D-RAP, SFI, Kp), NOAA GFS | Go | Public domain |
| SatNOGS Network and DB | Go | CC BY-SA 4.0, credit |
| Radio-Browser.info | Go | "free and non free software" |
| AWS Terrain Tiles, Copernicus GLO-30 | Go | Attribution |
| wspr.live | No | "not allowed ... commercial or profit oriented" |
| GIRO / LGDC ionosondes | No | CC BY-NC-SA |
| KiwiSDR list, rx.linkfanel.net copy, Receiverbook | No | "may not be used elsewhere without permission" / no terms |
| FCC, Ofcom, ACMA, ISED, FMLIST | Not reachable | Bot walls or login; US FCC data itself is public domain |
| Reverse Beacon Network, wsprnet.org | Not reachable | Telnet only / login |
