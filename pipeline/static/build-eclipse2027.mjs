// The numbers behind the city pages of the total solar eclipse of August 2, 2027 (/solar-eclipses/2027-08-02/<city>): src/eclipse2027.json and
// public/data/static/eclipse-2027-path.json. Run once, commit both files; the site build (build-pages.mjs) only reads them.
//   npm install --no-save astronomy-engine      (the repo's node_modules already has it: 2.1.19, the same version the browser tools load)
//   node pipeline/static/build-eclipse2027.mjs [--offline] [--no-cloud] [--refresh-cloud] [--dt 69.8] [--only Cadiz,Luxor]
//
// LOCAL CIRCUMSTANCES (computed here, not copied): the Sun and Moon as seen from the city (astronomy-engine, topocentric, apparent, of date) at every moment; the
//   contacts are the moments the two discs touch, the maximum is the moment of least separation (golden-section search), exactly the geometry of the Besselian method.
//   Conventions are Fred Espenak's (NASA GSFC): Sun radius 695,990 km, Moon radius k = 0.2725076 Earth radii for the partial contacts, the magnitude and the obscuration,
//   k = 0.272281 for the contacts of totality (the umbral value, which lets for the lunar valleys), Earth equatorial radius 6378.14 km.
//   The engine's Moon is 0.7 arcsecond south of JPL Horizons' (DE441) on that day, which would put the path 1.4 km too far south; that offset (and the Sun's 0.3 arcsecond) is measured
//   and taken out in eclipse2027-calc.mjs (CFG.corr). Delta T (TT - UT) is fixed at 69.8 s (NASA's table of the path uses 71.7 s; the difference moves every time by about 2 s; the true value for August 2027 is only
//   known by then: the IERS measures the Earth's rotation, nobody can predict it better than a second or two).
//   CHECKED (Dec 2026): the central durations and times of every row of NASA's path table (101 rows, with its Delta T 71.7 s) to 0.6 s and 2 s, the path limits to 0.6 km;
//   timeanddate.com for 68 cities computed at their own coordinates: contacts within 3 s (totality up to 11 s off for cities within 10 km of the edge of the path),
//   magnitude within 0.001; as published (our city centers) the 51 cities whose center is within 2 km of theirs agree within 5 s (totality within 7 s);
//   JPL Horizons topocentric Sun and Moon at five cities: contacts within 3 s.
// PATH (NASA GSFC, Fred Espenak: eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html, "Permission is freely granted to reproduce the data when accompanied
//   by an acknowledgment"): northern and southern limit and central line every 2 minutes, to 0.1 arc minute. Distances from a city to the lines are great-circle
//   distances in an azimuthal-equidistant frame around the city.
// CLOUD (NASA POWER, CERES SYN1deg "Cloud Amount at Daytime", daily, 2001-2025, 1 degree cells): the August days of 25 years, sorted into clear (below 25 %),
//   partly cloudy and cloudy (above 75 %). POWER places no restriction on use (AWS Open Data lists it as CC BY 4.0); it asks for a credit, which every page carries.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { PLACES } from "../../src/eclipse2027-places.js";
import { CFG, DAY, setDeltaT, circumstances, utcOffsetMin, nearestOnLine, inRing } from "./eclipse2027-calc.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const OUT = path.join(root, "src/eclipse2027.json"), PATH_OUT = path.join(root, "public/data/static/eclipse-2027-path.json");
const args = process.argv.slice(2), has = (f) => args.includes(f), opt = (f, d) => { const i = args.indexOf(f); return i >= 0 ? args[i + 1] : d; };
const DT = Number(opt("--dt", "69.8"));
const only = opt("--only", "") ? opt("--only", "").split(",").map((s) => s.trim().toLowerCase()) : null;
setDeltaT(DT);


