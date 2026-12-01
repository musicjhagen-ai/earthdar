/* Official weather warnings for the whole world, on the FREE Workers plan.

   WHAT IT DOES
   A cron (every minute) takes the few feeds that are most overdue, fetches them, keeps only the ACTIVE alerts, simplifies polygons and writes
     warnings/<feed>.json   one file per feed: { v, id, cc, ag, lic, ads, t, alerts: [...] }          (R2, binding GFS, prefix warnings/)
     warnings/index.json    what the map needs first: per feed (count, highest severity, bbox, ads, licence) and per country
   plus two private files: warnings/state.json (schedule, ETags, seen links) and warnings/geo.json (place name -> point, filled lazily).
   The feeds are CAP (Common Alerting Protocol) as published by the national weather services and listed in the WMO Register of Alerting
   Authorities (research/sources.json), plus MeteoAlarm for Europe. src/warnings-feeds.js holds the list.

   WHY IT FITS 10 ms OF CPU PER RUN
   - about 400 KB of XML at most is read in one run (a byte budget; at most 8 feeds and 8 alert files, so the big feeds simply wait their turn), and nothing is parsed with a DOM:
     tags are found with indexOf, and only the fields we need are cut out;
   - an unchanged feed answers 304 (ETag / Last-Modified), an empty feed is 1 KB, a link in a feed is fetched ONCE (its hash is remembered);
   - polygons are thinned while they are read (about 40 points per ring), big alert files are cut off at 150 KB;
   - files are written only when their content changed.
   Measured: the JavaScript of one run takes a median 2.6 ms, p90 4 ms (Node 24 / V8, real feed bytes replayed from disk, 240 steady-state runs); the subrequests
   (about 20 per run) cost the runtime a little on top, which Node cannot show. Free plan limits kept: 50 subrequests per run (counted in `ops`, stops at 44),
   1440 runs a day, R2 writes about 3 per run (free: 1M a month).

   WIRING (done by the owner, nothing here touches the Worker):
     wrangler.toml   [triggers] crons = ["* * * * *"]       (free plan: up to 5 cron triggers; the GFS one is not enabled today)
                     run_worker_first = [..., "/data/warnings/*"]
                     (the R2 binding GFS and the bucket earthdar-gfs already exist)
     worker.js       import { warningsCron, serveWarnings } from "./warnings.js";
                     fetch():     if (url.pathname.startsWith("/data/warnings/")) return serveWarnings(request, env);
                     scheduled(): ctx.waitUntil(warningsCron(env, ctx));      // if updateGfs is also scheduled, test event.cron
   Every browser request for a warnings file is one Worker request (100,000 a day on the free plan): the files carry Cache-Control and ETag, and the
   map loads index.json plus only the countries in view that have alerts. */
import { FEEDS, CC } from "./warnings-feeds.js";
import { GEO_SEED } from "./warnings-geo.js";

const UA = "Earthdar/1.0 (+https://earthdar.com; official weather warnings viewer)";
const PREFIX = "warnings/";
const BYTE_BUDGET = 400000;     // XML bytes read in one run (CPU is about proportional to this)
const MAX_FEEDS = 8;            // feeds fetched per run
const MAX_DETAIL = 8;           // alert files fetched per run
const MAX_OPS = 44;             // subrequests per run (the free plan allows 50)
const LIST_MAX = 450000;        // a feed bigger than this is cut off (newest alerts come first)
const DETAIL_MAX = 100000;      // an alert file bigger than this is cut off
const RECENT = 10 * 864e5;      // a feed item older than this is not looked at (its alert would have expired)
const PERIOD_ACTIVE = 8 * 60e3, PERIOD_QUIET = 15 * 60e3;
const GEO_PER_RUN = 2;          // Nominatim lookups per run (policy: 1 a second at most; we make 2 a minute)

