// Seasonal and "extremes right now" pages: White Christmas odds, the snowfall forecast, and the live rankings (hottest, coldest, windiest, rainiest, snowiest place, highest
// waves, biggest earthquake of the week). ONE place for their catalog entries, so the shared files only get a line that merges this in:
//   src/catalog.js   Object.assign(LAYERS / LAYER_FILES) and PAGE_DEFS.push(...) with the parts below
//   src/products.js  Object.assign(PRODUCTS, ...) and the Snowfall row
//   src/seo.js       CREDITS, ABOUT and FAQ entries
//   build-pages.mjs  src/seasonal-pages.js (the hub, the static tables under the maps, the links from related maps)
// Pure data, no imports: src/owner.js loads the catalog inside the Worker. The layer files are public/js/layers/{xmas,snow,extremes}.js.
// Data: pipeline/extremes (hourly, R2 extremes/latest.json), pipeline/build-snowfall.mjs and pipeline/xmas (every 6 hours, R2 snowfall/ and xmas/),
// public/data/static/white-christmas.json (pipeline/xmas/build-climatology.mjs, built once).

export const SEASONAL = {};

SEASONAL.LAYERS = {
  xmas:     { base: "light", cat: "weather", label: "White Christmas", title: "White Christmas Odds", ads: false },   // NOAA NCEI normals (public domain); other countries derived from GHCN-D station records (WMO Resolution 40 wording not cleared for ads): false until cleared
  snowfall: { base: "light", cat: "weather", label: "Snowfall", title: "Snowfall Forecast", ads: true },               // NOAA GFS (public domain)
  extremes: { base: "light", cat: "weather", label: "Extremes", title: "Weather Extremes Right Now", ads: true },      // NOAA GFS, AWC METARs, GFS-Wave, USGS (public domain); GeoNames place names CC BY 4.0
};
SEASONAL.LAYER_FILES = { xmas: ["xmas"], snow: ["snowfall"], extremes: ["extremes"] };

// the ranking pages, in the order of the hub: slug, kind (what public/js/layers/extremes.js shows), words for the tile and the menu
SEASONAL.RANKS = [
  { slug: "hottest-place-on-earth", kind: "hottest", cat: "weather", menu: "Hottest Place", tag: "Live", title: "Hottest Place on Earth Right Now",
    seoTitle: "Hottest Place on Earth Right Now & Today: Top 10 | Earthdar",
    description: "The hottest place on Earth right now: a live top 10 from NOAA weather models and airport stations, on a map, updated every hour.",
    extras: ["temp", "stations", "heat"], view: { center: [135, -26], zoom: 2.6 }, keywords: "hottest temperature today world highest degrees right now heat record desert place on earth currently live in the" },
  { slug: "coldest-place-on-earth", kind: "coldest", cat: "weather", menu: "Coldest Place", tag: "Live", title: "Coldest Place on Earth Right Now",
    seoTitle: "Coldest Place on Earth Right Now & Today: Top 10 | Earthdar",
    description: "The coldest place on Earth right now: a live top 10 from NOAA weather models and airport stations, on a map, updated every hour.",
    extras: ["temp", "feels", "stations"], view: { center: [120, 66], zoom: 2.4 }, keywords: "coldest temperature today world lowest degrees right now freezing siberia antarctica place on earth currently live in the" },
  { slug: "windiest-place-on-earth", kind: "windiest", cat: "weather", menu: "Windiest Place", tag: "Live", title: "Windiest Place on Earth Right Now",
    seoTitle: "Windiest Place on Earth Right Now: Live Top 10 | Earthdar",
    description: "The windiest place on Earth right now: a live top 10 of wind speed on land and at sea, plus the windiest stations, on a map.",
    extras: ["wind", "gusts", "stations"], view: { center: [-20, -45], zoom: 1.9 }, keywords: "windiest strongest wind speed today world gale storm hurricane gust record right now place on earth in the" },
  { slug: "rainiest-place-on-earth", kind: "rainiest", cat: "weather", menu: "Rainiest Place", tag: "24 h", title: "Rainiest Place on Earth Today",
    seoTitle: "Rainiest Place on Earth Today: Top 10 for 24 h | Earthdar",
    description: "The rainiest place on Earth in the next 24 hours: a top 10 of forecast rainfall from the NOAA GFS model, on a map, updated every hour.",
    extras: ["rain", "satrain", "radar"], view: { center: [-60, -5], zoom: 2.2 }, keywords: "rainiest wettest heaviest rain rainfall today world flood mm inches 24 hours place on earth places in the" },
  { slug: "snowiest-place-on-earth", kind: "snowiest", cat: "weather", menu: "Snowiest Place", tag: "24 h", title: "Snowiest Place on Earth Today",
    seoTitle: "Snowiest Place on Earth Today: Top 10 for 24 h | Earthdar",
    description: "The snowiest place on Earth in the next 24 hours: a top 10 of forecast snowfall from the NOAA GFS model, on a map, updated every hour.",
    extras: ["snowfall", "snowdepth", "rain"], view: { center: [-30, 60], zoom: 2.2 }, keywords: "snowiest heaviest snow snowfall today world blizzard inches centimeters 24 hours place on earth places in the" },
  { slug: "highest-waves-right-now", kind: "waves", cat: "ocean", menu: "Highest Waves", tag: "Live", title: "Highest Waves Right Now",
    seoTitle: "Highest Waves Right Now: Biggest Waves Today | Earthdar",
    description: "The highest ocean waves on Earth right now: a live top 10 of the biggest waves today by significant wave height from the NOAA wave model, on a map.",
    extras: ["waves", "swell", "wind", "storms"], view: { center: [-20, -48], zoom: 1.9 }, keywords: "biggest waves ocean wave height today swell rogue storm sea state meters feet highest in the world big" },
  { slug: "biggest-earthquake-this-week", kind: "quakes", cat: "hazards", menu: "Biggest Quake", tag: "Week", title: "Biggest Earthquake This Week",
    seoTitle: "Biggest Earthquake This Week and Today: Top 10 | Earthdar",
    description: "Biggest earthquakes of the last 7 days: a live top 10 by magnitude from USGS, on a map, with depth, time and tsunami messages.",
    extras: ["quakes", "plates", "tsunami"], view: { center: [160, 35], zoom: 1.9 }, keywords: "biggest strongest largest earthquake today this week magnitude usgs latest big major" },
];

