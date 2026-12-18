// The translation step of build-pages.mjs. build-pages.mjs hands every finished English page to pages(rel, html); for a page that is in
// the scope (i18n/config.mjs) this returns the English page (with hreflang links and the language menu) and one translated copy per language
// (public/<code>/<same path>), made by replacing the English strings of the page with the translations of the translation memory.
// Nothing here runs in a browser or in the Worker: the result is plain static files.
//
//   I18N_EXTRACT=1 node build-pages.mjs     only collects the strings of the scoped pages into i18n/.scan.json (node tools/i18n.mjs extract does this)
//   I18N_MISSING=error|warn|off              what to do about strings without a translation (default: config.mjs)

import fs from "node:fs";
import path from "node:path";
import { SOURCE, LANGUAGES, SCOPE, SCOPE_EXCLUDE, ON_MISSING, STALE, MAX_TEXT, PROSE, MIN_COVERAGE } from "./config.mjs";
import { ROOT, I18N_DIR, loadEn, loadMem, loadGlossary, memoryStatus, normalize, fillNums, translatable, transformHtml, describe, writeJson, esc, sha, decode } from "./core.mjs";
import { namedStrings, CHROME } from "./names.mjs";

/** every language in use: the real ones, plus a test language when I18N_TEST_LANG=xx is set (see tools/i18n.mjs, engine "pseudo") */
export function activeLanguages(env = process.env) {
  const extra = (env.I18N_TEST_LANG || "").split(",").filter(Boolean).map((code) => ({ code, name: code.toUpperCase(), english: "test language " + code, hreflang: code, locale: code + "_XX", dir: "ltr", m2m: "english" }));
  return LANGUAGES.concat(extra.filter((x) => !LANGUAGES.some((l) => l.code === x.code)));
}

const globRe = (g) => new RegExp("^" + g.replace(/[.+?^${}()|[\]\\]/g, "\\$&").replace(/\*/g, ".*") + "$");
/** "index.html" -> "index", "radar/cities.html" -> "radar/cities" */
export const relName = (rel) => rel.replace(/\.html$/, "");
/** the public address of a generated page: "index.html" -> "/", "radar.html" -> "/radar" */
export const pathOfRel = (rel) => (relName(rel) === "index" ? "/" : "/" + relName(rel));

