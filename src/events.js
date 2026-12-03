// EVENT PAGES, the shared half: what a page about one event says and how its map opens. Pure functions, no I/O, used by
//   build-pages.mjs     the static event pages (meteor showers, eclipses) and the page shells of the Worker-served ones
//   src/events-route.js the Worker-served pages: /hurricanes/<year>/<name>, /hurricanes/<year>, /earthquakes/<date-mag-place>,
//                       /earthquakes/significant and /sitemap-events.xml (their data: R2 events/*, written by pipeline/events/build-events.mjs)
// Rules: facts only (the data shows them), short, places spelled out, American English, times in UTC. Nothing here is drawn on the map:
// the text sits below it (the .below area), the map opens the right product on the right place and time.

export const ORIGIN = "https://earthdar.com";
export const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
export const slugify = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
/** the longest of the candidates that fits n characters (the last one is cut when none fits) */
export const fitText = (list, n) => list.find((t) => t.length <= n) || list[list.length - 1].slice(0, n - 1).replace(/\s+\S*$/, "") + "…";

const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const D = (iso) => new Date(iso);
export const fmtDate = (iso) => { const d = D(iso); return MON[d.getUTCMonth()] + " " + d.getUTCDate() + ", " + d.getUTCFullYear(); };
export const fmtLong = (iso) => { const d = D(iso); return MONTH[d.getUTCMonth()] + " " + d.getUTCDate() + ", " + d.getUTCFullYear(); };
export const fmtShort = (iso) => { const d = D(iso); return MON[d.getUTCMonth()] + " " + d.getUTCDate(); };
export const fmtTime = (iso) => { const d = D(iso); return String(d.getUTCHours()).padStart(2, "0") + ":" + String(d.getUTCMinutes()).padStart(2, "0") + " UTC"; };
export const fmtWhen = (iso) => fmtDate(iso) + ", " + fmtTime(iso);
export const monthName = (i) => MONTH[i];
const deg = (v, p, n) => Math.abs(v).toFixed(1) + "° " + (v >= 0 ? p : n);
export const latLon = (lat, lon) => deg(lat, "N", "S") + ", " + deg(lon, "E", "W");
const num = (n) => Number(n).toLocaleString("en-US");

/* ---------- HTML pieces of the area below the map (classes of public/css/earthdar.css) ---------- */
/** the facts block: heading (with an optional green tag such as Active), a table of rows and one or two short sentences */
export function factsHtml({ heading, tag, rows, text }) {
  return '<section class="part ev" id="facts"><h2>' + esc(heading) + (tag ? ' <span class="ev-tag">' + esc(tag) + "</span>" : "") + "</h2>" +
    '<table class="fc facts"><tbody>' + rows.filter((r) => r && r[1] != null && r[1] !== "").map(([k, v, raw]) => '<tr><th scope="row">' + esc(k) + "</th><td>" + (raw ? v : esc(v)) + "</td></tr>").join("") + "</tbody></table>" +
    (text ? '<p class="ev-text">' + esc(text) + "</p>" : "") + "</section>";
}
/** a compact strip of links (connected tabs); current = the href shown as active */
export const linksHtml = (links, label, current) => '<section class="part ev-links"><nav class="tabs" aria-label="' + esc(label || "More") + '">' +
  links.map(([href, text]) => '<a href="' + esc(href) + '"' + (href === current ? ' aria-current="page"' : "") + ">" + esc(text) + "</a>").join("") + "</nav></section>";
export const tileHtml = (href, name, tag, title) => '<a class="tile" href="' + esc(href) + '"' + (title ? ' title="' + esc(title) + '"' : "") + '><span class="tag">' + esc(tag || "") + '</span><span class="name">' + esc(name) + "</span></a>";
export const tilesSection = (id, title, tiles) => (tiles.length ? '<section class="part" id="' + esc(id) + '"><h2>' + esc(title) + '</h2><div class="tiles">' + tiles.join("") + "</div></section>" : "");
/** a hub page's groups (the category template's .maps-list) */
export const groupHtml = (title, tiles) => '<section class="group"><h2>' + esc(title) + "<span>" + tiles.length + '</span></h2><div class="tiles">' + tiles.join("") + "</div></section>";

