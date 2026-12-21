# Claims: wind

| claim as written | source | supporting quote |
|---|---|---|
| Mace Head gust 184 km/h at 04:40 UTC 24 Jan 2025; 10-min mean 142 km/h, hour ending 04 UTC | 1 | "184 km/h ... at 04:40 UTC Friday 24 January 2025" |
| Previous gust record 182 km/h (1945, Foynes); mean record 131 km/h | 1 | "previous highest gust wind speed record was 182 km/h" |
| Records provisional, under verification | 1 | "remain provisional and are currently being verified" |
| Pressure fell about 50 hPa in 24 h, twice the explosive-cyclogenesis criterion | 1 | "dropping by around 50 hPa in 24 hours (twice the criteria" |
| Lowest land pressure 940.0 hPa at Belmullet | 1 | "940.0 hPa ... observed at Belmullet" |
| Sting jet likely on southern side | 1 | "a sting jet likely developed" |
| Low began off Florida 22 Jan, crossed jet stream 23 Jan | 1 | meteorological overview |
| 768,000 (ROI) and 326,000 (NI) customers lost power | 2 | newsletter key facts |
| Signal in ensemble from 18 Jan (~6 days); EFI near 0.9 by 21 Jan | 2 | "from 18 January, about six days ahead" |
| AIFS 935 vs IFS 940 hPa; wind 30 vs 44 m/s, analysis 38 | 2 | "underestimated maximum mean wind (30 m/s vs. 44 m/s" |
| Outlier members >50 m/s traced to SPP scheme from Nov 2024 | 2 | "surface momentum flux perturbations in the SPP" |
| PGF, Coriolis direction and latitude dependence, friction | 3 | "deflected to their right ... left" |
| 10 m standard height; 10-min mean; 3 s peak gust; 1 min is a long gust | 4 | "1 min averages should be described as long gusts" |
| Beaufort 7, 8, 12 ranges and descriptions | 4 | Table 5.1 |
| GFS ~13 km, 127 layers, 4 runs/day, to 16 days | 5 | EMC GFS page |
| Pinson and Hagedorn conclusions | 6 | abstract (1)-(3) |
| ECMWF 10 m gust = max since previous post-processing, 1/3/6 h | 7 | "maximum since the previous post-processing" |
| 49r1 cut large 10 m wind errors ~10%; AIFS ahead on 10 m wind, weak-intensity bias in cyclones | 8 | newsletter 187 |
| After calm-period encoding fix, recovery since 2010 about 30% smaller | 9 | "recovered by about 30% less than previously thought" |
| NWS: High Wind products on local criteria; Gale 34-47 kt; hurricane force 64 kt; safety advice | 10 | weather.gov/safety/wind-ww |
| Map: 10 m wind, 1 degree grid, 72 h in 3 h steps, 4 runs/day (04:40, 10:40, 16:40, 22:40 UTC), top of scale 32 m/s | code | pipeline/lib/gfs-core.mjs (wind step 4), pipeline/build-wind.mjs, .github/workflows/gfs.yml, public/js/layers/wind.js |
| 32 m/s = 115 km/h = 62 kt; sits in Beaufort 11 (28.5-32.6 m/s) | 4 | table; arithmetic |

Notes: Zeng et al. 2019 (reversal of stilling) is not cited because the paper would not open. Old copy errors: "a breeze you can feel on your face is around 4 m/s" is Beaufort 3 (3.4-5.4 m/s); Beaufort 2 (1.6-3.3) is "wind felt on face". Old copy says "Jet stream view ... 250 hPa" which matches code (jet product).
