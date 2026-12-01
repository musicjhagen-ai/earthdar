/* Tide stations and ocean buoys.
   Tide Stations (tides): NOAA CO-OPS predictions (public domain), fetched by the browser itself (the API answers cross-origin requests).
   Canada Tides (ca-tides): Canadian Hydrographic Service IWLS predictions, fetched by the browser too. CHS licence: not for navigation, no commercial derivative products (catalog ads:false).
   Station lists are static files (public/data/static/tide-stations.json, built by pipeline/waves/build-tide-stations.mjs).
   Ocean Buoys (buoys): NDBC stations (public/data/static/buoy-stations.json) + the latest observations from the Worker route /api/ocean/buoys (src/ocean.js), DART tsunami buoys from /api/ocean/dart.
   Also exposes window.EarthdarOcean.tideNear(lng, lat, maxKm, isoTime) for the surf report: where the tide stands near a spot. Needs no other layer file. */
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

  /* ---------- the popup: now, a two-day curve (plain SVG), the highs and lows of today and tomorrow ---------- */
  const pw = (n) => Math.min(n, window.innerWidth - 60) + "px";   // popup width: never wider than a phone screen
  /** keep a popup inside a phone screen: after its content changed, pan the map by what sticks out */
  const fitPop = (map, pop) => setTimeout(() => {
    const c = pop.getElement && pop.getElement() && pop.getElement().querySelector(".maplibregl-popup-content"); if (!c) return;
    const r = c.getBoundingClientRect(), W = window.innerWidth, dx = r.left < 6 ? 6 - r.left : r.right > W - 52 ? W - 52 - r.right : 0;
    if (dx) map.panBy([-dx, 0], { duration: 200 });
  }, 80);
  const pref = { unit: US ? "ft" : "m" };
  const fmtV = (m, unit) => (unit === "ft" ? nf(m * FT, 1) + " ft" : nf(m, 2) + " m");
  function tideHtml(st, ex, unit) {
    const now = Date.now(), t0 = dayStart(now, st.tz, 0), t1 = dayStart(now, st.tz, 2), span = t1 - t0;
    const W = 300, Hh = 128, L = 34, R = 6, T = 16, B = 18, X = (t) => L + (t - t0) / span * (W - L - R);
    const pts = []; let lo = Infinity, hi = -Infinity;
    for (let t = t0; t <= t1; t += 15 * 60000) { const v = levelAt(ex, t); if (v == null) continue; pts.push([t, v]); lo = Math.min(lo, v); hi = Math.max(hi, v); }
    if (pts.length < 10) return "<b>" + E.esc(st.name) + "</b>No tide curve for this station right now";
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
    const day = (a, b) => ex.filter((e) => e.t >= a && e.t < b).map((e) => (e.hi ? "High " : "Low ") + fmtTime(e.t, st.tz) + " " + fmtV(e.v, unit)).map((x) => "<div>" + E.esc(x) + "</div>").join("");
    const days = '<div class="oc-days"><div><i>Today</i>' + day(t0, t0 + 24 * H) + "</div><div><i>" + E.esc(dayName(t0 + 30 * H, st.tz)) + "</i>" + day(t0 + 24 * H, t1) + "</div></div>";
    return "<b style=\"padding-right:18px\">" + E.esc(st.name) + "</b>" +
      '<div class="oc-now"><b title="Predicted water level above the station\'s chart datum (' + (st.src === "N" ? "MLLW" : "chart datum") + ')">' + (lv == null ? "--" : fmtV(lv, unit)) + "</b><span>" + (rising ? "rising" : "falling") + (next ? ", " + (next.hi ? "high" : "low") + " at " + fmtTime(next.t, st.tz) : "") + "</span></div>" +
      s + days + (st.src === "C" ? '<span class="oc-foot">Not for navigation. Canadian Hydrographic Service.</span>' : "");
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
        // the unit tabs
        const root = ctx.dock("unit"); root.classList.add("gfs-units");
        root.innerHTML = '<div class="tabs"><button data-u="ft" aria-pressed="false">ft</button><button data-u="m" aria-pressed="false">m</button></div>';
        let cur = null;
        const paint = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.u === pref.unit)));
        const show = () => { if (cur && cur.st) { cur.pop.setHTML(cur.ex ? tideHtml(cur.st, cur.ex, pref.unit) : cur.msg); fitPop(map, cur.pop); } };
        root.addEventListener("click", (e) => { const u = e.target.dataset && e.target.dataset.u; if (!u) return; pref.unit = u; ctx.store.set("ocean.tide.unit", u); paint(); show(); });
        paint();
        const un1 = ctx.pointer(id + "-c", async (e) => { const z = await map.getSource(id).getClusterExpansionZoom(e.features[0].properties.cluster_id); map.easeTo({ center: e.features[0].geometry.coordinates, zoom: Math.min(z + 0.5, 12) }); });
        const un2 = ctx.pointer(id + "-p", async (e) => {
          const st = rows[e.features[0].properties.i], mine = (cur = { st, ex: null, msg: "<b>" + E.esc(st.name) + "</b>Loading…", pop: null });
          mine.pop = ctx.popup({ lng: st.lon, lat: st.lat }, mine.msg, pw(360));
          try { mine.ex = await extremes(st); } catch (err) { mine.msg = "<b>" + E.esc(st.name) + "</b>No tide predictions for this station"; }
          if (cur === mine) show();
        });
        s.un = () => { un1(); un2(); };
      },
      off(ctx) {
        const map = ctx.map, id = def.id; ctx.state.dead = true; if (ctx.state.un) ctx.state.un();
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
  const buoyUnits = { v: US ? "us" : "metric" };
  const num = (v) => v !== null && v !== undefined;
  const fmtHs = (m) => (buoyUnits.v === "us" ? nf(m * FT, 1) + " ft" : nf(m, 1) + " m");
  const fmtWind = (ms) => (buoyUnits.v === "us" ? nf(ms * 2.2369, 0) + " mph" : nf(ms * 3.6, 0) + " km/h");
  const fmtT = (c) => (buoyUnits.v === "us" ? nf(c * 9 / 5 + 32, 0) + " °F" : nf(c, 1) + " °C");
  const fmtP = (h) => (buoyUnits.v === "us" ? nf(h * 0.02953, 2) + " inHg" : nf(h, 1) + " hPa");
  const fromTxt = (d) => "from " + COMPASS[Math.round(d / 22.5) % 16] + " (" + Math.round(d) + "°)";
  const ago = (t) => { const m = Math.max(0, Math.round((Date.now() / 1000 - t) / 60)); return m < 90 ? m + " min ago" : nf(m / 60, 0) + " h ago"; };
  function buoyHtml(st, o) {
    const g = (k) => o[FIELD[k]];
    let rows = "";
    if (o) {
      if (num(g("wvht"))) rows += "<span>Waves</span><span>" + fmtHs(g("wvht")) + (num(g("dpd")) ? " at " + nf(g("dpd"), 0) + " s" : "") + (num(g("mwd")) ? " " + fromTxt(g("mwd")) : "") + "</span>";
      if (num(g("wspd"))) rows += "<span>Wind</span><span>" + fmtWind(g("wspd")) + (num(g("wdir")) ? " " + fromTxt(g("wdir")) : "") + (num(g("gst")) ? ", gusts " + fmtWind(g("gst")) : "") + "</span>";
      if (num(g("wtmp"))) rows += "<span>Water</span><span>" + fmtT(g("wtmp")) + "</span>";
      if (num(g("atmp"))) rows += "<span>Air</span><span>" + fmtT(g("atmp")) + "</span>";
      if (num(g("pres"))) rows += "<span>Pressure</span><span>" + fmtP(g("pres")) + "</span>";
    }
    return "<b style=\"padding-right:18px\">" + E.esc(st.name) + '</b><span class="oc-sub">' + E.esc(KIND[st.kind] || "Station") + " " + E.esc(st.id) + (o ? " · " + ago(g("time")) : "") + "</span>" +
      (rows ? '<div class="oc-rows">' + rows + "</div>" : "No recent measurements");
  }
  E.register({
    id: "buoys", cat: "ocean", label: "Ocean Buoys", title: "Ocean Buoys: Waves, Wind and Water Temperature", kind: "points", help: "NOAA buoys and coastal stations: waves, wind and water temperature; tsunami buoys",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      buoyUnits.v = ctx.store.get("ocean.buoy.unit", buoyUnits.v);
      let list; try { list = await ctx.getJSON("/data/static/buoy-stations.json"); } catch (e) { ctx.notice("Buoy stations are not available right now"); return; }
      if (!ctx.isOn() || s.dead) return;
      const st = list.s.map((r) => ({ lon: r[0], lat: r[1], id: r[2], name: r[3], kind: r[4] }));
      let obs = {};
      const fc = () => ({ type: "FeatureCollection", features: st.map((x, i) => { const o = obs[x.id], hs = o && num(o[FIELD.wvht]) ? o[FIELD.wvht] : -1; return { type: "Feature", geometry: { type: "Point", coordinates: [x.lon, x.lat] }, properties: { i, hs, k: x.kind, lbl: hs >= 0 ? nf(buoyUnits.v === "us" ? hs * FT : hs, 1) : "" } }; }) });
      map.addSource("buoys", { type: "geojson", data: fc(), attribution: BUOY_ATTR });
      map.addLayer({ id: "buoys-dots", type: "circle", source: "buoys", paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 3.5, 7, 6],
        "circle-color": ["case", ["==", ["get", "k"], "d"], "#ffffff", ["<", ["get", "hs"], 0], "#8aa0ae", ["step", ["get", "hs"], "#8fd0f0", 1, "#3b9be0", 2, "#4b4fd0", 4, "#9b3fc0", 6, "#d6304a"]],
        "circle-stroke-color": "#000", "circle-stroke-width": ["case", ["==", ["get", "k"], "d"], 2, 1] } });
      map.addLayer({ id: "buoys-wave", type: "symbol", source: "buoys", minzoom: 4, filter: [">=", ["get", "hs"], 0],
        layout: { "text-field": ["get", "lbl"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1], "text-anchor": "top", "text-optional": true }, paint: { "text-color": "#000", "text-halo-color": "#eaf6ff", "text-halo-width": 1.4 } });
      const root = ctx.dock("unit"); root.classList.add("gfs-units");
      root.innerHTML = '<div class="tabs"><button data-u="us" aria-pressed="false">US</button><button data-u="metric" aria-pressed="false">Metric</button></div>';
      let cur = null;
      const paint = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.u === buoyUnits.v)));
      root.addEventListener("click", (e) => { const u = e.target.dataset && e.target.dataset.u; if (!u) return; buoyUnits.v = u; ctx.store.set("ocean.buoy.unit", u); paint(); map.getSource("buoys").setData(fc()); if (cur) cur(); });
      paint();
      const load = async () => {
        try { const j = await ctx.getJSON("/api/ocean/buoys"); obs = j.o || {}; const src = map.getSource("buoys"); if (src) src.setData(fc()); ctx.notice(""); }
        catch (e) { ctx.notice("Buoy observations are not available right now"); }
      };
      load(); s.timer = setInterval(load, 600000);
      s.un = ctx.pointer("buoys-dots", async (e) => {
        const x = st[e.features[0].properties.i], ll = { lng: x.lon, lat: x.lat };
        if (x.kind === "d") {
          const pop = ctx.popup(ll, "<b>" + E.esc(x.name) + '</b><span class="oc-sub">Tsunami buoy (DART) ' + E.esc(x.id) + "</span>Loading…", pw(300));
          const render = async () => {
            try {
              const j = await ctx.getJSON("/api/ocean/dart?id=" + encodeURIComponent(x.id)), n = j.h.length, ch = n > 4 ? j.h[0] - j.h[4] : null;
              pop.setHTML("<b>" + E.esc(x.name) + '</b><span class="oc-sub">Tsunami buoy (DART) ' + E.esc(x.id) + " · " + ago(j.t[0]) + '</span><div class="oc-rows"><span>Water column</span><span>' + (buoyUnits.v === "us" ? nf(j.h[0] * FT, 1) + " ft" : nf(j.h[0], 2) + " m") +
                "</span>" + (ch === null ? "" : "<span>Last hour</span><span>" + (ch >= 0 ? "+" : "") + (buoyUnits.v === "us" ? nf(ch * FT, 2) + " ft" : nf(ch, 3) + " m") + "</span>") + "</div>");
            } catch (err) { pop.setHTML("<b>" + E.esc(x.name) + "</b>No recent measurements"); }
          };
          cur = render; render().then(() => fitPop(map, pop));
        } else { const pop = ctx.popup(ll, buoyHtml(x, obs[x.id]), pw(320)); cur = () => { pop.setHTML(buoyHtml(x, obs[x.id])); fitPop(map, pop); }; fitPop(map, pop); }
      });
    },
    off(ctx) {
      const map = ctx.map; ctx.state.dead = true; clearInterval(ctx.state.timer); if (ctx.state.un) ctx.state.un();
      for (const l of ["buoys-wave", "buoys-dots"]) if (map.getLayer(l)) map.removeLayer(l);
      if (map.getSource("buoys")) map.removeSource("buoys");
    },
  });
})();
