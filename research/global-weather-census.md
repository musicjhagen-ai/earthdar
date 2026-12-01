# Earthdar global weather and environment data census (2026-12-01)

Method. Every URL marked VERIFIED was fetched with `curl -s -m 30` or an equivalent client on 2026-12-01 (18:30-20:00 UTC) and returned real data (HTTP 200 plus the expected body). UNVERIFIED means no answer, blocked to scripts, key or login needed, or read only from documentation or memory. "CORS" is from the `Access-Control-Allow-Origin` header on a request sent with `Origin: https://earthdar.com` (`yes` = `*`, `yes-origin` = echoes earthdar.com, `limited` = another origin only). A Worker proxy and cache is assumed for everything, so CORS "no" is a convenience question, not a blocker. "Ads" verdict: OK = licence text read today allows commercial use with attribution; CONFIRM = licence not read or carries a condition; NO = commercial use refused or terms exclude ad-supported apps. Quotes in the licence column come from pages fetched today unless marked "(prior research)" or "(from memory)". Machine-readable version: `sources.json` (268 rows).

Companion files (not repeated here): weather-sources.md (radar, models, satellite), hazard-and-other-sources.md, english-countries-sources.md, lightning-sources.md, radio-sources.md.

## 1. Headline numbers

- **Countries and territories in the census table: 207** (WMO Members plus the territories that appear in the WMO Register of Alerting Authorities and Iowa Mesonet networks). 192 of them have at least one live path today (METAR reports, an official CAP feed, WIS2 observation datasets, or a national keyless API).
- **Sources listed: 268, of which 233 VERIFIED today** (152 are CAP warning feeds from the WMO register; 138 of those answered).
- **Live observation points counted in this session, keyless:** about **42,414** (NOAA METAR 5,195 airports in 168 countries; Sensor.Community 10,260; AirGradient 2,978; then the national networks below). By licence: 12,320 OK for ads, 27,697 CONFIRM, 2,397 NO (IOC tide gauges). Overlap between METAR and the national synoptic networks is not removed (the national figure is an upper bound by a few hundred).
- **Warnings (CAP): the national authority feed answered in 90 countries; 127 countries have an answering feed of any kind** (own or Alert Hub mirror). The register lists feeds for 131 countries; only 26 countries had an item newer than 60 days on the mirror, so most feeds are empty most days.
- **WIS2 (WMO Information System 2.0)** catalogue shows 110 countries publishing surface observations as core (free and unrestricted) data. It is the one route to live SYNOP for Africa, Latin America and Asia, but it is MQTT, not HTTP, and I did not connect to a broker.

## 2. Findings that change the plan

1. **One file gives 5,195 live weather stations in 168 countries:** `https://aviationweather.gov/data/cache/metars.cache.csv.gz` (274 KB, public domain, 1 minute refresh, rate limit "maximum 100 requests per minute"). Pair it with `stations.cache.json.gz` (9,961 sites). For a world map this beats every other single source. No CORS: Worker job writes a static GeoJSON.
2. **The WMO Register of Alerting Authorities is a ready-made index of official warning feeds** (`https://alertingauthority.wmo.int/rss.xml`, 253 KB): 303 entries, 200 countries, 160 authorities with 224 feed URLs (162 direct, 62 pointing at the Alert Hub mirror). I fetched all 162 direct feeds: 144 answered 200. sources.json has one `cap-*` row per authority (152 rows, 138 verified). Reuse terms are NOT stated by the register: treat CONFIRM except where this file read the licence (JP, DE, NO, CA, US, IE, CH).
3. **The Alert Hub S3 mirror is public**: `https://cap-sources.s3.amazonaws.com/?delimiter=/` lists 873 feeds in 211 country codes with CORS `*`. Only 26 countries had a live item (AO BH BW BZ CM CR DO EC GY IR JO LY MG MN MZ NG NU PA PK PY QA SB SZ TC TZ VU). Good fallback and a cheap way to detect when a country starts publishing.
4. **Keyless national APIs that are licence-clean for ads (read today):** Japan JMA (Public Data License 1.0), Germany DWD (CC BY 4.0) and PEGELONLINE (DL-DE-Zero), Austria GeoSphere (CC BY 4.0), Switzerland MeteoSwiss ("used without restriction"), Norway MET (NLOD 2.0/CC BY), Canada ECCC (commercial use stated), Poland IMGW (statutory re-use), Netherlands Buienradar (credit + link), Malaysia data.gov.my (CC BY 4.0), CoCoRaHS (CC BY 4.0), and NOAA/NWS/USGS/NDBC (public domain).
5. **Licence traps found today:** IOC sea-level monitoring, 2,397 gauges: "may not be used for any commercial purposes" (NO). aprs.fi API: "may only be used by applications which are free to use" (NO). Lithuania api.meteo.lt is CC BY-SA 4.0 (ShareAlike: CONFIRM). Hong Kong HKO commercial use prohibited without permission (prior research). Meteostat bulk is non-commercial (from memory). AQICN/WAQI, PurpleAir, Netatmo, Weather Underground, OpenSky, Open-Meteo free tier: not for ad-supported sites (see earlier files).
6. **Blocked to my client, not worked around:** Australian BoM (HTTP 403 "Access Denied" on data and on its copyright page), France Hub'Eau (403 on every path), Switzerland hydrodaten.admin.ch and Taiwan WRA (WAF "Request Rejected"), Estonia ilmateenistus.ee (Cloudflare challenge), Argentina SMN web service (503), India IMD (prior research: 401). A browser or Worker may be allowed; I did not change my identity to get in.
7. **Weather data is dense in Europe, East Asia, North America and Brazil; thin in Africa, the Middle East, Central Asia, South Asia and the Pacific.** There, the practical sources are METAR, WIS2 core data, the CAP register and model grids (see "Biggest gaps").

## 3. Top 40 sources to build first

Score = log10(live points) x ease (1-5) x licence factor (OK 1.0, CONFIRM 0.5). Points are measured today unless marked est. Rows already built in earthdar (NWS alerts, EA floods, ECCC alerts, NZ/AU quakes, etc.) are excluded. Ease 5 = one keyless CORS-open JSON; 4 = one file, needs a proxy or parsing; 3 = many small calls or WFS/XML; 2 = heavy or key; 1 = MQTT/NetCDF.

