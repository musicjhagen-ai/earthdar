// Builds the traffic data that the browser cannot fetch itself (no CORS or too big): the Netherlands road speeds (NDW), California Highway Patrol
// incidents, and New South Wales incidents. Finland (Digitraffic) is fetched by the browser directly, it needs nothing here.
//   node pipeline/traffic/build-traffic.mjs --out traffic-out [--cache cache-dir] [--upload]
// Writes {out}/nl.json, ca.json, nsw.json. Runs every 30 minutes in .github/workflows/traffic.yml (about 1 minute; the 355 MB NDW site table is
// only rebuilt when the cached copy in --cache is older than a day).
// Formats (all: { t: ISO time of the data, d: [...] }, coordinates rounded to 4 decimals):
//   nl.json   d: [[lon, lat, km/h]]                                 NDW (opendata.ndw.nu), CC0 per NDW; speeds are flow-weighted over the lanes
//   ca.json   d: [[lon, lat, type, where, area, time, detail]]      CHP live incidents (media.chp.ca.gov/sa_xml/sa.xml), time is Pacific local time
//   nsw.json  d: [[lon, lat, name, where, advice, updatedMs]]       Transport for NSW Live Traffic hazards, unplanned and not ended; licence in the
//                                                                   feed: "Transport for NSW", opendata.transport.nsw.gov.au/dataset/live-traffic-hazards
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { Readable } from "node:stream";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : (process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true); };
const OUT = path.resolve(arg("out", "traffic-out")), CACHE = path.resolve(arg("cache", path.join(OUT, "cache")));
const UA = "earthdar.com traffic (contact via earthdar.com)";
fs.mkdirSync(OUT, { recursive: true }); fs.mkdirSync(CACHE, { recursive: true });
const r4 = (x) => Math.round(Number(x) * 1e4) / 1e4;
const iso = () => new Date().toISOString().replace(/\.\d+Z$/, "Z");
const save = (name, d, t) => { const f = path.join(OUT, name); fs.writeFileSync(f, JSON.stringify({ t: t || iso(), d })); console.log(name + ": " + d.length + " rows, " + (fs.statSync(f).size / 1024).toFixed(0) + " KB"); };
async function fetchOK(url) { const r = await fetch(url, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(60000) }); if (!r.ok) throw new Error(url + " HTTP " + r.status); return r; }
const gunzipText = async (url) => zlib.gunzipSync(Buffer.from(await (await fetchOK(url)).arrayBuffer())).toString("utf8");
const done = [];

/* ---------- Netherlands: speeds per measurement site ---------- */
async function nl() {
  const x = await gunzipText("https://opendata.ndw.nu/trafficspeed.xml.gz");
  const time = (/<publicationTime>([^<]+)</.exec(x) || [])[1];
  const speeds = new Map(), allIds = new Set();
  for (const m of x.matchAll(/<siteMeasurements[^>]*>([\s\S]*?)<\/siteMeasurements>/g)) {
    const id = (/<measurementSiteReference id="([^"]+)"/.exec(m[1]) || [])[1]; if (!id) continue;
    allIds.add(id);
    let sum = 0, n = 0;
    for (const s of m[1].matchAll(/<averageVehicleSpeed numberOfInputValuesUsed="(\d+)"><speed>(-?[\d.]+)<\/speed>/g)) { const k = +s[1], v = +s[2]; if (k > 0 && v >= 0) { sum += v * k; n += k; } }
    if (n) speeds.set(id, Math.round(sum / n));
  }
  // site coordinates: the 355 MB site table, streamed; only the sites that report speeds are kept, and the result is cached for a day
  const cf = path.join(CACHE, "nl-sites.json");
  let sites = null;
  try { if (Date.now() - fs.statSync(cf).mtimeMs < 20 * 3600e3) sites = JSON.parse(fs.readFileSync(cf, "utf8")); } catch (e) {}
  if (!sites) {
    sites = {};
    const res = await fetchOK("https://opendata.ndw.nu/measurement_current.xml.gz");
    const stream = Readable.fromWeb(res.body).pipe(zlib.createGunzip()); stream.setEncoding("utf8");
    let buf = "";
    const take = (rec) => {
      const id = (/^<measurementSiteRecord id="([^"]+)"/.exec(rec) || [])[1];
      if (!id || !allIds.has(id)) return;
      const m = /<locationForDisplay><latitude>([-\d.]+)<\/latitude><longitude>([-\d.]+)<\/longitude>/.exec(rec);
      if (m) sites[id] = [r4(m[2]), r4(m[1])];
    };
    for await (const chunk of stream) {
      buf += chunk;
      let i;
      while ((i = buf.indexOf("</measurementSiteRecord>")) >= 0) {
        const s = buf.lastIndexOf("<measurementSiteRecord ", i);
        if (s >= 0) take(buf.slice(s, i));
        buf = buf.slice(i + 24);
      }
      if (buf.length > 4e6) buf = buf.slice(-2e6);   // never grow without a record end
    }
    fs.writeFileSync(cf, JSON.stringify(sites));
  }
  // NDW reports one minute at a time and a loop that saw no car has no speed: keep each site's last speed for 45 minutes (state kept in --cache)
  const sf = path.join(CACHE, "nl-state.json"), now = Date.now();
  let state = {}; try { state = JSON.parse(fs.readFileSync(sf, "utf8")); } catch (e) {}
  for (const [id, v] of speeds) state[id] = [v, now];
  for (const id of Object.keys(state)) if (now - state[id][1] > 45 * 60e3) delete state[id];
  fs.writeFileSync(sf, JSON.stringify(state));
  const d = [];
  for (const id of Object.keys(state)) if (sites[id]) d.push([sites[id][0], sites[id][1], state[id][0]]);
  if (d.length < 300) throw new Error("NDW: only " + d.length + " sites with speed");
  save("nl.json", d, time);
}

