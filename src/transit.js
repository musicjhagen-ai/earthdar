// GET /api/transit/<feed id>: the vehicle positions of one live transit feed (src/transit-feeds.js), passed through as the original GTFS-Realtime bytes.
// The Worker only fetches and relays (most agency hosts send no CORS header); the browser decodes with public/js/gtfsrt.js. Several urls of one feed are
// joined in order (concatenated protobuf messages read as one). Cached 15 s at the edge; only feeds in the list can be asked for.
import { FEED_BY_ID } from "./transit-feeds.js";

const MAX_BYTES = 4 * 1024 * 1024;
const UA = "Mozilla/5.0 (compatible; transit-map/1.0)";

// a protobuf feed starts with a field key byte below 0x1c; base64 text is only letters, digits, + / = and white space
function isBase64(b) { const n = Math.min(b.length, 64); for (let i = 0; i < n; i++) { const c = b[i]; if (!((c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122) || c === 43 || c === 47 || c === 61 || c === 10 || c === 13)) return false; } return true; }

export async function transitRoute(url, request, ctx) {
  const id = decodeURIComponent(url.pathname.slice("/api/transit/".length));
  if (id === "feeds") return new Response(JSON.stringify([...FEED_BY_ID.values()].map(({ urls, static: st, ...f }) => f)), { headers: { "content-type": "application/json", "cache-control": "public, max-age=300" } });
  const feed = FEED_BY_ID.get(id);
  if (!feed || !feed.urls.length) return new Response("unknown feed", { status: 404 });
  const cache = caches.default, key = new Request(url.origin + "/api/transit/" + encodeURIComponent(id), { method: "GET" });
  const hit = await cache.match(key);
  if (hit) return hit;
  const parts = await Promise.all(feed.urls.map(async (u) => {
    const r = await fetch(u, { headers: { "user-agent": UA, accept: "application/x-protobuf, application/octet-stream, */*" }, cf: { cacheTtl: 10 }, signal: AbortSignal.timeout(8000) });
    if (!r.ok) throw new Error(String(r.status));
    let b = new Uint8Array(await r.arrayBuffer());
    if (b.length > MAX_BYTES) throw new Error("too large");
    if (b.length > 8 && b.length < 3 * 1024 * 1024 && isBase64(b)) { const bin = atob(new TextDecoder().decode(b).replace(/\s+/g, "")); b = Uint8Array.from(bin, (c) => c.charCodeAt(0)); }   // Adelaide answers the protobuf as base64 text when asked with an Accept header
    return b;
  })).catch(() => null);
  if (!parts) return new Response("feed unavailable", { status: 502, headers: { "cache-control": "public, max-age=10" } });
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0; parts.forEach((p) => { out.set(p, at); at += p.length; });
  const res = new Response(out, { headers: { "content-type": "application/x-protobuf", "cache-control": "public, max-age=15" } });
  ctx.waitUntil(cache.put(key, res.clone()));
  return res;
}
