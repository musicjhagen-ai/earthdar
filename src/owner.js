/* Owner area and ads settings, served by the Worker (the logic itself is in owner-lib.js, tested in Node by tools/owner.test.mjs).
     /owner, /owner/*        the sign-in page and dashboard (static files in public/owner/, served here so that only this route needs the Worker)
     /api/owner/*            session, login, code, logout, site (read/save), stats, usage, jobs; everything but session/login/code needs the session cookie
     /data/site.json         PUBLIC, cached 5 min: what a page needs to show ads and load the analytics beacon (never the email, never the site tag)
     /ads.txt                PUBLIC: the AdSense line, built from the saved publisher ID (404 until one is saved)
   Secrets (wrangler secret put, set by the owner): OWNER_EMAIL, OWNER_PASS_HASH, SESSION_SECRET; for the dashboard's numbers CF_ANALYTICS_TOKEN, CF_ACCOUNT_ID.
   Bindings: OWNER (R2 bucket earthdar-owner: settings, codes, lockout counters; no expiry rule), MAIL (send_email), GFS (read-only here: job times).
   Without OWNER the code falls back to the GFS bucket under owner/, but that bucket expires every object after 5 days, so the settings would vanish.
   Dev only: DEV_LOG_CODE=1 in .dev.vars prints the code to the console (and only on localhost). */
import { gscRoute } from "./gsc.js";
import {
  PLACEMENTS, SESSION_TTL, REMEMBER_TTL, CODE_TTL, emptySite, normalizeSite, publicSite, adsTxt, jsonStore, verifyPassword, signToken, readToken, secretOk, ipKey,
  lockStatus, recordFailure, clearFailures, allowSend, createChallenge, checkCode, randomBytes, hex, parseStatsFilters, statsQuery, statsCacheKey, STAT_PANELS, MINUTE_DIMS,
} from "./owner-lib.js";

const FROM = "noreply@earthdar.com";
const FREE_REQUESTS = 100000, FREE_R2_BYTES = 10 * 1024 ** 3;
// R2 objects that the data jobs write: [label, key]; the dashboard shows when each was last uploaded
const JOBS = [
  ["Weather model", "latest.json"], ["Radio ducting", "radio/duct/latest.json"], ["Air quality", "air/aq.json"], ["Smoke and fires", "air/smoke.json"],
  ["Traffic cameras", "cams/cams.json"], ["Road traffic", "traffic/nl.json"], ["EV chargers", "ev/meta.json"], ["Drought", "hazards/usdm.json"],
];

const SECURITY = {
  "x-frame-options": "DENY", "x-content-type-options": "nosniff", "referrer-policy": "no-referrer",
  "x-robots-tag": "noindex, nofollow, noarchive", "cache-control": "no-store",
};
const PAGE_CSP = "default-src 'self'; script-src 'self'; style-src 'self'; img-src 'self' data:; connect-src 'self'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'";

const json = (body, status = 200, extra) => {
  const h = new Headers({ "content-type": "application/json; charset=utf-8", ...SECURITY });
  for (const [k, v] of Object.entries(extra || {})) k === "set-cookie" ? [].concat(v).forEach((c) => h.append("set-cookie", c)) : h.set(k, v);
  return new Response(JSON.stringify(body), { status, headers: h });
};
const fail = (error, status = 400, more) => json({ error, ...more }, status);

/* ---------- settings storage ---------- */
const storeOf = (env) => (env.OWNER ? jsonStore(env.OWNER) : jsonStore(env.GFS, "owner/"));
/** defaults from wrangler.toml [vars] (all public values: publisher ID, ad slot IDs, analytics site tag); anything saved in /owner wins */
function defaultSite(env) {
  const d = emptySite();
  if (env.ADSENSE_PUB) d.ads.pub = env.ADSENSE_PUB;
  try { Object.assign(d.ads.slots, JSON.parse(env.ADSENSE_SLOTS || "{}")); } catch (e) { /* ignore a bad value */ }
  if (env.CF_SITE_TAG) d.stats.tag = env.CF_SITE_TAG;
  return d;
}
const filled = (o) => Object.fromEntries(Object.entries(o || {}).filter(([, v]) => v !== "" && v != null));
async function loadSite(env) {
  const s = await storeOf(env).get("site.json");
  const d = defaultSite(env);   // fill anything a save lacks or left blank
  if (!s || s.v !== 1) return d;
  return { ...d, ...s, aff: { ...d.aff, ...s.aff }, ads: { ...d.ads, ...s.ads, pub: (s.ads && s.ads.pub) || d.ads.pub, slots: { ...d.ads.slots, ...filled(s.ads && s.ads.slots) } }, stats: { ...d.stats, ...filled(s.stats) } };
}
/** the catalog as the ads rule needs it. Loaded on demand so that the other routes do not pay for it. */
async function catalog() {
  const c = await import("./catalog.js");
  const pages = c.PAGES.map((p) => ({ slug: p.slug, title: p.title, cat: p.cat, ads: p.ads === true, unsafe: c.adUnsafe(p), blockedBy: c.adUnsafe(p).map((id) => c.LAYERS[id].title) }));
  return { pages };
}

