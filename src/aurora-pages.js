// "Northern lights tonight in <city>" pages: /northern-lights/<city> (and /southern-lights/<city> for the south), their hubs /northern-lights and /southern-lights.
// Built by build-pages.mjs (auroraPages(helpers)); the helpers are its own renderMap(), head(), menu pieces and so on, so these pages share every part of the site's frame.
// Each city page is the Aurora Forecast map opened on the city (a small map), with the live card below it. What is STATIC in the HTML (so a crawler sees it with no script):
// the geomagnetic latitude, the Kp needed, the direction, the dark hours of every month, the About text and the FAQ. What is LIVE (public/js/aurora-city.js, one small file
// per page view from /data/aurora/state.json, written hourly by pipeline/aurora/build-aurora.mjs): tonight's chance, the Kp forecast against the Kp needed, OVATION now,
// the dark hours tonight, the cloud cover tonight (NOAA GFS), the direction and the next 24 hours.
import { PLACES, placePath, southern, nearest } from "./aurora-places.js";
import { AuroraCalc as A } from "./aurora-lib.js";
import { fitText, esc } from "./events.js";

const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const H12 = new Set(["US", "CA", "AU", "NZ"]);   // countries that tell time in 12 hours
const YEAR = 2026;                                // the year of the month table (the dark hours of a date change by a minute or two from year to year)

const kindOf = (p) => (southern(p) ? "Southern Lights" : "Northern Lights");
const hemi = (p) => (southern(p) ? "S" : "N");
const clock = (ms, tz, h12) => new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: h12 ? "numeric" : "2-digit", minute: "2-digit", hour12: !!h12 }).format(new Date(ms)).replace(/^24:/, "00:");
const hm = (h) => { const m = Math.round(h * 60); return Math.floor(m / 60) + " h " + String(m % 60).padStart(2, "0") + " min"; };
const needText = (n) => (n > 9 ? "9+" : String(n));
const gText = (n) => (n > 9 ? "G5" : A.gScale(n) ? "G" + A.gScale(n) : "any");

/** the dark stretch (Sun more than 12 degrees below the horizon) around local midnight on the 15th of each month */
function monthTable(p) {
  const h12 = H12.has(p.cc), out = [];
  for (let m = 0; m < 12; m++) {
    const noon = Date.UTC(YEAR, m, 15, 12) - (p.lon / 15) * A.HOUR, spans = A.darkSpans(p.lat, p.lon, noon, noon + 30 * A.HOUR), mid = noon + 12 * A.HOUR;
    const s = spans.find((x) => x[0] <= mid && x[1] >= mid);
    if (!s) out.push({ month: MONTHS[m], hours: 0, from: null, to: null });
    else if (s[0] <= noon + 1 && s[1] >= noon + 30 * A.HOUR - 1) out.push({ month: MONTHS[m], hours: 24, from: "all", to: "all" });
    else out.push({ month: MONTHS[m], hours: (s[1] - s[0]) / A.HOUR, from: clock(s[0], p.tz, h12), to: clock(s[1], p.tz, h12) });
  }
  return out;
}
/** "September to April" from the months that are dark enough (6 hours or more); the stretch may wrap over the new year */
function seasonText(tab, min = 6) {
  const on = tab.map((r) => r.hours >= min);
  if (on.every(Boolean)) return "all year";
  if (!on.some(Boolean)) return "never";
  let start = on.findIndex((v, i) => v && !on[(i + 11) % 12]);
  const runs = []; let len = 0;
  for (let k = 0; k < 12; k++) { const i = (start + k) % 12; if (on[i]) len++; else { if (len) runs.push([(start + k - len) % 12, (start + k - 1) % 12]); len = 0; } }
  if (len) runs.push([(start + 12 - len) % 12, (start + 11) % 12]);
  return runs.map(([a, b]) => (a === b ? MONTHS[a] : MONTHS[a] + " to " + MONTHS[b])).join(" and ");
}