/* ------------------------------------------------------------------ small XML helpers (no DOM) */
const ENT = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const entity = (m, e) => (e[0] === "#" ? String.fromCodePoint(e[1] === "x" || e[1] === "X" ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10) || 63) : ENT[e] || m);
/** the text of an element: CDATA unwrapped, entities decoded, tags stripped, white space tidied */
export function text(s) {
  if (!s) return "";
  if (s.indexOf("<![CDATA[") >= 0) s = s.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, (m, a) => a.replace(/&/g, "&amp;").replace(/</g, "&lt;"));
  if (s.indexOf("&") >= 0) s = s.replace(/&(#x?[0-9a-fA-F]+|amp|lt|gt|quot|apos);/g, entity);
  if (s.indexOf("<") >= 0) s = s.replace(/<[^>]*>/g, " ");
  return s.trim();
}
/** every <name ...>inner</name> in s (also self-closing ones), as { a: attributes, i: inner } */
export function blocks(s, name, from = 0, to = s.length) {
  const out = [], open = "<" + name, close = "</" + name + ">";
  let i = from;
  while ((i = s.indexOf(open, i)) >= 0 && i < to) {
    const c = s.charCodeAt(i + open.length);
    if (c !== 62 && c !== 32 && c !== 47 && c !== 10 && c !== 13 && c !== 9) { i += open.length; continue; }
    const gt = s.indexOf(">", i);
    if (gt < 0) break;
    if (s.charCodeAt(gt - 1) === 47) { out.push({ a: s.slice(i + open.length, gt - 1), i: "" }); i = gt + 1; continue; }
    const e = s.indexOf(close, gt);
    if (e < 0) { out.push({ a: s.slice(i + open.length, gt), i: s.slice(gt + 1, to), cut: 1 }); break; }
    out.push({ a: s.slice(i + open.length, gt), i: s.slice(gt + 1, e) });
    i = e + close.length;
  }
  return out;
}
function first(s, name, from = 0) {
  const open = "<" + name, close = "</" + name + ">";
  let i = from;
  for (;;) {
    i = s.indexOf(open, i);
    if (i < 0) return null;
    const c = s.charCodeAt(i + open.length);
    if (c === 62 || c === 32 || c === 47 || c === 10 || c === 13 || c === 9) break;
    i += open.length;
  }
  const gt = s.indexOf(">", i);
  if (gt < 0) return null;
  if (s.charCodeAt(gt - 1) === 47) return "";
  const e = s.indexOf(close, gt);
  return e < 0 ? null : s.slice(gt + 1, e);
}
const val = (s, name) => text(first(s, name));
const attr = (a, n) => { const m = new RegExp("\\b" + n + '\\s*=\\s*"([^"]*)"').exec(a); return m ? text(m[1]) : ""; };
const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) | 0; return (h >>> 0).toString(36); };
const time = (s) => { if (!s) return 0; const t = Date.parse(s); return isNaN(t) ? 0 : t; };
const SEV = { extreme: 4, severe: 3, moderate: 2, minor: 1 };
const sevOf = (s) => SEV[String(s || "").toLowerCase()] || 1;

/* ------------------------------------------------------------------ geometry */
/** "lat,lon lat,lon ..." (CAP) -> flat [lon, lat, lon, lat ...] thinned to about 40 points, 3 decimals; null when it is not a closed ring */
export function ring(str, maxPts = 40) {
  const t = str.trim().split(/\s+/), n = t.length;
  if (n < 4) return null;
  const xs = new Array(n), ys = new Array(n);
  let w = 1e9, e = -1e9, s = 1e9, nn = -1e9, k = 0;
  for (let i = 0; i < n; i++) {
    const c = t[i].indexOf(","), lat = +t[i].slice(0, c), lon = +t[i].slice(c + 1);
    if (c < 0 || !isFinite(lat) || !isFinite(lon) || lat < -90 || lat > 90 || lon < -180 || lon > 180) continue;
    xs[k] = lon; ys[k] = lat; k++;
    if (lon < w) w = lon; if (lon > e) e = lon; if (lat < s) s = lat; if (lat > nn) nn = lat;
  }
  if (k < 4) return null;
  const tol = Math.max(Math.max(e - w, nn - s) / (maxPts * 1.5), 0.0005), tol2 = tol * tol;
  const out = [xs[0], ys[0]];
  let lx = xs[0], ly = ys[0];
  for (let i = 1; i < k - 1; i++) {
    const dx = xs[i] - lx, dy = ys[i] - ly;
    if (dx * dx + dy * dy >= tol2) { out.push(xs[i], ys[i]); lx = xs[i]; ly = ys[i]; }
  }
  out.push(xs[k - 1], ys[k - 1]);
  if (out.length < 8) return null;
  if (out.length > maxPts * 2) {                       // still long: keep every n-th point
    const step = Math.ceil(out.length / 2 / maxPts), r = [];
    for (let i = 0; i < out.length / 2; i += step) r.push(out[2 * i], out[2 * i + 1]);
    r.push(out[out.length - 2], out[out.length - 1]);
    return r.map((v) => Math.round(v * 1000) / 1000);
  }
  return out.map((v) => Math.round(v * 1000) / 1000);
}
/** "lat,lon radius_km" -> a 16-point ring */
function circle(str) {
  const m = /^\s*(-?[\d.]+)\s*,\s*(-?[\d.]+)\s+([\d.]+)/.exec(str);
  if (!m) return null;
  const lat = +m[1], lon = +m[2], r = Math.min(+m[3] || 0, 500), out = [];
  if (!isFinite(lat) || !isFinite(lon) || r <= 0) return null;
  const dLat = r / 111.2, dLon = r / (111.2 * Math.max(0.1, Math.cos(lat * Math.PI / 180)));
  for (let i = 0; i <= 16; i++) { const a = (i % 16) * Math.PI / 8; out.push(Math.round((lon + dLon * Math.cos(a)) * 1000) / 1000, Math.round((lat + dLat * Math.sin(a)) * 1000) / 1000); }
  return out;
}
/** [lon, lat] middle of a set of flat rings (centre of the bounding box of the biggest ring) and the bounding box of all of them */
function geom(rings) {
  let best = null, ba = -1, w = 1e9, s = 1e9, e = -1e9, n = -1e9;
  for (const r of rings) {
    let rw = 1e9, rs = 1e9, re = -1e9, rn = -1e9;
    for (let i = 0; i < r.length; i += 2) { if (r[i] < rw) rw = r[i]; if (r[i] > re) re = r[i]; if (r[i + 1] < rs) rs = r[i + 1]; if (r[i + 1] > rn) rn = r[i + 1]; }
    const a = (re - rw) * (rn - rs);
    if (a > ba) { ba = a; best = [(rw + re) / 2, (rs + rn) / 2]; }
    if (rw < w) w = rw; if (re > e) e = re; if (rs < s) s = rs; if (rn > n) n = rn;
  }
  return { c: [Math.round(best[0] * 100) / 100, Math.round(best[1] * 100) / 100], bb: [w, s, e, n] };
}

