// Build-time parts of the White Christmas, Snowfall and Extremes pages (build-pages.mjs calls these; the catalog entries are in src/seasonal.js):
//   belowHtml(slug, h)   the static HTML under a map: the "odds by city" tables of /white-christmas (from public/data/static/white-christmas.json, so search engines read
//                        every city), and the live top-10 table of a ranking page (an empty box that public/js/layers/extremes.js fills, with a note for no-JS visitors)
//   backlinks(slug)      slugs of the new pages to put first in the "Related maps" of an existing map (SEASONAL.BACKLINKS)
//   extremesHub(h)       the /extremes page: a tile per ranking with its live number (public/js/extremes-hub.js)
import fs from "node:fs";
import path from "node:path";
import { SEASONAL } from "./seasonal.js";

export const backlinks = (slug) => {
  if (SEASONAL.RANKS.some((r) => r.slug === slug)) return ["extremes"].concat(SEASONAL.RANKS.map((r) => r.slug).filter((s) => s !== slug), ["snowfall-forecast"]);   // a ranking: the hub and its sisters
  if (slug === "white-christmas") return ["snowfall-forecast", "snowiest-place-on-earth", "snow", "extremes"];
  if (slug === "snowfall-forecast") return ["white-christmas", "snowiest-place-on-earth", "snow-level", "rain-forecast"];
  return SEASONAL.BACKLINKS[slug] || [];
};
export const HUB = { slug: "extremes", title: "Weather Extremes Right Now", seoTitle: "Weather Extremes Right Now: Hottest and Coldest | Earthdar", menu: "Extremes", tag: "Live",
  description: "Weather extremes right now: the hottest, coldest, windiest, rainiest and snowiest places on Earth, the highest waves and the biggest quake. Hourly." };

const readJson = (root, rel) => JSON.parse(fs.readFileSync(path.join(root, "public", rel), "utf8"));
const COUNTRY = { US: "United States", CA: "Canada", GB: "United Kingdom", DE: "Germany", FR: "France", IT: "Italy", ES: "Spain", NL: "The Netherlands", PL: "Poland", JP: "Japan", MX: "Mexico", IN: "India", SE: "Sweden",
  BE: "Belgium", CH: "Switzerland", NO: "Norway", IE: "Ireland", FI: "Finland", CZ: "Czechia", PT: "Portugal", AT: "Austria", HU: "Hungary", DK: "Denmark", GR: "Greece", SK: "Slovakia" };
const BASIS = { ncei: "NOAA normals", ghcn: "Station records", estimate: "Estimate" };

/** "Odds by city": one table per country, cities A to Z, each a link to its radar page */
function xmasTables(root, esc) {
  const d = readJson(root, "data/static/white-christmas.json"), by = {};
  for (const c of d.cities) (by[c.cc] = by[c.cc] || []).push(c);
  const order = Object.keys(by).sort((a, b) => by[b].length - by[a].length || a.localeCompare(b));
  const inch = (cm) => Math.round(cm / 2.54);
  const table = (list) => {
    const depth = list.some((c) => c.cm), last = list.some((c) => c.last);   // a country with no station records (the US: NOAA normals) has no depth and no last white Christmas to show
    const head = '<tr><th>City</th><th>Normal odds</th>' + (depth ? '<th>Typical depth</th>' : '') + (last ? '<th>Last white</th>' : '') + '<th>Basis</th></tr>';
    const rows = list.sort((a, b) => a.name.localeCompare(b.name)).map((c) =>
      '<tr><td><a href="/radar/' + esc(c.id) + '">' + esc(c.name) + '</a>' + (c.region && c.cc !== 'GB' ? ', ' + esc(c.region) : '') + '</td><td>' + c.p + '%</td>' +
      (depth ? '<td>' + (c.cm ? c.cm + ' cm (' + inch(c.cm) + ' in)' : '') + '</td>' : '') + (last ? '<td>' + (c.last || '') + '</td>' : '') + '<td>' + BASIS[c.m] + '</td></tr>').join('');
    return '<table class="fc xmas-t"><thead>' + head + '</thead><tbody>' + rows + '</tbody></table>';
  };
  const sections = order.map((cc) => '<h3>' + esc(COUNTRY[cc] || cc) + '</h3>' + table(by[cc])).join('');
  const top = d.cities.filter((c) => c.pop >= 500000).sort((a, b) => b.p - a.p || b.pop - a.pop).slice(0, 8);
  const lead = "<p class=\"ev-text\">Best normal odds among cities of 500,000 people or more: " + top.map((c) => esc(c.name) + " " + c.p + "%").join(", ") + ".</p>";
  return "<section class=\"part\" id=\"odds\"><h2>Normal odds by city</h2>" + lead + sections + "</section>";
}

