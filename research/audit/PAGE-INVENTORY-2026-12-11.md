# Earthdar page inventory, 2026-12-11

Made for the decision: cut the site to a small core before asking AdSense for a new review. Sources: live crawl of all 220 map pages (tools/page-data-check.mjs), text measurements of the generated pages, the live ad list (data/site.json), sitemap counts.

## What is in the sitemaps: 8,452 URLs

| Family | Pages | Risk | Proposal |
|---|---:|---|---|
| Maps and tools (the home page tiles) | 220 | the product | Keep a core of 13 now; the rest return in batches |
| Category pages + home + static pages | 25 | thin listing pages | Fold the 9 category pages into the home page for now |
| City radar pages (/radar/<city>) | 325 | HIGH: one page per city that all lead to the same radar (doorway pattern) | Remove; the radar's own city search does the job |
| Sunrise-sunset, sky tonight, fishing times, time, time difference (per city / pair) | 1,524 | HIGH: same template for every city | Remove |
| Tap water by ZIP/city (/tap-water/...) | 994 | HIGH: templated pages from public data | Remove; keep the one national map |
| Growing zone by ZIP/city | 1,000 | HIGH: templated pages from public data | Remove; keep the one map |
| Speed camera + license plate camera lists | 1,002 | HIGH: lists from OpenStreetMap per area | Remove; keep the one map each later |
| Satellite passes + northern/southern lights by city | 169 | MEDIUM-HIGH: per-city template | Remove; keep the tool pages |
| Eclipse and meteor shower pages | 162 | MEDIUM: real events, templated text | Hold back; bring back with real write-ups |
| Technology explainers (/technology) | 47 | GOOD base: 240-440 words each, one per data source | Keep 8 that match the core, expand each to 800+ words |
| Translated copies (13 languages) | 7,202 | HIGH: 2,990 are in the sitemap; 110 pages have copies whose title and description are still English under /es/, /de/, ... | Remove all until a language is fully, properly translated |

The 220 maps plus home and category pages are about 2.7% of what Google was given. The rest are city, ZIP and translated copies.

## Draft CORE (13 maps, edit freely)

Picked because each works today, has real data on screen, can carry ads (data licenses allow it), and none duplicates another.

- **radar**: the hero: live precipitation, 1,700 words of text
- **satellite**: live cloud imagery, distinct data
- **wind**: forecast winds, distinct data
- **temperature**: forecast temperatures, distinct data
- **earthquakes**: USGS live feed, high search interest
- **wildfires**: NASA FIRMS live fire detections (86,808 hotspots, data 14 h old today because GitHub ran the job late)
- **hurricanes**: NHC and JTWC storms; 2 active storms today (seasonal)
- **aurora**: NOAA OVATION forecast, live
- **air-quality**: live station network
- **waves**: NOAA wave model
- **iss-tracker**: live satellite position
- **moon-phase**: interactive tool, own text
- **star-map**: interactive tool, own text

Together with: home, About, Contact, Privacy, Terms, Sources, the Technology hub and 8 expanded explainers.

## All 220 maps

`now` = live check today (OK, CHECK = very little data in the opening view or a feed warning, EMPTY, BUG). `data%` = share of the picture that changes when the data layers are hidden. `words` = text under the map. `shared%` = share of that text found word for word on 3 or more other pages.

