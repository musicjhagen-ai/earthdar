# Open, key-free, live public-transport vehicle feeds (verified 2026-12-09)

Purpose: feeds a Cloudflare Worker can call without an account or key, for a free ad-carrying map, so commercial use must be allowed. Everything here was fetched and decoded on 2026-12-09 around 20:40-21:00 UTC; "age" is seconds between the newest vehicle timestamp and the fetch. Counts are vehicles with a position at that moment (night-time in some regions). Tooling and raw scan output are in the session scratchpad `transit-research/` (feeds.csv = Mobility Database catalog snapshot, scan.json, scan2.json).

Already documented in `feature-sources.md` section 4b (not re-verified): Finland Digitraffic trains, Norway Entur GraphQL, NYC MTA, Minneapolis Metro Transit, Toronto TTC, SEPTA, MBTA, gtfs.de (CC BY-SA, 16 MB).

Notes that apply to all rows:
- "CORS" is the `Access-Control-Allow-Origin` header seen on the response; `none` means the Worker must proxy (all of these are plain GET). Cache 10-15 s at the edge.
- Format GTFS-RT = protobuf `FeedMessage` with `VehiclePosition`; decode with ~2 KB of reader code or `gtfs-realtime-bindings`.
- Several feeds contain junk positions (0,0, or longitude 250 in HSL; 0 values in Adelaide, Kraków): drop `|lat|<1 && |lon|<1` and `|lon|>180`.
- "Licence read" = I read the licence statement at the URL shown this session. Where it says "not re-read" the licence is the publisher's known one but its page blocked or was JS-only; re-check by hand before launch.

## 1. Verified keyless feeds with an open licence

| # | Agency / area | Country | Feed URL | Format | CORS | Size | Cadence | Vehicles now | BBox S,W,N,E | Licence (page read) | Credit text |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Netherlands, all operators (OVapi: buses, trams, metro, ferries, trains) | NL | https://gtfs.ovapi.nl/nl/vehiclePositions.pb | GTFS-RT | none | 239 KB | ~1 min (Last-Modified), age 59-91 s | 1736 | 50.7,3.3,53.6,7.3 | CC0 1.0 for the NDOV open data: https://data.ndovloket.nl/LICENTIE-CC0.TXT ; README https://gtfs.ovapi.nl/README says feeds are built from open-licence agency files | none required; courtesy "Data: NDOV Loket / OVapi" |
| 2 | Prague PID (Golemio) | CZ | https://api.golemio.cz/v2/vehiclepositions/gtfsrt/vehicle_positions.pb | GTFS-RT | * | 195 KB | 3 s old | 1051 | 49.3,12.9,50.9,15.6 | CC BY (PID open data page https://pid.cz/o-systemu/opendata/ , "licencí CC-BY"); the page says some data under stricter licences may be missing. No key needed today, but Golemio documents keys for its other endpoints and may throttle | "Zdroj: Pražská integrovaná doprava (PID), Golemio, CC BY" |
| 3 | Kraków ZTP (buses; trams in the _T file) | PL | https://gtfs.ztp.krakow.pl/VehiclePositions.pb and https://gtfs.ztp.krakow.pl/VehiclePositions_T.pb | GTFS-RT | none | 51 KB + 13 KB | 3-5 s old | 520 + 130 | 49.9,19.7,50.2,20.3 (bus file has a 0,0 outlier) | CC BY 4.0 (stated at https://gtfs.ztp.krakow.pl/ : "Licencja: Creative Commons (CC BY 4.0)") | "ZTP w Krakowie, CC BY 4.0" |
| 4 | Szczecin ZDiTM | PL | https://www.zditm.szczecin.pl/storage/gtfs/gtfs-rt-vehicles.pb | GTFS-RT | * | 12 KB | 1 min (stated), 6 s old | 154 | 53.3,14.4,53.6,14.8 | CC0 1.0 (https://www.zditm.szczecin.pl/pl/zditm/dla-programistow : "na licencji CC0 1.0, do wykorzystania w dowolnym celu") | none required; "ZDiTM Szczecin" as courtesy |
| 5 | Warsaw buses and trams (mkuran.pl re-publisher of City Hall data) | PL | https://mkuran.pl/gtfs/warsaw/vehicles.pb | GTFS-RT | none | 98 KB | 14 s old | 1090 | 52.0,20.6,52.5,21.4 | Warsaw Open Data Project Usage Terms (explicit open-data licence, credit required), read at https://mkuran.pl/gtfs/ . Third-party converter that could vanish; official source api.um.warszawa.pl needs a key | "Miasto Stołeczne Warszawa", download date (feed header timestamp) and link http://api.um.warszawa.pl |
| 6 | Turku Föli (buses) | FI | http://data.foli.fi/siri/vm | JSON (SIRI-like, gzip) | * | 132 KB (gz) | ~10 s | 108 | 60.36,22.03,60.61,22.69 | CC BY 4.0 (https://data.foli.fi/ and https://data.foli.fi/doc/index-en) | "Data: Föli / Turun seudun joukkoliikenne, CC BY 4.0, from data.foli.fi" |
| 7 | Helsinki HSL (buses, trams, metro, trains, ferries) | FI | https://realtime.hsl.fi/realtime/vehicle-positions/v2/hsl | GTFS-RT | none | 56 KB | 5 s old | 467 | 60.1,23.7,61.4,25.5 (feed has lon 250 junk) | CC BY 4.0 is HSL's published open-data licence, but https://www.hsl.fi/en/hsl/open-data returned 403 to curl: NOT re-read | "Data: HSL, CC BY 4.0" |
| 8 | Adelaide Metro | AU | https://gtfs.adelaidemetro.com.au/v1/realtime/vehicle_positions | GTFS-RT | none | 48 KB | 6-14 s old | 463-497 | -35.4,138.4,-34.6,139.0 (feed has 0,0 junk) | CC BY 4.0 (data.sa.gov.au CKAN record `https-gtfs-adelaidemetro-com-au`, license_url creativecommons.org/licenses/by/4.0) | "Adelaide Metro, Government of South Australia, CC BY 4.0" |
| 9 | Brisbane / South East Queensland (TransLink) | AU | https://gtfsrt.api.translink.com.au/api/realtime/SEQ/VehiclePositions (also /CNS/ Cairns, /NSI/ North Stradbroke) | GTFS-RT | none | 144 KB | 9 s old | 943 (SEQ), 24 (CNS) | -28.2,152.4,-26.4,153.5 (SEQ); -17.1,145.7,-16.7,145.8 (CNS) | CC BY 4.0, "Authentication is not required" (https://translink.com.au/about-translink/open-data) | "Source: Translink (Queensland Government), CC BY 4.0" |
| 10 | Spain Renfe Cercanías commuter trains | ES | https://gtfsrt.renfe.com/vehicle_positions.pb | GTFS-RT | none | 30 KB | 6 s old | 370 | 36.4,-8.1,43.7,2.8 | CC BY 4.0 (https://data.renfe.com/dataset/ubicacion-vehiculos : "Licencia: Creative Commons Attribution 4.0"); updated every 20 s | "Fuente: Renfe Operadora, CC BY 4.0" |
| 11 | Malaysia regional BAS.MY bus networks (Alor Setar, Johor Bahru, Kota Bharu, Kuching, Melaka, Kangar, Kuala Terengganu, Seremban) | MY | https://api.data.gov.my/gtfs-realtime/vehicle-position/mybas-johor (also -alor-setar, -kota-bharu, -kuching, -melaka, -kangar, -kuala-terengganu, -seremban-a / -b) | GTFS-RT | none | 0-2 KB each | 11-39 s old | 1-16 each | Johor Bahru 1.5,103.6,1.7,103.9; Alor Setar 5.6,100.3,6.1,100.5; Kuching 1.5,110.3 (point) | data.gov.my platform states CC BY 4.0 (https://developer.data.gov.my/ , "License: CC BY 4.0": platform-level statement, dataset page not readable). Fetched at ~04:50 local time | "Data.gov.my / Government of Malaysia, CC BY 4.0" |

