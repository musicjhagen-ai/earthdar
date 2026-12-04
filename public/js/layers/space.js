/* Space layers: aurora forecast (NOAA SWPC Ovation), day and night (computed here), satellites and the ISS (CelesTrak orbits, propagated here with satellite.js). */
(function () {
  "use strict";
  const empty = () => ({ type: "FeatureCollection", features: [] });
  const rad = Math.PI / 180;
  function show(map, ids, on) { ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); }); }

  /* ---------- aurora ---------- */
  // The Ovation grid (1 degree, probability 0..100) is painted into a Web Mercator picture and shown as an image source: one smooth glow, flat or on the globe
  // (single circles or a heatmap piled up into rings near the pole of a globe, where the 1 degree rows converge).
  const SZ = 1024, LAT_MAX = 85.0511287798, COORDS = [[-180, LAT_MAX], [180, LAT_MAX], [180, -LAT_MAX], [-180, -LAT_MAX]];
  const BLANK = "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII=";
  const AUR = [[4, 47, 180, 87], [25, 123, 237, 60], [50, 255, 230, 0], [75, 255, 138, 0], [100, 255, 45, 45]];
  const mercLat = (y) => Math.atan(Math.sinh(Math.PI * (1 - 2 * y))) / rad;
  function paintAurora(cv, grid) {            // grid: Float32Array(361 * 181), index (lat + 90) * 361 + lon (lon 0..360, the first column repeated)
    cv.width = cv.height = SZ;
    const g = cv.getContext("2d"), img = g.createImageData(SZ, SZ), px = img.data, W = 361;
    for (let y = 0; y < SZ; y++) {
      const lat = mercLat((y + 0.5) / SZ), sy = lat + 90, j = Math.min(179, Math.floor(sy)), fy = sy - j;
      for (let x = 0; x < SZ; x++) {
        const sx = (((x + 0.5) / SZ * 360 - 180) % 360 + 360) % 360, i = Math.floor(sx), fx = sx - i;
        const p = (grid[j * W + i] * (1 - fx) + grid[j * W + i + 1] * fx) * (1 - fy) + (grid[(j + 1) * W + i] * (1 - fx) + grid[(j + 1) * W + i + 1] * fx) * fy;
        if (p < 3) continue;
        let k = 1; while (k < AUR.length - 1 && AUR[k][0] < p) k++;
        const a = AUR[k - 1], c = AUR[k], t = Math.max(0, Math.min(1, (p - a[0]) / (c[0] - a[0])));
        const o = (y * SZ + x) * 4;
        px[o] = a[1] + (c[1] - a[1]) * t; px[o + 1] = a[2] + (c[2] - a[2]) * t; px[o + 2] = a[3] + (c[3] - a[3]) * t;
        px[o + 3] = 255 * Math.min(0.88, 0.1 + p / 70);
      }
    }
    g.putImageData(img, 0, 0);
  }
  Earthdar.register({
    id: "aurora", cat: "space", label: "Aurora", title: "Aurora Forecast", kind: "overlay", help: "Aurora forecast for the next 30 to 90 minutes (NOAA SWPC)",
    async on(ctx) {
      const map = ctx.map;
      if (!map.getSource("aurora")) {
        map.addSource("aurora", { type: "image", url: BLANK, coordinates: COORDS });
        map.addLayer({ id: "aurora", type: "raster", source: "aurora", paint: { "raster-opacity": 1, "raster-fade-duration": 0, "raster-resampling": "linear" } }, ctx.firstSymbol());
      }
      show(map, ["aurora"], true);
      const pl = ctx.params && ctx.params.place; if (pl) ctx.mark([pl.lon, pl.lat]);   // a city page (src/aurora-pages.js): the frame on the city
      const bar = ctx.filters([], { readout: true }); ctx.state.bar = bar; bar.readout("Aurora");
      ctx.state.legend = ctx.legend({ key: "aurora", lo: "Low", hi: "High", grad: "linear-gradient(90deg," + AUR.map((a) => "rgb(" + a[1] + "," + a[2] + "," + a[3] + ")").join(",") + ")" });
      const [d, kp] = await Promise.all([
        ctx.getJSON("https://services.swpc.noaa.gov/json/ovation_aurora_latest.json"),
        ctx.getJSON("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json").catch(() => null),
      ]);
      if (!ctx.isOn()) return;
      const grid = new Float32Array(361 * 181);
      d.coordinates.forEach((c) => { const lo = Math.round(c[0]) % 360, la = Math.round(c[1]) + 90; if (la >= 0 && la <= 180) { grid[la * 361 + lo] = c[2]; if (lo === 0) grid[la * 361 + 360] = c[2]; } });
      const cv = document.createElement("canvas"); paintAurora(cv, grid);
      const src = map.getSource("aurora"); if (src) src.updateImage({ url: cv.toDataURL("image/png"), coordinates: COORDS });
      const last = kp && kp[kp.length - 1];
      bar.readout("Aurora" + (last ? " · Kp <b>" + Number(last.Kp != null ? last.Kp : last[1]).toFixed(1) + "</b>" : ""));
      // the fresh OVATION grid for the city pages (public/js/aurora-city.js): rows from latitude -90, 361 columns from longitude 0 (the first one repeated)
      window.EarthdarAurora = { grid, obs: d["Observation Time"], fc: d["Forecast Time"], kp: last ? Number(last.Kp != null ? last.Kp : last[1]) : null };
      document.dispatchEvent(new CustomEvent("earthdar:aurora", { detail: window.EarthdarAurora }));
      ctx.state.refresh = setInterval(() => Earthdar.reload("aurora"), 5 * 60000);
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.bar) ctx.state.bar.remove(); if (ctx.state.legend) ctx.state.legend.remove(); show(ctx.map, ["aurora"], false); },
  });

  /* ---------- day and night ---------- */
  function sun(date) {
    const n = date.getTime() / 864e5 - 10957.5;                                   // days since J2000
    const L = (280.46 + 0.9856474 * n) % 360, g = ((357.528 + 0.9856003 * n) % 360) * rad;
    const lam = (L + 1.915 * Math.sin(g) + 0.02 * Math.sin(2 * g)) * rad, eps = (23.439 - 4e-7 * n) * rad;
    const dec = Math.asin(Math.sin(eps) * Math.sin(lam)), ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
    const gmst = ((280.46061837 + 360.98564736629 * n) % 360) * rad;
    let lon = (ra - gmst) / rad; lon = ((lon + 540) % 360) - 180;
    return { lat: dec / rad, lon, dec };
  }
  function nightPolygon(date) {
    const s = sun(date), pts = [];
    for (let lon = -180; lon <= 180; lon += 2) pts.push([lon, Math.atan(-Math.cos((lon - s.lon) * rad) / Math.tan(s.dec || 1e-6)) / rad]);
    const pole = s.dec > 0 ? -89.9 : 89.9;
    return { sun: s, poly: { type: "Feature", geometry: { type: "Polygon", coordinates: [pts.concat([[180, pole], [-180, pole], pts[0]])] }, properties: {} } };
  }
  Earthdar.register({
    id: "daynight", cat: "space", label: "Day & Night", title: "Day and Night on Earth", kind: "overlay", help: "Where it is dark right now and where the Sun is overhead",
    on(ctx) {
      const map = ctx.map;
      if (!map.getSource("daynight")) {
        map.addSource("daynight", { type: "geojson", data: empty() });
        map.addSource("sunpos", { type: "geojson", data: empty() });
        map.addLayer({ id: "daynight", type: "fill", source: "daynight", paint: { "fill-color": "#0b1d3a", "fill-opacity": 0.38 } }, ctx.firstSymbol());
        map.addLayer({ id: "sunpos", type: "circle", source: "sunpos", paint: { "circle-radius": 9, "circle-color": "#ffd43b", "circle-stroke-color": "#000", "circle-stroke-width": 2 } });
      }
      // a lunar eclipse page (/lunar-eclipses/<date>) freezes the map at greatest eclipse (params.at) and marks where the Moon is overhead (params.moon [lng, lat])
      const at = ctx.params.at ? new Date(ctx.params.at) : null, moon = Array.isArray(ctx.params.moon) ? ctx.params.moon : null;
      if (moon && !map.getSource("moonpos")) {
        map.addSource("moonpos", { type: "geojson", data: empty() });
        map.addLayer({ id: "moonpos", type: "circle", source: "moonpos", paint: { "circle-radius": 9, "circle-color": "#fff", "circle-stroke-color": "#000", "circle-stroke-width": 2 } });
      }
      if (moon) map.getSource("moonpos").setData({ type: "Feature", geometry: { type: "Point", coordinates: moon }, properties: {} });
      show(map, ["daynight", "sunpos"].concat(moon ? ["moonpos"] : []), true);
      const bar = ctx.filters([], { readout: true }); ctx.state.bar = bar; bar.readout("--");
      const f = (v, a, b) => Math.abs(v).toFixed(1) + "° " + (v >= 0 ? a : b), when = (d) => d.toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }) + " UTC";
      let sunAt = null;
      function tick() {
        const n = nightPolygon(at || new Date());
        map.getSource("daynight").setData({ type: "FeatureCollection", features: [n.poly] });
        map.getSource("sunpos").setData({ type: "Feature", geometry: { type: "Point", coordinates: [n.sun.lon, n.sun.lat] }, properties: {} });
        sunAt = n.sun;
        if (at) bar.readout("<b>" + when(at) + "</b>" + (moon ? "&nbsp;· Moon over&nbsp;<b>" + Math.abs(moon[1]).toFixed(0) + "°" + (moon[1] >= 0 ? "N" : "S") + " " + Math.abs(moon[0]).toFixed(0) + "°" + (moon[0] >= 0 ? "E" : "W") + "</b>" : ""));
        else bar.readout("Sun over <b>" + Math.abs(n.sun.lat).toFixed(0) + "°" + (n.sun.lat >= 0 ? "N" : "S") + " " + Math.abs(n.sun.lon).toFixed(0) + "°" + (n.sun.lon >= 0 ? "E" : "W") + "</b>");
      }
      tick(); if (!at) ctx.state.t = setInterval(tick, 30000);
      ctx.state.un = ctx.pointer("sunpos", (e) => {
        ctx.detail({ lngLat: e.features[0].geometry.coordinates, title: "Sun", sub: at ? "Overhead at " + when(at) : "Overhead now", rows: [["Latitude", f(sunAt.lat, "N", "S")], ["Longitude", f(sunAt.lon, "E", "W")], ["Declination", (sunAt.dec / rad).toFixed(1) + "°"]] });
      });
      if (moon) ctx.state.un2 = ctx.pointer("moonpos", () => ctx.detail({ lngLat: moon, title: "Moon", sub: "Overhead at " + when(at || new Date()), rows: [["Latitude", f(moon[1], "N", "S")], ["Longitude", f(moon[0], "E", "W")]] }));
    },
    off(ctx) { clearInterval(ctx.state.t); if (ctx.state.un) ctx.state.un(); if (ctx.state.un2) ctx.state.un2(); if (ctx.state.bar) ctx.state.bar.remove(); show(ctx.map, ["daynight", "sunpos", "moonpos"], false); },
  });

  /* ---------- satellites ---------- */
  // CelesTrak asks for one download per group every 2 hours and answers some browsers with 403 (checked from the live site 2026-12-01), so the orbits come from our Worker (/api/sats, cached 2 h at the edge); the text is also kept in the browser's cache for 2 h
  async function tleText(group) {
    const url = "/api/sats?group=" + encodeURIComponent(group), key = location.origin + "/__tle/" + group;
    let cache = null, hit = null;
    try { cache = await caches.open("earthdar-tle"); hit = await cache.match(key); } catch (e) { /* no cache storage: fetch every time */ }
    if (hit && Date.now() - Number(hit.headers.get("x-saved")) < 2 * 3600e3) return hit.text();
    try {
      const r = await fetch(url); if (!r.ok) throw new Error(r.status);
      const text = await r.text();
      if (cache) try { await cache.put(key, new Response(text, { headers: { "x-saved": String(Date.now()) } })); } catch (e) { /* too big or blocked: fine */ }
      return text;
    } catch (e) { if (hit) return hit.text(); throw e; }
  }
  const GROUPS = [["stations", "Stations"], ["weather", "Weather"], ["gps-ops", "GPS"], ["starlink", "Starlink"]];
  Earthdar.register({
    id: "satellites", cat: "space", label: "Satellites", title: "Live Satellite Tracker", kind: "points", help: "The ISS and other satellites, live positions; click one for its orbit",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      if (!window.satellite) { ctx.notice("Satellite math failed to load"); return; }
      s.group = ctx.params.group || ctx.store.get("sat.group", "stations");   // the ISS page opens on the stations group
      if (!map.getSource("sats")) {
        map.addSource("sats", { type: "geojson", data: empty() });
        map.addSource("sat-orbit", { type: "geojson", data: empty() });
        map.addLayer({ id: "sat-orbit", type: "line", source: "sat-orbit", paint: { "line-color": "#000", "line-width": 2, "line-dasharray": [3, 2] } });
        map.addLayer({ id: "sats", type: "circle", source: "sats", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 3, 6, 7], "circle-color": "#fff", "circle-stroke-color": "#000", "circle-stroke-width": 1.5 } });
        map.addLayer({ id: "sats-name", type: "symbol", source: "sats", minzoom: 2, filter: ["==", ["get", "label"], 1], layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-offset": [0, 1.2], "text-optional": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 2 } });
      }
      show(map, ["sats", "sat-orbit", "sats-name"], true);
      const bar = ctx.filters([
        { key: "group", label: "Satellite group", value: s.group, options: GROUPS, onChange: (v) => { s.group = v; s.sel = null; map.getSource("sat-orbit").setData(empty()); ctx.store.set("sat.group", v); load(); } },
      ], { readout: true });
      s.bar = bar;
      let recs = [];
      const D2 = 2 * Math.PI, MI = 0.621371;
      const kmText = (km) => Math.round(km).toLocaleString() + " km (" + Math.round(km * MI).toLocaleString() + " mi)";
      const short = (km) => (km >= 1000 ? Math.round(km / 1000) + "k" : String(Math.round(km)));
      async function load() {
        ctx.notice("");
        try {
          const lines = (await tleText(s.group)).split(String.fromCharCode(10)).map((x) => x.trim()).filter(Boolean);
          if (!ctx.isOn()) return;
          recs = [];
          for (let i = 0; i + 2 < lines.length; i += 3) { try { const rec = satellite.twoline2satrec(lines[i + 1], lines[i + 2]); if (!rec.error) recs.push({ id: lines[i + 1].slice(2, 7).trim(), name: lines[i].trim().replace(/^0 /, ""), rec, ll: [0, 0], alt: 0, v: 0 }); } catch (e) { /* skip a bad element set */ } }
          const now = new Date();
          s.items = recs.map((r) => {
            const p = pos(r, now); if (p) { r.ll = [p.lon, p.lat]; r.alt = p.alt; r.v = p.v; }
            const it = { id: r.id, r, lngLat: r.ll, badge: short(r.alt), title: r.name, sub: "" };
            // the detail is built when it opens: the numbers are those of that moment, and the orbit is drawn then
            it.detail = () => {
              const q = pos(r, new Date()) || { lat: r.ll[1], lon: r.ll[0], alt: r.alt, v: r.v };
              s.sel = r.id; drawOrbit(r.id);
              return {
                title: r.name, sub: "NORAD " + r.id, link: { href: "https://www.n2yo.com/satellite/?s=" + r.id, label: "N2YO" },
                onClose: () => { s.sel = null; map.getSource("sat-orbit").setData(empty()); },
                rows: [["Latitude", Math.abs(q.lat).toFixed(2) + "° " + (q.lat >= 0 ? "N" : "S")], ["Longitude", Math.abs(q.lon).toFixed(2) + "° " + (q.lon >= 0 ? "E" : "W")], ["Altitude", kmText(q.alt)], ["Speed", q.v.toFixed(2) + " km/s"], ["Period", (D2 / r.rec.no).toFixed(1) + " min"], ["Inclination", (r.rec.inclo / rad).toFixed(1) + "°"]],
              };
            };
            return it;
          });
          setSub();
          ctx.setItems(s.items, { noun: "satellites", empty: "No satellites", sorts: [["Name", (a, b) => a.title.localeCompare(b.title)], ["Altitude", (a, b) => a.r.alt - b.r.alt], ["Speed", (a, b) => b.r.v - a.r.v]] });
          tick();
        } catch (e) { ctx.notice("Satellite data unavailable"); }
      }
      function setSub() { s.items.forEach((it) => { it.badge = short(it.r.alt); it.sub = Math.round(it.r.alt).toLocaleString() + " km · " + it.r.v.toFixed(1) + " km/s"; }); }
      function pos(r, date) {
        const pv = satellite.propagate(r.rec, date); if (!pv.position) return null;
        const gmst = satellite.gstime(date), g = satellite.eciToGeodetic(pv.position, gmst);
        return { lon: satellite.degreesLong(g.longitude), lat: satellite.degreesLat(g.latitude), alt: g.height, v: pv.velocity ? Math.hypot(pv.velocity.x, pv.velocity.y, pv.velocity.z) : 0 };
      }
      let n = 0;
      function tick() {
        const now = new Date(), feats = [], big = recs.length <= 120;
        recs.forEach((r) => { const p = pos(r, now); if (p) { r.ll = [p.lon, p.lat]; r.alt = p.alt; r.v = p.v; feats.push({ type: "Feature", geometry: { type: "Point", coordinates: r.ll }, properties: { id: r.id, name: r.name, label: big ? 1 : 0 } }); } });
        (s.items || []).forEach((x) => { x.lngLat = x.r.ll; });
        if (s.items && ++n % 15 === 1) setSub();
        map.getSource("sats").setData({ type: "FeatureCollection", features: feats });
        bar.readout("<b>" + feats.length.toLocaleString() + "</b>&nbsp;satellites");
        if (s.sel && ctx.panel.key() === s.sel) ctx.openItem(s.sel, { move: false });   // the detail follows the satellite (its orbit is drawn when it opens)
      }
      function drawOrbit(id) {
        const r = recs.find((x) => x.id === id); if (!r) return;
        const lines = [], now = Date.now(), period = D2 / r.rec.no, step = Math.max(1, period / 120); let cur = [], prev = null;
        for (let m = 0; m <= period; m += step) {
          const p = pos(r, new Date(now + m * 60000)); if (!p) continue;
          if (prev !== null && Math.abs(p.lon - prev) > 180) { lines.push(cur); cur = []; }
          cur.push([p.lon, p.lat]); prev = p.lon;
        }
        lines.push(cur);
        map.getSource("sat-orbit").setData({ type: "Feature", geometry: { type: "MultiLineString", coordinates: lines }, properties: {} });
      }
      await load();
      s.t = setInterval(tick, 2000);
      s.un = ctx.pointer("sats", (e) => { ctx.openItem(e.features[0].properties.id); });
    },
    off(ctx) { clearInterval(ctx.state.t); if (ctx.state.un) ctx.state.un(); if (ctx.state.bar) ctx.state.bar.remove(); show(ctx.map, ["sats", "sat-orbit", "sats-name"], false); },
  });
})();
