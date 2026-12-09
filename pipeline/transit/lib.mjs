// Pure helpers of the transit builder (pipeline/transit/build-transit.mjs): a streaming quote-aware CSV reader, Douglas-Peucker, shape picking.
// Tested by tools/transit-build.test.mjs.

/** Split one CSV record (already joined if it spans lines) into fields. Handles "quoted, fields" and "" escapes. */
export function splitCsv(line) {
  if (line.indexOf('"') < 0) return line.split(",");
  const out = []; let cur = "", q = false;
  for (let i = 0; i < line.length; i++) {
    const c = line[i];
    if (q) { if (c === '"') { if (line[i + 1] === '"') { cur += '"'; i++; } else q = false; } else cur += c; }
    else if (c === '"') q = true;
    else if (c === ",") { out.push(cur); cur = ""; }
    else cur += c;
  }
  out.push(cur);
  return out;
}

const quotes = (s) => { let n = 0, i = -1; while ((i = s.indexOf('"', i + 1)) >= 0) n++; return n; };

/** Stream a readable (or any async iterable of Buffer/string) of CSV text; calls onRow(rowObjectByHeaderName) for every data row. Never holds more than one chunk plus one record. */
export async function readCsv(stream, onRow) {
  let header = null, tail = "", pending = "", first = true;
  const handle = (rec) => {
    if (rec === "" && !pending) return;
    const f = splitCsv(rec);
    if (!header) { header = f.map((h) => h.trim()); return; }
    const o = {};
    for (let i = 0; i < header.length; i++) o[header[i]] = f[i] === undefined ? "" : f[i];
    onRow(o);
  };
  const feed = (text, last) => {
    tail += text;
    let s = 0, i;
    while ((i = tail.indexOf("\n", s)) >= 0) {
      let line = tail.slice(s, i); s = i + 1;
      if (line.endsWith("\r")) line = line.slice(0, -1);
      if (pending) { line = pending + "\n" + line; pending = ""; }
      if (quotes(line) % 2) { pending = line; continue; }
      handle(line);
    }
    tail = tail.slice(s);
    if (last && (tail || pending)) { let line = pending ? pending + "\n" + tail : tail; if (line.endsWith("\r")) line = line.slice(0, -1); pending = ""; tail = ""; if (line) handle(line); }
  };
  const dec = new TextDecoder("utf-8");
  for await (const chunk of stream) {
    let t = typeof chunk === "string" ? chunk : dec.decode(chunk, { stream: true });
    if (first) { if (t.charCodeAt(0) === 0xfeff) t = t.slice(1); first = false; }
    feed(t, false);
  }
  feed(typeof stream === "string" ? "" : dec.decode(), true);
}

/** Douglas-Peucker on [[x,y]...], tolerance in the same unit as the coordinates. Iterative (no recursion depth limit). */
export function simplify(pts, tol) {
  const n = pts.length;
  if (n < 3 || !(tol > 0)) return pts.slice();
  const keep = new Uint8Array(n); keep[0] = keep[n - 1] = 1;
  const stack = [[0, n - 1]], t2 = tol * tol;
  while (stack.length) {
    const [a, b] = stack.pop();
    if (b <= a + 1) continue;
    const [ax, ay] = pts[a], [bx, by] = pts[b], dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
    let best = -1, bi = -1;
    for (let i = a + 1; i < b; i++) {
      const px = pts[i][0] - ax, py = pts[i][1] - ay;
      let d;
      if (l2 === 0) d = px * px + py * py;
      else { let u = (px * dx + py * dy) / l2; u = u < 0 ? 0 : u > 1 ? 1 : u; const ex = px - u * dx, ey = py - u * dy; d = ex * ex + ey * ey; }
      if (d > best) { best = d; bi = i; }
    }
    if (best > t2) { keep[bi] = 1; stack.push([a, bi], [bi, b]); }
  }
  return pts.filter((_, i) => keep[i]);
}

export const r4 = (x) => Math.round(Number(x) * 1e4) / 1e4;

/** Round to 4 decimals and drop consecutive duplicates. */
export function roundDedupe(pts) {
  const out = [];
  for (const p of pts) {
    const q = [r4(p[0]), r4(p[1])], l = out[out.length - 1];
    if (!l || l[0] !== q[0] || l[1] !== q[1]) out.push(q);
  }
  return out;
}

/** trips: iterable of {route_id, direction_id, shape_id}. Returns Map<route_id, string[]> with, per direction, the shape_id used by the most trips (ties: first seen). Order: direction first seen. */
export function pickShapes(trips) {
  const byRoute = new Map();   // route -> Map(dir -> Map(shape -> count))
  for (const t of trips) {
    const r = (t.route_id || "").trim(), s = (t.shape_id || "").trim();
    if (!r || !s) continue;
    const d = (t.direction_id || "").trim();
    if (!byRoute.has(r)) byRoute.set(r, new Map());
    const dm = byRoute.get(r);
    if (!dm.has(d)) dm.set(d, new Map());
    const sm = dm.get(d);
    sm.set(s, (sm.get(s) || 0) + 1);
  }
  const out = new Map();
  for (const [r, dm] of byRoute) {
    const picks = [];
    for (const sm of dm.values()) {
      let best = null, bn = 0;
      for (const [s, n] of sm) if (n > bn) { best = s; bn = n; }
      if (best && !picks.includes(best)) picks.push(best);
    }
    out.set(r, picks.slice(0, 2));
  }
  return out;
}

export const cleanColor = (c) => { c = String(c || "").trim().replace(/^#/, "").toLowerCase(); return /^[0-9a-f]{6}$/.test(c) ? c : ""; };
export const cap = (s, n = 60) => String(s || "").trim().slice(0, n);
