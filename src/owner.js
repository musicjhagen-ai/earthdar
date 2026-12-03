/* Owner area and ads settings, served by the Worker (the logic itself is in owner-lib.js, tested in Node by tools/owner.test.mjs).
     /owner, /owner/*        the sign-in page and dashboard (static files in public/owner/, served here so that only this route needs the Worker)
     /api/owner/*            session, login, code, logout, site (read/save), stats, usage, jobs; everything but session/login/code needs the session cookie
     /data/site.json         PUBLIC, cached 5 min: what a page needs to show ads and load the analytics beacon (never the email, never the site tag)
     /ads.txt                PUBLIC: the AdSense line, built from the saved publisher ID (404 until one is saved)
   Secrets (wrangler secret put, set by the owner): OWNER_EMAIL, OWNER_PASS_HASH, SESSION_SECRET; for the dashboard's numbers CF_ANALYTICS_TOKEN, CF_ACCOUNT_ID.
   Bindings: OWNER (R2 bucket earthdar-owner: settings, codes, lockout counters; no expiry rule), MAIL (send_email), GFS (read-only here: job times).
   Without OWNER the code falls back to the GFS bucket under owner/, but that bucket expires every object after 5 days, so the settings would vanish.
   Dev only: DEV_LOG_CODE=1 in .dev.vars prints the code to the console (and only on localhost). */
import {
  PLACEMENTS, SESSION_TTL, CODE_TTL, emptySite, normalizeSite, publicSite, adsTxt, jsonStore, verifyPassword, signToken, readToken, secretOk, ipKey,
  lockStatus, recordFailure, clearFailures, allowSend, createChallenge, checkCode, randomBytes, hex,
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
// Views and visits of earthdar.com only. CLEAN also drops page loads from headless (automated) browsers, the only bot traffic the beacon can see;
// if Cloudflare refuses a CLEAN field the query runs again without it (BASE), so the page never goes blank over a filter.
const BASE = "{datetime_geq: $from}, {datetime_leq: $to}, {siteTag: $tag}";
const CLEAN = BASE + ', {requestHost_in: ["earthdar.com", "www.earthdar.com"]}, {userAgentBrowser_notlike: "%Headless%"}';
const statsQ = (f) => {
  const F = "filter: {AND: [" + f + "]}";
  const group = (alias, dim, limit = 10) => alias + ": rumPageloadEventsAdaptiveGroups(limit: " + limit + ", orderBy: [count_DESC], " + F + ") { count dimensions { " + dim + " } }";
  return "query ($acc: String!, $from: Time!, $to: Time!, $tag: String!) { viewer { accounts(filter: {accountTag: $acc}) { total: rumPageloadEventsAdaptiveGroups(limit: 1, " + F + ") { count sum { visits } } " +
    [group("pages", "requestPath"), group("countries", "countryName"), group("referrers", "refererHost"), group("devices", "deviceType")].join(" ") +
    // one row per hour (30 days = 720 rows): the page sums them into the owner's own local hours or days, so days end at local midnight, not UTC
    " series: rumPageloadEventsAdaptiveGroups(limit: 800, orderBy: [datetimeHour_ASC], " + F + ") { count dimensions { datetimeHour } } } } }";
};
const RANGES = { "24h": 24 * 3600e3, "7d": 7 * 86400e3, "30d": 30 * 86400e3 };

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
async function stats(env, url) {
  const range = RANGES[url.searchParams.get("range")] ? url.searchParams.get("range") : "7d";
  const site = await loadSite(env), need = [];
  if (!env.CF_ANALYTICS_TOKEN) need.push("CF_ANALYTICS_TOKEN");
  if (!env.CF_ACCOUNT_ID) need.push("CF_ACCOUNT_ID");
  if (!site.stats.token && !site.stats.tag) need.push("site tag");   // automatic Web Analytics setup has a site tag and no beacon token
  if (need.length) return { connected: false, need };
  const tag = await siteTag(env, site);
  if (!tag) return { connected: false, need: ["site tag"] };
  const to = new Date();
  // the page sends the start of its range (local midnight N-1 days ago for 7 d / 30 d), so the totals match the bars; anything odd falls back to a rolling range
  let from = new Date(Date.parse(url.searchParams.get("from") || "") || to.getTime() - RANGES[range]);
  if (!(to - from > 0 && to - from <= RANGES[range] + 86400e3)) from = new Date(to.getTime() - RANGES[range]);
  const vars = { acc: env.CF_ACCOUNT_ID, from: from.toISOString(), to: to.toISOString(), tag };
  let a, clean = true;
  try { a = await gql(env, statsQ(CLEAN), vars); }
  catch (e) {
    console.error("owner stats clean query failed, using the plain one: " + e.message);
    clean = false;
    try { a = await gql(env, statsQ(BASE), vars); } catch (e2) { console.error("owner stats query failed: " + e2.message); return { connected: false, need: [], error: e2.message }; }
  }
  const list = (rows, empty) => (rows || []).map((r) => ({ k: Object.values(r.dimensions)[0] || empty, n: r.count }));
  const t = (a.total && a.total[0]) || { count: 0, sum: { visits: 0 } };
  return {
    connected: true, range, clean, from: from.toISOString(), to: to.toISOString(), views: t.count, visits: t.sum.visits,
    pages: list(a.pages, "/"), countries: list(a.countries, "Unknown"), referrers: list(a.referrers, "Direct"), devices: list(a.devices, "Unknown"),
    hours: (a.series || []).map((r) => ({ t: r.dimensions.datetimeHour, n: r.count })),
  };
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
    out.r2 = out.buckets.reduce((s, b) => s + b.bytes, 0);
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
    const pend = await signToken(env.SESSION_SECRET, { k: "p", id, exp: now + CODE_TTL });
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
    const sid = hex(randomBytes(16)), token = await signToken(env.SESSION_SECRET, { k: "s", id: sid, exp: now + SESSION_TTL });
    return json({ ok: true }, 200, { "set-cookie": [setCookie(names.s, token, SESSION_TTL / 1000, https), setCookie(names.p, "", 0, https)] });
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
    if (route === "stats" && request.method === "GET") return json(await stats(env, url));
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
