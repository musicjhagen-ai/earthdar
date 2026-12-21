// The visible-pass pages: "ISS and Starlink Passes Tonight in <city>".
//   /satellite-passes            the hub (catalog page, tool "passes"): the passes for the visitor's place, and a link to every city
//   /satellite-passes/<city>     one page per city of src/sat-cities.js: the passes for that city, computed in the visitor's browser
//   /starlink-train              "What's that line of lights in the sky?" (catalog page, tool "train"): the Starlink launches that can be seen in the next nights
// All of them are static files made by build-pages.mjs from templates/passes.html. The numbers are NOT in the HTML: public/js/sat-view.js computes the passes in the
// browser (public/js/sat-engine.js + satellite.js) from the small orbit file /api/orbits (pipeline/sats/build-orbits.mjs, GitHub Actions, CelesTrak). What the HTML does
// carry, for the search engines and for a browser without scripts, is true and specific to the city: its coordinates, time zone, and how high the ISS, Tiangong
// and Hubble can ever climb in its sky (worked out here from the orbit tilt).
import { aboutHtml as copyParas } from "./copy-load.js";
import { articleHtml, articleOf } from "./article.js";
import { FAMILIES as FAM } from "./keep.js";
import { SAT_CITIES, SAT_GROUPS, SAT_INDEX, SAT_TZ_GUESS, nearest } from "./sat-cities.js";
import { PAGES } from "./catalog.js";
import { fitText } from "./events.js";

// satellite.js 6.0.2 (MIT) from cdnjs, pinned with its SRI (sha384 of the file cdnjs serves; its sha512 matches cdnjs's published value). 6.x has json2satrec, which the
// six-digit catalog numbers of 2026 need (TLE lines cannot carry them).
const SAT = { url: "https://cdnjs.cloudflare.com/ajax/libs/satellite.js/6.0.2/satellite.min.js", sri: "sha384-J3D70NIZSVUuhQbp4W22OKF/xNWQjCEXmLxpnBp4CNDaQ+TbS1mmDZ2W3wlgqpKj" };
export const DAYS = 10, TRAIN_DAYS = 3;
const SITES = { AFETR: "Cape Canaveral", KSCUT: "Kennedy Space Center", AFWTR: "Vandenberg", STARB: "Starbase" };   // CelesTrak SATCAT launch-site codes
const CREDIT = [["CelesTrak orbit data (Dr. T.S. Kelso)", "https://celestrak.org"], ["satellite.js (MIT license), computed in your browser", "https://github.com/shashwatak/satellite-js"]];

/* ---------- what the orbits say about a latitude ---------- */
// the highest a satellite on a circular orbit of this tilt and height can climb in the sky of a place at this latitude (best case): 90 inside the band the orbit covers
const maxEl = (lat, inc, h) => { const d = Math.max(0, Math.abs(lat) - inc) * Math.PI / 180; if (d === 0) return 90; const k = 6378 / (6378 + h); return Math.round(Math.atan((Math.cos(d) - k) / Math.sin(d)) * 180 / Math.PI); };
const REACH = { iss: [51.6, 420], tiangong: [41.5, 390], hubble: [28.5, 535] };
const reach = (k, lat) => maxEl(lat, REACH[k][0], REACH[k][1]);
const fmtLat = (lat) => Math.abs(lat).toFixed(1) + "° " + (lat >= 0 ? "N" : "S");
const fmtLon = (lon) => Math.abs(lon).toFixed(1) + "° " + (lon >= 0 ? "E" : "W");
const sub = (c) => [c.region, c.country].filter((x) => x && x !== c.name).join(", ") || c.country;
const cutTo = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");

/** how high a satellite climbs here, as a sentence part */
function reachText(k, name, lat, who) {
  const e = reach(k, lat);
  if (e >= 89) return who + " can pass straight overhead";
  if (e < 10) return who + " never gets above the 10° mark in the sky of " + name;
  return who + " climbs no higher than " + e + "° in the sky of " + name;
}

