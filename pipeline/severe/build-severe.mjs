#!/usr/bin/env node
/* "Severe weather (SPC)": the official convective outlooks, tornado and severe thunderstorm watches and mesoscale discussions of the NOAA Storm Prediction Center,
   in ONE small JSON file for the map layer.
   Usage:  node pipeline/severe/build-severe.mjs --out severe-out [--cache severe-cache] [--fixture <folder of saved raw files>] [--dry]
   Writes {out}/severe/spc.json. There is no --upload: .github/workflows/severe.yml puts the file into the R2 bucket earthdar-gfs as severe/spc.json
   (the site Worker serves it as /data/gfs/severe/spc.json, Cache-Control max-age=60).
   --cache   a folder that keeps every raw download and its ETag / Last-Modified. Later runs send conditional GETs (If-None-Match, If-Modified-Since), a 304 reuses the
             saved body, so a quiet run is about 20 requests that all answer 304. If the network fails but the saved copy is under 30 minutes old, the saved copy is used.
             Files that no run touched are removed at the end, so the folder never grows.
   --fixture read every source from a folder instead of the network (a file is named like the end of its URL: day1otlk_cat.nolyr.geojson, ActiveWW.kmz, ww0707.html ...);
             tools/severe-fixtures/raw/ holds a few real samples. For offline tests.
   --dry     print a summary of what would be written and write nothing.
   Exit code: 1 (and no file written) only when EVERY source failed. One missing file, one bad watch page: logged, the rest is written.

   SOURCES (all public domain, NOAA / NWS Storm Prediction Center, https://www.spc.noaa.gov/; they send Access-Control-Allow-Origin *, ETag and Cache-Control max-age=120)
   - Convective outlooks, "non-layered" GeoJSON (each polygon is only its own band): /products/outlook/day{1,2,3}otlk_{cat,torn,hail,wind,cigtorn,cighail,cigwind}.nolyr.geojson
     (day 1 and 2); day 3 has day3otlk_cat, day3otlk_prob and day3otlk_cigprob. Days 4 to 8 are not used.
     An empty product is one feature with the geometry {"type":"GeometryCollection","geometries":[]}: zero areas.
   - Active watches: /products/watch/ActiveWW.kmz (a zip with ActiveWW.kml, one NetworkLink per active watch). The numbers are read with a regular expression
     (watch/ww0707.html); then each watch page /products/watch/ww0707.html is read: the SEL text gives the threats and "particularly dangerous situation", the SAW text
     gives type, states, start, end and the four-corner polygon (LAT...LON, hundredths of a degree). If the page fails, the per-watch KMZ WW0707_SAW.kmz is the fallback
     (polygon and times, no threats).
   - Active mesoscale discussions (MDs): /products/md/ActiveMD.kmz. Only the numbers are read from it (md2484.html, MD2484.kmz, "MD 2484" or "Mesoscale Discussion 2484",
     whatever the KML uses); everything else comes from the page /products/md/md2484.html (areas affected, "Concerning", "Probability of Watch Issuance", SUMMARY, LAT...LON).

   SCHEDULE AND COST: every 5 minutes in .github/workflows/severe.yml (public repo: free minutes). A run is about 20 + (watches) + (MDs) requests, one after the other, at least
   150 ms apart, about 5 to 10 seconds; with the cache most answer 304. About 288 R2 writes a day (free tier: 1,000,000 a month). No Worker CPU: the Worker only serves the file.

   THE FILE  severe/spc.json  (schema 1; the browser layer depends on these names)
   { v:1, t: unix seconds the file was built,
     days: { "1": {cat:P, torn:P, hail:P, wind:P}, "2": {cat:P, torn:P, hail:P, wind:P}, "3": {cat:P, prob:P} },     (a product whose file failed is left out; a day with none is left out)
     watches: [W...],  mds: [M...] }
   P = { issue, valid, expire: "2026-12-04T00:51:00Z", by: forecaster,
         areas: [ {dn, label, name, stroke, fill, g} ... ],     cat: dn 2 TSTM, 3 MRGL, 4 SLGT, 5 ENH, 6 MDT, 8 HIGH, ordered by dn; probabilities: dn = the percent, label "0.05", name "5% Tornado Risk"
         sig:   [ {label, name, g} ... ] }                      the hatched "significant" areas (CIG1 CIG2 CIG3 or SIGN) of the cig* files; [] when none
     An outlook is kept as published: the browser decides from valid and expire what is current.
   W = { n, type: "TOR"|"SVR", pds, from, to, states: "AR LA TX", threats: "...; ...", ring: [[lng,lat]...closed], url }
   M = { n, from, to, areas, concerning, watch: percent chance of a watch or null, summary (first 400 characters, one line), ring, url }
   g is GeoJSON, lng/lat rounded to 2 decimals (about 1 km), repeated points dropped, Douglas-Peucker 0.01 degree, no ring under 4 points, holes kept. Compact JSON.
   A big outbreak day is well under 400 KB. */
