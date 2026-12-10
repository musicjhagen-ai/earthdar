// The PRODUCTS of Earthdar: one row per product in the layer list of a map page (Radar, Satellite, Warnings, Wind ...). See research/sources-plan.md.
// One PRODUCT = one row. Inside it:
//   views    different quantities of the same thing (Visible | Infrared | True color): connected tabs in the legend row
//   sources  different providers of the same quantity (Auto | World | National 1 km ...): ONE "Source" cell in the legend row that opens a menu
//   Auto     always the first source; it picks the best one for the place in view (the `pick` rules built in productFor below)
// `layers` are the ids of the layer files (public/js/layers/*.js); they keep their ids, so old links (?layers=hdradar), stored state and
// Earthdar.activate("hdradar") still work: every page carries a forwarding table layer id -> product + view/source (pageProducts().fwd).
// `ads: false` on a view or source: the licence is not cleared for ads; hidden on pages whose ads flag is true, never picked by Auto there.
// `box` = the regional boxes [west, south, east, north] of the old regional layer: offered everywhere, dimmed far away, the map flies there when chosen.
// `std: false` = the product sits in the Extras row (collapsed, at the bottom of the layer list).
// Used by src/catalog.js (pageProducts), build-pages.mjs (inlines it into every map page) and tools/check-catalog.mjs (every layer has a product).

import { SEASONAL } from "./seasonal.js";
import { GARDEN } from "./garden.js";
import { SEVERE } from "./severe.js";
import { WATER } from "./water.js";
import { CAMERAS } from "./cameras.js";

const US =[[-170, 17, -64, 72]];
const AFRICA = [-20, -36, 52, 38], SOUTH_ASIA = [60, 5, 100, 38], OCEANIA = [110, -50, 180, 0], SE_ASIA = [90, -12, 141, 25], CARIBBEAN = [-90, 8, -58, 28];

