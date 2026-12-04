// Tests of the translation system (i18n/, tools/i18n.mjs).   node tools/i18n.test.mjs
// string extraction (the page walker and the browser tr() calls), number placeholders, the translation memory (missing / stale / reused), placeholder
// validation, the translated page (lang, canonical, hreflang, language menu, links) and the apply command. Nothing here touches i18n/ or public/.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const { normalize, numberize, fillNums, translatable, transformHtml, memoryStatus, validate, sha, mask, unmask, tokensOf } = await import("../i18n/core.mjs");
const { createI18n } = await import("../i18n/build.mjs");
const { clientStrings } = await import("../i18n/client.mjs");
const { pseudo } = await import("./i18n-engines.mjs");

let failed = 0;
const check = (ok, msg) => { if (!ok) { failed++; console.error("FAIL: " + msg); } else console.log("ok:   " + msg); };
const eq = (a, b, msg) => check(JSON.stringify(a) === JSON.stringify(b), msg + (JSON.stringify(a) === JSON.stringify(b) ? "" : "  got " + JSON.stringify(a) + "  want " + JSON.stringify(b)));

/* 1. numbers become placeholders, and come back */
eq(normalize("All 325 cities").norm, "All {n} cities", "one number becomes {n}");
eq(normalize("Hotspots of the last 24 hours at 375 m").norm, "Hotspots of the last {n1} hours at {n2} m", "two numbers become {n1} {n2}");
eq(normalize("Air Quality Map: Live AQI and PM2.5").norm, "Air Quality Map: Live AQI and PM2.5", "PM2.5 is not split");
eq(normalize("GOES-16 and 5th").norm, "GOES-16 and 5th", "a number that is part of a name (GOES-16, 5th) stays in the text");
eq(fillNums("{n1} Stunden bei {n2} m", ["24", "375"]), "24 Stunden bei 375 m", "numbers are put back in the order the translation wants");
eq(fillNums("{n2} m, {n1} h", ["24", "375"]), "375 m, 24 h", "the order can change");
eq(normalize("  a \n  b  ").norm, "a b", "whitespace collapses");
check(!translatable("{n} %", 200) && !translatable("+1M", 200) && !translatable("https://x.org/a", 200) && translatable("Rain", 200), "numbers, symbols and web addresses are not text");
check(!translatable("x".repeat(201), 200), "prose over the length limit is not translated");

/* 2. the page walker finds the strings (and only those) */
const PAGE = `<!doctype html><html lang="en"><head><title>World Radar | Earthdar</title><meta name="description" content="Live rain &amp; snow"><meta name="robots" content="index, follow">
<script type="application/json" id="earthdar-page">{"slug":"radar","title":"World Weather Radar","defs":{"radar":{"label":"Radar","title":"Live Radar"}}}</script></head>
<body><header class="bar"><a class="brand" href="/" aria-label="Earthdar home"><span>Earthdar</span></a><nav class="tabs"><button id="maps-btn" title="Maps">Maps</button></nav>
<form><input type="search" placeholder="Search a place"></form></header>
<main><h1>World Weather Radar</h1><p>Rain in 2 hours</p><a href="/wind">Wind</a><a href="/privacy">Privacy</a><a href="/radar/london">London</a><a href="#about">x</a>
<section class="about"><details><summary><h2>About this map</h2></summary><div class="about-in"><p>This prose stays English.</p></div></details></section>
<dl class="faq"><dt>Question here?</dt><dd>Answer here.</dd></dl><noscript><p>Needs JavaScript</p></noscript><script>var s = "Not text";</script><style>.a{}</style>
<p>Fish &amp; chips &times; 5</p></main></body></html>`;
const seen = [];
transformHtml(PAGE, { str: (t, info) => { seen.push(info.kind + ":" + t); } });
const has = (s) => seen.includes(s);
check(has("text:World Radar | Earthdar") && has("meta:Live rain & snow") && has("attr:Maps") && has("attr:Search a place") && has("text:World Weather Radar"), "text, title, meta description, tooltips and placeholders are found (entities decoded)");
check(has("json:World Weather Radar") && has("json:Radar") && has("json:Live Radar"), "title and label values of the inlined page JSON are found");
check(!seen.some((s) => /stays English|Question here|Answer here|Needs JavaScript|Not text/.test(s)), "About prose, FAQ, noscript and scripts are skipped");
check(!seen.some((s) => /robots|index, follow/.test(s)), "other meta tags are skipped");
const out = transformHtml(PAGE, { str: (t) => (t === "Maps" ? "Karten" : t === "Live rain & snow" ? "Regen & Schnee" : t === "Radar" ? "Radar & Co" : undefined), href: (h) => (h === "/wind" ? "/de/wind" : undefined) });
check(out.includes('<button id="maps-btn" title="Karten">Karten</button>'), "a replaced string lands in the text and in the attribute");
check(out.includes('content="Regen &amp; Schnee"'), "a replacement is escaped again");
check(out.includes('"label":"Radar & Co"') || out.includes('"label":"Radar \\u0026 Co"'), "a replacement lands in the page JSON");
check(out.includes('<a href="/de/wind">Wind</a>') && out.includes('<a href="/privacy">Privacy</a>'), "only the links the href callback changes are rewritten");
check(out.includes("<p>Fish &amp; chips &times; 5</p>") && out.includes("This prose stays English."), "text that is not replaced stays byte for byte");
eq(transformHtml(PAGE, { str: () => undefined }), PAGE, "a walk that replaces nothing returns the page unchanged");

