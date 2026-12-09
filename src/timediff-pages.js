// Time and unit tools: the Meeting Planner (/meeting-planner), a Time Difference page for every pair of src/timediff-pairs.js (/time-difference/<a>-<b>), their hub
// (/time-difference) and the Weather Unit Converter (/weather-unit-converter). Built by build-pages.mjs (timediffPages(helpers)), the same way as src/timezone-pages.js,
// and the clock changes are found the same way (Intl, bisected to the minute: nothing is typed in by hand).
// What is STATIC in the HTML (so a crawler sees it with no script): the standard offsets, the difference in standard time, the dates on which the difference changes in the
// year of the build, the best time to call, the About text and the FAQ. What is LIVE (nothing is fetched): the clocks, the difference now and the 24 hour grid
// (public/js/meeting-planner.js), and the converter (public/js/weather-converter.js, with public/js/weather-units.js for the maths).
import { CITIES } from "./cities.js";
import { fitText, esc } from "./events.js";
import { zone, offsetMin, utc, hmWord, dayOf, label, H12, YEAR, MIN, changesText, dstWord } from "./timezone-pages.js";
import { PAIRS, PAIR_CITIES, pairSlug, pairsOf } from "./timediff-pairs.js";
import "../public/js/weather-units.js";

const W = globalThis.WeatherUnits;
const bySlug = Object.fromEntries(CITIES.map((c) => [c.slug, c]));
const dropYear = (s) => s.replace(/, \d{4}$/, "");
const phrase = (d, A, B) => (d === 0 ? A + " and " + B + " are on the same time" : A + " is " + hmWord(d) + (d > 0 ? " ahead of " : " behind ") + B);
const short = (d) => (d === 0 ? "same time" : hmWord(d) + (d > 0 ? " ahead" : " behind"));

/** a clock reading from fractional hours (13.5 -> 1:30 PM, or 13:30) */
export function clockText(x, h12) {
  const t = Math.round(x * 60), h = ((Math.floor(t / 60) % 24) + 24) % 24, m = ((t % 60) + 60) % 60;
  return h12 ? ((h % 12) || 12) + ":" + String(m).padStart(2, "0") + " " + (h < 12 ? "AM" : "PM") : String(h).padStart(2, "0") + ":" + String(m).padStart(2, "0");
}

/**
 * The hours at which two cities can meet. d = (time in A) - (time in B) in minutes. The local time in A of a moment is x, in B x - d/60.
 * kind "work": both between 9 and 17 (a is the window in A's hours, b in B's); kind "early": both between 7 and 22; null: no hour is waking in both.
 */
export function bestWindow(d) {
  const dh = d / 60;
  for (const [kind, lo, hi] of [["work", 9, 17], ["early", 7, 22]]) {
    const s = Math.max(lo, lo + dh), e = Math.min(hi, hi + dh);
    if (e - s >= 0.99) return { kind, a: [s, e], b: [s - dh, e - dh], hours: e - s };
  }
  return null;
}

/** the difference A - B in minutes over the year of the build: [{ d, from, to, fromText, toText }], `from` and `to` the date the difference starts and ends (null at the year's edge) */
export function segments(a, b) {
  const ZA = zone(a.tz), ZB = zone(b.tz);
  const cuts = [].concat(ZA.changes.map((x) => ({ at: x.at, c: a, from: x.from })), ZB.changes.map((x) => ({ at: x.at, c: b, from: x.from }))).sort((p, q) => p.at - q.at);
  const edges = [Date.UTC(YEAR, 0, 1)].concat(cuts.map((x) => x.at)), out = [];
  edges.forEach((t, i) => {
    const d = offsetMin(a.tz, t + MIN) - offsetMin(b.tz, t + MIN), cut = i ? cuts[i - 1] : null;
    if (out.length && out[out.length - 1].d === d) return;
    out.push({ d, at: t, text: cut ? dropYear(dayOf(cut.c, cut.at, cut.from)) : null });
  });
  return out.map((s, i) => ({ d: s.d, from: s.text, to: out[i + 1] ? out[i + 1].text : null, start: s.at, end: out[i + 1] ? out[i + 1].at : Date.UTC(YEAR + 1, 0, 1) }));
}
const segLine = (s, i, n, A, B) => (n === 1 ? "All year: " : i === 0 ? "Until " + s.to + ": " : s.to ? s.from + " to " + s.to + ": " : "From " + s.from + ": ") + phrase(s.d, A, B) + ".";