export const PRODUCTS = {
  // ================================================================ WEATHER, live
  // ONE radar picture (Joe, 2026-12-07: "I don't understand why I would have two options for radar sources at once"): Auto is the world composite alone.
  // It used to lay the national 1 km pictures over the world loop: two pictures in two color schemes on one map, and the top one vanished when the loop played.
  // The 2-hour rain forecast ("Rain Soon", then "Next 2 hours") was taken off Radar on 2026-12-08 (Joe: lower resolution than the radar, so it looked cheap and redundant); its layer file stays, unused.
  radar: { label: "Radar", section: "Live", std: true, tip: "Rain and snow now, with the last 2 hours and the next 30 minutes",
    auto: "The world composite: the national radars of the United States, Europe, Japan, Taiwan, the Philippines and Malaysia in one picture, and satellite-derived rain where no radar exists (60 S to 70 N), with the loop. National 1 km (United States, Canada, Germany, Japan; latest picture only) is a source to choose by hand, redrawn in the same colors. Satellite rain (IMERG) is never picked: it is 10 km and 6 hours late.",
    views: [
      { key: "live", label: "Live", layers: ["radar"], tip: "Rain and snow now: the last 2 hours and the next 30 minutes" },
    ],
    sources: [   // of the Live view
      { key: "auto", label: "Auto", tip: "One radar picture for the whole world, with the loop" },
      { key: "national", label: "National 1 km", layers: ["hdradar"], tip: "The newest 1 km picture of the United States, Canada, Germany and Japan; no loop", box: [[-125, 24, -66, 50], [-141, 41, -52, 70], [5.5, 47, 15.5, 55.5], [122, 20, 150, 47]] },
      { key: "hk", label: "Hong Kong", layers: ["hk-rain"], tip: "Hong Kong Observatory rain forecast for the next 2 hours on a 1 km grid", box: [[112.5, 21, 116, 24]], ads: false },
      { key: "sg", label: "Singapore", layers: ["sg-rain"], tip: "Singapore rain gauges and the 2-hour forecast by area", box: [[102.5, 0.5, 105.2, 2.3]] },
    ],
    absorbs: { radar: "auto", hdradar: "national", "hk-rain": "hk", "sg-rain": "sg" } },
  satellite: { label: "Satellite", section: "Live", std: true, noTabs: true, tip: "Live pictures of the clouds from space",
    auto: "Picks the satellite whose view of the Earth is centered nearest to the middle of the map: GOES-East (75 W) for the Americas and the Atlantic, GOES-West (137 W) for the Pacific coast, Himawari (140 E) for Asia, Australia and the western Pacific. Europe and Africa are on the edge of GOES-East and Himawari (a Meteosat source would fix this; EUMETSAT needs a key). True color: VIIRS (the sharpest).",
    views: [
      { key: "visible", label: "Visible", layers: ["satellite"], tip: "Clouds as the eye sees them, live, with a 2-hour loop" },
      { key: "infrared", label: "Infrared", layers: ["infrared"], tip: "Cloud-top temperature day and night: the coldest tops are the strongest storms" },
      { key: "truecolor", label: "True color", layers: ["truecolor"], tip: "The whole Earth in natural color, one sharp picture per day" },
      { key: "night", label: "Night lights", layers: ["nightlights"], tip: "City lights at night, one picture per day" },
    ],
    sources: [   // for Visible and Infrared; True color has VIIRS / MODIS Terra / MODIS Aqua, Night lights has one
      { key: "auto", label: "Auto", tip: "The satellite that sees the middle of the map best" },
      { key: "americas", label: "Americas", tip: "GOES-East: North and South America and the Atlantic, every 10 minutes" },
      { key: "pacific", label: "Pacific", tip: "GOES-West: the Pacific, Alaska and the US west coast, every 10 minutes" },
      { key: "asia", label: "Asia and Australia", tip: "Himawari: East Asia, Australia and the western Pacific, every 10 minutes" },
    ],
    viewSources: { truecolor: [["auto", "Auto", "The sharpest daily picture"], ["viirs", "VIIRS", "NOAA-20 satellite, the sharpest daily picture"], ["terra", "MODIS Terra", "Morning pass of the Terra satellite"], ["aqua", "MODIS Aqua", "Afternoon pass of the Aqua satellite"]] },
    absorbs: { satellite: "view visible", infrared: "view infrared", truecolor: "view truecolor", nightlights: "view night" } },
  warnings: { label: "Warnings", section: "Live", std: true, tip: "Official weather warnings from the national weather services",
    auto: "Every agency at once: the Earthdar warnings store (100+ weather services, MeteoAlarm for Europe) plus the US National Weather Service and Environment Canada read directly. On a page whose ads flag is true Auto serves only the feeds whose licence allows ads (the `adsOnly` switch warnings.js already has).",
    sources: [
      { key: "auto", label: "Auto", tip: "Every national weather service that publishes warnings, on one map" },
      { key: "us", label: "United States", layers: ["alerts"], tip: "National Weather Service warnings and watches, drawn as filled areas", box: US },
      { key: "ca", label: "Canada", layers: ["ca-alerts"], tip: "Environment Canada warnings, advisories and statements", box: [[-142, 41, -52, 84]] },
      { key: "uk", label: "United Kingdom", layers: ["uk-warnings"], tip: "Met Office warnings, one circle per warning region", box: [[-11, 49.5, 2.5, 61]], ads: false },
      { key: "ie", label: "Ireland", layers: ["ie-warnings"], tip: "Met Eireann warnings, shown unaltered at the counties they cover", box: [[-11, 51, -5, 55.7]] },
      { key: "nz", label: "New Zealand", layers: ["nz-alerts"], tip: "MetService weather warnings and watches", box: [[165, -48, 179, -34]] },
      { key: "in", label: "India", layers: ["in-alerts"], tip: "NDMA weather and disaster alerts, with IMD and state agencies", box: [[67, 6, 98, 37]], ads: false },
      { key: "wmo", label: "Africa, Asia, Pacific", layers: ["af-alerts"], tip: "Alerts of the national services of Africa, South Asia and the Pacific (WMO Alert Hub)", box: [AFRICA, SOUTH_ASIA, OCEANIA, [-180, -50, -130, 30]], ads: false },
      { key: "jp", label: "Japan", layers: ["jma-warnings"], tip: "Japan Meteorological Agency warnings, advisories and emergency warnings by forecast area", box: [[122, 20, 150, 47]] },
      { key: "ukfloods", label: "England floods", layers: ["uk-floods"], tip: "Environment Agency flood alerts and warnings for England", box: [[-6.5, 49.8, 2, 55.9]] },
    ],
    absorbs: { warnings: "auto", alerts: "us", "ca-alerts": "ca", "uk-warnings": "uk", "ie-warnings": "ie", "nz-alerts": "nz", "in-alerts": "in", "af-alerts": "wmo", "uk-floods": "ukfloods", "jma-warnings": "jp" } },
  stations: { label: "Stations", section: "Live", std: true, tip: "What weather stations measure right now: temperature, wind, pressure",
    auto: "Single source: every network merged (airport METARs, buoys, JMA, SMHI, GeoSphere, MeteoSwiss, IMGW, Buienradar, ECCC); the page opens on Temperature or Wind through its own Temp | Wind | Gusts | Pressure tabs.",
    absorbs: { stations: "self" } },
  lightning: { label: "Lightning", section: "Live", std: true, tip: "Lightning flashes now: GOES satellites for the Americas and the Pacific, density maps for Canada and Germany",
    auto: "Single source: the Americas and Pacific (GOES flashes, last 5, 15 or 60 minutes); Canada and Germany are tabs in the bar.",
    absorbs: { lightning: "self" } },
  // ================================================================ WEATHER, forecast (NOAA GFS)
  wind: { label: "Wind", noTabs: true, section: "Forecast", std: true, tip: "Wind forecast as moving particles, next days",
    auto: "NOAA GFS by default; ECMWF and DWD ICON are sources to choose by hand. Views are the same model at different heights and strengths.",
    views: [
      { key: "surface", label: "Surface", layers: ["wind"], tip: "Wind speed and direction near the ground" },
      { key: "gusts", label: "Gusts", layers: ["gusts"], tip: "The strongest puffs: what a gale feels like" },
      { key: "jet", label: "Jet stream", layers: ["jet"], tip: "Winds 10 km up (250 hPa), where planes fly" },
    ],
    absorbs: { wind: "view surface", gusts: "view gusts", jet: "view jet" } },
  temperature: { label: "Temperature", noTabs: true, section: "Forecast", std: true, tip: "Temperature forecast, next days",
    auto: "NOAA GFS by default; ECMWF and DWD ICON are sources to choose by hand. Views are different ways to read the same air.",
    views: [
      { key: "air", label: "Air", layers: ["temp"], tip: "Air temperature 2 m above the ground" },
      { key: "feels", label: "Feels like", layers: ["feels"], tip: "Wind chill when cold, heat index when hot" },
      { key: "dew", label: "Dew point", layers: ["dewpoint"], tip: "How muggy it is: the higher, the stickier (wet bulb inside)" },
      { key: "humidity", label: "Humidity", layers: ["humidity"], tip: "Relative humidity of the air" },
      { key: "heat", label: "Heat stress", layers: ["heat"], tip: "WBGT in the sun: when heat becomes dangerous to work or play in" },
    ],
    absorbs: { temp: "view air", feels: "view feels", dewpoint: "view dew", humidity: "view humidity", heat: "view heat" } },
  precip: { label: "Rain & Snow", noTabs: true, section: "Forecast", std: true, tip: "Rain and snow forecast, next days (not the radar)",
    auto: "NOAA GFS by default; ECMWF and DWD ICON are sources to choose by hand. Radar shows rain now; this shows rain days ahead.",
    views: [
      { key: "rain", label: "Rain", layers: ["rain"], tip: "Rain, snow or mixed: hourly rate and 3-hour totals" },
      { key: "snowdepth", label: "Snow depth", layers: ["snowdepth"], tip: "How deep the snow will lie" },
      { key: "snowlevel", label: "Snow level", layers: ["snowlevel"], tip: "The height where falling snow turns to rain (freezing level)" },
      { key: "storms", label: "Thunderstorms", layers: ["cape"], tip: "Where storms can build: convective energy (CAPE) and thunder risk" },
    ],
    absorbs: { rain: "view rain", snowdepth: "view snowdepth", snowlevel: "view snowlevel", cape: "view storms" } },
  cloudfc: { label: "Clouds", noTabs: true, section: "Forecast", std: true, tip: "Cloud forecast, next days",
    auto: "NOAA GFS by default; ECMWF and DWD ICON are sources to choose by hand. Observed clouds from satellites stay in Extras.",
    views: [
      { key: "cover", label: "Cloud cover", layers: ["cloudcover"], tip: "How much of the sky is covered" },
      { key: "fog", label: "Fog", layers: ["visibility"], tip: "Visibility, fog risk and cloud base height" },
    ],
    absorbs: { cloudcover: "view cover", visibility: "view fog" } },
  pressure: { label: "Pressure", noTabs: true, section: "Forecast", std: true, tip: "Highs, lows and isobars, next days",
    auto: "NOAA GFS by default; ECMWF and DWD ICON are sources to choose by hand.",
    views: [
      { key: "sea", label: "Sea level", layers: ["pressure"], tip: "Isobars, highs and lows at sea level" },
      { key: "upper", label: "500 hPa", layers: ["thickness"], tip: "Upper-air height and 1000-500 hPa thickness: where rain turns to snow" },
    ],
    absorbs: { pressure: "view sea", thickness: "view upper" } },
  // ---- weather extras (non-standard)
  satrain: { label: "Satellite Rain", std: false, tip: "Satellite rain rate over the whole world, where there is no radar (10 km, 6 hours late)", absorbs: { satrain: "self" } },
  snowcover: { label: "Snow Cover", std: false, tip: "Where snow lies on the ground, seen by satellite, daily", absorbs: { snow: "self" } },
  cloudobs: { label: "Observed Clouds", std: false, tip: "Cloud the satellites measured, not forecast", absorbs: { clouds: "self" } },

  // ================================================================ HAZARDS
  so2: { label: "Volcanic SO2", std: false, tip: "Volcanic sulfur dioxide high in the air, daily", absorbs: { so2: "self" } },
  "landslide-risk": { label: "Landslide Risk", std: false, tip: "Where landslides are most likely, in 10 classes", absorbs: { "landslide-risk": "self" } },
  "faults-us": { label: "US Faults", std: false, tip: "Quaternary faults of the United States (USGS)", absorbs: { "faults-us": "self" } },
  quakes: { label: "Earthquakes", section: "Live", std: true, tip: "Earthquakes of the last hour, day, week or month",
    auto: "USGS worldwide; the local agency when the view is on its country and zoomed in: GeoNet in New Zealand, Geoscience Australia in Australia; EMSC over Europe and the Mediterranean. The British Geological Survey is never picked (licence).",
    sources: [
      { key: "auto", label: "Auto", tip: "The agency with the best record for the place you are looking at" },
      { key: "usgs", label: "USGS", layers: ["quakes"], tip: "US Geological Survey: the whole world, complete down to about M4.5" },
      { key: "emsc", label: "EMSC", layers: ["quakes"], tip: "Euro-Mediterranean center: best for Europe and the Mediterranean" },
      { key: "geonet", label: "New Zealand", layers: ["nz-quakes"], tip: "GeoNet: every felt quake in New Zealand, with felt intensity", box: [[165, -48, 179, -34]] },
      { key: "ga", label: "Australia", layers: ["au-quakes"], tip: "Geoscience Australia: quakes of the last 7 days in and around Australia", box: [[112, -44, 155, -9]] },
      { key: "bgs", label: "United Kingdom", layers: ["uk-quakes"], tip: "British Geological Survey: the small quakes of the British Isles", box: [[-11, 49.5, 2.5, 61]] },
    ],
    absorbs: { quakes: "auto", "nz-quakes": "geonet", "au-quakes": "ga", "uk-quakes": "bgs" } },
  storms: { label: "Storm Tracks", section: "Live", std: true, tip: "Hurricanes, typhoons and cyclones with their tracks and category", auto: "Single source (NOAA IBTrACS).", absorbs: { storms: "self" } },
  fires: { label: "Fires", section: "Live", std: true, tip: "Where satellites see fires burning",
    auto: "VIIRS hotspots of the last 24 hours (375 m, the sharpest) everywhere. GOES (every 10 minutes, Americas) and MODIS (daily) are chosen by hand; NASA FIRMS and the Australian agencies are regional.",
    sources: [
      { key: "auto", label: "Auto", tip: "The sharpest fire picture worldwide" },
      { key: "viirs", label: "VIIRS", layers: ["fire-detections"], tip: "Hotspots of the last 24 hours at 375 m, worldwide" },
      { key: "goes-e", label: "GOES-East", layers: ["fire-detections"], tip: "Fire picture every 10 minutes over the Americas and the Atlantic" },
      { key: "goes-w", label: "GOES-West", layers: ["fire-detections"], tip: "Fire picture every 10 minutes over the Pacific and the US west coast" },
      { key: "modis", label: "MODIS", layers: ["fires"], tip: "Daily hotspots from the older MODIS satellites, 1 km" },
      { key: "firms", label: "FIRMS 24 h", layers: ["af-fires"], tip: "NASA FIRMS detail for Africa, South Asia, Oceania and the Caribbean", box: [AFRICA, SOUTH_ASIA, OCEANIA, SE_ASIA, CARIBBEAN] },
      { key: "au", label: "Australia agencies", layers: ["au-fires"], tip: "Reported bushfires and emergency warnings of the Australian states", box: [[112, -44, 155, -9]], ads: false },
      { key: "auhot", label: "Australia hotspots", layers: ["au-hotspots"], tip: "Geoscience Australia: satellite hotspots every 10 minutes (Himawari-9)", box: [[112, -44, 155, -9]] },
    ],
    absorbs: { "fire-detections": "auto", fires: "modis", "af-fires": "firms", "au-fires": "au", "au-hotspots": "auhot" } },
  perimeters: { label: "Fire Perimeters", std: false, tip: "Outlines of the wildfires burning now: United States, Canada, Europe", absorbs: { "fire-perimeters": "self" } },
  fireweather: { label: "Fire Weather", std: false, tip: "Where hot, dry, windy weather makes fires spread (forecast)", absorbs: { firewx: "self" } },
  disasters: { label: "Disasters", std: false, tip: "Natural disasters happening now, from NASA and the UN",
    auto: "NASA open events (wildfires, volcanoes, storms, floods, dust, ice). GDACS (UN and EU orange and red alerts) is a source with ads:false: not offered on ad pages.",
    sources: [
      { key: "auto", label: "Auto", tip: "Every open natural event NASA tracks" },
      { key: "nasa", label: "NASA events", layers: ["events"], tip: "Wildfires, volcanoes, storms, floods, dust and ice, as NASA lists them" },
      { key: "gdacs", label: "UN and EU alerts", layers: ["gdacs"], tip: "GDACS orange and red alerts of the last 2 weeks: the serious ones" },
    ],
    absorbs: { events: "auto", gdacs: "gdacs" } },
  floods: { label: "Floods", section: "Daily", std: true, tip: "Where water has flooded, and where rivers are forecast to",
    auto: "Single source per view (VIIRS and MODIS flood water; GloFAS river forecast).",
    views: [
      { key: "water", label: "Flood water", layers: ["floodmap"], tip: "Flood water seen by satellites in the last 3 days (clouds hide it)" },
      { key: "forecast", label: "River forecast", layers: ["glofas"], tip: "GloFAS river flood alerts for the coming days, worldwide" },
    ],
    absorbs: { floodmap: "view water", glofas: "view forecast" } },
  rivers: { label: "River Levels", std: false, tip: "Live river gauges colored by flood stage, with a 48-hour graph", absorbs: { rivers: "self" } },
  drought: { label: "Drought", std: false, tip: "Drought worldwide every 10 days, and the weekly US Drought Monitor",
    auto: "The world map of the Copernicus Global Drought Observatory. The US Drought Monitor is a source to choose by hand (other classes and colors).",
    sources: [
      { key: "auto", label: "Auto", tip: "Drought worldwide, a new map every 10 days" },
      { key: "usdm", label: "US Drought Monitor", layers: ["drought"], tip: "The weekly US Drought Monitor, D0 to D4", box: US },
    ],
    absorbs: { "drought-world": "auto", drought: "usdm" } },
  volcanoes: { label: "Volcanoes", std: false, tip: "Eruptions of the last 100 years and alert levels",
    auto: "NOAA eruptions plus USGS alert levels; GeoNet alert levels in New Zealand.",
    sources: [
      { key: "auto", label: "Auto", tip: "Eruptions worldwide and US alert levels" },
      { key: "nz", label: "New Zealand", layers: ["nz-volcano"], tip: "GeoNet volcanic alert levels of New Zealand", box: [[165, -48, 179, -34]] },
    ],
    absorbs: { volcanoes: "auto", "nz-volcano": "nz" } },
  tsunami: { label: "Tsunami", std: false, tip: "Current tsunami bulletins, DART buoys and past tsunamis", absorbs: { tsunami: "self" } },

  // ================================================================ SPACE
  aurora: { label: "Aurora", section: "Forecast", std: true, tip: "Where the northern and southern lights can be seen in the next hour", absorbs: { aurora: "self" } },
  sunmoon: { label: "Sun & Moon", noTabs: true, section: "Live", std: true, tip: "Sunrise, sunset and moon times for any place; where it is day right now",
    auto: "Single source (computed in the browser).",
    views: [
      { key: "times", label: "Times", layers: ["sunmoon"], tip: "Click a place for sunrise, sunset, golden hour and the moon" },
      { key: "daynight", label: "Day & night", layers: ["daynight"], tip: "Where it is dark right now and where the Sun is overhead" },
    ],
    absorbs: { sunmoon: "view times", daynight: "view daynight" } },
  satellites: { label: "Satellites", section: "Live", std: true, tip: "The ISS and thousands of satellites, live", absorbs: { satellites: "self" } },
  ozone: { label: "Ozone Layer", std: false, tip: "Total ozone over each place, daily: the ozone hole", absorbs: { ozone: "self" } },
  stratosphere: { label: "Stratosphere", std: false, tip: "Stratosphere temperature and ozone at 21 km: the polar vortex", absorbs: { stratosphere: "self" } },
  stargaze: { label: "Stargazing", std: false, tip: "Where the sky is clearest tonight: cloud, moisture, Moon", absorbs: { stargaze: "self" } },
  skyevents: { label: "Sky Events", noTabs: true, std: false, tip: "Rocket launches, solar eclipses and meteor showers",
    auto: "Views, one source each (Launch Library 2 is ads:false: not offered on ad pages).",
    views: [
      { key: "launches", label: "Launches", layers: ["launches"], tip: "Upcoming rocket launches with a live countdown", ads: false },
      { key: "eclipses", label: "Eclipses", layers: ["eclipses"], tip: "Paths of the next total and annular solar eclipses" },
      { key: "meteors", label: "Meteors", layers: ["meteors"], tip: "Next meteor showers: peak night, rate and where to look" },
    ],
    absorbs: { launches: "view launches", eclipses: "view eclipses", meteors: "view meteors" } },

  // ================================================================ OCEAN
  seasurface: { label: "Sea Surface", section: "Daily", std: true, tip: "The sea seen from space: temperature, plankton, ice",
    auto: "Single source per view (NASA GIBS: GHRSST MUR, VIIRS and MODIS).",
    views: [
      { key: "temp", label: "Temperature", layers: ["sst"], tip: "Sea surface temperature at 1 km, every day" },
      { key: "anomaly", label: "Anomaly", layers: ["sst"], tip: "Warm and cold water against normal: El Nino, marine heatwaves" },
      { key: "chlorophyll", label: "Plankton", layers: ["chlorophyll"], tip: "Chlorophyll: where plankton blooms and the sea is productive" },
      { key: "ice", label: "Sea ice", layers: ["seaice"], tip: "Sea ice concentration and extent at both poles" },
    ],
    absorbs: { sst: "view temp", chlorophyll: "view chlorophyll", seaice: "view ice" } },
  waves: { label: "Waves", section: "Forecast", std: true, tip: "Wave and swell forecast, next days",
    auto: "Single source (NOAA WaveWatch III).",
    views: [
      { key: "height", label: "Height", layers: ["waves"], tip: "Significant wave height and direction" },
      { key: "swell", label: "Swell", layers: ["swell"], tip: "The three swell trains and the local wind waves, each with height, period and direction" },
      { key: "period", label: "Period", layers: ["waveperiod"], tip: "Seconds between waves: long periods mean powerful swell" },
    ],
    absorbs: { waves: "view height", swell: "view swell", waveperiod: "view period" } },
  salinity: { label: "Salinity", std: false, tip: "Salt in the sea surface from space, 8-day mean", absorbs: { salinity: "self" } },
  coralheat: { label: "Coral Heat Stress", std: false, tip: "Heat stress and bleaching alerts for coral reefs, daily", absorbs: { coralheat: "self" } },
  mheatwave: { label: "Marine Heatwaves", std: false, tip: "Ocean heatwaves by category, daily", absorbs: { mheatwave: "self" } },
  seafloor: { label: "Seafloor Depth", std: false, tip: "Depth of the ocean floor (GEBCO)", absorbs: { seafloor: "self" } },
  seasurvey: { label: "Seafloor Surveys", std: false, tip: "Where ships have mapped the seafloor with multibeam sonar", absorbs: { seasurvey: "self" } },
  surf: { label: "Surf Spots", std: false, tip: "Surf spots with swell, wind and tide for each", absorbs: { surf: "self" } },
  tides: { label: "Tides", std: false, tip: "Tide times and curves at thousands of stations",
    auto: "NOAA CO-OPS (United States and territories); Canadian Hydrographic Service in Canada (ads:false, not offered on ad pages).",
    sources: [
      { key: "auto", label: "Auto", tip: "Tide stations of the United States and its territories" },
      { key: "chs", label: "Canada", layers: ["ca-tides"], tip: "Canadian Hydrographic Service tide stations", box: [[-142, 41, -52, 84]], ads: false },
      { key: "world", label: "World", layers: ["world-tides"], tip: "Tide times computed for tide gauges in 106 countries" },
    ],
    absorbs: { tides: "auto", "ca-tides": "chs", "world-tides": "world" } },
  "jma-satellite": { label: "Japan Satellite", std: false, tip: "Himawari-9 pictures of Japan every 2.5 minutes", absorbs: { "jma-satellite": "self" } },
  "jma-risk": { label: "Japan Rain Risk", std: false, tip: "JMA landslide, flood and inundation risk, now and the last 6 hours", absorbs: { "jma-risk": "self" } },
  "au-waves": { label: "Queensland Waves", std: false, tip: "Observed wave height and sea temperature at Queensland buoys", absorbs: { "au-waves": "self" } },
  "eu-satellite":  { label: "Europe Satellite", std: false, tip: "Meteosat and MTG pictures of Europe and Africa: natural color, infrared, dust, fog, air mass, storms", absorbs: { "eu-satellite": "self" } },
  "eu-lightning":  { label: "Europe Lightning", std: false, tip: "Lightning over Europe and Africa from the MTG satellite, last hour", absorbs: { "eu-lightning": "self" } },
  "eu-firedanger": { label: "Europe Fire Danger", std: false, tip: "Fire Weather Index (3 days back to 3 days ahead) and burnt areas since 2001", absorbs: { "eu-firedanger": "self" } },
  "eu-avalanche":  { label: "Avalanche Danger", std: false, tip: "European avalanche danger level 1 to 5 by region, one day at a time", absorbs: { "eu-avalanche": "self" } },
  "eu-gauges":     { label: "Europe Gauges", std: false, tip: "River levels in France, rain and tide gauges in England, wave buoys around Ireland", absorbs: { "eu-gauges": "self" } },
  buoys: { label: "Buoys", std: false, tip: "Live waves, wind and water temperature from ocean buoys", absorbs: { buoys: "self" } },

  // ================================================================ AIR
  airq: { label: "Air Quality", section: "Live", std: true, tip: "How clean the air is where you are",
    auto: "Official stations (AirNow, UK-AIR, Environment Canada) where five or more are in view; citizen sensors where there are fewer, so Europe and Asia are not empty. Singapore NEA never picked (ads:false).",
    sources: [
      { key: "auto", label: "Auto", tip: "Official stations where they exist, citizen sensors where they do not" },
      { key: "official", label: "Official stations", layers: ["aq-stations"], tip: "Government monitors: checked, accurate, but few outside the US, Canada and UK" },
      { key: "citizen", label: "Citizen sensors", layers: ["aq-sensors"], tip: "Thousands of low-cost sensors, mostly in Europe: dense, but not validated" },
      { key: "sg", label: "Singapore", layers: ["sg-air"], tip: "National Environment Agency PSI and PM2.5 by region", box: [[102.5, 0.5, 105.2, 2.3]] },
    ],
    absorbs: { "aq-stations": "auto", "aq-sensors": "citizen", "sg-air": "sg" } },   // aq-stations is also the "Official stations" source
  smoke: { label: "Smoke & Dust", section: "Daily", std: true, tip: "Wildfire smoke, desert dust and haze",
    auto: "NOAA smoke plumes (analyst-drawn, light / medium / heavy) in North America, MODIS aerosol everywhere else.",
    sources: [
      { key: "auto", label: "Auto", tip: "Smoke plumes in North America, satellite haze elsewhere" },
      { key: "hms", label: "NOAA smoke", layers: ["smoke"], tip: "Plumes drawn by NOAA analysts: light, medium, heavy (North America)" },
      { key: "modis", label: "MODIS", layers: ["aerosol"], tip: "All haze, smoke and dust from space, daily, worldwide" },
      { key: "omi", label: "OMI", layers: ["aerosol"], tip: "Only the absorbing kinds, smoke and dust: clearer plumes" },
    ],
    absorbs: { smoke: "hms", aerosol: "modis" } },
  "aq-forecast": { label: "AQI Forecast", section: "Forecast", std: false, tip: "Air quality for the next 4 days, anywhere on Earth",
    auto: "One source: Copernicus CAMS global forecast (PM2.5, PM10, ozone, NO2, dust); the views are tabs inside the layer.", absorbs: { "aq-forecast": "self" } },
  pollen: { label: "Pollen", section: "Forecast", std: false, tip: "Pollen for the next 4 days in Europe",
    auto: "One source: Copernicus CAMS European ensemble (birch, grass, ragweed, alder, olive, mugwort); the kinds are tabs inside the layer.", absorbs: { pollen: "self" } },
  no2: { label: "Nitrogen Dioxide", std: false, tip: "Traffic and industry pollution seen from space",
    auto: "TEMPO (hourly) over North America, TROPOMI (daily) elsewhere; both are sources inside the layer.", absorbs: { no2: "self" } },

  // ================================================================ RADIO
  propagation: { label: "Propagation", noTabs: true, section: "Forecast", std: true, tip: "Where radio signals can travel today",
    auto: "Single source per view (NOAA SWPC for HF, NOAA GFS for ducting).",
    views: [
      { key: "hf", label: "HF", layers: ["radio-iono"], tip: "Shortwave: maximum usable frequency, electron content, flare absorption" },
      { key: "vhf", label: "VHF/UHF", layers: ["radio-duct"], tip: "Tropospheric ducting: where FM and TV reach beyond the horizon" },
    ],
    absorbs: { "radio-iono": "view hf", "radio-duct": "view vhf" } },
  spots: { label: "Radio Spots", section: "Live", std: true, tip: "Amateur radio signals heard in the last hour", absorbs: { "radio-spots": "self" } },
  groundstations: { label: "Ground Stations", std: false, tip: "Satellite ground stations that are online now", absorbs: { "radio-receivers": "self" } },

  // ================================================================ TRANSPORT
  flights: { label: "Flights", section: "Live", std: true, tip: "Aircraft in the air right now", absorbs: { flights: "self" } },
  roads: { label: "Roads", noTabs: true, section: "Live", std: true, tip: "Live road cameras and traffic",
    auto: "Cameras (the most places). Traffic is regional (Finland, the Netherlands, California, New South Wales). Both ads:false: the whole product is not offered on ad pages.",
    views: [
      { key: "cams", label: "Cameras", layers: ["traffic-cams"], tip: "Live pictures from road-agency cameras", ads: false },
      { key: "traffic", label: "Traffic", layers: ["traffic"], tip: "Road speeds and incidents where agencies publish them", box: [[19.5, 59.5, 32, 70.2], [3.2, 50.7, 7.3, 53.6], [-124.6, 32.4, -114, 42.1], [140.9, -37.6, 154, -28.1]], ads: false },
    ],
    absorbs: { "traffic-cams": "view cams", traffic: "view traffic" } },
  airports: { label: "Airports", std: false, tip: "Airports colored by flying conditions (VFR, IFR)", absorbs: { airports: "self" } },
  ships: { label: "Ships", std: false, tip: "Live ships on the Baltic Sea and around Finland", box: [[16, 56, 32, 70]], absorbs: { ships: "self" } },
  trains: { label: "Trains", std: false, tip: "Live trains in Finland and Norway", box: [[19.5, 59.5, 32, 70.2], [4, 57.5, 31.5, 71.5]], absorbs: { trains: "self" } },
  transit: { label: "Public Transport", std: false, tip: "Live buses, trams, metro, trains and ferries in cities with open data", absorbs: { transit: "self" } },
  ev: { label: "EV Chargers", std: false, tip: "Electric car charging stations", absorbs: { "ev-chargers": "self" } },

  // ================================================================ EARTH
  relief: { label: "Relief", section: "Daily", std: true, multi: true, tip: "The shape of the land: 3D, shading, contour lines, height colors",
    auto: "Options, not views: switch any of them on together (the topographic map is Contours + Shading).",
    views: [
      { key: "3d", label: "3D", layers: ["terrain3d"], tip: "Tilt the map to see mountains in relief" },
      { key: "shade", label: "Shading", layers: ["hillshade"], tip: "Shaded relief that shows ridges and valleys" },
      { key: "contours", label: "Contours", layers: ["contours"], tip: "Lines of equal height with labels" },
      { key: "height", label: "Elevation", layers: ["elevation"], tip: "Height above sea level in color; click for a number" },
    ],
    absorbs: { terrain3d: "view 3d", hillshade: "view shade", contours: "view contours", elevation: "view height" } },
  glaciers: { label: "Glaciers", std: false, tip: "Outlines of the world's glaciers", absorbs: { glaciers: "self" } },
  aquifers: { label: "Aquifers", std: false, tip: "Groundwater aquifers shared by countries", absorbs: { aquifers: "self" } },
  plates: { label: "Plates", std: false, tip: "Tectonic plates and how their edges move", absorbs: { plates: "self" } },
  timezones: { label: "Time Zones", std: false, tip: "Time zones with a live clock for each", absorbs: { timezones: "self" } },
  landcover: { label: "Land Cover", std: false, tip: "Forest, crops, grass, cities at 10 m", absorbs: { landcover: "self" } },
  countries: { label: "Countries", std: false, tip: "Every country: click for capital, population and area", absorbs: { countries: "self" } },
  continents: { label: "Continents", std: false, tip: "The continents and the five oceans", absorbs: { continents: "self" } },
  "us-states": { label: "US States", std: false, tip: "The 50 states and their capitals", absorbs: { "us-states": "self" } },
  "india-states": { label: "India States", std: false, tip: "India's states, union territories and capitals", absorbs: { "india-states": "self" } },
  latlng: { label: "Lat Lng Finder", std: false, tip: "Click the map for latitude and longitude", absorbs: { latlng: "self" } },
  distance: { label: "City Distance", std: false, tip: "Distance and flight time between two places", absorbs: { distance: "self" } },
  antipodes: { label: "Antipodes", std: false, tip: "The point on the opposite side of the Earth", absorbs: { antipodes: "self" } },
  truesize: { label: "True Size", std: false, tip: "Drag a country to compare its true size", absorbs: { truesize: "self" } },
  "us-elections": { label: "US Elections", std: false, tip: "US presidential results by state, 2008 to 2024", absorbs: { "us-elections": "self" } },
  "gas-prices-state": { label: "Gas Prices", std: false, tip: "Gas price by state, weekly (EIA)", absorbs: { "gas-prices-state": "self" } },
  "min-wage-state": { label: "Minimum Wage", std: false, tip: "Minimum wage by state against the federal rate", absorbs: { "min-wage-state": "self" } },
  "cost-of-living-state": { label: "Cost of Living", std: false, tip: "Cost of living by state, US = 100 (BEA)", absorbs: { "cost-of-living-state": "self" } },
  "property-tax-state": { label: "Property Tax", std: false, tip: "Effective property tax rate by state", absorbs: { "property-tax-state": "self" } },
  "rent-state": { label: "Rent", std: false, tip: "Median gross rent by state", absorbs: { "rent-state": "self" } },
  "currency-map": { label: "Currencies", std: false, tip: "Currency of every country, with live ECB rates", absorbs: { "currency-map": "self" } },
  "cost-of-living-world": { label: "Cost of Living", std: false, tip: "Price levels by country, US = 100 (World Bank)", absorbs: { "cost-of-living-world": "self" } },
  "travel-advisories": { label: "Travel Advisories", std: false, tip: "US State Department advisories, levels 1 to 4", absorbs: { "travel-advisories": "self" } },
  "national-parks": { label: "National Parks", std: false, tip: "The 63 US national parks, or every park service unit", absorbs: { "national-parks": "self" } },
  "parks-checklist": { label: "Parks Checklist", std: false, tip: "Mark the national parks you have visited", absorbs: { "parks-checklist": "self" } },
  "airports-world": { label: "World Airports", std: false, tip: "Airports with scheduled service: search by code or name", absorbs: { "airports-world": "self" } },
  "flight-path": { label: "Flight Path", std: false, tip: "Great-circle route between airports with distance and time", absorbs: { "flight-path": "self" } },
  "flight-duration": { label: "Flight Duration", std: false, tip: "Flight-time rings around an airport and the airports in each band", absorbs: { "flight-duration": "self" } },
  "reservoir-levels": { label: "Reservoir Levels", std: false, tip: "How full California's reservoirs are today", absorbs: { "reservoir-levels": "self" } },
  "lake-levels": { label: "Lake Levels", std: false, tip: "US lake and reservoir water levels, rising or falling", absorbs: { "lake-levels": "self" } },
  "sea-level-rise": { label: "Sea Level Rise", std: false, tip: "US coast flooding with 0 to 6 feet of sea level rise", absorbs: { "sea-level-rise": "self" } },
  "climate-zones": { label: "Climate Zones", std: false, tip: "The 30 Koppen-Geiger climate zones of the world", absorbs: { "climate-zones": "self" } },
  "measles-map": { label: "Measles", std: false, tip: "Measles cases by state (CDC)", absorbs: { "measles-map": "self" } },
  "flu-activity": { label: "Flu Activity", std: false, tip: "Flu and respiratory illness by state, weekly (CDC)", absorbs: { "flu-activity": "self" } },
  "wastewater-virus": { label: "Wastewater", std: false, tip: "COVID-19, flu and RSV in wastewater by state (CDC)", absorbs: { "wastewater-virus": "self" } },
  "lyme-disease": { label: "Lyme Disease", std: false, tip: "Lyme disease cases per 100,000 by county (CDC)", absorbs: { "lyme-disease": "self" } },
  "tornado-history": { label: "Tornado History", std: false, tip: "Every US tornado since 1950: filter by decade and rating, zoom in for tracks", absorbs: { "tornado-history": "self" } },
  "us-precip-totals": { label: "Rain Totals", std: false, tip: "Rain and melted snow that fell in the last hour to 30 days: radar and gauges", absorbs: { "us-precip-totals": "self" } },
  "us-snow-depth": { label: "Snow Depth", std: false, tip: "Measured snow depth and the water in the snow, lower 48", absorbs: { "us-snow-depth": "self" } },
  "us-winter-severity": { label: "Winter Severity", std: false, tip: "How much a winter storm will disrupt travel, days 1 to 3", absorbs: { "us-winter-severity": "self" } },
  "us-flash-flood": { label: "Flash Flood Risk", std: false, tip: "The rain that would start flash flooding, 1 to 24 hours", absorbs: { "us-flash-flood": "self" } },
  "us-outlooks": { label: "Outlooks", std: false, tip: "Temperature, precipitation and drought outlooks, and storm discussions", absorbs: { "us-outlooks": "self" } },
  "us-nhc": { label: "Hurricane Cone", std: false, tip: "Forecast track and cone, wind field, arrival time and storm surge of active storms", absorbs: { "us-nhc": "self" } },
  "canada-lightning": { label: "Canada Lightning", std: false, tip: "Lightning over Canada, last 3 hours", absorbs: { "canada-lightning": "self" } },
  "ca-hrdps": { label: "Canada Model", std: false, tip: "2.5 km temperature, precipitation and wind forecast for Canada", absorbs: { "ca-hrdps": "self" } },
  "ca-aq-forecast": { label: "Canada Air Forecast", std: false, tip: "PM2.5 air quality forecast, next 72 hours", absorbs: { "ca-aq-forecast": "self" } },
  "us-airport-delays": { label: "Airport Delays", std: false, tip: "Ground stops, delay programs and closures at US airports", absorbs: { "us-airport-delays": "self" } },
  "storm-reports": { label: "Storm Reports", std: false, tip: "The year's tornado, hail and wind reports: filter by type and month", absorbs: { "storm-reports": "self" } },
  "fourteeners": { label: "14ers", std: false, tip: "The 58 Colorado fourteeners and the other US peaks over 14,000 feet, with a checklist", absorbs: { "fourteeners": "self" } },
  "high-points": { label: "Highest Points", std: false, tip: "The highest point of each of the 50 states", absorbs: { "high-points": "self" } },
  "stadiums": { label: "Stadiums", std: false, tip: "NFL, MLB, NBA, NHL, MLS and college football stadiums", absorbs: { "stadiums": "self" } },
  "ski-resorts": { label: "Ski Resorts", std: false, tip: "Ski areas of the world with their lift counts", absorbs: { "ski-resorts": "self" } },
  "hot-springs": { label: "Hot Springs", std: false, tip: "Thermal springs of the United States with temperatures", absorbs: { "hot-springs": "self" } },
  "power-plants": { label: "Power Plants", std: false, tip: "Power plants of the world by fuel and capacity", absorbs: { "power-plants": "self" } },
  "nuclear-plants": { label: "Nuclear Plants", std: false, tip: "Nuclear plants: operating, building, shut down", absorbs: { "nuclear-plants": "self" } },
  "wind-farms": { label: "Wind Farms", std: false, tip: "Wind farms sized by capacity", absorbs: { "wind-farms": "self" } },
  "solar-farms": { label: "Solar Farms", std: false, tip: "Solar farms sized by capacity", absorbs: { "solar-farms": "self" } },
  "congress-districts": { label: "Congress Districts", std: false, tip: "US House districts by party, 119th Congress", absorbs: { "congress-districts": "self" } },
  "zip-codes": { label: "ZIP Codes", std: false, tip: "Find a ZIP code: place, county, population", absorbs: { "zip-codes": "self" } },
  "area-codes": { label: "Area Codes", std: false, tip: "US area codes by place and state", absorbs: { "area-codes": "self" } },
};