/* ------------------------------------------------------------------ NASA path table */
const ang = (d, m, h) => { const v = Number(d) + Number(m) / 60; return h === "S" || h === "W" ? -v : v; };
function parsePathTable(html) {
  const rows = [];
  for (const line of html.split("\n")) {
    if (!/^\s*(Limits|\d\d:\d\d)\s/.test(line)) continue;
    const lats = [...line.matchAll(/(\d+) ([\d.]+)([NS])/g)], lons = [...line.matchAll(/(\d+) ([\d.]+)([EW])/g)], tail = /([\d.]+)\s+(\d+)\s+(\d+|-)\s+(\d+)\s+(\d+)m([\d.]+)s\s*$/.exec(line);
    if (lats.length !== 3 || lons.length !== 3 || !tail) continue;
    const P = (k) => [Math.round(ang(lons[k][1], lons[k][2], lons[k][3]) * 1000) / 1000, Math.round(ang(lats[k][1], lats[k][2], lats[k][3]) * 1000) / 1000];
    rows.push({ t: line.trim().split(/\s+/)[0], n: P(0), s: P(1), c: P(2), ratio: Number(tail[1]), alt: Number(tail[2]), az: tail[3] === "-" ? null : Number(tail[3]), w: Number(tail[4]), d: Math.round((Number(tail[5]) * 60 + Number(tail[6])) * 10) / 10 });
  }
  return rows;
}
async function loadPath() {
  if (has("--offline") && fs.existsSync(PATH_OUT)) return JSON.parse(fs.readFileSync(PATH_OUT, "utf8"));
  const res = await fetch("https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html");
  if (!res.ok) throw new Error("NASA path table: " + res.status);
  const rows = parsePathTable(await res.text());
  if (rows.length < 90) throw new Error("NASA path table: only " + rows.length + " rows");
  // the first and the last row are the "Limits" rows (sunrise and sunset ends of the path); times in UT, the others are 2 minutes apart
  const out = { credit: "Eclipse predictions by Fred Espenak, NASA's GSFC (eclipse.gsfc.nasa.gov)", source: "https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE2027Aug02Tpath.html", deltaT: 71.7,
    cols: "t = UT hh:mm of the central line row, n/s/c = [lon, lat] of the northern limit, southern limit and central line, w = path width km, d = central duration s, alt/az = Sun at the central line",
    rows: rows.map((r) => ({ t: r.t, n: r.n, s: r.s, c: r.c, w: r.w, d: r.d, alt: r.alt, az: r.az })) };
  fs.writeFileSync(PATH_OUT, JSON.stringify(out) + "\n");
  return out;
}

/* ------------------------------------------------------------------ cloud (NASA POWER) */
async function cloud(p) {
  const url = "https://power.larc.nasa.gov/api/temporal/daily/point?parameters=CLOUD_AMT_DAY&community=RE&format=JSON&start=20010101&end=20251231&latitude=" + p.lat.toFixed(2) + "&longitude=" + p.lon.toFixed(2);
  for (let i = 0; i < 4; i++) {
    try {
      const res = await fetch(url);
      if (!res.ok) throw new Error(String(res.status));
      const j = await res.json(), d = j.properties.parameter.CLOUD_AMT_DAY;
      const v = Object.keys(d).filter((k) => k.slice(4, 6) === "08" && d[k] >= 0).map((k) => d[k]);
      if (v.length < 500) throw new Error("only " + v.length + " August days");
      const share = (f) => Math.round((v.filter(f).length / v.length) * 100);
      const clear = share((x) => x < 25), cloudy = share((x) => x > 75);
      return { mean: Math.round((v.reduce((a, b) => a + b, 0) / v.length)), clear, partly: 100 - clear - cloudy, cloudy, days: v.length, cell: [Math.round(j.geometry.coordinates[1] * 100) / 100, Math.round(j.geometry.coordinates[0] * 100) / 100] };
    } catch (e) { if (i === 3) { console.warn("  cloud failed for", p.name, e.message); return null; } await new Promise((r) => setTimeout(r, 1500 * (i + 1))); }
  }
}

