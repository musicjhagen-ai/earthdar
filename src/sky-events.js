// Sky event pages (static, built by build-pages.mjs): one page per meteor shower and year, per solar eclipse and per lunar eclipse.
//   /meteor-showers/<shower>-<year>   (perseids-2027)       from public/data/static/meteors.json (IMO facts, peaks and the Moon computed with astronomy-engine)
//   /solar-eclipses/<yyyy-mm-dd>                            from public/data/static/eclipses.json (paths: NASA GSFC, Fred Espenak) + SOLAR below
//   /lunar-eclipses/<yyyy-mm-dd>                            from eclipses.json "lunar" (astronomy-engine) + LUNAR below
//   /meteor-showers/calendar, /solar-eclipses/upcoming       the hub pages
// Years: from 2026 (the first year with these pages; a page never disappears) to the current year + 2.
import { esc, fitText, fmtDate, fmtLong, fmtShort, fmtTime, fmtWhen, latLon, factsHtml, linksHtml, tileHtml, tilesSection, fitView } from "./events.js";
import { eclipse2027Hub, ECLIPSE2027_LINK } from "./eclipse2027-pages.js";
import { FAMILIES as FAM } from "./keep.js";   // the city pages of the eclipse of August 2, 2027: its event page lists them

export const FIRST_YEAR = 2026;
// a missing yearly fact (a new year comes into range before its data is added) leaves that page out with a warning instead of stopping the build
const warned = new Set();
const warnOnce = (msg) => { if (!warned.has(msg)) { warned.add(msg); console.warn("sky-events: " + msg); } return false; };
export const yearsNow = (now = new Date()) => { const out = []; for (let y = FIRST_YEAR; y <= now.getUTCFullYear() + 2; y++) out.push(y); return out; };

/* ---------- meteor showers: the major annual showers (IMO 2026 Meteor Shower Calendar) ---------- */
// code -> slug, the radiant's constellation, parent body, where and when it is best seen (IMO shower notes)
export const SHOWERS = {
  QUA: { slug: "quadrantids", constellation: "Boötes", parent: "Asteroid 2003 EH1", best: "Northern Hemisphere, before dawn" },
  LYR: { slug: "lyrids", constellation: "Lyra", parent: "Comet Thatcher (C/1861 G1)", best: "Northern Hemisphere, after midnight" },
  ETA: { slug: "eta-aquariids", constellation: "Aquarius", parent: "Comet Halley (1P)", best: "Southern Hemisphere and the tropics, before dawn" },
  SDA: { slug: "southern-delta-aquariids", constellation: "Aquarius", parent: "Comet 96P/Machholz", best: "Southern Hemisphere and the tropics, after midnight" },
  PER: { slug: "perseids", constellation: "Perseus", parent: "Comet Swift-Tuttle (109P)", best: "Northern Hemisphere, after midnight" },
  ORI: { slug: "orionids", constellation: "Orion", parent: "Comet Halley (1P)", best: "Both hemispheres, after midnight" },
  LEO: { slug: "leonids", constellation: "Leo", parent: "Comet Tempel-Tuttle (55P)", best: "Both hemispheres, after midnight" },
  GEM: { slug: "geminids", constellation: "Gemini", parent: "Asteroid 3200 Phaethon", best: "Northern Hemisphere, from late evening to dawn" },
  URS: { slug: "ursids", constellation: "Ursa Minor", parent: "Comet Tuttle (8P)", best: "Northern Hemisphere, before dawn" },
};
const MMDD = (md) => { const [m, d] = md.split("-").map(Number); return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1] + " " + d; };
const singular = (name) => name.replace(/ids$/, "id");   // Perseids -> Perseid

