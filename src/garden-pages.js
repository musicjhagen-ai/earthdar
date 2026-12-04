// "What growing zone is <city>?" pages: /growing-zone/<city>-<state> for the 1,000 largest U.S. cities, and their hub /growing-zone.
// Built by build-pages.mjs (gardenPages(helpers)); the helpers are its own renderMap(), head(), menu pieces and so on, so these pages share every part of the site's frame.
// Each city page is the Growing Zones map opened on the city (a small map), with the numbers below it, all STATIC in the HTML: the zone, the last spring and first fall frost,
// the growing season, the nearest stations, a planting calendar, the About text and the FAQ. Nothing is live.
// Data: public/data/static/garden-cities.json (pipeline/garden/join-cities.mjs from the station file). Zones are calculated by Earthdar from NOAA data: never "the USDA map".
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { fitText, esc } from "./events.js";
import { zoneRange, fToC, doyText, doyShort, km, zoneColor, textOn } from "./garden-lib.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const DATA = JSON.parse(fs.readFileSync(path.join(here, "../public/data/static/garden-cities.json"), "utf8"));
const NAMES = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(here, "garden-cities.json"), "utf8")).map((c) => [c.slug, c.state]));
export const CITIES = DATA.cities.map((c) => ({ ...c, state: NAMES[c.slug] || c.st, path: "/growing-zone/" + c.slug })).filter((c) => c.zone || c.fs);
const STATIONS = DATA.stations;

const f0 = (n) => String(Math.round(n * 10) / 10);
const range = (z) => { const [a, b] = zoneRange(z); return [a, b]; };
const place = (c) => c.name + ", " + c.st;
const stationText = (id) => { const s = STATIONS[id]; return s ? s[0] + (s[3] !== null && s[3] !== undefined ? " (" + Math.round(s[3]) + " m, " + Math.round(s[3] * 3.28084) + " ft)" : "") : ""; };
const clampDoy = (n) => Math.min(365, Math.max(1, Math.round(n)));
const span = (a, b) => doyShort(clampDoy(a)) + " to " + doyShort(clampDoy(b));
// no freeze in a normal year, or so rare that "last spring" and "first fall" fall in the same winter (Phoenix: Jan 5 and Jan 3): no calendar, no 10% and 90% dates
const frostFree = (c) => c.f50 !== null && ((c.l50 === 0 && c.f50 === 0) || c.gsl >= 330);

/** the planting calendar, in days around the last spring frost (the 10% date is the safe one) and the first fall frost: [crop, when, indoors?] */
function calendar(c) {
  if (frostFree(c) || !c.l50 || !c.f50 || c.l50 < 75 || c.f50 > 340) return [];   // a mild winter has no "weeks before the last frost" to count from
  const L = c.l50, S = c.l10 || c.l50, F = c.f50;
  return [
    ["Start tomatoes and peppers indoors", span(L - 56, L - 42)],
    ["Peas, spinach, lettuce, onions outdoors", span(L - 42, L - 21)],
    ["Potatoes, carrots, beets, broccoli outdoors", span(L - 28, L - 7)],
    ["Beans, corn, squash, cucumbers outdoors", span(S, S + 14)],
    ["Tomato, pepper and basil transplants", span(S, S + 21)],
    ["Fall crops: kale, carrots, broccoli", span(F - 84, F - 63)],
    ["Cover or pick tender plants by", doyText(F)],
  ];
}

