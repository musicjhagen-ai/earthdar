// Worker-served "Today on Earth" pages and feeds (wrangler.toml run_worker_first: /today, /today/*, /feeds/*, /sitemap-today.xml). Everything else stays static.
//   /today                       the digest of the current UTC day (R2 today/latest.json)
//   /today/<yyyy-mm-dd>          one day (R2 today/<date>.json); the latest day's own address names /today as its canonical page
//   /today/archive[/<year>]      a tile per day (R2 today/index.json)
//   /feeds/today.xml             Atom: one entry per finished day
//   /feeds/events.xml            Atom: the newest earthquake and storm pages (R2 events/quakes/index.json, events/storms/index.json)
//   /sitemap-today.xml           /today, the archive and every finished day (robots.txt lists it)
// The data comes from .github/workflows/events.yml (pipeline/digest/build-digest.mjs, hourly). The page is the shell SHELLS.today (made by build-pages.mjs)
// filled by src/events.js fillShell with the variables of src/today.js, then kept in the Cloudflare cache: one Worker request per view, and at most a few
// small R2 reads per uncached view (10 minutes for today, 6 hours for a finished day). Nothing here writes. No data yet (or a day that does not exist): the 404 page.
import { SHELLS } from "./generated/shells.js";
import { WORKER_PAGES } from "./keep.js";
import { fillShell } from "./events.js";
import { dayPage, archivePage, todayFeed, eventsFeed, todaySitemap } from "./today.js";

const RAW = ["LD"], RAW_HTML = ["LINKS", "MENU"];
const html = (body, maxAge) => new Response(body, { headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=" + maxAge, "x-content-type-options": "nosniff" } });
const feed = (body, maxAge) => new Response(body, { headers: { "content-type": "application/atom+xml; charset=utf-8", "cache-control": "public, max-age=" + maxAge, "x-content-type-options": "nosniff", "access-control-allow-origin": "*" } });
const r2json = async (env, key) => { const o = await env.GFS.get(key); return o ? o.json() : null; };

async function notFound(request, env) {
  const r = await env.ASSETS.fetch(new Request(new URL("/404", request.url)));
  return new Response(r.body, { status: 404, headers: { "content-type": "text/html; charset=utf-8", "cache-control": "public, max-age=300" } });
}

async function build(path, request, env) {
  let m;
  if (path === "/feeds/events.xml") {
    if (!WORKER_PAGES.eventPages) return null;   // src/keep.js: the feed of the quake and storm pages is off with them
    const [s, q] = await Promise.all([r2json(env, "events/storms/index.json"), r2json(env, "events/quakes/index.json")]);
    return feed(eventsFeed((s && s.storms) || [], (q && q.quakes) || []), 900);
  }
  if (path === "/feeds/today.xml") {
    const idx = await r2json(env, "today/index.json");
    return idx ? feed(todayFeed(idx), 1800) : null;
  }
  if (path === "/sitemap-today.xml") {
    const idx = await r2json(env, "today/index.json");
    return idx && idx.days && idx.days.length ? new Response(todaySitemap(idx), { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } }) : null;
  }
  if (path === "/today") {
    const [d, idx] = await Promise.all([r2json(env, "today/latest.json"), r2json(env, "today/index.json")]);
    return d ? html(fillShell(SHELLS.today, dayPage(d, idx), RAW, RAW_HTML), 600) : null;
  }
  if ((m = /^\/today\/archive(?:\/(\d{4}))?$/.exec(path))) {
    const idx = await r2json(env, "today/index.json");
    if (!idx || !idx.days || !idx.days.length) return null;
    if (m[1] && !idx.days.some((x) => x.d.startsWith(m[1]))) return null;
    return html(fillShell(SHELLS.today, archivePage(idx, m[1] ? Number(m[1]) : 0), RAW, RAW_HTML), 1800);
  }
  if ((m = /^\/today\/(\d{4}-\d\d-\d\d)$/.exec(path))) {
    const [d, idx] = await Promise.all([r2json(env, "today/" + m[1] + ".json"), r2json(env, "today/index.json")]);
    return d ? html(fillShell(SHELLS.today, dayPage(d, idx), RAW, RAW_HTML), d.final ? 6 * 3600 : 600) : null;
  }
  return null;
}

export async function todayRoute(request, env, ctx) {
  const url = new URL(request.url);
  let path = url.pathname;
  if (!(path === "/today" || path.startsWith("/today/") || path.startsWith("/feeds/") || path === "/sitemap-today.xml")) return null;
  if (!WORKER_PAGES.todayPages) return notFound(request, env);   // src/keep.js: the Today on Earth pages and feeds are off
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
