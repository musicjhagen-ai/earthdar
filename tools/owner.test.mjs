// Tests for the owner area:  node tools/owner.test.mjs
// Part 1 tests src/owner-lib.js (password hash, signed cookies, emailed code, lockout, site settings and the per-page ads rule).
// Part 2 drives src/owner.js end to end with a fake R2 bucket and throwaway secrets generated here (no real email, no real password, nothing written).
import test from "node:test";
import assert from "node:assert/strict";
import { randomInt, randomBytes } from "node:crypto";
import * as L from "../src/owner-lib.js";
import { ownerRoute } from "../src/owner.js";
import { PAGES, adUnsafe, LAYERS } from "../src/catalog.js";

const mapStore = () => { const m = new Map(); return { m, get: async (k) => (m.has(k) ? structuredClone(m.get(k)) : null), put: async (k, v) => void m.set(k, structuredClone(v)), del: async (k) => void m.delete(k) }; };
const SECRET = randomBytes(24).toString("hex");
const MIN = 60 * 1000;

/* ---------------------------------------------------------------- password */
test("password hash: right password verifies, wrong does not, format is sha256:<salt>:<hash>", async () => {
  const salt = Uint8Array.from({ length: 16 }, (_, i) => i * 7 + 1);
  const h = await L.makePasswordHash("Plaid hurricane arousal sixtyfold brigade", salt);
  assert.match(h, /^sha256:[0-9a-f]{32}:[0-9a-f]{64}$/);
  assert.ok(await L.verifyPassword("plaid hurricane arousal sixtyfold brigade", h));
  assert.ok(await L.verifyPassword("  PLAID   hurricane arousal sixtyfold brigade \n", h), "case and spacing are normalized");
  assert.ok(!(await L.verifyPassword("plaid hurricane arousal sixtyfold brigades", h)));
  assert.ok(!(await L.verifyPassword("", h)));
  assert.ok(!(await L.verifyPassword("x".repeat(500), h)));
  for (const bad of ["", null, undefined, "sha256:zz:zz", "sha256:" + "00".repeat(16) + ":" + "00".repeat(31), "plain"]) assert.ok(!(await L.verifyPassword("plaid hurricane arousal sixtyfold brigade", bad)));
});
test("password hash: the salt matters", async () => {
  const a = await L.makePasswordHash("same words here"), b = await L.makePasswordHash("same words here");
  assert.notEqual(a, b);
  assert.ok(await L.verifyPassword("same words here", a) && await L.verifyPassword("same words here", b));
});
test("passphrase: needs the 7776-line list; five words", () => {
  const list = Array.from({ length: 7776 }, (_, i) => String(i).padStart(5, "1").replace(/\d/g, (d) => ((+d % 6) + 1)) + "\tw" + "abcdefghij"[i % 10] + "x".repeat(i % 7) + String.fromCharCode(97 + (i % 26)) + String.fromCharCode(97 + ((i >> 5) % 26)) + String.fromCharCode(97 + ((i >> 10) % 26))).join("\n");
  const words = L.parseWordlist(list + "\n");
  assert.equal(words.length, 7776);
  assert.throws(() => L.parseWordlist(list.split("\n").slice(0, 7775).join("\n")), /7776/);
  assert.throws(() => L.parseWordlist("<html>not a list</html>"), /7776/);
  const p = L.makePassphrase(words, randomInt, 5);
  assert.equal(p.split(" ").length, 5);
  assert.ok(p.split(" ").every((w) => words.includes(w)));
  assert.equal(L.makePassphrase(words, () => 3), [words[3], words[3], words[3], words[3], words[3]].join(" "));
  assert.throws(() => L.makePassphrase(words.slice(0, 100), randomInt));
});

