// Pure functions of the water and climate builders and layer (tested by tools/waterclimate.test.mjs).

/** The CDEC "RES" report page -> { date: "YYYY-MM-DD", rows: [{ id, name, basin, capacity, avg }] } (12 cells a row; "---" = no value) */
export function parseReport(html) {
  const num = (s) => { const t = String(s).replace(/<[^>]*>/g, "").replace(/,/g, "").trim(); return /^-?\d+(\.\d+)?$/.test(t) ? Number(t) : null; };
  const m = /Ending at midnight - (\d\d)\/(\d\d)\/(\d{4})/i.exec(html);
  const rows = []; let basin = "";
  for (const tr of html.split(/<tr[\s>]/i).slice(1)) {
    const h = /<th[^>]*colspan="12"[^>]*>([^<]*)</i.exec(tr);
    if (h) { basin = h[1].trim(); continue; }
    const cells = [...tr.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((c) => c[1]);
    if (cells.length !== 12) continue;
    const id = cells[1].replace(/<[^>]*>/g, "").trim();
    if (!/^[A-Z0-9]{3}$/.test(id)) continue;
    rows.push({ id, name: cells[0].replace(/<[^>]*>/g, "").trim(), basin: basin.replace(/\s+RIVERS?$/i, "").replace(/&amp;/g, "&"), capacity: num(cells[2]), avg: num(cells[7]) });
  }
  return { date: m ? m[3] + "-" + m[1] + "-" + m[2] : null, rows };
}

/** CDEC station page -> { lat, lon } or null */
export function parseMeta(html) {
  const t = String(html).replace(/<[^>]+>/g, " ").replace(/&#176;?/g, " ");
  const la = /Latitude\s+(-?\d+\.\d+)/i.exec(t), lo = /Longitude\s+(-?\d+\.\d+)/i.exec(t);
  if (!la || !lo) return null;
  const lat = Number(la[1]), lon = Number(lo[1]);
  return lat > 31 && lat < 43 && lon < -113 && lon > -125 ? { lat, lon } : null;
}

/** CDEC daily rows of one station (value -9999 = none) -> { value, date, weekAgo } of the newest real reading, or null */
export function pickReadings(list) {
  const ok = list.filter((x) => typeof x.value === "number" && x.value > 0).map((x) => { const m = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(x.date); return { v: x.value, d: m[1] + "-" + m[2].padStart(2, "0") + "-" + m[3].padStart(2, "0") }; }).sort((a, b) => (a.d < b.d ? -1 : 1));
  if (!ok.length) return null;
  const last = ok[ok.length - 1], t = Date.parse(last.d) - 7 * 864e5;
  let wk = null, best = 4 * 864e5;
  for (const x of ok) { const dt = Math.abs(Date.parse(x.d) - t); if (dt <= best) { best = dt; wk = x.v; } }
  return { value: last.v, date: last.d, weekAgo: wk !== null && last.d !== ok[0].d ? wk : null };
}

const STATES = new Set("AL AK AZ AR CA CO CT DE FL GA HI ID IL IN IA KS KY LA ME MD MA MI MN MS MO MT NE NV NH NJ NM NY NC ND OH OK OR PA RI SC SD TN TX UT VT VA WA WV WI WY DC PR".split(" "));
const SMALL = { NEAR: "near", NR: "near", ON: "on", FROM: "from", TO: "to", AT: "at", ABV: "above", BLW: "below", RES: "Reservoir", RSVR: "Reservoir", DAM: "Dam", NO: "No.", OF: "of", THE: "the", AND: "and", IN: "in" };
/** a USGS site name: ALL CAPS names become Title Case ("ALISAL RES NR SOLVANG" -> "Alisal Reservoir near Solvang"); mixed-case names are kept */
export function siteName(n) {
  n = String(n).replace(/\s+/g, " ").trim();
  if (/[a-z]/.test(n)) return n;
  return n.split(" ").map((w, i) => (SMALL[w] && (i > 0 || /^(RES|RSVR|DAM)$/.test(w)) ? SMALL[w] : w.charAt(0) + w.slice(1).toLowerCase())).join(" ");
}

/** USGS daily-value time series (one per site and parameter) -> one row per site: { id, name, lat, lon, st, ft (latest), date, d7 (change over about a week), n } */
export function lakeRows(json) {
  const PREF = ["62614", "62615", "00062", "72020"], by = {};
  for (const s of json.value.timeSeries) {
    const code = s.variable.variableCode[0].value, nd = s.variable.noDataValue, si = s.sourceInfo, id = si.siteCode[0].value;
    const vals = (s.values[0] ? s.values[0].value : []).map((v) => ({ d: v.dateTime.slice(0, 10), v: Number(v.value) })).filter((v) => isFinite(v.v) && v.v !== nd && v.v > -900 && v.v < 20000).sort((a, b) => (a.d < b.d ? -1 : 1));
    if (!vals.length || !PREF.includes(code)) continue;
    const cur = by[id];
    if (!cur || PREF.indexOf(code) < PREF.indexOf(cur.code) || (code === cur.code && vals.length > cur.vals.length)) by[id] = { id, code, name: si.siteName, lat: si.geoLocation.geogLocation.latitude, lon: si.geoLocation.geogLocation.longitude, vals };
  }
  const rows = [];
  for (const k of Object.keys(by)) {
    const s = by[k], last = s.vals[s.vals.length - 1], first = s.vals[0];
    const days = (Date.parse(last.d) - Date.parse(first.d)) / 864e5;
    const m = /(?:,\s*|\s)([A-Z]{2}(?:-[A-Z]{2})*)\s*$/.exec(s.name), okSt = m && m[1].split("-").every((c) => STATES.has(c));
    rows.push({ id: s.id, name: siteName(okSt ? s.name.slice(0, m.index) : s.name), lat: s.lat, lon: s.lon, st: okSt ? m[1] : "", ft: last.v, date: last.d, d7: days >= 4 ? Math.round((last.v - first.v) * 100) / 100 : null, days, code: s.code });
  }
  return rows;
}