SEASONAL.extendProducts(PRODUCTS);   // the White Christmas, Extremes and Snowfall rows (src/seasonal.js)
GARDEN.extendProducts(PRODUCTS);     // the Growing Zones and Frost Dates rows (src/garden.js)
SEVERE.extendProducts(PRODUCTS);     // the Storm Warnings and Severe Outlook rows (src/severe.js)
WATER.extendProducts(PRODUCTS);      // the Tap Water and PFAS rows (src/water.js)
CAMERAS.extendProducts(PRODUCTS);   // the Speed Cameras and Plate Cameras rows (src/cameras.js)

// layers that no longer have a row of their own and are not folded into a product
export const RETIRED = { forecast: "Point Forecast: already built in (a click on any weather map opens the place forecast); the no-op layer leaves the list for good" };

/** layer id -> { product, role: "auto" | "source" | "view" | "self", key } */
/** layer id -> { product, role: "auto" | "source" | "view" | "self" | "retired", key } */
export function fateOf() {
  const fate = {};
  for (const [pk, p] of Object.entries(PRODUCTS)) {
    for (const [id, how] of Object.entries(p.absorbs || {})) {
      if (fate[id]) throw new Error("layer in two products: " + id);
      if (how === "self") fate[id] = { product: pk, role: "self", key: null };
      else if (how === "auto") fate[id] = { product: pk, role: "auto", key: "auto" };
      else if (how.startsWith("view ")) fate[id] = { product: pk, role: "view", key: how.slice(5) };
      else fate[id] = { product: pk, role: "source", key: how };
    }
  }
  for (const id of Object.keys(RETIRED)) fate[id] = { product: null, role: "retired", key: null };
  return fate;
}
const FATE = fateOf();

