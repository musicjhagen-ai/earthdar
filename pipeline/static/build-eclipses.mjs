// Upcoming solar eclipses with their paths, as one static file: public/data/static/eclipses.json (about 100 KB).
// Dates, kinds and the point of greatest eclipse: computed with astronomy-engine (MIT). Paths (northern limit, southern limit and central line every 2 minutes),
// width and duration: the path tables of Fred Espenak, NASA's GSFC eclipse web site (eclipse.gsfc.nasa.gov). NASA permission: "Permission is freely granted to reproduce
// the data when accompanied by an acknowledgment". Credit: "Eclipse predictions by Fred Espenak, NASA's GSFC".
//   npm install --no-save astronomy-engine      (or ASTRONOMY_ENGINE=path/to/astronomy.js)
//   node pipeline/static/build-eclipses.mjs [fromYear toYear]         default: 2026 to 14 years ahead
// Lunar eclipses ("lunar": kind, greatest eclipse, semi-durations, the point where the Moon is overhead at greatest eclipse) are computed with astronomy-engine.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const A = await import(process.env.ASTRONOMY_ENGINE ? pathToFileURL(process.env.ASTRONOMY_ENGINE).href : "astronomy-engine");
const Astronomy = A.default && A.default.SearchGlobalSolarEclipse ? A.default : A;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const out = path.join(root, "public/data/static/eclipses.json");
// from 2026 by default: the event pages /solar-eclipses/<date> and /lunar-eclipses/<date> keep their eclipse after it has passed
const from = new Date(Date.UTC(Number(process.argv[2]) || 2026, 0, 1)), toYear = Number(process.argv[3]) || new Date().getUTCFullYear() + 14;
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const r = (x) => Math.round(x * 20) / 20;

const list = [];
let e = Astronomy.SearchGlobalSolarEclipse(from);
while (e.peak.date.getUTCFullYear() <= toYear) { list.push(e); e = Astronomy.NextGlobalSolarEclipse(e.peak); }

const ang = (d, m, h) => { const v = Number(d) + Number(m) / 60; return h === "S" || h === "W" ? -v : v; };
function parseTable(html) {
  const rows = [];
  for (const line of html.split(String.fromCharCode(10))) {
    if (!/^\s*(Limits|\d\d:\d\d)\s/.test(line)) continue;
    const lats = [...line.matchAll(/(\d+) ([\d.]+)([NS])/g)], lons = [...line.matchAll(/(\d+) ([\d.]+)([EW])/g)], tail = /(\d+)\s+(\d+)m(\d+(?:\.\d)?)s\s*$/.exec(line);
    if (lats.length !== 3 || lons.length !== 3 || !tail) continue;
    const P = (k) => [ang(lons[k][1], lons[k][2], lons[k][3]), ang(lats[k][1], lats[k][2], lats[k][3])];   // [lon, lat]
    rows.push({ t: line.trim().split(/\s+/)[0], n: P(0), s: P(1), c: P(2), width: Number(tail[1]), dur: Number(tail[2]) * 60 + Number(tail[3]) });
  }
  return rows;
}
// split a polyline wherever it jumps over the date line, so that no line is drawn across the map
function splitLine(pts) {
  const parts = [[]];
  pts.forEach((p, i) => { if (i && Math.abs(p[0] - pts[i - 1][0]) > 180) parts.push([]); parts[parts.length - 1].push([r(p[0]), r(p[1])]); });
  return parts.filter((p) => p.length > 1);
}
function polygons(rows) {
  const out = []; let from = 0;
  for (let i = 1; i <= rows.length; i++) {
    const jump = i === rows.length || ["n", "s", "c"].some((k) => Math.abs(rows[i][k][0] - rows[i - 1][k][0]) > 180);
    if (jump) {
      const seg = rows.slice(from, i);
      if (seg.length > 1) { const ring = seg.map((x) => [r(x.n[0]), r(x.n[1])]).concat(seg.slice().reverse().map((x) => [r(x.s[0]), r(x.s[1])])); ring.push(ring[0]); out.push([ring]); }
      from = i;
    }
  }
  return out;
}

const result = [];
for (const g of list) {
  const d = g.peak.date, y = d.getUTCFullYear(), mo = MON[d.getUTCMonth()], dd = String(d.getUTCDate()).padStart(2, "0");
  const kind = String(g.kind).toLowerCase();
  const ev = { id: d.toISOString().slice(0, 10), kind, peak: d.toISOString().slice(0, 19) + "Z", lat: r(g.latitude), lon: r(g.longitude), obscuration: g.obscuration == null ? null : Math.round(g.obscuration * 1000) / 1000, path: null };
  if (kind !== "partial") {
    let rows = null;
    for (const k of ["T", "A", "H"]) {
      const res = await fetch("https://eclipse.gsfc.nasa.gov/SEpath/SEpath2001/SE" + y + mo + dd + k + "path.html");
      if (res.ok) { rows = parseTable(await res.text()); if (rows.length > 3) { ev.nasa = k; break; } }
    }
    // the table is keyed to NASA's date for the eclipse; one day earlier or later happens when the greatest eclipse is near midnight UT
    if (!rows || rows.length < 4) console.warn("no path table for", ev.id);
    else {
      const best = rows.reduce((a, b) => (b.dur > a.dur ? b : a));
      ev.durationSec = Math.round(best.dur); ev.widthKm = best.width;
      ev.path = { center: splitLine(rows.map((x) => x.c)), north: splitLine(rows.map((x) => x.n)), south: splitLine(rows.map((x) => x.s)), band: polygons(rows) };
    }
  }
  result.push(ev);
  console.log(ev.id, ev.kind, ev.path ? "path " + ev.path.center.reduce((n, l) => n + l.length, 0) + " pts, " + ev.durationSec + " s, " + ev.widthKm + " km" : "no path");
}
// lunar eclipses: kind, greatest eclipse, semi-durations (minutes) and the sub-lunar point at greatest eclipse (the middle of the half of the Earth that sees it)
const lunar = [];
for (let l = Astronomy.SearchLunarEclipse(from); l.peak.date.getUTCFullYear() <= toYear; l = Astronomy.NextLunarEclipse(l.peak)) {
  const t = l.peak, v = Astronomy.RotateVector(Astronomy.Rotation_EQJ_EQD(t), Astronomy.GeoVector(Astronomy.Body.Moon, t, true)), eq = Astronomy.EquatorFromVector(v);
  let lon = (eq.ra - Astronomy.SiderealTime(t)) * 15; lon = ((lon + 540) % 360) - 180;
  lunar.push({ id: t.date.toISOString().slice(0, 10), kind: String(l.kind).toLowerCase(), peak: t.date.toISOString().slice(0, 19) + "Z", lat: r(eq.dec), lon: r(lon),
    obscuration: Math.round(l.obscuration * 1000) / 1000, sdPenum: Math.round(l.sd_penum * 10) / 10, sdPartial: Math.round(l.sd_partial * 10) / 10, sdTotal: Math.round(l.sd_total * 10) / 10 });
}
console.log(lunar.length, "lunar eclipses:", lunar.map((x) => x.id + " " + x.kind).join(", "));
fs.writeFileSync(out, JSON.stringify({ lunar, credit: "Eclipse predictions by Fred Espenak, NASA's GSFC (eclipse.gsfc.nasa.gov); dates and greatest-eclipse points computed with astronomy-engine", built: new Date().toISOString().slice(0, 10), eclipses: result }));
console.log("written", fs.statSync(out).size, "bytes,", result.length, "eclipses");
