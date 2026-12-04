/* The language menu in the top bar (<details class="lang">, written into the pages that have translations by i18n/build.mjs).
   It closes on a click elsewhere and on Esc, and a language link carries the place on the map (#view=...) and the query string along. */
(function () {
  "use strict";
  var d = document.querySelector("details.lang");
  if (!d) return;
  document.addEventListener("click", function (e) { if (d.open && !d.contains(e.target)) d.open = false; });
  document.addEventListener("keydown", function (e) { if (e.key === "Escape" && d.open) { d.open = false; d.querySelector("summary").focus(); } });
  function shut() { d.open = false; }
  window.addEventListener("scroll", shut, { passive: true }); window.addEventListener("resize", shut);
  d.addEventListener("click", function (e) {
    var a = e.target.closest ? e.target.closest("a") : null;
    if (a) a.href = a.getAttribute("href").split(/[?#]/)[0] + location.search + location.hash;
  });
})();
