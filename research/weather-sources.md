# earthdar.com: free, high-resolution weather sources (research, 2026-11-30)

Method: every URL below marked VERIFIED was fetched with `curl -s -m 30` on 2026-11-30 and returned a real response (HTTP 200 plus the expected body or image). UNVERIFIED means I could not get a response, the host needs a key or login, or I am relying on documentation or memory. "CORS" is whether the response carried `Access-Control-Allow-Origin` (`*` unless noted). A Cloudflare Worker proxy and cache removes any CORS problem, so CORS "no" does not rule out a source. Each source has to be proxied anyway to cache tiles and keep from hammering a government server.

License column: quotes come from pages I fetched today. Where I wrote "from memory" the text was not re-read today, so confirm it before launch. "Ad use" is the answer to Joe's question: can earthdar show ads or sell something later and still use this data?

---

## 0. Why the radar is grainy, and the fix (short)

Source of the grain: earthdar uses LibreWXR (a Rain Viewer v2 API clone) with 256 px tiles capped at zoom 7. The LibreWXR README states the Rain Viewer free tier is "Max zoom level 7", "Universal Blue only", and "Personal / educational only" since January 1, 2026. At zoom 7 a 256 px tile pixel is about 1.2 km at the equator, and each pixel is stretched when you zoom in past 7. Radar data is 0.5 to 2 km, so the data is not the limit; the tile size and the zoom cap are.

Fix, in order of effort:

1. **Ask LibreWXR for 512 px tiles and higher zoom (minutes of work).** VERIFIED: `https://api.librewxr.net/v2/radar/{unix_ts}/512/{z}/{x}/{y}/{color}/{smooth}_{snow}.png` returned 200 `image/png` at z7 (65 KB tile) and `Cache-Control: public, max-age=300`. z13 returned 400, so the public instance caps near z12 (README: "Max zoom level ... 12 (configurable)"). In MapLibre set `tileSize: 512` and `maxzoom: 12` on the raster source and `raster-resampling: 'linear'`. Color 2 and options `1_1` worked in my test (README lists 15 schemes).
2. **Turn off the blur.** LibreWXR applies "zoom-adaptive Gaussian blur" (the `smooth` flag, first digit of `1_1`). Use `0_1` for crisp pixels, or blur only below z6.
3. **Self-host LibreWXR or reuse its logic on your own box** so earthdar does not depend on a hobby host (AGPL-3.0-or-later; public server data is CC-BY-4.0). It needs a Python host with some RAM (see its `docs/self-host-sizing.md`), not a Worker.
4. **For the very sharpest regional radar, bypass the composite** and show official pre-rendered tiles for the big regions (US 500 m, Canada 1 km, Germany 1 km, Japan, Finland, Switzerland). Section 1 gives working URLs for each. Layer these over the LibreWXR base, which stays the global fallback.
5. **Do not upscale the 256 px tiles.** If you keep Rain Viewer data at all, its terms forbid public site use. Move off it entirely; LibreWXR already replaced it.

---

## 1. Weather radar

### 1a. Ready-made global/multi-region composites

| Source | Coverage | URL template | Animation frames | Resolution / cadence | License and attribution (ad use?) | CORS | Status |
|---|---|---|---|---|---|---|---|
| **LibreWXR public API** (api.librewxr.net) | US, Canada, Europe (OPERA+Italy), Japan, Taiwan, Malaysia/Singapore, Philippines, El Salvador, plus global satellite-derived rain 60S-70N | Catalog: `https://api.librewxr.net/v2/weather-maps.json`<br>Tile: `https://api.librewxr.net/v2/radar/{time}/512/{z}/{x}/{y}/{color}/{smooth}_{snow}.png` | `radar.past[]` (12 frames, 10 min) and `radar.nowcast[]` (60 min), each `{time,path}`; same JSON shape as Rain Viewer | 512 px, up to z12; source data 0.5 to 2.5 km; 2 to 10 min | Server code AGPL-3.0-or-later; public server data "CC-BY-4.0" per README. No stated ad ban, but it is a hobbyist host with no SLA; self-host for production. Each underlying agency's terms also apply (see rows below). Credit "LibreWXR" plus each agency | `*` (catalog), tiles via Cloudflare; Worker proxy recommended | VERIFIED (catalog JSON, 512 px z7 tile 200) |
| Rain Viewer free API | global | `https://api.rainviewer.com/public/weather-maps.json` then `https://tilecache.rainviewer.com{path}/256/{z}/{x}/{y}/{color}/{opts}.png` | `radar.past[]` (13 frames, 10 min) | 256 px, max z7 | LibreWXR README quote: "Personal / educational only" (as of Oct 2026). earthdar must not rely on it | `*` | VERIFIED (JSON) |

LibreWXR merges these upstream feeds (read from its README and `sources/*/source.py`): NOAA MRMS (`https://mrms.ncep.noaa.gov/2D`), IEM NEXRAD, ECCC GeoMet, EUMETNET OPERA (`https://s3.waw3-1.cloudferro.com/openradar-24h`, backup `https://object-store.os-api.cci1.ecmwf.int/openradar-24h-backup`), Italy DPC (`https://radar-api.protezionecivile.it`, 503 when I tried), CWA Taiwan (`cwaopendata.s3.ap-northeast-1.amazonaws.com`), JMA HRPN, MET Malaysia (`https://api.met.gov.my`), PAGASA (`panahon.gov.ph`), MARN El Salvador (Google Cloud Storage), and NOAA RRQPE (satellite-derived global rain) as a global fill. Its regional model chain: HRRR, HRDPS, DMI HARMONIE, ICON-EU, JMA MSM, SMN WRF, AROME Outre-Mer, ECMWF IFS.

### 1b. Country and agency radar, direct

