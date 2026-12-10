/* US presidential election results by state, 2008 to 2024. Data: MIT Election Data and Science Lab, "U.S. President 1976-2024" (CC0, Harvard Dataverse, doi:10.7910/DVN/42MVDX),
   one small static file /data/static/elections-us-president.json built by pipeline/static/build-elections.mjs; the shapes are atlas-us-states.json (Natural Earth, public domain).
   Per state and year: [Democratic votes, Republican votes, total votes, Democratic electoral votes, Republican electoral votes, (electors who broke their pledge)]. No live feed. */
(function () {
  "use strict";
  const E = window.Earthdar;
  if (!E) return;
  const NE = '<a href="https://www.naturalearthdata.com" target="_blank" rel="noopener">Natural Earth</a> (public domain)';
  const MIT = '<a href="https://doi.org/10.7910/DVN/42MVDX" target="_blank" rel="noopener">MIT Election Data and Science Lab</a> (CC0)';
  const nf = (n) => Math.round(n).toLocaleString();
  const pc = (x) => x.toFixed(1) + "%";
  const last = (n) => n.split(" ").pop();
  const DEM = "#1f60b8", REP = "#c2323a";
  /* signed margin (Democratic minus Republican, points): red below zero, blue above, paler near zero */
  const RAMP = [[-40, "#b02a30"], [-20, "#e5636a"], [-5, "#f4aeb1"], [-0.1, "#fbd6d8"], [0.1, "#cfe0f7"], [5, "#a3c4ee"], [20, "#5a93dc"], [40, "#1f60b8"]];
  const fillColor = ["interpolate", ["linear"], ["get", "m"]].concat(RAMP.flat());
  const hoverOp = ["case", ["boolean", ["feature-state", "hover"], false], 0.98, 0.85];
  const IDS = ["us-elections-fill", "us-elections-line", "us-elections-label"];
  const show = (map, on) => IDS.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const baseNames = (map, hide) => ["label_country_1", "label_country_2", "label_country_3", "label_state"].forEach((l) => { if (map.getLayer(l)) map.setLayoutProperty(l, "visibility", hide ? "none" : "visible"); });
  /* a label point inside the biggest part of a shape */
  function labelPoint(g) {
    const ps = g.type === "Polygon" ? [g.coordinates] : g.coordinates; let best = null, ba = -1;
    for (const p of ps) { const r = p[0]; let a = 0, cx = 0, cy = 0; for (let i = 0; i < r.length - 1; i++) { const f = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; a += f; cx += (r[i][0] + r[i + 1][0]) * f; cy += (r[i][1] + r[i + 1][1]) * f; } if (Math.abs(a) > ba) { ba = Math.abs(a); best = a ? [cx / (3 * a), cy / (3 * a)] : r[0]; } }
    return best;
  }
  const SPLIT = { ME: { 2016: "Maine's 2nd district", 2020: "Maine's 2nd district", 2024: "Maine's 2nd district" }, NE: { 2008: "Nebraska's 2nd district", 2020: "Nebraska's 2nd district", 2024: "Nebraska's 2nd district" } };

  E.register({
    id: "us-elections", cat: "earth", label: "US Elections", title: "US Presidential Election Results Map", kind: "overlay", help: "State results of the US presidential elections 2008 to 2024: click a state for the vote, margin and electoral votes",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      baseNames(map, true);
      if (!map.getSource("us-elections")) {
        map.addSource("us-elections", { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Map: " + NE + ", votes: " + MIT });
        map.addLayer({ id: "us-elections-fill", source: "us-elections", type: "fill", paint: { "fill-color": fillColor, "fill-opacity": hoverOp } }, ctx.firstSymbol());
        map.addLayer({ id: "us-elections-line", source: "us-elections", type: "line", paint: { "line-color": "#fff", "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.6, 6, 1.4], "line-opacity": 0.9 } }, ctx.firstSymbol());
        map.addSource("us-elections-pt", { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "" });
        map.addLayer({ id: "us-elections-label", source: "us-elections-pt", type: "symbol", layout: { "text-field": ["step", ["zoom"], ["get", "ab"], 5, ["get", "lab"]], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 2, 9, 6, 14], "text-allow-overlap": false, "symbol-sort-key": ["get", "r"], "text-max-width": 8 }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } });
      }
      show(map, true);
      s.un = [];
      const [shapes, D] = await Promise.all([ctx.getJSON("/data/static/atlas-us-states.json"), ctx.getJSON("/data/static/elections-us-president.json")]);
      if (!ctx.isOn()) return;
      const base = shapes.features.map((f, i) => ({ ab: f.properties.ab, n: f.properties.n, geometry: f.geometry, at: labelPoint(f.geometry), id: i }));
      let year = +ctx.store.get("us-elections.year", D.years[D.years.length - 1]);
      if (D.years.indexOf(year) < 0) year = D.years[D.years.length - 1];
      let bar = null, legend = null;

      /* one state in one year */
      const calc = (ab, y) => {
        const v = D.states[ab].y[y], t = v[2], m = ((v[0] - v[1]) / t) * 100, dn = D.meta[y].d[0], rn = D.meta[y].r[0];
        return { v, t, m, dw: v[0] > v[1], dn, rn, w: v[0] > v[1] ? dn : rn, wp: v[0] > v[1] ? "Democratic" : "Republican", wm: Math.abs(m) };
      };
      const lead = (c) => last(c.w) + " +" + c.wm.toFixed(1);
      const detail = (b, ll) => {
        const c = calc(b.ab, year), v = c.v, y = year, nat = D.meta[y], sp = SPLIT[b.ab] && SPLIT[b.ab][y];
        const side = (nm, party, votes) => [nm + " (" + party + ")", nf(votes) + " (" + pc((votes / c.t) * 100) + ")"];
        const dFirst = c.dw, a = dFirst ? [c.dn, "Democratic", v[0]] : [c.rn, "Republican", v[1]], z = dFirst ? [c.rn, "Republican", v[1]] : [c.dn, "Democratic", v[0]];
        const other = c.t - v[0] - v[1];
        const ev = v[3] + v[4];
        const evText = (dFirst ? last(c.dn) + " " + v[3] + ", " + last(c.rn) + " " + v[4] : last(c.rn) + " " + v[4] + ", " + last(c.dn) + " " + v[3]);
        const rows = [
          ["Winner", c.w + " (" + c.wp + ")"],
          side(a[0], a[1], a[2]), side(z[0], z[1], z[2]),
          ["Others", nf(other) + " (" + pc((other / c.t) * 100) + ")"],
          ["Margin", c.wp.charAt(0) + " +" + c.wm.toFixed(1) + " pts (" + nf(Math.abs(v[0] - v[1])) + " votes)"],
          ["Electoral votes", ev + (v[3] && v[4] ? ": " + evText : "")],
          ["Total votes", nf(c.t)],
        ];
        if (sp) rows.push(["Split vote", sp + " went to " + (c.dw ? last(c.rn) : last(c.dn)) + " (1 electoral vote)"]);
        if (v[5]) rows.push(["Electors", v[5] + " voted for someone else than the one they were pledged to"]);
        rows.push(["Source", "MIT Election Data and Science Lab"]);
        return { lngLat: ll, key: "us-elections:" + b.ab + y, title: b.n + ", " + y, sub: lead(c), rows, fly: false };
      };
      const national = () => {
        const y = year, n = D.meta[y], dw = n.ed > n.er, tot = n.pt;
        const row = (nm, party, e, p) => [nm + " (" + party + ")", e + " electoral, " + nf(p) + " (" + pc((p / tot) * 100) + ")"];
        const dn = n.d[0], rn = n.r[0];
        const rows = [["Winner", (dw ? dn : rn) + " (" + (dw ? "Democratic" : "Republican") + ")"]].concat(dw ? [row(dn, "Democratic", n.ed, n.pd), row(rn, "Republican", n.er, n.pr)] : [row(rn, "Republican", n.er, n.pr), row(dn, "Democratic", n.ed, n.pd)]);
        const oth = tot - n.pd - n.pr;
        rows.push(["Others", nf(oth) + " (" + pc((oth / tot) * 100) + ")"]);
        if (n.eo) rows.push(["Electors", n.eo + " voted for someone else than the one they were pledged to"]);
        rows.push(["Total votes", nf(tot)], ["Source", "MIT Election Data and Science Lab"]);
        return { lngLat: [-98, 39], key: "us-elections:US" + y, title: "United States, " + y, sub: last(dw ? dn : rn) + " " + (dw ? n.ed : n.er) + ", " + last(dw ? rn : dn) + " " + (dw ? n.er : n.ed), rows, fly: false };
      };
      const summary = () => { const n = D.meta[year]; return n.ed > n.er ? last(n.d[0]) + " " + n.ed + " · " + last(n.r[0]) + " " + n.er : last(n.r[0]) + " " + n.er + " · " + last(n.d[0]) + " " + n.ed; };

      /* draw the chosen year */
      const draw = () => {
        const feats = base.map((b) => { const c = calc(b.ab, year); return { type: "Feature", id: b.id, properties: { ab: b.ab, n: b.n, m: Math.round(c.m * 100) / 100 }, geometry: b.geometry }; });
        const pts = base.map((b) => { const c = calc(b.ab, year); return { type: "Feature", properties: { ab: b.ab, lab: b.n + "\n" + lead(c), r: -Math.abs(c.t) }, geometry: { type: "Point", coordinates: b.at } }; });
        map.getSource("us-elections").setData({ type: "FeatureCollection", features: feats });
        map.getSource("us-elections-pt").setData({ type: "FeatureCollection", features: pts });
        const items = base.map((b) => {
          const c = calc(b.ab, year), ev = c.v[3] + c.v[4];
          return { id: "us-elections:" + b.ab, lngLat: b.at, badge: b.ab, badgeColor: c.dw ? DEM : REP, badgeText: "#fff", title: b.n, sub: lead(c) + " · " + ev + " electoral votes", detail: () => detail(b, b.at), c, ev };
        });
        const n = D.meta[year], nw = n.ed > n.er;
        items.unshift({ id: "us-elections:US", lngLat: [-98, 39], badge: "US", badgeColor: nw ? DEM : REP, badgeText: "#fff", title: "United States", sub: summary(), detail: () => national(), nat: true });
        const sorter = (f) => (a, b) => (a.nat ? -1 : b.nat ? 1 : f(a, b));
        ctx.setItems(items, { noun: "states, DC and US", empty: "Nothing here", sorts: [
          ["Name", sorter((a, b) => a.title.localeCompare(b.title))],
          ["Margin", sorter((a, b) => a.c.wm - b.c.wm)],
          ["Votes", sorter((a, b) => b.c.t - a.c.t)],
          ["EV", sorter((a, b) => b.ev - a.ev)],
        ] });
        if (bar) bar.readout(summary(), "Electoral votes " + year);
      };

      /* hover and click */
      let hov = null;
      const move = (e) => { const f = map.queryRenderedFeatures(e.point, { layers: ["us-elections-fill"] })[0]; const id = f ? f.id : null; if (id === hov) return; if (hov !== null) map.setFeatureState({ source: "us-elections", id: hov }, { hover: false }); hov = id; if (id !== null) map.setFeatureState({ source: "us-elections", id }, { hover: true }); };
      const leave = () => { if (hov !== null) map.setFeatureState({ source: "us-elections", id: hov }, { hover: false }); hov = null; };
      map.on("mousemove", move); map.getCanvas().addEventListener("mouseleave", leave);
      s.un.push(() => { map.off("mousemove", move); map.getCanvas().removeEventListener("mouseleave", leave); leave(); });
      s.un.push(ctx.pointer("us-elections-fill", (e) => { const ab = e.features[0].properties.ab, b = base.find((x) => x.ab === ab); if (b) ctx.detail(detail(b, [e.lngLat.lng, e.lngLat.lat])); }));

      bar = ctx.filters([{ key: "year", label: "Election year", value: String(year), options: D.years.map((y) => [String(y), String(y)]), onChange: (v) => { year = +v; ctx.store.set("us-elections.year", String(year)); draw(); } }], { readout: true });
      s.bar = bar;
      legend = ctx.legend({ key: "us-elections", lo: "Republican +40", hi: "Democratic +40", grad: "linear-gradient(90deg," + RAMP.map((r, i) => r[1] + " " + Math.round((i / (RAMP.length - 1)) * 100) + "%").join(",") + ")" });
      s.legend = legend;
      draw();
    },
    off(ctx) {
      const s = ctx.state;
      baseNames(ctx.map, false);
      (s.un || []).forEach((f) => f()); s.un = [];
      if (s.bar) { s.bar.remove(); s.bar = null; }
      if (s.legend) { s.legend.remove(); s.legend = null; }
      show(ctx.map, false);
    },
  });
})();
