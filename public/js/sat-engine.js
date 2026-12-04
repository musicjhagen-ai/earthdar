/* Satellite pass engine: when a satellite can be SEEN from a place. Used by /satellite-passes, its city pages and /starlink-train (public/js/sat-view.js), and by
   tools/sat-engine.test.mjs (Node). It needs satellite.js (MIT, https://github.com/shashwatak/satellite-js): the page loads it before this file; in Node call
   SatEngine.use(require("satellite.js")).
   A pass counts as VISIBLE while three things hold: the satellite is above the minimum elevation (10 degrees), the Sun lights it (cylindrical Earth shadow), and the
   observer is in darkness (the Sun is lower than 6 degrees below the horizon when the pass begins; see DEFAULTS). Positions: SGP4 on CelesTrak mean elements (OMM / GP data).
   The Sun: Meeus ch. 25 (0.01 degree). Brightness: a standard-magnitude model fitted to Heavens-Above (see magnitude()); it is an ESTIMATE, because it cannot know how the
   satellite is turned: an ISS, Tiangong or Hubble figure is good to about 0.2 magnitudes, a Starlink figure can be a magnitude or two off.
   Orbit data (the JSON that pipeline/sats/build-orbits.mjs writes):
     { v: 1, made: ISO, fixed: [{ id, kind, name, std, row }], launches: [{ id, date, site, rows: [[id, name, ...row]] }] }
   where row = [epochISO, meanMotion, ecc, inc, raan, argp, meanAnomaly, bstar, ndot, nddot].
   Three kinds of result, all { kind, name, start, max, end, mag, dur, t, ... } with start/max/end = { t (ms), az, el (degrees) }:
     predict()        one satellite (ISS, Tiangong, Hubble): track = [[az, el], ...]
     predictTrain()   a Starlink launch still packed together: at least 4 of its satellites visible at once in a chain (count, spread, dots)
     predictString()  a Starlink launch already spread round its orbit: the satellites that cross one after another (count, tracks) */