/** the sentences of the FAQ and the About text of a pair page */
function pairCopy(a, b) {
  const A = a.name, B = b.name, ZA = zone(a.tz), ZB = zone(b.tz), seg = segments(a, b), std = ZA.std - ZB.std;
  const lines = seg.map((s, i) => segLine(s, i, seg.length, A, B));
  const ha = H12.has(a.cc), hb = H12.has(b.cc);
  // the best time to call A from B, for each different difference of the year, the longest first
  const days = new Map(); for (const s of seg) days.set(s.d, (days.get(s.d) || 0) + s.end - s.start);
  const kinds = [...days.keys()].sort((p, q) => days.get(q) - days.get(p));
  const call = kinds.slice(0, 2).map((d, i) => {
    const w = bestWindow(d), when = kinds.length > 1 ? (i === 0 ? "For most of the year, while " : "While ") + phrase(d, A, B) + ": " : "";
    if (!w) return when + "there is no hour when both of you are awake in the daytime, so one of you takes the call early or late. Try the morning in the later city.";
    const win = clockText(w.b[0], hb) + " and " + clockText(w.b[1], hb) + " " + B + " time (" + clockText(w.a[0], ha) + " to " + clockText(w.a[1], ha) + " in " + A + ")";
    return when + (kinds.length > 1 ? "call " : "Call ") + "between " + win + (w.kind === "work" ? ": both of you are at work, 9 AM to 5 PM, for " + (Math.round(w.hours * 10) / 10) + (w.hours === 1 ? " hour." : " hours.") : ", the best there is. It is before 9 AM or after 5 PM for one of you, and nobody is up before 7 AM or after 10 PM.");
  });
  const noon = (d) => "When it is noon in " + B + ", it is " + clockText(12 + d / 60, ha) + " in " + A + (d / 60 + 12 >= 24 ? " the next day" : d / 60 + 12 < 0 ? " the day before" : "") + ".";
  const std12 = [noon(std)];
  const changes = (c, Z) => (Z.changes.length ? changesText(c, Z).join(" ") : c.name + " does not change its clocks in " + YEAR + ".");
  const sameDays = ZA.changes.length > 0 && ZA.changes.length === ZB.changes.length && seg.length === 1;
  const faq = [
    ["What is the time difference between " + A + " and " + B + "?", phrase(std, A, B) + " in standard time (" + A + " is on " + utc(ZA.std) + ", " + B + " on " + utc(ZB.std) + "). " + (seg.length > 1 ? "The difference changes during the year, whenever only one of the two cities moves its clocks: the dates are below." : "It does not change in " + YEAR + ".") + " " + std12[0]],
    ["When does the time difference between " + A + " and " + B + " change?", seg.length > 1 ? "It changes " + (seg.length - 1 === 1 ? "once" : (seg.length - 1) + " times") + " in " + YEAR + ", whenever only one of the two cities moves its clocks. " + lines.join(" ") : sameDays ? "It does not change. Both cities move their clocks on the same days, so the difference stays " + hmWord(seg[0].d) + " all year." : "It does not change in " + YEAR + ": " + (ZA.changes.length || ZB.changes.length ? "the clock changes of both cities leave the difference as it is." : "neither city changes its clocks.") + " " + changes(a, ZA) + " " + changes(b, ZB)],
    ["What is the best time to call " + A + " from " + B + "?", call.join(" ")],
    ["Does " + A + " or " + B + " use daylight saving time?", A + ": " + dstWord(a, ZA).replace(/^(Yes|No)\. /, "") + " " + B + ": " + dstWord(b, ZB).replace(/^(Yes|No)\. /, "")],
  ];
  const about = [
    A + " is in the " + a.tz + " time zone (" + ZA.longName + ", " + utc(ZA.std) + " in standard time) and " + B + " is in the " + b.tz + " time zone (" + ZB.longName + ", " + utc(ZB.std) + "). " + phrase(std, A, B) + " in standard time.",
    seg.length > 1 ? "The difference changes " + (seg.length - 1 === 1 ? "once" : (seg.length - 1) + " times") + " in " + YEAR + ", on " + seg.slice(1).map((x) => x.from).join(", ").replace(/, ([^,]*)$/, " and $1") + "." : "The difference does not change in " + YEAR + ".",
    "The clocks, the difference now and the grid are worked out in your browser from the time zone database that comes with it (IANA), so they follow the real rules for both zones, daylight saving included. The dates above were found the same way for " + YEAR + ".",
  ];
  return { seg, lines, faq, about, std, call };
}

