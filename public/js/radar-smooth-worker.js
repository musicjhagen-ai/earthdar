/* Radar smoothing, in a Web Worker. For one radar tile it
     1. fetches the RAW reflectivity tile (color scheme 255: one gray byte per pixel, dBZ = v/2 - 32, no color steps, no blur) and the
        rain/snow tile (scheme 2) that is used only to tell snow from rain,
     2. upsamples the reflectivity 2x with a bicubic (Catmull-Rom) filter, so the large source pixels become smooth rounded shapes,
     3. colors it from a CONTINUOUS ramp (the 5 dBZ bands of the stock palette are blended, no banding) and turns intensity into opacity with a
        soft threshold, so echo edges are smooth and light drizzle is see-through.
   Message in: { id, base, q, look }  where base = https://api.librewxr.net/v2/radar/{time}/512/{z}/{x}/{y}, q = the query of the tile address (the run it belongs to) and
   look = "storm" for the main radar page: hard color steps and all the detail of the source (js/radar-colors.js), otherwise the blended picture described above
   Message out: { id, png: ArrayBuffer } or { id, error } */
"use strict";

importScripts("/js/radar-colors.js");
const N = 512, M = 1024, STORM = self.EarthdarRadarColors.luts(self.EarthdarRadarColors.storm);
const RAIN = [0x88ddee, 0x0099cc, 0x0077aa, 0x005588, 0xffee00, 0xffaa00, 0xff7700, 0xff4400, 0xee0000, 0x990000, 0xffaaff, 0xff77ff, 0xff44ff, 0xff00ff, 0xaa00aa];
const SNOW = [0xbfffff, 0x9fdfff, 0x7fbfff, 0x5f9fff, 0x4f8fff, 0x3f7fff, 0x2f6fff, 0x1f5fff, 0x0f4fff, 0x003fff, 0x002fff, 0x001fff, 0x000fff, 0x0000ff];

// 0.5 dBZ lookup tables: dBZ 0..95 -> r,g,b (blended between the band centers lo+2) and opacity
function ramp(colors) {
  const lut = new Uint8ClampedArray(192 * 3);
  for (let i = 0; i < 192; i++) {
    const dbz = i / 2, pos = (dbz - 12) / 5;                  // band k is centered on 12 + 5k
    const k = Math.max(0, Math.min(colors.length - 1, Math.floor(pos))), k2 = Math.min(colors.length - 1, k + 1);
    const t = Math.max(0, Math.min(1, pos - k)), a = colors[k], b = colors[k2];
    for (let c = 0; c < 3; c++) { const sh = 16 - 8 * c; lut[i * 3 + c] = ((a >> sh) & 255) * (1 - t) + ((b >> sh) & 255) * t; }
  }
  return lut;
}
// what the map shows (the stock colors above only tell snow from rain): light rain green, then yellow, orange, red and magenta, so the lightest rain
// stands out on a blue sea and a pale land alike; snow light to deep blue-violet. The legend in layers/radar.js uses the same colors.
const RAIN_SHOW = [0x8fd97a, 0x4cbb3f, 0x23992c, 0x127a22, 0xf5e23a, 0xffbf1f, 0xff8c00, 0xff5a00, 0xe01b12, 0xa8070b, 0xff74d4, 0xf23cc4, 0xd010b0, 0xa0009a, 0x6e0080];
const SNOW_SHOW = [0xc9d6ff, 0xa8bdff, 0x89a4ff, 0x6c8bff, 0x5876f5, 0x4662e6, 0x3650d6, 0x2a40c4, 0x2032b0, 0x18269c, 0x121c88, 0x0d1474, 0x0a0f62, 0x070a50];
const RAIN_LUT = ramp(RAIN_SHOW), SNOW_LUT = ramp(SNOW_SHOW);
const smooth = (a, b, x) => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ALPHA = new Uint8ClampedArray(192);
for (let i = 0; i < 192; i++) { const d = i / 2; ALPHA[i] = 255 * (0.62 + 0.36 * smooth(10, 40, d)); }   // light drizzle is see-through, heavy rain nearly solid

// Catmull-Rom weights for the two sub-pixel positions of a 2x upsample (-0.25 and +0.25 of a source pixel)
const cr = (t) => [-0.5 * t * t * t + t * t - 0.5 * t, 1.5 * t * t * t - 2.5 * t * t + 1, -1.5 * t * t * t + 2 * t * t + 0.5 * t, 0.5 * t * t * t - 0.5 * t * t];
const W_LO = cr(0.75), W_HI = cr(0.25);   // output 2i samples at i-0.25 (base i-1, t 0.75), output 2i+1 at i+0.25 (base i, t 0.25)

