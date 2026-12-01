# Earthdar: free official data for English-speaking countries (research and build, 2026-11-30)

Method: every URL was called on 2026-11-30 / 2026-12-01 with `fetch` / `curl` and the header `Origin: https://earthdar.com`. VERIFIED = real data came back and I loaded it in the map (layer id given where built). UNVERIFIED = no answer, key or login needed, blocked, or read only from documentation. CORS "yes" = `Access-Control-Allow-Origin` present (`*`, or it echoes the Origin); "no" = go through the Worker (`src/regions.js`, route `/api/region/<name>`).

Ad-use verdict: **OK** = the licence text I read allows commercial use with attribution. **CONFIRM** = I could not read the licence text or it carries a condition; get it in writing before ads. **NO** = commercial use refused.

Layers built (17): `ca-alerts`, `uk-floods`, `uk-quakes`, `uk-warnings`, `ie-warnings`, `au-fires`, `au-quakes`, `nz-quakes`, `nz-volcano`, `nz-alerts`, `sg-rain`, `sg-air`, `hk-rain`, `in-alerts`, `glofas`, `af-fires`, `af-alerts`.

Findings that change plans:
- **Hong Kong Observatory website readme says**: "the use of the Materials for commercial purposes is strictly prohibited" without prior written authorisation (mailbox@hko.gov.hk). The open-data API sits under DATA.GOV.HK terms, which I could not read (JS page). `hk-rain` is CONFIRM before ads.
- **WA DFES warnings are CC BY-ND 4.0** (no derivatives, data.wa.gov.au catalogue): show the text unaltered (the layer does); do not remix.
- **Met Éireann**: CC BY 4.0 "with an additional requirement that the material content of the warnings not be altered and the warnings be kept up to date" (data.gov.ie). The layer shows headline and description as published, refreshed every 5 minutes.
- **BGS and Met Office**: pages say only "© UKRI" / "(c) Crown copyright"; BGS says OGL applies to much of its data with the line "Contains British Geological Survey materials © UKRI". The earthquake feed has no stated licence: CONFIRM.
- **Singapore data.gov.sg**: the licence page returned 403 to scripts; search summaries say worldwide, perpetual, royalty-free, attribution notice plus link required (Singapore Open Data Licence v1.0). API without a key is rate limited (I got HTTP 429 after ~6 calls in 1 second from one IP); the Worker or a free key fixes that. CONFIRM the wording.
- Not usable: Australian BoM (no scraping), India IMD (HTTP 401 "needs to be whitelisted"), PHIVOLCS / Thailand style sites with broken certificate chains, Nigeria NiMet (JS bot wall), Pakistan PMD (503), Fiji Met (no DNS).
- A **free Alert Hub mirror** (`cap-sources.s3.amazonaws.com/<agency>/rss.xml`) exists for about 70 English-language agencies, but most feeds hold only 2015-2018 test alerts; live ones when I looked: India IMD (Sep 2026), NiMet (Nov 2026), PMD (Nov 2026), TMA Tanzania (Nov 2026), Botswana (Oct 2026). Nothing was active, so `af-alerts` shows 0 today (this is correct, not a bug).

---

## USA

Already in the app (NWS alerts, NOAA MRMS radar, USGS quakes, EONET, NIFC). Extra verified feeds, not built: USGS water `https://waterservices.usgs.gov/nwis/iv/?format=json&bBox=...&parameterCd=00060` (PD, CORS yes), NOAA CO-OPS tides (PD, yes), NDBC buoys (PD, no), NHC `CurrentStorms.json` (PD, no). See hazard-and-other-sources.md.

## Canada

