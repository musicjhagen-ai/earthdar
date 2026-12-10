/* Geography tools: Latitude Longitude Finder, Distance Between Cities, Antipodes Map, True Size of Countries.
   Math: public/js/geomath.js (window.GeoMath; tested by tools/geotools.test.mjs). Pages load that script before this file (see research/geotools-wiring.md).
   Data: cities from public/data/static/geo-cities.json (the site's own city list, GeoNames CC BY 4.0, built by tools/build-geocities.mjs);
   land from public/data/static/land-110m.json (Natural Earth, public domain); countries from public/data/static/atlas-countries.json (Natural Earth, public domain).
   Place search in the finder uses the same Photon geocoder as the site search box (OpenStreetMap data, ODbL). */
(function () {
  "use strict";
  const E = window.Earthdar;
  if (!E) return;
  const G = window.GeoMath;
  const nf = (n, d) => Number(n).toLocaleString("en-US", { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 });
  const ensure = (map, id, layers, before) => {
    if (map.getSource(id)) return;
    map.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
    layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l), before));
  };
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const pt = (lon, lat, props) => ({ type: "Feature", properties: props || {}, geometry: { type: "Point", coordinates: [lon, lat] } });
  const fc = (features) => ({ type: "FeatureCollection", features });
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };

  /* the look of the panel, once */
  if (!document.getElementById("gt-css")) {
    const s = document.createElement("style"); s.id = "gt-css";
    s.textContent = ".gt [hidden]{display:none!important}.gt .row{display:flex;gap:6px;margin:0 0 10px;position:relative}" +
      ".gt input[type=text]{flex:1;min-width:0;border:1px solid var(--ink);background:#fff;color:var(--ink);font:400 .85rem/1.2 var(--font-mono);padding:8px;border-radius:0}" +
      ".gt button{border:1px solid var(--ink);background:var(--sky-2);color:var(--ink);font:400 .8rem/1 var(--font);padding:7px 10px;border-radius:0;cursor:pointer;flex:none}" +
      ".gt button:hover{background:var(--green)}" +
      ".gt ul.sg{list-style:none;margin:-4px 0 10px;padding:0;border:1px solid var(--ink);background:#fff;max-height:220px;overflow:auto}" +
      ".gt ul.sg[hidden]{display:none}" +
      ".gt ul.sg button{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid var(--sky-2);background:#fff;padding:8px;font:400 .8rem/1.2 var(--font-mono)}" +
      ".gt ul.sg button:hover{background:var(--green)}" +
      ".gt .kv dd{display:flex;gap:8px;justify-content:space-between;align-items:center}" +
      ".gt .kv dd button{padding:4px 8px;font-size:.72rem}" +
      ".gt .err{margin:0 0 10px;font:400 .8rem/1.3 var(--font-mono)}.gt .err[hidden]{display:none}" +
      ".gt .tag{display:inline-block;width:12px;height:12px;border:1px solid var(--ink);margin-right:6px;vertical-align:middle}" +
      ".gt h3{margin:4px 0 6px;font:600 .9rem/1.2 var(--font-head)}" +
      ".gt .copy{display:flex;align-items:center;gap:8px;margin:0 0 8px}.gt .copy b{flex:1;font:600 .95rem/1.2 var(--font-mono);overflow-wrap:anywhere}" +
      ".gt .copy input[type=color]{flex:none;width:30px;height:28px;padding:0;border:1px solid var(--ink);background:#fff;cursor:pointer}" +
      ".gt .copy small{display:block;font:400 .75rem/1.3 var(--font-mono);font-weight:400}";
    document.head.appendChild(s);
  }

  /* a button that copies text */
  function copyBtn(getText) {
    const b = el("button", "", "Copy"); b.type = "button";
    b.onclick = async () => {
      const t = getText();
      try { await navigator.clipboard.writeText(t); } catch (e) { const a = el("textarea"); a.value = t; a.style.cssText = "position:fixed;opacity:0"; document.body.appendChild(a); a.select(); try { document.execCommand("copy"); } catch (x) { /* nothing */ } a.remove(); }
      b.textContent = "Copied"; setTimeout(() => { b.textContent = "Copy"; }, 1200);
    };
    return b;
  }
  /** a key / value list whose values (text) can be copied */
  function kvList(rows) {
    const dl = el("dl", "kv"), vals = {};
    rows.forEach((r) => {
      const dt = el("dt", "", r[0]), dd = el("dd"), sp = el("span"); vals[r[1]] = sp; dd.appendChild(sp);
      if (r[2]) dd.appendChild(copyBtn(() => sp.textContent));
      dl.appendChild(dt); dl.appendChild(dd);
    });
    dl._v = vals; return dl;
  }
  /** a text box with a list of suggestions under it. source(q) returns [{ label, ... }] or a promise of them; onPick(item) runs on a choice; onText(q) when the Enter key finds no suggestion */
  function suggest(box, ul, source, onPick, onText) {
    let seq = 0, timer = null, items = [];
    const close = () => { ul.hidden = true; ul.innerHTML = ""; };
    const pick = (it) => { close(); onPick(it); };
    const fill = (list) => {
      items = list || []; ul.innerHTML = "";
      items.slice(0, 8).forEach((it) => { const li = el("li"), b = el("button", "", it.label); b.type = "button"; b.onmousedown = (e) => e.preventDefault(); b.onclick = () => pick(it); li.appendChild(b); ul.appendChild(li); });
      ul.hidden = !items.length;
    };
    box.addEventListener("input", () => {
      clearTimeout(timer); const q = box.value.trim(), my = ++seq;
      if (!q) return close();
      timer = setTimeout(async () => { const r = await source(q); if (my === seq) fill(r); }, 120);
    });
    box.addEventListener("keydown", (e) => {
      if (e.key !== "Enter") return;
      e.preventDefault();
      if (items.length && !ul.hidden) pick(items[0]); else if (onText) onText(box.value.trim());
    });
    box.addEventListener("blur", () => setTimeout(close, 150));
    return { close, fill };
  }

  /* Photon (the site's place search) */
  async function photon(q, map) {
    try {
      const c = map.getCenter();
      const r = await fetch("https://photon.komoot.io/api/?limit=6&lang=en&lat=" + c.lat.toFixed(2) + "&lon=" + c.lng.toFixed(2) + "&q=" + encodeURIComponent(q));
      const d = await r.json();
      return d.features.map((f) => { const p = f.properties; return { label: [p.name, p.state, p.country].filter(Boolean).join(", "), lat: f.geometry.coordinates[1], lon: f.geometry.coordinates[0], ext: p.extent }; });
    } catch (e) { return []; }
  }
  /** the box of the finder and the antipodes tool: a place or "lat, lng"; calls go({ lat, lon, name?, ext? }) */
  function placeBox(map, go) {
    const wrap = el("div"), row = el("form", "row"), box = el("input"), ul = el("ul", "sg"), err = el("p", "err"), btn = el("button", "", "Go");
    box.type = "text"; box.placeholder = "Place or lat, lng"; box.setAttribute("aria-label", "Place or latitude, longitude"); box.autocomplete = "off"; box.spellcheck = false;
    btn.type = "submit"; ul.hidden = true; err.hidden = true;
    row.appendChild(box); row.appendChild(btn); wrap.appendChild(row); wrap.appendChild(ul); wrap.appendChild(err);
    const bad = (t) => { err.textContent = t; err.hidden = !t; };
    const sg = suggest(box, ul, async (q) => (G.parseLatLng(q) ? [] : photon(q, map)), (it) => { bad(""); box.value = it.label; go({ lat: it.lat, lon: it.lon, name: it.label, ext: it.ext }); }, (q) => submit(q));
    const submit = async (q) => {
      bad(""); if (!q) return;
      const p = G.parseLatLng(q);
      if (p) { sg.close(); return go(p); }
      const r = await photon(q, map);
      if (!r.length) return bad("Not found");
      box.value = r[0].label; sg.close(); go({ lat: r[0].lat, lon: r[0].lon, name: r[0].label, ext: r[0].ext });
    };
    row.onsubmit = (e) => { e.preventDefault(); submit(box.value.trim()); };
    return { node: wrap, box, bad };
  }
  const fitTo = (map, p) => { if (p.ext && p.ext[0] !== p.ext[2]) map.fitBounds([[p.ext[0], p.ext[3]], [p.ext[2], p.ext[1]]], { padding: 60, maxZoom: 12, duration: 900 }); else map.flyTo({ center: [p.lon, p.lat], zoom: Math.max(map.getZoom(), 6), duration: 900 }); };
  const clickable = (map, handler) => { const f = (e) => { if (!map.__gtBusy) handler(e); }; map.on("click", f); return () => map.off("click", f); };
  const dot = (color) => ({ "circle-radius": 8, "circle-color": color, "circle-stroke-color": "#000", "circle-stroke-width": 2 });
  const label = (map) => ({ type: "symbol", layout: { "text-field": ["get", "t"], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-offset": [0, -1.5], "text-allow-overlap": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 2 } });

  /* ================= 1. Latitude Longitude Finder ================= */
  E.register({
    id: "latlng", cat: "earth", label: "Lat Lng Finder", title: "Latitude and Longitude Finder", kind: "overlay", help: "Click the map for the latitude and longitude of a place",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      ensure(map, "gt-pin", [{ id: "gt-pin-dot", type: "circle", paint: dot("#e03131") }]);
      show(map, ["gt-pin-dot"], true);
      const root = el("div", "sect gt"), pb = placeBox(map, (p) => set(p.lat, p.lon, p, true));
      const list = kvList([["Latitude", "lat", 1], ["Longitude", "lon", 1], ["Lat, lng", "ll", 1], ["Lat DMS", "latd", 1], ["Lng DMS", "lond", 1]]);
      root.appendChild(pb.node); root.appendChild(list);
      const open = () => ctx.panel.open({ title: "Latitude and Longitude", node: root, fly: false });
      function set(lat, lon, from, fit) {
        lon = G.normLon(lon);
        map.getSource("gt-pin").setData(fc([pt(lon, lat)]));
        const v = list._v;
        v.lat.textContent = G.toDecimal(lat); v.lon.textContent = G.toDecimal(lon); v.ll.textContent = G.toDecimal(lat) + ", " + G.toDecimal(lon);
        v.latd.textContent = G.toDMS(lat, true); v.lond.textContent = G.toDMS(lon, false);
        if (!ctx.panel.isOpen()) open();
        if (fit) fitTo(map, from);
      }
      s.un = clickable(map, (e) => { pb.bad(""); pb.box.value = ""; set(e.lngLat.lat, e.lngLat.lng); });
      open();
      map.getCanvas().style.cursor = "crosshair";
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); ctx.map.getCanvas().style.cursor = ""; show(ctx.map, ["gt-pin-dot"], false); ctx.map.getSource("gt-pin") && ctx.map.getSource("gt-pin").setData(fc([])); ctx.panel.close(); },
  });

  /* ================= 2. Distance Between Cities ================= */
  let citiesP = null;
  const cities = (ctx) => citiesP || (citiesP = ctx.getJSON("/data/static/geo-cities.json").then((j) => j.rows.map((r) => ({ name: r[0], region: r[1], country: r[2], cc: r[3], lat: r[4], lon: r[5], pop: r[6], label: r[0] + ", " + (/^(US|CA|AU)$/.test(r[3]) && r[1] ? r[1] : r[2]) }))).catch((e) => { citiesP = null; throw e; }));
  E.register({
    id: "distance", cat: "earth", label: "City Distance", title: "Distance Between Cities", kind: "overlay", help: "Great-circle distance between two cities or two points on the map",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      ensure(map, "gt-dist-line", [{ id: "gt-dist-line", type: "line", layout: { "line-cap": "round" }, paint: { "line-color": "#e03131", "line-width": 3 } }]);
      ensure(map, "gt-dist-pts", [{ id: "gt-dist-dot", type: "circle", paint: dot("#2fb457") }, Object.assign({ id: "gt-dist-label" }, label(map))]);
      show(map, ["gt-dist-line", "gt-dist-dot", "gt-dist-label"], true);
      const P = { A: null, B: null };   // { lat, lon, text }
      const root = el("div", "sect gt"), rows = {};
      ["A", "B"].forEach((k) => {
        const row = el("div", "row"), box = el("input"), ul = el("ul", "sg");
        box.type = "text"; box.placeholder = k === "A" ? "From: city or lat, lng" : "To: city or lat, lng"; box.setAttribute("aria-label", k === "A" ? "From" : "To"); box.autocomplete = "off"; box.spellcheck = false;
        row.appendChild(box); ul.hidden = true; root.appendChild(row); root.appendChild(ul); rows[k] = { box, ul };
        const pick = (it, fit) => { P[k] = { lat: it.lat, lon: it.lon }; box.value = it.label || it.text; draw(fit); };
        suggest(box, ul, async (q) => {
          const all = await cities(ctx), t = q.toLowerCase(), a = [], b = [];
          for (const c of all) { const n = c.name.toLowerCase(); if (n.startsWith(t)) a.push(c); else if (n.includes(t) || c.label.toLowerCase().includes(t)) b.push(c); }
          return a.concat(b);
        }, (it) => pick(it, true), (q) => { const p = G.parseLatLng(q); if (p) pick({ lat: p.lat, lon: p.lon, text: G.toDecimal(p.lat, 4) + ", " + G.toDecimal(p.lon, 4) }, true); });
      });
      const tools = el("div", "row"), swap = el("button", "", "Swap"), clear = el("button", "", "Clear");
      swap.type = clear.type = "button"; tools.appendChild(swap); tools.appendChild(clear); root.appendChild(tools);
      const out = kvList([["Miles", "mi", 1], ["Kilometers", "km", 1], ["Nautical miles", "nm", 1], ["Flight time", "ft"], ["Bearing", "br"]]);
      out.hidden = true; root.appendChild(out);
      const open = () => ctx.panel.open({ title: "Distance Between Cities", node: root, fly: false });
      function draw(fit) {
        const feats = [], pts = [];
        ["A", "B"].forEach((k) => { if (P[k]) { pts.push(P[k]); feats.push(pt(G.normLon(P[k].lon), P[k].lat, { t: k })); } });
        map.getSource("gt-dist-pts").setData(fc(feats));
        if (pts.length === 2) {
          const a = P.A, b = P.B, km = G.haversineKm(a.lat, a.lon, b.lat, b.lon), mi = km / G.KM_PER_MI, br = G.bearing(a.lat, a.lon, b.lat, b.lon), mins = G.flightMinutes(km), parts = G.greatCircleLine(a, b, 1);
          map.getSource("gt-dist-line").setData({ type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: parts } });
          out._v.mi.textContent = nf(mi) + " mi"; out._v.km.textContent = nf(km) + " km"; out._v.nm.textContent = nf(km / 1.852) + " nmi";
          out._v.ft.textContent = "about " + Math.floor(mins / 60) + " h " + String(mins % 60).padStart(2, "0") + " min";
          out._v.br.textContent = nf(br) + "° " + G.compass(br);
          out.hidden = false;
          if (fit) {
            if (parts.length > 1 || km < 1) map.flyTo({ center: [G.normLon((a.lon + b.lon) / 2), (a.lat + b.lat) / 2], zoom: parts.length > 1 ? 1.8 : 6, duration: 900 });
            else { const xs = parts[0].map((p) => p[0]), ys = parts[0].map((p) => p[1]); map.fitBounds([[Math.min.apply(null, xs), Math.min.apply(null, ys)], [Math.max.apply(null, xs), Math.max.apply(null, ys)]], { padding: 80, maxZoom: 9, duration: 900 }); }
          }
        } else { map.getSource("gt-dist-line").setData(fc([])); out.hidden = true; if (fit && pts.length) map.flyTo({ center: [pts[0].lon, pts[0].lat], zoom: Math.max(map.getZoom(), 4), duration: 900 }); }
        if (!ctx.panel.isOpen()) open();
      }
      swap.onclick = () => { const t = P.A; P.A = P.B; P.B = t; const v = rows.A.box.value; rows.A.box.value = rows.B.box.value; rows.B.box.value = v; draw(false); };
      clear.onclick = () => { P.A = P.B = null; rows.A.box.value = rows.B.box.value = ""; draw(false); };
      // two clicks on the map: the first sets From (or To when From is set and To is not); a click with both set starts again
      s.un = clickable(map, (e) => {
        const k = !P.A ? "A" : !P.B ? "B" : null, p = { lat: e.lngLat.lat, lon: G.normLon(e.lngLat.lng) };
        if (!k) { P.A = p; P.B = null; rows.A.box.value = G.toDecimal(p.lat, 4) + ", " + G.toDecimal(p.lon, 4); rows.B.box.value = ""; }
        else { P[k] = p; rows[k].box.value = G.toDecimal(p.lat, 4) + ", " + G.toDecimal(p.lon, 4); }
        draw(false);
      });
      map.getCanvas().style.cursor = "crosshair";
      open();
      // an example at once (New York to London) unless a point was already set
      cities(ctx).then((all) => {
        if (!ctx.isOn() || P.A || P.B) return;
        const big = (n, cc) => all.filter((c) => c.name === n && c.cc === cc).sort((a, b) => (b.pop || 0) - (a.pop || 0))[0];
        const a = big("New York City", "US"), b = big("London", "GB");
        if (a && b) { P.A = { lat: a.lat, lon: a.lon }; P.B = { lat: b.lat, lon: b.lon }; rows.A.box.value = a.label; rows.B.box.value = b.label; draw(true); }
      }).catch(() => {});
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); const m = ctx.map; m.getCanvas().style.cursor = ""; show(m, ["gt-dist-line", "gt-dist-dot", "gt-dist-label"], false); ["gt-dist-line", "gt-dist-pts"].forEach((i) => m.getSource(i) && m.getSource(i).setData(fc([]))); ctx.panel.close(); },
  });

  /* ================= 3. Antipodes Map ================= */
  let landP = null;
  const land = (ctx) => landP || (landP = ctx.getJSON("/data/static/land-110m.json").then((j) => G.decodeLand(j, true)).catch((e) => { landP = null; throw e; }));
  E.register({
    id: "antipodes", cat: "earth", label: "Antipodes", title: "Antipodes Map: The Opposite Side of the Earth", kind: "overlay", help: "Click anywhere to see the point on the opposite side of the Earth",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      ensure(map, "gt-anti", [{ id: "gt-anti-line", type: "line", filter: ["==", ["geometry-type"], "LineString"], paint: { "line-color": "#000", "line-width": 1.5, "line-dasharray": [2, 2] } },
        { id: "gt-anti-dot", type: "circle", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": 8, "circle-color": ["match", ["get", "t"], "Here", "#e03131", "#1c7ed6"], "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
        Object.assign({ id: "gt-anti-label", filter: ["==", ["geometry-type"], "Point"] }, label(map))]);
      show(map, ["gt-anti-line", "gt-anti-dot", "gt-anti-label"], true);
      const root = el("div", "sect gt"), pb = placeBox(map, (p) => set(p.lat, p.lon, true));
      const here = kvList([["Latitude", "lat", 1], ["Longitude", "lon", 1], ["Located in", "is"]]), there = kvList([["Latitude", "lat", 1], ["Longitude", "lon", 1], ["Located in", "is"]]);
      const h1 = el("h3", "", "Point"), h2 = el("h3", "", "Antipode"), go = el("button", "", "Go to antipode"); go.type = "button";
      const gw = el("div", "row"); gw.appendChild(go);
      root.appendChild(pb.node); root.appendChild(h1); root.appendChild(here); root.appendChild(h2); root.appendChild(there); root.appendChild(gw);
      const open = () => ctx.panel.open({ title: "Antipodes", node: root, fly: false });
      let rings = null, last = null;
      land(ctx).then((r) => { rings = r; if (last) set(last.lat, last.lon, false); }).catch(() => {});
      const kind = (lat, lon) => (rings ? (G.isLand(rings, lat, lon) ? "Land" : "Ocean") : "");
      function set(lat, lon, fit) {
        lon = G.normLon(lon); last = { lat, lon };
        const a = G.antipode(lat, lon), parts = G.greatCircleLine({ lat, lon }, a, 2);
        map.getSource("gt-anti").setData(fc([pt(lon, lat, { t: "Here" }), pt(a.lon, a.lat, { t: "Antipode" }), { type: "Feature", properties: {}, geometry: { type: "MultiLineString", coordinates: parts } }]));
        [[here, lat, lon], [there, a.lat, a.lon]].forEach((r) => { r[0]._v.lat.textContent = G.toDecimal(r[1], 4) + "°"; r[0]._v.lon.textContent = G.toDecimal(r[2], 4) + "°"; r[0]._v.is.textContent = kind(r[1], r[2]); });
        s.anti = a;
        if (!ctx.panel.isOpen()) open();
        if (fit) map.flyTo({ center: [lon, lat], zoom: Math.max(Math.min(map.getZoom(), 3), 1.5), duration: 900 });
      }
      go.onclick = () => { if (s.anti) map.flyTo({ center: [s.anti.lon, s.anti.lat], zoom: Math.max(Math.min(map.getZoom(), 3), 1.5), duration: 1200 }); };
      s.un = clickable(map, (e) => { pb.bad(""); pb.box.value = ""; set(e.lngLat.lat, e.lngLat.lng, false); });
      map.getCanvas().style.cursor = "crosshair";
      open();
      { const c = map.getCenter(); set(c.lat, c.lng, false); }   // both points at once, at the middle of the map; a click moves them
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); const m = ctx.map; m.getCanvas().style.cursor = ""; show(m, ["gt-anti-line", "gt-anti-dot", "gt-anti-label"], false); m.getSource("gt-anti") && m.getSource("gt-anti").setData(fc([])); ctx.panel.close(); },
  });

  /* ================= 4. True Size of Countries ================= */
  /* Each country is kept as unit vectors on the sphere. Dragging turns the copy about the Earth's center, so its size and shape stay true;
     what the map then draws is that shape in Web Mercator (which is why Greenland looks big at home and small near the equator, as on thetruesize.com). */
  const COLORS = ["#e03131", "#1c7ed6", "#2f9e44", "#f08c00", "#7048e8", "#d6336c", "#0c8599", "#5c940d"];
  let shapesP = null;
  /** [{ name, polys: [[ring, ring...]] (rings of [lon, lat]), area (km2) }]; from the Natural Earth countries, or the land outlines (one landmass each) */
  function shapes(ctx) {
    return shapesP || (shapesP = ctx.getJSON("/data/static/atlas-countries.json").then((j) => j.features.map((f) => {
      const g = f.geometry, polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates, p = f.properties || {};
      return { name: p.n || p.name || p.NAME || p.ADMIN || "Country", polys, area: polys.reduce((a, r) => a + G.polygonAreaKm2(r), 0) };
    }), () => ctx.getJSON("/data/static/land-110m.json").then((j) => G.decodeLand(j, true).map((r, i) => ({ name: "Landmass " + (i + 1), polys: [[r]], area: G.polygonAreaKm2([r]) })))).catch((e) => { shapesP = null; throw e; }));
  }
  E.register({
    id: "truesize", cat: "earth", label: "True Size", title: "True Size of Countries", kind: "overlay", help: "Drag a country to see its true size next to other places",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      ensure(map, "gt-ts-base", [{ id: "gt-ts-base-fill", type: "fill", paint: { "fill-color": "#2fb457", "fill-opacity": 0.12 } }, { id: "gt-ts-base-line", type: "line", paint: { "line-color": "#000", "line-width": 0.6, "line-opacity": 0.5 } }], ctx.firstSymbol());
      ensure(map, "gt-ts-copies", [{ id: "gt-ts-fill", type: "fill", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.6 } }, { id: "gt-ts-line", type: "line", paint: { "line-color": "#000", "line-width": 1.5 } },
        Object.assign({ id: "gt-ts-label" }, label(map), { layout: { "text-field": ["get", "t"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": false } })]);
      show(map, ["gt-ts-base-fill", "gt-ts-base-line", "gt-ts-fill", "gt-ts-line", "gt-ts-label"], true);
      const root = el("div", "sect gt"), listEl = el("div"), tools = el("div", "row"), clear = el("button", "", "Clear");
      clear.type = "button"; tools.appendChild(clear); root.appendChild(listEl); root.appendChild(tools);
      const open = () => ctx.panel.open({ title: "True Size", node: root, fly: false });
      const copies = []; let seq = 0, data = null, drag = null;
      function render() {
        listEl.innerHTML = "";
        if (!copies.length) listEl.appendChild(el("p", "err", "Click a country"));
        copies.forEach((c) => {
          const row = el("div", "copy"), col = el("input"), nm = el("b"), x = el("button", "", "×");
          col.type = "color"; col.value = c.color; col.setAttribute("aria-label", "Color of " + c.name); x.type = "button"; x.setAttribute("aria-label", "Remove " + c.name);
          col.oninput = () => { c.color = col.value; paint(); };
          x.onclick = () => { copies.splice(copies.indexOf(c), 1); paint(); render(); };
          nm.textContent = c.name; const sm = el("small", "", nf(c.area) + " km² · " + nf(c.area / (G.KM_PER_MI * G.KM_PER_MI)) + " mi²"); nm.appendChild(sm);
          row.appendChild(col); row.appendChild(nm); row.appendChild(x); listEl.appendChild(row);
        });
        tools.hidden = !copies.length;
      }
      function paint() {
        map.getSource("gt-ts-copies").setData(fc(copies.map((c) => {
          const ref = G.toLatLon(G.matVec(c.M, c.c)).lon;
          return { type: "Feature", properties: { id: c.id, color: c.color, t: c.name }, geometry: { type: "MultiPolygon", coordinates: c.polys.map((p) => G.projectPolygon(p, c.M, ref)) } };
        })));
      }
      clear.onclick = () => { copies.length = 0; paint(); render(); };
      render(); open();
      const sh = await shapes(ctx).catch(() => null);
      if (!ctx.isOn() || !sh) return;
      data = sh;
      map.getSource("gt-ts-base").setData(fc(sh.map((c, k) => ({ type: "Feature", properties: { k }, geometry: { type: "MultiPolygon", coordinates: c.polys } }))));
      const add = (k) => {
        const c = sh[k], polys = c.polys.map((p) => p.map((r) => G.ringVectors(r, 1.5))), all = [].concat.apply([], polys.map((p) => p[0]));
        copies.push({ id: ++seq, name: c.name, area: c.area, color: COLORS[(seq - 1) % COLORS.length], polys, c: G.meanVec(all), M: G.IDENTITY.slice() });
        paint(); render(); if (!ctx.panel.isOpen()) open();
      };
      { const k = sh.findIndex((c) => c.name === "Australia"); if (k >= 0 && !copies.length) add(k); }   // one country in place, so the page is not empty
      const vec = (ll) => G.toVec(ll.lat, ll.lng);
      let guard = false;
      const down = (e) => {
        if (e.originalEvent && e.originalEvent.touches && e.originalEvent.touches.length > 1) return;
        const f = e.features && e.features[0]; if (!f) return;
        const c = copies.find((x) => x.id === f.properties.id); if (!c) return;
        e.preventDefault(); drag = { c, g0: vec(e.lngLat), M0: c.M.slice(), moved: false };
        copies.splice(copies.indexOf(c), 1); copies.push(c);   // the one in hand goes on top
        map.dragPan.disable(); map.__gtBusy = true; map.getCanvas().style.cursor = "grabbing";
      };
      const move = (e) => { if (!drag) return; drag.moved = true; drag.c.M = G.matMul(G.rotationBetween(drag.g0, vec(e.lngLat)), drag.M0); paint(); };
      const up = () => { if (!drag) return; drag = null; map.dragPan.enable(); map.getCanvas().style.cursor = ""; guard = true; setTimeout(() => { guard = false; map.__gtBusy = false; }, 300); };
      const enter = () => { if (!drag) map.getCanvas().style.cursor = "grab"; }, leave = () => { if (!drag) map.getCanvas().style.cursor = ""; };
      map.on("mousedown", "gt-ts-fill", down); map.on("touchstart", "gt-ts-fill", down);
      map.on("mousemove", move); map.on("touchmove", move); map.on("mouseup", up); map.on("touchend", up);
      map.on("mouseenter", "gt-ts-fill", enter); map.on("mouseleave", "gt-ts-fill", leave);
      s.un = [
        ctx.pointer("gt-ts-base-fill", (e) => {
          if (guard || drag || map.queryRenderedFeatures(e.point, { layers: ["gt-ts-fill"] }).length) return;
          add(e.features[0].properties.k);
        }),
        () => { map.off("mousedown", "gt-ts-fill", down); map.off("touchstart", "gt-ts-fill", down); map.off("mousemove", move); map.off("touchmove", move); map.off("mouseup", up); map.off("touchend", up); map.off("mouseenter", "gt-ts-fill", enter); map.off("mouseleave", "gt-ts-fill", leave); map.dragPan.enable(); map.__gtBusy = false; },
      ];
    },
    off(ctx) { (ctx.state.un || []).forEach((f) => f()); ctx.state.un = null; const m = ctx.map; show(m, ["gt-ts-base-fill", "gt-ts-base-line", "gt-ts-fill", "gt-ts-line", "gt-ts-label"], false); ["gt-ts-base", "gt-ts-copies"].forEach((i) => m.getSource(i) && m.getSource(i).setData(fc([]))); ctx.panel.close(); },
  });
})();
