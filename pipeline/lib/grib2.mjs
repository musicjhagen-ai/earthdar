/* Minimal pure-JS GRIB2 reader for NOAA GFS, ECMWF open data and DWD ICON (no dependencies, runs in Node and in Cloudflare Workers).
   Also reads 5.42 (CCSDS / AEC packing, ECMWF; lib/aec.mjs). Supports what GFS 0.25 degree pgrb2 files use: grid template 3.0 (lat/lon), data representation 5.0 (simple packing) and
   5.2 / 5.3 (complex packing, with and without spatial differencing, orders 1 and 2), no bitmap.
   Written from the WMO GRIB2 specification (Manual on Codes, FM 92). Public-domain-style: do what you like with it. */

import { aecDecode } from "./aec.mjs";

/** Split a buffer (one or several concatenated GRIB2 messages) into decoded fields. */
export function readGrib2(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const out = [];
  let p = 0;
  while (p + 16 <= u8.length) {
    if (!(u8[p] === 0x47 && u8[p + 1] === 0x52 && u8[p + 2] === 0x49 && u8[p + 3] === 0x42)) { p++; continue; }
    const total = Number(dv.getBigUint64(p + 8));
    const f = { discipline: u8[p + 6] };
    let q = p + 16;
    const end = p + total - 4;
    let drs = null, dataStart = 0, dataEnd = 0, bitmap = 255, bmStart = 0;
    while (q < end) {
      const len = dv.getUint32(q), sec = u8[q + 4];
      if (sec === 3) {
        f.gridTemplate = dv.getUint16(q + 12);
        if (f.gridTemplate !== 0) { f.ngrid = dv.getUint32(q + 6); q += len; continue; }   // other grids (ICON's unstructured 3.101: points only, positions come from its CLAT / CLON files)
        f.ni = dv.getUint32(q + 30); f.nj = dv.getUint32(q + 34);
        f.lat1 = sgn32(dv, q + 46) / 1e6; f.lon1 = dv.getUint32(q + 50) / 1e6;
        f.lat2 = sgn32(dv, q + 55) / 1e6; f.lon2 = dv.getUint32(q + 59) / 1e6;
        f.di = dv.getUint32(q + 63) / 1e6; f.dj = dv.getUint32(q + 67) / 1e6;
        f.scan = u8[q + 71];
      } else if (sec === 4) {
        f.productTemplate = dv.getUint16(q + 7);
        f.category = u8[q + 9]; f.number = u8[q + 10];
        f.levelType = u8[q + 22];
        f.levelValue = dv.getUint32(q + 24) / Math.pow(10, u8[q + 23]);
        if (f.productTemplate === 0 || f.productTemplate === 8) f.forecastTime = dv.getUint32(q + 18);
        // template 4.8 (accumulations / averages): statistical process (octet 47) and the length of the time range in hours (octets 49-53)
        if (f.productTemplate === 8) { f.statProc = u8[q + 46]; f.rangeUnit = u8[q + 48]; f.rangeLen = dv.getUint32(q + 49); }
      } else if (sec === 5) {
        drs = q; f.npts = dv.getUint32(q + 5); f.packing = dv.getUint16(q + 9);
      } else if (sec === 6) {
        bitmap = u8[q + 5]; bmStart = q + 6;
      } else if (sec === 7) {
        dataStart = q + 5; dataEnd = q + len;
      }
      q += len;
    }
    f.decode = () => {
      if (bitmap === 255) return decodeData(u8, dv, drs, dataStart, dataEnd, f.npts);
      // bitmap present (section 6, indicator 0): one bit per grid point, 1 = has a value. Points without one come back as NaN.
      if (bitmap !== 0) throw new Error("GRIB2 bitmap indicator " + bitmap + " not supported");
      const vals = decodeData(u8, dv, drs, dataStart, dataEnd, f.npts), n = f.ni * f.nj || f.ngrid, full = new Float32Array(n);
      let k = 0;
      for (let i = 0; i < n; i++) full[i] = (u8[bmStart + (i >> 3)] >> (7 - (i & 7))) & 1 ? vals[k++] : NaN;
      return full;
    };
    out.push(f);
    p += total;
  }
  return out;
}

function sgn32(dv, o) { const v = dv.getUint32(o); return (v & 0x80000000) ? -(v & 0x7fffffff) : v; }   // sign-and-magnitude (GRIB convention)
function sgnN(u8, o, n) {
  let v = 0; for (let i = 0; i < n; i++) v = v * 256 + u8[o + i];
  const top = Math.pow(2, n * 8 - 1);
  return v >= top ? -(v - top) : v;
}

