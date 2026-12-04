// The inputs of the daily digest and the bots that other features write, read ONLY when they exist. A missing file is not an error: the page and the
// posts simply have no Aurora or Extremes part. Each input has a list of R2 keys (bucket earthdar-gfs) tried in order, then the same file at
// https://earthdar.com/data/<key> (what the Worker serves for a /data/<prefix>/ that the other feature added); set the environment variable to
// use one key instead. THIS IS THE ONE PLACE TO CHANGE when the aurora and extremes features are connected: fix the key below, or the field names the
// normalizer reads, and nothing else.
//
//   AURORA   env AURORA_KEY      default key aurora/alert.json (written by pipeline/aurora/build-aurora.mjs)
//     what is read: the Kp now or the highest Kp of the forecast (kp, kpNow, kp_now, kpMax, kp_max, maxKp, forecast.kp, current.kp), optionally g (NOAA G scale 1-5;
//     else computed from Kp: G = Kp - 4), a state word (state, status, level, headline), a page address starting with "/" (url, page) and a time (updated,
//     updatedAt, time, generated: older than 12 hours = ignored)
//   EXTREMES env EXTREMES_KEY    default keys extremes/latest.json, data/extremes/latest.json
//     what is read: a list (the file itself, or items / extremes / records) of { label | title | name, value | text, unit?, place | city | location, url? },
//     or an object with one entry per record { hottest: { value, unit, place }, coldest: ..., windiest: ... }; at most 6 are kept
//   LAUNCHES (off unless --launches): Launch Library 2 (The Space Devs), one request per run. The catalog marks it ads:false (no commercial terms stated), so it
//     stays off until the owner has asked The Space Devs.
import { firstOf, http, log } from "../lib/r2store-digest.mjs";
import { ORIGIN } from "../../src/events.js";

/** the R2 keys in order, then (in the real bucket only) the same file by its public address https://earthdar.com/data/<key>, in case the other feature serves it from a prefix of /data */
async function find(store, list) {
  const f = await firstOf(store, list);
  if (f || store.kind !== "R2") return f;
  for (const k of list) {
    const url = ORIGIN + "/data/" + k.replace(/^data\//, "");
    try { const r = await http(url, { timeout: 15000 }); if (r.ok && /json/.test(r.headers.get("content-type") || "")) return { key: url, value: await r.json() }; } catch (e) { /* not there */ }
  }
  return null;
}
const keys = (env, list) => (process.env[env] ? [process.env[env]] : list);
const num = (v) => { const n = typeof v === "string" ? parseFloat(v) : v; return typeof n === "number" && Number.isFinite(n) ? n : null; };
const pick = (o, names) => { for (const n of names) { const v = n.split(".").reduce((x, k) => (x == null ? x : x[k]), o); if (v != null && v !== "") return v; } return null; };
const fresh = (o, hours) => { const t = pick(o, ["updated", "updatedAt", "time", "generated", "generatedAt"]); const ms = t == null ? NaN : typeof t === "number" ? (t < 1e12 ? t * 1000 : t) : Date.parse(t); return Number.isFinite(ms) ? Date.now() - ms < hours * 3600e3 : true; };

/** the aurora alert state -> { kp, g, state, url } or null */
export function normalizeAurora(raw) {
  if (!raw || typeof raw !== "object" || !fresh(raw, 12)) return null;
  const kp = num(pick(raw, ["now.kp", "kp", "kpNow", "kp_now", "kpMax", "kp_max", "maxKp", "max_kp", "forecast.kp", "current.kp"]));
  const gIn = num(pick(raw, ["g", "gScale", "g_scale"]));
  const g = gIn != null ? Math.max(0, Math.min(5, Math.round(gIn))) : kp != null && kp >= 5 ? Math.min(5, Math.round(kp) - 4) : 0;
  const stateRaw = pick(raw, ["headline", "state", "status", "level"]);
  const state = typeof stateRaw === "string" && stateRaw.length <= 60 ? stateRaw : null;
  const page = pick(raw, ["url", "page"]);
  const url = typeof page === "string" && /^\/[a-z0-9\-/]*$/i.test(page) ? page : null;
  if (kp == null && !state && !g) return null;
  return { kp: kp != null ? Math.round(kp * 10) / 10 : null, g, state, url };
}

/** the extremes file -> [{ label, value, place, url? }] or null */
export function normalizeExtremes(raw) {
  // the extremes feature's own file (pipeline/extremes/build-extremes.mjs, schema 1): the #1 of each list, with its page
  if (raw && raw.schema === 1 && raw.hottest) {
    if (!fresh(Object.assign({ updated: raw.generated }, raw), 24)) return null;
    const ROWS = [["Hottest", "hottest", "model", "°C", "/hottest-place-on-earth"], ["Coldest", "coldest", "model", "°C", "/coldest-place-on-earth"], ["Windiest", "windiest", "land", " m/s", "/windiest-place-on-earth"],
      ["Most rain (24 h)", "rainiest", "items", " mm", "/rainiest-place-on-earth"], ["Most snow (24 h)", "snowiest", "items", " cm", "/snowiest-place-on-earth"], ["Highest waves", "waves", "items", " m", "/highest-waves-right-now"]];
    const US = { "°C": (v) => Math.round(v * 9 / 5 + 32) + "°F", " m/s": (v) => Math.round(v * 2.237) + " mph", " mm": (v) => (v / 25.4).toFixed(1) + " in", " cm": (v) => (v / 2.54).toFixed(1) + " in", " m": (v) => Math.round(v * 3.281) + " ft" };
    const out = [];
    for (const [label, k, list, unit, url] of ROWS) { const it = raw[k] && raw[k][list] && raw[k][list][0]; if (it && it.v != null) out.push({ label, value: (Math.round(it.v * 10) / 10) + unit + " (" + US[unit](it.v) + ")", place: [it.place, it.where].filter(Boolean).join(", "), url }); }
    return out.length ? out : null;
  }
  let items = Array.isArray(raw) ? raw : raw && typeof raw === "object" ? pick(raw, ["items", "extremes", "records"]) : null;
  if (!items && raw && typeof raw === "object" && !Array.isArray(raw)) {
    if (!fresh(raw, 24)) return null;
    items = Object.entries(raw).filter(([, v]) => v && typeof v === "object" && !Array.isArray(v)).map(([k, v]) => Object.assign({ label: k.replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_-]/g, " ") }, v));
  } else if (raw && !Array.isArray(raw) && !fresh(raw, 24)) return null;
  if (!Array.isArray(items)) return null;
  const out = [];
  for (const it of items) {
    if (!it || typeof it !== "object") continue;
    let label = pick(it, ["label", "title", "name"]), value = pick(it, ["value", "text"]), place = pick(it, ["place", "city", "location"]), url = pick(it, ["url", "page"]);
    if (value == null) continue;
    const unit = pick(it, ["unit"]);
    if (typeof value === "number") value = (Math.round(value * 10) / 10) + (unit ? " " + unit : "");
    if (label == null) continue;
    label = String(label).replace(/^./, (c) => c.toUpperCase());
    if (place && typeof place === "object") place = pick(place, ["name", "city"]);
    out.push({ label: label.slice(0, 40), value: String(value).slice(0, 40), place: place ? String(place).slice(0, 60) : "", url: typeof url === "string" && /^\/[a-z0-9\-/]*$/i.test(url) ? url : undefined });
    if (out.length === 6) break;
  }
  return out.length ? out : null;
}