| Data | URL template | Licence quote | Ads | CORS | Status |
|---|---|---|---|---|---|
| Weather alerts (polygons) | `https://api.weather.gc.ca/collections/weather-alerts/items?f=json&limit=1000` (667 KB, 108 items today) | ECCC: "a worldwide, royalty-free, perpetual, non-exclusive licence to use the Information, including for commercial purposes", with attribution | OK | yes | VERIFIED, built `ca-alerts` |
| Radar, hydrometric, SWOB | `https://geo.weather.gc.ca/geomet` (radar already in hdradar.js), `https://api.weather.gc.ca/collections/hydrometric-realtime/items`, `.../swob-realtime/items` | same ECCC licence | OK | yes | VERIFIED (not built: hydrometric is a time series per station) |
| Fire hotspots | `https://cwfis.cfs.nrcan.gc.ca/geoserver/public/ows?service=WFS&version=2.0.0&request=GetFeature&typeName=public:hotspots_last24hrs&outputFormat=application/json&srsName=EPSG:4326` | Open Government Licence Canada | OK | yes | VERIFIED data (winter: sparse, includes US points) |
| Earthquakes Canada | `https://www.earthquakescanada.nrcan.gc.ca/...` | n/a | n/a | no | BLOCKED (security-check page 403); use EMSC/USGS |

## United Kingdom

| Data | URL template | Licence quote | Ads | CORS | Status |
|---|---|---|---|---|---|
| EA flood alerts and warnings | `https://environment.data.gov.uk/flood-monitoring/id/floods` (34 items; `severityLevel` 1 severe, 2 warning, 3 alert, 4 no longer in force); area centre `.../id/floodAreas/{id}` gives `lat`,`long` | feed meta: OGL v3 `http://www.nationalarchives.gov.uk/doc/open-government-licence/version/3/`; EA asks: "This uses Environment Agency flood and river level data from the real-time data API (Beta)" | OK | yes | VERIFIED, built `uk-floods`. Do not use `.../floodAreas/{id}/polygon` for a live layer: 800 KB each |
| EA river levels | stations `.../id/stations?parameter=level&_limit=5000` (3.5 MB, 11 s), latest readings `.../data/readings?latest&parameter=level&_limit=5000` (1.3 MB, 1 s), per-station normal range needs one more call each (`.../stations/{id}/stageScale`) | OGL v3 | OK | yes | VERIFIED but NOT BUILT: without the typical range a level number means nothing; needs a nightly Worker job joining the three |
| BGS earthquakes | `https://www.earthquakes.bgs.ac.uk/feeds/MhSeismology.xml` (GeoRSS, ~36 events, CORS `*`) | no licence on the feed; BGS general: OGL with "Contains British Geological Survey materials © UKRI [year]" | CONFIRM | yes | VERIFIED, built `uk-quakes` |
| Met Office warnings | `https://www.metoffice.gov.uk/public/data/PWSCache/WarningsRSS/Region/UK` (RSS: title, text, no geometry; 12 items) | "(c) Crown copyright" in the feed | CONFIRM | no | VERIFIED, built `uk-warnings` through Worker; drawn at region centres (honest: approximate) |
| Met Office DataHub (radar, forecasts) | `https://www.metoffice.gov.uk/services/data/met-office-weather-datahub` | free key, limited free tier | CONFIRM | n/a | UNVERIFIED (key). UK radar is in OPERA via LibreWXR already |
| Carbon intensity | `https://api.carbonintensity.org.uk/regional` | CC BY 4.0 | OK | yes | VERIFIED (not built) |
| DEFRA air quality (UK-AIR SOS) | `https://uk-air.defra.gov.uk/sos-ukair/api/v1/stations` (CORS echoes `https://earthdar.com` only) | OGL (not read) | CONFIRM | origin-locked | VERIFIED stations; needs time series calls per station: not built |
| SEPA Scotland, NRW Wales, DfI NI rivers | not tried | n/a | n/a | n/a | UNVERIFIED |
| Tides (UKHO Admiralty) | Discovery API, personal key, free tier restricted | restricts commercial use | NO | n/a | UNVERIFIED |

## Ireland

| Data | URL template | Licence quote | Ads | CORS | Status |
|---|---|---|---|---|---|
| Met Éireann warnings | `https://www.met.ie/Open_Data/json/warning_IRELAND.json` (JSON list: level, type, headline, description, `regions: ["EI04", ...]`, no geometry) | data.gov.ie: "same as CC BY 4.0, but with an additional requirement that the material content of the warnings not be altered and the warnings be kept up to date" | OK (unaltered) | yes | VERIFIED, built `ie-warnings` (counties named in the headline, drawn at county centres) |
| Met Éireann observations | `https://prodapi.metweb.ie/observations/dublin/today` | CC BY 4.0 (met.ie open data page: "Copyright Met Éireann, Source met.ie") | OK | yes | VERIFIED (not built) |
| OPW river levels | `https://waterlevel.ie/geojson/latest/` (743 KB, no CORS) | OPW CC BY 4.0 (not re-read) | CONFIRM | no | VERIFIED data, not built (same normal-range problem as UK) |
| Met Éireann radar | `https://www.met.ie/api/radar` | n/a | n/a | n/a | 404; Ireland is inside OPERA/LibreWXR |

