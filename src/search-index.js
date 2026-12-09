// The site search index (public/search-index.json), read by public/js/site-search.js: one row for every English page the build writes,
// so the search box finds any map, hub, tool or city page. A row is [address, name, tag, extra search words].
// name: the page title up to its colon ("Earthquake Map"), or the whole title when many pages share that start ("Time Difference: London and New York City").
// extra: the rest of the title, and for a catalog map its menu label, keywords and layer titles (what the maps filter searches).

const SECTION_TAGS = {
  "radar": "Radar", "time": "Time", "time-difference": "Time", "sunrise-sunset": "Sunrise", "sky-tonight": "Sky", "fishing-times": "Fishing",
  "growing-zone": "Garden", "tap-water": "Water", "speed-cameras": "Cameras", "license-plate-cameras": "Cameras", "northern-lights": "Aurora",
  "southern-lights": "Aurora", "meteor-showers": "Meteors", "solar-eclipses": "Eclipse", "lunar-eclipses": "Eclipse", "satellite-passes": "ISS",
  "technology": "About",
};

const decode = (s) => s.replace(/&amp;/g, "&").replace(/&#39;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&nbsp;/g, " ");
const words = (s) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, " ").trim();

/** pages: [[rel, html]] as written (English only); returns the JSON text */
export function searchIndex(pages, { PAGES, LAYERS, CATEGORIES }) {
  const bySlug = new Map(PAGES.map((p) => [p.slug, p])), cats = new Set(CATEGORIES.map((c) => c.slug));
  const rows = [];
  for (const [rel, html] of pages) {
    if (!rel.endsWith(".html") || rel === "index.html" || rel === "404.html") continue;
    if (/<meta name="robots" content="[^"]*noindex/i.test(html)) continue;
    const slug = rel.replace(/\.html$/, "").replace(/\/index$/, ""), cat = bySlug.get(slug);
    if (cat && cat.hidden) continue;
    const m = /<title>([^<]*)<\/title>/.exec(html); if (!m) continue;
    const title = decode(m[1]).replace(/\s*[|–-]\s*Earthdar\s*$/, "").trim();
    const top = slug.split("/")[0];
    const tag = cat ? "Map" : cats.has(slug) ? "Maps" : slug.includes("/") ? (SECTION_TAGS[top] || "Page") : (SECTION_TAGS[top] || "Page");
    let extra = "";
    if (cat) extra = [cat.menu, cat.keywords, cat.layers.concat(cat.extras).map((id) => (LAYERS[id] ? LAYERS[id].title : "")).join(" ")].join(" ");
    rows.push({ u: "/" + slug, title, tag, extra });
  }
  // a title start that many pages share is not a name on its own
  const starts = new Map();
  for (const r of rows) { const s = r.title.split(": ")[0]; starts.set(s, (starts.get(s) || 0) + 1); }
  const out = rows.map((r) => {
    const [head, ...rest] = r.title.split(": ");
    const name = rest.length && starts.get(head) <= 3 ? head : r.title;
    const more = words((name === r.title ? "" : rest.join(" ")) + " " + r.extra);
    // keep only the words the name does not already hold, once each
    const have = new Set(words(name).split(" ")), extra = [...new Set(more.split(" ").filter((w) => w && !have.has(w)))].join(" ");
    return [r.u, name, r.tag, extra];
  });
  out.sort((a, b) => a[0].localeCompare(b[0]));
  return JSON.stringify(out);
}
