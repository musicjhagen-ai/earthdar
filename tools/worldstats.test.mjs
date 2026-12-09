// node --test tools/worldstats.test.mjs : the parsers of src/worldstats.js (ECB rates, State Department advisories) and a sanity check of the three data files
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseEcb, parseTitle, parseAdvisories, summary, isoDate, decode } from "../src/worldstats.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const data = (n) => JSON.parse(fs.readFileSync(path.join(root, "public/data/static", n), "utf8"));

const ECB = `<?xml version="1.0" encoding="UTF-8"?>
<gesmes:Envelope xmlns:gesmes="http://www.gesmes.org/xml/2002-08-01" xmlns="http://www.ecb.int/vocabulary/2002-08-01/eurofxref">
 <Cube><Cube time='2026-12-08'><Cube currency='USD' rate='1.0846'/><Cube currency='JPY' rate='174.25'/><Cube currency='GBP' rate='0.83490'/></Cube></Cube></gesmes:Envelope>`;

test("ECB XML to JSON", () => {
  const r = parseEcb(ECB);
  assert.deepEqual(r, { date: "2026-12-08", base: "EUR", rates: { USD: 1.0846, JPY: 174.25, GBP: 0.8349 }, source: "European Central Bank" });
  assert.throws(() => parseEcb("<html>nope</html>"));
});

test("advisory titles", () => {
  assert.deepEqual(parseTitle("Guatemala - Level 3: Reconsider Travel"), { name: "Guatemala", level: 3, label: "Reconsider Travel" });
  assert.deepEqual(parseTitle("Mexico Travel Advisory - Level 2: Exercise Increased Caution"), { name: "Mexico", level: 2, label: "Exercise Increased Caution" });
  assert.deepEqual(parseTitle("Switzerland  - Level 1: Exercise Normal Precautions"), { name: "Switzerland", level: 1, label: "Exercise Normal Precautions" });
  assert.equal(parseTitle("Haiti - Level 4: Do Not Travel").level, 4);
  assert.equal(parseTitle("Worldwide Caution"), null);
});

test("dates, entities and summaries", () => {
  assert.equal(isoDate("Wed, 02 Dec 2026"), "2026-12-02"); assert.equal(isoDate(""), "");
  assert.equal(decode("C&ocirc;te &amp; &#8217;x&nbsp;y"), "C&ocirc;te & ’x y");
  assert.equal(summary("Exercise normal precaution<p>in <b>Antigua and Barbuda.</b></p>\n<p>It is safe.</p><ul><li>skip</li></ul>"), "Exercise normal precaution in Antigua and Barbuda. It is safe.");
  const long = summary("<p>" + "word ".repeat(200) + "</p>", 100); assert.ok(long.length <= 101 && long.endsWith("…"));
});

const RSS = `<rss><channel><dc:date>2026-12-09T04:48:01Z</dc:date>
<item><title>Guatemala - Level 3: Reconsider Travel</title><link>https://travel.state.gov/content/tsg_aem/us/en/home/international-travel/travel-advisories/destination.gtm.html</link><pubDate>Tue, 01 Dec 2026</pubDate>
<description><![CDATA[Reconsider travel<p>to <b>Guatemala </b>due to <b>crime</b>.</p><ul><li>x</li></ul>]]></description></item>
<item><title>Tonga - Level 1: Exercise Normal Precautions</title><link>https://travel.state.gov/other.html</link><pubDate>Tue, 01 Dec 2026</pubDate><description>x</description></item>
<item><title>Haiti - Level 4: Do Not Travel</title><link>https://travel.state.gov/x/destination.hti.html</link><pubDate>Wed, 02 Dec 2026</pubDate><description><![CDATA[Do not travel]]></description></item></channel></rss>`;

test("advisory RSS to JSON", () => {
  const r = parseAdvisories(RSS);
  assert.equal(r.items.length, 2); assert.equal(r.updated, "2026-12-09T04:48:01Z");
  assert.deepEqual(r.items[0], { iso: "GTM", name: "Guatemala", level: 3, label: "Reconsider Travel", date: "2026-12-01", url: "https://travel.state.gov/content/tsg_aem/us/en/home/international-travel/travel-advisories/destination.gtm.html", text: "Reconsider travel to Guatemala due to crime." });
  assert.equal(r.items[1].iso, "HTI");
  assert.throws(() => parseAdvisories("<rss></rss>"));
});

test("data files agree with the map shapes", () => {
  const iso = new Set(data("atlas-countries.json").features.map((f) => f.properties.iso));
  const C = data("currencies.json");
  for (const [i, c] of Object.entries(C.countries)) { assert.ok(iso.has(i), i); assert.ok(c === "" || C.currencies[c], i + " " + c); }
  assert.equal(C.countries.FRA, "EUR"); assert.equal(C.countries.USA, "USD"); assert.equal(C.countries.JPN, "JPY"); assert.equal(C.countries.SEN, "XOF");
  assert.equal(C.currencies.EUR.ecb, true); assert.equal(C.currencies.XOF.ecb, false);
  const W = data("world-prices.json");
  assert.equal(W.license, "CC BY 4.0"); assert.ok(W.n > 190);
  assert.equal(W.d.USA.v, 100);
  for (const [i, x] of Object.entries(W.d)) { assert.ok(x.v > 0 && x.y >= 2000); assert.ok(iso.has(i) || ["PSE", "SSD", "XKX"].includes(i), i); }
});