## Australia

| Data | URL template | Licence | Ads | CORS | Status |
|---|---|---|---|---|---|
| NSW RFS major incidents | `https://www.rfs.nsw.gov.au/feeds/majorIncidents.json` (GeometryCollection: point + polygons; fields in `description` HTML) | data.nsw.gov.au catalogue: "Creative Commons Attribution" (NSW Rural Fire Service Current Incidents Feed) | OK, credit "NSW Rural Fire Service" | yes | VERIFIED, built in `au-fires` |
| Victoria emergency events | `https://emergency.vic.gov.au/public/events-geojson.json` (97 KB; fires, floods, warnings; `category1`, `cap.event`) | Victorian government open data is CC BY 4.0, but I did not find this dataset's own licence line | CONFIRM | yes | VERIFIED, built in `au-fires` |
| WA EmergencyWA warnings | `https://api.emergency.wa.gov.au/v1/warnings` (`warnings[].geo-source.features`, `warning-type`) | DFES-070/068 warning points and areas: "Creative Commons Attribution No Derivatives 4.0" | OK if unaltered | yes | VERIFIED, built in `au-fires` |
| Queensland bushfire warnings | `https://publiccontent-gis-psba-qld-gov-au.s3.amazonaws.com/content/Feeds/BushfireCurrentIncidents/bushfireAlert.json` (EPSG:3857 points) | data.qld.gov.au: "Creative Commons Attribution 4.0" (QFD current bushfire incidents) | OK | no | VERIFIED, built via Worker `au-qld` |
| South Australia CFS | `https://data.eso.sa.gov.au/prod/cfs/criimson/cfs_current_incidents.json` | n/a | n/a | yes | "File currently unavailable" at the time: UNVERIFIED |
| Tasmania TFS | `https://alert.tas.gov.au/` | n/a | n/a | n/a | UNVERIFIED (no JSON route found) |
| Geoscience Australia quakes | WFS `https://earthquakes.ga.gov.au/geoserver/earthquakes/wfs?service=WFS&version=2.0.0&request=GetFeature&typeName=earthquakes:earthquakes_seven_days&outputFormat=application/json&srsName=EPSG:4326&propertyName=...&cql_filter=located_in_australia='Y'` | ga.gov.au/copyright: "licensed under the Creative Commons Attribution 4.0 International Licence", credit "© Commonwealth of Australia (Geoscience Australia)" | OK | yes (echoes Origin) | VERIFIED, built `au-quakes` (5 Australian events/7 days, 58 worldwide) |
| BoM radar, warnings, tides, water | `bom.gov.au` | "does not support web scraping" | NO | no | BLOCKED |
| NSW/VIC/QLD air quality | NSW `data.airquality.nsw.gov.au` (POST), EPA Victoria key | n/a | n/a | n/a | UNVERIFIED |

## New Zealand

| Data | URL template | Licence quote | Ads | CORS | Status |
|---|---|---|---|---|---|
| GeoNet quakes | `https://api.geonet.org.nz/quake?MMI=-1..8` (max 100) | "licensed under CC BY 3.0 NZ" | OK | yes | VERIFIED, built `nz-quakes` |
| GeoNet volcanic alert levels | `https://api.geonet.org.nz/volcano/val` (12 volcanoes, 2 above level 0 today) | same | OK | yes | VERIFIED, built `nz-volcano` |
| MetService CAP | RSS `https://alerts.metservice.com/cap/rss`, each alert `https://alerts.metservice.com/cap/alert?id=...` (CAP XML with polygon) | feed copyright: "Licensed under Creative Commons BY 4.0" | OK | origin-locked (`http://about.metservice.com`) | VERIFIED, built `nz-alerts` through Worker |
| NEMA / Civil Defence alerts | `https://alerthub.civildefence.govt.nz/rss/pwp/all` | n/a | n/a | n/a | 404 |
| MetService forecast API | `https://api.metservice.com/` | commercial | NO | n/a | gated |
| Regional council rivers | Greater Wellington Hilltop `https://hilltop.gw.govt.nz/Data.hts?Service=Hilltop&Request=SiteList` (CORS `*`, thousands of sites) | council licence not read | CONFIRM | yes | VERIFIED reachable, not built |
| LINZ tides, LAWA air, FENZ incidents | keys / no public JSON found | n/a | n/a | n/a | UNVERIFIED |

