// The calculation behind the city pages of the total solar eclipse of August 2, 2027 (used by build-eclipse2027.mjs): local circumstances from the Sun and Moon as seen
// from a place, and distances to the NASA path lines. See the header of build-eclipse2027.mjs for the conventions and sources.
import * as A from "astronomy-engine";

export const DAY = "2027-08-02";
/** Espenak's conventions (NASA GSFC); the verification script changes them to see how much each one matters */
export const CFG = { dt: 69.8, rSun: 695990, re: 6378.14, kPen: 0.2725076, kUmb: 0.272281,
  // astronomy-engine minus JPL Horizons (DE441), geocentric apparent places on 2027-08-02, [RA x cos(dec), Dec] in arcseconds, constant to 0.05" over the whole day (measured
  // every hour from 06:00 to 14:00 UT): the engine's Moon is 0.7" south of JPL's, which alone moves the shadow 1.4 km south. Every place of the Sun and Moon is moved by the opposite.
  corr: { moon: [-0.02, -0.70], sun: [0.26, 0.20] } };
export const setDeltaT = (s) => { CFG.dt = s; A.SetDeltaTFunction(() => s); };
setDeltaT(CFG.dt);

const RAD = Math.PI / 180, DEG = 180 / Math.PI, AU = 149597870.7;
const R_EARTH = 6371.0088;   // km, for distances on the ground

/* ------------------------------------------------------------------ geometry on the ground */
export const hav = (la1, lo1, la2, lo2) => { const p1 = la1 * RAD, p2 = la2 * RAD, dl = (lo2 - lo1) * RAD, a = Math.sin((p2 - p1) / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2; return 2 * R_EARTH * Math.asin(Math.min(1, Math.sqrt(a))); };
export const bearing = (la1, lo1, la2, lo2) => { const p1 = la1 * RAD, p2 = la2 * RAD, dl = (lo2 - lo1) * RAD; return ((Math.atan2(Math.sin(dl) * Math.cos(p2), Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl)) * DEG) + 360) % 360; };
/** the point `km` from (lat, lon) along `brg` degrees */
export function destination(lat, lon, brg, km) {
  const d = km / R_EARTH, b = brg * RAD, p1 = lat * RAD, l1 = lon * RAD;
  const p2 = Math.asin(Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(b));
  const l2 = l1 + Math.atan2(Math.sin(b) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
  return [((l2 * DEG + 540) % 360) - 180, p2 * DEG];
}
/** the nearest point of a polyline ([lon, lat] points) to (lat, lon): { km, lat, lon, brg } (azimuthal-equidistant frame around the point) */
export function nearestOnLine(lat, lon, line) {
  const xy = line.map(([lo, la]) => { const d = hav(lat, lon, la, lo), b = bearing(lat, lon, la, lo) * RAD; return [d * Math.sin(b), d * Math.cos(b)]; });
  let best = null;
  for (let i = 0; i < xy.length - 1; i++) {
    const [ax, ay] = xy[i], [bx, by] = xy[i + 1], dx = bx - ax, dy = by - ay, L2 = dx * dx + dy * dy;
    const f = L2 ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / L2)) : 0, px = ax + f * dx, py = ay + f * dy, d = Math.hypot(px, py);
    if (!best || d < best.km) best = { km: d, x: px, y: py };
  }
  const brg = (Math.atan2(best.x, best.y) * DEG + 360) % 360, [plon, plat] = destination(lat, lon, brg, best.km);
  return { km: best.km, lat: plat, lon: plon, brg };
}
export const inRing = (lat, lon, ring) => { let c = false; for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) { const [xi, yi] = ring[i], [xj, yj] = ring[j]; if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) c = !c; } return c; };

