/* Four public-health maps from CDC data: measles cases, flu activity, wastewater virus levels (all by state) and Lyme disease (by county).
   Data: /data/static/health.json and /data/static/lyme-counties.json, built by pipeline/static/build-health.mjs (CDC and Census Bureau: US government works, public domain).
   Shapes: atlas-us-states.json (Natural Earth, public domain) and atlas-us-counties.json (US Census cartographic boundaries, public domain, built by build-us-counties.mjs).
   A fixed snapshot, never estimated: every page shows the date of its data. */
(function () {
  "use strict";
  const E = window.Earthdar;
  if (!E) return;
  const NE = '<a href="https://www.naturalearthdata.com" target="_blank" rel="noopener">Natural Earth</a> (public domain)';
  const CB = '<a href="https://www.census.gov/geographies/mapping-files/time-series/geo/cartographic-boundary.html" target="_blank" rel="noopener">US Census Bureau</a> (public domain)';
  const nf = (n) => Math.round(n).toLocaleString();
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dayText = (iso) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ""); return m ? MON[+m[2] - 1] + " " + +m[3] + ", " + m[1] : iso || ""; };
  const LEVELS = ["Very low", "Low", "Moderate", "High", "Very high"];
  const LEVEL_COLORS = ["#fff3c4", "#fdd270", "#f6993e", "#d64a24", "#8b1a1a"];
  const NODATA = "#d4d4d4";
  const hoverOp = ["case", ["boolean", ["feature-state", "hover"], false], 0.98, 0.88];
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const baseNames = (map, hide) => ["label_country_1", "label_country_2", "label_country_3", "label_state"].forEach((l) => { if (map.getLayer(l)) map.setLayoutProperty(l, "visibility", hide ? "none" : "visible"); });
  /* a label point inside the biggest part of a shape */
  function labelPoint(g) {
    const ps = g.type === "Polygon" ? [g.coordinates] : g.coordinates; let best = null, ba = -1;
    for (const p of ps) { const r = p[0]; let a = 0, cx = 0, cy = 0; for (let i = 0; i < r.length - 1; i++) { const f = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; a += f; cx += (r[i][0] + r[i + 1][0]) * f; cy += (r[i][1] + r[i + 1][1]) * f; } if (Math.abs(a) > ba) { ba = Math.abs(a); best = a ? [cx / (3 * a), cy / (3 * a)] : r[0]; } }
    return best;
  }
  const classOf = (breaks, v) => { let c = 0; for (let i = 0; i < breaks.length; i++) if (v >= breaks[i]) c = i; return c; };
  const hardGradient = (colors) => "linear-gradient(90deg," + colors.map((c, i) => c + " " + (i * 100) / colors.length + "%," + c + " " + ((i + 1) * 100) / colors.length + "%").join(",") + ")";
  const siteLevels = (cats) => cats.map((n, i) => (n ? n + " " + LEVELS[i].toLowerCase() : "")).filter(Boolean).join(", ");

  /* ---------- the engine: one map of regions (states or counties) painted from a "view" ----------
     o = { id, label, title, help, geo: "states" | "counties", noun, tabs: [[key, text]] | null, view(D, mode, ctx) -> view, load(ctx) -> D }
     view = { colors[], lo, hi, ent(b) -> { cls (-1 = no data), v, text, big, rows[], rank? } , dateText, source, readout, rank (true = rank by v), nat?, listMax?, sorts? }  */
  const DEFS = {};
  function region(o) {
    const P = o.id + "-", counties = o.geo === "counties";
    DEFS[o.id] = o;
    const IDS = [P + "fill", P + "line", P + "label", P + "states"];
    E.register({
      id: o.id, cat: "earth", label: o.label, title: o.title, kind: "overlay", help: o.help,
      async on(ctx) {
        const map = ctx.map, s = ctx.state;
        if (!counties) baseNames(map, true);
        s.un = [];
        const [shapes, D] = await Promise.all([ctx.getJSON(counties ? "/data/static/atlas-us-counties.json" : "/data/static/atlas-us-states.json"), o.load(ctx)]);
        if (!ctx.isOn()) return;
        const names = D.states || {};
        const base = shapes.features.map((f, i) => ({ key: counties ? f.properties.f : f.properties.ab, st: f.properties.st || f.properties.ab, pop: f.properties.pop || 0, name: counties ? f.properties.n + ", " + f.properties.st : names[f.properties.ab] || f.properties.n, geometry: f.geometry, id: i, at: null }));
        const atOf = (b) => b.at || (b.at = labelPoint(b.geometry));
        const index = {}; base.forEach((b, i) => { index[b.key] = i; });
        if (!map.getSource(o.id)) {
          map.addSource(o.id, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Map: " + (counties ? CB : NE) + ", data: " + o.attribution });
          map.addLayer({ id: P + "fill", source: o.id, type: "fill", paint: { "fill-color": ["get", "c"], "fill-opacity": hoverOp } }, ctx.firstSymbol());
          map.addLayer({ id: P + "line", source: o.id, type: "line", paint: counties ? { "line-color": "#fff", "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.1, 8, 0.8], "line-opacity": 0.7 } : { "line-color": "#fff", "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.6, 6, 1.4], "line-opacity": 0.9 } }, ctx.firstSymbol());
          if (counties) {
            map.addSource(o.id + "-st", { type: "geojson", data: location.origin + "/data/static/atlas-us-states.json", attribution: "" });
            map.addLayer({ id: P + "states", source: o.id + "-st", type: "line", paint: { "line-color": "#333", "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.5, 8, 1.4], "line-opacity": 0.75 } }, ctx.firstSymbol());
          } else {
            map.addSource(o.id + "-pt", { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "" });
            map.addLayer({ id: P + "label", source: o.id + "-pt", type: "symbol", layout: { "text-field": ["step", ["zoom"], ["get", "ab"], 5, ["get", "lab"]], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 2, 9, 6, 14], "text-allow-overlap": false, "symbol-sort-key": ["get", "r"], "text-max-width": 8 }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } });
          }
        }
        show(map, IDS, true);

        const tabKeys = (o.tabs || []).map((t) => t[0]);
        const saved = ctx.store.get("health." + o.id);
        s.mode = tabKeys.includes(saved) ? saved : tabKeys[0] || "";
        const saved2 = ctx.store.get("health." + o.id + ".2");
        s.mode2 = o.tabs2 && o.tabs2.options.some((t) => t[0] === saved2) ? saved2 : o.tabs2 ? o.tabs2.options[0][0] : "";
        let ents = [], hov = null;

        const paint = () => {
          const V = o.view(D, s.mode, s.mode2);
          ents = base.map((b) => { const e = V.ent(b); e.color = e.cls >= 0 ? V.colors[e.cls] : NODATA; return e; });
          /* rank: 1 = highest; equal values share a rank */
          const order = V.rank ? base.map((b, i) => i).filter((i) => ents[i].v != null && ents[i].cls >= 0).sort((a, b) => ents[b].v - ents[a].v) : [];
          const nRank = order.length; order.forEach((i, k) => { ents[i].rk = k && ents[order[k - 1]].v === ents[i].v ? ents[order[k - 1]].rk : k + 1; });
          const rankText = (e) => (e.rk ? "#" + e.rk + " of " + nRank : "");
          map.getSource(o.id).setData({ type: "FeatureCollection", features: base.map((b, i) => ({ type: "Feature", id: b.id, properties: { k: b.key, c: ents[i].color }, geometry: b.geometry })) });
          if (!counties) map.getSource(o.id + "-pt").setData({ type: "FeatureCollection", features: base.map((b, i) => ({ type: "Feature", properties: { ab: b.key, lab: b.name + "\n" + ents[i].text, r: ents[i].rk || 99 }, geometry: { type: "Point", coordinates: atOf(b) } })) });
          const detail = (b, e, ll) => {
            const rows = e.rows.concat(e.rk ? [["Rank", rankText(e)]] : []).concat([["As of", V.dateText], ["Source", V.source]]).filter((r) => r && r[1] != null && r[1] !== "");
            return { lngLat: ll, key: o.id + ":" + b.key, title: b.name, sub: e.big + (e.rk ? " · " + rankText(e) : ""), rows, fly: false };
          };
          /* the list: the nation first (when there is one), then the regions */
          let pick = base.map((b, i) => i);
          if (V.listMax) pick = pick.filter((i) => ents[i].v > 0).sort((a, b) => ents[b].v - ents[a].v).slice(0, V.listMax);
          const items = pick.map((i) => { const b = base[i], e = ents[i]; return { id: o.id + ":" + b.key, lngLat: atOf(b), badge: b.st, badgeColor: e.color, badgeText: "#000", title: b.name, sub: e.text + (e.rk ? " · #" + e.rk : ""), detail: () => detail(b, e, atOf(b)), e, rank: e.rk || 999 }; });
          if (V.nat) items.unshift({ id: o.id + ":US", lngLat: [-98, 39], badge: "US", badgeColor: "#ddd", badgeText: "#000", title: "United States", sub: V.nat.text, nat: true,
            detail: () => ({ lngLat: [-98, 39], key: o.id + ":US", title: "United States", sub: V.nat.big, rows: V.nat.rows.concat([["As of", V.dateText], ["Source", V.source]]).filter((r) => r && r[1] != null && r[1] !== ""), fly: false }) });
          const sorter = (f) => (a, b) => (a.nat ? -1 : b.nat ? 1 : f(a, b));
          const byName = (a, b) => a.title.localeCompare(b.title);
          ctx.setItems(items, { noun: counties ? (V.listMax ? "top " + o.noun : o.noun) : V.nat ? o.noun + ", DC and US" : o.noun + " and DC", empty: "Nothing here", sorts: (V.sorts || [["Value", (a, b) => (b.e.v || 0) - (a.e.v || 0)], ["Name", byName]]).map(([n, f]) => [n, sorter((a, b) => f(a, b) || byName(a, b))]) });
          if (s.bar) s.bar.readout(V.readout, V.dateText);
          const lg = { key: o.id + "-" + s.mode + "-" + s.mode2, lo: V.lo, hi: V.hi + (ents.some((e) => e.cls < 0) && !counties ? " (grey: no data)" : ""), grad: hardGradient(V.colors) };
          if (s.legend) s.legend.update(lg); else s.legend = ctx.legend(lg);
          s.click = (k, ll) => { const i = index[k]; if (i != null) ctx.detail(detail(base[i], ents[i], ll)); };
        };

        const move = (e) => { const f = map.queryRenderedFeatures(e.point, { layers: [P + "fill"] })[0]; const id = f ? f.id : null; if (id === hov) return; if (hov !== null) map.setFeatureState({ source: o.id, id: hov }, { hover: false }); hov = id; if (id !== null) map.setFeatureState({ source: o.id, id }, { hover: true }); };
        const leave = () => { if (hov !== null) map.setFeatureState({ source: o.id, id: hov }, { hover: false }); hov = null; };
        map.on("mousemove", move); map.getCanvas().addEventListener("mouseleave", leave);
        s.un.push(() => { map.off("mousemove", move); map.getCanvas().removeEventListener("mouseleave", leave); leave(); });
        s.un.push(ctx.pointer(P + "fill", (e) => { if (s.click) s.click(e.features[0].properties.k, [e.lngLat.lng, e.lngLat.lat]); }));

        const groups = o.tabs ? [{ key: "mode", label: o.tabLabel || "Show", value: s.mode, options: o.tabs, onChange: (v) => { s.mode = v; ctx.store.set("health." + o.id, v); ctx.panel.close(); paint(); } }] : [];
        if (o.tabs2) groups.push({ key: "mode2", label: o.tabs2.label, value: s.mode2, options: o.tabs2.options, onChange: (v) => { s.mode2 = v; ctx.store.set("health." + o.id + ".2", v); ctx.panel.close(); paint(); } });
        s.bar = ctx.filters(groups, { readout: true });
        paint();
      },
      off(ctx) {
        const s = ctx.state;
        if (!counties) baseNames(ctx.map, false);
        (s.un || []).forEach((f) => f()); s.un = []; s.click = null;
        if (s.bar) { s.bar.remove(); s.bar = null; }
        if (s.legend) { s.legend.remove(); s.legend = null; }
        show(ctx.map, IDS, false);
      },
    });
  }

  const health = (ctx) => ctx.getJSON("/data/static/health.json");
  const gone = (text, rows) => ({ cls: -1, v: null, text, big: text, rows });
  const week = (iso) => "Week ending " + dayText(iso);

  /* ---------- levels shared by the flu and wastewater maps ---------- */
  const wwEnt = (D, key, ab) => {
    const p = D.wastewater.pathogens[key], c = p.d[ab];
    return c ? { cls: c.lv, v: c.v, text: LEVELS[c.lv], big: LEVELS[c.lv] + " · activity " + c.v.toFixed(1), c, p } : null;
  };
  const wwView = (D, key, name, extra) => {
    const p = D.wastewater.pathogens[key];
    return {
      colors: LEVEL_COLORS, lo: "Very low", hi: "Very high", rank: true, dateText: week(p.dataDate), source: D.wastewater.source, readout: "Week ending " + dayText(p.dataDate),
      ent: (b) => {
        const e = wwEnt(D, key, b.key);
        if (!e) return gone("No data", [[name + " in wastewater", "No sites reporting"], ...extra(b.key)]);
        const c = e.c;
        e.rows = [[name + " in wastewater", LEVELS[c.lv]], ["Activity value", c.v.toFixed(1)], ["Sites reporting", String(c.n)], ["Site levels", siteLevels(c.cats)], ["Week before", c.plv == null ? null : LEVELS[c.plv]], ...extra(b.key)];
        return e;
      },
    };
  };
  const ariText = (D, ab) => { const c = D.ari.d[ab]; return c && c.lv != null ? LEVELS[c.lv] + (c.p == null ? "" : " · " + c.p.toFixed(1) + "% of ER visits") : "No data"; };
  const otherWw = (D, ab, skip) => [["covid", "COVID-19"], ["flu", "Influenza A"], ["rsv", "RSV"]].filter((x) => x[0] !== skip).map(([k, n]) => { const c = D.wastewater.pathogens[k].d[ab]; return [n + " in wastewater", c ? LEVELS[c.lv] : "No data"]; });

  /* ---------- measles ---------- */
  const M_BREAKS = [0, 1, 10, 50, 200, 1000], M_COLORS = ["#f4efe9", "#fbd9b4", "#f6a768", "#e8683a", "#bd2d28", "#6e1423"];
  const MR_BREAKS = [0, 0.01, 0.5, 2, 10, 50];
  const M_FIELD = { 2026: "v", 2025: "y25", 2024: "y24" };
  region({ id: "measles-map", cat: "earth", label: "Measles", title: "Measles Cases by State", kind: "overlay", help: "Confirmed measles cases by state: click a state for its cases and rank",
    geo: "states", noun: "states", tabs: [["2026", "2026"], ["2025", "2025"], ["2024", "2024"]], tabLabel: "Year",
    tabs2: { label: "Measure", options: [["cases", "Cases"], ["rate", "Per 100,000", { title: "Cases per 100,000 residents (state population, Census)" }]] },
    attribution: '<a href="https://www.cdc.gov/measles/data-research/index.html" target="_blank" rel="noopener">CDC</a> (public domain)',
    load: health,
    view(D, yr, measure) {
      const M = D.measles, F = M_FIELD[yr], rate = measure === "rate";
      const nat = yr === "2026" ? { text: nf(M.us.cases) + " cases", big: nf(M.us.cases) + " confirmed cases", rows: [["Confirmed cases", nf(M.us.cases)], ["Among residents", nf(M.us.residents)], ["International visitors", M.us.intl == null ? null : nf(M.us.intl)], ["Outbreaks", M.us.outbreaks == null ? null : nf(M.us.outbreaks)]] }
        : (() => { const t = Object.values(M.d).reduce((a, c) => a + c[F], 0); return { text: nf(t) + " cases", big: nf(t) + " cases among residents", rows: [["Cases among residents", nf(t)]] }; })();
      return {
        colors: M_COLORS, lo: "0", hi: rate ? "50+ per 100,000" : "1,000+ cases", rank: true, nat, dateText: dayText(M.dataDate), source: M.source, readout: "As of " + dayText(M.dataDate),
        sorts: [["Cases", (a, b) => b.e.v - a.e.v], ["Name", (a, b) => a.title.localeCompare(b.title)]],
        ent: (b) => {
          const c = M.d[b.key]; if (!c) return gone("No data", []);
          if (rate) {
            const pop = b.pop, r = pop ? (c[F] / pop) * 1e5 : null;
            if (r == null) return gone("No data", []);
            return { cls: classOf(MR_BREAKS, r), v: r, text: r.toFixed(r < 10 ? 1 : 0) + " per 100,000", big: r.toFixed(1) + " cases per 100,000 in " + yr,
              rows: [["Cases per 100,000 in " + yr, r.toFixed(1)], ["Cases in " + yr, nf(c[F])], ["Population", nf(pop)]] };
          }
          const v = c[F], e = { cls: classOf(M_BREAKS, v), v, text: nf(v) + (v === 1 ? " case" : " cases"), big: nf(v) + (v === 1 ? " case" : " cases") + " in " + yr };
          e.rows = [["Cases in " + yr, nf(v)]].concat(["2026", "2025", "2024"].filter((y) => y !== yr).map((y) => ["Cases in " + y, nf(c[M_FIELD[y]])]));
          if (c.nyc != null && yr === "2026") e.rows.push(["New York City", nf(c.nyc)], ["Rest of the state", nf(c.st)]);
          return e;
        },
      };
    },
  });

  /* ---------- flu ---------- */
  region({ id: "flu-activity", cat: "earth", label: "Flu Activity", title: "Flu Activity by State", kind: "overlay", help: "Flu activity by state, weekly: influenza A in wastewater, or respiratory illness in ER visits",
    geo: "states", noun: "states", tabs: [["flu", "Flu in sewage"], ["ari", "ER visits"]], tabLabel: "Measure",
    attribution: '<a href="https://www.cdc.gov/wastewater/" target="_blank" rel="noopener">CDC</a> (public domain)',
    load: health,
    view(D, mode) {
      if (mode === "flu") return wwView(D, "flu", "Influenza A", (ab) => [["Respiratory illness", ariText(D, ab)]]);
      const A = D.ari;
      return {
        colors: LEVEL_COLORS, lo: "Very low", hi: "Very high", rank: true, dateText: week(A.dataDate), source: A.source, readout: "Week ending " + dayText(A.dataDate),
        nat: A.us ? { text: A.us.p == null ? "" : A.us.p.toFixed(1) + "%", big: LEVELS[A.us.lv] + " · " + A.us.p.toFixed(1) + "% of ER visits", rows: [["Respiratory illness", LEVELS[A.us.lv]], ["ER visits for ARI", A.us.p.toFixed(2) + "%"], ["Week before", A.us.pp == null ? null : A.us.pp.toFixed(2) + "%"]] } : null,
        ent: (b) => {
          const c = A.d[b.key];
          if (!c || c.lv == null || c.p == null) return gone("No data", [["Respiratory illness", "No data"]]);
          return { cls: c.lv, v: c.p, text: LEVELS[c.lv] + " · " + c.p.toFixed(1) + "%", big: LEVELS[c.lv] + " · " + c.p.toFixed(1) + "% of ER visits",
            rows: [["Respiratory illness", LEVELS[c.lv]], ["ER visits for ARI", c.p.toFixed(2) + "%"], ["Week before", c.pp == null ? null : c.pp.toFixed(2) + "%"], ["Influenza A in wastewater", (() => { const w = D.wastewater.pathogens.flu.d[b.key]; return w ? LEVELS[w.lv] : "No data"; })()]] };
        },
      };
    },
  });

  /* ---------- wastewater ---------- */
  region({ id: "wastewater-virus", cat: "earth", label: "Wastewater", title: "Wastewater Virus Levels by State", kind: "overlay", help: "COVID-19, flu and RSV in wastewater by state, weekly: click a state for its level",
    geo: "states", noun: "states", tabs: [["covid", "COVID-19"], ["flu", "Influenza A"], ["rsv", "RSV"]], tabLabel: "Virus",
    attribution: '<a href="https://www.cdc.gov/nwss/" target="_blank" rel="noopener">CDC</a> (public domain)',
    load: health,
    view(D, mode) {
      const name = { covid: "COVID-19", flu: "Influenza A", rsv: "RSV" }[mode];
      return wwView(D, mode, name, (ab) => otherWw(D, ab, mode));
    },
  });

  /* ---------- Lyme disease by county ---------- */
  const L_BREAKS = [0, 0.1, 10, 25, 50, 100, 200], L_COLORS = ["#f0f0ee", "#fde9c2", "#f9c26b", "#f08a3c", "#d4492a", "#9c1f2a", "#5b0f2b"];
  const lymeJSON = (ctx) => ctx.getJSON("/data/static/lyme-counties.json");
  region({ id: "lyme-disease", cat: "earth", label: "Lyme Disease", title: "Lyme Disease Cases by County", kind: "overlay", help: "Lyme disease cases per 100,000 people by county: click a county for its cases",
    geo: "counties", noun: "counties", tabs: null,
    attribution: '<a href="https://data.cdc.gov/d/x5j9-wybp" target="_blank" rel="noopener">CDC</a> (public domain)',
    load: lymeJSON,
    view(L) {
      const sorts = [["Per 100,000", (a, b) => (b.e.r || 0) - (a.e.r || 0)], ["Cases", (a, b) => b.e.v - a.e.v], ["Name", (a, b) => a.title.localeCompare(b.title)]];
      return {
        colors: L_COLORS, lo: "None", hi: "200+ per 100,000", rank: false, listMax: 400, sorts, dateText: L.year + " cases, released " + dayText(L.updated), source: L.source, readout: "Cases in " + L.year + " (map: per 100,000)",
        ent: (b) => {
          if (L.notMapped[b.st] && b.key.startsWith("09")) return gone("Not by county", [["Connecticut", "Reports " + L.year + " cases by planning region, not by county"], ["State total", nf(L.notMapped.CT) + " cases"]]);
          const a = L.d[b.key];
          if (!a) return { cls: 0, v: 0, r: 0, text: "None reported", big: "None reported in " + L.year, rows: [["Cases in " + L.year, "None reported"]] };
          const [c, p, pop, rate] = a;
          const cls = pop ? classOf(L_BREAKS, c > 0 ? Math.max(rate, 0.1) : 0) : -1;
          return { cls, v: c, r: rate, text: nf(c) + (c === 1 ? " case" : " cases") + (pop ? " · " + rate.toFixed(1) + " per 100,000" : ""), big: nf(c) + (c === 1 ? " case in " : " cases in ") + L.year,
            rows: [["Cases in " + L.year, nf(c)], ["Per 100,000 people", pop ? rate.toFixed(1) : "Population not available"], ["Cases in " + L.prevYear, nf(p)], ["Population", pop ? nf(pop) : null]] };
        },
      };
    },
  });
  if (E.__test) E.__test.health = { DEFS, classOf, hardGradient, siteLevels, dayText, LEVELS, LEVEL_COLORS, M_BREAKS, L_BREAKS, labelPoint };
})();
