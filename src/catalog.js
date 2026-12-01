// The Earthdar catalog: the ONE source of truth for categories, layers and map pages.
//   node build-pages.mjs  reads this file and writes every page of the site as a static file in public/ (landing, one page per category,
//   one page per map, 404, sitemap.xml, robots.txt). The browser gets what it needs from the JSON that is inlined into each map page,
//   so there is no second copy of this data anywhere. The layer FILES (public/js/layers/*.js) register behavior under the same ids;
//   tools/check-catalog.mjs checks that the two agree (ids, labels, titles).
//
// LAYER   id (the registry id used by the layer file; never renamed), cat, label (2-3 words, strip tab), title (full name, region spelled out),
//         region (only for regional layers: [west, south, east, north] or a list of such boxes; the layer is offered on a page only while the
//         user is looking at or around that area), ads (true only when every data source of the layer allows ad-supported use; when unsure false).
// PAGE    slug (URL /<slug>), title (H1 and <title>), menu (2-3 words), description (one plain sentence, the meta description), cat,
//         layers (switched on when the page opens), extras (related layers offered as tabs; regional ones only near their region),
//         view { center: [lng, lat], zoom } (zoom is for a ~730 px high map and is scaled for smaller screens when it shows the whole globe),
//         tag (one short word on the tile), keywords (place and topic words for the search box), params (per-layer options for this page),
//         ads (stored only, no ads are shown: true only when every layer in `layers` and every non-regional extra is ad-safe; the regional
//         layers carry their own flag, so an ad system can hide the ones with ads:false on a page that carries ads).

export const SITE = {
  name: "Earthdar",
  origin: "https://earthdar.com",
  tagline: "Live maps of the Earth",
  summary: "Live maps of weather, hazards, space, the ocean and radio conditions, on a 3D globe or a flat map. Free, no ads, no account.",
};

export const CATEGORIES = [
  { slug: "weather", name: "Weather", description: "Radar, satellite, wind, temperature, rain and snow maps for the whole world." },
  { slug: "hazards", name: "Hazards", description: "Earthquakes, hurricanes, wildfires, volcanoes, floods and official weather alerts." },
  { slug: "space", name: "Space", description: "The ISS and satellites, the aurora, day and night, and where the stars are clearest." },
  { slug: "ocean", name: "Ocean", description: "Sea surface temperature, the warm and cold water of every ocean." },
  { slug: "air", name: "Air", description: "Smoke, dust, haze and air quality from satellites and monitoring networks." },
  { slug: "radio", name: "Radio", description: "HF propagation, ham radio spots, tropospheric ducting and satellite ground stations." },
  { slug: "transport", name: "Transport", description: "Live aircraft positions from community ADS-B receivers." },
  { slug: "earth", name: "Earth", description: "True color imagery of the planet and its city lights at night." },
];

// regional boxes: [west, south, east, north]
const US = [[-170, 17, -64, 72]];
const AFRICA = [-20, -36, 52, 38], SOUTH_ASIA = [60, 5, 100, 38], OCEANIA = [110, -50, 180, 0], SE_ASIA = [90, -12, 141, 25], CARIBBEAN = [-90, 8, -58, 28];