### 1b. France (Licence Ouverte 2.0 / Etalab, compatible with CC BY, credit required)

Licence and feed list read from the transport.data.gouv.fr API (`https://transport.data.gouv.fr/api/datasets`, field `licence` = `lov2` Licence Ouverte v2.0, or `fr-lo` Licence Ouverte v1). Licence text: https://www.etalab.gouv.fr/licence-ouverte-open-licence/ . Credit: "Source: <network name> via transport.data.gouv.fr, Licence Ouverte v2.0". The `proxy.transport.data.gouv.fr/resource/<name>` URLs work with NO token (the `?token=` seen in the Mobility Database catalog is optional), send `Access-Control-Allow-Origin: *`, and are the preferred URLs. Other rows use the publisher URL; the data.gouv.fr `/api/1/datasets/r/<id>` redirect is a stable alias.

| Network | URL | Vehicles now | Size | CORS | BBox S,W,N,E | Licence |
|---|---|---|---|---|---|---|
| Lignes d'Azur | https://ara-api.enroute.mobi/rla/gtfs/vehicle-positions | 215 | 25 KB | none | 43.7,7.1,44.1,7.3 | Licence Ouverte 2.0 |
| et scolaire TBM | https://bdx.mecatran.com/utw/ws/gtfsfeed/vehicles/bordeaux?apiKey=<public-key-in-catalog> | 165 | 21 KB | * | 44.8,-0.8,45.0,-0.5 | Licence Ouverte v1 (fr-lo) |
| Astuce | https://api.mrn.cityway.fr/dataflow/vehicle-tc-tr/download?provider=TCAR&dataFormat=gtfs-rt | 154 | 15 KB | none | 49.3,1.0,49.5,1.2 | Licence Ouverte 2.0 |
| Bibus | https://proxy.transport.data.gouv.fr/resource/bibus-brest-gtfs-rt-vehicle-position | 100 | 6 KB | * | 48.4,-4.6,48.5,-4.4 | Licence Ouverte 2.0 |
| Transvilles | https://ara-api.enroute.mobi/transvilles/gtfs | 76 | 11 KB | none | 0.0,0.0,50.5,3.7 (0,0 junk in feed) | Licence Ouverte 2.0 |
| Agrégat des réseaux urbains et interurba | https://proxy.transport.data.gouv.fr/resource/atoumod-gtfs-rt-vehicle-position | 66 | 13 KB | * | 49.4,-1.9,49.7,1.1 | Licence Ouverte 2.0 |
| Astuce | https://gtfs.bus-tracker.fr/gtfs-rt/tcar/?tcar=1&tae=1&tni=1 | 58 | 543 KB | * | 49.3,1.0,49.5,1.2 | Licence Ouverte 2.0 |
| Agglobus | https://cacl.plateforme-2cloud.com/api/gtfsrt/2.0/vehiclepositions/CACL-1823-7594-1349/bin | 44 | 6 KB | none | 4.8,-52.5,5.0,-52.3 | Licence Ouverte 2.0 |
| de la zone Sud (CAESM) | https://api.pysae.com/api/v4/groups/sud_lib/gtfs-rt | 44 | 339 KB | none | 14.4,-61.0,14.6,-60.8 | Licence Ouverte 2.0 |
| Le Met' | https://proxy.transport.data.gouv.fr/resource/lemet-metz-gtfs-rt-vehicle-position | 26 | 2 KB | * | 49.1,6.1,49.1,6.2 | Licence Ouverte 2.0 |
| de la zone Centre (CACEM) | https://ext.saemartinique.ovh:4435/ProfilGtfsRt2_0RSProducer-Centre/VehiclePosition.pb | 26 | 2 KB | none | 14.6,-61.1,14.7,-61.0 | Licence Ouverte 2.0 |
| Cap Cotentin | https://app.pysae.com/api/v2/groups/transdev-cotentin/gtfs-rt | 24 | 810 KB | none | 49.5,-1.9,49.7,-1.4 | Licence Ouverte 2.0 |
| et périurbain Fil Bleu | https://data.filbleu.fr/ws-tr/gtfs-rt/opendata/vehicle-positions | 23 | 3 KB | * | 47.3,0.7,47.4,0.7 | Licence Ouverte 2.0 |
| DiviaMobilités | https://proxy.transport.data.gouv.fr/resource/divia-dijon-gtfs-rt-vehicle-position | 23 | 2 KB | * | 47.3,5.0,47.4,5.1 | Licence Ouverte 2.0 |
| Mistral | https://feed-rdtpm-toulon.ratpdev.com/VehiclePosition/GTFS-RT | 22 | 1 KB | none | 43.1,5.9,43.2,6.2 | Licence Ouverte 2.0 |
| SETRAM | https://proxy.transport.data.gouv.fr/resource/setram-lemans-gtfs-rt-vehicle-position | 22 | 2 KB | * | 48.0,0.1,48.0,0.2 | Licence Ouverte 2.0 |
| Orizo | https://api.maas-fr.cityway.fr/dataflow/vehicule-tc-tr/download?provider=ORIZO&dataFormat=gtfs-rt | 21 | 2 KB | none | 43.9,4.8,44.0,4.9 | Licence Ouverte 2.0 |
| Ametis | https://proxy.transport.data.gouv.fr/resource/ametis-amiens-gtfs-rt-vehicle-position | 20 | 1 KB | * | 49.9,2.2,49.9,2.4 | Licence Ouverte 2.0 |