/* 3. the browser strings: tr("key", "English") */
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-test-"));
fs.mkdirSync(path.join(tmp, "js"));
fs.writeFileSync(path.join(tmp, "js", "a.js"), 'const x = tr("ui.one", "One"); tr(\'nope\', "x");\nnotice(tr("ui.two", "Two {n} things", { n: 2 }));\nel.title = tr("ui.three", "Three" /* tooltip of the third button */);\n');
const cs = clientStrings(path.join(tmp, "js"));
eq(Object.keys(cs), ["ui.one", "ui.two", "ui.three"], "tr() calls are found (single-quoted keys are not)");
eq(cs["ui.two"].en, "Two {n} things", "the English text keeps its placeholder");
eq(cs["ui.three"].ctx, "tooltip of the third button", "a comment after the English text is the note");
fs.writeFileSync(path.join(tmp, "js", "b.js"), 'tr("ui.one", "Another text");');
let threw = false; try { clientStrings(path.join(tmp, "js")); } catch (e) { threw = true; }
check(threw, "one key with two English texts is an error");

/* 4. the translation memory: missing, stale, reused */
const EN = { strings: { a: { en: "Maps", kind: "page" }, b: { en: "Find a map", kind: "page" }, c: { en: "Close", kind: "client" }, d: { en: "Menu", kind: "page" } } };
const MEM = { strings: { a: { t: "Karten", h: sha("Maps") }, b: { t: "Karte suchen", h: sha("Find a place") }, z: { t: "Schließen", h: sha("Close") }, d: { t: "Test", h: sha("Menu"), x: 1 } } };
const st = memoryStatus(EN, MEM);
eq(st.ok.sort(), ["a", "c"], "unchanged text is reused; a translation is found by the fingerprint of its English when its key is gone");
eq(st.stale, ["b"], "a changed English text makes its translation stale (and it is still used until retranslated)");
eq(st.missing, ["d"], "a test translation (x:1) counts as missing");
eq([st.text("b"), st.text("c"), st.text("d")], ["Karte suchen", "Schließen", null], "text(key) gives the translation to use, or null");
eq(memoryStatus(EN, MEM, { fake: true }).missing, [], "test translations count when asked");

/* 5. validation: placeholders, tags, protected terms */
const G = { protected: ["Earthdar", "Kp", "NOAA"] };
eq(validate("{n} items", "{n} Elemente", G), [], "a good translation passes");
check(validate("{n} items", "Elemente", G).length === 1, "a missing placeholder is rejected");
check(validate("{n1} h and {n2} m", "{n1} h und {n3} m", G).length === 1, "a changed placeholder is rejected");
check(validate("Press <b>Play</b>", "Drücke Play", G).length === 1, "a missing tag is rejected");
check(validate("Earthdar maps", "Karten", G).length === 1, "a missing protected term is rejected");
eq(validate("NOAA radar", "NOAA-Radar", G), [], "a protected term inside a compound is accepted");
check(validate("Kpop", "Kpop", G).length === 0, "a protected term inside a longer word of the English does not count");
check(validate("Rain", "", G).length === 1 && validate("Rain", "  ", G).length === 1, "an empty translation is rejected");
check(validate("Rain", 'Regen "stark"', G).length === 1 && validate("Rain", "Regen <b>", G).length >= 1, "quotes and angle brackets the English does not have are rejected");
const m = mask("{n} NOAA maps <b>x</b>", G);
eq(unmask(m.text.replace("maps", "Karten"), m.saved), "{n} NOAA Karten <b>x</b>", "mask and unmask protect placeholders, terms and tags for an engine");
eq(tokensOf("{n} <b>x</b>"), ["</b>", "<b>", "{n}"], "tokensOf lists placeholders and tags");
const fake = pseudo("{n} Earthdar maps", { code: "de" }, G);
check(validate("{n} Earthdar maps", fake, G).length === 0 && fake.includes("maps-mapsxx"), "the pseudo engine makes valid test text");

