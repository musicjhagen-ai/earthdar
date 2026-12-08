#!/usr/bin/env node
/* Builds public/data/static/tides-world.json: harmonic tide constants of tide gauges around the world, from TICON-4.
   Run now and then (the dataset changes about once a year):   node pipeline/tides/build-tides.mjs [--out file] [--cache file.csv] [--include-meds] [--keep-us-all]

   TICON-4 (Hart-Davis, Dettmering and Seitz, DGFI-TUM): "TIdal CONstants based on GESLA-4 sea-level records", 50 constituents for 4,838 gauges.
   Download:  https://www.seanoe.org/data/00980/109129/data/122848.csv   (DOI 10.17882/109129, user manual .../data/122852.pdf)
   Licence of the dataset (SEANOE record): CC BY 4.0, https://creativecommons.org/licenses/by/4.0/ : "Share: copy and redistribute the material in any medium or format for any purpose, even commercially.
   Adapt: remix, transform, and build upon the material for any purpose, even commercially."
   Per record: the column gesla_source names the provider the gauge record came from in GESLA-4. The GESLA licence page (https://gesla787883612.wordpress.com/license/)
   lists each provider's use: "Research and consultancy" for almost all, "Research (for consultancy contact data owners directly)" for CMEMS, UZ and CV.
   So records of CMEMS, UZ and CV are dropped. MEDS (the Marine Environmental Data Section of Fisheries and Oceans Canada, the source of all Canadian gauges but 18) is dropped too:
   its terms are the CHS licence, which this site already treats as non-commercial (ca-tides, ads off). --include-meds keeps them (for a decision by the owner).
   Also dropped: river and lake gauges, the water-management networks (USGS, CRMS, CDWR, SFWMD, NWFWMD, HCT, CM, NCDEM), records GESLA flags with possible quality control issues, and gauges closer than 4 km to a longer record of the same set.
   Output: { v, updated, name, doi, url, license, credit, cons:[names], src:[[abbrev, provider, use]], cc:[ISO 3166 alpha-2], tz:[IANA], s:[[lon, lat, name, id, ccIdx, srcIdx, flat, tzIdx, years]] }
   flat = [constituentIdx, amplitude in mm, phase lag in degrees (Greenwich, UTC), ...]; heights are relative to the mean level (no Z0 in TICON-4). */
import fs from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.resolve(here, "..", "..");
const arg = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : null; };
const OUT = path.resolve(arg("--out") || path.join(root, "public", "data", "static", "tides-world.json"));
const CACHE = path.resolve(arg("--cache") || path.join(os.tmpdir(), "ticon4.csv"));
const URL_CSV = "https://www.seanoe.org/data/00980/109129/data/122848.csv";
const INCLUDE_MEDS = process.argv.includes("--include-meds");

// the constituents tide-predict.js knows (TICON names)
const USE = ["M2", "S2", "N2", "K2", "K1", "O1", "P1", "Q1", "M4", "MS4", "M6", "MF", "MM", "SSA", "SA", "2N2", "MU2", "NU2", "L2", "T2",
  "S1", "J1", "OO1", "2Q1", "RHO1", "SGM", "LAMBDA2", "R2", "MSF", "2SM2", "MN4", "N4", "S4", "M8", "M3", "2MS6"];
