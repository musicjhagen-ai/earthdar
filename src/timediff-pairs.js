// Which city pairs get a /time-difference/<a>-<b> page. Standalone (no imports but the city list) so that src/timezone-pages.js and src/timediff-pages.js can both use it.
// The cities: the common ones people search for (COMMON, those that are in src/cities.js), then the most populous cities of the list until the 20 largest are in (one city per
// time zone: Delhi and Mumbai share a zone, so only the bigger is taken), then the next largest with a clock of their own (the offsets and clock changes of the year differ from every
// city already chosen) up to PAIR_COUNT cities. A pair whose two clocks always agree (Paris and Berlin) has no page: its difference is 0 all year.
import { CITIES } from "./cities.js";

export const COMMON = ["new-york-city", "los-angeles", "london", "paris", "tokyo", "sydney", "dubai", "singapore", "hong-kong", "mumbai", "toronto", "chicago", "berlin"];
export const PAIR_COUNT = 22;
const bySlug = Object.fromEntries(CITIES.map((c) => [c.slug, c]));
const fm = {};
/** the clock of a zone over a year, as a string: two zones with the same string never differ */
export function clockSignature(tz, year = new Date().getUTCFullYear()) {
  const f = fm[tz] || (fm[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "longOffset" }));
  const out = [];
  for (let t = Date.UTC(year, 0, 1); t < Date.UTC(year + 1, 0, 1); t += 3 * 3600000) out.push(f.formatToParts(new Date(t)).find((p) => p.type === "timeZoneName").value);
  return out.join("|");
}
export const pairSlug = (a, b) => a.slug + "-" + b.slug;

function pick() {
  const byPop = CITIES.slice().sort((x, y) => y.pop - x.pop || x.slug.localeCompare(y.slug));
  const chosen = COMMON.map((s) => bySlug[s]).filter(Boolean);
  const zones = new Set(chosen.map((c) => c.tz));
  for (const c of byPop.slice(0, 20)) if (!zones.has(c.tz)) { chosen.push(c); zones.add(c.tz); }
  const sigs = new Set(chosen.map((c) => clockSignature(c.tz)));
  for (const c of byPop) {
    if (chosen.length >= PAIR_COUNT) break;
    const s = clockSignature(c.tz);
    if (zones.has(c.tz) || sigs.has(s)) continue;
    chosen.push(c); zones.add(c.tz); sigs.add(s);
  }
  return chosen;
}
/** the cities with pages, biggest first */
export const PAIR_CITIES = pick().sort((a, b) => b.pop - a.pop || a.slug.localeCompare(b.slug));
/** every pair [bigger city, smaller city] whose clocks differ at some time of the year */
export const PAIRS = [];
for (let i = 0; i < PAIR_CITIES.length; i++) for (let j = i + 1; j < PAIR_CITIES.length; j++) {
  const a = PAIR_CITIES[i], b = PAIR_CITIES[j];
  if (a.tz === b.tz || clockSignature(a.tz) === clockSignature(b.tz)) continue;
  PAIRS.push([a, b]);
}
export const pairsOf = (slug) => PAIRS.filter(([a, b]) => a.slug === slug || b.slug === slug);
