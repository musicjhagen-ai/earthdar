# fog-visibility claims

| claim as written | source | supporting quote |
|---|---|---|
| Winter fog events fell 46% on average over 32 winters; 33-year satellite record; large year to year variability | 1 | "decreased 46%, on average, over 32 winters" |
| Authors link less fog to warmer air and less chill for buds | 1 | "Less fog means warmer air" |
| NWS Dense Fog Advisory for widespread fog, visibility 1/4 mile or less | 2 | "visibilities frequently drop to one-quarter of a mile or less" |
| LIFR below 500 ft and/or under 1 mile; IFR 500-1000 ft and/or 1 to under 3 mi; MVFR 1000-3000 ft and/or 3-5 mi; VFR above 3000 ft and above 5 mi | 3 | "below 500 feet AGL" and/or "less than 1 mile" |
| Radiation fog forms overnight as near-ground air cools and saturates, deepens overnight | 4 | "layer of fog will also deepen overnight" |
| Most common fall and winter; sheltered valleys, near water; wind disrupts; usually clears next day | 4 | "sheltered valleys where there is little to no wind" |
| Tule fog from cool moist Pacific air layer, clear skies, light winds, late Oct to Feb | 4 | "late October through February" |
| Advection fog: warm moist air over cold ground; forms with overcast and wind; several days; West Coast | 5 | "can last for several days" |
| C-FOG: four land sites in Newfoundland and Nova Scotia plus a research vessel, 2018 campaign, aim to remedy model deficiencies | 6 | "identify and remedy numerical model deficiencies" |
| GFS: coupled four-model system, 28 km, four runs/day, 16 days | 7 | "18 miles (28 kilometers) between grid points" |
| Map: 72 h in 3 h steps, half-degree thinning for visibility and fog, cloud base 1 degree | code | pipeline/lib/gfs-core.mjs (visibility step 2, fog step 2, cloudbase step 4) |
| Visibility guidance uses modified Stoelinga-Warner from hydrometeor extinction; 2004 document | 8 | "version of the Stoelinga and Warner visibility algorithm" |
| Does not account for smoke, dust, smog; poor on developing advection fog and sea smoke | 8 | "does not account for non-moisture related obstructions" |
| Fog index terms: spread 0.5 to 3 C, wind 2 to 6 m/s, RH 90 to 98, sqrt on humidity, product; no day/night split; dew point derived from T and RH | code | pipeline/lib/derive.mjs fogIndex, deriveAll |
| Click-panel labels: fog under 1000 m, mist to 4000, haze to 10000; fog index 15/40/70; cloud base over 7000 m no low cloud | code | public/js/layers/indices.js visibility field |
| Transition to thick fog depends on aerosol activation; NWP model initially struggled until droplet number fixed | 9 | "aerosol growth and activation is the key process" |
| Cloud base = 125 m per C; NOAA 126.3 m per C, cumuliform only | 10 | "this formula only works for cumuliform clouds" |
| Exact LCL accurate to about 5 m; approximations off by hundreds to thousands of meters | 11 | "uncertainty of around 5 m" |
| Marine fog changes follow horizontal temperature advection; liquid water content rises | 12 | "changes in marine fog occurrence correspond well to changes in horizontal temperature advection" |
| NWS pilot advice: check AWC, consider rescheduling, watch freezing fog ice | 13 | "can leave a thin layer of ice on an aircraft" (page text) |