| # | Source | Country | Live points | Ease | Ads | Score | First step |
|---|---|---|---|---|---|---|---|
| 1 | NOAA AWC METAR cache (every airport) (`awc-metar-cache`) | XX | 5,195 | 4 | OK | 31.4 | Worker fetches metars.cache.csv.gz each minute, joins stations.cache.json.gz, writes one GeoJSON |
| 2 | IMGW Poland: synop 62 + meteo 788 + hydro 913 + warnings (`pl-imgw-bundle`) | PL | 1,763 | 5 | OK | 16.2 | Four JSON calls, CORS open; attribution "IMGW-PIB" |
| 3 | JMA AMeDAS snapshot (`jp-jma-amedas`) | JP | 1,286 | 5 | OK | 15.5 | latest_time.txt then map/{time}.json + amedastable.json; CORS open |
| 4 | Sensor.Community PM + weather sensors (`sensor-community`) | XX | 10,260 | 4 | CONFIRM | 15.5 | data.json (8.5 MB): thin it in the Worker to 5-decimals lat/lon + PM2.5/temp; confirm ODbL wording |
| 5 | PEGELONLINE German river gauges (`de-pegelonline`) | DE | 788 | 5 | OK | 14.5 | stations.json with currentMeasurement; DL-DE-Zero |
| 6 | GeoSphere Austria TAWES (`at-geosphere-tawes`) | AT | 288 | 5 | OK | 12.3 | station/current/tawes-v1-10min with all station ids; CC BY 4.0 |
| 7 | USGS streamgages (prior research, 10k+ sites) (`us-usgs-water-iv`) | US | 10,000 | 3 | OK | 12.0 | bbox queries are slow (20 s measured): cache per tile in KV |
| 8 | ECCC SWOB stations (plus AQHI, hydrometric) (`ca-eccc-swob`) | CA | 844 | 4 | OK | 11.7 | OGC API items with bbox + datetime; 15 KB per report, so ask for few properties |
| 9 | NOAA NDBC latest buoy obs (`ndbc-latest-obs`) | XX | 814 | 4 | OK | 11.6 | One 97 KB text file; Worker converts; pair with activestations.xml |
| 10 | MeteoSwiss OGD stations (`ch-meteoswiss-ogd`) | CH | 160 | 4.5 | OK | 9.9 | VQHA80.csv one file; "Source: MeteoSwiss" |
| 11 | Buienradar Netherlands 40 stations (`nl-buienradar`) | NL | 40 | 5 | OK | 8.0 | One JSON; credit with hyperlink to buienradar.nl |
| 12 | NOAA CO-OPS water level / tide (`noaa-coops-stations`) | US | 303 | 3 | OK | 7.4 | Station list then product=water_level&date=latest per station (cron + KV) |
| 13 | SMHI Sweden obs 226 + hydro 697 (`se-smhi-metobs`) | SE | 923 | 5 | CONFIRM | 7.4 | station-set/all for each parameter; confirm CC BY wording |
| 14 | DWD station observations (POI files, 882 fresh) (`de-dwd-poi`) | DE | 882 | 2.5 | OK | 7.4 | Fan-out of 974 small CSVs hourly in a Worker cron, merged to one file |
| 15 | OpenWindMap/Pioupiou wind sensors (`openwindmap-pioupiou`) | XX | 667 | 5 | CONFIRM | 7.1 | One 649 KB JSON, CORS open; read the data-licensing page first |
| 16 | AirGradient public monitors (`airgradient-world`) | XX | 2,978 | 4 | CONFIRM | 6.9 | One 1.6 MB JSON; no CORS so proxy; confirm terms |
| 17 | IPMA Portugal stations (`pt-ipma`) | PT | 551 | 5 | CONFIRM | 6.9 | obs-surface.geojson one file; confirm licence |
| 18 | SaveEcoBot Ukraine air + radiation (`ua-saveecobot`) | UA | 472 | 5 | CONFIRM | 6.7 | One 376 KB JSON, CORS open; licence unspecified: ask them |
| 19 | Taiwan CWA stations via public S3 (`tw-cwa-open-s3`) | TW | 1,239 | 4 | CONFIRM | 6.2 | O-A0001-001.json + O-A0003-001.json, 10 min; confirm Open Data licence |
| 20 | SMN Mexico municipal conditions 9,852 (`mx-smn-forecast-all`) | MX | 9,852 | 3 | CONFIRM | 6.0 | gz JSON, 3 h; forecast not observation |
| 21 | Finland road weather 533 + FMI 186 (`fi-digitraffic-weather`) | FI | 719 | 4 | CONFIRM | 5.7 | Digitraffic needs Accept-Encoding gzip; FMI WFS timevaluepair |
| 22 | INMET Brazil stations 539 (+ ANA 5,482 telemetric list) (`br-inmet-stations`) | BR | 539 | 4 | CONFIRM | 5.5 | CORS allows earthdar.com; readings via estacao/{start}/{end}/{code} |
| 23 | Argo float positions (3,104 floats/week) (`argo-profiles-weekly`) | XX | 3,104 | 3 | CONFIRM | 5.2 | Weekly index CSV: ocean layer of float tracks |
| 24 | BfS gamma dose-rate probes (`de-bfs-odl`) | DE | 1,673 | 3 | CONFIRM | 4.8 | WFS GeoJSON, hourly; unusual layer but easy |
| 25 | Air4Thai 182 stations (`th-air4thai`) | TH | 182 | 4 | CONFIRM | 4.5 | One 142 KB JSON over plain HTTP, proxy it |
| 26 | DMI Denmark (keyless since 2025) (`dk-dmi-metobs`) | DK | 137 | 4 | CONFIRM | 4.3 | Query by datetime window; CORS open; confirm CC BY |
| 27 | UBA Germany air quality (`de-uba-air`) | DE | 493 | 3 | CONFIRM | 4.0 | stations/json then airquality/json for the last hour |
| 28 | CHMI Czechia 474 stations (10 min JSON) (`cz-chmi-10min`) | CZ | 474 | 2.5 | CONFIRM | 3.3 | Fan-out of one file per station; also hydrology 548 |
| 29 | MeteoGalicia Spain 167 (`es-meteogalicia`) | ES | 167 | 3 | CONFIRM | 3.3 | Per-station 10 min call; no CORS |
| - | **Strategic, not scored:** WIS2 Global Broker (`wis2-gdc` catalogue lists 122 centres with observations) | XX | 10,000+ est | 1 | OK (core data) | - | Spike: MQTT subscriber on a small VM or Worker TCP socket; start with Africa/Asia/LatAm centres; keep last value per station |
| 30 | **Alerts:** WMO Register of Alerting Authorities (feed index, 131 countries) (`wmo-alerting-register`) | XX | 131 countries | - | OK | - | Build once: cron fetch of each CAP feed, normalise polygons; one cap-* row per authority is in sources.json |
| 31 | **Alerts:** MeteoAlarm legacy Atom, 38 European countries (`meteoalarm-legacy-atom`) | EU | 38 countries | - | CONFIRM | - | Heavy (2.8 MB for Germany): cache per country in KV |
| 32 | **Alerts:** JMA warnings map.json (`jp-jma-warnings`) | JP | 1 feed | - | OK | - | Open licence (PDL 1.0), 148 KB |
| 33 | **Alerts:** DWD warnings JSON (CC BY 4.0) (`de-dwd-warnings`) | DE | 1 feed | - | OK | - | 211 KB JSONP, municipality codes need DWD polygons |
| 34 | **Alerts:** MET Norway metalerts (NLOD/CC BY) (`no-metno-alerts`) | NO | 1 feed | - | OK | - | GeoJSON polygons, 64 KB |
| 35 | **Alerts:** IMGW warnings (meteo + hydro) (`pl-imgw-warnings`) | PL | 1 feed | - | OK | - | Two JSON feeds, powiat codes |
| 36 | **Alerts:** INMET Brazil active alerts (`br-inmet-alerts`) | BR | 1 feed | - | CONFIRM | - | 403 KB CAP-like JSON; licence to confirm |
| 37 | **Alerts:** SMN Argentina CAP (`ar-smn-cap`) | AR | 1 feed | - | CONFIRM | - | 419 KB CAP index |
| 38 | **Alerts:** KMA Korea CAP (`kr-kma-cap`) | KR | 1 feed | - | CONFIRM | - | 27 KB; warnings + earthquakes |
| 39 | **Alerts:** WMO Alert Hub S3 mirror (211 country codes, 26 live) (`alerthub-s3-mirror`) | XX | 26 countries | - | CONFIRM | - | Cheap CORS-open fallback where national feed blocks scripts; list bucket for new feeds |

Numbers 1-29 are live-data sources; the last ten are warning sources to add to the existing alerts layer.

## 4. Do not build on these (licence says no, or no stable access)

| Source | Why | Evidence |
|---|---|---|
| IOC sea-level monitoring (2,397 gauges) | commercial use refused | "Data and products available on this web-site may not be used for any commercial purposes" |
| aprs.fi API (CWOP/APRS weather) | free apps only | "may only be used by applications which are free to use and available to the general public" |
| Australian BoM | blocked, no scraping | HTTP 403 Access Denied on JSON and on its copyright page; prior research: no scraping |
| Meteostat bulk | non-commercial | CC BY-NC 4.0 (from memory) |
| Ogimet SYNOP | no reuse terms, ad-supported, empty answer | request returned 200 with 0 bytes |
| AQICN / WAQI | explicit agreement needed | page: "requires explicit agreement wit the World Air Quality Index team" |
| PurpleAir, Netatmo, Weather Underground | key + restricted terms or owner-only | prior research and today's developer pages |
| weather.cma.cn map API (2,440 cities) | undocumented web endpoint | works, CORS open, no terms read: prototype only |
| HKO (Hong Kong) | commercial use prohibited without permission | prior research quote; ask mailbox@hko.gov.hk |

## 5. Census by region

Columns. **Portal** = NMHS or open-data portal home page, [V] reachable today, [B] answered but blocked (401/403/429), [U] no answer. **METAR** = stations with a report in the last 3 hours (Iowa Mesonet country networks; US and Canada counted from the AWC file by ICAO prefix, approximate). **CAP** = `Y` if the national authority CAP feed (from the WMO register) answered today (number = index items listed, not necessarily active alerts), `M` if only the WMO Alert Hub S3 mirror feed answered (mostly old test alerts), `+` = an item newer than 60 days exists on the mirror, `-` none. **WIS2** = number of observation datasets the country's centre publishes in the WIS2 catalogue. **National keyless live** = verified keyless sources in sources.json: O obs, H hydro, A air quality, M marine, R radiation, C citizen, F forecast grid; number = points; `?` = licence CONFIRM, `!` = licence NO. **Free key** = official obs behind a free key (not called). **Radar** = N national open radar (see weather-sources.md), O via EUMETNET OPERA composite in LibreWXR, `-` none. Model grids (ICON/IFS/GFS) cover every country and are not listed per row.

### North America (3 countries/territories; METAR stations 3,123; own CAP feed answered in 2)