Smaller Licence Ouverte feeds that also returned vehicles (3-19 each): AXO, Citéa, Corolis, MAT, Navettes saisonnières Val d'Isère, Palmbus, Réseau interurbain Aléop - Pays de la Lo, TEDbus, TIC, TOHM. Full list in scan2.json.

Bordeaux TBM's publisher URL carries a public `apiKey=` value published in the open-data catalog; it is effectively a shared open key, so treat it as a fallback only.

## 2. Feeds that work but licence is unclear or restrictive

Rule applied: licence not found in readable form, agency developer agreement not read, share-alike (ODbL), or restriction found. Most unread ones are ordinary agency/city open-data terms that usually permit commercial use with attribution, so they are the first to read by hand.

| Agency / area | Country | Feed URL | Format | CORS | Size | Vehicles now | BBox S,W,N,E | Why not in table 1 |
|---|---|---|---|---|---|---|---|---|
| Belgium national (SNCB/De Lijn/STIB/TEC composite) | BE | https://data.gtfs.be/rt/belgium/vehiclepositions.pb | GTFS-RT | none | 97 KB | 1201 | 49.6,2.6,52.1,6.1 | RESTRICTIVE: https://data.gtfs.be/LICENSE.txt allows commercial use but forbids reusing a substantial part to build a competing database ("Restricted Purpose - Competing Database Exploitation"); a live vehicle layer could arguably fall under it. Get a legal read |
| Tampere Nysse | FI | https://data.itsfactory.fi/journeys/api/1/vehicle-activity | JSON (SIRI) | * | 428 KB | 75 | 61.28,23.32,61.66,24.32 | No licence text on https://data.itsfactory.fi/ ; ITS Factory open data is commonly CC BY 4.0, not read |
| Carris Metropolitana (Lisbon region buses) | PT | https://api.carrismetropolitana.pt/vehicles.pb | GTFS-RT | * | 125 KB | 688 | 38.4,-9.5,39.0,-8.8 | Open API, no licence statement found |
| Carris (Lisbon city) | PT | https://gateway.carris.pt/gateway/gtfs/api/v2.11/GTFS/realtime/vehiclepositions | GTFS-RT | * | 32 KB | 342 | 38.7,-9.2,38.8,-9.1 | Licence not read |
| Rome (Roma Servizi per la Mobilità) | IT | https://romamobilita.it/sites/default/files/rome_rtgtfs_vehicle_positions_feed.pb | GTFS-RT | none | 88 KB | 851 | 41.7,12.2,42.1,12.7 | Open-data page shows no readable licence |
| Venice ACTV (bus and boat) | IT | https://tpl.actv.it/aut/GTFSRT/vehiclePositions and https://tpl.actv.it/nav/GTFSRT/vehiclePositions | GTFS-RT | none | 12 + 2 KB | 130 + 31 | 45.1,12.0,45.6,12.4 | Licence on the actv.avmspa.it catalog page not read |
| Turin GTT | IT | https://percorsieorari.gtt.to.it/das_gtfsrt/vehicle_position.aspx | GTFS-RT | none | 15 KB | 194 | 45.0,7.5,45.2,7.8 | Licence not found |
| BusOne proxies (Autolinee Toscane, Cotral Lazio, GTT, Busitalia Veneto, STA Alto Adige, TPL FVG, START Romagna, ...) | IT | https://proxy.busone.app/toscana/gtfs-rt/vehicle-positions.pb (pattern /<operator>/gtfs-rt/vehicle-positions.pb) | GTFS-RT | * | 2-25 KB | 350 Tuscany, 205 Turin, 108 Lazio, 94 Veneto, 66 Alto Adige, 44 FVG | Tuscany 42.6,10.1,45.5,12.1; Lazio 41.2,12.0,42.6,13.8 | Third-party aggregator; its readme says some positions are simulated or projected; no open licence stated. Not recommended |
| Vilnius | LT | https://www.stops.lt/vilnius/vehicle_positions.pb | GTFS-RT | none | 42 KB | 344 | 54.6,25.1,54.8,25.4 | No licence found |
| Kaunas | LT | https://www.stops.lt/kaunas/vehicle_positions.pb | GTFS-RT | none | 12 KB | 98 | 54.84,23.80,54.97,24.07 | No licence found |
| Sofia | BG | https://gtfs.sofiatraffic.bg/api/v1/vehicle-positions | GTFS-RT | none | 32 KB | 287 | 42.5,23.1,42.8,23.6 | Catalog points to a licence page that was not readable |
| Bucharest region (ADI TPBI) | RO | https://gtfs.tpbi.ro/api/gtfs-rt/vehiclePositions | GTFS-RT | none | 36 KB | 356 | 44.3,25.9,44.8,26.3 | No licence found |
| Cluj, Iasi, Chisinau (gtfs.ro hosts) | RO / MD | https://cluj-rt-feed.gtfs.ro/vehiclePositions ; https://iasi-rt-feed.gtfs.ro/vehiclePositions ; https://chisinau-rt-feed.gtfs.ro/vehiclePositions | GTFS-RT | none | 3-12 KB | 84 / 41 / 114 | Cluj 46.7,23.5,46.8,23.7; Chisinau 46.9,28.8,47.1,29.1 | No licence found |
| Kyiv | UA | http://193.23.225.214:732/api/realtime | GTFS-RT | none | 26 KB | 412 | 50.2,30.3,50.6,30.7 | Catalog says CC BY 4.0, but host is a bare IP over http and the page was not read |
| Lviv | UA | https://track.ua-gis.com/gtfs/lviv/vehicle_position | GTFS-RT | none | 8 KB | 91 | 49.8,23.9,49.9,24.1 | Licence page returned 403; not read |
| Rzeszów (city and PKS) | PL | https://www.mpkrzeszow.pl/gtfs/rt/gtfsrt.pb ; https://www.mpkrzeszow.pl/gtfs-pks/rt/gtfsrt.pb | GTFS-RT | * | 13 + 3 KB | 75 + 21 | 49.8,21.9,50.2,22.2 | /otwartedane page gave no readable licence |
| Spain: EMT Málaga, Aucorsa Córdoba, Metro Bilbao | ES | https://gtfs.emtmalaga.es/GTFSRTapi/api/vehicleposition ; https://api.aucorsa.es/GTFSRTapi/api/vehicleposition ; https://ctb-gtfs-rt.s3.eu-south-2.amazonaws.com/metro-bilbao-vehicle-positions.pb | GTFS-RT | none | 6-13 KB | 110 / 57 / 9 | Málaga 36.7,-4.6,36.8,-4.4; Córdoba 37.8,-4.9,37.9,-4.8; Bilbao 43.2,-3.0,43.4,-2.9 | Licences not read (Bilbao: https://data.ctb.eus/en/pages/legal-notice) |
| Calgary Transit | CA | https://data.calgary.ca/download/am7c-qe3u/application%2Foctet-stream | GTFS-RT | none | 22 KB | 507 | 50.9,-114.3,51.2,-113.9 | Socrata record says "See Terms of Use" (City of Calgary open data terms); terms page is JS-only, not read |
| Edmonton ETS | CA | http://gtfs.edmonton.ca/TMGTFSRealTimeWebService/Vehicle/VehiclePositions.pb | GTFS-RT | none | 42 KB | 455 | 53.3,-113.9,53.7,-113.2 | City of Edmonton Open Data terms not read |
| Halifax Transit | CA | http://gtfs.halifax.ca/realtime/Vehicle/VehiclePositions.pb | GTFS-RT | none | 27 KB | 301 | 44.6,-63.7,44.9,-63.3 | Licence not read |
| Ontario: York Region, MiWay, Durham, London LTC, Kingston, Guelph, Burlington | CA | http://rtu.york.ca/gtfsrealtime/VehiclePositions ; https://www.miapp.ca/GTFS_RT/Vehicle/VehiclePositions.pb ; https://drtonline.durhamregiontransit.com/gtfsrealtime/VehiclePositions ; http://gtfs.ltconline.ca/Vehicle/VehiclePositions.pb ; https://api.cityofkingston.ca/gtfs-realtime/vehicleupdates.pb ; http://opendata.burlington.ca/gtfs-rt/GTFS_VehiclePositions.pb | GTFS-RT | none | 5-27 KB | 320 / 348 / 122 / 188 / 72 / 51 | York 43.7,-79.7,44.3,-79.2; MiWay 43.5,-79.8,43.7,-79.5; Durham 43.8,-79.2,44.3,-78.7 | Each has its own municipal open-data licence, none read |
| Quebec small networks on zenbus.net | CA | https://zenbus.net/gtfs/rt/poll.proto?file=vp&dataset=saint-jean-sur-richelieu (dataset name varies) | GTFS-RT | none | 0-7 KB | 1-17 | Saint-Jean 45.3,-73.5,45.4,-73.2 | Licence not read; tiny |
| US large agencies (see list in cell): Denver RTD 535, Cleveland GCRTA 321, Nashville WeGo 205, Atlanta MARTA 171, Pittsburgh PRT bus 416 / rail 51, King County Metro 516, Community Transit 113, Sound Transit 36, Austin CapMetro 400, VIA San Antonio 430, Milwaukee MCTS 201, Madison 89, Charlotte CATS 142, GoRaleigh 81, Cincinnati 229, CT Transit 354, Broward 163, LYNX Orlando 190, Fairfax Connector 182, Spokane 106, Sacramento RT 126, Riverside 167, Santa Cruz 65, RIPTA 127, Capital District NY 167, Rochester RGRTA 116, Metro St. Louis 126, LIRR 68, NY Waterway ferry 17, Tri-Rail 6, VRE 4, MARC 6 | US | https://www.rtd-denver.com/files/gtfs-rt/VehiclePosition.pb ; https://gtfs-rt.gcrta.vontascloud.com/TMGTFSRealTimeWebService/Vehicle/VehiclePositions.pb ; http://transitdata.nashvillemta.org/TMGTFSRealTimeWebService/vehicle/vehiclepositions.pb ; https://gtfs-rt.itsmarta.com/TMGTFSRealTimeWebService/vehicle/vehiclepositions.pb ; https://truetime.portauthority.org/gtfsrt-bus/vehicles ; https://s3.amazonaws.com/kcm-alerts-realtime-prod/vehiclepositions.pb ; https://s3.amazonaws.com/commtrans-realtime-prod/vehiclepositions.pb ; https://feeds.soundtransit.org/vehicle_positions.pb ; https://data.texas.gov/download/eiei-9rpf/application%2Foctet-stream ; http://gtfs.viainfo.net/vehicle/vehiclepositions.pb ; https://realtime.ridemcts.com/gtfsrt/vehicles | GTFS-RT | mostly none | 7-90 KB | as listed | Denver 39.5,-105.3,40.2,-104.7; Cleveland 41.2,-81.9,41.6,-81.4; Seattle KCM 47.2,-122.4,47.8,-122.0; Austin 30.2,-97.9,30.6,-97.6; San Antonio 29.3,-98.7,29.6,-98.3; Atlanta 33.5,-84.6,34.1,-84.1 | All keyless today, but each agency has its own developer agreement. Read this session: MCTS grants a "non-exclusive, limited and revocable license to reproduce, display, perform, redistribute" (https://www.ridemcts.com/policies/developer-terms); Cleveland RTA requires accepting a Developer License Agreement (https://www.riderta.com/developers); Community Transit has Open Data Terms of Use (https://www.communitytransit.org/OpenData); CT Transit has GTFS Data Terms of Use; Port Authority page was broken. None is CC0/CC BY; commercial use is probably fine with credit but must be read per agency |
| US: ~130 small agencies on Availtec InfoPoint, RiderAlerts, Passio3, Connexionz, Syncromatics, CadaVL hosts (e.g. GoDurham, Tulsa, Lexington, Kalamazoo, many Pennsylvania county systems) | US | pattern https://<agency>.rideralerts.com/InfoPoint/GTFS-Realtime.ashx?Type=VehiclePosition ; https://passio3.com/<agency>/passioTransit/gtfs/realtime/vehiclePositions ; https://<agency>.availtec.com/InfoPoint/GTFS-Realtime.ashx?Type=VehiclePosition | GTFS-RT | mostly * | 0-8 KB each | 3-97 each | n/a (per agency, in scan.json) | No licence per agency; vendor-hosted |
| Japan: Sendai bus (ODPT public endpoint), Mie Kotsu Iga, Sankobus Kumamoto | JP | https://api-public.odpt.org/api/v4/gtfs/realtime/odpt_SendaiMunicipal_bus_realtime_information_vehicle ; https://bus-vision.jp/realtime/iga_vpos_update_v2.bin ; https://km.bus-vision.jp/realtime/sankobus_vpos_update.bin | GTFS-RT | * / none | 0-1 KB | 3-9 | Sendai 38.3,140.7,38.3,140.8; Kumamoto 32.5,130.4,33.0,130.8 | Catalog lists CC BY 4.0 (GTFS-JP) but each is tiny; most ODPT feeds need a key |
| France: ODbL feeds (Rennes STAR, Montpellier TaM, Angers Irigo, Lille Tadao, Le Havre LiA, Béziers beeMob, liO Occitanie, Rémi Centre-Val de Loire) | FR | https://proxy.transport.data.gouv.fr/resource/star-rennes-integration-gtfs-rt-vehicle-position ; https://gtfsproxy.e-tam.fr/COMMON/VehiclePosition.pb ; https://ara-api.enroute.mobi/irigo/gtfs/vehicle-positions ; https://ara-api.enroute.mobi/tadao_production/gtfs/vehicle-positions | GTFS-RT | * on the proxy, none elsewhere | 2-35 KB | 41 Rennes, 55 Montpellier, 188 Angers, 178 Lille | Rennes 48.0,-1.9,48.3,-1.6; Montpellier 43.6,3.7,43.7,4.0; Angers 47.3,-0.8,47.6,-0.3; Lille 50.4,2.4,50.6,3.1 | ODbL 1.0 (share-alike on derived databases; a map display is a produced work, but a stored/derived position database would need share-alike). Technically usable, held back by the reject-if-unclear rule |
| Cyprus (motionbuscard) | CY | http://20.19.98.194:8328/Api/api/gtfs-realtime | GTFS-RT | none | 95 KB | 79 | 34.7,32.4,35.2,34.1 | Bare IP over http, no licence found |

