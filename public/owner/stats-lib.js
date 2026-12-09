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
  const f = mode === "raw" && r.s > 0 ? r.s : 1, fv = mode === "raw" && r.sv > 0 ? r.sv : f;   // a window made of several pieces has its own interval for visits (sv)
  return { n: Math.round((r.n || 0) * f), v: Math.round((r.v || 0) * fv) };
}

/** The ranges are exact rolling windows of whole hours: Day = the last 24 hours, Week = 24 x 7 hours, Month = 24 x 30, Year = 24 x 365. A window ends at the last full hour
    and the previous one is the same number of hours right before it, so a comparison is always like for like (no calendar days: the site is worldwide). */
export const RANGE_HOURS = { "24h": 24, "7d": 168, "30d": 720, "365d": 8760 };
export const RANGE_MS = { "24h": 24 * 3600e3, "7d": 168 * 3600e3, "30d": 720 * 3600e3, "365d": 8760 * 3600e3 };
/** the first hour of a window (it ends at the start of the current hour, so every hour in it is complete) */
export function rangeStart(range, now = new Date()) {
  return new Date(Math.floor(now.getTime() / 3600e3) * 3600e3 - RANGE_MS[range]);
}
/** the bars of a window: one per hour (Day) or per 24 hours (Week, Month, Year) counted from the window start, empty ones included.
    `shift` moves rows forward (ms; the previous window by one window) so they line up with the bars of this one. */
