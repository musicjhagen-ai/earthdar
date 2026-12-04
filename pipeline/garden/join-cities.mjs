// Joins the 1,000 cities of src/garden-cities.json with the stations of public/data/static/garden-stations.json: for each city its zone, frost dates and the station each comes from.
//   node pipeline/garden/join-cities.mjs        (build-garden.mjs runs it at the end; run it alone after changing the city list)
// Output: public/data/static/garden-cities.json, { v, built, cities: [{ slug, name, st, lat, lon, pop, zone, minF, zs (zone station id), zk (km), l50, l10, l90, f50, f10, f90, gsl, fs (frost station id), fk (km) }] }
// and the stations the cities use, as { id: [name, lat, lon, elevM] }, under "stations", so a city page needs no other file.
// Station choice (src/garden-lib.js nearestStation): nearest, 100 m of height difference counts like 10 km, at most 80 km; a zone station needs an average minimum, a frost station frost dates.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zoneOf, nearestStation } from "../../src/garden-lib.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
export function joinCities(stationRows, cities, built) {
  const st = stationRows.map((r) => ({ id: r[0], name: r[1], state: r[2], lat: r[3], lon: r[4], elev: r[5], minF: r[6], l50: r[7], l10: r[8], l90: r[9], f50: r[10], f10: r[11], f90: r[12], gsl: r[13] }));
  const used = {}, out = [];
  for (const c of cities) {
    const z = nearestStation(st, c.lat, c.lon, c.elev, (s) => s.minF !== null, 80), f = nearestStation(st, c.lat, c.lon, c.elev, (s) => s.l50 !== null && s.f50 !== null, 80);
    const o = { slug: c.slug, name: c.name, st: c.st, lat: c.lat, lon: c.lon, pop: c.pop, zone: null, minF: null, zs: null, zk: null, l50: null, l10: null, l90: null, f50: null, f10: null, f90: null, gsl: null, fs: null, fk: null };
    if (z) { o.zone = zoneOf(z.s.minF); o.minF = z.s.minF; o.zs = z.s.id; o.zk = Math.round(z.km); used[z.s.id] = [z.s.name, z.s.lat, z.s.lon, z.s.elev]; }
    if (f) { Object.assign(o, { l50: f.s.l50, l10: f.s.l10, l90: f.s.l90, f50: f.s.f50, f10: f.s.f10, f90: f.s.f90, gsl: f.s.gsl, fs: f.s.id, fk: Math.round(f.km) }); used[f.s.id] = [f.s.name, f.s.lat, f.s.lon, f.s.elev]; }
    out.push(o);
  }
  return { v: 1, built, cities: out, stations: used };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const sf = path.join(root, "public/data/static/garden-stations.json"), S = JSON.parse(fs.readFileSync(sf, "utf8"));
  const cities = JSON.parse(fs.readFileSync(path.join(root, "src/garden-cities.json"), "utf8"));
  const J = joinCities(S.stations, cities, S.built), f = path.join(root, "public/data/static/garden-cities.json");
  fs.writeFileSync(f, JSON.stringify({ v: J.v, built: J.built, cities: J.cities, stations: J.stations }).replace(/\},\{/g, "},\n{"));
  console.log(J.cities.length + " cities, " + J.cities.filter((c) => !c.zone).length + " without a zone, " + J.cities.filter((c) => !c.fs).length + " without frost dates -> " + path.relative(root, f) + " " + (fs.statSync(f).size / 1e3).toFixed(0) + " KB");
}