## 3. Feeds that need a free key (do not use without registration)

| Agency / area | Country | Sign-up / info URL | Notes |
|---|---|---|---|
| UK Bus Open Data Service (all England buses) | GB | https://data.bus-odp.org.uk/ (account, then API key) | GTFS-RT / SIRI-VM, OGL v3.0; the most valuable UK feed. From memory, not opened |
| Transport for London Unified API | GB | https://api-portal.tfl.gov.uk/signup | Open Government Licence; key recommended. From memory |
| Ireland NTA GTFS-R (all Ireland) | IE | https://developer.nationaltransport.ie/ | free key. From memory |
| Switzerland opentransportdata.swiss GTFS-RT | CH | https://api-manager.opentransportdata.swiss/ | free token; `https://api.opentransportdata.swiss/gtfsrt2020` returned 404 without it |
| Sweden Trafiklab (GTFS Sweden 3 RT) | SE | https://developer.trafiklab.se/register | free key (catalog) |
| Denmark Rejseplanen | DK | https://labs.rejseplanen.dk/ | key. From memory |
| Finland Waltti cities (Jyväskylä, Oulu, Lahti, Kuopio, Joensuu ...) | FI | https://opendata.waltti.fi/getting-started#api-tokens | token (catalog) |
| Luxembourg mobiliteit.lu | LU | https://data.public.lu/ | key on request. From memory |
| Transport for NSW (Sydney) | AU | https://opendata.transport.nsw.gov.au/ | free key. From memory |
| Public Transport Victoria (Melbourne trains, trams, buses) | AU | https://data-exchange.vicroads.vic.gov.au/signin | Ocp-Apim-Subscription-Key (catalog) |
| Auckland Transport / Metlink Wellington | NZ | https://dev-portal.at.govt.nz/ ; https://opendata.metlink.org.nz/ | keys; Metlink returned 403 without one (catalog + test) |
| Vancouver TransLink | CA | https://www.translink.ca/about-us/doing-business-with-translink/app-developer-resources/register | apikey (catalog) |
| Montréal STM | CA | https://portail.developpeurs.stm.info/apihub/#/ | apiKey (catalog) |
| Ottawa OC Transpo | CA | https://nextrip-public-api.developer.azure-api.net/ | apikey (catalog) |
| Winnipeg Transit | CA | https://api.winnipegtransit.com/ | API key. From memory |
| Portland TriMet | US | https://developer.trimet.org/GTFS.shtml | AppID (catalog) |
| Washington WMATA | US | https://developer.wmata.com/signup/ | api_key (catalog) |
| SF Bay (511.org: SFMTA, BART, AC Transit, Caltrain ...) | US | https://511.org/open-data/token | api_key (catalog) |
| LA Metro, Miami-Dade, SF Bay Ferry, many Swiftly-hosted agencies | US | https://goswift.ly/realtime-api-key | Swiftly key (catalog) |
| Chicago CTA | US | https://www.transitchicago.com/developers/ | keys. From memory |
| Singapore LTA DataMall | SG | https://datamall.lta.gov.sg/content/datamall/en/request-for-api.html | AccountKey. From memory |
| Japan ODPT (Tokyo, Kansai, most operators) | JP | https://developer.odpt.org/ | consumer key. From memory |
| Taiwan TDX | TW | https://tdx.transportdata.tw/ | OAuth client. From memory |
| Seoul / Korea | KR | https://data.seoul.go.kr/ | key. From memory |
| São Paulo SPTrans Olho Vivo | BR | https://www.sptrans.com.br/desenvolvedores/ | login + token. From memory |
| Buenos Aires GCBA transporte | AR | https://www.buenosaires.gob.ar/desarrollourbano/transporte/apitransporte | client id + secret. From memory |
| Israel MOT SIRI / GTFS-RT | IL | https://www.gov.il/en/Departments/General/real-time-information-siri | registration. From memory |
| Blagoevgrad | BG | https://forms.office.com/e/EJ8tXaYFmV | subscription key (catalog) |

