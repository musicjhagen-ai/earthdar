// AURORA STORM ALERT STATE: what counts as a storm, and the one-alert-per-storm bookkeeping. Pure functions (no I/O), used by
//   pipeline/aurora/build-aurora.mjs   (hourly in .github/workflows/events.yml: fetches NOAA, calls evaluate(), writes R2 aurora/alert.json)
//   pipeline/push/send-push.mjs        (reads aurora/alert.json; one web push per storm per browser, keyed "aurora-storm:<storm id>")
//   pipeline/aurora/test-aurora.mjs    (the tests)
// A storm is on when ANY of these holds (all from NOAA SWPC, public domain):
//   kp       a 3-hour Kp of 6 or more: observed or estimated in the last 3 hours (live), or forecast to start within the next 30 hours (watch)
//   watch    a G2 or stronger geomagnetic storm WATCH whose day (UTC) overlaps the next 30 hours (the newest WATCH message; a CANCEL ends it)
//   warning  a WARNING that the K-index will reach 6 or more, valid now or within the next 30 hours
//   alert    an ALERT that the K-index reached 6 or more, issued in the last 3 hours (live)
//   power    OVATION hemispheric power of 100 GW or more in either hemisphere, or a rise of 50 GW within 90 minutes that reaches 70 GW (live)
// One storm = one id ("aurora-YYYYMMDD" of its first moment, UTC). Triggers that come back within 24 hours of the last one belong to the same storm,
// so a pause of a few hours in the middle of an event does not make a second alert. status: "live" (it is happening now), "watch" (forecast, not yet),
// "none". The sender alerts only while active, and at most once per storm and browser.
import { geomagLat, reach, bearingToPole, dir16 } from "./aurora-lib.js";
import { nearest, placePath } from "./aurora-places.js";

export const KP_STORM = 6, AHEAD_HOURS = 30, POWER_STORM = 100, POWER_RISE = 50, POWER_RISE_MIN = 70, RISE_MINUTES = 90, SAME_STORM_HOURS = 24;
const HOUR = 36e5;
const G_KP = [0, 5, 6, 7, 8, 9];
const kpInt = (kp) => Math.round(kp);
const gOf = (kp) => Math.max(0, Math.min(5, kpInt(kp) - 4));
const MON = { Jan: 0, Feb: 1, Mar: 2, Apr: 3, May: 4, Jun: 5, Jul: 6, Aug: 7, Sep: 8, Oct: 9, Nov: 10, Dec: 11 };
const ymd = (ms) => new Date(ms).toISOString().slice(0, 10).replace(/-/g, "");
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");

/** the Kp forecast file (products/noaa-planetary-k-index-forecast.json) -> [{ t (ms, start of the 3 hours), kp, src: "o" | "e" | "p" }] */
export function parseKp(rows) {
  const list = Array.isArray(rows) && Array.isArray(rows[0]) ? rows.slice(1).map((x) => ({ time_tag: x[0], kp: x[1], observed: x[2] })) : rows || [];
  return list.map((x) => ({ t: Date.parse(String(x.time_tag).replace(" ", "T") + (/Z$/.test(x.time_tag) ? "" : "Z")), kp: Number(x.kp), src: x.observed === "observed" ? "o" : x.observed === "estimated" ? "e" : "p" }))
    .filter((x) => Number.isFinite(x.t) && Number.isFinite(x.kp)).sort((a, b) => a.t - b.t);
}

