# Brief: one magazine-grade science article per map page

Earthdar (earthdar.com) is a free site of live Earth maps. Under each map sits one article. Rewrite it as a feature a reader of a good science magazine would finish: specific, sourced, surprising, useful. Depth of a research review, prose of a magazine. American English.

Output, per page: `content/articles/<slug>.json` (UTF-8, LF, valid JSON)
{
  "headline": "a real magazine headline about the phenomenon, 5-12 words, not the page title, no colon formula",
  "dek": "one or two sentences that say what the reader will learn (max 220 characters)",
  "about": "the article. Paragraphs separated by a blank line; a line starting with '## ' is a heading. Citations are [1], [2] ... right after the claim, numbers = position in sources",
  "numbers": [["1.6 million km", "what it is, in under 90 characters", 3], ... 4 to 6 rows; the last value is the source number],
  "faq": [["Question?", "Answer, 1-4 sentences"], ... 5 to 7, questions people really search, not answered word for word in the article],
  "sources": [{"title": "", "publisher": "journal or agency (authors for a paper)", "year": 2019, "url": "https://..."}, ... 8 to 14]
}
Also `research/article-claims/<slug>.md`: a table | claim as written | source number | short supporting quote (under 15 words) | for every number, date, record, "first/largest" and causal claim.

The article: 1,700 to 2,300 words, 6 to 9 sections with specific headings (not "Introduction", "Conclusion", "How it works" on every page; vary structure from page to page). It should cover, in whatever order tells the story best:
- an opening with a concrete event, place or measurement (dated, sourced), not a definition;
- the physics or biology, with real quantities;
- how it is measured: the instruments, satellites, networks, models behind THIS map, their resolution, delay and known errors;
- what a careful reader can work out from the map: patterns to look for, how to read the colors, common misreadings;
- what research has found lately, including what is still uncertain or disputed;
- practical use: thresholds, decisions, safety guidance from the responsible agency.

Rules
1. Open every source yourself (WebFetch / WebSearch, or curl). Cite only what you read and what really supports the sentence. Prefer peer-reviewed papers (DOI links), agencies (NOAA, NASA, USGS, WMO, ECMWF, ESA, IPCC ...) and data documentation. No Wikipedia, blogs, content farms. At least 4 sources must be peer-reviewed papers or official technical documents. If a source will not open, do not cite it.
2. Facts about the map itself come from the code only: `src/catalog.js` (the page's entry), `src/layer-info/`, `src/products.js`, `public/js/layers/`, and the present text in `content/copy/<slug>.json` (or HUB_ABOUT / TRAIN_ABOUT in `src/sat-pages.js`). Verify against the layer file. Do not describe where buttons are or what they are called on screen (the controls are being redesigned); saying what the map can show is fine.
3. No invented people, quotes, tests, reviews, or experience ("we checked", "our scientists"). No hype, no "In today's world", no rhetorical question openers, no lists of three adjectives, no em dashes, no "not just X but Y". Do not restate the same point. Paraphrase; never copy sentences from a source.
4. Do not repeat text another page would also carry; stay on this page's own subject.
5. Units: metric first, US in brackets where useful. Write "United States" or "contiguous US", not "lower 48".
6. The text is one language only, plain characters; quotes inside the text are typographic. No HTML, no markdown other than "## " and [n].
7. Touch only your own files. No git, no builds, no deploys, no installs.

Before you finish run `node tools/check-article.mjs <slug> ...` and fix what it reports. Report back in under 12 lines: per page the word count, the number of sources, and anything you could not verify or found wrong in the present text or the map code.

## Style rules from Joe (2026-12-21): these are binding, headline and dek included
AI writing patterns that must not appear:
- "It's not X, it's Y", "X is not a Y, it is a Z", "not X but Y", "less X than Y" as a flourish. Say what the thing IS.
- A finished sentence with a comment tacked on: "..., and the gap matters", "..., and it's a big one", "..., and that is the point", "..., which is why it matters". End the sentence. If the second half carries a fact, give it its own sentence.
- "and each X has its Ys", "every X has its own Y", "each network has its own habits".
- "actual X", "actually", "really", "truly", "the real X" as emphasis.
- "what X actually does / means / measures / matters", "why X matters", "how X really works" in headings or sentences.
- Run-on sentences: two or three independent clauses strung together with "and", "but", "so" or commas. Aim for one main idea per sentence, at most about 25 words. Vary the length.
- Objects written as if alive: "The map wants", "The model thinks", "The beam goes blind", "Each data point gets its own color", "The atmosphere remembers". Use plain description: "Colors on this map show ...", "These measurements come together in ...".
Point at the thing in front of the reader: "This map shows", "These readings come from", "This layer combines". Avoid the detached "The map shows", "The page gives", "The layer has".
Headlines are plain, specific and concrete: name the subject and the finding, without a twist or a second clause that comments on the first.