/* ---------- California: CHP incidents ---------- */
async function ca() {
  const x = await (await fetchOK("https://media.chp.ca.gov/sa_xml/sa.xml")).text();
  const q = (s, tag) => { const m = new RegExp("<" + tag + ">\\s*\"?([\\s\\S]*?)\"?\\s*</" + tag + ">").exec(s); return m ? m[1].replace(/\s+/g, " ").trim() : ""; };
  const d = [];
  for (const m of x.matchAll(/<Log ID[^>]*>([\s\S]*?)<\/Log>/g)) {
    const L = m[1], ll = q(L, "LATLON").split(":");
    const lat = Number(ll[0]) / 1e6, lon = -Number(ll[1]) / 1e6;
    if (!(lat > 30 && lat < 43 && lon < -113 && lon > -126)) continue;
    const detail = q(L.slice(L.indexOf("<LogDetails>")), "IncidentDetail");
    d.push([r4(lon), r4(lat), q(L, "LogType").replace(/^\d+[A-Za-z]*-/, ""), q(L, "Location"), q(L, "Area"), q(L, "LogTime"), detail.slice(0, 140)]);
  }
  save("ca.json", d);
}

/* ---------- New South Wales: live hazards ---------- */
async function nsw() {
  const j = await (await fetchOK("https://data.livetraffic.com/traffic/hazards/incident-open.json")).json();
  const d = j.features.filter((f) => f.geometry && f.geometry.type === "Point" && f.properties.incidentKind === "Unplanned" && !f.properties.ended).map((f) => {
    const p = f.properties, r = (p.roads && p.roads[0]) || {};
    return [r4(f.geometry.coordinates[0]), r4(f.geometry.coordinates[1]), p.displayName || p.mainCategory, [r.mainStreet, r.suburb].filter(Boolean).join(", "), String(p.adviceA || "").trim(), p.lastUpdated || 0];
  });
  save("nsw.json", d, new Date(j.lastPublished || Date.now()).toISOString().replace(/\.\d+Z$/, "Z"));
}

for (const [n, f] of [["nl", nl], ["ca", ca], ["nsw", nsw]]) { try { await f(); done.push(n); } catch (e) { console.log("! " + n + " failed: " + e.message); } }
if (!done.length) { console.error("nothing built"); process.exit(1); }

if (process.argv.includes("--upload")) {
  const run = promisify(execFile);
  for (const n of done) {
    await run(process.execPath, [path.resolve("node_modules/wrangler/bin/wrangler.js"), "r2", "object", "put", "earthdar-gfs/traffic/" + n + ".json", "--file", path.join(OUT, n + ".json"), "--content-type", "application/json", "--cache-control", "public, max-age=300", "--remote"]);
  }
  console.log("uploaded " + done.join(", ") + " to R2 (traffic/)");
}
