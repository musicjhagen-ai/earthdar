/* Three world maps, one country choropleth each: currencies with live exchange rates, prices against the US, US travel advisories.
   Shapes: atlas-countries.json (Natural Earth, public domain). Data:
     currency-map        /data/static/currencies.json (ISO 4217 codes and names by country, built by pipeline/static/build-currencies.mjs) + /api/fx, the European Central Bank
                         daily reference rates (the Worker route src/worldstats.js; free reuse with credit "European Central Bank")
     cost-of-living-world /data/static/world-prices.json (World Bank, World Development Indicators, household consumption price level index, CC BY 4.0, built by
                         pipeline/static/build-world-prices.mjs), shown as prices against the US = 100
     travel-advisories   /api/advisories, the US State Department travel advisories (public domain US government work; the Worker route src/worldstats.js)
   Every figure is downloaded, none is estimated. */
(function () {
  "use strict";
  const E = window.Earthdar;
  if (!E) return;
  const NE = '<a href="https://www.naturalearthdata.com" target="_blank" rel="noopener">Natural Earth</a> (public domain)';
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const dayText = (iso) => { const m = /^(\d{4})-(\d\d)-(\d\d)/.exec(iso || ""); return m ? MON[+m[2] - 1] + " " + +m[3] + ", " + m[1] : iso || ""; };
  const hoverOp = (dim) => ["case", ["boolean", ["feature-state", "hover"], false], 0.98, ["case", ["==", ["get", "dim"], 1], dim, 0.86]];
  const WB_ALIAS = { PSE: "PSX", SSD: "SDS", XKX: "KOS" };            // World Bank codes that the atlas spells differently
  const ADV_ALIAS = { XKS: "KOS", SSD: "SDS", XGZ: "PSX", XWB: "PSX" };  // State Department codes likewise (Gaza and the West Bank both land on Palestine)
  const NO_SHAPE = new Set(["ATA", "KAS"]);                            // Antarctica and the Siachen Glacier are left off these maps
  const NO_DATA = "#cfd3d8";
  const quantile = (a, q) => { const x = (a.length - 1) * q, i = Math.floor(x); return a[i] + (a[Math.min(i + 1, a.length - 1)] - a[i]) * (x - i); };
  const sig = (n) => { const a = Math.abs(n); const d = a >= 1000 ? 0 : a >= 100 ? 1 : a >= 10 ? 2 : a >= 1 ? 3 : a >= 0.1 ? 4 : 5; return n.toLocaleString(undefined, { minimumFractionDigits: Math.min(d, 2), maximumFractionDigits: d }); };

  /* the bounds-center of a shape, inside its biggest part (for the list and the opened card) */
  function labelPoint(g) {
    const ps = g.type === "Polygon" ? [g.coordinates] : g.coordinates; let best = null, ba = -1;
    for (const p of ps) { const r = p[0]; let a = 0, cx = 0, cy = 0; for (let i = 0; i < r.length - 1; i++) { const f = r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; a += f; cx += (r[i][0] + r[i + 1][0]) * f; cy += (r[i][1] + r[i + 1][1]) * f; } if (Math.abs(a) > ba) { ba = Math.abs(a); best = a ? [cx / (3 * a), cy / (3 * a)] : r[0]; } }
    return best;
  }

  /* One choropleth. o = { id, dim (opacity of shapes outside the filter), attribution, base(ctx, shapes) -> fills the per-country records,
     paint(rec) -> color, inGroup(rec, key) }. Returns { refresh(key), off() }. Records: { iso, n, at, geometry, id, ... }. */
  function mount(ctx, o, recs) {
    const map = ctx.map, id = o.id, P = id + "-", IDS = [P + "fill", P + "line"];
    const feats = (key) => recs.map((r) => ({ type: "Feature", id: r.id, properties: { iso: r.iso, col: o.paint(r), dim: key && key !== "all" && !o.inGroup(r, key) ? 1 : 0 }, geometry: r.geometry }));
    if (!map.getSource(id)) {
      map.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: o.attribution });
      map.addLayer({ id: P + "fill", source: id, type: "fill", paint: { "fill-color": ["get", "col"], "fill-opacity": hoverOp(o.dim) } }, ctx.firstSymbol());
      map.addLayer({ id: P + "line", source: id, type: "line", paint: { "line-color": "#fff", "line-width": ["interpolate", ["linear"], ["zoom"], 1, 0.4, 6, 1.2], "line-opacity": 0.85 } }, ctx.firstSymbol());
    }
    IDS.forEach((i) => map.setLayoutProperty(i, "visibility", "visible"));
    map.getSource(id).setData({ type: "FeatureCollection", features: feats("all") });
    let hov = null;
    const move = (e) => { const f = map.queryRenderedFeatures(e.point, { layers: [P + "fill"] })[0]; const i = f ? f.id : null; if (i === hov) return; if (hov !== null) map.setFeatureState({ source: id, id: hov }, { hover: false }); hov = i; if (i !== null) map.setFeatureState({ source: id, id: i }, { hover: true }); };
    const leave = () => { if (hov !== null) map.setFeatureState({ source: id, id: hov }, { hover: false }); hov = null; };
    map.on("mousemove", move); map.getCanvas().addEventListener("mouseleave", leave);
    const un = [() => { map.off("mousemove", move); map.getCanvas().removeEventListener("mouseleave", leave); leave(); }];
    un.push(ctx.pointer(P + "fill", (e) => { const r = recs[e.features[0].id]; if (r) o.open(r, [e.lngLat.lng, e.lngLat.lat]); }));
    return { refresh: (key) => map.getSource(id) && map.getSource(id).setData({ type: "FeatureCollection", features: feats(key) }), off() { un.forEach((f) => f()); IDS.forEach((i) => map.getLayer(i) && map.setLayoutProperty(i, "visibility", "none")); } };
  }
  const records = (shapes, keep) => shapes.features.filter((f) => !NO_SHAPE.has(f.properties.iso) && (!keep || keep(f.properties.iso))).map((f, i) => ({ iso: f.properties.iso, n: f.properties.n, at: labelPoint(f.geometry), geometry: f.geometry, id: i }));
  const counted = (s, o) => { s.un = [o]; return o; };
  function teardown(ctx) {
    const s = ctx.state;
    (s.un || []).forEach((m) => m.off && m.off()); s.un = [];
    if (s.bar) { s.bar.remove(); s.bar = null; }
    if (s.legend) { s.legend.remove(); s.legend = null; }
  }

  /* ---------------- currencies and exchange rates ---------------- */
  const CUR_COL = { EUR: "#3b6fd4", USD: "#3aa35c", XOF: "#e3a22b", XAF: "#c9791d", GBP: "#c2437a", XCD: "#8e5bc4", AUD: "#20a7b5", XPF: "#e2674a" };
  const SHARED = "#7f8fa6", OWN = "#d6bd8c";
  const LABEL_N = { EUR: "Euro", USD: "US dollar" };
  let FX = null;   // the ECB rates once loaded: { date, rates }
  const fxLoad = (ctx) => FX ? Promise.resolve(FX) : ctx.getJSON("/api/fx").then((j) => (FX = j && j.rates ? j : null)).catch(() => null);
  /* 1 unit of `a` in `b` through the euro, null when the ECB has no rate for either */
  const cross = (a, b) => { if (!FX) return null; const ra = a === "EUR" ? 1 : FX.rates[a], rb = b === "EUR" ? 1 : FX.rates[b]; return ra && rb ? rb / ra : null; };

  E.register({
    id: "currency-map", cat: "earth", label: "Currencies", title: "Currency Map", kind: "overlay", help: "Every country's currency: click a country for its code and the exchange rate",
    async on(ctx) {
      const s = ctx.state, esc = ctx.esc;
      const [shapes, C, fx] = await Promise.all([ctx.getJSON("/data/static/atlas-countries.json"), ctx.getJSON("/data/static/currencies.json"), fxLoad(ctx)]);
      if (!ctx.isOn()) return;
      const users = {}; Object.values(C.countries).forEach((c) => { if (c) users[c] = (users[c] || 0) + 1; });
      const codeOf = (iso) => C.countries[iso];
      const colorOf = (code) => !code ? NO_DATA : CUR_COL[code] || (users[code] > 1 ? SHARED : OWN);
      const groupOf = (code) => !code ? "none" : code === "EUR" ? "eur" : code === "USD" ? "usd" : code === "XOF" || code === "XAF" ? "cfa" : users[code] > 1 ? "shared" : "own";
      const recs = records(shapes, (iso) => iso in C.countries);
      const nameOf = (code) => (code ? C.currencies[code].n : "");
      const rateRows = (code) => {
        if (!code) return [["Currency", "None of its own"], ["Exchange rate", "None"]];
        const rows = [["Currency", nameOf(code)], ["Code", code]];
        if (!C.currencies[code].ecb) rows.push(["Exchange rate", "No ECB rate for this currency"]);
        else if (!FX) rows.push(["Exchange rate", "Unavailable right now"]);
        else {
          if (code !== "USD") rows.push(["In US dollars", "1 " + code + " = " + sig(cross(code, "USD")) + " USD"]);
          if (code !== "EUR") rows.push(["In euros", "1 " + code + " = " + sig(cross(code, "EUR")) + " EUR"]);
          if (code === "USD") rows.push(["In US dollars", "1 USD = 1 USD"]);
          rows.push(["Rates of", dayText(FX.date)]);
        }
        const n = users[code]; if (n > 1) rows.push(["Used in", n + " countries and territories"]);
        return rows;
      };
      /* the converter: amount, from, to, in the card */
      const converter = (code) => (el) => {
        if (!FX) return;
        const list = ["EUR"].concat(Object.keys(FX.rates)).filter((c, i, a) => a.indexOf(c) === i && C.currencies[c]).sort();
        const from0 = code && C.currencies[code].ecb ? code : "USD", to0 = from0 === "USD" ? "EUR" : "USD";
        const opts = (sel) => list.map((c) => "<option value=\"" + c + "\"" + (c === sel ? " selected" : "") + ">" + c + " " + esc(C.currencies[c].n) + "</option>").join("");
        const st = "font:inherit;color:inherit;background:transparent;border:1px solid rgba(128,128,128,.45);border-radius:8px;padding:6px 8px;min-width:0;box-sizing:border-box;";
        el.innerHTML = '<div style="display:grid;gap:8px;margin-top:10px"><input type="number" inputmode="decimal" min="0" step="any" value="1" aria-label="Amount" data-a style="' + st + 'width:100%">' +
          '<select aria-label="From" data-f style="' + st + 'width:100%">' + opts(from0) + '</select><select aria-label="To" data-t style="' + st + 'width:100%">' + opts(to0) + '</select>' +
          '<div data-r style="font-weight:600;line-height:1.35" aria-live="polite"></div></div>';
        const a = el.querySelector("[data-a]"), f = el.querySelector("[data-f]"), t = el.querySelector("[data-t]"), r = el.querySelector("[data-r]");
        const calc = () => { const x = parseFloat(a.value), k = cross(f.value, t.value); r.textContent = Number.isFinite(x) && k ? sig(x) + " " + f.value + " = " + sig(x * k) + " " + t.value : ""; };
        [a, f, t].forEach((n) => n.addEventListener("input", calc)); calc();
      };
      const open = (r, ll) => {
        const code = codeOf(r.iso), name = code ? nameOf(code) : C.none[r.iso] || "No currency of its own";
        ctx.detail({ lngLat: ll, key: "currency-map:" + r.iso, title: r.n, sub: code ? name + " · " + code : name, rows: rateRows(code).concat([["Source", "ISO 4217; European Central Bank"]]), render: code && C.currencies[code].ecb ? converter(code) : (code ? converter(null) : undefined), fly: false });
      };
      const m = counted(s, mount(ctx, { id: "currency-map", dim: 0.18, attribution: "Map: " + NE + ", rates: European Central Bank", paint: (r) => colorOf(codeOf(r.iso)), inGroup: (r, k) => groupOf(codeOf(r.iso)) === k, open }, recs));
      const rateSub = (code, base) => (FX && code !== base && C.currencies[code].ecb && cross(code, base) ? " · 1 " + code + " = " + sig(cross(code, base)) + " " + base : "");
      const mkItems = (base) => recs.map((r) => { const code = codeOf(r.iso); return { id: "currency-map:" + r.iso, lngLat: r.at, badge: code || "-", badgeColor: colorOf(code), title: r.n, sub: code ? nameOf(code) + rateSub(code, base) : C.none[r.iso] || "No currency", detail: () => { const c = code, name = c ? nameOf(c) : C.none[r.iso] || "No currency of its own"; return { lngLat: r.at, key: "currency-map:" + r.iso, title: r.n, sub: c ? name + " · " + c : name, rows: rateRows(c).concat([["Source", "ISO 4217; European Central Bank"]]), render: c ? converter(c) : undefined, fly: false }; }, code: code || "~" }; });
      let base = ctx.store.get("currency.base", "USD"); if (!["USD", "EUR", "GBP", "JPY", "AUD", "CAD"].includes(base)) base = "USD";
      const setList = () => ctx.setItems(mkItems(base), { noun: "countries", empty: "Nothing here", sorts: [["Name", (a, b) => a.title.localeCompare(b.title)], ["Code", (a, b) => a.code.localeCompare(b.code) || a.title.localeCompare(b.title)]] });
      setList();
      s.bar = ctx.filters([{ key: "g", label: "Currency group", value: "all", options: [["all", "All"], ["eur", "Euro", { color: CUR_COL.EUR }], ["usd", "US dollar", { color: CUR_COL.USD }], ["cfa", "CFA franc", { color: CUR_COL.XOF }], ["shared", "Shared", { color: SHARED, title: "A currency used by several countries, other than the euro, US dollar and CFA franc" }], ["own", "Own currency", { color: OWN }]], onChange: (v) => m.refresh(v) },
        { key: "base", label: "Rates in the list", value: base, options: ["USD", "EUR", "GBP", "JPY", "AUD", "CAD"].map((c) => [c, c]), onChange: (v) => { base = v; ctx.store.set("currency.base", v); setList(); } }], { readout: true });
      s.bar.readout(fx ? "ECB rates of " + dayText(fx.date) : "Rates unavailable", "European Central Bank euro foreign exchange reference rates");
      if (!fx) ctx.notice("Exchange rates are unavailable right now");
    },
    off(ctx) { teardown(ctx); },
  });

  /* ---------------- prices against the US ---------------- */
  const COL_RAMP = ["#f1ecfb", "#c9b8ee", "#9a82d9", "#6a4ab8", "#3b2480"];
  E.register({
    id: "cost-of-living-world", cat: "earth", label: "Cost of Living", title: "Cost of Living by Country", kind: "overlay", help: "Price levels against the US = 100: click a country for its index and rank",
    async on(ctx) {
      const s = ctx.state;
      const [shapes, W] = await Promise.all([ctx.getJSON("/data/static/atlas-countries.json"), ctx.getJSON("/data/static/world-prices.json")]);
      if (!ctx.isOn()) return;
      const D = {}; for (const [k, v] of Object.entries(W.d)) D[WB_ALIAS[k] || k] = v;
      const recs = records(shapes, (iso) => D[iso]);
      const order = Object.keys(D).sort((a, b) => D[b].v - D[a].v), rk = {};
      order.forEach((i, n) => { rk[i] = n && D[order[n - 1]].v === D[i].v ? rk[order[n - 1]] : n + 1; });
      const N = order.length, vals = Object.values(D).map((x) => x.v).sort((a, b) => a - b), lo = vals[0], hi = vals[vals.length - 1];
      const stops = []; [0, 0.25, 0.5, 0.75, 1].forEach((q, i) => { const v = quantile(vals, q); if (!stops.length || v > stops[stops.length - 1][0] + 1e-9) stops.push([v, COL_RAMP[i]]); });
      const colorOf = (v) => { let c = stops[0][1]; for (let i = 0; i < stops.length; i++) if (v >= stops[i][0]) c = stops[i][1]; return c; };
      const grad = "linear-gradient(90deg," + stops.map((x) => x[1] + " " + Math.round(((x[0] - lo) / (hi - lo || 1)) * 100) + "%").join(",") + ")";
      const vsUs = (v) => v === 100 ? "Same as the US" : Math.abs(v - 100).toFixed(0) + "% " + (v < 100 ? "cheaper" : "pricier") + " than the US";
      const detail = (r, ll) => { const d = D[r.iso]; return { lngLat: ll, key: "cost-of-living-world:" + r.iso, title: r.n, sub: d.v.toFixed(1) + " (US = 100) · #" + rk[r.iso] + " of " + N, rows: [["Prices vs the US", d.v.toFixed(1) + " (US = 100)"], ["Against the US", vsUs(d.v)], ["Rank", "#" + rk[r.iso] + " of " + N + " (1 = priciest)"], ["Data year", String(d.y)], ["Source", "World Bank, WDI (CC BY 4.0)"]], link: { href: W.url, label: "World Bank" }, fly: false }; };
      counted(s, mount(ctx, { id: "cost-of-living-world", dim: 0.18, attribution: 'Map: ' + NE + ', data: <a href="' + W.url + '" target="_blank" rel="noopener">World Bank</a> (CC BY 4.0)', paint: (r) => colorOf(D[r.iso].v), inGroup: () => true, open: (r, ll) => ctx.detail(detail(r, ll)) }, recs));
      ctx.setItems(recs.map((r) => ({ id: "cost-of-living-world:" + r.iso, lngLat: r.at, badge: String(rk[r.iso]), badgeColor: colorOf(D[r.iso].v), title: r.n, sub: D[r.iso].v.toFixed(1) + " (US = 100) · prices of " + D[r.iso].y, detail: () => detail(r, r.at), d: D[r.iso], rank: rk[r.iso] })),
        { noun: "countries", empty: "Nothing here", sorts: [["Rank", (a, b) => a.rank - b.rank || a.title.localeCompare(b.title)], ["Name", (a, b) => a.title.localeCompare(b.title)]] });
      s.bar = ctx.filters([], { readout: true });
      s.bar.readout("Price index, US = 100", "Price level of household consumption against the US, World Bank");
      s.legend = ctx.legend({ key: "cost-of-living-world", lo: lo.toFixed(0) + " index", hi: hi.toFixed(0) + " (US = 100)", grad });
    },
    off(ctx) { teardown(ctx); },
  });

  /* ---------------- US travel advisories ---------------- */
  const LEVEL_COL = { 1: "#34a08a", 2: "#f2c744", 3: "#ef8a2b", 4: "#c8281e" };
  const LEVEL_SHORT = { 1: "Normal", 2: "Caution", 3: "Reconsider", 4: "Do not travel" };
  const LEVEL_TXT = { 1: "Exercise Normal Precautions", 2: "Exercise Increased Caution", 3: "Reconsider Travel", 4: "Do Not Travel" };
  E.register({
    id: "travel-advisories", cat: "earth", label: "Travel Advisories", title: "Travel Advisories", kind: "overlay", help: "The US government's travel advice, level 1 to 4: click a country for the advisory",
    async on(ctx) {
      const s = ctx.state, esc = ctx.esc;
      const [shapes, A] = await Promise.all([ctx.getJSON("/data/static/atlas-countries.json"), ctx.getJSON("/api/advisories").catch(() => null)]);
      if (!ctx.isOn()) return;
      if (!A || !A.items) { ctx.notice("Travel advisories are unavailable right now"); return; }
      const by = {};   // atlas code -> { level, main, parts[] }
      for (const it of A.items) {
        const iso = ADV_ALIAS[it.iso] || it.iso, e = by[iso] || (by[iso] = { parts: [] });
        e.parts.push(it); if (!e.main || it.level > e.main.level) e.main = it;
      }
      const recs = records(shapes);
      const lvl = (r) => (by[r.iso] ? by[r.iso].main.level : 0);
      const detail = (r, ll) => {
        const e = by[r.iso];
        if (!e) return { lngLat: ll, key: "travel-advisories:" + r.iso, title: r.n, sub: "No US advisory", rows: [["Advice of", "US Department of State"], ["Level", "None listed"], ["Source", "US Department of State"]], fly: false };
        const a = e.main, rows = [["Advice of", "US Department of State (the US government)"], ["Level", a.level + ": " + a.label]];
        if (e.parts.length > 1) e.parts.forEach((p) => rows.push([p.name, "Level " + p.level]));
        rows.push(["Issued", dayText(a.date)], ["Source", "US Department of State"]);
        return { lngLat: ll, key: "travel-advisories:" + r.iso, title: r.n, sub: "Level " + a.level + ": " + a.label, rows, body: a.text ? '<p style="margin:10px 0 0;line-height:1.45">' + esc(a.text) + "</p>" : "", link: { href: a.url, label: "Official advisory" }, fly: false };
      };
      const m = counted(s, mount(ctx, { id: "travel-advisories", dim: 0.18, attribution: "Map: " + NE + ", advisories: US Department of State (public domain)", paint: (r) => LEVEL_COL[lvl(r)] || NO_DATA, inGroup: (r, k) => String(lvl(r)) === k, open: (r, ll) => ctx.detail(detail(r, ll)) }, recs));
      const withAdv = recs.filter((r) => by[r.iso]);
      ctx.setItems(withAdv.map((r) => ({ id: "travel-advisories:" + r.iso, lngLat: r.at, badge: String(lvl(r)), badgeColor: LEVEL_COL[lvl(r)], badgeText: lvl(r) === 1 || lvl(r) === 4 ? "#fff" : "#000", title: r.n, sub: LEVEL_TXT[lvl(r)] + (by[r.iso].main.date ? " · " + dayText(by[r.iso].main.date) : ""), detail: () => detail(r, r.at), level: lvl(r), date: by[r.iso].main.date })),
        { noun: "countries", empty: "Nothing here", sorts: [["Level", (a, b) => b.level - a.level || a.title.localeCompare(b.title)], ["Name", (a, b) => a.title.localeCompare(b.title)], ["Issued", (a, b) => (b.date || "").localeCompare(a.date || "") || a.title.localeCompare(b.title)]] });
      const count = (k) => withAdv.filter((r) => String(lvl(r)) === k).length;
      s.bar = ctx.filters([{ key: "lv", label: "Advisory level", value: "all", options: [["all", "All"]].concat([1, 2, 3, 4].map((n) => [String(n), n + " " + LEVEL_SHORT[n], { color: LEVEL_COL[n], title: "Level " + n + ", " + LEVEL_TXT[n] + ": " + count(String(n)) + " countries" }])), onChange: (v) => m.refresh(v) }], { readout: true });
      s.legend = ctx.legend({ key: "travel-advisories", lo: "1 Normal", hi: "4 Do not travel", grad: "linear-gradient(90deg," + [1, 2, 3, 4].map((n, i) => LEVEL_COL[n] + " " + i * 25 + "%," + LEVEL_COL[n] + " " + (i + 1) * 25 + "%").join(",") + ")" });
      s.bar.readout("US State Dept", "US government travel advice, updated " + dayText(A.updated));
    },
    off(ctx) { teardown(ctx); },
  });
})();
