// What happened that the bots could say: reads the data of the event pages and the sky tables and returns candidates (texts.mjs says what a candidate is).
//   quakes     events/quakes/index.json: M6.0+ within 6 hours; M5.0 to 5.9 within 24 hours only when USGS rates it orange or red (PAGER) or 500 people reported
//              feeling it (the lower threshold for strongly felt ones; the per-quake file has those fields)
//   storms     events/storms/index.json + the track file of each active storm: a storm the bot has not seen (named), and each higher Saffir-Simpson category
//   aurora     the aurora alert state when the aurora feature wrote one (pipeline/digest/optional.mjs says where); nothing when it did not
//   sky        a meteor shower peak or an eclipse within the next 30 to 36 hours (public/data/static/meteors.json and eclipses.json, as the static event pages)
//   digest     the daily post, once per UTC day after SOCIAL_DIGEST_HOUR (default 14), from today/latest.json
// The first run ever (no state file) is a BASELINE: the storms and categories that exist now are recorded without a post, so turning the bots on does not
// announce what everybody already knows. Everything else is the same on every run: a key already in the state is never a candidate again.
import { catOf } from "../../src/events.js";
import { skyLists } from "../lib/sky-lists.mjs";
import { loadAurora } from "../digest/optional.mjs";
import { log, pool } from "../lib/r2store-digest.mjs";
import { quakeCandidate, stormCandidate, auroraCandidate, meteorCandidate, eclipseCandidate, digestCandidate, HOUR } from "./texts.mjs";
import { isDone } from "./plan.mjs";

const FELT = 500;

export async function collect({ store, now, state, cfg }) {
  const done = (k) => isDone(state, k, cfg.platforms);
  const out = [], baseline = !state.baseline;
  const baseKeys = [];   // recorded without a post on a baseline run

  // ---- quakes
  const qi = await store.get("events/quakes/index.json");
  const recent = ((qi && qi.quakes) || []).filter((q) => now - q.time < 24 * HOUR && q.mag >= 5);
  await pool(recent, 4, async (q) => {
    if (done("quake:" + q.id)) return;
    if (q.mag < 6) {
      const f = await store.get("events/quakes/e/" + q.slug + ".json");
      if (!f || !(f.alert === "orange" || f.alert === "red" || (f.felt || 0) >= FELT)) return;
      out.push(quakeCandidate(f));
    } else {
      const f = await store.get("events/quakes/e/" + q.slug + ".json");
      if (f) out.push(quakeCandidate(f));
    }
  });

  // ---- storms
  const si = await store.get("events/storms/index.json");
  const active = ((si && si.storms) || []).filter((s) => s.active && now - Date.parse(s.end) < 2 * 864e5);
  await pool(active, 4, async (s) => {
    const f = await store.get("events/storms/" + s.year + "/" + s.slug + ".json");
    if (!f || !f.track || !f.track.length) return;
    const kt = f.track[f.track.length - 1][2] || 0, cat = catOf(kt), named = "storm:" + f.key + ":named";
    if (baseline) { baseKeys.push(named); if (cat >= 1) baseKeys.push("storm:" + f.key + ":cat" + cat); return; }
    if (!done(named)) { out.push(stormCandidate(f, "named", now)); return; }
    // a higher category than any already told
    if (cat >= 1) { let told = false; for (let c = cat; c <= 5; c++) if (done("storm:" + f.key + ":cat" + c)) told = true; if (!told) out.push(stormCandidate(f, "cat", now)); }
  });

  // ---- aurora (only when the aurora feature has written its state)
  const a = await loadAurora(store);
  if (a && a.g >= cfg.auroraMinG) {
    const c = auroraCandidate(a, now);
    let told = false; for (let g = a.g; g <= 5; g++) if (done(c.key.replace(/:g\d$/, ":g" + g))) told = true;
    if (!told) out.push(c);
  }

  // ---- sky: a peak or an eclipse coming within 30 to 36 hours (or just past)
  const { meteors, solar, lunar } = skyLists(now);
  for (const ev of meteors) { const dt = Date.parse(ev.peak) - now; if (dt < 30 * HOUR && dt > -3 * HOUR && !done("meteor:" + ev.slug)) out.push(meteorCandidate(ev, meteors)); }
  for (const ev of solar) { const dt = Date.parse(ev.e.peak) - now; if (dt < 36 * HOUR && dt > -3 * HOUR && !done("eclipse:solar:" + ev.id)) out.push(eclipseCandidate("solar", ev, solar, lunar)); }
  for (const ev of lunar) { const dt = Date.parse(ev.l.peak) - now; if (dt < 36 * HOUR && dt > -3 * HOUR && !done("eclipse:lunar:" + ev.id)) out.push(eclipseCandidate("lunar", ev, lunar, solar)); }

  // ---- the daily digest
  if (cfg.digest && new Date(now).getUTCHours() >= cfg.digestHour) {
    const d = await store.get("today/latest.json"), day = new Date(now).toISOString().slice(0, 10);
    if (d && d.window && d.date === day && d.quakes && !done("digest:" + day)) out.push(digestCandidate(d, await store.get("today/index.json"), now));
  }
  log("candidates:", out.length + (baseline ? " (baseline run: " + baseKeys.length + " storm keys recorded without a post)" : ""), out.map((c) => c.key).join(" "));
  return { candidates: out, baseKeys, baseline };
}
