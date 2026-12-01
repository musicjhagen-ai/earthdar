/* GOES GLM Level 2 (GLM-L2-LCFA) reader, shared by build-lightning.mjs (Node) and src/lightning.js (Worker cron).
   Data: NOAA/NASA GOES-R GLM, public domain, NOAA Open Data Dissemination on AWS (no key, no account).
   Satellites (checked 2026-11-30 against the S3 listings): GOES-19 = GOES-East (bucket noaa-goes19, -75.2),
   GOES-18 = GOES-West (bucket noaa-goes18, -137.0). noaa-goes16 and noaa-goes17 no longer receive files.
   Decoder: jsfive (public domain, a port of pyfive) + pako (MIT). jsfive does not read the packing attributes of these files,
   so the GOES-R PUG constants are applied here (checked against the data: times fall in -1.6 s ... 19.5 s of the 20 s file). */
import * as hdf5 from "jsfive";

export const SATS = {
  east: { bucket: "noaa-goes19", tag: "G19", lon: -75.2 },
  west: { bucket: "noaa-goes18", tag: "G18", lon: -137.0 },
};
export const PREFIX = "GLM-L2-LCFA/";
const J2000 = 946728000;            // 2000-01-01 12:00:00 UTC in Unix seconds (units of product_time)
const TIME_SCALE = 0.0003814756, TIME_OFFSET = -5;   // flash_time_offset_of_first_event: unsigned 16 bit
export const MAX_REPEAT = 300;
const wrap = (d) => ((((d + 180) % 360) + 360) % 360) - 180;

/** Which satellite sees this longitude best (nearest sub-satellite point). Splits the overlap at about -106 and 74 degrees. */
export function ownerOf(lon) {
  return Math.abs(wrap(lon - SATS.east.lon)) <= Math.abs(wrap(lon - SATS.west.lon)) ? "east" : "west";
}

/** Unix seconds of the start of a file from its key (...s20263342340000_e...). */
export function keyStart(key) {
  const m = /_s(\d{4})(\d{3})(\d{2})(\d{2})(\d{2})\d_e/.exec(key);
  if (!m) return NaN;
  return Date.UTC(+m[1], 0, 1) / 1000 + (+m[2] - 1) * 86400 + +m[3] * 3600 + +m[4] * 60 + +m[5];
}

/** Hour prefixes "GLM-L2-LCFA/YYYY/DDD/HH/" covering [from, to] (Unix seconds). */
export function hourPrefixes(from, to) {
  const out = [];
  for (let t = Math.floor(from / 3600) * 3600; t <= to; t += 3600) {
    const d = new Date(t * 1000), y = d.getUTCFullYear();
    const doy = Math.floor((Date.UTC(y, d.getUTCMonth(), d.getUTCDate()) - Date.UTC(y, 0, 1)) / 864e5) + 1;
    out.push(PREFIX + y + "/" + String(doy).padStart(3, "0") + "/" + String(d.getUTCHours()).padStart(2, "0") + "/");
  }
  return out;
}

async function fetchRetry(url, tries = 3) {
  let err;
  for (let i = 0; i < tries; i++) {
    try { const r = await fetch(url); if (r.ok) return r; err = new Error(r.status + " " + url); if (r.status === 404) break; } catch (e) { err = e; }
    await new Promise((r) => setTimeout(r, 300 * (i + 1)));
  }
  throw err;
}

/** Keys (sorted) of files that start after `fromEpoch` and, when given, sort after `afterKey`. */
export async function listKeys(sat, fromEpoch, toEpoch, afterKey) {
  const keys = [];
  for (const prefix of hourPrefixes(fromEpoch, toEpoch)) {
    let token = "";
    do {
      const url = "https://" + SATS[sat].bucket + ".s3.amazonaws.com/?list-type=2&prefix=" + prefix + (afterKey && afterKey.startsWith(prefix) ? "&start-after=" + encodeURIComponent(afterKey) : "") + (token ? "&continuation-token=" + encodeURIComponent(token) : "");
      const xml = await (await fetchRetry(url)).text();
      for (const m of xml.matchAll(/<Key>([^<]+)<\/Key>/g)) keys.push(m[1]);
      const t = /<NextContinuationToken>([^<]+)</.exec(xml);
      token = /<IsTruncated>true/.test(xml) && t ? t[1].replace(/&amp;/g, "&") : "";
    } while (token);
  }
  return keys.filter((k) => k.endsWith(".nc") && keyStart(k) > fromEpoch - 1 && (!afterKey || k > afterKey)).sort();
}

/** Decode one GLM-L2-LCFA file (ArrayBuffer) into compact flashes: lat/lon in hundredths of a degree, t in Unix seconds, e raw 16 bit energy.
    Only quality flag 0 flashes are kept; `dropped` counts the others. */
