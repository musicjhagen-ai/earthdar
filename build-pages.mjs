// Builds every page of the site as a STATIC file, so the Worker only ever runs for /api/* and /data/* (the free Workers plan allows 100,000
// Worker requests a day; static files are free and unlimited).
//   node build-pages.mjs        (npm run build)
// Reads src/catalog.js (maps and categories), src/radar-regions.js (country radar pages), src/cities.js (city radar pages), src/seo.js (About text,
// FAQ, credits) and templates/*.html and writes into public/:
//   index.html                 the landing page: search box and the full menu of maps, no map, nothing live
//   <category>.html            one page per category (weather.html -> /weather)
//   <slug>.html                one page per map (radar.html -> /radar); the Workers asset router serves /radar from radar.html with no redirect
//   radar/<city>.html          one page per city (/radar/london): the map zoomed to the city, a live forecast table and nearby cities
//   radar/cities.html          the list of every city page, by country
//   404.html                   shown (with status 404) for every unknown address: wrangler.toml has not_found_handling = "404-page"
//   meteor-showers/<shower>-<year>.html, solar-eclipses/<date>.html, lunar-eclipses/<date>.html   one page per sky event (src/sky-events.js),
//                              plus the hubs meteor-showers/calendar.html and solar-eclipses/upcoming.html
//   src/generated/shells.js    the page shells of the Worker-served event pages (/hurricanes/<year>/<name>, /earthquakes/<...>, their hubs):
//                              each page kind rendered once with @@TOKEN@@ placeholders that src/events-route.js fills from R2 (src/events.js fillShell)
//   sitemap.xml (+ sitemap-pages.xml, sitemap-cities-N.xml when there are more than 1000 addresses), robots.txt, manifest.webmanifest
// Generated pages start with a marker comment; a generated page whose map was removed from the catalog is deleted on the next build.
// Hand-written pages (api.html, sources.html, terms.html, privacy.html) are never touched. lastmod dates come from seo-lastmod.json (a page's date moves only
// when its content changes).

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { SITE, CATEGORIES, LAYERS, LAYER_FILES, PAGES, ALL_PAGES, pagesIn, homeOf, boxesOf } from "./src/catalog.js";
import { CITIES } from "./src/cities.js";
import { FAMILIES as FAM, WORKER_PAGES, isReleased, releasedIn } from "./src/keep.js";
import { loadHubCopy } from "./src/hub-copy.js";   // content/hubs/*.json: the text of the hub pages and the home page
import { articleHtml, articleOf, waits, withoutArticles } from "./src/article.js";   // content/articles/<slug>.json: the researched article of a page
import { applyCopy, aboutHtml as copyParas, OWN } from "./src/copy-load.js";   // content/copy/<slug>.json: the text written for one page   // which page families are built (src/keep.js)
import { REGIONS, radarOf, regionBySlug } from "./src/radar-regions.js";
import { CREDITS, ABOUT, FAQ, KIND_TEXT } from "./src/seo.js";
import { pageProducts, layersOf } from "./src/products.js";
import { LAYER_INFO } from "./src/layer-info/index.js";   // what each layer shows, where its data is from and how it works: the cards under the map (public/js/layer-info.js shows the ones that are on)
import { linksHtml } from "./src/events.js";
import { yearsNow, meteorEvents, meteorPage, solarEvents, solarPage, lunarEvents, lunarPage, meteorHub, eclipseHub } from "./src/sky-events.js";
import { feedLinks } from "./src/today.js";   // Today on Earth: the Atom feed links in the <head> of the pages that have a feed (the page shell is in shells() below)
import { skyPage } from "./src/sky-pages.js";   // the Space tool pages that are not maps (a catalog page with `tool`): Solar System, Moon Phase
import { techPages, techLinksFor, TECH_DIRS, ARTICLES } from "./src/tech-pages.js";   // /technology and /technology/<slug>: About the technology articles
import { waterPages, WATER_DIRS, WATER_LINKS } from "./src/water-pages.js";   // /tap-water/<city>-<st> and their hub
import { auroraPages, AURORA_DIRS, AURORA_LINKS } from "./src/aurora-pages.js";   // /northern-lights/<city>, /southern-lights/<city> and their hubs
import { gardenPages, GARDEN_DIRS, GARDEN_LINKS } from "./src/garden-pages.js";   // /growing-zone/<city> and its hub (the maps: src/garden.js)
import { CITIES as ECL27_CITIES, cityPage as eclipse27CityPage, hubData as eclipse27HubData, ECLIPSE2027_ADDRESSES } from "./src/eclipse2027-pages.js";   // /solar-eclipses/2027-08-02/<city>
import { SEASONAL } from "./src/seasonal.js";
import { SEVERE } from "./src/severe.js";   // the severe weather outlook page: its Gear kit, the links to it from related maps and the static category table under the map
import { belowHtml, backlinks, extremesHub, HUB } from "./src/seasonal-pages.js";   // White Christmas, Snowfall and the Extremes pages (catalog entries: src/seasonal.js)
import { satCityPages, satSitemapItems, satLinks } from "./src/sat-pages.js";   // the visible-pass pages: /satellite-passes/<city> (the hub and /starlink-train are catalog pages)
import { CAMERAS } from "./src/cameras.js";   // speed camera and license plate camera pages: the layers, the BACKLINKS
import { cameraPages, cameraLinks, CAMERA_DIRS } from "./src/cameras-pages.js";   // /speed-cameras/<city>, /license-plate-cameras/<city> and their hubs
import { timediffPages } from "./src/timediff-pages.js";   // the meeting planner, /time-difference/<a>-<b>, the weather unit converter
import { timezonePages, timezoneLinks, TIME_DIRS } from "./src/timezone-pages.js";
import { astroPages, astroLinks, ASTRO_DIRS } from "./src/astro-pages.js";   // /sunrise-sunset/<city>, /sky-tonight/<city>, /fishing-times/<city> and their hubs   // /time/<city> and the hub /time/cities
import { searchIndex } from "./src/search-index.js";   // public/search-index.json: every English page, for the search box
import { createI18n } from "./i18n/build.mjs";   // translated copies of the pages in the scope of i18n/config.mjs (public/<lang>/...), hreflang links, language menu

const root = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(root, "public");
const MARK = "<!-- generated by build-pages.mjs from src/catalog.js and templates/: edit those, not this file -->";
const MAPLIBRE = {
  version: "5.24.1",
  js: "sha384-I6Q87++ws3qiBLyL8YFRsoR3jNzxtn/yHxvP4sszVuUr+z7k0zCAsxIDV7omolzw",
  css: "sha384-uTttxo/aOKbdE5RlD/SPzSDoDmNvGlUYPjONi2MN/b7c9HPSvW07OIuyP7uL6jxK",
};
const SATJS = "sha384-e6V1JVpc+kVNTxT0gEOla7yL4c92Romsw7itPoipfzHbEjzUwPhTv6oeVDMHHzqT";
const SITEMAP_MAX = Number(process.env.SITEMAP_MAX) || 1000;   // more addresses than this: a sitemap index plus several sitemaps

const FILE_OF = {};
for (const [f, ids] of Object.entries(LAYER_FILES)) for (const id of ids) FILE_OF[id] = f;
for (const id of Object.keys(LAYERS)) if (!FILE_OF[id]) throw new Error("no script file for layer " + id);
// load order: regions.js before the regional files; wind.js before indices.js; the radar protocol before radar
const ORDER = ["radar", "hdradar", "gibs", "air", "fire", "forecast", "hazards", "severe", "hazards2", "warnings", "space", "space2", "quakes", "flights", "transport", "cameras", "aviation", "wind", "indices", "airfc", "snow", "noaa-services",
  "atlas", "geotools", "flighttools", "places", "statestats", "worldstats", "waterclimate", "health", "hazardhistory", "outdoors", "energy", "civic", "elections", "ocean", "ocean-tides", "tides-world", "ocean-gibs", "niche", "radio", "reference", "regions", "uk", "oceania", "japan", "australia", "asia-english", "africa", "terrain", "stations", "rivers", "xmas", "extremes", "water", "garden", "lightning", "europe"];
const REGIONAL_FILES = new Set(["uk", "oceania", "asia-english", "africa", "japan", "australia"]);

const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
// The live strip (public/js/ticker.js: the newest earthquakes, read from USGS by the visitor's browser, so it costs nothing) is on the home page and the four hubs only: tpl(name, true).
// Every other page (the technology notes and so on) is built without it: its markup, stylesheet and script are cut out of the template.
const noTicker = (s) => s.replace(/^[^\n]*<div class="ticker" id="ticker"[^\n]*\n/m, "").replace(/<link rel="stylesheet" href="\/css\/ticker\.css">\n?/, "").replace(/<script src="\/js\/ticker\.js" defer><\/script>\n?/, "");
const tpl = (name, live) => { const s = fs.readFileSync(path.join(root, "templates", name), "utf8"); return live ? s : noTicker(s); };
const fill = (t, vars) => t.replace(/\{\{(\w+)\}\}/g, (m, k) => { if (!(k in vars)) { if (k === "TEXT") return ""; throw new Error("template variable missing: " + k); } return vars[k]; });   // TEXT (the hub text) is optional
const url = (p) => SITE.origin + p;
const exists = (rel) => fs.existsSync(path.join(OUT, rel));
const must = (ok, msg) => { if (!ok) throw new Error(msg); };
const cut = (s, n) => (s.length <= n ? s : s.slice(0, n - 1).replace(/\s+\S*$/, "") + "…");

const LAYER_OWNERS = new Map();   // layer id -> the built pages that list it as one of their own layers, in catalog order
for (const p of PAGES) for (const id of p.layers || []) { if (!LAYER_OWNERS.has(id)) LAYER_OWNERS.set(id, []); LAYER_OWNERS.get(id).push(p.slug); }
const HUB_PATHS = new Set(["/about", "/sources", "/privacy", "/terms", "/contact", "/technology/"].concat(FAM.tech ? ARTICLES.map((a) => "/technology/" + a.slug) : [], PAGES.map((p) => "/" + p.slug), CATEGORIES.filter((c) => PAGES.some((p) => p.cat === c.slug)).map((c) => "/" + c.slug)));
const HUB_COPY = loadHubCopy((href) => HUB_PATHS.has(href), esc);   // checked: every link in the hub text is a page that is built
applyCopy(ABOUT, FAQ);   // the text written for one page (content/copy/*.json) replaces the shared text of src/seo.js
const written = new Set();
const hashes = {};
function write(rel, content) {
  const f = path.join(OUT, rel); written.add(rel); hashes[rel] = content;
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (fs.existsSync(f) && fs.readFileSync(f, "utf8") === content) return false;   // unchanged: do not touch the file (keeps the dev server quiet)
  fs.writeFileSync(f, content); return true;
}

