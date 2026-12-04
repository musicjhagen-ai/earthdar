#!/usr/bin/env node
/* Builds the severe-weather test fixtures of the real outbreak of 31 March 2023 (the High Risk day of the Mississippi Valley): the same file the data job writes
   (severe/spc.json) and a stress sample of NWS warnings in the shape of https://api.weather.gov/alerts/active.
   Usage:  node tools/severe-fixtures/build-fixture.mjs [--cache <folder>]
   Writes tools/severe-fixtures/outbreak-2023-03-31/spc.json and nws-alerts.json (idempotent: the same sources give the same files). --cache keeps every download in a folder, so a second
   run does not ask the servers again. About 400 requests, one at a time, 200 ms apart, the Earthdar user agent; a few minutes.
   Everything is real public-domain data of NOAA / NWS, nothing is invented. Where the NWS product text could not be fetched, a warning's description is assembled only from its real tags.

   SOURCES
   - SPC archive (https://www.spc.noaa.gov/products/outlook/archive/2023/): Day 1 issued 31 March 1630Z (the High Risk), Day 2 issued 1730Z and Day 3 issued 0730Z (the Day 3 of
     1930Z does not exist in the archive): the KMZ gives the polygons (bands, hatched significant areas), the .html page the forecaster.
   - Watches in effect at the sample time (31 March 23:30Z, 6:30 PM CDT): the list from the Iowa Environmental Mesonet (IEM, https://mesonet.agron.iastate.edu/json/spcwatch.py), each watch read from
     its SPC page (/products/watch/2023/ww0097.html) with the same parser as the data job.
   - Mesoscale discussions in effect at that time (the 4 issued last): the list of the IEM AFOS archive (SWOMCD products), each one read from its SPC page (/products/md/2023/md0413.html).
   - NWS storm-based warning polygons: IEM https://mesonet.agron.iastate.edu/geojson/sbw.py?ts=... every 5 minutes from 22:00Z on 31 March to 05:00Z on 1 April; every Tornado, Severe
     Thunderstorm, Flash Flood, Extreme Wind and Special Marine Warning whose polygon began in that window (one feature per event, its first polygon in the window, at most 250 by start
     time). The text of each product: https://mesonet.agron.iastate.edu/api/1/nwstext/<product id>. */
import fs from "node:fs/promises";
import path from "node:path";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";
import { UA, parseOutlook, parseOutlookKml, kmzToKml, parseWatch, parseMd, resolveDay, resolveEnd } from "../../pipeline/severe/build-severe.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
export const SAMPLE = Date.UTC(2023, 2, 31, 23, 30);                      // the moment of spc.json: 31 March 2023 23:30Z (6:30 PM CDT)
export const WINDOW = [Date.UTC(2023, 2, 31, 22, 0), Date.UTC(2023, 3, 1, 5, 0)];
const ARCH = "https://www.spc.noaa.gov/products/outlook/archive/2023";
const IEM = "https://mesonet.agron.iastate.edu";
const SPC = "https://www.spc.noaa.gov/products";
const MAX_ALERTS = 250;
const pad4 = (n) => String(n).padStart(4, "0");
const isoZ = (ms) => new Date(ms).toISOString().replace(/\.\d+Z$/, "Z");

/* ------------------------------------------------------------------ NWS product text -> alert fields */
const STATES = { Alabama: "AL", Alaska: "AK", Arizona: "AZ", Arkansas: "AR", California: "CA", Colorado: "CO", Connecticut: "CT", Delaware: "DE", Florida: "FL", Georgia: "GA", Hawaii: "HI", Idaho: "ID", Illinois: "IL", Indiana: "IN", Iowa: "IA", Kansas: "KS", Kentucky: "KY", Louisiana: "LA", Maine: "ME", Maryland: "MD", Massachusetts: "MA", Michigan: "MI", Minnesota: "MN", Mississippi: "MS", Missouri: "MO", Montana: "MT", Nebraska: "NE", Nevada: "NV", "New Hampshire": "NH", "New Jersey": "NJ", "New Mexico": "NM", "New York": "NY", "North Carolina": "NC", "North Dakota": "ND", Ohio: "OH", Oklahoma: "OK", Oregon: "OR", Pennsylvania: "PA", "Rhode Island": "RI", "South Carolina": "SC", "South Dakota": "SD", Tennessee: "TN", Texas: "TX", Utah: "UT", Vermont: "VT", Virginia: "VA", Washington: "WA", "West Virginia": "WV", Wisconsin: "WI", Wyoming: "WY", "District of Columbia": "DC", "Puerto Rico": "PR" };
const TZ = { EST: -300, EDT: -240, CST: -360, CDT: -300, MST: -420, MDT: -360, PST: -480, PDT: -420, AKST: -540, AKDT: -480, HST: -600, AST: -240, ADT: -180, UTC: 0, GMT: 0 };
const MONTH = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
const unwrap = (p) => p.split("\n").map((l) => l.trim()).join(" ").replace(/\s+/g, " ").trim();

