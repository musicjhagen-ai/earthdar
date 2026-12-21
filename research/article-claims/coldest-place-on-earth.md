# coldest-place-on-earth: claims table

| claim as written | source | short supporting quote |
|---|---|---|
| -89.2 C at Vostok, 02:45 UT, 21 July 1983, lowest at Earth's surface | 2 | "-89.2 C ... 0245 UT on 21 July 1983" (NORA abstract) |
| -128.6 F | 1 | WMO table: -89.2 C (-128.6 F) |
| Vostok at 3,420 m | 1 | WMO table elevation column |
| fell by more than 30 K over about ten days, near-linear | 2 | "temperature fell by more than 30 K" |
| five conditions (vortex near record low, centre near station, circular flow ~week, light wind, no cloud/diamond dust a week) | 2 | NORA abstract list |
| longer isolation could give about -96 C; Dome Argus 5-6 K colder | 2 | abstract |
| surface snow below -90 C in MODIS clear-sky winter data near ice divide; MODIS Terra/Aqua, Landsat 8 | 3 | Scambos abstract and data section |
| about 100 sites, minimum surface about -98 C, winters 2004-2016 | 3 | "Approximately 100 sites ... ~-98 C" |
| surface -98 implies 2 m air -94 +/- 4 C | 3 | abstract |
| basins about 2 m deep, under 200 sq km, above 3,800 m | 3 | abstract ("above 3,800 m"; <200 km2; ~2 m depth) |
| gradients about 6 C/km horizontal, 4 C/m vertical | 3 | abstract |
| emissivity 0.997 at 8 to 14 micrometers | 3 | introduction |
| katabatic flow from cooled air layer | 3 | introduction |
| limit because downwelling radiation nearly equals emission | 3 | plain language summary |
| snow model: -75 C to -97 C after 5 days, ~0.02 C/h; more vapor prevents -95 | 3 | section 4 text |
| MODIS observed -98.0 to -98.6 +/- 1 C; Landsat TIRS ~100 m, pockets 5-15 km, more uniform | 3 | conclusion; TIRS section |
| ultracold events correlate with strong polar vortex | 3 | abstract |
| cold-air pooling: dense air stagnant, decouples from higher air | 5 | Garcia introduction |
| Klinck AWS -69.6 C (-93.3 F), 3,105 m, 22 Dec 1991, panel review, published 23 Sep 2020 | 4 | WMO news |
| Verkhoyansk -67.8 Feb 1892; Oymyakon -67.8 Jan 1933 | 4 | WMO news (spelled Oimekon) |
| Verkhoyansk 38 C on 20 June 2020, WMO verifying | 4 | WMO news |
| more than 100 K between the two Verkhoyansk readings | derived | -67.8 to 38 = 105.8 K |
| model list: GFS 0.25 deg (25 km), land only, 10 entries, 500 km apart; station list: METARs of last 100 min, ~5,000 stations, 300 km apart, -80..62 C filter; GeoNames names; rebuilt hourly | code | pipeline/extremes/build-extremes.mjs; seasonal.js copy for "hourly" |
| click shows dew point, station id, elevation, age | code | public/js/layers/extremes.js rows |
| GFS native model finer than map grid (13 km) | 9 | NOAA EMC GFS |
| ECMWF model winter warm bias over Antarctica; cause too strong coupling over glaciers; about 1 K from snow and about 1 K roughness | 6 | ECMWF Tech Memo 762 |
| wind chill example 0 F, 15 mph = -19 F, 30 min; defined at or below 50 F and above 3 mph; frostbite needs air below freezing; sun +10-18 F | 8 | NWS wind chill page |
| 74,225,200 deaths, 384 locations, 13 countries; cold 7.29%, heat 0.42%, moderate cold 6.66% | 7 | Lancet 2015 |