function copy(p, tab) {
  const south = southern(p), kind = kindOf(p).toLowerCase(), mag = Math.abs(A.geomagLat(p.lat, p.lon)), raw = A.kpNeedRaw(p.lat, p.lon), need = Math.max(0, raw);
  const b = A.bearingToPole(p.lat, p.lon), dir = A.dir16(b), look = A.lookAt(A.geomagLat(p.lat, p.lon), p.lat, p.lon, 2);
  const season = seasonText(tab), longest = tab.reduce((a, r) => (r.hours > a.hours ? r : a)), shortest = tab.reduce((a, r) => (r.hours < a.hours ? r : a));
  const dec = tab[11], jun = tab[5];
  const gNote = need >= 5 ? " (G" + A.gScale(need) + ")" : "";
  const freq = need >= 5 && need <= 9 ? " NOAA counts about " + A.DAYS_PER_CYCLE[need] + " days per 11-year solar cycle with a storm that strong." : need > 9 ? " That is beyond the Kp scale, so it takes the strongest storms there are." : "";
  const where = [p.region, p.country].filter((x) => x && !p.name.includes(x)).join(", ");
  let p1;
  if (raw <= 0) p1 = p.name + " (" + where + ") sits at " + mag.toFixed(1) + "° " + hemi(p) + " geomagnetic latitude, under the auroral oval. The " + kind + " can show on most clear, dark nights, even when the Kp index is 0 or 1. In a storm the oval grows toward the " + (south ? "north" : "south") + " and the aurora can fill the sky overhead.";
  else if (need <= 2) p1 = p.name + " (" + where + ") sits at " + mag.toFixed(1) + "° " + hemi(p) + " geomagnetic latitude, close to the auroral oval. A Kp of " + need + " or more brings the " + kind + " low over the " + dir + " horizon on a clear, dark night, and stronger storms lift it higher.";
  else p1 = p.name + " (" + where + ") sits at " + mag.toFixed(1) + "° " + hemi(p) + " geomagnetic latitude. The " + kind + " show low on the " + dir + " horizon when the Kp index reaches " + needText(need) + gNote + " or more.";
  p1 += freq;
  const darkLine = jun.hours >= 24 || dec.hours >= 24
    ? "The Sun stays far enough below the horizon for the sky to be dark all day around the " + (dec.hours >= 24 ? "December" : "June") + " solstice."
    : "The sky is dark enough for the " + kind + " (the Sun more than 12° below the horizon) for about " + Math.round(longest.hours) + " hours in " + longest.month + " and " + (shortest.hours >= 1 ? "about " + Math.round(shortest.hours) + " hours" : "not at all") + " in " + shortest.month + ".";
  const p2 = darkLine + " Dark enough for at least six hours: " + season + ". Activity peaks around the equinoxes, in March and September.";
  const p3 = "Face " + dir + " (a compass bearing of " + Math.round(b) + "°, toward the geomagnetic " + (south ? "south" : "north") + " pole) with a clear horizon and no lights in your eyes. " + p.note;
  const p4 = "This page reads NOAA's Kp forecast for the next three days and compares it with the Kp needed in " + p.name + ", adds the NOAA GFS cloud forecast and the dark hours worked out from the Sun's position, and shows NOAA's OVATION aurora model for the next 30 to 90 minutes. All of it is refreshed every hour.";
  const faq = [
    ["Can you see the " + kind + " in " + p.name + "?", raw <= 0
      ? "Yes. " + p.name + " is under the auroral oval, so the aurora shows on many clear nights in the dark season (" + season + "), even at Kp 0 to 2."
      : "Sometimes. " + p.name + " needs a geomagnetic storm of Kp " + needText(need) + " or more" + gNote + " to see the aurora low on the " + dir + " horizon, and a clear, dark sky." + freq],
    ["What Kp index do you need to see the " + kind + " in " + p.name + "?", raw <= 0
      ? "Any Kp: " + p.name + " is inside the oval. A higher Kp makes the aurora brighter and moves it overhead and toward the " + (south ? "north" : "south") + "."
      : "About Kp " + needText(need) + (A.gScale(need) ? ", a G" + A.gScale(need) + " storm" : "") + ". The number comes from the geomagnetic latitude of " + p.name + " (" + mag.toFixed(1) + "° " + hemi(p) + ") and can be off by one Kp step."],
    ["When is the best time to see the " + kind + " in " + p.name + "?", "Between about 10 p.m. and 2 a.m. local time on a clear night with no Moon, in " + season + ". Around the March and September equinoxes storms are more common."],
    ["Which way do I look for the " + kind + " in " + p.name + "?", look.mode === "equator"
      ? "Toward the " + A.dir16((b + 180) % 360) + " in a storm, because " + p.name + " is north of the oval; in quiet conditions look overhead."
      : "Toward the " + dir + " (a bearing of " + Math.round(b) + "°), where the aurora arcs. In a strong storm it climbs higher and can reach overhead."],
    ["Where does this " + p.name + " aurora forecast come from?", "From NOAA: the Space Weather Prediction Center's Kp forecast and OVATION aurora model, and the GFS weather model for cloud cover. The dark hours are computed from the position of the Sun."],
  ];
  return { about: [p1, p2, p3, p4], faq, season, need, mag, dir, b };
}