/* ---------- the planner markup, shared by the planner and the pair pages ---------- */
function plannerSection(pair, data) {
  const json = JSON.stringify(data).replace(/</g, "\\u003c");
  return '<section class="part mp" id="planner"><h2>' + (pair ? "Meeting grid" : "Meeting planner") + "</h2>" +
    '<div class="mp-bar">' +
    (pair ? "" : '<div class="mp-add"><input id="mp-q" type="text" role="combobox" aria-expanded="false" aria-controls="mp-list" aria-autocomplete="list" autocomplete="off" placeholder="Add a city" aria-label="Add a city"><ul id="mp-list" role="listbox" hidden></ul></div>') +
    '<input id="mp-date" type="date" aria-label="Date"><button id="mp-fmt" type="button" aria-pressed="false" title="Switch between a 12 and a 24 hour clock">12 h</button>' +
    (pair ? "" : '<button id="mp-share" type="button" title="Copy a link to this plan">Copy link</button>') + "</div>" +
    (pair ? "" : '<div class="mp-chips" id="mp-chips"></div>') +
    '<p class="mp-best" id="mp-best" aria-live="polite"></p><div class="mp-grid" id="mp-grid"></div>' +
    '<ul class="mp-key"><li class="w">Work</li><li class="e">Early, late</li><li class="n">Night</li><li class="b">Best</li></ul></section>' +
    '<script type="application/json" id="mp-data">' + json + '</script><script src="/js/meeting-planner.js" defer></script>';
}
const cityRow = (c) => [c.slug, c.name, label(c), c.tz];
const byPop = CITIES.slice().sort((x, y) => y.pop - x.pop || x.slug.localeCompare(y.slug));

