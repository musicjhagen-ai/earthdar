# Japan and Australia (+ New Zealand where a source covers both): map types, free sources, gaps

Written 2026-12-10. Method: read `audit/catalog-summary.md` and the research notes, then one real request per new source
(generic UA "Mozilla/5.0 (compatible; site-check/1.0)", from this PC at about 17:00 UTC = 02:00 JST). No accounts, no keys.
"Existing" = a layer id in the catalog. Sources already verified in earlier notes are cited, not re-fetched, unless marked "re-tested".

## 0. What Earthdar already has for these countries

- Japan: `hdradar` (JMA nowcast 1 km), `stations` (JMA AMeDAS 1,286 stations), `japan-earthquakes` page on global `quakes` (USGS/EMSC), `storms`, `tsunami`, `volcanoes` (global), `waves/swell/surf/tides(world-tides)/buoys/sst` (global), `transit` (6 small bus feeds: Sendai, Aomori, Hakodate, Okayama, Gunma, Kumamoto), `forecast` + all model layers (global), `fires` (global FIRMS), `flights`, `airports`, `traffic-cams` (check Japan coverage), `aq-stations`(global; Japan coverage unknown).
- Australia: `au-fires` (NSW RFS, Vic EMV, WA DFES, QLD QFD), `au-quakes` (Geoscience Australia), `transit` (Adelaide, SE Queensland, Cairns), `traffic` NSW (Transport NSW incidents, `/data/traffic/nsw.json`), global layers.
- NZ: `nz-quakes`, `nz-volcano`, `nz-alerts` (MetService CAP).
- NOT in `warnings-feeds.js`: no JP, no AU feed (only NZ x2). JMA warnings were verified in `global-weather-census.md` (#32) but never built.
- BoM (Australia) is blocked and forbids scraping: radar, obs, warnings, rivers, tides, space weather from bom.gov.au are all out. Everything for AU below routes around BoM.

## 1. Coverage matrix

Key: "-" = keyless. Effort S = one proxy/feed + small layer; M = a few feeds or tile handling; L = new rendering or many sources.
Verified = request made this session (status, type, size, what came back). Format "re-tested" = earlier note, fetched again.

### JAPAN

| Category | Map type | Best source (URL) | Format | Key? | Update | License/ads | Earthdar status | Effort | Notes |
|---|---|---|---|---|---|---|---|---|---|
| Weather | Radar | `https://www.jma.go.jp/bosai/jmatile/data/nowc/targetTimes_N1.json` + `.../{basetime}/none/{validtime}/surf/hrpns/{z}/{x}/{y}.png` | PNG tiles | - | 5 min | JMA Public Data License v1.0 (CC BY compatible), credit "Source: Japan Meteorological Agency website" (https://www.jma.go.jp/jma/kishou/info/coment.html); no ads limit | `hdradar` | done | Verified in earlier notes |
| Weather | Radar forecast +60 min | `.../nowc/targetTimes_N2.json` (same tile path) | PNG tiles | - | 5 min | same | partial (confirm hdradar plays N2) | S | |
| Weather | Satellite (Himawari-9 true/IR) | `https://www.jma.go.jp/bosai/himawari/data/satimg/targetTimes_jp.json`, tile `.../satimg/{base}/jp/{valid}/B13/TBB/{z}/{x}/{y}.jpg` (also `/REP/ETC/`, `B03/ALBD`) | JPG tiles | - | 2.5 min | JMA PDL | `satellite`/`infrared` global (GIBS). JMA sharper | S | VERIFIED: list 200 JSON 58 KB, newest frame 16:50 UTC; tile HEAD 200 image/jpeg 9.9 KB (z5). Gives 2.5-min Himawari for Japan, better than GIBS |
| Weather | Warnings/advisories | `https://www.jma.go.jp/bosai/warning/data/warning/map.json` (and `{officeCode}.json`; area names `.../common/const/area.json`) | JSON | - | minutes | JMA PDL | MISSING (`warnings` has no JP) | M | Verified earlier (148 KB, CORS `*`). Needs area-code to polygon map (GSI/e-Stat/`area.json` has no geometry; use JMA "Weather Warning Areas" GeoJSON from NLNI or geolonia/japanese-admins) |
| Weather | Observations/stations | AMeDAS `.../amedas/data/map/{time}.json` | JSON | - | 10 min | JMA PDL | `stations` | done | Fields beyond temp: snow depth, sun, wind, precip present in feed; check layer shows snow depth |
| Weather | Forecast models | Open-Meteo open bucket `data/jma_msm/`, `jma_gsm/`, `jma_msm_upper_level/` (https://openmeteo.s3.amazonaws.com/) | Open-Meteo files | - | 3-6 h | Open-Meteo bucket data is CC BY 4.0 (model source JMA PDL); bucket itself is the open one, not the no-go free API | global models only | L | VERIFIED listing (10 KB XML). MSM = 5 km Japan. Needs the model job already planned in `weather-sources.md` |
| Weather | Forecast per place | `https://www.jma.go.jp/bosai/forecast/data/forecast/{officeCode}.json` | JSON (Japanese) | - | 3x/day | JMA PDL | `forecast` (global) | S | Official wording/pops; optional |
| Weather | Lightning | JMA thunder nowcast `.../nowc/targetTimes_N3.json` element `thns` | PNG tiles | - | 10 min | JMA PDL | MISSING (not in lightning.js) | S | Activity level 1-4, not strikes; verified in `lightning-sources.md` |
| Weather | Rain/flood risk "Kikikuru" | `https://www.jma.go.jp/bosai/jmatile/data/risk/targetTimes.json`, tile `.../risk/{base}/immed0/{valid}/surf/{land|inund|flood}/{z}/{x}/{y}.png` | PNG tiles | - | 10 min | JMA PDL | MISSING | S | VERIFIED: list 200 JSON 8 KB, elements land (landslide), inund (inundation), flood, flood_riskline, designated_river...; tile HEAD 200 image/png (334 B, blank tile at that coordinate: pick an area in rain to check) |
| Weather | UV | JMA UV text only; no tiles found | - | - | - | - | MISSING | - | UNVERIFIED path; skip. Use CAMS via global model job |
| Weather | Snow depth/cover | AMeDAS snow fields (above) + global `snow` | JSON | - | 10 min | JMA PDL | partial | S | Add snow-depth shading from AMeDAS (Hokkaido/Tohoku/Hokuriku) |
| Weather | Road weather | none keyless | - | - | - | - | MISSING | - | Not available |
| Weather | Air quality | Soramame (AEROS) https://soramame.env.go.jp/ (HTML 200); no documented JSON | - | - | hourly | Ministry of Environment gov terms (not read) | `aq-stations` (global; JP unknown) | M | UNVERIFIED data endpoint. Check what global aq-stations returns for Japan (OpenAQ has Soramame but needs key) |
| Weather | Pollen | none free official (Weathernews commercial) | - | - | - | - | `pollen` global model | - | Model forecast (CAMS) is the only free option |
| Weather | Smoke/dust (yellow sand) | global `aerosol`, `smoke`; JMA Kosa (yellow sand) forecast tiles not found | - | - | - | - | global | - | |
| Weather | Heat stress (WBGT) | Ministry of Environment `https://www.wbgt.env.go.jp/prev15WG/dl/yohou_all.csv` | CSV (station x 3-hourly) | - | hourly in season | gov terms not read | `heat` global | M | VERIFIED 200 text/csv 120 KB but the file header holds Oct 2026 times: seasonal (Apr-Oct) so empty/stale now. Notable for Japan heatstroke season; ~840 stations, needs station coordinates CSV from the same site |
| Trains | Live train positions | ODPT (Tokyo/Osaka/Kyoto etc.) needs consumer key; keyless public tier only small bus operators | GTFS-RT / JSON | key (ODPT) | 15-30 s | CC BY 4.0 | MISSING (only 6 small bus feeds in `transit`) | M | NEEDS JOE: https://developer.odpt.org/ (free consumer key). Unlocks: JR East/Tokyo Metro/Toei/Tokyu etc. train positions and delays (`odpt:Train`, `odpt:TrainInformation`), all Tokyo/Osaka/Kyoto/Kobe buses, station timetables. Keyless tier rate limit 60/min per IP (earlier note) |
| Trains | Delays/disruptions | `https://tetsudo.rti-giken.jp/free/delay.json` (unofficial aggregator) | JSON | - | 5 min | none stated | MISSING | S | UNVERIFIED: connect timeout from here (28 s). Grey source; use ODPT `TrainInformation` instead |
| Trains | Rail network + stations | MLIT National Land Numerical Info N02 `https://nlftp.mlit.go.jp/ksj/gml/data/N02/N02-23/N02-23_GML.zip`; OpenRailwayMap (OSM) | GML zip / tiles | - | yearly | MLIT: Government of Japan Standard Terms of Use 2.0 (CC BY 4.0 compatible); OSM ODbL | MISSING | M | VERIFIED HEAD 200 application/zip (last modified 2025-07-22). Convert once to GeoJSON, ~10k MB? (size not read) |
| Other transport | Buses live | 6 existing + ~25 further keyless feeds listed in `transit-feeds-asia.md` | GTFS-RT | - | 15-30 s | CC BY 4.0 per feed | `transit` partial | S | Add the ~25 extra keyless small-city feeds (Toyama, Mie, Kochi...) |
| Other transport | Flights | global `flights` (OpenSky/adsb no-go for ads per Joe) | - | - | - | - | `flights` | - | No Japan-specific free source |
| Other transport | Airports/delays | METAR global `airports` | - | - | - | - | `airports` | - | |
| Other transport | Ships | none keyless | - | - | - | - | `ships` (Finland only) | - | JCG/MLIT AIS not open |
| Other transport | Road traffic incidents/flow | JARTIC open traffic API `https://api.jartic-open-traffic.org/geoserver` (WFS; MLIT traffic counts ~2,600 points, 5-min) | JSON/CSV | - | 5 min | Terms on https://jartic-open-traffic.org (not read; search could NOT confirm CC BY; Mapbox credits "(c) Japan Road Traffic Information Center") | MISSING | M | VERIFIED endpoint alive (200 JSON error naming required params typeNames, srsName, cql_filter, outputFormat); data query not completed (my CQL attempt was wrong). Volumes not incidents. Licence must be read first: CONFIRM |
| Other transport | Traffic cameras | none open (road bureaus publish viewers only) | - | - | - | - | `traffic-cams` | - | Not available keyless |
| Disasters | Earthquakes | JMA list `https://www.jma.go.jp/bosai/quake/data/list.json` ; P2PQuake `https://api.p2pquake.net/v2/history?codes=551` | JSON | - | 1 min | JMA PDL; P2PQuake terms not read | `quakes` global; `japan-earthquakes` | S | Gap: Shindo (seismic intensity 1-7) per prefecture and Japanese place names. P2PQuake VERIFIED (200 JSON 1.6 KB, event: Tanegashima region M3.1, 2026/12/10 17:17 JST, `maxScale`). JMA list verified earlier (390 KB) |
| Disasters | Earthquake early warning / real-time shaking | NIED K-NET/kmoni; Wolfx API (community) | image / JSON | - | 1 s | grey | MISSING | L | Skip: grey area, scraping images |
| Disasters | Tsunami | JMA `.../bosai/tsunami/data/list.json` | JSON | - | events | JMA PDL | `tsunami` (global) | S | Verified earlier; add JMA warnings by coast zone (needs polygons) |
| Disasters | Volcanoes | JMA volcano list `https://www.jma.go.jp/bosai/volcano/const/volcano_list.json` (111 volcanoes, lat/lon, EN name); alert levels via JMA volcano warning JSON (endpoint not found) | JSON | - | on change | JMA PDL | `volcanoes` global | M | VERIFIED list (200 JSON 19.7 KB). Alert level 1-5 data endpoint UNVERIFIED: try JMAXML feed `https://www.data.jma.go.jp/developer/xml/feed/extra.xml` (VERIFIED 200 XML 144 KB, Atom feed of volcano/quake/weather XML bulletins) |
| Disasters | Typhoons | `https://www.jma.go.jp/bosai/typhoon/data/targetTc.json` | JSON | - | 3-6 h | JMA PDL | `storms` (global) | S | VERIFIED 200 JSON 2 B (`[]`, no active typhoon now). Use for forecast cone/strong-wind circles |
| Disasters | Floods / river levels | JMA Kikikuru flood tiles (above); MLIT river water-level site (river.go.jp) has no open API found | tiles | - | 10 min | JMA PDL | `rivers` (no Japan); `glofas` | S via tiles | Gauge-level JSON not found keyless |
| Disasters | Landslides | JMA Kikikuru `land` tiles (sediment disaster risk) | PNG tiles | - | 10 min | JMA PDL | `landslide-risk` global static | S | Same endpoint as above: live landslide risk for Japan |
| Disasters | Wildfires | global `fires` | - | - | - | - | `fires`, `fire-detections` | - | Low value in Japan |
| Disasters | Avalanche | none | - | - | - | - | - | - | |
| Disasters | Drought | none official keyless | - | - | - | - | `drought-world` | - | |
| Disasters | Heat waves | WBGT (above), JMA warnings (heat stroke alert) | - | - | - | - | `heat` | M | |
| Disasters | Space weather | global `aurora` | - | - | - | - | - | - | |
| Ocean | Waves/swell/period | global models; JMA wave tiles not located (`jmatile/data/wdist` is temp/weather, not waves) | - | - | - | - | `waves`, `swell` | - | |
| Ocean | Tides | `world-tides` computed; JMA tide tables are text pages | - | - | - | - | `world-tides` | - | |
| Ocean | Buoys / water temp | global `buoys`, `sst` (NDBC only; JMA ocean buoys not open) | - | - | - | - | partial | - | |
| Environment | Radiation | Safecast API `https://api.safecast.org/measurements.json?distance=..&latitude=..&longitude=..` (CC0 crowd-sourced, dense in Fukushima) | JSON | - | ongoing, history | CC0 (safecast.org/about) | MISSING | M | VERIFIED 200 JSON 653 B (Pointcast CPM reading, 2017 stamp: historical, not live). NRA official monitoring posts: no open API found |

### AUSTRALIA (+ NZ where noted)

| Category | Map type | Best source (URL) | Format | Key? | Update | License/ads | Earthdar status | Effort | Notes |
|---|---|---|---|---|---|---|---|---|---|
| Weather | Radar | none usable (BoM blocked). Fill: LibreWXR global satellite rain, IMERG | tiles | - | 10 min | - | `radar` (global fill) | - | Be honest: "satellite estimate". Check later if any state agency publishes radar |
| Weather | Satellite (Himawari-9) | NOAA open data S3 `noaa-himawari9` (public domain); GIBS Himawari | S3 / tiles | - | 10 min | PD | `satellite` global | S | Confirm layer uses Himawari for AU/Pacific region |
| Weather | Warnings | BoM CAP blocked. NZ MetService CAP built. WMO Alert Hub `au-bom-en` | - | - | - | - | `nz-alerts`; AU MISSING | - | `https://cap-sources.s3.amazonaws.com/au-bom-en/rss.xml` returned 404 (NoSuchKey): AU is not on Alert Hub under that id. State warnings only via emergency feeds (already in `au-fires`) |
| Weather | Observations/stations | METAR only | - | - | - | - | `stations` (check AU METARs) | - | BoM obs forbidden; no state-wide keyless alternative found. NZ: none keyless |
| Weather | Forecast models | Open-Meteo bucket `data/bom_access_global/`, `bom_access_global_ensemble/` (BoM ACCESS-G), `ecmwf_ifs025` etc. | Open-Meteo files | - | 6-12 h | Open-Meteo bucket = CC BY 4.0 (source BoM ACCESS CC BY 4.0) | global only | L | VERIFIED listing (200 XML 10 KB). Same model job as Japan |
| Weather | Lightning | none keyless for AU (Blitzortung no-go) | - | - | - | - | `lightning` global | - | |
| Weather | UV | ARPANSA `https://uvdata.arpansa.gov.au/xml/uvvalues.xml` | XML (12+ stations) | - | 1 min | Page says "Creative Commons Attribution 4.0" but the parenthetical reads CC BY-NC-ND 4.0: CONFIRM with ARPANSA. data.gov.au lists CC BY 2.5 AU for older sets (https://www.arpansa.gov.au/services/monitoring/ultraviolet-radiation-monitoring/ultraviolet-radation-data-information) | MISSING | S | VERIFIED 200 text/xml 4.4 KB (Adelaide index 0.0 at 2:29 AM, stations by 3-letter code). Only ~14 sites so a points layer, not a map. Licence conflict means: hold until confirmed |
| Weather | Snow (Alps) | none | - | - | - | - | global `snow` | - | |
| Weather | Road weather | none | - | - | - | - | - | - | |
| Weather | Air quality | QLD DES `https://apps.des.qld.gov.au/air-quality/xml/feed.php?category=1&region=ALL`; NSW `https://data.airquality.nsw.gov.au/api/Data/get_Observations` (POST); Vic EPA needs key | XML / JSON | - | hourly | QLD/NSW state open data (CC BY 4.0 typical; licence line not read: CONFIRM) | `aq-stations` (check AU) | M | QLD VERIFIED 200 text/xml 26 KB (regional AQ, measurementhour 2, 11 Dec). NSW POST returned 200 `[]` with my guessed site id: UNVERIFIED data |
| Weather | Pollen | none free | - | - | - | - | global `pollen` | - | |
| Weather | Smoke | global `smoke` + DEA hotspots | - | - | - | - | global | - | |
| Trains | Live positions | SEQ (Brisbane) built; Adelaide built; Sydney Trains, Melbourne (PTV), Perth Transperth need key; ACT URL guess 404 | GTFS-RT | key | 10-30 s | CC BY 4.0 | `transit` partial | M | NEEDS JOE: https://opendata.transport.nsw.gov.au/ (free API key, unlocks Sydney trains/buses/ferries/light rail/metro vehicle positions + alerts), https://data-exchange.vicroads.vic.gov.au/ (PTV Melbourne trains/trams/buses). Perth: Transperth GTFS-RT key via https://www.transperth.wa.gov.au/ (unverified) |
| Trains | Rail network/stations | OpenRailwayMap (OSM) | tiles | - | - | ODbL | MISSING (also global) | S | Same global fix as US/UK/Europe |
| Other transport | Buses/trams/metro | SEQ + Adelaide + Cairns built (same feeds include buses/trams/ferries) | GTFS-RT | - | 10 s | CC BY 4.0 | `transit` | done | |
| Other transport | Flights | global | - | - | - | - | `flights` | - | |
| Other transport | Ships | AMSA tracking not open | - | - | - | - | - | - | |
| Other transport | Road incidents | NSW `https://www.livetraffic.com/traffic/hazards/incident.json` ; Vic/Qld/WA need keys | GeoJSON | - | 1-2 min | "rights.licence" -> https://opendata.transport.nsw.gov.au/dataset/live-traffic-hazards (CC BY, credit in feed) | `traffic` NSW built | done | VERIFIED 200 JSON 341 KB. Also has fire/flood/hazard sub-feeds (`/hazards/fire.json`, `/hazards/flood.json`, `/hazards/majorevent.json`, `/hazards/alpine.json` same pattern, UNVERIFIED) |
| Other transport | Traffic cameras | NSW cameras need TfNSW key; NZTA no-go (non-commercial) | - | key | - | NZTA forbids commercial | `traffic-cams` | M | Check NSW camera key as Joe task |
| Disasters | Earthquakes | Geoscience Australia WFS; GeoNet NZ | GeoJSON | - | 1-5 min | CC BY 4.0 / CC BY 3.0 NZ | `au-quakes`, `nz-quakes` | done | |
| Disasters | Earthquake shaking reports | GeoNet `https://api.geonet.org.nz/intensity?type=reported` | GeoJSON | - | live | CC BY 3.0 NZ | MISSING | S | VERIFIED 200 geo+json 67 B (empty now, no felt reports). Add as "felt it" dots to `nz-quakes` |
| Disasters | Volcanoes | GeoNet VAL (built); Australia: none active | JSON | - | - | CC BY | `nz-volcano` | done | |
| Disasters | Tsunami | PTWC global; BoM blocked | - | - | - | - | `tsunami` | - | |
| Disasters | Bushfires | NSW RFS, Vic EMV, WA DFES, QLD QFD built; SA CFS unavailable (retest later), TAS/NT/ACT none | GeoJSON | - | 1-5 min | CC BY 4.0 (WA CC BY-ND) | `au-fires` | done (4 of 8) | WA's No Derivatives licence: fine if shown unaltered |
| Disasters | Bushfire hotspots (Himawari 10 min) | DEA Hotspots WFS `https://hotspots.dea.ga.gov.au/geoserver/public/wfs?service=WFS&version=2.0.0&request=GetFeature&typeName=public:hotspots_three_days&outputFormat=application/json` (also `public:hotspots`) | GeoJSON | - | 10 min to hourly | CC BY 4.0, credit Geoscience Australia (https://hotspots.dea.ga.gov.au/files, https://knowledge.dea.ga.gov.au/data/product/dea-hotspots/). Not for safety-of-life | MISSING (`af-fires` covers AU via FIRMS 24 h) | S | VERIFIED 200 JSON 2 KB (2 hotspots, AQUA, e.g. 147.74,-30.65). `hotspots_six_hours` typeName does NOT exist (400). Add source + confidence + satellite props |
| Disasters | Floods/river levels | NSW real-time water (CC BY 3.0 AU; catalog data.gov.au `nsw-real-time-water`, links to viewer not an API); Brisbane Bar tide gauge near-real-time `http://opendata.tmr.qld.gov.au/Whyte_Island.txt` (CC BY 4.0, TXT); NZ regional Hilltop (council licences unread) | TXT / Hilltop XML | - | 10 min | see left | `rivers` has no AU | M | Brisbane tide gauge CSV/TXT not fetched (listed in CKAN `brisbane-bar-tide-gauge-near-real-time-data`). No state-wide keyless river JSON found for AU: Vic EMV events already carry flood warnings |
| Disasters | Severe storms/cyclones | `storms` (JTWC/global); BoM blocked | - | - | - | - | `storms` | - | |
| Disasters | Landslides, avalanche, drought | none | - | - | - | - | global | - | |
| Disasters | Heat waves | model `heat`, `extremes` | - | - | - | - | global | - | |
| Ocean | Waves (observed) | QLD Coastal Data System `https://apps.des.qld.gov.au/data-sets/waves/wave-7dayopdata.csv` | CSV (Hs, Hmax, Tp, Tz, SST, direction per site) | - | 30 min | CC BY 4.0 (CKAN `coastal-data-system-near-real-time-wave-data`, https://www.data.qld.gov.au/) | MISSING (buoys = NDBC only) | S | VERIFIED 200 text/csv 1.09 MB (9,017 rows, 7 days; Caloundra Hs 1.03 m, SST 25.8 C, stamped 02:50 11 Dec). Also first AU source of observed wave height AND water temperature. Cut to latest row per site in a Worker |
| Ocean | Waves/SST/currents (national) | IMOS / AODN ERDDAP and THREDDS (CC BY 4.0) | NetCDF / OGC | - | varies | CC BY 4.0 | MISSING | L | Not fetched (budget). Candidate for AU SST L3S and wave buoys; UNVERIFIED |
| Ocean | Tides | `world-tides` computed; Brisbane gauge above; BoM/MetOcean blocked; LINZ NZ key | - | - | - | - | `world-tides` | - | |
| Environment | Radiation | ARPANSA does not publish a live map | - | - | - | - | - | - | |
| Environment | Water/climate | `waterclimate` (existing) | - | - | - | - | existing | - | |

## 2. Top 15 gaps to build first (value x ease)

1. **JMA weather warnings for Japan** (add as `jp-jma-warnings` to `warnings`): `https://www.jma.go.jp/bosai/warning/data/warning/map.json`; polygons from JMA area codes (`.../const/area.json` + a municipal GeoJSON). Biggest official-alert gap; M, data already proven.
2. **JMA Kikikuru risk tiles (landslide, flood, inundation)**: `https://www.jma.go.jp/bosai/jmatile/data/risk/targetTimes.json` then `.../risk/{base}/immed0/{valid}/surf/{land|inund|flood}/{z}/{x}/{y}.png`. Fills "landslides" and "river floods" for Japan live. S.
3. **JMA Himawari tiles for Japan (2.5 min)**: `https://www.jma.go.jp/bosai/himawari/data/satimg/targetTimes_jp.json` + `B13/TBB` (IR), `B03/ALBD` (visible; path UNVERIFIED), `REP/ETC` (true color; UNVERIFIED). S.
4. **DEA Hotspots (Australia, Himawari)**: `https://hotspots.dea.ga.gov.au/geoserver/public/wfs?...typeName=public:hotspots_three_days&outputFormat=application/json`. CC BY 4.0. Fresher than FIRMS for bushfire season; S.
5. **QLD observed waves + sea temp**: `https://apps.des.qld.gov.au/data-sets/waves/wave-7dayopdata.csv` (CC BY 4.0). S, a Worker reduces 1 MB to ~30 rows.
6. **JMA thunder nowcast (Japan lightning proxy)**: `.../jmatile/data/nowc/targetTimes_N3.json`, element `thns`. S.
7. **JMA volcano alert levels**: names/coords from `https://www.jma.go.jp/bosai/volcano/const/volcano_list.json` (verified) + alert levels parsed from JMAXML `https://www.data.jma.go.jp/developer/xml/feed/extra.xml` (verified feed, 144 KB). M.
8. **JMA typhoon cone**: `https://www.jma.go.jp/bosai/typhoon/data/targetTc.json` (empty now; schema from `.../typhoon/data/{id}/specifications.json`: UNVERIFIED). S.
9. **Japan rail network + stations** (MLIT N02 zip, once, to R2 as GeoJSON): `https://nlftp.mlit.go.jp/ksj/gml/data/N02/N02-23/N02-23_GML.zip` (verified). Static, M. Same for OpenRailwayMap globally.
10. **Japan trains live + delays** via ODPT: needs Joe's key (see section 3). `https://api.odpt.org/api/v4/odpt:Train`, `odpt:TrainInformation`. M.
11. **Add ~25 extra keyless Japanese bus feeds** from `transit-feeds-asia.md` rows 8-12 and the gtfs-data.jp list. S per feed.
12. **Japan quakes with Shindo intensity**: `https://www.jma.go.jp/bosai/quake/data/list.json` or `https://api.p2pquake.net/v2/history?codes=551` (verified, check terms). S; improves `japan-earthquakes`.
13. **Japan snow-depth from AMeDAS** (already fetched for `stations`; extra field). S.
14. **GeoNet NZ felt reports**: `https://api.geonet.org.nz/intensity?type=reported` (verified, empty now). S.
15. **Open-Meteo bucket models for JP/AU**: `data/jma_msm/` (5 km), `data/bom_access_global/`. L, but it unlocks regional-quality wind/rain/temp for both countries in one job (and BoM's own model without scraping BoM).

Honorable mentions: Queensland air-quality XML (M), Brisbane Bar tide gauge TXT (S), Japan WBGT heat (seasonal; build before April), ARPANSA UV (S, licence conflict), NSW traffic fire/flood feeds (S).

## 3. Needs Joe (free keys; no sign-up done)

- **ODPT consumer key** (Japan): https://developer.odpt.org/ . Unlocks live train positions and delay/disruption info for JR East, Tokyo Metro, Toei, private railways, Osaka/Kyoto/Kobe and most big-city buses, plus station timetables. Without it only small-city buses.
- **Transport for NSW Open Data key**: https://opendata.transport.nsw.gov.au/ . Unlocks Sydney trains, metro, light rail, buses, ferries (vehicle positions + alerts) and NSW cameras.
- **PTV Melbourne key**: https://data-exchange.vicroads.vic.gov.au/ . Melbourne trains/trams/buses.
- Optional: Transperth (Perth) developer access; Auckland Transport https://dev-portal.at.govt.nz/ and Metlink Wellington https://opendata.metlink.org.nz/ for NZ.
- Licence confirmations (reading, not keys): ARPANSA UV (NC-ND conflict), JARTIC terms page, QLD/NSW air quality licence lines, Open-Meteo bucket terms.

## 4. Existing layers that look weak or empty for these countries

- `warnings`/`weather-warnings`: no JP and no AU feed at all (only NZ). Oceania page `oceania-weather-warnings` therefore shows only NZ alerts + Australian fire warnings.
- `au-fires`: only 4 of 8 states/territories (SA CFS file unavailable when tested, TAS/NT/ACT missing); AU "warnings" are fire only, no flood/storm. WA data is CC BY-ND (show unaltered).
- `radar` for Australia: only the satellite-rain fill; label it as an estimate. `australia-weather-radar` page promises radar: check wording.
- `stations`: AU/NZ have METAR only (BoM forbidden); likely sparse. Japan is dense (AMeDAS) but verify snow/sun fields shown.
- `rivers`: no AU, no JP, no NZ stations at all.
- `transit` Japan: 6 small-city bus feeds only (Tokyo/Osaka absent without ODPT key); no trains anywhere in JP/AU. AU has Brisbane, Adelaide, Cairns only (Sydney, Melbourne, Perth missing).
- `traffic` NSW only (no Vic, Qld, WA); no JP road layer.
- `buoys`/`waves`: NDBC buoys do not exist around Japan/Australia; observed waves/SST are missing (QLD CSV fixes Queensland only; no JMA/NOWPHAS open feed).
- `aq-stations`: verify whether any Japanese or Australian stations appear; if the source is OpenAQ-style, JP/AU coverage may be thin.
- `landslide-risk`: static global map; Japan can have live JMA risk tiles.
- `tsunami`/`volcanoes`: global only; Japan alert levels (JMA 1-5) and tsunami zones not shown.
- `satellite`/`infrared`: if they are GIBS daily/composite for AU/JP, the JMA 2.5-min Himawari tiles are a visible upgrade.

## 5. Source-check log (this session)

Verified OK (HTTP 200): JMA typhoon list (JSON, 2 B), JMA Himawari times list (58 KB) and tile (jpeg HEAD), JMA risk times (8 KB) and tile (png HEAD), JMA volcano list (20 KB), JMA wdist (2 KB, not waves), JMAXML extra feed (144 KB), P2PQuake (1.6 KB), Safecast (0.6 KB), MLIT N02 (zip HEAD), WBGT CSV (120 KB, stale/seasonal), DEA hotspots three_days (2 KB), ARPANSA UV XML (4.4 KB), QLD air XML (26 KB), QLD wave CSV (1.09 MB), NSW livetraffic incident JSON (341 KB), Open-Meteo bucket listing (10 KB), GeoNet intensity (empty), JARTIC endpoint (400 parameter error: alive).
Failed/UNVERIFIED: tetsudo.rti-giken.jp (timeout), Alert Hub au-bom-en (404), ACT GTFS-RT guess (404), `hotspots_six_hours` (not a layer), NSW air-quality POST (empty array, wrong site id), arpansa.gov.au/copyright (timeout; licence read from search snippets), data.qld.gov.au air-quality package (404), IMOS ERDDAP, SA CFS (not retried).
