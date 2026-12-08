// Airports of the world with scheduled service: large and medium airports from OurAirports ("released to the Public Domain, no restrictions"),
// only those with an IATA code and scheduled_service = yes -> public/data/static/airports-world.json
//   { credit, built, fields: [iata, icao, name, lat, lon, elev_ft, type(L|M), country(ISO 2), city, continent(AF|AN|AS|EU|NA|OC|SA)], rows }
// (airports.json, built by build-airports.mjs, serves the airport weather map and has no continent; this file is for the Airports of the World map.)
//   node pipeline/static/build-airports-world.mjs     (the download is cached in ~/.cache/earthdar-build, outside the repo; delete it to refresh)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cache = path.join(os.homedir(), ".cache", "earthdar-build"), file = path.join(cache, "ourairports-airports.csv");
fs.mkdirSync(cache, { recursive: true });
if (!fs.existsSync(file)) {
  const res = await fetch("https://davidmegginson.github.io/ourairports-data/airports.csv");
  if (!res.ok) throw new Error("OurAirports " + res.status);
  fs.writeFileSync(file, await res.text());
}
const text = fs.readFileSync(file, "utf8");
function* records(t) {
  let row = [], f = "", q = false;
  for (let i = 0; i < t.length; i++) {
    const c = t[i];
    if (q) { if (c === '"') { if (t[i + 1] === '"') { f += '"'; i++; } else q = false; } else f += c; }
    else if (c === '"') q = true;
    else if (c === ",") { row.push(f); f = ""; }
    else if (c === "\n") { row.push(f); f = ""; yield row; row = []; }
    else if (c !== "\r") f += c;
  }
  if (f || row.length) { row.push(f); yield row; }
}
const it = records(text), head = it.next().value, at = (n) => head.indexOf(n);
const I = { ident: at("ident"), type: at("type"), name: at("name"), lat: at("latitude_deg"), lon: at("longitude_deg"), elev: at("elevation_ft"), cont: at("continent"), country: at("iso_country"), city: at("municipality"), gps: at("gps_code"), iata: at("iata_code"), sched: at("scheduled_service") };
const rows = [], seen = new Set();
for (const f of it) {
  if (f.length < head.length - 2 || (f[I.type] !== "large_airport" && f[I.type] !== "medium_airport")) continue;
  const iata = f[I.iata].trim().toUpperCase();
  if (!/^[A-Z0-9]{3}$/.test(iata) || f[I.sched] !== "yes" || seen.has(iata)) continue;
  seen.add(iata);
  const icao = /^[A-Z]{4}$/.test(f[I.gps]) ? f[I.gps] : /^[A-Z]{4}$/.test(f[I.ident]) ? f[I.ident] : "";
  rows.push([iata, icao, f[I.name].replace(/\s+/g, " ").trim(), Math.round(Number(f[I.lat]) * 1000) / 1000, Math.round(Number(f[I.lon]) * 1000) / 1000, f[I.elev] === "" ? null : Math.round(Number(f[I.elev])), f[I.type] === "large_airport" ? "L" : "M", f[I.country], f[I.city], f[I.cont]]);
}
rows.sort((a, b) => a[0].localeCompare(b[0]));
const out = path.join(root, "public/data/static/airports-world.json");
fs.writeFileSync(out, JSON.stringify({ credit: "Airports: OurAirports (public domain)", built: new Date().toISOString().slice(0, 10), fields: ["iata", "icao", "name", "lat", "lon", "elev", "type", "country", "city", "continent"], rows }));
const c = {}; rows.forEach((r) => { c[r[9]] = (c[r[9]] || 0) + 1; });
console.log(rows.length, "airports", rows.filter((r) => r[6] === "L").length, "large", JSON.stringify(c), fs.statSync(out).size, "bytes");