/** a map view that shows every point: { center: [lng, lat], zoom } (zoom for a ~730 px high map, like the catalog) */
export function fitView(pts, minZoom = 1.9, maxZoom = 6) {
  if (!pts.length) return { center: [0, 20], zoom: minZoom };
  let lons = pts.map((p) => p[0]);
  if (Math.max(...lons) - Math.min(...lons) > 180) lons = lons.map((x) => (x < 0 ? x + 360 : x));   // over the date line
  const lats = pts.map((p) => p[1]), w = Math.min(...lons), e = Math.max(...lons), s = Math.min(...lats), n = Math.max(...lats);
  let cx = (w + e) / 2; if (cx > 180) cx -= 360;
  const span = Math.max(e - w, (n - s) * 1.6, 3);
  const zoom = Math.max(minZoom, Math.min(maxZoom, Math.log2(360 / span) - 0.2));
  return { center: [Math.round(cx * 100) / 100, Math.round(((s + n) / 2) * 100) / 100], zoom: Math.round(zoom * 10) / 10 };
}

/* ---------- filling a page shell (build-pages.mjs renders each Worker-served page kind once with @@TOKEN@@ placeholders) ---------- */
// In the JSON scripts (<script type="application/json"> and JSON-LD) a quoted "@@KEY@@" whose key is in `raw` becomes raw JSON, any other token the
// JSON-escaped text; everywhere else a token becomes HTML-escaped text, or raw HTML when its key is in `rawHtml`.
const jsonText = (v) => JSON.stringify(String(v == null ? "" : v)).slice(1, -1).replace(/</g, "\\u003c");
const clean = (v) => (typeof v === "string" ? v.replace(/@@/g, "@") : v);
export function fillShell(shell, vars, raw = [], rawHtml = []) {
  const get = (k) => { if (!(k in vars)) throw new Error("shell token without a value: " + k); return clean(vars[k]); };
  return shell
    .replace(/(<script type="application\/(?:ld\+)?json"[^>]*>)([\s\S]*?)(<\/script>)/g, (m, a, body, c) =>
      a + body.replace(/"@@(\w+)@@"/g, (t, k) => (raw.includes(k) ? JSON.stringify(get(k)).replace(/</g, "\\u003c") : '"' + jsonText(get(k)) + '"')).replace(/@@(\w+)@@/g, (t, k) => jsonText(get(k))) + c)
    .replace(/@@(\w+)@@/g, (t, k) => (rawHtml.includes(k) ? get(k) : esc(get(k))));
}

/* ======================================================================== TROPICAL STORMS */
export const BASIN = { NA: "North Atlantic", EP: "East Pacific", CP: "Central Pacific", WP: "West Pacific", NI: "North Indian Ocean", SI: "South Indian Ocean", SP: "South Pacific", SA: "South Atlantic" };
const SS = [[137, 5], [113, 4], [96, 3], [83, 2], [64, 1]];
/** Saffir-Simpson category from 1-minute winds in knots (0 = below hurricane strength) */
export const catOf = (kt) => (SS.find((s) => kt >= s[0]) || [0, 0])[1];
/** the word for the storm at its peak: Hurricane, Typhoon, Super Typhoon, Cyclone, Tropical Storm */
export function stormTerm(st) {
  const kt = st.peakKt || 0, b = st.basin;
  if (b === "NI" || b === "SI" || b === "SP" || b === "SA") return "Cyclone";
  if (b === "WP") return kt >= 130 ? "Super Typhoon" : kt >= 64 ? "Typhoon" : "Tropical Storm";
  return kt >= 64 ? "Hurricane" : "Tropical Storm";
}
export const stormName = (st) => stormTerm(st) + " " + st.name;
export const stormPath = (st) => "/hurricanes/" + st.year + "/" + st.slug;
const kts = (kt) => kt + " kt (" + Math.round(kt * 1.15078) + " mph, " + Math.round(kt * 1.852) + " km/h)";
export const classOf = (kt) => (kt >= 64 ? "Category " + catOf(kt) : kt >= 34 ? "Tropical storm" : "Tropical depression");
const SRC = { NHC: ["National Hurricane Center (NOAA)", "https://www.nhc.noaa.gov/"], IBTRACS: ["NOAA IBTrACS", "https://www.ncei.noaa.gov/products/international-best-track-archive"], JTWC: ["Joint Typhoon Warning Center", "https://www.metoc.navy.mil/jtwc/jtwc.html"] };

