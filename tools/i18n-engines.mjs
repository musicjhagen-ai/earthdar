// The translation engines of tools/i18n.mjs `fill`. An engine is { name, needs, run({ L, items, glossary, opts, env, log }) } where items = [{ key, en, note }]
// and run returns { done: { key: translation }, pending: number, note?: string }. `done` is validated (placeholders, tags, protected terms) before it is stored.
// Add an engine = add an entry to ENGINES.
//   cf      Cloudflare Workers AI REST, model @cf/meta/m2m100-1.2b (CF_ACCOUNT_ID and CF_AI_TOKEN in the environment). Written, not run in development.
//   file    writes JSON files of the missing strings for a person or another agent to translate; `tools/i18n.mjs apply` merges the answers back
//   pseudo  test translations for layout checks (words doubled; CJK-width for ja and zh). Stored with x:1: a normal build ignores them (I18N_ALLOW_FAKE=1 uses them)

import fs from "node:fs";
import path from "node:path";
import { I18N_DIR, mask, unmask, writeJson } from "../i18n/core.mjs";
import { PROSE } from "../i18n/config.mjs";

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* ---------- Cloudflare Workers AI ---------- */
const cf = {
  name: "cf",
  needs: "CF_ACCOUNT_ID and CF_AI_TOKEN (a Workers AI API token) in the environment",
  available: (env) => !!(env.CF_ACCOUNT_ID && env.CF_AI_TOKEN),
  async run({ L, items, glossary, env, log, opts }) {
    const done = {};
    const model = env.CF_AI_MODEL || "@cf/meta/m2m100-1.2b";
    const endpoint = "https://api.cloudflare.com/client/v4/accounts/" + env.CF_ACCOUNT_ID + "/ai/run/" + model;
    let pending = 0, note;
    for (let i = 0; i < items.length; i++) {
      const it = items[i], m = mask(it.en, glossary);
      let res, body;
      try {
        res = await fetch(endpoint, { method: "POST", headers: { Authorization: "Bearer " + env.CF_AI_TOKEN, "Content-Type": "application/json" }, body: JSON.stringify({ text: m.text, source_lang: "english", target_lang: L.m2m }) });
        body = await res.json().catch(() => ({}));
      } catch (e) { note = "network error: " + e.message; pending = items.length - i; break; }
      if (res.status === 429 || res.status === 403 || (body.errors && body.errors.some((e) => /limit|quota|neuron/i.test(e.message || "")))) {
        note = "stopped: Workers AI limit reached (" + res.status + "); the rest follows in the next run"; pending = items.length - i; break;     // the free plan has a daily allowance
      }
      const out = body && body.result && body.result.translated_text;
      if (!res.ok || !out) { log("  " + it.key + ": no translation (" + res.status + " " + JSON.stringify(body.errors || body).slice(0, 120) + ")"); pending++; continue; }
      done[it.key] = unmask(String(out).trim(), m.saved);
      if (opts.delay) await sleep(opts.delay);
    }
    return { done, pending, note };
  },
};

