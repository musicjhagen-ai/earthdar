#!/usr/bin/env node
/* Builds public/data/static/tide-stations.json: the tide stations of NOAA CO-OPS (US, public domain) and of the Canadian Hydrographic Service (IWLS).
   Run it now and then (stations change a few times a year):  node pipeline/waves/build-tide-stations.mjs
   Format: { v:1, updated, tz:[IANA zone names], s:[[lon, lat, "Name, ST", "id", "N" (NOAA) | "C" (CHS), tzIndex]] }
   Only stations with tide predictions: CO-OPS "tidepredictions" (reference and subordinate, 3,500) and CHS stations with the high/low prediction series wlp-hilo that are not discontinued (about 700).
   The browser fetches the predictions of the clicked station itself (both APIs answer cross-origin requests). */
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.resolve(process.argv[2] || path.join(here, "..", "..", "public", "data", "static", "tide-stations.json"));
const UA = "Earthdar/1.0 (+https://earthdar.com)";
async function get(url) { for (let i = 0; i < 4; i++) { try { const r = await fetch(url, { headers: { "user-agent": UA } }); if (r.ok) return r.json(); } catch (e) { /* retry */ } await new Promise((r) => setTimeout(r, 1500 * (i + 1))); } throw new Error("failed: " + url); }

const tzs = [], tzIdx = (z) => { let i = tzs.indexOf(z); if (i < 0) i = tzs.push(z) - 1; return i; };
const gmt = (h) => "Etc/GMT" + (h > 0 ? "-" : "+") + Math.abs(h);   // POSIX sign: Etc/GMT-10 is UTC+10
function coopsZone(s) {
  const h = s.timezonecorr;
  if (h === -5) return "America/New_York"; if (h === -6) return "America/Chicago"; if (h === -7) return "America/Denver"; if (h === -8) return "America/Los_Angeles";
  if (h === -9) return "America/Anchorage";
  if (h === -10) return s.state === "HI" ? "Pacific/Honolulu" : "America/Adak";
  if (h === -4) return /^(PR|VI)$/.test(s.state) ? "America/Puerto_Rico" : "America/Halifax";
  if (h === -11) return "Pacific/Pago_Pago"; if (h === 10) return "Pacific/Guam"; if (h === 12) return "Pacific/Majuro"; if (h === 9) return "Pacific/Palau";
  return gmt(h);
}
function chsZone(s) {
  const p = s.provinceCode, lon = s.longitude, lat = s.latitude;
  if (p === "BC") return "America/Vancouver"; if (p === "YT") return "America/Whitehorse"; if (p === "NT") return "America/Edmonton";
  if (p === "NS" || p === "PE" || p === "NB") return "America/Halifax";
  if (p === "NL") return lon < -57 && lat > 51.4 ? "America/Goose_Bay" : "America/St_Johns";
  if (p === "MB") return "America/Winnipeg"; if (p === "SK") return "America/Regina"; if (p === "AB") return "America/Edmonton";
  if (p === "ON") return lon < -90 ? "America/Winnipeg" : "America/Toronto";
  if (p === "QC") return lon > -63 ? "America/Halifax" : "America/Toronto";
  if (p === "NU") return lon < -102 ? "America/Edmonton" : lon < -85 ? "America/Winnipeg" : "America/Iqaluit";
  if (p === "GRL_DEN") return "America/Nuuk";
  return gmt(Math.round(lon / 15));
}

const rows = [];
const co = await get("https://api.tidesandcurrents.noaa.gov/mdapi/prod/webapi/stations.json?type=tidepredictions");
for (const s of co.stations) rows.push([+s.lng.toFixed(4), +s.lat.toFixed(4), s.name + (s.state ? ", " + s.state : ""), s.id, "N", tzIdx(coopsZone(s))]);
const chs = await get("https://api-iwls.dfo-mpo.gc.ca/api/v1/stations");
let nChs = 0;
for (const s of chs) {
  if (s.type === "DISCONTINUED" || !(s.timeSeries || []).some((t) => t.code === "wlp-hilo") || s.provinceCode === "USA") continue;
  rows.push([+s.longitude.toFixed(4), +s.latitude.toFixed(4), s.officialName + (s.provinceCode && s.provinceCode !== "GRL_DEN" ? ", " + s.provinceCode : ""), s.id, "C", tzIdx(chsZone(s))]); nChs++;
}
await fs.mkdir(path.dirname(OUT), { recursive: true });
const json = JSON.stringify({ v: 1, updated: new Date().toISOString().slice(0, 10), tz: tzs, s: rows });
await fs.writeFile(OUT, json);
console.log(`${rows.length - nChs} NOAA + ${nChs} CHS stations, ${(json.length / 1024).toFixed(0)} KB -> ${OUT}`);