SEASONAL.PAGES = [
  { slug: "white-christmas", title: "White Christmas Odds Map", seoTitle: "White Christmas Odds 2026: Will It Snow Dec 25? | Earthdar", menu: "White Christmas", cat: "weather", tag: "Dec 25",
    description: "White Christmas odds for hundreds of cities: the normal chance of snow on the ground on Dec 25 and the NOAA ensemble forecast, side by side on a map.",
    layers: ["xmas"], extras: ["snowdepth", "snowfall", "snowlevel", "rain"], view: { center: [-45, 49], zoom: 2.1 },
    keywords: "white christmas chances odds probability snow on day will it forecast map december 25 depth normals 2026 by city" },
  { slug: "snowfall-forecast", title: "Snowfall Forecast Map", seoTitle: "Snow Forecast Map: Snowfall for the Next 7 Days | Earthdar", menu: "Snowfall", cat: "weather", tag: "Forecast",
    description: "Snow forecast map of the world: how much snow falls in the next 24 hours, 3 days and 7 days, in inches or centimeters, from the NOAA GFS model.",
    layers: ["snowfall"], extras: ["snowdepth", "snowlevel", "rain", "snow", "temp"], view: { center: [-60, 52], zoom: 2.2 },
    keywords: "snow forecast accumulation how much inches centimeters storm total blizzard winter ski snowfall totals map 2026" },
];
// the ranking pages become ordinary catalog map pages that open the Extremes layer on one kind
SEASONAL.PAGES = SEASONAL.PAGES.concat(SEASONAL.RANKS.map((r) => ({
  slug: r.slug, title: r.title, seoTitle: r.seoTitle, menu: r.menu, cat: r.cat, tag: r.tag, description: r.description, layers: ["extremes"], extras: r.extras, view: r.view,
  params: { extremes: { kind: r.kind } }, keywords: r.keywords,
})));

// Products: one row each for White Christmas, Extremes and Snowfall (Snowfall is not a view of Rain & Snow: a fifth tab would not fit a phone). products.js calls extendProducts(PRODUCTS).
SEASONAL.PRODUCTS = {
  snowfall: { label: "Snowfall", section: "Forecast", std: false, tip: "How much snow falls in the next 24 hours, 3 days and 7 days", absorbs: { snowfall: "self" } },
  xmas: { label: "White Christmas", section: "Forecast", std: true, tip: "The chance of snow on the ground on Dec 25: normal odds and forecast", absorbs: { xmas: "self" } },
  extremes: { label: "Extremes", section: "Live", std: true, tip: "The hottest, coldest, windiest, rainiest and snowiest places right now, the biggest waves and quakes", absorbs: { extremes: "self" } },
};
SEASONAL.extendProducts = (PRODUCTS) => { Object.assign(PRODUCTS, SEASONAL.PRODUCTS); };