// ---------------------------------------------------------------- the browser's copy of a product (what <script id="earthdar-products"> carries)
// source = { key, label, tip, layers?, params?: { layerId: {...} }, box?, ads?, name? (what Auto shows when it has no pick), gate? (map layer ids shown only at Now),
//            pick?: { type: "box", rules: [{ box: [[w,s,e,n]...], minZoom?, name, layers?, params? }], fallback: { name, layers?, params? } }
//                 | { type: "lon", rules: [{ lon, name, params }] } (the satellite whose sub-satellite longitude is nearest the middle of the map) }
// view   = { key, label, tip, layers, params?, sources?, ads?, box? }
const NZ = [[165, -48, 179, -34]], AU = [[112, -44, 155, -9]], EURO_MED = [[-25, 30, 45, 72]], NORTH_AMERICA = [[-170, 14, -50, 75]];
const OFFICIAL_AQ = [[-170, 17, -64, 72], [-142, 41, -52, 84], [-11, 49.5, 2.5, 61]];   // AirNow (United States), Environment Canada, UK-AIR

// The forecast products with a model choice (pipeline/build-model.mjs makes the ECMWF and ICON files; public/js/layers/wind.js reads params.model of the layer).
// view key -> the models besides GFS that have everything the layer needs (ICON has surface fields only: no jet stream, 500 hPa or thickness, stargazing).
// A view that is not listed has no Source (snow level needs the freezing level, which neither model's open data holds).
const BOTH = ["ecmwf", "icon"], ECMWF = ["ecmwf"];
const MODEL_VIEWS = {
  wind: { surface: BOTH, gusts: BOTH, jet: ECMWF },
  temperature: { air: BOTH, feels: BOTH, dew: BOTH, humidity: BOTH, heat: BOTH },
  precip: { rain: BOTH, snowdepth: BOTH, storms: BOTH },
  pressure: { sea: BOTH, upper: ECMWF },
  cloudfc: { cover: BOTH, fog: BOTH },
};
const MODEL_FLAT = { fireweather: BOTH, stargaze: ECMWF };   // products with one layer: the source cell sits on the product
const MODEL_LABEL = { gfs: "GFS (NOAA)", ecmwf: "ECMWF", icon: "ICON (DWD)" };
const MODEL_TIP = { gfs: "NOAA GFS, 25 km, new run every 6 hours", ecmwf: "ECMWF IFS, 25 km, new run every 6 hours", icon: "DWD ICON, 13 km, new run every 6 hours" };
/** [GFS, ...models] as sources that set params.model on every layer in `layers` (GFS says so too: params are merged, so a model chosen earlier must be overwritten) */
const modelSources = (layers, models) => ["gfs", ...models].map((m) => ({ key: m, label: MODEL_LABEL[m], tip: MODEL_TIP[m], params: Object.fromEntries(layers.map((id) => [id, { model: m }])) }));

