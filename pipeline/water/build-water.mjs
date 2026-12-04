// Tap Water Quality and PFAS: the data job. Builds the map files (R2: water/) and the city records (src/generated/water-cities.json) from three US federal sources.
//   node pipeline/water/build-water.mjs --out water-out [--upload] [--cities src/generated/water-cities.json]
//        [--sdwa <SDWA_latest_downloads.zip or the folder it was unpacked to>] [--ucmr <ucmr5-occurrence-data.zip or its folder>]
//        [--sdwa-date YYYY-MM-DD] [--ucmr-date YYYY-MM-DD] [--no-boundaries <skip the polygons: city pages then match by name only>]
// Without --sdwa / --ucmr the two files are downloaded into the system temp folder (about 560 MB and 14 MB). The 4 GB violations table is never unpacked: it is read
// through `unzip -p` (needs the unzip program: present on GitHub's Ubuntu runners and in Git for Windows).
//
// SOURCES AND TERMS (checked 2026-12-04)
//   SDWA bulk download   https://echo.epa.gov/files/echodownloads/SDWA_latest_downloads.zip   EPA ECHO. US federal government data: public domain, no credit needed (credit given anyway).
//        SDWA_PUB_WATER_SYSTEMS (systems), SDWA_VIOLATIONS_ENFORCEMENT (violations), SDWA_GEOGRAPHIC_AREAS (cities a system serves), SDWA_REF_CODE_VALUES (code names).
//        States report quarterly (SDWIS/Fed); EPA's own caveat: the data are as reported by states and can be incomplete or late.
//   UCMR 5 occurrence   https://www.epa.gov/system/files/other-files/2023-08/ucmr5-occurrence-data.zip   EPA Office of Water, final data set released August 2026: 29 PFAS + lithium,
//        samples January 2023 to December 2025, all systems serving more than 3,300 people and a sample of smaller ones. Public domain.
//   Service areas        EPA Water System Boundaries (ArcGIS Online item 80c6912ef14f46e480f5afd807767b4b, version 3, March 2026), EPA Office of Research and Development.
//        https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/Water_System_Boundaries/FeatureServer/0. EPA data: public domain. The areas are modeled or state-provided
//        and "not to be used for legal or regulatory purposes", so the pages say "service area on the map is approximate".
//   Cities               GeoNames cities15000 (CC BY 4.0) for the 1,000 biggest US places: tools/build-water-cities.mjs.
// PFAS LIMITS (checked 2026-12-04 against EPA and the Federal Register, 91 FR 97, May 20, 2026): the April 2024 rule set 4.0 ppt for PFOA and PFOS and 10 ppt for PFHxS, PFNA and
//   HFPO-DA (GenX), plus a hazard index. In May 2025 EPA said it would keep PFOA and PFOS and rescind the rest; in May 2026 it PROPOSED (comments closed July 20, 2026) to keep
//   4.0 ppt for PFOA/PFOS and move the compliance date from 2029 to 2031, and a second proposal to withdraw the other limits. Neither proposal was final in what we could find.
//   So the map highlights PFOA/PFOS at or above 4.0 ppt, and marks the other three separately.
// Output files (R2 prefix water/, served as /data/water/...):
//   manifest.json  { t, sdwisAsOf, ucmrAsOf, since, cell: 3, cells: ["x_y", ...], counts }
//   points.json    [ [lon, lat, id, name, pop, violations, lastViolationYear, pfasClass, maxPfoaPfosPpt] ... ]  every system with a service area, for the low zoom
//   cells/x_y.json GeoJSON polygons (properties i, n, p, v, y, k, m: the same fields) of the areas whose center lies in one 3 degree cell (x = floor((lon + 180) / 3), y = floor((lat + 90) / 3)),
//                  biggest system first. (Cells, not states: a state's service areas include misplaced ones, and a state box then covers half the country.)
// Violation counting: health-based violations (IS_HEALTH_BASED_IND = Y: over a limit, treatment technique, disinfectant) whose non-compliance period overlaps the last 5 years
//   before the data date, each violation once (the table has one row per enforcement action).
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import readline from "node:readline";
import { spawn } from "node:child_process";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import { csvLine, isoDate, normPlace, placeOfSystemName, pickSystems, inGeometry, PFAS_LIMITS, pfasClass } from "../../src/water-lib.js";
import { WATER_CITIES } from "../../src/water-cities.js";