/** "Lee AR-St. Francis AR-Miami-Dade FL-" -> ["Lee, AR", "St. Francis, AR", "Miami-Dade, FL"]; null when no name ends with a state code (marine zones). */
export function countyLine(line) {
  const out = []; let pending = "";
  for (const tok of line.split("-").map((s) => s.trim()).filter(Boolean)) {
    const name = pending ? pending + "-" + tok : tok;
    const m = /^(.+?)\s+([A-Z]{2})$/.exec(name);
    if (m) { out.push(`${m[1]}, ${m[2]}`); pending = ""; } else pending = name;
  }
  return out.length ? out : null;
}

/** The area bullets of a new warning, "* Tornado Warning for...\n  Eastern Lee County in eastern Arkansas..." -> ["Lee, AR"]; text it cannot read stays as it is. */
export function bulletAreas(text) {
  const m = /^\*\s*[A-Za-z ]+(?:Warning|Statement) for\.\.\.[ \t]*\n(?:[ \t]*\n)?([\s\S]*?)(?:\n[ \t]*\n|(?![\s\S]))/m.exec(text);
  if (!m) return [];
  const dir = "(?:(?:far|extreme)\\s+)?(?:north|south|east|west|northeast|northwest|southeast|southwest|central|eastern|western|northern|southern|northeastern|northwestern|southeastern|southwestern)(?:\\s+central)?";
  return unwrap(m[1]).split(/\.{3}\s*/).map((l) => l.replace(/\.+$/, "").trim()).filter(Boolean).map((l) => {
    const c = new RegExp(`^(?:(?:${dir})(?:\\s+and\\s+(?:${dir}))?\\s+)?(?:portions of\\s+)?(.+?)\\s+(County|Parish|Borough|Municipality|Census Area|City)\\b(?:\\s+in\\s+(?:the\\s+)?(?:${dir}\\s+)?(.+))?$`, "i").exec(l);
    const tail = c && c[3] ? c[3].trim().toLowerCase() : "", name = tail && Object.keys(STATES).filter((s) => tail.endsWith(s.toLowerCase())).sort((a, b) => b.length - a.length)[0];   // "in eastern Arkansas", "in Middle Tennessee"
    const st = name && STATES[name];
    return c && st ? `${c[1]}${/^city$/i.test(c[2]) ? " City" : ""}, ${st}` : l;
  });
}

