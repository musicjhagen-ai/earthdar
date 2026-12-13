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

import { isCut } from "./keep.js";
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
  seoTitle: "Earthdar: Live Earth Map, Weather Radar and Satellite",
  seoDescription: "Free live Earth map: weather radar for the whole world, plus wind, satellite, earthquake, hurricane, aurora and flight maps on one 3D globe. No sign-up.",
  summary: "Live maps of weather, hazards, space, the ocean and radio conditions, on a 3D globe or a flat map. Free, no account.",
};

export const CATEGORIES = [
  { slug: "weather-radar", name: "Radar", h1: "Weather Radar by Country and City", seoTitle: "Weather Radar by Country and City: Live Maps | Earthdar", description: "Weather radar maps by country: the US, Canada, the UK, Europe, Japan, Australia, India and more, with a radar page for 300 cities." },
  { slug: "weather", name: "Weather", h1: "Weather Maps", seoTitle: "Weather Maps: Radar, Wind, Satellite, Forecasts | Earthdar", description: "Radar, satellite, wind, temperature, rain and snow maps for the whole world, and live weather stations." },
  { slug: "hazards", name: "Hazards", h1: "Hazard Maps", seoTitle: "Hazard Maps: Earthquakes, Hurricanes, Wildfires | Earthdar", description: "Earthquakes, hurricanes, wildfires, volcanoes, tsunamis, floods, droughts, the severe weather outlook and official weather warnings worldwide." },
  { slug: "space", name: "Space", h1: "Space Maps", seoTitle: "Space Maps: ISS Tracker, Star Map, Moon Phase | Earthdar", description: "ISS and satellite tracker, live star map, solar system, moon phase, aurora forecast, rocket launches, eclipses, meteor showers and stargazing forecast." },
  { slug: "ocean", name: "Ocean", h1: "Ocean Maps", seoTitle: "Ocean Maps: Waves, Tides, Buoys, Sea Temperature | Earthdar", description: "Waves, swell, surf, tides, buoys, sea temperature, sea ice and plankton." },
  { slug: "air", name: "Air", h1: "Air Quality Maps", seoTitle: "Air Quality Maps: Smoke, Dust and Haze | Earthdar", description: "Air quality stations, citizen sensors, wildfire smoke, dust, haze and nitrogen dioxide from monitoring networks and satellites." },
  { slug: "radio", name: "Radio", h1: "Radio Maps", seoTitle: "Radio Maps: HF Propagation, Ham Radio, Tropo | Earthdar", description: "HF propagation map and band conditions, live ham radio spots from PSK Reporter, tropospheric ducting forecast and SatNOGS satellite ground stations." },
  { slug: "transport", name: "Transport", h1: "Transport Maps", seoTitle: "Transport Maps: Flight Tracker, Ships, Cameras | Earthdar", description: "Live flight tracker, ships, trains, traffic cameras, speed camera and license plate camera maps, road incidents and airport weather (METAR)." },
  { slug: "earth", name: "Earth", h1: "Earth Maps", seoTitle: "Earth Maps: Topographic, Elevation, 3D Terrain | Earthdar", description: "Topographic map with contour lines, elevation map, 3D terrain, true color Earth, Earth at night, growing zones, frost dates, time zones and plates." },
];

// regional boxes: [west, south, east, north]
const US = [[-170, 17, -64, 72]];
const AFRICA = [-20, -36, 52, 38], SOUTH_ASIA = [60, 5, 100, 38], OCEANIA = [110, -50, 180, 0], SE_ASIA = [90, -12, 141, 25], CARIBBEAN = [-90, 8, -58, 28];
const EU = [-25, 34, 45, 72];
const FI = [19.5, 59.5, 32, 70.2], NO = [4, 57.5, 31.5, 71.5], NL = [3.2, 50.7, 7.3, 53.6], CA = [-124.6, 32.4, -114, 42.1], NSW = [140.9, -37.6, 154, -28.1];

