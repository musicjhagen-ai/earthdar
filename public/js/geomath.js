/* Sphere math for the geography tools (public/js/layers/geotools.js): distance, bearing, great circles, antipodes, coordinate text,
   rotation of shapes on the sphere, polygon area, point in polygon. Pure functions, no DOM. Earth = a sphere of the IUGG mean radius.
   Classic script: window.GeoMath in the browser, module.exports in Node (tools/geotools.test.mjs). Longitudes in degrees east, latitudes in degrees north. */
(function (root) {
  "use strict";
  const RAD = Math.PI / 180, DEG = 180 / Math.PI;
  const R_KM = 6371.0088, KM_PER_MI = 1.609344, MAX_LAT = 85.0511;

  const normLon = (l) => { if (l > -180 && l <= 180) return l; l = ((l + 180) % 360 + 360) % 360 - 180; return l === -180 ? 180 : l; };   // -180 < lon <= 180
  const clampLat = (l) => Math.max(-90, Math.min(90, l));

  /* ---------- vectors ---------- */
  const toVec = (lat, lon) => { const p = lat * RAD, l = lon * RAD, c = Math.cos(p); return [c * Math.cos(l), c * Math.sin(l), Math.sin(p)]; };
  const toLatLon = (v) => ({ lat: Math.asin(Math.max(-1, Math.min(1, v[2] / (Math.hypot(v[0], v[1], v[2]) || 1)))) * DEG, lon: Math.atan2(v[1], v[0]) * DEG });
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const unit = (v) => { const n = Math.hypot(v[0], v[1], v[2]) || 1; return [v[0] / n, v[1] / n, v[2] / n]; };
  /** angle between two unit vectors, radians (stable for tiny and for near-opposite angles) */
  const angle = (a, b) => Math.atan2(Math.hypot.apply(null, cross(a, b)), dot(a, b));

  /* ---------- distance, bearing, antipode ---------- */
  /** great-circle distance in km (haversine) */
  function haversineKm(lat1, lon1, lat2, lon2) {
    const p1 = lat1 * RAD, p2 = lat2 * RAD, dp = p2 - p1, dl = (lon2 - lon1) * RAD;
    const h = Math.sin(dp / 2) ** 2 + Math.cos(p1) * Math.cos(p2) * Math.sin(dl / 2) ** 2;
    return 2 * R_KM * Math.asin(Math.min(1, Math.sqrt(h)));
  }
  /** initial bearing from point 1 toward point 2, degrees clockwise from north (0 to 360) */
  function bearing(lat1, lon1, lat2, lon2) {
    const p1 = lat1 * RAD, p2 = lat2 * RAD, dl = (lon2 - lon1) * RAD;
    const y = Math.sin(dl) * Math.cos(p2), x = Math.cos(p1) * Math.sin(p2) - Math.sin(p1) * Math.cos(p2) * Math.cos(dl);
    return (Math.atan2(y, x) * DEG + 360) % 360;
  }
  const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const compass = (deg) => COMPASS[Math.round((((deg % 360) + 360) % 360) / 22.5) % 16];
  /** the point on the other side of the Earth: latitude flips, longitude moves 180 degrees (result in -180..180) */
  function antipode(lat, lon) { return { lat: lat === 0 ? 0 : -lat, lon: normLon(lon + 180) }; }
  /** a flight time in minutes: distance at 500 mph plus 30 minutes (approximate) */
  const flightMinutes = (km) => Math.round((km / KM_PER_MI / 500) * 60 + 30);

  /* ---------- great-circle line ---------- */
  /** n+1 points [lon, lat] along the great circle from a to b (a, b = {lat, lon}); lons are NOT wrapped to -180..180 beyond what atan2 gives */
  function greatCirclePoints(a, b, n) {
    const va = toVec(a.lat, a.lon), vb = toVec(b.lat, b.lon), w = angle(va, vb), out = [];
    let vb2 = vb;
    if (Math.abs(w - Math.PI) < 1e-9) vb2 = toVec(b.lat, b.lon + 1e-6);   // opposite points: any great circle will do, take the one through the pole nearest
    const ww = angle(va, vb2), s = Math.sin(ww);
    for (let i = 0; i <= n; i++) {
      const f = i / n; let v;
      if (s < 1e-12) v = va;
      else { const k1 = Math.sin((1 - f) * ww) / s, k2 = Math.sin(f * ww) / s; v = [k1 * va[0] + k2 * vb2[0], k1 * va[1] + k2 * vb2[1], k1 * va[2] + k2 * vb2[2]]; }
      const p = toLatLon(v); out.push([p.lon, p.lat]);
    }
    out[0] = [normLon(a.lon), a.lat]; out[n] = [normLon(b.lon), b.lat];
    return out;
  }
  /** cut a polyline of [lon, lat] where it jumps across the antimeridian; each part ends at exactly +-180 */
  function splitAntimeridian(pts) {
    const parts = []; let cur = [pts[0]];
    for (let i = 1; i < pts.length; i++) {
      const p = pts[i - 1], q = pts[i], d = q[0] - p[0];
      if (Math.abs(d) > 180) {
        const east = d < 0;                                   // went from +lon past 180 to -lon
        const x1 = east ? 180 : -180, qx = q[0] + (east ? 360 : -360);
        const t = (x1 - p[0]) / (qx - p[0]), lat = p[1] + t * (q[1] - p[1]);
        cur.push([x1, lat]); parts.push(cur); cur = [[-x1, lat], q];
      } else cur.push(q);
    }
    parts.push(cur);
    return parts;
  }
  /** the great-circle line between two points as a list of parts (a MultiLineString's coordinates), split at the antimeridian */
  function greatCircleLine(a, b, maxStepDeg) {
    const w = angle(toVec(a.lat, a.lon), toVec(b.lat, b.lon)) * DEG;
    const n = Math.max(2, Math.min(720, Math.ceil(w / (maxStepDeg || 1))));
    return splitAntimeridian(greatCirclePoints(a, b, n));
  }

  /* ---------- coordinate text ---------- */
  const fix = (n, d) => (Math.abs(n) < 0.5 * Math.pow(10, -d) ? 0 : n).toFixed(d);
  /** 40.7128 -> 40°42′46.1″ N (isLat picks N / S, else E / W) */
  function toDMS(v, isLat, secDigits) {
    const sd = secDigits == null ? 1 : secDigits, hemi = isLat ? (v < 0 ? "S" : "N") : (v < 0 ? "W" : "E");
    let a = Math.abs(v), d = Math.floor(a), m = Math.floor((a - d) * 60), s = (a - d - m / 60) * 3600;
    if (+s.toFixed(sd) >= 60) { s = 0; m++; }
    if (m >= 60) { m = 0; d++; }
    return d + "°" + m + "′" + s.toFixed(sd) + "″ " + hemi;
  }
  const toDecimal = (v, d) => fix(v, d == null ? 5 : d);
  /** "40.7128, -74.006" | "40.7128 N 74.006 W" | 40°42′46″N 74°0′21″W | "40.7128;-74.006" -> { lat, lon } or null */
  function parseLatLng(text) {
    let t = String(text || "").trim().replace(/[′’`]/g, "'").replace(/[″”]/g, '"').replace(/°|º/g, "°");
    if (!t) return null;
    // two numbers (each possibly with degrees minutes seconds and a hemisphere letter)
    const one = "([NSEWnsew])?\\s*(-?\\d+(?:\\.\\d+)?)\\s*°?\\s*(?:(\\d+(?:\\.\\d+)?)\\s*')?\\s*(?:(\\d+(?:\\.\\d+)?)\\s*\"?)?\\s*([NSEWnsew])?";
    const re = new RegExp("^" + one + "\\s*[,;/\\s]\\s*" + one + "$");
    const m = re.exec(t);
    if (!m) return null;
    const val = (pre, d, mi, se, post) => {
      const h = (pre || post || "").toUpperCase();
      let x = Math.abs(parseFloat(d)) + (mi ? parseFloat(mi) / 60 : 0) + (se ? parseFloat(se) / 3600 : 0);
      if (parseFloat(d) < 0 || /^-/.test(d)) x = -x;
      if ((h === "S" || h === "W") && x > 0) x = -x;
      return { x, h };
    };
    const A = val(m[1], m[2], m[3], m[4], m[5]), B = val(m[6], m[7], m[8], m[9], m[10]);
    let lat = A.x, lon = B.x;
    if (A.h === "E" || A.h === "W" || B.h === "N" || B.h === "S") { lat = B.x; lon = A.x; }
    if (!(Math.abs(lat) <= 90) || !(Math.abs(lon) <= 180)) return null;
    return { lat, lon };
  }

  /* ---------- 3x3 rotations (row-major arrays of 9) ---------- */
  const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
  const matVec = (M, v) => [M[0] * v[0] + M[1] * v[1] + M[2] * v[2], M[3] * v[0] + M[4] * v[1] + M[5] * v[2], M[6] * v[0] + M[7] * v[1] + M[8] * v[2]];
  function matMul(A, B) { const C = new Array(9); for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) C[i * 3 + j] = A[i * 3] * B[j] + A[i * 3 + 1] * B[3 + j] + A[i * 3 + 2] * B[6 + j]; return C; }
  function axisAngle(k, th) {   // Rodrigues
    const c = Math.cos(th), s = Math.sin(th), t = 1 - c, x = k[0], y = k[1], z = k[2];
    return [t * x * x + c, t * x * y - s * z, t * x * z + s * y, t * x * y + s * z, t * y * y + c, t * y * z - s * x, t * x * z - s * y, t * y * z + s * x, t * z * z + c];
  }
  /** the rotation that carries unit vector a onto unit vector b along the shortest arc */
  function rotationBetween(a, b) {
    const c = cross(a, b), n = Math.hypot(c[0], c[1], c[2]);
    if (n < 1e-12) {
      if (dot(a, b) > 0) return IDENTITY.slice();
      const p = Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];       // opposite: half a turn about any axis at right angles to a
      return axisAngle(unit(cross(a, p)), Math.PI);
    }
    return axisAngle([c[0] / n, c[1] / n, c[2] / n], Math.atan2(n, dot(a, b)));
  }

  /* ---------- shapes ---------- */
  /** the unit vectors of a ring [[lon, lat], ...], extra points added along the great circle so no step is longer than maxDeg (the shape then bends right when rotated) */
  function ringVectors(ring, maxDeg) {
    const out = [], step = (maxDeg || 1.5) * RAD;
    for (let i = 0; i < ring.length; i++) {
      const v = toVec(ring[i][1], ring[i][0]);
      if (i) {
        const u = out[out.length - 1], w = angle(u, v);
        if (w > step && w < Math.PI - 1e-6) {
          const n = Math.ceil(w / step), s = Math.sin(w);
          for (let j = 1; j < n; j++) { const f = j / n, k1 = Math.sin((1 - f) * w) / s, k2 = Math.sin(f * w) / s; out.push([k1 * u[0] + k2 * v[0], k1 * u[1] + k2 * v[1], k1 * u[2] + k2 * v[2]]); }
        }
      }
      out.push(v);
    }
    return out;
  }
  /** a rotated polygon (rings of unit vectors, the first is the outside) as rings of [lon, lat] for a Web Mercator map: longitudes made continuous (they may pass 180)
      and shifted by whole turns to sit near refLon; a ring that circles a pole is closed along the map's top or bottom edge; latitudes are held inside the map's limit. */
  function projectPolygon(rings, M, refLon) {
    let shift = 0;
    return rings.map((vecs, ri) => {
      const pts = vecs.map((v) => { const p = toLatLon(matVec(M, v)); return [p.lon, p.lat]; });
      for (let i = 1; i < pts.length; i++) { let d = pts[i][0] - pts[i - 1][0]; pts[i][0] = pts[i - 1][0] + (d > 180 ? d - 360 : d < -180 ? d + 360 : d); }
      let mean = 0, mlat = 0; for (const p of pts) { mean += p[0]; mlat += p[1]; } mean /= pts.length; mlat /= pts.length;
      if (ri === 0) shift = Math.round((refLon - mean) / 360) * 360;
      const out = pts.map((p) => [p[0] + shift, Math.max(-MAX_LAT, Math.min(MAX_LAT, p[1]))]);
      const a = out[0], z = out[out.length - 1];
      if (Math.abs(z[0] - a[0]) > 180) { const pole = mlat < 0 ? -MAX_LAT : MAX_LAT; out.push([z[0], pole], [a[0], pole], [a[0], a[1]]); }
      return out;
    });
  }
  /** the mean direction of a set of unit vectors, as a unit vector */
  const meanVec = (vs) => { const s = [0, 0, 0]; for (const v of vs) { s[0] += v[0]; s[1] += v[1]; s[2] += v[2]; } return unit(s); };

  /** area of a ring [[lon, lat], ...] in km2 (great-circle edges on the sphere); the smaller of the two sides */
  function ringAreaKm2(ring) {
    const vs = ring.map((p) => toVec(p[1], p[0]));
    if (vs.length > 1 && dot(vs[0], vs[vs.length - 1]) > 1 - 1e-12) vs.pop();
    if (vs.length < 3) return 0;
    const o = meanVec(vs); let e = 0;
    for (let i = 0; i < vs.length; i++) {
      const a = vs[i], b = vs[(i + 1) % vs.length];
      e += 2 * Math.atan2(dot(o, cross(a, b)), 1 + dot(o, a) + dot(a, b) + dot(b, o));   // signed spherical excess of the triangle (o, a, b)
    }
    const A = Math.abs(e), side = Math.min(A, 4 * Math.PI - A);
    return side * R_KM * R_KM;
  }
  /** area of a polygon (rings of [lon, lat]; the first is the outside, the rest are holes) in km2 */
  function polygonAreaKm2(rings) { let a = 0; rings.forEach((r, i) => { a += (i ? -1 : 1) * ringAreaKm2(r); }); return Math.max(0, a); }

  /** even-odd test of a point in a ring [[lon, lat], ...] (flat, on the map plane) */
  function pointInRing(lon, lat, ring) {
    let inside = false;
    for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
      const xi = ring[i][0], yi = ring[i][1], xj = ring[j][0], yj = ring[j][1];
      if ((yi > lat) !== (yj > lat) && lon < ((xj - xi) * (lat - yi)) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  /** the paths of public/data/static/land-110m.json (tenths of a degree, each step relative to the one before) as rings of [lon, lat].
      closeAtPole: the open coast of Antarctica is closed over the pole. */
  function decodeLand(j, closeAtPole) {
    const u = j.unit || 0.1;
    return j.paths.map((d) => {
      const a = []; let x = d[0], y = d[1]; a.push([x * u, y * u]);
      for (let i = 2; i < d.length; i += 2) { x += d[i]; y += d[i + 1]; a.push([x * u, y * u]); }
      const f = a[0], l = a[a.length - 1];
      // a coast that is open at the cut along +-180 (Antarctica comes in two pieces) is closed over the pole
      if (closeAtPole && (f[0] !== l[0] || f[1] !== l[1]) && ((Math.abs(f[0]) > 179.9 && Math.abs(f[1]) > 80) || (Math.abs(l[0]) > 179.9 && Math.abs(l[1]) > 80))) { const pole = (f[1] + l[1]) / 2 < 0 ? -90 : 90; a.push([l[0], pole], [f[0], pole]); }
      return a;
    });
  }
  /** is the point on land? (rings from decodeLand(j, true); the 110 m coastline leaves out small islands and lakes inside the land are holes) */
  function isLand(rings, lat, lon) { let n = 0; for (const r of rings) if (pointInRing(lon, lat, r)) n++; return n % 2 === 1; }

  const api = {
    R_KM, KM_PER_MI, MAX_LAT, RAD, DEG, normLon, clampLat, toVec, toLatLon, dot, cross, unit, angle,
    haversineKm, bearing, compass, antipode, flightMinutes, greatCirclePoints, splitAntimeridian, greatCircleLine,
    toDMS, toDecimal, parseLatLng, IDENTITY, matVec, matMul, rotationBetween, ringVectors, projectPolygon, meanVec,
    ringAreaKm2, polygonAreaKm2, pointInRing, decodeLand, isLand,
  };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  if (root) root.GeoMath = api;
})(typeof window !== "undefined" ? window : null);
