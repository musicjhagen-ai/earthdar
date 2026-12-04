// Sends Earthdar's web push alerts. Runs in .github/workflows/events.yml right after the events build (hourly), never in the Worker.
//   node pipeline/push/send-push.mjs [--dry] [--dir <folder>] [--key-file <file>] [--test <subscription id>]
// Reads (R2 earthdar-gfs, Cloudflare REST API with CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID, as the events build does; or --dir, a folder laid out
// like the bucket, for local tests):
//   push/subs/<id>.json      one browser: { endpoint, keys, c: { storms, quakes, aurora }, lat, lon (whole degrees), created } (written by src/push.js)
//   events/storms/index.json, events/storms/<year>/<slug>.json, events/quakes/index.json   (pipeline/events/build-events.mjs)
//   NOAA SWPC 3-day Kp forecast (public domain)
// Writes: push/index.json (a cache of every subscription with its ETag, so a run reads only new or changed ones), push/sent.json (one alert per event
// per browser: { <id>: { <event key>: time } }, kept 45 days), push/meta.json ({ count }: src/push.js refuses new browsers at 20,000).
// Alerts: a named storm that is active within 500 km; a quake of magnitude 6+ within 300 km or 7+ within 1,000 km in the last 6 hours; aurora when the
// Kp forecast for the next 12 hours reaches the browser's geomagnetic latitude, in its evening or night, once a night. A browser whose push service
// answers 404 or 410 is deleted. An aurora STORM (Kp 6+ forecast or reached, a G2+ watch, a surge of OVATION power: R2 aurora/alert.json, written by
// pipeline/aurora/build-aurora.mjs just before this step) gets one alert per storm and browser (key "aurora-storm:<storm id>", src/aurora-alert.js
// stormAlertFor) to the browsers that asked for aurora alerts and are far enough north or south to see it; it replaces that night's ordinary aurora
// alert and a tap opens the nearest city page (/northern-lights/<city>). Without VAPID_PRIVATE_KEY (GitHub secret) it runs as a dry run: it reads and reports, sends and writes nothing.
// --test <id> sends one test alert to that browser only (no sent log). Nothing here prints a key or a whole push address.
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";
import webpush from "web-push";
import { stormTerm, classShort, stormPath, quakePlace, magText } from "../../src/events.js";
import { geomagLat, reach } from "../../src/aurora-lib.js";
import { stormAlertFor, auroraUrl } from "../../src/aurora-alert.js";   // the aurora storm alert (state: R2 aurora/alert.json, written by pipeline/aurora/build-aurora.mjs)

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true; };
const DIR = arg("dir", null), TEST = arg("test", null), KEY_FILE = arg("key-file", null);
let DRY = !!arg("dry", false);
const VAPID_PUBLIC = process.env.VAPID_PUBLIC || "BM29y9pZIiRt8emEbiiDnxKEx66UT02V13BL5EhZLMa_54xs3M87SOwUzzEL4BJ4ugMpmvVcNBI0kFgu3EE85zE";   // = wrangler.toml VAPID_PUBLIC
const SUBJECT = "https://earthdar.com";
const STORM_KM = 500, QUAKE6_KM = 300, QUAKE7_KM = 1000, QUAKE_HOURS = 6, KEEP_DAYS = 45;
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);
const UA = "Earthdar/1.0 (+https://earthdar.com)";

