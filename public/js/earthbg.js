/* The moving Earth background of the site pages (body.is-site; map pages have their own map): the whole globe as a topographic map, centered under the
   point the ISS is passing over right now and turned so the ISS's direction of travel points up. The globe is just big enough that its edge passes all
   four corners of the window, so it always fills the page. Drawn at 4% strength behind everything as a texture; it turns about a pixel a second.
   - Where the ISS is: its element set from /api/iss (the orbit job's CelesTrak data, src/orbits.js), moved forward in time with a circular orbit plus the
     Earth's flattening (J2) turning the orbit plane. Checked against a live tracker: within about 50 km a day after the element set; needs no library.
   - The map: made here from Mapterhorn elevation tiles (Copernicus GLO-30 and others, open licenses, commercial use allowed; the same tiles as the
     terrain maps): colors by height, shaded relief and a contour line every 1,000 m. 16 tiles (4 on a small screen), loaded after the page; the browser
     keeps them a week.
   - The globe is drawn a few rows at a time between frames, so it never holds up scrolling. It waits for the page to finish loading, pauses while the tab
     is hidden, moves only once a minute for visitors who ask for reduced motion, and stays off for visitors with Save-Data on. */
(function () {
  "use strict";
  if (window.__edBg || !document.body || !document.body.classList.contains("is-site")) return; window.__edBg = 1;
  const conn = navigator.connection;
  if (conn && (conn.saveData || /2g/.test(conn.effectiveType || ""))) return;
  // the ISS element set to use until /api/iss answers (or if it never does): [epoch, rev/day, e, i, RAAN, arg of perigee, mean anomaly, B*, n-dot/2]
  let row = ["2026-12-03T14:04:10.486", 15.49700788, 0.00074075, 51.6308, 181.7467, 91.4631, 268.7206, 0.00012531205, 0.00006631];
  const D = Math.PI / 180, MU = 398600.4418, RE = 6378.137, J2 = 1.08262668e-3;
  // the point under the ISS at time t (ms): [lat, lon] in degrees
  const sub = (t) => {
    const ep = Date.parse(String(row[0]).replace(/Z?$/, "Z")), dtS = (t - ep) / 1000, dtD = dtS / 86400;
    const n = row[1] * 2 * Math.PI / 86400, e = row[2], inc = row[3] * D;
    const a = Math.cbrt(MU / (n * n)), k = 1.5 * n * J2 * (RE / a) ** 2 / (1 - e * e) ** 2;
    const raan = row[4] * D - k * Math.cos(inc) * dtS, argp = row[5] * D + 0.5 * k * (5 * Math.cos(inc) ** 2 - 1) * dtS;
    const M = row[6] * D + n * dtS + 0.5 * k * Math.sqrt(1 - e * e) * (3 * Math.cos(inc) ** 2 - 1) * dtS + 2 * Math.PI * (row[8] || 0) * dtD * dtD, nu = M + 2 * e * Math.sin(M), u = argp + nu;
    const x = Math.cos(raan) * Math.cos(u) - Math.sin(raan) * Math.sin(u) * Math.cos(inc);
    const y = Math.sin(raan) * Math.cos(u) + Math.cos(raan) * Math.sin(u) * Math.cos(inc);
    const z = Math.sin(u) * Math.sin(inc);
    const gmst = (280.46061837 + 360.98564736629 * (t / 86400000 + 2440587.5 - 2451545)) * D;
    let lon = (Math.atan2(y, x) - gmst) / D;
    lon = ((lon + 540) % 360 + 360) % 360 - 180;
    return [Math.asin(z) / D, lon];
  };

  /* ---------- the topographic texture: a Web Mercator world (zoom Z) of colors, from elevation tiles ---------- */
  const Z = innerWidth * innerHeight > 600000 ? 2 : 1, TS = 512, N = 1 << Z, SIZE = TS * N;
  const DEM = "https://tiles.mapterhorn.com/";
  let tex = null;   // Uint32Array SIZE*SIZE of colors (ABGR, as ImageData wants them on little-endian machines)
  const ramp = [   // height (m) -> color: sea floor to snow
    [-6000, 0x24, 0x45, 0x6e], [-2500, 0x37, 0x63, 0x8f], [-200, 0x5d, 0x8f, 0xb8], [0, 0x8c, 0xb8, 0xd6],
    [0.5, 0x6d, 0x9a, 0x5c], [300, 0x95, 0xb3, 0x72], [800, 0xc9, 0xc6, 0x8e], [1500, 0xbf, 0x9c, 0x70], [2500, 0x9c, 0x77, 0x5a], [4000, 0xd8, 0xd2, 0xca], [6000, 0xff, 0xff, 0xff],
  ];
  const colorOf = (h) => {
    if (h <= ramp[0][0]) return ramp[0];
    for (let i = 1; i < ramp.length; i++) if (h <= ramp[i][0]) {
      const a = ramp[i - 1], b = ramp[i], f = (h - a[0]) / (b[0] - a[0]);
      return [0, a[1] + (b[1] - a[1]) * f, a[2] + (b[2] - a[2]) * f, a[3] + (b[3] - a[3]) * f];
    }
    return ramp[ramp.length - 1];
  };
  const loadTile = (x, y) => new Promise((res) => {
    const im = new Image(); im.crossOrigin = "anonymous"; im.decoding = "async";
    im.onload = () => res(im); im.onerror = () => res(null);
    im.src = DEM + Z + "/" + x + "/" + y + ".webp";
  });
  async function build() {
    const jobs = [];
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) jobs.push(loadTile(x, y).then((im) => [x, y, im]));
    const got = await Promise.all(jobs);
    const c = document.createElement("canvas"); c.width = c.height = SIZE;
    const g = c.getContext("2d", { willReadFrequently: true });
    got.forEach(([x, y, im]) => { if (im) g.drawImage(im, x * TS, y * TS, TS, TS); });
    let px;
    try { px = g.getImageData(0, 0, SIZE, SIZE).data; } catch (e) { return; }
    const h = new Float32Array(SIZE * SIZE);
    for (let i = 0, j = 0; i < h.length; i++, j += 4) h[i] = px[j] * 256 + px[j + 1] + px[j + 2] / 256 - 32768;
    tex = new Uint32Array(SIZE * SIZE);
    const step = 40075016 / SIZE;   // meters a texture pixel spans at the equator; the shading uses the true width at each latitude
    for (let y = 0; y < SIZE; y++) {
      const lat = Math.atan(Math.sinh(Math.PI * (1 - 2 * (y + 0.5) / SIZE))), m = step * Math.cos(lat) * 6;   // shading a little steeper than true, so relief reads
      const up = Math.max(0, y - 1) * SIZE, dn = Math.min(SIZE - 1, y + 1) * SIZE, at = y * SIZE;
      for (let x = 0; x < SIZE; x++) {
        const i = at + x, hv = h[i], l = at + (x ? x - 1 : SIZE - 1), r = at + (x < SIZE - 1 ? x + 1 : 0);
        const dx = (h[r] - h[l]) / (2 * m), dy = (h[dn + x] - h[up + x]) / (2 * m);
        // light from the northwest
        let s = 1;
        if (hv > 0) { const nz = 1 / Math.sqrt(1 + dx * dx + dy * dy); s = Math.max(0.55, Math.min(1.25, 0.82 + 0.75 * nz * (-dx * -0.6 + dy * -0.6) + 0.18 * nz)); }
        const k = colorOf(hv);
        let R = k[1] * s, G = k[2] * s, B = k[3] * s;
        // contour lines every 1,000 m on land, and the coastline
        const band = (v) => (v <= 0 ? -1 : Math.floor(v / 1000));
        if (band(hv) !== band(h[r]) || band(hv) !== band(h[dn + x])) { const f = hv <= 0 || h[r] <= 0 || h[dn + x] <= 0 ? 0.6 : 0.72; R *= f; G *= f; B *= f; }
        tex[i] = (255 << 24) | (Math.min(255, B) << 16) | (Math.min(255, G) << 8) | Math.min(255, R);
      }
    }
  }

  /* ---------- the globe: an orthographic view, drawn into a smaller canvas the page stretches to full size ---------- */
  let cv, cx, img, w = 0, h = 0, cw = 0, chh = 0, job = null, dirty = true;
  const size = () => {
    w = innerWidth; h = innerHeight;
    const k = Math.min(1, 900 / Math.max(w, h));   // about 900 drawn pixels across: plenty for a 4% texture
    cw = Math.max(2, Math.round(w * k)); chh = Math.max(2, Math.round(h * k));
    cv.width = cw; cv.height = chh; img = cx.createImageData(cw, chh); dirty = true; job = null;
  };
  // start a new frame: the view for time now; rows are drawn by work() a slice at a time
  const frame = () => {
    const t = Date.now(), [la, lo] = sub(t), [la2, lo2] = sub(t + 20000);
    const p1 = la * D, p2 = la2 * D, dl = (lo2 - lo) * D;
    const th = Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl));   // heading, clockwise from north
    const R = Math.hypot(cw, chh) / 2 * 1.02;   // the globe's edge just past the corners
    job = { y: 0, la: p1, lo: lo * D, ct: Math.cos(th), st: Math.sin(th), R, sp: Math.sin(p1), cp: Math.cos(p1), buf: new Uint32Array(img.data.buffer) };
  };
  const work = (deadline) => {
    if (!job || !tex) return;
    const { ct, st, R, sp, cp, lo, buf } = job, hx = cw / 2, hy = chh / 2;
    const end = performance.now() + deadline;
    while (job.y < chh && performance.now() < end) {
      const y = job.y++, sy = (hy - y - 0.5) / R;
      for (let x = 0; x < cw; x++) {
        const sx = (x + 0.5 - hx) / R;
        const u = sx * ct + sy * st, v = -sx * st + sy * ct;   // turn the screen so the heading points up
        const rho = Math.sqrt(u * u + v * v);
        let lat, lon;
        if (rho < 1e-9) { lat = job.la; lon = lo; }
        else {
          const c = Math.asin(Math.min(1, rho)), sc = Math.sin(c), cc = Math.cos(c);
          lat = Math.asin(cc * sp + v * sc * cp / rho);
          lon = lo + Math.atan2(u * sc, rho * cc * cp - v * sc * sp);
        }
        const tx = ((((lon / (2 * Math.PI) + 0.5) % 1) + 1) % 1) * SIZE | 0;
        const sl = Math.sin(Math.max(-1.484, Math.min(1.484, lat)));
        const ty = Math.max(0, Math.min(SIZE - 1, (0.5 - Math.log((1 + sl) / (1 - sl)) / (4 * Math.PI)) * SIZE | 0));
        buf[y * cw + x] = tex[ty * SIZE + tx];
      }
    }
    if (job.y >= chh) { cx.putImageData(img, 0, 0); job = null; }
  };
  const start = () => {
    cv = document.createElement("canvas"); cv.className = "earth-bg"; cv.setAttribute("aria-hidden", "true");
    document.body.prepend(cv); cx = cv.getContext("2d");
    size(); addEventListener("resize", size);
    fetch("/api/iss", { credentials: "omit" }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && Array.isArray(j.row)) { row = j.row; dirty = true; } }).catch(() => {});
    build().then(() => { dirty = true; });
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let last = -1e9;
    const tick = (now) => {
      if (!document.hidden && tex) {
        if (!job && (dirty || now - last > (still.matches ? 60000 : 1000))) { last = now; dirty = false; frame(); }   // a new view about once a second
        work(6);   // at most 6 ms of drawing a frame
      }
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  if (document.readyState === "complete") setTimeout(start, 200); else addEventListener("load", () => setTimeout(start, 200));
})();