| ISO | Country | Pop (M) | Portal | METAR | CAP | WIS2 | National keyless live | Free key | Radar | Best path now |
|---|---|---|---|---|---|---|---|---|---|---|
| US | United States | 335 | www.weather.gov [V] | 2573 | Y(4) | 16 | O~20000 M303 O~2800 O~2000 H~10000 | - | N | national API |
| MX | Mexico | 130 | smn.conagua.gob.mx [V] | 64 | - | 2 | F~9852? | - | - | national hydro/air only |
| CA | Canada | 40 | eccc-msc.github.io/open-data [V] | 486 | Y(207) | 7 | O844 F~844 A~300 H~1700 | - | N | national API |

### Central America & Caribbean (27 countries/territories; METAR stations 86; own CAP feed answered in 7)

| ISO | Country | Pop (M) | Portal | METAR | CAP | WIS2 | National keyless live | Free key | Radar | Best path now |
|---|---|---|---|---|---|---|---|---|---|---|
| GT | Guatemala | 18 | insivumeh.gob.gt [V] | 10 | - | - | - | - | - | METAR only |
| HT | Haiti | 11.7 | www.meteo-haiti.gouv.ht [V] | 2 | - | - | - | - | - | METAR only |
| DO | Dominican Republic | 11.3 | www.onamet.gob.do [B] | 9 | M(50)+ | 1 | - | - | - | WIS2 (core) |
| CU | Cuba | 11 | www.insmet.cu [U] | 8 | - | 1 | - | - | - | WIS2 (core) |
| HN | Honduras | 10 | cenaos.gob.hn [U] | 13 | - | 1 | - | - | - | WIS2 (core) |
| NI | Nicaragua | 7 | www.ineter.gob.ni [U] | 4 | - | - | - | - | - | METAR only |
| SV | El Salvador | 6.3 | www.marn.gob.sv [B] | 5 | - | - | - | - | O | METAR only |
| CR | Costa Rica | 5.2 | www.imn.ac.cr [V] | 4 | M(1)+ | 1 | - | - | - | WIS2 (core) |
| PA | Panama | 4.5 | www.imhpa.gob.pa [V] | 6 | M(13)+ | 2 | - | - | - | WIS2 (core) |
| PR | Puerto Rico (US) | 3.2 | www.weather.gov/sju [V] | - | - | - | - | - | - | model grid only |
| JM | Jamaica | 2.8 | metservice.gov.jm [V] | 2 | Y(1) | 1 | - | - | - | WIS2 (core) |
| TT | Trinidad and Tobago | 1.4 | www.metoffice.gov.tt [V] | 1 | Y(850) | 1 | - | - | - | WIS2 (core) |
| BZ | Belize | 0.4 | www.nms.gov.bz [V] | 1 | Y+ | 1 | - | - | - | WIS2 (core) |
| BS | Bahamas | 0.4 | www.bahamasweather.org.bs [U] | 4 | - | 1 | - | - | - | WIS2 (core) |
| BB | Barbados | 0.3 | www.barbadosweather.org [V] | 1 | Y | 2 | - | - | - | WIS2 (core) |
| LC | Saint Lucia | 0.18 | www.slumaffe.org [V] | 2 | Y(5) | 1 | - | - | - | WIS2 (core) |
| GD | Grenada | 0.12 | www.grenadametservice.com [U] | 1 | - | 1 | - | - | - | WIS2 (core) |
| VC | Saint Vincent and the Grenadines | 0.11 | www.vincymet.com [U] | 1 | - | 1 | - | - | - | WIS2 (core) |
| AG | Antigua and Barbuda | 0.1 | www.antiguamet.com [V] | 2 | - | 1 | - | - | - | WIS2 (core) |
| DM | Dominica | 0.07 | www.dominicameteorologicalservice.com [U] | 4 | - | 1 | - | - | - | WIS2 (core) |
| KN | Saint Kitts and Nevis | 0.05 | www.metservice.gov.kn [U] | 1 | - | 1 | - | - | - | WIS2 (core) |
| VG | British Virgin Islands | 0.05 | - | 1 | M | 1 | - | - | - | WIS2 (core) |
| KY | Cayman Islands | 0.05 | - | 2 | - | 1 | - | - | - | WIS2 (core) |
| AI | Anguilla | 0.05 | - | 1 | Y | 1 | - | - | - | WIS2 (core) |
| CW | Curacao and Sint Maarten | 0.05 | - | - | Y(1) | - | - | - | - | model grid only |
| TC | Turks and Caicos | 0.05 | - | 1 | M(17)+ | 1 | - | - | - | WIS2 (core) |
| MS | Montserrat | 0.05 | - | - | - | 1 | - | - | - | WIS2 (core) |

### South America (12 countries/territories; METAR stations 309; own CAP feed answered in 5)

| ISO | Country | Pop (M) | Portal | METAR | CAP | WIS2 | National keyless live | Free key | Radar | Best path now |
|---|---|---|---|---|---|---|---|---|---|---|
| BR | Brazil | 213 | portal.inmet.gov.br [V] | 107 | Y(6) | 1 | O539? H~5482? | - | - | national API |
| CO | Colombia | 52 | www.ideam.gov.co [V] | 45 | Y(13) | - | O~4000? | - | - | national API |
| AR | Argentina | 46 | www.smn.gob.ar [B] | 53 | Y(601) | 2 | - | - | - | WIS2 (core) |
| PE | Peru | 34 | www.senamhi.gob.pe [U] | 28 | - | 1 | - | - | - | WIS2 (core) |
| VE | Venezuela | 28 | www.inameh.gob.ve [U] | 6 | - | 1 | - | - | - | WIS2 (core) |
| CL | Chile | 19.6 | www.meteochile.gob.cl [V] | 16 | Y(7) | 2 | - | yes | - | free key (national) |
| EC | Ecuador | 18 | www.inamhi.gob.ec [V] | 18 | M(27)+ | 1 | - | - | - | WIS2 (core) |
| BO | Bolivia | 12 | senamhi.gob.bo [V] | 22 | - | - | - | - | - | METAR only |
| PY | Paraguay | 6.9 | www.meteorologia.gov.py [U] | 3 | M(12)+ | 2 | - | - | - | WIS2 (core) |
| UY | Uruguay | 3.4 | www.inumet.gub.uy [V] | 7 | Y(8) | 1 | - | - | - | WIS2 (core) |
| GY | Guyana | 0.8 | hydromet.gov.gy [V] | 3 | M(3)+ | 1 | - | - | - | WIS2 (core) |
| SR | Suriname | 0.6 | www.meteosur.sr [U] | 1 | - | 1 | - | - | - | WIS2 (core) |

### Europe (43 countries/territories; METAR stations 835; own CAP feed answered in 30)