/* ---------- file mode ---------- */
export const RULES = [
  "Translate the English text of every entry in `strings` into the language named in `language`. Interface text of a free live weather and Earth map website: short, natural, the wording a native speaker expects on a map or weather site.",
  "`notes` says where the text appears (a button, a page title, a search-result description). Page titles and descriptions decide which searches the page ranks for: use the words people search for.",
  "Keep every {placeholder} (like {n}, {n1}, {name}) exactly as written, in a place where it reads naturally. Keep HTML tags if there are any.",
  "Keep the protected terms (listed in `protected_terms`) exactly as written: brand, product and data-source names are not translated.",
  "Keep it short: about the same length as the English or shorter. No explanations, no added punctuation, no quotation marks around the result. Plain text only, one line.",
  "Do not translate or change the keys. Answer with ONE JSON object: { \"lang\": \"<code>\", \"strings\": { \"<key>\": \"<translation>\", ... } } with every key of the input.",
];
/** the rules for article text (strings longer than PROSE: the paragraphs and FAQ under the maps and on the hubs, since 2026-12-18) */
export const PROSE_RULES = [
  "Translate the English text of every entry in `strings` into the language named in `language`. These are paragraphs of article text, and the questions and answers of a FAQ, on the pages of Earthdar, a free website of live maps of the Earth (weather, hazards, space, oceans).",
  "Translate every sentence completely and faithfully. Do not shorten, summarize, skip, merge or add anything. Write natural, fluent text a native speaker would write for a good science website, in a friendly, plain tone.",
  "Keep every fact exactly: numbers, units, dates, names of places, agencies, satellites and instruments. Keep every {placeholder} (like {n}, {n1}, {n2}) exactly as written, each one once, where its number belongs in the sentence.",
  "Keep HTML tags exactly as written (for example <a href=\"/radar\"> and </a>): translate only the words between them.",
  "Keep the protected terms (listed in `protected_terms`) exactly as written, in Latin letters: brand, product and data-source names are not translated.",
  "One entry = one line: no line breaks, no notes, no quotation marks around the result. Inside the text use the typographic quotes of the language, never the straight double quote (\").",
  "Do not translate or change the keys. Answer with ONE JSON object: { \"lang\": \"<code>\", \"strings\": { \"<key>\": \"<translation>\", ... } } with every key of the input.",
];
const file = {
  name: "file",
  needs: "nothing: it writes files for another translator",
  available: () => true,
  async run({ L, items, glossary, opts, log }) {
    const dir = path.resolve(opts.out || path.join(I18N_DIR, "work")), chunk = Math.max(1, Number(opts.chunk) || 150);
    const prosechunk = Math.max(1, Number(opts.prosechunk) || 20);
    fs.mkdirSync(dir, { recursive: true });
    const files = [];
    // short interface strings and article text go to separate files, each with its own rules (L-001... and L-p001...)
    const parts = [];
    const short = items.filter((it) => it.en.length <= PROSE), long = items.filter((it) => it.en.length > PROSE);
    for (let i = 0; i < short.length; i += chunk) parts.push({ list: short.slice(i, i + chunk), rules: RULES, tag: "" });
    for (let i = 0; i < long.length; i += prosechunk) parts.push({ list: long.slice(i, i + prosechunk), rules: PROSE_RULES, tag: "p" });
    const count = { "": 0, p: 0 };
    for (const part of parts) {
      const name = L.code + "-" + part.tag + String(++count[part.tag]).padStart(3, "0") + ".todo.json";
      const strings = {}, notes = {};
      for (const it of part.list) { strings[it.key] = it.en; if (it.note) notes[it.key] = it.note; }
      fs.writeFileSync(path.join(dir, name), JSON.stringify({ lang: L.code, language: L.english, protected_terms: glossary.protected || [], instructions: part.rules, strings, notes }, null, 2) + "\n");
      files.push(name);
    }
    log("  wrote " + files.length + " file(s) in " + path.relative(process.cwd(), dir) + ": " + (files[0] || "") + (files.length > 1 ? " ... " + files[files.length - 1] : ""));
    return { done: {}, pending: items.length, files };
  },
};

/* ---------- pseudo-translation, for layout tests ---------- */
const CJK = "日本語地図天気雨雪風波震嵐火山海空星月光雲温度速時間表示設定検索閉戻次前今現在予報情報観測衛星";
export function pseudo(en, L, glossary) {
  const m = mask(en, glossary), cjk = L.code === "ja" || L.code === "zh";
  const text = m.text.replace(/\[\[\d+\]\]|[\p{L}]+/gu, (w, off, s) => {
    if (w.startsWith("[[")) return w;
    if (cjk) { let o = ""; for (let i = 0; i < Math.max(2, w.length); i++) o += CJK[(w.charCodeAt(i % w.length) + i) % CJK.length]; return o; }
    return w + "-" + w.toLowerCase() + "xx";
  });
  return unmask(text, m.saved);
}
const pseudoEngine = {
  name: "pseudo",
  needs: "nothing: makes fake text (long German-style words, CJK-width text for ja and zh) to test layouts",
  available: () => true,
  fake: true,
  async run({ L, items, glossary }) { const done = {}; for (const it of items) done[it.key] = pseudo(it.en, L, glossary); return { done, pending: 0 }; },
};

export const ENGINES = { cf, file, pseudo: pseudoEngine };