SEASONAL.CREDITS = {
  xmas: ["NOAA NCEI Climate Normals and GHCN-D station records, and the NOAA GEFS ensemble", "https://www.ncei.noaa.gov/products/land-based-station/us-climate-normals"],
  snowfall: ["NOAA / NCEP Global Forecast System (GFS)", "https://www.ncei.noaa.gov/products/weather-climate-models/global-forecast"],
  extremes: ["NOAA GFS and GFS-Wave models, NOAA Aviation Weather Center METARs and USGS earthquakes; place names from GeoNames (CC BY 4.0)", "https://www.geonames.org"],
};

// the paragraph under "About this map" and the FAQ (question, answer) of every page; records are the official WMO ones
SEASONAL.ABOUT = {
  "white-christmas": "Will it be a white Christmas? Each dot is a city, colored by the chance of at least 1 inch (2.5 cm) of snow on the ground on Dec 25. The normal odds are NOAA's official 1991-2020 normals for the United States and 30 years of station snow depth records for other countries. Once Dec 25 is within 16 days, the forecast shows how many of the 31 NOAA ensemble runs keep snow on the ground.",
  "snowfall-forecast": "How much snow is coming? This map adds up the snow that the NOAA GFS model expects over the next 24 hours, 3 days and 7 days, in inches or centimeters. It uses the model's own rain and snow split for every 6 hours and 10 inches of snow per inch of water, so wet snow near freezing is overstated and dry powder in the cold is understated. Mountains show the most.",
  "hottest-place-on-earth": "The hottest place on Earth changes every hour with the Sun. This page ranks the hottest 10 places on land right now, once from the NOAA GFS weather model, which covers every desert and ice sheet, and once from the real thermometers of about 5,000 airport weather stations. The two lists differ on purpose: a model sees a 25 km square, a station sees one spot.",
  "coldest-place-on-earth": "The coldest place on Earth right now is usually on the Antarctic plateau in the southern winter and in Siberia, northern Canada or Greenland in the northern winter. This page ranks the coldest 10 places on land from the NOAA GFS weather model and from the real thermometers of airport stations, updated every hour. Nobody lives at most of the very coldest spots.",
  "windiest-place-on-earth": "The windiest place on Earth right now is rarely a town: it is a storm over the Southern Ocean, a typhoon, a windswept island or a mountain summit. This page ranks the windiest 10 places on land, the windiest 10 at sea, and the windiest airport and mountain stations, from the NOAA GFS model and live weather reports. Speeds are the 10 meter wind with the gust beside it.",
  "rainiest-place-on-earth": "Where will the most rain fall today? This page ranks the 10 places on land with the most rain in the next 24 hours, from the NOAA GFS model, with the snow share of each. It is a forecast on a 25 km grid, so a mountain slope or a single downpour can do better. The window is the next 24 hours from the nearest 6 hour boundary of the model run.",
  "snowiest-place-on-earth": "Where will the most snow fall today? This page ranks the 10 places on land with the most snowfall in the next 24 hours, from the NOAA GFS model, at 10 inches of snow per inch of water. It is a forecast on a 25 km grid, so a mountain slope can do better. Snow measured on the ground and snowfall are different numbers: see the Snow Depth map for what lies there.",
  "highest-waves-right-now": "The highest waves on Earth right now are almost always in a storm over the Southern Ocean, the North Atlantic or the North Pacific. This page ranks the 10 highest seas from the NOAA GFS-Wave model, as significant wave height: the average of the highest third of the waves. The biggest single waves are about twice as high. Wave period and direction are in each detail.",
  "biggest-earthquake-this-week": "The biggest earthquakes of the last 7 days, ranked by magnitude from the USGS feed, which is complete down to about magnitude 4.5 worldwide. Each shows the place, depth, time and whether a tsunami message was issued, and a magnitude 6 or larger links to its own page. Magnitudes are reviewed in the first hours and days, so a number can change a little.",
};
SEASONAL.FAQ = {
  "white-christmas": [
    ["What counts as a white Christmas here?", "The rule NOAA uses: at least 1 inch (2.5 cm) of snow on the ground on Dec 25. Snow that falls and melts does not count. The UK Met Office counts one snowflake falling on the day, which is a much lower bar, so British odds on this page are lower than the ones in the news."],
    ["Where do the normal odds come from?", "For US cities they are NOAA NCEI's 1991-2020 U.S. Climate Normals, the share of years with at least 1 inch of snow on the ground on Dec 25. For other cities they are the same share worked out here from NOAA GHCN-D daily snow depth records of the nearest station, pooled over Dec 22 to 28 of 1991-2020 to smooth the noise. Where no station has a usable record, the number is an estimate from the December temperature and the details say so."],
    ["When does the forecast start?", "The NOAA ensemble reaches 16 days ahead, so the forecast for Dec 25 appears on Dec 9 and updates four times a day after that. Before that, the map shows the normal odds only."],
    ["Is the forecast a real probability?", "It is the share of 31 model runs that leave at least 1 inch of snow on the ground at the city's grid point, 50 km across. That is a good guide, not a calibrated probability. Mountains, lakes and coasts are smoothed in the model, and a share moves in steps of 3 points."],
    ["Does a high chance mean snow will fall on Christmas?", "No. It means snow will be lying. Snow that fell a week earlier counts, and snow falling on a bare ground that melts does not."],
  ],
  "snowfall-forecast": [
    ["How is the snowfall worked out?", "Every 6 hours the NOAA GFS model gives the water that falls and the share of that time it calls snow. The water that falls as snow is multiplied by 10 to get inches of snow per inch of water. The map adds these up from the start of the window to its end."],
    ["Why is it different from the weather app?", "A global model on a 25 km grid smooths mountains and lakes. A local model, a snow-to-water ratio that follows the temperature, or a forecaster's judgment can give more or less. Use this map for where the big totals are, and the local forecast for how much at your door."],
    ["What is the window of the 24 hour, 3 day and 7 day maps?", "They start at the 6 hour boundary of the model run nearest to the time the map was built and run for 24, 72 and 168 hours. The exact start and end are shown in the bar."],
    ["Is the snow depth the same as snowfall?", "No. Snowfall is what falls in the window. Snow depth is what lies on the ground, after melting, settling and drifting. The Snow Depth map shows that."],
  ],
  "hottest-place-on-earth": [
    ["What is the hottest place on Earth right now?", "The top of the list above. The model list covers every place on land, deserts included. The station list is real thermometer readings of the last 100 minutes at airports and weather stations, so it can miss a hot desert with no airport."],
    ["What is the hottest temperature ever recorded?", "56.7 °C (134.1 °F) at Furnace Creek in Death Valley, California, on July 10, 1913, the record the World Meteorological Organization accepts."],
    ["Why does the model say a different temperature than a thermometer?", "A weather model gives one value for a square about 25 km wide at 2 meters above the ground. A thermometer reads one spot, in a shelter, at that moment. A few degrees of difference is normal, more in mountains and on the coast."],
    ["Does the list include the sea?", "No. It is land only. Sea surface temperature has its own map."],
  ],
  "coldest-place-on-earth": [
    ["What is the coldest place on Earth right now?", "The top of the list above, from the NOAA model and, separately, from airport stations. In the northern winter it is usually in Siberia, northern Canada or Greenland, in the southern winter on the high Antarctic plateau."],
    ["What is the coldest temperature ever recorded?", "-89.2 °C (-128.6 °F) at Vostok Station in Antarctica on July 21, 1983, the lowest air temperature the World Meteorological Organization accepts. Satellites have measured the snow surface in East Antarctica at about -93 °C."],
    ["What is the coldest town where people live?", "Oymyakon in Siberia, where about -68 °C was recorded in 1933. It is one of the places on the list when a deep cold wave sits over the Sakha Republic."],
    ["Why are there few stations in the coldest places?", "Airports and weather stations are where people are. The Antarctic plateau, the Greenland ice sheet and the Siberian wilderness have almost none, so the model list is the one that sees them."],
  ],
  "windiest-place-on-earth": [
    ["What is the windiest place on Earth right now?", "The top of the list for the surface you pick: land, sea, or the real stations. The strongest winds are almost always at sea in a storm. On land the list is led by islands, coasts, ice sheets and mountains."],
    ["What is the strongest wind ever measured?", "A gust of 408 km/h (253 mph) at Barrow Island, Australia, on April 10, 1996, during Cyclone Olivia. The highest not tied to a tropical cyclone is 372 km/h (231 mph) on Mount Washington, New Hampshire, in 1934."],
    ["Is this the wind or the gust?", "The ranking is by the steady wind at 10 meters above the ground. The gust, the short burst, is shown beside it and is higher."],
    ["Why do mountain stations top the station list?", "Wind speeds up with height and over a summit. The airport stations on the list are on the flat; a mountain or an offshore platform reports what the air does up there."],
  ],
  "rainiest-place-on-earth": [
    ["What is the rainiest place on Earth today?", "The top of the list: the place on land with the most rain forecast for the next 24 hours by the NOAA GFS model. Mountain slopes facing a moist wind and the Amazon basin are common leaders."],
    ["What is the most rain ever in one day?", "1,825 mm (71.9 in) in 24 hours at Foc-Foc on La Reunion Island on January 7 and 8, 1966, during Cyclone Denise, the world record the World Meteorological Organization accepts."],
    ["Is that the real rain or a forecast?", "A forecast. The model gives the water that falls over 24 hours for squares of about 25 km. For what the radar sees now, use the Radar map."],
    ["Does the number include snow?", "Yes. It is liquid water, so snow counts as the water it melts to. The snow share of each place is in the details."],
  ],
  "snowiest-place-on-earth": [
    ["What is the snowiest place on Earth today?", "The top of the list: the place on land with the most snowfall forecast for the next 24 hours by the NOAA GFS model. Coastal mountains in Alaska, Norway, Japan and the western United States are common leaders."],
    ["What is the most snow ever in one day?", "1,930 mm (76 in) at Silver Lake, Colorado, on April 14 and 15, 1921, the world record for 24 hours. The most in one winter is 29 meters (95 feet) at Mount Baker, Washington, in 1998-99."],
    ["How is the snowfall worked out?", "Every 6 hours the model gives the water that falls and the share it calls snow. That water is multiplied by 10: 10 inches of snow per inch of water. Wet snow is denser and dry powder lighter than that."],
    ["Where is the snow depth?", "On the Snow Depth map. It shows what lies on the ground, which can be far more than one day's fall."],
  ],
  "highest-waves-right-now": [
    ["What are the highest waves on Earth right now?", "The top of the list: the highest seas of the NOAA wave model, usually in a storm in the Southern Ocean, the North Atlantic or the North Pacific. The value is the significant wave height."],
    ["What is the significant wave height?", "The average height of the highest third of the waves. The tallest single waves are about twice as high, so a 10 m sea can throw up a 20 m wave."],
    ["How high is the highest wave ever measured?", "In February 2013 a buoy in the North Atlantic between Iceland and the UK measured a significant wave height of 19 meters (62 ft), the highest the World Meteorological Organization accepts."],
    ["Where do the waves come from?", "Wind over a long stretch of open sea. The period and direction in each detail tell how far the waves have traveled."],
  ],
  "biggest-earthquake-this-week": [
    ["What was the biggest earthquake this week?", "The top of the list: the largest magnitude of the last 7 days in the USGS feed. Larger quakes link to their own page with the facts."],
    ["What is the biggest earthquake ever recorded?", "Magnitude 9.5 near Valdivia, Chile, on May 22, 1960, according to the USGS."],
    ["Why does the magnitude change?", "The first number comes within minutes from few instruments. Agencies review it for hours and days, and it can move by a few tenths."],
    ["Is every earthquake on this list?", "Quakes of about magnitude 4.5 and larger are complete worldwide. Smaller ones are on the Earthquakes map for places with dense networks."],
  ],
};

