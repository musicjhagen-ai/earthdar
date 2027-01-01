/* Earthdar base maps: Streets, Light, Bright, Dark (OpenFreeMap) and Satellite (VersaTiles imagery under OpenFreeMap labels).
   window.EarthdarBase = { list, set(id), current(), mount(position), sources(), isBaseLayer(layer) }

   Switching a base map never loses the app's layers: the new style is applied with map.setStyle(style, { transformStyle }), which carries over every source and layer
   that does not belong to the base map (radar, wind, quakes, hillshade, contours ...), the projection (globe or flat), the terrain and the sky. A layer that sat under the
   labels stays under the labels; one that sat on top stays on top. MapLibre applies the change as a diff, so nothing the app drew is reloaded.

   Self-mounting: this file only needs a <script src="/js/basemaps.js"></script> anywhere after core.js. It waits for window.Earthdar and the map's style, adds one
   button (a list: Map, Light, Dark, Satellite) to the map controls column (top right), and restores the base map you chose last time on this kind of map (localStorage "earthdar.base.<the page's own base map>"; the older single "earthdar.base" is no longer read).
   Licenses: OpenFreeMap styles and tiles: free, commercial use allowed, credit "OpenFreeMap (c) OpenMapTiles Data from OpenStreetMap" (added by MapLibre from the style).
   Satellite: tiles.versatiles.org (Sentinel-2 CC BY 4.0, NASA Blue Marble public domain, national orthophotos under open licenses), credit link versatiles.org/sources. */