export function decodeGlm(arrayBuffer) {
  const h = new hdf5.File(arrayBuffer);
  const get = (k) => h.get(k).value;
  const product = get("product_time")[0] + J2000;
  const lat = get("flash_lat"), lon = get("flash_lon"), toff = get("flash_time_offset_of_first_event"), en = get("flash_energy"), q = get("flash_quality_flag");
  const out = { lat: [], lon: [], t: [], e: [], dropped: 0, end: product + 20 };
  for (let i = 0; i < lat.length; i++) {
    if ((q[i] & 0xffff) !== 0) { out.dropped++; continue; }
    const t = product + (toff[i] & 0xffff) * TIME_SCALE + TIME_OFFSET;
    out.lat.push(Math.round(lat[i] * 100)); out.lon.push(Math.round(lon[i] * 100)); out.t.push(Math.round(t)); out.e.push(en[i] & 0xffff);
  }
  return out;
}

/** Download and decode keys of one satellite, a few at a time. Calls onFile(key, decoded) in key order after each batch. */
export async function loadKeys(sat, keys, { concurrency = 8, onBytes } = {}) {
  const res = [];
  for (let i = 0; i < keys.length; i += concurrency) {
    const batch = keys.slice(i, i + concurrency);
    const got = await Promise.all(batch.map(async (k) => {
      const buf = await (await fetchRetry("https://" + SATS[sat].bucket + ".s3.amazonaws.com/" + k)).arrayBuffer();
      if (onBytes) onBytes(buf.byteLength);
      return { key: k, ...decodeGlm(buf) };
    }));
    res.push(...got);
  }
  return res;
}

/** Merge decoded files into flat columns, keeping only the flashes this satellite owns (so East and West do not double count). */
export function ownFlashes(sat, files) {
  const c = { lat: [], lon: [], t: [], e: [] };
  for (const f of files) for (let i = 0; i < f.lat.length; i++) {
    if (ownerOf(f.lon[i] / 100) !== sat) continue;
    c.lat.push(f.lat[i]); c.lon.push(f.lon[i]); c.t.push(f.t[i]); c.e.push(f.e[i]);
  }
  return c;
}

/** Build the two public files from flat columns (absolute times). */
export function buildOutputs(cols, gen, window, sats, oldMask = []) {
  const keep = [];
  for (let i = 0; i < cols.t.length; i++) if (cols.t[i] > gen - window && cols.t[i] <= gen + 30) keep.push(i);
  // GLM has stationary false sources (checked 2026-11-30: about 1,860 flashes in one hour at 21.29 N, 28.68 W in the open Atlantic, low energy,
  // identical coordinates). Real storm cores repeat a 0.01 degree position at most about 90 times an hour, so a position that repeats more than
  // MAX_REPEAT times is dropped.
  // `mask` remembers such positions between runs (the incremental Worker run only sees a few minutes of new flashes at a time).
  const rep = new Map(), bad = new Set(oldMask), posOf = (i) => cols.lat[i] * 100000 + cols.lon[i];
  for (const i of keep) rep.set(posOf(i), (rep.get(posOf(i)) || 0) + 1);
  for (const [k, n] of rep) if (n > MAX_REPEAT) bad.add(k);
  const mask = [...bad].filter((k) => rep.has(k));
  for (let j = keep.length - 1; j >= 0; j--) if (bad.has(posOf(keep[j]))) keep.splice(j, 1);
  keep.sort((a, b) => cols.t[a] - cols.t[b]);
  const latest = { v: 1, gen, window, sats, mask, n: keep.length, lat: [], lon: [], age: [], e: [] };
  const cell = new Map();
  for (const i of keep) {
    const age = Math.max(0, gen - cols.t[i]);
    latest.lat.push(cols.lat[i]); latest.lon.push(cols.lon[i]); latest.age.push(age); latest.e.push(cols.e[i]);
    const ix = Math.floor((cols.lon[i] / 100 + 180) / 0.5), iy = Math.floor((cols.lat[i] / 100 + 90) / 0.5), k = iy * 1000 + ix;
    let c = cell.get(k); if (!c) cell.set(k, (c = [ix, iy, 0, 0, 0]));
    c[4]++; if (age < 900) c[3]++; if (age < 300) c[2]++;
  }
  const density = { v: 1, gen, res: 0.5, x: [], y: [], n5: [], n15: [], n60: [] };
  for (const c of cell.values()) { density.x.push(c[0]); density.y.push(c[1]); density.n5.push(c[2]); density.n15.push(c[3]); density.n60.push(c[4]); }
  return { latest, density };
}
