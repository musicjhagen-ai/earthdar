// Tests for Today on Earth, the feeds and the bots:  node tools/today.test.mjs   (run `npm run build` first: it reads src/generated/shells.js)
// Part 1 src/today.js: the page, the archive, the feeds, the sitemap.  Part 2 the optional inputs (aurora, extremes).  Part 3 the post builders and the rules
// (never twice, caps).  Part 4 the collector.  Part 5 the whole bot (pipeline/social/post.mjs) against mock Bluesky and Mastodon servers on this computer:
// nothing leaves this machine, no account, no secret.
import test from "node:test";
import { WORKER_PAGES } from "../src/keep.js";
import assert from "node:assert/strict";
import http from "node:http";
import { execFile } from "node:child_process";
import { promisify } from "node:util";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, existsSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fillShell } from "../src/events.js";
import { SHELLS } from "../src/generated/shells.js";
import { dayPage, archivePage, todayFeed, eventsFeed, todaySitemap, digestSentences, headline, feedLinks } from "../src/today.js";
import { normalizeAurora, normalizeExtremes } from "../pipeline/digest/optional.mjs";
import { buildPost, graphemes, LIMIT, fitSentence } from "../pipeline/social/bluesky.mjs";
import { buildStatus, instanceUrl, idempotencyKey } from "../pipeline/social/mastodon.mjs";
import { quakeCandidate, stormCandidate, auroraCandidate, digestCandidate, HOUR } from "../pipeline/social/texts.mjs";
import { reasonToSkip, sortCandidates, begin, success, failure, emptyState, isDone, DEFAULT_CAPS } from "../pipeline/social/plan.mjs";
import { collect } from "../pipeline/social/collect.mjs";
import { PROFILE } from "../pipeline/social/profile.mjs";

const run = promisify(execFile);
const T0 = Date.parse("2027-03-10T12:00:00Z");   // a date with no meteor peak and no eclipse near it

