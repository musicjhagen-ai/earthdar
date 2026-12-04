// "Speed cameras in <city>" and "License plate cameras in <city>" pages, and their hubs.
//   /speed-cameras/<city>            e.g. /speed-cameras/phoenix-az        the speed camera map opened on the city, with the counts and nearby cities
//   /license-plate-cameras/<city>    e.g. /license-plate-cameras/atlanta-ga
//   /speed-cameras/cities, /license-plate-cameras/cities     every city of one kind, by country
// The maps themselves are catalog pages (src/cameras.js); the layer is public/js/layers/cameras.js. Built by build-pages.mjs (cameraPages(helpers)); the helpers are its own
// renderMap(), head() and so on, so these pages share every part of the site's frame.
// The counts in the HTML come from src/cameras-cities.json, the snapshot that pipeline/cameras/build-cameras.mjs writes (--snapshot) each week from OpenStreetMap: the cities
// with the most cameras (up to 500 per kind). Without that file (or with no cities in it) only the two map pages are built. The map under the counts is live (R2).
import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { fitText, esc } from "./events.js";
import { radiusFor, distKm } from "../pipeline/cameras/lib.mjs";

const file = fileURLToPath(new URL("./cameras-cities.json", import.meta.url));
const SNAP = fs.existsSync(file) ? JSON.parse(fs.readFileSync(file, "utf8")) : { totals: {}, cities: [] };
const CITIES = SNAP.cities || [];
export const CAMERA_DIRS = ["speed-cameras", "license-plate-cameras"];

const KINDS = {
  speed: {
    dir: "speed-cameras", layer: "speed-cams", name: "Speed cameras", Name: "Speed Cameras", flag: "ks", other: "plates", view: 11.2,
    count: (c) => c.s + c.a + c.r, hub: "Speed Cameras by City",
  },
  plates: {
    dir: "license-plate-cameras", layer: "plate-cams", name: "License plate cameras", Name: "License Plate Cameras", flag: "kp", other: "speed", view: 11.2,
    count: (c) => c.p, hub: "License Plate Cameras by City",
  },
};
const SHORT = { "United Kingdom": "UK", "United Arab Emirates": "UAE", "United States": "US", "South Korea": "S. Korea" };   // for the titles; the lists keep the full name
const label = (c) => c.name + ", " + (c.code || SHORT[c.country] || c.country);
const path = (K, c) => "/" + K.dir + "/" + c.slug;
const list = (K) => CITIES.filter((c) => c[K.flag]).sort((a, b) => K.count(b) - K.count(a) || b.pop - a.pop);
const plural = (n, one, many) => n.toLocaleString("en-US") + " " + (n === 1 ? one : many);
const THIN = "The data is community-mapped and incomplete: a camera that is missing here may still be there, and a pin can be out of date.";
const OSM = '<a href="https://www.openstreetmap.org/copyright" rel="noopener">OpenStreetMap contributors</a>';

function speedParts(c) {
  const out = [];
  if (c.s) out.push(plural(c.s, "speed camera", "speed cameras"));
  if (c.a) out.push(plural(c.a, "average-speed camera", "average-speed cameras"));
  if (c.r) out.push(plural(c.r, "red-light camera", "red-light cameras"));
  return out;
}
const andList = (a) => (a.length < 2 ? a.join("") : a.slice(0, -1).join(", ") + " and " + a[a.length - 1]);

function copy(K, c) {
  const L = label(c), R = radiusFor(c.pop), n = K.count(c), speed = K === KINDS.speed;
  const about = speed
    ? ["OpenStreetMap lists " + andList(speedParts(c)) + " within about " + R + " km of the center of " + L + ".",
       "The map above is the Earthdar speed camera map opened on " + c.name + ". Click a pin for the type, the speed limit and the direction it faces when they are tagged, and to open the camera in the OpenStreetMap editor. " + THIN + " Mobile and temporary enforcement is not shown."]
    : ["OpenStreetMap lists " + plural(n, "license plate camera", "license plate cameras") + " within about " + R + " km of the center of " + L + (c.f ? ", " + c.f.toLocaleString("en-US") + " of them tagged as Flock Safety" : "") + ".",
       "The map above is the Earthdar license plate camera map opened on " + c.name + ". Click a pin for the brand, the operator and the direction it faces when they are tagged, and to open the camera in the OpenStreetMap editor. " + THIN + " The map only reports what volunteers have mapped: it does not say how a camera is used or whether it is switched on."];
  const faq = speed
    ? [["How many speed cameras are in " + L + "?", "OpenStreetMap lists " + andList(speedParts(c)) + " within about " + R + " km of the center. The real number can be higher, because volunteers have not mapped every camera."],
       ["Does this map show every speed camera in " + c.name + "?", THIN + " Mobile cameras and police with radar guns are not shown."],
       ["Where does the " + c.name + " speed camera data come from?", "From OpenStreetMap, the free map that volunteers edit (cameras tagged highway=speed_camera and enforcement relations). The map is rebuilt every week."],
       ["How do I add or fix a camera in " + c.name + "?", "Click a pin and choose Edit on OpenStreetMap. After you save, the change shows up here at the next weekly update."]]
    : [["How many license plate cameras are in " + L + "?", "OpenStreetMap lists " + plural(n, "license plate camera", "license plate cameras") + " within about " + R + " km of the center. The real number can be higher or lower: the map only shows what volunteers have mapped."],
       ["Which brands are the license plate cameras in " + c.name + "?", c.f ? c.f.toLocaleString("en-US") + " of the " + n.toLocaleString("en-US") + " are tagged as Flock Safety. The rest are other brands or have no brand tagged." : "None of the " + n.toLocaleString("en-US") + " is tagged as Flock Safety; they are other brands or have no brand tagged."],
       ["Does this map show every license plate camera in " + c.name + "?", THIN],
       ["Where does the " + c.name + " license plate camera data come from?", "From OpenStreetMap, where volunteers tag these cameras with surveillance:type=ALPR. Many were mapped by contributors to DeFlock.me. The map is rebuilt every week."]];
  return { about, faq, R, n, L };
}