| Country / source | URL template (exact) | Time series | Resolution / cadence | License / attribution (ad use?) | CORS | Status |
|---|---|---|---|---|---|---|
| **USA, NOAA opengeo WMS** (MRMS-based) | `https://opengeo.ncep.noaa.gov/geoserver/conus/conus_bref_qcd/ows?service=WMS&version=1.3.0&request=GetMap&layers=conus_bref_qcd&styles=&crs=EPSG:3857&bbox={minx},{miny},{maxx},{maxy}&width=512&height=512&format=image/png&transparent=true&time={ISO}` (also `alaska:alaska_bref_qcd`, `carib:carib_bref_qcd`; `*_cref_qcd` composite, `*_neet_v18` echo tops, `*_pcpn_typ` precip type) | GetCapabilities lists `time` dimension with ~2 min steps (`2026-11-30T21:09:59Z ... 23:07:49Z`), `nearestValue=1` | ~1 km (MRMS 0.01 deg); ~2 min | US Government work, public domain; NWS asks that you not imply endorsement. Ad use OK. Attribution: "NOAA/NWS" | `*` | VERIFIED (GetCapabilities, 512 px GetMap) |
| **USA, mapservices.weather.noaa.gov** (ArcGIS) | `https://mapservices.weather.noaa.gov/eventdriven/rest/services/radar/radar_base_reflectivity/MapServer/export?bbox={minx},{miny},{maxx},{maxy}&bboxSR=3857&imageSR=3857&size=512,512&format=png32&transparent=true&f=image` ; time-enabled `.../radar_base_reflectivity_time/ImageServer?f=json` (MRMS, description in its JSON) | `time=` ms-epoch on the `_time` ImageServer | 1 km, ~2 to 5 min | Public domain | not seen in response header (proxy it) | VERIFIED (MapServer JSON, export PNG 200) |
| **USA, MRMS raw** | `https://mrms.ncep.noaa.gov/2D/ReflectivityAtLowestAltitude/MRMS_ReflectivityAtLowestAltitude_00.50_YYYYMMDD-HHMMSS.grib2.gz` (directory listing) | newest files, 2 min apart | 0.01 deg (~1 km), 2 min | Public domain | n/a | VERIFIED (listing) |
| **USA, Iowa Mesonet TMS** (NEXRAD N0Q composite) | `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/ridge::USCOMP-N0Q-{YYYYMMDDHHMM}/{z}/{x}/{y}.png` ; latest id from `https://mesonet.agron.iastate.edu/json/tms.json` | 5 min steps (`...202611302300`), 5-min pull back several hours | 256 px, about 1 km | IEM data are free; asks for credit "Iowa Environmental Mesonet" (from memory). Underlying NEXRAD data is public domain | `*` | VERIFIED (tile 200) |
| **USA, NWS RIDGE** (loop images) | `https://radar.weather.gov/ridge/standard/CONUS-LARGE_loop.gif` | one GIF loop | fixed image, not tiles | Public domain | not checked | VERIFIED (5.6 MB gif; not useful for a map) |
| **Canada, ECCC MSC GeoMet WMS** | `https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetMap&layers=RADAR_1KM_RRAI&styles=&crs=EPSG:3857&bbox={...}&width=512&height=512&format=image/png&transparent=true&time={ISO}` (also `RADAR_1KM_RSNO` snow, `RADAR_COVERAGE_RRAI.INV`) | Capabilities: `time` dimension `2026-11-30T20:06:00Z/2026-11-30T23:06:00Z/PT6M` (3 h back, 6 min step) | 1 km, 6 min | ECCC Data Services End-use Licence / Open Government Licence Canada (fetched page text: "You are encouraged to use the Information that is available under this licence with only a few conditions"). Commercial use allowed with attribution: "Contains information licensed under the Open Government Licence - Canada" | `*` | VERIFIED (GetMap 200 PNG, capabilities) |
| **Germany, DWD GeoServer WMS** | `https://maps.dwd.de/geoserver/dwd/wms?service=WMS&version=1.3.0&request=GetMap&layers=dwd:Niederschlagsradar&styles=&crs=EPSG:3857&bbox={...}&width=512&height=512&format=image/png&transparent=true&time={ISO}` ; also `dwd:RADOLAN-RW` (hourly gauge-adjusted), `dwd:RADOLAN-SJ`, `dwd:Blitzdichte` (lightning), `dwd:Satellite_meteosat_1km_euat_rgb_day_hrv_and_night_ir108_3h`, `dwd:Satellite_worldmosaic_3km_world_ir108_3h` | Capabilities list `time` as ranges, e.g. `2026-11-20T22:55:00Z/2026-11-30T23:11:00Z/PT1M` and explicit lists in 5 min steps for radar | 1 km RADOLAN grid; 5 min | DWD open data: GeoNutzV / CC BY 4.0 (from memory). Commercial OK with attribution "Quelle: Deutscher Wetterdienst" and date/modification note. The WMS capabilities file is 1 MB, so cache it | `*` | VERIFIED (GetMap 200 PNG, capabilities) |
| **Germany, DWD open data files** | `https://opendata.dwd.de/weather/radar/composite/rv/` (tar of HDF5 per 5 min), `/weather/radar/radvor/` (nowcast), `/weather/nwp/icon-d2/grib/` | newest tar by name | 1 km; 5 min | Same | n/a | VERIFIED (listings) |
| **Europe, EUMETNET OPERA** | S3: `https://s3.waw3-1.cloudferro.com/openradar-24h/` key layout `YYYY/MM/DD/OPERA/COMPOSITE/OPERA@YYYYMMDDThhmm@0@DBZH.h5` (guessed from LibreWXR source; exact key not confirmed) | 5 min | 1 km LAEA, 3800 x 4400, ODIM HDF5 | EUMETNET OPERA open data (CC BY 4.0, from memory); attribution "EUMETNET OPERA". Needs HDF5 decode and reprojection, so do it in a scheduled job, not a Worker | S3, no CORS seen | bucket reachable VERIFIED; composite key path UNVERIFIED (the day prefix I tried listed empty) |
| **UK, Met Office** | DataHub needs a free API key (`https://www.metoffice.gov.uk/services/data/met-office-weather-datahub`), rain radar page only embeds images | n/a | 1 km | Free tier is non-commercial limited; UK radar is also inside OPERA | page 200 | UNVERIFIED (key required) |
| **France, Météo-France** | `https://portail-api.meteofrance.fr/` needs a free account/API key; radar mosaics via "API Radar" | n/a | 1 km, 5 min | Etalab Open Licence 2.0 (from memory), commercial OK with attribution "Météo-France" | portal 200 | UNVERIFIED (key) |
| **Netherlands, KNMI** | `https://api.dataplatform.knmi.nl/open-data/v1/datasets` returned 401 `Authorization field missing`; free key at KNMI Data Platform (a public anonymous key is published in their docs, but I did not use it). Dataset `radar_forecast`, `radar_reflectivity_composites` | n/a | 1 km, 5 min | CC BY 4.0 (from memory), "Bron: KNMI" | no | key required; VERIFIED that it is gated |
| **Norway, MET Norway Radar API** | list: `https://api.met.no/weatherapi/radar/2.0/available.json?type=5level_reflectivity&area=southeastern_norway`; image URI is in each list item (the `uri` field) | list gives ~5 min timestamps | 1 km; 5 min | NLOD / CC BY 4.0; MET requires a unique User-Agent with contact info (terms at api.met.no) and caches (`Expires`). Commercial OK, attribute "MET Norway" | `*` | VERIFIED (list). My hand-built image URL got 404, so use the `uri` from the list |
| **Switzerland, MeteoSwiss OGD** | STAC: `https://data.geo.admin.ch/api/stac/v0.9/collections/ch.meteoschweiz.ogd-radar-precip/items?limit=1` (assets are files, not tiles) | item per day, files per 5 min | 1 km, 5 min | Swiss Open Government Data; commercial OK with source "MeteoSwiss" (from memory) | `*` | VERIFIED (STAC); tile endpoint none |
| **Czechia, CHMI** | `https://opendata.chmi.cz/meteorology/weather/radar/composite/maxz/png/` (PNG per 5 min, plus HDF5) | newest file in listing | 1 km, 5 min | CC BY 4.0 (from memory) | no | VERIFIED (listing) |
| **Poland, IMGW** | `https://danepubliczne.imgw.pl/api/data/synop` (stations JSON); radar PNG under `.../dane_pomiarowo_obserwacyjne/` | n/a | n/a | Public (CC BY-like), from memory | `*` | VERIFIED (synop JSON); radar path UNVERIFIED |
| **Finland, FMI open WMS** | `https://openwms.fmi.fi/geoserver/wms?service=WMS&version=1.3.0&request=GetCapabilities` (layers `Radar:radar_cappi_fikau_dbzh`, `Radar:radar_etop_fikau_dbzh`, styles `radar_dbz_summer_fi`, `radar_dbz_winter_fi`) | WMS `time` dimension | 1 km, 5 min | CC BY 4.0, "FMI Open Data" (from memory) | `*` | VERIFIED (capabilities) |
| **Italy, DPC Radar** | `https://radar-api.protezionecivile.it/` (503 when I tried) | 5 min COG GeoTIFF | 1 km | CC-BY-SA 4.0 per LibreWXR README (share-alike, check before blending) | n/a | UNVERIFIED (503) |
| **Belgium, Austria, Spain (AEMET), Ireland, Sweden (SMHI), Denmark (DMI)** | Belgian `https://opendata.meteo.be/` loads; SMHI `opendata.smhi.se` loads (API path I tried 404); DMI open data and AEMET OpenData need a free key | n/a | 1 to 2 km | National open data under CC BY 4.0 (from memory) | mixed | UNVERIFIED. All except Italy and Spain are inside the OPERA composite, so use OPERA and skip the national feeds |
| **Japan, JMA nowcast tiles** | list: `https://www.jma.go.jp/bosai/jmatile/data/nowc/targetTimes_N1.json` (past, 5 min), `.../targetTimes_N2.json` (forecast); tile: `https://www.jma.go.jp/bosai/jmatile/data/nowc/{basetime}/none/{validtime}/surf/hrpns/{z}/{x}/{y}.png` | N1 = analysis frames (basetime = validtime); N2 = forecast frames to +60 min | 1 km, 5 min, z up to ~10 | JMA Public Data License v1.0 (CC BY compatible), commercial reuse allowed with attribution "Source: Japan Meteorological Agency website" (LibreWXR README states the same). Warnings/forecast JSON also free | not sent on tiles/targetTimes (sent on warning JSON), so proxy | VERIFIED (target times, tile 200 PNG at z6) |
| **Taiwan, CWA** | S3: `https://cwaopendata.s3.ap-northeast-1.amazonaws.com/Observation/O-A0059-001.json` (QPESUMS radar composite, per LibreWXR); `https://opendata.cwa.gov.tw/` | 10 min | 1.4 km | Open Government Data License v1.0; "Source: Central Weather Administration, Taiwan" | S3 | bucket listing VERIFIED; file contents not decoded |
| **Malaysia / Singapore, MET Malaysia** | `https://api.met.gov.my/` (1352x570 animated GIF, 6 frames, 10 min; see LibreWXR source for path) | 10 min | ~2.5 km | CC-BY-4.0 per LibreWXR README: "Radar data (c) Jabatan Meteorologi Malaysia / METMalaysia" | `*` on host | host VERIFIED, GIF path UNVERIFIED |
| **Philippines, PAGASA** | `https://panahon.gov.ph/` (timeline JSON + 2048x2048 PNG, EPSG:4326, per LibreWXR) | 10 min | ~770 m | Public domain per LibreWXR (RA 8293 s176) | n/a | host did not respond to me (curl 000): UNVERIFIED |
| **Hong Kong, HKO** | `https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=flw&lang=en` (text forecast); radar images at `https://www.hko.gov.hk/` | 6 min | 1 km | HK Government data licence (commercial OK with credit, from memory) | `*` | VERIFIED (forecast JSON); radar image URL UNVERIFIED |
| **Singapore, NEA** | `https://api-open.data.gov.sg/v2/real-time/api/rainfall` (gauge points, no key); radar image is on weather.gov.sg only | 5 min | gauges | Singapore Open Data Licence (commercial OK, from memory) | `*` | VERIFIED (rainfall JSON); radar tiles UNVERIFIED (inside MET Malaysia composite) |
| **Australia, BoM** | `https://www.bom.gov.au/` radar loops | n/a | 1 km | **Not allowed to scrape.** Fetched copyright page text: "The Bureau of Meteorology website does not support web scraping: if you are trying to access Bureau data through automated means, you should stop." Use the paid Registered User service or skip BoM radar. BoM model data (ACCESS) via Open-Meteo is CC BY | partly | VERIFIED (blocked text) |
| **New Zealand, MetService** | `https://api.metservice.com/` returned 403 `Missing Authentication`; paid API | n/a | n/a | Commercial API | n/a | VERIFIED gated |
| **South Korea, KMA** | `https://data.kma.go.kr/` open data portal needs a free key | n/a | 1 km | Korea Open Government License (KOGL Type 1, commercial OK, from memory) | `*` | UNVERIFIED |
| **India, IMD / China, CMA / Brazil, Argentina, Mexico, South Africa** | IMD `mausam.imd.gov.in` page loads (CORS restricted to its own host); Argentina SMN returned 403; REDEMET (Brazil) needs a key; Mexico SMN and SAWS are images only. No keyless tile/WMS I could confirm | n/a | n/a | restrictive or unclear | n/a | UNVERIFIED. Use NOAA RRQPE-based global rain (below) plus ECMWF/GFS precipitation; Argentina gets WRF-SMN through LibreWXR |
| **NOAA RRQPE (global satellite rain)** | `https://noaa-enterprise-rainrate-pds.s3.amazonaws.com/` (prefixes `BLEND/`, `G16/`, ...) | 10 min, ~17 min latency | 0.02 deg (~2 km), 60S-70N | NOAA Open Data Dissemination, public domain. LibreWXR README: attribution requested, "Precipitation data from NOAA Enterprise Rain Rate (RRQPE)" | S3 | VERIFIED (bucket listing) |
| **NASA GIBS IMERG rain** | `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/IMERG_Precipitation_Rate_30min/default/{ISO time}/GoogleMapsCompatible_Level6/{z}/{y}/{x}.png` | 30 min, last time seen 2026-11-30T17:30Z (about 6 h lag) | 0.1 deg (~10 km) | NASA open data | `*` | VERIFIED (tile 200) |