export function buckets(rows, range, start, now, mode, shift = 0) {
  const hourly = range === "24h", step = hourly ? 3600e3 : 86400e3, count = RANGE_MS[range] / step, bars = [];
  const t0 = start.getTime();
  for (let i = 0; i < count; i++) bars.push({ at: new Date(t0 + i * step), n: 0, v: 0 });
  for (const r of rows || []) {
    const t = Date.parse(r.t); if (!(t >= 0)) continue;
    const i = Math.floor((t + shift - t0) / step);
    if (i < 0 || i >= count) continue;
    const e = est(r, mode); bars[i].n += e.n; bars[i].v += e.v;
  }
  return bars;
}
export const sum = (rows, mode) => (rows || []).reduce((a, r) => { const e = est(r, mode); a.n += e.n; a.v += e.v; return a; }, { n: 0, v: 0 });
/** the change against the previous period as text: "+12%", "-8%", "New" (nothing before), "" (nothing either time) */
export function change(cur, prev) {
  if (cur == null || prev == null) return "";
  if (!prev) return cur ? "No earlier data" : "";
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

/* Growth projection. The method is Gardner and McKenzie's damped-trend exponential smoothing (1985) on the daily visits, the
   "Damped" method of the M3 and M4 forecasting competitions (Makridakis and Hibon 2000; Makridakis, Spiliotis and Assimakopoulos 2020), which beat most
   far more complicated methods on thousands of real series. Its prediction intervals are the ETS formulas of Hyndman, Koehler, Ord and Snyder (2008).
   Nothing is assumed about "typical" sites: the level, the trend and the damping are fitted to this site's own days (a grid search for the smallest squared error).
   Few days of history make the band wide, which is the honest answer. The trend is added, not multiplied, so a launch ramp is not carried on as if it were compound growth; nothing goes below zero. */
export const FORECAST_MIN_DAYS = 5;
/** the full local days of a metric ("v" visits, "n" page views) from the first day with any: { start: Date, values: [per day] } (today, still running, is left out) */
export function dailySeries(rows, mode, now, key = "v") {
  const byDay = new Map();
  for (const r of rows || []) {
    const t = Date.parse(r.t); if (!(t >= 0)) continue;
    const d = new Date(t); d.setHours(0, 0, 0, 0);
    byDay.set(d.getTime(), (byDay.get(d.getTime()) || 0) + est(r, mode)[key]);
  }
  const today = new Date(now.getTime()); today.setHours(0, 0, 0, 0);
  const keys = [...byDay.keys()].filter((k) => k < today.getTime() && byDay.get(k) > 0).sort((a, b) => a - b);
  if (!keys.length) return { start: null, values: [] };
  const start = new Date(keys[0]), values = [];
  for (let i = 0; ; i++) { const d = new Date(start); d.setDate(d.getDate() + i); if (d >= today) break; values.push(byDay.get(d.getTime()) || 0); }
  return { start, values };
}
/** what the running local day (the one `now` is in) has so far: the sum of its whole hours, "v" visits or "n" page views */
export function todaySoFar(rows, mode, now, key = "v") {
  const t0 = new Date(now.getTime()); t0.setHours(0, 0, 0, 0);
  let sum = 0;
  for (const r of rows || []) { const t = Date.parse(r.t); if (t >= t0.getTime() && t <= now.getTime()) sum += est(r, mode)[key]; }
  return sum;
}
/** the running local day against the same hours of the last full days: { so (what it has so far), hours (whole hours elapsed), share (the part of a day those hours usually hold, from up to 7 full days), est (the whole day at that pace, or null) } */
export function dayPace(rows, mode, now, key = "v") {
  const t0 = new Date(now.getTime()); t0.setHours(0, 0, 0, 0);
  const hours = Math.round((now.getTime() - t0.getTime()) / 36e5), so = todaySoFar(rows, mode, now, key);
  if (hours < 2 || hours > 23) return { so, hours, share: null, est: null };
  const days = new Map();   // day start -> [the same hours, the whole day]
  for (const r of rows || []) {
    const t = Date.parse(r.t); if (!(t >= 0) || t >= t0.getTime()) continue;
    const d = new Date(t); d.setHours(0, 0, 0, 0); const v = est(r, mode)[key], e = days.get(d.getTime()) || [0, 0];
    e[1] += v; if (t < d.getTime() + hours * 36e5) e[0] += v; days.set(d.getTime(), e);
  }
  const last = [...days.keys()].sort((x, y) => y - x).filter((k) => days.get(k)[1] > 0).slice(0, 7);
  let p = 0, w = 0; for (const k of last) { p += days.get(k)[0]; w += days.get(k)[1]; }
  const share = w > 0 && p > 0 ? p / w : null;
  return { so, hours, share, est: share && share >= 0.1 ? so / share : null };
}
/** days = visits (or page views) per day, oldest first; returns { med, lo, hi } (per day, `horizon` days ahead; lo..hi is the 80% interval) or null with fewer than FORECAST_MIN_DAYS days */
export function forecast(days, horizon = 365) {
  const n = days.length;
  if (n < FORECAST_MIN_DAYS) return null;
  if (!days.some((v) => v > 0)) return { med: new Array(horizon).fill(0), lo: new Array(horizon).fill(0), hi: new Array(horizon).fill(0), params: null };
  const y = days.map((v) => Math.max(0, v));
  // start values: a straight line through the first week
  const k = Math.min(n, 7), mx = (k - 1) / 2, my = y.slice(0, k).reduce((a, b) => a + b, 0) / k;
  let sxy = 0, sxx = 0; for (let i = 0; i < k; i++) { sxy += (i - mx) * (y[i] - my); sxx += (i - mx) * (i - mx); }
  const b0 = sxx ? sxy / sxx : 0, l0 = my - b0 * mx;
  const run = (a, bt, ph) => {
    let l = l0, b = b0, sse = 0;
    for (let t = 0; t < n; t++) {
      const f = l + ph * b, e = y[t] - f; sse += e * e;
      const ln = f + a * e; b = ph * b + bt * a * e; l = ln;
    }
    return { sse, l, b };
  };
  let best = null;
  // the trend smoothing stays small (it is the ETS beta = bt * alpha) and the damping at most 0.94 a day, so the trend fades within weeks and the band cannot explode
  for (const a of [0.1, 0.2, 0.3, 0.45, 0.6, 0.8]) for (const bt of [0.01, 0.05, 0.1]) for (const ph of [0.8, 0.85, 0.9, 0.94]) {
    const r = run(a, bt, ph); if (!best || r.sse < best.sse) best = { ...r, a, bt, ph };
  }
  const { a, bt, ph } = best, sigma = Math.sqrt(best.sse / Math.max(1, n - 3)), beta = bt * a, z = 1.2816;
  const med = [], lo = [], hi = [];
  let phiSum = 0, phiPow = 1, acc = 0;
  for (let h = 1; h <= horizon; h++) {
    phiPow *= ph; phiSum += phiPow;
    const m = best.l + phiSum * best.b;
    if (h > 1) { const j = h - 1; let ps = 0, pp = 1; for (let i = 1; i <= j; i++) { pp *= ph; ps += pp; } const c = a + beta * ps; acc += c * c; }
    const sd = sigma * Math.sqrt(1 + acc);
    const back = (v) => Math.max(0, v);
    med.push(back(m)); lo.push(back(m - z * sd)); hi.push(back(m + z * sd));
  }
  return { med, lo, hi, params: { alpha: a, beta: bt, phi: ph, sigma } };
}
/* Growth projection (the one the owner page shows). The damped trend above lets growth die out within weeks, so for a young site it says "flat from here",
   whatever the site does. This one keeps growing, at a rate that starts at the site's own and fades to the internet's:
   - the site's own growth now: a straight line through ln(visits + 1) of the last 28 full days (all days when fewer), so one odd day moves it little;
     it is held between -10% and +10% a week (Paul Graham, "Startup = Growth", 2012: 5-7% a week is good growth for a startup, 10% exceptional);
   - the long-run rate: global internet traffic, +19% in 2025 (Cloudflare Radar 2025 Year in Review);
   - the own rate fades to the long-run one with a half-life of 90 days (an assumption: new-site growth slows as it grows);
   - the range: the slope's 80% interval (+/- 1.28 standard errors) fading fast (45 days) at the low end and slowly (180 days) at the high end,
     widened by the day-to-day scatter. */
export const GROWTH = { weekCap: 0.10, internetYear: 0.19, halfLife: 90, halfLo: 45, halfHi: 180, window: 28 };
export function growthForecast(days, horizon = 365) {
  const n = days.length;
  if (n < FORECAST_MIN_DAYS) return null;
  const w = Math.min(n, GROWTH.window), y = days.slice(n - w).map((v) => Math.log(Math.max(0, v) + 1));
  if (!days.some((v) => v > 0)) return { med: new Array(horizon).fill(0), lo: new Array(horizon).fill(0), hi: new Array(horizon).fill(0), params: null };
  const mx = (w - 1) / 2, my = y.reduce((a, b) => a + b, 0) / w;
  let sxy = 0, sxx = 0; for (let i = 0; i < w; i++) { sxy += (i - mx) * (y[i] - my); sxx += (i - mx) * (i - mx); }
  const b = sxx ? sxy / sxx : 0, a = my - b * mx;
  let sse = 0; for (let i = 0; i < w; i++) { const e = y[i] - (a + b * i); sse += e * e; }
  const sigma = Math.sqrt(sse / Math.max(1, w - 2)), se = sxx ? sigma / Math.sqrt(sxx) : 0, z = 1.2816;
  const cap = Math.log(1 + GROWTH.weekCap) / 7, clamp = (r) => Math.max(-cap, Math.min(cap, r)), gL = Math.log(1 + GROWTH.internetYear) / 365;
  const level = a + b * (w - 1);   // ln(visits + 1) on the last full day, from the line
  // log growth from the last full day to t days later, the rate fading from r to gL with half-life hl
  const G = (r, hl, t) => { const tau = hl / Math.LN2; return gL * t + (r - gL) * tau * (1 - Math.exp(-t / tau)); };
  const path = (r, hl, shift) => Array.from({ length: horizon }, (_, d) => Math.max(0, Math.exp(level + G(r, hl, d + 1) + shift) - 1));
  // a slope that is mostly noise is pulled toward the long-run rate: weight t²/(t²+1), t = (slope - long-run) / its standard error
  const tt = se > 0 ? (b - gL) / se : 99, wgt = (tt * tt) / (tt * tt + 1);
  const r = clamp(gL + (b - gL) * wgt), med = path(r, GROWTH.halfLife, 0);
  // each end takes the lower (higher) of a fast and a slow fade, so a falling site's range is the right way round too
  const rl = clamp(b - z * se), rh = clamp(b + z * se);
  const loA = path(rl, GROWTH.halfLo, -z * sigma), loB = path(rl, GROWTH.halfHi, -z * sigma), hiA = path(rh, GROWTH.halfLo, z * sigma), hiB = path(rh, GROWTH.halfHi, z * sigma);
  return {
    med,
    lo: med.map((v, d) => Math.min(v, loA[d], loB[d])),
    hi: med.map((v, d) => Math.max(v, hiA[d], hiB[d])),
    params: { weekNow: Math.exp(r * 7) - 1, weekMeasured: Math.exp(b * 7) - 1, days: w, level, rate: r, rateLo: rl, rateHi: rh, sigma },
  };
}
/* Demand projection (the one the owner page shows when Search Console answers): a new site is found, grows fast, then levels off at what people
   search for, and from there grows with the internet.
   - Ceiling: the site's own Search Console queries (last 28 days). For each query the clicks it would get at a better rank: impressions x the click
     rate of that rank (never less than today's clicks). Low / middle / high = every query at rank 10 / 3 / 1 (or its rank now, if better).
     Click rates: Sistrix's curve (80 million keywords: #1 28.5%, #2 15%, #3 11%, #10 2.5%) scaled to SE Ranking's 2026 median for #1 on non-brand
     searches (9.0%, after AI answers). Impressions at a poor rank undercount a query, so the ceiling is on the low side.
   - Only the search part of the visits rises to the ceiling; the rest (direct, links) grows with the internet.
   - The rise is a logistic S-curve with the site's own growth rate now (from growthModel's line: shrunk, capped at 10% a week).
   - Seasons: each month's interest in the site's topics, weighted by the site's own page mix (seasons.json); history is taken out of season
     before the fit and the projection is put back in season. */
export const CTR_AT = (pos) => {
  const p = Math.max(1, pos), sis = p <= 1 ? 28.5 : p <= 2 ? 28.5 + (15 - 28.5) * (p - 1) : p <= 3 ? 15 + (11 - 15) * (p - 2) : p <= 10 ? 11 * Math.pow(2.5 / 11, (p - 3) / 7) : 2.5 * Math.pow(10 / p, 2);
  return 0.09 * sis / 28.5;
};
/** how many times today's search clicks the queries could bring at rank `goal` (or better where the site already ranks better); null without enough data */
export function searchLift(gsc, goal) {
  const rows = gsc && gsc.tables && gsc.tables.query, tot = gsc && gsc.total;
  if (!rows || !tot || !(tot.c >= 5)) return null;
  let listed = 0, potential = 0;
  for (const r of rows) { listed += r.c; potential += Math.max(r.c, r.i * CTR_AT(Math.min(r.pos || goal, goal))); }
  return Math.min(500, Math.max(1, (tot.c - listed + potential) / tot.c));
}
const SEARCH_HOSTS = /(^|\.)(google|bing|yahoo|duckduckgo|yandex|baidu|naver|ecosia|qwant|brave|startpage|seznam|daum|so|sogou)\.[a-z.]+$/i;
/** the share of visits that came from a search engine (referrer table of /stats); null without a referrer table */
export function searchShare(refRows, mode) {
  if (!refRows || !refRows.length) return null;
  let all = 0, search = 0;
  for (const r of refRows) { const v = est(r, mode).v; all += v; if (SEARCH_HOSTS.test(String(r.k || "").trim())) search += v; }
  return all > 0 ? search / all : null;
}
/** the site's season: monthly factors of its categories (seasons.json) weighted by its page views per category; returns { months, at(date) } or null */
export function siteSeason(seasons, pathRows, mode) {
  if (!seasons || !seasons.months) return null;
  const w = {}; let all = 0;
  for (const r of pathRows || []) {
    const parts = String(r.k || "/").split("/").filter(Boolean), seg = parts[0] && /^[a-z]{2}$/.test(parts[0]) && parts.length > 1 ? parts[1] : parts[0];
    const cat = (seg && seasons.pages && seasons.pages[seg]) || "weather", n = est(r, mode).n;
    if (!seasons.months[cat] || !(n > 0)) continue;
    w[cat] = (w[cat] || 0) + n; all += n;
  }
  if (!all) { w.weather = 1; all = 1; }
  const raw = Array.from({ length: 12 }, (_, m) => Object.entries(w).reduce((a, [c, x]) => a + x / all * seasons.months[c][m], 0));
  const mean = raw.reduce((a, b) => a + b, 0) / 12, months = raw.map((v) => v / mean);
  // a day's factor: straight lines between the middles of the months
  const at = (date) => {
    const d = new Date(date), y = d.getFullYear(), m = d.getMonth(), dim = new Date(y, m + 1, 0).getDate(), pos = (d.getDate() - 0.5) / dim - 0.5;
    const other = pos >= 0 ? (m + 1) % 12 : (m + 11) % 12;
    return months[m] + (months[other] - months[m]) * Math.abs(pos);
  };
  return { months, at };
}
/* Page by page (the main projection once Search Console lists every page): the site is many pages, each with its own searches.
   - Every page Google shows: its impressions per day now (its 28-day impressions scaled to the latest day's total) x the click rate of its rank.
   - Every page Google has not shown yet (sitemap pages minus shown pages, per kind of page): the impressions of a typical shown page of the same kind,
     added as Google finds them, at the rate it has found them so far (share found = 1 - e^(-rate x days since the first impression)).
   - Ranks improve over months (Ahrefs, 2017: most pages that reach the top 10 take months to a year): low = ranks stay, middle = halfway to rank 10
     every 120 days, high = halfway to rank 3 every 60 days. Unseen pages: low = median page, middle = between median and mean, high = mean page,
     and the low end finds them at half the rate.
   The projection multiplies today's visits by (search clicks on day t) / (search clicks today), so the visits that follow search (returning
   visitors, shares) grow with it. */
export const PAGE_LANGS = /^(ja|zh|ko|es|pt|de|fr|it|id|ru|th|hi|ar)$/;
/** the kind of page a path is, for "a typical page like it": en/intl x map, city radar, deep (a page under a map, like /tap-water/paris), home */
export function pageKind(path) {
  const p = String(path || "/").split("?")[0].split("/").filter(Boolean);
  const lang = p[0] && PAGE_LANGS.test(p[0]) ? (p.shift(), "intl") : "en";
  const k = !p.length ? "home" : p[0] === "radar" && p[1] ? "city" : p.length > 1 ? "deep" : "map";
  return lang + "/" + k;
}
/** gsc: /search?pages=all answer; paths: every page in the sitemaps. Returns { pages, groups, lambda, found, total, perDay } or null */
export function pagePortfolio(gsc, paths) {
  const rows = gsc && gsc.tables && gsc.tables.allPages, days = (gsc && gsc.days) || [];
  if (!rows || !rows.length || !paths || !paths.length) return null;
  const byPath = new Map();
  for (const r of rows) {
    let p; try { p = new URL(r.k).pathname; } catch (e) { p = String(r.k); }
    const o = byPath.get(p) || { i: 0, c: 0, pw: 0 }; o.i += r.i; o.c += r.c; o.pw += (r.pos || 50) * r.i; byPath.set(p, o);
  }
  const shown = [...byPath.entries()].filter(([, o]) => o.i > 0).map(([p, o]) => ({ path: p, g: pageKind(p), i: o.i, pos: o.pw / o.i }));
  const sumI = shown.reduce((a, x) => a + x.i, 0), withI = days.filter((d) => d.i > 0);
  if (!shown.length || !sumI || !withI.length) return null;
  const perDay = withI[withI.length - 1].i, scale = perDay / sumI;   // 28-day impressions -> impressions a day now
  const pages = shown.map((x) => ({ g: x.g, i: x.i * scale, pos: x.pos }));
  const all = new Set(paths.map((p) => p.replace(/\/+$/, "") || "/")), seen = new Set(shown.map((x) => x.path.replace(/\/+$/, "") || "/"));
  const N = {}; for (const p of all) { const g = pageKind(p); N[g] = (N[g] || 0) + 1; }
  const groups = {};
  for (const x of pages) { const o = groups[x.g] || (groups[x.g] = { g: x.g, list: [], pw: 0 }); o.list.push(x.i); o.pw += x.pos * x.i; }
  const allI = pages.map((x) => x.i).sort((a, b) => a - b), allMean = sumI * scale / pages.length, allMed = allI[allI.length >> 1];
  let unseenTotal = 0;
  const out = Object.keys({ ...N, ...groups }).map((g) => {
    const o = groups[g], n = N[g] || 0, f = o ? o.list.length : 0;
    const list = o ? [...o.list].sort((a, b) => a - b) : [], mean = f ? list.reduce((a, b) => a + b, 0) / f : allMean, med = f ? list[f >> 1] : allMed;
    const unseen = Math.max(0, n - [...seen].filter((p) => pageKind(p) === g && all.has(p)).length);
    unseenTotal += unseen;
    const p90 = f >= 3 ? list[Math.min(f - 1, Math.floor(f * 0.9))] : allI[Math.min(allI.length - 1, Math.floor(allI.length * 0.9))];
    return { g, total: n, shown: f, unseen, mean: f >= 3 ? mean : allMean, med: f >= 3 ? med : allMed, p90, pos: o && o.pw ? o.pw / list.reduce((a, b) => a + b, 0) : 25 };
  });
  const first = new Date(withI[0].d), last = new Date(withI[withI.length - 1].d), age = Math.max(1, Math.round((last - first) / 864e5) + 1);
  const found = Math.min(0.95, shown.length / Math.max(shown.length, shown.length + unseenTotal));
  return { pages, groups: out, lambda: -Math.log(1 - found) / age, found: shown.length, total: shown.length + unseenTotal, perDay, age };
}
/** the ceiling of search clicks on day t (1..horizon), as a multiple of the clicks today, for one scenario of pagePortfolio:
    every page grows to at least a typical page of its kind (low: the median, middle: the mean, high: the 90th percentile of the pages of that kind
    Google shows now), pages not shown yet join as Google finds them, and ranks improve (see above) */
export function clickMultiplier(pf, scenario = "med", horizon = 366) {
  // pages are days old when this is first used, so "a page of its kind" today is a young page: the middle lets every page grow to what the best tenth already get
  const S = { poor: { goal: null, hl: 240, typ: "med", lam: 0.3 }, lo: { goal: 10, hl: 120, typ: "mean", lam: 0.5 }, exp: { goal: 10, hl: 120, typ: "mean", lam: 1 }, med: { goal: 10, hl: 120, typ: "p90", lam: 1 }, hi: { goal: 3, hl: 60, typ: "p90", lam: 1 } }[scenario];
  const rankAt = (pos, t) => (S.goal == null || pos <= S.goal ? pos : S.goal + (pos - S.goal) * Math.pow(0.5, t / S.hl));
  const G = Object.fromEntries(pf.groups.map((g) => [g.g, g]));
  // [impressions a day when grown, rank now, share present at day t]
  const items = pf.pages.map((x) => [Math.max(x.i, (G[x.g] && G[x.g][S.typ]) || 0), x.pos, () => 1]);
  for (const g of pf.groups) if (g.unseen > 0) { const lam = pf.lambda * S.lam; items.push([g.unseen * g[S.typ], g.pos, (t) => 1 - Math.exp(-lam * t)]); }
  const c0 = pf.pages.reduce((a, x) => a + x.i * CTR_AT(x.pos), 0);
  const clicks = (t) => items.reduce((a, [i, pos, share]) => a + i * share(t) * CTR_AT(rankAt(pos, t)), 0);
  return Array.from({ length: horizon }, (_, d) => (c0 > 0 ? clicks(d + 1) / c0 : 1));
}
/** days = full days, oldest first, the last one is yesterday of `today` (Date); opts: { horizon, season (siteSeason or null), share (search share), lift: {lo, med, hi} or null,
    mult: {lo, med, hi} (clickMultiplier arrays; when given they drive the projection) }.
    Returns { med, lo, hi, params } from today on, or null with too few days. Without lift the search part follows growthForecast's fading rate instead of an S-curve. */
/** where a new site's search traffic levels off, as a multiple of its first weeks (M), and the days to 90% of it (T90).
    Sources (Dec 2026): Ahrefs "How long does it take to rank" (2017, 2025): 41% of the pages that reach the top 10 in a year do it in month 1, few after month 6,
    the average #1 page is 5 years old; Hackernoon programmatic-SEO case: impressions x123 in 3 months; first-weeks to plateau 3x-15x in impressions, and
    clicks x3 more as rank moves from about 20 to about 9 (CTR curve above). Competitors (Semrush estimates, 2025): niche weather maps 1.5-3.5M visits a month
    (tropicaltidbits, spaceweatherlive, nullschool), zoom.earth 13-19M, ventusky 11-18M, windy 40-60M, all years old; search-only part: nullschool 184K, zoom.earth 985K.
    So a well-run site of this kind (5,900 pages) reaches 50K-500K visits a month in a year: GOOD is 20x the first weeks, GREAT 60x (zoom.earth-like).
    Those competitors are the survivors, so the EXPECTED line is lower: Ahrefs (2023, 1M random pages): only 1.7% of new pages reach the top 10 within a year (6.1% when
    empty pages are left out); Semrush: 4.2% of new domains keep a top-10 keyword for all 13 months. Earthdar starts well above a typical new site, so the expected line
    is half of GOOD, not a tenth. These multiples are judgment anchored to those figures, not measured percentiles; no public dataset gives a month-by-month curve for new sites.
    Keys: poor (about the 10th percentile), lo = LOW (25th), med = EXPECTED (50th), hi = GOOD (75th), great (90th). */
export const PLATEAU = { poor: { M: 2.5, T90: 720 }, lo: { M: 5, T90: 540 }, med: { M: 10, T90: 450 }, hi: { M: 20, T90: 400 }, great: { M: 60, T90: 365 } };
const PCT_Z = [-1.2816, -0.6745, 0, 0.6745, 1.2816], PHI = (z) => { const t = 1 / (1 + 0.2316419 * Math.abs(z)), d = 0.3989423 * Math.exp(-z * z / 2), p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274)))); return z > 0 ? 1 - p : p; };
/** the chance that the day's value ends above x, reading poor, low, expected, good and great as the 10th, 25th, 50th, 75th and 90th percentile (a rough reading: they are scenarios) */
export function chanceAbove(v, x) {
  const ys = [v.poor, v.lo, v.med, v.hi, v.great].map(Number);
  if (!(ys[2] > 0) || ys.some((y) => !(y > 0))) return x <= ys[2] ? 1 : 0;
  const ln = ys.map((y, i) => Math.log(y) + i * 1e-9), lx = Math.log(Math.max(x, 1e-9));
  let i = 0; while (i < 3 && lx > ln[i + 1]) i++;
  const z = PCT_Z[i] + (lx - ln[i]) / (ln[i + 1] - ln[i]) * (PCT_Z[i + 1] - PCT_Z[i]);
  return 1 - PHI(z);
}
const DAMP = 0.85;   // the trend keeps 85% of itself each day (half-life about 4 days; Hyndman and Athanasopoulos keep the damping between 0.8 and 0.98)
const TREND_CAP = Math.LN2 / 7;   // the trend counts for at most doubling or halving a week: a launch ramp (10 to 300 visits in a week) is not a rate to keep
export function demandForecast(days, today, opts = {}) {
  const horizon = opts.horizon || 365, n = days.length;
  if (n < FORECAST_MIN_DAYS) return null;
  const S = opts.season ? opts.season.at : () => 1, dayAt = (i) => { const d = new Date(today); d.setDate(d.getDate() + i); return d; };
  const flat = days.map((v, i) => Math.max(0, v) / S(dayAt(i - n)));   // out of season
  const base = growthForecast(flat, 1);
  if (!base || !base.params) return { med: new Array(horizon).fill(0), lo: new Array(horizon).fill(0), hi: new Array(horizon).fill(0), params: null };
  const { rate, rateLo, rateHi, sigma } = base.params, z = 1.2816, gL = Math.log(1 + GROWTH.internetYear) / 365;
  if (opts.mult && opts.mult.med) {
    // page by page: start where the site is (the last full day, out of season), rise on an S-curve at the growth of the last 7 days
    // (at most doubling every 2 days) toward the page-by-page ceiling, which itself moves as pages are found and ranks improve
    const M = opts.mult;
    const y7 = flat.slice(-7).map((v) => Math.log(v + 1)), k7 = y7.length, mx7 = (k7 - 1) / 2, my7 = y7.reduce((p, q) => p + q, 0) / k7;
    let sxy = 0, sxx = 0; y7.forEach((v, i) => { sxy += (i - mx7) * (v - my7); sxx += (i - mx7) * (i - mx7); });
    const r7 = Math.max(-Math.LN2 / 2, Math.min(Math.LN2 / 2, sxx ? sxy / sxx : 0));   // signed: the last 7 days' growth or loss a day (log slope); a fall pulls the line down
    // the starting level: where the line through the last 7 days ends (log scale), not the last day alone, so one unusual day does not lift or sink the whole year
    const fit = Math.exp(my7 + (sxx ? sxy / sxx : 0) * mx7) - 1, v0 = fit > 0 ? fit : flat.reduce((p, q) => p + q, 0) / flat.length || 1;
    // two phases, both Gompertz curves in log (fast early rise, long tail), from yesterday's level on yesterday's slope:
    // 1. discovery: Google finding and first ranking the pages (the page-by-page data says how far: half its 60-day ceiling, kept between 30% and 60% of the climb);
    // 2. maturing: pages gain rank and links toward the plateau (PLATEAU, from competitors and SEO studies), 90% of the way there at T90.
    // The plateau is a multiple of the first weeks; the site's own clock (age) uses up that climb, so it does not grow again with each new level.
    const age = Math.max(0, (opts.age || 7) - 7);
    const path = (P, Kp, r) => {
      const B = Math.log(P.M), cAll = Math.log(B / 0.10536) / P.T90;
      const left = Math.max(Math.log(Math.max(1.05, Kp[Math.min(364, Kp.length - 1)])), B * Math.exp(-cAll * age));
      const B1 = Math.min(0.6 * left, Math.max(0.3 * left, 0.5 * Math.log(Math.max(1, Kp[Math.min(59, Kp.length - 1)])))), B2 = left - B1;
      const T2 = Math.max(90, P.T90 - age), c2 = B2 > 0.10536 ? Math.log(B2 / 0.10536) / T2 : 1 / 90;
      const c1 = Math.max(Math.LN10 / 120, (r - B2 * c2) / B1);
      return { arr: Array.from({ length: horizon }, (_, d) => {
        const t = d + 1, x = Math.exp(B1 * (1 - Math.exp(-c1 * t)) + B2 * (1 - Math.exp(-c2 * t)));
        return Math.max(0, v0 * x * Math.exp(gL * t) * S(dayAt(d)));
      }), K: v0 * Math.exp(left), t90: Math.round(Math.log(B2 / 0.10536 > 1 ? B2 / 0.10536 : 1) / c2) };
    };
    // five scenarios: poor, low, expected, good, great (the page-by-page ceilings: poor and low the slow ones, expected the typical page, good and great the best tenth)
    const pPoor = path(PLATEAU.poor, M.poor || M.lo || M.med, r7 / 3), pLo = path(PLATEAU.lo, M.lo || M.med, r7 / 2), pm = path(PLATEAU.med, M.exp || M.med, r7),
      pHi = path(PLATEAU.hi, M.med, r7), pGr = path(PLATEAU.great, M.hi || M.med, r7);
    // The expected line is a damped-trend forecast, the standard method (Gardner and McKenzie 1985; Hyndman and Athanasopoulos, "Forecasting: Principles and Practice", ETS(A,Ad,N)),
    // run on log visits: today's level is the line through the last 7 days, the trend is that line's slope (growth or loss a day), and the trend fades by DAMP each day, so the
    // line follows the last week's direction and flattens over a few weeks. It cannot pass the page-by-page plateau (pm.K), which only caps it.
    const rT = Math.max(-TREND_CAP, Math.min(TREND_CAP, r7)), damp = (t) => rT * DAMP * (1 - Math.pow(DAMP, t)) / (1 - DAMP);
    const med = Array.from({ length: horizon }, (_, d) => { const t = d + 1, f = Math.exp(gL * t) * S(dayAt(d)); return Math.max(0, Math.min(v0 * Math.exp(damp(t)) * f, pm.K * f)); });
    // the low side keeps the scenarios' own spread below the expected line (low and poor as a share of the plateau curve), the high side is the growth scenario or the line itself
    const lo = med.map((m, d) => m * Math.min(1, pLo.arr[d] / Math.max(1e-9, pm.arr[d])));
    const hi = pHi.arr.map((v, d) => Math.max(v, med[d]));
    const poor = med.map((m, d) => Math.min(lo[d], m * Math.min(1, pPoor.arr[d] / Math.max(1e-9, pm.arr[d])))), great = pGr.arr.map((v, d) => Math.max(v, hi[d]));
    return {
      med, lo, hi, poor, great,
      params: { phi: DAMP, weekNow: Math.exp(rT * 7) - 1, weekMeasured: base.params.weekMeasured, days: 7, level: v0, pages: true, ceiling: (M.exp || M.med)[(M.exp || M.med).length - 1],
        plateau: { poor: pPoor.K, lo: pLo.K, med: pm.K, hi: pHi.K, great: pGr.K }, t90: pm.t90 },
    };
  }
  // today's level: the mean of the last 7 days (out of season), moved on by 3.5 days of the growth rate (a line's end overshoots once the curve bends)
  const last = flat.slice(-7), v0 = last.reduce((p, q) => p + q, 0) / last.length * Math.exp(rate * (last.length / 2)), share = opts.share == null ? 0.5 : Math.min(1, Math.max(0, opts.share));
  const s0 = v0 * share, o0 = v0 - s0;
  const fade = (r, hl, t) => { const tau = hl / Math.LN2; return gL * t + (r - gL) * tau * (1 - Math.exp(-t / tau)); };
  const searchAt = (r, lift, hl, t) => {
    if (!(s0 > 0)) return 0;
    if (lift == null || r <= gL || lift <= 1.0001) return s0 * Math.exp(lift != null && lift <= 1.0001 ? gL * t : fade(r, hl, t));   // no ceiling known, falling, or already there
    const K = s0 * lift;
    return Math.exp(gL * t) * K / (1 + (K / s0 - 1) * Math.exp(-r * t));
  };
  const L = opts.lift || null;
  const path = (r, lift, hl, shift) => Array.from({ length: horizon }, (_, d) => {
    const t = d + 1;   // days after the last full day
    return Math.max(0, (searchAt(r, lift, hl, t) + o0 * Math.exp(gL * t)) * Math.exp(shift) * S(dayAt(d)));
  });
  const med = path(rate, L && L.med, GROWTH.halfLife, 0);
  const loA = path(rateLo, L && L.lo, GROWTH.halfLo, -z * sigma), loB = path(rateLo, L && L.lo, GROWTH.halfHi, -z * sigma);
  const hiA = path(rateHi, L && L.hi, GROWTH.halfLo, z * sigma), hiB = path(rateHi, L && L.hi, GROWTH.halfHi, z * sigma);
  return {
    med, lo: med.map((v, d) => Math.min(v, loA[d], loB[d])), hi: med.map((v, d) => Math.max(v, hiA[d], hiB[d])),
    params: { weekNow: base.params.weekNow, weekMeasured: base.params.weekMeasured, days: base.params.days, share, lift: L, level: v0 },
  };
}
/** moves a forecast so that its first day starts `gap` higher (or lower): the gap fades by the model's own damping, so the far end is the trend again.
    `fc` is forecast() with one extra day in front: its first value is the day already running. Returns the next `fc.med.length - 1` days. */
