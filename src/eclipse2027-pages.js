// City pages of the total solar eclipse of August 2, 2027: /solar-eclipses/2027-08-02/<city> (118 static pages) and the hub /solar-eclipses/2027-08-02/cities.
// Built by build-pages.mjs (pure functions here, no I/O except reading the two data files at load).
//   src/eclipse2027-places.js     the hand-written list of cities (name, coordinates, time zone)
//   src/eclipse2027.json          what is computed for each: contact times, magnitude, obscuration, Sun position, distances to the path, August cloud
//                                 (pipeline/static/build-eclipse2027.mjs; see its header for the method and what it was checked against)
//   public/data/static/eclipse-2027-path.json   the path itself (NASA GSFC, Fred Espenak): the small map on every page draws it (public/js/eclipse-city.js)
// Every page is a static file (the Worker is not involved); the countdown and the map run in the browser. Rules as everywhere on the site: facts only, American English,
// short labels in the page, the explanations in the About / FAQ section at the bottom (and its FAQ JSON-LD).
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { esc, fitText, linksHtml, tileHtml, factsHtml } from "./events.js";

const read = (f) => JSON.parse(fs.readFileSync(fileURLToPath(new URL(f, import.meta.url)), "utf8"));
const DATA = read("./eclipse2027.json");

export const EVENT = "/solar-eclipses/2027-08-02";
export const HUB = EVENT + "/cities";
const LONGEST = "6m 23s", LONGEST_LONG = "6 minutes 23 seconds";   // NASA GSFC: the greatest duration of this eclipse (06m23.2s), in southern Egypt

