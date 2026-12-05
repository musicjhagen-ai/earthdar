// The Earthdar catalog: the ONE source of truth for categories, layers and map pages.
//   node build-pages.mjs  reads this file and writes every page of the site as a static file in public/ (landing, one page per category,
//   one page per map, 404, sitemap.xml, robots.txt). The browser gets what it needs from the JSON that is inlined into each map page,
//   so there is no second copy of this data anywhere. The layer FILES (public/js/layers/*.js) register behavior under the same ids;
//   tools/check-catalog.mjs checks that the two agree (ids, labels, titles).
//
// LAYER   id (the registry id used by the layer file; never renamed), cat, label (2-3 words, strip tab), title (full name, region spelled out),
//         region (only for regional layers: [west, south, east, north] or a list of such boxes; the layer is offered on a page only while the
//         user is looking at or around that area), ads (true only when every data source of the layer allows ad-supported use; when unsure false).
//         base (optional, "light": the page whose first layer this is opens on the Light base map, so colored weather stands out; the visitor's own choice wins)
//         noCommercial (true when the data license FORBIDS commercial use outright, not merely unconfirmed: a page with such a layer gets no Gear links)
// PAGE    slug (URL /<slug>), title (H1 and <title>), menu (2-3 words), description (one plain sentence, the meta description), cat,
//         layers (switched on when the page opens), extras (related layers offered as tabs; regional ones only near their region),
//         on (optional: ids of extras that are switched on when the page opens, like the storm warnings on /radar; they stay in the Extras row and the visitor can switch them off for good),
//         view { center: [lng, lat], zoom } (zoom is for a ~730 px high map and is scaled for smaller screens when it shows the whole globe),
//         tag (one short word on the tile), keywords (place and topic words for the search box), params (per-layer options for this page),
//         seoTitle (the <title>, 60 characters at most; the H1 above stays short), keywords also feed the SEO notes in research/seo-keywords.md,
//         hidden (optional, true: the page is built but kept out of every menu, the category page and the sitemap, and is noindex: for a map that has no data yet),
//         ads (stored only, no ads are shown: true only when every layer in `layers` and every non-regional extra is ad-safe; the regional
//         layers carry their own flag, so an ad system can hide the ones with ads:false on a page that carries ads),
//         tool (optional: "orrery" | "moon" | "stars" | "passes" | "train": the page is not a map but a tool page, built by src/sky-pages.js (passes and train: src/sat-pages.js); it has no layers, so its ads flag is true).

import { REGIONS } from "./radar-regions.js";
import { GARDEN } from "./garden.js";   // Growing Zones and Frost Dates maps (layers, layer file, pages)
import { SEASONAL } from "./seasonal.js";   // White Christmas, Snowfall and the Extremes pages: their layers, layer files and map pages
import { WATER } from "./water.js";        // the Tap Water and PFAS layers and maps (US); their city pages are built from src/water-pages.js
import { SEVERE } from "./severe.js";      // the SPC severe weather outlook layer and page (the NWS storm warnings layer `storm-warn` is listed below)
import { CAMERAS } from "./cameras.js";     // the speed camera and license plate camera layers and pages (src/cameras.js)

export const SITE = {
  name: "Earthdar",
  origin: "https://earthdar.com",
  tagline: "Live maps of the Earth",
  seoTitle: "Earthdar: Free Live Weather Radar, Wind and Earth Maps",
  seoDescription: "Free live weather radar for the whole world, plus wind, satellite, earthquake, hurricane, aurora and flight maps on one 3D globe. No sign-up.",
  summary: "Live maps of weather, hazards, space, the ocean and radio conditions, on a 3D globe or a flat map. Free, no account.",
};

export const CATEGORIES = [
  { slug: "weather-radar", name: "Radar", h1: "Weather Radar by Country and City", seoTitle: "Weather Radar by Country and City: Live Maps | Earthdar", description: "Weather radar maps by country: the US, Canada, the UK, Europe, Japan, Australia, India and more, with a radar page for 300 cities." },
  { slug: "weather", name: "Weather", h1: "Weather Maps", seoTitle: "Weather Maps: Radar, Wind, Satellite, Forecasts | Earthdar", description: "Radar, satellite, wind, temperature, rain and snow maps for the whole world, and live weather stations." },
  { slug: "hazards", name: "Hazards", h1: "Hazard Maps", seoTitle: "Hazard Maps: Earthquakes, Hurricanes, Wildfires | Earthdar", description: "Earthquakes, hurricanes, wildfires, volcanoes, tsunamis, floods, droughts, the severe weather outlook and official weather warnings worldwide." },
  { slug: "space", name: "Space", h1: "Space Maps", seoTitle: "Space Maps: Star Map, Moon Phase, ISS and Aurora | Earthdar", description: "A live star map, the solar system, the moon phase, the ISS and satellites, rocket launches, the aurora, eclipses, meteor showers and the clearest skies." },
  { slug: "ocean", name: "Ocean", h1: "Ocean Maps", seoTitle: "Ocean Maps: Waves, Tides, Buoys, Sea Temperature | Earthdar", description: "Waves, swell, surf, tides, buoys, sea temperature, sea ice and plankton." },
  { slug: "air", name: "Air", h1: "Air Quality Maps", seoTitle: "Air Quality Maps: Smoke, Dust and Haze | Earthdar", description: "Air quality stations, citizen sensors, wildfire smoke, dust, haze and nitrogen dioxide from monitoring networks and satellites." },
  { slug: "radio", name: "Radio", h1: "Radio Maps", seoTitle: "Radio Maps: HF Propagation and Ham Radio Spots | Earthdar", description: "HF propagation, ham radio spots, tropospheric ducting and satellite ground stations." },
  { slug: "transport", name: "Transport", h1: "Transport Maps", seoTitle: "Transport Maps: Flights, Ships, Trains, Cameras | Earthdar", description: "Live aircraft, ships, trains, traffic cameras, road incidents, EV charging stations and airport weather." },
  { slug: "earth", name: "Earth", h1: "Earth Maps", seoTitle: "Earth Maps: 3D Terrain, Elevation, True Color | Earthdar", description: "True color imagery, city lights at night, 3D terrain, elevation, tectonic plates, time zones and land cover." },
];

// regional boxes: [west, south, east, north]
const US = [[-170, 17, -64, 72]];
const AFRICA = [-20, -36, 52, 38], SOUTH_ASIA = [60, 5, 100, 38], OCEANIA = [110, -50, 180, 0], SE_ASIA = [90, -12, 141, 25], CARIBBEAN = [-90, 8, -58, 28];
const FI = [19.5, 59.5, 32, 70.2], NO = [4, 57.5, 31.5, 71.5], NL = [3.2, 50.7, 7.3, 53.6], CA = [-124.6, 32.4, -114, 42.1], NSW = [140.9, -37.6, 154, -28.1];

