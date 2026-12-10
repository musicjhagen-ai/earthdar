/* Hazard history: every US tornado since 1950 and the storm reports (tornado, hail, wind) of every year that has files (storm-reports-years.json).
   Data (static files in /data/static/, no live feed), built by pipeline/static/build-hazardhistory.mjs from the NOAA Storm Prediction Center severe weather database (public domain):
     tornado-history-<decade>s.json         one file per decade, rows of numbers: [ymd, rating, start lat, start lon, end lat - start lat, end lon - start lon (hundredths of a degree, 0 0 = no end point),
                                              length (tenths of a mile), width (yards), injuries, deaths, state index]; rating -9 = not rated
     storm-reports-<year>-<tornado|hail|wind>.json   rows: [ymd, hhmm, lat, lon, magnitude, injuries, deaths, state index, measured]; magnitude = EF (tornado), hundredths of an inch (hail), knots (wind, 0 = not given)
   The tornado page loads every decade and draws the chosen decades and ratings: a dot at each start point, and from zoom 4 (strong) or 6 (weak) the track as a line from start to end.
   Filtering sets map filters (the data is sent to the map once), so a click on a chip is instant. The storm reports thin by severity as you zoom (one map layer per tier).
   Chips with nothing on mean all. Saved in the browser (ctx.store): hazard.tornado.dec / .ef (JSON lists), hazard.reports.type / .mo / .year / .state / .days (the date range as [first day, last day] of the year).
   The pure helpers at the end are exported for tools/hazardhistory.test.mjs (node --test). */