/* ---------- the meeting planner ---------- */
function plannerPage(h) {
  const slug = "meeting-planner", n = CITIES.length;
  const seoTitle = fitText(["Meeting Planner: Best Time to Meet Across Time Zones | Earthdar", "Meeting Planner: Best Time to Meet Worldwide | Earthdar", "Meeting Planner: Best Time to Meet | Earthdar"], 60);
  const description = fitText([
    "Find the best time to meet across time zones: pick 2 to 6 cities and a date, and see every hour of the day in working hours, early or late, or night. Daylight saving included.",
    "Find the best time to meet across time zones: pick cities and a date and see every hour as work, early, late or night.",
  ], 155);
  const tz = h.pageBySlugLocal("time-zones");
  const top = PAIRS.slice(0, 12).map(([a, b]) => ({ href: "/time-difference/" + pairSlug(a, b), name: a.name + " and " + b.name, tag: short(zone(a.tz).std - zone(b.tz).std), title: "Time difference between " + a.name + " and " + b.name }));
  const faq = [
    ["How do I find the best time for a meeting across time zones?", "Add each city to the planner, pick the date, and look for the outlined columns: those are the hours at which everyone is in working hours, 9 AM to 5 PM. The line above the grid lists them in each city's own time."],
    ["What do the colors mean?", "Work hours, 9 AM to 5 PM, are the darkest. Early and late, 7 to 9 AM and 5 to 10 PM, are lighter. Night, 10 PM to 7 AM, is gray. A column outlined as best has work hours in every city."],
    ["Does the planner handle daylight saving time?", "Yes. Every hour is looked up in the time zone database that comes with your browser (IANA, through Intl), for the date you pick, so a meeting on a day after a clock change shows the new difference. Pick a date to see it."],
    ["What if no hour is good for everyone?", "Then the line above the grid says so and lists the hours that are early or late but not night for everyone. With cities more than 8 hours apart, one side usually takes an early or late slot."],
    ["Can I share a plan?", "Yes. The cities and the date are in the address of the page, for example ?c=new-york-city,london,tokyo&d=" + YEAR + "-12-10. Copy link puts that address on your clipboard."],
  ];
  const about = [
    "The meeting planner shows one row per city and one column per hour of the first city's day, " + n + " cities to pick from. Everything is worked out in your browser; nothing is sent anywhere. The first city is yours when it is on the list; tap a city's name to make it the first.",
    "Working hours are 9 AM to 5 PM local time. The hours in between and around them are shown as early or late until 10 PM, and as night after that.",
  ];
  const data = { mode: "planner", cities: byPop.map(cityRow), pre: ["new-york-city", "london", "tokyo"] };
  const card = '<link rel="stylesheet" href="/css/timetools.css">\n' + plannerSection(false, data) +
    '<noscript><p>The planner needs JavaScript. The time difference pages work without it: <a href="/time-difference">all city pairs</a>.</p></noscript>';
  return { path: slug, map: {
    slug, title: "Meeting Planner", seoTitle, description, cat: "earth", layers: ["timezones"], extras: [], ads: true, view: { center: [10, 25], zoom: 1.4 }, params: {},
    og: "time-zones", ogAlt: "Meeting planner on Earthdar", crumbs: [["Earth", "/earth"], [tz ? tz.menu : "Time Zones", "/time-zones"]], about, faq,
    lists: [{ id: "pairs", title: "Time difference", items: top }],
    related: [{ href: "/time-difference", name: "Time Difference", tag: "All pairs", title: "Time difference between " + PAIRS.length + " pairs of cities" }, { href: "/time/cities", name: "Time by City", tag: "All cities", title: "Current time in " + n + " cities" }]
      .concat(["time-zones", "day-night", "sunrise-sunset-moon", "distance-between-cities"].map((s) => h.pageBySlugLocal(s)).filter(Boolean).map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description }))),
    topHtml: card,
  } };
}

