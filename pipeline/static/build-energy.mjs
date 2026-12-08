// Energy maps (Power Plants, Nuclear Plants, Wind Farms, Solar Farms): builds the static data files in public/data/static/
//   energy-plants-us.json    US power plants, EIA Form 860 (2025 release; US government, public domain): one row per plant
//   energy-world.json        power plants outside the US that are not wind, solar or nuclear: WRI Global Power Plant Database v1.3 (CC BY 4.0, data of 2021)
//   energy-world-wind.json   wind farms outside the US (same database)
//   energy-world-solar.json  solar farms outside the US (same database)
//   energy-wind-us.json      US wind projects: USGS US Wind Turbine Database v9.1 (public domain), one row per project, owner from EIA-860
//   energy-solar-us.json     US large-scale solar: USGS/LBNL Large-Scale Solar PV Database v4.0 (public domain), owner from EIA-860
//   energy-nuclear.json      nuclear plants worldwide with status (0 operating, 1 under construction, 2 shut down): US from EIA-860,
//                            elsewhere the WRI database with status from Wikidata (CC0)
// Plant rows (plants-us, world*):  [name, lat, lon, mw, fuel, year, owner, country, state]   (owner and country are ids in the file's `owners` / `countries`, 0 = none; fuel = index in `fuels`)
// Wind US:   [name, lat, lon, mw, year, owner, state, turbines, hub_height_m, manufacturer, offshore]
// Solar US:  [name, lat, lon, mw_ac, year, owner, state, mw_dc, technology, mounting, area_acres]   (technology and mounting are ids in `words`)
// Nuclear:   [name, lat, lon, mw, status, year, owner, country, state, units, closed_year]
// Downloads are cached in ~/.cache/earthdar-build/energy (outside the repo; delete the folder to refresh):  node pipeline/static/build-energy.mjs
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zipEntries, readXlsx } from "./xlsx-lite.mjs";
import { FUELS, fuelFromGppd, fuelFromEia, csvRows, r1, r3, km, table, clean, median, mode, yearOf, wktPoint, wikidataStatus } from "./energy-lib.mjs";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const cache = path.join(os.homedir(), ".cache", "earthdar-build", "energy");
fs.mkdirSync(cache, { recursive: true });
const UA = { "User-Agent": "Mozilla/5.0 (compatible; earthdar-build/1.0; static map data)" };
async function download(name, url, opts = {}) {
  const f = path.join(cache, name);
  if (!fs.existsSync(f)) {
    const res = await fetch(url, { headers: Object.assign({}, UA, opts.headers) });
    if (!res.ok) throw new Error(name + ": " + res.status);
    fs.writeFileSync(f, Buffer.from(await res.arrayBuffer()));
  }
  return fs.readFileSync(f);
}
const built = new Date().toISOString().slice(0, 10);
const write = (name, obj) => { const out = path.join(root, "public/data/static", name); fs.writeFileSync(out, JSON.stringify(Object.assign({ built }, obj))); console.log(name.padEnd(24), String(obj.rows.length).padStart(6), "rows", String(fs.statSync(out).size).padStart(8), "bytes"); };
const head = (rows, key) => { const i = rows.findIndex((r) => r.includes(key)); return { rows: rows.slice(i + 1).filter((r) => r.length > 5), h: Object.fromEntries(rows[i].map((n, k) => [n, k])) }; };

// ---------- EIA-860 (US) ----------
const eiaZip = zipEntries(await download("eia860-2025.zip", "https://www.eia.gov/electricity/data/eia860/xls/eia8602025.zip"));
const plantSheet = head(readXlsx(eiaZip.get("2___Plant_Y2025.xlsx").get()).Plant, "Plant Code");
const gens = readXlsx(eiaZip.get("3_1_Generator_Y2025.xlsx").get());
const plant = new Map();   // plant code -> { name, lat, lon, state, owner }
for (const r of plantSheet.rows) { const h = plantSheet.h, lat = Number(r[h.Latitude]), lon = Number(r[h.Longitude]); if (lat && lon) plant.set(r[h["Plant Code"]], { name: clean(r[h["Plant Name"]]), lat, lon, state: r[h.State], owner: clean(r[h["Utility Name"]], 80) }); }
const OPERATING = new Set(["OP", "SB", "OS", "OA"]);   // operating, standby, out of service (temporarily or not)
const unitRows = (sheet) => { const s = head(gens[sheet], "Plant Code"); return s.rows.map((r) => ({ code: r[s.h["Plant Code"]], mw: Number(r[s.h["Nameplate Capacity (MW)"]]) || 0, src: r[s.h["Energy Source 1"]], tech: r[s.h.Technology], status: r[s.h.Status],
  year: Number(r[s.h["Operating Year"]]) || 0, retired: Number(r[s.h["Retirement Year"]]) || 0, cur: Number(r[s.h["Current Year"]]) || 0 })); };