/** What the NWS text of one warning product gives: office, time zone label, areas, description, instruction, VTEC and the tag lines. null fields when the text lacks them. */
export function parseNwsText(raw) {
  const text = String(raw || "").replace(/\r/g, "").replace(/^\s*\d+\s*\n/, "");   // IEM puts a byte count in front of the product text
  const lines = text.split("\n");
  const office = (/^National Weather Service\s+(.+?)\s*$/m.exec(text) || [])[1] || "";
  const tz = (/^\s*\d{1,2}:?\d{2}\s+[AP]M\s+([A-Z]{2,5})\s+[A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d{1,2}\s+\d{4}\s*$/m.exec(text) || [])[1] || "";
  const vi = lines.findIndex((l) => /^\/O\.[A-Z]{3}\.[A-Z]{4}\.[A-Z]{2}\.[A-Z]\.\d{4}\.\d{6}T\d{4}Z-\d{6}T\d{4}Z\/\s*$/.test(l));
  const vtec = vi >= 0 ? lines[vi].trim() : "";
  let areas = null;
  if (vi >= 0 && lines[vi + 1] && lines[vi + 1].trim() && !/^(BULLETIN|\d{1,2}:?\d{2}\s+[AP]M)/.test(lines[vi + 1])) {
    const buf = []; for (let j = vi + 1; j < lines.length && lines[j].trim() && !/^\d{1,2}:?\d{2}\s+[AP]M/.test(lines[j]); j++) buf.push(lines[j].trim());
    areas = countyLine(buf.join(""));
    if (!areas) {      // "Morgan-" with no state code: the state is the one of the UGC codes in front ("ILC137-312221-"), when they all name the same one
      const ugc = []; for (let j = vi - 1; j >= 0 && /^[A-Z0-9>-]+-\s*$/.test(lines[j]); j--) ugc.unshift(lines[j].trim());
      const states = new Set((ugc.join("").match(/[A-Z]{2}[CZ]\d{3}/g) || []).map((c) => c.slice(0, 2)));
      const names = buf.join("").split("-").map((s) => s.trim()).filter(Boolean);
      if (states.size === 1 && names.length && names.every((n) => /[a-z]/.test(n))) areas = names.map((n) => `${n}, ${[...states][0]}`);
    }
  }
  if (!areas) { const b = bulletAreas(text); if (b.length) areas = b; }
  if (!areas) {      // statements of marine warnings: "For the following areas...\n  Nearshore Waters from A to B...\n  Open Waters ... out to Mid\nLake..."
    const m = /For the following areas\.\.\.[ \t]*\n([\s\S]*?)(?:\n[ \t]*\n|$)/i.exec(text);
    const items = m ? unwrap(m[1]).split(/\.{3}\s*/).map((s) => s.trim()).filter(Boolean) : [];
    if (items.length) areas = items;
  }

  const head = lines.findIndex((l) => /^\s*\d{1,2}:?\d{2}\s+[AP]M\s+[A-Z]{2,5}\s+[A-Z][a-z]{2}\s+[A-Z][a-z]{2}\s+\d{1,2}\s+\d{4}\s*$/.test(l));
  const body = lines.slice(head < 0 ? 0 : head + 1).join("\n");
  const paras = body.split(/\n[ \t]*\n/).map((p) => ({ raw: p, text: unwrap(p) })).filter((p) => p.text);
  const idx = (re, from = 0) => { for (let i = from; i < paras.length; i++) if (re.test(paras[i].text)) return i; return -1; };
  let start = idx(/^\*\s*Until\b/i); start = start >= 0 ? start + 1 : idx(/^\*?\s*At\s+\d/i);
  const pre = idx(/^PRECAUTIONARY\/PREPAREDNESS ACTIONS/i), amp = idx(/^&&/), lat = idx(/^LAT\.\.\.LON/i);
  let end = [pre, amp, lat].filter((i) => i >= 0 && (start < 0 || i > start)).sort((a, b) => a - b)[0];
  if (end === undefined) end = paras.length;
  const clean = (p) => p.text.replace(/^\*\s*/, "");
  const description = start >= 0 ? paras.slice(start, end).map(clean).filter((t) => !/^\$\$$/.test(t)).join("\n\n") : "";
  let instruction = "";
  if (pre >= 0) {
    const stop = [amp, lat].filter((i) => i > pre).sort((a, b) => a - b)[0] ?? paras.length;
    instruction = paras.slice(pre, stop).map(clean).join("\n\n").replace(/^PRECAUTIONARY\/PREPAREDNESS ACTIONS\.\.\.\s*/i, "").trim();
  }
  const tags = {};
  for (const m of text.matchAll(/^([A-Z][A-Z ]+?)\.\.\.([^\n]+)$/gm)) tags[m[1].trim()] = m[2].trim();
  return { office, tz, areas, description, instruction, vtec, action: (/^\/O\.([A-Z]{3})\./.exec(vtec) || [])[1] || "", tags };
}

/* ------------------------------------------------------------------ IEM storm-based warning record -> NWS alert feature */
const EVENT = { "TO.W": "Tornado Warning", "SV.W": "Severe Thunderstorm Warning", "FF.W": "Flash Flood Warning", "EW.W": "Extreme Wind Warning", "MA.W": "Special Marine Warning" };
const SAME = { "TO.W": "TOR", "SV.W": "SVR", "FF.W": "FFW", "EW.W": "EWW", "MA.W": "SMW" };
const hhmm = (ms, off) => { const d = new Date(ms + off * 60000); let h = d.getUTCHours(); const ap = h >= 12 ? "PM" : "AM"; h = h % 12 || 12; return `${h}:${String(d.getUTCMinutes()).padStart(2, "0")}${ap}`; };
const isoOff = (ms, off) => { const d = new Date(ms + off * 60000), a = Math.abs(off); return d.toISOString().replace(/\.\d+Z$/, "") + (off === 0 ? "Z" : (off < 0 ? "-" : "+") + String(Math.floor(a / 60)).padStart(2, "0") + ":" + String(a % 60).padStart(2, "0")); };
const vtecTime = (ms) => { const d = new Date(ms); return String(d.getUTCFullYear()).slice(2) + String(d.getUTCMonth() + 1).padStart(2, "0") + String(d.getUTCDate()).padStart(2, "0") + "T" + String(d.getUTCHours()).padStart(2, "0") + String(d.getUTCMinutes()).padStart(2, "0") + "Z"; };

/** The tags of an IEM record as the NWS API parameters ({} entries only for tags the warning really carries). */
export function alertParameters(p, key, parsed) {
  const par = {}, t = parsed ? parsed.tags : {};
  const hail = Number(p.hailtag) > 0 ? Number(p.hailtag).toFixed(2) : "", wind = Number(p.windtag) > 0 ? Number(p.windtag) : 0;
  if (key === "TO.W") {
    if (p.tornadotag) par.tornadoDetection = [p.tornadotag];
    const dmg = p.is_emergency ? "CATASTROPHIC" : p.is_pds ? "CONSIDERABLE" : p.damagetag; if (dmg) par.tornadoDamageThreat = [dmg];
  }
  if (key === "SV.W") {
    if (p.tornadotag) par.tornadoDetection = [p.tornadotag];
    if (p.damagetag) par.thunderstormDamageThreat = [p.damagetag];
  }
  if (key === "FF.W") {
    if (t["FLASH FLOOD"]) par.flashFloodDetection = [t["FLASH FLOOD"]];
    const dmg = p.floodtag_damage || (t["FLASH FLOOD DAMAGE THREAT"] || ""); if (dmg) par.flashFloodDamageThreat = [dmg];
  }
  if (key === "MA.W" && p.waterspouttag) par.waterspoutDetection = [p.waterspouttag];
  if (p.windthreat) par.windThreat = [p.windthreat];
  if (p.hailthreat) par.hailThreat = [p.hailthreat];
  if (wind) par.maxWindGust = [key === "MA.W" ? `${wind} KTS` : `${wind} MPH`];
  if (hail && key !== "MA.W") par.maxHailSize = [hail];
  return par;
}

/** The real tag lines of a warning (the format of the product's own tag block), for a description when the text is missing. */
function tagLines(p, key) {
  const l = [];
  if (key === "TO.W" || key === "SV.W") {
    if (p.tornadotag) l.push(`TORNADO...${p.tornadotag}`);
    if (key === "TO.W" && (p.is_emergency || p.is_pds || p.damagetag)) l.push(`TORNADO DAMAGE THREAT...${p.is_emergency ? "CATASTROPHIC" : p.is_pds ? "CONSIDERABLE" : p.damagetag}`);
    if (key === "SV.W" && p.damagetag) l.push(`THUNDERSTORM DAMAGE THREAT...${p.damagetag}`);
    if (Number(p.windtag) > 0) l.push(`MAX WIND GUST...${p.windtag} MPH`);
    if (Number(p.hailtag) > 0) l.push(`MAX HAIL SIZE...${Number(p.hailtag).toFixed(2)} IN`);
  } else if (key === "FF.W") { if (p.floodtag_damage) l.push(`FLASH FLOOD DAMAGE THREAT...${p.floodtag_damage}`); }
  else if (key === "MA.W") { if (Number(p.windtag) > 0) l.push(`WIND...${p.windtag}KTS`); if (Number(p.hailtag) > 0) l.push(`HAIL...${Number(p.hailtag).toFixed(2)}IN`); }
  else if (key === "EW.W") { if (Number(p.windtag) > 0) l.push(`MAX WIND GUST...${p.windtag} MPH`); }
  return l.join("\n");
}

/** One NWS-API-shaped alert feature from an IEM record (feature of sbw.py), the real product text (or null) and what is known of its office (ctx.offices: wfo -> {name, tz}). */
export function buildAlert(f, text, ctx = { offices: {} }) {
  const p = f.properties, key = `${p.phenomena}.${p.significance}`, event = EVENT[key];
  const parsed = text ? parseNwsText(text) : null;
  const known = ctx.offices[p.wfo] || {};
  const tzLabel = (parsed && parsed.tz) || known.tz || "UTC", off = TZ[tzLabel] ?? 0, tzName = TZ[tzLabel] === undefined ? "UTC" : tzLabel;
  const office = (parsed && parsed.office) || known.name || p.wfo;
  const senderName = "NWS " + office;
  const [stamp, cccc, ttaaii, pil] = p.product_id.split("-");
  const sent = Date.UTC(+stamp.slice(0, 4), +stamp.slice(4, 6) - 1, +stamp.slice(6, 8), +stamp.slice(8, 10), +stamp.slice(10, 12));
  const issue = Date.parse(p.issue), expire = Date.parse(p.expire_utc || p.expire);
  const day = (ms) => { const d = new Date(ms + off * 60000); return `${MONTH[d.getUTCMonth()]} ${d.getUTCDate()}`; };
  const headline = `${event} issued ${day(issue)} at ${hhmm(issue, off)} ${tzName} until ${hhmm(expire, off)} ${tzName} by ${senderName}`;
  const vtec = (parsed && parsed.vtec) || `/O.${p.status}.${cccc}.${p.phenomena}.${p.significance}.${String(p.eventid).padStart(4, "0")}.${p.status === "NEW" ? vtecTime(issue) : "000000T0000Z"}-${vtecTime(expire)}/`;
  const params = { AWIPSidentifier: [pil], WMOidentifier: [`${ttaaii} ${cccc} ${stamp.slice(6, 8)}${stamp.slice(8, 12)}`], ...alertParameters(p, key, parsed), VTEC: [vtec] };
  const severe = p.is_emergency || p.is_pds || key === "EW.W";
  const observed = p.tornadotag === "OBSERVED" || p.is_emergency || key === "EW.W";
  const geometry = f.geometry.type === "MultiPolygon" && f.geometry.coordinates.length === 1 ? { type: "Polygon", coordinates: f.geometry.coordinates[0] } : f.geometry;
  const id = `urn:oid:iem.${p.product_id}.${p.eventid}`;
  const update = p.status !== "NEW";
  return {
    id, type: "Feature", geometry,
    properties: {
      id, areaDesc: parsed && parsed.areas ? parsed.areas.join("; ") : "", sent: isoOff(sent, off), effective: isoOff(sent, off), onset: isoOff(sent, off), expires: isoOff(expire, off), ends: isoOff(expire, off),
      status: "Actual", messageType: update ? "Update" : "Alert", category: "Met", severity: severe ? "Extreme" : "Severe", certainty: observed ? "Observed" : "Likely", urgency: "Immediate",
      event, sender: "w-nws.webmaster@noaa.gov", senderName, headline,
      description: (parsed && parsed.description) || tagLines(p, key), instruction: (parsed && parsed.instruction) || "",
      response: key === "FF.W" || key === "MA.W" ? "Avoid" : "Shelter", parameters: params, eventCode: { SAME: [SAME[key]] },
    },
  };
}

/* ------------------------------------------------------------------ downloads */
function makeGetter(cacheDir) {
  let last = 0;
  return async function get(url, { binary = false, optional = false } = {}) {
    const file = cacheDir && path.join(cacheDir, createHash("sha1").update(url).digest("hex") + ".dat");
    if (file) { try { const b = await fs.readFile(file); return binary ? b : b.toString("utf8"); } catch { /* not cached yet */ } }
    let err;
    for (let i = 0; i < 3; i++) {
      const wait = last + 200 - Date.now(); if (wait > 0) await new Promise((r) => setTimeout(r, wait));
      last = Date.now();
      try {
        const r = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(60000) });
        if (r.status === 404 && optional) return null;
        if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
        const b = Buffer.from(await r.arrayBuffer());
        if (file) { await fs.mkdir(cacheDir, { recursive: true }); await fs.writeFile(file, b); }
        return binary ? b : b.toString("utf8");
      } catch (e) { err = e; await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
    }
    if (optional) { console.log("  skipped " + err.message); return null; }
    throw err;
  };
}

