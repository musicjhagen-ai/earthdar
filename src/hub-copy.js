// The text of the hub pages and the home page (content/hubs/<slug>.json: weather, hazards, space, earth, home), shown on the page itself below the list of maps.
//   { "about": "## A heading\n\nparagraph with a [link](/radar) ...", "faq": [["Question?", "Answer."], ...] }
// "## " starts a heading, a blank line starts a paragraph, [label](/path) is a link. Every link must point at a page that is built (checked here, so no hub text can link to a
// page that was cut). The page copy of one map (content/copy/<slug>.json) is separate: it sits in that map's About section.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../content/hubs");

/** isTarget(href): true when the path is a page that is built. Returns { slug: { html, faq } }. */
export function loadHubCopy(isTarget, esc) {
  const out = {};
  if (!fs.existsSync(DIR)) return out;
  for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith(".json")).sort()) {
    const slug = f.replace(/\.json$/, ""), c = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
    if (typeof c.about !== "string" || c.about.length < 1500) throw new Error("content/hubs/" + f + ": about must be real text (at least 1,500 characters)");
    const link = (s) => esc(s).replace(/\[([^\]]+)\]\((\/[^)\s]*)\)/g, (m, label, href) => {
      if (!isTarget(href)) throw new Error("content/hubs/" + f + ": link to a page that is not built: " + href);
      return '<a href="' + href + '">' + label + "</a>";
    });
    const body = c.about.split(/\n\s*\n/).map((b) => (b.startsWith("## ") ? "<h2>" + esc(b.slice(3)) + "</h2>" : "<p>" + link(b) + "</p>")).join("");
    const faq = Array.isArray(c.faq) ? c.faq : [];
    const faqHtml = faq.length ? "<h2>Common questions</h2><dl class=\"faq\">" + faq.map(([q, a]) => "<dt>" + esc(q) + "</dt><dd>" + link(a) + "</dd>").join("") + "</dl>" : "";
    out[slug] = { html: '<section class="hub-text"><div class="hub-in">' + body + faqHtml + "</div></section>", faq };
  }
  return out;
}