(function (root, factory) {
  if (typeof module === "object" && module.exports) module.exports = factory();
  else root.SatEngine = factory();
})(typeof self !== "undefined" ? self : this, function () {
  "use strict";
  let S = typeof satellite !== "undefined" ? satellite : null;
  const RAD = Math.PI / 180, DEG = 180 / Math.PI, AUKM = 149597870.7, RE = 6378.137;
  const CFG = { shadowKm: RE };   // radius of the cylindrical Earth shadow (km); the Earth's plain equatorial radius matched Heavens-Above to 2 seconds
  const DAY = 86400000;
  const jdOf = (ms) => ms / DAY + 2440587.5;

  // ---------- defaults ----------
  const DEFAULTS = {
    minEl: 10,            // degrees: a pass is visible only above this elevation
    darkSun: -6,          // degrees: the observer is in darkness when the Sun is lower than this when the pass begins (Heavens-Above does the same),
    darkKeep: 2,          //   and the pass goes on while the Sun is lower than darkSun + darkKeep (the Sun climbs a degree in four minutes, a pass is over by then)
    darkTol: 0.15,        //   tolerance at the start (a Sun at -5.9 degrees is not a different sky from -6.0)
    coarse: 30000,        // ms between the first checks for a pass
    fine: 1000,           // ms between the checks inside a pass window (a train or a string: fineTrain)
    fineTrain: 2000,
    trackStep: 8000,      // ms between the points of the drawn path
    minTrain: 4,          // a Starlink launch is a train when this many of its satellites are visible together in a chain,
    link: 12,             //   each within this many degrees of the next on the sky; and in space (tight()) within gap degrees of orbit of the next
    gap: 3,
    starMag: 4.5,         // a single Starlink is worth listing when it gets this bright (naked eye under a decent sky)
    stringGap: 8 * 60000, // satellites of one launch that cross within this many ms of each other form one string (but a string spans at most stringSpan)
    stringSpan: 12 * 60000,
    stringAlt: 450,       // km: a Starlink launch with its satellites higher than this is too faint to list
  };

  // ---------- small helpers ----------
  const WIND = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  /** compass name of an azimuth in degrees (16 winds) */
  const compass = (az) => WIND[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];
  const r1 = (x) => Math.round(x * 10) / 10;

  function use(lib) { S = lib; }

  /** a place: degrees and meters; the cached sines and the Earth-fixed position make every look-angle cheap */
  function observer(lat, lon, altM) {
    const la = lat * RAD, lo = lon * RAD, h = (altM || 0) / 1000;
    const e2 = 0.00669437999014, a = 6378.137, N = a / Math.sqrt(1 - e2 * Math.sin(la) * Math.sin(la));
    const x = (N + h) * Math.cos(la) * Math.cos(lo), y = (N + h) * Math.cos(la) * Math.sin(lo), z = (N * (1 - e2) + h) * Math.sin(la);
    return { lat, lon, alt: altM || 0, x, y, z, sinLat: Math.sin(la), cosLat: Math.cos(la), sinLon: Math.sin(lo), cosLon: Math.cos(lo) };
  }
  const NOWHERE = observer(0, 0, 0);   // sky() wants a place; for the moment alone any will do

  /** the Sun's direction (unit vector, equator and equinox of date): Meeus, Astronomical Algorithms ch. 25, good to 0.01 degree
      (satellite.js sunPos is off by up to a degree, which moves the Earth's shadow by about 12 seconds of satellite travel) */
  function sunVec(jd) {
    const T = (jd - 2451545) / 36525, om = (125.04 - 1934.136 * T) * RAD;
    const L0 = 280.46646 + 36000.76983 * T + 0.0003032 * T * T;
    const lam = (L0 + sunC(T) - 0.00569 - 0.00478 * Math.sin(om)) * RAD, eps = (23.439291 - 0.0130042 * T + 0.00256 * Math.cos(om)) * RAD;
    const cl = Math.cos(lam), sl = Math.sin(lam);
    return [cl, sl * Math.cos(eps), sl * Math.sin(eps)];
  }
  function sunC(T) {
    const M = (357.52911 + 35999.05029 * T - 0.0001537 * T * T) * RAD;
    return (1.914602 - 0.004817 * T) * Math.sin(M) + (0.019993 - 0.000101 * T) * Math.sin(2 * M) + 0.000289 * Math.sin(3 * M);
  }

  /** the sky at one moment: Greenwich sidereal time, the Sun's direction (inertial frame) and its height above the observer's horizon */
  function sky(ms, obs) {
    obs = obs || NOWHERE;
    const jd = jdOf(ms), gmst = S.gstime(jd), sv = sunVec(jd);
    const sx = sv[0], sy = sv[1], sz = sv[2], c = Math.cos(gmst), s = Math.sin(gmst);
    const ex = sx * c + sy * s, ey = -sx * s + sy * c;   // the Sun's direction in the Earth-fixed frame
    const sunAlt = Math.asin(ex * obs.cosLat * obs.cosLon + ey * obs.cosLat * obs.sinLon + sz * obs.sinLat) * DEG;
    const ox = obs.x * c - obs.y * s, oy = obs.x * s + obs.y * c;   // the observer in the inertial frame (for the phase angle)
    return { ms, jd, gmst, c, s, sx, sy, sz, sunAlt, ox, oy, oz: obs.z };
  }
  /** the sky states of a stretch of time, every `coarse` ms (null where the observer is in daylight: nothing to see then); built once per place and shared by every satellite */
  function makeGrid(obs, t0, t1, o) {
    o = Object.assign({}, DEFAULTS, o);
    const k = [];
    for (let t = t0; t <= t1; t += o.coarse) { const s = sky(t, obs); k.push(s.sunAlt < o.darkSun + o.darkKeep ? s : null); }
    return { t0, t1, step: o.coarse, k };
  }

  /** sky() through the shared cache of a computation (o.cache: a Map the caller keeps for one place): the fine steps of every satellite land on the same moments */
  function skyAt(t, obs, o) {
    const c = o.cache; if (!c) return sky(t, obs);
    let k = c.get(t); if (!k) { k = sky(t, obs); c.set(t, k); }
    return k;
  }

  /** the satellite's inertial position (km) at a moment, or null when SGP4 fails (a decayed object) */
  function posAt(obj, k) {
    const p = S.sgp4(obj.rec, (k.jd - obj.jd0) * 1440);
    return p && p.position && Number.isFinite(p.position.x) ? p.position : null;
  }

  /** where the satellite is in the sky, whether the Sun lights it, at the moment of the sky state k */
  function look(obj, obs, k) {
    const p = posAt(obj, k); if (!p) return null;
    const x = p.x * k.c + p.y * k.s, y = -p.x * k.s + p.y * k.c, z = p.z;   // Earth-fixed
    const dx = x - obs.x, dy = y - obs.y, dz = z - obs.z;
    const topS = obs.sinLat * obs.cosLon * dx + obs.sinLat * obs.sinLon * dy - obs.cosLat * dz;
    const topE = -obs.sinLon * dx + obs.cosLon * dy;
    const topZ = obs.cosLat * obs.cosLon * dx + obs.cosLat * obs.sinLon * dy + obs.sinLat * dz;
    const range = Math.hypot(dx, dy, dz);
    const el = Math.asin(topZ / range) * DEG, az = (Math.atan2(topE, -topS) * DEG + 360) % 360;
    const along = p.x * k.sx + p.y * k.sy + p.z * k.sz;   // lit by the Sun? (cylindrical shadow of the Earth)
    let lit = true;
    if (along < 0) { const px = p.x - along * k.sx, py = p.y - along * k.sy, pz = p.z - along * k.sz; lit = Math.hypot(px, py, pz) > CFG.shadowKm; }
    return { az, el, range, lit, p };
  }

  /** the brightness estimate in magnitudes: the object's standard magnitude (at 1000 km and a 90 degree phase angle), 5 log10 of the range, and a mild phase term.
      The phase term is NOT the diffuse-sphere law: fitted to the 86 passes of ISS, Tiangong and Hubble that Heavens-Above listed for six places on 4-14 December 2026
      (tools/sat-engine.test.mjs keeps the table), a straight line in cos(phase) with a slope of -0.74 magnitudes reproduces them to 0.09 magnitudes rms, where the
      sphere law is wrong by up to 1.5 magnitudes for a satellite that is mostly flat panels */
  function magnitude(std, range, phase) { return std + 5 * Math.log10(range / 1000) - 0.74 * Math.cos(phase); }
  /** the phase angle (radians): Sun - satellite - observer */
  function phaseOf(l, k) {
    const px = l.p.x, py = l.p.y, pz = l.p.z;
    const ax = k.sx * AUKM - px, ay = k.sy * AUKM - py, az = k.sz * AUKM - pz;   // satellite to Sun
    const bx = k.ox - px, by = k.oy - py, bz = k.oz - pz;                          // satellite to observer
    const d = (ax * bx + ay * by + az * bz) / (Math.hypot(ax, ay, az) * Math.hypot(bx, by, bz));
    return Math.acos(Math.max(-1, Math.min(1, d)));
  }
  const magOf = (obj, l, k) => magnitude(obj.std, l.range, phaseOf(l, k));
  /** a Starlink's standard magnitude: a guess. Satellites just launched are still turned broadside to the Sun and shine near magnitude 3 to 4 at 350 km; within
      two weeks they turn edge-on for less drag and fade (about 6.3). There is no catalog of this: treat the number as a rough guide */
  const starStd = (ageDays) => (ageDays <= 4 ? 5.0 : ageDays >= 14 ? 6.3 : 5.0 + ((ageDays - 4) / 10) * 1.3);

  // ---------- orbit data ----------
  const OMM_KEYS = ["EPOCH", "MEAN_MOTION", "ECCENTRICITY", "INCLINATION", "RA_OF_ASC_NODE", "ARG_OF_PERICENTER", "MEAN_ANOMALY", "BSTAR", "MEAN_MOTION_DOT", "MEAN_MOTION_DDOT"];
  /** mean altitude (km) from the mean motion (revolutions per day) */
  const altOf = (n, ecc) => { const a = Math.cbrt(398600.4418 / Math.pow((n * 2 * Math.PI) / 86400, 2)); return a * (1 + ecc) - RE; };
  /** one satellite from its mean elements; null when SGP4 cannot start (bad elements) */
  function makeObj(id, name, row, extra) {
    const omm = { OBJECT_NAME: name, OBJECT_ID: "", NORAD_CAT_ID: id, EPHEMERIS_TYPE: 0, CLASSIFICATION_TYPE: "U", ELEMENT_SET_NO: 999, REV_AT_EPOCH: 0 };
    OMM_KEYS.forEach((k, i) => { omm[k] = row[i]; });
    let rec; try { rec = S.json2satrec(omm); } catch (e) { return null; }
    if (!rec || rec.error) return null;
    return Object.assign({ id, name, rec, jd0: rec.jdsatepoch + (rec.jdsatepochF || 0), epoch: Date.parse(String(row[0]).replace(/Z?$/, "Z")), alt: altOf(row[1], row[2]), std: 5 }, extra);
  }
  /** the orbit file -> { made, fixed: [obj], batches: [{ id, date, site, sats: [obj], alt, altLo, altHi, inc }] } */
  function load(json) {
    const fixed = [], batches = [];
    for (const f of json.fixed || []) { const o = makeObj(f.id, f.name, f.row, { kind: f.kind, label: f.label || f.name, std: f.std }); if (o) fixed.push(o); }
    for (const L of json.launches || []) {
      const sats = [];
      for (const r of L.rows) { const o = makeObj(r[0], r[1], r.slice(2), { kind: "starlink", label: "Starlink", batch: L.id }); if (o) sats.push(o); }
      if (!sats.length) continue;
      const alts = sats.map((s) => s.alt).sort((a, b) => a - b);
      batches.push({ id: L.id, date: L.date, site: L.site, sats, alt: alts[alts.length >> 1], altLo: alts[0], altHi: alts[alts.length - 1], inc: sats[0].rec.inclo * DEG });
    }
    return { made: json.made, fixed, batches };
  }

  // ---------- passes of one satellite ----------
  /** the visible passes of one satellite from t0 to t1 (ms); o.grid = makeGrid() of the same place and range, to share the sky states */
  function predict(obj, obs, t0, t1, o) {
    o = Object.assign({}, DEFAULTS, o);
    const out = [], grid = o.grid && o.grid.step === o.coarse && o.grid.t0 <= t0 ? o.grid : makeGrid(obs, t0, t1, o);
    // 1. coarse: when is it above the horizon while the observer is in (or near) darkness
    const windows = [];
    let wA = 0, wB = 0, wTop = 0, open = false;
    const i0 = Math.max(0, Math.floor((t0 - grid.t0) / grid.step));
    for (let i = i0; i < grid.k.length; i++) {
      const k = grid.k[i], t = grid.t0 + i * grid.step; if (t > t1) break;
      let up = false, el = 0;
      if (k) { const l = look(obj, obs, k); up = !!l && l.el > -1; if (up) el = l.el; }
      if (up) { if (!open) { open = true; wA = t; wTop = el; } wB = t; if (el > wTop) wTop = el; }
      else if (open) { open = false; windows.push([wA - grid.step, wB + grid.step, wTop]); }
    }
    if (open) windows.push([wA - grid.step, wB + grid.step, wTop]);
    // 2. fine: inside every window, the stretches where it is visible (o.minTop: skip a window whose highest coarse sample is lower than that: a low pass is not worth the work)
    for (const [a, b, top] of windows) {
      if (o.minTop && top < o.minTop) continue;
      let run = null;
      const flush = () => { if (run) { const p = finish(obj, run, o); if (p) out.push(p); run = null; } };
      for (let t = Math.max(a, t0); t <= b; t += o.fine) {
        const k = skyAt(t, obs, o), l = k.sunAlt < o.darkSun + (run ? o.darkKeep : o.darkTol) ? look(obj, obs, k) : null;
        if (l && l.el >= o.minEl && l.lit) {
          const ph = phaseOf(l, k);
          (run || (run = { pts: [] })).pts.push({ t, az: l.az, el: l.el, mag: magnitude(obj.std, l.range, ph), range: l.range, phase: ph });
        } else flush();
      }
      flush();
    }
    return out;
  }
  /** a run of visible samples -> a pass */
  function finish(obj, run, o) {
    const pts = run.pts; if (!pts.length) return null;
    let hi = pts[0], br = pts[0];
    for (const p of pts) { if (p.el > hi.el) hi = p; if (p.mag < br.mag) br = p; }
    const step = Math.max(1, Math.round(o.trackStep / o.fine)), track = [];
    for (let i = 0; i < pts.length; i += step) track.push([r1(pts[i].az), r1(pts[i].el)]);
    const last = pts[pts.length - 1]; track.push([r1(last.az), r1(last.el)]);
    const pt = (p) => ({ t: p.t, az: p.az, el: p.el });
    return { kind: obj.kind, id: obj.id, name: obj.label || obj.name, start: pt(pts[0]), max: Object.assign(pt(hi), { range: hi.range }), end: pt(last), mag: br.mag, magMax: hi.mag,
      magAt: { range: br.range, phase: br.phase, el: br.el }, dur: last.t - pts[0].t + o.fine, track, t: pts[0].t };
  }

  // ---------- Starlink: a launch's satellites ----------
  const ageDays = (batch, ms) => (batch.date ? (ms - Date.parse(batch.date + "T00:00:00Z")) / DAY : 30);
  /** set the standard magnitude of the batch's satellites for the age they will have */
  const dress = (batch, ms) => { const std = starStd(ageDays(batch, ms)); for (const s of batch.sats) s.std = std; };

  /** is the launch still packed? true when at least minTrain of its satellites lie in one chain, each within `gap` degrees of the next as seen from the Earth's
      center (the real distance between them), at that moment. A launch spread evenly round the orbit (13 degrees apart) is not */
  function tight(batch, ms, o) {
    const k = sky(ms), P = [];
    for (const s of batch.sats) { const p = posAt(s, k); if (p) { const n = Math.hypot(p.x, p.y, p.z); P.push([p.x / n, p.y / n, p.z / n]); } }
    const n = P.length, root = P.map((_, i) => i), find = (i) => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; }, cosGap = Math.cos(o.gap * RAD);
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (P[i][0] * P[j][0] + P[i][1] * P[j][1] + P[i][2] * P[j][2] >= cosGap) root[find(i)] = find(j);
    const size = {}; let best = 0;
    for (let i = 0; i < n; i++) { const r = find(i); size[r] = (size[r] || 0) + 1; if (size[r] > best) best = size[r]; }
    return best >= o.minTrain;
  }
  /** is this launch worth looking at: the median satellite low enough to be bright */
  const lowEnough = (batch, o) => batch.alt <= o.stringAlt;

  /** what a launch shows: a train while it is packed, else the string of satellites that cross one after another. Returns the passes of that kind */
  function predictBatch(batch, obs, t0, t1, o) {
    o = Object.assign({}, DEFAULTS, o);
    if (!lowEnough(batch, o)) return [];
    dress(batch, (t0 + t1) / 2);
    return tight(batch, t0, o) ? predictTrain(batch, obs, t0, t1, o) : predictString(batch, obs, t0, t1, o);
  }

  /** the passes of a Starlink launch where at least minTrain of its satellites are visible together in a chain (each within `link` degrees of the next on the sky).
      Each pass also has count (the most in the chain at once), spread (degrees of sky between the two ends of the chain at that moment) and dots (their places then) */
  function predictTrain(batch, obs, t0, t1, o) {
    o = Object.assign({}, DEFAULTS, o);
    const sats = batch.sats, out = [], grid = o.grid && o.grid.step === o.coarse && o.grid.t0 <= t0 ? o.grid : makeGrid(obs, t0, t1, o);
    // 1. coarse: any satellite of the launch above the horizon while it is dark
    const windows = [];
    let wA = 0, wB = 0, open = false;
    for (let i = Math.max(0, Math.floor((t0 - grid.t0) / grid.step)); i < grid.k.length; i++) {
      const k = grid.k[i], t = grid.t0 + i * grid.step; if (t > t1) break;
      let up = false;
      if (k) for (const s of sats) { const l = look(s, obs, k); if (l && l.el > -1 && l.lit) { up = true; break; } }
      if (up) { if (!open) { open = true; wA = t; } wB = t; }
      else if (open) { open = false; windows.push([wA - grid.step, wB + grid.step]); }
    }
    if (open) windows.push([wA - grid.step, wB + grid.step]);
    // 2. fine: the visible satellites every few seconds
    for (const [a, b] of windows) {
      const rows = [];
      for (let t = Math.max(a, t0); t <= b; t += o.fineTrain) {
        const k = sky(t, obs), going = rows.length > 0 && rows[rows.length - 1].vis.length > 0;
        if (k.sunAlt >= o.darkSun + (going ? o.darkKeep : o.darkTol)) { rows.push({ t, vis: [] }); continue; }
        const vis = [];
        for (let i = 0; i < sats.length; i++) { const l = look(sats[i], obs, k); if (l && l.el >= o.minEl && l.lit) vis.push({ i, az: l.az, el: l.el, range: l.range, mag: magOf(sats[i], l, k) }); }
        rows.push({ t, vis });
      }
      // runs of instants with at least one visible satellite; a run that holds a chain of minTrain or more is a pass
      let run = [];
      const flush = () => { if (run.length) { const p = finishTrain(batch, run, o); if (p) out.push(p); run = []; } };
      for (const r of rows) { if (r.vis.length) run.push(r); else flush(); }
      flush();
    }
    return out;
  }
  /** the biggest group of satellites that are each within `link` degrees of another one of the group (single linkage) */
  function chain(vis, link) {
    const n = vis.length, root = vis.map((_, i) => i), find = (i) => { while (root[i] !== i) { root[i] = root[root[i]]; i = root[i]; } return i; };
    for (let i = 0; i < n; i++) for (let j = i + 1; j < n; j++) if (sepDeg(vis[i], vis[j]) <= link) root[find(i)] = find(j);
    const groups = {};
    for (let i = 0; i < n; i++) (groups[find(i)] = groups[find(i)] || []).push(vis[i]);
    let best = [];
    for (const g of Object.values(groups)) if (g.length > best.length || (g.length === best.length && meanEl(g) > meanEl(best))) best = g;
    return best;
  }
  const centroid = (v) => {
    let x = 0, y = 0, z = 0;
    for (const s of v) { const e = s.el * RAD, a = s.az * RAD; x += Math.cos(e) * Math.sin(a); y += Math.cos(e) * Math.cos(a); z += Math.sin(e); }
    const n = Math.hypot(x, y, z);
    return { az: (Math.atan2(x, y) * DEG + 360) % 360, el: Math.asin(z / n) * DEG };
  };
  function finishTrain(batch, run, o) {
    let best = null;   // the busiest moment: the longest chain
    for (const r of run) {
      if (best && r.vis.length < best.cl.length) continue;
      const cl = chain(r.vis, o.link);
      if (!best || cl.length > best.cl.length || (cl.length === best.cl.length && meanEl(cl) > meanEl(best.cl))) best = { r, cl };
    }
    if (!best || best.cl.length < o.minTrain) return null;
    const ids = new Set(best.cl.map((s) => s.i));   // from the first to the last moment that a satellite of that chain is visible
    const seq = run.map((r) => ({ t: r.t, v: r.vis.filter((s) => ids.has(s.i)) })).filter((x) => x.v.length);
    const first = seq[0], last = seq[seq.length - 1];
    const dir = (c, t) => ({ t, az: c.az, el: c.el });
    const mid = centroid(best.cl);
    let spread = 0;
    for (let i = 0; i < best.cl.length; i++) for (let j = i + 1; j < best.cl.length; j++) spread = Math.max(spread, sepDeg(best.cl[i], best.cl[j]));
    const mags = best.cl.map((s) => s.mag).sort((x, y) => x - y);
    const track = [], step = Math.max(1, Math.round(o.trackStep / o.fineTrain));
    for (let i = 0; i < seq.length; i += step) { const c = centroid(seq[i].v); track.push([r1(c.az), r1(c.el)]); }
    const lc = centroid(last.v); track.push([r1(lc.az), r1(lc.el)]);
    const dots = best.cl.map((s) => [r1(s.az), r1(s.el)]);
    const top = best.cl.reduce((a, s) => (s.el > a ? s.el : a), 0);
    return { kind: "starlink", mode: "train", batch: batch.id, name: "Starlink", start: dir(centroid(first.v), first.t), max: Object.assign(dir(mid, best.r.t), { range: best.cl.reduce((a, s) => a + s.range, 0) / best.cl.length, top }),
      end: dir(lc, last.t), mag: mags[0], magMid: mags[mags.length >> 1], count: best.cl.length, spread, dots, track, dur: last.t - first.t + o.fineTrain, t: first.t };
  }

  /** the passes of a launch whose satellites are spread round the orbit: every one that gets as bright as starMag, the ones that cross within stringGap of each other
      as one pass with count and tracks */
  function predictString(batch, obs, t0, t1, o) {
    o = Object.assign({}, DEFAULTS, o);
    const grid = o.grid && o.grid.step === o.coarse && o.grid.t0 <= t0 ? o.grid : makeGrid(obs, t0, t1, o), all = [];
    for (const s of batch.sats) for (const p of predict(s, obs, t0, t1, Object.assign({ minTop: 13 }, o, { grid, fine: o.fineTrain, trackStep: o.trackStep }))) if (p.mag <= o.starMag) all.push(p);
    all.sort((a, b) => a.t - b.t);
    const out = [];
    let g = null;
    const close = () => { if (g) { out.push(stringOf(batch, g)); g = null; } };
    for (const p of all) {
      if (g && (p.start.t - g[g.length - 1].end.t > o.stringGap || p.start.t - g[0].start.t > o.stringSpan)) close();
      (g || (g = [])).push(p);
    }
    close();
    return out;
  }
  function stringOf(batch, g) {
    const hi = g.reduce((a, p) => (p.max.el > a.max.el ? p : a), g[0]), br = g.reduce((a, p) => (p.mag < a.mag ? p : a), g[0]), last = g[g.length - 1];
    const first = g[0];
    return { kind: "starlink", mode: "string", batch: batch.id, name: "Starlink", start: first.start, max: Object.assign({}, hi.max, { top: hi.max.el }), end: last.end, mag: br.mag, magMid: br.mag, count: g.length,
      tracks: g.map((p) => p.track), track: hi.track, dur: last.end.t - first.start.t, t: first.start.t };
  }

  const meanEl = (v) => v.reduce((a, s) => a + s.el, 0) / v.length;
  /** the angle on the sky between two directions given by azimuth and elevation (degrees) */
  const sepDeg = (a, b) => {
    const A = a.az * RAD, B = b.az * RAD, ea = a.el * RAD, eb = b.el * RAD;
    const d = Math.sin(ea) * Math.sin(eb) + Math.cos(ea) * Math.cos(eb) * Math.cos(A - B);
    return Math.acos(Math.max(-1, Math.min(1, d))) * DEG;
  };

  return { use, CFG, observer, load, makeObj, makeGrid, predict, predictBatch, predictTrain, predictString, tight, sky, look, magnitude, magOf, phaseOf, starStd, ageDays, compass, sepDeg, altOf, DEFAULTS, jdOf };
});
