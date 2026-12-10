/* Places: US National Parks (the 63 parks, or every unit of the National Park System), a checklist of the 63 parks you have visited, and the airports of the world with scheduled service.
   Data (small static files in /data/static/, no live feed):
     parks.json          National Park Service land-resources service (US government, public domain), built by pipeline/static/build-parks.mjs
     airports-world.json OurAirports (public domain), built by pipeline/static/build-airports-world.mjs
   Saved in the browser (ctx.store): parks.visited (JSON list of unit codes), parks.scope, parks.show, airports-world.size / .cont / .country. */
(function () {
  "use strict";
  const E = window.Earthdar;
  if (!E) return;
  const NPS = '<a href="https://www.nps.gov" target="_blank" rel="noopener">National Park Service</a> (public domain)';
  const OA = '<a href="https://ourairports.com" target="_blank" rel="noopener">OurAirports</a> (public domain)';
  const nf = (n) => Math.round(n).toLocaleString();
  const row = (k, v) => (v === undefined || v === null || v === "" ? null : [k, v]);
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const halo = { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 };

  /* ---------- national parks ---------- */
  const STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
    KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
    NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
    WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", DC: "Washington, DC", PR: "Puerto Rico", VI: "US Virgin Islands", AS: "American Samoa", GU: "Guam", MP: "Northern Mariana Islands" };
  const GREEN = "#2f9e44", ORANGE = "#e8890c", GRAY = "#adb5bd";
  const stateNames = (st) => String(st || "").split("-").filter(Boolean).map((c) => STATES[c] || c).join(", ");
  const shortName = (n) => n.replace(/ National Park( and Preserve)?$/, "");

  async function parksOn(ctx, o) {
    const map = ctx.map, s = ctx.state, P = o.id, chk = o.checklist;
    if (!map.getSource(P)) {
      map.addSource(P, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Parks: " + NPS });
      const color = chk ? ["case", ["==", ["get", "v"], 1], GREEN, GRAY] : ["case", ["==", ["get", "park"], 1], GREEN, ORANGE];
      map.addLayer({ id: P + "-pt", type: "circle", source: P, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, ["case", ["==", ["get", "park"], 1], 4.5, 3], 6, ["case", ["==", ["get", "park"], 1], 8, 5], 10, ["case", ["==", ["get", "park"], 1], 11, 8]],
        "circle-color": color, "circle-stroke-color": "#000", "circle-stroke-width": ["case", ["==", ["get", "park"], 1], 1.4, 0.8], "circle-opacity": 0.95 } });
      map.addLayer({ id: P + "-name", type: "symbol", source: P, minzoom: 3.8, filter: ["==", ["get", "park"], 1],
        layout: { "text-field": ["get", "lab"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 4, 10, 8, 13], "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true, "text-max-width": 8 }, paint: halo });
      map.addLayer({ id: P + "-name2", type: "symbol", source: P, minzoom: 6.5, filter: ["==", ["get", "park"], 0],
        layout: { "text-field": ["get", "lab"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 0.9], "text-anchor": "top", "text-optional": true, "text-max-width": 8 }, paint: halo });
    }
    const ids = [P + "-pt", P + "-name", P + "-name2"];
    show(map, ids, true);
    s.un = [];
    const d = await ctx.getJSON("/data/static/parks.json");
    if (!ctx.isOn()) return;
    const rows = d.rows.map((r, i) => ({ i, code: r[0], name: r[1], type: r[2], st: r[3], ll: [r[4], r[5]], park: r[7] }));
    const NP = rows.filter((r) => r.park).length;
    let vis = new Set();
    if (chk) { try { vis = new Set(JSON.parse(ctx.store.get("parks.visited", "[]"))); } catch (e) { vis = new Set(); } }
    let mode = chk ? ctx.store.get("parks.show", "all") : ctx.store.get("parks.scope", "parks");
    if (chk ? !["all", "visited", "todo"].includes(mode) : !["parks", "all"].includes(mode)) mode = chk ? "all" : "parks";
    const nVis = () => rows.filter((r) => r.park && vis.has(r.code)).length;
    let bar = null;

    const detailOf = (r, ll) => {
      const det = {
        lngLat: ll || r.ll, key: P + ":" + r.i, title: r.name, sub: stateNames(r.st),
        rows: [row("Designation", r.type), row("State", stateNames(r.st)), row("Code", r.code), row("Source", "National Park Service")].filter(Boolean),
        link: { href: "https://www.nps.gov/" + encodeURIComponent(r.code.toLowerCase()) + "/index.htm", label: "NPS page" },
      };
      if (chk) {
        det.first = true;
        det.render = (el) => {
          const w = document.createElement("div"), b = document.createElement("button");
          w.className = "tabs"; b.type = "button";
          const sync = () => { const v = vis.has(r.code); b.textContent = v ? "Visited" : "Mark visited"; b.setAttribute("aria-pressed", String(v)); };
          b.onclick = () => { if (vis.has(r.code)) vis.delete(r.code); else vis.add(r.code); ctx.store.set("parks.visited", JSON.stringify([...vis])); sync(); draw(); };
          sync(); w.appendChild(b); el.appendChild(w);
        };
      }
      return det;
    };
    const keep = (r) => (chk ? r.park && (mode === "all" || (mode === "visited") === vis.has(r.code)) : mode === "all" || r.park);

    function draw() {
      const list = rows.filter(keep);
      map.getSource(P).setData({ type: "FeatureCollection", features: list.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: r.ll }, properties: { i: r.i, park: r.park, lab: shortName(r.name), v: vis.has(r.code) ? 1 : 0 } })) });
      const items = list.map((r) => ({ id: P + ":" + r.i, lngLat: r.ll, badge: r.code, badgeColor: chk ? (vis.has(r.code) ? GREEN : GRAY) : r.park ? GREEN : ORANGE, title: r.name,
        sub: (chk && vis.has(r.code) ? "Visited · " : "") + (stateNames(r.st) || r.type), detail: () => detailOf(r), r }));
      ctx.setItems(items, { noun: chk || mode === "parks" ? "national parks" : "units", empty: "Nothing here", sorts: [["Name", (a, b) => a.title.localeCompare(b.title)], ["State", (a, b) => (a.r.st.slice(0, 2) + a.title).localeCompare(b.r.st.slice(0, 2) + b.title)]] });
      if (bar) bar.readout(chk ? "<b>" + nVis() + "</b>&nbsp;of&nbsp;<b>" + NP + "</b>&nbsp;visited" : "<b>" + nf(list.length) + "</b>&nbsp;" + (mode === "parks" ? "parks" : "units"));
    }

    const opts = chk ? [["all", "All"], ["visited", "Visited", { color: GREEN }], ["todo", "Not visited", { color: GRAY }]] : [["parks", "National Parks", { color: GREEN }], ["all", "All NPS sites", { color: ORANGE, title: "Every site of the National Park Service: parks, monuments, historic sites and more" }]];
    bar = ctx.filters([{ key: "show", label: "Show", value: mode, options: opts, onChange: (v) => { mode = v; ctx.store.set(chk ? "parks.show" : "parks.scope", v); draw(); } }], { readout: true });
    s.bar = bar;
    s.un.push(ctx.pointer(P + "-pt", (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(Object.assign(detailOf(r, e.features[0].geometry.coordinates), { fly: false })); }));
    draw();
  }
  function parksOff(ctx, o) {
    const s = ctx.state;
    (s.un || []).forEach((f) => f()); s.un = [];
    if (s.bar) { s.bar.remove(); s.bar = null; }
    show(ctx.map, [o.id + "-pt", o.id + "-name", o.id + "-name2"], false);
  }

  E.register({
    id: "national-parks", cat: "earth", label: "National Parks", title: "US National Parks Map", kind: "points", help: "The 63 US national parks, or every unit of the National Park System: click one for its state, designation and NPS page",
    on: (ctx) => parksOn(ctx, { id: "national-parks" }),
    off: (ctx) => parksOff(ctx, { id: "national-parks" }),
  });
  E.register({
    id: "parks-checklist", cat: "earth", label: "Parks Checklist", title: "National Parks Checklist", kind: "points", help: "Mark the US national parks you have visited: visited parks turn green, saved in this browser",
    on: (ctx) => parksOn(ctx, { id: "parks-checklist", checklist: true }),
    off: (ctx) => parksOff(ctx, { id: "parks-checklist", checklist: true }),
  });

  /* ---------- airports of the world ---------- */
  const AW = "airports-world", CONT = { AF: "Africa", AS: "Asia", EU: "Europe", NA: "North America", OC: "Oceania", SA: "South America", AN: "Antarctica" };
  const CONT_VIEW = { AF: [[20, 3], 2.6], AS: [[90, 30], 2.4], EU: [[15, 52], 3.2], NA: [[-100, 42], 2.4], OC: [[150, -20], 2.6], SA: [[-60, -15], 2.6] };
  const BIG = "#1864ab", SMALL = "#74c0fc";
  let regionNames = null;
  const countryName = (c) => { try { regionNames = regionNames || new Intl.DisplayNames(["en"], { type: "region" }); return regionNames.of(c) || c; } catch (e) { return c; } };

  E.register({
    id: "airports-world", cat: "earth", label: "World Airports", title: "Airports of the World Map", kind: "points", help: "Every large and medium airport with scheduled service: filter by size, continent or country, find one by IATA code or name",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E2 = ctx.esc;
      if (!map.getSource(AW)) {
        map.addSource(AW, { type: "geojson", data: { type: "FeatureCollection", features: [] }, cluster: true, clusterRadius: 48, clusterMaxZoom: 6, attribution: "Airports: " + OA });
        map.addLayer({ id: "aw-cluster", type: "circle", source: AW, filter: ["has", "point_count"], paint: { "circle-color": ["step", ["get", "point_count"], "#74c0fc", 25, "#4dabf7", 100, "#1c7ed6"], "circle-radius": ["step", ["get", "point_count"], 14, 25, 18, 100, 23], "circle-stroke-color": "#000", "circle-stroke-width": 1.2 } });
        map.addLayer({ id: "aw-count", type: "symbol", source: AW, filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": true }, paint: { "text-color": "#000" } });
        map.addLayer({ id: "aw-pt", type: "circle", source: AW, filter: ["!", ["has", "point_count"]], paint: { "circle-color": ["case", ["==", ["get", "t"], "L"], BIG, SMALL],
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, ["case", ["==", ["get", "t"], "L"], 4, 3], 8, ["case", ["==", ["get", "t"], "L"], 7, 5], 11, ["case", ["==", ["get", "t"], "L"], 9, 7]], "circle-stroke-color": "#000", "circle-stroke-width": 1.2 } });
        map.addLayer({ id: "aw-name", type: "symbol", source: AW, minzoom: 6.5, filter: ["!", ["has", "point_count"]], layout: { "text-field": ["get", "code"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true }, paint: halo });
      }
      const ids = ["aw-cluster", "aw-count", "aw-pt", "aw-name"];
      show(map, ids, true);
      s.un = [];
      const d = await ctx.getJSON("/data/static/airports-world.json");
      if (!ctx.isOn()) return;
      const rows = d.rows.map((r, i) => ({ i, iata: r[0], icao: r[1], name: r[2], ll: [r[4], r[3]], elev: r[5], t: r[6], cc: r[7], city: r[8], ct: r[9] }));
      const names = {}; rows.forEach((r) => { if (!names[r.cc]) names[r.cc] = countryName(r.cc); });
      const countries = Object.keys(names).sort((a, b) => names[a].localeCompare(names[b]));
      const pick = (key, ok, dflt) => { const v = ctx.store.get(AW + "." + key, dflt); return ok(v) ? v : dflt; };
      const f = { size: pick("size", (v) => ["all", "L", "M"].includes(v), "all"), cont: pick("cont", (v) => v === "all" || !!CONT_VIEW[v], "all"), country: pick("country", (v) => v === "all" || !!names[v], "all") };
      let bar = null;

      const detailOf = (r, ll) => {
        const links = '<p><a href="/airport-weather">Airport weather map</a></p>';
        return {
          lngLat: ll || r.ll, key: AW + ":" + r.iata, title: r.name, sub: [r.iata, r.icao, r.city].filter(Boolean).join(" · "),
          rows: [row("IATA", r.iata), row("ICAO", r.icao), row("City", r.city), row("Country", names[r.cc]), row("Elevation", r.elev == null ? "" : nf(r.elev) + " ft (" + nf(r.elev * 0.3048) + " m)"), row("Type", r.t === "L" ? "Large airport" : "Medium airport"), row("Source", "OurAirports")].filter(Boolean),
          body: links,
          link: r.icao ? { href: "https://aviationweather.gov/data/metar/?id=" + encodeURIComponent(r.icao) + "&hours=0&decoded=yes&include_taf=yes", label: "METAR and TAF" } : null,
        };
      };
      const pass = (r) => (f.size === "all" || r.t === f.size) && (f.cont === "all" || r.ct === f.cont) && (f.country === "all" || r.cc === f.country);
      /* move the map to what the filter now shows */
      function go() {
        if (f.country !== "all") {
          const p = rows.filter((r) => r.cc === f.country); if (!p.length) return;
          const x = p.map((r) => r.ll[0]), y = p.map((r) => r.ll[1]), w = Math.min(...x), e = Math.max(...x);
          if (e - w < 170) { if (p.length === 1) map.flyTo({ center: p[0].ll, zoom: 8 }); else map.fitBounds([[w, Math.min(...y)], [e, Math.max(...y)]], { padding: 60, maxZoom: 7 }); }
        } else if (f.cont !== "all") map.flyTo({ center: CONT_VIEW[f.cont][0], zoom: CONT_VIEW[f.cont][1] });
      }
      function draw() {
        const list = rows.filter(pass);
        map.getSource(AW).setData({ type: "FeatureCollection", features: list.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: r.ll }, properties: { i: r.i, t: r.t, code: r.iata } })) });
        ctx.setItems(list.map((r) => ({ id: AW + ":" + r.iata, lngLat: r.ll, badge: r.iata, badgeColor: r.t === "L" ? BIG : SMALL, badgeText: r.t === "L" ? "#fff" : "#000", title: r.name, sub: [r.city, names[r.cc]].filter(Boolean).join(", "), detail: () => detailOf(r), r })),
          { noun: "airports", empty: "Nothing here", sorts: [["Name", (a, b) => a.title.localeCompare(b.title)], ["Code", (a, b) => a.r.iata.localeCompare(b.r.iata)], ["Country", (a, b) => names[a.r.cc].localeCompare(names[b.r.cc]) || a.title.localeCompare(b.title)], ["Elev. (ft)", (a, b) => (b.r.elev || 0) - (a.r.elev || 0)]] });
        if (bar) bar.readout("<b>" + nf(list.length) + "</b>&nbsp;airports" + (f.country !== "all" ? "&nbsp;·&nbsp;" + E2(names[f.country]) : ""));
      }

      /* find: IATA code, ICAO code, name or city, within a country */
      function find() {
        const node = document.createElement("div");
        const box = "width:100%;box-sizing:border-box;padding:10px 12px;margin:0 0 6px;border:1px solid #000;border-radius:0;background:#fff;color:#000;font:inherit;";
        node.innerHTML = '<input type="search" aria-label="IATA code or name" placeholder="IATA code or name" autocomplete="off" style="' + box + '">' +
          '<select aria-label="Country" style="' + box + '"><option value="all">All countries</option>' + countries.map((c) => '<option value="' + c + '">' + E2(names[c]) + "</option>").join("") + "</select><div class=\"rows\"></div>";
        const inp = node.querySelector("input"), sel = node.querySelector("select"), out = node.querySelector(".rows");
        sel.value = f.country;
        const run = () => {
          const q = inp.value.trim(), u = q.toUpperCase(), lo = q.toLowerCase();
          let hits = rows.filter((r) => sel.value === "all" || r.cc === sel.value);
          if (q) {
            const score = (r) => (r.iata === u ? 0 : r.icao === u ? 1 : r.iata.startsWith(u) ? 2 : r.icao.startsWith(u) ? 3 : r.name.toLowerCase().includes(lo) ? 4 : (r.city || "").toLowerCase().includes(lo) ? 5 : 9);
            hits = hits.map((r) => [score(r), r]).filter((x) => x[0] < 9).sort((a, b) => a[0] - b[0] || a[1].name.localeCompare(b[1].name)).map((x) => x[1]);
          } else hits = hits.slice().sort((a, b) => a.name.localeCompare(b.name));
          out.innerHTML = hits.slice(0, 60).map((r) => '<button type="button" class="row" data-i="' + r.i + '"><i class="badge" style="background:' + (r.t === "L" ? BIG : SMALL) + ";color:" + (r.t === "L" ? "#fff" : "#000") + '">' + E2(r.iata) + '</i><span class="t">' + E2(r.name) + '</span><span class="s">' + E2([r.city, names[r.cc]].filter(Boolean).join(", ")) + "</span></button>").join("") || '<p class="sub empty">Nothing here</p>';
        };
        inp.oninput = run;
        sel.onchange = () => { f.country = sel.value; ctx.store.set(AW + ".country", f.country); draw(); go(); run(); };
        out.onclick = (e) => { const b = e.target.closest(".row"); if (!b) return; const r = rows[+b.dataset.i]; ctx.detail(Object.assign(detailOf(r), { onBack: find })); };
        run();
        ctx.panel.open({ title: "Find an airport", node, list: true });
        if (!("ontouchstart" in window)) setTimeout(() => inp.focus(), 50);
      }

      const cont = [["all", "All continents"]].concat(Object.keys(CONT_VIEW).map((c) => [c, CONT[c]]));
      bar = ctx.filters([
        { key: "size", label: "Size", value: f.size, options: [["all", "All sizes", { title: "Large and medium airports with scheduled service" }], ["L", "Large", { color: BIG }], ["M", "Medium", { color: SMALL }]], onChange: (v) => { f.size = v; ctx.store.set(AW + ".size", v); draw(); } },
        { key: "cont", label: "Continent", value: f.cont, options: cont, onChange: (v) => { f.cont = v; f.country = "all"; ctx.store.set(AW + ".cont", v); ctx.store.set(AW + ".country", "all"); draw(); go(); } },
        { key: "find", label: "Find an airport", value: "", options: [["find", "Find"]], onChange: () => { find(); bar.set("find", ""); } },
      ], { readout: true });
      s.bar = bar;
      s.un.push(ctx.pointer("aw-pt", (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(Object.assign(detailOf(r, e.features[0].geometry.coordinates), { fly: false })); }));
      s.un.push(ctx.pointer("aw-cluster", (e) => {
        const c = e.features[0], at = c.geometry.coordinates.slice();
        Promise.resolve(map.getSource(AW).getClusterExpansionZoom(c.properties.cluster_id)).then((z) => map.easeTo({ center: at, zoom: Math.min(z + 0.3, 12), duration: 600 })).catch(() => {});
      }));
      draw();
    },
    off(ctx) {
      const s = ctx.state;
      (s.un || []).forEach((f) => f()); s.un = [];
      if (s.bar) { s.bar.remove(); s.bar = null; }
      show(ctx.map, ["aw-cluster", "aw-count", "aw-pt", "aw-name"], false);
    },
  });
})();