/* ---------- the public routes ---------- */
// the cache key carries the deploy version, so a deploy that changes a public value (a wrangler.toml var such as VAPID_PUBLIC) shows at once
const cacheKey = (origin, path, env) => new Request(origin + path + "?v=" + ((env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id) || "0"), { method: "GET" });
async function cachedPublic(request, env, ctx, make) {
  const hasCache = typeof caches !== "undefined" && caches.default;
  const u = new URL(request.url), key = cacheKey(u.origin, u.pathname, env);
  if (hasCache) { const hit = await caches.default.match(key); if (hit) return hit; }
  const res = await make();
  if (hasCache && res.ok) ctx.waitUntil(caches.default.put(key, res.clone()));
  return res;
}
const publicHeaders = (type) => ({ "content-type": type, "cache-control": "public, max-age=300", "x-content-type-options": "nosniff" });
async function siteJson(request, env, ctx) {
  return cachedPublic(request, env, ctx, async () => {
    const [site, { pages }] = await Promise.all([loadSite(env), catalog()]);
    return new Response(JSON.stringify(publicSite(site, pages, /^[A-Za-z0-9_-]{80,100}$/.test(env.VAPID_PUBLIC || "") ? env.VAPID_PUBLIC : "")), { headers: publicHeaders("application/json; charset=utf-8") });
  });
}
async function adsTxtRoute(request, env, ctx) {
  return cachedPublic(request, env, ctx, async () => {
    // the publisher ID saved in /owner wins; ADSENSE_PUB (wrangler.toml, public value) lets Google verify the site before it is saved
    const txt = adsTxt(await loadSite(env)) || adsTxt({ ads: { pub: env.ADSENSE_PUB } });
    return txt ? new Response(txt, { headers: publicHeaders("text/plain; charset=utf-8") }) : new Response("Not found", { status: 404, headers: { "cache-control": "public, max-age=60" } });
  });
}
async function purge(url, env) {
  if (typeof caches === "undefined" || !caches.default) return;
  for (const p of ["/data/site.json", "/ads.txt"]) await caches.default.delete(cacheKey(url.origin, p, env));
}

/* ---------- the page ---------- */
async function page(request, env, url) {
  if (request.method !== "GET" && request.method !== "HEAD") return new Response("Method not allowed", { status: 405, headers: SECURITY });
  const target = url.pathname === "/owner" || url.pathname === "/owner/" ? new Request(new URL("/owner/", url).toString(), request) : request;
  const res = await env.ASSETS.fetch(target);
  const out = new Response(res.body, res);
  for (const [k, v] of Object.entries(SECURITY)) out.headers.set(k, v);
  out.headers.set("content-security-policy", PAGE_CSP);
  out.headers.set("cache-control", "no-cache");   // the owner's own files: always revalidate (they are tiny)
  return out;
}

/* ---------- cookies ---------- */
const cookieNames = (https) => ({ s: https ? "__Host-ed_owner" : "ed_owner", p: https ? "__Host-ed_pend" : "ed_pend" });
const setCookie = (name, value, maxAge, https) => name + "=" + value + "; Path=/; Max-Age=" + maxAge + "; HttpOnly; SameSite=Strict" + (https ? "; Secure" : "");
function cookies(request) {
  const out = {};
  for (const part of (request.headers.get("cookie") || "").split(";")) { const i = part.indexOf("="); if (i > 0) out[part.slice(0, i).trim()] = part.slice(i + 1).trim(); }
  return out;
}
async function readSession(request, env, https) {
  const p = await readToken(env.SESSION_SECRET, cookies(request)[cookieNames(https).s]);
  if (!p || p.k !== "s" || !/^[0-9a-f]{32}$/.test(p.id || "")) return null;
  if (await storeOf(env).get("revoked/" + p.id)) return null;
  return p;
}

/* ---------- the sign-in code email ---------- */
async function sendCode(env, request, code) {
  const dev = env.DEV_LOG_CODE === "1" && /^(localhost|127\.0\.0\.1|\[::1\])$/.test(new URL(request.url).hostname);
  if (dev) console.log("[owner dev] sign-in code " + code);   // development only: never set DEV_LOG_CODE on the deployed Worker
  const to = String(env.OWNER_EMAIL || "").trim();
  if (!/^[^\s<>"'\r\n@]+@[^\s<>"'\r\n@]+\.[^\s<>"'\r\n@]+$/.test(to)) throw new Error("OWNER_EMAIL is not an email address");
  if (!env.MAIL) { if (dev) return; throw new Error("the MAIL binding is missing"); }
  const { EmailMessage } = await import("cloudflare:email");
  const raw = [
    "From: Earthdar <" + FROM + ">", "To: " + to, "Subject: Earthdar owner code", "Message-ID: <" + hex(randomBytes(12)) + "@earthdar.com>",
    "Date: " + new Date().toUTCString(), "MIME-Version: 1.0", "Content-Type: text/plain; charset=utf-8", "",
    "Your Earthdar owner code is " + code, "", "It works once and expires in 10 minutes. If you did not sign in, ignore this email.", "",
  ].join("\r\n");
  try { await env.MAIL.send(new EmailMessage(FROM, to, raw)); } catch (e) { if (!dev) throw e; console.log("[owner dev] mail not sent: " + e.message); }
}

/* ---------- Cloudflare numbers (GraphQL Analytics API) ---------- */
async function gql(env, query, variables) {
  const r = await fetch("https://api.cloudflare.com/client/v4/graphql", {
    method: "POST", headers: { authorization: "Bearer " + env.CF_ANALYTICS_TOKEN, "content-type": "application/json" }, body: JSON.stringify({ query, variables }),
  });
  let j; try { j = await r.json(); } catch (e) { throw new Error("Cloudflare answered " + r.status); }
  if (j.errors && j.errors.length) throw new Error(String(j.errors[0].message).slice(0, 200));
  if (!r.ok) throw new Error("Cloudflare answered " + r.status);
  const acc = j.data && j.data.viewer && j.data.viewer.accounts && j.data.viewer.accounts[0];
  if (!acc) throw new Error("No data for this account");
  return acc;
}
// Views and visits of earthdar.com only, without headless (automated) browsers, the only bot traffic the beacon can see (owner-lib.js statsQuery).
// Every panel is its own GraphQL query (Promise.allSettled): a field Cloudflare refuses empties only that panel, with the reason in its tooltip.
// The total runs first and finds what this account accepts (clean filter, avg sampleInterval, confidence); the other panels then use that, with one
// plain retry each. The Worker only builds queries and passes rows on; the page scales, sums and formats (10 ms CPU on the free plan).
// Exact rolling windows of whole hours (Day 24, Week 24 x 7, Month 24 x 30, Year 24 x 365), ending at the last full hour; the previous window is the same length right before it.
const H = 3600e3;
const RANGES = { "24h": 24 * H, "7d": 168 * H, "30d": 720 * H, "365d": 8760 * H };
const COMPARE_HOURS = [24, 168, 720, 8760];
const STATS_TTL = 300;   // seconds: one stats answer is reused for 5 minutes (Refresh skips it)
const short = (m) => String(m || "error").replace(/\s+/g, " ").slice(0, 160);
const rowsOf = (a) => (a && a.rows) || [];
const pick = (r) => ({ n: r.count, v: r.sum ? r.sum.visits : null, s: r.avg ? r.avg.sampleInterval : null });

