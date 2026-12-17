// TODAY ON EARTH, the shared half: what the daily page, its archive and the Atom feeds say. Pure functions, no I/O, used by
//   src/today-route.js            the Worker routes /today, /today/<date>, /today/archive[/<year>], /feeds/today.xml, /feeds/events.xml, /sitemap-today.xml
//   build-pages.mjs               the page shell of the Worker-served pages (shells().today) and the feed links in the <head> of the pages that have a feed
//   pipeline/digest/build-digest.mjs, pipeline/social/*.mjs   the sentences (the bots say the same facts as the page)
// DATA: one small JSON file per UTC day in the R2 bucket earthdar-gfs, written by pipeline/digest/build-digest.mjs (hourly, in events.yml):
//   today/latest.json       /today: the digest of the LAST 24 HOURS (window: 24), rebuilt every hour, so the page is never empty just after midnight UTC
//   today/<yyyy-mm-dd>.json /today/<date>: the frozen recap of one finished UTC day (final: true), written once, the first run after midnight UTC
//   today/index.json        { v, updated, latest: "2026-12-03" (the date of latest.json), days: [{ d, h, t, s?, f: 1 }] }  the finished days, newest first
//                           (d date, h headline, t short tag, s summary: kept for the last 30 days only, for the feed and the bots)
// DIGEST { v:1, date, pub, updated, final, window?,
//   quakes: { n45, n5, n6, list: [{ id, t (ms), m, place, lat, lon, d (km), slug?, alert?, u (USGS page) }] }     list: the M5+ of the day, or the 5 largest M4.5+
//   storms: [{ key, name, slug, year, basin, kt, lat, lon, mb?, active, isNew, up? }]                               up = the category reached when it rose that day
//   sky: { moon: { phase, lit }, phases: [{ name, t }], next: [{ name, t }], season?: { name, t }, meteors: [{ slug, name, st: peak|soon|active, peak, zhr, end }], eclipses: [{ kind: solar|lunar, id, type, t, when: today|tomorrow|next }] }
//   launches?: [{ name, t, by, pad }]   aurora?: { kp, g, state, url }   extremes?: [{ label, value, place, url? }]    (the last three only when their inputs exist)
// Rules as src/events.js: facts only (the data shows them), short, American English, times in UTC.
import { ORIGIN, esc, fitText, fmtDate, fmtLong, fmtShort, fmtTime, latLon, quakePlace, magText, quakePath, stormPath, stormTerm, classOf, tileHtml, groupHtml, linksHtml } from "./events.js";
import { WORKER_PAGES } from "./keep.js";

export const TODAY_PATH = "/today", FEED_TODAY = "/feeds/today.xml", FEED_EVENTS = "/feeds/events.xml";
const noon = (d) => d + "T12:00:00Z";
const WEEKDAY = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const weekday = (d) => WEEKDAY[new Date(noon(d)).getUTCDay()];
const hhmm = (ms) => fmtTime(ms).replace(" UTC", "");
const plural = (n, one, many) => n + " " + (n === 1 ? one : many || one + "s");
const mph = (kt) => Math.round(kt * 1.15078);
const dayPath = (d, latest) => (d === latest ? TODAY_PATH : TODAY_PATH + "/" + d);
const G_WORD = { 1: "minor", 2: "moderate", 3: "strong", 4: "severe", 5: "extreme" };

/** the Atom <link rel="alternate"> lines for the pages that have a feed (build-pages.mjs head() adds them) */
export function feedLinks(p) {
  if (!WORKER_PAGES.todayPages) return [];   // src/keep.js
  if (!(p === "/" || p === "/@@PATH@@" || p.startsWith("/today") || p === "/hurricanes" || p.startsWith("/hurricanes/") || p === "/earthquakes" || p.startsWith("/earthquakes/"))) return [];
  return [['Today on Earth', FEED_TODAY]].concat(WORKER_PAGES.eventPages ? [['New event pages', FEED_EVENTS]] : []).map(([t, h]) => '<link rel="alternate" type="application/atom+xml" title="' + esc(t) + '" href="' + ORIGIN + h + '">');
}

