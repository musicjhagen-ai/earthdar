# UK + Europe: map types, free sources, Earthdar gaps (checked 2026-12-10)

Method: read catalog-summary.md and the research notes, then made one real request per new source with UA `Mozilla/5.0 (compatible; site-check/1.0)`. "V" = verified today (status, type, size). "PRIOR" = verified in earlier research notes, not repeated. Licence quotes: the licence pages of EUMETSAT, EFFIS and TfL returned 403/404 to me today, so those licences are marked CONFIRM (my statement is from memory, not a quote). Needs-key sources are in section 4.

## 0. What Earthdar already has for UK/Europe (do not rebuild)
radar/hdradar (OPERA via LibreWXR; DE HD radar), uk-warnings, ie-warnings, `warnings` (MeteoAlarm + CAP: DE, NO, FI, IS, BY, AL...), uk-floods (England), uk-quakes, quakes (EMSC), gdacs, glofas, rivers (UK England EA, DE, PL), aq-stations (UK-AIR), aq-forecast + pollen (CAMS Europe), stations (METAR, IMGW, TAWES, SMN CH, SMHI, Buienradar), icon/ecmwf models, transit (NL, CZ, PL, FI, FR cities, ES Renfe), trains (FI + NO only), traffic (FI, NL), ships (Baltic/Finland only), traffic-cams, tides (NOAA + computed world-tides), waves (GFS-wave), buoys (NDBC), sst, snow (GIBS), no2, speed-cams (OSM).

## 1. Coverage matrix