export const LAYERS = {
  // ---- weather
  radar:      { base: "light", cat: "weather", label: "Radar", title: "Live Weather Radar", ads: true },                  // LibreWXR API data: CC BY 4.0, "no ban on commercial use" (librewxr.net/terms, 2026-11-17); credit "Weather data via LibreWXR (librewxr.net)"; Italian (DPC) tiles CC BY-SA 4.0
  hdradar:    { base: "light", cat: "weather", label: "HD Radar", title: "High-Resolution Weather Radar", ads: true },   // NOAA public domain, ECCC OGL-Canada, DWD GeoNutzV, JMA open license
  satellite:  { cat: "weather", label: "Satellite", title: "Live Satellite Imagery", ads: true },
  infrared:   { cat: "weather", label: "Infrared", title: "Infrared Satellite Imagery", ads: true },
  satrain:    { cat: "weather", label: "Satellite Rain", title: "Satellite Rain Rate (IMERG)", ads: true },
  snow:       { base: "light", cat: "weather", label: "Snow Cover", title: "Snow Cover from Satellite", ads: true },
  clouds:     { cat: "weather", label: "Observed Clouds", title: "Observed Cloud Cover from Satellite", ads: true },
  forecast:   { cat: "weather", label: "Point Forecast", title: "Weather Forecast for Any Place", ads: true },    // MET Norway: CC BY 4.0 / NLOD
  nowcast:    { base: "light", cat: "weather", label: "Rain Soon", title: "Rain in the Next 2 Hours", ads: true },         // built from the LibreWXR radar (CC BY 4.0, commercial use allowed)
  wind:       { base: "light", cat: "weather", label: "Wind", title: "Wind Forecast Map", ads: true },
  temp:       { cat: "weather", label: "Temperature", title: "Air Temperature Forecast", ads: true },
  pressure:   { cat: "weather", label: "Pressure", title: "Sea-Level Pressure and Isobars", ads: true },
  humidity:   { cat: "weather", label: "Humidity", title: "Relative Humidity Forecast", ads: true },
  cloudcover: { cat: "weather", label: "Cloud Forecast", title: "Cloud Cover Forecast", ads: true },
  gusts:      { base: "light", cat: "weather", label: "Gusts", title: "Wind Gust Forecast", ads: true },
  rain:       { base: "light", cat: "weather", label: "Rain & Snow", title: "Rain and Snow Forecast", ads: true },
  feels:      { cat: "weather", label: "Feels Like", title: "Feels-Like Temperature", ads: true },
  dewpoint:   { cat: "weather", label: "Dew Point", title: "Dew Point and Wet-Bulb Temperature", ads: true },
  snowlevel:  { cat: "weather", label: "Snow Level", title: "Snow Level and Freezing Level", ads: true },
  snowdepth:  { cat: "weather", label: "Snow Depth", title: "Snow Depth Forecast", ads: true },
  visibility: { base: "light", cat: "weather", label: "Visibility", title: "Visibility, Fog Risk and Cloud Base", ads: true },
  cape:       { base: "light", cat: "weather", label: "Storm Energy", title: "Thunderstorm Energy (CAPE)", ads: true },
  jet:        { base: "light", cat: "weather", label: "Jet Stream", title: "Jet Stream Wind Map", ads: true },
  thickness:  { cat: "weather", label: "Thickness", title: "Thickness and 500 hPa Height", ads: true },
  "hk-rain":  { base: "light", cat: "weather", label: "Hong Kong Rain", title: "Hong Kong Rain Forecast", region: [112.5, 21, 116, 24], ads: false, noCommercial: true },   // HKO: commercial use needs written permission
  "sg-rain":  { base: "light", cat: "weather", label: "Singapore Rain", title: "Singapore Rain Gauges and Forecast", region: [102.5, 0.5, 105.2, 2.3], ads: false },   // data.gov.sg wording to confirm

  // ---- hazards
  quakes:     { cat: "hazards", label: "Earthquakes", title: "Live Earthquake Map", ads: true },
  storms:     { cat: "hazards", label: "Storm Tracks", title: "Hurricane, Typhoon and Cyclone Tracks", ads: true },
  fires:      { cat: "hazards", label: "Fires Worldwide", title: "Active Fires Worldwide (Satellite)", ads: true },
  events:     { cat: "hazards", label: "Natural Events", title: "NASA Natural Events", ads: true },
  gdacs:      { cat: "hazards", label: "Disaster Alerts", title: "UN and EU Disaster Alerts (GDACS)", ads: false },    // reuse terms not captured
  alerts:     { cat: "hazards", label: "US Alerts", title: "US Severe Weather Alerts", region: US, ads: true },
  "storm-warn": { cat: "hazards", label: "Storm Warnings", title: "Tornado and Severe Thunderstorm Warnings (NWS)", ads: true },   // NWS storm-based warning polygons read by the browser from api.weather.gov: US government work, public domain; drawn only where the view is on US territory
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

  // ======== terrain and base maps (public/js/layers/terrain.js, public/js/basemaps.js)
  terrain3d: { cat: "earth", label: "3D Terrain", title: "3D Terrain Map", ads: true },
  hillshade: { cat: "earth", label: "Hillshade", title: "Hillshade Map", ads: true },
  contours:  { cat: "earth", label: "Contour Lines", title: "Contour Lines Map", ads: true },
  elevation: { cat: "earth", label: "Elevation", title: "Elevation Map", ads: true },

  // ======== transport: traffic cameras, traffic, ships, trains, EV charging (public/js/layers/transport.js)
  "traffic-cams": { cat: "transport", label: "Traffic Cams", title: "Live Traffic Cameras", ads: false },   // Caltrans, NZTA, TfL, DriveBC, Austin, Calgary: no commercial grant found; Digitraffic, Hong Kong, Singapore OK
  traffic:        { cat: "transport", label: "Traffic", title: "Traffic and Road Incidents", region: [FI, NL, CA, NSW], ads: false },   // Digitraffic CC BY 4.0, NDW CC0; CHP terms not read
  ships:          { cat: "transport", label: "Ships", title: "Live Ships", region: [16, 56, 32, 70], ads: true },   // Digitraffic Marine CC BY 4.0, commercial OK with credit
  trains:         { cat: "transport", label: "Trains", title: "Live Trains", region: [FI, NO], ads: true },   // Digitraffic CC BY 4.0, Entur NLOD (CC BY compatible)
  "ev-chargers":  { cat: "transport", label: "EV Chargers", title: "EV Charging Stations", ads: true },   // Open Charge Map: CC BY 4.0 providers only (stub until a key is set)

  // ======== air quality, smoke and wildfires (public/js/layers/air.js, fire.js)
  // ---- air
  "aq-stations": { cat: "air", label: "Air Stations", title: "Air Quality Stations", ads: true },
  //   AirNow (US EPA + partner agencies; files.airnowtech.org): "These data are not fully verified or validated and should be considered preliminary and subject to change"
  //   (docs.airnowapi.org); US government data, no commercial restriction found, credit AirNow. UK-AIR (Defra): "All content is available under the Open Government
  //   Licence v3.0, except where otherwise stated" (uk-air.defra.gov.uk data licence page). Environment and Climate Change Canada AQHI: ECCC end-use licence (commercial use OK).
  "aq-sensors": { cat: "air", label: "Citizen Sensors", title: "Citizen Air Quality Sensors", ads: true },
  //   Sensor.Community: footer link "DB Contents License" = Open Data Commons DbCL 1.0 (opendatacommons.org/licenses/dbcl/1-0/), commercial use allowed; credit "Sensor.Community contributors".
  smoke: { cat: "air", label: "Wildfire Smoke", title: "Wildfire Smoke Plumes", ads: true },                       // NOAA HMS: US government, public domain
  no2: { cat: "air", label: "Nitrogen Dioxide", title: "Nitrogen Dioxide from Satellite", ads: true },            // NASA GIBS, TROPOMI (Copernicus Sentinel-5P, free and open) and TEMPO (NASA, provisional): NASA open data

  // ---- hazards
  "fire-detections": { cat: "hazards", label: "Active Fires", title: "Active Fires (Satellite Hotspots)", ads: true },   // NASA FIRMS VIIRS + GIBS GOES FireTemp: NASA open data, credit FIRMS / GIBS
  "fire-perimeters": { cat: "hazards", label: "Fire Perimeters", title: "Wildfire Perimeters", ads: true },
  //   NIFC WFIGS: no use restriction on the item, only a no-warranty disclaimer. CWFIS: Open Government Licence - Canada. EFFIS: "content owned by the EU on this website
  //   is licensed under the Creative Commons Attribution 4.0 International (CC BY 4.0) licence ... reuse is allowed, provided appropriate credit is given" (forest-fire.emergency.copernicus.eu/about-effis/data-license).

  // ======== live weather stations and river levels (public/js/layers/stations.js, rivers.js)
  // ads: true because every network is public domain or an open licence that allows commercial use with credit:
  //   NOAA AWC METAR + NDBC buoys: "NOAA/NWS data are in the public domain" (weather.gov/disclaimer)
  //   JMA AMeDAS: "may be used in accordance with ... Public Data License (Version 1.0)", the source must be cited
  //   IMGW-PIB: statutory re-use of public sector information, credit IMGW-PIB (census 2026-12-01: OK)
  //   GeoSphere Austria: "Lizenz Creative Commons Namensnennung 4.0" (CC BY 4.0)
  //   MeteoSwiss OGD: "may be used without restriction; the source must be cited" (the warnings clause does not apply: no warnings are shown)
  //   SMHI: "Med våra öppna data följer licensvillkoren Creative commons Erkännande 4.0 SE" (smhi.se, read 2026-12-01)
  //   Buienradar feed: "mag vrij worden gebruikt onder voorwaarde van bronvermelding buienradar.nl inclusief een hyperlink" (the popup carries the link)
  //   ECCC SWOB: "a worldwide, royalty-free, perpetual, non-exclusive licence to use the Information, including for commercial purposes"
  stations: { cat: "weather", label: "Stations", title: "Live Weather Stations Worldwide", ads: true },
  // ads: true: NOAA/NWS gauges public domain; PEGELONLINE "Datenlizenz Deutschland Zero 2.0" (commercial use, any change);
  //   IMGW-PIB statutory re-use; ECCC licence (commercial use stated); Environment Agency Open Government Licence v3.0
  rivers: { cat: "hazards", label: "River Levels", title: "Live River Levels and Gauges", ads: true },

  // ======== hazards, space, aviation and reference maps (hazards2.js, space2.js, aviation.js, reference.js)
  // ---- hazards (script file hazards2.js)
  // ads: USDM "available and authorized for use by third parties, including by commercial and non-commercial entities" (droughtmonitor.unl.edu/About/Permission.aspx), credit "courtesy of NDMC"
  drought:    { cat: "hazards", label: "Drought", title: "US Drought Monitor", region: US, ads: true },
  // ads: NASA GIBS / LANCE are open data (earthdata.nasa.gov data use policy: freely available, no restrictions)
  floodmap:   { cat: "hazards", label: "Flood Map", title: "Flood Map from Satellite", ads: true },
  // ads: NOAA NCEI (public domain, US government work) and USGS (public domain). Smithsonian GVP is NOT used.
  volcanoes:  { cat: "hazards", label: "Volcanoes", title: "Volcanoes: Eruptions and Alert Levels", ads: true },
  // ads: NOAA/NWS bulletins, NCEI tsunami database and NDBC DART buoys are US government works (public domain)
  tsunami:    { cat: "hazards", label: "Tsunami Alerts", title: "Tsunami Alerts and DART Buoys", ads: true },

  // ---- space (script file space2.js)
  // ads false: Launch Library 2 only states a rate limit ("15 non-authenticated requests per hour"), no commercial terms: ask The Space Devs first
  launches:   { cat: "space", label: "Rocket Launches", title: "Rocket Launches and Launch Pads", ads: false },
  // ads: computed in the browser with astronomy-engine (MIT)
  sunmoon:    { cat: "space", label: "Sun and Moon", title: "Sun and Moon Times for Any Place", ads: true },
  // ads: NASA GSFC eclipse site "Permission is freely granted to reproduce the data when accompanied by an acknowledgment" (credit shown in the popup)
  eclipses:   { cat: "space", label: "Eclipse Paths", title: "Solar Eclipse Paths", ads: true },
  // ads: facts from the IMO working list (not copyrightable), peaks computed with astronomy-engine
  meteors:    { cat: "space", label: "Meteor Showers", title: "Meteor Showers and Where to See Them", ads: true },

  // ---- transport (script file aviation.js)
  // ads: METAR from NOAA AWC (public domain), airports from OurAirports ("released to the Public Domain, no restrictions")
  airports:   { cat: "transport", label: "Airports", title: "Airports and Flight Conditions", ads: true },

  // ---- earth (script file reference.js)
  // ads: PB2002 under Open Data Commons Attribution License 1.0, credit "Hugo Ahlenius, Nordpil and Peter Bird" (shown in the map credits)
  plates:     { cat: "earth", label: "Tectonic Plates", title: "Tectonic Plates and Plate Boundaries", ads: true },
  // ads: timezone-boundary-builder is ODbL 1.0 (commercial use allowed with credit), credit shown in the map credits; the file is offered unchanged-in-kind (a simplified copy of the database)
  timezones:  { cat: "earth", label: "Time Zones", title: "World Time Zones with Live Clocks", ads: true },
  // ads: ESA WorldCover 2021 CC BY 4.0 + OpenStreetMap ODbL via VersaTiles, credits shown in the map credits
  landcover:  { cat: "earth", label: "Land Cover", title: "Land Cover: Forest, Crops, Grass and Cities", ads: true },

  // ======== ocean: waves, swell, surf, tides, buoys, sea ice, chlorophyll (ocean.js, ocean-tides.js, ocean-gibs.js)
  waves:      { cat: "ocean", label: "Wave Height", title: "Ocean Wave Height Forecast", ads: true },
  swell:      { cat: "ocean", label: "Swell", title: "Swell Forecast: Height, Period and Direction", ads: true },
  waveperiod: { cat: "ocean", label: "Wave Period", title: "Wave Period Forecast", ads: true },
  surf:       { cat: "ocean", label: "Surf Spots", title: "Surf Spots and Surf Forecast", ads: true },
  tides:      { cat: "ocean", label: "Tide Stations", title: "Tide Times and Tide Stations (NOAA)", ads: true },
  "ca-tides": { cat: "ocean", label: "Canada Tides", title: "Canada Tide Stations (Canadian Hydrographic Service)", region: [-142, 41, -52, 84], ads: false, noCommercial: true },   // CHS licence forbids commercial use
  buoys:      { cat: "ocean", label: "Ocean Buoys", title: "Ocean Buoys: Waves, Wind and Water Temperature", ads: true },
  seaice:     { cat: "ocean", label: "Sea Ice", title: "Sea Ice Concentration and Extent", ads: true },
  chlorophyll: { cat: "ocean", label: "Chlorophyll", title: "Ocean Chlorophyll from Satellite", ads: true },

  // ======== official weather warnings worldwide (public/js/layers/warnings.js)
  warnings: { cat: "hazards", label: "World Warnings", title: "Weather Warnings Worldwide", ads: false },
};


