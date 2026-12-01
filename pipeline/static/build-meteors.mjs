// Meteor shower table -> public/data/static/meteors.json. The facts (activity period, peak solar longitude, radiant, speed, ZHR) are those of the IMO
// Working List of Visual Meteor Showers (International Meteor Organization, imo.net); facts are not copyrightable, the file is our own table.
// The peak moment of each shower for the next years is computed here from the Sun's longitude with astronomy-engine (MIT):
// the IMO gives the peak as a solar longitude of equinox J2000, which is turned into the equinox of date (+0.01397 degrees per year since 2000).
//   npm install --no-save astronomy-engine   (or ASTRONOMY_ENGINE=path/to/astronomy.js)
//   node pipeline/static/build-meteors.mjs
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const A = await import(process.env.ASTRONOMY_ENGINE ? pathToFileURL(process.env.ASTRONOMY_ENGINE).href : "astronomy-engine");
const Astronomy = A.default && A.default.SearchSunLongitude ? A.default : A;
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
// code, name, activity start, end (MM-DD), peak solar longitude (J2000), radiant RA / Dec (degrees), speed km/s, ZHR (typical)
const T = [
  ["QUA", "Quadrantids", "12-28", "01-12", 283.15, 230, 49, 41, 80],
  ["ACE", "Alpha Centaurids", "01-31", "02-20", 210.0, 210, -59, 56, 6],
  ["LYR", "Lyrids", "04-14", "04-30", 32.32, 271, 34, 49, 18],
  ["ETA", "Eta Aquariids", "04-19", "05-28", 45.5, 338, -1, 66, 50],
  ["CAP", "Alpha Capricornids", "07-03", "08-15", 127, 307, -10, 23, 5],
  ["SDA", "Southern Delta Aquariids", "07-12", "08-23", 125, 340, -16, 41, 25],
  ["PER", "Perseids", "07-17", "08-24", 140, 48, 58, 59, 100],
  ["KCG", "Kappa Cygnids", "08-03", "08-25", 145, 286, 59, 25, 3],
  ["STA", "Southern Taurids", "09-28", "12-02", 223, 52, 13, 27, 5],
  ["ORI", "Orionids", "09-26", "11-22", 208, 95, 16, 66, 20],
  ["GIA", "Draconids", "10-06", "10-10", 195.4, 262, 54, 20, 5],
  ["NTA", "Northern Taurids", "10-13", "12-02", 230, 58, 22, 29, 5],
  ["LEO", "Leonids", "11-06", "11-30", 235.27, 152, 22, 71, 15],
  ["PHO", "Phoenicids", "11-28", "12-09", 254.25, 18, -53, 18, 5],
  ["GEM", "Geminids", "12-04", "12-20", 262.2, 112, 33, 35, 150],
  ["URS", "Ursids", "12-17", "12-26", 270.7, 217, 76, 33, 10],
];
const years = [], y0 = new Date().getUTCFullYear();
for (let y = y0; y <= y0 + 7; y++) years.push(y);
const showers = T.map(([code, name, start, end, lam, ra, dec, v, zhr]) => {
  const peaks = {};
  for (const y of years) {
    const target = lam + 0.01397 * (y - 2000);
    // the peak falls in the same calendar year as its mid-activity date (Quadrantids: early January)
    const t = Astronomy.SearchSunLongitude(((target % 360) + 360) % 360, new Date(Date.UTC(y, 0, 1)), 366);
    peaks[y] = t ? t.date.toISOString().slice(0, 16) + "Z" : null;
  }
  return { code, name, start, end, ra, dec, v, zhr, peaks };
});
const out = path.join(root, "public/data/static/meteors.json");
fs.writeFileSync(out, JSON.stringify({ credit: "Meteor shower data: International Meteor Organization Working List; peaks computed with astronomy-engine", showers }));
console.log(showers.length, "showers,", fs.statSync(out).size, "bytes;", showers.find((s) => s.code === "PER").peaks[y0], showers.find((s) => s.code === "GEM").peaks[y0 + 1]);