/** "Issue Time: 2026 Dec 02 1703 UTC" -> ms */
function issueTime(text, fallback) {
  const m = /Issue Time:\s*(\d{4}) ([A-Z][a-z]{2}) (\d{1,2}) (\d{2})(\d{2}) UTC/.exec(text);
  return m && m[2] in MON ? Date.UTC(+m[1], MON[m[2]], +m[3], +m[4], +m[5]) : Date.parse(String(fallback).replace(" ", "T") + "Z") || 0;
}
/** the space weather messages (products/alerts.json) -> the newest geomagnetic WATCH, the live WARNING and ALERT, with their times */
export function parseMessages(list, now) {
  const out = { watch: null, warning: null, alert: null };
  const msgs = (Array.isArray(list) ? list : []).map((x) => ({ text: String(x.message || ""), at: issueTime(String(x.message || ""), x.issue_datetime) })).filter((x) => x.at && now - x.at < 96 * HOUR).sort((a, b) => b.at - a.at);
  for (const m of msgs) {
    const t = m.text;
    if (!out.watch && /(?:^|\n)(?:CANCEL )?WATCH: Geomagnetic Storm Category/.test(t)) {
      if (/CANCEL WATCH/.test(t)) out.watch = { cancelled: true, at: m.at, days: {}, g: 0 };
      else {
        const days = {}, y0 = new Date(m.at).getUTCFullYear(), seg = t.slice(t.indexOf("Highest Storm Level Predicted by Day"));
        for (const d of seg.matchAll(/([A-Z][a-z]{2}) (\d{1,2}):\s+(None|G(\d))/g)) {
          if (!(d[1] in MON)) continue;
          let y = y0; if (MON[d[1]] < new Date(m.at).getUTCMonth() - 6) y++;
          days[y + "-" + String(MON[d[1]] + 1).padStart(2, "0") + "-" + String(+d[2]).padStart(2, "0")] = d[4] ? +d[4] : 0;
        }
        const top = /Category G(\d) Predicted/.exec(t);
        out.watch = { at: m.at, days, g: Math.max(top ? +top[1] : 0, ...Object.values(days), 0) };
      }
    }
    if (/(?:^|\n)WARNING: Geomagnetic K-index of (\d)/.test(t)) {
      const k = /K-index of (\d)/.exec(t), from = /Valid From: (\d{4}) ([A-Z][a-z]{2}) (\d{1,2}) (\d{2})(\d{2}) UTC/.exec(t), to = /Valid To: (\d{4}) ([A-Z][a-z]{2}) (\d{1,2}) (\d{2})(\d{2}) UTC/.exec(t);
      const ms = (x) => (x && x[2] in MON ? Date.UTC(+x[1], MON[x[2]], +x[3], +x[4], +x[5]) : null);
      const w = { kp: +k[1], from: ms(from) || m.at, to: ms(to) || m.at + 6 * HOUR, at: m.at };
      if (w.to > now && (!out.warning || w.kp > out.warning.kp)) out.warning = w;   // the strongest one still valid
    }
    if (/(?:^|\n)ALERT: Geomagnetic K-index of (\d)/.test(t)) {
      const k = /K-index of (\d)/.exec(t), th = /Threshold Reached: (\d{4}) ([A-Z][a-z]{2}) (\d{1,2}) (\d{2})(\d{2}) UTC/.exec(t);
      const a = { kp: +k[1], at: th && th[2] in MON ? Date.UTC(+th[1], MON[th[2]], +th[3], +th[4], +th[5]) : m.at };
      if (now - a.at < 3 * HOUR && (!out.alert || a.kp > out.alert.kp)) out.alert = a;   // the strongest one of the last 3 hours
    }
  }
  return out;
}

/** aurora-nowcast-hemi-power.txt -> [{ t (ms of the observation), north, south (GW) }] */
export function parseHemiPower(text) {
  const out = [];
  for (const line of String(text || "").split("\n")) {
    const m = /^(\d{4})-(\d\d)-(\d\d)_(\d\d):(\d\d)\s+\S+\s+(\d+)\s+(\d+)/.exec(line.trim());
    if (m) out.push({ t: Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]), north: +m[6], south: +m[7] });
  }
  return out.sort((a, b) => a.t - b.t);
}

/** NOAA scales (products/noaa-scales.json) -> { now: G, days: { "YYYY-MM-DD": G } } */
export function parseScales(j) {
  const out = { now: 0, days: {} };
  if (!j) return out;
  if (j["0"] && j["0"].G) out.now = +j["0"].G.Scale || 0;
  for (const k of ["1", "2", "3"]) if (j[k] && j[k].G && j[k].DateStamp) out.days[j[k].DateStamp] = +j[k].G.Scale || 0;
  return out;
}

/** The alert state.
    input: { now (ms), kp: parseKp(), msgs: parseMessages(), power: parseHemiPower() (today's rows), hist: [[ms, north, south]] (earlier hourly readings, from the last state),
             scales: parseScales(), wind: { bz, speed } | null, prev: the last alert.json | null }
    returns the new alert.json (see the fields below) */
