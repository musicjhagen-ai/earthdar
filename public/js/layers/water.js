/* Tap Water and PFAS (US): the community water systems of the United States, one dot each (a service area polygon when zoomed in), colored by what EPA's records say.
     tap-water   health-based violations reported for the system in the last 5 years (EPA SDWIS: a limit exceeded, a treatment technique not met, a disinfectant level exceeded)
     pfas        the system's PFAS test results (EPA UCMR 5, samples 2023 to 2025): PFOA or PFOS at or above EPA's 4.0 ppt limit are the red ones
   Data: /data/water/ (R2, rebuilt quarterly by pipeline/water/build-water.mjs): manifest.json, points.json (every system with a service area) and cells/<x_y>.json (the polygons of one 3 degree cell,
   loaded for the cells on screen). All US federal data, public domain. Wording rule: the map never says "safe" or "unsafe"; it states the record.
   Dot row of points.json: [lon, lat, id, name, population, violations, last violation year, pfas class, highest PFOA or PFOS in ppt].
   pfas class: 0 no UCMR 5 result, 1 nothing found, 2 something found below the limits, 3 PFOA or PFOS at or above 4.0 ppt, 4 only PFHxS, PFNA or GenX above 10 ppt (EPA proposed to withdraw those limits). */
(function () {
  "use strict";
  const fc = (features) => ({ type: "FeatureCollection", features });
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const debounce = (f, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(f, ms); }; };
  const num = (n) => Math.round(n).toLocaleString("en-US");
  const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const asOf = (iso) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso || ""); return m ? MON[+m[2] - 1] + " " + +m[3] + ", " + m[1] : ""; };
  const sinceOf = (iso) => { const m = /^(\d{4})-(\d\d)/.exec(iso || ""); return m ? MON[+m[2] - 1] + " " + m[1] : "5 years ago"; };
  // dot size by people served; the small systems (most of the 43,000) appear only as you zoom in, so that the country is not one blur of dots
  const POP_R = ["step", ["get", "p"], 0, 20000, 2, 200000, 4, 1000000, 7], POP_R6 = ["step", ["get", "p"], 0, 3300, 2, 20000, 3, 200000, 5, 1000000, 8], POP_R9 = ["step", ["get", "p"], 5, 10000, 7, 100000, 10, 1000000, 14];
  const TAP = [["#7da7c4", "None on file"], ["#f2c230", "1 to 2"], ["#f76707", "3 to 5"], ["#d6336c", "6 or more"]];
  const PFC = [["#b8c4cc", "No result"], ["#74c0fc", "None found"], ["#f2c230", "Found, below limits"], ["#d6336c", "PFOA/PFOS at or above 4 ppt"], ["#9c36b5", "Other PFAS above 10 ppt"]];
  const bands = (cols) => "linear-gradient(90deg," + cols.map((c, i) => c + " " + (i * 100 / cols.length) + "% " + ((i + 1) * 100 / cols.length) + "%").join(",") + ")";
  const COLOR = {
    "tap-water": ["step", ["get", "v"], TAP[0][0], 1, TAP[1][0], 3, TAP[2][0], 6, TAP[3][0]],
    pfas: ["match", ["get", "k"], 1, PFC[1][0], 2, PFC[2][0], 3, PFC[3][0], 4, PFC[4][0], PFC[0][0]],
  };
  const echo = (id) => "https://echo.epa.gov/detailed-facility-report?fid=" + encodeURIComponent(id) + "&sys=SDW";
  const pfasText = (k, m) => [
    "No UCMR 5 PFAS result for this system",
    "No PFAS found at or above the testing minimum",
    "PFAS found, all below EPA's limits" + (m ? " (PFOA or PFOS up to " + m + " ppt)" : ""),
    "PFOA or PFOS at or above EPA's 4.0 ppt limit in a 2023 to 2025 test (highest " + m + " ppt)",
    "PFHxS, PFNA or GenX above the 2024 limit of 10 ppt (EPA proposed to withdraw it)",
  ][k] || "";

  let manifest = null, pointsP = null;
  const loadPoints = (ctx) => (pointsP = pointsP || ctx.getJSON("/data/water/points.json"));

  function make({ id, cat, label, title, kind, mode }) {
    const S = id, DOT = "wt-dot-" + id, FILL = "wt-fill-" + id, LINE = "wt-line-" + id;
    Earthdar.register({
      id, cat, label, title, kind, help: mode === "tap" ? "US water systems and their health-based violations of the last 5 years (EPA)" : "PFAS test results of US water systems, EPA UCMR 5",
      async on(ctx) {
        const map = ctx.map, s = ctx.state;
        if (!map.getSource(S)) {
          map.addSource(S, { type: "geojson", data: fc([]) });
          map.addSource(S + "-poly", { type: "geojson", data: fc([]) });
          map.addLayer({ id: FILL, type: "fill", source: S + "-poly", minzoom: 7, paint: { "fill-color": COLOR[id], "fill-opacity": ["interpolate", ["linear"], ["zoom"], 7, 0.35, 10, 0.5] } }, ctx.firstSymbol());
          map.addLayer({ id: LINE, type: "line", source: S + "-poly", minzoom: 7, paint: { "line-color": "#000", "line-width": 0.6, "line-opacity": 0.6 } }, ctx.firstSymbol());
          map.addLayer({ id: DOT, type: "circle", source: S, paint: { "circle-color": COLOR[id], "circle-stroke-color": "#000", "circle-stroke-width": 0.6,
            "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, POP_R, 6, POP_R6, 9, POP_R9], "circle-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0.95, 10.5, 0], "circle-stroke-opacity": ["interpolate", ["linear"], ["zoom"], 8, 0.9, 10.5, 0] } });
        }
        show(map, [FILL, LINE, DOT], true);
        const cols = mode === "tap" ? TAP : PFC;
        s.legend = ctx.legend({ key: S, lo: mode === "tap" ? "No violations" : "No result", hi: mode === "tap" ? "6 or more" : "Above 4 ppt", grad: bands((mode === "tap" ? cols : [PFC[0], PFC[1], PFC[2], PFC[4], PFC[3]]).map((c) => c[0])) });   // PFAS: red (PFOA/PFOS at or above 4 ppt) ends the bar, next to its label
        s.mode = "all";
        s.bar = ctx.filters([mode === "tap"
          ? { key: "f", label: "Which water systems", value: "all", options: [["all", "All"], ["viol", "Violations", { color: TAP[2][0] }]], onChange: (v) => { s.mode = v; apply(); } }
          : { key: "f", label: "Which water systems", value: "all", options: [["all", "All"], ["over", "4 ppt or more", { color: PFC[3][0] }], ["found", "PFAS found", { color: PFC[2][0] }]], onChange: (v) => { s.mode = v; apply(); } }], { readout: true });
        s.bar.readout("--");
        let man, pts;
        try { [man, pts] = await Promise.all([manifest ? manifest : ctx.getJSON("/data/water/manifest.json"), loadPoints(ctx)]); } catch (e) { pointsP = null; if (ctx.isOn()) { s.bar.readout("Not published yet"); ctx.setItems([], { noun: "systems", empty: "Water data is not published yet" }); } return; }
        manifest = man;
        if (!ctx.isOn()) return;
        const keep = (r) => (mode === "tap" ? (s.mode === "viol" ? r[5] > 0 : true) : s.mode === "over" ? r[7] === 3 : s.mode === "found" ? r[7] >= 2 : true);
        const feat = (r) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r[0], r[1]] }, properties: { i: r[2], n: r[3], p: r[4], v: r[5], y: r[6], k: r[7], m: r[8] } });
        const filt = () => (mode === "tap" ? (s.mode === "viol" ? [">", ["get", "v"], 0] : null) : s.mode === "over" ? ["==", ["get", "k"], 3] : s.mode === "found" ? [">=", ["get", "k"], 2] : null);
        function apply() {
          map.getSource(S).setData(fc(pts.filter(keep).map(feat)));
          const f = filt(); [DOT, FILL, LINE].forEach((l) => map.setFilter(l, f));
          update();
        }
        const label = (r) => ({ id: r[2], n: r[3], pop: r[4], v: r[5], y: r[6], k: r[7], m: r[8] });
        function detailOf(p, lngLat) {
          const since = sinceOf(man.since), base = [["People served", num(p.p || p.pop)]];
          const vtxt = p.v ? p.v + " health-based violation" + (p.v === 1 ? "" : "s") + " since " + since + (p.y ? ", the latest in " + p.y : "") : "No health-based violations reported since " + since;
          const rows = mode === "tap" ? base.concat([["Health-based violations", vtxt], ["PFAS tests", pfasText(p.k, p.m)]]) : base.concat([["PFAS tests", pfasText(p.k, p.m)], ["Health-based violations", vtxt]]);
          rows.push(["Water system ID", p.i || p.id], ["Data from EPA", "Updated " + asOf(man.sdwisAsOf) + "; PFAS tests 2023 to 2025"]);
          return { lngLat, key: "wt:" + (p.i || p.id), title: p.n, sub: "Community water system", rows,
            body: '<p style="margin:10px 0 0"><a href="https://www.epa.gov/ccr" target="_blank" rel="noopener">Find the utility\'s Consumer Confidence Report (EPA)</a></p><p class="m" style="margin:8px 0 0">The map shows EPA records, not a rating. The service area on the map is approximate.</p>',
            link: { href: echo(p.i || p.id), label: "EPA record" } };
        }
        function update() {
          if (!ctx.isOn()) return;
          if (map.getZoom() < 5) { s.bar.readout("<b>" + num(pts.filter(keep).length) + "</b>&nbsp;systems"); ctx.setItems([], { noun: "systems", empty: "Zoom in to a region to list water systems" }); return; }
          const b = map.getBounds(), items = [];
          for (const r of pts) {
            if (r[0] < b.getWest() || r[0] > b.getEast() || r[1] < b.getSouth() || r[1] > b.getNorth()) continue;
            if (mode === "tap" ? r[5] < 1 : r[7] < 2) continue;
            if (!keep(r)) continue;
            const x = label(r);
            items.push({ id: "wt:" + S + ":" + x.id, lngLat: [r[0], r[1]], pop: x.pop, hi: mode === "tap" ? x.v : x.m,
              badge: mode === "tap" ? String(x.v) : x.k === 3 ? String(Math.round(x.m)) : x.k === 4 ? ">10" : "<4", badgeColor: mode === "tap" ? (x.v >= 6 ? TAP[3][0] : x.v >= 3 ? TAP[2][0] : TAP[1][0]) : PFC[x.k][0],
              title: x.n, sub: num(x.pop) + " people" + (mode === "tap" ? " · latest " + x.y : x.k >= 3 ? " · " + x.m + " ppt" : ""),
              detail: () => detailOf({ i: x.id, n: x.n, p: x.pop, v: x.v, y: x.y, k: x.k, m: x.m }, [r[0], r[1]]) });
          }
          items.sort((a, b) => b.pop - a.pop); const shown = items.slice(0, 300);
          s.bar.readout("<b>" + num(items.length) + "</b>&nbsp;" + (mode === "tap" ? "with violations" : "with PFAS found") + " in view");
          ctx.setItems(shown, { noun: items.length === 1 ? "system" : "systems", empty: mode === "tap" ? "No health-based violations on file in view" : "No PFAS found in view", sorts: [["Most people", (a, b) => b.pop - a.pop], [mode === "tap" ? "Most violations" : "Highest ppt", (a, b) => b.hi - a.hi]] });
        }
        // the service area polygons of the 3 degree cells on screen (and one cell around), loaded once each
        const have = {}, feats = {}, cells = new Set(man.cells);
        async function loadCells() {
          if (map.getZoom() < 7) return;
          const b = map.getBounds(), C = man.cell, x0 = Math.floor((b.getWest() + 180) / C) - 1, x1 = Math.floor((b.getEast() + 180) / C) + 1, y0 = Math.floor((b.getSouth() + 90) / C) - 1, y1 = Math.floor((b.getNorth() + 90) / C) + 1;
          const todo = [];
          for (let x = x0; x <= x1 && todo.length < 30; x++) for (let y = y0; y <= y1; y++) { const k = x + "_" + y; if (cells.has(k) && !have[k]) todo.push(k); }
          if (!todo.length) return;
          todo.forEach((k) => { have[k] = true; });
          try {
            await Promise.all(todo.map(async (k) => { feats[k] = (await ctx.getJSON("/data/water/cells/" + k + ".json")).features; }));
          } catch (e) { todo.forEach((k) => { delete have[k]; }); ctx.notice("Some service areas are unavailable"); return; }
          if (!ctx.isOn()) return;
          map.getSource(S + "-poly").setData(fc(Object.values(feats).flat()));
        }
        s.moved = debounce(() => { update(); loadCells(); }, 350);
        map.on("moveend", s.moved);
        apply(); loadCells();
        const open = (e) => {
          const p = e.features[0].properties;
          ctx.detail(detailOf({ i: p.i, n: p.n, p: p.p, v: p.v, y: p.y, k: p.k, m: p.m }, [e.lngLat.lng, e.lngLat.lat]));
        };
        s.un = [ctx.pointer(DOT, open), ctx.pointer(FILL, open)];
      },
      off(ctx) {
        const s = ctx.state; if (s.moved) ctx.map.off("moveend", s.moved);
        (s.un || []).forEach((u) => u()); if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove();
        show(ctx.map, [FILL, LINE, DOT], false);
      },
    });
  }
  make({ id: "tap-water", cat: "hazards", label: "Tap Water", title: "Tap Water: Health-Based Violations by Water System (US)", kind: "points", mode: "tap" });
  make({ id: "pfas", cat: "hazards", label: "PFAS", title: "PFAS in Tap Water: EPA Test Results (US)", kind: "points", mode: "pfas" });
})();
