// What the Earthdar bots say, built only from facts the data shows (the same helpers and the same places as the event pages, src/events.js). Pure functions.
// Every builder returns a "candidate":
//   { key, kind, prio, t, maxAgeH, text, tag, url, image, title, desc, marks? }
//     key      the dedupe key, kept forever in R2 social/state.json: a key is posted once per platform
//     prio     lower goes first when the caps leave room for only some (10 big quake or storm, 20 quake, 30 new storm, 40 aurora, 50 sky, 60 digest)
//     t        when it happened (ms); maxAgeH: after this many hours it is not posted any more (it is too late to be news)
//     text     one short sentence of facts, no link and no hashtag (the platform clients add those)
//     tag      one hashtag word (Earthquake, Hurricane, Aurora ...), url the page address (absolute), image the page's picture (a path on earthdar.com)
//     title, desc   the link card (the page's own title and description)
//     marks    extra keys recorded together with this one (a storm named and already a hurricane: its category key too)
// Voice: plain, short, American English, times in UTC, "Earthdar" only (no person), no emoji, no adjectives that are not in the data.
import { ORIGIN, quakePlace, magText, quakePage, stormPage, stormTerm, classOf, catOf, BASIN, fmtShort, fmtTime, fmtLong, fmtDate } from "../../src/events.js";
import { meteorPage, solarPage, lunarPage, SOLAR, LUNAR } from "../../src/sky-events.js";
import { dayPage, quakeSentence, headline, whereText } from "../../src/today.js";

const mph = (kt) => Math.round(kt * 1.15078);
const lc = (s) => (s ? s.charAt(0).toLowerCase() + s.slice(1) : s);
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const G_WORD = { 1: "minor", 2: "moderate", 3: "strong", 4: "severe", 5: "extreme" };
const urlOf = (path) => ORIGIN + path;
export const HOUR = 3600e3;

/** a quake file (R2 events/quakes/e/<slug>.json) */
export function quakeCandidate(q) {
  const pl = quakePlace(q.place), M = magText(q.mag), page = quakePage(q, []);
  const alert = q.alert === "orange" || q.alert === "red" ? " USGS alert level: " + q.alert + "." : "";
  const text = "M" + M + " earthquake " + whereText(pl.full) + " on " + fmtShort(q.time) + " at " + fmtTime(q.time) + ", " + Math.round(q.depth) + " km deep." + alert;
  return { key: "quake:" + q.id, kind: "quake", prio: q.mag >= 7 ? 10 : q.mag >= 6 ? 20 : 25, t: q.time, maxAgeH: q.mag >= 6 ? 6 : 24, text, tag: "Earthquake", url: urlOf("/earthquakes/" + q.slug), image: "/og/earthquakes.png", title: page.TITLE, desc: page.DESC };
}

const TAG = (basin) => (["NA", "EP", "CP"].includes(basin) ? "Hurricane" : basin === "WP" ? "Typhoon" : "Cyclone");
const winds = (kt) => "winds " + mph(kt) + " mph (" + kt + " kt)";
/** a storm file (R2 events/storms/<year>/<slug>.json) seen for the first time (named), or at a higher category (cat) */
export function stormCandidate(st, mode, now) {
  const p = st.track[st.track.length - 1], kt = p[2] || 0, mb = p[3] > 800 ? p[3] : 0, basin = BASIN[st.basin] || st.basin;
  const term = stormTerm({ basin: st.basin, peakKt: kt }), name = term + " " + st.name, page = stormPage(st, []), cat = catOf(kt);
  const base = { kind: "storm", t: Date.parse(p[4]) || now, maxAgeH: 12, tag: TAG(st.basin), url: urlOf("/hurricanes/" + st.year + "/" + st.slug), image: "/og/hurricanes.png", title: page.TITLE, desc: page.DESC };
  if (mode === "named") {
    const text = name + " has formed in the " + basin + (cat >= 1 ? " and is already " + classOf(kt) : "") + ": " + winds(kt) + (mb ? ", pressure " + mb + " mb" : "") + ".";
    return Object.assign(base, { key: "storm:" + st.key + ":named", prio: cat >= 3 ? 10 : 30, text, marks: cat >= 1 ? ["storm:" + st.key + ":cat" + cat] : [] });
  }
  return Object.assign(base, { key: "storm:" + st.key + ":cat" + cat, prio: cat >= 3 ? 10 : 30, text: name + " is now " + classOf(kt) + " in the " + basin + ": " + winds(kt) + (mb ? ", pressure " + mb + " mb" : "") + ".", marks: [] });
}