async function outlooks(get) {
  const days = {};
  for (const [day, stamp] of [[1, "20230331_1630"], [2, "20230331_1730"], [3, "20230331_0730"]]) {
    const name = `day${day}otlk_${stamp}`;
    const folders = parseOutlookKml(kmzToKml(await get(`${ARCH}/${name}.kmz`, { binary: true })));
    const page = await get(`${ARCH}/${name}.html`, { optional: true });
    const by = (page && /\.\.([A-Za-z][^.\n]*?)\.\.\s+\d{2}\/\d{2}\/\d{4}/.exec(page) || [])[1] || "";
    const d = {};
    for (const prod of day === 3 ? ["cat", "prob"] : ["cat", "torn", "hail", "wind"]) {
      const main = folders[prod]; if (!main) continue;
      const sigFolder = folders["sig" + prod];
      for (const f of main.features.concat(sigFolder ? sigFolder.features : [])) f.properties.FORECASTER = by;
      // the hazard folders of the archive repeat the hatched area of the sig folder; parseOutlook takes the sig folder's, or the hazard folder's own when there is none
      const p = parseOutlook(main, sigFolder || null);
      if (p) d[prod] = p;
    }
    days[day] = d;
    console.log(`  ${name}: ${Object.entries(d).map(([k, p]) => `${k} ${p.areas.map((a) => a.label).join("/")}${p.sig.length ? " +sig" : ""}`).join(", ")}  by ${by}`);
  }
  return days;
}