// the Gear kit under a page (public/js/gear.js): a "winter" kit
SEASONAL.GEAR = { "white-christmas": "winter", "snowfall-forecast": "winter", "snowiest-place-on-earth": "winter", "coldest-place-on-earth": "winter" };

// links from existing maps to the new ones: page slug -> slugs put first in its "Related maps"
SEASONAL.BACKLINKS = {
  snow: ["white-christmas", "snowfall-forecast", "snowiest-place-on-earth"], "rain-forecast": ["snowfall-forecast", "rainiest-place-on-earth", "extremes"], "snow-level": ["snowfall-forecast", "white-christmas"],
  temperature: ["hottest-place-on-earth", "coldest-place-on-earth", "extremes"], "temperature-now": ["hottest-place-on-earth", "coldest-place-on-earth"], "feels-like": ["coldest-place-on-earth", "hottest-place-on-earth"],
  wind: ["windiest-place-on-earth", "extremes"], "wind-gusts": ["windiest-place-on-earth"], "wind-now": ["windiest-place-on-earth"], "jet-stream": ["windiest-place-on-earth"],
  waves: ["highest-waves-right-now", "extremes"], swell: ["highest-waves-right-now"], earthquakes: ["biggest-earthquake-this-week", "extremes"], hurricanes: ["windiest-place-on-earth", "highest-waves-right-now"],
  "weather-stations": ["hottest-place-on-earth", "coldest-place-on-earth", "windiest-place-on-earth"], "weather-forecast": ["extremes", "white-christmas"], "heat-stress": ["hottest-place-on-earth"], "thunderstorm-risk": ["extremes"],
};