Radar tile math for WMS sources: in the Worker convert MapLibre `{z}/{x}/{y}` to an EPSG:3857 bbox (tile size 512: world is 40075016.68 m; `bbox = origin + i * span`), then call the WMS with 512x512. That gives a raster source of normal XYZ tiles that MapLibre treats like any other.

---

## 2. Global and regional model data (wind, temperature, pressure, cloud, humidity, precipitation)

| Source | URL (exact) | How to get a time series | Resolution / cadence | License / attribution (ad use?) | CORS | Status |
|---|---|---|---|---|---|---|
| **NOAA GFS on AWS open data** | `https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{YYYYMMDD}/{HH}/atmos/gfs.t{HH}z.pgrb2.0p25.f{FFF}` (+ `.idx` index for byte-range reads) | runs 00/06/12/18; `f000..f384` hourly to f120 then 3 hourly | 0.25 deg (~28 km), 6 h | US Government, public domain. Ad use OK. Credit "NOAA NCEP GFS" | S3 (no browser CORS needed in a job) | VERIFIED (listing, .idx 31 KB) |
| **NOMADS subset filter** (cuts a GRIB to chosen variables) | `https://nomads.ncep.noaa.gov/cgi-bin/filter_gfs_0p25.pl?dir=%2Fgfs.{YYYYMMDD}%2F{HH}%2Fatmos&file=gfs.t{HH}z.pgrb2.0p25.f{FFF}&var_UGRD=on&var_VGRD=on&lev_10_m_above_ground=on&subregion=&leftlon=0&rightlon=360&toplat=90&bottomlat=-90` | one request per forecast hour | global 10 m wind at 0.25 deg = 3.4 MB GRIB2 | same | no | VERIFIED (3,374,638 bytes GRIB) |
| **NOAA HRRR on AWS** | `https://noaa-hrrr-bdp-pds.s3.amazonaws.com/hrrr.{YYYYMMDD}/conus/hrrr.t{HH}z.wrfsfcf{FF}.grib2` (+ `.idx`) | hourly runs, 18 h (48 h at 00/06/12/18) | 3 km, CONUS, hourly | public domain | S3 | VERIFIED (listing) |
| **DWD ICON open data** | `https://opendata.dwd.de/weather/nwp/icon/grib/` (global 13 km), `.../icon-eu/grib/` (6.5 km), `.../icon-d2/grib/` (2.2 km Germany/Alps) | per run folder `HH/{var}/` bz2 GRIB | 2.2 / 6.5 / 13 km; 3 h (ICON-D2 hourly) | CC BY 4.0 / GeoNutzV, commercial OK, "Quelle: Deutscher Wetterdienst" (from memory) | no | VERIFIED (listings of `icon/` and `icon-d2/`) |
| **ECMWF open data (IFS, AIFS)** | `https://data.ecmwf.int/forecasts/{YYYYMMDD}/{HH}z/ifs/0p25/oper/` and `.../aifs-single/0p25/oper/` (also AWS `ecmwf-forecasts` mirror) | runs 00/06/12/18Z; steps 0..360 h | 0.25 deg (~25 km), 3 to 6 h steps | ECMWF page text: "Their use is governed by the Creative Commons CC-BY-4.0 licence and the ECMWF Terms of Use. This means that the data may be redistributed and used commercially, subject to appropriate attribution." Credit "Generated using ECMWF open data (CC BY 4.0)" | no | VERIFIED (index pages 200) |
| **ECCC GEM on MSC Datamart** | `https://dd.weather.gc.ca/today/model_hrdps/continental/2.5km/` (also `model_gem_global`, `model_rdps`) | per run HH/hhh | HRDPS 2.5 km Canada+N US, 6 h cycle | ECCC licence (commercial OK with attribution) | no | VERIFIED (listing) |
| **ECCC GeoMet model layers (pre-rendered, WMS)** | `https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetMap&layers=HRDPS.CONTINENTAL_UU&styles=&crs=EPSG:3857&bbox={...}&width=512&height=512&format=image/png` (wind `HRDPS.CONTINENTAL_UU`, temperature `..._TT`, precip `..._PR`; global `GDPS.ETA_*` layer names UNVERIFIED) | `time`/`reference_time` dimensions (see Capabilities) | 2.5 km HRDPS | ECCC licence | `*` | VERIFIED (`HRDPS.CONTINENTAL_UU` returned 16 KB PNG) |
| **Open-Meteo forecast API** | `https://api.open-meteo.com/v1/forecast?latitude={lat,lat,...}&longitude={lon,lon,...}&current=wind_speed_10m,wind_direction_10m,temperature_2m,pressure_msl,cloud_cover,relative_humidity_2m&wind_speed_unit=ms&models=...` (models include `ecmwf_ifs`, `gfs_seamless`, `icon_seamless`, `meteofrance_arome_france_hd`, `jma_seamless`, `metno_nordic`, `dmi_seamless`, `knmi_*`, `bom_access_global`, `cma_grapes_global`) | `hourly=` + `forecast_days=` / `past_days=`; multi-location in one call (3 points tested; a 2D grid needs many calls) | model native (1 to 25 km), 15 min to 1 h | **Terms page, fetched today:** "You may only use the free API services for non-commercial purposes", "Websites or apps that have subscriptions or display advertisements" count as commercial; "Private or non-profit websites or apps that do not have subscriptions or advertising" qualify as non-commercial; limits "10'000 API calls per day, 5'000 per hour and 600 per minute"; CC BY 4.0, attribution required ("Weather data by Open-Meteo.com"). **The moment earthdar shows ads or sells anything, it needs the paid plan.** The page also says "Consider using Cloudflare Workers, as we apply limits per Cloudflare user." | not shown in headers (proxy) | VERIFIED (many models answer; multi-point answer) |
| **Open-Meteo open bucket (the raw model files, free on AWS)** | `https://openmeteo.s3.amazonaws.com/?list-type=2&prefix=data/&delimiter=/` lists `ecmwf_ifs025`, `ecmwf_aifs025_single`, `dwd_icon`, `dwd_icon_d2`, `dwd_icon_eu`, `meteofrance_arome_france_hd`, `meteofrance_arpege_world025`, `cmc_gem_gdps`, `cmc_gem_hrdps`, `jma_msm`, `jma_gsm`, `kma_gdps`, `metno_nordic`, `knmi_harmonie_arome_netherlands`, `dmi_harmonie_arome_europe`, `meteoswiss_icon_ch1`, `cma_grapes_global`, `bom_access_global`, `google_weathernext2_ensemble`, `copernicus_era5` ... (131 prefixes) | its own compact `.om` format with readers, aimed at self-hosting | native | Licence page: "API data are offered under Attribution 4.0 International (CC BY 4.0)". LibreWXR relies on this bucket for IFS and MSM and states "Licensed CC-BY-4.0; data provided by Open-Meteo.com". The underlying agency licences (DWD CC-BY, ECMWF CC-BY, NOAA, MSM and UK Met Office CC-BY-SA) still apply | S3 | VERIFIED (listing) |
| **MET Norway Locationforecast** | `https://api.met.no/weatherapi/locationforecast/2.0/compact?lat={lat}&lon={lon}` | `timeseries[]` | 1 km Nordic, global ECMWF blend | CC BY 4.0 / NLOD; User-Agent with contact required; "Data from MET Norway" | `*` | VERIFIED |
| **JMA forecast/warnings JSON** | `https://www.jma.go.jp/bosai/forecast/data/forecast/{officeCode}.json`; `https://www.jma.go.jp/bosai/warning/data/warning/{officeCode}.json`; area names `https://www.jma.go.jp/bosai/common/const/area.json` | latest | prefecture | JMA Public Data License (commercial OK, attribution) | `*` | VERIFIED |
| Météo-France AROME / ARPEGE | free API key at `https://portail-api.meteofrance.fr/` or via the Open-Meteo bucket above | | 1.3 km AROME | Etalab Open Licence (from memory) | | UNVERIFIED (key); available keyless through Open-Meteo bucket |
| earth.nullschool-style JSON (`cambecc/earth`) | the repo has no public data host; the app builds its JSON from NOAA GFS GRIB with `grib2json` | n/a | | MIT-licensed code, but nullschool's hosted data and site are not offered. Do not hotlink | n/a | UNVERIFIED (repo page loaded, no data URL) |