/* ---------------------------------------------------------------- cookies */
test("cookie signing: genuine token reads back; tampered, expired, foreign-key and malformed tokens do not", async () => {
  const now = Date.now(), tok = await L.signToken(SECRET, { k: "s", id: "ab", exp: now + MIN });
  assert.deepEqual(await L.readToken(SECRET, tok, now), { k: "s", id: "ab", exp: now + MIN });
  const [body, sig] = tok.split(".");
  const forged = L.b64u(new TextEncoder().encode(JSON.stringify({ k: "s", id: "ab", exp: now + 99 * MIN })));
  assert.equal(await L.readToken(SECRET, forged + "." + sig, now), null, "payload changed");
  assert.equal(await L.readToken(SECRET, body + "." + sig.slice(0, -2) + "AA", now), null, "signature changed");
  assert.equal(await L.readToken(SECRET + "x", tok, now), null, "other secret");
  assert.equal(await L.readToken(SECRET, tok, now + 2 * MIN), null, "expired");
  for (const bad of ["", "a", "a.b.c", ".", "!!.!!", null, undefined, tok + "." + sig]) assert.equal(await L.readToken(SECRET, bad, now), null);
});
test("IP keys are keyed hashes: stable, different per IP and per secret, no raw address", async () => {
  const a = await L.ipKey(SECRET, "203.0.113.7");
  assert.equal(a, await L.ipKey(SECRET, "203.0.113.7"));
  assert.notEqual(a, await L.ipKey(SECRET, "203.0.113.8"));
  assert.notEqual(a, await L.ipKey(SECRET + "x", "203.0.113.7"));
  assert.ok(!a.includes("203"));
});

/* ---------------------------------------------------------------- emailed code */
test("code: six digits, works once, expires after 10 minutes", async () => {
  for (let i = 0; i < 300; i++) assert.match(L.randomCode(), /^\d{6}$/);
  const s = mapStore(), t0 = 1_000_000;
  const { id, code } = await L.createChallenge(s, SECRET, t0);
  assert.ok(![...s.m.values()].some((v) => JSON.stringify(v).includes(code)), "the code itself is never stored");
  assert.deepEqual(await L.checkCode(s, SECRET, id, code, t0 + 5 * MIN), { ok: true });
  assert.equal((await L.checkCode(s, SECRET, id, code, t0 + 5 * MIN)).reason, "used", "single use");
  const b = await L.createChallenge(s, SECRET, t0);
  assert.equal((await L.checkCode(s, SECRET, b.id, b.code, t0 + 10 * MIN)).reason, "expired", "10 minutes is over");
  assert.equal((await L.checkCode(s, SECRET, b.id, b.code, t0 + 1)).reason, "used", "an expired code is removed");
  const c = await L.createChallenge(s, SECRET, t0);
  assert.deepEqual(await L.checkCode(s, SECRET, c.id, c.code, t0 + 10 * MIN - 1), { ok: true }, "just inside the window");
});
test("code: 5 tries, then the code is dead even when the right one is typed", async () => {
  const s = mapStore(), t0 = 5_000_000, { id, code } = await L.createChallenge(s, SECRET, t0, "123456");
  const wrong = "654321";
  for (let i = 1; i <= 4; i++) { const r = await L.checkCode(s, SECRET, id, wrong, t0); assert.deepEqual([r.ok, r.reason, r.left], [false, "wrong", 5 - i]); }
  assert.equal((await L.checkCode(s, SECRET, id, wrong, t0)).reason, "tries");
  assert.equal((await L.checkCode(s, SECRET, id, code, t0)).ok, false, "right code after 5 wrong ones");
  assert.equal((await L.checkCode(s, SECRET, "nothex", "123456", t0)).reason, "format");
  assert.equal((await L.checkCode(s, SECRET, id, "12345", t0)).reason, "format");
  assert.equal((await L.checkCode(s, SECRET + "x", id, code, t0)).ok, false);
  const other = await L.createChallenge(s, SECRET, t0, "111111");
  assert.equal((await L.checkCode(s, SECRET, other.id, "222222", t0)).reason, "wrong");
  assert.equal((await L.checkCode(s, SECRET, other.id, "111111", t0)).ok, true, "tries are per code");
});

