# Claim table: nasa-firms-active-fires

Quotes marked (as returned) are the supporting wording the page-reading tool returned for pages opened in this session. Quotes from the MODIS user guide were read directly from the downloaded PDF text. Map-feature claims are checked against `earthdar/content/copy/wildfires.json`.

| claim as written | source URL | supporting quote (15 words or fewer) |
|---|---|---|
| FIRMS distributes detections as maps, email alerts, downloads, web services | https://firms.modaps.eosdis.nasa.gov/ | "Online maps, email alerts, analysis-ready data, and web services" (as returned) |
| Global detections within 3 hours; real time for U.S. and Canada | https://firms.modaps.eosdis.nasa.gov/ | "within 3 hours of satellite observation" (as returned) |
| Users in over 160 countries (2019 paper) | https://ntrs.nasa.gov/citations/20190032007 | "users in over 160 countries" (as returned) |
| MODIS and VIIRS NRT data do not distinguish fires from other heat sources | earthdar/content/technology/nasa-firms-active-fires.json (prior text) | "do not tell these apart" |
| Contextual algorithm using mid-infrared emission; classes missing, cloud, water, non-fire, fire, unknown | https://lpdaac.usgs.gov/documents/1005/MOD14_User_Guide_V61.pdf | "exploits the strong emission of mid-infrared radiation from fires" |
| Background estimated from valid neighbors in a window; 4 micrometer and 4-11 micrometer difference tests | https://lpdaac.usgs.gov/documents/1005/MOD14_User_Guide_V61.pdf | "both 4 µm brightness temperature and the 4 and 11 µm brightness temperature difference depart" |
| Tests reject sun glint, desert boundaries, water mask errors, small forest clearings | https://lpdaac.usgs.gov/documents/1005/MOD14_User_Guide_V61.pdf | "false detections caused by sun glint, desert boundaries, errors in the water mask" |
| MODIS detects fires about 1,000 m2; a tenth of that in very good conditions; about 50 m2 in pristine | https://lpdaac.usgs.gov/documents/1005/MOD14_User_Guide_V61.pdf | "routinely detect both flaming and smoldering fires ~1000 m2 in size" |
| 1 km MODIS pixels | https://lpdaac.usgs.gov/documents/1005/MOD14_User_Guide_V61.pdf | "too small or too cool to be detected in the 1 km2 MODIS footprint" |
| Confidence 0-100 percent; low under 30, nominal 30 to 80, high 80 and above | https://lpdaac.usgs.gov/documents/1005/MOD14_User_Guide_V61.pdf | Table 11: "0% <= C < 30% low; 30% <= C < 80% nominal; 80% <= C <= 100% high" |
| VIIRS 375 m algorithm uses channels I1-I5 plus M13; follows MODIS approach with added tests | https://viirsland.gsfc.nasa.gov/Products/NASA/FireESDR.html | "uses VIIRS channels I1-I5 plus M13 to detect sub-pixel fires" (as returned) |
| Responds to smaller fires than 1 km products; better large-fire perimeters | https://viirsland.gsfc.nasa.gov/Products/NASA/FireESDR.html | "responds to smaller fires than ~1 km products" (as returned) |
| 750 m product replicates MODIS Collection 6 algorithm for continuity | https://viirsland.gsfc.nasa.gov/Products/NASA/FireESDR.html | "a replica of the MODIS Collection 6 algorithm" |
| Suomi NPP crossing near 1:30 a.m. and p.m.; global fire activity about every 12 hours or less | https://viirsland.gsfc.nasa.gov/Products/NASA/FireESDR.html | "roughly every 12 hours or less at the ~1:30 am/pm overpass times" |
| NOAA-21 half an orbit (about 50 minutes) ahead of NOAA-20, Suomi NPP between; complete global coverage twice daily | https://www.nesdis.noaa.gov/news/noaa-21-operational | "half an orbit (about 50 minutes) ahead of NOAA-20" (as returned) |
| GOES 3.9 micrometer band best for fire | https://www.nesdis.noaa.gov/our-satellites/currently-flying/goes-east-west/advanced-baseline-imager-abi | "most useful for fire detection" (as returned) |
| FIRMS geostationary fire detections June 25, 2024 | https://wiki.earthdata.nasa.gov/spaces/FIRMS/pages/32079892/Fire+Information+for+Resource+Management+System+FIRMS | "Jun 25, 2024: Geostationary active fire detection data added" (as returned) |
| Terra launched Dec 18, 1999; Aqua May 4, 2002 | https://lpdaac.usgs.gov/documents/1005/MOD14_User_Guide_V61.pdf | "18 December 1999 and 4 May 2002, respectively" |
| Terra MODIS began data Feb 2000; calibration problems until early Nov 2000 | https://lpdaac.usgs.gov/documents/1005/MOD14_User_Guide_V61.pdf | "first began acquiring data in February 2000, crosstalk and calibration remained problematic until early November 2000" |
| About 2006 FIRMS developed and launched by UMD; UN FAO and NASA Applied Sciences funding | https://ntrs.nasa.gov/citations/20190032007 | "2006: Developed by the University of Maryland and launched" (as returned) |
| Suomi NPP launched Oct 28, 2011 | https://science.nasa.gov/mission/suomi-npp | "Launch date: October 28, 2011" (as returned) |
| VIIRS fire collection available from Jan 19, 2012 | https://viirsland.gsfc.nasa.gov/Products/NASA/FireESDR.html | "available from January 19, 2012 onward" (as returned) |
| 2012: FIRMS integrated into NASA LANCE | https://firms.modaps.eosdis.nasa.gov/ | "Transitioned to NASA LANCE in 2012" (as returned) |
| 2014 Schroeder, Oliva, Giglio, Csiszar published VIIRS 375 m algorithm | https://geog.umd.edu/node/10891 | "Year: 2014 ... The New VIIRS 375 m Active Fire Detection Data Product" (as returned) |
| NOAA-20 (JPSS-1) launched Nov 18, 2017 on Delta II from Vandenberg | https://www.nasa.gov/news-release/nasa-launches-noaa-weather-satellite-aboard-united-launch-alliance-rocket-to-improve-forecasts/ | "Nov 18, 2017"; "United Launch Alliance Delta II" (as returned) |
| NOAA funds and manages; NASA builds instruments and spacecraft and launches; JPSS-1 had five instruments | https://www.nasa.gov/news-release/nasa-launches-noaa-weather-satellite-aboard-united-launch-alliance-rocket-to-improve-forecasts/ | "NOAA funds and manages the program"; "Instruments on JPSS-1: five" (as returned) |
| Aug 16, 2020 Aqua formatter-multiplexer failure; about two weeks lost; direct-broadcast products | https://lpdaac.usgs.gov/documents/1005/MOD14_User_Guide_V61.pdf | "failure of the Aqua formatter-multiplexer unit (FMU) on 16 August 2020" |
| FIRMS US/Canada prototype Jan 9, 2021; joint with USDA Forest Service | https://wiki.earthdata.nasa.gov/spaces/FIRMS/pages/32079892/Fire+Information+for+Resource+Management+System+FIRMS | "Jan 9, 2021: FIRMS US/Canada prototype released" (as returned) |
| NOAA-21 launched Nov 10, 2022; fully operational per article dated Nov 8, 2023 | https://www.nesdis.noaa.gov/news/noaa-21-operational | "NOAA-21 is now fully operational" (as returned) |
| NOAA-21 VIIRS fire data on FIRMS Feb 8, 2024 | https://wiki.earthdata.nasa.gov/spaces/FIRMS/pages/32079892/Fire+Information+for+Resource+Management+System+FIRMS | "Feb 8, 2024: NOAA-21 VIIRS active fire data made available" (as returned) |
| Feb 28, 2025 static thermal anomalies data to help tell vegetation from non-vegetation fires | https://wiki.earthdata.nasa.gov/spaces/FIRMS/pages/32079892/Fire+Information+for+Resource+Management+System+FIRMS | "Static thermal anomalies data added to help distinguish vegetation from non-vegetation fires" (as returned) |
| Nov 17, 2026 NASA announced Terra science data ends Dec 1, 2026; aging systems and drifting orbit | https://science.nasa.gov/blogs/science-news/2026/11/17/nasas-terra-mission-to-end/ | "aging" systems and drifting orbit; stop "collecting science data on Dec. 1" (as returned) |
| Dots from FIRMS using VIIRS on NOAA-20 and NOAA-21; about 375 m pixels; hotspot at pixel center | earthdar/content/copy/wildfires.json | "using the VIIRS sensors on the NOAA-20 and NOAA-21 satellites" |
| Colors: yellow small, red stronger, darkest red 300 MW or more; legend from 5 MW; above 80 MW lots of fuel | earthdar/content/copy/wildfires.json | "The legend starts at 5 MW" |
| Last 24 hours by default, 3 or 12 hours; rebuilt hourly; browser checks every 15 minutes | earthdar/content/copy/wildfires.json | "We rebuild the dot data every hour and show the last 3, 12 or 24 hours" |
| GOES fire temperature picture about every 10 minutes, about an hour behind | earthdar/content/copy/wildfires.json | "arrives about every 10 minutes, roughly an hour behind real time" |
| U.S. perimeters for fires of 10 acres or more, checked every 15 minutes | earthdar/content/copy/wildfires.json | "boundaries for fires of 10 acres or more, checked every 15 minutes" |
| A polar orbiter sees a spot a couple of times a day; clouds, smoke, canopy hide fires | earthdar/content/copy/wildfires.json | "any single spot is seen only a couple of times a day" |
| Detection under canopy probably very low; coal seams generally not detected | https://lpdaac.usgs.gov/documents/1005/MOD14_User_Guide_V61.pdf | "unknown but probably very low"; coal seams "In general, no." |
| Early MODIS false alarms in small Amazon clearings, reduced in Collection 6 | https://lpdaac.usgs.gov/documents/1005/MOD14_User_Guide_V61.pdf | "small clearings within rainforest were a source of persistent false alarms in the Amazon" |
| NRT data not considered science quality | https://developers.google.com/earth-engine/datasets/catalog/FIRMS | "are not considered to be of science quality" (as returned) |