function copy(c) {
  const where = place(c), [lo, hi] = c.zone ? range(c.zone) : [0, 0], free = frostFree(c);
  const p = [];
  if (c.zone) p.push(where + " is in growing zone " + c.zone + ": the average lowest winter temperature there is " + f0(c.minF) + " °F (" + f0(fToC(c.minF)) + " °C), inside the " + lo + " to " + hi + " °F (" + f0(fToC(lo)) + " to " + f0(fToC(hi)) + " °C) band of zone " + c.zone + ". Plants rated for zone " + c.zone + " or a lower number survive a normal winter outdoors.");
  if (c.fs && free) p.push("NOAA's normals show no regular frost season in " + c.name + ": a freeze (32 °F) is rare, so the growing season lasts all year. Cold snaps still happen in some winters, so protect tender plants when one is forecast.");
  else if (c.fs) p.push("The average last spring frost in " + c.name + " is " + doyText(c.l50) + ", the date by which half of all years have seen their last freeze (32 °F). To have only a 10% risk of a late frost, wait until " + doyText(c.l10) + ". The average first fall frost is " + doyText(c.f50) + ", which leaves about " + c.gsl + " frost-free days for the garden.");
  p.push("Each number is read from the nearest weather station" + (c.zs && c.fs && c.zs !== c.fs ? "s" : "") + ": " + (c.zs ? "the zone from " + STATIONS[c.zs][0] + ", " + c.zk + " km away" : "") + (c.zs && c.fs ? "; " : "") + (c.fs ? "the frost dates from " + STATIONS[c.fs][0] + ", " + c.fk + " km away" : "") + ". Hills, valleys, cities and lakes change the cold from one yard to the next, so treat the date as a guide and watch the forecast.");
  p.push("The frost dates are NOAA's official 1991-2020 U.S. Climate Normals. The zone is calculated by Earthdar from NOAA station records: the average of each year's lowest temperature from 1991 to 2020, in 5 degree steps like the USDA scale. It is not the USDA map, and the USDA map can show a different half zone for a city.");
  return p;
}
function faq(c) {
  const where = place(c), q = [];
  if (c.zone) { const [lo, hi] = range(c.zone); q.push(["What growing zone is " + where + "?", where + " is in growing zone " + c.zone + " (average yearly low " + lo + " to " + hi + " °F, " + f0(fToC(lo)) + " to " + f0(fToC(hi)) + " °C), calculated from 1991-2020 NOAA records at " + STATIONS[c.zs][0] + ". The USDA map may show a different half zone."]); }
  if (c.fs) {
    if (frostFree(c)) q.push(["What is the last frost date in " + where + "?", "There is no regular one: " + c.name + " rarely reaches 32 °F, so the growing season is the whole year. NOAA's 1991-2020 normals for " + STATIONS[c.fs][0] + " show no frost season."]);
    else {
      q.push(["What is the last frost date in " + where + "?", "The average last spring frost in " + c.name + " is " + doyText(c.l50) + " (a 50% chance that it is over by then). With only a 10% risk of a later freeze it is " + doyText(c.l10) + (c.gsl < 300 && c.l90 && c.l90 <= c.l50 ? ", and a freeze after " + doyText(c.l90) + " is still more than likely" : "") + ". Data: NOAA 1991-2020 normals, " + STATIONS[c.fs][0] + "."]);
      q.push(["When is the first frost in " + where + "?", "The average first fall frost in " + c.name + " is " + doyText(c.f50) + (c.gsl < 300 && c.f10 <= c.f50 && c.f90 >= c.f50 ? ". The earliest likely date (10% chance) is " + doyText(c.f10) + " and a frost by " + doyText(c.f90) + " is almost certain." : ".")]);
      q.push(["How long is the growing season in " + c.name + "?", "About " + c.gsl + " days between the average last spring freeze and the first fall freeze."]);
      q.push(["When should I start planting in " + c.name + "?", "Hardy crops such as peas, spinach and lettuce can go out about " + span(c.l50 - 42, c.l50 - 21) + ". Wait until " + doyText(c.l10 || c.l50) + " or later for beans, corn, squash and tomatoes. See the planting calendar on this page."]);
    }
  }
  q.push(["Where do these numbers come from?", "Frost dates: NOAA NCEI U.S. Climate Normals 1991-2020 (32 °F, 50% probability). Growing zone: calculated by Earthdar from NOAA GHCN-Daily records, the 30-year average of each year's lowest temperature. It is not the USDA hardiness zone map."]);
  return q;
}