export function productFor(key, pageAds) {
  const P = PRODUCTS[key];
  const own = Object.entries(P.absorbs).filter(([, h]) => h === "self" || h === "auto").map(([id]) => id);
  const out = { label: P.label, tip: P.tip };
  if (P.box) out.box = P.box;
  if (P.multi) out.multi = true; if (P.noTabs) out.noTabs = true;
  const src = (s, extra) => { const o = { key: s.key, label: s.label, tip: s.tip }; if (s.layers) o.layers = s.layers; if (s.box) o.box = s.box; if (s.ads === false) o.ads = false; return Object.assign(o, extra || {}); };
  const S = (k) => P.sources.find((s) => s.key === k);
  const rest = (extras) => P.sources.slice(1).map((s) => src(s, extras && extras[s.key]));
  if (key === "radar") {
    const live = [src(P.sources[0], { layers: ["radar"], name: "World" })].concat(rest());
    out.views = P.views.map((v) => ({ key: v.key, label: v.label, tip: v.tip, layers: v.layers, sources: v.key === "live" ? live : [] }));   // the forecast view has one source: no choice to show
  } else if (key === "satellite") {
    const gibsSrc = (layer) => [
      src(P.sources[0], { pick: { type: "lon", rules: [
        { lon: -75, name: "GOES-East", params: { [layer]: { source: 0, noTabs: true } } }, { lon: -137, name: "GOES-West", params: { [layer]: { source: 1, noTabs: true } } }, { lon: 140, name: "Himawari", params: { [layer]: { source: 2, noTabs: true } } }] } }),
      ...P.sources.slice(1).map((s, i) => src(s, { params: { [layer]: { source: i, noTabs: true } } })),
    ];
    const tc = P.viewSources.truecolor;
    out.views = P.views.map((v) => {
      const o = { key: v.key, label: v.label, tip: v.tip, layers: v.layers };
      if (v.key === "visible") o.sources = gibsSrc("satellite");
      if (v.key === "infrared") o.sources = gibsSrc("infrared");
      if (v.key === "truecolor") { o.sources = tc.map((t, i) => ({ key: t[0], label: t[1], tip: t[2], params: { truecolor: { source: Math.max(0, i - 1), noTabs: true } } })); o.sources[0].name = "VIIRS"; }
      return o;
    });
  } else if (key === "warnings") {
    // an ad page serves only the feeds whose licence allows ads (warnings.js already does this)
    out.sources = [src(P.sources[0], { layers: ["warnings"], name: "All agencies", params: { warnings: { adsOnly: !!pageAds } } })].concat(rest());
  } else if (key === "quakes") {
    const q = (source) => ({ params: { quakes: { source } } });
    out.sources = [src(P.sources[0], { layers: ["quakes"], params: { quakes: { source: "usgs" } }, pick: { type: "box", rules: [
      { box: NZ, minZoom: 4, name: "GeoNet", layers: ["nz-quakes"], params: {} }, { box: AU, minZoom: 4, name: "Geoscience Australia", layers: ["au-quakes"], params: {} },
      { box: EURO_MED, minZoom: 3, name: "EMSC", params: { quakes: { source: "emsc" } } }], fallback: { name: "USGS" } } })].concat(rest({ usgs: q("usgs"), emsc: q("emsc") }));
  } else if (key === "fires") {
    const fd = (mode) => ({ params: { "fire-detections": { mode } } });
    out.sources = [src(P.sources[0], Object.assign({ layers: ["fire-detections"], name: "VIIRS" }, fd("viirs")))].concat(rest({ viirs: fd("viirs"), "goes-e": fd("East"), "goes-w": fd("West"), modis: { params: { fires: { source: 1, noTabs: true } } } }));
  } else if (key === "airq") {
    out.sources = [src(P.sources[0], { layers: ["aq-stations"], pick: { type: "box", rules: [{ box: OFFICIAL_AQ, name: "Official stations" }], fallback: { name: "Official stations and citizen sensors", layers: ["aq-stations", "aq-sensors"] } } })].concat(rest());
  } else if (key === "smoke") {
    const ae = (i) => ({ params: { aerosol: { source: i, noTabs: true } } });
    out.sources = [src(P.sources[0], { layers: ["smoke"], pick: { type: "box", rules: [{ box: NORTH_AMERICA, name: "NOAA smoke" }], fallback: Object.assign({ name: "MODIS", layers: ["aerosol"] }, ae(0)) } })].concat(rest({ modis: ae(0), omi: ae(1) }));
  } else if (key === "disasters") {
    out.sources = [src(P.sources[0], { layers: ["events"], name: "NASA events" })].concat(rest());
  } else if (key === "volcanoes") {
    out.sources = [src(P.sources[0], { layers: ["volcanoes"], pick: { type: "box", rules: [{ box: NZ, minZoom: 4, name: "GeoNet", layers: ["volcanoes", "nz-volcano"] }], fallback: { name: "NOAA and USGS" } } })].concat(rest());
  } else if (key === "drought") {
    out.sources = [src(P.sources[0], { layers: ["drought-world"], name: "World" })].concat(rest());
  } else if (key === "tides") {
    out.sources = [src(P.sources[0], { layers: ["tides"], name: "NOAA" })].concat(rest());
  } else if (P.views) {
    const VP = { seasurface: { temp: { sst: { source: 0, noTabs: true } }, anomaly: { sst: { source: 1, noTabs: true } } } };
    out.views = P.views.map((v) => { const o = { key: v.key, label: v.label, tip: v.tip, layers: v.layers }; if (v.ads === false) o.ads = false; if (v.box) o.box = v.box; const vp = VP[key] && VP[key][v.key]; if (vp) o.params = vp; return o; });
  } else if (P.sources) throw new Error("product with sources and no Auto rule: " + key);
  else out.layers = own;
  void S;
  if (MODEL_VIEWS[key] && out.views) {
    out.views.forEach((v) => { const m = MODEL_VIEWS[key][v.key]; if (m) v.sources = modelSources(v.layers, m); });
    out.keepSource = true;   // the model stays chosen when the view changes
  } else if (MODEL_FLAT[key] && out.layers) { out.sources = modelSources(out.layers, MODEL_FLAT[key]); out.keepSource = true; }
  return JSON.parse(JSON.stringify(out));
}