const NAME = { SGM: "SIGMA1" };   // the predictor's name
const MIN_MM = 2, CORE = new Set(["M2", "S2", "N2", "K2", "K1", "O1", "P1", "Q1"]);   // smaller amplitudes are dropped, except for the eight main constituents
const SRC = {
  NOAA: "NOAA", USGS: "United States Geological Survey", CRMS: "Louisiana Coastwide Reference Monitoring System", UHSLC_RQ: "University of Hawaii Sea Level Center (research quality)", UHSLC_FD: "University of Hawaii Sea Level Center (fast delivery)",
  MEDS: "Fisheries and Oceans Canada (MEDS)", WSV: "Wasserstrassen- und Schifffahrtsverwaltung des Bundes", CDWR: "California Department of Water Resources", BOM: "Bureau of Meteorology (Australia)",
  RWS_HIST: "Rijkswaterstaat (historic)", RWS: "Rijkswaterstaat", REFMAR: "REFMAR (France)", JODC_JMA: "Japan Meteorological Agency (JODC)", SMHI: "SMHI (Sweden)", JODC_PAHB: "Ports and Harbours Bureau (JODC)",
  UNAM: "UNAM (Mexico)", UNAM_HIST: "UNAM (Mexico, historic)", SFWMD: "South Florida Water Management District", BODC: "British Oceanographic Data Centre", ISPRA: "ISPRA (Italy)", JODC_JCG: "Japan Coast Guard (JODC)",
  NCDEM: "North Carolina Dept. of Emergency Management", JODC_GIAJ: "Geospatial Information Authority of Japan (JODC)", MI_C: "Marine Institute (Ireland)", MI_R: "Marine Institute (Ireland)", NHS: "Norwegian Hydrographic Service",
  TTW: "Toitu Te Whenua (New Zealand)", HCT: "Harris County, Texas", CCO: "Channel Coastal Observatory", FMI: "Finnish Meteorological Institute", IEO: "Instituto Espanol de Oceanografia", CM: "California miscellaneous",
  NWFWMD: "Northwest Florida Water Management District", NOC: "National Oceanography Centre", BfG: "Bundesanstalt fur Gewasserkunde", DMI: "Danish Meteorological Institute", ESEAS: "European Sea-Level Service",
  GLOSS: "Global Sea Level Observing System", ICG: "Icelandic Coast Guard", DA_SAT: "Data Archaeology", DA_IDH: "Data Archaeology", DA_MM: "Data Archaeology",
};
const RESEARCH_ONLY = new Set(["CMEMS", "UZ", "CV"]);
// water-management networks (river, marsh and bridge gauges that GESLA files as coastal): not tide stations people look up
const NOT_TIDE = new Set(["USGS", "CRMS", "CDWR", "SFWMD", "NWFWMD", "HCT", "CM", "NCDEM"]);
const ISO3 = { AFG: "AF", ALB: "AL", DZA: "DZ", ASM: "AS", AGO: "AO", AIA: "AI", ATA: "AQ", ATG: "AG", ARG: "AR", ARM: "AM", ABW: "AW", AUS: "AU", AUT: "AT", AZE: "AZ", BHS: "BS", BHR: "BH", BGD: "BD", BRB: "BB", BLR: "BY", BEL: "BE", BLZ: "BZ", BEN: "BJ", BMU: "BM", BTN: "BT", BOL: "BO", BIH: "BA", BWA: "BW", BRA: "BR", IOT: "IO", BRN: "BN", BGR: "BG", KHM: "KH", CMR: "CM", CAN: "CA", CPV: "CV", CYM: "KY", CHL: "CL", CHN: "CN", CXR: "CX", CCK: "CC", COL: "CO", COM: "KM", COG: "CG", COD: "CD", COK: "CK", CRI: "CR", CIV: "CI", HRV: "HR", CUB: "CU", CUW: "CW", CYP: "CY", CZE: "CZ", DNK: "DK", DJI: "DJ", DMA: "DM", DOM: "DO", ECU: "EC", EGY: "EG", SLV: "SV", GNQ: "GQ", ERI: "ER", EST: "EE", FLK: "FK", FRO: "FO", FJI: "FJ", FIN: "FI", FRA: "FR", GUF: "GF", PYF: "PF", ATF: "TF", GAB: "GA", GMB: "GM", GEO: "GE", DEU: "DE", GHA: "GH", GIB: "GI", GRC: "GR", GRL: "GL", GRD: "GD", GLP: "GP", GUM: "GU", GTM: "GT", GIN: "GN", GNB: "GW", GUY: "GY", HTI: "HT", HND: "HN", HKG: "HK", HUN: "HU", ISL: "IS", IND: "IN", IDN: "ID", IRN: "IR", IRQ: "IQ", IRL: "IE", IMN: "IM", ISR: "IL", ITA: "IT", JAM: "JM", JPN: "JP", JEY: "JE", JOR: "JO", KAZ: "KZ", KEN: "KE", KIR: "KI", PRK: "KP", KOR: "KR", KWT: "KW", LVA: "LV", LBN: "LB", LBR: "LR", LBY: "LY", LTU: "LT", MAC: "MO", MDG: "MG", MWI: "MW", MYS: "MY", MDV: "MV", MLT: "MT", MHL: "MH", MTQ: "MQ", MRT: "MR", MUS: "MU", MYT: "YT", MEX: "MX", FSM: "FM", MDA: "MD", MCO: "MC", MNG: "MN", MNE: "ME", MSR: "MS", MAR: "MA", MOZ: "MZ", MMR: "MM", NAM: "NA", NRU: "NR", NLD: "NL", NCL: "NC", NZL: "NZ", NIC: "NI", NGA: "NG", NIU: "NU", NFK: "NF", MNP: "MP", NOR: "NO", OMN: "OM", PAK: "PK", PLW: "PW", PSE: "PS", PAN: "PA", PNG: "PG", PRY: "PY", PER: "PE", PHL: "PH", PCN: "PN", POL: "PL", PRT: "PT", PRI: "PR", QAT: "QA", REU: "RE", ROU: "RO", RUS: "RU", RWA: "RW", SHN: "SH", KNA: "KN", LCA: "LC", SPM: "PM", VCT: "VC", WSM: "WS", STP: "ST", SAU: "SA", SEN: "SN", SRB: "RS", SYC: "SC", SLE: "SL", SGP: "SG", SXM: "SX", SVK: "SK", SVN: "SI", SLB: "SB", SOM: "SO", ZAF: "ZA", SGS: "GS", ESP: "ES", LKA: "LK", SDN: "SD", SUR: "SR", SJM: "SJ", SWE: "SE", CHE: "CH", SYR: "SY", TWN: "TW", TZA: "TZ", THA: "TH", TLS: "TL", TGO: "TG", TKL: "TK", TON: "TO", TTO: "TT", TUN: "TN", TUR: "TR", TKM: "TM", TCA: "TC", TUV: "TV", UGA: "UG", UKR: "UA", ARE: "AE", GBR: "GB", USA: "US", UMI: "UM", URY: "UY", VUT: "VU", VEN: "VE", VNM: "VN", VGB: "VG", VIR: "VI", WLF: "WF", ESH: "EH", YEM: "YE", ZMB: "ZM", ZWE: "ZW", ALA: "AX", BLM: "BL", MAF: "MF", BES: "BQ", GGY: "GG", SSD: "SS", XKX: "XK" };

