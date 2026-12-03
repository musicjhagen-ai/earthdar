/* Web push alerts: the Worker only STORES subscriptions; the sending runs in a GitHub Action (pipeline/push/send-push.mjs, after the events build).
     POST   /api/push   { endpoint, keys: { p256dh, auth }, c: { storms, quakes, aurora }, lat?, lon? }   save or update one browser's alerts
     DELETE /api/push   { endpoint }                                                                     remove it
   Stored in R2 earthdar-gfs under push/subs/<id>.json (id = first 32 hex of SHA-256 of the endpoint; no lifecycle rule matches push/):
     { v: 1, endpoint, keys, c, lat, lon, created, at }. Location: whole degrees (about 100 km) from Cloudflare's view of the request (the same as
   /api/geo), or the rounded lat/lon the page sends when that is missing (local development). No IP, no city, nothing else.
   Guards: same-origin POST/DELETE only, body at most 4 KB, endpoint must be https on a known push service, keys shaped right, at most 12 changes
   per IP hash per 10 minutes (Cache API counter, per data center), and new subscriptions stop at 20,000 (push/meta.json, written by the sender).
   Cost: one Worker request and one or two R2 operations per change; nothing runs on page views. */

const MAX_SUBS = 20000, MAX_BODY = 4096, RATE = 12, RATE_WINDOW = 600;
const HOSTS = /(^|\.)(fcm\.googleapis\.com|android\.googleapis\.com|updates\.push\.services\.mozilla\.com|push\.services\.mozilla\.com|push\.apple\.com|notify\.windows\.com)$/;
const P256 = /^[A-Za-z0-9_-]{86,88}={0,2}$/, AUTH = /^[A-Za-z0-9_-]{21,24}={0,2}$/;
const CHOICES = ["storms", "quakes", "aurora"];

const reply = (body, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store", "x-content-type-options": "nosniff" } });
const hex = (buf) => Array.from(new Uint8Array(buf), (b) => b.toString(16).padStart(2, "0")).join("");
const sha = async (s) => hex(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s)));

export function validEndpoint(e) {
  if (typeof e !== "string" || e.length > 1024) return false;
  let u; try { u = new URL(e); } catch (x) { return false; }
  return u.protocol === "https:" && !u.port && HOSTS.test(u.hostname);
}
export const subId = async (endpoint) => (await sha(endpoint)).slice(0, 32);

/** a small per-IP counter in the Cache API (free, per data center); true when the request may go on */
async function rateOk(request, ip) {
  if (typeof caches === "undefined" || !caches.default) return true;
  const slot = Math.floor(Date.now() / 1000 / RATE_WINDOW);
  const key = new Request(new URL("/__rl/push/" + (await sha("push|" + ip)).slice(0, 24) + "/" + slot, request.url).toString());
  const hit = await caches.default.match(key);
  const n = hit ? Number(await hit.text()) || 0 : 0;
  if (n >= RATE) return false;
  await caches.default.put(key, new Response(String(n + 1), { headers: { "cache-control": "max-age=" + RATE_WINDOW } }));
  return true;
}

export async function pushRoute(request, env) {
  const url = new URL(request.url);
  if (request.method !== "POST" && request.method !== "DELETE") return reply({ error: "POST or DELETE" }, 405);
  if (request.headers.get("origin") !== url.origin) return reply({ error: "Forbidden" }, 403);
  const sfs = request.headers.get("sec-fetch-site");
  if (sfs && sfs !== "same-origin") return reply({ error: "Forbidden" }, 403);
  if (!env.GFS) return reply({ error: "Not available" }, 503);
  const text = await request.text();
  if (text.length > MAX_BODY) return reply({ error: "Too large" }, 413);
  let b; try { b = JSON.parse(text); } catch (e) { return reply({ error: "Bad request" }, 400); }
  if (!b || typeof b !== "object" || !validEndpoint(b.endpoint)) return reply({ error: "Bad endpoint" }, 400);
  if (!(await rateOk(request, request.headers.get("cf-connecting-ip") || "local"))) return reply({ error: "Too many changes" }, 429);
  const id = await subId(b.endpoint), key = "push/subs/" + id + ".json";

  if (request.method === "DELETE") { await env.GFS.delete(key); return reply({ ok: true }); }

  const k = b.keys || {};
  if (!P256.test(k.p256dh || "") || !AUTH.test(k.auth || "")) return reply({ error: "Bad keys" }, 400);
  const c = {}; for (const x of CHOICES) c[x] = b.c && b.c[x] === true;
  if (!CHOICES.some((x) => c[x])) return reply({ error: "Pick an alert" }, 400);
  const cf = request.cf || {};
  let lat = Math.round(parseFloat(cf.latitude)), lon = Math.round(parseFloat(cf.longitude));
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) { lat = Math.round(Number(b.lat)); lon = Math.round(Number(b.lon)); }
  if (!Number.isFinite(lat) || !Number.isFinite(lon) || Math.abs(lat) > 90 || Math.abs(lon) > 180) return reply({ error: "No location" }, 400);

  const old = await env.GFS.get(key);
  let created = null;
  if (old) { try { created = (await old.json()).created || null; } catch (e) { /* rewrite it */ } }
  else {
    const meta = await env.GFS.get("push/meta.json");
    let count = 0; if (meta) { try { count = (await meta.json()).count || 0; } catch (e) { /* none */ } }
    if (count >= MAX_SUBS) return reply({ error: "Full" }, 503);
  }
  const now = new Date().toISOString();
  await env.GFS.put(key, JSON.stringify({ v: 1, endpoint: b.endpoint, keys: { p256dh: k.p256dh, auth: k.auth }, c, lat, lon, created: created || now, at: now }), { httpMetadata: { contentType: "application/json" } });
  return reply({ ok: true, lat, lon });
}