const operable = unitRows("Operable").filter((u) => OPERATING.has(u.status) && fuelFromEia(u.src) !== null && u.tech !== "Batteries" && u.tech !== "Flywheels");
const byPlant = new Map();
for (const u of operable) { if (!byPlant.has(u.code)) byPlant.set(u.code, []); byPlant.get(u.code).push(u); }

{ // all US plants
  const owners = table(), rows = [];
  for (const [code, us] of byPlant) {
    const p = plant.get(code); if (!p) continue;
    const mw = {}; us.forEach((u) => { const f = fuelFromEia(u.src); mw[f] = (mw[f] || 0) + u.mw; });
    const fuel = +Object.keys(mw).sort((a, b) => mw[b] - mw[a])[0], total = us.reduce((s, u) => s + u.mw, 0);
    if (total < 1) continue;
    const years = us.map((u) => u.year).filter(Boolean);
    rows.push([p.name, r3(p.lat), r3(p.lon), r1(total), fuel, years.length ? Math.min(...years) : 0, owners.id(p.owner), 1, p.state]);
  }
  rows.sort((a, b) => b[3] - a[3]);
  write("energy-plants-us.json", { credit: "US Energy Information Administration, Form EIA-860 (2025 release; public domain)", fuels: FUELS, owners: owners.list, countries: ["", "United States"], fields: ["name", "lat", "lon", "mw", "fuel", "year", "owner", "country", "state"], rows });
}

// ---------- WRI Global Power Plant Database (everywhere but the US) ----------
const zipG = zipEntries(await download("gppd-v1.3.zip", "https://wri-dataportal-prod.s3.amazonaws.com/manual/global_power_plant_database_v_1_3.zip"));
const gp = csvRows(zipG.get("global_power_plant_database.csv").get().toString("utf8")), gh = gp.next().value, gi = (n) => gh.indexOf(n);
const G = { cc3: gi("country"), cc: gi("country_long"), name: gi("name"), mw: gi("capacity_mw"), lat: gi("latitude"), lon: gi("longitude"), fuel: gi("primary_fuel"), year: gi("commissioning_year"), owner: gi("owner") };
const world = [];
for (const f of gp) {
  if (f.length < gh.length - 2 || f[G.cc3] === "USA") continue;
  const fuel = fuelFromGppd(f[G.fuel]), mw = Number(f[G.mw]), lat = Number(f[G.lat]), lon = Number(f[G.lon]);
  if (fuel === null || !(mw > 0) || !isFinite(lat) || !isFinite(lon)) continue;
  world.push({ name: clean(f[G.name]), lat, lon, mw, fuel, year: Math.round(Number(f[G.year])) || 0, owner: clean(f[G.owner], 80), country: f[G.cc] });
}
function writeWorld(file, list, credit) {
  const owners = table(), countries = table();
  const rows = list.sort((a, b) => b.mw - a.mw).map((p) => [p.name, r3(p.lat), r3(p.lon), r1(p.mw), p.fuel, p.year, owners.id(p.owner), countries.id(p.country), ""]);
  write(file, { credit, fuels: FUELS, owners: owners.list, countries: countries.list, fields: ["name", "lat", "lon", "mw", "fuel", "year", "owner", "country", "state"], rows });
}
const GP = "Global Power Plant Database v1.3 (WRI, CC BY 4.0; data of 2021)";
const W = FUELS.indexOf("Wind"), S = FUELS.indexOf("Solar"), N = FUELS.indexOf("Nuclear");
writeWorld("energy-world.json", world.filter((p) => ![W, S, N].includes(p.fuel)), GP);
writeWorld("energy-world-wind.json", world.filter((p) => p.fuel === W), GP);
writeWorld("energy-world-solar.json", world.filter((p) => p.fuel === S), GP);

// ---------- owners of US wind and solar projects: EIA plant code -> utility name ----------
const ownerOf = (id) => { const p = plant.get(id); return p ? p.owner : ""; };