/** every meteor shower page: [{ slug, code, year, sh, peak, moon }] */
export function meteorEvents(meteors, years) {
  const out = [];
  for (const sh of meteors.showers) {
    const m = SHOWERS[sh.code]; if (!m) continue;
    for (const y of years) { const peak = sh.peaks[y]; if (!peak) { warnOnce("meteors.json has no " + y + " peak for " + sh.code + ": run pipeline/static/build-meteors.mjs (page left out)"); continue; } out.push({ slug: m.slug + "-" + y, code: sh.code, year: y, sh, m, peak: peak.replace(/Z$/, ":00Z"), moon: sh.moon && sh.moon[y] }); }
  }
  return out.sort((a, b) => Date.parse(a.peak) - Date.parse(b.peak));
}
export function meteorPage(ev, all) {
  const { sh, m, year } = ev, name = sh.name + " " + year, adj = singular(sh.name);
  const moon = ev.moon ? Math.round(ev.moon.lit * 100) + "% lit (" + ev.moon.phase.toLowerCase().replace(/^full moon$/, "full").replace(/^new moon$/, "new") + ")" : "";
  const seoTitle = fitText([name + ": Peak Date, Time and Moon | Earthdar", name + ": Peak Date and Time | Earthdar", name + " | Earthdar"], 60);
  const description = fitText([
    adj + " meteor shower " + year + ": peak " + fmtShort(ev.peak) + " at " + fmtTime(ev.peak) + ", up to " + sh.zhr + " meteors an hour" + (ev.moon ? ", Moon " + Math.round(ev.moon.lit * 100) + "% lit" : "") + ". Radiant in " + m.constellation + "; " + m.best.split(",")[0] + ".",
    adj + " meteor shower " + year + ": peak " + fmtShort(ev.peak) + " at " + fmtTime(ev.peak) + ", up to " + sh.zhr + " meteors an hour" + (ev.moon ? ", Moon " + Math.round(ev.moon.lit * 100) + "% lit" : "") + ".",
  ], 155);
  const rows = [
    ["Peak", fmtWhen(ev.peak)],
    ["Rate at peak", "Up to " + sh.zhr + " meteors an hour (ZHR, dark sky)"],
    ["Active", MMDD(sh.start) + " to " + MMDD(sh.end)],
    ["Moon at peak", moon],
    ["Radiant", m.constellation + " (RA " + sh.ra + "°, Dec " + (sh.dec >= 0 ? "+" : "") + sh.dec + "°)"],
    ["Best seen", m.best],
    ["Speed", sh.v + " km/s"],
    ["Parent", m.parent],
  ];
  const text = "The " + sh.name + " peak on " + fmtLong(ev.peak) + " at " + fmtTime(ev.peak) + "." + (ev.moon ? " The Moon is " + Math.round(ev.moon.lit * 100) + "% lit that night." : "") + " The map shades the latitudes where the radiant climbs high; click a place for the radiant's height at 2 am.";
  const other = all.filter((x) => x.code === ev.code && x.year !== year).map((x) => tileHtml("/meteor-showers/" + x.slug, x.sh.name + " " + x.year, fmtDate(x.peak)));
  const near = all.filter((x) => x.year === year && x.code !== ev.code).map((x) => tileHtml("/meteor-showers/" + x.slug, x.sh.name, fmtShort(x.peak)));
  return {
    slug: "meteor-showers/" + ev.slug, title: name, seoTitle, description,
    view: { center: [-30, Math.max(-45, Math.min(50, sh.dec))], zoom: 1.9 },
    params: { meteors: { code: sh.code, year } },
    topHtml: factsHtml({ heading: name, rows, text }) + linksHtml([["/meteor-showers/calendar", "Meteor shower calendar"], ["/meteor-showers", "Next showers"]], "Meteor showers") +
      tilesSection("years", sh.name + ", other years", other) + tilesSection("year", year + " meteor showers", near),
    ld: { "@type": "Event", name: adj + " meteor shower " + year, startDate: ev.peak, description, eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode", location: { "@type": "Place", name: m.best.split(",")[0] }, isAccessibleForFree: true },
    crumbs: [["Space", "/space"], ["Meteor Showers", "/meteor-showers"], ["Calendar", "/meteor-showers/calendar"]],
  };
}

/* ---------- solar eclipses: NASA GSFC "Solar Eclipses: 2021 to 2030" (eclipse.gsfc.nasa.gov/SEdecade/SEdecade2021.html, Fred Espenak), read 2026-12-02 ---------- */
// greatest eclipse in TD (UT is about 70 s earlier), type, Saros, magnitude, central duration, where the partial eclipse is seen, the path's countries
export const SOLAR = {
  "2026-02-17": { td: "12:13:05", kind: "annular", saros: 121, mag: 0.963, dur: "2m 20s", seen: "Southern Argentina and Chile, southern Africa, Antarctica", path: "Antarctica" },
  "2026-08-12": { td: "17:47:05", kind: "total", saros: 126, mag: 1.039, dur: "2m 18s", seen: "Northern North America, western Africa, Europe", path: "Arctic, Greenland, Iceland, Spain" },
  "2027-02-06": { td: "16:00:47", kind: "annular", saros: 131, mag: 0.928, dur: "7m 51s", seen: "South America, Antarctica, western and southern Africa", path: "Chile, Argentina, Atlantic Ocean" },
  "2027-08-02": { td: "10:07:49", kind: "total", saros: 136, mag: 1.079, dur: "6m 23s", seen: "Africa, Europe, Middle East, western and southern Asia", path: "Morocco, Spain, Algeria, Libya, Egypt, Saudi Arabia, Yemen, Somalia" },
  "2028-01-26": { td: "15:08:58", kind: "annular", saros: 141, mag: 0.921, dur: "10m 27s", seen: "Eastern North America, Central and South America, western Europe, northwestern Africa", path: "Ecuador, Peru, Brazil, Suriname, Spain, Portugal" },
  "2028-07-22": { td: "02:56:39", kind: "total", saros: 146, mag: 1.056, dur: "5m 10s", seen: "Southeast Asia, East Indies, Australia, New Zealand", path: "Australia, New Zealand" },
};
/* ---------- lunar eclipses: NASA GSFC "Lunar Eclipses: 2021 to 2030" (eclipse.gsfc.nasa.gov/LEdecade/LEdecade2021.html), read 2026-12-02 ---------- */
// greatest eclipse in TD, type, Saros, umbral magnitude, partial and total phase durations, where the eclipse is seen
export const LUNAR = {
  "2026-03-03": { td: "11:34:52", kind: "total", saros: 133, mag: 1.151, partial: "3h 27m", total: "58m", seen: "Eastern Asia, Australia, Pacific, the Americas" },
  "2026-08-28": { td: "04:14:04", kind: "partial", saros: 138, mag: 0.93, partial: "3h 18m", seen: "Eastern Pacific, the Americas, Europe, Africa" },
  "2027-02-20": { td: "23:14:06", kind: "penumbral", saros: 143, mag: -0.057, seen: "The Americas, Europe, Africa, Asia" },
  "2027-07-18": { td: "16:04:09", kind: "penumbral", saros: 110, mag: -1.068, seen: "Eastern Africa, Asia, Australia, Pacific" },
  "2027-08-17": { td: "07:14:59", kind: "penumbral", saros: 148, mag: -0.525, seen: "Pacific, the Americas" },
  "2028-01-12": { td: "04:14:13", kind: "partial", saros: 115, mag: 0.066, partial: "56m", seen: "The Americas, Europe, Africa" },
  "2028-07-06": { td: "18:20:57", kind: "partial", saros: 120, mag: 0.389, partial: "2h 21m", seen: "Europe, Africa, Asia, Australia" },
  "2028-12-31": { td: "16:53:15", kind: "total", saros: 125, mag: 1.246, partial: "3h 29m", total: "1h 11m", seen: "Europe, Africa, Asia, Australia, Pacific" },
};
const KIND = { total: "Total", annular: "Annular", partial: "Partial", hybrid: "Hybrid", penumbral: "Penumbral" };
/** the computed greatest eclipse (astronomy-engine, UT) must agree with NASA's (TD - about 70 s) within 3 minutes */
function checkTime(id, peakIso, td) {
  const nasa = Date.parse(id + "T" + td + "Z") - 70e3, d = Math.abs(Date.parse(peakIso) - nasa);
  if (d > 180e3) throw new Error("eclipse " + id + ": computed greatest eclipse " + peakIso + " is " + Math.round(d / 1000) + " s from NASA's " + td + " TD");
}

export function solarEvents(eclipses, years) {
  return eclipses.eclipses.filter((e) => years.includes(Number(e.id.slice(0, 4))) && e.kind !== "partial" && (SOLAR[e.id] || warnOnce("no NASA facts for the solar eclipse of " + e.id + " (src/sky-events.js SOLAR): page left out"))).map((e) => {
    const n = SOLAR[e.id];
    checkTime(e.id, e.peak, n.td);
    return { id: e.id, e, n };
  });
}
export function solarPage(ev, all, lunar) {
  const { e, n } = ev, K = KIND[n.kind], date = fmtLong(e.peak);
  const title = K + " Solar Eclipse of " + date;
  const seoTitle = fitText([K + " Solar Eclipse " + date + ": Path Map | Earthdar", K + " Solar Eclipse " + fmtDate(e.peak) + ": Path | Earthdar", K + " Solar Eclipse " + e.id.slice(0, 4) + " | Earthdar"], 60);
  const description = fitText([
    K + " solar eclipse of " + date + ": path through " + n.path + ", up to " + n.dur + " of " + (n.kind === "total" ? "totality" : "annularity") + ". Partial eclipse in " + lower(n.seen) + ".",
    K + " solar eclipse of " + date + ": path through " + n.path + ", up to " + n.dur + " of " + (n.kind === "total" ? "totality" : "annularity") + ".",
    K + " solar eclipse of " + date + ": path map, times and duration.",
  ], 155);
  const rows = [
    ["Type", K + " solar eclipse"],
    ["Greatest eclipse", fmtWhen(e.peak) + " · " + latLon(e.lat, e.lon)],
    ["Path of " + (n.kind === "total" ? "totality" : "annularity"), n.path],
    ["Longest " + (n.kind === "total" ? "totality" : "annularity"), n.dur],
    ["Path width", e.widthKm ? Math.round(e.widthKm) + " km (" + Math.round(e.widthKm * 0.621371) + " mi)" : ""],
    ["Partial eclipse seen from", n.seen],
    ["Magnitude", n.mag.toFixed(3)],
    ["Saros series", String(n.saros)],
    ["Source", 'Eclipse predictions by Fred Espenak, <a href="https://eclipse.gsfc.nasa.gov/" rel="noopener">NASA GSFC</a>', true],
  ];
  const text = "The " + n.kind + " solar eclipse of " + date + " crosses " + n.path + ". The map shows the path; click any place to see how much of the Sun is covered there and when.";
  const center = e.path ? e.path.center[Math.floor(e.path.center.length / 2)] : null, mid = center ? center[Math.floor(center.length / 2)] : [e.lon, e.lat];
  return {
    slug: "solar-eclipses/" + ev.id, title, seoTitle, description,
    view: { center: mid, zoom: 2.2 }, params: { eclipses: { id: ev.id } },
    topHtml: factsHtml({ heading: title, rows, text }) + linksHtml([["/solar-eclipses/upcoming", "All eclipses"], ["/solar-eclipses", "Eclipse paths"]].concat(ev.id === "2027-08-02" && FAM.eclipseCities ? [ECLIPSE2027_LINK] : []), "Eclipses") +
      (ev.id === "2027-08-02" && FAM.eclipseCities ? eclipse2027Hub() : "") +
      tilesSection("solar", "Other solar eclipses", all.filter((x) => x.id !== ev.id).map((x) => tileHtml("/solar-eclipses/" + x.id, fmtDate(x.e.peak), KIND[x.n.kind]))) +
      tilesSection("lunar", "Lunar eclipses", lunar.filter((x) => Math.abs(Date.parse(x.l.peak) - Date.parse(e.peak)) < 200 * 864e5).map((x) => tileHtml("/lunar-eclipses/" + x.id, fmtDate(x.l.peak), KIND[x.n.kind]))),
    ld: { "@type": "Event", name: title, startDate: e.peak, description, eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode", location: { "@type": "Place", name: n.path }, isAccessibleForFree: true },
    crumbs: [["Space", "/space"], ["Solar Eclipses", "/solar-eclipses"], ["All Eclipses", "/solar-eclipses/upcoming"]],
  };
}
const lower = (s) => s.charAt(0).toLowerCase() + s.slice(1);

export function lunarEvents(eclipses, years) {
  return (eclipses.lunar || []).filter((l) => years.includes(Number(l.id.slice(0, 4))) && (LUNAR[l.id] || warnOnce("no NASA facts for the lunar eclipse of " + l.id + " (src/sky-events.js LUNAR): page left out"))).map((l) => {
    const n = LUNAR[l.id];
    if (n.kind !== l.kind) throw new Error("lunar eclipse " + l.id + ": NASA says " + n.kind + ", computed " + l.kind);
    checkTime(l.id, l.peak, n.td);
    return { id: l.id, l, n };
  });
}
export function lunarPage(ev, all, solar) {
  const { l, n } = ev, K = KIND[n.kind], date = fmtLong(l.peak);
  const title = K + " Lunar Eclipse of " + date;
  const seoTitle = fitText([K + " Lunar Eclipse " + date + ": Times and Map | Earthdar", K + " Lunar Eclipse " + fmtDate(l.peak) + " | Earthdar", K + " Lunar Eclipse " + l.id.slice(0, 4) + " | Earthdar"], 60);
  const description = fitText([
    K + " lunar eclipse of " + date + ": greatest at " + fmtTime(l.peak) + (n.total ? ", totality " + n.total : n.partial ? ", partial phase " + n.partial : "") + ". Seen from " + lower(n.seen) + ". Map of where the Moon is up.",
    K + " lunar eclipse of " + date + ": greatest at " + fmtTime(l.peak) + ". Seen from " + lower(n.seen) + ".",
    K + " lunar eclipse of " + date + ": time and map.",
  ], 155);
  const rows = [
    ["Type", K + " lunar eclipse"],
    ["Greatest eclipse", fmtWhen(l.peak)],
    ["Totality", n.total || ""],
    ["Partial phase", n.partial || ""],
    ["Penumbral phase", n.kind === "penumbral" ? fmtHM(l.sdPenum * 2) : ""],
    ["Seen from", n.seen],
    ["Moon overhead at greatest", latLon(l.lat, l.lon)],
    ["Umbral magnitude", n.mag.toFixed(3)],
    ["Saros series", String(n.saros)],
    ["Source", 'Eclipse predictions by Fred Espenak, <a href="https://eclipse.gsfc.nasa.gov/" rel="noopener">NASA GSFC</a>', true],
  ];
  const text = "The " + n.kind + " lunar eclipse of " + date + " is greatest at " + fmtTime(l.peak) + ". It is seen wherever the Moon is up: the night side of the map, centered where the Moon is overhead.";
  return {
    slug: "lunar-eclipses/" + ev.id, title, seoTitle, description,
    view: { center: [l.lon, Math.max(-40, Math.min(40, l.lat))], zoom: 1.9 }, params: { daynight: { at: l.peak, moon: [l.lon, l.lat] } },
    topHtml: factsHtml({ heading: title, rows, text }) + linksHtml([["/solar-eclipses/upcoming", "All eclipses"], ["/day-night", "Day and night now"]], "Eclipses") +
      tilesSection("lunar", "Other lunar eclipses", all.filter((x) => x.id !== ev.id).map((x) => tileHtml("/lunar-eclipses/" + x.id, fmtDate(x.l.peak), KIND[x.n.kind]))) +
      tilesSection("solar", "Solar eclipses", solar.filter((x) => Math.abs(Date.parse(x.e.peak) - Date.parse(l.peak)) < 200 * 864e5).map((x) => tileHtml("/solar-eclipses/" + x.id, fmtDate(x.e.peak), KIND[x.n.kind]))),
    ld: { "@type": "Event", name: title, startDate: l.peak, description, eventAttendanceMode: "https://schema.org/OfflineEventAttendanceMode", location: { "@type": "Place", name: n.seen }, isAccessibleForFree: true },
    crumbs: [["Space", "/space"], ["Solar Eclipses", "/solar-eclipses"], ["All Eclipses", "/solar-eclipses/upcoming"]],
  };
}
const fmtHM = (min) => { const m = Math.round(min); return (m >= 60 ? Math.floor(m / 60) + "h " : "") + (m % 60) + "m"; };

/* ---------- hubs ---------- */
export function meteorHub(events) {
  const by = {}; for (const ev of events) (by[ev.year] = by[ev.year] || []).push(ev);
  return {
    title: "Meteor Shower Calendar", seoTitle: "Meteor Shower Calendar " + events[0].year + " to " + events[events.length - 1].year + ": Peaks | Earthdar",
    description: "Peak dates and times of the major meteor showers from " + events[0].year + " to " + events[events.length - 1].year + ": Quadrantids, Lyrids, Perseids, Orionids, Leonids, Geminids and more, with the Moon.",
    groups: Object.keys(by).sort().map((y) => [y, by[y].map((ev) => tileHtml("/meteor-showers/" + ev.slug, ev.sh.name, fmtShort(ev.peak) + (ev.moon ? " · Moon " + Math.round(ev.moon.lit * 100) + "%" : ""), ev.sh.name + " " + ev.year + ": peak " + fmtWhen(ev.peak)))]),
    links: [["/meteor-showers", "Next showers"], ["/meteor-showers/calendar", "Calendar"]],
    items: events.map((ev) => ["/meteor-showers/" + ev.slug, ev.sh.name + " " + ev.year]),
  };
}
export function eclipseHub(solar, lunar) {
  const ys = [...solar.map((x) => x.id), ...lunar.map((x) => x.id)].map((d) => Number(d.slice(0, 4))), y0 = Math.min(...ys), y1 = Math.max(...ys);
  return {
    title: "Solar and Lunar Eclipses", seoTitle: "Solar and Lunar Eclipses " + y0 + " to " + y1 + ": Dates | Earthdar",
    description: "Every solar and lunar eclipse from " + y0 + " to " + y1 + ": dates, times, paths of totality and where each one is seen, with a map for each.",
    groups: [["Solar eclipses", solar.map((x) => tileHtml("/solar-eclipses/" + x.id, fmtDate(x.e.peak), KIND[x.n.kind] + " · " + x.n.path.split(",")[0], KIND[x.n.kind] + " solar eclipse: " + x.n.path))],
      ["Lunar eclipses", lunar.map((x) => tileHtml("/lunar-eclipses/" + x.id, fmtDate(x.l.peak), KIND[x.n.kind], KIND[x.n.kind] + " lunar eclipse, seen from " + lower(x.n.seen)))]],
    links: [["/solar-eclipses", "Eclipse paths"], ["/solar-eclipses/upcoming", "All eclipses"]],
    items: solar.map((x) => ["/solar-eclipses/" + x.id, KIND[x.n.kind] + " solar eclipse, " + fmtDate(x.e.peak)]).concat(lunar.map((x) => ["/lunar-eclipses/" + x.id, KIND[x.n.kind] + " lunar eclipse, " + fmtDate(x.l.peak)])),
  };
}
void esc;
