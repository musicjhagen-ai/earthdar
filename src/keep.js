// Which pages the site publishes (Joe, 2026-12-13: cut the site to a small core before asking AdSense for a new review,
// then bring pages back in batches of 10 or fewer, each one rewritten first).
//
// - CUT: the map and tool pages of src/catalog.js that go. Every other page is left out of the build (the files stay in git
//   and in the catalog; the build deletes the generated page, its translated copies and its sitemap entry).
// - FAMILIES: the generated page families (one page per city, ZIP, camera area ...). A family returns by setting its flag to true.
// To bring a page back: remove its slug from CUT, write its text in src/page-copy.js, run `npm run build`.

// Joe, 2026-12-13: "keep all the other unique worldwide maps ... just remove individual city stuff or individual country stuff.
// anything that is redundant, remove, anything that is unique, keep". So the rule is: a page stays when it is one worldwide map or tool
// with its own data; it is cut when it is about one city, country, state or region, or repeats another page.
import { RELEASED } from "./released.js";

export const CUT = new Set([
  // weather: country maps, and maps that repeat the world ones
  "hd-radar", "rain-totals-map", "snow-depth-map", "winter-storm-severity-map", "flash-flood-map", "weather-outlook-8-14-day", "canada-lightning-map", "canada-weather-forecast-map",
  "europe-satellite", "japan-satellite", "hong-kong-weather", "singapore-weather", "temperature-now", "wind-now", "white-christmas",
  // air
  "canada-air-quality-forecast", "singapore-air-quality", "pollen-map",
  // transport
  "airport-delays-map", "traffic-cameras", "traffic", "ships", "trains", "public-transport", "ev-charging", "license-plate-cameras",
  // hazards: one country or region (the world warnings map and the world storm map stay)
  "typhoon-tracker", "japan-earthquakes", "japan-weather-warnings", "japan-landslide-flood-risk", "weather-alerts", "severe-weather-outlook", "uk-weather-warnings", "canada-weather-alerts",
  "australia-bushfires", "australia-bushfire-hotspots", "new-zealand-hazards", "india-weather-alerts", "fire-perimeters", "river-levels", "us-drought-monitor", "europe-weather-warnings",
  "europe-lightning", "avalanche-danger", "europe-gauges", "africa-weather-warnings", "asia-weather-warnings", "latin-america-weather-warnings", "oceania-weather-warnings",
  "north-america-weather-warnings", "us-faults", "tap-water", "pfas-map",
  // ocean
  "tides", "canada-tides", "queensland-waves",
  // earth: one continent, country, state or city
  "europe-countries-map", "africa-countries-map", "asia-countries-map", "south-america-countries-map", "north-america-countries-map", "oceania-countries-map",
  "us-states-and-capitals", "india-states-map", "us-presidential-election-results-map", "congressional-district-map", "zip-code-map", "area-code-map", "solar-farms-map",
  "us-14ers-map", "highest-points-by-state-map", "stadiums-map", "hot-springs-map", "storm-reports-map", "measles-cases-by-state", "flu-activity-by-state",
  "wastewater-virus-levels-by-state", "lyme-disease-map", "california-reservoir-levels", "us-lake-levels-map", "sea-level-rise-map", "us-national-parks-map", "national-parks-checklist",
  "gas-prices-by-state", "minimum-wage-by-state", "cost-of-living-by-state", "property-tax-rates-by-state", "rent-by-state", "growing-zones", "frost-dates",
  // Joe, 2026-12-13 (second pass): only maps with complete worldwide data, no duplicates
  "speed-cameras", "ski-resorts-map", "wind-farms-map", "air-quality-sensors", "surf", "snowfall-forecast",
  // Joe, 2026-12-16 (third pass): "remove the flights page ... remove any redundant pages. Let us make a site that is guaranteed to get approved for ads, then we can build it out."
  // 2026-12-16 later, Joe: "restore our top pages that are actually unique information". Search Console (research/audit/SEARCH-CLICKS-2026-12-14.md) ranks them by Google clicks:
  // snow, meteor-showers, clouds, solar-system, floods, elevation, day-night, seafloor-depth, tornado-history-map are back (batch 2), each with its own ~1,000-word text.
  // Banked (text written, almost no clicks yet; the time-zones file was checked against tz 2026f on 2026-12-31 and is right):
  // tsunami-alerts (2026-12-16, Joe: "remove any failed pages"): its history list comes from NOAA NGDC (www.ngdc.noaa.gov/hazel), which answered 503 for hours and left the page showing
  // "Tsunami history unavailable". Bring it back when that service answers again (curl .../hazel/hazard-service/api/v1/tsunamis/events?minYear=2016&page=1 must give 200).
  "tsunami-alerts", "sea-temperature", "volcanoes", "world-tides", "weather-warnings", "rocket-launches", "time-zones", "topographic-map", "sea-ice", "thunderstorm-risk", "true-size-of-countries",
  // Rule: a page stays only when it has its own written text of about 1,000 words (content/copy/<slug>.json), or is a tool with 500 or more words of its own, and it
  // shows real data today. Every other page (30 to 270 words of text) comes back in a batch once its text is written. flights: the live aircraft feed (adsb.lol) is free only
  // up to 500 requests a day and asks for a paid key beyond that, so the page and its /api/flights route are gone (the site must cost nothing).
  "infrared-satellite", "rain-forecast", "humidity", "feels-like", "snow-level", "wind-gusts",
  "weather-forecast", "upper-air", "weather-stations", "natural-events", "disaster-alerts", "heat-stress", "fire-weather",
  "drought-map", "lightning-map", "satellites", "stargazing", 
  "sunrise-sunset-moon", "solar-eclipses", "swell", "countries-map", "continents-and-oceans",
  "latitude-longitude-finder", "distance-between-cities", "antipodes-map", "flight-path-map", "flight-duration-map",
  "power-plants-map", "nuclear-power-plants-map", "climate-zones-map", "airports-of-the-world-map", "currency-map", "cost-of-living-by-country",
  "travel-advisories", "buoys", "chlorophyll", "salinity", "coral-bleaching", "marine-heatwaves", 
  "seafloor-surveys", "volcanic-so2", "landslide-risk", "glaciers", "aquifers", "ozone-layer", "stratosphere", "smoke-and-dust", "wildfire-smoke",
  "no2-map", "air-quality-forecast", "radio-propagation", "ham-radio-spots", "ground-stations", "flights", "airport-weather", "true-color-earth",
  "night-lights", "terrain", "tectonic-plates", "land-cover", "rainiest-place-on-earth",
  "snowiest-place-on-earth", "highest-waves-right-now", "biggest-earthquake-this-week",
]);
/** the pages that came back one batch a day (Joe, 2026-12-31: 10 a day from 2027-01-04): "/hong-kong-weather", "/sky-tonight/mumbai" (src/released.js, written by tools/release.mjs) */
export const isReleased = (path) => Object.prototype.hasOwnProperty.call(RELEASED, path);
/** the released pages of one family: releasedIn("sky-tonight") = the city slugs that are out, "" for the hub itself */
export const releasedIn = (dir) => new Set(Object.keys(RELEASED).filter((p) => p === "/" + dir || p.startsWith("/" + dir + "/")).map((p) => p.slice(dir.length + 2)));
/** a page is cut when it is in CUT or is one of the country radar pages, until it is released */
export const isCut = (p) => !isReleased("/" + p.slug) && (CUT.has(p.slug) || p.cat === "weather-radar");

