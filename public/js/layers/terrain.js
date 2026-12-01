/* Terrain layers (client only, free public tiles, no key, no Worker):
     terrain3d  "3D Terrain"    the map lifted into relief (map.setTerrain), exaggeration 1x / 1.5x / 2x; works on the globe and on the flat map
     hillshade  "Hillshade"     shaded relief from the same elevation tiles
     contours   "Contour Lines" contour lines with labels in m or ft, the interval follows the zoom (maplibre-contour, drawn in the browser)
     elevation  "Elevation"     hypsometric colors (MapLibre color-relief) and a click for the height of any point
   Elevation: Mapterhorn terrarium tiles https://tiles.mapterhorn.com/{z}/{x}/{y}.webp (Copernicus GLO-30 plus national lidar, all open licenses, commercial use allowed;
   credit "(c) Mapterhorn", whose page lists every source). Contours: maplibre-contour 0.2.0 (BSD-3-Clause) from jsDelivr, loaded the first time Contour Lines is switched on,
   with a subresource integrity hash. Base map switching (basemaps.js) carries these layers over; they work without it too. */
(function () {
  "use strict";
  const DEM = "https://tiles.mapterhorn.com/{z}/{x}/{y}.webp";
  const ATTR = '<a href="https://mapterhorn.com/attribution" target="_blank" rel="noopener">&copy; Mapterhorn</a>';
  const CONTOUR_JS = "https://cdn.jsdelivr.net/npm/maplibre-contour@0.2.0/dist/index.min.js";
  const CONTOUR_SRI = "sha384-tof7uhq/tluhorxY8y26FzPZxzCsiDFISkCIi6oZjlcL5F0RQoJRlWTT0wdps50A";
  const FT = 3.28084;
  const dark = () => !!(window.EarthdarBase && window.EarthdarBase.isDark());
  const onBase = (f) => { if (window.EarthdarBase && window.EarthdarBase.onchange) window.EarthdarBase.onchange(f); };
  const store = () => window.Earthdar.store;

  function css() {
    if (document.getElementById("ed-terrain-css")) return;
    const st = document.createElement("style"); st.id = "ed-terrain-css";
    st.textContent =
      ".ed-ramp{display:flex;align-items:center;gap:8px}.ed-ramp i{display:block;width:140px;height:12px;border:1px solid #000;flex:none}" +
      ".ed-ramp span{font:400 .8rem/1 var(--font-mono);font-variant-numeric:tabular-nums}" +
      "@media (max-width:640px){.ed-ramp{padding:0 10px}.ed-ramp i{width:90px}}";
    document.head.appendChild(st);
  }

  /* ---------- helpers ---------- */
  function addDem(map, id) {
    if (!map.getSource(id)) map.addSource(id, { type: "raster-dem", tiles: [DEM], encoding: "terrarium", tileSize: 512, maxzoom: 14, attribution: ATTR });
  }
  function dropDem(map, id) { if (map.getSource(id)) map.removeSource(id); }
  const drop = (map, layers, sources) => { layers.forEach((l) => { if (map.getLayer(l)) map.removeLayer(l); }); sources.forEach((s) => { if (map.getSource(s)) map.removeSource(s); }); };

  /** where a terrain layer goes: at the bottom of the app's layers that sit under the labels (above the base map's land and roads, below radar and the rest),
      and above the terrain layers of a lower rank, so relief < hillshade < contour lines whichever you switch on first */
  const RANK = { "ed-relief": 0, "ed-hillshade": 1, "ed-contour-lines": 2 };
  function slot(ctx, id) {
    const B = window.EarthdarBase;
    if (!B) return ctx.firstSymbol();
    const L = ctx.map.getStyle().layers;
    let fs = L.findIndex((l) => l.type === "symbol" && B.isBaseLayer(l));
    if (fs < 0) fs = L.findIndex((l) => l.type === "symbol");
    if (fs < 0) return undefined;
    let i = fs;
    while (i > 0 && !B.isBaseLayer(L[i - 1])) i--;
    while (i < fs && RANK[L[i].id] !== undefined && RANK[L[i].id] <= RANK[id]) i++;
    return L[i].id;
  }
  /** a page can ask for a base map (params.base) until the visitor has chosen one */
  function wantBase(ctx) {
    const B = window.EarthdarBase;
    if (B && ctx.params.base && !store().get("base", "")) B.set(ctx.params.base, { remember: false });
  }
  const num = (n) => Math.round(n).toLocaleString("en-US");
  const units = () => (store().get("terrain.units", "m") === "ft" ? "ft" : "m");

  /* ---------- 3D terrain ---------- */
  Earthdar.register({
    id: "terrain3d", cat: "earth", label: "3D Terrain", title: "3D Terrain Map", kind: "overlay", help: "The map in relief: drag with the right mouse button or two fingers to tilt",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.ex = Number(store().get("terrain.ex", "1.5")) || 1.5;
      addDem(map, "ed-dem-3d");
      map.setTerrain({ source: "ed-dem-3d", exaggeration: s.ex });
      const root = ctx.dock("ex");
      root.innerHTML = '<div class="tabs"><button data-v="1">1x</button><button data-v="1.5">1.5x</button><button data-v="2">2x</button></div>';
      const marks = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(Number(b.dataset.v) === s.ex)));
      root.addEventListener("click", (e) => {
        const v = e.target.dataset && e.target.dataset.v; if (!v) return;
        s.ex = Number(v); store().set("terrain.ex", v); map.setTerrain({ source: "ed-dem-3d", exaggeration: s.ex }); marks();
      });
      marks();
      if (map.getPitch() < 30) { s.pitch0 = map.getPitch(); map.easeTo({ pitch: 60, duration: 900 }); }   // relief needs a tilt to be seen
    },
    off(ctx) {
      const map = ctx.map;
      map.setTerrain(null);
      if (ctx.state.pitch0 !== undefined && map.getPitch() > 30) map.easeTo({ pitch: ctx.state.pitch0, duration: 600 });
      setTimeout(() => dropDem(map, "ed-dem-3d"), 0);
    },
  });

  /* ---------- hillshade ---------- */
  Earthdar.register({
    id: "hillshade", cat: "earth", label: "Hillshade", title: "Hillshade Map", kind: "overlay", help: "Shaded relief that shows ridges and valleys",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      wantBase(ctx);
      addDem(map, "ed-dem-hs");
      const paint = () => {
        const d = dark();
        const p = { "hillshade-method": "multidirectional", "hillshade-exaggeration": d ? 0.25 : 0.28,
          "hillshade-shadow-color": d ? "#000000" : "#33465a", "hillshade-highlight-color": d ? "#d8dee4" : "#ffffff", "hillshade-accent-color": d ? "#000000" : "#5a6b7c" };
        Object.keys(p).forEach((k) => { try { map.setPaintProperty("ed-hillshade", k, p[k]); } catch (e) { /* an older MapLibre without this property */ } });
      };
      if (!map.getLayer("ed-hillshade")) map.addLayer({ id: "ed-hillshade", type: "hillshade", source: "ed-dem-hs", paint: {} }, slot(ctx, "ed-hillshade"));
      paint();
      onBase(() => { if (ctx.isOn()) paint(); });
    },
    off(ctx) { drop(ctx.map, ["ed-hillshade"], ["ed-dem-hs"]); },
  });

  /* ---------- contour lines ---------- */
  // [minor, major] interval by zoom, in the unit shown
  const STEPS = {
    m: { 7: [500, 2500], 8: [200, 1000], 9: [100, 500], 10: [50, 250], 11: [20, 100], 12: [10, 50], 13: [5, 25] },
    ft: { 7: [1000, 5000], 8: [500, 2500], 9: [200, 1000], 10: [100, 500], 11: [50, 250], 12: [20, 100], 13: [10, 50] },
  };
  function loadContourLib() {
    if (window.mlcontour) return Promise.resolve();
    if (loadContourLib.p) return loadContourLib.p;
    return (loadContourLib.p = new Promise((res, rej) => {
      const t = document.createElement("script");
      t.src = CONTOUR_JS; t.integrity = CONTOUR_SRI; t.crossOrigin = "anonymous";
      t.onload = res; t.onerror = () => { loadContourLib.p = null; rej(new Error("contour library")); };
      document.head.appendChild(t);
    }));
  }
  let demSource = null;
  function getDem() {
    if (!demSource) {
      demSource = new window.mlcontour.DemSource({ url: DEM, encoding: "terrarium", maxzoom: 13, sparse: true, worker: true, cacheSize: 120 });
      demSource.setupMaplibre(window.maplibregl);
    }
    return demSource;
  }
  Earthdar.register({
    id: "contours", cat: "earth", label: "Contour Lines", title: "Contour Lines Map", kind: "overlay", help: "Lines of equal height with labels; zoom in, the interval follows the zoom",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      wantBase(ctx);
      s.u = units();
      const root = ctx.dock("u");
      root.innerHTML = '<div class="tabs"><button data-v="m">m</button><button data-v="ft">ft</button></div><div class="readout">--</div>';
      const out = root.querySelector(".readout");
      const marks = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === s.u)));
      const interval = () => {
        const z = Math.floor(map.getZoom()), t = STEPS[s.u][Math.min(13, z)];
        out.innerHTML = t ? "every&nbsp;<b>" + t[0] + "</b>&nbsp;" + s.u : "zoom in";
      };
      const colors = () => {
        const d = dark();
        if (!map.getLayer("ed-contour-lines")) return;
        map.setPaintProperty("ed-contour-lines", "line-color", d ? "rgba(255,255,255,0.55)" : "rgba(122,74,28,0.7)");
        map.setPaintProperty("ed-contour-labels", "text-color", d ? "#ffffff" : "#5b3410");
        map.setPaintProperty("ed-contour-labels", "text-halo-color", d ? "rgba(0,0,0,0.85)" : "rgba(255,255,255,0.9)");
      };
      const build = () => {
        drop(map, ["ed-contour-labels", "ed-contour-lines"], ["ed-contours"]);
        const mult = s.u === "ft" ? FT : 1;
        map.addSource("ed-contours", {
          type: "vector", minzoom: 7, maxzoom: 14,
          tiles: [getDem().contourProtocolUrl({ multiplier: mult, thresholds: STEPS[s.u], contourLayer: "contours", elevationKey: "ele", levelKey: "level", extent: 4096, buffer: 1 })],
          attribution: ATTR,
        });
        map.addLayer({ id: "ed-contour-lines", type: "line", source: "ed-contours", "source-layer": "contours", minzoom: 7,
          layout: { "line-join": "round" },
          paint: { "line-color": "rgba(122,74,28,0.7)", "line-width": ["match", ["get", "level"], 1, 1.4, 0.6] } }, slot(ctx, "ed-contour-lines"));
        map.addLayer({ id: "ed-contour-labels", type: "symbol", source: "ed-contours", "source-layer": "contours", minzoom: 7, filter: [">", ["get", "level"], 0],
          layout: { "symbol-placement": "line", "symbol-spacing": 280, "text-max-angle": 60, "text-size": 11, "text-font": ["Noto Sans Bold"], "text-field": ["concat", ["to-string", ["get", "ele"]], " " + s.u] },
          paint: { "text-color": "#5b3410", "text-halo-color": "rgba(255,255,255,0.9)", "text-halo-width": 1.6 } });
        colors(); interval();
      };
      root.addEventListener("click", (e) => {
        const v = e.target.dataset && e.target.dataset.v; if (!v || v === s.u) return;
        s.u = v; store().set("terrain.units", v); marks(); build();
      });
      marks();
      await loadContourLib();
      if (!ctx.isOn()) return;
      build();
      s.zoom = interval; map.on("zoom", interval);
      onBase(() => { if (ctx.isOn()) colors(); });
    },
    off(ctx) {
      const map = ctx.map;
      if (ctx.state.zoom) map.off("zoom", ctx.state.zoom);
      drop(map, ["ed-contour-labels", "ed-contour-lines"], ["ed-contours"]);
    },
  });

  /* ---------- elevation colors ---------- */
  // meters -> color; the sea is left clear (the base map shows through)
  const RAMP = [[1, "#1f7a3e"], [150, "#74b24a"], [400, "#cfcf55"], [800, "#e8a43c"], [1500, "#b9703a"], [2500, "#8a5a40"], [3500, "#9d8f88"], [4500, "#d0cccb"], [6000, "#ffffff"]];
  async function elevationAt(lng, lat) {
    const z = 10, n = 2 ** z, rad = Math.PI / 180;
    const fx = ((lng + 180) / 360) * n, fy = ((1 - Math.log(Math.tan(lat * rad) + 1 / Math.cos(lat * rad)) / Math.PI) / 2) * n;
    const tx = Math.floor(fx), ty = Math.floor(fy);
    const r = await fetch(DEM.replace("{z}", z).replace("{x}", tx).replace("{y}", ty));
    if (!r.ok) throw new Error(r.status);
    const bmp = await createImageBitmap(await r.blob());
    const cv = document.createElement("canvas"); cv.width = cv.height = 1;
    const c = cv.getContext("2d", { willReadFrequently: true });
    c.drawImage(bmp, Math.min(bmp.width - 1, Math.floor((fx - tx) * bmp.width)), Math.min(bmp.height - 1, Math.floor((fy - ty) * bmp.height)), 1, 1, 0, 0, 1, 1);
    const p = c.getImageData(0, 0, 1, 1).data;
    return p[0] * 256 + p[1] + p[2] / 256 - 32768;
  }
  Earthdar.register({
    id: "elevation", cat: "earth", label: "Elevation", title: "Elevation Map", kind: "overlay", help: "Height above sea level in color; click the map for the height of a point",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      css(); wantBase(ctx);
      addDem(map, "ed-dem-cr");
      const color = ["interpolate", ["linear"], ["elevation"], -1, "rgba(0,0,0,0)"].concat(RAMP.flat());
      if (!map.getLayer("ed-relief")) map.addLayer({ id: "ed-relief", type: "color-relief", source: "ed-dem-cr", paint: { "color-relief-color": color, "color-relief-opacity": 0.95 } }, slot(ctx, "ed-relief"));
      const root = ctx.dock("legend");
      const grad = "linear-gradient(90deg," + RAMP.map((r, i) => r[1] + " " + Math.round((i / (RAMP.length - 1)) * 100) + "%").join(",") + ")";
      const ft = units() === "ft";
      root.innerHTML = '<div class="readout ed-ramp"><span>0</span><i style="background:' + grad + '"></i><span>' + (ft ? "20,000 ft" : "6,000 m") + "</span></div>";
      s.un = (() => {
        const h = async (e) => {
          const B = window.EarthdarBase;
          if (B && map.queryRenderedFeatures(e.point).some((f) => f.layer.type !== "raster" && !/^ed-/.test(f.layer.id) && !B.isBaseLayer(f.layer))) return;   // a click on another layer's feature belongs to that layer
          try {
            const m = await elevationAt(e.lngLat.lng, e.lngLat.lat), E = ctx.esc;
            if (!ctx.isOn()) return;
            ctx.popup(e.lngLat, "<b>" + (m < 0 ? "Below 0" : num(m) + " m") + "</b>" + (m < 0 ? "" : num(m * FT) + " ft") + "<div class='m'>" + E(e.lngLat.lat.toFixed(3) + ", " + e.lngLat.lng.toFixed(3)) + "</div>");
          } catch (err) { ctx.notice("Elevation unavailable"); setTimeout(() => ctx.notice(""), 2500); }
        };
        map.on("click", h);
        return () => map.off("click", h);
      })();
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); drop(ctx.map, ["ed-relief"], ["ed-dem-cr"]); },
  });
})();