### Recommended approach for animated wind and weather layers worldwide, for free

Do not call a weather API per user. Build the layers once per model run in a cheap scheduled job, store the result in R2, and let the Worker serve it with long cache headers.

1. **Scheduled job** (GitHub Actions cron or a Cloudflare Cron Trigger + Container) every 6 h shortly after each GFS/IFS run:
   - Pull GFS 0.25 deg from NOMADS or the AWS bucket using the `.idx` byte-range trick, so you download only `UGRD/VGRD 10 m`, `TMP 2 m`, `PRMSL`, `RH 2 m`, `TCDC`, `APCP/PRATE`, `GUST` (verified: a single global 10 m wind field is 3.4 MB). Repeat for f000 to f120 at 3 h steps for animation.
   - Optionally also pull ECMWF IFS/AIFS 0p25 (open, CC-BY) as the "quality" option.
   - Convert each field to an 8-bit or 16-bit PNG (R = u, G = v, scaled to a known min/max) as in the `mapbox/webgl-wind` pattern, plus a `meta.json` with the min/max and timestamp. A global 0.25 deg wind PNG is 1440x721, roughly 1 to 3 MB; drop to 0.5 deg for mobile.
2. **Wind particles:** client-side WebGL particle shader (webgl-wind, or the `maplibre-gl-wind` family) reading that PNG. Smooth between hours by sampling two PNGs and mixing.
3. **Temperature, pressure, cloud, humidity:** either (a) paint the same PNG through a color ramp in a shader on the client (cheapest, any color scale, no tile server), or (b) pre-render XYZ tiles in the job. For pressure draw isobars from `PRMSL` with marching squares in the job and ship GeoJSON.
4. **Regional sharpness layers** over the global base, from the same job: HRRR (US 3 km), ICON-D2 (Germany/Alps 2.2 km), ICON-EU (Europe 6.5 km), HRDPS (Canada, via GeoMet WMS ready to use), AROME (France 1.3 km), MSM (Japan 5 km). Only add a region when its feather edge looks right.
5. **Zero-build fallback:** Canada's GeoMet WMS already serves wind/temperature/precip as images (verified for HRDPS wind), and NASA GIBS serves IMERG precipitation and AIRS temperature, so those need no job at all.
6. **Open-Meteo is a good "click anywhere for a point forecast and a small preview grid" source, but only while earthdar has no ads.** Their free terms forbid ads and subscriptions.

