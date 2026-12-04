/* Speed camera and license plate camera layers. Data: (c) OpenStreetMap contributors, ODbL, built weekly by pipeline/cameras/build-cameras.mjs into 10-degree cell files in R2
   (/data/cams/speed/ and /data/cams/plates/, see src/cameras.js). The browser loads the cells that the map shows (from zoom 4) and draws the cameras as clustered points.
     speed-cams  rows [lon, lat, type ("s" speed, "a" average speed, "r" red light), speed limit, direction, operator, OSM id]
     plate-cams  rows [lon, lat, direction, brand, operator, OSM id]
   A pin opens its detail in the panel (type or brand, direction, operator, speed limit) with a link that opens the camera in the OpenStreetMap editor.
   Wording: the data is community-mapped and incomplete (one line over the map); no claim about how a camera is used. */
(function () {
  "use strict";
  const fc = (features) => ({ type: "FeatureCollection", features });
  const pt = (lon, lat, props) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: props });
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const num = (n) => Number(n).toLocaleString();
  const debounce = (f, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(f, ms); }; };
  const readLL = (ll) => Math.abs(ll[1]).toFixed(4) + (ll[1] >= 0 ? "° N, " : "° S, ") + Math.abs(ll[0]).toFixed(4) + (ll[0] >= 0 ? "° E" : "° W");
  const NOTE = "Community-mapped and incomplete";
  const ATTR = '© <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap contributors</a> (ODbL)';
  const PFX = { n: "node", w: "way", r: "relation" };
  const editUrl = (id) => "https://www.openstreetmap.org/edit?" + (PFX[id[0]] || "node") + "=" + String(id).slice(1);
  const CELLS = 16, MINZ = 4;   // most cells loaded at once; the zoom from which the cameras show
  const DIRS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];
  /** a direction tag as words: "90" -> "90° (E)", "forward" stays, a compass word is upper-cased */
  function dirText(d) {
    if (!d) return "";
    if (/^\d+$/.test(d)) return d + "° (" + DIRS[Math.round(Number(d) / 45) % 8] + ")";
    return /^[nsew]{1,3}$/.test(d) ? d.toUpperCase() : d.charAt(0).toUpperCase() + d.slice(1);
  }
  /** a speed limit as written in OpenStreetMap: a bare number is km/h */
  function limitText(v) {
    if (!v) return "";
    if (/^\d+$/.test(v)) return v + " km/h (" + Math.round(Number(v) / 1.609) + " mph)";
    return /^\d+ ?mph$/i.test(v) ? v.replace(/ ?mph/i, " mph") : v;
  }
  function inBounds(map) {
    const b = map.getBounds(), w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth();
    return (lon, lat) => lat >= s && lat <= n && (e - w >= 360 || [-360, 0, 360].some((k) => lon + k >= w && lon + k <= e));
  }
  function fromCenter(map) {
    const c = map.getCenter(), k = Math.cos(c.lat * Math.PI / 180);
    return (lon, lat) => { let dx = Math.abs(lon - c.lng); if (dx > 180) dx = 360 - dx; return (dx * k) * (dx * k) + (lat - c.lat) * (lat - c.lat); };
  }
  /** an item whose detail is built when it opens (s.sel = the id of the item the panel shows) */
  function lazyItem(s, base, build) {
    base.detail = () => { const d = build(); s.sel = base.id; return Object.assign({}, d, { onClose: () => { if (s.sel === base.id) s.sel = null; } }); };
    return base;
  }
  function openIt(ctx, it) { if (!ctx.openItem(it.id)) ctx.detail(Object.assign({ lngLat: it.lngLat, key: it.id }, it.detail())); }
  const foot = '<p class="sub">Data © OpenStreetMap contributors (ODbL). Community-mapped and incomplete.</p>';

  /** the shared machinery: cells of one kind, a clustered point source, the filter bar, the list and the pointer */
  function cameraLayer(o) {
    return {
      async on(ctx) {
        const map = ctx.map, s = ctx.state, SRC = o.src;
        if (!map.getSource(SRC)) {
          map.addSource(SRC, { type: "geojson", data: fc([]), cluster: true, clusterRadius: 38, clusterMaxZoom: 12, attribution: ATTR });
          map.addLayer({ id: SRC + "-cluster", type: "circle", source: SRC, filter: ["has", "point_count"], paint: { "circle-color": "#f1f3f5", "circle-stroke-color": "#000", "circle-stroke-width": 2, "circle-radius": ["step", ["get", "point_count"], 12, 30, 15, 300, 19, 3000, 23] } });
          map.addLayer({ id: SRC + "-count", type: "symbol", source: SRC, filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": true }, paint: { "text-color": "#000" } });
          map.addLayer({ id: SRC + "-pt", type: "circle", source: SRC, filter: ["!", ["has", "point_count"]], paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3.5, 12, 8, 16, 11], "circle-stroke-color": "#000", "circle-stroke-width": 1.4, "circle-color": o.color } });
        }
        const IDS = [SRC + "-cluster", SRC + "-count", SRC + "-pt"];
        show(map, IDS, true);
        s.bar = ctx.filters(o.filters(s, () => { s.shown = ""; draw(); }), { readout: true }); s.bar.readout("--"); s.items = []; s.rows = []; s.kind = "all";
        let man;
        try { man = await ctx.getJSON("/data/cams/" + o.dir + "/manifest.json"); } catch (e) { if (ctx.isOn()) { s.bar.readout("Not published yet"); ctx.notice(""); ctx.setItems([], { noun: o.noun[1], empty: "This data is not published yet" }); } return; }
        if (!ctx.isOn()) return;
        const have = new Set(man.cells), got = {}; let busy = false;
        const pass = (r) => o.keep(s.kind, r);
        function draw() {   // the rows of the loaded cells that pass the filter, to the map and the list
          if (!ctx.isOn()) return;
          if (map.getZoom() < MINZ) { map.getSource(SRC).setData(fc([])); s.bar.readout("Zoom in to a region"); s.items = []; ctx.setItems([], { noun: o.noun[1], empty: "Zoom in to a region to see " + o.noun[1] }); return; }
          const rows = (s.all || []).filter(pass), inside = inBounds(map);
          map.getSource(SRC).setData(fc(rows.map((r) => pt(r[0], r[1], o.props(r)))));
          const dist = fromCenter(map), items = [];
          for (const r of rows) if (inside(r[0], r[1])) { const it = o.item(s, r); it.d = dist(r[0], r[1]); items.push(it); }
          items.sort((a, b) => a.d - b.d);
          s.items = items.slice(0, 300);
          s.bar.readout("<b>" + num(items.length) + "</b>&nbsp;" + (items.length === 1 ? o.noun[0] : o.noun[1]) + " &middot; " + NOTE);
          ctx.setItems(s.items, { noun: items.length === 1 ? o.noun[0] : o.noun[1], empty: "No " + o.noun[1] + " mapped here" });
        }
        s.draw = draw;
        async function load() {
          if (busy) return;
          if (map.getZoom() < MINZ) { s.all = []; s.shown = ""; draw(); return; }
          const b = map.getBounds(), cs = man.cell, x0 = Math.floor((b.getWest() + 180) / cs), x1 = Math.floor((b.getEast() + 180) / cs), y0 = Math.floor((Math.max(-90, b.getSouth()) + 90) / cs), y1 = Math.floor((Math.min(89.99, b.getNorth()) + 90) / cs);
          const keys = []; for (let x = x0; x <= x1 && keys.length < CELLS; x++) for (let y = y0; y <= y1; y++) { const k = ((x % (360 / cs)) + 360 / cs) % (360 / cs) + "_" + y; if (have.has(k) && keys.length < CELLS) keys.push(k); }
          const sig = keys.join(","); if (sig === s.shown) { draw(); return; }
          busy = true;
          try {
            await Promise.all(keys.filter((k) => !got[k]).map(async (k) => { got[k] = await ctx.getJSON("/data/cams/" + o.dir + "/cells/" + k + ".json"); }));
            if (!ctx.isOn()) { busy = false; return; }
            s.all = keys.flatMap((k) => got[k]); s.shown = sig;
          } catch (e) { ctx.notice("Cameras unavailable"); busy = false; return; }
          ctx.notice(""); busy = false; draw();
        }
        s.moved = debounce(load, 400); map.on("moveend", s.moved); load();
        s.un = [
          ctx.pointer(SRC + "-pt", (e) => {
            const f = e.features[0], id = f.properties.id, r = (s.all || []).find((x) => x[o.idAt] === id); if (!r) return;
            const it = o.item(s, r); openIt(ctx, s.items.find((x) => x.id === it.id) || it);
          }),
          ctx.pointer(SRC + "-cluster", (e) => { const c = e.features[0], at = c.geometry.coordinates.slice(); Promise.resolve(map.getSource(SRC).getClusterExpansionZoom(c.properties.cluster_id)).then((z) => map.easeTo({ center: at, zoom: Math.min(z + 0.3, 17), duration: 600 })).catch(() => {}); }),
        ];
      },
      off(ctx) { const s = ctx.state; if (s.moved) ctx.map.off("moveend", s.moved); (s.un || []).forEach((u) => u()); if (s.bar) s.bar.remove(); ctx.notice(""); show(ctx.map, [o.src + "-cluster", o.src + "-count", o.src + "-pt"], false); },
    };
  }

  /* =====================================================================================================================================
     Speed cameras, average-speed cameras and red-light cameras
     ===================================================================================================================================== */
  const SPEED = { s: ["Speed camera", "#ff922b"], a: ["Average-speed camera", "#ffd43b"], r: ["Red-light camera", "#ff6b6b"] };
  Earthdar.register(Object.assign({
    id: "speed-cams", cat: "transport", label: "Speed Cams", title: "Speed and Red-Light Cameras", kind: "points", help: "Speed cameras and red-light cameras from OpenStreetMap; zoom in to a region",
  }, cameraLayer({
    src: "speedcam", dir: "speed", noun: ["camera", "cameras"], idAt: 6,
    color: ["match", ["get", "t"], "r", SPEED.r[1], "a", SPEED.a[1], SPEED.s[1]],
    filters: (s, redraw) => [{ key: "kind", label: "Camera type", value: "all", options: [["all", "All"], ["s", "Speed", { color: SPEED.s[1] }], ["a", "Average", { color: SPEED.a[1] }], ["r", "Red light", { color: SPEED.r[1] }]], onChange: (v) => { s.kind = v; redraw(); } }],
    keep: (kind, r) => kind === "all" || r[2] === kind,
    props: (r) => ({ id: r[6], t: r[2] }),
    item: (s, r) => {   // r = [lon, lat, type, limit, direction, operator, id]
      const ll = [r[0], r[1]], K = SPEED[r[2]] || SPEED.s, lim = limitText(r[3]), dir = dirText(r[4]);
      return lazyItem(s, { id: "c" + r[6], lngLat: ll, badge: /^\d+$/.test(r[3]) ? r[3] : "", badgeColor: K[1], title: K[0], sub: [lim, dir && "faces " + dir, r[5]].filter(Boolean).join(" · ") || "Details not mapped" },
        () => ({ lngLat: ll, key: "c" + r[6], title: K[0], sub: lim ? "Speed limit " + lim : "", rows: [["Type", K[0]], ["Speed limit", lim || "--"], ["Direction", dir || "--"], ["Operator", r[5] || "--"], ["Position", readLL(ll)]].filter((x) => x[1] !== "--"), body: foot, link: { href: editUrl(r[6]), label: "Edit on OpenStreetMap" } }));
    },
  })));

  /* =====================================================================================================================================
     License plate cameras (ALPR / ANPR)
     ===================================================================================================================================== */
  const FLOCK = "Flock Safety", C_FLOCK = "#cc5de8", C_OTHER = "#4dabf7", C_NONE = "#adb5bd";
  Earthdar.register(Object.assign({
    id: "plate-cams", cat: "transport", label: "Plate Cams", title: "License Plate Cameras (ALPR)", kind: "points", help: "Automated license plate readers from OpenStreetMap; zoom in to a region",
  }, cameraLayer({
    src: "platecam", dir: "plates", noun: ["camera", "cameras"], idAt: 5,
    color: ["match", ["get", "b"], 1, C_FLOCK, 2, C_OTHER, C_NONE],
    filters: (s, redraw) => [{ key: "kind", label: "Brand", value: "all", options: [["all", "All"], ["flock", "Flock", { color: C_FLOCK }], ["other", "Others", { color: C_OTHER }]], onChange: (v) => { s.kind = v; redraw(); } }],
    keep: (kind, r) => kind === "all" || (kind === "flock" ? r[3] === FLOCK : r[3] !== FLOCK),
    props: (r) => ({ id: r[5], b: r[3] === FLOCK ? 1 : r[3] ? 2 : 0 }),
    item: (s, r) => {   // r = [lon, lat, direction, brand, operator, id]
      const ll = [r[0], r[1]], brand = r[3], dir = dirText(r[2]), col = brand === FLOCK ? C_FLOCK : brand ? C_OTHER : C_NONE;
      return lazyItem(s, { id: "c" + r[5], lngLat: ll, badge: "", badgeColor: col, title: "License plate camera", sub: [brand, dir && "faces " + dir, r[4]].filter(Boolean).join(" · ") || "Brand not mapped" },
        () => ({ lngLat: ll, key: "c" + r[5], title: "License plate camera", sub: brand, rows: [["Brand", brand || "--"], ["Operator", r[4] || "--"], ["Direction", dir || "--"], ["Position", readLL(ll)]].filter((x) => x[1] !== "--"), body: foot, link: { href: editUrl(r[5]), label: "Edit on OpenStreetMap" } }));
    },
  })));
})();
