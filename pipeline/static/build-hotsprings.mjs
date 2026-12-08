// Hot springs of the United States: the NOAA NCEI "Thermal Springs List for the United States" (1,661 springs: name, state, position, maximum surface temperature).
// A US government work (public domain). NCEI retired its own copy in May 2025; this reads the copy kept by the Caltech Data repository (record 421cf-rah98,
// marked public domain there, md5 e00595197325c6db6732d01a6b0b26cb), which is the NCEI spreadsheet unchanged.
// -> public/data/static/hot-springs.json  { credit, built, fields: [name, lat, lon, state, tempF, tempC, class], rows }
//    class = "B" boiling, "H" hot, "W" warm when the source gives a letter instead of a number
//   node pipeline/static/build-hotsprings.mjs     (the download is cached in ~/.cache/earthdar-build, outside the repo; delete it to refresh)
import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { fileURLToPath } from "node:url";
import { download, xlsxRows, parseSprings } from "./outdoors-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const buf = await download("ncei-thermal-springs.xlsx", "https://data.caltech.edu/api/records/421cf-rah98/files/NCEI-thermal-springs.xlsx/content");
const md5 = crypto.createHash("md5").update(buf).digest("hex");
if (md5 !== "e00595197325c6db6732d01a6b0b26cb") console.warn("WARNING: the spreadsheet is not the one that was checked (md5 " + md5 + ")");
const rows = parseSprings(xlsxRows(buf));
if (rows.length < 1600) throw new Error("only " + rows.length + " springs: the sheet changed");
rows.sort((a, b) => a[3].localeCompare(b[3]) || a[0].localeCompare(b[0]));
const out = path.join(root, "public/data/static/hot-springs.json");
fs.writeFileSync(out, JSON.stringify({ credit: "NOAA National Centers for Environmental Information, Thermal Springs List for the United States (public domain)", built: new Date().toISOString().slice(0, 10), fields: ["name", "lat", "lon", "state", "tempF", "tempC", "class"], rows }));
const st = {}; rows.forEach((r) => { st[r[3]] = (st[r[3]] || 0) + 1; });
console.log(rows.length, "springs,", Object.keys(st).length, "states,", rows.filter((r) => r[4] !== null).length, "with a temperature,", fs.statSync(out).size, "bytes");