/** every layer id a product can switch on */
export const layersOf = (pj) => {
  const ids = new Set(pj.layers || []);
  const walk = (list) => (list || []).forEach((x) => { (x.layers || []).forEach((i) => ids.add(i)); if (x.pick) { x.pick.rules.forEach((r) => (r.layers || []).forEach((i) => ids.add(i))); ((x.pick.fallback || {}).layers || []).forEach((i) => ids.add(i)); } walk(x.sources); });
  walk(pj.sources); walk(pj.views);
  return [...ids];
};

/** what a map page shows, from its layers (switched on at open) and extras (offered):
 *    std      products of its own layers, then the standard products of its extras (rows in the list)
 *    extras   the other products of its extras (inside the collapsed Extras row)
 *    start    the products switched on at open; open = the view or source each opens on (/hd-radar opens Radar on National 1 km)
 *    products the browser's copy of each, with the ads:false views and sources left out when the page's ads flag is true
 *    fwd      layer id -> [product, role, key] for old links, stored state and Earthdar.activate(id) */
export function pageProducts(page) {
  const ads = !!page.ads, std = [], extras = [], start = [], open = {};
  const add = (list, k) => { if (!list.includes(k)) list.push(k); };
  for (const id of page.layers) {
    const f = FATE[id]; if (!f) throw new Error(page.slug + ": layer without a product: " + id);
    if (f.role === "retired") continue;
    add(std, f.product); add(start, f.product);
    const o = open[f.product] || (open[f.product] = {});
    if (f.role === "view") { if (PRODUCTS[f.product].multi) (o.views = o.views || []).push(f.key); else if (!o.view) o.view = f.key; }
    else if (f.role === "source" && !o.source) o.source = f.key;
    const pr = (page.params || {})[id];
    if (id === "aerosol" && pr && typeof pr.source === "number") o.source = ["modis", "omi"][pr.source];   // Smoke and Dust opens on the OMI aerosol index
  }
  for (const id of page.extras) {
    const f = FATE[id]; if (!f) throw new Error(page.slug + ": layer without a product: " + id);
    if (f.role === "retired" || std.includes(f.product)) continue;
    add(PRODUCTS[f.product].std ? std : extras, f.product);
  }
  // `on`: extras the page switches on at open (the storm warnings on /radar). They stay in the Extras row, and the visitor can switch them off for good (core.js: PRO.soft)
  const soft = [];
  for (const id of page.on || []) {
    const f = FATE[id]; if (!f) throw new Error(page.slug + ": layer without a product: " + id);
    if (f.role === "retired" || !(std.includes(f.product) || extras.includes(f.product))) throw new Error(page.slug + ": `on` names " + id + " but the page does not offer it");
    add(start, f.product); add(soft, f.product);
  }
  const products = {}, drop = [];
  for (const k of std.concat(extras)) {
    const pj = productFor(k, ads);
    if (ads) {
      const keep = (x) => x.ads !== false;
      if (pj.views) { pj.views = pj.views.filter(keep); pj.views.forEach((v) => { if (v.sources) v.sources = v.sources.filter(keep); }); if (!pj.views.length) { drop.push(k); continue; } }
      if (pj.sources) pj.sources = pj.sources.filter(keep);
    }
    products[k] = pj;
  }
  const kept = (list) => list.filter((k) => !drop.includes(k));
  for (const k of Object.keys(open)) if (!Object.keys(open[k]).length || !products[k]) delete open[k];
  const fwd = {};
  for (const k of Object.keys(products)) for (const [id, how] of Object.entries(PRODUCTS[k].absorbs)) { const f = FATE[id]; fwd[id] = [k, f.role, f.key]; void how; }
  return { start: kept(start), soft: kept(soft).filter((k) => extras.includes(k)), std: kept(std), extras: kept(extras), products, open, fwd };
}
