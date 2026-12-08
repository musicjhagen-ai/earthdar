/* More sphere math for the flight tools (public/js/layers/flighttools.js): a point from a start, bearing and distance, circles of equal distance, final bearing,
   the highest latitude of a great-circle route (the vertex), flight-time bands, airport search. Pure functions, no DOM. Needs geomath.js (window.GeoMath) loaded first.
   Classic script: window.GeoMath2 in the browser, module.exports in Node (tools/flighttools.test.mjs). Longitudes in degrees east, latitudes in degrees north. */
(function (root, G) {
  "use strict";
  if (!G) return;
  const RAD = G.RAD, DEG = G.DEG, R = G.R_KM, MPH = 500, LEG_MIN = 30;

  /** the point reached from (lat, lon) going bearingDeg (clockwise from north) for distKm along a great circle */
  function destination(lat, lon, bearingDeg, distKm) {
    const p1 = lat * RAD, l1 = lon * RAD, th = bearingDeg * RAD, d = distKm / R;
    const p2 = Math.asin(Math.max(-1, Math.min(1, Math.sin(p1) * Math.cos(d) + Math.cos(p1) * Math.sin(d) * Math.cos(th))));
    const l2 = l1 + Math.atan2(Math.sin(th) * Math.sin(d) * Math.cos(p1), Math.cos(d) - Math.sin(p1) * Math.sin(p2));
    return { lat: p2 * DEG, lon: G.normLon(l2 * DEG) };
  }
  /** the bearing you are on when you arrive at point 2 (degrees, 0 to 360) */
  const finalBearing = (lat1, lon1, lat2, lon2) => (G.bearing(lat2, lon2, lat1, lon1) + 180) % 360;

  /** n points [lon, lat] of the circle of all points radiusKm from the center (a great-circle circle), as a closed ring; longitudes in -180..180 (not split).
      Radius 0 or half the Earth's circumference or more gives []. */
  function circlePoints(lat, lon, radiusKm, n) {
    if (!(radiusKm > 0) || radiusKm >= Math.PI * R - 1e-6) return [];
    const m = n || 180, out = [];
    for (let i = 0; i < m; i++) { const p = destination(lat, lon, (360 * i) / m, radiusKm); out.push([p.lon, p.lat]); }
    out.push(out[0].slice());
    return out;
  }
  /** the circle as a MultiLineString's coordinates, cut at the antimeridian. A circle around a pole is cut once and closed along +-180 at both ends. */
  function circleLine(lat, lon, radiusKm, n) {
    const ring = circlePoints(lat, lon, radiusKm, n);
    if (!ring.length) return [];
    const parts = G.splitAntimeridian(ring);
    if (parts.length > 1) { const a = parts[0], z = parts[parts.length - 1]; if (a[0][0] === z[z.length - 1][0] && a[0][1] === z[z.length - 1][1]) { parts[0] = z.concat(a.slice(1)); parts.pop(); } }
    return parts;
  }

  /** the highest latitude (farthest from the equator) reached on the great-circle path from a to b: { lat, lon, onRoute }.
      lat is signed (negative in the south). When the path's own top lies outside the path, the farther endpoint is returned with onRoute false. */
  function vertex(a, b) {
    const va = G.toVec(a.lat, a.lon), vb = G.toVec(b.lat, b.lon), n = G.cross(va, vb), nn = Math.hypot(n[0], n[1], n[2]);
    const ends = Math.abs(a.lat) >= Math.abs(b.lat) ? a : b;
    const endsRes = { lat: ends.lat, lon: G.normLon(ends.lon), onRoute: false };
    if (nn < 1e-12) return endsRes;
    const nu = [n[0] / nn, n[1] / nn, n[2] / nn], w = G.angle(va, vb), t0 = G.cross(nu, va);
    let best = endsRes;
    best.onRoute = false;
    for (const sgn of [1, -1]) {
      const z = [0, 0, sgn], k = G.dot(z, nu), v = [z[0] - k * nu[0], z[1] - k * nu[1], z[2] - k * nu[2]], vn = Math.hypot(v[0], v[1], v[2]);
      if (vn < 1e-9) continue;
      const u = [v[0] / vn, v[1] / vn, v[2] / vn];
      let t = Math.atan2(G.dot(u, t0), G.dot(u, va)); if (t < 0) t += 2 * Math.PI;
      if (t <= w + 1e-9) { const p = G.toLatLon(u); if (Math.abs(p.lat) > Math.abs(best.lat) - 1e-9) best = { lat: p.lat, lon: G.normLon(p.lon), onRoute: true }; }
    }
    return best;
  }

  /* ---------- flight time: distance at 500 mph plus 30 minutes for each leg (approximate) ---------- */
  /** the distance in km that takes the given hours for one leg */
  const hoursToKm = (h) => Math.max(0, ((h * 60 - LEG_MIN) / 60) * MPH * G.KM_PER_MI);
  /** minutes for a list of leg distances (km): each leg gets its own 30 minutes */
  const tripMinutes = (kms) => kms.reduce((s, k) => s + G.flightMinutes(k), 0);
  const BAND_HOURS = [1, 2, 4, 6, 8, 10];
  /** which band a flight of km falls into: 0 for up to 1 hour, 1 for up to 2 hours, ... 5 for up to 10 hours, 6 for more than 10 */
  function bandOf(km) { const m = G.flightMinutes(km); for (let i = 0; i < BAND_HOURS.length; i++) if (m <= BAND_HOURS[i] * 60) return i; return BAND_HOURS.length; }
  /** "7 h 20 min" */
  const hm = (mins) => Math.floor(mins / 60) + " h " + String(mins % 60).padStart(2, "0") + " min";
  const KM_PER_NM = 1.852;

  /** total length (km) of a route through stops [{ lat, lon }, ...] and each leg */
  function routeLegs(stops) { const legs = []; for (let i = 1; i < stops.length; i++) legs.push(G.haversineKm(stops[i - 1].lat, stops[i - 1].lon, stops[i].lat, stops[i].lon)); return legs; }

  /** airports (objects with iata, name, city, type "L" | "M") matching text: by IATA code, then city, then name; large airports first among equals */
  function searchAirports(list, q, limit) {
    const t = String(q || "").trim().toLowerCase(); if (!t) return [];
    const out = [];
    for (const a of list) {
      const c = (a.iata || "").toLowerCase(), city = (a.city || "").toLowerCase(), nm = (a.name || "").toLowerCase();
      let s = c === t ? 0 : c.startsWith(t) ? 1 : city.startsWith(t) ? 2 : nm.startsWith(t) ? 3 : city.includes(t) || nm.includes(t) ? 4 : -1;
      if (s < 0) continue;
      out.push({ a, s: s + (a.type === "L" ? 0 : 0.5) });
    }
    out.sort((x, y) => x.s - y.s || String(x.a.name).length - String(y.a.name).length);
    return out.slice(0, limit || 8).map((x) => x.a);
  }
  /** the nearest airport of the list to a point */
  function nearest(list, lat, lon) { let best = null, bd = Infinity; for (const a of list) { const d = G.haversineKm(lat, lon, a.lat, a.lon); if (d < bd) { bd = d; best = a; } } return best ? { airport: best, km: bd } : null; }

  const api = { MPH, LEG_MIN, KM_PER_NM, BAND_HOURS, destination, finalBearing, circlePoints, circleLine, vertex, hoursToKm, tripMinutes, bandOf, hm, routeLegs, searchAirports, nearest };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.GeoMath2 = api;
})(typeof window !== "undefined" ? window : null, typeof window !== "undefined" ? window.GeoMath : (typeof globalThis.__GeoMath !== "undefined" ? globalThis.__GeoMath : (typeof require === "function" ? require("./geomath.js") : null)));
