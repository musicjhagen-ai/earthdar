/* Google Search Console numbers for /owner (Search tab): clicks, impressions, CTR and position, by day, query, page, country and device.
   Auth: a Google Cloud service account that the owner added as a user of the earthdar.com property in Search Console. Its JSON key is the Worker
   secret GSC_KEY (the whole file). The Worker signs a JWT with the key (RS256, WebCrypto) and trades it for an access token (kept ~55 min per isolate).
   Optional GSC_SITE picks the property ("sc-domain:earthdar.com" or "https://earthdar.com/"); without it the first property naming earthdar.com is used.
   Free: the Search Console API has no charge; answers are cached 1 h in the Cache API, so a day of owner visits is a handful of API calls. */

const SCOPE = "https://www.googleapis.com/auth/webmasters.readonly";
const API = "https://searchconsole.googleapis.com/webmasters/v3/sites/";
export const GSC_RANGES = { "7d": 7, "28d": 28, "3m": 90, "16m": 486 };   // 16m = everything Search Console keeps (the Stats tab's day table)
const TTL = 3600;

let tokenCache = null, siteCache = null;

const b64url = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
const b64urlText = (s) => b64url(new TextEncoder().encode(s));

function readKey(env) {
  let k; try { k = JSON.parse(env.GSC_KEY || ""); } catch (e) { return null; }
  return k && k.client_email && k.private_key ? k : null;
}

async function accessToken(key) {
  if (tokenCache && tokenCache.email === key.client_email && tokenCache.exp > Date.now() + 60e3) return tokenCache.token;
  const now = Math.floor(Date.now() / 1000);
  const head = b64urlText(JSON.stringify({ alg: "RS256", typ: "JWT" }));
  const claim = b64urlText(JSON.stringify({ iss: key.client_email, scope: SCOPE, aud: "https://oauth2.googleapis.com/token", iat: now, exp: now + 3600 }));
  const pem = key.private_key.replace(/-----[^-]+-----/g, "").replace(/\s+/g, "");
  const der = Uint8Array.from(atob(pem), (c) => c.charCodeAt(0));
  const ck = await crypto.subtle.importKey("pkcs8", der, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["sign"]);
  const sig = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", ck, new TextEncoder().encode(head + "." + claim));
  const r = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: "grant_type=" + encodeURIComponent("urn:ietf:params:oauth:grant-type:jwt-bearer") + "&assertion=" + head + "." + claim + "." + b64url(sig),
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok || !j.access_token) throw new Error("Google sign-in failed: " + (j.error_description || j.error || r.status));
  tokenCache = { email: key.client_email, token: j.access_token, exp: Date.now() + (j.expires_in || 3600) * 1000 };
  return j.access_token;
}

