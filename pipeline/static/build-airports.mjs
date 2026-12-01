// Large and medium airports of the world from OurAirports (public domain: "OurAirports data is released to the Public Domain, no restrictions") ->
// public/data/static/airports.json  { fields: [icao, iata, name, lat, lon, elev_ft, type(L|M), country, city], rows }  (about 330 KB, 90 KB gzipped).
//   node pipeline/static/build-airports.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const res = await fetch("https://davidmegginson.github.io/ourairports-data/airports.csv");
if (!res.ok) throw new Error("OurAirports " + res.status);
const text = await res.text();
// small CSV reader (quoted fields, doubled quotes, newlines inside quotes)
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
const I = { ident: at("ident"), type: at("type"), name: at("name"), lat: at("latitude_deg"), lon: at("longitude_deg"), elev: at("elevation_ft"), country: at("iso_country"), city: at("municipality"), gps: at("gps_code"), iata: at("iata_code"), sched: at("scheduled_service") };
const rows = [];
for (const f of it) {
  if (f.length < head.length - 2 || (f[I.type] !== "large_airport" && f[I.type] !== "medium_airport")) continue;
  const icao = /^[A-Z]{4}$/.test(f[I.gps]) ? f[I.gps] : /^[A-Z]{4}$/.test(f[I.ident]) ? f[I.ident] : null;
  if (!icao || (f[I.type] === "medium_airport" && f[I.sched] !== "yes" && !f[I.iata])) continue;
  rows.push([icao, f[I.iata] || "", f[I.name].replace(/\s+/g, " ").trim(), Math.round(Number(f[I.lat]) * 1000) / 1000, Math.round(Number(f[I.lon]) * 1000) / 1000, Math.round(Number(f[I.elev]) || 0), f[I.type] === "large_airport" ? "L" : "M", f[I.country], f[I.city]]);
}
const out = path.join(root, "public/data/static/airports.json");
fs.writeFileSync(out, JSON.stringify({ credit: "Airports: OurAirports (public domain)", built: new Date().toISOString().slice(0, 10), fields: ["icao", "iata", "name", "lat", "lon", "elev", "type", "country", "city"], rows }));
console.log(rows.length, "airports", fs.statSync(out).size, "bytes");
