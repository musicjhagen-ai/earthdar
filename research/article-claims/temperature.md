# temperature: claims table

| claim as written | source | short supporting quote |
|---|---|---|
| 22 July 2024 global mean 17.16 C in ERA5, preliminary | 1 | "17.16°C on 22 July 2024"; figure described as preliminary |
| previous record 17.08 C on 6 July 2023 | 1 | "17.08°C on 6 July 2023" |
| 23 July (17.15 C) virtually tied with 22 July | 1 | "virtually tied ... due to the range of uncertainty" |
| 2024 mean 15.10 C, 0.72 above 1991-2020, 1.60 above 1850-1900 | 2 | 15.10°C; 0.72°C; 1.60°C (Copernicus highlights) |
| sensors 1.25 to 2 m above ground in radiation shields | 4 | WMO e-library summary of Guide No. 8 |
| shield keeps sunlight off the sensor | 4 | "protect sensors from direct sunlight" |
| GFS four runs/day, FV3 about 13 km, 127 levels, 4D hybrid EnVar, 16 days | 3 | NOAA EMC GFS page |
| map uses 0.25 deg product thinned to 0.5 deg, 0.1 K steps, 3-hourly to 72 h, new run about every 6 h | code | gfs-core.mjs (step 2, quantum 0.1), build-wind.mjs (--hours 0-72/3), layer-info/A.js |
| 0.5 deg is about 55 km at the equator | derived | 0.5 x 111 km |
| color stops -40 purple ... 50 dark maroon | code | wind.js RAMPS.temp |
| next color stop typically 8 to 15 K away; 90 K total | code | RAMPS.temp stops (spacing 8 to 15) |
| 1.60 C is a small fraction of a color band | derived | arithmetic from [2] and ramp |
| elevation correction 6.5 K/km applied to terrain difference; 400 m = 2.6 K | code | wind.js LAPSE = 0.0065, dT = -LAPSE*(h-hg) |
| 6.5 K/km is mean environmental lapse rate, stationary air, average moisture | 5 | "mean environmental lapse rate of stationary air with an average moisture content" |
| Oregon Cascades: cold-air pooling; constant lapse rate understates high-elevation temps in inversions | 5 | "likely to underestimate high-elevation temperature data during periods of temperature inversion" |
| ECMWF model winter warm bias in surface and 2 m temperature over Antarctica; cause too strong coupling over glaciers | 6 | ECMWF Tech Memo 762 abstract |
| snow depth change cooled Antarctic average about 1 K, roughness about 1 K more | 6 | "cooling of 1 K"; "additional cooling of about 1 K" |
| 74,225,200 deaths, 384 locations, 13 countries, 1985-2012; 7.71%, cold 7.29%, heat 0.42%, moderate cold 6.66%, extremes 0.86% | 7 | Lancet 2015 results (PMC4521077) |
| 24 young adults; Twb,crit 30.3-31.0 humid, 25.8-27.8 hot-dry; none reached 35 C | 8 | Vecellio et al. 2022 table |
| wind chill defined at or below 50 F, wind above 3 mph; frostbite needs air below freezing; 0 F, 15 mph = -19 F, 30 minutes; sun adds 10-18 F | 9 | NWS wind chill page |
| heat index assumes shade, sun adds up to 15 F; 96 F at 65% = 121 F | 10 | NWS heat index page |
| feels-like applies wind chill when cold, heat index when hot | code | src/layer-info/A.js "feels" |
