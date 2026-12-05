# Earthdar: one standard layer per product (sources plan)

Date: 2026-12-01. Plan and prototype only: nothing under `public/`, `templates/`, `src/` or `build-pages.mjs` was changed, nothing deployed. Prototype: `proto2/` (run `node proto2/serve.mjs 8985`, pages `/radar`, `/satellite`, `/weather-warnings`). This file is written by `proto2/tools/gen-plan.mjs` from `src/catalog.js` and `proto2/tools/products-def.mjs`, so every one of the 111 pages and all 101 layers is accounted for (the script stops if a layer has no place).

Joe's brief: radar, forecast, HD radar, rain ... are too many near-identical buttons; the highest quality should be the default, sources changeable, and anything not standard should sit in an extra-features tab.

## 1. The model in five lines

1. **One row per product** in the left list (Radar, Satellite, Warnings, Wind ...). A row switches the product on; it never asks "which of five radars".
2. **Auto is the first source of every product that has more than one.** It picks the best source for the place in view and says which one in its tooltip and in the menu (`Auto  NOAA 1 km`). Nothing to learn, nothing to choose, unless you want to.
3. **Source = who provides it, View = what it shows.** Sources are ONE cell in the legend row (`Source  Auto`), which opens a small square menu (this is where `HD Radar`, the national warning layers, USGS/EMSC, VIIRS/MODIS/GOES live). Views are connected tabs in the same legend row, just left of the Source cell (Visible | Infrared | True color | Night lights; Surface | Gusts | Jet stream), so the bar under it stays the time and nothing sits next to the green Now button. A product with only one source or view shows neither.
4. **Extras** is one collapsed row at the bottom of the layer list (`Extras  2`). It opens the non-standard layers as check boxes (Rain Soon, Satellite Rain, Snow Cover, Observed Clouds, Fire Perimeters ...). It opens by itself while one of them is on.
5. **Every row, view, source and extra has a one-line tooltip** saying why you would pick it (section 3). No visible explainer text anywhere. Optionally the list gets up to three small headings, `Live`, `Forecast` and `Daily`, so "Radar (live)" and "Rain & Snow (forecast)" can never be confused (one short word each, the Zoom Earth pattern in `research/ux-patterns.md`); the prototype shows no headings on its one-product pages.

Nothing is deleted. Every layer keeps its id, its file and its data, so old links (`/?layers=hdradar`), stored toggles and `Earthdar.activate("hdradar")` keep working; a small table `layer id > product + view/source` in `core.js` forwards them. All 111 pages stay (SEO): each opens the same product on the view or source it is about (`/hd-radar` opens Radar on National 1 km, `/infrared-satellite` opens Satellite on Infrared, `/uk-weather-warnings` opens Warnings on United Kingdom).

### Numbers (all 111 pages)

Layer rows a visitor sees in the left list: **before** = layers + extras of the page (regional ones only count near their region), **after** = standard rows, with all the rest behind one Extras row.

| Category | Pages | Rows before (avg / max) | incl. regional extras (avg / max) | Standard rows after (avg / max) | Rows inside Extras (avg / max) | Rows visible without opening Extras (avg) |
|---|---|---|---|---|---|---|
| Radar | 18 | 3.0 / 4 | 3.7 / 5 | 1.8 / 3 | 1.3 / 2 | 2.8 |
| Weather | 25 | 3.5 / 5 | 3.6 / 6 | 1.9 / 4 | 0.4 / 2 | 2.2 |
| Hazards | 26 | 3.0 / 6 | 4.6 / 9 | 2.4 / 4 | 0.5 / 2 | 2.9 |
| Space | 9 | 2.8 / 4 | 2.8 / 4 | 2.2 / 3 | 0.2 / 1 | 2.4 |
| Ocean | 8 | 4.4 / 7 | 4.5 / 7 | 2.5 / 4 | 0.9 / 2 | 3.1 |
| Air | 6 | 4.3 / 6 | 4.7 / 7 | 2.7 / 3 | 0.5 / 1 | 3.2 |
| Radio | 4 | 2.5 / 4 | 2.5 / 4 | 2.3 / 3 | 0.0 / 0 | 2.3 |
| Transport | 7 | 2.7 / 5 | 3.1 / 5 | 2.3 / 5 | 0.4 / 1 | 2.7 |
| Earth | 8 | 3.4 / 4 | 3.4 / 4 | 1.6 / 3 | 0.4 / 2 | 1.9 |
| **All** | **111** | **3.3 / 7** | **3.8 / 9** | **2.1 / 5** | **0.6 / 2** | **2.6** |

Across the whole catalog (distinct layer tabs a visitor can meet, by the category of the layer):

| Category | Layer tabs before | Product rows after | of which standard | of which Extras |
|---|---|---|---|---|
| Weather | 26 | 12 | 8 | 4 |
| Hazards | 30 | 12 | 5 | 7 |
| Space | 8 | 5 | 3 | 2 |
| Ocean | 10 | 5 | 2 | 3 |
| Air | 6 | 3 | 2 | 1 |
| Radio | 4 | 3 | 2 | 1 |
| Transport | 7 | 6 | 2 | 4 |
| Earth | 9 | 4 | 1 | 3 |
| **All** | **100** | **50** | **25** | **25** |

Layer files and ids kept: **101** (nothing is deleted). Layer rows before: **101** (one of them, `forecast`, is a no-op that is already hidden). Product rows after: **50** (25 standard, 25 in Extras); the other 50 layers are views or sources inside them.

### The 10 biggest consolidations

1. **Radar**: `radar` + `hdradar` + `hk-rain` + `sg-rain` become one Radar row; HD Radar is the National 1 km source, Auto lays it over the world loop wherever it exists. (Satellite Rain and Rain Soon go to Extras, as Joe said.)
2. **Satellite**: `satellite` + `infrared` + `truecolor` + `nightlights` (+ the Americas / Pacific / Asia tabs) become one Satellite row: views Visible | Infrared | True color | Night lights; GOES-East, GOES-West, Himawari are regions that Auto picks by the middle of the map.
3. **Warnings**: `warnings` + `alerts` + `ca-alerts` + `uk-warnings` + `ie-warnings` + `nz-alerts` + `in-alerts` + `af-alerts` + `uk-floods` become one Warnings row (9 rows before); the national layers are sources in one menu.
4. **Earthquakes**: `quakes` (USGS | EMSC tabs) + `nz-quakes` + `au-quakes` + `uk-quakes` become one Earthquakes row; Auto uses the local agency when you zoom to its country.
5. **Fires**: `fire-detections` (VIIRS | GOES East | GOES West) + `fires` (VIIRS | MODIS) + `af-fires` + `au-fires` become one Fires row; `Fire Perimeters` and `Fire Weather` move to Extras.
6. **Air Quality**: `aq-stations` + `aq-sensors` + `sg-air` become one Air Quality row: official stations and citizen sensors are sources, Auto fills empty regions with sensors. Smoke (`smoke` + `aerosol`) is one Smoke & Dust row.
7. **Forecast fields (NOAA GFS)**: 17 rows: `wind` `gusts` `jet` `temp` `feels` `dewpoint` `humidity` `heat` `rain` `snowdepth` `snowlevel` `cape` `cloudcover` `visibility` `pressure` `thickness` become 5 rows: Wind, Temperature, Rain & Snow, Clouds, Pressure, each with views.
8. **Waves**: `waves` + `swell` + `waveperiod` become one Waves row with Height | Swell | Period; `Sea Surface` merges `sst` + `chlorophyll` + `seaice`.
9. **Floods and disasters**: `floodmap` + `glofas` ; `events` + `gdacs` become Floods (views Flood water | River forecast); Disasters (NASA events, GDACS as an ads:false source) in Extras.
10. **Roads, Sun & Moon, Propagation, Relief, Sky Events**: `traffic-cams` + `traffic`; `sunmoon` + `daynight`; `radio-iono` + `radio-duct`; four terrain layers; `launches` + `eclipses` + `meteors` become one row each, with views.

## 2. Product table (what each row is, how Auto picks)

`ads` column: the licence flag of the members. A view or source with `ads: false` is **hidden on every page whose ads flag is true** and **never picked by Auto there**; the page flag counts only what the page opens on and the rows of its own, exactly as the catalog does today for regional layers (`adUnsafe(page)` in `src/catalog.js` keeps listing what an ad system must hide).

