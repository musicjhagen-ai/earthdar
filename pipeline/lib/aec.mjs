/* Pure-JS AEC / CCSDS 121.0-B-3 (Rice) decoder for GRIB2 data representation template 5.42 ("CCSDS recommended lossless compression"),
   the packing ECMWF's open data uses. No dependencies, runs in Node and in Cloudflare Workers.
   Written from the CCSDS 121.0-B-3 standard (adaptive entropy coder: split-sample options, zero block, second extension, uncompressed)
   and the flags of libaec as GRIB2 stores them. Checked against ecCodes on real ECMWF messages (see pipeline/README.md, "ECMWF and ICON").
   Not supported: flags AEC_DATA_SIGNED (never used by GRIB2 here) and 17-32 bit samples with LSB byte order (the output here is integers, not bytes). */

export const AEC_DATA_SIGNED = 1, AEC_DATA_MSB = 4, AEC_DATA_PREPROCESS = 8, AEC_RESTRICTED = 16, AEC_PAD_RSI = 32;

/** Decode `n` samples of `bits` bits each. `u8` = the packed bytes (section 7 payload), flags/block (J)/rsi as in the GRIB2 section 5.
    Returns a Uint32Array of the integer samples (before the GRIB2 scaling R, E, D). */
export function aecDecode(u8, start, end, n, bits, flags, J, rsi) {
  if (flags & AEC_DATA_SIGNED) throw new Error("AEC: signed samples not supported");
  if (bits < 1 || bits > 32) throw new Error("AEC: bad sample size " + bits);
  const pre = !!(flags & AEC_DATA_PREPROCESS), restricted = !!(flags & AEC_RESTRICTED);
  const idLen = bits > 16 ? 5 : bits > 8 ? 4 : restricted && bits <= 4 ? (bits <= 2 ? 1 : 2) : 3;
  const idMax = (1 << idLen) - 1;   // the "uncompressed" id; ids 1 .. idMax-1 are the split options with k = id - 1
  const xmax = bits === 32 ? 0xffffffff : 2 ** bits - 1;
  const out = new Uint32Array(n);

  let pos = start, acc = 0, nacc = 0;   // acc: the not yet used low `nacc` bits (kept below 2^40, so doubles stay exact)
  const read = (k) => {                // 0..32 bits
    while (nacc < k) { if (pos >= end) throw new Error("AEC: ran out of data"); acc = acc * 256 + u8[pos++]; nacc += 8; }
    nacc -= k; const p = 2 ** nacc, v = Math.floor(acc / p); acc -= v * p; return v;
  };
  const unary = () => {                // number of 0 bits before the next 1 bit
    let c = 0;
    for (;;) {
      if (nacc === 0) { if (pos >= end) throw new Error("AEC: ran out of data"); acc = u8[pos++]; nacc = 8; }
      if (acc === 0) { c += nacc; nacc = 0; continue; }
      const lz = Math.clz32(acc) - (32 - nacc);   // zeros above the first 1 bit inside the nacc valid bits
      c += lz; nacc -= lz + 1; acc -= 2 ** nacc; // drop the zeros and the 1 (acc has that 1 as its top bit)
      return c;
    }
  };

  const rsiSamples = rsi * J;
  let o = 0;
  while (o < n) {
    // one RSI (reference sample interval): rsi blocks of J samples, byte alignment only after it when PAD_RSI is set
    const rsiEnd = Math.min(n, o + rsiSamples), rsiStart = o;
    let blockNo = 0, prev = 0;
    const emit = (d, isRef) => {   // d = coded value; with preprocessing it is the mapped prediction error
      if (o >= n) return;   // padding of the last block
      if (!pre || isRef) { out[o++] = d; prev = d; return; }
      // inverse of the CCSDS mapping, unsigned samples, xmin = 0
      const theta = prev < xmax - prev ? prev : xmax - prev;
      let x;
      if (d <= 2 * theta) x = d & 1 ? prev - (d + 1) / 2 : prev + d / 2;
      else x = theta === prev ? d : xmax - d;
      out[o++] = x; prev = x;
    };
    while (o < rsiEnd) {
      const first = pre && blockNo === 0;            // first block of the RSI carries the reference sample
      const id = read(idLen);
      if (id === 0) {
        if (read(1) === 0) {
          // zero-block option: fs + 1 blocks of zeros (5 = to the end of the 64-block segment, above that one less)
          if (first) emit(read(bits), true);
          let z = unary() + 1;
          if (z === 5) z = 64 - (blockNo % 64); else if (z > 5) z--;
          if (blockNo + z > rsi) z = rsi - blockNo;
          // the first zero block lost one sample to the reference
          let todo = z * J - (first ? 1 : 0);
          while (todo-- > 0 && o < rsiEnd) emit(0, false);
          blockNo += z; continue;
        }
        // second extension: fs encodes a pair of samples
        if (first) emit(read(bits), true);
        let m = J - (first ? 1 : 0), skipFirst = first;   // number of samples to deliver
        const pairs = (J + 1) >> 1;
        let delivered = 0;
        for (let p = 0; p < pairs; p++) {
          const v = unary();
          const ms = Math.floor((Math.sqrt(8 * v + 1) - 1) / 2), b = v - (ms * (ms + 1)) / 2, a = ms - b;
          if (skipFirst) { skipFirst = false; } else if (delivered < m) { emit(a, false); delivered++; }
          if (delivered < m) { emit(b, false); delivered++; }
        }
        blockNo++; continue;
      }
      if (first) emit(read(bits), true);
      const m = J - (first ? 1 : 0);
      if (id === idMax) {
        for (let i = 0; i < m; i++) emit(read(bits), false);
      } else {
        const k = id - 1;
        // all J (or J-1) unary parts first, then the k low bits of each sample
        const fs = new Uint32Array(m);
        for (let i = 0; i < m; i++) fs[i] = unary();
        for (let i = 0; i < m; i++) emit(k ? fs[i] * 2 ** k + read(k) : fs[i], false);
      }
      blockNo++;
    }
    if (flags & AEC_PAD_RSI) { acc = 0; nacc = 0; }   // not used by ECMWF; with PAD_RSI each RSI ends on a byte boundary
    else if (o < n) { /* RSIs follow each other without padding */ }
    if (o === rsiStart) throw new Error("AEC: no progress");
  }
  return out;
}
