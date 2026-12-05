// Growing Zones and Frost Dates: the catalog parts of the two maps (/growing-zones, /frost-dates). ONE place for their entries, so the shared files only get a line that merges this in:
//   src/catalog.js   Object.assign(LAYERS / LAYER_FILES) and PAGE_DEFS.push(...) with the parts below
//   src/products.js  GARDEN.extendProducts(PRODUCTS)
//   src/seo.js       CREDITS, ABOUT and FAQ entries
//   build-pages.mjs  src/garden-pages.js (the city pages /growing-zone/<city>, the hub /growing-zone, the sitemap rows)
// Pure data, no imports: src/owner.js loads the catalog inside the Worker. The layer file is public/js/layers/garden.js.
// Data: public/data/static/garden-stations.json and garden-cities.json, built by pipeline/garden/build-garden.mjs (frost dates: NOAA NCEI 1991-2020 U.S. Climate Normals, public domain;
// zones: calculated by Earthdar from NOAA GHCN-Daily yearly lowest temperatures via the NOAA RCC ACIS service, public domain). NOT the USDA map: it is never called that.

export const GARDEN = {};

GARDEN.LAYERS = {
  growzone: { cat: "earth", label: "Growing Zones", title: "Plant Hardiness Zones (1a to 13b)", ads: true },   // calculated by Earthdar from NOAA data (public domain)
  frost:    { cat: "earth", label: "Frost Dates", title: "Average Last and First Frost Dates", ads: true },     // NOAA NCEI 1991-2020 U.S. Climate Normals (public domain)
};
GARDEN.LAYER_FILES = { garden: ["growzone", "frost"] };

GARDEN.PAGES = [
  { slug: "growing-zones", title: "Growing Zones Map", seoTitle: "Growing Zones Map: Find Your Plant Hardiness Zone | Earthdar", menu: "Growing Zones", cat: "earth", tag: "US",
    description: "Free growing zones map of the United States: what growing zone are you in? Plant hardiness zones 1a to 13b, calculated by Earthdar from NOAA winter lows.",
    layers: ["growzone"], extras: ["frost"], view: { center: [-96, 38.5], zoom: 3.4 },
    keywords: "growing zone hardiness zone plant usda map what zone am i lowest winter temperature garden perennials planting 1a 13b growing zones map plant hardiness zone map hardiness zone map what growing zone am i in planting zone" },
  { slug: "frost-dates", title: "Frost Dates Map", seoTitle: "Frost Dates Map: Last and First Frost Date | Earthdar", menu: "Frost Dates", cat: "earth", tag: "US",
    description: "Free frost dates map of the US: the average last spring frost date, first fall frost date and growing season length, from NOAA 1991-2020 normals.",
    layers: ["frost"], extras: ["growzone"], view: { center: [-96, 38.5], zoom: 3.4 },
    keywords: "last frost date first frost date average last spring frost fall freeze growing season length days when to plant garden 32 degrees frost dates map frost date map last frost date map frost dates by zip code freeze date map" },
];

// one row each (a view of the other would put two tabs in the Earth menu for one map)
GARDEN.PRODUCTS = {
  growzone: { label: "Growing Zones", section: "Daily", std: false, tip: "Plant hardiness zones 1a to 13b, from the 30-year average of each winter's lowest temperature", absorbs: { growzone: "self" } },
  frost: { label: "Frost Dates", section: "Daily", std: false, tip: "The average last spring frost and first fall frost, and the growing season", absorbs: { frost: "self" } },
};
GARDEN.extendProducts = (PRODUCTS) => { Object.assign(PRODUCTS, GARDEN.PRODUCTS); };

GARDEN.CREDITS = {
  growzone: ["Zones calculated by Earthdar from NOAA GHCN-Daily station records (NOAA Regional Climate Centers)", "https://www.rcc-acis.org"],
  frost: ["NOAA NCEI U.S. Climate Normals 1991-2020", "https://www.ncei.noaa.gov/products/land-based-station/us-climate-normals"],
};

GARDEN.ABOUT = {
  "growing-zones": "What growing zone am I in? Each dot is a weather station, colored by its plant hardiness zone: the 30-year average (1991-2020) of the lowest temperature of each year, cut into 5 degree Fahrenheit steps from 1a (colder than -55 °F) to 13b (65 °F and up). These zones are calculated by Earthdar from NOAA station records. They follow the same scale as the USDA map, but this is not the USDA map and a place can differ by a half zone. Click a dot or pick a city.",
  "frost-dates": "When is the last frost? Each dot is a weather station, colored by the average date of its last spring freeze (32 °F, a 50% chance) from NOAA's official 1991-2020 climate normals. Switch the dot to the first fall frost or the length of the growing season. Frost dates are averages: half of all years are later, so many gardeners wait for the date with only a 10% risk, shown for every city.",
};
GARDEN.FAQ = {
  "growing-zones": [
    ["What is a growing zone?", "A plant hardiness zone tells how cold the winters get, so you can pick plants that survive them. Each zone is a 10 degree Fahrenheit band of the average yearly lowest temperature, and each half zone (a and b) a 5 degree band."],
    ["Is this the USDA hardiness zone map?", "No. These zones are calculated by Earthdar from 30 years (1991-2020) of NOAA station records, using the same 5 degree steps. They agree with the USDA map for most places, but the USDA map is drawn over a fine grid and a city can differ by a half zone."],
    ["How are the zones calculated?", "For each weather station we take the lowest temperature of every year from 1991 to 2020, average the 30 values, and read the zone off the scale: 6a is -10 to -5 °F, 6b is -5 to 0 °F, 7a is 0 to 5 °F, and so on. A station needs at least 24 valid years."],
    ["Does the zone tell me when to plant?", "No, it only says what survives the winter. For planting dates use the Frost Dates map: the average last spring frost and the first fall frost."],
  ],
  "frost-dates": [
    ["What is the average last frost date?", "The date by which a spring freeze (32 °F or colder) has happened in half of all years, from NOAA's 1991-2020 normals. In the other half it comes later."],
    ["When is it safe to plant?", "After the last frost. The 50% date is the average, so many gardeners wait for the date with only a 10% risk of another freeze, which is shown for every city. Hardy plants can go out earlier, tender ones such as tomatoes and peppers later."],
    ["What is the growing season?", "The number of days between the last spring freeze and the first fall freeze in a typical year (the 50% dates). Where it never freezes, the season is the whole year."],
    ["Which stations are used?", "NOAA weather stations with at least 20 years of records in 1991-2020. A city page shows the nearest one and its distance. In hills and valleys the real date in your yard can differ by a week or more."],
  ],
};