/* ---------- the text of the pages (the About block and the FAQ: collapsed under the page, as on every Earthdar map) ---------- */
function cityAbout(c) {
  const where = sub(c), lat = c.lat, ns = lat >= 0 ? "northern" : "southern", t = [];
  t.push(c.name + " (" + where + ") is at " + fmtLat(lat) + ", " + fmtLon(c.lon) + ", in the " + c.tz.replace(/_/g, " ") + " time zone. This page works out when the International Space Station (ISS), China's Tiangong station, the Hubble Space Telescope and Starlink satellites can be seen from " + c.name + " over the next " + DAYS + " nights. Everything is computed in your browser from orbit data that CelesTrak publishes and that Earthdar refreshes several times a day.");
  t.push("A pass counts as visible when the satellite is in sunlight, the sky is dark (the Sun is more than 6° below the horizon) and the satellite is at least 10° above the horizon; passes that never climb higher than 15° are left out, unless fewer than three passes reach that height, and then the limit is 10°. From " + c.name + " (" + ns + " hemisphere, " + fmtLat(lat) + "): " + reachText("iss", c.name, lat, "the ISS") + "; " + reachText("tiangong", c.name, lat, "Tiangong") + "; " + reachText("hubble", c.name, lat, "the Hubble Space Telescope") + ".");
  t.push("Heights are degrees above the horizon (90° is straight overhead) and directions are compass points. The small drawing of each pass shows its path across the sky as seen looking up, with north at the top and east on the left. Brightness is a magnitude: smaller numbers are brighter, −4 outshines every star and planet except Venus, and +4 is a faint star. Starlink brightness is a rough estimate.");
  return t;
}
function cityFaq(c) {
  const e = reach("iss", c.lat), et = reach("tiangong", c.lat), eh = reach("hubble", c.lat);
  return [
    ["When can I see the ISS from " + c.name + " tonight?", "The list at the top of this page gives every visible ISS pass over " + c.name + " for the next " + DAYS + " nights, with the start, highest point and end time in " + c.name + " local time, the direction it comes from and goes to, its height in the sky and its brightness. Go outside a few minutes early and face the direction where the pass starts."],
    ["Which way does the ISS move over " + c.name + "?", "The ISS always travels from west to east, so from " + c.name + " it rises in the west, southwest or northwest and sets in the east, southeast or northeast. It looks like a steady, bright, white light that does not blink, and a pass takes about four to six minutes."],
    ["How high does the ISS get over " + c.name + "?", e >= 89 ? "At " + fmtLat(c.lat) + " " + c.name + " lies inside the band that the ISS orbit covers (the orbit is tilted 51.6°), so a pass can go straight overhead. Most passes are lower; the list shows the height of each one." : e >= 10 ? "At " + fmtLat(c.lat) + " " + c.name + " is farther from the equator than the ISS ever flies (the orbit is tilted 51.6°), so the station stays low in the sky: at best about " + e + "° above the horizon." : "At " + fmtLat(c.lat) + " " + c.name + " is too far from the equator for the ISS (the orbit is tilted 51.6°): it never gets high enough in the sky to be listed here."],
    ["Can I see Tiangong or the Hubble Space Telescope from " + c.name + "?", (et >= 10 ? "Tiangong (orbit tilt 41.5°) can be seen from " + c.name + ", at best " + (et >= 89 ? "straight overhead" : "about " + et + "° above the horizon") + ". " : "Tiangong (orbit tilt 41.5°) stays below the horizon marks for " + c.name + " at " + fmtLat(c.lat) + ". ") + (eh >= 10 ? "The Hubble Space Telescope (tilt 28.5°) can be seen at best " + (eh >= 89 ? "straight overhead" : "about " + eh + "° above the horizon") + "." : "The Hubble Space Telescope (tilt 28.5°) is too far south of " + c.name + " to be listed.")],
    ["What is the line of lights over " + c.name + "?", "A straight line of evenly spaced lights moving across the sky is usually a train of Starlink satellites that were launched together. The Starlink rows on this page show the launches that can be seen from " + c.name + " in the next three nights; the Starlink train page explains what to look for."],
    ["How accurate are the times for " + c.name + "?", "The orbit data is a few hours old at most. For the ISS, Tiangong and Hubble the start and end times agreed with Heavens-Above to within 2 seconds and the brightness to about 0.2 magnitudes in our check of 86 passes; predictions drift a little more each day, so look again before an important night. Starlink brightness is a rough estimate."],
  ];
}
const HUB_ABOUT = [
  "Find out when the International Space Station (ISS), China's Tiangong station, the Hubble Space Telescope and Starlink satellites can be seen from where you are. Pick one of " + SAT_CITIES.length + " cities or press Locate: the page works out the passes for the next " + DAYS + " nights in your browser, from orbit data that CelesTrak publishes and that Earthdar refreshes several times a day. Your position is not saved or sent anywhere.",
  "A pass counts as visible when the satellite is in sunlight, the sky is dark (the Sun is more than 6° below the horizon) and the satellite is at least 10° above the horizon; passes that never climb higher than 15° are left out, unless fewer than three passes reach that height, and then the limit is 10°. Heights are degrees above the horizon (90° is straight overhead) and directions are compass points. The small drawing of each pass shows its path across the sky as seen looking up, with north at the top and east on the left.",
  "Brightness is a magnitude: smaller numbers are brighter, −4 outshines every star and planet except Venus, and +4 is a faint star. The ISS and Tiangong are the brightest; Hubble is fainter; Starlink figures are rough estimates.",
];
const HUB_FAQ = [
  ["How do I find the ISS tonight?", "Choose your city or press Locate and look at the Next line: it gives the time, direction and height of the next visible pass. Go outside a few minutes early, face the direction where the pass starts and look for a steady bright light that moves smoothly and does not blink like an aircraft."],
  ["Why is the ISS only visible after sunset or before sunrise?", "The ISS shines by reflected sunlight, and at 400 km up it is lit while the ground below is already dark, which is true only in the evening and the early morning. In the middle of the night it passes through the Earth's shadow, and in daylight the sky is too bright."],
  ["Is my location saved?", "No. Locate reads your device's position once, inside this page, to work out the passes. It is not stored, written into the address or sent to Earthdar or anyone else. Choosing a city sends nothing either."],
  ["Where does the data come from?", "Orbit data comes from CelesTrak. An automatic job reads it a few times a day and keeps a small copy on Earthdar, so your browser never asks CelesTrak. Positions are computed in your browser with the SGP4 model (satellite.js, MIT license)."],
  ["How accurate are the passes?", "For the ISS, Tiangong and Hubble the start and end times agreed with Heavens-Above to within 2 seconds and the brightness to about 0.2 magnitudes in our check of 86 passes. Predictions drift a little more each day, so look again before an important night."],
  ["What do the Starlink rows show?", "The satellites of the newest Starlink launches, which are still low enough to be bright. A train is a tight line of them seen together soon after launch; a string is the satellites of a launch that cross the sky one after another. Their brightness is a rough estimate."],
];
const TRAIN_ABOUT = [
  "A straight line of evenly spaced lights moving steadily across the sky, without blinking and without sound, is a train of Starlink satellites that were launched together. SpaceX releases dozens of them at once at about 300 to 350 km. For a few days to a few weeks they stay close together in a line, then spread out and climb to their working orbit near 550 km. While they are low they reflect enough sunlight to be seen with the naked eye shortly after sunset or before sunrise.",
  "This page shows which Starlink launches can be seen from your place in the next three nights, and the launch each one came from. Pick a city or press Locate. A train is a launch whose satellites are still packed in a line; a string is a launch whose satellites have spread out and cross the sky one after another. Your position is not saved or sent anywhere.",
  "The table of launches lists the newest Starlink launches with their date, launch site, number of satellites and height. Brightness figures for Starlink are rough estimates: the estimate for a batch just launched is about magnitude 3 when it passes high in the sky and 5 to 6 near the horizon, and it fades by about 1.3 magnitudes within two weeks as the satellites turn edge-on to the Sun.",
];
const TRAIN_FAQ = [
  ["What is the line of lights in the sky?", "Most likely a train of Starlink satellites, launched together by SpaceX and still flying in a line a few days or weeks after launch. They look like a string of bright stars moving steadily across the sky, all in the same direction, taking a few minutes from one horizon to the other."],
  ["Why do Starlink satellites look like a train?", "They are released together into the same orbit, one after another, and they keep that order. Seen from the ground the line of satellites passes overhead like cars on a track. As the satellites raise their orbits at different times, the line spreads out and the train is gone."],
  ["How long does a Starlink train last?", "One train is in view for about two to five minutes. The same launch can be seen as a train for a few days to a few weeks, and you can see it again about every 90 minutes on a different part of the Earth, but only near sunset or sunrise, when the sky is dark and the satellites are still in sunlight."],
  ["When is the best time to see a Starlink train?", "In the first days after a launch, in the hour after dark in the evening or the hour before dawn. Use the list on this page: it shows the start time, the direction it comes from and goes to, and how high it climbs."],
  ["Is it a UFO or an aircraft?", "Neither. An aircraft blinks, makes noise and does not travel in a line of a dozen or more lights. A satellite train glides silently and steadily, with no blinking, and the lights are evenly spaced."],
  ["Which launch is the train from?", "The table lists the newest Starlink launches with the date and the site; a launch marked Train is still packed together. A pass in the list names the launch it belongs to."],
  ["Why does the page show no train?", "Trains only last days to a few weeks after a launch, so on many nights no launch is packed together over your place. Launches that have spread out are listed as strings of single satellites when they are bright enough to see. Check again after the next Starlink launch."],
];