| Product | List | Views | Sources (first is Auto) | Auto picks | ads |
|---|---|---|---|---|---|
| **Radar** | Live | - | Auto, World, National 1 km (regional), Hong Kong (regional) (ads:false), Singapore (regional) (ads:false) | National 1 km radar laid over the world loop where it exists (United States, Canada, Germany, Japan; shown at Now, the loop stays on the world picture); everywhere else the world composite: the national radars of Europe, Japan, Taiwan, the Philippines and Malaysia, and satellite-derived rain where no radar exists (60 S to 70 N). Satellite rain (IMERG) is never picked: it is 10 km and 6 hours late. | 2 true / 2 false (hk-rain, sg-rain) |
| **Satellite** | Live | Visible \| Infrared \| True color \| Night lights | Auto, Americas, Pacific, Asia and Australia; True color: Auto, VIIRS, MODIS Terra, MODIS Aqua | Picks the satellite whose view of the Earth is centered nearest to the middle of the map: GOES-East (75 W) for the Americas and the Atlantic, GOES-West (137 W) for the Pacific coast, Himawari (140 E) for Asia, Australia and the western Pacific. Europe and Africa are on the edge of GOES-East and Himawari (a Meteosat source would fix this; EUMETSAT needs a key). True color: VIIRS (the sharpest). | all true |
| **Warnings** | Live | - | Auto, United States (regional), Canada (regional), United Kingdom (regional) (ads:false), Ireland (regional), New Zealand (regional), India (regional) (ads:false), Africa, Asia, Pacific (regional) (ads:false), England floods (regional) | Every agency at once: the Earthdar warnings store (100+ weather services, MeteoAlarm for Europe) plus the US National Weather Service and Environment Canada read directly. On a page whose ads flag is true Auto serves only the feeds whose licence allows ads (the `adsOnly` switch warnings.js already has). | 5 true / 4 false (warnings, uk-warnings, in-alerts, af-alerts) |
| **Stations** | Live | - | - | Single source: every network merged (airport METARs, buoys, JMA, SMHI, GeoSphere, MeteoSwiss, IMGW, Buienradar, ECCC); the page opens on Temperature or Wind through its own Temp / Wind / Gusts / Pressure tabs. | all true |
| **Wind** | Forecast | Surface \| Gusts \| Jet stream | - | Single source (NOAA GFS). Views are the same model at different heights and strengths. | all true |
| **Temperature** | Forecast | Air \| Feels like \| Dew point \| Humidity \| Heat stress | - | Single source (NOAA GFS). Views are different ways to read the same air. | all true |
| **Rain & Snow** | Forecast | Rain \| Snow depth \| Snow level \| Thunderstorms | - | Single source (NOAA GFS). Radar shows rain now; this shows rain days ahead. | all true |
| **Clouds** | Forecast | Cloud cover \| Fog | - | Single source (NOAA GFS). Observed clouds from satellites stay in Extras. | all true |
| **Pressure** | Forecast | Sea level \| 500 hPa | - | Single source (NOAA GFS). | all true |
| **Rain Soon** | Extras | - | - | - | all true |
| **Satellite Rain** | Extras | - | - | - | all true |
| **Snow Cover** | Extras | - | - | - | all true |
| **Observed Clouds** | Extras | - | - | - | all true |
| **Earthquakes** | Live | - | Auto, USGS, EMSC, New Zealand (regional), Australia (regional), United Kingdom (regional) (ads:false) | USGS worldwide; the local agency when the view is on its country and zoomed in: GeoNet in New Zealand, Geoscience Australia in Australia; EMSC over Europe and the Mediterranean. The British Geological Survey is never picked (licence). | 3 true / 1 false (uk-quakes) |
| **Storm Tracks** | Live | - | - | Single source (NOAA IBTrACS). | all true |
| **Fires** | Live | - | Auto, VIIRS, GOES-East, GOES-West, MODIS, FIRMS 24 h (regional), Australia agencies (regional) (ads:false) | VIIRS hotspots of the last 24 hours (375 m, the sharpest) everywhere. GOES (every 10 minutes, Americas) and MODIS (daily) are chosen by hand; NASA FIRMS and the Australian agencies are regional. | 3 true / 1 false (au-fires) |
| **Fire Perimeters** | Extras | - | - | - | all true |
| **Fire Weather** | Extras | - | - | - | all true |
| **Disasters** | Extras | - | Auto, NASA events, UN and EU alerts (ads:false) | NASA open events (wildfires, volcanoes, storms, floods, dust, ice). GDACS (UN and EU orange and red alerts) is a source with ads:false: not offered on ad pages. | 1 true / 1 false (gdacs) |
| **Floods** | Daily | Flood water \| River forecast | - | Single source per view (VIIRS and MODIS flood water; GloFAS river forecast). | all true |
| **River Levels** | Extras | - | - | - | all true |
| **Drought** | Extras | - | - | - | all true |
| **Volcanoes** | Extras | - | Auto, New Zealand (regional) | NOAA eruptions plus USGS alert levels; GeoNet alert levels in New Zealand. | all true |
| **Tsunami** | Extras | - | - | - | all true |
| **Aurora** | Forecast | - | - | - | all true |
| **Sun & Moon** | Live | Times \| Day & night | - | Single source (computed in the browser). | all true |
| **Satellites** | Live | - | - | - | all true |
| **Stargazing** | Extras | - | - | - | all true |
| **Sky Events** | Extras | Launches (ads:false) \| Eclipses \| Meteors | - | Views, one source each (Launch Library 2 is ads:false: not offered on ad pages). | 2 true / 1 false (launches) |
| **Sea Surface** | Daily | Temperature \| Anomaly \| Plankton \| Sea ice | - | Single source per view (NASA GIBS: GHRSST MUR, VIIRS and MODIS). | all true |
| **Waves** | Forecast | Height \| Swell \| Period | - | Single source (NOAA WaveWatch III). | all true |
| **Surf Spots** | Extras | - | - | - | all true |
| **Tides** | Extras | - | Auto, Canada (regional) (ads:false) | NOAA CO-OPS (United States and territories); Canadian Hydrographic Service in Canada (ads:false, not offered on ad pages). | 1 true / 1 false (ca-tides) |
| **Buoys** | Extras | - | - | - | all true |
| **Air Quality** | Live | - | Auto, Official stations, Citizen sensors, Singapore (regional) (ads:false) | Official stations (AirNow, UK-AIR, Environment Canada) where five or more are in view; citizen sensors where there are fewer, so Europe and Asia are not empty. Singapore NEA never picked (ads:false). | 2 true / 1 false (sg-air) |
| **Smoke & Dust** | Daily | - | Auto, NOAA smoke, MODIS, OMI | NOAA smoke plumes (analyst-drawn, light / medium / heavy) in North America, MODIS aerosol everywhere else. | all true |
| **Nitrogen Dioxide** | Extras | - | - | TEMPO (hourly) over North America, TROPOMI (daily) elsewhere; both are sources inside the layer. | all true |
| **Propagation** | Forecast | HF \| VHF/UHF | - | Single source per view (NOAA SWPC for HF, NOAA GFS for ducting). | all true |
| **Radio Spots** | Live | - | - | - | all false |
| **Ground Stations** | Extras | - | - | - | all true |
| **Flights** | Live | - | - | - | all true |
| **Roads** | Live | Cameras (ads:false) \| Traffic (ads:false) | - | Cameras (the most places). Traffic is regional (Finland, the Netherlands, California, New South Wales). Both ads:false: the whole product is not offered on ad pages. | all false |
| **Airports** | Extras | - | - | - | all true |
| **Ships** | Extras | - | - | - | all true |
| **Trains** | Extras | - | - | - | all true |
| **EV Chargers** | Extras | - | - | - | all true |
| **Relief** | Daily (options) | 3D \| Shading \| Contours \| Height | - | Options, not views: switch any of them on together (the topographic map is Contours + Shading). | all true |
| **Plates** | Extras | - | - | - | all true |
| **Time Zones** | Extras | - | - | - | all true |
| **Land Cover** | Extras | - | - | - | all true |

Layer ids per product (the layer files stay):

