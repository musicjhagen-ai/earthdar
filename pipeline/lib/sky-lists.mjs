// The meteor showers and eclipses that have an event page, for the digest and the bots (pipeline/digest/sky.mjs, pipeline/social/collect.mjs).
// src/sky-events.js builds them for the static pages and throws when NASA facts are missing for an eclipse in the years it covers (so the site build
// stops until someone adds them). The digest and the bots must keep running instead: here each event is built on its own, and one that cannot be built
// (no facts, so no page either) is left out, with a warning.
import { readFileSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { yearsNow, meteorEvents, solarEvents, lunarEvents } from "../../src/sky-events.js";
import { log } from "./r2store-digest.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "../..");
const readStatic = (f) => JSON.parse(readFileSync(join(root, "public/data/static", f), "utf8"));
export const METEORS = readStatic("meteors.json"), ECLIPSES = readStatic("eclipses.json");

const each = (list, build, what) => list.flatMap((x) => { try { return build(x); } catch (e) { log("::warning::" + what + ": " + e.message); return []; } });

/** { years, meteors: meteorEvents(...), solar: solarEvents(...), lunar: lunarEvents(...) } for the years that have pages at `now` (ms or Date) */
export function skyLists(now) {
  const years = yearsNow(new Date(now));
  return {
    years,
    meteors: each(METEORS.showers, (sh) => meteorEvents({ showers: [sh] }, years), "meteor shower page").sort((a, b) => Date.parse(a.peak) - Date.parse(b.peak)),
    solar: each(ECLIPSES.eclipses, (e) => solarEvents({ eclipses: [e] }, years), "solar eclipse page"),
    lunar: each(ECLIPSES.lunar || [], (l) => lunarEvents({ lunar: [l] }, years), "lunar eclipse page"),
  };
}