/* ---------- shared pieces ---------- */
const BRAND = '<a class="brand" href="/" aria-label="Earthdar home"><svg viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="1.6" aria-hidden="true"><circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="5.5"/><path d="M12 2v20M2 12h20"/></svg><span>Earthdar</span></a>';
// the landing page's mark: the same icon, wrapped so that public/js/logo.js can put the animated radar globe in its place (the SVG stays for no-JS)
const BRAND_LANDING = BRAND.replace(/<svg /, '<span class="rl" data-radar-logo><svg ').replace("</svg>", "</svg></span>");
const FOOT = '<footer class="foot"><nav class="tabs" aria-label="More"><a href="/terms">Terms</a><a href="/privacy">Privacy</a><a href="/technology/">Tech &amp; history</a><a href="/sources">Sources</a><a href="/api" rel="nofollow">API</a></nav></footer>';
// the home page and the category pages also link About and Contact (every other page keeps FOOT as it is, so their last-modified dates do not all move)
const FOOT_TOP = FOOT.replace('<nav class="tabs" aria-label="More">', '<nav class="tabs" aria-label="More"><a href="/about">About</a><a href="/contact">Contact</a>');
// scripts at the end of every page: stats on all pages; the ad script only where the catalog says every data source allows ads
const tail = (ads) => '<script src="/js/stats.js" defer></script>' + (ads ? '\n<script src="/js/ads.js" defer></script>' : "");

/** the image of a page for link previews and tiles (made by tools/og-images.mjs): /og/<slug>.png, 1200x630 */
const ogImage = (slug) => (exists("og/" + slug + ".png") ? "/og/" + slug + ".png" : exists("og/default.png") ? "/og/default.png" : null);
// an Event (meteor shower, eclipse): Google's event results also want a picture and the price; free to watch, so a free offer. No organizer or
// performer: nobody organizes a meteor shower, and inventing one would be wrong.
const eventLd = (x, u, og) => (x["@type"] !== "Event" ? x : Object.assign({}, x, {
  image: x.image || (ogImage(og) ? [url(ogImage(og))] : undefined),
  offers: x.offers || { "@type": "Offer", price: 0, priceCurrency: "USD", availability: "https://schema.org/InStock", url: u, validFrom: "2026-01-01" },
}));
const thumbOf = (slug) => (exists("og/thumbs/" + slug + ".webp") ? "/og/thumbs/" + slug + ".webp" : null);

function head({ title, description, path: p, type = "website", robots, jsonld, og, ogAlt, extra = [] }) {
  must(title.length <= 60, "title over 60 characters (" + title.length + "): " + title);
  must(description.length <= 155, "description over 155 characters (" + description.length + "): " + description);
  const u = url(p), img = og ? ogImage(og) : null;
  return [
    '<meta charset="utf-8">',
    '<meta name="google-adsense-account" content="ca-pub-4165768582427597">',
    // visits not counted: the owner's own devices (switch in /owner) and automated browsers (our test and preview runs); drops the Web Analytics report Cloudflare adds to the page
    '<script>(function(){try{if(!(navigator.webdriver||localStorage.getItem("earthdar.nocount")==="1"))return}catch(e){if(!navigator.webdriver)return}var x=/cdn-cgi.rum|cloudflareinsights/;var sb=navigator.sendBeacon;if(sb)navigator.sendBeacon=function(u){return x.test(String(u))?true:sb.apply(this,arguments)};var f=window.fetch;if(f)window.fetch=function(u){return x.test(String(u&&u.url||u))?Promise.resolve(new Response(null,{status:204})):f.apply(this,arguments)};var o=XMLHttpRequest.prototype.open;XMLHttpRequest.prototype.open=function(m,u){if(x.test(String(u)))this.send=function(){};return o.apply(this,arguments)}})()</script>',
    '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
    "<title>" + esc(title) + "</title>",
    '<meta name="description" content="' + esc(description) + '">',
    robots ? '<meta name="robots" content="' + robots + '">' : '<meta name="robots" content="index, follow, max-image-preview:large">',
    '<link rel="canonical" href="' + u + '">',
    '<meta name="theme-color" content="#cfe9fb">',
    '<meta property="og:site_name" content="' + SITE.name + '">',
    '<meta property="og:locale" content="en_US">',
    '<meta property="og:type" content="' + type + '">',
    '<meta property="og:title" content="' + esc(title) + '">',
    '<meta property="og:description" content="' + esc(description) + '">',
    '<meta property="og:url" content="' + u + '">',
    img ? '<meta property="og:image" content="' + url(img) + '">\n<meta property="og:image:width" content="1200">\n<meta property="og:image:height" content="630">\n<meta property="og:image:alt" content="' + esc(ogAlt || title) + '">' : "",
    '<meta name="twitter:card" content="' + (img ? "summary_large_image" : "summary") + '">',
    '<meta name="twitter:title" content="' + esc(title) + '">',
    '<meta name="twitter:description" content="' + esc(description) + '">',
    img ? '<meta name="twitter:image" content="' + url(img) + '">\n<meta name="twitter:image:alt" content="' + esc(ogAlt || title) + '">' : "",
    '<link rel="icon" href="/favicon.svg" type="image/svg+xml">',
    '<link rel="icon" href="/icons/favicon-32.png" sizes="32x32" type="image/png">',
    '<link rel="apple-touch-icon" href="/icons/apple-touch-icon.png">',
    '<link rel="manifest" href="/manifest.webmanifest">',
    '<link rel="preload" href="/fonts/BarlowSemiCondensed-Bold.ttf" as="font" type="font/ttf" crossorigin>',
    '<link rel="preload" href="/fonts/B612-Regular.ttf" as="font" type="font/ttf" crossorigin>',
    ...feedLinks(p),
    ...extra,
    jsonld ? '<script type="application/ld+json">' + JSON.stringify(jsonld).replace(/</g, "\\u003c") + "</script>" : "",
  ].filter(Boolean).join("\n");
}

/** one tile of the menu: an ordinary link, so every map is reachable and crawlable from every page that shows the menu */
function tile(p, current, thumbs) {
  // search words: lower case, punctuation turned into spaces; the filter matches the start of a word ("nz" finds New Zealand, not Shenzhen)
  const k = [p.menu, p.title, p.keywords, p.layers.concat(p.extras).map((id) => LAYERS[id].title).join(" ")].join(" ").toLowerCase().replace(/[^a-z0-9.]+/g, " ").replace(/\s+/g, " ").trim();
  const img = thumbs ? thumbOf(p.slug) : null;
  const text = '<span class="tag">' + esc(p.tag || "") + '</span><span class="name">' + esc(p.menu) + "</span>";
  return '<a class="tile' + (img ? " has-img" : "") + '" href="/' + p.slug + '" title="' + esc(p.description) + '" data-k="' + esc(k) + '"' + (current === p.slug ? ' aria-current="page"' : "") + ">" +
    (img ? '<img src="' + img + '" width="360" height="189" loading="lazy" decoding="async" alt="' + esc("Preview of the " + p.title + " map") + '"><span class="tx">' + text + "</span>" : text) + "</a>";
}
/** a plain tile for a link that is not in the catalog (a city, a country) */
const linkTile = (href, name, tag, title) => '<a class="tile" href="' + href + '"' + (title ? ' title="' + esc(title) + '"' : "") + '><span class="tag">' + esc(tag || "") + '</span><span class="name">' + esc(name) + "</span></a>";
/** the full menu: every category as a heading and a strip of connected tiles */
function menu(current, onlyCat, thumbs) {
  return CATEGORIES.filter((c) => !onlyCat || c.slug === onlyCat).map((c) => {
    const ps = pagesIn(c.slug); if (!ps.length) return "";
    return '<section class="group" data-cat="' + c.slug + '"><h2><a href="/' + c.slug + '">' + esc(c.h1 || c.name) + "</a><span>" + ps.length + '</span></h2><div class="tiles">' + ps.map((p) => tile(p, current, thumbs)).join("") + "</div></section>";
  }).join("\n");
}
const catTabs = (current) => '<nav class="tabs cats" aria-label="Categories">' + CATEGORIES.filter((c) => pagesIn(c.slug).length).map((c) => '<a href="/' + c.slug + '"' + (c.slug === current ? ' aria-current="page"' : "") + ">" + esc(c.name) + "</a>").join("") + "</nav>";

/** a decorative globe: the graticule of an orthographic view, a radar sweep and the logo's crosshair. Static, nothing live. */
function globeSvg() {
  const rad = Math.PI / 180, lam0 = -32 * rad, phi0 = 24 * rad, R = 100;
  const pr = (lon, lat) => {
    const lam = lon * rad, phi = lat * rad, c = Math.sin(phi0) * Math.sin(phi) + Math.cos(phi0) * Math.cos(phi) * Math.cos(lam - lam0);
    return { x: R * Math.cos(phi) * Math.sin(lam - lam0), y: -R * (Math.cos(phi0) * Math.sin(phi) - Math.sin(phi0) * Math.cos(phi) * Math.cos(lam - lam0)), v: c > 0 };
  };
  const lines = [];
  const trace = (pts) => { let d = "", pen = false; for (const q of pts) { if (!q.v) { pen = false; continue; } d += (pen ? "L" : "M") + q.x.toFixed(1) + " " + q.y.toFixed(1); pen = true; } if (d) lines.push(d); };
  for (let lat = -60; lat <= 60; lat += 20) { const pts = []; for (let lon = -180; lon <= 180; lon += 3) pts.push(pr(lon, lat)); trace(pts); }
  for (let lon = -180; lon < 180; lon += 20) { const pts = []; for (let lat = -90; lat <= 90; lat += 3) pts.push(pr(lon, lat)); trace(pts); }
  const sweep = "M0 0 L" + (R * Math.cos(-0.35)).toFixed(1) + " " + (R * Math.sin(-0.35)).toFixed(1) + " A100 100 0 0 0 " + (R * Math.cos(-1.45)).toFixed(1) + " " + (R * Math.sin(-1.45)).toFixed(1) + " Z";
  return '<div class="globe rl" data-radar-logo><svg viewBox="-104 -104 208 208" fill="none" stroke="#000" aria-hidden="true" focusable="false">' +
    '<defs><linearGradient id="sw" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2fb457" stop-opacity=".55"/><stop offset="1" stop-color="#2fb457" stop-opacity="0"/></linearGradient><clipPath id="gc"><circle r="100"/></clipPath></defs>' +
    '<circle r="100" fill="#eaf6ff" stroke-width="1.4"/><g clip-path="url(#gc)"><path d="' + lines.join("") + '" stroke-width=".7" opacity=".55"/>' +
    '<path d="' + sweep + '" fill="url(#sw)" stroke="none"/><path d="M0 0L' + (R * Math.cos(-0.35)).toFixed(1) + " " + (R * Math.sin(-0.35)).toFixed(1) + '" stroke="#2fb457" stroke-width="1.6"/></g>' +
    '<circle r="66" stroke-width=".8" opacity=".7"/><circle r="33" stroke-width=".8" opacity=".7"/><path d="M-100 0H100M0 -100V100" stroke-width=".8" opacity=".7"/><circle r="3.2" fill="#2fb457" stroke-width="1.2"/></svg></div>';
}

