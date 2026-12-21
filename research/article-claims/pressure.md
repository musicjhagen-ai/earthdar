# pressure: claims table

| claim as written | source | short supporting quote |
|---|---|---|
| Oct 24-25 2021 storm off Washington 942.5 mb, Category 4 comparison, second extreme low in a week, both >24 mb in 24 h | 6 | NASA EO: central pressure of 942.5 millibars |
| NOAA: all-time record low for the region; hurricane-force winds, 45 ft waves | 7 | "all-time record low pressure system for the region" |
| standard 1013.25 hPa = 29.92 inHg; hPa = mb | 2 | NOAA JetStream air pressure |
| half of molecules below 18,000 ft (5.6 km) | 2 | NOAA JetStream |
| 500 mb level higher in warm air | 2 | NOAA JetStream |
| daily cycle lows about 4, highs about 10 (a.m./p.m.), largest near equator | 2 | NOAA JetStream |
| largest changes Alaska/northern contiguous US; small in tropics outside cyclones | 2 | NOAA JetStream |
| readings adjusted to sea-level equivalent | 2 | NOAA JetStream |
| reduction errors in gradient field; ~10 mb between neighboring high stations | 5 | NWS CR TA 86-10 abstract (cites Saucier 1955) |
| GFS four runs/day, 13 km, 127 levels, 16 days | 4 | NOAA EMC GFS |
| map: PRMSL, 1 degree (step 4 of 0.25-degree working grid), 0.1 hPa, 3-hourly 72 h, isobars 4 hPa bold every 20 | code | gfs-core.mjs PRODUCTS.pressure, wind.js pressure contour |
| 1 degree is about 111 km | derived | arithmetic |
| color scale 960 to 1060 hPa; 960-1060 hPa = 28.4-31.3 inHg | code | wind.js RAMPS.pressure, factor 0.02953 |
| tropical cyclone core smoothed on 1-degree grid | derived | resolution argument, not a measured error |
| PGF definition, Coriolis right in NH, geostrophic balance parallel to isobars, tighter = faster | 3 | NWS Houston training page |
| friction layer below about 1 km, wind crosses isobars toward low | 3 | NWS Houston |
| high: air sinks; low: air ascends | 3 | NWS Houston |
| rules of thumb falling = wet/windy, rising = clearing/frost, not everywhere | 2 | NOAA JetStream |
| counterclockwise around lows NH, reverse SH | derived | Coriolis from [3] |
| bomb: 24 hPa in 24 h at 60 deg, scaled by latitude; Sanders and Gyakum 1980 | 8 | Lopez-Marti 2025 definition |
| Korfe and Colle: comparable errors <72 h; ECMWF 12-18 h better days 4-6; underpredict deep cyclones | 9 | "All ensembles underpredict relatively deep cyclones" |
| WMO: 1083.8 hPa Agata 31 Dec 1968 (<750 m); 1089.1 hPa Tosontsengel 30 Dec 2004 (>750 m, 1,724.6 m) | 1 | WMO table of records |
| 870 hPa Typhoon Tip 12 Oct 1979; 872 hPa Patricia 23 Oct 2015 | 1 | WMO table of records |
| about 220 hPa spread, under a quarter atmosphere | derived | 1089.1 - 870 = 219.1; /1013.25 = 22% |
| Lopez-Marti: ERA5 0.25 deg 1980-2009, six CMIP6 models to 2099, AR near EC, longer/deeper, western Europe | 8 | abstract and data section |
