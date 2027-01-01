// node tools/units-first.mjs <slug> ...   turns "154 mm (6 inches)" into "6 inches (154 mm)" in the texts of content/articles/<slug>.json (never in the sources)
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const dir = path.join(path.dirname(fileURLToPath(import.meta.url)), "../content/articles");
const N = "-?\\d[\\d.,]*(?: (?:to|and) -?\\d[\\d.,]*)?", M = "mm|cm|m|km\\/h|km|°C|meters|kilometers|centimeters|millimeters|hectares|kilograms|kg|square kilometers|square km|sq km", I = "inches|inch|in|feet|ft|miles|mile|mph|°F|acres|pounds|square miles|sq mi";
const RE = new RegExp("(about |around |roughly |nearly |almost |over |some )?(?<![\\d.,])(" + N + ") ?(" + M + ") \\((about |around |roughly )?(" + N + ") ?(" + I + ")\\)", "g");
export const swap = (t) => t.replace(RE, (m, lead, a, mu, about, b, iu) => (lead || about || "") + b + (iu === "°F" ? "" : " ") + iu + " (" + a + (mu === "°C" ? "" : " ") + mu + ")")
  .replace(/(^|[.!?] |\n)(about|around|roughly|nearly|almost|over|some) (?=-?\d)/g, (m, s, w) => s + w[0].toUpperCase() + w.slice(1) + " ");
for (const slug of process.argv.slice(2)) {
  const p = path.join(dir, slug + ".json"), raw = fs.readFileSync(p, "utf8"), a = JSON.parse(raw); let n = 0;
  const f = (t) => { const r = swap(t); if (r !== t) n++; return r; };
  a.about = f(a.about);
  for (const s of a.sections || []) { s.text = f(s.text); if (s.table && s.table.rows) s.table.rows = s.table.rows.map((r) => r.map(f)); }
  if (a.facts) a.facts.items = a.facts.items.map((x) => x.map(f));
  if (n) fs.writeFileSync(p, JSON.stringify(a, null, 1) + "\n");
  console.log(slug, n + " text(s) changed");
}
