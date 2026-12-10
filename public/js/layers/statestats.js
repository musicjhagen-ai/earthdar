/* Five US-state statistics, one choropleth each: gas prices, minimum wage, cost of living, property tax rates, rent.
   Data: one small static file /data/static/state-stats.json built by pipeline/static/build-state-stats.mjs (EIA, US Department of Labor, BEA, Census Bureau: all public domain);
   the shapes are atlas-us-states.json (Natural Earth, public domain). Every figure is downloaded, none is estimated. No live feed: the gas page shows the week of its data. */
(function () {
  "use strict";
  const E = window.Earthdar;
  if (!E) return;
  const NE = '<a href="https://www.naturalearthdata.com" target="_blank" rel="noopener">Natural Earth</a> (public domain)';
  const nf = (n) => Math.round(n).toLocaleString();
  const money = (n, d) => "$" + (d == null ? nf(n) : n.toLocaleString(undefined, { minimumFractionDigits: d, maximumFractionDigits: d }));
  const signed = (n, d, pre) => (n < 0 ? "-" : "+") + (pre || "") + Math.abs(n).toFixed(d);
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dayText = (iso) => { const m = /^(\d{4})-(\d\d)-(\d\d)$/.exec(iso || ""); return m ? MON[+m[2] - 1] + " " + +m[3] + ", " + m[1] : iso || ""; };
  const hoverOp = (base) => ["case", ["boolean", ["feature-state", "hover"], false], 0.98, base];
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const baseNames = (map, hide) => ["label_country_1", "label_country_2", "label_country_3", "label_state"].forEach((l) => { if (map.getLayer(l)) map.setLayoutProperty(l, "visibility", hide ? "none" : "visible"); });
  /* a label point inside the biggest part of a shape */
  function labelPoint(g) {
    const ps = g.type === "Polygon" ? [g.coordinates] : g.coordinates; let best = null, ba = -1;
    for (const p of ps) { const r = p[0]; let a = 0, cx = 0, cy = 0; for (let i = 0; i < r.length - 1; i++) { const f = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; a += f; cx += (r[i][0] + r[i + 1][0]) * f; cy += (r[i][1] + r[i + 1][1]) * f; } if (Math.abs(a) > ba) { ba = Math.abs(a); best = a ? [cx / (3 * a), cy / (3 * a)] : r[0]; } }
    return best;
  }
  const quantile = (a, q) => { const x = (a.length - 1) * q, i = Math.floor(x); return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (x - i); };

  /* one metric: o = { id, label, title, help, ramp (5 colors), fmt(v) list text, big(v) detail text, unitLo/Hi, rows(d, ctx), sub(d), ranked(d) (default all), badge text } */
  function stat(o) {
    const P = o.id + "-", IDS = [P + "fill", P + "line", P + "label"];
    E.register({
      id: o.id, cat: "earth", label: o.label, title: o.title, kind: "overlay", help: o.help,
      async on(ctx) {
        const map = ctx.map, s = ctx.state;
        baseNames(map, true);
        s.un = [];
        const [shapes, D] = await Promise.all([ctx.getJSON("/data/static/atlas-us-states.json"), ctx.getJSON("/data/static/state-stats.json")]);
        if (!ctx.isOn()) return;
        const M = D.metrics[o.id], names = D.states;
        if (!M) return;
        const src = '<a href="' + M.url + '" target="_blank" rel="noopener">' + M.source.split(",")[0] + "</a> (public domain)";
        const abs = Object.keys(M.d), vals = abs.map((a) => M.d[a].v).sort((a, b) => a - b), lo = vals[0], hi = vals[vals.length - 1];
        /* color stops at the quartiles of the data, so every shade is used; the legend bar follows the same stops */
        const stops = []; [0, 0.25, 0.5, 0.75, 1].forEach((q, i) => { const v = quantile(vals, q); if (!stops.length || v > stops[stops.length - 1][0] + 1e-9) stops.push([v, o.ramp[i]]); });
        if (stops.length < 2) stops.push([stops[0][0] + 1, o.ramp[4]]);
        const fillColor = ["interpolate", ["linear"], ["get", "v"]].concat(stops.flat());
        const grad = "linear-gradient(90deg," + stops.map((x) => x[1] + " " + Math.round(((x[0] - lo) / (hi - lo || 1)) * 100) + "%").join(",") + ")";
        /* rank: 1 = highest; states that share a value share a rank; o.ranked(d) false = not ranked */
        const rk = {}, ranked = abs.filter((a) => (o.ranked ? o.ranked(M.d[a]) : true)).sort((a, b) => M.d[b].v - M.d[a].v);
        ranked.forEach((a, i) => { rk[a] = i && M.d[ranked[i - 1]].v === M.d[a].v ? rk[ranked[i - 1]] : i + 1; });
        const nRank = ranked.length;
        if (!map.getSource(o.id)) {
          map.addSource(o.id, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "Map: " + NE + ", data: " + src });
          map.addLayer({ id: P + "fill", source: o.id, type: "fill", paint: { "fill-color": fillColor, "fill-opacity": hoverOp(o.dim ? ["case", ["==", ["get", "s"], 0], 0.5, 0.88] : 0.88) } }, ctx.firstSymbol());
          map.addLayer({ id: P + "line", source: o.id, type: "line", paint: { "line-color": "#fff", "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.6, 6, 1.4], "line-opacity": 0.9 } }, ctx.firstSymbol());
          map.addSource(o.id + "-pt", { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "" });
          map.addLayer({ id: P + "label", source: o.id + "-pt", type: "symbol", layout: { "text-field": ["step", ["zoom"], ["get", "ab"], 5, ["get", "lab"]], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 2, 9, 6, 14], "text-allow-overlap": false, "symbol-sort-key": ["get", "r"], "text-max-width": 8 }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } });
        }
        show(map, IDS, true);
        const base = shapes.features.filter((f) => M.d[f.properties.ab]).map((f, i) => ({ ab: f.properties.ab, n: names[f.properties.ab] || f.properties.n, geometry: f.geometry, at: labelPoint(f.geometry), id: i }));
        const colorOf = (v) => { let c = stops[0][1]; for (let i = 0; i < stops.length; i++) if (v >= stops[i][0]) c = stops[i][1]; return c; };
        const rankText = (ab) => (rk[ab] ? "#" + rk[ab] + " of " + nRank : "");

        const detail = (b, ll) => {
          const d = M.d[b.ab], rows = o.rows(d, { rank: rk[b.ab], nRank, M, name: b.n, rankText: rankText(b.ab) }).filter((r) => r && r[1] != null && r[1] !== "");
          rows.push(["Data year", o.yearText(M)], ["Source", M.source]);
          return { lngLat: ll, key: o.id + ":" + b.ab, title: b.n, sub: o.big(d.v, d) + (rk[b.ab] ? " · " + rankText(b.ab) : ""), rows, fly: false };
        };
        map.getSource(o.id).setData({ type: "FeatureCollection", features: base.map((b) => ({ type: "Feature", id: b.id, properties: { ab: b.ab, n: b.n, v: M.d[b.ab].v, s: M.d[b.ab].s == null ? 1 : M.d[b.ab].s }, geometry: b.geometry })) });
        map.getSource(o.id + "-pt").setData({ type: "FeatureCollection", features: base.map((b) => ({ type: "Feature", properties: { ab: b.ab, lab: b.n + "\n" + o.fmt(M.d[b.ab].v, M.d[b.ab]), r: rk[b.ab] || 99 }, geometry: { type: "Point", coordinates: b.at } })) });

        /* the list: the nation first, then the states */
        const items = base.map((b) => { const d = M.d[b.ab]; return { id: o.id + ":" + b.ab, lngLat: b.at, badge: b.ab, badgeColor: colorOf(d.v), badgeText: "#000", title: b.n, sub: o.fmt(d.v, d) + (rk[b.ab] ? " · #" + rk[b.ab] : o.subNoRank || ""), detail: () => detail(b, b.at), d, rank: rk[b.ab] || 999 }; });
        if (M.us) items.unshift({ id: o.id + ":US", lngLat: [-98, 39], badge: "US", badgeColor: "#ddd", badgeText: "#000", title: "United States", sub: o.fmt(M.us.v, M.us), nat: true,
          detail: () => ({ lngLat: [-98, 39], key: o.id + ":US", title: "United States", sub: o.big(M.us.v, M.us), rows: o.natRows(M).filter((r) => r && r[1] != null).concat([["Data year", o.yearText(M)], ["Source", M.source]]), fly: false }) });
        const sorter = (f) => (a, b) => (a.nat ? -1 : b.nat ? 1 : f(a, b));
        ctx.setItems(items, { noun: M.us ? "states, DC and US" : "states and DC", empty: "Nothing here", sorts: [
          ["Name", sorter((a, b) => a.title.localeCompare(b.title))],
          ["Value", sorter((a, b) => b.d.v - a.d.v || a.title.localeCompare(b.title))],
          ["Rank", sorter((a, b) => a.rank - b.rank || a.title.localeCompare(b.title))],
        ] });

        /* hover and click */
        let hov = null;
        const move = (e) => { const f = map.queryRenderedFeatures(e.point, { layers: [P + "fill"] })[0]; const id = f ? f.id : null; if (id === hov) return; if (hov !== null) map.setFeatureState({ source: o.id, id: hov }, { hover: false }); hov = id; if (id !== null) map.setFeatureState({ source: o.id, id }, { hover: true }); };
        const leave = () => { if (hov !== null) map.setFeatureState({ source: o.id, id: hov }, { hover: false }); hov = null; };
        map.on("mousemove", move); map.getCanvas().addEventListener("mouseleave", leave);
        s.un.push(() => { map.off("mousemove", move); map.getCanvas().removeEventListener("mouseleave", leave); leave(); });
        s.un.push(ctx.pointer(P + "fill", (e) => { const ab = e.features[0].properties.ab, b = base.find((x) => x.ab === ab); if (b) ctx.detail(detail(b, [e.lngLat.lng, e.lngLat.lat])); }));

        s.bar = ctx.filters([], { readout: true });
        s.bar.readout(o.readout(M), o.yearText(M));
        s.legend = ctx.legend({ key: o.id, lo: (o.legendFmt || o.fmt)(lo, M.d[abs.find((a) => M.d[a].v === lo)]) + (o.unit || ""), hi: (o.legendFmt || o.fmt)(hi, M.d[abs.find((a) => M.d[a].v === hi)]) + (o.unit || ""), grad });
      },
      off(ctx) {
        const s = ctx.state;
        baseNames(ctx.map, false);
        (s.un || []).forEach((f) => f()); s.un = [];
        if (s.bar) { s.bar.remove(); s.bar = null; }
        if (s.legend) { s.legend.remove(); s.legend = null; }
        show(ctx.map, IDS, false);
      },
    });
  }

  const chg = (v) => signed(v, 2, "$") + " per gallon";
  const RAMPS = {
    gas: ["#fff1c9", "#fdc86b", "#f58d3a", "#d84a22", "#8f1d14"],
    wage: ["#e8f5dc", "#aedb9a", "#5cb870", "#22884f", "#0b5a36"],
    col: ["#f1ecfb", "#c9b8ee", "#9a82d9", "#6a4ab8", "#3b2480"],
    tax: ["#e3f5f3", "#a4dcd6", "#5bbab4", "#26908f", "#0d5a62"],
    rent: ["#e6f0fb", "#a9cbef", "#6a9fdc", "#3a6fb8", "#1b3f82"],
  };

  stat({
    id: "gas-prices-state", label: "Gas Prices", title: "Gas Prices by State", help: "Regular gasoline price by state, weekly: click a state for the price, rank and change",
    ramp: RAMPS.gas, dim: true, subNoRank: " · region average", unit: " per gallon",
    ranked: (d) => d.s === 1,
    fmt: (v) => money(v, 2), big: (v) => money(v, 3) + " per gallon",
    readout: (M) => "Regular, week of " + dayText(M.dataDate), yearText: (M) => dayText(M.dataDate),
    rows: (d, c) => [
      ["Price", money(d.v, 3) + " per gallon"],
      ["Basis", d.s ? "State price" : "Region average: " + d.reg],
      ["Rank", d.s ? c.rankText + " states priced" : null],
      ["Week ago", chg(d.wk)], ["Year ago", chg(d.yr)],
    ],
    natRows: (M) => [["Price", money(M.us.v, 3) + " per gallon"], ["Week ago", chg(M.us.wk)], ["Year ago", chg(M.us.yr)]],
  });
  stat({
    id: "min-wage-state", label: "Minimum Wage", title: "Minimum Wage by State", help: "State minimum wage against the federal $7.25: click a state for its rate and rank",
    ramp: RAMPS.wage, unit: " per hour",
    fmt: (v) => money(v, 2), big: (v) => money(v, 2) + " per hour",
    readout: (M) => "Federal " + money(M.federal, 2) + " per hour, as of " + dayText(M.dataDate || ""), yearText: (M) => "Table of " + (M.dataDate || M.dataYear),
    rows: (d, c) => [
      ["Minimum wage", money(d.v, 2) + " per hour"],
      ["State law", d.f === "none" ? "No state minimum wage law (federal applies)" : d.f === "lower" ? money(d.st, 2) + " (below federal, federal applies)" : d.f === "same" ? money(d.st, 2) + " (same as federal)" : money(d.st, 2)],
      ["Over federal", d.v > c.M.federal ? signed(d.v - c.M.federal, 2, "$") : "None"],
      ["Rank", c.rankText],
      ["In 2024", d.y24 == null ? null : money(d.y24, 2)],
    ],
    natRows: (M) => [["Federal minimum", money(M.federal, 2) + " per hour"]],
  });
  stat({
    id: "cost-of-living-state", label: "Cost of Living", title: "Cost of Living by State", help: "Regional price parities, US average = 100: click a state for its index and rank",
    ramp: RAMPS.col, unit: " (US = 100)",
    fmt: (v) => v.toFixed(1), big: (v) => v.toFixed(1) + " (US = 100)",
    readout: (M) => "Price index, US = 100, " + M.dataYear, yearText: (M) => String(M.dataYear),
    rows: (d, c) => [
      ["Price index", d.v.toFixed(1) + " (US = 100)"],
      ["Against the US", signed(d.v - 100, 1) + "%"],
      ["Housing index", d.h.toFixed(1)],
      ["Rank", c.rankText],
    ],
    natRows: () => [["Price index", "100.0"]],
  });
  stat({
    id: "property-tax-state", label: "Property Tax", title: "Property Tax Rates by State", help: "Effective property tax rate by state: click for the rate, rank, median tax and home value",
    ramp: RAMPS.tax, unit: " of home value",
    fmt: (v) => v.toFixed(2) + "%", big: (v) => v.toFixed(2) + "% of home value",
    readout: (M) => "Effective rate, Census ACS 5-year, 2020 to " + M.dataYear, yearText: (M) => "ACS 5-year, 2020-" + M.dataYear,
    rows: (d, c) => [
      ["Effective rate", d.v.toFixed(2) + "%"],
      ["Median tax paid", money(d.tax) + " per year"],
      ["Median home value", money(d.home)],
      ["Rank", c.rankText],
    ],
    natRows: (M) => [["Effective rate", M.us.v.toFixed(2) + "%"], ["Median tax paid", money(M.us.tax) + " per year"], ["Median home value", money(M.us.home)]],
  });
  stat({
    id: "rent-state", label: "Rent", title: "Rent by State", help: "Median gross rent by state: click a state for the rent and rank",
    ramp: RAMPS.rent, unit: " per month",
    fmt: (v) => money(v), big: (v) => money(v) + " per month",
    readout: (M) => "Median rent, Census ACS 5-year, 2020 to " + M.dataYear, yearText: (M) => "ACS 5-year, 2020-" + M.dataYear,
    rows: (d, c) => [
      ["Median rent", money(d.v) + " per month"],
      ["Margin of error", d.moe == null ? null : "±" + money(d.moe)],
      ["Rank", c.rankText],
    ],
    natRows: (M) => [["Median rent", money(M.us.v) + " per month"]],
  });
})();