Rows marked "catalog" take the sign-up URL from the Mobility Database `urls.authentication_info` field; rows marked "from memory" are the agency's usual developer portal and were not opened.

## 4. Feeds that failed or are unusable

| Feed | Result |
|---|---|
| Tallinn `https://transport.tallinn.ee/gps.txt` | HTTP 403 Cloudflare challenge page for curl with and without a browser User-Agent; a Worker would probably be blocked too |
| Riga `https://saraksti.rigassatiksme.lv/vehicles.txt` and stops.lt `/riga/gps.txt` | connection failed / 404 |
| Swiss opentransportdata `gtfsrt2020` | 404 without token |
| Israel Open Bus Stride `https://open-bus-stride-api.hasadna.org.il/siri_vehicle_locations/list` | returns JSON but sample `recorded_at_time` was 2035-12-31 (bogus) and it needs filter params; not usable as a live feed without more work |
| Malaysia Prasarana Rapid KL `https://api.data.gov.my/gtfs-realtime/vehicle-position/prasarana?category=rapid-bus-kl` and `ktmb` | HTTP 200 but 0 entities (tested ~04:50 local, before service); rapid-rail-kl 404. Retest in daytime (UTC 00:00-15:00) |
| Renfe long distance `https://gtfsrt.renfe.com/vehicle_positions_LD.pb` | 160 positions but newest timestamp about 1 h old; Eurostar RT bin has 0 vehicle entities (trip updates only) |
| Netherlands `trainUpdates.pb` | 1.7 MB, trip updates only, no positions |
| LA Metro `api.metro.net/vehicle_positions/...` (guessed URLs) | 404; current Metro feed needs a Swiftly key |
| DART Dallas `.../vehiclepositions.pb`, Rio `dados.mobilidade.rio/gps/sppo`, Mexico City datos.cdmx.gob.mx (guessed URLs) | 404 / host unreachable |
| Hong Kong KMB `data.etabus.gov.hk` (no key, CORS *) | arrival times only, no vehicle positions |
| Wellington Metlink `api.opendata.metlink.org.nz/v1/gtfs-rt/vehiclepositions` | 403, key required |
| `opendata.rapidkl.com.my`, `opendata.mobilidade.lisboa.pt`, `api.opendata.metro.lu` (guessed hosts) | host unreachable or 404 |
| Mobility Database keyless feeds that were stale or tiny | about 270 of 582 keyless catalog feeds returned 0 vehicles, an error, or timestamps older than 5 min at test time (list in scan.json) |

