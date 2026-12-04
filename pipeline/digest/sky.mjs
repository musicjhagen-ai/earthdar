// The sky part of one day's digest (see src/today.js DIGEST): the Moon, its quarters, the solstice or equinox, meteor showers and eclipses.
// Computed with astronomy-engine (MIT, the same library that made public/data/static/meteors.json and eclipses.json) and those two files,
// through src/sky-events.js, so the page links only to event pages that exist (/meteor-showers/<shower>-<year>, /solar-eclipses/<date>, /lunar-eclipses/<date>).
import { SHOWERS, FIRST_YEAR } from "../../src/sky-events.js";
import { METEORS, skyLists } from "../lib/sky-lists.mjs";

const A0 = await import("astronomy-engine");
const A = A0.default && A0.default.SearchSunLongitude ? A0.default : A0;

const iso = (d) => new Date(d).toISOString().slice(0, 19) + "Z";
const PHASES = [[10, "New Moon"], [80, "Waxing crescent"], [100, "First quarter"], [170, "Waxing gibbous"], [190, "Full Moon"], [260, "Waning gibbous"], [280, "Last quarter"], [350, "Waning crescent"], [360, "New Moon"]];
const QUARTERS = ["New Moon", "First Quarter", "Full Moon", "Last Quarter"];
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
const dayNum = (d) => Math.round(Date.parse(d.slice(0, 10) + "T00:00:00Z") / 864e5);
/** is month-day md inside the activity period start..end ("12-28".."01-12" wraps over New Year) */
const inWindow = (md, a, b) => (a <= b ? md >= a && md <= b : md >= a || md <= b);

export function skyFor(D) {
  const start = new Date(D + "T00:00:00Z"), end = new Date(start.getTime() + 864e5), mid = new Date(start.getTime() + 12 * 3600e3);
  const ang = A.MoonPhase(mid), lit = A.Illumination(A.Body.Moon, mid).phase_fraction;
  const sky = { moon: { phase: PHASES.find((p) => ang < p[0])[1], lit: Math.round(lit * 100) / 100 }, phases: [], next: [], meteors: [], eclipses: [] };

  let q = A.SearchMoonQuarter(start);
  while (q.time.date < end) { sky.phases.push({ name: QUARTERS[q.quarter], t: iso(q.time.date) }); q = A.NextMoonQuarter(q); }
  for (let i = 0; i < 2; i++) { sky.next.push({ name: QUARTERS[q.quarter], t: iso(q.time.date) }); q = A.NextMoonQuarter(q); }

  const y = start.getUTCFullYear(), s = A.Seasons(y);
  for (const [name, t] of [["March equinox", s.mar_equinox], ["June solstice", s.jun_solstice], ["September equinox", s.sep_equinox], ["December solstice", s.dec_solstice]]) if (t.date >= start && t.date < end) sky.season = { name, t: iso(t.date) };

  // meteor showers with a page: the peak today, the peak within 3 days, or active now
  const md = D.slice(5);
  for (const sh of METEORS.showers) {
    const m = SHOWERS[sh.code]; if (!m) continue;
    let st = null, peak = null, py = y;
    for (const yy of [y, y + 1]) {
      const p = sh.peaks[yy]; if (!p || yy < FIRST_YEAR) continue;
      const delta = dayNum(p) - dayNum(D);
      if (delta === 0) { st = "peak"; peak = p; py = yy; break; }
      if (delta > 0 && delta <= 3) { st = "soon"; peak = p; py = yy; break; }
    }
    if (!st && inWindow(md, sh.start, sh.end)) { st = "active"; peak = sh.peaks[y] || sh.peaks[y + 1]; py = sh.peaks[y] ? y : y + 1; }
    if (!st || !peak || py < FIRST_YEAR) continue;
    sky.meteors.push({ slug: m.slug + "-" + py, name: sh.name, st, peak: peak.replace(/Z$/, ":00Z"), zhr: sh.zhr, end: sh.end });
  }
  sky.meteors.sort((a, b) => ["peak", "soon", "active"].indexOf(a.st) - ["peak", "soon", "active"].indexOf(b.st));
  sky.meteors = sky.meteors.slice(0, 5);

  // eclipses with a page: one today or tomorrow, and the next solar and the next lunar one
  const lists = skyLists(start), D0 = dayNum(D);
  for (const [kind, list] of [["solar", lists.solar.map((x) => ({ id: x.id, t: x.e.peak, k: x.n.kind }))], ["lunar", lists.lunar.map((x) => ({ id: x.id, t: x.l.peak, k: x.n.kind }))]]) {
    let next = null;
    for (const e of list.sort((a, b) => Date.parse(a.t) - Date.parse(b.t))) {
      const delta = dayNum(e.t) - D0;
      if (delta === 0 || delta === 1) sky.eclipses.push({ kind, id: e.id, type: cap(e.k), t: e.t, when: delta ? "tomorrow" : "today" });
      else if (delta > 1 && !next) next = { kind, id: e.id, type: cap(e.k), t: e.t, when: "next" };
    }
    if (next) sky.eclipses.push(next);
  }
  return sky;
}
