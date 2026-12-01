// Builds the traffic camera registry: one compact JSON file with every public road-agency camera whose terms allow showing its picture.
//   node pipeline/cams/build-cams.mjs                         write cams-out/cams.json
//   node pipeline/cams/build-cams.mjs --out public/data/cams  (dev: the dev server serves /data/cams/cams.json from there)
//   node pipeline/cams/build-cams.mjs --upload                also put it in R2 (earthdar-gfs, key cams/cams.json; needs CLOUDFLARE_API_TOKEN)
// Runs daily in .github/workflows/cams.yml (about 1 minute). Cameras move rarely; the pictures themselves are NEVER copied or re-hosted: the
// browser loads each picture straight from the agency (hotlink) and shows the agency credit.
//
// File format (the layer public/js/layers/transport.js reads it):
//   { v: 1, t: "2026-12-01T05:10:00Z", src: [ { id, name, credit, lic, url, base, every, cors, live? } ],
//     cams: [ [lon, lat, srcIndex, name, rel | [rel, ...] ] ] }        picture URL = src.base + rel
//
// TERMS (read 2026-12-01; a source is listed only if nothing found forbids showing/hotlinking the picture):
//  Caltrans CWWP2   cwwp2.dot.ca.gov/documentation/cctv/cctv.htm: "There is no charge for the use of this data." plus a link to the Caltrans
//                   Conditions of Use (dot.ca.gov/conditions-of-use: general site terms, no commercial grant read) -> ads "?"
//  Digitraffic FI   digitraffic.fi/en/terms-of-service: "licensed under the Creative Commons 4.0 By license ... even commercially, as long as you
//                   credit the source" -> ads OK. Credit: "Source: Fintraffic / digitraffic.fi, CC BY 4.0"
//  TfL JamCam       TfL Open Data (api.tfl.gov.uk): use "in their own software and services" and "adhere to the transport data terms and conditions"
//                   (terms page itself answered 403 today; the earlier research note says free, commercial OK, "Powered by TfL Open Data") -> ads "?"
//  NZTA             nzta.govt.nz Traffic and Travel API: open data, no account, "terms of use" apply; no licence for the pictures found -> ads "?"
//  Hong Kong TD     data.gov.hk/en/terms-and-conditions: "for both commercial and non-commercial purposes on a free-of-charge basis", "identify
//                   clearly the source of the Data" -> ads OK
//  Singapore LTA    data.gov.sg/open-data-licence: use "whether commercially or non-commercially", with a notice naming the source and linking the
//                   licence -> ads OK. (The picture URL changes every minute, so the browser asks api.data.gov.sg for it when you open a camera.)
//  DriveBC          DataBC catalogue "BC HighwayCams": Open Government Licence - British Columbia, "Contains information licensed under the Open
//                   Government Licence - British Columbia." A legacy DriveBC page says pictures "may not be rebroadcast or republished without
//                   express authorization"; we only link to the agency's own picture, never copy it -> ads "?"
//  Austin, Calgary  city open data portals (Socrata): licence text not re-read -> ads "?"
// Not used: Washington/Oregon/NY/Ontario/Alberta/Utah ... (key or no coordinates; see report), Windy (paid), FAA WeatherCams (key).

import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true); };
const OUT = path.resolve(arg("out", "cams-out"));
const UPLOAD = process.argv.includes("--upload");
const UA = "earthdar.com camera registry (contact via earthdar.com)";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const t0 = Date.now();

async function get(url, { text = false, utf16 = false, headers = {} } = {}) {
  let err;
  for (let i = 0; i < 3; i++) {
    try {
      const r = await fetch(url, { headers: { "user-agent": UA, "Digitraffic-User": "earthdar", accept: "*/*", ...headers }, signal: AbortSignal.timeout(40000) });
      if (!r.ok) throw new Error("HTTP " + r.status);
      if (utf16) return new TextDecoder("utf-16le").decode(await r.arrayBuffer()).replace(/^\uFEFF/, "");
      return text ? await r.text() : await r.json();
    } catch (e) { err = e; await sleep(1500 * (i + 1)); }
  }
  throw new Error(url + ": " + (err && err.message));
}
const ok = (lon, lat) => isFinite(lon) && isFinite(lat) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 && !(lon === 0 && lat === 0);
const r5 = (x) => Math.round(Number(x) * 1e5) / 1e5;
const clean = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim();
const title = (s) => clean(s).toLowerCase().replace(/\b[a-z]/g, (c) => c.toUpperCase());
const xml = (s, tag) => { const m = new RegExp("<" + tag + ">([\\s\\S]*?)</" + tag + ">").exec(s); return m ? m[1].replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&apos;/g, "'") : ""; };
const rel = (u, base) => (u && u.startsWith(base) ? u.slice(base.length) : null);

