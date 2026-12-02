/* Earthdar radar-globe logo (landing page only).
   An orthographic globe with the real coastlines (Natural Earth 110m, public domain: /data/static/land-110m.json, made by tools/build-land.mjs),
   centered on the visitor, with a radar sweep that turns once every 5 seconds, a fading green trail and a few echoes that glow when the sweep passes them.
   Everything is plain 2D canvas, no library. The static part (disc, graticule, coast) is drawn once into an offscreen canvas and only copied every frame;
   per frame there is just the wedge, the line and the echoes.
   Where the visitor is: /api/geo (the Worker answers from Cloudflare's request.cf, whole degrees, no IP, no city). That is ONE Worker request per
   landing visit (the free plan allows 100,000 a day), and the answer is kept in sessionStorage, so it is asked once per browser session. Until it
   answers (or if it fails) the globe is centered from the browser's time zone (a small table below, else 15 degrees per hour of UTC offset).
   Battery: one requestAnimationFrame loop, about 30 frames a second, which stops when the tab is hidden and when no logo is on screen.
   prefers-reduced-motion: one still frame, no loop.
   Markup: <span class="rl" data-radar-logo> with the static SVG inside; the script puts a canvas in its place. Size = the size of that element (CSS). */
(function () {
  "use strict";
  var LAND_URL = "/data/static/land-110m.json";
  var TURN_MS = 5000;                 // one turn of the sweep
  var TRAIL = 1.45;                   // radians of fading trail behind the line (about 83 degrees)
  var FRAME_MS = 33;                  // about 30 frames a second is plenty for a slow sweep
  var STILL = 0.62 * Math.PI;         // sweep angle of the still frame (reduced motion)
  var GREEN = "47,180,87", PAPER = "#eaf6ff", INK = "#000";
  var D2R = Math.PI / 180, TAU = Math.PI * 2;

  // ---- where to center before (or without) /api/geo: [longitude, latitude] by time zone ----
  var TZ = {
    "America/New_York": [-75, 40], "America/Detroit": [-83, 42], "America/Toronto": [-79, 44], "America/Chicago": [-90, 35], "America/Denver": [-105, 40],
    "America/Phoenix": [-112, 34], "America/Los_Angeles": [-120, 37], "America/Vancouver": [-123, 49], "America/Anchorage": [-150, 62], "Pacific/Honolulu": [-157, 21],
    "America/Halifax": [-63, 45], "America/Mexico_City": [-99, 20], "America/Bogota": [-74, 5], "America/Lima": [-77, -12], "America/Santiago": [-71, -33],
    "America/Sao_Paulo": [-47, -23], "America/Argentina/Buenos_Aires": [-58, -35], "America/Caracas": [-67, 10], "Atlantic/Reykjavik": [-22, 64],
    "Europe/London": [0, 52], "Europe/Dublin": [-6, 53], "Europe/Lisbon": [-9, 39], "Europe/Paris": [2, 47], "Europe/Berlin": [10, 51], "Europe/Madrid": [-4, 40],
    "Europe/Rome": [12, 42], "Europe/Amsterdam": [5, 52], "Europe/Stockholm": [18, 60], "Europe/Warsaw": [20, 52], "Europe/Athens": [24, 38], "Europe/Istanbul": [29, 41],
    "Europe/Kyiv": [31, 50], "Europe/Kiev": [31, 50], "Europe/Moscow": [38, 56], "Africa/Casablanca": [-7, 33], "Africa/Lagos": [3, 6], "Africa/Cairo": [31, 30],
    "Africa/Johannesburg": [28, -26], "Africa/Nairobi": [37, -1], "Asia/Jerusalem": [35, 32], "Asia/Riyadh": [47, 24], "Asia/Dubai": [55, 25], "Asia/Tehran": [51, 35],
    "Asia/Karachi": [67, 25], "Asia/Kolkata": [78, 21], "Asia/Calcutta": [78, 21], "Asia/Dhaka": [90, 24], "Asia/Bangkok": [101, 14], "Asia/Ho_Chi_Minh": [106, 11],
    "Asia/Jakarta": [107, -6], "Asia/Singapore": [104, 1], "Asia/Kuala_Lumpur": [102, 3], "Asia/Shanghai": [114, 32], "Asia/Hong_Kong": [114, 22], "Asia/Taipei": [121, 24],
    "Asia/Manila": [121, 14], "Asia/Seoul": [127, 37], "Asia/Tokyo": [138, 36], "Australia/Perth": [116, -32], "Australia/Adelaide": [138, -35],
    "Australia/Sydney": [151, -33], "Australia/Melbourne": [145, -38], "Australia/Brisbane": [153, -27], "Pacific/Auckland": [175, -37]
  };
  function guessFromTimeZone() {
    var tz = "", off = 0;
    try { tz = Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) {}
    if (TZ[tz]) return { lon: TZ[tz][0], lat: TZ[tz][1] };
    try {   // standard time = the larger getTimezoneOffset of January and July (minutes west of UTC)
      var y = new Date().getFullYear();
      off = -Math.max(new Date(y, 0, 1).getTimezoneOffset(), new Date(y, 6, 1).getTimezoneOffset()) / 60;
    } catch (e) {}
    return { lon: Math.max(-180, Math.min(180, off * 15)), lat: 20 };
  }

  var KEY = "earthdar-geo";
  function validGeo(g) { return g && typeof g.lat === "number" && typeof g.lon === "number" && isFinite(g.lat) && isFinite(g.lon) && Math.abs(g.lat) <= 90 && Math.abs(g.lon) <= 180; }
  function fetchGeo(done) {
    try { var c = JSON.parse(sessionStorage.getItem(KEY)); if (validGeo(c)) { done(c, true); return; } } catch (e) {}
    fetch("/api/geo", { credentials: "same-origin" }).then(function (r) { return r.ok ? r.json() : null; }).then(function (g) {
      if (!validGeo(g)) return;
      try { sessionStorage.setItem(KEY, JSON.stringify({ lat: g.lat, lon: g.lon })); } catch (e) {}
      done(g, false);
    }).catch(function () {});
  }

  // ---- shared state ----
  var reduce = window.matchMedia && matchMedia("(prefers-reduced-motion: reduce)");
  var still = !!(reduce && reduce.matches);
  var center = guessFromTimeZone(), target = null, moveFrom = null, moveStart = 0;   // the view center; target = where /api/geo said, moveFrom = where it started
  var land = null;      // [Float32Array of lon, lat in degrees] per path
  var echoes = [];      // lon/lat of the echo candidates, chosen from the coastline
  var logos = [], raf = 0, last = 0;

  function loadLand() {
    fetch(LAND_URL).then(function (r) { return r.json(); }).then(function (j) {
      var u = j.unit || 0.1, paths = [];
      for (var i = 0; i < j.paths.length; i++) {
        var d = j.paths[i], n = d.length / 2, a = new Float32Array(d.length), x = d[0], y = d[1];
        a[0] = x * u; a[1] = y * u;
        for (var k = 1; k < n; k++) { x += d[2 * k]; y += d[2 * k + 1]; a[2 * k] = x * u; a[2 * k + 1] = y * u; }
        paths.push(a);
      }
      land = paths;
      echoes = pickEchoes(paths);
      for (var l = 0; l < logos.length; l++) logos[l].dirty = true;
      kick();
    }).catch(function (e) { if (window.console) console.warn("logo land", e); });
  }
  // echo candidates: coastline points at least 19 degrees apart (greedy, in file order), so some 30 spread over the globe and about half in view
  function pickEchoes(paths) {
    var out = [], minDot = Math.cos(19 * D2R);
    for (var i = 0; i < paths.length; i++) {
      var a = paths[i];
      for (var k = 0; k < a.length; k += 2) {
        var v = vec(a[k], a[k + 1]), ok = true;
        for (var m = 0; m < out.length; m++) if (v[0] * out[m].v[0] + v[1] * out[m].v[1] + v[2] * out[m].v[2] > minDot) { ok = false; break; }
        if (ok) out.push({ lon: a[k], lat: a[k + 1], v: v });
      }
    }
    return out;
  }
  function vec(lon, lat) { var p = lat * D2R, l = lon * D2R, c = Math.cos(p); return [c * Math.sin(l), Math.sin(p), c * Math.cos(l)]; }

  // ---- projection: orthographic, centered on (lon0, lat0), north up. Returns [x, y, z] with x right, y up, z toward the viewer (z > 0 = in view) ----
  function projector(lon0, lat0) {
    var l0 = lon0 * D2R, p0 = lat0 * D2R, sp = Math.sin(p0), cp = Math.cos(p0), sl = Math.sin(l0), cl = Math.cos(l0);
    return function (lon, lat, out) {
      var p = lat * D2R, l = lon * D2R, c = Math.cos(p), s = Math.sin(p);
      var dl = l - l0, cd = Math.cos(dl), sd = Math.sin(dl);
      out[0] = c * sd; out[1] = cp * s - sp * c * cd; out[2] = sp * s + cp * c * cd;
    };
  }

  // Draws one polyline of points (lon, lat flat array, or a function) into ctx as the pieces that face the viewer. Long edges are cut into steps of at most
  // 4 degrees along the great circle; where a step crosses the horizon the line ends exactly on the rim.
  function strokePath(ctx, proj, a, cx, cy, R) {
    var p = [0, 0, 0], q = [0, 0, 0], pen = false, px, py, pz, lx, ly, lz;
    proj(a[0], a[1], p); px = p[0]; py = p[1]; pz = p[2];
    if (pz >= 0) { ctx.moveTo(cx + R * px, cy - R * py); pen = true; }
    for (var k = 2; k < a.length; k += 2) {
      proj(a[k], a[k + 1], q);
      var ang = Math.acos(Math.max(-1, Math.min(1, px * q[0] + py * q[1] + pz * q[2]))), n = Math.max(1, Math.ceil(ang / (4 * D2R)));
      for (var s = 1; s <= n; s++) {
        var t = s / n, x = px + (q[0] - px) * t, y = py + (q[1] - py) * t, z = pz + (q[2] - pz) * t, m = Math.hypot(x, y, z) || 1;
        x /= m; y /= m; z /= m;
        if (s === 1) { lx = px; ly = py; lz = pz; }   // lx..lz = the sub-point before
        step(ctx, lx, ly, lz, x, y, z, cx, cy, R);
        lx = x; ly = y; lz = z;
      }
      px = q[0]; py = q[1]; pz = q[2];
    }
    function step(c, x0, y0, z0, x1, y1, z1, ox, oy, r) {
      if (z0 >= 0 && z1 >= 0) { if (!pen) { c.moveTo(ox + r * x0, oy - r * y0); pen = true; } c.lineTo(ox + r * x1, oy - r * y1); }
      else if (z0 >= 0 || z1 >= 0) {
        var t = z0 / (z0 - z1), xx = x0 + (x1 - x0) * t, yy = y0 + (y1 - y0) * t, h = Math.hypot(xx, yy) || 1; xx /= h; yy /= h;   // the point on the rim
        if (z0 >= 0) { if (!pen) c.moveTo(ox + r * x0, oy - r * y0); c.lineTo(ox + r * xx, oy - r * yy); pen = false; }
        else { c.moveTo(ox + r * xx, oy - r * yy); c.lineTo(ox + r * x1, oy - r * y1); pen = true; }
      } else pen = false;
    }
  }

  // ---- one logo ----
  function Logo(el) {
    this.el = el; this.visible = false; this.dirty = true; this.w = 0; this.dpr = 1;
    this.canvas = document.createElement("canvas"); this.canvas.setAttribute("aria-hidden", "true");
    this.canvas.style.cssText = "display:block;width:100%;height:100%";
    this.ctx = this.canvas.getContext("2d");
    this.layer = document.createElement("canvas");   // the part that does not move
    var svg = el.querySelector("svg"); if (svg) svg.remove();
    el.appendChild(this.canvas);
    var self = this;
    if (window.ResizeObserver) { this.ro = new ResizeObserver(function () { self.resize(); }); this.ro.observe(el); }
    if (window.IntersectionObserver) { this.io = new IntersectionObserver(function (e) { self.visible = e[e.length - 1].isIntersecting; kick(); }); this.io.observe(el); }
    else this.visible = true;
    this.resize();
  }
  Logo.prototype.resize = function () {
    var w = Math.round(this.el.clientWidth), dpr = Math.min(window.devicePixelRatio || 1, 3);
    if (w === this.w && dpr === this.dpr) return;
    this.w = w; this.dpr = dpr;
    var px = Math.max(1, Math.round(w * dpr));
    this.canvas.width = this.canvas.height = this.layer.width = this.layer.height = px;
    this.dirty = true; kick();
  };
  // the static layer: disc, graticule, coastlines
  Logo.prototype.paintLayer = function () {
    var c = this.layer.getContext("2d"), S = this.layer.width, d = this.dpr, size = this.w;
    var lw = Math.max(1, size * 0.0042) * d, rim = Math.max(1.4, size * 0.0072) * d, R = S / 2 - rim / 2, cx = S / 2, cy = S / 2;
    c.clearRect(0, 0, S, S);
    var proj = projector(this.lon, this.lat);
    c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.fillStyle = PAPER; c.fill();
    c.lineCap = "round"; c.lineJoin = "round";
    if (size >= 70) {   // graticule: very faint, every 30 degrees
      c.beginPath();
      var a = [], i, j;
      for (i = -150; i <= 180; i += 30) { a = []; for (j = -90; j <= 90; j += 6) a.push(i, j); strokePath(c, proj, a, cx, cy, R); }
      for (i = -60; i <= 60; i += 30) { a = []; for (j = -180; j <= 180; j += 6) a.push(j, i); strokePath(c, proj, a, cx, cy, R); }
      c.strokeStyle = "rgba(0,0,0,.13)"; c.lineWidth = Math.max(1, lw * 0.6); c.stroke();
    }
    if (land) {
      c.beginPath();
      for (var k = 0; k < land.length; k++) strokePath(c, proj, land[k], cx, cy, R);
      c.strokeStyle = INK; c.lineWidth = lw; c.stroke();
    }
    c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.strokeStyle = INK; c.lineWidth = rim; c.stroke();
    // echoes in view: [x, y, angle of the sweep when it hits them]
    var e = [], o = [0, 0, 0];
    for (var m = 0; m < echoes.length; m++) {
      proj(echoes[m].lon, echoes[m].lat, o);
      if (o[2] > 0.14 && Math.hypot(o[0], o[1]) < 0.93) e.push([o[0], o[1], Math.atan2(o[0], o[1])]);
    }
    this.echoes = e; this.R = R; this.rim = rim; this.cx = cx; this.cy = cy;
    this.lon0 = this.lon; this.lat0 = this.lat; this.dirty = false;
  };
  Logo.prototype.draw = function (theta) {
    if (this.w < 8) return;
    if (this.dirty || this.lon !== this.lon0 || this.lat !== this.lat0) this.paintLayer();
    var c = this.ctx, S = this.canvas.width, R = this.R, cx = this.cx, cy = this.cy, d = this.dpr, size = this.w;
    c.clearRect(0, 0, S, S);
    c.drawImage(this.layer, 0, 0);
    // the trail: a conic gradient that is clear behind and green at the line
    var alpha = theta - Math.PI / 2;   // canvas angle: 0 = to the right, clockwise
    c.save(); c.beginPath(); c.arc(cx, cy, R, 0, TAU); c.clip();
    if (c.createConicGradient) {
      var g = c.createConicGradient(alpha - TRAIL, cx, cy), f = TRAIL / TAU;
      g.addColorStop(0, "rgba(" + GREEN + ",0)"); g.addColorStop(f, "rgba(" + GREEN + ",.5)"); g.addColorStop(Math.min(1, f + 0.0008), "rgba(" + GREEN + ",0)"); g.addColorStop(1, "rgba(" + GREEN + ",0)");
      c.fillStyle = g; c.fillRect(0, 0, S, S);
    } else {   // no conic gradients: the wedge in thin slices
      var N = 28;
      for (var s = 0; s < N; s++) {
        var a0 = alpha - TRAIL * (s + 1) / N, a1 = alpha - TRAIL * s / N;
        c.beginPath(); c.moveTo(cx, cy); c.arc(cx, cy, R, a0, a1 + 0.01); c.closePath();
        c.fillStyle = "rgba(" + GREEN + "," + (0.5 * (1 - s / N)).toFixed(3) + ")"; c.fill();
      }
    }
    c.restore();
    // echoes: brightest the moment the line passes, then fading over the next turn
    var er = Math.max(1.2, size * 0.0085) * d;
    for (var i = 0; i < this.echoes.length; i++) {
      var q = this.echoes[i], dl = (((theta - q[2]) % TAU) + TAU) % TAU, v = 1 - dl / TAU;
      v = v * v * v;
      if (v < 0.04) continue;
      var ex = cx + R * q[0], ey = cy - R * q[1];
      c.fillStyle = "rgba(" + GREEN + "," + (0.22 * v).toFixed(3) + ")"; c.beginPath(); c.arc(ex, ey, er * 2.8, 0, TAU); c.fill();
      c.fillStyle = "rgba(" + GREEN + "," + (0.95 * v).toFixed(3) + ")"; c.beginPath(); c.arc(ex, ey, er, 0, TAU); c.fill();
    }
    // the sweep line and the spot at the center (where the visitor is)
    c.lineCap = "round";
    c.strokeStyle = "rgb(" + GREEN + ")"; c.lineWidth = Math.max(1.2, size * 0.0075) * d;
    c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + R * Math.cos(alpha), cy + R * Math.sin(alpha)); c.stroke();
    var dr = Math.max(2, size * 0.02) * d;
    c.beginPath(); c.arc(cx, cy, dr, 0, TAU); c.fillStyle = "rgb(" + GREEN + ")"; c.fill();
    c.lineWidth = Math.max(1, size * 0.006) * d; c.strokeStyle = INK; c.stroke();
  };

  // ---- the loop ----
  function ease(t) { return t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2; }
  function tick(now) {
    raf = 0;
    if (!shouldRun()) return;
    if (now - last >= FRAME_MS - 2) { last = now; frame(now); }
    raf = requestAnimationFrame(tick);
  }
  function frame(now) {
    // glide from the time-zone guess to the real position
    if (target && moveFrom) {
      var t = Math.min(1, (now - moveStart) / 900), e = ease(t), dl = ((target.lon - moveFrom.lon + 540) % 360) - 180;
      center = { lon: moveFrom.lon + dl * e, lat: moveFrom.lat + (target.lat - moveFrom.lat) * e };
      if (t >= 1) moveFrom = null;
    }
    var theta = (now % TURN_MS) / TURN_MS * TAU;
    for (var i = 0; i < logos.length; i++) { var L = logos[i]; if (!L.visible) continue; L.lon = center.lon; L.lat = center.lat; L.draw(theta); }
  }
  function shouldRun() {
    if (still || document.visibilityState === "hidden") return false;
    for (var i = 0; i < logos.length; i++) if (logos[i].visible) return true;
    return false;
  }
  function kick() {
    if (still) { stillFrame(); return; }
    if (!raf && shouldRun()) raf = requestAnimationFrame(tick);
  }
  function stillFrame() {   // reduced motion: one frame, drawn again only when something changes
    if (raf) { cancelAnimationFrame(raf); raf = 0; }
    requestAnimationFrame(function () { for (var i = 0; i < logos.length; i++) { var L = logos[i]; L.lon = center.lon; L.lat = center.lat; L.draw(STILL); } });
  }
  function setTarget(g, fromCache) {
    target = { lon: g.lon, lat: g.lat };
    if (still || fromCache) { center = { lon: g.lon, lat: g.lat }; moveFrom = null; kick(); return; }
    moveFrom = { lon: center.lon, lat: center.lat }; moveStart = performance.now(); kick();
  }

  function start() {
    var els = document.querySelectorAll("[data-radar-logo]");
    if (!els.length || !document.createElement("canvas").getContext) return;
    for (var i = 0; i < els.length; i++) logos.push(new Logo(els[i]));
    document.addEventListener("visibilitychange", kick);
    if (reduce && reduce.addEventListener) reduce.addEventListener("change", function () { still = reduce.matches; if (still) stillFrame(); else kick(); });
    for (var j = 0; j < logos.length; j++) { logos[j].lon = center.lon; logos[j].lat = center.lat; }
    loadLand();
    fetchGeo(setTarget);
    kick();
  }
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", start); else start();
})();