- **Radar**: `radar` (Auto), `hdradar` (national), `hk-rain` (hk), `sg-rain` (sg)
- **Satellite**: `satellite` (view visible), `infrared` (view infrared), `truecolor` (view truecolor), `nightlights` (view night)
- **Warnings**: `warnings` (Auto), `alerts` (us), `ca-alerts` (ca), `uk-warnings` (uk), `ie-warnings` (ie), `nz-alerts` (nz), `in-alerts` (in), `af-alerts` (wmo), `uk-floods` (ukfloods)
- **Stations**: `stations`
- **Wind**: `wind` (view surface), `gusts` (view gusts), `jet` (view jet)
- **Temperature**: `temp` (view air), `feels` (view feels), `dewpoint` (view dew), `humidity` (view humidity), `heat` (view heat)
- **Rain & Snow**: `rain` (view rain), `snowdepth` (view snowdepth), `snowlevel` (view snowlevel), `cape` (view storms)
- **Clouds**: `cloudcover` (view cover), `visibility` (view fog)
- **Pressure**: `pressure` (view sea), `thickness` (view upper)
- **Rain Soon**: `nowcast`
- **Satellite Rain**: `satrain`
- **Snow Cover**: `snow`
- **Observed Clouds**: `clouds`
- **Earthquakes**: `quakes` (Auto), `nz-quakes` (geonet), `au-quakes` (ga), `uk-quakes` (bgs)
- **Storm Tracks**: `storms`
- **Fires**: `fire-detections` (Auto), `fires` (modis), `af-fires` (firms), `au-fires` (au)
- **Fire Perimeters**: `fire-perimeters`
- **Fire Weather**: `firewx`
- **Disasters**: `events` (Auto), `gdacs` (gdacs)
- **Floods**: `floodmap` (view water), `glofas` (view forecast)
- **River Levels**: `rivers`
- **Drought**: `drought`
- **Volcanoes**: `volcanoes` (Auto), `nz-volcano` (nz)
- **Tsunami**: `tsunami`
- **Aurora**: `aurora`
- **Sun & Moon**: `sunmoon` (view times), `daynight` (view daynight)
- **Satellites**: `satellites`
- **Stargazing**: `stargaze`
- **Sky Events**: `launches` (view launches), `eclipses` (view eclipses), `meteors` (view meteors)
- **Sea Surface**: `sst` (view temp), `chlorophyll` (view chlorophyll), `seaice` (view ice)
- **Waves**: `waves` (view height), `swell` (view swell), `waveperiod` (view period)
- **Surf Spots**: `surf`
- **Tides**: `tides` (Auto), `ca-tides` (chs)
- **Buoys**: `buoys`
- **Air Quality**: `aq-stations` (Auto), `aq-sensors` (citizen), `sg-air` (sg)
- **Smoke & Dust**: `smoke` (hms), `aerosol` (modis)
- **Nitrogen Dioxide**: `no2`
- **Propagation**: `radio-iono` (view hf), `radio-duct` (view vhf)
- **Radio Spots**: `radio-spots`
- **Ground Stations**: `radio-receivers`
- **Flights**: `flights`
- **Roads**: `traffic-cams` (view cams), `traffic` (view traffic)
- **Airports**: `airports`
- **Ships**: `ships`
- **Trains**: `trains`
- **EV Chargers**: `ev-chargers`
- **Relief**: `terrain3d` (view 3d), `hillshade` (view shade), `contours` (view contours), `elevation` (view height)
- **Plates**: `plates`
- **Time Zones**: `timezones`
- **Land Cover**: `landcover`
- **No row any more**: `forecast` (Point Forecast: already built in (a click on any weather map opens the place forecast); the no-op layer leaves the list for good)

## 3. Tooltips (one sentence each, shown on hover or long press; no visible explainer text)

| Row | Tooltip |
|---|---|
| **Radar** | Rain and snow now, with the last 2 hours and the next 30 minutes |
| Radar > Auto (source) | The sharpest radar there is for the place you are looking at |
| Radar > World (source) | One picture for the whole world, with a 2-hour loop and a 30-minute forecast |
| Radar > National 1 km (source) | Sharpest radar of the United States, Canada, Germany and Japan; latest picture only |
| Radar > Hong Kong (source) | Hong Kong Observatory rain forecast for the next 2 hours on a 1 km grid |
| Radar > Singapore (source) | Singapore rain gauges and the 2-hour forecast by area |
| **Satellite** | Live pictures of the clouds from space |
| Satellite > Visible (view) | Clouds as the eye sees them, live, with a 2-hour loop |
| Satellite > Infrared (view) | Cloud-top temperature day and night: the coldest tops are the strongest storms |
| Satellite > True color (view) | The whole Earth in natural color, one sharp picture per day |
| Satellite > Night lights (view) | City lights at night, one picture per day |
| Satellite > Auto (source) | The satellite that sees the middle of the map best |
| Satellite > Americas (source) | GOES-East: North and South America and the Atlantic, every 10 minutes |
| Satellite > Pacific (source) | GOES-West: the Pacific, Alaska and the US west coast, every 10 minutes |
| Satellite > Asia and Australia (source) | Himawari: East Asia, Australia and the western Pacific, every 10 minutes |
| Satellite > True color > Auto (source) | The sharpest daily picture |
| Satellite > True color > VIIRS (source) | NOAA-20 satellite, the sharpest daily picture |
| Satellite > True color > MODIS Terra (source) | Morning pass of the Terra satellite |
| Satellite > True color > MODIS Aqua (source) | Afternoon pass of the Aqua satellite |
| **Warnings** | Official weather warnings from the national weather services |
| Warnings > Auto (source) | Every national weather service that publishes warnings, on one map |
| Warnings > United States (source) | National Weather Service warnings and watches, drawn as filled areas |
| Warnings > Canada (source) | Environment Canada warnings, advisories and statements |
| Warnings > United Kingdom (source) | Met Office warnings, one circle per warning region |
| Warnings > Ireland (source) | Met Eireann warnings, shown unaltered at the counties they cover |
| Warnings > New Zealand (source) | MetService weather warnings and watches |
| Warnings > India (source) | NDMA weather and disaster alerts, with IMD and state agencies |
| Warnings > Africa, Asia, Pacific (source) | Alerts of the national services of Africa, South Asia and the Pacific (WMO Alert Hub) |
| Warnings > England floods (source) | Environment Agency flood alerts and warnings for England |
| **Stations** | What weather stations measure right now: temperature, wind, pressure |
| **Wind** | Wind forecast as moving particles, next days |
| Wind > Surface (view) | Wind speed and direction near the ground |
| Wind > Gusts (view) | The strongest puffs: what a gale feels like |
| Wind > Jet stream (view) | Winds 10 km up (250 hPa), where planes fly |
| **Temperature** | Temperature forecast, next days |
| Temperature > Air (view) | Air temperature 2 m above the ground |
| Temperature > Feels like (view) | Wind chill when cold, heat index when hot |
| Temperature > Dew point (view) | How muggy it is: the higher, the stickier (wet bulb inside) |
| Temperature > Humidity (view) | Relative humidity of the air |
| Temperature > Heat stress (view) | WBGT in the sun: when heat becomes dangerous to work or play in |
| **Rain & Snow** | Rain and snow forecast, next days (not the radar) |
| Rain & Snow > Rain (view) | Rain, snow or mixed: hourly rate and 3-hour totals |
| Rain & Snow > Snow depth (view) | How deep the snow will lie |
| Rain & Snow > Snow level (view) | The height where falling snow turns to rain (freezing level) |
| Rain & Snow > Thunderstorms (view) | Where storms can build: convective energy (CAPE) and thunder risk |
| **Clouds** | Cloud forecast, next days |
| Clouds > Cloud cover (view) | How much of the sky is covered |
| Clouds > Fog (view) | Visibility, fog risk and cloud base height |
| **Pressure** | Highs, lows and isobars, next days |
| Pressure > Sea level (view) | Isobars, highs and lows at sea level |
| Pressure > 500 hPa (view) | Upper-air height and 1000-500 hPa thickness: where rain turns to snow |
| **Rain Soon** | Will it rain in the next 2 hours? Click a spot for minute-by-minute |
| **Satellite Rain** | Satellite rain rate over the whole world, where there is no radar (10 km, 6 hours late) |
| **Snow Cover** | Where snow lies on the ground, seen by satellite, daily |
| **Observed Clouds** | Cloud the satellites measured, not forecast |
| **Earthquakes** | Earthquakes of the last hour, day, week or month |
| Earthquakes > Auto (source) | The agency with the best record for the place you are looking at |
| Earthquakes > USGS (source) | US Geological Survey: the whole world, complete down to about M4.5 |
| Earthquakes > EMSC (source) | Euro-Mediterranean center: best for Europe and the Mediterranean |
| Earthquakes > New Zealand (source) | GeoNet: every felt quake in New Zealand, with felt intensity |
| Earthquakes > Australia (source) | Geoscience Australia: quakes of the last 7 days in and around Australia |
| Earthquakes > United Kingdom (source) | British Geological Survey: the small quakes of the British Isles |
| **Storm Tracks** | Hurricanes, typhoons and cyclones with their tracks and category |
| **Fires** | Where satellites see fires burning |
| Fires > Auto (source) | The sharpest fire picture worldwide |
| Fires > VIIRS (source) | Hotspots of the last 24 hours at 375 m, worldwide |
| Fires > GOES-East (source) | Fire picture every 10 minutes over the Americas and the Atlantic |
| Fires > GOES-West (source) | Fire picture every 10 minutes over the Pacific and the US west coast |
| Fires > MODIS (source) | Daily hotspots from the older MODIS satellites, 1 km |
| Fires > FIRMS 24 h (source) | NASA FIRMS detail for Africa, South Asia, Oceania and the Caribbean |
| Fires > Australia agencies (source) | Reported bushfires and emergency warnings of the Australian states |
| **Fire Perimeters** | Outlines of the wildfires burning now: United States, Canada, Europe |
| **Fire Weather** | Where hot, dry, windy weather makes fires spread (forecast) |
| **Disasters** | Natural disasters happening now, from NASA and the UN |
| Disasters > Auto (source) | Every open natural event NASA tracks |
| Disasters > NASA events (source) | Wildfires, volcanoes, storms, floods, dust and ice, as NASA lists them |
| Disasters > UN and EU alerts (source) | GDACS orange and red alerts of the last 2 weeks: the serious ones |
| **Floods** | Where water has flooded, and where rivers are forecast to |
| Floods > Flood water (view) | Flood water seen by satellites in the last 3 days (clouds hide it) |
| Floods > River forecast (view) | GloFAS river flood alerts for the coming days, worldwide |
| **River Levels** | Live river gauges colored by flood stage, with a 48-hour graph |
| **Drought** | US Drought Monitor, updated every Thursday |
| **Volcanoes** | Eruptions of the last 100 years and alert levels |
| Volcanoes > Auto (source) | Eruptions worldwide and US alert levels |
| Volcanoes > New Zealand (source) | GeoNet volcanic alert levels of New Zealand |
| **Tsunami** | Current tsunami bulletins, DART buoys and past tsunamis |
| **Aurora** | Where the northern and southern lights can be seen in the next hour |
| **Sun & Moon** | Sunrise, sunset and moon times for any place; where it is day right now |
| Sun & Moon > Times (view) | Click a place for sunrise, sunset, golden hour and the moon |
| Sun & Moon > Day & night (view) | Where it is dark right now and where the Sun is overhead |
| **Satellites** | The ISS and thousands of satellites, live |
| **Stargazing** | Where the sky is clearest tonight: cloud, moisture, Moon |
| **Sky Events** | Rocket launches, solar eclipses and meteor showers |
| Sky Events > Launches (view) | Upcoming rocket launches with a live countdown |
| Sky Events > Eclipses (view) | Paths of the next total and annular solar eclipses |
| Sky Events > Meteors (view) | Next meteor showers: peak night, rate and where to look |
| **Sea Surface** | The sea seen from space: temperature, plankton, ice |
| Sea Surface > Temperature (view) | Sea surface temperature at 1 km, every day |
| Sea Surface > Anomaly (view) | Warm and cold water against normal: El Nino, marine heatwaves |
| Sea Surface > Plankton (view) | Chlorophyll: where plankton blooms and the sea is productive |
| Sea Surface > Sea ice (view) | Sea ice concentration and extent at both poles |
| **Waves** | Wave and swell forecast, next days |
| Waves > Height (view) | Significant wave height and direction |
| Waves > Swell (view) | The three swell trains and the local wind waves, each with height, period and direction |
| Waves > Period (view) | Seconds between waves: long periods mean powerful swell |
| **Surf Spots** | Surf spots with swell, wind and tide for each |
| **Tides** | Tide times and curves at thousands of stations |
| Tides > Auto (source) | Tide stations of the United States and its territories |
| Tides > Canada (source) | Canadian Hydrographic Service tide stations |
| **Buoys** | Live waves, wind and water temperature from ocean buoys |
| **Air Quality** | How clean the air is where you are |
| Air Quality > Auto (source) | Official stations where they exist, citizen sensors where they do not |
| Air Quality > Official stations (source) | Government monitors: checked, accurate, but few outside the US, Canada and UK |
| Air Quality > Citizen sensors (source) | Thousands of low-cost sensors, mostly in Europe: dense, but not validated |
| Air Quality > Singapore (source) | National Environment Agency PSI and PM2.5 by region |
| **Smoke & Dust** | Wildfire smoke, desert dust and haze |
| Smoke & Dust > Auto (source) | Smoke plumes in North America, satellite haze elsewhere |
| Smoke & Dust > NOAA smoke (source) | Plumes drawn by NOAA analysts: light, medium, heavy (North America) |
| Smoke & Dust > MODIS (source) | All haze, smoke and dust from space, daily, worldwide |
| Smoke & Dust > OMI (source) | Only the absorbing kinds, smoke and dust: clearer plumes |
| **Nitrogen Dioxide** | Traffic and industry pollution seen from space |
| **Propagation** | Where radio signals can travel today |
| Propagation > HF (view) | Shortwave: maximum usable frequency, electron content, flare absorption |
| Propagation > VHF/UHF (view) | Tropospheric ducting: where FM and TV reach beyond the horizon |
| **Radio Spots** | Amateur radio signals heard in the last hour |
| **Ground Stations** | Satellite ground stations that are online now |
| **Flights** | Aircraft in the air right now |
| **Roads** | Live road cameras and traffic |
| Roads > Cameras (view) | Live pictures from road-agency cameras |
| Roads > Traffic (view) | Road speeds and incidents where agencies publish them |
| **Airports** | Airports colored by flying conditions (VFR, IFR) |
| **Ships** | Live ships on the Baltic Sea and around Finland |
| **Trains** | Live trains in Finland and Norway |
| **EV Chargers** | Electric car charging stations |
| **Relief** | The shape of the land: 3D, shading, contour lines, height colors |
| Relief > 3D (view) | Tilt the map to see mountains in relief |
| Relief > Shading (view) | Shaded relief that shows ridges and valleys |
| Relief > Contours (view) | Lines of equal height with labels |
| Relief > Height (view) | Height above sea level in color; click for a number |
| **Plates** | Tectonic plates and how their edges move |
| **Time Zones** | Time zones with a live clock for each |
| **Land Cover** | Forest, crops, grass, cities at 10 m |
| Extras (row) | Layers that are not part of the standard set, in one place |
| Source (cell) | Where this picture comes from; Auto picks the best one for you |

