/* Owner area: the logic that needs no Worker runtime (password hash, signed cookies, emailed code, lockout, site settings, the ads rule).
   src/owner.js wires it to the Worker, tools/set-owner-secrets.mjs uses the hash and the passphrase maker, tools/owner.test.mjs tests it in Node.
   Everything here uses WebCrypto and plain JS, so the same file runs in a Worker and in Node 18+.

   Secrets (set by the owner himself, never written to a file or a command line; tools/set-owner-secrets.mjs pipes them into `wrangler secret put`):
     OWNER_PASS_HASH   sha256:<salt hex>:<hash hex>   hash = SHA-256(salt bytes + UTF-8 of the normalized passphrase)
     SESSION_SECRET    random, at least 32 characters; signs the cookies and keys the code digests and IP hashes
     OWNER_EMAIL       where the sign-in code goes (must be a verified Email Routing destination address)

   Why one fast SHA-256 and not PBKDF2: a free Worker gets 10 ms of CPU per request, and 100k PBKDF2 iterations need far more. The passphrase is five
   random words from the 7,776-word EFF list (about 64 bits), a salted fast hash is enough for that, and an attacker also needs the emailed code
   and gets 5 tries per IP and 15 minutes of lockout. */

const enc = new TextEncoder();
const dec = new TextDecoder();

/* ---------- bytes ---------- */
export const hex = (u8) => Array.from(u8, (b) => b.toString(16).padStart(2, "0")).join("");
export function unhex(s) {
  if (typeof s !== "string" || s.length % 2 || !/^[0-9a-f]*$/i.test(s)) throw new Error("bad hex");
  return Uint8Array.from(s.match(/../g) || [], (h) => parseInt(h, 16));
}
export const b64u = (u8) => btoa(String.fromCharCode(...u8)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
export function unb64u(s) {
  if (typeof s !== "string" || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error("bad base64url");
  return Uint8Array.from(atob(s.replace(/-/g, "+").replace(/_/g, "/")), (c) => c.charCodeAt(0));
}
export function timingEqual(a, b) {
  if (a.length !== b.length) return false;
  let d = 0;
  for (let i = 0; i < a.length; i++) d |= a[i] ^ b[i];
  return d === 0;
}
export const randomBytes = (n) => crypto.getRandomValues(new Uint8Array(n));
const sha256 = async (bytes) => new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));

/* ---------- password ---------- */
/** what is typed is compared in this form: Unicode-normalized, trimmed, lower case, one space between words */
export const normalizePassword = (s) => String(s || "").normalize("NFKC").trim().toLowerCase().replace(/\s+/g, " ");

async function passwordDigest(password, salt) {
  const p = enc.encode(normalizePassword(password));
  const all = new Uint8Array(salt.length + p.length);
  all.set(salt, 0); all.set(p, salt.length);
  return sha256(all);
}
/** the OWNER_PASS_HASH value for a password: sha256:<salt hex>:<hash hex> */
export async function makePasswordHash(password, salt = randomBytes(16)) {
  return "sha256:" + hex(salt) + ":" + hex(await passwordDigest(password, salt));
}
export async function verifyPassword(password, stored) {
  const m = /^sha256:([0-9a-f]{16,128}):([0-9a-f]{64})$/i.exec(String(stored || ""));
  if (!m || typeof password !== "string" || password.length > 400) return false;
  return timingEqual(await passwordDigest(password, unhex(m[1])), unhex(m[2]));
}

/** five random words of a diceware list (the EFF large list: 7776 lines "11111<TAB>word"); `randomInt(lo, hi)` is crypto.randomInt in Node */
export function parseWordlist(text) {
  const words = String(text).split(/\r?\n/).filter((l) => l.trim()).map((l) => l.split(/\s+/)[1]);
  if (words.length !== 7776 || words.some((w) => !/^[a-z-]+$/.test(w || ""))) throw new Error("the word list must have 7776 lines of 'dice digits, a tab, a word' (got " + words.length + ")");
  return words;
}
export function makePassphrase(words, randomInt, count = 5) {
  if (words.length !== 7776) throw new Error("need the 7776-word list");
  return Array.from({ length: count }, () => words[randomInt(0, words.length)]).join(" ");
}