| ISO | Country | Pop (M) | Portal | METAR | CAP | WIS2 | National keyless live | Free key | Radar | Best path now |
|---|---|---|---|---|---|---|---|---|---|---|
| RU | Russia | 144 | meteoinfo.ru [V] | 76 | Y(267) | 4 | - | - | - | WIS2 (core) |
| DE | Germany | 84 | opendata.dwd.de [V] | 70 | Y(15) | 4 | O974 O~466 O~1000? H788 A493? R1673? | - | N | national API |
| GB | United Kingdom | 69 | www.metoffice.gov.uk [V] | 88 | Y(16) | 16 | H~4500 H~400? A~170? | yes | O | national hydro/air only |
| FR | France | 68 | meteo.data.gouv.fr [V] | 105 | Y | 2 | - | yes | O | free key (national) |
| IT | Italy | 59 | www.meteoam.it [V] | 64 | Y(10) | 12 | O~1500? | - | O | national API |
| ES | Spain | 48 | opendata.aemet.es [V] | 55 | Y(41) | - | O167? C421? | yes | O | national API |
| UA | Ukraine | 38 | meteo.gov.ua [V] | - | Y(81) | 2 | A472? | - | - | national hydro/air only |
| PL | Poland | 37.5 | danepubliczne.imgw.pl [V] | 15 | Y | 1 | O~62 O788 H913 A~280? | - | N | national API |
| RO | Romania | 19 | www.meteoromania.ro [V] | 17 | Y | - | - | - | O | METAR only |
| NL | Netherlands | 17.9 | dataplatform.knmi.nl [V] | 29 | Y | - | O40 A~100? | yes | O | national API |
| BE | Belgium | 11.8 | opendata.meteo.be [V] | 5 | - | 2 | O~30? A~120? | - | O | national API |
| CZ | Czechia | 10.9 | opendata.chmi.cz [V] | 9 | Y | - | O474? | - | N | national API |
| SE | Sweden | 10.6 | opendata.smhi.se [V] | 46 | Y | 4 | O226? H697? | - | O | national API |
| PT | Portugal | 10.4 | www.ipma.pt [V] | 15 | Y(4) | - | O566? | - | O | national API |
| GR | Greece | 10.4 | www.hnms.gr [U] | 27 | - | - | - | - | - | METAR only |
| HU | Hungary | 9.6 | odp.met.hu [V] | 9 | - | - | O~100? | - | O | national API |
| BY | Belarus | 9.2 | pogoda.by [V] | 3 | Y(17) | 1 | - | - | - | WIS2 (core) |
| AT | Austria | 9.1 | data.hub.geosphere.at [V] | 8 | Y(83) | 1 | O288 | - | O | national API |
| CH | Switzerland | 8.9 | opendatadocs.meteoswiss.ch [V] | 16 | - | 5 | O160 | - | N | national API |
| RS | Serbia | 6.6 | www.hidmet.gov.rs [V] | 10 | Y | 1 | - | - | - | WIS2 (core) |
| BG | Bulgaria | 6.4 | www.meteo.bg [V] | 8 | - | 1 | - | - | - | WIS2 (core) |
| DK | Denmark | 5.96 | opendatadocs.dmi.dk [U] | 13 | Y | - | O137? | - | O | national API |
| NO | Norway | 5.6 | api.met.no [V] | 65 | Y(112) | - | - | yes | N | free key (national) |
| FI | Finland | 5.6 | en.ilmatieteenlaitos.fi/open-data [V] | 24 | Y(9) | - | O186? O533? H~500? | - | N | national API |
| SK | Slovakia | 5.4 | www.shmu.sk [V] | 5 | Y(67) | - | - | - | O | METAR only |
| IE | Ireland | 5.3 | www.met.ie [V] | 9 | Y(1) | 2 | M~20? H~2043? O19 | - | O | national API |
| HR | Croatia | 3.85 | meteo.hr [V] | 7 | Y(56) | - | O64? | - | O | national API |
| BA | Bosnia and Herzegovina | 3.2 | www.fhmzbih.gov.ba [V] | 2 | Y(44) | - | - | - | - | METAR only |
| LT | Lithuania | 2.9 | api.meteo.lt [V] | 4 | - | - | O52? | - | O | national API |
| AL | Albania | 2.8 | www.hydromet.gov.al [U] | 1 | M | - | - | - | - | METAR only |
| MD | Moldova | 2.4 | www.meteo.md [V] | 1 | - | - | - | - | - | METAR only |
| SI | Slovenia | 2.1 | meteo.arso.gov.si [V] | 4 | Y(14) | - | O100? | - | O | national API |
| LV | Latvia | 1.87 | videscentrs.lvgmc.lv [V] | 4 | Y | - | - | - | O | METAR only |
| MK | North Macedonia | 1.8 | uhmr.gov.mk [V] | 2 | Y | - | - | - | - | METAR only |
| XK | Kosovo | 1.6 | ihmk-ks.net [U] | - | - | - | - | - | - | model grid only |
| EE | Estonia | 1.37 | www.ilmateenistus.ee [B] | 6 | - | - | - | - | O | METAR only |
| CY | Cyprus | 1.3 | www.moa.gov.cy/dom [V] | 4 | Y(2) | 4 | - | - | - | WIS2 (core) |
| LU | Luxembourg | 0.67 | www.meteolux.lu [V] | 1 | - | - | - | - | O | METAR only |
| ME | Montenegro | 0.62 | www.meteo.co.me [U] | - | - | - | - | - | - | model grid only |
| MT | Malta | 0.54 | www.maltairport.com [V] | - | Y | - | - | - | - | model grid only |
| IS | Iceland | 0.39 | en.vedur.is [V] | 8 | Y | - | O~200? | - | O | national API |
| AD | Andorra | 0.08 | www.meteo.ad [V] | - | Y | - | - | - | - | model grid only |
| MC | Monaco | 0.04 | www.meteofrance.com [V] | - | - | - | - | - | - | model grid only |

### Middle East (15 countries/territories; METAR stations 113; own CAP feed answered in 3)

| ISO | Country | Pop (M) | Portal | METAR | CAP | WIS2 | National keyless live | Free key | Radar | Best path now |
|---|---|---|---|---|---|---|---|---|---|---|
| IR | Iran | 90 | www.irimo.ir [U] | - | - | 4 | - | - | - | WIS2 (core) |
| TR | Turkey | 86 | www.mgm.gov.tr [V] | 46 | - | - | - | - | - | METAR only |
| IQ | Iraq | 46 | www.meteoseism.gov.iq [V] | 4 | M | - | - | - | - | METAR only |
| YE | Yemen | 35 | www.yemenmet.gov.ye [U] | 2 | M | - | - | - | - | METAR only |
| SA | Saudi Arabia | 34 | ncm.gov.sa [V] | 33 | Y(45) | 2 | - | - | - | WIS2 (core) |
| SY | Syria | 24 | www.meteo.gov.sy [U] | 3 | Y(10) | - | - | - | - | METAR only |
| JO | Jordan | 11.3 | met.jometeo.gov.jo [U] | 3 | M(3)+ | - | - | - | - | METAR only |
| AE | United Arab Emirates | 10 | www.ncm.gov.ae [V] | 8 | - | 2 | - | - | - | WIS2 (core) |
| IL | Israel | 9.8 | ims.gov.il [V] | 3 | - | 4 | - | yes | - | free key (national) |
| PS | Palestine | 5.5 | www.pmd.ps [U] | - | - | - | - | - | - | model grid only |
| LB | Lebanon | 5.4 | www.lebmeteo.gov.lb [U] | - | - | - | - | - | - | model grid only |
| OM | Oman | 4.6 | met.gov.om [V] | 6 | M | - | - | - | - | METAR only |
| KW | Kuwait | 4.3 | www.met.gov.kw [V] | 1 | Y(1) | - | - | - | - | METAR only |
| QA | Qatar | 3 | qweather.gov.qa [U] | 3 | M(3)+ | - | - | - | - | METAR only |
| BH | Bahrain | 1.6 | www.bahrainweather.gov.bh [V] | 1 | M(5)+ | - | - | - | - | METAR only |

### Central Asia & Caucasus (10 countries/territories; METAR stations 57; own CAP feed answered in 3)

| ISO | Country | Pop (M) | Portal | METAR | CAP | WIS2 | National keyless live | Free key | Radar | Best path now |
|---|---|---|---|---|---|---|---|---|---|---|
| AF | Afghanistan | 43 | amd.gov.af [V] | - | - | - | - | - | - | model grid only |
| UZ | Uzbekistan | 36 | hydromet.uz [V] | 11 | Y(9) | - | - | - | - | METAR only |
| KZ | Kazakhstan | 20 | www.kazhydromet.kz [V] | 14 | Y(347) | 2 | - | - | - | WIS2 (core) |
| TJ | Tajikistan | 10.5 | meteo.tj [V] | 4 | - | - | - | - | - | METAR only |
| AZ | Azerbaijan | 10.2 | www.meteo.az [U] | 10 | - | - | - | - | - | METAR only |
| TM | Turkmenistan | 7.5 | www.meteo.gov.tm [U] | 7 | - | - | - | - | - | METAR only |
| KG | Kyrgyzstan | 7 | meteo.kg [V] | 2 | Y(40) | 1 | - | - | - | WIS2 (core) |
| GE | Georgia | 3.7 | nea.gov.ge [V] | 5 | - | - | - | - | - | METAR only |
| MN | Mongolia | 3.5 | namem.gov.mn [V] | 2 | - | 1 | - | - | - | WIS2 (core) |
| AM | Armenia | 3 | www.meteo.am [U] | 2 | - | - | - | - | - | METAR only |

### South Asia (7 countries/territories; METAR stations 68; own CAP feed answered in 3)

| ISO | Country | Pop (M) | Portal | METAR | CAP | WIS2 | National keyless live | Free key | Radar | Best path now |
|---|---|---|---|---|---|---|---|---|---|---|
| IN | India | 1450 | mausam.imd.gov.in [V] | 55 | Y(100) | 4 | - | - | - | WIS2 (core) |
| PK | Pakistan | 250 | www.pmd.gov.pk [U] | 8 | - | - | - | - | - | METAR only |
| BD | Bangladesh | 174 | live.bmd.gov.bd [U] | 2 | - | 1 | - | - | - | WIS2 (core) |
| NP | Nepal | 30 | mfd.gov.np [U] | 1 | - | 1 | - | - | - | WIS2 (core) |
| LK | Sri Lanka | 22 | www.meteo.gov.lk [U] | 2 | Y | - | - | - | - | METAR only |
| BT | Bhutan | 0.78 | www.nchm.gov.bt [V] | - | - | - | - | - | - | model grid only |
| MV | Maldives | 0.52 | www.meteorology.gov.mv [V] | - | Y(20) | 1 | - | - | - | WIS2 (core) |

### East Asia (7 countries/territories; METAR stations 121; own CAP feed answered in 3)