## 4. All 111 map pages

Columns: **Standard** = rows in the main list (a bracket = the view or source the page opens on, when it is not the first); **Auto here** = what Auto picks on this page; **Also selectable** = views and sources inside those rows (a menu or tabs, not rows); **Extras** = rows in the collapsed section; **Folded in** = old layer tabs that are now a view or source (no row of their own); **Ads** = the catalog flag now > after the change (same logic: layers the page opens on plus its own non-regional rows; views and sources with `ads:false` hidden on ad pages).

### Radar (18 pages; rows before 3.0 avg > standard 1.8 + Extras 1.3)

| Page | Standard | Auto here | Also selectable | Extras | Folded in / retired | Ads |
|---|---|---|---|---|---|---|
| `us-weather-radar` | Radar, Warnings | NOAA MRMS 1 km at Now over the world loop; all agencies | Radar sources: World, National 1 km (+2 elsewhere); Warnings sources: United States, Canada (+6 elsewhere) | Rain Soon | HD Radar > Radar source National 1 km; US Alerts > Warnings source United States; Point Forecast > built in (retired) | yes |
| `canada-weather-radar` | Radar, Warnings | ECCC 1 km at Now over the world loop; all agencies | Radar sources: World, National 1 km (+2 elsewhere); Warnings sources: United States, Canada (+6 elsewhere) | Rain Soon | HD Radar > Radar source National 1 km; Canada Alerts > Warnings source Canada; Point Forecast > built in (retired) | yes |
| `mexico-weather-radar` | Radar, Storm Tracks | world composite = satellite rain estimate (no open national radar) | Radar sources: World, National 1 km (+2 elsewhere) | Rain Soon, Satellite Rain | Point Forecast > built in (retired) | yes |
| `brazil-weather-radar` | Radar, Satellite | world composite = satellite rain estimate (no open national radar); nearest of GOES-East / GOES-West / Himawari | Radar sources: World (+3 elsewhere); Satellite views: Visible, Infrared, True color, Night lights | Rain Soon, Satellite Rain | Satellite > Satellite view Visible; Point Forecast > built in (retired) | yes |
| `uk-weather-radar` | Radar, Warnings | world composite (UK ground radar inside it); all agencies | Radar sources: World (+3 elsewhere); Warnings sources: United Kingdom, Ireland, England floods (+5 elsewhere) | Rain Soon | UK Warnings > Warnings source United Kingdom; Ireland Warnings > Warnings source Ireland; UK Floods > Warnings source England floods; Point Forecast > built in (retired) | yes |
| `ireland-weather-radar` | Radar, Warnings | world composite (Ireland ground radar inside it); all agencies | Radar sources: World (+3 elsewhere); Warnings sources: United Kingdom, Ireland, England floods (+5 elsewhere) | Rain Soon | Ireland Warnings > Warnings source Ireland; UK Warnings > Warnings source United Kingdom; Point Forecast > built in (retired) | yes |
| `europe-weather-radar` | Radar, Warnings | world composite (EUMETNET OPERA); 1 km DWD inside Germany; all agencies | Radar sources: World, National 1 km (+2 elsewhere); Warnings sources: none here (+8 elsewhere) | Rain Soon | HD Radar > Radar source National 1 km; UK Warnings > Warnings source United Kingdom; Ireland Warnings > Warnings source Ireland; Point Forecast > built in (retired) | yes |
| `germany-weather-radar` | Radar | DWD 1 km at Now over the world loop | Radar sources: World, National 1 km (+2 elsewhere) | Rain Soon | HD Radar > Radar source National 1 km; Point Forecast > built in (retired) | yes |
| `france-weather-radar` | Radar | world composite (France ground radar inside it) | Radar sources: World, National 1 km (+2 elsewhere) | Rain Soon | HD Radar > Radar source National 1 km; Point Forecast > built in (retired) | yes |
| `italy-weather-radar` | Radar | world composite (Italy ground radar inside it) | Radar sources: World, National 1 km (+2 elsewhere) | Rain Soon, Satellite Rain | Point Forecast > built in (retired) | yes |
| `spain-weather-radar` | Radar | world composite (Spain ground radar inside it) | Radar sources: World (+3 elsewhere) | Rain Soon, Satellite Rain | Point Forecast > built in (retired) | yes |
| `netherlands-weather-radar` | Radar | world composite (Netherlands ground radar inside it) | Radar sources: World, National 1 km (+2 elsewhere) | Rain Soon | Point Forecast > built in (retired) | yes |
| `japan-weather-radar` | Radar, Storm Tracks | JMA 1 km at Now over the world loop | Radar sources: World, National 1 km (+2 elsewhere) | Rain Soon | HD Radar > Radar source National 1 km; Point Forecast > built in (retired) | yes |
| `taiwan-weather-radar` | Radar, Storm Tracks | world composite (Taiwan ground radar inside it) | Radar sources: World, National 1 km, Hong Kong (+1 elsewhere) | Rain Soon | Point Forecast > built in (retired) | yes |
| `philippines-weather-radar` | Radar, Storm Tracks | world composite (Philippines ground radar inside it) | Radar sources: World, National 1 km (+2 elsewhere) | Rain Soon | Point Forecast > built in (retired) | yes |
| `malaysia-weather-radar` | Radar | world composite (Malaysia ground radar inside it) | Radar sources: World, Singapore (+2 elsewhere) | Rain Soon | Singapore Rain > Radar source Singapore; Point Forecast > built in (retired) | yes |
| `australia-weather-radar` | Radar, Fires, Earthquakes | world composite = satellite rain estimate (no open national radar); VIIRS 24 h; USGS (EMSC Europe, GeoNet NZ, GA Australia) | Radar sources: World (+3 elsewhere); Fires sources: VIIRS, GOES-East, GOES-West, MODIS, FIRMS 24 h, Australia agencies; Earthquakes sources: USGS, EMSC, Australia (+2 elsewhere) | Rain Soon, Satellite Rain | Australia Fires > Fires source Australia agencies; Australia Quakes > Earthquakes source Australia; Point Forecast > built in (retired) | yes |
| `india-weather-radar` | Radar, Warnings, Storm Tracks | world composite = satellite rain estimate (no open national radar); all agencies | Radar sources: World (+3 elsewhere); Warnings sources: India, Africa, Asia, Pacific (+6 elsewhere) | Rain Soon, Satellite Rain | India Alerts > Warnings source India; Point Forecast > built in (retired) | yes |