/* ---------------------------------------------------------------- fixtures */
const quake = (o) => Object.assign({ id: "us" + Math.random().toString(36).slice(2, 8), time: T0 - 30 * 60e3, mag: 6.4, magType: "mww", place: "45 km SE of Kushiro, Japan", lat: 42.6, lon: 144.4, depth: 33, tsunami: 0, alert: "", felt: 0, mmi: 0, sig: 700, url: "https://earthquake.usgs.gov/earthquakes/eventpage/x", status: "reviewed" }, o, {});
const withSlug = (q) => { q.slug = new Date(q.time).toISOString().slice(0, 10) + "-m" + String(q.mag).replace(".", "-") + "-" + q.id; return q; };
const digest = (o) => Object.assign({
  v: 1, date: "2026-11-21", pub: "2026-11-22T00:23:00Z", updated: "2026-11-22T00:23:00Z", final: true,
  quakes: { n45: 15, n5: 4, n6: 2, list: [{ id: "a", t: Date.parse("2026-11-21T09:42:00Z"), m: 6.8, place: "105 km NE of Lospalos, Timor Leste", lat: -7.9, lon: 127.5, d: 132, slug: "2026-11-21-m6-8-lospalos-timor-leste", u: "https://earthquake.usgs.gov/x" }, { id: "b", t: Date.parse("2026-11-21T10:45:00Z"), m: 5.9, place: "238 km SW of Yanglong, China", lat: 33, lon: 94, d: 10, u: "https://earthquake.usgs.gov/y" }] },
  storms: [{ key: "SP072026", name: "Xavier", slug: "xavier", year: 2026, basin: "SP", kt: 110, lat: -11.9, lon: -165.6, active: false, isNew: false, up: 3 }],
  sky: { moon: { phase: "Waxing gibbous", lit: 0.87 }, phases: [], next: [{ name: "Full Moon", t: "2026-11-24T14:54:00Z" }], meteors: [{ slug: "leonids-2026", name: "Leonids", st: "active", peak: "2026-11-17T22:00:00Z", zhr: 15, end: "11-30" }], eclipses: [{ kind: "solar", id: "2027-02-06", type: "Annular", t: "2027-02-06T15:59:00Z", when: "next" }] },
}, o);
const index = () => ({ v: 1, updated: "2026-12-04T00:41:00Z", latest: "2026-12-04", days: [{ d: "2026-12-03", h: "M5.7 Adak, Alaska", t: "M5.7", s: "5 earthquakes of magnitude 5 or more.", f: 1 }, { d: "2026-12-02", h: "M5.4 Tobelo", t: "M5.4", s: "x", f: 1 }, { d: "2025-12-31", h: "old", t: "", f: 1 }] });
const xmlOk = (s) => {   // a small well-formedness check: tags nest, attributes are quoted, entities are the five of XML or numeric
  assert.ok(s.startsWith("<?xml"), "xml declaration");
  const stack = [];
  for (const m of s.replace(/<\?xml[^>]*\?>/, "").matchAll(/<(\/?)([A-Za-z][\w:-]*)((?:\s+[\w:-]+="[^"<]*")*)\s*(\/?)>|([^<]+)/g)) {
    if (m[5] !== undefined) { assert.ok(!/&(?!(amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);)/i.test(m[5]), "bad entity in: " + m[5].slice(0, 60)); continue; }
    if (m[4]) continue;
    if (m[1]) assert.equal(stack.pop(), m[2], "closing tag " + m[2]); else stack.push(m[2]);
  }
  assert.equal(stack.length, 0, "unclosed tags");
};

/* ---------------------------------------------------------------- 1. the page, the archive, the feeds */
test("day page: fills the shell, no leftover tokens, title and description within the limits, JSON-LD parses", () => {
  const cases = [digest(), digest({ window: 24, final: false, date: "2026-12-04" }), digest({ quakes: { n45: 0, n5: 0, n6: 0, list: [] }, storms: [], sky: { moon: { phase: "New Moon", lit: 0 }, phases: [{ name: "New Moon", t: "2026-12-09T00:52:00Z" }], next: [], meteors: [], eclipses: [] } }),
    digest({ aurora: { kp: 6.3, g: 2, state: "Storm watch", url: "/aurora" }, extremes: [{ label: "Hottest", value: "47.2 °C", place: "Marble Bar, Australia" }], launches: [{ name: "Starship Flight 12 | Starship", t: "2026-12-05T01:00:00Z", by: "SpaceX", pad: "Starbase" }] }),
    digest({ quakes: { n45: 3, n5: 1, n6: 1, list: [{ id: "z", t: Date.parse("2026-11-21T09:42:00Z"), m: 7.9, place: "Kermadec Islands, New Zealand", lat: -30, lon: -178, d: 33, u: "https://x" }] }, storms: [1, 2, 3, 4].map((i) => ({ key: "K" + i, name: "Long-Name-Storm-" + i, slug: "s" + i, year: 2026, basin: "WP", kt: 140, lat: 10 + i, lon: 130 + i, active: true, isNew: i === 1, up: i === 2 ? 4 : undefined })) })];
  for (const d of cases) {
    const v = dayPage(d, index());
    assert.ok(v.SEOTITLE.length <= 60, v.SEOTITLE); assert.ok(v.DESC.length <= 155, v.DESC);
    const html = fillShell(SHELLS.today, v, ["LD"], ["LINKS", "MENU"]);
    assert.ok(!/@@/.test(html), "token left");
    assert.ok(!/undefined|NaN|\[object/.test(html.replace(/<script[\s\S]*?<\/script>/g, "")), "undefined in the page");
    const ld = JSON.parse(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/.exec(html)[1]);
    assert.ok(Array.isArray(ld["@graph"]) && ld["@graph"].length === 2);
    assert.equal((html.match(/<h1>/g) || []).length, 1);
    if (WORKER_PAGES.todayPages) assert.match(html, /<link rel="alternate" type="application\/atom\+xml" title="Today on Earth" href="https:\/\/earthdar\.com\/feeds\/today\.xml">/);   // 2026-12-16: the Today pages and their feed are off (src/keep.js)
    assert.match(html, /href="\/css\/today\.css"/);
    assert.match(html, new RegExp('<link rel="canonical" href="https://earthdar.com/' + v.PATH + '">'));
  }
  assert.equal(dayPage(cases[1], index()).PATH, "today");
  assert.equal(dayPage(cases[0], index()).PATH, "today/2026-11-21");
});
test("day page: aurora and extremes parts appear only when the digest has them", () => {
  const a = dayPage(digest(), index()).MENU, b = dayPage(digest({ aurora: { kp: 5, g: 1, state: null, url: null }, extremes: [{ label: "Windiest", value: "118 km/h", place: "" }] }), index()).MENU;
  assert.ok(!/id="aurora"|id="extremes"|id="launches"/.test(a));
  assert.match(b, /id="aurora"/); assert.match(b, /id="extremes"/);
  assert.ok(!/G1 \(minor\)<\/td>.*Status/.test(b));
});
test("sentences: facts only, short, and the lede never repeats a storm", () => {
  const d = digest({ window: 24, final: false, storms: [{ key: "K", name: "Bertrand", slug: "bertrand", year: 2026, basin: "SI", kt: 50, lat: -5.8, lon: 89.2, active: true, isNew: true }] });
  const s = digestSentences(d);
  assert.match(s[0], /^2 earthquakes of magnitude 6 or more in the last 24 hours, the largest M6\.8, 105 km northeast of Lospalos, Timor Leste\.$/);
  assert.equal(s.filter((x) => /Bertrand/.test(x)).length, 1);
  for (const x of s) assert.ok(x.length < 200, x);
  assert.match(headline(digest()), /^M6\.8 Lospalos, Timor Leste · 1 storm$/);
});
test("archive: tiles by month, a year tab per year, years other than the newest have their own address", () => {
  const a = archivePage(index()), b = archivePage(index(), 2025);
  assert.equal(a.PATH, "today/archive"); assert.equal(b.PATH, "today/archive/2025");
  assert.match(a.MENU, /December 2026/); assert.ok(!/2025-12-31|Dec 31/.test(a.MENU)); assert.match(b.MENU, /December 2025/);
  assert.match(a.LINKS, /aria-current="page">2026</); assert.ok(a.SEOTITLE.length <= 60 && a.DESC.length <= 155);
  fillShell(SHELLS.today, a, ["LD"], ["LINKS", "MENU"]);
});
test("today feed: finished days only, newest first, Atom well formed, unique ids", () => {
  const idx = index(); idx.days.push({ d: "2026-12-04", h: "not finished", t: "", s: "x", f: 0 });
  const x = todayFeed(idx); xmlOk(x);
  assert.equal((x.match(/<entry>/g) || []).length, 3); assert.ok(!/not finished|2026-12-04<\/id>/.test(x));
  assert.ok(x.indexOf("2026-12-03") < x.indexOf("2026-12-02"));
  xmlOk(todayFeed({ days: [] }));
});
test("events feed: the newest pages of both kinds, escapes & < > and odd characters", () => {
  const quakes = [withSlug(quake({ time: T0 - 3 * HOUR, mag: 6.1, place: "5 km N of A & B <C>, Perú" })), withSlug(quake({ time: T0 - 9 * HOUR }))];
  const storms = [{ key: "K", year: 2026, slug: "bertrand", name: "Bertrand", basin: "SI", start: "2027-03-10T11:00:00Z", peakKt: 50 }];
  const x = eventsFeed(storms, quakes); xmlOk(x);
  assert.equal((x.match(/<entry>/g) || []).length, 3);
  assert.ok(x.indexOf("Bertrand") < x.indexOf("M6.1"), "newest first");
  assert.match(x, /A &amp; B &lt;C&gt;/);
  const many = Array.from({ length: 80 }, (_, i) => withSlug(quake({ time: T0 - i * HOUR, id: "q" + i })));
  assert.equal((eventsFeed([], many).match(/<entry>/g) || []).length, 40);
});
test("sitemap and feed links", () => {
  const x = todaySitemap(index()); xmlOk(x);
  assert.match(x, /<loc>https:\/\/earthdar\.com\/today<\/loc>/); assert.match(x, /today\/archive\/2025/); assert.match(x, /today\/2026-12-03/);
  for (const p of ["/", "/hurricanes", "/hurricanes/2026/bertrand", "/earthquakes", "/earthquakes/significant", "/today", "/today/2026-12-03", "/@@PATH@@"]) assert.equal(feedLinks(p).length, WORKER_PAGES.todayPages ? (WORKER_PAGES.eventPages ? 2 : 1) : 0, p);   // 2026-12-16: the feed of the quake and storm pages is off with them (src/keep.js)
  for (const p of ["/radar", "/meteor-showers/perseids-2027", "/aurora"]) assert.equal(feedLinks(p).length, 0, p);
});

/* ---------------------------------------------------------------- 2. the optional inputs */
test("aurora input: tolerant of field names, G from Kp, stale or empty = nothing", () => {
  const now = new Date().toISOString();
  assert.deepEqual(normalizeAurora({ updated: now, kp: 6.33, state: "Storm watch", url: "/aurora" }), { kp: 6.3, g: 2, state: "Storm watch", url: "/aurora" });
  assert.equal(normalizeAurora({ updatedAt: now, kpNow: 4 }).g, 0);
  assert.equal(normalizeAurora({ time: now, forecast: { kp: 8 } }).g, 4);
  assert.equal(normalizeAurora({ updated: now, kp: 7, g: 3 }).g, 3);
  assert.equal(normalizeAurora({ updated: new Date(Date.now() - 20 * HOUR).toISOString(), kp: 7 }), null);
  assert.equal(normalizeAurora({ updated: now, url: "https://evil.example/x", kp: 5 }).url, null);
  for (const bad of [null, undefined, {}, [], "x", 5, { updated: now }]) assert.equal(normalizeAurora(bad), null);
});
test("extremes input: a list, items, or one entry per record; at most 6; garbage = nothing", () => {
  const now = new Date().toISOString();
  assert.deepEqual(normalizeExtremes([{ label: "hottest", value: 47.24, unit: "°C", place: "Marble Bar" }]), [{ label: "Hottest", value: "47.2 °C", place: "Marble Bar", url: undefined }]);
  assert.equal(normalizeExtremes({ items: [{ title: "Coldest", text: "-41 °C", city: "Oymyakon" }] })[0].place, "Oymyakon");
  const byKey = normalizeExtremes({ updated: now, hottest: { value: 40, unit: "°C", place: { name: "X" } }, windiest: { value: 100, unit: "km/h", place: "Y" } });
  assert.deepEqual(byKey.map((x) => x.label + "=" + x.value + "@" + x.place), ["Hottest=40 °C@X", "Windiest=100 km/h@Y"]);
  assert.equal(normalizeExtremes(Array.from({ length: 10 }, (_, i) => ({ label: "L" + i, value: i }))).length, 6);
  assert.equal(normalizeExtremes({ updated: new Date(Date.now() - 30 * HOUR).toISOString(), hottest: { value: 40 } }), null);
  for (const bad of [null, {}, [], "x", [{}], [{ label: "a" }]]) assert.equal(normalizeExtremes(bad), null);
});

/* ---------------------------------------------------------------- 3. the posts and the rules */
test("bluesky post: facets are UTF-8 byte offsets, 300 grapheme limit, link card", () => {
  const c = quakeCandidate(withSlug(quake({ mag: 6.6, place: "13 km WSW of Río Grande, Panamá", time: T0 })));
  const r = buildPost(c, "2027-03-10T12:00:00.000Z", { $type: "blob", ref: "x" }), bytes = new TextEncoder().encode(r.text);
  const slice = (f) => new TextDecoder().decode(bytes.slice(f.index.byteStart, f.index.byteEnd));
  assert.equal(slice(r.facets[0]), c.url.replace("https://", "")); assert.equal(r.facets[0].features[0].uri, c.url);
  assert.equal(slice(r.facets[1]), "#Earthquake"); assert.equal(r.facets[1].features[0].tag, "Earthquake");
  assert.ok(r.text.includes("Río Grande") && bytes.length > r.text.length, "non-ASCII shifts byte offsets");
  assert.equal(r.embed.external.uri, c.url); assert.equal(r.embed.external.title, c.title); assert.ok(r.embed.external.thumb);
  assert.deepEqual(r.langs, ["en"]);
  const long = buildPost({ ...c, text: "Word ".repeat(120) }, "x"); assert.ok(graphemes(long.text) <= LIMIT);
  assert.ok(long.text.endsWith(c.url.replace("https://", "") + " #Earthquake"));
  assert.equal(fitSentence("short", 100), "short");
});
test("mastodon status: the address counts 23, the sentence is shortened to fit, host names are checked", () => {
  const c = { text: "x ".repeat(400), url: "https://earthdar.com/earthquakes/2027-03-10-m6-4-kushiro-japan", tag: "Earthquake" };
  const s = buildStatus(c, 500, 23);
  assert.ok(graphemes(s) - graphemes(c.url) + 23 <= 500); assert.ok(s.endsWith("\n\n" + c.url + "\n\n#Earthquake"));
  assert.equal(instanceUrl("https://Mastodon.social/"), "https://Mastodon.social"); assert.equal(instanceUrl("mastodon.social"), "https://mastodon.social");
  for (const bad of ["", "evil.com/path", "a b.com", "http://x", "mastodon", "-a.com", "user@evil.com"]) assert.throws(() => instanceUrl(bad), bad);
  assert.equal(idempotencyKey("quake:1", "https://a.b"), idempotencyKey("quake:1", "https://a.b")); assert.notEqual(idempotencyKey("quake:1", "https://a.b"), idempotencyKey("quake:2", "https://a.b"));
});
test("profiles fit: bluesky bio 256, mastodon bio 500, fields 255, no person named", () => {
  assert.ok(graphemes(PROFILE.bluesky) <= 256, String(graphemes(PROFILE.bluesky))); assert.ok(graphemes(PROFILE.mastodon) <= 500);
  for (const [k, v] of PROFILE.fields) assert.ok(k.length <= 255 && v.length <= 255);
  assert.ok(!/joe|hagen/i.test(JSON.stringify(PROFILE)));
});
test("texts: facts in plain American English, no emoji, every kind fits Bluesky", () => {
  const q = quakeCandidate(withSlug(quake({ mag: 5.6, alert: "orange", place: "off the coast of Northern California" })));
  assert.match(q.text, /^M5\.6 earthquake off the coast of Northern California on Mar 10 at 11:30 UTC, 33 km deep\. USGS alert level: orange\.$/);
  const track = [[-60, 15, 40, 1004, "2027-03-10T06:00:00Z"], [-61, 15.5, 100, 970, "2027-03-10T12:00:00Z"]];
  const st = { key: "AL012027", id: "AL012027", name: "Melissa", slug: "melissa", year: 2027, basin: "NA", src: ["NHC"], start: track[0][4], end: track[1][4], peakKt: 100, track, active: true };
  const named = stormCandidate(st, "named", T0), cat = stormCandidate(st, "cat", T0);
  assert.match(named.text, /^Hurricane Melissa has formed in the North Atlantic and is already Category 3: winds 115 mph \(100 kt\), pressure 970 mb\.$/);
  assert.deepEqual(named.marks, ["storm:AL012027:cat3"]); assert.equal(cat.key, "storm:AL012027:cat3"); assert.match(cat.text, /is now Category 3 in the North Atlantic/);
  assert.equal(auroraCandidate({ kp: 7, g: 3, state: null, url: null }, T0).text, "Aurora alert: Kp 7, a G3 (strong) geomagnetic storm.");
  const dg = digestCandidate(digest({ window: 24, final: false, date: "2027-03-10" }), index(), T0);
  assert.match(dg.text, /^Today on Earth, Mar 10: 2 M6\+ earthquakes, the largest M6\.8 near Lospalos, Timor Leste; Moon 87% lit\.$/);
  for (const c of [q, named, cat, dg]) { assert.ok(graphemes(buildPost(c, "x").text) <= LIMIT); assert.ok(!/\p{Extended_Pictographic}/u.test(c.text)); assert.ok(c.url.startsWith("https://earthdar.com/")); assert.ok(c.title && c.desc); }
});
test("rules: never twice, caps per hour and per day, too old, priorities, the baseline", () => {
  const st = emptyState(), c = (key, o) => Object.assign({ key, kind: "quake", prio: 20, t: T0 - 10 * 60e3, maxAgeH: 6, text: "x", url: "https://earthdar.com/x" }, o);
  const caps = { perHour: 2, perDay: 3 };
  assert.equal(reasonToSkip(st, "bluesky", c("a"), T0, caps), null);
  begin(st, "bluesky", c("a"), T0); success(st, "bluesky", c("a"), T0, "ref");
  assert.equal(reasonToSkip(st, "bluesky", c("a"), T0, caps), "already posted");
  assert.equal(reasonToSkip(st, "mastodon", c("a"), T0, caps), null, "platforms are separate");
  begin(st, "bluesky", c("b"), T0); success(st, "bluesky", c("b"), T0, "ref");
  assert.match(reasonToSkip(st, "bluesky", c("c"), T0, caps), /hour cap 2/);
  assert.equal(reasonToSkip(st, "bluesky", c("c", { t: T0 + 55 * 60e3 }), T0 + 61 * 60e3, caps), null);
  begin(st, "bluesky", c("c"), T0 + 61 * 60e3); success(st, "bluesky", c("c"), T0 + 61 * 60e3, "r");
  assert.match(reasonToSkip(st, "bluesky", c("d", { t: T0 + 2 * HOUR }), T0 + 2 * HOUR, caps), /day cap 3/);
  assert.equal(reasonToSkip(st, "bluesky", c("d", { t: T0 + 2 * HOUR }), T0 + 25 * HOUR, caps), "too old (6 h)");
  assert.equal(reasonToSkip(emptyState(), "bluesky", c("e", { t: T0 - 7 * HOUR }), T0, caps), "too old (6 h)");
  assert.equal(reasonToSkip(emptyState(), "bluesky", c("e", { t: T0 + HOUR }), T0, caps), "in the future");
  // a refused post gives its slot back and may be tried 3 times; an unknown outcome (pending) is never tried again
  const s2 = emptyState(); begin(s2, "bluesky", c("f"), T0); failure(s2, "bluesky", c("f"), T0);
  assert.equal(s2.sent.bluesky.length, 0); assert.equal(reasonToSkip(s2, "bluesky", c("f"), T0, caps), null);
  for (let i = 0; i < 2; i++) { begin(s2, "bluesky", c("f"), T0 + i + 1); failure(s2, "bluesky", c("f"), T0 + i + 1); }
  assert.equal(reasonToSkip(s2, "bluesky", c("f"), T0, caps), "gave up after 3 tries");
  const s3 = emptyState(); begin(s3, "mastodon", c("g"), T0);
  assert.equal(reasonToSkip(s3, "mastodon", c("g"), T0 + 60e3, caps), "already posted");
  // marks and the done test of the collector
  const s4 = emptyState(); begin(s4, "bluesky", c("storm:X:named", { marks: ["storm:X:cat3"] }), T0);
  assert.ok(isDone(s4, "storm:X:cat3", ["bluesky", "mastodon"]), "a mark is done for every platform"); assert.ok(!isDone(s4, "storm:X:named", ["bluesky", "mastodon"]));
  assert.deepEqual(sortCandidates([c("m", { prio: 40 }), c("n", { prio: 10, t: 1 }), c("o", { prio: 10, t: 5 }), c("o", { prio: 10 })]).map((x) => x.key), ["o", "n", "m"]);
  assert.deepEqual(DEFAULT_CAPS, { perHour: 2, perDay: 8 });
});

/* ---------------------------------------------------------------- 4. the collector */
const fakeStore = (data) => ({ kind: "test", get: async (k) => (k in data ? structuredClone(data[k]) : null), put: async (k, v) => void (data[k] = structuredClone(v)) });
test("collector: M6+ and strongly felt M5 only, storms after the baseline, aurora and digest only when there is something", async () => {
  const big = withSlug(quake({ mag: 6.2 })), felt = withSlug(quake({ mag: 5.4, felt: 900, time: T0 - 5 * HOUR })), orange = withSlug(quake({ mag: 5.1, alert: "orange", time: T0 - 2 * HOUR })), quiet = withSlug(quake({ mag: 5.8, time: T0 - HOUR })), old = withSlug(quake({ mag: 6.9, time: T0 - 30 * HOUR }));
  const data = { "events/quakes/index.json": { quakes: [big, felt, orange, quiet, old].map(({ id, slug, time, mag, place, lat, lon, depth }) => ({ id, slug, time, mag, place, lat, lon, depth })) } };
  for (const q of [big, felt, orange, quiet, old]) data["events/quakes/e/" + q.slug + ".json"] = q;
  const track = (kt) => [[-60, 15, 40, 1004, "2027-03-10T00:00:00Z"], [-61, 15.5, kt, 990, "2027-03-10T11:00:00Z"]];
  const storm = (kt) => ({ key: "AL012027", id: "AL012027", name: "Melissa", slug: "melissa", year: 2027, basin: "NA", src: ["NHC"], start: "2027-03-10T00:00:00Z", end: "2027-03-10T11:00:00Z", peakKt: kt, track: track(kt), active: true });
  data["events/storms/index.json"] = { storms: [storm(40)] }; data["events/storms/2027/melissa.json"] = storm(40);
  const cfg = { platforms: ["bluesky"], digest: false, digestHour: 14, auroraMinG: 1 }, state = emptyState();
  let r = await collect({ store: fakeStore(data), now: T0, state, cfg });
  assert.equal(r.baseline, true); assert.deepEqual(r.baseKeys, ["storm:AL012027:named"]);
  assert.deepEqual(r.candidates.map((c) => c.key).sort(), ["quake:" + big.id, "quake:" + felt.id, "quake:" + orange.id].sort(), "the quiet M5.8 and the 30 hour old M6.9 are not told");
  // after the baseline: the storm is known; a hurricane later is a new category
  state.baseline = "x"; for (const k of r.baseKeys) state.posts[k] = { t: T0, base: 1 };
  data["events/storms/index.json"] = { storms: [storm(100)] }; data["events/storms/2027/melissa.json"] = storm(100);
  r = await collect({ store: fakeStore(data), now: T0, state, cfg });
  assert.deepEqual(r.candidates.filter((c) => c.kind === "storm").map((c) => c.key), ["storm:AL012027:cat3"]);
  begin(state, "bluesky", r.candidates.find((c) => c.kind === "storm"), T0);
  assert.equal((await collect({ store: fakeStore(data), now: T0, state, cfg })).candidates.filter((c) => c.kind === "storm").length, 0, "a told category is not told again");
  // a brand-new storm after the baseline is told as named
  data["events/storms/index.json"].storms.push({ ...storm(45), key: "AL022027", slug: "nate", name: "Nate" }); data["events/storms/2027/nate.json"] = { ...storm(45), key: "AL022027", id: "AL022027", slug: "nate", name: "Nate" };
  assert.deepEqual((await collect({ store: fakeStore(data), now: T0, state, cfg })).candidates.filter((c) => c.kind === "storm").map((c) => c.key), ["storm:AL022027:named"]);
  // aurora: nothing without its file, a candidate with it, once per level and day
  assert.ok(!(await collect({ store: fakeStore(data), now: T0, state, cfg })).candidates.some((c) => c.kind === "aurora"));
  data["aurora/alert.json"] = { updated: new Date().toISOString(), now: { kp: 6.5 } };
  const withA = await collect({ store: fakeStore(data), now: Date.now(), state, cfg });
  assert.equal(withA.candidates.filter((c) => c.kind === "aurora").length, 1);
  // digest: off, too early, then due
  data["today/latest.json"] = digest({ window: 24, final: false, date: "2027-03-10" }); data["today/index.json"] = index();
  assert.ok(!(await collect({ store: fakeStore(data), now: T0, state, cfg })).candidates.some((c) => c.kind === "digest"));
  const on = { ...cfg, digest: true };
  assert.ok(!(await collect({ store: fakeStore(data), now: T0, state, cfg: on })).candidates.some((c) => c.kind === "digest"), "12:00 is before 14:00");
  assert.ok((await collect({ store: fakeStore(data), now: T0 + 2 * HOUR, state, cfg: on })).candidates.some((c) => c.key === "digest:2027-03-10"));
});

/* ---------------------------------------------------------------- 5. the whole bot against mock servers */
function mockServer() {
  const log = { bsky: [], masto: [], idem: [] }, mode = { bsky: "ok", botFlag: true };
  const srv = http.createServer((req, res) => {
    let body = ""; req.on("data", (d) => (body += d)); req.on("end", () => {
      const send = (code, o) => { res.writeHead(code, { "content-type": "application/json" }); res.end(JSON.stringify(o)); };
      const u = req.url;
      if (u.endsWith("createSession")) return send(200, { accessJwt: "jwt", did: "did:plc:test", handle: "earthdar.test" });
      if (u.endsWith("createRecord")) {
        if (mode.bsky === "drop") return req.socket.destroy();
        if (mode.bsky === "500") return send(500, { error: "InternalServerError", message: "boom" });
        const b = JSON.parse(body); log.bsky.push(b.record); return send(200, { uri: "at://did:plc:test/app.bsky.feed.post/" + log.bsky.length, cid: "c" });
      }
      if (u === "/api/v1/accounts/verify_credentials") return send(200, { acct: "earthdar", bot: mode.botFlag });
      if (u === "/api/v2/instance") return send(200, { configuration: { statuses: { max_characters: 500, characters_reserved_per_url: 23 } } });
      if (u === "/api/v1/statuses") { const b = JSON.parse(body); log.masto.push(b); log.idem.push(req.headers["idempotency-key"]); return send(200, { id: String(log.masto.length), url: "http://x/@earthdar/" + log.masto.length }); }
      send(404, { error: "no" });
    });
  });
  return new Promise((ok) => srv.listen(0, "127.0.0.1", () => ok({ srv, log, mode, port: srv.address().port })));
}
async function bot(dir, port, args = [], extraEnv = {}) {
  const env = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot, BLUESKY_HANDLE: "earthdar.test", BLUESKY_APP_PASSWORD: "app-pass", BLUESKY_SERVICE: "http://127.0.0.1:" + port, MASTODON_INSTANCE: "127.0.0.1:" + port, MASTODON_TOKEN: "tok", ...extraEnv };
  try { const r = await run(process.execPath, ["pipeline/social/post.mjs", "--dir", dir, "--no-fetch", ...(args.includes("--now") ? [] : ["--now", new Date(T0).toISOString()]), ...args], { env, cwd: process.cwd() }); return { code: 0, out: r.stdout + r.stderr }; } catch (e) { return { code: e.code, out: (e.stdout || "") + (e.stderr || "") }; }
}
test("the bot end to end: baseline, posting, never twice, caps, retries, unknown outcome, bot flag", async () => {
  const dir = mkdtempSync(join(tmpdir(), "earthdar-social-")), m = await mockServer();
  try {
    const put = (k, v) => { mkdirSync(join(dir, k, ".."), { recursive: true }); writeFileSync(join(dir, k), JSON.stringify(v)); };
    const qs = [withSlug(quake({ mag: 6.5, id: "q1", time: T0 - 20 * 60e3 })), withSlug(quake({ mag: 6.1, id: "q2", time: T0 - 25 * 60e3 })), withSlug(quake({ mag: 6.0, id: "q3", time: T0 - 30 * 60e3 }))];
    put("events/quakes/index.json", { quakes: qs.map(({ id, slug, time, mag, place, lat, lon, depth }) => ({ id, slug, time, mag, place, lat, lon, depth })) });
    for (const q of qs) put("events/quakes/e/" + q.slug + ".json", q);
    put("events/storms/index.json", { storms: [] });

    let r = await bot(dir, m.port, ["--per-hour", "2"]);
    assert.equal(r.code, 0, r.out);
    assert.equal(m.log.bsky.length, 2, "two of three: the hour cap\n" + r.out); assert.equal(m.log.masto.length, 2);
    assert.match(m.log.bsky[0].text, /M6\.5 earthquake/); assert.match(m.log.masto[0].status, /M6\.5 earthquake[\s\S]*https:\/\/earthdar\.com\/earthquakes\/.*\n\n#Earthquake$/);
    assert.equal(m.log.masto[0].visibility, "public"); assert.equal(new Set(m.log.idem).size, 2);
    const state = JSON.parse(readFileSync(join(dir, "social/state.json"), "utf8"));
    assert.ok(state.baseline); assert.equal(Object.values(state.posts).filter((p) => p.bluesky && p.bluesky.at).length, 2);

    r = await bot(dir, m.port, ["--per-hour", "2"]);   // the same moment: nothing new
    assert.equal(m.log.bsky.length, 2, "never twice\n" + r.out); assert.equal(m.log.masto.length, 2);

    r = await bot(dir, m.port, ["--per-hour", "2", "--now", new Date(T0 + 61 * 60e3).toISOString()]);   // an hour later: the third goes out
    assert.equal(m.log.bsky.length, 3, r.out); assert.match(m.log.bsky[2].text, /M6\.0 earthquake/); assert.equal(m.log.masto.length, 3);

    // a refused post is tried again; one whose outcome is not known is not
    const q4 = withSlug(quake({ mag: 6.3, id: "q4", time: T0 + 70 * 60e3 })), q5 = withSlug(quake({ mag: 6.2, id: "q5", time: T0 + 71 * 60e3 }));
    put("events/quakes/index.json", { quakes: [q4, q5].map(({ id, slug, time, mag, place, lat, lon, depth }) => ({ id, slug, time, mag, place, lat, lon, depth })) });
    for (const q of [q4, q5]) put("events/quakes/e/" + q.slug + ".json", q);
    const at = new Date(T0 + 3 * HOUR).toISOString();
    m.mode.bsky = "500"; r = await bot(dir, m.port, ["--only", "bluesky", "--now", at]);
    assert.equal(m.log.bsky.length, 3); assert.match(r.out, /500/);
    let s = JSON.parse(readFileSync(join(dir, "social/state.json"), "utf8")); assert.equal(s.posts["quake:q4"].bluesky.tries, 1); assert.equal(s.posts["quake:q4"].bluesky.at, undefined);
    m.mode.bsky = "ok"; r = await bot(dir, m.port, ["--only", "bluesky", "--now", at]);
    assert.equal(m.log.bsky.length, 5, "both went out after the retry\n" + r.out);
    const q6 = withSlug(quake({ mag: 6.4, id: "q6", time: T0 + 4 * HOUR - 60e3 }));
    put("events/quakes/index.json", { quakes: [q6].map(({ id, slug, time, mag, place, lat, lon, depth }) => ({ id, slug, time, mag, place, lat, lon, depth })) }); put("events/quakes/e/" + q6.slug + ".json", q6);
    m.mode.bsky = "drop"; const at2 = new Date(T0 + 4 * HOUR).toISOString();
    r = await bot(dir, m.port, ["--only", "bluesky", "--now", at2]);
    s = JSON.parse(readFileSync(join(dir, "social/state.json"), "utf8")); assert.ok(s.posts["quake:q6"].bluesky.pending, "unknown outcome stays pending");
    m.mode.bsky = "ok"; r = await bot(dir, m.port, ["--only", "bluesky", "--now", new Date(T0 + 4 * HOUR + 5 * 60e3).toISOString()]);
    assert.equal(m.log.bsky.length, 5, "a pending post is never repeated\n" + r.out);

    // mastodon refuses to post from an account without the bot flag
    const q7 = withSlug(quake({ mag: 6.6, id: "q7", time: T0 + 5 * HOUR - 60e3 }));
    put("events/quakes/index.json", { quakes: [q7].map(({ id, slug, time, mag, place, lat, lon, depth }) => ({ id, slug, time, mag, place, lat, lon, depth })) }); put("events/quakes/e/" + q7.slug + ".json", q7);
    m.mode.botFlag = false; const before = m.log.masto.length;
    r = await bot(dir, m.port, ["--only", "mastodon", "--now", new Date(T0 + 5 * HOUR).toISOString()]);
    assert.equal(m.log.masto.length, before); assert.match(r.out, /no bot flag/);
    m.mode.botFlag = true; await bot(dir, m.port, ["--only", "mastodon", "--now", new Date(T0 + 5 * HOUR).toISOString()]);
    assert.equal(m.log.masto.length, before + 1);
  } finally { m.srv.close(); rmSync(dir, { recursive: true, force: true }); }
});
test("the bot: off without secrets, dry run posts and writes nothing", async () => {
  const dir = mkdtempSync(join(tmpdir(), "earthdar-social-"));
  try {
    mkdirSync(join(dir, "events/quakes/e"), { recursive: true });
    const q = withSlug(quake({ mag: 7.1, id: "qq", time: T0 - 10 * 60e3 }));
    writeFileSync(join(dir, "events/quakes/index.json"), JSON.stringify({ quakes: [q] })); writeFileSync(join(dir, "events/quakes/e/" + q.slug + ".json"), JSON.stringify(q));
    const base = { PATH: process.env.PATH, SystemRoot: process.env.SystemRoot };
    const off = await run(process.execPath, ["pipeline/social/post.mjs", "--dir", dir, "--no-fetch"], { env: base });
    assert.match(off.stdout, /nothing to do: no platform is on/); assert.ok(!existsSync(join(dir, "social/state.json")));
    const dry = await run(process.execPath, ["pipeline/social/post.mjs", "--dir", dir, "--dry", "--now", new Date(T0).toISOString()], { env: base });
    assert.match(dry.stdout, /WOULD POST \[quake:qq\]/); assert.match(dry.stdout, /nothing was posted, nothing was written/); assert.ok(!existsSync(join(dir, "social")));
  } finally { rmSync(dir, { recursive: true, force: true }); }
});