/* ---------------------------------------------------------------- lockout */
test("lockout: 5 wrong passwords lock that IP for 15 minutes; others are not affected; success clears", async () => {
  const s = mapStore(), t0 = 9_000_000, A = "ipA", B = "ipB";
  for (let i = 1; i <= 4; i++) assert.deepEqual(await L.recordFailure(s, A, t0 + i), { locked: false, left: 5 - i });
  assert.equal((await L.lockStatus(s, A, t0 + 10)).locked, false);
  const fifth = await L.recordFailure(s, A, t0 + 5);
  assert.equal(fifth.locked, true);
  assert.equal(fifth.retryAfter, 900);
  assert.equal((await L.lockStatus(s, A, t0 + 14 * MIN)).locked, true);
  assert.equal((await L.lockStatus(s, B, t0 + 14 * MIN)).locked, false, "another IP");
  assert.equal((await L.lockStatus(s, A, t0 + 5 + 15 * MIN)).locked, false, "unlocked after 15 minutes");
  assert.deepEqual(await L.recordFailure(s, A, t0 + 16 * MIN), { locked: false, left: 4 }, "the count starts over");
  await L.clearFailures(s, A);
  assert.equal(s.m.has("fail/ipA"), false);
  // failures spread over more than 15 minutes do not add up
  await L.recordFailure(s, B, t0); await L.recordFailure(s, B, t0 + 1); await L.recordFailure(s, B, t0 + 2);
  assert.deepEqual(await L.recordFailure(s, B, t0 + 20 * MIN), { locked: false, left: 4 });
});
test("emailed codes are capped at 6 an hour", async () => {
  const s = mapStore(), t0 = 1;
  for (let i = 0; i < 6; i++) assert.ok(await L.allowSend(s, t0 + i));
  assert.ok(!(await L.allowSend(s, t0 + 10)));
  assert.ok(await L.allowSend(s, t0 + 61 * MIN));
});

/* ---------------------------------------------------------------- ads rule */
const pagesFor = () => PAGES.map((p) => ({ slug: p.slug, title: p.title, ads: p.ads === true, unsafe: adUnsafe(p) }));
const okPage = () => pagesFor().find((p) => p.ads), noPage = () => pagesFor().find((p) => !p.ads);
const input = (over = {}) => ({ ads: { on: true, pub: "ca-pub-1234567890123456", slots: { "landing-top": "1111111111", "map-corner": "2222222222" }, pages: [], ...over }, stats: { token: "a".repeat(32), tag: "b".repeat(32) } });

