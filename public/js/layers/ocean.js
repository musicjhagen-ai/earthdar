/* Ocean forecast layers from NOAA GFS-Wave (WaveWatch III, public domain): Wave Height, Swell (3 partitions + wind waves), Wave Period, and Surf Spots.
   Load this file after wind.js: it uses window.EarthdarGfs (the shared forecast clock, unit tabs, legend and image-source fields of the GFS layers).
   Data: /data/waves/latest.json -> PNG frames built by pipeline/waves/build-waves.mjs (see that file for the encoding). The wave manifest is merged into the GFS manifest
   when wind.js asks for it (the wave frames get their own hours list, relative to the GFS run), so the wave layers follow the same clock, play button and slider as wind.
   Registers: waves, swell, waveperiod (fields, one at a time, with moving crest lines that show the direction of the waves) and surf (points, any number).
   Surf Spots: the spots are OpenStreetMap (ODbL), see pipeline/waves/build-surf-spots.mjs. */
(function () {
  "use strict";
  const G = window.EarthdarGfs, E = window.Earthdar;
  if (!G || !E) return;
  const RAD = Math.PI / 180, MAXLAT = 85.0511287798;
  const REDUCED = !!(window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)").matches);
  const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const nf = G.fmt.nf, clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
  if (!document.querySelector('link[href$="ocean.css"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/css/ocean.css"; document.head.appendChild(l); }

  /* ---------- the wave manifest joins the GFS manifest (before wind.js asks for it) ---------- */
  const MAN = "/data/gfs/latest.json", WAVES = "/data/waves/latest.json";
  const realFetch = window.fetch.bind(window);
  window.fetch = function (input, init) {
    const u = typeof input === "string" ? input : (input && input.url) || "";
    if (u.split("?")[0] !== MAN) return realFetch(input, init);
    return Promise.all([realFetch(input, init), realFetch(WAVES, { cache: "no-cache" }).then((r) => (r.ok ? r.json() : null)).catch(() => null)]).then(async ([r, w]) => {
      if (!r.ok || !w) return r;
      const gm = await r.clone().json();
      // the wave run may differ from the GFS run: every wave product carries its hours relative to the GFS run, the clock picks the newest frame at or before its time
      const off = Math.round((Date.parse(w.run) - Date.parse(gm.run)) / 3600000);
      for (const [name, P] of Object.entries(w.products)) gm.products[name] = Object.assign({}, P, { hours: w.hours.map((h) => h + off), files: P.files.map((f) => "../../waves/" + w.runId + "/" + f) });   // base is /data/gfs/<run>/
      gm.runId = gm.runId + "+" + w.runId;   // frame cache key
      gm.waveRun = w.runId;
      return new Response(JSON.stringify(gm), { status: 200, headers: { "content-type": "application/json" } });
    });
  };

  /* ---------- reading a wave grid (3 components: height, period, direction; height 0 = land) ---------- */
  /** Wave values at a point: bilinear over the wet nodes only. null when it is land (less than half of the weight is sea). */
  function waveAt(g, lon, lat) {
    const sx = (((lon % 360) + 360) % 360) / g.dlon, i0f = Math.floor(sx), fx = sx - i0f, i0 = i0f % g.nx, i1 = (i0 + 1) % g.nx;
    let sy = (90 - lat) / g.dlat; sy = clamp(sy, 0, g.ny - 1);
    let j0 = Math.floor(sy); if (j0 > g.ny - 2) j0 = g.ny - 2;
    const fy = sy - j0, d = g.d, nodes = [[i0, j0, (1 - fx) * (1 - fy)], [i1, j0, fx * (1 - fy)], [i0, j0 + 1, (1 - fx) * fy], [i1, j0 + 1, fx * fy]];
    let sw = 0, hs = 0, tp = 0, sxv = 0, syv = 0;
    for (const [i, j, w] of nodes) {
      const o = (j * g.nx + i) * 3, h = d[o]; if (!(h > 0)) continue;
      sw += w; hs += w * h; tp += w * d[o + 1]; const r = d[o + 2] * RAD; sxv += w * Math.sin(r); syv += w * Math.cos(r);
    }
    if (sw < 0.5) return null;
    return { hs: hs / sw, tp: tp / sw, dir: (Math.atan2(sxv, syv) / RAD + 360) % 360 };
  }
  const fromText = (deg) => "from " + COMPASS[Math.round(deg / 22.5) % 16] + " (" + Math.round(deg) + "°)";
  const fmtH = (m) => { const v = m * G.unit.factor("alt"); return (v < 10 ? nf(v, 1) : nf(v, 0)) + " " + G.unit.label("alt"); };

  /* ---------- color ramps (display units: meters, seconds) ---------- */
  // wave height: the top is 9 m (30 ft), not 20 m: typical open-ocean seas of 1 to 4 m used to sit in the palest third and the map read as empty
  const HS = [[0, 205, 232, 246, 0], [0.2, 150, 210, 240, 120], [0.5, 100, 185, 235, 170], [1, 50, 150, 225, 205], [2, 40, 110, 210, 225], [3, 80, 90, 200, 238], [4.5, 130, 60, 185, 246], [6, 190, 50, 150, 250], [7.5, 230, 70, 90, 253], [9, 150, 20, 50, 255]];
  const TP = [[0, 235, 240, 190, 120], [4, 215, 232, 170, 160], [7, 140, 212, 170, 195], [10, 60, 180, 195, 220], [13, 50, 130, 215, 232], [16, 80, 90, 205, 240], [19, 130, 60, 185, 246], [22, 190, 45, 145, 250], [26, 150, 20, 60, 254]];

  /** Painter for the raster of a wave product: component `chan` colored by `ramp`; a pixel is painted where the weight of the wet nodes around it is at least a half (smooth coast, no blocks). */
  function painter(chan, ramp, hsMin, shared) {
    const lut = G.lutFrom(ramp, 512), lo = ramp[0][0], span = ramp[ramp.length - 1][0] - lo, SZ = G.SZ;
    return (cv, g) => {
      shared.grid = g; shared.min = hsMin;
      const c2 = cv.getContext("2d"), img = c2.createImageData(SZ, SZ), out = new Uint32Array(img.data.buffer), d = g.d, nx = g.nx;
      const xi0 = new Int32Array(SZ), xi1 = new Int32Array(SZ), xf = new Float32Array(SZ);
      for (let x = 0; x < SZ; x++) { const sx = ((((x + 0.5) / SZ * 360 - 180) + 360) % 360) / g.dlon, i0 = Math.floor(sx); xi0[x] = i0 % nx; xi1[x] = (i0 + 1) % nx; xf[x] = sx - i0; }
      for (let y = 0; y < SZ; y++) {
        const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * ((y + 0.5) / SZ)))) / RAD;
        let sy = clamp((90 - lat) / g.dlat, 0, g.ny - 1), j0 = Math.floor(sy); if (j0 > g.ny - 2) j0 = g.ny - 2;
        const fy = sy - j0, r0 = j0 * nx, r1 = r0 + nx, row = y * SZ;
        for (let x = 0; x < SZ; x++) {
          const fx = xf[x], a = (r0 + xi0[x]) * 3, b = (r0 + xi1[x]) * 3, e = (r1 + xi0[x]) * 3, f = (r1 + xi1[x]) * 3;
          const w0 = (1 - fx) * (1 - fy), w1 = fx * (1 - fy), w2 = (1 - fx) * fy, w3 = fx * fy;
          const h0 = d[a], h1 = d[b], h2 = d[e], h3 = d[f];
          const m0 = h0 > 0 ? w0 : 0, m1 = h1 > 0 ? w1 : 0, m2 = h2 > 0 ? w2 : 0, m3 = h3 > 0 ? w3 : 0, sw = m0 + m1 + m2 + m3;
          if (sw < 0.5) continue;
          if ((m0 * h0 + m1 * h1 + m2 * h2 + m3 * h3) / sw < hsMin) continue;
          const v = (m0 * d[a + chan] + m1 * d[b + chan] + m2 * d[e + chan] + m3 * d[f + chan]) / sw;
          out[row + x] = lut[clamp(Math.round((v - lo) / span * 511), 0, 511)];
        }
      }
      c2.putImageData(img, 0, 0);
    };
  }

  /* ---------- moving crest lines: the direction the waves travel ---------- */
  function flow(ctx, shared) {
    const map = ctx.map, cv = document.createElement("canvas");
    cv.setAttribute("aria-hidden", "true"); cv.dataset.layer = ctx.id;   // data-layer: the Layers panel fades this canvas with its layer (js/fader.js)
    cv.style.cssText = "position:absolute;left:0;top:0;width:100%;height:100%;pointer-events:none";
    map.getCanvasContainer().insertBefore(cv, map.getCanvas().nextSibling);
    const g2 = cv.getContext("2d");
    let cw = 0, ch = 0, glyphs = [], raf = 0, lay = 0, last = 0, dead = false;
    function size() { const c = map.getContainer(); cw = c.clientWidth; ch = c.clientHeight; const dpr = Math.min(window.devicePixelRatio || 1, 2); cv.width = Math.round(cw * dpr); cv.height = Math.round(ch * dpr); g2.setTransform(dpr, 0, 0, dpr, 0, 0); }
    function layout() {
      lay = 0; glyphs = [];
      const g = shared.grid; if (!g || dead) return;
      const step = cw < 640 ? 46 : 58, globe = E.isGlobe();
      for (let y = step / 2; y < ch; y += step) for (let x = step / 2; x < cw; x += step) {
        const p = map.unproject([x, y]);
        if (Math.abs(p.lat) > MAXLAT - 2) continue;
        if (globe) { if (map.transform.isLocationOccluded(p)) continue; const q = map.project(p); if (Math.abs(q.x - x) > 2 || Math.abs(q.y - y) > 2) continue; }
        const w = waveAt(g, p.lng, p.lat); if (!w || w.hs < shared.min) continue;
        const to = ((w.dir + 180) % 360) * RAD, dl = 0.4, p2 = map.project([p.lng + dl * Math.sin(to) / Math.cos(p.lat * RAD), p.lat + dl * Math.cos(to)]);
        const vx = p2.x - x, vy = p2.y - y, n = Math.hypot(vx, vy); if (n < 1e-6) continue;
        glyphs.push({ x, y, ux: vx / n, uy: vy / n, hs: w.hs, ph: ((x * 7 + y * 13) % 100) / 100 });
      }
      if (REDUCED) draw(0);
    }
    const later = () => { if (!lay) lay = requestAnimationFrame(layout); };
    function draw(t) {
      g2.clearRect(0, 0, cw, ch);
      g2.lineCap = "round"; g2.lineWidth = 2;
      for (const q of glyphs) {
        const hl = 5 + Math.min(7, q.hs * 1.6), nx = -q.uy, ny = q.ux;
        if (REDUCED) {   // still arrows
          const x0 = q.x - q.ux * 9, y0 = q.y - q.uy * 9, x1 = q.x + q.ux * 9, y1 = q.y + q.uy * 9;
          g2.strokeStyle = "rgba(6,30,70,.75)"; g2.beginPath(); g2.moveTo(x0, y0); g2.lineTo(x1, y1);
          g2.moveTo(x1 - q.ux * 5 + nx * 3.5, y1 - q.uy * 5 + ny * 3.5); g2.lineTo(x1, y1); g2.lineTo(x1 - q.ux * 5 - nx * 3.5, y1 - q.uy * 5 - ny * 3.5); g2.stroke(); continue;
        }
        const ph = (t / 2800 + q.ph) % 1, a = Math.sin(Math.PI * ph) * 0.85, c = (ph - 0.5) * 30, cx = q.x + q.ux * c, cy = q.y + q.uy * c;
        g2.strokeStyle = "rgba(6,30,70," + a.toFixed(3) + ")"; g2.beginPath(); g2.moveTo(cx - nx * hl, cy - ny * hl); g2.lineTo(cx + nx * hl, cy + ny * hl); g2.stroke();
      }
    }
    function frame(t) { raf = requestAnimationFrame(frame); if (t - last < 33) return; last = t; draw(t); }
    const onSize = () => { size(); later(); };
    size(); map.on("move", later); map.on("resize", onSize); map.on("earthdar:projection", onSize);
    if (!REDUCED) raf = requestAnimationFrame(frame);
    return { refresh: later, off() { dead = true; cancelAnimationFrame(raf); cancelAnimationFrame(lay); map.off("move", later); map.off("resize", onSize); map.off("earthdar:projection", onSize); cv.remove(); } };
  }
  const flowExtra = (shared) => (ctx) => { const f = flow(ctx, shared); return { update: () => f.refresh(), off: () => f.off() }; };

  /* ---------- the three fields ---------- */
  const heightLegend = (ramp) => () => legendOf(ramp, G.unit.label("alt"), G.unit.factor("alt"));
  /** height legend: the last number carries "+" and the unit button reads "ft | m" (active unit first) */
  function legendOf(ramp, unit, factor) {
    const top = ramp[ramp.length - 1][0];
    return { stops: ramp, text: (v) => nf(v * factor, 0) + (v >= top ? "+" : ""), unit: unit === "ft" ? "ft | m" : "m | ft" };
  }
  const stW = { grid: null, min: 0 }, stS = { grid: null, min: 0 }, stP = { grid: null, min: 0 };
  const waveText = (w, withHs) => (w ? (withHs ? fmtH(w.hs) + " at " + nf(w.tp, 0) + " s<br>" : nf(w.tp, 0) + " s<br>") + fromText(w.dir) : "No wave data here");

  G.field({
    id: "waves", cat: "ocean", prod: "wave", label: "Wave Height", title: "Wave Height", help: "Significant wave height with the direction the waves travel (NOAA WaveWatch III forecast)",
    opacity: 0.85, unitKey: "alt", ramp: HS, paint: painter(0, HS, 0, stW), extra: flowExtra(stW),
    popup: (v, ex, vals, ll) => waveText(stW.grid && waveAt(stW.grid, ll.lng, ll.lat), true),
    legend: heightLegend(HS),
  });
  G.field({
    id: "swell", cat: "ocean", label: "Swell", help: "Height, period and direction of each swell train and of the local wind waves (NOAA WaveWatch III forecast)",
    opacity: 0.85, unitKey: "alt", ramp: HS, extra: flowExtra(stS), legend: heightLegend(HS),
    popup: (v, ex, vals, ll) => waveText(stS.grid && waveAt(stS.grid, ll.lng, ll.lat), true),
    modeLabel: "Swell",
    modes: [
      { key: "s1", label: "Primary swell", tip: "The strongest of the three swell trains: the wave group that carries the most energy", prod: "swell1", title: "Primary swell", paint: painter(0, HS, 0.15, stS) },
      { key: "s2", label: "Secondary swell", tip: "The second swell train, usually from another storm and direction", prod: "swell2", title: "Secondary swell", paint: painter(0, HS, 0.15, stS) },
      { key: "s3", label: "Tertiary swell", tip: "The third swell train, the weakest of the three", prod: "swell3", title: "Tertiary swell", paint: painter(0, HS, 0.15, stS) },
      { key: "ww", label: "Wind waves", tip: "Short, choppy waves raised by the local wind", prod: "windwave", title: "Wind waves", paint: painter(0, HS, 0.15, stS) },
    ],
  });
  G.field({
    id: "waveperiod", cat: "ocean", prod: "wave", label: "Wave Period", title: "Wave Period", help: "Peak wave period in seconds: longer periods carry more energy (NOAA WaveWatch III forecast)",
    opacity: 0.85, ramp: TP, paint: painter(1, TP, 0, stP), extra: flowExtra(stP),
    popup: (v, ex, vals, ll) => waveText(stP.grid && waveAt(stP.grid, ll.lng, ll.lat), false),
    legend: () => ({ stops: TP, text: (v) => String(Math.round(v)), unit: "s" }),
  });

  /* ---------- Surf Spots ---------- */
  const SURF_ATTR = 'Surf spots: © <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener">OpenStreetMap</a> contributors';
  const SCORE_HELP = "1 to 5 from the swell height and period, then the wind against the beach. Offshore model values (about 50 km cells), not a measurement at the break.";
  const km = (lon0, lat0, lon1, lat1) => { let dx = (lon1 - lon0 + 540) % 360 - 180; dx *= Math.cos((lat0 + lat1) / 2 * RAD); return Math.hypot(dx, lat1 - lat0) * 111.2; };
  const nowIdx = (man) => { let b = 0; man.times.forEach((t, i) => { if (Date.parse(t) <= Date.now() + 90 * 60000) b = i; }); return b; };

  /** The nearest wet node of the combined wave grid and the direction of the open water from the spot. */
  function seaNear(g, lon, lat) {
    const ci = Math.round((((lon % 360) + 360) % 360) / g.dlon), cj = Math.round((90 - lat) / g.dlat);
    let best = null, sx = 0, sy = 0, n = 0;
    for (let r = 0; r <= 6; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) {
      if (Math.max(Math.abs(di), Math.abs(dj)) !== r) continue;
      const j = cj + dj; if (j < 0 || j >= g.ny) continue;
      const i = ((ci + di) % g.nx + g.nx) % g.nx;
      if (!(g.d[(j * g.nx + i) * 3] > 0)) continue;
      const nlon = i * g.dlon, nlat = 90 - j * g.dlat, dist = km(lon, lat, nlon, nlat);
      if (!best || dist < best.km) best = { i, j, lon: nlon, lat: nlat, km: dist };
      if (r <= 3) { const dx = ((nlon - lon + 540) % 360 - 180) * Math.cos(lat * RAD), dy = nlat - lat, l = Math.hypot(dx, dy) || 1, w = 1 / (1 + dist / 40); sx += dx / l * w; sy += dy / l * w; n += w; }
    }
    if (!best) return null;
    best.facing = n && Math.hypot(sx, sy) > 0.2 * n ? (Math.atan2(sx, sy) / RAD + 360) % 360 : null;
    return best;
  }
  function score(sw, wind) {
    if (!sw) return 1;
    const h = sw.hs, t = sw.tp;
    let s = h < 0.3 ? 0.5 : h < 0.6 ? 1 : h < 1 ? 1.8 : h < 1.5 ? 2.6 : h < 2.5 ? 3.4 : h < 3.5 ? 3.6 : h < 5 ? 2.6 : 1.5;
    s += t < 6 ? -0.8 : t < 8 ? -0.2 : t < 11 ? 0.2 : t < 14 ? 0.6 : 1;
    if (wind) {
      const on = wind.on;   // m/s, positive = onshore
      s += on > 8 ? -1.5 : on > 5 ? -1 : on > 3 ? -0.4 : on < -2 && on > -9 ? 0.5 : wind.speed < 3 ? 0.4 : 0;
    }
    return clamp(Math.round(s), 1, 5);
  }
  const kvHtml = (rows) => '<dl class="kv">' + rows.map((r) => "<dt>" + E.esc(r[0]) + "</dt><dd>" + E.esc(r[1]) + "</dd>").join("") + "</dl>";
  /** the wave grids of one forecast hour, as the surf report and the score list read them */
  async function surfGrids(man, idx) {
    const grid = async (p) => (man.products[p] ? G.getFrame(man, p, G.frameFor(man, p, idx)) : null);
    const [gw, g1, g2, g3, gww, gwind] = await Promise.all(["wave", "swell1", "swell2", "swell3", "windwave", "wvwind"].map(grid));
    return { gw, g1, g2, g3, gww, gwind };
  }
  /** what the model says at a spot: the nearest sea node, the swell trains, wind waves, wind and the 1 to 5 score. sea = null when the spot is far from any model sea. */
  function readSpot(gr, ll) {
    const sea = gr.gw && seaNear(gr.gw, ll.lng, ll.lat);
    if (!sea || sea.km > 280) return { sea: null };
    const at = (g) => { if (!g) return null; const o = (sea.j * g.nx + sea.i) * 3; return g.d[o] > 0.05 ? { hs: g.d[o], tp: g.d[o + 1], dir: g.d[o + 2] } : null; };
    const swells = [at(gr.g1), at(gr.g2), at(gr.g3)].filter(Boolean).sort((a, b) => b.hs * b.hs * b.tp - a.hs * a.hs * a.tp), ww = at(gr.gww), main = swells[0] || null;
    let wind = null;
    if (gr.gwind) {
      const g = gr.gwind, o = (sea.j * g.nx + sea.i) * 2, u = g.d[o], v = g.d[o + 1], speed = Math.hypot(u, v), from = (270 - Math.atan2(v, u) / RAD + 360) % 360;
      wind = { speed, from, on: sea.facing == null ? 0 : speed * Math.cos((from - sea.facing) * RAD) };
      wind.kind = sea.facing == null || speed < 1.5 ? "" : wind.on > speed * 0.5 ? ", onshore" : wind.on < -speed * 0.5 ? ", offshore" : ", cross-shore";
    }
    return { sea, swells, ww, main, wind, sc: score(main, wind) };
  }
  /** the surf report as the body of the side panel: score, the swells, wind, tide */
  async function surfReport(man, ll) {
    const idx = G.clock.members.length ? G.clock.idx : nowIdx(man);
    const gr = await surfGrids(man, idx);
    if (!gr.gw) return '<p class="sub empty">Wave data is not available right now</p>';
    const r = readSpot(gr, ll);
    if (!r.sea) return '<p class="sub empty">No sea in the wave model near this spot</p>';
    const { sea, swells, ww, main, wind, sc } = r, pips = [1, 2, 3, 4, 5].map((k) => "<i" + (k <= sc ? ' class="on"' : "") + "></i>").join("");
    const rows = [];
    if (main) rows.push(["Primary swell", fmtH(main.hs) + " at " + nf(main.tp, 0) + " s " + fromText(main.dir)]);
    if (swells[1]) rows.push(["Secondary swell", fmtH(swells[1].hs) + " at " + nf(swells[1].tp, 0) + " s " + fromText(swells[1].dir)]);
    if (ww && ww.hs >= 0.3) rows.push(["Wind waves", fmtH(ww.hs) + " at " + nf(ww.tp, 0) + " s"]);
    if (!rows.length) rows.push(["Swell", "Flat: under 0.3 m"]);
    if (wind) rows.push(["Wind", G.fmt.speed(wind.speed) + " " + fromText(wind.from) + wind.kind]);
    const O = window.EarthdarOcean, tide = O && O.tideNear ? await O.tideNear(ll.lng, ll.lat, 40, man.times[idx]).catch(() => null) : null;
    if (tide) rows.push(["Tide", tide.text]);
    const when = new Date(man.times[idx]).toLocaleString([], { weekday: "short", hour: "numeric", minute: "2-digit" });
    return '<span class="oc-score" title="' + SCORE_HELP + '"><span class="oc-pips">' + pips + "</span>" + sc + "/5</span>" + kvHtml(rows) +
      '<span class="oc-foot">' + E.esc(when) + " · model point " + Math.round(sea.km) + " km away</span>";
  }
  const SURF_REGIONS = [["uk", "UK and Ireland", [-11, 49.5, 2, 56]], ["eu", "Europe", [-12, 35, 30, 60]], ["jp", "Japan", [128, 30, 146, 45]], ["au", "Australia", [112, -40, 155, -10]], ["us", "United States", [-126, 24, -66, 50]], ["hi", "Hawaii", [-161, 18.5, -154, 22.5]]];
  const SCORE_MINS = [["0", "Any score"], ["3", "3 and up", "Spots scoring 3 out of 5 or better"], ["4", "4 and up", "Spots scoring 4 out of 5 or better"]];
  const scoreColor = (sc) => (sc >= 4 ? "#16a34a" : sc === 3 ? "#58c47a" : sc > 0 ? "#a8cfb5" : "#2fb457");
  const scoreWord = (sc) => ["", "Poor", "Poor to fair", "Fair", "Good", "Epic"][sc] || "";

  E.register({
    id: "surf", cat: "ocean", label: "Surf Spots", title: "Surf Spots and Surf Forecast", kind: "points", help: "Surf spots from OpenStreetMap: click one for swell, wind and tide",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      let data; try { data = await ctx.getJSON("/data/static/surf-spots.json"); } catch (e) { ctx.notice("Surf spots are not available right now"); return; }
      if (!ctx.isOn() || s.dead) return;
      const spots = data.s.map((r) => ({ lon: r[0], lat: r[1], name: r[2] || "", sc: 0 }));   // sc = today's model score 1 to 5 (0 until the wave data is read)
      s.min = Number(ctx.store.get("surf.min", "0")) || 0; if (![0, 3, 4].includes(s.min)) s.min = 0;
      const fc = () => ({ type: "FeatureCollection", features: spots.map((p, i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [p.lon, p.lat] }, properties: { n: p.name, i, sc: p.sc } })).filter((f) => !s.min || f.properties.sc >= s.min) });
      map.addSource("surf", { type: "geojson", cluster: true, clusterRadius: 44, clusterMaxZoom: 8, attribution: SURF_ATTR, data: fc() });
      map.addLayer({ id: "surf-clusters", type: "circle", source: "surf", filter: ["has", "point_count"],
        paint: { "circle-color": "#2fb457", "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 1, "circle-radius": ["step", ["get", "point_count"], 11, 10, 14, 50, 18, 250, 23] } });
      map.addLayer({ id: "surf-count", type: "symbol", source: "surf", filter: ["has", "point_count"],
        layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-allow-overlap": true }, paint: { "text-color": "#000" } });
      map.addLayer({ id: "surf-spots", type: "circle", source: "surf", filter: ["!", ["has", "point_count"]],
        paint: { "circle-color": ["step", ["get", "sc"], "#2fb457", 1, "#a8cfb5", 3, "#58c47a", 4, "#16a34a"], "circle-stroke-color": "#000", "circle-stroke-width": 1.2, "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 3.5, 8, 6, 12, 8] } });
      map.addLayer({ id: "surf-names", type: "symbol", source: "surf", minzoom: 9, filter: ["all", ["!", ["has", "point_count"]], ["!=", ["get", "n"], ""]],
        layout: { "text-field": ["get", "n"], "text-font": ["Noto Sans Regular"], "text-size": 11, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true }, paint: { "text-color": "#000", "text-halo-color": "#eaf6ff", "text-halo-width": 1.4 } });
      const un1 = ctx.pointer("surf-clusters", async (e) => {
        const f = e.features[0], z = await map.getSource("surf").getClusterExpansionZoom(f.properties.cluster_id);
        map.easeTo({ center: f.geometry.coordinates, zoom: Math.min(z + 0.5, 12) });
      });
      let seq = 0;
      const un2 = ctx.pointer("surf-spots", async (e) => {
        const f = e.features[0], name = f.properties.n || "Surf spot", ll = { lng: f.geometry.coordinates[0], lat: f.geometry.coordinates[1] }, my = ++seq;
        const open = (body) => ctx.panel.open({ title: name, body: '<div class="oc-body">' + body + "</div>", lngLat: [ll.lng, ll.lat], onClose: () => { seq++; } });
        open('<p class="sub">Loading</p>');
        let html;
        try { html = await surfReport(await G.manifest(), ll); } catch (err) { console.error(err); html = '<p class="sub empty">The surf report is not available right now</p>'; }
        if (my === seq) open(html);
      });

      // today's score of every spot (639 spots: cheap), re-read when the forecast clock moves; the Score filter and the list use it
      let scoredAt = -1, busy = false, sig = "", timer = 0;
      const push = () => {
        timer = 0;
        const pts = []; spots.forEach((p, i) => { if (p.sc && (!s.min || p.sc >= s.min)) pts.push({ lat: p.lat, lon: p.lon, i }); });
        const v = nearView(map, pts, 60), key = v.list.map((x) => pts[x.i].i).join(",") + "|" + scoredAt + "|" + s.min;
        if (key === sig) return; sig = key;
        const items = v.list.map((x, n) => {
          const i = pts[x.i].i, p = spots[i];
          return { id: "surf" + i, lngLat: [p.lon, p.lat], d: n, sc: p.sc, badge: p.sc + "/5", badgeColor: scoreColor(p.sc), title: p.name || "Surf spot", sub: scoreWord(p.sc) + " today",
            detail: () => ({ title: p.name || "Surf spot", key: "surf" + i, render: (el) => { el.innerHTML = '<div class="oc-body"><p class="sub">Loading</p></div>'; G.manifest().then((m) => surfReport(m, { lng: p.lon, lat: p.lat })).then((h) => { el.innerHTML = '<div class="oc-body">' + h + "</div>"; }, () => { el.innerHTML = '<p class="sub empty">The surf report is not available right now</p>'; }); } }) };
        });
        ctx.setItems(items, { noun: v.all > 60 ? "spots near center" : "spots in view", empty: "No surf spots at this score here", sorts: [["Best", (a, b) => (b.sc - a.sc) || (a.d - b.d)], ["Nearest", (a, b) => a.d - b.d]] });
      };
      const later = () => { if (!timer) timer = setTimeout(push, 250); };
      async function rescore() {
        if (busy) return; busy = true;
        try {
          const man = await G.manifest(), idx = G.clock.members.length ? G.clock.idx : nowIdx(man);
          if (idx === scoredAt) return;
          const gr = await surfGrids(man, idx);
          if (!gr.gw || !ctx.isOn() || s.dead) return;
          spots.forEach((p) => { const r = readSpot(gr, { lng: p.lon, lat: p.lat }); p.sc = r.sea ? r.sc : 0; });
          scoredAt = idx; const src = map.getSource("surf"); if (src) src.setData(fc()); later();
        } catch (err) { /* the layer works without scores */ } finally { busy = false; }
      }
      rescore(); s.poll = setInterval(rescore, 1500);
      map.on("moveend", later);
      s.filters = ctx.filters([
        { key: "score", label: "Surf score today, 1 to 5", value: String(s.min), options: SCORE_MINS.map((o) => [o[0], o[1], o[2] ? { title: o[2] } : undefined]),
          onChange: (v) => { s.min = Number(v); ctx.store.set("surf.min", v); const src = map.getSource("surf"); if (src) src.setData(fc()); sig = ""; later(); } },
        { key: "go", label: "Go to a coast", value: "", options: SURF_REGIONS.map((r) => [r[0], r[1]]),
          onChange: (v) => { const r = SURF_REGIONS.find((x) => x[0] === v); if (r) map.fitBounds([[r[2][0], r[2][1]], [r[2][2], r[2][3]]], { padding: 40, maxZoom: 6 }); s.filters.set("go", ""); } },
      ]);
      s.un = () => { un1(); un2(); map.off("moveend", later); clearInterval(s.poll); clearTimeout(timer); };
    },
    off(ctx) {
      const map = ctx.map; ctx.state.dead = true; if (ctx.state.un) ctx.state.un(); if (ctx.state.filters) ctx.state.filters.remove();
      for (const id of ["surf-names", "surf-spots", "surf-count", "surf-clusters"]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource("surf")) map.removeSource("surf");
    },
  });

  /** the spots nearest to the center of the view (pts: { lat, lon }), at most cap: { all, list: [{ i, d }] } (i = index in pts) */
  function nearView(map, pts, cap) {
    const b = map.getBounds(), c = map.getCenter(), w = b.getWest(), e = b.getEast(), so = b.getSouth(), n = b.getNorth(), wide = e - w >= 360 || map.getZoom() < 1.5, out = [];
    for (let i = 0; i < pts.length; i++) {
      const p = pts[i]; if (p.lat < so || p.lat > n) continue;
      if (!wide) { const dx = (((p.lon - w) % 360) + 360) % 360; if (dx > ((e - w) % 360 || 360)) continue; }
      const dx = (((p.lon - c.lng + 540) % 360) - 180) * Math.cos(c.lat * RAD), dy = p.lat - c.lat;
      out.push({ i, d: dx * dx + dy * dy });
    }
    out.sort((a, b) => a.d - b.d);
    return { all: out.length, list: out.slice(0, cap) };
  }
  // for tools/w3-ocean-air.test.mjs
  if (typeof module !== "undefined" && module.exports) module.exports = { legendOf, HS, score, scoreColor, scoreWord };
})();