/* ======================================================================== SENTENCES (built from the facts of one digest) */
const topQuake = (d) => d.quakes && d.quakes.list && d.quakes.list[0];
const storms = (d) => d.storms || [];
const stormLabel = (s) => stormTerm({ basin: s.basin, peakKt: s.kt }) + " " + s.name;

export function quakeSentence(d) {
  const Q = d.quakes; if (!Q) return "";
  const t = topQuake(d), pl = t && quakePlace(t.place).full;
  const when = d.window ? " in the last " + d.window + " hours" : d.final ? "" : " so far";
  if (Q.n6) return plural(Q.n6, "earthquake", "earthquakes") + " of magnitude 6 or more" + when + ", the largest M" + magText(t.m) + ", " + whereText(pl) + ".";
  if (Q.n5) return plural(Q.n5, "earthquake", "earthquakes") + " of magnitude 5 or more" + when + ", the largest M" + magText(t.m) + ", " + whereText(pl) + ".";
  if (Q.n45) return plural(Q.n45, "earthquake", "earthquakes") + " of magnitude 4.5 or more" + when + ", the largest M" + magText(t.m) + ", " + whereText(pl) + ".";
  return "No earthquake of magnitude 4.5 or more" + (d.window ? " in the last " + d.window + " hours." : d.final ? "." : " so far.");
}
const lc = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
/** where, as the end of a sentence: "105 km northeast of Lospalos, Timor Leste", "southeast of Easter Island", "in Fiji region" (a name is never lowercased) */
export const whereText = (full) => (/^[0-9]/.test(full) ? full : /^(north|south|east|west)(east|west)?(-[a-z]+)? of |^(off|near) /i.test(full) ? lc(full) : "in " + full);

export function stormSentence(d) {
  const list = storms(d); if (!list.length) return d.final ? "No named tropical storm was tracked." : "No named tropical storm is being tracked.";
  const names = list.slice(0, 3).map((s) => stormLabel(s) + (s.kt >= 64 ? " (" + classOf(s.kt) + ")" : "")), more = list.length - names.length;
  return plural(list.length, "named storm", "named storms") + (d.final ? " tracked: " : " tracked now: ") + names.join(", ") + (more > 0 ? " and " + more + " more" : "") + ".";
}
const upSentences = (d) => storms(d).filter((s) => s.up).slice(0, 2).map((s) => stormLabel(s) + " strengthened to Category " + s.up + ".");
const newStormSentences = (d) => storms(d).filter((s) => s.isNew).slice(0, 2).map((s) => stormLabel(s) + " was first tracked" + (d.window ? " in the last " + d.window + " hours" : d.final ? "" : " today") + ".");

export function skySentences(d) {
  const sk = d.sky || {}, out = [];
  if (sk.moon) out.push("The Moon is " + Math.round(sk.moon.lit * 100) + "% lit (" + sk.moon.phase.toLowerCase() + ").");
  for (const p of sk.phases || []) out.push(p.name + " at " + fmtTime(p.t) + ".");
  if (sk.season) out.push("The " + sk.season.name + " is at " + fmtTime(sk.season.t) + ".");
  for (const m of sk.meteors || []) if (m.st === "peak") out.push(m.name + " peak at " + fmtTime(m.peak) + ", up to " + m.zhr + " meteors an hour.");
  for (const e of sk.eclipses || []) if (e.when !== "next") out.push(e.type + " " + e.kind + " eclipse on " + fmtShort(e.t) + ", greatest at " + fmtTime(e.t) + ".");
  return out;
}
export function auroraSentence(d) {
  const a = d.aurora; if (!a) return "";
  if (a.g) return "Geomagnetic storm G" + a.g + " (" + G_WORD[a.g] + "), Kp " + a.kp + ".";
  return a.kp != null ? "Geomagnetic activity: Kp " + a.kp + "." : a.state ? "Aurora: " + a.state + "." : "";
}
export const extremesSentences = (d) => (d.extremes || []).slice(0, 2).map((x) => x.label + ": " + x.value + (x.place ? ", " + x.place : "") + ".");