const crumbsLd = (u, list) => ({ "@type": "BreadcrumbList", "@id": u + "#crumbs", itemListElement: list.map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) });
const faqLd = (u, faq) => (faq && faq.length ? { "@type": "FAQPage", "@id": u + "#faq", mainEntity: faq.map(([q, a]) => ({ "@type": "Question", name: q, acceptedAnswer: { "@type": "Answer", text: a } })) } : null);

/* ---------- landing, categories, 404 ---------- */
function landing() {
  const description = SITE.seoDescription;
  const homes = {}; for (const id of Object.keys(LAYERS)) homes[id] = homeOf(id);
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "WebSite", "@id": SITE.origin + "/#site", name: SITE.name, url: SITE.origin + "/", description,
      potentialAction: { "@type": "SearchAction", target: SITE.origin + "/?q={search_term_string}", "query-input": "required name=search_term_string" } },
    { "@type": "WebApplication", name: SITE.name, url: SITE.origin + "/", applicationCategory: "WeatherApplication", operatingSystem: "Any", browserRequirements: "Requires WebGL",
      offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } },
    { "@type": "ItemList", name: "Earthdar maps", itemListElement: PAGES.filter((p) => p.cat !== "weather-radar" && !p.hidden).map((p, i) => ({ "@type": "ListItem", position: i + 1, url: url("/" + p.slug), name: p.title })) },
    faqLd(SITE.origin + "/", HUB_COPY.home && HUB_COPY.home.faq),
  ].filter(Boolean) };
  return fill(tpl("landing.html", true), {
    MARK, HEAD: head({ title: SITE.seoTitle, description, path: "/", jsonld, og: "index", ogAlt: "Earthdar: a live weather radar on a 3D globe" }),
    GLOBE: globeSvg(), CATS: catTabs(null), MENU: menu(null, null, true), TEXT: HUB_COPY.home ? HUB_COPY.home.html : "", FOOT: FOOT_TOP, BRAND: BRAND_LANDING, HOMES: JSON.stringify(homes),
    SUMMARY: esc(SITE.tagline + ": weather radar, wind, satellite, hazards, space and Earth maps."), TAIL: tail(true),
  });
}
function categoryPage(c) {
  const ps = pagesIn(c.slug), u = url("/" + c.slug), isRadar = c.slug === "weather-radar";
  const title = c.seoTitle || c.name + " Maps | Earthdar";
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: c.h1 || c.name + " maps", description: c.description, isPartOf: { "@type": "WebSite", name: SITE.name, url: SITE.origin + "/" },
      mainEntity: { "@type": "ItemList", itemListElement: ps.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: url("/" + p.slug), name: p.title })) } },
    crumbsLd(u, [["Earthdar", SITE.origin + "/"], [c.name, u]]),
    faqLd(u, HUB_COPY[c.slug] && HUB_COPY[c.slug].faq),
  ].filter(Boolean) };
  const links = isRadar && FAM.cityRadar ? '      <nav class="tabs" aria-label="Radar"><a href="/radar">World radar</a><a href="/radar/cities">All ' + CITIES.length + " cities</a></nav>" : "";
  const spaceLinks = c.slug === "space" && FAM.auroraCities ? '      <nav class="tabs" aria-label="Aurora">' + AURORA_LINKS.map(([href, t]) => '<a href="' + href + '">' + esc(t) + "</a>").join("") + "</nav>" : "";   // the aurora city pages
  const earthLinks = c.slug === "earth" && FAM.garden ? '      <nav class="tabs" aria-label="Growing zones">' + GARDEN_LINKS.map(([href, t]) => '<a href="' + href + '">' + esc(t) + "</a>").join("") + "</nav>" : "";   // the growing zone city pages
  const hazardLinks = c.slug === "hazards" ? '      <nav class="tabs" aria-label="Severe weather">' + [["/weather-warnings", "World weather warnings"], ["/radar", "Radar with warnings"]].filter(([h]) => PAGES.some((q) => "/" + q.slug === h)).map(([href, t]) => '<a href="' + href + '">' + esc(t) + "</a>").join("") + "</nav>" : "";   // the severe weather pages, first on the Hazards hub
  const first = ps.slice(0, 1).map((p) => p.slug)[0];
  return fill(tpl("category.html", true), {
    MARK, HEAD: head({ title, description: c.description, path: "/" + c.slug, jsonld, og: ps.some((p) => p.slug === "radar") ? "radar" : first, ogAlt: (c.h1 || c.name) + " on Earthdar" }),
    BRAND, CATS: catTabs(c.slug), NAME: esc(c.h1 || c.name), DESC: esc(c.description), LINKS: links + spaceLinks + earthLinks + hazardLinks,
    MENU: menu(null, c.slug, true), TEXT: HUB_COPY[c.slug] ? HUB_COPY[c.slug].html : "", EXTRA: "", FOOT: FOOT_TOP, TAIL: tail(true),
  });
}
function notFound() {
  return fill(tpl("404.html"), {
    MARK, HEAD: head({ title: "Page not found | Earthdar", description: "This page does not exist. Pick a map from the Earthdar menu.", path: "/404", robots: "noindex" }), BRAND, CATS: catTabs(null), FOOT, TAIL: tail(false),
  });
}

/* ---------- map pages (catalog maps, country radar pages and city radar pages share one renderer) ---------- */
function scriptsFor(page, pro) {
  // the page's own layers and every layer its products can switch on (a view, a source, what Auto picks)
  const ids = [...new Set(page.layers.concat(page.extras, ...Object.values(pro.products).map(layersOf)))], need = new Set(ids.map((id) => FILE_OF[id]));
  if (need.has("indices") || need.has("ocean") || need.has("snow") || need.has("airfc")) need.add("wind");   // indices.js, ocean.js and snow.js use window.EarthdarGfs (wind.js)
  if (need.has("severe")) need.add("hazards");   // severe.js uses the helpers hazards.js exports (window.EarthdarHaz)
  if ([...need].some((f) => REGIONAL_FILES.has(f))) need.add("regions");
  const files = ORDER.filter((f) => need.has(f));
  const tags = [];
  if (ids.includes("satellites")) tags.push('<script src="https://cdnjs.cloudflare.com/ajax/libs/satellite.js/5.0.0/satellite.min.js" integrity="' + SATJS + '" crossorigin="anonymous"></script>');
  if (need.has("radar")) tags.push((page.ui === "radar" ? '<script src="/js/radar-colors.js"></script>\n' : "") + '<script src="/js/radar-smooth.js"></script>');
  tags.push('<script src="/js/core.js"></script>');
  let gm = false; for (const f of files) { if ((f === "geotools" || f === "flighttools") && !gm) { gm = true; tags.push('<script src="/js/geomath.js"></script>'); } if (f === "flighttools") tags.push('<script src="/js/geomath2.js"></script>'); tags.push('<script src="/js/layers/' + f + '.js"></script>'); }
  tags.push('<script src="/js/basemaps.js"></script>');   // the base map tabs (Map | Light | Dark | Satellite): after core.js and the layer files
  tags.push('<script src="/js/alerts.js" defer></script>');
  tags.push('<script src="/js/fader.js" defer></script>');   // the Data opacity slider in the map controls (every map page, default 75%)   // the Alerts bell (web push) under the base map button
  tags.push('<script src="/js/stars.js" defer></script>');   // the star background behind the map (drawn once; the data is /data/static/stars.json)
  return tags.join("\n");
}

const credits = (ids) => {
  const seen = new Set(), out = [];
  for (const id of ids) { const c = CREDITS[id]; if (!c || seen.has(c[0])) continue; seen.add(c[0]); out.push(c[1] ? '<a href="' + c[1] + '" rel="noopener">' + esc(c[0]) + "</a>" : esc(c[0])); }
  return out;
};

/** related maps: the maps that hold this page's layers, then the rest of its category; as connected tiles */
function relatedTiles(p) {
  const out = [];
  const add = (q) => { if (q && !q.hidden && q.slug !== p.slug && !out.includes(q)) out.push(q); };
  for (const id of p.layers.concat(p.extras)) if (!LAYERS[id].region) add(PAGES.find((q) => q.slug === homeOf(id)));
  for (const q of pagesIn(p.cat)) add(q);
  return out.slice(0, 8);
}

