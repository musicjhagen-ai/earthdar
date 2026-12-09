// "Current time in <city>" pages: /time/<city> (e.g. /time/tokyo) for every city of src/cities.js, and the hub /time/cities (every city, by country).
// Built by build-pages.mjs (timezonePages(helpers)); the helpers are its own renderMap(), head() and so on, so these pages share every part of the site's frame.
// Each city page is the Time Zones map (layer "timezones") opened on the city, with a live card under it. What is STATIC in the HTML (so a crawler sees it with no script):
// the IANA zone, its name, the standard offset, the clock changes of the build year (found with Intl, bisected to the minute: nothing is typed in by hand), the About text and
// the FAQ. What is LIVE (public/js/timezone-city.js, nothing is fetched): the clock, the date, the offset and abbreviation now, daylight saving now, sunrise and sunset
// (the NOAA solar position of public/js/aurora-calc.js) and the time difference to nine world cities. The clock changes are those of the year of the build.
import { CITIES } from "./cities.js";
import { fitText, esc } from "./events.js";
import { pairsOf, pairSlug, PAIR_CITIES } from "./timediff-pairs.js";

export const TIME_DIRS = ["time", "time-difference"];
export const YEAR = new Date().getUTCFullYear();
export const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
export const H12 = new Set(["US", "CA", "AU", "NZ"]);   // countries that tell time in 12 hours
const SHORT = { "United Kingdom": "UK", "United Arab Emirates": "UAE", "South Korea": "S. Korea", "The Netherlands": "Netherlands" };
export const label = (c) => c.name + ", " + (c.cc === "US" && c.region ? c.region : SHORT[c.country] || c.country);
const path = (c) => "/time/" + c.slug;
const bySlug = Object.fromEntries(CITIES.map((c) => [c.slug, c]));
// the cities the table compares with (their zones; shown by these names)
export const WORLD = [["New York", "America/New_York"], ["Los Angeles", "America/Los_Angeles"], ["London", "Europe/London"], ["Paris", "Europe/Paris"], ["Dubai", "Asia/Dubai"],
  ["Mumbai", "Asia/Kolkata"], ["Singapore", "Asia/Singapore"], ["Tokyo", "Asia/Tokyo"], ["Sydney", "Australia/Sydney"]];

/* ---------- the zone data, from Intl ---------- */
const dtf = {};
export function offsetMin(tz, ms) {
  const f = dtf[tz] || (dtf[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
  const o = {}; for (const p of f.formatToParts(new Date(ms))) o[p.type] = +p.value;
  return Math.round((Date.UTC(o.year, o.month - 1, o.day, o.hour % 24, o.minute, o.second) - Math.floor(ms / 1000) * 1000) / 60000);
}
export const MIN = 60000;
const ZONES = {};
export function zone(tz) {
  if (ZONES[tz]) return ZONES[tz];
  const t0 = Date.UTC(YEAR, 0, 1), t1 = Date.UTC(YEAR + 1, 0, 1), changes = [];
  let prevT = t0, prev = offsetMin(tz, t0);
  const seen = new Set([prev]);
  for (let t = t0 + 12 * 3600000; t <= t1; t += 12 * 3600000) {
    const o = offsetMin(tz, t); seen.add(o);
    if (o !== prev) {
      let a = prevT, b = t;   // bisect to the minute: the offset is `prev` at a and `o` at b
      while (b - a > MIN) { const m = Math.floor((a + b) / 2 / MIN) * MIN; if (m <= a) break; if (offsetMin(tz, m) === prev) a = m; else b = m; }
      changes.push({ at: b, from: prev, to: o });
    }
    prev = o; prevT = t;
  }
  const std = Math.min(...seen);
  const stdAt = [t0 + 3 * 3600000, ...changes.map((x) => x.at + 3600000)].find((t) => offsetMin(tz, t) === std) ?? t0;
  const longName = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "long" }).formatToParts(new Date(stdAt)).find((p) => p.type === "timeZoneName").value;
  return (ZONES[tz] = { tz, std, changes, longName });
}

export const utc = (m) => "UTC" + (m < 0 ? "-" : "+") + Math.floor(Math.abs(m) / 60) + (Math.abs(m) % 60 ? ":" + String(Math.abs(m) % 60).padStart(2, "0") : "");
const hours = (m) => { const a = Math.abs(m), h = Math.floor(a / 60), r = a % 60; return (h ? h + " h" : "") + (h && r ? " " : "") + (r ? r + " min" : "") || "0 h"; };
export const hmWord = (m) => { const a = Math.abs(m), h = Math.floor(a / 60), r = a % 60; return h && !r ? h + (h === 1 ? " hour" : " hours") : (h ? h + " h " : "") + r + " min"; };
export const dayOf = (c, at, from) => { const d = new Date(at + from * MIN); return MONTHS[d.getUTCMonth()] + " " + d.getUTCDate() + ", " + d.getUTCFullYear(); };
export const wall = (c, at, from) => {
  const d = new Date(at + from * MIN), h = d.getUTCHours(), m = String(d.getUTCMinutes()).padStart(2, "0");
  return H12.has(c.cc) ? ((h % 12) || 12) + ":" + m + " " + (h < 12 ? "AM" : "PM") : String(h).padStart(2, "0") + ":" + m;
};

