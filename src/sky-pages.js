// The Space tool pages that are not maps: Solar System (/solar-system) and Moon Phase (/moon-phase). A catalog page with `tool: "orrery" | "moon"` (src/catalog.js) is
// built here instead of as a map page: templates/sky.html, its own styles (public/css/sky.css) and scripts (public/js/sky/<tool>.js). Everything is computed in the
// visitor's browser with astronomy-engine (the same pinned copy as the Sun and Moon map, public/js/layers/space2.js); the Moon picture is public/img/moon-lroc-2k.webp.
// build-pages.mjs calls skyPage(page, helpers); the helpers are its own head(), menu(), footer and so on, so these pages share every part of the site's frame.
import { aboutHtml as copyParas } from "./copy-load.js";
import { articleHtml, articleOf } from "./article.js";
import { CITIES } from "./cities.js";
import { satPage } from "./sat-pages.js";   // the visible-pass pages (tool "passes" and "train") have their own template and script

const ASTRO = { url: "https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/astronomy.browser.min.js", sri: "sha384-LTVHvxfbG3XHla4Lu0C0s9U18B2sBOuzJIeOoVHm2t05SOOORvMbBMEVjXrGau9g" };

// the time-zone guess table: the most populous listed city of every time zone ("America/Los_Angeles" -> Los Angeles), so a visitor who has not shared a place still sees times
const TZ_GUESS = (() => {
  const best = {};
  for (const c of CITIES) if (c.tz && (!best[c.tz] || c.pop > best[c.tz].pop)) best[c.tz] = c;
  return Object.fromEntries(Object.entries(best).sort((a, b) => a[0].localeCompare(b[0])).map(([tz, c]) => [tz, [c.name, Math.round(c.lat * 100) / 100, Math.round(c.lon * 100) / 100, c.pop]]));
})();

const ico = (d) => '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + d + '"/></svg>';

/** the one Options button of a sky map and its panel (public/js/mapui.js opens it; public/css/mapui.css) */
const JUMP = (list) => list.map(([j, n, f]) => '<button type="button" data-j="' + j + '" title="' + (f ? "Forward one " : "Back one ") + n.toLowerCase() + '"><span>' + (f ? "+1 " : "\u22121 ") + "</span><span>" + n + "</span></button>").join("");
const skyOptions = (rows) => '  <button type="button" id="opt-btn" aria-expanded="false" aria-controls="options"><svg viewBox="0 0 20 20" aria-hidden="true"><path d="M3 6h14M3 14h14" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="7" cy="6" r="2.3"/><circle cx="13" cy="14" r="2.3"/></svg><span>Options</span></button>\n' +
  '  <aside id="options" aria-label="Options" hidden><div class="oh"><h2>Options</h2><button type="button" class="x" aria-label="Close">&times;</button></div><div class="ob">' + rows.map(([h, b]) => "<section><h3>" + h + "</h3>" + b + "</section>").join("") + "</div></aside>\n";

