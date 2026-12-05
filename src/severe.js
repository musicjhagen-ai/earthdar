// Severe weather on the map: the official NWS storm warnings and the Storm Prediction Center (SPC) outlook. ONE place for their catalog entries, so the shared files only get a
// line that merges this in (the same pattern as src/seasonal.js):
//   src/catalog.js   Object.assign(LAYERS / LAYER_FILES) and PAGE_DEFS.push(...SEVERE.PAGES); `storm-warn` and the radar extras are listed there by hand
//   src/products.js  SEVERE.extendProducts(PRODUCTS): the Storm Warnings and Severe Outlook rows
//   src/seo.js       CREDITS, ABOUT and FAQ entries
//   build-pages.mjs  the Gear kit, the links from related maps (BACKLINKS) and the static category table under the outlook map (belowHtml)
// Pure data, no imports: src/owner.js loads the catalog inside the Worker.
//
// storm-warn  (public/js/layers/hazards.js)  the NWS storm-based warning polygons (tornado, severe thunderstorm, flash flood, extreme wind, special marine). Read by the BROWSER from
//             api.weather.gov, the way the US Alerts layer already does (CORS open, public domain, edge-cached 5 s by the NWS). Nothing runs on our side.
// spc         (public/js/layers/severe.js)   the SPC convective outlooks Day 1-3 (risk categories, tornado, hail and wind probabilities, significant-severe hatching), the current
//             tornado and severe thunderstorm watch boxes and the mesoscale discussions. Read from R2 `severe/spc.json` (served as /data/gfs/severe/spc.json), which the job
//             .github/workflows/severe.yml (pipeline/severe/build-severe.mjs) rewrites every 5 minutes from spc.noaa.gov: no visitor ever touches SPC.

export const SEVERE = {};

SEVERE.LAYERS = {
  spc: { cat: "hazards", label: "Severe Outlook", title: "Severe Weather Outlook (SPC)", ads: true },   // NOAA / NWS Storm Prediction Center: US government work, public domain
};
// `storm-warn` lives in the `hazards` file with the US Alerts layer it shares its code with (see catalog.js LAYER_FILES)
SEVERE.LAYER_FILES = { severe: ["spc"] };

SEVERE.PAGES = [
  { slug: "severe-weather-outlook", title: "Severe Weather Outlook", seoTitle: "Tornado Risk Map: Severe Weather Outlook | Earthdar", menu: "Severe Outlook", cat: "hazards", tag: "Live",
    description: "Tornado risk map and severe weather outlook for the US: official SPC tornado, hail and wind risk for today, tomorrow and day 3, with watches and warnings.",
    layers: ["spc", "storm-warn"], extras: ["radar"], view: { center: [-93, 37.5], zoom: 3.5 },
    keywords: "spc convective outlook tornado risk map today tomorrow day 1 day 2 day 3 enhanced moderate high risk slight marginal tornado watch severe thunderstorm watch mesoscale discussion hail damaging wind storm prediction center noaa" },
];

SEVERE.PRODUCTS = {
  stormwarn: { label: "Storm Warnings", section: "Live", std: false, tip: "Official NWS tornado, severe thunderstorm and flash flood warnings (US)", absorbs: { "storm-warn": "self" } },
  outlook: { label: "Severe Outlook", section: "Forecast", std: false, tip: "Official SPC risk of tornadoes, hail and wind, days 1 to 3, with watches (US)", absorbs: { spc: "self" } },
};
SEVERE.extendProducts = (PRODUCTS) => { Object.assign(PRODUCTS, SEVERE.PRODUCTS); };

SEVERE.CREDITS = {
  spc: ["NOAA / NWS Storm Prediction Center", "https://www.spc.noaa.gov"],
  "storm-warn": ["NOAA / National Weather Service", "https://www.weather.gov"],
};

SEVERE.ABOUT = {
  "severe-weather-outlook": "This map shows the official severe weather outlook of the NOAA Storm Prediction Center for the United States: the risk of severe storms for today (Day 1), tomorrow (Day 2) and the day after (Day 3), as risk categories from Marginal to High and as the chance of a tornado, large hail or damaging wind. Current tornado and severe thunderstorm watches and mesoscale discussions are drawn on top, and so are the live National Weather Service warnings. Everything is the agency's own data, shown unchanged and not our forecast.",
};

