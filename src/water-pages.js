// "Is <city> tap water safe?" pages: /tap-water/<city>-<st> for the 1,000 biggest US places (src/water-cities.js) and their hub /tap-water/cities.
// Built by build-pages.mjs (waterPages(helpers)). The records come from src/generated/water-cities.json, which the data job (pipeline/water/build-water.mjs, .github/workflows/water.yml)
// writes from EPA's SDWIS, UCMR 5 and service area data. Every fact is STATIC in the HTML (a crawler sees it with no script); the pages have no map of their own, they link to the
// maps (/tap-water and /pfas-map) so that a page stays small.
// WORDING RULE (Joe's brief): the pages never say water is "safe" or "unsafe" themselves. They show what the official records say, with dates, and link to the utility's own report.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { WATER_CITIES } from "./water-cities.js";
import { violationLabel, pfasLabel, monthYear, longDate, commas, SOURCE_TEXT, VIOL_TYPE, PFAS_LIMITS, PFAS_NAMES, PFAS_KEPT, pfasClass } from "./water-lib.js";
import { fitText, esc } from "./events.js";

const FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), "generated/water-cities.json");
export const WATER = fs.existsSync(FILE) ? JSON.parse(fs.readFileSync(FILE, "utf8")) : null;

const OWNER = { L: "Local government", P: "Private", M: "Public or private", S: "State government", F: "Federal government", N: "Native American" };
const phone = (d) => (d && d.length === 10 ? "(" + d.slice(0, 3) + ") " + d.slice(3, 6) + "-" + d.slice(6) : "");
const ACRONYMS = new Set("CFPUA MUD WCID WSC PUD PWD PWSD MHP MHC LLC LP HOA SUD DWSD UD WA WD WWTP WTP RV JV USA DWS SWS FWSD MWD MUA PUA PUC DPW DWP LADWP PWS WSD CWS CCWD".split(" "));
const title1 = (s) => String(s).replace(/[A-Za-z][A-Za-z.']*/g, (w, i, all) => {
  const t = w.charAt(0).toUpperCase() + w.slice(1).toLowerCase();
  if (i > 0 && /^(Of|And|The|At|For|In|On)$/.test(t)) return t.toLowerCase();
  if (ACRONYMS.has(w) || /^[IVX]+$/.test(w) || (w.length <= 2 && w === w.toUpperCase())) return w;
  return t;
});
/** the system name as it is in the records, in readable case: "CITY OF HOUSTON" to "City of Houston" */
export const sysName = (n) => title1(String(n).trim().replace(/^(.+?),?\s+(CITY|TOWN|VILLAGE|BOROUGH|TOWNSHIP) OF$/i, "$2 OF $1"));   // "FLINT, CITY OF" reads "City of Flint"
const ppt = (v) => (Number.isInteger(v) ? v.toFixed(1) : String(v)) + " ppt";

export const cityPath = (c) => "/tap-water/" + c.slug;
const where = (c) => c.name + ", " + c.st;
/** the cities that have a page: the ones the data job found a water system for */
export const PLACES = WATER ? WATER_CITIES.filter((c) => WATER.cities[c.slug]) : [];

const dateLine = () => "Data from EPA, updated " + longDate(WATER.sdwisAsOf) + ". PFAS tests are from EPA's UCMR 5 (samples taken in 2023 to 2025, results released " + monthYear(WATER.ucmrAsOf) + ").";
const since = () => monthYear(WATER.since);

