# seafloor-depth: claims and support

| claim as written | source | short supporting quote |
|---|---|---|
| 2023 Hakuho-maru survey: three basins deeper than 10,900 m; maxima 10,926, 10,912, 10,927 m | 5 | "maximum depths of 10,926, 10,912, and 10,927 m" |
| Five sound-velocity models moved the maximum between 10,914 and 10,932 m | 5 | "maximum depths from 10,914 to 10,932 m" |
| NOAA lists deepest point 10,935 m | 6 | "approximately 10,935 meters (35,876 feet) deep" |
| NOAA expedition page gives 10,916 m | 8 | "Challenger Deep, is 10,916 m (35,814 ft)" |
| Color bar ends at 10,000 m | code | public/js/layers/niche.js legend lo "0 m", hi "-10,000 m" |
| GEBCO 2026 Grid released April 2026; 43,200 x 86,400 cells; 15 arc-second | 1 | "Published April 2026"; "43,200 rows by 86,400 columns" |
| About 460 m at equator | derived | 15 arc-seconds = 1/240 degree x 111.3 km |
| Base SRTM15+ V2.8 between ~50S and 60N, SWOT gravity, machine learning | 1 | "SRTM15+ V2.8, used mainly between about 50 S and 60 N" |
| Seabed 2030 regional grids largely multibeam, blended on top | 1 | "largely based on multibeam data" |
| Type Identifier labels direct vs indirect cells | 1 | TID grid "labels each cell's source type" |
| As-is, varying quality, effective resolution differs, datums, not for navigation | 1 | "should not be used for navigation or any other safety-related purpose" |
| Single beam ~2 km at 4,000 m; multibeam swath about 4x depth | 3 | "ensonifies roughly 2 km in diameter at 4,000 m" |
| ~18% of 30-arc-second cells had control points (GEBCO 2014); ~9% multibeam | 3 | "about 18%"; "only about 9% ... high-resolution multibeam" |
| Altimetry average resolution ~8 km, about twice mean depth; far less precise; not under sea ice | 3 | "roughly 8 km, about twice the mean ocean depth" |
| 2014 gravity model twice as accurate; thousands of uncharted seamounts | 4 | "two times more accurate"; "thousands of previously uncharted seamounts" |
| 28.7% mapped (about 104 million km2); almost 5 million km2 added; April 2026 | 2 | "28.7%, or about 104 million km2"; published 28 April 2026 |
| Goal: complete map by 2030 | 3 | "complete mapping by 2030" |
| 350 ship-years for ~93% of ocean deeper than 200 m; 7.5 kn, swath 3.5x depth | 3 | "about 350 ship-years" |
| NCEI and IHO DCDB archive depth data; free; backlog queue | 12 | "archive and share depth data acquired by hydrographic, oceanographic, and industry vessels" |
| Mean ocean depth 3,682 m; older studies undersampled seamounts and ridges | 7, 6 | "mean ocean depth value of 3682 m" |
| Depth shares 13.7 / 11 / 72.6 / 2.7 % | 3 | Table 2 shares of world ocean |
| Mid-ocean ridge ~65,000 km, >90% deep, Mid-Atlantic 2-5 cm/yr | 9 | "roughly 40,390 miles (about 65,000 km)"; "2 to 5 cm per year" |
| Mariana: Pacific Plate beneath Philippine Sea Plate; >50 million years | 8 | "colliding for over 50 million years" |
| Seamounts make trench shallower; mud volcanoes up to 50 km wide, 2,000 m high | 8 | "mud volcanoes up to 50 km (30 mi) wide and 2,000 m" |
| Volcanic arc ~200 km west, nine island volcanoes | 8 | "about 200 km west of the trench"; "Only nine" |
| Trench pinned by Ogasawara Plateau and Caroline Ridge; rolled back eastward | 8 | "pinned at its north and south ends" |
| Back-arc vents 3,000 to 5,000 m | 8 | "vents sit at 3,000 to 5,000 m" |
| Seabed 2030 target cells 100/200/400/800 m by depth | 3 | Table 2 resolution targets |
| 52 plates in the extra (PB2002); quakes from USGS or EMSC | code | public/js/layers/reference.js, quakes.js help text |
| Sea level -134 m, 29-21 ka; deglaciation 16.5-8.2 ka at 12 m per ka; >=40 mm/y at 14.5-14.0 ka; near constant since 2.5 ka | 10 | abstract items (ii), (iii), (v) |
| Tsunami speed sqrt(g d); 475 mph in 15,000 ft; 500 mph deep, 20-30 mph near shore; Aleutians to Hawaii ~5 h | 11 | "In 15,000 feet of water ... about 475 mph" |
| 765 km/h, 4,570 m | derived | unit conversion of the NOAA example |

Present-text problems found: copy says the deepest spot is "close to 11,000 m" (current sources give 10,914 to 10,935 m); says sea stood "roughly 120 m lower" (Lambeck 2014 gives about 134 m); says GEBCO notes grids are "mainly deeper water data sets" (not found on the GEBCO 2026 page I read); the Sunda and Siberian shelf examples and the 100 to 200 m shelf-edge figure have no source here and are not repeated; the old copy says the page has no click readout, which I did not verify in code.