### Weather (25 pages; rows before 3.5 avg > standard 1.9 + Extras 0.4)

| Page | Standard | Auto here | Also selectable | Extras | Folded in / retired | Ads |
|---|---|---|---|---|---|---|
| `radar` | Radar | NOAA/ECCC/DWD/JMA 1 km where covered, else world composite | Radar sources: World, National 1 km (+2 elsewhere) | Rain Soon, Satellite Rain | HD Radar > Radar source National 1 km; Hong Kong Rain > Radar source Hong Kong; Singapore Rain > Radar source Singapore; Point Forecast > built in (retired) | yes |
| `hd-radar` | Radar [National 1 km] | - | Radar sources: World (+2 elsewhere) | Rain Soon | Point Forecast > built in (retired) | yes |
| `rain-next-2-hours` | Rain Soon, Radar | NOAA/ECCC/DWD/JMA 1 km where covered, else world composite | Radar sources: World, National 1 km (+2 elsewhere) | - | HD Radar > Radar source National 1 km | yes |
| `satellite` | Satellite | nearest of GOES-East / GOES-West / Himawari | Satellite views: Visible, Infrared, True color, Night lights | Observed Clouds, Satellite Rain | Infrared > Satellite view Infrared | yes |
| `infrared-satellite` | Satellite [Infrared] | - | Satellite views: Visible, True color, Night lights | Observed Clouds | Satellite > Satellite view Visible | yes |
| `wind` | Wind, Pressure | - | Wind views: Surface, Gusts, Jet stream; Pressure views: Sea level, 500 hPa | - | Gusts > Wind view Gusts; Jet Stream > Wind view Jet stream; Pressure > Pressure view Sea level | yes |
| `temperature` | Temperature | - | Temperature views: Air, Feels like, Dew point, Humidity, Heat stress | - | Feels Like > Temperature view Feels like; Dew Point > Temperature view Dew point; Humidity > Temperature view Humidity; Heat Stress > Temperature view Heat stress | yes |
| `rain-forecast` | Rain & Snow | - | Rain & Snow views: Rain, Snow depth, Snow level, Thunderstorms | Satellite Rain, Snow Cover | Snow Depth > Rain & Snow view Snow depth | yes |
| `snow` | Snow Cover, Rain & Snow | - | Rain & Snow views: Rain, Snow depth, Snow level, Thunderstorms | - | Snow Depth > Rain & Snow view Snow depth; Snow Level > Rain & Snow view Snow level; Rain & Snow > Rain & Snow view Rain | yes |
| `clouds` | Clouds, Satellite | nearest of GOES-East / GOES-West / Himawari | Clouds views: Cloud cover, Fog; Satellite views: Visible, Infrared, True color, Night lights | Observed Clouds | Satellite > Satellite view Visible; Infrared > Satellite view Infrared | yes |
| `pressure` | Pressure, Wind | - | Pressure views: Sea level, 500 hPa; Wind views: Surface, Gusts, Jet stream | - | Wind > Wind view Surface; Thickness > Pressure view 500 hPa | yes |
| `humidity` | Temperature [Humidity] | - | Temperature views: Air, Feels like, Dew point, Heat stress | - | Dew Point > Temperature view Dew point; Feels Like > Temperature view Feels like | yes |
| `fog-visibility` | Clouds [Fog], Temperature | - | Clouds views: Cloud cover; Temperature views: Air, Feels like, Dew point, Humidity, Heat stress | - | Cloud Forecast > Clouds view Cloud cover; Humidity > Temperature view Humidity | yes |
| `thunderstorm-risk` | Rain & Snow [Thunderstorms], Wind | - | Rain & Snow views: Rain, Snow depth, Snow level; Wind views: Surface, Gusts, Jet stream | - | Rain & Snow > Rain & Snow view Rain; Jet Stream > Wind view Jet stream | yes |
| `feels-like` | Temperature [Feels like], Wind | - | Temperature views: Air, Dew point, Humidity, Heat stress; Wind views: Surface, Gusts, Jet stream | - | Temperature > Temperature view Air; Wind > Wind view Surface; Humidity > Temperature view Humidity | yes |
| `jet-stream` | Wind [Jet stream], Pressure | - | Wind views: Surface, Gusts; Pressure views: Sea level, 500 hPa | - | Wind > Wind view Surface; Pressure > Pressure view Sea level; Thickness > Pressure view 500 hPa | yes |
| `snow-level` | Rain & Snow [Snow level], Pressure, Temperature | - | Rain & Snow views: Rain, Snow depth, Thunderstorms; Pressure views: Sea level, 500 hPa; Temperature views: Air, Feels like, Dew point, Humidity, Heat stress | - | Snow Depth > Rain & Snow view Snow depth; Thickness > Pressure view 500 hPa; Temperature > Temperature view Air | yes |
| `wind-gusts` | Wind [Gusts], Pressure | - | Wind views: Surface, Jet stream; Pressure views: Sea level, 500 hPa | - | Wind > Wind view Surface; Pressure > Pressure view Sea level | yes |
| `weather-forecast` | Temperature, Rain & Snow, Wind | - | Temperature views: Air, Feels like, Dew point, Humidity, Heat stress; Rain & Snow views: Rain, Snow depth, Snow level, Thunderstorms; Wind views: Surface, Gusts, Jet stream | - | Temperature > Temperature view Air; Rain & Snow > Rain & Snow view Rain; Wind > Wind view Surface | yes |
| `upper-air` | Pressure [500 hPa], Wind | - | Pressure views: Sea level; Wind views: Surface, Gusts, Jet stream | - | Jet Stream > Wind view Jet stream; Pressure > Pressure view Sea level | yes |
| `hong-kong-weather` | Radar [Hong Kong] | - | Radar sources: World (+2 elsewhere) | - | - | no |
| `singapore-weather` | Radar [Singapore], Air Quality | official stations, else citizen sensors | Radar sources: World (+2 elsewhere); Air Quality sources: Official stations, Citizen sensors | - | Singapore Air > Air Quality source Singapore | no |
| `weather-stations` | Stations, Temperature, Wind, Pressure | - | Temperature views: Air, Feels like, Dew point, Humidity, Heat stress; Wind views: Surface, Gusts, Jet stream; Pressure views: Sea level, 500 hPa | River Levels | Temperature > Temperature view Air; Wind > Wind view Surface; Pressure > Pressure view Sea level | yes |
| `temperature-now` | Stations [Temperature], Temperature | - | Temperature views: Air, Feels like, Dew point, Humidity, Heat stress | - | Temperature > Temperature view Air; Feels Like > Temperature view Feels like; Humidity > Temperature view Humidity | yes |
| `wind-now` | Stations [Wind], Wind, Pressure | - | Wind views: Surface, Gusts, Jet stream; Pressure views: Sea level, 500 hPa | - | Wind > Wind view Surface; Gusts > Wind view Gusts; Pressure > Pressure view Sea level | yes |

### Hazards (26 pages; rows before 3.0 avg > standard 2.4 + Extras 0.5)