## Singapore, Hong Kong, Malaysia

| Data | URL template | Licence | Ads | CORS | Status |
|---|---|---|---|---|---|
| NEA rainfall gauges | `https://api-open.data.gov.sg/v2/real-time/api/rainfall` (88 stations, 5 minute totals) | Singapore Open Data Licence v1.0 (page 403; summary: worldwide, perpetual, royalty-free; acknowledge source and link the licence) | CONFIRM | yes | VERIFIED, built `sg-rain` |
| NEA 2-hour forecast | `.../two-hr-forecast` (47 areas) | same | CONFIRM | yes | VERIFIED, in `sg-rain` |
| NEA PSI / PM2.5 | `.../psi`, `.../pm25` (5 regions) | same | CONFIRM | yes | VERIFIED, built `sg-air` |
| NEA UV, air temperature | `.../uv`, `.../air-temperature` | same | CONFIRM | yes | VERIFIED (air-temperature gave HTTP 429 under burst) |
| MSS radar images, lightning, flood alerts | `weather.gov.sg/files/rainarea/...` 403; `.../lightning`, `.../flood-alerts` 404 | n/a | n/a | no | BLOCKED / not found |
| HKO rainfall nowcast | `https://data.weather.gov.hk/weatherAPI/hko_data/F3/Gridded_rainfall_nowcast_tc.csv` (2.7 MB, 4 steps of 14,641 cells at 0.01 deg; the `_en.csv` name is 404, the Chinese-header `_tc` file works) | HKO site readme: commercial use "strictly prohibited" without written authorisation; open-data API terms (DATA.GOV.HK) not read | CONFIRM / maybe NO | no | VERIFIED, built `hk-rain` through Worker (slow upstream 3-17 s) |
| HKO current weather, warnings, quakes | `weather.php?dataType=rhrread`, `warnsum`, `earthquake.php?dataType=qem`, `opendata.php?dataType=LHL` | same | CONFIRM | yes | VERIFIED (not built; rainfall by district name only) |
| HK EPD AQHI | `aqhi.gov.hk/epd/ddata/html/out/aqhi_Eng.xml` | n/a | n/a | origin-locked | 404 |
| Malaysia data.gov.my | `https://api.data.gov.my/weather/warning`, `/weather/forecast` (Malay text, no coordinates) | developer.data.gov.my CC BY 4.0 (not re-read) | CONFIRM | yes | VERIFIED, not built (no geometry) |
| MET Malaysia API | `https://api.met.gov.my/v2.1/data` | token | n/a | yes | 401 needs token |

## India, Pakistan, Bangladesh, Sri Lanka, Nepal

| Data | URL template | Licence | Ads | CORS | Status |
|---|---|---|---|---|---|
| NDMA SACHET CAP alerts | RSS `https://sachet.ndma.gov.in/cap_public_website/rss/rss_india.xml` (100 items); alert `.../FetchXMLFile?identifier={guid}`; polygon `.../FetchPolygonXMLFile?identifier={guid}` (district outline, 100s of points) | feed: `<copyright>public domain</copyright>` (India GODL not read) | CONFIRM | no | VERIFIED, built `in-alerts` through Worker (thins polygons to 80 points) |
| IMD warnings | `https://mausam.imd.gov.in/api/warnings_district_api.php` | n/a | n/a | locked | HTTP 401 "IP ... needs to be whitelisted" |
| NCS earthquakes | `riseq.seismo.gov.in` | n/a | n/a | no | no JSON route found; `seismo.gov.in` TLS renegotiation error; use EMSC |
| CWC flood forecasts | `ffs.india-water.gov.in` | n/a | n/a | n/a | connection timeout |
| CPCB air quality | `app.cpcbccr.com` | n/a | n/a | n/a | 404 / needs data.gov.in key |
| Pakistan PMD, NDMA | `pmd.gov.pk` | n/a | n/a | n/a | 503; Alert Hub mirror has PMD alerts (Nov 2026) |
| Bangladesh BMD, FFWC, BWDB | `ffwc.gov.bd` | n/a | n/a | n/a | site is a single-page app, no JSON found (8 s) |
| Sri Lanka DMC, Nepal DHM | `dhm.gov.np`, hydrology API path 404 | n/a | n/a | n/a | UNVERIFIED |
| Global flood alerts (covers all five) | GloFAS WMS `https://ows.globalfloods.eu/glofas-ows/ows.py?service=WMS&version=1.3.0&request=GetMap&layers=reportingPoints&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true&time=YYYY-MM-DD` (time is required; use yesterday) | Copernicus free, full and open; credit "Contains modified Copernicus Emergency Management Service information" | OK | yes | VERIFIED, built `glofas` |