---

## 3. Satellite imagery

NASA GIBS is the backbone: keyless, CORS `*`, standard XYZ-style WMTS, global.

Tile template (VERIFIED for every layer in the examples below):

`https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/{Layer}/default/{TIME}/{TileMatrixSet}/{z}/{y}/{x}.{png|jpg}`

Note the order is `{z}/{y}/{x}` (row before column). `TIME` is `YYYY-MM-DDThh:mm:ssZ` for sub-daily layers and `YYYY-MM-DD` for daily ones. Responses carry `Cache-Control: max-age=0, no-store, no-cache` so the Worker must add its own cache headers. GetCapabilities (5.8 MB; cache it): `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/wmts.cgi?SERVICE=WMTS&request=GetCapabilities` (VERIFIED). Each layer's `<Dimension>` holds comma-separated ranges like `start/end/PT10M`; the last range's `end` is the newest frame (also the `<Default>`), so animation frames = step back by the period from that end.

| Layer ID | What it is | TileMatrixSet (max zoom) | Format | Cadence (time dimension) | Status |
|---|---|---|---|---|---|
| `GOES-East_ABI_GeoColor` | GOES-19 true-color by day, IR at night, Americas | GoogleMapsCompatible_Level7 | png | 10 min; newest was 2026-11-30T22:30Z (about 40 to 50 min behind) | VERIFIED (tile 107 KB) |
| `GOES-West_ABI_GeoColor` | GOES-18, Pacific | Level7 | png | 10 min | VERIFIED listing |
| `GOES-East_ABI_Band13_Clean_Infrared`, `GOES-East_ABI_Air_Mass`, `GOES-East_ABI_Band2_Red_Visible_1km`, `GOES-East_ABI_FireTemp`, `GOES-West_ABI_Dust` | single band and RGB products | Level6 (Band2: finer) | png | 10 min | VERIFIED listing |
| `Himawari_AHI_Band13_Clean_Infrared` | Himawari IR, Asia-Pacific | Level6 | png | 10 min; newest 2026-11-30T22:30Z | VERIFIED (tile 74 KB) |
| `Himawari_AHI_Band3_Red_Visible_1km` | Himawari visible | Level7 | png | 10 min | VERIFIED listing |
| `MODIS_Terra_CorrectedReflectance_TrueColor`, `MODIS_Aqua_CorrectedReflectance_TrueColor` | daily true-color mosaics | Level9 (250 m) | jpg | daily (P1D) | VERIFIED listing |
| `VIIRS_NOAA20_CorrectedReflectance_TrueColor`, `VIIRS_SNPP_...`, `VIIRS_NOAA21_...` | daily true-color, 250 to 375 m | Level9 | jpg | daily; newest was `2026-12-01` (the day in progress) | VERIFIED (tile 200 at z6) |
| `BlueMarble_ShadedRelief_Bathymetry` | static base globe | Level8 | jpg | none | VERIFIED listing |
| `VIIRS_Night_Lights`, `VIIRS_Black_Marble`, `VIIRS_NOAA20_DayNightBand` | night lights | Level8 | png | yearly/daily | VERIFIED listing |
| `MODIS_Terra_Cloud_Top_Temp_Day`, `..._Height_Day`, `MODIS_Terra_Cloud_Fraction_Night`, `AIRS_L2_Total_Cloud_Fraction_Day` | clouds | Level6 to 7 | png | daily | VERIFIED listing |
| `GHRSST_L4_MUR_Sea_Surface_Temperature` (+ `_Anomalies`) | sea surface temperature | Level7 | png | daily | VERIFIED (tile 27 KB for 2026-11-28) |
| `MODIS_Terra_NDSI_Snow_Cover` | snow | Level8 | png | daily | VERIFIED listing |
| `MODIS_Terra_Aerosol_Optical_Depth_3km`, `OMI_Aerosol_Index`, `OMPS_Aerosol_Index` | aerosol/dust/smoke | Level6 | png | daily | VERIFIED listing |
| `MODIS_Combined_Thermal_Anomalies_All`, `VIIRS_NOAA20_Thermal_Anomalies_375m_All`, `VIIRS_SNPP_Thermal_Anomalies_375m_Night` | active fires | Level6 to 8 | png | daily | VERIFIED listing |
| `IMERG_Precipitation_Rate_30min` | satellite rain | Level6 | png | 30 min | VERIFIED (tile) |