export function createI18n({ SITE, CATEGORIES, PAGES, LAYERS, pagesIn, extract = !!process.env.I18N_EXTRACT, env = process.env, log = console.log, source = {} }) {   // source: { en, mem(code) } instead of the files (tests)
  const mode = env.I18N_MISSING || ON_MISSING;
  const langs = activeLanguages(env);
  const en = source.en || loadEn();
  const index = new Map();                                          // normalized English -> key
  for (const [key, s] of Object.entries(en.strings)) if (s.kind !== "client" && !index.has(s.en)) index.set(s.en, key);

  // ---- scope
  const groups = new Set(), globs = [];
  for (const entry of SCOPE) {
    if (entry === "@home") groups.add("index");
    else if (entry === "@categories") CATEGORIES.filter((c) => pagesIn(c.slug).length).forEach((c) => groups.add(c.slug));
    else if (entry === "@catalog") PAGES.filter((p) => !p.hidden).forEach((p) => groups.add(p.slug));
    else globs.push(globRe(entry));
  }
  const excl = SCOPE_EXCLUDE.map(globRe);
  const inScope = (rel) => { if (!rel.endsWith(".html") || rel === "404.html") return false; const n = relName(rel); return (groups.has(n) || globs.some((g) => g.test(n))) && !excl.some((g) => g.test(n)); };
  const inScopePath = (p) => inScope(p === "/" ? "index.html" : p.slice(1) + ".html");

  // ---- which languages get pages: enough of the page strings translated (a language with next to nothing would only publish English under another address)
  const pageKeys = Object.keys(en.strings).filter((k) => en.strings[k].kind !== "client");
  const status = {}, active = [];
  for (const L of langs) {
    const st = (status[L.code] = memoryStatus(en, (source.mem || loadMem)(L.code), { fake: env.I18N_ALLOW_FAKE === "1" }));
    const done = st.ok.length + st.stale.length, cov = pageKeys.length ? done / pageKeys.length : 0;
    L.coverage = cov;
    if (!extract && cov >= MIN_COVERAGE) active.push(L);
    else if (!extract && done) log("i18n: " + L.code + " is " + Math.round(cov * 100) + "% translated (needs " + Math.round(MIN_COVERAGE * 100) + "%): no pages made");
  }
  const forceAll = env.I18N_MIN_COVERAGE === "0";
  if (forceAll && !extract) for (const L of langs) if (!active.includes(L)) active.push(L);
  active.sort((a, b) => langs.indexOf(a) - langs.indexOf(b));
  const byCode = Object.fromEntries(langs.map((l) => [l.code, l]));

  // ---- addresses
  const url = (p) => SITE.origin + p;
  const langPath = (L, p) => (p === "/" ? "/" + L.code + "/" : "/" + L.code + p);
  /** a language version's address -> the English address ("/de/radar" -> "/radar", "/de/" -> "/") */
  const englishPath = (p) => { for (const L of langs) { if (p === "/" + L.code || p === "/" + L.code + "/") return "/"; if (p.startsWith("/" + L.code + "/")) return p.slice(L.code.length + 1); } return p; };
  /** [[language, address], ...] of a page in scope (English first), or [] */
  const alternates = (p0) => { const p = englishPath(p0); return active.length && inScopePath(p) ? [[SOURCE, p]].concat(active.map((L) => [L, langPath(L, p)])) : []; };

  // ---- scan state (extract mode)
  const found = new Map();                                          // normalized English -> { key, ctx, pages:Set }
  const unregistered = new Map();                                   // strings of scoped pages that en.json does not know yet
  const named = namedStrings({ SITE, CATEGORIES, PAGES, LAYERS });

  // Not interface text: names of places and the table cells of live data. They are translated only when the catalog or the chrome table names them.
  // (A city or state in a tile, a link or a table cell; the question of a FAQ in the structured data; the tooltip of a tile that is not a catalog map.)
  const DATA_TAGS = new Set(["a", "td", "li", "dt", "dd"]);
  const protectedTerms = new Set(loadGlossary().protected);
  // class "tx" on a data tag (the <dt>/<dd> of a FAQ) says: this is page text, translate it. {n3} (four numbers or more) only marks data in short strings.
  const isTx = (info) => /(^|\s)tx(\s|$)/.test(info.cls || "");
  const eligible = (norm, info) => !protectedTerms.has(norm) && (named.has(norm) || !(info.kind === "ld" || (/\{n3\}/.test(norm) && norm.length <= PROSE && !isTx(info)) || (info.kind === "text" && ((DATA_TAGS.has(info.tag) && !isTx(info)) || /(^|\s)(tag|name)(\s|$)/.test(info.cls || ""))) || (info.kind === "attr" && info.tag === "a")));

  // A paragraph with links inside (hub text, class "txb", src/hub-copy.js) is ONE string, tags and all. The block is marked data-i18n="no" afterwards, so the
  // text-node walker leaves its pieces alone. fn(text) gets the English with entities decoded and returns the text to put in (tags kept), or undefined.
  const BLOCK_RE = /<(p|dd)( class="[^"]*\btxb\b[^"]*")>([\s\S]*?)<\/\1>/g;
  const escText = (s) => s.split(/(<\/?a\b[^>]*>)/).map((p, i) => (i % 2 ? p : esc(p))).join("");
  const blocks = (html, fn, hrefs = null) => html.replace(BLOCK_RE, (m, tag, attrs, inner) => {
    const r = fn(decode(inner));
    let out = r == null ? inner : escText(r);
    if (hrefs) out = out.replace(/<a href="([^"]*)"/g, (x, h) => '<a href="' + (hrefs(h) || h) + '"');
    return "<" + tag + attrs + ' data-i18n="no">' + out + "</" + tag + ">";
  });

  function scanStr(rel) {
    return (text, info) => {
      const { norm } = normalize(text);
      if (!translatable(norm, MAX_TEXT) || !eligible(norm, info)) return undefined;
      let f = found.get(norm);
      if (!f) { const nm = named.get(norm); f = { key: nm ? nm.key : "p." + sha(norm), ctx: nm ? nm.note : describe(info), pages: new Set() }; found.set(norm, f); }
      f.pages.add(relName(rel));
      return undefined;
    };
  }
  function strFor(L, rel) {
    const st = status[L.code];
    return (text) => {
      const { norm, nums } = normalize(text);
      if (!translatable(norm, MAX_TEXT)) return undefined;
      const key = index.get(norm);
      if (!key) return undefined;
      const tr = st.text(key); if (tr == null) return undefined;
      if (STALE === "english" && st.stale.includes(key)) return undefined;
      return fillNums(tr, nums);
    };
  }

  // ---- one translated page
  const hrefFor = (L) => (h) => {
    if (!h.startsWith("/") || h.startsWith("//")) return undefined;
    const m = /^([^?#]*)([\s\S]*)$/.exec(h), p = m[1];
    return inScopePath(p) ? langPath(L, p) + m[2] : undefined;
  };
  const urlFor = (L) => (s) => {
    if (!s.startsWith(SITE.origin)) return undefined;
    const m = /^([^?#]*)([\s\S]*)$/.exec(s.slice(SITE.origin.length) || "/"), p = m[1] || "/";
    return inScopePath(p) ? SITE.origin + langPath(L, p) + m[2] : undefined;
  };
  const label = (key, L) => { const e = CHROME[key]; if (!e) return key; const n = normalize(e[0]).norm, k = index.get(n), tr = k && L !== SOURCE ? status[L.code].text(k) : null; return tr || e[0]; };

  function menuHtml(L, p) {
    const links = [[SOURCE, p]].concat(active.map((x) => [x, langPath(x, p)])).map(([x, href]) =>
      '<a href="' + href + '" lang="' + x.hreflang + '" hreflang="' + x.hreflang + '"' + (x === L ? ' aria-current="true"' : "") + ">" + esc(x.name) + "</a>").join("");
    const word = esc(label("chrome.language", L));
    return '<details class="lang" data-i18n="no"><summary aria-label="' + word + '" title="' + word + '">' + esc(L.name) + '</summary><nav class="tabs" aria-label="' + word + '">' + links + "</nav></details>";
  }
  function head(html, L, p) {
    const self = url(L === SOURCE ? p : langPath(L, p));
    let h = html.replace(/<link rel="canonical" href="[^"]*">/, '<link rel="canonical" href="' + self + '">\n' +
      alternates(p).map(([x, q]) => '<link rel="alternate" hreflang="' + x.hreflang + '" href="' + url(q) + '">').join("\n") + '\n<link rel="alternate" hreflang="x-default" href="' + url(p) + '">');
    if (L !== SOURCE) {
      h = h.replace(/<html lang="en">/, '<html lang="' + L.hreflang + '"' + (L.dir === "rtl" ? ' dir="rtl"' : "") + ">")
        .replace(/<meta property="og:url" content="[^"]*">/, '<meta property="og:url" content="' + self + '">')
        .replace(/<meta property="og:locale" content="[^"]*">/, '<meta property="og:locale" content="' + L.locale + '">')
        .replace("</head>", '<script src="/i18n/' + L.code + '.js"></script><script src="/js/i18n.js"></script>\n</head>');
    }
    return h.replace("</header>", menuHtml(L, p) + "\n</header>").replace("</body>", '<script src="/js/lang.js" defer></script>\n</body>');
  }
  function translate(html, L, rel) {
    const p = pathOfRel(rel);
    const str = strFor(L, rel);
    return head(transformHtml(blocks(html, (t) => str(t), hrefFor(L)), { str, href: hrefFor(L), url: urlFor(L) }), L, p)
      .replace(/(<a class="tile[^"]*"[^>]*?)data-k="([^"]*)"([^>]*>)([\s\S]*?)<\/a>/g, (m, a, k, b, inner) => {     // the menu filter also finds a map by its translated name
        const words = (inner.match(/<span class="name">([^<]*)<\/span>/) || [])[1];
        return words ? a + 'data-k="' + k + " " + esc(words.toLowerCase().replace(/&[#\w]+;/g, " ").replace(/[^\p{L}\p{N}.]+/gu, " ").trim()) + '"' + b + inner + "</a>" : m;
      });
  }

  /** the pages to write for one generated page: [[rel, html], ...] (the English page first) */
  function pages(rel, html) {
    if (!inScope(rel)) return [[rel, html]];
    const BLOCK = { kind: "text", tag: "p", cls: "txb" };
    if (extract) { const s = scanStr(rel); transformHtml(blocks(html, (t) => s(t, BLOCK)), { str: s }); return [[rel, html]]; }
    const reg = (t, info) => { const { norm } = normalize(t); if (translatable(norm, MAX_TEXT) && eligible(norm, info) && !index.has(norm)) unregistered.set(norm, relName(rel)); return undefined; };
    transformHtml(blocks(html, (t) => reg(t, BLOCK)), { str: reg });
    if (!active.length) return [[rel, html]];
    return [[rel, head(html, SOURCE, pathOfRel(rel))]].concat(active.map((L) => [L.code + "/" + rel, translate(html, L, rel)]));
  }

  /** the folders (under public/) that hold translated pages, so that the build can remove the ones whose page left the scope */
  const dirs = (OUT) => {
    const d = [];
    const walk = (rel) => { d.push(rel); const abs = path.join(OUT, rel); if (!fs.existsSync(abs)) return; for (const f of fs.readdirSync(abs, { withFileTypes: true })) if (f.isDirectory()) walk(rel + "/" + f.name); };
    for (const L of langs) walk(L.code);
    return d;
  };

  /** after the last page: the browser dictionaries, the scan, the summary. write(rel, content) is build-pages.mjs's writer. Returns the number of files written. */
  function finish(write) {
    let changed = 0;
    if (extract) {
      const strings = {};
      for (const [norm, f] of found) strings[f.key] = { en: norm, ctx: f.ctx + " (" + [...f.pages].slice(0, 2).join(", ") + (f.pages.size > 2 ? " +" + (f.pages.size - 2) + " more" : "") + ")", kind: "page" };
      writeJson(path.join(I18N_DIR, ".scan.json"), { version: 1, strings });
      log("i18n: scanned " + found.size + " strings of " + "the pages in scope");
      return 0;
    }
    for (const L of active) {                                        // /i18n/<code>.js: the dictionary of the browser code (t() in public/js/i18n.js)
      const st = status[L.code], m = {};
      for (const [key, s] of Object.entries(en.strings)) if (s.kind === "client") { const t = st.text(key); if (t) m[key] = t; }
      const body = "window.EARTHDAR_I18N=" + JSON.stringify({ lang: L.code, locale: L.hreflang, dir: L.dir, m }) + ";\n";
      if (write("i18n/" + L.code + ".js", body)) changed++;
    }
    if (mode !== "off") {
      const lines = [];
      for (const L of active) { const st = status[L.code]; if (st.missing.length || st.stale.length) lines.push(L.code + ": " + st.missing.length + " missing, " + st.stale.length + " stale"); }
      if (unregistered.size) lines.push(unregistered.size + " strings on scoped pages are not in i18n/en.json (run: node tools/i18n.mjs extract)");
      if (lines.length) {
        if (env.I18N_VERBOSE) for (const [t, r] of [...unregistered].slice(0, 25)) log("  not in en.json: " + JSON.stringify(t) + " (" + r + ")");
        const msg = "i18n: " + lines.join("; ");
        if (mode === "error") throw new Error(msg + " (I18N_MISSING=error)");
        log(msg);
      }
    }
    log("i18n: " + (active.length ? active.map((l) => l.code).join(", ") : "no language active") + " on " + [...groups].length + " + " + globs.length + " page rules");
    return changed;
  }

  return { pages, finish, alternates, inScope, inScopePath, active, langs, dirs, pathOfRel, langPath, scopeRels: () => groups };
}
