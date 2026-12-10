/* Severe Weather Outlook (SPC): the official convective outlooks of the NOAA Storm Prediction Center for the United States, with the current watches and mesoscale discussions.
   - Day 1, 2 and 3; per day the risk categories (TSTM, MRGL, SLGT, ENH, MDT, HIGH) or the chance of a tornado, large hail and damaging wind (Day 3: any severe), in the colors
     the SPC publishes; hatched = the significant-severe areas (and the newer Conditional Intensity Groups) that the SPC draws over the probabilities
   - tornado and severe thunderstorm watch boxes (red / blue), mesoscale discussions (dashed); a click on any of them opens the official facts and a link to the SPC page
   - the data is ONE small file, R2 severe/spc.json (/data/gfs/severe/spc.json), that .github/workflows/severe.yml rewrites every 5 minutes from spc.noaa.gov
     (pipeline/severe/build-severe.mjs): a visitor never touches the SPC, and nothing here is computed or predicted by Earthdar
   - the live NWS warnings stay on top (hazards.js, layer storm-warn); this file reuses its helpers (window.EarthdarHaz)
   Test against another file with window.EARTHDAR_SEVERE_URL = "/path/spc.json". */
(function () {
  "use strict";
  const H = window.EarthdarHaz;
  if (!H) { console.error("severe.js needs hazards.js"); return; }
  const BASE = window.EARTHDAR_SEVERE_URL || "/data/gfs/severe/spc.json";
  if (!document.querySelector('link[href="/css/severe.css"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/css/severe.css"; document.head.appendChild(l); }
  const empty = () => ({ type: "FeatureCollection", features: [] });
  // the risk categories as the SPC publishes them (the colors are replaced by the ones in the file when it has them)
  const CATS = [["TSTM", "General thunderstorms", "#C1E9C1", "#55BB55"], ["MRGL", "Marginal risk", "#66A366", "#005500"], ["SLGT", "Slight risk", "#FFE066", "#DDAA00"],
    ["ENH", "Enhanced risk", "#FFA366", "#FF6600"], ["MDT", "Moderate risk", "#E06666", "#CC0000"], ["HIGH", "High risk", "#EE99EE", "#CC00CC"]];
  const WW = { TOR: ["Tornado Watch", "#e8101a", "WW"], SVR: ["Severe Thunderstorm Watch", "#1f6fd1", "WW"] };
  const MD_COLOR = "#00899b";
  const PROD_NAME = { cat: "Categorical risk", torn: "Tornado risk", hail: "Hail risk", wind: "Wind risk", prob: "Any severe risk" };
  const PROD_TIP = { cat: "Risk categories, Marginal to High", torn: "Chance of a tornado within 25 miles of a point", hail: "Chance of hail 1 inch or larger within 25 miles of a point", wind: "Chance of damaging wind within 25 miles of a point", prob: "Chance of any severe weather within 25 miles of a point" };
  const spcPage = (day) => "https://www.spc.noaa.gov/products/outlook/day" + day + "otlk.html";
  const t0 = (iso) => (iso ? Date.parse(iso) : 0);
  const hm = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const dhm = (t) => new Date(t).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
  const pct = (a) => (a.dn <= 100 ? a.dn + "%" : a.label);
  const center = (ring) => { let w = 1e9, s = 1e9, e = -1e9, n = -1e9; ring.forEach((c) => { if (c[0] < w) w = c[0]; if (c[0] > e) e = c[0]; if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1]; }); return [(w + e) / 2, (s + n) / 2]; };
  /** the hatched significant-severe pattern: single diagonal (CIG1 and the old hatching), cross hatch (CIG2), dense cross hatch (CIG3) */
  function hatches(map) {
    [["spc-hatch-1", 10, false], ["spc-hatch-2", 10, true], ["spc-hatch-3", 6, true]].forEach(([name, S, cross]) => {
      if (map.hasImage(name)) return;
      const c = document.createElement("canvas"); c.width = c.height = S; const g = c.getContext("2d");
      g.strokeStyle = "rgba(0,0,0,.75)"; g.lineWidth = 1.4; g.lineCap = "square";
      const line = (a, b, d, e) => { g.beginPath(); g.moveTo(a, b); g.lineTo(d, e); g.stroke(); };
      line(0, S, S, 0); line(-1, 1, 1, -1); line(S - 1, S + 1, S + 1, S - 1);
      if (cross) { line(0, 0, S, S); line(-1, -1, 1, 1); line(S - 1, S - 1, S + 1, S + 1); }
      map.addImage(name, g.getImageData(0, 0, S, S));
    });
  }

  Earthdar.register({
    id: "spc", cat: "hazards", label: "Severe Outlook", title: "Severe Weather Outlook (SPC)", kind: "overlay", help: "Official Storm Prediction Center severe weather outlook for the US: risk categories, tornado, hail and wind chances, watches and discussions",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc, st = ctx.store;
      const own = (Earthdar.page || {}).slug === "severe-weather-outlook";   // the outlook page opens the list at once; on the radar pages it is one click away
      s.day = Math.max(1, Math.min(3, Number(ctx.params.day || st.get("spc.day", "1")) || 1));
      s.prod = ctx.params.prod || st.get("spc.prod", "cat");
      s.over = new Set(st.get("spc.over", "watch,md").split(",").filter(Boolean));
      s.d = null; s.items = new Map();
      const fixProd = () => { const ok = s.day === 3 ? ["cat", "prob"] : ["cat", "torn", "hail", "wind"]; if (!ok.includes(s.prod)) s.prod = s.day === 3 ? "prob" : "torn"; };
      fixProd();

      /* ---- map layers (below the live warnings, above the radar) ---- */
      const before = map.getLayer("sw-fill") ? "sw-fill" : undefined;
      const add = (id, src, l) => { if (!map.getSource(src)) map.addSource(src, { type: "geojson", data: empty() }); if (!map.getLayer(id)) map.addLayer(Object.assign({ id, source: src }, l), before); };
      hatches(map);
      add("spc-fill", "spc-areas", { type: "fill", paint: { "fill-color": ["get", "fill"], "fill-opacity": ["case", ["==", ["get", "label"], "TSTM"], 0.3, 0.5] } });
      add("spc-line", "spc-areas", { type: "line", layout: { "line-join": "round" }, paint: { "line-color": ["get", "stroke"], "line-width": ["interpolate", ["linear"], ["zoom"], 2, 1.2, 7, 2.4] } });
      [["spc-h1", ["in", ["get", "label"], ["literal", ["SIGN", "CIG1"]]], "spc-hatch-1"], ["spc-h2", ["==", ["get", "label"], "CIG2"], "spc-hatch-2"], ["spc-h3", ["==", ["get", "label"], "CIG3"], "spc-hatch-3"]]
        .forEach(([id, filter, pat]) => add(id, "spc-sig", { type: "fill", filter, paint: { "fill-pattern": pat, "fill-opacity": 0.85 } }));
      add("spc-sig-line", "spc-sig", { type: "line", paint: { "line-color": "#000", "line-width": 1, "line-dasharray": [3, 2], "line-opacity": 0.7 } });
      add("spc-md-fill", "spc-md", { type: "fill", paint: { "fill-color": MD_COLOR, "fill-opacity": 0.1 } });
      add("spc-md-line", "spc-md", { type: "line", paint: { "line-color": MD_COLOR, "line-width": 2.4, "line-dasharray": [2, 1.4] } });
      add("spc-watch-fill", "spc-watch", { type: "fill", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.07 } });
      add("spc-watch-casing", "spc-watch", { type: "line", layout: { "line-join": "round" }, paint: { "line-color": "#fff", "line-width": ["case", ["==", ["get", "pds"], 1], 7.6, 6] } });
      add("spc-watch-line", "spc-watch", { type: "line", layout: { "line-join": "round" }, paint: { "line-color": ["get", "color"], "line-width": ["case", ["==", ["get", "pds"], 1], 4.6, 3] } });
      add("spc-labels", "spc-pts", { type: "symbol", layout: { "text-field": ["get", "t"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": true, "text-ignore-placement": true }, paint: { "text-color": ["get", "color"], "text-halo-color": "#fff", "text-halo-width": 2 } });
      const ALL = ["spc-fill", "spc-line", "spc-h1", "spc-h2", "spc-h3", "spc-sig-line", "spc-md-fill", "spc-md-line", "spc-watch-fill", "spc-watch-casing", "spc-watch-line", "spc-labels"];
      const vis = (on) => ALL.forEach((i) => map.getLayer(i) && map.setLayoutProperty(i, "visibility", on ? "visible" : "none"));
      vis(true);

      /* ---- the bar: day, what is rated, overlays ---- */
      function mkFilters() {
        if (s.filters) s.filters.remove();
        const prods = s.day === 3 ? ["cat", "prob"] : ["cat", "torn", "hail", "wind"], lab = { cat: "Risk", torn: "Tornado", hail: "Hail", wind: "Wind", prob: "Severe" };
        s.filters = ctx.filters([
          { key: "day", label: "Outlook day", value: String(s.day), options: [["1", "Day 1", { title: "Today and tonight" }], ["2", "Day 2", { title: "Tomorrow" }], ["3", "Day 3", { title: "The day after tomorrow" }]],
            onChange: (v) => { s.day = Number(v); st.set("spc.day", v); fixProd(); mkFilters(); draw(); } },
          { key: "prod", label: "Hazard", value: s.prod, options: prods.map((p) => [p, lab[p], { title: PROD_TIP[p] }]), onChange: (v) => { s.prod = v; st.set("spc.prod", v); draw(); } },
          { key: "over", label: "Overlays", multi: true, value: [...s.over], options: [["watch", "Watches", { title: "Tornado watch (red) and severe thunderstorm watch (blue) boxes that are in effect" }], ["md", "Discussions", { title: "Mesoscale discussions: the forecasters' notes on storms in the next hours" }]],
            onChange: (v, on) => { if (on) s.over.add(v); else s.over.delete(v); st.set("spc.over", [...s.over].join(",")); draw(); } },
        ], { readout: true });
        s.filters.readout("--");
      }
      mkFilters();

      /* ---- the color key above the bar: names, not a gradient ---- */
      const lg = ctx.dock("legend"); lg.dataset.name = "outlook";
      function key(P) {
        const sw = (fill, stroke, text, tip) => '<span class="k" title="' + E(tip) + '"><i style="background:' + E(fill) + ";border-color:" + E(stroke) + '"></i>' + E(text) + "</span>";
        let h = "";
        if (s.prod === "cat") { const have = {}; ((P && P.areas) || []).forEach((a) => { have[a.label] = a; }); h = CATS.map(([l, n, f, c]) => sw((have[l] || {}).fill || f, (have[l] || {}).stroke || c, l, n)).join(""); }
        else if (P && P.areas.length) h = P.areas.slice().sort((a, b) => a.dn - b.dn).map((a) => sw(a.fill, a.stroke, pct(a), a.name)).join("");
        else h = '<span class="k none">No areas</span>';
        if (P && P.sig && P.sig.length) h += '<span class="k" title="Hatched: the significant-severe areas, where the strongest storms are most likely"><i class="hatch"></i>Hatched</span>';
        lg.innerHTML = '<div class="readout lg sev-lg">' + h + "</div>";
      }

      /* ---- drawing ---- */
      const area = (P, a, i) => ({ type: "Feature", geometry: a.g, properties: { id: "spc:a:" + s.day + ":" + s.prod + ":" + i, kind: "area", label: a.label, fill: a.fill, stroke: a.stroke } });
      function draw() {
        if (!ctx.isOn() || !s.d) return;
        const d = s.d, now = Date.now(), P = (d.days[String(s.day)] || {})[s.prod] || null, items = [];
        // the outlook areas of the chosen day and hazard
        const areas = P ? P.areas.map((a, i) => area(P, a, i)) : [];
        map.getSource("spc-areas").setData({ type: "FeatureCollection", features: areas });
        map.getSource("spc-sig").setData({ type: "FeatureCollection", features: P ? (P.sig || []).map((a) => ({ type: "Feature", geometry: a.g, properties: { label: a.label } })) : [] });
        if (P) P.areas.slice().sort((a, b) => b.dn - a.dn).forEach((a, i0) => {
          const i = P.areas.indexOf(a), g = a.g, ring = g.type === "Polygon" ? g.coordinates[0] : g.coordinates.reduce((m, p) => (p[0].length > m.length ? p[0] : m), []);
          items.push({ id: "spc:a:" + s.day + ":" + s.prod + ":" + i, lngLat: center(ring), rank: a.dn, badge: s.prod === "cat" ? a.label : pct(a), badgeColor: a.fill, title: a.name, sub: PROD_NAME[s.prod] + " · Day " + s.day,
            detail: { title: a.name, sub: "Day " + s.day + " · " + PROD_NAME[s.prod], rows: [["Valid", dhm(t0(P.valid)) + " to " + dhm(t0(P.expire))], ["Issued", when(t0(P.issue))], ["Forecaster", P.by || "SPC"]], link: { href: spcPage(s.day), label: "SPC Day " + s.day + " outlook" } } });
        });
        // watches and discussions that are still in effect
        const pts = [], wfs = [], mfs = [];
        if (s.over.has("watch")) (d.watches || []).forEach((w) => {
          const to = t0(w.to); if (to && to < now) return;
          const w0 = WW[w.type] || WW.SVR, id = "spc:w:" + w.n;
          wfs.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [w.ring] }, properties: { id, color: w0[1], pds: w.pds ? 1 : 0 } });
          pts.push({ type: "Feature", geometry: { type: "Point", coordinates: center(w.ring) }, properties: { t: "WW " + w.n, color: w0[1] } });
          const rows = [["Valid", when(t0(w.from)) + " to " + when(to)], ["States", w.states]];
          if (w.pds) rows.unshift(["Alert", "Particularly dangerous situation"]);
          if (w.threats) rows.push(["Threats", w.threats.replace(/;\s*/g, "; ")]);
          items.push({ id, lngLat: center(w.ring), rank: 1000 + w.n, badge: w.type, badgeColor: w0[1], title: w0[0] + " " + w.n + (w.pds ? " · PDS" : ""), sub: (w.states || "") + (to ? " · " + H.left(to) : ""),
            detail: { title: w0[0] + " " + w.n, sub: "Storm Prediction Center · box that approximates the watch", rows, link: H.https(w.url) ? { href: w.url, label: "SPC watch " + w.n } : null } });
        });
        if (s.over.has("md")) (d.mds || []).forEach((m) => {
          const to = t0(m.to); if (to && to < now) return;
          const id = "spc:m:" + m.n;
          mfs.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [m.ring] }, properties: { id } });
          pts.push({ type: "Feature", geometry: { type: "Point", coordinates: center(m.ring) }, properties: { t: "MD " + m.n, color: MD_COLOR } });
          const rows = [["Valid", when(t0(m.from)) + " to " + when(to)], ["Concerning", m.concerning]];
          if (m.watch != null) rows.push(["Watch chance", m.watch + "%"]);
          rows.push(["Areas", m.areas]);
          items.push({ id, lngLat: center(m.ring), rank: 500 + m.n, badge: "MD", badgeColor: "#5fd0e0", title: "Mesoscale Discussion " + m.n, sub: (m.concerning || "") + (to ? " · " + H.left(to) : ""),
            detail: { title: "Mesoscale Discussion " + m.n, sub: "Storm Prediction Center", rows, body: m.summary ? '<h3 class="lbl">Summary</h3><p class="long">' + E(m.summary) + "</p>" : "", link: H.https(m.url) ? { href: m.url, label: "SPC discussion " + m.n } : null } });
        });
        map.getSource("spc-watch").setData({ type: "FeatureCollection", features: wfs });
        map.getSource("spc-md").setData({ type: "FeatureCollection", features: mfs });
        map.getSource("spc-pts").setData({ type: "FeatureCollection", features: pts });
        key(P);
        s.items = new Map(items.map((x) => [x.id, x]));
        ctx.setItems(items, { noun: "areas", label: "Severe outlook", empty: "Nothing in effect", quiet: !own, sorts: [["Highest first", (a, b) => b.rank - a.rank]] });
        const nw = wfs.length, nm = mfs.length;
        const issued = P ? (P.areas.length ? "Issued " + hm(t0(P.issue)) : "No risk areas") : "Not issued";
        // what the overlays that are on found, zero included, so an empty map reads as "none in effect" and not as a broken one
        const counts = [s.over.has("watch") ? nw + (nw === 1 ? " watch" : " watches") : "", s.over.has("md") ? nm + (nm === 1 ? " discussion" : " discussions") : ""].filter(Boolean);
        const age = d.t ? Math.round((Date.now() / 1000 - d.t) / 3600) : 0;   // the file's own time stamp (seconds); shown only when it is stale
        s.filters.readout([issued].concat(counts, age >= 2 ? ["data " + age + " h old"] : []).join(" · "),
          "Storm Prediction Center " + PROD_NAME[s.prod].toLowerCase() + ", Day " + s.day + (P ? ". Issued " + dhm(t0(P.issue)) + ", valid " + dhm(t0(P.valid)) + " to " + dhm(t0(P.expire)) : "") + (nw ? ". " + nw + (nw === 1 ? " watch" : " watches") + " in effect" : s.over.has("watch") ? ". No watches in effect" : "") + (nm ? ". " + nm + (nm === 1 ? " discussion" : " discussions") + " in effect" : s.over.has("md") ? ". No discussions in effect" : ""));
      }
      const when = H.when;

      async function load() {
        if (!ctx.isOn()) return;
        try {
          const d = await ctx.getJSON(BASE);
          if (!ctx.isOn() || !d || !d.days) return;
          s.d = d;
          { const h = Math.round((Date.now() / 1000 - (d.t || 0)) / 3600); ctx.notice(d.t && h >= 2 ? "SPC data is " + h + " h old" : Date.now() / 1000 - (d.t || 0) > 5400 ? "SPC data may be out of date" : ""); }
          draw();
        } catch (e) { ctx.notice("Severe outlook unavailable"); if (s.filters) s.filters.readout("Unavailable"); }
      }
      await load();
      s.refresh = setInterval(() => { if (!document.hidden) load(); }, 300000);
      s.tick = setInterval(draw, 60000);   // a watch that ended drops out

      /* ---- clicks: watch, discussion and outlook area under the pointer; the live NWS warnings win ---- */
      let last = null;
      const click = (e) => {
        if (e.originalEvent === last) return; last = e.originalEvent;
        if (map.getLayer("sw-fill") && map.queryRenderedFeatures(e.point, { layers: ["sw-fill"] }).length) return;
        const fs = map.queryRenderedFeatures(e.point, { layers: ["spc-watch-fill", "spc-md-fill", "spc-fill"].filter((l) => map.getLayer(l)) });
        const ids = []; fs.forEach((f) => { if (!ids.includes(f.properties.id)) ids.push(f.properties.id); });
        const list = ids.map((id) => s.items.get(id)).filter(Boolean).sort((a, b) => b.rank - a.rank);
        if (list.length > 1) H.choose(ctx, e.lngLat, list, "things here"); else if (list.length) ctx.openItem(list[0].id, { move: false });
      };
      s.un = ["spc-watch-fill", "spc-md-fill", "spc-fill"].map((l) => ctx.pointer(l, click));
    },
    off(ctx) {
      const s = ctx.state; clearInterval(s.refresh); clearInterval(s.tick);
      (s.un || []).forEach((u) => u()); if (s.filters) s.filters.remove(); s.filters = null;
      ["spc-fill", "spc-line", "spc-h1", "spc-h2", "spc-h3", "spc-sig-line", "spc-md-fill", "spc-md-line", "spc-watch-fill", "spc-watch-casing", "spc-watch-line", "spc-labels"].forEach((i) => ctx.map.getLayer(i) && ctx.map.setLayoutProperty(i, "visibility", "none"));
    },
  });
})();
