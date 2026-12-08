// Pure helpers for build-energy.mjs (tested by tools/energy.test.mjs): fuel groups, CSV, distance, grouping.
export const FUELS = ["Coal", "Gas", "Oil", "Hydro", "Nuclear", "Wind", "Solar", "Biomass", "Geothermal", "Other"];
const F = Object.fromEntries(FUELS.map((n, i) => [n, i]));

// WRI Global Power Plant Database primary_fuel -> our fuel index (null = not a generating plant, left out)
const GPPD = { Coal: "Coal", Petcoke: "Coal", Gas: "Gas", Cogeneration: "Gas", Oil: "Oil", Hydro: "Hydro", "Wave and Tidal": "Hydro", Nuclear: "Nuclear", Wind: "Wind", Solar: "Solar", Biomass: "Biomass", Waste: "Biomass", Geothermal: "Geothermal", Other: "Other" };
export const fuelFromGppd = (s) => (GPPD[s] ? F[GPPD[s]] : null);

// EIA-860 energy source codes -> our fuel index (null = energy storage, left out)
const EIA = {};
const put = (names, codes) => codes.split(" ").forEach((c) => { EIA[c] = F[names]; });
put("Coal", "BIT SUB LIG ANT RC WC SGC PC");
put("Gas", "NG OG PG SGP");
put("Oil", "DFO RFO JF KER WO");
put("Hydro", "WAT");
put("Nuclear", "NUC");
put("Wind", "WND");
put("Solar", "SUN");
put("Biomass", "WDS WDL AB MSW OBG LFG OBS OBL BLQ SLW BIO");
put("Geothermal", "GEO");
put("Other", "WH PUR OTH H2 BFG TDF");
export const fuelFromEia = (code) => (code === "MWH" ? null : code in EIA ? EIA[code] : F.Other);

// CSV (RFC 4180 quoting) as an iterator of rows
export function* csvRows(t) {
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

export const r3 = (x) => Math.round(x * 1000) / 1000;
export const r1 = (x) => Math.round(x * 10) / 10;
export function km(lat1, lon1, lat2, lon2) {
  const R = Math.PI / 180, a = Math.sin(((lat2 - lat1) * R) / 2) ** 2 + Math.cos(lat1 * R) * Math.cos(lat2 * R) * Math.sin(((lon2 - lon1) * R) / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(a));
}
// the string table of a file: id 0 is "" (no value)
export function table() {
  const list = [""], at = new Map([["", 0]]);
  return { list, id(s) { s = String(s || "").replace(/\s+/g, " ").trim(); if (!at.has(s)) { at.set(s, list.length); list.push(s); } return at.get(s); } };
}
export const clean = (s, n = 70) => String(s || "").replace(/\s+/g, " ").trim().slice(0, n);
export const median = (a) => { const s = a.slice().sort((x, y) => x - y); return s.length ? s[s.length >> 1] : 0; };
// the most common value of a list ("" when empty)
export function mode(a) { const c = {}; let best = "", n = 0; for (const x of a) { if (!x) continue; c[x] = (c[x] || 0) + 1; if (c[x] > n) { n = c[x]; best = x; } } return best; }
// Wikidata date string ("1982-01-01T00:00:00Z") -> year (0 when none)
export const yearOf = (s) => { const m = /^(-?\d{4})/.exec(s || ""); return m ? +m[1] : 0; };
// Wikidata "Point(lon lat)" -> [lat, lon] | null
export function wktPoint(s) { const m = /Point\(\s*(-?[\d.]+)\s+(-?[\d.]+)\s*\)/.exec(s || ""); return m ? [+m[2], +m[1]] : null; }
// Wikidata state of use -> 0 operating, 1 under construction, 2 shut down, null = unknown or never built
export function wikidataStatus(label, ended) {
  const s = String(label || "").toLowerCase();
  if (s === "in use" || s === "in partial operation" || s === "starting up") return 0;
  if (s.includes("under construction")) return 1;
  if (s === "decommissioned" || s.includes("decommissioning") || s === "demolished" || s === "abandoned") return 2;
  if (!s && ended) return 2;
  return null;
}