/** MSB-first bit reader over a byte range. Fields up to 32 bits wide. */
function bitReader(u8, start) {
  let pos = start, acc = 0, nacc = 0;   // acc holds nacc valid low bits
  return {
    read(n) {
      if (n === 0) return 0;
      while (nacc < n) { acc = acc * 256 + u8[pos++]; nacc += 8; }
      const shift = nacc - n;
      const v = Math.floor(acc / Math.pow(2, shift));
      acc -= v * Math.pow(2, shift); nacc = shift;
      return v;
    },
    align() { acc = 0; nacc = 0; },
    get pos() { return pos; },
    set pos(v) { pos = v; acc = 0; nacc = 0; },
  };
}

function decodeData(u8, dv, q, d0, d1, npts) {
  const tmpl = dv.getUint16(q + 9);
  const R = dv.getFloat32(q + 11);
  const E = sgnN(u8, q + 15, 2), D = sgnN(u8, q + 17, 2);
  const nbits = u8[q + 19];
  const scaleE = Math.pow(2, E), scaleD = Math.pow(10, -D);
  const out = new Float32Array(npts);
  if (tmpl === 0) {
    const br = bitReader(u8, d0);
    for (let i = 0; i < npts; i++) out[i] = (R + br.read(nbits) * scaleE) * scaleD;
    return out;
  }
  if (tmpl === 42) {   // nbits 0 = a constant field (e.g. total precipitation at step 0)
    if (nbits === 0) { out.fill(R * scaleD); return out; }
    // CCSDS: octet 22 = flags, 23 = block size J, 24-25 = reference sample interval (in blocks)
    const X = aecDecode(u8, d0, d1, npts, nbits, u8[q + 21], u8[q + 22], dv.getUint16(q + 23));
    for (let i = 0; i < npts; i++) out[i] = (R + X[i] * scaleE) * scaleD;
    return out;
  }
  if (tmpl !== 2 && tmpl !== 3) throw new Error("GRIB2 packing template 5." + tmpl + " not supported");
  const NG = dv.getUint32(q + 31);
  const refGW = u8[q + 35], bitsGW = u8[q + 36];
  const refGL = dv.getUint32(q + 37), lenInc = u8[q + 41];
  const lastLen = dv.getUint32(q + 42), bitsGL = u8[q + 46];
  let order = 0, nb = 0;
  if (tmpl === 3) { order = u8[q + 47]; nb = u8[q + 48]; }
  let pos = d0;
  const h = [];
  let minsd = 0;
  if (order > 0) {
    for (let i = 0; i < order; i++) { h.push(sgnN(u8, pos, nb)); pos += nb; }
    minsd = sgnN(u8, pos, nb); pos += nb;
  }
  const br = bitReader(u8, pos);
  const gref = new Uint32Array(NG), gw = new Uint8Array(NG), gl = new Uint32Array(NG);
  for (let i = 0; i < NG; i++) gref[i] = br.read(nbits);
  br.align();
  for (let i = 0; i < NG; i++) gw[i] = br.read(bitsGW) + refGW;
  br.align();
  for (let i = 0; i < NG; i++) gl[i] = br.read(bitsGL) * lenInc + refGL;
  gl[NG - 1] = lastLen;
  br.align();
  // values
  const x = new Float64Array(npts);
  let k = 0;
  for (let g = 0; g < NG; g++) {
    const w = gw[g], len = gl[g], ref = gref[g];
    if (w === 0) { for (let i = 0; i < len; i++) x[k++] = ref; }
    else for (let i = 0; i < len; i++) x[k++] = ref + br.read(w);
  }
  if (k !== npts) throw new Error("GRIB2 group lengths sum to " + k + ", expected " + npts);
  if (order === 1) {
    x[0] = h[0];
    for (let i = 1; i < npts; i++) x[i] = x[i] + minsd + x[i - 1];
  } else if (order === 2) {
    x[0] = h[0]; x[1] = h[1];
    for (let i = 2; i < npts; i++) x[i] = x[i] + minsd + 2 * x[i - 1] - x[i - 2];
  }
  for (let i = 0; i < npts; i++) out[i] = (R + x[i] * scaleE) * scaleD;
  return out;
}