| ISO | Country | Pop (M) | Portal | METAR | CAP | WIS2 | National keyless live | Free key | Radar | Best path now |
|---|---|---|---|---|---|---|---|---|---|---|
| CN | China | 1410 | data.cma.cn [V] | 39 | - | 1 | O2440? | - | - | national API |
| JP | Japan | 123 | www.jma.go.jp [V] | 53 | Y | 1 | O1286 | - | N | national API |
| KR | South Korea | 51.7 | data.kma.go.kr [V] | 22 | Y(49) | 7 | - | yes | - | free key (national) |
| KP | North Korea | 26 | www.kma.kp [U] | - | - | - | - | - | - | model grid only |
| TW | Taiwan | 23.4 | opendata.cwa.gov.tw [V] | 6 | - | - | O876? | yes | N | national API |
| HK | Hong Kong | 7.5 | data.weather.gov.hk [V] | 1 | Y | 7 | O~80? A18? | - | N | national API |
| MO | Macao | 0.7 | www.smg.gov.mo [V] | - | - | - | - | - | - | model grid only |

### Southeast Asia (11 countries/territories; METAR stations 88; own CAP feed answered in 4)

| ISO | Country | Pop (M) | Portal | METAR | CAP | WIS2 | National keyless live | Free key | Radar | Best path now |
|---|---|---|---|---|---|---|---|---|---|---|
| ID | Indonesia | 283 | data.bmkg.go.id [V] | 27 | Y(12) | 3 | F~80000? | - | - | national hydro/air only |
| PH | Philippines | 116 | bagong.pagasa.dost.gov.ph [V] | 10 | - | 1 | - | - | N | WIS2 (core) |
| VN | Vietnam | 101 | nchmf.gov.vn [V] | 7 | - | - | - | - | - | METAR only |
| TH | Thailand | 71 | www.tmd.go.th [V] | 10 | Y(11) | 1 | A182? | yes | - | national hydro/air only |
| MM | Myanmar | 54 | www.moezala.gov.mm [V] | 1 | - | - | - | - | - | METAR only |
| MY | Malaysia | 35 | developer.data.gov.my [V] | 26 | - | 1 | F~20 | - | N | national hydro/air only |
| KH | Cambodia | 17 | www.cambodiameteo.gov.kh [U] | - | - | - | - | - | - | model grid only |
| LA | Laos | 7.7 | dmh.gov.la [U] | 4 | - | - | - | - | - | METAR only |
| SG | Singapore | 6 | www.weather.gov.sg [V] | 3 | Y(3) | 10 | O~330? | - | N | national API |
| TL | Timor-Leste | 1.4 | www.dnmg.gov.tl [V] | - | Y(2) | 1 | - | - | - | WIS2 (core) |
| BN | Brunei | 0.45 | www.mgdm.gov.bn [U] | - | - | 4 | - | - | - | WIS2 (core) |

### Oceania (18 countries/territories; METAR stations 89; own CAP feed answered in 2)

| ISO | Country | Pop (M) | Portal | METAR | CAP | WIS2 | National keyless live | Free key | Radar | Best path now |
|---|---|---|---|---|---|---|---|---|---|---|
| AU | Australia | 27 | www.bom.gov.au [V] | 56 | Y(500) | 1 | - | - | - | WIS2 (core) |
| PG | Papua New Guinea | 10.3 | www.pngnws.gov.pg [U] | - | - | 1 | - | - | - | WIS2 (core) |
| NZ | New Zealand | 5.3 | www.metservice.com [V] | - | Y(1) | 3 | - | - | - | WIS2 (core) |
| FJ | Fiji | 0.93 | www.met.gov.fj [V] | 4 | - | - | - | - | - | METAR only |
| SB | Solomon Islands | 0.74 | www.met.gov.sb [V] | 1 | M(9)+ | - | - | - | - | METAR only |
| VU | Vanuatu | 0.33 | www.vmgd.gov.vu [V] | 1 | M(2)+ | - | - | - | - | METAR only |
| PF | French Polynesia | 0.28 | www.meteo.pf [V] | 4 | - | - | - | - | - | METAR only |
| NC | New Caledonia | 0.27 | www.meteo.nc [V] | 1 | - | - | - | - | - | METAR only |
| WS | Samoa | 0.22 | www.samet.gov.ws [U] | 6 | - | - | - | - | - | METAR only |
| KI | Kiribati | 0.13 | www.mfmrd.gov.ki [U] | - | - | - | - | - | - | model grid only |
| TO | Tonga | 0.11 | www.met.gov.to [V] | 3 | - | - | - | - | - | METAR only |
| FM | Micronesia | 0.11 | www.weather.gov/guam [V] | 3 | M(19) | - | - | - | - | METAR only |
| MH | Marshall Islands | 0.04 | www.weather.gov/guam [V] | 2 | - | - | - | - | - | METAR only |
| PW | Palau | 0.018 | www.weather.gov/guam [V] | - | - | - | - | - | - | model grid only |
| CK | Cook Islands | 0.017 | www.met.gov.ck [U] | 8 | - | 1 | - | - | - | WIS2 (core) |
| NR | Nauru | 0.012 | www.naurumet.gov.nr [U] | - | - | - | - | - | - | model grid only |
| TV | Tuvalu | 0.011 | www.tuvalu.met.gov.tv [U] | - | M | - | - | - | - | model grid only |
| NU | Niue | 0.002 | niuemet.gov.nu [U] | - | M(5)+ | 1 | - | - | - | WIS2 (core) |

### Africa (54 countries/territories; METAR stations 242; own CAP feed answered in 28)

