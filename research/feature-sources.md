# Earthdar: feature sources and build specs (research, 2026-12-01)

Method: every URL below was called with `curl -s -m 30` (plus an `Origin: https://earthdar.com` header) on 2026-12-01. **VERIFIED** = real data or a real tile came back in that call. **UNVERIFIED** = key needed, timed out, or read from docs only. "CORS yes" = response carried `Access-Control-Allow-Origin` (`*`, or it echoed earthdar.com), so the browser can call it directly with no Worker. "CORS no" = route through the Worker (cache it) or, better, the GitHub Action. Image `<img>` tags do not need CORS.

Earlier files already cover quakes, cyclones, fires (FIRMS CSV, NIFC, EFFIS, CWFIS), NWS/MeteoAlarm alerts, METAR/aviation API, USGS volcano alerts, PTWC, NDBC, CO-OPS, ADS-B, Digitraffic AIS and trains, webcam basics: see `hazard-and-other-sources.md`. This file does not repeat them except where new facts change the verdict.

Constraints that shape every spec:
- Free Worker plan = 10 ms CPU per request. A Worker may pass a response through and cache it, but must not decode or reshape anything big (no GRIB, no protobuf of 16 MB, no big GeoJSON simplification).
- Anything heavy runs in the GitHub Action (Node/apt tools, no CPU limit), writes small static files to R2 (`earthdar-gfs` bucket pattern already in `wrangler.toml`), and the client reads them. An Action can run more often than every 6 h (cron every 10-15 min is allowed on a public repo, though GitHub may delay runs a few minutes), so "near live" feeds are possible without paying.
- Ad rule: ads later only where the data license allows. Verdict words: **OK** = ad-safe with the stated credit; **?** = license not confirmed, ask before ads; **BLOCKS** = license forbids commercial/ad use.

## New blockers found in this round (read these first)

1. **aisstream.io is shutting down on 2026-12-31 UTC.** Its documentation page (fetched today) says: "aisstream.io will be deprecated and shut down on December 31, 2026 (UTC)" and "The API will be inaccessible"; new key creation is disabled. Do not build on it. The earlier research listed it as the global AIS route; that route is gone.
2. **Smithsonian GVP (volcano list, weekly reports) forbids commercial use without written permission.** Terms: you "may not use the Content for commercial purposes" and need "prior written permission from the Smithsonian". Ads = commercial. Use NOAA NGDC, USGS and EONET instead (all public domain).
3. **WDPA / Protected Planet (protected areas) forbids commercial use** ("Neither the materials nor derived works may be used commercially without prior written permission from UNEP-WCMC", commercial includes "revenue generation") and forbids redistribution through web services or interactive maps. Do not use. Use OSM `park`/protected_area from the OpenFreeMap tiles instead.
4. **EOX Sentinel-2 cloudless (s2maps / cloudless.eox.at) is non-commercial.** License page: CC BY-NC-SA 4.0 for non-commercial; commercial needs an "EOX Commercial Attribution-RestrictedUse 1.2 License". The tiles work (2021/2023/2024 layers returned 200), but ads block it. Use VersaTiles satellite instead.
5. **gfswave GRIB2 files use JPEG2000 packing (template 5.40) plus a bitmap**, which `pipeline/lib/grib2.mjs` does not read (it throws on anything but 5.0/5.2/5.3). The wave layer needs `wgrib2` (apt) or an openjpeg decoder in the Action.
6. **OSCAR ocean currents on GIBS stop at 2024-07-17.** Stale. Use RTOFS/Copernicus Marine (see section 5).
7. Open-Meteo (marine, flood, air quality) free tier still blocks ads (from the earlier file); nothing here depends on it.

---

## 1. Topography: contours, hillshade, 3D terrain, topo style

