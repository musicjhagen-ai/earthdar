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

/** JMA warning code -> [English name, level]; level 1 advisory, 2 warning, 3 emergency (special warning) */
export const WARNING = {
  "02": ["Blizzard", 2], "03": ["Heavy Rain", 2], "04": ["Flood", 2], "05": ["Storm", 2], "06": ["Heavy Snow", 2], "07": ["High Waves", 2], "08": ["Storm Surge", 2],
  "10": ["Heavy Rain", 1], "12": ["Heavy Snow", 1], "13": ["Blowing Snow", 1], "14": ["Thunderstorm", 1], "15": ["Strong Wind", 1], "16": ["High Waves", 1], "17": ["Snow Melt", 1],
  "18": ["Flood", 1], "19": ["Storm Surge", 1], "20": ["Dense Fog", 1], "21": ["Dry Air", 1], "22": ["Avalanche", 1], "23": ["Low Temperature", 1], "24": ["Frost", 1],
  "25": ["Icing", 1], "26": ["Snow Accretion", 1], "27": ["Other", 1],
  "32": ["Blizzard", 3], "33": ["Heavy Rain", 3], "35": ["Storm", 3], "36": ["Heavy Snow", 3], "37": ["High Waves", 3], "38": ["Storm Surge", 3],
};
const CANCELED = "解除";   // "canceled"; "発表警報・注意報はなし" = "none issued" has no code

/** a warning entry from map.json: active when it has a known code and is not canceled */
export function isActive(w) {
  return !!(w && w.code && w.status !== CANCELED);
}

/** [[code, status], ...] of the active entries of one area, strongest first, one entry per name+level */
export function activeOf(warnings) {
  const out = (warnings || []).filter(isActive).map((w) => [String(w.code), String(w.status || "")]);
  out.sort((a, b) => ((WARNING[b[0]] || [0, 1])[1]) - ((WARNING[a[0]] || [0, 1])[1]) || a[0].localeCompare(b[0]));
  return out;
}

/**
 * map.json (the list of reports: { reportDatetime, areaTypes: [{ areas: [{ code, warnings }] }, ...] }) and area.json (names) -> the compact answer.
 * areaTypes[0] holds the forecast areas (class10, 6-digit codes, the ones the polygons of class10s.json carry); areaTypes[1] the municipalities (class20, 7 digits),
 * which area.json links to their class10 area through class15.
 */
export function parseWarnings(mapJson, areaJson) {
  const class20 = (areaJson && areaJson.class20s) || {}, class15 = (areaJson && areaJson.class15s) || {};
  const areas = {};
  let updated = "";
  for (const rep of Array.isArray(mapJson) ? mapJson : []) {
    if (rep.reportDatetime && rep.reportDatetime > updated) updated = rep.reportDatetime;
    const types = rep.areaTypes || [];
    for (const a of (types[0] && types[0].areas) || []) {
      const w = activeOf(a.warnings);
      if (w.length) (areas[a.code] = areas[a.code] || { w: [], m: [] }).w = w;
    }
    for (const a of (types[1] && types[1].areas) || []) {
      const w = activeOf(a.warnings);
      if (!w.length) continue;
      const c20 = class20[a.code], c15 = c20 && class15[c20.parent], c10 = c15 && c15.parent;
      if (!c10) continue;
      const name = c20.enName || c20.name || a.code;
      (areas[c10] = areas[c10] || { w: [], m: [] }).m.push([name, w.map((x) => x[0])]);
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
    const [m, a] = await Promise.all([getJson(BASE + "warning/data/warning/map.json"), getJson(BASE + "common/const/area.json")]);
    const res = reply(parseWarnings(m, a), 200, TTL);
    if (ctx && ctx.waitUntil) ctx.waitUntil(cache.put(key, res.clone()));
    return res;
  } catch (e) {
    return reply({ error: "JMA unreachable" }, 502);
  }
}