export const LAYERS = {
  // ---- weather
  radar:      { cat: "weather", label: "Radar", title: "Live Weather Radar", ads: false },                 // LibreWXR public server: written OK needed before ads
  hdradar:    { cat: "weather", label: "HD Radar", title: "High-Resolution Weather Radar", ads: true },   // NOAA public domain, ECCC OGL-Canada, DWD GeoNutzV, JMA open license
  satellite:  { cat: "weather", label: "Satellite", title: "Live Satellite Imagery", ads: true },
  infrared:   { cat: "weather", label: "Infrared", title: "Infrared Satellite Imagery", ads: true },
  satrain:    { cat: "weather", label: "Satellite Rain", title: "Satellite Rain Rate (IMERG)", ads: true },
  snow:       { cat: "weather", label: "Snow Cover", title: "Snow Cover from Satellite", ads: true },
  clouds:     { cat: "weather", label: "Observed Clouds", title: "Observed Cloud Cover from Satellite", ads: true },
  forecast:   { cat: "weather", label: "Point Forecast", title: "Weather Forecast for Any Place", ads: true },    // MET Norway: CC BY 4.0 / NLOD
  nowcast:    { cat: "weather", label: "Rain Soon", title: "Rain in the Next 2 Hours", ads: false },        // built from the LibreWXR radar
  wind:       { cat: "weather", label: "Wind", title: "Wind Forecast Map", ads: true },
  temp:       { cat: "weather", label: "Temperature", title: "Air Temperature Forecast", ads: true },
  pressure:   { cat: "weather", label: "Pressure", title: "Sea-Level Pressure and Isobars", ads: true },
  humidity:   { cat: "weather", label: "Humidity", title: "Relative Humidity Forecast", ads: true },
  cloudcover: { cat: "weather", label: "Cloud Forecast", title: "Cloud Cover Forecast", ads: true },
  gusts:      { cat: "weather", label: "Gusts", title: "Wind Gust Forecast", ads: true },
  rain:       { cat: "weather", label: "Rain & Snow", title: "Rain and Snow Forecast", ads: true },
  feels:      { cat: "weather", label: "Feels Like", title: "Feels-Like Temperature", ads: true },
  dewpoint:   { cat: "weather", label: "Dew Point", title: "Dew Point and Wet-Bulb Temperature", ads: true },
  snowlevel:  { cat: "weather", label: "Snow Level", title: "Snow Level and Freezing Level", ads: true },
  snowdepth:  { cat: "weather", label: "Snow Depth", title: "Snow Depth Forecast", ads: true },
  visibility: { cat: "weather", label: "Visibility", title: "Visibility, Fog Risk and Cloud Base", ads: true },
  cape:       { cat: "weather", label: "Storm Energy", title: "Thunderstorm Energy (CAPE)", ads: true },
  jet:        { cat: "weather", label: "Jet Stream", title: "Jet Stream Wind Map", ads: true },
  thickness:  { cat: "weather", label: "Thickness", title: "Thickness and 500 hPa Height", ads: true },
  "hk-rain":  { cat: "weather", label: "Hong Kong Rain", title: "Hong Kong Rain Forecast", region: [112.5, 21, 116, 24], ads: false },   // HKO: commercial use needs written permission
  "sg-rain":  { cat: "weather", label: "Singapore Rain", title: "Singapore Rain Gauges and Forecast", region: [102.5, 0.5, 105.2, 2.3], ads: false },   // data.gov.sg wording to confirm

  // ---- hazards
  quakes:     { cat: "hazards", label: "Earthquakes", title: "Live Earthquake Map", ads: true },
  storms:     { cat: "hazards", label: "Storm Tracks", title: "Hurricane, Typhoon and Cyclone Tracks", ads: true },
  fires:      { cat: "hazards", label: "Fires Worldwide", title: "Active Fires Worldwide (Satellite)", ads: true },
  events:     { cat: "hazards", label: "Natural Events", title: "NASA Natural Events", ads: true },
  gdacs:      { cat: "hazards", label: "Disaster Alerts", title: "UN and EU Disaster Alerts (GDACS)", ads: false },    // reuse terms not captured
  alerts:     { cat: "hazards", label: "US Alerts", title: "US Severe Weather Alerts", region: US, ads: true },
  firewx:     { cat: "hazards", label: "Fire Weather", title: "Fire Weather Index (Hot-Dry-Windy)", ads: true },
  heat:       { cat: "hazards", label: "Heat Stress", title: "Heat Stress (WBGT)", ads: true },
  glofas:     { cat: "hazards", label: "River Floods", title: "River Flood Alerts (GloFAS)", ads: true },
  "af-fires": { cat: "hazards", label: "Fires 24 h", title: "Fire Hotspots, Last 24 Hours (NASA FIRMS)", region: [AFRICA, SOUTH_ASIA, OCEANIA, SE_ASIA, CARIBBEAN], ads: true },
  "af-alerts": { cat: "hazards", label: "Official Alerts", title: "Official Weather Alerts for Africa, South Asia and the Pacific", region: [AFRICA, SOUTH_ASIA, OCEANIA, [-180, -50, -130, 30]], ads: false },
  "ca-alerts": { cat: "hazards", label: "Canada Alerts", title: "Canada Weather Alerts", region: [-142, 41, -52, 84], ads: true },
  "uk-floods": { cat: "hazards", label: "UK Floods", title: "UK Flood Warnings (England)", region: [-6.5, 49.8, 2, 55.9], ads: true },
  "uk-quakes": { cat: "hazards", label: "UK Quakes", title: "UK Earthquakes", region: [-11, 49.5, 2.5, 61], ads: false },       // BGS: licence to confirm
  "uk-warnings": { cat: "hazards", label: "UK Warnings", title: "UK Weather Warnings", region: [-11, 49.5, 2.5, 61], ads: false },   // Met Office: copyright wording to confirm
  "ie-warnings": { cat: "hazards", label: "Ireland Warnings", title: "Ireland Weather Warnings", region: [-11, 51, -5, 55.7], ads: true },   // CC BY 4.0, shown unaltered
  "au-fires": { cat: "hazards", label: "Australia Fires", title: "Australia Bushfires and Warnings", region: [112, -44, 155, -9], ads: false },   // Victoria feed to confirm
  "au-quakes": { cat: "hazards", label: "Australia Quakes", title: "Australia Earthquakes", region: [112, -44, 155, -9], ads: true },
  "nz-quakes": { cat: "hazards", label: "New Zealand Quakes", title: "New Zealand Earthquakes", region: [165, -48, 179, -34], ads: true },
  "nz-volcano": { cat: "hazards", label: "New Zealand Volcanoes", title: "New Zealand Volcano Alert Levels", region: [165, -48, 179, -34], ads: true },
  "nz-alerts": { cat: "hazards", label: "New Zealand Warnings", title: "New Zealand Weather Warnings", region: [165, -48, 179, -34], ads: true },
  "in-alerts": { cat: "hazards", label: "India Alerts", title: "India Weather and Disaster Alerts", region: [67, 6, 98, 37], ads: false },   // NDMA SACHET terms to confirm

  // ---- space
  aurora:     { cat: "space", label: "Aurora", title: "Aurora Forecast", ads: true },
  daynight:   { cat: "space", label: "Day & Night", title: "Day and Night on Earth", ads: true },
  satellites: { cat: "space", label: "Satellites", title: "Live Satellite Tracker", ads: true },
  stargaze:   { cat: "space", label: "Stargazing", title: "Stargazing Forecast", ads: true },

  // ---- ocean
  sst:        { cat: "ocean", label: "Sea Temperature", title: "Sea Surface Temperature", ads: true },

  // ---- air
  aerosol:    { cat: "air", label: "Smoke & Dust", title: "Smoke, Dust and Haze from Satellite", ads: true },
  "sg-air":   { cat: "air", label: "Singapore Air", title: "Singapore Air Quality", region: [102.5, 0.5, 105.2, 2.3], ads: false },

  // ---- radio
  "radio-spots": { cat: "radio", label: "Radio Spots", title: "Live Ham Radio Spots (HF)", ads: false },        // PSK Reporter: ask before ads
  "radio-iono": { cat: "radio", label: "Ionosphere", title: "Ionosphere: MUF, TEC and Radio Absorption", ads: true },
  "radio-duct": { cat: "radio", label: "Tropo Ducting", title: "VHF and UHF Tropospheric Ducting Forecast", ads: true },
  "radio-receivers": { cat: "radio", label: "Ground Stations", title: "Satellite Ground Stations (SatNOGS)", ads: true },

  // ---- transport
  flights:    { cat: "transport", label: "Flights", title: "Live Flight Tracker", ads: true },

  // ---- earth
  truecolor:  { cat: "earth", label: "True Color", title: "True Color Earth Imagery", ads: true },
  nightlights: { cat: "earth", label: "Night Lights", title: "Earth at Night (City Lights)", ads: true },
};


