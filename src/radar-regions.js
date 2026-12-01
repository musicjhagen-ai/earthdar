// Regional weather radar pages (/us-weather-radar, /uk-weather-radar ...) and the radar source of every country that has a city page.
// Used by src/catalog.js (turns REGIONS into map pages in the "Radar by Country" category) and by build-pages.mjs / tools/build-cities.mjs
// (a city page names the radar source of its country and links to its country page).
//
// REGION  slug, name (what people search: "US", "Germany"), cc (ISO country codes the page covers), view {center, zoom},
//         extras (layer ids offered besides the radar; the warnings layer of the country comes first), kind ("ground" = ground radar in
//         the LibreWXR composite, "satellite" = no open national radar feed, rain is a satellite estimate), source (plain-English radar source),
//         hd (true when the HD radar layer covers it), facts (one or two sentences for the About section), keywords (search words for the tile filter)
// Radar coverage was checked against research/weather-sources.md (LibreWXR sources) and public/js/layers/hdradar.js (HD radar: US, Canada, Germany, Japan).

const SAT = "a satellite-based rain estimate from NOAA (no open national ground-radar feed is available to us)";
const OPERA = "the EUMETNET OPERA composite of the national weather radars of Europe";

export const REGIONS = [
  { slug: "us-weather-radar", name: "US", long: "the United States", cc: ["US"], kind: "ground", hd: true, view: { center: [-97, 38.5], zoom: 3.7 },
    extras: ["hdradar", "alerts", "nowcast", "forecast"],
    source: "the NOAA / National Weather Service NEXRAD network (the MRMS national composite, used by the HD radar layer) and the LibreWXR composite",
    facts: "The United States has about 160 NEXRAD Doppler radars run by the National Weather Service; their combined picture is public domain data.",
    keywords: "usa united states america noaa nws nexrad mrms doppler tornado" },
  { slug: "canada-weather-radar", name: "Canada", long: "Canada", cc: ["CA"], kind: "ground", hd: true, view: { center: [-95, 52], zoom: 3.1 },
    extras: ["hdradar", "ca-alerts", "nowcast", "forecast"],
    source: "Environment and Climate Change Canada's national radar network (1 km HD radar layer) and the LibreWXR composite",
    facts: "Environment and Climate Change Canada publishes a 1 km national radar composite under the Open Government Licence - Canada.",
    keywords: "canada eccc ontario quebec alberta british columbia toronto vancouver" },
  { slug: "mexico-weather-radar", name: "Mexico", long: "Mexico", cc: ["MX"], kind: "satellite", hd: false, view: { center: [-102, 23.5], zoom: 4.6 },
    extras: ["nowcast", "satrain", "forecast", "storms"],
    source: SAT,
    facts: "Mexico's national weather service does not publish its radar images as an open map feed, so this map shows a satellite-based rain estimate.",
    keywords: "mexico cancun monterrey guadalajara hurricane radar meteorologico" },
  { slug: "brazil-weather-radar", name: "Brazil", long: "Brazil", cc: ["BR"], kind: "satellite", hd: false, view: { center: [-53, -14], zoom: 3.6 },
    extras: ["nowcast", "satrain", "forecast", "satellite"],
    source: SAT,
    facts: "Brazil's national radar images are not available to us as an open map feed, so this map shows a satellite-based rain estimate.",
    keywords: "brazil brasil sao paulo rio radar meteorologico chuva" },
  { slug: "uk-weather-radar", name: "UK", long: "the United Kingdom", cc: ["GB"], kind: "ground", hd: false, view: { center: [-3.5, 54.3], zoom: 4.7 },
    extras: ["uk-warnings", "ie-warnings", "uk-floods", "nowcast", "forecast"],
    source: "the UK and Irish national radars as part of " + OPERA,
    facts: "Rain over the British Isles is seen by the national weather radars of the Met Office and Met Eireann, merged into the European OPERA composite.",
    keywords: "uk gb united kingdom britain england scotland wales northern ireland met office london rain radar" },
  { slug: "ireland-weather-radar", name: "Ireland", long: "Ireland", cc: ["IE"], kind: "ground", hd: false, view: { center: [-8, 53.3], zoom: 5.8 },
    extras: ["ie-warnings", "uk-warnings", "nowcast", "forecast"],
    source: "the Met Eireann radars as part of " + OPERA,
    facts: "Met Eireann's national radars are merged into the European OPERA composite shown here.",
    keywords: "ireland dublin cork galway met eireann" },
  { slug: "europe-weather-radar", name: "Europe", long: "Europe", cc: ["AT", "BE", "CH", "CZ", "DK", "FI", "GR", "HU", "NO", "PL", "PT", "SE", "SK"], kind: "ground", hd: false, view: { center: [12, 51], zoom: 3.5 },
    extras: ["hdradar", "uk-warnings", "ie-warnings", "nowcast", "forecast"],
    source: OPERA,
    facts: "EUMETNET OPERA merges the national weather radars of about 30 European countries into one picture.",
    keywords: "europe european eu opera eumetnet rain radar france spain italy poland sweden norway finland" },
  { slug: "germany-weather-radar", name: "Germany", long: "Germany", cc: ["DE"], kind: "ground", hd: true, view: { center: [10.4, 51.1], zoom: 5.3 },
    extras: ["hdradar", "nowcast", "forecast"],
    source: "the Deutscher Wetterdienst (DWD) radar network (1 km HD radar layer) and the LibreWXR composite",
    facts: "The Deutscher Wetterdienst publishes its national precipitation radar composite as open data.",
    keywords: "germany deutschland dwd berlin munich hamburg wetter radar regenradar" },
  { slug: "france-weather-radar", name: "France", long: "France", cc: ["FR"], kind: "ground", hd: false, view: { center: [2.4, 46.6], zoom: 5.1 },
    extras: ["nowcast", "forecast", "hdradar"],
    source: "the Meteo-France radars as part of " + OPERA,
    facts: "Meteo-France's national radar network is merged into the European OPERA composite shown here.",
    keywords: "france paris lyon marseille meteo france radar pluie" },
  { slug: "italy-weather-radar", name: "Italy", long: "Italy", cc: ["IT"], kind: "ground", hd: false, view: { center: [12.5, 42.4], zoom: 5.1 },
    extras: ["nowcast", "forecast", "satrain"],
    source: "the Italian national radars as part of " + OPERA,
    facts: "Italian radar data is merged into the European OPERA composite shown here.",
    keywords: "italy italia rome milan naples meteo radar pioggia" },
  { slug: "spain-weather-radar", name: "Spain", long: "Spain", cc: ["ES"], kind: "ground", hd: false, view: { center: [-3.7, 40], zoom: 5.2 },
    extras: ["nowcast", "forecast", "satrain"],
    source: "the AEMET radars as part of " + OPERA,
    facts: "The radars of Spain's weather agency AEMET are merged into the European OPERA composite shown here.",
    keywords: "spain espana madrid barcelona aemet radar lluvia" },
  { slug: "netherlands-weather-radar", name: "Netherlands", long: "the Netherlands", cc: ["NL"], kind: "ground", hd: false, view: { center: [5.3, 52.2], zoom: 6.6 },
    extras: ["nowcast", "forecast"],
    source: "the KNMI radars as part of " + OPERA,
    facts: "The Dutch weather service KNMI radars are merged into the European OPERA composite shown here.",
    keywords: "netherlands holland amsterdam rotterdam knmi buienradar regenradar" },
  { slug: "japan-weather-radar", name: "Japan", long: "Japan", cc: ["JP"], kind: "ground", hd: true, view: { center: [137, 37], zoom: 4.6 },
    extras: ["hdradar", "nowcast", "forecast", "storms"],
    source: "the Japan Meteorological Agency (JMA) radar network (HD radar layer) and the LibreWXR composite",
    facts: "The Japan Meteorological Agency publishes a high-resolution precipitation nowcast built from its radar network.",
    keywords: "japan tokyo osaka kyoto jma typhoon radar" },
  { slug: "taiwan-weather-radar", name: "Taiwan", long: "Taiwan", cc: ["TW"], kind: "ground", hd: false, view: { center: [120.9, 23.7], zoom: 6.6 },
    extras: ["nowcast", "forecast", "storms"],
    source: "the Central Weather Administration (CWA) radar composite via the LibreWXR composite",
    facts: "Taiwan's Central Weather Administration publishes its radar composite as open government data.",
    keywords: "taiwan taipei kaohsiung cwa typhoon" },
  { slug: "philippines-weather-radar", name: "Philippines", long: "the Philippines", cc: ["PH"], kind: "ground", hd: false, view: { center: [122, 12.5], zoom: 4.9 },
    extras: ["nowcast", "forecast", "storms"],
    source: "the PAGASA radar network via the LibreWXR composite",
    facts: "PAGASA, the Philippine weather service, radar images are part of the LibreWXR composite.",
    keywords: "philippines manila pagasa typhoon cebu davao" },
  { slug: "malaysia-weather-radar", name: "Malaysia", long: "Malaysia", cc: ["MY"], kind: "ground", hd: false, view: { center: [109, 4], zoom: 5.3 },
    extras: ["sg-rain", "nowcast", "forecast"],
    source: "the Malaysian Meteorological Department (MET Malaysia) radar composite via the LibreWXR composite",
    facts: "MET Malaysia's radar composite is part of the LibreWXR composite and also covers Singapore.",
    keywords: "malaysia kuala lumpur johor penang met malaysia singapore" },
  { slug: "australia-weather-radar", name: "Australia", long: "Australia", cc: ["AU"], kind: "satellite", hd: false, view: { center: [134, -26], zoom: 3.6 },
    extras: ["au-fires", "au-quakes", "nowcast", "satrain", "forecast"],
    source: SAT,
    facts: "The Bureau of Meteorology does not allow its radar to be reused on other websites, so this map shows a satellite-based rain estimate instead of Bureau radar.",
    keywords: "australia sydney melbourne brisbane perth adelaide bom nsw victoria queensland" },
  { slug: "india-weather-radar", name: "India", long: "India", cc: ["IN"], kind: "satellite", hd: false, view: { center: [80, 22.5], zoom: 4.1 },
    extras: ["in-alerts", "nowcast", "satrain", "forecast", "storms"],
    source: SAT,
    facts: "India's radar images are not published as an open map feed, so this map shows a satellite-based rain estimate with official alerts.",
    keywords: "india imd delhi mumbai bangalore chennai kolkata monsoon cyclone doppler" },
];

/** radar facts for a city page by country code: { region (the page that covers it), kind, source }. Countries not listed here have no city pages. */
const OTHER = {
  SG: { page: "malaysia-weather-radar", kind: "ground", source: "the MET Malaysia radar composite via the LibreWXR composite" },
};
export function radarOf(cc) {
  const r = REGIONS.find((x) => x.cc.includes(cc));
  if (r) return { page: r.slug, kind: r.kind, source: r.source, hd: r.hd, region: r };
  return OTHER[cc] ? Object.assign({ hd: false, region: null }, OTHER[cc]) : null;
}
export const regionBySlug = (slug) => REGIONS.find((r) => r.slug === slug);
