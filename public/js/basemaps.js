/* Earthdar base maps: Streets, Light, Bright, Dark (OpenFreeMap) and Satellite (VersaTiles imagery under OpenFreeMap labels).
   window.EarthdarBase = { list, set(id), current(), mount(position), sources(), isBaseLayer(layer) }

   Switching a base map never loses the app's layers: the new style is applied with map.setStyle(style, { transformStyle }), which carries over every source and layer
   that does not belong to the base map (radar, wind, quakes, hillshade, contours ...), the projection (globe or flat), the terrain and the sky. A layer that sat under the
   labels stays under the labels; one that sat on top stays on top. MapLibre applies the change as a diff, so nothing the app drew is reloaded.

   Self-mounting: this file only needs a <script src="/js/basemaps.js"></script> anywhere after core.js. It waits for window.Earthdar and the map's style, adds one
   connected tab group (Map | Light | Dark | Satellite) to the map's bottom-left, and restores the base map you chose last time (localStorage "earthdar.base").
   Licenses: OpenFreeMap styles and tiles: free, commercial use allowed, credit "OpenFreeMap (c) OpenMapTiles Data from OpenStreetMap" (added by MapLibre from the style).
   Satellite: tiles.versatiles.org (Sentinel-2 CC BY 4.0, NASA Blue Marble public domain, national orthophotos under open licenses), credit link versatiles.org/sources. */