/** everything a storm page needs; st = one R2 file events/storms/<year>/<slug>.json */
export function stormPage(st, siblings) {
  const name = stormName(st), y = st.year, basin = BASIN[st.basin] || st.basin, cls = classOf(st.peakKt);
  const title = name + " (" + y + ")";
  const seoTitle = fitText(st.active
    ? [name + " Tracker: Live Track Map | Earthdar", name + " Tracker | Earthdar", name + " | Earthdar"]
    : [name + " " + y + ": Track Map and Category | Earthdar", name + " " + y + ": Track Map | Earthdar", name + " " + y + " | Earthdar"], 60);
  const peak = st.peakKt ? Math.round(st.peakKt * 1.15078) + " mph" + (st.peakKt >= 64 ? ", " + cls : "") : "";
  const description = fitText([
    name + " (" + y + ") " + (st.active ? "live track" : "track map") + ": formed " + fmtShort(st.start) + " in the " + basin + (peak ? ", peak winds " + peak : "") + ". Full track, dates and strength.",
    name + " (" + y + ") " + (st.active ? "live track" : "track map") + ": formed " + fmtShort(st.start) + " in the " + basin + (peak ? ", peak winds " + peak : "") + ".",
    name + " (" + y + ") track map, " + basin + ".",
  ], 155);
  const days = Math.max(1, Math.round((Date.parse(st.end) - Date.parse(st.start)) / 864e5));
  const src = (st.src || []).map((k) => SRC[k]).filter(Boolean);
  const rows = [
    ["Status", st.active ? "Active" : "Ended"],
    ["Basin", basin],
    ["Peak winds", st.peakKt ? kts(st.peakKt) : "--"],
    ["Strength", cls],
    ["Lowest pressure", st.minPres ? st.minPres + " mb" : ""],
    ["First tracked", fmtWhen(st.start)],
    [st.active ? "Latest position" : "Last tracked", fmtWhen(st.end) + (st.last ? " · " + latLon(st.last[1], st.last[0]) : "")],
    ["Duration", days + (days === 1 ? " day" : " days")],
    ["Track data", src.map(([n, u]) => '<a href="' + esc(u) + '" rel="noopener">' + esc(n) + "</a>").join(", "), true],
  ];
  const text = st.name + " formed in the " + basin + " on " + fmtLong(st.start) + (st.peakKt ? " and peaked at " + Math.round(st.peakKt * 1.15078) + " mph" + (st.peakKt >= 64 ? " (" + cls + ")" : "") : "") + "." +
    (st.active ? " The map shows its track so far and the live storm feed." : " The map shows its full track.");
  const pts = st.track.map((p) => [p[0], p[1]]);
  const view = st.active && st.last ? Object.assign(fitView(pts.slice(-12), 2.6, 5), {}) : fitView(pts, 2, 5.5);
  const sib = (siblings || []).filter((x) => x.slug !== st.slug).slice(0, 12).map((x) => tileHtml(stormPath(x), x.name, x.active ? "Active" : classShort(x.peakKt), stormName(x) + " (" + x.year + ")"));
  const below = factsHtml({ heading: name, tag: st.active ? "Active" : "", rows, text }) +
    linksHtml([["/hurricanes/" + y, "All " + y + " storms"], ["/hurricanes", "Live tracker"]], "Storms") +
    tilesSection("storms", "Other " + y + " storms", sib);
  return {
    PATH: stormPath(st).slice(1), TITLE: title, SEOTITLE: seoTitle, DESC: description, YEAR: String(y),
    VIEW: view,
    PARAMS: { storms: { event: { id: st.id, name: st.name, active: !!st.active, track: st.track.map((p) => [p[0], p[1], p[2], p[4]]) } } },
    ABOUT: { "@type": "Thing", name: title, description: text },
    LD: null, BELOW: below,
  };
}
export const classShort = (kt) => (kt >= 64 ? "Cat " + catOf(kt) : kt >= 34 ? "TS" : "TD");