| Page | Standard | Auto here | Also selectable | Extras | Folded in / retired | Ads |
|---|---|---|---|---|---|---|
| `earthquakes` | Earthquakes | USGS (EMSC Europe, GeoNet NZ, GA Australia) | Earthquakes sources: USGS, EMSC (+3 elsewhere) | - | Australia Quakes > Earthquakes source Australia; New Zealand Quakes > Earthquakes source New Zealand; UK Quakes > Earthquakes source United Kingdom | yes |
| `hurricanes` | Storm Tracks, Wind, Satellite | nearest of GOES-East / GOES-West / Himawari | Wind views: Surface, Gusts, Jet stream; Satellite views: Visible, Infrared, True color, Night lights; Disasters sources: NASA events, UN and EU alerts | Disasters | Disaster Alerts > Disasters source UN and EU alerts; Wind > Wind view Surface; Satellite > Satellite view Visible | no > YES |
| `wildfires` | Fires, Smoke & Dust | VIIRS 24 h; NOAA plumes N. America, MODIS elsewhere | Fires sources: VIIRS, GOES-East, GOES-West, MODIS, FIRMS 24 h (+1 elsewhere); Smoke & Dust sources: NOAA smoke, MODIS, OMI | Fire Perimeters, Fire Weather | Wildfire Smoke > Smoke & Dust source NOAA smoke; Fires Worldwide > Fires source MODIS; Fires 24 h > Fires source FIRMS 24 h; Australia Fires > Fires source Australia agencies; Smoke & Dust > Smoke & Dust source MODIS | yes |
| `volcanoes` | Volcanoes, Earthquakes | NOAA + USGS; USGS (EMSC Europe, GeoNet NZ, GA Australia) | Volcanoes sources: none here (+1 elsewhere); Earthquakes sources: USGS, EMSC (+3 elsewhere); Disasters sources: NASA events, UN and EU alerts | Disasters | New Zealand Volcanoes > Volcanoes source New Zealand | yes |
| `natural-events` | Disasters, Storm Tracks, Fires | NASA events; VIIRS 24 h | Disasters sources: NASA events, UN and EU alerts; Fires sources: VIIRS, GOES-East, GOES-West, MODIS, FIRMS 24 h (+1 elsewhere) | - | Disaster Alerts > Disasters source UN and EU alerts; Fires Worldwide > Fires source MODIS | no > YES |
| `disaster-alerts` | Disasters [UN and EU alerts], Earthquakes, Storm Tracks, Warnings | USGS (EMSC Europe, GeoNet NZ, GA Australia); all agencies | Disasters sources: NASA events; Earthquakes sources: USGS, EMSC (+3 elsewhere); Warnings sources: Africa, Asia, Pacific (+7 elsewhere) | - | - | no |
| `weather-alerts` | Warnings [United States] | - | Warnings sources: Canada (+6 elsewhere) | - | Canada Alerts > Warnings source Canada; UK Warnings > Warnings source United Kingdom; Ireland Warnings > Warnings source Ireland; New Zealand Warnings > Warnings source New Zealand; India Alerts > Warnings source India; Official Alerts > Warnings source Africa, Asia, Pacific | yes |
| `floods` | Floods, Warnings | all agencies | Floods views: Flood water, River forecast; Warnings sources: Africa, Asia, Pacific (+7 elsewhere); Disasters sources: NASA events, UN and EU alerts | Disasters | River Floods > Floods view River forecast; UK Floods > Warnings source England floods; Disaster Alerts > Disasters source UN and EU alerts | no > YES |
| `heat-stress` | Temperature [Heat stress] | - | Temperature views: Air, Feels like, Dew point, Humidity | - | Temperature > Temperature view Air; Feels Like > Temperature view Feels like; Humidity > Temperature view Humidity | yes |
| `fire-weather` | Fire Weather, Fires, Wind, Temperature | VIIRS 24 h | Fires sources: VIIRS, GOES-East, GOES-West, MODIS (+2 elsewhere); Wind views: Surface, Gusts, Jet stream; Temperature views: Air, Feels like, Dew point, Humidity, Heat stress | - | Fires Worldwide > Fires source MODIS; Wind > Wind view Surface; Humidity > Temperature view Humidity | yes |
| `uk-weather-warnings` | Warnings [United Kingdom], Earthquakes | USGS (EMSC Europe, GeoNet NZ, GA Australia) | Warnings sources: Ireland, England floods (+5 elsewhere); Earthquakes sources: USGS, EMSC (+2 elsewhere) | - | Ireland Warnings > Warnings source Ireland; UK Floods > Warnings source England floods; UK Quakes > Earthquakes source United Kingdom | no |
| `canada-weather-alerts` | Warnings [Canada], Radar | NOAA/ECCC/DWD/JMA 1 km where covered, else world composite | Warnings sources: United States (+6 elsewhere); Radar sources: World, National 1 km (+2 elsewhere) | - | HD Radar > Radar source National 1 km | yes |
| `australia-bushfires` | Fires [Australia agencies], Earthquakes | USGS (EMSC Europe, GeoNet NZ, GA Australia) | Fires sources: VIIRS, GOES-East, GOES-West, MODIS, FIRMS 24 h; Earthquakes sources: USGS, EMSC, Australia (+2 elsewhere) | - | Australia Quakes > Earthquakes source Australia; Fires 24 h > Fires source FIRMS 24 h | no |
| `new-zealand-hazards` | Earthquakes [New Zealand], Warnings | all agencies | Earthquakes sources: USGS, EMSC (+2 elsewhere); Warnings sources: Africa, Asia, Pacific (+6 elsewhere) | Volcanoes | New Zealand Volcanoes > Volcanoes source New Zealand; New Zealand Warnings > Warnings source New Zealand | yes |
| `india-weather-alerts` | Warnings [India], Floods | - | Warnings sources: Africa, Asia, Pacific (+6 elsewhere); Floods views: Flood water, River forecast | - | River Floods > Floods view River forecast; Official Alerts > Warnings source Africa, Asia, Pacific | no |
| `fire-perimeters` | Fire Perimeters, Fires, Smoke & Dust | VIIRS 24 h; NOAA plumes N. America, MODIS elsewhere | Fires sources: VIIRS, GOES-East, GOES-West, MODIS (+2 elsewhere); Smoke & Dust sources: NOAA smoke, MODIS, OMI | - | Wildfire Smoke > Smoke & Dust source NOAA smoke; Fires Worldwide > Fires source MODIS; Australia Fires > Fires source Australia agencies; Fires 24 h > Fires source FIRMS 24 h | yes |
| `river-levels` | River Levels, Floods, Warnings | all agencies | Floods views: Flood water, River forecast; Warnings sources: none here (+8 elsewhere) | - | River Floods > Floods view River forecast; UK Floods > Warnings source England floods; US Alerts > Warnings source United States | yes |
| `us-drought-monitor` | Drought, Warnings, Rain & Snow, Temperature | all agencies | Warnings sources: United States, Canada (+6 elsewhere); Rain & Snow views: Rain, Snow depth, Snow level, Thunderstorms; Temperature views: Air, Feels like, Dew point, Humidity, Heat stress | Fire Weather | US Alerts > Warnings source United States; Rain & Snow > Rain & Snow view Rain; Heat Stress > Temperature view Heat stress | yes |
| `tsunami-alerts` | Tsunami, Earthquakes | USGS (EMSC Europe, GeoNet NZ, GA Australia) | Earthquakes sources: USGS, EMSC (+3 elsewhere); Disasters sources: NASA events, UN and EU alerts | Disasters | - | yes |
| `weather-warnings` | Warnings | all agencies | Warnings sources: Africa, Asia, Pacific (+7 elsewhere); Disasters sources: NASA events, UN and EU alerts | Disasters | US Alerts > Warnings source United States; Canada Alerts > Warnings source Canada; UK Warnings > Warnings source United Kingdom; Ireland Warnings > Warnings source Ireland; New Zealand Warnings > Warnings source New Zealand; India Alerts > Warnings source India; Official Alerts > Warnings source Africa, Asia, Pacific; Disaster Alerts > Disasters source UN and EU alerts | no |
| `europe-weather-warnings` | Warnings | all agencies | Warnings sources: none here (+8 elsewhere); Disasters sources: NASA events, UN and EU alerts | Disasters | UK Warnings > Warnings source United Kingdom; Ireland Warnings > Warnings source Ireland; UK Floods > Warnings source England floods; Disaster Alerts > Disasters source UN and EU alerts | no |
| `africa-weather-warnings` | Warnings, Floods, Fires | all agencies; VIIRS 24 h | Warnings sources: Africa, Asia, Pacific (+7 elsewhere); Floods views: Flood water, River forecast; Fires sources: VIIRS, GOES-East, GOES-West, MODIS, FIRMS 24 h (+1 elsewhere); Disasters sources: NASA events, UN and EU alerts | Disasters | Official Alerts > Warnings source Africa, Asia, Pacific; River Floods > Floods view River forecast; Fires 24 h > Fires source FIRMS 24 h; Disaster Alerts > Disasters source UN and EU alerts | no |
| `asia-weather-warnings` | Warnings, Storm Tracks, Floods | all agencies | Warnings sources: India, Africa, Asia, Pacific (+6 elsewhere); Floods views: Flood water, River forecast; Disasters sources: NASA events, UN and EU alerts | Disasters | India Alerts > Warnings source India; Disaster Alerts > Disasters source UN and EU alerts; River Floods > Floods view River forecast | no |
| `latin-america-weather-warnings` | Warnings, Storm Tracks, Floods | all agencies | Warnings sources: none here (+8 elsewhere); Floods views: Flood water, River forecast; Disasters sources: NASA events, UN and EU alerts | Disasters | Disaster Alerts > Disasters source UN and EU alerts; River Floods > Floods view River forecast | no |
| `oceania-weather-warnings` | Warnings, Fires, Storm Tracks | all agencies; VIIRS 24 h | Warnings sources: Africa, Asia, Pacific (+7 elsewhere); Fires sources: VIIRS, GOES-East, GOES-West, MODIS, FIRMS 24 h, Australia agencies; Disasters sources: NASA events, UN and EU alerts | Disasters | New Zealand Warnings > Warnings source New Zealand; Australia Fires > Fires source Australia agencies; Disaster Alerts > Disasters source UN and EU alerts | no |
| `north-america-weather-warnings` | Warnings, Storm Tracks, Radar | all agencies; NOAA/ECCC/DWD/JMA 1 km where covered, else world composite | Warnings sources: United States, Canada (+6 elsewhere); Radar sources: World, National 1 km (+2 elsewhere) | - | US Alerts > Warnings source United States; Canada Alerts > Warnings source Canada; HD Radar > Radar source National 1 km | no |

