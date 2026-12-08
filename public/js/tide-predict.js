/* Tide predictor: the harmonic method, no dependencies (browser: window.TidePredict; Node: import the file, then globalThis.TidePredict).
   A station is { c: { M2: [amplitude, phaseLagDegrees], ... }, z0: offset }: amplitudes in the unit you want the heights in,
   phase lags in degrees relative to the equilibrium argument at Greenwich (UTC), z0 is the mean level the heights are added to (0 = mean sea level).
   height(t) = z0 + sum f * A * cos(V0 + u - g)   (Schureman: V0 equilibrium argument, f and u nodal factors; f, u taken at the middle of the span asked for).
   Constituents: the 37 of NOAA plus S1 J1 OO1 2Q1 SIGMA1 LAMBDA2 MSF MN4 N4 M8 2SM2 2MS6 (MKS2 and the rest of TICON's list are not used).
   Predictions are not for navigation. */
(function (root, factory) {
  const api = factory();
  root.TidePredict = api;   // browser: window.TidePredict; Node: import "./tide-predict.js" then globalThis.TidePredict (or require, where the package is CommonJS)
  if (typeof module === "object" && module && module.exports) module.exports = api;
})(typeof globalThis !== "undefined" ? globalThis : self, function () {
  "use strict";
  const D2R = Math.PI / 180, DAY = 86400000;
  const mod360 = (x) => ((x % 360) + 360) % 360;

  /* astronomical arguments (degrees): mean longitudes of the Moon s, Sun h, lunar perigee p, lunar node N, solar perigee p1.
     Days d since 2000-01-01 12:00 UT (the difference between UT and TT is ignored: seconds). */
  function astro(ms) {
    const d = (ms - Date.UTC(2000, 0, 1, 12)) / DAY, T = d / 36525;
    return {
      s: mod360(218.3164477 + 481267.88123421 * T - 0.0015786 * T * T),
      h: mod360(280.4664567 + 36000.76982779 * T + 0.0003032 * T * T),
      p: mod360(83.3532465 + 4069.0137287 * T - 0.0103200 * T * T),
      N: mod360(125.0445479 - 1934.1362891 * T + 0.0020754 * T * T),
      p1: mod360(282.9373 + 1.7195 * T),
      // hour angle of the mean Sun in Schureman's convention (0 at noon)
      T: mod360(15 * ((ms / 3600000) % 24) + 180),
    };
  }

  /* nodal factors for a date (Schureman). Returns { f: {kind: f}, u: {kind: degrees} } for the groups the constituents refer to. */
  function nodal(ms) {
    const a = astro(ms), N = a.N * D2R, I = Math.acos(0.91370 - 0.03569 * Math.cos(N));
    const nu = Math.asin(0.0897 * Math.sin(N) / Math.sin(I));
    const xi = N - nu - 2 * Math.atan(0.64412 * Math.tan(N / 2));
    const nup = Math.atan(Math.sin(2 * I) * Math.sin(nu) / (Math.sin(2 * I) * Math.cos(nu) + 0.3347));
    const nupp = 0.5 * Math.atan(Math.sin(I) ** 2 * Math.sin(2 * nu) / (Math.sin(I) ** 2 * Math.cos(2 * nu) + 0.0727));
    const c2 = Math.cos(I / 2), s2 = Math.sin(I / 2), sI = Math.sin(I);
    const f = {}, u = {};
    f.M2 = c2 ** 4 / 0.9154; u.M2 = 2 * xi - 2 * nu;
    f.O1 = sI * c2 * c2 / 0.3800; u.O1 = 2 * xi - nu;
    f.K1 = Math.sqrt(0.8965 * Math.sin(2 * I) ** 2 + 0.6001 * Math.sin(2 * I) * Math.cos(nu) + 0.1006); u.K1 = -nup;
    f.K2 = Math.sqrt(19.0444 * sI ** 4 + 2.7702 * sI * sI * Math.cos(2 * nu) + 0.0981); u.K2 = -2 * nupp;
    f.J1 = Math.sin(2 * I) / 0.7214; u.J1 = -nu;
    f.OO1 = sI * s2 * s2 / 0.0164; u.OO1 = -2 * xi - nu;
    f.Mf = sI * sI / 0.1578; u.Mf = -2 * xi;
    f.Mm = (2 / 3 - sI * sI) / 0.5021; u.Mm = 0;
    // L2 (Schureman 215): P = p - xi
    const P = a.p * D2R - xi, t2 = Math.tan(I / 2) ** 2;
    const invRa = Math.sqrt(1 - 12 * t2 * Math.cos(2 * P) + 36 * t2 * t2);
    const R = Math.atan(Math.sin(2 * P) / (1 / (6 * t2) - Math.cos(2 * P)));
    f.L2 = f.M2 * invRa; u.L2 = u.M2 - R;
    f.none = 1; u.none = 0;
    for (const k in u) u[k] /= D2R;   // radians to degrees
    return { f, u };
  }

  /* the constituents: name, speed derived from the coefficients of [T, s, h, p, p1], a phase added to V0 (degrees), and the nodal group(s):
     nodal: [[kind, power of f, multiplier of u]...] */
  const C = (name, a, ph, nod) => ({ name, a, ph, nod });
  const M2 = (pw, m) => [["M2", pw, m]];
  const LIST = [
    C("M2", [2, -2, 2, 0, 0], 0, M2(1, 1)), C("S2", [2, 0, 0, 0, 0], 0, []),
    C("N2", [2, -3, 2, 1, 0], 0, M2(1, 1)), C("K2", [2, 0, 2, 0, 0], 0, [["K2", 1, 1]]),
    C("K1", [1, 0, 1, 0, 0], -90, [["K1", 1, 1]]), C("O1", [1, -2, 1, 0, 0], 90, [["O1", 1, 1]]),
    C("P1", [1, 0, -1, 0, 0], 90, []), C("Q1", [1, -3, 1, 1, 0], 90, [["O1", 1, 1]]),
    C("M4", [4, -4, 4, 0, 0], 0, M2(2, 2)), C("MS4", [4, -2, 2, 0, 0], 0, M2(1, 1)),
    C("M6", [6, -6, 6, 0, 0], 0, M2(3, 3)), C("MF", [0, 2, 0, 0, 0], 0, [["Mf", 1, 1]]),
    C("MM", [0, 1, 0, -1, 0], 0, [["Mm", 1, 1]]), C("SSA", [0, 0, 2, 0, 0], 0, []),
    C("SA", [0, 0, 1, 0, 0], 0, []), C("2N2", [2, -4, 2, 2, 0], 0, M2(1, 1)),
    C("MU2", [2, -4, 4, 0, 0], 0, M2(1, 1)), C("NU2", [2, -3, 4, -1, 0], 0, M2(1, 1)),
    C("L2", [2, -1, 2, -1, 0], 180, [["L2", 1, 1]]), C("T2", [2, 0, -1, 0, 1], 0, []),
    C("R2", [2, 0, 1, 0, -1], 180, []), C("S1", [1, 0, 0, 0, 0], 0, []),
    C("J1", [1, 1, 1, -1, 0], -90, [["J1", 1, 1]]), C("OO1", [1, 2, 1, 0, 0], -90, [["OO1", 1, 1]]),
    C("2Q1", [1, -4, 1, 2, 0], 90, [["O1", 1, 1]]), C("RHO1", [1, -3, 3, -1, 0], 90, [["O1", 1, 1]]),
    C("SIGMA1", [1, -4, 3, 0, 0], 90, [["O1", 1, 1]]), C("LAMBDA2", [2, -1, 0, 1, 0], 180, M2(1, 1)),
    C("MSF", [0, 2, -2, 0, 0], 0, M2(1, -1)), C("2SM2", [2, 2, -2, 0, 0], 0, M2(1, -1)),
    C("MN4", [4, -5, 4, 1, 0], 0, M2(2, 2)), C("N4", [4, -6, 4, 2, 0], 0, M2(2, 2)),
    C("S4", [4, 0, 0, 0, 0], 0, []), C("M8", [8, -8, 8, 0, 0], 0, M2(4, 4)),
    C("S6", [6, 0, 0, 0, 0], 0, []), C("M3", [3, -3, 3, 0, 0], 0, M2(1.5, 1.5)),
    C("MK3", [3, -2, 3, 0, 0], -90, [["M2", 1, 1], ["K1", 1, 1]]),
    C("2MK3", [3, -4, 3, 0, 0], 90, [["M2", 2, 2], ["K1", 1, -1]]),
    C("2MS6", [6, -4, 4, 0, 0], 0, M2(2, 2)),
  ];
  const RATE = [15, 0.5490165, 0.0410686, 0.0046418, 0.0000020];   // degrees per hour of T, s, h, p, p1
  const BY = {};
  for (const c of LIST) { c.speed = c.a.reduce((x, k, i) => x + k * RATE[i], 0); BY[c.name] = c; }
  // other spellings of the names (NOAA: LAM2, RHO; TICON: EPS2 is not used)
  const ALIAS = { LAM2: "LAMBDA2", RHO: "RHO1", SGM: "SIGMA1", MF: "MF", MM: "MM" };
  const canon = (n) => { const k = String(n).toUpperCase(); return BY[k] ? k : ALIAS[k] || k; };

  /** Water height (the unit of the amplitudes, plus z0) at times `ts` (ms since 1970, UTC). `ref` = the instant the nodal factors are taken at (default: the middle of ts). */
  function heights(st, ts, ref) {
    if (!ts.length) return [];
    const nd = nodal(ref == null ? (ts[0] + ts[ts.length - 1]) / 2 : ref);
    const act = [];
    for (const k in st.c) {
      const c = BY[canon(k)]; if (!c) continue;
      const a = st.c[k][0], g = st.c[k][1]; if (!(a > 0)) continue;
      let f = 1, u = 0;
      for (const n of c.nod) { f *= Math.pow(nd.f[n[0]], n[1]); u += n[2] * nd.u[n[0]]; }
      act.push({ c, A: a * f, ph: c.ph + u - g });
    }
    const z0 = st.z0 || 0, out = new Array(ts.length);
    for (let i = 0; i < ts.length; i++) {
      const a = astro(ts[i]), ang = [a.T, a.s, a.h, a.p, a.p1], t = ts[i];
      let h = z0;
      for (const m of act) {
        const v = m.c.a[0] * ang[0] + m.c.a[1] * ang[1] + m.c.a[2] * ang[2] + m.c.a[3] * ang[3] + m.c.a[4] * ang[4];
        h += m.A * Math.cos((v + m.ph) * D2R);
      }
      out[i] = h;
    }
    return out;
  }
  /** The height series from t0 to t1 (ms) every stepMs: { t: [ms], h: [] } */
  function series(st, t0, t1, stepMs) {
    const step = stepMs || 360000, ts = [];
    for (let t = t0; t <= t1; t += step) ts.push(t);
    return { t: ts, h: heights(st, ts, (t0 + t1) / 2) };
  }
  /** The high and low waters from t0 to t1: [{ t: ms, v: height, hi: true|false }], times to the second. */
  function extremes(st, t0, t1) {
    const pad = 3 * 3600000, step = 300000, ref = (t0 + t1) / 2, a = t0 - pad, b = t1 + pad, ts = [];
    for (let t = a; t <= b; t += step) ts.push(t);
    const h = heights(st, ts, ref), out = [], at = (t) => heights(st, [t], ref)[0];
    for (let i = 1; i < ts.length - 1; i++) {
      const hi = h[i] > h[i - 1] && h[i] >= h[i + 1], lo = h[i] < h[i - 1] && h[i] <= h[i + 1];
      if (!hi && !lo) continue;
      // golden-section search around the sample for the exact top or bottom
      let x0 = ts[i - 1], x1 = ts[i + 1];
      const sg = hi ? 1 : -1, gr = 0.6180339887;
      let c = x1 - gr * (x1 - x0), d = x0 + gr * (x1 - x0), fc = sg * at(c), fd = sg * at(d);
      for (let k = 0; k < 22; k++) {
        if (fc > fd) { x1 = d; d = c; fd = fc; c = x1 - gr * (x1 - x0); fc = sg * at(c); } else { x0 = c; c = d; fc = fd; d = x0 + gr * (x1 - x0); fd = sg * at(d); }
      }
      const t = Math.round((x0 + x1) / 2 / 1000) * 1000;
      if (t >= t0 && t <= t1) out.push({ t, v: at(t), hi });
    }
    return out;
  }
  return { constituents: LIST.map((c) => c.name), speed: (n) => (BY[canon(n)] || {}).speed, heights, series, extremes, nodal, astro };
});
