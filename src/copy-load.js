// Page text written for one page each (content/copy/<slug>.json), laid over the shared text of src/seo.js by build-pages.mjs.
//   { "about": "paragraph\n\n## A heading\n\nparagraph ...", "faq": [["Question?", "Answer."], ...] }
// A line that starts with "## " becomes a heading inside the About section; a blank line starts a new paragraph.
// The About section of a page that has its own text opens by default (a page without it keeps the closed section).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DIR = path.join(path.dirname(fileURLToPath(import.meta.url)), "../content/copy");
export const OWN = new Set();   // slugs that have their own text

export function applyCopy(ABOUT, FAQ) {
  if (!fs.existsSync(DIR)) return;
  for (const f of fs.readdirSync(DIR).filter((x) => x.endsWith(".json")).sort()) {
    const slug = f.replace(/\.json$/, "");
    const c = JSON.parse(fs.readFileSync(path.join(DIR, f), "utf8"));
    if (typeof c.about !== "string" || c.about.length < 400) throw new Error("content/copy/" + f + ": about must be a string of real text");
    ABOUT[slug] = c.about;
    if (Array.isArray(c.faq) && c.faq.length) FAQ[slug] = c.faq;
    OWN.add(slug);
  }
}

/** the About text as HTML: paragraphs, and "## " lines as h3 headings */
export function aboutHtml(list, esc) {
  return list.flatMap((t) => String(t).split(/\n\s*\n/)).map((b) => (b.startsWith("## ") ? "<h3>" + esc(b.slice(3)) + "</h3>" : "<p>" + esc(b) + "</p>")).join("");
}