/** /hurricanes/<year>: every named storm of the year, by basin */
export function stormHub(year, list, years) {
  const by = {};
  for (const st of list) (by[st.basin] = by[st.basin] || []).push(st);
  const order = ["NA", "EP", "CP", "WP", "NI", "SI", "SP", "SA"].filter((b) => by[b]);
  const n = list.length, active = list.filter((x) => x.active).length;
  const menu = order.map((b) => groupHtml(BASIN[b], by[b].sort((a, z) => Date.parse(a.start) - Date.parse(z.start)).map((st) => tileHtml(stormPath(st), st.name, st.active ? "Active" : classShort(st.peakKt) + " · " + fmtShort(st.start), stormName(st) + " (" + st.year + ")")))).join("\n");
  const strongest = list.slice().sort((a, z) => z.peakKt - a.peakKt)[0];
  return {
    PATH: "hurricanes/" + year, TITLE: year + " Hurricanes, Typhoons and Cyclones",
    SEOTITLE: fitText([year + " Hurricanes, Typhoons and Cyclones: Tracks | Earthdar", year + " Hurricane Season: All Storm Tracks | Earthdar"], 60),
    DESC: fitText([n + " named storms of " + year + " in every ocean basin" + (active ? ", " + active + " active now" : "") + (strongest ? ", the strongest " + stormName(strongest) + " at " + Math.round(strongest.peakKt * 1.15078) + " mph" : "") + ". Track map for each.",
      n + " named storms of " + year + " in every ocean basin, with a track map for each."], 155),
    LINKS: '      <nav class="tabs" aria-label="Years">' + years.map((x) => '<a href="/hurricanes/' + x + '"' + (x === year ? ' aria-current="page"' : "") + ">" + x + "</a>").join("") + '<a href="/hurricanes">Live</a></nav>',
    MENU: menu || '<p class="none">No named storms listed yet</p>',
    LD: { "@type": "ItemList", itemListElement: list.map((st, i) => ({ "@type": "ListItem", position: i + 1, url: ORIGIN + stormPath(st), name: stormName(st) + " (" + st.year + ")" })) },
    CRUMB: "Hurricanes", CRUMBPATH: "hurricanes",
  };
}