### Space (9 pages; rows before 2.8 avg > standard 2.2 + Extras 0.2)

| Page | Standard | Auto here | Also selectable | Extras | Folded in / retired | Ads |
|---|---|---|---|---|---|---|
| `satellites` | Satellites | - | - | - | - | yes |
| `iss-tracker` | Satellites, Sun & Moon | - | Sun & Moon views: Times, Day & night | - | Day & Night > Sun & Moon view Day & night | yes |
| `aurora` | Aurora, Sun & Moon, Clouds | - | Sun & Moon views: Times, Day & night; Clouds views: Cloud cover, Fog | - | Day & Night > Sun & Moon view Day & night; Cloud Forecast > Clouds view Cloud cover | yes |
| `day-night` | Sun & Moon [Day & night], Satellite | nearest of GOES-East / GOES-West / Himawari | Sun & Moon views: Times; Satellite views: Visible, Infrared, True color, Night lights | - | Night Lights > Satellite view Night lights; True Color > Satellite view True color | yes |
| `stargazing` | Stargazing, Sun & Moon, Clouds | - | Sun & Moon views: Times, Day & night; Clouds views: Cloud cover, Fog | - | Day & Night > Sun & Moon view Day & night; Cloud Forecast > Clouds view Cloud cover | yes |
| `rocket-launches` | Sky Events, Satellites, Sun & Moon | - | Sky Events views: Launches, Eclipses, Meteors; Sun & Moon views: Times, Day & night | - | Day & Night > Sun & Moon view Day & night | no |
| `sunrise-sunset-moon` | Sun & Moon | - | Sun & Moon views: Times, Day & night | Stargazing | Day & Night > Sun & Moon view Day & night | yes |
| `solar-eclipses` | Sky Events [Eclipses], Sun & Moon | - | Sky Events views: Launches, Meteors; Sun & Moon views: Times, Day & night | - | Sun and Moon > Sun & Moon view Times; Day & Night > Sun & Moon view Day & night | yes |
| `meteor-showers` | Sky Events [Meteors], Clouds, Sun & Moon | - | Sky Events views: Launches, Eclipses; Clouds views: Cloud cover, Fog; Sun & Moon views: Times, Day & night | Stargazing | Cloud Forecast > Clouds view Cloud cover; Day & Night > Sun & Moon view Day & night | yes |

### Ocean (8 pages; rows before 4.4 avg > standard 2.5 + Extras 0.9)

| Page | Standard | Auto here | Also selectable | Extras | Folded in / retired | Ads |
|---|---|---|---|---|---|---|
| `sea-temperature` | Sea Surface, Storm Tracks | - | Sea Surface views: Temperature, Anomaly, Plankton, Sea ice | - | - | yes |
| `waves` | Waves, Wind, Storm Tracks | - | Waves views: Height, Swell, Period; Wind views: Surface, Gusts, Jet stream | Buoys | Swell > Waves view Swell; Wave Period > Waves view Period; Wind > Wind view Surface | yes |
| `swell` | Waves [Swell], Wind | - | Waves views: Height, Period; Wind views: Surface, Gusts, Jet stream | Surf Spots | Wave Height > Waves view Height; Wave Period > Waves view Period; Wind > Wind view Surface | yes |
| `surf` | Waves, Surf Spots, Wind | - | Waves views: Height, Swell, Period; Wind views: Surface, Gusts, Jet stream; Tides sources: none here (+1 elsewhere) | Tides, Buoys | Swell > Waves view Swell; Wave Period > Waves view Period; Wind > Wind view Surface | yes |
| `tides` | Tides, Waves | NOAA | Tides sources: Canada; Waves views: Height, Swell, Period | Surf Spots, Buoys | Canada Tides > Tides source Canada; Wave Height > Waves view Height | yes |
| `buoys` | Buoys, Waves, Sea Surface, Storm Tracks | - | Waves views: Height, Swell, Period; Sea Surface views: Temperature, Anomaly, Plankton, Sea ice; Tides sources: none here (+1 elsewhere) | Tides | Wave Height > Waves view Height; Sea Temperature > Sea Surface view Temperature | yes |
| `sea-ice` | Sea Surface [Sea ice], Waves | - | Sea Surface views: Temperature, Anomaly, Plankton; Waves views: Height, Swell, Period | - | Sea Temperature > Sea Surface view Temperature; Wave Height > Waves view Height | yes |
| `chlorophyll` | Sea Surface [Plankton], Waves | - | Sea Surface views: Temperature, Anomaly, Sea ice; Waves views: Height, Swell, Period | - | Sea Temperature > Sea Surface view Temperature; Wave Height > Waves view Height | yes |

### Air (6 pages; rows before 4.3 avg > standard 2.7 + Extras 0.5)

| Page | Standard | Auto here | Also selectable | Extras | Folded in / retired | Ads |
|---|---|---|---|---|---|---|
| `air-quality` | Air Quality, Smoke & Dust, Fires | official stations, else citizen sensors; NOAA plumes N. America, MODIS elsewhere; VIIRS 24 h | Air Quality sources: Official stations, Citizen sensors (+1 elsewhere); Smoke & Dust sources: NOAA smoke, MODIS, OMI; Fires sources: VIIRS, GOES-East, GOES-West, MODIS (+2 elsewhere) | Nitrogen Dioxide | Citizen Sensors > Air Quality source Citizen sensors; Wildfire Smoke > Smoke & Dust source NOAA smoke; Smoke & Dust > Smoke & Dust source MODIS; Singapore Air > Air Quality source Singapore | yes |
| `smoke-and-dust` | Smoke & Dust [OMI], Fires, Air Quality | VIIRS 24 h; official stations, else citizen sensors | Smoke & Dust sources: NOAA smoke, MODIS; Fires sources: VIIRS, GOES-East, GOES-West, MODIS, FIRMS 24 h (+1 elsewhere); Air Quality sources: Official stations, Citizen sensors (+1 elsewhere) | Fire Weather | Wildfire Smoke > Smoke & Dust source NOAA smoke; Fires Worldwide > Fires source MODIS | yes |
| `singapore-air-quality` | Air Quality [Singapore], Radar | NOAA/ECCC/DWD/JMA 1 km where covered, else world composite | Air Quality sources: Official stations, Citizen sensors; Radar sources: World (+2 elsewhere) | - | Singapore Rain > Radar source Singapore | no |
| `air-quality-sensors` | Air Quality [Citizen sensors], Smoke & Dust | NOAA plumes N. America, MODIS elsewhere | Air Quality sources: Official stations (+1 elsewhere); Smoke & Dust sources: NOAA smoke, MODIS, OMI | - | Wildfire Smoke > Smoke & Dust source NOAA smoke; Smoke & Dust > Smoke & Dust source MODIS | yes |
| `wildfire-smoke` | Smoke & Dust [NOAA smoke], Air Quality, Fires | official stations, else citizen sensors; VIIRS 24 h | Smoke & Dust sources: MODIS, OMI; Air Quality sources: Official stations, Citizen sensors (+1 elsewhere); Fires sources: VIIRS, GOES-East, GOES-West, MODIS (+2 elsewhere) | Nitrogen Dioxide | Citizen Sensors > Air Quality source Citizen sensors; Smoke & Dust > Smoke & Dust source MODIS | yes |
| `no2-map` | Nitrogen Dioxide, Air Quality, Smoke & Dust | official stations, else citizen sensors; NOAA plumes N. America, MODIS elsewhere | Air Quality sources: Official stations, Citizen sensors (+1 elsewhere); Smoke & Dust sources: NOAA smoke, MODIS, OMI | - | Smoke & Dust > Smoke & Dust source MODIS | yes |

