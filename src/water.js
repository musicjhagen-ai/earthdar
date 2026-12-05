// Tap Water Quality and PFAS (US): the catalog entries in ONE place, so the shared files only get a line that merges this in (the same pattern as src/severe.js):
//   src/catalog.js   Object.assign(LAYERS / LAYER_FILES) and PAGE_DEFS.push(...WATER.PAGES)
//   src/products.js  WATER.extendProducts(PRODUCTS): the Tap Water and PFAS rows
//   src/seo.js       CREDITS, ABOUT and FAQ entries
//   build-pages.mjs  the city pages /tap-water/<city>-<st> and their hub (src/water-pages.js)
// Pure data, no imports: src/owner.js loads the catalog inside the Worker.
//
// tap-water  (public/js/layers/water.js)  community water systems colored by the health-based violations of the last 5 years (EPA SDWIS)
// pfas       (public/js/layers/water.js)  the same systems colored by their PFAS test results (EPA UCMR 5, 2023 to 2025); PFOA and PFOS at or above 4.0 ppt are the red ones
// Data: R2 `water/` (served as /data/water/...), written quarterly by .github/workflows/water.yml (pipeline/water/build-water.mjs). All of it is US federal government data: public domain.
// WORDING: no map text calls water "safe" or "unsafe": labels state the record ("3 health-based violations since Oct 2021").

export const WATER = {};

const US = [[-170, 17, -64, 72]];

WATER.LAYERS = {
  "tap-water": { cat: "hazards", label: "Tap Water", title: "Tap Water: Health-Based Violations by Water System (US)", region: US, ads: true },   // EPA SDWIS / ECHO: US government data, public domain
  pfas:        { cat: "hazards", label: "PFAS", title: "PFAS in Tap Water: EPA Test Results (US)", region: US, ads: true },                              // EPA UCMR 5: public domain
};
WATER.LAYER_FILES = { water: ["tap-water", "pfas"] };

WATER.PAGES = [
  { slug: "tap-water", title: "Tap Water Quality Map", seoTitle: "Tap Water Quality Map: US Water System Violations | Earthdar", menu: "Tap Water", cat: "hazards", tag: "US",
    description: "Tap water quality map of the United States: every community water system with the health-based violations EPA lists for the last 5 years. Free.",
    layers: ["tap-water"], extras: ["pfas"], view: { center: [-96, 38.5], zoom: 3.6 },
    keywords: "drinking water quality violations epa sdwis community water system utility lead copper coliform nitrate arsenic is my tap water safe consumer confidence report ccr city water by zip code address map" },
  { slug: "pfas-map", title: "PFAS in Tap Water Map", seoTitle: "PFAS Map: PFAS in US Tap Water by Water System | Earthdar", menu: "PFAS Map", cat: "hazards", tag: "US",
    description: "PFAS map of the United States: EPA test results for 29 PFAS in tap water, with PFOA and PFOS at or above the 4.0 ppt EPA limit marked. Free.",
    layers: ["pfas"], extras: ["tap-water"], view: { center: [-96, 38.5], zoom: 3.6 },
    keywords: "pfas forever chemicals pfoa pfos genx ppt ucmr 5 drinking water epa limit 4 ppt test results water system map by zip code in my tap" },
];

WATER.PRODUCTS = {
  tapwater: { label: "Tap Water", std: false, tip: "US water systems and their health-based violations of the last 5 years (EPA)", box: US, absorbs: { "tap-water": "self" } },
  pfas: { label: "PFAS", std: false, tip: "PFAS test results of US water systems, with the EPA 4.0 ppt limit for PFOA and PFOS marked", box: US, absorbs: { pfas: "self" } },
};
WATER.extendProducts = (PRODUCTS) => { Object.assign(PRODUCTS, WATER.PRODUCTS); };

WATER.CREDITS = {
  "tap-water": ["US EPA (SDWIS and the Water System Boundaries data)", "https://echo.epa.gov/tools/data-downloads"],
  pfas: ["US EPA, Unregulated Contaminant Monitoring Rule 5 (UCMR 5)", "https://www.epa.gov/dwucmr/occurrence-data-unregulated-contaminant-monitoring-rule"],
};

WATER.ABOUT = {
  "tap-water": "Every community water system in the United States, drawn as its service area (a dot when zoomed out). A system is colored by the number of health-based violations reported for it in the last 5 years: a limit exceeded (MCL), a treatment technique not met, or a disinfectant level exceeded. Click a system for its record, with dates, and a link to EPA's Consumer Confidence Report search. The map shows what states have reported to EPA and does not rate any water as safe or unsafe; most violations are fixed, and the utility's own report has the details. Service areas are approximate. Data from EPA, updated quarterly.",
  "pfas-map": "PFAS test results of US water systems from EPA's fifth Unregulated Contaminant Monitoring Rule (UCMR 5): 29 PFAS measured at the water plants from 2023 to 2025, in all systems serving more than 3,300 people and a sample of smaller ones. In April 2024 EPA set limits of 4.0 parts per trillion (ppt) for PFOA and PFOS, and 10 ppt for PFHxS, PFNA and GenX. In May 2026 EPA proposed to keep the PFOA and PFOS limits and move the date to meet them from 2029 to 2031, and to withdraw the other limits; those proposals were not final in what we could find. The red systems had a test result for PFOA or PFOS at or above 4.0 ppt. The limits apply to a yearly average at each entry point, so a single test result above a limit is not the same as a violation. Data from EPA.",
};
WATER.FAQ = {
  "tap-water": [
    ["Is my tap water safe to drink?", "Earthdar does not rate water as safe or unsafe. The map shows the health-based violations EPA lists for your water system in the last 5 years, with dates. Your utility's Consumer Confidence Report, sent every year, has the full list of what it tested and found."],
    ["Where does this tap water data come from?", "From EPA's Safe Drinking Water Information System (SDWIS), as reported by the states, through the ECHO data downloads. Service areas come from EPA's Water System Boundaries data. Both are US government data."],
    ["What is a health-based violation?", "A violation of a rule that protects health: a contaminant above its legal limit (MCL), a required treatment technique not followed, or a disinfectant level too high. Missed tests and late paperwork are not counted here."],
    ["How do I find my own water system?", "Pick your city on the tap water by city page, or zoom the map to your address and click the area. The name on your water bill is usually the utility."],
  ],
  "pfas-map": [
    ["What is the EPA limit for PFAS in drinking water?", "EPA's April 2024 rule set 4.0 parts per trillion (ppt) for PFOA and PFOS, and 10 ppt for PFHxS, PFNA and GenX (HFPO-DA). In May 2026 EPA proposed to keep the PFOA and PFOS limits and give systems until 2031, and to withdraw the other three; these were proposals in what we could find."],
    ["Does a red dot mean the water breaks the law?", "No. A red system had a test result for PFOA or PFOS at or above 4.0 ppt in EPA's UCMR 5 testing. The limit applies to a yearly average at each entry point, and the date to meet it is 2029 now (2031 if EPA's proposal becomes final). Read the utility's report for the current numbers."],
    ["Which water systems were tested?", "Every system serving more than 3,300 people, and a sample of about 800 smaller ones, from 2023 to 2025. A gray system has no UCMR 5 result and was not part of the testing."],
    ["Where does the PFAS data come from?", "From EPA's UCMR 5 occurrence data, final data set released in 2026. It is US government data."],
  ],
};
