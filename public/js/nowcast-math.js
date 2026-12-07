/* Earthdar nowcast math (the Next 2 hours view of Radar): everything that is not DOM or map code. Plain JS, no libraries.
   Used by nowcast-worker.js (Web Worker), by layers/nowcast.js (point queries, main-thread fallback) and by Node for the hindcast tests.

   WHAT THE RADAR PIXELS MEAN (verified against api.librewxr.net tiles, 2026-11-30; source: LibreWXR src/librewxr/colors/color_table.csv + tiles/renderer.py)
   - LibreWXR stores one byte per pixel, v = int((dBZ + 32) * 2), so dBZ = v / 2 - 32 (half-dBZ steps). Anything under the noise floor (default 10 dBZ, v = 84) is transparent.
   - Color scheme 255 ("Raw") draws that byte as gray: R = G = B = v. Color scheme 2 ("Universal Blue") maps v to one of these colors, in 5 dBZ steps:
       rain  10 88ddee, 15 0099cc, 20 0077aa, 25 005588, 30 ffee00, 35 ffaa00, 40 ff7700, 45 ff4400, 50 ee0000, 55 990000, 60 ffaaff, 65 ff77ff, 70 ff44ff, 75 ff00ff, 80 aa00aa
       snow  10 bfffff, 15 9fdfff, 20 7fbfff, 25 5f9fff, 30 4f8fff, 35 3f7fff, 40 2f6fff, 45 1f5fff, 50 0f4fff, 55 003fff, 60 002fff, 65 001fff, 70 000fff, 75 0000ff
     (colors are the "+lo" of a 5 dBZ bin: 10 means 10 to 14.9 dBZ; we use the bin middle, lo + 2.)
   - The "smooth" flag (1_1 in the URL) blurs the colored picture, and the PNG stores the colors PREMULTIPLIED by alpha (a pixel of 88ddee at alpha 206 is stored as 6eb2be).
     So a fringe pixel is un-premultiplied (c * 255 / a) before it is matched to the table, and its alpha (the share of the blur that was echo) multiplies the rain rate.
   - Rain rate: Marshall-Palmer Z = 200 R^1.6 (R in mm/h). Snow pixels use Z = 1780 R^2.21 (liquid equivalent). 10 dBZ = 0.15 mm/h, 20 dBZ = 0.65, 30 dBZ = 2.7, 40 dBZ = 11, 50 dBZ = 48.
   Scheme 255 carries 0.5 dBZ steps instead of 5, so it is the better input, but its tiles are not the ones the Radar layer already has in the browser cache. Choose with CFG.scheme.

   PIPELINE: tiles -> decode (own PNG reader) -> rain-rate mosaic on a grid of 512/ds px per tile -> motion field (block matching on a 3-level pyramid, two frame pairs, sub-pixel) ->
   backward semi-Lagrangian advection of the newest frame with lead-dependent smoothing and a mild decay -> frames every 10 min to +2 h; point timelines integrate the same flow minute by minute. */