/* ------------------------------------------------------------------ the Sun and the Moon from a city */
/** a place of the Sun or Moon moved by minus c ([dRA cos dec, dDec] arcseconds) */
function fix(e, c, t) {
  if (!c || (!c[0] && !c[1])) return e;
  const dec = e.dec - c[1] / 3600, ra = e.ra - c[0] / (3600 * 15 * Math.cos(e.dec * RAD));
  return { ra, dec, dist: e.dist, vec: A.VectorFromSphere(new A.Spherical(dec, ra * 15, e.dist), t) };
}
export function sky(ms, obs) {
  const t = A.MakeTime(new Date(ms));
  const s = fix(A.Equator(A.Body.Sun, t, obs, true, true), CFG.corr.sun, t), m = fix(A.Equator(A.Body.Moon, t, obs, true, true), CFG.corr.moon, t);
  const sep = A.AngleBetween(s.vec, m.vec), dm = m.dist * AU;
  return { t, s, m, sep, rs: Math.asin(CFG.rSun / (s.dist * AU)) * DEG, rmP: Math.asin((CFG.kPen * CFG.re) / dm) * DEG, rmU: Math.asin((CFG.kUmb * CFG.re) / dm) * DEG };
}
function leastSeparation(obs, lo, hi) {
  const g = (ms) => sky(ms, obs).sep, phi = (Math.sqrt(5) - 1) / 2;
  let a = lo, b = hi, c = b - phi * (b - a), d = a + phi * (b - a), fc = g(c), fd = g(d);
  while (b - a > 2) { if (fc < fd) { b = d; d = c; fd = fc; c = b - phi * (b - a); fc = g(c); } else { a = c; c = d; fc = fd; d = a + phi * (b - a); fd = g(d); } }
  return (a + b) / 2;
}
/** the moment in [lo, hi] where f changes sign (f(lo) and f(hi) have opposite signs), to 1 ms */
function zero(f, lo, hi) { let flo = f(lo); for (let i = 0; i < 60 && hi - lo > 1; i++) { const mid = (lo + hi) / 2, fm = f(mid); if ((fm > 0) === (flo > 0)) { lo = mid; flo = fm; } else hi = mid; } return (lo + hi) / 2; }
function lens(r1, r2, d) {   // area of the overlap of two discs
  if (d >= r1 + r2) return 0;
  if (d <= Math.abs(r1 - r2)) return Math.PI * Math.min(r1, r2) ** 2;
  const a = r1 * r1 * Math.acos((d * d + r1 * r1 - r2 * r2) / (2 * d * r1)), b = r2 * r2 * Math.acos((d * d + r2 * r2 - r1 * r1) / (2 * d * r2));
  return a + b - 0.5 * Math.sqrt((-d + r1 + r2) * (d + r1 - r2) * (d - r1 + r2) * (d + r1 + r2));
}
const horizon = (ms, obs) => { const { t, s } = sky(ms, obs), h = A.Horizon(t, obs, s.ra, s.dec, "normal"); return { alt: h.altitude, az: h.azimuth }; };
const iso = (ms) => new Date(Math.round(ms / 1000) * 1000).toISOString().slice(0, 19) + "Z";

export function circumstances(p) {
  const obs = new A.Observer(p.lat, p.lon, p.h || 0);
  // scan the day for the least separation, then refine
  const t0 = Date.UTC(2027, 7, 2, 4, 0, 0), t1 = Date.UTC(2027, 7, 2, 16, 0, 0);
  let bestMs = t0, bestSep = 1e9;
  for (let ms = t0; ms <= t1; ms += 120e3) { const s = sky(ms, obs).sep; if (s < bestSep) { bestSep = s; bestMs = ms; } }
  const mx = leastSeparation(obs, bestMs - 240e3, bestMs + 240e3), at = sky(mx, obs);
  const magnitude = (at.rs + at.rmP - at.sep) / (2 * at.rs);
  if (magnitude <= 0) return null;   // no eclipse here
  const P = (ms) => { const k = sky(ms, obs); return k.sep - (k.rs + k.rmP); };
  const p1 = zero(P, mx - 4 * 3600e3, mx), p4 = zero(P, mx, mx + 4 * 3600e3);
  const total = at.sep <= at.rmU - at.rs;
  let u1 = null, u4 = null;
  if (total) { const U = (ms) => { const k = sky(ms, obs); return k.sep - (k.rmU - k.rs); }; u1 = zero(U, mx - 30 * 60e3, mx); u4 = zero(U, mx, mx + 30 * 60e3); }
  const obsc = total ? 1 : lens(at.rs, at.rmP, at.sep) / (Math.PI * at.rs * at.rs);
  const hz = (ms) => (ms == null ? null : horizon(ms, obs));
  const ev = { p1, u1, mx, u4, p4 }, al = Object.fromEntries(Object.entries(ev).map(([k, ms]) => [k, ms == null ? null : Math.round(horizon(ms, obs).alt * 10) / 10]));
  const h = hz(mx);
  // the engine's own answer, for a cross-check (it uses the mean Moon radius 1737.4 km and the Sun's 695,700 km)
  const eng = A.SearchLocalSolarEclipse(A.MakeTime(new Date(Date.UTC(2027, 6, 1))), obs);
  return {
    kind: total ? "total" : "partial", mag: Math.round(magnitude * 1e4) / 1e4, obsc: Math.round(obsc * 1e4) / 1e4,
    p1: iso(p1), u1: u1 == null ? null : iso(u1), mx: iso(mx), u4: u4 == null ? null : iso(u4), p4: iso(p4),
    durSec: total ? Math.round((u4 - u1) / 1000) : 0, alt: al, altMx: Math.round(h.alt * 10) / 10, azMx: Math.round(h.az * 10) / 10,
    _engine: eng && eng.peak.time.date.toISOString().slice(0, 10) === DAY ? { kind: eng.kind, mx: eng.peak.time.date.getTime(), p1: eng.partial_begin.time.date.getTime(), p4: eng.partial_end.time.date.getTime(),
      dur: eng.total_begin ? eng.total_end.time.date - eng.total_begin.time.date : 0 } : null,
    _ms: { p1, u1, mx, u4, p4 },
  };
}
export function utcOffsetMin(tz, ms) {
  const f = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(new Date(ms));
  const g = (t) => Number(f.find((x) => x.type === t).value);
  return Math.round((Date.UTC(g("year"), g("month") - 1, g("day"), g("hour"), g("minute"), g("second")) - ms) / 60e3);
}