/** every sentence of the day, most important first (the lede, the description and the bots take the first few) */
export function digestSentences(d) {
  const list = storms(d), listing = list.length && !(list.length <= 2 && list.every((s) => s.isNew || s.up));   // a storm already named by its own sentence is not listed again
  return [quakeSentence(d)].concat(upSentences(d), newStormSentences(d), listing || !list.length ? [stormSentence(d)] : [], auroraSentence(d) ? [auroraSentence(d)] : [], extremesSentences(d), skySentences(d)).filter(Boolean);
}
/** the short headline of the day for titles, the archive and the feed: "M6.4 Kushiro, Japan · 3 storms · Geminids peak" */
export function headline(d) {
  const t = topQuake(d), parts = [];
  if (t && t.m >= 5) parts.push("M" + magText(t.m) + " " + quakePlace(t.place).area);
  const n = storms(d).length; if (n) parts.push(plural(n, "storm"));
  if (d.aurora && d.aurora.g) parts.push("Aurora G" + d.aurora.g);
  const sk = d.sky || {}, peak = (sk.meteors || []).find((m) => m.st === "peak"), ecl = (sk.eclipses || []).find((e) => e.when !== "next");
  if (peak) parts.push(peak.name + " peak"); if (ecl) parts.push(ecl.type + " " + ecl.kind + " eclipse");
  if (!parts.length && t) parts.push("M" + magText(t.m) + " " + quakePlace(t.place).area);
  if (!parts.length && sk.moon) parts.push(sk.moon.phase);
  return fitText([parts.join(" · "), parts.slice(0, 2).join(" · "), parts[0] || "Earth"], 80);
}
/** the short tag of an archive tile: "M6.4 · 3 storms" */
export function tagOf(d) {
  const t = topQuake(d), n = storms(d).length;
  return [t && t.m >= 5 ? "M" + magText(t.m) : "", n ? plural(n, "storm") : ""].filter(Boolean).join(" · ") || (d.sky && d.sky.moon ? d.sky.moon.phase : "");
}
/** the summary kept in the index for the feed and the bots: the first sentences, at most 300 characters */
export function summaryOf(d) { let s = ""; for (const x of digestSentences(d)) { if ((s + " " + x).trim().length > 300) break; s = (s + " " + x).trim(); } return s; }

/* ======================================================================== THE DAY PAGE */
const sec = (id, title, count, body) => '<section class="td-sec" id="' + id + '"><h2>' + esc(title) + (count != null ? "<span>" + count + "</span>" : "") + "</h2>" + body + "</section>";
const table = (cols, rows, cls) => '<div class="td-wrap"><table class="td-t ' + (cls || "") + '"><thead><tr>' + cols.map(([t, c]) => "<th" + (c ? ' class="' + c + '"' : "") + ' scope="col">' + esc(t) + "</th>").join("") + "</tr></thead><tbody>" + rows.join("") + "</tbody></table></div>";
const kv = (rows) => '<div class="td-wrap"><table class="td-t td-kv"><tbody>' + rows.filter((r) => r && r[1]).map(([k, v, raw]) => '<tr><th scope="row">' + esc(k) + "</th><td>" + (raw ? v : esc(v)) + "</td></tr>").join("") + "</tbody></table></div>";
const link = (href, text, ext) => '<a href="' + esc(href) + '"' + (ext ? ' rel="noopener"' : "") + ">" + esc(text) + "</a>";