(function () {
  "use strict";
  const nf = (n) => Math.round(n).toLocaleString();
  const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
  const MONTHS_LONG = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  const STATE_NAME = { AL: "Alabama", AK: "Alaska", AZ: "Arizona", AR: "Arkansas", CA: "California", CO: "Colorado", CT: "Connecticut", DE: "Delaware", DC: "Washington, DC", FL: "Florida", GA: "Georgia", HI: "Hawaii", ID: "Idaho", IL: "Illinois", IN: "Indiana", IA: "Iowa", KS: "Kansas",
    KY: "Kentucky", LA: "Louisiana", ME: "Maine", MD: "Maryland", MA: "Massachusetts", MI: "Michigan", MN: "Minnesota", MS: "Mississippi", MO: "Missouri", MT: "Montana", NE: "Nebraska", NV: "Nevada", NH: "New Hampshire", NJ: "New Jersey", NM: "New Mexico",
    NY: "New York", NC: "North Carolina", ND: "North Dakota", OH: "Ohio", OK: "Oklahoma", OR: "Oregon", PA: "Pennsylvania", RI: "Rhode Island", SC: "South Carolina", SD: "South Dakota", TN: "Tennessee", TX: "Texas", UT: "Utah", VT: "Vermont", VA: "Virginia",
    WA: "Washington", WV: "West Virginia", WI: "Wisconsin", WY: "Wyoming", PR: "Puerto Rico", VI: "US Virgin Islands", GU: "Guam" };
  const stateName = (c) => STATE_NAME[c] || c;

  // 19990503 -> { y: 1999, m: 5, d: 3 }; "May 3, 1999"
  const ymdParts = (n) => ({ y: Math.floor(n / 10000), m: Math.floor(n / 100) % 100, d: n % 100 });
  function fmtDate(n) { const p = ymdParts(n); return MONTHS_LONG[p.m - 1] + " " + p.d + ", " + p.y; }
  // 1437 -> "2:37 pm"
  function fmtTime(hhmm) { const h = Math.floor(hhmm / 100), m = hhmm % 100; return ((h % 12) || 12) + ":" + String(m).padStart(2, "0") + " " + (h < 12 ? "am" : "pm"); }
  // the Enhanced Fujita scale replaced the Fujita scale on February 1, 2007: older storms are rated F, newer ones EF; -9 = not rated
  const EF_START = 20070201;
  const scaleOf = (ymd) => (ymd >= EF_START ? "EF" : "F");
  const ratingOf = (mag, ymd) => (mag < 0 ? "Not rated" : scaleOf(ymd) + mag);
  const badgeRating = (mag, ymd) => (mag < 0 ? "?" : scaleOf(ymd) + mag);
  const miles = (len10) => len10 / 10;
  // 12.3 mi (19.8 km); under 0.1 mile: "Less than 0.1 mi"
  function fmtLength(len10) {
    if (!(len10 > 0)) return "Under 0.1 mi";
    const mi = miles(len10);
    return (mi >= 100 ? nf(mi) : mi.toFixed(1)) + " mi (" + (mi * 1.609344 >= 100 ? nf(mi * 1.609344) : (mi * 1.609344).toFixed(1)) + " km)";
  }
  const fmtWidth = (yd) => (yd > 0 ? nf(yd) + " yd (" + nf(yd * 0.9144) + " m)" : "");
  const decadeIndex = (ymd) => Math.floor(ymd / 100000) - 195;   // 1950s = 0 ... 2020s = 7
  const decadeLabel = (k) => String(((195 + k) * 10) % 100).padStart(2, "0") + "s";   // "50s", "00s", "20s"
  // the filter of a tornado: sel = { d: Set of decade indexes (empty = all), m: Set of ratings (empty = all), y: [first year, last year] (none = all years) }
  const passesT = (r, sel) => (!sel.d || !sel.d.size || sel.d.has(r.d)) && (!sel.m || !sel.m.size || sel.m.has(r.m)) && (!sel.y || (r.y >= sel.y[0] && r.y <= sel.y[1]));
  function totalsT(rows) { let n = 0, fat = 0, inj = 0; for (const r of rows) { n++; fat += r.fat; inj += r.inj; } return { n, fat, inj }; }
  // the rows worth a list place: the deadliest, the strongest and the longest (union, at most ~300)
  function notable(rows, nDeath, nStrong, nLong) {
    const pick = new Map();
    const take = (cmp, n) => rows.slice().sort(cmp).slice(0, n).forEach((r) => pick.set(r.i, r));
    take((a, b) => b.fat - a.fat || b.inj - a.inj || b.m - a.m, nDeath);
    take((a, b) => b.m - a.m || b.fat - a.fat || b.len - a.len, nStrong);
    take((a, b) => b.len - a.len || b.m - a.m, nLong);
    return [...pick.values()];
  }
  const casualty = (r) => (r.fat ? nf(r.fat) + (r.fat === 1 ? " death" : " deaths") : "") + (r.fat && r.inj ? ", " : "") + (r.inj ? nf(r.inj) + " injured" : "");

  /* ---------- tornado rows ---------- */
  const RATE_COLOR = { "-9": "#868e96", 0: "#fcc419", 1: "#f59f00", 2: "#f76707", 3: "#e03131", 4: "#a61e4d", 5: "#7048e8" };
  const RATE_ORDER = [0, 1, 2, 3, 4, 5, -9];
  // rows of a decade file -> objects { i, ymd, y, d, m, ll: [lon, lat], end: [lon, lat] | null, len (miles), wid (yards), inj, fat, st }
  function parseTornado(file, base) {
    return file.rows.map((r, n) => ({ i: base + n, ymd: r[0], y: Math.floor(r[0] / 10000), d: decadeIndex(r[0]), m: r[1], ll: [r[3] / 100, r[2] / 100],
      end: r[4] || r[5] ? [(r[3] + r[5]) / 100, (r[2] + r[4]) / 100] : null, len: r[6] / 10, len10: r[6], wid: r[7], inj: r[8], fat: r[9], st: file.states[r[10]] }));
  }
  const D = "/data/static/";
  const DECADES = [1950, 1960, 1970, 1980, 1990, 2000, 2010, 2020];
  const HALO = { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 };
  const A = (u, t) => '<a href="' + u + '" target="_blank" rel="noopener">' + t + "</a>";
  const SPC = A("https://www.spc.noaa.gov/wcm/", "NOAA Storm Prediction Center") + " (public domain)";
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const matchSet = (prop, set) => ["match", ["get", prop], [...set], true, false];
  const colorBy = (prop, table, other) => ["match", ["get", prop]].concat(Object.entries(table).reduce((a, e) => a.concat([Number(e[0]), e[1]]), []), [other]);
  const readList = (ctx, key, max) => { try { return new Set(JSON.parse(ctx.store.get(key, "[]")).map(Number).filter((n) => n >= -9 && n < max)); } catch (e) { return new Set(); } };

  /* ---------- Tornado History ---------- */
  const TIDS = ["th-line-w", "th-dot-w", "th-line-s", "th-dot-s", "th-hit", "th-sel-a", "th-sel-b"];
  async function tornadoOn(ctx) {
    const map = ctx.map, s = ctx.state;
    s.un = [];
    const files = await Promise.all(DECADES.map((d) => ctx.getJSON(D + "tornado-history-" + d + "s.json")));
    if (!ctx.isOn()) return;
    const rows = [];
    files.forEach((f) => { parseTornado(f, rows.length).forEach((r) => rows.push(r)); });
    const lastYear = rows.reduce((a, r) => Math.max(a, r.y), 0);
    if (!map.getSource("th")) {
      const pts = { type: "FeatureCollection", features: rows.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: r.ll }, properties: { i: r.i, m: r.m, d: r.d, y: r.y } })) };
      const lines = { type: "FeatureCollection", features: rows.filter((r) => r.end).map((r) => ({ type: "Feature", geometry: { type: "LineString", coordinates: [r.ll, r.end] }, properties: { i: r.i, m: r.m, d: r.d, y: r.y } })) };
      map.addSource("th", { type: "geojson", data: pts, attribution: "Tornadoes: NOAA Storm Prediction Center (public domain)" });
      map.addSource("th-lines", { type: "geojson", data: lines });
      map.addSource("th-sel", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      const weak = ["<", ["get", "m"], 2], strong = [">=", ["get", "m"], 2];
      const col = colorBy("m", RATE_COLOR, "#868e96");
      const width = (a, b, c) => ["interpolate", ["linear"], ["zoom"], 4, a, 8, b, 12, c];
      map.addLayer({ id: "th-line-w", type: "line", source: "th-lines", minzoom: 6, filter: weak, layout: { "line-cap": "round" }, paint: { "line-color": col, "line-width": width(1, 1.8, 3), "line-opacity": 0.75 } });
      map.addLayer({ id: "th-dot-w", type: "circle", source: "th", filter: weak, paint: { "circle-color": col, "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 1, 5, 1.8, 8, 3.2, 12, 5], "circle-opacity": ["interpolate", ["linear"], ["zoom"], 2, 0.45, 7, 0.8] } });
      map.addLayer({ id: "th-line-s", type: "line", source: "th-lines", minzoom: 4, filter: strong, layout: { "line-cap": "round" }, paint: { "line-color": col, "line-width": width(1.6, 2.6, 4.5), "line-opacity": 0.9 } });
      map.addLayer({ id: "th-dot-s", type: "circle", source: "th", filter: strong, paint: { "circle-color": col, "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 2, 5, 3.4, 8, 5, 12, 7], "circle-opacity": 0.95, "circle-stroke-color": "#000", "circle-stroke-width": 0.8, "circle-stroke-opacity": 0.7 } });
      map.addLayer({ id: "th-hit", type: "circle", source: "th", minzoom: 3.5, paint: { "circle-radius": 8, "circle-color": "#000", "circle-opacity": 0.01 } });
      map.addLayer({ id: "th-sel-a", type: "line", source: "th-sel", paint: { "line-color": "#000", "line-width": 7, "line-opacity": 0.7 } });
      map.addLayer({ id: "th-sel-b", type: "line", source: "th-sel", paint: { "line-color": "#ffd43b", "line-width": 3.5 } });
    }
    show(map, TIDS, true);
    const BASE = { "th-line-w": ["<", ["get", "m"], 2], "th-dot-w": ["<", ["get", "m"], 2], "th-line-s": [">=", ["get", "m"], 2], "th-dot-s": [">=", ["get", "m"], 2] };
    let ds = readList(ctx, "hazard.tornado.dec", DECADES.length), ms = readList(ctx, "hazard.tornado.ef", 6);
    // the year range (saved as [first, last]; one saved before the slider existed as decades becomes the span of those decades)
    const firstYear = DECADES[0];
    const readYears = () => {
      try { const v = JSON.parse(ctx.store.get("hazard.tornado.yrs", "null")); if (Array.isArray(v) && v.length === 2 && v[0] >= firstYear && v[1] <= lastYear && v[0] <= v[1]) return v; } catch (e) { /* none saved */ }
      return [firstYear, lastYear];
    };
    let yr = readYears();
    const yrFilter = () => (yr[0] > firstYear || yr[1] < lastYear ? [[">=", ["get", "y"], yr[0]], ["<=", ["get", "y"], yr[1]]] : []);
    let bar = null, rangeBar = null, listTimer = 0;
    const sel = () => ({ d: ds, m: ms, y: yr[0] > firstYear || yr[1] < lastYear ? yr : null });
    const pass = (r) => passesT(r, sel());
    const where = (r) => stateName(r.st);
    const clearSel = () => { const src = map.getSource("th-sel"); if (src) src.setData({ type: "FeatureCollection", features: [] }); };
    const detailOf = (r, ll) => {
      const src = map.getSource("th-sel");
      if (src) src.setData({ type: "FeatureCollection", features: r.end ? [{ type: "Feature", geometry: { type: "LineString", coordinates: [r.ll, r.end] }, properties: {} }] : [] });
      return {
        lngLat: ll || r.ll, key: "th:" + r.i, title: (r.m < 0 ? "Tornado" : ratingOf(r.m, r.ymd) + " tornado") + ", " + where(r), sub: fmtDate(r.ymd) + (r.fat || r.inj ? " · " + casualty(r) : ""), onClose: clearSel,
        rows: [["Date", fmtDate(r.ymd)], ["Rating", ratingOf(r.m, r.ymd)], ["Length", fmtLength(r.len10)], ["Width", fmtWidth(r.wid)], ["Deaths", String(r.fat)], ["Injuries", String(r.inj)], ["State", where(r)],
          ["Starts", r.ll[1].toFixed(2) + ", " + r.ll[0].toFixed(2)], ["Ends", r.end ? r.end[1].toFixed(2) + ", " + r.end[0].toFixed(2) : ""], ["Source", "NOAA Storm Prediction Center"]].filter((x) => x[1] !== ""),
      };
    };
    function paintMap() {
      const f = [];
      if (ds.size) f.push(matchSet("d", ds));
      if (ms.size) f.push(matchSet("m", ms));
      yrFilter().forEach((x) => f.push(x));
      Object.keys(BASE).forEach((id) => { if (map.getLayer(id)) map.setFilter(id, ["all", BASE[id]].concat(f)); });
      if (map.getLayer("th-hit")) map.setFilter("th-hit", f.length ? ["all"].concat(f) : null);
    }
    function draw(mapDone) {
      if (!mapDone) paintMap();
      const list = rows.filter(pass), t = totalsT(list), many = list.length > 300;
      const best = notable(list, 120, 120, 60);
      ctx.setItems(best.map((r) => ({ id: "th:" + r.i, lngLat: r.ll, badge: badgeRating(r.m, r.ymd), badgeColor: RATE_COLOR[r.m] || RATE_COLOR[-9], title: where(r) + ", " + fmtDate(r.ymd), sub: [r.m < 0 ? "" : ratingOf(r.m, r.ymd), casualty(r), r.len ? fmtLength(r.len10).replace(/ \(.*/, "") : ""].filter(Boolean).join(" · "), detail: () => detailOf(r), r })),
        { noun: many ? "notable tornadoes" : "tornadoes", empty: "Nothing here", sorts: [["Deadliest", (a, b) => b.r.fat - a.r.fat || b.r.inj - a.r.inj || b.r.m - a.r.m], ["Strongest", (a, b) => b.r.m - a.r.m || b.r.fat - a.r.fat], ["Longest", (a, b) => b.r.len - a.r.len], ["Newest", (a, b) => b.r.ymd - a.r.ymd]] });
      if (bar) bar.readout(t.n ? "<b>" + nf(t.n) + "</b>&nbsp;" + (t.n === 1 ? "tornado" : "tornadoes") + "&nbsp;·&nbsp;<b>" + nf(t.fat) + "</b>&nbsp;deaths&nbsp;·&nbsp;<b>" + nf(t.inj) + "</b>&nbsp;injured" : "Nothing here");
    }
    const lastDec = Math.floor(lastYear / 10) * 10;
    const groups = [
      { key: "dec", label: "Decade", multi: true, value: [...ds].map(String), options: DECADES.map((d, k) => [String(k), decadeLabel(k), { title: d + " to " + (d === lastDec ? lastYear : d + 9) }]),
        onChange: (v, on, all) => { ds = new Set(all.dec.map(Number)); ctx.store.set("hazard.tornado.dec", JSON.stringify([...ds])); draw(); } },
      { key: "ef", label: "Rating", multi: true, value: [...ms].map(String), options: RATE_ORDER.map((m) => [String(m), m < 0 ? "NR" : "EF" + m, { color: RATE_COLOR[m], title: m < 0 ? "Not rated" : "F" + m + " before 2007, EF" + m + " since" }]),
        onChange: (v, on, all) => { ms = new Set(all.ef.map(Number)); ctx.store.set("hazard.tornado.ef", JSON.stringify([...ms])); draw(); } },
    ];
    bar = ctx.filters(groups, { readout: true });
    s.bar = bar;
    // the year range: the map filter follows the handle, the list once it is let go
    rangeBar = ctx.range({ min: firstYear, max: lastYear, value: yr, label: "Years", from: "First year", to: "Last year", fmt: String, sub: (a, b) => (a === b ? "1 year" : b - a + 1 + " years"),
      onChange: (v, final) => {
        yr = v; paintMap();
        clearTimeout(listTimer);
        if (final) { ctx.store.set("hazard.tornado.yrs", JSON.stringify(yr)); draw(true); } else listTimer = setTimeout(() => draw(true), 250);
      } });
    s.range = rangeBar;
    const ro = bar.el.querySelector(".readout"); if (ro) ro.style.overflowWrap = "normal";   // the count wraps between words, never inside a number
    const click = (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(Object.assign(detailOf(r, r.ll), { fly: false })); };
    ["th-hit", "th-dot-s", "th-line-s", "th-line-w"].forEach((id) => s.un.push(ctx.pointer(id, click)));
    draw();
  }
  function tornadoOff(ctx) {
    const s = ctx.state;
    (s.un || []).forEach((f) => f()); s.un = [];
    if (s.bar) { s.bar.remove(); s.bar = null; }
    if (s.range) { s.range.destroy(); s.range = null; }
    const src = ctx.map.getSource("th-sel"); if (src) src.setData({ type: "FeatureCollection", features: [] });
    show(ctx.map, TIDS, false);
  }

  /* ---------- Storm Reports archive of one year ---------- */
  const KINDS = ["tornado", "hail", "wind"], KIND_NAME = ["Tornado", "Hail", "Wind"], KIND_COLOR = ["#e03131", "#2f9e44", "#1c7ed6"];
  // the zoom tier of a report: 2 shows from the start, 1 from zoom 4, 0 from zoom 5.5 (tornadoes, big hail, strong wind, anything with casualties come first)
  function tierOf(t, mag, inj, fat) {
    if (t === 0 || inj > 0 || fat > 0) return 2;
    if (t === 1) return mag >= 200 ? 2 : mag >= 150 ? 1 : 0;
    return mag >= 65 ? 2 : mag >= 58 ? 1 : 0;
  }
  const KT_MPH = 1.15078;
  // hail 175 -> "1.75 in"; wind 65 -> "65 kt (75 mph)"; tornado 2 -> "EF2"
  function fmtMag(t, mag) {
    if (t === 1) return (mag / 100).toFixed(2).replace(/0$/, "").replace(/\.0$/, ".0") + " in";
    if (t === 2) return mag > 0 ? mag + " kt (" + Math.round(mag * KT_MPH) + " mph)" : "Not given";
    return mag < 0 ? "Not rated" : "EF" + mag;
  }
  // rows of a report file -> objects { i, t, ymd, mo, hhmm, ll: [lon, lat], mag, inj, fat, st, meas, tier }
  function parseReports(file, t, base) {
    return file.rows.map((r, n) => ({ i: base + n, t, ymd: r[0], doy: Math.min(366, Math.max(1, dayOfYear(r[0], file.year))), mo: Math.floor(r[0] / 100) % 100, hhmm: r[1], ll: [r[3] / 100, r[2] / 100], mag: r[4], inj: r[5], fat: r[6], st: file.states[r[7]], meas: r[8], tier: tierOf(t, r[4], r[5], r[6]) }));
  }
  // day of the year of a yyyymmdd number (counted from January 1 of `year`, default its own year): 20250101 -> 1, 20251231 -> 365
  const dayOfYear = (ymd, year) => { const p = ymdParts(ymd); return Math.round((Date.UTC(p.y, p.m - 1, p.d) - Date.UTC(year || p.y, 0, 1)) / 86400000) + 1; };
  // day of the year -> "Mar 5" (a day past the end of the year is the last day)
  function fmtDay(year, doy) { const dim = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0 ? 366 : 365; const d = new Date(Date.UTC(year, 0, Math.min(Math.max(doy, 1), dim))); return MONTHS[d.getUTCMonth()] + " " + d.getUTCDate(); }
  // sel = { t: Set of types, mo: Set of months, doy: [first day, last day] (none = all), st: state code ("" = all) }
  const passesR = (r, sel) => (!sel.t || !sel.t.size || sel.t.has(r.t)) && (!sel.mo || !sel.mo.size || sel.mo.has(r.mo)) && (!sel.doy || (r.doy >= sel.doy[0] && r.doy <= sel.doy[1])) && (!sel.st || r.st === sel.st);
  function totalsR(rows) { const c = [0, 0, 0]; let fat = 0, inj = 0; for (const r of rows) { c[r.t]++; fat += r.fat; inj += r.inj; } return { n: rows.length, c, fat, inj }; }
  // the list: the reports with casualties, then the biggest of each type
  function notableR(rows, nCas, nType) {
    const pick = new Map();
    const take = (list, cmp, n) => list.slice().sort(cmp).slice(0, n).forEach((r) => pick.set(r.i, r));
    take(rows, (a, b) => (b.fat - a.fat) || (b.inj - a.inj) || (b.mag - a.mag), nCas);
    [0, 1, 2].forEach((t) => take(rows.filter((r) => r.t === t), (a, b) => b.mag - a.mag || b.fat - a.fat, nType));
    return [...pick.values()];
  }
  const RIDS = ["sr-0", "sr-1", "sr-2"];
  const DAYS = 366;
  async function reportsOn(ctx) {
    const map = ctx.map, s = ctx.state;
    s.un = [];
    // the years that have files (storm-reports-years.json, written by the build script); only the latest year when that file is missing
    let years = [2025];
    try { const j = await ctx.getJSON(D + "storm-reports-years.json"); if (j && Array.isArray(j.years) && j.years.length) years = j.years.map(Number).sort((a, b) => b - a); } catch (e) { /* the default */ }
    if (!ctx.isOn()) return;
    const loadYear = async (y) => {
      const files = await Promise.all(KINDS.map((k) => ctx.getJSON(D + "storm-reports-" + y + "-" + k + ".json")));
      const out = [];
      files.forEach((f, t) => { parseReports(f, t, out.length).forEach((r) => out.push(r)); });
      return out;
    };
    let year = Number(ctx.store.get("hazard.reports.year", "")); if (!years.includes(year)) year = years[0];
    let rows = await loadYear(year);
    if (!ctx.isOn()) return;
    const feats = (list) => ({ type: "FeatureCollection", features: list.map((r) => ({ type: "Feature", geometry: { type: "Point", coordinates: r.ll }, properties: { i: r.i, t: r.t, mo: r.mo, k: r.tier, doy: r.doy, s: r.st } })) });
    if (!map.getSource("sr")) {
      map.addSource("sr", { type: "geojson", attribution: "Storm reports: NOAA Storm Prediction Center (public domain)", data: feats(rows) });
      const col = ["match", ["get", "t"], 0, KIND_COLOR[0], 1, KIND_COLOR[1], KIND_COLOR[2]];
      const radius = ["interpolate", ["linear"], ["zoom"], 2, ["match", ["get", "t"], 0, 3, 2.2], 5, ["match", ["get", "t"], 0, 4.5, 3.6], 9, ["match", ["get", "t"], 0, 7, 6]];
      [[0, 5.5], [1, 4], [2, 0]].forEach((tz) => map.addLayer({ id: "sr-" + tz[0], type: "circle", source: "sr", minzoom: tz[1], filter: ["==", ["get", "k"], tz[0]],
        paint: { "circle-color": col, "circle-radius": radius, "circle-opacity": 0.8, "circle-stroke-color": "#000", "circle-stroke-width": 0.6, "circle-stroke-opacity": 0.7 } }));
    } else map.getSource("sr").setData(feats(rows));
    show(map, RIDS, true);
    let ts = readList(ctx, "hazard.reports.type", 3), mos = readList(ctx, "hazard.reports.mo", 13);
    let doy = [1, DAYS];
    try { const v = JSON.parse(ctx.store.get("hazard.reports.days", "null")); if (Array.isArray(v) && v.length === 2 && v[0] >= 1 && v[1] <= DAYS && v[0] <= v[1]) doy = v; } catch (e) { /* none saved */ }
    let st = ctx.store.get("hazard.reports.state", "") || "";
    let bar = null, rangeBar = null, listTimer = 0, loadToken = 0;
    const doyOn = () => doy[0] > 1 || doy[1] < DAYS;
    const sel = () => ({ t: ts, mo: mos, doy: doyOn() ? doy : null, st });
    const pass = (r) => passesR(r, sel());
    const when = (r) => fmtDate(r.ymd) + ", " + fmtTime(r.hhmm);
    const titleOf = (r) => (r.t === 0 ? (r.mag < 0 ? "Tornado" : "EF" + r.mag + " tornado") : r.t === 1 ? fmtMag(1, r.mag) + " hail" : r.mag > 0 ? fmtMag(2, r.mag).replace(/ \(.*/, "") + " wind" : "Wind damage") + ", " + stateName(r.st);
    const detailOf = (r, ll) => ({
      lngLat: ll || r.ll, key: "sr:" + r.i, title: titleOf(r), sub: when(r) + (r.fat || r.inj ? " · " + casualty(r) : ""),
      rows: [["Type", KIND_NAME[r.t] + " report"], ["Date", fmtDate(r.ymd)], ["Time", fmtTime(r.hhmm) + " (Central Standard Time)"], [r.t === 0 ? "Rating" : r.t === 1 ? "Hail size" : "Wind speed", fmtMag(r.t, r.mag)],
        r.t === 2 && r.mag > 0 ? ["Wind", r.meas ? "Measured" : "Estimated"] : null, ["Deaths", String(r.fat)], ["Injuries", String(r.inj)], ["State", stateName(r.st)], ["Source", "NOAA Storm Prediction Center, preliminary report archive"]].filter((x) => x && x[1] !== ""),
    });
    function paintMap() {
      const f = [];
      if (ts.size) f.push(matchSet("t", ts));
      if (mos.size) f.push(matchSet("mo", mos));
      if (doyOn()) f.push([">=", ["get", "doy"], doy[0]], ["<=", ["get", "doy"], doy[1]]);
      if (st) f.push(["==", ["get", "s"], st]);
      RIDS.forEach((id, k) => { if (map.getLayer(id)) map.setFilter(id, ["all", ["==", ["get", "k"], k]].concat(f)); });
    }
    function draw(mapDone) {
      if (!mapDone) paintMap();
      const list = rows.filter(pass), t = totalsR(list), many = list.length > 300;
      const best = notableR(list, 100, 100);
      ctx.setItems(best.map((r) => ({ id: "sr:" + r.i, lngLat: r.ll, badge: KIND_NAME[r.t].charAt(0), badgeColor: KIND_COLOR[r.t], title: titleOf(r), sub: fmtDate(r.ymd) + (r.fat || r.inj ? " · " + casualty(r) : ""), detail: () => detailOf(r), r })),
        { noun: many ? "notable reports" : "reports", empty: "Nothing here", sorts: [["Casualties", (a, b) => b.r.fat - a.r.fat || b.r.inj - a.r.inj || b.r.mag - a.r.mag], ["Size", (a, b) => a.r.t - b.r.t || b.r.mag - a.r.mag], ["Newest", (a, b) => b.r.ymd - a.r.ymd || b.r.hhmm - a.r.hhmm]] });
      if (bar) bar.readout(t.n ? "<b>" + nf(t.n) + "</b>&nbsp;reports&nbsp;·&nbsp;<b>" + nf(t.fat) + "</b>&nbsp;deaths&nbsp;·&nbsp;<b>" + nf(t.inj) + "</b>&nbsp;injured" : "Nothing here");
    }
    const groups = [
      { key: "type", label: "Type", multi: true, value: [...ts].map(String), options: KIND_NAME.map((n, k) => [String(k), n, { color: KIND_COLOR[k], title: n + " reports" }]),
        onChange: (v, on, all) => { ts = new Set(all.type.map(Number)); ctx.store.set("hazard.reports.type", JSON.stringify([...ts])); draw(); } },
      { key: "mo", label: "Month", multi: true, value: [...mos].map(String), options: MONTHS.map((n, k) => [String(k + 1), n, { title: MONTHS_LONG[k] }]),
        onChange: (v, on, all) => { mos = new Set(all.mo.map(Number)); ctx.store.set("hazard.reports.mo", JSON.stringify([...mos])); draw(); } },
    ];
    bar = ctx.filters(groups, { readout: true });
    s.bar = bar;
    // the Year and State pickers: small menus at the front of the bar (a menu, because ten years and fifty states would not fit as chips)
    const picker = (label, options, value, onPick) => {
      const w = document.createElement("div"); w.className = "tabs"; w.title = label; w.style.flex = "0 0 auto";   // the box keeps the menu's full width (a shrunk box hid the menu's arrow under the chips)
      const el = document.createElement("select"); el.setAttribute("aria-label", label);
      el.style.cssText = "min-height:47px;padding:0 10px;border:0;background:var(--sky-2);color:#000;font:inherit;cursor:pointer;max-width:170px";
      el.innerHTML = options.map((o) => '<option value="' + ctx.esc(o[0]) + '"' + (String(o[0]) === String(value) ? " selected" : "") + ">" + ctx.esc(o[1]) + "</option>").join("");
      el.onchange = () => onPick(el.value);
      w.appendChild(el); return { w, el };
    };
    const yearPick = picker("Year", years.map((y) => [String(y), String(y)]), year, (v) => switchYear(Number(v)));
    const stateOptions = () => [["", "All states"]].concat([...new Set(rows.map((r) => r.st))].sort((a, b) => stateName(a).localeCompare(stateName(b))).map((c) => [c, stateName(c)]));
    let statePick = picker("State", stateOptions(), st, (v) => { st = v; ctx.store.set("hazard.reports.state", st); draw(); });
    if (st && !rows.some((r) => r.st === st)) { st = ""; statePick.el.value = ""; }
    bar.el.insertBefore(statePick.w, bar.el.firstChild);
    bar.el.insertBefore(yearPick.w, bar.el.firstChild);
    // the date range: day of the year, shown as real dates of the chosen year; the map follows the handle, the list once it is let go
    rangeBar = ctx.range({ min: 1, max: DAYS, value: doy, label: "Dates", from: "From date", to: "To date", fmt: (v) => fmtDay(year, v),
      sub: (a, b) => year + " · " + (Math.min(b, DAYS) - a + 1) + (b - a === 0 ? " day" : " days"),
      onChange: (v, final) => {
        doy = v; paintMap();
        clearTimeout(listTimer);
        if (final) { ctx.store.set("hazard.reports.days", JSON.stringify(doy)); draw(true); } else listTimer = setTimeout(() => draw(true), 250);
      } });
    s.range = rangeBar;
    async function switchYear(y) {
      const token = ++loadToken;
      let next; try { next = await loadYear(y); } catch (e) { yearPick.el.value = String(year); ctx.notice("Could not load " + y); return; }
      if (token !== loadToken || !ctx.isOn()) return;
      year = y; rows = next; ctx.store.set("hazard.reports.year", String(year));
      const src = map.getSource("sr"); if (src) src.setData(feats(rows));
      const keep = st; statePick.el.innerHTML = stateOptions().map((o) => '<option value="' + ctx.esc(o[0]) + '">' + ctx.esc(o[1]) + "</option>").join("");
      if (keep && !rows.some((r) => r.st === keep)) { st = ""; ctx.store.set("hazard.reports.state", ""); }
      statePick.el.value = st;
      rangeBar.set(doy);   // the same dates, redrawn with this year's labels
      ctx.unmark(); draw();
    }
    s.pickers = [yearPick.w, statePick.w];
    const ro = bar.el.querySelector(".readout"); if (ro) { ro.style.overflowWrap = "normal"; }
    const click = (e) => { const r = rows[e.features[0].properties.i]; if (r) ctx.detail(Object.assign(detailOf(r, r.ll), { fly: false })); };
    RIDS.forEach((id) => s.un.push(ctx.pointer(id, click)));
    draw();
  }
  function reportsOff(ctx) {
    const s = ctx.state;
    (s.un || []).forEach((f) => f()); s.un = [];
    if (s.bar) { s.bar.remove(); s.bar = null; }
    if (s.range) { s.range.destroy(); s.range = null; }
    show(ctx.map, RIDS, false);
  }

  const E = typeof window !== "undefined" ? window.Earthdar : null;
  if (E) {
    E.register({ id: "tornado-history", cat: "earth", label: "Tornado History", title: "Tornado History Map", kind: "points", help: "Every US tornado since 1950: filter by decade and rating, zoom in for the tracks, click one for its date, length, deaths and injuries", on: (ctx) => tornadoOn(ctx), off: (ctx) => tornadoOff(ctx) });
    E.register({ id: "storm-reports", cat: "earth", label: "Storm Reports", title: "Storm Reports Map", kind: "points", help: "Tornado, hail and wind reports in the US, one year at a time: pick the year, state and dates, filter by type and month, click one for its size or speed and time", on: (ctx) => reportsOn(ctx), off: (ctx) => reportsOff(ctx) });
  }
  // for tools/hazardhistory.test.mjs
  if (typeof module !== "undefined" && module.exports) module.exports = { fmtDate, fmtTime, ratingOf, badgeRating, fmtLength, fmtWidth, decadeIndex, decadeLabel, passesT, totalsT, notable, casualty, parseTornado,
    tierOf, fmtMag, parseReports, dayOfYear, fmtDay, passesR, totalsR, notableR, scaleOf, DECADES };
})();