/* 6. the translated page: lang, canonical, hreflang, language menu, links, sitemap alternates */
const SITE = { origin: "https://earthdar.com" };
const PAGES = [{ slug: "radar", title: "World Weather Radar", menu: "Radar", description: "d", cat: "weather", seoTitle: "World Radar | Earthdar" }, { slug: "wind", title: "Wind Map", menu: "Wind", description: "w", cat: "weather" }, { slug: "secret", hidden: true, cat: "weather" }];
const CATS = [{ slug: "weather", name: "Weather", h1: "Weather Maps", seoTitle: "t", description: "x" }];
const EN2 = { strings: {
  "chrome.maps": { en: "Maps", kind: "page" }, "chrome.language": { en: "Language", kind: "page" }, "page.radar.title": { en: "World Weather Radar", kind: "page" },
  "page.radar.seo_title": { en: "World Radar | Earthdar", kind: "page" }, "page.radar.menu": { en: "Radar", kind: "page" }, "page.wind.title": { en: "Wind Map", kind: "page" }, "page.wind.menu": { en: "Wind", kind: "page" }, "chrome.privacy": { en: "Privacy", kind: "page" },
} };
const MEMS = { de: { strings: Object.fromEntries(Object.entries({ "chrome.maps": "Karten", "chrome.language": "Sprache", "page.radar.title": "Welt-Wetterradar", "page.radar.seo_title": "Weltradar | Earthdar", "page.radar.menu": "Radar", "page.wind.title": "Windkarte", "page.wind.menu": "Wind", "chrome.privacy": "Datenschutz" }).map(([k, t]) => [k, { t, h: sha(EN2.strings[k].en) }])) } };
const quiet = () => {};
const make = (over = {}) => createI18n({ SITE, CATEGORIES: CATS, PAGES, LAYERS: {}, pagesIn: (c) => PAGES.filter((p) => p.cat === c && !p.hidden), extract: false, env: { I18N_MISSING: "off" }, log: quiet, source: { en: EN2, mem: (code) => MEMS[code] || { strings: {} } }, ...over });
const I = make();
eq(I.active.map((l) => l.code), ["de"], "a language with enough translated page strings is active; the others are not");
check(I.inScope("radar.html") && I.inScope("weather.html") && !I.inScope("secret.html") && !I.inScope("404.html") && !I.inScope("radar/london.html") && !I.inScope("sitemap.xml"), "scope: catalog pages and categories yes; hidden, 404, city pages and non-HTML no");
const html = PAGE.replace("<title>", '<link rel="canonical" href="https://earthdar.com/radar"><meta property="og:url" content="https://earthdar.com/radar"><meta property="og:locale" content="en_US"><title>').replace("Earthdar</span>", "Earthdar</span>").replace('<a href="/wind">Wind</a>', '<a href="/wind">Wind Map</a><a href="/">Home</a>');
const files = I.pages("radar.html", html);
eq(files.map(([r]) => r), ["radar.html", "de/radar.html"], "a page in scope gives the English page and one copy per language");
const [enPage, dePage] = files.map(([, h]) => h);
check(dePage.includes('<html lang="de">') && dePage.includes('<link rel="canonical" href="https://earthdar.com/de/radar">') && dePage.includes('<meta property="og:locale" content="de_DE">'), "the translated page has its language, its own canonical URL and og:locale");
const alt = (h) => [...h.matchAll(/<link rel="alternate" hreflang="([^"]+)" href="([^"]+)">/g)].map((x) => x[1] + " " + x[2]);
eq(alt(dePage), ["en https://earthdar.com/radar", "de https://earthdar.com/de/radar", "x-default https://earthdar.com/radar"], "hreflang alternates: every version, itself included, and x-default is English");
eq(alt(enPage), alt(dePage), "the English page lists the same alternates");
check(enPage.includes('<link rel="canonical" href="https://earthdar.com/radar">') && enPage.includes('<html lang="en">'), "the English page keeps its URL and language");
check(dePage.includes("<title>Weltradar | Earthdar</title>") && dePage.includes("<h1>Welt-Wetterradar</h1>") && dePage.includes('title="Karten">Karten</button>'), "title, H1 and buttons are translated");
check(dePage.includes('<a href="/de/wind">Wind Map</a>') === false && dePage.includes('<a href="/de/wind">Windkarte</a>'), "a link to a page in scope goes to the translated page");
check(dePage.includes('<a href="/de/">Home</a>') && dePage.includes('<a href="/privacy">Datenschutz</a>') && dePage.includes('<a href="/radar/london">London</a>'), "the home link gets /de/; a page out of scope keeps its address");
check(dePage.includes('<details class="lang"') && dePage.includes(">Deutsch</summary>") && dePage.includes('href="/radar" lang="en" hreflang="en">English</a>') && dePage.includes('href="/de/radar" lang="de" hreflang="de" aria-current="true">Deutsch</a>') && dePage.includes('aria-label="Sprache"'), "the language menu: own names, English link without prefix, current language marked, label translated");
check(enPage.includes(">English</summary>") && enPage.includes('<script src="/js/lang.js" defer>'), "the English page has the menu too");
check(dePage.includes('<script src="/i18n/de.js"></script><script src="/js/i18n.js"></script>') && !enPage.includes("/js/i18n.js"), "only a translated page loads the dictionary and t()");
check(dePage.includes("This prose stays English.") && dePage.includes("Question here?"), "About prose and FAQ stay English");
const [loc0, locDe] = [I.alternates("/radar"), I.alternates("/de/radar")];
eq(loc0.map(([l, p]) => l.hreflang + p), ["enlen/radar".replace("enlen", "en"), "de/de/radar"].map((x) => x), "sitemap alternates of an English address");
eq(locDe.map(([, p]) => p), ["/radar", "/de/radar"], "sitemap alternates of a translated address are the same set");
eq(I.alternates("/privacy"), [], "a page out of scope has no alternates");
eq(I.pages("sitemap.xml", "<x/>").map(([r]) => r), ["sitemap.xml"], "other files pass through");
const none = make({ source: { en: EN2, mem: () => ({ strings: {} }) } });
eq(none.pages("radar.html", html), [["radar.html", html]], "with no language active the English page is untouched (no menu, no hreflang)");
const forceMiss = make({ env: { I18N_MISSING: "error" } });
forceMiss.pages("radar.html", html.replace("Wind Map", "A brand new text"));
let thrown = ""; try { forceMiss.finish(() => false); } catch (e) { thrown = e.message; } check(/not in i18n\/en\.json/.test(thrown), "I18N_MISSING=error fails the build for a string that en.json does not know");
const clientEn = { strings: { ...EN2.strings, "ui.units": { en: "Units", kind: "client" } } };
const withClient = make({ source: { en: clientEn, mem: (c) => (c === "de" ? { strings: { ...MEMS.de.strings, "ui.units": { t: "Einheiten", h: sha("Units") } } } : { strings: {} }) } });
let written = {}; withClient.pages("radar.html", html); withClient.finish((rel, body) => { written[rel] = body; return true; });
check(/EARTHDAR_I18N=\{"lang":"de","locale":"de","dir":"ltr","m":\{"ui\.units":"Einheiten"\}\}/.test(written["i18n/de.js"] || ""), "the browser dictionary has the client strings only");