/** the Solar System stage: the canvas, the list of bodies, the scale and zoom controls, the panel and the time bar */
function orreryMain(noscript) {
  return '<main class="stage sky-stage" id="sky" data-tool="orrery">\n' +
    '  <canvas id="orrery" role="img" aria-label="The solar system seen from above: the Sun and the planets at the date shown in the bar"></canvas>\n' +
    skyOptions([["Go to", '<nav class="bodies" id="bodies" aria-label="Bodies"></nav>'],
      ["Scale", '<div class="tabs" id="scale" role="group" aria-label="Scale"><button type="button" data-s="log" aria-pressed="true" title="Every planet fits on the screen">Even spacing</button><button type="button" data-s="true" aria-pressed="false" title="Real distances (zoom in for the inner planets)">True distances</button></div>'],
      ["Speed per second", '<div class="tabs" id="t-speed" role="group" aria-label="Speed"></div>'],
      ["Jump in time", '<div class="tabs jumps">' + JUMP([["-1y", "Year", 0], ["-1m", "Month", 0], ["-1d", "Day", 0]]) + '</div><div class="tabs jumps">' + JUMP([["1y", "Year", 1], ["1m", "Month", 1], ["1d", "Day", 1]]) + "</div>"]]) +
    '  <div class="view-ctl" id="view-ctl">\n' +
    '    <div class="tabs zoom" role="group" aria-label="Zoom"><button type="button" id="zin" aria-label="Zoom in" title="Zoom in">+</button><button type="button" id="zout" aria-label="Zoom out" title="Zoom out">&minus;</button>' +
      '<button type="button" id="zreset" aria-label="Reset the view" title="Reset the view"><svg viewBox="0 0 20 20" fill="none" stroke="#000" stroke-width="1.6" aria-hidden="true"><circle cx="10" cy="10" r="5.5"/><path d="M10 1.5v4M10 14.5v4M1.5 10h4M14.5 10h4"/></svg></button></div>\n' +
    '  </div>\n' +
    '  <div class="sky-notice" id="sky-notice" role="status" hidden></div>\n' +
    '  <aside class="sky-panel" id="sky-panel" aria-label="Details" hidden>\n' +
    '    <div class="ph"><button type="button" data-n="-1" aria-label="Previous body" title="Previous">' + ico("M14 3.5v13L4 10z") + '</button><h2></h2><button type="button" data-n="1" aria-label="Next body" title="Next">' + ico("M6 3.5v13l10-6.5z") + '</button><button type="button" class="x" aria-label="Close" title="Close (Esc)">&times;</button></div>\n' +
    '    <div class="pb"></div><div class="pf"></div>\n' +
    '  </aside>\n' +
    '  <div class="sky-bar" id="time-bar">\n' +
    '    <div class="tabs" role="group" aria-label="Play"><button type="button" id="t-back" aria-pressed="false" title="Play backward"></button><button type="button" id="t-play" class="play" aria-pressed="false" title="Play"></button></div>\n' +
    '    <label class="when"><span class="sr-only">Date and time</span><input type="datetime-local" id="when" min="1000-01-01T00:00" max="2999-12-31T23:59"></label>\n' +
    '    <div class="tabs" role="group" aria-label="Now"><button type="button" id="t-now" aria-pressed="true" title="Back to the present">Now</button></div>\n' +
    '  </div>\n' +
    '  <aside class="ad-slot" data-slot="map-corner" hidden></aside>\n' +
    '  <noscript><div class="noscript">' + noscript + '</div></noscript>\n' +
    '</main>';
}

