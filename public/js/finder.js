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

  function wire(input, root, withPlaces) {
    const groups = [...root.querySelectorAll(".group")], none = root.querySelector(".none");
    // "Best matches": the pages whose words match best (site-search.js, every page of the site, typos forgiven), best first; Enter opens the first.
    // Without it a map that only holds a matching layer (Australia Radar holds Australia Earthquakes) could come first in the grid.
    // On the home page a "Places" group follows: coordinates and places (Photon), each opening the radar map there.
    const S = window.EarthdarSearch, first = groups[0];
    const group = (cat, title) => {
      const g = document.createElement("section"); g.className = "group"; g.dataset.cat = cat; g.hidden = true;
      const h = document.createElement("h2"); h.textContent = title; const t = document.createElement("div"); t.className = "tiles"; g.append(h, t);
      if (first) first.parentNode.insertBefore(g, first);
      return t;
    };
    const tile = (box, href, tag, name) => { const a = document.createElement("a"); a.className = "tile"; a.href = href; const t = document.createElement("span"); t.className = "tag"; t.textContent = tag; const nm = document.createElement("span"); nm.className = "name"; nm.textContent = name; a.append(t, nm); box.appendChild(a); };
    const btiles = group("best", "Best matches"), ptiles = withPlaces ? group("places", "Places") : null;
    const base = (window.t && window.t.base) || "", radarAt = (lat, lon, z) => base + "/radar#view=" + z + "/" + lat.toFixed(4) + "/" + lon.toFixed(4);
    let pseq = 0, ptimer = 0;
    function placesFor(q) {
      if (!ptiles) return;
      clearTimeout(ptimer); ptiles.textContent = ""; ptiles.parentNode.hidden = true;
      if (!S || q.length < 2) return;
      const c = S.coords(q);
      if (c) { tile(ptiles, radarAt(c.lat, c.lon, 12), "Point", S.fmt(c)); ptiles.parentNode.hidden = false; if (none) none.hidden = true; return; }
      const my = ++pseq;
      ptimer = setTimeout(async () => {
        let feats = []; try { feats = await S.places(q); } catch (e) { return; }
        if (my !== pseq) return;
        const seen = new Set();
        feats.forEach((f) => { const t = S.placeLabel(f), g = f.geometry.coordinates; if (!t || seen.has(t) || seen.size >= 6) return; seen.add(t); tile(ptiles, radarAt(g[1], g[0], 10), S.placeKind(f.properties), t); });
        ptiles.parentNode.hidden = !seen.size; if (seen.size && none) none.hidden = true;
      }, 300);
    }
    function apply() {
      const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      let n = 0;
      if (S && words.length && !S.ready()) S.load().then(apply);
      const here = location.pathname.replace(/\.html$/, "");
      const hits = S && words.length ? S.find(input.value, 8).filter((h) => h.full && h.u !== here).slice(0, 4) : [];
      btiles.textContent = "";
      hits.forEach((h) => tile(btiles, h.u, h.t, h.n));   // the index is English: not every page has a translated copy
      btiles.parentNode.hidden = !hits.length; n += hits.length;
      placesFor(input.value.trim());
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
    const apply = wire(q, list, true), pre = new URLSearchParams(location.search).get("q");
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