function mapHtml(d) {
  const pts = [], X = (lon) => Math.round((lon + 180) * 100) / 100, Y = (lat) => Math.round((90 - lat) * 100) / 100;
  const Q = (d.quakes && d.quakes.list) || [];
  for (const q of Q.slice().reverse()) {
    const href = q.slug ? quakePath(q) : q.u, r = Math.round((1.3 + Math.max(0, q.m - 4.5) * 1.15) * 10) / 10;
    pts.push('<a href="' + esc(href) + '"><circle class="' + (q.m >= 6 ? "q6" : "q5") + '" cx="' + X(q.lon) + '" cy="' + Y(q.lat) + '" r="' + r + '"><title>' + esc("M" + magText(q.m) + ", " + quakePlace(q.place).full) + "</title></circle></a>");
  }
  for (const s of storms(d)) {
    if (s.lat == null) continue;
    pts.push('<a href="' + esc(stormPath(s)) + '"><g class="st" transform="translate(' + X(s.lon) + " " + Y(s.lat) + ')"><circle r="3.2"/><path d="M-5.2 0h10.4M0 -5.2v10.4"/><title>' + esc(stormLabel(s)) + "</title></g></a>");
  }
  const desc = "Map of the earthquakes and storms of the day";
  return '<figure class="td-map"><img src="/img/today-land.svg" alt="" width="360" height="180" decoding="async"><svg viewBox="0 0 360 180" role="img" aria-label="' + desc + '" preserveAspectRatio="none">' + pts.join("") + "</svg></figure>";
}

function glanceHtml(d) {
  const Q = d.quakes || {}, tiles = [];
  tiles.push(tileHtml("#quakes", String(Q.n6 || 0), "M6+ quakes", "Earthquakes of magnitude 6 or more"));
  tiles.push(tileHtml("#quakes", String(Q.n5 || 0), "M5+ quakes", "Earthquakes of magnitude 5 or more"));
  tiles.push(tileHtml("#storms", String(storms(d).length), "Named storms", "Named tropical storms tracked"));
  if (d.sky && d.sky.moon) tiles.push(tileHtml("#sky", Math.round(d.sky.moon.lit * 100) + "%", "Moon lit", d.sky.moon.phase));
  if (d.aurora && d.aurora.kp != null) tiles.push(tileHtml("#aurora", "Kp " + d.aurora.kp, "Aurora", auroraSentence(d)));
  const hot = (d.extremes || [])[0]; if (hot) tiles.push(tileHtml("#extremes", hot.value, hot.label, hot.label + ": " + hot.value + (hot.place ? ", " + hot.place : "")));
  return '<div class="tiles td-glance">' + tiles.join("") + "</div>";
}

function quakesHtml(d) {
  const Q = d.quakes; if (!Q) return "";
  const rows = Q.list.map((q) => {
    const pl = quakePlace(q.place), href = q.slug ? quakePath(q) : q.u;
    return '<tr><td class="tm">' + (d.window ? fmtShort(q.t) + " " : "") + hhmm(q.t) + '</td><td class="mg"><a href="' + esc(href) + '"' + (q.slug ? "" : ' rel="noopener"') + ">M" + magText(q.m) + "</a></td><td>" + esc(pl.full) + '</td><td class="hide-s num">' + Math.round(q.d) + " km</td></tr>";
  });
  const counts = '<p class="td-line">' + ["M6+ " + (Q.n6 || 0), "M5+ " + (Q.n5 || 0), "M4.5+ " + (Q.n45 || 0)].join(" · ") + "</p>";
  return sec("quakes", "Earthquakes", Q.n45, counts + (rows.length ? table([["UTC", "tm"], ["Mag", "mg"], ["Place", ""], ["Depth", "hide-s num"]], rows, "td-quakes") : '<p class="none">No earthquake of magnitude 4.5 or more</p>'));
}

function stormsHtml(d) {
  const list = storms(d);
  if (!list.length) return sec("storms", "Storms", 0, '<p class="none">No named tropical storm tracked</p>');
  const rows = list.map((s) => '<tr><td><a href="' + esc(stormPath(s)) + '">' + esc(stormLabel(s)) + "</a>" + (s.active ? ' <span class="ev-tag">Active</span>' : "") + (s.isNew ? ' <span class="ev-tag">New</span>' : "") + (s.up ? ' <span class="ev-tag">Stronger</span>' : "") + "</td><td>" + esc(s.kt ? classOf(s.kt) : "--") + '</td><td class="num">' + (s.kt ? mph(s.kt) + " mph" : "--") + '</td><td class="hide-s">' + (s.lat == null ? "" : esc(latLon(s.lat, s.lon))) + "</td></tr>");
  return sec("storms", "Storms", list.length, table([["Storm", ""], ["Strength", ""], ["Winds", "num"], ["Position", "hide-s"]], rows, "td-storms"));
}