// which script file (public/js/layers/<name>.js) registers which layer: a map page loads only the files its layers need
export const LAYER_FILES = {
  radar: ["radar"], hdradar: ["hdradar"],
  gibs: ["satellite", "infrared", "satrain", "snow", "clouds", "fires", "sst", "aerosol", "truecolor", "nightlights"],
  forecast: ["forecast"], nowcast: ["nowcast"], hazards: ["events", "gdacs", "storms", "alerts", "storm-warn"],
  space: ["aurora", "daynight", "satellites"], quakes: ["quakes"], flights: ["flights"],
  wind: ["wind", "temp", "pressure", "humidity", "cloudcover", "gusts"],
  indices: ["rain", "feels", "dewpoint", "snowlevel", "snowdepth", "visibility", "cape", "jet", "thickness", "firewx", "heat", "stargaze"],
  radio: ["radio-spots", "radio-iono", "radio-duct", "radio-receivers"],
  regions: ["ca-alerts"], uk: ["uk-floods", "uk-quakes", "uk-warnings", "ie-warnings"], oceania: ["au-fires", "au-quakes", "nz-quakes", "nz-volcano", "nz-alerts"],
  "asia-english": ["sg-rain", "sg-air", "hk-rain", "in-alerts"], africa: ["glofas", "af-fires", "af-alerts"],
  terrain: ["terrain3d", "hillshade", "contours", "elevation"],
  transport: ["traffic-cams", "traffic", "ships", "trains", "ev-chargers"],
  air: ["aq-stations", "aq-sensors", "smoke", "no2"],
  fire: ["fire-detections", "fire-perimeters"],
  stations: ["stations"],
  rivers: ["rivers"],
  hazards2: ["drought", "floodmap", "volcanoes", "tsunami"],
  space2: ["launches", "sunmoon", "eclipses", "meteors"],
  aviation: ["airports"],
  reference: ["plates", "timezones", "landcover"],
  ocean: ["waves", "swell", "waveperiod", "surf"],
  "ocean-tides": ["tides", "ca-tides", "buoys"],
  "ocean-gibs": ["seaice", "chlorophyll"],
  warnings: ["warnings"],
};


