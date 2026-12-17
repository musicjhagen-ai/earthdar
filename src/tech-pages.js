// "Technology and history": one article per technology or data source behind the maps, at /technology/<slug>, and their hub /technology/ (renamed 2026-12-17: every article is a deep dive with a dated history).
// In an article, a body string that starts with "## " is a section heading; every other string is a paragraph. The hub's own text is content/hubs/technology.json (src/hub-copy.js).
// The articles are JSON files in content/technology/<slug>.json (files that start with "_" are ignored; see the README of that folder for the fields).
// To add an article: put <slug>.json there and run `npm run build`. build-pages.mjs calls techPages(helpers) and techLinksFor(slug) (the "How it works" list
// on every map page that an article names in its "pages"). The pages are English only for now: /technology is not in the i18n SCOPE (i18n/config.mjs).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CATEGORIES, LAYERS, PAGES } from "./catalog.js";
import { esc } from "./events.js";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../content/technology");
const must = (ok, msg) => { if (!ok) throw new Error("content/technology: " + msg); };

function load() {
  if (!fs.existsSync(DIR)) return [];
  const out = [];
  for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith(".json") && (!x.startsWith("_") || (process.env.TECH_FIXTURE && x.startsWith("_fixture")))).sort()) {
    const a = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
    must(a.slug === f.replace(/\.json$/, "").replace(/^_fixture-/, "") || a.slug === f.replace(/\.json$/, ""), f + ": slug does not match the file name");
    for (const k of ["title", "seoTitle", "description", "summary"]) must(typeof a[k] === "string" && a[k], f + ": missing " + k);
    must(Array.isArray(a.body) && a.body.length, f + ": body must be a list of paragraphs");
    a.layers = a.layers || []; a.pages = a.pages || []; a.credits = a.credits || []; a.people = a.people || []; a.sources = a.sources || [];
    for (const id of a.layers) must(LAYERS[id], f + ": unknown layer " + id);
    a.pages = a.pages.filter((s) => PAGES.find((p) => p.slug === s));   // src/keep.js: a page that is cut drops out of the list; an article that no kept page names is cut too
    if (!a.pages.length) continue;
    out.push(a);
  }
  return out;
}
export const ARTICLES = load();
const link = (href, text) => '<a href="' + esc(href) + '" rel="noopener">' + esc(text) + "</a>";
const page = (slug) => PAGES.find((p) => p.slug === slug);

/** the "How it works" strip of a map page: links to the articles that name it; "" when none do */
export function techLinksFor(slug) {
  const list = ARTICLES.filter((a) => a.pages.includes(slug));
  if (!list.length) return "";
  return '<section class="part" id="how"><h2>How it works</h2><nav class="tabs" aria-label="How it works">' + list.map((a) => '<a href="/technology/' + esc(a.slug) + '">' + esc(a.title) + "</a>").join("") + "</nav></section>";
}

/** a simple category guess: the category of the first layer, else of the first page, else "More" */
function categoryOf(a) {
  const id = a.layers.find((l) => LAYERS[l] && LAYERS[l].cat) , pg = a.pages.map(page).find(Boolean);
  const slug = (id && LAYERS[id].cat) || (pg && pg.cat);
  const c = CATEGORIES.find((x) => x.slug === slug);
  return c ? c.name : "More";
}