/** the live card below the map: its static rows are filled here, the live ones by public/js/aurora-city.js */
function card(p, d, tab) {
  const south = southern(p), h12 = H12.has(p.cc), raw = A.kpNeedRaw(p.lat, p.lon);
  const data = { slug: p.slug, name: p.name, lat: p.lat, lon: p.lon, tz: p.tz, need: d.need, raw, g: A.gScale(d.need), mag: Math.round(d.mag * 10) / 10, bearing: Math.round(d.b), south, h12, kind: kindOf(p) };
  const TIPS = { "Chance": "Aurora and sky together, for the dark hours tonight", "Kp needed": "The Kp index at which the aurora shows low on the horizon here", "Kp forecast": "NOAA's highest forecast Kp during the dark hours", "Aurora now": "NOAA OVATION: the chance of aurora in the next 30 to 90 minutes", "Dark": "The Sun is more than 12 degrees below the horizon", "Moon": "The share of the Moon that is lit", "Clouds": "Total cloud cover during the dark hours, NOAA GFS forecast", "Look": "Toward the geomagnetic pole, where the aurora arcs" };
  const row = (k, id, v, raw) => '<tr><th scope="row" title="' + esc(TIPS[k] || "") + '">' + esc(k) + '</th><td id="' + id + '">' + (raw ? v : esc(v)) + "</td></tr>";
  const compass = '<svg class="au-compass" viewBox="0 0 40 40" aria-hidden="true"><circle cx="20" cy="20" r="18.5"/><path id="au-arrow" d="M20 4.5 25 22 20 18.8 15 22Z" transform="rotate(' + Math.round(d.b) + ' 20 20)"/></svg>';
  const tours = p.tour ? '<section class="part trips" data-trips hidden><h2>Tours</h2><div class="tiles"><a class="tile" data-q="' + esc(p.tour) + '"><span class="tag">GetYourGuide</span><span class="name">' + esc(p.name + " " + (south ? "southern" : "northern") + " lights tours") + "</span></a></div></section>" : "";
  const months = '<section class="part" id="months"><h2>Dark hours by month</h2><table class="fc facts au-months"><thead><tr><th scope="col">Month</th><th scope="col">Dark from</th><th scope="col">Until</th><th scope="col">Hours</th></tr></thead><tbody>' +
    tab.map((r) => "<tr><th scope=\"row\">" + r.month + "</th><td>" + (r.from === "all" ? "All day" : r.from ? esc(r.from) : "No darkness") + "</td><td>" + (r.from === "all" ? "" : r.to ? esc(r.to) : "") + "</td><td>" + (r.hours ? (r.hours >= 24 ? "24" : r.hours.toFixed(1)) : "0") + "</td></tr>").join("") + "</tbody></table></section>";
  return '<link rel="stylesheet" href="/css/aurora.css">\n' +
    '<section class="part aurora-live" id="tonight" data-slug="' + p.slug + '"><h2>Tonight in ' + esc(p.name) + ' <span class="ev-tag" id="au-tag" hidden></span></h2>' +
    '<script type="application/json" id="aurora-place">' + JSON.stringify(data).replace(/</g, "\\u003c") + "</script>" +
    '<table class="fc facts au-facts"><tbody>' +
    '<tr id="au-storm-row" hidden><th scope="row">Storm</th><td id="au-storm"></td></tr>' +
    row("Chance", "au-chance", "Loading") +
    row("Kp needed", "au-need", needText(d.need) + " (" + gText(d.need) + ")") +
    row("Kp forecast", "au-kp", "") +
    row("Aurora now", "au-now", "") +
    row("Dark", "au-dark", "") +
    row("Moon", "au-moon", "") +
    row("Clouds", "au-cloud", "") +
    row("Look", "au-look", compass + '<span id="au-look-t">' + esc(A.dir16(d.b)) + " (" + Math.round(d.b) + "°)</span>", true) +
    "</tbody></table>" +
    '<div class="au-slots" id="au-slots"></div><div class="au-chart" id="au-chart"></div>' +
    '<p class="m au-src" id="au-src"></p>' +
    '<nav class="tabs au-actions" aria-label="Alerts"><button type="button" id="au-alert" aria-pressed="false" title="A push alert when an aurora storm is forecast" hidden>Aurora alerts</button></nav>' +
    "<noscript><p class=\"m\">Tonight's forecast needs JavaScript.</p></noscript></section>" + months + tours +
    '<script src="/js/aurora-calc.js" defer></script><script src="/js/aurora-city.js" defer></script><script src="/js/trips.js" defer></script>';
}