test("the catalog has pages with ads true and with ads false (the rule is exercised on real data)", () => { assert.ok(okPage()); assert.ok(noPage()); });
test("a page with ads:false can never be enabled", () => {
  const pages = pagesFor(), no = noPage(), ok = okPage();
  const r = L.normalizeSite(input({ pages: [ok.slug, no.slug] }), pages);
  assert.equal(r.ok, false);
  assert.match(r.error, new RegExp(no.slug));
  assert.equal(L.normalizeSite(input({ pages: [no.slug] }), pages).ok, false);
  const good = L.normalizeSite(input({ pages: [ok.slug, ok.slug] }), pages);
  assert.equal(good.ok, true);
  assert.deepEqual(good.site.ads.pages, [ok.slug], "duplicates collapse");
  assert.equal(L.normalizeSite(input({ pages: ["no-such-page"] }), pages).ok, false);
  assert.equal(L.normalizeSite(input({ pages: [ok.slug] }), pages.map((p) => (p.slug === ok.slug ? { ...p, ads: false } : p))).ok, false, "follows the catalog flag, not a copy of it");
});
test("a stale saved list is filtered again when served: ads:false pages never reach /data/site.json", () => {
  const pages = pagesFor(), no = noPage(), ok = okPage();
  const stale = { ...L.emptySite(), ads: { on: true, pub: "ca-pub-1234567890123456", slots: { "landing-top": "1111111111", "map-corner": "2222222222", category: "", "landing-bottom": "" }, pages: [ok.slug, no.slug] } };
  const pub = L.publicSite(stale, pages);
  assert.deepEqual(pub.ads.pages, [ok.slug]);
  assert.deepEqual(Object.keys(pub.ads.slots).sort(), ["landing-top", "map-corner"]);
  assert.ok(!JSON.stringify(pub).includes("b".repeat(32)), "the site tag is not public");
});
test("site settings are validated; off or incomplete means no ads in the public file", () => {
  const pages = pagesFor();
  assert.equal(L.normalizeSite(input({ pub: "ca-pub-12" }), pages).ok, false);
  assert.equal(L.normalizeSite(input({ pub: "pub-1234567890123456" }), pages).ok, false);
  assert.equal(L.normalizeSite(input({ slots: { "map-corner": "12ab" } }), pages).ok, false);
  assert.equal(L.normalizeSite(input({ pub: "" }), pages).ok, false, "on needs a publisher ID");
  assert.equal(L.normalizeSite(input({ on: false, pub: "" }), pages).ok, true);
  assert.equal(L.normalizeSite({ ads: {}, stats: { token: "<script>" } }, pages).ok, false);
  assert.equal(L.normalizeSite(null, pages).ok, false);
  const off = L.publicSite(L.normalizeSite(input({ on: false, pages: [okPage().slug] }), pages).site, pages);
  assert.deepEqual(off.ads, { on: false });
  assert.equal(off.stats.token, "a".repeat(32));
  assert.deepEqual(L.publicSite(null, pages), { v: 1, ads: { on: false }, stats: { token: "" } });
});
test("Amazon tag: checked, published only when valid, independent of ads", () => {
  const pages = pagesFor();
  assert.equal(L.normalizeSite({ ads: {}, aff: { amazon: "bad tag" } }, pages).ok, false);
  const r = L.normalizeSite({ ads: {}, aff: { amazon: " earthdar-20 " } }, pages);
  assert.equal(r.ok, true); assert.equal(r.site.aff.amazon, "earthdar-20");
  assert.deepEqual(L.publicSite(r.site, pages).aff, { amazon: "earthdar-20" });
  assert.equal(L.publicSite(L.normalizeSite({ ads: {} }, pages).site, pages).aff, undefined);
  assert.equal(L.publicSite(null, pages, "K".repeat(87)).push.key, "K".repeat(87));
});
test("ads.txt line comes from the publisher ID", () => {
  assert.equal(L.adsTxt({ ads: { pub: "ca-pub-1234567890123456" } }), "google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n");
  assert.equal(L.adsTxt(L.emptySite()), "");
});
test("regional layers that do not allow ads are listed so a page can hide ads while they are on", () => {
  const pages = pagesFor(), withUnsafe = pages.find((p) => p.ads && p.unsafe.length);
  if (!withUnsafe) return;   // no such page right now
  const site = { ...L.emptySite(), ads: { on: true, pub: "ca-pub-1234567890123456", slots: { "map-corner": "2222222222" }, pages: [withUnsafe.slug] } };
  const pub = L.publicSite(site, pages);
  for (const id of withUnsafe.unsafe) assert.ok(pub.ads.block.includes(id) && !LAYERS[id].ads);
});

