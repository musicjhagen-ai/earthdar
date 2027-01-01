// Japan Meteorological Agency (JMA) data for the map layers in public/js/layers/japan.js.
// Source: https://www.jma.go.jp/bosai/ (JMA Public Data License v1.0, compatible with CC BY 4.0). Credit: "Source: Japan Meteorological Agency website".
// JMA already sends CORS headers (access-control-allow-origin: *) for its tiles, its time lists and its area polygons, so the browser reads those directly;
// this Worker handler exists for the one feed that needs work before the map can use it: the weather warnings.
//
//   /api/jma/warnings   -> { updated: ISO time of the newest report, areas: { "<class10 code>": { w: [[code, status], ...], m: [[municipality, [codes]], ...] } } }
//                          only areas with an active warning or advisory; names of the municipalities in English (area.json), codes as JMA sends them.
//
// Wire it in worker.js:   import { jmaRoute } from "./jma.js";
//                         if (url.pathname.startsWith("/api/jma/")) return jmaRoute(request, env, ctx);

const UA = "Earthdar/1.0 (+https://earthdar.com)";
const BASE = "https://www.jma.go.jp/bosai/";
const TIMEOUT_MS = 15000;
const TTL = 300;   // seconds: the warnings change in minutes, the whole country is one cached answer

const CORS = { "access-control-allow-origin": "*", "access-control-allow-methods": "GET, OPTIONS" };

/** JMA warning code -> [English name, level]; level 1 advisory, 2 warning, 3 urgent warning, 4 emergency (special) warning.
 *  Since May 28, 2026 JMA has an urgent warning (its alert level 4) for heavy rain, landslides and storm surge, and landslides have codes of their own. */
export const WARNING = {
  "02": ["Blizzard", 2], "03": ["Heavy Rain", 2], "04": ["Flood", 2], "05": ["Storm", 2], "06": ["Heavy Snow", 2], "07": ["High Waves", 2], "08": ["Storm Surge", 2], "09": ["Landslide", 2],
  "10": ["Heavy Rain", 1], "12": ["Heavy Snow", 1], "13": ["Blowing Snow", 1], "14": ["Thunderstorm", 1], "15": ["Strong Wind", 1], "16": ["High Waves", 1], "17": ["Snow Melt", 1],
  "18": ["Flood", 1], "19": ["Storm Surge", 1], "20": ["Dense Fog", 1], "21": ["Dry Air", 1], "22": ["Avalanche", 1], "23": ["Low Temperature", 1], "24": ["Frost", 1],
  "25": ["Icing", 1], "26": ["Snow Accretion", 1], "27": ["Other", 1], "29": ["Landslide", 1],
  "43": ["Heavy Rain", 3], "48": ["Storm Surge", 3], "49": ["Landslide", 3],
  "32": ["Blizzard", 4], "33": ["Heavy Rain", 4], "35": ["Storm", 4], "36": ["Heavy Snow", 4], "37": ["High Waves", 4], "38": ["Storm Surge", 4], "39": ["Landslide", 4],
};
const CANCELED = "解除";   // "canceled"; "発表警報・注意報はなし" = "none issued" has no code

/** a warning entry of a report: active when it has a known code and is not canceled */
export function isActive(w) {
  return !!(w && w.code && w.status !== CANCELED);
}

/** [[code, status], ...] of the active entries of one area, strongest first, one entry per name+level */
export function activeOf(warnings) {
  return strongest((warnings || []).filter(isActive).map((w) => [String(w.code), String(w.status || "")]));
}
const strongest = (list) => list.sort((a, b) => ((WARNING[b[0]] || [0, 1])[1]) - ((WARNING[a[0]] || [0, 1])[1]) || a[0].localeCompare(b[0]));

/** true when the newest report is so old that the feed must have stopped (JMA reports many times a day): old warnings are never shown as current */
export function isStale(updated, now = Date.now()) {
  const t = Date.parse(updated);
  return !(now - t < 36 * 36e5);
}

/**
 * r8/map.json (the list of reports, one per weather office and kind of hazard: { reportDatetime, warning: { class10Items: [{ areaCode, kinds }], class20Items } })
 * and area.json (names) -> the compact answer. class10 = the forecast areas (6-digit codes, the ones the polygons of class10s.json carry); class20 = the
 * municipalities (7 digits), which area.json links to their class10 area through class15. One area is in several reports (rain, wind, waves ...): they are added up.
 * (The older map.json stopped on May 28, 2026 and still answers with that day's warnings: never read it again.)
 */
export function parseWarnings(mapJson, areaJson) {
  const class20 = (areaJson && areaJson.class20s) || {}, class15 = (areaJson && areaJson.class15s) || {};
  const areas = {}, muni = {};
  let updated = "";
  for (const rep of Array.isArray(mapJson) ? mapJson : []) {
    if (rep.reportDatetime && rep.reportDatetime > updated) updated = rep.reportDatetime;
    const now = rep.warning || {};
    for (const a of now.class10Items || []) {
      const w = activeOf(a.kinds);
      if (w.length) { const t = (areas[a.areaCode] = areas[a.areaCode] || { w: [], m: [] }); t.w = strongest(t.w.concat(w)); }
    }
    for (const a of now.class20Items || []) {
      const w = activeOf(a.kinds);
      if (!w.length) continue;
      const c20 = class20[a.areaCode], c15 = c20 && class15[c20.parent], c10 = c15 && c15.parent;
      if (!c10) continue;
      if (muni[a.areaCode]) { muni[a.areaCode][1].push(...w.map((x) => x[0])); continue; }
      const t = (areas[c10] = areas[c10] || { w: [], m: [] });
      t.m.push((muni[a.areaCode] = [c20.enName || c20.name || a.areaCode, w.map((x) => x[0])]));
    }
  }
  return { updated, areas };
}

async function getJson(url) {
  const r = await fetch(url, { headers: { "user-agent": UA, accept: "application/json" }, signal: AbortSignal.timeout(TIMEOUT_MS), cf: { cacheTtl: TTL, cacheEverything: true } });
  if (!r.ok) throw new Error(url + " answered " + r.status);
  return r.json();
}

function reply(body, status, maxAge) {
  return new Response(JSON.stringify(body), { status, headers: { ...CORS, "content-type": "application/json; charset=utf-8", "cache-control": status === 200 ? "public, max-age=" + maxAge : "no-store" } });
}

export async function jmaRoute(request, env, ctx) {
  const url = new URL(request.url);
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: CORS });
  if (request.method !== "GET") return reply({ error: "GET only" }, 405);
  const name = url.pathname.replace(/^\/api\/jma\//, "").replace(/\/$/, "");
  if (name !== "warnings") return reply({ error: "not found" }, 404);
  const cache = caches.default, key = new Request(url.origin + url.pathname, { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;
  try {
    const [m, a] = await Promise.all([getJson(BASE + "warning/data/r8/map.json"), getJson(BASE + "common/const/area.json")]);
    const out = parseWarnings(m, a);
    if (isStale(out.updated)) return reply({ error: "JMA sends no new reports" }, 502);
    const res = reply(out, 200, TTL);
    if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) {
    return reply({ error: "JMA unreachable" }, 502);
  }
}