export const LAYERS = {
  // ---- weather
  radar:      { base: "light", cat: "weather", label: "Radar", title: "Live Weather Radar", ads: true },                  // LibreWXR API data: CC BY 4.0, "no ban on commercial use" (librewxr.net/terms, 2026-11-17); credit "Weather data via LibreWXR (librewxr.net)"; Italian (DPC) tiles CC BY-SA 4.0
  hdradar:    { base: "light", cat: "weather", label: "HD Radar", title: "High-Resolution Weather Radar", ads: true },   // NOAA public domain, ECCC OGL-Canada, DWD GeoNutzV, JMA open license
  "us-precip-totals":   { base: "light", cat: "weather", label: "Rain Totals", title: "US Rain and Snow Totals", region: US, ads: true },   // NOAA / NWS public domain
  "us-snow-depth":      { base: "light", cat: "weather", label: "Snow Depth", title: "US Snow Depth Map", region: US, ads: true },   // NOAA NOHRSC, public domain
  "us-winter-severity": { base: "light", cat: "weather", label: "Winter Severity", title: "US Winter Storm Severity", region: US, ads: true },   // NOAA WPC, public domain
  "us-flash-flood":     { base: "light", cat: "weather", label: "Flash Flood Risk", title: "US Flash Flood Guidance", region: US, ads: true },   // NOAA RFCs, public domain
  "us-outlooks":        { base: "light", cat: "weather", label: "Outlooks", title: "US Weather Outlooks", region: US, ads: true },   // NOAA CPC / SPC, public domain
  "us-nhc":             { base: "light", cat: "hazards", label: "Hurricane Cone", title: "Hurricane Forecast Cone and Surge", ads: true },   // NOAA NHC, public domain
  "canada-lightning":   { base: "dark", cat: "weather", label: "Canada Lightning", title: "Canada Lightning Map", region: [-142, 41, -52, 84], ads: true },   // ECCC open data licence
  "ca-hrdps":           { base: "light", cat: "weather", label: "Canada Model", title: "Canada High-Resolution Forecast (HRDPS)", region: [-142, 41, -52, 84], ads: true },   // ECCC
  "ca-aq-forecast":     { base: "light", cat: "air", label: "Canada Air Forecast", title: "Canada Air Quality Forecast (PM2.5)", region: [-142, 41, -52, 84], ads: true },   // ECCC RAQDPS covers North America
  "us-airport-delays":  { base: "light", cat: "transport", label: "Airport Delays", title: "US Airport Delays", region: US, ads: true },   // FAA NAS status: terms page not read (US government data)
  satellite:  { cat: "weather", label: "Satellite", title: "Live Satellite Imagery", ads: true },
  infrared:   { cat: "weather", label: "Infrared", title: "Infrared Satellite Imagery", ads: true },
  satrain:    { cat: "weather", label: "Satellite Rain", title: "Satellite Rain Rate (IMERG)", ads: true },
  snow:       { base: "light", cat: "weather", label: "Snow Cover", title: "Snow Cover from Satellite", ads: true },
  clouds:     { cat: "weather", label: "Observed Clouds", title: "Observed Cloud Cover from Satellite", ads: true },
  forecast:   { base: "light", cat: "weather", label: "Point Forecast", title: "Weather Forecast for Any Place", ads: true },    // MET Norway: CC BY 4.0 / NLOD
  wind:       { base: "light", cat: "weather", label: "Wind", title: "Wind Forecast Map", ads: true },
  temp:       { base: "light", cat: "weather", label: "Temperature", title: "Air Temperature Forecast", ads: true },
  pressure:   { base: "light", cat: "weather", label: "Pressure", title: "Sea-Level Pressure and Isobars", ads: true },
  humidity:   { base: "light", cat: "weather", label: "Humidity", title: "Relative Humidity Forecast", ads: true },
  cloudcover: { base: "dark", cat: "weather", label: "Cloud Forecast", title: "Cloud Cover Forecast", ads: true },
  gusts:      { base: "light", cat: "weather", label: "Gusts", title: "Wind Gust Forecast", ads: true },
  rain:       { base: "light", cat: "weather", label: "Rain & Snow", title: "Rain and Snow Forecast", ads: true },
  feels:      { base: "light", cat: "weather", label: "Feels Like", title: "Feels-Like Temperature", ads: true },
  dewpoint:   { base: "light", cat: "weather", label: "Dew Point", title: "Dew Point and Wet-Bulb Temperature", ads: true },
  snowlevel:  { base: "light", cat: "weather", label: "Snow Level", title: "Snow Level and Freezing Level", ads: true },
  snowdepth:  { base: "light", cat: "weather", label: "Snow Depth", title: "Snow Depth Forecast", ads: true },
  visibility: { base: "light", cat: "weather", label: "Visibility", title: "Visibility, Fog Risk and Cloud Base", ads: true },
  cape:       { base: "light", cat: "weather", label: "Storm Energy", title: "Thunderstorm Energy (CAPE)", ads: true },
  jet:        { base: "light", cat: "weather", label: "Jet Stream", title: "Jet Stream Wind Map", ads: true },
  thickness:  { base: "light", cat: "weather", label: "Thickness", title: "Thickness and 500 hPa Height", ads: true },
  "hk-rain":  { base: "light", cat: "weather", label: "Hong Kong Rain", title: "Hong Kong Rain Forecast", region: [112.5, 21, 116, 24], ads: false, noCommercial: true },   // HKO: commercial use needs written permission
  "sg-rain":  { base: "light", cat: "weather", label: "Singapore Rain", title: "Singapore Rain Gauges and Forecast", region: [102.5, 0.5, 105.2, 2.3], ads: true },   // data.gov.sg wording to confirm   // cleared 2026-12-07 (research/paid-data-plan.md)

  // ---- hazards
  quakes:     { base: "dark", cat: "hazards", label: "Earthquakes", title: "Live Earthquake Map", ads: true },
  storms:     { base: "light", cat: "hazards", label: "Storm Tracks", title: "Hurricane, Typhoon and Cyclone Tracks", ads: true },
  fires:      { cat: "hazards", label: "Fires Worldwide", title: "Active Fires Worldwide (Satellite)", ads: true },
  events:     { base: "light", cat: "hazards", label: "Natural Events", title: "NASA Natural Events", ads: true },
  gdacs:      { base: "light", cat: "hazards", label: "Disaster Alerts", title: "UN and EU Disaster Alerts (GDACS)", ads: true },    // reuse terms not captured   // cleared 2026-12-07 (research/paid-data-plan.md)
  alerts:     { base: "light", cat: "hazards", label: "US Alerts", title: "US Severe Weather Alerts", region: US, ads: true },
  "storm-warn": { base: "light", cat: "hazards", label: "Storm Warnings", title: "Tornado and Severe Thunderstorm Warnings (NWS)", ads: true },   // NWS storm-based warning polygons read by the browser from api.weather.gov: US government work, public domain; drawn only where the view is on US territory
  lightning:  { base: "dark", cat: "hazards", label: "Lightning", title: "Live Lightning Map", ads: true },   // NOAA GOES GLM (public domain), ECCC (OGL-Canada), DWD (CC BY 4.0): research/lightning-sources.md
  firewx:     { base: "light", cat: "hazards", label: "Fire Weather", title: "Fire Weather Index (Hot-Dry-Windy)", ads: true },
  heat:       { base: "light", cat: "hazards", label: "Heat Stress", title: "Heat Stress (WBGT)", ads: true },
  glofas:     { base: "light", cat: "hazards", label: "River Floods", title: "River Flood Alerts (GloFAS)", ads: true },
  "af-fires": { cat: "hazards", label: "Fires 24 h", title: "Fire Hotspots, Last 24 Hours (NASA FIRMS)", region: [AFRICA, SOUTH_ASIA, OCEANIA, SE_ASIA, CARIBBEAN], ads: true },
  "af-alerts": { base: "light", cat: "hazards", label: "Official Alerts", title: "Official Weather Alerts for Africa, South Asia and the Pacific", region: [AFRICA, SOUTH_ASIA, OCEANIA, [-180, -50, -130, 30]], ads: false },
  "ca-alerts": { base: "light", cat: "hazards", label: "Canada Alerts", title: "Canada Weather Alerts", region: [-142, 41, -52, 84], ads: true },
  "uk-floods": { cat: "hazards", label: "UK Floods", title: "UK Flood Warnings (England)", region: [-6.5, 49.8, 2, 55.9], ads: true },
  "uk-quakes": { cat: "hazards", label: "UK Quakes", title: "UK Earthquakes", region: [-11, 49.5, 2.5, 61], ads: true },       // BGS: licence to confirm   // cleared 2026-12-07 (research/paid-data-plan.md)
  "uk-warnings": { base: "light", cat: "hazards", label: "UK Warnings", title: "UK Weather Warnings", region: [-11, 49.5, 2.5, 61], ads: false },   // Met Office: copyright wording to confirm
  "ie-warnings": { base: "light", cat: "hazards", label: "Ireland Warnings", title: "Ireland Weather Warnings", region: [-11, 51, -5, 55.7], ads: true },   // CC BY 4.0, shown unaltered
  "au-fires": { base: "light", cat: "hazards", label: "Australia Fires", title: "Australia Bushfires and Warnings", region: [112, -44, 155, -9], ads: false },   // Victoria feed to confirm
  "au-quakes": { cat: "hazards", label: "Australia Quakes", title: "Australia Earthquakes", region: [112, -44, 155, -9], ads: true },
  "au-hotspots": { base: "dark", cat: "hazards", label: "Australia Hotspots", title: "Australia Bushfire Hotspots", region: [112, -44, 155, -9], ads: true },   // Geoscience Australia CC BY 4.0 (DEA hotspots): "not for safety of life" is in the layer help and the detail rows
  "jma-warnings": { base: "light", cat: "hazards", label: "Japan Warnings", title: "Japan Weather Warnings", region: [122, 20, 150, 47], ads: true },   // JMA Public Data License v1.0 (CC BY compatible), credit "Source: Japan Meteorological Agency website"
  "jma-satellite": { cat: "weather", label: "Japan Satellite", title: "Himawari Satellite over Japan", region: [100, 0, 180, 60], ads: true },   // JMA PDL; satellite pictures are opaque, base map irrelevant
  "jma-risk": { base: "light", cat: "hazards", label: "Japan Rain Risk", title: "Japan Landslide and Flood Risk", region: [122, 20, 150, 47], ads: true },   // JMA PDL
  "eu-satellite":  { cat: "weather", label: "Europe Satellite", title: "Europe Satellite: Meteosat and MTG", region: EU, ads: false },   // EUMETSAT licence page was 403 to the research check: not confirmed for ads; credit "Contains modified EUMETSAT data"
  "eu-lightning":  { base: "dark", cat: "hazards", label: "Europe Lightning", title: "Europe Lightning: Last Hour", region: EU, ads: false },   // same EUMETSAT source as eu-satellite
  "eu-firedanger": { base: "light", cat: "hazards", label: "Europe Fire Danger", title: "Europe Fire Danger and Burnt Areas", region: EU, ads: true },   // EFFIS / Copernicus: free reuse with credit (legal-notice page 404 on 2026-12-10, confirm; set ads:false if Joe wants it certain)
  "eu-avalanche":  { base: "light", cat: "hazards", label: "Avalanche Danger", title: "Europe Avalanche Danger", region: EU, ads: true },   // EAWS bulletins CC BY 4.0 (avalanche.report; wording to confirm)
  "eu-gauges":     { base: "light", cat: "hazards", label: "Europe Gauges", title: "Europe Gauges: Rivers, Rain, Tides and Waves", region: [[-5.5, 41.2, 9.8, 51.2], [-16.5, 49.8, 2, 55.9]], ads: true },   // Hub'Eau Licence Ouverte 2.0, Environment Agency OGL v3, Marine Institute CC BY 4.0
  "nz-quakes": { base: "dark", cat: "hazards", label: "New Zealand Quakes", title: "New Zealand Earthquakes", region: [165, -48, 179, -34], ads: true },
  "nz-volcano": { cat: "hazards", label: "New Zealand Volcanoes", title: "New Zealand Volcano Alert Levels", region: [165, -48, 179, -34], ads: true },
  "nz-alerts": { base: "light", cat: "hazards", label: "New Zealand Warnings", title: "New Zealand Weather Warnings", region: [165, -48, 179, -34], ads: true },
  "in-alerts": { base: "light", cat: "hazards", label: "India Alerts", title: "India Weather and Disaster Alerts", region: [67, 6, 98, 37], ads: false },   // NDMA SACHET terms to confirm

  // ---- space
  aurora:     { base: "dark", cat: "space", label: "Aurora", title: "Aurora Forecast", ads: true },
  daynight:   { base: "dark", cat: "space", label: "Day & Night", title: "Day and Night on Earth", ads: true },
  satellites: { base: "dark", cat: "space", label: "Satellites", title: "Live Satellite Tracker", ads: true },
  stargaze:   { base: "dark", cat: "space", label: "Stargazing", title: "Stargazing Forecast", ads: true },

  // ---- ocean
  sst:        { base: "light", cat: "ocean", label: "Sea Temperature", title: "Sea Surface Temperature", ads: true },
  "au-waves": { base: "light", cat: "ocean", label: "Queensland Waves", title: "Queensland Wave and Sea Temperature Buoys", region: [138, -29.5, 155, -9.5], ads: true },   // Queensland Government CC BY 4.0

  // ---- air
  aerosol:    { base: "dark", cat: "air", label: "Smoke & Dust", title: "Smoke, Dust and Haze from Satellite", ads: true },
  "sg-air":   { cat: "air", label: "Singapore Air", title: "Singapore Air Quality", region: [102.5, 0.5, 105.2, 2.3], ads: true },   // cleared 2026-12-07 (research/paid-data-plan.md)

  // ---- radio
  "radio-spots": { base: "dark", cat: "radio", label: "Radio Spots", title: "Live Ham Radio Spots (HF)", ads: false },        // PSK Reporter: ask before ads
  "radio-iono": { base: "dark", cat: "radio", label: "Ionosphere", title: "Ionosphere: MUF, TEC and Radio Absorption", ads: true },
  "radio-duct": { base: "dark", cat: "radio", label: "Tropo Ducting", title: "VHF and UHF Tropospheric Ducting Forecast", ads: true },
  "radio-receivers": { base: "dark", cat: "radio", label: "Ground Stations", title: "Satellite Ground Stations (SatNOGS)", ads: true },

  // ---- transport
  flights:    { cat: "transport", label: "Flights", title: "Live Flight Tracker", ads: true },

  // ---- earth
  truecolor:  { cat: "earth", label: "True Color", title: "True Color Earth Imagery", ads: true },
  nightlights: { base: "dark", cat: "earth", label: "Night Lights", title: "Earth at Night (City Lights)", ads: true },

  // ======== terrain and base maps (public/js/layers/terrain.js, public/js/basemaps.js)
  terrain3d: { base: "satellite", cat: "earth", label: "3D Terrain", title: "3D Terrain Map", ads: true },
  hillshade: { cat: "earth", label: "Hillshade", title: "Hillshade Map", ads: true },
  contours:  { cat: "earth", label: "Contour Lines", title: "Contour Lines Map", ads: true },
  elevation: { cat: "earth", label: "Elevation", title: "Elevation Map", ads: true },

  // ======== transport: traffic cameras, traffic, ships, trains, EV charging (public/js/layers/transport.js)
  "traffic-cams": { cat: "transport", label: "Traffic Cams", title: "Live Traffic Cameras", ads: false },   // Caltrans, NZTA, TfL, DriveBC, Austin, Calgary: no commercial grant found; Digitraffic, Hong Kong, Singapore OK
  traffic:        { base: "light", cat: "transport", label: "Traffic", title: "Traffic and Road Incidents", region: [FI, NL, CA, NSW], ads: false },   // Digitraffic CC BY 4.0, NDW CC0; CHP terms not read
  ships:          { cat: "transport", label: "Ships", title: "Live Ships", region: [16, 56, 32, 70], ads: true },   // Digitraffic Marine CC BY 4.0, commercial OK with credit
  trains:         { cat: "transport", label: "Trains", title: "Live Trains", ads: true },   // Digitraffic CC BY 4.0, Entur NLOD, Renfe CC BY 4.0, Amtraker ODC-By, city feeds: see src/transit-feeds.js
  transit:        { cat: "transport", label: "Transit", title: "Live Public Transport", ads: true },   // open GTFS-Realtime feeds with an open licence (src/transit-feeds.js, research/transit-feeds.md): CC0, CC BY, Licence Ouverte 2.0; credit shown in each vehicle's detail
  "ev-chargers":  { cat: "transport", label: "EV Chargers", title: "EV Charging Stations", ads: true },   // Open Charge Map: CC BY 4.0 providers only (stub until a key is set)

  // ======== air quality, smoke and wildfires (public/js/layers/air.js, fire.js)
  // ---- air
  "aq-stations": { base: "light", cat: "air", label: "Air Stations", title: "Air Quality Stations", ads: true },
  //   AirNow (US EPA + partner agencies; files.airnowtech.org): "These data are not fully verified or validated and should be considered preliminary and subject to change"
  //   (docs.airnowapi.org); US government data, no commercial restriction found, credit AirNow. UK-AIR (Defra): "All content is available under the Open Government
  //   Licence v3.0, except where otherwise stated" (uk-air.defra.gov.uk data licence page). Environment and Climate Change Canada AQHI: ECCC end-use licence (commercial use OK).
  "aq-sensors": { base: "light", cat: "air", label: "Citizen Sensors", title: "Citizen Air Quality Sensors", ads: true },
  //   Sensor.Community: footer link "DB Contents License" = Open Data Commons DbCL 1.0 (opendatacommons.org/licenses/dbcl/1-0/), commercial use allowed; credit "Sensor.Community contributors".
  smoke: { base: "light", cat: "air", label: "Wildfire Smoke", title: "Wildfire Smoke Plumes", ads: true },                       // NOAA HMS: US government, public domain
  "aq-forecast": { base: "light", cat: "air", label: "AQI Forecast", title: "Air Quality Forecast", ads: true },   // Copernicus CAMS global forecasts: CC BY 4.0 (licence accepted on the ADS account 2026-12-07); credit "Generated using Copernicus Atmosphere Monitoring Service information <year>"
  pollen: { base: "light", cat: "air", label: "Pollen", title: "Pollen Forecast", ads: true },                         // Copernicus CAMS European air quality forecasts (ensemble): CC BY 4.0, same credit
  no2: { base: "dark", cat: "air", label: "Nitrogen Dioxide", title: "Nitrogen Dioxide from Satellite", ads: true },            // NASA GIBS, TROPOMI (Copernicus Sentinel-5P, free and open) and TEMPO (NASA, provisional): NASA open data

  // ---- hazards
  "fire-detections": { base: "dark", cat: "hazards", label: "Active Fires", title: "Active Fires (Satellite Hotspots)", ads: true },   // NASA FIRMS VIIRS + GIBS GOES FireTemp: NASA open data, credit FIRMS / GIBS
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
  stations: { base: "light", cat: "weather", label: "Stations", title: "Live Weather Stations Worldwide", ads: true },
  // ads: true: NOAA/NWS gauges public domain; PEGELONLINE "Datenlizenz Deutschland Zero 2.0" (commercial use, any change);
  //   IMGW-PIB statutory re-use; ECCC licence (commercial use stated); Environment Agency Open Government Licence v3.0
  rivers: { base: "light", cat: "hazards", label: "River Levels", title: "Live River Levels and Gauges", ads: true },

  // ======== hazards, space, aviation and reference maps (hazards2.js, space2.js, aviation.js, reference.js)
  // ---- hazards (script file hazards2.js)
  // ads: USDM "available and authorized for use by third parties, including by commercial and non-commercial entities" (droughtmonitor.unl.edu/About/Permission.aspx), credit "courtesy of NDMC"
  drought:    { base: "light", cat: "hazards", label: "Drought", title: "US Drought Monitor", region: US, ads: true },
  // ads: Copernicus EMS drought observatory products are free to reuse with credit (EU Commission reuse decision 2011/833/EU, CC BY 4.0)
  "drought-world": { base: "light", cat: "hazards", label: "Drought", title: "Global Drought Map", ads: true },
  // ads: NASA GIBS / LANCE are open data (earthdata.nasa.gov data use policy: freely available, no restrictions)
  floodmap:   { base: "light", cat: "hazards", label: "Flood Map", title: "Flood Map from Satellite", ads: true },
  // ads: NOAA NCEI (public domain, US government work) and USGS (public domain). Smithsonian GVP is NOT used.
  volcanoes:  { cat: "hazards", label: "Volcanoes", title: "Volcanoes: Eruptions and Alert Levels", ads: true },
  // ads: NOAA/NWS bulletins, NCEI tsunami database and NDBC DART buoys are US government works (public domain)
  tsunami:    { base: "light", cat: "hazards", label: "Tsunami Alerts", title: "Tsunami Alerts and DART Buoys", ads: true },

  // ---- space (script file space2.js)
  // ads false: Launch Library 2 only states a rate limit ("15 non-authenticated requests per hour"), no commercial terms: ask The Space Devs first
  launches:   { base: "dark", cat: "space", label: "Rocket Launches", title: "Rocket Launches and Launch Pads", ads: false },
  // ads: computed in the browser with astronomy-engine (MIT)
  sunmoon:    { cat: "space", label: "Sun and Moon", title: "Sun and Moon Times for Any Place", ads: true },
  // ads: NASA GSFC eclipse site "Permission is freely granted to reproduce the data when accompanied by an acknowledgment" (credit shown in the popup)
  eclipses:   { cat: "space", label: "Eclipse Paths", title: "Solar Eclipse Paths", ads: true },
  // ads: facts from the IMO working list (not copyrightable), peaks computed with astronomy-engine
  meteors:    { base: "dark", cat: "space", label: "Meteor Showers", title: "Meteor Showers and Where to See Them", ads: true },

  // ---- transport (script file aviation.js)
  // ads: METAR from NOAA AWC (public domain), airports from OurAirports ("released to the Public Domain, no restrictions")
  airports:   { cat: "transport", label: "Airports", title: "Airports and Flight Conditions", ads: true },

  // ---- earth (script file reference.js)
  // ads: PB2002 under Open Data Commons Attribution License 1.0, credit "Hugo Ahlenius, Nordpil and Peter Bird" (shown in the map credits)
  plates:     { base: "light", cat: "earth", label: "Tectonic Plates", title: "Tectonic Plates and Plate Boundaries", ads: true },
  // ads: timezone-boundary-builder is ODbL 1.0 (commercial use allowed with credit), credit shown in the map credits; the file is offered unchanged-in-kind (a simplified copy of the database)
  timezones:  { cat: "earth", label: "Time Zones", title: "World Time Zones with Live Clocks", ads: true },
  // ads: Natural Earth is public domain; the US census population and the statehood years are facts
  countries:  { cat: "earth", label: "Countries", title: "Countries of the World Map", ads: true },
  continents: { cat: "earth", label: "Continents", title: "Continents and Oceans of the World", ads: true },
  "us-states": { cat: "earth", label: "US States", title: "US States and Capitals Map", ads: true },
  "india-states": { cat: "earth", label: "India States", title: "India States and Union Territories Map", ads: true },
  latlng:     { cat: "earth", label: "Lat Lng Finder", title: "Latitude and Longitude Finder", ads: true },
  distance:   { cat: "earth", label: "City Distance", title: "Distance Between Cities", ads: true },
  antipodes:  { cat: "earth", label: "Antipodes", title: "Antipodes Map: The Opposite Side of the Earth", ads: true },
  truesize:   { cat: "earth", label: "True Size", title: "True Size of Countries", ads: true },
  // ads: MIT Election Data and Science Lab data is CC0 and the shapes are Natural Earth (public domain); electoral votes are public facts
  "us-elections": { cat: "earth", label: "US Elections", title: "US Presidential Election Results Map", ads: true },
  // ads: EIA, US Department of Labor, BEA and Census Bureau data are public domain; shapes are Natural Earth (public domain)
  "gas-prices-state": { cat: "earth", label: "Gas Prices", title: "Gas Prices by State", ads: true },
  "min-wage-state": { cat: "earth", label: "Minimum Wage", title: "Minimum Wage by State", ads: true },
  "cost-of-living-state": { cat: "earth", label: "Cost of Living", title: "Cost of Living by State", ads: true },
  "property-tax-state": { cat: "earth", label: "Property Tax", title: "Property Tax Rates by State", ads: true },
  "rent-state": { cat: "earth", label: "Rent", title: "Rent by State", ads: true },
  "currency-map": { cat: "earth", label: "Currencies", title: "Currency Map", ads: true },
  "cost-of-living-world": { cat: "earth", label: "Cost of Living", title: "Cost of Living by Country", ads: true },
  "travel-advisories": { cat: "earth", label: "Travel Advisories", title: "Travel Advisories", ads: true },
  // ads: National Park Service data is a US government work (public domain); airports from OurAirports ("released to the Public Domain, no restrictions")
  "national-parks": { cat: "earth", label: "National Parks", title: "US National Parks Map", ads: true },
  "parks-checklist": { cat: "earth", label: "Parks Checklist", title: "National Parks Checklist", ads: true },
  "airports-world": { cat: "earth", label: "World Airports", title: "Airports of the World Map", ads: true },
  // ads: CDEC reservoir data (California DWR public data), USGS (public domain), NOAA Office for Coastal Management (public domain), Koppen-Geiger classes by Beck et al. (CC BY 4.0, credited in the map attribution)
  "reservoir-levels": { cat: "earth", label: "Reservoir Levels", title: "California Reservoir Levels Map", ads: true },
  "lake-levels": { cat: "earth", label: "Lake Levels", title: "US Lake Levels Map", ads: true },
  "sea-level-rise": { cat: "earth", label: "Sea Level Rise", title: "Sea Level Rise Map", ads: true },
  "climate-zones": { cat: "earth", label: "Climate Zones", title: "Climate Zones Map", ads: true },
  // ads: CDC and Census Bureau data are public domain; state shapes are Natural Earth (public domain), county shapes are Census cartographic boundaries (public domain)
  "measles-map": { cat: "earth", label: "Measles", title: "Measles Cases by State", ads: true },
  "flu-activity": { cat: "earth", label: "Flu Activity", title: "Flu Activity by State", ads: true },
  "wastewater-virus": { cat: "earth", label: "Wastewater", title: "Wastewater Virus Levels by State", ads: true },
  "lyme-disease": { cat: "earth", label: "Lyme Disease", title: "Lyme Disease Cases by County", ads: true },
  // ads: NOAA National Weather Service Storm Prediction Center severe weather database (public domain)
  "tornado-history": { cat: "earth", label: "Tornado History", title: "Tornado History Map", ads: true },
  "storm-reports": { cat: "earth", label: "Storm Reports", title: "Storm Reports Map", ads: true },
  // ads: peak and ski positions from OpenStreetMap contributors (ODbL), stadiums and state high point positions from Wikidata (CC0), hot springs from NOAA NCEI (public domain)
  "fourteeners": { cat: "earth", label: "14ers", title: "US 14ers Map", ads: true },
  "high-points": { cat: "earth", label: "Highest Points", title: "Highest Points by State Map", ads: true },
  "stadiums": { cat: "earth", label: "Stadiums", title: "Stadiums Map", ads: true },
  "ski-resorts": { cat: "earth", label: "Ski Resorts", title: "Ski Resorts Map", ads: true },
  "hot-springs": { cat: "earth", label: "Hot Springs", title: "Hot Springs Map", ads: true },
  // ads: EIA (US government, public domain), USGS (public domain), WRI Global Power Plant Database (CC BY 4.0, credited), Wikidata (CC0)
  "power-plants": { base: "light", cat: "earth", label: "Power Plants", title: "Power Plants Map", ads: true },
  "nuclear-plants": { base: "light", cat: "earth", label: "Nuclear Plants", title: "Nuclear Power Plants Map", ads: true },
  "wind-farms": { base: "light", cat: "earth", label: "Wind Farms", title: "Wind Farms Map", ads: true },
  "solar-farms": { base: "light", cat: "earth", label: "Solar Farms", title: "Solar Farms Map", ads: true },
  // ads: US Census Bureau (public domain), congress-legislators (CC0) and Wikidata (CC0) data
  "congress-districts": { cat: "earth", label: "Congress Districts", title: "Congressional District Map", ads: true },
  "zip-codes": { cat: "earth", label: "ZIP Codes", title: "ZIP Code Map", ads: true },
  "area-codes": { cat: "earth", label: "Area Codes", title: "Area Code Map", ads: true },
  "flight-path":     { cat: "earth", label: "Flight Path", title: "Flight Path: Great Circle Map", ads: true },
  "flight-duration": { cat: "earth", label: "Flight Duration", title: "Flight Duration Map", ads: true },
  // ads: ESA WorldCover 2021 CC BY 4.0 + OpenStreetMap ODbL via VersaTiles, credits shown in the map credits
  landcover:  { base: "light", cat: "earth", label: "Land Cover", title: "Land Cover: Forest, Crops, Grass and Cities", ads: true },

  // ======== ocean: waves, swell, surf, tides, buoys, sea ice, chlorophyll (ocean.js, ocean-tides.js, ocean-gibs.js)
  waves:      { base: "light", cat: "ocean", label: "Wave Height", title: "Ocean Wave Height Forecast", ads: true },
  swell:      { base: "light", cat: "ocean", label: "Swell", title: "Swell Forecast: Height, Period and Direction", ads: true },
  waveperiod: { base: "light", cat: "ocean", label: "Wave Period", title: "Wave Period Forecast", ads: true },
  surf:       { base: "light", cat: "ocean", label: "Surf Spots", title: "Surf Spots and Surf Forecast", ads: true },
  tides:      { cat: "ocean", label: "Tide Stations", title: "Tide Times and Tide Stations (NOAA)", ads: true },
  "ca-tides": { cat: "ocean", label: "Canada Tides", title: "Canada Tide Stations (Canadian Hydrographic Service)", region: [-142, 41, -52, 84], ads: false, noCommercial: true },   // CHS licence forbids commercial use
  "world-tides": { cat: "ocean", label: "World Tides", title: "World Tide Stations (computed tide times)", ads: true },   // TICON-4 constants (DGFI-TUM, CC BY 4.0, doi 10.17882/109129); tide times computed in the browser (public/js/tide-predict.js); CMEMS, UZ, CV and Canadian MEDS records left out (pipeline/tides/build-tides.mjs)
  buoys:      { cat: "ocean", label: "Ocean Buoys", title: "Ocean Buoys: Waves, Wind and Water Temperature", ads: true },
  seaice:     { base: "dark", cat: "ocean", label: "Sea Ice", title: "Sea Ice Concentration and Extent", ads: true },
  chlorophyll: { base: "dark", cat: "ocean", label: "Chlorophyll", title: "Ocean Chlorophyll from Satellite", ads: true },
  salinity:   { base: "light", cat: "ocean", label: "Salinity", title: "Sea Surface Salinity from Satellite", ads: true },   // NASA SMAP (CAP) through GIBS, open data

  // ======== niche rasters (niche.js; ozone, stratosphere and so2 are in gibs.js, salinity in ocean-gibs.js)
  ozone:      { cat: "space", label: "Ozone Layer", title: "Ozone Layer: Total Ozone from Satellite", ads: true },   // NASA Aura OMI through GIBS
  stratosphere: { cat: "space", label: "Stratosphere", title: "Stratosphere: Temperature and Ozone at 46 hPa", ads: true },   // NASA Aura MLS through GIBS
  so2:        { cat: "hazards", label: "Volcanic SO2", title: "Volcanic Sulfur Dioxide from Satellite", ads: true },   // NASA OMPS through GIBS
  "landslide-risk": { base: "light", cat: "hazards", label: "Landslide Risk", title: "Global Landslide Hazard Map", ads: true },   // NASA SEDAC NDH through GIBS (Joe 2026-12-07: NASA data is fine to show; the landslide page itself carries no ads, see noAds on the page)
  "faults-us": { base: "light", cat: "hazards", label: "US Faults", title: "US Quaternary Faults (USGS)", ads: true },   // USGS public domain
  coralheat:  { base: "light", cat: "ocean", label: "Coral Heat Stress", title: "Coral Reef Heat Stress and Bleaching Alerts", ads: true },   // NOAA Coral Reef Watch: "available for use without restriction", credit requested
  mheatwave:  { base: "light", cat: "ocean", label: "Marine Heatwaves", title: "Marine Heatwave Category Map", ads: true },   // same NOAA CRW terms
  seafloor:   { cat: "ocean", label: "Seafloor Depth", title: "Seafloor Depth Map (GEBCO Bathymetry)", ads: true },   // GEBCO: attribution required; commercial-use wording not confirmed   // cleared 2026-12-07 (research/paid-data-plan.md)
  seasurvey:  { cat: "ocean", label: "Seafloor Surveys", title: "Seafloor Mapping Coverage (Multibeam Surveys)", ads: true },   // NOAA NCEI terms page not read   // cleared 2026-12-07 (research/paid-data-plan.md)
  glaciers:   { base: "satellite", cat: "earth", label: "Glaciers", title: "Glacier Outlines of the World (RGI 7)", ads: true },   // RGI 7 is CC BY 4.0 per its docs, not verified here   // cleared 2026-12-07 (research/paid-data-plan.md)
  aquifers:   { cat: "earth", label: "Aquifers", title: "Transboundary Aquifers of the World", ads: false },   // IGRAC: the WMS says no constraints, the data license is unverified

  // ======== official weather warnings worldwide (public/js/layers/warnings.js)
  warnings: { base: "light", cat: "hazards", label: "World Warnings", title: "Weather Warnings Worldwide", ads: true },   // Joe 2026-12-07: ads on; each feed carries its own flag (src/warnings-feeds.js) and a page with ads shows only the ad-safe ones
};


