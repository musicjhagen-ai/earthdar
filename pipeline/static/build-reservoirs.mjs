// California reservoir storage from the California Data Exchange Center (CDEC, California Department of Water Resources; public data, no key)
//   report   https://cdec.water.ca.gov/reportapp/javareports?name=RES   (reservoir names, station ids, capacity and the average storage for the date)
//   storage  https://cdec.water.ca.gov/dynamicapp/req/JSONDataServlet   (daily storage, sensor 15, last 14 days; the newest real value of each station is used)
//   places   https://cdec.water.ca.gov/dynamicapp/staMeta?station_id=XXX (latitude and longitude)
// -> public/data/static/reservoirs.json  { credit, url, built, asOf, fields, rows }
//   row = [id, name, river basin, lon, lat, capacity AF, storage AF, date of the storage (YYYY-MM-DD), average storage AF for that date or null, storage 7 days earlier or null]
//   The storage is the reported figure; nothing is estimated. Reservoirs with no capacity or no storage reading in 14 days are left out.
//   node pipeline/static/build-reservoirs.mjs     (downloads are cached in ~/.cache/earthdar-build; delete reservoirs-* there to refresh)
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { parseReport, parseMeta, pickReadings } from "./waterclimate-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cache = path.join(os.homedir(), ".cache", "earthdar-build");
fs.mkdirSync(cache, { recursive: true });
async function get(name, url, fresh) {
  const f = path.join(cache, name);
  if (!fresh && fs.existsSync(f)) return fs.readFileSync(f, "utf8");
  const r = await fetch(url);
  if (!r.ok) throw new Error(name + " " + r.status);
  const t = await r.text();
  fs.writeFileSync(f, t);
  return t;
}
const today = new Date().toISOString().slice(0, 10);
const rep = parseReport(await get("reservoirs-report-" + today + ".html", "https://cdec.water.ca.gov/reportapp/javareports?name=RES"));
if (rep.rows.length < 40) throw new Error("report has only " + rep.rows.length + " reservoirs");
const day = (d) => d.toISOString().slice(0, 10);
const end = new Date(), start = new Date(Date.now() - 14 * 864e5);
const ids = rep.rows.map((r) => r.id);
const series = JSON.parse(await get("reservoirs-storage-" + today + ".json", "https://cdec.water.ca.gov/dynamicapp/req/JSONDataServlet?Stations=" + ids.join(",") + "&SensorNums=15&dur_code=D&Start=" + day(start) + "&End=" + day(new Date(end.getTime() + 864e5))));
const rows = [];
for (const r of rep.rows) {
  if (!r.capacity) continue;
  const meta = parseMeta(await get("reservoirs-meta-" + r.id + ".html", "https://cdec.water.ca.gov/dynamicapp/staMeta?station_id=" + r.id));
  if (!meta) { console.warn("no place for " + r.id); continue; }
  const rd = pickReadings(series.filter((x) => x.stationId === r.id));
  if (!rd) continue;
  rows.push([r.id, r.name, r.basin, meta.lon, meta.lat, r.capacity, rd.value, rd.date, rd.date === rep.date ? r.avg : null, rd.weekAgo]);
}
rows.sort((a, b) => b[5] - a[5]);
const asOf = rows.map((r) => r[7]).sort().pop();
const out = { credit: "California Department of Water Resources, California Data Exchange Center", url: "https://cdec.water.ca.gov", built: today, asOf, reportDate: rep.date,
  fields: ["id", "name", "basin", "lon", "lat", "capacityAF", "storageAF", "date", "avgAF", "weekAgoAF"], rows };
fs.writeFileSync(path.join(root, "public/data/static/reservoirs.json"), JSON.stringify(out));
console.log(rows.length + " reservoirs, as of " + asOf + ", " + (JSON.stringify(out).length / 1024).toFixed(0) + " KB");