## Philippines

| Data | URL | Status |
|---|---|---|
| PAGASA | `bagong.pagasa.dost.gov.ph` loads (1.8 MB page), no JSON/tile route found; radar/timeline per LibreWXR README (public domain, RA 8293) not reached | UNVERIFIED; radar already inside LibreWXR |
| PHIVOLCS quakes and volcano levels | `earthquake.phivolcs.dost.gov.ph` fails certificate validation (incomplete chain), HTML only | BLOCKED; use EMSC quakes |
| NDRRMC CAP | Alert Hub `ph-ndrrmc-en` feed (empty) | no live alerts |

## Africa and Caribbean/Pacific

| Country | What exists | Status |
|---|---|---|
| South Africa SAWS | `weathersa.co.za` single-page app, `saws.co.za` connection reset; Alert Hub `za-saws-en`, `za-ndmc-en` empty | UNVERIFIED; `glofas`, `af-fires` cover it |
| Nigeria, Kenya, Ghana, Uganda, Tanzania, Zambia, Zimbabwe, Botswana, Namibia | NiMet behind JS bot wall (307 sucuri); Alert Hub feeds `ng-nimet-en` (9 Nov), `tz-tma-en` (16 Nov), `bw-met-en` (13 Oct), `ke-kmd-en` (Aug 2025), `zm-zmd-en`, `gh-gmet-en`, `ug-unma-en`, `zw-msd-en`: individual CAP XML files have CORS `*` | alerts built as `af-alerts` (shows only unexpired alerts); nothing active today |
| Fires, all of Africa | FIRMS public CSV `https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv` (6.4 MB) + `noaa-21-viirs-c2/csv/J2_VIIRS_C2_Global_24h.csv`; NASA open data, credit "NASA FIRMS" | VERIFIED, built `af-fires` (Africa 33,111 hotspots today; regions africa, southasia, oceania, seasia, caribbean) |
| Jamaica | `metservice.gov.jm` (HTML only); Alert Hub `jm-odpem-en` empty | UNVERIFIED |
| Trinidad and Tobago, Barbados, Bahamas, Caribbean | Alert Hub `tt-ttms-en`, `bb-cimh-en`, `bs-meteo-en` empty; NHC/NOAA covers storms (see hazards research) | UNVERIFIED |
| Fiji, Papua New Guinea, Pacific | `fijimet.gov.fj` no DNS; `pngmet.gov.pg` HTML map only; PTWC Atom `https://www.tsunami.gov/events/xml/PHEBAtom.xml` (NOAA PD, no CORS, quiet) | UNVERIFIED; GloFAS covers rivers, FIRMS covers fires |
| Tsunami, volcanoes | PTWC Atom above; GeoNet VAL built; USGS HANS in hazards research | PTWC not built (no events) |

## What to do next
1. Ask the agencies marked CONFIRM (BGS, Met Office, HKO, data.gov.sg, Vic EMV) for written terms before ads; HKO is the one that may say no.
2. River levels (UK EA, Irish OPW, NZ councils) need a cron job that joins stations, latest readings and normal ranges into one small JSON in R2/KV; then a points layer is easy.
3. A free data.gov.sg API key removes the Singapore rate limit (set it in the Worker, not in the browser).