/* ------------------------------------------------------------------ run */
const slugify = (s) => String(s).toLowerCase().normalize("NFKD").replace(/[\u0300-\u036f]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "");
const pathData = await loadPath();
const rows = pathData.rows, N = rows.map((r) => r.n), S = rows.map((r) => r.s), C = rows.map((r) => r.c);
const band = N.concat(S.slice().reverse()); band.push(band[0]);
const prev = fs.existsSync(OUT) ? JSON.parse(fs.readFileSync(OUT, "utf8")) : { places: [] }, prevBy = Object.fromEntries(prev.places.map((x) => [x.slug, x]));
const out = [], flags = [];
for (const p of PLACES) {
  const slug = slugify(p.name);
  if (only && !only.includes(slug) && !only.includes(p.name.toLowerCase())) { if (prevBy[slug]) out.push(prevBy[slug]); continue; }
  const c = circumstances(p);
  if (!c) { console.log("no eclipse:", p.name); continue; }
  if (c.altMx < 5) { console.log("Sun low at maximum, dropped:", p.name, c.altMx); continue; }
  const nn = nearestOnLine(p.lat, p.lon, N), ns = nearestOnLine(p.lat, p.lon, S), nc = nearestOnLine(p.lat, p.lon, C);
  const inside = inRing(p.lat, p.lon, band), edge = ns.km < nn.km ? ns : nn;
  const rec = {
    slug, name: p.name, cc: p.cc, country: p.country, lat: p.lat, lon: p.lon, h: p.h, tz: p.tz, off: utcOffsetMin(p.tz, c._ms.mx), tours: p.tours || null,
    kind: c.kind, mag: c.mag, obsc: c.obsc, p1: c.p1, u1: c.u1, mx: c.mx, u4: c.u4, p4: c.p4, durSec: c.durSec, alt: c.alt, altMx: c.altMx, azMx: c.azMx,
    inside, centerKm: Math.round(nc.km * 10) / 10, centerBrg: Math.round(nc.brg), edgeKm: Math.round(edge.km * 10) / 10, edgeSide: edge === nn ? "n" : "s",
    edge: { lat: Math.round(edge.lat * 1000) / 1000, lon: Math.round(edge.lon * 1000) / 1000, brg: Math.round(edge.brg) },
  };
  // the three ways of deciding "in the path" must agree: the shadow geometry (totality computed above), the NASA limits, the engine
  if ((c.kind === "total") !== inside) flags.push(p.name + ": totality " + (c.kind === "total") + " but NASA limits say inside=" + inside + " (" + rec.edgeKm + " km from the limit)");
  else if (c._engine && (c._engine.kind === "total") !== (c.kind === "total")) flags.push(p.name + ": astronomy-engine says " + c._engine.kind + ", this says " + c.kind + " (" + rec.edgeKm + " km from the limit)");
  if (rec.edgeKm < 4) flags.push(p.name + ": only " + rec.edgeKm + " km from the edge of the path, " + (inside ? "inside" : "outside"));
  rec._cmp = c._engine ? { dMx: Math.round((c._ms.mx - c._engine.mx) / 100) / 10, dP1: Math.round((c._ms.p1 - c._engine.p1) / 100) / 10, dP4: Math.round((c._ms.p4 - c._engine.p4) / 100) / 10, dDur: Math.round((c.durSec * 1000 - c._engine.dur) / 100) / 10 } : null;
  const pc = prevBy[slug] && prevBy[slug].cloud;
  rec.cloud = has("--no-cloud") ? pc || null : pc && !has("--refresh-cloud") ? pc : await cloud(p);
  if (!pc || has("--refresh-cloud")) await new Promise((r) => setTimeout(r, 250));
  out.push(rec);
  console.log(p.name.padEnd(26), c.kind.padEnd(8), "mag", c.mag.toFixed(3), "obsc", (c.obsc * 100).toFixed(1).padStart(5), "tot", c.durSec ? Math.floor(c.durSec / 60) + "m" + String(c.durSec % 60).padStart(2, "0") + "s" : "-    ", "mx", c.mx.slice(11), "alt", c.altMx, "ctr", rec.centerKm, "km", inside ? "IN edge " : "out edge", rec.edgeKm, "km", c._engine ? "vs engine mx " + rec._cmp.dMx + " p1 " + rec._cmp.dP1 + " dur " + rec._cmp.dDur : "");
}
for (const r of out) delete r._cmp;
fs.writeFileSync(OUT, JSON.stringify({
  built: new Date().toISOString().slice(0, 10), deltaT: DT, eclipse: DAY,
  method: "astronomy-engine 2.1.19 topocentric Sun and Moon; Espenak conventions (Sun 695,990 km, k 0.2725076 partial, 0.272281 umbral)", cloudCredit: "NASA POWER (CERES SYN1deg cloud amount at daytime, August 2001-2025, 1 degree cells)",
  places: out,
}, null, 1) + "\n");
console.log("\nwritten", out.length, "cities,", out.filter((r) => r.inside).length, "inside the path");
if (flags.length) console.log("CHECK:\n  " + flags.join("\n  "));