import fs from "node:fs/promises";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

export const UA = "Earthdar/1.0 (+https://earthdar.com; official weather warnings viewer)";
export const SPC = "https://www.spc.noaa.gov/products";
const GAP_MS = 150;              // at least this long between two requests to the same server
const STALE_MS = 30 * 60000;     // a saved copy this young may stand in for a failed request
const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

/* ------------------------------------------------------------------ small helpers */
const pad4 = (n) => String(n).padStart(4, "0");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const r2 = (x) => { const v = Math.round(x * 100) / 100; return v === 0 ? 0 : v; };
const isoZ = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");
const oneLine = (s) => String(s || "").replace(/\s+/g, " ").trim();

/** "2026-12-04T00:51:00+00:00" or "202612040051" -> "2026-12-04T00:51:00Z" ("" when it is neither). */
export function normTime(iso, stamp) {
  if (iso) { const t = Date.parse(iso); if (Number.isFinite(t)) return isoZ(t); }
  const m = /^(\d{4})(\d{2})(\d{2})(\d{2})(\d{2})$/.exec(String(stamp || ""));
  return m ? `${m[1]}-${m[2]}-${m[3]}T${m[4]}:${m[5]}:00Z` : "";
}

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " " };
const decode = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === "#") { const c = e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(c) ? String.fromCodePoint(c) : m; }
  return ENTITIES[e.toLowerCase()] ?? m;
});

/** The text of every <pre> block of an HTML page: tags (the links) removed, entities decoded. */
export function preBlocks(html) {
  return [...String(html).matchAll(/<pre[^>]*>([\s\S]*?)<\/pre>/gi)].map((m) => decode(m[1].replace(/<[^>]+>/g, "")));
}

/* ------------------------------------------------------------------ zip (KMZ) with node:zlib only */
/** The files of a zip archive as { name: Buffer }. Reads the central directory, stored and deflated entries (no zip64, no encryption). */
export function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a zip file");
  const n = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  const out = {};
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("bad zip directory");
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nl = buf.readUInt16LE(p + 28), el = buf.readUInt16LE(p + 30), cl = buf.readUInt16LE(p + 32), lo = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nl);
    const start = lo + 30 + buf.readUInt16LE(lo + 26) + buf.readUInt16LE(lo + 28);
    const data = buf.subarray(start, start + csize);
    out[name] = method === 0 ? Buffer.from(data) : zlib.inflateRawSync(data);
    p += 46 + nl + el + cl;
  }
  return out;
}

/** The KML text of a KMZ (the zip's doc.kml or first .kml); a plain KML is returned as it is. */
export function kmzToKml(buf) {
  if (!(buf.length > 3 && buf[0] === 0x50 && buf[1] === 0x4b)) return buf.toString("utf8");
  const files = unzip(buf), names = Object.keys(files);
  const name = names.find((n) => /(^|\/)doc\.kml$/i.test(n)) || names.find((n) => /\.kml$/i.test(n));
  if (!name) throw new Error("no .kml in the kmz");
  return files[name].toString("utf8");
}

/* ------------------------------------------------------------------ geometry: round, drop repeats, Douglas-Peucker */
function segDist(p, a, b) {
  const dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
  if (!l2) return Math.hypot(p[0] - a[0], p[1] - a[1]);
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / l2));
  return Math.hypot(p[0] - (a[0] + t * dx), p[1] - (a[1] + t * dy));
}