function skyHtml(d) {
  const sk = d.sky; if (!sk) return "";
  const rows = [];
  if (sk.moon) rows.push(["Moon", Math.round(sk.moon.lit * 100) + "% lit, " + sk.moon.phase.toLowerCase()]);
  for (const p of sk.phases || []) rows.push([p.name, fmtTime(p.t)]);
  if (sk.season) rows.push([sk.season.name, fmtTime(sk.season.t)]);
  for (const m of sk.meteors || []) {
    const href = "/meteor-showers/" + m.slug, label = m.st === "peak" ? "Peak " + fmtTime(m.peak) : m.st === "soon" ? "Peak " + fmtShort(m.peak) : "Active until " + fmtShortMD(m.end);
    rows.push([m.name, link(href, label) + " · up to " + m.zhr + " an hour", true]);
  }
  for (const e of sk.eclipses || []) {
    const href = "/" + e.kind + "-eclipses/" + e.id, name = e.type + " " + e.kind + " eclipse";
    rows.push([e.when === "next" ? "Next " + e.kind + " eclipse" : name, link(href, e.when === "next" ? name + ", " + fmtDate(e.t) : fmtShort(e.t) + ", greatest " + fmtTime(e.t)), true]);
  }
  for (const p of sk.next || []) rows.push(["Next " + p.name, fmtShort(p.t) + ", " + fmtTime(p.t)]);
  return sec("sky", "Sky", null, kv(rows));
}
const fmtShortMD = (md) => { const [m, dd] = String(md).split("-").map(Number); return ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"][m - 1] + " " + dd; };

function optionalHtml(d) {
  let out = "";
  if (d.aurora) out += sec("aurora", "Aurora", null, kv([["Kp index", d.aurora.kp != null ? String(d.aurora.kp) : ""], ["Geomagnetic storm", d.aurora.g ? "G" + d.aurora.g + " (" + G_WORD[d.aurora.g] + ")" : ""], ["Status", d.aurora.state || ""], ["Map", link(d.aurora.url || "/aurora", "Aurora forecast"), true]]));
  if (d.extremes && d.extremes.length) out += sec("extremes", "Extremes", null, kv(d.extremes.map((x) => [x.label, (x.url ? link(x.url, x.value) : esc(x.value)) + (x.place ? ", " + esc(x.place) : ""), true])));
  if (d.launches && d.launches.length) out += sec("launches", "Launches", null, kv(d.launches.map((x) => [fmtShort(x.t) + ", " + fmtTime(x.t), esc(x.name) + (x.by ? " · " + esc(x.by) : "") + (x.pad ? " · " + esc(x.pad) : ""), true])));
  return out;
}

/** the tiles of the event pages born on this day (an earthquake page, a storm page) */
function pagesHtml(d) {
  const tiles = [];
  for (const q of (d.quakes && d.quakes.list) || []) if (q.slug) tiles.push(tileHtml(quakePath(q), "M" + magText(q.m) + " " + quakePlace(q.place).area, (d.window ? fmtShort(q.t) + ", " : "") + hhmm(q.t) + " UTC", "M" + magText(q.m) + " earthquake, " + quakePlace(q.place).full));
  for (const s of storms(d)) if (s.isNew) tiles.push(tileHtml(stormPath(s), stormLabel(s), "New storm", stormLabel(s) + " (" + s.year + ")"));
  return tiles.length ? '<section class="td-sec" id="pages"><h2>Event pages<span>' + tiles.length + '</span></h2><div class="tiles">' + tiles.slice(0, 12).join("") + "</div></section>" : "";
}

const SOURCES = '<p class="td-src">Data: USGS, NOAA, NASA, IMO. <a href="/sources">Sources</a></p>';

/** the day's navigation: previous day, next day, latest, archive, feed (connected tabs in the page head) */
function navHtml(d, index) {
  const days = (index && index.days) || [], rolling = !!d.window, i = rolling ? -1 : days.findIndex((x) => x.d === d.date), latest = index && index.latest;   // days: the finished days, newest first
  const prev = rolling ? days[0] : i >= 0 ? days[i + 1] : null, next = i > 0 ? days[i - 1] : null, a =(href, text, cur, rel) => '<a href="' + esc(href) + '"' + (cur ? ' aria-current="page"' : "") + (rel ? ' rel="' + rel + '"' : "") + ">" + esc(text) + "</a>";
  return '<nav class="tabs" aria-label="Days">' + (prev ? a(dayPath(prev.d, latest), "← " + fmtShort(noon(prev.d)), false, "prev") : "") + a(TODAY_PATH, "Latest", rolling) +
    (next ? a(dayPath(next.d, latest), fmtShort(noon(next.d)) + " →", false, "next") : "") + a(TODAY_PATH + "/archive", "Archive") + a(FEED_TODAY, "Feed") + "</nav>";
}

/** a day page: the variables of the shell SHELLS.today (tokens PATH, TITLE, LEDE, SEOTITLE, DESC, LINKS, MENU, LD) */
export function dayPage(d, index) {
  const isLatest = !!d.window;   // the rolling last-24-hours page; a finished day is a dated page of its own
  const long = fmtLong(noon(d.date)), short = fmtDate(noon(d.date)), sent = digestSentences(d), head = headline(d);
  const title = isLatest ? "Today on Earth" : "Earth on " + long;
  const seoTitle = fitText(isLatest
    ? ["Today on Earth: " + long + " | Earthdar", "Today on Earth: " + short + " | Earthdar", "Today on Earth | Earthdar"]
    : ["Earth on " + short + ": " + head + " | Earthdar", "Earth on " + short + ": Quakes, Storms, Sky | Earthdar", "Earth on " + short + " | Earthdar"], 60);
  const description = fitText([
    (isLatest ? "Today on Earth, " : "Earth on ") + long + ": " + sent.slice(0, 3).join(" "), (isLatest ? "Today on Earth, " : "Earth on ") + long + ": " + sent.slice(0, 2).join(" "),
    (isLatest ? "Today on Earth, " : "Earth on ") + long + ": " + head + ".", "Earthquakes, storms and sky events of " + long + ".",
  ], 155);
  const lede = weekday(d.date) + ", " + long + " (UTC). " + sent.slice(0, 3).join(" ");
  const path = isLatest ? "today" : "today/" + d.date;
  const body = glanceHtml(d) + mapHtml(d) + quakesHtml(d) + stormsHtml(d) + skyHtml(d) + optionalHtml(d) + pagesHtml(d) +
    '<p class="td-line td-up">' + (d.final ? "Final" : "Updated " + fmtTime(d.updated)) + "</p>" + SOURCES;
  const urls = [].concat(((d.quakes && d.quakes.list) || []).filter((q) => q.slug).map((q) => quakePath(q)), storms(d).map((s) => stormPath(s)));
  const u = ORIGIN + "/" + path;
  const ld = [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: title + ", " + long, description, datePublished: d.pub || d.date + "T00:00:00Z", dateModified: d.updated || d.date + "T00:00:00Z", inLanguage: "en", isPartOf: { "@type": "WebSite", name: "Earthdar", url: ORIGIN + "/" },
      mainEntity: { "@type": "ItemList", itemListElement: urls.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: ORIGIN + p })) } },
    { "@type": "BreadcrumbList", "@id": u + "#crumbs", itemListElement: [["Earthdar", ORIGIN + "/"], ["Today on Earth", ORIGIN + TODAY_PATH]].concat(isLatest ? [] : [[long, u]]).map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) },
  ];
  return { PATH: path, TITLE: title, LEDE: lede, SEOTITLE: seoTitle, DESC: description, LINKS: navHtml(d, index), MENU: '<div class="td">' + body + "</div>", LD: ld };
}

