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
  "tornado-history-map", "speed-cameras", "ski-resorts-map", "wind-farms-map", "air-quality-sensors", "surf", "snowfall-forecast",
]);
/** a page is cut when it is in CUT or is one of the country radar pages */
export const isCut = (p) => CUT.has(p.slug) || p.cat === "weather-radar";

export const FAMILIES = {
  extremesHub: true,       // /extremes (links the seven extremes pages)
  cityRadar: false,        // /radar/<city> (325) and /radar/cities
  eclipseCities: false,    // /solar-eclipses/2027-08-02/<city> (118) and its hub
  skyEvents: true,         // /meteor-showers/<shower>-<year>, /solar-eclipses/<date>, /lunar-eclipses/<date> and their hubs
  auroraCities: false,     // /northern-lights/<city>, /southern-lights/<city>
  water: false,            // /tap-water/...
  cameras: false,          // /speed-cameras/..., /license-plate/...
  time: false,             // /time/..., time difference pages
  astro: false,            // sunrise-sunset, sky-tonight, fishing-times per city
  garden: false,           // /growing-zone/..., /frost-dates/...
  satCities: false,        // /satellite-passes/<city>
  tech: true,              // /technology explainers (hand-checked; the 8 that match the kept pages are expanded)
};

