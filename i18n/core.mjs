// The pure parts of the translation system (no file or build access except the small load/save helpers): hashing, number placeholders,
// the HTML walker that both finds and replaces the strings of a page, placeholder validation and the translation memory.
// Used by i18n/build.mjs (the build), tools/i18n.mjs (the command line) and tools/i18n.test.mjs.

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
export const I18N_DIR = process.env.I18N_DIR || HERE;   // I18N_DIR: a test folder instead of i18n/
export const ROOT = path.join(HERE, "..");

/* ---------- files ---------- */
export const readJson = (f, dflt) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { if (e.code === "ENOENT") return dflt; throw new Error(f + ": " + e.message); } };
/** keys sorted, one string per line: a small, readable diff in git */
export function writeJson(f, obj) {
  const text = stringify(obj) + "\n";
  fs.mkdirSync(path.dirname(f), { recursive: true });
  if (fs.existsSync(f) && fs.readFileSync(f, "utf8") === text) return false;
  fs.writeFileSync(f, text); return true;
}
function stringify(obj) {
  if (obj && typeof obj === "object" && "strings" in obj) {
    const { strings, ...rest } = obj, keys = Object.keys(strings).sort();
    const head = Object.entries(rest).map(([k, v]) => "  " + JSON.stringify(k) + ": " + JSON.stringify(v) + ",\n").join("");
    return "{\n" + head + '  "strings": {\n' + keys.map((k) => "    " + JSON.stringify(k) + ": " + JSON.stringify(strings[k])).join(",\n") + "\n  }\n}";
  }
  return JSON.stringify(obj, null, 2);
}
export const enFile = () => path.join(I18N_DIR, "en.json");
export const memFile = (lang) => path.join(I18N_DIR, lang + ".json");
export const loadEn = () => readJson(enFile(), { version: 1, strings: {} });
export const loadMem = (lang) => readJson(memFile(lang), { lang, strings: {} });
export const loadGlossary = () => readJson(path.join(I18N_DIR, "glossary.json"), readJson(path.join(HERE, "glossary.json"), { protected: [] }));

/* ---------- text ---------- */
/** the 8-character fingerprint of an English source text; a translation remembers the one it was made from */
export const sha = (s) => crypto.createHash("sha1").update(s).digest("hex").slice(0, 8);

const NAMED = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", times: "×", middot: "·", hellip: "…", mdash: "—", ndash: "–", rarr: "→", larr: "←", laquo: "«", raquo: "»", copy: "©", deg: "°" };
export const decode = (s) => s.replace(/&(?:#(\d+)|#x([0-9a-f]+)|([a-z]+));/gi, (m, d, x, n) => (d ? String.fromCodePoint(+d) : x ? String.fromCodePoint(parseInt(x, 16)) : n.toLowerCase() in NAMED ? NAMED[n.toLowerCase()] : m));
/** the same escaping as build-pages.mjs */
export const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));