const arg = (k) => { const i = process.argv.indexOf("--" + k); return i < 0 ? null : process.argv[i + 1]; };
const flag = (k) => process.argv.includes("--" + k);
const OUT = path.resolve(arg("out") || "water-out");
const CITIES_OUT = path.resolve(arg("cities") || "src/generated/water-cities.json");
const SDWA_URL = "https://echo.epa.gov/files/echodownloads/SDWA_latest_downloads.zip";
const UCMR_URL = "https://www.epa.gov/system/files/other-files/2023-08/ucmr5-occurrence-data.zip";
const BOUNDS = "https://services.arcgis.com/cJ9YHowT8TU7DUyn/arcgis/rest/services/Water_System_Boundaries/FeatureServer/0/query";
const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

/* ---------- reading ---------- */
async function download(url, name) {
  const f = path.join(os.tmpdir(), "earthdar-water-" + name);
  const r = await fetch(url, { headers: { "user-agent": "earthdar.com water data job" } });
  if (!r.ok) throw new Error("download failed " + r.status + " " + url);
  await pipeline(Readable.fromWeb(r.body), fs.createWriteStream(f));
  const lm = r.headers.get("last-modified");
  return { file: f, date: lm ? new Date(lm).toISOString().slice(0, 10) : "" };
}
/** the lines of one file inside a zip (through unzip -p) or inside a folder */
function lines(src, member, enc = "utf8") {
  let stream;
  if (fs.statSync(src).isDirectory()) stream = fs.createReadStream(path.join(src, member), { encoding: enc });
  else {
    const p = spawn("unzip", ["-p", src, member], { stdio: ["ignore", "pipe", "inherit"] });
    p.on("error", (e) => { throw new Error("unzip is needed: " + e.message); });
    stream = p.stdout; stream.setEncoding(enc);
  }
  return readline.createInterface({ input: stream, crlfDelay: Infinity });
}
const header = (line) => { const h = csvLine(line), ix = {}; h.forEach((n, i) => { ix[n.trim()] = i; }); return ix; };

/* ---------- 1. the systems ---------- */
const sdwaSrc = arg("sdwa") || (await (async () => { log("downloading SDWA (about 560 MB)"); const d = await download(SDWA_URL, "sdwa.zip"); return d.file; })());
const ucmrSrc = arg("ucmr") || (await (async () => { const d = await download(UCMR_URL, "ucmr5.zip"); if (!arg("ucmr-date") && d.date) process.argv.push("--ucmr-date", d.date); return d.file; })());

const SYS = new Map(); let sdwisAsOf = "";
{
  log("systems");
  let ix = null;
  for await (const line of lines(sdwaSrc, "SDWA_PUB_WATER_SYSTEMS.csv")) {
    if (!ix) { ix = header(line); continue; }
    const c = csvLine(line);
    if (c[ix.PWS_TYPE_CODE] !== "CWS" || c[ix.PWS_ACTIVITY_CODE] !== "A") continue;
    const last = isoDate(c[ix.LAST_REPORTED_DATE]); if (last > sdwisAsOf) sdwisAsOf = last;
    const st = c[ix.STATE_CODE] || "", id = c[ix.PWSID];
    if (!/^[A-Z]{2}$/.test(st) || !/^[A-Z]{2}/.test(id)) continue;   // tribal systems have a numeric id: not matched to a city
    SYS.set(id, { id, n: c[ix.PWS_NAME].trim(), st, pop: +c[ix.POPULATION_SERVED_COUNT] || 0, src: c[ix.PRIMARY_SOURCE_CODE] || c[ix.GW_SW_CODE] || "", own: c[ix.OWNER_TYPE_CODE] || "",
      city: c[ix.CITY_NAME] || "", ph: (c[ix.PHONE_NUMBER] || "").replace(/\D/g, ""), ws: c[ix.IS_WHOLESALER_IND] === "Y", sch: c[ix.IS_SCHOOL_OR_DAYCARE_IND] === "Y" });
  }
  log(SYS.size + " active community water systems, SDWIS as of " + sdwisAsOf);
}
if (arg("sdwa-date")) sdwisAsOf = arg("sdwa-date");
const ucmrAsOf = arg("ucmr-date") || new Date().toISOString().slice(0, 10);
const cutoff = (() => { const d = new Date(sdwisAsOf + "T00:00:00Z"); d.setUTCFullYear(d.getUTCFullYear() - 5); return d.toISOString().slice(0, 10); })();