/** one city page, as the descriptor build-pages.mjs hands to renderMap */
export function cityPage(place, h) {
  const p = place.full ? { ...place, name: place.full } : place;   // two places with one name (Portland) carry their state in the title and the text
  const tab = monthTable(p), d = copy(p, tab), kind = kindOf(p), south = southern(p);
  const seoTitle = fitText([kind + " Tonight in " + p.name + ": Live Forecast | Earthdar", kind + " Tonight in " + p.name + ": Forecast | Earthdar", kind + " in " + p.name + " Tonight | Earthdar", p.name + " " + kind + " Tonight | Earthdar"], 60);
  const need = needText(d.need), where = p.region && !p.name.includes(p.region) ? p.name + ", " + p.region : p.name;
  const description = fitText([
    kind + " tonight in " + where + ": live Kp forecast against the Kp " + need + " needed here, dark hours, cloud cover and which way to look.",
    kind + " tonight in " + p.name + ": the live Kp forecast against the Kp " + need + " needed, dark hours, cloud cover and where to look.",
    kind + " tonight in " + p.name + ": Kp forecast, Kp " + need + " needed, dark hours and clouds.",
    kind + " tonight in " + p.name + ": forecast, dark hours and clouds.",
  ], 155);
  const near = nearest(p.lat, p.lon, 6, p.slug).map(([q]) => ({ href: placePath(q), name: q.name, tag: q.region || q.country, title: kindOf(q) + " tonight in " + q.name, html: '<a class="tile" href="' + placePath(q) + '" data-au="' + q.slug + '" data-lat="' + q.lat.toFixed(2) + '" data-lon="' + q.lon.toFixed(2) + '" title="' + esc(kindOf(q) + " tonight in " + q.name) + '"><span class="tag">' + esc(q.region || q.country) + '</span><span class="name">' + esc(q.name) + "</span></a>" }));
  const hub = southern(p) ? "/southern-lights" : "/northern-lights";
  const rel = (slug) => h.pageBySlugLocal(slug);
  const related = [{ href: hub, name: kind, tag: "All places", title: kind + " tonight in every place on Earthdar" }, ...["aurora", "stargazing", "moon-phase", "day-night"].map(rel).filter(Boolean).map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description }))];
  return {
    path: placePath(p).slice(1), seo: { title: seoTitle, description },
    map: {
      slug: placePath(p).slice(1), title: p.name + " " + kind, seoTitle, description, cat: "space", layers: ["aurora"], extras: ["daynight", "cloudcover"],
      view: { center: [p.lon, p.lat], zoom: 3.4 }, params: { aurora: { place: { slug: p.slug, name: p.name, lat: p.lat, lon: p.lon } } },
      og: "aurora", ogAlt: kind + " tonight in " + p.name + " on Earthdar",
      crumbs: [["Space", "/space"], [kind, hub]], about: d.about, faq: d.faq, lists: [{ id: "nearby", title: "Nearby places", items: near }],
      related, topHtml: card(p, d, tab), aboutLd: { "@type": "Place", name: p.name, geo: { "@type": "GeoCoordinates", latitude: p.lat, longitude: p.lon }, address: { "@type": "PostalAddress", addressRegion: p.region || undefined, addressCountry: p.cc } },
      gear: "aurora",
    },
  };
}

