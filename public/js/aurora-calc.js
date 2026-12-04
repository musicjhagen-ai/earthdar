/* Earthdar aurora maths: ONE file for the browser (public/js/aurora-city.js, the hub) and for Node (src/aurora-lib.js: the page builder, the data job
   pipeline/aurora/build-aurora.mjs, the push sender and the tests). Sets window.AuroraCalc (globalThis in Node). No I/O, nothing random.

   Geomagnetic latitude: a dipole with the IGRF 2025 axis (pole 80.8 N, 72.6 W) whose center is shifted 0.093 Earth radii (590 km) toward 22 N, 140 E, the
   "eccentric dipole" of the IGRF. That shift is what moves Europe and Iceland about 3 degrees equatorward of a centered dipole, where the real (corrected)
   geomagnetic latitudes lie (Tromso 66, Reykjavik 65, London 50). In the southern hemisphere the corrected latitudes sit between the two models, so the south
   uses their mean. The Kp that is needed to see the aurora low on the horizon: the view line sits 3 degrees equatorward of the oval's edge, 66.5 - 2.05 * Kp
   (the push alerts use the same rule). It is an estimate: the real answer can be off by one Kp step.

   Time: the sun's altitude from the NOAA low-precision solar position (about 0.01 degree), "dark" = the Sun more than 12 degrees below the horizon (the end
   of nautical twilight: dark enough to see an aurora of any strength; faint ones want 18). The Moon: its lit fraction from the mean synodic month (+-2 %).

   The state (aurora/state.json, written hourly by the GitHub Action):
     { v, updated, kp: { t0 (ISO), step (hours), v: [Kp...], s: "oeepp..." (observed, estimated, predicted) },
       cloud: { t0, step, n }, ovation: { obs, fc, north, south }, places: { <slug>: { o: OVATION % now, c: [cloud % per GFS frame] } } } */