const PAGE_DEFS = [
  // ================= Weather
  { slug: "radar", title: "World Weather Radar", seoTitle: "World Weather Radar: Live Global Radar Map | Earthdar", menu: "World Radar", cat: "weather", tag: "Live",
    description: "Free live world weather radar on a 3D globe: rain and snow anywhere, the last 2 hours of radar plus a 30-minute forecast. No sign-up needed.",
    layers: ["radar"], extras: ["storm-warn", "spc", "hdradar", "nowcast", "satrain", "forecast", "hk-rain", "sg-rain"], on: ["storm-warn"], view: { center: [-60, 32], zoom: 2.2 },
    keywords: "rain snow precipitation storm doppler world weather radar global full earth live map worldwide" },
  { slug: "hd-radar", title: "HD Weather Radar", seoTitle: "HD Weather Radar Map: US, Canada, Germany, Japan | Earthdar", menu: "HD Radar", cat: "weather", tag: "Live",
    description: "Sharp 1 km live weather radar for the United States, Canada, Germany and Japan, updated every few minutes. Free, no sign-up.",
    layers: ["hdradar"], extras: ["storm-warn", "spc", "radar", "nowcast", "forecast"], on: ["storm-warn"], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "nexrad mrms usa canada germany japan doppler hd radar high resolution live map" },
  { slug: "rain-next-2-hours", title: "Rain Radar: Next 2 Hours", seoTitle: "Rain Radar: Will It Rain in the Next 2 Hours? | Earthdar", menu: "Rain Soon", cat: "weather", tag: "Nowcast",
    description: "Will it rain soon? A rain radar forecast for the next 2 hours, built from how the radar rain is moving, with a minute-by-minute timeline for any spot.",
    layers: ["nowcast"], extras: ["radar", "hdradar"], view: { center: [-96, 38], zoom: 4.6 },
    keywords: "nowcast rain starts ends will it minutes radar today" },
  { slug: "satellite", title: "Live Satellite Weather Map", seoTitle: "Live Satellite Weather Map: GOES and Himawari | Earthdar", menu: "Satellite", cat: "weather", tag: "Live",
    description: "Live satellite weather map of the Earth from GOES and Himawari, refreshed every 10 minutes, with the last 2 hours as a loop.",
    layers: ["satellite"], extras: ["infrared", "clouds", "satrain"], view: { center: [-85, 15], zoom: 1.9 },
    keywords: "goes himawari geocolor clouds weather satellite view map live" },
  { slug: "infrared-satellite", title: "Infrared Satellite Map", seoTitle: "Infrared Satellite Map: Live Cloud Tops | Earthdar", menu: "Infrared", cat: "weather", tag: "Live",
    description: "Infrared satellite map showing cloud-top temperature day and night from GOES and Himawari, with a 2-hour loop.",
    layers: ["infrared"], extras: ["satellite", "clouds"], view: { center: [-85, 15], zoom: 1.9 },
    keywords: "ir clouds cold tops goes himawari infrared satellite imagery weather map" },
  { slug: "wind", title: "Live Wind Map", seoTitle: "Wind Map: Live Wind Speed and Direction Forecast | Earthdar", menu: "Wind Map", cat: "weather", tag: "Forecast",
    description: "Animated wind map of the whole world: live wind speed and direction forecast as moving particles on a globe or flat map, from NOAA GFS.",
    layers: ["wind"], extras: ["gusts", "jet", "pressure"], view: { center: [-30, 30], zoom: 1.9 },
    keywords: "windy gfs noaa speed direction gale wind map live world forecast" },
  { slug: "temperature", title: "World Temperature Map", seoTitle: "World Temperature Map: Live Forecast in °C and °F | Earthdar", menu: "Temperature", cat: "weather", tag: "Forecast",
    description: "World temperature map: the air temperature forecast at 2 meters in degrees Celsius or Fahrenheit, from the NOAA GFS model.",
    layers: ["temp"], extras: ["feels", "dewpoint", "humidity", "heat"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "heat cold degrees celsius fahrenheit gfs noaa world temperature map today" },
  { slug: "rain-forecast", title: "Rain and Snow Forecast Map", seoTitle: "Rain Forecast Map: Hourly Rain and Snow Worldwide | Earthdar", menu: "Rain Forecast", cat: "weather", tag: "Forecast",
    description: "Rain forecast map for the world: hourly rain and snow, precipitation rate and 3-hour totals, rain, snow or mixed, from the NOAA GFS model.",
    layers: ["rain"], extras: ["satrain", "snowdepth", "snow"], view: { center: [10, 30], zoom: 1.9 },
    keywords: "precipitation rainfall snowfall mixed freezing rain total forecast map will it snow" },
  { slug: "snow", title: "Snow Cover Map", seoTitle: "Snow Map: Daily Snow Cover of the World | Earthdar", menu: "Snow Map", cat: "weather", tag: "Daily",
    description: "Snow map of the world: daily snow cover from the MODIS satellite, plus the snow depth and snow level forecast.",
    layers: ["snow"], extras: ["snowdepth", "snowlevel", "rain"], view: { center: [30, 55], zoom: 1.9 },
    keywords: "winter snowfall ice modis snow map cover" },
  { slug: "clouds", title: "Cloud Cover Map", seoTitle: "Cloud Cover Map: Forecast and Satellite Clouds | Earthdar", menu: "Clouds", cat: "weather", tag: "Forecast",
    description: "Cloud cover map: the cloud forecast for the world next to the clouds satellites saw today.",
    layers: ["cloudcover"], extras: ["clouds", "satellite", "infrared"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "overcast sky cloudy clear cloud cover map live clouds" },
  { slug: "pressure", title: "Weather Pressure Map", seoTitle: "Weather Pressure Map: Isobars, Highs and Lows | Earthdar", menu: "Pressure", cat: "weather", tag: "Forecast",
    description: "Weather pressure map with isobars, highs and lows, in hPa or inHg, from the NOAA GFS model.",
    layers: ["pressure"], extras: ["wind", "thickness"], view: { center: [-30, 45], zoom: 1.9 },
    keywords: "isobars barometric high low front hpa inhg synoptic pressure map weather" },
  { slug: "humidity", title: "Humidity Map", seoTitle: "Humidity Map: World Humidity and Dew Point | Earthdar", menu: "Humidity", cat: "weather", tag: "Forecast",
    description: "Humidity map of the world: relative humidity and dew point forecast, with wet-bulb temperature, from the NOAA GFS model.",
    layers: ["humidity"], extras: ["dewpoint", "feels"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "muggy moisture wet bulb humidity map world" },
  { slug: "fog-visibility", title: "Fog and Visibility Map", seoTitle: "Fog and Visibility Forecast Map for the World | Earthdar", menu: "Fog", cat: "weather", tag: "Forecast",
    description: "Fog forecast map: visibility, fog risk and cloud base height for the world from the NOAA GFS model.",
    layers: ["visibility"], extras: ["cloudcover", "humidity"], view: { center: [10, 45], zoom: 2.4 },
    keywords: "mist haze low cloud ceiling fog map forecast visibility" },
  { slug: "thunderstorm-risk", title: "Thunderstorm Risk Map", seoTitle: "Thunderstorm Map: Risk and CAPE Forecast | Earthdar", menu: "Storm Risk", cat: "weather", tag: "Forecast",
    description: "Thunderstorm map: where storms can form, with convective energy (CAPE) and a thunderstorm risk score from the NOAA GFS model.",
    layers: ["cape"], extras: ["rain", "jet"], view: { center: [-90, 35], zoom: 2.6 },
    keywords: "cape lightning severe convective supercell tornado thunderstorm map storm forecast" },
  { slug: "feels-like", title: "Feels-Like Temperature Map", seoTitle: "Feels-Like Temperature Map: Chill and Heat | Earthdar", menu: "Feels Like", cat: "weather", tag: "Forecast",
    description: "Feels-like temperature map of the world: wind chill when it is cold and heat index when it is hot.",
    layers: ["feels"], extras: ["temp", "wind", "humidity"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "wind chill heat index apparent temperature feels like map" },
  { slug: "jet-stream", title: "Jet Stream Map", seoTitle: "Jet Stream Forecast Map: Live Jetstream Winds | Earthdar", menu: "Jet Stream", cat: "weather", tag: "Forecast",
    description: "Jet stream forecast map: where the jetstream is today and the next days, animated winds at 250 hPa (about 10 km up) from the NOAA GFS model.",
    layers: ["jet"], extras: ["wind", "pressure", "thickness"], view: { center: [-30, 45], zoom: 1.9 },
    keywords: "250 hpa upper level winds aviation jet stream map today live" },
  { slug: "snow-level", title: "Snow Level Forecast", seoTitle: "Snow Level Forecast: Freezing Level Map | Earthdar", menu: "Snow Level", cat: "weather", tag: "Forecast",
    description: "Snow level forecast map: the height where falling snow turns to rain, from the freezing level of the NOAA GFS model.",
    layers: ["snowlevel"], extras: ["snowdepth", "thickness", "temp"], view: { center: [10, 46], zoom: 3.4 },
    keywords: "freezing level ski mountains elevation snow map" },
  { slug: "wind-gusts", title: "Wind Gust Forecast Map", seoTitle: "Wind Gust Map: Forecast in km/h, mph and Knots | Earthdar", menu: "Gusts", cat: "weather", tag: "Forecast",
    description: "Wind gust map: the forecast of surface wind gusts in km/h, mph, knots or m/s, from the NOAA GFS model.",
    layers: ["gusts"], extras: ["wind", "pressure"], view: { center: [-30, 40], zoom: 1.9 },
    keywords: "storm gale squall wind gust map" },
  { slug: "weather-forecast", title: "World Weather Forecast Map", seoTitle: "Weather Forecast Map: Click Any Place on Earth | Earthdar", menu: "Forecast", cat: "weather", tag: "Click",
    description: "Weather forecast map of the world: click any place on Earth for the next 24 hours of temperature, wind, humidity, pressure, cloud and rain.",
    layers: ["forecast"], extras: ["temp", "rain", "wind"], on: ["temp"], view: { center: [10, 30], zoom: 2.0 },
    keywords: "hourly local point forecast city weather map by" },
  { slug: "upper-air", title: "500 hPa and Thickness Maps", seoTitle: "500 hPa Map and Thickness Chart: Upper Air Maps | Earthdar", menu: "Upper Air", cat: "weather", tag: "Forecast",
    description: "Upper air maps: 500 hPa height and 1000-500 hPa thickness charts with the 540 dam rain-snow line, from the NOAA GFS model.",
    layers: ["thickness"], extras: ["jet", "pressure"], view: { center: [-40, 48], zoom: 1.9 },
    keywords: "500mb 540 dam geopotential height weather charts meteorology upper air maps" },
  { slug: "hong-kong-weather", title: "Hong Kong Rain Map", seoTitle: "Hong Kong Weather Radar and Rain Forecast Map | Earthdar", menu: "Hong Kong", cat: "weather", tag: "Nowcast",
    description: "Hong Kong weather radar and rain map: the Pearl River Delta rain forecast for the next 2 hours on a 1 km grid, from the Hong Kong Observatory.",
    layers: ["hk-rain"], extras: ["radar"], view: { center: [113.9, 22.4], zoom: 7.6 },
    keywords: "hk hong kong hko kowloon shenzhen guangzhou macau china typhoon radar" },
  { slug: "singapore-weather", title: "Singapore Rain Map", seoTitle: "Singapore Weather Radar and Rain Map | Earthdar", menu: "Singapore", cat: "weather", tag: "Live",
    description: "Singapore weather radar and rain map: rain gauges over the last 5 minutes and the 2-hour rain forecast by area, from the National Environment Agency.",
    layers: ["sg-rain"], extras: ["radar", "sg-air"], view: { center: [103.82, 1.35], zoom: 9.6 },
    keywords: "singapore nea rain gauges malaysia johor radar" },
  { slug: "weather-stations", title: "Live Weather Stations Worldwide", menu: "Stations", cat: "weather", tag: "Live",
    description: "Live temperature, wind, pressure, humidity and visibility from thousands of weather stations worldwide: airports, buoys and national networks.",
    layers: ["stations"], extras: ["temp", "wind", "pressure", "rivers"], view: { center: [8, 42], zoom: 2.6 },
    keywords: "observations measured current station metar airport buoy synop network now real time" },
  { slug: "temperature-now", title: "Current Temperature Map", menu: "Temperature Now", cat: "weather", tag: "Live",
    description: "Current air temperature measured at thousands of weather stations worldwide, in degrees Celsius or Fahrenheit, updated every 10 minutes.",
    layers: ["stations"], extras: ["temp", "feels", "humidity"], view: { center: [8, 42], zoom: 2.6 },
    params: { stations: { field: "temp" } }, keywords: "how hot how cold right now degrees celsius fahrenheit measured actual current temp" },
  { slug: "wind-now", title: "Current Wind Observations", menu: "Wind Now", cat: "weather", tag: "Live",
    description: "Measured wind speed, direction and gusts at thousands of stations worldwide, drawn as wind barbs, in km/h, mph, knots or m/s.",
    layers: ["stations"], extras: ["wind", "gusts", "pressure"], view: { center: [8, 42], zoom: 2.6 },
    params: { stations: { field: "wind" } }, keywords: "wind barbs gale storm knots beaufort measured actual current gust anemometer" },

  // ================= Hazards
  { slug: "earthquakes", title: "Live Earthquake Map", seoTitle: "Earthquake Map: Live Earthquakes Today Worldwide | Earthdar", menu: "Earthquakes", cat: "hazards", tag: "Live",
    description: "Live earthquake map of the world from USGS and EMSC: quakes of the last hour, day, week or month, colored by depth and sized by magnitude.",
    layers: ["quakes"], extras: ["au-quakes", "nz-quakes", "uk-quakes"], view: { center: [140, 30], zoom: 1.9 },
    keywords: "quake seismic tremor magnitude usgs emsc tsunami earthquake map live earthquakes today latest" },
  { slug: "hurricanes", title: "Hurricane Tracker", seoTitle: "Hurricane Tracker: Live Hurricane and Typhoon Map | Earthdar", menu: "Hurricanes", cat: "hazards", tag: "Live",
    description: "Live hurricane tracker: active hurricanes, typhoons and cyclones in every ocean basin with their tracks, category and wind speed.",
    layers: ["storms"], extras: ["gdacs", "wind", "satellite"], view: { center: [-60, 20], zoom: 2.2 },
    keywords: "typhoon cyclone tropical storm atlantic pacific nhc category hurricane tracker live map" },
  { slug: "wildfires", title: "Live Wildfire Map", menu: "Wildfires", cat: "hazards", tag: "Live",
    description: "Active wildfires worldwide: satellite fire hotspots from the last 24 hours and a live 10-minute view of the Americas, with fire perimeters and smoke.",
    layers: ["fire-detections"], extras: ["fire-perimeters", "smoke", "fires", "af-fires", "au-fires", "firewx", "aerosol"], view: { center: [-20, 20], zoom: 1.9 },
    keywords: "fire bushfire forest fire hotspots smoke viirs modis firms goes fire map near me active fires" },
  { slug: "volcanoes", title: "Volcano Map: Eruptions and Alert Levels", menu: "Volcanoes", cat: "hazards", tag: "Live",
    description: "Significant volcanic eruptions of the last 100 years and the USGS alert level of every US volcano, with NASA events and New Zealand alert levels.",
    layers: ["volcanoes"], extras: ["events", "nz-volcano", "quakes"], view: { center: [150, 15], zoom: 1.9 }, params: { events: { cats: ["volcanoes"] } },
    keywords: "eruption lava ash volcano alert level vei usgs ncei noaa kilauea etna" },
  { slug: "natural-events", title: "NASA Natural Events Map", seoTitle: "Natural Disasters Map: Live NASA Natural Events | Earthdar", menu: "Natural Events", cat: "hazards", tag: "Live",
    description: "Natural disasters map: open natural events from NASA, including wildfires, volcanoes, storms, floods, dust and ice, on one world map.",
    layers: ["events"], extras: ["gdacs", "storms", "fires"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "eonet floods dust ice wildfires volcanoes storms nasa natural disasters map" },
  { slug: "disaster-alerts", title: "Global Disaster Alerts", seoTitle: "Global Disaster Alerts Map: Live GDACS Alerts | Earthdar", menu: "Disasters", cat: "hazards", tag: "Live",
    description: "Global disaster alerts map: orange and red alerts for earthquakes, cyclones, floods, volcanoes, droughts and fires from GDACS, the UN and EU alert system.",
    layers: ["gdacs"], extras: ["events", "quakes", "storms", "warnings"], view: { center: [20, 20], zoom: 1.9 },
    keywords: "gdacs un eu emergency drought flood cyclone alerts disaster map" },
  { slug: "weather-alerts", title: "Severe Weather Alerts Map", seoTitle: "Weather Alerts Map: Severe Weather Warnings | Earthdar", menu: "Weather Alerts", cat: "hazards", tag: "Live",
    description: "Weather alerts map: official severe weather warnings for the US, Canada, UK, Ireland, New Zealand, India, Africa and the Pacific on one map.",
    layers: ["alerts"], extras: ["spc", "ca-alerts", "uk-warnings", "ie-warnings", "nz-alerts", "in-alerts", "af-alerts"], view: { center: [-98, 40], zoom: 3.2 },
    keywords: "us usa warnings watches tornado flood heat winter storm nws national weather service map alert" },
  { slug: "floods", title: "Flood Map: Satellite Flood Detection", menu: "Floods", cat: "hazards", tag: "Daily",
    description: "Flood water seen by the VIIRS and MODIS satellites over the last 3 days, with river flood alerts from GloFAS and England flood warnings.",
    layers: ["floodmap"], extras: ["glofas", "uk-floods", "gdacs"], view: { center: [20, 20], zoom: 1.9 },
    keywords: "flooding flooded river inundation viirs modis lance glofas copernicus flash" },
  { slug: "heat-stress", title: "Heat Stress Map", seoTitle: "Heat Stress Map: WBGT Forecast for the World | Earthdar", menu: "Heat Stress", cat: "hazards", tag: "Forecast",
    description: "Heat stress map: the WBGT heat stress forecast in the sun for the world, from the NOAA GFS model.",
    layers: ["heat"], extras: ["temp", "feels", "humidity"], view: { center: [30, 20], zoom: 1.9 },
    keywords: "wbgt heat wave hot humid danger map" },
  { slug: "fire-weather", title: "Fire Weather Forecast", seoTitle: "Fire Weather Forecast Map: Hot-Dry-Windy Index | Earthdar", menu: "Fire Weather", cat: "hazards", tag: "Forecast",
    description: "Fire weather map: where weather makes wildfires spread, the Hot-Dry-Windy index forecast, with today's satellite fire hotspots.",
    layers: ["firewx"], extras: ["fires", "wind", "humidity"], view: { center: [-100, 38], zoom: 2.6 },
    keywords: "hot dry windy hdw red flag wildfire danger fire weather map" },
  { slug: "uk-weather-warnings", title: "UK and Ireland Weather Warnings", seoTitle: "UK Weather Warnings Map: Met Office Alerts | Earthdar", menu: "UK & Ireland", cat: "hazards", tag: "Live",
    description: "UK weather warnings map: Met Office and Met Eireann warnings, England flood warnings and UK earthquakes on one map.",
    layers: ["uk-warnings"], extras: ["ie-warnings", "uk-floods", "uk-quakes", "warnings"], view: { center: [-3.5, 54.3], zoom: 4.6 },
    keywords: "uk gb united kingdom britain england scotland wales ireland met office flood eireann london weather warnings" },
  { slug: "canada-weather-alerts", title: "Canada Weather Alerts", seoTitle: "Canada Weather Alerts Map: Warnings and Watches | Earthdar", menu: "Canada Alerts", cat: "hazards", tag: "Live",
    description: "Canada weather alerts map: current warnings, advisories and statements from Environment and Climate Change Canada.",
    layers: ["ca-alerts"], extras: ["hdradar"], view: { center: [-96, 56], zoom: 3.0 },
    keywords: "canada eccc ontario quebec alberta british columbia toronto weather warnings" },
  { slug: "australia-bushfires", title: "Australia Bushfire Map", seoTitle: "Australia Bushfire Map: Live Fires and Warnings | Earthdar", menu: "Australia Fires", cat: "hazards", tag: "Live",
    description: "Australia bushfire map: fires and emergency warnings from New South Wales, Victoria, Queensland and Western Australia, plus earthquakes.",
    layers: ["au-fires"], extras: ["au-quakes", "af-fires"], view: { center: [134, -27], zoom: 3.4 },
    keywords: "australia nsw victoria queensland western fire emergency sydney melbourne map" },
  { slug: "new-zealand-hazards", title: "New Zealand Quakes and Volcanoes", seoTitle: "New Zealand Earthquakes and Volcano Alert Levels | Earthdar", menu: "New Zealand", cat: "hazards", tag: "Live",
    description: "New Zealand earthquakes and volcano alert levels from GeoNet, with MetService weather warnings.",
    layers: ["nz-quakes"], extras: ["nz-volcano", "nz-alerts"], view: { center: [172.5, -41], zoom: 4.8 },
    keywords: "nz new zealand geonet auckland wellington christchurch white island ruapehu metservice earthquakes today" },
  { slug: "india-weather-alerts", title: "India Weather Alerts", seoTitle: "India Weather Alerts Map: Cyclone Warnings | Earthdar", menu: "India Alerts", cat: "hazards", tag: "Live",
    description: "India weather alerts map: weather and disaster alerts from the National Disaster Management Authority, with river flood alerts.",
    layers: ["in-alerts"], extras: ["glofas", "af-alerts"], view: { center: [80, 22], zoom: 3.9 },
    keywords: "india ndma imd cyclone monsoon delhi mumbai weather warnings" },
  { slug: "fire-perimeters", title: "Wildfire Perimeter Map", menu: "Fire Perimeters", cat: "hazards", tag: "Live",
    description: "Current wildfire boundaries: United States incidents from NIFC, Canadian fire polygons from CWFIS and burnt areas in Europe from EFFIS.",
    layers: ["fire-perimeters"], extras: ["fire-detections", "smoke", "fires", "au-fires", "af-fires"], view: { center: [-112, 45], zoom: 3.2 },
    keywords: "fire boundary fire map nifc wfigs inciweb cwfis effis burnt area acres containment incident" },
  { slug: "river-levels", title: "Live River Levels and Gauges", menu: "River Levels", cat: "hazards", tag: "Live",
    description: "Live river gauges in the United States, Germany, Poland, Canada and England, colored by flood stage, with a 48-hour graph for each gauge.",
    layers: ["rivers"], extras: ["glofas", "uk-floods", "alerts"], view: { center: [-30, 46], zoom: 2.3 },
    keywords: "river gauge stage flood level water height discharge streamflow usgs nws pegel flooding creek" },
  { slug: "us-drought-monitor", title: "US Drought Monitor Map", menu: "Drought", cat: "hazards", tag: "Weekly",
    description: "The weekly US Drought Monitor map: abnormally dry to exceptional drought across the United States, from NDMC, USDA and NOAA.",
    layers: ["drought"], extras: ["alerts", "rain", "heat", "firewx"], view: { center: [-98, 39], zoom: 3.4 },
    keywords: "dry dryness water shortage usdm ndmc usda farm crops exceptional extreme severe moderate" },
  { slug: "tsunami-alerts", title: "Tsunami Alerts and DART Buoys Map", menu: "Tsunami", cat: "hazards", tag: "Live",
    description: "Current tsunami bulletins from the Pacific and National Tsunami Warning Centers, DART buoys and every damaging tsunami of the last 30 years.",
    layers: ["tsunami"], extras: ["quakes", "events"], view: { center: [-170, 20], zoom: 1.9 },
    keywords: "tsunami warning watch advisory ptwc ntwc dart buoy wave earthquake ocean ncei noaa" },
  { slug: "weather-warnings", title: "Weather Warnings Worldwide", seoTitle: "Weather Warnings Worldwide Map: Official Alerts | Earthdar", menu: "World Warnings", cat: "hazards", tag: "Live",
    description: "Official weather warnings from more than 100 national weather services on one live map: storms, floods, heat, wind, snow and more, colored by severity.",
    layers: ["warnings"], extras: ["alerts", "ca-alerts", "uk-warnings", "ie-warnings", "nz-alerts", "in-alerts", "af-alerts", "gdacs"], view: { center: [15, 30], zoom: 1.9 },
    keywords: "weather warnings alerts world global official national weather service severe storm flood heat wind snow cap meteoalarm wmo" },
  { slug: "europe-weather-warnings", title: "Europe Weather Warnings", seoTitle: "Europe Weather Warnings Map: MeteoAlarm Alerts | Earthdar", menu: "Europe Warnings", cat: "hazards", tag: "Live",
    description: "Live weather warnings for 39 European countries from MeteoAlarm and the national weather services, colored yellow, orange and red.",
    layers: ["warnings"], extras: ["uk-warnings", "ie-warnings", "uk-floods", "gdacs"], view: { center: [14, 50], zoom: 3.6 },
    keywords: "europe meteoalarm yellow orange red warning germany france spain italy uk poland sweden norway greece wind storm snow heat eumetnet dwd" },
  { slug: "africa-weather-warnings", title: "Africa Weather Warnings", seoTitle: "Africa Weather Warnings Map: Official Alerts | Earthdar", menu: "Africa Warnings", cat: "hazards", tag: "Live",
    description: "Official weather warnings and advisories from African national weather services, including Kenya, Tanzania, Ghana, Nigeria, Morocco and Algeria.",
    layers: ["warnings"], extras: ["af-alerts", "glofas", "af-fires", "gdacs"], view: { center: [20, 3], zoom: 3.1 },
    keywords: "africa kenya tanzania ghana nigeria algeria mozambique zambia madagascar heavy rain flood drought advisory cap" },
  { slug: "asia-weather-warnings", title: "Asia Weather Warnings", seoTitle: "Asia Weather Warnings Map: Official Alerts | Earthdar", menu: "Asia Warnings", cat: "hazards", tag: "Live",
    description: "Official weather warnings from Asian weather services, including India, Indonesia, South Korea, Thailand, Saudi Arabia, Kazakhstan and Russia.",
    layers: ["warnings"], extras: ["in-alerts", "storms", "gdacs", "glofas"], view: { center: [90, 32], zoom: 2.9 },
    keywords: "asia india indonesia korea thailand saudi arabia kazakhstan russia japan typhoon monsoon heat dust storm warnings" },
  { slug: "latin-america-weather-warnings", title: "Latin America Weather Warnings", seoTitle: "Latin America Weather Warnings Map | Earthdar", menu: "Latin America", cat: "hazards", tag: "Live",
    description: "Official weather warnings for Argentina, Chile, Colombia, Ecuador, Paraguay, Uruguay, Central America and the Caribbean.",
    layers: ["warnings"], extras: ["storms", "gdacs", "glofas"], view: { center: [-68, -8], zoom: 2.9 },
    keywords: "latin america south america argentina chile colombia ecuador paraguay uruguay caribbean central america trinidad dominican alerta" },
  { slug: "oceania-weather-warnings", title: "Oceania Weather Warnings", seoTitle: "Oceania Weather Warnings Map: Pacific Alerts | Earthdar", menu: "Oceania Warnings", cat: "hazards", tag: "Live",
    description: "Weather warnings for New Zealand and the Pacific islands, with Australian bushfire warnings and tropical cyclone tracks.",
    layers: ["warnings"], extras: ["nz-alerts", "au-fires", "storms", "gdacs"], view: { center: [160, -20], zoom: 3.0 },
    keywords: "oceania pacific new zealand fiji vanuatu solomon islands samoa tonga cyclone metservice warnings" },
  { slug: "north-america-weather-warnings", title: "North America Weather Warnings", seoTitle: "North America Weather Warnings: US and Canada | Earthdar", menu: "North America", cat: "hazards", tag: "Live",
    description: "Weather warnings for the United States and Canada from the National Weather Service and Environment Canada, with Mexico and the Caribbean.",
    layers: ["warnings"], extras: ["alerts", "ca-alerts", "storms", "hdradar"], view: { center: [-98, 44], zoom: 3.2 },
    keywords: "north america usa united states canada nws eccc tornado blizzard winter storm hurricane warnings watches advisories" },

  // ================= Space
  { slug: "satellites", title: "Live Satellite Tracker", seoTitle: "Satellite Tracker: Live Satellites and ISS Map | Earthdar", menu: "Satellites", cat: "space", tag: "Live",
    description: "Live satellite tracker: positions of the ISS and thousands of satellites, with the orbit of any satellite you click.",
    layers: ["satellites"], extras: [], view: { center: [0, 20], zoom: 1.9 },
    keywords: "starlink gps orbit tle celestrak tiangong satellite tracker" },
  { slug: "iss-tracker", title: "ISS Tracker: Where Is the ISS?", seoTitle: "ISS Tracker: Where Is the ISS Right Now? | Earthdar", menu: "ISS Tracker", cat: "space", tag: "Live",
    description: "ISS tracker: the live position of the International Space Station and its path over the next 110 minutes.",
    layers: ["satellites"], extras: ["daynight"], view: { center: [0, 20], zoom: 1.9 }, params: { satellites: { group: "stations" } },
    keywords: "international space station iss tiangong orbit overhead where is the right now" },
  // `tool: "passes" | "train"`: built by src/sat-pages.js (templates/passes.html, public/js/sat-engine.js + sat-view.js); the 100+ city pages /satellite-passes/<city> are made there too
  { slug: "satellite-passes", title: "ISS and Starlink Passes Tonight", seoTitle: "ISS and Starlink Passes Tonight: Visible Satellite Passes", menu: "Sat Passes", cat: "space", tag: "Live", tool: "passes",
    description: "Visible ISS, Tiangong, Hubble and Starlink passes for your place or 100 cities: time, direction, height and brightness for the next 10 nights.",
    layers: [], extras: [], view: { center: [0, 0], zoom: 0 },
    keywords: "iss pass tonight visible overhead starlink tiangong hubble satellite flyover sighting spot the station when can i see the space station near me" },
  { slug: "starlink-train", title: "What's That Line of Lights in the Sky?", seoTitle: "What's That Line of Lights in the Sky? Starlink Train", menu: "Starlink Train", cat: "space", tag: "Live", tool: "train",
    description: "A line of lights in the sky is usually a Starlink train. See which Starlink launch can be seen from your place in the next nights, and when.",
    layers: [], extras: [], view: { center: [0, 0], zoom: 0 },
    keywords: "starlink train line of lights in the sky string of lights satellites tonight ufo lights moving in a line spacex launch visible" },
  { slug: "aurora", title: "Aurora Forecast Map", seoTitle: "Aurora Forecast Map: Northern Lights Tonight | Earthdar", menu: "Aurora", cat: "space", tag: "Forecast",
    description: "Aurora forecast map: the northern and southern lights oval for the next 30 to 90 minutes from NOAA, with the current Kp index.",
    layers: ["aurora"], extras: ["daynight", "cloudcover"], view: { center: [-30, 66], zoom: 2.3 },
    keywords: "northern lights southern kp index borealis australis swpc aurora forecast tonight" },
  { slug: "day-night", title: "Day and Night Map", seoTitle: "Day and Night Map: Where It Is Day Right Now | Earthdar", menu: "Day & Night", cat: "space", tag: "Live",
    description: "Day and night map: where it is day and night on Earth right now, with the position of the Sun and the twilight line.",
    layers: ["daynight"], extras: ["nightlights", "truecolor"], view: { center: [20, 15], zoom: 1.9 },
    keywords: "terminator sunrise sunset sun position daylight day night map world" },
  { slug: "stargazing", title: "Stargazing Forecast Map", seoTitle: "Stargazing Forecast Map: Clearest Skies Tonight | Earthdar", menu: "Stargazing", cat: "space", tag: "Forecast",
    description: "Stargazing forecast map: where the night sky is clearest tonight, with cloud, moisture, the Moon and darkness in one score.",
    layers: ["stargaze"], extras: ["daynight", "cloudcover"], view: { center: [-40, 30], zoom: 1.9 },
    keywords: "stars astronomy dark sky clear night moon milky way stargazing forecast" },
  { slug: "rocket-launches", title: "Rocket Launch Schedule Map", menu: "Launches", cat: "space", tag: "Live",
    description: "Upcoming rocket launches around the world with a live countdown, launch pads, rocket and mission, from Launch Library 2.",
    layers: ["launches"], extras: ["satellites", "daynight"], view: { center: [-60, 25], zoom: 2.4 },
    keywords: "spacex falcon starship nasa rocket lab ariane long march cape canaveral vandenberg kourou countdown launch pad" },
  { slug: "sunrise-sunset-moon", title: "Sunrise, Sunset and Moon Times for Any Place", menu: "Sun & Moon", cat: "space", tag: "Click",
    description: "Click anywhere on Earth for sunrise, sunset, golden hour, twilight, moonrise, moonset and the moon phase on any day.",
    layers: ["sunmoon"], extras: ["daynight", "stargaze"], view: { center: [10, 30], zoom: 2.0 },
    keywords: "golden hour dawn dusk twilight moon phase full moon new moon daylight hours photography" },
  // `tool`: not a map but a page of its own, built by src/sky-pages.js (templates/sky.html, public/css/sky.css, public/js/sky/<tool>.js); no layers, so `ads` comes out true
  { slug: "moon-phase", title: "Moon Phase Today", seoTitle: "Moon Phase Today: Next Full Moon and Calendar | Earthdar", menu: "Moon Phase", cat: "space", tag: "Live", tool: "moon",
    description: "Today's moon phase, illumination and age, the next full and new moon, a phase calendar for any month, and moonrise and moonset for your place.",
    layers: [], extras: [], view: { center: [0, 0], zoom: 0 },
    keywords: "lunar phase full moon new moon calendar tonight illumination age waxing waning crescent gibbous quarter moonrise moonset" },
  { slug: "solar-system", title: "Solar System Live", seoTitle: "Solar System Live: Where the Planets Are Today | Earthdar", menu: "Solar System", cat: "space", tag: "Live", tool: "orrery",
    description: "Live solar system map: the Sun and the eight planets at their real positions today, with the Moon, any date, and what rises and sets for you.",
    layers: [], extras: [], view: { center: [0, 0], zoom: 0 },
    keywords: "orrery planets mercury venus earth mars jupiter saturn uranus neptune sun orbits positions where are the planets tonight alignment" },
  { slug: "star-map", title: "Star Map Live", seoTitle: "Star Map Live: Stars and Planets Tonight | Earthdar", menu: "Star Map", cat: "space", tag: "Live", tool: "stars",
    description: "Live star map of the sky above you: stars, constellations, planets and the Moon for your place, with any date and time, the horizon and compass points.",
    layers: [], extras: [], view: { center: [0, 0], zoom: 0 },
    keywords: "sky chart planetarium constellations night sky tonight what is overhead visible planets orion big dipper milky way stargazing stars above me" },
  { slug: "solar-eclipses", title: "Solar Eclipse Paths Map", menu: "Eclipses", cat: "space", tag: "Static",
    description: "Paths of the next total and annular solar eclipses, with duration and width, and what you would see from any place you click.",
    layers: ["eclipses"], extras: ["sunmoon", "daynight"], view: { center: [0, 25], zoom: 1.9 },
    keywords: "eclipse totality annular umbra 2027 2028 2030 2034 path of totality espenak nasa" },
  { slug: "meteor-showers", title: "Meteor Shower Calendar and Map", menu: "Meteors", cat: "space", tag: "Calendar",
    description: "The next meteor showers with their peak night, hourly rate and moon, and the latitudes where the radiant climbs high.",
    layers: ["meteors"], extras: ["stargaze", "cloudcover", "daynight"], view: { center: [10, 30], zoom: 1.9 },
    keywords: "perseids geminids leonids lyrids orionids quadrantids shooting stars radiant zhr imo" },

  // ================= Ocean
  { slug: "sea-temperature", title: "Sea Temperature Map", seoTitle: "Sea Temperature Map: Live Ocean Temperature | Earthdar", menu: "Sea Temperature", cat: "ocean", tag: "Daily",
    description: "Sea temperature map: daily sea surface temperature of every ocean at 1 km, with an anomaly view of warm and cold water against normal.",
    layers: ["sst"], extras: ["storms"], view: { center: [-40, 15], zoom: 1.9 },
    keywords: "ocean water temperature el nino anomaly ghrsst mur marine heatwave sea surface map" },
  { slug: "waves", title: "Live Ocean Wave Height Map", menu: "Waves", cat: "ocean", tag: "Forecast",
    description: "Ocean wave height, period and direction for every sea, from the NOAA WaveWatch III model, with a 3-day forecast timeline.",
    layers: ["waves"], extras: ["swell", "waveperiod", "buoys", "wind", "storms"], view: { center: [-40, 30], zoom: 1.9 },
    keywords: "sea state significant wave height swell ocean noaa wavewatch gfs-wave surf marine forecast" },
  { slug: "swell", title: "Swell Forecast Map", menu: "Swell", cat: "ocean", tag: "Forecast",
    description: "Swell height, period and direction for the three main swell trains and the local wind waves, from the NOAA WaveWatch III model.",
    layers: ["swell"], extras: ["waves", "waveperiod", "surf", "wind"], view: { center: [-140, 30], zoom: 1.9 },
    keywords: "ground swell primary secondary tertiary wind waves period direction surf forecast" },
  { slug: "surf", title: "Surf Spots and Surf Forecast", menu: "Surf", cat: "ocean", tag: "Click",
    description: "Surf spots from OpenStreetMap: click one for the swell, wind and tide at that spot from the NOAA models, with a simple 1 to 5 score.",
    layers: ["waves", "surf"], extras: ["swell", "waveperiod", "tides", "buoys", "wind"], view: { center: [-100, 25], zoom: 2.4 },
    keywords: "surfing surf report waves beach break reef point swell tide wind offshore onshore surfer" },
  { slug: "tides", title: "Tide Times and Tide Stations", menu: "Tides", cat: "ocean", tag: "Click",
    description: "Tide times, heights and a two-day tide curve for thousands of NOAA stations in the United States and its territories, with Canadian stations.",
    layers: ["tides"], extras: ["ca-tides", "waves", "surf", "buoys"], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "high tide low tide tide table tide chart noaa co-ops chs canada coast harbor port" },
  { slug: "buoys", title: "Live Ocean Buoys Map", menu: "Buoys", cat: "ocean", tag: "Live",
    description: "Live wave height, wind and water temperature from NOAA ocean buoys and coastal stations around the world, plus tsunami buoys.",
    layers: ["buoys"], extras: ["waves", "sst", "tides", "storms"], view: { center: [-100, 30], zoom: 2.6 },
    keywords: "ndbc dart tsunami buoy water temperature wave height wind observations marine weather" },
  { slug: "sea-ice", title: "Sea Ice Map of the Arctic and Antarctic", menu: "Sea Ice", cat: "ocean", tag: "Daily",
    description: "Daily sea ice concentration and extent for both poles from NASA satellites, with a day-by-day slider.",
    layers: ["seaice"], extras: ["sst", "waves"], view: { center: [-20, 78], zoom: 2.2 },
    keywords: "arctic antarctic polar ice concentration extent glacier floe viirs modis ghrsst" },
  { slug: "chlorophyll", title: "Ocean Chlorophyll Map", menu: "Chlorophyll", cat: "ocean", tag: "Daily",
    description: "Daily chlorophyll in the ocean from NASA satellites: where plankton blooms, upwelling and ocean productivity show up.",
    layers: ["chlorophyll"], extras: ["sst", "waves"], view: { center: [-30, 20], zoom: 1.9 },
    keywords: "plankton algae bloom phytoplankton ocean color productivity upwelling viirs pace" },

  // ================= Air
  { slug: "air-quality", title: "Air Quality Map: Live AQI and PM2.5", menu: "Air Quality", cat: "air", tag: "Live",
    description: "Live air quality index and PM2.5 from thousands of official stations in the US, Canada and the UK, plus wildfire smoke, satellite NO2 and citizen sensors.",
    layers: ["aq-stations"], extras: ["aq-sensors", "smoke", "no2", "aerosol", "fire-detections", "sg-air"], view: { center: [-30, 42], zoom: 2.2 },
    keywords: "aqi pm2.5 pm10 pollution smog ozone airnow us aqi uk-air defra aqhi canada haze air quality index near me" },
  { slug: "smoke-and-dust", title: "Smoke and Dust Map", menu: "Smoke & Dust", cat: "air", tag: "Daily",
    description: "Wildfire smoke and desert dust plumes across the world from MODIS and OMI satellite aerosol data, with NOAA smoke polygons and fire hotspots.",
    layers: ["aerosol"], extras: ["smoke", "fire-detections", "fires", "firewx", "aq-stations"], view: { center: [-20, 22], zoom: 1.9 },
    keywords: "saharan dust haze plume wildfire smoke omi" },
  { slug: "singapore-air-quality", title: "Singapore Air Quality Map", seoTitle: "Singapore Air Quality Map: Live PSI and PM2.5 | Earthdar", menu: "Singapore Air", cat: "air", tag: "Live",
    description: "Singapore air quality map: PSI and PM2.5 by region from the National Environment Agency.",
    layers: ["sg-air"], extras: ["sg-rain"], view: { center: [103.82, 1.35], zoom: 9.6 },
    keywords: "singapore psi pm2.5 haze nea" },
  { slug: "air-quality-sensors", title: "Citizen Air Quality Sensor Map (PM2.5)", menu: "Air Sensors", cat: "air", tag: "Live",
    description: "Live PM2.5 and PM10 from thousands of low-cost citizen air sensors, mostly in Europe, updated every few hours.",
    layers: ["aq-sensors"], extras: ["aq-stations", "smoke", "aerosol"], view: { center: [10, 50], zoom: 3.6 },
    keywords: "sensor community luftdaten airrohr purpleair low cost pm2.5 pm10 particulate dust citizen science air quality sensors" },
  { slug: "wildfire-smoke", title: "Wildfire Smoke Map", menu: "Wildfire Smoke", cat: "air", tag: "Daily",
    description: "Where wildfire smoke is right now: NOAA satellite smoke plumes in light, medium and heavy density, with air quality stations and fire hotspots.",
    layers: ["smoke"], extras: ["aq-stations", "aq-sensors", "fire-detections", "aerosol", "no2"], view: { center: [-100, 44], zoom: 2.9 },
    keywords: "smoke forecast plume haze noaa hms canada wildfire smoke air quality today" },
  { slug: "no2-map", title: "Nitrogen Dioxide (NO2) Map", menu: "NO2", cat: "air", tag: "Daily",
    description: "Nitrogen dioxide pollution from space: daily worldwide maps from TROPOMI and hourly maps over North America from NASA TEMPO.",
    layers: ["no2"], extras: ["aq-stations", "aerosol"], view: { center: [15, 38], zoom: 1.9 },
    keywords: "no2 nitrogen dioxide pollution traffic power plants industry tropomi tempo sentinel-5p emissions" },

  // ================= Radio
  { slug: "radio-propagation", title: "HF Radio Propagation Map", seoTitle: "HF Propagation Map: Live MUF and Band Conditions | Earthdar", menu: "Propagation", cat: "radio", tag: "Live",
    description: "Live HF propagation map and ham radio band conditions: maximum usable frequency (MUF), electron content and flare absorption, with day and night.",
    layers: ["radio-iono"], extras: ["radio-spots", "radio-duct", "daynight"], view: { center: [0, 25], zoom: 1.9 },
    keywords: "muf tec drap ionosphere shortwave ham amateur band conditions solar flux kp radio propagation map" },
  { slug: "ham-radio-spots", title: "Ham Radio Spots Map", seoTitle: "Ham Radio Spots Map: Live PSK Reporter Signals | Earthdar", menu: "Radio Spots", cat: "radio", tag: "Live",
    description: "Ham radio spots map: amateur radio signals heard in the last hour, by band, drawn as great-circle paths between stations.",
    layers: ["radio-spots"], extras: ["radio-iono"], view: { center: [-20, 30], zoom: 1.9 },
    keywords: "psk reporter ft8 ft4 amateur radio 20m 40m 10m dx map" },
  { slug: "tropo-ducting", title: "Tropospheric Ducting Forecast", seoTitle: "Tropo Ducting Forecast Map: VHF and UHF Radio | Earthdar", menu: "Tropo Ducting", cat: "radio", tag: "Forecast",
    description: "Tropo ducting forecast map: where the lower atmosphere can carry VHF and UHF radio far beyond the horizon, from the NOAA GFS model.",
    layers: ["radio-duct"], extras: ["radio-spots"], view: { center: [-10, 40], zoom: 1.9 },
    keywords: "vhf uhf 2m 70cm dx refractivity inversion fm tropo forecast" },
  { slug: "ground-stations", title: "Satellite Ground Stations Map", seoTitle: "Satellite Ground Stations Map: SatNOGS Network | Earthdar", menu: "Ground Stations", cat: "radio", tag: "Live",
    description: "Satellite ground stations map: the SatNOGS stations that are online now.",
    layers: ["radio-receivers"], extras: ["satellites"], view: { center: [0, 30], zoom: 1.9 },
    keywords: "satnogs receivers amateur satellites cubesat map" },

  // ================= Transport
  { slug: "flights", title: "Live Flight Tracker", menu: "Flights", cat: "transport", tag: "Live",
    description: "Live aircraft positions from community ADS-B receivers: callsign, type, altitude and speed of planes in the air right now.",
    layers: ["flights"], extras: ["airports", "jet", "wind"], view: { center: [-96, 38], zoom: 7 },
    keywords: "plane planes aircraft airplanes adsb flightradar airport callsign" },
  { slug: "traffic-cameras", title: "Live Traffic Cameras", menu: "Traffic Cameras", cat: "transport", tag: "Live",
    description: "Thousands of live road cameras on one map: California, London, Finland, Hong Kong, British Columbia, New Zealand, Austin and more.",
    layers: ["traffic-cams"], extras: ["traffic", "flights"], view: { center: [-40, 42], zoom: 1.9 },
    keywords: "webcam webcams road highway freeway cctv caltrans jamcam tfl london california drivebc digitraffic" },
  { slug: "traffic", title: "Live Traffic and Road Incidents", menu: "Traffic", cat: "transport", tag: "Live",
    description: "Live road speeds and incidents where agencies publish them: Finland, the Netherlands, California and New South Wales.",
    layers: ["traffic"], extras: ["traffic-cams"], view: { center: [20, 58], zoom: 3.4 },
    keywords: "congestion accident crash roadworks jam speed road conditions finland netherlands california chp ndw sydney" },
  { slug: "ships", title: "Live Ship Tracker", menu: "Ships", cat: "transport", tag: "Live",
    description: "Live ships on the Baltic Sea and around Finland from AIS: name, type, speed and destination of every vessel.",
    layers: ["ships"], extras: ["trains", "wind"], view: { center: [23, 60], zoom: 5.2 },
    keywords: "vessel boat ferry cargo tanker ais marine traffic baltic finland helsinki gulf of finland" },
  { slug: "trains", title: "Live Train Tracker", menu: "Trains", cat: "transport", tag: "Live",
    description: "Live train positions in Finland and Norway: where every passenger and freight train is right now.",
    layers: ["trains"], extras: ["ships", "traffic-cams"], view: { center: [15, 62], zoom: 3.6 },
    keywords: "railway rail locomotive vr finland norway vy oslo helsinki" },
  { slug: "ev-charging", title: "EV Charging Stations Map", menu: "EV Charging", cat: "transport", tag: "Map",
    description: "Electric car charging stations worldwide with connector types and power, from Open Charge Map.",
    layers: ["ev-chargers"], extras: ["traffic-cams"], view: { center: [10, 50.5], zoom: 5.4 },
    keywords: "electric vehicle car charger ccs chademo type 2 tesla supercharger plug ocm",
    hidden: true },   // a stub until the Open Charge Map key is set (pipeline/ev/build-ev.mjs): out of the menus, category page and sitemap, noindex. Remove `hidden` once /data/ev/manifest.json exists.
  { slug: "airport-weather", title: "Airport Weather and Flight Conditions Map", menu: "Airports", cat: "transport", tag: "Live",
    description: "Every large and medium airport colored by its live flight category (VFR, MVFR, IFR, LIFR), with the decoded METAR and raw report.",
    layers: ["airports"], extras: ["flights", "visibility", "wind", "satellite"], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "metar taf vfr ifr ceiling visibility pilot aviation weather airfield icao iata fog" },

  // ================= Earth
  { slug: "true-color-earth", title: "True Color Earth Map", seoTitle: "True Color Earth Map: Satellite Photo of Earth | Earthdar", menu: "True Color", cat: "earth", tag: "Daily",
    description: "True color Earth map: the Earth as satellites saw it yesterday in natural color, from VIIRS and MODIS, with a day-by-day slider.",
    layers: ["truecolor"], extras: ["nightlights", "clouds"], view: { center: [10, 20], zoom: 1.9 },
    keywords: "viirs modis corrected reflectance satellite photo earth view live map of" },
  { slug: "night-lights", title: "Earth at Night Map", seoTitle: "Earth at Night Map: City Lights from Space | Earthdar", menu: "Night Lights", cat: "earth", tag: "Daily",
    description: "Earth at night map: the city lights of the world from the VIIRS day/night band, the Earth as seen from space in the dark.",
    layers: ["nightlights"], extras: ["daynight"], view: { center: [20, 30], zoom: 1.9 },
    keywords: "viirs lights cities urban dark light pollution world map at night" },
  { slug: "terrain", title: "3D Terrain and Hillshade Map", menu: "3D Terrain", cat: "earth", tag: "3D",
    description: "Tilt and turn a 3D map of the world's mountains and valleys, on a globe or flat map, with hillshade and adjustable height exaggeration.",
    layers: ["terrain3d", "hillshade"], extras: ["contours", "elevation"], view: { center: [8.0, 46.55], zoom: 8.6 },
    keywords: "3d mountains relief dem alps himalaya peaks valleys exaggeration shaded relief" },
  { slug: "topographic-map", title: "Topographic Map with Contour Lines", menu: "Topo Map", cat: "earth", tag: "Topo",
    description: "Topographic map of the world with contour lines labeled in meters or feet and shaded relief, with an interval that follows the zoom.",
    layers: ["contours", "hillshade"], extras: ["terrain3d", "elevation"], view: { center: [-119.55, 37.75], zoom: 9.6 },
    params: { contours: { base: "light" }, hillshade: { base: "light" } },
    keywords: "topo contour lines hiking trail elevation gain meters feet mountains usgs quad" },
  { slug: "elevation", title: "Elevation Map", menu: "Elevation", cat: "earth", tag: "Height",
    description: "World elevation map in color from sea level to the highest peaks, with a click for the height of any point in meters and feet.",
    layers: ["elevation", "hillshade"], extras: ["contours", "terrain3d"], view: { center: [30, 25], zoom: 1.9 },
    params: { elevation: { base: "light" }, hillshade: { base: "light" } },
    keywords: "altitude height above sea level hypsometric relief map how high everest highest point meters feet" },
  { slug: "tectonic-plates", title: "Tectonic Plates Map", menu: "Plates", cat: "earth", tag: "Static",
    description: "The tectonic plates of the Earth and their boundaries, colored by how they move: spreading, colliding or sliding.",
    layers: ["plates"], extras: ["quakes", "volcanoes", "timezones"], view: { center: [160, 10], zoom: 1.9 },
    keywords: "plate boundaries subduction ring of fire fault rift transform pangea geology bird pb2002" },
  { slug: "time-zones", title: "World Time Zones Map", menu: "Time Zones", cat: "earth", tag: "Live",
    description: "World time zones with their UTC offsets; click a zone for its live clock, date and daylight saving status.",
    layers: ["timezones"], extras: ["daynight", "nightlights"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "utc gmt clock local time daylight saving dst offset world clock" },
  { slug: "land-cover", title: "Land Cover Map of the World", menu: "Land Cover", cat: "earth", tag: "Static",
    description: "What covers the land of the Earth: forest, grass, crops, scrub, bare ground, snow and ice, wetland, water and cities, at 10 m from ESA WorldCover.",
    layers: ["landcover"], extras: ["truecolor", "nightlights"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "forest cropland farmland grassland urban built-up wetland worldcover esa vegetation" },
];

// ---- seasonal and extremes pages (src/seasonal.js)
Object.assign(LAYERS, SEASONAL.LAYERS); Object.assign(LAYER_FILES, SEASONAL.LAYER_FILES); PAGE_DEFS.push(...SEASONAL.PAGES);
Object.assign(LAYERS, GARDEN.LAYERS); Object.assign(LAYER_FILES, GARDEN.LAYER_FILES); PAGE_DEFS.push(...GARDEN.PAGES);   // src/garden.js

// ---- the severe weather outlook layer and page (src/severe.js), listed in the Hazards menu right after the weather alerts map
Object.assign(LAYERS, SEVERE.LAYERS); Object.assign(LAYER_FILES, SEVERE.LAYER_FILES);
PAGE_DEFS.splice(PAGE_DEFS.findIndex((p) => p.slug === "weather-alerts") + 1, 0, ...SEVERE.PAGES);

// ---- tap water and PFAS maps (src/water.js), listed in the Hazards menu at its end
Object.assign(LAYERS, WATER.LAYERS); Object.assign(LAYER_FILES, WATER.LAYER_FILES); PAGE_DEFS.push(...WATER.PAGES);
// ---- the speed camera and license plate camera layers and pages (src/cameras.js), listed in the Transport menu right after the traffic cameras
Object.assign(LAYERS, CAMERAS.LAYERS); Object.assign(LAYER_FILES, CAMERAS.LAYER_FILES);
PAGE_DEFS.splice(PAGE_DEFS.findIndex((p) => p.slug === "traffic-cameras") + 1, 0, ...CAMERAS.PAGES);

// ---- weather radar by country (generated from src/radar-regions.js; the 300+ city pages under /radar/<city> come from src/cities.js and are built by build-pages.mjs)
const regionPage = (r) => {
  const sat = r.kind === "satellite";
  return {
    slug: r.slug, title: r.name + " Weather Radar", seoTitle: r.name + " Weather Radar: Live Rain Radar Map | Earthdar", menu: r.name + " Radar", cat: "weather-radar", tag: sat ? "Satellite" : "Live",
    description: sat
      ? r.name + " rain radar map: a satellite rain estimate for " + r.long + ", the last 2 hours and the next 30 minutes, with a forecast for any place."
      : "Live " + r.name + " weather radar on a 3D globe or flat map: rain and snow across " + r.long + ", the last 2 hours and a 30-minute forecast. Free.",
    layers: ["radar"], extras: r.extras.filter((id) => LAYERS[id]), view: r.view,
    keywords: r.keywords + " weather radar rain radar live radar map",
  };
};
PAGE_DEFS.push(...REGIONS.map(regionPage));

const regional = (id) => !!(LAYERS[id] && LAYERS[id].region);

export const PAGES = PAGE_DEFS.map((p) => {
  const ids = p.layers.concat(p.extras.filter((id) => !regional(id)));
  return Object.assign({ params: {}, keywords: "" }, p, { ads: ids.every((id) => LAYERS[id] && LAYERS[id].ads) });
});

// ---------------------------------------------------------------- helpers (also used by build-pages.mjs and tools/check-catalog.mjs)
export const pageBySlug = (slug) => PAGES.find((p) => p.slug === slug);
export const categoryBySlug = (slug) => CATEGORIES.find((c) => c.slug === slug);
export const pagesIn = (cat) => PAGES.filter((p) => p.cat === cat && !p.hidden);   // a `hidden` page is built (reachable by address) but listed nowhere
/** the first page that switches this layer on (where an old ?layers= link should land) */
export const homeOf = (layerId) => (PAGES.find((p) => p.layers.includes(layerId)) || PAGES.find((p) => p.extras.includes(layerId)) || PAGES[0]).slug;
/** a layer's regions as a list of boxes (empty for a worldwide layer) */
export const boxesOf = (id) => { const r = LAYERS[id] && LAYERS[id].region; return !r ? [] : Array.isArray(r[0]) ? r : [r]; };
/** the layers of a page that are NOT safe for ads (regional extras included): an ad system hides these on a page that carries ads */
export const adUnsafe = (page) => page.layers.concat(page.extras).filter((id) => !LAYERS[id].ads);

// ---- sanity: every layer is on a page, every page id exists, slugs are unique and do not clash with files or routes
(function check() {
  const reserved = new Set(["api", "data", "owner", "css", "js", "fonts", "og", "icons", "manifest", "radar-cities", "terms", "sources", "index", "404", "sitemap", "robots", "favicon"]);
  const seen = new Set(CATEGORIES.map((c) => c.slug));
  for (const p of PAGES) {
    if (seen.has(p.slug) || reserved.has(p.slug)) throw new Error("slug clash: " + p.slug);
    seen.add(p.slug);
    if (!CATEGORIES.some((c) => c.slug === p.cat)) throw new Error(p.slug + ": unknown category " + p.cat);
    for (const id of p.layers.concat(p.extras)) if (!LAYERS[id]) throw new Error(p.slug + ": unknown layer " + id);
  }
  for (const id of Object.keys(LAYERS)) if (!PAGES.some((p) => p.layers.includes(id) || p.extras.includes(id))) throw new Error("layer on no page: " + id);
})();
