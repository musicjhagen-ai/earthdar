/* About link: the map's (i) control (Terms, Sources, API) gets one more link, About, which opens the "About this map" section below the map.
   The section is plain HTML written by build-pages.mjs, closed by default; nothing is added to the map itself. */
(function () {
  "use strict";
  const tr = window.t || ((key, en) => en);
  const about = document.getElementById("about"), det = about && (about.querySelector("details") || about);
  if (!det) return;
  function open() { det.open = true; if (window.EarthdarSheet) window.EarthdarSheet.open(); about.scrollIntoView({ behavior: "smooth", block: "start" }); }
  function link() {
    const box = document.querySelector(".maplibregl-ctrl-attrib-inner");
    if (!box || box.querySelector("[data-about]")) return;
    const a = document.createElement("a");
    a.href = "#about"; a.dataset.about = "1"; a.textContent = tr("ui.about", "About");
    a.addEventListener("click", (e) => { e.preventDefault(); open(); });
    box.appendChild(document.createTextNode(" · ")); box.appendChild(a);
  }
  // MapLibre rewrites its credits when a source loads, so put the link back whenever it disappears
  function watch() {
    const at = document.querySelector(".maplibregl-ctrl-attrib");
    if (!at) return setTimeout(watch, 300);
    link();
    new MutationObserver(link).observe(at, { childList: true, subtree: true });
  }
  watch();
  if (location.hash === "#about") det.open = true;
  document.querySelectorAll("[data-top]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }));
})();