/* ---------------------------------------------------------------- the Worker routes, end to end */
function makeEnv() {
  const m = new Map(), bucket = {
    async get(k) { return m.has(k) ? { json: async () => JSON.parse(m.get(k)) } : null; },
    async put(k, v) { m.set(k, v); },
    async delete(k) { m.delete(k); },
  };
  return { m, password: "alpha bravo charlie delta echo", env: null, bucket };
}
async function boot() {
  const t = makeEnv(), email = "throwaway-" + randomBytes(4).toString("hex") + "@example.invalid";
  t.email = email;
  t.env = { OWNER: t.bucket, OWNER_EMAIL: email, OWNER_PASS_HASH: await L.makePasswordHash(t.password), SESSION_SECRET: randomBytes(32).toString("hex"), DEV_LOG_CODE: "1" };
  t.ctx = { waitUntil() {} };
  t.cookies = {};
  t.seen = [];   // everything the server said, to check that the email never leaves
  t.logs = [];
  t.log = console.log; console.log = (...a) => { t.logs.push(a.join(" ")); };
  t.restore = () => { console.log = t.log; };
  t.call = async (method, path, { body, ip = "198.51.100.1", origin = "http://localhost:8964", cookie = true, headers = {} } = {}) => {
    const h = new Headers({ "cf-connecting-ip": ip, ...headers });
    if (origin && method === "POST") h.set("origin", origin);
    if (body !== undefined) h.set("content-type", "application/json");
    if (cookie && Object.keys(t.cookies).length) h.set("cookie", Object.entries(t.cookies).map(([k, v]) => k + "=" + v).join("; "));
    const res = await ownerRoute(new Request("http://localhost:8964" + path, { method, headers: h, body: body === undefined ? undefined : JSON.stringify(body) }), t.env, t.ctx);
    if (!res) return null;
    for (const c of res.headers.getSetCookie()) { const [kv] = c.split(";"), i = kv.indexOf("="); const name = kv.slice(0, i), val = kv.slice(i + 1); if (/Max-Age=0/.test(c)) delete t.cookies[name]; else t.cookies[name] = val; }
    const text = await res.text();
    t.seen.push(text, [...res.headers].join("|"));
    let json = null; try { json = JSON.parse(text); } catch (e) { /* text */ }
    return { status: res.status, json, text, headers: res.headers, res };
  };
  t.codeFromLog = () => { const l = t.logs.filter((x) => /sign-in code \d{6}/.test(x)).pop(); return l && /(\d{6})/.exec(l)[1]; };
  return t;
}
async function signIn(t, ip) {
  assert.equal((await t.call("POST", "/api/owner/login", { body: { password: t.password }, ip })).status, 200);
  const code = t.codeFromLog();
  assert.match(code, /^\d{6}$/);
  const r = await t.call("POST", "/api/owner/code", { body: { code }, ip });
  assert.equal(r.status, 200);
}