## Method

- Pulled `https://files.mobilitydatabase.org/feeds_v2.csv` (3.1 MB), kept active `gtfs_rt` feeds with a `vp` entity type and `authentication_type` 0: 582 URLs. Fetched all with a 15 s timeout and decoded with `gtfs-realtime-bindings` (pip `--target` in the scratchpad): 311 returned vehicles, 89 of those had at least 3 vehicles with timestamps under 5 min old.
- Pulled `https://transport.data.gouv.fr/api/datasets` (2.6 MB), took the 392 GTFS-RT resources and fetched each: 37 live with at least 3 vehicles; licence field gives `lov2` (288), `odc-odbl` (101), `fr-lo` (3).
- Licences were read from pages with curl/Python where reachable; JS-rendered or blocked pages are called out as not read.
- Not done: CORS checked only as the header of one GET (not an OPTIONS preflight); cadence is from Last-Modified or the publisher statement, not from repeated polling.

## 5. Static GTFS for the feeds in table 1

Tested 2026-12-09 by downloading each zip (HTTP 200, `PK` header), reading `routes.txt`, `trips.txt` and `shapes.txt` with Python zipfile, and comparing the route_id and trip_id values in a fresh realtime fetch with the static ids. "Joins" = share of realtime ids found in the static file (yes >= 95%, partly 30-94%, no < 30%, n/a = realtime carried no such id at test time). Static licence is the same as the realtime licence of the row (same publisher/dataset; not re-read separately). No keys were used. Foli: realtime ids come from the SIRI `__routeref` / `__tripref` fields. The French static URLs are the data.gouv.fr `/api/1/datasets/r/<id>` redirect (stable alias, no key).