| ISO | Country | Pop (M) | Portal | METAR | CAP | WIS2 | National keyless live | Free key | Radar | Best path now |
|---|---|---|---|---|---|---|---|---|---|---|
| NG | Nigeria | 228 | nimet.gov.ng [V] | 1 | M(1)+ | 1 | - | - | - | WIS2 (core) |
| ET | Ethiopia | 130 | www.ethiomet.gov.et [V] | 1 | Y(5) | 1 | - | - | - | WIS2 (core) |
| EG | Egypt | 115 | ema.gov.eg [V] | 16 | M | - | - | - | - | METAR only |
| CD | DR Congo | 109 | www.meteortc.org [U] | - | Y(5) | - | - | - | - | model grid only |
| TZ | Tanzania | 68 | www.meteo.go.tz [V] | 15 | M(11)+ | 2 | - | - | - | WIS2 (core) |
| ZA | South Africa | 63 | www.weathersa.co.za [V] | 20 | - | 2 | - | - | - | WIS2 (core) |
| KE | Kenya | 56 | meteo.go.ke [V] | 12 | Y(5) | 1 | - | - | - | WIS2 (core) |
| UG | Uganda | 50 | www.unma.go.ug [V] | 1 | Y | - | - | - | - | METAR only |
| SD | Sudan | 50 | www.sudanmet.gov.sd [U] | - | Y(6) | - | - | - | - | model grid only |
| DZ | Algeria | 46 | www.meteo.dz [V] | 25 | Y(23) | 2 | - | - | - | WIS2 (core) |
| MA | Morocco | 38 | www.marocmeteo.ma [V] | 23 | - | 1 | - | - | - | WIS2 (core) |
| AO | Angola | 37 | www.inamet.gov.ao [U] | 8 | - | - | - | - | - | METAR only |
| GH | Ghana | 34.4 | www.meteo.gov.gh [V] | 5 | Y(5) | 2 | - | - | - | WIS2 (core) |
| MZ | Mozambique | 34 | www.inam.gov.mz [U] | 11 | M(50)+ | 1 | - | - | - | WIS2 (core) |
| CI | Cote d'Ivoire | 31.9 | sodexam.com [V] | 2 | M | 1 | - | - | - | WIS2 (core) |
| MG | Madagascar | 31.2 | www.meteomadagascar.mg [V] | - | M(5)+ | - | - | - | - | model grid only |
| CM | Cameroon | 29 | www.meteocameroon.cm [U] | 5 | M(3)+ | 1 | - | - | - | WIS2 (core) |
| NE | Niger | 27 | www.niger-meteo.ne [V] | 5 | Y(2) | - | - | - | - | METAR only |
| BF | Burkina Faso | 23.5 | www.meteoburkina.bf [V] | 2 | Y(5) | 2 | - | - | - | WIS2 (core) |
| ML | Mali | 23.3 | www.malimeteo.ml [U] | 6 | - | 1 | - | - | - | WIS2 (core) |
| MW | Malawi | 21.5 | www.metmalawi.gov.mw [V] | 2 | Y(5) | 2 | - | - | - | WIS2 (core) |
| ZM | Zambia | 21 | www.zmd.gov.zm [U] | 1 | Y(5) | 1 | - | - | - | WIS2 (core) |
| TD | Chad | 19.3 | www.meteotchad.org [V] | 1 | Y(5) | 1 | - | - | - | WIS2 (core) |
| SO | Somalia | 19 | www.somalimet.so [U] | - | Y(5) | - | - | - | - | model grid only |
| SN | Senegal | 18.5 | www.anacim.sn [V] | 13 | M | 1 | - | - | - | WIS2 (core) |
| ZW | Zimbabwe | 16.6 | www.weatherzw.org.zw [V] | 3 | Y(5) | 2 | - | - | - | WIS2 (core) |
| GN | Guinea | 14.8 | www.meteoguinee.gov.gn [U] | 1 | Y(5) | 1 | - | - | - | WIS2 (core) |
| BJ | Benin | 14.5 | www.meteobenin.bj [V] | 1 | Y(16) | 1 | - | - | - | WIS2 (core) |
| RW | Rwanda | 14.3 | www.meteorwanda.gov.rw [V] | 1 | - | 2 | - | - | - | WIS2 (core) |
| BI | Burundi | 13.7 | www.igebu.bi [V] | - | Y(41) | 1 | - | - | - | WIS2 (core) |
| TN | Tunisia | 12.3 | www.meteo.tn [V] | 12 | M | - | - | - | - | METAR only |
| SS | South Sudan | 11.9 | www.ssms.gov.ss [U] | - | Y(5) | 1 | - | - | - | WIS2 (core) |
| TG | Togo | 9.5 | www.anamet-togo.com [V] | 3 | Y(50) | 2 | - | - | - | WIS2 (core) |
| SL | Sierra Leone | 8.6 | slmet.gov.sl [V] | - | Y(2) | 1 | - | - | - | WIS2 (core) |
| LY | Libya | 7.4 | www.lnmc.ly [V] | 1 | M(8)+ | 2 | - | - | - | WIS2 (core) |
| CG | Congo | 6.3 | www.meteocongo.cg [U] | - | Y(5) | 2 | - | - | - | WIS2 (core) |
| LR | Liberia | 5.5 | www.mol.gov.lr [U] | 1 | Y(17) | - | - | - | - | METAR only |
| CF | Central African Republic | 5.4 | www.meteo-rca.org [U] | 1 | M | - | - | - | - | METAR only |
| MR | Mauritania | 5.2 | www.meteo.mr [U] | 5 | Y(10) | - | - | - | - | METAR only |
| ER | Eritrea | 3.7 | www.eritrea-met.gov.er [U] | - | - | - | - | - | - | model grid only |
| NA | Namibia | 3 | www.meteona.com [U] | 10 | - | 1 | - | - | - | WIS2 (core) |
| GM | Gambia | 2.8 | www.gm.met.gov.gm [U] | 1 | Y(5) | - | - | - | - | METAR only |
| GA | Gabon | 2.5 | www.meteogabon.ga [U] | 3 | M | - | - | - | - | METAR only |
| BW | Botswana | 2.4 | www.meteo.gov.bw [U] | 4 | M(2)+ | - | - | - | - | METAR only |
| LS | Lesotho | 2.3 | www.lesmet.org.ls [U] | - | M | - | - | - | - | model grid only |
| GW | Guinea-Bissau | 2.2 | www.inm.gw [U] | 1 | Y(10) | - | - | - | - | METAR only |
| GQ | Equatorial Guinea | 1.9 | www.meteoge.org [U] | 2 | - | - | - | - | - | METAR only |
| MU | Mauritius | 1.26 | metservice.intnet.mu [V] | 3 | M | - | - | - | - | METAR only |
| DJ | Djibouti | 1.2 | www.meteodjibouti.dj [U] | - | Y(5) | 1 | - | - | - | WIS2 (core) |
| SZ | Eswatini | 1.2 | www.swazimet.gov.sz [V] | 1 | M(4)+ | 2 | - | - | - | WIS2 (core) |
| KM | Comoros | 0.85 | www.anacm.km [U] | 8 | Y(10) | 1 | - | - | - | WIS2 (core) |
| CV | Cabo Verde | 0.6 | www.inmg.gov.cv [V] | 4 | - | 1 | - | - | - | WIS2 (core) |
| ST | Sao Tome and Principe | 0.23 | www.inm.st [V] | - | M | - | - | - | - | model grid only |
| SC | Seychelles | 0.12 | www.meteo.gov.sc [V] | 1 | Y(5) | 1 | - | - | - | WIS2 (core) |

## 6. Live observation networks (detail)

Keyless sources that returned real data today, plus the global networks. Points are stations/sensors/sites unless the notes say otherwise.