/** the sentences about the clock changes of the year */
export function changesText(c, Z) {
  if (!Z.changes.length) return "";
  return Z.changes.map((x) => "On " + dayOf(c, x.at, x.from) + " at " + wall(c, x.at, x.from) + " local time, clocks go " + (x.to > x.from ? "forward " : "back ") + hmWord(x.to - x.from) + ", from " + utc(x.from) + " to " + utc(x.to) + ".");
}
export function dstWord(c, Z) {
  if (!Z.changes.length) return "No. " + c.name + " stays on " + utc(Z.std) + " all year, and its clocks do not change in " + YEAR + ".";
  const hi = Math.max(...Z.changes.flatMap((x) => [x.from, x.to]));
  return "Yes. " + c.name + " is on " + utc(Z.std) + " in standard time and " + utc(hi) + " in daylight saving time. " + changesText(c, Z).join(" ");
}
const stdDiff = (a, b) => {
  const d = a - b;
  return d === 0 ? "the same time as" : hmWord(d) + (d > 0 ? " ahead of" : " behind");
};

const Z0 = (c) => zone(c.tz).std;
const diffShort = (d) => (d === 0 ? "same time" : hmWord(d) + (d > 0 ? " ahead" : " behind"));

function copy(c) {
  const Z = zone(c.tz), L = label(c), changes = changesText(c, Z);
  const ref = c.tz === "America/New_York" ? WORLD[2] : WORLD[0], R = zone(ref[1]);
  const here = Z.changes.length > 0 || R.changes.length > 0;
  const about = [
    c.name + " is in the " + c.tz + " time zone (" + Z.longName + "), which is " + utc(Z.std) + " in standard time. The map above is the Earthdar time zone map opened on " + c.name + "; click any zone on it for its live clock.",
    Z.changes.length ? "Clocks change in " + c.name + " in " + YEAR + ". " + changes.join(" ") : c.name + " stays on " + utc(Z.std) + " all year: its clocks do not change in " + YEAR + ".",
    "The clock, the date, the offset, sunrise and sunset above are worked out in your browser from the time zone database that comes with it, so they follow the real rules for " + c.tz + " and update every second. Sunrise and sunset are for the center of " + c.name + " (to the nearest minute).",
  ];
  const faq = [
    ["What time zone is " + c.name + " in?", c.name + " is in the " + c.tz + " time zone (" + Z.longName + "). Standard time there is " + utc(Z.std) + "."],
    ["Does " + c.name + " use daylight saving time?", dstWord(c, Z)],
    ["What is the time difference between " + c.name + " and " + ref[0] + "?", "In standard time " + c.name + " is " + stdDiff(Z.std, R.std) + " " + ref[0] + "." + (here ? " The difference changes when only one of the two cities changes its clocks. The table above shows the difference right now." : " Neither city changes its clocks in " + YEAR + ", so the difference stays the same all year.")],
    ["How do I see the time in " + c.name + " on a map?", "Use the map at the top of this page: it is the Earthdar time zone map centered on " + c.name + ". Click a zone for its live clock, date and daylight saving status."],
  ];
  return { Z, L, about, faq, ref };
}

