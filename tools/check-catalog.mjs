// Checks that the catalog (src/catalog.js) and the layer files (public/js/layers/*.js) agree, and that the built pages are current.
//   node tools/check-catalog.mjs        (npm run check; npm run deploy runs it)
// - every layer registered in a layer file is in the catalog, with the same cat, label and (where the file has one) title
// - every catalog layer is registered by the file LAYER_FILES says
// - public/*.html is what build-pages.mjs would write now (run `npm run build` when it is not)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { LAYERS, LAYER_FILES, PAGES, CATEGORIES } from "../src/catalog.js";
import { fateOf } from "../src/products.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const dir = path.join(root, "public/js/layers");
const problems = [];
const seen = {};
for (const [file, ids] of Object.entries(LAYER_FILES)) {
  const text = fs.readFileSync(path.join(dir, file + ".js"), "utf8");
  for (const id of ids) {
    const L = LAYERS[id];
    if (!L) { problems.push(file + ": " + id + " is not in the catalog"); continue; }
    seen[id] = file;
    // the line that holds the layer's id and its label
    const line = text.split("\n").find((l) => new RegExp('id: "' + id.replace(/[-]/g, "\-") + '",.*label: "').test(l));
    if (!line) { problems.push(file + ": no definition line for " + id); continue; }
    const get = (k) => (line.match(new RegExp("\\b" + k + ': "([^"]*)"')) || [])[1];
    if (get("label") !== L.label) problems.push(id + ": label in " + file + ' is "' + get("label") + '", catalog says "' + L.label + '"');
    if (get("cat") && get("cat") !== L.cat) problems.push(id + ": cat in " + file + ' is "' + get("cat") + '", catalog says "' + L.cat + '"');
    // field() and windLayer() definitions use title for the popup heading instead, so only register()/make() lines (they have a kind) are compared
    if (/kind: "/.test(line) && get("title") !== L.title) problems.push(id + ": title in " + file + ' is "' + get("title") + '", catalog says "' + L.title + '"');
  }
}
// the base map a layer or page opens on (public/js/basemaps.js ids)
for (const [id, L] of Object.entries(LAYERS)) if (L.base && !["streets", "light", "bright", "dark", "satellite"].includes(L.base)) problems.push(id + ": base " + L.base + " is not a base map (streets, light, bright, dark, satellite)");
for (const p of PAGES) if (p.base && !["streets", "light", "bright", "dark", "satellite"].includes(p.base)) problems.push(p.slug + ": base " + p.base + " is not a base map");
for (const id of Object.keys(LAYERS)) if (!seen[id]) problems.push(id + ": in the catalog but in no LAYER_FILES entry");
// every layer has its place in a product (src/products.js): a row of its own, a view or a source of one (or retired: Point Forecast)
{ const fate = fateOf(); for (const id of Object.keys(LAYERS)) if (!fate[id]) problems.push(id + ": in no product (src/products.js)"); for (const id of Object.keys(fate)) if (!LAYERS[id]) problems.push(id + ": in src/products.js but not in the catalog"); }
// layers registered in a file but missing from LAYER_FILES
for (const f of fs.readdirSync(dir)) {
  const name = f.replace(/\.js$/, "");
  if (!LAYER_FILES[name]) problems.push("layer file " + f + " is not in LAYER_FILES");
  const text = fs.readFileSync(path.join(dir, f), "utf8");
  for (const m of text.matchAll(/^\s*(?:Earthdar\.register\(\{|make\(\{|windLayer\(\{|field\(\{)\s*\n?\s*id: "([^"]+)"/gm)) if (!LAYERS[m[1]]) problems.push(f + ": " + m[1] + " is registered but not in the catalog");
}
{
  // every layer a page uses explains itself under the map (src/layer-info)
  const { LAYER_INFO } = await import("../src/layer-info/index.js");
  const used = new Set(); for (const p of PAGES) for (const id of p.layers.concat(p.extras)) used.add(id);
  for (const id of used) { const i = LAYER_INFO[id]; if (!i || !i.what || !i.from || !i.how) problems.push("src/layer-info: no what / from / how for the layer " + id); }
}
if (!problems.length) {
  const before = new Map(fs.readdirSync(path.join(root, "public")).filter((f) => /\.(html|xml|txt)$/.test(f)).map((f) => [f, fs.readFileSync(path.join(root, "public", f), "utf8")]));
  const out = execFileSync(process.execPath, [path.join(root, "build-pages.mjs")], { encoding: "utf8" });
  const stale = /(\d+) file\(s\) written/.exec(out);
  if (stale && Number(stale[1]) > 0 && !/sitemap/.test("")) {
    // the sitemap carries today's date, so only a page change counts
    const changed = [...before].filter(([f, t]) => fs.existsSync(path.join(root, "public", f)) ? fs.readFileSync(path.join(root, "public", f), "utf8") !== t : true).map(([f]) => f).filter((f) => f !== "sitemap.xml");
    if (changed.length) problems.push("built pages were out of date and have been rewritten: " + changed.join(", "));
  }
}
console.log(PAGES.length + " pages, " + CATEGORIES.length + " categories, " + Object.keys(LAYERS).length + " layers");
if (problems.length) { console.error("PROBLEMS:\n- " + problems.join("\n- ")); process.exit(1); }
console.log("catalog and layer files agree");