/* ---------------------------------------------------------------- the store: R2 (REST API) or a folder */
async function http(url, opts = {}) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { ...opts, headers: { "user-agent": UA, ...(opts.headers || {}) }, signal: AbortSignal.timeout(60000) });
      if (r.ok || r.status === 404 || i === 2) return r;
    } catch (e) { if (i === 2) throw e; }
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
}
function apiStore() {
  const t = process.env.CLOUDFLARE_API_TOKEN, a = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!t || !a) throw new Error("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed (or --dir)");
  const base = "https://api.cloudflare.com/client/v4/accounts/" + a + "/r2/buckets/earthdar-gfs/objects", auth = { authorization: "Bearer " + t };
  return {
    async list(prefix) {
      const out = []; let cursor = "";
      for (let n = 0; n < 100; n++) {
        const r = await http(base + "?prefix=" + encodeURIComponent(prefix) + "&per_page=1000" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""), { headers: auth });
        if (!r.ok) throw new Error("R2 list " + prefix + ": " + r.status + " " + (await r.text()).slice(0, 200));
        const j = await r.json();
        for (const o of j.result || []) out.push({ key: o.key, etag: o.etag || o.last_modified || "" });
        cursor = j.result_info && j.result_info.is_truncated ? j.result_info.cursor : "";
        if (!cursor) break;
      }
      return out;
    },
    async get(key) {
      const r = await http(base + "/" + encodeURIComponent(key), { headers: auth });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("R2 read " + key + ": " + r.status);
      return r.json();
    },
    async put(key, obj) {
      const r = await http(base + "/" + encodeURIComponent(key), { method: "PUT", headers: { ...auth, "content-type": "application/json" }, body: JSON.stringify(obj) });
      if (!r.ok) throw new Error("R2 write " + key + ": " + r.status);
    },
    async del(key) { await http(base + "/" + encodeURIComponent(key), { method: "DELETE", headers: auth }); },
  };
}
function dirStore(root) {
  const f = (k) => join(root, k);
  return {
    async list(prefix) {
      const d = dirname(f(prefix + "x"));
      if (!existsSync(d)) return [];
      return readdirSync(d).map((n) => prefix + n).filter((k) => k.endsWith(".json")).map((k) => { const s = statSync(f(k)); return { key: k, etag: s.mtimeMs + ":" + s.size }; });
    },
    async get(k) { return existsSync(f(k)) ? JSON.parse(readFileSync(f(k), "utf8")) : null; },
    async put(k, o) { mkdirSync(dirname(f(k)), { recursive: true }); writeFileSync(f(k), JSON.stringify(o)); },
    async del(k) { if (existsSync(f(k))) unlinkSync(f(k)); },
  };
}
async function pool(list, n, fn) { const q = list.slice(); await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); })); }

/* ---------------------------------------------------------------- geometry */
const RAD = Math.PI / 180;
function km(lat1, lon1, lat2, lon2) {
  const a = Math.sin((lat2 - lat1) * RAD / 2) ** 2 + Math.cos(lat1 * RAD) * Math.cos(lat2 * RAD) * Math.sin((lon2 - lon1) * RAD / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(a)));
}
// geomagnetic latitude (an eccentric dipole of the IGRF) and how far toward the equator an aurora can be seen low in the sky (the oval's edge, 66.5 - 2.05 per
// Kp step, plus about 3 degrees of view): the same functions as the "Kp needed" of the city pages (public/js/aurora-calc.js, src/aurora-lib.js)
const magLat = geomagLat;
export const auroraReach = reach;
const round10 = (x) => (x < 100 ? Math.round(x / 10) * 10 || 10 : Math.round(x / 10) * 10);

/* ---------------------------------------------------------------- the alerts of one browser */
export function stormText(st, kt, d) {
  const name = kt < 34 ? "Tropical Depression " + st.name : stormTerm({ basin: st.basin, peakKt: kt }) + " " + st.name;
  const cls = kt >= 64 ? classShort(kt) : null;
  return [name, cls, round10(d).toLocaleString("en-US") + " km away"].filter(Boolean).join(" · ");
}
export const quakeText = (q, d) => "M" + magText(q.mag) + " Earthquake · " + quakePlace(q.place).area + " · " + round10(d).toLocaleString("en-US") + " km away";

