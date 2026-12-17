# Claim table: nasa-gibs

Quotes marked (as returned) are the supporting wording the page-reading tool returned for pages opened in this session. Map-feature claims are checked against the Earthdar copy files in `earthdar/content/copy/` and the previous article text.

| claim as written | source URL | supporting quote (15 words or fewer) |
|---|---|---|
| GIBS puts NASA satellite observations on the web through standard web services; global, full-resolution | https://nasa-gibs.github.io/gibs-api-docs/ | "visualizations of NASA Earth Science observations through standardized web services" |
| GIBS carries more than 1,200 visualizations | https://nasa-gibs.github.io/gibs-api-docs/available-visualizations/ | "over 1200 visualizations" (as returned) |
| New layer steps: define mapping to colors, write generation code, test internally, quality review | https://ntrs.nasa.gov/api/citations/20190033482/downloads/20190033482.pdf | slide text: "Define ICD and Data → RGB Mapping"; "Develop Generation Code"; "Internal Testing"; "Review for quality" |
| Imagery is ingested and normalized, then served by standards-compliant server with storage and catalog | https://ntrs.nasa.gov/api/citations/20190033482/downloads/20190033482.pdf | slide text: "Ingest and Normalization"; "Standards Compliant Visualization Server and APIs" |
| Pre-generated tile pyramid | https://nasa-gibs.github.io/gibs-api-docs/ | "stored as a tile pyramid" (as returned); footnote cites OGC WMTS 1.0.0 |
| OnEarth open source project and MRF, a GDAL-compatible format for fast access | https://github.com/nasa-gibs | "GDAL-compatible file format driver designed for fast access to imagery" |
| Services: WMTS (REST and KVP), WMS 1.1.1 and 1.3.0, TWMS, generic XYZ tile address | https://nasa-gibs.github.io/gibs-api-docs/access-basics/ | "WMS (OGC Web Map Service): Versions 1.1.1 and 1.3.0" (as returned) |
| Four projections: EPSG 4326, 3857, 3413 (Arctic), 3031 (Antarctic) | https://nasa-gibs.github.io/gibs-api-docs/access-basics/ | table of EPSG 4326, 3413, 3031, 3857 (as returned) |
| Tile sets named 250m, 2km, 31.25m, 1km; Web Mercator resampled from geographic | https://nasa-gibs.github.io/gibs-api-docs/available-visualizations/ | "Web Mercator imagery is resampled from geographic imagery" (as returned) |
| Formats JPEG, PNG, vector tiles | https://nasa-gibs.github.io/gibs-api-docs/available-visualizations/ | "jpeg, png, and vnd.mapbox-vector-tile" (as returned) |
| Daily layer takes a date; sub-daily takes date and time; omitted time returns default | https://nasa-gibs.github.io/gibs-api-docs/access-basics/ | "Subdaily layers use YYYY-MM-DDTHH:MI:SSZ" (as returned) |
| Many layers from LANCE within 3.5 hours; standard within 24 hours | https://nasa-gibs.github.io/gibs-api-docs/available-visualizations/ | "within 3.5 hours of observation" (as returned) |
| Some layers extend back to start of a satellite mission | https://nasa-gibs.github.io/gibs-api-docs/available-visualizations/ | "extend from the present back to the beginning of the satellite mission" (as returned) |
| Terra launched 1999; MODIS operating 2000; Aqua 2002 | https://science.nasa.gov/svs/nasas-worldview-two-decades-of-earth-data-3 | "1999: Terra launches"; "2000: MODIS begins operations"; "2002: Aqua launches" (as returned) |
| EOS has run dozens of satellites for more than 20 years, nearly 15 petabytes | https://ntrs.nasa.gov/citations/20190034095 | "nearly 15 Petabytes of data" (as returned) |
| MODIS products among first things GIBS served | https://ntrs.nasa.gov/api/citations/20190033482/downloads/20190033482.pdf | slide: "In the Beginning ... MODIS Collection 5 NRT Atmosphere and Land" |
| 2012 listed as year GIBS became officially operational | https://ntrs.nasa.gov/api/citations/20190033482/downloads/20190033482.pdf | slide: "2012 GIBS Officially Operational" |
| Worldview sits on GIBS as an interactive viewer | https://nasa-gibs.github.io/gibs-api-docs/ | "All visualizations can be viewed through the Worldview application" (as returned) |
| June 5, 2018: all MODIS imagery explorable in Worldview for first time; more than 600 products | https://science.nasa.gov/svs/nasas-worldview-two-decades-of-earth-data-3 | "Jun 5, 2018"; "more than 600 satellite imagery products" (as returned) |
| Dec 2019 AGU posters: over 900 layers, hundreds of parameters | https://ntrs.nasa.gov/api/citations/20190033482/downloads/20190033482.pdf | "over 900 layers representing hundreds of NASA science parameters" |
| Other poster: sub-daily geostationary visualizations; color legends, place names, orbit tracks; Dec 9-13, 2019 AGU | https://ntrs.nasa.gov/citations/20190034095 | "sub-daily geostationary visualizations" (as returned) |
| Authors Cechini, Boller, Baynes, Roberts | https://ntrs.nasa.gov/citations/20190034095 | authors: Matthew Cechini, Ryan Boller, Katie Baynes, Joe Roberts (as returned) |
| Oct 2019 presentation on bringing FIRMS data into GIBS and Worldview | https://ntrs.nasa.gov/citations/20190032007 | "plans to integrate the data into NASA's GIBS public mapping services" (as returned) |
| Nov 17, 2026: Terra to stop science data Dec 1, 2026; off Jan 2027; data remain free | https://science.nasa.gov/blogs/science-news/2026/11/17/nasas-terra-mission-to-end/ | "collecting science data on Dec. 1" (as returned) |
| Terra designed for six years, ran more than four times that | https://science.nasa.gov/blogs/science-news/2026/11/17/nasas-terra-mission-to-end/ | "designed for a six-year mission" (as returned) |
| Earthdar uses GIBS for True Color Earth, Earth at Night, fire layers, flood detection; asks for named layer and date | earthdar/content/technology/nasa-gibs.json (prior text) | "Each one asks GIBS for a specific named layer and date." |
| GOES and Himawari images published through GIBS; newest frame about an hour old | earthdar/content/copy/satellite.json | "processed and published through NASA GIBS ... roughly an hour behind" |
| Sea ice tabs reach Earthdar through GIBS | earthdar/content/copy/sea-ice.json | "All three tabs reach the map through NASA's GIBS image service" |
| Sea temperature: MUR from JPL through GIBS | earthdar/content/copy/sea-temperature.json | "analysis made at NASA's Jet Propulsion Laboratory and delivered through NASA's GIBS" |
| Snow: VIIRS and MODIS snow cover through GIBS | earthdar/content/copy/snow.json | "delivered through NASA's GIBS image service" |
| Floods: ten daily frames, each covers three days, VIIRS or MODIS buttons; clicking shows no details | earthdar/content/copy/floods.json | "The timeline holds ten daily pictures"; "Clicking a patch shows no flood details" |
| Colors assigned by layer mapping (so values cannot be read back) | https://ntrs.nasa.gov/api/citations/20190033482/downloads/20190033482.pdf | slide: "Define ICD and Data → RGB Mapping" |
| Each layer has a fixed period such as daily or monthly | https://nasa-gibs.github.io/gibs-api-docs/available-visualizations/ | "Period value, such as daily or monthly" (as returned) |
| Web Mercator ends at about 85 degrees; polar projections cover only polar regions | https://nasa-gibs.github.io/gibs-api-docs/access-basics/ | 3857 extent "-85.051129 ... 85.051129"; 3413 "38.807151,90" (as returned) |
| Heavy cloud hides the ground on flood page | earthdar/content/copy/floods.json | "These instruments cannot see through cloud" |