export function evaluate(input) {
  const { now, kp = [], msgs = {}, power = [], hist = [], scales = { now: 0, days: {} }, wind = null, prev = null } = input;
  const end = now + AHEAD_HOURS * HOUR, triggers = [];
  let live = false, peak = 0, startAt = null;
  const see = (k, at) => { peak = Math.max(peak, k); if (startAt == null || at < startAt) startAt = at; };

  // kp: the current block and the one before it (observed or estimated) are live; blocks that start within the next 30 hours are the forecast
  for (const r of kp) {
    if (kpInt(r.kp) < KP_STORM) continue;
    const covers = r.t <= now && r.t + 3 * HOUR > now, recent = r.t + 3 * HOUR <= now && r.t + 3 * HOUR > now - 3 * HOUR, ahead = r.t > now && r.t <= end;
    if (!(covers || recent || ahead)) continue;
    if (!triggers.includes("kp")) triggers.push("kp");
    if ((covers || recent) && r.src !== "p") live = true;
    see(r.kp, r.t);
  }
  // watch: a G2+ day that overlaps the next 30 hours
  const w = msgs.watch;
  if (w && !w.cancelled) for (const [day, g] of Object.entries(w.days)) {
    const d0 = Date.parse(day + "T00:00:00Z");
    if (g >= 2 && d0 + 24 * HOUR > now && d0 <= end) { triggers.includes("watch") || triggers.push("watch"); see(G_KP[g], Math.max(d0, now)); }
  }
  // warning: the K-index of 6+ is expected, valid now or soon
  const wn = msgs.warning;
  if (wn && wn.kp >= KP_STORM && wn.to > now && wn.from <= end) { triggers.push("warning"); see(wn.kp, Math.max(wn.from, now)); }
  // alert: the K-index reached 6+ in the last 3 hours
  const al = msgs.alert;
  if (al && al.kp >= KP_STORM && now - al.at < 3 * HOUR) { triggers.push("alert"); live = true; see(al.kp, al.at); }
  // power: hemispheric power (the newest reading of today's file, plus the last hourly readings kept in the previous state)
  const last = power[power.length - 1];
  let pNow = null, rise = 0;
  if (last && now - last.t < 90 * 6e4) {
    pNow = { north: last.north, south: last.south, at: last.t };
    const rows = [...hist.map((h) => ({ t: h[0], north: h[1], south: h[2] })), ...power].filter((x) => x.t >= last.t - RISE_MINUTES * 6e4 && x.t < last.t);
    const pk = (x) => Math.max(x.north, x.south), cur = pk(last);
    rise = rows.length ? cur - Math.min(...rows.map(pk)) : 0;
    if (cur >= POWER_STORM || (rise >= POWER_RISE && cur >= POWER_RISE_MIN)) { triggers.push("power"); live = true; see(cur >= POWER_STORM ? Math.max(6, Math.min(9, 6 + (cur - 100) / 60)) : 6, last.t); }
  }

  // the storm: the same one when it comes back within 24 hours of the last time, otherwise a new one
  const on = triggers.length > 0, ps = prev && prev.storm, nowIso = iso(now);
  let storm = null;
  if (on) {
    const peakKp = Math.max(peak, ps && now - Date.parse(ps.lastSeen) < SAME_STORM_HOURS * HOUR ? ps.peakKp : 0);
    if (ps && now - Date.parse(ps.lastSeen) < SAME_STORM_HOURS * HOUR)
      storm = { ...ps, peakKp: Math.round(peakKp * 100) / 100, peakG: gOf(peakKp), lastSeen: nowIso, ended: null, live: ps.live || live, triggers: [...new Set([...(ps.triggers || []), ...triggers])] };
    else {
      const start = live ? Math.min(startAt == null ? now : startAt, now) : startAt == null ? now : startAt;
      storm = { id: "aurora-" + ymd(start), start: iso(start), firstSeen: nowIso, lastSeen: nowIso, ended: null, live, peakKp: Math.round(peak * 100) / 100, peakG: gOf(peak), triggers };
    }
  } else if (ps) storm = { ...ps, ended: ps.ended || nowIso };

  // the current block's Kp and the day's greatest forecast
  const cur = kp.filter((r) => r.t <= now && r.t + 3 * HOUR > now).pop() || kp.filter((r) => r.t <= now).pop() || null;
  const ahead = kp.filter((r) => r.t + 3 * HOUR > now && r.t <= now + 24 * HOUR);
  const top = ahead.length ? ahead.reduce((a, b) => (b.kp > a.kp ? b : a)) : null;
  let nextHist = hist.filter((h) => now - h[0] < 6 * HOUR);
  if (last && (!nextHist.length || last.t - nextHist[nextHist.length - 1][0] >= 50 * 6e4)) nextHist.push([last.t, last.north, last.south]);
  nextHist = nextHist.slice(-8);
  const status = on ? (live ? "live" : "watch") : "none";
  const dayLabel = (ms) => new Date(ms).toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const headline = on
    ? (live ? "G" + Math.max(2, storm.peakG) + " aurora storm now: Kp " + kpInt(storm.peakKp) + " reached" : "G" + Math.max(2, storm.peakG) + " aurora storm expected " + dayLabel(Date.parse(storm.start)) + ": Kp " + kpInt(storm.peakKp) + " forecast")
    : "No aurora storm expected";
  return {
    v: 1, updated: nowIso, active: on, status, storm, headline, url: "/aurora", cities: "/northern-lights",
    now: { kp: cur ? cur.kp : null, kpAt: cur ? iso(cur.t) : null, g: cur ? gOf(cur.kp) : 0, scaleG: scales.now || 0, power: pNow ? { north: pNow.north, south: pNow.south, rise, at: iso(pNow.at) } : null, bz: wind ? wind.bz : null, speed: wind ? wind.speed : null },
    next24: top ? { kpMax: top.kp, at: iso(top.t), g: gOf(top.kp) } : null,
    watch: w && !w.cancelled ? { g: w.g, days: w.days, issued: iso(w.at) } : null,
    hist: nextHist,
  };
}

