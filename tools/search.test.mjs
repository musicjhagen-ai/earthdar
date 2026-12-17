// Tests of public/js/site-search.js: the coordinate reader and the page ranking over the built index (run `npm run build` first).
// node tools/search.test.mjs
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const idx = JSON.parse(fs.readFileSync(path.join(root, "public/search-index.json"), "utf8"));
const ctx = { window: {}, document: { addEventListener() {} }, location: { pathname: "/" }, fetch: async () => ({ json: async () => idx }), console };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(root, "public/js/site-search.js"), "utf8"), ctx);
const S = ctx.window.EarthdarSearch;
await S.load();

let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok:   " : "FAIL: ") + what); if (!ok) failed++; };
const near = (c, lat, lon) => c && Math.abs(c.lat - lat) < 1e-3 && Math.abs(c.lon - lon) < 1e-3;

check(near(S.coords("40.7128, -74.006"), 40.7128, -74.006), "decimal pair with comma");
check(near(S.coords("40.7128 -74.006"), 40.7128, -74.006), "decimal pair with a space");
check(near(S.coords("40.7128N 74.006W"), 40.7128, -74.006), "hemisphere letters after");
check(near(S.coords("N 51.5 W 0.12"), 51.5, -0.12), "hemisphere letters before");
check(near(S.coords(`40°42'46"N 74°0'22"W`), 40.71278, -74.00611), "degrees, minutes, seconds");
check(near(S.coords("74.006W 40.7128N"), 40.7128, -74.006), "longitude first, by its letter");
check(near(S.coords("https://www.google.com/maps/@48.8584,2.2945,17z"), 48.8584, 2.2945), "a map link with @lat,lon");
check(near(S.coords("lat 35.68 lon 139.76"), 35.68, 139.76), "lat and lon words");
for (const q of ["london", "news", "90210", "route 66", "95, 200", "1984"]) check(S.coords(q) === null, "not a point: " + q);

const first = (q) => (S.find(q, 5)[0] || {}).u;
check(first("earthquake") === "/earthquakes", "earthquake opens the earthquake map, not Australia Radar");
check(first("earthquak") === "/earthquakes", "a typo still finds it");
check(first("hurricain") === "/hurricanes", "hurricain finds the hurricane tracker");
check(first("wildfires") === "/wildfires", "wildfires find the wildfire map");   // 2026-12-16: the site is cut to 22 maps (src/keep.js); the checks below name pages that stay
check(first("tropospheric ducting") === "/tropo-ducting", "a map by its two-word name");
check(first("the aurora map") === "/aurora", "stop words are ignored");
check(first("star map") === "/star-map", "tools are found");
check(S.find("hurricane", 5).length >= 1, "a word finds its pages");
check(S.find("xqzvj", 5).length === 0, "nonsense finds nothing");

console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