function up2(src, clampLo) {   // N x N -> M x M, separable: columns first (N rows of M), then rows
  const cl = (i) => (i < 0 ? 0 : i > N - 1 ? N - 1 : i);
  const tmp = new Float32Array(M * N);
  for (let y = 0; y < N; y++) {
    const row = y * N, out = y * M;
    for (let x = 0; x < N; x++) {
      const a = src[row + cl(x - 2)], b = src[row + cl(x - 1)], c = src[row + x], d = src[row + cl(x + 1)], e = src[row + cl(x + 2)];
      tmp[out + 2 * x] = W_LO[0] * a + W_LO[1] * b + W_LO[2] * c + W_LO[3] * d;          // at x - 0.25
      tmp[out + 2 * x + 1] = W_HI[0] * b + W_HI[1] * c + W_HI[2] * d + W_HI[3] * e;      // at x + 0.25
    }
  }
  const dst = new Float32Array(M * M);
  for (let y = 0; y < N; y++) {
    const r0 = cl(y - 2) * M, r1 = cl(y - 1) * M, r2 = y * M, r3 = cl(y + 1) * M, r4 = cl(y + 2) * M, o0 = 2 * y * M, o1 = (2 * y + 1) * M;
    for (let x = 0; x < M; x++) {
      const lo = W_LO[0] * tmp[r0 + x] + W_LO[1] * tmp[r1 + x] + W_LO[2] * tmp[r2 + x] + W_LO[3] * tmp[r3 + x];
      const hi = W_HI[0] * tmp[r1 + x] + W_HI[1] * tmp[r2 + x] + W_HI[2] * tmp[r3 + x] + W_HI[3] * tmp[r4 + x];
      dst[o0 + x] = lo < clampLo ? clampLo : lo; dst[o1 + x] = hi < clampLo ? clampLo : hi;
    }
  }
  return dst;
}

function blur3(a) {   // separable [1 2 1]/4 at source resolution, edges clamped
  const cl = (i) => (i < 0 ? 0 : i > N - 1 ? N - 1 : i), t = new Float32Array(N * N), o = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) t[y * N + x] = 0.25 * a[y * N + cl(x - 1)] + 0.5 * a[y * N + x] + 0.25 * a[y * N + cl(x + 1)];
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) o[y * N + x] = 0.25 * t[cl(y - 1) * N + x] + 0.5 * t[y * N + x] + 0.25 * t[cl(y + 1) * N + x];
  return o;
}

function box(a, r) {   // box average of radius r, separable, edges clamped; the cost does not grow with r
  const n = 2 * r + 1, cl = (i) => (i < 0 ? 0 : i > N - 1 ? N - 1 : i), t = new Float32Array(N * N), o = new Float32Array(N * N);
  for (let y = 0; y < N; y++) { const w = y * N; let s = 0; for (let k = -r; k <= r; k++) s += a[w + cl(k)]; for (let x = 0; x < N; x++) { t[w + x] = s / n; s += a[w + cl(x + r + 1)] - a[w + cl(x - r)]; } }
  for (let x = 0; x < N; x++) { let s = 0; for (let k = -r; k <= r; k++) s += t[cl(k) * N + x]; for (let y = 0; y < N; y++) { o[y * N + x] = s / n; s += t[cl(y + r + 1) * N + x] - t[cl(y - r) * N + x]; } }
  return o;
}
/** how coarse the source is around each pixel, 0..1: where most neighbors are equal the picture is made of big squares (a satellite estimate that fills a gap between radars,
    a country that shares a coarse grid); real radar detail changes from pixel to pixel. Measured 2027-01-01: Los Angeles 0.26, London 0.70, Sapporo 0.93, central Nevada 0.88. null = no such area */
function coarse(dbz, msk) {
  const eq = new Float32Array(N * N), both = new Float32Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 1, i = y * N + 1; x < N; x++, i++) if (msk[i] && msk[i - 1]) { both[i] = 1; if (dbz[i] === dbz[i - 1]) eq[i] = 1; }
  const e = box(eq, 8), b = box(both, 8), w = new Float32Array(N * N); let any = false;
  for (let i = 0; i < N * N; i++) if (b[i] > 0.02) { w[i] = smooth(0.6, 0.8, e[i] / b[i]); if (w[i] > 0) any = true; }
  return any ? w : null;
}

async function decode(url) {
  const r = await fetch(url);
  if (!r.ok) return null;                                  // no tile here (outside coverage): nothing to draw
  const bmp = await createImageBitmap(await r.blob());
  const cv = new OffscreenCanvas(bmp.width, bmp.height), g = cv.getContext("2d", { willReadFrequently: true });
  g.drawImage(bmp, 0, 0);
  return g.getImageData(0, 0, bmp.width, bmp.height).data;
}

