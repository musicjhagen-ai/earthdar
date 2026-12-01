/* GFS-Wave GRIB2 reader for the wave build: grid template 3.0 (lat/lon, 0.25 degree), data template 5.40 (JPEG2000) with a bitmap.
   Section layout from the WMO GRIB2 specification. The JPEG2000 codestream itself is decoded by j2k_decode.py (Pillow/OpenJPEG) in a small pool
   of long-lived Python processes. Everything else is plain JavaScript. */
import { spawn } from "node:child_process";
import { fileURLToPath } from "node:url";
import path from "node:path";

const here = path.dirname(fileURLToPath(import.meta.url));

/** A pool of Python workers. decode(codestream) -> { bits: 8|16, prec, data: Uint8Array } */
export class J2kPool {
  constructor(n = 3) {
    const py = process.env.PYTHON || (process.platform === "win32" ? "python" : "python3");
    this.workers = Array.from({ length: n }, () => this.start(py));
    this.next = 0;
  }
  start(py) {
    const p = spawn(py, ["-I", path.join(here, "j2k_decode.py")], { stdio: ["pipe", "pipe", "inherit"] });
    const w = { p, queue: [], chunks: [], have: 0 };
    p.stdout.on("data", (c) => {
      w.chunks.push(c); w.have += c.length;
      for (;;) {
        if (w.have < 6) return;
        const buf = Buffer.concat(w.chunks); w.chunks = [buf];
        const n = buf.readUInt32BE(0);
        if (buf.length < 6 + n) return;
        const job = w.queue.shift();
        if (buf[4] === 0) job.reject(new Error("JPEG2000 decode failed")); else job.resolve({ bits: buf[4], prec: buf[5], data: new Uint8Array(buf.subarray(6, 6 + n)) });
        const rest = buf.subarray(6 + n); w.chunks = rest.length ? [rest] : []; w.have = rest.length;
      }
    });
    p.on("error", (e) => { for (const j of w.queue.splice(0)) j.reject(e); });
    p.on("exit", (code) => { w.dead = true; for (const j of w.queue.splice(0)) j.reject(new Error("j2k_decode.py exited " + code)); });
    w.py = py;
    return w;
  }
  decode(codestream) {
    const k = this.next++ % this.workers.length;
    if (this.workers[k].dead) this.workers[k] = this.start(this.workers[k].py);   // a crashed worker is replaced, the caller retries
    const w = this.workers[k];
    return new Promise((resolve, reject) => {
      w.queue.push({ resolve, reject });
      const head = Buffer.alloc(4); head.writeUInt32BE(codestream.length);
      w.p.stdin.write(head); w.p.stdin.write(codestream);
    });
  }
  close() { for (const w of this.workers) w.p.stdin.end(); }
}

const sgn16 = (u8, o) => { const v = (u8[o] << 8) | u8[o + 1]; return v & 0x8000 ? -(v & 0x7fff) : v; };

/** Split a buffer of concatenated GRIB2 messages and read their sections. Returns [{ ni, nj, npts, packing, R, E, D, nbits, bitmap (Uint8Array | null), data (Uint8Array) }]. */
export function parseMessages(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  const out = [];
  let p = 0;
  while (p + 16 <= u8.length) {
    if (!(u8[p] === 0x47 && u8[p + 1] === 0x52 && u8[p + 2] === 0x49 && u8[p + 3] === 0x42)) { p++; continue; }
    const total = Number(dv.getBigUint64(p + 8)), end = p + total - 4, m = { bitmap: null };
    let q = p + 16;
    while (q < end) {
      const len = dv.getUint32(q), sec = u8[q + 4];
      if (sec === 3) { m.ni = dv.getUint32(q + 30); m.nj = dv.getUint32(q + 34); m.scan = u8[q + 71]; m.gridTemplate = dv.getUint16(q + 12); }
      else if (sec === 5) { m.npts = dv.getUint32(q + 5); m.packing = dv.getUint16(q + 9); m.R = dv.getFloat32(q + 11); m.E = sgn16(u8, q + 15); m.D = sgn16(u8, q + 17); m.nbits = u8[q + 19]; }
      else if (sec === 6) { if (u8[q + 5] === 0) m.bitmap = u8.subarray(q + 6, q + len); else if (u8[q + 5] !== 255) throw new Error("bitmap indicator " + u8[q + 5]); }
      else if (sec === 7) m.data = u8.subarray(q + 5, q + len);
      q += len;
    }
    out.push(m); p += total;
  }
  return out;
}

/** Decode one parsed message to a Float32Array(ni * nj), NaN where the bitmap says there is no value (land, ice). */
export async function decodeMessage(m, pool) {
  if (m.packing !== 40) throw new Error("expected GRIB2 packing 5.40 (JPEG2000), got 5." + m.packing);
  if (m.gridTemplate !== 0 || m.ni !== 1440 || m.nj !== 721 || m.scan !== 0) throw new Error("unexpected grid");
  const n = m.ni * m.nj, sc = Math.pow(2, m.E), dd = Math.pow(10, -m.D);
  let X;
  if (m.nbits === 0) X = new Uint16Array(m.npts);   // constant field: every value is R
  else {
    const r = await pool.decode(m.data);
    const shift = (r.bits === 16 ? 16 : 8) - r.prec;   // Pillow scales a P-bit sample up to 16 (or 8) bits
    if (r.bits === 16) {
      const s = new Uint16Array(r.data.buffer, r.data.byteOffset, r.data.byteLength >> 1);
      if (s.length < m.npts) throw new Error("JPEG2000 returned " + s.length + " samples, expected " + m.npts);
      X = shift ? s.map((v) => v >> shift) : s;
    } else { if (r.data.length < m.npts) throw new Error("JPEG2000 returned too few samples"); X = shift ? r.data.map((v) => v >> shift) : r.data; }
  }
  const out = new Float32Array(n);
  if (!m.bitmap) { for (let i = 0; i < n; i++) out[i] = (m.R + X[i] * sc) * dd; return out; }
  let k = 0;
  for (let i = 0; i < n; i++) out[i] = (m.bitmap[i >> 3] >> (7 - (i & 7))) & 1 ? (m.R + X[k++] * sc) * dd : NaN;
  if (k !== m.npts) throw new Error("bitmap has " + k + " points, section 5 says " + m.npts);
  return out;
}