// ---------- USGS US Wind Turbine Database ----------
{
  const zip = zipEntries(await download("uswtdb.zip", "https://energy.usgs.gov/uswtdb/assets/data/uswtdbCSV.zip"));
  const csv = [...zip.keys()].find((k) => k.endsWith(".csv")), it = csvRows(zip.get(csv).get().toString("utf8")), hd = it.next().value, at = (n) => hd.indexOf(n);
  const C = { eia: at("eia_id"), st: at("t_state"), name: at("p_name"), year: at("p_year"), n: at("p_tnum"), pcap: at("p_cap"), cap: at("t_cap"), manu: at("t_manu"), hh: at("t_hh"), off: at("t_offshore"), lon: at("xlong"), lat: at("ylat") };
  const groups = new Map();
  for (const f of it) {
    if (f.length < hd.length - 1) continue;
    const lat = Number(f[C.lat]), lon = Number(f[C.lon]); if (!lat || !lon) continue;
    const name = clean(f[C.name]) || "Unnamed wind project", key = [name, f[C.st], f[C.year], f[C.eia]].join("|");
    if (!groups.has(key)) groups.set(key, { name, st: f[C.st], year: Number(f[C.year]) || 0, eia: f[C.eia], pcap: Number(f[C.pcap]) || 0, caps: [], lat: [], lon: [], hh: [], manu: [], off: 0 });
    const g = groups.get(key); g.lat.push(lat); g.lon.push(lon); g.caps.push(Number(f[C.cap]) || 0); if (Number(f[C.hh]) > 0) g.hh.push(Number(f[C.hh])); g.manu.push(clean(f[C.manu], 30)); if (f[C.off] === "1") g.off = 1;
  }
  const owners = table(), rows = [];
  for (const g of groups.values()) {
    const sum = g.caps.reduce((s, x) => s + x, 0) / 1000, mw = g.pcap > 0 ? g.pcap : sum;
    if (!(mw > 0)) continue;
    rows.push([g.name, r3(median(g.lat)), r3(median(g.lon)), r1(mw), g.year, owners.id(ownerOf(g.eia)), g.st, g.lat.length, Math.round(median(g.hh)), mode(g.manu), g.off]);
  }
  rows.sort((a, b) => b[3] - a[3]);
  write("energy-wind-us.json", { credit: "US Wind Turbine Database v9.1 (USGS, American Clean Power Association, Lawrence Berkeley National Laboratory; public domain)", owners: owners.list, fields: ["name", "lat", "lon", "mw", "year", "owner", "state", "turbines", "hub_height_m", "manufacturer", "offshore"], rows });
}

// ---------- USGS / LBNL Large-Scale Solar PV Database ----------
{
  const zip = zipEntries(await download("uspvdb.zip", "https://energy.usgs.gov/uspvdb/assets/data/uspvdbCSV.zip"));
  const csv = [...zip.keys()].find((k) => k.endsWith(".csv")), it = csvRows(zip.get(csv).get().toString("utf8")), hd = it.next().value, at = (n) => hd.indexOf(n);
  const C = { eia: at("eia_id"), st: at("p_state"), name: at("p_name"), year: at("p_year"), ac: at("p_cap_ac"), dc: at("p_cap_dc"), tech: at("p_tech_pri"), sys: at("p_sys_type"), axis: at("p_axis"), area: at("p_area"), lon: at("xlong"), lat: at("ylat") };
  const owners = table(), words = table(), rows = [];
  for (const f of it) {
    if (f.length < hd.length - 1) continue;
    const lat = Number(f[C.lat]), lon = Number(f[C.lon]), ac = Number(f[C.ac]);
    if (!lat || !lon || !(ac > 0)) continue;
    const dc = Number(f[C.dc]), area = Number(f[C.area]);
    rows.push([clean(f[C.name]) || "Unnamed solar facility", r3(lat), r3(lon), r1(ac), Number(f[C.year]) || 0, owners.id(ownerOf(f[C.eia])), f[C.st], dc > 0 ? r1(dc) : 0, words.id(f[C.tech]), words.id(f[C.sys]), area > 0 ? Math.round(area / 4046.86) : 0]);
  }
  rows.sort((a, b) => b[3] - a[3]);
  write("energy-solar-us.json", { credit: "US Large-Scale Solar Photovoltaic Database v4.0 (USGS and Lawrence Berkeley National Laboratory; public domain)", owners: owners.list, words: words.list, fields: ["name", "lat", "lon", "mw_ac", "year", "owner", "state", "mw_dc", "technology", "mounting", "area_acres"], rows });
}