/* 7. apply: merges answers, validates them, writes the rejected ones as a new todo file */
const dir = fs.mkdtempSync(path.join(os.tmpdir(), "i18n-apply-"));
fs.writeFileSync(path.join(dir, "en.json"), JSON.stringify({ version: 1, strings: { "a.one": { en: "Maps", ctx: "button", kind: "page" }, "a.two": { en: "{n} cities", ctx: "link", kind: "page" }, "a.three": { en: "Earthdar", ctx: "brand", kind: "page" } } }));
fs.writeFileSync(path.join(dir, "de-001.done.json"), JSON.stringify({ lang: "de", strings: { "a.one": "Karten", "a.two": "Städte", "a.nope": "x" } }));
const run = (args) => execFileSync(process.execPath, [path.join(root, "tools/i18n.mjs"), ...args], { env: { ...process.env, I18N_DIR: dir }, encoding: "utf8" });
const o = run(["apply", dir]);
const mem = JSON.parse(fs.readFileSync(path.join(dir, "de.json"), "utf8"));
check(mem.strings["a.one"] && mem.strings["a.one"].t === "Karten" && mem.strings["a.one"].h === sha("Maps"), "apply stores a good translation with the fingerprint of its English");
check(!mem.strings["a.two"] && /rejected a\.two/.test(o) && /not a string of i18n\/en\.json/.test(o), "apply rejects a lost placeholder and ignores unknown keys");
const rej = JSON.parse(fs.readFileSync(path.join(dir, "de-001.rejected.todo.json"), "utf8"));
check(rej.strings["a.two"] === "{n} cities" && /REJECTED/.test(rej.notes["a.two"]), "the rejected strings are written as a new todo file with the reason");
const o2 = run(["status", "--lang", "de"]);
check(/de German\s+1 translated\s+0 stale\s+2 missing/.test(o2), "status counts translated, stale and missing");
fs.writeFileSync(path.join(dir, "en.json"), JSON.stringify({ version: 1, strings: { "a.one": { en: "Map list", ctx: "button", kind: "page" }, "a.two": { en: "{n} cities", ctx: "link", kind: "page" }, "a.three": { en: "Earthdar", ctx: "brand", kind: "page" } } }));
check(/1 stale/.test(run(["status", "--lang", "de"])), "status finds the translation whose English changed");
const o3 = run(["fill", "--engine", "file", "--lang", "de", "--out", path.join(dir, "work"), "--chunk", "1"]);
const todo = JSON.parse(fs.readFileSync(path.join(dir, "work", "de-001.todo.json"), "utf8"));
check(fs.readdirSync(path.join(dir, "work")).length === 3 && /2 missing, 1 stale/.test(o3) && todo.language === "German" && Array.isArray(todo.instructions) && Object.keys(todo.strings).length === 1, "fill --engine file writes todo files of the missing and stale strings");
check(/not available here/.test(run(["fill", "--engine", "cf", "--lang", "de"])), "the Workers AI engine does nothing without CF_AI_TOKEN");