// a number inside a string becomes a placeholder, so "All 325 cities" is one string whatever the count is: {n} (one number) or {n1} {n2} ...
const NUM = /(?<![\p{L}\d])(?<!\p{L}-)(?<!\d[.,])\d+(?:[.,]\d+)*(?![\p{L}\d])/gu;
export function numberize(text) {
  if (/[{}]/.test(text)) return { norm: text, nums: [] };
  const found = text.match(NUM) || [], nums = [];
  const norm = text.replace(NUM, (m) => { nums.push(m); return found.length > 1 ? "{n" + nums.length + "}" : "{n}"; });
  return { norm, nums };
}
export function fillNums(tr, nums) {
  if (!nums.length) return tr;
  return tr.replace(/\{n(\d*)\}/g, (m, d) => { const i = d ? Number(d) - 1 : 0; return i < nums.length ? nums[i] : m; });
}
/** the normalized form of a piece of text: whitespace collapsed, numbers as placeholders */
export const normalize = (text) => numberize(String(text).replace(/\s+/g, " ").trim());
/** worth translating: has letters besides placeholders, is not a web address, is not too long to be interface text */
export function translatable(norm, max) {
  if (!norm || norm.length > max) return false;
  if (/&[a-z]+;/i.test(norm)) return false;                 // an entity this walker does not know
  if (/^(https?:|\/|#|mailto:)/i.test(norm)) return false;
  return /\p{L}{2}/u.test(norm.replace(/\{[A-Za-z0-9_]+\}/g, ""));         // at least two letters in a row: "+1M" and "{n} %" are not text
}

/* ---------- placeholders, glossary, validation ---------- */
/** everything in a string that must come out of a translation unchanged: {placeholders} and HTML tags */
export const tokensOf = (s) => (String(s).match(/\{[A-Za-z0-9_]+\}|<\/?[a-zA-Z][^>]*>/g) || []).sort();
const termRe = (term) => new RegExp("(?<![\\p{L}\\d])" + term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + "(?![\\p{L}\\d])", "u");
/** problems of a translation of `en` (an empty list: it is fine) */
export function validate(en, tr, glossary) {
  const bad = [];
  if (typeof tr !== "string" || !tr.trim()) return ["empty translation"];
  const a = tokensOf(en), b = tokensOf(tr);
  if (a.join("\u0000") !== b.join("\u0000")) bad.push("placeholders or tags differ: English has " + (a.join(" ") || "none") + ", translation has " + (b.join(" ") || "none"));
  for (const term of (glossary && glossary.protected) || []) if (termRe(term).test(en) && !tr.includes(term)) bad.push('protected term "' + term + '" is missing');
  if (/[\r\n]/.test(tr) && !/[\r\n]/.test(en)) bad.push("translation has a line break");
  if (/[<>]/.test(tr) && !/[<>]/.test(en)) bad.push("translation has < or > that the English does not have");
  if (tr.includes('"') && !en.includes('"')) bad.push('translation has a straight double quote (") that the English does not have; use typographic quotes');
  return bad;
}
/** hide placeholders and protected terms from a machine translation engine behind opaque tokens, and put them back */
export function mask(en, glossary) {
  const saved = []; let s = en;
  const keep = (m) => { saved.push(m); return "[[" + (saved.length - 1) + "]]"; };
  s = s.replace(/\{[A-Za-z0-9_]+\}|<\/?[a-zA-Z][^>]*>/g, keep);
  for (const term of ((glossary && glossary.protected) || []).slice().sort((x, y) => y.length - x.length)) s = s.replace(new RegExp(termRe(term).source, "gu"), keep);
  return { text: s, saved };
}
export function unmask(text, saved) { return text.replace(/\[\[\s*(\d+)\s*\]\]/g, (m, i) => (saved[+i] != null ? saved[+i] : m)); }

/* ---------- the translation memory ---------- */
/**
 * en = en.json, mem = i18n/<lang>.json. A translation is found by its key; when the key is gone or renamed, by the fingerprint of the English text.
 * returns { ok: [key], stale: [key], missing: [key], text(key) } where text(key) is the translation to use (a stale one too), or null
 */
export function memoryStatus(en, mem, { fake = false } = {}) {
  // an entry with x:1 is a test translation of `fill --engine pseudo`: it counts only when fake is true (I18N_ALLOW_FAKE=1)
  const real = (e) => e && e.t && (fake || !e.x);
  const byHash = new Map();
  for (const e of Object.values(mem.strings || {})) if (real(e) && e.h && !byHash.has(e.h)) byHash.set(e.h, e.t);
  const ok = [], stale = [], missing = [], use = {};
  for (const [key, s] of Object.entries(en.strings)) {
    const h = sha(s.en), e0 = mem.strings && mem.strings[key], e = real(e0) ? e0 : null;
    if (e && e.t && e.h === h) { ok.push(key); use[key] = e.t; }
    else if (byHash.has(h)) { ok.push(key); use[key] = byHash.get(h); }
    else if (e && e.t) { stale.push(key); use[key] = e.t; }
    else missing.push(key);
  }
  return { ok, stale, missing, text: (k) => (k in use ? use[k] : null) };
}

/* ---------- the HTML walker ---------- */
const VOID = new Set(["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "param", "source", "track", "wbr"]);
const TEXT_ATTRS = new Set(["title", "placeholder", "aria-label"]);       // alt is left alone: tile pictures and og:image:alt are made of the page title
const META_KEYS = new Set(["description", "og:title", "og:description", "twitter:title", "twitter:description"]);
const SKIP_CLASSES = new Set([]);                                          // until 2026-12-18 "about-in" and "faq": the About prose and the FAQ stayed English
const JSON_BLOCKS = { "earthdar-page": 1, "earthdar-products": 1 };         // inlined JSON the browser reads: layer labels, titles, tips
const JSON_KEYS = new Set(["label", "title", "tip", "name", "noun"]);
const LD_KEYS = new Set(["name", "description", "text"]);           // "text": a FAQ answer in the structured data (translated only when the visible FAQ is)
const ATTR_RE = /([^\s"'<>\/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

function attrsOf(s) {
  const map = {}; for (const m of s.matchAll(ATTR_RE)) map[m[1].toLowerCase()] = m[2] ?? m[3] ?? m[4] ?? "";
  return map;
}
function walkJson(node, key, f) {
  if (typeof node === "string") return f(node, key);
  if (Array.isArray(node)) return node.map((x) => walkJson(x, key, f));
  if (node && typeof node === "object") { const o = {}; for (const [k, v] of Object.entries(node)) o[k] = walkJson(v, k, f); return o; }
  return node;
}

/**
 * Walk an HTML page and offer every piece of interface text to opt.str(text, info), which returns the replacement or undefined:
 *   text nodes, the attributes title / placeholder / aria-label, the content of the description / og / twitter meta tags, the label / title / tip / name
 *   values of the inlined JSON blocks, the name / description values of the JSON-LD.
 * opt.href(path, info) rewrites the internal links of <a>, opt.url(s) the absolute addresses inside the JSON-LD (both optional).
 * Not offered: anything inside <script> and <style> (except the blocks above), <noscript>, the About text (.about-in), the FAQ (.faq) and any element
 * marked data-i18n="no". Returns the new HTML (the same text when nothing changed).
 * info = { kind: "text" | "attr" | "meta" | "json" | "ld", tag, cls, id, attr, key }
 */
export function transformHtml(html, opt) {
  const out = [], stack = []; let skip = 0;
  const strFn = (s, info) => { const r = opt.str(s, info); return r === undefined || r === null ? s : r; };
  const re = /<!--[\s\S]*?-->|<![^>]*>|<(script|style)\b([^>]*)>([\s\S]*?)<\/\1\s*>|<(\/?)([a-zA-Z][\w:-]*)((?:"[^"]*"|'[^']*'|[^'">])*)>|[^<]+|</g;
  let m;
  while ((m = re.exec(html))) {
    const tok = m[0];
    if (m[1]) {                                                   // <script> and <style>
      const at = attrsOf(m[2]), type = (at.type || "").toLowerCase();
      if (skip > 0 || m[1] === "style") { out.push(tok); continue; }
      let changed = false, obj;
      try { obj = type === "application/json" && JSON_BLOCKS[at.id] ? JSON.parse(m[3]) : type === "application/ld+json" ? JSON.parse(m[3]) : null; } catch (e) { obj = null; }
      if (!obj) { out.push(tok); continue; }
      const isLd = type === "application/ld+json";
      const next = walkJson(obj, "", (s, key) => {
        let r = s;
        if (isLd ? LD_KEYS.has(key) : JSON_KEYS.has(key)) r = strFn(s, { kind: isLd ? "ld" : "json", key, tag: "script", id: at.id });
        else if (isLd && opt.url && /^https?:\/\//.test(s)) r = opt.url(s) || s;
        if (r !== s) changed = true; return r;
      });
      out.push(changed ? "<script" + m[2] + ">" + JSON.stringify(next).replace(/</g, "\\u003c") + "</script>" : tok);
      continue;
    }
    if (m[5]) {                                                   // a tag
      const name = m[5].toLowerCase();
      if (m[4] === "/") {
        let i = stack.length - 1; while (i >= 0 && stack[i].name !== name) i--;
        if (i >= 0) while (stack.length > i) { if (stack.pop().root) skip--; }
        out.push(tok); continue;
      }
      const at = attrsOf(m[6]), cls = at.class || "";
      const root = name === "noscript" || at["data-i18n"] === "no" || cls.split(/\s+/).some((c) => SKIP_CLASSES.has(c));
      let attrStr = m[6];
      if (skip === 0 && !root) {
        const metaKey = name === "meta" ? (at.name || at.property || "") : "";
        attrStr = attrStr.replace(ATTR_RE, (full, an, dq, sq, bare) => {
          const val = dq ?? sq ?? bare; if (val === undefined) return full;
          const a = an.toLowerCase(); let r;
          if (TEXT_ATTRS.has(a) || (a === "content" && META_KEYS.has(metaKey))) r = opt.str(decode(val), { kind: a === "content" ? "meta" : "attr", tag: name, cls, id: at.id, attr: a === "content" ? metaKey : a });
          else if (a === "href" && name === "a" && opt.href) r = opt.href(decode(val), { tag: name });
          if (r === undefined || r === null || r === decode(val)) return full;
          return an + '="' + esc(r) + '"';
        });
      }
      out.push("<" + m[5] + attrStr + ">");
      if (!VOID.has(name) && !/\/\s*$/.test(m[6])) { stack.push({ name, cls, id: at.id, root }); if (root) skip++; }
      continue;
    }
    if (tok[0] === "<" && tok.length > 1) { out.push(tok); continue; }      // a comment or the doctype
    if (skip > 0 || tok === "<") { out.push(tok); continue; }
    const top = stack[stack.length - 1] || {};
    const lead = tok.match(/^\s*/)[0], trail = tok.slice(lead.length).match(/\s*$/)[0], core = tok.slice(lead.length, tok.length - trail.length);
    if (!core) { out.push(tok); continue; }
    const r = opt.str(decode(core), { kind: "text", tag: top.name, cls: top.cls, id: top.id });
    out.push(r === undefined || r === null || r === decode(core) ? tok : lead + esc(r) + trail);
  }
  return out.join("");
}

/** a short description of where a string is, for the translators: "text of <button#maps-btn>", "meta description", "title of <a.tile>" */
export function describe(info) {
  const el = (info.tag || "") + (info.id ? "#" + info.id : "") + (info.cls ? "." + String(info.cls).split(/\s+/)[0] : "");
  if (info.kind === "text") return info.tag === "title" ? "page title (browser tab and search results)" : "text of <" + el + ">";
  if (info.kind === "attr") return info.attr + " (tooltip or screen reader label) of <" + el + ">";
  if (info.kind === "meta") return info.attr === "description" ? "meta description (search result snippet)" : "social share " + info.attr.replace(/^(og|twitter):/, "");
  if (info.kind === "json") return "label in the page data: " + info.key;
  return "structured data: " + info.key;
}
