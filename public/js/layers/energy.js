/* Energy: power plants of the world, nuclear plants (with status), wind farms and solar farms.
   Data (static files in /data/static/, no live feed), built by pipeline/static/build-energy.mjs:
     energy-plants-us.json    US plants, EIA Form 860 (2025; US government, public domain)
     energy-world.json        plants outside the US (not wind, solar or nuclear): WRI Global Power Plant Database v1.3 (CC BY 4.0, data of 2021)
     energy-world-wind.json / energy-world-solar.json   wind and solar farms outside the US (same database)
     energy-wind-us.json      US wind projects, USGS US Wind Turbine Database (public domain)
     energy-solar-us.json     US large-scale solar, USGS / LBNL Large-Scale Solar PV Database (public domain)
     energy-nuclear.json      nuclear plants with status: US from EIA-860, elsewhere WRI + Wikidata (CC0)
   Every dot is colored by fuel (nuclear: by status) and sized by capacity. With 35,000 dots the map thins by capacity as you zoom: the biggest plants show first, the
   rest appear tier by tier (one map layer per tier, each with its own minzoom), so the globe stays readable and fast. The bar counts every plant that passes the filters.
   Saved in the browser (ctx.store): energy.<layer>.fuel (JSON list), .size, .status.
   The pure helpers at the end are exported for tools/energy.test.mjs (node --test). */