/* ---------- the cities with what the pages need ---------- */
const R = (lat1, lon1, lat2, lon2) => { const r = Math.PI / 180, a = Math.sin(((lat2 - lat1) * r) / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(((lon2 - lon1) * r) / 2) ** 2; return 12742.0176 * Math.asin(Math.sqrt(a)); };
export const CITIES = DATA.places.map((p) => Object.assign({}, p, { path: EVENT + "/" + p.slug, total: p.kind === "total", onEdge: p.edgeKm < 5,
  // a partial eclipse is never shown as complete: the computed 0.99996 would round to 100 % and 1.000
  obsc: p.kind === "total" ? 1 : Math.min(p.obsc, 0.9999), mag: p.kind === "total" ? p.mag : Math.min(p.mag, 0.9994) }));
const inPath = CITIES.filter((c) => c.total);
for (const c of CITIES) {
  c.near = CITIES.filter((x) => x !== c).map((x) => [R(c.lat, c.lon, x.lat, x.lon), x]).sort((a, b) => a[0] - b[0]);
  c.nearTotal = c.total ? null : inPath.map((x) => [R(c.lat, c.lon, x.lat, x.lon), x]).sort((a, b) => a[0] - b[0])[0];
}

/* ---------- formatting ---------- */
const pad = (n) => String(n).padStart(2, "0");
const clock = (iso, off = 0) => { const d = new Date(Date.parse(iso) + off * 60000); return pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + ":" + pad(d.getUTCSeconds()); };
const offText = (off) => "UTC" + (off < 0 ? "−" : "+") + Math.floor(Math.abs(off) / 60) + (Math.abs(off) % 60 ? ":" + pad(Math.abs(off) % 60) : "");
const dur = (s) => Math.floor(s / 60) + "m " + pad(s % 60) + "s";
const durLong = (s) => { const m = Math.floor(s / 60), x = s % 60; return m + (m === 1 ? " minute " : " minutes ") + x + (x === 1 ? " second" : " seconds"); };
const spanText = (a, b) => { const m = Math.round((Date.parse(b) - Date.parse(a)) / 60000); return Math.floor(m / 60) + "h " + pad(m % 60) + "m"; };
const kmText = (x) => { const f = (v) => (v < 10 ? v.toFixed(1) : Math.round(v).toLocaleString("en-US")); return f(x) + " km (" + f(x * 0.621371) + " mi)"; };
const PTS = ["north", "northeast", "east", "southeast", "south", "southwest", "west", "northwest"];
const compass = (b) => PTS[Math.round((((b % 360) + 360) % 360) / 45) % 8];
const latLonText = (lat, lon) => Math.abs(lat).toFixed(2) + "° " + (lat >= 0 ? "N" : "S") + ", " + Math.abs(lon).toFixed(2) + "° " + (lon >= 0 ? "E" : "W");
/** share of the Sun's disc covered, never rounded up to 100: 98.4 */
const pct1 = (o) => (Math.floor(o * 1000) / 10).toFixed(1);
const pctI = (o) => String(Math.floor(o * 100));
const mag3 = (m) => m.toFixed(3);
const long = "Aug 2, 2027";

/* ---------- the words of one page ---------- */
export function cityMeta(c) {
  const mx = clock(c.mx, c.off), off = offText(c.off), n = c.name;
  const kind = c.total ? "In the path of totality" : c.onEdge ? "On the edge of the path" : "Partial eclipse";
  const h1 = (c.total ? "Total Solar Eclipse in " : "Solar Eclipse in ") + n;
  const title = c.total
    ? fitText(["Total Solar Eclipse Aug 2, 2027 in " + n + ": Times and Totality", "Total Solar Eclipse Aug 2, 2027 in " + n + ": Times, Totality", "Total Solar Eclipse " + n + ", Aug 2, 2027: Times", "Total Solar Eclipse 2027 in " + n + ": Times", "Total Solar Eclipse 2027 in " + n], 60)
    : c.onEdge
      ? fitText(["Solar Eclipse Aug 2, 2027 in " + n + ": Edge of Totality", "Solar Eclipse 2027 in " + n + ": Edge of Totality", "Solar Eclipse 2027 in " + n], 60)
      : fitText(["Solar Eclipse Aug 2, 2027 in " + n + ": " + pctI(c.obsc) + "% Covered, Times", "Solar Eclipse Aug 2, 2027 in " + n + ": " + pctI(c.obsc) + "% Covered", "Solar Eclipse in " + n + ", Aug 2, 2027: " + pctI(c.obsc) + "% Covered", n + " Solar Eclipse 2027: " + pctI(c.obsc) + "% Covered", "Solar Eclipse 2027 in " + n], 60);
  const near = kmText(c.edgeKm).replace(/ \(.*/, "");
  const description = c.total
    ? fitText([
      "Total solar eclipse in " + n + " on " + long + ": totality lasts " + dur(c.durSec) + ", starting " + clock(c.u1, c.off) + " local time. Sun " + Math.round(c.altMx) + "° high. Exact times, map, August cloud odds.",
      "Total solar eclipse in " + n + " on " + long + ": totality " + dur(c.durSec) + " from " + clock(c.u1, c.off) + " local time, Sun " + Math.round(c.altMx) + "° high. Exact times and map.",
      "Total solar eclipse in " + n + " on " + long + ": totality " + dur(c.durSec) + " at " + mx.slice(0, 5) + " local time. Exact times and map.",
    ], 155)
    : c.onEdge
      ? fitText([
        n + " is " + near + " from the edge of the path of the " + long + " total solar eclipse. " + pctI(c.obsc) + "% of the Sun covered, greatest at " + mx.slice(0, 5) + " local time. Times and map.",
        n + " is on the edge of the path of the " + long + " total eclipse: " + pct1(c.obsc) + "% covered at " + mx.slice(0, 5) + " local time. Times and map.",
      ], 155)
      : fitText([
        n + ": " + pct1(c.obsc) + "% of the Sun covered on " + long + ", greatest at " + mx.slice(0, 5) + " local time. Totality is " + near + " away. Exact times, map, August cloud odds.",
        n + ": " + pct1(c.obsc) + "% of the Sun covered on " + long + ", greatest at " + mx.slice(0, 5) + " local time. Totality is " + near + " away. Exact times and map.",
        n + ": " + pct1(c.obsc) + "% of the Sun covered on " + long + " at " + mx.slice(0, 5) + " local time. Exact times and map.",
      ], 155);
  return { kind, h1, title, description, off, mx };
}

/** where the path is, as a sentence of the facts table */
function pathRows(c) {
  const side = c.edgeSide === "n" ? "northern" : "southern", centerDir = compass(c.centerBrg), edgeDir = compass(c.edge.brg);
  const center = c.total ? kmText(c.centerKm) + (c.centerKm >= 1 ? " " + centerDir : "") : kmText(c.centerKm) + " " + centerDir;
  const rows = [];
  if (c.total) rows.push(["In the path", c.onEdge ? "Yes, on the edge: " + kmText(c.edgeKm) + " inside the " + side + " limit" : "Yes, " + kmText(c.edgeKm) + " inside the " + side + " limit"]);
  else rows.push(["In the path", c.onEdge ? "No, on the edge: " + kmText(c.edgeKm) + " outside the " + side + " limit" : "No, " + kmText(c.edgeKm) + " outside the " + side + " limit"]);
  rows.push(["Center line", center]);
  if (!c.total) {
    rows.push(["Nearest totality", kmText(c.edgeKm) + " " + edgeDir + ", at " + latLonText(c.edge.lat, c.edge.lon)]);
    if (c.nearTotal) rows.push(["Nearest city in totality", c.nearTotal[1].name + ", " + kmText(c.nearTotal[0]), false]);
  }
  return rows;
}

export function faqOf(c) {
  const n = c.name, t = (iso) => clock(iso, c.off), u = (iso) => clock(iso, 0), o = offText(c.off);
  const when = "On August 2, 2027 the Moon first touches the Sun in " + n + " at " + t(c.p1) + " local time (" + u(c.p1) + " UTC)" +
    (c.total ? ", totality begins at " + t(c.u1) + " (" + u(c.u1) + " UTC), the maximum is at " + t(c.mx) + ", totality ends at " + t(c.u4) + " (" + u(c.u4) + " UTC) and the eclipse is over at " + t(c.p4) + " (" + u(c.p4) + " UTC)."
      : ", the maximum is at " + t(c.mx) + " (" + u(c.mx) + " UTC) with " + pct1(c.obsc) + "% of the Sun covered, and the eclipse is over at " + t(c.p4) + " (" + u(c.p4) + " UTC).") + " Local time is " + o + ".";
  const faq = [["When is the solar eclipse in " + n + "?", when]];
  if (c.total) {
    faq.push(["Is " + n + " in the path of totality?", "Yes. " + n + " is " + kmText(c.edgeKm) + " inside the " + (c.edgeSide === "n" ? "northern" : "southern") + " edge of the path and " + kmText(c.centerKm) + " from the center line." + (c.onEdge ? " That is close to the edge, so a spot a few kilometers away may see a much shorter totality." : "")]);
    faq.push(["How long does totality last in " + n + "?", "Totality lasts " + durLong(c.durSec) + " in " + n + ", from " + t(c.u1) + " to " + t(c.u4) + " local time. The longest totality of this eclipse, " + LONGEST_LONG + ", is in southern Egypt." + (c.edgeKm < 30 ? " Near the edge of the path, totality shortens by tens of seconds within a few kilometers." : "")]);
  } else {
    faq.push(["Is " + n + " in the path of totality?", "No. " + n + " is " + kmText(c.edgeKm) + " " + (c.onEdge ? "outside the edge of the path, close enough that a short drive toward the center line gives totality" : "from the nearest point of totality, to the " + compass(c.edge.brg)) + ". The Sun is " + pct1(c.obsc) + "% covered at the maximum, and it never goes completely dark." + (c.nearTotal ? " The nearest city in totality on this site is " + c.nearTotal[1].name + ", " + kmText(c.nearTotal[0]) + " away." : "")]);
  }
  faq.push(["How high is the Sun during the eclipse in " + n + "?", "At the maximum the Sun is " + Math.round(c.altMx) + "° above the horizon in the " + compass(c.azMx) + " (azimuth " + Math.round(c.azMx) + "°). At the first contact it is " + Math.round(c.alt.p1) + "° high and at the last contact " + Math.round(c.alt.p4) + "°."]);
  faq.push(["Do I need eclipse glasses in " + n + "?", "Yes, for the whole partial eclipse, which lasts " + spanText(c.p1, c.p4) + " in " + n + ". Use glasses or a viewer that meets ISO 12312-2." + (c.total ? " Only during the " + dur(c.durSec) + " of totality, when the Sun is completely covered, can they come off." : " " + n + " does not get totality, so the glasses stay on the whole time.")]);
  if (c.cloud) faq.push(["What is the weather usually like in " + n + " in August?", "NASA satellite data for the Augusts of 2001 to 2025 show an average cloud cover of " + c.cloud.mean + "% around " + n + ": " + c.cloud.clear + "% of August days are clear, " + c.cloud.partly + "% partly cloudy and " + c.cloud.cloudy + "% cloudy. That is the usual August, not a forecast for August 2, 2027."]);
  return faq;
}

/* ---------- pieces of the page ---------- */
const stat = (label, value, sub) => '<div class="ec-stat"><span>' + esc(label) + "</span><b>" + esc(value) + "</b>" + (sub ? "<i>" + esc(sub) + "</i>" : "") + "</div>";
const tag = (c) => (c.total ? "Total · " + dur(c.durSec) : pct1(c.obsc) + "% covered");
const tileOf = (c) => tileHtml(c.path, c.name, tag(c), (c.total ? "Total solar eclipse in " + c.name + ": " + durLong(c.durSec) + " of totality" : "Partial solar eclipse in " + c.name + ": " + pct1(c.obsc) + "% of the Sun covered") + ", Aug 2, 2027");

function hero(c, m) {
  const mx = clock(c.mx, c.off);
  const stats = c.total
    ? [stat("Totality", dur(c.durSec)), stat("Maximum", mx, m.off), stat("Sun altitude", Math.round(c.altMx) + "°", compass(c.azMx)), stat("Magnitude", mag3(c.mag))]
    : [stat("Sun covered", pct1(c.obsc) + "%"), stat("Maximum", mx, m.off), stat("Sun altitude", Math.round(c.altMx) + "°", compass(c.azMx)), stat("To totality", kmText(c.edgeKm).replace(/ \(.*/, ""), compass(c.edge.brg))];
  const cell = (id, unit) => '<div class="cell"><b id="cd-' + id + '">--</b><i>' + unit + "</i></div>";
  return '<section class="ec-hero part" id="ec" data-lat="' + c.lat + '" data-lon="' + c.lon + '" data-name="' + esc(c.name) + '" data-in="' + (c.total ? 1 : 0) + '" data-edge="' + c.edge.lat + "," + c.edge.lon + '" data-edgekm="' + c.edgeKm +
    '" data-p1="' + c.p1 + '" data-u1="' + (c.u1 || "") + '" data-mx="' + c.mx + '" data-u4="' + (c.u4 || "") + '" data-p4="' + c.p4 + '">' +
    '<div class="ec-lead"><p class="ec-flag"><span class="ev-tag' + (c.total ? "" : " is-partial") + '">' + esc(m.kind) + '</span><span class="ec-day">' + long + "</span></p>" +
    '<div class="ec-stats">' + stats.join("") + "</div>" +
    '<div class="ec-count" id="ec-count" role="timer"><span class="lbl" id="cd-lbl">' + (c.total ? "Totality in" : "Maximum in") + '</span><div class="cells">' + cell("d", "days") + cell("h", "hours") + cell("m", "min") + cell("s", "sec") + "</div></div></div>" +
    '<div class="ec-mapbox"><div class="ec-map" id="ec-map" role="img" aria-label="Map of the path of totality with ' + esc(c.name) + ' marked"></div><div class="ec-legend" aria-hidden="true"><span class="sw band"></span>Totality<span class="sw city"></span>' + esc(c.name) + "</div></div></section>";
}

function timesTable(c, m) {
  const row = (label, iso, alt, cls) => '<tr' + (cls ? ' class="' + cls + '"' : "") + '><th scope="row">' + label + "</th><td>" + clock(iso, c.off) + "</td><td>" + clock(iso, 0) + "</td><td>" + Math.round(alt) + "°</td></tr>";
  const rows = [row("First contact", c.p1, c.alt.p1)];
  if (c.total) rows.push(row("Totality begins", c.u1, c.alt.u1, "is-tot"));
  rows.push(row("Maximum", c.mx, c.altMx, "is-mx"));
  if (c.total) rows.push(row("Totality ends", c.u4, c.alt.u4, "is-tot"));
  rows.push(row("Last contact", c.p4, c.alt.p4));
  return '<section class="part" id="times"><h2>Times</h2><table class="fc ec-times"><thead><tr><th scope="col">Event</th><th scope="col">Local <span>' + esc(m.off) + '</span></th><th scope="col">UTC</th><th scope="col">Sun</th></tr></thead><tbody>' + rows.join("") + "</tbody></table></section>";
}

function pathFacts(c) {
  const rows = pathRows(c).concat([
    ["Magnitude", mag3(c.mag)],
    ["Sun covered", c.total ? "100%" : pct1(c.obsc) + "%"],
    c.total ? ["Totality", dur(c.durSec) + " of " + LONGEST + " at the longest point"] : null,
    ["Partial phase", spanText(c.p1, c.p4)],
    ["Sun at maximum", Math.round(c.altMx) + "° up, " + compass(c.azMx) + " (azimuth " + Math.round(c.azMx) + "°)"],
    ["Place", latLonText(c.lat, c.lon) + (c.h > 0 ? ", " + c.h.toLocaleString("en-US") + " m" : "")],
  ]);
  return factsHtml({ heading: "Path of totality", rows });
}

function weather(c) {
  if (!c.cloud) return "";
  const k = c.cloud, seg = (cls, v, label, title) => '<div class="seg ' + cls + '" style="flex-grow:' + Math.max(v, 1) + '" title="' + esc(title) + '"><b>' + v + "%</b><span>" + label + "</span></div>";
  return '<section class="part" id="weather"><h2>August weather</h2><div class="ec-sky" role="img" aria-label="August days around ' + esc(c.name) + ": " + k.clear + "% clear, " + k.partly + "% partly cloudy, " + k.cloudy + '% cloudy">' +
    seg("clear", k.clear, "Clear", "August days with under 25% cloud") + seg("part", k.partly, "Partly", "August days with 25% to 75% cloud") + seg("cloudy", k.cloudy, "Cloudy", "August days with over 75% cloud") + "</div>" +
    '<p class="m">Average cloud cover ' + k.mean + '%. NASA POWER, August 2001-2025.</p></section>';
}

// GetYourGuide has tours where tourists go: a page of a smaller or a partial city also searches the nearest of these (the first column is the name in the data)
const TOUR_HUBS = [["Cádiz", "Cádiz"], ["Málaga", "Málaga"], ["Tangier", "Tangier"], ["Houmt Souk", "Djerba"], ["Luxor", "Luxor"], ["Aswan", "Aswan"], ["Jeddah", "Jeddah"]]
  .map(([key, label]) => [CITIES.find((x) => x.name === key), label]).filter(([x]) => x);
function tours(c) {
  const hub = TOUR_HUBS.map(([x, label]) => [R(c.lat, c.lon, x.lat, x.lon), x, label]).sort((p, q) => p[0] - q[0])[0];
  const own = c.total || c.onEdge;
  const list = c.tours ? c.tours.map((q) => [q, q.charAt(0).toUpperCase() + q.slice(1).replace(/ (tour|tours)$/i, " tours")])
    : own ? [[c.name + " eclipse tour", c.name + " eclipse tours"], [c.name + " tours", c.name + " tours"]].concat(hub[1] === c || hub[0] > 800 ? [] : [[hub[2] + " eclipse tour", hub[2] + " eclipse tours"]])
      : [[hub[2] + " eclipse tour", hub[2] + " eclipse tours"], [c.name + " tours", c.name + " tours"]];
  return '<section class="part trips" data-trips hidden><h2>Tours</h2><div class="tiles">' + list.slice(0, 3).map(([q, label]) => '<a class="tile" data-q="' + esc(q) + '" title="' + esc(label + " on GetYourGuide (paid link)") + '"><span class="tag">GetYourGuide</span><span class="name">' + esc(label) + "</span></a>").join("") + "</div></section>";
}

/** nearby cities: the closest ones, with at least two in the path for a city that is not */
function nearby(c) {
  const out = c.near.slice(0, 8).map((x) => x[1]);
  if (!c.total) for (const [, x] of inPathNear(c).slice(0, 2)) if (!out.includes(x)) out.splice(6, 1, x);
  return out;
}
const inPathNear = (c) => inPath.filter((x) => x !== c).map((x) => [R(c.lat, c.lon, x.lat, x.lon), x]).sort((a, b) => a[0] - b[0]);

/* ---------- one page ---------- */
/** h = the helpers of build-pages.mjs: head, tpl, fill, esc, url, MARK, BRAND, FOOT, tail, menu, SITE, crumbsLd, faqLd, ogImage, gearPart, MAPLIBRE */
export function cityPage(c, h) {
  const m = cityMeta(c), u = h.url(c.path), faq = faqOf(c);
  const links = linksHtml([[HUB, "All " + CITIES.length + " cities"], [EVENT + "#view=6/" + c.lat + "/" + c.lon, "Path map"], [EVENT, "Eclipse 2027"]], "Eclipse 2027", null);
  const nb = nearby(c).map(tileOf);
  const about = [
    "The times for " + c.name + " are computed for the city center (" + latLonText(c.lat, c.lon) + "): the Sun and Moon as seen from there at every moment, with Delta T = " + DATA.deltaT + " s. A few kilometers away they differ by seconds" + (c.total ? ", and near the edge of the path the length of totality changes by tens of seconds." : "."),
    "Checked against NASA's path table (central durations within 1 second) and against timeanddate.com (contact times within 5 seconds for the same city center).",
  ];
  const credits = [
    '<a href="https://eclipse.gsfc.nasa.gov/SEgoogle/SEgoogle2001/SE2027Aug02Tgoogle.html" rel="noopener">path of the eclipse by Fred Espenak, NASA GSFC</a>',
    '<a href="https://github.com/cosinekitty/astronomy" rel="noopener">astronomy-engine by Don Cross (MIT license)</a>, corrected to <a href="https://ssd.jpl.nasa.gov/horizons/" rel="noopener">JPL Horizons</a>',
    '<a href="https://power.larc.nasa.gov/" rel="noopener">NASA POWER cloud data (CERES SYN1deg)</a>',
    '<a href="https://openfreemap.org/" rel="noopener">OpenFreeMap</a>',
  ];
  const faqHtml = '<dl class="faq">' + faq.map(([q, a]) => "<dt>" + esc(q) + "</dt><dd>" + esc(a) + "</dd>").join("") + "</dl>";
  const main = [
    hero(c, m), timesTable(c, m), pathFacts(c), weather(c), links, h.gearPart("eclipse", []), tours(c),
    '<section class="part" id="nearby"><h2>Nearby cities</h2><div class="tiles">' + nb.join("") + "</div></section>",
    '<section class="about" id="about"><details><summary><h2>About this page</h2></summary><div class="about-in">' + about.map((t) => "<p>" + esc(t) + "</p>").join("") + '<p class="data">Data from ' + credits.join(", ") + ".</p>" + faqHtml + "</div></details></section>",
    '<nav class="tabs back" aria-label="Back"><a href="#" data-top>Back to the top</a></nav>',
  ].join("\n");
  const ld = [
    { "@type": "WebPage", "@id": u + "#page", url: u, name: m.h1, description: m.description, isPartOf: { "@type": "WebSite", name: h.SITE.name, url: h.SITE.origin + "/" }, breadcrumb: { "@id": u + "#crumbs" },
      about: { "@type": "Place", name: c.name + ", " + c.country, geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lon } } },
    { "@type": "Event", "@id": u + "#event", name: (c.total ? "Total solar eclipse" : "Partial solar eclipse") + " of August 2, 2027 in " + c.name, startDate: c.p1, endDate: c.p4, description: m.description, eventStatus: "https://schema.org/EventScheduled",
      eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode", isAccessibleForFree: true,
      image: h.ogImage("solar-eclipses") ? [h.url(h.ogImage("solar-eclipses"))] : undefined,
      offers: { "@type": "Offer", price: 0, priceCurrency: "USD", availability: "https://schema.org/InStock", url: u, validFrom: "2026-01-01" },
      location: { "@type": "Place", name: c.name + ", " + c.country, address: { "@type": "PostalAddress", addressLocality: c.name, addressCountry: c.cc || c.country }, geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lon } } },
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], ["Space", h.url("/space")], ["Solar Eclipses", h.url("/solar-eclipses")], ["Aug 2, 2027", h.url(EVENT)], [c.name, u]]),
    h.faqLd(u, faq),
  ];
  return h.fill(h.tpl("eclipse-city.html"), {
    MARK: h.MARK, HEAD: h.head({ title: m.title, description: m.description, path: c.path, jsonld: { "@context": "https://schema.org", "@graph": ld }, og: "solar-eclipses", ogAlt: m.h1 + " on Earthdar", extra: ['<link rel="preconnect" href="https://cdnjs.cloudflare.com" crossorigin>', '<link rel="preconnect" href="https://tiles.openfreemap.org" crossorigin>'] }),
    MLCSS: '<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/' + h.MAPLIBRE.version + '/maplibre-gl.min.css" integrity="' + h.MAPLIBRE.css + '" crossorigin="anonymous">',
    MLJS: '<script src="https://cdnjs.cloudflare.com/ajax/libs/maplibre-gl/' + h.MAPLIBRE.version + '/maplibre-gl.min.js" integrity="' + h.MAPLIBRE.js + '" crossorigin="anonymous" defer></script>',
    BRAND: h.BRAND, TITLE: esc(m.h1), MAIN: main, FOOT: h.FOOT, MENU: h.menu(null, null, false), TAIL: h.tail(false),
  });
}

