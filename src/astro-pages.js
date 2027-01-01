// Three sets of city pages built from the sky's own clock, for every city of src/cities.js, each with a hub:
//   /sunrise-sunset/<city>   sunrise, sunset, golden hour, blue hour, twilight, day length, moonrise and moonset   (hub /sunrise-sunset)
//   /sky-tonight/<city>      the night ahead: darkness, the Moon, the five bright planets, meteor showers            (hub /sky-tonight)
//   /fishing-times/<city>    solunar tables: the major and minor feeding periods of the solunar theory, day rating   (hub /fishing-times)
// What is STATIC in the HTML (a crawler reads it with no script) is worked out here at build time with astronomy-engine (the same library and version the browser
// loads): the sunrise and sunset of the 15th of the next 12 months, the longest and shortest days, the earliest and latest sunrise and sunset, the hours of full
// darkness by month, the meteor showers of the next 12 months and how high their radiants climb in the city's sky, and the new and full moons ahead with the
// moon's transits. What is LIVE (public/js/astro-city.js, nothing is fetched): today's and the coming days' numbers, worked out in the visitor's browser.
// Built by build-pages.mjs (astroPages(helpers)); the helpers are its own renderMap(), head() and so on, so these pages share every part of the site's frame.
import fs from "node:fs";
import { createRequire } from "node:module";
import { CITIES } from "./cities.js";
import { SAT_CITIES } from "./sat-cities.js";
import { placeBySlug, placePath } from "./aurora-places.js";
import { fitText, esc } from "./events.js";
import { articleHtml } from "./article.js";

const require = createRequire(import.meta.url);
const A = require("astronomy-engine");
export const ASTRO_DIRS = ["sunrise-sunset", "sky-tonight", "fishing-times"];
const ASTRO_JS = { url: "https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/astronomy.browser.min.js", sri: "sha384-LTVHvxfbG3XHla4Lu0C0s9U18B2sBOuzJIeOoVHm2t05SOOORvMbBMEVjXrGau9g" };
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const H12 = new Set(["US", "CA", "AU", "NZ", "IN", "PH", "PK", "EG", "SA"]);
const SHORT = { "United Kingdom": "UK", "United Arab Emirates": "UAE", "South Korea": "S. Korea", "The Netherlands": "Netherlands" };
const label = (c) => c.name + ", " + (c.cc === "US" && c.region ? c.region : SHORT[c.country] || c.country);
const bySlug = Object.fromEntries(CITIES.map((c) => [c.slug, c]));
const SAT = new Set(SAT_CITIES.map((c) => c.slug));
const DAY = 864e5;

