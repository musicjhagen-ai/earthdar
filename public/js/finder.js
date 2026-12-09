/* The menu of maps: the filter box (landing page and the Maps overlay) and the Maps button of a map page.
   The tiles are plain links written into the page by build-pages.mjs; each carries data-k, its lower-case search words (label, title, place names). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);

  /* The maps a search box query names, for the place search of the top bar (search.js, sky/common.js): "earthquake" opens the earthquake map
     before any street called Earthquake. strong: every word starts a word of the tile's name or description; weak: only of its search words. */
  const norm = (s) => " " + (s || "").toLowerCase().replace(/[^a-z0-9.]+/g, " ").trim();
  // pages that are not in the maps menu (city hubs and tools): [address, name, search words]
  const HUBS = [
    ["/sunrise-sunset", "Sunrise & Sunset", "sunrise sunset times golden hour blue hour twilight daylight day length dawn dusk"],
    ["/sky-tonight", "Sky Tonight", "sky tonight planets visible moon stargazing stars night sky darkness astronomy"],
    ["/fishing-times", "Fishing Times", "fishing times solunar best time to fish fishing calendar moon"],
    ["/meeting-planner", "Meeting Planner", "meeting planner time zone converter world clock best time to meet call schedule"],
    ["/time-difference", "Time Difference", "time difference between cities time zone hours ahead behind"],
    ["/weather-unit-converter", "Unit Converter", "weather unit converter celsius fahrenheit temperature mph kmh knots wind pressure hpa inhg mm inches heat index wind chill dew point beaufort"],
    ["/growing-zone", "Growing Zones", "growing zone hardiness zone usda planting zone frost dates garden gardening"],
    ["/northern-lights", "Northern Lights", "northern lights aurora borealis tonight forecast"],
    ["/southern-lights", "Southern Lights", "southern lights aurora australis tonight forecast"],
    ["/extremes", "Weather Extremes", "weather extremes hottest coldest place on earth right now records"],
  ];
  window.earthdarMapHits = function (q) {
    const words = q.toLowerCase().replace(/[^a-z0-9.]+/g, " ").split(" ").filter(Boolean), strong = [], weak = [], seen = new Set();
    if (!words.length) return { strong, weak };
    const items = [...document.querySelectorAll("#maps-menu .group:not([data-cat=best]) .tile, #list .group:not([data-cat=best]) .tile")].map((t) => ({ href: t.getAttribute("href"), name: (t.querySelector(".name") || t).textContent.trim(), k: t.dataset.k, title: t.getAttribute("title"), cur: t.getAttribute("aria-current") === "page", label: ((t.querySelector(".tag") || {}).textContent || "").trim() }))
      .concat(HUBS.map((h) => ({ href: h[0], name: h[1], k: h[2], title: "", cur: location.pathname === h[0], tag: "Page", label: "Page" })));
    items.forEach((t) => {
      const href = t.href; if (!href || seen.has(href)) return; seen.add(href);
      const name = t.name, k = norm(t.k), nt = norm(name + " " + (t.title || ""));
      if (!words.every((w) => k.indexOf(" " + w) >= 0 || nt.indexOf(" " + w) >= 0)) return;
      const nn = norm(name), hit = { href, name, tag: t.tag || "Map", label: t.label, here: t.cur, inName: words.filter((w) => nn.indexOf(" " + w) >= 0).length, first: nn.indexOf(" " + words[0]) === 0 };
      (words.every((w) => nt.indexOf(" " + w) >= 0 || (t.tag && k.indexOf(" " + w) >= 0)) ? strong : weak).push(hit);
    });
    // most query words in the name first ("wildfire smoke": Wildfire Smoke before Wildfires), then a name that starts with the query, then the shorter name
    const order = (a, b) => b.inName - a.inName || b.first - a.first || a.name.length - b.name.length;
    strong.sort(order); weak.sort(order);
    return { strong, weak };
  };
  /** the list rows of a search box: map rows link to the map, place rows call pick(place); maps the name matches come first */
  window.earthdarSearchRows = function (list, q, places, label, pick) {
    const hits = window.earthdarMapHits(q), row = (b) => { const li = document.createElement("li"); li.appendChild(b); list.appendChild(li); };
    const mapRow = (h) => {
      const a = document.createElement("a"); a.href = h.here ? location.pathname : h.href; a.className = "hit-map";
      const k = document.createElement("span"); k.className = "k"; k.textContent = h.tag; a.appendChild(k); a.prepend(document.createTextNode(h.name)); row(a);
    };
    list.innerHTML = "";
    hits.strong.slice(0, 4).forEach(mapRow);
    const shown = new Set();
    places.forEach((f) => { const t = label(f); if (shown.has(t)) return; shown.add(t); const b = document.createElement("button"); b.type = "button"; b.textContent = t; b.onclick = () => pick(f); row(b); });
    if (!hits.strong.length) hits.weak.slice(0, 3).forEach(mapRow);
    list.hidden = !list.children.length;
  };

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
    // "Best matches": the maps and pages whose name or description the words name, best first (earthdarMapHits); Enter opens the first.
    // Without it a map that only holds a matching layer (Australia Radar holds Australia Earthquakes) could come first in the grid.
    const first = groups[0], best = document.createElement("section");
    best.className = "group"; best.dataset.cat = "best"; best.hidden = true;
    best.innerHTML = "<h2>Best matches</h2>"; const btiles = document.createElement("div"); btiles.className = "tiles"; best.appendChild(btiles);
    if (first) first.parentNode.insertBefore(best, first);
    function apply() {
      const words = input.value.toLowerCase().split(/\s+/).filter(Boolean);
      let n = 0;
      const hits = words.length ? window.earthdarMapHits(input.value).strong.slice(0, 4) : [];
      btiles.textContent = "";
      hits.forEach((h) => { const a = document.createElement("a"); a.className = "tile"; a.href = h.href; const t = document.createElement("span"); t.className = "tag"; t.textContent = h.label || h.tag; const nm = document.createElement("span"); nm.className = "name"; nm.textContent = h.name; a.append(t, nm); btiles.appendChild(a); });
      best.hidden = !hits.length; n += hits.length;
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