async function watches(get) {
  const list = JSON.parse(await get(`${IEM}/json/spcwatch.py?ts=${isoZ(SAMPLE).replace(/[-:TZ]/g, "").slice(0, 12)}&fmt=geojson`));
  const out = [];
  for (const f of list.features.sort((a, b) => a.properties.number - b.properties.number)) {
    const p = f.properties, url = `${SPC}/watch/2023/ww${pad4(p.number)}.html`;
    const page = await get(url, { optional: true });
    let w = page && parseWatch(page, { now: SAMPLE, url });
    if (!w) {      // the page could not be read: what IEM knows (no threats)
      const ring = f.geometry.coordinates[0][0].map((c) => [c[0], c[1]]);
      w = { n: p.number, type: p.type, pds: !!p.is_pds, from: p.issue, to: p.expire, states: "", threats: "", ring, url };
      console.log(`  watch ${p.number}: page not readable, IEM data only`);
    } else if (JSON.stringify(w.ring) !== JSON.stringify(f.geometry.coordinates[0][0].map((c) => [c[0], c[1]]))) console.log(`  watch ${p.number}: polygon differs from IEM's`);
    out.push(w);
  }
  console.log("  watches: " + out.map((w) => `${w.n} ${w.type}${w.pds ? " PDS" : ""}`).join(", "));
  return out;
}