export function anchorForecast(fc, gap) {
  const phi = fc.params && fc.params.phi > 0 ? fc.params.phi : 0.9;
  const shift = (arr) => arr.slice(1).map((v, d) => Math.max(0, v + gap * Math.pow(phi, d + 1)));
  return { med: shift(fc.med), lo: shift(fc.lo), hi: shift(fc.hi), ...(fc.poor ? { poor: shift(fc.poor), great: shift(fc.great) } : {}), params: fc.params };
}

/* "N more / N less than ..." tiles: each rolling window (Day, Week, Month, Year: 24, 168, 720, 8760 whole hours) against the window of the same length right before it.
   `windows` is the worker's /stats-compare answer: [{ hours, cur: {n, v, s}, prev: {n, v, s} }] (a total per window, so no hourly rows are needed); `key` is "v" (visits) or "n" (page views).
   Each tile: { label, hours, cur, prev, text ("5 more", "3 less", "Same"), than } or { label, off: reason } when Cloudflare refused that window. */
const WINDOW_LABEL = { 24: "Last 24 hours", 168: "Last 7 days", 720: "Last 30 days", 8760: "Last 365 days" };
const WINDOW_NAME = { 24: "24 hours", 168: "7 days", 720: "30 days", 8760: "365 days" };
export function compareTiles(windows, mode, key) {
  return (windows || []).map((w) => {
    const label = WINDOW_LABEL[w.hours] || "Last " + w.hours + " hours";
    if (!w.cur || !w.prev) return { label, hours: w.hours, off: w.error || "Not available" };
    const c = est(w.cur, mode)[key], p = est(w.prev, mode)[key], d = Math.abs(c - p).toLocaleString("en-US");
    return { label, hours: w.hours, cur: c, prev: p, text: c === p ? "Same" : d + (c > p ? " more" : " less"), than: "than the " + (WINDOW_NAME[w.hours] ? "previous " + WINDOW_NAME[w.hours] : "window before") + " (" + p.toLocaleString("en-US") + ")" };
  });
}
