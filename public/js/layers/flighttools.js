/* Flight tools: Flight Path (great circle map) and Flight Duration Map.
   Math: public/js/geomath.js + public/js/geomath2.js (window.GeoMath, window.GeoMath2; tested by tools/flighttools.test.mjs). Pages load both scripts before this file (see research/flighttools-wiring.md).
   Data: airports from public/data/static/airports.json (OurAirports, public domain), only those with an IATA code.
   Flight time is an estimate only: distance at 500 mph plus 30 minutes for each leg. */
(function () {
  "use strict";
  const E = window.Earthdar;
  if (!E || !window.GeoMath || !window.GeoMath2) return;
  const G = window.GeoMath, F = window.GeoMath2;
  const nf = (n, d) => Number(n).toLocaleString("en-US", { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 });
  const el = (tag, cls, text) => { const e = document.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; };
  const fc = (features) => ({ type: "FeatureCollection", features });
  const pt = (lon, lat, props) => ({ type: "Feature", properties: props || {}, geometry: { type: "Point", coordinates: [lon, lat] } });
  const ml = (parts, props) => ({ type: "Feature", properties: props || {}, geometry: { type: "MultiLineString", coordinates: parts } });
  const ensure = (map, id, layers) => {
    if (map.getSource(id)) return;
    map.addSource(id, { type: "geojson", data: fc([]) });
    layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l)));
  };
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const clear = (map, srcs, ids) => { show(map, ids, false); srcs.forEach((s) => map.getSource(s) && map.getSource(s).setData(fc([]))); };
  const dotPaint = (color) => ({ "circle-radius": 7, "circle-color": color, "circle-stroke-color": "#000", "circle-stroke-width": 2 });
  const labelLayer = (size, offset) => ({ type: "symbol", layout: { "text-field": ["get", "t"], "text-font": ["Noto Sans Bold"], "text-size": size || 13, "text-offset": offset || [0, -1.4], "text-allow-overlap": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 2 } });
  const clickable = (map, handler) => { const f = (e) => handler(e); map.on("click", f); return () => map.off("click", f); };

  if (!document.getElementById("ft-css")) {
    const s = document.createElement("style"); s.id = "ft-css";
    s.textContent = ".ft [hidden]{display:none!important}.ft .row{display:flex;gap:6px;margin:0 0 10px;position:relative}" +
      ".ft input[type=text]{flex:1;min-width:0;border:1px solid var(--ink);background:#fff;color:var(--ink);font:400 .85rem/1.2 var(--font-mono);padding:8px;border-radius:0}" +
      ".ft button{border:1px solid var(--ink);background:var(--sky-2);color:var(--ink);font:400 .8rem/1 var(--font);padding:7px 10px;border-radius:0;cursor:pointer;flex:none}" +
      ".ft button:hover{background:var(--green)}" +
      ".ft ul.sg{list-style:none;margin:-4px 0 10px;padding:0;border:1px solid var(--ink);background:#fff;max-height:220px;overflow:auto}" +
      ".ft ul.sg button{display:block;width:100%;text-align:left;border:0;border-bottom:1px solid var(--sky-2);background:#fff;padding:8px;font:400 .8rem/1.2 var(--font-mono)}" +
      ".ft ul.sg button:hover{background:var(--green)}" +
      ".ft h3{margin:10px 0 6px;font:600 .9rem/1.2 var(--font-head)}" +
      ".ft .kv dd{display:flex;gap:8px;justify-content:space-between;align-items:center;overflow-wrap:anywhere}" +
      ".ft label.chk{display:flex;gap:6px;align-items:center;margin:0 0 10px;font:400 .8rem/1.2 var(--font)}" +
      ".ft ul.legs,.ft ul.ap{list-style:none;margin:0 0 8px;padding:0}.ft ul.legs li{margin:0 0 4px;font:400 .78rem/1.3 var(--font-mono);overflow-wrap:anywhere}" +
      ".ft ul.ap button{display:flex;gap:8px;justify-content:space-between;width:100%;text-align:left;border:0;border-bottom:1px solid var(--sky-2);background:#fff;padding:6px 4px;font:400 .78rem/1.25 var(--font-mono)}" +
      ".ft ul.ap button:hover{background:var(--green)}.ft ul.ap b{flex:none}.ft ul.ap span{min-width:0;overflow-wrap:anywhere}.ft ul.ap em{flex:none;font-style:normal}" +
      ".ft .note{margin:0 0 8px;font:400 .75rem/1.3 var(--font-mono)}.ft .rm{padding:7px 9px}";
    document.head.appendChild(s);
  }

  /* airports with an IATA code, once */
  let apP = null;
  const airports = (ctx) => apP || (apP = ctx.getJSON("/data/static/airports.json").then((j) => {
    const f = {}; j.fields.forEach((n, i) => { f[n] = i; });
    return j.rows.filter((r) => r[f.iata]).map((r) => ({ iata: r[f.iata], name: r[f.name], lat: r[f.lat], lon: r[f.lon], type: r[f.type], cc: r[f.country], city: r[f.city] || "", label: r[f.iata] + ", " + (r[f.city] ? r[f.city] + ", " : "") + r[f.name] }));
  }).catch((e) => { apP = null; throw e; }));

  /** a text box with a list of airports under it; onPick(airport) */
  function airportBox(ctx, placeholder, aria, onPick) {
    const wrap = el("div"), row = el("div", "row"), box = el("input"), ul = el("ul", "sg");
    box.type = "text"; box.placeholder = placeholder; box.setAttribute("aria-label", aria); box.autocomplete = "off"; box.spellcheck = false; ul.hidden = true;
    row.appendChild(box); wrap.appendChild(row); wrap.appendChild(ul);
    let items = [], timer = null;
    const close = () => { ul.hidden = true; ul.innerHTML = ""; };
    const pick = (a) => { close(); box.value = a.label; onPick(a); };
    box.addEventListener("input", () => {
      clearTimeout(timer);
      timer = setTimeout(async () => {
        const q = box.value.trim(); if (!q) return close();
        let list; try { list = await airports(ctx); } catch (e) { return close(); }
        if (q !== box.value.trim()) return;
        items = F.searchAirports(list, q, 8); ul.innerHTML = "";
        items.forEach((a) => { const li = el("li"), b = el("button", "", a.label); b.type = "button"; b.onmousedown = (e) => e.preventDefault(); b.onclick = () => pick(a); li.appendChild(b); ul.appendChild(li); });
        ul.hidden = !items.length;
      }, 120);
    });
    box.addEventListener("keydown", (e) => { if (e.key === "Enter") { e.preventDefault(); if (items.length && !ul.hidden) pick(items[0]); } });
    box.addEventListener("blur", () => setTimeout(close, 150));
    return { node: wrap, box, set: (a) => { box.value = a ? a.label : ""; } };
  }
  const kvList = (rows) => {
    const dl = el("dl", "kv"), v = {};
    rows.forEach((r) => { const dt = el("dt", "", r[0]), dd = el("dd"), sp = el("span"); v[r[1]] = sp; dd.appendChild(sp); dl.appendChild(dt); dl.appendChild(dd); });
    dl._v = v; return dl;
  };
  const dist3 = (km) => nf(km / G.KM_PER_MI) + " mi, " + nf(km) + " km, " + nf(km / F.KM_PER_NM) + " nmi";
  const timeText = (mins) => "About " + F.hm(mins);
  const latText = (lat) => nf(Math.abs(lat), 1) + "° " + (lat < 0 ? "S" : "N");
  const bearText = (b) => nf(b) + "° " + G.compass(b);
  const fitParts = (map, parts) => {
    const xs = [], ys = []; parts.forEach((p) => p.forEach((q) => { xs.push(q[0]); ys.push(q[1]); }));
    if (!xs.length) return;
    if (parts.length > 1 || Math.max.apply(null, xs) - Math.min.apply(null, xs) > 200) map.flyTo({ center: [G.normLon((Math.max.apply(null, xs) + Math.min.apply(null, xs)) / 2), (Math.max.apply(null, ys) + Math.min.apply(null, ys)) / 2], zoom: 1.8, duration: 900 });
    else map.fitBounds([[Math.min.apply(null, xs), Math.min.apply(null, ys)], [Math.max.apply(null, xs), Math.max.apply(null, ys)]], { padding: 80, maxZoom: 8, duration: 900 });
  };

  /* ================= 1. Flight Path ================= */
  const PATH_LAYERS = ["ft-path-line", "ft-path-straight", "ft-path-dot", "ft-path-label"];
  E.register({
    id: "flight-path", cat: "earth", label: "Flight Path", title: "Flight Path: Great Circle Map", kind: "overlay", help: "Draw the great-circle route between airports with distance, flight time and bearings",
    async on(ctx) {
      const map = ctx.map;
      ensure(map, "ft-path-line", [{ id: "ft-path-line", type: "line", layout: { "line-cap": "round" }, paint: { "line-color": "#e03131", "line-width": 3 } }]);
      ensure(map, "ft-path-straight", [{ id: "ft-path-straight", type: "line", paint: { "line-color": "#000", "line-width": 1.5, "line-dasharray": [2, 2] } }]);
      ensure(map, "ft-path-pts", [{ id: "ft-path-dot", type: "circle", paint: dotPaint("#2fb457") }, Object.assign({ id: "ft-path-label" }, labelLayer(13))]);
      show(map, PATH_LAYERS, true);
      const stops = [null, null], root = el("div", "sect ft"), boxes = el("div"), legsUl = el("ul", "legs");
      const addB = el("button", "", "Add stop"), clrB = el("button", "", "Clear"), tools = el("div", "row"), chkL = el("label", "chk"), chk = el("input");
      addB.type = clrB.type = "button"; chk.type = "checkbox"; chkL.appendChild(chk); chkL.appendChild(document.createTextNode("Compare with straight line"));
      tools.appendChild(addB); tools.appendChild(clrB);
      const out = kvList([["Distance", "d"], ["Flight time", "t"], ["Initial bearing", "b0"], ["Final bearing", "b1"], ["Highest latitude", "v"]]);
      out.hidden = true; legsUl.hidden = true;
      const note = el("p", "note", "Flight time: 500 mph plus 30 minutes a leg, approximate."); note.hidden = true;
      [boxes, tools, chkL, out, legsUl, note].forEach((n) => root.appendChild(n));
      const open = () => ctx.panel.open({ title: "Flight Path", node: root, fly: false });

      function build() {
        boxes.innerHTML = "";
        stops.forEach((st, i) => {
          const last = stops.length - 1, ph = i === 0 ? "From: airport code or city" : i === last ? "To: airport code or city" : "Stop: airport code or city";
          const ab = airportBox(ctx, ph, i === 0 ? "From" : i === last ? "To" : "Stop " + i, (a) => { stops[i] = a; draw(true); });
          ab.set(st);
          if (i > 0 && i < last) { const rm = el("button", "rm", "×"); rm.type = "button"; rm.setAttribute("aria-label", "Remove stop"); rm.onclick = () => { stops.splice(i, 1); build(); draw(true); }; ab.node.firstChild.appendChild(rm); }
          boxes.appendChild(ab.node);
        });
      }
      function draw(fit) {
        const pts = stops.filter(Boolean), feats = [];
        stops.forEach((a, i) => { if (a) feats.push(pt(G.normLon(a.lon), a.lat, { t: a.iata })); });
        map.getSource("ft-path-pts").setData(fc(feats));
        const lineParts = [], strait = [];
        for (let i = 1; i < pts.length; i++) {
          G.greatCircleLine(pts[i - 1], pts[i], 1).forEach((p) => lineParts.push(p));
          const x0 = pts[i - 1].lon; let x1 = pts[i].lon; while (x1 - x0 > 180) x1 -= 360; while (x1 - x0 < -180) x1 += 360;
          strait.push([[x0, pts[i - 1].lat], [x1, pts[i].lat]]);
        }
        map.getSource("ft-path-line").setData(lineParts.length ? ml(lineParts) : fc([]));
        map.getSource("ft-path-straight").setData(strait.length && chk.checked ? ml(strait) : fc([]));
        legsUl.innerHTML = "";
        if (pts.length < 2) { out.hidden = true; legsUl.hidden = true; note.hidden = true; if (fit && pts.length) map.flyTo({ center: [pts[0].lon, pts[0].lat], zoom: Math.max(map.getZoom(), 4), duration: 900 }); return; }
        const kms = F.routeLegs(pts), total = kms.reduce((s, k) => s + k, 0), v = pts.slice(1).map((p, i) => F.vertex(pts[i], p)).reduce((m, x) => (Math.abs(x.lat) > Math.abs(m.lat) ? x : m));
        const first = pts[0], second = pts[1], pen = pts[pts.length - 2], last = pts[pts.length - 1];
        out._v.d.textContent = dist3(total); out._v.t.textContent = timeText(F.tripMinutes(kms));
        out._v.b0.textContent = bearText(G.bearing(first.lat, first.lon, second.lat, second.lon)); out._v.b1.textContent = bearText(F.finalBearing(pen.lat, pen.lon, last.lat, last.lon));
        out._v.v.textContent = latText(v.lat);
        if (pts.length > 2) kms.forEach((k, i) => { legsUl.appendChild(el("li", "", pts[i].iata + " to " + pts[i + 1].iata + ": " + nf(k / G.KM_PER_MI) + " mi, " + F.hm(G.flightMinutes(k)))); });
        out.hidden = false; legsUl.hidden = pts.length < 3; note.hidden = false;
        if (fit) fitParts(map, lineParts);
      }
      chk.onchange = () => draw(false);
      addB.onclick = () => { stops.splice(stops.length - 1, 0, null); build(); };
      clrB.onclick = () => { stops.length = 0; stops.push(null, null); build(); draw(false); };
      build(); open();
      // an example route at once (Los Angeles to London), unless a stop was already typed
      airports(ctx).then((list) => {
        if (!ctx.isOn() || stops.some(Boolean)) return;
        const a = list.find((x) => x.iata === "LAX"), b = list.find((x) => x.iata === "LHR");
        if (a && b) { stops[0] = a; stops[stops.length - 1] = b; build(); draw(true); }
      }).catch(() => ctx.notice("Airports did not load"));
    },
    off(ctx) { clear(ctx.map, ["ft-path-line", "ft-path-straight", "ft-path-pts"], PATH_LAYERS); ctx.panel.close(); },
  });

  /* ================= 2. Flight Duration Map ================= */
  const DUR_LAYERS = ["ft-dur-ring", "ft-dur-ringlabel", "ft-dur-route", "ft-dur-dot", "ft-dur-label"];
  const BANDS = F.BAND_HOURS.map((h, i) => ({ h, i, from: i ? F.BAND_HOURS[i - 1] : 0 })).concat([{ h: null, i: F.BAND_HOURS.length, from: 10 }]);
  const bandName = (b) => (b.h ? (b.from ? b.from + " to " + b.h + " h" : "Up to " + b.h + " h") : "10+ h");
  const SHOW = 10;
  E.register({
    id: "flight-duration", cat: "earth", label: "Flight Duration", title: "Flight Duration Map", kind: "overlay", help: "Rings of flight time around an airport, with the major airports in each band",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      ensure(map, "ft-dur-rings", [{ id: "ft-dur-ring", type: "line", filter: ["==", ["geometry-type"], "MultiLineString"], paint: { "line-color": ["get", "c"], "line-width": 2 } },
        Object.assign({ id: "ft-dur-ringlabel", filter: ["==", ["geometry-type"], "Point"] }, labelLayer(12, [0, -0.8]))]);
      ensure(map, "ft-dur-route", [{ id: "ft-dur-route", type: "line", paint: { "line-color": "#e03131", "line-width": 3 } }]);
      ensure(map, "ft-dur-pts", [{ id: "ft-dur-dot", type: "circle", paint: dotPaint("#2fb457") }, Object.assign({ id: "ft-dur-label" }, labelLayer(13))]);
      show(map, DUR_LAYERS, true);
      const root = el("div", "sect ft"), ab = airportBox(ctx, "Origin: airport code or city", "Origin airport", (a) => setOrigin(a, true));
      const hint = el("p", "note", "Or click the map."), detail = kvList([["To", "to"], ["Distance", "d"], ["Flight time", "t"]]), lists = el("div"), note = el("p", "note", "Flight time: 500 mph plus 30 minutes, approximate. Large airports.");
      detail.hidden = true; note.hidden = true;
      [ab.node, hint, detail, lists, note].forEach((n) => root.appendChild(n));
      const open = () => ctx.panel.open({ title: "Flight Duration", node: root, fly: false });
      const COLORS = ["#2fb457", "#74b816", "#f59f00", "#f76707", "#e03131", "#862e9c"];
      let origin = null, all = [];

      function pick(a) {
        if (!origin) return;
        const km = G.haversineKm(origin.lat, origin.lon, a.lat, a.lon), parts = G.greatCircleLine(origin, a, 1);
        map.getSource("ft-dur-route").setData(ml(parts));
        map.getSource("ft-dur-pts").setData(fc([pt(G.normLon(origin.lon), origin.lat, { t: origin.iata }), pt(G.normLon(a.lon), a.lat, { t: a.iata })]));
        detail._v.to.textContent = a.label; detail._v.d.textContent = dist3(km); detail._v.t.textContent = timeText(G.flightMinutes(km));
        detail.hidden = false; fitParts(map, parts);
      }
      function setOrigin(a, fit) {
        origin = a; ab.set(a);
        const feats = [pt(G.normLon(a.lon), a.lat, { t: a.iata })], rings = [];
        F.BAND_HOURS.forEach((h, i) => {
          const r = F.hoursToKm(h), parts = F.circleLine(a.lat, a.lon, r, 180);
          if (parts.length) rings.push(ml(parts, { c: COLORS[i] }));
          if (r < Math.PI * G.R_KM - 1) { const p = F.destination(a.lat, a.lon, 0, r), q = F.destination(a.lat, a.lon, 180, r); const top = Math.abs(p.lat) <= Math.abs(q.lat) ? p : q; rings.push(pt(top.lon, top.lat, { t: h + " h" })); }
        });
        map.getSource("ft-dur-rings").setData(fc(rings));
        map.getSource("ft-dur-route").setData(fc([]));
        map.getSource("ft-dur-pts").setData(fc(feats));
        detail.hidden = true;
        // large airports by band, nearest first
        const bands = BANDS.map(() => []);
        for (const x of all) { if (x.type !== "L" || x.iata === a.iata) continue; const km = G.haversineKm(a.lat, a.lon, x.lat, x.lon); bands[F.bandOf(km)].push({ x, km }); }
        lists.innerHTML = "";
        bands.forEach((list, i) => {
          if (!list.length) return;
          list.sort((p, q) => p.km - q.km);
          const h = el("h3", "", bandName(BANDS[i]) + " (" + list.length + ")"), ul = el("ul", "ap"); lists.appendChild(h); lists.appendChild(ul);
          const add = (from, to) => list.slice(from, to).forEach((r) => {
            const li = el("li"), b = el("button"); b.type = "button";
            const code = el("b", "", r.x.iata), nm = el("span", "", r.x.city || r.x.name), mi = el("em", "", nf(r.km / G.KM_PER_MI) + " mi");
            b.appendChild(code); b.appendChild(nm); b.appendChild(mi); b.onclick = () => pick(r.x); li.appendChild(b); ul.appendChild(li);
          });
          add(0, SHOW);
          if (list.length > SHOW) { const more = el("button", "", "Show all " + list.length); more.type = "button"; more.onclick = () => { more.remove(); add(SHOW, list.length); }; lists.appendChild(more); }
        });
        note.hidden = false;
        if (!ctx.panel.isOpen()) open();
        if (fit) map.flyTo({ center: [a.lon, a.lat], zoom: 2.2, duration: 900 });
      }
      s.un = clickable(map, (e) => {
        if (!all.length) return;
        const big = all.filter((x) => x.type === "L"), n = F.nearest(big, e.lngLat.lat, G.normLon(e.lngLat.lng));
        if (n) setOrigin(n.airport, false);
      });
      map.getCanvas().style.cursor = "crosshair";
      open();
      try { all = await airports(ctx); } catch (e) { ctx.notice("Airports did not load"); }
      // rings at once around New York (JFK) so the page is not empty; a click or a typed airport replaces it
      const jfk = all.find((x) => x.iata === "JFK");
      if (jfk && ctx.isOn() && !origin) setOrigin(jfk, true);
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); ctx.map.getCanvas().style.cursor = ""; clear(ctx.map, ["ft-dur-rings", "ft-dur-route", "ft-dur-pts"], DUR_LAYERS); ctx.panel.close(); },
  });
})();