export const FAMILIES = {
  extremesHub: false,      // /extremes (links the seven extremes pages): 2026-12-16 off, only three of them are kept and the hub has about 40 words
  cityRadar: false,        // /radar/<city> (325) and /radar/cities
  eclipseCities: false,    // /solar-eclipses/2027-08-02/<city> (118) and its hub
  skyEvents: false,        // /meteor-showers/<shower>-<year>, /solar-eclipses/<date>, /lunar-eclipses/<date> and their hubs: 2026-12-16 off, 43 pages of about 70 words each
  auroraCities: false,     // /northern-lights/<city>, /southern-lights/<city>
  water: false,            // /tap-water/...
  cameras: false,          // /speed-cameras/..., /license-plate/...
  time: false,             // /time/..., time difference pages
  astro: false,            // sunrise-sunset, sky-tonight, fishing-times per city
  garden: false,           // /growing-zone/..., /frost-dates/...
  satCities: false,        // /satellite-passes/<city>
  tech: true,              // /technology explainers (hand-checked; the 8 that match the kept pages are expanded)
};


/** Worker-made pages (src/events-route.js, src/today-route.js). 2026-12-16: the 838 quake and storm pages (/earthquakes/<quake>, /hurricanes/<year>/<storm>, their year
 *  hubs, /earthquakes/significant, /sitemap-events.xml and /feeds/events.xml) are off: about 57 words each, the same sentence frame for every quake. /today stays.
 *  To bring them back: set eventPages to true, deploy, and write real text for them first. */
export const WORKER_PAGES = { eventPages: false, todayPages: false };   // todayPages: /today, /today/<date>, /today/archive, /feeds/today.xml and /sitemap-today.xml (2026-12-16, Joe: no repeated data on more than one page: the digests restate the quake and storm data of the maps). true = back on (src/today-route.js)