| Feed | Static URL | MB | Licence | routes.txt rows | shapes.txt | route_color | route_id joins | trip_id joins | Join key to use |
|---|---|---|---|---|---|---|---|---|---|
| Prague PID | https://data.pid.cz/PID_GTFS.zip | 53.5 | CC BY | 871 | yes | yes | yes (369/369) | yes (1039/1039) | route_id (trip_id also) |
| Krakow ZTP buses | https://gtfs.ztp.krakow.pl/GTFS_KRK_A.zip | 10.1 | CC BY 4.0 | 161 | yes | yes | no (0/154) | no (0/512) | none works (ids differ) |
| Krakow ZTP trams | https://gtfs.ztp.krakow.pl/GTFS_KRK_T.zip | 5.0 | CC BY 4.0 | 25 | yes | NO | n/a (0 ids) | yes (125/125) | trip_id |
| Szczecin ZDiTM | https://www.zditm.szczecin.pl/storage/gtfs/gtfs.zip | 5.3 | CC0 1.0 | 94 | yes | yes | n/a (0 ids) | yes (149/149) | trip_id |
| Warsaw (mkuran.pl) | https://mkuran.pl/gtfs/warsaw.zip | 106.9 | Warsaw Open Data terms / ODbL shapes | 322 | yes | yes | n/a (0 ids) | yes (1054/1054) | trip_id |
| Turku Foli | http://data.foli.fi/gtfs/gtfs.zip | 17.3 | CC BY 4.0 | 154 | yes | yes | yes (36/36) | yes (104/104) | route_id (trip_id also) |
| Helsinki HSL | https://infopalvelut.storage.hsldev.com/gtfs/hsl.zip | 92.3 | CC BY 4.0 | 456 | yes | NO | yes (155/162) | n/a (0 ids) | route_id |
| Adelaide Metro | https://gtfs.adelaidemetro.com.au/v1/static/latest/google_transit.zip | 17.9 | CC BY 4.0 | 688 | yes | yes | yes (214/214) | yes (545/545) | route_id (trip_id also) |
| Brisbane SEQ TransLink | https://gtfsrt.api.translink.com.au/GTFS/SEQ_GTFS.zip | 53.1 | CC BY 4.0 | 572 | yes | yes | yes (393/393) | yes (1096/1098) | route_id (trip_id also) |
| Cairns TransLink | https://gtfsrt.api.translink.com.au/GTFS/CNS_GTFS.zip | 0.9 | CC BY 4.0 | 23 | yes | yes | yes (16/16) | yes (29/29) | route_id (trip_id also) |
| Malaysia BAS.MY alor-setar | https://api.data.gov.my/gtfs-static/mybas-alor-setar | 0.2 | CC BY 4.0 (platform) | 14 | yes | yes | n/a (0 ids) | yes (4/4) | trip_id |
| Malaysia BAS.MY johor | https://api.data.gov.my/gtfs-static/mybas-johor | 4.9 | CC BY 4.0 (platform) | 21 | yes | yes | yes (13/13) | yes (18/18) | route_id (trip_id also) |
| Malaysia BAS.MY kota-bharu | https://api.data.gov.my/gtfs-static/mybas-kota-bharu | 0.3 | CC BY 4.0 (platform) | 16 | yes | yes | n/a (0 ids) | yes (1/1) | trip_id |
| Malaysia BAS.MY kuching | https://api.data.gov.my/gtfs-static/mybas-kuching | 0.1 | CC BY 4.0 (platform) | 13 | yes | yes | n/a (0 ids) | yes (4/4) | trip_id |
| Malaysia BAS.MY melaka | https://api.data.gov.my/gtfs-static/mybas-melaka | 0.4 | CC BY 4.0 (platform) | 22 | yes | yes | yes (1/1) | no (0/1) | route_id |
| Malaysia BAS.MY kangar | https://api.data.gov.my/gtfs-static/mybas-kangar | 0.1 | CC BY 4.0 (platform) | 9 | yes | yes | n/a (0 ids) | n/a (0 ids) | undetermined (no ids in realtime now) |
| Malaysia BAS.MY kuala-terengganu | https://api.data.gov.my/gtfs-static/mybas-kuala-terengganu | 0.1 | CC BY 4.0 (platform) | 9 | yes | yes | n/a (0 ids) | n/a (0 ids) | undetermined (no ids in realtime now) |
| Malaysia BAS.MY seremban-a | https://api.data.gov.my/gtfs-static/mybas-seremban-a | 0.1 | CC BY 4.0 (platform) | 11 | yes | NO | n/a (0 ids) | n/a (0 ids) | undetermined (no ids in realtime now) |
| Malaysia BAS.MY seremban-b | https://api.data.gov.my/gtfs-static/mybas-seremban-b | 0.2 | CC BY 4.0 (platform) | 11 | yes | NO | n/a (0 ids) | n/a (0 ids) | undetermined (no ids in realtime now) |
| France et scolaire TBM | https://www.data.gouv.fr/api/1/datasets/r/10b87ffe-e6bb-494d-93df-bb6019e223d9 | 23.9 | Licence Ouverte v1 | 202 | yes | yes | yes (38/38) | yes (155/156) | route_id (trip_id also) |
| France Lignes d'Azur | https://www.data.gouv.fr/api/1/datasets/r/f5678ab2-c863-4b48-ba1f-9021c7d97634 | 12.0 | Licence Ouverte 2.0 | 129 | yes | yes | yes (59/59) | yes (212/212) | route_id (trip_id also) |
| France Astuce | https://www.data.gouv.fr/api/1/datasets/r/c0ebcf01-954a-4d24-b2d8-a00333ffe937 | 5.5 | Licence Ouverte 2.0 | 112 | yes | yes | yes (16/16) | yes (45/45) | route_id (trip_id also) |
| France Astuce | https://www.data.gouv.fr/api/1/datasets/r/c0ebcf01-954a-4d24-b2d8-a00333ffe937 | 5.5 | Licence Ouverte 2.0 | 112 | yes | yes | yes (20/20) | yes (154/154) | route_id (trip_id also) |
| France Mistral | https://www.data.gouv.fr/api/1/datasets/r/b0789d9e-5077-4124-b6b2-773353ada8cf | 4.4 | Licence Ouverte 2.0 | 97 | yes | yes | yes (8/8) | yes (20/20) | route_id (trip_id also) |
| France Transvilles | https://www.data.gouv.fr/api/1/datasets/r/982e0826-4118-42d9-9b73-c3d3b455cd4f | 4.3 | Licence Ouverte 2.0 | 118 | yes | yes | no (0/22) | no (0/74) | none works (ids differ) |
| France Orizo | https://www.data.gouv.fr/api/1/datasets/r/40b26c33-9be2-47ea-a46c-8bda9f63273e | 3.0 | Licence Ouverte 2.0 | 67 | yes | yes | yes (7/7) | yes (18/18) | route_id (trip_id also) |
| France Cap Cotentin | https://www.data.gouv.fr/api/1/datasets/r/2e97c9b3-a59f-42dd-9b9e-a232fa771f21 | 2.7 | Licence Ouverte 2.0 | 35 | yes | yes | yes (10/10) | yes (23/23) | route_id (trip_id also) |
| France Agglobus | https://www.data.gouv.fr/api/1/datasets/r/12c4aed4-a268-4cb3-8fb5-7625a747cf56 | 0.1 | Licence Ouverte 2.0 | 2 | yes | yes | no (2/18) | no (9/48) | none works (ids differ) |
| France de la zone Centre (CACEM) | https://www.data.gouv.fr/api/1/datasets/r/6e599077-0719-44b4-82ad-0da90a282846 | 3.5 | Licence Ouverte 2.0 | 60 | yes | yes | yes (18/18) | partly (21/26) | route_id |
| France de la zone Sud (CAESM) | https://www.data.gouv.fr/api/1/datasets/r/eaeab898-582e-4554-b79a-845773f041f5 | 0.0 | Licence Ouverte 2.0 | 4 | yes | yes | no (0/42) | no (0/44) | none works (ids differ) |
| Netherlands OVapi | https://gtfs.ovapi.nl/nl/gtfs-nl.zip | 278.2 | CC0 1.0 | 2875 | yes | yes | yes (665/695) | yes (1651/1722) | route_id (trip_id also) |
| Spain Renfe Cercanias | https://ssl.renfe.com/ftransit/Fichero_CER_FOMENTO/fomento_transit.zip | 16.0 | CC BY 4.0 | 284 | yes | yes | n/a (0 ids) | partly (260/314) | trip_id |
| France Agrégat des réseaux urbains et inte | https://transport.data.gouv.fr/resources/81942/download | 48.3 | Licence Ouverte 2.0 | 588 | yes | yes | yes (30/30) | yes (77/77) | route_id (trip_id also) |
| France et périurbain Fil Bleu | https://www.data.gouv.fr/api/1/datasets/r/198b7602-5e74-4d88-b6bc-483af85a2430 | 8.8 | Licence Ouverte 2.0 | 49 | yes | yes | n/a (0 ids) | yes (19/19) | trip_id |
| France DiviaMobilités | https://www.data.gouv.fr/api/1/datasets/r/e0dbd217-15cd-4e28-9459-211a27511a34 | 7.5 | Licence Ouverte 2.0 | 60 | yes | yes | yes (9/9) | yes (21/21) | route_id (trip_id also) |
| France Le Met' | https://www.data.gouv.fr/api/1/datasets/r/92af6161-1b1a-4e0b-8f60-d97f213d993a | 11.4 | Licence Ouverte 2.0 | 79 | yes | yes | yes (8/8) | no (0/20) | route_id |
| France Bibus | https://www.data.gouv.fr/api/1/datasets/r/583d1419-058b-481b-b378-449cab744c82 | 2.1 | Licence Ouverte 2.0 | 69 | yes | yes | yes (18/18) | yes (92/92) | route_id (trip_id also) |
| France SETRAM | https://www.data.gouv.fr/api/1/datasets/r/c9bb5f5a-5310-4544-a26a-754ac9889afb | 0.0 | Licence Ouverte 2.0 | 5 | NO | yes | no (0/6) | no (0/24) | none works (ids differ) |
| France Ametis | https://www.data.gouv.fr/api/1/datasets/r/5bc8b7dc-0d4e-48e7-b2ec-eccfe3702c19 | 2.3 | Licence Ouverte 2.0 | 21 | NO | yes | yes (9/9) | yes (18/18) | route_id (trip_id also) |

Notes: Krakow buses: realtime route ids (160008...) differ from static (102...) and no trip id matched, so the bus layer cannot be joined to routes (trams join by trip_id). HSL realtime carries route ids with no trip ids; 155 of 162 match. Szczecin, Warsaw, Krakow trams and several Malaysia feeds put only trip_id in the realtime feed, so join on trip_id. Transvilles, Agglobus, CAESM and SETRAM use route ids unrelated to the static file in the published pair. Renfe static ids carry trailing spaces (trim before joining); its realtime has no route_id. OVapi static is 278 MB: the Worker or an Action must thin it (routes, shapes simplified) rather than serve it. Renfe static comes from ssl.renfe.com/ftransit (the `gtransit` path returns 404). Szczecin static is at /storage/gtfs/gtfs.zip (linked from the developer GTFS page); Malaysia static URL is `https://api.data.gov.my/gtfs-static/<agency>` (301 redirect, follow it). The HSL zip (92 MB) has shapes but no route_color; the Krakow tram and both Seremban zips also lack route_color; only SETRAM and Ametis lack shapes.txt. Not matched: none of table 1 lacks a static feed; Malaysia Prasarana is not in table 1.
