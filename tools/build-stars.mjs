// Builds the sky data of the Star Map page and the star background of every map page from the d3-celestial data files (BSD-3-Clause, Olaf Frohn):
//   node tools/build-stars.mjs <folder with the d3-celestial data files>
// The folder needs stars.6.json, starnames.json, constellations.json, constellations.lines.json and milkyway.json from
//   https://github.com/ofrohn/d3-celestial/tree/master/data
// Writes (all small, all static):
//   public/data/static/stars.json     the 5,044 stars to magnitude 6 (J2000), sorted by right ascension: ra = deltas in 0.01 degrees, de = 0.01 degrees,
//                                     m = magnitude x 10, c = B-V x 10 (99 = unknown). Used by the star background (js/stars.js) and the Star Map.
//   public/data/static/sky.json       only for the Star Map: star names and designations (by index in stars.json), the 88 constellations (name, label position)
//                                     and their lines (a vertex is an index into stars.json, or [ra, de] in 0.01 degrees when no star is there)
//   public/data/static/milkyway.png   the Milky Way as a 720 x 360 gray picture (0.5 degree per pixel, right ascension x declination), blurred
// Sources behind the files (credit them on /sources): stars from XHIP (Anderson and Francis 2012, Hipparcos based), constellation lines and names from the IAU
// list as drawn in d3-celestial, the Milky Way from Jose R. Vieira's Milky Way Outline Catalog (skymap.com), as packaged by d3-celestial.
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const src = process.argv[2];
if (!src) { console.error("usage: node tools/build-stars.mjs <folder with the d3-celestial data files>"); process.exit(1); }
const read = (f) => JSON.parse(fs.readFileSync(path.join(src, f), "utf8"));
const out = path.join(root, "public/data/static");
const ra360 = (lon) => ((lon % 360) + 360) % 360;   // d3-celestial stores right ascension as longitude -180..180

/* ---------- stars ---------- */
const raw = read("stars.6.json").features.map((f) => ({ hip: f.id, mag: f.properties.mag, bv: f.properties.bv === "" || f.properties.bv == null ? null : +f.properties.bv, ra: ra360(f.geometry.coordinates[0]), dec: f.geometry.coordinates[1] }));
raw.sort((a, b) => a.ra - b.ra || a.dec - b.dec);
const ra100 = raw.map((s) => Math.round(s.ra * 100) % 36000), de100 = raw.map((s) => Math.round(s.dec * 100));
let prev = 0;
const dra = ra100.map((v) => { const d = v - prev; prev = v; return d; });
const stars = { v: 1, n: raw.length, ra: dra, de: de100, m: raw.map((s) => Math.round(s.mag * 10)), c: raw.map((s) => (s.bv == null || !isFinite(s.bv) ? 99 : Math.round(s.bv * 10))) };
fs.writeFileSync(path.join(out, "stars.json"), JSON.stringify(stars));

/* ---------- names, constellations, lines ---------- */
const nm = read("starnames.json");
const names = [];
raw.forEach((s, i) => {
  const e = nm[s.hip]; if (!e) return;
  const des = e.bayer ? e.bayer + " " + e.c : e.flam ? e.flam + " " + e.c : "";
  const proper = e.name || "";
  if (proper || (des && s.mag <= 4.6)) names.push(proper && des ? [i, proper, des] : proper ? [i, proper] : [i, "", des]);
});
const cons = read("constellations.json").features.map((f) => [f.id, f.properties.name, Math.round(ra360(f.geometry.coordinates[0]) * 100), Math.round(f.geometry.coordinates[1] * 100), +f.properties.rank || 3]);
// a line vertex is the star of that place: match on a grid of 0.5 degree cells
const cell = new Map();
raw.forEach((s, i) => { const k = Math.floor(s.ra * 2) + "," + Math.floor((s.dec + 90) * 2); (cell.get(k) || cell.set(k, []).get(k)).push(i); });
const near = (ra, dec) => {
  let best = -1, bd = 0.03;   // degrees
  const cx = Math.floor(ra * 2), cy = Math.floor((dec + 90) * 2);
  for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) for (const i of cell.get(((cx + dx + 720) % 720) + "," + (cy + dy)) || []) {
    const s = raw[i], dr = (Math.abs(s.ra - ra) > 180 ? 360 - Math.abs(s.ra - ra) : Math.abs(s.ra - ra)) * Math.cos(dec * Math.PI / 180), dd = Math.abs(s.dec - dec), d = Math.hypot(dr, dd);
    if (d < bd) { bd = d; best = i; }
  }
  return best;
};
let verts = 0, snapped = 0;
const lines = {};
for (const f of read("constellations.lines.json").features) {
  lines[f.id] = f.geometry.coordinates.map((poly) => poly.map(([lon, lat]) => {
    verts++; const ra = ra360(lon), i = near(ra, lat);
    if (i >= 0) { snapped++; return i; }
    return [Math.round(ra * 100) % 36000, Math.round(lat * 100)];
  }));
}
fs.writeFileSync(path.join(out, "sky.json"), JSON.stringify({ v: 1, names, con: cons, lines }));
console.log("stars", raw.length, "| names", names.length, "| constellations", cons.length, "| line vertices", verts, "on a star:", snapped);

