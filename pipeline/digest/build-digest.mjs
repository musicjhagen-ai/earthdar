// The data of the "Today on Earth" pages (/today, /today/<date>, /today/archive, /feeds/today.xml; src/today.js, src/today-route.js).
//   node pipeline/digest/build-digest.mjs [--dir <folder>] [--upload] [--backfill N] [--date yyyy-mm-dd] [--force] [--launches] [--print]
// Runs in .github/workflows/events.yml right after the events build (hourly). It reads
//   R2 events/quakes/index.json, events/storms/index.json, events/storms/<year>/<slug>.json   (written by pipeline/events/build-events.mjs: the event pages)
//   USGS earthquake catalog, magnitude 4.5+ (public domain; one request per digest built)
//   public/data/static/meteors.json and eclipses.json (through src/sky-events.js) and astronomy-engine for the Moon
//   when they exist: aurora and extremes files (pipeline/digest/optional.mjs says which keys), and with --launches Launch Library 2
// and writes (R2 earthdar-gfs, or the --dir folder when there is no --upload; only files whose content changed):
//   today/latest.json         /today: the LAST 24 HOURS (quakes of the last 24 h, storms with a track point in it or active now, the sky of today), every run
//   today/<yyyy-mm-dd>.json   /today/<date>: one finished UTC day, built once (final), the first run after midnight UTC
//   today/index.json          the finished days (archive, feed, sitemap, previous and next day) and the date of latest.json
// Why a rolling window for /today: a page for the calendar day would be empty just after midnight UTC. The calendar days are the archive.
// --backfill N also builds the N finished days before today (once, to start the archive; no aurora or extremes then: those exist only for "now").
// Cost: about 10 to 20 seconds a run (a handful of small reads, one USGS request), three small R2 writes an hour (latest.json, index.json and, after
// midnight UTC, the day that ended).
import { createHash } from "node:crypto";
import { openStore, http, log, pool } from "../lib/r2store-digest.mjs";
import { catOf } from "../../src/events.js";
import { headline, tagOf, summaryOf, digestSentences } from "../../src/today.js";
import { skyFor } from "./sky.mjs";
import { loadAurora, loadExtremes, loadLaunches } from "./optional.mjs";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true; };
const store = openStore({ dir: arg("dir", "pipeline/out/events"), upload: !!arg("upload", false) });
const BACKFILL = Number(arg("backfill", 0)) || 0, LAUNCHES = !!arg("launches", false), PRINT = !!arg("print", false), FORCE = !!arg("force", false);
const WINDOW = 24;   // hours of /today
const now = new Date(), nowIso = now.toISOString().slice(0, 19) + "Z";
const TODAY = arg("date", now.toISOString().slice(0, 10));
const addDays = (d, n) => new Date(Date.parse(d + "T12:00:00Z") + n * 864e5).toISOString().slice(0, 10);
const hashOf = (o) => createHash("sha1").update(JSON.stringify(o)).digest("hex").slice(0, 12);
const r1 = (x) => Math.round(x * 10) / 10;
const usgsTime = (ms) => new Date(ms).toISOString().slice(0, 19);

/* ---------------------------------------------------------------- earthquakes between two moments */
async function quakesFor(t0, t1, quakeIdx) {
  const url = "https://earthquake.usgs.gov/fdsnws/event/1/query?format=geojson&eventtype=earthquake&orderby=magnitude&limit=300&minmagnitude=4.5&starttime=" + usgsTime(t0) + "&endtime=" + usgsTime(t1);
  const r = await http(url, { timeout: 60000 });
  if (!r.ok) throw new Error("USGS " + r.status);
  const feats = ((await r.json()).features || []).filter((f) => f.properties.mag != null && (!f.properties.type || f.properties.type === "earthquake"));
  const slugOf = new Map(((quakeIdx && quakeIdx.quakes) || []).map((q) => [q.id, q.slug]));
  const mag = (f) => Math.round(f.properties.mag * 10) / 10;
  const n5 = feats.filter((f) => mag(f) >= 5).length, n6 = feats.filter((f) => mag(f) >= 6).length;
  const pick = n5 ? feats.filter((f) => mag(f) >= 5).slice(0, 12) : feats.slice(0, 5);
  const list = pick.map((f) => {
    const p = f.properties, c = f.geometry.coordinates, o = { id: f.id, t: p.time, m: mag(f), place: p.place || "", lat: r1(c[1]), lon: r1(c[0]), d: r1(c[2]), u: p.url };
    if (slugOf.has(f.id)) o.slug = slugOf.get(f.id);
    if (p.alert) o.alert = p.alert;
    return o;
  }).sort((a, b) => b.m - a.m || a.t - b.t);
  return { n45: feats.length, n5, n6, list };
}