function sysBlock(id, how, h) {
  const s = WATER.systems[id], name = sysName(s.n), pf = s.pf;
  const links = '<p class="wt-links"><a href="https://www.epa.gov/ccr" rel="noopener">Find ' + esc(name) + "'s Consumer Confidence Report (EPA)</a> · " +
    '<a href="https://echo.epa.gov/detailed-facility-report?fid=' + esc(id) + '&amp;sys=SDW" rel="noopener">EPA record for ' + esc(id) + "</a>" +
    (s.ph ? " · Utility phone: " + esc(phone(s.ph)) : "") + "</p>";
  const vl = violationLabel(s.v.length ? s.v.map((x) => ({ ...x })) : [], since());
  const rows = [
    ["People served", commas(s.pop)],
    ["Water source", SOURCE_TEXT[s.src] || "Not listed"],
    ["Run by", OWNER[s.own] || "Not listed"],
    ["Health-based violations", vl],
    ["PFAS tests", pfasLabel(pf)],
  ];
  const facts = '<table class="fc facts wt-facts"><tbody>' + rows.map(([k, v], i) => '<tr><th scope="row">' + esc(k) + "</th><td" + (i === 3 ? ' class="wt-v' + (s.v.length ? " has" : "") + '"' : i === 4 ? ' class="wt-p' + pfasClass(pf) + '"' : "") + ">" + esc(v) + "</td></tr>").join("") + "</tbody></table>";
  const viol = s.v.length
    ? '<h3>Health-based violations since ' + esc(since()) + '</h3><table class="fc wt-viol"><thead><tr><th scope="col">Contaminant</th><th scope="col">Kind</th><th scope="col">Times</th><th scope="col">From</th><th scope="col">Until</th></tr></thead><tbody>' +
      s.v.map((x) => "<tr><th scope=\"row\">" + esc(x.c) + "</th><td>" + esc(VIOL_TYPE[x.t] || x.t || "Other") + "</td><td>" + x.n + "</td><td>" + esc(monthYear(x.from)) + "</td><td>" + (x.open ? "Not resolved in the record" : esc(monthYear(x.to) || monthYear(x.from))) + "</td></tr>").join("") +
      "</tbody></table>" + (s.vn > s.v.reduce((a, x) => a + x.n, 0) ? "" : "")
    : "";
  const pfRows = pf ? pf.over.map((o) => ({ c: o.c, v: o.v, d: o.d, o: true })).concat(pf.det.map((o) => ({ c: o.c, v: o.v, d: o.d, o: false }))) : [];
  const pfas = pfRows.length
    ? '<h3>PFAS found in ' + esc(pf.y0 + (pf.y1 !== pf.y0 ? " to " + pf.y1 : "")) + ' tests</h3><table class="fc wt-pfas"><thead><tr><th scope="col">Compound</th><th scope="col">Highest result</th><th scope="col">Date</th><th scope="col">EPA 2024 limit</th></tr></thead><tbody>' +
      pfRows.map((r) => "<tr" + (r.o ? ' class="over"' : "") + "><th scope=\"row\">" + esc(PFAS_NAMES[r.c] || r.c) + "</th><td>" + esc(ppt(r.v)) + "</td><td>" + esc(longDate(r.d)) + "</td><td>" + (PFAS_LIMITS[r.c] ? esc(ppt(PFAS_LIMITS[r.c])) + (PFAS_KEPT.has(r.c) ? "" : " (EPA proposed to withdraw)") : "None") + "</td></tr>").join("") +
      "</tbody></table>"
    : "";
  const how2 = how === "b" ? "The city center lies inside this system's service area on EPA's map." : how === "bl" ? "The system lists the city as served, and the city center lies inside its service area on EPA's map." : "The system lists this city as served in EPA's records.";
  return '<section class="part wt-sys" id="' + esc(id.toLowerCase()) + '"><h2>' + esc(name) + ' <span class="wt-id">' + esc(id) + "</span></h2>" + facts + viol + pfas + links + '<p class="m">' + esc(how2) + "</p></section>";
}