/* ======================================================================== EARTHQUAKES */
const STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas", KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico", NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia", WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico", MX: "Mexico" };
const DIRS = { N: "north", S: "south", E: "east", W: "west", NE: "northeast", NW: "northwest", SE: "southeast", SW: "southwest", NNE: "north-northeast", ENE: "east-northeast", ESE: "east-southeast", SSE: "south-southeast", SSW: "south-southwest", WSW: "west-southwest", WNW: "west-northwest", NNW: "north-northwest" };
/** USGS "45 km SE of Kushiro, Japan" -> { full: "45 km southeast of Kushiro, Japan", area: "Kushiro, Japan" }; state and country codes spelled out */
export function quakePlace(place) {
  let p = String(place || "").trim().replace(/\bB\.C\., MX$/, "Baja California, Mexico").replace(/, ([A-Z]{2})$/, (m, c) => (STATES[c] ? ", " + STATES[c] : m));
  if (!p) p = "Unknown place";
  const m = /^(\d+(?:\.\d+)?) km ([NSEW]{1,3}) of (.+)$/.exec(p);
  const area = m ? m[3] : p.replace(/^(off the (?:east |west |north |south )?coast of|near the (?:east |west |north |south )?coast of|south of|north of|east of|west of|central|northern|southern|eastern|western)\s+/i, "");
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  return { full: cap(m ? m[1] + " km " + (DIRS[m[2]] || m[2]) + " of " + m[3] : p), area: cap(area) };
}
export const magText = (m) => (Math.round(Number(m) * 10) / 10).toFixed(1);
/** the address of a quake page: 2026-11-30-m6-4-kushiro-japan */
export const quakeSlug = (q) => new Date(q.time).toISOString().slice(0, 10) + "-m" + magText(q.mag).replace(".", "-") + "-" + slugify(quakePlace(q.place).area).slice(0, 60).replace(/-+$/, "");
export const quakePath = (q) => "/earthquakes/" + q.slug;
const PAGER = { green: "Green", yellow: "Yellow", orange: "Orange", red: "Red" };

/** everything a quake page needs; q = one R2 file events/quakes/e/<slug>.json */
export function quakePage(q, nearby) {
  const pl = quakePlace(q.place), M = magText(q.mag), day = fmtDate(q.time);
  const title = "M" + M + " Earthquake, " + pl.area;
  const seoTitle = fitText(["M" + M + " Earthquake: " + pl.area + ", " + day + " | Earthdar", "M" + M + " Earthquake: " + pl.area + " | Earthdar", "M" + M + " Earthquake, " + day + " | Earthdar"], 60);
  const deep = Math.round(q.depth);
  const description = fitText([
    "Magnitude " + M + " earthquake " + pl.full + " on " + day + " at " + fmtTime(q.time) + ", " + deep + " km deep. Map of the epicenter and the quakes around it.",
    "Magnitude " + M + " earthquake " + pl.full + " on " + day + ", " + deep + " km deep. Map of the epicenter.",
    "Magnitude " + M + " earthquake on " + day + ": map of the epicenter.",
  ], 155);
  const rows = [
    ["Magnitude", M + (q.magType ? " (" + q.magType + ")" : "")],
    ["Time", fmtWhen(q.time)],
    ["Location", pl.full],
    ["Epicenter", latLon(q.lat, q.lon)],
    ["Depth", deep + " km (" + Math.round(q.depth * 0.621371) + " mi)"],
    // USGS sets "tsunami" for large quakes in oceanic regions; it does not say whether a tsunami happened, so the row only points to the warning centers
    ["Tsunami information", q.tsunami ? '<a href="https://www.tsunami.gov/" rel="noopener">tsunami.gov</a>' : "", true],
    ["USGS alert level", PAGER[q.alert] || ""],
    ["Strongest shaking", q.mmi ? "Intensity " + roman(q.mmi) + " (modeled)" : ""],
    ["Felt reports", q.felt ? num(q.felt) : ""],
    ["Source", '<a href="' + esc(q.url) + '" rel="noopener">USGS event page</a>', true],
  ];
  const text = "A magnitude " + M + " earthquake struck " + pl.full[0].toLowerCase() + pl.full.slice(1) + " on " + fmtLong(q.time) + " at " + fmtTime(q.time) + ", at a depth of " + deep + " km. The map opens on the epicenter with the latest quakes around it.";
  const sib = (nearby || []).filter((x) => x.slug !== q.slug).slice(0, 12).map((x) => tileHtml(quakePath(x), "M" + magText(x.mag) + " " + quakePlace(x.place).area, fmtDate(x.time), "M" + magText(x.mag) + " earthquake, " + quakePlace(x.place).full));
  const below = factsHtml({ heading: title, rows, text }) + linksHtml([["/earthquakes/significant", "Significant earthquakes"], ["/earthquakes", "Live map"]], "Earthquakes") + tilesSection("quakes", "Other significant earthquakes", sib);
  return {
    PATH: quakePath(q).slice(1), TITLE: title, SEOTITLE: seoTitle, DESC: description,
    VIEW: { center: [q.lon, q.lat], zoom: 5 },
    PARAMS: { quakes: { source: "usgs", event: { id: q.id, lon: q.lon, lat: q.lat, mag: q.mag, depth: q.depth, time: q.time, place: pl.full } } },
    ABOUT: { "@type": "Place", name: pl.full, geo: { "@type": "GeoCoordinates", latitude: q.lat, longitude: q.lon } },
    LD: null, BELOW: below,
  };
}
const roman = (n) => ["", "I", "II", "III", "IV", "V", "VI", "VII", "VIII", "IX", "X", "XI", "XII"][Math.max(1, Math.min(12, Math.round(n)))];