// which script file (public/js/layers/<name>.js) registers which layer: a map page loads only the files its layers need
export const LAYER_FILES = {
  waterclimate: ["reservoir-levels", "lake-levels", "sea-level-rise", "climate-zones"],
  health: ["measles-map", "flu-activity", "wastewater-virus", "lyme-disease"],
  hazardhistory: ["tornado-history", "storm-reports"],
  outdoors: ["fourteeners", "high-points", "stadiums", "ski-resorts", "hot-springs"],
  energy: ["power-plants", "nuclear-plants", "wind-farms", "solar-farms"],
  civic: ["congress-districts", "zip-codes", "area-codes"],
  radar: ["radar"], hdradar: ["hdradar"],
  gibs: ["satellite", "infrared", "satrain", "snow", "clouds", "fires", "sst", "aerosol", "ozone", "stratosphere", "so2", "truecolor", "nightlights"],
  forecast: ["forecast"], hazards: ["events", "gdacs", "storms", "alerts", "storm-warn"],
  space: ["aurora", "daynight", "satellites"], quakes: ["quakes"], flights: ["flights"],
  wind: ["wind", "temp", "pressure", "humidity", "cloudcover", "gusts"],
  indices: ["rain", "feels", "dewpoint", "snowlevel", "snowdepth", "visibility", "cape", "jet", "thickness", "firewx", "heat", "stargaze"],
  radio: ["radio-spots", "radio-iono", "radio-duct", "radio-receivers"],
  regions: ["ca-alerts"], uk: ["uk-floods", "uk-quakes", "uk-warnings", "ie-warnings"], oceania: ["au-fires", "au-quakes", "nz-quakes", "nz-volcano", "nz-alerts"],
  "asia-english": ["sg-rain", "sg-air", "hk-rain", "in-alerts"], africa: ["glofas", "af-fires", "af-alerts"],
  terrain: ["terrain3d", "hillshade", "contours", "elevation"],
  transport: ["traffic-cams", "traffic", "ships", "trains", "transit", "ev-chargers"],
  air: ["aq-stations", "aq-sensors", "smoke", "no2"],
  airfc: ["aq-forecast", "pollen"],
  fire: ["fire-detections", "fire-perimeters"],
  stations: ["stations"],
  lightning: ["lightning"],
  "noaa-services": ["us-precip-totals", "us-snow-depth", "us-winter-severity", "us-flash-flood", "us-outlooks", "us-nhc", "canada-lightning", "ca-hrdps", "ca-aq-forecast", "us-airport-delays"],
  japan: ["jma-warnings", "jma-satellite", "jma-risk"], australia: ["au-hotspots", "au-waves"],
  europe: ["eu-satellite", "eu-lightning", "eu-firedanger", "eu-avalanche", "eu-gauges"],
  rivers: ["rivers"],
  hazards2: ["drought", "drought-world", "floodmap", "volcanoes", "tsunami"],
  space2: ["launches", "sunmoon", "eclipses", "meteors"],
  aviation: ["airports"],
  reference: ["plates", "timezones", "landcover"],
  atlas: ["countries", "continents", "us-states", "india-states"],
  geotools: ["latlng", "distance", "antipodes", "truesize"],
  elections: ["us-elections"],
  worldstats: ["currency-map", "cost-of-living-world", "travel-advisories"],
  statestats: ["gas-prices-state", "min-wage-state", "cost-of-living-state", "property-tax-state", "rent-state"],
  places: ["national-parks", "parks-checklist", "airports-world"],
  flighttools: ["flight-path", "flight-duration"],
  ocean: ["waves", "swell", "waveperiod", "surf"],
  "ocean-tides": ["tides", "ca-tides", "buoys"],
  "tides-world": ["world-tides"],
  "ocean-gibs": ["seaice", "chlorophyll", "salinity"],
  niche: ["coralheat", "mheatwave", "seafloor", "glaciers", "aquifers", "faults-us", "seasurvey", "landslide-risk"],
  warnings: ["warnings"],
};