| Category | Map type | Best source (URL) | Format | Key? | Update | License/ads | Earthdar status | Effort | Notes |
|---|---|---|---|---|---|---|---|---|---|
| Weather | Radar | OPERA via LibreWXR; DE DWD | tiles | no | 5-15 min | existing | `radar`, `hdradar` (DE only) | - | Only DE has a 1 km national picture. Norway/Switzerland/NL national radar not added (UNVERIFIED) |
| Weather | **Geostationary satellite over Europe/Africa** | EUMETView WMS `https://view.eumetsat.int/geoserver/ows` layers `mtg_fd:rgb_geocolour`, `mtg_fd:rgb_truecolour`, `mtg_fd:ir105_hrfi`, `mtg_fd:vis06_hrfi`, `msg_fes:rgb_airmass/dust/fog/ash/convection` (caps 282 KB, V) | WMS PNG | no | 10 min | EUMETSAT: free, attribution "Contains modified EUMETSAT data" (CONFIRM; page 403). Rate limit 20 req, 8 concurrent, no CORS: Worker tile proxy + cache | `satellite` is GOES+Himawari only. **MISSING for Europe** | M | Highest-value gap. Also gives airmass, dust, fog, ash, fire-temperature, cloud-phase RGBs |
| Weather | Satellite rain / clouds | GIBS (existing) | | no | | | `satrain`, `clouds` | - | ok |
| Weather | Warnings/alerts | MeteoAlarm + CAP + Met Office RSS | | no | | | `uk-warnings`, `ie-warnings`, `warnings` | - | Met Office warnings are at region centres, not polygons. Missing CAP: FR, IT, ES, NL, SE, DK, PL, CZ, AT, CH via MeteoAlarm legacy Atom (PRIOR, heavy) |
| Weather | Observations (stations) | Met Éireann `https://prodapi.metweb.ie/observations/dublin/today` (V 200 JSON 5 KB, per station); FMI WFS `https://opendata.fmi.fi/wfs?...multipointcoverage` (V 200 XML 193 KB); DMI `opendata.dmi.dk/v2/metObs` (V failed: got an EEA-style 503/000 page, UNVERIFIED today; PRIOR keyless); DWD POI (PRIOR); IMGW, TAWES, SMN, SMHI, Buienradar (built) | JSON/XML | no | 10-60 min | Met Éireann CC BY 4.0 (PRIOR); FMI CC BY 4.0 | `stations` has PL, AT, CH, SE, NL + METAR | M | **No UK, DE, FR, IE, DK, FI, NO obs beyond METAR.** UK has no keyless Met Office obs; METAR (88 stations) is the only one. Add FI, IE, DK, DE (cron to one JSON) |
| Weather | Rain gauges (observations) | EA `https://environment.data.gov.uk/flood-monitoring/id/stations?parameter=rainfall` (V 200 JSON; readings via `/id/measures`) | JSON | no | 15 min | OGL v3 (feed meta licence line, PRIOR); "Environment Agency real-time data API" credit | **MISSING** | S | ~1000 rain gauges, England. Cron join like rivers |
| Weather | Forecast models | ICON-EU, ECMWF open (built); MET Norway locationforecast `https://api.met.no/weatherapi/locationforecast/2.0/complete` (UA only, UNVERIFIED today) | | no | 1-6 h | CC BY 4.0 / NLOD | `icon`, `ecmwf`, `forecast` | - | ok |
| Weather | **Lightning (Europe)** | EUMETView `mtg_fd:li_afa` (V today: GetMap 200 image/png 1.6 KB, bbox Europe); DWD `dwd:Blitzdichte` WMS (PRIOR, CC BY 4.0); FMI WFS lightning (PRIOR) | WMS PNG | no | 5 min | EUMETSAT as above; DWD CC BY 4.0 | `lightning` is GOES only: **MISSING for Europe** | M | Same Worker proxy as satellite. Blitzortung is a no-go |
| Weather | UV index | per-point: MET Norway `ultraviolet_index_clear_sky` in locationforecast; grid: CAMS (account) | | UA / key | | | **MISSING** | M | Grid map needs Joe (CAMS ADS key) |
| Weather | Snow/ice | GIBS; Swiss SLF stations `https://measurement-api.slf.ch/public/api/imis/stations` (UNVERIFIED) | | no | | | `snow`, `snowdepth` | - | |
| Weather | Road weather | Finland Digitraffic road weather (PRIOR, CC BY 4.0, built in `traffic`?) | | no | | | partial FI | S | No keyless UK/DE road-weather found |
| Weather | Wildfire smoke | CAMS/GIBS | | | | | `smoke`, `aerosol` | - | |
| Trains | Live train positions | Finland Digitraffic (built), Entur Norway (built), Renfe ES (built); **NL via OVapi `gtfs.ovapi.nl` (built in transit)**; UK: none keyless (see section 4) | GTFS-RT | no | seconds | CC BY / CC0 | `trains` FI+NO only; `transit` has NL, ES, CZ, PL | S-M | Entur realtime now returns the **whole Norway fleet (buses, trams, ferries)**: `POST https://api.entur.io/realtime/v1/vehicles/graphql`, header `ET-Client-Name`, V 200 JSON 621 KB, query `{vehicles{vehicleId codespace{codespaceId} location{latitude longitude} line{lineRef}}}`. Add to `transit` |
| Trains | Delays / disruptions (London) | TfL `https://api.tfl.gov.uk/Line/Mode/tube,dlr,overground,elizabeth-line,national-rail/Status` (V 200 JSON 44 KB, CORS ok) | JSON | no (key optional) | 1 min | "Powered by TfL Open Data", commercial OK (PRIOR; page 403 today, CONFIRM) | **MISSING** | S | Line status coloured on a line map or station dots |
| Trains | Station boards | Swiss `https://transport.opendata.ch/v1/stationboard?station=Zurich` (V 200 JSON 21 KB); Belgium iRail `https://api.irail.be/liveboard/?station=...&format=json` (V 200 after redirect, 43 KB); DE `v6.db.transport.rest` (community wrapper; connection failed today, grey) | JSON | no | live | CH: data from opentransportdata.swiss (terms CONFIRM); iRail asks for a UA and attribution (CONFIRM) | **MISSING** | M | On-click boards for stations, not a bulk layer |
| Trains | Germany trip delays | `https://realtime.gtfs.de/realtime-free.pb` (V 200 protobuf, 20.4 MB, updated minute-by-minute) | GTFS-RT TripUpdate | no | 1 min | gtfs.de CC BY-SA/CC BY (PRIOR note says CC BY-SA, CONFIRM) | **MISSING** | L | 20 MB is too heavy per request: cron-reduce to delay-by-stop |
| Trains | Rail network + stations | OpenStreetMap via Geofabrik extracts in a pipeline job (not tested); OpenRailwayMap tiles gave 403 (PRIOR) | vector | no | weekly | ODbL, ads ok with credit | **MISSING** | M | Static lines + stations for UK/EU; also lets Trains layer show where lines are |
| Other transport | Buses/trams UK | BODS GTFS-RT `https://data.bus-data.dft.gov.uk/api/v1/gtfsrtdatafeed/` V 401 (key needed); TfL has no vehicle coordinates | | KEY | | | MISSING | - | Needs Joe (section 4) |
| Other transport | Buses/trams EU more | Prague, Kraków, Warsaw, NL, FR (built); not built yet: Belgium `https://data.gtfs.be/rt/belgium/vehiclepositions.pb` (PRIOR 1201 vehicles, licence restrictive), Vilnius/Kaunas/Sofia/Bucharest/Rome/Venice/Turin/Lisbon (PRIOR, licence unread), Helsinki-area Tampere/Turku (PRIOR) | GTFS-RT | no | 10 s | see transit-feeds.md section 2 | partial | S each | Add feeds whose licence is read: Turku Foli (CC BY), Szczecin-style rows already built |
| Other transport | Flights | existing `flights`, `airports` | | | | | existing | - | |
| Other transport | Ships (AIS) | Digitraffic Baltic (built, Finland box); Norway: Kystverket AIS TCP stream (UNVERIFIED, not tested); aisstream needs key | | no/KEY | live | NLOD (Kystverket; CONFIRM) | `ships` Finland only | M | UK/North Sea/Med have no keyless AIS. Norway AIS needs a Worker TCP socket |
| Other transport | Road traffic incidents + roadworks | Germany Autobahn API `https://verkehr.autobahn.de/o/autobahn/{road}/services/roadworks` (also `/warning`, `/closure`, `/webcam`, `/electric_charging_station`; V 200 JSON 356 KB for A1) | JSON | no | 5 min | Autobahn GmbH data, licence CONFIRM (DL-DE-BY expected) | `traffic` FI, NL only. **MISSING for DE** | S-M | ~100 autobahns: list at `/o/autobahn/`. Also gives webcams for `traffic-cams` |
| Other transport | Traffic cameras London | TfL JamCams `https://api.tfl.gov.uk/Place/Type/JamCam` (V 200 JSON 1.1 MB: coordinates + image URLs, ~900 cams) | JSON | no | image 5 min | TfL open data terms (CONFIRM) | check `traffic-cams` list | S | Likely not in `traffic-cams`; verify before building |
| Other transport | Road traffic incidents UK/FR/ES | National Highways, Bison Futé: not verified | | | | | MISSING | - | UNVERIFIED (not tested within budget) |
| Natural disasters | Earthquakes | EMSC (built), BGS (built) | | | | | existing | - | |
| Natural disasters | Volcanoes | global volcanoes; Iceland IMO | | | | | `volcanoes` | - | |
| Natural disasters | Floods warnings | EA England (built); SEPA Scotland, NRW Wales: no keyless warnings feed found | | | | | `uk-floods` England only | M | Scotland/Wales warnings MISSING |
| Natural disasters | **River levels beyond England/DE/PL** | France Hub'Eau `https://hubeau.eaufrance.fr/api/v2/hydrometrie/observations_tr?grandeur_hydro=H&size=...` (V 206 JSON; 15.8 M readings in the history; header needs `Accept: application/json`; v1 gave 403 to curl); SEPA KiWIS (PRIOR 400 stations); OPW Ireland `https://waterlevel.ie/geojson/latest/` (PRIOR 743 KB); SMHI hydro (PRIOR 697); NL Rijkswaterstaat: legacy `waterwebservices.rijkswaterstaat.nl` now 301 to a migration page: UNVERIFIED | JSON/GeoJSON | no | 15 min | Hub'Eau Licence Ouverte 2.0 (CONFIRM); OPW CC BY 4.0; SEPA CONFIRM | `rivers` | M each | Add FR first (Licence Ouverte), then IE, Scotland, SE |
| Natural disasters | **Wildfires Europe (burnt areas, fire danger)** | EFFIS WMS `https://maps.effis.emergency.copernicus.eu/effis` (V 200 caps 91 KB): `mf010.fwi` (Fire Weather Index), `mf010.ffmc/dmc/dc/isi/bui`, `modis.ba.poly` (burnt areas), `effis.nrt.ba.poly` | WMS | no | daily | Copernicus/EFFIS: free reuse with credit "EFFIS, Copernicus Emergency Management Service" (legal notice URL 404 today: CONFIRM) | `firewx` is global HDW; **EFFIS MISSING** | S | Easiest big gain: add tabs FWI / burnt areas to `firewx`/`fire-perimeters` |
| Natural disasters | Severe storms / European windstorms | MeteoAlarm warnings (built); no open storm-track feed for named windstorms | | | | | MISSING (no source) | - | Offer a curated "named storm" page later |
| Natural disasters | Landslides | global landslide hazard (built) | | | | | `landslide-risk` | - | |
| Natural disasters | **Avalanche bulletins** | EAWS per-region bulletins `https://static.avalanche.report/eaws_bulletins/2026-12-10/2026-12-10-AD.json` and `...-AT-02.de.json` (V directory listing 200, files present; polygons via `https://static.avalanche.report/eaws_pbf/` vector tiles V 200); Switzerland SLF CAAML `https://aws.slf.ch/api/bulletin/caaml/en/json` (V 200 JSON 2.2 MB); Norway Varsom `https://api01.nve.no/hydrology/forecast/avalanche/v6.3.0/api/AvalancheWarningByRegion/Simple/{region}/1/{from}/{to}` (V 200 JSON, "Trollheimen danger 3") | JSON | no | daily | EAWS CC BY 4.0 (avalanche.report; CONFIRM wording); Varsom NLOD; SLF open data credit | **MISSING** | M | Danger level 1-5 by region polygon. Seasonal and very popular |
| Natural disasters | Drought | EDO WMS `https://drought.emergency.copernicus.eu/api/wms` V 502 today (UNVERIFIED) | WMS | no | 10 d | Copernicus | `drought-world` global | M | retry later |
| Natural disasters | Heat waves | heat stress (built), MeteoAlarm | | | | | `heat` | - | |
| Natural disasters | Space weather | aurora etc. | | | | | existing | - | |
| Ocean | **Buoys, waves (Ireland)** | Marine Institute ERDDAP `https://erddap.marine.ie/erddap/tabledap/IWBNetwork.json?station_id,longitude,latitude,time,WaveHeight,Hmax,SeaTemperature,WindSpeed&time>=now-3hours` (V 200 JSON 727 B for a 3 h window; variables also WavePeriod, Gust, AtmosphericPressure, salinity) | JSON | no | 10 min | Marine Institute: CC BY 4.0 (CONFIRM) | `buoys` is NDBC only. **UK/IE/EU MISSING** | S | Irish Weather Buoy Network; add as a source in `buoys`. UK CEFAS WaveNet / CCO: UNVERIFIED |
| Ocean | **Tide gauges UK** | EA tide gauges `https://environment.data.gov.uk/flood-monitoring/id/stations?type=TideGauge` (V 200 JSON); Norway Kartverket `https://vannstand.kartverket.no/tideapi.php?tide_request=locationdata&lat=60&lon=5&datatype=obs...` (V 200 XML 3 KB, observed + predicted) | JSON/XML | no | 15 min | EA OGL v3; Kartverket CC BY 4.0 (CONFIRM) | `tides` NOAA, `world-tides` computed | S | Live observed UK sea level; UKHO Admiralty restricts commercial use (do not use) |
| Ocean | Water temperature | `sst` (GIBS); Irish buoys above | | | | | existing | - | |
| Ocean | Waves | GFS-wave (built) | | | | | existing | - | |
| Environment | Air quality stations | UK-AIR (built); Germany UBA `https://www.umweltbundesamt.de/api/air_data/v2/...` V 301 (needs the right path; PRIOR 493 stations); EEA `air.discomap.eea.europa.eu` V 503 maintenance page today | | no | hourly | UBA DL-DE-BY (CONFIRM); EEA free with credit | `aq-stations` UK only in Europe | M | EEA/UBA would fill the rest of Europe (UNVERIFIED today) |
| Environment | Pollen | CAMS (built) | | | | | `pollen` | - | |
| Environment | **Bathing water quality** | UK EA `https://environment.data.gov.uk/doc/bathing-water.json` (V 429 rate-limited twice: reachable but blocked by repeated requests; UNVERIFIED data); EU EEA bathing water `water.discomap.eea.europa.eu/.../BathingWater_Dyna_WM/MapServer` V 503 | JSON/ArcGIS | no | season | OGL v3 / EEA | **MISSING** | M | Do one cached pull per day (EA says use bulk download) |
| Environment | **Radiation** | BfS ODL `https://www.imis.bfs.de/ogc/opendata/ows` (PRIOR 1,673 probes, hourly, CONFIRM); EURDEP: not found | WFS | no | hourly | CONFIRM | **MISSING** | S | Germany only; EURDEP Europe-wide not found keyless |
| Environment | Carbon intensity of electricity (UK) | `https://api.carbonintensity.org.uk/regional` (PRIOR) | JSON | no | 30 min | CC BY 4.0 | MISSING | S | Nice extra for `energy` pages |
| Environment | Storm-overflow / sewage releases (UK) | water-company APIs need keys/accounts | | KEY | | | MISSING | - | Joe/UK interest high, but needs per-company keys (section 4) |