// ---------- nuclear plants ----------
{
  const owners = table(), countries = table(), out = [];
  // US: EIA-860 units of every status
  const nuc = (sheet) => unitRows(sheet).filter((u) => u.src === "NUC" && plant.has(u.code));
  const ops = nuc("Operable").filter((u) => OPERATING.has(u.status)), cons = nuc("Proposed").filter((u) => ["U", "V", "TS"].includes(u.status)), ret = nuc("Retired and Canceled").filter((u) => u.status === "RE");
  const grp = (list) => { const m = new Map(); list.forEach((u) => { if (!m.has(u.code)) m.set(u.code, []); m.get(u.code).push(u); }); return m; };
  const gOp = grp(ops), gCons = grp(cons), gRet = grp(ret);
  const addUS = (code, us, status) => {
    const p = plant.get(code), years = us.map((u) => u.year).filter(Boolean);
    out.push({ name: p.name, lat: p.lat, lon: p.lon, mw: us.reduce((s, u) => s + u.mw, 0), status, year: years.length ? Math.min(...years) : 0, owner: p.owner, country: "United States", st: p.state, units: us.length, closed: status === 2 ? Math.max(...us.map((u) => u.retired), 0) : 0 });
  };
  for (const [c, us] of gOp) addUS(c, us, 0);
  for (const [c, us] of gCons) if (!gOp.has(c)) addUS(c, us, 1);
  for (const [c, us] of gRet) if (!gOp.has(c) && !gCons.has(c)) addUS(c, us, 2);
  const usCount = out.length;
  // elsewhere: the WRI database lists plants that operated in 2021; Wikidata (CC0) says which are shut down or being built, and adds plants the database lacks
  const base = world.filter((p) => p.fuel === N).map((p) => ({ name: p.name, lat: p.lat, lon: p.lon, mw: p.mw, status: 0, year: p.year, owner: p.owner, country: p.country, st: "", units: 0, closed: 0 }));
  const wd = csvRows((await download("wikidata-nuclear.csv", "https://query.wikidata.org/sparql?query=" + encodeURIComponent(fs.readFileSync(new URL("./energy-nuclear.rq", import.meta.url), "utf8")), { headers: { Accept: "text/csv" } })).toString("utf8"));
  const wh = wd.next().value, wi = (n) => wh.indexOf(n), seen = new Map();
  for (const f of wd) {
    if (f.length < wh.length) continue;
    const id = f[wi("p")], pt = wktPoint(f[wi("coord")]); if (!pt) continue;
    const state = f[wi("stateLabel")], ended = f[wi("closed")] || f[wi("diss")], cur = seen.get(id) || {};
    seen.set(id, { name: cur.name || clean(f[wi("pLabel")]), pt, cc: cur.cc || f[wi("cLabel")], op: cur.op || clean(f[wi("opLabel")], 80), mw: cur.mw || Number(f[wi("mw")]) || 0,
      year: cur.year || yearOf(f[wi("open")]) || yearOf(f[wi("inc")]), ended: cur.ended || yearOf(ended), status: cur.status != null ? cur.status : wikidataStatus(state, ended) });
  }
  let matched = 0, added = 0, changed = 0;
  const NAMES = { "People's Republic of China": "China", "Czechia": "Czech Republic", "Republic of Korea": "South Korea", "Russian Federation": "Russia" };
  for (const w of seen.values()) {
    if (!w.cc || w.cc === "United States" || /^Q[0-9]+$/.test(w.name)) continue;   // the US comes from EIA-860; an item with no country or no label is skipped
    const near = base.filter((b) => km(w.pt[0], w.pt[1], b.lat, b.lon) < 6);   // every database entry on the same site (some countries list each unit)
    if (near.length) { matched++; for (const b of near) { if (w.status === 2 && b.status === 0) { b.status = 2; changed++; } if (!b.owner) b.owner = w.op; } }   // only "shut down" overrides: a site listed as "under construction" often still has units running
    else if (w.status !== null) { added++; base.push({ name: w.name, lat: w.pt[0], lon: w.pt[1], mw: w.mw, status: w.status, year: w.year, owner: w.op, country: NAMES[w.cc] || w.cc, st: "", units: 0, closed: w.status === 2 ? w.ended : 0, wd: true }); }
  }
  if (process.env.SHOW) console.log(base.filter((b) => b.wd).map((b) => b.name + " | " + b.country + " | " + b.status + " | " + b.mw).join(" ;; "));
  out.push(...base);
  const rows = out.map((p) => [p.name, r3(p.lat), r3(p.lon), r1(p.mw), p.status, p.year, owners.id(p.owner), countries.id(p.country), p.st, p.units, p.closed]).sort((a, b) => b[3] - a[3]);
  write("energy-nuclear.json", { credit: "US: EIA Form 860 (public domain). Elsewhere: Global Power Plant Database v1.3 (WRI, CC BY 4.0) with status and added plants from Wikidata (CC0)", owners: owners.list, countries: countries.list, status: ["Operating", "Under construction", "Shut down"], fields: ["name", "lat", "lon", "mw", "status", "year", "owner", "country", "state", "units", "closed_year"], rows });
  const c = [0, 0, 0]; rows.forEach((r) => c[r[4]]++);
  console.log("nuclear: US", usCount, "| WRI", base.length - added, "| Wikidata matched", matched, "status changed", changed, "added", added, "| status counts operating/building/shut", c.join("/"));
}