License: NASA open data, no restriction on commercial or ad use (NASA/EOSDIS asks for acknowledgement: "We acknowledge the use of imagery provided by services from NASA's Global Imagery Browse Services (GIBS), part of NASA's Earth Observing System Data and Information System (EOSDIS)"). Attribution text from NASA, from memory. CORS `*`.

Other satellite sources:

| Source | URL | Notes | License | CORS | Status |
|---|---|---|---|---|---|
| NOAA STAR CDN, GOES full-disk GeoColor | `https://cdn.star.nesdis.noaa.gov/GOES19/ABI/FD/GEOCOLOR/latest.jpg`, `.../1808x1808.jpg` (1.9 MB), `.../5424x5424.jpg` (11.9 MB), `.../` directory of timestamped files; GOES18 (West) same pattern | one image per frame (not map tiles); you must reproject full disk yourself | NOAA public domain | `*` | VERIFIED |
| NOAA GOES on AWS | `https://noaa-goes19.s3.amazonaws.com/ABI-L2-CMIPF/{YYYY}/{DDD}/{HH}/` NetCDF (full-res bands) | for a build job, not a Worker | public domain | S3 | VERIFIED (listing) |
| NOAA GMGSI global mosaic | `https://noaa-gmgsi-pds.s3.amazonaws.com/` hourly LW IR + visible, +/-72.7 deg | what LibreWXR uses for its satellite layer | public domain | S3 | VERIFIED (listing) |
| DWD WMS satellite | `layers=dwd:Satellite_meteosat_1km_euat_rgb_day_hrv_and_night_ir108_3h` and `dwd:Satellite_worldmosaic_3km_world_ir108_3h` on the DWD GeoServer (section 1b) | Meteosat 1 km Europe/Africa and a 3 km world IR mosaic, ready to use as WMS | DWD open data | `*` | VERIFIED (layer names present) |
| EUMETSAT (Meteosat) | EUMETSAT Data Store needs a free account and API key (LibreWXR uses it for lightning only) | MTG imagery via view service needs key | CC BY 4.0, "Contains modified EUMETSAT data" | | UNVERIFIED (key) |
| JMA Himawari | Himawari-9 via NOAA/GIBS (above) or JMA's `jmatile` satellite tiles (path not tested) | | JMA PDL | | use GIBS Himawari |