(function () {
  "use strict";
  const nf = (n) => Math.round(n).toLocaleString();
  // 1,056 MW -> "1.1 GW"; 250 -> "250 MW"; 8,400,000 -> "8.4 TW"
  function fmtPower(mw) {
    if (!(mw > 0)) return "";
    if (mw < 10) return (Math.round(mw * 10) / 10).toLocaleString() + " MW";
    if (mw < 1000) return nf(mw) + " MW";
    if (mw < 1e6) return (mw >= 100000 ? nf(mw / 1000) : (Math.round(mw / 100) / 10).toLocaleString()) + " GW";
    return (Math.round(mw / 1e5) / 10).toLocaleString() + " TW";
  }
  // the badge of a list row: 6.8G, 250 (MW)
  const badgeOf = (mw) => (mw >= 1000 ? (Math.round(mw / 100) / 10) + "G" : String(Math.round(mw)));
  // zoom tiers: [[min MW, min zoom], ...] from the biggest down. Tier k holds the plants from tiers[k][0] up to (not including) tiers[k-1][0].
  function tierRanges(tiers) { return tiers.map((t, k) => ({ lo: t[0], hi: k ? tiers[k - 1][0] : Infinity, zoom: t[1] })); }
  // a plant shows at a zoom when its tier has started
  const visibleAt = (mw, tiers, zoom) => tierRanges(tiers).some((t) => mw >= t.lo && mw < t.hi && zoom >= t.zoom);
  // the filter of a row; sel = { k: Set of numbers (empty = all), size: min MW }
  // sel may also carry country ("" = all), yr ([from, to] commissioned years, null = all, so plants of unknown year stay) and set ("on" | "off" = onshore | offshore)
  const passes = (r, sel) => (!sel.k || !sel.k.size || sel.k.has(r.k)) && r.mw >= (sel.size || 0) && (!sel.country || r.country === sel.country) &&
    (!sel.yr || (r.year >= sel.yr[0] && r.year <= sel.yr[1])) && (!sel.set || (sel.set === "off" ? r.off === 1 : r.off !== 1));
  /* the same plant listed twice (a project split over several sites in the source, or in two files): same name, capacity and year, within about 70 km. The first stays; its turbines add up. */
  function dedupe(rows) {
    const seen = new Map(), out = [];
    const turb = (r) => { const t = r.extra && r.extra.find((x) => x[0] === "Turbines"); return t ? Number(String(t[1]).replace(/,/g, "")) || 0 : 0; };
    for (const r of rows) {
      const key = String(r.name).trim().toLowerCase() + "|" + Math.round(r.mw) + "|" + (r.year || 0) + "|" + r.k;
      const list = seen.get(key);
      const twin = list && list.find((q) => Math.abs(q.ll[0] - r.ll[0]) < 0.5 && Math.abs(q.ll[1] - r.ll[1]) < 0.5);
      if (twin) { const t = turb(r); if (t) { const e = twin.extra.find((x) => x[0] === "Turbines"); if (e) e[1] = nf(turb(twin) + t); } continue; }
      if (list) list.push(r); else seen.set(key, [r]);
      out.push(r);
    }
    return out;
  }
  // the country chips: the visitor's usual regions first (US, UK, Japan, Australia, Canada, Germany, France when they have rows), then the biggest others, at most `n`
  function topCountries(rows, n) {
    const c = new Map(); for (const r of rows) if (r.country) c.set(r.country, (c.get(r.country) || 0) + 1);
    const must = ["United States", "United Kingdom", "Japan", "Australia", "Canada", "Germany"].filter((x) => c.has(x));
    const rest = [...c.entries()].filter((e) => !must.includes(e[0])).sort((a, b) => b[1] - a[1]).map((e) => e[0]);
    return must.concat(rest).slice(0, n).sort((a, b) => c.get(b) - c.get(a));
  }
  const SHORT = { "United States": "US", "United Kingdom": "UK" };
  function totals(rows) { let mw = 0; for (const r of rows) mw += r.mw; return { n: rows.length, mw }; }
  const top = (rows, n) => rows.slice().sort((a, b) => b.mw - a.mw).slice(0, n);

  /* ---------- rows of the data files ---------- */
  const FUEL = ["Coal", "Gas", "Oil", "Hydro", "Nuclear", "Wind", "Solar", "Biomass", "Geothermal", "Other"];
  const FUEL_COLOR = ["#495057", "#f08c00", "#8d5524", "#1c7ed6", "#ae3ec9", "#15aabf", "#fcc419", "#2f9e44", "#e64980", "#adb5bd"];
  const STATUS = ["Operating", "Under construction", "Shut down"], STATUS_COLOR = ["#2f9e44", "#f08c00", "#868e96"];
  const STATES = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
    KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
    NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
    WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", DC: "Washington, DC", PR: "Puerto Rico", VI: "US Virgin Islands", AS: "American Samoa", GU: "Guam", MP: "Northern Mariana Islands" };
  const WIND = FUEL.indexOf("Wind"), SOLAR = FUEL.indexOf("Solar");
  const cap = (s) => (s ? s.charAt(0).toUpperCase() + s.slice(1) : "");

  // each parser turns the rows of one file into row objects { name, ll: [lon, lat], mw, k (fuel or status index), year, owner, country, st, src, extra: [[label, value]] }
  const PARSE = {
    // plants: [name, lat, lon, mw, fuel, year, owner, country, state]
    plants: (d, src) => d.rows.map((r) => ({ name: r[0], ll: [r[2], r[1]], mw: r[3], k: r[4], year: r[5] || 0, owner: d.owners[r[6]] || "", country: d.countries[r[7]] || "", st: r[8] || "", off: /off-?shore/i.test(r[0]) ? 1 : 0, src, extra: [] })),
    // wind US: [name, lat, lon, mw, year, owner, state, turbines, hub_height_m, manufacturer, offshore]
    windUS: (d, src) => d.rows.map((r) => ({ name: r[0], ll: [r[2], r[1]], mw: r[3], k: WIND, year: r[4] || 0, owner: d.owners[r[5]] || "", country: "United States", st: r[6] === "NA" ? "" : r[6], off: r[10] ? 1 : 0, src,
      extra: [["Turbines", r[7] ? nf(r[7]) : ""], ["Hub height", r[8] ? nf(r[8]) + " m (" + nf(r[8] * 3.28084) + " ft)" : ""], ["Maker", r[9]], ["Setting", r[10] ? "Offshore" : "Onshore"]] })),
    // solar US: [name, lat, lon, mw_ac, year, owner, state, mw_dc, technology, mounting, area_acres]
    solarUS: (d, src) => d.rows.map((r) => ({ name: r[0], ll: [r[2], r[1]], mw: r[3], k: SOLAR, year: r[4] || 0, owner: d.owners[r[5]] || "", country: "United States", st: r[6], src,
      extra: [["DC capacity", r[7] ? fmtPower(r[7]) : ""], ["Technology", d.words[r[8]]], ["Mounting", cap(d.words[r[9]])], ["Area", r[10] ? nf(r[10]) + " acres (" + nf(r[10] * 0.404686) + " ha)" : ""]] })),
    // nuclear: [name, lat, lon, mw, status, year, owner, country, state, units, closed_year]
    nuclear: (d, src) => d.rows.map((r) => ({ name: r[0], ll: [r[2], r[1]], mw: r[3], k: r[4], year: r[5] || 0, owner: d.owners[r[6]] || "", country: d.countries[r[7]] || "", st: r[8] || "", src,
      extra: [["Units", r[9] ? String(r[9]) : ""], ["Shut down", r[10] ? String(r[10]) : ""]] })),
  };
  const SRC = {
    eia: "US Energy Information Administration, Form EIA-860 (2025)",
    wri: "WRI Global Power Plant Database (2021)",
    wind: "USGS US Wind Turbine Database",
    solar: "USGS Large-Scale Solar PV Database",
    nuclear: "EIA-860 (US); WRI Global Power Plant Database and Wikidata (elsewhere)",
  };

  /* ---------- the four layers ---------- */
  const A = (u, t) => '<a href="' + u + '" target="_blank" rel="noopener">' + t + "</a>";
  const EIA = A("https://www.eia.gov/electricity/data/eia860/", "EIA") + " (public domain)", WRI = A("https://datasets.wri.org/dataset/globalpowerplantdatabase", "WRI Global Power Plant Database") + " (CC BY 4.0)";
  const USGSW = A("https://energy.usgs.gov/uswtdb", "USGS") + " (public domain)", USGSS = A("https://energy.usgs.gov/uspvdb", "USGS and LBNL") + " (public domain)", WD = A("https://www.wikidata.org", "Wikidata") + " (CC0)";
  const D = "/data/static/";
  const SIZE = (list) => [["0", "All"]].concat(list.map((n) => [String(n), n >= 1000 ? n / 1000 + " GW+" : n + " MW+"]));
  const CFG = {
    "power-plants": { noun: "plants", nounOne: "plant", color: FUEL_COLOR, by: "fuel", keys: FUEL, sizes: SIZE([100, 1000]),
      tiers: [[1000, 0], [500, 3.5], [200, 4.5], [60, 5.5], [15, 6.5], [0, 7.5]], labels: [[100, 7], [0, 9]],
      files: [[D + "energy-plants-us.json", "plants", SRC.eia], [D + "energy-world.json", "plants", SRC.wri], [D + "energy-world-wind.json", "plants", SRC.wri], [D + "energy-world-solar.json", "plants", SRC.wri], [D + "energy-nuclear.json", "nuclear", SRC.nuclear, (r) => r.k === 0 && r.country !== "United States", (r) => { r.k = FUEL.indexOf("Nuclear"); r.extra = []; }]],
      attribution: "Plants: " + EIA + ", " + WRI },
    "nuclear-plants": { noun: "plants", nounOne: "plant", color: STATUS_COLOR, by: "status", keys: STATUS, sizes: null,
      tiers: [[0, 0]], labels: [[0, 4.5]],
      files: [[D + "energy-nuclear.json", "nuclear", SRC.nuclear]],
      attribution: "Nuclear plants: " + EIA + ", " + WRI + ", " + WD },
    "wind-farms": { noun: "farms", nounOne: "farm", color: [FUEL_COLOR[WIND]], by: null, keys: ["Wind"], sizes: SIZE([50, 200]),
      tiers: [[200, 0], [100, 3.5], [50, 4.5], [20, 5.5], [0, 6.5]], labels: [[50, 6.5], [0, 8.5]],
      files: [[D + "energy-wind-us.json", "windUS", SRC.wind], [D + "energy-world-wind.json", "plants", SRC.wri, null, (r) => { r.k = 0; r.extra = []; }]],
      attribution: "Wind farms: " + USGSW + ", " + WRI },
    "solar-farms": { noun: "farms", nounOne: "farm", color: [FUEL_COLOR[SOLAR]], by: null, keys: ["Solar"], sizes: SIZE([50, 200]),
      tiers: [[200, 0], [100, 3.5], [50, 4.5], [20, 5.5], [5, 6.5], [0, 7.5]], labels: [[100, 6.5], [0, 8.5]],
      files: [[D + "energy-solar-us.json", "solarUS", SRC.solar], [D + "energy-world-solar.json", "plants", SRC.wri, null, (r) => { r.k = 0; r.extra = []; }]],
      attribution: "Solar farms: " + USGSS + ", " + WRI },
  };
  const HALO = { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 };
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const layerIds = (id) => { const c = CFG[id]; return c.tiers.map((t, k) => id + "-t" + k).concat(c.labels.map((t, k) => id + "-n" + k)); };

  async function energyOn(ctx, id) {
    const C = CFG[id], map = ctx.map, s = ctx.state;
    if (!map.getSource(id)) {
      map.addSource(id, { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: C.attribution });
      const colors = C.color.length === 1 ? C.color[0] : ["match", ["get", "k"]].concat(C.color.reduce((a, c, k) => a.concat([k, c]), []), ["#adb5bd"]);
      const root = ["sqrt", ["get", "mw"]];
      const radius = ["interpolate", ["linear"], ["zoom"], 1, ["min", 20, ["+", 2, ["*", 0.1, root]]], 5, ["min", 24, ["+", 3, ["*", 0.22, root]]], 10, ["min", 28, ["+", 4, ["*", 0.4, root]]]];   // zoom must be the top-level input, so the cap sits inside each stop
      const ranges = tierRanges(C.tiers);
      for (let k = ranges.length - 1; k >= 0; k--) {   // the smallest tier first, so the big plants are drawn on top
        const t = ranges[k];
        map.addLayer({ id: id + "-t" + k, type: "circle", source: id, minzoom: t.zoom, filter: ["all", [">=", ["get", "mw"], t.lo], ["<", ["get", "mw"], t.hi === Infinity ? 1e9 : t.hi]],
          paint: { "circle-radius": radius, "circle-color": colors, "circle-opacity": 0.88, "circle-stroke-color": "#000", "circle-stroke-width": 1, "circle-stroke-opacity": 0.8 } });
      }
      C.labels.forEach((l, k) => map.addLayer({ id: id + "-n" + k, type: "symbol", source: id, minzoom: l[1], filter: k ? ["<", ["get", "mw"], C.labels[k - 1][0]] : [">=", ["get", "mw"], l[0]],
        layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true, "text-max-width": 9 }, paint: HALO }));
      // the second label layer takes what the first does not (below its MW), so a name is never drawn twice
      if (C.labels.length > 1) map.setFilter(id + "-n1", ["all", ["<", ["get", "mw"], C.labels[0][0]], [">=", ["get", "mw"], C.labels[1][0]]]);
    }
    show(map, layerIds(id), true);
    s.un = [];
    const rows = [];
    const parts = await Promise.all(C.files.map((f) => ctx.getJSON(f[0])));
    if (!ctx.isOn()) return;
    C.files.forEach((f, n) => { let list = PARSE[f[1]](parts[n], f[2]); if (f[3]) list = list.filter(f[3]); if (f[4]) list.forEach(f[4]); list.forEach((r) => rows.push(r)); });
    const all0 = rows.splice(0, rows.length), kept = dedupe(all0);
    kept.forEach((r) => rows.push(r));
    rows.forEach((r, i) => { r.i = i; });

    const saved = (key, dflt) => ctx.store.get("energy." + id + "." + key, dflt);
    let ks = new Set();
    try { ks = new Set(JSON.parse(saved(C.by === "status" ? "status" : "fuel", "[]")).map(Number).filter((n) => n >= 0 && n < C.keys.length)); } catch (e) { ks = new Set(); }
    let size = C.sizes ? Number(saved("size", "0")) : 0;
    if (C.sizes && !C.sizes.some((o) => Number(o[0]) === size)) size = 0;
    let bar = null, country = saved("country", ""), yr = null, setting = "";
    if (country && !rows.some((r) => r.country === country)) country = "";
    const years = rows.map((r) => r.year).filter((y) => y > 0), y0 = years.length ? Math.min(...years) : 1900, y1 = years.length ? Math.max(...years) : new Date().getFullYear();

    const where = (r) => [r.st ? STATES[r.st] || r.st : "", r.country].filter(Boolean).join(", ");
    const detailOf = (r, ll) => ({
      lngLat: ll || r.ll, key: id + ":" + r.i, title: r.name,
      sub: [C.by === "status" ? STATUS[r.k] : C.by === "fuel" ? FUEL[r.k] : "", fmtPower(r.mw), where(r)].filter(Boolean).join(" · "),
      rows: [["Capacity", r.mw > 0 ? fmtPower(r.mw) : "Not listed"], C.by === "status" ? ["Status", STATUS[r.k]] : C.by === "fuel" ? ["Fuel", FUEL[r.k]] : null, ["Owner", r.owner], ["Commissioned", r.year ? String(r.year) : ""]]
        .concat(r.extra, [["State", r.st ? STATES[r.st] || r.st : ""], ["Country", r.country], ["Source", r.src]]).filter((x) => x && x[1] !== "" && x[1] !== undefined),
    });
    const sel = () => ({ k: ks, size, country, yr, set: setting });
    function draw() {
      const list = rows.filter((r) => passes(r, sel()));
      map.getSource(id).setData({ type: "FeatureCollection", features: list.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: r.ll }, properties: { i: r.i, mw: r.mw, k: r.k, n: r.name } })) });
      const big = top(list, 300);
      ctx.setItems(big.map((r) => ({ id: id + ":" + r.i, lngLat: r.ll, badge: badgeOf(r.mw), badgeColor: C.color[C.color.length === 1 ? 0 : r.k], title: r.name, sub: [C.by === "status" ? STATUS[r.k] : C.by === "fuel" ? FUEL[r.k] : "", fmtPower(r.mw), where(r)].filter(Boolean).join(" · "), detail: () => detailOf(r), r })),
        { noun: list.length > 300 ? "largest " + C.noun : C.noun, empty: "Nothing here", sorts: [["Capacity", (a, b) => b.r.mw - a.r.mw], ["Name", (a, b) => a.title.localeCompare(b.title)], ["Country", (a, b) => a.r.country.localeCompare(b.r.country) || b.r.mw - a.r.mw], ["Newest", (a, b) => (b.r.year || 0) - (a.r.year || 0)]] });
      if (!bar) return;
      if (C.by === "status") {
        const c = [0, 1, 2].map((k) => list.filter((r) => r.k === k).length), live = totals(list.filter((r) => r.k === 0));
        bar.readout([c[0] ? "<b>" + nf(c[0]) + "</b>&nbsp;operating" : "", c[1] ? "<b>" + nf(c[1]) + "</b>&nbsp;building" : "", c[2] ? "<b>" + nf(c[2]) + "</b>&nbsp;shut&nbsp;down" : "", live.mw ? "<b>" + fmtPower(live.mw).replace(" ", "&nbsp;") + "</b>" : ""].filter(Boolean).join("&nbsp;·&nbsp;") || "Nothing here");
      } else { const t = totals(list); bar.readout("<b>" + nf(t.n) + "</b>&nbsp;" + (t.n === 1 ? C.nounOne : C.noun) + (t.mw ? "&nbsp;·&nbsp;<b>" + fmtPower(t.mw).replace(" ", "&nbsp;") + "</b>" : "")); }
    }
    const groups = [];
    if (C.by) groups.push({ key: C.by, label: C.by === "status" ? "Status" : "Fuel", multi: true, value: [...ks].map(String), options: C.keys.map((n, k) => [String(k), C.by === "status" ? (k === 1 ? "Building" : n) : n, { color: C.color[k], title: n }]),
      onChange: (v, on, all) => { ks = new Set(all[C.by].map(Number)); ctx.store.set("energy." + id + "." + (C.by === "status" ? "status" : "fuel"), JSON.stringify([...ks])); draw(); } });
    if (C.sizes) groups.push({ key: "size", label: "Size", value: String(size), options: C.sizes, onChange: (v) => { size = Number(v); ctx.store.set("energy." + id + ".size", v); draw(); } });
    if (id === "wind-farms") groups.push({ key: "set", label: "Onshore or offshore", value: "", options: [["", "All"], ["on", "Onshore"], ["off", "Offshore", { title: "Offshore where the source says so: the US database and farm names" }]], onChange: (v) => { setting = v; draw(); } });
    const cList = topCountries(rows, 9);
    groups.push({ key: "country", label: "Country", value: country, options: [["", "All"]].concat(cList.map((n) => [n, SHORT[n] || n, { title: n }])), onChange: (v) => { country = v; ctx.store.set("energy." + id + ".country", v); draw(); } });
    bar = ctx.filters(groups, { readout: true });
    s.bar = bar;
    // the year commissioned: plants with no year in the source show while the range is whole
    s.range = ctx.range({ min: y0, max: y1, value: [y0, y1], label: "Year commissioned (plants with no year show until you narrow it)", from: "First year", to: "Last year", fmt: String, sub: (a, b) => (a === y0 && b === y1 ? "" : a === b ? "1 year" : b - a + 1 + " years"),
      onChange: (v, final) => { yr = v[0] === y0 && v[1] === y1 ? null : v; if (final) draw(); else if (map.getSource(id)) { clearTimeout(s.rt); s.rt = setTimeout(draw, 120); } } });
    const ro = bar.el.querySelector(".readout"); if (ro) { ro.style.overflowWrap = "normal"; }   // the count wraps between words, never inside a number
    const click = (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(Object.assign(detailOf(r, e.features[0].geometry.coordinates), { fly: false })); };
    C.tiers.forEach((t, k) => s.un.push(ctx.pointer(id + "-t" + k, click)));
    draw();
  }
  function energyOff(ctx, id) {
    const s = ctx.state;
    (s.un || []).forEach((f) => f()); s.un = [];
    if (s.bar) { s.bar.remove(); s.bar = null; }
    if (s.range) { s.range.destroy(); s.range = null; }
    clearTimeout(s.rt);
    show(ctx.map, layerIds(id), false);
  }

  const E = typeof window !== "undefined" ? window.Earthdar : null;
  if (E) {
    E.register({ id: "power-plants", cat: "earth", label: "Power Plants", title: "Power Plants Map", kind: "points", help: "Power plants of the world, colored by fuel and sized by capacity: filter by fuel or size, click one for its owner, capacity and year", on: (ctx) => energyOn(ctx, "power-plants"), off: (ctx) => energyOff(ctx, "power-plants") });
    E.register({ id: "nuclear-plants", cat: "earth", label: "Nuclear Plants", title: "Nuclear Power Plants Map", kind: "points", help: "Nuclear power plants worldwide: operating, under construction and shut down", on: (ctx) => energyOn(ctx, "nuclear-plants"), off: (ctx) => energyOff(ctx, "nuclear-plants") });
    E.register({ id: "wind-farms", cat: "earth", label: "Wind Farms", title: "Wind Farms Map", kind: "points", help: "Wind farms of the world sized by capacity: click one for its owner, capacity, turbines and year", on: (ctx) => energyOn(ctx, "wind-farms"), off: (ctx) => energyOff(ctx, "wind-farms") });
    E.register({ id: "solar-farms", cat: "earth", label: "Solar Farms", title: "Solar Farms Map", kind: "points", help: "Solar farms of the world sized by capacity: click one for its owner, capacity and year", on: (ctx) => energyOn(ctx, "solar-farms"), off: (ctx) => energyOff(ctx, "solar-farms") });
  }
  // for tools/energy.test.mjs
  if (typeof module !== "undefined" && module.exports) module.exports = { dedupe, topCountries, fmtPower, badgeOf, tierRanges, visibleAt, passes, totals, top, PARSE, CFG, FUEL, STATUS };
})();