/** the Web Analytics site tag (the id the GraphQL API filters on): the saved one, else looked up from the beacon token */
async function siteTag(env, site) {
  if (site.stats.tag) return site.stats.tag;
  if (!site.stats.token) return "";
  try {
    const r = await fetch("https://api.cloudflare.com/client/v4/accounts/" + env.CF_ACCOUNT_ID + "/rum/site_info/list?per_page=50", { headers: { authorization: "Bearer " + env.CF_ANALYTICS_TOKEN } });
    const j = await r.json();
    const hit = (j.result || []).find((s) => s.site_token === site.stats.token);
    return hit ? hit.site_tag : "";
  } catch (e) { return ""; }
}
async function statsData(env, range, from, to, filters, span) {   // from..to = the window (whole hours); the previous one is the same length right before
  const site = await loadSite(env), need = [];
  if (!env.CF_ANALYTICS_TOKEN) need.push("CF_ANALYTICS_TOKEN");
  if (!env.CF_ACCOUNT_ID) need.push("CF_ACCOUNT_ID");
  if (!site.stats.token && !site.stats.tag) need.push("site tag");   // automatic Web Analytics setup has a site tag and no beacon token
  if (need.length) return { connected: false, need };
  const tag = await siteTag(env, site);
  if (!tag) return { connected: false, need: ["site tag"] };
  const P = span || RANGES[range], cur = { acc: env.CF_ACCOUNT_ID, from: from.toISOString(), to: to.toISOString(), tag };
  const prev = { ...cur, from: new Date(from.getTime() - P).toISOString(), to: new Date(from.getTime() - 1000).toISOString() };
  const run = (panel, opts, vars) => { const q = statsQuery(panel, filters, opts); return gql(env, q.query, { ...vars, ...q.vars }); };
  const errors = {};
  // 1. the total, trying the richest form first
  let total = null, mode = null;
  for (const opts of [{ clean: true, si: true, conf: true }, { clean: true, si: true }, { clean: true, si: false }, { clean: false, si: false }]) {
    try { total = await run("total", opts, cur); mode = opts; break; }
    catch (e) { console.error("owner stats total " + JSON.stringify(opts) + " refused: " + short(e.message)); errors.total = short(e.message); }
  }
  if (!mode) return { connected: false, need: [], error: errors.total };
  delete errors.total;
  const opts = { clean: mode.clean, si: mode.si };
  // 2. everything else at once
  const panels = STAT_PANELS.filter((p) => p !== "total");
  // Cloudflare picks a sampling rate for every query on its own, and now and then a table comes back as one row worth thousands, or empty.
  // A table or the hourly series that does not add up to the window's total is asked again in two halves of the time (each sampled less),
  // twice at most, and the halves are merged.
  const t0 = rowsOf(total)[0], ref = t0 ? { n: t0.count || 0, v: (t0.sum && t0.sum.visits) || 0 } : null;
  const sums = (rows) => rows.reduce((a, r) => ({ n: a.n + (r.count || 0), v: a.v + ((r.sum && r.sum.visits) || 0) }), { n: 0, v: 0 });
  const off = (p, rows, R) => {
    if (!R || R.n < 40) return false;
    const x = sums(rows), far = (a, b, k) => Math.abs(a - b) > k * b;
    if (x.n > 1.2 * R.n) return true;
    if (p === "hours" || rows.length < 100) return far(x.n, R.n, 0.15) || (R.v >= 30 && far(x.v, R.v, 0.2));
    return false;   // a full table of 100 rows leaves out the smallest ones, so it may add up to less
  };
  const merge = (p, parts) => {
    if (p === "hours") return { rows: parts.flatMap((x) => rowsOf(x)).sort((a, b) => String(a.dimensions.datetimeHour).localeCompare(String(b.dimensions.datetimeHour))) };
    const m = new Map();
    for (const r of parts.flatMap((x) => rowsOf(x))) {
      const k = JSON.stringify(r.dimensions), o = m.get(k) || { count: 0, sum: { visits: 0 }, avg: { sampleInterval: 0 }, dimensions: r.dimensions, w: 0 };
      o.count += r.count || 0; o.sum.visits += (r.sum && r.sum.visits) || 0; o.w += ((r.avg && r.avg.sampleInterval) || 1) * (r.count || 0); m.set(k, o);
    }
    return { rows: [...m.values()].map((o) => ({ count: o.count, sum: o.sum, avg: { sampleInterval: o.count ? o.w / o.count : 1 }, dimensions: o.dimensions })).sort((a, b) => b.count - a.count).slice(0, 100) };
  };
  const checked = async (p, o, vars, R, depth = 0) => {
    const res = await run(p, o, vars);
    if (depth >= 2 || !off(p, rowsOf(res), R)) return res;
    const a = Date.parse(vars.from), b = Date.parse(vars.to) + 1000, mid = Math.floor((a + b) / 2 / H) * H;
    if (!(mid > a && mid < b)) return res;
    const halves = [{ ...vars, from: new Date(a).toISOString(), to: new Date(mid - 1000).toISOString() }, { ...vars, from: new Date(mid).toISOString(), to: new Date(b - 1000).toISOString() }];
    const refs = await Promise.all(halves.map(async (hv) => { const r = rowsOf(await run("total", o, hv))[0]; return r ? { n: r.count || 0, v: (r.sum && r.sum.visits) || 0 } : { n: 0, v: 0 }; }));
    const parts = await Promise.all(halves.map((hv, i) => (refs[i].n ? checked(p, o, hv, refs[i], depth + 1) : null)));
    return merge(p, parts.filter(Boolean));
  };
  const got = await Promise.allSettled(panels.map(async (p) => {
    const vars = p === "prev" || p === "loadPrev" ? prev : cur;
    try { return p === "prev" || p.startsWith("load") ? await run(p, opts, vars) : await checked(p, opts, vars, ref); }
    catch (e) {
      console.error("owner stats " + p + " refused: " + short(e.message));
      if (!opts.si && !opts.clean) throw e;
      return run(p, { clean: false, si: false }, vars);
    }
  }));
  const out = {
    connected: true, range, clean: opts.clean, sampled: opts.si, from: cur.from, to: cur.to, prevFrom: prev.from, prevTo: prev.to, at: new Date().toISOString(),
    total: null, hours: null, prev: null, load: null, loadPrev: null, tables: {}, errors,
  };
  const t = rowsOf(total)[0];
  out.total = t ? pick(t) : { n: 0, v: 0, s: null };
  if (t && t.confidence) out.total.est = { n: t.confidence.count.estimate, size: t.confidence.count.sampleSize, v: t.confidence.sum ? t.confidence.sum.visits.estimate : null };
  panels.forEach((p, i) => {
    const g = got[i];
    if (g.status !== "fulfilled") { errors[p] = short(g.reason && g.reason.message); console.error("owner stats " + p + " failed: " + errors[p]); return; }
    const rows = rowsOf(g.value);
    if (p === "hours" || p === "prev") out[p] = rows.map((r) => ({ t: r.dimensions.datetimeHour, ...pick(r) }));
    else if (p === "load" || p === "loadPrev") out[p] = rows[0] ? { p50: rows[0].quantiles.pageLoadTimeP50, n: rows[0].count } : null;
    else out.tables[p.slice(2)] = rows.map((r) => ({ k: Object.values(r.dimensions)[0] ?? "", ...pick(r) }));
  });
  return out;
}
async function stats(request, env, ctx, url) {
  let range = RANGES[url.searchParams.get("range")] ? url.searchParams.get("range") : "7d";
  const f = parseStatsFilters(url.searchParams);
  if (!f.ok) return fail(f.error, 400);
  // the window ends at the last full hour, so this one and the previous one hold the same number of whole hours
  let to = new Date(Math.floor(Date.now() / H) * H - 1000), from = new Date(to.getTime() + 1000 - RANGES[range]), span = 0;
  // a window of the page's own choosing (the new Stats tab): ?fromH=&toH= are whole hours since 1970, [fromH, toH); 1 hour to 92 days (Cloudflare refuses a wider range)
  const fh = Number(url.searchParams.get("fromH")), th = Number(url.searchParams.get("toH"));
  if (url.searchParams.has("fromH")) {
    const nowH = Math.floor(Date.now() / H);
    if (!Number.isInteger(fh) || !Number.isInteger(th) || !(th > fh) || th - fh > 92 * 24 || th > nowH || fh < nowH - 400 * 24) return fail("Bad window", 400);
    from = new Date(fh * H); to = new Date(th * H - 1000); span = (th - fh) * H; range = "h" + (th - fh);
  }
  const hasCache = typeof caches !== "undefined" && caches.default;
  const key = hasCache && new Request(url.origin + "/api/owner/cache/" + statsCacheKey(range, from.getTime(), f.filters, env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id), { method: "GET" });
  if (hasCache && url.searchParams.get("fresh") !== "1") {
    const hit = await caches.default.match(key);
    if (hit) { const body = await hit.json(); body.cached = true; return json(body); }
  }
  const body = await statsData(env, range, from, to, f.filters, span);
  if (hasCache && body.connected) {
    ctx.waitUntil(caches.default.put(key, new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": "private, max-age=" + STATS_TTL } })).catch((e) => console.error("owner stats cache: " + e.message)));
  }
  return json(body);
}
/* Totals of each rolling window and of the window right before it (Day, Week, Month, Year), for the "N more than before" tiles. One small total query per window, so
   nothing depends on hourly rows coming back; a window Cloudflare refuses (a year may be a longer range than this dataset allows) comes back with its error. */
async function statsCompare(env, ctx, url) {
  const site = await loadSite(env), need = [];
  if (!env.CF_ANALYTICS_TOKEN) need.push("CF_ANALYTICS_TOKEN");
  if (!env.CF_ACCOUNT_ID) need.push("CF_ACCOUNT_ID");
  if (!site.stats.token && !site.stats.tag) need.push("site tag");
  if (need.length) return json({ connected: false, need });
  const tag = await siteTag(env, site);
  if (!tag) return json({ connected: false, need: ["site tag"] });
  const hasCache = typeof caches !== "undefined" && caches.default, end = Math.floor(Date.now() / H) * H;
  const key = hasCache && new Request(url.origin + "/api/owner/cache/compare?end=" + end + "&v=" + ((env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id) || "0"), { method: "GET" });
  if (hasCache && url.searchParams.get("fresh") !== "1") { const hit = await caches.default.match(key); if (hit) { const body = await hit.json(); body.cached = true; return json(body); } }
  const one = async (fromMs, toMs, opts) => {
    const q = statsQuery("total", [], opts), acc = await gql(env, q.query, { acc: env.CF_ACCOUNT_ID, tag, from: new Date(fromMs).toISOString(), to: new Date(toMs).toISOString(), ...q.vars });
    const t = rowsOf(acc)[0]; return t ? pick(t) : { n: 0, v: 0, s: null };
  };
  const windows = COMPARE_HOURS.map((hours) => ({ hours, cur: null, prev: null, error: null }));
  // Each window and the one before it are sums of the same non-overlapping pieces of time, ending at the last full hour:
  //  - a longer window can never show less than a shorter one inside it (one query per window was sampled differently each time);
  //  - the recent pieces are short, so Cloudflare samples them least;
  //  - no piece is longer than 90 days (Cloudflare refuses a range wider than 13 weeks and 2 days), so the year windows work.
  const cuts = [0]; for (const h of COMPARE_HOURS.flatMap((w) => [w, 2 * w])) { while (h - cuts[cuts.length - 1] > 2160) cuts.push(cuts[cuts.length - 1] + 2160); if (h > cuts[cuts.length - 1]) cuts.push(h); }
  let opts = null, first = null;
  for (const o of [{ clean: true, si: true }, { clean: true, si: false }, { clean: false, si: false }]) {
    try { first = await one(end - cuts[1] * H, end - 1000, o); opts = o; break; } catch (e) { console.error("owner compare " + JSON.stringify(o) + " refused: " + short(e.message)); if (!first) windows[0].error = short(e.message); }
  }
  if (!opts) return json({ connected: false, need: [], error: windows[0].error });
  windows[0].error = null;
  // piece i covers [cuts[i], cuts[i+1]) hours back from the end
  const pieces = await Promise.all(cuts.slice(0, -1).map(async (a, i) => {
    if (i === 0) return { r: first };
    try { return { r: await one(end - cuts[i + 1] * H, end - a * H - 1000, opts) }; } catch (e) {
      // older than Cloudflare keeps (26 weeks): nothing can be counted there, so it adds nothing and the window is marked
      if (/older than/i.test(e.message)) return { old: true, r: { n: 0, v: 0, s: null } };
      console.error("owner compare piece " + a + "-" + cuts[i + 1] + " h refused: " + short(e.message)); return { error: short(e.message) };
    }
  }));
  const add = (from, to) => {   // the sum of the pieces between two cuts; s = the page-view-weighted sampling interval (s) and the visit-weighted one (sv)
    let n = 0, v = 0, sw = 0, vsw = 0, old = 0, all = 0;
    for (let i = 0; i < pieces.length; i++) {
      if (cuts[i] < from || cuts[i + 1] > to) continue;
      const p = pieces[i]; if (p.error) throw new Error(p.error);
      all++; if (p.old) old++;
      n += p.r.n || 0; v += p.r.v || 0; sw += (p.r.s || 1) * (p.r.n || 0); vsw += (p.r.s || 1) * (p.r.v || 0);
    }
    if (all && old === all) return null;   // all of it is older than Cloudflare keeps
    return { n, v, s: n ? sw / n : null, sv: v ? vsw / v : null, ...(old ? { kept: "26 weeks" } : {}) };
  };
  for (const w of windows) {
    try { w.cur = add(0, w.hours); w.prev = add(w.hours, 2 * w.hours); }
    catch (e) { w.error = e.message; w.cur = null; w.prev = null; }
  }
  const body = { connected: true, clean: opts.clean, sampled: opts.si, to: new Date(end - 1000).toISOString(), at: new Date().toISOString(), windows };
  if (hasCache && windows.some((w) => w.cur)) ctx.waitUntil(caches.default.put(key, new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": "private, max-age=" + STATS_TTL } })).catch((e) => console.error("owner compare cache: " + e.message)));
  return json(body);
}
/* ---------- the hourly history (the Stats tab's chart, comparisons and forecast) ----------
   Page views and visits of every hour since the first one counted, kept for good in the owner bucket (stats/hours.json): Cloudflare itself deletes
   anything older than 26 weeks. Hours are read from Cloudflare a week at a time (a short range is sampled least); the newest three days are read
   again on every call, because Cloudflare still adds late reports to them, and older weeks are fetched once (12 a call until the start is reached).
   With filters nothing is stored: the last 13 weeks are read live. Counts in this dataset are already estimates (scaled by Cloudflare). */
const HIST_KEY = "stats/hours.json", WEEK_H = 168, KEEP_H = 26 * WEEK_H - 48, BACK_PER_CALL = 12;
async function statsReady(env) {
  const site = await loadSite(env), need = [];
  if (!env.CF_ANALYTICS_TOKEN) need.push("CF_ANALYTICS_TOKEN");
  if (!env.CF_ACCOUNT_ID) need.push("CF_ACCOUNT_ID");
  if (!site.stats.token && !site.stats.tag) need.push("site tag");
  if (need.length) return { connected: false, need };
  const tag = await siteTag(env, site);
  return tag ? { tag } : { connected: false, need: ["site tag"] };
}
async function hourChunk(env, tag, fromH, toH, filters, opts) {   // the hours [fromH, toH) that have traffic: [hour, page views, visits, sampling interval]
  const q = statsQuery("hours", filters, opts);
  const acc = await gql(env, q.query, { acc: env.CF_ACCOUNT_ID, tag, from: new Date(fromH * H).toISOString(), to: new Date(toH * H - 1000).toISOString(), ...q.vars });
  return rowsOf(acc).map((r) => [Math.floor(Date.parse(r.dimensions.datetimeHour) / H), r.count || 0, (r.sum && r.sum.visits) || 0, (r.avg && r.avg.sampleInterval) || 1]);
}
async function historyData(env, filters) {
  const ready = await statsReady(env);
  if (!ready.tag) return ready;
  const tag = ready.tag, nowH = Math.floor(Date.now() / H), floorH = nowH - KEEP_H, live = filters.length > 0, store = storeOf(env);
  let arc = live ? null : await store.get(HIST_KEY);
  if (!arc || arc.v !== 1 || !Array.isArray(arc.n)) arc = { v: 1, h0: null, n: [], vis: [], back: null, done: false };
  const endH = arc.h0 != null ? arc.h0 + arc.n.length : null;
  // the pieces to read: the newest hours first, then older weeks
  const chunks = [];
  const recentFrom = live ? nowH - 13 * WEEK_H : endH != null && endH > nowH - 60 * 24 ? Math.max(endH - 72, floorH) : nowH - WEEK_H;
  for (let a = recentFrom; a < nowH; a += WEEK_H) chunks.push([a, Math.min(nowH, a + WEEK_H)]);
  let back = arc.back != null ? arc.back : recentFrom;
  if (!live && !arc.done) for (let i = 0; i < BACK_PER_CALL && back > floorH; i++) { const a = Math.max(floorH, back - WEEK_H); chunks.push([a, back, true]); back = a; }
  // what this account accepts, found with the first piece
  let opts = null, first = null, err = "";
  for (const o of [{ clean: true, si: true }, { clean: true, si: false }, { clean: false, si: false }]) {
    try { first = await hourChunk(env, tag, chunks[0][0], chunks[0][1], filters, o); opts = o; break; } catch (e) { err = short(e.message); console.error("owner history " + JSON.stringify(o) + " refused: " + err); }
  }
  if (!opts) return { connected: false, need: [], error: err };
  const got = await Promise.all(chunks.map(async (c, i) => {
    if (i === 0) return { rows: first };
    try { return { rows: await hourChunk(env, tag, c[0], c[1], filters, opts) }; }
    catch (e) { if (/older than/i.test(e.message)) return { old: true, rows: [] }; console.error("owner history " + c[0] + "-" + c[1] + " refused: " + short(e.message)); return { error: short(e.message) }; }
  }));
  // merge: a piece that was read replaces its hours (an hour without a row had no traffic)
  const m = new Map();
  if (arc.h0 != null) arc.n.forEach((n, i) => { if (n || arc.vis[i]) m.set(arc.h0 + i, [n, arc.vis[i]]); });
  let sw = 0, sn = 0, emptyBack = 0, reached = false, failed = "";
  chunks.forEach((c, i) => {
    const g = got[i];
    if (g.error) { failed = g.error; if (c[2]) back = Math.max(back, c[1]); return; }   // a failed older week is asked again next time
    for (let h = c[0]; h < c[1]; h++) m.delete(h);
    for (const r of g.rows) { if (r[1] || r[2]) m.set(r[0], [r[1], r[2]]); if (!c[2]) { sw += r[3] * r[1]; sn += r[1]; } }
    if (c[2]) { if (g.old) reached = true; if (!g.rows.length) emptyBack++; else emptyBack = 0; }
  });
  // the start is reached at Cloudflare's 26 weeks, or after four older weeks in a row without one page view (before the site had its counter)
  const done = arc.done || (!failed && (reached || back <= floorH || emptyBack >= 4));
  const keys = [...m.keys()]; let h0 = null, n = [], vis = [];
  if (keys.length) {
    h0 = Math.min(...keys); const top = Math.max(...keys);
    n = new Array(top - h0 + 1).fill(0); vis = new Array(top - h0 + 1).fill(0);
    for (const [h, r] of m) { n[h - h0] = r[0]; vis[h - h0] = r[1]; }
  }
  if (!live) { try { await store.put(HIST_KEY, { v: 1, h0, n, vis, back, done, at: new Date().toISOString() }); } catch (e) { console.error("owner history save: " + e.message); } }
  return { connected: true, h0, n, vis, to: nowH, more: !live && !done, sampling: sn ? sw / sn : 1, clean: opts.clean, live, weeks: live ? 13 : null, error: failed || undefined, at: new Date().toISOString() };
}
async function history(env, ctx, url) {
  const f = parseStatsFilters(url.searchParams);
  if (!f.ok) return fail(f.error, 400);
  const hasCache = typeof caches !== "undefined" && caches.default, nowH = Math.floor(Date.now() / H);
  const key = hasCache && new Request(url.origin + "/api/owner/cache/" + statsCacheKey("hist" + nowH, 0, f.filters, env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id), { method: "GET" });
  if (hasCache && url.searchParams.get("fresh") !== "1") { const hit = await caches.default.match(key); if (hit) { const body = await hit.json(); body.cached = true; return json(body); } }
  const body = await historyData(env, f.filters);
  if (hasCache && body.connected && !body.more) ctx.waitUntil(caches.default.put(key, new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": "private, max-age=" + STATS_TTL } })).catch((e) => console.error("owner history cache: " + e.message)));
  return json(body);
}
/* ---------- the newest hours by the minute (the Stats tab's Hour range) ----------
   Page views and visits of the last 3 hours and a bit, in slots of 1 minute; an account whose dataset refuses that gets 5-minute or 15-minute slots.
   Nothing is stored: one small query, kept for a minute in the Cache API. The slot that holds now is part of the answer but not over (`to` is its number). */
const MIN_WAYS = [[1, "min1"], [5, "min5"], [15, "min15"]].flatMap(([res, panel]) => [{ clean: true, si: true }, { clean: true, si: false }, { clean: false, si: false }].map((o) => ({ res, panel, o })));
let minuteWay = null;   // what this account accepted last time: asked first
async function minutesData(env, filters) {
  const ready = await statsReady(env);
  if (!ready.tag) return ready;
  const now = Date.now(), fromMin = Math.floor((now / 60e3 - 200) / 15) * 15;
  let err = "";
  for (const way of (minuteWay ? [minuteWay] : []).concat(MIN_WAYS.filter((w) => w !== minuteWay))) {
    try {
      const q = statsQuery(way.panel, filters, way.o), dim = MINUTE_DIMS[way.panel], slot = way.res * 60e3;
      const acc = await gql(env, q.query, { acc: env.CF_ACCOUNT_ID, tag: ready.tag, from: new Date(fromMin * 60e3).toISOString(), to: new Date(now).toISOString(), ...q.vars });
      const s0 = fromMin / way.res, to = Math.floor(now / slot), n = new Array(to - s0 + 1).fill(0), vis = new Array(to - s0 + 1).fill(0);
      for (const r of rowsOf(acc)) { const i = Math.floor(Date.parse(r.dimensions[dim]) / slot) - s0; if (i >= 0 && i < n.length) { n[i] = r.count || 0; vis[i] = (r.sum && r.sum.visits) || 0; } }
      minuteWay = way;
      return { connected: true, res: way.res, s0, n, vis, to, clean: way.o.clean, at: new Date().toISOString() };
    } catch (e) { err = short(e.message); console.error("owner minutes " + way.panel + " " + JSON.stringify(way.o) + " refused: " + err); }
  }
  return { connected: false, need: [], error: err || "No minute data" };
}
async function minutes(env, ctx, url) {
  const f = parseStatsFilters(url.searchParams);
  if (!f.ok) return fail(f.error, 400);
  const hasCache = typeof caches !== "undefined" && caches.default;
  const key = hasCache && new Request(url.origin + "/api/owner/cache/" + statsCacheKey("min" + Math.floor(Date.now() / 60e3), 0, f.filters, env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id), { method: "GET" });
  if (hasCache && url.searchParams.get("fresh") !== "1") { const hit = await caches.default.match(key); if (hit) { const body = await hit.json(); body.cached = true; return json(body); } }
  const body = await minutesData(env, f.filters);
  if (hasCache && body.connected) ctx.waitUntil(caches.default.put(key, new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": "private, max-age=60" } })).catch((e) => console.error("owner minutes cache: " + e.message)));
  return json(body);
}
/** the cron's part (worker.js, twice a day): the archive keeps growing when nobody opens the dashboard */
export async function archiveStats(env) {
  try { const r = await historyData(env, []); if (r.connected !== true) console.error("owner archive: " + (r.error || (r.need || []).join(", "))); } catch (e) { console.error("owner archive: " + e.message); }
}
async function usage(env) {
  if (!env.CF_ANALYTICS_TOKEN || !env.CF_ACCOUNT_ID) return { connected: false, need: ["CF_ANALYTICS_TOKEN", "CF_ACCOUNT_ID"].filter((k) => !env[k]) };
  const now = new Date(), day = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())), yest = new Date(now.getTime() - 86400e3);
  const WQ = "query ($acc: String!, $from: Time!, $to: Time!, $script: String!) { viewer { accounts(filter: {accountTag: $acc}) { w: workersInvocationsAdaptive(limit: 100, filter: {scriptName: $script, datetime_geq: $from, datetime_leq: $to}) { sum { requests errors subrequests } } } } }";
  const RQ = "query ($acc: String!, $from: Time!, $to: Time!) { viewer { accounts(filter: {accountTag: $acc}) { r: r2StorageAdaptiveGroups(limit: 20, filter: {datetime_geq: $from, datetime_leq: $to}) { max { payloadSize metadataSize objectCount } dimensions { bucketName } } } } }";
  const [w, r] = await Promise.allSettled([
    gql(env, WQ, { acc: env.CF_ACCOUNT_ID, from: day.toISOString(), to: now.toISOString(), script: env.WORKER_NAME || "earthdar" }),
    gql(env, RQ, { acc: env.CF_ACCOUNT_ID, from: yest.toISOString(), to: now.toISOString() }),
  ]);
  const out = { connected: true, limit: FREE_REQUESTS, r2Limit: FREE_R2_BYTES, requests: null, errors: null, r2: null, buckets: [] };
  if (w.status === "fulfilled") { out.requests = 0; out.errors = 0; for (const x of w.value.w || []) { out.requests += x.sum.requests; out.errors += x.sum.errors; } } else { out.requestsError = w.reason.message; console.error("owner usage workers query failed: " + w.reason.message); }
  if (r.status === "fulfilled") {
    const by = {};
    for (const x of r.value.r || []) { const b = x.dimensions.bucketName; by[b] = Math.max(by[b] || 0, x.max.payloadSize + x.max.metadataSize); }
    out.buckets = Object.entries(by).map(([name, bytes]) => ({ name, bytes }));
    out.r2 = out.buckets.reduce((s, b) => s + b.bytes, 0);   // the whole account: the free 10 GB is shared by every site on it
    out.r2Own = out.buckets.filter((b) => /^earthdar/i.test(b.name)).reduce((s, b) => s + b.bytes, 0);   // this site's buckets only
  } else { out.r2Error = r.reason.message; console.error("owner usage r2 query failed: " + r.reason.message); }
  return out;
}
async function jobs(env) {
  const rows = await Promise.all(JOBS.map(async ([name, key]) => {
    try { const o = await env.GFS.head(key); return { name, key, at: o ? o.uploaded.toISOString() : null, bytes: o ? o.size : 0 }; } catch (e) { return { name, key, at: null, bytes: 0 }; }
  }));
  try {
    const o = await env.GFS.get("latest.json");
    if (o) { const m = await o.json(); const row = rows[0]; row.detail = "run " + m.runId; if (m.generated) row.at = m.generated; }
  } catch (e) { /* the upload time stays */ }
  return { jobs: rows };
}

/* ---------- /api/owner/* ---------- */
async function readBody(request, max) {
  const text = await request.text();
  if (text.length > max) throw new Error("Request too large");
  try { const j = JSON.parse(text); return j && typeof j === "object" ? j : {}; } catch (e) { throw new Error("Bad request"); }
}
async function api(request, env, ctx, url) {
  const route = url.pathname.slice("/api/owner/".length), https = url.protocol === "https:", names = cookieNames(https);
  const configured = !!(env.OWNER_PASS_HASH && env.OWNER_EMAIL && secretOk(env.SESSION_SECRET));
  if (route === "session" && request.method === "GET") {
    if (!configured) return json({ state: "out", configured: false });
    if (await readSession(request, env, https)) return json({ state: "in", configured: true });
    const pend = await readToken(env.SESSION_SECRET, cookies(request)[names.p]);
    return json({ state: pend && pend.k === "p" ? "code" : "out", configured: true });
  }
  if (!configured) return fail("The owner area is not set up", 503);
  const post = request.method === "POST";
  if (post) {   // CSRF: the cookie is SameSite=Strict, and the request must also come from this very origin
    if (request.headers.get("origin") !== url.origin) return fail("Forbidden", 403);
    const sfs = request.headers.get("sec-fetch-site");
    if (sfs && sfs !== "same-origin") return fail("Forbidden", 403);
  }
  const store = storeOf(env), now = Date.now();
  const ik = () => ipKey(env.SESSION_SECRET, request.headers.get("cf-connecting-ip"));

  if (route === "login" && post) {
    let body; try { body = await readBody(request, 2048); } catch (e) { return fail(e.message); }
    const key = await ik(), lock = await lockStatus(store, key, now);
    if (lock.locked) return fail("Too many tries", 429, { retryAfter: lock.retryAfter });
    if (!(await verifyPassword(body.password, env.OWNER_PASS_HASH))) {
      const r = await recordFailure(store, key, now);
      return r.locked ? fail("Too many tries", 429, { retryAfter: r.retryAfter }) : fail("Wrong password", 401, { left: r.left });
    }
    if (!(await allowSend(store, now))) return fail("Too many codes sent. Try again later", 429);
    const { id, code } = await createChallenge(store, env.SESSION_SECRET, now);
    try { await sendCode(env, request, code); } catch (e) { await store.del("code/" + id); console.error("owner mail failed: " + e.message); return fail("Could not send the code", 502); }
    const pend = await signToken(env.SESSION_SECRET, { k: "p", id, exp: now + CODE_TTL, ...(body.remember === true ? { r: 1 } : {}) });   // "Remember me for 30 days" is decided at the password step and signed into the pending cookie
    return json({ ok: true, step: "code" }, 200, { "set-cookie": setCookie(names.p, pend, CODE_TTL / 1000, https) });
  }
  if (route === "code" && post) {
    let body; try { body = await readBody(request, 2048); } catch (e) { return fail(e.message); }
    const pend = await readToken(env.SESSION_SECRET, cookies(request)[names.p]);
    if (!pend || pend.k !== "p") return fail("Sign in again", 401, { restart: true });
    const key = await ik(), lock = await lockStatus(store, key, now);
    if (lock.locked) return fail("Too many tries", 429, { retryAfter: lock.retryAfter });
    const r = await checkCode(store, env.SESSION_SECRET, pend.id, body.code, now);
    if (!r.ok) {
      if (r.reason === "format") return fail("Six digits", 400);
      const f = await recordFailure(store, key, now);
      if (f.locked) return fail("Too many tries", 429, { retryAfter: f.retryAfter });
      if (r.reason === "wrong") return fail("Wrong code", 401, { left: r.left });
      return json({ error: "Code expired", restart: true }, 401, { "set-cookie": setCookie(names.p, "", 0, https) });
    }
    await clearFailures(store, key);
    const ttl = pend.r === 1 ? REMEMBER_TTL : SESSION_TTL, sid = hex(randomBytes(16)), token = await signToken(env.SESSION_SECRET, { k: "s", id: sid, exp: now + ttl });
    return json({ ok: true }, 200, { "set-cookie": [setCookie(names.s, token, ttl / 1000, https), setCookie(names.p, "", 0, https)] });
  }

  const session = await readSession(request, env, https);
  if (!session) return fail("Sign in", 401);
  if (route === "logout" && post) {
    await store.put("revoked/" + session.id, { exp: session.exp });
    return json({ ok: true }, 200, { "set-cookie": [setCookie(names.s, "", 0, https), setCookie(names.p, "", 0, https)] });
  }
  try {
    if (route === "site" && request.method === "GET") {
      const [site, { pages }] = await Promise.all([loadSite(env), catalog()]);
      return json({ site, pages: pages.map(({ slug, title, cat, ads, blockedBy }) => ({ slug, title, cat, ads, blockedBy })), placements: PLACEMENTS, fallback: !env.OWNER });
    }
    if (route === "site" && post) {
      let body; try { body = await readBody(request, 262144); } catch (e) { return fail(e.message); }
      const { pages } = await catalog(), r = normalizeSite(body, pages);
      if (!r.ok) return fail(r.error, 400);
      r.site.updated = new Date(now).toISOString();
      await store.put("site.json", r.site);
      await purge(url, env);
      return json({ ok: true, site: r.site });
    }
    if (route === "stats" && request.method === "GET") return stats(request, env, ctx, url);
    if (route === "stats-compare" && request.method === "GET") return statsCompare(env, ctx, url);
    if (route === "history" && request.method === "GET") return history(env, ctx, url);
    if (route === "minutes" && request.method === "GET") return minutes(env, ctx, url);
    if (route === "search" && request.method === "GET") return json(await gscRoute(env, ctx, url));
    if (route === "usage" && request.method === "GET") return json(await usage(env));
    if (route === "jobs" && request.method === "GET") return json(await jobs(env));
  } catch (e) { console.error("owner api " + route + ": " + (e && e.message)); return fail("Something went wrong", 500); }
  return fail("Not found", 404);
}

/** returns a Response for the owner, ads and site-config routes, or null for every other path (worker.js continues with its own routes) */
export async function ownerRoute(request, env, ctx) {
  const url = new URL(request.url), p = url.pathname;
  if (p === "/data/site.json" || p === "/ads.txt") return request.method === "GET" ? (p === "/ads.txt" ? adsTxtRoute(request, env, ctx) : siteJson(request, env, ctx)) : new Response("Method not allowed", { status: 405 });
  if (p === "/owner" || p.startsWith("/owner/")) return page(request, env, url);
  if (p.startsWith("/api/owner/")) return api(request, env, ctx, url);
  return null;
}
