# Text of a page that comes back (Joe, 2026-12-31)

Joe: "each page must include interesting information on that area/country/city's climate and historical weather as well as 10 interesting weather/biome/climate facts related to that city/country. That could be anything including special species that only live there due to the climate, interesting weather phenomenon, notable climate scientists, marine events, etc"

The approved example is `content/articles/hong-kong-weather.json` with its evidence file `research/facts/hong-kong-weather.json`. Read both first, and `content/articles/radar.json` for the voice.

## The two files of a page
For the page `/x` write `content/articles/x.json`; for `/sky-tonight/mumbai` write `content/articles/sky-tonight/mumbai.json`. The evidence goes in `research/facts/` under the same name.

```json
{ "headline": "up to 14 words",
  "about": "90 to 420 words on what this map shows, how to read it and where it can mislead. Blank line between paragraphs.",
  "sections": [
    { "title": "Mumbai's climate", "text": "the year in plain words", "table": { "city": "mumbai", "cols": ["max", "min", "rain", "cloud"] } },
    { "title": "Weather history", "text": "records and notable events, with dates" } ],
  "facts": { "title": "10 weather facts about Mumbai", "items": [["A short first sentence.", "One to three more sentences."], ... exactly 10] },
  "sources": [{ "title": "...", "publisher": "...", "year": 2018, "url": "..." }] }
```
- The two sections together: 200 to 620 words. A fact: 22 to 80 words, its first sentence at most 20.
- Table: a city of `content/climate/normals.json` uses `{ "city", "cols" }` and its numbers come from there (cols: max, min, rain, cloud, sun). Anything else is written out: `{ "head": [...], "rows": [[...]], "note": "where the numbers are from" }`, temperatures as `66°F (18.7°C)`, rain as `1.3 in (33 mm)`. At most 5 columns with short heads: it must fit a phone.
- A page about one place has that place's climate. A world map has the climate story of its subject: which parts of the world, which seasons, what changed over time, with a table of numbers that belongs to it.
- Evidence: `{ "claims": [{ "for": "fact 1", "url": "...", "find": ["158.1", "midnight"] }, ...] }` with every fact, and every number, date or record in the sections ("climate", "history 1", ...). `find` = 2 to 5 single words or numbers that stand on that page word for word. Never a copied sentence.

## Facts
- A fact goes in only after you have opened a page that states it. Never from memory. No source, no fact.
- Good sources: national weather services, WMO, NOAA, NASA, universities, journals, museums, UNESCO, national parks, Britannica, big newspapers. Not Wikipedia (open the page it cites), not travel blogs, not content farms. The checker must be able to open the page; if it cannot, find another source.
- Five-year test: a fact must still be interesting in five years to a reader far away. An ordinary reading from last month's news (this week's high, a dam at 97 percent, a cold morning) fails. A record, a species, a wind with a name, a scientist, a place shaped by its climate passes. At most two facts on a page come from news of the last two years.
- Words an American reader may not know are turned into plain ones: lakh = 100,000, crore = 10 million, cusec = cubic feet per second.
- Mix them: records, strange weather, animals and plants that live there because of the climate, the sea, people who studied the weather, how people live with it. At most 3 records in the 10.
- Be careful with "only", "first", "largest", "most": use them only when the source says so and no newer source disagrees. "only lives here" claims are often out of date.
- A record gets its date and place. If a fact could change soon, say "as of 2026".
- The 10 facts say something new. An event, number or person that the sections above already told is used up, so choose another one (or take it out of the section).
- A written table must fit a phone: at most 5 columns, short cells (a number with its unit, or one to three words), months in full only in the first column.
- The history section is a small complete story with two or three dated events, not one line that stops.
- The bold first sentence of a fact never claims more than its source does.
- Sister pages (cities near each other, maps of one country) open differently and never explain the map in the same words.
- State a fact plainly. "NOAA says" or "according to" only where sources disagree or the number is an estimate, at most twice on a page.
- No fact that another page of this site already has. Your assignment says which angle is yours.

## Voice
Write as if teaching a complete-beginner adult, a person talking, with very clean grammar. Sentences that flow and explain one idea at a time.
- No "it's not X, it's Y". No tacked-on ", and it's ..." endings. No "each X has its own Y". No "actually", "really", "truly". No "why X matters". Say "this map", never "the map shows". No em dashes. No strings of clipped sentences. No lists of three for rhythm. Objects do not feel, want or decide.
- American English, dates as "July 4, 1999" (never "4 July 1999"), °F first with °C in brackets, inches and miles first with metric in brackets. Few numbers in a sentence.
- Never copy a sentence from a source. Use your own words throughout.
- What the map does must match its entry in `src/catalog.js` and its cards in `src/layer-info/`.
- When safety is involved, tell people to follow the local officials.

## Before you report
`node tools/check-article.mjs --links <slug>` and `node tools/check-facts.mjs <slug>` must both say OK for every page, and `node tools/check-facts.mjs --dupes` must list none of yours.