/* ---------- local time ---------- */
const fmts = {};
function parts(tz, ms) {
  const f = fmts[tz] || (fmts[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
  const o = {}; for (const p of f.formatToParts(new Date(ms))) o[p.type] = +p.value;
  o.hour %= 24; return o;
}
const offsetMin = (tz, ms) => { const o = parts(tz, ms); return Math.round((Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - Math.floor(ms / 1000) * 1000) / 60000); };
/** the UTC instant of local midnight of y-m-d in tz */
function midnight(tz, y, m, d) {
  let t = Date.UTC(y, m - 1, d);
  for (let i = 0; i < 2; i++) t = Date.UTC(y, m - 1, d) - offsetMin(tz, t) * 60000;
  return t;
}
const clock = (c, ms) => {
  if (ms == null) return "none";
  const o = parts(c.tz, Math.round(ms / 60000) * 60000), m = String(o.minute).padStart(2, "0");
  return H12.has(c.cc) ? ((o.hour % 12) || 12) + ":" + m + " " + (o.hour < 12 ? "AM" : "PM") : String(o.hour).padStart(2, "0") + ":" + m;
};
const dayText = (c, ms) => { const o = parts(c.tz, ms); return MON[o.month - 1] + " " + o.day; };
const dayYear = (c, ms) => { const o = parts(c.tz, ms); return MONTHS[o.month - 1] + " " + o.day + ", " + o.year; };
const hm = (min) => { const h = Math.floor(min / 60), m = Math.round(min % 60); return m === 60 ? h + 1 + " h 0 min" : h + " h " + m + " min"; };

/* ---------- the sky, at build time ---------- */
const elevOf = (c) => (c.elev > -500 && c.elev < 9000 ? c.elev : 0);   // GeoNames uses -9999 for "unknown"
const obsOf = (c) => new A.Observer(c.lat, c.lon, elevOf(c));
const T = (x) => (x ? x.date.getTime() : null);
/** sunrise and sunset of the local day that starts at t0 (UTC ms); null when the Sun does not cross the horizon that day */
function sunDay(c, o, t0) {
  const r = T(A.SearchRiseSet("Sun", o, +1, new Date(t0), 1)), s = T(A.SearchRiseSet("Sun", o, -1, new Date(t0), 1));
  const rise = r != null && r < t0 + DAY ? r : null, set = s != null && s < t0 + DAY ? s : null;
  let len;
  if (rise != null && set != null) len = set > rise ? (set - rise) / 60000 : 1440 - (rise - set) / 60000;
  else { const noon = A.Horizon(A.MakeTime(new Date(t0 + DAY / 2)), o, ...(() => { const e = A.Equator("Sun", new Date(t0 + DAY / 2), o, true, true); return [e.ra, e.dec]; })(), "normal").altitude; len = noon > 0 ? 1440 : 0; }
  return { rise, set, len };
}
/** the first of the current month (local) and the 365 days from it */
function yearDays(c) {
  const now = parts(c.tz, Date.now());
  const out = [];
  for (let i = 0; i < 365; i++) { const d = new Date(Date.UTC(now.year, now.month - 1, 1 + i)); out.push([d.getUTCFullYear(), d.getUTCMonth() + 1, d.getUTCDate()]); }
  return out;
}
const sunCache = new Map();
function sunYear(c) {
  if (sunCache.has(c.slug)) return sunCache.get(c.slug);
  const o = obsOf(c), days = yearDays(c).map(([y, m, d]) => { const t0 = midnight(c.tz, y, m, d); return { y, m, d, t0, ...sunDay(c, o, t0) }; });
  const minOfDay = (ms) => { const p = parts(c.tz, ms); return p.hour * 60 + p.minute + p.second / 60; };
  const withRise = days.filter((x) => x.rise != null), withSet = days.filter((x) => x.set != null);
  const pick = (list, key, better) => list.reduce((a, b) => (a == null || better(minOfDay(b[key]), minOfDay(a[key])) ? b : a), null);
  const longest = days.reduce((a, b) => (b.len > a.len ? b : a)), shortest = days.reduce((a, b) => (b.len < a.len ? b : a));
  const r = {
    days, months: days.filter((x) => x.d === 15), longest, shortest,
    earlyRise: pick(withRise, "rise", (a, b) => a < b), lateRise: pick(withRise, "rise", (a, b) => a > b),
    earlySet: pick(withSet, "set", (a, b) => a < b), lateSet: pick(withSet, "set", (a, b) => a > b),
    midnightSun: days.filter((x) => x.rise == null && x.set == null && x.len >= 1440).length, polarNight: days.filter((x) => x.rise == null && x.set == null && x.len <= 0).length,
  };
  sunCache.set(c.slug, r);
  return r;
}
/** hours of full darkness (the Sun more than 18 degrees down) in the night that starts on the 15th of each of the next 12 months */
function darkMonths(c) {
  const o = obsOf(c);
  return sunYear(c).months.map((x) => {
    const noon = x.t0 + DAY / 2, dusk = T(A.SearchAltitude("Sun", o, -1, new Date(noon), 1, -18));
    if (dusk == null || dusk > noon + DAY) return { ...x, dark: 0 };
    const dawn = T(A.SearchAltitude("Sun", o, +1, new Date(dusk), 1, -18));
    return { ...x, dark: dawn == null ? 0 : (dawn - dusk) / 60000, dusk, dawn };
  });
}
/** the new and full moons of the next 12 months, with the Moon's transits over and under the city that day (the two major solunar periods) */
function moonPhases(c) {
  const o = obsOf(c), out = [];
  let t = new Date(sunYear(c).days[0].t0);
  const end = t.getTime() + 365 * DAY;
  for (let q = A.SearchMoonQuarter(t); q.time.date.getTime() < end; q = A.NextMoonQuarter(q)) {
    if (q.quarter !== 0 && q.quarter !== 2) continue;
    const ms = q.time.date.getTime(), p = parts(c.tz, ms), t0 = midnight(c.tz, p.year, p.month, p.day);
    const over = A.SearchHourAngle("Moon", o, 0, new Date(t0)).time.date.getTime(), under = A.SearchHourAngle("Moon", o, 12, new Date(t0)).time.date.getTime();
    out.push({ ms, full: q.quarter === 2, over: over < t0 + DAY ? over : null, under: under < t0 + DAY ? under : null });
  }
  return out;
}
const METEORS = JSON.parse(fs.readFileSync(new URL("../public/data/static/meteors.json", import.meta.url), "utf8"));
const meteorSlug = (name) => name.toLowerCase().replace(/[^a-z]+/g, "-").replace(/^-|-$/g, "");
/** the showers that peak in the next 12 months (from the start of this month) with the radiant's highest altitude in the city's sky */
function showers(c, root) {
  const start = Date.now() - DAY, end = start + 365 * DAY, out = [];   // from yesterday: a shower that has passed is not "ahead"
  for (const s of METEORS.showers) for (const [y, iso] of Object.entries(s.peaks || {})) {
    const ms = Date.parse(iso);
    if (!(ms >= start && ms < end)) continue;
    const alt = 90 - Math.abs(c.lat - s.dec), page = "meteor-showers/" + meteorSlug(s.name) + "-" + y;
    out.push({ name: s.name, ms, zhr: s.zhr, alt, lit: s.moon && s.moon[y] ? s.moon[y].lit : null, href: fs.existsSync(root + "/" + page + ".html") ? "/" + page : null });
  }
  return out.sort((a, b) => a.ms - b.ms);
}

/* ---------- the nearest tide station (NOAA, then TICON-4 world stations) ---------- */
const TIDES = (() => {
  const read = (f) => { try { return JSON.parse(fs.readFileSync(new URL("../public/data/static/" + f, import.meta.url), "utf8")).s || []; } catch (e) { return []; } };
  return read("tide-stations.json").map((s) => ({ lon: s[0], lat: s[1], name: s[2], noaa: true })).concat(read("tides-world.json").map((s) => ({ lon: s[0], lat: s[1], name: s[2], noaa: false })));
})();
function km(a, b) {
  const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}
function tideNear(c) {
  let best = null, bd = 1e9;
  for (const s of TIDES) { if (Math.abs(s.lat - c.lat) > 1 || Math.abs(s.lon - c.lon) > 1.5) continue; const d = km(c, s); if (d < bd) { bd = d; best = s; } }
  return best && bd <= 40 ? { ...best, km: bd } : null;
}

/* ---------- the three kinds of page ---------- */
const KINDS = {
  sun: {
    dir: "sunrise-sunset", hub: "/sunrise-sunset", menu: "Sunrise by City", og: "sunrise-sunset-moon", cat: "space", parent: ["Sun & Moon", "/sunrise-sunset-moon"],
    layers: ["sunmoon"], extras: ["daynight"], zoom: 5,
    title: (c) => "Sunrise and Sunset in " + c.name,
    seo: (L, c) => ["Sunrise and Sunset Times in " + L + " Today | Earthdar", "Sunrise and Sunset in " + L + " | Earthdar", "Sunrise and Sunset in " + c.name + " | Earthdar"],
    desc: (L) => ["Sunrise and sunset times in " + L + " today, with golden hour, blue hour, twilight, day length, moonrise and moonset, and a month-by-month table.",
      "Sunrise and sunset in " + L + " today: golden hour, blue hour, twilight, day length and moonrise.", "Sunrise and sunset times in " + L + "."],
  },
  sky: {
    dir: "sky-tonight", hub: "/sky-tonight", menu: "Sky Tonight by City", og: "stargazing", cat: "space", parent: ["Stargazing", "/stargazing"],
    layers: ["stargaze"], extras: ["cloudcover", "daynight"], zoom: 5,
    title: (c) => "Sky Tonight in " + c.name,
    seo: (L, c) => ["Sky Tonight in " + L + ": Planets, Moon and Stars | Earthdar", "What's in the Sky Tonight in " + L + " | Earthdar", "Sky Tonight in " + c.name + " | Earthdar"],
    desc: (L) => ["What's in the sky tonight in " + L + ": which planets you can see and when, the Moon, the hours of full darkness, meteor showers and the stargazing forecast.",
      "Sky tonight in " + L + ": visible planets, the Moon, full darkness and meteor showers.", "What's in the sky tonight in " + L + "."],
  },
  fish: {
    dir: "fishing-times", hub: "/fishing-times", menu: "Fishing Times by City", og: "tides", cat: "ocean", parent: ["Tides", "/tides"],
    layers: ["sunmoon"], extras: ["tides", "world-tides", "waves", "wind"], zoom: 8,
    title: (c) => "Best Fishing Times in " + c.name,
    seo: (L, c) => ["Best Fishing Times Today in " + L + " (Solunar) | Earthdar", "Solunar Fishing Times in " + L + " | Earthdar", "Fishing Times in " + c.name + " | Earthdar"],
    desc: (L) => ["Best fishing times today in " + L + ": the solunar major and minor periods, a day rating from the Moon, sunrise, sunset, the Moon and the next 7 days.",
      "Solunar fishing times in " + L + ": major and minor periods, day rating and the next 7 days.", "Best fishing times in " + L + "."],
  },
};
const pathOf = (k, c) => "/" + KINDS[k].dir + "/" + c.slug;
const row = (k, v, id) => '<tr><th scope="row">' + esc(k) + "</th><td" + (id ? ' id="' + id + '"' : "") + ">" + (v == null ? "" : esc(v)) + "</td></tr>";
const table = (head, rows, cls) => '<div class="ac-scroll"><table class="fc facts ' + (cls || "") + '"><thead><tr>' + head.map((h) => '<th scope="col">' + esc(h) + "</th>").join("") + "</tr></thead><tbody>" +
  rows.map((r) => "<tr>" + r.map((x, i) => (i ? "<td>" : '<th scope="row">') + x + (i ? "</td>" : "</th>")).join("") + "</tr>").join("") + "</tbody></table></div>";
const place = (c, k) => '<script type="application/json" id="ac-place">' + JSON.stringify({ kind: k, name: c.name, lat: c.lat, lon: c.lon, elev: elevOf(c), tz: c.tz, h12: H12.has(c.cc) }).replace(/</g, "\\u003c") + "</script>";
const scripts = '<script src="' + ASTRO_JS.url + '" integrity="' + ASTRO_JS.sri + '" crossorigin="anonymous" defer></script><script src="/js/astro-city.js" defer></script>';
const dateBox = '<label class="ac-date"><span>Date</span><input type="date" id="ac-day"></label>';

function sunCard(c) {
  const Y = sunYear(c), L = label(c);
  const months = table(["Date", "Sunrise", "Sunset", "Daylight"], Y.months.map((x) => [esc(dayYear(c, x.t0 + DAY / 2)), esc(clock(c, x.rise)), esc(clock(c, x.set)), esc(hm(x.len))]));
  const ex = (x, key) => (x ? esc(clock(c, x[key])) + " on " + esc(dayText(c, x.t0 + DAY / 2)) : "none");
  return '<link rel="stylesheet" href="/css/astro-city.css">' +
    '<section class="part ac-live" id="today"><div class="ac-head"><h2 id="ac-title">Today</h2>' + dateBox + "</div>" +
    '<div class="ac-big"><div><span>Sunrise</span><b id="ac-rise">…</b></div><div><span>Sunset</span><b id="ac-set">…</b></div><div><span>Daylight</span><b id="ac-len">…</b></div></div>' +
    '<table class="fc facts"><tbody>' + row("Solar noon", "", "ac-noon") + row("Change from yesterday", "", "ac-delta") + row("Golden hour, morning", "", "ac-gold-am") + row("Golden hour, evening", "", "ac-gold-pm") +
    row("Blue hour, morning", "", "ac-blue-am") + row("Blue hour, evening", "", "ac-blue-pm") + row("Civil twilight", "", "ac-civil") + row("Nautical twilight", "", "ac-naut") + row("Astronomical twilight", "", "ac-astro") +
    row("Moonrise", "", "ac-mrise") + row("Moonset", "", "ac-mset") + row("Moon", "", "ac-moon") + "</tbody></table></section>" +
    '<section class="part ac-live" id="week"><h2>Next 7 days</h2><div class="ac-scroll"><table class="fc facts ac-week"><thead><tr><th scope="col">Date</th><th scope="col">Sunrise</th><th scope="col">Sunset</th><th scope="col">Daylight</th><th scope="col">Golden hour</th></tr></thead><tbody id="ac-week"></tbody></table></div></section>' +
    '<section class="part" id="months"><h2>Sunrise and sunset by month</h2>' + months + "</section>" +
    '<section class="part" id="extremes"><h2>Longest and shortest days</h2><table class="fc facts"><tbody>' +
    row("Longest day", dayYear(c, Y.longest.t0 + DAY / 2) + ": " + hm(Y.longest.len)) + row("Shortest day", dayYear(c, Y.shortest.t0 + DAY / 2) + ": " + hm(Y.shortest.len)) +
    '<tr><th scope="row">Earliest sunrise</th><td>' + ex(Y.earlyRise, "rise") + '</td></tr><tr><th scope="row">Latest sunrise</th><td>' + ex(Y.lateRise, "rise") + "</td></tr>" +
    '<tr><th scope="row">Earliest sunset</th><td>' + ex(Y.earlySet, "set") + '</td></tr><tr><th scope="row">Latest sunset</th><td>' + ex(Y.lateSet, "set") + "</td></tr>" +
    (Y.midnightSun ? row("Days of midnight sun", String(Y.midnightSun)) : "") + (Y.polarNight ? row("Days without sunrise", String(Y.polarNight)) : "") +
    "</tbody></table></section>" + place(c, "sun") + scripts;
}
function sunCopy(c) {
  const Y = sunYear(c), L = label(c), L1 = Y.longest, S1 = Y.shortest;
  return {
    about: [
      "Sunrise and sunset in " + L + " are worked out for the city center (" + c.lat.toFixed(2) + ", " + c.lon.toFixed(2) + ") in the " + c.tz + " time zone. The Sun rises when its upper edge clears the horizon, with the bending of light by the air taken into account, as almanacs do.",
      "Golden hour is when the Sun is between 6 degrees above and 4 degrees below the horizon: soft, warm light that photographers look for. Blue hour is from 4 to 6 degrees below. Civil, nautical and astronomical twilight end when the Sun is 6, 12 and 18 degrees down.",
      "The longest day of the coming year in " + c.name + " is " + dayYear(c, L1.t0 + DAY / 2) + " with " + hm(L1.len) + " of daylight, and the shortest is " + dayYear(c, S1.t0 + DAY / 2) + " with " + hm(S1.len) + ".",
      "Today's times above are computed in your browser with astronomy-engine (the same library this page's tables were made with), so they follow the date you pick. The map is the Earthdar Sun and Moon map: click any place on it for its times.",
    ],
    faq: [
      ["What time is sunrise in " + c.name + " today?", "The card at the top of this page shows today's sunrise and sunset in " + c.name + ", worked out for the city center in local time. Pick another date to see that day."],
      ["When is golden hour in " + c.name + "?", "Golden hour is the hour or so after sunrise and before sunset, when the Sun is low (between 6 degrees up and 4 degrees down). The card above gives today's morning and evening golden hour for " + c.name + "."],
      ["When is the longest day in " + c.name + "?", "In the coming year the longest day in " + c.name + " is " + dayYear(c, L1.t0 + DAY / 2) + ", with " + hm(L1.len) + " of daylight. The shortest is " + dayYear(c, S1.t0 + DAY / 2) + ", with " + hm(S1.len) + "."],
      ["Why is the earliest sunset not on the shortest day?", "Solar noon drifts through the year because Earth's orbit is an ellipse and its axis is tilted, so the earliest sunset and the latest sunrise fall days or weeks away from the shortest day. In " + c.name + " the earliest sunset is " + (Y.earlySet ? dayYear(c, Y.earlySet.t0 + DAY / 2) : "on no day") + " and the latest sunrise is " + (Y.lateRise ? dayYear(c, Y.lateRise.t0 + DAY / 2) : "on no day") + "."],
    ],
  };
}

function skyCard(c, root) {
  const D = darkMonths(c), S = showers(c, root);
  const dark = table(["Night of", "Full darkness", "From", "To"], D.map((x) => [esc(dayYear(c, x.t0 + DAY / 2)), x.dark ? esc(hm(x.dark)) : "none", x.dark ? esc(clock(c, x.dusk)) : "", x.dark ? esc(clock(c, x.dawn)) : ""]));
  const sh = S.length ? table(["Shower", "Peak", "Rate at best", "Radiant height", "Moon"], S.map((s) => [s.href ? '<a href="' + s.href + '">' + esc(s.name) + "</a>" : esc(s.name), esc(dayYear(c, s.ms)), esc("up to " + s.zhr + " an hour"),
    s.alt > 0 ? esc(Math.round(s.alt) + "°") : "below the horizon", s.lit == null ? "" : esc(Math.round(s.lit * 100) + "% lit")])) : "<p>No major showers in the list for the next 12 months.</p>";
  return '<link rel="stylesheet" href="/css/astro-city.css">' +
    '<section class="part ac-live" id="tonight"><div class="ac-head"><h2 id="ac-title">Tonight</h2>' + dateBox + "</div>" +
    '<div class="ac-big"><div><span>Sunset</span><b id="ac-set">…</b></div><div><span>Dark from</span><b id="ac-dark">…</b></div><div><span>Moon</span><b id="ac-moonbig">…</b></div></div>' +
    '<table class="fc facts"><tbody>' + row("Full darkness", "", "ac-darkspan") + row("Moonrise", "", "ac-mrise") + row("Moonset", "", "ac-mset") + row("Sunrise", "", "ac-rise") + "</tbody></table></section>" +
    '<section class="part ac-live" id="planets"><h2>Planets tonight</h2><div class="ac-scroll"><table class="fc facts ac-planets"><thead><tr><th scope="col">Planet</th><th scope="col">Visible</th><th scope="col">Best time</th><th scope="col">Where</th><th scope="col">Rises</th><th scope="col">Sets</th><th scope="col">Brightness</th></tr></thead><tbody id="ac-planets"></tbody></table></div></section>' +
    '<section class="part" id="showers"><h2>Meteor showers ahead</h2>' + sh + "</section>" +
    '<section class="part" id="darkness"><h2>Full darkness by month</h2>' + dark + "</section>" + place(c, "sky") + scripts;
}
function skyCopy(c, root) {
  const S = showers(c, root), D = darkMonths(c), best = D.reduce((a, b) => (b.dark > a.dark ? b : a)), worst = D.reduce((a, b) => (b.dark < a.dark ? b : a)), L = label(c);
  return {
    about: [
      "The sky tonight in " + L + " is worked out for the city center (" + c.lat.toFixed(2) + ", " + c.lon.toFixed(2) + ") in local time. A planet counts as visible when it is at least 10 degrees above the horizon while the Sun is at least 6 degrees down; the best time is when it stands highest in that window.",
      "Full darkness is the time the Sun is more than 18 degrees below the horizon, when the sky is as dark as it gets. " + (best.dark ? "In the coming year the longest dark nights in " + c.name + " come around " + MONTHS[best.m - 1] + " (" + hm(best.dark) + ")" : "") + (worst.dark === 0 ? ", and around " + MONTHS[worst.m - 1] + " the sky never gets fully dark." : worst !== best ? ", the shortest around " + MONTHS[worst.m - 1] + " (" + hm(worst.dark) + ")." : "."),
      "The radiant height is the highest the point the meteors seem to come from climbs in the sky of " + c.name + ": the higher it is, the more meteors you see. City lights and the Moon hide the faint ones, so go somewhere dark.",
      "The map is the Earthdar stargazing forecast: cloud cover, darkness and moonlight for the night, so you can see whether the sky above " + c.name + " will be clear.",
    ],
    faq: [
      ["What planets can I see tonight from " + c.name + "?", "The table above lists Mercury, Venus, Mars, Jupiter and Saturn for tonight in " + c.name + ": whether each is visible, the best time to look, its direction and height, and when it rises and sets. Pick a date to plan another night."],
      ["When does it get dark in " + c.name + " tonight?", "The card above shows when full darkness starts and ends tonight. Between sunset and full darkness the sky is in twilight, bright enough to hide faint stars."],
      ["What is the next meteor shower visible from " + c.name + "?", S.length ? "The next one in the list is the " + S[0].name + ", peaking around " + dayYear(c, S[0].ms) + ", with up to " + S[0].zhr + " meteors an hour in a perfectly dark sky." + (S[0].alt > 0 ? " Its radiant climbs to " + Math.round(S[0].alt) + " degrees above " + c.name + "." : " Its radiant stays below the horizon of " + c.name + ", so few of its meteors are seen there.") : "No major showers peak in the next 12 months in our list."],
      ["Will the sky be clear tonight in " + c.name + "?", "Look at the map at the top of this page: it is the Earthdar stargazing forecast with the cloud cover forecast for tonight, centered on " + c.name + "."],
    ],
  };
}

function fishCard(c) {
  const P = moonPhases(c), tide = tideNear(c);
  const list = table(["Date", "Moon", "Moon overhead", "Moon underfoot"], P.map((p) => [esc(dayYear(c, p.ms)), p.full ? "Full moon" : "New moon", esc(clock(c, p.over)), esc(clock(c, p.under))]));
  return '<link rel="stylesheet" href="/css/astro-city.css">' +
    '<section class="part ac-live" id="today"><div class="ac-head"><h2 id="ac-title">Today</h2>' + dateBox + "</div>" +
    '<div class="ac-big"><div><span>Rating</span><b id="ac-rating">…</b></div><div><span>Major</span><b id="ac-major">…</b></div><div><span>Minor</span><b id="ac-minor">…</b></div></div>' +
    '<table class="fc facts"><tbody>' + row("Major periods", "", "ac-majors") + row("Minor periods", "", "ac-minors") + row("Sunrise", "", "ac-rise") + row("Sunset", "", "ac-set") + row("Moon", "", "ac-moon") +
    (tide ? row("Nearest tide station", tide.name + " (" + Math.round(tide.km) + " km)") : "") + "</tbody></table></section>" +
    '<section class="part ac-live" id="week"><h2>Next 7 days</h2><div class="ac-scroll"><table class="fc facts ac-week"><thead><tr><th scope="col">Date</th><th scope="col">Rating</th><th scope="col">Major</th><th scope="col">Minor</th></tr></thead><tbody id="ac-week"></tbody></table></div></section>' +
    '<section class="part" id="moons"><h2>New and full moons ahead</h2>' + list + "</section>" + place(c, "fish") + scripts;
}
function fishCopy(c) {
  const tide = tideNear(c), L = label(c);
  return {
    tide,
    about: [
      "These are solunar fishing times for " + L + ", from the solunar theory John Alden Knight published in 1926: fish and game are said to feed most when the Moon is overhead or underfoot (the two major periods, about 2 hours each) and when it rises or sets (the two minor periods, about 1 hour each). Days near the new and full moon rate highest, and a period that falls at sunrise or sunset adds to the rating.",
      "The theory is a tradition among anglers and hunters; studies of it have found mixed results, and tide, weather, water temperature and season matter as much. The Moon's times here are exact for the city center (" + c.lat.toFixed(2) + ", " + c.lon.toFixed(2) + "), worked out in your browser with astronomy-engine.",
      tide ? "The nearest tide station is " + tide.name + ", " + Math.round(tide.km) + " km away: the map at the top shows it, click it for its tide times. On the coast, moving water around the turn of the tide often matters more than the Moon's position." : "The map at the top is the Earthdar Sun and Moon map; turn on the tide layers for the coast nearest " + c.name + ".",
    ],
    faq: [
      ["What are the best fishing times today in " + c.name + "?", "The card above gives today's major periods (Moon overhead and underfoot, about 2 hours each) and minor periods (moonrise and moonset, about 1 hour each) for " + c.name + ", and a rating from 1 to 4 for the day."],
      ["What is a solunar table?", "A table of the times the Moon is overhead, underfoot, rising and setting, which the solunar theory (John Alden Knight, 1926) holds are the best times to fish and hunt."],
      ["Is fishing better at a full moon?", "Solunar tables rate the days around the new and full moon highest, when the Sun and Moon pull together and the tides are strongest. Anglers' experience differs, and at night a bright full moon changes how some fish feed."],
      ["Do solunar times work on lakes and rivers?", "The tables are the same anywhere: they follow the Moon, not the tide. On lakes and rivers weather, water temperature and light usually matter more."],
    ],
  };
}

function cityPage(k, c, h, root) {
  const K = KINDS[k], L = label(c);
  const seoTitle = fitText(K.seo(L, c), 60), description = fitText(K.desc(L), 155);
  const copy = k === "sun" ? sunCopy(c) : k === "sky" ? skyCopy(c, root) : fishCopy(c);
  const top = k === "sun" ? sunCard(c) : k === "sky" ? skyCard(c, root) : fishCard(c);
  let layers = K.layers, extras = K.extras, view = { center: [c.lon, c.lat], zoom: K.zoom };
  if (k === "fish" && copy.tide) { layers = [copy.tide.noaa ? "tides" : "world-tides"]; extras = ["sunmoon", copy.tide.noaa ? "world-tides" : "tides", "waves", "wind"]; view = { center: [copy.tide.lon, copy.tide.lat], zoom: 9 }; }
  const near = (c.near || []).map((s) => bySlug[s]).filter(Boolean).map((q) => ({ href: pathOf(k, q), name: q.name, tag: q.cc, title: K.title(q) }));
  const other = Object.keys(KINDS).filter((x) => x !== k).map((x) => ({ href: pathOf(x, c), name: KINDS[x].title(c).replace(" in " + c.name, ""), tag: c.name, title: KINDS[x].title(c) }));
  const more = [{ href: "/time/" + c.slug, name: "Local time", tag: c.name, title: "Current time in " + L }]
    .concat(SAT.has(c.slug) ? [{ href: "/satellite-passes/" + c.slug, name: "ISS passes", tag: c.name, title: "ISS and Starlink passes over " + L }] : [])
    .concat(placeBySlug[c.slug] ? [{ href: placePath(placeBySlug[c.slug]), name: "Aurora", tag: c.name, title: "Aurora forecast for " + L }] : [])
    .concat(fs.existsSync(root + "/radar/" + c.slug + ".html") ? [{ href: "/radar/" + c.slug, name: "Weather radar", tag: c.name, title: "Weather radar for " + L }] : []);
  const rel = [{ href: K.hub, name: K.menu, tag: "All cities", title: K.menu }].concat(other, more,
    ["sunrise-sunset-moon", "moon-phase", "star-map", "stargazing", "tides", "solar-system"].map((s) => h.pageBySlugLocal(s)).filter(Boolean).map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description })));
  const slug = K.dir + "/" + c.slug;
  return {
    path: slug,
    map: {
      slug, title: K.title(c), seoTitle, description, cat: K.cat, layers, extras, ads: true, view, params: {}, og: K.og, ogAlt: K.title(c) + " on Earthdar",
      crumbs: [[K.cat === "ocean" ? "Ocean" : "Space", "/" + K.cat], [K.menu, K.hub]], about: copy.about, faq: copy.faq,
      lists: [{ id: "nearby", title: "Nearby cities", items: near }].filter((l) => l.items.length), related: rel, topHtml: top,
      place: { name: c.name, region: c.region, cc: c.cc, lat: c.lat, lon: c.lon },
    },
  };
}