/** the Moon Phase page: the Moon and the facts, the calendar, moonrise and moonset, and the world map */
function moonMain(noscript) {
  return '<main class="sky-page moon-page" id="sky" data-tool="moon">\n' +
    '  <div class="sky-notice" id="sky-notice" role="status" hidden></div>\n' +
    '  <section class="moon-hero">\n' +
    '    <div class="moon-view">\n' +
    '      <div class="moon-frame" id="moon-frame"><canvas id="moon-canvas" width="720" height="720" role="img" aria-label="The Moon, with the part that is lit by the Sun"></canvas></div>\n' +
    '      <div class="tabs moon-tabs" id="moon-tabs" role="group" aria-label="Day and view">' +
        '<button type="button" data-a="prev" title="Previous day">&lsaquo; Day</button><button type="button" data-a="now" aria-pressed="true" title="Back to the present">Now</button><button type="button" data-a="next" title="Next day">Day &rsaquo;</button>' +
        '<button type="button" data-h="n" aria-pressed="true" title="As seen from the Northern Hemisphere">North</button><button type="button" data-h="s" aria-pressed="false" title="As seen from the Southern Hemisphere">South</button></div>\n' +
    '    </div>\n' +
    '    <div class="moon-facts">\n' +
    '      <h2 class="phase-name" id="phase-name" aria-live="polite">Moon</h2>\n' +
    '      <p class="phase-sub" id="phase-sub"></p>\n' +
    '      <dl class="kv" id="moon-kv"></dl>\n' +
    '      <h3 class="sub-h">Next</h3>\n' +
    '      <dl class="kv" id="moon-next"></dl>\n' +
    '    </div>\n' +
    '  </section>\n' +
    '  <section class="part" id="calendar"><h2>Calendar</h2>\n' +
    '    <div class="tabs cal-tabs" id="cal-tabs" role="group" aria-label="Month"><button type="button" data-m="-1" aria-label="Previous month" title="Previous month">&lsaquo;</button><span class="cal-title" id="cal-title" aria-live="polite"></span><button type="button" data-m="1" aria-label="Next month" title="Next month">&rsaquo;</button><button type="button" data-m="today" title="This month">Today</button></div>\n' +
    '    <div class="cal-grid" id="cal-grid" role="grid" aria-label="Moon phase by day"></div>\n' +
    '  </section>\n' +
    '  <aside class="ad-slot" data-slot="category" hidden></aside>\n' +
    '  <section class="part" id="rise"><h2>Moonrise and moonset</h2>\n' +
    '    <div class="place-bar" id="place-line"><button type="button" class="cycle" data-a="locate" title="Use my location">Locate</button><span class="src" title="Place for the times"></span></div>\n' +
    '    <table class="sky-table"><thead><tr><th>Day</th><th>Moonrise</th><th>Moonset</th><th>Lit</th></tr></thead><tbody id="week-body"></tbody></table>\n' +
    '  </section>\n' +
    '  <section class="part" id="where"><h2>Where the Moon is up</h2>\n' +
    '    <div class="earth-frame"><canvas id="earth-canvas" width="720" height="360" role="img" aria-label="World map: where the Moon is above the horizon now, and where it is night"></canvas></div>\n' +
    '    <p class="m" id="earth-read"></p>\n' +
    '  </section>\n' +
    '  <noscript><div class="noscript-flow">' + noscript + '</div></noscript>\n' +
    '</main>';
}

/** the Star Map stage: the sky on one canvas, the toggles, the zoom group, the place label, the panel and the time bar */
function starsMain(noscript) {
  return '<main class="stage sky-stage" id="sky" data-tool="stars">\n' +
    '  <canvas id="chart" role="img" aria-label="The sky above you: stars, constellations, planets and the Moon at the date and place shown"></canvas>\n' +
    '  <div class="chart-place" id="chart-place"></div>\n' +
    skyOptions([["Show", '<nav class="bodies" id="chart-show" aria-label="Show"></nav>'], ["Speed per second", '<div class="tabs cb-speed" id="c-speed" role="group" aria-label="Speed"></div>'],
      ["Jump in time", '<div class="tabs cb-back">' + JUMP([["-1d", "Day", 0], ["-1h", "Hour", 0]]) + '</div><div class="tabs cb-fwd">' + JUMP([["1d", "Day", 1], ["1h", "Hour", 1]]) + "</div>"]]) +
    '  <div class="view-ctl" id="view-ctl">\n' +
    '    <div class="tabs zoom" role="group" aria-label="Zoom"><button type="button" id="zin" aria-label="Zoom in" title="Zoom in">+</button><button type="button" id="zout" aria-label="Zoom out" title="Zoom out">&minus;</button>' +
      '<button type="button" id="zreset" aria-label="Reset the view" title="Reset the view"><svg viewBox="0 0 20 20" fill="none" stroke="#000" stroke-width="1.6" aria-hidden="true"><circle cx="10" cy="10" r="5.5"/><path d="M10 1.5v4M10 14.5v4M1.5 10h4M14.5 10h4"/></svg></button></div>\n' +
    '  </div>\n' +
    '  <div class="sky-notice" id="sky-notice" role="status" hidden></div>\n' +
    '  <aside class="sky-panel" id="sky-panel" aria-label="Details" hidden>\n' +
    '    <div class="ph"><h2></h2><button type="button" class="x" aria-label="Close" title="Close (Esc)">&times;</button></div>\n' +
    '    <div class="pb"></div><div class="pf"></div>\n' +
    '  </aside>\n' +
    '  <div class="chart-bar" id="time-bar">\n' +
    '    <div class="tabs cb-play" role="group" aria-label="Play"><button type="button" id="c-play" class="play" aria-pressed="false" title="Play"></button></div>\n' +
    '    <div class="scrub cb-scrub"><input type="range" id="c-scrub" min="0" max="1439" step="5" value="0" aria-label="Time of day"><i class="now-mark"></i></div>\n' +
    '    <label class="when cb-when"><span class="sr-only">Date and time</span><input type="datetime-local" id="c-when" min="1900-01-01T00:00" max="2100-12-31T23:59"></label>\n' +
    '    <div class="tabs cb-now" role="group" aria-label="Now"><button type="button" id="c-now" aria-pressed="true" title="Back to the present (Home)">Now</button></div>\n' +
    '  </div>\n' +
    '  <aside class="ad-slot" data-slot="map-corner" hidden></aside>\n' +
    '  <noscript><div class="noscript">' + noscript + '</div></noscript>\n' +
    '</main>';
}