(function (root) {
  "use strict";
  const RAD = Math.PI / 180, HOUR = 36e5, DAY = 864e5;
  const clamp = (x, lo, hi) => (x < lo ? lo : x > hi ? hi : x);
  const POLE = { N: [80.8, -72.6], S: [-80.8, 107.4] };
  const DARK = -12;
  const LABELS = ["Very low", "Low", "Fair", "Good", "High"];
  const DIRS = ["north", "north-northeast", "northeast", "east-northeast", "east", "east-southeast", "southeast", "south-southeast", "south", "south-southwest", "southwest", "west-southwest", "west", "west-northwest", "northwest", "north-northwest"];
  const DIRS_SHORT = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];

  const AXIS = (() => { const f = 80.8 * RAD, l = -72.6 * RAD; return [Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f)]; })();
  const OFFSET = (() => { const f = 22 * RAD, l = 140 * RAD, k = 0.0927; return [k * Math.cos(f) * Math.cos(l), k * Math.cos(f) * Math.sin(l), k * Math.sin(f)]; })();
  /** geomagnetic latitude, degrees (south is negative): the eccentric dipole in the north, the mean of it and the centered dipole in the south */
  function geomagLat(lat, lon) {
    const f = lat * RAD, l = lon * RAD, r = [Math.cos(f) * Math.cos(l), Math.cos(f) * Math.sin(l), Math.sin(f)];
    const centered = Math.asin(clamp(r[0] * AXIS[0] + r[1] * AXIS[1] + r[2] * AXIS[2], -1, 1)) / RAD;
    const q = [r[0] - OFFSET[0], r[1] - OFFSET[1], r[2] - OFFSET[2]], n = Math.hypot(q[0], q[1], q[2]);
    const ecc = Math.asin(clamp((q[0] * AXIS[0] + q[1] * AXIS[1] + q[2] * AXIS[2]) / n, -1, 1)) / RAD;
    return lat >= 0 ? ecc : (ecc + centered) / 2;
  }
  /** the latitude (geomagnetic) from which the aurora can be seen low on the horizon at this Kp (same rule as the push alerts) */
  const reach = (kp) => 66.5 - 2.05 * kp - 3;
  /** the Kp needed at this place: an integer, negative inside the oval's quiet-time reach (kpShown clamps to 0), above 9 = beyond the scale */
  const kpNeedRaw = (lat, lon) => Math.ceil((63.5 - Math.abs(geomagLat(lat, lon))) / 2.05 - 1e-9);
  const kpNeeded = (lat, lon) => Math.max(0, kpNeedRaw(lat, lon));
  const kpInt = (kp) => Math.round(kp);                 // NOAA: 4.67 is Kp 5-, which counts as 5
  const gScale = (kp) => clamp(kpInt(kp) - 4, 0, 5);    // Kp 5 = G1 ... Kp 9 = G5
  const kpText = (n) => (n > 9 ? "9+" : String(n));
  /** NOAA's count of days with a storm this strong in an 11-year solar cycle (swpc.noaa.gov/noaa-scales-explanation), by Kp */
  const DAYS_PER_CYCLE = { 5: 900, 6: 360, 7: 130, 8: 60, 9: 4 };

  /** the direction of the geomagnetic pole from a place (the aurora arcs are centered on it), degrees clockwise from true north */
  function bearingToPole(lat, lon) {
    const pole = lat >= 0 ? POLE.N : POLE.S, f1 = lat * RAD, f2 = pole[0] * RAD, dl = (pole[1] - lon) * RAD;
    const y = Math.sin(dl) * Math.cos(f2), x = Math.cos(f1) * Math.sin(f2) - Math.sin(f1) * Math.cos(f2) * Math.cos(dl);
    return (Math.atan2(y, x) / RAD + 360) % 360;
  }
  const dir16 = (deg) => DIRS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
  const dirShort = (deg) => DIRS_SHORT[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];

  /* ---------------- the Sun and the Moon ---------------- */
  function sunAlt(ms, lat, lon) {
    const jd = ms / DAY + 2440587.5, T = (jd - 2451545) / 36525;
    const L0 = 280.46646 + T * (36000.76983 + 0.0003032 * T), M = (357.52911 + T * (35999.05029 - 0.0001537 * T)) * RAD;
    const C = (1.914602 - T * (0.004817 + 0.000014 * T)) * Math.sin(M) + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
    const om = (125.04 - 1934.136 * T) * RAD, lam = (L0 + C - 0.00569 - 0.00478 * Math.sin(om)) * RAD;
    const eps = (23.439291 - 0.013004 * T + 0.00256 * Math.cos(om)) * RAD;
    const dec = Math.asin(Math.sin(eps) * Math.sin(lam)), ra = Math.atan2(Math.cos(eps) * Math.sin(lam), Math.cos(lam));
    const gmst = (280.46061837 + 360.98564736629 * (jd - 2451545) + 0.000387933 * T * T) * RAD, H = gmst + lon * RAD - ra;
    return Math.asin(clamp(Math.sin(lat * RAD) * Math.sin(dec) + Math.cos(lat * RAD) * Math.cos(dec) * Math.cos(H), -1, 1)) / RAD;
  }
  /** the stretches between from and to (ms) when the Sun is below `limit` degrees: [[start, end], ...]; a stretch that is cut by the window keeps the window's edge */
  function darkSpans(lat, lon, from, to, limit) {
    const lim = limit == null ? DARK : limit, step = 10 * 6e4, spans = [];
    let prevT = from, prevA = sunAlt(from, lat, lon), open = prevA < lim ? from : null;
    for (let t = from + step; t <= to + step; t += step) {
      const tt = Math.min(t, to), a = sunAlt(tt, lat, lon);
      if ((prevA < lim) !== (a < lim)) {
        const x = prevT + ((lim - prevA) / (a - prevA)) * (tt - prevT);
        if (a < lim) open = x; else { spans.push([open, x]); open = null; }
      }
      prevT = tt; prevA = a;
      if (tt >= to) break;
    }
    if (open != null) spans.push([open, to]);
    return spans;
  }
  /** the dark stretch that matters now: the one that is on, or the next one. { a, b, mode: "dark" | "none" (no darkness in the next 40 h) | "all" (dark all the time) } */
  function tonight(lat, lon, now) {
    const from = now - 16 * HOUR, to = now + 40 * HOUR, spans = darkSpans(lat, lon, from, to);
    const hit = spans.find((s) => s[1] > now);
    if (!hit) return { a: null, b: null, mode: "none" };
    if (hit[0] <= from + 1 && hit[1] >= to - 1) return { a: now, b: now + 12 * HOUR, mode: "all" };
    return { a: hit[0], b: hit[1], mode: "dark" };
  }
  /** the share of the Moon that is lit, 0..1 (mean synodic month; new moon 2000-01-06 18:14 UTC) */
  const moonIllum = (ms) => { const age = ((((ms - 947182440000) / DAY) % 29.530588853) + 29.530588853) % 29.530588853; return (1 - Math.cos((2 * Math.PI * age) / 29.530588853)) / 2; };

  /* ---------------- the state (aurora/state.json) ---------------- */
  function kpRows(state) {
    const k = state && state.kp; if (!k || !k.v) return [];
    const t0 = Date.parse(k.t0);
    return k.v.map((v, i) => ({ t: t0 + i * k.step * HOUR, kp: v, src: (k.s || "")[i] || "p" }));
  }
  function cloudAt(state, slug, ms) {
    const c = state && state.cloud, p = state && state.places && state.places[slug];
    if (!c || !p || !p.c) return null;
    const i = Math.round((ms - Date.parse(c.t0)) / (c.step * HOUR)), v = p.c[i];
    return i >= 0 && i < p.c.length && v != null ? v : null;
  }

  /** the cloud cover over one 3-hour block: the mean of the forecast at its start and at its end (the GFS values are for single moments) */
  function cloudBlock(state, slug, t) {
    const a = cloudAt(state, slug, t), b = cloudAt(state, slug, t + 3 * HOUR);
    return a == null ? b : b == null ? a : Math.round((a + b) / 2);
  }

  /** What tonight looks like at one place.
      place { slug, lat, lon }, state (see top), now (ms).
      Returns { need (shown, 0..10), g, mag, bearing, mode: "dark" | "none" | "all", a, b (the dark stretch), kpPeak, cloud (average % over it), idx 0..4, label,
                look: { mode: "pole" | "overhead" | "equator", bearing, dir }, best: [start, end] | null, slots: [{ t, kp, cloud, dark, ok }], moon, now: OVATION % } */
  function outlook(place, state, now) {
    const { lat, lon, slug } = place, mag = geomagLat(lat, lon), raw = kpNeedRaw(lat, lon), need = Math.max(0, raw);
    const tn = tonight(lat, lon, now), rows = kpRows(state);
    const out = { need, g: gScale(need), mag, bearing: bearingToPole(lat, lon), mode: tn.mode, a: tn.a, b: tn.b, kpPeak: null, cloud: null, idx: 0, label: "None", best: null, slots: [], moon: moonIllum(now), now: null };
    out.look = lookAt(mag, lat, lon, null);
    const p = state && state.places && state.places[slug];
    if (p && p.o != null) out.now = p.o;
    // the next 24 hours in the 3-hour blocks of the Kp forecast
    for (const r of rows) {
      if (r.t + 3 * HOUR <= now || r.t > now + 24 * HOUR) continue;
      const mid = r.t + 1.5 * HOUR, cl = cloudBlock(state, slug, r.t), dark = sunAlt(mid, lat, lon) < DARK;
      out.slots.push({ t: r.t, kp: r.kp, cloud: cl, dark, ok: dark && kpInt(r.kp) - raw >= -1 && (cl == null || cl < 80) });
    }
    if (tn.mode === "none") return out;
    const w0 = Math.max(tn.a, now), mine = rows.filter((r) => r.t < tn.b && r.t + 3 * HOUR > w0);
    if (mine.length) out.kpPeak = Math.max.apply(null, mine.map((r) => r.kp));
    const cl = []; for (let t = Math.ceil((w0 - 1.5 * HOUR) / (3 * HOUR)) * 3 * HOUR; t < tn.b + 1.5 * HOUR; t += 3 * HOUR) { const v = cloudAt(state, slug, t); if (v != null) cl.push(v); }
    if (cl.length) out.cloud = Math.round(cl.reduce((s, x) => s + x, 0) / cl.length);
    if (out.kpPeak == null) { out.label = "Unknown"; return out; }
    let idx = clamp(kpInt(out.kpPeak) - raw + 2, 0, 4);
    if (out.cloud != null) idx = Math.max(0, idx - (out.cloud >= 80 ? 2 : out.cloud >= 60 ? 1 : 0));
    out.idx = idx; out.label = LABELS[idx];
    out.look = lookAt(mag, lat, lon, out.kpPeak);
    let bestScore = -99;
    for (const s of out.slots) {
      if (!s.ok || s.t + 3 * HOUR <= w0 || s.t >= tn.b) continue;
      const sc = kpInt(s.kp) - raw - (s.cloud == null ? 0 : s.cloud / 100);
      if (sc > bestScore) { bestScore = sc; out.best = [s.t, s.t + 3 * HOUR]; }
    }
    return out;
  }
  /** where to look: toward the pole, overhead (inside the oval), or toward the equator (poleward of the oval) at this Kp (null = the quiet oval) */
  function lookAt(mag, lat, lon, kp) {
    const m = Math.abs(mag), edge = 66.5 - 2.05 * (kp == null ? 1 : kp), b = bearingToPole(lat, lon);
    if (m > edge + 6) { const o = (b + 180) % 360; return { mode: "equator", bearing: o, dir: dir16(o) }; }
    if (m >= edge) return { mode: "overhead", bearing: b, dir: dir16(b) };
    return { mode: "pole", bearing: b, dir: dir16(b) };
  }

  const api = { geomagLat, reach, kpNeedRaw, kpNeeded, kpInt, gScale, kpText, DAYS_PER_CYCLE, bearingToPole, dir16, dirShort, sunAlt, darkSpans, tonight, moonIllum, kpRows, cloudAt, outlook, lookAt, LABELS, DARK, HOUR, DAY };
  root.AuroraCalc = api;
})(typeof window !== "undefined" ? window : globalThis);
