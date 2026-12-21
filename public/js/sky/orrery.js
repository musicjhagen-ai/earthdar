/* Solar System: the Sun and the eight planets (and the Moon around the Earth) at their real positions, seen from above the Earth's orbit.
   Positions: astronomy-engine (MIT, VSOP87), heliocentric, J2000 ecliptic. Everything is drawn on one canvas; nothing is fetched.
   Time: live by default; Play runs it forward or back at 1 day to 10 years per second, or jump by a day, month or year, or pick a date.
   Scale: Log (default: every planet fits and the inner ones stay apart) or True (real distances; zoom in for the inner planets). Click a planet for its panel. */
(function () {
  "use strict";
  const S = window.EarthdarSky, A = window.Astronomy;
  if (!S || !A) return;
  const $ = S.$, esc = S.esc, RAD = Math.PI / 180, DAY = 864e5, AU_KM = 149597870.7, LIGHT_MIN_AU = 8.316746;
  const phone = () => window.matchMedia("(max-width: 640px)").matches;

  /* ---------- the bodies ---------- */
  const SUN = { id: "sun", name: "Sun", body: A.Body.Sun, color: "#ffd43b", r: 9 };
  const PLANETS = [
    { id: "mercury", name: "Mercury", body: A.Body.Mercury, color: "#b9b2aa", r: 3.2 },
    { id: "venus", name: "Venus", body: A.Body.Venus, color: "#f3dfb0", r: 4.6 },
    { id: "earth", name: "Earth", body: A.Body.Earth, color: "#4ea1ff", r: 5 },
    { id: "mars", name: "Mars", body: A.Body.Mars, color: "#e5683f", r: 3.8 },
    { id: "jupiter", name: "Jupiter", body: A.Body.Jupiter, color: "#e0b387", r: 9.5 },
    { id: "saturn", name: "Saturn", body: A.Body.Saturn, color: "#ead49c", r: 7.5, ring: true },
    { id: "uranus", name: "Uranus", body: A.Body.Uranus, color: "#8fe3e3", r: 6 },
    { id: "neptune", name: "Neptune", body: A.Body.Neptune, color: "#5b79ee", r: 6 },
  ];
  const MOON = { id: "moon", name: "Moon", body: A.Body.Moon, color: "#dadada", r: 2.6 };
  const LIST = [SUN].concat(PLANETS, [MOON]);
  const byId = Object.fromEntries(LIST.map((b) => [b.id, b]));
  const EARTH = byId.earth;

  /* ---------- state ---------- */
  const SPEEDS = [[1, "1 day", "1 day per second"], [7, "1 week", "1 week per second"], [30.4375, "1 month", "1 month per second"], [365.25, "1 year", "1 year per second"], [3652.5, "10 years", "10 years per second"]];
  const T_MIN = Date.UTC(1000, 0, 1), T_MAX = Date.UTC(3000, 0, 1);
  const st = { t: Date.now(), live: true, dir: 0, speed: Number(S.store.get("sky.speed", "7")) || 7, scale: S.store.get("sky.scale", "log") === "true" ? "true" : "log", zoom: 1, panX: 0, panY: 0, sel: null, hits: [] };
  if (!SPEEDS.some((x) => x[0] === st.speed)) st.speed = 7;
  const clampT = (t) => Math.max(T_MIN, Math.min(T_MAX, t));

  /* ---------- positions ---------- */
  const rot = A.Rotation_EQJ_ECL();
  const ecl = (v) => { const w = A.RotateVector(rot, v); return [w.x, w.y, w.z]; };
  let moonTh = 0, moonGeo = null;
  function compute(ms) {
    const time = A.MakeTime(new Date(ms));
    for (const p of PLANETS) { const v = ecl(A.HelioVector(p.body, time)); p.x = v[0]; p.y = v[1]; p.z = v[2]; p.au = Math.hypot(v[0], v[1], v[2]); p.th = Math.atan2(v[1], v[0]); }
    SUN.au = 0; SUN.th = 0;
    moonGeo = ecl(A.GeoMoon(time)); moonTh = Math.atan2(moonGeo[1], moonGeo[0]);
    return time;
  }
  // each orbit once, from now over one period (an ellipse: r and angle per point)
  const orbits = {};
  (function () {
    const t0 = A.MakeTime(new Date()), N = 360;
    for (const p of PLANETS) {
      const P = A.PlanetOrbitalPeriod(p.body), pts = new Float32Array(N * 2);
      for (let i = 0; i < N; i++) { const v = ecl(A.HelioVector(p.body, t0.AddDays((P * i) / N))); pts[2 * i] = Math.hypot(v[0], v[1]); pts[2 * i + 1] = Math.atan2(v[1], v[0]); }
      orbits[p.id] = pts;
    }
  })();

  /* ---------- elements ---------- */
  const stage = $("sky"), cv = $("orrery"), g = cv.getContext("2d"), listEl = $("bodies"), panel = $("sky-panel"), pb = panel.querySelector(".pb"), pf = panel.querySelector(".pf"), bar = $("time-bar"), when = $("when");
  let dpr = 1, L = { W: 0, H: 0, cx: 0, cy: 0, R: 100 }, starsCv = null;

  /* ---------- the list of bodies ---------- */
  listEl.innerHTML = LIST.map((b) => '<button type="button" data-id="' + b.id + '" aria-pressed="false"><i class="sw" style="background:' + b.color + '"></i><span>' + b.name + "</span></button>").join("");
  listEl.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) select(st.sel === b.dataset.id ? null : b.dataset.id); });

  /* ---------- the time bar ---------- */
  const I = { play: S.icon("M6 3.5v13l11-6.5z"), back: S.icon("M14 3.5v13L3 10z"), pause: S.icon("M5 3.5h4v13H5zM11 3.5h4v13h-4z") };
  const btnBack = $("t-back"), btnPlay = $("t-play"), btnNow = $("t-now");
  const speedTabs = $("t-speed");
  speedTabs.innerHTML = SPEEDS.map((s) => '<button type="button" data-v="' + s[0] + '" title="' + s[2] + '" aria-pressed="' + (s[0] === st.speed) + '">' + (window.Intl && Intl.NumberFormat ? (() => { const [n, u] = s[1].split(" "); try { return new Intl.NumberFormat(document.documentElement.lang || "en", { style: "unit", unit: ({ min: "minute" })[u] || u.replace(/s$/, ""), unitDisplay: u === "min" ? "short" : "long" }).format(Number(n)); } catch (e) { return s[1]; } })() : s[1]) + "</button>").join("");
  function paintBar() {
    btnBack.innerHTML = st.dir < 0 ? I.pause : I.back; btnPlay.innerHTML = st.dir > 0 ? I.pause : I.play;
    btnBack.setAttribute("aria-pressed", String(st.dir < 0)); btnPlay.setAttribute("aria-pressed", String(st.dir > 0));
    btnBack.title = st.dir < 0 ? "Pause" : "Play backward"; btnPlay.title = st.dir > 0 ? "Pause" : "Play";
    btnNow.setAttribute("aria-pressed", String(st.live && !st.dir));
    speedTabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(Number(b.dataset.v) === st.speed)));
    if (document.activeElement !== when) when.value = localInput(st.t);
  }
  const pad = S.pad;
  function localInput(ms) { const d = new Date(ms); return d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate()) + "T" + pad(d.getHours()) + ":" + pad(d.getMinutes()); }
  function play(dir) { st.dir = st.dir === dir ? 0 : dir; if (st.dir) st.live = false; paintBar(); kick(); }
  function jump(kind, n) {
    const d = new Date(st.t);
    if (kind === "d") d.setUTCDate(d.getUTCDate() + n); else if (kind === "m") d.setUTCMonth(d.getUTCMonth() + n); else d.setUTCFullYear(d.getUTCFullYear() + n);
    st.t = clampT(d.getTime()); st.live = false; st.dir = 0; paintBar(); render(true);
  }
  btnBack.addEventListener("click", () => play(-1));
  btnPlay.addEventListener("click", () => play(1));
  btnNow.addEventListener("click", () => { st.live = true; st.dir = 0; st.t = Date.now(); paintBar(); render(true); });
  speedTabs.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; st.speed = Number(b.dataset.v); S.store.set("sky.speed", String(st.speed)); paintBar(); });
  stage.querySelectorAll("[data-j]").forEach((b) => b.addEventListener("click", () => { const j = b.dataset.j; jump(j.slice(-1), Number(j.slice(0, -1))); }));
  when.addEventListener("change", () => { const ms = new Date(when.value).getTime(); if (isFinite(ms)) { st.t = clampT(ms); st.live = false; st.dir = 0; paintBar(); render(true); } });

  /* ---------- scale and zoom ---------- */
  const scaleTabs = $("scale");
  function paintScale() { scaleTabs.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.s === st.scale))); }
  scaleTabs.addEventListener("click", (e) => { const b = e.target.closest("button"); if (!b) return; st.scale = b.dataset.s; S.store.set("sky.scale", st.scale); paintScale(); render(true); });
  const clampZoom = (z) => Math.max(0.5, Math.min(120, z));
  function zoomAt(px, py, f) {
    const z2 = clampZoom(st.zoom * f), k = z2 / st.zoom, dx = px - L.cx, dy = py - L.cy;
    st.panX = dx - (dx - st.panX) * k; st.panY = dy - (dy - st.panY) * k; st.zoom = z2; render(true);
  }
  $("zin").addEventListener("click", () => zoomAt(L.cx, L.cy, 1.5));
  $("zout").addEventListener("click", () => zoomAt(L.cx, L.cy, 1 / 1.5));
  $("zreset").addEventListener("click", () => { st.zoom = 1; st.panX = 0; st.panY = 0; render(true); });

  /* ---------- layout, stars ---------- */
  function mulberry(a) { return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  // the stars: the real ones (the data and the drawing of js/stars.js, the same as the star background of the maps), one fixed view, drawn once per size; the planets are
  // drawn at once and the stars come a moment after the page has loaded. Without them (the files did not load) the old scatter of dots is drawn.
  let realSky = null, skyFailed = false;
  function makeStars() {
    starsCv = document.createElement("canvas"); starsCv.width = Math.round(L.W * dpr); starsCv.height = Math.round(L.H * dpr);
    const s = starsCv.getContext("2d");
    if (realSky) { const E = window.EarthdarStars; E.paintField(s, starsCv.width, starsCv.height, dpr, realSky, E.staticView(starsCv.width, starsCv.height), { mwAlpha: 0.55, maxMag: 5.3 }); return; }
    if (!skyFailed) return;
    const rnd = mulberry(20261203), n = Math.round((L.W * L.H) / 2600), tints = ["#ffffff", "#cfe0ff", "#fff1d6", "#ffd9c4"];
    s.scale(dpr, dpr);
    for (let i = 0; i < n; i++) {
      const x = rnd() * L.W, y = rnd() * L.H, m = rnd(), r = m > 0.985 ? 1.5 : m > 0.9 ? 1.05 : 0.7;
      s.globalAlpha = 0.25 + rnd() * 0.65; s.fillStyle = tints[Math.floor(rnd() * tints.length)];
      s.beginPath(); s.arc(x, y, r, 0, 6.2832); s.fill();
    }
  }
  function loadSky() {
    const fail = () => { skyFailed = true; makeStars(); render(false); };
    const go = () => {
      const sc = document.createElement("script"); sc.src = "/js/stars.js";
      sc.onload = () => { const E = window.EarthdarStars; if (!E || !E.paintField) return fail(); Promise.all([E.stars(), E.milkyWay().catch(() => null)]).then(([st, mw]) => { realSky = { st, mw }; makeStars(); render(false); }, fail); };
      sc.onerror = fail; document.head.appendChild(sc);
    };
    if (window.requestIdleCallback) requestIdleCallback(go, { timeout: 1500 }); else setTimeout(go, 300);
  }
  function layout() {
    const W = stage.clientWidth, H = stage.clientHeight, ph = W <= 640, barH = bar.offsetHeight, open = !panel.hidden;
    stage.style.setProperty("--barh", barH + "px"); stage.classList.toggle("has-panel", open);
    stage.style.setProperty("--panel-w", open && !ph ? panel.offsetWidth + "px" : "0px");
    let left = ph ? 0 : (listEl.offsetWidth ? listEl.offsetWidth + 8 : 0), right = W, top = ph ? 46 : 0, bottom = H - barH;
    if (open) { if (ph) bottom -= panel.offsetHeight; else right -= panel.offsetWidth; }
    const R = Math.max(60, Math.min((right - left) / 2, (bottom - top) / 2) - (ph ? 22 : 36));
    const resized = W !== L.W || H !== L.H;
    L = { W, H, cx: (left + right) / 2, cy: (top + bottom) / 2, R, panelHidden: panel.hidden, panelH: panel.offsetHeight, panelW: panel.offsetWidth };
    dpr = Math.min(window.devicePixelRatio || 1, 2);
    if (resized || !starsCv) { cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr); makeStars(); }
  }

  /* ---------- drawing ---------- */
  const LO = Math.log10(0.25), HI = Math.log10(32), R0 = 16;
  function radial(au) { return st.scale === "log" ? R0 + Math.max(0, (Math.log10(Math.max(au, 0.05)) - LO) / (HI - LO)) * (L.R - R0) : au * (L.R / 31); }
  const px = (au, th) => { const r = radial(au) * st.zoom; return [L.cx + st.panX + r * Math.cos(th), L.cy + st.panY - r * Math.sin(th)]; };
  const rgba = (hex, a) => { const n = parseInt(hex.slice(1), 16); return "rgba(" + (n >> 16) + "," + ((n >> 8) & 255) + "," + (n & 255) + "," + a + ")"; };
  let fontReady = false;
  const font = (px) => (fontReady ? "700 " + px + 'px "Barlow Semi Condensed", "Arial Narrow", sans-serif' : "700 " + px + "px sans-serif");

  function draw() {
    const ph = phone(), k = ph ? 0.82 : 1;
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.fillStyle = "#03050a"; g.fillRect(0, 0, L.W, L.H);
    if (starsCv) g.drawImage(starsCv, 0, 0, L.W, L.H);
    st.hits = []; const tags = [];
    // orbits
    g.lineWidth = 1;
    for (const p of PLANETS) {
      const o = orbits[p.id]; g.beginPath();
      for (let i = 0; i < o.length; i += 2) { const q = px(o[i], o[i + 1]); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }
      g.closePath(); g.strokeStyle = rgba(p.color, st.sel === p.id ? 0.7 : 0.3); g.stroke();
    }
    const c0 = [L.cx + st.panX, L.cy + st.panY];
    // the line from the Earth to the selected body
    const ep = px(EARTH.au, EARTH.th);
    if (st.sel && st.sel !== "earth") {
      const b = byId[st.sel], q = b === SUN ? c0 : b === MOON ? [ep[0], ep[1]] : px(b.au, b.th);
      if (b !== MOON) { g.save(); g.setLineDash([5, 5]); g.strokeStyle = "rgba(47,180,87,.85)"; g.lineWidth = 1.2; g.beginPath(); g.moveTo(ep[0], ep[1]); g.lineTo(q[0], q[1]); g.stroke(); g.restore(); }
    }
    // the Sun
    const sr = SUN.r * k * Math.min(1.8, Math.max(0.8, Math.pow(st.zoom, 0.25)));
    const glow = g.createRadialGradient(c0[0], c0[1], 0, c0[0], c0[1], sr * 4.2);
    glow.addColorStop(0, "rgba(255,212,59,.55)"); glow.addColorStop(0.35, "rgba(255,170,40,.16)"); glow.addColorStop(1, "rgba(255,170,40,0)");
    g.fillStyle = glow; g.beginPath(); g.arc(c0[0], c0[1], sr * 4.2, 0, 6.2832); g.fill();
    const sg = g.createRadialGradient(c0[0] - sr * 0.3, c0[1] - sr * 0.3, 0, c0[0], c0[1], sr);
    sg.addColorStop(0, "#fff6c9"); sg.addColorStop(1, "#ffc21f"); g.fillStyle = sg; g.beginPath(); g.arc(c0[0], c0[1], sr, 0, 6.2832); g.fill();
    st.hits.push({ id: "sun", x: c0[0], y: c0[1], r: Math.max(sr, 12) });
    tags.push([SUN, c0[0], c0[1], sr]);
    // planets
    for (const p of PLANETS) {
      const q = p === EARTH ? ep : px(p.au, p.th), r = p.r * k;
      body(p, q[0], q[1], r);
      st.hits.push({ id: p.id, x: q[0], y: q[1], r: Math.max(r, 11) });
      tags.push([p, q[0], q[1], r]);
    }
    // the Moon: a ring round the Earth with the Moon at its true direction (the spacing is not to scale)
    const mr = (ph ? 11 : 14), mx = ep[0] + mr * Math.cos(moonTh), my = ep[1] - mr * Math.sin(moonTh);
    g.strokeStyle = "rgba(255,255,255,.22)"; g.lineWidth = 1; g.beginPath(); g.arc(ep[0], ep[1], mr, 0, 6.2832); g.stroke();
    g.fillStyle = MOON.color; g.beginPath(); g.arc(mx, my, MOON.r * k + 0.4, 0, 6.2832); g.fill();
    st.hits.push({ id: "moon", x: mx, y: my, r: 10 });
    placeLabels(tags, k);
    // the selected body: a square frame
    if (st.sel) {
      const h = st.hits.find((x) => x.id === st.sel);
      if (h) { const s2 = (st.sel === "moon" ? 9 : Math.max(h.r, 9)) + 6; g.lineWidth = 2; g.strokeStyle = "#2fb457"; g.strokeRect(h.x - s2, h.y - s2, 2 * s2, 2 * s2); }
    }
  }
  function body(p, x, y, r) {
    if (p.ring) { g.strokeStyle = rgba(p.color, 0.8); g.lineWidth = 1.6; g.beginPath(); g.ellipse(x, y, r * 2.1, r * 0.75, -0.42, 0, 6.2832); g.stroke(); }
    const gr = g.createRadialGradient(x - r * 0.35, y - r * 0.35, 0, x, y, r);
    gr.addColorStop(0, "#ffffff"); gr.addColorStop(0.25, p.color); gr.addColorStop(1, rgba(p.color, 0.62));
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, r, 0, 6.2832); g.fill();
    if (p.ring) { g.save(); g.beginPath(); g.rect(x - r * 3, y, r * 6, r * 3); g.clip(); g.strokeStyle = rgba(p.color, 0.8); g.lineWidth = 1.6; g.beginPath(); g.ellipse(x, y, r * 2.1, r * 0.75, -0.42, 0, 6.2832); g.stroke(); g.restore(); }
  }
  // a name beside each body: to the right when there is room, else left, above or below (names never sit on each other or on another body)
  function placeLabels(tags, k) {
    const size = Math.round(13 * k * 10) / 10, boxes = [];
    g.font = font(size); g.lineJoin = "round";
    const dots = st.hits.map((h) => [h.x - h.r - 2, h.y - h.r - 2, h.x + h.r + 2, h.y + h.r + 2, h.id]);
    const order = tags.slice().sort((a, b) => (b[0].id === st.sel) - (a[0].id === st.sel));
    const hit = (a, b) => a[0] < b[2] && a[2] > b[0] && a[1] < b[3] && a[3] > b[1];
    const out = [];
    for (const [b, x, y, r] of order) {
      const text = b.name.toUpperCase(), w = g.measureText(text).width + text.length * 0.9, gap = 7, rr = r + (b.ring ? 7 : 0);
      const cand = [[x + rr + gap, y + 4], [x - rr - gap - w, y + 4], [x - w / 2, y - rr - gap + 1], [x - w / 2, y + rr + gap + size - 3]];
      let pick = null;
      for (const c of cand) {
        const box = [c[0] - 2, c[1] - size + 1, c[0] + w + 2, c[1] + 4];
        if (box[0] < 3 || box[2] > L.W - 3 || box[1] < 3 || box[3] > L.H - 3) continue;
        if (boxes.some((o) => hit(box, o)) || dots.some((d) => d[4] !== b.id && hit(box, d))) continue;
        pick = { c, box }; break;
      }
      if (!pick) {
        if (b.id !== st.sel && b !== SUN) continue;   // no room for a name that would sit on another: the list names every body
        const c = cand[0], flip = c[0] + w > L.W - 3, cc = flip ? cand[1] : c; pick = { c: cc, box: [cc[0] - 2, cc[1] - size + 1, cc[0] + w + 2, cc[1] + 4] };
      }
      boxes.push(pick.box); out.push([text, pick.c, b.id]);
    }
    g.lineWidth = 3.5; g.strokeStyle = "rgba(0,0,0,.85)";
    if ("letterSpacing" in g) g.letterSpacing = "0.9px";
    for (const [text, c, id] of out) { g.fillStyle = st.sel === id ? "#7be09a" : "#e9f3fb"; g.strokeText(text, c[0], c[1]); g.fillText(text, c[0], c[1]); }
    if ("letterSpacing" in g) g.letterSpacing = "0px";
  }

  /* ---------- the panel ---------- */
  const tzOf = () => { const p = S.place.get(); return p ? p.tz : S.browserTz; };
  const observer = () => { const p = S.place.get(); return p ? new A.Observer(p.lat, p.lon, 0) : null; };
  function whenText(ms, base) {
    if (ms == null) return "None in the next 24 h";
    const tz = tzOf(), a = S.ymdKey(tz, ms), b = S.ymdKey(tz, base), t = S.fmtTime(ms, tz);
    if (a === b) return t;
    return (S.ymdKey(tz, ms - DAY) === b ? "Tomorrow" : S.fmtDay(ms, tz)) + " " + t;
  }
  function safe(fn) { try { return fn(); } catch (e) { return null; } }
  function skyRows(b, ms, labels) {
    const obs = observer(), place = S.place.get(); if (!obs || !place) return [];
    const d = new Date(ms), rise = safe(() => A.SearchRiseSet(b.body, obs, +1, d, 1)), set = safe(() => A.SearchRiseSet(b.body, obs, -1, d, 1));
    const eq = A.Equator(b.body, d, obs, true, true), hor = A.Horizon(d, obs, eq.ra, eq.dec, "normal");
    const now = hor.altitude > 0 ? Math.round(hor.altitude) + "° up, " + S.compass(hor.azimuth) : "Below the horizon";
    return [["Now", now], [labels[0], whenText(rise && rise.date.getTime(), ms)], [labels[1], whenText(set && set.date.getTime(), ms)]];
  }
  const au2 = (v) => (v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2));
  const lines = (...a) => a.filter(Boolean).join("<br>");
  const distRow = (label, au) => { const k = S.kmPair(au * AU_KM); return [label, "<b>" + au2(au) + " AU</b><br>" + esc(k[0]) + "<br>" + esc(k[1])]; };
  function constellation(b, time) {
    const v = A.GeoVector(b.body, time, false), q = A.EquatorFromVector(v);
    return { name: A.Constellation(q.ra, q.dec).name, geoAU: v.Length() };
  }
  function orbitText(days) { return days < 700 ? Math.round(days) + " days" : (days / 365.25).toFixed(days / 365.25 < 20 ? 2 : 1) + " years"; }
  function details(b, ms) {
    const time = A.MakeTime(new Date(ms)), rows = []; let link = null, sub = "";
    if (b === SUN) {
      const c = constellation(b, time);
      rows.push(distRow("From Earth", c.geoAU), ["Light time", S.dur(c.geoAU * LIGHT_MIN_AU)], ["Constellation", c.name]);
      rows.push(...skyRows(b, ms, ["Sunrise", "Sunset"]));
      link = ["/sunrise-sunset-moon", "Sun & Moon times"];
    } else if (b === MOON) {
      const c = constellation(b, time), il = A.Illumination(A.Body.Moon, time), ph = A.MoonPhase(time), km = c.geoAU * AU_KM;
      rows.push(["From Earth", "<b>" + Math.round(km).toLocaleString("en-US") + " km</b><br>" + Math.round(km * S.MI).toLocaleString("en-US") + " mi"], ["Light time", (km / 299792.458).toFixed(2) + " s"],
        ["Phase", phaseName(ph) + " · " + Math.round(il.phase_fraction * 100) + "% lit"], ["Constellation", c.name]);
      rows.push(...skyRows(b, ms, ["Moonrise", "Moonset"]));
      link = ["/moon-phase", "Moon Phase"];
    } else if (b === EARTH) {
      const mkm = moonGeo ? Math.hypot(moonGeo[0], moonGeo[1], moonGeo[2]) * AU_KM : 0;
      rows.push(distRow("From Sun", b.au), ["Moon", "<b>" + Math.round(mkm).toLocaleString("en-US") + " km</b><br>" + Math.round(mkm * S.MI).toLocaleString("en-US") + " mi"]);
      const yr = new Date(ms).getUTCFullYear(), ev = [];
      for (const y of [yr, yr + 1]) { const s = A.Seasons(y); ev.push(["Mar equinox", s.mar_equinox], ["Jun solstice", s.jun_solstice], ["Sep equinox", s.sep_equinox], ["Dec solstice", s.dec_solstice]); }
      const nx = ev.find((e) => e[1].date.getTime() > ms);
      if (nx) rows.push(["Next", nx[0] + "<br>" + esc(S.fmtDay(nx[1].date.getTime(), tzOf(), { year: "numeric" }))]);
      rows.push(["Orbit", orbitText(A.PlanetOrbitalPeriod(b.body))]);
    } else {
      const c = constellation(b, time), il = A.Illumination(b.body, time), el = A.Elongation(b.body, time);
      rows.push(distRow("From Sun", b.au), distRow("From Earth", c.geoAU), ["Light time", S.dur(c.geoAU * LIGHT_MIN_AU)], ["Constellation", c.name],
        ["Magnitude", (il.mag < 0 ? S.MINUS : "") + Math.abs(il.mag).toFixed(1)],
        ["Sky", (el.visibility === "morning" ? "Morning" : "Evening") + " · " + Math.round(el.elongation) + "° from the Sun"]);
      rows.push(...skyRows(b, ms, ["Rises", "Sets"]));
      rows.push(["Orbit", orbitText(A.PlanetOrbitalPeriod(b.body))]);
    }
    return { rows, link, sub };
  }
  function phaseName(deg) { const n = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"]; return n[Math.round(deg / 45) % 8]; }
  let lastHtml = "", lastPanelAt = 0;
  function renderPanel(force) {
    if (!st.sel || panel.hidden) return;
    const now = performance.now(); if (!force && now - lastPanelAt < 250) return; lastPanelAt = now;
    const b = byId[st.sel], d = details(b, st.t);
    panel.querySelector("h2").textContent = b.name;
    const html = '<dl class="kv">' + d.rows.map((r) => "<dt>" + esc(r[0]) + "</dt><dd>" + r[1] + "</dd>").join("") + "</dl>" + (d.link ? '<a class="ext" href="' + d.link[0] + '">' + esc(d.link[1]) + "</a>" : "");
    if (html !== lastHtml) { pb.innerHTML = html; lastHtml = html; }
    const p = S.place.get();
    const txt = p ? (p.src === "tz" ? p.name + " (time zone)" : p.name) : "No place";
    if (pf.dataset.t !== txt) { pf.dataset.t = txt; pf.innerHTML = '<button type="button" class="cycle" data-a="locate" title="Use my location">Locate</button><span class="src" title="Place for rise and set times">' + esc(txt) + "</span>"; }
  }
  panel.addEventListener("click", (e) => {
    const n = e.target.closest("[data-n]"), x = e.target.closest(".x"), loc = e.target.closest("[data-a=locate]");
    if (loc) S.place.locate(false);
    if (x) select(null);
    if (n) { const i = LIST.findIndex((b) => b.id === st.sel); select(LIST[(i + Number(n.dataset.n) + LIST.length) % LIST.length].id); }
  });
  function select(id) {
    st.sel = id || null;
    listEl.querySelectorAll("button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.id === st.sel)));
    panel.hidden = !st.sel; lastHtml = ""; pf.dataset.t = "";
    try { history.replaceState(null, "", st.sel ? "#" + st.sel : location.pathname + location.search); } catch (e) { /* file or sandbox */ }
    render(true);
    const sel = listEl.querySelector('[aria-pressed="true"]'); if (sel && sel.scrollIntoView) sel.scrollIntoView({ block: "nearest", inline: "nearest" });
  }

  /* ---------- the loop ---------- */
  let raf = 0, last = 0;
  // the panel is filled before the picture is laid out: its size (a sheet on a phone) decides how much room the solar system has
  function render(force) {
    compute(st.t); renderPanel(force);
    if (panel.hidden !== L.panelHidden || panel.offsetHeight !== L.panelH || panel.offsetWidth !== L.panelW) layout();
    draw(); paintDate();
  }
  function paintDate() { if (document.activeElement !== when) when.value = localInput(st.t); btnNow.setAttribute("aria-pressed", String(st.live && !st.dir)); }
  function frame(now) {
    raf = 0; const dt = Math.min(0.1, (now - last) / 1000); last = now;
    if (st.dir) { const t = st.t + st.dir * st.speed * DAY * dt; st.t = clampT(t); if (st.t === T_MIN || st.t === T_MAX) { st.dir = 0; paintBar(); } }
    render(false);
    if (st.dir) raf = requestAnimationFrame(frame);
  }
  function kick() { if (!raf) { last = performance.now(); raf = requestAnimationFrame(frame); } }
  setInterval(() => { if (st.live && !st.dir && !document.hidden) { st.t = Date.now(); render(false); } }, 20000);

  /* ---------- pointer: pan, pinch, click ---------- */
  const ptrs = new Map(); let pinch = 0, moved = false;
  cv.addEventListener("pointerdown", (e) => { cv.setPointerCapture(e.pointerId); ptrs.set(e.pointerId, { x: e.offsetX, y: e.offsetY, x0: e.offsetX, y0: e.offsetY }); moved = false; if (ptrs.size === 2) pinch = dist2(); stage.classList.add("is-drag"); });
  const dist2 = () => { const a = [...ptrs.values()]; return Math.hypot(a[0].x - a[1].x, a[0].y - a[1].y) || 1; };
  cv.addEventListener("pointermove", (e) => {
    const p = ptrs.get(e.pointerId); if (!p) { hover(e); return; }
    const dx = e.offsetX - p.x, dy = e.offsetY - p.y; p.x = e.offsetX; p.y = e.offsetY;
    if (Math.hypot(p.x - p.x0, p.y - p.y0) > 5) moved = true;
    if (ptrs.size === 1) { if (moved) { st.panX += dx; st.panY += dy; render(false); } }
    else if (ptrs.size === 2) { const d = dist2(), a = [...ptrs.values()]; zoomAt((a[0].x + a[1].x) / 2, (a[0].y + a[1].y) / 2, d / pinch); pinch = d; moved = true; }
  });
  const end = (e) => {
    const p = ptrs.get(e.pointerId); if (!p) return;
    ptrs.delete(e.pointerId); if (!ptrs.size) stage.classList.remove("is-drag");
    if (!moved && e.type === "pointerup" && !ptrs.size) click(p.x, p.y);
  };
  cv.addEventListener("pointerup", end); cv.addEventListener("pointercancel", end);
  cv.addEventListener("wheel", (e) => { e.preventDefault(); zoomAt(e.offsetX, e.offsetY, Math.exp(-e.deltaY * 0.0016)); }, { passive: false });
  function hitAt(x, y, extra) { let best = null, bd = 1e9; for (const h of st.hits) { const d = Math.hypot(h.x - x, h.y - y); if (d <= h.r + extra && d < bd) { best = h; bd = d; } } return best; }
  function click(x, y) { const h = hitAt(x, y, phone() ? 14 : 7); if (h) select(h.id === st.sel ? null : h.id); else if (st.sel) select(null); }
  function hover(e) { cv.style.cursor = hitAt(e.offsetX, e.offsetY, 6) ? "pointer" : ""; }
  document.addEventListener("keydown", (e) => {
    const tag = (e.target.tagName || "").toLowerCase();
    if (tag === "input" || tag === "textarea" || e.ctrlKey || e.metaKey || e.altKey) return;
    if (e.key === "Escape" && st.sel) { select(null); return; }
    if (tag === "button" || tag === "a") return;
    if (e.key === " ") { e.preventDefault(); play(1); }
    else if (e.key === "ArrowRight") { e.preventDefault(); jump(e.shiftKey ? "m" : "d", 1); }
    else if (e.key === "ArrowLeft") { e.preventDefault(); jump(e.shiftKey ? "m" : "d", -1); }
    else if (e.key === "+" || e.key === "=") zoomAt(L.cx, L.cy, 1.5);
    else if (e.key === "-") zoomAt(L.cx, L.cy, 1 / 1.5);
  });

  /* ---------- start ---------- */
  S.place.onChange(() => { lastHtml = ""; pf.dataset.t = ""; renderPanel(true); });
  new ResizeObserver(() => { layout(); render(false); }).observe(stage);
  paintScale(); paintBar(); layout();
  loadSky();
  const start = location.hash.slice(1);
  if (byId[start]) select(start); else render(true);
  if (document.fonts && document.fonts.load) document.fonts.load('700 13px "Barlow Semi Condensed"').then(() => { fontReady = true; render(false); }).catch(() => {});
  window.EarthdarOrrery = { st, compute, byId, PLANETS, details };   // for the test runs
})();