// the stock palette, to tell snow pixels from rain pixels in the scheme-2 picture
const PAL = [];
RAIN.forEach((c) => PAL.push([c >> 16, (c >> 8) & 255, c & 255, 0]));
SNOW.forEach((c) => PAL.push([c >> 16, (c >> 8) & 255, c & 255, 1]));
const kind = new Int8Array(32768).fill(-1);
function isSnow(r, g, b) {
  const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
  if (kind[k] >= 0) return kind[k];
  let best = 1e9, s = 0;
  for (const p of PAL) { const d = (r - p[0]) ** 2 + (g - p[1]) ** 2 + (b - p[2]) ** 2; if (d < best) { best = d; s = p[3]; } }
  return (kind[k] = s);
}

async function build(base, q, look) {
  const storm = look === "storm", [raw, col] = await Promise.all([decode(base + "/255/0_0.png" + q), decode(base + "/2/0_1.png" + q)]);
  if (!raw) return null;
  const dbz = new Float32Array(N * N), snow = new Float32Array(N * N), msk = new Float32Array(N * N);
  let any = false;
  for (let i = 0, j = 0; i < N * N; i++, j += 4) {
    const a = raw[j + 3];
    if (a > 100) { const v = raw[j] * 255 / a, d = v / 2 - 32; if (d >= 9) { dbz[i] = d; msk[i] = 1; any = true; } }
    if (col && col[j + 3] > 100) { const a2 = col[j + 3]; if (isSnow(Math.min(255, col[j] * 255 / a2), Math.min(255, col[j + 1] * 255 / a2), Math.min(255, col[j + 2] * 255 / a2))) snow[i] = 1; }
  }
  if (!any) return null;
  // Color field: normalized convolution (blurred dBZ / blurred coverage), so the rim of an echo keeps its own level instead of fading to nothing.
  const num = blur3(dbz), den = blur3(msk), val = new Float32Array(N * N);
  for (let i = 0; i < N * N; i++) val[i] = den[i] > 0.02 ? num[i] / den[i] : 0;
  // Shape: the coverage, blurred twice, then thresholded softly: this is what turns the stair-stepped outline into a smooth contour.
  // The storm look keeps the small cells: the strength as it was measured (only the gaps at the rim are filled from the neighbors) and an outline blurred once.
  if (storm) for (let i = 0; i < N * N; i++) if (msk[i]) val[i] = 0.55 * dbz[i] + 0.45 * val[i];
  const shape = storm ? blur3(msk) : blur3(blur3(msk)), ice = blur3(snow);
  for (let i = 0; i < N * N; i++) ice[i] = den[i] > 0.02 ? ice[i] / den[i] : 0;   // the share of snow in the echo, so the rim of a snow area stays snow
  // Big squares are rounded off wide, but only where the source is that coarse: next to them the real radar keeps every cell.
  // The line between rain and snow comes from a coarse grid too, so that line is always rounded.
  const w = storm ? coarse(dbz, msk) : null, wide = (a) => box(box(a, 4), 4);
  if (storm) {
    const d2 = wide(msk), s2 = wide(snow), n2 = w && wide(dbz);
    for (let i = 0; i < N * N; i++) if (d2[i] > 0.02) { ice[i] = s2[i] / d2[i]; const k = w ? w[i] : 0; if (k) { val[i] += k * (n2[i] / d2[i] - val[i]); shape[i] += k * (d2[i] - shape[i]); } }
  }
  const cov = up2(shape, 0), big = up2(val, 0), sn = up2(ice, 0);
  const out = new Uint8ClampedArray(M * M * 4);
  for (let i = 0, j = 0; i < M * M; i++, j += 4) {
    const c = storm ? smooth(0.4, 0.55, cov[i]) : smooth(0.38, 0.62, cov[i]);
    if (c <= 0.004) continue;
    let idx = Math.round(big[i] * 2); if (idx > 191) idx = 191; if (idx < 0) idx = 0;
    const isS = sn[i] > 0.5, lut = storm ? (isS ? STORM.snow : STORM.rain) : isS ? SNOW_LUT : RAIN_LUT;
    out[j] = lut[idx * 3]; out[j + 1] = lut[idx * 3 + 1]; out[j + 2] = lut[idx * 3 + 2]; out[j + 3] = (storm ? STORM.alpha : ALPHA)[idx] * c;
  }
  const cv = new OffscreenCanvas(M, M);
  cv.getContext("2d").putImageData(new ImageData(out, M, M), 0, 0);
  return (await cv.convertToBlob({ type: "image/png" })).arrayBuffer();
}

const EMPTY = Uint8Array.from(atob("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAAC0lEQVR4nGNgAAIAAAUAAXpeqz8AAAAASUVORK5CYII="), (c) => c.charCodeAt(0)).buffer;

self.onmessage = async (e) => {
  const { id, base, q, look } = e.data;
  try {
    const png = await build(base, q || "", look);
    self.postMessage({ id, png: png || EMPTY }, png ? [png] : []);
  } catch (err) { self.postMessage({ id, error: String(err && err.message || err) }); }
};