| Network | URL | Points | Interval | Ads | CORS | One snapshot |
|---|---|---|---|---|---|---|
| obs (`awc-metar-cache`, XX) | `https://aviationweather.gov/data/cache/metars.cache.csv.gz` | 5,195 | 1 min refresh | OK | no | 274 KB gz (5,199 reports) |
| obs (`tgftp-metar-cycles`, XX) | `https://tgftp.nws.noaa.gov/data/observations/metar/cycles/{HH}Z.TXT` | 5,195 | hourly | OK | no | - |
| obs (`iem-currents-country`, XX) | `https://mesonet.agron.iastate.edu/api/1/currents.json?network={CC}__ASOS` | 2,138 | 1-5 min | CONFIRM | yes | - |
| citizen-obs (`sensor-community`, XX) | `https://data.sensor.community/static/v2/data.json` | 10,260 | 5 min | CONFIRM | yes | 8.5 MB |
| citizen-obs (`opensensemap`, XX) | `https://api.opensensemap.org/boxes?format=geojson` | 17,229 | minutes | CONFIRM | yes | 12 MB+ unfiltered, times out |
| citizen-obs (`openwindmap-pioupiou`, XX) | `https://api.pioupiou.fr/v1/live-with-meta/all` | 667 | 5-10 min | CONFIRM | yes | 649 KB |
| aq (`airgradient-world`, XX) | `https://api.airgradient.com/public/api/v1/world/locations/measures/current` | 2,978 | 1-10 min | CONFIRM | no | 1.6 MB |
| aq (`openaq-s3-archive`, XX) | `https://openaq-data-archive.s3.amazonaws.com/records/csv.gz/locationid={id}/year={y}/month={m}/location-{id}-{yyyymmdd}.csv.gz` | 10,000 | daily files | CONFIRM | yes | - |
| aq (`airnow-site-locations`, XX) | `https://files.airnowtech.org/airnow/today/monitoring_site_locations.dat` | 5,180 | static | OK | yes | 3.2 MB |
| obs (`cocorahs-daily`, US) | `https://data.cocorahs.org/cocorahs/export/exportreports.aspx?ReportType=Daily&dtf=1&Format=csv&State={ST}&ReportDateType=reportdat` | 20,000 | daily | OK | yes | - |
| citizen-obs (`noaa-madis-public`, XX) | `https://madis-data.ncep.noaa.gov/madisPublic1/data/LDAD/mesonet/netCDF/{YYYYMMDD_HH00}.gz` | n/a | hourly | OK | no | 18 MB per hour |
| marine (`ioc-sea-level`, XX) | `https://www.ioc-sealevelmonitoring.org/service.php?query=stationlist&showall=all&format=json` | 2,397 | 1-15 min | NO | yes | 2.4 MB list |
| marine (`argo-profiles-weekly`, XX) | `https://data-argo.ifremer.fr/ar_index_this_week_prof.txt` | 3,104 | weekly | CONFIRM | no | 1.06 MB |
| marine (`ndbc-latest-obs`, XX) | `https://www.ndbc.noaa.gov/data/latest_obs/latest_obs.txt` | 814 | 10-60 min | OK | no | 97 KB |
| marine (`noaa-coops-stations`, US) | `https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=waterlevels` | 303 | 6 min | OK | yes | 780 KB list |
| marine (`marine-institute-ie-erddap`, IE) | `https://erddap.marine.ie/erddap/tabledap/` | 20 | 10 min | CONFIRM | yes | - |
| obs (`us-nws-api-stations`, US) | `https://api.weather.gov/stations/{id}/observations/latest` | 2,800 | 1 h | OK | yes | - |
| obs (`us-nws-xml-current-obs`, US) | `https://forecast.weather.gov/xml/current_obs/{ICAO}.xml` | 2,000 | 1 h | OK | yes | - |
| hydro (`us-usgs-water-iv`, US) | `https://waterservices.usgs.gov/nwis/iv/?format=json&bBox={w,s,e,n}&parameterCd=00060` | 10,000 | 15 min | OK | yes | 25 KB per 1 degree box |
| obs (`ca-eccc-swob`, CA) | `https://api.weather.gc.ca/collections/swob-realtime/items?f=json&datetime={t1}/{t2}` | 844 | 1 min-1 h | OK | yes | ~15 KB per report |
| aq (`ca-eccc-aqhi`, CA) | `https://api.weather.gc.ca/collections/aqhi-observations-realtime/items?f=json` | 300 | hourly | OK | yes | 2 KB per 2 items |
| hydro (`ca-eccc-hydrometric`, CA) | `https://api.weather.gc.ca/collections/hydrometric-realtime/items?f=json` | 1,700 | 5 min | OK | yes | - |
| obs (`br-inmet-stations`, BR) | `https://apitempo.inmet.gov.br/estacoes/T` | 539 | hourly | CONFIRM | yes-origin | 260 KB list |
| hydro (`br-ana-telemetry`, BR) | `https://telemetriaws1.ana.gov.br/ServiceANA.asmx/ListaEstacoesTelemetricas?statusEstacoes=0&origem=` | 5,482 | 15 min | CONFIRM | yes | 4.0 MB list |
| obs (`co-ideam-datos-gov`, CO) | `https://www.datos.gov.co/resource/sbwg-7ju4.json?$limit=1000&$order=fechaobservacion DESC` | 4,000 | hourly | CONFIRM | yes | 0.8 KB per 2 rows |
| obs (`de-dwd-poi`, DE) | `https://opendata.dwd.de/weather/weather_reports/poi/{station}-BEOB.csv` | 882 | 1 h | OK | no | 974 files x 7 KB |
| obs (`de-dwd-10min`, DE) | `https://opendata.dwd.de/climate_environment/CDC/observations_germany/climate/10_minutes/air_temperature/now/` | 466 | 10 min | OK | no | zip per station |
| obs (`de-brightsky`, DE) | `https://api.brightsky.dev/current_weather?lat={lat}&lon={lon}` | 1,000 | 10 min | CONFIRM | yes | - |
| hydro (`de-pegelonline`, DE) | `https://www.pegelonline.wsv.de/webservices/rest-api/v2/stations.json?includeTimeseries=true&includeCurrentMeasurement=true` | 788 | 15 min | OK | yes | 756 KB (10 s) |
| aq (`de-uba-air`, DE) | `https://www.umweltbundesamt.de/api/air_data/v3/stations/json?use=airquality` | 493 | hourly | CONFIRM | no | 102 KB list |
| radiation (`de-bfs-odl`, DE) | `https://www.imis.bfs.de/ogc/opendata/ows?service=WFS&version=1.1.0&request=GetFeature&typeName=opendata:odlinfo_odl_1h_latest&outp` | 1,673 | hourly | CONFIRM | yes | 1,673 features |
| hydro (`gb-ea-flood`, GB) | `https://environment.data.gov.uk/flood-monitoring/id/floods` | 4,500 | 15 min | OK | yes | - |
| hydro (`gb-sepa-kiwis`, GB) | `https://timeseries.sepa.org.uk/KiWIS/KiWIS?service=kisters&type=queryServices&request=getStationList&datasource=0&format=json` | 400 | 15 min | CONFIRM | yes | - |
| aq (`gb-defra-uk-air`, GB) | `https://uk-air.defra.gov.uk/sos-ukair/api/v1/stations` | 170 | hourly | CONFIRM | yes-origin | - |
| hydro (`ie-opw-waterlevel`, IE) | `https://waterlevel.ie/geojson/latest/` | 2,043 | 15 min | CONFIRM | no | 743 KB |
| obs (`ie-metie-obs`, IE) | `https://prodapi.metweb.ie/observations/{place}/today` | 19 | hourly | OK | yes | - |
| obs (`es-meteogalicia`, ES) | `https://servizos.meteogalicia.gal/mgrss/observacion/ultimos10minEstacionsMeteo.action?idEst={id}` | 167 | 10 min | CONFIRM | no | 0.8 KB per station |
| citizen-obs (`es-meteoclimatic`, ES) | `http://www.meteoclimatic.net/feed/rss/ESCAT` | 421 | 10 min | CONFIRM | no | 604 KB per region |
| obs (`pt-ipma`, PT) | `https://api.ipma.pt/open-data/observation/meteorology/stations/obs-surface.geojson` | 551 | hourly | CONFIRM | yes | 436 KB |
| obs (`it-arpa-lombardia`, IT) | `https://www.dati.lombardia.it/resource/nf78-nj6b.json` | 1,500 | 10 min | CONFIRM | yes | - |
| obs (`nl-buienradar`, NL) | `https://data.buienradar.nl/2.0/feed/json` | 40 | 10 min | OK | yes | 34 KB |
| aq (`nl-luchtmeetnet`, NL) | `https://api.luchtmeetnet.nl/open_api/stations` | 100 | hourly | CONFIRM | yes | - |
| obs (`be-rmi-synop`, BE) | `https://opendata.meteo.be/geoserver/synop/wfs?service=WFS&version=2.0.0&request=GetFeature&typeName=synop:synop_data&outputFormat=` | 30 | 10 min | CONFIRM | no | - |
| aq (`be-irceline`, BE) | `https://geo.irceline.be/sos/api/v1/stations` | 120 | hourly | CONFIRM | yes-origin | - |
| obs (`ch-meteoswiss-ogd`, CH) | `https://data.geo.admin.ch/ch.meteoschweiz.messwerte-aktuell/VQHA80.csv` | 160 | 10 min | OK | yes | 16 KB |
| obs (`at-geosphere-tawes`, AT) | `https://dataset.api.hub.geosphere.at/v1/station/current/tawes-v1-10min?parameters=TL,FF&station_ids={ids}` | 288 | 10 min | OK | yes | ~1.5 KB per 4 stations (est 80 KB all) |
| obs (`dk-dmi-metobs`, DK) | `https://opendataapi.dmi.dk/v2/metObs/collections/observation/items?limit=3000&datetime={t1}/{t2}` | 137 | 10 min | CONFIRM | yes | 820 KB per 3,000 obs |
| obs (`se-smhi-metobs`, SE) | `https://opendata-download-metobs.smhi.se/api/version/latest/parameter/1/station-set/all/period/latest-hour/data.json` | 226 | hourly | CONFIRM | yes | 60 KB |
| hydro (`se-smhi-hydro`, SE) | `https://opendata-download-hydroobs.smhi.se/api/version/latest/parameter/1.json` | 697 | daily | CONFIRM | yes | 573 KB |
| obs (`fi-fmi-wfs-obs`, FI) | `https://opendata.fmi.fi/wfs?service=WFS&version=2.0.0&request=getFeature&storedquery_id=fmi::observations::weather::timevaluepair&` | 186 | 10 min | CONFIRM | yes | 860 KB per 30 min |
| obs (`fi-digitraffic-weather`, FI) | `https://tie.digitraffic.fi/api/weather/v1/stations/data` | 533 | 10 min | CONFIRM | yes | 392 KB gz |
| hydro (`fi-syke-hydro`, FI) | `https://rajapinnat.ymparisto.fi/api/Hydrologiarajapinta/1.1/odata/Paikka` | 500 | daily | CONFIRM | yes | - |
| obs (`is-vedur-xml`, IS) | `https://xmlweather.vedur.is/?op_w=xml&type=obs&lang=en&view=xml&ids={ids}` | 200 | 1 h | CONFIRM | yes | - |
| obs (`lt-meteo-api`, LT) | `https://api.meteo.lt/v1/stations` | 52 | hourly | CONFIRM | no | 5.7 KB list |
| obs (`pl-imgw-synop`, PL) | `https://danepubliczne.imgw.pl/api/data/synop` | 62 | 1 h | OK | yes | 14 KB |
| obs (`pl-imgw-meteo`, PL) | `https://danepubliczne.imgw.pl/api/data/meteo` | 788 | 10 min | OK | yes | 523 KB |
| hydro (`pl-imgw-hydro`, PL) | `https://danepubliczne.imgw.pl/api/data/hydro` | 913 | 1 h | OK | yes | 554 KB |
| aq (`pl-gios-air`, PL) | `https://api.gios.gov.pl/pjp-api/v1/rest/station/findAll` | 280 | hourly | CONFIRM | limited | - |
| obs (`cz-chmi-10min`, CZ) | `https://opendata.chmi.cz/meteorology/climate/now/data/10m-0-20000-0-{wsi}-{yyyymmdd}.json` | 474 | 10 min | CONFIRM | no | 134 KB per station-day |
| obs (`hu-odp-synop`, HU) | `https://odp.met.hu/weather/weather_reports/synoptic/hungary/10_minutes/` | 100 | 10 min | CONFIRM | no | - |
| obs (`si-arso-obs`, SI) | `https://meteo.arso.gov.si/uploads/probase/www/observ/surface/text/sl/observationAms_si_latest.xml` | 124 | 30 min | CONFIRM | yes | 786 KB |
| obs (`hr-dhmz-xml`, HR) | `https://vrijeme.hr/hrvatska_n.xml` | 64 | hourly | CONFIRM | no | 20 KB |
| aq (`ua-saveecobot`, UA) | `https://api.saveecobot.com/output.json` | 472 | 5-30 min | CONFIRM | yes | 376 KB |
| obs (`jp-jma-amedas`, JP) | `https://www.jma.go.jp/bosai/amedas/data/map/{yyyymmddhhmm00}.json` | 1,286 | 10 min | OK | yes | 348 KB |
| obs (`tw-cwa-open-s3`, TW) | `https://cwaopendata.s3.ap-northeast-1.amazonaws.com/Observation/O-A0001-001.json` | 1,239 | 10 min | CONFIRM | yes | 1.36 MB + 0.67 MB |
| obs (`hk-hko-opendata`, HK) | `https://data.weather.gov.hk/weatherAPI/opendata/weather.php?dataType=rhrread&lang=en` | 80 | hourly | CONFIRM | yes | - |
| aq (`hk-aqhi`, HK) | `https://dashboard.data.gov.hk/api/aqhi-individual?format=json` | 18 | hourly | CONFIRM | yes | - |
| obs (`sg-datagovsg-v2`, SG) | `https://api-open.data.gov.sg/v2/real-time/api/rainfall` | 330 | 1-5 min | CONFIRM | yes | 12.7 KB |
| aq (`th-air4thai`, TH) | `http://air4thai.pcd.go.th/services/getNewAQI_JSON.php` | 182 | hourly | CONFIRM | no | 142 KB |
| obs (`cn-cma-weather`, CN) | `https://weather.cma.cn/api/map/weather/1` | 2,440 | 1 h | CONFIRM | yes | 317 KB |

