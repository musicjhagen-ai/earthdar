/* "What you are looking at": the cards under the map (<section id="layerinfo">, written by build-pages.mjs from src/layer-info) explain each layer: what it shows,
   where its data is from, how it works. Only the cards of the layers that are switched on are shown; core.js announces every change with an "earthdar:layers" event
   and Earthdar.active() lists the layers that are on right now (read once the map is ready). Without JavaScript the cards of the page's own layers stay visible. */
(function () {
  "use strict";
  const sec = document.getElementById("layerinfo");
  if (!sec) return;
  const cards = Array.prototype.slice.call(sec.querySelectorAll("article[data-layer]"));
  function show(on) {
    const set = new Set(on || []);
    let n = 0;
    cards.forEach((c) => { const yes = set.has(c.getAttribute("data-layer")); c.hidden = !yes; if (yes) n++; });
    sec.hidden = n === 0;
  }
  window.addEventListener("earthdar:layers", (e) => show(e.detail && e.detail.on));
  // the layers that are on at the start (the page's own and the ones saved from the last visit): wait for the map code
  let tries = 0;
  (function first() {
    const E = window.Earthdar;
    if (E && E.active) { show(E.active()); return; }
    if (++tries < 80) setTimeout(first, 250);
  })();
})();
