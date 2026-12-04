/* The moving Earth background of the site pages (body.is-site; map pages have their own map): NASA's Blue Marble with shaded relief and sea-floor
   relief, very zoomed in, under the point the ISS is passing over right now, turned so the ISS's direction of travel points up, drifting as the station
   flies (about 12 screen pixels a second). Drawn at 4% strength behind everything as a texture.
   - Where the ISS is: its element set from /api/iss (the orbit job's CelesTrak data, src/orbits.js), moved forward in time with a circular orbit plus the
     Earth's flattening (J2) turning the orbit plane. Checked against a live tracker: within about 50 km (a few seconds of flight) a day after the element set; needs no library.
   - Imagery: NASA GIBS BlueMarble_ShadedRelief_Bathymetry, zoom 7 tiles drawn at twice size (NASA open data). About 25-35 small tiles a page, loaded after
     the page itself; the browser keeps them 3 days.
   - It waits for the page to finish loading, pauses while the tab is hidden, moves only once a minute for visitors who ask for reduced motion, and stays
     off for visitors with Save-Data on. */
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
  const Z = 7, TS = 256, SCALE = 2, WORLD = TS * (1 << Z);
  const px = (lat, lon) => {   // Web Mercator world pixels at zoom Z
    const s = Math.sin(Math.max(-85, Math.min(85, lat)) * D);
    return [(lon + 180) / 360 * WORLD, (0.5 - Math.log((1 + s) / (1 - s)) / (4 * Math.PI)) * WORLD];
  };
  const URL0 = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/BlueMarble_ShadedRelief_Bathymetry/default/default/GoogleMapsCompatible_Level8/";
  const tiles = new Map();
  const tile = (x, y) => {
    const n = 1 << Z, xx = ((x % n) + n) % n, key = xx + "/" + y;
    let t = tiles.get(key);
    if (!t) {
      t = new Image(); t.crossOrigin = "anonymous"; t.decoding = "async"; t.onload = () => { t.ok = 1; draw(); };
      t.src = URL0 + Z + "/" + y + "/" + xx + ".jpeg"; tiles.set(key, t);
      if (tiles.size > 160) tiles.delete(tiles.keys().next().value);
    }
    return t.ok ? t : null;
  };
  let cv, cx, w = 0, h = 0, dpr = 1;
  const size = () => {
    dpr = Math.min(2, window.devicePixelRatio || 1); w = innerWidth; h = innerHeight;
    cv.width = Math.round(w * dpr); cv.height = Math.round(h * dpr); draw();
  };
  const draw = () => {
    if (!cx || !w) return;
    const t = Date.now(), [lat, lon] = sub(t), [lat2, lon2] = sub(t + 20000);
    const [x0, y0] = px(lat, lon), [x1, y1] = px(lat2, lon2);
    let dx = x1 - x0; if (dx > WORLD / 2) dx -= WORLD; if (dx < -WORLD / 2) dx += WORLD;
    const ang = Math.atan2(dx, -(y1 - y0));   // the direction of travel, turned to point up the screen
    cx.setTransform(dpr, 0, 0, dpr, 0, 0); cx.clearRect(0, 0, w, h);
    cx.translate(w / 2, h / 2); cx.rotate(-ang); cx.scale(SCALE, SCALE);
    const r = Math.hypot(w, h) / 2 / SCALE + TS;   // cover the turned screen
    const tx0 = Math.floor((x0 - r) / TS), tx1 = Math.floor((x0 + r) / TS), ty0 = Math.max(0, Math.floor((y0 - r) / TS)), ty1 = Math.min((1 << Z) - 1, Math.floor((y0 + r) / TS));
    for (let ty = ty0; ty <= ty1; ty++) for (let tx = tx0; tx <= tx1; tx++) {
      const im = tile(tx, ty);
      if (im) cx.drawImage(im, tx * TS - x0, ty * TS - y0, TS + 0.5, TS + 0.5);
    }
  };
  const start = () => {
    cv = document.createElement("canvas"); cv.className = "earth-bg"; cv.setAttribute("aria-hidden", "true");
    document.body.prepend(cv); cx = cv.getContext("2d");
    size(); addEventListener("resize", size);
    fetch("/api/iss", { credentials: "omit" }).then((r) => (r.ok ? r.json() : null)).then((j) => { if (j && Array.isArray(j.row)) { row = j.row; draw(); } }).catch(() => {});
    const still = matchMedia("(prefers-reduced-motion: reduce)");
    let last = 0;
    const tick = (now) => {
      if (!document.hidden && now - last > (still.matches ? 60000 : 66)) { last = now; draw(); }   // about 15 frames a second
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);
  };
  if (document.readyState === "complete") setTimeout(start, 200); else addEventListener("load", () => setTimeout(start, 200));
})();