/** Douglas-Peucker on an open line: the points to keep (both ends always). */
export function simplify(pts, tol = 0.01) {
  const n = pts.length;
  if (n < 3) return pts.slice();
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]];
  while (stack.length) {
    const [a, b] = stack.pop();
    let md = 0, mi = -1;
    for (let i = a + 1; i < b; i++) { const d = segDist(pts[i], pts[a], pts[b]); if (d > md) { md = d; mi = i; } }
    if (mi >= 0 && md > tol) { keep[mi] = 1; stack.push([a, mi], [mi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

const ringArea = (r) => { let s = 0; for (let i = 0; i < r.length - 1; i++) s += r[i][0] * r[i + 1][1] - r[i + 1][0] * r[i][1]; return s / 2; };

/** A closed ring [[lng,lat]...] rounded to 2 decimals, repeats dropped, simplified. Returns null when fewer than 4 points (3 corners and the closing point) or no area are left. */
export function cleanRing(ring, tol = 0.01) {
  const pts = [];
  for (const c of ring || []) {
    if (!Array.isArray(c) || !Number.isFinite(c[0]) || !Number.isFinite(c[1])) continue;
    const q = [r2(c[0]), r2(c[1])], l = pts[pts.length - 1];
    if (!l || l[0] !== q[0] || l[1] !== q[1]) pts.push(q);
  }
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 3) return null;
  // a closed ring has no natural end: cut it at the point farthest from the first one and simplify both halves
  let m = 1, md = -1;
  for (let i = 1; i < pts.length; i++) { const d = Math.hypot(pts[i][0] - pts[0][0], pts[i][1] - pts[0][1]); if (d > md) { md = d; m = i; } }
  const a = simplify(pts.slice(0, m + 1), tol), b = simplify(pts.slice(m).concat([pts[0]]), tol);
  const out = a.concat(b.slice(1));   // starts and ends with pts[0]
  if (out.length < 4 || Math.abs(ringArea(out)) < 1e-4) return null;
  return out;
}

/** A GeoJSON Polygon or MultiPolygon cleaned for the file (rings under 4 points dropped, holes kept), or null when nothing is left. */
export function cleanGeometry(g, tol = 0.01) {
  if (!g || (g.type !== "Polygon" && g.type !== "MultiPolygon")) return null;
  const polys = g.type === "Polygon" ? [g.coordinates] : g.coordinates;
  const out = [];
  for (const poly of polys || []) {
    if (!Array.isArray(poly) || !poly.length) continue;
    const outer = cleanRing(poly[0], tol);
    if (!outer) continue;
    out.push([outer, ...poly.slice(1).map((h) => cleanRing(h, tol)).filter(Boolean)]);
  }
  if (!out.length) return null;
  return out.length === 1 ? { type: "Polygon", coordinates: out[0] } : { type: "MultiPolygon", coordinates: out };
}

/* ------------------------------------------------------------------ outlooks */
const SIG_LABEL = /^(SIGN|CIG\d)$/i;

/** One outlook product from its non-layered GeoJSON (main) and, when there is one, the file of its hatched significant areas (sig). null when main is no FeatureCollection. */
export function parseOutlook(main, sig = null) {
  if (!main || !Array.isArray(main.features)) return null;
  const all = main.features.concat(sig && Array.isArray(sig.features) ? sig.features : []);
  const meta = (all.find((f) => f && f.properties && (f.properties.VALID || f.properties.VALID_ISO)) || {}).properties || {};
  const areas = [], hatched = [], hatchedOwn = [];
  const take = (f, forceSig) => {
    const p = f && f.properties; if (!p) return;
    const g = cleanGeometry(f.geometry); if (!g) return;     // an empty product (GeometryCollection without geometries) gives nothing
    const label = String(p.LABEL ?? ""), name = String(p.LABEL2 ?? "");
    if (forceSig) hatched.push({ label, name, g });
    else if (SIG_LABEL.test(label)) hatchedOwn.push({ label, name, g });   // a hatched area inside the hazard file itself (the archive does that, and repeats it in the sig file)
    else areas.push({ dn: Number(p.DN), label, name, stroke: String(p.stroke || ""), fill: String(p.fill || ""), g });
  };
  for (const f of main.features) take(f, false);
  if (sig && Array.isArray(sig.features)) for (const f of sig.features) take(f, true);
  if (!hatched.length) hatched.push(...hatchedOwn);
  areas.sort((a, b) => a.dn - b.dn);
  return { issue: normTime(meta.ISSUE_ISO, meta.ISSUE), valid: normTime(meta.VALID_ISO, meta.VALID), expire: normTime(meta.EXPIRE_ISO, meta.EXPIRE), by: String(meta.FORECASTER || ""), areas, sig: hatched };
}

/** The coordinates of a KML <Polygon> list as a GeoJSON geometry (Polygon, MultiPolygon, or null). */
function kmlGeometry(s) {
  const ring = (t) => t.trim().split(/\s+/).map((q) => q.split(",").slice(0, 2).map(Number)).filter((c) => c.length === 2 && c.every(Number.isFinite));
  const polys = [...s.matchAll(/<Polygon>([\s\S]*?)<\/Polygon>/g)].map((m) => {
    const outer = /<outerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/.exec(m[1]);
    if (!outer) return null;
    return [ring(outer[1]), ...[...m[1].matchAll(/<innerBoundaryIs>[\s\S]*?<coordinates>([\s\S]*?)<\/coordinates>/g)].map((h) => ring(h[1]))];
  }).filter(Boolean);
  if (!polys.length) return { type: "GeometryCollection", geometries: [] };
  return polys.length === 1 ? { type: "Polygon", coordinates: polys[0] } : { type: "MultiPolygon", coordinates: polys };
}

/** The KML of an SPC outlook archive file (…otlk_YYYYMMDD_HHMM.kmz) as { cat, torn, sigtorn, wind, ... : FeatureCollection }, one per KML folder, with the
    same feature properties as the live GeoJSON (DN, LABEL, LABEL2, stroke, fill, VALID_ISO ...). Used to build fixtures of past days. */
export function parseOutlookKml(kml) {
  const out = {};
  for (const f of kml.matchAll(/<Folder>\s*<name>([^<]*)<\/name>([\s\S]*?)<\/Folder>/g)) {
    const key = f[1].trim().split("_").pop();
    const features = [];
    for (const pm of f[2].matchAll(/<Placemark>([\s\S]*?)<\/Placemark>/g)) {
      const props = {};
      for (const d of pm[1].matchAll(/<SimpleData name="([^"]+)">([^<]*)<\/SimpleData>/g)) props[d[1]] = decode(d[2]);
      props.DN = Number(props.DN || 0);
      for (const k of ["VALID", "EXPIRE", "ISSUE"]) props[k + "_ISO"] = normTime("", props[k]);
      features.push({ type: "Feature", geometry: kmlGeometry(pm[1]), properties: props });
    }
    out[key] = { type: "FeatureCollection", features };
  }
  return out;
}

/* ------------------------------------------------------------------ lat/lon text, times of the text products */
/** The points of "LAT...LON 30299556 33079400 ..." (as many lines of 8-digit groups as follow) as [[lng,lat]...], closed. Lat and lon are in hundredths of a degree, the
    longitude is west and 100 more when it reads under 40. [] when there are fewer than 3 points. */
export function parseLatLon(text) {
  const i = text.search(/LAT\.\.\.LON/i);
  if (i < 0) return [];
  const lines = text.slice(i).split("\n");
  const pts = [];
  for (let k = 0; k < lines.length; k++) {
    const line = k === 0 ? lines[0].replace(/^[\s\S]*?LAT\.\.\.LON/i, "") : lines[k];
    if (k > 0 && !/^\s*(\d{8}\s*)+$/.test(line)) break;
    for (const t of line.match(/\d{8}/g) || []) {
      const lat = parseInt(t.slice(0, 4), 10) / 100; let lon = parseInt(t.slice(4), 10) / 100; if (lon < 40) lon += 100;
      const q = [r2(-lon), r2(lat)], l = pts[pts.length - 1];
      if (!l || l[0] !== q[0] || l[1] !== q[1]) pts.push(q);
    }
  }
  if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
  if (pts.length < 3) return [];
  return pts.concat([pts[0]]);
}

/** The date in the product's own header, "230 PM CST Thu Dec 3 2026" or "0621 PM CST Thu Dec 03 2026" (local date; its month and year are what the DDHHMMZ times need). */
export function headerDate(text) {
  const m = /\b\d{1,2}:?\d{2}\s+[AP]M\s+[A-Z]{2,4}\s+[A-Za-z]{3}\s+([A-Za-z]{3})\s+(\d{1,2})\s+(\d{4})\b/i.exec(text);
  if (!m) return null;
  const mon = MONTHS.indexOf(m[1].toLowerCase());
  return mon < 0 ? null : Date.UTC(+m[3], mon, +m[2], 12, 0);
}

/** DDHHMMZ -> epoch ms: the month (previous, this, next) whose date is nearest to ref, so the turn of a month or year works. */
export function resolveDay(ddhhmm, ref) {
  const dd = +ddhhmm.slice(0, 2), hh = +ddhhmm.slice(2, 4), mm = +ddhhmm.slice(4, 6), r = new Date(ref);
  let best = null;
  for (const off of [-1, 0, 1]) {
    const t = Date.UTC(r.getUTCFullYear(), r.getUTCMonth() + off, dd, hh, mm);
    if (new Date(t).getUTCDate() !== dd) continue;           // no 31st in that month
    if (best === null || Math.abs(t - ref) < Math.abs(best - ref)) best = t;
  }
  return best;
}
/** The end time: the first DDHHMMZ at or after `from` (epoch ms). */
export function resolveEnd(ddhhmm, from) {
  const dd = +ddhhmm.slice(0, 2), hh = +ddhhmm.slice(2, 4), mm = +ddhhmm.slice(4, 6), f = new Date(from);
  for (const off of [0, 1, 2]) { const t = Date.UTC(f.getUTCFullYear(), f.getUTCMonth() + off, dd, hh, mm); if (new Date(t).getUTCDate() === dd && t >= from) return t; }
  return null;
}

/* ------------------------------------------------------------------ watches */
const SAW_HEAD = /\bWW\s+(\d+)\s+(TORNADO|SEVERE\s+TSTM)\s+([A-Z\s]*?)\s*(\d{6})Z\s*-\s*(\d{6})Z/i;

/** One watch from the pre blocks of its page (ww0707.html): the SAW text (type, states, times, polygon) and the SEL text (threats, PDS). null when there is no SAW text.
    opts.now is the fallback date for the DDHHMMZ times when the page has no date line; opts.url the page address. */
export function parseWatch(html, opts = {}) {
  const pres = preBlocks(html);
  const saw = pres.find((t) => SAW_HEAD.test(t));
  if (!saw) return null;
  const sel = pres.find((t) => /\bWatch Number\s+\d+/i.test(t)) || "";
  const m = SAW_HEAD.exec(saw);
  const ref = headerDate(sel) ?? pres.map(headerDate).find((x) => x != null) ?? opts.now ?? Date.now();
  const from = resolveDay(m[4], ref), to = from == null ? null : resolveEnd(m[5], from);
  const ring = parseLatLon(saw);
  if (from == null || to == null || !ring.length) return null;
  const n = parseInt(m[1], 10);
  return {
    n, type: /^TORNADO$/i.test(m[2]) ? "TOR" : "SVR", pds: /PARTICULARLY\s+DANGEROUS\s+SITUATION/i.test(sel),
    from: isoZ(from), to: isoZ(to), states: (m[3].match(/\b[A-Z]{2}\b/g) || []).join(" "), threats: threatsOf(sel), ring,
    url: opts.url || `${SPC}/watch/ww${pad4(n)}.html`,
  };
}

/** "Primary threats include..." lines of a watch text joined with "; " (a more deeply indented line continues the line before it). */
export function threatsOf(sel) {
  const m = /Primary threats include\.\.\.[ \t]*\n([\s\S]*?)(?:\n[ \t]*\n|$)/i.exec(sel);
  if (!m) return "";
  const items = []; let base = null;
  for (const line of m[1].split("\n")) {
    if (!line.trim()) continue;
    const ind = line.match(/^\s*/)[0].length;
    if (base === null) base = ind;
    if (ind > base && items.length) items[items.length - 1] += " " + line.trim(); else items.push(line.trim());
  }
  return items.join("; ");
}

/** The fallback: one watch from its per-watch KMZ (WW0707_SAW.kmz): type, states, times and the polygon, but no threats and no PDS flag. */
export function parseWatchKml(kml, opts = {}) {
  const m = SAW_HEAD.exec(kml);
  const co = /<coordinates>([\s\S]*?)<\/coordinates>/.exec(kml);
  if (!m || !co) return null;
  const ring = co[1].trim().split(/\s+/).map((q) => q.split(",").slice(0, 2).map(Number)).filter((c) => c.length === 2 && c.every(Number.isFinite)).map((c) => [r2(c[0]), r2(c[1])]);
  if (ring.length < 4) return null;
  const ref = opts.now ?? Date.now(), from = resolveDay(m[4], ref), to = from == null ? null : resolveEnd(m[5], from);
  if (from == null || to == null) return null;
  const n = parseInt(m[1], 10);
  return { n, type: /^TORNADO$/i.test(m[2]) ? "TOR" : "SVR", pds: false, from: isoZ(from), to: isoZ(to), states: (m[3].match(/\b[A-Z]{2}\b/g) || []).join(" "), threats: "", ring, url: opts.url || `${SPC}/watch/ww${pad4(n)}.html` };
}

/* ------------------------------------------------------------------ mesoscale discussions */
/** The MD numbers named anywhere in an ActiveMD.kml: links md2484.html, MD2484.kmz, "MD 2484", "Mesoscale Discussion 2484". Sorted, no repeats. */
export function activeMdNumbers(kml) {
  const set = new Set();
  for (const re of [/\bmd(\d{3,4})\.(?:html|kmz|kml|txt|gif|png)\b/gi, /\bMD\s*#?\s*(\d{3,4})\b/g, /\bMesoscale\s+Discussion\s+#?(\d{3,4})\b/gi]) for (const m of kml.matchAll(re)) set.add(parseInt(m[1], 10));
  return [...set].sort((a, b) => a - b);
}
/** The watch numbers named anywhere in an ActiveWW.kml (links ww0707.html, WW0707_SAW.kmz). */
export function activeWatchNumbers(kml) {
  const set = new Set();
  for (const re of [/\bww(\d{3,4})(?:\.html|_SAW\.kmz)/gi, /\b(?:Tornado|Severe Thunderstorm)\s+Watch\s+#?(\d{1,4})\b/gi]) for (const m of kml.matchAll(re)) set.add(parseInt(m[1], 10));
  return [...set].sort((a, b) => a - b);
}

/** One MD from the pre text of its page (md2484.html). null when there is no number, no valid time or no polygon. */
export function parseMd(html, opts = {}) {
  const text = preBlocks(html).find((t) => /Mesoscale Discussion\s+\d+/i.test(t));
  if (!text) return null;
  const n = parseInt(/Mesoscale Discussion\s+(\d+)/i.exec(text)[1], 10);
  const v = /Valid\s+(\d{6})Z\s*-\s*(\d{6})Z/i.exec(text);
  const ring = parseLatLon(text);
  if (!v || !ring.length) return null;
  const ref = headerDate(text) ?? opts.now ?? Date.now(), from = resolveDay(v[1], ref), to = from == null ? null : resolveEnd(v[2], from);
  if (from == null || to == null) return null;
  const field = (name) => { const m = new RegExp(name + "\\.\\.\\.([\\s\\S]*?)(?:\\n[ \\t]*\\n|$)", "i").exec(text); return m ? oneLine(m[1]) : ""; };
  const pw = /Probability of Watch Issuance\.\.\.\s*(\d+)\s*percent/i.exec(text);
  return {
    n, from: isoZ(from), to: isoZ(to), areas: field("Areas affected").replace(/\.+$/, ""), concerning: field("Concerning").replace(/\.+$/, ""),
    watch: pw ? parseInt(pw[1], 10) : null, summary: field("SUMMARY").slice(0, 400).trim(), ring, url: opts.url || `${SPC}/md/md${pad4(n)}.html`,
  };
}

/* ------------------------------------------------------------------ sources: network, cache, fixture folder */
/** A fetcher get(url) -> { body: Buffer, how: "200"|"304"|"stale"|"fixture" } that waits GAP_MS between requests, keeps a cache folder when given one and reads a fixture folder
    instead of the network when given one. stats counts what happened; touched are the cache files used in this run. */
export function makeSource({ cache = "", fixture = "", log = () => {}, fetchImpl = globalThis.fetch } = {}) {
  const stats = { requests: 0, ok: 0, notModified: 0, stale: 0, failed: 0 }, touched = new Set();
  let last = 0;
  const keyOf = (url) => url.replace(/^https?:\/\//, "").replace(/[^A-Za-z0-9._-]+/g, "_");
  async function get(url) {
    if (fixture) {
      const file = path.join(fixture, url.split("?")[0].split("/").pop());
      try { return { body: await fs.readFile(file), how: "fixture" }; } catch (e) { stats.failed++; throw new Error(url + ": no fixture file " + path.basename(file)); }
    }
    const key = keyOf(url), bodyFile = cache && path.join(cache, key + ".body"), metaFile = cache && path.join(cache, key + ".meta.json");
    let meta = null, saved = null;
    if (cache) {
      try { meta = JSON.parse(await fs.readFile(metaFile, "utf8")); saved = await fs.readFile(bodyFile); } catch { meta = saved = null; }
    }
    const headers = { "user-agent": UA };
    if (saved && meta) { if (meta.etag) headers["if-none-match"] = meta.etag; if (meta.lastModified) headers["if-modified-since"] = meta.lastModified; }
    let lastErr = null;
    for (let attempt = 0; attempt < 2; attempt++) {
      const wait = last + GAP_MS - Date.now(); if (wait > 0) await sleep(wait);
      last = Date.now(); stats.requests++;
      try {
        const r = await fetchImpl(url, { headers, signal: AbortSignal.timeout(20000) });
        if (r.status === 304 && saved) {
          stats.notModified++;
          if (cache) { touched.add(key); await fs.writeFile(metaFile, JSON.stringify({ ...meta, fetchedAt: Date.now() })); }
          return { body: saved, how: "304" };
        }
        if (r.ok) {
          const body = Buffer.from(await r.arrayBuffer());
          stats.ok++;
          if (cache) {
            touched.add(key);
            await fs.mkdir(cache, { recursive: true });
            await fs.writeFile(bodyFile, body);
            await fs.writeFile(metaFile, JSON.stringify({ url, etag: r.headers.get("etag") || "", lastModified: r.headers.get("last-modified") || "", fetchedAt: Date.now() }));
          }
          return { body, how: "200" };
        }
        lastErr = new Error(url + ": HTTP " + r.status);
        if (r.status < 500) break;                   // a 404 will not get better in a second
      } catch (e) { lastErr = new Error(url + ": " + (e && e.message || e)); }
      await sleep(1500);
    }
    if (saved && meta && Date.now() - (meta.fetchedAt || 0) < STALE_MS) { stats.stale++; touched.add(key); log(`stale copy of ${url} (${lastErr.message})`); return { body: saved, how: "stale" }; }
    stats.failed++;
    throw lastErr;
  }
  /** Removes the cache files no request of this run used. */
  async function prune() {
    if (!cache) return;
    let names = []; try { names = await fs.readdir(cache); } catch { return; }
    for (const f of names) { const key = f.replace(/\.(body|meta\.json)$/, ""); if (!touched.has(key)) await fs.rm(path.join(cache, f), { force: true }); }
  }
  return { get, stats, prune };
}

/* ------------------------------------------------------------------ the whole build */
const HAZ = ["torn", "hail", "wind"];
const DAY_FILES = {
  1: Object.fromEntries([["cat", "day1otlk_cat"], ...HAZ.map((h) => [h, `day1otlk_${h}`])]),
  2: Object.fromEntries([["cat", "day2otlk_cat"], ...HAZ.map((h) => [h, `day2otlk_${h}`])]),
  3: { cat: "day3otlk_cat", prob: "day3otlk_prob" },
};
const SIG_FILE = { torn: "cigtorn", hail: "cighail", wind: "cigwind", prob: "cigprob" };

/** Reads every source through `source.get` and returns { file, summary, failures, fatal }. file is the object for severe/spc.json. Never throws for one failed source. */
export async function build(source, { now = Date.now(), log = () => {} } = {}) {
  const failures = [], got = { outlooks: 0, kmls: 0 };
  const fail = (what, e) => { failures.push(what + ": " + (e && e.message || e)); log("FAILED " + what + ": " + (e && e.message || e)); };
  const json = async (name) => JSON.parse((await source.get(`${SPC}/outlook/${name}.nolyr.geojson`)).body.toString("utf8"));
  const days = {};
  for (const [day, files] of Object.entries(DAY_FILES)) {
    const d = {};
    for (const [prod, stem] of Object.entries(files)) {
      let main = null, sig = null;
      try { main = await json(stem); } catch (e) { fail(stem, e); continue; }
      if (SIG_FILE[prod]) { const sf = `day${day}otlk_${SIG_FILE[prod]}`; try { sig = await json(sf); } catch (e) { fail(sf, e); } }
      const p = parseOutlook(main, sig);
      if (p) { d[prod] = p; got.outlooks++; } else fail(stem, new Error("not a FeatureCollection"));
    }
    if (Object.keys(d).length) days[day] = d;
  }

  const watches = [];
  let wwNums = [];
  try { wwNums = activeWatchNumbers(kmzToKml((await source.get(`${SPC}/watch/ActiveWW.kmz`)).body)); got.kmls++; } catch (e) { fail("ActiveWW.kmz", e); }
  for (const n of wwNums) {
    const url = `${SPC}/watch/ww${pad4(n)}.html`;
    let w = null;
    try { w = parseWatch((await source.get(url)).body.toString("utf8"), { now, url }); if (!w) throw new Error("no SAW text or polygon on the page"); }
    catch (e) {
      fail(`watch ${n} page`, e);
      try { w = parseWatchKml(kmzToKml((await source.get(`${SPC}/watch/WW${pad4(n)}_SAW.kmz`)).body), { now, url }); if (w) log(`watch ${n}: polygon and times from the per-watch KMZ, no threats`); } catch (e2) { fail(`watch ${n} kmz`, e2); }
    }
    if (w) watches.push(w);
  }

  const mds = [];
  let mdNums = [];
  try { mdNums = activeMdNumbers(kmzToKml((await source.get(`${SPC}/md/ActiveMD.kmz`)).body)); got.kmls++; } catch (e) { fail("ActiveMD.kmz", e); }
  for (const n of mdNums) {
    const url = `${SPC}/md/md${pad4(n)}.html`;
    try { const m = parseMd((await source.get(url)).body.toString("utf8"), { now, url }); if (!m) throw new Error("no valid time or polygon on the page"); mds.push(m); }
    catch (e) { fail(`md ${n}`, e); }
  }

  const file = { v: 1, t: Math.floor(now / 1000), days, watches, mds };
  return { file, failures, fatal: got.outlooks === 0 && got.kmls === 0 };
}

/** A few lines about a finished file. */
export function summary(file, text) {
  const lines = [`severe/spc.json: ${(text.length / 1024).toFixed(1)} KB, built ${isoZ(file.t * 1000)}`];
  for (const [d, prods] of Object.entries(file.days)) {
    lines.push(`  day ${d}: ` + Object.entries(prods).map(([k, p]) => `${k} ${p.areas.length} areas` + (p.sig.length ? ` +${p.sig.length} sig` : "") + (k === "cat" ? ` (${p.areas.map((a) => a.label).join(" ")})` : "")).join(", ") + `   issued ${Object.values(prods)[0].issue}`);
  }
  for (const w of file.watches) lines.push(`  watch ${w.n} ${w.type}${w.pds ? " PDS" : ""} ${w.states}  ${w.from} to ${w.to}  ${w.ring.length - 1} corners  ${w.threats.slice(0, 80)}`);
  for (const m of file.mds) lines.push(`  MD ${m.n}  ${m.from} to ${m.to}  watch ${m.watch ?? "-"}%  ${m.areas.slice(0, 60)}`);
  if (!file.watches.length) lines.push("  no active watches");
  if (!file.mds.length) lines.push("  no active mesoscale discussions");
  return lines.join("\n");
}

/* ------------------------------------------------------------------ command line */
async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "1"] : null)).filter(Boolean));
  const out = path.resolve(args.out || path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "out", "severe"));
  const log = (m) => console.log(new Date().toISOString().slice(11, 19), m);
  const source = makeSource({ cache: args.cache ? path.resolve(args.cache) : "", fixture: args.fixture ? path.resolve(args.fixture) : "", log });
  const { file, failures, fatal } = await build(source, { log });
  await source.prune();
  const st = source.stats;
  log(`requests ${st.requests}: ${st.ok} new, ${st.notModified} not modified (304), ${st.stale} saved copies, ${st.failed} failed`);
  if (fatal) { console.error("every source failed, nothing written:\n  " + failures.join("\n  ")); process.exit(1); }
  const text = JSON.stringify(file);
  log(summary(file, text));
  if (failures.length) log(`${failures.length} source(s) failed, the rest was kept`);
  if (args.dry) { log("--dry: nothing written"); return; }
  await fs.mkdir(path.join(out, "severe"), { recursive: true });
  await fs.writeFile(path.join(out, "severe", "spc.json"), text);
  log("wrote " + path.join(out, "severe", "spc.json"));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