/** a hub: every city, by country; public/js/astro-city.js puts today's number on each tile */
function hubHtml(k, h, CITIES) {   // CITIES: the cities whose page is out
  const K = KINDS[k], u = h.url(K.hub), n = CITIES.length;
  const countries = [...new Set(CITIES.map((c) => c.country))].sort((a, b) => a.localeCompare(b));
  const T = {
    sun: { name: "Sunrise and Sunset by City", seo: ["Sunrise and Sunset Times Today in " + n + " Cities | Earthdar", "Sunrise and Sunset by City | Earthdar"],
      desc: ["Sunrise and sunset times today in " + n + " cities" + (countries.length > 1 ? " in " + countries.length + " countries" : "") + ", with golden hour, blue hour, twilight and day length for each.", "Sunrise and sunset times in " + n + " cities."] },
    sky: { name: "Sky Tonight by City", seo: ["Sky Tonight: Planets and Moon in " + n + " Cities | Earthdar", "Sky Tonight by City | Earthdar"],
      desc: ["What's in the sky tonight in " + n + " cities: the planets you can see and when, the Moon, hours of full darkness and the meteor showers ahead.", "The sky tonight in " + n + " cities."] },
    fish: { name: "Best Fishing Times by City", seo: ["Solunar Fishing Times Today in " + n + " Cities | Earthdar", "Fishing Times by City | Earthdar"],
      desc: ["Best fishing times today in " + n + " cities: solunar major and minor periods, a day rating from the Moon, and the next 7 days for each city.", "Solunar fishing times in " + n + " cities."] },
  }[k];
  const seoTitle = fitText(T.seo, 60), description = fitText(T.desc, 155);
  const tile = (c) => '<a class="tile" href="' + pathOf(k, c) + '" title="' + esc(K.title(c)) + '" data-lat="' + c.lat + '" data-lon="' + c.lon + '" data-tz="' + esc(c.tz) + '" data-h12="' + (H12.has(c.cc) ? 1 : 0) + '"><span class="tag">' + esc(c.cc) + '</span><span class="name">' + esc(c.name) + "</span></a>";
  const big = CITIES.slice().sort((a, b) => b.pop - a.pop).slice(0, 12);
  const groups = (countries.length > 1 ? '<section class="group"><h2>Largest cities<span>' + big.length + '</span></h2><div class="tiles">' + big.map(tile).join("") + "</div></section>\n" : "") +   // cities of one country: its own list is enough
    countries.map((co) => { const cs = CITIES.filter((c) => c.country === co).sort((a, b) => b.pop - a.pop); return '<section class="group"><h2>' + esc(co) + "<span>" + cs.length + '</span></h2><div class="tiles">' + cs.map(tile).join("") + "</div></section>"; }).join("\n");
  const links = Object.keys(KINDS).map((x) => [KINDS[x].hub, KINDS[x].menu]).concat([["/sunrise-sunset-moon", "Sun and Moon map"]]);
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: T.name, description, isPartOf: { "@type": "WebSite", name: h.SITE.name, url: h.SITE.origin + "/" }, mainEntity: { "@type": "ItemList", itemListElement: CITIES.slice(0, 200).map((c, i) => ({ "@type": "ListItem", position: i + 1, url: h.url(pathOf(k, c)), name: K.title(c) })) } },
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], [K.cat === "ocean" ? "Ocean" : "Space", h.url("/" + K.cat)], [T.name, u]]),
  ] };
  const art = articleHtml(K.dir, esc), text = art ? '<link rel="stylesheet" href="/css/mapui.css">\n<div class="below solo">' + art + "</div>" : "";   // content/articles/sky-tonight.json
  return h.fill(h.tpl("category.html"), {
    MARK: h.MARK, HEAD: h.head({ title: seoTitle, description, path: K.hub, jsonld, og: K.og, ogAlt: T.name + " on Earthdar" }), BRAND: h.BRAND, CATS: h.catTabs(K.cat),
    NAME: esc(T.name).replace(/ (\S+)$/, "&nbsp;$1"), DESC: esc(description),
    LINKS: '      <nav class="tabs" aria-label="By city">' + links.map(([href, t]) => '<a href="' + href + '"' + (href === K.hub ? ' aria-current="page"' : "") + ">" + esc(t) + "</a>").join("") + "</nav>",
    MENU: '<link rel="stylesheet" href="/css/astro-city.css">\n<div class="ac-hub" data-kind="' + k + '"></div>\n' + groups, EXTRA: text, FOOT: h.FOOT,
    TAIL: h.tail(true) + "\n" + scripts,
  });
}

