/* Owner Stats: the arithmetic of the dashboard (no DOM), shared by public/owner/owner.js and tools/owner.test.mjs.
   Cloudflare Web Analytics samples page loads (adaptive sampling: the longer the range, the fewer rows kept). Every row the Worker passes on is
   { n: count, v: sum visits, s: avg sampleInterval (null when Cloudflare refused it) }. Whether `count` is the raw number of sampled rows or already
   an estimate is decided from the total, which also carries Cloudflare's own estimate (confidence: estimate and sampleSize):
     "raw"     count is the number of kept rows: every row is scaled by ITS OWN sampleInterval (count x s, visits x s)
     "scaled"  count is already the estimate: used as it is
     "none"    no sampleInterval: raw counts, shown as "Estimates (sampled)" */

/** "raw" | "scaled" | "none" for one stats answer */
export function scaleMode(d) {
  const t = d && d.total;
  if (!t || t.s == null) return "none";
  if (t.est && t.est.n != null && t.est.size != null && t.est.n !== t.est.size) return Math.abs(t.n - t.est.size) < Math.abs(t.n - t.est.n) ? "raw" : "scaled";
  // no confidence block: a count that is already an estimate is (rows x interval), so count / interval is a whole number in every sampled row
  const rows = [t].concat(d.hours || [], ...Object.values(d.tables || {})).filter((r) => r && r.s > 1.0001 && r.n > 0);
  if (!rows.length) return "scaled";   // nothing sampled: both readings are the same
  return rows.every((r) => Math.abs(r.n / r.s - Math.round(r.n / r.s)) < 0.02) ? "scaled" : "raw";
}
/** a row as estimated page views and visits */
export function est(r, mode) {
  const f = mode === "raw" && r.s > 0 ? r.s : 1;
  return { n: Math.round((r.n || 0) * f), v: Math.round((r.v || 0) * f) };
}

/** the start of a range in local time: 24 h = the last 24 hours, 7 d / 30 d = today and the days before from local midnight */
export const RANGE_DAYS = { "24h": 0, "7d": 7, "30d": 30 };
export const RANGE_MS = { "24h": 24 * 3600e3, "7d": 7 * 86400e3, "30d": 30 * 86400e3 };
export function rangeStart(range, now = new Date()) {
  const days = RANGE_DAYS[range], s = new Date(now.getTime());
  if (days) { s.setHours(0, 0, 0, 0); s.setDate(s.getDate() - (days - 1)); } else s.setTime(s.getTime() - 24 * 3600e3);
  return s;
}
/** the bars: one per local hour (24 h) or local day (7 d, 30 d), empty ones included. `shift` moves rows forward (ms; the previous period by one range). */
export function buckets(rows, range, start, now, mode, shift = 0) {
  const days = RANGE_DAYS[range], step = 3600e3, bars = [];
  if (days) for (let i = 0; i < days; i++) { const d = new Date(start.getTime()); d.setDate(d.getDate() + i); bars.push({ at: d, n: 0, v: 0 }); }
  else { const h0 = Math.ceil(start.getTime() / step) * step; for (let t = h0 - step; t <= now.getTime(); t += step) bars.push({ at: new Date(t), n: 0, v: 0 }); }
  const idx = new Map(bars.map((b, i) => [b.at.getTime(), i]));
  for (const r of rows || []) {
    let t = Date.parse(r.t); if (!(t >= 0)) continue;
    t += shift;
    let key;
    if (days) { const d = new Date(t); d.setHours(0, 0, 0, 0); key = d.getTime(); } else key = Math.floor(t / step) * step;
    const i = idx.get(key);
    if (i == null) continue;
    const e = est(r, mode); bars[i].n += e.n; bars[i].v += e.v;
  }
  return bars;
}
export const sum = (rows, mode) => (rows || []).reduce((a, r) => { const e = est(r, mode); a.n += e.n; a.v += e.v; return a; }, { n: 0, v: 0 });
/** the change against the previous period as text: "+12%", "-8%", "New" (nothing before), "" (nothing either time) */
export function change(cur, prev) {
  if (cur == null || prev == null) return "";
  if (!prev) return cur ? "New" : "";
  const p = Math.round((cur - prev) / prev * 100);
  return (p > 0 ? "+" : p < 0 ? "−" : "±") + Math.abs(p) + "%";
}
/** Cloudflare's page load time quantile: microseconds in the RUM datasets (a value over a minute is read as microseconds, anything less as ms) */
export const loadMs = (x) => (x == null ? null : x > 60000 ? x / 1000 : x);
export const msText = (ms) => (ms == null ? "-" : ms >= 1000 ? (ms / 1000).toFixed(ms >= 10000 ? 1 : 2) + " s" : Math.round(ms) + " ms");

/* ---------- names ---------- */
let regions = null;
try { regions = new Intl.DisplayNames(["en-US"], { type: "region" }); } catch (e) { /* old browser: codes */ }
const SPECIAL = { "": "Unknown", XX: "Unknown", T1: "Tor", EU: "Europe", AP: "Asia Pacific" };
export function countryName(code) {
  const c = String(code || "").toUpperCase();
  if (c in SPECIAL) return SPECIAL[c];
  try { const n = regions && regions.of(c); if (n && n !== c) return n; } catch (e) { /* not a region code */ }
  return c;
}
/** what a breakdown row is called on screen */
export function label(key, k) {
  if (key === "country") return countryName(k);
  if (k === "" || k == null) return key === "referrer" ? "Direct" : key === "path" ? "/" : "Unknown";
  if (key === "device") return k.charAt(0).toUpperCase() + k.slice(1);
  return String(k);
}

/** a breakdown table: rows with estimates, share of `total` and the sort the owner picked (by "name" or "count", "asc" or "desc") */
export function tableRows(rows, key, metric, mode, total, sortBy = "count", dir = "desc") {
  const out = (rows || []).map((r) => { const e = est(r, mode), c = metric === "visits" ? e.v : e.n; return { k: r.k, name: label(key, r.k), c, share: total > 0 ? c / total : 0 }; })
    // no empty rows, and the site itself is not a referrer (moving between Earthdar pages)
    .filter((r) => r.c > 0 && !(key === "referrer" && /^(www\.)?earthdar\.com$/i.test(String(r.k || ""))));
  const sign = dir === "asc" ? 1 : -1;
  out.sort((a, b) => sign * (sortBy === "name" ? a.name.localeCompare(b.name, "en-US", { numeric: true, sensitivity: "base" }) || a.c - b.c : a.c - b.c || b.name.localeCompare(a.name)));
  return out;
}
/** choropleth classes: 0 = no visits, 1..5 by the share of the largest value (square-root steps, so small countries still show) */
export function mapClass(c, max) {
  if (!(c > 0) || !(max > 0)) return 0;
  return Math.min(5, 1 + Math.floor(Math.sqrt(c / max) * 5 - 1e-9));
}