(function (root) {
  "use strict";

  const TS = 512;
  const CFG = {
    scheme: 2,          // radar color scheme to decode: 2 (what the Radar layer caches) or 255 (raw dBZ, finer)
    ds: 2,              // working grid cell = ds x ds radar pixels
    maxTiles: 20, zMax: 6,
    horizonMin: 120, stepMin: 10,
    noiseDbz: 10,       // LibreWXR's own floor
    wetRate: 0.1,       // mm/h that counts as "rain" for the timeline
    decayMin: 720,      // e-folding time of the intensity decay, minutes. The hindcast found rain neither fading nor growing on average in 2 h, so this is only a mild 15% over 2 h
    sigmaKm0: 1.5, sigmaKmPerMin: 0.10, // positional uncertainty of the forecast: sigma = 1.5 km + 0.10 km per minute of lead
    latticePx: 16,      // spacing of the motion-field lattice, in working-grid cells
    flowFrames: 4,      // how many of the newest observed frames the motion is measured on (pairs = frames - 1)
    flowSmooth: 1,      // smoothing passes over the motion lattice
  };

  /* ---------- rain rate <-> reflectivity ---------- */
  const dbzToRate = (dbz) => Math.pow(Math.pow(10, dbz / 10) / 200, 0.625);
  const dbzToRateSnow = (dbz) => Math.pow(Math.pow(10, dbz / 10) / 1780, 1 / 2.21);
  const rateToDbz = (r) => (r > 1e-6 ? 10 * Math.log10(200 * Math.pow(r, 1.6)) : -32);
  const quant = (rate) => { // rain rate -> the same byte LibreWXR uses: int((dBZ + 32) * 2), 0 = nothing
    if (rate < 0.02) return 0;
    const v = Math.round((rateToDbz(rate) + 32) * 2);
    return v < 1 ? 1 : v > 255 ? 255 : v;
  };
  const unquantRate = (v) => (v ? dbzToRate(v / 2 - 32) : 0);

  /* ---------- Universal Blue (scheme 2) decoding ---------- */
  const RAIN_COLORS = [0x88ddee, 0x0099cc, 0x0077aa, 0x005588, 0xffee00, 0xffaa00, 0xff7700, 0xff4400, 0xee0000, 0x990000, 0xffaaff, 0xff77ff, 0xff44ff, 0xff00ff, 0xaa00aa];
  const SNOW_COLORS = [0xbfffff, 0x9fdfff, 0x7fbfff, 0x5f9fff, 0x4f8fff, 0x3f7fff, 0x2f6fff, 0x1f5fff, 0x0f4fff, 0x003fff, 0x002fff, 0x001fff, 0x000fff, 0x0000ff];
  const PAL = []; // {r,g,b,rate}
  RAIN_COLORS.forEach((c, i) => PAL.push({ r: c >> 16, g: (c >> 8) & 255, b: c & 255, rate: dbzToRate(10 + 5 * i + 2) }));
  SNOW_COLORS.forEach((c, i) => PAL.push({ r: c >> 16, g: (c >> 8) & 255, b: c & 255, rate: dbzToRateSnow(10 + 5 * i + 2) }));
  const palCache = new Float32Array(32 * 32 * 32).fill(-1); // 5 bits per channel -> rate
  function paletteRate(r, g, b) {
    const k = ((r >> 3) << 10) | ((g >> 3) << 5) | (b >> 3);
    const hit = palCache[k]; if (hit >= 0) return hit;
    let best = 1e9, rate = 0;
    for (let i = 0; i < PAL.length; i++) { const p = PAL[i], d = (r - p.r) * (r - p.r) + (g - p.g) * (g - p.g) + (b - p.b) * (b - p.b); if (d < best) { best = d; rate = p.rate; } }
    palCache[k] = rate; return rate;
  }

  /* RGBA (as stored in the PNG) -> rain rate mm/h, per pixel, into out (Float32Array w*h) */
  function rgbaToRate(rgba, out, scheme) {
    const n = out.length;
    if (scheme === 255) {
      for (let i = 0, j = 0; i < n; i++, j += 4) {
        const a = rgba[j + 3];
        if (a < 6) { out[i] = 0; continue; }
        let v = rgba[j] * 255 / a; if (v > 255) v = 255;
        const dbz = v / 2 - 32 + 0.25;
        out[i] = dbz < 9 ? 0 : dbzToRate(dbz) * (a / 255);
      }
    } else {
      for (let i = 0, j = 0; i < n; i++, j += 4) {
        const a = rgba[j + 3];
        if (a < 20) { out[i] = 0; continue; }
        const k = 255 / a;
        let r = rgba[j] * k, g = rgba[j + 1] * k, b = rgba[j + 2] * k;
        r = r > 255 ? 255 : r; g = g > 255 ? 255 : g; b = b > 255 ? 255 : b;
        out[i] = paletteRate(r | 0, g | 0, b | 0) * (a / 255);
      }
    }
  }

  /* display color for a quantized byte: the ramp of the Radar layer (js/radar-smooth-worker.js RAIN_SHOW and its opacity curve), so the forecast picture
     reads exactly like the radar picture it continues: green is light rain, red is heavy. It used the stock blue table until 2026-12-07 (blue is snow in the legend). */
  function displayLUT() {
    const lut = new Uint32Array(256); // ABGR little endian
    const SHOW = [0x8fd97a, 0x4cbb3f, 0x23992c, 0x127a22, 0xf5e23a, 0xffbf1f, 0xff8c00, 0xff5a00, 0xe01b12, 0xa8070b, 0xff74d4, 0xf23cc4, 0xd010b0, 0xa0009a, 0x6e0080];
    const smooth = (x0, x1, x) => { const t = Math.max(0, Math.min(1, (x - x0) / (x1 - x0))); return t * t * (3 - 2 * t); };
    for (let v = 1; v < 256; v++) {
      const dbz = v / 2 - 32; if (dbz < 10) { lut[v] = 0; continue; } // only what the Radar layer shows
      const pos = (dbz - 12) / 5, k = Math.max(0, Math.min(SHOW.length - 1, Math.floor(pos))), k2 = Math.min(SHOW.length - 1, k + 1), t = Math.max(0, Math.min(1, pos - k));
      const ch = (sh) => Math.round(((SHOW[k] >> sh) & 255) * (1 - t) + ((SHOW[k2] >> sh) & 255) * t);
      const al = Math.round(255 * (0.62 + 0.36 * smooth(10, 40, dbz)));
      lut[v] = ((al << 24) | (ch(0) << 16) | (ch(8) << 8) | ch(16)) >>> 0;
    }
    return lut;
  }

  /* ---------- PNG reader (8-bit and palette PNGs, the two kinds LibreWXR sends) ---------- */
  async function inflate(bytes) {
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream("deflate"));
    return new Uint8Array(await new Response(stream).arrayBuffer());
  }
  async function decodePNG(buf) {
    const d = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
    const dv = new DataView(d.buffer, d.byteOffset, d.byteLength);
    if (d[0] !== 0x89 || d[1] !== 0x50) throw new Error("not a PNG");
    let p = 8, w = 0, h = 0, bd = 8, ct = 6, il = 0, plte = null, trns = null; const idat = []; let total = 0;
    while (p + 8 <= d.length) {
      const len = dv.getUint32(p), type = String.fromCharCode(d[p + 4], d[p + 5], d[p + 6], d[p + 7]), s = p + 8;
      if (type === "IHDR") { w = dv.getUint32(s); h = dv.getUint32(s + 4); bd = d[s + 8]; ct = d[s + 9]; il = d[s + 12]; }
      else if (type === "PLTE") plte = d.subarray(s, s + len);
      else if (type === "tRNS") trns = d.subarray(s, s + len);
      else if (type === "IDAT") { idat.push(d.subarray(s, s + len)); total += len; }
      else if (type === "IEND") break;
      p = s + len + 4;
    }
    if (il || bd === 16) throw new Error("unsupported PNG");
    const comp = new Uint8Array(total); let o = 0; for (const c of idat) { comp.set(c, o); o += c.length; }
    const raw = await inflate(comp);
    const ch = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 }[ct], bits = ch * bd, bpp = Math.max(1, bits >> 3), stride = Math.ceil(w * bits / 8);
    const img = new Uint8Array(h * stride);
    for (let y = 0; y < h; y++) {
      const ft = raw[y * (stride + 1)], src = y * (stride + 1) + 1, dst = y * stride, up = dst - stride;
      for (let x = 0; x < stride; x++) {
        const cur = raw[src + x], a = x >= bpp ? img[dst + x - bpp] : 0, b = y ? img[up + x] : 0;
        let v;
        switch (ft) {
          case 0: v = cur; break;
          case 1: v = cur + a; break;
          case 2: v = cur + b; break;
          case 3: v = cur + ((a + b) >> 1); break;
          default: { const c = x >= bpp && y ? img[up + x - bpp] : 0, pp = a + b - c, pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c); v = cur + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); }
        }
        img[dst + x] = v & 255;
      }
    }
    const rgba = new Uint8Array(w * h * 4);
    if (ct === 6) rgba.set(img);
    else if (ct === 2) for (let i = 0; i < w * h; i++) { rgba[i * 4] = img[i * 3]; rgba[i * 4 + 1] = img[i * 3 + 1]; rgba[i * 4 + 2] = img[i * 3 + 2]; rgba[i * 4 + 3] = 255; }
    else if (ct === 0 || ct === 4) for (let i = 0; i < w * h; i++) { const g = img[i * ch]; rgba[i * 4] = rgba[i * 4 + 1] = rgba[i * 4 + 2] = g; rgba[i * 4 + 3] = ct === 4 ? img[i * 2 + 1] : 255; }
    else if (ct === 3) {
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const bit = x * bd, idx = bd === 8 ? img[y * stride + x] : (img[y * stride + (bit >> 3)] >> (8 - bd - (bit & 7))) & ((1 << bd) - 1), i = (y * w + x) * 4;
        rgba[i] = plte[idx * 3]; rgba[i + 1] = plte[idx * 3 + 1]; rgba[i + 2] = plte[idx * 3 + 2]; rgba[i + 3] = trns && idx < trns.length ? trns[idx] : 255;
      }
    } else throw new Error("unsupported PNG color type");
    return { width: w, height: h, rgba };
  }

  /* ---------- Web Mercator ---------- */
  const worldPx = (z) => TS * Math.pow(2, z);
  function lngLatToWorld(lng, lat, z) {
    const s = worldPx(z), x = (lng + 180) / 360 * s, la = Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI / 180;
    return { x, y: (1 - Math.log(Math.tan(la) + 1 / Math.cos(la)) / Math.PI) / 2 * s };
  }
  function worldToLngLat(x, y, z) {
    const s = worldPx(z), n = Math.PI - 2 * Math.PI * y / s;
    return { lng: x / s * 360 - 180, lat: 180 / Math.PI * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))) };
  }
  /* The tiles to use for the visible area: the zoom is the map's (at most zMax), lowered until at most maxTiles tiles cover the area plus a margin for rain coming in from outside. */
  function planDomain(b, zoom, cfg) {
    cfg = cfg || CFG;
    for (let z = Math.min(cfg.zMax, Math.max(0, Math.floor(zoom))); z >= 0; z--) {
      for (const pad of [0.5, 0.25, 0.1, 0]) {
        const a = lngLatToWorld(b.west, b.north, z), c = lngLatToWorld(b.east, b.south, z), n = Math.pow(2, z);
        const w = c.x - a.x, h = c.y - a.y;
        const x0 = Math.max(0, Math.floor((a.x - w * pad) / TS)), x1 = Math.min(n - 1, Math.floor((c.x + w * pad) / TS));
        const y0 = Math.max(0, Math.floor((a.y - h * pad) / TS)), y1 = Math.min(n - 1, Math.floor((c.y + h * pad) / TS));
        const nx = x1 - x0 + 1, ny = y1 - y0 + 1;
        if (nx * ny <= cfg.maxTiles) return { z, x0, y0, nx, ny };
      }
    }
    return { z: 0, x0: 0, y0: 0, nx: 1, ny: 1 };
  }
  /* km per working-grid cell at a latitude */
  const kmPerCell = (z, ds, lat) => 40075.017 * Math.cos(lat * Math.PI / 180) / worldPx(z) * ds;

  /* ---------- fields ---------- */
  function newField(dom, ds) { const W = dom.nx * TS / ds, H = dom.ny * TS / ds; return { W, H, data: new Float32Array(W * H) }; }
  /* paste one decoded tile (rain rates, 512 x 512) into the mosaic, averaging ds x ds blocks */
  function pasteTile(field, rates, tx, ty, ds) {
    const n = TS / ds, W = field.W, inv = 1 / (ds * ds), ox = tx * n, oy = ty * n;
    for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
      let s = 0; for (let j = 0; j < ds; j++) { const r = ((y * ds + j) * TS) + x * ds; for (let i = 0; i < ds; i++) s += rates[r + i]; }
      field.data[(oy + y) * W + ox + x] = s * inv;
    }
  }
  const tileUrls = (tpl, dom) => { const out = []; for (let ty = 0; ty < dom.ny; ty++) for (let tx = 0; tx < dom.nx; tx++) out.push({ tx, ty, url: tpl.replace("{z}", dom.z).replace("{x}", dom.x0 + tx).replace("{y}", dom.y0 + ty) }); return out; };

  /* ---------- motion field ---------- */
  const toF = (rate) => (rate > 0.02 ? Math.max(0, 23.01 + 16 * Math.log10(rate)) : 0); // reflectivity-like, 0 = no echo
  function halve(src, w, h) {
    const w2 = w >> 1, h2 = h >> 1, out = new Float32Array(w2 * h2);
    for (let y = 0; y < h2; y++) for (let x = 0; x < w2; x++) { const i = (2 * y) * w + 2 * x; out[y * w2 + x] = (src[i] + src[i + 1] + src[i + w] + src[i + w + 1]) * 0.25; }
    return { data: out, w: w2, h: h2 };
  }
  /* cost of moving the block centred on (cx,cy) of the newest frames back by (dx,dy), over every consecutive pair; null when too little overlaps */
  function blockCost(pairs, w, h, cx, cy, hb, dx, dy) {
    const x0 = Math.max(0, cx - hb), x1 = Math.min(w, cx + hb), y0 = Math.max(0, cy - hb), y1 = Math.min(h, cy + hb);
    let sum = 0, cnt = 0;
    for (let k = 0; k < pairs.length; k++) {
      const prev = pairs[k][0], cur = pairs[k][1];
      for (let y = y0; y < y1; y++) {
        const py = y - dy; if (py < 0 || py >= h) continue;
        for (let x = x0; x < x1; x++) { const px = x - dx; if (px < 0 || px >= w) continue; const d = cur[y * w + x] - prev[py * w + px]; sum += d * d; cnt++; }
      }
    }
    return cnt < 0.5 * (2 * hb) * (2 * hb) * pairs.length ? Infinity : sum / cnt;
  }
  /* search window around a guess per node; returns costs so the caller can refine sub-pixel */
  function matchLevel(pyr, lvl, nodes, hb, range, guess, wetMin) {
    const w = pyr[0][lvl].w, h = pyr[0][lvl].h, pairs = [];
    for (let k = 1; k < pyr.length; k++) pairs.push([pyr[k - 1][lvl].data, pyr[k][lvl].data]);
    const scale = 1 << lvl, res = [];
    for (const nd of nodes) {
      const cx = Math.round(nd.x / scale), cy = Math.round(nd.y / scale);
      // wet share of the block in the newest frame
      let wet = 0, tot = 0; const cur = pyr[pyr.length - 1][lvl].data;
      for (let y = Math.max(0, cy - hb); y < Math.min(h, cy + hb); y++) for (let x = Math.max(0, cx - hb); x < Math.min(w, cx + hb); x++) { tot++; if (cur[y * w + x] > 0) wet++; }
      const o = { wet: tot ? wet / tot : 0, ok: false, dx: 0, dy: 0, cost: Infinity };
      res.push(o);
      if (o.wet < wetMin) continue;
      const g = guess ? guess(nd) : { dx: 0, dy: 0 }, gx = Math.round(g.dx), gy = Math.round(g.dy);
      const costs = new Float32Array((2 * range + 1) * (2 * range + 1)).fill(Infinity);
      let best = Infinity, bi = -1;
      for (let j = -range; j <= range; j++) for (let i = -range; i <= range; i++) {
        let c = blockCost(pairs, w, h, cx, cy, hb, gx + i, gy + j);
        if (c < Infinity) c += 0.02 * ((gx + i) * (gx + i) + (gy + j) * (gy + j)) * 0.01; // tiny pull toward standing still when the picture is ambiguous
        costs[(j + range) * (2 * range + 1) + i + range] = c;
        if (c < best) { best = c; bi = (j + range) * (2 * range + 1) + i + range; }
      }
      if (bi < 0) continue;
      const bj = Math.floor(bi / (2 * range + 1)) - range, bx = (bi % (2 * range + 1)) - range;
      let sx = 0, sy = 0; const W2 = 2 * range + 1, at = (i, j) => costs[(j + range) * W2 + i + range];
      if (Math.abs(bx) < range) { const a = at(bx - 1, bj), b = at(bx, bj), c = at(bx + 1, bj); const den = a - 2 * b + c; if (isFinite(den) && den > 1e-9) sx = Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)); }
      if (Math.abs(bj) < range) { const a = at(bx, bj - 1), b = at(bx, bj), c = at(bx, bj + 1); const den = a - 2 * b + c; if (isFinite(den) && den > 1e-9) sy = Math.max(-0.5, Math.min(0.5, 0.5 * (a - c) / den)); }
      o.ok = true; o.dx = gx + bx + sx; o.dy = gy + bj + sy; o.cost = best;
    }
    return res;
  }
  /* The motion field of a list of rate fields (oldest first, 10 minutes apart): lattice vx, vy in working-grid cells per minute. */
  function estimateFlow(fields, W, H, cfg) {
    cfg = cfg || CFG;
    fields = fields.slice(-(cfg.flowFrames || 3));
    const LS = cfg.latticePx, cols = Math.ceil((W - 1) / LS) + 1, rows = Math.ceil((H - 1) / LS) + 1;
    const pyr = fields.map((f) => { const l0 = { data: Float32Array.from(f, toF), w: W, h: H }, l1 = halve(l0.data, W, H), l2 = halve(l1.data, l1.w, l1.h); return [l0, l1, l2]; });
    const nodes = []; for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) nodes.push({ x: i * LS, y: j * LS, i, j });
    // level 2 (1/4 resolution): block 16 wide, +-5 cells; level 1: block 32 wide, +-2 around twice the coarse answer
    const c2 = matchLevel(pyr, 2, nodes, 8, 5, null, 0.08);
    const idx = new Map(nodes.map((n, k) => [n, k]));
    const c1 = matchLevel(pyr, 1, nodes, 16, 2, (n) => { const r = c2[idx.get(n)]; return r.ok ? { dx: r.dx * 2, dy: r.dy * 2 } : { dx: 0, dy: 0 }; }, 0.08);
    const n = nodes.length, vx = new Float32Array(n), vy = new Float32Array(n), valid = new Uint8Array(n);
    let nValid = 0, costSum = 0;
    for (let k = 0; k < n; k++) if (c1[k].ok && c2[k].ok) { vx[k] = c1[k].dx * 2; vy[k] = c1[k].dy * 2; valid[k] = 1; nValid++; costSum += c1[k].cost; } // level-1 cells are 2 working cells
    const wetw = c1.map((r) => r.wet);
    // outliers: a node that disagrees with the median of its valid neighbours by a lot is dropped
    const med = (a) => { a.sort((p, q) => p - q); return a[a.length >> 1]; };
    const drop = [];
    for (let k = 0; k < n; k++) {
      if (!valid[k]) continue;
      const nd = nodes[k], ax = [], ay = [];
      for (let dj = -2; dj <= 2; dj++) for (let di = -2; di <= 2; di++) { const i = nd.i + di, j = nd.j + dj; if ((di || dj) && i >= 0 && j >= 0 && i < cols && j < rows && valid[j * cols + i]) { ax.push(vx[j * cols + i]); ay.push(vy[j * cols + i]); } }
      if (ax.length >= 4) { const mx = med(ax), my = med(ay); if (Math.hypot(vx[k] - mx, vy[k] - my) > 3 + 0.5 * Math.hypot(mx, my)) drop.push(k); }
    }
    for (const k of drop) { valid[k] = 0; nValid--; }
    // global fallback: wetness-weighted mean of the valid nodes
    let gx = 0, gy = 0, gw = 0; for (let k = 0; k < n; k++) if (valid[k]) { gx += vx[k] * wetw[k]; gy += vy[k] * wetw[k]; gw += wetw[k]; }
    gx = gw ? gx / gw : 0; gy = gw ? gy / gw : 0;
    // fill the rest by repeated neighbour averaging, then a light smooth
    const fx = Float32Array.from(vx), fy = Float32Array.from(vy), known = Uint8Array.from(valid);
    for (let k = 0; k < n; k++) if (!known[k]) { fx[k] = gx; fy[k] = gy; }
    for (let it = 0; it < 40; it++) {
      const nx = Float32Array.from(fx), ny = Float32Array.from(fy);
      for (let k = 0; k < n; k++) {
        if (known[k]) continue; const nd = nodes[k]; let sx = 0, sy = 0, c = 0;
        for (const [di, dj] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const i = nd.i + di, j = nd.j + dj; if (i >= 0 && j >= 0 && i < cols && j < rows) { sx += fx[j * cols + i]; sy += fy[j * cols + i]; c++; } }
        nx[k] = (sx + gx * 0.02) / (c + 0.02); ny[k] = (sy + gy * 0.02) / (c + 0.02);
      }
      fx.set(nx); fy.set(ny);
    }
    for (let pass = 0; pass < (cfg.flowSmooth == null ? 2 : cfg.flowSmooth); pass++) {
      const sx = Float32Array.from(fx), sy = Float32Array.from(fy);
      for (let k = 0; k < n; k++) {
        const nd = nodes[k]; let ax = 0, ay = 0, wsum = 0;
        for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) { const i = nd.i + di, j = nd.j + dj; if (i < 0 || j < 0 || i >= cols || j >= rows) continue; const w = (di ? 1 : 2) * (dj ? 1 : 2) * (known[j * cols + i] ? 1 : 0.4); ax += sx[j * cols + i] * w; ay += sy[j * cols + i] * w; wsum += w; }
        fx[k] = ax / wsum; fy[k] = ay / wsum;
      }
    }
    const k10 = 1 / 10; // per 10 minutes -> per minute
    for (let k = 0; k < n; k++) { fx[k] *= k10; fy[k] *= k10; }
    return { LS, cols, rows, vx: fx, vy: fy, known, quality: { nodes: n, matched: nValid, share: nValid / n, rms: nValid ? Math.sqrt(costSum / nValid) : null, globalVx: gx * k10, globalVy: gy * k10 } };
  }
  function flowAt(flow, x, y) {
    let gx = x / flow.LS, gy = y / flow.LS; gx = gx < 0 ? 0 : gx > flow.cols - 1 ? flow.cols - 1 : gx; gy = gy < 0 ? 0 : gy > flow.rows - 1 ? flow.rows - 1 : gy;
    let i = gx | 0, j = gy | 0; if (i >= flow.cols - 1) i = flow.cols - 2; if (j >= flow.rows - 1) j = flow.rows - 2; if (i < 0) i = 0; if (j < 0) j = 0;
    const fx = gx - i, fy = gy - j, k = j * flow.cols + i, c = flow.cols;
    const m = (a) => (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + c] * (1 - fx) + a[k + c + 1] * fx) * fy;
    return [m(flow.vx), m(flow.vy)];
  }

  /* ---------- advection ---------- */
  /* origin lattices: for each lead (minutes, ascending) the position, in working-grid cells, that the air at each lattice node came from. */
  function originLattices(flow, leads) {
    const { LS, cols, rows } = flow, n = cols * rows;
    let ox = new Float32Array(n), oy = new Float32Array(n);
    for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) { ox[j * cols + i] = i * LS; oy[j * cols + i] = j * LS; }
    const maxX = (cols - 1) * LS, maxY = (rows - 1) * LS;
    const samp = (a, x, y) => {
      let gx = x / LS, gy = y / LS; gx = gx < 0 ? 0 : gx > cols - 1 ? cols - 1 : gx; gy = gy < 0 ? 0 : gy > rows - 1 ? rows - 1 : gy;
      let i = gx | 0, j = gy | 0; if (i >= cols - 1) i = cols - 2; if (j >= rows - 1) j = rows - 2;
      const fx = gx - i, fy = gy - j, k = j * cols + i;
      return (a[k] * (1 - fx) + a[k + 1] * fx) * (1 - fy) + (a[k + cols] * (1 - fx) + a[k + cols + 1] * fx) * fy;
    };
    const out = []; let t = 0;
    for (const lead of leads) {
      while (t < lead - 1e-9) {
        const dt = Math.min(5, lead - t), nx = new Float32Array(n), ny = new Float32Array(n);
        for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
          const k = j * cols + i, px = i * LS, py = j * LS;
          let v = flowAt(flow, px, py), qx = px - v[0] * dt * 0.5, qy = py - v[1] * dt * 0.5;
          v = flowAt(flow, qx, qy); qx = px - v[0] * dt; qy = py - v[1] * dt;
          qx = qx < 0 ? 0 : qx > maxX ? maxX : qx; qy = qy < 0 ? 0 : qy > maxY ? maxY : qy;
          nx[k] = samp(ox, qx, qy); ny[k] = samp(oy, qx, qy);
        }
        ox = nx; oy = ny; t += dt;
      }
      out.push({ lead, ox: Float32Array.from(ox), oy: Float32Array.from(oy) });
    }
    return out;
  }
  function boxBlur(a, W, H, r) {
    if (r < 1) return a;
    const tmp = new Float32Array(a.length), inv = 1 / (2 * r + 1);
    for (let pass = 0; pass < 2; pass++) {
      for (let y = 0; y < H; y++) { // horizontal
        let s = 0; const o = y * W; for (let x = -r; x <= r; x++) s += a[o + Math.min(W - 1, Math.max(0, x))];
        for (let x = 0; x < W; x++) { tmp[o + x] = s * inv; s += a[o + Math.min(W - 1, x + r + 1)] - a[o + Math.max(0, x - r)]; }
      }
      for (let x = 0; x < W; x++) { // vertical
        let s = 0; for (let y = -r; y <= r; y++) s += tmp[Math.min(H - 1, Math.max(0, y)) * W + x];
        for (let y = 0; y < H; y++) { a[y * W + x] = s * inv; s += tmp[Math.min(H - 1, y + r + 1) * W + x] - tmp[Math.max(0, y - r) * W + x]; }
      }
    }
    return a;
  }
  const sigmaKm = (leadMin, cfg) => (cfg || CFG).sigmaKm0 + (cfg || CFG).sigmaKmPerMin * leadMin;
  /* Advect the newest field to each lead (minutes from the newest frame). Returns Float32 rain-rate fields; unknown cells (the air came from outside the area) are marked in mask. */
  function advect(latest, W, H, flow, leads, opts) {
    opts = opts || {}; const cfg = opts.cfg || CFG, lat = opts.lat || 0, z = opts.z || 5, ds = opts.ds || cfg.ds;
    const lats = originLattices(flow, leads), LS = flow.LS, cols = flow.cols, res = [];
    const kmCell = kmPerCell(z, ds, lat);
    for (const L of lats) {
      const out = new Float32Array(W * H), mask = new Uint8Array(W * H), decay = opts.decay === false ? 1 : Math.exp(-L.lead / cfg.decayMin);
      for (let y = 0; y < H; y++) {
        let gy = y / LS, j = gy | 0; if (j > flow.rows - 2) j = flow.rows - 2; const fy = gy - j;
        for (let x = 0; x < W; x++) {
          let gx = x / LS, i = gx | 0; if (i > cols - 2) i = cols - 2; const fx = gx - i, k = j * cols + i;
          const w00 = (1 - fx) * (1 - fy), w10 = fx * (1 - fy), w01 = (1 - fx) * fy, w11 = fx * fy;
          const sx = L.ox[k] * w00 + L.ox[k + 1] * w10 + L.ox[k + cols] * w01 + L.ox[k + cols + 1] * w11;
          const sy = L.oy[k] * w00 + L.oy[k + 1] * w10 + L.oy[k + cols] * w01 + L.oy[k + cols + 1] * w11;
          if (sx < 0 || sy < 0 || sx > W - 1 || sy > H - 1) continue;
          const x0 = sx | 0, y0 = sy | 0, x1 = x0 + 1 < W ? x0 + 1 : x0, y1 = y0 + 1 < H ? y0 + 1 : y0, ax = sx - x0, ay = sy - y0;
          out[y * W + x] = ((latest[y0 * W + x0] * (1 - ax) + latest[y0 * W + x1] * ax) * (1 - ay) + (latest[y1 * W + x0] * (1 - ax) + latest[y1 * W + x1] * ax) * ay) * decay;
          mask[y * W + x] = 1;
        }
      }
      if (opts.blur !== false) boxBlur(out, W, H, Math.round(sigmaKm(L.lead, cfg) / kmCell * 0.8));
      res.push({ lead: L.lead, rate: out, mask });
    }
    return res;
  }

  /* ---------- point timeline ---------- */
  /* Rain at one spot for the next horizon minutes, one value per minute. x,y are working-grid cells. lag = minutes between the newest observed frame and now. */
  function pointSeries(model, x, y, cfg) {
    cfg = cfg || CFG;
    const { W, H, latest, flow } = model, kmCell = kmPerCell(model.z, model.ds, model.lat), N = cfg.horizonMin, lag = model.lag || 0;
    const bil = (px, py) => {
      if (px < 0 || py < 0 || px > W - 1 || py > H - 1) return -1; // outside the area we know
      const x0 = px | 0, y0 = py | 0, x1 = x0 + 1 < W ? x0 + 1 : x0, y1 = y0 + 1 < H ? y0 + 1 : y0, ax = px - x0, ay = py - y0;
      return (latest[y0 * W + x0] * (1 - ax) + latest[y0 * W + x1] * ax) * (1 - ay) + (latest[y1 * W + x0] * (1 - ax) + latest[y1 * W + x1] * ax) * ay;
    };
    const ring = [[0, 0, 4]]; for (let a = 0; a < 8; a++) ring.push([Math.cos(a * Math.PI / 4), Math.sin(a * Math.PI / 4), 1]);
    const rate = new Float32Array(N + 1), chance = new Float32Array(N + 1), known = new Uint8Array(N + 1);
    for (let m = 0; m <= N; m++) {
      const tau = lag + m, steps = Math.max(1, Math.ceil(tau)), dt = tau / steps;
      let px = x, py = y;
      for (let s = 0; s < steps; s++) { let v = flowAt(flow, px, py); const qx = px - v[0] * dt * 0.5, qy = py - v[1] * dt * 0.5; v = flowAt(flow, qx, qy); px -= v[0] * dt; py -= v[1] * dt; }
      const sig = sigmaKm(tau, cfg) / kmCell * 0.8, decay = Math.exp(-tau / cfg.decayMin);
      let sum = 0, wet = 0, wt = 0, ok = 0;
      for (const [dx, dy, w] of ring) {
        const r = dx === 0 && dy === 0 ? bil(px, py) : bil(px + dx * sig, py + dy * sig);
        if (r < 0) continue; ok += w;
        const rr = r * decay; sum += rr * w; if (rr >= cfg.wetRate) wet += w;
      }
      for (const [dx, dy, w] of ring) wt += w;
      known[m] = ok >= 0.5 * wt ? 1 : 0;
      rate[m] = ok ? sum / ok : 0; chance[m] = ok ? wet / ok : 0;
    }
    return { rate, chance, known, lag };
  }
  const intensityWord = (r) => (r >= 50 ? "violent" : r >= 7.6 ? "heavy" : r >= 2.5 ? "moderate" : r >= 0.5 ? "light" : "very light");
  /* "Rain starts in 14 min" and friends, from a point series. Rain at a minute = chance of at least wetRate within the uncertainty ring is 50% or more. */
  function summarize(series, cfg) {
    cfg = cfg || CFG; const N = series.rate.length - 1, wet = (m) => series.chance[m] >= 0.5;
    let peak = 0, peakAt = 0; for (let m = 0; m <= N; m++) if (wet(m) && series.rate[m] > peak) { peak = series.rate[m]; peakAt = m; }
    const unk = series.known[0] === 0;
    let kind, minutes = null, text;
    if (unk) { kind = "unknown"; text = "Outside the radar picture here"; }
    else if (wet(0)) {
      let end = -1; for (let m = 1; m <= N; m++) { let dry = true; for (let q = m; q <= Math.min(N, m + 4); q++) if (wet(q)) { dry = false; break; } if (dry) { end = m; break; } }
      if (end < 0) { kind = "continues"; text = "Raining now, no end in the next 2 h"; }
      else { kind = "ends"; minutes = end; text = "Raining now, ends in " + fmtMin(end); }
    } else {
      let start = -1; for (let m = 1; m <= N; m++) if (wet(m) && (m === N || wet(m + 1))) { start = m; break; }
      if (start < 0) { kind = "dry"; text = "Dry for 2 h+"; } else { kind = "starts"; minutes = start; text = "Rain starts in " + fmtMin(start); }
    }
    // a gap inside a shower: rain stops and returns
    return { kind, minutes, text, peak, peakAt, peakWord: peak ? intensityWord(peak) : "", timing: minutes != null ? timingMargin(minutes) : 0 };
  }
  const fmtMin = (m) => (m >= 60 ? Math.floor(m / 60) + " h" + (m % 60 >= 3 ? " " + Math.round((m % 60) / 5) * 5 + " min" : "") : m + " min");
  /* +- minutes on a start/end time: 4 min plus 0.4 per minute of lead, at most 30. Matches the 80th percentile of the timing error measured on the hindcast
     (predicted starts 10-30 min ahead: 80% within 12 min; 30-60 min ahead: within 24 min; observed frames are 10 min apart); see research/nowcast-notes.md */
  const timingMargin = (lead) => Math.min(30, Math.round(4 + 0.4 * lead));
  /* confidence words for a lead time, nudged down when the motion field was weak */
  function confidence(leadMin, flowQuality) {
    let level = leadMin <= 30 ? 2 : leadMin <= 60 ? 1 : 0;
    if (flowQuality && flowQuality.share < 0.15) level = Math.max(0, level - 1);
    return ["low", "fair", "good"][level];
  }

  /* ---------- the whole build: tiles in, model out ---------- */
  async function mapLimit(items, limit, fn) { const out = new Array(items.length); let next = 0; await Promise.all(Array.from({ length: Math.min(limit, items.length) }, async () => { while (next < items.length) { const k = next++; out[k] = await fn(items[k], k); } })); return out; }
  async function loadField(dom, ds, tpl, scheme, getBytes) {
    const field = newField(dom, ds), tiles = tileUrls(tpl, dom); let missing = 0; const rates = new Float32Array(TS * TS);
    const decoded = await mapLimit(tiles, 6, async (t) => { try { const bytes = await getBytes(t.url); return bytes ? await decodePNG(bytes) : null; } catch (e) { return null; } });
    decoded.forEach((img, k) => { if (!img || img.width !== TS || img.height !== TS) { missing++; return; } rgbaToRate(img.rgba, rates, scheme); pasteTile(field, rates, tiles[k].tx, tiles[k].ty, ds); });
    field.missing = missing; return field;
  }
  /* params: { dom:{z,x0,y0,nx,ny}, frames:[{time,tpl}] oldest..newest observed, nowSec, scheme, ds }; io: { getBytes(url) -> Promise<Uint8Array|null>, progress(p, text) } */
  async function build(params, io) {
    const cfg = Object.assign({}, CFG, params.cfg || {}), dom = params.dom, ds = params.ds || cfg.ds, scheme = params.scheme || cfg.scheme, fields = [];
    let missing = 0;
    for (let k = 0; k < params.frames.length; k++) {
      io.progress && io.progress(0.05 + 0.6 * k / params.frames.length, "Loading radar " + (k + 1) + "/" + params.frames.length);
      const f = await loadField(dom, ds, params.frames[k].tpl, scheme, io.getBytes); missing += f.missing; fields.push(f);
    }
    const W = fields[0].W, H = fields[0].H, latest = fields[fields.length - 1].data;
    io.progress && io.progress(0.7, "Finding the motion");
    const flow = estimateFlow(fields.map((f) => f.data), W, H, cfg);
    const lat0 = worldToLngLat(0, (dom.y0 + dom.ny / 2) * TS, dom.z).lat;
    const lagMin = Math.max(0, ((params.nowSec || params.frames[params.frames.length - 1].time) - params.frames[params.frames.length - 1].time) / 60);
    const leads = []; for (let m = 0; m <= cfg.horizonMin; m += cfg.stepMin) leads.push(lagMin + m);
    io.progress && io.progress(0.8, "Moving the rain");
    const fr = advect(latest, W, H, flow, leads, { cfg, lat: lat0, z: dom.z, ds });
    const frames = fr.map((f) => { const q = new Uint8Array(W * H); for (let i = 0; i < q.length; i++) q[i] = quant(f.rate[i]); return q; });
    return { dom, ds, scheme, W, H, z: dom.z, lat: lat0, lag: lagMin, leadsMin: leads, latest: Float32Array.from(latest), flow, frames, missing, times: params.frames.map((f) => f.time), tileCount: dom.nx * dom.ny };
  }

  /* ---------- skill scores (hindcast) ---------- */
  /* fields: rate fields 10 minutes apart, oldest first. For every origin i with two frames behind it, forecast i+k steps and compare with what happened. */
  function hindcast(fields, W, H, opts) {
    opts = opts || {}; const cfg = Object.assign({}, CFG, opts.cfg || {}), steps = opts.steps || [1, 2, 3, 4, 5, 6], thr = opts.thresholds || [0.15, 0.65]; // 10 and 20 dBZ
    const out = {}; const kmCell = kmPerCell(opts.z || 5, opts.ds || cfg.ds, opts.lat || 0);
    const acc = (name) => ({ name, hit: thr.map(() => 0), miss: thr.map(() => 0), fa: thr.map(() => 0), cn: thr.map(() => 0), sx: 0, sy: 0, sxx: 0, syy: 0, sxy: 0, n: 0, fsum: 0, osum: 0 });
    const flowsUsed = [];
    for (let i = cfg.flowFrames - 1; i < fields.length; i++) {
      const maxK = Math.max(...steps), avail = steps.filter((k) => i + k < fields.length); if (!avail.length) continue;
      const flow = estimateFlow(fields.slice(0, i + 1), W, H, cfg); flowsUsed.push(flow.quality);
      const variants = { persistence: null, nowcast: { blur: false, decay: false }, nowcast_decay: { blur: false, decay: true }, nowcast_blur: { blur: true, decay: true } };
      const leads = avail.map((k) => k * 10);
      const pre = {}; for (const v of Object.keys(variants)) if (variants[v]) pre[v] = advect(fields[i], W, H, flow, leads, { cfg, z: opts.z || 5, lat: opts.lat || 0, ds: opts.ds || cfg.ds, blur: variants[v].blur, decay: variants[v].decay });
      avail.forEach((k, ki) => {
        const obs = fields[i + k], mask = pre.nowcast[ki].mask;
        for (const v of Object.keys(variants)) {
          const key = v + "@" + k * 10; out[key] = out[key] || acc(key); const a = out[key], f = v === "persistence" ? fields[i] : pre[v][ki].rate;
          for (let c = 0; c < W * H; c++) {
            if (!mask[c]) continue;
            const o = obs[c], p = f[c];
            for (let t = 0; t < thr.length; t++) { const of = o >= thr[t], pf = p >= thr[t]; if (of && pf) a.hit[t]++; else if (of) a.miss[t]++; else if (pf) a.fa[t]++; else a.cn[t]++; }
            const ox = Math.max(0, rateToDbz(o)), px = Math.max(0, rateToDbz(p));
            a.sx += ox; a.sy += px; a.sxx += ox * ox; a.syy += px * px; a.sxy += ox * px; a.n++; a.fsum += p; a.osum += o;
          }
        }
      });
    }
    const rows = [];
    for (const key of Object.keys(out)) {
      const a = out[key], [v, lead] = key.split("@"), r = { variant: v, lead: Number(lead), n: a.n, thresholds: thr, csi: [], pod: [], far: [], bias: [], rateBias: a.osum ? a.fsum / a.osum : null };
      for (let t = 0; t < thr.length; t++) { const h = a.hit[t], m = a.miss[t], f = a.fa[t]; r.csi.push(h + m + f ? h / (h + m + f) : null); r.pod.push(h + m ? h / (h + m) : null); r.far.push(h + f ? f / (h + f) : null); r.bias.push(h + m ? (h + f) / (h + m) : null); }
      const mx = a.sx / a.n, my = a.sy / a.n, vx = a.sxx / a.n - mx * mx, vy = a.syy / a.n - my * my; r.pearson = vx > 0 && vy > 0 ? (a.sxy / a.n - mx * my) / Math.sqrt(vx * vy) : null;
      rows.push(r);
    }
    rows.sort((p, q) => p.lead - q.lead || p.variant.localeCompare(q.variant));
    return { rows, flows: flowsUsed, kmCell };
  }

  const API = { CFG, dbzToRate, rateToDbz, quant, unquantRate, displayLUT, decodePNG, rgbaToRate, lngLatToWorld, worldToLngLat, planDomain, kmPerCell, tileUrls, newField, pasteTile, loadField, estimateFlow, flowAt, originLattices, advect, boxBlur, pointSeries, summarize, confidence, timingMargin, intensityWord, build, hindcast, sigmaKm, paletteRate };
  if (typeof module !== "undefined" && module.exports) module.exports = API; else root.NowcastMath = API;
})(typeof self !== "undefined" ? self : this);