const SEARCH_FORM = '  <form id="search" class="search" role="search">\n    <button type="button" class="search-toggle" aria-label="Find a map or place"><svg viewBox="0 0 24 24" fill="none" stroke="#000" stroke-width="2" aria-hidden="true"><circle cx="10" cy="10" r="6.5"/><path d="M15 15l6 6"/></svg></button>\n    <input type="search" placeholder="Find a map or place" aria-label="Find a map or place" autocomplete="off"><ul hidden></ul>\n  </form>', ABOUT_TAB = '<button type="button" id="about-tab" aria-expanded="false" aria-controls="sheet"><i class="grip" aria-hidden="true"></i><span>About</span></button>\n';
function renderMap(s) {
  const u = url("/" + s.slug);
  const defs = {};
  for (const id of s.layers.concat(s.extras)) { const L = LAYERS[id]; defs[id] = { label: L.label, title: L.title }; if (L.region) defs[id].region = boxesOf(id); }
  const base = s.base || LAYERS[s.layers[0]].base;   // the base map the page opens on until the visitor picks one (src/catalog.js: LAYER base)
  // ui: "radar" (src/catalog.js) = the main radar's own screen: framed buttons in the site's own look, one color bar, a Layers panel, About behind the "i" (templates/map-controls-radar.html, js/radar-ui.js, css/radar-ui.css; Joe, 2027-01-01)
  const ui = s.ui === "radar";
  const cfg = { slug: s.slug, title: s.title, cat: s.cat, layers: s.layers, extras: s.extras, view: s.view, params: s.params || {}, ads: s.ads, defs };
  if (base) cfg.base = base;
  if (ui) cfg.ui = s.ui;
  if (s.proj) cfg.proj = s.proj;   // "flat": the page opens on the flat map until the visitor picks the globe or the flat map (core.js)
  // the layer list: one row per product (src/products.js); ads:false views and sources are left out on a page whose ads flag is true
  const pro = pageProducts({ slug: s.slug, layers: s.layers, extras: s.extras, on: s.on, params: s.params || {}, ads: s.ads });
  for (const [k, o] of Object.entries(s.open || {})) if (pro.products[k]) pro.open[k] = o;   // an event page opens a product on a fixed source (a quake page: USGS)
  if (s.ads) for (const [k, P] of Object.entries(pro.products)) for (const x of [...(P.views || []), ...(P.sources || []), ...(P.views || []).flatMap((v) => v.sources || [])]) must(x.ads !== false, s.slug + ": " + k + " offers " + x.key + " (ads: false) on a page with ads");
  const cat = CATEGORIES.find((c) => c.slug === s.cat), art = articleOf(s.slug), faq = art ? art.faq : s.faq && s.faq.length ? s.faq : null;
  const graph = [
    { "@type": "WebPage", "@id": u + "#page", url: u, name: s.title, description: s.description, isPartOf: { "@type": "WebSite", name: SITE.name, url: SITE.origin + "/" },
      breadcrumb: { "@id": u + "#crumbs" }, mainEntity: { "@id": u + "#map" }, primaryImageOfPage: ogImage(s.og) ? { "@type": "ImageObject", url: url(ogImage(s.og)), width: 1200, height: 630 } : undefined,
      about: s.place ? { "@type": "Place", name: s.place.name, address: { "@type": "PostalAddress", addressRegion: s.place.region || undefined, addressCountry: s.place.cc }, geo: { "@type": "GeoCoordinates", latitude: s.place.lat, longitude: s.place.lon } } : s.aboutLd || undefined },
    { "@type": "Map", "@id": u + "#map", name: s.title, description: s.description, url: u, isAccessibleForFree: true },
    crumbsLd(u, [["Earthdar", SITE.origin + "/"]].concat(s.crumbs.map(([n, p]) => [n, url(p)])).concat([[s.title, u]])),
    faqLd(u, faq),
    ...(s.ld || []).map((x) => (typeof x === "string" ? x : eventLd(Object.assign({ "@id": u + "#event" }, x), u, s.og))),
  ].filter(Boolean);
  const noscript = "<h2>" + esc(s.title) + "</h2><p>" + esc(s.description) + "</p><p>The interactive map needs JavaScript. Related maps: " +
    s.related.slice(0, 8).map((q) => '<a href="' + q.href + '">' + esc(q.name) + "</a>").join(", ") + ". Data: " + esc(s.layers.concat(s.extras).map((id) => LAYERS[id].title).join(", ")) + ".</p>";
  const cred = credits(s.layers.concat(s.extras));
  // "What you are looking at": one card per layer of this page (its rows, views and sources too); the cards of the layers that are on are shown, js/layer-info.js follows the buttons
  const infoIds = [...new Set(s.layers.concat(s.extras, ...Object.values(pro.products).map(layersOf)))].filter((id) => LAYER_INFO[id] && LAYERS[id]);
  // 2026-12-16 (Joe: no repeated text on more than one page): the page prints the cards of its OWN layers; the cards of the extras (which other pages print as their own) sit in an inert <template>
  // that js/layer-info.js copies into the list when the extra is switched on, so the same sentences are not page text on several pages
  const cardHtml = (id) => { const i = LAYER_INFO[id];
    return '<article class="li" data-layer="' + id + '"><h3>' + esc(LAYERS[id].title) + "</h3><dl>" +
      '<div><dt>What it shows</dt><dd>' + esc(i.what) + "</dd></div><div><dt>Where it is from</dt><dd>" + esc(i.from) + "</dd></div><div><dt>How it works</dt><dd>" + esc(i.how) + "</dd></div></dl></article>"; };
  // A layer that several pages own (hottest, coldest and windiest place all own "extremes") prints its card as page text on the FIRST of them only; on the others the card sits in the inert
  // <template> with the extras (2026-12-17, AdSense check: the same card was visible text on three pages).
  const sharedCard = (id) => { const o = LAYER_OWNERS.get(id); return !!o && o.length > 1 && o.includes(s.slug) && o[0] !== s.slug; };
  const ownInfo = infoIds.filter((id) => s.layers.includes(id) && !sharedCard(id)), moreInfo = infoIds.filter((id) => !s.layers.includes(id) || sharedCard(id));
  const infoHtml = infoIds.length ? '<section class="part layerinfo" id="layerinfo"' + (ownInfo.length ? "" : " hidden") + '><h2>What you are looking at</h2><div class="li-list">' + ownInfo.map(cardHtml).join("") + "</div>" +
    (moreInfo.length ? '<template id="li-more">' + moreInfo.map(cardHtml).join("") + "</template>" : "") + "</section>" : "";
  const faqHtml = faq ? '<dl class="faq">' + faq.map(([q, a]) => "<dt class=\"tx\">" + esc(q) + "</dt><dd class=\"tx\">" + esc(a) + "</dd>").join("") + "</dl>" : "";
  const sec = (id, h, body) => '<section class="part" id="' + id + '"><h2>' + esc(h) + "</h2>" + body + "</section>";
  const tiles = (list) => '<div class="tiles">' + list.map((q) => q.html || linkTile(q.href, q.name, q.tag, q.title)).join("") + "</div>";
  const below = '<div class="below" id="below">' +   // topHtml: an event page's facts and links, or a catalog page's strip of event links
    (s.topHtml || "") + (s.forecastHtml || "") + (art ? "" : (s.gear ? gearPart(s.gear, s.layers.concat(s.extras)) : "") + infoHtml) +
    (art ? articleHtml(s.slug, esc, cred.length ? '<p class="data">Data from ' + cred.join(", ") + ".</p>" : "") + infoHtml + (s.gear ? gearPart(s.gear, s.layers.concat(s.extras)) : "") : '<section class="about" id="about"><details' + (OWN.has(s.slug) ? " open" : "") + '><summary><h2>About this map</h2></summary><div class="about-in">' + copyParas(s.about, esc) +
      (cred.length ? '<p class="data">Data from ' + cred.join(", ") + ".</p>" : "") + faqHtml + "</div></details></section>") + techLinksFor(s.slug) +
    (s.lists || []).map((l) => sec(l.id, l.title, tiles(l.items))).join("") +
    sec("related", "Related maps", tiles(s.related.slice(0, 12))) +
    '<nav class="tabs back" aria-label="Back"><a href="#" data-top>Back to the map</a></nav></div>';
  const isCity = !!s.place;
  const extraHead = [
    ...(s.extraHead || []),
    '<link rel="preconnect" href="https://cdnjs.cloudflare.com" crossorigin>', '<link rel="preconnect" href="https://tiles.openfreemap.org" crossorigin>',
    s.layers.includes("radar") ? '<link rel="preconnect" href="https://api.librewxr.net" crossorigin>' : "",
  ].filter(Boolean);
  const scripts = scriptsFor(s, pro) + '\n<script src="/js/about.js" defer></script>' + (infoIds.length ? '\n<script src="/js/layer-info.js" defer></script>' : "") + (isCity ? '\n<script src="/js/city.js" defer></script>' : "");
  return fill(tpl("map.html"), {
    MARK, HEAD: head({ title: s.seoTitle, description: s.description, path: "/" + s.slug, robots: s.hidden ? "noindex" : undefined, jsonld: { "@context": "https://schema.org", "@graph": graph }, og: s.og, ogAlt: s.ogAlt, extra: extraHead }),
    MLCSS: '<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/' + MAPLIBRE.version + '/maplibre-gl.min.css" integrity="' + MAPLIBRE.css + '" crossorigin="anonymous">',
    MLJS: '<script src="https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/' + MAPLIBRE.version + '/maplibre-gl.min.js" integrity="' + MAPLIBRE.js + '" crossorigin="anonymous"></script>',
    UICSS: ui ? '<link rel="stylesheet" href="/css/radar-ui.css">\n' : "", UICLASS: ui ? " rdr" : "", UIJS: ui ? '<script src="/js/radar-ui.js" defer></script>\n' : "", SEARCH: ui ? "" : SEARCH_FORM, ABOUTTAB: ui ? "" : ABOUT_TAB,
    CONTROLS: tpl(ui ? "map-controls-radar.html" : "map-controls.html"),
    BRAND, TITLE: esc(s.title), MENU: menu(s.slug, null, false), NOSCRIPT: noscript, CONFIG: JSON.stringify(cfg).replace(/</g, "\\u003c"), PRODUCTS: JSON.stringify(pro).replace(/</g, "\\u003c"), SCRIPTS: scripts,
    BELOW: below, FOOT, TAIL: tail(s.ads),
  });
}