/** the facts card under the map */
function card(K, c, d) {
  const row = (k, v) => "<tr><th scope=\"row\">" + esc(k) + "</th><td>" + esc(v) + "</td></tr>";
  const rows = K === KINDS.speed
    ? [["Speed cameras", c.s], ["Average-speed cameras", c.a], ["Red-light cameras", c.r], ["Total", d.n]].filter((r, i) => r[1] || i === 3)
    : [["License plate cameras", d.n], ["Tagged Flock Safety", c.f]].filter((r) => r[1]);
  return '<section class="part" id="counts"><h2>' + esc(K.name + " in " + d.L) + '</h2><table class="fc facts"><tbody>' + rows.map((r) => row(r[0], Number(r[1]).toLocaleString("en-US"))).join("") + row("Area", "about " + d.R + " km around the center") + "</tbody></table>" +
    '<p class="m">Community-mapped and incomplete. Data © ' + OSM + " (ODbL), updated weekly.</p></section>";
}

function cityPage(K, c, h) {
  const d = copy(K, c), speed = K === KINDS.speed, S = KINDS.speed, P = KINDS.plates;
  const T = K.Name;
  const seoTitle = fitText([K.name.charAt(0).toUpperCase() + K.name.slice(1) + " in " + d.L + ": Map and Count | Earthdar", K.name.charAt(0).toUpperCase() + K.name.slice(1) + " in " + d.L + ": Map | Earthdar", K.name.charAt(0).toUpperCase() + K.name.slice(1) + " in " + d.L + " | Earthdar", d.L + " " + T + " | Earthdar"], 60);
  const what = speed ? "speed and red-light cameras" : "license plate cameras";
  const description = fitText([
    "Map of " + d.n.toLocaleString("en-US") + " " + what + " in " + d.L + " from OpenStreetMap, with " + (speed ? "type, speed limit and direction" : "brand, operator and direction") + " where mapped. Community-mapped and incomplete.",
    "Map of " + d.n.toLocaleString("en-US") + " " + what + " in " + d.L + " from OpenStreetMap. Community-mapped and incomplete.",
    "Map of " + what + " in " + d.L + " from OpenStreetMap.",
  ], 155);
  const near = list(K).filter((q) => q.slug !== c.slug).map((q) => [distKm(c.lat, c.lon, q.lat, q.lon), q]).sort((a, b) => a[0] - b[0]).slice(0, 6)
    .map(([, q]) => ({ href: path(K, q), name: q.name, tag: q.code || q.country, title: K.name + " in " + label(q) }));
  const other = KINDS[K.other], twin = c[other.flag] ? [{ href: path(other, c), name: other.Name, tag: label(c), title: other.name + " in " + label(c) }] : [];
  const map = h.pageBySlugLocal(K.dir);
  const related = twin.concat([{ href: "/" + K.dir + "/cities", name: K.hub, tag: "All cities", title: K.hub }, { href: "/" + K.dir, name: map.menu, tag: map.tag, title: map.description }],
    [h.pageBySlugLocal("traffic-cameras"), h.pageBySlugLocal(other.dir)].filter(Boolean).map((q) => ({ href: "/" + q.slug, name: q.menu, tag: q.tag, title: q.description })));
  const slug = K.dir + "/" + c.slug;
  return {
    path: slug, seoTitle, description,
    map: {
      slug, title: K.name + " in " + d.L, seoTitle, description, cat: "transport", layers: [K.layer], extras: [other.layer, "traffic-cams"], ads: true,
      view: { center: [c.lon, c.lat], zoom: K.view }, params: {}, og: K.dir, ogAlt: K.name + " in " + d.L + " on Earthdar",
      crumbs: [["Transport", "/transport"], [K.Name, "/" + K.dir]], about: d.about, faq: d.faq,
      lists: [{ id: "nearby", title: "Nearby cities", items: near }].filter((l) => l.items.length), related, topHtml: card(K, c, d),
      aboutLd: { "@type": "Place", name: c.name, geo: { "@type": "GeoCoordinates", latitude: c.lat, longitude: c.lon }, address: { "@type": "PostalAddress", addressRegion: c.region || undefined, addressCountry: c.cc } },
    },
  };
}

