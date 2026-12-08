/* World Tide Stations (world-tides): tide gauges around the world with harmonic constants, predictions computed in the browser (public/js/tide-predict.js).
   Data: public/data/static/tides-world.json, built by pipeline/tides/build-tides.mjs from TICON-4 (Hart-Davis, Dettmering, Seitz; DGFI-TUM; SEANOE doi 10.17882/109129; CC BY 4.0, credit required),
   only the gauge records whose provider's terms allow commercial use. No live feed: nothing here depends on an agency server.
   Looks and works like the NOAA tide stations of ocean-tides.js: the stations near the view are a list in the side panel; one opens its two-day curve and the highs and lows of today and tomorrow.
   Heights are relative to mean sea level (TICON-4 has no datum). Predictions are not for navigation. */
(function () {
  "use strict";
  const E = window.Earthdar;
  if (!E) return;
  const US = /^en-US/i.test(navigator.language || "");
  const RAD = Math.PI / 180, H = 3600000, FT = 3.28084, ID = "world-tides";
  const nf = (n, d) => n.toLocaleString(undefined, { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 });
  if (!document.querySelector('link[href$="ocean.css"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/css/ocean.css"; document.head.appendChild(l); }
  const CREDIT = 'Tide constants: <a href="https://doi.org/10.17882/109129" target="_blank" rel="noopener">TICON-4</a> (Hart-Davis, Dettmering, Seitz; CC BY 4.0) from <a href="https://gesla787883612.wordpress.com" target="_blank" rel="noopener">GESLA-4</a> gauge records (predictions, not for navigation)';

  /* the predictor: its own file, loaded when this layer is */
  let predP = null;
  const predictor = () => window.TidePredict ? Promise.resolve(window.TidePredict) : predP || (predP = new Promise((ok, no) => {
    const s = document.createElement("script"); s.src = "/js/tide-predict.js"; s.onload = () => ok(window.TidePredict); s.onerror = () => { predP = null; no(new Error("predictor")); }; document.head.appendChild(s);
  }));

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
  let regionNames = null;
  const country = (cc) => { try { regionNames = regionNames || new Intl.DisplayNames([], { type: "region" }); return regionNames.of(cc) || cc; } catch (e) { return cc; } };

  /* ---------- the station file ---------- */
  let stP = null;
  const stations = () => stP || (stP = fetch("/data/static/tides-world.json").then((r) => { if (!r.ok) throw new Error("stations " + r.status); return r.json(); }).then((j) => {
    /* Canadian gauges from Fisheries and Oceans Canada (MEDS, the CHS licence): only on pages without ads */
    const noCA = !!((E.page || {}).ads), meds = j.src.findIndex((x) => x[0] === "MEDS");
    j.rows = j.s.filter((r) => !(noCA && r[5] === meds)).map((r) => ({ lon: r[0], lat: r[1], name: r[2], id: r[3], cc: j.cc[r[4]], src: j.src[r[5]], flat: r[6], tz: j.tz[r[7]], years: r[8] }));
    return j;
  }).catch((e) => { stP = null; throw e; }));
  /** the station as the predictor wants it: { c: { M2: [amplitude m, phase], ... } } */
  const harm = (d, st) => { if (!st.h) { st.h = { c: {} }; for (let i = 0; i < st.flat.length; i += 3) st.h.c[d.cons[st.flat[i]]] = [st.flat[i + 1] / 1000, st.flat[i + 2]]; } return st.h; };

  /* ---------- predictions: the highs and lows of local yesterday to day after tomorrow and the curve, all from the constants ---------- */
  const cache = new Map();
  function compute(TP, d, st) {
    const now = Date.now(), t0 = dayStart(now, st.tz, 0), t1 = dayStart(now, st.tz, 2), key = st.id + "/" + t0;
    let m = cache.get(key); if (m) return m;
    const h = harm(d, st), ex = TP.extremes(h, t0 - 6 * H, t1 + 6 * H), ts = [];
    for (let t = t0; t <= t1; t += 15 * 60000) ts.push(t);
    m = { ex, ts, hs: TP.heights(h, ts, (t0 + t1) / 2), t0, t1, at: (ms) => TP.heights(h, [ms, ms + 600000], (t0 + t1) / 2) };
    if (cache.size > 40) cache.clear();
    cache.set(key, m);
    return m;
  }

  /* ---------- the side panel: now, a two-day curve (plain SVG), the highs and lows of today and tomorrow ---------- */
  const pref = { unit: US ? "ft" : "m" };
  const fmtV = (m, unit) => (unit === "ft" ? nf(m * FT, 1) + " ft" : nf(m, 2) + " m");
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
  function tideBody(st, m, unit) {
    const now = Date.now(), { t0, t1, ex, ts, hs } = m, span = t1 - t0;
    const W = 300, Hh = 128, L = 34, R = 6, T = 16, B = 18, X = (t) => L + (t - t0) / span * (W - L - R);
    const pts = []; let lo = Infinity, hi = -Infinity;
    for (let i = 0; i < ts.length; i++) { pts.push([ts[i], hs[i]]); lo = Math.min(lo, hs[i]); hi = Math.max(hi, hs[i]); }
    const k = unit === "ft" ? FT : 1, step = unit === "ft" ? ((hi - lo) * k > 6 ? 2 : 1) : ((hi - lo) > 2 ? 1 : 0.5);
    const vmin = Math.floor(lo * k / step) * step, vmax = Math.ceil(hi * k / step) * step, Y = (v) => T + (vmax - v * k) / (vmax - vmin || 1) * (Hh - T - B);
    let s = '<svg class="oc-tide" viewBox="0 0 ' + W + " " + Hh + '" role="img" aria-label="Tide curve for today and tomorrow">';
    for (let v = vmin; v <= vmax + 1e-9; v += step) s += '<line class="grid" x1="' + L + '" x2="' + (W - R) + '" y1="' + Y(v / k).toFixed(1) + '" y2="' + Y(v / k).toFixed(1) + '"/><text x="' + (L - 3) + '" y="' + (Y(v / k) + 3).toFixed(1) + '" text-anchor="end">' + nf(v, step < 1 ? 1 : 0) + "</text>";
    s += '<path class="area" d="M' + pts.map((p) => X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join("L") + "L" + X(t1).toFixed(1) + " " + (Hh - B) + "L" + X(t0).toFixed(1) + " " + (Hh - B) + 'Z"/>';
    for (let h = 0; h <= 48; h += 6) { const x = X(t0 + h * H); s += '<line class="' + (h % 24 === 0 ? "day" : "grid") + '" x1="' + x.toFixed(1) + '" x2="' + x.toFixed(1) + '" y1="' + T + '" y2="' + (Hh - B) + '"/>'; if (h < 48) s += '<text x="' + (x + 2).toFixed(1) + '" y="' + (Hh - 5) + '">' + hourLabel(t0 + h * H + 30 * 60000, st.tz) + "</text>"; }
    s += '<text x="' + (L + 3) + '" y="11">Today</text><text x="' + (X(t0 + 24 * H) + 3).toFixed(1) + '" y="11">' + E.esc(dayName(t0 + 30 * H, st.tz)) + "</text>";
    s += '<path class="curve" d="M' + pts.map((p) => X(p[0]).toFixed(1) + " " + Y(p[1]).toFixed(1)).join("L") + '"/>';
    for (const e of ex) if (e.t >= t0 && e.t <= t1) s += '<rect class="ext" x="' + (X(e.t) - 2).toFixed(1) + '" y="' + (Y(e.v) - 2).toFixed(1) + '" width="4" height="4"/>';
    const nv = m.at(now), lv = nv[0], rising = nv[1] > nv[0], next = ex.find((e) => e.t > now);
    if (now >= t0 && now <= t1) s += '<line class="nowline" x1="' + X(now).toFixed(1) + '" x2="' + X(now).toFixed(1) + '" y1="' + T + '" y2="' + (Hh - B) + '"/><rect class="dot" x="' + (X(now) - 3.5).toFixed(1) + '" y="' + (Y(lv) - 3.5).toFixed(1) + '" width="7" height="7"/>';
    s += "</svg>";
    const day = (name, a, b) => '<table class="oc-ext"><colgroup><col style="width:22%"><col><col style="width:32%"></colgroup><tr><th colspan="3">' + E.esc(name) + "</th></tr>" + ex.filter((e) => e.t >= a && e.t < b).map((e) => "<tr><td>" + (e.hi ? "High" : "Low") + "</td><td>" + E.esc(fmtTime(e.t, st.tz)) + "</td><td>" + E.esc(fmtV(e.v, unit)) + "</td></tr>").join("") + "</table>";
    return '<div class="oc-body"><div class="oc-now"><b title="Predicted water level above mean sea level">' + E.esc(fmtV(lv, unit)) + "</b><span>" + (rising ? "rising" : "falling") + (next ? ", " + (next.hi ? "high" : "low") + " at " + E.esc(fmtTime(next.t, st.tz)) : "") + "</span></div>" +
      s + day("Today", t0, t0 + 24 * H) + day(dayName(t0 + 30 * H, st.tz), t0 + 24 * H, t1) +
      '<span class="oc-foot">Above mean sea level. Not for navigation. <a href="https://doi.org/10.17882/109129" target="_blank" rel="noopener">TICON-4</a>, CC BY 4.0.</span></div>';
  }

  /* ---------- the layer ---------- */
  const CAP = 80;   // the list holds the stations nearest to the center of the view
  E.register({
    id: "world-tides", cat: "ocean", label: "World Tides", title: "World Tide Stations (computed tide times)", kind: "points", help: "Tide stations around the world: click one for today's and tomorrow's tides",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      pref.unit = ctx.store.get("ocean.tide.unit", pref.unit);
      let d, TP; try { [d, TP] = await Promise.all([stations(), predictor()]); } catch (e) { ctx.notice("Tide stations are not available right now"); return; }
      if (!ctx.isOn() || s.dead) return;
      const rows = d.rows;
      map.addSource(ID, { type: "geojson", cluster: true, clusterRadius: 38, clusterMaxZoom: 6, attribution: CREDIT,
        data: { type: "FeatureCollection", features: rows.map((r, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [r.lon, r.lat] }, properties: { i } })) } });
      map.addLayer({ id: ID + "-c", type: "circle", source: ID, filter: ["has", "point_count"], paint: { "circle-color": "#b4dbf5", "circle-stroke-color": "#000", "circle-stroke-width": 1, "circle-radius": ["step", ["get", "point_count"], 10, 10, 13, 50, 17, 250, 22] } });
      map.addLayer({ id: ID + "-n", type: "symbol", source: ID, filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-allow-overlap": true }, paint: { "text-color": "#000" } });
      map.addLayer({ id: ID + "-p", type: "circle", source: ID, filter: ["!", ["has", "point_count"]], paint: { "circle-color": "#3b9be0", "circle-stroke-color": "#000", "circle-stroke-width": 1.2, "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 3.5, 8, 6, 12, 8] } });

      // a station's detail is built when it opens, in the unit of the tabs below
      let cur = null;
      const stationDetail = (i) => {
        const st = rows[i]; cur = { i };
        let body; try { body = tideBody(st, compute(TP, d, st), pref.unit); } catch (e) { body = '<p class="sub empty">No tide curve for this station right now</p>'; }
        return { title: st.name, sub: country(st.cc), onClose: () => { if (cur && cur.i === i) cur = null; }, body };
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
        const items = v.list.map((x) => { const r = rows[x.i]; return { id: String(x.i), lngLat: [r.lon, r.lat], badge: r.cc, title: r.name, sub: country(r.cc), detail: () => stationDetail(x.i) }; });
        ctx.setItems(items, { noun: v.all > CAP ? "stations near center" : "stations in view", empty: "No stations in view" });
      };
      const later = () => { if (!timer) timer = setTimeout(push, 250); };
      map.on("moveend", later); push();
      const un1 = ctx.pointer(ID + "-c", async (e) => { const z = await map.getSource(ID).getClusterExpansionZoom(e.features[0].properties.cluster_id); map.easeTo({ center: e.features[0].geometry.coordinates, zoom: Math.min(z + 0.5, 12) }); });
      const un2 = ctx.pointer(ID + "-p", (e) => reopen(e.features[0].properties.i));
      s.un = () => { un1(); un2(); map.off("moveend", later); clearTimeout(timer); };
    },
    off(ctx) {
      const map = ctx.map; ctx.state.dead = true; if (ctx.state.un) ctx.state.un(); if (ctx.state.filters) ctx.state.filters.remove();
      for (const l of [ID + "-p", ID + "-n", ID + "-c"]) if (map.getLayer(l)) map.removeLayer(l);
      if (map.getSource(ID)) map.removeSource(ID);
    },
  });
})();