/* ---------- a pair page ---------- */
function pairPage(a, b, h) {
  const A = a.name, B = b.name, ZA = zone(a.tz), ZB = zone(b.tz), d = pairCopy(a, b), slug = "time-difference/" + pairSlug(a, b);
  const seoTitle = fitText(["Time Difference Between " + A + " and " + B + ": Live Clocks | Earthdar", "Time Difference: " + A + " and " + B + " | Earthdar", "Time Difference " + A + " " + B + " | Earthdar"], 60);
  const description = fitText([
    phrase(d.std, A, B) + " in standard time. Live clocks, the dates the difference changes in " + YEAR + ", and the best time to call.",
    phrase(d.std, A, B) + " in standard time: live clocks, daylight saving changes and the best time to call.",
    "Time difference between " + A + " and " + B + ": live clocks and the best time to call.",
  ], 155);
  const tzp = h.pageBySlugLocal("time-zones");
  const clock = (c) => '<div class="tt-c"><h3><a href="/time/' + c.slug + '">' + esc(c.name) + '</a></h3><div class="tt-clock" data-clock="' + esc(c.tz) + '" data-h12="' + (H12.has(c.cc) ? 1 : 0) + '" aria-hidden="true"></div><p class="tt-date" data-date>' + esc(zone(c.tz).longName + " (" + utc(zone(c.tz).std) + ")") + "</p></div>";
  const row = (k, x, y) => '<tr><th scope="row">' + esc(k) + "</th><td>" + esc(x) + "</td><td>" + esc(y) + "</td></tr>";
  const chg = (c, Z) => (Z.changes.length ? Z.changes.map((x) => dropYear(dayOf(c, x.at, x.from)) + ": " + (x.to > x.from ? "+" : "-") + hmWord(x.to - x.from).replace(" hours", " h").replace(" hour", " h")).join("; ") : "None");
  const data = { mode: "pair", pair: [a.slug, b.slug], cities: [a, b].map(cityRow) };
  const card = '<link rel="stylesheet" href="/css/timetools.css"><link rel="stylesheet" href="/css/timezone.css">\n' +
    '<section class="part tz-live tt" id="time"><h2>Time now</h2><div class="tt-clocks">' + clock(a) + clock(b) + "</div>" +
    '<p class="tt-now" data-now data-a="' + esc(a.tz) + '" data-b="' + esc(b.tz) + '" data-an="' + esc(A) + '" data-bn="' + esc(B) + '">' + esc(phrase(d.std, A, B) + " in standard time.") + "</p>" +
    '<p class="tt-link"><a class="btn" href="/meeting-planner?c=' + a.slug + "," + b.slug + '">Add cities</a></p></section>' +
    '<section class="part tz-live" id="difference"><h2>Difference</h2><table class="fc facts tz-cmp tt-tbl"><thead><tr><th scope="col"></th><th scope="col">' + esc(A) + '</th><th scope="col">' + esc(B) + "</th></tr></thead><tbody>" +
    row("Time zone", a.tz, b.tz) + row("Standard time", utc(ZA.std) + " " + ZA.longName.replace(/ Time$/, ""), utc(ZB.std) + " " + ZB.longName.replace(/ Time$/, "")) + row("Clock changes " + YEAR, chg(a, ZA), chg(b, ZB)) +
    '<tr><th scope="row">Difference in standard time</th><td colspan="2">' + esc(phrase(d.std, A, B)) + "</td></tr></tbody></table></section>" +
    '<section class="part" id="changes"><h2>Difference in ' + YEAR + '</h2><ul class="tz-list">' + d.lines.map((t) => "<li>" + esc(t) + "</li>").join("") + "</ul></section>" +
    plannerSection(true, data);
  const mineA = pairsOf(a.slug).filter(([x, y]) => !(x === a && y === b || x === b && y === a)).slice(0, 6), mineB = pairsOf(b.slug).filter(([x, y]) => !(x === a && y === b || x === b && y === a)).slice(0, 6);
  const tile = ([x, y]) => ({ href: "/time-difference/" + pairSlug(x, y), name: x.name + " and " + y.name, tag: short(zone(x.tz).std - zone(y.tz).std), title: "Time difference between " + x.name + " and " + y.name });
  return { path: slug, map: {
    slug, title: "Time Difference: " + A + " and " + B, seoTitle, description, cat: "earth", layers: ["timezones"], extras: [], ads: true,
    view: { center: [(a.lon + b.lon) / 2, (a.lat + b.lat) / 2], zoom: 1.5 }, params: {}, og: "time-zones", ogAlt: "Time difference between " + A + " and " + B + " on Earthdar",
    crumbs: [["Earth", "/earth"], [tzp ? tzp.menu : "Time Zones", "/time-zones"], ["Time Difference", "/time-difference"]], about: d.about, faq: d.faq,
    lists: [{ id: "more-" + a.slug, title: "More time differences: " + A, items: mineA.map(tile) }, { id: "more-" + b.slug, title: "More time differences: " + B, items: mineB.map(tile) }].filter((l) => l.items.length),
    related: [{ href: "/meeting-planner?c=" + a.slug + "," + b.slug, name: "Meeting Planner", tag: "Plan", title: "Meeting planner: " + A + " and " + B }, { href: "/time/" + a.slug, name: "Time in " + A, tag: "Live", title: "Current time in " + label(a) }, { href: "/time/" + b.slug, name: "Time in " + B, tag: "Live", title: "Current time in " + label(b) }, { href: "/time-difference", name: "Time Difference", tag: "All pairs", title: "Time difference between " + PAIRS.length + " pairs of cities" }]
      .concat(["time-zones", "day-night"].map((s) => h.pageBySlugLocal(s)).filter(Boolean).map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description }))),
    topHtml: card,
    aboutLd: undefined,
  } };
}

