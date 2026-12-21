# wildfires: claims table

| claim as written | source | short supporting quote |
|---|---|---|
| 1 March 2016 Mekong counts: Terra MODIS 606, Aqua MODIS 361, VIIRS 9,643 by day; 58, 22, 4,608 at night | 1 | Figure 4 panel counts (606 / 9,643 / 361; 58 / 4,608 / 22) |
| VIIRS 375 m found ~3x daytime and ~17x nighttime fire pixels vs 750 m product, 2021, global | 1 | "detected ~3x more daytime fire pixels"; "~17x more nighttime" |
| 85% of nighttime 375 m pixels had no match in 750 m product | 1 | "85% of the VNP14IMG fire pixels had no match" |
| Finer pixels give higher sensitivity to small fires, better perimeter mapping | 1 | "much higher sensitivity to fires of relatively small size" |
| VIIRS first on S-NPP Oct 2011; NOAA-20 2017, NOAA-21 2022; first fires 19 Jan 2012 | 1 | "first deployed ... in October 2011"; "launched in 2017 and 2022" |
| Relies on mid-infrared I4; I4 saturates often; negligible effect on detection but limits FRP | 1 | "Quite often"; "small/negligible effect on the fire detection performance" |
| Low confidence <15 K anomaly; nominal >15 K | 1 | "lower relative temperature anomaly (<15K)"; "strong (>15K)" |
| Imperfections will occur; NRT can have gaps | 1 | "data imperfections can and likely will occur"; "possible coverage gaps" |
| FRP linearly related to fuel consumed, r2 = 0.98, n = 29; FRP vs combustion rate | 2 | "r2 = 0.98, n = 29" |
| About 14% of heat radiated in measurable form | 2 | "radiate 14 +/- 3% of their theoretically available heat yield" |
| Hot fuel bed can add FRP after combustion ceased | 2 | "radiation from the still-hot fuel bed can sometimes contribute" |
| 375 m pixels in one 750 m pixel share same FRP | 1 | "will share the same fractional FRP value in MW" |
| Saturated large fire: pixel output, FRP set to zero | 1 | "their FRP retrievals will be set to zero" |
| Swath ~3,060 km; global coverage every 12 h; 3-4 looks a day mid-latitudes (S-NPP); equator crossing 1:30 | 1 | "full global coverage every 12h ... 3-4 looks a day" |
| Fire Temperature RGB: red small/cool, yellow, white as intensity rises; 3.9 saturates ~500 K; hot fires near 1,400 K | 3 | "saturation ... around 500 K"; "near a maximum of 1400 K" |
| RGB limits: cloud blocks view; arid land can look red | 3 | "False red fires due to land type" |
| GOES frames every 10 min, about 1 h behind | code | public/js/layers/fire.js (slots, 60 min lag) |
| Fire type: vegetation fire, volcano, other static land source, offshore | 1 | "0 = presumed vegetation fire, 1 = active volcano, 2 = other static land source, 3 = offshore" |
| Plume commission errors: night, explosive growth, high scan angle | 1 | "(i) Nighttime detection ... (iii) High scan angle" |
| US perimeters 10 acres and up; planned vs wildfire; Canada, Europe layers | code | fire.js (poly_GISAcres>=10, RX, CWFIS, EFFIS) |
| AirNow Fire and Smoke Map: PM2.5, sensors plus monitors; dial may miss smoke | 11 | "the dial may not reflect smoke" |
| Wildfires up to 25% of US PM2.5, up to half in some western regions | 10 | "up to 25% of PM2.5 ... up to half in some Western regions" |
| Nearly 50 million homes in WUI, +1 million per 3 y | 10 | "nearly 50 million homes ... by 1 million houses every 3 y" |
| HDW index definition, surface and 500 m layer, beats Haines for four fires | 4 | "performs better than the HI for each of the four historical fires" |
| Fire Weather layer = VPD x wind from NOAA GFS | code | public/js/layers/indices.js (id firewx) |
| Watch vs Red Flag Warning meaning | 13 | "Be extremely careful with open flames" (page text) |
| Fire weather seasons +18.7% mean length; 25.3% of vegetated surface, 1979-2013 | 5 | "across 29.6 million km2 (25.3%)"; "18.7% increase" |
| Fire weather increases pervasive 1979-2019; BA up ~50% in some ecoregions 2001-2019; variability | 6 | "increases in BA of ~50% or higher" |
| Human climate change > half of fuel-aridity rise since 1970s; doubled forest fire area since 1984 | 7 | "over half ... doubled the cumulative forest fire area since 1984" |
| Human-started fires 84%, tripled season, 7x area vs lightning, nearly half of area burned | 8 | "accounted for 84% of all wildfires" |
| Global burned area -25% over 18 years, largest in savanna and grassland, agriculture | 9 | "declined by ~25% over the past 18 years" |
| Ready.gov: evacuate immediately, routes, N95 in go bag, WEA, FEMA app | 12 | "Evacuate immediately if authorities tell you to do so." |
