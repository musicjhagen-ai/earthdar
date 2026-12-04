/* The menu of maps: the filter box (landing page and the Maps overlay) and the Maps button of a map page.
   The tiles are plain links written into the page by build-pages.mjs; each carries data-k, its lower-case search words (label, title, place names). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);

  // an old address (/?layers=radar#view=...) lands on the page that holds that layer
  const homesEl = $("earthdar-homes");
  if (homesEl) {
    try {
      const homes = JSON.parse(homesEl.textContent), layers = (new URLSearchParams(location.search).get("layers") || "").split(",").filter(Boolean);
      if (layers.length || /(^|[#&])view=/.test(location.hash)) {
        location.replace((window.t ? window.t.base : "") + "/" + ((layers.length && homes[layers[0]]) || "radar") + (layers.length ? "?layers=" + encodeURIComponent(layers.join(",")) : "") + location.hash);
        return;
      }
    } catch (e) { /* show the landing page */ }
  }

  function wire(input, root) {
    const groups = [...root.querySelectorAll(".group")], none = root.querySelector(".none");
    function apply() {
      const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      let n = 0;
      groups.forEach((g) => {
        let any = false;
        g.querySelectorAll(".tile").forEach((t) => { const ok = words.every((w) => (" " + t.dataset.k).indexOf(" " + w) >= 0); t.hidden = !ok; if (ok) { any = true; n++; } });
        g.hidden = !any;
      });
      if (none) none.hidden = n > 0;
    }
    input.addEventListener("input", apply);
    input.addEventListener("keydown", (e) => { if (e.key === "Enter") { const t = root.querySelector(".tile:not([hidden])"); if (t) { e.preventDefault(); location.href = t.getAttribute("href"); } } });
    return apply;
  }

  // category pages: on a phone the category strip scrolls, so bring the current category into view
  const cur = document.querySelector(".bar .cats [aria-current]");
  if (cur && cur.parentElement.scrollWidth > cur.parentElement.clientWidth) cur.parentElement.scrollLeft = cur.offsetLeft - 60;

  // landing page
  const q = $("q"), list = $("list");
  if (q && list) {
    const apply = wire(q, list), pre = new URLSearchParams(location.search).get("q");
    if (pre) { q.value = pre; apply(); }
  }

  // Maps overlay on a map page
  const btn = $("maps-btn"), menu = $("maps-menu"), filter = $("maps-filter");
  if (btn && menu && filter) {
    const apply = wire(filter, menu);
    const open = (yes) => {
      menu.hidden = !yes; btn.setAttribute("aria-expanded", String(yes)); btn.setAttribute("aria-pressed", String(yes));
      if (yes) { filter.value = ""; apply(); filter.focus(); }
    };
    btn.addEventListener("click", () => open(menu.hidden));
    $("maps-close").addEventListener("click", () => { open(false); btn.focus(); });
    document.addEventListener("keydown", (e) => { if (e.key === "Escape" && !menu.hidden) { open(false); btn.focus(); } });
    menu.addEventListener("click", (e) => { if (e.target === menu) open(false); });
  }
})();
