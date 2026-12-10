/* Growing Zones and Frost Dates (client only, two static files, no key, no Worker):
     growzone  "Growing Zones"  a dot per weather station colored by plant hardiness zone 1a..13b: the 1991-2020 average of each year's lowest temperature, in 5 F steps.
                                CALCULATED BY EARTHDAR from NOAA GHCN-Daily records (pipeline/garden/build-garden.mjs); it is not the USDA map and is never called that.
     frost     "Frost Dates"    the same stations by NOAA 1991-2020 normals: last spring freeze, first fall freeze (32 F, 50% chance) or growing season length.
   Data: /data/static/garden-stations.json (rows [id, name, state, lat, lon, elevM, avgMinF, last50, last10, last90, first50, first10, first90, gsl, years], days of a non-leap year,
   0 = no freeze) and /data/static/garden-cities.json (the 1,000 largest cities, each with its zone and dates; the list in the panel and the city pages /growing-zone/<city>).
   A page can pass params.<layer>.place = { name, lat, lon } to mark one place (the city pages). The day and zone math below is the same as src/garden-lib.js (tools/garden.test.mjs). */
(function () {
  "use strict";
  const MON = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"], DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  const doyText = (n) => { if (!n) return "No freeze"; let d = Math.round(n), m = 0; while (m < 11 && d > DAYS[m]) { d -= DAYS[m]; m++; } return MON[m].slice(0, 3) + " " + d; };
  const zoneOf = (t) => { if (typeof t !== "number") return null; const h = Math.floor((Math.min(69.999, Math.max(-60, t)) + 60) / 5); return Math.floor(h / 2) + 1 + (h % 2 ? "b" : "a"); };
  const zoneRange = (z) => { const m = /^(\d+)([ab])$/.exec(z); const lo = -60 + ((+m[1] - 1) * 2 + (m[2] === "b" ? 1 : 0)) * 5; return [lo, lo + 5]; };
  const zoneIdx = (z) => (zoneRange(z)[0] + 60) / 5;
  const cOf = (f) => Math.round(((f - 32) * 5 / 9) * 10) / 10;
  const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
  const mix = (stops, t) => {   // stops [[pos 0..1, "#rrggbb"]], t 0..1
    t = Math.min(1, Math.max(0, t));
    for (let i = 1; i < stops.length; i++) if (t <= stops[i][0]) { const a = hex(stops[i - 1][1]), b = hex(stops[i][1]), u = (t - stops[i - 1][0]) / (stops[i][0] - stops[i - 1][0]); return "#" + a.map((x, k) => Math.round(x + (b[k] - x) * u).toString(16).padStart(2, "0")).join(""); }
    return stops[stops.length - 1][1];
  };
  const ZRAMP = [[0, "#5b3a9b"], [0.12, "#3b4cc0"], [0.25, "#3a86d5"], [0.38, "#27b0c4"], [0.5, "#35b97c"], [0.62, "#9acd32"], [0.74, "#f0d030"], [0.86, "#f08a2a"], [1, "#c8262f"]];
  const zoneColor = (z) => mix(ZRAMP, zoneIdx(z) / 25);
  const grad = (stops) => "linear-gradient(90deg," + stops.map((s) => s[1] + " " + Math.round(s[0] * 100) + "%").join(",") + ")";
  // the frost modes: [row index of the station, ramp, domain lo, hi, legend lo, legend hi]
  const NOFREEZE = "#f3efe0";
  const MODES = {
    last: { label: "Last frost", col: 7, lo: 30, hi: 190, ramp: [[0, "#2f9e6a"], [0.35, "#a3cf4e"], [0.6, "#f0cf45"], [0.8, "#e9873a"], [1, "#a3365f"]], loT: "Jan 30", hiT: "Jul 9", title: "Average last spring freeze (32 °F, 50% chance)" },
    first: { label: "First frost", col: 10, lo: 215, hi: 365, ramp: [[0, "#a3365f"], [0.3, "#e9873a"], [0.55, "#f0cf45"], [0.8, "#a3cf4e"], [1, "#2f9e6a"]], loT: "Aug 3", hiT: "Dec 31", title: "Average first fall freeze (32 °F, 50% chance)" },
    season: { label: "Season", col: 13, lo: 0, hi: 365, ramp: [[0, "#a3365f"], [0.25, "#e9873a"], [0.5, "#f0cf45"], [0.75, "#a3cf4e"], [1, "#2f9e6a"]], loT: "0 days", hiT: "365 days", title: "Days between the last spring and first fall freeze" },
  };
  const modeColor = (m, st) => {
    const v = st[MODES[m].col];
    if (v === null || v === undefined) return null;
    if (m !== "season" && v === 0) return NOFREEZE;
    return mix(MODES[m].ramp, (v - MODES[m].lo) / (MODES[m].hi - MODES[m].lo));
  };
  const lum = (h) => { const c = hex(h); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; };

  /* ---------- data: loaded once, shared by both layers ---------- */
  let DATA = null;
  const load = (ctx) => (DATA = DATA || Promise.all([ctx.getJSON("/data/static/garden-stations.json"), ctx.getJSON("/data/static/garden-cities.json")]).then(([s, c]) => ({ stations: s.stations, built: s.built, cities: c.cities, cstations: c.stations })).catch((e) => { DATA = null; throw e; }));

  const frostRows = (a) => {   // the detail rows of a record with the keys l50 l10 l90 f50 f10 f90 gsl (a city) or an array row (a station)
    const rows = [];
    rows.push(["Last spring frost", doyText(a.l50) + (a.l50 ? " (50% chance)" : "")]);
    if (a.l10) rows.push(["Safe to plant after", doyText(a.l10) + " (10% risk)"]);
    rows.push(["First fall frost", doyText(a.f50) + (a.f50 ? " (50% chance)" : "")]);
    if (a.gsl) rows.push(["Growing season", a.gsl + " days"]);
    return rows;
  };
  const stRec = (r) => ({ id: r[0], name: r[1], st: r[2], lat: r[3], lon: r[4], elev: r[5], minF: r[6], l50: r[7], l10: r[8], l90: r[9], f50: r[10], f10: r[11], f90: r[12], gsl: r[13], years: r[14] });
  const zoneRows = (minF) => { const z = zoneOf(minF), r = zoneRange(z); return [["Zone", z], ["Average yearly low", Math.round(minF * 10) / 10 + " °F (" + cOf(minF) + " °C)"], ["Zone range", r[0] + " to " + r[1] + " °F (" + cOf(r[0]) + " to " + cOf(r[1]) + " °C)"]]; };

  /** one dot layer over all stations; colorOf(row) returns a color or null (no dot) */
  function dots(ctx, id, colorOf, kind) {
    const map = ctx.map, s = ctx.state, E = ctx.esc;
    const SRC = id + "-src", DOT = id + "-dots", PL = id + "-place";
    if (!map.getSource(SRC)) {
      map.addSource(SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: DOT, type: "circle", source: SRC, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 2, 5, 3.6, 8, 6.5, 11, 9], "circle-color": ["get", "c"], "circle-opacity": 0.92, "circle-stroke-color": "rgba(0,0,0,.45)", "circle-stroke-width": 0.6 } });
      map.addSource(PL, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: PL, type: "circle", source: PL, paint: { "circle-radius": 9, "circle-color": "rgba(255,255,255,.15)", "circle-stroke-color": "#fff", "circle-stroke-width": 3 } });
    }
    map.setLayoutProperty(DOT, "visibility", "visible"); map.setLayoutProperty(PL, "visibility", "visible");
    const pl = ctx.params && ctx.params.place;
    if (pl) map.getSource(PL).setData({ type: "Feature", geometry: { type: "Point", coordinates: [pl.lon, pl.lat] }, properties: {} });
    s.draw = () => {
      if (!s.data) return;
      const feats = [];
      for (const r of s.data.stations) { const c = colorOf(r); if (c) feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [r[4], r[3]] }, properties: { c, i: feats.length, id: r[0] } }); }
      s.feats = feats; map.getSource(SRC).setData({ type: "FeatureCollection", features: feats });
    };
    s.un = ctx.pointer(DOT, (e) => {
      const f = e.features[0], row = s.data.stations.find((r) => r[0] === f.properties.id); if (!row) return;
      const a = stRec(row), rows = kind === "zone" ? (a.minF === null ? [] : zoneRows(a.minF)) : frostRows(a);
      rows.push(["Station", a.name + ", " + a.st], ["Height", a.elev === null ? "n/a" : Math.round(a.elev) + " m (" + Math.round(a.elev * 3.28084) + " ft)"]);
      ctx.detail({ lngLat: [a.lon, a.lat], key: "st-" + a.id, title: a.name, sub: kind === "zone" && a.minF !== null ? "Zone " + zoneOf(a.minF) : a.st, rows, body: '<p class="sub">' + E(kind === "zone" ? "Calculated by Earthdar from NOAA station records, 1991-2020." : "NOAA U.S. Climate Normals 1991-2020.") + "</p>" });
    });
    return { DOT, SRC, PL };
  }
  function off(ctx, id) {
    const s = ctx.state, map = ctx.map;
    if (s.un) s.un(); if (s.filters) s.filters.remove(); if (s.leg) s.leg.remove();
    [id + "-dots", id + "-place"].forEach((l) => { if (map.getLayer(l)) map.setLayoutProperty(l, "visibility", "none"); });
  }
  const cityBase = (c) => ({ id: c.slug, lngLat: [c.lon, c.lat], title: c.name, pop: c.pop });
  const cityLink = (c) => '<a class="ext" href="/growing-zone/' + c.slug + '">' + c.name + " growing zone and frost dates</a>";

  /* ---------- growing zones ---------- */
  Earthdar.register({
    id: "growzone", cat: "earth", label: "Growing Zones", title: "Plant Hardiness Zones (1a to 13b)", kind: "points", help: "Plant hardiness zones 1a to 13b from 30 years of winter lows",
    on(ctx) {
      const s = ctx.state, E = ctx.esc;
      s.band = "all";
      const BANDS = { all: [1, 13], "1-4": [1, 4], "5-6": [5, 6], "7-8": [7, 8], "9-10": [9, 10], "11-13": [11, 13] };
      dots(ctx, "gz", (r) => { if (r[6] === null) return null; const z = zoneOf(r[6]), n = parseInt(z, 10), b = BANDS[s.band]; return n >= b[0] && n <= b[1] ? zoneColor(z) : null; }, "zone");
      s.filters = ctx.filters([{ key: "band", label: "USDA hardiness zone", value: "all", options: [["all", "All zones"]].concat(Object.keys(BANDS).slice(1).map((k) => [k, "Zones " + k.replace("-", " to ")])), onChange: (v) => { s.band = v; s.draw(); } }]);
      s.leg = ctx.legend({ key: "growzone", lo: "Zone 1a", hi: "Zone 13b", grad: grad(ZRAMP), unit: "" });
      ctx.notice("Loading");
      load(ctx).then((d) => {
        if (!ctx.isOn()) return;
        s.data = d; s.draw(); ctx.notice("");
        const items = d.cities.filter((c) => c.zone).map((c) => {
          const col = zoneColor(c.zone), rows = zoneRows(c.minF);
          rows.push(["Station", d.cstations[c.zs][0] + ", " + c.zk + " km away"]);
          return Object.assign(cityBase(c), { name: c.name, val: zoneIdx(c.zone), badge: c.zone, badgeColor: col, badgeText: lum(col) > 0.55 ? "#000" : "#fff", sub: c.st + " · coldest night " + c.minF + " °F on average",
            detail: { title: c.name + ", " + c.st, sub: "Zone " + c.zone, rows, body: cityLink(c) } });
        });
        ctx.setItems(items, { noun: "cities", label: "Growing zone", empty: "No cities", sorts: [["Biggest", (a, b) => b.pop - a.pop], ["Coldest", (a, b) => a.val - b.val || b.pop - a.pop], ["Warmest", (a, b) => b.val - a.val || b.pop - a.pop], ["A to Z", (a, b) => a.name.localeCompare(b.name)]] });
        const pl = ctx.params && ctx.params.place;
        if (pl && pl.slug && innerWidth > 700) ctx.openItem(pl.slug, { move: false });   // on a phone the sheet would cover the map and its legend
      }).catch(() => ctx.notice("The zones are not available right now"));
    },
    off(ctx) { off(ctx, "gz"); },
  });

  /* ---------- frost dates ---------- */
  Earthdar.register({
    id: "frost", cat: "earth", label: "Frost Dates", title: "Average Last and First Frost Dates", kind: "points", help: "The average last spring frost and first fall frost, and the growing season",
    on(ctx) {
      const s = ctx.state, E = ctx.esc;
      s.mode = MODES[ctx.store.get("frost.mode", "last")] ? ctx.store.get("frost.mode", "last") : "last";
      const m = () => s.mode;
      dots(ctx, "fr", (r) => modeColor(m(), r), "frost");
      const legend = () => { const M = MODES[m()]; if (s.leg) s.leg.update({ lo: M.loT, hi: M.hiT, grad: grad(M.ramp) }); else s.leg = ctx.legend({ key: "frost", lo: M.loT, hi: M.hiT, grad: grad(M.ramp), unit: "" }); };
      const bar = () => {
        if (s.filters) s.filters.remove();
        const M = MODES[m()];
        s.filters = ctx.filters([{ key: "mode", label: "Dot shows", value: m(), options: Object.entries(MODES).map(([k, v]) => [k, v.label, { title: v.title }]), onChange: (v) => { s.mode = v; ctx.store.set("frost.mode", v); bar(); legend(); s.draw(); items(); } }], { readout: true });
        s.filters.readout(E(M.title) + (s.data ? " · NOAA 1991-2020" : ""), M.title);
      };
      const items = () => {
        if (!s.data) return;
        const M = MODES[m()], d = s.data;
        const list = d.cities.filter((c) => c.fs).map((c) => {
          const v = c[{ last: "l50", first: "f50", season: "gsl" }[m()]], col = modeColor(m(), [0, 0, 0, 0, 0, 0, 0, c.l50, 0, 0, c.f50, 0, 0, c.gsl]) || "#888";
          const rows = frostRows(c); rows.push(["Station", d.cstations[c.fs][0] + ", " + c.fk + " km away"]);
          return Object.assign(cityBase(c), { name: c.name, val: v === null ? -1 : v, badge: m() === "season" ? (v === null ? "n/a" : v + " d") : doyText(v), badgeColor: col, badgeText: lum(col) > 0.55 ? "#000" : "#fff", sub: c.st + " · season " + (c.gsl || "n/a") + " days",
            detail: { title: c.name + ", " + c.st, sub: "Last frost " + doyText(c.l50), rows, body: cityLink(c) } });
        });
        const sorts = [["Biggest", (a, b) => b.pop - a.pop], ["A to Z", (a, b) => a.name.localeCompare(b.name)]];
        sorts.unshift([M.label, (a, b) => (m() === "last" || m() === "first" ? a.val - b.val : b.val - a.val) || b.pop - a.pop]);
        ctx.setItems(list, { noun: "cities", label: "Frost dates", empty: "No cities", sorts });
        const pl = ctx.params && ctx.params.place;
        if (pl && pl.slug && !s.opened && innerWidth > 700) { s.opened = true; ctx.openItem(pl.slug, { move: false }); }
      };
      legend(); bar(); ctx.notice("Loading");
      load(ctx).then((d) => { if (!ctx.isOn()) return; s.data = d; s.draw(); ctx.notice(""); bar(); items(); }).catch(() => ctx.notice("The frost dates are not available right now"));
    },
    off(ctx) { off(ctx, "fr"); },
  });
})();
