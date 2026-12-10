# Earthdar: United States and Canada, map-type coverage and gaps (research, 2026-12-10)

Scope: every map/data type in the main categories for the US and Canada, free keyless sources, and what Earthdar lacks. Read first: `audit/catalog-summary.md` (2026-12-10), `english-countries-sources.md`, `transit-feeds-americas.md`, `lightning-sources.md`, `niche-hazards.md`, `hazard-and-other-sources.md` (headings), plus a grep of `public/js/layers/*.js` and `src/*.js` for what is actually wired.

Verification method: one real request per source with `Mozilla/5.0 (compatible; site-check/1.0)` on 2026-12-10 (~17:00 UTC). "V" = verified keyless today (HTTP status, content type, size, what came back). Items I did not reach or that failed are marked UNVERIFIED. No keys, accounts or sign-ups used.

Legend for Earthdar status: EXISTS (layer id), PARTIAL (exists but narrow or lacks a part), MISSING. Effort: S (feed or tile source into an existing pattern, under a day), M (new layer UI or a pipeline), L (new engine or heavy data).

## 0. Findings that change the plan (new or corrected)

1. **NOAA `mapservices.weather.noaa.gov` is a keyless goldmine not yet used for most of its content** (the app only uses `eventdriven/.../riv_gauges`). Verified today (all HTTP 200, ArcGIS REST, NOAA public domain): `raster/.../air_quality/ndgd_*` (PM2.5, ozone, smoke, dust forecasts), `obs/mrms_qpe`, `obs/rfc_qpe`, `obs/NWM_Land_Analysis`, `obs/usnic_ims_snow_ice_1km`, `snow/NOHRSC_Snow_Analysis`, `precip/rfc_gridded_ffg`, `outlooks/winter_weather_outlook`, `climate/cpc_*`, vector `outlooks/wpc_wssi`, `outlooks/cpc_6_10_day_outlk`, `cpc_8_14_day_outlk`, `cpc_drought_outlk`, `spc_mesoscale_discussion`, `long_range_flood_outlook`, `sig_riv_fld_outlk`, `obs/nws_local_storm_reports` (count 112 live), `obs/NWM_Stream_Analysis`, `obs/usnic_greatlakes_ice_chart`, `obs/asip_ice_chart`, `hazards/cpc_weather_hazards`, `tropical/.../NHC_tropical_weather` (cone, wind radii, arrival times, surge inundation, 7-day outlook).
2. **ECCC GeoMet WMS works for Canada model and lightning tiles** (V: `Lightning_2.5km_Density` 334 B PNG, `HRDPS.CONTINENTAL_TT` 88.9 KB PNG, `RAQDPS.SFC_PM2.5` 5.3 KB PNG). GetCapabilities and some guessed layer names time out or error (`UV_INDEX`, `GDPS.ETA_UVI`, `ANALYSIS_SNODEPTH` are NOT valid names), so layer names must be taken from the ECCC docs, not guessed. `api.weather.gc.ca/collections` lists 46 collections; ones not yet used: `aqhi-forecasts-realtime`, `hurricanes-*` (empty now), `thunderstorm_outlook` (empty now), `coastal-flooding-risk-index` (empty now), `marineweather-realtime`, `swob-marine-stations`, `citypageweather-realtime`, `climate-*`, `ltce-*`.
3. **Lightning**: code exists (`public/js/layers/lightning.js`, `src/lightning.js`, `pipeline/lightning/`) but the catalog has NO lightning layer entry (only the word in the `cape` keywords). It is built-but-not-exposed or unfinished; check before building anything new.
4. **Amtrak + VIA Rail + Brightline are already live** under the `transit` layer (feed id `amtraker`), not under `trains` (the `trains` layer is Finland/Nordics only). Catalog also has transit feeds for Toronto TTC, Calgary, Edmonton, Hamilton, Victoria BC, King County, Community Transit, Milwaukee, Austin and St. Louis. About 20 further US/Canada feeds were already verified keyless in `transit-feeds-americas.md` but are not in `src/transit-feeds.js` (see gap 4).
5. Earthquakes Canada (NRCan) still unusable: `/api/earthquakes/latest/7d.json` is a 404 HTML page; the old doc said 403 security check. USGS global feed (already in `quakes`) covers Canada at M2.5+.
6. CWFIS (Canada fire WFS) returned 502 Bad Gateway today for `firedanger_current` and `activefires_current` (host was fine in earlier research). Treat as flaky, cache server-side.