/* ---------- 2. code names and the cities a system lists ---------- */
const CONT = {};
for await (const line of lines(sdwaSrc, "SDWA_REF_CODE_VALUES.csv")) { const c = csvLine(line); if (c[0] === "CONTAMINANT_CODE") CONT[c[1]] = c[2]; }
const LISTED = new Map();   // "ST|NORMALIZED CITY" -> Set of ids
{
  log("cities served");
  let ix = null;
  for await (const line of lines(sdwaSrc, "SDWA_GEOGRAPHIC_AREAS.csv")) {
    if (!ix) { ix = header(line); continue; }
    const c = csvLine(line);
    if (c[ix.AREA_TYPE_CODE] !== "CT" || !c[ix.CITY_SERVED]) continue;
    const s = SYS.get(c[ix.PWSID]); if (!s) continue;
    const k = (c[ix.STATE_SERVED] || s.st) + "|" + normPlace(c[ix.CITY_SERVED]);
    if (!LISTED.has(k)) LISTED.set(k, new Set());
    LISTED.get(k).add(s.id);
  }
}

/* ---------- 3. health-based violations of the last 5 years ---------- */
const nice = (s) => (s === s.toUpperCase() && /[A-Z]{4}/.test(s) ? s.toLowerCase().replace(/(^|[\s(/-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/\b(And|Of|The|Or)\b(?!$)/g, (m) => m.toLowerCase()).replace(/^./, (x) => x.toUpperCase()) : s);   // "LEAD AND COPPER RULE REVISIONS" to "Lead and Copper Rule Revisions"
const VIOL = new Map();   // id -> Map("contaminant|type" -> { c, t, ids:Set, from, to, open })
{
  log("violations (4 GB, a minute or two), window from " + cutoff);
  let ix = null, rows = 0, kept = 0;
  const seen = new Set();
  for await (const line of lines(sdwaSrc, "SDWA_VIOLATIONS_ENFORCEMENT.csv")) {
    if (!ix) { ix = header(line); continue; }
    rows++;
    if (line.indexOf('"Y",') < 0) continue;   // not health-based: skip before parsing
    const c = csvLine(line);
    if (c[ix.IS_HEALTH_BASED_IND] !== "Y") continue;
    const id = c[ix.PWSID], s = SYS.get(id); if (!s) continue;
    const from = isoDate(c[ix.NON_COMPL_PER_BEGIN_DATE]) || isoDate(c[ix.COMPL_PER_BEGIN_DATE]), to = isoDate(c[ix.NON_COMPL_PER_END_DATE]) || isoDate(c[ix.COMPL_PER_END_DATE]);
    const status = c[ix.VIOLATION_STATUS], open = status === "Unaddressed" || status === "Addressed";
    if (!from || (from < cutoff && !(to ? to >= cutoff : open))) continue;
    const vid = id + "/" + c[ix.VIOLATION_ID]; if (seen.has(vid)) continue; seen.add(vid); kept++;
    const t = c[ix.VIOLATION_CATEGORY_CODE] || "", name = nice(CONT[c[ix.CONTAMINANT_CODE]] || "Other contaminant"), key = name + "|" + t;
    if (!VIOL.has(id)) VIOL.set(id, new Map());
    const m = VIOL.get(id); let g = m.get(key);
    if (!g) m.set(key, g = { c: name, t, n: 0, from, to: "", open: false });
    g.n++; if (from < g.from) g.from = from; if ((to || from) > (g.to || g.from)) g.to = to || ""; if (open) g.open = true;
    if (!to && !open) g.to = g.to || from;
  }
  log(rows + " rows, " + kept + " health-based violations in the window, " + VIOL.size + " systems");
}

/* ---------- 4. PFAS: UCMR 5 ---------- */
const PFAS = new Map();   // id -> { samples:Set, y0, y1, max: {contaminant: {v, d, k}} }
{
  log("UCMR 5");
  let ix = null, rows = 0;
  for await (const line of lines(ucmrSrc, "UCMR5_All.txt", "latin1")) {
    const c = line.split("\t");
    if (!ix) { ix = {}; c.forEach((n, i) => { ix[n.trim()] = i; }); continue; }
    if (c[ix.Contaminant] === "lithium") continue;
    const id = c[ix.PWSID]; if (!SYS.has(id)) continue; rows++;
    const d = isoDate(c[ix.CollectionDate]);
    let p = PFAS.get(id); if (!p) PFAS.set(id, p = { samples: new Set(), y0: "9999", y1: "0000", max: {} });
    p.samples.add(c[ix.SampleID]);
    if (d) { if (d.slice(0, 4) < p.y0) p.y0 = d.slice(0, 4); if (d.slice(0, 4) > p.y1) p.y1 = d.slice(0, 4); }
    if (c[ix.AnalyticalResultsSign] !== "=") continue;
    const v = Math.round(parseFloat(c[ix.AnalyticalResultValue]) * 10000) / 10;   // micrograms per liter to parts per trillion, one decimal
    if (!(v > 0)) continue;
    const name = c[ix.Contaminant], m = p.max[name];
    const lim = PFAS_LIMITS[name];
    if (!m) p.max[name] = { v, d, k: lim && v >= lim ? 1 : 0 };
    else { if (lim && v >= lim) m.k++; if (v > m.v) { m.v = v; m.d = d; } }
  }
  log(rows + " PFAS results, " + PFAS.size + " systems tested");
}
const pfasOf = (id) => {
  const p = PFAS.get(id); if (!p) return null;
  const over = [], det = [];
  for (const [c, m] of Object.entries(p.max)) {
    const lim = PFAS_LIMITS[c];
    if (lim && m.v >= lim) over.push({ c, v: m.v, d: m.d, k: m.k }); else det.push({ c, v: m.v, d: m.d });
  }
  over.sort((a, b) => b.v / PFAS_LIMITS[b.c] - a.v / PFAS_LIMITS[a.c]); det.sort((a, b) => b.v - a.v);
  return { n: p.samples.size, y0: p.y0, y1: p.y1, over, det: det.slice(0, 8) };
};
const violOf = (id) => { const m = VIOL.get(id); return m ? [...m.values()].sort((a, b) => (b.to || b.from).localeCompare(a.to || a.from)).slice(0, 12).map((g) => ({ c: g.c, t: g.t, n: g.n, from: g.from, to: g.to, open: g.open })) : []; };
const violCount = (id) => { const m = VIOL.get(id); return m ? [...m.values()].reduce((a, g) => a + g.n, 0) : 0; };
const violLast = (id) => { const m = VIOL.get(id); return m ? [...m.values()].reduce((a, g) => ((g.to || g.from) > a ? g.to || g.from : a), "") : ""; };

/* ---------- 5. service areas ---------- */
const POLY = new Map();   // id -> geometry (simplified)
if (!flag("no-boundaries")) {
  log("service areas");
  const fields = "PWSID";
  for (let off = 0; ; off += 2000) {
    const u = BOUNDS + "?where=1%3D1&outFields=" + fields + "&returnGeometry=true&maxAllowableOffset=0.003&geometryPrecision=3&orderByFields=OBJECTID&resultOffset=" + off + "&resultRecordCount=2000&f=geojson";
    let j; for (let t = 0; t < 4; t++) { try { const r = await fetch(u, { signal: AbortSignal.timeout(120000) }); if (!r.ok) throw new Error(r.status); j = await r.json(); if (j.error) throw new Error(JSON.stringify(j.error)); break; } catch (e) { if (t === 3) throw e; await new Promise((s) => setTimeout(s, 3000 * (t + 1))); } }
    for (const f of j.features) if (f.geometry && SYS.has(f.properties.PWSID) && !POLY.has(f.properties.PWSID)) POLY.set(f.properties.PWSID, f.geometry);
    if (!(j.properties && j.properties.exceededTransferLimit) && j.features.length < 2000) break;
    if (off % 10000 === 0) log("  " + POLY.size + " areas");
  }
  log(POLY.size + " service areas");
}
const rings = (g) => (g.type === "Polygon" ? [g.coordinates] : g.coordinates);
function center(g) {   // the middle of the bounding box of the biggest ring: good enough for a dot at low zoom
  let best = null, ba = -1;
  for (const poly of rings(g)) { const r = poly[0]; let x0 = 1e9, y0 = 1e9, x1 = -1e9, y1 = -1e9; for (const [x, y] of r) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; } const a = (x1 - x0) * (y1 - y0); if (a > ba) { ba = a; best = [(x0 + x1) / 2, (y0 + y1) / 2]; } }
  return best;
}
const q3 = (n) => Math.round(n * 1000) / 1000;
/** drops the rings the simplifier collapsed to a line, and an empty polygon altogether */
function clean(g) {
  const polys = rings(g).map((p) => p.filter((r) => r.length >= 4)).filter((p) => p.length);
  if (!polys.length) return null;
  return polys.length === 1 ? { type: "Polygon", coordinates: polys[0] } : { type: "MultiPolygon", coordinates: polys };
}

/* ---------- 6. the map files ---------- */
fs.rmSync(OUT, { recursive: true, force: true }); fs.mkdirSync(path.join(OUT, "cells"), { recursive: true });
const CELL = 3, byCell = {}, points = [], counts = { systems: SYS.size, areas: POLY.size, withViolations: 0, pfasTested: 0, pfasOver: 0, pfasOtherOver: 0 };
for (const s of SYS.values()) { if (VIOL.has(s.id)) counts.withViolations++; const k = pfasClass(pfasOf(s.id)); if (PFAS.has(s.id)) counts.pfasTested++; if (k === 3) counts.pfasOver++; if (k === 4) counts.pfasOtherOver++; }
for (const [id, g0] of POLY) {
  const s = SYS.get(id), pf = pfasOf(id), v = violCount(id), y = violLast(id).slice(0, 4);
  const top = pf ? Math.max(0, ...pf.over.concat(pf.det).filter((o) => o.c === "PFOA" || o.c === "PFOS").map((o) => o.v)) : 0;
  const props = { i: id, n: s.n, p: s.pop, v, y: y ? +y : 0, k: pfasClass(pf), m: top };
  const ctr = center(g0), g = clean(g0);
  points.push([q3(ctr[0]), q3(ctr[1]), id, s.n, s.pop, v, props.y, props.k, top]);
  if (g) { const k = Math.floor((ctr[0] + 180) / CELL) + "_" + Math.floor((ctr[1] + 90) / CELL); (byCell[k] = byCell[k] || []).push({ type: "Feature", geometry: g, properties: props }); }   // the cell of the area's center
}
let bytes = 0; const cellCounts = {};
for (const [k, feats] of Object.entries(byCell)) {
  feats.sort((a, b) => b.properties.p - a.properties.p);   // the biggest system first: the small ones are drawn on top of it
  const txt = JSON.stringify({ type: "FeatureCollection", features: feats }); bytes += txt.length; cellCounts[k] = feats.length;
  fs.writeFileSync(path.join(OUT, "cells", k + ".json"), txt);
}
const ptxt = JSON.stringify(points); fs.writeFileSync(path.join(OUT, "points.json"), ptxt);
const manifest = { t: new Date().toISOString().replace(/\.\d+Z$/, "Z"), sdwisAsOf, ucmrAsOf, since: cutoff, cell: CELL, cells: Object.keys(byCell), counts };
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify(manifest));
log("map files: " + Object.keys(byCell).length + " cells, polygons " + (bytes / 1e6).toFixed(1) + " MB, points " + (ptxt.length / 1e6).toFixed(1) + " MB");

/* ---------- 7. the city records ---------- */
{
  const stateIds = {}; for (const s of SYS.values()) (stateIds[s.st] = stateIds[s.st] || []).push(s.id);
  const SYSTEMS = {}, CITIES = {};
  const stats = { cities: 0, matched: 0, byBoundary: 0 };
  for (const city of WATER_CITIES) {
    stats.cities++;
    const key = city.st + "|" + normPlace(city.name), cand = new Map();
    const add = (id, how) => { const s = SYS.get(id); if (!s || s.sch) return; const c = cand.get(id) || { id, pop: s.pop, boundary: false, listed: false, own: false, ws: s.ws }; c[how === "own" ? "listed" : how] = true; if (how === "own") c.own = true; cand.set(id, c); };
    for (const id of LISTED.get(key) || []) add(id, "listed");
    for (const id of stateIds[city.st] || []) {
      const s = SYS.get(id), own = placeOfSystemName(s.n);
      if (own && own === normPlace(city.name)) add(id, "own");
      else if (s.city && normPlace(s.city) === normPlace(city.name) && normPlace(s.n).includes(normPlace(city.name))) add(id, "listed");
      const g = POLY.get(id);
      if (g && inGeometry(city.lon, city.lat, g)) add(id, "boundary");
    }
    let list = [...cand.values()]; const strong = list.filter((c) => !c.ws || c.boundary || c.own); if (strong.length) list = strong;   // a wholesaler that only lists the city among its customers is shown only when nothing else matches (the city's own system and the one whose area holds the city are often flagged wholesaler too: Houston, Wilmington)
    const { systems, more } = pickSystems(list);
    if (!systems.length) continue;
    stats.matched++; if (systems.some((c) => c.boundary)) stats.byBoundary++;
    CITIES[city.slug] = { ids: systems.map((c) => c.id), more, how: systems.map((c) => (c.boundary ? (c.listed ? "bl" : "b") : "l")) };
    for (const c of systems) if (!SYSTEMS[c.id]) { const s = SYS.get(c.id); SYSTEMS[c.id] = { n: s.n, st: s.st, pop: s.pop, src: s.src, own: s.own, city: s.city, ph: s.ph, v: violOf(c.id), vn: violCount(c.id), pf: pfasOf(c.id), area: POLY.has(c.id) }; }
  }
  fs.mkdirSync(path.dirname(CITIES_OUT), { recursive: true });
  const txt = JSON.stringify({ sdwisAsOf, ucmrAsOf, since: cutoff, counts, systems: SYSTEMS, cities: CITIES });
  fs.writeFileSync(CITIES_OUT, txt);
  log("cities: " + JSON.stringify(stats) + ", " + Object.keys(SYSTEMS).length + " systems, " + (txt.length / 1e6).toFixed(2) + " MB -> " + CITIES_OUT);
}

/* ---------- 8. upload ---------- */
if (flag("upload")) {
  const { putR2 } = await import("../lib/r2.mjs");
  const put = (key, file, cache) => putR2("water/" + key, fs.readFileSync(path.join(OUT, file)), "application/json", cache);
  const files = fs.readdirSync(path.join(OUT, "cells"));
  const q = files.slice();
  await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const f = q.shift(); await put("cells/" + f, "cells/" + f, "public, max-age=86400"); } }));
  await put("points.json", "points.json", "public, max-age=86400");
  await put("manifest.json", "manifest.json", "public, max-age=3600");   // last: the browser sees the new manifest only when the files are there
  log("uploaded to R2: water/ (" + (files.length + 2) + " objects)");
}
