// SEO copy that is too long for src/catalog.js: the "About this map" text, the FAQ and the data credits shown under every map.
// build-pages.mjs reads it; nothing here is drawn on the map itself (the About section sits below the map, closed by default).
// Rules: 2-4 plain sentences per map, American English, no claims the data cannot back (no "no ads": ads may come later), no explainer text on the map.

import { SEASONAL } from "./seasonal.js";
import { GARDEN } from "./garden.js";
import { SEVERE } from "./severe.js";
import { WATER } from "./water.js";
import { CAMERAS } from "./cameras.js";
import { WORLDSTATS } from "./worldstats-text.js";

/** the credit line "Data from ..." of a layer: [text, url] (the same sources as public/sources.html) */
export const CREDITS = {
  radar: ["LibreWXR (NOAA, ECCC, EUMETNET OPERA, JMA and other national radars)", "https://librewxr.net"],
  hdradar: ["NOAA / National Weather Service, Environment and Climate Change Canada, Deutscher Wetterdienst and the Japan Meteorological Agency"],
  satellite: ["NOAA GOES and JMA Himawari through NASA GIBS", "https://earthdata.nasa.gov/gibs"],
  infrared: ["NOAA GOES and JMA Himawari through NASA GIBS", "https://earthdata.nasa.gov/gibs"],
  satrain: ["NASA IMERG through NASA GIBS", "https://earthdata.nasa.gov/gibs"],
  snow: ["NASA MODIS through NASA GIBS", "https://earthdata.nasa.gov/gibs"],
  clouds: ["NASA GIBS satellite imagery", "https://earthdata.nasa.gov/gibs"],
  forecast: ["MET Norway Locationforecast (CC BY 4.0)", "https://api.met.no"],
  wind: ["NOAA / NCEP Global Forecast System (GFS)", "https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast"],
  quakes: ["USGS and EMSC", "https://earthquake.usgs.gov"],
  storms: ["NOAA NCEI IBTrACS", "https://www.ncei.noaa.gov/products/international-best-track-archive"],
  fires: ["NASA FIRMS (VIIRS and MODIS)", "https://firms.modaps.eosdis.nasa.gov"],
  events: ["NASA EONET", "https://eonet.gsfc.nasa.gov"],
  gdacs: ["GDACS (UN and European Commission)", "https://www.gdacs.org"],
  alerts: ["NOAA / National Weather Service", "https://www.weather.gov"],
  glofas: ["GloFAS (Copernicus Emergency Management Service)", "https://www.globalfloods.eu"],
  "ca-alerts": ["Environment and Climate Change Canada", "https://weather.gc.ca"],
  "uk-warnings": ["the Met Office", "https://www.metoffice.gov.uk"],
  "uk-floods": ["the Environment Agency (England)", "https://environment.data.gov.uk/flood-monitoring/doc/reference"],
  "uk-quakes": ["the British Geological Survey", "https://www.bgs.ac.uk"],
  "ie-warnings": ["Met Eireann", "https://www.met.ie"],
  "au-fires": ["NSW Rural Fire Service, Emergency Victoria, Queensland Fire Department and WA DFES"],
  "au-quakes": ["Geoscience Australia", "https://www.ga.gov.au"],
  "nz-quakes": ["GeoNet (GNS Science)", "https://www.geonet.org.nz"],
  "nz-volcano": ["GeoNet (GNS Science)", "https://www.geonet.org.nz"],
  "nz-alerts": ["MetService New Zealand", "https://www.metservice.com"],
  "in-alerts": ["India Meteorological Department and NDMA"],
  "af-alerts": ["the WMO Alert Hub", "https://alert.wmo.int"],
  "af-fires": ["NASA FIRMS", "https://firms.modaps.eosdis.nasa.gov"],
  "hk-rain": ["the Hong Kong Observatory", "https://www.hko.gov.hk"],
  "sg-rain": ["the National Environment Agency of Singapore through data.gov.sg", "https://data.gov.sg"],
  "sg-air": ["the National Environment Agency of Singapore through data.gov.sg", "https://data.gov.sg"],
  aurora: ["NOAA Space Weather Prediction Center", "https://www.swpc.noaa.gov"],
  daynight: ["astronomical formulas computed in your browser"],
  satellites: ["CelesTrak orbit data, computed in your browser with satellite.js", "https://celestrak.org"],
  sst: ["NASA GHRSST MUR through NASA GIBS", "https://earthdata.nasa.gov/gibs"],
  aerosol: ["NASA OMI and MODIS through NASA GIBS", "https://earthdata.nasa.gov/gibs"],
  "radio-spots": ["PSK Reporter", "https://pskreporter.info"],
  "radio-iono": ["NOAA Space Weather Prediction Center", "https://www.swpc.noaa.gov"],
  "radio-receivers": ["the SatNOGS network (CC BY-SA 4.0)", "https://network.satnogs.org"],
  flights: ["adsb.lol community ADS-B receivers (ODbL)", "https://adsb.lol"],
  truecolor: ["NASA VIIRS and MODIS through NASA GIBS", "https://earthdata.nasa.gov/gibs"],
  nightlights: ["NASA VIIRS day/night band through NASA GIBS", "https://earthdata.nasa.gov/gibs"],
  // ---- added with the terrain, transport, air, stations, hazards, space, aviation, reference, ocean and warnings layers
  terrain3d: ["Mapterhorn elevation tiles (Copernicus GLO-30 and national lidar)","https://mapterhorn.com/attribution"],
  hillshade: ["Mapterhorn elevation tiles (Copernicus GLO-30 and national lidar)","https://mapterhorn.com/attribution"],
  elevation: ["Mapterhorn elevation tiles (Copernicus GLO-30 and national lidar)","https://mapterhorn.com/attribution"],
  contours: ["Mapterhorn elevation tiles and maplibre-contour","https://mapterhorn.com/attribution"],
  "traffic-cams": ["the road agencies: Caltrans, Fintraffic (digitraffic.fi), Transport for London, NZTA, Hong Kong Transport Department, Singapore LTA, DriveBC, City of Austin and City of Calgary"],
  traffic: ["Fintraffic (digitraffic.fi), NDW, California Highway Patrol and Transport for NSW","https://www.digitraffic.fi/en/road-traffic/"],
  ships: ["Fintraffic / digitraffic.fi marine AIS (CC BY 4.0)","https://www.digitraffic.fi/en/marine-traffic/"],
  trains: ["Fintraffic / digitraffic.fi (CC BY 4.0) and Entur (NLOD)","https://www.digitraffic.fi/en/railway-traffic/"],
  "ev-chargers": ["Open Charge Map (CC BY 4.0 providers)","https://openchargemap.org"],
  "aq-stations": ["AirNow (US EPA), UK-AIR (Defra) and Environment and Climate Change Canada","https://www.airnow.gov"],
  "aq-sensors": ["Sensor.Community contributors (DbCL 1.0)","https://sensor.community"],
  smoke: ["NOAA Hazard Mapping System smoke polygons","https://www.ospo.noaa.gov/products/land/hms.html"],
  no2: ["Copernicus Sentinel-5P TROPOMI and NASA TEMPO through NASA GIBS","https://earthdata.nasa.gov/gibs"],
  "fire-detections": ["NASA FIRMS (VIIRS) and NASA GIBS (GOES fire temperature)","https://firms.modaps.eosdis.nasa.gov"],
  "fire-perimeters": ["NIFC WFIGS (USA), CWFIS (Canada) and EFFIS (Copernicus, Europe)","https://data-nifc.opendata.arcgis.com"],
  stations: ["NOAA Aviation Weather Center and National Data Buoy Center, JMA, IMGW-PIB, GeoSphere Austria, MeteoSwiss, SMHI, Buienradar and Environment and Climate Change Canada","https://aviationweather.gov"],
  rivers: ["NOAA / National Weather Service, PEGELONLINE (WSV), IMGW-PIB, Environment and Climate Change Canada and the Environment Agency (England)","https://water.noaa.gov"],
  drought: ["the US Drought Monitor (NDMC, USDA and NOAA)","https://droughtmonitor.unl.edu"],
  "drought-world": ["the Copernicus Global Drought Observatory (European Commission, JRC)","https://drought.emergency.copernicus.eu"],
  floodmap: ["NASA LANCE / GIBS VIIRS and MODIS flood detection","https://earthdata.nasa.gov/gibs"],
  volcanoes: ["NOAA NCEI Significant Volcanic Eruptions and USGS Volcano Hazards Program","https://volcanoes.usgs.gov"],
  tsunami: ["NOAA / NWS tsunami warning centers, NCEI and NDBC DART buoys","https://www.tsunami.gov"],
  launches: ["Launch Library 2 (The Space Devs)","https://thespacedevs.com/llapi"],
  sunmoon: ["astronomical formulas computed in your browser with astronomy-engine"],
  eclipses: ["NASA Goddard Space Flight Center eclipse predictions (Fred Espenak)","https://eclipse.gsfc.nasa.gov"],
  meteors: ["the International Meteor Organization working list, peaks computed in your browser","https://www.imo.net"],
  airports: ["NOAA Aviation Weather Center and OurAirports","https://ourairports.com"],
  plates: ["PB2002 plate model by Peter Bird, with Hugo Ahlenius, Nordpil (ODC-By)","https://github.com/fraxen/tectonicplates"],
  timezones: ["timezone-boundary-builder (ODbL)","https://github.com/evansiroky/timezone-boundary-builder"],
  landcover: ["ESA WorldCover 2021 (CC BY 4.0) and OpenStreetMap through VersaTiles","https://esa-worldcover.org"],
  waves: ["NOAA / NCEP WaveWatch III (GFS-Wave)","https://polar.ncep.noaa.gov/waves/"],
  tides: ["NOAA CO-OPS tide predictions (not for navigation)","https://tidesandcurrents.noaa.gov"],
  "ca-tides": ["Canadian Hydrographic Service (not for navigation)","https://tides.gc.ca"],
  buoys: ["NOAA National Data Buoy Center","https://www.ndbc.noaa.gov"],
  surf: ["OpenStreetMap contributors (ODbL) for the spots; NOAA models for the report","https://www.openstreetmap.org/copyright"],
  seaice: ["NASA GIBS sea ice concentration","https://earthdata.nasa.gov/gibs"],
  chlorophyll: ["NASA VIIRS and PACE ocean color through NASA GIBS","https://earthdata.nasa.gov/gibs"],
  salinity: ["NASA SMAP sea surface salinity through NASA GIBS","https://earthdata.nasa.gov/gibs"],
  ozone: ["NASA Aura OMI total ozone through NASA GIBS","https://earthdata.nasa.gov/gibs"],
  stratosphere: ["NASA Aura MLS through NASA GIBS","https://earthdata.nasa.gov/gibs"],
  so2: ["NASA OMPS sulfur dioxide through NASA GIBS","https://earthdata.nasa.gov/gibs"],
  "landslide-risk": ["NASA SEDAC Global Landslide Hazard Distribution through NASA GIBS","https://sedac.ciesin.columbia.edu"],
  "faults-us": ["USGS Quaternary Fault and Fold Database","https://www.usgs.gov/programs/earthquake-hazards/faults"],
  coralheat: ["NOAA Coral Reef Watch via PacIOOS","https://coralreefwatch.noaa.gov"],
  mheatwave: ["NOAA Coral Reef Watch via PacIOOS","https://coralreefwatch.noaa.gov"],
  seafloor: ["GEBCO Compilation Group (2026) GEBCO 2026 Grid","https://www.gebco.net"],
  seasurvey: ["NOAA National Centers for Environmental Information multibeam bathymetry","https://www.ncei.noaa.gov/products/multibeam-bathymetry"],
  glaciers: ["GLIMS and the Randolph Glacier Inventory 7","https://www.glims.org"],
  aquifers: ["IGRAC Transboundary Aquifers of the World","https://www.un-igrac.org"],
  warnings: ["national weather services through CAP feeds, MeteoAlarm and the WMO Register of Alerting Authorities","https://alertingauthority.wmo.int"],
  swell: ["NOAA / NCEP WaveWatch III (GFS-Wave)","https://polar.ncep.noaa.gov/waves/"],
  waveperiod: ["NOAA / NCEP WaveWatch III (GFS-Wave)","https://polar.ncep.noaa.gov/waves/"],
};
// layers that come from the same GFS model share one credit; list them once
for (const id of ["temp", "pressure", "humidity", "cloudcover", "gusts", "rain", "feels", "dewpoint", "snowlevel", "snowdepth", "visibility", "cape", "jet", "thickness", "firewx", "heat", "stargaze", "radio-duct"]) CREDITS[id] = CREDITS.wind;

