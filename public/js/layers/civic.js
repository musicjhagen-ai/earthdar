/* Civic maps of the United States: the congressional districts of the 119th Congress, ZIP codes, and area codes.
   Data (small static files in /data/static/, no live feed), built by pipeline/static/build-civic.mjs:
     congress-districts.json  US Census Bureau cartographic boundaries (public domain) + the sitting members from the congress-legislators dataset (CC0)
     zip-codes.json           US Census Bureau: ZCTA Gazetteer, ACS 5-year population, 2020 ZCTA relationship files (public domain); one dot per ZIP Code Tabulation Area
     area-codes.json          Wikidata (CC0): the places that list each area code; state from the nearest ZCTA
   Saved in the browser (ctx.store): congress.party. */
(function () {
  "use strict";
  const E = window.Earthdar;
  if (!E) return;
  const nf = (n) => Math.round(n).toLocaleString();
  const row = (k, v) => (v === undefined || v === null || v === "" ? null : [k, v]);
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const halo = { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 };
  const link = (href, text) => '<a href="' + href + '" target="_blank" rel="noopener">' + text + "</a>";
  const CENSUS = link("https://www.census.gov", "US Census Bureau") + " (public domain)";
  const STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "District of Columbia", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
    KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
    NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
    WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico", VI: "US Virgin Islands", GU: "Guam", AS: "American Samoa", MP: "Northern Mariana Islands" };

  /* ---------- pure functions (tested in tools/civic.test.mjs) ---------- */
  const PARTY = { D: ["Democratic", "#2f6fd0"], R: ["Republican", "#d6403a"], I: ["Independent", "#8a63d2"] }, VACANT = "#9aa0a6";
  const partyName = (p) => (PARTY[p] ? PARTY[p][0] : p ? p : "Vacant");
  const partyColor = (p) => (PARTY[p] ? PARTY[p][1] : VACANT);
  /** "CA-12", "AK-AL" (one seat for the state), "DC-Del" (a delegate) */
  const seatLabel = (s, d, al, dl) => s + "-" + (dl ? "Del" : al ? "AL" : d);
  const seatName = (s, d, al, dl) => (STATES[s] || s) + (dl ? " (delegate)" : al ? " (at large)" : " " + d);
  /** counts by party over district property objects: { D, R, I, V, total } */
  function partyCounts(props) {
    const c = { D: 0, R: 0, I: 0, V: 0, total: 0 };
    for (const p of props) { const k = PARTY[p.p] ? p.p : p.p ? "I" : "V"; c[k]++; c.total++; }
    return c;
  }
  /** one party filter value: "all" | "D" | "R" | "O" (independent or vacant) */
  const partyKeep = (v, p) => v === "all" || (v === "O" ? p !== "D" && p !== "R" : p === v);
  /** ZIP search: rows [zip, lat, lon, pop, cityIdx, countyIdx]; "902" -> ZIPs starting with it, "beverly hills" or "springfield, il" -> places, a county name -> its ZIPs. Best first, at most `max` */
  function zipSearch(Z, q, max) {
    q = String(q || "").trim().toLowerCase(); if (!q) return [];
    const out = [];
    if (/^\d{1,5}$/.test(q)) {
      for (const r of Z.rows) { if (r[0].startsWith(q)) { out.push(r); if (out.length >= max) break; } }
      return out;
    }
    let st = ""; const m = /^(.*?)[,\s]+([a-z]{2})$/.exec(q);
    let name = q;
    if (m && STATES[m[2].toUpperCase()]) { st = m[2].toUpperCase(); name = m[1]; }
    const scored = [];
    for (const r of Z.rows) {
      const co = Z.counties[r[5]]; if (st && co[1] !== st) continue;
      const city = r[4] >= 0 ? Z.cities[r[4]].toLowerCase() : "", cn = co[0].toLowerCase();
      const s = city === name ? 0 : city.startsWith(name) ? 1 : city.includes(name) ? 2 : cn.startsWith(name) ? 3 : 9;
      if (s < 9) scored.push([s, -r[3], r]);
    }
    scored.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
    return scored.slice(0, max).map((x) => x[2]);
  }
  /** area code search: "212" or "21" -> codes starting with it; a state name or abbreviation -> its codes; best (most places) first */
  function areaSearch(codes, q, max) {
    q = String(q || "").trim().toLowerCase(); if (!q) return codes.slice(0, max);
    if (/^\d{1,3}$/.test(q)) return codes.filter((a) => a.c.startsWith(q)).slice(0, max);
    const ab = q.length === 2 ? q.toUpperCase() : "";
    return codes.map((a) => [a, a.st.findIndex((s) => s === ab || (STATES[s] || "").toLowerCase().startsWith(q))]).filter((x) => x[1] >= 0)
      .sort((x, y) => x[1] - y[1] || y[0].n - x[0].n).slice(0, max).map((x) => x[0]);
  }
  const AC_COLORS = ["#e6194b", "#3cb44b", "#4363d8", "#f58231", "#911eb4", "#00a5a5", "#c9a400", "#f032e6", "#6b8e23", "#8c564b"];
  const acColor = (k) => AC_COLORS[((k % AC_COLORS.length) + AC_COLORS.length) % AC_COLORS.length];
  if (E.__test) E.__test.civic = { partyName, partyColor, seatLabel, seatName, partyCounts, partyKeep, zipSearch, areaSearch, acColor, STATES };

  /* a label point inside the biggest part of a shape */
  function labelPoint(g) {
    const ps = g.type === "Polygon" ? [g.coordinates] : g.coordinates; let best = null, ba = -1;
    for (const p of ps) { const r = p[0]; let a = 0, cx = 0, cy = 0; for (let i = 0; i < r.length - 1; i++) { const f = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; a += f; cx += (r[i][0] + r[i + 1][0]) * f; cy += (r[i][1] + r[i + 1][1]) * f; } if (Math.abs(a) > ba) { ba = Math.abs(a); best = a ? [cx / (3 * a), cy / (3 * a)] : r[0]; } }
    return { at: best, area: ba };
  }

  /* the find panel of a layer: a search box (and a state list), results as rows. spec = { title, placeholder, states: [abbr], run(q, st) -> [{ badge, color, text?, title, sub, go }] } */
  function finder(ctx, spec) {
    const E2 = ctx.esc, node = document.createElement("div");
    const box = "width:100%;box-sizing:border-box;padding:10px 12px;margin:0 0 6px;border:1px solid #000;border-radius:0;background:#fff;color:#000;font:inherit;";
    node.innerHTML = '<input type="search" aria-label="' + E2(spec.placeholder) + '" placeholder="' + E2(spec.placeholder) + '" autocomplete="off" style="' + box + '">' +
      (spec.states ? '<select aria-label="State" style="' + box + '"><option value="">All states</option>' + spec.states.map((s) => '<option value="' + s + '">' + E2(STATES[s] || s) + "</option>").join("") + "</select>" : "") + '<div class="rows"></div>';
    const inp = node.querySelector("input"), sel = node.querySelector("select"), out = node.querySelector(".rows");
    let hits = [];
    const run = () => {
      hits = spec.run(inp.value, sel ? sel.value : "");
      out.innerHTML = hits.map((h, i) => '<button type="button" class="row" data-i="' + i + '"><i class="badge" style="background:' + h.color + ";color:" + (h.text || "#000") + '">' + E2(h.badge) + '</i><span class="t">' + E2(h.title) + '</span><span class="s">' + E2(h.sub || "") + "</span></button>").join("") || '<p class="sub empty">Nothing here</p>';
    };
    inp.oninput = run; if (sel) sel.onchange = run;
    out.onclick = (e) => { const b = e.target.closest(".row"); if (!b) return; const h = hits[+b.dataset.i]; if (h) h.go(() => finder(ctx, spec)); };
    run();
    ctx.panel.open({ title: spec.title, node, list: true });
    if (!("ontouchstart" in window)) setTimeout(() => inp.focus(), 50);
  }

  /* ================= congressional districts ================= */
  const CD = "congress-districts", CDIDS = [CD + "-fill", CD + "-line", CD + "-label"];
  E.register({
    id: "congress-districts", cat: "earth", label: "Congress Districts", title: "Congressional District Map", kind: "overlay", help: "The 119th Congress by district, colored by party: click a district for its member",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E2 = ctx.esc;
      s.un = [];
      const d = await ctx.getJSON("/data/static/congress-districts.json");
      if (!ctx.isOn()) return;
      const feats = d.features.map((f, i) => { const lp = labelPoint(f.geometry); return { i, p: f.properties, g: f.geometry, at: lp.at, area: lp.area }; });
      if (!map.getSource(CD)) {
        map.addSource(CD, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Districts: " + CENSUS + ", members: " + link("https://github.com/unitedstates/congress-legislators", "congress-legislators") + " (CC0)" });
        map.addSource(CD + "-pt", { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "" });
        const col = ["match", ["get", "p"], "D", PARTY.D[1], "R", PARTY.R[1], "I", PARTY.I[1], VACANT];
        map.addLayer({ id: CD + "-fill", type: "fill", source: CD, paint: { "fill-color": col, "fill-opacity": ["case", ["boolean", ["feature-state", "hover"], false], 0.85, 0.62] } }, ctx.firstSymbol());
        map.addLayer({ id: CD + "-line", type: "line", source: CD, paint: { "line-color": "#fff", "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.4, 8, 1.4], "line-opacity": 0.9 } }, ctx.firstSymbol());
        map.addLayer({ id: CD + "-label", type: "symbol", source: CD + "-pt", minzoom: 4.6, layout: { "text-field": ["get", "lab"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 4.6, 10, 9, 14], "symbol-sort-key": ["-", 0, ["get", "a"]], "text-optional": true }, paint: halo });
      }
      show(map, CDIDS, true);
      let party = ctx.store.get("congress.party", "all"); if (!["all", "D", "R", "O"].includes(party)) party = "all";
      const detailOf = (f, ll) => {
        const p = f.p, sen = d.senate[p.s] || [];
        const det = {
          lngLat: ll || f.at, key: CD + ":" + f.i, title: p.m || "Vacant", sub: partyName(p.p) + " · " + seatLabel(p.s, p.d, p.al, p.dl), fly: false,
          rows: [row("District", seatName(p.s, p.d, p.al, p.dl)), row("Member", p.m || "Vacant"), row("Party", p.m ? partyName(p.p) : ""), row("Senators", sen.map((x) => x[0] + " (" + x[1] + ")").join(", ")), row("Congress", "119th")].filter(Boolean),
        };
        if (p.u) det.link = { href: p.u, label: "Official website" };
        return det;
      };
      function draw() {
        const list = feats.filter((f) => partyKeep(party, f.p.p));
        map.getSource(CD).setData({ type: "FeatureCollection", features: list.map((f) => ({ type: "Feature", id: f.i, properties: { p: f.p.p || "V" }, geometry: f.g })) });
        map.getSource(CD + "-pt").setData({ type: "FeatureCollection", features: list.map((f) => ({ type: "Feature", properties: { lab: seatLabel(f.p.s, f.p.d, f.p.al, f.p.dl), a: f.area }, geometry: { type: "Point", coordinates: f.at } })) });
        ctx.setItems(list.map((f) => ({ id: CD + ":" + f.i, lngLat: f.at, badge: seatLabel(f.p.s, f.p.d, f.p.al, f.p.dl), badgeColor: partyColor(f.p.p), badgeText: "#fff", title: f.p.m || "Vacant", sub: partyName(f.p.p) + " · " + seatName(f.p.s, f.p.d, f.p.al, f.p.dl), detail: () => detailOf(f), f })),
          { noun: "districts", empty: "Nothing here", sorts: [["District", (a, b) => a.f.p.s.localeCompare(b.f.p.s) || a.f.p.d - b.f.p.d], ["Member", (a, b) => (a.f.p.m || "~").localeCompare(b.f.p.m || "~")], ["State", (a, b) => (STATES[a.f.p.s] || a.f.p.s).localeCompare(STATES[b.f.p.s] || b.f.p.s) || a.f.p.d - b.f.p.d]] });
      }
      const c = partyCounts(feats.map((f) => f.p));
      s.bar = ctx.filters([{ key: "party", label: "Party", value: party, options: [["all", "All"], ["R", "Republican", { color: PARTY.R[1] }], ["D", "Democratic", { color: PARTY.D[1] }], ["O", "Other", { color: PARTY.I[1] }]], onChange: (v) => { party = v; ctx.store.set("congress.party", v); draw(); } },
        { key: "find", label: "Find a state or member", value: "", options: [["find", "Find"]], onChange: () => { find(); s.bar.set("find", ""); } }], { readout: true });
      s.bar.readout("<b>" + c.R + "</b>&nbsp;R&nbsp;·&nbsp;<b>" + c.D + "</b>&nbsp;D&nbsp;·&nbsp;<b>" + c.I + "</b>&nbsp;I&nbsp;·&nbsp;<b>" + c.V + "</b>&nbsp;vacant", "Grey districts have no sitting member (vacant seat)");
      function find() {
        finder(ctx, { title: "Find a district", placeholder: "Member, state or district", states: Object.keys(d.senate).filter((x) => feats.some((f) => f.p.s === x)).sort((a, b) => STATES[a].localeCompare(STATES[b])),
          run: (q, st) => {
            const lo = q.trim().toLowerCase();
            return feats.filter((f) => (!st || f.p.s === st) && (!lo || (f.p.m || "vacant").toLowerCase().includes(lo) || seatLabel(f.p.s, f.p.d, f.p.al, f.p.dl).toLowerCase() === lo || (STATES[f.p.s] || "").toLowerCase().startsWith(lo)))
              .slice(0, 60).map((f) => ({ badge: seatLabel(f.p.s, f.p.d, f.p.al, f.p.dl), color: partyColor(f.p.p), text: "#fff", title: f.p.m || "Vacant", sub: partyName(f.p.p), go: (back) => { map.flyTo({ center: f.at, zoom: Math.max(map.getZoom(), 5.5) }); ctx.detail(Object.assign(detailOf(f), { onBack: back })); } }));
          } });
      }
      let hov = null;
      const move = (e) => { const f = map.queryRenderedFeatures(e.point, { layers: [CD + "-fill"] })[0]; const id = f ? f.id : null; if (id === hov) return; if (hov !== null) map.setFeatureState({ source: CD, id: hov }, { hover: false }); hov = id; if (id !== null) map.setFeatureState({ source: CD, id }, { hover: true }); };
      const leave = () => { if (hov !== null) map.setFeatureState({ source: CD, id: hov }, { hover: false }); hov = null; };
      map.on("mousemove", move); map.getCanvas().addEventListener("mouseleave", leave);
      s.un.push(() => { map.off("mousemove", move); map.getCanvas().removeEventListener("mouseleave", leave); leave(); });
      s.un.push(ctx.pointer(CD + "-fill", (e) => { const f = feats[e.features[0].id]; if (f) ctx.detail(detailOf(f, [e.lngLat.lng, e.lngLat.lat])); }));
      draw();
    },
    off(ctx) {
      const s = ctx.state;
      (s.un || []).forEach((f) => f()); s.un = [];
      if (s.bar) { s.bar.remove(); s.bar = null; }
      show(ctx.map, CDIDS, false);
    },
  });

  /* ================= ZIP codes ================= */
  const ZP = "zip-codes", ZIDS = [ZP + "-cl", ZP + "-clc", ZP + "-pt", ZP + "-name"], ZC = "#0b7285";
  E.register({
    id: "zip-codes", cat: "earth", label: "ZIP Codes", title: "ZIP Code Map", kind: "points", help: "Find a ZIP code: its place, county and population, one dot for each ZIP area",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.un = [];
      if (!map.getSource(ZP)) {
        map.addSource(ZP, { type: "geojson", data: { type: "FeatureCollection", features: [] }, cluster: true, clusterRadius: 46, clusterMaxZoom: 6.5, attribution: "ZIP areas: " + CENSUS });
        // at the national and state views the ZIP areas are grouped into counted circles (click one to zoom in); single dots appear as you zoom in
        map.addLayer({ id: ZP + "-cl", type: "circle", source: ZP, filter: ["has", "point_count"], paint: { "circle-color": ZC, "circle-opacity": 0.8, "circle-stroke-color": "#fff", "circle-stroke-width": 1,
          "circle-radius": ["step", ["get", "point_count"], 9, 20, 12, 100, 16, 500, 21, 2000, 27] } });
        map.addLayer({ id: ZP + "-clc", type: "symbol", source: ZP, filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-allow-overlap": true }, paint: { "text-color": "#fff" } });
        map.addLayer({ id: ZP + "-pt", type: "circle", source: ZP, filter: ["!", ["has", "point_count"]], paint: { "circle-color": ZC, "circle-opacity": 0.85, "circle-stroke-color": "#fff", "circle-stroke-width": 0.6,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 2.4, 7, 3.2, 10, 6, 13, 9] } });
        map.addLayer({ id: ZP + "-name", type: "symbol", source: ZP, minzoom: 8.5, layout: { "text-field": ["get", "z"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 8.5, 10, 12, 13], "text-offset": [0, 0.9], "text-anchor": "top", "text-optional": true }, paint: halo });
      }
      show(map, ZIDS, true);
      const Z = await ctx.getJSON("/data/static/zip-codes.json");
      if (!ctx.isOn()) return;
      const rows = Z.rows, byZip = new Map(rows.map((r, i) => [r[0], i]));
      const place = (r) => (r[4] >= 0 ? Z.cities[r[4]] : "") + (r[4] >= 0 ? ", " : "") + Z.counties[r[5]][1];
      const detailOf = (r, ll) => {
        const co = Z.counties[r[5]], st = co[1], at = [r[2], r[1]];
        return { lngLat: ll || at, key: ZP + ":" + r[0], title: "ZIP " + r[0], sub: place(r), fly: false,
          rows: [row("Place", r[4] >= 0 ? Z.cities[r[4]] + ", " + st : ""), row("County", co[0]), row("State", STATES[st] || st), row("Population", r[3] ? nf(r[3]) : ""), row("Center", r[1].toFixed(3) + ", " + r[2].toFixed(3)), row("Source", "Census ZCTA")].filter(Boolean) };
      };
      const go = (r, back) => { map.flyTo({ center: [r[2], r[1]], zoom: Math.max(map.getZoom(), 10.5) }); ctx.detail(Object.assign(detailOf(r), { onBack: back })); };
      let zst = "";
      const zdraw = () => map.getSource(ZP).setData({ type: "FeatureCollection", features: rows.map((r, i) => (zst && Z.counties[r[5]][1] !== zst ? null : { type: "Feature", geometry: { type: "Point", coordinates: [r[2], r[1]] }, properties: { i, z: r[0] } })).filter(Boolean) });
      zdraw();
      function find() {
        finder(ctx, { title: "Find a ZIP code", placeholder: "ZIP code or city", states: [...new Set(Z.counties.map((c) => c[1]))].filter((x) => STATES[x]).sort((a, b) => STATES[a].localeCompare(STATES[b])),
          run: (q, st) => (st && !q.trim() ? rows.filter((r) => Z.counties[r[5]][1] === st).sort((a, b) => b[3] - a[3]).slice(0, 60) : zipSearch(Z, q, st ? 600 : 60).filter((r) => !st || Z.counties[r[5]][1] === st).slice(0, 60)).map((r) => ({ badge: r[0], color: "#c5f6fa", title: place(r), sub: Z.counties[r[5]][0] + (r[3] ? " · " + nf(r[3]) : ""), go: (back) => go(r, back) })) });
      }
      s.bar = ctx.filters([{ key: "find", label: "Find a ZIP code", value: "", options: [["find", "Find"]], onChange: () => { find(); s.bar.set("find", ""); } }], { readout: true });
      s.bar.readout("<b>" + nf(rows.length) + "</b>&nbsp;ZIP areas");
      s.un.push(ctx.pointer(ZP + "-cl", (e) => { map.easeTo({ center: e.features[0].geometry.coordinates, zoom: Math.min(map.getZoom() + 2.2, 9) }); }));
      s.un.push(ctx.pointer(ZP + "-pt", (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(detailOf(r, e.features[0].geometry.coordinates)); }));
      const q = new URLSearchParams(location.search).get("zip");
      if (q && byZip.has(q)) go(rows[byZip.get(q)], null);
    },
    off(ctx) {
      const s = ctx.state;
      (s.un || []).forEach((f) => f()); s.un = [];
      if (s.bar) { s.bar.remove(); s.bar = null; }
      show(ctx.map, ZIDS, false);
    },
  });

  /* ================= area codes ================= */
  const AC = "area-codes", AIDS = [AC + "-pt", AC + "-name"];
  E.register({
    id: "area-codes", cat: "earth", label: "Area Codes", title: "Area Code Map", kind: "points", help: "US area codes: dots colored by code, find a code or a state, click a code for its states",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.un = [];
      if (!map.getSource(AC)) {
        map.addSource(AC, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Area codes: " + link("https://www.wikidata.org", "Wikidata") + " (CC0), " + CENSUS });
        map.addSource(AC + "-ctr", { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "" });
        map.addLayer({ id: AC + "-pt", type: "circle", source: AC, paint: { "circle-color": ["get", "col"], "circle-opacity": 0.78, "circle-stroke-color": "#fff", "circle-stroke-width": 0.5,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 1.8, 5, 3.2, 8, 6, 11, 9] } });
        map.addLayer({ id: AC + "-name", type: "symbol", source: AC + "-ctr", layout: { "text-field": ["get", "c"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 3, 11, 8, 16], "symbol-sort-key": ["-", 0, ["get", "n"]], "text-optional": true, "text-padding": 2 }, paint: halo });
      }
      show(map, AIDS, true);
      const D = await ctx.getJSON("/data/static/area-codes.json");
      if (!ctx.isOn()) return;
      const codes = D.codes, stateList = [...new Set(codes.flatMap((a) => a.st))].filter((x) => STATES[x]).sort((a, b) => STATES[a].localeCompare(STATES[b]));
      const stText = (a) => a.st.map((x) => STATES[x] || x).join(", ");
      const dots = [];
      codes.forEach((a) => { const col = acColor(a.k); a.pts.forEach((p) => dots.push({ type: "Feature", geometry: { type: "Point", coordinates: p }, properties: { c: a.c, col } })); });
      map.getSource(AC).setData({ type: "FeatureCollection", features: dots });
      map.getSource(AC + "-ctr").setData({ type: "FeatureCollection", features: codes.map((a) => ({ type: "Feature", geometry: { type: "Point", coordinates: a.ll }, properties: { c: a.c, n: a.n } })) });
      const pick = (c) => { map.setPaintProperty(AC + "-pt", "circle-opacity", c ? ["case", ["==", ["get", "c"], c], 0.95, 0.1] : 0.78); };
      const detailOf = (a, ll) => ({ lngLat: ll || a.ll, key: AC + ":" + a.c, title: "Area code " + a.c, sub: stText(a), fly: false, onClose: () => pick(null),
        rows: [row("Area code", a.c), row(a.st.length > 1 ? "States" : "State", stText(a)), row("Places listed", nf(a.n)), row("Source", "Wikidata")].filter(Boolean) });
      const go = (a, back) => { pick(a.c); const x = a.pts.map((p) => p[0]), y = a.pts.map((p) => p[1]); map.fitBounds([[Math.min(...x), Math.min(...y)], [Math.max(...x), Math.max(...y)]], { padding: 60, maxZoom: 8 }); ctx.detail(Object.assign(detailOf(a), { onBack: back, onClose: () => pick(null) })); };
      function find() {
        finder(ctx, { title: "Find an area code", placeholder: "Area code or state", states: stateList,
          run: (q, st) => (st && !q.trim() ? codes.filter((a) => a.st.includes(st)) : areaSearch(codes, q, 400).filter((a) => !st || a.st.includes(st))).slice(0, 60)
            .map((a) => ({ badge: a.c, color: acColor(a.k), text: "#fff", title: stText(a), sub: nf(a.n) + " places", go: (back) => go(a, back) })) });
      }
      s.bar = ctx.filters([{ key: "find", label: "Find an area code", value: "", options: [["find", "Find"]], onChange: () => { find(); s.bar.set("find", ""); } }], { readout: true });
      s.bar.readout("<b>" + nf(codes.length) + "</b>&nbsp;area codes");
      ctx.setItems(codes.map((a) => ({ id: AC + ":" + a.c, lngLat: a.ll, badge: a.c, badgeColor: acColor(a.k), badgeText: "#fff", title: stText(a), sub: nf(a.n) + " places", detail: () => { pick(a.c); return detailOf(a); }, a })),
        { noun: "area codes", empty: "Nothing here", sorts: [["Code", (a, b) => a.a.c.localeCompare(b.a.c)], ["State", (a, b) => stText(a.a).localeCompare(stText(b.a)) || a.a.c.localeCompare(b.a.c)], ["Places", (a, b) => b.a.n - a.a.n]] });
      const onClick = (e) => { const c = e.features[0].properties.c, a = codes.find((x) => x.c === c); if (a) { pick(a.c); ctx.detail(detailOf(a, [e.lngLat.lng, e.lngLat.lat])); } };
      s.un.push(ctx.pointer(AC + "-pt", onClick), ctx.pointer(AC + "-name", onClick), () => pick(null));
    },
    off(ctx) {
      const s = ctx.state;
      (s.un || []).forEach((f) => f()); s.un = [];
      if (s.bar) { s.bar.remove(); s.bar = null; }
      show(ctx.map, AIDS, false);
    },
  });
})();