async function discussions(get) {
  const text = await get(`${IEM}/cgi-bin/afos/retrieve.py?pil=SWOMCD&sdate=2023-03-31T18:00:00Z&edate=2023-04-01T02:00:00Z&fmt=text&limit=100`);
  const seen = new Set(), out = [];
  for (const m of text.matchAll(/Mesoscale Discussion\s+(\d+)[\s\S]*?Valid\s+(\d{6})Z\s*-\s*(\d{6})Z/gi)) {
    const n = parseInt(m[1], 10); if (seen.has(n)) continue; seen.add(n);
    const from = resolveDay(m[2], SAMPLE), to = resolveEnd(m[3], from);
    if (from <= SAMPLE && SAMPLE < to) {
      const url = `${SPC}/md/2023/md${pad4(n)}.html`, page = await get(url, { optional: true });
      const md = page && parseMd(page, { now: SAMPLE, url });
      if (md) out.push(md); else console.log(`  MD ${n}: page not readable, left out`);
    }
  }
  out.sort((a, b) => a.from.localeCompare(b.from) || a.n - b.n); out.splice(0, Math.max(0, out.length - 4)); out.sort((a, b) => a.n - b.n);   // the 4 newest of those in effect
  console.log("  MDs: " + out.map((m) => `${m.n} (${m.from.slice(11, 16)}-${m.to.slice(11, 16)}Z, watch ${m.watch ?? "-"})`).join(", "));
  return out;
}

