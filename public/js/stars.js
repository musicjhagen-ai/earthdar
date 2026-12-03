/* Earthdar sky: the real stars behind every map, and the shared star code of the Star Map page (js/starmap.js).

   DATA (static files, built by tools/build-stars.mjs from the d3-celestial data, BSD-3-Clause; stars from XHIP / Hipparcos, outlines of the Milky Way by J. R. Vieira):
     /data/static/stars.json    5,044 stars to magnitude 6: right ascension (deltas) and declination in 0.01 degree, magnitude x 10, B-V x 10
     /data/static/milkyway.png  the Milky Way, 720 x 360 gray (0.5 degree per pixel, right ascension x declination)
     /data/static/sky.json      names, constellations and their lines (Star Map only)

   WHAT THIS FILE DOES
     - On a map page (body.is-map) it draws the star background ONCE onto a canvas behind the map: black space, the stars in their real brightness and color
       (from B-V), the Milky Way as a faint band. Nothing is redrawn when the globe moves; only a window resize redraws it. The map's own canvas is transparent
       around the globe, so the stars show there (and in the flat map where it is zoomed out far enough).
     - It offers the shared pieces as window.EarthdarStars: data loaders, the color of a star, how big and bright a star of a magnitude is drawn, a stereographic
       view of the sky (project, and a low-resolution picture drawn per pixel for the Milky Way and the sky color).
   Directions are unit vectors in the J2000 equatorial frame (x to the vernal equinox, z to the north celestial pole), the same frame astronomy-engine calls EQJ. */