| Source | URL / template | Format | CORS | License / terms | Status |
|---|---|---|---|---|---|
| **Mapterhorn** terrain tiles (best) | `https://tiles.mapterhorn.com/{z}/{x}/{y}.webp`; TileJSON `https://tiles.mapterhorn.com/tilejson.json` says `"encoding":"terrarium"`, `"tileSize":512`, attribution `<a href='https://mapterhorn.com/attribution'>© Mapterhorn</a>` | Terrarium-encoded WebP, 512 px | yes `*` | Global 30 m = Copernicus GLO-30 ("COPERNICUS full, free and open license", read from `download.mapterhorn.com/attribution.json`, 151 sources) plus national LiDAR (Austria, Denmark, Finland, Norway, Switzerland, Japan, much of Germany, Spain, Italy and more at 0.25-10 m). FAQ: "you can use the tiles endpoint for commercial and non-commercial purposes in accordance with the original source data licenses", caching and offline storage allowed, "Currently it does not have rate-limiting", no Mapterhorn attribution required but source attributions are (link `mapterhorn.com/attribution`). Self-host option: PMTiles archives. | VERIFIED: z0, z2, z5, z12 and z14 tiles 200 (18-120 KB). z17/z18 sample tiles returned 404 (tiles are sparse beyond source coverage), so use `sparse:true` in maplibre-contour and cap raster-dem `maxzoom` near 14. |
| AWS Terrain Tiles (Mapzen "Joerd") | `https://elevation-tiles-prod.s3.amazonaws.com/terrarium/{z}/{x}/{y}.png` | Terrarium PNG, 256 px | yes `*` | AWS Open Data, mixed DEM sources with their own credits (`github.com/tilezen/joerd/blob/master/docs/attribution.md`); not updated; Mapterhorn is its documented replacement ("Migrate from AWS Elevation Tiles" section in its README) | VERIFIED (z5 tile 200, 69 KB). Fallback only. |
| VersaTiles elevation mirror | `https://tiles.versatiles.org/tiles/elevation-raster/{z}/{x}/{y}` (TileJSON: "Elevation based on Mapterhorn", maxzoom 12, terrarium, 512) | WebP | yes | Mapterhorn data; VersaTiles server has per-IP rate limit (429 + Retry-After), no SLA | VERIFIED (z5 tile identical size to Mapterhorn's). Backup. |
| **maplibre-contour** plugin | `https://cdn.jsdelivr.net/npm/maplibre-contour@0.2.0/dist/index.min.js` (also `unpkg.com/maplibre-contour@0.2.0/dist/index.min.js`); global `mlcontour` | JS, 32 KB | yes `*` | `"license": "BSD-3-Clause"` (package.json). Latest npm `0.2.0` (published 2026-11-22); README still shows 0.1.0 in its snippet | VERIFIED both CDN URLs 200. README options: `url`, `encoding:"terrarium"`, `maxzoom`, `sparse`, `worker:true`, `cacheSize`, `tileSize`. |
| VersaTiles hillshade vectors | `https://tiles.versatiles.org/tiles/hillshade-vector/{z}/{x}/{y}` | MVT, based on Mapzen Joerd | yes | Mapzen terrain attribution | VERIFIED (26 KB tile). Native MapLibre hillshade from the DEM looks better; skip. |
| OpenTopoMap raster | `https://tile.opentopomap.org/{z}/{x}/{y}.png` | PNG | yes | CC BY-SA, volunteer-run, tile usage policy asks light use | VERIFIED 200 but **do not use** (SA + policy + load). Make our own topo style instead. |
| NASA Blue Marble shaded relief + bathymetry | GIBS `BlueMarble_ShadedRelief_Bathymetry`, `.../GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg` (no time dimension) | JPEG, 500 m | yes `*` | NASA: free, open | VERIFIED. Good low-zoom relief. |

### Build spec
- **Client only. No Worker, no Action, no R2.** All sources have CORS and are free.
- Add one `raster-dem` source: `{type:"raster-dem", tiles:["https://tiles.mapterhorn.com/{z}/{x}/{y}.webp"], encoding:"terrarium", tileSize:512, maxzoom:14, attribution:"© Mapterhorn"}` with link to the attribution page in the About/sources page.
- **Hillshade**: native `hillshade` layer on that source (`hillshade-exaggeration` ~0.4, light dir 335, shadow color slightly blue). Insert under labels. Costs one extra tile fetch per view (~20-100 KB each).
- **3D terrain**: `map.setTerrain({source, exaggeration:1.3})` plus a sky layer; MapLibre GL JS 5 supports it with the globe projection. Make it a toggle (mobile GPU cost); default off. Pitch 60 max.
- **Contours**: `new mlcontour.DemSource({url:".../{z}/{x}/{y}.webp", encoding:"terrarium", maxzoom:13, sparse:true, worker:true, cacheSize:150})`, `demSource.setupMaplibre(maplibregl)`, then a vector source from `demSource.contourProtocolUrl({multiplier: 1 /* 3.28084 for feet */, thresholds:{9:[500,2000],10:[200,1000],11:[100,500],12:[50,200],13:[20,100]}})` and a `line` layer plus a `symbol` label layer (`["number-format",["get","ele"],{}]`). Units follow the site's unit toggle (meters or feet via `multiplier` and thresholds).
- Verify in a browser (not done here): contour output with 512 px tiles. maplibre-contour reads whichever image it is given, but if lines misalign by tile size, switch the DemSource to the VersaTiles/AWS 256 px copy for contours only.
- **Topo style**: no free ready-made topo style exists that is ad-safe. Compose one: OpenFreeMap `positron` or `bright` + hillshade + contours + OpenFreeMap landcover. Optionally tint the hillshade by elevation with `color-relief` if MapLibre 5 build in use supports it (not checked).
- Size/cost: zero server cost; roughly 1-3 MB of tiles per session when terrain/contours are on.
- **Ad verdict: OK** (source credits required: "© Mapterhorn" link, "OpenFreeMap © OpenMapTiles Data from OpenStreetMap").

---

## 2. Base map styles

| Source | URL | Format | CORS | License / terms | Status |
|---|---|---|---|---|---|
| **OpenFreeMap** styles | `https://tiles.openfreemap.org/styles/liberty`, `/bright`, `/positron`, `/dark` (site also lists `fiord` and `3d`) | style JSON 19-49 KB | yes `*` | Site FAQ: "Using our public instance is completely free: there are no limits on the number of map views or requests. There's no registration, no user database, no API keys, and no cookies." "Is commercial usage allowed? Yes." Attribution required (MapLibre adds it automatically): "OpenFreeMap © OpenMapTiles Data from OpenStreetMap". No SLA. | VERIFIED liberty, bright, positron, dark (200). Planet TileJSON `https://tiles.openfreemap.org/planet` = build 20261122 (weekly). `fiord`/`3d` not called. |
| **VersaTiles satellite** | `https://tiles.versatiles.org/tiles/satellite-raster/{z}/{x}/{y}` (TileJSON: "High-resolution satellite and orthophoto imagery from various providers", maxzoom 19, WebP) | WebP raster | yes `*` | versatiles.org/sources: Sentinel-2 global mosaic (Copernicus, CC BY 4.0), NASA Blue Marble NG (public domain), plus country orthophotos with varying open licenses. Server: free, no guarantees, per-IP rate limit (429), "donate 20% of what you save" if a company uses it. Credit link: `https://versatiles.org/sources/` | VERIFIED (z4 tile 200, 42 KB). |
| NASA GIBS true color / Blue Marble | `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_NextGeneration/default/{YYYY-MM-DD}/GoogleMapsCompatible_Level8/{z}/{y}/{x}.jpeg` ; daily `VIIRS_NOAA20_CorrectedReflectance_TrueColor` (Level9, jpg) | JPEG | yes `*` | NASA open data, acknowledge GIBS/Worldview | VERIFIED (both 200; `VIIRS_SNPP_CorrectedReflectance_TrueColor` 404'd for 2026-11-29, NOAA-20 worked). |
| NASA Black Marble | `.../VIIRS_Black_Marble/default/2016-01-01/GoogleMapsCompatible_Level8/{z}/{y}/{x}.png` | PNG | yes | NASA open | VERIFIED (80 KB). Night-lights "dark satellite" base. |
| EOX Sentinel-2 cloudless 2016-2024 | `https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg` (2021, 2023, 2024 tested) | JPEG | yes (echoes origin) | **CC BY-NC-SA 4.0 non-commercial; commercial needs paid EOX license.** Required credit if used: "EOxCloudless https://cloudless.eox.at by EOX IT Services GmbH (Contains modified Copernicus Sentinel data "year")" | VERIFIED tiles; **BLOCKS ads**. Did not find a per-year exception (the license page names none). |
| Esri World Imagery | `https://services.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}` | JPEG | yes `*` | Returned 200 without a key, but Esri's terms tie imagery use to ArcGIS Location Platform accounts and attribution; not read here | VERIFIED 200, license UNVERIFIED. **Do not use** without a key and terms review. |
| CARTO dark_all | `https://basemaps.cartocdn.com/dark_all/{z}/{x}/{y}.png` | PNG | yes | CARTO's free basemaps are for non-commercial use (from CARTO's published terms, not re-read here) | VERIFIED 200, license UNVERIFIED. Not needed: OpenFreeMap `dark` exists. |
| Stadia Maps | `https://tiles.stadiamaps.com/tiles/alidade_smooth_dark/...` | PNG | yes | Needs key (401) | skip |

### Build spec
- Style switcher in the client: Light = `positron`, Standard = `liberty`, Bright = `bright`, Dark = `dark` (auto-follow `prefers-color-scheme`), Satellite = VersaTiles satellite + OpenFreeMap vector **labels/borders only** (take liberty's symbol/boundary layers, drop fills), Night = Black Marble.
- All via `map.setStyle(url)`; re-add overlay layers after `style.load` (write one `restoreOverlays()` that re-adds every active layer).
- Satellite: one raster source, `tileSize:256`, `maxzoom:17`, attribution `"Imagery: Copernicus Sentinel-2, NASA, national orthophotos (versatiles.org/sources)"`. Handle 429 by backing off 5 s and showing a one-line "tiles slow, retrying" status; if it happens often, mirror the zoom 0-6 tiles into R2 (about 5,400 tiles, ~100 MB).
- Cost: zero. No Worker.
- **Ad verdict: OK** for OpenFreeMap, VersaTiles satellite (attribution), GIBS. **BLOCKS**: EOX, WDPA. Uncertain: Esri, CARTO (do not use).

---

## 3. Traffic: cameras, speed and incident feeds

**There is no free global live traffic-flow (colored roads) source.** Google/Waze/Apple/HERE/TomTom flow data are licensed to their own maps or paid. What is free is regional: road-agency cameras, loop-detector speeds and incident lists. TomTom's free tier lists "Free200K monthly" for traffic flow/incident tiles (docs.tomtom.com/pricing; the developer portal elsewhere quotes 50,000 tile requests per day and 2,500 non-tile requests per day; the two disagree), "no credit card needed". 200K tiles/month is about 10,000 map views of a traffic layer, then the key is blocked. I could not read TomTom's terms (the pricing page does not address ads or caching), so treat it as not usable for a free ad-supported map at scale. HERE's pricing page returned 403 (UNVERIFIED).

### Camera and incident feeds (keyless unless noted)

| Region / source | URL | What | CORS | License | Status |
|---|---|---|---|---|---|
| **California, Caltrans CCTV** | `https://cwwp2.dot.ca.gov/data/d{1..12}/cctv/cctvStatusD{NN}.json` (D07 = 591 cameras, 1.8 MB). Each record: lat/lon, `currentImageURL` (`.jpg`, updated every 2 min), `streamingVideoURL` (HLS `.m3u8`), route, direction | stills + HLS | yes `*` (JSON and the image) | State open data; no explicit license text read | VERIFIED |
| **Finland, Digitraffic weather cams** | `https://tie.digitraffic.fi/api/weathercam/v1/stations` (810 stations, 37 KB; send `Accept-Encoding: gzip` and header `Digitraffic-User: earthdar`); image `https://weathercam.digitraffic.fi/{presetId}.jpg` (e.g. `C0150301.jpg`, 283 KB full size) | stills | yes `*` | CC BY 4.0, "Source: Fintraffic / digitraffic.fi" (from the earlier verified terms) | VERIFIED (406 without gzip) |
| Finland road sensors + messages | `https://tie.digitraffic.fi/api/tms/v1/stations/data` (145 KB, speeds/flow per sensor), `https://tie.digitraffic.fi/api/traffic-message/v1/messages?inactiveHours=0&includeAreaGeometry=false&situationType=TRAFFIC_ANNOUNCEMENT` (10 KB) | JSON | yes | CC BY 4.0 | VERIFIED |
| **London, TfL JamCam** | `https://api.tfl.gov.uk/Place/Type/JamCam` (888 cameras, 1.1 MB); `additionalProperties` hold `imageUrl` (`https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/{id}.jpg`) and `videoUrl` (`.mp4`) | stills + 10 s clips | yes `*` (API and S3) | TfL Open Data terms (free, commercial OK, "Powered by TfL Open Data"), from the earlier file | VERIFIED |
| **New Zealand, NZTA** | `https://www.trafficnz.info/service/traffic/rest/4/cameras/all` (XML, 331 KB; lat/lon, region, `imageUrl` `/camera/{id}.jpg`); image `https://www.trafficnz.info/camera/714.jpg` (82 KB) | stills | **no** (XML and image; `<img>` works) | NZTA open data (CC BY 4.0, not re-fetched) | VERIFIED |
| **Hong Kong, Transport Dept** | snapshots `https://tdcctv.data.one.gov.hk/K109F.JPG`; detector speeds `https://resource.data.one.gov.hk/td/traffic-detectors/rawSpeedVol-all.xml` (717 KB) | stills + XML speeds | yes `*` | data.one.gov.hk terms (free with attribution; commercial clause not read) | VERIFIED |
| **Washington State, WSDOT** | ArcGIS `https://data.wsdot.wa.gov/arcgis/rest/services/TravelInformation/TravelInfoCamerasWeather/MapServer/0/query?where=1%3D1&outFields=*&f=geojson` -> `CameraTitle`, `ImageURL` (tripcheck.com jpg), `CompassDirection`; `geometry` was `null` in geojson output, so request `f=json&outSR=4326&returnGeometry=true` | stills | yes (echoes origin) | state open data; not read | VERIFIED data (geometry fix untested) |
| **NSW Australia, Live Traffic incidents** | `https://data.livetraffic.com/traffic/hazards/incident-open.json` (269 KB, GeoJSON; payload has `"rights":{"copyright":"Transport for NSW","licence":"https://opendata.transport.nsw.gov.au/dataset/live-traffic-hazards"}`) | incidents | **no** | Transport for NSW open data (CC BY 4.0 on that dataset page, not re-fetched) | VERIFIED. NSW cameras need a free API key (`api.transport.nsw.gov.au` 500 without). |
| **Germany Autobahn API** | `https://verkehr.autobahn.de/o/autobahn/` (road list), `/{A1}/services/warning` (2.8 KB), `.../roadworks`, `.../closure`, `.../webcam` | incidents (webcam list was empty for A1) | yes `*` | not read (German open data) | VERIFIED |
| **Spain DGT DATEX II** | `https://nap.dgt.es/datex2/v3/dgt/SituationPublication/datex2_v36.xml` (4.5 MB XML) | incidents | no | not read | VERIFIED |
| **Netherlands NDW** | `https://opendata.ndw.nu/trafficspeed.xml.gz` (HEAD 200, live speed per measurement site; needs the NDW measurement-site location file, whose URL I did not confirm) | speeds | no | NDW open data (CC0 per NDW; not re-read) | PARTLY VERIFIED |
| Free key needed | 511NY (`511ny.org/api/getcameras?key=...`), Ontario 511 (`511on.ca/api/v2/get/cameras?format=json&key=` answered `{"Message":"Invalid Key"}`), 511.org Bay Area (401), WSDOT HighwayCameras (AccessCode), FAA WeatherCams (`weathercams.faa.gov/api/sites` 401), Oregon TripCheck (script inventory exists), Colorado COtrip | cams / incidents | varies | free keys, state terms | UNVERIFIED data |

### Build spec ("Traffic cams" layer, regional)
- **GitHub Action, daily** (cameras move rarely; stills are fetched live by the browser): Node script reads the feeds above, normalizes to `{id, lat, lon, name, img, video?, src, lic}`, drops `inService:false`, writes `cams.json` (about 3,000-5,000 cameras, ~400-600 KB gzipped) to R2 and serves it via the existing `/data/...` Worker route (pass-through).
- **Client**: load `cams.json` once when the layer turns on, GeoJSON source with `cluster:true`, camera icons from zoom 8; click opens a popup with `<img referrerpolicy="no-referrer" src="{img}">`, refresh the image every 60 s (add `?t=` only for sources that cache poorly), "Source: {agency}, {license}" under it, and a link to the agency page. For HLS cameras (Caltrans), play with `hls.js` only if the user clicks "Live video" (avoids data use).
- **Embedding**: all verified image hosts served images without hotlink blocking from an earthdar.com Origin (Caltrans, Digitraffic, TfL, HK, NZTA). Hotlinking keeps Worker traffic at zero. Do not re-host images: it would breach license terms of several agencies and cost bandwidth.
- **Incidents/speeds** (optional second layer): fetch directly from the browser where CORS is yes (Digitraffic, Autobahn); use the Action to snapshot the no-CORS feeds (NSW, DGT) every 5 min into R2 JSON.
- Cost: zero Worker CPU; Action seconds per day.
- **Ad verdict**: Digitraffic OK (CC BY), TfL OK, others "?" (state agencies, license text not read). Plan: show credit and link, and confirm each agency's terms before turning ads on for pages that show their data.

---

## 4. Ships (AIS), trains, transit, EV charging, airports/METAR

### 4a. Ships (AIS)

| Source | URL | Cadence | CORS | License / terms | Status |
|---|---|---|---|---|---|
| **Digitraffic Marine (Finland, Baltic)** | `https://meri.digitraffic.fi/api/ais/v1/locations` (GeoJSON, 36 KB: mmsi, sog, cog, heading, navStat), `.../vessels` (39 KB: name, ship type, destination), `https://meri.digitraffic.fi/api/port-call/v1/port-calls` (54 KB). Needs `Accept-Encoding: gzip` | ~1 min | yes `*` | CC BY 4.0, commercial OK, "Source: Fintraffic / digitraffic.fi" | VERIFIED |
| aisstream.io | `wss://stream.aisstream.io/v0/stream`; docs: 3 subscribed connections per account, 3 per IP, "Direct browser connections are not permitted", bounding boxes required, no SLA | seconds | no | **Shutting down 2026-12-31 UTC**, key creation disabled | DEAD, do not build |
| Kystverket (Norway) open AIS | raw NMEA TCP `153.44.253.27` port `5631`; Kystverket's page says free, no registration, NLOD license, IEC 62320-1 format; about 2.9 KB/s from 50+ coastal base stations (40-60 nm offshore) | live | n/a (TCP) | NLOD (CC BY compatible) | UNVERIFIED: my TCP connect for 8 s received no bytes. Re-test from the Action runner. |
| BarentsWatch AIS | `https://live.ais.barentswatch.no/v1/latest/combined` | live | yes (`*` on the 401) | free registration, OAuth2 client credentials; NLOD | UNVERIFIED (401 without token) |
| AISHub | needs you to contribute a receiver feed; sharing terms restrict redistribution | | | | skip |
| MarineTraffic / VesselFinder / Spire | paid | | | | skip |
| Global Fishing Watch | free API, non-commercial (CC BY-NC) | | | | **BLOCKS ads**, skip |
| Danish Maritime Authority | public AIS is historical CSV downloads; no live open feed confirmed | | | | UNVERIFIED |

**Verdict: a free global live AIS map is impossible after 2026-12-31.** What is possible: Baltic/Finland (Digitraffic, direct from browser), Norway (Kystverket TCP snapshot or BarentsWatch), and "latest snapshot every 10-15 min" per region.

Build spec (Finland first, 1 day): client polls `locations` every 30 s (only while the layer is on and the view overlaps lat 53-70, lon 8-32) and `vessels` every 10 min; join on mmsi; icons rotated by `heading` (fall back to `cog`), colored by ship type (cargo/tanker/passenger/fishing/other); click card = name, type, destination, speed, plus a link to a port call. No Worker. Add Norway later: Action every 10 min opens the Kystverket socket for 60 s, parses NMEA with `ais-stream-decoder`/`ggencoder` (npm), writes `ais-no.json` to R2.
Ad verdict: Digitraffic OK; Kystverket/BarentsWatch OK (NLOD) once verified.

### 4b. Trains and transit vehicles

| Source | URL | CORS | License | Status |
|---|---|---|---|---|
| Finland trains (Digitraffic) | `https://rata.digitraffic.fi/api/v1/train-locations/latest/` (9 KB, gzip) | yes `*` | CC BY 4.0 | VERIFIED |
| Norway Entur (all Norwegian buses, trams, ferries, trains) | POST `https://api.entur.io/realtime/v1/vehicles/graphql` with header `ET-Client-Name: earthdar-site`, body `{"query":"{vehicles(codespaceId:\"SKY\"){line{lineRef} location{latitude longitude}}}"}` (105 KB for one operator codespace) | yes `*` | NLOD | VERIFIED (query without `codespaceId` filter untested) |
| Amtrak (Amtraker wrapper) | `https://api.amtraker.com/v3/trains` (1.3 MB) | yes `*` | community wrapper, no license stated | VERIFIED data, license "?" |
| NYC subway GTFS-RT (MTA) | `https://api-endpoint.mta.info/Dataservice/mtagtfsfeeds/nyct%2Fgtfs-ace` (110 KB protobuf, no key) | yes `*` | MTA developer terms (not read) | VERIFIED |
| Minneapolis Metro Transit | `https://svc.metrotransit.org/mtgtfs/vehiclepositions.pb` (66 KB) | yes `*` | not read | VERIFIED |
| Toronto TTC | `https://gtfsrt.ttc.ca/vehicles/position?format=binary` (112 KB) | no | not read | VERIFIED |
| SEPTA Philadelphia | `https://www3.septa.org/gtfsrt/septa-pa-us/Vehicle/rtVehiclePosition.pb` (86 KB) | no | not read | VERIFIED |
| Germany (gtfs.de) | `https://realtime.gtfs.de/realtime-free.pb` (16 MB protobuf, all German local transport) | no | **CC BY-SA 4.0** (gtfs.de realtime page) | VERIFIED data; share-alike, 16 MB: Action only |
| MBTA, TfL (earlier file) | `https://api-v3.mbta.com/vehicles`, TfL Unified API | yes | MassDOT license / TfL Open Data | VERIFIED earlier |
| Sweden Trafiklab, Swiss opentransportdata, Deutsche Bahn, UK Network Rail Open Rail Data, Transitland, Mobility Database | all need a free account or key (Samtrafiken 403 "empty API key"; Transitland 401; Mobility Database API 413 on my bare call, token flow needed; v6.db.transport.rest timed out; Network Rail is a STOMP feed that needs an account) | | | UNVERIFIED |

Build spec: transit is a long tail of per-agency feeds; each needs a protobuf decoder and a per-city registry. Do it as a small registry `transit-feeds.json` (`{id, bbox, url, kind:"gtfs-rt"|"graphql"|"json", cors:true|false}`) and a client that, for the current viewport, polls only the feeds whose bbox intersects and CORS is yes, decoding VehiclePosition with a minimal protobuf reader (about 2 KB of code, or `pbf` + the gtfs-rt schema). For no-CORS feeds the Worker passes the body through with a 15 s edge cache (no decoding, under 10 ms CPU). Skip gtfs.de unless the Action snapshots it (decode with `gtfs-realtime-bindings`, thin to positions only, ~1 MB JSON, every 5-10 min).
Ad verdict: Digitraffic/Entur OK; MTA/others "?"; gtfs.de share-alike (credit + license link; a map display is not an adaptation of the dataset, but get an opinion before ads).

### 4c. EV charging (Open Charge Map)

- API: `https://api.openchargemap.io/v3/poi/` returns **403 without a key** (free key from openchargemap.org). Keyless alternative: GitHub repo `openchargemap/ocm-export` (one JSON file per POI by country; "experimental", last pushed 2026-04-23, so stale).
- License: README says POIs from data provider 1 (OCM contributors) follow the OCM data license (CC BY 4.0 in OCM's terms), other providers vary ("different variations of open data licenses"). Keep the provider id and per-POI attribution.
- Build spec: Action weekly, key in a GitHub secret, pages through `?output=json&compact=true&verbose=false&maxresults=1000&sortby=id_asc&greaterthanid=N` (the exact export method from the ocm-export README), keeps `{id, lat, lon, title, network, connectors[type,kW], status}`, runs `tippecanoe` (apt build or `npm i` wrapper) to produce a PMTiles file (about 600k POIs, ~60-90 MB) in R2; the client reads it with the `pmtiles` JS protocol (HTTP range requests to R2 through the Worker's pass-through route). If PMTiles is too heavy, shard by 5 degree cell into small gzipped GeoJSON files and load cells in view.
- Ad verdict: OK with attribution if only CC BY providers are kept (filter on license id, drop the rest).

### 4d. Airports and METAR flight categories

- Airports: OurAirports `https://davidmegginson.github.io/ourairports-data/airports.csv` (12.8 MB, public domain, CORS yes, verified earlier). Trim in the Action to large/medium airports + IATA/ICAO, lat/lon, elevation, type, ~5,000 rows, 300 KB.
- METAR with flight category: `https://aviationweather.gov/api/data/metar?format=json&hours=1&bbox=-90,-180,90,180` returned only 239 rows (106 KB, fields `icaoId, lat, lon, fltCat, temp, wspd, wdir, visib, cover, rawOb`), so it is capped for global boxes. Use the cache file `https://aviationweather.gov/data/cache/metars.cache.csv.gz` (also `.xml.gz`; HEAD 200, full set) in the Action. Per-region calls (`ids=@CA`, 70 KB) work too. NOAA public domain, **no CORS**.
- Build spec: Action every 10-15 min: download `metars.cache.csv.gz`, keep station id, lat, lon, `flight_category`, temp, wind, vis, ceiling, observation time, write `metar.json` (~5,000 stations, ~250 KB gz) to R2. Client draws dots colored by VFR green, MVFR blue, IFR red, LIFR magenta; click card shows decoded METAR plus the raw line, link to `aviationweather.gov` for TAF. Combine with the existing flights layer (airport click shows weather).
- **Ad verdict: OK** (NOAA PD, OurAirports PD).

---

## 5. Ocean and surf

### Sources

| Item | Source / URL | Format | CORS | License | Status |
|---|---|---|---|---|---|
| **Global waves, swell partitions (WaveWatch III via GFS-Wave)** | AWS Open Data bucket `noaa-gfs-bdp-pds`: `https://noaa-gfs-bdp-pds.s3.amazonaws.com/gfs.{YYYYMMDD}/{HH}/wave/gridded/gfswave.t{HH}z.global.0p25.f{FFF}.grib2` plus `.idx` (HH = 00,06,12,18; FFF 000..384). Other grids in the same folder: `arctic.9km`, regional files. f000 global = 11.7 MB; 0.25 degree grid 1440 x 721 = 1,038,240 points, **574,368 valid (ocean only, bitmap present)** | GRIB2, **packing 5.40 JPEG2000** | yes `*` (S3) | NOAA/NWS public domain | VERIFIED (listing, .idx, byte-range, section parse) |
| Variables in the `.idx` (19 messages) | `WIND, WDIR, UGRD, VGRD, HTSGW` (significant height), `PERPW` (peak period), `DIRPW` (peak dir), `WVHGT, WVPER, WVDIR` (wind-wave), **`SWELL` 1/2/3 (height), `SWPER` 1/2/3 (period), `SWDIR` 1/2/3 (direction)** | | | | VERIFIED |
| **Tides, US** | CO-OPS `https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&station=9414290&begin_date=20261201&end_date=20261202&datum=MLLW&time_zone=gmt&units=metric&interval=hilo&format=json` -> `{t,v,type:"H"/"L"}`; stations `.../mdapi/prod/webapi/stations.json?type=tidepredictions` (2.0 MB); currents list `?type=currentpredictions` (3.8 MB) | JSON | yes `*` | NOAA PD | VERIFIED |
| **Tides, Canada** | CHS IWLS `https://api-iwls.dfo-mpo.gc.ca/api/v1/stations` (1,577 stations, 1,089 with `wlp` predictions); data `.../stations/{id}/data?time-series-code=wlp&from=...&to=...` (183 KB per day at fine step; sample station returned) | JSON | yes `*` | Open Government Licence - Canada (CHS web-services page links a "Licence agreement"; text not read) | VERIFIED data; license text "?" but CHS data is published as open |
| Tides, rest of world | No free keyless official source found: UKHO Admiralty (key, restrictive), WorldTides (paid credits), Open-Meteo marine `sea_level_height_msl` (non-commercial, blocks ads), BoM (anti-scrape). **Global tide models: FES2014/2022 (AVISO) and TPXO (OSU) are free for research only; commercial use needs a license (from their published terms, not re-read), so skip. EOT20 (DGFI-TUM) is CC BY 4.0** (SEANOE record rights "CC-BY"; 17 constituents, 0.125 degree grid, 66S-66N, DOI 10.17882/79489; grids on SEANOE). | NetCDF | n/a | EOT20 CC BY 4.0 | EOT20 UNVERIFIED (file format and sizes not checked) |
| NDBC buoys + **DART** tsunami buoys | stations `https://www.ndbc.noaa.gov/activestations.xml` (1,357 stations; 76 with `type="dart"`), per DART `https://www.ndbc.noaa.gov/data/realtime2/{id}.dart` (e.g. 52401, 46404 return 15-min water-column height in m); ids like 21413 had no file | text | **no** | NOAA PD | VERIFIED |
| **Surf spots** | OSM via Overpass: `[out:json][timeout:60];(nw["sport"="surfing"];nw["surfing"];);out center;` | JSON | yes | ODbL (OSM) | UNVERIFIED: overpass-api.de answered 502 "at capacity", other mirrors timed out. Run in the Action with retries and a mirror list; spot count not known. |
| Sea ice | GIBS `GHRSST_L4_MUR_Sea_Ice_Concentration` (to 2026-11-30, Level7), `MODIS_Aqua_Sea_Ice`/`VIIRS_NOAA20_Sea_Ice` (daily, Level7). AMSR2 12 km layers stop at 2025-09-01 | PNG | yes | NASA open | VERIFIED (tile 200, 934 B for the sample) |
| Chlorophyll | GIBS `VIIRS_NOAA20_Chlorophyll_a`, `VIIRS_NOAA21_Chlorophyll_a`, `OCI_PACE_Chlorophyll_a`, `MODIS_Aqua_L2_Chlorophyll_A` (all to 2026-11-30/12-01, Level7) | PNG | yes | NASA open | VERIFIED (tile 200; ocean-only so the sample tile is small) |
| SST | GIBS `GHRSST_L4_MUR_Sea_Surface_Temperature` (tile 200, 17 KB) | PNG | yes | NASA open | VERIFIED |
| Ocean currents | GIBS OSCAR ends 2024-07-17 (**stale**). NOAA RTOFS on AWS `s3://noaa-nws-rtofs-pds/rtofs.{YYYYMMDD}/...` is HYCOM archive tarballs (about 440 MB per surface file `archs.a.tgz`) = impractical. Copernicus Marine (GLORYS/analysis-forecast surface currents) needs a free account; license "free, commercial OK, credit Copernicus Marine" (from earlier file). | | | | RTOFS listing VERIFIED; Copernicus UNVERIFIED (login) |
| Bathymetry | GEBCO WMS `https://wms.gebco.net/mapserv?request=GetMap&service=WMS&version=1.3.0&layers=GEBCO_LATEST&crs=EPSG:3857&bbox=...&width=256&height=256&format=image/png` (tile 107 KB, CORS yes). GEBCO asks for the credit "GEBCO Bathymetric Compilation Group 2026 (2026). The GEBCO_2026 Grid..." (doi 10.5285/4f68d5c7-45eb-f999-e063-7086abc036fa); I did not find the "free for any use" sentence on the page I could read. EMODnet bathymetry `https://tiles.emodnet-bathymetry.eu/2020/baselayer/web_mercator/{z}/{x}/{y}.png` (EU waters, tile 117 KB, CORS yes, EU open data). VersaTiles `bathymetry-vector` (verified tile). NASA `BlueMarble_ShadedRelief_Bathymetry` (public domain). | | yes | GEBCO "?" (credit required, commercial wording not confirmed), EMODnet OK with credit | VERIFIED tiles |

### Build spec A: "Waves and swell" layer (high appeal, medium effort)
1. Action job `build-waves.mjs`, runs after each GFS wave cycle (~4 h 50 min after 00/06/12/18 UTC). Fetch the `.idx` for each forecast hour you need (every 3 h to 120 h, then 6-hourly to 240 h is plenty), read `.idx` byte offsets for `HTSGW, PERPW, DIRPW, SWELL:1,2,3, SWPER:1,2,3, SWDIR:1,2,3, WVHGT, WVPER, WVDIR, UGRD, VGRD` and fetch **only those byte ranges** (HTTP `Range`, S3 supports it, verified 206). About 8 MB per hour instead of 11.7.
2. Decode with **`wgrib2`** (Debian/Ubuntu package; confirm it installs on the runner, not tested here): `wgrib2 file.grib2 -no_header -bin out.bin` or `-netcdf`. Alternative: Python `eccodes`/`cfgrib`. Do not extend `grib2.mjs` for JPEG2000.
3. Quantize each field to uint8 (height in 0.1 m steps to 25 m, period 1 s steps, direction 360/255 deg, 255 = land/no data), downsample to 0.5 degree for the global view (720 x 361, ~260 K cells, ~40-70 KB gz per field-hour), keep 0.25 degree only for the 8 most popular surf regions (optional). Write `waves/{cycle}/{field}_{fff}.bin.gz` plus a `latest.json` manifest to R2. Expect about 15 fields x 25 hours x 60 KB = 22 MB per cycle; keep only the newest cycle (R2 free 10 GB is not a concern; avoid write churn: Class A ops are 1 M/month free, this uses ~400 per cycle).
4. Client: raster layer built from the height field (color ramp, canvas `ImageData` -> `image` source or a custom `fill`), swell arrows as symbols on a 2 degree grid with length by height and rotation by `SWDIR`, period as label. Click shows the three swell partitions (height, period, direction), wind-wave, and wind at that point, with a time slider shared with the existing GFS layers.
5. Surf spot popup: sample the grids at the spot's nearest ocean cell and list swell 1/2/3 as "1.8 m @ 14 s from 285" plus a color "size" tag. Be honest in the UI: this is an **offshore model value (about 25-50 km cells), not a nearshore breaking forecast**.
- Worker: pass-through only. Cost: Action ~2-4 min per cycle; R2 ~25 MB.
- **Ad verdict: OK** (NOAA public domain, credit "NOAA/NWS NCEP WaveWatch III via GFS-Wave").

### Build spec B: Tides and buoys
- **US + Canada tides now**: Action daily builds `tide-stations.json` (CO-OPS tidepredictions stations ~ 3,000 + CHS 1,089, name, lat/lon, source, id). Client: click a station -> fetch predictions straight from the NOAA/CHS API (CORS yes) for 48 h and draw the curve with a "now" marker; next high/low as text. Zero Worker cost.
- Water level observations and DART/NDBC: Action every 15 min writes `buoys.json` (NDBC `latest_obs.txt` + DART last value, ~100 KB). The `.dart` and `latest_obs` files have no CORS.
- **Rest of world tides (phase 2, medium-high effort)**: use EOT20 (CC BY 4.0): Action converts the 17-constituent NetCDF to int16 amplitude/phase tiles per 5 degree block on the ocean mask, client sums harmonics with an MIT tide-prediction package. Label as "model tide estimate, not for navigation", weak in shallow coastal water. Needs checking of EOT20 file formats first.
- Surf spots: Action monthly Overpass query (above), ODbL, merge with the wave grids on the client. Attribution "© OpenStreetMap contributors".
- Satellite ocean layers (chlorophyll, SST, sea ice): just GIBS layer entries (WMTS raster, time dimension daily); no code beyond the layer registry. Add legend colors from GIBS `GetLegend` assets.

---

## 6. Air quality without a paid key

| Source | URL | Format / size | CORS | License / terms | Status |
|---|---|---|---|---|---|
| **AirNow US hourly monitor data** (also Canada, Mexico, some other countries) | `https://files.airnowtech.org/airnow/today/HourlyData_YYYYMMDDHH.dat` (pipe-delimited: date, time, site id, name, UTC offset, parameter `OZONE/PM2.5/PM10/NO2/...`, unit, value, agency; 650 KB per hour; file for the current hour appears with a lag, hours 15-17 existed at 18:50 UTC); sites `https://files.airnowtech.org/airnow/today/Monitoring_Site_Locations_V2.dat` (4.3 MB, lat/lon); AQI by reporting area `.../reportingarea.dat` (1.5 MB: city, state, lat/lon, parameter, AQI value, category, forecast flag) | text | yes `*` | US EPA/AirNow public data; AirNow Data Use Guidelines apply (credit AirNow, note data are preliminary and not validated) | VERIFIED, **no key needed** |
| **Canada AQHI** | `https://api.weather.gc.ca/collections/aqhi-observations-realtime/items?limit=500&f=json` (7,900 recent items; also `aqhi-forecasts-realtime`) | GeoJSON | yes `*` | ECCC End-use Licence (worldwide, royalty-free, commercial OK; from earlier file) | VERIFIED |
| **Sensor.Community** (citizen PM sensors worldwide) | `https://data.sensor.community/static/v2/data.dust.min.json` (4.4 MB, 9,599 five-minute records: `location{lat,lon,country,indoor}`, `sensordatavalues` `P1`=PM10, `P2`=PM2.5, sensor type) | JSON | yes `*` | Site footer: "DB Contents License" (Open Data Commons DbCL 1.0, the database-contents companion to ODbL); credit "Sensor.Community contributors" | VERIFIED |
| Luchtmeetnet (Netherlands) | `https://api.luchtmeetnet.nl/open_api/stations`, `.../measurements`, `.../lki` | JSON | yes `*` | RIVM open data; license text not read | VERIFIED stations |
| Germany UBA | `https://www.umweltbundesamt.de/api/air_data/v3/airquality/json?date_from=...&time_from=..&date_to=..&time_to=..&station=DEBB001` | JSON | no | Datenlizenz Deutschland (not read) | VERIFIED (small reply) |
| UK DEFRA UK-AIR SOS | `https://uk-air.defra.gov.uk/sos-ukair/api/v1/stations`, `/timeseries` | JSON | yes (echoes origin) | OGL v3 (assumed for DEFRA, not re-read) | VERIFIED |
| openSenseMap | `https://api.opensensemap.org/boxes?bbox=-123,36,-121,38&phenomenon=PM2.5&format=json` (19 KB, took 17 s) | JSON | yes `*` | per-box (many ODbL/PDDL), mostly Germany | VERIFIED but slow, skip for now |
| OpenAQ v3 | `https://api.openaq.org/v3/...` needs header `X-API-Key` (401 without); free key; hundreds of government feeds; rate limits on free keys; data licenses follow each provider (mostly CC BY) | JSON | no | free key; provider licenses | UNVERIFIED |
| EEA Europe, PurpleAir, AQICN | EEA discomap 502 earlier; PurpleAir ToS bars commercial/ads; AQICN needs a token and bars caching | | | | not usable now |
| **Satellite NO2 (GIBS)** | `TROPOMI_L2_Nitrogen_Dioxide_Tropospheric_Column` daily, Level6 (tile 24 KB, data to 2026-12-01); `TEMPO_L3_NO2_Vertical_Column_Troposphere` **hourly, North America** (period 59 min 41 s; tile 8 KB; use the capabilities `Domains` time list for the exact stamp, e.g. `2026-12-01T15:27:26Z`) | PNG | yes `*` | NASA open | VERIFIED |
| Aerosol / smoke / CO / SO2 (GIBS) | `OMPS_NOAA20_NadirMapper_AerosolIndex_380`, `OMPS_NOAA21_NadirMapper_AerosolIndex_380`, `OMI_Aerosol_Index` (daily to 2026-12-01), `MODIS_Terra/Aqua_Aerosol_Optical_Depth_3km`, `MLS_CO_215hPa_Day`, `AIRS_L2_Carbon_Monoxide_500hPa_Volume_Mixing_Ratio_Day`, `TROPOMI_L2_Sulfur_Dioxide_Total_Vertical_Column` (to 2026-11-13) | PNG | yes | NASA open | layers VERIFIED in capabilities (6.4 MB WMTS file); tile fetch verified for NO2 |
| **NOAA HMS smoke polygons** | daily KML `https://satepsanone.nesdis.noaa.gov/pub/FIRE/web/HMS/Smoke_Polygons/KML/2026/11/hms_smoke20261130.kml` (137 KB; also a Shapefile folder). Light / medium / heavy density classes | KML | **no** | NOAA PD | VERIFIED |
| HRRR-Smoke / CAMS | HRRR-Smoke near-surface smoke is a field in the HRRR files on AWS (`noaa-hrrr-bdp-pds`, CONUS, hourly, PD); CAMS global PM2.5/AOD forecast needs a free Copernicus ADS account (CC BY / Copernicus license; ADS terms were changing on 2026-10-05, earlier file) | GRIB2 | | | UNVERIFIED (not fetched; HRRR packing not checked against `grib2.mjs`) |

### Build spec: "Air quality" layer
1. Action every 15 min (`build-aq.mjs`): (a) AirNow latest `HourlyData_*.dat` (try current hour, fall back one hour) + `Monitoring_Site_Locations_V2.dat` once a day -> station list with PM2.5 and ozone; compute US AQI from concentrations with the EPA breakpoints (2024 PM2.5 revision) or take `reportingarea.dat` values directly; (b) Canada AQHI (latest per `location_id`); (c) Sensor.Community: bin the 9,600 sensors to a 0.1 degree grid, take the median PM2.5 (P2) per cell, drop indoor and values over 500, apply the EPA humidity correction only if humidity is available (otherwise label "unvalidated sensors"); (d) later OpenAQ with a free key for the rest of the world. Write `aq.json` (stations: id, lat, lon, pm25, o3, no2, aqi, category, src, age) at about 150-250 KB gz to R2.
2. Client: circle layer colored by AQI category (EPA colors), size by zoom, citizen-sensor cells drawn as a smoother heat-style layer underneath; click card = pollutant values, agency, "updated x min ago", health note one line; AQI scale switch (US AQI / AQHI / PM2.5 ug/m3).
3. Satellite NO2/aerosol are separate toggles using GIBS, no code beyond registry entries.
4. **Smoke**: Action daily (and every 3 h during the day) converts the HMS KML to GeoJSON (`@tmcw/togeojson` + `xmldom`, or `ogr2ogr`), keeps `Density` property, writes `smoke.geojson` (~100 KB); client draws three gray-brown fill levels. Pair with the NO2/aerosol-index layers.
- Worker: none beyond the pass-through for `/data/aq.json`. Cost: Action 1-2 min per run.
- **Ad verdict: OK** for AirNow, ECCC AQHI, HMS, GIBS, Sensor.Community (credit contributors, DbCL). OpenAQ: check each provider license when added. Sensor data is unvalidated: do not present as official AQI.

---

## 7. More hazards

| Hazard | Best source | URL | CORS | License | Status |
|---|---|---|---|---|---|
| **Wildfire hotspots, near real time** | NASA GIBS `GOES-East_ABI_FireTemp` and `GOES-West_ABI_FireTemp` 10-minute PNG tiles (time `2026-12-01T17:30:00Z`, period 10 min, Level7) | `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/GOES-East_ABI_FireTemp/default/{ISO time}/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png` | yes `*` | NASA open | VERIFIED (two tiles, 112-128 KB) |
| Wildfire hotspots, global | FIRMS 24 h CSV, Action thinning (earlier file); GIBS `VIIRS_NOAA20_Thermal_Anomalies_375m_All` is listed in capabilities as `.mvt` (vector tile, Level8, to 2026-12-01) but every tile I tried returned 404 (zoom/matrix mismatch not resolved) | | yes | NASA open | GIBS MVT UNVERIFIED |
| Wildfire perimeters | NIFC WFIGS (US), EFFIS WFS (EU), CWFIS (Canada) (earlier file, all VERIFIED) | | yes | PD / Copernicus / Canada OGL | VERIFIED earlier |
| **Volcanoes** | NOAA NGDC hazard service (significant eruptions, PD): `https://www.ngdc.noaa.gov/hazel/hazard-service/api/v1/volcanoes?minYear=2025` -> items with `name, country, latitude, longitude, year/month/day, VEI` (2 KB sample); USGS HANS `getElevatedVolcanoes`/`vhpstatus` (US, earlier file); NASA EONET `category=volcanoes` (earlier file) | | NGDC yes `*` | NOAA PD / USGS PD / NASA | VERIFIED |
| Volcano catalog (Smithsonian GVP) | `webservices.volcano.si.edu` WFS works technically (earlier) | | no | **needs written permission for commercial use** | **BLOCKS ads** (use only as a link-out or for non-ad pages) |
| **Tsunami** | PTWC/NTWC Atom `https://www.tsunami.gov/events/xml/PHEBAtom.xml`, `.../PAAQAtom.xml`; NWS `https://api.weather.gov/products/types/TSU` (earlier); JMA list; **NGDC historical tsunami events** `https://www.ngdc.noaa.gov/hazel/hazard-service/api/v1/tsunamis/events?minYear=2024` (24 KB, CORS yes); **DART** buoys (section 5) | | mixed | PD | VERIFIED |
| **Drought** | US Drought Monitor `https://droughtmonitor.unl.edu/data/json/usdm_current.json` (14.9 MB GeoJSON, CORS `*`, weekly on Thursdays; range request works). Europe: JRC European/Global Drought Observatory (site loads; no WMS endpoint verified) | | yes | free, cite NDMC/USDA/NOAA | USDM VERIFIED; EDO UNVERIFIED |
| **Floods** | GIBS NASA LANCE flood detections `MODIS_Combined_Flood_3-Day`, `VIIRS_Combined_Flood_3-Day` (also 1-day, 2-day; Level9, daily to 2026-12-01; tile 200); GloFAS WMS `https://ows.globalfloods.eu/glofas-ows/ows.py` (earlier file); river gauges (earlier file) | PNG / WMS | yes | NASA open; Copernicus EMS free/open | VERIFIED |
| **Landslides** | NASA LHASA nowcast: no GIBS layer (searched capabilities: none) and no keyless tile/feed found (pmmpublisher returned HTML; catalog and `data.nasa.gov` Socrata endpoints 404) | | | | NOT FOUND, skip |

### Build spec
- **Fire layer**: client-only raster toggle for GOES FireTemp (Americas, 10 min) + the existing FIRMS-derived points; time slider uses the `Domains` time list (fetch `https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/1.0.0/GOES-East_ABI_FireTemp/default/GoogleMapsCompatible_Level7/all/{date}--{date}.xml` or step back from now by 10 min until a 200).
- **Volcano layer**: Action daily merges NGDC eruptions of the last 12 months + USGS status + EONET volcano events into `volcanoes.json` (< 50 KB); markers colored by alert (USGS) or "recent eruption"; card shows last eruption year/VEI and a link-out (not data copy) to Smithsonian.
- **Tsunami**: Action every 5 min polls PTWC/NTWC Atoms and NWS TSU, writes `tsunami.json`; banner when an active warning exists; DART buoys as optional points; NGDC historical events for a "history" layer.
- **Drought**: Action weekly downloads `usdm_current.json`, simplifies with `mapshaper -simplify 5% keep-shapes` and `-precision 0.01` to about 300-600 KB, five category polygons (D0-D4), written to R2; client colors with the USDM legend. US only (state this in the legend).
- **Floods**: GIBS 3-day flood raster toggle + GloFAS WMS toggle (client, `raster` source with `{bbox-epsg-3857}` WMS URL). The legend must say "satellite detection, clouds hide floods".
- **Ad verdict**: OK for NOAA, USGS, NASA, USDM, Copernicus. **BLOCKS**: Smithsonian GVP.

---

## 8. Earth reference layers

| Layer | Source | URL / file | CORS | License | Status |
|---|---|---|---|---|---|
| **Tectonic plates (Bird 2003, PB2002)** | `fraxen/tectonicplates` GeoJSON | `https://raw.githubusercontent.com/fraxen/tectonicplates/master/GeoJSON/PB2002_boundaries.json` (226 KB), `.../PB2002_plates.json` (328 KB) | yes `*` (served `text/plain`) | **Open Data Commons Attribution License 1.0**; credit "Hugo Ahlenius, Nordpil and Peter Bird" | VERIFIED |
| **Time zones** | timezone-boundary-builder release `2026f` (2026-11-01): `timezones-with-oceans-now.geojson.zip` (26.8 MB) | GitHub release asset | yes | **ODbL** (code MIT); credit "timezone-boundary-builder, © OpenStreetMap contributors"; adapted databases must be offered under ODbL | VERIFIED release list |
| Country borders, coastlines, rivers, lakes | Natural Earth (public domain) e.g. `https://raw.githubusercontent.com/nvkelso/natural-earth-vector/master/geojson/ne_110m_admin_0_countries.geojson` (839 KB) | | yes | public domain | VERIFIED. OpenFreeMap already draws borders. |
| **Land cover** | VersaTiles `landcover-vector` (ESA WorldCover 2021, CC BY 4.0, with OSM landuse burned in, z0-10): `https://tiles.versatiles.org/tiles/landcover-vector/{z}/{x}/{y}` (11 KB tile); GIBS `MODIS_Combined_L3_IGBP_Land_Cover_Type_Annual` (2024, Level8, tile 200) | MVT / PNG | yes | CC BY 4.0 (ESA) + ODbL (OSM); NASA open | VERIFIED |
| **Population density** | GIBS `GPW_Population_Density_2020` (SEDAC GPWv4, CC BY 4.0 per SEDAC, not re-fetched). Note: fetch without a time component, `.../GPW_Population_Density_2020/default/GoogleMapsCompatible_Level7/{z}/{y}/{x}.png` (tile 200, 8 KB); with a date it returned 403 | PNG | yes | | VERIFIED |
| **Light pollution / night lights** | GIBS `VIIRS_Black_Marble` (2016), `VIIRS_CityLights_2012`, daily `VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance` (moonlit clouds, to 2026-12-01). The Falchi 2016 "World Atlas of artificial night sky brightness" (GFZ) is the standard light-pollution map; I did not verify its license or find ready tiles. | PNG | yes | NASA open | VERIFIED (Black Marble tile) |
| **Glaciers** | GLIMS WMS `https://www.glims.org/geoserver/ows?service=WMS&request=GetCapabilities` (304 KB, CORS yes); RGI 7.0 (NSIDC) outlines for download | WMS / shapefile | yes | GLIMS/RGI are open data requiring citation (license text not read) | WMS VERIFIED, license "?" |
| **Protected areas** | WDPA | | | **BLOCKS ads** (see top); use OSM `park` layer in OpenFreeMap tiles | skip WDPA |

### Build spec
- **All client-only static**: copy the plate and country GeoJSON into `public/data/` (or R2) so the site does not depend on GitHub raw. Add layer-registry entries for GIBS rasters (population density, land cover, Black Marble).
- **Plates**: line layer by boundary type (the `Name`/`Type` property: divergent, convergent, transform), plate fill off by default; with the quake layer on, it explains clusters. 550 KB total, load on demand.
- **Time zones**: Action once per release: download `timezones-with-oceans-now.geojson.zip`, simplify (mapshaper `-simplify 8%`, precision 0.001) to about 1.5-2.5 MB, convert to PMTiles or keep one GeoJSON; client shows zone fill alternating colors with UTC offset labels and a "local time here" readout in the cursor tooltip (Intl.DateTimeFormat with the `tzid`). Cheaper alternative: Natural Earth `ne_10m_time_zones` (public domain, offset-based, less exact).
- **Land cover**: VersaTiles vector tiles with a categorical fill ramp; z0-10 only, so show "WorldCover 2021" in the legend.
- **Glaciers**: GLIMS WMS raster for now (zero cost); later Action converts RGI 7.0 to PMTiles if GLIMS proves slow.
- **Ad verdict**: OK for plates (credit), Natural Earth, GIBS layers, VersaTiles landcover; time zones OK with ODbL notice; glaciers "?"; WDPA blocked.

---

## 9. Space

| Item | Source | URL | CORS | License / terms | Status |
|---|---|---|---|---|---|
| **Upcoming launches + pads** | Launch Library 2 (The Space Devs) | `https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=20&mode=list` (2.3 KB for 2 results); full objects `https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=20` (468 upcoming launches; each includes `pad.latitude/longitude`, `status`, `net`, `rocket`, `mission`, `image`). Dev copy `lldev.thespacedevs.com` returns test data, do not use | yes `*` | `https://ll.thespacedevs.com/2.3.0/api-throttle/` returned `"your_request_limit":15,"limit_frequency_secs":3600`; their page: "all the API data is available at no cost for up to 15 non-authenticated requests per hour. For higher access rates, please check our Patreon". Commercial/ad terms not stated on that page | VERIFIED; ad use "?" |
| Meteor showers | IMO calendar (the `imo.net/resources/calendar/` page returned 404 today; `cal2026.pdf` HEAD 200). The facts (peak dates, ZHR, radiants) are not copyrightable; hand-build a small static JSON from the IMO working list and refresh yearly | | | | no live API needed |
| **Eclipses** | NASA GSFC eclipse site (Espenak). Path pages exist, e.g. `https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html` (200, 22 KB, centerline table with lat/lon and limits). Site statement: "Permission is freely granted to reproduce the data when accompanied by an acknowledgment" | | no | NASA/Espenak, acknowledgment | VERIFIED (page + statement) |
| **Asteroid close approaches** | JPL CNEOS CAD API `https://ssd-api.jpl.nasa.gov/cad.api?date-min=now&date-max=%2B60&dist-max=0.05` (35 objects, 6 KB: designation, time, distance in au, velocity, H); Sentry risk table `https://ssd-api.jpl.nasa.gov/sentry.api` (593 KB); NeoWs feed `https://api.nasa.gov/neo/rest/v1/feed?api_key=DEMO_KEY` (works with DEMO_KEY, rate limited) | JSON | CAD/Sentry **no**; NeoWs yes | NASA/JPL open, credit JPL CNEOS | VERIFIED |
| **Moon phase, sun/moon times** | computed in the browser: `astronomy-engine` (MIT) or `suncalc` (BSD-2) | npm/CDN | n/a | open source | no fetch needed |
| ISS / satellites / aurora / day-night | already built | | | | |

### Build spec
- **Launches**: Action every 6 h (4 requests/day, far under 15/hour) fetches `launches/upcoming/?limit=40` and `launches/previous/?limit=10`, keeps `{id, name, net, status, window, pad{name, lat, lon, location}, provider, rocket, mission, webcast url, image}`, writes `launches.json` to R2. Client: pad markers (rocket icon, pulse when T-minus under 24 h), side list "Next launches" with live countdown, click = card and "Watch" link (provider webcast URL, not embedded). Credit "Launch data: The Space Devs, Launch Library 2". Before ads, email The Space Devs about commercial terms (the free tier text only limits rate).
- **Moon and sun panel**: on map click compute sunrise/sunset/solar noon, civil/nautical/astronomical twilight, golden hour, moonrise/moonset, moon phase and illumination % with `astronomy-engine`; draw the sub-lunar point and moon-illuminated side next to the existing terminator.
- **Eclipses**: static `eclipses.json` hand-built once for 2026-2040 from Espenak's Besselian-element catalog pages: for each solar eclipse a centerline polyline, a path polygon (umbra limits) and greatest-eclipse time/duration; lunar eclipses just date, type, regions seen. About 40 events, < 150 KB. The client shows the next eclipse path as a map layer and "Will I see it?" from the clicked location (use `astronomy-engine` `SearchLocalSolarEclipse` for obscuration and times, MIT licensed). Credit "Eclipse predictions by Fred Espenak, NASA's GSFC".
- **Asteroids**: Action daily writes `neo.json` from CAD (next 60 days within 0.05 au); panel list with distance in lunar distances, size from `H`; no map geometry. Low priority.
- **Meteor showers**: static JSON; show a "Tonight" chip when within 3 days of a peak, with moon illumination from `astronomy-engine` for "good/poor viewing".
- **Ad verdict**: Eclipses and computed astronomy OK; CNEOS OK (NASA open data); Launch Library 2 "?".

---

## 10. Webcams

| Source | Notes | Terms | Status |
|---|---|---|---|
| **Windy Webcams API v3** | `https://api.windy.com/webcams/api/v3/webcams?limit=...`, header `x-windy-api-key`. 403 "Missing Header 'x-windy-api-key'" without it. Pricing page: Free plan "Image url validity is limited to 15 minutes", max listing offset 1,000, image size limited, condition "Link images to windy.com or embed timelapse player"; Professional €9,990/year, 24 h image URLs, offset 10,000, no ads in the timelapse player | The page does not say whether the free tier may be used on ad-supported sites; assume **not** until Windy confirms in writing | UNVERIFIED (key) ; **do not plan around it** |
| **Road-agency cameras** (section 3) | Caltrans, Digitraffic (810 cams), TfL JamCam (888), NZTA, Hong Kong, WSDOT, plus keyed state 511s | open data, mostly attribution | VERIFIED; this is the free webcam layer |
| FAA WeatherCams (Alaska and US aviation cams) | `https://weathercams.faa.gov/api/sites` returned 401 "Unauthorized" (key, free on request); FAA is a US gov agency (PD) | | UNVERIFIED (key) |
| USGS volcano webcams, NPS webcams | `volcanoes.usgs.gov/hans-public/api/webcam/list` returned a 96-byte HTML stub; NPS webcam paths I tried returned 404 | | NOT FOUND |

### Build spec
- Ship a **"Cameras"** layer = the traffic camera registry from section 3 (rename in the UI: traffic cams + weather cams; Digitraffic stations are road-weather cameras). Add FAA WeatherCams later with a free key in a GitHub secret (the Action reads the site list, the browser loads the image URLs).
- Do not embed Windy until you buy the Professional plan or get permission.
- Embedding rule: show the image with `<img>` only (no iframes of third-party pages), credit and link to the agency, never cache or re-host images.
- **Ad verdict**: same as section 3 (Digitraffic, TfL OK; others "?").

---

## Impossible or blocked for free (summary)

- **Global live road traffic (colored flow)**: no free source; TomTom/HERE free tiers are far too small and bar this use at scale; Google/Waze/Apple not licensable.
- **Global live ship AIS**: aisstream.io ends 2026-12-31; only regional (Finland/Baltic, Norway) feeds remain free.
- **Global webcam directory with embedding rights**: Windy needs €9,990/year for the Professional plan.
- **Volcano catalog (Smithsonian GVP), protected areas (WDPA), EOX Sentinel-2 cloudless, Global Fishing Watch, PurpleAir**: all forbid commercial/ad use.
- **Global tide predictions**: only a self-built EOT20 harmonic model (CC BY) is ad-safe; FES/TPXO are research-only.
- **Ocean currents**: OSCAR stopped (2024-07); RTOFS files too big; Copernicus Marine needs a free account.
- **NASA LHASA landslide nowcast**: no public tile or feed found.

---

## Ranked build list (appeal x ease x license safety)

Scores 1-5 (higher is better). Score = appeal x ease, with license as a gate (OK / ? / BLOCKS). Effort is a rough build estimate for one person, assuming the existing Worker/R2/Action/MapLibre setup.

| Rank | Feature | Best source | Appeal | Ease | License | Effort | Notes |
|---|---|---|---|---|---|---|---|
| 1 | **Terrain: hillshade, contours, 3D** | Mapterhorn DEM + maplibre-contour 0.2.0 | 5 | 5 | OK | 0.5-1 day | client only, zero cost, makes the whole map look premium |
| 2 | **Base styles: Dark, Light, Bright, Satellite** | OpenFreeMap + VersaTiles satellite | 5 | 5 | OK | 0.5 day | client only; restore overlays after style switch |
| 3 | **Satellite extras (NO2, aerosol, chlorophyll, sea ice, floods, night lights, population)** | NASA GIBS WMTS | 4 | 5 | OK | 0.5 day | just registry entries + legends; TEMPO hourly NO2 for North America |
| 4 | **Waves and swell + surf spots** | NOAA GFS-Wave (WW3) on AWS + OSM surf spots | 5 | 3 | OK | 3-4 days | needs `wgrib2` (JPEG2000) in the Action; offshore values only; biggest differentiator vs. Windy-class free sites |
| 5 | **Air quality (AirNow + AQHI + Sensor.Community + smoke)** | AirNow keyless files, ECCC AQHI, Sensor.Community, HMS | 5 | 4 | OK | 2 days | Action every 15 min; add OpenAQ later with a free key |
| 6 | **Wildfires, near real time** | GIBS GOES FireTemp + FIRMS CSV + NIFC/EFFIS/CWFIS | 5 | 4 | OK | 1-2 days | partly built already; GOES tiles are a quick win |
| 7 | **Space panel: launches + pads, moon/sun, eclipses** | Launch Library 2 (Action), astronomy-engine, NASA eclipse tables | 4 | 4 | ? (launch terms) / OK | 2 days | launch commercial terms to confirm before ads |
| 8 | **Airports + METAR flight categories** | OurAirports + AWC cache file | 4 | 4 | OK | 1 day | pairs with flights layer |
| 9 | **More hazards: smoke, drought, floods, volcano (NGDC/USGS), tsunami + DART** | HMS, USDM, GIBS flood, NGDC hazel, PTWC | 4 | 3 | OK (not GVP) | 3 days | do tsunami banner first |
| 10 | **Earth reference: plates, time zones, land cover, protected parks (OSM)** | PB2002 (ODC-BY), NE, VersaTiles landcover | 3 | 5 | OK | 1 day | static files; fun for education/SEO pages |
| 11 | **Tides + buoys (US + Canada), then model tides** | CO-OPS, CHS IWLS, NDBC; EOT20 later | 4 | 3 | OK | 2 days (phase 1) | phase 2 EOT20 is 4-5 days |
| 12 | **Cameras (traffic and weather cams, regional)** | Caltrans, Digitraffic, TfL, NZTA, HK, WSDOT | 4 | 3 | OK/? | 2-3 days | one registry from a daily Action; hotlinked stills |
| 13 | Ships, regional (Finland/Baltic, Norway) | Digitraffic Marine, Kystverket/BarentsWatch | 4 | 3 | OK | 1 day (FI) + 2 (NO) | no global AIS possible |
| 14 | EV chargers | Open Charge Map via key, PMTiles | 3 | 3 | OK (CC BY providers) | 2-3 days | needs free key, tippecanoe |
| 15 | Trains and transit vehicles (regional) | Digitraffic, Entur, MTA, Metro Transit | 3 | 2 | OK/? | per region 0.5-1 day | long tail of per-agency decoders |
| 16 | Glaciers, light-pollution atlas (Falchi) | GLIMS WMS | 2 | 3 | ? | 1 day | license not confirmed |
| 17 | Asteroid close approaches, meteor-shower chips | CNEOS CAD, static IMO facts | 2 | 4 | OK | 0.5 day | not map features |

**Top 12 to build, in order**: 1 terrain (Mapterhorn + maplibre-contour), 2 base styles (OpenFreeMap + VersaTiles satellite), 3 GIBS satellite extras, 4 waves/swell/surf (GFS-Wave), 5 air quality (AirNow + Sensor.Community + HMS smoke), 6 wildfires NRT (GOES FireTemp + FIRMS + NIFC), 7 space (launches + moon + eclipses), 8 airports + METAR categories, 9 hazards bundle (drought, floods, volcano, tsunami), 10 reference layers (plates, time zones, land cover), 11 tides + buoys, 12 cameras layer.
