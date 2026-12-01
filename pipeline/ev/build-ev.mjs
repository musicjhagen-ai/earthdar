// EV charging stations from Open Charge Map (OCM) into 5-degree cell files the browser loads for the area on screen.
//   OCM_API_KEY=... node pipeline/ev/build-ev.mjs --out ev-out [--upload]
// STUB: NOT RUN. api.openchargemap.io/v3/poi answers 403 without a key (checked 2026-12-01); a free key comes from openchargemap.org (My Profile,
// "My Apps"). Put it in the GitHub secret OCM_API_KEY and run .github/workflows/ev.yml (weekly). Until then the layer shows "not published yet".
// License: OCM data from its own contributors (data provider 1) is CC BY 4.0; other providers have their own licenses. Only providers whose
// license text in /v3/referencedata says Creative Commons / open data / public domain / OGL are kept; everything else is dropped (ads stay safe).
// Output: manifest.json { t, n, cell: 5, ct: {connectorId: title}, op: {operatorId: title}, cells: ["x_y", ...] } and cells/{x}_{y}.json
//   with rows [lon, lat, maxKw, [connectorTypeId...], operatorId, ocmId, title], x = floor((lon+180)/5), y = floor((lat+90)/5).
import fs from "node:fs";
import path from "node:path";
import { execFile } from "node:child_process";
import { promisify } from "node:util";

const KEY = process.env.OCM_API_KEY;
if (!KEY) { console.error("OCM_API_KEY is not set (free key from openchargemap.org): nothing built"); process.exit(2); }
const OUT = path.resolve((process.argv.includes("--out") && process.argv[process.argv.indexOf("--out") + 1]) || "ev-out");
const API = "https://api.openchargemap.io/v3/";
const j = async (u) => { for (let i = 0; i < 4; i++) { const r = await fetch(u, { headers: { "X-API-Key": KEY, "user-agent": "earthdar.com EV layer" }, signal: AbortSignal.timeout(90000) }); if (r.ok) return r.json(); await new Promise((s) => setTimeout(s, 3000 * (i + 1))); } throw new Error("OCM failed: " + u); };

const ref = await j(API + "referencedata/?output=json");
const openProv = new Set((ref.DataProviders || []).filter((p) => /creative commons|cc[- ]by|open data|public domain|open government|ogl|odbl|odc/i.test((p.License || "") + " " + (p.Title || ""))).map((p) => p.ID));
console.log("providers kept: " + openProv.size + " of " + (ref.DataProviders || []).length);
const ct = {}, op = {};
for (const c of ref.ConnectionTypes || []) ct[c.ID] = c.Title;
for (const o of ref.Operators || []) op[o.ID] = o.Title;

const cells = new Map(); let after = 0, n = 0;
for (;;) {
  const rows = await j(API + "poi/?output=json&compact=true&verbose=false&maxresults=5000&sortby=id_asc&greaterthanid=" + after);
  if (!rows.length) break;
  for (const p of rows) {
    after = Math.max(after, p.ID);
    const a = p.AddressInfo; if (!a || !openProv.has(p.DataProviderID) || p.StatusTypeID === 100) continue;   // 100 = removed
    const x = Math.floor((a.Longitude + 180) / 5), y = Math.floor((a.Latitude + 90) / 5), k = x + "_" + y;
    const conns = p.Connections || [];
    if (!cells.has(k)) cells.set(k, []);
    cells.get(k).push([Math.round(a.Longitude * 1e4) / 1e4, Math.round(a.Latitude * 1e4) / 1e4, Math.max(0, ...conns.map((c) => c.PowerKW || 0)), [...new Set(conns.map((c) => c.ConnectionTypeID).filter(Boolean))], p.OperatorID || 0, p.ID, String(a.Title || "").slice(0, 60)]);
    n++;
  }
  console.log(n + " stations, last id " + after);
}
fs.mkdirSync(path.join(OUT, "cells"), { recursive: true });
for (const [k, rows] of cells) fs.writeFileSync(path.join(OUT, "cells", k + ".json"), JSON.stringify(rows));
fs.writeFileSync(path.join(OUT, "manifest.json"), JSON.stringify({ t: new Date().toISOString().replace(/\.\d+Z$/, "Z"), n, cell: 5, ct, op, cells: [...cells.keys()] }));
console.log("wrote " + cells.size + " cells, " + n + " stations");

if (process.argv.includes("--upload")) {
  const run = promisify(execFile), wr = (key, file, cache) => run(process.execPath, [path.resolve("node_modules/wrangler/bin/wrangler.js"), "r2", "object", "put", "earthdar-gfs/ev/" + key, "--file", file, "--content-type", "application/json", "--cache-control", cache, "--remote"]);
  const q = [...cells.keys()];
  await Promise.all(Array.from({ length: 6 }, async () => { while (q.length) { const k = q.shift(); await wr("cells/" + k + ".json", path.join(OUT, "cells", k + ".json"), "public, max-age=86400"); } }));
  await wr("manifest.json", path.join(OUT, "manifest.json"), "public, max-age=3600");
  console.log("uploaded to R2: ev/");
}
