// Small helpers for build-civic.mjs: a shapefile (.shp + .dbf) reader for polygons, ring simplification, FIPS -> state
export const STATE_BY_FIPS = { "01": "AL", "02": "AK", "04": "AZ", "05": "AR", "06": "CA", "08": "CO", "09": "CT", "10": "DE", "11": "DC", "12": "FL", "13": "GA", "15": "HI", "16": "ID", "17": "IL", "18": "IN", "19": "IA", "20": "KS", "21": "KY", "22": "LA", "23": "ME", "24": "MD", "25": "MA", "26": "MI", "27": "MN", "28": "MS", "29": "MO", "30": "MT", "31": "NE", "32": "NV", "33": "NH", "34": "NJ", "35": "NM", "36": "NY", "37": "NC", "38": "ND", "39": "OH", "40": "OK", "41": "OR", "42": "PA", "44": "RI", "45": "SC", "46": "SD", "47": "TN", "48": "TX", "49": "UT", "50": "VT", "51": "VA", "53": "WA", "54": "WV", "55": "WI", "56": "WY", "60": "AS", "66": "GU", "69": "MP", "72": "PR", "78": "VI" };

/** shp: Buffer of the .shp, dbf: Buffer of the .dbf. Returns { shapes: [polygons], rows: [attributes] } where a polygon = [outer ring, hole rings...] groups, one entry per shape: [[ring, ring...], ...] split into polygons */
export function readShapefile(shp, dbf) {
  const shapes = [];
  let p = 100;
  while (p + 8 <= shp.length) {
    const len = shp.readUInt32BE(p + 4) * 2, b = p + 8; p = b + len;
    const type = shp.readInt32LE(b);
    if (type === 0) { shapes.push([]); continue; }
    if (type !== 5) throw new Error("shape type " + type + " is not a polygon");
    const np = shp.readInt32LE(b + 36), npt = shp.readInt32LE(b + 40);
    const parts = []; for (let i = 0; i < np; i++) parts.push(shp.readInt32LE(b + 44 + 4 * i));
    parts.push(npt);
    const o = b + 44 + 4 * np, rings = [];
    for (let i = 0; i < np; i++) { const r = []; for (let k = parts[i]; k < parts[i + 1]; k++) r.push([shp.readDoubleLE(o + 16 * k), shp.readDoubleLE(o + 16 * k + 8)]); rings.push(r); }
    /* shapefile: outer rings are clockwise, holes counter-clockwise. GeoJSON wants the reverse; group holes with the outer ring before them */
    const polys = [];
    for (const r of rings) {
      let a = 0; for (let k = 0; k < r.length - 1; k++) a += r[k][0] * r[k + 1][1] - r[k + 1][0] * r[k][1];
      const outer = a < 0;                                         // clockwise
      const rr = r.slice().reverse();
      if (outer || !polys.length) polys.push([outer ? rr : r]); else polys[polys.length - 1].push(r);
    }
    shapes.push(polys);
  }
  /* dbf */
  const n = dbf.readUInt32LE(4), hl = dbf.readUInt16LE(8), rl = dbf.readUInt16LE(10), fields = [];
  for (let q = 32; dbf[q] !== 0x0d; q += 32) fields.push({ name: dbf.toString("latin1", q, q + 11).replace(/\0.*$/, ""), len: dbf[q + 16] });
  const rows = [];
  for (let i = 0; i < n; i++) {
    let q = hl + i * rl + 1; const o = {};
    for (const f of fields) { o[f.name] = dbf.toString("latin1", q, q + f.len).trim(); q += f.len; }
    rows.push(o);
  }
  if (rows.length !== shapes.length) throw new Error("shapefile and dbf differ: " + shapes.length + " / " + rows.length);
  return { shapes, rows };
}

/** round to 3 decimals (about 100 m), drop repeated points, keep the ring closed */
export function simplifyRing(r) {
  const o = [];
  for (const [x, y] of r) { const a = Math.round(x * 1000) / 1000, b = Math.round(y * 1000) / 1000, l = o[o.length - 1]; if (!l || l[0] !== a || l[1] !== b) o.push([a, b]); }
  if (o.length && (o[0][0] !== o[o.length - 1][0] || o[0][1] !== o[o.length - 1][1])) o.push(o[0]);
  return o;
}