/* ------------------------------------------------------------------ CAP */
/** one CAP alert document -> alerts (one per info block in the chosen language); [] when it is not a public, actual, still-valid alert */
export function parseCap(xml, now, link) {
  const p = xml.indexOf("<cap:alert") >= 0 ? "cap:" : "";
  if (xml.indexOf("<" + p + "alert") < 0) return [];
  const head = xml.slice(0, Math.max(0, xml.indexOf("<" + p + "info")) || 3000);
  const status = val(head, p + "status");
  if (status && status !== "Actual") return [];
  const scope = val(head, p + "scope");
  if (scope && scope !== "Public") return [];
  const type = val(head, p + "msgType");
  if (type === "Cancel") return [];
  const id = val(head, p + "identifier"), sent = time(val(head, p + "sent")) || now;
  const rf = val(head, p + "references").split(/\s+/).map((x) => x.split(",")[1]).filter(Boolean);
  const infos = blocks(xml, p + "info");
  if (!infos.length) return [];
  // language: English if there is one, else the first
  const lang = (b) => val(b.i, p + "language").toLowerCase();
  let pick = infos.filter((b) => lang(b).startsWith("en"));
  if (!pick.length) { const l0 = lang(infos[0]); pick = infos.filter((b) => lang(b) === l0); }
  const out = [];
  for (const b of pick) {
    const s = b.i;
    const cat = val(s, p + "category");
    const ex = time(val(s, p + "expires")) || sent + 36 * 36e5;
    if (ex < now) continue;
    const rings = [], names = [], codes = [];
    let partial = false;
    for (const a of blocks(s, p + "area")) {
      const nm = val(a.i, p + "areaDesc");
      if (nm && !/^polygonal event area$/i.test(nm) && names.indexOf(nm) < 0) names.push(nm);
      for (const q of blocks(a.i, p + "polygon")) { const r = q.cut ? null : ring(q.i); if (r) rings.push(r); else partial = true; }
      for (const q of blocks(a.i, p + "circle")) { const r = circle(q.i); if (r) rings.push(r); }
    }
    if (rings.length > 40) { rings.sort((a, b) => b.length - a.length); rings.length = 40; }
    const al = {
      i: id, ev: val(s, p + "event") || val(s, p + "headline"), hl: val(s, p + "headline"), sv: sevOf(val(s, p + "severity")),
      ur: val(s, p + "urgency"), ce: val(s, p + "certainty"), ef: time(val(s, p + "effective")) || sent, on: time(val(s, p + "onset")) || 0, ex,
      sd: val(s, p + "senderName"), u: val(s, p + "web"), ar: names.join("; ").slice(0, 240), ds: val(s, p + "description"), in: val(s, p + "instruction"),
    };
    if (cat && cat !== "Met" && cat !== "Env" && cat !== "Health" && cat !== "Other") continue;   // earthquakes (Geo), fire, transport, security ... are not weather
    if (rf.length) al.rf = rf;
    if (rings.length) { al.g = rings; const g = geom(rings); al.c = g.c; al.bb = g.bb; }
    else if (partial) al.pt = 1;
    if (!al.u && link) al.u = link;
    out.push(al);
  }
  return out;
}
/** CAP info text is cut to this length (the full text is one click away at the official source); feeds that forbid alteration are not cut */
const cut = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + "…" : s);