/** a hub: every city of one kind, by country (the biggest count first) */
function hubHtml(K, h) {
  const cities = list(K), u = h.url("/" + K.dir + "/cities"), n = cities.length;
  const countries = [...new Set(cities.map((c) => c.country))];
  const total = cities.reduce((a, c) => a + K.count(c), 0);
  const speed = K === KINDS.speed;
  const seoTitle = fitText([K.Name + " by City: " + n + " Cities Mapped | Earthdar", K.Name + " by City | Earthdar"], 60);
  const description = fitText([
    n + " cities in " + countries.length + " countries with " + (speed ? "speed camera" : "license plate camera") + " pages: how many cameras OpenStreetMap lists in each (" + total.toLocaleString("en-US") + " in all), with a map. Community-mapped and incomplete.",
    n + " cities with " + (speed ? "speed camera" : "license plate camera") + " pages: the count OpenStreetMap lists in each, with a map.",
  ], 155);
  const tile = (c) => '<a class="tile" href="' + path(K, c) + '" title="' + esc(K.name + " in " + label(c)) + '"><span class="tag">' + esc((c.code ? c.code + " · " : "") + K.count(c).toLocaleString("en-US")) + '</span><span class="name">' + esc(c.name) + "</span></a>";
  const groups = countries.map((co) => { const cs = cities.filter((c) => c.country === co); return '<section class="group"><h2>' + esc(co) + "<span>" + cs.length + '</span></h2><div class="tiles">' + cs.map(tile).join("") + "</div></section>"; }).join("\n");
  const links = [["/" + K.dir, K.Name + " map"], ["/" + KINDS[K.other].dir + "/cities", KINDS[K.other].hub], ["/transport", "Transport maps"]];
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: K.hub, description, isPartOf: { "@type": "WebSite", name: h.SITE.name, url: h.SITE.origin + "/" }, mainEntity: { "@type": "ItemList", itemListElement: cities.slice(0, 200).map((c, i) => ({ "@type": "ListItem", position: i + 1, url: h.url(path(K, c)), name: K.name + " in " + label(c) })) } },
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], ["Transport", h.url("/transport")], [K.Name, h.url("/" + K.dir)], ["By city", u]]),
  ] };
  return h.fill(h.tpl("category.html"), {
    MARK: h.MARK, HEAD: h.head({ title: seoTitle, description, path: "/" + K.dir + "/cities", jsonld, og: K.dir, ogAlt: K.hub + " on Earthdar" }), BRAND: h.BRAND, CATS: h.catTabs("transport"),
    NAME: esc(K.hub), DESC: esc(description),
    LINKS: '      <nav class="tabs" aria-label="' + esc(K.Name) + '">' + links.map(([href, t]) => '<a href="' + href + '"' + (href === "/" + K.dir + "/cities" ? ' aria-current="page"' : "") + ">" + esc(t) + "</a>").join("") + "</nav>",
    MENU: groups + '\n<p class="m">Counts are what volunteers have mapped on OpenStreetMap: community-mapped and incomplete. Data © ' + OSM + " (ODbL).</p>", EXTRA: "", FOOT: h.FOOT, TAIL: h.tail(true),
  });
}

/** every camera city page and hub: files [[file under public/, html]] and sitemap rows [[address, file, priority]] */
export function cameraPages(h) {
  const files = [], sitemap = [];
  for (const K of Object.values(KINDS)) {
    if (!list(K).length) continue;
    files.push([K.dir + "/cities.html", hubHtml(K, h)]); sitemap.push(["/" + K.dir + "/cities", K.dir + "/cities.html", "0.6"]);
    for (const c of list(K)) { const p = cityPage(K, c, h); files.push([p.path + ".html", h.renderMap(p.map)]); sitemap.push(["/" + p.path, p.path + ".html", "0.5"]); }
  }
  return { files, sitemap };
}

/** the strip of links under the two camera maps: the city hub and the cities with the most cameras */
export function cameraLinks(slug, linksHtml) {
  const K = Object.values(KINDS).find((k) => k.dir === slug);
  if (!K || !list(K).length) return "";
  return linksHtml([["/" + K.dir + "/cities", K.hub]].concat(list(K).slice(0, 5).map((c) => [path(K, c), label(c)])), "Cities");
}