/* 8. the Workers AI engine, against a stub of fetch (never the network) */
{
  const { ENGINES } = await import("./i18n-engines.mjs");
  const real = globalThis.fetch, calls = [];
  globalThis.fetch = async (u, init) => {
    const b = JSON.parse(init.body); calls.push({ u, auth: init.headers.Authorization, b });
    if (calls.length === 3) return { ok: false, status: 429, json: async () => ({ errors: [{ message: "daily neuron limit" }] }) };
    return { ok: true, status: 200, json: async () => ({ result: { translated_text: b.text.replace("Maps", "Karten") } }) };
  };
  const env = { CF_ACCOUNT_ID: "acct", CF_AI_TOKEN: "tok" };
  check(ENGINES.cf.available(env) && !ENGINES.cf.available({}), "the Workers AI engine is available only with CF_ACCOUNT_ID and CF_AI_TOKEN");
  const r = await ENGINES.cf.run({ L: { code: "de", m2m: "german" }, items: [{ key: "a", en: "{n} Maps" }, { key: "b", en: "Earthdar Maps" }, { key: "c", en: "Maps" }, { key: "d", en: "Maps" }], glossary: G, env, log: () => {}, opts: {} });
  globalThis.fetch = real;
  check(calls[0].u === "https://api.cloudflare.com/client/v4/accounts/acct/ai/run/@cf/meta/m2m100-1.2b" && calls[0].auth === "Bearer tok" && calls[0].b.source_lang === "english" && calls[0].b.target_lang === "german", "it posts to the m2m100 endpoint with the token and the language names");
  eq(calls[0].b.text, "[[0]] Maps", "placeholders are hidden from the engine");
  eq(r.done, { a: "{n} Karten", b: "Earthdar Karten" }, "placeholders and protected terms come back untouched");
  check(r.pending === 2 && /limit/.test(r.note), "it stops at the daily limit and says how many are left");
}

fs.rmSync(tmp, { recursive: true, force: true }); fs.rmSync(dir, { recursive: true, force: true });
console.log(failed ? "\n" + failed + " FAILED" : "\nall passed");
process.exit(failed ? 1 : 0);