/* ---------------------------------------------------------------- the storms between two moments (from the track files of the event pages) */
async function stormsFor(s0, s1, rolling, stormIdx) {
  const out = [];
  const cand = ((stormIdx && stormIdx.storms) || []).filter((s) => (Date.parse(s.start) < s1 && Date.parse(s.end) >= s0) || (rolling && s.active));
  await pool(cand, 4, async (s) => {
    const f = await store.get("events/storms/" + s.year + "/" + s.slug + ".json");
    if (!f || !f.track || !f.track.length) return;
    const pts = f.track.map((p) => ({ p, t: Date.parse(p[4]) })), inWin = pts.filter((x) => x.t >= s0 && x.t < s1);
    if (!inWin.length && !(rolling && s.active)) return;
    const last = (inWin.length ? inWin : pts)[(inWin.length ? inWin : pts).length - 1].p, before = pts.filter((x) => x.t < s0).pop(), ref = before ? before.p : (inWin[0] || pts[0]).p;
    const cat = catOf(last[2] || 0), up = cat >= 1 && cat > catOf(ref[2] || 0) ? cat : undefined;
    const o = { key: s.key, name: s.name, slug: s.slug, year: s.year, basin: s.basin, kt: last[2] || 0, lat: r1(last[1]), lon: r1(last[0]), active: rolling && !!s.active, isNew: Date.parse(f.start || s.start) >= s0 };
    if (last[3] > 800) o.mb = last[3];
    if (up) o.up = up;
    out.push(o);
  });
  return out.sort((a, b) => (b.active - a.active) || (b.kt - a.kt) || (a.name < b.name ? -1 : 1));
}

/* ---------------------------------------------------------------- one digest: the last 24 hours (D = today) or one finished UTC day */
async function buildDay(D, ctx) {
  const rolling = D === TODAY, key = rolling ? "today/latest.json" : "today/" + D + ".json", old = await store.get(key);
  if (old && old.final && !FORCE) return null;   // a finished day is built once
  const t1 = rolling ? now.getTime() : Date.parse(addDays(D, 1) + "T00:00:00Z"), t0 = rolling ? t1 - WINDOW * 3600e3 : Date.parse(D + "T00:00:00Z");
  const d = { v: 1, date: D, pub: (old && old.pub) || nowIso, updated: nowIso, final: !rolling };
  if (rolling) d.window = WINDOW;
  try { d.quakes = await quakesFor(t0, t1, ctx.quakeIdx); } catch (e) { log("::warning::quakes " + D + ":", e.message); if (old && old.quakes) d.quakes = old.quakes; else return null; }
  d.storms = await stormsFor(t0, t1, rolling, ctx.stormIdx);
  d.sky = skyFor(D);
  // the inputs that exist only for "now": a finished day keeps what the last run of the day had
  const prev = rolling ? null : await store.get("today/latest.json");
  const keep = (k) => (rolling ? ctx[k] : prev && prev.date === D ? prev[k] : old && old[k]);
  if (keep("aurora")) d.aurora = keep("aurora");
  if (keep("extremes")) d.extremes = keep("extremes");
  if (keep("launches") && keep("launches").length) d.launches = keep("launches");
  // nothing but the time changed: keep the file
  const cmp = (x) => hashOf(Object.assign({}, x, { updated: 0 }));
  if (old && cmp(old) === cmp(d)) return null;
  return d;
}

/* ---------------------------------------------------------------- run */
const quakeIdx = await store.get("events/quakes/index.json"), stormIdx = await store.get("events/storms/index.json");
log("events: " + (quakeIdx ? quakeIdx.quakes.length : 0) + " quake pages, " + (stormIdx ? stormIdx.storms.length : 0) + " storm pages (" + store.kind + ")");
const ctx = { quakeIdx, stormIdx, aurora: await loadAurora(store), extremes: await loadExtremes(store), launches: LAUNCHES ? await loadLaunches() : null };
const dates = [TODAY];
for (let i = 1; i <= Math.max(1, BACKFILL); i++) dates.push(addDays(TODAY, -i));   // yesterday is always looked at: it gets its final form after midnight UTC
const idx = (await store.get("today/index.json")) || { v: 1, days: [] };
const byDate = new Map(idx.days.map((x) => [x.d, x]));
let wrote = 0, failed = 0;
for (const D of dates.reverse()) {
  try {
    const d = await buildDay(D, ctx);
    if (!d) { log(D + ": unchanged"); continue; }
    await store.put(D === TODAY ? "today/latest.json" : "today/" + D + ".json", d, d.final ? 86400 : 300); wrote++;
    if (d.final) byDate.set(D, { d: D, h: headline(d), t: tagOf(d), s: summaryOf(d), f: 1 });
    log(D + (d.final ? " (final)" : " (last " + WINDOW + " hours)") + ": " + d.quakes.n45 + " quakes M4.5+, " + d.storms.length + " storms, Moon " + Math.round(d.sky.moon.lit * 100) + "%" + (d.aurora ? ", aurora Kp " + d.aurora.kp : "") + (d.extremes ? ", " + d.extremes.length + " extremes" : "") + (d.launches ? ", " + d.launches.length + " launches" : "") + ": " + headline(d));
    if (PRINT && D === TODAY) console.log(JSON.stringify(d, null, 1) + "\n" + digestSentences(d).join("\n"));
  } catch (e) { failed++; console.log("::error::digest " + D + ": " + (e && e.stack || e)); }
}
if (wrote) {
  const days = [...byDate.values()].sort((a, b) => (a.d < b.d ? 1 : -1));
  const cut = addDays(TODAY, -30);
  for (const x of days) if (x.d < cut) delete x.s;   // the summary is for the feed and the bots: the last 30 days only
  await store.put("today/index.json", { v: 1, updated: nowIso, latest: TODAY, days }, 300); wrote++;
}
log("done:", wrote, "files written" + (store.kind === "R2" ? " to R2" : " to " + store.kind));
process.exit(failed ? 1 : 0);
