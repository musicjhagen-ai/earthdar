/* Tiny PNG decoder for the files pipeline/lib/png.mjs writes (8 bit gray or RGB, no interlace, any of the five row filters).
   Returns { w, h, channels, data } with data = Uint8Array(w * h * channels). Needs node:zlib (Node). Not a general PNG reader. */
import { inflateSync } from "node:zlib";

export function decodePng(buf) {
  const u8 = buf instanceof Uint8Array ? buf : new Uint8Array(buf), dv = new DataView(u8.buffer, u8.byteOffset, u8.byteLength);
  if (u8[0] !== 137 || u8[1] !== 80) throw new Error("not a PNG");
  let p = 8, w = 0, h = 0, ch = 0; const idat = [];
  while (p < u8.length) {
    const len = dv.getUint32(p), type = String.fromCharCode(u8[p + 4], u8[p + 5], u8[p + 6], u8[p + 7]);
    if (type === "IHDR") { w = dv.getUint32(p + 8); h = dv.getUint32(p + 12); ch = u8[p + 17] === 0 ? 1 : u8[p + 17] === 2 ? 3 : u8[p + 17] === 6 ? 4 : 0; if (u8[p + 16] !== 8 || u8[p + 20] !== 0 || !ch) throw new Error("unsupported PNG"); }
    else if (type === "IDAT") idat.push(u8.subarray(p + 8, p + 8 + len));
    else if (type === "IEND") break;
    p += 12 + len;
  }
  const raw = inflateSync(Buffer.concat(idat)), stride = w * ch, out = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[src + i], a = i >= ch ? out[dst + i - ch] : 0, b = y ? out[dst - stride + i] : 0, c = y && i >= ch ? out[dst - stride + i - ch] : 0;
      let v;
      if (f === 0) v = x; else if (f === 1) v = x + a; else if (f === 2) v = x + b; else if (f === 3) v = x + ((a + b) >> 1);
      else { const pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
      out[dst + i] = v & 255;
    }
  }
  return { w, h, channels: ch, data: out };
}