/** a catalog map or a country radar page */
function mapPage(p) {
  if (p.tool) return skyPage(p, { head, tpl, fill, esc, url, MARK, BRAND, FOOT, tail, menu, SITE, CATEGORIES, ABOUT, FAQ, crumbsLd, faqLd, relatedTiles, linkTile, ogImage, techLinksFor });   // not a map: src/sky-pages.js
  const cat = CATEGORIES.find((c) => c.slug === p.cat), region = regionBySlug(p.slug);
  let about, faq = FAQ[p.slug], lists = [], related;
  if (region) {
    about = [KIND_TEXT[region.kind](region) + (region.hd ? " HD Radar adds the sharper 1 km national composite." : "") + " Click any place for the forecast there."];
    const cities = !FAM.cityRadar ? [] : CITIES.filter((c) => region.cc.includes(c.cc) || (region.slug === "malaysia-weather-radar" && c.cc === "SG"));
    if (cities.length) lists.push({ id: "cities", title: region.name + " city radar", items: cities.sort((a, b) => b.pop - a.pop).map((c) => ({ href: "/radar/" + c.slug, name: c.name, tag: c.region || c.country, title: c.name + " weather radar" })) });
    faq = [
      ["Where does the " + region.name + " weather radar come from?", region.name + " radar on this map comes from " + region.source + "."],
      ["How often does the " + region.name + " radar update?", "The loop covers the last 2 hours in steps of about 10 minutes and the next 30 minutes as a forecast, and the map reloads itself every 10 minutes."],
    ];
    related = REGIONS.filter((r) => r.slug !== p.slug).map((r) => pageBySlugLocal(r.slug)).concat([pageBySlugLocal("radar")]).filter(Boolean);
    related = [pageBySlugLocal("radar")].concat(related.filter((q) => q.slug !== "radar")).filter(Boolean);
    if (region.slug === "us-weather-radar") related.splice(1, 0, pageBySlugLocal("severe-weather-outlook"));   // the US radar page links to the severe weather outlook first
    if (region.slug === "japan-weather-radar") related.splice(1, 0, pageBySlugLocal("typhoon-tracker"), pageBySlugLocal("japan-earthquakes"));   // Japan: its typhoon and earthquake pages next
  } else {
    about = [ABOUT[p.slug] || p.description];
    related = withBacklinks(p.slug, relatedTiles(p));
  }
  related = related.filter(Boolean);   // a page that is cut (src/keep.js) is not linked
  return renderMap({
    slug: p.slug, title: p.title, seoTitle: p.seoTitle || p.title + " | Earthdar", description: p.description, cat: p.cat, layers: p.layers, extras: p.extras, on: p.on, view: p.view, params: p.params, base: p.base, proj: p.proj, ui: p.ui, ads: p.ads, hidden: p.hidden,
    og: p.slug, ogAlt: p.title + " on Earthdar", crumbs: [[cat.name, "/" + cat.slug]], about, faq, lists, related: related.map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description })),
    topHtml: (EVENT_LINKS[p.slug] ? linksHtml(EVENT_LINKS[p.slug], "Events") : "") + (FAM.satCities ? satLinks(p.slug, linksHtml) : "") + (FAM.cameras ? cameraLinks(p.slug, linksHtml) : "") + (FAM.time ? timezoneLinks(p.slug, linksHtml) : "") + (FAM.astro || releasedIn("sky-tonight").has("") ? astroLinks(p.slug, linksHtml) : "") + belowHtml(p.slug, { root, esc }) + SEVERE.belowHtml(p.slug, esc), gear: GEAR[p.slug],
    extraHead: SEASONAL_SLUGS.has(p.slug) ? ['<link rel="stylesheet" href="/css/seasonal.css">'] : p.slug === "severe-weather-outlook" ? ['<link rel="stylesheet" href="/css/severe.css">'] : [],
  });
}
// White Christmas, Snowfall and the Extremes pages (src/seasonal.js): their own stylesheet, and the new maps first in the "Related maps" of the maps they belong with
const SEASONAL_SLUGS = new Set(SEASONAL.PAGES.map((p) => p.slug));
const HUB_AS_PAGE = { slug: HUB.slug, menu: HUB.menu, tag: HUB.tag, description: HUB.description };
function withBacklinks(slug, related) {
  const first = (SEVERE.BACKLINKS[slug] || []).concat(CAMERAS.BACKLINKS[slug] || [], backlinks(slug)).filter((s, i, a) => a.indexOf(s) === i).map((s) => (s === HUB.slug ? (FAM.extremesHub ? HUB_AS_PAGE : null) : PAGES.find((q) => q.slug === s))).filter(Boolean);
  return first.concat(related.filter((q) => !first.some((f) => f.slug === q.slug)));
}
// the event pages of a map, as one compact strip of links under it (src/events.js linksHtml)
const YEARS = yearsNow(), THIS_YEAR = new Date().getUTCFullYear();
const EVENT_LINKS = {
  hurricanes: [2024, 2025].concat(YEARS.filter((y) => y <= THIS_YEAR)).filter((y, i, a) => a.indexOf(y) === i).reverse().map((y) => ["/hurricanes/" + y, y + " storms"]).concat([["/today", "Today on Earth"]]),
  earthquakes: [["/earthquakes/significant", "Significant earthquakes"], ["/today", "Today on Earth"]],
  "meteor-showers": [["/meteor-showers/calendar", "Meteor shower calendar"]],
  "solar-eclipses": [["/solar-eclipses/upcoming", "All eclipses"]],
  aurora: AURORA_LINKS,   // the aurora city pages (src/aurora-pages.js)
  "tap-water": WATER_LINKS, "pfas-map": WATER_LINKS,   // the tap water city pages (src/water-pages.js)
  "growing-zones": GARDEN_LINKS, "frost-dates": GARDEN_LINKS,   // the growing zone city pages (src/garden-pages.js)
};
const TODAY_LINK = WORKER_PAGES.todayPages ? [["/today", "Today on Earth"]] : [];
if (!WORKER_PAGES.eventPages) { EVENT_LINKS.hurricanes = TODAY_LINK; EVENT_LINKS.earthquakes = TODAY_LINK; }
else if (!WORKER_PAGES.todayPages) for (const k of ["hurricanes", "earthquakes"]) EVENT_LINKS[k] = EVENT_LINKS[k].filter(([h]) => h !== "/today");
for (const k of ["hurricanes", "earthquakes"]) if (!EVENT_LINKS[k] || !EVENT_LINKS[k].length) delete EVENT_LINKS[k];   // no empty strip of links   // the quake and storm pages are off (src/keep.js)
if (!FAM.skyEvents) delete EVENT_LINKS["meteor-showers"];   // the calendar hub and the shower pages are off (src/keep.js)
if (!FAM.auroraCities) delete EVENT_LINKS.aurora;   // the city pages of these families are cut (src/keep.js): no strip of links to them
if (!FAM.water) { delete EVENT_LINKS["tap-water"]; delete EVENT_LINKS["pfas-map"]; }
if (!FAM.garden) { delete EVENT_LINKS["growing-zones"]; delete EVENT_LINKS["frost-dates"]; }
const pageBySlugLocal = (slug) => PAGES.find((q) => q.slug === slug);

/* ---------- Gear: a strip of Amazon search links below the map (public/js/gear.js fills it from /data/site.json; nothing shows until the owner saves an
   Amazon tag in /owner). Never on a page with a layer whose data license forbids commercial use (catalog noCommercial). ---------- */
const GEAR = { "solar-eclipses": "eclipse", "meteor-showers": "sky", stargazing: "sky", aurora: "sky", hurricanes: "storm", earthquakes: "quake",
  "radio-propagation": "radio", "tropo-ducting": "radio", "ham-radio-spots": "radio", "weather-stations": "station" };
Object.assign(GEAR, SEASONAL.GEAR);   // the "winter" kit under White Christmas, Snowfall and the cold and snowy extremes
Object.assign(GEAR, SEVERE.GEAR);     // the "storm" kit under the severe weather outlook
const gearOk = (ids) => ids.every((id) => !LAYERS[id].noCommercial);
const GEAR_JS = '<script src="/js/gear.js" defer></script>';
/** the placeholder below a map (kit: eclipse | sky | storm | quake | radio | station, or a @@TOKEN@@ in a Worker shell) */
const gearPart = (kit, ids) => (gearOk(ids) ? '<section class="part gear" data-gear="' + kit + '" hidden><h2>Gear <span class="paid">Paid links</span></h2><div class="tiles"></div></section>' + GEAR_JS : "");
/** the same on a hub page (category template) */
const gearGroup = (kit) => '<div class="maps-list gear-list"><section class="group gear" data-gear="' + kit + '" hidden><h2>Gear<span class="paid">Paid links</span></h2><div class="tiles"></div></section></div>' + GEAR_JS;