const PAGE_DEFS = [
  // ================= Weather
  { slug: "radar", title: "World Weather Radar", seoTitle: "World Weather Radar Live: Rain Radar Map | Earthdar", menu: "World Radar", cat: "weather", tag: "Live",
    description: "Live world weather radar map on a 3D globe: rain and snow anywhere, the last 2 hours of radar plus a 30-minute forecast. Free, no sign-up.",
    layers: ["radar"], extras: ["storm-warn", "spc", "forecast", "warnings", "lightning", "eu-lightning", "us-precip-totals", "canada-lightning"], on: ["storm-warn"], view: { center: [-60, 32], zoom: 2.2 },
    keywords: "rain snow precipitation storm doppler world weather radar global full earth live map worldwide" },
  { slug: "hd-radar", title: "HD Weather Radar", seoTitle: "HD Weather Radar: Live High-Resolution Map | Earthdar", menu: "HD Radar", cat: "weather", tag: "Live",
    description: "HD weather radar at 1 km for the United States, Canada, Germany and Japan: a live high resolution doppler radar map, updated every few minutes.",
    layers: ["hdradar"], extras: ["storm-warn", "spc", "radar", "forecast", "ca-alerts", "lightning", "eu-lightning", "us-precip-totals", "us-flash-flood", "us-outlooks", "canada-lightning", "ca-hrdps"], on: ["storm-warn"], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "nexrad mrms usa canada germany japan doppler hd radar high resolution live map weather definition" },
  { slug: "rain-totals-map", title: "US Rain and Snow Totals Map", seoTitle: "Rainfall Totals Map: Rain That Fell, 24-72 Hours | Earthdar", menu: "Rain Totals", cat: "weather", tag: "Live",
    description: "How much rain and melted snow fell in the last hour to 30 days across the United States, from NOAA radar and rain gauges. Click the map for the total.",
    layers: ["us-precip-totals"], extras: ["hdradar", "us-flash-flood", "storm-warn"], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "rainfall totals last 24 hours 48 72 hour rain amount precipitation accumulation map usa noaa mrms qpe" },
  { slug: "snow-depth-map", title: "US Snow Depth Map", seoTitle: "Snow Depth Map: Snow on the Ground in the US | Earthdar", menu: "Snow Depth", cat: "weather", tag: "Daily",
    description: "Current snow depth and snow water equivalent across the lower 48 states from the NOAA snow analysis, updated every 6 hours.",
    layers: ["us-snow-depth"], extras: ["us-winter-severity", "snowdepth", "snow"], view: { center: [-100, 41], zoom: 3.6 },
    keywords: "snow depth map current snow on the ground inches nohrsc snow water equivalent swe usa" },
  { slug: "winter-storm-severity-map", title: "Winter Storm Severity Map", seoTitle: "Winter Storm Severity Map: Snow, Ice, Travel | Earthdar", menu: "Winter Storm Severity", cat: "weather", tag: "Live",
    description: "The NOAA Winter Storm Severity Index for the next 3 days: overall impact, snow amount, ice, snow load and blowing snow.",
    layers: ["us-winter-severity"], extras: ["us-snow-depth", "hdradar", "storm-warn"], view: { center: [-96, 40], zoom: 3.6 },
    keywords: "wssi winter storm severity index wpc snow ice blizzard travel impacts forecast map usa" },
  { slug: "flash-flood-map", title: "Flash Flood Guidance Map", seoTitle: "Flash Flood Map: Rain Needed to Flood Streams | Earthdar", menu: "Flash Flood Risk", cat: "weather", tag: "Live",
    description: "How much rain in 1, 3, 6, 12 or 24 hours would cause flash flooding, from the NOAA River Forecast Centers.",
    layers: ["us-flash-flood"], extras: ["us-precip-totals", "hdradar", "storm-warn", "rivers"], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "flash flood guidance ffg map rainfall needed flood threshold river forecast center usa" },
  { slug: "weather-outlook-8-14-day", title: "8-14 Day Weather Outlook Map", seoTitle: "8-14 Day Weather Outlook Map: Temp and Rain | Earthdar", menu: "Weather Outlooks", cat: "weather", tag: "Daily",
    description: "The NOAA 6-10 and 8-14 day temperature and precipitation outlooks, the drought outlook and Storm Prediction Center storm discussions.",
    layers: ["us-outlooks"], extras: ["spc", "drought", "hdradar"], params: { "us-outlooks": { window: "8-14" } }, view: { center: [-96, 38], zoom: 3.4 },
    keywords: "8 14 day outlook 6 10 day outlook cpc temperature precipitation drought outlook mesoscale discussion map" },
  { slug: "canada-lightning-map", title: "Canada Lightning Map", seoTitle: "Canada Lightning Map: Live Strikes, Last 3 Hours | Earthdar", menu: "Canada Lightning", cat: "weather", tag: "Live",
    description: "Lightning flash density over Canada in 10-minute steps for the last 3 hours, from Environment and Climate Change Canada.",
    layers: ["canada-lightning"], extras: ["hdradar", "ca-alerts", "ca-hrdps"], view: { center: [-96, 55], zoom: 3.2 },
    keywords: "canada lightning map live strikes thunderstorm eccc flash density" },
  { slug: "canada-weather-forecast-map", title: "Canada High-Resolution Weather Forecast Map", seoTitle: "Canada Weather Forecast Map: 2.5 km Model | Earthdar", menu: "Canada Forecast", cat: "weather", tag: "Live",
    description: "The 2.5 km Canadian weather model (HRDPS): temperature, precipitation and wind for the next 48 hours.",
    layers: ["ca-hrdps"], extras: ["canada-lightning", "ca-aq-forecast", "ca-alerts", "hdradar"], view: { center: [-96, 55], zoom: 3.2 },
    keywords: "canada weather forecast map hrdps 2.5 km temperature precipitation wind eccc model" },
  { slug: "canada-air-quality-forecast", title: "Canada Air Quality Forecast Map", seoTitle: "Canada Air Quality Forecast: PM2.5, Next 72 Hours | Earthdar", menu: "Canada Air Forecast", cat: "air", tag: "Live",
    description: "PM2.5 air pollution and wildfire smoke forecast for Canada and North America for the next 72 hours, from Environment and Climate Change Canada.",
    layers: ["ca-aq-forecast"], extras: ["smoke", "fire-detections", "ca-alerts"], view: { center: [-96, 55], zoom: 3.2 },
    keywords: "canada air quality forecast pm2.5 smoke map raqdps eccc wildfire smoke forecast" },
  { slug: "airport-delays-map", title: "US Airport Delays Map", seoTitle: "Airport Delays Today: Live FAA Delay Map | Earthdar", menu: "Airport Delays", cat: "transport", tag: "Live",
    description: "Live map of US airport ground stops, ground delay programs, delays and closures from the FAA, with the reason and average delay.",
    layers: ["us-airport-delays"], extras: ["flights", "airports", "hdradar", "storm-warn"], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "airport delays today faa ground stop ground delay program flight delays map usa" },
  { slug: "satellite", title: "Live Satellite Weather Map", seoTitle: "Live Satellite Weather Map: GOES and Himawari | Earthdar", menu: "Satellite", cat: "weather", tag: "Live",
    description: "Live satellite weather map of the Earth from GOES and Himawari, refreshed every 10 minutes, with the last 2 hours as a loop of cloud imagery.",
    layers: ["satellite"], extras: ["radar", "storms", "lightning", "infrared", "eu-satellite", "eu-lightning"], view: { center: [-85, 15], zoom: 1.9 },
    keywords: "goes himawari geocolor clouds weather satellite view map live world images" },
  { slug: "infrared-satellite", title: "Infrared Satellite Map", seoTitle: "Infrared Satellite Map: Live Imagery | Earthdar", menu: "Infrared", cat: "weather", tag: "Live",
    description: "Live infrared satellite imagery: cloud-top temperature day and night from GOES and Himawari, shown on a weather map with a 2-hour loop.",
    layers: ["infrared"], extras: ["storms", "lightning", "radar", "eu-satellite", "eu-lightning"], view: { center: [-85, 15], zoom: 1.9 },
    keywords: "ir clouds cold tops goes himawari infrared satellite imagery weather map live images" },
  { slug: "europe-satellite", title: "Europe Satellite Map", seoTitle: "Europe Satellite Map: Live Meteosat Clouds | Earthdar", menu: "Europe Satellite", cat: "weather", tag: "Live",
    description: "Live satellite map of Europe and Africa from the Meteosat and MTG satellites: natural color, infrared, dust, fog, air mass and storms, with a 4-hour loop.",
    layers: ["eu-satellite"], extras: ["eu-lightning", "warnings", "uk-warnings"], view: { center: [12, 48], zoom: 3.4 },
    keywords: "europe satellite meteosat mtg eumetsat clouds live map uk germany france spain italy saharan dust fog" },
  { slug: "wind", title: "Live Wind Map", seoTitle: "Wind Map Live: Speed and Direction Forecast | Earthdar", menu: "Wind Map", cat: "weather", tag: "Forecast",
    description: "Live wind map of the world: wind speed and direction forecast as moving particles on a globe or flat map, from the NOAA GFS model. Free.",
    layers: ["wind"], extras: ["pressure", "waves", "storms"], view: { center: [-30, 30], zoom: 1.9 },
    keywords: "windy gfs noaa speed direction gale wind map live world forecast today" },
  { slug: "temperature", title: "World Temperature Map", seoTitle: "World Temperature Map Today: Live in °C and °F | Earthdar", menu: "Temperature", cat: "weather", tag: "Forecast",
    description: "World temperature map for today: the air temperature forecast at 2 meters in degrees Celsius or Fahrenheit, from the NOAA GFS model.",
    layers: ["temp"], extras: ["stations", "feels"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "heat cold degrees celsius fahrenheit gfs noaa world temperature map today live" },
  { slug: "rain-forecast", title: "Rain and Snow Forecast Map", seoTitle: "World Rain Forecast Map: Hourly Rain and Snow | Earthdar", menu: "Rain Forecast", cat: "weather", tag: "Forecast",
    description: "World rain forecast map: hourly rain and snow, precipitation rate and 3-hour totals, rain, snow or mixed, from the NOAA GFS model. Free.",
    layers: ["rain"], extras: ["snow", "radar", "snowfall", "us-precip-totals", "ca-hrdps"], view: { center: [10, 30], zoom: 1.9 },
    keywords: "precipitation rainfall snowfall mixed freezing rain total forecast map will it snow world worldwide live today" },
  { slug: "snow", title: "Snow Cover Map", seoTitle: "Snow Map: World Snow Cover Today | Earthdar", menu: "Snow Map", cat: "weather", tag: "Daily",
    description: "Snow map of the world: daily snow cover from the MODIS satellite, plus the snow depth and snow level forecast. Free snow cover map.",
    layers: ["snow"], extras: ["snowdepth", "snowlevel", "rain", "us-snow-depth", "us-winter-severity"], view: { center: [30, 55], zoom: 1.9 },
    keywords: "winter snowfall ice modis snow map cover world depth today current" },
  { slug: "clouds", title: "Cloud Cover Map", seoTitle: "Cloud Cover Map: Live Clouds and Forecast | Earthdar", menu: "Clouds", cat: "weather", tag: "Forecast",
    description: "Cloud cover map: the live cloud cover forecast for the world next to the clouds satellites saw today, as a cloud map. Free, no sign-up.",
    layers: ["cloudcover"], extras: ["clouds", "satellite", "infrared", "radar"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "overcast sky cloudy clear cloud cover map live clouds forecast world satellite" },
  { slug: "pressure", title: "Weather Pressure Map", seoTitle: "Weather Pressure Map: Isobar Map, Highs, Lows | Earthdar", menu: "Pressure", cat: "weather", tag: "Forecast",
    description: "Weather pressure map with isobars, highs and lows, in hPa or inHg, from the NOAA GFS model. A live isobar map of the world.",
    layers: ["pressure"], extras: ["wind", "storms"], view: { center: [-30, 45], zoom: 1.9 },
    keywords: "isobars barometric high low front hpa inhg synoptic pressure map weather isobar current live" },
  { slug: "humidity", title: "Humidity Map", seoTitle: "Humidity Map: Live World Humidity, Dew Point | Earthdar", menu: "Humidity", cat: "weather", tag: "Forecast",
    description: "Humidity map of the world: relative humidity and dew point map forecast, with wet-bulb temperature, from the NOAA GFS model.",
    layers: ["humidity"], extras: ["dewpoint"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "muggy moisture wet bulb humidity map world dew point today live" },
  { slug: "fog-visibility", title: "Fog and Visibility Map", seoTitle: "Fog Map: Forecast, Visibility and Cloud Base | Earthdar", menu: "Fog", cat: "weather", tag: "Forecast",
    description: "Fog map for the world: a fog forecast with visibility, fog risk and cloud base height, from the NOAA GFS model. Free, no sign-up needed.",
    layers: ["visibility"], extras: ["humidity", "wind", "stations"], view: { center: [10, 45], zoom: 2.4 },
    keywords: "mist haze low cloud ceiling fog map forecast visibility live today" },
  { slug: "thunderstorm-risk", title: "Thunderstorm Risk Map", seoTitle: "Thunderstorm Map: Storm Risk and CAPE Forecast | Earthdar", menu: "Storm Risk", cat: "weather", tag: "Forecast",
    description: "Thunderstorm map: where storms can form, with convective energy (CAPE) and a thunderstorm risk score from the NOAA GFS model.",
    layers: ["cape"], extras: ["jet", "radar", "storm-warn", "lightning", "eu-lightning", "us-outlooks", "us-flash-flood", "canada-lightning"], view: { center: [-90, 35], zoom: 2.6 },
    keywords: "cape lightning severe convective supercell tornado thunderstorm map storm forecast live world" },
  { slug: "feels-like", title: "Feels-Like Temperature Map", seoTitle: "Wind Chill and Heat Index Map: Feels Like | Earthdar", menu: "Feels Like", cat: "weather", tag: "Forecast",
    description: "Feels-like temperature map of the world: a wind chill map when it is cold and a heat index map when it is hot, on a free live world map.",
    layers: ["feels"], extras: ["wind"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "wind chill heat index apparent temperature feels like map" },
  { slug: "jet-stream", title: "Jet Stream Map", seoTitle: "Jet Stream Map Live: Forecast and Jetstream Today | Earthdar", menu: "Jet Stream", cat: "weather", tag: "Forecast",
    description: "Jet stream map and forecast: where the jetstream is today and the next days, animated winds at 250 hPa (about 10 km up) from the NOAA GFS model.",
    layers: ["jet"], extras: ["pressure", "thickness"], view: { center: [-30, 45], zoom: 1.9 },
    keywords: "250 hpa upper level winds aviation jet stream map today live jetstream forecast global" },
  { slug: "snow-level", title: "Snow Level Forecast", seoTitle: "Snow Level and Freezing Level Forecast Map | Earthdar", menu: "Snow Level", cat: "weather", tag: "Forecast",
    description: "Snow level forecast map: the height where falling snow turns to rain, shown as the freezing level from the NOAA GFS model.",
    layers: ["snowlevel"], extras: ["thickness", "temp", "us-snow-depth"], view: { center: [10, 46], zoom: 3.4 },
    keywords: "freezing level ski mountains elevation snow map forecast levels" },
  { slug: "wind-gusts", title: "Wind Gust Forecast Map", seoTitle: "Wind Gust Map: Forecast in mph, km/h, Knots | Earthdar", menu: "Gusts", cat: "weather", tag: "Forecast",
    description: "Wind gust map: the forecast of surface wind gusts in km/h, mph, knots or m/s, from the NOAA GFS model. Free and worldwide.",
    layers: ["gusts"], extras: ["pressure"], view: { center: [-30, 40], zoom: 1.9 },
    keywords: "storm gale squall wind gust map live forecast gusts today" },
  { slug: "weather-forecast", title: "World Weather Forecast Map", seoTitle: "World Weather Map: Click Any Place on Earth | Earthdar", menu: "Forecast", cat: "weather", tag: "Click",
    description: "World weather map: click any place on Earth for the next 24 hours of temperature, wind, humidity, pressure, cloud and rain. A weather forecast map.",
    layers: ["forecast"], extras: ["temp", "rain", "wind"], on: ["temp"], view: { center: [10, 30], zoom: 2.0 },
    keywords: "hourly local point forecast city weather map by world live current" },
  { slug: "upper-air", title: "500 hPa and Thickness Maps", seoTitle: "500mb Map: 500 hPa Height and Thickness Charts | Earthdar", menu: "Upper Air", cat: "weather", tag: "Forecast",
    description: "500mb map and upper air charts: 500 hPa height and 1000-500 hPa thickness with the 540 dam rain-snow line, from the NOAA GFS model.",
    layers: ["thickness"], extras: ["jet"], view: { center: [-40, 48], zoom: 1.9 },
    keywords: "500mb 540 dam geopotential height weather charts meteorology upper air maps map 500 mb today thickness" },
  { slug: "hong-kong-weather", title: "Hong Kong Rain Map", seoTitle: "Hong Kong Weather Radar: Live Rain Map | Earthdar", menu: "Hong Kong", cat: "weather", tag: "Forecast",
    description: "Hong Kong weather radar and rain map: the Pearl River Delta rain forecast for the next 2 hours on a 1 km grid, from the Hong Kong Observatory.",
    layers: ["hk-rain"], extras: ["radar"], view: { center: [113.9, 22.4], zoom: 7.6 },
    keywords: "hk hong kong hko kowloon shenzhen guangzhou macau china typhoon radar weather live rain observatory rainfall" },
  { slug: "singapore-weather", title: "Singapore Rain Map", seoTitle: "Singapore Rain Radar & Weather Radar: Live Map | Earthdar", menu: "Singapore", cat: "weather", tag: "Live",
    description: "Singapore weather radar and rain map: rain gauges over the last 5 minutes and the 2-hour rain forecast by area, from the National Environment Agency.",
    layers: ["sg-rain"], extras: ["radar", "sg-air"], view: { center: [103.82, 1.35], zoom: 9.6 },
    keywords: "singapore nea rain gauges malaysia johor radar weather live map" },
  { slug: "weather-stations", title: "Live Weather Stations Worldwide", seoTitle: "Live Weather Stations Map: Observations Now | Earthdar", menu: "Stations", cat: "weather", tag: "Live",
    description: "Live weather stations map: temperature, wind, pressure, humidity and visibility from thousands of airports, buoys and national networks worldwide.",
    layers: ["stations"], extras: ["temp", "wind", "pressure", "rivers"], view: { center: [8, 42], zoom: 2.6 },
    keywords: "observations measured current station metar airport buoy synop network now real time weather stations map live" },
  { slug: "temperature-now", title: "Current Temperature Map", seoTitle: "Current Temperature Map: Live Temps Worldwide | Earthdar", menu: "Temperature Now", cat: "weather", tag: "Live",
    description: "Current temperature map: air temperature measured at thousands of weather stations worldwide, in °C or °F, updated every 10 minutes.",
    layers: ["stations"], extras: ["temp", "feels", "humidity"], view: { center: [8, 42], zoom: 2.6 },
    params: { stations: { field: "temp" } }, keywords: "how hot cold right now degrees celsius fahrenheit measured actual current temp temperature map world live in the" },
  { slug: "wind-now", title: "Current Wind Observations", seoTitle: "Current Wind Map: Live Wind Speed Observations | Earthdar", menu: "Wind Now", cat: "weather", tag: "Live",
    description: "Current wind map: measured wind speed, direction and gusts at thousands of stations worldwide, drawn as wind barbs in km/h, mph, knots or m/s.",
    layers: ["stations"], extras: ["wind", "gusts", "pressure", "storms"], view: { center: [8, 42], zoom: 2.6 },
    params: { stations: { field: "wind" } }, keywords: "wind barbs gale storm knots beaufort measured actual current gust anemometer map speed gusts observations" },

  // ================= Hazards
  { slug: "earthquakes", title: "Live Earthquake Map", seoTitle: "Earthquake Map: Live Earthquakes Today | Earthdar", menu: "Earthquakes", cat: "hazards", tag: "Live",
    description: "Live earthquake map of the world from USGS and EMSC: recent earthquakes of the last hour, day, week or month, colored by depth and sized by magnitude.",
    layers: ["quakes"], extras: ["au-quakes", "nz-quakes", "uk-quakes", "plates", "volcanoes", "tsunami"], view: { center: [140, 30], zoom: 1.9 },
    keywords: "quake seismic tremor magnitude usgs emsc tsunami earthquake map live earthquakes today latest world now recent worldwide" },
  { slug: "typhoon-tracker", title: "Typhoon Tracker", seoTitle: "Typhoon Tracker: Live Typhoon Map and Tracks | Earthdar", menu: "Typhoons", cat: "hazards", tag: "Live",
    description: "Live typhoon tracker for the western Pacific: active typhoons near Japan, the Philippines, Taiwan and China, with tracks, category and wind speed.",
    layers: ["storms"], extras: ["gdacs", "hdradar", "wind", "satellite", "jma-warnings", "jma-satellite"], view: { center: [135, 24], zoom: 3.3 }, params: { storms: { basin: "WP" } },
    keywords: "typhoon tracker western pacific japan philippines taiwan china okinawa tropical storm cyclone path forecast track live map 台風 台風情報 台風進路" },
  { slug: "japan-earthquakes", title: "Japan Earthquake Map", seoTitle: "Japan Earthquake Map: Live Quakes Today | Earthdar", menu: "Japan Quakes", cat: "hazards", tag: "Live",
    description: "Live earthquake map of Japan from USGS and EMSC: quakes of the last hour, day, week or month in Japan and nearby seas, by depth and magnitude.",
    layers: ["quakes"], extras: ["storms", "jma-warnings", "jma-risk"], view: { center: [138, 37], zoom: 4.4 },
    keywords: "japan earthquake today latest tokyo tsunami quake map live magnitude jma 地震 地震情報 日本" },
  { slug: "japan-weather-warnings", title: "Japan Weather Warnings Map", seoTitle: "Japan Weather Warnings: Live JMA Alerts Map | Earthdar", menu: "Japan Warnings", cat: "hazards", tag: "Live",
    description: "Live map of Japan Meteorological Agency weather warnings, advisories and emergency warnings by forecast area, with the municipalities and warning types.",
    layers: ["jma-warnings"], extras: ["jma-risk", "jma-satellite", "hdradar", "storms"], view: { center: [137, 37], zoom: 4.4 },
    keywords: "japan weather warnings advisory jma alert map typhoon heavy rain 気象警報 注意報 特別警報 日本" },
  { slug: "japan-satellite", title: "Japan Satellite Map", seoTitle: "Japan Satellite: Live Himawari Clouds | Earthdar", menu: "Japan Satellite", cat: "weather", tag: "Live",
    description: "Live Himawari-9 satellite pictures of Japan every 2.5 minutes, infrared, visible and true color, with a 2-hour loop.",
    layers: ["jma-satellite"], extras: ["hdradar", "jma-warnings", "storms"], view: { center: [137, 36], zoom: 4.4 },
    keywords: "japan satellite himawari live clouds map typhoon weather satellite 衛星画像 ひまわり" },
  { slug: "japan-landslide-flood-risk", title: "Japan Landslide and Flood Risk Map", seoTitle: "Japan Landslide and Flood Risk: Live Kikikuru Map | Earthdar", menu: "Japan Rain Risk", cat: "hazards", tag: "Live",
    description: "Live JMA risk maps for Japan: landslide, river flood and inundation risk now and over the last 6 hours.",
    layers: ["jma-risk"], extras: ["jma-warnings", "hdradar"], view: { center: [137, 36], zoom: 4.4 },
    keywords: "japan landslide flood risk kikikuru jma heavy rain map 危険度分布 キキクル" },
  { slug: "hurricanes", title: "Hurricane Tracker", seoTitle: "Hurricane Tracker: Live Storm and Typhoon Map | Earthdar", menu: "Hurricanes", cat: "hazards", tag: "Live",
    description: "Live hurricane tracker and storm tracker: active hurricanes, typhoons and cyclones in every ocean basin with their tracks, category and wind speed.",
    layers: ["storms"], extras: ["gdacs", "wind", "satellite", "us-nhc"], view: { center: [-60, 20], zoom: 2.2 },
    keywords: "typhoon cyclone tropical storm atlantic pacific nhc category hurricane tracker live map radar current hurricanes" },
  { slug: "wildfires", title: "Live Wildfire Map", seoTitle: "Wildfire Map: Live Fire Map and Active Fires | Earthdar", menu: "Wildfires", cat: "hazards", tag: "Live",
    description: "Live wildfire map of active fires worldwide: satellite hotspots from the last 24 hours and a 10-minute view of the Americas, with perimeters and smoke.",
    layers: ["fire-detections"], extras: ["fire-perimeters", "smoke", "fires", "af-fires", "au-fires", "firewx", "aerosol", "au-hotspots", "eu-firedanger"], view: { center: [-20, 20], zoom: 1.9 },
    keywords: "fire bushfire forest fire hotspots smoke viirs modis firms goes fire map near me active fires live satellite wildfire right now" },
  { slug: "volcanoes", title: "Volcano Map: Eruptions and Alert Levels", seoTitle: "Volcano Map: Active Volcanoes and Alert Levels | Earthdar", menu: "Volcanoes", cat: "hazards", tag: "Live",
    description: "Volcano map of eruptions from the last 100 years and the USGS alert level of every US volcano, with NASA events and New Zealand alert levels.",
    layers: ["volcanoes"], extras: ["events", "nz-volcano", "quakes", "plates"], view: { center: [150, 15], zoom: 1.9 }, params: { events: { cats: ["volcanoes"] } },
    keywords: "eruption lava ash volcano alert level vei usgs ncei noaa kilauea etna active volcanoes today activity map live" },
  { slug: "natural-events", title: "NASA Natural Events Map", seoTitle: "Natural Disasters Map: Live NASA Events | Earthdar", menu: "Natural Events", cat: "hazards", tag: "Live",
    description: "Live natural disasters map: open NASA natural events, including wildfires, volcanoes, storms, floods, dust and ice, on one world map.",
    layers: ["events"], extras: ["gdacs", "storms", "fires"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "eonet floods dust ice wildfires volcanoes storms nasa natural disasters map today live disaster world" },
  { slug: "disaster-alerts", title: "Global Disaster Alerts", seoTitle: "Global Disaster Alerts Map: Live GDACS | Earthdar", menu: "Disasters", cat: "hazards", tag: "Live",
    description: "Global disaster alerts map from GDACS, the UN and EU alert system: orange and red alerts for earthquakes, cyclones, floods, volcanoes, droughts and fires.",
    layers: ["gdacs"], extras: ["events", "quakes", "storms", "warnings"], view: { center: [20, 20], zoom: 1.9 },
    keywords: "gdacs un eu emergency drought flood cyclone alerts disaster map global alert and coordination system world" },
  { slug: "weather-alerts", title: "Severe Weather Alerts Map", seoTitle: "Weather Alerts Map: Live Severe Warnings | Earthdar", menu: "Weather Alerts", cat: "hazards", tag: "Live",
    description: "Weather alerts map of official warnings for the US, Canada, UK, Ireland, New Zealand, India, Africa and the Pacific, with NWS tornado and flood warnings.",
    layers: ["alerts"], extras: ["spc", "ca-alerts", "uk-warnings", "ie-warnings", "nz-alerts", "in-alerts", "af-alerts"], view: { center: [-98, 40], zoom: 3.2 },
    keywords: "us usa warnings watches tornado flood heat winter storm nws national weather service map alert near me warning today" },
  { slug: "floods", title: "Flood Map: Satellite Flood Detection", seoTitle: "Flood Map: Live Satellite Flood Detection | Earthdar", menu: "Floods", cat: "hazards", tag: "Daily",
    description: "Live flood map: flood water seen by VIIRS and MODIS satellites over the last 3 days, with GloFAS river flood alerts and England flood warnings.",
    layers: ["floodmap"], extras: ["glofas", "uk-floods", "gdacs", "rivers", "alerts", "us-flash-flood", "us-precip-totals"], view: { center: [20, 20], zoom: 1.9 },
    keywords: "flooding flooded river inundation viirs modis lance glofas copernicus flash flood map live warning satellite" },
  { slug: "heat-stress", title: "Heat Stress Map", seoTitle: "Heat Stress Map: WBGT Heat Wave Forecast | Earthdar", menu: "Heat Stress", cat: "hazards", tag: "Forecast",
    description: "Heat stress map and heat wave forecast: the WBGT (wet bulb globe temperature) in the sun for the world, from the NOAA GFS model.",
    layers: ["heat"], extras: [], view: { center: [30, 20], zoom: 1.9 },
    keywords: "wbgt heat wave hot humid danger map wet bulb globe temperature index world" },
  { slug: "fire-weather", title: "Fire Weather Forecast", seoTitle: "Fire Weather Map: Hot-Dry-Windy Fire Danger | Earthdar", menu: "Fire Weather", cat: "hazards", tag: "Forecast",
    description: "Fire weather map: where weather makes wildfires spread, with the Hot-Dry-Windy index forecast and today's satellite fire hotspots.",
    layers: ["firewx"], extras: ["fires", "wind", "humidity", "eu-firedanger"], view: { center: [-100, 38], zoom: 2.6 },
    keywords: "hot dry windy hdw red flag wildfire danger fire weather map forecast warning index" },
  { slug: "uk-weather-warnings", title: "UK and Ireland Weather Warnings", seoTitle: "UK Weather Warnings Map: Met Office Alerts | Earthdar", menu: "UK & Ireland", cat: "hazards", tag: "Live",
    description: "UK weather warnings map today: Met Office and Met Eireann warnings, England flood warnings and UK earthquakes on one map.",
    layers: ["uk-warnings"], extras: ["ie-warnings", "uk-floods", "uk-quakes", "warnings", "eu-satellite", "eu-gauges", "eu-lightning"], view: { center: [-3.5, 54.3], zoom: 4.6 },
    keywords: "uk gb united kingdom britain england scotland wales ireland met office flood eireann london weather warnings today alerts map" },
  { slug: "canada-weather-alerts", title: "Canada Weather Alerts", seoTitle: "Canada Weather Alerts Map: Live Warnings | Earthdar", menu: "Canada Alerts", cat: "hazards", tag: "Live",
    description: "Canada weather alerts map: current warnings, watches and statements from Environment and Climate Change Canada for every province.",
    layers: ["ca-alerts"], extras: ["hdradar", "canada-lightning", "ca-hrdps", "ca-aq-forecast"], view: { center: [-96, 56], zoom: 3.0 },
    keywords: "canada eccc ontario quebec alberta british columbia toronto weather warnings alerts today environment map" },
  { slug: "australia-bushfires", title: "Australia Bushfire Map", seoTitle: "Bushfire Map Australia: Live Fires and Warnings | Earthdar", menu: "Australia Fires", cat: "hazards", tag: "Live",
    description: "Bushfire map of Australia: fires and emergency warnings from New South Wales, Victoria, Queensland and Western Australia, plus earthquakes.",
    layers: ["au-fires"], extras: ["au-quakes", "af-fires", "au-hotspots"], view: { center: [134, -27], zoom: 3.4 },
    keywords: "australia nsw victoria queensland western fire emergency sydney melbourne map bushfire bushfires near me fires" },
  { slug: "australia-bushfire-hotspots", title: "Australia Bushfire Hotspots Map", seoTitle: "Australia Bushfire Hotspots: Live Fire Map | Earthdar", menu: "Australia Hotspots", cat: "hazards", tag: "Live",
    description: "Satellite fire detections over Australia from Himawari-9 and the polar satellites, updated every 10 minutes: last 6 hours, 24 hours or 3 days.",
    layers: ["au-hotspots"], extras: ["au-fires", "af-fires", "smoke"], view: { center: [134, -27], zoom: 3.4 },
    keywords: "australia bushfire hotspots satellite fire map himawari dea geoscience australia fires near me live" },
  { slug: "new-zealand-hazards", title: "New Zealand Quakes and Volcanoes", seoTitle: "NZ Earthquakes Today and Volcano Alert Levels | Earthdar", menu: "New Zealand", cat: "hazards", tag: "Live",
    description: "NZ earthquakes today and volcano alert levels from GeoNet, with MetService weather warnings, on one live New Zealand map showing recent quakes.",
    layers: ["nz-quakes"], extras: ["nz-volcano", "nz-alerts"], view: { center: [172.5, -41], zoom: 4.8 },
    keywords: "nz new zealand geonet auckland wellington christchurch white island ruapehu metservice earthquakes today live map recent" },
  { slug: "india-weather-alerts", title: "India Weather Alerts", seoTitle: "India Weather Alerts Map: Cyclone Warnings | Earthdar", menu: "India Alerts", cat: "hazards", tag: "Live",
    description: "India weather alerts map: weather and disaster alerts from the National Disaster Management Authority, with cyclone warnings and river flood alerts.",
    layers: ["in-alerts"], extras: ["glofas", "af-alerts"], view: { center: [80, 22], zoom: 3.9 },
    keywords: "india ndma imd cyclone monsoon delhi mumbai weather warnings alert today warning tracker" },
  { slug: "fire-perimeters", title: "Wildfire Perimeter Map", seoTitle: "Wildfire Perimeter Map: Current Fire Boundaries | Earthdar", menu: "Fire Perimeters", cat: "hazards", tag: "Live",
    description: "Wildfire perimeter map: current fire boundaries for US incidents from NIFC, Canadian fire polygons from CWFIS and burnt areas in Europe from EFFIS.",
    layers: ["fire-perimeters"], extras: ["fire-detections", "smoke", "fires", "au-fires", "af-fires", "au-hotspots", "eu-firedanger"], view: { center: [-112, 45], zoom: 3.2 },
    keywords: "fire boundary fire map nifc wfigs inciweb cwfis effis burnt area acres containment incident perimeter wildfire perimeters canada europe" },
  { slug: "river-levels", title: "Live River Levels and Gauges", seoTitle: "River Levels Near Me: Live River Gauge Map | Earthdar", menu: "River Levels", cat: "hazards", tag: "Live",
    description: "River levels map: live river gauges in the United States, Germany, Poland, Canada and England, colored by flood stage, with a 48-hour graph for each.",
    layers: ["rivers"], extras: ["glofas", "uk-floods", "alerts", "eu-gauges"], view: { center: [-30, 46], zoom: 2.3 },
    keywords: "river gauge stage flood level water height discharge streamflow usgs nws pegel flooding creek levels near me map flow" },
  { slug: "drought-map", title: "Drought Map: Global Drought Monitor", seoTitle: "Drought Map: Global Drought Monitor | Earthdar", menu: "Drought", cat: "hazards", tag: "10 Days",
    description: "World drought map, updated every 10 days: soil moisture, crop risk, rainfall and vegetation against normal, from the Copernicus Global Drought Observatory.",
    layers: ["drought-world"], extras: ["rain", "heat", "floodmap", "aquifers"], view: { center: [15, 20], zoom: 1.9 },
    keywords: "drought map world global drought monitor current dry dryness soil moisture rainfall deficit spi vegetation crops water shortage africa europe asia australia south america copernicus gdo" },
  { slug: "us-drought-monitor", title: "US Drought Monitor Map", seoTitle: "US Drought Map: Weekly Drought Monitor | Earthdar", menu: "US Drought", cat: "hazards", tag: "Weekly",
    description: "US drought map: the weekly US Drought Monitor, from abnormally dry to exceptional drought across the United States, from NDMC, USDA and NOAA.",
    layers: ["drought"], extras: ["alerts", "rain", "heat", "firewx"], view: { center: [-98, 39], zoom: 3.4 },
    keywords: "dry dryness water shortage usdm ndmc usda farm crops exceptional extreme severe moderate us drought map monitor current" },
  { slug: "tsunami-alerts", title: "Tsunami Alerts and DART Buoys Map", seoTitle: "Tsunami Warning Map: Live Alerts and Buoys | Earthdar", menu: "Tsunami", cat: "hazards", tag: "Live",
    description: "Tsunami warning map: current bulletins from the Pacific and National Tsunami Warning Centers, DART buoys and every damaging tsunami of the last 30 years.",
    layers: ["tsunami"], extras: ["quakes", "events"], view: { center: [-170, 20], zoom: 1.9 },
    keywords: "tsunami warning watch advisory ptwc ntwc dart buoy wave earthquake ocean ncei noaa map live alert today" },
  { slug: "weather-warnings", title: "Weather Warnings Worldwide", seoTitle: "World Weather Warnings Map: Official Alerts | Earthdar", menu: "World Warnings", cat: "hazards", tag: "Live",
    description: "World weather warnings map: official warnings from more than 100 national weather services, live, for storms, floods, heat, wind and snow, by severity.",
    layers: ["warnings"], extras: ["alerts", "ca-alerts", "uk-warnings", "ie-warnings", "nz-alerts", "in-alerts", "af-alerts", "gdacs"], view: { center: [15, 30], zoom: 1.9 },
    keywords: "weather warnings alerts world global official national weather service severe storm flood heat wind snow cap meteoalarm wmo today worldwide map" },
  { slug: "europe-weather-warnings", title: "Europe Weather Warnings", seoTitle: "Europe Weather Warnings Map: MeteoAlarm | Earthdar", menu: "Europe Warnings", cat: "hazards", tag: "Live",
    description: "Europe weather warnings map: live MeteoAlarm warnings for 39 European countries from the national weather services, in yellow, orange and red.",
    layers: ["warnings"], extras: ["uk-warnings", "ie-warnings", "uk-floods", "gdacs", "eu-satellite", "eu-lightning", "eu-avalanche"], view: { center: [14, 50], zoom: 3.6 },
    keywords: "europe meteoalarm yellow orange red warning germany france spain italy uk poland sweden norway greece wind storm snow heat eumetnet dwd weather warnings today map" },
  { slug: "lightning-map", title: "Live Lightning Map", seoTitle: "Live Lightning Map: Strikes in the Last Hour | Earthdar", menu: "Lightning", cat: "hazards", tag: "Live",
    description: "Live lightning map: every flash seen by the GOES satellites over the Americas and the Pacific in the last hour, plus Canada and Germany strike density.",
    layers: ["lightning"], extras: ["radar", "storm-warn", "eu-lightning", "canada-lightning", "satellite"], view: { center: [-95, 38], zoom: 3.4 },
    keywords: "lightning map live lightning strikes thunderstorm map goes glm lightning near me real time" },
  { slug: "europe-lightning", title: "Europe Lightning Map", seoTitle: "Europe Lightning Map: Live Thunderstorms | Earthdar", menu: "Europe Lightning", cat: "hazards", tag: "Live",
    description: "Live lightning map of Europe and Africa from the MTG satellite: flashes in 5-minute pictures for the last hour.",
    layers: ["eu-lightning"], extras: ["eu-satellite", "warnings"], view: { center: [12, 46], zoom: 3.6 },
    keywords: "europe lightning thunderstorm strikes live map mtg uk germany france italy spain" },
  { slug: "avalanche-danger", title: "Avalanche Danger Map", seoTitle: "Avalanche Danger Map: Europe Bulletins Today | Earthdar", menu: "Avalanche", cat: "hazards", tag: "Daily",
    description: "Avalanche danger map of Europe: today's danger level 1 to 5 by region in the Alps, Pyrenees, Scotland, Norway and more, with a 2-week date control.",
    layers: ["eu-avalanche"], extras: ["snow", "wind", "eu-satellite"], view: { center: [10, 46.5], zoom: 5 },
    keywords: "avalanche danger level bulletin alps switzerland austria france italy norway scotland eaws slf ski backcountry" },
  { slug: "europe-gauges", title: "Europe River, Rain, Tide and Wave Gauges", seoTitle: "UK and Europe Gauges: River, Rain, Tide, Wave | Earthdar", menu: "Europe Gauges", cat: "hazards", tag: "Live",
    description: "Live gauges for France, England and Ireland: river levels, rainfall, tide levels and wave buoys, with a filter for how fresh the reading is.",
    layers: ["eu-gauges"], extras: ["uk-floods", "rivers", "warnings"], view: { center: [-2, 49], zoom: 4.2 },
    keywords: "uk europe river level rain gauge tide gauge wave buoy france england ireland environment agency hub eau live map" },
  { slug: "africa-weather-warnings", title: "Africa Weather Warnings", seoTitle: "Africa Weather Warnings Map: Official Alerts | Earthdar", menu: "Africa Warnings", cat: "hazards", tag: "Live",
    description: "Africa weather warnings map: official warnings and advisories from national weather services, including Kenya, Tanzania, Ghana, Nigeria and Morocco.",
    layers: ["warnings"], extras: ["af-alerts", "glofas", "af-fires", "gdacs"], view: { center: [20, 3], zoom: 3.1 },
    keywords: "africa kenya tanzania ghana nigeria algeria mozambique zambia madagascar heavy rain flood drought advisory cap south weather warnings alerts" },
  { slug: "asia-weather-warnings", title: "Asia Weather Warnings", seoTitle: "Asia Weather Warnings Map: Typhoon and Alerts | Earthdar", menu: "Asia Warnings", cat: "hazards", tag: "Live",
    description: "Asia weather warnings map: official warnings from weather services in India, Indonesia, South Korea, Thailand, Saudi Arabia, Kazakhstan and Russia.",
    layers: ["warnings"], extras: ["in-alerts", "storms", "gdacs", "glofas", "jma-warnings"], view: { center: [90, 32], zoom: 2.9 },
    keywords: "asia india indonesia korea thailand saudi arabia kazakhstan russia japan typhoon monsoon heat dust storm warnings weather warning map alerts" },
  { slug: "latin-america-weather-warnings", title: "Latin America Weather Warnings", seoTitle: "Latin America Weather Warnings Map | Earthdar", menu: "Latin America", cat: "hazards", tag: "Live",
    description: "Latin America weather warnings map: official warnings for Argentina, Chile, Colombia, Ecuador, Paraguay, Uruguay, Central America and the Caribbean.",
    layers: ["warnings"], extras: ["storms", "gdacs", "glofas"], view: { center: [-68, -8], zoom: 2.9 },
    keywords: "latin america south america argentina chile colombia ecuador paraguay uruguay caribbean central america trinidad dominican alerta weather warnings alerts" },
  { slug: "oceania-weather-warnings", title: "Oceania Weather Warnings", seoTitle: "Oceania and Pacific Weather Warnings Map | Earthdar", menu: "Oceania Warnings", cat: "hazards", tag: "Live",
    description: "Pacific weather warnings map: warnings for New Zealand and the Pacific islands, with Australian bushfire warnings and tropical cyclone tracks.",
    layers: ["warnings"], extras: ["nz-alerts", "au-fires", "storms", "gdacs", "au-hotspots"], view: { center: [160, -20], zoom: 3.0 },
    keywords: "oceania pacific new zealand fiji vanuatu solomon islands samoa tonga cyclone metservice warnings weather tracker watch" },
  { slug: "north-america-weather-warnings", title: "North America Weather Warnings", seoTitle: "North America Weather Warnings: US and Canada | Earthdar", menu: "North America", cat: "hazards", tag: "Live",
    description: "North America weather warnings map: warnings from the National Weather Service and Environment Canada, with Mexico and the Caribbean.",
    layers: ["warnings"], extras: ["alerts", "ca-alerts", "storms", "hdradar"], view: { center: [-98, 44], zoom: 3.2 },
    keywords: "north america usa united states canada nws eccc tornado blizzard winter storm hurricane warnings watches advisories weather warning map alert" },

  // ================= Space
  { slug: "satellites", title: "Live Satellite Tracker", seoTitle: "Satellite Tracker: Live Satellite Map and ISS | Earthdar", menu: "Satellites", cat: "space", tag: "Live",
    description: "Live satellite tracker map: the ISS, Starlink, GPS and thousands of other satellites from CelesTrak data, with the orbit of any satellite you click.",
    layers: ["satellites"], extras: [], view: { center: [0, 20], zoom: 1.9 },
    keywords: "starlink gps orbit tle celestrak tiangong satellite tracker satellite tracker live map live satellite map starlink map satellite map real time satellite live" },
  { slug: "iss-tracker", title: "ISS Tracker: Where Is the ISS?", seoTitle: "ISS Tracker: Where Is the ISS Right Now? Live Map | Earthdar", menu: "ISS Tracker", cat: "space", tag: "Live",
    description: "Where is the ISS right now? Live ISS tracker map of the International Space Station's position and its path for the next 110 minutes, from CelesTrak data.",
    layers: ["satellites"], extras: ["daynight"], view: { center: [0, 20], zoom: 1.9 }, params: { satellites: { group: "stations" } },
    keywords: "international space station iss tiangong orbit overhead where is the right now iss tracker live iss live map iss live location space station live map iss location" },
  // `tool: "passes" | "train"`: built by src/sat-pages.js (templates/passes.html, public/js/sat-engine.js + sat-view.js); the 100+ city pages /satellite-passes/<city> are made there too
  { slug: "satellite-passes", title: "ISS and Starlink Passes Tonight", seoTitle: "ISS Pass Tonight: Visible ISS and Starlink Passes | Earthdar", menu: "Sat Passes", cat: "space", tag: "Live", tool: "passes",
    description: "ISS pass tonight and visible Tiangong, Hubble and Starlink passes for your place or 100 cities: time, direction, height and brightness for 10 nights.",
    layers: [], extras: [], view: { center: [0, 0], zoom: 0 },
    keywords: "iss pass tonight visible overhead starlink tiangong hubble satellite flyover sighting spot the station when can i see the space station near me iss flyby tonight iss passover tonight is the space station passing tonight" },
  { slug: "starlink-train", title: "What's That Line of Lights in the Sky?", seoTitle: "Starlink Train Tonight: Line of Lights in the Sky | Earthdar", menu: "Starlink Train", cat: "space", tag: "Live", tool: "train",
    description: "Starlink train tonight: a line of lights moving across the sky is usually new Starlink satellites. See which launch is visible from your place, and when.",
    layers: [], extras: [], view: { center: [0, 0], zoom: 0 },
    keywords: "starlink train line of lights in the sky string of lights satellites tonight ufo lights moving in a line spacex launch visible starlink train tonight near me what is the line of lights in the sky" },
  { slug: "aurora", title: "Aurora Forecast Map", seoTitle: "Aurora Forecast Map: Northern Lights Tonight | Earthdar", menu: "Aurora", cat: "space", tag: "Forecast",
    description: "Aurora forecast and northern lights map: the aurora oval for the next 30 to 90 minutes from NOAA, the current Kp index, and the southern lights too.",
    layers: ["aurora"], extras: ["daynight", "cloudcover"], view: { center: [-30, 66], zoom: 2.3 },
    keywords: "northern lights southern kp index borealis australis swpc aurora forecast tonight northern lights forecast aurora map northern lights map aurora tonight kp index today aurora borealis forecast" },
  { slug: "day-night", title: "Day and Night Map", seoTitle: "Day and Night Map: Live World Daylight Map | Earthdar", menu: "Day & Night", cat: "space", tag: "Live",
    description: "Live day and night map of the world: where it is day and night on Earth right now, with the position of the Sun and the twilight line (terminator).",
    layers: ["daynight"], extras: ["nightlights", "truecolor"], view: { center: [20, 15], zoom: 1.9 }, view: { center: [100, 20], zoom: 1.9 },
    keywords: "terminator sunrise sunset sun position daylight day night map world day and night map live world day night map live earth day night map" },
  { slug: "stargazing", title: "Stargazing Forecast Map", seoTitle: "Stargazing Forecast Map: Clear Sky Tonight | Earthdar", menu: "Stargazing", cat: "space", tag: "Forecast",
    description: "Stargazing forecast map: where the sky is clear tonight, with cloud cover, moisture, the Moon and darkness combined in one score for every place.",
    layers: ["stargaze"], extras: ["daynight", "cloudcover", "nightlights"], view: { center: [-40, 30], zoom: 1.9 },
    keywords: "stars astronomy dark sky clear night moon milky way stargazing forecast stargazing tonight clear sky tonight clear sky map tonight stargazing forecast tonight" },
  { slug: "rocket-launches", title: "Rocket Launch Schedule Map", menu: "Launches", cat: "space", tag: "Live",
    description: "Rocket launch schedule on a map: next SpaceX, NASA, Rocket Lab and other launches with a live countdown, pad, rocket and mission, from Launch Library 2.",
    layers: ["launches"], extras: ["satellites", "daynight"], view: { center: [-60, 25], zoom: 2.4 },
    keywords: "spacex falcon starship nasa rocket lab ariane long march cape canaveral vandenberg kourou countdown launch pad rocket launch schedule next rocket launch rocket launches today spacex launch schedule",
    seoTitle: "Rocket Launch Schedule: Next Launches on a Map | Earthdar" },
  { slug: "sunrise-sunset-moon", title: "Sunrise, Sunset and Moon Times for Any Place", menu: "Sun & Moon", cat: "space", tag: "Click",
    description: "Sunrise and sunset map: click anywhere on Earth for sunrise, sunset, golden hour, twilight, moonrise, moonset and the moon phase on any day.",
    layers: ["sunmoon"], extras: ["stargaze", "daynight"], view: { center: [10, 30], zoom: 2.0 },
    keywords: "golden hour dawn dusk twilight moon phase full moon new moon daylight hours photography sunrise sunset map golden hour calculator sunrise sunset times moon tonight",
    seoTitle: "Sunrise Sunset Map: Golden Hour and Moon Times | Earthdar" },
  // `tool`: not a map but a page of its own, built by src/sky-pages.js (templates/sky.html, public/css/sky.css, public/js/sky/<tool>.js); no layers, so `ads` comes out true
  { slug: "moon-phase", title: "Moon Phase Today", seoTitle: "Moon Phase Today: Next Full Moon and Calendar | Earthdar", menu: "Moon Phase", cat: "space", tag: "Live", tool: "moon",
    description: "Today's moon phase, illumination and age, the next full and new moon, a phase calendar for any month, and moonrise and moonset for your place.",
    layers: [], extras: [], view: { center: [0, 0], zoom: 0 },
    keywords: "lunar phase full moon new moon calendar tonight illumination age waxing waning crescent gibbous quarter moonrise moonset moon phase today moon tonight moon phase calendar next full moon moon phases 2026 2027" },
  { slug: "solar-system", title: "Solar System Live", seoTitle: "Solar System Live Map: Planet Positions Today | Earthdar", menu: "Solar System", cat: "space", tag: "Live", tool: "orrery",
    description: "Live solar system map: the Sun and the eight planets at their real positions today, with the Moon, any date, and what rises and sets for your place.",
    layers: [], extras: [], view: { center: [0, 0], zoom: 0 },
    keywords: "orrery planets mercury venus earth mars jupiter saturn uranus neptune sun orbits positions where are the planets tonight alignment solar system live solar system map planet positions today where are the planets right now" },
  { slug: "star-map", title: "Star Map Live", seoTitle: "Star Map Live: Night Sky and Planets Tonight | Earthdar", menu: "Star Map", cat: "space", tag: "Live", tool: "stars",
    description: "Live star map and sky map of the night sky above you: stars, constellations, planets and the Moon for your place, any date and time, with compass.",
    layers: [], extras: [], view: { center: [0, 0], zoom: 0 },
    keywords: "sky chart planetarium constellations night sky tonight what is overhead visible planets orion big dipper milky way stargazing stars above me star map live sky map tonight planets visible tonight night sky tonight from my location constellation map tonight" },
  { slug: "solar-eclipses", title: "Solar Eclipse Paths Map", menu: "Eclipses", cat: "space", tag: "Static",
    description: "Solar eclipse map: the path of totality of the next total and annular eclipses, with duration and width, and what you would see from any place you click.",
    layers: ["eclipses"], extras: ["sunmoon", "daynight"], view: { center: [0, 25], zoom: 1.9 },
    keywords: "eclipse totality annular umbra 2027 2028 2030 2034 path of totality espenak nasa solar eclipse map next solar eclipse solar eclipse path eclipse map",
    seoTitle: "Solar Eclipse Map: Next Eclipse Paths of Totality | Earthdar" },
  { slug: "meteor-showers", title: "Meteor Shower Calendar and Map", menu: "Meteors", cat: "space", tag: "Calendar",
    description: "Meteor shower calendar: the next showers with peak night, hourly rate and moon, and the latitudes where the radiant climbs high, from Perseids to Geminids.",
    layers: ["meteors"], extras: ["stargaze", "cloudcover", "daynight"], view: { center: [10, 30], zoom: 1.9 },
    keywords: "perseids geminids leonids lyrids orionids quadrantids shooting stars radiant zhr imo meteor shower calendar meteor shower tonight next meteor shower",
    seoTitle: "Meteor Shower Calendar: Next Peaks and Map | Earthdar" },

  // ================= Ocean
  { slug: "sea-temperature", title: "Sea Temperature Map", seoTitle: "Sea Surface Temperature Map: Live Ocean Temp | Earthdar", menu: "Sea Temperature", cat: "ocean", tag: "Daily",
    description: "Sea surface temperature map: daily ocean temperature of every sea at 1 km, with an anomaly view of warm and cold water against normal.",
    layers: ["sst"], extras: ["storms", "mheatwave", "coralheat", "buoys"], view: { center: [-40, 15], zoom: 1.9 },
    keywords: "ocean water temperature el nino anomaly ghrsst mur marine heatwave sea surface map today live" },
  { slug: "waves", title: "Live Ocean Wave Height Map", seoTitle: "Wave Height Map: Live Ocean Wave Forecast | Earthdar", menu: "Waves", cat: "ocean", tag: "Forecast",
    description: "Ocean wave height map: wave height, period and direction for every sea from the NOAA WaveWatch III model, with a 3-day wave forecast timeline.",
    layers: ["waves"], extras: ["swell", "waveperiod", "buoys", "wind", "storms"], view: { center: [-40, 30], zoom: 1.9 },
    keywords: "sea state significant wave height swell ocean noaa wavewatch gfs-wave surf marine forecast map" },
  { slug: "swell", title: "Swell Forecast Map", seoTitle: "Swell Map: Swell Forecast Height and Period | Earthdar", menu: "Swell", cat: "ocean", tag: "Forecast",
    description: "Swell forecast map: swell height, period and direction for the three main swell trains and the local wind waves, from the NOAA WaveWatch III model.",
    layers: ["swell"], extras: ["waves", "waveperiod", "surf", "wind"], view: { center: [-140, 30], zoom: 1.9 },
    keywords: "ground swell primary secondary tertiary wind waves period direction surf forecast map height" },
  { slug: "surf", title: "Surf Spots and Surf Forecast", seoTitle: "Surf Forecast Map: Surf Spots and Conditions | Earthdar", menu: "Surf", cat: "ocean", tag: "Click",
    description: "Surf forecast map of surf spots from OpenStreetMap: click a spot for swell, wind and tide from the NOAA models, with a simple 1 to 5 score.",
    layers: ["waves", "surf"], extras: ["swell", "waveperiod", "tides", "buoys", "wind"], view: { center: [-100, 25], zoom: 2.4 },
    keywords: "surfing surf report waves beach break reef point swell tide wind offshore onshore surfer forecast map spots near me" },
  { slug: "tides", title: "Tide Times and Tide Stations", seoTitle: "Tide Times and Tide Chart: Tide Station Map | Earthdar", menu: "Tides", cat: "ocean", tag: "Click",
    description: "Tide times and tide charts: heights and a two-day tide curve for thousands of NOAA stations in the US and territories, with Canadian stations.",
    layers: ["tides"], extras: ["ca-tides", "world-tides", "waves", "surf", "buoys", "eu-gauges"], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "high tide low tide tide table tide chart noaa co-ops chs canada coast harbor port times near me today map" },
  { slug: "countries-map", title: "Countries of the World Map", seoTitle: "Countries of the World Map: Click a Country | Earthdar", menu: "Countries", cat: "earth", tag: "Static",
    description: "World map of every country: click one for its capital, population, area, continent and region. Hover to highlight, filter by continent.",
    layers: ["countries"], extras: ["timezones", "plates"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "countries of the world map world map with countries political map capitals population area list of countries map" },
  { slug: "europe-countries-map", title: "Europe Countries Map", seoTitle: "Europe Countries Map: Capitals and Population | Earthdar", menu: "Europe", cat: "earth", tag: "Static",
    description: "Map of the countries of Europe: click a country for its capital, population, area and region. Hover to highlight; zoom in for small states.",
    layers: ["countries"], extras: ["timezones"], view: { center: [15, 52], zoom: 3.4 }, proj: "flat", params: { countries: { continent: "Europe" } },
    keywords: "europe map countries european countries and capitals map of europe political map eu countries" },
  { slug: "africa-countries-map", title: "Africa Countries Map", seoTitle: "Africa Countries Map: Capitals and Population | Earthdar", menu: "Africa", cat: "earth", tag: "Static",
    description: "Map of the countries of Africa: click a country for its capital, population, area and region. Hover to highlight; zoom in for small countries.",
    layers: ["countries"], extras: ["timezones"], view: { center: [20, 2], zoom: 2.8 }, proj: "flat", params: { countries: { continent: "Africa" } },
    keywords: "africa map countries african countries and capitals map of africa political map" },
  { slug: "asia-countries-map", title: "Asia Countries Map", seoTitle: "Asia Countries Map: Capitals and Population | Earthdar", menu: "Asia", cat: "earth", tag: "Static",
    description: "Map of the countries of Asia: click a country for its capital, population, area and region. Hover to highlight; zoom in for small states.",
    layers: ["countries"], extras: ["timezones"], view: { center: [95, 35], zoom: 2.6 }, proj: "flat", params: { countries: { continent: "Asia" } },
    keywords: "asia map countries asian countries and capitals map of asia political map" },
  { slug: "south-america-countries-map", title: "South America Countries Map", seoTitle: "South America Countries Map: Capitals | Earthdar", menu: "South America", cat: "earth", tag: "Static",
    description: "Map of the countries of South America: click a country for its capital, population, area and region. Hover to highlight a country.",
    layers: ["countries"], extras: ["timezones"], view: { center: [-60, -16], zoom: 2.9 }, proj: "flat", params: { countries: { continent: "South America" } },
    keywords: "south america map countries south american countries and capitals map of south america political map" },
  { slug: "north-america-countries-map", title: "North America Countries Map", seoTitle: "North America Countries Map: Capitals | Earthdar", menu: "North America", cat: "earth", tag: "Static",
    description: "Map of the countries of North America, Central America and the Caribbean: click one for its capital, population, area and region.",
    layers: ["countries"], extras: ["timezones"], view: { center: [-95, 42], zoom: 2.5 }, proj: "flat", params: { countries: { continent: "North America" } },
    keywords: "north america map countries central america caribbean countries and capitals map of north america political map" },
  { slug: "oceania-countries-map", title: "Oceania Countries Map", seoTitle: "Oceania Countries Map: Capitals and Islands | Earthdar", menu: "Oceania", cat: "earth", tag: "Static",
    description: "Map of the countries of Oceania: Australia, New Zealand and the Pacific islands. Click one for its capital, population, area and region.",
    layers: ["countries"], extras: ["timezones"], view: { center: [155, -18], zoom: 2.6 }, proj: "flat", params: { countries: { continent: "Oceania" } },
    keywords: "oceania map countries pacific islands australia new zealand fiji papua new guinea countries and capitals map of oceania" },
  { slug: "continents-and-oceans", title: "Continents and Oceans Map", seoTitle: "Continents and Oceans Map of the World | Earthdar", menu: "Continents", cat: "earth", tag: "Static",
    description: "World map of the seven continents and five oceans: click a continent or ocean for its area and facts, such as the highest point.",
    layers: ["continents"], extras: ["plates"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "seven continents five oceans map world continents map oceans of the world pacific atlantic indian southern arctic" },
  { slug: "us-states-and-capitals", title: "US States and Capitals Map", seoTitle: "US States and Capitals Map: All 50 States | Earthdar", menu: "US States", cat: "earth", tag: "Static",
    description: "Map of the 50 US states and Washington, DC with their capitals: click a state for its capital, abbreviation, population, area and statehood year.",
    layers: ["us-states"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "us states and capitals map 50 states united states map state capitals list statehood year population by state" },
  { slug: "india-states-map", title: "India States and Union Territories Map", seoTitle: "India States Map: States, Capitals, Territories | Earthdar", menu: "India States", cat: "earth", tag: "Static",
    description: "Map of India's states and union territories with their capitals: click one for its capital, type and area. Borders as drawn by Natural Earth.",
    layers: ["india-states"], extras: [], view: { center: [80, 22], zoom: 4.2 },
    keywords: "india map states and capitals india states and union territories list of indian states map of india political map" },
  { slug: "latitude-longitude-finder", title: "Latitude and Longitude Finder", seoTitle: "Latitude and Longitude Finder: Click the Map | Earthdar", menu: "Lat Lng Finder", cat: "earth", tag: "Tool",
    description: "Find the latitude and longitude of any place: click the map or search, and copy the coordinates in decimal degrees or degrees, minutes, seconds. Free.",
    layers: ["latlng"], extras: [], view: { center: [-30, 25], zoom: 1.6 },
    keywords: "latitude longitude finder coordinates lat long finder gps coordinates map click map coordinates decimal degrees dms degrees minutes seconds find my latitude and longitude" },
  { slug: "distance-between-cities", title: "Distance Between Cities", seoTitle: "Distance Between Cities: Miles, km, Flight Time | Earthdar", menu: "City Distance", cat: "earth", tag: "Tool",
    description: "Distance between any two cities as the crow flies, in miles and kilometers, with the great-circle line on the map, bearing and an approximate flight time.",
    layers: ["distance"], extras: [], view: { center: [-30, 30], zoom: 1.6 },
    keywords: "distance between cities distance calculator great circle distance as the crow flies miles kilometers flight time how far is it from city to city bearing" },
  { slug: "antipodes-map", title: "Antipodes Map", seoTitle: "Antipodes Map: Opposite Side of the Earth | Earthdar", menu: "Antipodes", cat: "earth", tag: "Tool",
    description: "Click anywhere to find the antipode, the point exactly opposite on the Earth, with both coordinates and whether each one is land or ocean. Free.",
    layers: ["antipodes"], extras: [], view: { center: [0, 20], zoom: 1.4 },
    keywords: "antipodes map antipode finder opposite side of the earth directly opposite point dig a hole through the earth where would i end up antipodal point" },
  { slug: "true-size-of-countries", title: "True Size of Countries", seoTitle: "True Size of Countries: Compare on the Map | Earthdar", menu: "True Size", cat: "earth", tag: "Tool",
    description: "Drag any country across the map to see its true size next to other places. Mercator makes Greenland and Russia look huge; this shows the real shapes.",
    layers: ["truesize"], extras: [], view: { center: [10, 25], zoom: 1.5 },
    keywords: "true size of countries real size map mercator projection distortion country size comparison how big is greenland compared to africa thetruesize" },
  { slug: "us-presidential-election-results-map", title: "US Presidential Election Results Map", seoTitle: "US Presidential Election Results Map by State 2008-2024", menu: "US Elections", cat: "earth", tag: "Static",
    description: "Map of US presidential election results by state for 2008, 2012, 2016, 2020 and 2024: winner, margin, votes and electoral votes. Click a state for details.",
    layers: ["us-elections"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "us presidential election results map election results by state electoral college map 2024 election map 2020 election map red states blue states electoral votes by state" },
  { slug: "flight-path-map", title: "Flight Path: Great Circle Map", seoTitle: "Flight Path Map: Great Circle Route Calculator | Earthdar", menu: "Flight Path", cat: "earth", tag: "Tool",
    description: "Draw the great-circle route between two airports with distance in miles, km and nautical miles, approximate flight time, bearings and highest latitude.",
    layers: ["flight-path"], extras: [], view: { center: [-30, 35], zoom: 1.6 },
    keywords: "flight path map great circle map great circle calculator flight distance calculator airport to airport distance flight time calculator shortest flight route great circle route multi city route" },
  { slug: "flight-duration-map", title: "Flight Duration Map", seoTitle: "Flight Duration Map: How Far Can You Fly? | Earthdar", menu: "Flight Duration", cat: "earth", tag: "Tool",
    description: "Pick an airport to see rings for 1, 2, 4, 6, 8 and 10 hours of flying, with the major airports inside each band and the distance and time to each.",
    layers: ["flight-duration"], extras: [], view: { center: [-30, 35], zoom: 1.6 },
    keywords: "flight duration map flight time map how far can i fly in 4 hours flight time from airport nonstop flight range map flight time rings airports within hours of flying" },
  { slug: "congressional-district-map", title: "Congressional District Map", seoTitle: "Congressional District Map: 119th Congress by Party", menu: "Congress Districts", cat: "earth", tag: "Static",
    description: "Map of the 435 US House districts of the 119th Congress colored by party. Click a district for its member, party and senators, or find a state or member.",
    layers: ["congress-districts"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "congressional district map us house districts map 119th congress districts who is my representative congressional districts by state house of representatives map by party" },
  { slug: "zip-code-map", title: "ZIP Code Map", seoTitle: "ZIP Code Map: Find a ZIP Code, City, County and Population", menu: "ZIP Codes", cat: "earth", tag: "Static",
    description: "Find any US ZIP code on a map: its city, county, state and population from the Census, or search a city to list its ZIP codes. One dot for every ZIP area.",
    layers: ["zip-codes"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "zip code map zip code lookup zip code finder zip codes by city zip code population what county is my zip code in find zip code zcta map" },
  { slug: "area-code-map", title: "Area Code Map", seoTitle: "Area Code Map: Find a US Area Code by Code or State", menu: "Area Codes", cat: "earth", tag: "Static",
    description: "Map of US telephone area codes: dots colored by code, find a code or list the codes of a state, and switch on time zones to see where they meet.",
    layers: ["area-codes"], extras: ["timezones"], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "area code map usa area code lookup area codes by state what state is area code area code time zone map us area codes list overlay area codes" },
  { slug: "power-plants-map", title: "Power Plants Map", seoTitle: "Power Plants Map: Every Plant by Fuel and Size | Earthdar", menu: "Power Plants", cat: "earth", tag: "Static",
    description: "Map of about 39,000 power plants worldwide, colored by fuel and sized by capacity. Filter coal, gas, hydro, nuclear, wind or solar; click one for details.",
    layers: ["power-plants"], extras: [], view: { center: [10, 30], zoom: 1.8 },
    keywords: "power plants map power plants near me power plant locations map power plants in the us power plant map by fuel coal power plants map natural gas power plants map hydroelectric dams map electricity generation map" },
  { slug: "nuclear-power-plants-map", title: "Nuclear Power Plants Map", seoTitle: "Nuclear Power Plants Map: Operating and Closed | Earthdar", menu: "Nuclear Plants", cat: "earth", tag: "Static",
    description: "Map of the world's nuclear power plants: operating, under construction and shut down, with capacity, owner and year. Click a plant for details.",
    layers: ["nuclear-plants"], extras: [], view: { center: [10, 30], zoom: 1.8 },
    keywords: "nuclear power plants map nuclear plants near me nuclear reactors map nuclear power plants in the us nuclear power plants in the world list of nuclear power plants shut down nuclear plants" },
  { slug: "wind-farms-map", title: "Wind Farms Map", seoTitle: "Wind Farms Map: US and World by Capacity | Earthdar", menu: "Wind Farms", cat: "earth", tag: "Static",
    description: "Map of wind farms: every US project from the USGS database plus wind farms worldwide, sized by megawatts. Click one for its owner and turbines.",
    layers: ["wind-farms"], extras: [], view: { center: [-30, 42], zoom: 2.2 }, proj: "flat",
    keywords: "wind farms map wind farms near me wind turbines map us wind turbine map offshore wind farms map wind farms uk map wind farms europe map wind farm locations" },
  { slug: "solar-farms-map", title: "Solar Farms Map", seoTitle: "Solar Farms Map: US and World by Capacity | Earthdar", menu: "Solar Farms", cat: "earth", tag: "Static",
    description: "Map of solar farms: every large US solar facility from the USGS database plus solar farms worldwide, sized by megawatts. Click one for its owner.",
    layers: ["solar-farms"], extras: [], view: { center: [10, 30], zoom: 1.8 }, proj: "flat",
    keywords: "solar farms map solar farms near me solar power plants map us solar farm map solar farms australia map solar farms uk map large scale solar map solar farm locations" },
  { slug: "us-14ers-map", title: "US 14ers Map", seoTitle: "US 14ers Map: Colorado's 58 Fourteeners | Earthdar", menu: "14ers", cat: "earth", tag: "Static",
    description: "Map of the 58 Colorado fourteeners and every other US peak over 14,000 feet: elevation, range, and a checklist saved in your browser.",
    layers: ["fourteeners"], extras: [], view: { center: [-106.1, 38.9], zoom: 6.4 },
    keywords: "14ers map colorado fourteeners list 58 fourteeners colorado 14ers checklist highest peaks in the us 14000 foot peaks map fourteeners climbed tracker" },
  { slug: "highest-points-by-state-map", title: "Highest Points by State Map", seoTitle: "Highest Points by State: All 50 State High Points | Earthdar", menu: "Highest Points", cat: "earth", tag: "Static",
    description: "Map of the highest point in each of the 50 US states with its elevation in feet and meters: click one for details, mark the ones you have visited.",
    layers: ["high-points"], extras: [], view: { center: [-108, 40], zoom: 2.9 },
    keywords: "highest point in each state map state high points list highpointing highest points by state elevation highest point in every state map high point checklist" },
  { slug: "stadiums-map", title: "Stadiums Map", seoTitle: "Stadiums Map: NFL, MLB, NBA, NHL, MLS, College | Earthdar", menu: "Stadiums", cat: "earth", tag: "Static",
    description: "Map of the home stadiums and arenas of NFL, MLB, NBA, NHL, MLS and FBS college teams: filter by league, find a team, click for venue and capacity.",
    layers: ["stadiums"], extras: [], view: { center: [-96, 39], zoom: 3.4 },
    keywords: "nfl stadiums map mlb ballparks map nba arenas map nhl arenas map college football stadiums map stadium capacity list mls stadiums map where does my team play" },
  { slug: "ski-resorts-map", title: "Ski Resorts Map", seoTitle: "Ski Resorts Map: Ski Areas of the World | Earthdar", menu: "Ski Resorts", cat: "earth", tag: "Static",
    description: "Map of the ski areas of the world with their lift counts: filter by size, find a resort by name and country, click for its website.",
    layers: ["ski-resorts"], extras: [], view: { center: [-30, 45], zoom: 1.9 },
    keywords: "ski resorts map ski areas map ski resort locations world ski resorts list ski resorts by country ski resorts near me biggest ski resorts number of lifts" },
  { slug: "hot-springs-map", title: "Hot Springs Map", seoTitle: "Hot Springs Map: US Thermal Springs | Earthdar", menu: "Hot Springs", cat: "earth", tag: "Static",
    description: "Map of 1,656 thermal springs in the western US, Alaska and Hawaii with their temperatures: filter hot or warm, find a spring by name or state.",
    layers: ["hot-springs"], extras: [], view: { center: [-115, 42], zoom: 3.4 },
    keywords: "hot springs map us hot springs near me natural hot springs map thermal springs map hot springs by state hot springs list geothermal springs map" },
  { slug: "tornado-history-map", title: "Tornado History Map", seoTitle: "Tornado History Map: Every US Tornado Since 1950 | Earthdar", menu: "Tornado History", cat: "earth", tag: "Static",
    description: "Map of every US tornado since 1950: filter by decade and EF rating, zoom in for the tracks, click one for its date, length, deaths and injuries.",
    layers: ["tornado-history"], extras: [], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "tornado history map tornado map by state tornado history by year tornado tracks map tornado map since 1950 ef5 tornadoes map deadliest tornadoes historical tornado map tornado alley map" },
  { slug: "storm-reports-map", title: "Storm Reports Map", seoTitle: "Storm Reports Map: 2025 Tornado, Hail and Wind | Earthdar", menu: "Storm Reports", cat: "earth", tag: "Static",
    description: "Map of the 2025 tornado, hail and wind storm reports in the US: filter by type and month, click a report for its size or speed, time and casualties.",
    layers: ["storm-reports"], extras: [], view: { center: [-96, 38], zoom: 3.6 },
    keywords: "storm reports map storm reports 2025 spc storm reports tornado reports hail reports wind reports map severe weather reports map hail size reports map past storm reports" },
  { slug: "measles-cases-by-state", title: "Measles Cases by State", seoTitle: "Measles Cases by State: 2026 Map and Counts", menu: "Measles", cat: "earth", tag: "Static",
    description: "Map of confirmed measles cases in every US state from the CDC, for 2026, 2025 and 2024. Click a state for its cases and rank, or sort the list.",
    layers: ["measles-map"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "measles map measles outbreak map measles cases by state measles map usa 2026 measles cases today cdc measles cases states with measles" },
  { slug: "flu-activity-by-state", title: "Flu Activity by State", seoTitle: "Flu Activity Map by State: Weekly Levels", menu: "Flu Activity", cat: "earth", tag: "Static",
    description: "Map of flu activity in every US state from CDC data, weekly: influenza A in wastewater and respiratory illness in ER visits, very low to very high.",
    layers: ["flu-activity"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "flu map flu map today flu activity by state flu map usa flu levels by state influenza activity map respiratory illness activity map flu in wastewater" },
  { slug: "wastewater-virus-levels-by-state", title: "Wastewater Virus Levels by State", seoTitle: "Wastewater Virus Map: COVID, Flu and RSV by State", menu: "Wastewater", cat: "earth", tag: "Static",
    description: "Map of COVID-19, flu and RSV levels in wastewater for every US state, weekly from the CDC. Click a state for its level, sites and last week.",
    layers: ["wastewater-virus"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "wastewater map covid wastewater map covid levels by state wastewater surveillance map sewage covid map rsv wastewater flu wastewater cdc nwss" },
  { slug: "lyme-disease-map", title: "Lyme Disease Cases by County", seoTitle: "Lyme Disease Map by County: 2023 Cases", menu: "Lyme Disease", cat: "earth", tag: "Static",
    description: "Map of Lyme disease cases per 100,000 people in every US county from CDC public-use data for 2023. Click a county for its cases, rate and 2022 count.",
    layers: ["lyme-disease"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "lyme disease map lyme disease map by county lyme disease cases by county lyme disease states highest lyme disease incidence lyme disease map usa cdc lyme" },
  { slug: "california-reservoir-levels", title: "California Reservoir Levels Map", seoTitle: "California Reservoir Levels: Percent Full | Earthdar", menu: "Reservoir Levels", cat: "earth", tag: "Static",
    description: "Map of California's major reservoirs colored by percent of capacity: click one for storage, capacity, the average for the date and the past week's change.",
    layers: ["reservoir-levels"], extras: [], view: { center: [-120.6, 37.8], zoom: 5.2 },
    keywords: "california reservoir levels shasta lake level oroville reservoir level california reservoirs percent full california water storage map reservoir capacity cdec lake shasta water level" },
  { slug: "us-lake-levels-map", title: "US Lake Levels Map", seoTitle: "US Lake Levels Map: Water Level Gages | Earthdar", menu: "Lake Levels", cat: "earth", tag: "Static",
    description: "Map of US lakes and reservoirs with a USGS water level gage: color shows rising or falling over the past week, click one for its level in feet.",
    layers: ["lake-levels"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "lake levels map lake water levels today reservoir levels us lake level gage lake powell level lake mead level usgs lake elevation rising falling lakes water level map" },
  { slug: "sea-level-rise-map", title: "Sea Level Rise Map", seoTitle: "Sea Level Rise Map: See Flooding 0 to 6 Feet | Earthdar", menu: "Sea Level Rise", cat: "earth", tag: "Static",
    description: "See which US coastal areas flood with 0 to 6 feet of sea level rise above the highest tides: move the slider, jump to Miami, New Orleans, Norfolk and more.",
    layers: ["sea-level-rise"], extras: [], view: { center: [-84, 31], zoom: 4.2 },
    keywords: "sea level rise map sea level rise viewer flood map coastal flooding map what if sea level rises 3 feet miami sea level rise noaa sea level rise map us coastline flooding" },
  { slug: "climate-zones-map", title: "Climate Zones Map", seoTitle: "Climate Zones Map: Koppen-Geiger World Climates | Earthdar", menu: "Climate Zones", cat: "earth", tag: "Static",
    description: "World map of the 30 Koppen-Geiger climate zones, 1980 to 2016: filter by tropical, dry, temperate, cold or polar and click anywhere on land for its class.",
    layers: ["climate-zones"], extras: [], view: { center: [10, 25], zoom: 1.8 },
    keywords: "climate zones map koppen climate map koppen geiger classification world climate zones what climate zone am i in tropical dry temperate continental polar climate types map" },
  { slug: "us-national-parks-map", title: "US National Parks Map", seoTitle: "US National Parks Map: All 63 Parks and Units | Earthdar", menu: "National Parks", cat: "earth", tag: "Static",
    description: "Map of the 63 US national parks, with a switch to show every National Park System unit: click one for its state, designation and a link to its NPS page.",
    layers: ["national-parks"], extras: [], view: { center: [-98, 40], zoom: 3.2 },
    keywords: "us national parks map national parks list 63 national parks national park service units national monuments seashores historic sites map of national parks" },
  { slug: "national-parks-checklist", title: "National Parks Checklist", seoTitle: "National Parks Checklist: Track Parks Visited | Earthdar", menu: "Parks Checklist", cat: "earth", tag: "Static",
    description: "Checklist map of the 63 US national parks: mark the ones you have visited, see your count out of 63, visited parks turn green. Saved in your browser.",
    layers: ["parks-checklist"], extras: [], view: { center: [-98, 40], zoom: 3.2 },
    keywords: "national parks checklist national parks visited tracker 63 national parks list national parks passport how many national parks have i visited scratch off map" },
  { slug: "airports-of-the-world-map", title: "Airports of the World Map", seoTitle: "Airports of the World Map: Search by IATA Code | Earthdar", menu: "World Airports", cat: "earth", tag: "Static",
    description: "Map of the world's large and medium airports with scheduled service: search by IATA code or name, filter by size, continent or country, click for details.",
    layers: ["airports-world"], extras: [], view: { center: [10, 25], zoom: 1.8 },
    keywords: "airports of the world map world airports map airport codes iata icao list of airports by country airport finder largest airports" },
  { slug: "gas-prices-by-state", title: "Gas Prices by State", seoTitle: "Gas Prices by State: Weekly Map and Ranking", menu: "Gas Prices", cat: "earth", tag: "Static",
    description: "Map of regular gas prices by US state from the US Energy Information Administration, weekly: state prices where reported, region averages elsewhere.",
    layers: ["gas-prices-state"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "gas prices by state gas prices map average gas price by state cheapest gas states most expensive gas states gasoline prices today eia gas prices" },
  { slug: "minimum-wage-by-state", title: "Minimum Wage by State", seoTitle: "Minimum Wage by State: 2026 Map and Ranking", menu: "Minimum Wage", cat: "earth", tag: "Static",
    description: "Map of the minimum wage in every US state and DC against the federal $7.25, from the Department of Labor. Click a state for its rate, rank and 2024 rate.",
    layers: ["min-wage-state"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "minimum wage by state minimum wage map state minimum wage 2026 highest minimum wage states federal minimum wage 7.25 states with no minimum wage" },
  { slug: "currency-map", title: "Currency Map", seoTitle: "Currency Map: Every Country's Currency and Exchange Rates", menu: "Currency Map", cat: "earth", tag: "Live",
    description: "Map of the currency of every country, with live exchange rates against the US dollar and the euro from the European Central Bank, and a currency converter.",
    layers: ["currency-map"], extras: [], view: { center: [10, 25], zoom: 1.9 },
    keywords: "currency map world currency map currencies of the world countries by currency exchange rates map currency converter euro countries dollar countries iso 4217 currency codes" },
  { slug: "cost-of-living-by-country", title: "Cost of Living by Country", seoTitle: "Cost of Living by Country: World Map and Ranking", menu: "World Cost of Living", cat: "earth", tag: "Static",
    description: "Map and ranking of price levels in every country against the US = 100, from the World Bank. Click a country for its index and rank.",
    layers: ["cost-of-living-world"], extras: [], view: { center: [10, 25], zoom: 1.9 },
    keywords: "cost of living by country most expensive countries cheapest countries to live price level index world cost of living map cost of living comparison world bank price levels" },
  { slug: "travel-advisories", title: "Travel Advisories Map", seoTitle: "Travel Advisories Map: US State Department Levels 1 to 4", menu: "Travel Advisories", cat: "earth", tag: "Live",
    description: "World map of US State Department travel advisories, Level 1 to 4, with each country's summary, the date issued and a link to the official advisory.",
    layers: ["travel-advisories"], extras: [], view: { center: [10, 25], zoom: 1.9 },
    keywords: "travel advisories map us travel advisory levels level 4 do not travel countries state department travel warnings safest countries to travel travel advisory by country" },
  { slug: "cost-of-living-by-state", title: "Cost of Living by State", seoTitle: "Cost of Living by State: Map and Ranking (2024)", menu: "Cost of Living", cat: "earth", tag: "Static",
    description: "Map of the cost of living in every US state and DC from BEA Regional Price Parities, US average = 100. Click a state for its index, housing index and rank.",
    layers: ["cost-of-living-state"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "cost of living by state cost of living map most expensive states cheapest states to live regional price parities bea cost of living index by state" },
  { slug: "property-tax-rates-by-state", title: "Property Tax Rates by State", seoTitle: "Property Tax Rates by State: Map and Ranking (2024)", menu: "Property Tax", cat: "earth", tag: "Static",
    description: "Map of effective property tax rates by US state and DC from Census data: median tax paid over median home value. Click a state for the rate, tax and rank.",
    layers: ["property-tax-state"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "property tax rates by state property tax map effective property tax rate states with highest property taxes lowest property taxes by state median property tax" },
  { slug: "rent-by-state", title: "Rent by State", seoTitle: "Median Rent by State: Map and Ranking (2024)", menu: "Rent", cat: "earth", tag: "Static",
    description: "Map of the median gross rent in every US state and DC from Census ACS 5-year data. Click a state for its median rent and rank, or sort the list.",
    layers: ["rent-state"], extras: [], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "rent by state median rent by state average rent map most expensive states to rent cheapest states to rent median gross rent acs" },
  { slug: "canada-tides", noAds: true, title: "Canada Tide Times and Tide Stations", seoTitle: "Canada Tide Times: Tide Tables for Canadian Ports | Earthdar", menu: "Canada Tides", cat: "ocean", tag: "Click",
    description: "Canada tide times and tide charts: high and low water and a two-day tide curve for tide stations in British Columbia, Quebec and Atlantic Canada.",
    layers: ["world-tides"], extras: ["ca-tides", "tides", "waves", "buoys"], view: { center: [-96, 56], zoom: 2.6 } },   // noAds: the Canadian gauges are Fisheries and Oceans Canada records (Joe, 2026-12-07)
  { slug: "world-tides", title: "World Tide Times and Tide Stations", seoTitle: "World Tide Times: Tide Tables for Ports Worldwide | Earthdar", menu: "World Tides", cat: "ocean", tag: "Click",
    description: "World tide times and tide charts: high and low water and a two-day tide curve for tide stations in Europe, Asia, Australia, Africa and the Americas.",
    layers: ["world-tides"], extras: ["tides", "waves", "surf", "buoys"], view: { center: [10, 30], zoom: 1.8 },
    keywords: "world tide times tide tables high tide low tide ports harbors europe japan australia uk france germany tide chart map" },
  { slug: "buoys", title: "Live Ocean Buoys Map", seoTitle: "NOAA Buoy Map: Live Ocean Buoy Data | Earthdar", menu: "Buoys", cat: "ocean", tag: "Live",
    description: "NOAA buoy map: live wave height, wind and water temperature from NOAA ocean buoys and coastal stations around the world, plus tsunami buoys.",
    layers: ["buoys"], extras: ["waves", "sst", "tides", "storms", "eu-gauges"], view: { center: [-100, 30], zoom: 2.6 },
    keywords: "ndbc dart tsunami buoy water temperature wave height wind observations marine weather noaa map live data ocean buoys" },
  { slug: "queensland-waves", title: "Queensland Waves and Sea Temperature Map", seoTitle: "Queensland Waves: Live Buoys and Sea Temperature | Earthdar", menu: "Queensland Waves", cat: "ocean", tag: "Live",
    description: "Observed wave height, period and sea temperature at the Queensland buoys, every 30 minutes, with a 48-hour graph.",
    layers: ["au-waves"], extras: ["waves", "swell", "sst"], view: { center: [151, -23], zoom: 4.6 },
    keywords: "queensland waves buoy wave height sea temperature gold coast brisbane cairns surf live" },
  { slug: "sea-ice", title: "Sea Ice Map of the Arctic and Antarctic", seoTitle: "Sea Ice Map: Arctic and Antarctic Sea Ice Extent | Earthdar", menu: "Sea Ice", cat: "ocean", tag: "Daily",
    description: "Sea ice map of the Arctic and Antarctic: daily sea ice concentration and extent from NASA satellites, with a day-by-day slider.",
    layers: ["seaice"], extras: ["sst", "waves"], view: { center: [-20, 78], zoom: 2.2 },
    keywords: "arctic antarctic polar ice concentration extent glacier floe viirs modis ghrsst sea map today" },
  { slug: "chlorophyll", title: "Ocean Chlorophyll Map", seoTitle: "Chlorophyll Map: Ocean Plankton and Algae Blooms | Earthdar", menu: "Chlorophyll", cat: "ocean", tag: "Daily",
    description: "Ocean chlorophyll map: daily chlorophyll from NASA satellites that shows where plankton and algae blooms, upwelling and productivity occur.",
    layers: ["chlorophyll"], extras: ["sst", "waves"], view: { center: [-30, 20], zoom: 1.9 },
    keywords: "plankton algae bloom phytoplankton ocean color productivity upwelling viirs pace chlorophyll map algal" },

  { slug: "salinity", title: "Sea Surface Salinity Map", seoTitle: "Salinity Map: Sea Surface Salinity from Satellite | Earthdar", menu: "Salinity", cat: "ocean", tag: "Daily",
    description: "Ocean salinity map: sea surface salinity from the NASA SMAP satellite as an 8-day running mean, showing river plumes, rain and evaporation.",
    layers: ["salinity"], extras: ["sst", "chlorophyll", "seaice"], view: { center: [-30, 10], zoom: 1.9 },
    keywords: "salt salty fresh water sea surface salinity smap psu amazon plume monsoon evaporation ocean map" },
  { slug: "coral-bleaching", title: "Coral Bleaching Map", seoTitle: "Coral Bleaching Map: Reef Heat Stress and Alerts | Earthdar", menu: "Coral Bleaching", cat: "ocean", tag: "Daily",
    description: "Coral bleaching map: daily reef heat stress as degree heating weeks and bleaching alert level from NOAA Coral Reef Watch, with a 2-week slider.",
    layers: ["coralheat"], extras: ["mheatwave", "sst", "waves"], view: { center: [-150, 0], zoom: 1.9 },
    keywords: "coral reef bleaching degree heating weeks dhw great barrier reef alert level heat stress noaa coral reef watch map" },
  { slug: "marine-heatwaves", title: "Marine Heatwave Map", seoTitle: "Marine Heatwave Map: Ocean Heatwave Categories | Earthdar", menu: "Marine Heatwaves", cat: "ocean", tag: "Daily",
    description: "Marine heatwave map: where the ocean is unusually hot, by category from moderate to extreme, updated daily from NOAA Coral Reef Watch.",
    layers: ["mheatwave"], extras: ["coralheat", "sst", "seaice"], view: { center: [-40, 10], zoom: 1.9 },
    keywords: "ocean heatwave marine heat wave category moderate strong severe extreme blob el nino sst anomaly noaa map" },
  { slug: "seafloor-depth", title: "Seafloor Depth Map", seoTitle: "Seafloor Depth Map: Ocean Floor and Bathymetry | Earthdar", menu: "Seafloor Depth", cat: "ocean", tag: "Static",
    description: "Seafloor depth map of the whole ocean floor from the GEBCO grid: trenches, ridges and shelves in color, with land height on the same scale.",
    layers: ["seafloor"], extras: ["seasurvey", "plates", "quakes"], view: { center: [-30, 20], zoom: 1.9 },
    keywords: "bathymetry ocean floor sea floor depth gebco trench mariana ridge abyssal plain continental shelf deepest ocean map" },
  { slug: "seafloor-surveys", title: "Seafloor Survey Map", seoTitle: "Seafloor Survey Map: Multibeam Coverage | Earthdar", menu: "Seafloor Surveys", cat: "ocean", tag: "Static",
    description: "Seafloor mapping map: where ships have surveyed the ocean floor with multibeam sonar, from the NOAA National Centers for Environmental Information.",
    layers: ["seasurvey"], extras: ["seafloor", "plates"], view: { center: [-90, 30], zoom: 2.4 },
    keywords: "multibeam sonar bathymetry survey coverage ncei noaa ocean mapping seabed mapped unmapped ship tracks map" },

  // ================= Hazards and Earth (niche rasters)
  { slug: "volcanic-so2", title: "Volcanic SO2 Map", seoTitle: "Volcanic SO2 Map: Sulfur Dioxide Plumes in Air | Earthdar", menu: "Volcanic SO2", cat: "hazards", tag: "Daily",
    description: "Volcanic sulfur dioxide map: daily SO2 plumes high in the air from the NASA OMPS satellite, to see eruptions and degassing volcanoes worldwide.",
    layers: ["so2"], extras: ["volcanoes", "aerosol", "stratosphere"], view: { center: [0, 15], zoom: 1.9 },
    keywords: "volcano eruption sulfur dioxide so2 plume ash cloud degassing omps satellite stratosphere aviation map today" },
  { slug: "landslide-risk", noAds: true, title: "Landslide Risk Map", seoTitle: "Landslide Risk Map: Global Landslide Hazard Zones | Earthdar", menu: "Landslide Risk", cat: "hazards", tag: "Static",
    description: "Landslide risk map of the world: where slopes, rainfall, soils and earthquakes make landslides most likely, in 10 hazard classes from NASA SEDAC.",
    layers: ["landslide-risk"], extras: ["quakes", "floodmap", "elevation"], view: { center: [90, 30], zoom: 2.4 },
    keywords: "landslide hazard susceptibility mudslide slope mountain rainfall earthquake nasa sedac risk zones world map" },
  { slug: "us-faults", title: "US Fault Lines Map", seoTitle: "US Fault Lines Map: Active Faults and Earthquakes | Earthdar", menu: "US Faults", cat: "hazards", tag: "Static",
    description: "US fault lines map: the USGS Quaternary fault database, showing faults that moved in the last 1.6 million years, with live earthquakes on top.",
    layers: ["faults-us"], extras: ["quakes", "plates", "landslide-risk"], view: { center: [-112, 38], zoom: 3.6 },
    keywords: "fault lines san andreas cascadia usgs qfaults quaternary seismic hazard california nevada utah earthquake map united states" },
  { slug: "glaciers", title: "Glacier Map of the World", seoTitle: "Glacier Map: Outlines of the World's Glaciers | Earthdar", menu: "Glaciers", cat: "earth", tag: "Static",
    description: "Glacier map of the world: outlines of more than 270,000 glaciers from the Randolph Glacier Inventory and GLIMS, from the Alps to the Himalaya.",
    layers: ["glaciers"], extras: ["seaice", "snow", "hillshade"], view: { center: [0, 62], zoom: 1.9 },
    keywords: "glacier ice cap himalaya alps greenland patagonia alaska rgi glims inventory outlines melting map" },
  { slug: "aquifers", title: "Aquifer Map", seoTitle: "Aquifer Map: Transboundary Groundwater Aquifers | Earthdar", menu: "Aquifers", cat: "earth", tag: "Static",
    description: "Aquifer map of the world: the groundwater aquifers that lie under more than one country, from the IGRAC Transboundary Aquifers of the World map.",
    layers: ["aquifers"], extras: ["drought", "rivers", "landcover"], view: { center: [20, 15], zoom: 1.9 }, view: { center: [20, 20], zoom: 2.6 },
    keywords: "groundwater aquifer transboundary water basin igrac nubian guarani ogallala shared water border well map" },
  // ================= Space (upper atmosphere)
  { slug: "ozone-layer", title: "Ozone Layer Map", seoTitle: "Ozone Layer Map: Daily Ozone Hole Tracker | Earthdar", menu: "Ozone Layer", cat: "space", tag: "Daily",
    description: "Ozone layer map: daily total ozone from the NASA Aura OMI satellite, showing the Antarctic ozone hole and the ozone column over any place on Earth.",
    layers: ["ozone"], extras: ["stratosphere", "aurora"], view: { center: [0, -75], zoom: 2 },
    keywords: "ozone hole antarctic dobson units total column omi aura stratosphere uv depletion nasa map today" },
  { slug: "stratosphere", title: "Stratosphere Map: Polar Vortex", seoTitle: "Stratosphere Map: Polar Vortex and Ozone | Earthdar", menu: "Stratosphere", cat: "space", tag: "Daily",
    description: "Stratosphere map: daily temperature and ozone at about 21 km from the NASA Aura MLS satellite, showing the polar vortex and sudden warmings.",
    layers: ["stratosphere"], extras: ["ozone", "so2", "aurora"], view: { center: [0, 80], zoom: 1.9 },
    keywords: "polar vortex sudden stratospheric warming mls aura 46 hpa upper atmosphere temperature ozone cold nasa map today" },

  // ================= Air
  { slug: "air-quality", title: "Air Quality Map: Live AQI and PM2.5", seoTitle: "Air Quality Map: Live AQI and PM2.5 Worldwide | Earthdar", menu: "Air Quality", cat: "air", tag: "Live",
    description: "Live air quality map: AQI and PM2.5 from thousands of official stations in the US, Canada and the UK, plus wildfire smoke, satellite NO2 and sensors.",
    layers: ["aq-stations"], extras: ["aq-sensors", "smoke", "no2", "aerosol", "fire-detections", "sg-air"], view: { center: [-30, 42], zoom: 2.2 }, view: { center: [-96, 40], zoom: 3 },
    keywords: "aqi pm2.5 pm10 pollution smog ozone airnow us aqi uk-air defra aqhi canada haze air quality index near me map world" },
  { slug: "smoke-and-dust", title: "Smoke and Dust Map", seoTitle: "Smoke and Dust Map: Saharan Dust and Haze | Earthdar", menu: "Smoke & Dust", cat: "air", tag: "Daily",
    description: "Smoke and dust map: wildfire smoke and desert dust plumes across the world from MODIS and OMI satellite aerosol data, with NOAA smoke polygons.",
    layers: ["aerosol"], extras: ["smoke", "fire-detections", "fires", "firewx", "aq-stations"], view: { center: [-20, 22], zoom: 1.9 },
    keywords: "saharan dust haze plume wildfire smoke omi map storm today" },
  { slug: "singapore-air-quality", title: "Singapore Air Quality Map", seoTitle: "Singapore PSI Now: Air Quality Map and Haze | Earthdar", menu: "Singapore Air", cat: "air", tag: "Live",
    description: "Singapore PSI and air quality map by region: PSI and PM2.5 readings from the National Environment Agency, useful when haze is in the news.",
    layers: ["sg-air"], extras: ["sg-rain"], view: { center: [103.82, 1.35], zoom: 9.6 },
    keywords: "singapore psi pm2.5 haze nea now today air quality index" },
  { slug: "air-quality-sensors", title: "Citizen Air Quality Sensor Map", seoTitle: "Air Quality Sensor Map: Citizen PM2.5 Sensors | Earthdar", menu: "Air Sensors", cat: "air", tag: "Live",
    description: "Air quality sensor map: live PM2.5 and PM10 from thousands of low-cost citizen air sensors, mostly in Europe, updated every few hours.",
    layers: ["aq-sensors"], extras: ["aq-stations", "smoke", "aerosol"], view: { center: [10, 50], zoom: 3.6 },
    keywords: "sensor community luftdaten airrohr purpleair low cost pm2.5 pm10 particulate dust citizen science air quality sensors monitor map" },
  { slug: "wildfire-smoke", title: "Wildfire Smoke Map", seoTitle: "Wildfire Smoke Map: Live Smoke Plumes Today | Earthdar", menu: "Wildfire Smoke", cat: "air", tag: "Daily",
    description: "Wildfire smoke map: where smoke is right now, from NOAA satellite smoke plumes in light, medium and heavy density, with air quality and fire hotspots.",
    layers: ["smoke"], extras: ["aq-stations", "aq-sensors", "fire-detections", "aerosol", "no2"], view: { center: [-100, 44], zoom: 2.9 },
    keywords: "smoke forecast plume haze noaa hms canada wildfire smoke air quality today map near me usa" },
  { slug: "no2-map", title: "Nitrogen Dioxide (NO2) Map", seoTitle: "NO2 Map: Nitrogen Dioxide Pollution from Space | Earthdar", menu: "NO2", cat: "air", tag: "Daily",
    description: "Nitrogen dioxide (NO2) map: daily worldwide pollution maps from TROPOMI and hourly maps over North America from NASA TEMPO.",
    layers: ["no2"], extras: ["aq-stations", "aerosol"], view: { center: [15, 38], zoom: 1.9 },
    keywords: "no2 nitrogen dioxide pollution traffic power plants industry tropomi tempo sentinel-5p emissions map world" },
  { slug: "air-quality-forecast", title: "Air Quality Forecast Map: AQI for the Next 4 Days", seoTitle: "Air Quality Forecast Map: AQI and PM2.5 Worldwide | Earthdar", menu: "AQI Forecast", cat: "air", tag: "Forecast",
    description: "Air quality forecast map for the whole world: AQI, PM2.5, PM10, ozone, NO2 and desert dust every 3 hours for the next 4 days, from Copernicus CAMS.",
    layers: ["aq-forecast"], extras: ["aq-stations", "aq-sensors", "smoke", "pollen"], view: { center: [40, 25], zoom: 1.9 },
    keywords: "air quality forecast aqi tomorrow pm2.5 pm10 ozone smog no2 dust pollution forecast world india china europe usa map",
  },
  { slug: "pollen-map", title: "Pollen Forecast Map: Allergy Levels in Europe", seoTitle: "Pollen Map: Pollen Forecast and Allergy Levels | Earthdar", menu: "Pollen", cat: "air", tag: "Forecast",
    description: "Pollen forecast map for Europe: birch, grass, ragweed, alder, olive and mugwort pollen levels every 3 hours for the next 4 days, from Copernicus CAMS.",
    layers: ["pollen"], extras: ["aq-forecast", "aq-stations"], view: { center: [12, 50], zoom: 3.4 },
    keywords: "pollen count pollen forecast allergy hay fever birch grass ragweed alder olive mugwort today tomorrow europe uk germany france map",
  },

  // ================= Radio
  { slug: "radio-propagation", title: "HF Radio Propagation Map", seoTitle: "HF Propagation Map Today: MUF and Band Conditions | Earthdar", menu: "Propagation", cat: "radio", tag: "Live",
    description: "HF propagation map for ham radio: estimated MUF, electron content and D-layer absorption from NOAA SWPC, with solar flux, Kp and the day and night line.",
    layers: ["radio-iono"], extras: ["radio-spots", "daynight"], view: { center: [0, 25], zoom: 1.9 },
    keywords: "muf tec drap ionosphere shortwave ham amateur band conditions solar flux kp radio propagation map hf propagation map ham radio propagation map hf propagation today muf map ham band conditions hf conditions" },
  { slug: "ham-radio-spots", title: "Ham Radio Spots Map", seoTitle: "Ham Radio Map: Live FT8 and PSK Reporter Spots | Earthdar", menu: "Radio Spots", cat: "radio", tag: "Live",
    description: "Ham radio map of live spots from PSK Reporter: FT8 and other signals heard in the last hour, by band, drawn as great-circle paths between stations.",
    layers: ["radio-spots"], extras: ["radio-iono"], view: { center: [-20, 30], zoom: 1.9 },
    keywords: "psk reporter ft8 ft4 amateur radio 20m 40m 10m dx map ham radio map ft8 map pskreporter map ft8 spots map live" },
  { slug: "tropo-ducting", title: "Tropospheric Ducting Forecast", seoTitle: "Tropospheric Ducting Map: Tropo Forecast, VHF UHF | Earthdar", menu: "Tropo Ducting", cat: "radio", tag: "Forecast",
    description: "Atmospheric ducting map and tropo forecast: where the lower atmosphere can carry VHF and UHF radio far beyond the horizon, from the NOAA GFS model.",
    layers: ["radio-duct"], extras: ["radio-spots"], view: { center: [-10, 40], zoom: 1.9 },
    keywords: "vhf uhf 2m 70cm dx refractivity inversion fm tropo forecast tropospheric ducting map atmospheric ducting map tropospheric ducting forecast tropo ducting map" },
  { slug: "ground-stations", title: "Satellite Ground Stations Map", seoTitle: "SatNOGS Map: Satellite Ground Stations Online | Earthdar", menu: "Ground Stations", cat: "radio", tag: "Live",
    description: "SatNOGS map: the amateur satellite ground stations online now in the SatNOGS network, which receive signals from satellites and CubeSats around the world.",
    layers: ["radio-receivers"], extras: ["satellites"], view: { center: [0, 30], zoom: 1.9 },
    keywords: "satnogs receivers amateur satellites cubesat map satnogs network satnogs map ground station map" },

  // ================= Transport
  { slug: "flights", title: "Live Flight Tracker", menu: "Flights", cat: "transport", tag: "Live",
    description: "Live flight tracker map: planes in the air right now from community ADS-B receivers, with callsign, aircraft type, altitude and speed. Free, no sign-up.",
    layers: ["flights"], extras: ["airports", "jet", "wind", "us-airport-delays"], view: { center: [-96, 38], zoom: 7 },
    keywords: "plane planes aircraft airplanes adsb flightradar airport callsign flight tracker live flight map flight radar live flight tracker plane tracker planes above me flight tracker live map",
    seoTitle: "Flight Tracker: Live Flight Map of Planes Now | Earthdar" },
  { slug: "traffic-cameras", title: "Live Traffic Cameras", menu: "Traffic Cameras", cat: "transport", tag: "Live",
    description: "Live traffic cameras map: thousands of highway and road cams in California, London, Finland, Hong Kong, British Columbia, New Zealand, Austin and more.",
    layers: ["traffic-cams"], extras: ["flights"], view: { center: [-40, 42], zoom: 1.9 },
    keywords: "webcam webcams road highway freeway cctv caltrans jamcam tfl london california drivebc digitraffic traffic cameras live traffic cameras traffic cams near me highway cameras live traffic webcams",
    seoTitle: "Live Traffic Cameras Map: Highway and Road Cams | Earthdar" },
  { slug: "traffic", title: "Live Traffic and Road Incidents", menu: "Traffic", cat: "transport", tag: "Live",
    description: "Live traffic map with road speeds and incidents where agencies publish them: Finland, the Netherlands, California and New South Wales.",
    layers: ["traffic"], extras: [], view: { center: [20, 58], zoom: 3.4 }, view: { center: [5, 52], zoom: 6 },
    keywords: "congestion accident crash roadworks jam speed road conditions finland netherlands california chp ndw sydney live traffic map traffic map traffic incidents map",
    seoTitle: "Live Traffic Map: Road Speeds and Incidents | Earthdar" },
  { slug: "ships", title: "Live Ship Tracker", menu: "Ships", cat: "transport", tag: "Live",
    description: "Live ship tracker for the Baltic Sea and around Finland: ferries, cargo ships and tankers from AIS, with name, type, speed and destination of each vessel.",
    layers: ["ships"], extras: ["trains", "wind"], view: { center: [23, 60], zoom: 5.2 },
    keywords: "vessel boat ferry cargo tanker ais marine traffic baltic finland helsinki gulf of finland ship tracker live ship tracker vessel tracker ship tracker map",
    seoTitle: "Ship Tracker: Live Ships on the Baltic Sea (AIS) | Earthdar" },
  { slug: "trains", title: "Live Train Tracker", menu: "Trains", cat: "transport", tag: "Live",
    description: "Live train tracker map: Finland, Norway, Amtrak, VIA Rail, Spain, the Netherlands, Czechia and more. Filter by country, line, operator, delay and type.",
    layers: ["trains"], extras: ["ships", "traffic-cams", "transit"], view: { center: [15, 62], zoom: 3.6 },
    keywords: "railway rail locomotive vr finland norway vy oslo helsinki amtrak via rail brightline renfe cercanias train tracker live train map train tracker map where is my train train delays",
    seoTitle: "Live Train Tracker: Amtrak, VIA, Finland, Norway | Earthdar" },
  { slug: "public-transport", title: "Live Public Transport Map", menu: "Public Transport", cat: "transport", tag: "Live",
    description: "Live public transport map: buses, trams, metro, trains and ferries moving now in about 60 cities and regions: the US, Canada, Norway, Japan and more.",
    layers: ["transit"], extras: ["trains", "traffic-cams"], view: { center: [5, 52.2], zoom: 7 },
    keywords: "bus tracker tram metro subway train ferry live bus map live transit map where is my bus real time public transit gtfs realtime amtrak via rail toronto seattle austin calgary milwaukee amsterdam utrecht rotterdam helsinki prague krakow warsaw brisbane adelaide madrid barcelona nice rouen boston mbta denver rtd minneapolis utah uta cleveland halifax mississauga miway norway entur ruter oslo bergen trondheim kochi kumamoto toyama",
    seoTitle: "Live Public Transport Map: Bus, Tram, Metro | Earthdar" },
  { slug: "ev-charging", title: "EV Charging Stations Map", menu: "EV Charging", cat: "transport", tag: "Map",
    description: "Electric car charging stations worldwide with connector types and power, from Open Charge Map.",
    layers: ["ev-chargers"], extras: ["traffic-cams"], view: { center: [10, 50.5], zoom: 5.4 },
    keywords: "electric vehicle car charger ccs chademo type 2 tesla supercharger plug ocm",
    hidden: true },   // a stub until the Open Charge Map key is set (pipeline/ev/build-ev.mjs): out of the menus, category page and sitemap, noindex. Remove `hidden` once /data/ev/manifest.json exists.
  { slug: "airport-weather", title: "Airport Weather and Flight Conditions Map", menu: "Airports", cat: "transport", tag: "Live",
    description: "Airport weather map: every large and medium airport colored by its live flight category (VFR, MVFR, IFR, LIFR), with the decoded METAR and raw report.",
    layers: ["airports"], extras: ["flights", "visibility", "wind", "satellite"], view: { center: [-96, 38], zoom: 3.4 },
    keywords: "metar taf vfr ifr ceiling visibility pilot aviation weather airfield icao iata fog metar map aviation weather map airport weather airport weather delays",
    seoTitle: "Airport Weather Map: Live METAR, VFR and IFR | Earthdar" },

  // ================= Earth
  { slug: "true-color-earth", title: "True Color Earth Map", seoTitle: "True Color Earth Map: Daily Satellite View | Earthdar", menu: "True Color", cat: "earth", tag: "Daily",
    description: "True color Earth map: the planet as the VIIRS and MODIS satellites saw it yesterday in natural color, a daily satellite view with a day-by-day slider.",
    layers: ["truecolor"], extras: ["clouds"], view: { center: [10, 20], zoom: 1.9 },
    keywords: "viirs modis corrected reflectance satellite photo earth view live map of satellite view of earth earth map satellite live true color world map" },
  { slug: "night-lights", title: "Earth at Night Map", seoTitle: "Earth at Night Map: City Lights from Space | Earthdar", menu: "Night Lights", cat: "earth", tag: "Daily",
    description: "Earth at night map: the city lights of the world from the VIIRS day/night band, a view from space that also shows where light pollution is strongest.",
    layers: ["nightlights"], extras: ["daynight"], view: { center: [20, 30], zoom: 1.9 },
    keywords: "viirs lights cities urban dark light pollution world map at night earth at night map city lights map light pollution map" },
  { slug: "terrain", title: "3D Terrain and Hillshade Map", menu: "3D Terrain", cat: "earth", tag: "3D",
    description: "3D terrain map: tilt and turn the world's mountains and valleys on a globe or flat map, with hillshade and adjustable height exaggeration.",
    layers: ["terrain3d", "hillshade"], extras: ["contours", "elevation"], view: { center: [8.0, 46.55], zoom: 8.6 },
    keywords: "3d mountains relief dem alps himalaya peaks valleys exaggeration shaded relief 3d terrain map terrain map terrain map of the world",
    seoTitle: "3D Terrain Map of the World with Hillshade | Earthdar" },
  { slug: "topographic-map", title: "Topographic Map with Contour Lines", menu: "Topo Map", cat: "earth", tag: "Topo",
    description: "Free topographic map of the world online: contour lines labeled in meters or feet over shaded relief, with an interval that follows the zoom.",
    layers: ["contours", "hillshade"], extras: ["terrain3d", "elevation"], view: { center: [-119.55, 37.75], zoom: 9.6 },
    params: { contours: { base: "light" }, hillshade: { base: "light" } },
    keywords: "topo contour lines hiking trail elevation gain meters feet mountains usgs quad topographic map online topo map online topo maps topographic map of the world contour map",
    seoTitle: "Topographic Map Online: World Topo with Contours | Earthdar" },
  { slug: "elevation", title: "Elevation Map", menu: "Elevation", cat: "earth", tag: "Height",
    description: "Elevation map of the world in color from sea level to the highest peaks: click any point for its elevation above sea level in meters and feet.",
    layers: ["elevation", "hillshade"], extras: ["contours", "terrain3d"], view: { center: [30, 25], zoom: 1.9 },
    params: { elevation: { base: "light" }, hillshade: { base: "light" } },
    keywords: "altitude height above sea level hypsometric relief map how high everest highest point meters feet elevation map of the world elevation finder what is my elevation altitude map",
    seoTitle: "Elevation Map of the World: Altitude of Any Point | Earthdar" },
  { slug: "tectonic-plates", title: "Tectonic Plates Map", menu: "Plates", cat: "earth", tag: "Static",
    description: "Tectonic plates map: the plates of the Earth and their boundaries, colored by how they move: spreading, colliding or sliding.",
    layers: ["plates"], extras: ["quakes", "volcanoes", "timezones"], view: { center: [160, 10], zoom: 1.9 }, view: { center: [30, 20], zoom: 1.9 },
    keywords: "plate boundaries subduction ring of fire fault rift transform pangea geology bird pb2002 tectonic plates map tectonic plates map of the world",
    seoTitle: "Tectonic Plates Map: World Plate Boundaries | Earthdar" },
  { slug: "time-zones", title: "World Time Zones Map", menu: "Time Zones", cat: "earth", tag: "Live",
    description: "World time zone map with UTC offsets: click any zone for its live clock, date and daylight saving status, in the US, Europe and everywhere else.",
    layers: ["timezones"], extras: ["daynight", "nightlights"], view: { center: [10, 25], zoom: 1.9 },
    keywords: "utc gmt clock local time daylight saving dst offset world clock world time zones map time zone map time zone map usa time zone map us",
    seoTitle: "World Time Zones Map: Live Time in Every Zone | Earthdar" },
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
    slug: r.slug, title: r.name + " Weather Radar", seoTitle: r.seoTitle || r.name + " Weather Radar: Live Rain Radar Map | Earthdar", menu: r.name + " Radar", cat: "weather-radar", tag: sat ? "Satellite" : "Live",
    description: r.description || (sat
      ? r.name + " rain radar map: a satellite rain estimate for " + r.long + ", the last 2 hours and the next 30 minutes, with a forecast for any place."
      : "Live " + r.name + " weather radar on a 3D globe or flat map: rain and snow across " + r.long + ", the last 2 hours and a 30-minute forecast. Free."),
    layers: ["radar"], extras: r.extras.filter((id) => LAYERS[id]), on: r.on, view: r.view,
    keywords: r.seoKeywords || r.keywords + " weather radar rain radar live radar map",   // seoTitle, description, seoKeywords: optional per-country search wording (research/seo/)
  };
};
PAGE_DEFS.push(...REGIONS.map(regionPage));

const regional = (id) => !!(LAYERS[id] && LAYERS[id].region);

export const ALL_PAGES = PAGE_DEFS.map((p) => {
  const ids = p.layers.concat(p.extras.filter((id) => !regional(id)));
  return Object.assign({ params: {}, keywords: "" }, p, { ads: !p.noAds && ids.every((id) => LAYERS[id] && LAYERS[id].ads) });   // noAds: the owner keeps this page ad-free whatever the layers allow
});
/** the pages the site publishes: ALL_PAGES cut to the list in src/keep.js (the rest stay in the catalog and in git, and return by name) */
export const PAGES = ALL_PAGES.filter((p) => !isCut(p));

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
  for (const id of Object.keys(LAYERS)) if (!ALL_PAGES.some((p) => p.layers.includes(id) || p.extras.includes(id))) throw new Error("layer on no page: " + id);
})();