/** a hub: every place of one hemisphere, by country, with a live "Best tonight" group filled by public/js/aurora-city.js */
function hubHtml(list, south, h) {
  const kind = south ? "Southern Lights" : "Northern Lights", slug = south ? "southern-lights" : "northern-lights", u = h.url("/" + slug);
  const countries = [...new Set(list.map((p) => p.country))], n = list.length, nc = countries.length;
  const title = n + " places";
  const seoTitle = fitText([kind + " Tonight by City: Forecast for " + n + " Places | Earthdar", kind + " Tonight: Forecast for " + n + " Cities | Earthdar", kind + " Tonight by City | Earthdar"], 60);
  const description = fitText(south
    ? [kind + " forecast for " + n + " places in Australia and New Zealand: tonight's chance, the Kp needed, dark hours and cloud cover, from NOAA data updated hourly.", kind + " forecast for " + n + " places in Australia and New Zealand: chance tonight, Kp needed, dark hours and clouds."]
    : [kind + " forecast for " + n + " places in " + nc + " countries, from Alaska to Scandinavia to Scotland: tonight's chance, the Kp needed, dark hours and cloud cover.", kind + " forecast for " + n + " places in " + nc + " countries: tonight's chance, Kp needed, dark hours and cloud cover.", kind + " forecast for " + n + " places: chance tonight, Kp needed, dark hours and clouds."], 155);
  const tile = (p) => '<a class="tile" href="' + placePath(p) + '" data-au="' + p.slug + '" data-lat="' + p.lat.toFixed(2) + '" data-lon="' + p.lon.toFixed(2) + '" title="' + esc(kind + " tonight in " + p.name) + '"><span class="tag">' + esc(p.region || p.country) + '</span><span class="name">' + esc(p.name) + "</span></a>";
  const groups = countries.map((c) => { const ps = list.filter((p) => p.country === c); return '<section class="group"><h2>' + esc(c) + "<span>" + ps.length + '</span></h2><div class="tiles">' + ps.map(tile).join("") + "</div></section>"; }).join("\n");
  const best = '<section class="group au-best" id="best" hidden><h2>Best tonight<span id="best-n"></span></h2><div class="tiles"></div></section>';
  const links = [["/northern-lights", "Northern lights"], ["/southern-lights", "Southern lights"], ["/aurora", "Aurora map"]];
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: kind + " by city", description, isPartOf: { "@type": "WebSite", name: h.SITE.name, url: h.SITE.origin + "/" }, mainEntity: { "@type": "ItemList", itemListElement: list.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: h.url(placePath(p)), name: kind + " tonight in " + p.name })) } },
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], ["Space", h.url("/space")], ["Aurora", h.url("/aurora")], [kind, u]]),
  ] };
  const html = h.fill(h.tpl("category.html"), {
    MARK: h.MARK, HEAD: h.head({ title: seoTitle, description, path: "/" + slug, jsonld, og: "aurora", ogAlt: kind + " tonight by city on Earthdar" }), BRAND: h.BRAND, CATS: h.catTabs("space"),
    NAME: esc(kind + " by City"), DESC: esc(description),
    LINKS: '      <nav class="tabs" aria-label="' + esc(kind) + '">' + links.map(([href, t]) => '<a href="' + href + '"' + (href === "/" + slug ? ' aria-current="page"' : "") + ">" + esc(t) + "</a>").join("") + "</nav>",
    MENU: '<link rel="stylesheet" href="/css/aurora.css">\n' + best + "\n" + groups, EXTRA: h.gearGroup("aurora"), FOOT: h.FOOT,
    TAIL: h.tail(true) + '\n<script src="/js/aurora-calc.js" defer></script><script src="/js/aurora-city.js" defer></script>',
  });
  return { title, html };
}

/** every aurora page: [[file under public/, html]] and the sitemap rows [[address, file, priority]] */
export function auroraPages(h) {
  const files = [], sitemap = [];
  for (const south of [false, true]) {
    const list = PLACES.filter((p) => southern(p) === south), slug = south ? "southern-lights" : "northern-lights";
    files.push([slug + ".html", hubHtml(list, south, h).html]); sitemap.push(["/" + slug, slug + ".html", "0.7"]);
  }
  for (const p of PLACES) {
    const c = cityPage(p, h);
    files.push([c.path + ".html", h.renderMap(c.map)]); sitemap.push(["/" + c.path, c.path + ".html", "0.6"]);
  }
  return { files, sitemap };
}
export const AURORA_DIRS = ["northern-lights", "southern-lights"];
/** the strip of links under the Aurora Forecast map and on the Space hub */
export const AURORA_LINKS = [["/northern-lights", "Northern lights by city"], ["/southern-lights", "Southern lights by city"]];
