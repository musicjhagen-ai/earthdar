# Earthdar: hazard and other data sources (research, 2026-11-30)

Method: every URL below was called with `curl -s -m 30 -H "Origin: https://earthdar.com"` on 2026-11-30. VERIFIED = real data came back in that call. UNVERIFIED = not reached, key needed, or only read from docs. "CORS yes" means the response carried `Access-Control-Allow-Origin` (`*` unless noted); "no" means the browser cannot call it directly, so route it through the Cloudflare Worker (cache it there anyway, which is also the polite thing to do).

License shorthand: PD = public domain / US gov work; OGL = UK Open Government Licence v3; CC BY = attribution only, commercial OK. "Ads OK?" is judged for an ad-supported site.

Important blockers found (details in tables):
- **Open-Meteo free API is non-commercial only and sites with ads count as commercial** (quote: "Websites or apps that have subscriptions or display advertisements" = commercial use). Data itself is CC BY 4.0, but the free API endpoint is off limits for an ad-supported site. Needs the paid Standard plan.
- **Blitzortung**: raw strike data is for station contributors, "for all non-commercial purposes". Blocks ads.
- **OpenSky**: "Any use by a for-profit or commercial entity requires written permission", and "operational use of the REST API in any live product" needs a written license. Blocks ads and live products.
- **adsb.fi**: "personal, non-commercial use only". Blocks ads.
- **Smithsonian GVP weekly report pages** return a 403 bot-check to scripted clients (the GeoServer WFS works).
- **Electricity Maps** free tier is personal/non-commercial (not fetched, see row), paid for commercial.
- **PurpleAir, OpenAQ, AirNow, AQICN, FIRMS, eBird, Windy webcams, AIS, Trafiklab, Digitransit**: free key needed. AIS must be server side (browser connections are not permitted).

---

## 1. Earthquakes, tsunami, shakemaps

