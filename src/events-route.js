// Worker-served event pages (wrangler.toml run_worker_first: /hurricanes/*, /earthquakes/*, /sitemap-events.xml). Everything else stays static.
//   /hurricanes/<year>/<name>      one named storm: the Storm Tracks product on its track (R2 events/storms/<year>/<slug>.json)
//   /hurricanes/<year>             every named storm of the year (R2 events/storms/index.json)
//   /earthquakes/<date-mag-place>  one significant quake: the Earthquakes product on its epicenter (R2 events/quakes/e/<slug>.json)
//   /earthquakes/significant       every listed quake (R2 events/quakes/index.json)
//   /sitemap-events.xml            all of the above, for search engines (listed in robots.txt)
// The data comes from the GitHub Action .github/workflows/events.yml (pipeline/events/build-events.mjs, hourly; storms every 3 hours). Pages are the
// shells in src/generated/shells.js (made by build-pages.mjs) filled by src/events.js fillShell, then kept in the Cloudflare cache (Cache API),
// so a page costs one Worker request and, at most every few minutes, one R2 read. Unknown addresses get the normal 404 page.
import { SHELLS } from "./generated/shells.js";
import { WORKER_PAGES } from "./keep.js";
import { fillShell, stormPage, stormHub, quakePage, quakeHub, eventsSitemap } from "./events.js";

const RAW = ["VIEW", "PARAMS", "ABOUT", "LD"], RAW_HTML = ["BELOW", "LINKS", "MENU"];
const html = (body, maxAge) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=" + maxAge, "x-content-type-options": "nosniff" } });
const r2json = async (env, key) => { const o = await env.GFS.get(key); return o ? o.json() : null; };

async function notFound(request, env) {
  const r = await env.ASSETS.fetch(new Request(new URL("/404", request.url)));
  return new Response(r.body, { status: 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } });
}

async function build(path, request, env) {
  let m;
  if (path === "/sitemap-events.xml") {
    const [s, q] = await Promise.all([r2json(env, "events/storms/index.json"), r2json(env, "events/quakes/index.json")]);
    return new Response(eventsSitemap((s && s.storms) || [], (q && q.quakes) || []), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
  }
  if ((m = /^\/hurricanes\/(\d{4})$/.exec(path))) {
    const idx = await r2json(env, "events/storms/index.json"), y = Number(m[1]);
    const all = (idx && idx.storms) || [], list = all.filter((s) => s.year === y);
    if (!list.length) return null;
    const years = [...new Set(all.map((s) => s.year))].sort((a, b) => b - a);
    return html(fillShell(SHELLS.hub, stormHub(y, list, years), RAW, RAW_HTML), list.some((s) => s.active) ? 600 : 3600);
  }
  if ((m = /^\/hurricanes\/(\d{4})\/([a-z0-9-]{1,60})$/.exec(path))) {
    const st = await r2json(env, "events/storms/" + m[1] + "/" + m[2] + ".json");
    if (!st) return null;
    const idx = await r2json(env, "events/storms/index.json");
    const sib = ((idx && idx.storms) || []).filter((s) => s.year === st.year && s.basin === st.basin).sort((a, b) => Date.parse(b.start) - Date.parse(a.start));
    return html(fillShell(SHELLS.storm, stormPage(st, sib), RAW, RAW_HTML), st.active ? 600 : 6 * 3600);
  }
  if (path === "/earthquakes/significant") {
    const idx = await r2json(env, "events/quakes/index.json");
    if (!idx || !idx.quakes.length) return null;
    return html(fillShell(SHELLS.hub, quakeHub(idx.quakes), RAW, RAW_HTML), 1800);
  }
  if ((m = /^\/earthquakes\/(\d{4}-\d\d-\d\d-[a-z0-9-]{1,80})$/.exec(path))) {
    const q = await r2json(env, "events/quakes/e/" + m[1] + ".json");
    const idx = await r2json(env, "events/quakes/index.json");
    if (!q) {   // an older address of a quake whose magnitude or place USGS has revised since
      const to = idx && idx.aliases && idx.aliases[m[1]];
      return to ? Response.redirect(new URL("/earthquakes/" + to, request.url).toString(), 301) : null;
    }
    const near = ((idx && idx.quakes) || []).filter((x) => Math.abs(x.lat - q.lat) < 15 && Math.abs(((x.lon - q.lon + 540) % 360) - 180) < 20).sort((a, b) => b.time - a.time);
    const fresh = Date.now() - q.time < 2 * 864e5;
    return html(fillShell(SHELLS.quake, quakePage(q, near), RAW, RAW_HTML), fresh ? 900 : 6 * 3600);
  }
  return null;
}

export async function eventsRoute(request, env, ctx) {
  const url = new URL(request.url);
  let path = url.pathname;
  if (!(path === "/sitemap-events.xml" || path.startsWith("/hurricanes/") || path.startsWith("/earthquakes/"))) return null;
  if (!WORKER_PAGES.eventPages) return notFound(request, env);   // src/keep.js: the quake and storm pages are off
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("GET only", { status: 405 });
  if (path.length > 1 && path.endsWith("/")) return Response.redirect(new URL(path.replace(/\/+$/, "") + url.search, url).toString(), 301);
  const cache = caches.default, key = new Request(url.origin + path + "?v=" + ((env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id) || "0"), { method: "GET" });   // a new deploy starts a fresh cache
  const hit = await cache.match(key);
  if (hit) return request.method === "HEAD" ? new Response(null, hit) : hit;
  let res;
  try { res = await build(path, request, env); } catch (e) { return new Response("Temporarily unavailable", { status: 503, headers: { "retry-after": "60", "cache-control": "no-store" } }); }
  if (!res) return notFound(request, env);
  if (res.status === 200) ctx.waitUntil(cache.put(key, res.clone()));
  return request.method === "HEAD" ? new Response(null, res) : res;
}
