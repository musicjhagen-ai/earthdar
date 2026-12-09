// Test of public/js/gtfsrt.js: encode a small GTFS-Realtime feed by hand and read it back.   node tools/gtfsrt.test.mjs
import fs from "node:fs";
import vm from "node:vm";
import path from "node:path";
import { fileURLToPath } from "node:url";
const ctx = { TextDecoder, DataView, Uint8Array, Math, isFinite, Number, Error };
vm.createContext(ctx);
vm.runInContext(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), "../public/js/gtfsrt.js"), "utf8"), ctx);
const G = ctx.GtfsRt;

const varint = (n) => { const o = []; while (n >= 128) { o.push((n % 128) | 128); n = Math.floor(n / 128); } o.push(n); return o; };
const key = (f, w) => varint(f * 8 + w);
const len = (f, bytes) => [...key(f, 2), ...varint(bytes.length), ...bytes];
const text = (f, s) => len(f, [...Buffer.from(s)]);
const f32 = (f, x) => { const b = Buffer.alloc(4); b.writeFloatLE(x); return [...key(f, 5), ...b]; };
const vint = (f, n) => [...key(f, 0), ...varint(n)];
const entity = (id, v) => len(2, [...text(1, id), ...len(4, v)]);

const v1 = [...len(1, [...text(1, "trip-9"), ...text(5, "R12"), ...vint(6, 1)]), ...len(2, [...f32(1, 59.9139), ...f32(2, 10.7522), ...f32(3, 90), ...f32(5, 12.5)]), ...vint(4, 2), ...vint(5, 1796800000), ...text(7, "S-44"), ...len(8, [...text(1, "veh-1"), ...text(2, "Line 12")]), ...vint(9, 2)];
const v2 = [...len(2, [...f32(1, -33.8688), ...f32(2, 151.2093)]), ...len(8, text(1, "b-77"))];
const v3 = [...len(2, [...f32(1, 0), ...f32(2, 0)])];   // 0,0: dropped
const feed = new Uint8Array([...len(1, [...text(1, "2.0"), ...vint(3, 1796800123)]), ...entity("e1", v1), ...entity("e2", v2), ...entity("e3", v3), ...len(2, [...text(1, "alert-only"), ...len(5, [])])]);

let failed = 0;
const check = (ok, what) => { console.log((ok ? "ok:   " : "FAIL: ") + what); if (!ok) failed++; };
const r = G.vehicles(feed), a = r.vehicles[0], b = r.vehicles[1];
check(r.time === 1796800123, "feed time " + r.time);
check(r.vehicles.length === 2, "two vehicles (0,0 and alerts dropped): " + r.vehicles.length);
check(Math.abs(a.lat - 59.9139) < 1e-4 && Math.abs(a.lon - 10.7522) < 1e-4, "position");
check(a.bearing === 90 && a.speed === 12.5, "bearing and speed");
check(a.id === "veh-1" && a.label === "Line 12" && a.trip === "trip-9" && a.route === "R12" && a.dir === 1, "ids, label, trip, route, direction");
check(a.time === 1796800000 && a.status === 2 && a.stop === "S-44" && a.occ === 2, "time, status, stop, occupancy");
check(b.id === "b-77" && Math.abs(b.lat + 33.8688) < 1e-4 && b.speed === null, "a vehicle with few fields");
console.log(failed ? failed + " FAILED" : "all passed");
process.exit(failed ? 1 : 0);
