# Claims: windiest-place-on-earth

| claim as written | source | supporting quote |
|---|---|---|
| 113.2 m/s (408 km/h, 253 mph) 3-second gust, Barrow Island, 10 April 1996, Olivia | 1 | "113.2 m/s (253 mph; 220 kt)" |
| Three-cup Synchrotac anemometer 10 m above ground; site 64 m elevation | 1 | "heavy-duty three-cup Synchrotac anemometer, mounted 10 m" |
| WMO evaluation, formal review 2012 | 1 | "received a formal WMO review in 2012" |
| Previous record 103.3 m/s, Mount Washington, April 1934 | 2 | "supersedes the previous record of 103.3 m/s" |
| Olivia's gust does not make it the most intense cyclone; planners: gusts far above typical values, Cat 4 and 5 | 2 | abstract (as read) |
| Mount Washington 231 mph, 12 April 1934; staffed station; icing; Heated No. 2 pitot type; no commercial anemometer survives | 3 | "fastest wind speed ever recorded by a staffed weather station" |
| WMO: 10 m, 10-min mean for forecasting, 3-s gust | 4 | Chapter 5 text, lines on averaging and 3 s peak gust |
| US METAR wind is 2-minute average, whole knots; gusts over last 10 min | 5 | "Wind speed is also averaged over 2 minutes and coded in whole knots" |
| Patricia: analyzed 185 kt, strongest on record in E Pacific and in either basin; SFMR 182 kt, flight level 192 kt; reprocessed 180 vs 166; uncertain before 1988 | 6 | "185-kt analyzed peak intensity makes Patricia the strongest hurricane on record" |
| GFS run four times a day | 7 | EMC page ("Four") |
| SAM mode = 72% of wind variance; drives cyclone intensity and extreme westerlies | 8 | "first modes of wind (72% of the total wind variance)" |
| ERA5 and MetOp-A ASCAT rarely above 30 m/s zonal; CCMPv2 and RSS ASCAT exceed 25 m/s 30-100x more often than ERA5 | 8 | "about 30-100 times more often" |
| Scatterometers observe capillary waves; biases potentially largest where winds strongest; buoys: few extremes >12 m/s per year drive ventilation | 8 | "biases potentially largest where the winds are strongest" |
| Adelie Land coast mean about 20 m/s, unsurpassed at sea level; unidirectional; Jun-Aug about 60% stronger; katabatic, confluent channeling | 9 | "intensity of this wind regime remains unsurpassed for stations at sea level" |
| Map: 0.25 degree GFS grid; land spacing 500 km, sea 700 km, stations 300 km; hourly; METARs of last 100 minutes; gust-only reports ranked by gust | code | pipeline/extremes/build-extremes.mjs (windLand, windSea, pick, "last 100 minutes") |
| 185 kt = 343 km/h | arithmetic | 185 x 1.852 |

Notes: Bureau of Meteorology Olivia page returned 403 and is not cited. Old copy said Barrow Island gust "April 10, 1996" and 408 km/h (correct); its Mount Washington value 372 km/h = 231 mph is correct (103.3 m/s). Old copy said stations "airports, mountain observatories and offshore platforms": the code reads airport METARs only (about 5,000 stations); the article does not claim platforms. Old copy's "Cape Denison ... hard and steady" was fine; its "roaring forties" line is dropped (no source opened). Hell et al. DOI taken from the PDF header (10.1175/JCLI-D-20-0629.1).