function copy(c) {
  const rec = WATER.cities[c.slug], sys = rec.ids.map((id) => WATER.systems[id]), lead = sys[0], leadName = sysName(lead.n);
  const nV = sys.reduce((a, s) => a + s.v.reduce((b, x) => b + x.n, 0), 0), anyPfas = sys.some((s) => s.pf && s.pf.over.some((o) => PFAS_KEPT.has(o.c)));
  const names = sys.map((s) => sysName(s.n));
  const who = sys.length === 1 ? "The water system listed for " + c.name + " is " + leadName + ", which serves about " + commas(lead.pop) + " people." :
    "EPA's records list " + sys.length + " community water systems for " + c.name + ". The biggest is " + leadName + ", which serves about " + commas(lead.pop) + " people; the others are " + names.slice(1).join(", ") + ".";
  const src = (SOURCE_TEXT[lead.src] || "").toLowerCase();
  const about = [
    c.name + ", " + c.state + ": " + who + (src ? " Its water source is listed as " + src + "." : ""),
    "Earthdar does not rate water as safe or unsafe. This page shows what the official records say, with dates: the health-based violations reported for " + (sys.length > 1 ? "these systems" : "this system") + " since " + since() + ", and the PFAS results from EPA's national testing in 2023 to 2025. The utility's own Consumer Confidence Report, which EPA requires every year, has the full list of what it tested and found.",
    "PFAS limits: in April 2024 EPA set legal limits of 4.0 parts per trillion (ppt) for PFOA and PFOS, and 10 ppt for PFHxS, PFNA and GenX. In May 2026 EPA proposed to keep the PFOA and PFOS limits and move the date to meet them from 2029 to 2031, and to withdraw the other limits; those proposals were not final in what we could find. The limits are judged on a yearly average at each entry point, so one test result above a limit is not the same as a violation.",
    dateLine(),
  ];
  const faq = [
    ["Is " + c.name + " tap water safe to drink?", "Earthdar does not call water safe or unsafe. For " + leadName + " (" + commas(lead.pop) + " people), the EPA record shows: " + violationLabel(lead.v, since()).replace(/^No /, "no ").replace(/^(\d)/, "$1") + ". PFAS tests: " + pfasLabel(lead.pf) + ". The utility's Consumer Confidence Report has the full details."],
    ["Which water system serves " + c.name + ", " + c.st + "?", who],
    ["Is there PFAS in " + c.name + " tap water?", lead.pf ? pfasLabel(lead.pf) + ". EPA's UCMR 5 tested 29 PFAS compounds at the water plants of " + (sys.length > 1 ? "these systems" : leadName) + " between 2023 and 2025." : "EPA's UCMR 5 results do not include " + leadName + ". Smaller systems were tested only in a sample; the utility's report is the place to look."],
    ["Where does " + c.name + " tap water come from?", lead.src ? leadName + " lists its source as " + (SOURCE_TEXT[lead.src] || lead.src).toLowerCase() + "." : "The EPA record does not list a source for " + leadName + "."],
    ["Where can I read the " + c.name + " water quality report?", "Water systems send a Consumer Confidence Report every year, usually by July 1. Search for it on EPA's CCR page (epa.gov/ccr) or ask " + leadName + (lead.ph ? " at " + phone(lead.ph) : "") + "."],
  ];
  return { about, faq, nV, anyPfas, lead, leadName, sys };
}

function cityHtml(c, h) {
  const rec = WATER.cities[c.slug], d = copy(c), u = h.url(cityPath(c));
  const seoTitle = fitText([c.name + " Tap Water Quality and PFAS Records | Earthdar", c.name + ", " + c.st + " Tap Water and PFAS | Earthdar", c.name + " Tap Water Quality | Earthdar"], 60);
  const lead = d.lead;
  const description = fitText([
    "Is " + c.name + " tap water safe? EPA records for " + d.leadName + ": health-based violations with dates, PFAS test results, source and the utility's report.",
    "Is " + c.name + " tap water safe? EPA records: violations with dates, PFAS results, water source and the utility's report.",
    c.name + " tap water: EPA violation records with dates, PFAS results and the utility's report.",
  ], 155);
  const near = PLACES.filter((p) => p.st === c.st && p.slug !== c.slug).sort((a, b) => b.pop - a.pop).slice(0, 8);
  const tile = (p) => '<a class="tile" href="' + cityPath(p) + '" title="' + esc(p.name + " tap water quality records") + '"><span class="tag">' + esc(p.st) + '</span><span class="name">' + esc(p.name) + "</span></a>";
  const links = '<nav class="tabs" aria-label="Maps"><a href="/tap-water">Tap water map</a><a href="/pfas-map">PFAS map</a><a href="/tap-water/cities">All cities</a></nav>';
  const body = '<link rel="stylesheet" href="/css/water.css">\n<div class="wt">' +
    '<p class="wt-asof">' + esc(dateLine()) + "</p>" + rec.ids.map((id, i) => sysBlock(id, rec.how[i], h)).join("\n") +
    (rec.more ? '<p class="m">EPA lists ' + rec.more + " more, much smaller water system" + (rec.more === 1 ? "" : "s") + " in the area (apartment complexes, parks, schools). They are on the maps.</p>" : "") +
    '<section class="part"><h2>About these records</h2>' + d.about.map((t) => "<p>" + esc(t) + "</p>").join("") + "</section>" +
    '<section class="part"><h2>Questions</h2><dl class="faq">' + d.faq.map(([q, a]) => "<dt>" + esc(q) + "</dt><dd>" + esc(a) + "</dd>").join("") + "</dl></section>" +
    '<section class="part"><h2>More in ' + esc(c.state) + '</h2><div class="tiles">' + near.map(tile).join("") + '</div></section></div>';
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "WebPage", "@id": u + "#page", url: u, name: seoTitle, description, isPartOf: { "@type": "WebSite", name: h.SITE.name, url: h.SITE.origin + "/" }, breadcrumb: { "@id": u + "#crumbs" },
      about: { "@type": "Place", name: c.name, address: { "@type": "PostalAddress", addressLocality: c.name, addressRegion: c.st, addressCountry: "US" }, geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lon } }, dateModified: WATER.sdwisAsOf },
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], ["Hazards", h.url("/hazards")], ["Tap water", h.url("/tap-water")], [c.name, u]]),
    h.faqLd(u, d.faq),
  ] };
  return h.fill(h.tpl("category.html"), {
    MARK: h.MARK, HEAD: h.head({ title: seoTitle, description, path: cityPath(c), jsonld, og: "tap-water", ogAlt: c.name + " tap water quality records on Earthdar" }), BRAND: h.BRAND, CATS: h.catTabs("hazards"),
    NAME: esc(c.name + ", " + c.st + " Tap Water"), DESC: esc(description), LINKS: "      " + links, MENU: body, EXTRA: "", FOOT: h.FOOT, TAIL: h.tail(true),
  });
}