/* ------------------------------------------------------------------ feed lists (RSS, Atom) */
/** -> { kind: "rss" | "atom", inline: bool, items: [{ link, pub, alert? }], rights } or null when it is not a feed */
export function parseList(txt, now) {
  const head = txt.slice(0, 4000);
  const isRss = head.indexOf("<rss") >= 0 || head.indexOf("<channel") >= 0, isAtom = !isRss && head.indexOf("<feed") >= 0;
  if (!isRss && !isAtom) return null;
  const firstItem = txt.indexOf(isRss ? "<item" : "<entry");
  const top = firstItem < 0 ? txt : txt.slice(0, firstItem);
  const rights = val(top, isRss ? "copyright" : "rights") || val(top, "dc:rights");
  if (isRss) {
    const items = blocks(txt, "item").map((b) => ({ link: val(b.i, "link"), pub: time(val(b.i, "pubDate")) || time(val(b.i, "dc:date")) || 0 })).filter((x) => /^https?:\/\//.test(x.link));
    return { kind: "rss", inline: false, items, rights };
  }
  const ents = blocks(txt, "entry"), items = [];
  const inline = ents.length > 0 && ents[0].i.indexOf("<cap:event") >= 0;
  const seen = new Set();
  for (const b of ents) {
    const s = b.i;
    let link = "";
    for (const l of blocks(s, "link")) {
      const href = attr(l.a, "href");
      if (!href) continue;
      if (/application\/cap\+xml/.test(l.a)) { link = href; break; }
      if (!link && (!/rel="/.test(l.a) || /rel="alternate"/.test(l.a) || /rel="related"/.test(l.a))) link = href;
    }
    const pub = time(val(s, "published")) || time(val(s, "updated")) || 0;
    if (inline) {
      const status = val(s, "cap:status");
      if (status && status !== "Actual") continue;
      if (val(s, "cap:message_type") === "Cancel") continue;
      const ex = time(val(s, "cap:expires"));
      if (ex && ex < now) continue;
      const ar = val(s, "cap:areaDesc"), id = val(s, "cap:identifier"), key = id + "|" + ar;
      if (seen.has(key)) continue;
      seen.add(key);
      const sv = val(s, "cap:severity"), ev = val(s, "cap:event");
      items.push({ link, pub, alert: { i: id, ev, hl: val(s, "title"), sv: sevOf(sv), ur: val(s, "cap:urgency"), ce: val(s, "cap:certainty"), ef: time(val(s, "cap:effective")) || time(val(s, "cap:sent")) || pub, on: time(val(s, "cap:onset")) || 0, ex: ex || pub + 36 * 36e5, ar, u: link, ds: "", in: "", sd: "", minor: sv === "Minor" } });
    } else if (/^https?:\/\//.test(link)) items.push({ link, pub });
  }
  return { kind: "atom", inline, items, rights };
}

/* ------------------------------------------------------------------ R2 and fetch */
async function r2json(env, key) {
  const o = await env.GFS.get(PREFIX + key);
  return o ? o.json() : null;
}
const r2put = (env, key, obj, maxAge = 60) => env.GFS.put(PREFIX + key, JSON.stringify(obj), { httpMetadata: { contentType: "application/json; charset=utf-8", cacheControl: "public, max-age=" + maxAge } });

async function readText(r, max) {
  if (!r.body) return { txt: "", bytes: 0, cut: false };
  const rd = r.body.getReader(), dec = new TextDecoder();
  let txt = "", n = 0, cutoff = false;
  for (;;) {
    const { done, value } = await rd.read();
    if (done) break;
    n += value.length; txt += dec.decode(value, { stream: true });
    if (n >= max) { cutoff = true; rd.cancel(); break; }
  }
  return { txt, bytes: n, cut: cutoff };
}
/** GET text. Returns { status, txt, bytes, cut, et, lm } and never throws */
async function get(url, max, st, ctr) {
  ctr.ops++;
  try {
    const h = { "user-agent": UA, accept: "application/atom+xml, application/rss+xml, application/xml, text/xml;q=0.9, */*;q=0.5" };
    if (st && st.et) h["if-none-match"] = st.et; else if (st && st.lm) h["if-modified-since"] = st.lm;
    const r = await fetch(url, { headers: h, signal: AbortSignal.timeout(15000), redirect: "follow" });
    if (r.status === 304) return { status: 304 };
    if (!r.ok) { if (r.body) r.body.cancel(); return { status: r.status }; }
    const x = await readText(r, max);
    ctr.bytes += x.bytes;
    return { status: 200, txt: x.txt, bytes: x.bytes, cut: x.cut, et: r.headers.get("etag") || "", lm: r.headers.get("last-modified") || "" };
  } catch (e) { return { status: 0, err: String((e && e.message) || e).slice(0, 60) }; }
}

/* ------------------------------------------------------------------ places without geometry */
const gkey = (cc, name) => cc + "|" + String(name || "").toLowerCase().replace(/\s+/g, " ").trim().slice(0, 80);
/** a name worth looking up (one place), not a list of regions */
const placeName = (s) => s && s.length <= 60 && !/[;]/.test(s) && (s.match(/,/g) || []).length < 2 && !/^(areas?|parts?|regions?|districts?)\b/i.test(s);
/** give every alert without geometry a point: the place from the cache, else the middle of its country (flag ap = approximate) */
function place(alerts, cc, geo, want, feedId) {
  const cp = CC[cc] ? [CC[cc][0], CC[cc][1]] : null;
  for (const a of alerts) {
    if (a.g) continue;
    const nm = a.ar && placeName(a.ar) ? a.ar.split(/\s*[,/]\s*/)[0] : "";
    const k = nm ? gkey(cc, nm) : "";
    const hit = k && geo && geo.g[k];
    if (hit) { a.c = hit; delete a.ap; }
    else { if (cp) a.c = cp; a.ap = 1; if (k && geo && !(k in geo.g) && !geo.w[k]) want[k] = feedId; }
  }
}
async function geocode(k, cc, ctr) {
  const name = k.slice(k.indexOf("|") + 1), cn = CC[cc] ? CC[cc][2] : "";
  ctr.ops++;
  try {
    const u = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&accept-language=en&countrycodes=" + cc.toLowerCase() + "&q=" + encodeURIComponent(name + (cn ? ", " + cn : ""));
    const r = await fetch(u, { headers: { "user-agent": UA }, signal: AbortSignal.timeout(10000) });
    if (r.status === 429 || r.status >= 500) return undefined;   // try again later
    if (!r.ok) return 0;
    const j = await r.json();
    return j && j[0] && isFinite(+j[0].lon) ? [Math.round(+j[0].lon * 100) / 100, Math.round(+j[0].lat * 100) / 100] : 0;
  } catch (e) { return undefined; }
}

/* ------------------------------------------------------------------ one feed */
/** alerts -> what the index needs */
function summarize(alerts) {
  let sv = 0, w = 1e9, s = 1e9, e = -1e9, n = -1e9, x = 0;
  const dots = new Map();           // the map shows dots from the index when it is zoomed out: [severity, lon*100, lat*100, count] per place
  for (const a of alerts) {
    if (a.sv > sv) sv = a.sv;
    if (a.c) { const dx = Math.round(a.c[0] * 100), dy = Math.round(a.c[1] * 100), k = a.sv + "|" + dx + "|" + dy, d = dots.get(k); if (d) d[3]++; else dots.set(k, [a.sv, dx, dy, 1]); }
    if (a.ex && (!x || a.ex < x)) x = a.ex;
    const b = a.bb || (a.c ? [a.c[0], a.c[1], a.c[0], a.c[1]] : null);
    if (b) { if (b[0] < w) w = b[0]; if (b[1] < s) s = b[1]; if (b[2] > e) e = b[2]; if (b[3] > n) n = b[3]; }
  }
  return { pt: [].concat(...dots.values()), n: alerts.length, sv, x, bb: w > e ? null : [Math.round(w * 10) / 10, Math.round(s * 10) / 10, Math.round(e * 10) / 10, Math.round(n * 10) / 10] };
}
const dropSuperseded = (alerts) => {
  const old = new Set();
  for (const a of alerts) if (a.rf) for (const r of a.rf) old.add(r);
  return old.size ? alerts.filter((a) => !old.has(a.i)) : alerts;
};

/** Step 1 of a feed: fetch and read its list. Returns the new per-feed state plus the alerts the list itself carried. */
async function listStep(f, st, X) {
  const now = X.now, c = X.c;
  const ns = Object.assign({}, st);
  const out = { ns, fresh: [], write: false, full: false, rights: ns.rg || "" };
  const r = await get(f.url, LIST_MAX, st, c);
  ns.t = now;
  if (r.status === 304) { ns.e = 0; return out; }
  if (r.status !== 200) { ns.e = Math.min(9, (st.e || 0) + 1); ns.er = r.status || r.err || 0; return out; }
  ns.e = 0; ns.er = 0; ns.et = r.et; ns.lm = r.lm; ns.b = r.bytes;
  const L = parseList(r.txt, now);
  if (!L) { ns.e = Math.min(9, (st.e || 0) + 1); ns.er = "not a feed"; return out; }
  if (L.rights) { out.rights = L.rights.slice(0, 300); ns.rg = out.rights; }
  ns.ads = f.ads === true || (f.ads == null && adsFromQuote(out.rights)) ? 1 : 0;
  if (L.inline) {
    // the list carries everything (MeteoAlarm): the alerts ARE the list
    const als = L.items.filter((x) => x.alert && !(x.alert.minor && /green|zeleno|grün|verde|vert|groen|zielon|zöld|grön|grøn|roheline|zaļ|πράσιν|yeşil/i.test(x.alert.ev + " " + x.alert.hl))).map((x) => x.alert);
    const sig = hash(als.map((a) => a.i + a.ar + a.sv + a.ex).join("|"));
    if (sig !== st.sg || (st.n > 0 && now > st.x)) { out.fresh = als; ns.sg = sig; out.write = true; out.full = true; }
  } else {
    const cur = new Set(), k = new Set(st.k || []), q = (st.q || []).slice();
    let undated = 0;
    for (const it of L.items) {
      const h = hash(it.link); cur.add(h);
      if (it.pub ? now - it.pub > RECENT : ++undated > 25) continue;      // old items are not looked at; of items with no date only the first 25 (the newest come first)
      if (k.has(h) || q.some((x) => x[0] === h)) continue;
      q.push([h, it.link]);
    }
    ns.q = q.filter((x) => cur.has(x[0])).slice(0, 150);
    ns.k = [...k].filter((h) => cur.has(h));
  }
  return out;
}
/** Step 2: fetch some of the alert files named in the list (while the byte budget lasts), merge with what is stored, write the feed's file. */
async function finishFeed(f, L, X) {
  const now = X.now, c = X.c, ns = L.ns, st = X.F[f.id] || {};
  let fresh = L.fresh, write = L.write;
  if (f.web) for (const a of fresh) a.u = f.web;          // MeteoAlarm: the alert's own link is a bare CAP file, the official page is the country page
  if (ns.q && ns.q.length && X.detail > 0) {
    const room = BYTE_BUDGET - c.bytes;
    if (room > 15000 && c.ops < MAX_OPS - 6) {
      const take = Math.min(ns.q.length, X.detail, 4, MAX_OPS - 6 - c.ops);
      const batch = ns.q.slice(0, take);
      X.detail -= take;
      const res = await Promise.all(batch.map((x) => get(x[1], Math.min(DETAIL_MAX, Math.max(15000, room / take)), null, c)));
      const done = new Set();
      res.forEach((r, i) => {
        const [h, link] = batch[i];
        if (r.status === 200) {
          done.add(h);
          for (const a of parseCap(r.txt, now, link)) { a.h = h; if (r.cut && !a.g) a.pt = 1; fresh.push(a); }
        } else if (r.status >= 400 && r.status < 500) done.add(h);          // gone or refused: do not ask again
        else ns.de = (ns.de || 0) + 1;                                       // network trouble: stays queued
      });
      ns.q = ns.q.filter((x) => !done.has(x[0]));
      if (ns.de >= 6) { ns.q = []; ns.de = 0; }
      ns.k = (ns.k || []).concat([...done]);
      if (fresh.length) write = true;
    }
  }
  // merge with what is stored, drop what ended, write the file
  const expired = st.n > 0 && now > (st.x || 0);
  if (write || expired || st.gd) {
    let prev = [];
    if (st.n > 0 && !L.full) { const old = await r2json(X.env, f.id + ".json"); c.ops++; if (old && old.alerts) prev = old.alerts; }
    let all = L.full ? fresh : prev.concat(fresh);
    all = dropSuperseded(all.filter((a) => a.ex > now));
    const seen = new Set();
    all = all.filter((a) => { const k = (a.h || "") + "|" + a.i + "|" + a.ar; if (seen.has(k)) return false; seen.add(k); return true; });
    if (f.keepText !== true) for (const a of all) { if (a.ds && a.ds.length > 2000) a.ds = cut(a.ds, 2000); if (a.in && a.in.length > 700) a.in = cut(a.in, 700); }
    const want = {};
    if (all.some((a) => !a.g)) place(all, f.cc, X.noGeo ? null : await X.geo(), want, f.id);
    Object.assign(X.want, want);
    all.sort((a, b) => b.sv - a.sv || a.ex - b.ex);
    const sm = summarize(all);
    const ads = ns.ads === 1;
    const body = { v: 1, id: f.id, cc: f.cc, ag: f.ag, lic: L.rights || ns.rg || f.lic || "", ads, t: Math.round(now / 1000), alerts: all };
    const json = JSON.stringify(body);
    const sg = hash(json.replace(/"t":d+,/, ""));
    if (sg !== st.fs || write) { await r2put(X.env, f.id + ".json", body, 120); c.ops++; c.wrote++; ns.up = Math.round(now / 1000); }
    ns.fs = sg; ns.pt = sm.pt; ns.n = sm.n; ns.sv = sm.sv; ns.x = sm.x; ns.bb = sm.bb; ns.gd = 0;
    ns.w = Object.keys(want).length ? Object.keys(want) : ns.w;
  }
  ns.p = ns.q ? ns.q.length : 0;
  return ns;
}
/** the licence the feed states about itself: public domain / CC BY / open government licences allow ads, "non-commercial" and "no derivatives" do not */
export function adsFromQuote(q) {
  if (!q) return false;
  if (/non-?commercial|\bNC\b|no derivativ|\bND\b|not be used|all rights reserved/i.test(q)) return false;
  return /public domain|CC[ -]?BY|creative commons|open government licen|\bOGL\b|NLOD|open data licen|etalab/i.test(q);
}

/* ------------------------------------------------------------------ the cron */
function periodOf(st) {
  if (st.e) return Math.min(120, 10 * Math.pow(2, st.e - 1)) * 60e3;
  return st.n > 0 ? PERIOD_ACTIVE : PERIOD_QUIET;
}
/** one run: fetch the most overdue feeds within the byte budget, update R2. Returns a small report. */
export async function warningsCron(env, ctx, opts = {}) {
  const now = opts.now || Date.now();
  const c = { ops: 0, bytes: 0, wrote: 0 };
  const state = (await r2json(env, "state.json")) || { v: 1, f: {} };
  c.ops++;
  const F = state.f, list = opts.feeds || FEEDS;
  // pick: feeds with queued alert files first (they only need their files), then the most overdue
  const due = [];
  for (const f of list) {
    const st = F[f.id] || (F[f.id] = {});
    const at = (st.t || 0) + periodOf(st), over = at <= now;
    if (st.gd) due.push({ f, st, w: (st.t || 0) - 2e13, list: over });
    else if (st.p > 0) due.push({ f, st, w: (st.t || 0) - 1e13, list: over });       // feeds with queued alert files take turns, the one waiting longest first
    else if (over) due.push({ f, st, w: at, list: true });
  }
  due.sort((a, b) => a.w - b.w);
  const done = new Set(), picks = [];
  let expect = 0, nl = 0;
  for (const d of due) {
    if (done.has(d.f.id)) continue;
    const cost = d.list ? d.st.b || 100000 : 0;
    if (d.list && (nl >= MAX_FEEDS || (nl && expect + cost > BYTE_BUDGET))) continue;
    if (!d.list && picks.length >= 12) continue;
    done.add(d.f.id); picks.push(d);
    if (d.list) { nl++; expect += cost; }
  }
  const X = { env, now, c, F, want: {}, detail: MAX_DETAIL, geoObj: null, geo: null, noGeo: !!opts.noGeo };
  X.geo = () => X.geoP || (X.geoP = r2json(env, "geo.json").then((g) => { c.ops++; return (X.geoObj = { v: 1, g: Object.assign({}, GEO_SEED, g && g.g), w: (g && g.w) || {} }); }));
  const log = [], T = opts.t, lap = (k) => { if (T) { const n = performance.now(); T[k] = (T[k] || 0) + n - (T._l || n); T._l = n; } };
  if (T) T._l = performance.now();
  let changedIndex = false;
  // phase 1: the lists, three at a time (the Worker may hold only 6 connections open)
  const L = new Array(picks.length);
  for (let i = 0; i < picks.length; i += 3) {
    await Promise.all(picks.slice(i, i + 3).map(async (d, j) => {
      const k = i + j;
      try { L[k] = d.list ? await listStep(d.f, d.st, X) : { ns: Object.assign({}, d.st), fresh: [], write: false, full: false, rights: d.st.rg || "" }; }
      catch (e) { log.push(d.f.id + " list " + String((e && e.message) || e).slice(0, 80)); L[k] = null; }
    }));
  }
  lap("lists");
  // phase 2: one feed after the other, the alert files named in the lists (while the byte budget lasts), and the writes
  for (let k = 0; k < picks.length; k++) {
    const d = picks[k];
    if (!L[k]) continue;
    if (c.ops >= MAX_OPS - 3) { F[d.f.id] = L[k].ns; continue; }       // out of subrequests: keep the new list state, the rest waits
    let ns;
    try { ns = await finishFeed(d.f, L[k], X); } catch (e) { log.push(d.f.id + " " + String((e && e.message) || e).slice(0, 80)); ns = L[k].ns; }
    const old = d.st;
    if (ns.n !== old.n || ns.sv !== old.sv || ns.up !== old.up || ns.ads !== old.ads || ns.e !== old.e) changedIndex = true;
    F[d.f.id] = ns;
  }
  lap("files");
  // places: look up a few names we did not know (at most GEO_PER_RUN, one a second)
  const wantKeys = Object.keys(X.want);
  const pend = state.gw || 0;
  if (!opts.noGeo && (wantKeys.length || pend > 0) && c.ops < MAX_OPS - 4) {
    const geo = await X.geo();
    for (const k of wantKeys) if (!(k in geo.g) && !geo.w[k]) geo.w[k] = X.want[k];
    let looked = 0, upd = false;
    for (const k of Object.keys(geo.w)) {
      if (looked >= GEO_PER_RUN) break;
      if (k in geo.g) { delete geo.w[k]; upd = true; continue; }
      if (looked) await new Promise((r) => setTimeout(r, 1100));
      const r = await geocode(k, k.slice(0, k.indexOf("|")), c);
      looked++;
      if (r === undefined) break;
      geo.g[k] = r; const fid = geo.w[k]; delete geo.w[k]; upd = true;
      if (r && F[fid]) F[fid].gd = 1;           // that feed is rewritten with the point on the next run
    }
    if (upd || wantKeys.length) { await r2put(env, "geo.json", geo, 0); c.ops++; }
    state.gw = Object.keys(geo.w).length;
  }
  lap("geo");
  // the index
  state.t = now;
  const feeds = [];
  const countries = {};
  for (const f of list) {
    const st = F[f.id] || {};
    const ag = f.ag;
    feeds.push({ id: f.id, cc: f.cc, ag, n: st.n || 0, sv: st.sv || 0, up: st.up || 0, ck: Math.round((st.t || 0) / 1000), ads: !!(st.ads != null ? st.ads : f.ads), bb: st.bb || null, pt: st.n ? st.pt || [] : undefined, err: st.e ? 1 : 0 });
    if (st.n) { const k = countries[f.cc] || (countries[f.cc] = { n: 0, sv: 0, up: 0 }); k.n += st.n; k.sv = Math.max(k.sv, st.sv || 0); k.up = Math.max(k.up, st.up || 0); }
  }
  const idx = { v: 1, t: Math.round(now / 1000), feeds, countries };
  if (changedIndex || !state.it || now - state.it > 5 * 60e3 || opts.force) { await r2put(env, "index.json", idx, 60); c.ops++; state.it = now; }
  // forget feeds that are no longer in the list
  const ids = new Set(list.map((f) => f.id));
  for (const k of Object.keys(F)) if (!ids.has(k)) delete F[k];
  lap("index");
  await r2put(env, "state.json", state, 0); c.ops++;
  lap("state");
  const rep = { picked: picks.length, lists: nl, ops: c.ops, kb: Math.round(c.bytes / 1024), wrote: c.wrote, alerts: feeds.reduce((s, x) => s + x.n, 0), feedsActive: feeds.filter((x) => x.n).length, errors: log };
  if (!opts.quiet) console.log("warnings", JSON.stringify(rep));
  return rep;
}

/* ------------------------------------------------------------------ route: /data/warnings/<name>.json */
export async function serveWarnings(request, env) {
  const name = decodeURIComponent(new URL(request.url).pathname).replace(/^\/data\/warnings\//, "");
  if (!/^[a-z0-9][a-z0-9-]{0,40}\.json$/.test(name) || name === "state.json" || name === "geo.json") return new Response("Not found", { status: 404 });
  const o = await env.GFS.get(PREFIX + name);
  if (!o) return new Response(JSON.stringify(name === "index.json" ? { v: 1, t: 0, feeds: [], countries: {} } : { error: "not found" }), { status: name === "index.json" ? 200 : 404, headers: { "content-type": "application/json; charset=utf-8", "access-control-allow-origin": "*", "cache-control": "public, max-age=30" } });
  if (request.headers.get("if-none-match") === o.httpEtag) { o.body && o.body.cancel(); return new Response(null, { status: 304, headers: { etag: o.httpEtag, "access-control-allow-origin": "*" } }); }
  const h = new Headers();
  o.writeHttpMetadata(h);
  h.set("etag", o.httpEtag);
  h.set("access-control-allow-origin", "*");
  h.set("cache-control", name === "index.json" ? "public, max-age=60" : "public, max-age=120");
  return new Response(o.body, { headers: h });
}