/* ---------- the hub ---------- */
function hubHtml(h) {
  const u = h.url("/time-difference"), n = PAIRS.length;
  const seoTitle = fitText(["Time Difference Between Cities: " + n + " Pairs | Earthdar", "Time Difference Between Cities | Earthdar"], 60);
  const description = fitText([
    "Time difference between " + PAIR_CITIES.length + " major cities, " + n + " pairs from New York and London to Tokyo and Sydney: live clocks, daylight saving changes and the best time to call.",
    "Time difference between " + PAIR_CITIES.length + " major cities, " + n + " pairs: live clocks and the best time to call.",
  ], 155);
  const groups = PAIR_CITIES.map((a) => {
    const ps = PAIRS.filter(([x]) => x === a);
    if (!ps.length) return "";
    return '<section class="group"><h2>' + esc(a.name) + "<span>" + ps.length + '</span></h2><div class="tiles">' + ps.map(([x, y]) => '<a class="tile" href="/time-difference/' + pairSlug(x, y) + '" title="' + esc("Time difference between " + x.name + " and " + y.name) + '"><span class="tag">' + esc(short(zone(x.tz).std - zone(y.tz).std)) + '</span><span class="name">' + esc(y.name) + "</span></a>").join("") + "</div></section>";
  }).join("\n");
  const links = [["/meeting-planner", "Meeting planner"], ["/time-difference", "Time difference"], ["/time/cities", "Time by city"], ["/time-zones", "Time zone map"]];
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: "Time Difference Between Cities", description, isPartOf: { "@type": "WebSite", name: h.SITE.name, url: h.SITE.origin + "/" }, mainEntity: { "@type": "ItemList", itemListElement: PAIRS.map(([a, b], i) => ({ "@type": "ListItem", position: i + 1, url: h.url("/time-difference/" + pairSlug(a, b)), name: "Time difference between " + a.name + " and " + b.name })) } },
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], ["Earth", h.url("/earth")], ["Time Zones", h.url("/time-zones")], ["Time Difference", u]]),
  ] };
  return h.fill(h.tpl("category.html"), {
    MARK: h.MARK, HEAD: h.head({ title: seoTitle, description, path: "/time-difference", jsonld, og: "time-zones", ogAlt: "Time difference between cities on Earthdar" }), BRAND: h.BRAND, CATS: h.catTabs("earth"),
    NAME: "Time Difference", DESC: esc(description),
    LINKS: '      <nav class="tabs" aria-label="Time">' + links.map(([href, t]) => '<a href="' + href + '"' + (href === "/time-difference" ? ' aria-current="page"' : "") + ">" + esc(t) + "</a>").join("") + "</nav>",
    MENU: groups, EXTRA: "", FOOT: h.FOOT, TAIL: h.tail(true),
  });
}