async function warnings(get) {
  const events = new Map();
  for (let t = WINDOW[0]; t <= WINDOW[1]; t += 5 * 60000) {
    const j = JSON.parse(await get(`${IEM}/geojson/sbw.py?ts=${isoZ(t)}`));
    for (const f of j.features) {
      const p = f.properties, key = `${p.phenomena}.${p.significance}`;
      if (!EVENT[key] || !["NEW", "CON", "EXT", "EXA", "EXB", "COR"].includes(p.status)) continue;
      const b = Date.parse(p.polygon_begin);
      if (b < WINDOW[0] || b > WINDOW[1] || !f.geometry || !/Polygon/.test(f.geometry.type)) continue;
      const ek = `${p.wfo}.${key}.${p.eventid}`, old = events.get(ek);
      if (!old || b < Date.parse(old.properties.polygon_begin)) events.set(ek, f);
    }
  }
  const sorted = [...events.values()].sort((a, b) => Date.parse(a.properties.polygon_begin) - Date.parse(b.properties.polygon_begin) || String(a.id).localeCompare(String(b.id)));
  console.log(`  ${events.size} warning events with a polygon that began in the window; keeping up to ${MAX_ALERTS}`);
  // the product text of each record: a cancellation or an expiration is no warning in force, so it is not kept (the next record takes its place)
  const recs = [], ctx = { offices: {} }, texts = new Map();
  for (const f of sorted) {
    if (recs.length >= MAX_ALERTS) break;
    const t = await get(`${IEM}/api/1/nwstext/${f.properties.product_id}`, { optional: true });
    const text = t && t.trim().length > 40 ? t : null, q = text ? parseNwsText(text) : null;
    if (q && ["CAN", "UPG", "EXP"].includes(q.action)) continue;
    recs.push(f); texts.set(f, text);
    if (q && (q.office || q.tz)) { const o = ctx.offices[f.properties.wfo] || {}; ctx.offices[f.properties.wfo] = { name: q.office || o.name, tz: q.tz || o.tz }; }
  }
  const features = recs.map((f) => buildAlert(f, texts.get(f), ctx));
  const withText = recs.filter((f) => texts.get(f)).length;
  const kinds = {}; for (const a of features) kinds[a.properties.event] = (kinds[a.properties.event] || 0) + 1;
  console.log(`  ${features.length} alerts (${withText} with the real product text): ` + JSON.stringify(kinds));
  return features;
}

/* ------------------------------------------------------------------ main */
async function main() {
  const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1] && !all[i + 1].startsWith("--") ? all[i + 1] : "1"] : null)).filter(Boolean));
  const get = makeGetter(args.cache ? path.resolve(args.cache) : "");
  const outDir = path.join(here, "outbreak-2023-03-31");
  await fs.mkdir(outDir, { recursive: true });
  console.log("outlooks"); const days = await outlooks(get);
  console.log("watches"); const w = await watches(get);
  console.log("mesoscale discussions"); const mds = await discussions(get);
  const spc = JSON.stringify({ v: 1, t: SAMPLE / 1000, days, watches: w, mds });
  await fs.writeFile(path.join(outDir, "spc.json"), spc);
  console.log(`spc.json ${(spc.length / 1024).toFixed(1)} KB`);
  console.log("warnings"); const features = await warnings(get);
  const alerts = JSON.stringify({ type: "FeatureCollection", features, title: "current watches, warnings, and advisories for the United States", updated: isoZ(SAMPLE) });
  await fs.writeFile(path.join(outDir, "nws-alerts.json"), alerts);
  console.log(`nws-alerts.json ${(alerts.length / 1024).toFixed(1)} KB`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e); process.exit(1); });