/* ---------- the pieces of a page ---------- */
const NOSCRIPT = (h, title, text, links) => '<noscript><p class="pp-wait">' + h.esc(title) + ". " + h.esc(text) + " This page needs JavaScript to compute the passes. " + links.map(([href, t]) => '<a href="' + href + '">' + h.esc(t) + "</a>").join(", ") + ".</p></noscript>";

function tabsHtml(mode) {
  if (mode === "train") return "";
  return '<div class="tabs pp-tabs" id="pp-tabs" role="group" aria-label="Object"><button type="button" data-f="all" aria-pressed="true" title="Everything that can be seen">All</button><button type="button" data-f="iss" aria-pressed="false" title="International Space Station">ISS</button><button type="button" data-f="tiangong" aria-pressed="false" title="Chinese space station">Tiangong</button><button type="button" data-f="starlink" aria-pressed="false" title="Starlink trains and single satellites from the newest launches">Starlink</button><button type="button" data-f="hubble" aria-pressed="false" title="Hubble Space Telescope">Hubble</button></div>';
}
function mainHtml(h, mode, place, noscript) {
  const where = place ? "<b>" + h.esc(place.name) + "</b><span>" + h.esc(place.sub) + "</span>" : "<b>&nbsp;</b><span>&nbsp;</span>";
  return '<main class="pass-page" id="passes" data-mode="' + mode + '">\n' +
    '  <aside class="ad-slot" data-slot="category" hidden></aside>\n' +
    '  <section class="pp-place" aria-label="Place">\n' +
    '    <div class="pp-bar"><button type="button" class="pp-loc" id="pp-loc" aria-pressed="false" title="Use my location (not saved)">Locate</button>' +
      '<div class="pp-find"><input type="search" id="pp-q" placeholder="Search a city" aria-label="Search a city" autocomplete="off" enterkeyhint="go"></div></div>\n' +
    '    <ul id="pp-res" hidden></ul>\n' +
    '    <div class="pp-where" id="pp-where" aria-live="polite">' + where + "</div>\n" +
    "  </section>\n" +
    '  <div class="pp-head">' + tabsHtml(mode) + '<p class="pp-data" id="pp-data"></p></div>\n' +
    '  <section class="pp-next" id="pp-next" aria-live="polite" hidden></section>\n' +
    '  <section class="pp-list" id="pp-list" aria-label="Passes"><p class="pp-wait">Computing</p></section>\n' +
    (mode === "train" ? '  <section class="pp-launches" aria-label="Latest Starlink launches"><h2>Latest launches</h2><div id="pp-launches"></div></section>\n' : "") +
    "  " + noscript + "\n</main>";
}
function config(mode, place, extra) {
  return JSON.stringify(Object.assign({ mode, place: place || null, days: DAYS, trainDays: TRAIN_DAYS, cities: SAT_INDEX, guess: SAT_TZ_GUESS, sites: SITES }, extra || {})).replace(/</g, "\\u003c");
}
const gearHtml = '<section class="part gear" data-gear="sky" hidden><h2>Gear <span class="paid">Paid links</span></h2><div class="tiles"></div></section><script src="/js/gear.js" defer></script>';
const aboutHtml = (h, about, faq) => '<section class="about" id="about"><details' + (about.join("").length > 900 ? " open" : "") + '><summary><h2>About this page</h2></summary><div class="about-in">' + copyParas(about, h.esc) +
  '<p class="data">Data from ' + CREDIT.map(([t, l]) => '<a href="' + l + '" rel="noopener">' + h.esc(t) + "</a>").join(", ") + ".</p>" +
  '<dl class="faq">' + faq.map(([q, a]) => "<dt class=\"tx\">" + h.esc(q) + "</dt><dd class=\"tx\">" + h.esc(a) + "</dd>").join("") + "</dl></div></details></section>";