---

## 4. Point forecasts and alerts

| Source | URL (exact) | Coverage | Updates | License / attribution (ad use?) | CORS | Status |
|---|---|---|---|---|---|---|
| **NWS alerts** (api.weather.gov) | `https://api.weather.gov/alerts/active?status=actual` (GeoJSON, 1.9 MB), `/alerts/active.atom`, filter `?area=CA` or `?event=Tornado%20Warning`. The `limit` parameter is rejected (400 "not recognized") | USA | ~1 min | US Government, public domain; ad use OK. Requires a descriptive `User-Agent` | `*` | VERIFIED |
| NWS point forecast | `https://api.weather.gov/points/{lat},{lon}` then `/gridpoints/{wfo}/{x},{y}/forecast` | USA | hourly | public domain | `*` | VERIFIED (gridpoints forecast 200) |
| **MeteoAlarm (Europe)** | JSON: `https://feeds.meteoalarm.org/api/v1/warnings/feeds-{country}` (e.g. `feeds-germany`, 9.7 MB, CAP alerts in `warnings[].alert`); Atom: `https://feeds.meteoalarm.org/feeds/meteoalarm-legacy-atom-{country}` | 30+ European countries | ~minutes | feeds page fetched: "License (CC BY 4.0)"; commercial OK with attribution "MeteoAlarm" plus the issuing met service | not shown (proxy) | VERIFIED (JSON and Atom) |
| **Canada alerts** | `https://api.weather.gc.ca/collections/weather-alerts/items?f=json&limit=1` (GeoJSON, polygons) | Canada | minutes | ECCC licence (commercial OK with attribution) | `*` | VERIFIED |
| **JMA warnings** | `https://www.jma.go.jp/bosai/warning/data/warning/{officeCode}.json`, forecast `.../forecast/{officeCode}.json`; area codes `.../const/area.json` | Japan | minutes | JMA PDL (attribute JMA) | `*` | VERIFIED |
| **DWD warnings** | `https://www.dwd.de/DWD/warnungen/warnapp/json/warnings.json` (JSONP wrapper `warnWetter.loadWarnings(...)`, strip it) | Germany | ~minutes | DWD open data, "Quelle: Deutscher Wetterdienst" | `*` | VERIFIED |
| **UK Met Office warnings** | `https://www.metoffice.gov.uk/public/data/PWSCache/WarningsRSS/Region/UK` (RSS) | UK | minutes | Open Government Licence; attribution "Contains public sector information licensed under the Open Government Licence v3.0" (from memory) | not shown | VERIFIED (RSS 200) |
| **WMO Alert Hub (worldwide CAP)** | feed list in public S3: `https://cap-sources.s3.amazonaws.com/` (1000 keys in first page; per-country XML) and `https://alert-hub.s3.amazonaws.com/` (docs, `OET(v1-2)-G50.json`); site `severeweather.wmo.int` returned 403 to curl | ~100 countries, each agency's declared CAP feed | per agency | WMO Alert Hub content: CC BY 4.0 per its S3 `License (CC BY 4.0)` text; alerts remain each country's. Attribute the issuing agency | S3 | VERIFIED (both buckets); I did not parse a feed end to end |
| **Australia, BoM warnings** | `http://www.bom.gov.au/fwo/IDZ00054.warnings_vic.xml` returned 404 and the site blocks automated access (see section 1b quote). Australia's CAP is on Alert Hub via LibreWXR's mapping (BoM area codes, CC BY 4.0 per LibreWXR README) | Australia | | | | UNVERIFIED |
| **Open-Meteo** | see section 2 (also warnings not offered) | global | | non-commercial only | | VERIFIED |
| Quakes (bonus hazard feeds) | `https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/all_hour.geojson` (public domain, `*`); BMKG Indonesia `https://data.bmkg.go.id/DataMKG/TEWS/autogempa.json` (`*`) | | | | | VERIFIED |