/** "About this map": 2-4 plain sentences per page */
export const ABOUT = {
  "radar": "This is a free live weather radar for the whole Earth. It shows rain and snow as they fell over the last 2 hours and as they are expected to move in the next 30 minutes, using ground radar where countries share it (the United States, Canada, Europe, Japan, Taiwan, Malaysia, the Philippines and more) and a satellite rain estimate everywhere else. Switch between a 3D globe and a flat map, press play for the loop. In the US the official National Weather Service tornado, severe thunderstorm and flash flood warnings are outlined on the radar, and the Severe Outlook extra adds the Storm Prediction Center risk areas.",
  "hd-radar": "HD Radar shows the national radar composites of the United States (NOAA), Canada (Environment and Climate Change Canada), Germany (DWD) and Japan (JMA) at about 1 km resolution. Each one appears only where its country has radar coverage, drawn in the same colors as the world radar. The picture is the latest one, refreshed every few minutes, with no loop. Official National Weather Service tornado, severe thunderstorm and flash flood warnings are outlined on top in the US.",
  "satellite": "This satellite weather map shows the Earth as the GOES and Himawari weather satellites see it, refreshed every 10 minutes, with the last 2 hours as a loop. Clouds, storms and hurricanes are easy to follow from space. Open Infrared to see clouds at night.",
  "infrared-satellite": "Infrared satellite imagery measures the temperature of cloud tops, so it works day and night. The coldest, brightest clouds are the tallest storms. The data comes from the GOES and Himawari weather satellites.",
  "wind": "The wind map draws the NOAA GFS 10 meter wind forecast as moving particles, faster and brighter where the wind is stronger. Use the timeline to move through the forecast, and add gusts, the jet stream or pressure. Wind speed shows in km/h, mph, knots or m/s.",
  "temperature": "The world temperature map shows the forecast air temperature at 2 meters from the NOAA GFS model, in degrees Celsius or Fahrenheit. Move the timeline to see the warm and cold air masses travel. Add Feels Like, Dew Point or Humidity from the tabs.",
  "rain-forecast": "The rain forecast map shows hourly precipitation from the NOAA GFS model, colored for rain, snow or a mix, with 3-hour totals. It looks days ahead, while the radar shows what is falling now. Add Satellite Rain or Snow Depth to compare.",
  "snow": "The snow map shows the daily snow cover of the world from the MODIS satellite. Add the snow depth forecast and the snow level for the mountains. Cloud can hide the ground, so some areas show the last clear day.",
  "clouds": "The cloud cover map shows the NOAA GFS cloud forecast and, for comparison, the clouds the satellites saw today. It helps with planning photos, stargazing and solar power.",
  "pressure": "The weather pressure map shows sea-level air pressure with isobars, highs (H) and lows (L), in hPa or inHg, from the NOAA GFS model. Tight isobars mean strong wind. Add Wind or Thickness to read the weather pattern.",
  "humidity": "The humidity map shows relative humidity and dew point forecast for the world, with wet-bulb temperature, from the NOAA GFS model. A high dew point feels muggy even when the air is not hot.",
  "fog-visibility": "The fog map shows forecast visibility, fog risk and the height of the cloud base from the NOAA GFS model. Fog forms when the air is nearly saturated and calm, often at night and in valleys.",
  "thunderstorm-risk": "The thunderstorm map shows convective energy (CAPE) and a storm risk score from the NOAA GFS model. High CAPE means the air can rise fast and build thunderstorms if something lifts it. Check the radar for storms that have already formed.",
  "feels-like": "The feels-like map combines temperature, wind and humidity: wind chill when it is cold and the heat index when it is hot. It shows how the weather feels to a person outdoors.",
  "jet-stream": "The jet stream map shows the strong winds at 250 hPa, about 10 km up, as moving particles from the NOAA GFS model. The jet stream steers storms and sets the speed of long flights.",
  "snow-level": "The snow level is the height where falling snow turns to rain. The map comes from the freezing level of the NOAA GFS model and helps skiers, drivers and mountain travelers.",
  "wind-gusts": "The wind gust map shows the forecast of the strongest short bursts of wind near the ground, from the NOAA GFS model, in km/h, mph, knots or m/s. Gusts are what damage trees and power lines.",
  "weather-forecast": "Switch on Point Forecast, then click anywhere on Earth for the next 24 hours of temperature, wind, humidity, pressure, cloud and rain at that spot. Forecasts come from MET Norway and work worldwide.",
  "upper-air": "Upper air maps show the 500 hPa height and the thickness between 1000 and 500 hPa. The 540 dam line is a rough rain-snow boundary at sea level. Forecasters use these charts to see the big weather pattern.",
  "hong-kong-weather": "This map shows the Hong Kong Observatory rain forecast for the next 2 hours on a 1 km grid over Hong Kong and the Pearl River Delta, with the global radar underneath.",
  "singapore-weather": "This map shows Singapore rain gauges over the last 5 minutes and the 2-hour rain forecast by area from the National Environment Agency, with the radar underneath.",
  "earthquakes": "The earthquake map shows quakes worldwide from USGS and EMSC for the last hour, day, week or month. Circles are sized by magnitude and colored by depth. Click a quake for its time, place and magnitude, and add national catalogs for Australia, New Zealand or the UK.",
  "typhoon-tracker": "The typhoon tracker shows active typhoons and tropical storms of the western Pacific, the basin that threatens Japan, Taiwan, the Philippines, China and Korea, with each storm's past track, category and wind speed. Typhoons are the same storms as hurricanes; the name depends on the ocean. Turn on the HD radar to watch the rain bands reach Japan.",
  "japan-earthquakes": "The Japan earthquake map shows the latest earthquakes in and around Japan from USGS and EMSC for the last hour, day, week or month, colored by depth and sized by magnitude. Japan sits where four plates meet, so the map is rarely empty. For official intensity (shindo) reports and tsunami warnings, follow the Japan Meteorological Agency.",
  "hurricanes": "The hurricane tracker shows active hurricanes, typhoons and cyclones in every ocean basin with their past tracks, category and wind speed. Add Wind or Satellite to see the storm itself, and Disaster Alerts for official warnings.",
  "wildfires": "The wildfire map shows active fires and hotspots found by the NASA VIIRS and MODIS satellites, updated daily. A hotspot is a heat detection, not a confirmed fire size. Add Smoke and Dust to see where the smoke goes.",
  "volcanoes": "The volcano map shows erupting and restless volcanoes from NASA open events, with New Zealand volcano alert levels from GeoNet. Click a volcano for the latest report.",
  "natural-events": "This map shows open natural events tracked by NASA: wildfires, volcanoes, storms, floods, dust, sea and lake ice and more, each with its source link.",
  "disaster-alerts": "This map shows orange and red alerts for earthquakes, tropical cyclones, floods, volcanoes, droughts and fires from GDACS, the Global Disaster Alert and Coordination System of the UN and the European Commission.",
  "weather-alerts": "This map shows severe weather warnings from official agencies: the National Weather Service for the US, plus Canada, the UK, Ireland, New Zealand, India, Africa and the Pacific when you look at those regions. Always follow the instructions of your local authority. For the risk of tornadoes and severe storms before they form, open the Severe Outlook extra or the severe weather outlook map.",
  "floods": "The flood map shows river flood alerts worldwide from GloFAS, the Copernicus global flood forecast, with England flood warnings from the Environment Agency.",
  "heat-stress": "The heat stress map shows the wet-bulb globe temperature (WBGT) in the sun, the number used to judge the risk of working or exercising in the heat. It combines temperature, humidity, wind and sun.",
  "fire-weather": "The fire weather map shows the Hot-Dry-Windy index, a measure of how much the weather helps a wildfire spread. High values with active hotspots mean extra care.",
  "uk-weather-warnings": "This map shows Met Office and Met Eireann weather warnings, England flood warnings and UK earthquakes. Warnings are colored yellow, amber or red as the agencies issue them.",
  "canada-weather-alerts": "This map shows current weather warnings, watches, advisories and statements for Canada from Environment and Climate Change Canada, with the HD radar as an extra layer.",
  "australia-bushfires": "This map shows bushfires and emergency warnings from New South Wales, Victoria, Queensland and Western Australia, plus Australian earthquakes. For orders to leave, always follow your state emergency service.",
  "new-zealand-hazards": "This map shows New Zealand earthquakes and volcano alert levels from GeoNet, with MetService weather warnings.",
  "india-weather-alerts": "This map shows weather and disaster alerts for India from the National Disaster Management Authority and the India Meteorological Department, with river flood alerts.",
  "satellites": "The satellite tracker computes the position of the ISS and thousands of satellites in your browser from public orbit data. Click a satellite to draw its orbit.",
  "iss-tracker": "This map shows where the International Space Station is right now and where it will be over the next 110 minutes. The station circles the Earth about every 90 minutes, passing over most of the populated world.",
  "aurora": "The aurora forecast shows the NOAA oval of the northern and southern lights for the next 30 to 90 minutes, with the current Kp index. The oval grows toward the equator in a geomagnetic storm. Clear, dark skies matter as much as the forecast.",
  "day-night": "This map shows where it is day and night right now, with the twilight line (the terminator) and the position of the Sun. Add Night Lights to see the cities in the dark.",
  "stargazing": "The stargazing map scores the night sky from cloud, moisture, the Moon and darkness. Greener places are the best bets for tonight.",
  "moon-phase": "This page shows today's moon phase: the Moon as it looks now, how much of it is lit, its age since the last new moon and the dates and times of the next new moon, first quarter, full moon and last quarter. The calendar shows the phase of every day of any month, the table gives moonrise and moonset for your place for a week, and the map shows where on Earth the Moon is above the horizon right now. Everything is computed in your browser.",
  "solar-system": "The solar system map shows the Sun and the eight planets where they are right now, seen from above the plane of the Earth's orbit, with the Moon circling the Earth. The positions come from a standard planetary theory (VSOP87) computed in your browser, so you can run time forward or back and watch the planets move. The Log scale squeezes the distances so that Mercury and Neptune fit on one screen; True shows real distances. Click a planet for its distance from the Sun and the Earth, the constellation it is in and when it rises and sets for your place.",
  "star-map": "The star map shows the sky above your place at the time in the bar: the 5,000 stars you can see without a telescope, the constellation lines, the Sun, the Moon and the planets, the horizon and the compass points. Drag to look around, zoom with the wheel or a pinch, and click a star, a planet or the Moon for its name and when it rises and sets. Search a place or press Locate to change the place.",
  "sea-temperature": "The sea temperature map shows the daily sea surface temperature of every ocean at 1 km from NASA GHRSST MUR, with an anomaly view that shows warm and cold water compared with normal. Add Storm Tracks to see hurricanes over warm water.",
  "air-quality": "The air quality map shows smoke, dust and haze from satellite aerosol measurements, with Singapore PSI and today's fires. It shows the whole air column, which can differ from what you breathe at ground level.",
  "smoke-and-dust": "This map shows wildfire smoke and desert dust plumes crossing the world, from the OMI aerosol index. Add the fire hotspots to see where the smoke starts.",
  "singapore-air-quality": "This map shows Singapore air quality, PSI and PM2.5 by region, from the National Environment Agency.",
  "radio-propagation": "The HF propagation map shows the maximum usable frequency, the electron content of the ionosphere and the absorption caused by solar flares, with day and night. It helps amateur radio operators choose a band.",
  "ham-radio-spots": "This map shows amateur radio signals heard in the last hour, by band, as great-circle paths between the sender and the receiver. The spots come from PSK Reporter and show where a band is open right now.",
  "tropo-ducting": "Tropospheric ducting bends VHF and UHF radio along the ground far beyond the horizon. The map shows where the NOAA GFS forecast has the layers of air that make a duct.",
  "ground-stations": "This map shows the SatNOGS ground stations that are online now, the amateur network that listens to satellites and cubesats.",
  "flights": "The flight tracker shows aircraft in the air right now from community ADS-B receivers. Click a plane for its callsign, type, altitude and speed. Some aircraft are not shown, because they do not broadcast ADS-B or are out of range of a receiver.",
  "true-color-earth": "The true color map shows the Earth in natural color as the VIIRS and MODIS satellites saw it yesterday. Use the day slider to go back in time.",
  "night-lights": "The Earth at night map shows the city lights of the world from the VIIRS day/night band. Bright areas are cities, highways and gas flares, dark areas are the ocean, deserts and wilderness.",
};