/* ---------- download (cached outside the repo) ---------- */
async function csvText() {
  try { const b = await fs.readFile(CACHE); if (b.length > 1e6) return b.toString("latin1"); } catch (e) { /* download */ }
  console.log("downloading " + URL_CSV);
  const r = await fetch(URL_CSV, { headers: { "user-agent": "Earthdar/1.0 (+https://earthdar.com)" } });
  if (!r.ok) throw new Error("TICON-4 download failed: " + r.status);
  const b = Buffer.from(await r.arrayBuffer());
  await fs.writeFile(CACHE, b);
  return b.toString("latin1");
}
function parseLine(l) {
  if (l.indexOf('"') < 0) return l.split(",");
  const o = []; let cur = "", q = false;
  for (let i = 0; i < l.length; i++) { const c = l[i]; if (c === '"') { if (q && l[i + 1] === '"') { cur += '"'; i++; } else q = !q; } else if (c === "," && !q) { o.push(cur); cur = ""; } else cur += c; }
  o.push(cur); return o;
}
const pretty = (n, cc) => {   // "alert_bay_bc-8280-can-meds" -> "Alert Bay BC"
  let b = n.replace(new RegExp("-[^-]+-" + cc.toLowerCase() + "-[a-z0-9_]+$"), "").replace(/[-_]+/g, " ").trim();
  b = b.replace(/\b([a-z])([a-z']*)/g, (m, a, r) => a.toUpperCase() + r);
  return b.replace(/\bBc\b/g, "BC").replace(/\bNs\b/g, "NS").replace(/\bNb\b/g, "NB").replace(/\bNl\b/g, "NL").replace(/\bPei\b/g, "PEI").replace(/\bUsa\b/g, "USA").replace(/\bUk\b/g, "UK");
};

/* ---------- time zones: the IANA zone of the nearest known place of the same country (tide-stations.json for the US and Canada, src/cities.js elsewhere);
   else the polygon of public/data/static/timezones.json that holds the gauge (or the nearest, when its standard time fits the longitude); else a fixed UTC offset ---------- */
const { CITIES } = await import(new URL("../../src/cities.js", import.meta.url).href);
const tideSt = JSON.parse(await fs.readFile(path.join(root, "public", "data", "static", "tide-stations.json"), "utf8"));
const places = CITIES.map((c) => ({ lon: c.lon, lat: c.lat, tz: c.tz, cc: c.cc })).concat(tideSt.s.map((r) => ({ lon: r[0], lat: r[1], tz: tideSt.tz[r[5]], cc: /^C$/.test(r[4]) ? "CA" : "US" })));
const zones = JSON.parse(await fs.readFile(path.join(root, "public", "data", "static", "timezones.json"), "utf8")).features.map((f) => {
  const polys = f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates, bb = [180, 90, -180, -90];
  for (const p of polys) for (const [x, y] of p[0]) { bb[0] = Math.min(bb[0], x); bb[1] = Math.min(bb[1], y); bb[2] = Math.max(bb[2], x); bb[3] = Math.max(bb[3], y); }
  return { tz: f.properties.tzid, polys, bb };
});
const inRing = (x, y, r) => { let c = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) if ((r[i][1] > y) !== (r[j][1] > y) && x < (r[j][0] - r[i][0]) * (y - r[i][1]) / (r[j][1] - r[i][1]) + r[i][0]) c = !c; return c; };
const stdOffsetH = (tz) => { const o = (m) => { const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" }).formatToParts(Date.UTC(2026, m, 1)).map((x) => [x.type, +x.value])); return (Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute) - Date.UTC(2026, m, 1)) / 3600000; }; return Math.min(o(0), o(6)); };
const km = (lon, lat, p) => Math.hypot((p.lon - lon) * Math.cos(lat * Math.PI / 180), p.lat - lat) * 111.2;
const fixed = (lon) => { const h = Math.round(lon / 15); return "Etc/GMT" + (h > 0 ? "-" : "+") + Math.abs(h); };
function zoneOf(lon, lat, cc2) {
  let best = null, bd = 1e9;
  for (const p of places) if (p.cc === cc2) { const d = km(lon, lat, p); if (d < bd) { bd = d; best = p; } }
  if (best && bd < (cc2 === "US" || cc2 === "CA" ? 250 : 400)) return best.tz;
  for (const z of zones) if (lon >= z.bb[0] && lon <= z.bb[2] && lat >= z.bb[1] && lat <= z.bb[3]) for (const p of z.polys) if (inRing(lon, lat, p[0]) && !p.slice(1).some((h) => inRing(lon, lat, h)) && Math.abs(stdOffsetH(z.tz) - lon / 15) <= 2) return z.tz;
  if (best && bd < 1500 && Math.abs(stdOffsetH(best.tz) - lon / 15) <= 2) return best.tz;
  return fixed(lon);
}

/* ---------- read, filter, write ---------- */
const lines = (await csvText()).split(/\r?\n/);
const head = parseLine(lines[0]), col = Object.fromEntries(head.map((h, i) => [h, i]));
const gauges = new Map();
for (let i = 1; i < lines.length; i++) {
  if (!lines[i]) continue;
  const f = parseLine(lines[i]), key = f[col.lat] + "|" + f[col.lon] + "|" + f[col.tide_gauge_name] + "|" + f[col.gesla_source];
  let g = gauges.get(key);
  if (!g) gauges.set(key, g = { lat: +f[col.lat], lon: +f[col.lon], id: f[col.tide_gauge_name], src: f[col.gesla_source].replace(/^gesla\d*\./, ""), cc: f[col.country], type: f[col.type], q: f[col.record_quality], years: +f[col.years_of_obs], c: {} });
  g.c[f[col.con]] = [+f[col.amp], +f[col.pha]];
}
const stat = { all: gauges.size, river: 0, lake: 0, research: 0, network: 0, meds: 0, quality: 0, nomain: 0, dup: 0 };
let keep = [];
for (const g of gauges.values()) {
  if (g.type !== "Coastal") { stat[g.type === "Lake" ? "lake" : "river"]++; continue; }
  if (RESEARCH_ONLY.has(g.src)) { stat.research++; continue; }
  if (NOT_TIDE.has(g.src)) { stat.network++; continue; }
  if (g.src === "MEDS" && !INCLUDE_MEDS) { stat.meds++; continue; }
  if (/quality control/i.test(g.q)) { stat.quality++; continue; }
  const m2 = g.c.M2, k1 = g.c.K1;
  if (!m2 || !k1 || !(m2[0] > 0 || k1[0] > 0)) { stat.nomain++; continue; }
  keep.push(g);
}
// two records of one place: the longer one stays (4 km)
keep.sort((a, b) => b.years - a.years);
const cells = new Map(), out = [];
for (const g of keep) {
  const gx = Math.round(g.lon * 111 * Math.cos(g.lat * Math.PI / 180) / 4), gy = Math.round(g.lat * 111 / 4);
  let dup = false;
  for (let dx = -1; dx <= 1 && !dup; dx++) for (let dy = -1; dy <= 1 && !dup; dy++) for (const o of cells.get(gx + dx + "|" + (gy + dy)) || []) if (Math.hypot((o.lon - g.lon) * Math.cos(g.lat * Math.PI / 180), o.lat - g.lat) * 111 < 4) { dup = true; break; }
  if (dup) { stat.dup++; continue; }
  const k = gx + "|" + gy; (cells.get(k) || cells.set(k, []).get(k)).push(g); out.push(g);
}
const cons = USE.map((n) => NAME[n] || n), srcs = [], ccs = [], tzs = [], idx = (a, v) => { let i = a.indexOf(v); if (i < 0) i = a.push(v) - 1; return i; };
const unmapped = new Set();
const rows = out.sort((a, b) => a.lon - b.lon).map((g) => {
  const flat = [];
  USE.forEach((n, ci) => { const c = g.c[n]; if (!c) return; const mm = Math.round(c[0] * 10); if (mm < MIN_MM && !CORE.has(n)) return; if (mm <= 0) return; flat.push(ci, mm, Math.round(((c[1] % 360) + 360) % 360 * 10) / 10); });
  const iso2 = ISO3[g.cc] || (unmapped.add(g.cc), g.cc);
  return [+g.lon.toFixed(4), +g.lat.toFixed(4), pretty(g.id, g.cc), g.id, idx(ccs, iso2), idx(srcs, g.src), flat, idx(tzs, zoneOf(g.lon, g.lat, iso2)), Math.round(g.years)];
});
const json = JSON.stringify({
  v: 1, updated: new Date().toISOString().slice(0, 10), name: "TICON-4", doi: "10.17882/109129", url: "https://www.seanoe.org/data/00980/109129/",
  license: "CC BY 4.0", credit: "Hart-Davis, M., Dettmering, D., Seitz, F. (2025): TICON-4: TIdal CONstants based on GESLA-4 sea-level records. SEANOE. doi:10.17882/109129. CC BY 4.0; gauge records via GESLA-4 (Haigh et al.).",
  cons, src: srcs.map((s) => [s, SRC[s] || s, "Research and consultancy"]), cc: ccs, tz: tzs, s: rows,
});
await fs.mkdir(path.dirname(OUT), { recursive: true });
await fs.writeFile(OUT, json);
const per = {}; for (const r of rows) per[ccs[r[4]]] = (per[ccs[r[4]]] || 0) + 1;
console.log("gauges in TICON-4: " + stat.all + "; dropped: " + JSON.stringify(stat));
console.log(rows.length + " stations, " + (json.length / 1024 / 1024).toFixed(2) + " MB -> " + OUT + (INCLUDE_MEDS ? " (with MEDS)" : ""));
console.log("per country: " + Object.entries(per).sort((a, b) => b[1] - a[1]).map(([k, v]) => k + " " + v).join(", "));
if (unmapped.size) console.log("no ISO 3166 alpha-2 for: " + [...unmapped].join(", "));