test("flow: not set up, wrong password, lockout, code step, session, logout", async () => {
  const t = await boot();
  try {
    // not configured: the session route says so, everything else is closed
    const saved = t.env; t.env = { OWNER: t.bucket };
    assert.deepEqual((await t.call("GET", "/api/owner/session")).json, { state: "out", configured: false });
    assert.equal((await t.call("POST", "/api/owner/login", { body: { password: "x" } })).status, 503);
    t.env = saved;

    assert.deepEqual((await t.call("GET", "/api/owner/session")).json, { state: "out", configured: true });
    assert.equal((await t.call("GET", "/api/owner/site")).status, 401, "no session, no data");
    assert.equal((await t.call("GET", "/api/owner/stats")).status, 401);

    // CSRF: a login from another origin, or without an origin, is refused before the password is even looked at
    assert.equal((await t.call("POST", "/api/owner/login", { body: { password: t.password }, origin: "https://evil.example" })).status, 403);
    assert.equal((await t.call("POST", "/api/owner/login", { body: { password: t.password }, origin: null })).status, 403);
    assert.equal((await t.call("POST", "/api/owner/login", { body: { password: t.password }, headers: { "sec-fetch-site": "cross-site" } })).status, 403);

    // five wrong passwords from one IP: the fifth answers 429, then even the right password is refused for 15 minutes
    for (let i = 0; i < 4; i++) assert.equal((await t.call("POST", "/api/owner/login", { body: { password: "wrong words" + i }, ip: "203.0.113.9" })).status, 401);
    const fifth = await t.call("POST", "/api/owner/login", { body: { password: "wrong words" }, ip: "203.0.113.9" });
    assert.equal(fifth.status, 429);
    assert.ok(fifth.json.retryAfter > 800);
    assert.equal((await t.call("POST", "/api/owner/login", { body: { password: t.password }, ip: "203.0.113.9" })).status, 429);
    assert.equal(t.codeFromLog(), undefined, "no code was sent to a locked-out IP");

    // another IP can sign in: password, then a wrong code, then the right one
    const ip = "198.51.100.77";
    assert.equal((await t.call("POST", "/api/owner/code", { body: { code: "123456" }, ip })).status, 401, "no code step without the password");
    const login = await t.call("POST", "/api/owner/login", { body: { password: "  ALPHA bravo charlie delta echo " }, ip });
    assert.equal(login.status, 200);
    assert.deepEqual((await t.call("GET", "/api/owner/session", { ip })).json, { state: "code", configured: true });
    assert.equal((await t.call("GET", "/api/owner/site", { ip })).status, 401, "the code step alone is not a session");
    const code = t.codeFromLog(), wrong = code === "000000" ? "000001" : "000000";
    const bad = await t.call("POST", "/api/owner/code", { body: { code: wrong }, ip });
    assert.equal(bad.status, 401); assert.equal(bad.json.left, 4);
    const good = await t.call("POST", "/api/owner/code", { body: { code }, ip });
    assert.equal(good.status, 200);
    const setCookies = good.headers.getSetCookie().join("\n");
    assert.match(setCookies, /ed_owner=[^;]+; Path=\/; Max-Age=43200; HttpOnly; SameSite=Strict/);
    assert.deepEqual((await t.call("GET", "/api/owner/session", { ip })).json, { state: "in", configured: true });
    assert.equal((await t.call("GET", "/api/owner/site", { ip })).status, 200);

    // a tampered session cookie is not a session
    const mine = { ...t.cookies };
    t.cookies = { ed_owner: mine.ed_owner.slice(0, -3) + "AAA" };
    assert.equal((await t.call("GET", "/api/owner/site", { ip })).status, 401);
    t.cookies = mine;
    assert.equal((await t.call("GET", "/api/owner/site", { ip })).status, 200);

    // logout revokes the session on the server, even for a copy of the cookie
    assert.equal((await t.call("POST", "/api/owner/logout", { ip })).status, 200);
    t.cookies = mine;
    assert.equal((await t.call("GET", "/api/owner/site", { ip })).status, 401);
    // the same code cannot be used again
    t.cookies = {};
    assert.equal((await t.call("POST", "/api/owner/code", { body: { code }, ip })).status, 401);
  } finally { t.restore(); }
  assert.ok(!t.seen.join("\n").includes(t.email), "the owner email never appears in a response");
});

test("flow: a code expires after 10 minutes and a code can be tried 5 times", async () => {
  const t = await boot();
  try {
    const ip = "198.51.100.5";
    assert.equal((await t.call("POST", "/api/owner/login", { body: { password: t.password }, ip })).status, 200);
    const code = t.codeFromLog(), key = [...t.m.keys()].find((k) => k.startsWith("code/"));
    const rec = JSON.parse(t.m.get(key)); rec.exp = Date.now() - 1; t.m.set(key, JSON.stringify(rec));
    const r = await t.call("POST", "/api/owner/code", { body: { code }, ip });
    assert.equal(r.status, 401); assert.equal(r.json.restart, true);
    // a fresh login, then five wrong codes kill that code (and lock the IP at the fifth failure)
    assert.equal((await t.call("POST", "/api/owner/login", { body: { password: t.password }, ip: "198.51.100.6" })).status, 200);
    const good = t.codeFromLog(), wrong = good === "999999" ? "999998" : "999999";
    let last;
    for (let i = 0; i < 5; i++) last = await t.call("POST", "/api/owner/code", { body: { code: wrong }, ip: "198.51.100.6" });
    assert.equal(last.status, 429);
    assert.equal((await t.call("POST", "/api/owner/code", { body: { code: good }, ip: "198.51.100.6" })).status, 429, "locked out");
    assert.equal((await t.call("POST", "/api/owner/code", { body: { code: good }, ip: "198.51.100.8" })).status, 401, "and the code is dead anyway");
  } finally { t.restore(); }
});