/** the numbers below the map */
function card(c) {
  const free = frostFree(c), cal = calendar(c);
  const row = (k, v, raw) => '<tr><th scope="row">' + esc(k) + "</th><td>" + (raw ? v : esc(v)) + "</td></tr>";
  const rows = [];
  if (c.zone) { const [lo, hi] = range(c.zone), col = zoneColor(c.zone); rows.push(row("Growing zone", '<span class="gz-chip" style="background:' + col + ";color:" + textOn(col) + '">' + esc(c.zone) + "</span>" + esc("average yearly low " + lo + " to " + hi + " °F (" + f0(fToC(lo)) + " to " + f0(fToC(hi)) + " °C)"), true)); rows.push(row("Average yearly low", f0(c.minF) + " °F (" + f0(fToC(c.minF)) + " °C)")); }
  if (c.fs) {
    if (free) rows.push(row("Frost", "Rare: no regular frost season, the growing season lasts all year"));
    else { rows.push(row("Last spring frost", doyText(c.l50) + " (50% chance)")); rows.push(row("Safe to plant after", doyText(c.l10) + " (10% risk of a later frost)")); rows.push(row("First fall frost", doyText(c.f50) + " (50% chance)")); rows.push(row("Growing season", c.gsl + " days")); }
  }
  if (c.zs) rows.push(row("Zone station", stationText(c.zs) + ", " + c.zk + " km away"));
  if (c.fs) rows.push(row("Frost station", stationText(c.fs) + ", " + c.fk + " km away"));
  const table = "<h2>Growing zone and frost dates in " + esc(place(c)) + '</h2><table class="fc facts gz-facts"><tbody>' + rows.join("") + "</tbody></table>";
  const calendarHtml = cal.length ? '<section class="part" id="calendar"><h2>Planting calendar for ' + esc(c.name) + '</h2><table class="fc facts gz-cal"><thead><tr><th scope="col">What</th><th scope="col">When</th></tr></thead><tbody>' + cal.map(([k, v]) => row(k, v)).join("") + '</tbody></table><p class="gz-note">A general guide from the average frost dates, not a forecast. Soil, shade and the weather of the year decide.</p></section>' : "";
  return '<link rel="stylesheet" href="/css/garden.css">\n<section class="part gz-card" id="zone">' + table + '<p class="gz-note">Zone: calculated by Earthdar from NOAA station records. Frost dates: NOAA U.S. Climate Normals 1991-2020.</p></section>' + calendarHtml;
}

const near = (c, n) => CITIES.filter((q) => q.slug !== c.slug).map((q) => [q, km(c.lat, c.lon, q.lat, q.lon)]).sort((a, b) => a[1] - b[1]).slice(0, n).map(([q]) => q);
const tile = (q) => ({ href: q.path, name: q.name, tag: q.zone ? "Zone " + q.zone : q.st, title: "Growing zone and last frost date in " + place(q) });

/** one city page, as the descriptor build-pages.mjs hands to renderMap */
export function cityPage(c, h) {
  const where = place(c);
  const seoTitle = fitText(c.zone ? [where + " Growing Zone " + c.zone + " and Last Frost Date | Earthdar", where + " Growing Zone " + c.zone + " and Frost Dates | Earthdar", where + " Growing Zone " + c.zone + " | Earthdar", where + " Growing Zone | Earthdar"]
    : [where + " Last Frost Date and Frost Dates | Earthdar", where + " Frost Dates | Earthdar"], 60);
  const bits = [];
  if (c.zone) bits.push("growing zone " + c.zone);
  const frostLine = !c.fs ? "" : frostFree(c) ? "It rarely freezes, so the growing season lasts all year." : "Average last spring frost " + doyText(c.l50) + ", first fall frost " + doyText(c.f50) + ", " + c.gsl + " growing days.";
  const lead = c.name + (c.state && c.state !== c.name ? ", " + c.state : "") + " is in " + (bits[0] || "a NOAA frost station area") + ". ";
  const description = fitText([
    lead + frostLine + " NOAA data, with a map.",
    c.name + " is in " + (bits[0] || "an area") + ". " + frostLine,
    where + ": " + (bits[0] ? bits[0] + ". " : "") + frostLine,
    where + ": " + (bits[0] ? bits[0] + ". " : "") + (frostFree(c) ? "No frost in a normal year." : c.fs ? "Last frost " + doyText(c.l50) + ", first frost " + doyText(c.f50) + "." : ""),
  ], 155);
  const sameState = CITIES.filter((q) => q.st === c.st && q.slug !== c.slug).slice(0, 8);
  const rel = (slug) => h.pageBySlugLocal(slug);
  const related = [{ href: "/growing-zones", name: "Growing Zones", tag: "Map", title: "Plant hardiness zones 1a to 13b for the United States" }, { href: "/frost-dates", name: "Frost Dates", tag: "Map", title: "Average last and first frost dates for the United States" }, { href: "/growing-zone", name: "Growing zone by city", tag: "All cities", title: "Growing zone and last frost date for 1,000 U.S. cities" }]
    .concat(["snowfall-forecast", "white-christmas", "elevation", "temperature"].map(rel).filter(Boolean).map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description })));
  const slug = c.path.slice(1);
  const lists = [{ id: "nearby", title: "Nearby cities", items: near(c, 6).map(tile) }];
  if (sameState.length) lists.push({ id: "state", title: "More in " + c.state, items: sameState.map(tile) });
  return {
    path: slug, seo: { title: seoTitle, description },
    map: {
      slug, title: where + " Growing Zone and Frost Dates", seoTitle, description, cat: "earth", layers: ["growzone"], extras: ["frost"],
      view: { center: [c.lon, c.lat], zoom: 7.2 }, params: { growzone: { place: { slug: c.slug, name: c.name, lat: c.lat, lon: c.lon } }, frost: { place: { slug: c.slug, name: c.name, lat: c.lat, lon: c.lon } } },
      og: "growing-zones", ogAlt: "Growing zone and frost dates for " + where + " on Earthdar",
      crumbs: [["Earth", "/earth"], ["Growing Zones", "/growing-zones"], ["Growing zone by city", "/growing-zone"]], about: copy(c), faq: faq(c), lists, related, topHtml: card(c),
      aboutLd: { "@type": "Place", name: c.name, geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lon }, address: { "@type": "PostalAddress", addressRegion: c.st, addressCountry: "US" } },
    },
  };
}