/* ======================================================================== THE ARCHIVE */
/** /today/archive and /today/archive/<year>: a tile per day, by month */
export function archivePage(index, year) {
  const days = (index && index.days) || [], years = [...new Set(days.map((x) => Number(x.d.slice(0, 4))))].sort((a, b) => b - a);
  const y = year || years[0] || new Date().getUTCFullYear(), list = days.filter((x) => Number(x.d.slice(0, 4)) === y);
  const by = new Map();
  for (const x of list) { const m = Number(x.d.slice(5, 7)); if (!by.has(m)) by.set(m, []); by.get(m).push(x); }
  const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const menu = '<div class="td">' + ([...by].sort((a, b) => b[0] - a[0]).map(([m, xs]) => groupHtml(MONTH[m - 1] + " " + y, xs.map((x) => tileHtml(dayPath(x.d, index.latest), fmtShort(noon(x.d)), x.t || "", weekday(x.d) + ": " + x.h))).replace('class="group"', 'class="group td-month"')).join("\n") || '<p class="none">No days yet</p>') + "</div>";
  const tabs = '<nav class="tabs" aria-label="Years">' + years.map((yy) => '<a href="' + TODAY_PATH + "/archive" + (yy === years[0] ? "" : "/" + yy) + '"' + (yy === y ? ' aria-current="page"' : "") + ">" + yy + "</a>").join("") + '<a href="' + TODAY_PATH + '">Latest</a><a href="' + FEED_TODAY + '">Feed</a></nav>';
  const path = "today/archive" + (year && year !== years[0] ? "/" + year : "");
  const u = ORIGIN + "/" + path;
  return {
    PATH: path, TITLE: "Today on Earth Archive", LEDE: plural(list.length, "day") + " in " + y + ": earthquakes, storms and sky events, one page per day.",
    SEOTITLE: fitText(["Today on Earth Archive " + y + ": Every Day | Earthdar", "Today on Earth Archive " + y + " | Earthdar"], 60),
    DESC: fitText(["Every day of " + y + " on Earth: the earthquakes, named storms, Moon and sky events of each UTC day, " + list.length + " pages and an Atom feed.", "Every day of " + y + " on Earth: earthquakes, storms and sky events, one page per day."], 155),
    LINKS: tabs, MENU: menu,
    LD: [{ "@type": "CollectionPage", "@id": u + "#page", url: u, name: "Today on Earth archive " + y, isPartOf: { "@type": "WebSite", name: "Earthdar", url: ORIGIN + "/" }, mainEntity: { "@type": "ItemList", itemListElement: list.slice(0, 400).map((x, i) => ({ "@type": "ListItem", position: i + 1, url: ORIGIN + "/today/" + x.d })) } },
      { "@type": "BreadcrumbList", "@id": u + "#crumbs", itemListElement: [["Earthdar", ORIGIN + "/"], ["Today on Earth", ORIGIN + TODAY_PATH], ["Archive", u]].map(([name, item], i) => ({ "@type": "ListItem", position: i + 1, name, item })) }],
  };
}

