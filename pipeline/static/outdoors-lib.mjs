// Pure helpers and cached downloads for the outdoors builders (build-peaks.mjs, build-highpoints.mjs, build-stadiums.mjs, build-ski.mjs, build-hotsprings.mjs).
// Downloads are cached in ~/.cache/earthdar-build (outside the repo; delete the folder to refresh). tools/outdoors.test.mjs tests the pure functions.
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import zlib from "node:zlib";

export const UA = "earthdar-build/1.0 (static map builder; https://earthdar.com)";
export const cacheDir = path.join(os.homedir(), ".cache", "earthdar-build");

/** round to 3 decimals (about 100 m) */
export const r3 = (n) => Math.round(Number(n) * 1000) / 1000;
export const FT = 0.3048;
export const toFeet = (m) => Math.round(Number(m) / FT);

/** "Point(-85.8083 33.4865)" (Wikidata WKT) into [lat, lon] rounded to 3 decimals, or null */
export function parseWkt(s) {
  const m = /^Point\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)$/i.exec(String(s || "").trim());
  if (!m) return null;
  const lon = Number(m[1]), lat = Number(m[2]);
  if (!(Math.abs(lat) <= 90 && Math.abs(lon) <= 180)) return null;
  return [r3(lat), r3(lon)];
}

/** "Q123" from an entity URL */
export const qid = (u) => String(u || "").split("/").pop();