/* ---------- city radar pages: /radar/<city> ---------- */
const fmtPop = (n) => (n >= 1e6 ? (Math.round(n / 1e5) / 10).toString().replace(/\.0$/, "") + " million" : n >= 1e4 ? Math.round(n / 1e3) + ",000" : n.toLocaleString("en-US"));
const THE = /^(United|Netherlands|Philippines|Czech)/;
const the = (country) => (THE.test(country) ? "the " + country : country);
const The = (country) => (THE.test(country) ? "The " + country : country);
const cityBySlug = Object.fromEntries(CITIES.map((c) => [c.slug, c]));
function cityText(c, r) {
  const ft = Math.round(c.elev * 3.281), pop = fmtPop(c.pop), where = [c.region, c.country].filter((x) => x && x !== c.name).join(", ") || c.country;
  const lead = [
    c.name + " is a city in " + where + ", with about " + pop + " people" + (c.elev > 0 ? ", at " + c.elev + " m (" + ft + " ft) above sea level." : "."),
    c.name + " (" + where + ") has about " + pop + " people" + (c.elev > 0 ? " and lies " + c.elev + " m (" + ft + " ft) above sea level" : "") + " in the " + c.tz.replace(/_/g, " ") + " time zone.",
    "This is the " + c.name + " weather radar: a live rain and snow map for the city of about " + pop + " people in " + where + ".",
  ][c.slug.length % 3];
  const radar = r.kind === "ground"
    ? "Rain over " + c.name + " on this map comes from " + r.source + ", shown as the last 2 hours of observed radar and the next 30 minutes of forecast."
    : The(c.country) + " has no open national radar feed here, so rain over " + c.name + " is a satellite-based estimate from NOAA: coarser and later than ground radar, but it covers the whole country.";
  return [lead + " " + radar, "The map opens on " + c.name + " (time zone " + c.tz.replace(/_/g, " ") + "). " + "Click anywhere on the map for the forecast at that spot, or play the loop to see where the rain is heading."];
}
function cityPage(c) {
  const r = radarOf(c.cc), region = r.region;
  let seoTitle = c.name + " Radar: Live Weather Radar & Rain Map | Earthdar";
  if (seoTitle.length > 60) seoTitle = c.name + " Weather Radar: Live Rain Map | Earthdar";
  if (seoTitle.length > 60) seoTitle = c.name + " Weather Radar | Earthdar";
  let description = c.name + " weather radar: live rain and snow map for " + c.name + ", " + (c.region ? c.region + ", " : "") + c.country + ", with a 30-minute forecast and the next 24 hours.";
  if (description.length > 155) description = c.name + " weather radar: live rain and snow map for " + c.name + ", " + c.country + ", with a 30-minute forecast and the next 24 hours.";
  if (description.length > 155) description = c.name + " weather radar: live rain and snow map with a 30-minute forecast and the next 24 hours.";
  const extras = [].concat(r.hd ? ["hdradar"] : [], region ? region.extras.filter((id) => id !== "hdradar" && LAYERS[id] && !["storms", "satellite", "satrain"].includes(id)) : ["forecast"]);
  if (!extras.includes("forecast")) extras.push("forecast");
  const parent = pageBySlugLocal(r.page), about = cityText(c, r);
  const faq = [
    ["Is there a live weather radar for " + c.name + "?", r.kind === "ground" ? "Yes. This map shows live rain and snow radar over " + c.name + " from " + r.source + "." : "This map shows a satellite-based rain estimate over " + c.name + ", because " + the(c.country) + " has no open national radar feed here."],
    ["How often is the " + c.name + " radar updated?", "The loop covers the last 2 hours in steps of about 10 minutes plus the next 30 minutes, and the map reloads itself every 10 minutes."],
    ["Is this the official " + c.name + " forecast?", "No. The forecast table comes from MET Norway. For warnings, follow the weather service of " + the(c.country) + "."],
  ];
  const forecastHtml = '<section class="part" id="forecast" data-lat="' + c.lat.toFixed(2) + '" data-lon="' + c.lon.toFixed(2) + '"><h2>' + esc(c.name) + ' weather forecast</h2>' +
    '<div class="tabs" id="fc-units" aria-label="Units"><button type="button" data-u="C">°C</button><button type="button" data-u="F">°F</button></div>' +
    '<div class="fc-box" id="fc-box" aria-live="polite"><p class="m">Loading the forecast</p></div><noscript><p>The forecast table needs JavaScript.</p></noscript></section>';
  const nearby = c.near.map((s) => cityBySlug[s]).filter(Boolean).map((n) => ({ href: "/radar/" + n.slug, name: n.name, tag: n.region || n.country, title: n.name + " weather radar" }));
  const lists = [{ id: "nearby", title: "Nearby cities", items: nearby }];
  const rel = [pageBySlugLocal(r.page), pageBySlugLocal("radar"), pageBySlugLocal("rain-next-2-hours"), pageBySlugLocal("weather-forecast")].filter(Boolean).filter((q, i, a) => a.indexOf(q) === i);
  return renderMap({
    slug: "radar/" + c.slug, title: c.name + " Weather Radar", seoTitle, description, cat: "weather-radar", layers: ["radar"], extras, view: { center: [c.lon, c.lat], zoom: c.pop > 2e6 ? 8 : 8.6 }, params: {},
    // same rule as every map page: ads only when the radar and every non-regional extra allow ad-supported use (regional ones carry their own flag)
    ads: ["radar", ...extras].every((id) => LAYERS[id] && (LAYERS[id].ads || LAYERS[id].region)),
    og: r.page, ogAlt: c.name + " weather radar on Earthdar", crumbs: [["Radar", "/weather-radar"], [parent ? parent.menu : "World Radar", "/" + (parent ? parent.slug : "radar")]], about, faq, lists,
    related: rel.map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description })), forecastHtml, place: c,
  });
}
function cityIndex() {
  const u = url("/radar/cities"), title = "City Weather Radar: " + CITIES.length + " Cities | Earthdar";
  const description = "Live weather radar for " + CITIES.length + " cities in " + new Set(CITIES.map((c) => c.cc)).size + " countries, from New York to Tokyo: rain and snow, the next 30 minutes and a forecast.";
  const byCountry = {}; for (const c of CITIES) (byCountry[c.country] = byCountry[c.country] || []).push(c);
  const groups = Object.entries(byCountry).sort((a, b) => a[0].localeCompare(b[0])).map(([country, list]) =>
    '<section class="group"><h2>' + esc(country) + "<span>" + list.length + '</span></h2><div class="tiles">' + list.sort((a, b) => b.pop - a.pop).map((c) => linkTile("/radar/" + c.slug, c.name, c.region || "", c.name + " weather radar")).join("") + "</div></section>").join("\n");
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: "City weather radar", description, mainEntity: { "@type": "ItemList", itemListElement: CITIES.map((c, i) => ({ "@type": "ListItem", position: i + 1, url: url("/radar/" + c.slug), name: c.name + " weather radar" })) } },
    crumbsLd(u, [["Earthdar", SITE.origin + "/"], ["Radar", url("/weather-radar")], ["Cities", u]]),
  ] };
  return fill(tpl("category.html"), {
    MARK, HEAD: head({ title, description, path: "/radar/cities", jsonld, og: "radar", ogAlt: "City weather radar on Earthdar" }), BRAND, CATS: catTabs("weather-radar"),
    NAME: "City Weather Radar", DESC: esc(description), LINKS: '      <nav class="tabs" aria-label="Radar"><a href="/radar">World radar</a><a href="/weather-radar">Radar by country</a></nav>',
    MENU: groups, EXTRA: "", FOOT, TAIL: tail(true),
  });
}

/* ---------- sky event pages (static): meteor showers, solar and lunar eclipses, and their hubs ---------- */
const readStatic = (f) => JSON.parse(fs.readFileSync(path.join(OUT, "data/static", f), "utf8"));
const METEOR_EVENTS = meteorEvents(readStatic("meteors.json"), YEARS);
const ECLIPSES = readStatic("eclipses.json"), SOLAR_EVENTS = solarEvents(ECLIPSES, YEARS), LUNAR_EVENTS = lunarEvents(ECLIPSES, YEARS);
/** an event page: the parent catalog map (layers, extras, ads, og image) opened on one event */
function eventPage(parentSlug, ev, layers, extras, gear) {
  const P = pageBySlugLocal(parentSlug), ids = layers.concat(extras);
  return renderMap({
    slug: ev.slug, title: ev.title, seoTitle: ev.seoTitle, description: ev.description, cat: P.cat, layers, extras, view: ev.view, params: ev.params,
    ads: ids.every((id) => LAYERS[id].ads || LAYERS[id].region), og: P.slug, ogAlt: ev.title + " on Earthdar", crumbs: ev.crumbs,
    about: [ABOUT[P.slug] || P.description], faq: null, lists: [], related: relatedTiles(P).concat([P]).map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description })),
    topHtml: ev.topHtml, ld: [ev.ld], gear,
  });
}
const meteorPages = () => METEOR_EVENTS.map((ev) => [ev, meteorPage(ev, METEOR_EVENTS)]);
const solarPages = () => SOLAR_EVENTS.map((ev) => [ev, solarPage(ev, SOLAR_EVENTS, LUNAR_EVENTS)]);
const lunarPages = () => LUNAR_EVENTS.map((ev) => [ev, lunarPage(ev, LUNAR_EVENTS, SOLAR_EVENTS)]);
/** a hub: the category template with groups of tiles */
function hubPage(slug, h, catSlug, crumbs, gear) {
  const u = url("/" + slug);
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: h.title, description: h.description, isPartOf: { "@type": "WebSite", name: SITE.name, url: SITE.origin + "/" },
      mainEntity: { "@type": "ItemList", itemListElement: h.items.map(([href, name], i) => ({ "@type": "ListItem", position: i + 1, url: url(href), name })) } },
    crumbsLd(u, [["Earthdar", SITE.origin + "/"]].concat(crumbs.map(([n, p]) => [n, url(p)])).concat([[h.title, u]])),
  ] };
  return fill(tpl("category.html"), {
    MARK, HEAD: head({ title: h.seoTitle, description: h.description, path: "/" + slug, jsonld, og: crumbs[crumbs.length - 1][1].slice(1), ogAlt: h.title + " on Earthdar" }), BRAND, CATS: catTabs(catSlug),
    NAME: esc(h.title), DESC: esc(h.description), LINKS: '      <nav class="tabs" aria-label="' + esc(h.title) + '">' + h.links.map(([href, t]) => '<a href="' + href + '"' + (href === "/" + slug ? ' aria-current="page"' : "") + ">" + esc(t) + "</a>").join("") + "</nav>",
    MENU: h.groups.map(([name, tiles]) => '<section class="group"><h2>' + esc(name) + "<span>" + tiles.length + '</span></h2><div class="tiles">' + tiles.join("") + "</div></section>").join("\n"), EXTRA: gear ? gearGroup(gear) : "", FOOT, TAIL: tail(true),
  });
}

/* ---------- shells of the Worker-served event pages (src/events-route.js fills them; tokens: src/events.js fillShell) ---------- */
// storms: the Storm Tracks product with Wind and Satellite (all public domain or ads-safe: the page's ads flag follows the same rule as the catalog);
// quakes: the Earthquakes product on USGS (Auto would switch to GeoNet or Geoscience Australia near those countries and drop the epicenter mark), with plates
function shells() {
  const T = (k) => "@@" + k + "@@";
  const mapShell = (parentSlug, layers, extras, crumbs, open, gear) => {
    const P = pageBySlugLocal(parentSlug);
    return renderMap({
      slug: T("PATH"), title: T("TITLE"), seoTitle: T("SEOTITLE"), description: T("DESC"), cat: P.cat, layers, extras, view: T("VIEW"), params: T("PARAMS"), open,
      ads: layers.concat(extras).every((id) => LAYERS[id].ads || LAYERS[id].region), og: P.slug, ogAlt: T("TITLE"), crumbs,
      about: [ABOUT[P.slug] || P.description], faq: null, lists: [], related: relatedTiles(P).concat([P]).map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description })),
      topHtml: T("BELOW"), aboutLd: T("ABOUT"), ld: [T("LD")], gear,
    });
  };
  const hub = (catSlug) => fill(tpl("category.html"), {
    MARK, HEAD: head({ title: T("SEOTITLE"), description: T("DESC"), path: "/" + T("PATH"), og: catSlug === "hazards" ? T("CRUMBPATH") : catSlug, ogAlt: T("TITLE"),
      jsonld: { "@context": "https://schema.org", "@graph": [
        { "@type": "CollectionPage", "@id": url("/" + T("PATH")) + "#page", url: url("/" + T("PATH")), name: T("TITLE"), description: T("DESC"), isPartOf: { "@type": "WebSite", name: SITE.name, url: SITE.origin + "/" }, mainEntity: T("LD") },
        crumbsLd(url("/" + T("PATH")), [["Earthdar", SITE.origin + "/"], ["Hazards", url("/hazards")], [T("CRUMB"), url("/" + T("CRUMBPATH"))], [T("TITLE"), url("/" + T("PATH"))]]),
      ] } }),
    BRAND, CATS: catTabs(catSlug), NAME: T("TITLE"), DESC: T("DESC"), LINKS: T("LINKS"), MENU: T("MENU"), EXTRA: gearGroup(T("CRUMBPATH")), FOOT, TAIL: tail(true),
  });
  // Today on Earth (src/today.js, src/today-route.js): a category-style page with its own stylesheet, no ads (the page has no catalog entry, so the owner cannot switch them on)
  const todayShell = () => fill(tpl("category.html"), {
    MARK, HEAD: head({ title: T("SEOTITLE"), description: T("DESC"), path: "/" + T("PATH"), og: "today", ogAlt: T("TITLE"), extra: ['<link rel="stylesheet" href="/css/today.css">'],
      jsonld: { "@context": "https://schema.org", "@graph": T("LD") } }),
    BRAND, CATS: catTabs(null), NAME: T("TITLE"), DESC: T("LEDE"), LINKS: T("LINKS"), MENU: T("MENU"), EXTRA: "", FOOT, TAIL: tail(false),
  });
  const out = {
    storm: mapShell("hurricanes", ["storms"], ["wind", "satellite"], [["Hazards", "/hazards"], ["Hurricanes", "/hurricanes"], [T("YEAR"), "/hurricanes/" + T("YEAR")]], undefined, "storm"),
    quake: mapShell("earthquakes", ["quakes"], ["plates", "tsunami"], [["Hazards", "/hazards"], ["Earthquakes", "/earthquakes"], ["Significant", "/earthquakes/significant"]], { quakes: { source: "usgs" } }, "quake"),
    hub: hub("hazards"),
    today: todayShell(),
  };
  // the hub's og image follows its section (hurricanes / earthquakes): both exist as /og/<slug>.png
  out.hub = out.hub.replace(/\/og\/default\.png/g, "/og/@@CRUMBPATH@@.png");
  for (const [k, v] of Object.entries(out)) must(!/\{\{\w+\}\}/.test(v), "shell " + k + " has an unfilled template variable");
  return "// GENERATED by build-pages.mjs (shells()): the page shells of the Worker-served event pages. Do not edit; run `npm run build`.\n" +
    "// Each is a whole page with @@TOKEN@@ placeholders, filled by src/events-route.js with src/events.js fillShell.\n" +
    "export const SHELLS = " + JSON.stringify(out) + ";\n";
}

