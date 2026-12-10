/* River Levels (layer "rivers"): live river gauges, one dot per gauge, colored by the level against the gauge's own flood stages or normal range
   where the source publishes them. Gauges above normal are a list in the side panel (ctx.setItems); a gauge opens its level, the flood stages and a sparkline of the last 48 hours there.
   Networks (all keyless; the browser calls them directly, every one sends CORS headers):
     US   NOAA / NWS river gauges (ArcGIS riv_gauges), flood categories    public domain; history from NWPS api.water.noaa.gov
     DE   PEGELONLINE, federal waterways, 15 minutes                        Datenlizenz Deutschland Zero 2.0 (no conditions); history from PEGELONLINE
     PL   IMGW-PIB hydrological stations with warning and alarm levels     statutory re-use of public sector information, cite IMGW-PIB
     CA   Environment and Climate Change Canada, hydrometric real-time    ECCC licence: commercial use allowed, attribute
     UK   Environment Agency flood-monitoring river levels (England)       Open Government Licence v3.0; typical range loaded on click
   Asks the sources at most every 10 minutes, and not at all while the tab is hidden. */
(function () {
  "use strict";
  const REFRESH = 600000;
  const CATS = [
    { cn: "No flood stage published", color: "#8aa3b5" },
    { cn: "Low water", color: "#b8864b" },
    { cn: "Normal", color: "#1c8fd6" },
    { cn: "Above normal", color: "#f2b200" },
    { cn: "Minor flooding", color: "#f76707" },
    { cn: "Moderate flooding", color: "#e03131" },
    { cn: "Major flooding", color: "#862e9c" },
  ];
  const NETS = {
    US: { name: "United States (NOAA)", credit: "NOAA National Weather Service river gauges (public domain)", url: "https://water.noaa.gov/" },
    DE: { name: "Germany (PEGELONLINE)", credit: "PEGELONLINE, Wasserstraßen- und Schifffahrtsverwaltung des Bundes (DL-DE-Zero-2.0)", url: "https://www.pegelonline.wsv.de/" },
    PL: { name: "Poland (IMGW)", credit: "IMGW-PIB, Poland", url: "https://hydro.imgw.pl/" },
    CA: { name: "Canada (ECCC)", credit: "Environment and Climate Change Canada, Water Survey of Canada", url: "https://wateroffice.ec.gc.ca/" },
    UK: { name: "England (Environment Agency)", credit: "Environment Agency, Open Government Licence v3.0", url: "https://environment.data.gov.uk/flood-monitoring/doc/reference" },
  };
  const num = (v) => { if (v === null || v === undefined || v === "") return null; const x = typeof v === "number" ? v : parseFloat(v); return Number.isFinite(x) ? x : null; };
  const now = () => Date.now() / 1000;
  const utc = (s) => { const t = Date.parse(String(s).replace(" ", "T") + (/[zZ]|[+-]\d\d:?\d\d$/.test(s) ? "" : "Z")); return Number.isFinite(t) ? t / 1000 : null; };
  const title = (s) => String(s || "").toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase());
  const fix = (v, d) => { const x = Math.round(v * 10 ** d) / 10 ** d; return String(x); };
  function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967296; }
  const ago = (sec) => { if (!sec) return ""; const m = Math.round((now() - sec) / 60); if (m < 1) return "just now"; if (m < 90) return m + " min ago"; if (m < 2880) return Math.round(m / 60) + " h ago"; return Math.round(m / 1440) + " days ago"; };

  function gauge(src, id, name, river, lon, lat, lv, unit, cat, p) {
    if (!Number.isFinite(lon) || !Number.isFinite(lat) || lv === null || !Number.isFinite(lv)) return null;
    const props = Object.assign({ id: src + ":" + id, src, gid: String(id), name: name || String(id), river: river || "", lv, u: unit, lbl: fix(lv, unit === "ft" || unit === "m" ? 2 : 0) + " " + unit, cat, cn: CATS[cat].cn, k: hash(src + id) }, p || {});
    for (const k of Object.keys(props)) if (props[k] === null || props[k] === undefined) delete props[k];
    return { type: "Feature", geometry: { type: "Point", coordinates: [Math.round(lon * 1e4) / 1e4, Math.round(lat * 1e4) / 1e4] }, properties: props };
  }

  /* ---------- networks ---------- */
  const NWS_STATUS = { no_flooding: 2, low_threshold: 1, action: 3, minor: 4, moderate: 5, major: 6, not_defined: 0 };
  async function us(getJSON) {
    const Q = "https://mapservices.weather.noaa.gov/eventdriven/rest/services/water/riv_gauges/MapServer/0/query?where=" + encodeURIComponent("status<>'out_of_service' AND status<>'obs_not_current'") +
      "&outFields=gaugelid,location,waterbody,state,status,observed,units,obstime,flood,moderate,major,action,secvalue,secunit&returnGeometry=true&geometryPrecision=3&f=geojson&orderByFields=objectid&resultRecordCount=6000&resultOffset=";
    let pages = await Promise.all([getJSON(Q + 0), getJSON(Q + 6000)]);
    if (pages[1].features.length >= 6000) pages.push(await getJSON(Q + 12000));
    const out = [];
    for (const pg of pages) for (const f of pg.features) {
      const p = f.properties, lv = num(p.observed); if (lv === null || lv <= -900 || !f.geometry) continue;
      const fl = num(p.flood), mo = num(p.moderate), mj = num(p.major), ac = num(p.action), q = num(p.secvalue);
      const x = gauge("US", p.gaugelid, p.waterbody && p.location ? p.waterbody + " at " + p.location : p.location || p.waterbody || p.gaugelid, p.waterbody, f.geometry.coordinates[0], f.geometry.coordinates[1], lv, p.units || "ft", NWS_STATUS[p.status] === undefined ? 0 : NWS_STATUS[p.status], {
        area: p.state, time: utc(p.obstime), ac: ac !== null && ac > -900 ? ac : null, fl: fl !== null && fl > -900 ? fl : null, mo: mo !== null && mo > -900 ? mo : null, mj: mj !== null && mj > -900 ? mj : null,
        q: q !== null && q > -900 ? q : null, qu: q !== null && q > -900 ? p.secunit : null,
      });
      if (x) out.push(x);
    }
    return out;
  }

  async function de(getJSON) {
    const list = await getJSON("https://www.pegelonline.wsv.de/webservices/rest-api/v2/stations.json?includeTimeseries=true&includeCurrentMeasurement=true"), out = [];
    for (const s of list) {
      const w = (s.timeseries || []).find((t) => t.shortname === "W"); if (!w || !w.currentMeasurement || !Number.isFinite(s.longitude)) continue;
      const m = w.currentMeasurement; if (!Number.isFinite(m.value)) continue;
      const cat = m.stateNswHsw === "high" ? 4 : m.stateMnwMhw === "high" ? 3 : m.stateMnwMhw === "low" ? 1 : m.stateMnwMhw === "normal" ? 2 : 0;
      const x = gauge("DE", s.uuid, title(s.shortname), title(s.water && s.water.longname), s.longitude, s.latitude, m.value, w.unit || "cm", cat, { time: utc(m.timestamp), area: s.agency ? title(s.agency) : null });
      if (x) { if (m.stateNswHsw === "high") x.properties.cn = "Above highest navigable level"; else if (m.stateMnwMhw === "high") x.properties.cn = "Above mean high water"; else if (m.stateMnwMhw === "low") x.properties.cn = "Below mean low water"; out.push(x); }
    }
    return out;
  }

  async function pl(getJSON) {
    const list = await getJSON("https://danepubliczne.imgw.pl/api/data/hydro"), out = [];
    for (const s of list) {
      const lv = num(s.stan_wody), warn = num(s.stan_ostrzegawczy), alarm = num(s.stan_alarmowy); if (lv === null) continue;
      const cat = alarm !== null && lv >= alarm ? 5 : warn !== null && lv >= warn ? 4 : warn !== null || alarm !== null ? 2 : 0;
      const x = gauge("PL", s.id_stacji, s.stacja, s.rzeka, num(s.lon), num(s.lat), lv, "cm", cat, { time: utc(s.stan_wody_data_pomiaru), area: title(s.wojewodztwo), wr: warn, al: alarm, q: num(s.przeplyw), qu: num(s.przeplyw) !== null ? "m³/s" : null });
      if (x) { if (cat === 4) x.properties.cn = "Warning level"; else if (cat === 5) x.properties.cn = "Alarm level"; out.push(x); }
    }
    return out;
  }

  async function ca(getJSON) {
    const since = new Date(Date.now() - 2.5 * 3600000).toISOString().slice(0, 19) + "Z";
    const j = await getJSON("https://api.weather.gc.ca/collections/hydrometric-realtime/items?f=json&limit=10000&datetime=" + since + "/..&properties=STATION_NUMBER,STATION_NAME,PROV_TERR_STATE_LOC,DATETIME,LEVEL,DISCHARGE");
    const best = {};
    for (const f of j.features) { const id = f.properties.STATION_NUMBER; if (id && f.geometry && (!best[id] || best[id].properties.DATETIME < f.properties.DATETIME) && (f.properties.LEVEL !== null || f.properties.DISCHARGE !== null)) best[id] = f; }
    const out = [];
    for (const f of Object.values(best)) {
      const p = f.properties, lvl = num(p.LEVEL), q = num(p.DISCHARGE);
      const x = lvl !== null ? gauge("CA", p.STATION_NUMBER, title(p.STATION_NAME), "", f.geometry.coordinates[0], f.geometry.coordinates[1], lvl, "m", 0, { time: utc(p.DATETIME), area: p.PROV_TERR_STATE_LOC, q, qu: q !== null ? "m³/s" : null }) : null;
      if (x) out.push(x);
    }
    return out;
  }

  const UKROOT = "https://environment.data.gov.uk/flood-monitoring/";
  let ukStations = null;
  async function uk(getJSON) {
    if (!ukStations) {
      const st = await getJSON(UKROOT + "id/stations?parameter=level&_limit=4000");
      ukStations = {}; (st.items || []).forEach((s) => { if (Number.isFinite(s.lat) && Number.isFinite(s.long)) ukStations[s.stationReference] = [s.long, s.lat, s.label, s.riverName]; });
    }
    const rd = await getJSON(UKROOT + "data/readings?latest&parameter=level&_limit=10000"), out = [], at = {};
    for (const r of rd.items || []) {
      const m = r.measure.split("/").pop(), isStage = /-level-stage-/.test(m); if (!isStage && !/-level-downstage-/.test(m)) continue;
      const ref = m.split("-level-")[0], s = ukStations[ref] || ukStations[ref.split("-").pop()] || ukStations[ref.split("-")[0]]; if (!s || !Number.isFinite(r.value)) continue;
      if (at[ref] !== undefined && !isStage) continue;   // the stage gauge wins over the downstream one
      const x = gauge("UK", ref, s[2], s[3], s[0], s[1], r.value, "m", 0, { time: utc(r.dateTime), mid: m });
      if (!x) continue;
      if (at[ref] !== undefined) out[at[ref]] = x; else { at[ref] = out.length; out.push(x); }
    }
    return out;
  }
  const LOADERS = { US: us, DE: de, PL: pl, CA: ca, UK: uk };

  /* ---------- histories for the popup sparkline: [[seconds, value], ...] of the last 48 hours ---------- */
  const H48 = 48 * 3600;
  async function history(p, getJSON) {
    const since = now() - H48;
    if (p.src === "US") {
      const j = await getJSON("https://api.water.noaa.gov/nwps/v1/gauges/" + encodeURIComponent(p.gid) + "/stageflow");
      return ((j.observed && j.observed.data) || []).map((d) => [utc(d.validTime), num(d.primary)]).filter((d) => d[0] >= since && d[1] !== null && d[1] > -900);
    }
    if (p.src === "DE") {
      const j = await getJSON("https://www.pegelonline.wsv.de/webservices/rest-api/v2/stations/" + encodeURIComponent(p.gid) + "/W/measurements.json?start=P2D");
      return j.map((d) => [utc(d.timestamp), num(d.value)]).filter((d) => d[1] !== null);
    }
    if (p.src === "CA") {
      const j = await getJSON("https://api.weather.gc.ca/collections/hydrometric-realtime/items?f=json&limit=1000&STATION_NUMBER=" + encodeURIComponent(p.gid) + "&datetime=" + new Date(since * 1000).toISOString().slice(0, 19) + "Z/..&properties=DATETIME,LEVEL");
      return j.features.map((f) => [utc(f.properties.DATETIME), num(f.properties.LEVEL)]).filter((d) => d[1] !== null).sort((a, b) => a[0] - b[0]);
    }
    if (p.src === "UK") {
      const j = await getJSON(UKROOT + "id/measures/" + encodeURIComponent(p.mid) + "/readings?_sorted&_limit=192");
      return (j.items || []).map((d) => [utc(d.dateTime), num(d.value)]).filter((d) => d[1] !== null).reverse();
    }
    return [];
  }
  /** the UK stage scale: the typical range of the gauge, in the units of its readings */
  async function ukScale(p, getJSON) {
    try { const j = await getJSON(UKROOT + "id/stations/" + encodeURIComponent(p.gid) + "/stageScale"); const it = j.items || {}; return { hi: num(it.typicalRangeHigh), lo: num(it.typicalRangeLow) }; } catch (e) { return {}; }
  }

  function spark(data, lines, unit) {
    if (data.length < 2) return "<div class='none'>No recent history</div>";
    const W = 260, H = 84, L = 4, R = 4, T = 14, B = 16;
    let lo = Infinity, hi = -Infinity; data.forEach((d) => { lo = Math.min(lo, d[1]); hi = Math.max(hi, d[1]); });
    const span = Math.max(hi - lo, Math.abs(hi) * 0.02, 0.05), keep = [];
    lines.forEach((l) => { if (l.v !== null && l.v <= hi + span * 1.5 && l.v >= lo - span * 1.5) { keep.push(l); lo = Math.min(lo, l.v); hi = Math.max(hi, l.v); } });
    const t0 = data[0][0], t1 = Math.max(data[data.length - 1][0], t0 + 1), mid = (hi + lo) / 2, rng = Math.max(hi - lo, span);
    if (hi - lo < span) { hi = mid + span / 2; lo = mid - span / 2; }
    const X = (t) => L + ((t - t0) / (t1 - t0)) * (W - L - R), Y = (v) => T + (1 - (v - lo) / rng) * (H - T - B);
    const pts = data.map((d) => X(d[0]).toFixed(1) + " " + Y(d[1]).toFixed(1));
    const last = data[data.length - 1];
    const dec = unit === "ft" || unit === "m" ? 2 : 0;
    return '<svg viewBox="0 0 ' + W + " " + H + '" role="img" aria-label="Level, last 48 hours">' +
      keep.map((l) => '<line x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(l.v).toFixed(1) + '" y2="' + Y(l.v).toFixed(1) + '" stroke="' + l.c + '" stroke-width="1.2" stroke-dasharray="4 3"/>').join("") +
      '<polygon points="' + X(t0).toFixed(1) + " " + (H - B) + " " + pts.join(" ") + " " + X(t1).toFixed(1) + " " + (H - B) + '" fill="#1c8fd6" fill-opacity=".25"/>' +
      '<polyline points="' + pts.join(" ") + '" fill="none" stroke="#000" stroke-width="1.4" stroke-linejoin="round"/>' +
      '<circle cx="' + X(last[0]).toFixed(1) + '" cy="' + Y(last[1]).toFixed(1) + '" r="3" fill="#2fb457" stroke="#000"/>' +
      '<g font-family="IBM Plex Mono, monospace" font-size="9" fill="#000"><text x="' + L + '" y="9">' + fix(hi, dec) + " " + unit + '</text><text x="' + L + '" y="' + (H - 4) + '">' + Math.round((t1 - t0) / 3600) + ' h ago</text><text x="' + (W - R) + '" y="' + (H - 4) + '" text-anchor="end">' + fix(lo, dec) + " " + unit + " · now</text></g></svg>";
  }

  const BADGE = ["", "Low", "Normal", "Action", "Minor", "Moderate", "Major"];
  const kvHtml = (rows, E) => '<dl class="kv">' + rows.map((r) => "<dt>" + E(r[0]) + "</dt><dd>" + E(r[1]) + "</dd>").join("") + "</dl>";
  /** a gauge as the body of the side panel: category, the readings, the sparkline (spk: its svg or a short text, "" while it loads) */
  function bodyHtml(p, E, spk, catText) {
    const n = NETS[p.src], rows = [], c = CATS[p.cat];
    rows.push(["Level", p.lbl]);
    if (p.q !== undefined) rows.push(["Flow", fix(p.q, p.q < 10 ? 2 : 0) + " " + p.qu]);
    if (p.ac !== undefined) rows.push(["Action stage", p.ac + " " + p.u]);
    if (p.fl !== undefined) rows.push(["Flood stage", p.fl + " " + p.u]);
    if (p.mo !== undefined) rows.push(["Moderate", p.mo + " " + p.u]);
    if (p.mj !== undefined) rows.push(["Major", p.mj + " " + p.u]);
    if (p.wr !== undefined) rows.push(["Warning level", p.wr + " cm"]);
    if (p.al !== undefined) rows.push(["Alarm level", p.al + " cm"]);
    return '<div class="st-body">' + (p.river ? "<p class='sub'>" + E(p.river) + (p.area ? " · " + E(p.area) : "") + "</p>" : p.area ? "<p class='sub'>" + E(p.area) + "</p>" : "") +
      "<span class='cat' style='background:" + c.color + (p.cat === 5 || p.cat === 6 ? ";color:#fff" : "") + "'>" + E(catText || p.cn) + "</span>" + kvHtml(rows, E) +
      (spk === null ? "" : "<div class='spark'>" + (spk || "") + "</div>") + (p.time ? "<p class='sub'>" + E(ago(p.time)) + "</p>" : "") +
      "<a class='ext' href='" + E(n.url) + "' target='_blank' rel='noopener' title='" + E(n.credit) + "'>" + E(n.name) + " &#8599;</a></div>";
  }

  function loadCss() {
    if (document.getElementById("stations-css")) return;
    const l = document.createElement("link"); l.id = "stations-css"; l.rel = "stylesheet"; l.href = "/css/stations.css"; document.head.appendChild(l);
  }
  const LAYERS = ["rv-dot", "rv-label"];
  const catColor = ["match", ["get", "cat"]].concat(...CATS.map((c, i) => [i, c.color]), ["#8aa3b5"]);

  Earthdar.register({
    id: "rivers", cat: "hazards", label: "River Levels", title: "Live River Levels and Gauges", kind: "points",
    help: "Live river gauges, colored by the level against flood stage where the source gives one",
    on(ctx) {
      loadCss();
      const map = ctx.map, s = ctx.state, E = ctx.esc, store = ctx.store;
      s.data = {}; s.mode = store.get("rv.mode", "all") === "high" ? "high" : "all"; s.stage = 0;
      if (!map.getSource("rivers")) {
        map.addSource("rivers", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        // fewer dots when zoomed out (a stable share by the gauge's hash; the high ones always show), all of them close up
        const band = (share, r) => ["case", [">=", ["get", "cat"], 3], r * 1.8 + 1, ["<", ["get", "k"], share], ["case", ["==", ["get", "cat"], 0], r * 0.8, r], 0];
        const size = ["step", ["zoom"], band(0.1, 1.5), 3, band(0.25, 1.9), 4.5, band(0.5, 2.4), 6, band(1.01, 3), 8, band(1.01, 4), 10, band(1.01, 5.5), 12, band(1.01, 7)];
        map.addLayer({ id: "rv-dot", type: "circle", source: "rivers", layout: { "circle-sort-key": ["get", "cat"] }, paint: { "circle-radius": size, "circle-color": catColor, "circle-stroke-color": "#000", "circle-stroke-width": ["step", ["zoom"], 0, 6, 0.75], "circle-opacity": 0.95 } });
        map.addLayer({ id: "rv-label", type: "symbol", source: "rivers", minzoom: 7, layout: { "text-field": ["get", "lbl"], "text-font": ["Noto Sans Bold"], "text-size": ["interpolate", ["linear"], ["zoom"], 7, 10, 11, 13], "text-variable-anchor": ["left", "right", "top", "bottom"], "text-radial-offset": 0.8, "text-padding": 2, "symbol-sort-key": ["-", 0, ["get", "cat"]] }, paint: { "text-color": catColor, "text-halo-color": "#fff", "text-halo-width": 1.8 } });
      }
      LAYERS.forEach((id) => map.setLayoutProperty(id, "visibility", "visible"));
      const floor = () => Math.max(s.mode === "high" ? 3 : 0, s.stage);   // the lowest level class shown (see CATS: 3 action, 4 minor, 5 moderate, 6 major)
      const setMode = () => { const f = floor() > 0 ? [">=", ["get", "cat"], floor()] : null; LAYERS.forEach((id) => map.setFilter(id, f)); };

      // the bar: all gauges or the high ones, and the count; the legend: the level classes
      s.legend = ctx.legend({ lo: "Low", hi: "Major", grad: "linear-gradient(90deg," + CATS.slice(1).map((c, i) => c.color + " " + (i * 100 / 6).toFixed(2) + "% " + ((i + 1) * 100 / 6).toFixed(2) + "%").join(",") + ")" });
      s.fil = ctx.filters([{ key: "mode", label: "Gauges", value: s.mode, options: [["all", "All"], ["high", "High"]], onChange: (v) => { s.mode = v; store.set("rv.mode", v); setMode(); count(); push(); } },
        { key: "stage", label: "Flood stage", value: "0", options: [["0", "All"], ["4", "Minor+", { title: "At or above minor flood stage" }], ["5", "Moderate+", { title: "At or above moderate flood stage" }], ["6", "Major", { title: "Major flood stage" }]], onChange: (v) => { s.stage = Number(v); setMode(); push(); } }], { readout: true });
      s.fil.readout("loading…");
      setMode();

      let timer = null, loadedAt = 0, feats = [];
      function count() {
        const high = feats.filter((f) => f.properties.cat >= 3).length, per = {};
        feats.forEach((f) => (per[f.properties.src] = (per[f.properties.src] || 0) + 1));
        s.fil.readout("<b>" + feats.length.toLocaleString("en-US") + "</b>&nbsp;gauges&nbsp;·&nbsp;<b>" + high.toLocaleString("en-US") + "</b>&nbsp;high", Object.keys(per).sort((a, b) => per[b] - per[a]).map((k) => NETS[k].name + " " + per[k].toLocaleString("en-US")).join(" · "));
      }

      // a gauge's detail: its readings now, and the history of the last 48 hours drawn when it arrives (the same key re-renders it in place)
      let cur = null;
      const gaugeDetail = (p, ll) => {
        let m = cur && cur.p.id === p.id ? cur : null;
        if (!m) {
          m = cur = { p, spk: p.src === "PL" ? null : "", catText: null };   // no history for the PL gauges
          if (p.src !== "PL") loadHistory(m, ll);
        }
        return { title: p.name, key: p.id, body: bodyHtml(p, E, m.spk, m.catText), onClose: () => { if (cur === m) cur = null; } };
      };
      const reopen = (p, ll, move) => { if (!ctx.openItem(p.id, { move: move !== false })) ctx.detail(Object.assign({ lngLat: ll, fly: move !== false }, gaugeDetail(p, ll))); };
      async function loadHistory(m, ll) {
        const p = m.p, lines = [], add = (v, c) => { v = num(v); if (v !== null) lines.push({ v, c }); };
        add(p.ac, "#f2b200"); add(p.fl, "#f76707"); add(p.mo, "#e03131"); add(p.mj, "#862e9c"); add(p.wr, "#f76707"); add(p.al, "#e03131");
        try {
          const [h, sc] = await Promise.all([history(p, ctx.getJSON), p.src === "UK" ? ukScale(p, ctx.getJSON) : Promise.resolve({})]);
          if (sc.hi !== undefined && sc.hi !== null) add(sc.hi, "#f76707");
          if (sc.lo !== undefined && sc.lo !== null) add(sc.lo, "#b8864b");
          if (p.src === "UK" && (sc.hi || sc.hi === 0) && (sc.lo || sc.lo === 0)) m.catText = p.lv > sc.hi ? "Above typical range" : p.lv < sc.lo ? "Below typical range" : "Within typical range";
          m.spk = spark(h, lines, p.u);
        } catch (err) { m.spk = "<div class='none'>No recent history</div>"; }
        if (cur === m && ctx.panel.key() === p.id) reopen(p, ll, false);
      }

      // the list: the gauges above normal, worst first; a row opens the gauge in the panel 
      const sorts = [["Severity", (a, b) => (b.cat - a.cat) || (b.time - a.time)], ["Newest", (a, b) => b.time - a.time]];
      function push() {
        const items = feats.filter((f) => f.properties.cat >= Math.max(3, s.stage)).map((f) => {
          const p = f.properties, c = CATS[p.cat];
          const it = { id: p.id, lngLat: f.geometry.coordinates.slice(), cat: p.cat, time: p.time || 0, badge: BADGE[p.cat], badgeColor: c.color, title: p.name, sub: p.cn + " · " + p.lbl, detail: () => gaugeDetail(p, it.lngLat) };
          return it;
        });
        ctx.setItems(items, { noun: "high gauges", empty: "No gauges above normal", sorts });
      }
      function render() {
        timer = null; const src = map.getSource("rivers"); if (!src || !ctx.isOn()) return;
        feats = [].concat(...Object.keys(NETS).map((k) => s.data[k] || [])); src.setData({ type: "FeatureCollection", features: feats }); count(); push();
      }
      async function loadAll() {
        loadedAt = Date.now(); let failed = 0; const keys = Object.keys(LOADERS);
        await Promise.all(keys.map((k) => LOADERS[k](ctx.getJSON).then((l) => { if (!ctx.isOn()) return; s.data[k] = l; if (!timer) timer = setTimeout(render, 200); }).catch((e) => { failed++; console.warn("rivers:", k, e && e.message); })));
        if (ctx.isOn()) ctx.notice(failed === keys.length ? "River data unavailable" : "");
      }
      loadAll();
      s.refresh = setInterval(() => { if (!document.hidden) loadAll(); }, REFRESH);
      s.vis = () => { if (!document.hidden && Date.now() - loadedAt > REFRESH) loadAll(); };
      document.addEventListener("visibilitychange", s.vis);

      s.un = LAYERS.map((id) => ctx.pointer(id, (e) => { const f = e.features && e.features[0]; if (f) reopen(f.properties, f.geometry.coordinates.slice()); }));
    },
    off(ctx) {
      const s = ctx.state, map = ctx.map;
      clearInterval(s.refresh); document.removeEventListener("visibilitychange", s.vis);
      (s.un || []).forEach((u) => u());
      if (s.legend) s.legend.remove(); if (s.fil) s.fil.remove();
      LAYERS.forEach((id) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none"); });
    },
  });
})();