test("flow: the ads rule holds through the API; /data/site.json and /ads.txt serve only what pages need", async () => {
  const t = await boot();
  try {
    await signIn(t);
    const d = (await t.call("GET", "/api/owner/site")).json;
    assert.ok(d.pages.length >= 50 && d.fallback === false);
    const no = d.pages.find((p) => !p.ads), ok = d.pages.find((p) => p.ads);
    assert.ok(no.blockedBy.length > 0, "a page that cannot have ads says which data blocks it");
    const body = (pages, over = {}) => ({ ads: { on: true, pub: "ca-pub-1234567890123456", slots: { "landing-top": "1111111111", "landing-bottom": "3333333333", category: "4444444444", "map-corner": "2222222222" }, pages, ...over }, stats: { token: "c".repeat(32), tag: "d".repeat(32) } });
    assert.equal((await t.call("POST", "/api/owner/site", { body: body([no.slug]) })).status, 400);
    assert.equal((await t.call("POST", "/api/owner/site", { body: body([ok.slug, no.slug]) })).status, 400);
    assert.equal((await t.call("POST", "/api/owner/site", { body: body([ok.slug]), origin: "https://evil.example" })).status, 403);
    assert.equal(t.m.has("site.json"), false, "nothing was saved by the refused requests");
    assert.equal((await t.call("POST", "/api/owner/site", { body: body([ok.slug]) })).status, 200);

    const pub = await t.call("GET", "/data/site.json", { cookie: false });
    assert.equal(pub.status, 200);
    assert.match(pub.headers.get("cache-control"), /max-age=300/);
    assert.equal(pub.json.ads.on, true);
    assert.deepEqual(pub.json.ads.pages, [ok.slug]);
    assert.equal(pub.json.ads.pub, "ca-pub-1234567890123456");
    assert.equal(pub.json.stats.token, "c".repeat(32));
    assert.ok(!pub.text.includes("d".repeat(32)) && !pub.text.includes(t.email), "no site tag, no email");
    // an old save that lists a page the catalog now says cannot have ads: it is dropped when served
    const saved = JSON.parse(t.m.get("site.json")); saved.ads.pages.push(no.slug); t.m.set("site.json", JSON.stringify(saved));
    assert.deepEqual((await t.call("GET", "/data/site.json", { cookie: false })).json.ads.pages, [ok.slug]);

    const txt = await t.call("GET", "/ads.txt", { cookie: false });
    assert.equal(txt.status, 200); assert.equal(txt.text, "google.com, pub-1234567890123456, DIRECT, f08c47fec0942fa0\n");
    assert.match(txt.headers.get("content-type"), /text\/plain/);

    // global Off: the public file says so and carries no publisher ID or slots
    assert.equal((await t.call("POST", "/api/owner/site", { body: body([ok.slug], { on: false }) })).status, 200);
    assert.deepEqual((await t.call("GET", "/data/site.json", { cookie: false })).json.ads, { on: false });
    assert.equal((await t.call("POST", "/api/owner/site", { body: body([ok.slug], { on: true, pub: "" }) })).status, 400);
  } finally { t.restore(); }
  assert.ok(!t.seen.join("\n").includes(t.email));
});

test("public routes: /ads.txt is 404 and /data/site.json is empty until something is saved; other methods are refused", async () => {
  const t = await boot();
  try {
    assert.equal((await t.call("GET", "/ads.txt", { cookie: false })).status, 404);
    assert.deepEqual((await t.call("GET", "/data/site.json", { cookie: false })).json, { v: 1, ads: { on: false }, stats: { token: "" } });
    assert.equal((await t.call("POST", "/ads.txt", { cookie: false })).status, 405);
    assert.equal(await t.call("GET", "/api/radar/maps"), null, "other routes are left to the Worker");
    assert.equal(await t.call("GET", "/"), null);
  } finally { t.restore(); }
});