const tilesOf = (h, list) => '<div class="tiles">' + list.map((q) => h.linkTile(q.href, q.name, q.tag, q.title)).join("") + "</div>";
const sec = (id, title, body) => '<section class="part" id="' + id + '"><h2>' + title + "</h2>" + body + "</section>";
const pageTile = (slug) => { const q = PAGES.find((x) => x.slug === slug); return q ? { href: "/" + slug, name: q.menu, tag: q.tag, title: q.description } : null; };
const RELATED = ["iss-tracker", "satellites", "starlink-train", "satellite-passes", "star-map", "stargazing", "aurora", "sunrise-sunset-moon", "rocket-launches", "moon-phase"];
const relatedHtml = (h, not) => sec("related", "Related maps", tilesOf(h, RELATED.filter((s) => s !== not).map(pageTile).filter(Boolean).slice(0, 8)));
const backNav = '<nav class="tabs back" aria-label="Back"><a href="#" data-top>Back to the top</a></nav>';
const cityTile = (c) => ({ href: "/satellite-passes/" + c.slug, name: c.name, tag: sub(c).split(", ")[0] === c.name ? c.country : sub(c).split(", ")[0], title: "ISS and Starlink passes in " + c.name });

function frame(h, o) {
  return h.fill(h.tpl("passes.html"), {
    MARK: h.MARK, HEAD: h.head({ title: o.seoTitle, description: o.description, path: o.path, jsonld: { "@context": "https://schema.org", "@graph": o.graph }, og: o.og || "iss-tracker", ogAlt: o.title + " on Earthdar",
      extra: ['<link rel="preconnect" href="https://cdnjs.cloudflare.com" crossorigin>'] }),
    BRAND: h.BRAND, TITLE: h.esc(o.title), MAIN: o.main, BELOW: o.below, FOOT: h.FOOT, MENU: h.menu("satellite-passes", null, false), CONFIG: o.config, SAT_URL: SAT.url, SAT_SRI: SAT.sri, TAIL: h.tail(true),
  });
}
const webPage = (h, u, name, description, extra) => Object.assign({ "@type": "WebPage", "@id": u + "#page", url: u, name, description, isPartOf: { "@type": "WebSite", name: h.SITE.name, url: h.SITE.origin + "/" }, breadcrumb: { "@id": u + "#crumbs" } }, extra || {});
const app = (u, name) => ({ "@type": "WebApplication", "@id": u + "#app", name, url: u, applicationCategory: "EducationalApplication", operatingSystem: "Any", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } });

/* ---------- the hub (/satellite-passes) and the Starlink train page (/starlink-train): catalog tool pages ---------- */
export function satPage(p, h) {
  const u = h.url("/" + p.slug), train = p.tool === "train", cat = h.CATEGORIES.find((c) => c.slug === p.cat);
  const art = articleOf(p.slug), about = train ? TRAIN_ABOUT : HUB_ABOUT, faq = art ? art.faq : train ? TRAIN_FAQ : HUB_FAQ;
  const noscript = NOSCRIPT(h, p.title, p.description, [["/satellite-passes", "Satellite passes"], ["/starlink-train", "Starlink train"], ["/iss-tracker", "ISS tracker"]]);
  const groups = !FAM.satCities ? "" : SAT_GROUPS.map((g) => sec("cities-" + g.toLowerCase().replace(/[^a-z]+/g, "-"), h.esc(g) + " <span class=\"ct\">" + SAT_CITIES.filter((c) => c.group === g).length + "</span>", tilesOf(h, SAT_CITIES.filter((c) => c.group === g).map(cityTile)))).join("");
  const below = '<div class="below" id="below">' + (train ? "" : groups) + (art ? articleHtml(p.slug, h.esc, '<p class="data">Data from ' + CREDIT.map(([t, l]) => '<a href="' + l + '" rel="noopener">' + h.esc(t) + "</a>").join(", ") + ".</p>") + gearHtml : gearHtml + aboutHtml(h, about, faq)) + (train ? sec("cities", "Passes by city", tilesOf(h, SAT_CITIES.slice().sort((a, b) => b.pop - a.pop).slice(0, 24).map(cityTile))) : "") + relatedHtml(h, p.slug) + backNav + "</div>";
  const graph = [
    webPage(h, u, p.title, p.description, { mainEntity: { "@id": u + "#app" } }), app(u, p.title),
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], [cat.name, h.url("/" + cat.slug)], [p.title, u]]), h.faqLd(u, faq),
    train || !FAM.satCities ? null : { "@type": "ItemList", "@id": u + "#cities", name: "Cities with visible-pass pages", itemListElement: SAT_CITIES.map((c, i) => ({ "@type": "ListItem", position: i + 1, url: h.url("/satellite-passes/" + c.slug), name: "ISS and Starlink passes in " + c.name })) },
  ].filter(Boolean);
  return frame(h, { seoTitle: p.seoTitle, description: p.description, path: "/" + p.slug, title: p.title, graph, main: mainHtml(h, train ? "train" : "hub", null, noscript), below, config: config(train ? "train" : "hub", null), og: train ? "satellites" : "iss-tracker" });
}