---

## 5. Recommended stack

### 5.1 Radar (sharper and worldwide)

Base layer, global: **LibreWXR at 512 px, max zoom 12, smoothing off** (`api.librewxr.net` now, own host later), loaded as a MapLibre raster source with `tileSize: 512`. This alone fixes most of the grain, because it gives 4 times the pixels per screen area and removes the z7 cap.

Region overlays, shown only inside the region bbox (a Worker route per source):

| Region | Overlay | Worker action |
|---|---|---|
| USA | NOAA opengeo WMS `conus_bref_qcd` (also AK, Caribbean) or IEM TMS | translate `{z}/{x}/{y}` to bbox, `time=` nearest, cache 2 min |
| Canada | GeoMet `RADAR_1KM_RRAI` | same, cache 6 min |
| Germany/central Europe | DWD `dwd:Niederschlagsradar` WMS | same, cache 5 min |
| Japan | JMA `hrpns` tiles | proxy tiles, cache 5 min, add CORS header |
| Finland | FMI `Radar:radar_cappi_fikau_dbzh` | WMS |
| Norway | MET Norway radar API (use `uri` field, set User-Agent) | proxy |
| Rest of Europe | LibreWXR (OPERA inside) | none |
| Taiwan, Malaysia/Singapore, Philippines, El Salvador | LibreWXR | none |
| Everywhere else (S America, Africa, India, China, Australia, NZ, Korea) | LibreWXR global RRQPE satellite rain fill (about 2 to 4 km) plus IMERG and model precipitation | Honest label: "satellite estimate". BoM radar is not usable. KMA and IMD need keys or have no open feed |

Frame handling: one cron-refreshed JSON in KV, `{region: [{t, urlTemplate}]}`, built from each source's time dimension (WMS GetCapabilities, `targetTimes_N1.json`, `weather-maps.json`). The client plays the last 12 frames by swapping `tiles` on a raster source, with two sources preloading the next frame to avoid flicker. Cache at the edge: key = region + time + z/x/y, TTL = cadence.

### 5.2 Wind, temperature, pressure, cloud, humidity

Scheduled job (every 6 h, shortly after GFS/IFS runs) to R2, as in section 2: global GFS 0.25 deg (plus IFS/AIFS open data as option) into PNG-encoded u/v and scalar fields, `meta.json` with run time and min/max. Client: WebGL wind particles plus shader color ramps for temperature, pressure, humidity and cloud. Add ICON-EU/ICON-D2, HRRR and HRDPS as high-resolution regional patches later. All of those are free and allow commercial use with attribution (NOAA, DWD, ECMWF, ECCC).

### 5.3 Satellite

GIBS: `GOES-East_ABI_GeoColor` (Americas), `GOES-West_ABI_GeoColor`, `Himawari_AHI_Band13_Clean_Infrared` for Asia-Pacific (IR; no Himawari GeoColor layer exists in the list I pulled), plus DWD Meteosat 1 km WMS for Europe/Africa. Daily layers: VIIRS true color (`VIIRS_NOAA20_CorrectedReflectance_TrueColor`), MODIS fires/thermal anomalies, `GHRSST_L4_MUR_Sea_Surface_Temperature`, `MODIS_Terra_NDSI_Snow_Cover`, `VIIRS_Black_Marble` for night. Worker: proxy GIBS, rewrite `Cache-Control` to a long value (GIBS sends none), cache by `Layer/TIME/z/x/y`; read GetCapabilities once an hour into KV for the newest frame.

### 5.4 Alerts

Merge on the Worker into one GeoJSON of polygons with severity and an `attribution` field: NWS (US) + ECCC (Canada) + MeteoAlarm JSON (Europe) + JMA + DWD (for finer German cells) + UK Met Office RSS, and WMO Alert Hub CAP feeds for the rest. Poll every 5 min, cache 60 s. Always show the issuing agency's name.

### 5.5 What to avoid

- **Open-Meteo for anything user-facing once ads exist.** Its free terms exclude advertising and subscriptions, and rate-limit by Cloudflare account. Use the open S3 model files or GFS/IFS/ICON directly instead.
- **BoM (Australia): no scraping**, quoted above. **MetService NZ**: paid.
- **Rain Viewer free tier**: "Personal / educational only."
- **Italy's DPC feed** is CC-BY-SA 4.0 (share-alike), so check that before blending it into tiles you distribute.
- **Tiles with transparency scale badly in bytes**: serve WebP where possible (LibreWXR supports it).

### 5.6 Attribution block for the footer

"Radar: NOAA/NWS, ECCC, DWD, JMA, FMI, EUMETNET OPERA, MET Norway and others via LibreWXR. Satellite: NASA GIBS/EOSDIS, NOAA GOES, EUMETSAT. Models: NOAA GFS/HRRR, ECMWF open data (CC BY 4.0), DWD ICON, ECCC HRDPS. Alerts: NWS, ECCC, MeteoAlarm, JMA, DWD, WMO Alert Hub. Weather data by Open-Meteo.com where used."

### 5.7 Open questions and what I could not verify

- OPERA composite key naming (bucket reachable, but my guessed day prefix listed nothing).
- PAGASA (`panahon.gov.ph`) and DPC (503) did not answer.
- Exact JMA satellite tile paths; GeoMet global model layer names (`GDPS.ETA_*`).
- National licenses marked "from memory" (DWD, KNMI, CHMI, FMI, Météo-France, KMA, HKO, UK OGL, IEM credit text). Re-read each publisher's licence page before launch; all of them are open-data licenses that normally allow commercial use with attribution, but the exact wording was not fetched today.
- Whether `api.librewxr.net` will stay up and free for earthdar traffic. The README says it is run as a hobby project (Ko-fi and PayPal links) with no SLA, so plan to self-host.