/** the hub: every city by state, with its zone */
function hubHtml(h) {
  const u = h.url("/growing-zone"), n = CITIES.length;
  const states = [...new Set(CITIES.map((c) => c.state))].sort();
  const seoTitle = fitText(["Growing Zone by City: " + n.toLocaleString("en-US") + " U.S. Cities | Earthdar", "Growing Zone and Frost Dates by City | Earthdar", "Growing Zone by City | Earthdar"], 60);
  const description = fitText(["What growing zone is your city? The plant hardiness zone, average last spring frost and first fall frost for " + n.toLocaleString("en-US") + " U.S. cities, from NOAA data.", "The growing zone and last frost date of " + n.toLocaleString("en-US") + " U.S. cities, from NOAA data.", "Growing zone and last frost date for " + n.toLocaleString("en-US") + " U.S. cities."], 155);
  const t = (c) => '<a class="tile" href="' + c.path + '" title="' + esc("Growing zone and last frost date in " + place(c)) + '"><span class="tag">' + esc(c.zone ? "Zone " + c.zone : c.st) + '</span><span class="name">' + esc(c.name) + "</span></a>";
  const groups = states.map((s) => { const cs = CITIES.filter((c) => c.state === s).sort((a, b) => a.name.localeCompare(b.name)); return '<section class="group" id="' + cs[0].st.toLowerCase() + '"><h2>' + esc(s) + "<span>" + cs.length + '</span></h2><div class="tiles">' + cs.map(t).join("") + "</div></section>"; }).join("\n");
  const links = [["/growing-zones", "Growing zones map"], ["/frost-dates", "Frost dates map"]];
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: "Growing zone by city", description, isPartOf: { "@type": "WebSite", name: h.SITE.name, url: h.SITE.origin + "/" }, mainEntity: { "@type": "ItemList", itemListElement: CITIES.map((c, i) => ({ "@type": "ListItem", position: i + 1, url: h.url(c.path), name: "Growing zone and last frost date in " + place(c) })) } },
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], ["Earth", h.url("/earth")], ["Growing Zones", h.url("/growing-zones")], ["By city", u]]),
  ] };
  return h.fill(h.tpl("category.html"), {
    MARK: h.MARK, HEAD: h.head({ title: seoTitle, description, path: "/growing-zone", jsonld, og: "growing-zones", ogAlt: "Growing zone by city on Earthdar" }), BRAND: h.BRAND, CATS: h.catTabs("earth"),
    NAME: esc("Growing Zone by City"), DESC: esc(description),
    LINKS: '      <nav class="tabs" aria-label="Growing zones">' + links.map(([href, x]) => '<a href="' + href + '">' + esc(x) + "</a>").join("") + "</nav>",
    MENU: groups, EXTRA: "", FOOT: h.FOOT, TAIL: h.tail(true),
  });
}

/** every garden page: [[file under public/, html]] and the sitemap rows [[address, file, priority]] */
export function gardenPages(h) {
  const files = [["growing-zone.html", hubHtml(h)]], sitemap = [["/growing-zone", "growing-zone.html", "0.7"]];
  for (const c of CITIES) {
    const p = cityPage(c, h);
    files.push([p.path + ".html", h.renderMap(p.map)]); sitemap.push(["/" + p.path, p.path + ".html", "0.6"]);
  }
  return { files, sitemap };
}
export const GARDEN_DIRS = ["growing-zone"];
/** the strip of links under the two maps and on the Earth hub */
export const GARDEN_LINKS = [["/growing-zone", "Growing zone by city"], ["/growing-zones", "Growing zones"], ["/frost-dates", "Frost dates"]];