export async function loadAurora(store) {
  const f = await find(store, keys("AURORA_KEY", ["aurora/alert.json"]));
  if (!f) return null;
  const a = normalizeAurora(f.value);
  log("aurora input", f.key + ":", a ? JSON.stringify(a) : "nothing usable");
  return a;
}
export async function loadExtremes(store) {
  const f = await find(store, keys("EXTREMES_KEY", ["extremes/latest.json", "data/extremes/latest.json"]));
  if (!f) return null;
  const x = normalizeExtremes(f.value);
  log("extremes input", f.key + ":", x ? x.length + " records" : "nothing usable");
  return x;
}

/** the next launches within a week (Launch Library 2); [] when the service does not answer */
export async function loadLaunches(now = Date.now()) {
  try {
    const r = await http("https://ll.thespacedevs.com/2.2.0/launch/upcoming/?limit=8&mode=list&hide_recent_previous=true", { timeout: 20000 });
    if (!r.ok) throw new Error("status " + r.status);
    const j = await r.json();
    return (j.results || []).map((l) => ({ name: String(l.name || "").slice(0, 80), t: l.net && new Date(l.net).toISOString().slice(0, 19) + "Z", by: String(l.lsp_name || (l.launch_service_provider && l.launch_service_provider.name) || "").slice(0, 40), pad: String((l.pad && l.pad.name) || (typeof l.location === "string" ? l.location : l.location && l.location.name) || "").slice(0, 60),
      ok: !l.status || /go|success|tbc/i.test(l.status.abbrev || l.status.name || "go") })).filter((l) => l.t && l.ok && Date.parse(l.t) > now && Date.parse(l.t) < now + 7 * 864e5).slice(0, 3).map(({ ok, ...x }) => x);
  } catch (e) { log("::warning::launches:", e.message); return []; }
}