/* ======================================================================== ATOM FEEDS */
const xml = (s) => esc(String(s == null ? "" : s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, ""));
const iso = (t) => new Date(t).toISOString().slice(0, 19) + "Z";
function atom({ path, title, subtitle, alt, entries }) {
  const updated = entries.length ? entries.map((e) => e.updated).sort().pop() : iso(0);
  return '<?xml version="1.0" encoding="utf-8"?>\n<feed xmlns="http://www.w3.org/2005/Atom" xml:lang="en">\n' +
    "  <title>" + xml(title) + "</title>\n  <subtitle>" + xml(subtitle) + "</subtitle>\n  <id>" + ORIGIN + path + "</id>\n" +
    '  <link rel="self" type="application/atom+xml" href="' + ORIGIN + path + '"/>\n  <link rel="alternate" type="text/html" href="' + ORIGIN + alt + '"/>\n' +
    "  <updated>" + updated + "</updated>\n  <author><name>Earthdar</name><uri>" + ORIGIN + "/</uri></author>\n  <generator>Earthdar</generator>\n  <icon>" + ORIGIN + "/icons/icon-192.png</icon>\n" +
    entries.map((e) => "  <entry>\n    <title>" + xml(e.title) + "</title>\n    <id>" + xml(e.id) + '</id>\n    <link rel="alternate" type="text/html" href="' + xml(e.link) + '"/>\n    <published>' + e.published + "</published>\n    <updated>" + e.updated +
      "</updated>\n    <summary>" + xml(e.summary) + "</summary>" + (e.category ? '\n    <category term="' + xml(e.category) + '"/>' : "") + "\n  </entry>").join("\n") + "\n</feed>\n";
}

