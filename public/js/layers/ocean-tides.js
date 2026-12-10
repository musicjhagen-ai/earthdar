/* Tide stations and ocean buoys.
   Tide Stations (tides): NOAA CO-OPS predictions (public domain), fetched by the browser itself (the API answers cross-origin requests).
   Canada Tides (ca-tides): Canadian Hydrographic Service IWLS predictions, fetched by the browser too. CHS licence: not for navigation, no commercial derivative products (catalog ads:false).
   Station lists are static files (public/data/static/tide-stations.json, built by pipeline/waves/build-tide-stations.mjs).
   Ocean Buoys (buoys): NDBC stations (public/data/static/buoy-stations.json) + the latest observations from the Worker route /api/ocean/buoys (src/ocean.js), DART tsunami buoys from /api/ocean/dart.
   Also exposes window.EarthdarOcean.tideNear(lng, lat, maxKm, isoTime) for the surf report: where the tide stands near a spot. Needs no other layer file.
   The stations near the view are a list in the side panel (ctx.setItems); a station or a buoy opens its curve or readings there; units are tabs (tides) or the legend's unit button (buoys). */
(function () {
  "use strict";
  const E = window.Earthdar;
  if (!E) return;
  const US = /^en-US/i.test(navigator.language || "");
  const RAD = Math.PI / 180, H = 3600000, FT = 3.28084;
  const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const nf = (n, d) => n.toLocaleString(undefined, { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 });
  if (!document.querySelector('link[href$="ocean.css"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/css/ocean.css"; document.head.appendChild(l); }

  /* ---------- time zones (an IANA zone per station, from the station file) ---------- */
  const fmtCache = {};
  const dtf = (tz, opts) => { const k = tz + JSON.stringify(opts); return fmtCache[k] || (fmtCache[k] = new Intl.DateTimeFormat([], Object.assign({ timeZone: tz }, opts))); };
  function parts(ms, tz) { const o = {}; for (const p of dtf(tz, { hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(ms)) o[p.type] = +p.value; return o; }
  const offsetMs = (ms, tz) => { const p = parts(ms, tz); return Date.UTC(p.year, p.month - 1, p.day, p.hour % 24, p.minute) - Math.floor(ms / 60000) * 60000; };
  /** UTC ms of midnight at the start of the local day that contains `ms`, plus k days */
  function dayStart(ms, tz, k) {
    const p = parts(ms, tz), guess = Date.UTC(p.year, p.month - 1, p.day + (k || 0));
    let t = guess - offsetMs(guess, tz); t = guess - offsetMs(t, tz); return t;
  }
  const fmtTime = (ms, tz) => dtf(tz, { hour: "numeric", minute: "2-digit" }).format(ms);
  const hourLabel = (ms, tz) => { const h = parts(ms, tz).hour % 24; return h === 0 ? "12a" : h < 12 ? h + "a" : h === 12 ? "12p" : h - 12 + "p"; };
  const dayName = (ms, tz) => dtf(tz, { weekday: "short" }).format(ms);

  /* ---------- station lists ---------- */
  let stP = null;
  const stations = () => stP || (stP = fetch("/data/static/tide-stations.json").then((r) => { if (!r.ok) throw new Error("stations " + r.status); return r.json(); }).then((j) => {
    j.rows = j.s.map((r) => ({ lon: r[0], lat: r[1], name: r[2], id: r[3], src: r[4], tz: j.tz[r[5]] }));
    return j;
  }).catch((e) => { stP = null; throw e; }));

  /* ---------- predictions: the highs and lows around today, from the source's own API; the curve between them is a half cosine ---------- */
  const predCache = new Map();
  function extremes(st) {
    const now = Date.now(), t0 = dayStart(now, st.tz, -1), t1 = dayStart(now, st.tz, 3), key = st.src + st.id + "/" + t0;
    if (predCache.has(key)) return predCache.get(key);
    let p;
    if (st.src === "N") {
      const d = (ms) => { const x = new Date(ms); return x.getUTCFullYear() + String(x.getUTCMonth() + 1).padStart(2, "0") + String(x.getUTCDate()).padStart(2, "0"); };
      p = fetch("https://api.tidesandcurrents.noaa.gov/api/prod/datagetter?product=predictions&application=earthdar.com&station=" + st.id + "&begin_date=" + d(t0) + "&end_date=" + d(t1) + "&datum=MLLW&time_zone=gmt&units=metric&interval=hilo&format=json")
        .then((r) => r.json()).then((j) => {
          if (!j.predictions) throw new Error((j.error && j.error.message) || "no predictions");
          return j.predictions.map((x) => ({ t: Date.parse(x.t.replace(" ", "T") + ":00Z"), v: +x.v, hi: x.type === "H" }));
        });
    } else {
      p = fetch("https://api-iwls.dfo-mpo.gc.ca/api/v1/stations/" + st.id + "/data?time-series-code=wlp-hilo&from=" + new Date(t0).toISOString().slice(0, 19) + "Z&to=" + new Date(t1).toISOString().slice(0, 19) + "Z")
        .then((r) => { if (!r.ok) throw new Error("chs " + r.status); return r.json(); }).then((j) => {
          const a = j.map((x) => ({ t: Date.parse(x.eventDate), v: x.value })).sort((x, y) => x.t - y.t);
          a.forEach((x, i) => { const o = a[i + 1] || a[i - 1]; x.hi = o ? x.v > o.v : true; });   // CHS lists no H/L flag: a high is higher than its neighbor
          return a;
        });
    }
    p = p.then((a) => { if (a.length < 3) throw new Error("no predictions"); return a; });
    p.catch(() => predCache.delete(key));
    predCache.set(key, p);
    return p;
  }
  /** Water level (m above the station's chart datum) at ms: half cosine between neighbouring highs and lows */
  function levelAt(ex, ms) {
    for (let i = 0; i + 1 < ex.length; i++) if (ms >= ex[i].t && ms <= ex[i + 1].t) { const a = ex[i], b = ex[i + 1], f = (ms - a.t) / (b.t - a.t); return (a.v + b.v) / 2 + (a.v - b.v) / 2 * Math.cos(Math.PI * f); }
    return null;
  }

  /* ---------- the side panel: now, a two-day curve (plain SVG), the highs and lows of today and tomorrow ---------- */
  const pref = { unit: US ? "ft" : "m" };
  const fmtV = (m, unit) => (unit === "ft" ? nf(m * FT, 1) + " ft" : nf(m, 2) + " m");
  const kvHtml = (rows) => '<dl class="kv">' + rows.map((r) => "<dt>" + E.esc(r[0]) + "</dt><dd>" + E.esc(r[1]) + "</dd>").join("") + "</dl>";
  /** the position of a list in the map: items near the center, at most `cap`; null when they are the same as last time */
  function nearView(map, pts, cap) {
    const b = map.getBounds(), c = map.getCenter(), w = b.getWest(), e = b.getEast(), so = b.getSouth(), n = b.getNorth(), wide = e - w >= 360 || map.getZoom() < 1.5, out = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (p.lat < so || p.lat > n) continue;
      if (!wide) { let dx = p.lon - w; dx = ((dx % 360) + 360) % 360; if (dx > ((e - w) % 360 || 360)) continue; }
      const dx = (((p.lon - c.lng + 540) % 360) - 180) * Math.cos(c.lat * RAD), dy = p.lat - c.lat;
      out.push({ i, d: dx * dx + dy * dy });
    }
    out.sort((a, b) => a.d - b.d);
    return { all: out.length, list: out.slice(0, cap) };
  }
  function tideBody(st, ex, unit) {
    const now = Date.now(), t0 = dayStart(now, st.tz, 0), t1 = dayStart(now, st.tz, 2), span = t1 - t0;
    const W = 300, Hh = 128, L = 34, R = 6, T = 16, B = 18, X = (t) => L + (t - t0) / span * (W - L - R);
    const pts = []; let lo = Infinity, hi = -Infinity;
    for (let t = t0; t <= t1; t += 15 * 60000) { const v = levelAt(ex, t); if (v == null) continue; pts.push([t, v]); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (pts.length < 10) return '<p class="sub empty">No tide curve for this station right now</p>';
    const k = unit === "ft" ? FT : 1, step = unit === "ft" ? ((hi - lo) * k > 6 ? 2 : 1) : ((hi - lo) > 2 ? 1 : 0.5);
    const vmin = Math.floor(lo * k / step) * step, vmax = Math.ceil(hi * k / step) * step, Y = (v) => T + (vmax - v * k) / (vmax - vmin || 1) * (Hh - T - B);
    let s = '<svg class="oc-tide" viewBox="0 0 ' + W + " " + Hh + '" role="img" aria-label="Tide curve for today and tomorrow">';
    for (let v = vmin; v <= vmax + 1e-9; v += step) s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v / k).toFixed(1) + '" y2="' + Y(v / k).toFixed(1) + '"/><text x="' + (L - 3) + '" y="' + (Y(v / k) + 3).toFixed(1) + '" text-anchor="end">' + nf(v, step < 1 ? 1 : 0) + "</text>";
    s += '<path class="area" d="M' + pts.map((p) => X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join("L") + "L" + X(t1).toFixed(1) + " " + (Hh - B) + "L" + X(t0).toFixed(1) + " " + (Hh - B) + 'Z"/>';
    for (let h = 0; h <= 48; h += 6) { const x = X(t0 + h * H); s += '<line class="' + (h % 24 === 0 ? "day" : "grid") + '" x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + T + '" y2="' + (Hh - B) + '"/>'; if (h < 48) s += '<text x="' + (x + 2).toFixed(1) + '" y="' + (Hh - 5) + '">' + hourLabel(dayStart(now, st.tz, 0) + h * H + 30 * 60000, st.tz) + "</text>"; }
    s += '<text x="' + (L + 3) + '" y="11">Today</text><text x="' + (X(t0 + 24 * H) + 3).toFixed(1) + '" y="11">' + E.esc(dayName(t0 + 30 * H, st.tz)) + "</text>";
    s += '<path class="curve" d="M' + pts.map((p) => X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join("L") + '"/>';
    for (const e of ex) if (e.t >= t0 && e.t <= t1) s += '<rect class="ext" x="' + (X(e.t) - 2).toFixed(1) + '" y="' + (Y(e.v) - 2).toFixed(1) + '" width="4" height="4"/>';
    const lv = levelAt(ex, now);
    if (now >= t0 && now <= t1 && lv != null) s += '<line class="nowline" x1="' + X(now).toFixed(1) + '" x2="' + X(now).toFixed(1) + '" y1="' + T + '" y2="' + (Hh - B) + '"/><rect class="dot" x="' + (X(now) - 3.5).toFixed(1) + '" y="' + (Y(lv) - 3.5).toFixed(1) + '" width="7" height="7"/>';
    s += "</svg>";
    const rising = levelAt(ex, now + 600000) > lv, next = ex.find((e) => e.t > now);
    const day = (name, a, b) => '<table class="oc-ext"><colgroup><col style="width:22%"><col><col style="width:32%"></colgroup><tr><th colspan="3">' + E.esc(name) + "</th></tr>" + ex.filter((e) => e.t >= a && e.t < b).map((e) => "<tr><td>" + (e.hi ? "High" : "Low") + "</td><td>" + E.esc(fmtTime(e.t, st.tz)) + "</td><td>" + E.esc(fmtV(e.v, unit)) + "</td></tr>").join("") + "</table>";
    return '<div class="oc-body"><div class="oc-now"><b title="Predicted water level above the station\'s chart datum (' + (st.src === "N" ? "MLLW" : "chart datum") + ')">' + (lv == null ? "--" : E.esc(fmtV(lv, unit))) + "</b><span>" + (rising ? "rising" : "falling") + (next ? ", " + (next.hi ? "high" : "low") + " at " + E.esc(fmtTime(next.t, st.tz)) : "") + "</span></div>" +
      s + day("Today", t0, t0 + 24 * H) + day(dayName(t0 + 30 * H, st.tz), t0 + 24 * H, t1) + (st.src === "C" ? '<span class="oc-foot">Not for navigation. Canadian Hydrographic Service.</span>' : "") + "</div>";
  }
  // for the surf report: the closest tide station and what the tide is doing
  async function tideNear(lng, lat, maxKm, iso) {
    const d = await stations();
    let best = null;
    for (const r of d.rows) { const dx = (((r.lon - lng + 540) % 360) - 180) * Math.cos(lat * RAD), dy = r.lat - lat, k = Math.hypot(dx, dy) * 111.2; if (k <= (maxKm || 40) && (!best || k < best.k)) best = { r, k }; }
    if (!best) return null;
    const ex = await extremes(best.r), at = iso ? Date.parse(iso) : Date.now(), lv = levelAt(ex, at); if (lv == null) return null;
    const next = ex.find((e) => e.t > at), unit = pref.unit;
    return { text: (levelAt(ex, at + 600000) > lv ? "rising" : "falling") + ", " + fmtV(lv, unit) + (next ? ", " + (next.hi ? "high" : "low") + " " + fmtTime(next.t, best.r.tz) : "") + " (" + best.r.name.split(",")[0] + ")", station: best.r };
  }
  window.EarthdarOcean = Object.assign(window.EarthdarOcean || {}, { tideNear });

  /* ---------- station layers ---------- */
  const CAP = 80;   // the list holds the stations nearest to the center of the view
  const abbr = (name) => { const m = /,\s*([A-Z]{2,3})$/.exec(name); return m ? m[1] : "T"; };
  function stationLayer(def, src, credit) {
    E.register({
      id: def.id, cat: "ocean", label: def.label, title: def.title, kind: "points", help: def.help,
      async on(ctx) {
        const map = ctx.map, s = ctx.state, id = def.id;
        pref.unit = ctx.store.get("ocean.tide.unit", pref.unit);
        let d; try { d = await stations(); } catch (e) { ctx.notice("Tide stations are not available right now"); return; }
        if (!ctx.isOn() || s.dead) return;
        const rows = d.rows.filter((r) => r.src === src);
        map.addSource(id, { type: "geojson", cluster: true, clusterRadius: 38, clusterMaxZoom: 6, attribution: credit,
          data: { type: "FeatureCollection", features: rows.map((r, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r.lon, r.lat] }, properties: { i } })) } });
        map.addLayer({ id: id + "-c", type: "circle", source: id, filter: ["has", "point_count"], paint: { "circle-color": "#b4dbf5", "circle-stroke-color": "#000", "circle-stroke-width": 1, "circle-radius": ["step", ["get", "point_count"], 10, 10, 13, 50, 17, 250, 22] } });
        map.addLayer({ id: id + "-n", type: "symbol", source: id, filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-allow-overlap": true }, paint: { "text-color": "#000" } });
        map.addLayer({ id: id + "-p", type: "circle", source: id, filter: ["!", ["has", "point_count"]], paint: { "circle-color": "#2fb457", "circle-stroke-color": "#000", "circle-stroke-width": 1.2, "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 3.5, 8, 6, 12, 8] } });

        // a station's detail is built when it opens: its curve, in the unit of the tabs below; the curve arrives later and the same key re-renders it in place
        let cur = null;
        const stationDetail = (i) => {
          const st = rows[i]; let m = cur && cur.i === i ? cur : null;
          if (!m) {
            m = cur = { i, ex: null, fail: false };
            extremes(st).then((ex) => { m.ex = ex; }, () => { m.fail = true; }).then(() => { if (cur === m && ctx.panel.key() === String(i)) reopen(i, false); });
          }
          return { title: st.name, sub: "", onClose: () => { if (cur === m) cur = null; },
            body: m.ex ? tideBody(st, m.ex, pref.unit) : m.fail ? '<p class="sub empty">No tide predictions for this station</p>' : '<p class="sub">Loading</p>' };
        };
        // through the list when the station is in it (the panel then has a back cell), else as a plain detail
        const reopen = (i, move) => { const k = String(i); if (!ctx.openItem(k, { move: move !== false })) ctx.detail(Object.assign({ lngLat: [rows[i].lon, rows[i].lat], key: k, fly: move !== false }, stationDetail(i))); };
        s.filters = ctx.filters([{ key: "unit", label: "Units", value: pref.unit, options: [["ft", "ft"], ["m", "m"]], onChange: (v) => { pref.unit = v; ctx.store.set("ocean.tide.unit", v); if (cur) reopen(cur.i, false); } }]);

        // the list: stations near the center of the view
        let sig = "", timer = 0;
        const push = () => {
          timer = 0;
          const v = nearView(map, rows, CAP), key = v.list.map((x) => x.i).join(",");
          if (key === sig) return; sig = key;
          const items = v.list.map((x) => { const r = rows[x.i]; return { id: String(x.i), lngLat: [r.lon, r.lat], badge: abbr(r.name), title: r.name.replace(/,s*[A-Z]{2,3}$/, ""), sub: "Station " + r.id, detail: () => stationDetail(x.i) }; });
          ctx.setItems(items, { noun: v.all > CAP ? "stations near center" : "stations in view", empty: "No stations in view" });
        };
        const later = () => { if (!timer) timer = setTimeout(push, 250); };
        map.on("moveend", later); push();
        const un1 = ctx.pointer(id + "-c", async (e) => { const z = await map.getSource(id).getClusterExpansionZoom(e.features[0].properties.cluster_id); map.easeTo({ center: e.features[0].geometry.coordinates, zoom: Math.min(z + 0.5, 12) }); });
        const un2 = ctx.pointer(id + "-p", (e) => reopen(e.features[0].properties.i));
        s.un = () => { un1(); un2(); map.off("moveend", later); clearTimeout(timer); };
      },
      off(ctx) {
        const map = ctx.map, id = def.id; ctx.state.dead = true; if (ctx.state.un) ctx.state.un(); if (ctx.state.filters) ctx.state.filters.remove();
        for (const l of [id + "-p", id + "-n", id + "-c"]) if (map.getLayer(l)) map.removeLayer(l);
        if (map.getSource(id)) map.removeSource(id);
      },
    });
  }
  stationLayer({ id: "tides", label: "Tide Stations", title: "Tide Times and Tide Stations (NOAA)", help: "NOAA tide stations: click one for today's and tomorrow's tides" }, "N",
    'Tides: <a href="https://tidesandcurrents.noaa.gov" target="_blank" rel="noopener">NOAA CO-OPS</a> (predictions, not for navigation)');
  stationLayer({ id: "ca-tides", label: "Canada Tides", title: "Canada Tide Stations (Canadian Hydrographic Service)", help: "Canadian tide stations: click one for today's and tomorrow's tides" }, "C",
    'This product is not to be used for navigation. Contains data of the <a href="https://tides.gc.ca" target="_blank" rel="noopener">Canadian Hydrographic Service</a>, Department of Fisheries and Oceans. Copyright His Majesty the King in Right of Canada; no endorsement by CHS or DFO.');

  /* ---------- Ocean Buoys ---------- */
  const BUOY_ATTR = 'Buoys: <a href="https://www.ndbc.noaa.gov" target="_blank" rel="noopener">NOAA National Data Buoy Center</a>';
  const KIND = { b: "Buoy", f: "Coastal station", o: "Oil platform", t: "Tropical Pacific array", d: "Tsunami buoy (DART)", x: "Station" };
  const FIELD = { time: 0, wdir: 1, wspd: 2, gst: 3, wvht: 4, dpd: 5, apd: 6, mwd: 7, pres: 8, atmp: 9, wtmp: 10, dewp: 11 };
  const HS_COLORS = ["#8fd0f0", "#3b9be0", "#4b4fd0", "#9b3fc0", "#d6304a"], HS_STEPS = [1, 2, 4, 6];   // wave height classes in meters, the dot colors
  const buoyUnits = { v: US ? "us" : "metric" };
  const num = (v) => v !== null && v !== undefined;
  const fmtHs = (m) => (buoyUnits.v === "us" ? nf(m * FT, 1) + " ft" : nf(m, 1) + " m");
  const fmtWind = (ms) => (buoyUnits.v === "us" ? nf(ms * 2.2369, 0) + " mph" : nf(ms * 3.6, 0) + " km/h");
  const fmtT = (c) => (buoyUnits.v === "us" ? nf(c * 9 / 5 + 32, 0) + " °F" : nf(c, 1) + " °C");
  const fmtP = (h) => (buoyUnits.v === "us" ? nf(h * 0.02953, 2) + " inHg" : nf(h, 1) + " hPa");
  const fromTxt = (d) => "from " + COMPASS[Math.round(d / 22.5) % 16] + " (" + Math.round(d) + "°)";
  const ago = (t) => { const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60)); return m < 90 ? m + " min ago" : nf(m / 60, 0) + " h ago"; };
  /** which stations a Type choice shows: "wave" = buoys and platforms (and any station that reports waves), "coastal" = shore stations and tide gauges, "tsunami" = DART buoys, "all" */
  const BUOY_TYPES = [["wave", "Wave buoys", "Buoys and platforms that measure waves"], ["coastal", "Coastal stations", "Shore stations and tide gauges: mostly no wave data"], ["tsunami", "Tsunami buoys", "DART buoys on the deep seafloor"], ["all", "All"]];
  function passType(type, kind, hasWaves) {
    if (type === "all") return true;
    if (type === "tsunami") return kind === "d";
    if (type === "coastal") return kind === "f" || kind === "x";
    return kind === "b" || kind === "o" || kind === "t" || (hasWaves && kind !== "d");
  }
  const hsColor = (hs) => HS_COLORS[HS_STEPS.filter((x) => hs >= x).length];
  /** the readings of one buoy as a key / value detail for the panel */
  function buoyDetail(st, o) {
    const g = (k) => o[FIELD[k]], rows = [];
    if (o) {
      if (num(g("wvht"))) rows.push(["Waves", fmtHs(g("wvht")) + (num(g("dpd")) ? " at " + nf(g("dpd"), 0) + " s" : "") + (num(g("mwd")) ? " " + fromTxt(g("mwd")) : "")]);
      if (num(g("wspd"))) rows.push(["Wind", fmtWind(g("wspd")) + (num(g("wdir")) ? " " + fromTxt(g("wdir")) : "") + (num(g("gst")) ? ", gusts " + fmtWind(g("gst")) : "")]);
      if (num(g("wtmp"))) rows.push(["Water", fmtT(g("wtmp"))]);
      if (num(g("atmp"))) rows.push(["Air", fmtT(g("atmp"))]);
      if (num(g("pres"))) rows.push(["Pressure", fmtP(g("pres"))]);
    }
    if (!rows.length) rows.push(["Readings", "No recent measurements"]);
    return { title: st.name, sub: (KIND[st.kind] || "Station") + " " + st.id + (o ? " · " + ago(g("time")) : ""), rows, link: { href: "https://www.ndbc.noaa.gov/station_page.php?station=" + encodeURIComponent(st.id), label: "NDBC" } };
  }
  E.register({
    id: "buoys", cat: "ocean", label: "Ocean Buoys", title: "Ocean Buoys: Waves, Wind and Water Temperature", kind: "points", help: "NOAA buoys and coastal stations: waves, wind and water temperature; tsunami buoys",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      buoyUnits.v = ctx.store.get("ocean.buoy.unit", buoyUnits.v);
      let list; try { list = await ctx.getJSON("/data/static/buoy-stations.json"); } catch (e) { ctx.notice("Buoy stations are not available right now"); return; }
      if (!ctx.isOn() || s.dead) return;
      let type = ctx.store.get("ocean.buoy.type", "wave"); if (!BUOY_TYPES.some((t) => t[0] === type)) type = "wave";
      const st = list.s.map((r) => ({ lon: r[0], lat: r[1], id: r[2], name: r[3], kind: r[4] }));
      let obs = {};
      const fc = () => ({ type: "FeatureCollection", features: st.map((x, i) => { const o = obs[x.id], hs = o && num(o[FIELD.wvht]) ? o[FIELD.wvht] : -1; return !passType(type, x.kind, hs >= 0) ? null : { type: "Feature", geometry: { type: "Point", coordinates: [x.lon, x.lat] }, properties: { i, hs, k: x.kind, lbl: hs >= 0 ? nf(buoyUnits.v === "us" ? hs * FT : hs, 1) : "" } }; }).filter(Boolean) });
      map.addSource("buoys", { type: "geojson", data: fc(), attribution: BUOY_ATTR });
      map.addLayer({ id: "buoys-dots", type: "circle", source: "buoys", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 3.5, 7, 6],
        "circle-color": ["case", ["==", ["get", "k"], "d"], "#ffffff", ["<", ["get", "hs"], 0], "#8aa0ae", ["step", ["get", "hs"], HS_COLORS[0], HS_STEPS[0], HS_COLORS[1], HS_STEPS[1], HS_COLORS[2], HS_STEPS[2], HS_COLORS[3], HS_STEPS[3], HS_COLORS[4]]],
        "circle-stroke-color": "#000", "circle-stroke-width": ["case", ["==", ["get", "k"], "d"], 2, 1] } });
      map.addLayer({ id: "buoys-wave", type: "symbol", source: "buoys", minzoom: 4, filter: [">=", ["get", "hs"], 0],
        layout: { "text-field": ["get", "lbl"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1], "text-anchor": "top", "text-optional": true }, paint: { "text-color": "#000", "text-halo-color": "#eaf6ff", "text-halo-width": 1.4 } });

      // the legend: the dot colors are the wave height; its unit button switches the readings between US and metric units
      const grad = "linear-gradient(90deg," + HS_COLORS.map((c, i) => c + " " + i * 20 + "% " + (i + 1) * 20 + "%").join(",") + ")";
      const legendSpec = () => ({ lo: "0", hi: buoyUnits.v === "us" ? "20+" : "6+", grad, unit: buoyUnits.v === "us" ? "ft | m" : "m | ft", onUnit: () => { buoyUnits.v = buoyUnits.v === "us" ? "metric" : "us"; ctx.store.set("ocean.buoy.unit", buoyUnits.v); s.legend.update(legendSpec()); map.getSource("buoys").setData(fc()); push(true); const k = ctx.panel.key(); if (k) reopen(Number(k), false); } });
      s.legend = ctx.legend(legendSpec());
      s.filters = ctx.filters([{ key: "type", label: "Type of station", value: type, options: BUOY_TYPES.map((t) => [t[0], t[1], t[2] ? { title: t[2] } : undefined]),
        onChange: (v) => { type = v; ctx.store.set("ocean.buoy.type", v); map.getSource("buoys").setData(fc()); push(true); } }]);

      // a tsunami buoy opens its water column in the panel (it arrives after the panel opens; the same key re-renders it in place)
      let dart = null;
      const dartDetail = (i) => {
        const x = st[i]; let m = dart && dart.i === i ? dart : null;
        if (!m) {
          m = dart = { i, j: null, fail: false };
          ctx.getJSON("/api/ocean/dart?id=" + encodeURIComponent(x.id)).then((j) => { m.j = j; }, () => { m.fail = true; }).then(() => { if (dart === m && ctx.panel.key() === String(i)) reopen(i, false); });
        }
        const rows = [];
        let sub = "Tsunami buoy (DART) " + x.id;
        if (m.j) {
          const j = m.j, ch = j.h.length > 4 ? j.h[0] - j.h[4] : null;
          sub += " · " + ago(j.t[0]);
          rows.push(["Water column", buoyUnits.v === "us" ? nf(j.h[0] * FT, 1) + " ft" : nf(j.h[0], 2) + " m"]);
          if (ch !== null) rows.push(["Last hour", (ch >= 0 ? "+" : "") + (buoyUnits.v === "us" ? nf(ch * FT, 2) + " ft" : nf(ch, 3) + " m")]);
        } else if (m.fail) rows.push(["Readings", "No recent measurements"]); else sub += " · loading";
        return { title: x.name, sub, rows, onClose: () => { if (dart === m) dart = null; } };
      };
      const itemDetail = (i) => (st[i].kind === "d" ? dartDetail(i) : buoyDetail(st[i], obs[st[i].id]));
      const reopen = (i, move) => { const k = String(i); if (!ctx.openItem(k, { move: move !== false })) ctx.detail(Object.assign({ lngLat: [st[i].lon, st[i].lat], key: k, fly: move !== false }, itemDetail(i))); };

      // the list: buoys near the center of the view, with the wave height as the badge
      let sig = "", timer = 0;
      const sorts = [["Nearest", (a, b) => a.d - b.d], ["Largest", (a, b) => b.hs - a.hs]];
      const push = (force) => {
        timer = 0;
        const pts = []; st.forEach((x, i) => { const o = obs[x.id]; if (passType(type, x.kind, !!(o && num(o[FIELD.wvht])))) pts.push({ lon: x.lon, lat: x.lat, i }); });
        const v = nearView(map, pts, CAP); v.list.forEach((x) => { x.i = pts[x.i].i; });
        const key = v.list.map((x) => x.i).join(",") + "|" + buoyUnits.v + "|" + (s.obsAt || 0) + "|" + type;
        if (key === sig && !force) return; sig = key;
        const items = v.list.map((x, n) => {
          const b = st[x.i], o = obs[b.id], hs = o && num(o[FIELD.wvht]) ? o[FIELD.wvht] : -1;
          const it = { id: String(x.i), lngLat: [b.lon, b.lat], d: n, hs, badge: hs >= 0 ? nf(buoyUnits.v === "us" ? hs * FT : hs, 1) : "--", badgeColor: hs >= 0 ? hsColor(hs) : "#8aa0ae", title: b.name, sub: (KIND[b.kind] || "Station") + " " + b.id + (o ? " · " + ago(o[FIELD.time]) : ""), detail: () => itemDetail(x.i) };
          return it;
        });
        ctx.setItems(items, { noun: v.all > CAP ? "buoys near center" : "buoys in view", empty: "No buoys in view", sorts });
      };
      const later = () => { if (!timer) timer = setTimeout(push, 250); };
      map.on("moveend", later);
      const load = async () => {
        try { const j = await ctx.getJSON("/api/ocean/buoys"); obs = j.o || {}; s.obsAt = Date.now(); const src = map.getSource("buoys"); if (src) src.setData(fc()); push(); ctx.notice(""); }
        catch (e) { ctx.notice("Buoy observations are not available right now"); }
      };
      push(); load(); s.timer = setInterval(load, 600000);
      const un = ctx.pointer("buoys-dots", (e) => reopen(e.features[0].properties.i));
      s.un = () => { un(); map.off("moveend", later); clearTimeout(timer); };
    },
    off(ctx) {
      const map = ctx.map; ctx.state.dead = true; clearInterval(ctx.state.timer); if (ctx.state.un) ctx.state.un(); if (ctx.state.legend) ctx.state.legend.remove(); if (ctx.state.filters) ctx.state.filters.remove();
      for (const l of ["buoys-wave", "buoys-dots"]) if (map.getLayer(l)) map.removeLayer(l);
      if (map.getSource("buoys")) map.removeSource("buoys");
    },
  });
  // for tools/w3-ocean-air.test.mjs
  if (typeof module !== "undefined" && module.exports) module.exports = { passType };
})();
