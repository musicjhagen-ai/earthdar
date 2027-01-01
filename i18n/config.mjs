// Translation settings of earthdar.com: the languages, which pages are translated, and the rules for missing strings.
// Adding a language is ONE line in LANGUAGES below (then: node tools/i18n.mjs fill --engine file --lang <code>, node tools/i18n.mjs apply, npm run build).
// The system is static: every translated page is a real HTML file under public/<code>/ (public/de/radar.html is /de/radar), so Google sees
// translated HTML and the Cloudflare Worker is never involved (see README.md, "Languages").

import fs from "node:fs";
import { fileURLToPath } from "node:url";
import { RELEASED } from "../src/released.js";
const TRANSLATED = fileURLToPath(new URL("../content/articles/translated.txt", import.meta.url));

/** the language the pages are written in; it keeps its current URLs (no prefix) */
export const SOURCE = { code: "en", name: "English", english: "English", hreflang: "en", locale: "en_US", dir: "ltr" };

/**
 * wave 1: es, pt, de, ja, fr, zh.
 *   code      the URL folder (/de/...) and the file names (i18n/de.json, public/i18n/de.js)
 *   name      the language written in itself: this is the label in the language menu
 *   english   its English name (for the people and engines that translate)
 *   hreflang  the BCP 47 tag of <html lang> and of the hreflang links (Chinese: zh-Hans = Simplified)
 *   locale    og:locale
 *   dir       "ltr" or "rtl": goes on <html dir>; an RTL language also needs its CSS checked (nothing here is hard-wired left to right)
 *   m2m       the language name of the Workers AI model m2m100
 */
export const LANGUAGES = [
  { code: "es", name: "Español", english: "Spanish", hreflang: "es", locale: "es_ES", dir: "ltr", m2m: "spanish" },
  { code: "pt", name: "Português", english: "Portuguese", hreflang: "pt", locale: "pt_BR", dir: "ltr", m2m: "portuguese" },
  { code: "de", name: "Deutsch", english: "German", hreflang: "de", locale: "de_DE", dir: "ltr", m2m: "german" },
  { code: "ja", name: "日本語", english: "Japanese", hreflang: "ja", locale: "ja_JP", dir: "ltr", m2m: "japanese" },
  { code: "fr", name: "Français", english: "French", hreflang: "fr", locale: "fr_FR", dir: "ltr", m2m: "french" },
  { code: "zh", name: "中文", english: "Chinese (Simplified)", hreflang: "zh-Hans", locale: "zh_CN", dir: "ltr", m2m: "chinese" },
  // wave 2 (2026-12-05): the countries Search Console and the visitor stats show (Iraq, Oman, UAE, Korea, Indonesia, Thailand) plus two big web languages
  { code: "ar", name: "العربية", english: "Arabic", hreflang: "ar", locale: "ar_AR", dir: "rtl", m2m: "arabic" },
  { code: "ko", name: "한국어", english: "Korean", hreflang: "ko", locale: "ko_KR", dir: "ltr", m2m: "korean" },
  { code: "id", name: "Bahasa Indonesia", english: "Indonesian", hreflang: "id", locale: "id_ID", dir: "ltr", m2m: "indonesian" },
  { code: "th", name: "ไทย", english: "Thai", hreflang: "th", locale: "th_TH", dir: "ltr", m2m: "thai" },
  { code: "ru", name: "Русский", english: "Russian", hreflang: "ru", locale: "ru_RU", dir: "ltr", m2m: "russian" },
  { code: "hi", name: "हिन्दी", english: "Hindi", hreflang: "hi", locale: "hi_IN", dir: "ltr", m2m: "hindi" },
  { code: "it", name: "Italiano", english: "Italian", hreflang: "it", locale: "it_IT", dir: "ltr", m2m: "italian" },
];

/**
 * WHICH PAGES ARE TRANSLATED. A list; widen it by adding a line, then `node tools/i18n.mjs extract` and `fill` for the new strings.
 * Each entry is a group or a pattern on the generated file name without ".html" (public/radar/london.html is "radar/london"; "*" matches anything, also "/"):
 *   "@home"        the home page (index.html)
 *   "@categories"  the category pages (/weather, /hazards, /space ...)
 *   "@catalog"     every map and tool page of src/catalog.js that is not hidden (/radar, /wind, /earthquakes, /moon-phase ...)
 *   "radar/cities" a pattern: one generated page, or a family ("radar/*" = the 300+ city radar pages; "satellite-passes/*" ...)
 * Not in wave 1 (add them here later): the city radar pages ("radar/*"), the sky event pages ("meteor-showers/*", "solar-eclipses/*", "lunar-eclipses/*"),
 * the aurora and satellite-pass city pages ("northern-lights/*", "southern-lights/*", "satellite-passes/*"). The Worker-made hurricane, earthquake and
 * Today pages are not made by this build, so they need their own step.
 */
// 2026-12-16: switched off for a few hours and back on the same day (Joe: translated copies earned 55% of Google clicks).
// 2026-12-18: the page text is translated too (Joe: "translate all of it"): MAX_TEXT was 200, which left every paragraph, FAQ and hub text in English on the /<lang>/ pages.
export const SCOPE = ["@home", "@categories", "@catalog", "radar/*"];

/** patterns (same syntax) taken out of SCOPE again */
// A page that came back (src/released.js) is English only until its slug is in content/articles/translated.txt: a copy with an English article under /de/ would be a poor page.
const DONE = new Set(fs.existsSync(TRANSLATED) ? fs.readFileSync(TRANSLATED, "utf8").split(/\s+/).filter(Boolean) : []);
export const SCOPE_EXCLUDE = Object.keys(RELEASED).map((p) => p.slice(1)).filter((p) => !DONE.has(p));

/** what the build does about strings that have no translation: "warn" prints a summary, "error" fails the build, "off" says nothing. Environment: I18N_MISSING */
export const ON_MISSING = "warn";

/** a translation whose English source changed since: "use" shows the old translation until it is retranslated, "english" falls back to English at once */
export const STALE = "use";

/** a language gets pages (and a place in the language menu) only when at least this share of the page strings is translated; below it the pages would be English under another address */
export const MIN_COVERAGE = 0.6;

/** text longer than this (characters) is never translated by the page scan. Was 200 until 2026-12-18 (prose stayed English); now whole paragraphs are strings.
 *  The work files keep the two apart: strings over PROSE characters get their own files and the rules for article text (tools/i18n-engines.mjs). */
export const MAX_TEXT = 8000;
export const PROSE = 200;