function hubHtml(h) {
  const n = PLACES.length, states = [...new Set(PLACES.map((p) => p.st))].sort((a, b) => PLACES.find((p) => p.st === a).state.localeCompare(PLACES.find((p) => p.st === b).state));
  const u = h.url("/tap-water/cities");
  const seoTitle = fitText(["Tap Water Quality by City: EPA Records for " + n + " Cities | Earthdar", "Tap Water Quality by City: " + n + " US Cities | Earthdar", "Tap Water by City | Earthdar"], 60);
  const description = fitText(["Tap water records for " + n + " US cities: the water system, health-based violations with dates and PFAS test results, from EPA data.", "Tap water records for " + n + " US cities: violations with dates and PFAS results from EPA."], 155);
  const tile = (p) => '<a class="tile" href="' + cityPath(p) + '" title="' + esc(p.name + " tap water quality records") + '"><span class="tag">' + esc(p.st) + '</span><span class="name">' + esc(p.name) + "</span></a>";
  const groups = states.map((st) => { const ps = PLACES.filter((p) => p.st === st).sort((a, b) => a.name.localeCompare(b.name)); return '<section class="group"><h2>' + esc(ps[0].state) + "<span>" + ps.length + '</span></h2><div class="tiles">' + ps.map(tile).join("") + "</div></section>"; }).join("\n");
  const links = [["/tap-water", "Tap water map"], ["/pfas-map", "PFAS map"]];
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: "Tap water by city", description, isPartOf: { "@type": "WebSite", name: h.SITE.name, url: h.SITE.origin + "/" },
      mainEntity: { "@type": "ItemList", itemListElement: PLACES.map((p, i) => ({ "@type": "ListItem", position: i + 1, url: h.url(cityPath(p)), name: p.name + ", " + p.st + " tap water" })) } },
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], ["Hazards", h.url("/hazards")], ["Tap water", h.url("/tap-water")], ["Cities", u]]),
  ] };
  return h.fill(h.tpl("category.html"), {
    MARK: h.MARK, HEAD: h.head({ title: seoTitle, description, path: "/tap-water/cities", jsonld, og: "tap-water", ogAlt: "Tap water records by city on Earthdar" }), BRAND: h.BRAND, CATS: h.catTabs("hazards"),
    NAME: esc("Tap Water by City"), DESC: esc(description),
    LINKS: '      <nav class="tabs" aria-label="Tap water">' + links.map(([href, t]) => '<a href="' + href + '">' + esc(t) + "</a>").join("") + "</nav>",
    MENU: groups, EXTRA: '<p class="m wt-asof">' + esc(dateLine()) + "</p>", FOOT: h.FOOT, TAIL: h.tail(true),
  });
}

/** every water page: [[file under public/, html]] and the sitemap rows [[address, file, priority]] */
export function waterPages(h) {
  const files = [], sitemap = [];
  if (!WATER) return { files, sitemap };
  files.push(["tap-water/cities.html", hubHtml(h)]); sitemap.push(["/tap-water/cities", "tap-water/cities.html", "0.7"]);
  for (const c of PLACES) { const rel = "tap-water/" + c.slug + ".html"; files.push([rel, cityHtml(c, h)]); sitemap.push(["/tap-water/" + c.slug, rel, "0.6"]); }
  return { files, sitemap };
}
export const WATER_DIRS = ["tap-water"];
/** the strip of links under the map pages */
export const WATER_LINKS = [["/tap-water/cities", "Tap water by city"]];