SEVERE.FAQ = {
  "severe-weather-outlook": [
    ["What do the risk categories mean?", "The Storm Prediction Center rates each day from 1 to 5. Marginal (1): isolated severe storms are possible. Slight (2): scattered severe storms. Enhanced (3): numerous severe storms. Moderate (4): widespread severe storms, some of them intense. High (5): a rare, widespread outbreak with extreme intensity. A light green area, TSTM, only means ordinary thunderstorms."],
    ["What is the difference between an outlook, a watch and a warning?", "An outlook looks hours to days ahead and says where severe storms could form. A watch means conditions are right for tornadoes or severe thunderstorms in a large area for the next few hours. A warning means a storm is happening or about to, and it covers a small area around it. Take shelter for a warning, and get ready for a watch."],
    ["What does the percent on the tornado, hail and wind maps mean?", "It is the chance that the hazard happens within 25 miles of any point, on that day. A 5% tornado risk sounds small but is a real risk for a whole region. Hatched areas mark where the strongest storms are most likely: the significant-severe areas and the Conditional Intensity Groups of the Storm Prediction Center."],
    ["How often is the outlook updated?", "The Storm Prediction Center issues the Day 1 outlook five times a day and changes it when the weather does. Day 2 and Day 3 come out twice a day. This map reads the official files every few minutes. The tabs show when the one you are looking at was issued and how long it is valid."],
    ["Are the warnings on this map official?", "Yes. The tornado, severe thunderstorm and flash flood warnings are the polygons the National Weather Service draws, shown as it published them, and they refresh every minute. We do not make, change or predict any of them. Always follow your local weather service and emergency management, and do not rely on a website for your safety."],
    ["Does it cover places outside the United States?", "No. The Storm Prediction Center and the National Weather Service warnings cover the United States and its territories. For other countries see the weather warnings map, which collects the official warnings of more than 100 weather services."],
  ],
};

SEVERE.GEAR = { "severe-weather-outlook": "storm" };   // public/js/gear.js: NOAA weather radio, power bank, generator

// links from existing maps to the new one: page slug -> slugs put first in its "Related maps"
SEVERE.BACKLINKS = {
  radar: ["severe-weather-outlook"], "hd-radar": ["severe-weather-outlook"], "us-weather-radar": ["severe-weather-outlook"], "weather-alerts": ["severe-weather-outlook"],
  "thunderstorm-risk": ["severe-weather-outlook"], "rain-next-2-hours": ["severe-weather-outlook"], "weather-warnings": ["severe-weather-outlook"], "north-america-weather-warnings": ["severe-weather-outlook"],
  hurricanes: ["severe-weather-outlook"], "wind-gusts": ["severe-weather-outlook"], "canada-weather-alerts": ["severe-weather-outlook"],
  "severe-weather-outlook": ["weather-alerts", "radar", "hd-radar", "thunderstorm-risk"],
};

/** the categories of the static table under the outlook map (colors as the SPC publishes them) */
SEVERE.CATEGORIES = [
  ["TSTM", "General thunderstorms", "#C1E9C1", "Ordinary thunderstorms are possible. Severe storms are not expected."],
  ["MRGL", "Marginal risk (1 of 5)", "#66A366", "Isolated severe storms are possible, limited in how long they last, how many there are or how strong."],
  ["SLGT", "Slight risk (2 of 5)", "#FFE066", "Scattered severe storms are possible, mostly short-lived or not widespread."],
  ["ENH", "Enhanced risk (3 of 5)", "#FFA366", "Numerous severe storms are possible, more persistent or more widespread than in a slight risk."],
  ["MDT", "Moderate risk (4 of 5)", "#E06666", "Widespread severe storms are likely, and some of them can be intense."],
  ["HIGH", "High risk (5 of 5)", "#EE99EE", "Widespread severe weather of extreme intensity is expected. Rare, and kept for the most dangerous days."],
];

/** the static HTML under a map: the risk categories (so that search engines read what the colors mean) */
SEVERE.belowHtml = (slug, esc) => {
  if (slug !== "severe-weather-outlook") return "";
  const rows = SEVERE.CATEGORIES.map(([abbr, name, color, text]) => '<tr><td><i class="sev-sw" style="background:' + color + '"></i><b>' + esc(abbr) + "</b></td><td>" + esc(name) + "</td><td>" + esc(text) + "</td></tr>").join("");
  return '<section class="part" id="categories"><h2>Risk categories</h2><table class="fc sev-t"><thead><tr><th>Color</th><th>Category</th><th>What it means</th></tr></thead><tbody>' + rows + "</tbody></table>" +
    '<p class="ev-text">Official definitions: Storm Prediction Center, NOAA. The map shows the outlook as the agency published it.</p></section>';
};
