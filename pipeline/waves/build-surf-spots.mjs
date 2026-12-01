#!/usr/bin/env node
/* Builds public/data/static/surf-spots.json from OpenStreetMap (Overpass): features tagged sport=surfing, or any surfing=* tag (beaches, reefs, bays, points).
   License: ODbL, credit "© OpenStreetMap contributors" (shown in the map's credits by the Surf Spots layer).
   Usage:  node pipeline/waves/build-surf-spots.mjs [out.json]      run it now and then (monthly is plenty)
   The world is queried in 30 degree tiles (a single world query is refused by the public servers as too big), with retries and several mirrors.
   Shops, schools, clubs, camps and kite or windsurf places that carry a surfing tag are dropped (they are businesses or other sports, not breaks); spots closer than 150 m with the same name are merged.
   Format: { v:1, updated, license, s:[[lon, lat, "Name" ("" when unnamed)]] } */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(process.argv[2] || path.join(here, "..", "..", "public", "data", "static", "surf-spots.json"));
const MIRRORS = ["https://overpass.openstreetmap.fr/api/interpreter", "https://overpass-api.de/api/interpreter", "https://overpass.kumi.systems/api/interpreter", "https://overpass.private.coffee/api/interpreter", "https://maps.mail.ru/osm/tools/overpass/api/interpreter"];
const UA = "Earthdar/1.0 (+https://earthdar.com)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const log = (m) => console.log(new Date().toISOString().slice(11, 19), m);

async function overpass(q) {
  for (let round = 0; round < 8; round++) {
    for (const m of MIRRORS) {
      try {
        const r = await fetch(m, { method: "POST", headers: { "user-agent": UA, "content-type": "application/x-www-form-urlencoded" }, body: "data=" + encodeURIComponent(q), signal: AbortSignal.timeout(100000) });
        const t = await r.text();
        if (r.ok && t.trimStart().startsWith("{")) { const j = JSON.parse(t); if (!j.remark || !/timed out|out of memory/i.test(j.remark)) return j; }
      } catch (e) { /* next mirror */ }
    }
    await sleep(15000 * (round + 1));
  }
  throw new Error("Overpass did not answer");
}

const tiles = [];
for (let s = -90; s < 90; s += 30) for (let w = -180; w < 180; w += 30) tiles.push([s, w, s + 30, w + 30]);
const NOT_A_BREAK = /^(shop|amenity|office|club|craft|tourism)$/;
const BUSINESS = /(school|escuela|escola|ecole|scuola|schule|shop|rental|rent a|camp|club|hostel|hotel|resort|academy|windsurf|kite|wakeboard|paddle|sup|center|centre|store|lessons)/i;
const found = new Map();
for (const [s, w, n, e] of tiles) {
  const bb = `(${s},${w},${n},${e})`;
  const j = await overpass(`[out:json][timeout:120];(nwr["sport"="surfing"]${bb};nwr["surfing"]${bb};);out center tags;`);
  let kept = 0;
  for (const el of j.elements) {
    const t = el.tags || {};
    if (Object.keys(t).some((k) => NOT_A_BREAK.test(k)) && !t.natural) continue;
    if (t.surfing === "no") continue;
    if (BUSINESS.test(t.name || "")) continue;
    const lon = el.lon ?? (el.center && el.center.lon), lat = el.lat ?? (el.center && el.center.lat);
    if (lon == null || lat == null) continue;
    found.set(el.type[0] + el.id, [lon, lat, (t.name || t["name:en"] || "").trim()]); kept++;
  }
  if (kept) log(`tile ${s},${w}: ${kept}`);
}
// merge near duplicates (same name, 150 m) with a coarse grid
const rows = [], seen = new Map();
for (const [lon, lat, name] of [...found.values()].sort((a, b) => (b[2] ? 1 : 0) - (a[2] ? 1 : 0))) {
  const key = Math.round(lon * 600) + "/" + Math.round(lat * 600);
  let dup = false;
  for (let dx = -1; dx <= 1 && !dup; dx++) for (let dy = -1; dy <= 1 && !dup; dy++) { const o = seen.get((Math.round(lon * 600) + dx) + "/" + (Math.round(lat * 600) + dy)); if (o && (o === name || !name || !o)) dup = true; }
  if (dup) continue;
  seen.set(key, name); rows.push([+lon.toFixed(4), +lat.toFixed(4), name]);
}
await fs.mkdir(path.dirname(OUT), { recursive: true });
const json = JSON.stringify({ v: 1, updated: new Date().toISOString().slice(0, 10), license: "ODbL, (c) OpenStreetMap contributors", s: rows });
await fs.writeFile(OUT, json);
log(`${rows.length} surf spots (${rows.filter((r) => r[2]).length} named), ${(json.length / 1024).toFixed(0)} KB -> ${OUT}`);