| Source | URL / template | Format | Cadence | License / terms | Attribution | CORS | Status |
|---|---|---|---|---|---|---|---|
| EMSC / SeismicPortal FDSN | `https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=500&minmag=2.5&orderby=time` (GeoJSON; also `starttime`, `minlat` etc.) | GeoJSON, 1 event ~600 B | Near real time (minutes) | Catalog metadata JSON-LD says `license: CC BY 4.0` | "Source: EMSC (www.emsc-csem.org)" | yes (`*`) | VERIFIED |
| EMSC websocket | `wss://www.seismicportal.eu/standing_order/websocket` (demo page https://www.seismicportal.eu/realtime.html loads, 200) | JSON push per event | Seconds | Same CC BY 4.0 | same | not tested as socket (HTTP GET gives 405, expected) | UNVERIFIED (socket handshake not run; page + endpoint exist) |
| EMSC felt reports (LastQuake) | No public felt-report JSON found; `emsc-csem.org/service/rss/rss.php?typ=emsc` is 404. Felt counts only on the web UI/app | n/a | n/a | n/a | n/a | n/a | UNVERIFIED (no keyless API found) |
| USGS (already in) + ShakeMap | `https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&minmagnitude=5&producttype=shakemap` ; per-event shakemap products listed in each feature's `detail` URL (contours GeoJSON, `cont_mi.json`) | GeoJSON | 1-5 min | PD (USGS). "Credit USGS" requested | "Earthquake data: USGS" | yes (`*`) | VERIFIED (query); contour URLs not individually fetched |
| GFZ GEOFON | `https://geofon.gfz-potsdam.de/fdsnws/event/1/query?format=text&limit=100` | pipe text (`format=geojson` rejected, 400) | Minutes | GEOFON data CC BY 4.0 (stated on site, not re-quoted) | "GEOFON, GFZ Potsdam" | **no** | VERIFIED (text); proxy it; EMSC already aggregates it |
| GeoNet NZ | `https://api.geonet.org.nz/quake?MMI=3` (MMI -1..8), also `/quake/{id}` | GeoJSON | ~1 min | Page: "licensed under CC BY 3.0 NZ" | "GeoNet / Earth Sciences New Zealand, CC BY 3.0 NZ" | yes (`*`) | VERIFIED (28 KB, live quakes) |
| INGV Italy | `https://webservices.ingv.it/fdsnws/event/1/query?format=text&limit=100` (GeoJSON not tested) | pipe text | Minutes | Site: "licensed under CC BY 4.0" | "INGV (CC BY 4.0)" | yes (`*`) | VERIFIED |
| JMA quake list | `https://www.jma.go.jp/bosai/quake/data/list.json` (390 KB) ; per-event JSON via `json` field; intensity-by-prefecture | JSON (Japanese text) | ~1 min | JMA Public Data License v1.0 (CC BY 4.0 compatible): "must cite the source", edited content must say it was edited | "Source: Japan Meteorological Agency website" | yes (`*`) | VERIFIED |
| JMA tsunami | `https://www.jma.go.jp/bosai/tsunami/data/list.json` | JSON | on events | same PDL | same | yes (`*`) | VERIFIED (list current, 4 KB) |
| PTWC / NOAA tsunami | `https://www.tsunami.gov/events/xml/PHEBAtom.xml` (Hawaii PTWC), `.../PAAQAtom.xml` (Alaska NTWC) | Atom + georss | on events | PD (NOAA/NWS: "public domain ... may be used without charge for any lawful purpose" if not implying endorsement) | "NOAA / NWS Tsunami Warning Centers" | **no** | VERIFIED |
| NWS tsunami products | `https://api.weather.gov/products/types/TSU` | JSON-LD | on events | PD | NWS | yes | VERIFIED |

Notes: use EMSC as the global backbone (it merges GFZ, INGV and many others), USGS for US, JMA/GeoNet for local detail. Typo check: the working INGV host is `webservices.ingv.it`.

## 2. Volcanoes

| Source | URL / template | Format | Cadence | License | Attribution | CORS | Status |
|---|---|---|---|---|---|---|---|
| USGS elevated volcanoes | `https://volcanoes.usgs.gov/hans-public/api/volcano/getElevatedVolcanoes` | JSON (alert level, color code, notice) | On change | PD (USGS) | "USGS Volcano Hazards Program" | yes (`*`) | VERIFIED |
| USGS all US volcanoes + status | `https://volcanoes.usgs.gov/vsc/api/volcanoApi/vhpstatus` (95 KB, lat/long, vnum, status) | JSON | On change | PD | same | yes (`*`) | VERIFIED |
| Smithsonian GVP volcano list | `https://webservices.volcano.si.edu/geoserver/GVP-VOTW/wfs?service=WFS&version=2.0.0&request=GetFeature&typeName=GVP-VOTW:Smithsonian_VOTW_Holocene_Volcanoes&outputFormat=application/json` (also `E3WebApp_Eruptions1960`) | GeoJSON (WFS) | Static + eruption table updates | Smithsonian terms (not retrieved; GVP says data free for non-commercial reuse with credit; confirm before ads) | "Global Volcanism Program, Smithsonian Institution" | **no** | VERIFIED data; license UNVERIFIED, bring in via Worker |
| GVP Weekly Volcanic Activity Report | `https://volcano.si.edu/news/WeeklyVolcanoRSS.xml` | RSS | Weekly (Wed) | same | same | no | UNVERIFIED (403 "Smithsonian request verification" bot wall to curl) |
| VAAC ash advisories | NOAA OSPO list `https://www.ospo.noaa.gov/products/atmosphere/vaac/messages.html` (loads, 155 KB HTML; per-advisory text and KML/graphics links); Washington VAAC feed; other VAACs (Anchorage, Tokyo, Toulouse, London, Darwin) each have own pages. Darwin is blocked behind BoM anti-scrape | HTML / KML / text | Event driven | NOAA PD; other VAACs vary | "NOAA/NWS Washington VAAC" etc. | partly (`Access-Control-Allow-Origin: earth.google.com` only) | VERIFIED page, UNVERIFIED structured feed. No clean global GeoJSON found. |
| Copernicus | Emergency Management Service volcano maps (Mapping) are event PDFs/vectors via https://emergency.copernicus.eu; no live volcano feed found | n/a | n/a | Copernicus free, full and open | "Contains Copernicus ..." | n/a | UNVERIFIED |
| NASA EONET | `https://eonet.gsfc.nasa.gov/api/v3/events?status=open&category=volcanoes` (also wildfires, severeStorms, seaLakeIce, floods, dustHaze) | JSON/GeoJSON | ~hourly | NASA open data (no key, no stated rate limit) | "NASA EONET" | yes (`*`) | VERIFIED (events returned, wildfire Dugger AL) |

## 3. Wildfires, hotspots, smoke

| Source | URL / template | Format | Cadence | License / terms | Attribution | CORS | Status |
|---|---|---|---|---|---|---|---|
| NASA FIRMS area API | `https://firms.modaps.eosdis.nasa.gov/api/area/csv/{MAP_KEY}/VIIRS_SNPP_NRT/world/1` (country: `/api/country/csv/...`) | CSV | ~3 h latency (NRT) | Free MAP_KEY; limit "5000 transactions / 10-minute interval"; NASA open data | "NASA FIRMS" (acknowledge LANCE/FIRMS) | **no** | UNVERIFIED with key (DEMO_KEY gave "Invalid MAP_KEY"); endpoint and key rules confirmed. Get a free key at firms.modaps.eosdis.nasa.gov/api |
| FIRMS public 24 h CSV (no key) | `https://firms.modaps.eosdis.nasa.gov/data/active_fire/noaa-20-viirs-c2/csv/J1_VIIRS_C2_Global_24h.csv` (6.3 MB, lat/lon/frp/confidence). Same pattern for `suomi-npp-viirs-c2`, `noaa-21-viirs-c2`, `modis-c6.1` | CSV | updated every ~hour (3 h latency) | NASA open | "NASA FIRMS" | **no** | VERIFIED (6.3 MB real rows). Cache in a Worker/KV, convert to tiles or JSON. NPP file returned only a header at call time, so use J1 or NOAA-21 |
| FIRMS WMS/WFS | `https://firms.modaps.eosdis.nasa.gov/mapserver/wfs/Canada/{MAP_KEY}/?SERVICE=WFS&REQUEST=GetCapabilities` (capabilities returned with DEMO_KEY) | OGC | NRT | same | same | yes (`*`) | VERIFIED capabilities, data layer needs real key |
| NASA GIBS hotspot tiles | `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/{layer}/default/{date}/GoogleMapsCompatible_Level{n}/{z}/{y}/{x}.png` (e.g. `VIIRS_SNPP_Thermal_Anomalies_375m_All`; my test tile 400 because the date/zoom was out of range, capabilities XML 5.8 MB loads) | PNG tiles (WMTS) | Daily | NASA: free, full and open | "NASA GIBS / Worldview" | yes (`*`) | VERIFIED service (true color tile 200 OK; fire layer needs a valid date/level) |
| EFFIS (Europe) | WMS `https://maps.effis.emergency.copernicus.eu/gwis?service=WMS&request=GetCapabilities` ; WFS `https://maps.effis.emergency.copernicus.eu/effis?service=WFS&request=GetCapabilities` | WMS/WFS | Daily | Copernicus EFFIS: legal-notice page not parsed; EU content generally CC BY 4.0 reuse incl. commercial | "EFFIS, European Commission / Copernicus" | yes (`*`) | VERIFIED capabilities; license text UNVERIFIED |
| GWIS (global) | `https://maps.wild-fire.eu/gwis?service=WFS&request=GetCapabilities` | WFS | Daily | same family | "GWIS (JRC/Copernicus)" | yes (`*`) | VERIFIED capabilities |
| CWFIS Canada | WFS `https://cwfis.cfs.nrcan.gc.ca/geoserver/public/ows?service=WFS&version=2.0.0&request=GetFeature&typeName=public:hotspots_last24hrs&outputFormat=application/json` | GeoJSON (coords in EPSG:3978; add `srsName=EPSG:4326`) | Hourly | Canada Open Government Licence (commercial OK) | "Natural Resources Canada, CWFIS" | yes (`*`) | VERIFIED data (coords not lon/lat by default) |
| NIFC US perimeters | `https://services3.arcgis.com/T4QMspbfLg3qTGWY/arcgis/rest/services/WFIGS_Interagency_Perimeters_Current/FeatureServer/0/query?where=1%3D1&outFields=*&f=geojson` (500 KB for 2 rows with transfer limit; use `resultRecordCount` or `geometryPrecision`) | GeoJSON | ~15 min | US gov: public domain | "NIFC WFIGS" | yes (`*`) | VERIFIED |
| Australia NSW RFS | `https://www.rfs.nsw.gov.au/feeds/majorIncidents.json` | GeoJSON | ~5 min | NSW RFS terms not fetched (CC BY 4.0 commonly) | "NSW Rural Fire Service" | yes (`*`) | VERIFIED data, license UNVERIFIED |
| Australia Victoria | `https://emergency.vic.gov.au/public/events-geojson.json` (99 KB, incl. fires, floods) | GeoJSON | ~1 min | Vic gov (CC BY 4.0 typical) | "Emergency Management Victoria" | yes (`*`) | VERIFIED data, license UNVERIFIED |
| Cal Fire | `https://www.fire.ca.gov/umbraco/api/IncidentApi/List?inactive=false` | JSON | ~hourly | Cal Fire | | no | VERIFIED but empty in winter (`[]`) |
| Smoke (HMS) | NOAA HMS KML/shapefile index `https://satepsanone.nesdis.noaa.gov/pub/FIRE/web/HMS/Smoke_Polygons/KML/` (daily KML files) | KML/SHP | Daily | NOAA PD | "NOAA HMS" | no | VERIFIED directory; one KML file not fetched |
| Smoke / AQ model | Open-Meteo/CAMS PM2.5/AOD (see air quality) | | | | | | |

## 4. Tropical cyclones

| Source | URL / template | Format | Cadence | License | Attribution | CORS | Status |
|---|---|---|---|---|---|---|---|
| NHC active storms | `https://www.nhc.noaa.gov/CurrentStorms.json` | JSON (returns `{"activeStorms": []}` right now, no storms active) | 6 h / ad hoc | NOAA PD | "NOAA / National Hurricane Center" | **no** | VERIFIED (empty) |
| NHC cone/track GIS | ArcGIS REST `https://mapservices.weather.noaa.gov/tropical/rest/services/tropical/NHC_tropical_weather/MapServer` (metadata loads; layers contain forecast points, tracks, cones, watches/warnings; query `.../MapServer/{layer}/query?where=1=1&f=geojson`) ; KML `https://www.nhc.noaa.gov/gis/kml/nhc_active.kml`, archive `https://www.nhc.noaa.gov/gis/forecast/archive/` | ArcGIS JSON/GeoJSON, KMZ, shp | 3-6 h | NOAA PD | same | yes (the MapServer echoes the Origin; KML `*`) | VERIFIED service; cone layers not fetched (no active storm to compare) |
| JTWC | `https://www.metoc.navy.mil/jtwc/jtwc.html` and warning text products returned 403 to curl | text/HTML | 6 h | US Navy | | no | UNVERIFIED (blocked). Use GDACS or IBTrACS instead |
| IBTrACS active | `https://www.ncei.noaa.gov/data/international-best-track-archive-for-climate-stewardship-ibtracs/v04r01/access/csv/ibtracs.ACTIVE.list.v04r01.csv` (36 KB) ; also `ibtracs.last3years.list...csv`, NetCDF/shp | CSV | Several times daily | NOAA open; IBTrACS data free | "NOAA NCEI IBTrACS" | yes (`*`) | VERIFIED |
| GDACS tropical cyclone | `https://www.gdacs.org/gdacsapi/api/events/geteventlist/SEARCH?eventlist=TC&fromdate=2026-11-01` ; geometry (track, cone/wind swath): `https://www.gdacs.org/gdacsapi/api/polygons/getgeometry?eventtype=TC&eventid={id}&episodeid={ep}` (176 KB) | GeoJSON | ~hourly | Disclaimer page not captured. GDACS is a UN/EC joint system; reuse terms must be confirmed in writing before ads | "GDACS (UN OCHA / European Commission JRC)" | yes (`*`) | VERIFIED data; license UNVERIFIED |
| JMA typhoons | `https://www.jma.go.jp/bosai/typhoon/data/targetTc.json` (pattern of JMA bosai; not fetched). Other JMA bosai JSON verified above | JSON | 3-6 h | JMA PDL (cite source) | "Japan Meteorological Agency" | likely yes | UNVERIFIED path |
| ECMWF tracks | Open data `https://data.ecmwf.int/forecasts/` (directory loads). Tropical cyclone tracks are BUFR/CSV files in the `ifs/0p25` folders (e.g. `.../ifs/0p25/enfo/..._tf`); needs a parser | BUFR/GRIB | 6-12 h | CC BY 4.0 (ECMWF Open Data) | "Contains ECMWF open data, CC BY 4.0" | no | UNVERIFIED (directory only; hard to parse) |

## 5. Lightning

| Source | URL / template | Format | Cadence | License | Attribution | CORS | Status |
|---|---|---|---|---|---|---|---|
| Blitzortung | `https://data.blitzortung.org/Data/Protocols/` reachable; websockets `wss://ws1.blitzortung.org` etc. (public maps use them) | JSON/WS | seconds | Site: "The station owners can use the raw data for all non-commercial purposes", no data access for non-contributors; commonly interpreted as no commercial/redistribution | "Blitzortung.org" | no | UNVERIFIED and **license blocker for ads**. Do not use without written permission |
| NOAA GLM (GOES Geostationary Lightning Mapper) | NOAA open data on AWS S3 `s3://noaa-goes19/GLM-L2-LCFA/` (netCDF, 20 s files; not fetched here); NOAA nowCOAST/NESDIS tile services | netCDF | 20 s | NOAA PD | "NOAA/NASA GOES-R GLM" | n/a | UNVERIFIED (not called). Realistic path: server-side convert flashes to GeoJSON in Worker/cron, or use GIBS GLM layer if present |
| EUMETSAT MTG LI | `https://api.eumetsat.int` Data Store (free registration + key) | netCDF | 10 s | EUMETSAT free for all users, attribution; real-time license nuance | "EUMETSAT" | no | UNVERIFIED (key needed) |
| Note | There is no good keyless, ad-OK live global strike feed. Simplest legal option: GLM-derived server-side GeoJSON (Americas + Atlantic + Pacific) and MTG LI (Europe/Africa) via EUMETSAT key | | | | | | |

## 6. Floods, rivers, drought

| Source | URL / template | Format | Cadence | License | Attribution | CORS | Status |
|---|---|---|---|---|---|---|---|
| USGS Water Services (NWIS) | `https://waterservices.usgs.gov/nwis/iv/?format=json&bBox=-83,36.5,-81,38.5&parameterCd=00060&siteStatus=active` ; new OGC API `https://api.waterdata.usgs.gov/ogcapi/v0/collections/monitoring-locations/items?f=json` | JSON/GeoJSON | 15 min | PD | "USGS" | yes (`*`) | VERIFIED both |
| UK Environment Agency | floods `https://environment.data.gov.uk/flood-monitoring/id/floods` ; stations `.../id/stations` ; readings `.../id/measures` | JSON-LD | 15 min | OGL v3; statement required | "This uses Environment Agency flood and river level data from the real-time data API (Beta)" | yes (`*`) | VERIFIED |
| Canada WSC / hydrometric | `https://api.weather.gc.ca/collections/hydrometric-stations/items?limit=1&f=json` (also `hydrometric-realtime`) | GeoJSON | 5-60 min | ECCC End-use Licence v2.1.1: "worldwide, royalty-free ... including for commercial purposes" | "Environment and Climate Change Canada" | yes (`*`) | VERIFIED |
| Open-Meteo Flood (GloFAS river discharge) | `https://flood-api.open-meteo.com/v1/flood?latitude=51&longitude=0&daily=river_discharge` | JSON | daily | **Free = non-commercial only**; data CC BY 4.0; paid plan for ads | "Open-Meteo.com, GloFAS (Copernicus/ECMWF)" | yes | VERIFIED; **blocks ads on free tier** |
| GloFAS WMS | `https://ows.globalfloods.eu/glofas-ows/ows.py?service=WMS&request=GetCapabilities` (152 KB) | WMS | daily | Copernicus EMS free/open | "Contains modified Copernicus Emergency Management Service information" | yes (`*`) | VERIFIED capabilities |
| GDACS floods | same API: `...geteventlist/SEARCH?eventlist=FL` ; also `DR`, `VO`, `WF`, `EQ` | GeoJSON | hourly | see GDACS caveat | | yes | VERIFIED data (136 KB mixed events) |
| NASA EONET floods | `https://eonet.gsfc.nasa.gov/api/v3/events?category=floods&status=open` | JSON | | NASA open | | yes | VERIFIED |
| EFAS | via Copernicus (EFAS public map WMS under `european-flood.emergency.copernicus.eu`) | WMS | | free for operational partners; public map open | | | UNVERIFIED |
| Australia BoM water | `http://www.bom.gov.au/waterdata/` | | | BoM blocks scraping: "does not support web scraping" | | no | UNVERIFIED (403). Use state feeds, e.g. Victoria above |
| US Drought Monitor | `https://droughtmonitor.unl.edu/data/json/usdm_current.json` (14.9 MB!) ; weekly files `usdm_YYYYMMDD.json` ; WMS also | GeoJSON | weekly (Thu) | US gov / UNL: free, cite source | "U.S. Drought Monitor (NDMC, USDA, NOAA)" | yes (`*`) | VERIFIED but huge; simplify polygons server-side. Dated file 20261124 returned the same size, check date logic |
| NASA GIBS | see section 3 | | | | | yes | VERIFIED |

## 7. Air quality, pollen, UV

| Source | URL / template | Format | Cadence | License | Attribution | CORS | Status |
|---|---|---|---|---|---|---|---|
| Open-Meteo Air Quality (+pollen, UV) | `https://air-quality-api.open-meteo.com/v1/air-quality?latitude=34&longitude=-118&current=pm2_5,us_aqi,uv_index` ; pollen `current=birch_pollen,grass_pollen` (Europe only) | JSON, point or small grid | hourly | **Free API: non-commercial only; "websites ... that display advertisements" = commercial.** Standard plan removes this. Data CC BY 4.0 | "Weather data by Open-Meteo.com", plus CAMS (Copernicus) | yes (`*`) | VERIFIED; **ad blocker on free tier** |
| OpenAQ v3 | `https://api.openaq.org/v3/locations?limit=100` header `X-API-Key` | JSON | near real time | Free key. Data is aggregated from providers with per-source licenses (CC BY mostly; check each) | "OpenAQ + data provider" | **no** (401 without key) | UNVERIFIED (needs key). Do server-side |
| AQICN / WAQI | `https://api.waqi.info/map/bounds/?token={TOKEN}&latlng=30,-120,40,-110` ; feed by city | JSON | hourly | Free token; API terms require attribution and bar caching/ resale; commercial needs permission | "World Air Quality Index Project + station agency" | yes (`*`) | UNVERIFIED (demo token rejected) |
| AirNow (US) | `https://www.airnowapi.org/aq/observation/latLong/current/?format=application/json&latitude=34&longitude=-118&API_KEY={KEY}` ; bulk files `https://files.airnowtech.org/airnow/today/` (HourlyData / `Monitoring_Site_Locations_V2.dat`) | JSON/CSV | hourly | US gov; follow "AirNow Data Use Guidelines" and rate limit per key per hour | "AirNow.gov (US EPA)" | yes (`*`) | UNVERIFIED (key needed); file directory returned 200 |
| PurpleAir | `https://api.purpleair.com/v1/sensors?fields=...` key header `X-API-Key` | JSON | 2 min | ToS restricts commercial use of data/ads; paid points | "PurpleAir" | yes | UNVERIFIED (key needed). Avoid for ads |
| EEA Europe | EEA Air Quality download service (Parquet, scripted) and ArcGIS map services; discomap endpoint returned 502 | Parquet/ArcGIS | hourly (E2a) | EEA: "may be re-used without prior permission, free of charge, for commercial or non-commercial purposes ... EEA acknowledged" | "European Environment Agency" | no | UNVERIFIED data pull (502 at the time); license VERIFIED |
| CAMS / Copernicus ADS | WMS `https://ows.atmosphere.copernicus.eu/wms/cams_nrt` timed out; downloads need free ADS account; page says "Upcoming ADS Terms of use change (2026-10-05)" | GRIB/NetCDF | 12 h | Copernicus licence (free, commercial OK, attribution) | "Generated using Copernicus Atmosphere Monitoring Service information" | no | UNVERIFIED |
| NASA GIBS aerosol / smoke tiles | `OMPS_NPP_Aerosol_Index`, `MODIS_Terra_Aerosol` layers (WMTS, key-free) | PNG | daily | NASA open | | yes | service VERIFIED, specific layer date test returned 400 (wrong date/level) |
| UV index | Open-Meteo `uv_index` (see above, non-commercial); NOAA/EPA UV forecast `https://data.epa.gov/efservice/getEnvirofactsUVHourly/...`; OMI/TEMIS UV | | | | | | UNVERIFIED |

## 8. Space weather, aurora, satellites

| Source | URL / template | Format | Cadence | License | Attribution | CORS | Status |
|---|---|---|---|---|---|---|---|
| NOAA SWPC Ovation aurora | `https://services.swpc.noaa.gov/json/ovation_aurora_latest.json` (0.9 MB, `[lon,lat,probability]` 1-degree grid) | JSON | 5 min | NOAA PD | "NOAA Space Weather Prediction Center" | yes (`*`) | VERIFIED |
| Kp | `https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json` (+ `...-forecast.json`) | JSON | 3 h / minutes | PD | NOAA SWPC | yes | VERIFIED |
| Solar wind / mag | `https://services.swpc.noaa.gov/json/rtsw/rtsw_wind_1m.json` and `rtsw_mag_1m.json` (large, 1-2.9 MB; the older `products/solar-wind/plasma-5-minute.json` is 404) | JSON | 1 min | PD | NOAA SWPC | yes | VERIFIED |
| X-ray flux, alerts | `https://services.swpc.noaa.gov/json/goes/primary/xrays-6-hour.json` ; `.../products/alerts.json` | JSON | 1 min | PD | NOAA SWPC | yes | VERIFIED |
| CelesTrak GP | `https://celestrak.org/NORAD/elements/gp.php?GROUP=stations&FORMAT=json` ; groups `active`, `starlink`, etc. (`FORMAT=csv/tle/json`) | JSON/TLE | 2-8 times/day | Free; heavy rate limits: "limits ... enforced with temporary blocks" for repeat downloads (download once per few hours, cache in Worker) | "CelesTrak (T.S. Kelso)" | yes (`*`) | VERIFIED (7.6 KB for stations). Propagate with satellite.js client-side |
| ISS position (wheretheiss.at) | `https://api.wheretheiss.at/v1/satellites/25544` | JSON | 1 req/s, real time | Free, no auth, "limited to roughly 1 per second" | "wheretheiss.at" | yes (`*`) | VERIFIED (live lat/lon/altitude/velocity). Commercial use terms not stated, see ISS note |
| ISS (open-notify) | `http://api.open-notify.org/iss-now.json` (http only; HTTPS mixed content issue) | JSON | seconds | Free | "open-notify.org" | yes (`*`) | VERIFIED. Better: propagate ISS from CelesTrak TLE client-side, no API |
| Sun / moon / terminator | Compute client-side (suncalc.js / astronomy-engine) | n/a | n/a | MIT libs | n/a | n/a | n/a, recommended |
| Fireballs (NASA CNEOS) | `https://ssd-api.jpl.nasa.gov/fireball.api?limit=50` | JSON | as detected | NASA open | "NASA/JPL CNEOS" | **no** | VERIFIED |
| Asteroids close approach | `https://ssd-api.jpl.nasa.gov/cad.api?dist-max=0.05&date-min=now&date-max=%2B60` | JSON | daily | NASA open | NASA/JPL SBDB | **no** | VERIFIED (32 approaches) |

## 9. Ocean and marine

| Source | URL / template | Format | Cadence | License | Attribution | CORS | Status |
|---|---|---|---|---|---|---|---|
| Open-Meteo Marine (waves) | `https://marine-api.open-meteo.com/v1/marine?latitude=34&longitude=-120&current=wave_height,wave_direction` | JSON | hourly | Free = non-commercial; **ads count as commercial** | Open-Meteo | yes | VERIFIED; blocker for ads (paid plan fixes) |
| NOAA WaveWatch3 | ERDDAP `https://coastwatch.pfeg.noaa.gov/erddap/griddap/NWW3_Global_Best` (my calls timed out); NOAA nowCOAST WMS `https://nowcoast.noaa.gov/geoserver/ows?service=wms&request=GetCapabilities` loads (233 KB) | ERDDAP/WMS | 6 h | NOAA PD | "NOAA NWS/NCEP WaveWatch III" | WMS yes (`*`) | WMS VERIFIED; ERDDAP UNVERIFIED (timeouts) |
| CMEMS | WMTS `https://wmts.marine.copernicus.eu/teroWmts?SERVICE=WMTS&REQUEST=GetCapabilities` (3.9 MB, loads) ; data downloads need free login | WMTS | daily | Copernicus Marine: free, commercial OK, attribution | "Generated using E.U. Copernicus Marine Service information" | yes (`*`) | VERIFIED capabilities; tile fetch/auth not tested (some layers may need login) |
| Sea surface temperature | NASA GIBS `GHRSST_L4_MUR_Sea_Surface_Temperature` WMTS (tile returned, 34 KB PNG) ; NOAA OISST on ERDDAP (timeouts) | PNG tiles | daily | NASA open | "NASA GIBS, GHRSST MUR" | yes (`*`) | VERIFIED (GIBS) |
| Sea ice | GIBS `AMSRU2_Sea_Ice_Concentration_12km` (tile 404 for my date/level; layer id may differ, check capabilities); NSIDC Sea Ice Index GeoTIFFs `https://noaadata.apps.nsidc.org/NOAA/G02135/north/daily/geotiff/` | PNG / GeoTIFF | daily | NSIDC/NASA open | "NSIDC / NASA" | no (NSIDC) | listing VERIFIED; GIBS layer UNVERIFIED |
| Ocean currents (OSCAR) | via NASA PO.DAAC (login) or CMEMS (login) | NetCDF | 5 days | open but account needed | | no | UNVERIFIED |
| NOAA tides (CO-OPS) | data `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=water_level&station=9414290&date=latest&datum=MLLW&time_zone=gmt&units=metric&format=json` ; stations `https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=waterlevels` (303 stations) ; predictions `product=predictions` | JSON | 6 min | NOAA PD | "NOAA CO-OPS" | yes (`*`) | VERIFIED |
| Worldwide tides | WorldTides (https://www.worldtides.info): paid credits ("Get Free Credits" trial), 8000+ locations; UKHO Admiralty has a Discovery API (personal key, free tier limited, license restricts commercial) | JSON | | commercial/credit based | | | UNVERIFIED (not called; paid). Alternative: Open-Meteo marine `sea_level_height_msl` (non-commercial) or NOAA for US |
| Buoys (NDBC) | latest obs `https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt` (97 KB, all stations) ; stations `https://www.ndbc.noaa.gov/activestations.xml` (1357 stations) ; per buoy `https://www.ndbc.noaa.gov/data/realtime2/46026.txt` | text/XML | ~10-60 min | NOAA PD | "NOAA National Data Buoy Center" | **no** | VERIFIED |
| Ship AIS | **aisstream.io**: `wss://stream.aisstream.io/v0/stream` with free API key (account via GitHub); limits: 3 connections per account; "Direct browser connections are not permitted; proxy only"; **Finland Digitraffic** (keyless, CC BY 4.0, includes commercial): `https://meri.digitraffic.fi/api/ais/v1/locations` (needs `Accept-Encoding: gzip`, 38 KB with data, also `/vessels`) ; Norway BarentsWatch/Kystverket (keyed/TCP); AISHub requires you to feed data | WS JSON / GeoJSON | seconds / ~1 min | aisstream: free key (terms not retrieved, check commercial use); Digitraffic: "licensed under the Creative Commons 4.0 By license ... even commercially" | Digitraffic: "Source: Fintraffic / digitraffic.fi, license CC BY 4.0" | Digitraffic yes (`*`); aisstream no | Digitraffic VERIFIED; aisstream UNVERIFIED (no key) |
| Coastal webcams | see section 12 | | | | | | |

## 10. Aviation extras (and ADS-B alternatives)

| Source | URL / template | Format | Cadence | License | Attribution | CORS | Status |
|---|---|---|---|---|---|---|---|
| METAR | `https://aviationweather.gov/api/data/metar?bbox=33,-119,35,-117&format=geojson` (also `ids=KLAX,...`, `format=json/raw`) | GeoJSON/JSON | ~1 min | NOAA PD | "NOAA Aviation Weather Center" | **no** (proxy) | VERIFIED (16 KB of stations) |
| TAF | `https://aviationweather.gov/api/data/taf?ids=KLAX&format=json` | JSON | hourly | PD | AWC | no | VERIFIED |
| SIGMET / AIRMET / G-AIRMET | `.../api/data/airsigmet?format=json` ; `.../api/data/gairmet?format=json` (41 KB) ; `isigmet` for international | JSON | ~15 min | PD | AWC | no | VERIFIED |
| Airports | OurAirports `https://davidmegginson.github.io/ourairports-data/airports.csv` (12.8 MB; also runways.csv) | CSV | nightly | Public domain (dedicated) | credit optional | yes (`*`) | VERIFIED |
| adsb.lol (in use) | `https://api.adsb.lol/v2/point/{lat}/{lon}/{nm}` | JSON | ~1 s | ODbL 1.0. New docs: "no key: 500 requests/day per IP"; free key tiers (anonymous 500/day, adhoc 1,000/day, feeder 7,200/day); sponsors up to 360k/day, key via `x-api-key` | "adsb.lol, ODbL" | **no** | VERIFIED (66 KB, 200 OK from this call). Quota note: 500/day per IP is tiny for a Worker; get a key |
| adsb.fi | `https://opendata.adsb.fi/api/v2/lat/34/lon/-118/dist/50` | JSON (ADSBx v2) | ~1 s | 1 req/s; "**personal, non-commercial use only**" | "adsb.fi" | no | VERIFIED data; **blocks ads** |
| airplanes.live | `https://api.airplanes.live/v2/point/34/-118/50` | JSON | ~1 s | Returned 403: "contact us at contact@airplanes.live ... must include links, description of the project". Terms say non-commercial | "airplanes.live" | no | UNVERIFIED (403, permission needed) |
| OpenSky | `https://opensky-network.org/api/states/all?lamin=33&lomin=-119&lamax=35&lomax=-117` | JSON | 10 s (anon) | **"Any use by a for-profit or commercial entity requires ... a license"** and operational REST use needs a written license | "The OpenSky Network" | `ACAO: https://opensky-network.org` only | VERIFIED data; **blocks ads/live product** |
| Airline routes | `https://api.adsb.lol/api/0/route/{callsign}` style (adsb.lol routeset), flight plans via ADSBdb `https://api.adsbdb.com/v0/callsign/{callsign}` (not tested) | JSON | | | | | UNVERIFIED |

## 11. Transport (rail, transit)

| Source | URL / template | Format | Cadence | License | Attribution | CORS | Status |
|---|---|---|---|---|---|---|---|
| Finland rail (Digitraffic) | `https://rata.digitraffic.fi/api/v1/train-locations/latest/` (send `Accept-Encoding: gzip`; use `--compressed`) | JSON | seconds | CC BY 4.0, commercial OK | "Source: Fintraffic / digitraffic.fi, CC BY 4.0" | yes (`*`) | VERIFIED (live GPS positions, 1.4 KB sample) |
| Amtrak (Amtraker) | `https://api.amtraker.com/v3/trains` (1.3 MB JSON, all trains, live lat/lon) | JSON | ~1 min | Community wrapper of Amtrak data; no stated license (no commercial claim) | "Amtraker" | yes (`*`) | VERIFIED; license UNVERIFIED |
| MBTA Boston | `https://api-v3.mbta.com/vehicles` (works keyless, "key ... default 1,000 requests per minute") | JSON:API | seconds | MassDOT Developers License Agreement (check commercial clause) | "MBTA" | yes (`*`) | VERIFIED |
| TfL | `https://api.tfl.gov.uk/Line/Mode/tube/Status` | JSON | ~minute | TfL Open Data terms (free, attribution, commercial OK) | "Powered by TfL Open Data" | yes (`*`) | VERIFIED |
| Sweden Trafiklab (GTFS-RT) | `https://opendata.samtrafiken.se/gtfs-rt/sl/VehiclePositions.pb?key={KEY}` | protobuf | 15 s | Free key; CC0 for most | "Trafiklab" | yes (`*`) | UNVERIFIED (key required, error "cannot be called with an empty API key") |
| Finland Digitransit | `https://api.digitransit.fi/routing/v1/routers/finland/index/graphql` | GraphQL | | Free subscription key | | no | UNVERIFIED (401 without key) |
| Entur Norway | `https://api.entur.io/realtime/v1/vehicles/graphql` | GraphQL | seconds | NLOD (CC BY compatible), header `ET-Client-Name` required | "Entur" | yes (`*`) | UNVERIFIED (400 on my bare request; needs query body) |
| Transitland / Mobility Database | feed catalogs (Transitland needs key; MobilityDB `api.mobilitydatabase.org/v1/gtfs_feeds` 413 on my call) | | | | | | UNVERIFIED |
| OpenRailwayMap tiles | `https://tiles.openrailwaymap.org/standard/{z}/{x}/{y}.png` returned 403 to curl (needs proper Referer, usage policy, fair use) | PNG | | ODbL | "OpenRailwayMap, OSM contributors" | yes (`*`) | UNVERIFIED (403) |

## 12. Webcams, snow, glaciers, electricity, wildlife, other

| Source | URL / template | Format | Cadence | License | Attribution | CORS | Status |
|---|---|---|---|---|---|---|---|
| Windy Webcams API v3 | `https://api.windy.com/webcams/api/v3/webcams?limit=...` header `x-windy-api-key` | JSON | live | Free key tier: image URLs "expire after 10 minutes"; free tier max offset 1000; terms require a link back; commercial use needs the professional tier | "Webcams provided by windy.com" | no | UNVERIFIED (key needed, 403 without) |
| Caltrans CCTV | `https://cwwp2.dot.ca.gov/data/d7/cctv/cctvStatusD07.json` (1.8 MB, camera list with image URLs; districts d1..d12) | JSON | minutes | State open data (no explicit license read) | "Caltrans" | yes (`*`) | VERIFIED. Many other US DOTs have similar feeds |
| SNOTEL snow depth | `https://wcc.sc.egov.usda.gov/awdbRestApi/services/v1/data?stationTriplets=302:OR:SNTL&elements=SNWD&duration=DAILY&beginDate=2026-11-25&endDate=2026-11-30` | JSON | daily/hourly | USDA public domain | "USDA NRCS SNOTEL" | yes (`*`) | VERIFIED. Station list endpoint `/stations?activeOnly=true&networkCodes=SNTL` timed out when I called it, retry |
| Glaciers | GLIMS / RGI static datasets (GeoJSON/shp, WMS at nsidc.org) | static | n/a | CC0/CC BY | | | UNVERIFIED (not called) |
| Electricity Maps | `https://api.electricitymap.org/v3/power-breakdown/latest` returned 401 "Invalid auth-token"; `https://api.electricitymaps.com/v3/zones` is open (60 KB zone list, CORS yes). Free tier = personal, non-commercial | JSON | hourly | free tier non-commercial; **blocks ads** | "Electricity Maps" | yes | zones VERIFIED, data UNVERIFIED |
| GB carbon intensity | `https://api.carbonintensity.org.uk/intensity` (also `/regional`, `/generation`) | JSON | 30 min | CC BY 4.0 | "Carbon Intensity API, National Grid ESO / University of Oxford" | yes (`*`) | VERIFIED |
| US grid (EIA), EU grid (ENTSO-E) | EIA needs free key; ENTSO-E API: "Resource not accessible from https://earthdar.com" (403 for browser origin) | JSON/XML | hourly | EIA PD; ENTSO-E CC BY 4.0 w/ token | | no | UNVERIFIED (keys) |
| GBIF occurrences | `https://api.gbif.org/v1/occurrence/search?limit=300&hasCoordinate=true&geometry=POLYGON(...)` ; tiles `https://api.gbif.org/v2/map/occurrence/density/{z}/{x}/{y}@1x.png` (not fetched) | JSON/PNG | daily | records are CC0, CC BY or CC BY-NC; **filter `license=CC0_1_0,CC_BY_4_0`** to avoid NC records | "GBIF.org" + dataset citation | yes (`*`) | VERIFIED (3.7 billion records) |
| iNaturalist | `https://api.inaturalist.org/v1/observations?per_page=200&geo=true&quality_grade=research` ; docs mention ~100 req/min | JSON | live | per-observation license; many are CC BY-NC (filter `license=cc0,cc-by`), photo licenses vary | "iNaturalist, contributors" | yes (`*`) | VERIFIED |
| eBird | `https://api.ebird.org/v2/data/obs/geo/recent?lat=..&lng=..` header `x-ebirdapitoken` | JSON | live | Free key tied to account; eBird API Terms restrict commercial use | "eBird / Cornell Lab" | yes | UNVERIFIED (403 without key) |
| MeteoAlarm (Europe warnings) | `https://feeds.meteoalarm.org/api/v1/warnings/feeds-germany` (9 MB!, CAP-based JSON per country) | JSON | 15 min | free to use with source credit; terms not extracted | "MeteoAlarm.org + national weather service" | **no** | VERIFIED data; license UNVERIFIED |
| US NWS alerts | `https://api.weather.gov/alerts/active?status=actual&message_type=alert` (1.2 MB; filter `?area=CA` or `event=`; `limit` param is invalid) | GeoJSON | ~1 min | PD | "NWS" | yes (`*`) | VERIFIED |
| JMA warnings | `https://www.jma.go.jp/bosai/warning/data/warning/map.json` | JSON | minutes | JMA PDL | JMA | yes (`*`) | VERIFIED |
| MET Norway (weather) | `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat=60&lon=10` | GeoJSON | hourly | NLOD 2.0 + CC BY 4.0: "Credit should be given to ... MET Norway"; needs identifying `User-Agent` | "Data from the Norwegian Meteorological Institute" | yes (`*`) | VERIFIED; best ad-safe global point forecast source |
| NASA EONET | see section 2 | | | | | | VERIFIED |
| RainViewer (radar, existing) | `https://api.rainviewer.com/public/weather-maps.json` | JSON | 10 min | free tier limits | RainViewer | yes | VERIFIED (context only) |
| Day/night terminator | compute client-side | | | | | | recommended |

### Any single aggregator?
- **NASA EONET v3** (VERIFIED, keyless, CORS yes): open wildfires, volcanoes, severe storms, floods, sea/lake ice, dust/haze in one GeoJSON. Coarse but good for a first "natural events" layer.
- **GDACS** (VERIFIED, keyless, CORS yes): earthquakes, cyclones, floods, volcanoes, droughts, wildfires in one feed. License must be confirmed.
- **NASA GIBS** (VERIFIED, keyless, CORS yes): one tile service for hundreds of satellite layers (fire, SST, aerosol, true color).
- **NOAA nowCOAST / NWS mapservices** (VERIFIED): many US layers as WMS/ArcGIS.
- **Open-Meteo** (marine, flood, air quality, weather in one API) is the best aggregator technically but its free tier forbids ad-supported sites.

---

## Build order (user demand x ease x license safety)

Legend: Demand H/M/L, Ease (1 = few lines, 5 = hard), License (OK = ad-safe, ? = confirm, X = blocks ads).

| # | Layer | Source | Demand | Ease | License | Why / notes |
|---|---|---|---|---|---|---|
| 1 | Tropical cyclones (tracks, cones, warnings) | NHC MapServer + IBTrACS ACTIVE + GDACS TC | H | 3 | OK (NHC/IBTrACS PD; GDACS ?) | Highest-interest event layer when a storm is active; none active today |
| 2 | Wildfire hotspots | FIRMS public CSV (no key) + NIFC perimeters + EFFIS/CWFIS | H | 2 | OK | Worldwide, daily; cache and thin in a Worker |
| 3 | Aurora forecast + Kp | NOAA SWPC Ovation | H | 1 | OK | One JSON, CORS yes, PD |
| 4 | Earthquakes (global backbone) | EMSC FDSN + websocket, plus GeoNet/INGV/JMA | H | 1-2 | OK (CC BY) | Adds regional detail; attribution |
| 5 | Satellites + ISS | CelesTrak GP + satellite.js | H | 2 | OK (cache, obey rate limit) | Compute client-side, no ISS API needed |
| 6 | Severe weather alerts | NWS alerts (US), MeteoAlarm (EU, license ?), JMA | H | 2 | OK (NWS), ? (MeteoAlarm) | MeteoAlarm feed is 9 MB, proxy and trim |
| 7 | Satellite imagery overlays (true color, SST, aerosol, fire) | NASA GIBS WMTS | H | 1 | OK | Free tiles, CORS yes |
| 8 | Volcano alert levels | USGS HANS + GVP WFS + EONET | M | 2 | OK (USGS PD), ? (GVP) | VAAC ash adds complexity |
| 9 | Aviation weather (METAR, SIGMET) | aviationweather.gov API | M | 2 | OK (PD), needs Worker proxy | Pairs well with flights |
| 10 | Natural-event aggregate | EONET + GDACS | M | 1 | OK / ? | Quick filler layers |
| 11 | Tsunami warnings | PTWC Atom + JMA + NWS TSU | M | 2 | OK | Event-driven, low volume |
| 12 | Rivers/floods | UK EA, USGS NWIS, ECCC hydrometric, GloFAS WMS | M | 3 | OK (OGL, PD, ECCC licence) | Many national feeds, add progressively |
| 13 | Tides + buoys | NOAA CO-OPS, NDBC | M | 2 | OK | US coverage only |
| 14 | Ships (AIS) | Digitraffic (Finland, keyless) first; aisstream.io via Worker/Durable Object | H | 4 | OK (Digitraffic); aisstream ? | Global AIS needs a server-side socket; check aisstream commercial terms |
| 15 | Aviation fallback | adsb.lol with free key (ODbL) | H | 1 | OK w/ key | Get a key now; only 500/day/IP without |
| 16 | Trains | Digitraffic (FI), Amtraker (US), MBTA, TfL | M | 2 | OK / ? | Country by country |
| 17 | Snow depth | SNOTEL | L | 2 | OK | US West only |
| 18 | Wildlife | GBIF (CC0/CC BY filter), iNaturalist (filter licenses) | M | 3 | OK with license filter | |
| 19 | Fireballs, asteroids | NASA CNEOS | L | 1 | OK | Needs Worker proxy |
| 20 | Webcams | Caltrans/state DOT feeds; Windy API with professional plan | M | 3 | ? | Windy free tier is link-back and 10-minute URLs |
| 21 | Drought | US Drought Monitor | L | 3 | OK | Huge file, simplify |
| 22 | Air quality | AirNow (US, key), EEA, OpenAQ (key), CAMS | H | 4 | ? | **Skip Open-Meteo AQ on free tier; AQICN/PurpleAir terms bar ads** |
| 23 | Waves/marine | NOAA WW3 via nowCOAST/ERDDAP, CMEMS WMTS | M | 4 | OK | Open-Meteo marine blocked on free tier |
| 24 | Lightning | GLM (server-side) or EUMETSAT MTG LI | H | 5 | OK | **Blitzortung would block ads** |

### Licenses that would block an ad-supported site (do not build on these)
1. **Open-Meteo free API** (weather, marine, flood, air quality, UV, pollen): non-commercial; ads count as commercial. Needs the paid Standard plan.
2. **Blitzortung**: raw data non-commercial, contributor-only.
3. **OpenSky Network**: commercial use and live products need a written license.
4. **adsb.fi**: "personal, non-commercial use only".
5. **airplanes.live**: gated behind an emailed request, non-commercial.
6. **Electricity Maps** free tier, **PurpleAir**, **AQICN**, **eBird**, **Windy free tier** (link-back, expiring image URLs): personal/non-commercial or ToS-limited, ask first.
7. GDACS, EFFIS, MeteoAlarm, Smithsonian GVP, NSW RFS and Victoria feeds: usable data, but I did not capture the written reuse terms. Get written confirmation or capture the terms before launching ads.
8. Per-record licenses: GBIF and iNaturalist include CC BY-NC records. Filter them out.

### Key/account items Joe must do (all free)
- NASA FIRMS MAP_KEY (only if you want the area API or WFS; the public CSV works without).
- adsb.lol API key.
- Optional: AirNow, OpenAQ, aisstream.io, EUMETSAT, Copernicus ADS/CMEMS, EIA, Trafiklab, Windy.