/** /feeds/today.xml: one entry per finished UTC day, newest first (index.days with f = 1), 30 days */
export function todayFeed(index) {
  const days = ((index && index.days) || []).filter((x) => x.f).slice(0, 30);
  return atom({ path: FEED_TODAY, title: "Today on Earth", subtitle: "A daily digest: earthquakes, storms and sky events, from Earthdar", alt: TODAY_PATH + "/archive",
    entries: days.map((x) => { const t = iso(Date.parse(noon(x.d)) + 12 * 3600e3); return { id: ORIGIN + "/today/" + x.d, title: "Today on Earth: " + fmtLong(noon(x.d)), link: ORIGIN + "/today/" + x.d, published: t, updated: t, summary: x.s || x.h } ; }) });
}

/** /feeds/events.xml: the newest earthquake and storm pages (the two indexes of the event pages), 40 entries */
export function eventsFeed(storms, quakes) {
  const items = [];
  for (const q of quakes) items.push({ t: q.time, id: ORIGIN + "/earthquakes/" + q.slug, title: "M" + magText(q.mag) + " earthquake, " + quakePlace(q.place).area, link: ORIGIN + "/earthquakes/" + q.slug, category: "Earthquake",
    summary: "Magnitude " + magText(q.mag) + " earthquake " + whereText(quakePlace(q.place).full) + " on " + fmtLong(q.time) + " at " + fmtTime(q.time) + ", " + Math.round(q.depth) + " km deep." });
  for (const s of storms) {
    const name = stormTerm(s) + " " + s.name, st = Date.parse(s.start);
    items.push({ t: st, id: ORIGIN + stormPath(s), title: name + " (" + s.year + ")", link: ORIGIN + stormPath(s), category: "Storm",
      summary: name + " was first tracked on " + fmtLong(s.start) + (s.peakKt ? "; peak winds so far " + mph(s.peakKt) + " mph (" + classOf(s.peakKt) + ")" : "") + "." });
  }
  const list = items.filter((x) => Number.isFinite(x.t)).sort((a, b) => b.t - a.t).slice(0, 40);
  return atom({ path: FEED_EVENTS, title: "Earthdar event pages", subtitle: "New earthquake and storm pages, from Earthdar", alt: "/earthquakes/significant",
    entries: list.map((x) => ({ id: x.id, title: x.title, link: x.link, published: iso(x.t), updated: iso(x.t), summary: x.summary, category: x.category })) });
}

/** /sitemap-today.xml: /today, the archive and every finished day */
export function todaySitemap(index) {
  const days = (index && index.days) || [], items = [[ORIGIN + TODAY_PATH, (index.updated || "").slice(0, 10) || days[0].d, "0.7"], [ORIGIN + "/today/archive", (index.updated || "").slice(0, 10) || days[0].d, "0.5"]];
  for (const y of new Set(days.map((x) => x.d.slice(0, 4)))) if (y !== days[0].d.slice(0, 4)) items.push([ORIGIN + "/today/archive/" + y, y + "-12-31", "0.4"]);
  for (const x of days) if (x.f) items.push([ORIGIN + "/today/" + x.d, x.d, "0.4"]);
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' + items.map(([u, m, p]) => "  <url><loc>" + esc(u) + "</loc><lastmod>" + m + "</lastmod><priority>" + p + "</priority></url>").join("\n") + "\n</urlset>\n";
}

void linksHtml;