| tier | slug | category | tag | now | data% | words | shared% | ads on |
|---|---|---|---|---|---:|---:|---:|---|
| CORE | air-quality | air | Live | OK | 5.21 | 1109 | 81 | yes |
| CORE | earthquakes | hazards | Live | OK | 15.22 | 835 | 77 | yes |
| CORE | hurricanes | hazards | Live | OK | 13.43 | 1046 | 77 |  |
| CORE | wildfires | hazards | Live | OK | 18.98 | 1113 | 71 | yes |
| CORE | waves | ocean | Forecast | OK | 27.21 | 827 | 89 | yes |
| CORE | aurora | space | Forecast | OK | 20.65 | 561 | 60 | yes |
| CORE | iss-tracker | space | Live | CHECK | 0.39 | 368 | 71 | yes |
| CORE | moon-phase | space | Live | OK |  | 322 | 0 | yes |
| CORE | star-map | space | Live | OK |  | 343 | 0 | yes |
| CORE | radar | weather | Live | OK | 22.9 | 1729 | 82 | yes |
| CORE | satellite | weather | Live | OK | 25.42 | 1036 | 88 | yes |
| CORE | temperature | weather | Forecast | OK | 19.63 | 588 | 88 | yes |
| CORE | wind | weather | Forecast | OK | 29.33 | 924 | 86 | yes |
| LATER | air-quality-forecast | air | Forecast | OK | 20.04 | 820 | 61 |  |
| LATER | air-quality-sensors | air | Live | OK | 3.51 | 571 | 86 | yes |
| LATER | canada-air-quality-forecast | air | Live | OK | 37.21 | 1292 | 91 |  |
| LATER | no2-map | air | Daily | OK | 30.77 | 660 | 74 | yes |
| LATER | pollen-map | air | Forecast | CHECK | 0.41 | 615 | 52 |  |
| LATER | singapore-air-quality | air | Live | CHECK | 0.78 | 578 | 91 |  |
| LATER | smoke-and-dust | air | Daily | CHECK | 17.18 | 1088 | 90 | yes |
| LATER | wildfire-smoke | air | Daily | EMPTY | 0.05 | 1092 | 82 | yes |
| LATER | africa-countries-map | earth | Static | OK | 20.78 | 235 | 93 |  |
| LATER | airports-of-the-world-map | earth | Static | OK | 3.22 | 169 | 10 |  |
| LATER | antipodes-map | earth | Tool | CHECK | 0.17 | 150 | 4 |  |
| LATER | aquifers | earth | Static | OK | 9.49 | 543 | 55 |  |
| LATER | area-code-map | earth | Static | OK | 12.23 | 320 | 35 |  |
| LATER | asia-countries-map | earth | Static | OK | 20.52 | 235 | 93 |  |
| LATER | california-reservoir-levels | earth | Static | CHECK | 0.81 | 173 | 7 |  |
| LATER | climate-zones-map | earth | Static | OK | 8.95 | 173 | 6 |  |
| LATER | congressional-district-map | earth | Static | OK | 17 | 205 | 3 |  |
| LATER | continents-and-oceans | earth | Static | OK | 10.2 | 237 | 50 |  |
| LATER | cost-of-living-by-country | earth | Static | OK | 9.05 | 315 | 6 |  |
| LATER | cost-of-living-by-state | earth | Static | OK | 17.62 | 144 | 25 |  |
| LATER | countries-map | earth | Static | OK | 10.29 | 348 | 88 |  |
| LATER | currency-map | earth | Live | OK | 9.25 | 359 | 3 |  |
| LATER | distance-between-cities | earth | Tool | CHECK | 0.42 | 181 | 3 |  |
| LATER | elevation | earth | Height | OK | 19.35 | 417 | 81 | yes |
| LATER | europe-countries-map | earth | Static | OK | 30.61 | 235 | 93 |  |
| LATER | flight-duration-map | earth | Tool | OK | 8.44 | 180 | 2 |  |
| LATER | flight-path-map | earth | Tool | OK | 7.07 | 217 | 2 |  |
| LATER | flu-activity-by-state | earth | Static | OK | 16.44 | 165 | 16 |  |
| LATER | frost-dates | earth | US | OK | 11.18 | 523 | 0 | yes |
| LATER | gas-prices-by-state | earth | Static | OK | 17.59 | 191 | 14 |  |
| LATER | glaciers | earth | Static | OK | 19.44 | 823 | 78 |  |
| LATER | growing-zones | earth | US | OK | 7.79 | 572 | 0 | yes |
| LATER | highest-points-by-state-map | earth | Static | CHECK | 0.69 | 175 | 7 |  |
| LATER | hot-springs-map | earth | Static | OK | 2.03 | 191 | 7 |  |
| LATER | india-states-map | earth | Static | OK | 12.96 | 132 | 15 |  |
| LATER | land-cover | earth | Static | OK | 9.06 | 470 | 63 | yes |
| LATER | latitude-longitude-finder | earth | Tool | OK | 19.74 | 147 | 4 |  |
| LATER | lyme-disease-map | earth | Static | OK | 16.02 | 180 | 8 |  |
| LATER | measles-cases-by-state | earth | Static | OK | 17.33 | 156 | 17 |  |
| LATER | minimum-wage-by-state | earth | Static | OK | 13.7 | 171 | 18 |  |
| LATER | national-parks-checklist | earth | Static | CHECK | 0.63 | 141 | 8 |  |
| LATER | night-lights | earth | Daily | OK | 4.82 | 560 | 84 | yes |
| LATER | north-america-countries-map | earth | Static | OK | 20.23 | 232 | 92 |  |
| LATER | nuclear-power-plants-map | earth | Static | CHECK | 1.4 | 183 | 6 |  |
| LATER | oceania-countries-map | earth | Static | OK | 6.86 | 233 | 91 |  |
| LATER | power-plants-map | earth | Static | OK | 3.68 | 220 | 7 |  |
| LATER | property-tax-rates-by-state | earth | Static | OK | 17.67 | 167 | 20 |  |
| LATER | rent-by-state | earth | Static | OK | 17.56 | 124 | 29 |  |
| LATER | sea-level-rise-map | earth | Static | CHECK | 1.27 | 182 | 2 |  |
| LATER | ski-resorts-map | earth | Static | OK | 14.57 | 182 | 8 |  |
| LATER | solar-farms-map | earth | Static | CHECK | 0.4 | 158 | 9 |  |
| LATER | south-america-countries-map | earth | Static | OK | 14.4 | 233 | 93 |  |
| LATER | stadiums-map | earth | Static | OK | 2.07 | 181 | 9 |  |
| LATER | storm-reports-map | earth | Static | OK | 6.61 | 194 | 6 |  |
| LATER | tectonic-plates | earth | Static | CHECK | 1.13 | 727 | 90 | yes |
| LATER | terrain | earth | 3D | OK | 81.57 | 413 | 82 | yes |
| LATER | time-zones | earth | Live | OK | 15.38 | 661 | 85 | yes |
| LATER | topographic-map | earth | Topo | OK | 65.2 | 414 | 82 | yes |
| LATER | tornado-history-map | earth | Static | OK | 17.31 | 208 | 3 |  |
| LATER | travel-advisories | earth | Live | OK | 9.84 | 326 | 2 |  |
| LATER | true-color-earth | earth | Daily | OK | 18.19 | 448 | 69 | yes |
| LATER | true-size-of-countries | earth | Tool | OK | 4.84 | 158 | 2 |  |
| LATER | us-14ers-map | earth | Static | CHECK | 1.28 | 208 | 6 |  |
| LATER | us-lake-levels-map | earth | Static | OK | 1.59 | 188 | 8 |  |
| LATER | us-national-parks-map | earth | Static | CHECK | 0.64 | 180 | 9 |  |
| LATER | us-presidential-election-results-map | earth | Static | OK | 17.59 | 186 | 12 |  |
| LATER | us-states-and-capitals | earth | Static | OK | 17.59 | 133 | 10 |  |
| LATER | wastewater-virus-levels-by-state | earth | Static | OK | 17.57 | 163 | 17 |  |
| LATER | wind-farms-map | earth | Static | CHECK | 1.07 | 169 | 9 |  |
| LATER | zip-code-map | earth | Static | OK | 4.91 | 209 | 2 |  |
| LATER | africa-weather-warnings | hazards | Live | CHECK | 0.9 | 1508 | 94 |  |
| LATER | asia-weather-warnings | hazards | Live | OK | 9.67 | 1180 | 94 |  |
| LATER | australia-bushfire-hotspots | hazards | Live | CHECK | 0.91 | 764 | 90 |  |
| LATER | australia-bushfires | hazards | Live | CHECK | 1.21 | 863 | 90 |  |
| LATER | avalanche-danger | hazards | Daily | CHECK | 5.77 | 522 | 67 |  |
| LATER | biggest-earthquake-this-week | hazards | Week | CHECK | 0.72 | 836 | 73 | yes |
| LATER | canada-weather-alerts | hazards | Live | OK | 1.58 | 1064 | 89 | yes |
| LATER | disaster-alerts | hazards | Live | CHECK | 0.17 | 1225 | 92 |  |
| LATER | drought-map | hazards | 10 Days | OK | 3.37 | 1247 | 85 |  |
| LATER | europe-gauges | hazards | Live | OK | 3.73 | 846 | 92 |  |
| LATER | europe-lightning | hazards | Live | EMPTY | 0.03 | 1012 | 95 |  |
| LATER | europe-weather-warnings | hazards | Live | OK | 5.2 | 1149 | 83 |  |
| LATER | fire-perimeters | hazards | Live | BUG | 0.02 | 984 | 71 | yes |
| LATER | fire-weather | hazards | Forecast | OK | 34.86 | 1267 | 85 | yes |
| LATER | floods | hazards | Daily | CHECK | 3.02 | 1284 | 91 |  |
| LATER | heat-stress | hazards | Forecast | OK | 9.29 | 453 | 87 | yes |
| LATER | india-weather-alerts | hazards | Live | CHECK | 1.2 | 1052 | 94 |  |
| LATER | japan-earthquakes | hazards | Live | CHECK | 0.19 | 1125 | 83 |  |
| LATER | japan-landslide-flood-risk | hazards | Live | EMPTY | 0 | 944 | 86 |  |
| LATER | japan-weather-warnings | hazards | Live | OK | 1.83 | 1138 | 86 |  |
| LATER | landslide-risk | hazards | Static | OK | 29.54 | 964 | 81 |  |
| LATER | latin-america-weather-warnings | hazards | Live | OK | 3.51 | 1091 | 95 |  |
| LATER | lightning-map | hazards | Live | CHECK | 0.16 | 966 | 91 |  |
| LATER | natural-events | hazards | Live | CHECK | 0.11 | 755 | 89 |  |
| LATER | new-zealand-hazards | hazards | Live | CHECK | 1.25 | 1064 | 93 | yes |
| LATER | north-america-weather-warnings | hazards | Live | OK | 1.57 | 979 | 94 |  |
| LATER | oceania-weather-warnings | hazards | Live | OK | 4.54 | 1440 | 94 |  |
| LATER | pfas-map | hazards | US | OK | 4.26 | 614 | 0 | yes |
| LATER | river-levels | hazards | Live | OK | 7.56 | 1023 | 91 | yes |
| LATER | severe-weather-outlook | hazards | Live | CHECK | 0.09 | 1195 | 46 | yes |
| LATER | tap-water | hazards | US | OK | 4.26 | 552 | 0 | yes |
| LATER | tsunami-alerts | hazards | Live | CHECK | 1.36 | 639 | 88 | yes |
| LATER | typhoon-tracker | hazards | Live | EMPTY | 1 | 1832 | 92 |  |
| LATER | uk-weather-warnings | hazards | Live | EMPTY | 0 | 1433 | 93 |  |
| LATER | us-drought-monitor | hazards | Weekly | OK | 9.92 | 1632 | 94 | yes |
| LATER | us-faults | hazards | Static | EMPTY | 0 | 610 | 64 | yes |
| LATER | volcanic-so2 | hazards | Daily | CHECK | 0.47 | 593 | 64 | yes |
| LATER | volcanoes | hazards | Live | OK | 3.26 | 834 | 88 | yes |
| LATER | weather-alerts | hazards | Live | EMPTY | 0.01 | 1045 | 88 | yes |
| LATER | weather-warnings | hazards | Live | OK | 2.61 | 1115 | 92 |  |
| LATER | buoys | ocean | Live | OK | 1.56 | 1162 | 90 | yes |
| LATER | canada-tides | ocean | Click | CHECK | 1.44 | 789 | 80 |  |
| LATER | chlorophyll | ocean | Daily | OK | 29.5 | 638 | 87 | yes |
| LATER | coral-bleaching | ocean | Daily | OK | 7.5 | 826 | 70 | yes |
| LATER | highest-waves-right-now | ocean | Live | CHECK | 0.18 | 1013 | 73 | yes |
| LATER | marine-heatwaves | ocean | Daily | OK | 39.42 | 513 | 55 | yes |
| LATER | queensland-waves | ocean | Live | CHECK | 0.68 | 701 | 78 |  |
| LATER | salinity | ocean | Daily | OK | 30.94 | 401 | 67 | yes |
| LATER | sea-ice | ocean | Daily | OK | 57.07 | 640 | 86 | yes |
| LATER | sea-temperature | ocean | Daily | OK | 34.56 | 767 | 66 | yes |
| LATER | seafloor-depth | ocean | Static | OK | 43.8 | 644 | 63 |  |
| LATER | seafloor-surveys | ocean | Static | OK | 19.99 | 348 | 36 |  |
| LATER | surf | ocean | Click | OK | 25.63 | 1060 | 90 | yes |
| LATER | swell | ocean | Forecast | OK | 17.01 | 719 | 88 | yes |
| LATER | tides | ocean | Click | OK | 2.67 | 1037 | 82 | yes |
| LATER | world-tides | ocean | Click | OK | 1.56 | 817 | 89 |  |
| LATER | ground-stations | radio | Live | OK | 2.65 | 231 | 44 | yes |
| LATER | ham-radio-spots | radio | Live | BUG | 13.98 | 367 | 5 |  |
| LATER | radio-propagation | radio | Live | OK | 21.88 | 549 | 34 |  |
| LATER | tropo-ducting | radio | Forecast | OK | 33.5 | 363 | 6 |  |
| LATER | day-night | space | Live | OK | 42.66 | 564 | 84 | yes |
| LATER | meteor-showers | space | Calendar | OK | 22.21 | 725 | 47 | yes |
| LATER | ozone-layer | space | Daily | CHECK | 81.62 | 318 | 6 | yes |
| LATER | rocket-launches | space | Live | OK | 11.22 | 653 | 40 |  |
| LATER | satellite-passes | space | Live | OK |  | 828 | 0 | yes |
| LATER | satellites | space | Live | CHECK | 0.37 | 167 | 56 | yes |
| LATER | solar-eclipses | space | Static | OK | 15.32 | 460 | 37 | yes |
| LATER | solar-system | space | Live | OK |  | 352 | 0 | yes |
| LATER | stargazing | space | Forecast | OK | 17.57 | 825 | 78 | yes |
| LATER | starlink-train | space | Live | OK |  | 670 | 0 | yes |
| LATER | stratosphere | space | Daily | OK | 15.72 | 393 | 7 | yes |
| LATER | sunrise-sunset-moon | space | Click | CHECK | 0.18 | 347 | 55 | yes |
| LATER | airport-delays-map | transport | Live | CHECK | 0.07 | 675 | 64 |  |
| LATER | airport-weather | transport | Live | OK | 10.17 | 961 | 79 | yes |
| LATER | flights | transport | Live | OK | 2.69 | 624 | 47 | yes |
| LATER | license-plate-cameras | transport | Map | OK | 8.83 | 696 | 29 |  |
| LATER | public-transport | transport | Live | OK | 6.08 | 461 | 41 |  |
| LATER | ships | transport | Live | CHECK | 1.26 | 464 | 48 | yes |
| LATER | speed-cameras | transport | Map | OK | 6.86 | 660 | 30 |  |
| LATER | traffic | transport | Live | EMPTY | 0.77 | 225 | 75 |  |
| LATER | traffic-cameras | transport | Live | OK | 13.05 | 328 | 83 |  |
| LATER | trains | transport | Live | CHECK | 0.74 | 554 | 34 |  |
| LATER | canada-lightning-map | weather | Live | EMPTY | 0 | 991 | 94 |  |
| LATER | canada-weather-forecast-map | weather | Live | CHECK | 54.82 | 1054 | 90 |  |
| LATER | clouds | weather | Forecast | OK | 16.68 | 869 | 84 | yes |
| LATER | coldest-place-on-earth | weather | Live | CHECK | 0.71 | 899 | 70 | yes |
| LATER | europe-satellite | weather | Live | OK | 87.39 | 1023 | 94 |  |
| LATER | feels-like | weather | Forecast | OK | 19.6 | 676 | 90 | yes |
| LATER | flash-flood-map | weather | Live | OK | 23.95 | 660 | 91 |  |
| LATER | fog-visibility | weather | Forecast | OK | 21.73 | 964 | 91 | yes |
| LATER | hd-radar | weather | Live | OK | 2.15 | 1830 | 83 | yes |
| LATER | hong-kong-weather | weather | Forecast | EMPTY | 0 | 392 | 64 |  |
| LATER | hottest-place-on-earth | weather | Live | OK | 5.31 | 886 | 72 | yes |
| LATER | humidity | weather | Forecast | OK | 19.99 | 453 | 86 | yes |
| LATER | infrared-satellite | weather | Live | OK | 25.67 | 1006 | 89 | yes |
| LATER | japan-satellite | weather | Live | CHECK | 87.45 | 1045 | 94 |  |
| LATER | jet-stream | weather | Forecast | OK | 30.62 | 458 | 84 | yes |
| LATER | pressure | weather | Forecast | OK | 40.22 | 572 | 86 | yes |
| LATER | rain-forecast | weather | Forecast | OK | 3.72 | 984 | 89 | yes |
| LATER | rain-totals-map | weather | Live | OK | 8.79 | 551 | 90 |  |
| LATER | rainiest-place-on-earth | weather | 24 h | OK | 12.13 | 1046 | 67 | yes |
| LATER | singapore-weather | weather | Live | OK | 1.79 | 600 | 88 |  |
| LATER | snow | weather | Daily | CHECK | 27.78 | 618 | 74 | yes |
| LATER | snow-depth-map | weather | Daily | OK | 7.58 | 599 | 78 |  |
| LATER | snow-level | weather | Forecast | OK | 86.69 | 1041 | 90 | yes |
| LATER | snowfall-forecast | weather | Forecast | OK | 23.12 | 1185 | 70 | yes |
| LATER | snowiest-place-on-earth | weather | 24 h | OK | 2.44 | 814 | 65 | yes |
| LATER | temperature-now | weather | Live | OK | 12.37 | 557 | 91 | yes |
| LATER | thunderstorm-risk | weather | Forecast | OK | 16.67 | 1385 | 85 | yes |
| LATER | upper-air | weather | Forecast | OK | 46.27 | 461 | 84 | yes |
| LATER | weather-forecast | weather | Click | OK | 24.43 | 1076 | 92 | yes |
| LATER | weather-outlook-8-14-day | weather | Daily | OK | 17.67 | 663 | 79 |  |
| LATER | weather-stations | weather | Live | OK | 12.07 | 1083 | 93 | yes |
| LATER | white-christmas | weather | Dec 25 | OK | 9.3 | 3080 | 13 |  |
| LATER | wind-gusts | weather | Forecast | OK | 27.87 | 466 | 87 | yes |
| LATER | wind-now | weather | Live | OK | 9.68 | 669 | 91 | yes |
| LATER | windiest-place-on-earth | weather | Live | CHECK | 0.23 | 731 | 64 | yes |
| LATER | winter-storm-severity-map | weather | Live | OK | 2.85 | 523 | 80 |  |
| LATER | australia-weather-radar | weather-radar | Satellite | OK | 3.59 | 2125 | 90 | yes |
| LATER | brazil-weather-radar | weather-radar | Satellite | OK | 5.06 | 1076 | 87 | yes |
| LATER | canada-weather-radar | weather-radar | Live | OK | 5.63 | 1549 | 90 | yes |
| LATER | europe-weather-radar | weather-radar | Live | OK | 16.61 | 1564 | 87 | yes |
| LATER | france-weather-radar | weather-radar | Live | OK | 5.36 | 1233 | 91 | yes |
| LATER | germany-weather-radar | weather-radar | Live | OK | 10.8 | 1393 | 89 | yes |
| LATER | india-weather-radar | weather-radar | Satellite | CHECK | 0.81 | 1787 | 90 | yes |
| LATER | ireland-weather-radar | weather-radar | Live | CHECK | 0.45 | 1371 | 93 | yes |
| LATER | italy-weather-radar | weather-radar | Live | OK | 8.3 | 1208 | 93 | yes |
| LATER | japan-weather-radar | weather-radar | Live | OK | 4.04 | 2187 | 91 | yes |
| LATER | malaysia-weather-radar | weather-radar | Live | OK | 7.01 | 782 | 85 | yes |
| LATER | mexico-weather-radar | weather-radar | Satellite | OK | 1.82 | 1071 | 88 | yes |
| LATER | netherlands-weather-radar | weather-radar | Live | OK | 10.36 | 1062 | 92 | yes |
| LATER | philippines-weather-radar | weather-radar | Live | OK | 2.38 | 584 | 82 | yes |
| LATER | spain-weather-radar | weather-radar | Live | CHECK | 0.13 | 1217 | 93 | yes |
| LATER | taiwan-weather-radar | weather-radar | Live | OK | 10.14 | 566 | 85 | yes |
| LATER | uk-weather-radar | weather-radar | Live | OK | 2.05 | 1425 | 89 | yes |
| LATER | us-weather-radar | weather-radar | Live | OK | 3.68 | 2014 | 78 | yes |
| hidden | ev-charging | transport | Map | BUG | 0 |  |  |  |
