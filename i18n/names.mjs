// Stable keys and context notes for the strings that come from the catalog and from the page chrome.
// A string the page scan finds that is not named here gets an automatic key (p.<fingerprint>); a named one keeps its key when its text changes,
// so a changed English text is then "stale" (retranslate it) and not "new". The key of a string never needs to be written by hand.

import { normalize } from "./core.mjs";
import { LAYER_INFO } from "../src/layer-info/index.js";   // the cards under a map: what a layer shows, where it is from, how it works

/** the page chrome (templates/*.html, build-pages.mjs, src/*-pages.js): key -> [English, note for the translator] */
export const CHROME = {
  "chrome.maps": ["Maps", "Button in the top bar that opens the menu of all maps. Short, one word."],
  "chrome.search_place": ["Search a place", "Placeholder and label of the place search box (a city, a town)."],
  "chrome.find_map": ["Find a map", "Placeholder of the box that filters the list of maps."],
  "chrome.find_map_or_place": ["Find a map or place", "Placeholder of the search box on the home page."],
  "chrome.close": ["Close", "Button label (an X) that closes a window or panel."],
  "chrome.back": ["Back", "Button label that goes one step back."],
  "chrome.details": ["Details", "Label of the side panel that shows details of a clicked thing."],
  "chrome.layers": ["Layers", "Label of the list of data layers (rain, wind, ...) at the left of the map."],
  "chrome.menu": ["Menu", "Label of the main navigation."],
  "chrome.categories": ["Categories", "Label of the strip of categories (Weather, Hazards, Space ...)."],
  "chrome.more": ["More", "Label of the footer links."],
  "chrome.no_maps_match": ["No maps match", "Shown when the map filter finds nothing."],
  "chrome.back_to_map": ["Back to the map", "Link under a map page that scrolls up to the map."],
  "chrome.about_map": ["About this map", "Heading of the closed text section under a map. The text itself stays English."],
  "chrome.layerinfo": ["What you are looking at", "Heading of the section under a map with one card for each data layer that is switched on."],
  "chrome.li_what": ["What it shows", "Small label over the first line of a layer card: what the layer shows. Short."],
  "chrome.li_from": ["Where it is from", "Small label over the second line of a layer card: the source of the data. Short."],
  "chrome.li_how": ["How it works", "Small label over the third line of a layer card: how the layer works on the map. Short."],
  "chrome.related": ["Related maps", "Heading of the list of similar maps under a map."],
  "chrome.terms": ["Terms", "Footer link: terms of use."],
  "chrome.privacy": ["Privacy", "Footer link: privacy policy."],
  "chrome.sources": ["Sources", "Footer link: where the data comes from."],
  "chrome.api": ["API", "Footer link to the developer API page. Keep API."],
  "chrome.language": ["Language", "Label of the language menu (the menu itself shows each language in its own name)."],
  "chrome.world_radar": ["World radar", "Link to the world weather radar map."],
  "chrome.all_maps": ["All maps", "Link to the home page with every map."],
  "chrome.events": ["Events", "Label of a strip of links to event pages under a map (storm seasons, eclipses ...)."],
  "chrome.use_location": ["Use my location", "Button that centers on the visitor's position."],
};

/** every string of the catalog, named: Map(normalized English -> { key, note }); the first name of a text wins */
export function namedStrings({ SITE, CATEGORIES, PAGES, LAYERS }) {
  const map = new Map();
  const add = (key, en, note) => { if (typeof en !== "string" || !en) return; const { norm } = normalize(en); if (!map.has(norm)) map.set(norm, { key, note }); };
  for (const [key, [en, note]] of Object.entries(CHROME)) add(key, en, note);
  add("site.seo_title", SITE.seoTitle, "Title of the home page (browser tab, search results). At most 60 characters if possible.");
  add("site.seo_description", SITE.seoDescription, "Meta description of the home page (search result snippet), about 150 characters.");
  add("site.tagline", SITE.tagline, "Short slogan of the site.");
  add("site.summary", SITE.summary, "One-line summary of the site.");
  for (const c of CATEGORIES) {
    add("cat." + c.slug + ".name", c.name, "Name of a category tab.");
    add("cat." + c.slug + ".h1", c.h1, "Main heading (H1) of the category page; it decides which searches the page ranks for.");
    add("cat." + c.slug + ".seo_title", c.seoTitle, "Title of the category page (browser tab, search results). At most 60 characters if possible.");
    add("cat." + c.slug + ".description", c.description, "Meta description and intro line of the category page.");
  }
  for (const p of PAGES) {
    add("page." + p.slug + ".title", p.title, "Main heading (H1) of a map page; it decides which searches the page ranks for.");
    add("page." + p.slug + ".menu", p.menu, "Short name of the map in the menu tile (2-3 words).");
    add("page." + p.slug + ".tag", p.tag, "One short word on the menu tile.");
    add("page." + p.slug + ".seo_title", p.seoTitle || p.title + " | Earthdar","Title of the map page (browser tab, search results). At most 60 characters if possible.");
    add("page." + p.slug + ".description", p.description, "Meta description of the map page and the tooltip of its menu tile (one plain sentence).");
  }
  for (const [id, L] of Object.entries(LAYERS)) {
    add("layer." + id + ".label", L.label, "Short name of a data layer in the layer list (2-3 words).");
    add("layer." + id + ".title", L.title, "Full name of a data layer.");
  }
  const NOTE = { what: "what the layer shows and how to read its colors or symbols", from: "where the data comes from and how often it updates", how: "how the layer works on the map" };
  for (const [id, i] of Object.entries(LAYER_INFO)) for (const f of ["what", "from", "how"]) add("info." + id + "." + f, i[f], "Card text under a map for the data layer " + id + ": " + NOTE[f] + ". Plain, friendly, short. Keep provider names (NOAA, NASA, GFS ...) as they are.");
  return map;
}