/* ---------- one adapter per agency: returns [[lon, lat, name, rel | [rel...]]] ---------- */
const SOURCES = [
  { id: "caltrans", name: "Caltrans", credit: "Caltrans, California Department of Transportation", lic: "Free to use", url: "https://cwwp2.dot.ca.gov/", base: "https://cwwp2.dot.ca.gov/data/", every: 120, cors: true, min: 1500,
    async load() {
      const out = [];
      const files = await Promise.all(Array.from({ length: 12 }, (_, i) => i + 1).map((d) => get("https://cwwp2.dot.ca.gov/data/d" + d + "/cctv/cctvStatusD" + String(d).padStart(2, "0") + ".json").catch((e) => { console.log("  caltrans D" + d + " failed: " + e.message); return null; })));
      for (const f of files) for (const row of (f && f.data) || []) {
        const c = row.cctv, L = c && c.location, img = c && c.imageData && c.imageData.static && c.imageData.static.currentImageURL;
        if (!c || c.inService !== "true" || !img || !L) continue;
        const lon = +L.longitude, lat = +L.latitude, r = rel(img, this.base); if (!ok(lon, lat) || !r) continue;
        out.push([lon, lat, clean(L.locationName) || clean(L.route + " " + L.direction), r]);
      }
      return out;
    } },
  { id: "digitraffic", name: "Digitraffic", credit: "Fintraffic / digitraffic.fi", lic: "CC BY 4.0", url: "https://www.digitraffic.fi/en/road-traffic/", base: "https://weathercam.digitraffic.fi/", every: 600, cors: true, min: 500,
    async load() {
      const d = await get("https://tie.digitraffic.fi/api/weathercam/v1/stations");
      return d.features.filter((f) => f.geometry && f.properties.presets && f.properties.presets.some((p) => p.inCollection)).map((f) => {
        const rels = f.properties.presets.filter((p) => p.inCollection).map((p) => p.id + ".jpg");
        return [f.geometry.coordinates[0], f.geometry.coordinates[1], clean(f.properties.name).replace(/^[a-z]{1,3}(\d+)_/i, "Road $1 ").replace(/_/g, " "), rels.length === 1 ? rels[0] : rels];
      });
    } },
  { id: "tfl", name: "TfL JamCam", credit: "Powered by TfL Open Data", lic: "TfL Open Data", url: "https://api.tfl.gov.uk/", base: "https://s3-eu-west-1.amazonaws.com/jamcams.tfl.gov.uk/", every: 300, cors: false, min: 500,
    async load() {
      const d = await get("https://api.tfl.gov.uk/Place/Type/JamCam"), out = [];
      for (const p of d) {
        const prop = (k) => ((p.additionalProperties || []).find((x) => x.key === k) || {}).value;
        const r = rel(prop("imageUrl"), this.base);
        if (prop("available") !== "true" || !r) continue;
        out.push([p.lon, p.lat, clean(p.commonName) + (prop("view") ? " (" + prop("view") + ")" : ""), r]);
      }
      return out;
    } },
  { id: "nzta", name: "NZTA", credit: "NZ Transport Agency Waka Kotahi", lic: "NZTA open data", url: "https://www.journeys.nzta.govt.nz/traffic-cameras", base: "https://www.trafficnz.info", every: 120, cors: false, min: 100,
    async load() {
      const x = await get("https://www.trafficnz.info/service/traffic/rest/4/cameras/all", { text: true }), out = [];
      for (const m of x.matchAll(/<camera>([\s\S]*?)<\/camera>/g)) {
        const c = m[1];
        if (xml(c, "offline") === "true" || xml(c, "underMaintenance") === "true") continue;
        const r = rel(this.base + xml(c, "imageUrl"), this.base); if (!r) continue;
        out.push([+xml(c, "longitude"), +xml(c, "latitude"), clean(xml(c, "name")) + (xml(c, "direction") ? " " + clean(xml(c, "direction")) : ""), r]);
      }
      return out;
    } },
  { id: "hk", name: "Hong Kong TD", credit: "Transport Department, Hong Kong (DATA.GOV.HK)", lic: "DATA.GOV.HK terms", url: "https://data.gov.hk/en-data/dataset/hk-td-tis_2-traffic-snapshot-images", base: "https://tdcctv.data.one.gov.hk/", every: 120, cors: true, min: 200,
    async load() {
      const t = await get("https://static.data.gov.hk/td/traffic-snapshot-images/code/Traffic_Camera_Locations_En.csv", { text: true, utf16: true }), out = [];
      const rows = t.split(/\r?\n/).filter(Boolean).map((l) => l.split("\t")), h = rows.shift().map((x) => x.trim().toLowerCase());
      const ix = (k) => h.indexOf(k);
      for (const r of rows) {
        const u = (r[ix("url")] || "").trim(), rl = rel(u, this.base);
        if (!rl) continue;
        out.push([+r[ix("longitude")], +r[ix("latitude")], clean(r[ix("description")]).replace(/\s*\[[A-Z0-9]+\]\s*$/, ""), rl]);
      }
      return out;
    } },
  { id: "sg", name: "Singapore LTA", credit: "Land Transport Authority, Singapore (data.gov.sg)", lic: "Singapore Open Data Licence", url: "https://data.gov.sg/datasets?query=traffic+images", base: "", every: 60, cors: false, live: "sg", min: 5,
    async load() {
      const d = await get("https://api.data.gov.sg/v1/transport/traffic-images");
      return ((d.items && d.items[0] && d.items[0].cameras) || []).map((c) => [c.location.longitude, c.location.latitude, "Singapore expressway camera " + c.camera_id, String(c.camera_id)]);
    } },
  { id: "drivebc", name: "DriveBC", credit: "DriveBC, B.C. Ministry of Transportation and Transit", lic: "Open Government Licence - British Columbia", url: "https://www.drivebc.ca/", base: "https://www.drivebc.ca/images/", every: 300, cors: false, min: 600,
    async load() {
      const d = await get("https://www.drivebc.ca/api/webcams/");
      return d.filter((c) => c.is_on && c.should_appear && !c.marked_stale && c.location && c.location.coordinates).map((c) => [c.location.coordinates[0], c.location.coordinates[1], clean(c.name) + (c.highway_display ? " (Hwy " + c.highway_display + ")" : ""), c.id + ".jpg"]);
    } },
  { id: "austin", name: "Austin", credit: "City of Austin Transportation, Austin Open Data", lic: "City of Austin open data", url: "https://data.austintexas.gov/Transportation-and-Mobility/Traffic-Cameras/b4k4-adkb", base: "https://cctv.austinmobility.io/image/", every: 300, cors: false, min: 500,
    async load() {
      const d = await get("https://data.austintexas.gov/resource/b4k4-adkb.json?$limit=3000&$select=camera_id,location_name,camera_status,screenshot_address,location");
      return d.filter((c) => c.camera_status === "TURNED_ON" && c.location && c.location.coordinates && rel(c.screenshot_address, this.base)).map((c) => [c.location.coordinates[0], c.location.coordinates[1], title(c.location_name), rel(c.screenshot_address, this.base)]);
    } },
  { id: "calgary", name: "Calgary", credit: "The City of Calgary, Open Data", lic: "City of Calgary open data", url: "https://data.calgary.ca/Transportation-Transit/Traffic-Cameras/k7p9-kppz", base: "https://trafficcam.calgary.ca/", every: 60, cors: false, min: 100,
    async load() {
      const d = await get("https://data.calgary.ca/resource/k7p9-kppz.json?$limit=1000");
      return d.filter((c) => c.point && c.camera_url && rel(c.camera_url.url, this.base)).map((c) => [c.point.coordinates[0], c.point.coordinates[1], clean(c.camera_location), rel(c.camera_url.url, this.base)]);
    } },
];