/* ---------- the weather unit converter ---------- */
const field = (kind, unit, text, v) => '<label class="wc-f"><span>' + text + '</span><input type="text" inputmode="decimal" autocomplete="off" data-k="' + kind + '" data-u="' + unit + '" value="' + v + '" aria-label="' + esc(kind === "precip" ? "Rain or snow" : kind[0].toUpperCase() + kind.slice(1)) + " in " + text + '"></label>';
function converterPage(h) {
  const slug = "weather-unit-converter", tw = h.pageBySlugLocal("temperature");
  const seoTitle = fitText(["Weather Unit Converter: Temp, Wind, Pressure, Rain | Earthdar", "Weather Unit Converter: °C, °F, mph, hPa | Earthdar", "Weather Unit Converter | Earthdar"], 60);
  const description = fitText([
    "Convert weather units as you type: °C, °F and K, km/h, mph, knots and Beaufort, hPa, inHg and mmHg, mm and inches of rain or snow. Heat index, wind chill and dew point too.",
    "Convert temperature, wind speed with Beaufort, pressure and rain or snow, and work out heat index, wind chill and dew point.",
  ], 155);
  const box = (title, cls, inner) => '<fieldset class="wc-box' + (cls ? " " + cls : "") + '"><legend>' + title + '</legend><div class="wc-fs">' + inner + "</div></fieldset>";
  const c = (kind, from, v, units) => units.map(([u, t]) => field(kind, u, t, u === from ? W.num(v, 2) : W.num(W.convert(kind, from, u, v), kind === "pressure" || kind === "precip" || kind === "distance" ? 3 : 2))).join("");
  const B0 = W.beaufort(W.convert("wind", "kmh", "ms", 20));
  const T0 = 30, RH0 = 70, V0 = 15;   // the calculator opens on a warm, humid day
  const hi0 = W.fToC(W.heatIndexF(W.cToF(T0), RH0)), dp0 = W.dewPointC(T0, RH0), wc0 = W.windChillF(W.cToF(T0), W.convert("wind", "kmh", "mph", V0));
  const t1 = (c1) => W.num(c1, 1) + " °C";
  const card = '<link rel="stylesheet" href="/css/timetools.css">\n' +
    '<section class="part wc" id="converter"><h2>Convert</h2><div class="wc-grid">' +
    box("Temperature", "", c("temperature", "c", 20, [["c", "°C"], ["f", "°F"], ["k", "K"]])) +
    box("Wind", "", c("wind", "kmh", 20, [["kmh", "km/h"], ["mph", "mph"], ["ms", "m/s"], ["kn", "knots"]]) + '<p class="wc-note" id="wc-beaufort">Beaufort ' + B0 + ": " + W.beaufortText(B0) + "</p>") +
    box("Pressure", "", c("pressure", "hpa", 1013.25, [["hpa", "hPa, mb"], ["inhg", "inHg"], ["mmhg", "mmHg"], ["kpa", "kPa"]])) +
    box("Rain and snow", "", c("precip", "mm", 10, [["mm", "mm"], ["cm", "cm"], ["in", "in"]])) +
    box("Distance", "", c("distance", "km", 10, [["km", "km"], ["mi", "mi"], ["nmi", "nmi"]])) +
    "</div></section>" +
    '<section class="part wc" id="wc-calc"><h2>Feels like</h2><div class="wc-calc"><div class="wc-in">' +
    '<label class="wc-f"><span>Air</span><input id="wc-t" type="text" inputmode="decimal" autocomplete="off" value="' + T0 + '" aria-label="Air temperature"><select id="wc-tu" aria-label="Temperature unit"><option value="c" selected>°C</option><option value="f">°F</option></select></label>' +
    '<label class="wc-f"><span>Humidity</span><input id="wc-rh" type="text" inputmode="decimal" autocomplete="off" value="' + RH0 + '" aria-label="Relative humidity in percent"><b class="u">%</b></label>' +
    '<label class="wc-f"><span>Wind</span><input id="wc-w" type="text" inputmode="decimal" autocomplete="off" value="' + V0 + '" aria-label="Wind speed"><select id="wc-wu" aria-label="Wind speed unit"><option value="kmh" selected>km/h</option><option value="mph">mph</option><option value="ms">m/s</option><option value="kn">knots</option></select></label></div>' +
    '<dl class="wc-out"><div><dt>Heat index</dt><dd id="wc-hi" title="Air at 80 °F (27 °C) or warmer">' + esc(t1(hi0)) + '</dd></div><div><dt>Wind chill</dt><dd id="wc-wc" title="Air at 50 °F (10 °C) or colder, wind over 3 mph (4.8 km/h)">' + (wc0 == null ? "–" : esc(t1(W.fToC(wc0)))) + '</dd></div><div><dt>Dew point</dt><dd id="wc-dp">' + esc(t1(dp0)) + "</dd></div></dl></div></section>" +
    '<script src="/js/weather-units.js" defer></script><script src="/js/weather-converter.js" defer></script>';
  const bt = W.BEAUFORT_TEXT.map((t, n) => n + " " + t).join(", ");
  const about = [
    "Type a number in any box and the others in its group follow: temperature in °C, °F and kelvin, wind speed in km/h, mph, m/s and knots (with its Beaufort force), pressure in hPa (the same as millibars), inches of mercury, mmHg and kPa, rain and snow in mm, cm and inches, and distance or visibility in km, miles and nautical miles. Everything is worked out in your browser.",
    "Heat index is the NWS Rothfusz regression (National Weather Service Technical Attachment SR 90-23), with the NWS adjustments for humidity under 13 % and over 85 %. Below a heat index of 80 °F the NWS uses the simple Steadman formula, and so does the converter. It is built for air of 80 °F (27 °C) or warmer in the shade.",
    "Wind chill is the 2001 formula of the NWS and Environment Canada: 35.74 + 0.6215 T - 35.75 V^0.16 + 0.4275 T V^0.16, with T in °F and V in mph. It is defined for air of 50 °F (10 °C) or colder and a wind over 3 mph (4.8 km/h); outside that the converter shows a dash.",
    "Dew point is the Magnus formula with the Alduchov and Eskridge (1996) constants: g = ln(RH / 100) + 17.625 T / (243.04 + T), dew point = 243.04 g / (17.625 - g), with T in °C. It is good to about 0.4 °C between -40 and 50 °C.",
    "Beaufort force is the WMO scale, from the wind speed at 10 m: " + bt + ".",
  ];
  const faq = [
    ["How do I convert Celsius to Fahrenheit?", "Multiply by 9, divide by 5 and add 32: 20 °C is 20 x 9 / 5 + 32 = 68 °F. To go back, subtract 32, multiply by 5 and divide by 9. Kelvin is Celsius plus 273.15."],
    ["How is the heat index calculated?", "With the NWS Rothfusz regression on the air temperature in °F and the relative humidity: HI = -42.379 + 2.04901523 T + 10.14333127 RH - 0.22475541 T RH - 0.00683783 T^2 - 0.05481717 RH^2 + 0.00122874 T^2 RH + 0.00085282 T RH^2 - 0.00000199 T^2 RH^2. At 90 °F and 70 % humidity it gives about 106 °F."],
    ["How is the wind chill calculated?", "With the 2001 NWS formula: 35.74 + 0.6215 T - 35.75 V^0.16 + 0.4275 T V^0.16, T in °F, V in mph. At 0 °F and a 15 mph wind it is about -19 °F. It only applies at 50 °F or colder and with a wind over 3 mph."],
    ["How is the dew point calculated?", "From the air temperature and the relative humidity with the Magnus formula and the Alduchov and Eskridge constants (17.625 and 243.04 °C). At 25 °C and 60 % humidity the dew point is about 16.7 °C."],
    ["What are the Beaufort wind force numbers?", "The Beaufort scale runs from 0 (calm) to 12 (hurricane force), set by the WMO in m/s: force 1 starts at 0.3 m/s, 4 at 5.5, 6 at 10.8, 8 at 17.2, 10 at 24.5 and 12 at 32.7 m/s (118 km/h, 73 mph, 64 knots)."],
    ["What is the difference between hPa and mb?", "None: 1 millibar is exactly 1 hectopascal. Standard sea level pressure is 1013.25 hPa, 29.92 inHg or 760 mmHg."],
  ];
  return { path: slug, map: {
    slug, title: "Weather Unit Converter", seoTitle, description, cat: "weather", layers: ["temp"], extras: [], ads: true, view: { center: [10, 25], zoom: 1.9 }, params: {},
    og: "temperature", ogAlt: "Weather unit converter on Earthdar", crumbs: [["Weather", "/weather"]], about, faq, lists: [],
    related: ["temperature", "wind", "rain-forecast", "pressure"].map((s) => h.pageBySlugLocal(s)).filter(Boolean).map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description })),
    topHtml: card,
  } };
}

/** every page of the time and unit tools: files [[file under public/, html]] and sitemap rows [[address, file, priority]] */
export function timediffPages(h) {
  const files = [["time-difference.html", hubHtml(h)]], sitemap = [["/time-difference", "time-difference.html", "0.7"]];
  for (const p of [plannerPage(h), converterPage(h)].concat(PAIRS.map(([a, b]) => pairPage(a, b, h)))) {
    files.push([p.path + ".html", h.renderMap(p.map)]);
    sitemap.push(["/" + p.path, p.path + ".html", p.path.includes("/") ? "0.5" : "0.8"]);
  }
  return { files, sitemap };
}
export { PAIRS, PAIR_CITIES, pairSlug };