/** /earthquakes/significant: every listed quake, newest first, by month */
export function quakeHub(list) {
  const by = new Map();
  for (const q of list.slice().sort((a, b) => b.time - a.time)) { const d = new Date(q.time), k = MONTH[d.getUTCMonth()] + " " + d.getUTCFullYear(); if (!by.has(k)) by.set(k, []); by.get(k).push(q); }
  const menu = [...by].map(([k, qs]) => groupHtml(k, qs.map((q) => tileHtml(quakePath(q), "M" + magText(q.mag) + " " + quakePlace(q.place).area, fmtShort(q.time), "M" + magText(q.mag) + " earthquake, " + quakePlace(q.place).full)))).join("\n");
  const big = list.slice().sort((a, b) => b.mag - a.mag)[0];
  return {
    PATH: "earthquakes/significant", TITLE: "Significant Earthquakes",
    SEOTITLE: "Significant Earthquakes: M6+ List with Maps | Earthdar",
    DESC: fitText(["Every magnitude 6 and larger earthquake, and every quake USGS lists as significant, since 2024: " + list.length + " quakes" + (big ? ", the largest M" + magText(big.mag) + " " + quakePlace(big.place).area : "") + ".",
      "Every magnitude 6 and larger earthquake, and every quake USGS lists as significant, since 2024, each with a map."], 155),
    LINKS: '      <nav class="tabs" aria-label="Earthquakes"><a href="/earthquakes">Live map</a><a href="/earthquakes/significant" aria-current="page">Significant</a></nav>',
    MENU: menu || '<p class="none">No earthquakes listed yet</p>',
    LD: { "@type": "ItemList", itemListElement: list.slice().sort((a, b) => b.time - a.time).slice(0, 500).map((q, i) => ({ "@type": "ListItem", position: i + 1, url: ORIGIN + quakePath(q), name: "M" + magText(q.mag) + " earthquake, " + quakePlace(q.place).full })) },
    CRUMB: "Earthquakes", CRUMBPATH: "earthquakes",
  };
}

/* ---------- the Worker's sitemap of storm and quake pages ---------- */
export function eventsSitemap(storms, quakes) {
  const day = (t) => new Date(t).toISOString().slice(0, 10);
  const items = [];
  const years = [...new Set(storms.map((s) => s.year))].sort();
  for (const y of years) items.push([ORIGIN + "/hurricanes/" + y, day(Math.max(...storms.filter((s) => s.year === y).map((s) => Date.parse(s.updated || s.end)))), "0.6"]);
  for (const s of storms) items.push([ORIGIN + stormPath(s), day(Date.parse(s.updated || s.end)), s.active ? "0.8" : "0.5"]);
  if (quakes.length) items.push([ORIGIN + "/earthquakes/significant", day(Math.max(...quakes.map((q) => q.updated || q.time))), "0.6"]);
  for (const q of quakes) items.push([ORIGIN + quakePath(q), day(q.updated || q.time), "0.5"]);
  return '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    items.map(([u, m, p]) => "  <url><loc>" + esc(u) + "</loc><lastmod>" + m + "</lastmod><priority>" + p + "</priority></url>").join("\n") + "\n</urlset>\n";
}