async function g(token, path, body) {
  const r = await fetch(path, body ? { method: "POST", headers: { authorization: "Bearer " + token, "content-type": "application/json" }, body: JSON.stringify(body) } : { headers: { authorization: "Bearer " + token } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error((j.error && j.error.message) || "Search Console " + r.status);
  return j;
}

async function siteUrl(env, token) {
  if (env.GSC_SITE) return env.GSC_SITE;
  if (siteCache) return siteCache;
  const j = await g(token, API.slice(0, -1));
  const list = (j.siteEntry || []).filter((s) => /earthdar\.com/.test(s.siteUrl) && s.permissionLevel !== "siteUnverifiedUser").map((s) => s.siteUrl);
  if (!list.length) throw new Error("The service account cannot see earthdar.com: add it as a user in Search Console");
  siteCache = list.find((s) => s.startsWith("sc-domain:")) || list[0];
  return siteCache;
}

const day = (d) => d.toISOString().slice(0, 10);

/** the whole Search tab for one range: totals, the previous period's totals, a daily series and the breakdown tables */
export async function gscData(env, range, allPages = false) {
  const key = readKey(env);
  if (!key) return { connected: false, need: ["GSC_KEY"] };
  const token = await accessToken(key);
  const site = await siteUrl(env, token);
  const n = GSC_RANGES[range];
  // Search Console days are Pacific days, and the newest one or two are still being counted (partial numbers would pull every total, average and change down):
  // the window ends two days back, so every day in it is complete
  const end = new Date(Date.now() - 2 * 86400e3), start = new Date(end.getTime() - (n - 1) * 86400e3);
  const pEnd = new Date(start.getTime() - 86400e3), pStart = new Date(pEnd.getTime() - (n - 1) * 86400e3);
  const base = { startDate: day(start), endDate: day(end), dataState: "all" };
  const q = (extra) => g(token, API + encodeURIComponent(site) + "/searchAnalytics/query", Object.assign({}, base, extra));
  const parts = await Promise.allSettled([
    q({}),
    q({ startDate: day(pStart), endDate: day(pEnd) }),
    q({ dimensions: ["date"], rowLimit: 1000 }),
    q({ dimensions: ["query"], rowLimit: 250 }),
    q({ dimensions: ["page"], rowLimit: 250 }),
    q({ dimensions: ["country"], rowLimit: 250 }),
    q({ dimensions: ["device"], rowLimit: 10 }),
    // the owner projection asks for every page (each page has its own ceiling)
    ...(allPages ? [q({ dimensions: ["page"], rowLimit: 25000 })] : []),
  ]);
  const errors = {};
  const rows = (i, name) => { const p = parts[i]; if (p.status === "rejected") { errors[name] = p.reason.message; return null; } return p.value.rows || []; };
  const tot = (r) => (r && r[0] ? { c: r[0].clicks, i: r[0].impressions, ctr: r[0].ctr, pos: r[0].position } : r ? { c: 0, i: 0, ctr: 0, pos: null } : null);
  const table = (r) => (r ? r.map((x) => ({ k: x.keys[0], c: x.clicks, i: x.impressions, ctr: x.ctr, pos: x.position })) : null);
  const allFailed = parts.every((p) => p.status === "rejected");
  if (allFailed) throw new Error(parts[0].reason.message);
  return {
    connected: true, site, range, from: base.startDate, to: base.endDate, at: new Date().toISOString(),
    total: tot(rows(0, "total")), prev: tot(rows(1, "prev")),
    days: (rows(2, "days") || []).map((x) => ({ d: x.keys[0], c: x.clicks, i: x.impressions, ctr: x.ctr, pos: x.position })),
    tables: { query: table(rows(3, "query")), page: table(rows(4, "page")), country: table(rows(5, "country")), device: table(rows(6, "device")), ...(allPages ? { allPages: table(rows(7, "allPages")) } : {}) },
    errors,
  };
}

/** /api/owner/search?range=7d|28d|3m[&fresh=1], cached 1 h per range */
export async function gscRoute(env, ctx, url) {
  const range = GSC_RANGES[url.searchParams.get("range")] ? url.searchParams.get("range") : "28d", allPages = url.searchParams.get("pages") === "all";
  const hasCache = typeof caches !== "undefined" && caches.default;
  const ck = hasCache && new Request(url.origin + "/api/owner/cache/gsc/" + range + (allPages ? "-all" : "") + "?v=" + ((env.CF_VERSION_METADATA && env.CF_VERSION_METADATA.id) || "0"), { method: "GET" });
  if (hasCache && url.searchParams.get("fresh") !== "1") {
    const hit = await caches.default.match(ck);
    if (hit) { const body = await hit.json(); body.cached = true; return body; }
  }
  let body;
  try { body = await gscData(env, range, allPages); } catch (e) { console.error("owner search: " + e.message); return { connected: false, error: e.message }; }
  if (hasCache && body.connected) ctx.waitUntil(caches.default.put(ck, new Response(JSON.stringify(body), { headers: { "content-type": "application/json", "cache-control": "private, max-age=" + TTL } })).catch(() => {}));
  return body;
}