/** FAQ (question, answer) for the pages where people ask questions; also written as FAQ structured data */
export const FAQ = {
  "radar": [
    ["Is there a live weather radar for the whole world?", "Yes. This map combines the ground radars that countries share (the US, Canada, Europe, Japan, Taiwan, Malaysia, the Philippines and more) with a satellite rain estimate for the rest of the Earth, on one globe."],
    ["How often does the radar update?", "The loop shows the last 2 hours in steps of about 10 minutes and the next 30 minutes as a forecast, and the map reloads itself every 10 minutes."],
    ["Is the radar free?", "Yes. It is free and needs no account or app."],
    ["Does the radar show tornado warnings?", "In the United States, yes. The official National Weather Service tornado (red), severe thunderstorm (orange) and flash flood (green) warnings are outlined on the radar, and a click opens the warning text. Switch them off under Extras, Storm Warnings. The Severe Outlook extra adds the Storm Prediction Center risk areas, watches and discussions."],
  ],
  "hd-radar": [
    ["Which countries have HD radar?", "The United States, Canada, Germany and Japan. Each shows its national 1 km radar composite where it has coverage."],
    ["How is HD radar different from the world radar?", "The world radar merges many national radars into one picture with a 2-hour loop. HD radar shows one country's own newest 1 km picture in the same colors, without the loop."],
  ],
  "earthquakes": [
    ["Where does the earthquake data come from?", "From USGS and EMSC. The list updates every minute and covers the last hour, day, week or month."],
    ["What do the colors and sizes mean?", "The size of a circle is the magnitude of the quake and the color is its depth."],
  ],
  "hurricanes": [
    ["Does the hurricane tracker cover typhoons and cyclones?", "Yes. It shows storms in every ocean basin, with their category and wind speed."],
    ["Is this the official forecast?", "No. For forecasts and warnings, always follow your national weather service, such as the National Hurricane Center."],
  ],
  "aurora": [
    ["How far ahead is the aurora forecast?", "The NOAA oval shows the next 30 to 90 minutes. Clear, dark skies and a Kp index high enough for your latitude make the best chance."],
  ],
  "wind": [
    ["How far ahead does the wind map forecast?", "Several days, in steps of a few hours, from the NOAA GFS model, which runs every 6 hours."],
  ],
  "flights": [
    ["Why is my flight not on the map?", "The map shows aircraft that broadcast ADS-B and are in range of a community receiver. Some flights are not shown."],
  ],
  "satellite": [
    ["How often is the satellite map updated?", "Every 10 minutes, with the last 2 hours as a loop."],
  ],
  "iss-tracker": [
    ["Where is the ISS right now?", "The map shows the live position of the International Space Station and its path for the next 110 minutes."],
  ],
  "moon-phase": [
    ["What is the moon phase today?", "The Moon at the top of the page is drawn for the current time, with its phase name and the percent of its disk that is lit. Use the Day buttons or click a day in the calendar for any other date."],
    ["When is the next full moon?", "The Next list under the Moon gives the next new moon, first quarter, full moon and last quarter, with dates and times in your time zone."],
    ["How long is the lunar cycle?", "From one new moon to the next takes about 29.5 days. The time between two full moons ranges from about 29.3 to 29.8 days."],
    ["Why does the Moon look upside down in the Southern Hemisphere?", "Seen from the south, the sky is turned around, so the Moon appears rotated half a turn compared with the Northern Hemisphere. The North and South buttons show both."],
    ["What are the phases of the Moon?", "New moon, waxing crescent, first quarter, waxing gibbous, full moon, waning gibbous, last quarter and waning crescent. The Moon is waxing while the lit part grows toward full and waning while it shrinks toward new."],
  ],
  "solar-system": [
    ["Where are the planets right now?", "The map places the Sun and the eight planets at their real positions at the time shown in the bar below it, which starts at the current time. Press Now to come back to the present."],
    ["Are the planets lined up today?", "Not in a straight line. The planets orbit the Sun in nearly the same plane, so from the Earth they all appear along one band of sky, but each one is at its own place on its orbit. Move the date to see when several of them are on the same side of the Sun."],
    ["Which planets can I see tonight?", "Click a planet to see whether it is above the horizon now and when it rises and sets for your place. The Sky row says if it is in the morning or the evening sky, and how far from the Sun."],
    ["Is the map to scale?", "In True scale the distances are real, but the planets are drawn much larger than life so you can see them. In Log scale the distances are compressed so that the whole solar system fits; the angles around the Sun are always real."],
    ["How far away is Jupiter?", "It changes every day. Jupiter is between about 4 and 6.5 AU from the Earth (590 and 970 million km). Click Jupiter for today's distance."],
  ],
  "star-map": [
    ["What can I see in the sky tonight?", "The chart shows the sky above you right now. Everything above the horizon line is up, the planets and the Moon carry their names, and so do the brightest stars. Press Now to come back to the present."],
    ["How do I find a constellation?", "Turn on Lines and Names. The lines join the main stars of each constellation and its name sits beside it. Drag the sky to look around, or zoom out to see more of it at once."],
    ["Can I see the sky from another place or on another night?", "Yes. Search a place or press Locate for the place, and use the buttons, the slider or the date box in the bar for the time. Play runs the sky forward so you can watch the stars turn."],
    ["Why are there no stars in the daytime?", "The bright sky hides them, as it does outdoors. The Daylight button turns the blue sky off, so you can see the stars at any hour."],
    ["How accurate is the star map?", "The Sun, the Moon and the planets are computed with astronomy-engine to a small fraction of a degree. The stars are the 5,000 brightest, down to magnitude 6, the faintest a good eye sees under a dark sky."],
  ],
};

