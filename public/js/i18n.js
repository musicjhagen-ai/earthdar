/* t(key, English, vars): the text of an interface string in the language of the page. Loaded on TRANSLATED pages only (build-pages.mjs, i18n/build.mjs), after
   /i18n/<lang>.js, which sets window.EARTHDAR_I18N = { lang, locale, dir, m: { key: translation } }. Code that wraps a string also works without this file
   (its own one-line fallback returns the English text), so an English page and a page that is not translated load nothing.
     tr("ui.units", "Units")                                  -> "Einheiten" on /de/..., "Units" everywhere else
     tr("ui.n_items", "{n} items", { n: 12 })                 -> "12 Elemente"
   The English text is the fallback for a missing or empty translation, so a key or a blank is never shown. The keys and the English texts are collected from the
   code by `node tools/i18n.mjs extract` (every tr("key", "English") call), so write the English as one plain string literal.
   t.lang the language code of the page ("de"), t.locale its BCP 47 tag for Intl (toLocaleString(t.locale)), t.dir "ltr" | "rtl", t.base "/de" (the prefix of the
   addresses of translated pages, "" in English). */
(function () {
  "use strict";
  var D = window.EARTHDAR_I18N || {}, M = D.m || {}, has = Object.prototype.hasOwnProperty;
  function t(key, en, vars) {
    var s = has.call(M, key) && M[key] ? M[key] : en;
    return vars ? s.replace(/\{(\w+)\}/g, function (m, k) { return has.call(vars, k) ? vars[k] : m; }) : s;
  }
  t.lang = D.lang || "en"; t.locale = D.locale; t.dir = D.dir || "ltr"; t.base = D.lang ? "/" + D.lang : "";
  window.t = t;
})();