Key-gated or unverified networks (free keys to register, all server side): MET Norway Frost (client id), KNMI (key), AEMET (key), Meteo-France portal (key), KMA apihub (key), Taiwan CWA REST (Authorization), Chile DMC (token), OpenAQ v3 (X-API-Key), AirNow API (key), Copernicus Marine in-situ (account), Met Office DataHub (key), Israel IMS (token), TMD Thailand (key). None were called.

## 7. Marine, hydrology and air quality by country

| Type | Country | Source | Points | Ads | Status |
|---|---|---|---|---|---|
| marine | US | `noaa-coops-stations` | 303 | OK | VERIFIED |
| marine | EU | `emodnet-physics` | n/a | CONFIRM | UNVERIFIED |
| marine | IE | `marine-institute-ie-erddap` | 20 | CONFIRM | VERIFIED |
| hydro | US | `us-usgs-water-iv` | 10,000 | OK | VERIFIED |
| aq | CA | `ca-eccc-aqhi` | 300 | OK | VERIFIED |
| hydro | CA | `ca-eccc-hydrometric` | 1,700 | OK | VERIFIED |
| hydro | BR | `br-ana-telemetry` | 5,482 | CONFIRM | VERIFIED |
| hydro | DE | `de-pegelonline` | 788 | OK | VERIFIED |
| aq | DE | `de-uba-air` | 493 | CONFIRM | VERIFIED |
| radiation | DE | `de-bfs-odl` | 1,673 | CONFIRM | VERIFIED |
| hydro | GB | `gb-ea-flood` | 4,500 | OK | VERIFIED |
| hydro | GB | `gb-sepa-kiwis` | 400 | CONFIRM | VERIFIED |
| aq | GB | `gb-defra-uk-air` | 170 | CONFIRM | VERIFIED |
| hydro | IE | `ie-opw-waterlevel` | 2,043 | CONFIRM | VERIFIED |
| hydro | FR | `fr-hubeau-hydro` | 3,000 | CONFIRM | UNVERIFIED |
| aq | NL | `nl-luchtmeetnet` | 100 | CONFIRM | VERIFIED |
| aq | BE | `be-irceline` | 120 | CONFIRM | VERIFIED |
| hydro | CH | `ch-bafu-hydro` | 250 | CONFIRM | UNVERIFIED |
| aq | NO | `no-nilu-aq` | 100 | CONFIRM | UNVERIFIED |
| hydro | SE | `se-smhi-hydro` | 697 | CONFIRM | VERIFIED |
| hydro | FI | `fi-syke-hydro` | 500 | CONFIRM | VERIFIED |
| hydro | PL | `pl-imgw-hydro` | 913 | OK | VERIFIED |
| aq | PL | `pl-gios-air` | 280 | CONFIRM | VERIFIED |
| aq | UA | `ua-saveecobot` | 472 | CONFIRM | VERIFIED |
| hydro | TW | `tw-wra-hydro` | 300 | CONFIRM | UNVERIFIED |
| aq | HK | `hk-aqhi` | 18 | CONFIRM | VERIFIED |
| aq | TH | `th-air4thai` | 182 | CONFIRM | VERIFIED |
| aq | AU | `au-nsw-airquality` | 50 | CONFIRM | UNVERIFIED |
| hydro | NZ | `nz-regional-hilltop` | 1,000 | CONFIRM | UNVERIFIED |

Global marine/hydro/air: NDBC (814 live buoys, public domain), CO-OPS (303), Argo (3,104 floats/week), IOC (NO for ads), Sensor.Community, AirGradient, OpenAQ S3 (daily files), AirNow site list (5,180 sites incl. US embassies in 60 countries), GloFAS (already in the app).

## 8. Biggest gaps

1. **Africa (54 countries):** no keyless national observation API found in the checks I ran (home pages, CAP feeds and WIS2 listings; not a page-by-page crawl of every African service). Live paths: METAR (242 stations with a report in the last 3 h across the continent), WIS2 core datasets (33 African countries publish observation datasets, including Kenya, Tanzania, Nigeria, Ghana, Senegal, South Africa, Zambia and Zimbabwe), CAP via the register (SAWS and the Alert Hub mirror were empty or unreachable today). Model grids fill the rest.
2. **India, Pakistan, Bangladesh, Sri Lanka, Nepal (about 1.9 billion people):** IMD answers 401 to scripts, PMD/BMD/DOM publish CAP only. Use METAR, WIS2 (IN, BD, NP publish), CPCB/AirNow embassy monitors, Sensor.Community and AirGradient for air.
3. **Russia, Turkey, Iran, Gulf states, Central Asia:** no open obs APIs. METAR + WIS2 (RU, KZ, KG, IR, SA, AE, IL publish) + CAP where reachable.
4. **Australia and New Zealand:** BoM blocked and forbids scraping; NZ MetService has no keyless API (regional councils run Hilltop servers, one timed out). Use METAR, WIS2 (AU via IMOS only; NZ MetService publishes), state agencies, and the UK/US-style model grids. This is a visible hole for an English-language audience.
5. **China and Southeast Asia:** CMA open data needs registration and the website endpoint has no terms; Indonesia/Thailand/Philippines/Vietnam publish forecasts or CAP only. Taiwan, Japan, Korea (key), Singapore, Malaysia are the exceptions.
6. **Latin America outside Brazil/Colombia/Mexico:** Argentina SMN returned 503, Chile needs a token, Peru/Ecuador/Bolivia/Venezuela expose nothing keyless. WIS2 centres exist for AR, BR, CL, CO, CR, CU, EC, MX, PA, PE, PY, UY, VE.
7. **Western Europe synoptic data behind keys:** France, Spain, Netherlands, Norway (Frost), Italy national, UK Met Office are key-gated or blocked to my client (Hub'Eau 403). Regional keyless sets (MeteoGalicia, Lombardia, Buienradar, Environment Agency, SEPA, OPW) fill part of this.
8. **Citizen weather stations with clear licences:** Sensor.Community and AirGradient are good for air quality but are CONFIRM; CWOP/MADIS is free (public) but 18 MB NetCDF per hour. No clean source of personal weather stations (temperature/wind) with an ad-safe licence was found: Weather Underground, Netatmo, PurpleAir, Ambient are all closed or restricted.

## 9. Not done or not verified

- WIS2 broker connection (MQTT) and Global Cache downloads: catalogue verified, data flow not tested.
- MADIS hourly file contents (only the HEAD: 17.97 MB), OpenAQ API (key), Copernicus Marine, EMODnet (api timed out), AirNow hourly files (path not found), USDA SNOTEL (timed out).
- Station counts for DMI (137 seen in a 30 min sample), ECCC hydrometric/AQHI (prior research or rolling window), Lombardia, Irish OPW (2,043 features, not stations) are lower bounds or estimates, marked in sources.json notes.
- Licences marked "from memory" or CONFIRM were not re-read; where a portal page was JavaScript-only or returned 404 I say so in the row.
- Per-country depth: about 60 countries had their open-data endpoints probed one by one (the rows with national keyless data, plus the blocked ones named above). For the other ~140 rows only the portal home page, the CAP register feed, the WIS2 catalogue and the METAR count were checked; a national open-data page may exist that I did not find.
- Population figures are rounded 2025 estimates for ordering only.