## 1. Coverage matrix

Columns: Category | Map type | Best source (URL) | Format | Key? | Update rate | License/ads | Earthdar status | Effort | Notes. All NOAA/NWS items: "The information on National Weather Service (NWS) Web pages are in the public domain, unless specifically noted otherwise, and may be used without charge for any lawful purpose" (https://www.weather.gov/disclaimer, read today). ECCC items: "a worldwide, royalty-free, perpetual, non-exclusive licence to use the Information, including for commercial purposes" (quoted in `english-countries-sources.md`, from ECCC open data terms).

### WEATHER

| Category | Map type | Best source (URL) | Format | Key? | Update | License / ads | Earthdar status | Effort | Notes |
|---|---|---|---|---|---|---|---|---|---|
| Weather | Radar mosaic US | NOAA MRMS (existing) | tiles | no | 2 min | NOAA PD, ads ok | EXISTS `radar`, `hdradar` | - | |
| Weather | Radar mosaic Canada | ECCC GeoMet radar (existing) | WMS | no | 6 min | ECCC OGL-style, ads ok | EXISTS `hdradar` | - | |
| Weather | Satellite visible/IR (GOES) | NASA GIBS (existing) | WMTS | no | 10 min | NASA open | EXISTS `satellite`, `infrared` | - | |
| Weather | Warnings US | `https://api.weather.gov/alerts/active` | GeoJSON | no | 1 min | NOAA PD | EXISTS `alerts`, `storm-warn` | - | |
| Weather | Warnings Canada | `https://api.weather.gc.ca/collections/weather-alerts/items?f=json` | GeoJSON | no | 5 min | ECCC ok | EXISTS `ca-alerts` | - | |
| Weather | Severe outlook US (SPC) | SPC (existing) | GeoJSON | no | hours | NOAA PD | EXISTS `spc` | - | |
| Weather | SPC mesoscale discussions + watches | `https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/spc_mesoscale_discussion/MapServer` (V 200 JSON) | ArcGIS vector | no | event | NOAA PD | MISSING | S | Same service family has `SPC_wx_outlks` (also fire outlooks) |
| Weather | Thunderstorm outlook Canada | `https://api.weather.gc.ca/collections/thunderstorm_outlook/items?f=json` (V 200, 0 features, winter) | GeoJSON | no | 6 h | ECCC ok | MISSING | S | Empty off-season; build with empty state |
| Weather | Observations / stations | existing (SWOB + METAR) | JSON | no | 10-60 min | PD/ECCC | EXISTS `stations` | - | US METAR via aviationweather.gov; NWS `https://api.weather.gov/stations/KDEN/observations/latest` V 200 4 KB is per-station only |
| Weather | Global forecast maps (wind, temp, rain, ...) | existing GFS pipeline | tiles | no | 6 h | NOAA PD | EXISTS (22 layers) | - | |
| Weather | High-res model, Canada (HRDPS 2.5 km) | `https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetMap&layers=HRDPS.CONTINENTAL_TT&crs=EPSG:3857&...` (V 200 image/png 88.9 KB) | WMS time | no | hourly runs | ECCC ok | MISSING | S | Also `HRDPS.CONTINENTAL_PR/WSPD/...` (names to be taken from ECCC docs); biggest quality win for Canada |
| Weather | High-res model, US (HRRR/NBM 3 km) | NOAA NDFD `https://mapservices.weather.noaa.gov/raster/rest/services/NDFD/NDFD_temp/MapServer` (V listed); HRRR GRIB2 on AWS `noaa-hrrr-bdp-pds` | ArcGIS / GRIB2 | no | hourly | NOAA PD | MISSING | S (NDFD temp) / L (HRRR pipeline) | NDFD only temperature as a service; HRRR needs pipeline like `pipeline/lib/gfs-core.mjs` |
| Weather | Lightning | GOES GLM decoded by us (`pipeline/lightning`), ECCC `Lightning_2.5km_Density` WMS (V 200 PNG 334 B) | tiles / pipeline | no | 20 s / 10 min | NOAA PD, ECCC ok | PARTIAL: code exists, no catalog entry | S | See finding 3; nowCOAST lightning is Vaisala-derived, avoid |
| Weather | UV index | US: EPA Envirofacts `https://data.epa.gov/efservice/getEnvirofactsUVHOURLY/ZIP/90210/JSON` (V 200 JSON 968 B, hourly by ZIP) | JSON point | no | hourly | US gov data; license line not re-read (UNVERIFIED) | MISSING | M | Point-only, no gridded map. Canada: no keyless UV layer found (GeoMet names guessed failed); ECCC `citypageweather-realtime` has UV per city. UNVERIFIED for a map |
| Weather | Snow cover (satellite) | existing | tiles | no | daily | NASA | EXISTS `snow` | - | |
| Weather | Snow depth / SWE analysis (observed) | `https://mapservices.weather.noaa.gov/raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer/export?...` (V 200 image/png 886 B) | ArcGIS raster | no | daily | NOAA PD | MISSING | S | Also `obs/usnic_ims_snow_ice_1km/ImageServer` (V 200 JSON), 1 km snow and ice |
| Weather | Winter storm severity (WSSI) | `https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/wpc_wssi/MapServer` (V 200 JSON 13 KB) and `wpc_wssi_p`; raster `outlooks/winter_weather_outlook` | ArcGIS | no | 6 h | NOAA PD | MISSING | S | Great winter traffic page |
| Weather | Precipitation accumulation observed (QPE) | `https://mapservices.weather.noaa.gov/raster/rest/services/obs/mrms_qpe` (V in folder listing), `obs/rfc_qpe` | ArcGIS ImageServer time | no | hourly | NOAA PD | MISSING | S | `satrain` is global IMERG only; this gives 1/6/24/72 h US totals |
| Weather | Flash flood guidance | `.../raster/rest/services/precip/rfc_gridded_ffg` (V listed) | ArcGIS | no | 6 h | NOAA PD | MISSING | S | |
| Weather | Road weather / road conditions | BC: `https://api.open511.gov.bc.ca/events?format=json` (V 200 JSON 2.9 KB, DriveBC); Ontario `https://511on.ca/api/v2/get/event` and Alberta `https://511.alberta.ca/api/v2/get/event` answer `400 Invalid Key` | JSON | BC no; ON/AB need free key | 5 min | BC Open Government Licence (not re-read, UNVERIFIED); ON/AB terms unread | MISSING | M | US state 511 feeds mostly key-gated. WSSI is the keyless proxy |
| Weather | CPC outlooks 6-10 / 8-14 day, seasonal | `https://mapservices.weather.noaa.gov/vector/rest/services/outlooks/cpc_6_10_day_outlk/MapServer` (V 200 JSON 4 KB) | ArcGIS vector | no | daily | NOAA PD | MISSING | S | Also `cpc_8_14_day_outlk`, `cpc_mthly_*`, `cpc_sea_*`, `cpc_drought_outlk` |
| Weather | Heat risk (NWS HeatRisk) | WPC HeatRisk; `https://www.wpc.ncep.noaa.gov/heatrisk/data/HeatRisk_D1.geojson` 404 | ? | no | daily | NOAA PD | MISSING (global `heat` WBGT exists) | M | UNVERIFIED endpoint; find the tile/MapServer URL on wpc.ncep.noaa.gov/heatrisk |
| Weather | Fire weather / fire danger | Canada FWI: CWFIS WFS `public:firedanger_current` (502 today, UNVERIFIED now); US: SPC fire outlooks in `outlooks/SPC_wx_outlks` | WFS / ArcGIS | no | daily | OGL Canada; NOAA PD | PARTIAL `firewx` (global hot-dry-windy) | S-M | Official Canadian FWI and US fire outlook are what people expect |
| Weather | Pollen | none free and keyless for US/Canada (Google Pollen API and Ambee need keys) | - | key | - | - | MISSING (blocked) | - | `pollen` layer is Europe only; Open-Meteo is a no-go |

### TRAINS

| Category | Map type | Best source (URL) | Format | Key? | Update | License / ads | Earthdar status | Effort | Notes |
|---|---|---|---|---|---|---|---|---|---|
| Trains | Live positions Amtrak/VIA/Brightline | `https://api.amtraker.com/v3/trains` (verified 2026-12-09 in transit-feeds-americas; UA required) | JSON | no | 1 min | ODC-By (upstream Amtrak terms unverified) | EXISTS `transit` feed `amtraker` | - | Catalog `trains` layer is Finland only: easy to mislead users; consider a US/Canada page "Amtrak Train Tracker" |
| Trains | Commuter and metro rail live (LIRR, Metro-North, SEPTA rail, MBTA, Denver RTD, Utah UTA, Minneapolis) | MBTA `https://cdn.mbta.com/realtime/VehiclePositions.pb` (784 vehicles), SEPTA `https://www3.septa.org/gtfsrt/septarail-pa-us/Vehicle/rtVehiclePosition.pb`, LIRR/MNR via MTA | GTFS-RT | no | 15 s | see transit-feeds-americas (MBTA/SEPTA/MTA classed BROAD) | MISSING | S each | Already verified; just add rows to `src/transit-feeds.js` |
| Trains | Delays / disruptions | Amtraker per-train `late` (in same feed); GTFS-RT alerts feeds per agency | JSON / PB | no | 1 min | as above | PARTIAL (dot color only) | M | No list view, no service alerts |
| Trains | Station boards | `https://api.amtraker.com/v3/stations` (V 200 JSON 239 KB, each station has `trains` list) ; VIA `https://tsimobile.viarail.ca/data/allData.json` (verified 2026-12-09, no terms found) | JSON | no | 1 min | ODC-By via Amtraker; VIA UNVERIFIED terms | MISSING | M | Click a station: next arrivals |
| Trains | Rail network + stations | US: BTS NTAD `https://geo.dot.gov/server/rest/services/NTAD/North_American_Rail_Network_Lines/MapServer` (request timed out, UNVERIFIED), Amtrak stations from the `stations` endpoint above (V, has lat/lon) | ArcGIS / JSON | no | static | US gov | MISSING | M | Amtrak stations alone is quick (S). Canada rail network: NRCan open data, UNVERIFIED |

### OTHER TRANSPORT

| Category | Map type | Best source (URL) | Format | Key? | Update | License / ads | Earthdar status | Effort | Notes |
|---|---|---|---|---|---|---|---|---|---|
| Transport | Bus/tram/metro live | see transit feeds below | GTFS-RT | mostly no | 15 s | per agency | PARTIAL (10 non-Amtrak feeds in US/CA) | S each | Gap list in section 2 item 4; key-gated cities (needs Joe) below |
| Transport | Flights live | existing | | | | | EXISTS `flights` | - | |
| Transport | Airport delays / ground stops / closures | `https://nasstatus.faa.gov/api/airport-status-information` (V 200 application/xml 2.8 KB: update time, delay types, ground delay programs) | XML | no | 1 min | US gov; terms not read (UNVERIFIED) | MISSING (no FAA NAS use found in layers; `airports` exists) | S | Join to airport coordinates already in `airports.json` |
| Transport | Ships (AIS) | none keyless for US/Canada live. aisstream.io is free but needs a key | WebSocket | key | live | - | MISSING (layer `ships` = Finland only) | M | NOAA MarineCadastre AIS is historic daily, not live |
| Transport | Road incidents / traffic | BC: Open511 (V, above); Quebec `https://ws.mapserver.transports.gouv.qc.ca/swtq?service=wfs&version=2.0.0&request=GetCapabilities` (V 200 XML 100 KB, feature type name for events/cameras not yet found); Ontario/Alberta need key | JSON / WFS | BC/QC no; ON/AB key | 5 min | BC OGL (UNVERIFIED); QC terms unread | PARTIAL: `traffic` covers California only inside US/CA | M | |
| Transport | Traffic cameras | existing `traffic-cams` (OSM-based speed-camera files are `cameras.js`); live image feeds: DriveBC cameras through Open511 | JSON | no | 5 min | UNVERIFIED | PARTIAL (check coverage; flagged no-ads) | M | Camera feeds nearly always carry their own ad restrictions |

### NATURAL DISASTERS

| Category | Map type | Best source (URL) | Format | Key? | Update | License / ads | Earthdar status | Effort | Notes |
|---|---|---|---|---|---|---|---|---|---|
| Disasters | Earthquakes | USGS (existing) | GeoJSON | no | 1 min | PD | EXISTS `quakes` | - | NRCan feed unusable (see finding 5) |
| Disasters | Volcanoes | USGS HANS `https://volcanoes.usgs.gov/hans-public/api/volcano/getCapElevated` (V 200 JSON 3.2 KB, elevated volcanoes, Alaska heavy) | JSON | no | hourly | USGS PD | EXISTS `volcanoes` (source uses USGS HANS per code grep) | - | |
| Disasters | Tsunami | NOAA/PTWC (existing) | | | | | EXISTS `tsunami` | - | |
| Disasters | River levels / flood gauges | NWPS + ECCC hydrometric (existing) | JSON | no | 15 min | PD / ECCC | EXISTS `rivers` | - | USGS NWIS IV (`https://waterservices.usgs.gov/nwis/iv/?format=json&bBox=...&parameterCd=00060`, V 200 JSON 23 KB) would add discharge in a basic way |
| Disasters | Flood forecasts, outlooks, stream analysis | `.../vector/rest/services/outlooks/long_range_flood_outlook`, `sig_riv_fld_outlk`, `obs/NWM_Stream_Analysis` (V listed) | ArcGIS | no | daily | NOAA PD | MISSING | S-M | |
| Disasters | Coastal flooding risk (Canada) | `https://api.weather.gc.ca/collections/coastal-flooding-risk-index/items?f=json` (V 200, 0 features now) | GeoJSON | no | event | ECCC ok | MISSING | S | Empty most of the year |
| Disasters | Wildfires: hotspots, perimeters, incidents | existing (FIRMS, NIFC, CWFIS); NIFC WFIGS current incidents count 498 (V) | | | | | EXISTS `fire-detections`, `fire-perimeters` | - | CWFIS was 502 today; confirm Canadian perimeters are wired (`activefires_current` WFS) |
| Disasters | Tornadoes and severe storms, live reports | NOAA LSR service `obs/nws_local_storm_reports` (V count 112); existing `storm-reports` | | | | | EXISTS `storm-reports`, `storm-warn` | - | |
| Disasters | Tornado history | SPC CSV 1950-2024 (existing) | CSV | no | yearly | PD | EXISTS `tornado-history` | - | No date range or season filter (see section 3) |
| Disasters | Severe hail and wind history, storm reports archive | SPC `https://www.spc.noaa.gov/wcm/data/1955-2024_hail.csv.zip` and `..._wind.csv.zip` (not requested, UNVERIFIED); IEM `https://mesonet.agron.iastate.edu/geojson/lsr.geojson?sts=2026-12-01T00:00Z&ets=2026-12-02T00:00Z` (V 200 geo+json 93 KB for one day) | CSV / GeoJSON | no | daily | SPC PD; IEM terms page 404, UNVERIFIED (grey, data is NWS PD) | MISSING | M | Date-range picker needed |
| Disasters | Warning polygon history (tornado/flash flood warnings back to 2005) | IEM `https://mesonet.agron.iastate.edu/geojson/sbw.geojson?year=2025&phenomena=TO&significance=W` (V 200 JSON 19.7 KB, 2 requested) | GeoJSON | no | daily | as above | MISSING | M | |
| Disasters | Tornado history Canada | Northern Tornadoes Project: `https://ntp-uwo.opendata.arcgis.com` (V hub search answered 200; dataset FeatureServer URL not resolved) | ArcGIS | no | yearly | UNVERIFIED | MISSING | M | |
| Disasters | Hurricanes: tracks | existing GDACS + NHC | | | | | EXISTS `storms` | - | `https://www.nhc.noaa.gov/CurrentStorms.json` V 200 `{"activeStorms": []}` (quiet in December) |
| Disasters | Hurricane cone, wind field, arrival times, storm surge, 7-day outlook | `https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather/MapServer` (V 200 JSON 92 KB; layers AT1.. forecast cone, advisory wind field, arrival time of TS winds, inundation) | ArcGIS | no | 3 h | NOAA PD | MISSING | M | Check `public/js/layers/hazards.js` first for what is already drawn. Canada CHC collections `hurricanes-*` empty now |
| Disasters | Landslides | NASA LHASA global susceptibility (existing) | | | | | EXISTS `landslide-risk` | - | No keyless real-time landslide feed for US/Canada found |
| Disasters | Avalanche forecasts | US `https://api.avalanche.org/v2/public/products/map-layer` (V 200 GeoJSON 320 KB, danger by zone); Canada `https://api.avalanche.ca/forecasts/en/areas` (V 200 JSON 167 KB) | GeoJSON | no | daily | avalanche.org root page says "Please contact ... for permission" (grey); Avalanche Canada terms page not found (grey) | MISSING | M | License is the blocker: not used by Zoom Earth that I know of. Ask permission before shipping |
| Disasters | Drought US | US Drought Monitor (existing) | | | | | EXISTS `drought` | - | |
| Disasters | Drought Canada | AAFC Canadian Drought Monitor: guessed ArcGIS URLs 404 | ? | no | monthly | OGL Canada | MISSING | M | UNVERIFIED; find the real service on agriculture.canada.ca |
| Disasters | Drought outlook | `.../vector/rest/services/outlooks/cpc_drought_outlk` (V listed) | ArcGIS | no | monthly | NOAA PD | MISSING | S | |
| Disasters | Heat waves | see heat risk row | | | | | PARTIAL `heat` | M | |
| Disasters | Space weather | SWPC `https://services.swpc.noaa.gov/products/alerts.json` (V 200 JSON 22 KB) | JSON | no | 1 min | NOAA PD | PARTIAL: `aurora`, `radio-iono` only | S | Add alerts list, Kp, flares, solar wind (`products/noaa-planetary-k-index.json`, not requested, UNVERIFIED) |

### OCEAN

| Category | Map type | Best source (URL) | Format | Key? | Update | License / ads | Earthdar status | Effort | Notes |
|---|---|---|---|---|---|---|---|---|---|
| Ocean | Waves, swell, period | existing model layers | | | | | EXISTS `waves`, `swell`, `waveperiod` | - | |
| Ocean | Tides | CO-OPS + CHS (existing) | | | | | EXISTS `tides`, `ca-tides` | - | `ca-tides` is flagged no-ads |
| Ocean | Buoys | NDBC `https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt` (V 200 text/plain 96 KB); ECCC `https://api.weather.gc.ca/collections/swob-marine-stations/items?f=json` (V 200 GeoJSON, marine stations incl. buoys) | text / GeoJSON | no | 10-60 min | NOAA PD; ECCC ok | EXISTS `buoys` (code references NDBC and swob-marine) | - | |
| Ocean | Water temperature | `sst` + buoy WTMP; CO-OPS station water temp `product=water_temperature` answered "No data" for test station 9414290 (UNVERIFIED availability) | | | | | EXISTS `sst` | - | |
| Ocean | Sea ice charts | US: `.../vector/rest/services/obs/usnic_greatlakes_ice_chart`, `obs/asip_ice_chart` (V listed); Canada: CIS charts not found keyless | ArcGIS | no | daily | NOAA PD | PARTIAL (`seaice` global) | S | Great Lakes ice chart is missing and is popular in winter |
| Ocean | Storm surge | NHC inundation layers (see hurricane row) | | | | | MISSING | M | Only during active storms |
| Ocean | Marine forecasts (zones) | ECCC `marineweather-realtime`; NWS marine zones in alerts | | | | | MISSING | M | |

### ENVIRONMENT

| Category | Map type | Best source (URL) | Format | Key? | Update | License / ads | Earthdar status | Effort | Notes |
|---|---|---|---|---|---|---|---|---|---|
| Environment | Air quality, official US (AQI) | AirNow files `https://files.airnowtech.org/airnow/today/reportingarea.dat` (V 200 octet-stream 1.37 MB, pipe-delimited per-reporting-area PM2.5/O3 AQI with lat/lon); AirNow tile host `tiles.airnowtech.org` did not answer (UNVERIFIED) | text | no | hourly | EPA/AirNow gov data (AirNow page: AirNow data are used to report the AQI to the public); license line not found, treat as PD, UNVERIFIED | PARTIAL `aq-stations` (air.js mentions AirNow/OpenAQ-type sources; confirm AirNow files are the US source) | S-M | |
| Environment | Air quality Canada (AQHI obs + forecast) | `aqhi-observations-realtime` (used), `https://api.weather.gc.ca/collections/aqhi-forecasts-realtime/items?f=json` (V 200 GeoJSON 2.1 KB) | GeoJSON | no | hourly | ECCC ok | PARTIAL (obs exist; forecast MISSING) | S | |
| Environment | Air quality forecast grids | US NDGD PM2.5 `air_quality/ndgd_apm25_hr01/ImageServer` (V 200 JSON), ozone, dust; Canada RAQDPS PM2.5 WMS (V 200 PNG 5.3 KB) | ArcGIS / WMS | no | hourly | NOAA PD; ECCC ok | PARTIAL `aq-forecast` (global CAMS-style) | S | Higher resolution than global |
| Environment | Wildfire smoke | NDGD smoke `air_quality/ndgd_smoke_sfc_1hr_avg_time` (V export 200 PNG) | ArcGIS | no | hourly | NOAA PD | EXISTS `smoke` (global); NDGD is a US sharpener | S | |
| Environment | Water quality (tap water) | EPA SDWIS (existing) | | | | | EXISTS US `tap-water`, `pfas` | - | Canada: no national keyless equivalent found |
| Environment | Radiation | EPA RadNet via Envirofacts `https://data.epa.gov/efservice/erm_result/rows/0:1/JSON` (V 200 JSON 565 B; sample results, 1978 row first, not a live gamma map). Canada: Health Canada fixed-point network UNVERIFIED | JSON | no | varies | US gov, UNVERIFIED line | MISSING | M | Low value; live gamma map data not located |
| Environment | Reservoir / lake levels | existing | | | | | EXISTS (CA reservoirs, US lakes) | - | Canada none |
| Environment | UV | see weather row | | | | | MISSING | M | |

## 2. Top 15 gaps to build first (value x ease)

1. **Observed precipitation (MRMS/RFC QPE), flash-flood guidance, WSSI, NOHRSC snow depth**: one ArcGIS-raster adapter covers all four. Start: `https://mapservices.weather.noaa.gov/raster/rest/services/obs/mrms_qpe/ImageServer` (time-aware `exportImage`), `.../snow/NOHRSC_Snow_Analysis/MapServer/export`, `.../vector/rest/services/outlooks/wpc_wssi/MapServer`. S, NOAA PD, ads fine. (Each export call returned PNG 200 today.)
2. **Lightning layer**: finish and expose what is in `pipeline/lightning` and `public/js/layers/lightning.js`; add ECCC `Lightning_2.5km_Density` WMS as the Canada tiles. Start: `https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetMap&layers=Lightning_2.5km_Density`. S.
3. **Canada HRDPS 2.5 km model layers (temp, precip, wind)** and **RAQDPS PM2.5** from GeoMet: `layers=HRDPS.CONTINENTAL_TT` and `RAQDPS.SFC_PM2.5` (both returned PNG). S. Get other layer names from ECCC docs, not by guessing.
4. **Add the verified transit feeds** not yet in `src/transit-feeds.js`: MBTA, SEPTA (bus+rail), NYC MTA (LIRR, Metro-North, buses), Denver RTD, Minneapolis, Utah UTA, Cleveland, Halifax, MiWay, York Region (details in `transit-feeds-americas.md`). S each; this turns the US/Canada "Live Public Transport" page from 10 cities to about 20 including three of the biggest commuter-rail systems.
5. **FAA airport delays/closures on the airports layer**: `https://nasstatus.faa.gov/api/airport-status-information` (XML; V). S; very high search interest.
6. **Space weather alerts, Kp index, flare and solar-wind panel**: `https://services.swpc.noaa.gov/products/alerts.json` (V). S; global, but SWPC is US data.
7. **Hurricane cone, wind field, arrival times, surge, 7-day outlook**: `https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather/MapServer` (V). M; zero active storms in December so test with archived layers or wait for June.
8. **Official US AQI (AirNow) and NDGD air-quality forecasts**: `https://files.airnowtech.org/airnow/today/reportingarea.dat` (V 1.37 MB) and `.../raster/rest/services/air_quality/ndgd_apm25_hr01/ImageServer`. S-M. Plus Canada AQHI forecast `aqhi-forecasts-realtime`.
9. **Storm history with a date range**: IEM `lsr.geojson?sts=...&ets=...` and `sbw.geojson?year=...&phenomena=TO&significance=W` (both V), plus SPC hail/wind CSVs. M; the date picker is the work. License grey (IEM terms page was a 404; data itself is NWS public domain).
10. **Amtrak station boards and station layer**: `https://api.amtraker.com/v3/stations` (V 239 KB). M. Pair with VIA tracker JSON.
11. **CPC outlooks (6-10, 8-14 day, drought outlook) and flood outlooks**: `.../vector/rest/services/outlooks/cpc_6_10_day_outlk/MapServer` etc. S; evergreen search pages ("8 14 day outlook").
12. **Canada incidents and road conditions**: DriveBC `https://api.open511.gov.bc.ca/events?format=json` (V) and Quebec WFS (capabilities V; feature type names to be read from the XML). M. Ontario/Alberta wait on free keys (needs Joe).
13. **SPC mesoscale discussions and watches** `.../vector/rest/services/outlooks/spc_mesoscale_discussion/MapServer`. S, storm-chaser audience.
14. **Great Lakes and Alaska ice charts**: `.../vector/rest/services/obs/usnic_greatlakes_ice_chart`, `obs/asip_ice_chart`. S, seasonal now.
15. **Avalanche danger maps (US and Canada)**: `https://api.avalanche.org/v2/public/products/map-layer` and `https://api.avalanche.ca/forecasts/en/areas` (both V). M; BLOCKED on permission, so ask avalanche.org and Avalanche Canada before building.

Also worth doing: Canada drought monitor (find real AAFC service), Canada thunderstorm outlook and coastal flood index (empty now but scaffolding is small), NWS HeatRisk (find the real service URL).

Needs Joe (free keys or permissions, not done by me):
- 511 Ontario (`511on.ca` developer key) and 511 Alberta (`511.alberta.ca` developer key): both answered "Invalid Key" keyless.
- aisstream.io API key for live ships in US/Canada (https://aisstream.io, free sign-up) - without it US/Canada ships stay empty.
- Transit keys: 511.org (SF Bay), WMATA https://developer.wmata.com/signup/, TriMet https://developer.trimet.org/, CTA https://www.transitchicago.com/developers/, GO Transit https://www.metrolinx.com/en/about-us/open-data, OC Transpo, STM https://portail.developpeurs.stm.info/apihub/ (list in `transit-feeds-americas.md`).
- Permission emails: avalanche.org (American Avalanche Association) and Avalanche Canada for API use on an ad page.
- Pollen: only paid/keyed options exist (Google Pollen API key, Ambee); nothing free.

## 3. Existing layers that look weak or empty for US/Canada

- **`trains` (Live Trains)**: bbox covers Finland and Nordics only; the real US/Canada trains are in `transit` (`amtraker`). The Trains page therefore shows nothing on a US or Canada map. Redirect/auto-open `transit` with the `amtraker` feed when the view is North America, or add a dedicated Amtrak/VIA page.
- **`ships`**: Finland only (`[16,56,32,70]`); US and Canada coast empty (no keyless feed; see needs Joe).
- **`traffic`**: only California in North America (`[-124.6,32.4,-114,42.1]`); no Canada, no other US state. BC Open511 is the quickest add. Also flagged no-ads.
- **`traffic-cams`** (no-ads, global): check how many cameras it holds for US/Canada; camera image feeds usually carry restrictions.
- **`tornado-history`**: SPC CSV ends at 2024 and has no date range, year slider or EF-scale filter; US only (Canada: Northern Tornadoes Project missing). **`storm-reports`** shows current reports only; no day picker (IEM archive would give one).
- **`alerts` / `ca-alerts`**: fine, but the two are separate layers; `ca-alerts` polygons are bulk (667 KB, 108 items on 2026-12-08) and there is no Canada severity filter or "past 24 h" history.
- **`ca-tides`**: flagged no-ads; confirm why (CHS licence) since the tides page is otherwise ad-supported. If CHS data is the limit, NOAA CO-OPS only covers US.
- **`air`**: `aq-stations` lists provider-agnostic sensors; US official AirNow AQI and Canadian AQHI forecast are not distinguished. Confirm AirNow is actually the source, otherwise US numbers may be PurpleAir/AQICN-style (known no-gos).
- **`fire-detections` / `af-fires`**: `af-fires` box list excludes North America (only the Caribbean box); fine if `fire-detections` is global. Winter hotspot count in Canada is near zero so the layer looks empty from November to April; add a "last 7 days" toggle. CWFIS WFS returned 502 today: keep a server-side cache and a stale-data message.
- **`quakes`**: USGS feed under-reports small Canadian quakes (NRCan blocked); acceptable, but note M2.5 floor in the UI for Canada.
- **`aurora`, `radio-iono`**: only space-weather layers; US SWPC alerts, Kp and flare data absent.
- **`drought`**: US only (region bbox `[[-170,17,-64,72]]`); Canada falls to the coarse global `drought-world`.
- **`reservoir-levels`**: California only; **`lake-levels`**: US only; nothing for Canada. USGS NWIS covers more US reservoirs; Canada hydrometric (`hydrometric-realtime`) includes lake and reservoir gauges and is already queried by `rivers`.
- **`pollen`**: Europe only; there is no free North America source, so the Pollen page should not be offered for the US/Canada.
- **`snow`**: satellite snow cover and forecast depth, but no observed NOHRSC/ECCC snow depth analysis; US/Canada winter searches expect it.