// White Christmas, Snowfall and the Extremes pages: credits, About text and FAQ live in src/seasonal.js
Object.assign(CREDITS, SEASONAL.CREDITS); Object.assign(ABOUT, SEASONAL.ABOUT); Object.assign(FAQ, SEASONAL.FAQ);
Object.assign(CREDITS, GARDEN.CREDITS); Object.assign(ABOUT, GARDEN.ABOUT); Object.assign(FAQ, GARDEN.FAQ);   // Growing Zones and Frost Dates: src/garden.js
Object.assign(CREDITS, SEVERE.CREDITS); Object.assign(ABOUT, SEVERE.ABOUT); Object.assign(FAQ, SEVERE.FAQ);
Object.assign(CREDITS, WATER.CREDITS); Object.assign(ABOUT, WATER.ABOUT); Object.assign(FAQ, WATER.FAQ);
Object.assign(CREDITS, WORLDSTATS.CREDITS); Object.assign(ABOUT, WORLDSTATS.ABOUT); Object.assign(FAQ, WORLDSTATS.FAQ);   // Currency Map, Cost of Living by Country, Travel Advisories: src/worldstats-text.js
Object.assign(CREDITS, CAMERAS.CREDITS); Object.assign(ABOUT, CAMERAS.ABOUT); Object.assign(FAQ, CAMERAS.FAQ);

/** words used in the About text of the region pages by radar kind */
export const KIND_TEXT = {
  ground: (r) => r.name + " weather radar on this map comes from " + r.source + ". " + r.facts + " The map shows rain and snow for the last 2 hours and the next 30 minutes, on a 3D globe or a flat map.",
  satellite: (r) => r.name + " rain on this map is " + r.source + ". " + r.facts + " It is coarser and later than ground radar, but it covers all of " + r.long + ". The map shows the last 2 hours and the next 30 minutes.",
};