/** every page of the three sets and their hubs: files [[file under public/, html]] and sitemap rows [[address, file, priority]] */
export function astroPages(h, root, only) {   // only(dir) = the released city slugs of a set ("" = its hub), null = every page (src/keep.js)
  const files = [], sitemap = [];
  for (const k of Object.keys(KINDS)) {
    const K = KINDS[k], out = only ? only(K.dir) : null, cities = out ? CITIES.filter((c) => out.has(c.slug)) : CITIES;
    if (!out || out.has("")) { files.push([K.hub.slice(1) + ".html", hubHtml(k, h, cities)]); sitemap.push([K.hub, K.hub.slice(1) + ".html", "0.7"]); }
    for (const c of cities) { const p = cityPage(k, c, h, root); files.push([p.path + ".html", h.renderMap(p.map)]); sitemap.push(["/" + p.path, p.path + ".html", "0.5"]); }
  }
  return { files, sitemap };
}

/** the strip of links under the existing maps: the hubs and the biggest cities */
export function astroLinks(slug, linksHtml) {
  const k = { "sunrise-sunset-moon": "sun", "day-night": "sun", "moon-phase": "fish", stargazing: "sky", "star-map": "sky", "solar-system": "sky", tides: "fish", "world-tides": "fish", surf: "fish" }[slug];
  if (!k) return "";
  const K = KINDS[k];
  return linksHtml([[K.hub, K.menu]].concat(CITIES.slice().sort((a, b) => b.pop - a.pop).slice(0, 5).map((c) => [pathOf(k, c), c.name])), "Cities");
}