/** the live card: static rows here, the live ones by public/js/timezone-city.js */
function card(c, d) {
  const Z = d.Z, row = (k, v, id) => '<tr><th scope="row">' + esc(k) + "</th><td" + (id ? ' id="' + id + '"' : "") + ">" + (v == null ? "" : esc(v)) + "</td></tr>";
  const dstStatic = Z.changes.length ? "Yes: " + utc(Z.std) + " standard, changes in " + YEAR : "No";
  const data = { tz: c.tz, lat: c.lat, lon: c.lon, h12: H12.has(c.cc), name: c.name, world: WORLD.filter((w) => !c.name.startsWith(w[0])), std: Z.std };
  const cmp = data.world.map((w) => "<tr data-tz=\"" + esc(w[1]) + "\"><th scope=\"row\">" + esc(w[0]) + "</th><td class=\"t\"></td><td class=\"d\">" + esc(diffShort(Z.std - zone(w[1]).std))+ "</td></tr>").join("");
  const changes = changesText(c, Z);
  return '<link rel="stylesheet" href="/css/timezone.css">\n' +
    '<section class="part tz-live" id="time"><h2>Local time</h2>' +
    '<div class="tz-big" id="tz-time" aria-hidden="true"></div><p class="tz-date" id="tz-date">' + esc(Z.longName + " (" + utc(Z.std) + ")") + "</p>" +
    '<table class="fc facts tz-facts"><tbody>' + row("Time zone", c.tz) + row("UTC offset now", utc(Z.std), "tz-off") + row("Abbreviation", "", "tz-abbr") + row("Standard time", utc(Z.std)) + row("Daylight saving", dstStatic, "tz-dst") +
    row("Sunrise", "", "tz-rise") + row("Sunset", "", "tz-set") + row("Daylight", "", "tz-len") + "</tbody></table>" +
    '<p class="m">Live in your browser, updated every second. Sunrise and sunset are for the center of ' + esc(c.name) + ".</p></section>" +
    '<section class="part tz-live" id="difference"><h2>Time difference</h2><table class="fc facts tz-cmp"><thead><tr><th scope="col">City</th><th scope="col">Time there</th><th scope="col">' + esc(c.name) + "</th></tr></thead><tbody>" + cmp + "</tbody></table></section>" +
    (changes.length ? '<section class="part" id="changes"><h2>Clock changes in ' + YEAR + "</h2><ul class=\"tz-list\">" + changes.map((t) => "<li>" + esc(t) + "</li>").join("") + "</ul></section>" : "") +
    '<script type="application/json" id="tz-place">' + JSON.stringify(data).replace(/</g, "\\u003c") + "</script>" +
    '<script src="/js/aurora-calc.js" defer></script><script src="/js/timezone-city.js" defer></script>';
}

function cityPage(c, h) {
  const d = copy(c), L = d.L, Z = d.Z;
  const seoTitle = fitText(["Current Time in " + L + ": Live Clock | Earthdar", "Current Time in " + L + " | Earthdar", "Time in " + L + " | Earthdar", "Time in " + c.name + " | Earthdar"], 60);
  const description = fitText([
    "What time is it in " + L + "? Live local time and date, UTC offset, daylight saving, sunrise and sunset, and the time difference to 9 major cities.",
    "What time is it in " + L + "? Live local time, UTC offset, daylight saving, sunrise, sunset and the difference to major cities.",
    "Current time in " + L + ": live clock, UTC offset and daylight saving.",
  ], 155);
  const near = (c.near || []).map((s) => bySlug[s]).filter(Boolean).map((q) => ({ html: '<a class="tile" href="' + path(q) + '" title="' + esc("Current time in " + label(q)) + '" data-tz="' + esc(q.tz) + '" data-h12="' + (H12.has(q.cc) ? 1 : 0) + '"><span class="tag">' + esc(utc(zone(q.tz).std)) + '</span><span class="name">' + esc(q.name) + "</span></a>" }));
  const tz = h.pageBySlugLocal("time-zones");
  // the time difference pages of the city (when it has them), or else the meeting planner opened on it
  const mine = pairsOf(c.slug).map(([a, b]) => (a.slug === c.slug ? b : a)).slice(0, 8);
  const diff = mine.length
    ? mine.map((o) => { const [a, b] = PAIR_CITIES.indexOf(c) < PAIR_CITIES.indexOf(o) ? [c, o] : [o, c]; return { href: "/time-difference/" + pairSlug(a, b), name: o.name, tag: diffShort(Z0(c) - Z0(o)), title: "Time difference between " + c.name + " and " + o.name }; })
    : ["new-york-city", "london", "tokyo"].map((s) => bySlug[s]).map((o) => ({ href: "/meeting-planner?c=" + c.slug + "," + o.slug, name: o.name, tag: diffShort(Z0(c) - Z0(o)), title: "Meeting planner: " + c.name + " and " + o.name }));
  const related = [{ href: "/time/cities", name: "Time by City", tag: "All cities", title: "Current time in " + CITIES.length + " cities" }]
    .concat(["time-zones", "day-night", "sunrise-sunset-moon", "distance-between-cities"].map((s) => h.pageBySlugLocal(s)).filter(Boolean).map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description })));
  const slug = "time/" + c.slug;
  return {
    path: slug, seoTitle, description,
    map: {
      slug, title: "Current Time in " + c.name, seoTitle, description, cat: "earth", layers: ["timezones"], extras: ["daynight"], ads: true,
      view: { center: [c.lon, c.lat], zoom: 3.4 }, params: {}, og: "time-zones", ogAlt: "Current time in " + L + " on Earthdar",
      crumbs: [["Earth", "/earth"], [tz ? tz.menu : "Time Zones", "/time-zones"]], about: d.about, faq: d.faq,
      lists: [{ id: "nearby", title: "Time in nearby cities", items: near }, { id: "timediff", title: "Time difference", items: diff }].filter((l) => l.items.length), related, topHtml: card(c, d),
      aboutLd: { "@type": "Place", name: c.name, geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lon }, address: { "@type": "PostalAddress", addressRegion: c.region || undefined, addressCountry: c.cc } },
    },
  };
}

