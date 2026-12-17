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
  // The Kp forecast (NOAA SWPC, 3-hour steps, up to 3 days ahead) has no aurora grid: OVATION only has the next 30 to 90 minutes. For the later frames the oval is
  // estimated from the forecast Kp alone: a band around the geomagnetic auroral latitude (about 68.5 degrees at Kp 0, 2 degrees closer to the equator per Kp step),
  // as wide and as bright as that Kp makes it. It is an estimate of where the oval sits, not a forecast of the glow itself; the bar says so.
  const MAG_POLE = [80.65, -72.68];   // the geomagnetic (dipole) north pole
  function magLat(lat, lon) {
    const a = lat * rad, b = MAG_POLE[0] * rad, dl = (lon - MAG_POLE[1]) * rad;
    return Math.asin(Math.max(-1, Math.min(1, Math.sin(a) * Math.sin(b) + Math.cos(a) * Math.cos(b) * Math.cos(dl)))) / rad;
  }
  function kpGrid(kp) {   // same layout as the OVATION grid: rows from latitude -90, 361 columns from longitude 0
    const grid = new Float32Array(361 * 181), c = 68.5 - 2 * kp, w = 4.5 + 0.35 * kp, peak = Math.min(100, 12 + 9 * kp);
    for (let la = 0; la <= 180; la++) for (let lo = 0; lo <= 360; lo++) { const d = (Math.abs(magLat(la - 90, lo)) - c) / w; if (d > -3.5 && d < 3.5) grid[la * 361 + lo] = peak * Math.exp(-d * d / 2); }
    return grid;
  }
  // the Kp forecast rows still to come: [{ t (ms), kp }], at most 24 steps
  function kpFrames(rows, now) {
    return (rows || []).map((r) => ({ t: Date.parse(String(r.time_tag).replace(" ", "T") + "Z"), kp: Number(r.kp), obs: r.observed })).filter((r) => isFinite(r.t) && isFinite(r.kp) && r.obs !== "observed" && r.t > now - 3 * 3600e3).sort((a, b) => a.t - b.t).slice(0, 24);
  }
  const HEMI = { n: [-30, 66], s: [140, -66] };
  Earthdar.register({
    id: "aurora", cat: "space", label: "Aurora", title: "Aurora Forecast", kind: "overlay", help: "Aurora forecast for the next 30 to 90 minutes (NOAA SWPC), and the estimated oval for the Kp forecast of the next days",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      if (!map.getSource("aurora")) {
        map.addSource("aurora", { type: "image", url: BLANK, coordinates: COORDS });
        map.addLayer({ id: "aurora", type: "raster", source: "aurora", paint: { "raster-opacity": 1, "raster-fade-duration": 0, "raster-resampling": "linear" } }, ctx.firstSymbol());
      }
      show(map, ["aurora"], true);
      const pl = ctx.params && ctx.params.place; if (pl) ctx.mark([pl.lon, pl.lat]);   // a city page (src/aurora-pages.js): the frame on the city
      // hemisphere: the grid covers both, this flies the view to the north or the south oval and follows the map back
      const south0 = (pl ? pl.lat : map.getCenter().lat) < 0;
      const bar = ctx.filters([{ key: "hemi", label: "Hemisphere", options: [["n", "North"], ["s", "South"]], value: south0 ? "s" : "n", onChange(v) { map.flyTo({ center: HEMI[v], zoom: Math.max(2, Math.min(map.getZoom(), 3)), duration: 1200 }); } }], { readout: true }); s.bar = bar; bar.readout("Aurora");
      s.follow = () => { const c = map.getCenter().lat; if (Math.abs(c) > 20) bar.set("hemi", c < 0 ? "s" : "n"); };
      map.on("moveend", s.follow);
      s.legend = ctx.legend({ key: "aurora", lo: "Low", hi: "High", grad: "linear-gradient(90deg," + AUR.map((a) => "rgb(" + a[1] + "," + a[2] + "," + a[3] + ")").join(",") + ")" });
      const [d, kp, kpf] = await Promise.all([
        ctx.getJSON("https://services.swpc.noaa.gov/json/ovation_aurora_latest.json"),
        ctx.getJSON("https://services.swpc.noaa.gov/products/noaa-planetary-k-index.json").catch(() => null),
        ctx.getJSON("https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json").catch(() => null),
      ]);
      if (!ctx.isOn()) return;
      const grid = new Float32Array(361 * 181);
      d.coordinates.forEach((c) => { const lo = Math.round(c[0]) % 360, la = Math.round(c[1]) + 90; if (la >= 0 && la <= 180) { grid[la * 361 + lo] = c[2]; if (lo === 0) grid[la * 361 + 360] = c[2]; } });
      const cv = document.createElement("canvas"); paintAurora(cv, grid);
      const nowUrl = cv.toDataURL("image/png");
      const src = map.getSource("aurora"); if (src) src.updateImage({ url: nowUrl, coordinates: COORDS });
      const last = kp && kp[kp.length - 1], kpNow = last ? Number(last.Kp != null ? last.Kp : last[1]) : null;
      const readNow = () => bar.readout("Aurora" + (kpNow != null ? " · Kp <b>" + kpNow.toFixed(1) + "</b>" : ""), "Kp index: geomagnetic activity, 0 (quiet) to 9 (extreme storm)");
      readNow();
      // the time bar: Now, then every 3 hours of the Kp forecast as far as NOAA gives it
      const fr = kpFrames(kpf, Date.now());
      if (fr.length) {
        const urls = { 0: nowUrl }, fmt = (t) => new Date(t).toLocaleString([], { weekday: "short", hour: "numeric" });
        let at = 0, timer = null;
        const showFrame = (i) => {
          at = Math.max(0, Math.min(fr.length, i));
          if (!urls[at]) { const c2 = document.createElement("canvas"); paintAurora(c2, kpGrid(fr[at - 1].kp)); urls[at] = c2.toDataURL("image/png"); }
          const sc = map.getSource("aurora"); if (sc) sc.updateImage({ url: urls[at], coordinates: COORDS });
          if (at === 0) { readNow(); s.tp.update({ index: 0, text: "Now", sub: kpNow != null ? "Kp " + kpNow.toFixed(1) : "" }); }
          else { const f = fr[at - 1]; bar.readout("Kp <b>" + f.kp.toFixed(1) + "</b> forecast · estimated oval", "NOAA's Kp forecast; the oval is estimated from Kp (the aurora grid itself only reaches 90 minutes ahead)"); s.tp.update({ index: at, text: fmt(f.t), sub: "Kp " + f.kp.toFixed(1) }); }
        };
        const stop = () => { clearInterval(timer); timer = null; s.tp.update({ playing: false }); };
        s.tp = ctx.transport({
          count: fr.length + 1, nowIndex: 0,
          onScrub(i) { stop(); showFrame(i); },
          onToggle() { if (timer) return stop(); s.tp.update({ playing: true }); timer = setInterval(() => showFrame(at >= fr.length ? 0 : at + 1), 1100); },
          onStep(dv) { stop(); showFrame(at + dv); },
          onNow() { stop(); showFrame(0); },
        });
        s.stopPlay = () => clearInterval(timer);
        showFrame(0);
      }
      // the fresh OVATION grid for the city pages (public/js/aurora-city.js): rows from latitude -90, 361 columns from longitude 0 (the first one repeated)
      window.EarthdarAurora = { grid, obs: d["Observation Time"], fc: d["Forecast Time"], kp: kpNow };
      document.dispatchEvent(new CustomEvent("earthdar:aurora", { detail: window.EarthdarAurora }));
      s.refresh = setInterval(() => Earthdar.reload("aurora"), 5 * 60000);
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.stopPlay) s.stopPlay(); if (s.follow) ctx.map.off("moveend", s.follow); if (s.tp) s.tp.destroy(); if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove(); show(ctx.map, ["aurora"], false); },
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
  // the night side as nested bands: the Sun below the horizon (0), civil (-6), nautical (-12) and astronomical (-18 degrees) twilight limits; each polygon is
  // everything darker than its limit, so the four overlap and the night gets darker toward the middle. The limit is found per longitude by walking from the night pole toward the Sun.
  const TWILIGHT = [0, -6, -12, -18];
  function nightPolygon(date) {
    const s = sun(date), sd = Math.sin(s.dec), cd = Math.cos(s.dec), pole = s.dec > 0 ? -90 : 90, step = s.dec > 0 ? 0.5 : -0.5;
    const alt = (lat, lon) => Math.asin(Math.max(-1, Math.min(1, Math.sin(lat * rad) * sd + Math.cos(lat * rad) * cd * Math.cos((lon - s.lon) * rad)))) / rad;
    const feats = TWILIGHT.map((h0) => {
      // 2026-12-16: when the Sun is within |h0| degrees of the equator (declination), the night pole is not dark enough for this band and walking from the pole finds nothing: the band is then a
      // closed circle, everything within 90 + h0 degrees of the point opposite the Sun, and it touches neither pole. Drawn as a ring (copies shifted by 360 degrees where it crosses the date line).
      if (h0 < 0 && Math.abs(s.lat) <= -h0) {
        const r = (90 + h0) * rad, pc = -s.dec, lc = ((s.lon + 180 + 540) % 360) - 180, ring = [];
        for (let b = 0; b <= 360; b += 3) {
          const br = b * rad, la = Math.asin(Math.sin(pc) * Math.cos(r) + Math.cos(pc) * Math.sin(r) * Math.cos(br));
          const dl = Math.atan2(Math.sin(br) * Math.sin(r) * Math.cos(pc), Math.cos(r) - Math.sin(pc) * Math.sin(la)) / rad;
          ring.push([lc + dl, la / rad]);
        }
        ring[ring.length - 1] = ring[0].slice();
        const lo = Math.min(...ring.map((p) => p[0])), hi = Math.max(...ring.map((p) => p[0]));
        const copies = [ring].concat(lo < -180 ? [ring.map((p) => [p[0] + 360, p[1]])] : [], hi > 180 ? [ring.map((p) => [p[0] - 360, p[1]])] : []);
        return { type: "Feature", geometry: copies.length === 1 ? { type: "Polygon", coordinates: [ring] } : { type: "MultiPolygon", coordinates: copies.map((c) => [c]) }, properties: { h: h0 } };
      }
      const pts = [];
      for (let lon = -180; lon <= 180; lon += 2) {
        let lat = pole, prev = alt(pole, lon), end = -pole;
        if (prev >= h0) { pts.push([lon, pole * 0.999]); continue; }
        let found = false;
        for (let k = 1; k <= 360; k++) { const l2 = pole + k * step, a2 = alt(l2, lon); if (a2 >= h0) { lat = l2 - step + step * (h0 - prev) / (a2 - prev); found = true; break; } prev = a2; }
        pts.push([lon, found ? lat : end * 0.999]);
      }
      const edge = pole * 0.999;
      return { type: "Feature", geometry: { type: "Polygon", coordinates: [pts.concat([[180, edge], [-180, edge], pts[0]])] }, properties: { h: h0 } };
    });
    return { sun: s, polys: feats };
  }
  Earthdar.register({
    id: "daynight", cat: "space", label: "Day & Night", title: "Day and Night on Earth", kind: "overlay", help: "Where it is dark and where the Sun is overhead, with the twilight bands; the slider moves the time a day either way",
    on(ctx) {
      const map = ctx.map;
      if (!map.getSource("daynight")) {
        map.addSource("daynight", { type: "geojson", data: empty() });
        map.addSource("sunpos", { type: "geojson", data: empty() });
        map.addLayer({ id: "daynight", type: "fill", source: "daynight", paint: { "fill-color": "#0b1d3a", "fill-opacity": 0.14 } }, ctx.firstSymbol());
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
      if (!at) ctx.state.legend = ctx.legend({ key: "twilight", lo: "Civil twilight", hi: "Astronomical night", grad: "linear-gradient(90deg,rgba(11,29,58,.14),rgba(11,29,58,.45))" });
      const f = (v, a, b) => Math.abs(v).toFixed(1) + "° " + (v >= 0 ? a : b), when = (d) => d.toLocaleString([], { month: "short", day: "numeric", year: "numeric", hour: "2-digit", minute: "2-digit", hour12: false, timeZone: "UTC" }) + " UTC";
      let sunAt = null, fixed = null;   // fixed: the time the slider chose (null = live)
      const STEP = 30 * 60000, MID = 48;   // a day either way in half-hour steps
      function tick() {
        const when0 = at || (fixed ? new Date(fixed) : new Date()), n = nightPolygon(when0);
        map.getSource("daynight").setData({ type: "FeatureCollection", features: n.polys });
        map.getSource("sunpos").setData({ type: "Feature", geometry: { type: "Point", coordinates: [n.sun.lon, n.sun.lat] }, properties: {} });
        sunAt = n.sun;
        const over = "Sun over <b>" + Math.abs(n.sun.lat).toFixed(0) + "°" + (n.sun.lat >= 0 ? "N" : "S") + " " + Math.abs(n.sun.lon).toFixed(0) + "°" + (n.sun.lon >= 0 ? "E" : "W") + "</b>";
        if (at) bar.readout("<b>" + when(at) + "</b>" + (moon ? "&nbsp;· Moon over&nbsp;<b>" + Math.abs(moon[1]).toFixed(0) + "°" + (moon[1] >= 0 ? "N" : "S") + " " + Math.abs(moon[0]).toFixed(0) + "°" + (moon[0] >= 0 ? "E" : "W") + "</b>" : ""));
        else bar.readout(over, "Twilight: civil (Sun 0 to 6 degrees below the horizon), nautical (6 to 12), astronomical (12 to 18), then full night");
      }
      // the time slider: now, a day back and a day ahead (not on a lunar eclipse page, which is frozen at its own time)
      if (!at) {
        let playing = null;
        const show2 = (i) => {
          fixed = i === MID ? null : Date.now() + (i - MID) * STEP; tick();
          const d = new Date(fixed || Date.now());
          ctx.state.tp.update({ index: i, text: i === MID ? "Now" : d.toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" }), sub: "UTC " + d.toISOString().slice(11, 16) });
          ctx.state.at = i;
        };
        const halt = () => { clearInterval(playing); playing = null; ctx.state.tp.update({ playing: false }); };
        ctx.state.tp = ctx.transport({
          count: 2 * MID + 1, nowIndex: MID,
          onScrub(i) { halt(); show2(i); },
          onToggle() { if (playing) return halt(); ctx.state.tp.update({ playing: true }); playing = setInterval(() => show2(ctx.state.at >= 2 * MID ? 0 : ctx.state.at + 1), 400); },
          onStep(dv) { halt(); show2(Math.max(0, Math.min(2 * MID, ctx.state.at + dv))); },
          onNow() { halt(); show2(MID); },
        });
        ctx.state.halt = () => clearInterval(playing);
        ctx.state.at = MID; show2(MID);
      } else tick();
      if (!at) ctx.state.t = setInterval(() => { if (!fixed) tick(); }, 30000);
      ctx.state.un = ctx.pointer("sunpos", (e) => {
        ctx.detail({ lngLat: e.features[0].geometry.coordinates, title: "Sun", sub: at ? "Overhead at " + when(at) : fixed ? "Overhead at " + when(new Date(fixed)) : "Overhead now", rows: [["Latitude", f(sunAt.lat, "N", "S")], ["Longitude", f(sunAt.lon, "E", "W")], ["Declination", (sunAt.dec / rad).toFixed(1) + "°"]] });
      });
      if (moon) ctx.state.un2 = ctx.pointer("moonpos", () => ctx.detail({ lngLat: moon, title: "Moon", sub: "Overhead at " + when(at || new Date()), rows: [["Latitude", f(moon[1], "N", "S")], ["Longitude", f(moon[0], "E", "W")]] }));
    },
    off(ctx) { const s = ctx.state; clearInterval(s.t); if (s.halt) s.halt(); if (s.un) s.un(); if (s.un2) s.un2(); if (s.tp) s.tp.destroy(); if (s.legend) s.legend.remove(); if (s.bar) s.bar.remove(); show(ctx.map, ["daynight", "sunpos", "moonpos"], false); },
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
        map.addLayer({ id: "sat-orbit-case", type: "line", source: "sat-orbit", paint: { "line-color": "#000", "line-width": 4.5, "line-opacity": 0.7 } });
        map.addLayer({ id: "sat-orbit", type: "line", source: "sat-orbit", paint: { "line-color": "#ffd43b", "line-width": 2, "line-dasharray": [3, 2] } });
        map.addLayer({ id: "sats", type: "circle", source: "sats", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, ["case", ["==", ["get", "iss"], 1], 7, 4.5], 6, ["case", ["==", ["get", "iss"], 1], 11, 8]], "circle-color": ["case", ["==", ["get", "iss"], 1], "#ffd43b", "#fff"], "circle-stroke-color": "#000", "circle-stroke-width": 1.8 } });
        map.addLayer({ id: "sats-name", type: "symbol", source: "sats", minzoom: 1, filter: ["==", ["get", "label"], 1], layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-offset": [0, 1.2], "text-optional": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 2 } });
      }
      show(map, ["sats", "sat-orbit-case", "sat-orbit", "sats-name"], true);
      const bar = ctx.filters([
        { key: "group", label: "Satellite group", value: s.group, options: GROUPS, onChange: (v) => { s.group = v; s.sel = null; map.getSource("sat-orbit").setData(empty()); ctx.store.set("sat.group", v); load(true); } },
      ], { readout: true });
      s.bar = bar;
      let recs = [];
      const D2 = 2 * Math.PI, MI = 0.621371;
      const kmText = (km) => Math.round(km).toLocaleString() + " km (" + Math.round(km * MI).toLocaleString() + " mi)";
      const short = (km) => (km >= 1000 ? Math.round(km / 1000) + "k" : String(Math.round(km)));
      const ISS = "25544";   // the ISS (ZARYA): selected, with its orbit, when the Stations group opens
      async function load(picked) {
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
          const rank = (x) => (x.id === ISS ? 0 : /^ISS /.test(x.title) ? 1 : /^(CSS|TIANGONG)/i.test(x.title) ? 2 : 3);   // the stations first: the ISS, its modules, Tiangong
          ctx.setItems(s.items, { noun: "satellites", empty: "No satellites", sorts: [["Stations first", (a, b) => rank(a) - rank(b) || a.title.localeCompare(b.title)], ["Name", (a, b) => a.title.localeCompare(b.title)], ["Altitude", (a, b) => a.r.alt - b.r.alt], ["Speed", (a, b) => b.r.v - a.r.v]] });
          tick();
          // the ISS is selected from the start: its path for the next 110 minutes is on the map, and on the ISS page its detail is open
          if (s.group === "stations" && recs.some((x) => x.id === ISS) && !s.sel) { s.sel = ISS; drawOrbit(ISS); if (ctx.params.group && !picked) ctx.openItem(ISS, { move: false }); }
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
        recs.forEach((r) => { const p = pos(r, now); if (p) { r.ll = [p.lon, p.lat]; r.alt = p.alt; r.v = p.v; feats.push({ type: "Feature", geometry: { type: "Point", coordinates: r.ll }, properties: { id: r.id, name: r.name, label: big ? 1 : 0, iss: r.id === ISS ? 1 : 0 } }); } });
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
    off(ctx) { clearInterval(ctx.state.t); if (ctx.state.un) ctx.state.un(); if (ctx.state.bar) ctx.state.bar.remove(); show(ctx.map, ["sats", "sat-orbit-case", "sat-orbit", "sats-name"], false); },
  });
  if (typeof module !== "undefined" && module.exports) module.exports = { sun, nightPolygon, kpGrid, kpFrames, magLat, TWILIGHT };   // for tools/space.test.mjs
})();
