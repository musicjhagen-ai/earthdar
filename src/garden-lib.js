// Growing zones and frost dates: the shared math (build job, page builder, tests, and the map layer's copy of it in public/js/layers/garden.js).
// Zones: a station's 1991-2020 average of each year's lowest temperature (deg F), in 5 degree half zones like the USDA scale: 1a = -60 to -55 F ... 13b = 65 to 70 F.
// Frost: NOAA 1991-2020 U.S. Climate Normals, 32 F. A date is a day number in a non-leap year (Jan 1 = 1); 0 = no freeze in a normal year.

export const ZONE_MIN_F = -60, ZONE_MAX_F = 70;
const DAYS = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** the zone name of an average annual minimum in deg F: "6b" (clamped to 1a..13b) */
export function zoneOf(tF) {
  if (typeof tF !== "number" || !isFinite(tF)) return null;
  const t = Math.min(ZONE_MAX_F - 1e-9, Math.max(ZONE_MIN_F, tF));
  const half = Math.floor((t - ZONE_MIN_F) / 5);
  return Math.floor(half / 2) + 1 + (half % 2 ? "b" : "a");
}
/** [low, high) of a zone in deg F, e.g. "6b" -> [-5, 0] */
export function zoneRange(z) {
  const m = /^(\d{1,2})([ab])$/.exec(z); if (!m) return null;
  const lo = ZONE_MIN_F + ((Number(m[1]) - 1) * 2 + (m[2] === "b" ? 1 : 0)) * 5;
  return [lo, lo + 5];
}
export const zoneIndex = (z) => { const r = zoneRange(z); return r ? (r[0] - ZONE_MIN_F) / 5 : -1; };   // 0 (1a) .. 25 (13b)
export const fToC = (f) => (f - 32) * 5 / 9;
export const ZONES = Array.from({ length: 26 }, (_, i) => Math.floor(i / 2) + 1 + (i % 2 ? "b" : "a"));

/** the zone colors: one ramp from 1a (violet) to 13b (red); the map layer (public/js/layers/garden.js) uses the same stops */
const ZRAMP = [[0, "#5b3a9b"], [0.12, "#3b4cc0"], [0.25, "#3a86d5"], [0.38, "#27b0c4"], [0.5, "#35b97c"], [0.62, "#9acd32"], [0.74, "#f0d030"], [0.86, "#f08a2a"], [1, "#c8262f"]];
const rgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
export function zoneColor(z) {
  const t = Math.min(1, Math.max(0, zoneIndex(z) / 25));
  for (let i = 1; i < ZRAMP.length; i++) if (t <= ZRAMP[i][0]) { const a = rgb(ZRAMP[i - 1][1]), b = rgb(ZRAMP[i][1]), u = (t - ZRAMP[i - 1][0]) / (ZRAMP[i][0] - ZRAMP[i - 1][0]); return "#" + a.map((x, k) => Math.round(x + (b[k] - x) * u).toString(16).padStart(2, "0")).join(""); }
  return ZRAMP[ZRAMP.length - 1][1];
}
/** black or white text for a background color */
export const textOn = (hex) => { const c = rgb(hex); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255 > 0.55 ? "#000" : "#fff"; };

/** "05/04" -> 124 (day of a non-leap year); anything else -> null */
export function mmddToDoy(s) {
  const t = String(s == null ? "" : s).trim();
  const m = /^(\d\d)\/(\d\d)$/.exec(t);
  if (!m) return null;
  const mo = Number(m[1]), d = Number(m[2]);
  if (mo < 1 || mo > 12 || d < 1 || d > DAYS[mo - 1]) return null;
  return DAYS.slice(0, mo - 1).reduce((a, b) => a + b, 0) + d;
}
/** day number -> { month (0-11), day } */
export function doyParts(doy) {
  let d = Math.round(doy), mo = 0;
  while (mo < 11 && d > DAYS[mo]) { d -= DAYS[mo]; mo++; }
  return { month: mo, day: d };
}
export const doyText = (doy) => { if (!doy) return null; const p = doyParts(doy); return MONTHS[p.month] + " " + p.day; };
export const doyShort = (doy) => { if (!doy) return null; const p = doyParts(doy); return SHORT[p.month] + " " + p.day; };

const R = 6371.0088;
/** great-circle distance in km */
export function km(lat1, lon1, lat2, lon2) {
  const r = Math.PI / 180, dLat = (lat2 - lat1) * r, dLon = (lon2 - lon1) * r;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * r) * Math.cos(lat2 * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(a)));
}
/** the station that best stands for a place: nearest, with 100 m of height difference counting like 10 km; within maxKm only. pick(s) says which stations qualify. */
export function nearestStation(stations, lat, lon, elevM, pick, maxKm = 80) {
  let best = null, bs = Infinity;
  for (const s of stations) {
    if (!pick(s)) continue;
    const dk = km(lat, lon, s.lat, s.lon);
    if (dk > maxKm) continue;
    const score = dk + (typeof elevM === "number" && typeof s.elev === "number" ? Math.abs(elevM - s.elev) / 10 : 0);
    if (score < bs) { bs = score; best = { s, km: dk }; }
  }
  return best;
}

/** mean of the valid yearly minimums: needs minYears of them, else null. Values are strings or numbers; "M" or anything unreadable is missing. */
export function meanAnnualMin(values, minYears = 24) {
  const v = [];
  for (const x of values) { const n = typeof x === "number" ? x : /^-?\d+(\.\d+)?$/.test(String(x).trim()) ? Number(x) : NaN; if (isFinite(n)) v.push(n); }
  if (v.length < minYears) return null;
  return v.reduce((a, b) => a + b, 0) / v.length;
}