export function alertsFor(sub, ev, now) {
  const out = [];
  if (sub.c.storms) for (const st of ev.storms) {
    const d = km(sub.lat, sub.lon, st.pos[1], st.pos[0]);
    if (d <= STORM_KM) out.push({ key: "storm:" + st.key, ttl: 6 * 3600, urgency: "high", payload: { title: stormText(st, st.kt, d), url: stormPath(st), tag: "storm-" + st.key } });
  }
  if (sub.c.quakes) {
    const since = Math.max(now - QUAKE_HOURS * 3600e3, Date.parse(sub.created || 0) - 3600e3);
    for (const q of ev.quakes) {
      if (q.time < since) continue;
      const d = km(sub.lat, sub.lon, q.lat, q.lon);
      if ((q.mag >= 7 && d <= QUAKE7_KM) || (q.mag >= 6 && d <= QUAKE6_KM)) out.push({ key: "quake:" + q.id, ttl: 3 * 3600, urgency: "high", payload: { title: quakeText(q, d), url: "/earthquakes/" + q.slug, tag: "quake-" + q.id } });
    }
  }
  const stormAlert = stormAlertFor(sub, ev.aurora, now);   // a storm (Kp 6+, G2 watch, power surge) gets its own alert, once per storm; it replaces the nightly one
  if (stormAlert) out.push(stormAlert);
  else if (sub.c.aurora && ev.kp != null && ev.kp >= 3) {
    const local = new Date(now + sub.lon / 15 * 3600e3), h = local.getUTCHours();
    if (h >= 17 || h < 3) {
      const night = new Date(local.getTime() - 12 * 3600e3).toISOString().slice(0, 10);
      if (Math.abs(magLat(sub.lat, sub.lon)) >= auroraReach(ev.kp))
        out.push({ key: "aurora:" + night, ttl: 6 * 3600, urgency: "normal", payload: { title: "Aurora tonight · Kp " + Math.round(ev.kp) + " forecast", url: auroraUrl(sub.lat, sub.lon), tag: "aurora" } });
    }
  }
  return out;
}

/* ---------------------------------------------------------------- events */
async function events(store, subs, now) {
  const want = (k) => subs.some((s) => s.c[k]);
  const ev = { storms: [], quakes: [], kp: null, aurora: null };
  if (want("storms")) {
    const idx = (await store.get("events/storms/index.json")) || { storms: [] };
    const act = idx.storms.filter((s) => s.active && s.last && now - Date.parse(s.end) < 2 * 864e5);
    await pool(act, 4, async (s) => {
      const f = await store.get("events/storms/" + s.year + "/" + s.slug + ".json");
      const p = f && f.track && f.track[f.track.length - 1];
      ev.storms.push({ ...s, pos: p ? [p[0], p[1]] : s.last, kt: p ? p[2] || 0 : s.peakKt || 0 });
    });
  }
  if (want("quakes")) {
    const idx = (await store.get("events/quakes/index.json")) || { quakes: [] };
    ev.quakes = idx.quakes.filter((q) => q.mag >= 6 && now - q.time < QUAKE_HOURS * 3600e3);
  }
  if (want("aurora")) {
    try {
      const r = await http("https://services.swpc.noaa.gov/products/noaa-planetary-k-index-forecast.json");
      const rows = await r.json();
      const list = (Array.isArray(rows[0]) ? rows.slice(1).map((x) => ({ time_tag: x[0], kp: x[1] })) : rows);
      const kps = list.map((x) => ({ t: Date.parse(String(x.time_tag).replace(" ", "T") + (/Z$/.test(x.time_tag) ? "" : "Z")), kp: Number(x.kp) }))
        .filter((x) => Number.isFinite(x.kp) && x.t + 3 * 3600e3 > now && x.t < now + 12 * 3600e3);
      if (kps.length) ev.kp = Math.max(...kps.map((x) => x.kp));
    } catch (e) { log("::warning::Kp forecast:", e.message); }
    // the storm state written by pipeline/aurora/build-aurora.mjs (the step before this one): active, storm id, peak Kp; ignored when it is more than 3 hours old
    try { const a = await store.get("aurora/alert.json"); ev.aurora = a && a.v === 1 && now - Date.parse(a.updated) < 3 * 3600e3 ? a : null; } catch (e) { log("::warning::aurora/alert.json:", e.message); }
  }
  return ev;
}

/* ---------------------------------------------------------------- run */
let PRIVATE = process.env.VAPID_PRIVATE_KEY || (KEY_FILE ? readFileSync(KEY_FILE, "utf8").trim() : "");
if (!PRIVATE && !DRY) { log("VAPID_PRIVATE_KEY is not set: dry run (nothing is sent or written)"); DRY = true; }
if (PRIVATE) webpush.setVapidDetails(SUBJECT, VAPID_PUBLIC, PRIVATE);
const store = DIR ? dirStore(DIR) : apiStore();
const now = Date.now();
const short = (id) => id.slice(0, 8);