### Radio (4 pages; rows before 2.5 avg > standard 2.3 + Extras 0.0)

| Page | Standard | Auto here | Also selectable | Extras | Folded in / retired | Ads |
|---|---|---|---|---|---|---|
| `radio-propagation` | Propagation, Radio Spots, Sun & Moon | - | Propagation views: HF, VHF/UHF; Sun & Moon views: Times, Day & night | - | Tropo Ducting > Propagation view VHF/UHF; Day & Night > Sun & Moon view Day & night | no |
| `ham-radio-spots` | Radio Spots, Propagation | - | Propagation views: HF, VHF/UHF | - | Ionosphere > Propagation view HF | no |
| `tropo-ducting` | Propagation [VHF/UHF], Radio Spots | - | Propagation views: HF | - | - | no |
| `ground-stations` | Ground Stations, Satellites | - | - | - | - | yes |

### Transport (7 pages; rows before 2.7 avg > standard 2.3 + Extras 0.4)

| Page | Standard | Auto here | Also selectable | Extras | Folded in / retired | Ads |
|---|---|---|---|---|---|---|
| `flights` | Flights, Wind | - | Wind views: Surface, Gusts, Jet stream | Airports | Jet Stream > Wind view Jet stream; Wind > Wind view Surface | yes |
| `traffic-cameras` | Roads, Flights | - | Roads views: Cameras, Traffic | - | Traffic > Roads view Traffic | no |
| `traffic` | Roads [Traffic] | - | Roads views: Cameras | - | Traffic Cams > Roads view Cameras | no |
| `ships` | Ships, Wind | - | Wind views: Surface, Gusts, Jet stream | Trains | Wind > Wind view Surface | yes |
| `trains` | Trains, Roads | - | Roads views: Cameras, Traffic | Ships | Traffic Cams > Roads view Cameras | no |
| `ev-charging` (hidden) | EV Chargers, Roads | - | Roads views: Cameras, Traffic | - | Traffic Cams > Roads view Cameras | no |
| `airport-weather` | Airports, Flights, Clouds, Wind, Satellite | nearest of GOES-East / GOES-West / Himawari | Clouds views: Cloud cover, Fog; Wind views: Surface, Gusts, Jet stream; Satellite views: Visible, Infrared, True color, Night lights | - | Visibility > Clouds view Fog; Wind > Wind view Surface; Satellite > Satellite view Visible | yes |

### Earth (8 pages; rows before 3.4 avg > standard 1.6 + Extras 0.4)

| Page | Standard | Auto here | Also selectable | Extras | Folded in / retired | Ads |
|---|---|---|---|---|---|---|
| `true-color-earth` | Satellite [True color] | - | Satellite views: Visible, Infrared, Night lights | Observed Clouds | Night Lights > Satellite view Night lights | yes |
| `night-lights` | Satellite [Night lights], Sun & Moon | - | Satellite views: Visible, Infrared, True color; Sun & Moon views: Times, Day & night | - | Day & Night > Sun & Moon view Day & night | yes |
| `terrain` | Relief [3D + Shading] | - | Relief views: Contours, Height | - | Contour Lines > Relief view Contours; Elevation > Relief view Height | yes |
| `topographic-map` | Relief [Contours + Shading] | - | Relief views: 3D, Height | - | 3D Terrain > Relief view 3D; Elevation > Relief view Height | yes |
| `elevation` | Relief [Height + Shading] | - | Relief views: 3D, Contours | - | Contour Lines > Relief view Contours; 3D Terrain > Relief view 3D | yes |
| `tectonic-plates` | Plates, Earthquakes | USGS (EMSC Europe, GeoNet NZ, GA Australia) | Earthquakes sources: USGS, EMSC (+3 elsewhere); Volcanoes sources: none here (+1 elsewhere) | Volcanoes, Time Zones | - | yes |
| `time-zones` | Time Zones, Sun & Moon, Satellite | nearest of GOES-East / GOES-West / Himawari | Sun & Moon views: Times, Day & night; Satellite views: Visible, Infrared, True color, Night lights | - | Day & Night > Sun & Moon view Day & night; Night Lights > Satellite view Night lights | yes |
| `land-cover` | Land Cover, Satellite | nearest of GOES-East / GOES-West / Himawari | Satellite views: Visible, Infrared, True color, Night lights | - | True Color > Satellite view True color; Night Lights > Satellite view Night lights | yes |

## 5. Ads flags: how each page stays ad-safe

- Rule: **a source or view with `ads: false` is not offered on a page whose ads flag is true, and Auto never picks it there.** On a page whose flag is false (its own topic is ads:false) everything is offered. The warnings feeds already work this way: `warnings.js` drops feeds whose licence is `ads:false` when `page.ads` is true (`adsOnly`). The Warnings row sets `adsOnly` on every page whose flag is true and that carries it (12 pages: `weather-alerts`, `floods`, `canada-weather-alerts`, `new-zealand-hazards`, `river-levels`, `us-drought-monitor`, `us-weather-radar`, `canada-weather-radar`, `uk-weather-radar`, `ireland-weather-radar`, `europe-weather-radar`, `india-weather-radar`), so those pages keep their `true`: the world store serves only licensed feeds there, and the national sources United Kingdom, India and Africa/Asia/Pacific are not in their menu.
- A regional source (box) behaves as a regional layer does today: `adUnsafe(page)` lists it, the ad system hides the ad while it is selected. Menu entries of that kind: Radar > Hong Kong, Radar > Singapore, Warnings > United Kingdom, Warnings > India, Warnings > Africa, Asia, Pacific, Earthquakes > United Kingdom, Fires > Australia agencies, Disasters > UN and EU alerts, Sky Events > Launches, Tides > Canada, Air Quality > Singapore, Roads > Cameras, Roads > Traffic.
- Result across the 111 pages: **0 page flags go from true to false** (none), **3 could go from false to true** (stored only, nothing is switched on without Joe, `/owner` still decides): `hurricanes`, `natural-events`, `floods`. They flip because their only blocker was an ads:false layer that is now a hidden source (GDACS on the hurricane, natural-event and volcano pages ...).
- Pages whose topic is itself ads:false stay false and show everything: `weather-warnings` and the six continent warning pages (world feeds), `disaster-alerts`, `uk-weather-warnings`, `india-weather-alerts`, `australia-bushfires`, `traffic-cameras`, `traffic`, `ham-radio-spots`, `rocket-launches`, `hong-kong-weather`, `singapore-weather`, `singapore-air-quality`.
- Upside for later (needs Joe's yes, not part of this plan): the Warnings row could run in `adsOnly` mode on the continent pages too, because most feeds in `index.json` carry `ads: true`; that would turn ads on for 7 more pages.

## 6. Build plan (not started)

1. Add `PRODUCTS` (this catalog) to `src/catalog.js` next to `LAYERS`; each page gets `products` (standard) and `extras` computed as in section 4; `check-catalog.mjs` fails when a layer has no product. `build-pages.mjs` inlines it as `<script id="earthdar-products">` (the prototype does the same).
2. `core.js`: `startProduct`, `applyProduct`, `resolve` (Auto rules as data: `box` rules, nearest `lon`), the Source cell and view tabs, the Extras row, tooltips in our own square box (about 200 lines in the prototype, in `proto2/js/core.js`, marked `PRODUCTS`). Layer files change in only three places: `gibs.js` takes `params.source` and `params.noTabs` (so its own Americas | Pacific | Asia tabs do not show twice), `quakes.js` takes `params.source` and drops its Source tab group, `warnings.js` is unchanged.
3. One step per product, each with the visual check at ~1400 and 375: Radar, Satellite, Warnings first (the prototype), then Quakes, Fires, Air, then the GFS fields.
4. Old addresses: `?layers=hdradar` etc. map through the `layer id > product + source` table; `localStorage` keys `on.<slug>` stay.

## 7. Decisions for Joe

- **Satellite Rain** is in Extras (as you listed it), not a Radar source: Auto's "no radar" case is already served by the world composite, which is satellite-derived rain where no ground radar exists. IMERG is 10 km and 6 hours late, so it is never the best choice.
- **National 1 km** has no loop (latest picture only). Auto therefore shows it at Now and falls back to the world loop while you scrub or play; the prototype does exactly that.
- Europe and Africa are at the edge of the GOES-East and Himawari discs. A Meteosat source would be the real fix (EUMETSAT needs a free key and a licence read); it is not part of this plan (it would be one more entry in the Satellite sources).
- A regional source that is not where you are looking is dimmed in the Source menu, and choosing it flies the map there (the prototype does this); the alternative is to hide it until you are near, as regional layers are hidden today.
- Whether to show the small headings `Live`, `Forecast` and `Daily` in the layer list (each product has its heading in the product table) (recommended: it answers "what is the difference between Radar and Rain & Snow" without a word of explanation).
- `Lightning` (`public/js/layers/lightning.js`, `src/lightning.js`) is not in the catalog yet; when it lands it is an Extras row on every radar and satellite page.