/* ---------- one page per city ---------- */
function cityPage(c, h) {
  const path = "/satellite-passes/" + c.slug, u = h.url(path), place = { slug: c.slug, name: c.name, sub: sub(c), lat: c.lat, lon: c.lon, alt: c.alt, tz: c.tz };
  const title = "ISS and Starlink Passes Tonight in " + c.name;
  const seoTitle = fitText([title + " | Earthdar", title, "ISS and Starlink Passes in " + c.name + " | Earthdar", "ISS Passes in " + c.name + " | Earthdar"], 60);
  const description = fitText([
    "Visible ISS, Tiangong, Hubble and Starlink passes over " + c.name + ", " + sub(c) + ": start, highest point and end time, direction and brightness for the next " + DAYS + " nights.",
    "Visible ISS, Tiangong, Hubble and Starlink passes over " + c.name + ": time, direction, height and brightness for the next " + DAYS + " nights.",
    "ISS and Starlink passes over " + c.name + " for the next " + DAYS + " nights: time, direction, height and brightness.",
  ], 155);
  const about = cityAbout(c), faq = cityFaq(c), near = nearest(c, 8);
  const noscript = NOSCRIPT(h, title, "ISS, Tiangong, Hubble and Starlink passes over " + c.name + " (" + fmtLat(c.lat) + ", " + fmtLon(c.lon) + ", time zone " + c.tz + ").", [["/satellite-passes", "All cities"], ["/starlink-train", "Starlink train"], ["/iss-tracker", "ISS tracker"]]);
  const below = '<div class="below" id="below">' + sec("nearby", "Nearby cities", tilesOf(h, near.map(cityTile))) + gearHtml + aboutHtml(h, about, faq) + relatedHtml(h, "") + backNav + "</div>";
  const cat = h.CATEGORIES.find((x) => x.slug === "space");
  const graph = [
    webPage(h, u, title, description, { mainEntity: { "@id": u + "#app" }, about: { "@type": "Place", name: c.name, address: { "@type": "PostalAddress", addressRegion: c.region || undefined, addressCountry: c.cc || c.country }, geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lon } } }),
    app(u, title),
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], [cat.name, h.url("/" + cat.slug)], ["Satellite passes", h.url("/satellite-passes")], [c.name, u]]), h.faqLd(u, faq),
  ];
  return frame(h, { seoTitle, description, path, title, graph, main: mainHtml(h, "city", place, noscript), below, config: config("city", place) });
}
/** [[relative file, html]] for every city page, plus the compact city index (also written as a file for anything that wants it) */
export function satCityPages(h) {
  return SAT_CITIES.map((c) => ["satellite-passes/" + c.slug + ".html", cityPage(c, h)]);
}
/** sitemap entries of the city pages: item(loc, file, priority) is build-pages.mjs's own */
export const satSitemapItems = (item) => SAT_CITIES.map((c) => item("/satellite-passes/" + c.slug, "satellite-passes/" + c.slug + ".html", "0.6"));

/** the strip of links under the ISS tracker and the Satellites map (build-pages.mjs puts it where the event links go) */
export const SAT_LINK_PAGES = { satellites: 1, "iss-tracker": 1 };
export function satLinks(slug, linksHtml) {
  if (!SAT_LINK_PAGES[slug]) return "";
  return linksHtml([["/satellite-passes", "ISS passes tonight"], ["/starlink-train", "Starlink train"], ["/satellite-passes/new-york-city", "New York passes"], ["/satellite-passes/london", "London passes"]], "Passes");
}
