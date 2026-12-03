/* Moon Phase: today's phase drawn from the real Moon (NASA SVS CGI Moon Kit, LROC color map; the lighting is computed here from the Sun and Earth directions
   and the Moon's libration), the next four phases, a calendar of phases for any month, moonrise and moonset for the visitor's place for a week, and a world map
   of where the Moon is up. Dates and times: astronomy-engine (MIT). Nothing is fetched except the picture (/img/moon-lroc-2k.webp) and, for a faraway place, its time zone. */
(function () {
  "use strict";
  const S = window.EarthdarSky, A = window.Astronomy;
  if (!S || !A) return;
  const $ = S.$, esc = S.esc, RAD = Math.PI / 180, DEG = 180 / Math.PI, DAY = 864e5, AU_KM = 149597870.7;
  const st = { t: Date.now(), live: true, south: S.store.get("sky.hem", "") === "s", hemSet: S.store.get("sky.hem", "") !== "", cal: null };
  const tzOf = () => { const p = S.place.get(); return p ? p.tz : S.browserTz; };
  const observer = () => { const p = S.place.get(); return p ? new A.Observer(p.lat, p.lon, 0) : null; };
  const safe = (fn) => { try { return fn(); } catch (e) { return null; } };

  /* ---------- phases ---------- */
  const QNAMES = ["New moon", "First quarter", "Full moon", "Last quarter"];
  const TAGS = ["New", "1st Q", "Full", "Last Q"];   // shown in the calendar cell
  /** the name of the phase from the Moon's elongation (0 new, 90 first quarter, 180 full, 270 last quarter); a principal phase lasts about a day each side */
  function phaseName(deg) {
    const a = ((deg % 360) + 360) % 360;
    for (let i = 0; i < 4; i++) { let d = Math.abs(a - i * 90); if (d > 180) d = 360 - d; if (d <= 12) return QNAMES[i]; }
    return a < 90 ? "Waxing crescent" : a < 180 ? "Waxing gibbous" : a < 270 ? "Waning gibbous" : "Waning crescent";
  }
  /** the quarters (new, first, full, last) from a moment on: [{ q, ms }] */
  function quarters(fromMs, n) {
    const out = []; let q = A.SearchMoonQuarter(new Date(fromMs));
    for (let i = 0; i < n; i++) { out.push({ q: q.quarter, ms: q.time.date.getTime() }); q = A.NextMoonQuarter(q); }
    return out;
  }
  /** days since the last new moon at a moment */
  function lastNew(ms) {
    let q = A.SearchMoonQuarter(new Date(ms - 36 * DAY)), prev = null;
    for (let i = 0; i < 10; i++) { const t = q.time.date.getTime(); if (t > ms) break; if (q.quarter === 0) prev = t; q = A.NextMoonQuarter(q); }
    return prev;
  }

  /* ---------- the Moon seen from the Earth: selenographic sub-Earth and sub-solar points ---------- */
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const norm = (v) => { const l = Math.hypot(v[0], v[1], v[2]); return [v[0] / l, v[1] / l, v[2] / l]; };
  const rot = A.Rotation_EQJ_ECL();
  const ecl = (v) => { const w = A.RotateVector(rot, v); return [w.x, w.y, w.z]; };
  /** { e: [b, l] sub-Earth latitude and longitude, s: [b, l] sub-solar, k: lit fraction } of the Moon at a moment (degrees). The pole of the Moon is the mean one (the lunar equator is
      tilted 1.54 degrees to the ecliptic, its ascending node opposite the orbit's); checked against NASA's Dial-a-Moon values to 0.05 degrees. */
  function geometry(ms) {
    const time = A.MakeTime(new Date(ms)), lib = A.Libration(time);
    const M = ecl(A.GeoMoon(time)), Sg = ecl(A.GeoVector(A.Body.Sun, time, true));
    const e = norm(M).map((x) => -x), s = norm(Sg.map((x, i) => x - M[i]));
    const T = time.tt / 36525, Om = 125.0445479 - 1934.1362891 * T + 0.0020754 * T * T, I = 1.5424 * RAD, Oe = (Om + 180) * RAD;
    const kp = [Math.sin(I) * Math.sin(Oe), -Math.sin(I) * Math.cos(Oe), Math.cos(I)];
    const perp = (v) => { const d = dot(v, kp); return [v[0] - d * kp[0], v[1] - d * kp[1], v[2] - d * kp[2]]; };
    const ep = perp(e), sp = perp(s), dl = Math.atan2(dot(kp, cross(ep, sp)), dot(ep, sp)) * DEG;
    const il = A.Illumination(A.Body.Moon, time);
    return { eb: lib.elat, el: lib.elon, sb: Math.asin(dot(s, kp)) * DEG, sl: lib.elon + dl, k: il.phase_fraction, ph: A.MoonPhase(time), km: lib.dist_km, mag: il.mag };
  }

  /* ---------- the picture ---------- */
  let tex = null;
  const N = 720, cv = $("moon-canvas"), g = cv.getContext("2d"), img = g.createImageData(N, N);
  fetch("/img/moon-lroc-2k.webp").then((r) => r.blob()).then((b) => createImageBitmap(b)).then((bm) => {
    const c = document.createElement("canvas"); c.width = bm.width; c.height = bm.height;
    const x = c.getContext("2d", { willReadFrequently: true }); x.drawImage(bm, 0, 0);
    tex = { w: bm.width, h: bm.height, d: x.getImageData(0, 0, bm.width, bm.height).data }; paintMoon(st.t);
  }).catch(() => { /* a plain gray Moon */ });
  const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  function paintMoon(ms) {
    const G = geometry(ms), px = img.data;
    const eb = G.eb * RAD, el = G.el * RAD, sb = G.sb * RAD, sl = G.sl * RAD;
    // the Moon's axes as the Earth sees it: z toward us, y toward lunar north, x toward lunar east (the right of the picture, north up)
    const ze = [Math.cos(eb) * Math.sin(el), Math.sin(eb), Math.cos(eb) * Math.cos(el)];
    let ye = [-ze[1] * ze[0], 1 - ze[1] * ze[1], -ze[1] * ze[2]]; ye = norm(ye);
    const xe = cross(ye, ze), sun = [Math.cos(sb) * Math.sin(sl), Math.sin(sb), Math.cos(sb) * Math.cos(sl)];
    const dark = 0.2 * Math.pow(1 - G.k, 1.5), flip = st.south ? -1 : 1, half = N / 2;
    for (let j = 0; j < N; j++) {
      const y = flip * (1 - (2 * (j + 0.5)) / N);
      for (let i = 0; i < N; i++) {
        const x = flip * ((2 * (i + 0.5)) / N - 1), r2 = x * x + y * y, o = (j * N + i) * 4;
        if (r2 > 1.02) { px[o + 3] = 0; continue; }
        const rr = Math.sqrt(r2), z = Math.sqrt(Math.max(0, 1 - r2));
        const p0 = x * xe[0] + y * ye[0] + z * ze[0], p1 = x * xe[1] + y * ye[1] + z * ze[1], p2 = x * xe[2] + y * ye[2] + z * ze[2];
        let R = 0.66, Gc = 0.66, B = 0.64;
        if (tex) {
          const lat = Math.asin(Math.max(-1, Math.min(1, p1))), lon = Math.atan2(p0, p2);
          const u = (lon / Math.PI + 1) * 0.5 * tex.w - 0.5, v = (0.5 - lat / Math.PI) * tex.h - 0.5;
          const x0 = Math.floor(u), y0 = Math.floor(v), fx = u - x0, fy = v - y0, w = tex.w, h = tex.h;
          const xa = ((x0 % w) + w) % w, xb = (xa + 1) % w, ya = Math.max(0, Math.min(h - 1, y0)), yb = Math.max(0, Math.min(h - 1, y0 + 1)), d = tex.d;
          const a = (ya * w + xa) * 4, b = (ya * w + xb) * 4, c = (yb * w + xa) * 4, e = (yb * w + xb) * 4;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          R = (d[a] * w00 + d[b] * w10 + d[c] * w01 + d[e] * w11) / 255; Gc = (d[a + 1] * w00 + d[b + 1] * w10 + d[c + 1] * w01 + d[e + 1] * w11) / 255; B = (d[a + 2] * w00 + d[b + 2] * w10 + d[c + 2] * w01 + d[e + 2] * w11) / 255;
          // the map is exposed for the eye (flat, bright and over-colored): bring its contrast and color down toward the Moon's own
          R = Math.pow(R, 1.3); Gc = Math.pow(Gc, 1.3); B = Math.pow(B, 1.3);
          const lum = 0.299 * R + 0.587 * Gc + 0.114 * B;
          R = (lum + (R - lum) * 0.45) * 1.04; Gc = lum + (Gc - lum) * 0.45; B = (lum + (B - lum) * 0.45) * 0.96;
        }
        const mu0 = p0 * sun[0] + p1 * sun[1] + p2 * sun[2], mu = Math.max(z, 0.02);
        // Lommel-Seeliger (how the Moon's dust scatters light: a full Moon is flat), a sharp terminator, a little earthshine on the dark side
        let lit = mu0 > 0 ? Math.min(1.15, Math.pow((2 * mu0) / (mu0 + mu), 0.55)) * smooth(0, 0.045, mu0) : 0;
        const alpha = Math.max(0, Math.min(1, (1 - rr) * half));
        px[o] = Math.min(255, 255 * (R * lit + dark * R * 0.8 * (1 - lit))); px[o + 1] = Math.min(255, 255 * (Gc * lit + dark * Gc * 0.92 * (1 - lit))); px[o + 2] = Math.min(255, 255 * (B * lit + dark * B * 1.1 * (1 - lit)));
        px[o + 3] = 255 * alpha;
      }
    }
    g.putImageData(img, 0, 0);
    return G;
  }

  /* ---------- small moon icon for the calendar ---------- */
  function icon(ph, size) {
    const a = ((ph % 360) + 360) % 360, r = 14, waxing = a < 180, crescent = a < 90 || a > 270, rx = (r * Math.abs(Math.cos(a * RAD))).toFixed(2);
    let lit = "";
    if (a > 2 && a < 358) lit = "M0 " + -r + "A" + r + " " + r + " 0 0 " + (waxing ? 1 : 0) + " 0 " + r + "A" + rx + " " + r + " 0 0 " + (waxing ? (crescent ? 0 : 1) : (crescent ? 1 : 0)) + " 0 " + -r + "Z";
    if (a > 178 && a < 182) lit = "M0 -14A14 14 0 1 1 0 14A14 14 0 1 1 0 -14Z";
    return '<svg class="mi" viewBox="-16 -16 32 32" width="' + size + '" height="' + size + '" aria-hidden="true"' + (st.south ? ' style="transform:rotate(180deg)"' : "") + '><circle r="14.5" fill="#242f3a" stroke="#000" stroke-width="1.2"/>' + (lit ? '<path d="' + lit + '" fill="#f5f0dc"/>' : "") + '<circle r="14.5" fill="none" stroke="#000" stroke-width="1.2"/></svg>';
  }

  /* ---------- facts ---------- */
  const kv = $("moon-kv"), nextEl = $("moon-next");
  const row = (a, b) => "<dt>" + esc(a) + "</dt><dd>" + b + "</dd>";
  function localDay(ms) { const p = S.partsIn(tzOf(), ms); return { y: p.y, m: p.m, d: p.d }; }
  function facts(G, ms) {
    const tz = tzOf(), place = S.place.get(), obs = observer();
    $("phase-name").textContent = phaseName(G.ph);
    $("phase-sub").textContent = S.fmtStamp(ms, tz);
    const born = lastNew(ms), age = born == null ? "" : S.span(ms - born);
    const time = A.MakeTime(new Date(ms)), v = A.GeoVector(A.Body.Moon, time, false), q = A.EquatorFromVector(v), cons = A.Constellation(q.ra, q.dec).name;
    const rows = [row("Lit", "<b>" + Math.round(G.k * 100) + "%</b>"), row("Age", esc(age)), row("Distance", "<b>" + Math.round(G.km).toLocaleString("en-US") + " km</b> · " + Math.round(G.km * S.MI).toLocaleString("en-US") + " mi"), row("Constellation", esc(cons))];
    if (obs) {
      const d = localDay(ms), start = new Date(S.dayStart(tz, d.y, d.m, d.d));
      const rise = safe(() => A.SearchRiseSet(A.Body.Moon, obs, +1, start, 1)), set = safe(() => A.SearchRiseSet(A.Body.Moon, obs, -1, start, 1));
      const hi = safe(() => A.SearchHourAngle(A.Body.Moon, obs, 0, start, +1));
      const eq = A.Equator(A.Body.Moon, new Date(ms), obs, true, true), hor = A.Horizon(new Date(ms), obs, eq.ra, eq.dec, "normal");
      rows.push(row("Now", hor.altitude > 0 ? Math.round(hor.altitude) + "° up, " + esc(S.compass(hor.azimuth)) : "Below the horizon"));
      rows.push(row("Moonrise", rise ? S.fmtTime(rise.date.getTime(), tz) : "None today"), row("Moonset", set ? S.fmtTime(set.date.getTime(), tz) : "None today"));
      if (hi && hi.time.date.getTime() < start.getTime() + DAY) rows.push(row("Highest", S.fmtTime(hi.time.date.getTime(), tz) + " · " + Math.round(hi.hor.altitude) + "°"));
    }
    kv.innerHTML = rows.join("");
    const nq = quarters(ms, 4);
    nextEl.innerHTML = nq.map((e) => row(QNAMES[e.q], esc(S.fmtStamp(e.ms, tz)) + '<span class="in"> · in ' + esc(S.span(e.ms - ms)) + "</span>")).join("");
  }

  /* ---------- the week of moonrise and moonset ---------- */
  const weekEl = $("week-body"), placeEl = $("place-line");
  function week(ms) {
    const tz = tzOf(), obs = observer(), place = S.place.get();
    placeEl.querySelector(".src").textContent = place ? (place.src === "tz" ? place.name + " (time zone)" : place.name) : "No place";
    if (!obs) { weekEl.innerHTML = '<tr><td colspan="4">Search a place</td></tr>'; return; }
    const d0 = localDay(ms), rows = [];
    for (let i = 0; i < 7; i++) {
      const d = new Date(Date.UTC(d0.y, d0.m, d0.d + i)), y = d.getUTCFullYear(), m = d.getUTCMonth(), dd = d.getUTCDate();
      const start = new Date(S.dayStart(tz, y, m, dd)), noon = S.dayNoon(tz, y, m, dd);
      const rise = safe(() => A.SearchRiseSet(A.Body.Moon, obs, +1, start, 1)), set = safe(() => A.SearchRiseSet(A.Body.Moon, obs, -1, start, 1));
      const ph = A.MoonPhase(new Date(noon)), k = A.Illumination(A.Body.Moon, new Date(noon)).phase_fraction;
      rows.push("<tr><td>" + esc(new Date(Date.UTC(y, m, dd, 12)).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" })) + "</td><td>" + (rise ? esc(S.fmtTime(rise.date.getTime(), tz)) : "—") + "</td><td>" + (set ? esc(S.fmtTime(set.date.getTime(), tz)) : "—") + '</td><td><span class="lit">' + icon(ph, 18) + Math.round(k * 100) + "%</span></td></tr>");
    }
    weekEl.innerHTML = rows.join("");
  }

  /* ---------- the calendar ---------- */
  const grid = $("cal-grid"), calTitle = $("cal-title");
  function firstDay() { try { const l = new Intl.Locale(navigator.language), w = l.weekInfo || (l.getWeekInfo && l.getWeekInfo()); if (w && w.firstDay) return w.firstDay % 7; } catch (e) { /* fall through */ } return /^en-(US|CA)|^en$/.test(navigator.language || "en-US") ? 0 : 1; }
  const FIRST = firstDay();
  const keyOf = (y, m, d) => y + "-" + S.pad(m + 1) + "-" + S.pad(d);
  function calendar() {
    const tz = tzOf(), c = st.cal, days = new Date(Date.UTC(c.y, c.m + 1, 0)).getUTCDate(), dow = new Date(Date.UTC(c.y, c.m, 1)).getUTCDay(), lead = (dow - FIRST + 7) % 7;
    calTitle.textContent = new Date(Date.UTC(c.y, c.m, 1)).toLocaleDateString([], { month: "long", year: "numeric", timeZone: "UTC" });
    // the quarters that fall in this month (local days)
    const ev = {}, t0 = S.dayStart(tz, c.y, c.m, 1) - 2 * DAY, t1 = S.dayStart(tz, c.y, c.m, days) + 2 * DAY;
    for (let q = A.SearchMoonQuarter(new Date(t0)); q.time.date.getTime() < t1; q = A.NextMoonQuarter(q)) { const ms = q.time.date.getTime(); ev[S.ymdKey(tz, ms)] = { q: q.quarter, ms }; }
    let html = "";
    for (let i = 0; i < 7; i++) html += '<div class="wd" role="columnheader">' + esc(new Date(Date.UTC(2023, 0, 1 + ((FIRST + i) % 7), 12)).toLocaleDateString([], { weekday: "short", timeZone: "UTC" })) + "</div>";
    for (let i = 0; i < lead; i++) html += '<div class="blank"></div>';
    for (let d = 1; d <= days; d++) {
      const key = keyOf(c.y, c.m, d), noon = S.dayNoon(tz, c.y, c.m, d), ph = A.MoonPhase(new Date(noon)), k = A.Illumination(A.Body.Moon, new Date(noon)).phase_fraction, e = ev[key];
      const label = new Date(Date.UTC(c.y, c.m, d, 12)).toLocaleDateString([], { weekday: "long", month: "long", day: "numeric", timeZone: "UTC" }) + ": " + phaseName(ph) + ", " + Math.round(k * 100) + "% lit" + (e ? "; " + QNAMES[e.q] + " at " + S.fmtTime(e.ms, tz) : "");
      html += '<button type="button" class="day' + (e ? " ev ev" + e.q : "") + '" data-d="' + key + '" title="' + esc(label) + '" aria-label="' + esc(label) + '"><span class="n">' + d + "</span>" + icon(ph, 30) + '<span class="p">' + Math.round(k * 100) + "%</span>" + (e ? '<span class="tag">' + TAGS[e.q] + "</span>" : "") + "</button>";
    }
    grid.innerHTML = html; markCalendar();
  }
  function markCalendar() {
    const tz = tzOf(), sel = S.ymdKey(tz, st.t), today = S.ymdKey(tz, Date.now());
    grid.querySelectorAll(".day").forEach((b) => { b.setAttribute("aria-pressed", String(b.dataset.d === sel)); b.classList.toggle("today", b.dataset.d === today); });
  }
  $("cal-tabs").addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.m === "today") { const p = localDay(Date.now()); st.cal = { y: p.y, m: p.m }; } else { const d = new Date(Date.UTC(st.cal.y, st.cal.m + Number(b.dataset.m), 1)); st.cal = { y: d.getUTCFullYear(), m: d.getUTCMonth() }; }
    calendar();
  });
  grid.addEventListener("click", (e) => {
    const b = e.target.closest(".day"); if (!b) return;
    const [y, m, d] = b.dataset.d.split("-").map(Number), tz = tzOf();
    if (b.dataset.d === S.ymdKey(tz, Date.now())) { st.live = true; st.t = Date.now(); } else { st.live = false; st.t = S.dayNoon(tz, y, m - 1, d); }
    render(); const f = $("moon-frame").getBoundingClientRect(); if (f.top < 0 || f.bottom > window.innerHeight) $("moon-frame").scrollIntoView({ behavior: "smooth", block: "center" });
  });

  /* ---------- where on Earth the Moon is up ---------- */
  const ec = $("earth-canvas"), eg = ec.getContext("2d", { willReadFrequently: true }), EW = 720, EH = 360;
  let land = null;
  fetch("/data/static/land-110m.json").then((r) => r.json()).then((j) => {
    const u = j.unit || 0.1;
    land = j.paths.map((d) => {
      const a = []; let x = d[0], y = d[1]; a.push([x * u, y * u]); for (let i = 2; i < d.length; i += 2) { x += d[i]; y += d[i + 1]; a.push([x * u, y * u]); }
      // a coast that runs from one side of the map to the other (Antarctica) is closed over the pole
      const f = a[0], l = a[a.length - 1];
      if (Math.abs(f[0] - l[0]) > 300) { const pole = (f[1] + l[1]) / 2 < 0 ? -90 : 90; a.push([l[0], pole], [f[0], pole]); }
      return a;
    });
    earth(st.t);
  }).catch(() => { /* no coastlines */ });
  function subPoint(body, date) {
    const t = A.MakeTime(date), v = A.GeoVector(body, t, true), q = A.EquatorFromVector(A.RotateVector(A.Rotation_EQJ_EQD(t), v));
    let lon = q.ra * 15 - A.SiderealTime(t) * 15; lon = ((lon + 540) % 360) - 180;
    return { lon, lat: q.dec };
  }
  const X = (lon) => ((lon + 180) / 360) * EW, Y = (lat) => ((90 - lat) / 180) * EH;
  function earth(ms) {
    const d = new Date(ms), mo = subPoint(A.Body.Moon, d), su = subPoint(A.Body.Sun, d);
    // the ground
    eg.setTransform(1, 0, 0, 1, 0, 0); eg.fillStyle = "#b4dbf5"; eg.fillRect(0, 0, EW, EH);
    if (land) { eg.fillStyle = "#eaf6ff"; eg.strokeStyle = "#16313f"; eg.lineWidth = 0.8; for (const p of land) { eg.beginPath(); p.forEach((c, i) => (i ? eg.lineTo(X(c[0]), Y(c[1])) : eg.moveTo(X(c[0]), Y(c[1])))); eg.closePath(); eg.fill(); eg.stroke(); } }
    // night and moonlight, pixel by pixel
    const im = eg.getImageData(0, 0, EW, EH), px = im.data;
    const sd = Math.sin(su.lat * RAD), cd = Math.cos(su.lat * RAD), md = Math.sin(mo.lat * RAD), mc = Math.cos(mo.lat * RAD);
    const cs = new Float32Array(EW), cm = new Float32Array(EW);
    for (let i = 0; i < EW; i++) { const lon = ((i + 0.5) / EW) * 360 - 180; cs[i] = Math.cos((lon - su.lon) * RAD); cm[i] = Math.cos((lon - mo.lon) * RAD); }
    for (let j = 0; j < EH; j++) {
      const lat = 90 - ((j + 0.5) / EH) * 180, sl = Math.sin(lat * RAD), cl = Math.cos(lat * RAD);
      for (let i = 0; i < EW; i++) {
        const o = (j * EW + i) * 4, sun = sl * sd + cl * cd * cs[i], moon = sl * md + cl * mc * cm[i];
        let r = px[o], gg = px[o + 1], b = px[o + 2];
        if (sun < 0) { const f = Math.min(1, -sun * 12) * 0.5; r += (11 - r) * f; gg += (29 - gg) * f; b += (58 - b) * f; }
        if (moon > 0) { const f = 0.34 * Math.min(1, moon * 3 + 0.3); r += (255 - r) * f; gg += (240 - gg) * f; b += (170 - b) * f; }
        px[o] = r; px[o + 1] = gg; px[o + 2] = b;
      }
    }
    eg.putImageData(im, 0, 0);
    // the edge of the Moon's sky: the circle 90 degrees from the sub-lunar point
    eg.strokeStyle = "#000"; eg.lineWidth = 1.4; eg.beginPath();
    let prev = null; const φ = mo.lat * RAD;
    for (let b = 0; b <= 360; b += 3) {
      const br = b * RAD, la = Math.asin(Math.cos(φ) * Math.cos(br)), lo = mo.lon + Math.atan2(Math.sin(br) * Math.cos(φ), -Math.sin(φ) * Math.sin(la)) * DEG;
      const lw = ((lo + 540) % 360) - 180, x = X(lw), y = Y(la * DEG);
      if (prev === null || Math.abs(x - prev) > EW / 2) eg.moveTo(x, y); else eg.lineTo(x, y);
      prev = x;
    }
    eg.stroke();
    // the Sun, the Moon and the place
    const dot2 = (lo, la, fill, r) => { eg.beginPath(); eg.arc(X(lo), Y(la), r, 0, 6.2832); eg.fillStyle = fill; eg.fill(); eg.lineWidth = 2; eg.strokeStyle = "#000"; eg.stroke(); };
    dot2(su.lon, su.lat, "#ffd43b", 7); dot2(mo.lon, mo.lat, "#ffffff", 7);
    const p = S.place.get(); if (p) { eg.fillStyle = "#2fb457"; eg.strokeStyle = "#000"; eg.lineWidth = 2; eg.beginPath(); eg.rect(X(p.lon) - 5, Y(p.lat) - 5, 10, 10); eg.fill(); eg.stroke(); }
    const dm = (v, a, b) => Math.abs(v).toFixed(0) + "°" + (v >= 0 ? a : b);
    $("earth-read").innerHTML = "Moon over <b>" + dm(mo.lat, "N", "S") + " " + dm(mo.lon, "E", "W") + "</b> · Sun over <b>" + dm(su.lat, "N", "S") + " " + dm(su.lon, "E", "W") + "</b>";
  }
  ec.addEventListener("click", (e) => {
    const r = ec.getBoundingClientRect(), lon = ((e.clientX - r.left) / r.width) * 360 - 180, lat = 90 - ((e.clientY - r.top) / r.height) * 180;
    S.place.fromCoords(lat, lon, null, "map");
  });

  /* ---------- controls ---------- */
  const tabs = $("moon-tabs");
  tabs.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    if (b.dataset.a === "prev" || b.dataset.a === "next") { st.t += (b.dataset.a === "next" ? 1 : -1) * DAY; st.live = false; }
    else if (b.dataset.a === "now") { st.live = true; st.t = Date.now(); }
    else if (b.dataset.h) { st.south = b.dataset.h === "s"; st.hemSet = true; S.store.set("sky.hem", b.dataset.h); }
    render();
  });
  document.querySelectorAll("[data-a=locate]").forEach((b) => b.addEventListener("click", () => S.place.locate(false)));

  /* ---------- the loop ---------- */
  let calKey = "";
  function render() {
    const place = S.place.get();
    if (!st.hemSet && place) st.south = place.lat < 0;
    const G = paintMoon(st.t);
    facts(G, st.t); week(st.t); earth(st.t);
    tabs.querySelectorAll("[data-h]").forEach((b) => b.setAttribute("aria-pressed", String((b.dataset.h === "s") === st.south)));
    tabs.querySelector("[data-a=now]").setAttribute("aria-pressed", String(st.live));
    if (!st.cal) { const p = localDay(st.t); st.cal = { y: p.y, m: p.m }; }   // afterwards the month stays where the visitor put it
    const key = st.cal.y + "-" + st.cal.m + "|" + tzOf();
    if (key !== calKey) { calKey = key; calendar(); } else markCalendar();
    // a day picked in another month brings its month along
    if (!st.live) { const sel = S.ymdKey(tzOf(), st.t), want = st.cal.y + "-" + S.pad(st.cal.m + 1); if (sel.slice(0, 7) !== want && !grid.querySelector('[data-d="' + sel + '"]')) { const q = localDay(st.t); st.cal = { y: q.y, m: q.m }; calKey = st.cal.y + "-" + st.cal.m + "|" + tzOf(); calendar(); } }
  }
  S.place.onChange(() => { calKey = ""; render(); });
  setInterval(() => { if (st.live && !document.hidden) { st.t = Date.now(); render(); } }, 30000);
  render();
  window.EarthdarMoon = { st, geometry, phaseName, quarters, lastNew };   // for the test runs
})();
