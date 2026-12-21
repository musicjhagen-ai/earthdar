/* Star Map: the sky above a place at any time. Drag to look around, pinch or wheel to zoom, click a star, planet or the Moon for its panel.
   Stars: 5,044 stars to magnitude 6 with their real brightness and color (B-V), constellation lines and names, the Milky Way (js/stars.js loads the data files, built by
   tools/build-stars.mjs from d3-celestial, BSD-3-Clause). Sun, Moon and planets: astronomy-engine (MIT), computed in the browser. Nothing else is fetched.
   The view is stereographic. Directions are J2000 unit vectors; one rotation (astronomy-engine, with precession and nutation) turns them into the horizon frame of
   the place at the chosen time. Place, search, Locate and time zones come from js/sky/common.js (the same place as the Solar System and Moon Phase pages). */
(function () {
  "use strict";
  const S = window.EarthdarSky, A = window.Astronomy;
  if (!S || !A) return;
  const $ = S.$, esc = S.esc, RAD = Math.PI / 180, TAU = Math.PI * 2, HOUR = 36e5, DAY = 864e5;
  const phone = () => window.matchMedia("(max-width: 640px)").matches;
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const lerp = (a, b, t) => a + (b - a) * t;

  const stage = $("sky"), cv = $("chart"), g = cv.getContext("2d");
  const panel = $("sky-panel"), pb = panel.querySelector(".pb"), pf = panel.querySelector(".pf");
  const bar = $("time-bar"), when = $("c-when"), scrub = $("c-scrub"), playBtn = $("c-play"), nowBtn = $("c-now"), speedTabs = $("c-speed"), showEl = $("chart-show"), placeEl = $("chart-place");

  /* ---------- state ---------- */
  const flag = (k, d) => S.store.get("sky.chart." + k, d ? "1" : "0") === "1";
  const SPEEDS = [[60, "1 min", "1 minute per second"], [600, "10 min", "10 minutes per second"], [3600, "1 hour", "1 hour per second"]];
  const st = {
    t: Date.now(), live: true, playing: false, speed: Number(S.store.get("sky.chart.speed", "600")) || 600,
    az: Math.PI, alt: 0.6, fov: 100 * RAD, lines: flag("lines", true), names: flag("names", true), grid: flag("grid", false), day: flag("day", true),
    sel: null, moving: 0, placed: false,
  };
  if (!SPEEDS.some((x) => x[0] === st.speed)) st.speed = 600;
  const FOV_MIN = 10 * RAD, FOV_MAX = 150 * RAD, FOV_HOME = 100 * RAD;
  const T_MIN = Date.UTC(1900, 0, 1), T_MAX = Date.UTC(2100, 11, 31);
  const clampT = (t) => clamp(t, T_MIN, T_MAX);

  /* ---------- the bodies of the Solar System ---------- */
  const BODIES = [
    { id: "sun", name: "Sun", body: A.Body.Sun, color: "#ffd96b", link: ["/sunrise-sunset-moon", "Sun & Moon times"] },
    { id: "moon", name: "Moon", body: A.Body.Moon, color: "#e9e7df", link: ["/moon-phase", "Moon Phase"] },
    { id: "mercury", name: "Mercury", body: A.Body.Mercury, color: "#cbc2b8", link: ["/solar-system", "Solar System"] },
    { id: "venus", name: "Venus", body: A.Body.Venus, color: "#fff3d1", link: ["/solar-system", "Solar System"] },
    { id: "mars", name: "Mars", body: A.Body.Mars, color: "#ff9566", link: ["/solar-system", "Solar System"] },
    { id: "jupiter", name: "Jupiter", body: A.Body.Jupiter, color: "#ffe2b4", link: ["/solar-system", "Solar System"] },
    { id: "saturn", name: "Saturn", body: A.Body.Saturn, color: "#f5e3a9", link: ["/solar-system", "Solar System"] },
    { id: "uranus", name: "Uranus", body: A.Body.Uranus, color: "#a9f1f1", link: ["/solar-system", "Solar System"] },
    { id: "neptune", name: "Neptune", body: A.Body.Neptune, color: "#8fa2ff", link: ["/solar-system", "Solar System"] },
  ];
  const byId = Object.fromEntries(BODIES.map((b) => [b.id, b]));
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; };

  /* ---------- the data (js/stars.js and the three files it reads) ---------- */
  let SK = null, STARS = null, MW = null, NAMES = new Map(), CONS = [], LINES = [], ready = false;
  const loadScript = (src) => new Promise((res, rej) => { const s = document.createElement("script"); s.src = src; s.onload = res; s.onerror = () => rej(new Error(src)); document.head.appendChild(s); });
  async function loadData() {
    await loadScript("/js/stars.js"); SK = window.EarthdarStars;
    const [stars, sky, mw] = await Promise.all([SK.stars(), SK.sky(), SK.milkyWay().catch(() => null)]);
    STARS = stars; MW = mw;
    for (const [i, name, desig] of sky.names) NAMES.set(i, { name, desig });
    CONS = sky.con.map(([abbr, name, ra, de, rank]) => { const r = (ra / 100) * RAD, d = (de / 100) * RAD, c = Math.cos(d); return { abbr, name, rank, v: [c * Math.cos(r), c * Math.sin(r), Math.sin(d)] }; });
    const vec = (v) => {
      if (typeof v === "number") return [STARS.ux[v], STARS.uy[v], STARS.uz[v]];
      const r = (v[0] / 100) * RAD, d = (v[1] / 100) * RAD, c = Math.cos(d); return [c * Math.cos(r), c * Math.sin(r), Math.sin(d)];
    };
    LINES = Object.values(sky.lines).map((polys) => polys.map((pl) => { const a = new Float32Array(pl.length * 3); pl.forEach((v, i) => { const w = vec(v); a[3 * i] = w[0]; a[3 * i + 1] = w[1]; a[3 * i + 2] = w[2]; }); return a; }));
    ready = true;
  }

  /* ---------- place and time ---------- */
  const place = () => S.place.get() || { name: "", lat: 40, lon: clamp(-new Date().getTimezoneOffset() / 4, -180, 180), tz: S.browserTz, src: "none" };
  const tzOf = () => place().tz || S.browserTz;
  const observer = () => { const p = place(); return new A.Observer(p.lat, p.lon, 0); };
  const pad = S.pad;
  function toInput(ms) { const p = S.partsIn(tzOf(), ms); return p.y + "-" + pad(p.m + 1) + "-" + pad(p.d) + "T" + pad(p.h) + ":" + pad(p.mi); }
  function fromInput(v) {
    const m = /^(\d{4})-(\d\d)-(\d\d)T(\d\d):(\d\d)/.exec(v || ""); if (!m) return null;
    return S.dayStart(tzOf(), +m[1], +m[2] - 1, +m[3]) + (+m[4] * 60 + +m[5]) * 60000;
  }
  const minuteOfDay = (ms) => { const p = S.partsIn(tzOf(), ms); return p.h * 60 + p.mi; };

  /* ---------- the sky at one moment: the rotation, the Sun and the other bodies ---------- */
  let C = null;
  const hv = (az, alt) => [Math.cos(alt) * Math.cos(az), -Math.cos(alt) * Math.sin(az), Math.sin(alt)];   // horizon frame: x north, y west, z up; az from north through east
  const MAGLIM = [[-18, 6.7], [-12, 5.3], [-6, 3.2], [-1.5, 0.8], [2, -2.4]];   // Sun altitude (deg) to the faintest magnitude the eye still sees
  const ZEN = [[-18, [2, 4, 9]], [-12, [5, 10, 26]], [-6, [18, 40, 92]], [0, [48, 96, 176]], [10, [66, 128, 214]], [40, [58, 116, 206]]];
  const HOR = [[-18, [8, 13, 25]], [-12, [20, 30, 58]], [-6, [92, 84, 122]], [0, [236, 158, 118]], [10, [168, 204, 236]], [40, [190, 220, 242]]];
  const interp = (tab, h) => {
    if (h <= tab[0][0]) return tab[0][1];
    for (let i = 1; i < tab.length; i++) if (h <= tab[i][0]) { const t = (h - tab[i - 1][0]) / (tab[i][0] - tab[i - 1][0]), a = tab[i - 1][1], b = tab[i][1]; return typeof a === "number" ? lerp(a, b, t) : a.map((v, k) => lerp(v, b[k], t)); }
    return tab[tab.length - 1][1];
  };
  function compute() {
    const p = place(), obs = new A.Observer(p.lat, p.lon, 0), date = new Date(st.t), time = A.MakeTime(date), rot = A.Rotation_HOR_EQJ(time, obs);
    const rv = (x, y, z) => { const w = A.RotateVector(rot, new A.Vector(x, y, z, time)); return [w.x, w.y, w.z]; };
    const N = rv(1, 0, 0), W = rv(0, 1, 0), Z = rv(0, 0, 1);
    const bodies = BODIES.map((b) => {
      const eq = A.Equator(b.body, date, obs, false, true), ra = eq.ra * 15 * RAD, dec = eq.dec * RAD, c = Math.cos(dec), v = [c * Math.cos(ra), c * Math.sin(ra), Math.sin(dec)];
      const il = A.Illumination(b.body, time);
      return { b, v, mag: il.mag, frac: il.phase_fraction, alt: Math.asin(clamp(v[0] * Z[0] + v[1] * Z[1] + v[2] * Z[2], -1, 1)) / RAD };
    });
    const sun = bodies[0], sunAlt = st.day ? sun.alt : -30;
    C = { time, N, W, Z, bodies, sun: sun.v, sunAlt, maglim: interp(MAGLIM, sunAlt), zenith: interp(ZEN, sunAlt), horizon: interp(HOR, sunAlt), mwGain: clamp((-sunAlt - 9) / 8, 0, 1) * 0.5,
      glow: st.day ? clamp((sunAlt + 12) / 8, 0, 1) * clamp((12 - sunAlt) / 10, 0, 1) : 0 };
    // horizon-frame vector (x north, y west, z up) to J2000
    C.toEq = (x, y, z) => [x * N[0] + y * W[0] + z * Z[0], x * N[1] + y * W[1] + z * Z[1], x * N[2] + y * W[2] + z * Z[2]];
    C.toHor = (v) => [v[0] * N[0] + v[1] * N[1] + v[2] * N[2], v[0] * W[0] + v[1] * W[1] + v[2] * W[2], v[0] * Z[0] + v[1] * Z[1] + v[2] * Z[2]];
    C.altAz = (v) => { const h = C.toHor(v); return { alt: Math.asin(clamp(h[2], -1, 1)) / RAD, az: ((Math.atan2(-h[1], h[0]) / RAD) + 360) % 360 }; };
    C.t = st.t;
    return C;
  }

  /* ---------- the view ---------- */
  let dpr = 1, L = { W: 0, H: 0, s: 1 };
  function layout() {
    const W = stage.clientWidth, H = stage.clientHeight, ph = W <= 640, barH = bar.offsetHeight, open = !panel.hidden;
    stage.style.setProperty("--barh", barH + "px"); stage.classList.toggle("has-panel", open);
    stage.style.setProperty("--panel-w", open && !ph ? panel.offsetWidth + "px" : "0px");
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (W !== L.W || H !== L.H || cv.width !== Math.round(W * dpr)) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); }
    L = { W, H, s: Math.hypot(W, H) / 2 / (2 * Math.tan(st.fov / 4)) };
    return L;
  }
  const vertHalf = () => 2 * Math.atan((H2() / L.s) / 2);
  const H2 = () => L.H / 2;
  function home() {
    const p = place(); layout();
    st.az = p.lat >= 0 ? Math.PI : 0; st.fov = FOV_HOME; layout();
    st.alt = clamp(vertHalf() - 4 * RAD, 20 * RAD, 48 * RAD);
  }
  let basis = null;
  function makeBasis() {
    const F = hv(st.az, st.alt), U0 = [-F[2] * F[0], -F[2] * F[1], 1 - F[2] * F[2]], n = Math.hypot(U0[0], U0[1], U0[2]) || 1;
    for (let i = 0; i < 3; i++) U0[i] /= n;
    const R = [F[1] * U0[2] - F[2] * U0[1], F[2] * U0[0] - F[0] * U0[2], F[0] * U0[1] - F[1] * U0[0]];
    basis = [C.toEq(R[0], R[1], R[2]), C.toEq(U0[0], U0[1], U0[2]), C.toEq(F[0], F[1], F[2])];
  }
  const P = { x: 0, y: 0, f: 0 };
  function project(v0, v1, v2) {
    const R = basis[0], U = basis[1], F = basis[2], f = v0 * F[0] + v1 * F[1] + v2 * F[2];
    P.f = f; if (f < -0.9) return false;
    const k = (2 / (1 + f)) * L.s; P.x = L.W / 2 + k * (v0 * R[0] + v1 * R[1] + v2 * R[2]); P.y = L.H / 2 - k * (v0 * U[0] + v1 * U[1] + v2 * U[2]);
    return true;
  }
  const FONT_HEAD = '"Barlow Semi Condensed", "Arial Narrow", sans-serif', FONT_MONO = '"IBM Plex Mono", ui-monospace, Consolas, monospace';

  /* ---------- drawing ---------- */
  let sel = null;   // { type: "star" | "body", i | id, x, y, r } of the selected thing, set while drawing
  function draw() {
    if (!ready || !C) return;
    layout(); makeBasis();
    const W = L.W, H = L.H, s = L.s, cx = W / 2, cy = H / 2, ph = phone(), alt0 = st.alt;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, W, H);

    /* 1. the sky itself: color by the Sun, the Milky Way, one small picture drawn per pixel and scaled up */
    const step = st.moving ? 7 : 4, zen = C.Z, sv = C.sun, kz = C.zenith, kh = C.horizon, glow = C.glow, mwg = C.mwGain, mw = MW;
    const sky = SK.raster(W, H, step, basis, s, cx, cy, (vx, vy, vz, d, i) => {
      const za = vx * zen[0] + vy * zen[1] + vz * zen[2];
      let r, gg, b;
      if (za < -0.03) { r = kh[0] * 0.4; gg = kh[1] * 0.4; b = kh[2] * 0.4; }
      else {
        const hz = Math.pow(1 - (za > 0 ? za : 0), 2.4);
        r = kz[0] + (kh[0] - kz[0]) * hz; gg = kz[1] + (kh[1] - kz[1]) * hz; b = kz[2] + (kh[2] - kz[2]) * hz;
        if (glow > 0) { const q = glow * Math.exp((vx * sv[0] + vy * sv[1] + vz * sv[2] - 1) * 8) * (0.3 + 0.7 * hz); r += 255 * q; gg += 140 * q; b += 60 * q; }
        if (mwg > 0 && mw) { const m = SK.mwAt(mw, vx, vy, vz) * mwg; r += 168 * m; gg += 188 * m; b += 232 * m; }
      }
      d[i] = r > 255 ? 255 : r; d[i + 1] = gg > 255 ? 255 : gg; d[i + 2] = b > 255 ? 255 : b; d[i + 3] = 255;
    });
    g.imageSmoothingEnabled = true; g.imageSmoothingQuality = "high"; g.drawImage(sky, 0, 0, W, H);

    const dark = clamp((-C.sunAlt - 4) / 10, 0, 1);   // 0 in daylight, 1 once the sky is dark: the lines and grid fade with the light
    /* 2. the grid: altitude circles and azimuth lines */
    if (st.grid) {
      g.lineWidth = 1; g.strokeStyle = "rgba(110,150,210," + (0.16 + 0.1 * dark) + ")"; g.beginPath();
      for (let a = 15; a < 90; a += 15) { let pen = false; for (let az = 0; az <= 360; az += 3) { const h = hv(az * RAD, a * RAD), e = C.toEq(h[0], h[1], h[2]); if (project(e[0], e[1], e[2]) && P.f > -0.5) { if (pen) g.lineTo(P.x, P.y); else g.moveTo(P.x, P.y); pen = true; } else pen = false; } }
      for (let az = 0; az < 360; az += 30) { let pen = false; for (let a = 0; a <= 90; a += 3) { const h = hv(az * RAD, a * RAD), e = C.toEq(h[0], h[1], h[2]); if (project(e[0], e[1], e[2]) && P.f > -0.5) { if (pen) g.lineTo(P.x, P.y); else g.moveTo(P.x, P.y); pen = true; } else pen = false; } }
      g.stroke();
    }

    /* 3. constellation lines */
    if (st.lines) {
      g.lineWidth = 1; g.strokeStyle = "rgba(122,168,255," + (0.14 + 0.3 * dark) + ")"; g.beginPath();
      for (const polys of LINES) for (const a of polys) {
        let pen = false;
        for (let i = 0; i < a.length; i += 3) {
          if (project(a[i], a[i + 1], a[i + 2]) && P.f > -0.6 && Math.abs(P.x - cx) < 6 * W && Math.abs(P.y - cy) < 6 * H) { if (pen) g.lineTo(P.x, P.y); else g.moveTo(P.x, P.y); pen = true; } else pen = false;
        }
      }
      g.stroke();
    }

    /* 4. the stars, faint first */
    const st0 = STARS, Z = C.Z, k = dpr > 0 ? clamp(0.95 + 0.4 * Math.log2(FOV_HOME / st.fov), 0.9, 2.3) * (ph ? 0.9 : 1) : 1, ml = C.maglim, labels = [], dots = [];
    let lastCol = -1;
    const named = st.names ? Math.min(4, 1.7 + (1.9 * Math.log2(FOV_HOME / st.fov + 0.4)) / 2) : -9;
    for (let q = 0; q < st0.n; q++) {
      const i = st0.order[q], m = st0.mag[i], vis = clamp((ml - m) / 1.1, 0, 1);
      if (vis <= 0) continue;
      const x0 = st0.ux[i], y0 = st0.uy[i], z0 = st0.uz[i];
      if (x0 * Z[0] + y0 * Z[1] + z0 * Z[2] < -0.02) continue;
      if (!project(x0, y0, z0) || P.x < -10 || P.y < -10 || P.x > W + 10 || P.y > H + 10) continue;
      const r = SK.starRadius(m, k);
      if (st0.col[i] !== lastCol) { g.fillStyle = st0.fills[st0.col[i]]; lastCol = st0.col[i]; }
      if (m < 2.4) { SK.glow(g, P.x, P.y, r * 4.2, st0.palette[st0.col[i]], 0.32 * vis * Math.min(1, (2.9 - m) / 2.5)); g.fillStyle = st0.fills[st0.col[i]]; }
      g.globalAlpha = SK.starAlpha(m) * vis;
      g.beginPath(); g.arc(P.x, P.y, r, 0, TAU); g.fill();
      if (m < named + 0.001 && vis > 0.5) { const nm = NAMES.get(i); if (nm && nm.name) labels.push({ text: nm.name, x: P.x, y: P.y, r: r + 2, pri: 2 + m * 0.1, kind: "star" }); }
    }
    g.globalAlpha = 1;

    /* 5. the Sun, the Moon and the planets */
    sel = null;
    const bodyDraw = [];
    for (const bd of C.bodies) {
      if (bd.alt < -2) continue;
      if (!project(bd.v[0], bd.v[1], bd.v[2]) || P.x < -40 || P.y < -40 || P.x > W + 40 || P.y > H + 40) continue;
      bodyDraw.push({ bd, x: P.x, y: P.y });
    }
    for (const o of bodyDraw.slice().reverse()) {   // the Sun last would hide the Moon in an eclipse: the Moon on top
      const bd = o.bd, b = bd.b, x = o.x, y = o.y;
      let r;
      if (b.id === "sun") {
        r = Math.max(8, 0.0047 * s * 1.1);
        SK.glow(g, x, y, r * 5, [255, 214, 120], 0.55); SK.glow(g, x, y, r * 2, [255, 244, 200], 0.9);
        g.fillStyle = "#fff6cf"; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill();
      } else if (b.id === "moon") {
        r = Math.max(8.5, 0.0045 * s * 1.2); moonDisc(x, y, r, bd);
      } else {
        r = clamp(2.2 + (1.6 - bd.mag) * 0.95, 2.4, 6.2) * (k > 1.4 ? 1.25 : 1);
        g.globalAlpha = bd.mag > C.maglim ? 0.6 : 1;
        SK.glow(g, x, y, r * 4, [255, 255, 255].map((c, j) => lerp(c, parseInt(b.color.slice(1 + 2 * j, 3 + 2 * j), 16), 0.5)), 0.45);
        g.fillStyle = b.color; g.beginPath(); g.arc(x, y, r, 0, TAU); g.fill(); g.globalAlpha = 1;
      }
      dots.push({ id: b.id, x, y, r });
      labels.push({ text: b.name, x, y, r: r + 3, pri: 0, kind: "body", id: b.id, color: b.color });
      if (st.sel && st.sel.id === b.id) sel = { x, y, r };
    }

    /* 6. the ground and the horizon (the ground is a vector shape: a circle in this projection, a line when the view is level) */
    const sa = Math.sin(alt0), ca = Math.cos(alt0), gc = interp([[-18, [5, 7, 11]], [-6, [8, 11, 16]], [0, [24, 32, 30]], [10, [34, 44, 38]]], C.sunAlt);
    g.fillStyle = "rgb(" + gc.map(Math.round).join(",") + ")";
    g.beginPath();
    if (Math.abs(sa) < 0.002) { g.rect(0, cy, W, H - cy); g.fill(); }   // looking level: the horizon is a straight line
    else {
      const ccy = cy - s * ((2 * ca) / sa), rad = (s * 2) / Math.abs(sa);   // the horizon is a circle: the sky inside when looking up, the ground inside when looking down
      if (sa > 0) { g.rect(-10, -10, W + 20, H + 20); g.moveTo(cx + rad, ccy); g.arc(cx, ccy, rad, 0, TAU); g.fill("evenodd"); }
      else { g.arc(cx, ccy, rad, 0, TAU); g.fill(); }
    }
    // the horizon line, with ticks every 15 degrees
    g.lineWidth = 1.5; g.strokeStyle = "rgba(255,255,255," + (0.32 + 0.2 * (1 - dark)) + ")"; g.beginPath();
    let pen = false;
    for (let az = 0; az <= 360; az += 2) { const h = hv(az * RAD, 0), e = C.toEq(h[0], h[1], h[2]); if (project(e[0], e[1], e[2]) && P.f > -0.7 && Math.abs(P.x - cx) < 8 * W && Math.abs(P.y - cy) < 8 * H) { if (pen) g.lineTo(P.x, P.y); else g.moveTo(P.x, P.y); pen = true; } else pen = false; }
    g.stroke();
    g.lineWidth = 1; g.beginPath();
    for (let az = 0; az < 360; az += 15) { const h = hv(az * RAD, 0), e = C.toEq(h[0], h[1], h[2]); if (project(e[0], e[1], e[2]) && P.f > -0.5) { const big = az % 45 === 0 ? 8 : 4; g.moveTo(P.x, P.y); g.lineTo(P.x, P.y - big); } }
    g.stroke();

    /* 7. names: compass points, bodies, bright stars, constellations (none over another) */
    g.lineJoin = "round";
    const boxes = [], hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    const place_ = (text, x, y, size, font, color, opt) => {   // tries right, left, above, below of a dot at x, y (radius r); centered when opt.center
      if ("letterSpacing" in g) g.letterSpacing = (opt.track || 0) + "px";
      g.font = font; const w = g.measureText(text).width + (opt.track || 0) * text.length, r = opt.r || 0, gap = 5;
      const cand = opt.center ? [[x - w / 2, y + size / 2 - 1]] : [[x + r + gap, y + size / 2 - 2], [x - r - gap - w, y + size / 2 - 2], [x - w / 2, y - r - gap], [x - w / 2, y + r + gap + size - 3]];
      for (const c of cand) {
        const box = [c[0] - 2, c[1] - size, c[0] + w + 2, c[1] + 4];
        if (box[0] < 4 || box[2] > W - 4 || box[1] < 4 || box[3] > H - 4) continue;
        if (!opt.force && (boxes.some((o) => hit(box, o)) || dots.some((d) => hit(box, [d.x - d.r, d.y - d.r, d.x + d.r, d.y + d.r]) && !(opt.id && d.id === opt.id)))) continue;
        boxes.push(box);
        g.lineWidth = 3.4; g.strokeStyle = "rgba(0,0,0," + (opt.halo == null ? 0.8 : opt.halo) + ")"; g.strokeText(text, c[0], c[1]); g.fillStyle = color; g.fillText(text, c[0], c[1]);
        return true;
      }
      return false;
    };
    // what lies over the sky (the toggles, the place label, the zoom buttons): names keep clear of it
    { const o = stage.getBoundingClientRect(); for (const el of [showEl, placeEl, $("view-ctl")]) { if (!el || el.hidden || !el.offsetWidth) continue; const r = el.getBoundingClientRect(); boxes.push([r.left - o.left - 3, r.top - o.top - 3, r.right - o.left + 3, r.bottom - o.top + 3]); } }
    // compass
    const compass = [["N", 0], ["NE", 45], ["E", 90], ["SE", 135], ["S", 180], ["SW", 225], ["W", 270], ["NW", 315]];
    for (const [nm, az] of compass) {
      const h = hv(az * RAD, 0), e = C.toEq(h[0], h[1], h[2]);
      if (!project(e[0], e[1], e[2]) || P.f < -0.2 || P.x < 14 || P.x > W - 14 || P.y < 24 || P.y > H - 4) continue;
      const big = nm.length === 1, size = big ? (ph ? 18 : 20) : (ph ? 12 : 13);
      g.font = "700 " + size + "px " + FONT_HEAD; if ("letterSpacing" in g) g.letterSpacing = "1px";
      const w = g.measureText(nm).width; g.lineWidth = 4; g.strokeStyle = "rgba(0,0,0,.75)"; g.strokeText(nm, P.x - w / 2, P.y - 12); g.fillStyle = big ? "#ffffff" : "rgba(255,255,255,.75)"; g.fillText(nm, P.x - w / 2, P.y - 12);
      boxes.push([P.x - w / 2 - 2, P.y - 12 - size, P.x + w / 2 + 2, P.y - 8]);
    }
    labels.sort((a, b) => a.pri - b.pri);
    const size = ph ? 12 : 13;
    for (const lb of labels) {
      if (lb.kind === "body") place_(lb.text.toUpperCase(), lb.x, lb.y, size, "700 " + size + "px " + FONT_HEAD, lb.color, { r: lb.r, track: 1, id: lb.id, force: false });
      else place_(lb.text, lb.x, lb.y, size - 1, "400 " + (size - 1) + "px " + FONT_MONO, "rgba(230,240,250,.92)", { r: lb.r });
    }
    if (st.names && dark > 0.12) {
      const wide = st.fov > 110 * RAD, csize = ph ? 11 : 12;
      for (const c of CONS) {
        if (wide && c.rank > 1) continue;
        if (c.v[0] * Z[0] + c.v[1] * Z[1] + c.v[2] * Z[2] < 0.03) continue;
        if (!project(c.v[0], c.v[1], c.v[2]) || P.f < -0.2) continue;
        place_(c.name.toUpperCase(), P.x, P.y, csize, "600 " + csize + "px " + FONT_HEAD, "rgba(150,185,255," + (0.35 + 0.5 * dark) + ")", { center: true, track: 1.6, halo: 0.55 });
      }
    }
    if ("letterSpacing" in g) g.letterSpacing = "0px";

    /* 8. the selected thing: a square frame */
    if (st.sel) {
      let t = null;
      if (st.sel.type === "star") { const i = st.sel.i; if (project(STARS.ux[i], STARS.uy[i], STARS.uz[i])) t = { x: P.x, y: P.y, r: SK.starRadius(STARS.mag[i], k) }; }
      else if (sel) t = sel;
      if (t) { const q = Math.max(t.r, 7) + 7; g.lineWidth = 2; g.strokeStyle = "#2fb457"; g.strokeRect(t.x - q, t.y - q, 2 * q, 2 * q); st.sel.x = t.x; st.sel.y = t.y; }
    }
    st.dots = dots;
  }

  /* the Moon with its phase: the dark disc, and the lit part toward the Sun */
  function moonDisc(x, y, r, bd) {
    const frac = bd.frac, mv = bd.v, sv = C.sun;
    // direction toward the Sun on the screen: a small step from the Moon along the great circle to the Sun
    const d = mv[0] * sv[0] + mv[1] * sv[1] + mv[2] * sv[2], t = [sv[0] - d * mv[0], sv[1] - d * mv[1], sv[2] - d * mv[2]], tn = Math.hypot(t[0], t[1], t[2]) || 1;
    const e = 0.02, q = [mv[0] + (e * t[0]) / tn, mv[1] + (e * t[1]) / tn, mv[2] + (e * t[2]) / tn], x0 = x, y0 = y;
    let ang = 0; if (project(q[0], q[1], q[2])) ang = Math.atan2(P.y - y0, P.x - x0);
    SK.glow(g, x, y, r * 3.2, [235, 235, 220], 0.28 * (0.3 + 0.7 * frac));
    g.save(); g.translate(x, y); g.rotate(ang);
    g.fillStyle = "rgb(58,64,78)"; g.beginPath(); g.arc(0, 0, r, 0, TAU); g.fill();
    const tx = r * (1 - 2 * frac);
    g.fillStyle = "#f3f0e4"; g.beginPath(); g.moveTo(0, -r);
    for (let a = -Math.PI / 2; a <= Math.PI / 2 + 1e-6; a += Math.PI / 24) g.lineTo(r * Math.cos(a), r * Math.sin(a));
    for (let a = Math.PI / 2; a >= -Math.PI / 2 - 1e-6; a -= Math.PI / 24) g.lineTo(tx * Math.cos(a), r * Math.sin(a));
    g.closePath(); g.fill();
    g.restore();
  }

  /* ---------- the panel ---------- */
  const compassText = S.compass;
  function whenText(ms, base) {
    if (ms == null) return "None in the next 24 h";
    const tz = tzOf(), a = S.ymdKey(tz, ms), b = S.ymdKey(tz, base), t = S.fmtTime(ms, tz);
    if (a === b) return t;
    return (S.ymdKey(tz, ms - DAY) === b ? "Tomorrow" : S.fmtDay(ms, tz)) + " " + t;
  }
  const safe = (fn) => { try { return fn(); } catch (e) { return null; } };
  const sgn = (v, d) => (v < 0 ? S.MINUS : "") + Math.abs(v).toFixed(d);
  function skyRows(body, v, ms, labels) {
    const obs = observer(), d = new Date(ms), rise = safe(() => A.SearchRiseSet(body, obs, +1, d, 1)), set = safe(() => A.SearchRiseSet(body, obs, -1, d, 1));
    const aa = C.altAz(v), now = aa.alt > 0 ? Math.round(aa.alt) + "° up, " + compassText(aa.az) : "Below the horizon, " + compassText(aa.az);
    return [["Now", now], [labels[0], whenText(rise && rise.date.getTime(), ms)], [labels[1], whenText(set && set.date.getTime(), ms)]];
  }
  const raHours = (v) => ((Math.atan2(v[1], v[0]) / RAD + 360) % 360) / 15, decDeg = (v) => Math.asin(clamp(v[2], -1, 1)) / RAD;
  const constellationOf = (v) => safe(() => A.Constellation(raHours(v), decDeg(v)).name) || "";
  function details() {
    const x = st.sel; if (!x) return null;
    const ms = st.t, time = C.time, rows = []; let title, link = null;
    if (x.type === "star") {
      const i = x.i, v = [STARS.ux[i], STARS.uy[i], STARS.uz[i]], nm = NAMES.get(i) || {}, m = STARS.mag[i], bv = STARS.bv[i];
      title = nm.name || nm.desig || "Star";
      const star = A.Body.Star1; A.DefineStar(star, raHours(v), decDeg(v), 1000);
      if (nm.name && nm.desig) rows.push(["Designation", esc(nm.desig)]);
      rows.push(["Magnitude", sgn(m, 1)], ["Color", SK.bvWord(bv)], ["Constellation", constellationOf(v)]);
      rows.push(...skyRows(star, v, ms, ["Rises", "Sets"]));
      rows.push(["Position", "RA " + raHours(v).toFixed(2) + " h · Dec " + sgn(decDeg(v), 1) + "°"]);
    } else {
      const bd = C.bodies.find((o) => o.b.id === x.id), b = bd.b; title = b.name;
      const gv = A.GeoVector(b.body, time, true), AU_KM = 149597870.7, au = gv.Length();
      if (b.id === "sun") rows.push(["Constellation", constellationOf(bd.v)], ...skyRows(b.body, bd.v, ms, ["Sunrise", "Sunset"]));
      else if (b.id === "moon") {
        const km = au * AU_KM, ph = A.MoonPhase(time), n = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];
        rows.push(["Phase", n[Math.round(ph / 45) % 8] + " · " + Math.round(bd.frac * 100) + "% lit"], ["Constellation", constellationOf(bd.v)], ["Distance", "<b>" + Math.round(km).toLocaleString("en-US") + " km</b> · " + Math.round(km * S.MI).toLocaleString("en-US") + " mi"], ...skyRows(b.body, bd.v, ms, ["Moonrise", "Moonset"]));
      } else {
        const el = A.Elongation(b.body, time);
        rows.push(["Magnitude", sgn(bd.mag, 1)], ["Constellation", constellationOf(bd.v)], ["Sky", (el.visibility === "morning" ? "Morning" : "Evening") + " · " + Math.round(el.elongation) + "° from the Sun"],
          ["Distance", "<b>" + (au >= 10 ? au.toFixed(1) : au.toFixed(2)) + " AU</b> · " + esc(S.kmText(au * AU_KM))], ...skyRows(b.body, bd.v, ms, ["Rises", "Sets"]));
      }
      link = b.link;
    }
    return { title, rows, link };
  }
  let lastHtml = "", lastPanelAt = 0;
  function renderPanel(force) {
    if (!st.sel || panel.hidden || !C) return;
    const now = performance.now(); if (!force && now - lastPanelAt < 400) return; lastPanelAt = now;
    const d = details(); if (!d) return;
    panel.querySelector("h2").textContent = d.title;
    const html = '<dl class="kv">' + d.rows.map((r) => "<dt>" + esc(r[0]) + "</dt><dd>" + r[1] + "</dd>").join("") + "</dl>" + (d.link ? '<a class="ext" href="' + d.link[0] + '">' + esc(d.link[1]) + "</a>" : "");
    if (html !== lastHtml) { pb.innerHTML = html; lastHtml = html; }
    const p = S.place.get(), txt = p ? (p.src === "tz" ? p.name + " (time zone)" : p.name) : "No place";
    if (pf.dataset.t !== txt) { pf.dataset.t = txt; pf.innerHTML = '<button type="button" class="cycle" data-a="locate" title="Use my location">Locate</button><span class="src" title="Place for the sky and the rise and set times">' + esc(txt) + "</span>"; }
  }
  panel.addEventListener("click", (e) => {
    if (e.target.closest("[data-a=locate]")) S.place.locate(false);
    if (e.target.closest(".x")) select(null);
  });
  function select(x) {
    st.sel = x || null; panel.hidden = !st.sel; lastHtml = ""; pf.dataset.t = "";
    layout(); renderPanel(true); schedule();
  }

  /* ---------- picking ---------- */
  function pickAt(px, py) {
    const reach = phone() ? 18 : 11;
    let best = null, bd = 1e9;
    for (const d of st.dots || []) { const dd = Math.hypot(d.x - px, d.y - py); if (dd <= d.r + reach && dd < bd) { best = { type: "body", id: d.id }; bd = dd; } }
    if (best) return best;
    const Z = C.Z; let score = 1e9;
    for (let i = 0; i < STARS.n; i++) {
      const m = STARS.mag[i]; if (m > C.maglim - 0.2) continue;
      if (STARS.ux[i] * Z[0] + STARS.uy[i] * Z[1] + STARS.uz[i] * Z[2] < -0.02) continue;
      if (!project(STARS.ux[i], STARS.uy[i], STARS.uz[i])) continue;
      const dd = Math.hypot(P.x - px, P.y - py); if (dd > reach) continue;
      const sc = dd + m * 1.6; if (sc < score) { score = sc; best = { type: "star", i }; }
    }
    return best;
  }

  /* ---------- the time bar ---------- */
  const I = { play: S.icon("M6 3.5v13l11-6.5z"), pause: S.icon("M5 3.5h4v13H5zM11 3.5h4v13h-4z") };
  speedTabs.innerHTML = SPEEDS.map((x) => '<button type="button" data-v="' + x[0] + '" title="' + x[2] + '" aria-pressed="' + (x[0] === st.speed) + '">' + (window.Intl && Intl.NumberFormat ? (() => { const [n, u] = x[1].split(" "); try { return new Intl.NumberFormat(document.documentElement.lang || "en", { style: "unit", unit: ({ min: "minute" })[u] || u.replace(/s$/, ""), unitDisplay: u === "min" ? "short" : "long" }).format(Number(n)); } catch (e) { return x[1]; } })() : x[1]) + "</button>").join("");
  function paintBar() {
    playBtn.innerHTML = st.playing ? I.pause : I.play; playBtn.setAttribute("aria-pressed", String(st.playing)); playBtn.title = st.playing ? "Pause" : "Play"; playBtn.setAttribute("aria-label", playBtn.title);
    nowBtn.setAttribute("aria-pressed", String(st.live && !st.playing));
    speedTabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.v) === st.speed)));
    if (document.activeElement !== when) when.value = toInput(st.t);
    if (document.activeElement !== scrub) scrub.value = minuteOfDay(st.t);
    // the arrow under the slider: the present, on the day shown
    const mk = bar.querySelector(".now-mark");
    if (mk) { const same = S.ymdKey(tzOf(), st.t) === S.ymdKey(tzOf(), Date.now()); mk.style.display = same ? "" : "none"; mk.style.setProperty("--f", minuteOfDay(Date.now()) / 1439); }
  }
  function setTime(ms, keepLive) { st.t = clampT(ms); if (!keepLive) st.live = false; paintBar(); schedule(true); }
  function jump(kind, n) { setTime(st.t + n * (kind === "d" ? DAY : HOUR)); st.playing = false; paintBar(); }
  playBtn.addEventListener("click", () => { st.playing = !st.playing; if (st.playing) st.live = false; paintBar(); schedule(); });
  nowBtn.addEventListener("click", () => { st.live = true; st.playing = false; setTime(Date.now(), true); });
  speedTabs.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; st.speed = Number(b.dataset.v); S.store.set("sky.chart.speed", String(st.speed)); paintBar(); });
  $("sky").querySelectorAll("[data-j]").forEach((b) => b.addEventListener("click", () => { const j = b.dataset.j; jump(j.slice(-1), Number(j.slice(0, -1))); }));
  when.addEventListener("change", () => { const ms = fromInput(when.value); if (ms != null && isFinite(ms)) { st.playing = false; setTime(ms); } });
  scrub.addEventListener("input", () => { const v = Number(scrub.value), p = S.partsIn(tzOf(), st.t); st.playing = false; setTime(S.dayStart(tzOf(), p.y, p.m, p.d) + v * 60000); });

  /* ---------- what to show ---------- */
  const SHOW = { lines: "Constellation lines", names: "Names of stars and constellations", grid: "Altitude and direction grid", day: "Blue daytime sky (off: always dark)" };
  function paintShow() { showEl.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(!!st[b.dataset.k]))); }
  showEl.innerHTML = [["lines", "Lines"], ["names", "Names"], ["grid", "Grid"], ["day", "Daylight"]].map((x) => '<button type="button" data-k="' + x[0] + '" aria-pressed="false" title="' + SHOW[x[0]] + '">' + x[1] + "</button>").join("");
  showEl.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; const k = b.dataset.k; st[k] = !st[k]; S.store.set("sky.chart." + k, st[k] ? "1" : "0"); paintShow(); schedule(true); });
  paintShow();

  /* ---------- loop ---------- */
  let raf = 0, last = 0, dirty = true, recompute = true;
  function schedule(astro) { if (astro) recompute = true; dirty = true; if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  function frame(now) {
    raf = 0; const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (st.playing) { st.t = clampT(st.t + st.speed * 1000 * dt); recompute = true; dirty = true; if (st.t >= T_MAX) st.playing = false; paintBar(); }
    if (dirty) {
      if (recompute || !C) { compute(); recompute = false; }
      draw(); dirty = false; renderPanel(false); paintText();
    }
    if (st.playing || dirty) raf = requestAnimationFrame(frame);
  }
  let textFor = "";
  function paintText() {
    const p = place(), txt = p.name ? p.name : S.coordText(p.lat, p.lon), full = p.src === "tz" ? txt + " (time zone)" : txt;
    if (placeEl.dataset.t !== full) { placeEl.dataset.t = full; placeEl.textContent = full; placeEl.title = "Place for the sky: " + S.coordText(p.lat, p.lon); }
    const up = C.bodies.filter((o) => o.b.id !== "sun" && o.b.id !== "moon" && o.alt > 0 && o.mag < 3).map((o) => o.b.name);
    const label = "Sky chart for " + txt + ", " + toInput(st.t).replace("T", " ") + (up.length ? ". Above the horizon: " + up.join(", ") + "." : ".");
    if (label !== textFor) { textFor = label; cv.setAttribute("aria-label", label); }
  }
  setInterval(() => { if (st.live && !st.playing && !document.hidden) { st.t = Date.now(); paintBar(); schedule(true); } }, 30000);
  new ResizeObserver(() => { layout(); schedule(); }).observe(stage);
  S.place.onChange(() => { if (!st.placed && S.place.get()) { st.placed = true; home(); } paintBar(); schedule(true); renderPanel(true); });

  /* ---------- zoom, pan, pinch, click ---------- */
  const zoom = (f) => { st.fov = clamp(st.fov * f, FOV_MIN, FOV_MAX); schedule(); };
  $("zin").addEventListener("click", () => zoom(1 / 1.35)); $("zout").addEventListener("click", () => zoom(1.35));
  $("zreset").addEventListener("click", () => { home(); schedule(); });
  const MAXALT = 89.5 * RAD, MINALT = -12 * RAD;
  const ptrs = new Map(); let pinch = 0, moved = false, settle = 0;
  const moving = () => { st.moving = 1; clearTimeout(settle); settle = setTimeout(() => { st.moving = 0; schedule(); }, 160); };
  cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY, x0: e.offsetX, y0: e.offsetY }); moved = false; if (ptrs.size === 2) pinch = dist2(); stage.classList.add("is-drag"); });
  const dist2 = () => { const a = [...ptrs.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1; };
  cv.addEventListener("pointermove", (e) => {
    const p = ptrs.get(e.pointerId);
    if (!p) { if (ready && C) cv.style.cursor = (st.dots || []).some((d) => Math.hypot(d.x - e.offsetX, d.y - e.offsetY) < d.r + 6) ? "pointer" : ""; return; }
    const dx = e.offsetX - p.x, dy = e.offsetY - p.y; p.x = e.offsetX; p.y = e.offsetY;
    if (Math.hypot(p.x - p.x0, p.y - p.y0) > 5) moved = true;
    if (ptrs.size === 1 && moved) {
      st.az = (st.az - dx / (L.s * Math.max(0.15, Math.cos(st.alt))) + TAU) % TAU; st.alt = clamp(st.alt + dy / L.s, MINALT, MAXALT); moving(); schedule();
    } else if (ptrs.size === 2) { const d = dist2(); st.fov = clamp(st.fov * (pinch / d), FOV_MIN, FOV_MAX); pinch = d; moved = true; moving(); schedule(); }
  });
  const end = (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    ptrs.delete(e.pointerId); if (!ptrs.size) stage.classList.remove("is-drag");
    if (!moved && e.type === "pointerup" && !ptrs.size && ready && C) { const hit = pickAt(p.x, p.y); if (hit && st.sel && ((hit.type === "star" && st.sel.i === hit.i) || (hit.type === "body" && st.sel.id === hit.id))) select(null); else select(hit); }
  };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  cv.addEventListener("wheel", (e) => { e.preventDefault(); st.fov = clamp(st.fov * Math.exp(e.deltaY * 0.0014), FOV_MIN, FOV_MAX); moving(); schedule(); }, { passive: false });
  document.addEventListener("keydown", (e) => {
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || tag === "select" || e.ctrlKey || e.metaKey || e.altKey) return;
    const stp = 6 * RAD * (st.fov / FOV_HOME);
    if (e.key === "ArrowLeft") st.az = (st.az - stp / Math.max(0.2, Math.cos(st.alt)) + TAU) % TAU;
    else if (e.key === "ArrowRight") st.az = (st.az + stp / Math.max(0.2, Math.cos(st.alt))) % TAU;
    else if (e.key === "ArrowUp") st.alt = clamp(st.alt + stp, MINALT, MAXALT);
    else if (e.key === "ArrowDown") st.alt = clamp(st.alt - stp, MINALT, MAXALT);
    else if (e.key === "+" || e.key === "=") zoom(1 / 1.35);
    else if (e.key === "-" || e.key === "_") zoom(1.35);
    else if (e.key === "Home") { nowBtn.click(); return; }
    else if (e.key === " ") { e.preventDefault(); playBtn.click(); return; }
    else if (e.key === "Escape") { if (st.sel) select(null); return; }
    else return;
    e.preventDefault(); schedule();
  });

  /* ---------- start ---------- */
  document.fonts && document.fonts.load && Promise.all([document.fonts.load('700 14px "Barlow Semi Condensed"'), document.fonts.load('400 12px "IBM Plex Mono"')]).then(() => schedule(), () => {});
  paintBar();
  loadData().then(() => { if (!st.placed) { st.placed = true; home(); } schedule(true); }, () => S.notice("The star data did not load", 0));
  window.EarthdarStarMap = { state: st, compute, draw, schedule, home, pick: pickAt, get C() { return C; }, project, get P() { return P; }, get L() { return L; } };
})();