/* ---------- the hub: the event page's city section and /solar-eclipses/2027-08-02/cities ---------- */
const PATH_COUNTRIES = ["Spain", "Gibraltar", "Morocco", "Algeria", "Tunisia", "Libya", "Egypt", "Saudi Arabia", "Yemen", "Somalia"];
const byCountryTiles = (list) => PATH_COUNTRIES.map((k) => [k, list.filter((c) => c.country === k)]).filter(([, l]) => l.length);
const BANDS = [["Partial eclipse, 90% or more", (c) => c.obsc >= 0.9], ["Partial eclipse, 60% to 90%", (c) => c.obsc >= 0.6 && c.obsc < 0.9], ["Partial eclipse, under 60%", (c) => c.obsc < 0.6]];
const partial = CITIES.filter((c) => !c.total);

/** the link to the hub, for the strip of links on the event page */
export const ECLIPSE2027_LINK = [HUB, "All " + CITIES.length + " cities"];
/** the two lists on the event page: the cities in the path (by country) and the others, as tiles */
export function eclipse2027Hub() {
  const tot = '<section class="part" id="cities"><h2>Cities in the path of totality</h2><div class="tiles">' + inPath.map(tileOf).join("") + "</div></section>";
  const par = '<section class="part" id="partial"><h2>Cities with a partial eclipse</h2><div class="tiles">' + partial.slice().sort((a, b) => b.obsc - a.obsc).map(tileOf).join("") + "</div></section>";
  return tot + par;
}
export function hubData() {
  const total = inPath.length;
  return {
    title: "Eclipse of August 2, 2027: Cities",
    seoTitle: fitText(["Total Solar Eclipse Aug 2, 2027: Cities and Times | Earthdar", "Total Solar Eclipse Aug 2, 2027: Cities | Earthdar", "Solar Eclipse 2027: Cities | Earthdar"], 60),
    description: fitText(["Times, totality and cloud odds for " + CITIES.length + " cities on the Aug 2, 2027 total solar eclipse: " + total + " in the path from Cádiz to Jeddah, the rest partial.", "Times and totality for " + CITIES.length + " cities on the Aug 2, 2027 total solar eclipse: " + total + " in the path, the rest partial."], 155),
    groups: byCountryTiles(inPath).map(([k, l]) => [k + ": totality", l.map(tileOf)]).concat(BANDS.map(([k, f]) => [k, partial.filter(f).sort((a, b) => b.obsc - a.obsc).map(tileOf)]).filter(([, t]) => t.length)),
    links: [[HUB, "Cities"], [EVENT, "Eclipse 2027 map"], ["/solar-eclipses/upcoming", "All eclipses"]],
    items: CITIES.map((c) => [c.path, (c.total ? "Total solar eclipse in " : "Solar eclipse in ") + c.name]),
  };
}
/** the address of every page, for the sitemap */
export const ECLIPSE2027_ADDRESSES = [HUB].concat(CITIES.map((c) => c.path));