/** an OSM ele tag ("4401.2", "4401 m", "14439 ft") into meters, or null */
export function eleMeters(s) {
  const m = /^\s*(-?\d+(?:\.\d+)?)\s*(m|ft|')?\s*$/i.exec(String(s || ""));
  if (!m) return null;
  const v = Number(m[1]);
  return m[2] && m[2] !== "m" && m[2] !== "M" ? v * FT : v;
}

/** US state / Canadian province code from an ISO 3166-2 tag ("US-CO" -> "CO"), or "" */
export const isoSub = (s) => (/^(?:US|CA)-([A-Z]{2})$/.exec(String(s || "")) || [])[1] || "";

/** the website of an OSM tag as a safe https link, or "" (no scripts, no mail links, nothing that is not a web address) */
export function cleanUrl(u) {
  let s = String(u || "").trim();
  if (!s) return "";
  if (!/^[a-z][a-z0-9+.-]*:/i.test(s)) s = "https://" + s;
  try { const x = new URL(s); if (x.protocol !== "http:" && x.protocol !== "https:") return ""; if (!x.hostname.includes(".")) return ""; return x.protocol === "http:" ? "https://" + x.host + x.pathname + x.search : x.href; } catch (e) { return ""; }
}

/** a name from the data into a name for the list: spaces squeezed, a leading "The " kept */
export const tidy = (s) => String(s || "").replace(/\s+/g, " ").trim();

/** title-case an all-caps name ("BAILEY HOT SPRING" -> "Bailey Hot Spring"); keeps "of", "the", roman numerals, "#" */
export function titleCase(s) {
  const small = new Set(["of", "the", "and", "at", "in", "on", "de", "la", "del", "las", "los"]);
  return tidy(s).toLowerCase().replace(/[a-z0-9'’.]+/g, (w, i) => (i > 0 && small.has(w) ? w : /^(i{1,3}|iv|v|vi{0,3}|ix|x)$/.test(w) ? w.toUpperCase() : w.replace(/^[a-z]/, (c) => c.toUpperCase()))).replace(/'S\b/g, "'s").replace(/\b(Mc|O')([a-z])/g, (m, a, b) => a + b.toUpperCase());
}

async function cached(name, fetcher, { json = true } = {}) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const f = path.join(cacheDir, name);
  if (fs.existsSync(f)) { const t = fs.readFileSync(f, "utf8"); return json ? JSON.parse(t) : t; }
  const t = await fetcher();
  if (json) JSON.parse(t);
  fs.writeFileSync(f, t);
  return json ? JSON.parse(t) : t;
}

/** a Wikidata SPARQL query (CC0 data), cached by name; returns result.bindings */
export async function sparql(name, query) {
  const j = await cached(name, async () => {
    let last;
    for (let i = 0; i < 4; i++) {
      try {
        const r = await fetch("https://query.wikidata.org/sparql?format=json&query=" + encodeURIComponent(query), { headers: { "user-agent": UA, accept: "application/sparql-results+json" }, signal: AbortSignal.timeout(170000) });
        if (r.ok) return await r.text();
        last = "HTTP " + r.status;
      } catch (e) { last = String(e); }
      await new Promise((ok) => setTimeout(ok, 15000 * (i + 1)));
    }
    throw new Error(name + ": Wikidata kept failing: " + last);
  });
  return j.results.bindings;
}

/** a Postpass SQL query (Geofabrik's OSM database, ODbL; one request, a descriptive user agent, cached by name); returns the GeoJSON features */
export async function postpass(name, query) {
  const j = await cached(name, async () => {
    let last;
    for (let i = 0; i < 3; i++) {
      try {
        const r = await fetch("https://postpass.geofabrik.de/api/interpreter", { method: "POST", headers: { "user-agent": UA, "content-type": "application/x-www-form-urlencoded", accept: "application/json" }, body: "data=" + encodeURIComponent(query), signal: AbortSignal.timeout(14 * 60 * 1000) });
        const t = await r.text();
        if (r.ok) return t;
        last = "HTTP " + r.status + " " + t.slice(0, 120);
      } catch (e) { last = String(e); }
      await new Promise((ok) => setTimeout(ok, 60000));
    }
    throw new Error(name + ": Postpass kept failing: " + last);
  });
  return j.features;
}

/** plain text download, cached */
export async function download(name, url) {
  fs.mkdirSync(cacheDir, { recursive: true });
  const f = path.join(cacheDir, name);
  if (!fs.existsSync(f)) {
    const r = await fetch(url, { headers: { "user-agent": UA }, redirect: "follow" });
    if (!r.ok) throw new Error(name + " " + r.status);
    fs.writeFileSync(f, Buffer.from(await r.arrayBuffer()));
  }
  return fs.readFileSync(f);
}

/** the files of a .zip buffer (stored or deflated): Map name -> Buffer (no zip64, no encryption: enough for an .xlsx) */
export function unzip(buf) {
  let e = buf.length - 22;
  while (e >= 0 && buf.readUInt32LE(e) !== 0x06054b50) e--;
  if (e < 0) throw new Error("not a zip file");
  const n = buf.readUInt16LE(e + 10);
  let p = buf.readUInt32LE(e + 16);
  const out = new Map();
  for (let i = 0; i < n; i++) {
    if (buf.readUInt32LE(p) !== 0x02014b50) throw new Error("bad zip directory");
    const method = buf.readUInt16LE(p + 10), csize = buf.readUInt32LE(p + 20), nlen = buf.readUInt16LE(p + 28), xlen = buf.readUInt16LE(p + 30), clen = buf.readUInt16LE(p + 32), off = buf.readUInt32LE(p + 42);
    const name = buf.toString("utf8", p + 46, p + 46 + nlen);
    const lh = off + 30 + buf.readUInt16LE(off + 26) + buf.readUInt16LE(off + 28), raw = buf.subarray(lh, lh + csize);
    out.set(name, method === 0 ? raw : zlib.inflateRawSync(raw));
    p += 46 + nlen + xlen + clen;
  }
  return out;
}

const xmlText = (s) => s.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, "&");

/** the first sheet of an .xlsx buffer as an array of { row (1-based), cells: { A: "text", ... } } (strings and numbers as text) */
export function xlsxRows(buf) {
  const z = unzip(buf);
  const ssx = z.get("xl/sharedStrings.xml");
  const ss = ssx ? [...ssx.toString("utf8").matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlText([...m[1].matchAll(/<t[^>]*>([\s\S]*?)<\/t>/g)].map((t) => t[1]).join(""))) : [];
  const sheet = (z.get("xl/worksheets/sheet1.xml") || Buffer.alloc(0)).toString("utf8");
  return [...sheet.matchAll(/<row r="(\d+)"[^>]*>([\s\S]*?)<\/row>/g)].map((m) => {
    const cells = {};
    for (const c of m[2].matchAll(/<c r="([A-Z]+)\d+"([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const v = (c[3] || "").match(/<v>([\s\S]*?)<\/v>/);
      if (v) cells[c[1]] = /t="s"/.test(c[2]) ? ss[Number(v[1])] : xmlText(v[1]);
    }
    return { row: Number(m[1]), cells };
  });
}

/** a hot spring temperature cell: a number of degrees, or a letter class (B boiling, H hot, W warm) */
export function springTemp(f, c) {
  const n = (x) => (/^-?\d+(\.\d+)?$/.test(String(x || "").trim()) ? Math.round(Number(x)) : null);
  const tf = n(f), tc = n(c);
  if (tf !== null) return { f: tf, c: tc !== null ? tc : Math.round((tf - 32) / 1.8) };
  if (tc !== null) return { f: Math.round(tc * 1.8 + 32), c: tc };
  const k = String(f || c || "").trim().toUpperCase();
  return { cls: k === "B" || k === "H" || k === "W" ? k : "" };
}

/** the rows of the NCEI thermal springs sheet into [name, lat, lon, state, tempF, tempC, class] (class: B, H, W or "" when a number is given) */
export function parseSprings(rows) {
  const out = [];
  for (const { cells: c } of rows) {
    if (!/^[A-Z]{2}$/.test(c.A || "")) continue;
    const lat = Number(c.C), lon = Number(c.E);
    if (!c.G || !(lat > 0 && lat < 75 && lon < -60 && lon > -180)) continue;
    // the temperature columns are J and L in some rows and I and K in others
    const t = springTemp(c.J !== undefined ? c.J : c.I, c.L !== undefined ? c.L : c.K);
    out.push([titleCase(c.G), r3(lat), r3(lon), c.A, t.f === undefined ? null : t.f, t.c === undefined ? null : t.c, t.cls || ""]);
  }
  return out;
}

/** fold the pairs (team, venue) of one league into one row per venue: [{ venue, lat, lon, cap, city, st, teams: [...] }]; a venue seen twice keeps the larger capacity */
export function mergeVenues(list) {
  const by = new Map();
  for (const x of list) {
    const k = x.vid;
    const have = by.get(k);
    if (!have) by.set(k, { vid: k, venue: x.venue, lat: x.lat, lon: x.lon, cap: x.cap || null, city: x.city || "", st: x.st || "", teams: [x.team] });
    else { if (!have.teams.includes(x.team)) have.teams.push(x.team); if (x.cap && (!have.cap || x.cap > have.cap)) have.cap = x.cap; }
  }
  return [...by.values()];
}

/** a team that is a season item or not a team ("2025 Washington Commanders season") */
export const isSeasonItem = (label) => /\b(season|playoffs?|draft)\b/i.test(label) || /^\d{4}\b/.test(label);

/** rank the rows of a list by elevation (feet), highest first; ties keep the order given */
export const byElevation = (rows, i) => rows.slice().sort((a, b) => b[i] - a[i]);

const km = (a, b) => { const R = Math.PI / 180, dx = (b.lon - a.lon) * Math.cos(((a.lat + b.lat) / 2) * R), dy = b.lat - a.lat; return Math.sqrt(dx * dx + dy * dy) * 111.195; };
/** distance in km between two { lat, lon } (flat-earth, good for short distances) */
export const distKm = km;

/** areas { name, lat, lon, lifts, cc, st, web } of the same name (case ignored) within maxKm of each other become one: lifts add up, the position is the lift-weighted middle,
 *  the country, region and website come from the first with one */
export function mergeAreas(list, maxKm) {
  const out = [];
  for (const a of list.slice().sort((x, y) => y.lifts - x.lifts)) {
    const key = a.name.toLowerCase();
    const t = out.find((o) => o.key === key && km(o, a) <= maxKm);
    if (!t) { out.push({ key, name: a.name, lat: a.lat, lon: a.lon, lifts: a.lifts, w: Math.max(a.lifts, 1), cc: a.cc, st: a.st, web: a.web }); continue; }
    const w = Math.max(a.lifts, 1);
    t.lat = (t.lat * t.w + a.lat * w) / (t.w + w); t.lon = (t.lon * t.w + a.lon * w) / (t.w + w); t.w += w; t.lifts += a.lifts;
    t.cc = t.cc || a.cc; t.st = t.st || a.st; t.web = t.web || a.web;
  }
  return out;
}