/* ---------- run ---------- */
let prev = null;
async function previous() { if (prev === null) prev = await get("https://earthdar.com/data/cams/cams.json").catch(() => false); return prev; }

const srcOut = [], cams = [], report = [];
for (const s of SOURCES) {
  let rows = [];
  try { rows = await s.load(); } catch (e) { console.log("! " + s.id + " failed: " + e.message); }
  rows = rows.filter((r) => ok(+r[0], +r[1]) && r[3]);
  if (rows.length < s.min) {   // a source is down or changed: keep what the last published file had for it (never publish a smaller map by accident)
    const p = await previous();
    if (p) { const i = p.src.findIndex((x) => x.id === s.id); const old = i < 0 ? [] : p.cams.filter((c) => c[2] === i).map((c) => [c[0], c[1], c[3], c[4]]); if (old.length > rows.length) { console.log("  " + s.id + ": using the " + old.length + " cameras of the last published file"); rows = old; } }
  }
  const idx = srcOut.length;
  const { load, min, ...meta } = s;
  srcOut.push(meta);
  for (const r of rows) cams.push([r5(r[0]), r5(r[1]), idx, r[2], r[3]]);
  report.push(s.id + " " + rows.length + (rows.length < s.min ? " (BELOW " + s.min + ")" : ""));
}
console.log(report.join(" | "));
if (cams.length < 3000) { console.error("only " + cams.length + " cameras: not publishing"); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });
const file = path.join(OUT, "cams.json");
fs.writeFileSync(file, JSON.stringify({ v: 1, t: new Date().toISOString().replace(/\.\d+Z$/, "Z"), src: srcOut, cams }));
console.log("wrote " + file + ": " + cams.length + " cameras, " + (fs.statSync(file).size / 1024).toFixed(0) + " KB, " + ((Date.now() - t0) / 1000).toFixed(0) + " s");

if (UPLOAD) {
  const run = promisify(execFile);
  await run(process.execPath, [path.resolve("node_modules/wrangler/bin/wrangler.js"), "r2", "object", "put", "earthdar-gfs/cams/cams.json", "--file", file, "--content-type", "application/json", "--cache-control", "public, max-age=3600", "--remote"]);
  console.log("uploaded to R2: cams/cams.json");
}