export const SKY_TOOLS = {
  orrery: { js: "orrery", body: "is-map is-orrery", main: orreryMain, credit: [["astronomy-engine by Don Cross (MIT license), computed in your browser", "https://github.com/cosinekitty/astronomy"]] },
  moon: { js: "moon", body: "is-moon", main: moonMain, credit: [["astronomy-engine by Don Cross (MIT license), computed in your browser", "https://github.com/cosinekitty/astronomy"],
    ["the Moon picture from NASA's Scientific Visualization Studio (CGI Moon Kit, data of the Lunar Reconnaissance Orbiter LROC and LOLA instruments)", "https://svs.gsfc.nasa.gov/4720/"]] },
  stars: { js: "stars", css: "starmap", body: "is-map is-chart", main: starsMain, credit: [["astronomy-engine by Don Cross (MIT license), computed in your browser", "https://github.com/cosinekitty/astronomy"],
    ["d3-celestial by Olaf Frohn (BSD-3-Clause): stars from XHIP / Hipparcos, constellation lines and names from the IAU, the Milky Way outline by Jose R. Vieira", "https://github.com/ofrohn/d3-celestial"]] },
};

/** the whole page of a tool entry of the catalog */
const SHEET_A = '<button type="button" id="about-tab" aria-expanded="false" aria-controls="sheet"><i class="grip" aria-hidden="true"></i><span>About</span></button>\n<div id="sheet" role="region" aria-label="About">\n  <div class="sh-head"><i class="grip" aria-hidden="true"></i><span>About</span><button type="button" class="x" aria-label="Close">&times;</button></div>\n  <div class="sh-body">';
const SHEET_B = '  </div>\n</div>\n<script src="/js/mapui.js" defer></script>';
export function skyPage(p, h) {
  if (p.tool === "passes" || p.tool === "train") return satPage(p, h);
  const tool = SKY_TOOLS[p.tool]; if (!tool) throw new Error(p.slug + ": unknown tool " + p.tool);
  const { esc, url } = h, u = url("/" + p.slug), cat = h.CATEGORIES.find((c) => c.slug === p.cat), art = articleOf(p.slug), faq = art ? art.faq : (h.FAQ[p.slug] || []).length ? h.FAQ[p.slug] : null, sheet = tool.body.includes("is-map");
  const about = [h.ABOUT[p.slug] || p.description];
  const related = h.relatedTiles(p).map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description }));
  const graph = [
    { "@type": "WebPage", "@id": u + "#page", url: u, name: p.title, description: p.description, isPartOf: { "@type": "WebSite", name: h.SITE.name, url: h.SITE.origin + "/" }, breadcrumb: { "@id": u + "#crumbs" }, mainEntity: { "@id": u + "#app" },
      primaryImageOfPage: h.ogImage(p.slug) ? { "@type": "ImageObject", url: url(h.ogImage(p.slug)), width: 1200, height: 630 } : undefined },
    { "@type": "WebApplication", "@id": u + "#app", name: p.title, url: u, applicationCategory: "EducationalApplication", operatingSystem: "Any", isAccessibleForFree: true, offers: { "@type": "Offer", price: "0", priceCurrency: "USD" } },
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], [cat.name, url("/" + cat.slug)], [p.title, u]]),
    h.faqLd(u, faq),
  ].filter(Boolean);
  const noscript = "<h2>" + esc(p.title) + "</h2><p>" + esc(p.description) + "</p><p>This page needs JavaScript. Related maps: " + related.slice(0, 8).map((q) => '<a href="' + q.href + '">' + esc(q.name) + "</a>").join(", ") + ".</p>";
  const cred = tool.credit.map(([t, link]) => '<a href="' + link + '" rel="noopener">' + esc(t) + "</a>");
  const faqHtml = faq ? '<dl class="faq">' + faq.map(([q, a]) => "<dt class=\"tx\">" + esc(q) + "</dt><dd class=\"tx\">" + esc(a) + "</dd>").join("") + "</dl>" : "";
  const tiles = (list) => '<div class="tiles">' + list.map((q) => h.linkTile(q.href, q.name, q.tag, q.title)).join("") + "</div>";
  const below = '<div class="below" id="below">' +
    (art ? articleHtml(p.slug, esc, '<p class="data">Data from ' + cred.join(", ") + ".</p>") : '<section class="about" id="about"><details' + (about.join("").length > 900 ? " open" : "") + '><summary><h2>About this page</h2></summary><div class="about-in">' + copyParas(about, esc) + '<p class="data">Data from ' + cred.join(", ") + ".</p>" + faqHtml + "</div></details></section>") + (h.techLinksFor ? h.techLinksFor(p.slug) : "") +
    '<section class="part" id="related"><h2>Related maps</h2>' + tiles(related.slice(0, 12)) + "</section>" +
    '<nav class="tabs back" aria-label="Back"><a href="#" data-top>Back to the top</a></nav></div>';
  const cfg = { slug: p.slug, title: p.title, cat: p.cat, layers: [], extras: [], view: { center: [0, 0], zoom: 0 }, params: {}, ads: p.ads, tool: p.tool, defs: {} };
  return h.fill(h.tpl("sky.html"), {
    MARK: h.MARK, HEAD: h.head({ title: p.seoTitle, description: p.description, path: "/" + p.slug, robots: p.hidden ? "noindex" : undefined, jsonld: { "@context": "https://schema.org", "@graph": graph }, og: p.slug, ogAlt: p.title + " on Earthdar", extra: ['<link rel="preconnect" href="https://cdn.jsdelivr.net" crossorigin>'].concat(tool.css ? ['<link rel="stylesheet" href="/css/' + tool.css + '.css">'] : []) }),
    BODYCLASS: tool.body, BRAND: h.BRAND, TITLE: esc(p.title), MAIN: tool.main(noscript), SHEET_A: sheet ? SHEET_A : "", SHEET_B: sheet ? SHEET_B : "", BELOW: below, FOOT: h.FOOT, MENU: h.menu(p.slug, null, false),
    CONFIG: JSON.stringify(cfg).replace(/</g, "\\u003c"), TZ: JSON.stringify(TZ_GUESS).replace(/</g, "\\u003c"), ASTRO_URL: ASTRO.url, ASTRO_SRI: ASTRO.sri, TOOLJS: tool.js, TAIL: h.tail(p.ads),
  });
}