(function () {
  "use strict";
  const D2R = Math.PI / 180, TAU = Math.PI * 2;
  const Sky = (window.EarthdarStars = window.EarthdarStars || {});
  const getJSON = (u) => fetch(u).then((r) => { if (!r.ok) throw new Error(u + " " + r.status); return r.json(); });

  /* ---------- the color of a star: B-V to a black-body temperature to RGB, pulled toward white (the eye sees most stars nearly white) ---------- */
  function bvRGB(bv) {
    bv = Math.max(-0.4, Math.min(2.0, bv));
    const T = 4600 * (1 / (0.92 * bv + 1.7) + 1 / (0.92 * bv + 0.62)), t = T / 100;
    let r = t <= 66 ? 255 : 329.698727446 * Math.pow(t - 60, -0.1332047592);
    let g = t <= 66 ? 99.4708025861 * Math.log(t) - 161.1195681661 : 288.1221695283 * Math.pow(t - 60, -0.0755148492);
    let b = t >= 66 ? 255 : t <= 19 ? 0 : 138.5177312231 * Math.log(t - 10) - 305.0447927307;
    const keep = 0.66, mix = (v) => Math.round(Math.max(0, Math.min(255, v)) * keep + 255 * (1 - keep));
    return [mix(r), mix(g), mix(b)];
  }
  Sky.bvRGB = bvRGB;
  /** a short word for the color of a star (B-V) */
  Sky.bvWord = (bv) => (bv < -0.1 ? "Blue" : bv < 0.25 ? "Blue-white" : bv < 0.55 ? "White" : bv < 0.8 ? "Yellow-white" : bv < 1.1 ? "Yellow-orange" : bv < 1.5 ? "Orange" : "Red");

  /* ---------- the stars ---------- */
  const decodeStars = (j) => {
    const n = j.n, ux = new Float32Array(n), uy = new Float32Array(n), uz = new Float32Array(n), mag = new Float32Array(n), bv = new Float32Array(n), col = new Uint8Array(n);
    const palette = [], cls = new Map();
    let acc = 0;
    for (let i = 0; i < n; i++) {
      acc += j.ra[i];
      const ra = (acc / 100) * D2R, de = (j.de[i] / 100) * D2R, cd = Math.cos(de);
      ux[i] = cd * Math.cos(ra); uy[i] = cd * Math.sin(ra); uz[i] = Math.sin(de);
      mag[i] = j.m[i] / 10; bv[i] = j.c[i] === 99 ? 0.65 : j.c[i] / 10;
      // 24 color classes (B-V in steps of 0.1 from -0.4): a frame sets the fill color once per class
      const k = Math.max(0, Math.min(23, Math.round((bv[i] + 0.4) * 10)));
      if (!cls.has(k)) { cls.set(k, palette.length); palette.push(bvRGB(k / 10 - 0.4)); }
      col[i] = cls.get(k);
    }
    // the order to draw in: faint first, so a bright star lies over its neighbors
    const order = Uint32Array.from({ length: n }, (_, i) => i).sort((a, b) => mag[b] - mag[a]);
    return { n, ux, uy, uz, mag, bv, col, palette, fills: palette.map((c) => "rgb(" + c[0] + "," + c[1] + "," + c[2] + ")"), order };
  };
  let starsP = null, mwP = null, skyP = null;
  Sky.stars = () => starsP || (starsP = getJSON("/data/static/stars.json").then(decodeStars).catch((e) => { starsP = null; throw e; }));
  Sky.sky = () => skyP || (skyP = getJSON("/data/static/sky.json").catch((e) => { skyP = null; throw e; }));
  /** the Milky Way: { w, h, data: Uint8Array } */
  Sky.milkyWay = () => mwP || (mwP = new Promise((res, rej) => {
    const img = new Image();
    img.onload = () => {
      const c = document.createElement("canvas"); c.width = img.width; c.height = img.height;
      const g = c.getContext("2d", { willReadFrequently: true }); g.drawImage(img, 0, 0);
      const px = g.getImageData(0, 0, c.width, c.height).data, data = new Uint8Array(c.width * c.height);
      for (let i = 0; i < data.length; i++) data[i] = px[i * 4];
      res({ w: c.width, h: c.height, data });
    };
    img.onerror = () => { mwP = null; rej(new Error("milkyway.png")); };
    img.src = "/data/static/milkyway.png";
  }));

  /* ---------- how a star of a magnitude is drawn: radius in pixels (k scales it), opacity ---------- */
  Sky.starRadius = (mag, k) => (0.7 + 0.3 * Math.pow(Math.max(0, 6.7 - mag), 1.15)) * k;
  Sky.starAlpha = (mag) => Math.max(0.5, Math.min(1, 0.5 + 0.13 * (6.5 - mag)));
  /** a soft glow around a bright star */
  Sky.glow = (g, x, y, r, rgb, a) => {
    const gr = g.createRadialGradient(x, y, 0, x, y, r);
    gr.addColorStop(0, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + "," + a + ")"); gr.addColorStop(1, "rgba(" + rgb[0] + "," + rgb[1] + "," + rgb[2] + ",0)");
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
  };

  /* ---------- a view of the sky: stereographic, from a basis [right, up, forward] of unit vectors ---------- */
  /** the basis that looks at (ra0, dec0) (radians) with north up, rolled by roll; the East side is on the left, as on a sky chart */
  Sky.basis = (ra0, dec0, roll) => {
    const f = [Math.cos(dec0) * Math.cos(ra0), Math.cos(dec0) * Math.sin(ra0), Math.sin(dec0)];
    const r = [Math.sin(ra0), -Math.cos(ra0), 0], u = [-Math.sin(dec0) * Math.cos(ra0), -Math.sin(dec0) * Math.sin(ra0), Math.cos(dec0)];
    const c = Math.cos(roll || 0), s = Math.sin(roll || 0);
    return [r.map((v, i) => v * c + u[i] * s), r.map((v, i) => -v * s + u[i] * c), f];
  };
  /** pixels per stereographic unit so that the edge of `span` pixels (half of it from the center) is `fov / 2` radians away from the center */
  Sky.scaleFor = (span, fov) => span / 2 / (2 * Math.tan(fov / 4));
  /** the picture of a view, one pixel per `step` screen pixels: shade(vx, vy, vz, data, index) writes the RGBA of the direction; returns a small canvas */
  const rasterCanvas = document.createElement("canvas");
  let rasterImg = null;
  Sky.raster = (w, h, step, basis, s, cx, cy, shade) => {
    const lw = Math.max(2, Math.ceil(w / step)), lh = Math.max(2, Math.ceil(h / step));
    if (rasterCanvas.width !== lw || rasterCanvas.height !== lh) { rasterCanvas.width = lw; rasterCanvas.height = lh; }
    const g = rasterCanvas.getContext("2d"), R = basis[0], U = basis[1], F = basis[2];
    if (!rasterImg || rasterImg.width !== lw || rasterImg.height !== lh) rasterImg = g.createImageData(lw, lh);
    const img = rasterImg, d = img.data;
    const sx = w / lw, sy = h / lh;
    for (let y = 0; y < lh; y++) {
      const py = -(((y + 0.5) * sy - cy) / s);
      for (let x = 0; x < lw; x++) {
        const px = ((x + 0.5) * sx - cx) / s, rho2 = px * px + py * py, k = 4 / (4 + rho2), c = (4 - rho2) / (4 + rho2);
        shade(F[0] * c + (R[0] * px + U[0] * py) * k, F[1] * c + (R[1] * px + U[1] * py) * k, F[2] * c + (R[2] * px + U[2] * py) * k, d, (y * lw + x) * 4);
      }
    }
    g.putImageData(img, 0, 0);
    return rasterCanvas;
  };
  /** the brightness (0 to 1) of the Milky Way in a direction */
  Sky.mwAt = (mw, vx, vy, vz) => {
    const W = mw.w, H = mw.h, dt = mw.data;
    let ra = Math.atan2(vy, vx); if (ra < 0) ra += TAU;
    const u = (ra / TAU) * W - 0.5, v = (0.5 - Math.asin(vz > 1 ? 1 : vz < -1 ? -1 : vz) / Math.PI) * H - 0.5;
    const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0;
    const xa = (x0 + W) % W, xb = (x0 + 1 + W) % W, ya = Math.max(0, Math.min(H - 1, y0)), yb = Math.max(0, Math.min(H - 1, y0 + 1));
    return ((dt[ya * W + xa] * (1 - fx) + dt[ya * W + xb] * fx) * (1 - fy) + (dt[yb * W + xa] * (1 - fx) + dt[yb * W + xb] * fx) * fy) / 255;
  };

  /* ---------- the background of every map page ---------- */
  function backdrop() {
    const stage = document.querySelector(".stage");
    if (!stage || document.getElementById("stars")) return;
    const cv = document.createElement("canvas");
    cv.id = "stars"; cv.setAttribute("aria-hidden", "true");
    stage.insertBefore(cv, stage.firstChild);
    let data = null, timer = 0;
    const paint = () => {
      if (!data) return;
      const w = stage.clientWidth, h = stage.clientHeight;
      if (!w || !h) return;
      const dpr = Math.min(2, window.devicePixelRatio || 1, Math.sqrt(5e6 / (w * h)));   // at most about 5 million pixels, whatever the screen
      cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr);
      const g = cv.getContext("2d"), W = cv.width, H = cv.height;
      g.fillStyle = "#000"; g.fillRect(0, 0, W, H);
      // looking toward Sagittarius, where the Milky Way is brightest, turned so that the band runs across the picture
      const basis = Sky.basis(282 * D2R, -22 * D2R, -0.6), s = Sky.scaleFor(Math.max(W, H * 1.2), 100 * D2R);
      const cx = W / 2, cy = H / 2;
      // the Milky Way: a soft picture at a quarter of the size, laid over black
      const mwc = Sky.raster(W, H, 5 * dpr, basis, s, cx, cy, (vx, vy, vz, d, i) => {
        const m = Sky.mwAt(data.mw, vx, vy, vz), a = Math.pow(m, 1.05) * 0.62;
        d[i] = 168 + 30 * m; d[i + 1] = 186 + 24 * m; d[i + 2] = 226; d[i + 3] = a * 255;
      });
      g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(mwc, 0, 0, W, H);
      // the stars, faint to bright
      const st = data.st, F = basis[2], R = basis[0], U = basis[1], k = dpr * Math.max(0.9, Math.min(1.35, W / dpr / 1100));
      let lastCol = -1;
      for (let q = 0; q < st.n; q++) {
        const i = st.order[q], f = st.ux[i] * F[0] + st.uy[i] * F[1] + st.uz[i] * F[2];
        if (f < -0.6) continue;
        const sc = (2 / (1 + f)) * s, x = cx + sc * (st.ux[i] * R[0] + st.uy[i] * R[1] + st.uz[i] * R[2]), y = cy - sc * (st.ux[i] * U[0] + st.uy[i] * U[1] + st.uz[i] * U[2]);
        if (x < -8 || y < -8 || x > W + 8 || y > H + 8) continue;
        const m = st.mag[i], r = Sky.starRadius(m, k);
        if (st.col[i] !== lastCol) { g.fillStyle = st.fills[st.col[i]]; lastCol = st.col[i]; }
        if (m < 2.4) { Sky.glow(g, x, y, r * 4.2, st.palette[st.col[i]], 0.3 * Math.min(1, (2.9 - m) / 2.5)); g.fillStyle = st.fills[st.col[i]]; }
        g.globalAlpha = Sky.starAlpha(m);
        g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      }
      g.globalAlpha = 1;
      cv.classList.add("on");
    };
    const again = () => { clearTimeout(timer); timer = setTimeout(paint, 200); };
    Promise.all([Sky.stars(), Sky.milkyWay().catch(() => ({ w: 2, h: 2, data: new Uint8Array(4) }))]).then(([st, mw]) => {
      data = { st, mw }; paint();
      if (window.ResizeObserver) new ResizeObserver(again).observe(stage); else window.addEventListener("resize", again);
    }).catch(() => { /* no stars: the black stays */ });
  }
  if (document.body && document.body.classList.contains("is-map") && !document.getElementById("sky")) {   // a map page (the Space tool pages have #sky and draw their own sky)
    // after the page has loaded: the map comes first, the stars behind it a moment later
    const go = () => (window.requestIdleCallback ? requestIdleCallback(backdrop, { timeout: 1500 }) : setTimeout(backdrop, 300));
    if (document.readyState === "complete") go(); else window.addEventListener("load", go);
  }
})();