function articleHtml(a, h) {
  const u = h.url("/technology/" + a.slug);
  const facts = [["Operator", a.operator ? esc(a.operator) : ""], ["Since", a.started ? esc(a.started) : ""], ["Website", a.website && a.website.url ? link(a.website.url, a.website.name || a.website.url) : ""]].filter((r) => r[1]);
  const factsHtml = facts.length ? '<table class="fc facts tc-facts"><tbody>' + facts.map(([k, v]) => '<tr><th scope="row">' + k + "</th><td>" + v + "</td></tr>").join("") + "</tbody></table>" : "";
  const cr = a.credits.map((c) => "<li>" + esc(c) + "</li>").concat(a.people.map((p) => "<li>" + esc(p.name) + (p.role ? ", " + esc(p.role) : "") + (p.source ? ' <span class="tc-src">(' + esc(p.source) + ")</span>" : "") + "</li>"));
  const maps = a.pages.map(page).filter(Boolean);
  const body = '<link rel="stylesheet" href="/css/tech.css">\n<div class="tc">' +
    factsHtml + '<div class="tc-body">' + a.body.map((t) => (t.startsWith("## ") ? "<h2>" + esc(t.slice(3)) + "</h2>" : "<p>" + esc(t) + "</p>")).join("") + "</div>" +
    (cr.length ? '<section class="part"><h2>Credits</h2><ul class="tc-list">' + cr.join("") + "</ul></section>" : "") +
    (maps.length ? '<section class="part"><h2>See it on the map</h2><nav class="tabs" aria-label="See it on the map">' + maps.map((p) => '<a href="/' + esc(p.slug) + '">' + esc(p.menu || p.title) + "</a>").join("") + "</nav></section>" : "") +
    (a.sources.length ? '<section class="part"><h2>Sources</h2><ol class="tc-list">' + a.sources.map((s) => "<li>" + link(s.url, s.title) + "</li>").join("") + "</ol></section>" : "") + "</div>";
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "Article", "@id": u + "#page", url: u, mainEntityOfPage: u, headline: a.title, description: a.description, inLanguage: "en",
      about: { "@type": "Thing", name: a.title, url: a.website && a.website.url ? a.website.url : undefined },
      author: { "@type": "Organization", name: h.SITE.name, url: h.SITE.origin + "/" }, publisher: { "@type": "Organization", name: h.SITE.name, url: h.SITE.origin + "/" },
      citation: a.sources.length ? a.sources.map((s) => ({ "@type": "CreativeWork", name: s.title, url: s.url })) : undefined },
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], ["Technology and history", h.url("/technology/")], [a.title, u]]),
  ] };
  return h.fill(h.tpl("category.html"), {
    MARK: h.MARK, HEAD: h.head({ title: a.seoTitle, description: a.description, path: "/technology/" + a.slug, type: "article", jsonld }), BRAND: h.BRAND, CATS: h.catTabs(null),
    NAME: esc(a.title), DESC: esc(a.summary), LINKS: '      <nav class="tabs" aria-label="Technology"><a href="/technology/">Technology and history</a></nav>', MENU: body, EXTRA: "", FOOT: h.FOOT, TAIL: h.tail(false),
  });
}

function hubHtml(h) {
  const u = h.url("/technology/"), groups = new Map();
  for (const a of ARTICLES) { const c = categoryOf(a); if (!groups.has(c)) groups.set(c, []); groups.get(c).push(a); }
  const order = CATEGORIES.map((c) => c.name).concat(["More"]).filter((n) => groups.has(n));
  const card = (a) => '<a class="tile" href="/technology/' + esc(a.slug) + '" title="' + esc(a.summary) + '"><span class="name">' + esc(a.title) + '</span><span class="tc-sum">' + esc(a.operator || "") + (a.started ? " · since " + esc(a.started) : "") + "</span></a>";
  const html = '<link rel="stylesheet" href="/css/tech.css">\n' + order.map((n) => '<section class="group"><h2>' + esc(n) + "<span>" + groups.get(n).length + '</span></h2><div class="tiles tc-tiles">' + groups.get(n).sort((x, y) => x.title.localeCompare(y.title)).map(card).join("") + "</div></section>").join("\n");
  const description = "The satellites, models and networks behind Earthdar's maps: how each one works, who runs it, and the history of how it came to be.";
  const jsonld = { "@context": "https://schema.org", "@graph": [
    { "@type": "CollectionPage", "@id": u + "#page", url: u, name: "Technology and history", description, isPartOf: { "@type": "WebSite", name: h.SITE.name, url: h.SITE.origin + "/" },
      mainEntity: { "@type": "ItemList", itemListElement: ARTICLES.map((a, i) => ({ "@type": "ListItem", position: i + 1, url: h.url("/technology/" + a.slug), name: a.title })) } },
    h.crumbsLd(u, [["Earthdar", h.SITE.origin + "/"], ["Technology and history", u]]),
  ] };
  return h.fill(h.tpl("category.html"), {
    MARK: h.MARK, HEAD: h.head({ title: "Technology and History Behind the Maps | Earthdar", description, path: "/technology/", jsonld }), BRAND: h.BRAND, CATS: h.catTabs(null),
    NAME: "Technology and history", DESC: esc(description), LINKS: "", MENU: html, TEXT: h.HUB_COPY && h.HUB_COPY.technology ? h.HUB_COPY.technology.html : "", EXTRA: "", FOOT: h.FOOT, TAIL: h.tail(false),
  });
}

/** every technology page: [[file under public/, html]] and the sitemap rows [[address, file, priority]] */
export function techPages(h) {
  const files = [], sitemap = [];
  if (!ARTICLES.length) return { files, sitemap };
  files.push(["technology/index.html", hubHtml(h)]); sitemap.push(["/technology/", "technology/index.html", "0.6"]);
  for (const a of ARTICLES) { const rel = "technology/" + a.slug + ".html"; files.push([rel, articleHtml(a, h)]); sitemap.push(["/technology/" + a.slug, rel, "0.6"]); }
  return { files, sitemap };
}
export const TECH_DIRS = ["technology"];