## 2. Top 15 gaps to build first (value x ease)

1. **Europe satellite (MSG/MTG GeoColour + IR + airmass/dust/fog RGBs)**: WMS `https://view.eumetsat.int/geoserver/ows?service=WMS&version=1.3.0&layers=mtg_fd:rgb_geocolour` via a cached Worker tile proxy (no CORS, 20 req limit).
2. **Europe lightning**: same proxy, layer `mtg_fd:li_afa`; add DWD `dwd:Blitzdichte` for Germany.
3. **EFFIS fire layers** (FWI + burnt areas): `https://maps.effis.emergency.copernicus.eu/effis` layers `mf010.fwi`, `modis.ba.poly`, `effis.nrt.ba.poly`.
4. **Avalanche danger** (Alps + Norway + Switzerland): EAWS `https://static.avalanche.report/eaws_bulletins/{date}/{date}-{REGION}.json`, polygons from `eaws_pbf`; Varsom `api01.nve.no/.../AvalancheWarningByRegion/Simple/{id}/1/{from}/{to}`; SLF `aws.slf.ch/api/bulletin/caaml/en/json`.
5. **Norway whole fleet in Transit**: Entur GraphQL `vehicles` (621 KB, header `ET-Client-Name`).
6. **Irish buoys** (waves, SST, wind) into `buoys`: `erddap.marine.ie` table `IWBNetwork`.
7. **UK tide gauges** (EA `type=TideGauge`) as a live tides source.
8. **France river gauges** (Hub'Eau `observations_tr`, `Accept: application/json`) into `rivers`.
9. **London status layer** (TfL line status) + **JamCams** (900 cameras).
10. **UK rain gauges** from EA `parameter=rainfall`.
11. **Germany roadworks/closures/warnings** from Autobahn API (+ webcams).
12. **Observation networks**: Met Éireann, FMI, DMI, DWD in one cron JSON for `stations` (UK has nothing keyless beyond METAR).
13. **Rail network + stations** for Europe from OSM extracts (static pipeline).
14. **Ireland OPW + SEPA Scotland** river gauges (waterlevel.ie GeoJSON, SEPA KiWIS).
15. **Bathing water** (EA + EEA) once the 429/503 clear; one cached daily pull.

## 3. Existing layers that look weak for UK/Europe
- `satellite` and `lightning`: American satellites only, so Europe/Africa show GIBS polar passes and no flashes.
- `trains`: bounding boxes only cover Finland and Norway; the UK, Germany, France, Italy and Spain have no live trains besides Renfe commuter trains in `transit`.
- `ships`: Finland box only; nothing for the North Sea, English Channel, Mediterranean.
- `uk-warnings`: Met Office RSS has no geometry, drawn at region centres; the MeteoAlarm feed is the polygon route. Scotland/Wales flood warnings are absent from `uk-floods` (England only).
- `rivers`: England, DE, PL, US, CA only; no FR, IE, SCT, WLS, NL, SE (SMHI), CZ, AT, CH.
- `stations`: no UK, DE, FR, IE, FI, DK, NO network (METAR only); `aq-stations` has UK only in Europe.
- `buoys` and `tides`: NOAA-centric; no European buoy/tide network; `world-tides` is computed, not observed.
- `traffic` and `traffic-cams`: Finland/NL only (cameras: check whether TfL and Autobahn are in).
- `transit`: no UK (needs BODS key) and no Germany, Norway, Sweden, Italy, Belgium.
- `firewx`: global HDW only; EFFIS FWI is the European official index.

## 4. Needs Joe (free key or account) or blocked
- UK buses: Bus Open Data Service key, sign-up `https://data.bus-data.dft.gov.uk/account/signup/` (V 401 without key).
- UK trains: Rail Data Marketplace (Darwin/Network Rail feeds), account at `https://raildata.org.uk/`; Realtime Trains needs an account.
- UK weather obs/radar/forecast: Met Office DataHub `https://datahub.metoffice.gov.uk/` (free tier, key).
- Norway observations: MET Frost client id `https://frost.met.no/auth/requestCredentials.html`.
- Netherlands: KNMI Data Platform key `https://developer.dataplatform.knmi.nl/`; NS API key.
- Sweden: Trafiklab key `https://www.trafiklab.se/`; Trafikverket key.
- France: Météo-France portal key `https://portail-api.meteofrance.fr/`.
- Ireland buses: NTA GTFS-R key `https://developer.nationaltransport.ie/`.
- CAMS UV/UV grid and EFAS data: Copernicus account `https://ads.atmosphere.copernicus.eu/`.
- Norway Barentswatch AIS: client credentials `https://www.barentswatch.no/`.
- Licences to confirm in writing: EUMETSAT (EUMETView ads), EFFIS, TfL, Autobahn, Hub'Eau, gtfs.de (pages blocked me today).

## 5. Verification log (2026-12-10)
V = status/type/size as returned: EUMETView GetMap li_afa 200 image/png 1,636 B; EUMETView caps 200 xml 282 KB; EFFIS caps 200 xml 91 KB; TfL JamCam 200 json 1.1 MB; TfL Status 200 json 44 KB; Autobahn A1 roadworks 200 json 356 KB; Entur vehicles 200 json 621 KB; SLF 200 json 2.2 MB; Varsom 200 json 441 B; avalanche.report listings 200 html (files `2026-12-10-AD.json` present); EA stations rainfall 200 json 2.5 KB; EA TideGauge 200 json 2.4 KB; Hub'Eau v2 206 json 1.4 KB; Marine Institute ERDDAP 200 json 727 B; Kartverket tide 200 xml 3.2 KB; Met Éireann observations 200 json 5.4 KB; FMI WFS 200 xml 193 KB; transport.opendata.ch 200 json 21 KB; iRail 200 json 43 KB; gtfs.de realtime 200 protobuf 20.4 MB; BODS 401; EA bathing 429 (twice); EEA discomap 503 (maintenance); EDO WMS 502; DMI and db.transport.rest connection failed; UBA 301; Rijkswaterstaat legacy 301 to migration page.