/* ---------- manifest, sitemaps, robots ---------- */
function manifest() {
  return JSON.stringify({
    name: "Earthdar", short_name: "Earthdar", description: SITE.seoDescription, id: "/", start_url: "/radar", scope: "/", display: "standalone",
    background_color: "#cfe9fb", theme_color: "#cfe9fb", categories: ["weather", "utilities"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png", purpose: "any" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png", purpose: "any" },
      { src: "/icons/icon-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
      { src: "/favicon.svg", sizes: "any", type: "image/svg+xml" },
    ],
    shortcuts: [["World Weather Radar", "/radar"], ["Wind Map", "/wind"], ["Earthquake Map", "/earthquakes"], ["Hurricane Tracker", "/hurricanes"]].map(([name, u]) => ({ name, url: u })),
  }, null, 2) + "\n";
}

// lastmod: the date a page's content last changed (seo-lastmod.json remembers a short hash and the date of every generated page)
const lastmodFile = path.join(root, "seo-lastmod.json");
const lastmod = fs.existsSync(lastmodFile) ? JSON.parse(fs.readFileSync(lastmodFile, "utf8")) : {};
const today = new Date().toISOString().slice(0, 10);
function dateOf(rel) {
  const c = hashes[rel]; if (c === undefined) return today;
  // what counts as a change: the page itself, not the list of all maps that every map page carries (a new page is released every day, and its tile lands in each of those lists)
  const sha = (x) => crypto.createHash("sha1").update(x).digest("hex").slice(0, 12), h = sha(c.replace(/<div class="maps-menu"[\s\S]*?(?=<script type="application\/json"|<\/body>)/, "").replace(/<section class="part" id="related">[\s\S]*?<\/section>/, ""));
  if (lastmod[rel] && lastmod[rel].h !== h && lastmod[rel].h === sha(c)) lastmod[rel].h = h;   // a record of the older kind (the whole page): keep its date
  if (!lastmod[rel] || lastmod[rel].h !== h) lastmod[rel] = { h, d: today };
  return lastmod[rel].d;
}
function urlset(items) {
  // a translated page lists all its language versions (hreflang), itself included
  const alt = (i) => I18N.alternates(i.loc).map(([L, p]) => '<xhtml:link rel="alternate" hreflang="' + L.hreflang + '" href="' + url(p) + '"/>').concat(I18N.alternates(i.loc).length ? ['<xhtml:link rel="alternate" hreflang="x-default" href="' + url(I18N.alternates(i.loc)[0][1]) + '"/>'] : []).join("");
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n' +
    items.map((i) => "  <url><loc>" + url(i.loc) + "</loc>" + alt(i) + "<lastmod>" + i.mod + "</lastmod><priority>" + i.pri + "</priority></url>").join("\n") + "\n</urlset>\n";
}
let WATER_SITEMAP = [];    // filled by the tap water pages below
let AURORA_SITEMAP = [], CAMERA_SITEMAP = [], TIME_SITEMAP = [];   // filled by the aurora pages below
let TECH_SITEMAP = [], ASTRO_SITEMAP = [];   // filled by the technology pages below
let GARDEN_SITEMAP = [];   // filled by the growing zone pages below
function sitemaps() {
  const item = (loc, rel, pri) => ({ loc, mod: dateOf(rel), pri });
  const pages = [item("/", "index.html", "1.0")]
    .concat(CATEGORIES.filter((c) => pagesIn(c.slug).length).map((c) => item("/" + c.slug, c.slug + ".html", "0.7")))
    .concat(PAGES.filter((p) => !p.hidden).map((p) => item("/" + p.slug, p.slug + ".html", p.slug === "radar" ? "0.9" : p.cat === "weather-radar" ? "0.8" : "0.8")))
    .concat(FAM.extremesHub ? [item("/" + HUB.slug, HUB.slug + ".html", "0.8")] : [])
    .concat(FAM.cityRadar ? [item("/radar/cities", "radar/cities.html", "0.6")] : [])   // 2026-12-16: a sitemap lists only pages that are built (the flags of src/keep.js)
    .concat(FAM.skyEvents ? [item("/meteor-showers/calendar", "meteor-showers/calendar.html", "0.6"), item("/solar-eclipses/upcoming", "solar-eclipses/upcoming.html", "0.6")] : [])
    .concat((FAM.skyEvents ? METEOR_EVENTS : []).map((ev) => item("/meteor-showers/" + ev.slug, "meteor-showers/" + ev.slug + ".html", "0.6")))
    .concat((FAM.skyEvents ? SOLAR_EVENTS : []).map((ev) => item("/solar-eclipses/" + ev.id, "solar-eclipses/" + ev.id + ".html", "0.6")))
    .concat((FAM.eclipseCities ? ECLIPSE2027_ADDRESSES : []).map((p) => item(p, p.slice(1) + ".html", p.endsWith("/cities") ? "0.7" : "0.6")))
    .concat((FAM.skyEvents ? LUNAR_EVENTS : []).map((ev) => item("/lunar-eclipses/" + ev.id, "lunar-eclipses/" + ev.id + ".html", "0.6")))
    .concat(AURORA_SITEMAP.map(([loc, rel, pri]) => item(loc, rel, pri)))
    .concat(WATER_SITEMAP.map(([loc, rel, pri]) => item(loc, rel, pri)))
    .concat(CAMERA_SITEMAP.map(([loc, rel, pri]) => item(loc, rel, pri)))
    .concat(TIME_SITEMAP.map(([loc, rel, pri]) => item(loc, rel, pri)))
    .concat(ASTRO_SITEMAP.map(([loc, rel, pri]) => item(loc, rel, pri)))
    .concat(GARDEN_SITEMAP.map(([loc, rel, pri]) => item(loc, rel, pri)))
    .concat(TECH_SITEMAP.map(([loc, rel, pri]) => item(loc, rel, pri)))
    .concat(FAM.satCities ? satSitemapItems(item) : []);   // satellite passes; the aurora hubs and city pages (src/aurora-pages.js)
  const cities = (FAM.cityRadar ? CITIES : []).map((c) => item("/radar/" + c.slug, "radar/" + c.slug + ".html", "0.5"));
  const out = {};
  // the translated copies of the pages in scope (i18n/): their own sitemap file, so sitemap.xml turns into an index
  const translated = pages.flatMap((i) => I18N.alternates(i.loc).slice(1).map(([L, p]) => ({ loc: p, mod: dateOf(L.code + "/" + (i.loc === "/" ? "index" : i.loc.slice(1)) + ".html"), pri: i.pri })));
  if (!translated.length && pages.length + cities.length <= SITEMAP_MAX) out["sitemap.xml"] = urlset(pages.concat(cities));
  else {
    const files = [["sitemap-pages.xml", pages]];
    if (translated.length) files.push(["sitemap-i18n.xml", translated]);
    for (let i = 0; i * SITEMAP_MAX < cities.length; i++) files.push(["sitemap-cities-" + (i + 1) + ".xml", cities.slice(i * SITEMAP_MAX, (i + 1) * SITEMAP_MAX)]);
    for (const [f, list] of files) out[f] = urlset(list);
    out["sitemap.xml"] = '<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
      files.map(([f, list]) => "  <sitemap><loc>" + url("/" + f) + "</loc><lastmod>" + list.map((i) => i.mod).sort().pop() + "</lastmod></sitemap>").join("\n") + "\n</sitemapindex>\n";
  }
  return out;
}
// sitemap-events.xml is served by the Worker (src/events-route.js): the storm and earthquake pages, which change without a deploy
const robots = () => "User-agent: *\nDisallow: /api\nDisallow: /api/\nAllow: /api/orbits\nDisallow: /data/\nDisallow: /owner\nAllow: /\n\nSitemap: " + SITE.origin + "/sitemap.xml" + (WORKER_PAGES.eventPages ? "\nSitemap: " + SITE.origin + "/sitemap-events.xml" : "") + (WORKER_PAGES.todayPages ? "\nSitemap: " + SITE.origin + "/sitemap-today.xml" : "") + "\n";   // sitemap-today.xml: the Worker (src/today-route.js)