// which script file (public/js/layers/<name>.js) registers which layer: a map page loads only the files its layers need
export const LAYER_FILES = {
  radar: ["radar"], hdradar: ["hdradar"],
  gibs: ["satellite", "infrared", "satrain", "snow", "clouds", "fires", "sst", "aerosol", "truecolor", "nightlights"],
  forecast: ["forecast"], nowcast: ["nowcast"], hazards: ["events", "gdacs", "storms", "alerts"],
  space: ["aurora", "daynight", "satellites"], quakes: ["quakes"], flights: ["flights"],
  wind: ["wind", "temp", "pressure", "humidity", "cloudcover", "gusts"],
  indices: ["rain", "feels", "dewpoint", "snowlevel", "snowdepth", "visibility", "cape", "jet", "thickness", "firewx", "heat", "stargaze"],
  radio: ["radio-spots", "radio-iono", "radio-duct", "radio-receivers"],
  regions: ["ca-alerts"], uk: ["uk-floods", "uk-quakes", "uk-warnings", "ie-warnings"], oceania: ["au-fires", "au-quakes", "nz-quakes", "nz-volcano", "nz-alerts"],
  "asia-english": ["sg-rain", "sg-air", "hk-rain", "in-alerts"], africa: ["glofas", "af-fires", "af-alerts"],
};