/** the aurora state, normalized by pipeline/digest/optional.mjs normalizeAurora: { kp, g, state, url } */
export function auroraCandidate(a, now) {
  const day = new Date(now).toISOString().slice(0, 10), path = a.url || "/aurora";
  const text = a.kp != null && a.g ? "Aurora alert: Kp " + a.kp + ", a G" + a.g + " (" + G_WORD[a.g] + ") geomagnetic storm." : a.state ? "Aurora alert: " + a.state + (a.kp != null ? ", Kp " + a.kp : "") + "." : "Aurora alert: Kp " + a.kp + ".";
  return { key: "aurora:" + day + ":g" + (a.g || 0), kind: "aurora", prio: a.g >= 3 ? 10 : 40, t: now, maxAgeH: 6, text, tag: "Aurora", url: urlOf(path), image: "/og/aurora.png", title: "Aurora Forecast Map", desc: "Live aurora oval for the next hour from NOAA, with the current Kp index." };
}

/** a meteor shower event of src/sky-events.js meteorEvents: its peak is near */
export function meteorCandidate(ev, all) {
  const page = meteorPage(ev, all), moon = ev.moon ? " The Moon is " + Math.round(ev.moon.lit * 100) + "% lit." : "";
  const text = ev.sh.name + " peak on " + fmtShort(ev.peak) + " at " + fmtTime(ev.peak) + ": up to " + ev.sh.zhr + " meteors an hour under a dark sky." + moon;
  return { key: "meteor:" + ev.slug, kind: "sky", prio: 50, t: Date.parse(ev.peak), maxAgeH: 3, text, tag: "MeteorShower", url: urlOf("/" + page.slug), image: "/og/meteor-showers.png", title: page.title, desc: page.description };
}

/** a solar or lunar eclipse event of src/sky-events.js solarEvents or lunarEvents: it is near */
export function eclipseCandidate(kind, ev, all, other) {
  const K = cap(ev.n.kind), peak = kind === "solar" ? ev.e.peak : ev.l.peak, n = ev.n;
  const page = kind === "solar" ? solarPage(ev, all, other) : lunarPage(ev, all, other);
  const text = kind === "solar"
    ? K + " solar eclipse on " + fmtShort(peak) + ", greatest at " + fmtTime(peak) + ": path through " + n.path + ", up to " + n.dur + " of " + (n.kind === "total" ? "totality" : "annularity") + "."
    : K + " lunar eclipse on " + fmtShort(peak) + ", greatest at " + fmtTime(peak) + ": seen from " + lc(n.seen) + ".";
  return { key: "eclipse:" + kind + ":" + ev.id, kind: "sky", prio: 45, t: Date.parse(peak), maxAgeH: 3, text, tag: "Eclipse", url: urlOf("/" + page.slug), image: kind === "solar" ? "/og/solar-eclipses.png" : "/og/day-night.png", title: page.title, desc: page.description };
}

/** the daily digest post: the last 24 hours (R2 today/latest.json) */
export function digestCandidate(d, index, now) {
  const page = dayPage(d, index), Q = d.quakes || {}, top = Q.list && Q.list[0], parts = [];
  if (Q.n6) parts.push(Q.n6 + " M6+ earthquake" + (Q.n6 === 1 ? "" : "s") + ", the largest M" + magText(top.m) + " near " + quakePlace(top.place).area);
  else if (Q.n5) parts.push(Q.n5 + " M5+ earthquake" + (Q.n5 === 1 ? "" : "s") + ", the largest M" + magText(top.m) + " near " + quakePlace(top.place).area);
  else parts.push(Q.n45 + " earthquake" + (Q.n45 === 1 ? "" : "s") + " of M4.5+");
  const act = (d.storms || []).filter((s) => s.active);
  if (act.length) parts.push(act.length === 1 ? stormTerm({ basin: act[0].basin, peakKt: act[0].kt }) + " " + act[0].name + " active" : act.length + " named storms active");
  if (d.aurora && d.aurora.g) parts.push("aurora alert G" + d.aurora.g);
  const peak = ((d.sky && d.sky.meteors) || []).find((m) => m.st === "peak");
  if (peak) parts.push(peak.name + " peak");
  else if (d.sky && d.sky.moon) parts.push("Moon " + Math.round(d.sky.moon.lit * 100) + "% lit");
  const text = "Today on Earth, " + fmtShort(d.date + "T12:00:00Z") + ": " + parts.join("; ") + ".";
  return { key: "digest:" + d.date, kind: "digest", prio: 60, t: now, maxAgeH: 8, text, tag: "Earth", url: urlOf("/today"), image: "/og/default.png", title: page.TITLE + ", " + fmtLong(d.date + "T12:00:00Z"), desc: page.DESC };
}

void quakeSentence; void headline; void SOLAR; void LUNAR; void fmtDate;