(function () {
  "use strict";
  const tr = window.t || ((key, en, vars) => (vars ? en.replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m)) : en));   // t() of public/js/i18n.js on translated pages
  const OFM = "https://tiles.openfreemap.org/styles/";
  const SAT_TILES = "https://tiles.versatiles.org/tiles/satellite-raster/{z}/{x}/{y}";
  const SAT_ATTR = 'Imagery: Copernicus Sentinel-2, NASA, national orthophotos (<a href="https://versatiles.org/sources/" target="_blank" rel="noopener">VersaTiles</a>)';
  const SAT_ID = "ed-satellite";

  /* Light: OpenFreeMap's "positron" has gray land beside gray water. The land becomes warm paper and the water a clear soft blue, so the coast reads at a glance
     (the first value of each pair is the layer id, the second its paint property). Only colors change. */
  const LIGHT_TINT = [["background", "background-color", "rgb(245,242,233)"], ["water", "fill-color", "rgb(160,196,222)"], ["park", "fill-color", "rgb(222,233,214)"],
    ["landcover_wood", "fill-color", "rgb(214,226,206)"], ["landuse_residential", "fill-color", "rgb(237,233,224)"],
    // quieter borders (countries a little firmer than states) and deeper blue sea names, so the names read on the blue water
    ["boundary_2", "line-color", "rgb(178,170,160)"], ["boundary_disputed", "line-color", "rgb(178,170,160)"], ["boundary_3", "line-color", "rgb(208,202,194)"],
    ["water_name_point_label", "text-color", "rgb(52,92,134)"], ["water_name_line_label", "text-color", "rgb(52,92,134)"]];
  // a soft pale glow along every coast and a thin bright edge on it, right above the water
  const COAST = [
    { id: "ed-coast-glow", type: "line", source: "openmaptiles", "source-layer": "water", layout: { "line-join": "round" }, paint: { "line-color": "rgb(214,232,245)", "line-opacity": 0.55, "line-blur": 3, "line-width": ["interpolate", ["linear"], ["zoom"], 0, 2, 8, 6] } },
    { id: "ed-coast", type: "line", source: "openmaptiles", "source-layer": "water", layout: { "line-join": "round" }, paint: { "line-color": "rgb(238,246,251)", "line-opacity": 0.9, "line-width": ["interpolate", ["linear"], ["zoom"], 0, 0.5, 8, 1.4] } },
  ];
  // id, label (the tab), title (the tooltip), url (an OpenFreeMap style) or build (makes a style from another)
  const list = [
    { id: "streets", label: tr("ui.base_map", "Map"), title: tr("ui.base_streets", "Streets"), url: OFM + "liberty" },
    { id: "light", label: tr("ui.base_light", "Light"), title: tr("ui.base_light", "Light"), url: OFM + "positron", tint: LIGHT_TINT },
    { id: "bright", label: tr("ui.base_bright", "Bright"), title: tr("ui.base_bright", "Bright"), url: OFM + "bright" },
    { id: "dark", label: tr("ui.base_dark", "Dark"), title: tr("ui.base_dark", "Dark"), url: OFM + "dark" },
    { id: "satellite", label: tr("ui.base_satellite", "Satellite"), title: tr("ui.base_satellite", "Satellite"), url: OFM + "liberty", build: (lib) => (window.Earthdar.page.ui === "radar" ? radarSatellite(lib) : satellite(lib)) },
  ];
  const TABS = ["streets", "light", "dark", "satellite"];   // what the control shows (Bright stays available through set("bright"))
  const byId = (id) => list.find((b) => b.id === id);

  const jsons = {};          // url -> Promise of the style JSON
  function fetchStyle(url) { return jsons[url] || (jsons[url] = fetch(url).then((r) => { if (!r.ok) throw new Error("style " + r.status); return r.json(); }).catch((e) => { delete jsons[url]; throw e; })); }

  /* The main radar (ui: "radar"): the satellite picture, then the rain, and over the rain the borders, the main roads, the road numbers and the town names, so a place can be found
     under any storm. The rain goes under the first label layer of the style (core.js firstSymbol), so an empty label layer marks the spot and the lines come after it. */
  function radarSatellite(lib) {
    const s = satellite(lib), W = (a) => ["interpolate", ["linear"], ["zoom"]].concat(a), src = { source: "openmaptiles", "source-layer": "transportation" };
    const cls = (...c) => ["all", ["match", ["get", "class"], c, true, false], ["!=", ["get", "ramp"], 1]];
    const road = (id, filter, minzoom, color, width, opacity) => Object.assign({ id, type: "line", minzoom, filter, layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": color, "line-width": width, "line-opacity": opacity } }, src);
    const roads = [
      road("ed-road-minor", cls("minor", "service"), 12, "#cdd6ee", W([12, 0.4, 15, 2]), 0.55),
      road("ed-road-mid", cls("secondary", "tertiary"), 9, "#cdd6ee", W([9, 0.4, 14, 2.4]), 0.6),
      road("ed-road-main", cls("primary", "trunk"), 6.6, "#d6def4", W([6.6, 0.5, 8, 1, 14, 3.4]), W([6.6, 0.4, 8, 0.75])),
      road("ed-road-motor-case", cls("motorway"), 5, "#101c2c", W([5, 1, 7, 2.8, 14, 8]), 0.55),
      road("ed-road-motor", cls("motorway"), 5, "#dfe6fb", W([5, 0.5, 7, 1.5, 14, 5]), W([5, 0.6, 7, 0.95])),
    ];
    const lines = s.layers.filter((l) => l.type === "line"), labels = s.layers.filter((l) => l.type === "symbol");
    lines.forEach((l) => { l.paint["line-opacity"] = 0.7; });
    labels.forEach((l) => { l.paint["text-halo-color"] = "rgba(8,16,24,0.92)"; l.paint["text-halo-width"] = 1.8; l.paint["text-halo-blur"] = 0.2; if (/^label_(city|town|village|other)/.test(l.id)) l.paint["icon-opacity"] = 1; });
    const shields = lib.layers.filter((l) => /^(highway-shield-us-interstate|road_shield_us|highway-shield-non-us)$/.test(l.id)).map((l) => JSON.parse(JSON.stringify(l)));
    shields.forEach((l) => { l.minzoom = Math.max(6, (l.minzoom || 7) - 1); });
    const mark = { id: "ed-under-here", type: "symbol", source: "openmaptiles", "source-layer": "place", filter: ["==", ["get", "class"], "nothing"], layout: {} };
    // one even dark sea: the picture's own sea has dark and pale patches that read as rain
    const sea = { id: "ed-sea", type: "fill", source: "openmaptiles", "source-layer": "water", paint: { "fill-color": "#14293a", "fill-opacity": W([2, 0.55, 5, 0.86]) } };
    const sat = s.layers.filter((l) => l.type === "raster"); sat.forEach((l) => { l.paint = Object.assign({}, l.paint, { "raster-brightness-max": 0.84, "raster-saturation": -0.12 }); });
    s.layers = sat.concat([sea, mark], lines, roads, shields, labels);
    return s;
  }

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

  function tint(style, rules) {
    for (const [id, prop, color] of rules) { const l = style.layers.find((x) => x.id === id); if (l && l.paint && l.paint[prop] !== undefined) l.paint[prop] = color; }
    const i = style.layers.findIndex((x) => x.id === "water");
    if (i >= 0 && rules === LIGHT_TINT) style.layers.splice(i + 1, 0, ...JSON.parse(JSON.stringify(COAST)));
    return style;
  }

  async function styleOf(b) {
    const j = await fetchStyle(b.url);
    const s = b.build ? b.build(j) : j;
    const copy = JSON.parse(JSON.stringify(s));
    return b.tint ? tint(copy, b.tint) : copy;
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

  // the base map a page opens on (src/catalog.js: base on a page or its first layer: Dark under aurora, Light under colored weather, Satellite under terrain), "streets" without one.
  // A visitor's own pick is remembered per kind of page (the page's own base map), so choosing Light under the weather maps never turns the aurora map light too.
  const pageBase = () => (window.Earthdar.page && window.Earthdar.page.base) || "streets";
  const memKey = () => "base." + pageBase();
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
    if (opts.remember !== false) window.Earthdar.store.set(memKey(), id);
    if (ctl) ctl.paint();
    map.fire("earthdar:basemap", { id });
    listeners.forEach((f) => { try { f(id); } catch (e) { console.error(e); } });
  }
  let pending = null;

  /* ---------- the control: one button in the map controls column (top right); it opens a short list to its left ---------- */
  class BaseControl {
    onAdd() {
      const c = (this.el = document.createElement("div"));
      c.className = "maplibregl-ctrl maplibregl-ctrl-group ctrl-basebtn";
      c.innerHTML = '<button type="button" title="' + tr("ui.base_map_button", "Base map") + '" aria-label="' + tr("ui.base_map_button", "Base map") + '" aria-haspopup="true"><svg viewBox="0 0 20 20" fill="none" stroke="#000" stroke-width="1.5" aria-hidden="true"><path d="M10 3l7.5 4-7.5 4-7.5-4z"/><path d="M2.5 10.5l7.5 4 7.5-4M2.5 13.5l7.5 4 7.5-4"/></svg></button>';
      c.firstChild.onclick = (e) => { e.stopPropagation(); window.Earthdar.openMenu(c.firstChild, TABS.map((id) => ({ id, label: byId(id).label, title: byId(id).title, on: id === cur })), (id) => set(id), "right"); };
      return c;
    }
    onRemove() { this.el.remove(); }
    paint() {}
  }
  function mount(position) {
    if (!map) return;
    unmount();
    ctl = new BaseControl(); map.addControl(ctl, position || "top-right");
  }
  function unmount() { if (ctl) { map.removeControl(ctl); ctl = null; } }

  /* ---------- satellite tiles: when the server asks us to slow down (429), say so and try again once it has had a moment ---------- */
  function watchSatellite() {
    let timer = null;
    map.on("error", (e) => {
      if (e.sourceId !== SAT_ID) return;
      const st = e.error && e.error.status;
      if (st !== 429 && st !== 503) return;
      window.Earthdar.notice("base", tr("ui.sat_slow", "Satellite tiles are slow, retrying"));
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
      const saved = window.Earthdar.store.get(memKey(), "") || pageBase();   // the visitor's choice for this kind of map, else the page's own (src/catalog.js: base)
      const want = pending ? pending[0] : saved;
      if (byId(want) && want !== "streets") set(want, pending ? pending[1] : { remember: false });
    };
    if (map.isStyleLoaded() || (map.style && map.style._loaded)) go(); else map.once("style.load", go);
  }
  (function wait() { if (window.Earthdar && window.Earthdar.map) start(); else setTimeout(wait, 30); })();
})();
