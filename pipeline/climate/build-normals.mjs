// The climate table of the place pages: content/climate/normals.json, one entry per city of src/cities.js.
//   node pipeline/climate/build-normals.mjs     (run again only when a city is added; the 1991-2020 averages do not change until 2031)
// 1. WMO Climatological Normals 1991-2020 (NOAA NCEI accession 0253808, v6.6): the average high, low, rain and sunshine of each month at real weather stations, sent in by the
//    national weather services. Free to use. The nearest station counts when it is within MAX_KM and MAX_M of height; a city with none has no temperature table here.
//    NOT NASA POWER for temperature: its grid square is about 50 km wide and is 5 C too hot for Mumbai in March (checked 2026-12-31).
// 2. NASA POWER CLOUD_AMT (satellite, 2001-2025): the share of the sky covered by cloud, day and night, for the Sky Tonight pages.
// The downloaded files are kept in pipeline/out/climate/ (not in git).
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CITIES } from "../../src/cities.js";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "../.."), DL = path.join(root, "pipeline/out/climate"), OUT = path.join(root, "content/climate/normals.json");
const SRC = "https://www.ncei.noaa.gov/data/oceans/archive/arc0216/0253808/6.6/data/0-data/data-composite-primary-parameters/wmo_normals_9120_";
const MAX_KM = 35, MAX_M = 200;
fs.mkdirSync(DL, { recursive: true }); fs.mkdirSync(path.dirname(OUT), { recursive: true });
const st = new Map();
for (const k of ["TMAX", "TMIN", "PRCP", "TSUN"]) {
  const f = path.join(DL, k + ".csv");
  if (!fs.existsSync(f)) { const r = await fetch(SRC + k + ".csv"); if (!r.ok) throw new Error(k + " " + r.status); fs.writeFileSync(f, Buffer.from(await r.arrayBuffer())); }
  for (const line of fs.readFileSync(f, "latin1").split(/\r?\n/).slice(1)) {
    const c = line.split(",").map((x) => x.trim()); if (c.length < 21) continue;
    const v = c.slice(-13).map(Number), id = c[2]; if (v.slice(0, 12).some((x) => !isFinite(x) || x < -98)) continue;
    const lat = +c[4], lon = +c[5]; if (!isFinite(lat) || !isFinite(lon)) continue;
    const s = st.get(id + c[4] + c[5]) || { id, lat, lon, elev: +c[6], country: c[7], name: c.slice(8, -13).join(",") }; s[k] = v.slice(0, 12); st.set(id + c[4] + c[5], s);
  }
}
const all = [...st.values()].filter((s) => s.TMAX && s.TMIN && s.PRCP);
const km = (a, b) => { const r = Math.PI / 180, x = Math.sin((b.lat - a.lat) * r / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin((b.lon - a.lon) * r / 2) ** 2; return 12742 * Math.asin(Math.sqrt(x)); };
const out = {}, none = [];
const old = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : {};
for (const c of CITIES) {
  const near = all.map((s) => [km(c, s), s]).filter(([d, s]) => d <= MAX_KM && !(c.elev > -500 && s.elev > -500 && Math.abs(c.elev - s.elev) > MAX_M)).sort((a, b) => a[0] - b[0])[0];
  const e = {};
  if (near) { const s = near[1]; Object.assign(e, { station: s.name.replace(/\s+/g, " "), id: s.id, km: Math.round(near[0]), max: s.TMAX, min: s.TMIN, rain: s.PRCP }); if (s.TSUN) e.sun = s.TSUN; } else none.push(c.slug);
  e.cloud = old[c.slug] && old[c.slug].cloud;
  if (!e.cloud) {
    const u = "https://power.larc.nasa.gov/api/temporal/climatology/point?parameters=CLOUD_AMT&community=RE&longitude=" + c.lon + "&latitude=" + c.lat + "&format=JSON";
    for (let i = 0; i < 4 && !e.cloud; i++) { try { const j = await (await fetch(u, { signal: AbortSignal.timeout(40000) })).json(), p = j.properties.parameter.CLOUD_AMT; e.cloud = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"].map((m) => Math.round(p[m])); } catch { await new Promise((r) => setTimeout(r, 2000 * (i + 1))); } }
    if (e.cloud && e.cloud.some((x) => !(x >= 0 && x <= 100))) delete e.cloud;
  }
  out[c.slug] = e;
}
fs.writeFileSync(OUT, "{\n" + Object.entries(out).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join(",\n") + "\n}\n");
console.log(CITIES.length + " cities: " + (CITIES.length - none.length) + " with a station, " + Object.values(out).filter((e) => e.cloud).length + " with cloud cover. No station: " + none.join(" "));