/* ---------------------------------------------------------------- the push alert */
/** the nearest page within this distance is named in the alert and opened by a tap */
const NEAR_KM = 700;

/** the nearest city page of a browser at lat/lon, or null when none is within 700 km */
export function nearestPlace(lat, lon) { const near = nearest(lat, lon, 1)[0]; return near && near[1] <= NEAR_KM ? near[0] : null; }
/** where an aurora alert opens: the nearest city page, else the aurora map */
export function auroraUrl(lat, lon) { const p = nearestPlace(lat, lon); return p ? placePath(p) : "/aurora"; }

/** the one storm alert of one browser, or null. sub: { c: { aurora }, lat, lon } (whole degrees), alert: the alert.json, now (ms).
    Rules: the browser asked for aurora alerts; the storm's peak Kp reaches its geomagnetic latitude (the same view line as the page's "Kp needed");
    a forecast goes out in the browser's daytime (about 8:00 to 23:00 solar time), a storm that is happening now when it is evening or night there (16:00 to 4:00).
    key "aurora-storm:<storm id>": the sender keeps one per storm and browser; `also` is the nightly aurora alert of the same night, which it replaces. */
export function stormAlertFor(sub, alert, now) {
  if (!sub.c || !sub.c.aurora || !alert || !alert.active || !alert.storm) return null;
  const st = alert.storm;
  if (Math.abs(geomagLat(sub.lat, sub.lon)) < reach(st.peakKp)) return null;
  const local = new Date(now + (sub.lon / 15) * 3600e3), h = local.getUTCHours();
  const live = alert.status === "live";
  if (live ? !(h >= 16 || h < 4) : !(h >= 8 && h < 23)) return null;
  const place = nearestPlace(sub.lat, sub.lon);
  const night = new Date(local.getTime() - 12 * 3600e3).toISOString().slice(0, 10);
  const p = stormPayload(alert, place, dir16(bearingToPole(sub.lat, sub.lon)));
  return { key: "aurora-storm:" + st.id, also: ["aurora:" + night], ttl: 6 * 3600, urgency: "high", payload: { ...p, url: auroraUrl(sub.lat, sub.lon) } };
}

/* ---------------------------------------------------------------- the push text */
/** the title, body and click address of the one storm alert, for a browser at lat/lon with its nearest page (or null) */
export function stormPayload(alert, place, bearingDir) {
  const st = alert.storm, g = Math.max(2, st.peakG);
  const live = alert.status === "live";
  const day = new Date(Date.parse(st.start)).toLocaleString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
  const title = live ? "Aurora storm now · G" + g + " · Kp " + kpInt(st.peakKp) : "Aurora storm expected · G" + g + " · " + day;
  const where = place ? place.name : null;
  const body = (live ? "Go outside after dark" : "Kp " + kpInt(st.peakKp) + " is forecast") + (bearingDir ? ", look " + bearingDir : "") + (where && !live ? " from " + where : "") + ".";
  return { title, body, tag: "aurora-storm" };
}