export function belowHtml(slug, h) {
  if (slug === "white-christmas") return xmasTables(h.root, h.esc);
  const r = SEASONAL.RANKS.find((x) => x.slug === slug);
  if (r) return "<section class=\"part\" id=\"ranking\"><h2>Top 10 right now</h2><div id=\"xt\" data-kind=\"" + r.kind + "\"><p class=\"m\">Loading the list</p></div><noscript><p class=\"m\">The live list needs JavaScript.</p></noscript></section>";
  return "";
}

/** the /extremes page */
export function extremesHub(h) {
  const { head, tpl, fill, esc, url, MARK, BRAND, FOOT, tail, SITE, crumbsLd, catTabs, ogImage } = h;
  const u = url("/" + HUB.slug), tile = (p) => '<a class="tile" href="/' + p.slug + '" title="' + esc(p.description) + '"><span class="tag">' + esc(p.tag) + '</span><span class="name">' + esc(p.menu) + '</span><span class="live" data-x="' + esc(p.kind || p.slug) + '"></span></a>';
  const rk = (k) => SEASONAL.RANKS.find((r) => r.kind === k);
  const groups = [
    ["Right now", ["hottest", "coldest", "windiest", "waves"].map((k) => tile(rk(k)))],
    ["Next 24 hours", ["rainiest", "snowiest"].map((k) => tile(rk(k)))],
    ["This week", [tile(rk("quakes"))]],
    ["Seasonal", SEASONAL.PAGES.filter((p) => !p.params).map((p) => tile({ slug: p.slug, menu: p.menu, tag: p.tag, description: p.description }))],
  ];
  const items = SEASONAL.RANKS.map((r) => ["/" + r.slug, r.title]).concat(SEASONAL.PAGES.filter((p) => !p.params).map((p) => ["/" + p.slug, p.title]));
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: HUB.title, description: HUB.description, isPartOf: { "@type": "WebSite", name: SITE.name, url: SITE.origin + "/" },
      mainEntity: { "@type": "ItemList", itemListElement: items.map(([href, name], i) => ({ "@type": "ListItem", position: i + 1, url: url(href), name })) } },
    crumbsLd(u, [["Earthdar", SITE.origin + "/"], ["Weather", url("/weather")], [HUB.title, u]]),
  ] };
  return fill(tpl("category.html"), {
    MARK, HEAD: head({ title: HUB.seoTitle, description: HUB.description, path: "/" + HUB.slug, jsonld, og: ogImage("hottest-place-on-earth") ? "hottest-place-on-earth" : "weather", ogAlt: HUB.title + " on Earthdar", extra: ['<link rel="stylesheet" href="/css/seasonal.css">'] }),
    BRAND, CATS: catTabs("weather"), NAME: esc(HUB.title), DESC: esc(HUB.description),
    LINKS: '      <nav class="tabs" aria-label="Extremes">' + SEASONAL.RANKS.map((r) => '<a href="/' + r.slug + '">' + esc(r.menu) + "</a>").join("") + "</nav>",
    MENU: groups.map(([name, tiles]) => '<section class="group"><h2>' + esc(name) + "<span>" + tiles.length + '</span></h2><div class="tiles live-tiles">' + tiles.join("") + "</div></section>").join("\n"),
    EXTRA: "", FOOT, TAIL: tail(true) + '\n<script src="/js/extremes-hub.js" defer></script>',
  });
}