/* ---------- signed values (cookies) ---------- */
const hmacKey = (secret) => crypto.subtle.importKey("raw", enc.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign", "verify"]);
export async function hmac(secret, data) { return new Uint8Array(await crypto.subtle.sign("HMAC", await hmacKey(secret), enc.encode(data))); }
export const secretOk = (s) => typeof s === "string" && s.length >= 32;

/** token = base64url(JSON payload) + "." + base64url(HMAC-SHA256); payload { k: "s" session | "p" pending code step, id, exp (ms) } */
export async function signToken(secret, payload) {
  const body = b64u(enc.encode(JSON.stringify(payload)));
  return body + "." + b64u(await hmac(secret, "token:" + body));
}
/** the payload of a genuine, unexpired token, else null */
export async function readToken(secret, token, now = Date.now()) {
  try {
    const parts = String(token || "").split(".");
    if (parts.length !== 2 || parts[0].length > 600) return null;
    const ok = await crypto.subtle.verify("HMAC", await hmacKey(secret), unb64u(parts[1]), enc.encode("token:" + parts[0]));
    if (!ok) return null;
    const p = JSON.parse(dec.decode(unb64u(parts[0])));
    return p && typeof p.exp === "number" && p.exp > now ? p : null;
  } catch (e) { return null; }
}
export const ipKey = async (secret, ip) => hex(await hmac(secret, "ip:" + (ip || "unknown"))).slice(0, 32);

/* ---------- the emailed code ---------- */
export const CODE_TTL = 10 * 60 * 1000;   // 10 minutes
export const CODE_TRIES = 5;
export const SESSION_TTL = 12 * 60 * 60 * 1000;   // 12 hours
export const REMEMBER_TTL = 30 * 24 * 60 * 60 * 1000;   // "Remember me": 30 days
export const LOCK_FAILS = 5;
export const LOCK_MS = 15 * 60 * 1000;
export const SEND_MAX = 6, SEND_WINDOW = 60 * 60 * 1000;   // at most 6 emailed codes an hour, all visitors together

/** six digits, every value equally likely (values that would bias the result are thrown away) */
export function randomCode() {
  const limit = Math.floor(2 ** 32 / 1e6) * 1e6, a = new Uint32Array(1);
  do crypto.getRandomValues(a); while (a[0] >= limit);
  return String(a[0] % 1e6).padStart(6, "0");
}
const codeDigest = async (secret, id, code) => hex(await hmac(secret, "code:" + id + ":" + code));

/** a store is { get(key) -> object | null, put(key, object), del(key) } (src/owner.js builds one on R2, the test on a Map) */
export async function createChallenge(store, secret, now = Date.now(), code = randomCode()) {
  const id = hex(randomBytes(16));
  await store.put("code/" + id, { d: await codeDigest(secret, id, code), exp: now + CODE_TTL, tries: 0 });
  return { id, code };
}
/** { ok: true } and the code is used up; or { ok: false, reason: "format" | "used" | "expired" | "tries" | "wrong", left } */
export async function checkCode(store, secret, id, code, now = Date.now()) {
  if (!/^[0-9a-f]{32}$/.test(String(id)) || !/^\d{6}$/.test(String(code))) return { ok: false, reason: "format" };
  const key = "code/" + id, rec = await store.get(key);
  if (!rec) return { ok: false, reason: "used" };
  if (rec.exp <= now) { await store.del(key); return { ok: false, reason: "expired" }; }
  if (rec.tries >= CODE_TRIES) { await store.del(key); return { ok: false, reason: "tries" }; }
  const good = timingEqual(enc.encode(await codeDigest(secret, id, code)), enc.encode(rec.d));
  if (good) { await store.del(key); return { ok: true }; }
  rec.tries++;
  if (rec.tries >= CODE_TRIES) { await store.del(key); return { ok: false, reason: "tries", left: 0 }; }
  await store.put(key, rec);
  return { ok: false, reason: "wrong", left: CODE_TRIES - rec.tries };
}

/* ---------- lockout: 5 wrong passwords (or codes) from one IP lock that IP out for 15 minutes ---------- */
export async function lockStatus(store, key, now = Date.now()) {
  const rec = await store.get("fail/" + key);
  if (rec && rec.lock && rec.lock > now) return { locked: true, retryAfter: Math.ceil((rec.lock - now) / 1000) };
  return { locked: false };
}
export async function recordFailure(store, key, now = Date.now()) {
  let rec = await store.get("fail/" + key);
  if (!rec || (rec.lock && rec.lock <= now) || now - rec.t0 > LOCK_MS) rec = { n: 0, t0: now };
  rec.n++;
  if (rec.n >= LOCK_FAILS) rec.lock = now + LOCK_MS;
  await store.put("fail/" + key, rec);
  return rec.lock ? { locked: true, retryAfter: Math.ceil((rec.lock - now) / 1000) } : { locked: false, left: LOCK_FAILS - rec.n };
}
export const clearFailures = (store, key) => store.del("fail/" + key);
/** a ceiling on emailed codes, so that nobody who knows the password can fill the owner's inbox */
export async function allowSend(store, now = Date.now()) {
  let rec = await store.get("sends");
  if (!rec || now - rec.t0 > SEND_WINDOW) rec = { n: 0, t0: now };
  if (rec.n >= SEND_MAX) return false;
  rec.n++; await store.put("sends", rec);
  return true;
}

/* ---------- site settings and the ads rule ----------
   pages: [{ slug, ads, unsafe: [layer ids whose data does not allow ads] }] built from the catalog (src/catalog.js; `ads` is true only when every data
   source of the page allows ad-supported use). A page whose `ads` is false can never be switched on: not when saving, not when serving. */
export const PLACEMENTS = ["landing-top", "landing-bottom", "category", "map-corner", "map-strip"];
const PUB = /^ca-pub-\d{10,20}$/, SLOT = /^\d{6,20}$/, TOKEN = /^[A-Za-z0-9]{16,64}$/;
// an Amazon Associates tracking ID (store ID), like earthdar-20; empty = no affiliate links anywhere (public/js/gear.js)
export const AMAZON_TAG = /^[A-Za-z0-9][A-Za-z0-9-]{0,62}-\d{2}$/;
export const GYG_ID = /^[A-Za-z0-9]{4,20}$/;   // GetYourGuide partner ID (tours: aurora, eclipse trips; public/js/trips.js)
export const emptySite = () => ({ v: 1, ads: { on: false, pub: "", slots: Object.fromEntries(PLACEMENTS.map((p) => [p, ""])), pages: [] }, aff: { amazon: "", gyg: "" }, stats: { token: "", tag: "" }, updated: null });

/** check what the owner sends; { ok: true, site } or { ok: false, error } */
export function normalizeSite(input, pages) {
  const bad = (error) => ({ ok: false, error });
  if (!input || typeof input !== "object" || !input.ads || typeof input.ads !== "object") return bad("Nothing to save");
  const a = input.ads, st = input.stats && typeof input.stats === "object" ? input.stats : {}, site = emptySite();
  const pub = String(a.pub || "").trim();
  if (pub && !PUB.test(pub)) return bad("Publisher ID looks like ca-pub-1234567890123456");
  site.ads.pub = pub;
  for (const p of PLACEMENTS) {
    const v = String((a.slots && a.slots[p]) || "").trim();
    if (v && !SLOT.test(v)) return bad("Slot ID for " + p + " is digits only");
    site.ads.slots[p] = v;
  }
  site.ads.on = a.on === true;
  if (site.ads.on && !pub) return bad("Add the publisher ID before switching ads on");
  const list = Array.isArray(a.pages) ? a.pages : [], seen = new Set();
  for (const slug of list) {
    const p = pages.find((q) => q.slug === slug);
    if (!p) return bad("No such page: " + String(slug).slice(0, 60));
    if (!p.ads) return bad(p.slug + ": its data sources do not allow ads, so ads cannot be switched on there");
    if (!seen.has(slug)) { seen.add(slug); site.ads.pages.push(slug); }
  }
  const amazon = String((input.aff && input.aff.amazon) || "").trim();
  if (amazon && !AMAZON_TAG.test(amazon)) return bad("Amazon tag looks like earthdar-20");
  site.aff.amazon = amazon;
  const gyg = String((input.aff && input.aff.gyg) || "").trim();
  if (gyg && !GYG_ID.test(gyg)) return bad("GetYourGuide partner ID is letters and digits");
  site.aff.gyg = gyg;
  for (const k of ["token", "tag"]) {
    const v = String(st[k] || "").trim();
    if (v && !TOKEN.test(v)) return bad("Analytics " + k + " is letters and digits only");
    site.stats[k] = v;
  }
  return { ok: true, site };
}

/** what GET /data/site.json says: only what a page needs (never the email, never the site tag). A page with ads:false is dropped here even if an older save lists it. */
export function publicSite(site, pages, push) {
  const s = site && site.v === 1 ? site : emptySite();
  const allowed = new Set(pages.filter((p) => p.ads).map((p) => p.slug));
  const on = s.ads.on === true && PUB.test(s.ads.pub || "");
  const out = { v: 1, ads: { on: false }, stats: { token: TOKEN.test((s.stats && s.stats.token) || "") ? s.stats.token : "" } };
  const amazon = s.aff && s.aff.amazon;
  if (AMAZON_TAG.test(amazon || "")) out.aff = { amazon };
  const gyg = s.aff && s.aff.gyg;
  if (GYG_ID.test(gyg || "")) out.aff = Object.assign(out.aff || {}, { gyg });   // affiliate links (public/js/gear.js): independent of the ads switch
  if (push) out.push = { key: push };   // the public VAPID key for web push alerts (public/js/alerts.js)
  if (!on) return out;
  const slugs = (s.ads.pages || []).filter((x) => allowed.has(x));
  const slots = {};
  for (const p of PLACEMENTS) if (SLOT.test((s.ads.slots && s.ads.slots[p]) || "")) slots[p] = s.ads.slots[p];
  const block = new Set();
  for (const slug of slugs) for (const id of pages.find((p) => p.slug === slug).unsafe || []) block.add(id);
  out.ads = { on: true, pub: s.ads.pub, slots, pages: slugs, block: [...block].sort() };
  return out;
}
/** the ads.txt line Google wants: ca-pub-123 becomes pub-123; empty until a publisher ID is saved */
export function adsTxt(site) {
  const pub = site && site.ads && site.ads.pub;
  return PUB.test(pub || "") ? "google.com, " + pub.slice(3) + ", DIRECT, f08c47fec0942fa0\n" : "";
}

/** a JSON store on an R2 bucket (or anything with get/put/delete shaped like it); keys get `prefix` */
export function jsonStore(bucket, prefix = "") {
  return {
    async get(k) { const o = await bucket.get(prefix + k); if (!o) return null; try { return await o.json(); } catch (e) { return null; } },
    async put(k, v) { await bucket.put(prefix + k, JSON.stringify(v), { httpMetadata: { contentType: "application/json" } }); },
    async del(k) { await bucket.delete(prefix + k); },
  };
}

/* ---------- Stats: dashboard filters and the GraphQL queries (Cloudflare Web Analytics, dataset rumPageloadEventsAdaptiveGroups) ----------
   The page sends filters as query params (?country=US&path=/radar); only these keys are read, each value is checked here and goes into the
   query as a GraphQL VARIABLE ($f_country ...), never into the query text. Several filters combine with AND. */
export const STAT_DIMS = { path: "requestPath", country: "countryName", referrer: "refererHost", device: "deviceType", browser: "userAgentBrowser", os: "userAgentOS" };
export const FILTER_MAX = 200;
/** { ok: true, filters: [[key, value], ...] sorted by key } or { ok: false, error }. An empty value is allowed (it is the Direct referrer, the Unknown country ...). */
export function parseStatsFilters(params) {
  const filters = [];
  for (const key of Object.keys(STAT_DIMS)) {
    const all = params.getAll(key);
    if (!all.length) continue;
    if (all.length > 1) return { ok: false, error: "One value per filter" };
    const v = all[0];
    if (typeof v !== "string" || v.length > FILTER_MAX) return { ok: false, error: "Filter too long" };
    if (/[\u0000-\u001f\u007f]/.test(v)) return { ok: false, error: "Bad filter" };
    if (key === "country" && v && !/^[A-Z0-9]{2}$/.test(v)) return { ok: false, error: "Bad country" };
    if (key === "path" && v && v[0] !== "/") return { ok: false, error: "Bad path" };
    filters.push([key, v]);
  }
  return { ok: true, filters };
}

// earthdar.com only, and no headless (automated) browsers; `clean: false` is the plain fallback for when Cloudflare refuses one of these fields
const COND_BASE = ["{datetime_geq: $from}", "{datetime_leq: $to}", "{siteTag: $tag}"];
const COND_CLEAN = ['{requestHost_in: ["earthdar.com", "www.earthdar.com"]}', '{userAgentBrowser_notlike: "%Headless%"}'];
/** the filter argument, the variable declarations and the variable values for the dashboard filters */
export function statsWhere(filters, clean) {
  const conds = COND_BASE.concat(clean ? COND_CLEAN : []), decl = [], vars = {};
  for (const [key, value] of filters) {
    const dim = STAT_DIMS[key];
    if (!dim) throw new Error("unknown filter " + key);
    decl.push("$f_" + key + ": String!"); conds.push("{" + dim + ": $f_" + key + "}"); vars["f_" + key] = String(value);
  }
  return { where: "filter: {AND: [" + conds.join(", ") + "]}", decl, vars };
}
// each panel is its own query, so a field Cloudflare refuses empties only that panel
//   si: ask for avg { sampleInterval } (the page scales sampled counts with it); conf: the total also asks Cloudflare's own estimate (confidence)
export const STAT_PANELS = ["total", "hours", "prev", "load", "loadPrev"].concat(Object.keys(STAT_DIMS).map((k) => "t_" + k));
/** the time dimension of the by-the-minute read (the Hour range), by slot length in minutes */
export const MINUTE_DIMS = { min1: "datetimeMinute", min5: "datetimeFiveMinutes", min15: "datetimeFifteenMinutes" };
export function statsQuery(panel, filters, { clean = true, si = true, conf = false } = {}) {
  const { where, decl, vars } = statsWhere(filters, clean);
  const head = "query ($acc: String!, $from: Time!, $to: Time!, $tag: String!" + decl.map((d) => ", " + d).join("") + ") { viewer { accounts(filter: {accountTag: $acc}) { ";
  const m = "count sum { visits }" + (si ? " avg { sampleInterval }" : "");
  let body;
  if (panel === "total") body = "rows: rumPageloadEventsAdaptiveGroups(limit: 1, " + where + ") { " + m + (conf ? " confidence(level: 0.95) { count { estimate sampleSize } sum { visits { estimate } } }" : "") + " }";
  // one row per hour with traffic (a year = 8760 at most): the page sums them into the bars of its rolling window
  else if (panel === "hours" || panel === "prev") body = "rows: rumPageloadEventsAdaptiveGroups(limit: 10000, orderBy: [datetimeHour_ASC], " + where + ") { " + m + " dimensions { datetimeHour } }";
  else if (MINUTE_DIMS[panel]) body = "rows: rumPageloadEventsAdaptiveGroups(limit: 1000, orderBy: [" + MINUTE_DIMS[panel] + "_ASC], " + where + ") { " + m + " dimensions { " + MINUTE_DIMS[panel] + " } }";
  else if (panel === "load" || panel === "loadPrev") body = "rows: rumPerformanceEventsAdaptiveGroups(limit: 1, " + where + ") { count quantiles { pageLoadTimeP50 } }";
  else if (panel.startsWith("t_") && STAT_DIMS[panel.slice(2)]) body = "rows: rumPageloadEventsAdaptiveGroups(limit: 100, orderBy: [count_DESC], " + where + ") { " + m + " dimensions { " + STAT_DIMS[panel.slice(2)] + " } }";
  else throw new Error("unknown panel " + panel);
  return { query: head + body + " } } }", vars };
}
/** the Cache API key part for one stats answer: range, start rounded down to 5 minutes, the filters (sorted) and the deploy version */
export function statsCacheKey(range, fromMs, filters, version) {
  const q = new URLSearchParams({ range, from: String(Math.floor(fromMs / 300e3) * 300e3), v: version || "0" });
  for (const [k, v] of filters) q.set(k, v);
  return "stats?" + q.toString();
}