/* ---------- Milky Way: five nested outlines (ol1 widest, ol5 brightest) filled into one picture ---------- */
const W = 720, H = 360;
const level = new Float32Array(W * H);
// one outline (a GeoJSON polygon of several rings, filled even-odd). The widest outline is a band all the way round the sky: its two edges are rings that go
// once round in right ascension; each is closed over the nearer celestial pole, which fills the two caps, and the band is what is left (wrapped = true).
const fill = (rings) => {
  const mask = new Uint8Array(W * H), edges = []; let wrapped = false;
  for (const ring of rings) {
    // unwrap the right ascension so the ring is one continuous shape, repeat it one picture to the left and right
    const pts = []; let off = 0, last = null, lat0 = 0;
    for (const [lon, lat] of ring) {
      let x = (ra360(lon) / 360) * W + off;
      if (last !== null && Math.abs(x - last) > W / 2) { off += x < last ? W : -W; x = (ra360(lon) / 360) * W + off; }
      last = x; lat0 += lat; pts.push([x, ((90 - lat) / 180) * H]);
    }
    if (Math.abs(pts[pts.length - 1][0] - pts[0][0]) > W * 0.9) {
      wrapped = true; const pole = lat0 / ring.length > 0 ? 0 : H;
      pts.push([pts[pts.length - 1][0], pole], [pts[0][0], pole], pts[0]);
    }
    for (const sh of [-W, 0, W]) for (let i = 0; i < pts.length - 1; i++) edges.push([pts[i][0] + sh, pts[i][1], pts[i + 1][0] + sh, pts[i + 1][1]]);
  }
  for (let y = 0; y < H; y++) {
    const yc = y + 0.5, xs = [];
    for (const [x1, y1, x2, y2] of edges) if ((y1 <= yc && y2 > yc) || (y2 <= yc && y1 > yc)) xs.push(x1 + ((yc - y1) / (y2 - y1)) * (x2 - x1));
    xs.sort((p, q) => p - q);
    for (let k = 0; k + 1 < xs.length; k += 2) for (let x = Math.max(0, Math.ceil(xs[k] - 0.5)); x <= Math.min(W - 1, Math.ceil(xs[k + 1] - 0.5) - 1); x++) mask[y * W + x] = 1;
  }
  if (wrapped) for (let i = 0; i < mask.length; i++) mask[i] ^= 1;
  return mask;
};
const steps = [0, 0.2, 0.42, 0.64, 0.84, 1];
const count = new Uint8Array(W * H);
for (const f of read("milkyway.json").features) { const m = fill(f.geometry.coordinates); for (let i = 0; i < m.length; i++) count[i] += m[i]; }
for (let i = 0; i < count.length; i++) level[i] = steps[Math.min(5, count[i])];
// blur: three box passes of the width of the picture, wrapping left and right (about a gaussian of 2 degrees)
const blur = (a, r) => {
  const tmp = new Float32Array(W * H), res = new Float32Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = -r; k <= r; k++) s += a[y * W + ((x + k + W) % W)]; tmp[y * W + x] = s / (2 * r + 1); }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let s = 0; for (let k = -r; k <= r; k++) s += tmp[Math.min(H - 1, Math.max(0, y + k)) * W + x]; res[y * W + x] = s / (2 * r + 1); }
  return res;
};
let g = level; for (let p = 0; p < 3; p++) g = blur(g, 3);
const gray = Buffer.alloc(W * H);
for (let i = 0; i < g.length; i++) gray[i] = Math.max(0, Math.min(255, Math.round(g[i] * 255)));

/* a gray 8-bit PNG (each row takes the filter that gives the smallest sum) */
function png(buf, w, h) {
  const crcT = []; for (let n = 0; n < 256; n++) { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; crcT[n] = c >>> 0; }
  const crc = (b) => { let c = 0xffffffff; for (const x of b) c = crcT[(c ^ x) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
  const chunk = (type, data) => { const len = Buffer.alloc(4); len.writeUInt32BE(data.length); const td = Buffer.concat([Buffer.from(type), data]), c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([len, td, c]); };
  const rows = [];
  for (let y = 0; y < h; y++) {
    const cur = buf.subarray(y * w, (y + 1) * w), up = y ? buf.subarray((y - 1) * w, y * w) : Buffer.alloc(w);
    const cands = [0, 1, 2, 4].map((t) => {
      const r = Buffer.alloc(w + 1); r[0] = t;
      for (let x = 0; x < w; x++) {
        const a = x ? cur[x - 1] : 0, b = up[x], c = x ? up[x - 1] : 0; let p;
        if (t === 0) p = 0; else if (t === 1) p = a; else if (t === 2) p = b;
        else { const pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c); p = pa <= pb && pa <= pc ? a : pb <= pc ? b : c; }
        r[x + 1] = (cur[x] - p) & 255;
      }
      let sum = 0; for (let x = 1; x <= w; x++) sum += r[x] < 128 ? r[x] : 256 - r[x];
      return { r, sum };
    });
    rows.push(cands.sort((p, q) => p.sum - q.sum)[0].r);
  }
  const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4); ihdr[8] = 8; ihdr[9] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", zlib.deflateSync(Buffer.concat(rows), { level: 9 })), chunk("IEND", Buffer.alloc(0))]);
}
fs.writeFileSync(path.join(out, "milkyway.png"), png(gray, W, H));

for (const f of ["stars.json", "sky.json", "milkyway.png"]) {
  const b = fs.readFileSync(path.join(out, f));
  console.log(f.padEnd(14), String(b.length).padStart(7), "bytes", "| gzip", String(zlib.gzipSync(b, { level: 9 }).length).padStart(7), "| brotli", String(zlib.brotliCompressSync(b).length).padStart(7));
}
