# About text of a map page (Joe, 2026-12-21; replaces the cited-article format of the same day)

Write as if teaching a complete-beginner adult how it works, in the voice of a person talking, with very clean grammar.

- 310 to 650 words, plain paragraphs, no headings, no citation marks, no figures panel. File: `content/articles/<slug>.json` = `headline`, `about` (blank line between paragraphs), `sources`.
- Sentences flow into each other and explain one idea at a time. No clipped beats, no strings of three, no "not X, it's Y", no "why X matters", no "actually/really".
- Everyday comparisons and few numbers; a technical word only with its plain meaning.
- Say how to read this map, where it can mislead, and what to do when safety is involved (follow local officials).
- Every fact must be supported by a source in the list or be common textbook knowledge; what the map does must match the code.
- `node tools/check-article.mjs --links` must print OK.