/* ---------- run ---------- */
let changed = 0;
const I18N = createI18n({ SITE, CATEGORIES, PAGES, LAYERS, pagesIn });   // i18n/: which pages are translated is i18n/config.mjs
const SEARCH_PAGES = [];   // the English pages, for the site search index (src/search-index.js)
// links to pages that are cut (src/keep.js): a link to a removed page or family is dropped from the built page, and a tile group left empty goes with it
const DEAD_FAMILY = /^\/(radar\/[^/]+|satellite-passes\/[^/]+|sunrise-sunset\/[^/]+|sky-tonight\/[^/]+|fishing-times\/[^/]+|time\/[^/]+|time-difference\/[^/]+|northern-lights\/[^/]+|southern-lights\/[^/]+|tap-water\/[^/]+|growing-zone\/[^/]+|frost-dates\/[^/]+|speed-cameras\/[^/]+|license-plate-cameras\/[^/]+|solar-eclipses\/2027-08-02\/[^/]+)$/;
const LIVE_PATH = new Set(PAGES.map((q) => "/" + q.slug).concat(CATEGORIES.map((q) => "/" + q.slug)));
const CUT_PATH = new Set(ALL_PAGES.filter((q) => !LIVE_PATH.has("/" + q.slug)).map((q) => "/" + q.slug).concat(["/white-christmas", "/weather-radar", "/radar/cities", "/time/cities", "/meeting-planner", "/solar-eclipses/2027-08-02/cities"]).concat(FAM.astro ? [] : ASTRO_DIRS.map((d) => "/" + d)));
function dropDead(html) {
  const dead = (h) => { const u = h.split("#")[0].split("?")[0]; return !isReleased(u) && !(u === "/weather-radar" && pagesIn("weather-radar").length) && (CUT_PATH.has(u) || DEAD_FAMILY.test(u)); };
  return html.replace(/<a\s[^>]*?href="(\/[^"]*)"[^>]*>(?:(?!<\/a>)[\s\S])*<\/a>/g, (m, h) => (dead(h) ? "" : m))
    .replace(/<section class="group[^"]*"[^>]*><h2>[\s\S]*?<\/h2><div class="tiles[^"]*"><\/div><\/section>/g, "");
}
const put = (rel, c, forTranslation) => { if (rel.endsWith(".html")) c = dropDead(c); if (rel.endsWith(".html")) SEARCH_PAGES.push([rel, c.slice(0, c.indexOf("</head>") + 1 || 12000)]); for (const [r, h] of forTranslation ? [...I18N.pages(rel, c).filter((x) => x[0] === rel), ...I18N.pages(rel, dropDead(forTranslation)).filter((x) => x[0] !== rel)] : I18N.pages(rel, c)) if (write(r, h)) changed++; };   // a page in scope also writes its translated copies
put("index.html", landing());
for (const c of CATEGORIES) if (pagesIn(c.slug).length) put(c.slug + ".html", categoryPage(c));
for (const p of PAGES) put(p.slug + ".html", mapPage(p), waits(p.slug) ? withoutArticles(() => mapPage(p)) : undefined);
if (FAM.cityRadar) { for (const c of CITIES) put("radar/" + c.slug + ".html", cityPage(c)); put("radar/cities.html", cityIndex()); }
if (FAM.extremesHub) put(HUB.slug + ".html", extremesHub({ head, tpl, fill, esc, url, MARK, BRAND, FOOT, tail, SITE, crumbsLd, catTabs, ogImage }));
if (FAM.skyEvents) for (const [ev, pg] of meteorPages()) put(pg.slug + ".html", eventPage("meteor-showers", pg, ["meteors"], ["stargaze", "cloudcover", "daynight"], "sky"));
if (FAM.skyEvents) for (const [ev, pg] of solarPages()) put(pg.slug + ".html", eventPage("solar-eclipses", pg, ["eclipses"], ["sunmoon", "cloudcover"], "eclipse"));
if (FAM.skyEvents) for (const [ev, pg] of lunarPages()) put(pg.slug + ".html", eventPage("day-night", pg, ["daynight"], ["cloudcover"]));
if (FAM.skyEvents) put("meteor-showers/calendar.html", hubPage("meteor-showers/calendar", meteorHub(METEOR_EVENTS), "space", [["Space", "/space"], ["Meteor Showers", "/meteor-showers"]], "sky"));
// the 118 city pages of the total solar eclipse of August 2, 2027 and their hub (src/eclipse2027-pages.js)
{
  const h = { head, tpl, fill, esc, url, MARK, BRAND, FOOT, tail, menu, SITE, crumbsLd, faqLd, ogImage, gearPart, MAPLIBRE };
  if (FAM.eclipseCities) for (const c of ECL27_CITIES) put(c.path.slice(1) + ".html", eclipse27CityPage(c, h));
  if (FAM.eclipseCities) put("solar-eclipses/2027-08-02/cities.html", hubPage("solar-eclipses/2027-08-02/cities", eclipse27HubData(), "space", [["Space", "/space"], ["Solar Eclipses", "/solar-eclipses"]], "eclipse"));
}
if (FAM.skyEvents) put("solar-eclipses/upcoming.html", hubPage("solar-eclipses/upcoming", eclipseHub(SOLAR_EVENTS, LUNAR_EVENTS), "space", [["Space", "/space"], ["Solar Eclipses", "/solar-eclipses"]], "eclipse"));
if (FAM.auroraCities) { const au = auroraPages({ renderMap, head, tpl, fill, catTabs, gearGroup, pageBySlugLocal, BRAND, FOOT, tail, MARK, crumbsLd, url, SITE }); for (const [rel, html] of au.files) put(rel, html); AURORA_SITEMAP = au.sitemap; }   // src/aurora-pages.js
if (FAM.water) { const wt = waterPages({ tpl, fill, catTabs, head, BRAND, FOOT, tail, MARK, crumbsLd, faqLd, url, SITE }); for (const [rel, html] of wt.files) put(rel, html); WATER_SITEMAP = wt.sitemap; }   // src/water-pages.js
// the speed camera and license plate camera city pages and hubs (src/cameras-pages.js)
if (FAM.cameras) { const cp = cameraPages({ renderMap, head, tpl, fill, catTabs, BRAND, FOOT, tail, MARK, crumbsLd, url, SITE, pageBySlugLocal }); for (const [rel, html] of cp.files) put(rel, html); CAMERA_SITEMAP = cp.sitemap; }
// the current time city pages and their hub (src/timezone-pages.js)
if (FAM.time) { const tp = timezonePages({ renderMap, head, tpl, fill, catTabs, BRAND, FOOT, tail, MARK, crumbsLd, url, SITE, pageBySlugLocal }); for (const [rel, html] of tp.files) put(rel, html); TIME_SITEMAP = tp.sitemap; }
if (FAM.time) { const dp = timediffPages({ renderMap, head, tpl, fill, catTabs, BRAND, FOOT, tail, MARK, crumbsLd, url, SITE, pageBySlugLocal }); for (const [rel, html] of dp.files) put(rel, html); TIME_SITEMAP = TIME_SITEMAP.concat(dp.sitemap); }   // src/timediff-pages.js
if (FAM.astro || ASTRO_DIRS.some((d) => releasedIn(d).size)) { const ap = astroPages({ renderMap, head, tpl, fill, catTabs, BRAND, FOOT, tail, MARK, crumbsLd, url, SITE, pageBySlugLocal }, OUT, FAM.astro ? null : releasedIn); for (const [rel, html] of ap.files) put(rel, html); ASTRO_SITEMAP = ap.sitemap; }   // src/astro-pages.js
if (FAM.garden) { const gp = gardenPages({ renderMap, head, tpl, fill, catTabs, pageBySlugLocal, BRAND, FOOT, tail, MARK, crumbsLd, url, SITE }); for (const [rel, html] of gp.files) put(rel, html); GARDEN_SITEMAP = gp.sitemap; }   // src/garden-pages.js
if (FAM.tech) { const tp = techPages({ tpl, fill, catTabs, head, BRAND, FOOT, tail, MARK, crumbsLd, url, SITE, HUB_COPY }); for (const [rel, html] of tp.files) put(rel, html); TECH_SITEMAP = tp.sitemap; }   // src/tech-pages.js
// the visible-pass city pages (src/sat-pages.js), and the removal of one whose city left the list
if (FAM.satCities) for (const [rel, html] of satCityPages({ head, tpl, fill, esc, url, MARK, BRAND, FOOT, tail, menu, SITE, CATEGORIES, crumbsLd, faqLd, linkTile })) put(rel, html);
{ const dir = path.join(OUT, "satellite-passes"); for (const f of fs.existsSync(dir) ? fs.readdirSync(dir) : []) { const rel = "satellite-passes/" + f; if (f.endsWith(".html") && !written.has(rel) && fs.readFileSync(path.join(OUT, rel), "utf8").includes(MARK)) { fs.unlinkSync(path.join(OUT, rel)); console.log("removed", rel); changed++; } } }
{ const f = path.join(root, "src/generated/shells.js"), txt = shells(); fs.mkdirSync(path.dirname(f), { recursive: true }); if (!fs.existsSync(f) || fs.readFileSync(f, "utf8") !== txt) { fs.writeFileSync(f, txt); changed++; } }
put("404.html", notFound());
put("search-index.json", searchIndex(SEARCH_PAGES, { PAGES, LAYERS, CATEGORIES }));   // every page the search box can find (public/js/site-search.js)
put("manifest.webmanifest", manifest());
for (const [f, x] of Object.entries(sitemaps())) put(f, x);
put("robots.txt", robots());
changed += I18N.finish(write);   // the browser dictionaries (public/i18n/<lang>.js), the string scan, the missing-translations report
fs.writeFileSync(lastmodFile, JSON.stringify(lastmod, null, 1) + "\n");

// remove generated pages that are no longer in the catalog (and sitemaps that are no longer needed)
for (const dir of ["", "radar", "meteor-showers", "solar-eclipses", "solar-eclipses/2027-08-02", "lunar-eclipses", ...AURORA_DIRS, ...WATER_DIRS, ...CAMERA_DIRS, ...TIME_DIRS, ...ASTRO_DIRS, ...GARDEN_DIRS, ...TECH_DIRS, ...I18N.dirs(OUT)]) {
  if (!fs.existsSync(path.join(OUT, dir))) continue;
  for (const f of fs.readdirSync(path.join(OUT, dir))) {
    const rel = dir ? dir + "/" + f : f;
    if (written.has(rel)) continue;
    if (/^sitemap-.*\.xml$/.test(f) && !dir) { fs.unlinkSync(path.join(OUT, rel)); console.log("removed", rel); changed++; continue; }
    if (!f.endsWith(".html")) continue;
    if (fs.readFileSync(path.join(OUT, rel), "utf8").includes(MARK)) { fs.unlinkSync(path.join(OUT, rel)); console.log("removed", rel); changed++; }
  }
}
console.log("pages: " + PAGES.length + " maps, " + CITIES.length + " cities, " + CATEGORIES.length + " categories, " + METEOR_EVENTS.length + " meteor showers, " + SOLAR_EVENTS.length + " solar and " + LUNAR_EVENTS.length + " lunar eclipses; " + changed + " file(s) written");