// 1. the subscriptions: list, then read only new or changed ones
const prev = (await store.get("push/index.json")) || { subs: {} };
const listed = await store.list("push/subs/");
const subs = {}, toRead = [];
for (const o of listed) {
  const id = o.key.slice("push/subs/".length).replace(/\.json$/, "");
  if (!/^[0-9a-f]{32}$/.test(id)) continue;
  const old = prev.subs[id];
  if (old && old.etag === o.etag) subs[id] = old; else toRead.push([id, o]);
}
await pool(toRead, 8, async ([id, o]) => {
  const s = await store.get(o.key);
  if (s && s.endpoint && s.keys && s.c) subs[id] = { etag: o.etag, endpoint: s.endpoint, keys: s.keys, c: s.c, lat: s.lat, lon: s.lon, created: s.created };
});
let indexChanged = toRead.length > 0 || Object.keys(prev.subs).some((id) => !subs[id]);
log("subscriptions:", Object.keys(subs).length, "(" + toRead.length + " new or changed)");

// 2. what to send
const sent = (await store.get("push/sent.json")) || {};
let sentChanged = false;
for (const id of Object.keys(sent)) {
  if (!subs[id]) { delete sent[id]; sentChanged = true; continue; }
  for (const [k, t] of Object.entries(sent[id])) if (now - t > KEEP_DAYS * 864e5) { delete sent[id][k]; sentChanged = true; }
}
const jobs = [];
if (TEST) {
  const id = Object.keys(subs).find((x) => x === TEST || x.startsWith(TEST));
  if (!id) { log("no subscription", TEST); process.exit(1); }
  jobs.push([id, { key: "test", ttl: 600, urgency: "normal", payload: { title: "Earthdar test alert", url: "/radar", tag: "test" } }]);
} else {
  const list = Object.values(subs);
  const ev = list.length ? await events(store, list, now) : { storms: [], quakes: [], kp: null, aurora: null };
  log("events: active storms", ev.storms.length, "· recent M6+ quakes", ev.quakes.length, "· Kp next 12 h", ev.kp);
  for (const [id, s] of Object.entries(subs)) for (const a of alertsFor(s, ev, now)) if (!(sent[id] && sent[id][a.key])) jobs.push([id, a]);
}
log((DRY ? "would send " : "sending ") + jobs.length + " alert(s)");

// 3. send
let ok = 0, gone = 0, failed = 0;
await pool(jobs, 10, async ([id, a]) => {
  if (DRY) { log("  " + short(id) + " " + a.key + ": " + a.payload.title); return; }
  const s = subs[id];
  if (!s) return;
  try {
    await webpush.sendNotification({ endpoint: s.endpoint, keys: s.keys }, JSON.stringify(a.payload), { TTL: a.ttl, urgency: a.urgency, timeout: 20000 });
    ok++;
    if (a.key !== "test") { (sent[id] = sent[id] || {})[a.key] = now; for (const k of a.also || []) sent[id][k] = now; sentChanged = true; }   // also: the nightly alert a storm alert replaces
  } catch (e) {
    if (e.statusCode === 404 || e.statusCode === 410) {
      gone++; delete subs[id]; delete sent[id]; indexChanged = sentChanged = true;
      await store.del("push/subs/" + id + ".json");
    } else { failed++; log("::warning::push " + short(id) + " " + a.key + ": " + (e.statusCode || "") + " " + String(e.body || e.message).slice(0, 120)); }
  }
});
log("sent", ok, "· gone", gone, "· failed", failed);

// 4. remember
if (!DRY) {
  const count = Object.keys(subs).length;
  if (indexChanged) await store.put("push/index.json", { updated: new Date(now).toISOString(), subs });
  if (sentChanged) await store.put("push/sent.json", sent);
  const meta = await store.get("push/meta.json");
  if (!meta || meta.count !== count) await store.put("push/meta.json", { count, updated: new Date(now).toISOString() });
}
log("done");