(function () {
  "use strict";
  const OFM = "https://tiles.openfreemap.org/styles/";
  const SAT_TILES = "https://tiles.versatiles.org/tiles/satellite-raster/{z}/{x}/{y}";
  const SAT_ATTR = 'Imagery: Copernicus Sentinel-2, NASA, national orthophotos (<a href="https://versatiles.org/sources/" target="_blank" rel="noopener">VersaTiles</a>)';
  const SAT_ID = "ed-satellite";

  // id, label (the tab), title (the tooltip), url (an OpenFreeMap style) or build (makes a style from another)
  const list = [
    { id: "streets", label: "Map", title: "Streets", url: OFM + "liberty" },
    { id: "light", label: "Light", title: "Light", url: OFM + "positron" },
    { id: "bright", label: "Bright", title: "Bright", url: OFM + "bright" },
    { id: "dark", label: "Dark", title: "Dark", url: OFM + "dark" },
    { id: "satellite", label: "Satellite", title: "Satellite", url: OFM + "liberty", build: satellite },
  ];
  const TABS = ["streets", "light", "dark", "satellite"];   // what the control shows (Bright stays available through set("bright"))
  const byId = (id) => list.find((b) => b.id === id);

  const jsons = {};          // url -> Promise of the style JSON
  function fetchStyle(url) { return jsons[url] || (jsons[url] = fetch(url).then((r) => { if (!r.ok) throw new Error("style " + r.status); return r.json(); }).catch((e) => { delete jsons[url]; throw e; })); }

  /* the satellite style: the picture first, then only the names and borders of OpenFreeMap on top (white with a dark halo) */
  function satellite(lib) {
    const keep = new Set(["place", "water_name", "boundary", "mountain_peak", "aerodrome_label"]);
    const layers = [{ id: "ed-sat", type: "raster", source: SAT_ID, paint: { "raster-fade-duration": 200 } }];
    lib.layers.forEach((l) => {
      if (!l["source-layer"] || !keep.has(l["source-layer"])) return;
      const c = JSON.parse(JSON.stringify(l));
      if (c.type === "symbol") c.paint = Object.assign({}, c.paint, { "text-color": "#ffffff", "text-halo-color": "rgba(0,0,0,0.8)", "text-halo-width": 1.6, "text-halo-blur": 0.5, "icon-opacity": 0 });
      else if (c.type === "line") c.paint = Object.assign({}, c.paint, { "line-color": "#ffffff", "line-opacity": 0.75 });
      else return;
      layers.push(c);
    });
    return {
      version: 8, sprite: lib.sprite, glyphs: lib.glyphs,
      sources: { openmaptiles: lib.sources.openmaptiles, [SAT_ID]: { type: "raster", tiles: [SAT_TILES], tileSize: 256, maxzoom: 17, attribution: SAT_ATTR } },
      layers: layers.filter((l) => l.type !== "raster" || l.id === "ed-sat"),
    };
  }

  async function styleOf(b) {
    const j = await fetchStyle(b.url);
    const s = b.build ? b.build(j) : j;
    return JSON.parse(JSON.stringify(s));
  }

  /* ---------- state ---------- */
  let map = null, cur = "streets", baseSrc = new Set(["openmaptiles", "ne2_shaded"]), token = 0, ctl = null;
  const listeners = [];

  const isBaseLayer = (l) => l.type === "background" || baseSrc.has(l.source);

  /** the style that replaces the old one: the new base map, with every app source and layer carried over */
  function transformer(prev, next) {
    const appSrc = {};
    Object.keys(prev.sources).forEach((k) => { if (!baseSrc.has(k)) appSrc[k] = prev.sources[k]; });
    const app = prev.layers.filter((l) => !isBaseLayer(l));
    const firstSym = prev.layers.findIndex((l) => l.type === "symbol" && baseSrc.has(l.source));
    const under = [], over = [];
    app.forEach((l) => { (firstSym >= 0 && prev.layers.indexOf(l) < firstSym ? under : over).push(l); });
    const out = next.layers.slice();
    const at = out.findIndex((l) => l.type === "symbol");
    if (at >= 0) out.splice(at, 0, ...under); else out.push(...under);
    out.push(...over);
    const s = Object.assign({}, next, { sources: Object.assign({}, next.sources, appSrc), layers: out });
    if (prev.projection) s.projection = prev.projection;
    if (prev.terrain) s.terrain = prev.terrain; else delete s.terrain;
    if (prev.sky) s.sky = prev.sky;
    return s;
  }

  async function set(id, opts) {
    const b = byId(id);
    if (!b) throw new Error("unknown base map " + id);
    opts = opts || {};
    if (!map) { pending = [id, opts]; return; }
    if (id === cur && !opts.force) return;
    const my = ++token;
    const style = await styleOf(b);
    if (my !== token) return;   // a newer choice arrived while this one loaded
    const sources = Object.keys(style.sources);
    map.setStyle(style, { diff: true, transformStyle: transformer });
    baseSrc = new Set(sources);
    cur = id;
    if (opts.remember !== false) window.Earthdar.store.set("base", id);
    if (ctl) ctl.paint();
    map.fire("earthdar:basemap", { id });
    listeners.forEach((f) => { try { f(id); } catch (e) { console.error(e); } });
  }
  let pending = null;

  /* ---------- the control: connected tabs, square, bottom-left of the map (above the dock) ---------- */
  function injectCss() {
    if (document.getElementById("ed-base-css")) return;
    const st = document.createElement("style"); st.id = "ed-base-css";
    st.textContent =
      ".ctrl-base { display: flex; }" +
      ".ctrl-base button { width: auto !important; min-width: 0; height: 29px; padding: 0 10px; margin: 0; border: 0; background: var(--sky-2, #b4dbf5); color: #000; cursor: pointer; font: 700 .8rem/1 var(--font-head, system-ui); letter-spacing: .08em; text-transform: uppercase; }" +
      ".ctrl-base button + button { border-top: 0 !important; border-left: 1px solid #000 !important; }" +
      ".ctrl-base button:hover { background: var(--paper, #eaf6ff); }" +
      '.ctrl-base button[aria-pressed="true"] { background: var(--green, #2fb457); }' +
      '@media (max-width: 640px) { .ctrl-base button { padding: 0 8px; font-size: .74rem; letter-spacing: .05em; } }';
    document.head.appendChild(st);
  }
  class BaseControl {
    onAdd() {
      const c = (this.el = document.createElement("div"));
      c.className = "maplibregl-ctrl maplibregl-ctrl-group ctrl-base";
      c.setAttribute("role", "group"); c.setAttribute("aria-label", "Base map");
      c.innerHTML = TABS.map((id) => { const b = byId(id); return '<button type="button" data-b="' + id + '" title="' + b.title + '" aria-label="' + b.title + '">' + b.label + "</button>"; }).join("");
      c.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) set(b.dataset.b); });
      this.paint();
      return c;
    }
    onRemove() { this.el.remove(); }
    paint() { this.el.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.b === cur))); }
  }
  function mount(position) {
    if (!map) return;
    unmount(); injectCss();
    ctl = new BaseControl(); map.addControl(ctl, position || "bottom-left");
  }
  function unmount() { if (ctl) { map.removeControl(ctl); ctl = null; } }

  /* ---------- satellite tiles: when the server asks us to slow down (429), say so and try again once it has had a moment ---------- */
  function watchSatellite() {
    let timer = null;
    map.on("error", (e) => {
      if (e.sourceId !== SAT_ID) return;
      const st = e.error && e.error.status;
      if (st !== 429 && st !== 503) return;
      window.Earthdar.notice("base", "Satellite tiles are slow, retrying");
      if (timer) return;
      timer = setTimeout(() => { timer = null; const s = map.getSource(SAT_ID); if (s && s.setTiles) s.setTiles([SAT_TILES]); }, 5000);
    });
    map.on("sourcedata", (e) => { if (e.sourceId === SAT_ID && e.isSourceLoaded) window.Earthdar.notice("base", ""); });
  }

  window.EarthdarBase = {
    list: list.map((b) => ({ id: b.id, label: b.label, title: b.title })),
    set, mount, unmount,
    current: () => cur,
    /** the ids of the sources that belong to the base map (everything else on the map belongs to the app) */
    sources: () => new Set(baseSrc),
    isBaseLayer,
    /** is the base map dark (Dark or Satellite): layers that draw black lines may want to switch to white */
    isDark: () => cur === "dark" || cur === "satellite",
    onchange(f) { listeners.push(f); },
  };

  /* ---------- start: wait for core.js and the map's style ---------- */
  function start() {
    map = window.Earthdar.map;
    const go = () => {
      fetchStyle(byId("streets").url).then((j) => { if (cur === "streets") baseSrc = new Set(Object.keys(j.sources)); }).catch(() => {});
      watchSatellite();
      mount();
      const saved = (window.Earthdar.store.get("base", "streets") || "streets");
      const want = pending ? pending[0] : saved;
      if (byId(want) && want !== "streets") set(want, pending ? pending[1] : { remember: false });
    };
    if (map.isStyleLoaded() || (map.style && map.style._loaded)) go(); else map.once("style.load", go);
  }
  (function wait() { if (window.Earthdar && window.Earthdar.map) start(); else setTimeout(wait, 30); })();
})();
