/* A minimal GTFS-Realtime reader: the vehicle positions of one feed (protobuf bytes) as plain objects. About 2 KB; no library.
   GtfsRt.vehicles(bytes) -> { time, vehicles: [{ id, label, lat, lon, bearing, speed, time, trip, route, dir, status, stop, occ }] }
   Field numbers are from the published gtfs-realtime.proto (FeedMessage, FeedEntity, VehiclePosition, TripDescriptor, Position, VehicleDescriptor).
   Used in the browser (the transit layer); Node loads it with vm (tools/gtfsrt.test.mjs, pipeline/transit) and reads globalThis.GtfsRt. */
(function () {
  "use strict";
  const td = typeof TextDecoder !== "undefined" ? new TextDecoder() : null;

  // calls fn(fieldNumber, wireType, value, start, end) for every field in buf[s..e): value is a number for varint and fixed fields, nothing for length-delimited (use start/end)
  function walk(buf, s, e, fn) {
    const dv = new DataView(buf.buffer, buf.byteOffset, buf.byteLength);
    let p = s;
    const varint = () => {
      let lo = 0, mul = 1, b;
      do { b = buf[p++]; lo += (b & 0x7f) * mul; mul *= 128; } while (b & 0x80 && p < e);
      return lo;   // exact up to 2^53, which holds every timestamp
    };
    while (p < e) {
      const key = varint(), f = Math.floor(key / 8), w = key % 8;
      if (w === 0) fn(f, w, varint());
      else if (w === 1) { fn(f, w, dv.getFloat64(p, true)); p += 8; }
      else if (w === 5) { fn(f, w, dv.getFloat32(p, true)); p += 4; }
      else if (w === 2) { const n = varint(); fn(f, w, undefined, p, p + n); p += n; }
      else throw new Error("unsupported wire type " + w);
    }
  }
  const str = (buf, s, e) => (td ? td.decode(buf.subarray(s, e)) : Buffer.from(buf.subarray(s, e)).toString("utf8"));

  function vehicle(buf, s, e) {
    const v = { id: "", label: "", lat: NaN, lon: NaN, bearing: null, speed: null, time: 0, trip: "", route: "", dir: null, status: null, stop: "", occ: null };
    walk(buf, s, e, (f, w, val, a, b) => {
      if (f === 1 && w === 2) walk(buf, a, b, (g, x, gv, c, d) => {           // TripDescriptor
        if (g === 1 && x === 2) v.trip = str(buf, c, d); else if (g === 5 && x === 2) v.route = str(buf, c, d); else if (g === 6 && x === 0) v.dir = gv;
      });
      else if (f === 2 && w === 2) walk(buf, a, b, (g, x, gv) => {            // Position
        if (g === 1) v.lat = gv; else if (g === 2) v.lon = gv; else if (g === 3) v.bearing = gv; else if (g === 5) v.speed = gv;
      });
      else if (f === 4 && w === 0) v.status = val;                            // current_status: 0 incoming, 1 stopped, 2 in transit
      else if (f === 5 && w === 0) v.time = val;
      else if (f === 7 && w === 2) v.stop = str(buf, a, b);
      else if (f === 8 && w === 2) walk(buf, a, b, (g, x, gv, c, d) => {      // VehicleDescriptor
        if (g === 1 && x === 2) v.id = str(buf, c, d); else if (g === 2 && x === 2) v.label = str(buf, c, d);
      });
      else if (f === 9 && w === 0) v.occ = val;
    });
    return v;
  }

  function vehicles(bytes) {
    const buf = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes), out = { time: 0, vehicles: [] };
    walk(buf, 0, buf.length, (f, w, val, a, b) => {
      if (f === 1 && w === 2) walk(buf, a, b, (g, x, gv) => { if (g === 3 && x === 0) out.time = gv; });   // FeedHeader.timestamp
      else if (f === 2 && w === 2) {                                                                        // FeedEntity
        let ent = null;
        walk(buf, a, b, (g, x, gv, c, d) => { if (g === 4 && x === 2) ent = vehicle(buf, c, d); });
        if (ent && isFinite(ent.lat) && isFinite(ent.lon) && !(ent.lat === 0 && ent.lon === 0)) { if (!ent.id) ent.id = ent.trip || ent.label; out.vehicles.push(ent); }
      }
    });
    return out;
  }

  (typeof self !== "undefined" ? self : globalThis).GtfsRt = { vehicles };
})();