/** the hub: every city, by country (the biggest city first), with its live time */
function hubHtml(h) {
  const u = h.url("/time/cities"), n = CITIES.length;
  const countries = [...new Set(CITIES.map((c) => c.country))].sort((a, b) => a.localeCompare(b));
  const seoTitle = fitText(["Time by City: Current Time in " + n + " Cities | Earthdar", "Time by City | Earthdar"], 60);
  const description = fitText([
    "Current local time in " + n + " cities in " + countries.length + " countries, from New York to Tokyo: live clocks, UTC offsets, daylight saving and a time zone map.",
    "Current local time in " + n + " cities: live clocks, UTC offsets and daylight saving.",
  ], 155);
  const tile = (c) => '<a class="tile" href="' + path(c) + '" title="' + esc("Current time in " + label(c)) + '" data-tz="' + esc(c.tz) + '" data-h12="' + (H12.has(c.cc) ? 1 : 0) + '"><span class="tag">' + esc(utc(zone(c.tz).std)) + '</span><span class="name">' + esc(c.name) + "</span></a>";
  const big = CITIES.slice().sort((a, b) => b.pop - a.pop).slice(0, 12);
  const groups = '<section class="group"><h2>Largest cities<span>' + big.length + '</span></h2><div class="tiles">' + big.map(tile).join("") + "</div></section>\n" +
    countries.map((co) => { const cs = CITIES.filter((c) => c.country === co).sort((a, b) => b.pop - a.pop); return '<section class="group"><h2>' + esc(co) + "<span>" + cs.length + '</span></h2><div class="tiles">' + cs.map(tile).join("") + "</div></section>"; }).join("\n");
  const links = [["/time-zones", "Time zone map"], ["/time/cities", "Time by city"], ["/day-night", "Day and night"]];
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: "Time by City", description, isPartOf: { "@type": "WebSite", name: h.SITE.name, url: h.SITE.origin + "/" }, mainEntity: { "@type": "ItemList", itemListElement: CITIES.slice(0, 200).map((c, i) => ({ "@type": "ListItem", position: i + 1, url: h.url(path(c)), name: "Current time in " + label(c) })) } },
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], ["Earth", h.url("/earth")], ["Time Zones", h.url("/time-zones")], ["By city", u]]),
  ] };
  return h.fill(h.tpl("category.html"), {
    MARK: h.MARK, HEAD: h.head({ title: seoTitle, description, path: "/time/cities", jsonld, og: "time-zones", ogAlt: "Time by city on Earthdar" }), BRAND: h.BRAND, CATS: h.catTabs("earth"),
    NAME: "Time by City", DESC: esc(description),
    LINKS: '      <nav class="tabs" aria-label="Time">' + links.map(([href, t]) => '<a href="' + href + '"' + (href === "/time/cities" ? ' aria-current="page"' : "") + ">" + esc(t) + "</a>").join("") + "</nav>",
    MENU: '<link rel="stylesheet" href="/css/timezone.css">\n' + groups, EXTRA: "", FOOT: h.FOOT, TAIL: h.tail(true) + '\n<script src="/js/timezone-city.js" defer></script>',
  });
}

/** every time city page and the hub: files [[file under public/, html]] and sitemap rows [[address, file, priority]] */
export function timezonePages(h) {
  const files = [["time/cities.html", hubHtml(h)]], sitemap = [["/time/cities", "time/cities.html", "0.6"]];
  for (const c of CITIES) { const p = cityPage(c, h); files.push([p.path + ".html", h.renderMap(p.map)]); sitemap.push(["/" + p.path, p.path + ".html", "0.5"]); }
  return { files, sitemap };
}

/** the strip of links under the time zone map: the hub and the biggest cities */
export function timezoneLinks(slug, linksHtml) {
  if (slug !== "time-zones") return "";
  return linksHtml([["/time/cities", "Time by City"], ["/meeting-planner", "Meeting Planner"], ["/time-difference", "Time Difference"]].concat(CITIES.slice().sort((a, b) => b.pop - a.pop).slice(0, 5).map((c) => [path(c), label(c)])), "Cities");
}