const PAGE_DEFS = [
  // ================= Weather
  { slug: "radar", title: "Live Weather Radar", menu: "Radar", cat: "weather", tag: "Live",
    description: "Live weather radar for the whole world: rain and snow for the last 2 hours and the next 30 minutes, on a 3D globe or a flat map.",
    layers: ["radar"], extras: ["hdradar", "nowcast", "satrain", "forecast", "hk-rain", "sg-rain"], view: { center: [-60, 32], zoom: 2.2 },
    keywords: "rain snow precipitation storm doppler" },
  { slug: "hd-radar", title: "High-Resolution Weather Radar", menu: "HD Radar", cat: "weather", tag: "Live",
    description: "Sharp 1 km weather radar for the United States, Canada, Germany and Japan, updated every few minutes.",
    layers: ["hdradar"], extras: ["radar", "nowcast", "forecast"], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "nexrad mrms usa canada germany japan doppler" },
  { slug: "rain-next-2-hours", title: "Rain in the Next 2 Hours", menu: "Rain Soon", cat: "weather", tag: "Nowcast",
    description: "A short-term rain forecast built from how the radar rain is moving, with a minute-by-minute timeline for any spot you click.",
    layers: ["nowcast"], extras: ["radar", "hdradar"], view: { center: [-96, 38], zoom: 4.6 },
    keywords: "nowcast rain starts rain ends will it rain minutes" },
  { slug: "satellite", title: "Live Satellite Imagery", menu: "Satellite", cat: "weather", tag: "Live",
    description: "Live satellite pictures of the Earth from GOES and Himawari, refreshed every 10 minutes with the last 2 hours as a loop.",
    layers: ["satellite"], extras: ["infrared", "clouds", "satrain"], view: { center: [-85, 15], zoom: 1.9 },
    keywords: "goes himawari geocolor clouds weather satellite view" },
  { slug: "infrared-satellite", title: "Infrared Satellite Map", menu: "Infrared", cat: "weather", tag: "Live",
    description: "Infrared satellite imagery showing cloud-top temperature day and night, from GOES and Himawari.",
    layers: ["infrared"], extras: ["satellite", "clouds"], view: { center: [-85, 15], zoom: 1.9 },
    keywords: "ir clouds cold tops goes himawari" },
  { slug: "wind", title: "Live Wind Map", menu: "Wind", cat: "weather", tag: "Forecast",
    description: "Animated wind map of the whole world with a 10 m wind forecast from NOAA, shown as moving particles on a globe or flat map.",
    layers: ["wind"], extras: ["gusts", "jet", "pressure"], view: { center: [-30, 30], zoom: 1.9 },
    keywords: "windy gfs noaa speed direction gale" },
  { slug: "temperature", title: "World Temperature Map", menu: "Temperature", cat: "weather", tag: "Forecast",
    description: "World map of the air temperature forecast at 2 meters, in degrees Celsius or Fahrenheit, from the NOAA GFS model.",
    layers: ["temp"], extras: ["feels", "dewpoint", "humidity", "heat"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "heat cold degrees celsius fahrenheit gfs noaa" },
  { slug: "rain-forecast", title: "Rain and Snow Forecast Map", menu: "Rain Forecast", cat: "weather", tag: "Forecast",
    description: "Hourly rain and snow forecast for the world with precipitation rate and 3-hour totals, rain, snow or mixed, from the NOAA GFS model.",
    layers: ["rain"], extras: ["satrain", "snowdepth", "snow"], view: { center: [10, 30], zoom: 1.9 },
    keywords: "precipitation rainfall snowfall mixed freezing rain total" },
  { slug: "snow", title: "Snow Cover Map", menu: "Snow", cat: "weather", tag: "Daily",
    description: "Daily snow cover of the world from the MODIS satellite, plus the snow depth and snow level forecast.",
    layers: ["snow"], extras: ["snowdepth", "snowlevel", "rain"], view: { center: [30, 55], zoom: 1.9 },
    keywords: "winter snowfall ice modis" },
  { slug: "clouds", title: "Cloud Cover Map", menu: "Clouds", cat: "weather", tag: "Forecast",
    description: "Cloud cover forecast for the world, with the clouds the satellites saw today for comparison.",
    layers: ["cloudcover"], extras: ["clouds", "satellite", "infrared"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "overcast sky cloudy clear" },
  { slug: "pressure", title: "Air Pressure Map", menu: "Pressure", cat: "weather", tag: "Forecast",
    description: "Sea-level air pressure map with isobars, highs and lows, in hPa or inHg, from the NOAA GFS model.",
    layers: ["pressure"], extras: ["wind", "thickness"], view: { center: [-30, 45], zoom: 1.9 },
    keywords: "isobars barometric high low front hpa inhg synoptic" },
  { slug: "humidity", title: "Humidity and Dew Point Map", menu: "Humidity", cat: "weather", tag: "Forecast",
    description: "Relative humidity and dew point forecast for the world, with wet-bulb temperature, from the NOAA GFS model.",
    layers: ["humidity"], extras: ["dewpoint", "feels"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "muggy moisture wet bulb" },
  { slug: "fog-visibility", title: "Visibility and Fog Forecast", menu: "Fog", cat: "weather", tag: "Forecast",
    description: "Forecast of visibility, fog risk and cloud base height for the world from the NOAA GFS model.",
    layers: ["visibility"], extras: ["cloudcover", "humidity"], view: { center: [10, 45], zoom: 2.4 },
    keywords: "mist haze low cloud ceiling" },
  { slug: "thunderstorm-risk", title: "Thunderstorm Risk Map", menu: "Storm Risk", cat: "weather", tag: "Forecast",
    description: "Where thunderstorms can form: convective energy (CAPE) and a thunderstorm risk score from the NOAA GFS model.",
    layers: ["cape"], extras: ["rain", "jet"], view: { center: [-90, 35], zoom: 2.6 },
    keywords: "cape lightning severe convective supercell tornado" },
  { slug: "feels-like", title: "Feels-Like Temperature Map", menu: "Feels Like", cat: "weather", tag: "Forecast",
    description: "Feels-like temperature for the world: wind chill when it is cold and heat index when it is hot.",
    layers: ["feels"], extras: ["temp", "wind", "humidity"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "wind chill heat index apparent temperature" },
  { slug: "jet-stream", title: "Jet Stream Map", menu: "Jet Stream", cat: "weather", tag: "Forecast",
    description: "Animated jet stream winds at 250 hPa, about 10 km up, from the NOAA GFS model.",
    layers: ["jet"], extras: ["wind", "pressure", "thickness"], view: { center: [-30, 45], zoom: 1.9 },
    keywords: "250 hpa upper level winds aviation" },
  { slug: "snow-level", title: "Snow Level Forecast", menu: "Snow Level", cat: "weather", tag: "Forecast",
    description: "The height where falling snow turns to rain, from the freezing level forecast of the NOAA GFS model.",
    layers: ["snowlevel"], extras: ["snowdepth", "thickness", "temp"], view: { center: [10, 46], zoom: 3.4 },
    keywords: "freezing level ski mountains elevation" },
  { slug: "wind-gusts", title: "Wind Gust Forecast Map", menu: "Gusts", cat: "weather", tag: "Forecast",
    description: "Forecast of wind gusts at the surface, in km/h, mph, knots or m/s, from the NOAA GFS model.",
    layers: ["gusts"], extras: ["wind", "pressure"], view: { center: [-30, 40], zoom: 1.9 },
    keywords: "storm gale squall" },
  { slug: "weather-forecast", title: "Weather Forecast for Any Place", menu: "Forecast", cat: "weather", tag: "Click",
    description: "Click anywhere on Earth for the next 24 hours of temperature, wind, humidity, pressure, cloud and rain at that spot.",
    layers: ["forecast"], extras: ["temp", "rain", "wind"], view: { center: [10, 30], zoom: 2.0 },
    keywords: "hourly local point forecast city" },
  { slug: "upper-air", title: "500 hPa and Thickness Maps", menu: "Upper Air", cat: "weather", tag: "Forecast",
    description: "500 hPa height and 1000-500 hPa thickness charts, with the 540 dam rain-snow line, from the NOAA GFS model.",
    layers: ["thickness"], extras: ["jet", "pressure"], view: { center: [-40, 48], zoom: 1.9 },
    keywords: "500mb 540 dam geopotential height weather charts meteorology" },
  { slug: "hong-kong-weather", title: "Hong Kong Weather and Rain Map", menu: "Hong Kong", cat: "weather", tag: "Nowcast",
    description: "Hong Kong and Pearl River Delta rain forecast for the next 2 hours on a 1 km grid, from the Hong Kong Observatory.",
    layers: ["hk-rain"], extras: ["radar"], view: { center: [113.9, 22.4], zoom: 7.6 },
    keywords: "hk hong kong hko kowloon shenzhen guangzhou macau china typhoon" },
  { slug: "singapore-weather", title: "Singapore Weather and Rain Map", menu: "Singapore", cat: "weather", tag: "Live",
    description: "Singapore rain gauges over the last 5 minutes and the 2-hour rain forecast by area, from the National Environment Agency.",
    layers: ["sg-rain"], extras: ["radar", "sg-air"], view: { center: [103.82, 1.35], zoom: 9.6 },
    keywords: "singapore nea rain gauges malaysia johor" },

  // ================= Hazards
  { slug: "earthquakes", title: "Live Earthquake Map", menu: "Earthquakes", cat: "hazards", tag: "Live",
    description: "Live map of earthquakes worldwide from USGS and EMSC for the last hour, day, week or month, colored by depth and sized by magnitude.",
    layers: ["quakes"], extras: ["au-quakes", "nz-quakes", "uk-quakes"], view: { center: [140, 30], zoom: 1.9 },
    keywords: "quake seismic tremor magnitude usgs emsc tsunami" },
  { slug: "hurricanes", title: "Hurricane and Typhoon Tracker", menu: "Hurricanes", cat: "hazards", tag: "Live",
    description: "Active hurricanes, typhoons and cyclones in every ocean basin with their tracks, category and wind speed.",
    layers: ["storms"], extras: ["gdacs", "wind", "satellite"], view: { center: [-60, 20], zoom: 2.2 },
    keywords: "typhoon cyclone tropical storm atlantic pacific nhc category" },
  { slug: "wildfires", title: "Live Wildfire Map", menu: "Wildfires", cat: "hazards", tag: "Daily",
    description: "Active wildfires and fire hotspots worldwide from NASA VIIRS and MODIS satellites, updated daily.",
    layers: ["fires"], extras: ["af-fires", "au-fires", "firewx", "aerosol"], view: { center: [-20, 20], zoom: 1.9 },
    keywords: "fire bushfire forest fire hotspots smoke viirs modis firms" },
  { slug: "volcanoes", title: "Volcano Map", menu: "Volcanoes", cat: "hazards", tag: "Live",
    description: "Erupting and restless volcanoes worldwide from NASA open events, with New Zealand alert levels from GeoNet.",
    layers: ["events"], extras: ["nz-volcano"], view: { center: [150, 15], zoom: 1.9 }, params: { events: { cats: ["volcanoes"] } },
    keywords: "eruption lava ash volcano alert level" },
  { slug: "natural-events", title: "NASA Natural Events Map", menu: "Natural Events", cat: "hazards", tag: "Live",
    description: "Open natural events from NASA: wildfires, volcanoes, storms, floods, dust, ice and more, on one world map.",
    layers: ["events"], extras: ["gdacs", "storms", "fires"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "eonet floods dust ice wildfires volcanoes storms nasa" },
  { slug: "disaster-alerts", title: "Global Disaster Alerts", menu: "Disasters", cat: "hazards", tag: "Live",
    description: "Orange and red disaster alerts for earthquakes, cyclones, floods, volcanoes, droughts and fires from GDACS, the UN and EU alert system.",
    layers: ["gdacs"], extras: ["events", "quakes", "storms"], view: { center: [20, 20], zoom: 1.9 },
    keywords: "gdacs un eu emergency drought flood cyclone alerts" },
  { slug: "weather-alerts", title: "Severe Weather Alerts Map", menu: "Weather Alerts", cat: "hazards", tag: "Live",
    description: "Severe weather warnings from official agencies on one map: the US, Canada, UK, Ireland, New Zealand, India, Africa and the Pacific.",
    layers: ["alerts"], extras: ["ca-alerts", "uk-warnings", "ie-warnings", "nz-alerts", "in-alerts", "af-alerts"], view: { center: [-98, 40], zoom: 3.2 },
    keywords: "us usa warnings watches tornado flood heat winter storm nws national weather service" },
  { slug: "floods", title: "River Flood Alerts Map", menu: "Floods", cat: "hazards", tag: "Daily",
    description: "River flood alerts worldwide from GloFAS, with England flood warnings from the Environment Agency.",
    layers: ["glofas"], extras: ["uk-floods", "gdacs"], view: { center: [20, 20], zoom: 1.9 },
    keywords: "flooding river discharge glofas copernicus flash" },
  { slug: "heat-stress", title: "Heat Stress Map", menu: "Heat Stress", cat: "hazards", tag: "Forecast",
    description: "Heat stress forecast (WBGT) in the sun for the world, from the NOAA GFS model.",
    layers: ["heat"], extras: ["temp", "feels", "humidity"], view: { center: [30, 20], zoom: 1.9 },
    keywords: "wbgt heat wave hot humid danger" },
  { slug: "fire-weather", title: "Fire Weather Forecast", menu: "Fire Weather", cat: "hazards", tag: "Forecast",
    description: "Where weather makes wildfires spread: the Hot-Dry-Windy index forecast, with today's satellite fire hotspots.",
    layers: ["firewx"], extras: ["fires", "wind", "humidity"], view: { center: [-100, 38], zoom: 2.6 },
    keywords: "hot dry windy hdw red flag wildfire danger" },
  { slug: "uk-weather-warnings", title: "UK and Ireland Weather Warnings", menu: "UK & Ireland", cat: "hazards", tag: "Live",
    description: "Met Office and Met Eireann weather warnings, England flood warnings and UK earthquakes on one map.",
    layers: ["uk-warnings"], extras: ["ie-warnings", "uk-floods", "uk-quakes"], view: { center: [-3.5, 54.3], zoom: 4.6 },
    keywords: "uk gb united kingdom britain england scotland wales ireland met office flood met eireann london" },
  { slug: "canada-weather-alerts", title: "Canada Weather Alerts", menu: "Canada", cat: "hazards", tag: "Live",
    description: "Current weather warnings, advisories and statements for Canada from Environment and Climate Change Canada.",
    layers: ["ca-alerts"], extras: ["hdradar"], view: { center: [-96, 56], zoom: 3.0 },
    keywords: "canada eccc ontario quebec alberta british columbia toronto" },
  { slug: "australia-bushfires", title: "Australia Bushfire Map", menu: "Australia", cat: "hazards", tag: "Live",
    description: "Bushfires and emergency warnings from New South Wales, Victoria, Queensland and Western Australia, plus Australian earthquakes.",
    layers: ["au-fires"], extras: ["au-quakes", "af-fires"], view: { center: [134, -27], zoom: 3.4 },
    keywords: "australia nsw victoria queensland western australia fire emergency sydney melbourne" },
  { slug: "new-zealand-hazards", title: "New Zealand Quakes and Volcanoes", menu: "New Zealand", cat: "hazards", tag: "Live",
    description: "New Zealand earthquakes and volcano alert levels from GeoNet, with MetService weather warnings.",
    layers: ["nz-quakes"], extras: ["nz-volcano", "nz-alerts"], view: { center: [172.5, -41], zoom: 4.8 },
    keywords: "nz new zealand geonet auckland wellington christchurch white island ruapehu metservice" },
  { slug: "india-weather-alerts", title: "India Weather Alerts", menu: "India", cat: "hazards", tag: "Live",
    description: "Weather and disaster alerts for India from the National Disaster Management Authority, with river flood alerts.",
    layers: ["in-alerts"], extras: ["glofas", "af-alerts"], view: { center: [80, 22], zoom: 3.9 },
    keywords: "india ndma imd cyclone monsoon delhi mumbai" },

  // ================= Space
  { slug: "satellites", title: "Live Satellite Tracker", menu: "Satellites", cat: "space", tag: "Live",
    description: "Live positions of the ISS and thousands of satellites, with the orbit of any satellite you click.",
    layers: ["satellites"], extras: [], view: { center: [0, 20], zoom: 1.9 },
    keywords: "starlink gps orbit tle celestrak tiangong" },
  { slug: "iss-tracker", title: "Where Is the ISS Right Now?", menu: "ISS Tracker", cat: "space", tag: "Live",
    description: "Live position of the International Space Station and its path over the next 110 minutes.",
    layers: ["satellites"], extras: ["daynight"], view: { center: [0, 20], zoom: 1.9 }, params: { satellites: { group: "stations" } },
    keywords: "international space station iss tiangong orbit overhead" },
  { slug: "aurora", title: "Aurora Forecast Map", menu: "Aurora", cat: "space", tag: "Forecast",
    description: "Aurora oval forecast for the next 30 to 90 minutes from NOAA, with the current Kp index.",
    layers: ["aurora"], extras: ["daynight", "cloudcover"], view: { center: [-30, 66], zoom: 2.3 },
    keywords: "northern lights southern lights kp index borealis australis swpc" },
  { slug: "day-night", title: "Day and Night Map", menu: "Day & Night", cat: "space", tag: "Live",
    description: "Where it is day and night on Earth right now, with the position of the Sun and the twilight line.",
    layers: ["daynight"], extras: ["nightlights", "truecolor"], view: { center: [20, 15], zoom: 1.9 },
    keywords: "terminator sunrise sunset sun position daylight" },
  { slug: "stargazing", title: "Stargazing Forecast Map", menu: "Stargazing", cat: "space", tag: "Forecast",
    description: "Where the night sky is clearest tonight: cloud, moisture, the Moon and darkness in one score.",
    layers: ["stargaze"], extras: ["daynight", "cloudcover"], view: { center: [-40, 30], zoom: 1.9 },
    keywords: "stars astronomy dark sky clear night moon milky way" },

  // ================= Ocean
  { slug: "sea-temperature", title: "Sea Surface Temperature Map", menu: "Sea Temperature", cat: "ocean", tag: "Daily",
    description: "Daily sea surface temperature of every ocean at 1 km, with an anomaly view that shows warm and cold water against normal.",
    layers: ["sst"], extras: ["storms"], view: { center: [-40, 15], zoom: 1.9 },
    keywords: "ocean water temperature el nino anomaly ghrsst mur marine heatwave" },

  // ================= Air
  { slug: "air-quality", title: "Air Quality Map", menu: "Air Quality", cat: "air", tag: "Daily",
    description: "Smoke, dust and haze over the world from satellite aerosol measurements, with Singapore air quality and today's fires.",
    layers: ["aerosol"], extras: ["fires", "sg-air"], view: { center: [60, 25], zoom: 1.9 }, params: { aerosol: { source: 0 } },
    keywords: "pollution pm2.5 psi aod aerosol optical depth" },
  { slug: "smoke-and-dust", title: "Smoke and Dust Map", menu: "Smoke & Dust", cat: "air", tag: "Daily",
    description: "Wildfire smoke and desert dust plumes across the world from the OMI aerosol index, with fire hotspots.",
    layers: ["aerosol"], extras: ["fires", "firewx"], view: { center: [-20, 22], zoom: 1.9 }, params: { aerosol: { source: 1 } },
    keywords: "saharan dust haze plume wildfire smoke omi" },
  { slug: "singapore-air-quality", title: "Singapore Air Quality", menu: "Singapore Air", cat: "air", tag: "Live",
    description: "Singapore PSI and PM2.5 by region from the National Environment Agency.",
    layers: ["sg-air"], extras: ["sg-rain"], view: { center: [103.82, 1.35], zoom: 9.6 },
    keywords: "singapore psi pm2.5 haze nea" },

  // ================= Radio
  { slug: "radio-propagation", title: "HF Radio Propagation Map", menu: "Propagation", cat: "radio", tag: "Live",
    description: "Where shortwave radio can travel: maximum usable frequency, electron content and flare absorption, with day and night.",
    layers: ["radio-iono"], extras: ["radio-spots", "radio-duct", "daynight"], view: { center: [0, 25], zoom: 1.9 },
    keywords: "muf tec drap ionosphere shortwave ham amateur band conditions solar flux kp" },
  { slug: "ham-radio-spots", title: "Live Ham Radio Spots Map", menu: "Radio Spots", cat: "radio", tag: "Live",
    description: "Amateur radio signals heard in the last hour, by band, drawn as great-circle paths between stations.",
    layers: ["radio-spots"], extras: ["radio-iono"], view: { center: [-20, 30], zoom: 1.9 },
    keywords: "psk reporter ft8 ft4 amateur radio 20m 40m 10m dx" },
  { slug: "tropo-ducting", title: "Tropospheric Ducting Forecast", menu: "Tropo Ducting", cat: "radio", tag: "Forecast",
    description: "Where the lower atmosphere can carry VHF and UHF radio far beyond the horizon, from the NOAA GFS model.",
    layers: ["radio-duct"], extras: ["radio-spots"], view: { center: [-10, 40], zoom: 1.9 },
    keywords: "vhf uhf 2m 70cm dx refractivity inversion fm" },
  { slug: "ground-stations", title: "Satellite Ground Stations Map", menu: "Ground Stations", cat: "radio", tag: "Live",
    description: "Satellite ground stations that are online now, from the SatNOGS network.",
    layers: ["radio-receivers"], extras: ["satellites"], view: { center: [0, 30], zoom: 1.9 },
    keywords: "satnogs receivers amateur satellites cubesat" },

  // ================= Transport
  { slug: "flights", title: "Live Flight Tracker", menu: "Flights", cat: "transport", tag: "Live",
    description: "Live aircraft positions from community ADS-B receivers: callsign, type, altitude and speed of planes in the air right now.",
    layers: ["flights"], extras: ["jet", "wind"], view: { center: [-96, 38], zoom: 5.2 },
    keywords: "plane planes aircraft airplanes adsb flightradar airport callsign" },

  // ================= Earth
  { slug: "true-color-earth", title: "True Color Earth Map", menu: "True Color", cat: "earth", tag: "Daily",
    description: "The Earth as satellites saw it yesterday in natural color, from VIIRS and MODIS, with a day-by-day slider.",
    layers: ["truecolor"], extras: ["nightlights", "clouds"], view: { center: [10, 20], zoom: 1.9 },
    keywords: "viirs modis corrected reflectance satellite photo earth view" },
  { slug: "night-lights", title: "Earth at Night: City Lights Map", menu: "Night Lights", cat: "earth", tag: "Daily",
    description: "City lights of the world at night from the VIIRS day/night band, the Earth as seen from space in the dark.",
    layers: ["nightlights"], extras: ["daynight"], view: { center: [20, 30], zoom: 1.9 },
    keywords: "viirs lights cities urban dark light pollution" },
];

const regional = (id) => !!(LAYERS[id] && LAYERS[id].region);

export const PAGES = PAGE_DEFS.map((p) => {
  const ids = p.layers.concat(p.extras.filter((id) => !regional(id)));
  return Object.assign({ params: {}, keywords: "" }, p, { ads: ids.every((id) => LAYERS[id] && LAYERS[id].ads) });
});

// ---------------------------------------------------------------- helpers (also used by build-pages.mjs and tools/check-catalog.mjs)
export const pageBySlug = (slug) => PAGES.find((p) => p.slug === slug);
export const categoryBySlug = (slug) => CATEGORIES.find((c) => c.slug === slug);
export const pagesIn = (cat) => PAGES.filter((p) => p.cat === cat);
/** the first page that switches this layer on (where an old ?layers= link should land) */
export const homeOf = (layerId) => (PAGES.find((p) => p.layers.includes(layerId)) || PAGES.find((p) => p.extras.includes(layerId)) || PAGES[0]).slug;
/** a layer's regions as a list of boxes (empty for a worldwide layer) */
export const boxesOf = (id) => { const r = LAYERS[id] && LAYERS[id].region; return !r ? [] : Array.isArray(r[0]) ? r : [r]; };
/** the layers of a page that are NOT safe for ads (regional extras included): an ad system hides these on a page that carries ads */
export const adUnsafe = (page) => page.layers.concat(page.extras).filter((id) => !LAYERS[id].ads);

// ---- sanity: every layer is on a page, every page id exists, slugs are unique and do not clash with files or routes
(function check() {
  const reserved = new Set(["api", "data", "css", "js", "fonts", "terms", "sources", "index", "404", "sitemap", "robots", "favicon"]);
  const seen = new Set(CATEGORIES.map((c) => c.slug));
  for (const p of PAGES) {
    if (seen.has(p.slug) || reserved.has(p.slug)) throw new Error("slug clash: " + p.slug);
    seen.add(p.slug);
    if (!CATEGORIES.some((c) => c.slug === p.cat)) throw new Error(p.slug + ": unknown category " + p.cat);
    for (const id of p.layers.concat(p.extras)) if (!LAYERS[id]) throw new Error(p.slug + ": unknown layer " + id);
  }
  for (const id of Object.keys(LAYERS)) if (!PAGES.some((p) => p.layers.includes(id) || p.extras.includes(id))) throw new Error("layer on no page: " + id);
})();
