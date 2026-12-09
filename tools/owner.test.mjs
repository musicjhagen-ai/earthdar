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

/* ---------------------------------------------------------------- Stats: filters, queries, sampling (no network) */
import * as SL from "../public/owner/stats-lib.js";
const qp = (s) => new URLSearchParams(s);

test("stats filters: only the allowlisted keys, one value each, length capped, checked per kind", () => {
  assert.deepEqual(L.parseStatsFilters(qp("range=7d&from=x&fresh=1")), { ok: true, filters: [] });
  assert.deepEqual(L.parseStatsFilters(qp("country=US&path=/radar&evil=1&query=x")), { ok: true, filters: [["path", "/radar"], ["country", "US"]] });
  assert.deepEqual(L.parseStatsFilters(qp("referrer=")).filters, [["referrer", ""]], "empty = Direct");
  assert.deepEqual(L.parseStatsFilters(qp("browser=Chrome&os=Windows&device=desktop")).filters, [["device", "desktop"], ["browser", "Chrome"], ["os", "Windows"]]);
  assert.equal(L.parseStatsFilters(qp("country=US&country=FR")).ok, false);
  assert.equal(L.parseStatsFilters(qp("country=United States")).ok, false);
  assert.equal(L.parseStatsFilters(qp("country=us")).ok, false);
  assert.equal(L.parseStatsFilters(qp("path=radar")).ok, false, "a path starts with /");
  assert.equal(L.parseStatsFilters(qp("path=/" + "a".repeat(L.FILTER_MAX))).ok, false);
  assert.equal(L.parseStatsFilters(qp("path=/" + "a".repeat(L.FILTER_MAX - 1))).ok, true);
  assert.equal(L.parseStatsFilters(qp("referrer=a%0Ab")).ok, false, "no control characters");
});

test("stats queries: filters become GraphQL variables, never query text; every panel builds; clean and fallback forms", () => {
  const evil = '/x"}]}) { count } } } } query { x: viewer { accounts { a: rumPageloadEventsAdaptiveGroups(limit: 1, filter: {}) { count';
  const filters = L.parseStatsFilters(qp("path=" + encodeURIComponent(evil) + "&country=US&referrer=")).filters;
  for (const p of L.STAT_PANELS) {
    const q = L.statsQuery(p, filters, { clean: true, si: true, conf: p === "total" });
    assert.ok(!q.query.includes(evil) && !q.query.includes("evil") && !q.query.includes('"US"'), p + ": no user value in the query text");
    assert.deepEqual(q.vars, { f_path: evil, f_country: "US", f_referrer: "" });
    assert.match(q.query, /\$f_path: String!, \$f_country: String!, \$f_referrer: String!/);
    assert.match(q.query, /\{requestPath: \$f_path\}, \{countryName: \$f_country\}, \{refererHost: \$f_referrer\}/);
    assert.match(q.query, /requestHost_in: \["earthdar.com", "www.earthdar.com"\]/);
    let depth = 0; for (const ch of q.query) { depth += ch === "{" ? 1 : ch === "}" ? -1 : 0; assert.ok(depth >= 0); }
    assert.equal(depth, 0, p + ": braces balance");
  }
  assert.match(L.statsQuery("total", [], { conf: true }).query, /avg \{ sampleInterval \} confidence\(level: 0.95\)/);
  assert.match(L.statsQuery("t_country", []).query, /orderBy: \[count_DESC\].*dimensions \{ countryName \}/);
  assert.match(L.statsQuery("hours", []).query, /limit: 10000, orderBy: \[datetimeHour_ASC\]/);
  assert.match(L.statsQuery("load", []).query, /rumPerformanceEventsAdaptiveGroups\(limit: 1, .*quantiles \{ pageLoadTimeP50 \}/);
  const plain = L.statsQuery("t_os", [["os", "Linux"]], { clean: false, si: false }).query;
  assert.ok(!/requestHost_in|Headless|sampleInterval/.test(plain), "the fallback has no clean filter and no sample interval");
  assert.throws(() => L.statsQuery("t_evil", []), /unknown panel/);
  assert.throws(() => L.statsWhere([["ip", "1"]], true), /unknown filter/);
});

test("stats cache key: range, start rounded to 5 minutes, filters, deploy version", () => {
  const t = Date.UTC(2026, 11, 2, 10, 3, 12);
  assert.equal(L.statsCacheKey("24h", t, [], "v1"), L.statsCacheKey("24h", t + 100e3, [], "v1"));
  assert.notEqual(L.statsCacheKey("24h", t, [], "v1"), L.statsCacheKey("24h", t + 200e3, [], "v1"));
  assert.notEqual(L.statsCacheKey("24h", t, [], "v1"), L.statsCacheKey("24h", t, [], "v2"));
  assert.notEqual(L.statsCacheKey("24h", t, [["country", "US"]], "v1"), L.statsCacheKey("24h", t, [["country", "FR"]], "v1"));
  assert.notEqual(L.statsCacheKey("7d", t, [], "v1"), L.statsCacheKey("30d", t, [], "v1"));
});

test("sampling: a 30 d answer with heavier sampling scales above a 7 d one (each row by its own interval)", () => {
  const h = (n, s, v = Math.round(n / 2)) => ({ t: "2026-12-01T10:00:00Z", n, v, s });
  // 7 d: nothing sampled, 70 views. 30 d: the same week and more, but Cloudflare kept one row in 10 (raw count 30, its own estimate 300)
  const d7 = { total: { n: 70, v: 35, s: 1, est: { n: 70, size: 70, v: 35 } }, hours: [h(40, 1), h(30, 1)] };
  const d30 = { total: { n: 30, v: 15, s: 10, est: { n: 300, size: 30, v: 150 } }, hours: [h(20, 10), h(8, 10), h(2, 10, 1)] };
  assert.equal(SL.scaleMode(d30), "raw");
  const w = SL.sum(d7.hours, SL.scaleMode(d7)), m = SL.sum(d30.hours, SL.scaleMode(d30));
  assert.equal(w.n, 70); assert.equal(m.n, 300); assert.ok(m.n > w.n && m.v > w.v);
  // rows with different intervals are scaled one by one, not by one global factor
  assert.deepEqual(SL.sum([h(10, 1, 5), h(10, 20, 4)], "raw"), { n: 210, v: 85 });
  // a count that already is the estimate (count = estimate, not the sample size) is used as it is
  assert.equal(SL.scaleMode({ total: { n: 300, v: 150, s: 10, est: { n: 300, size: 30, v: 150 } } }), "scaled");
  // no confidence block: counts that are whole multiples of their interval are estimates already; others are raw rows
  assert.equal(SL.scaleMode({ total: { n: 300, v: 150, s: 10 }, hours: [h(200, 10), h(100, 10)] }), "scaled");
  assert.equal(SL.scaleMode({ total: { n: 37, v: 15, s: 10 }, hours: [h(23, 10), h(14, 10)] }), "raw");
  // no sample interval at all (Cloudflare refused the field): raw counts
  assert.equal(SL.scaleMode({ total: { n: 37, v: 15, s: null } }), "none");
  assert.deepEqual(SL.est({ n: 37, v: 15, s: null }, "none"), { n: 37, v: 15 });
});

test("stats page math: rolling windows of whole hours, previous window shift, change text, sorting, names, map classes", () => {
  const now = new Date(2026, 11, 3, 15, 30), H = 3600e3, start = SL.rangeStart("7d", now);
  assert.equal(start.getTime(), new Date(2026, 11, 3, 15).getTime() - 168 * H, "ends at the start of the current hour, 24 x 7 hours long");
  assert.equal(SL.rangeStart("365d", now).getTime(), new Date(2026, 11, 3, 15).getTime() - 8760 * H);
  const at = (i) => new Date(start.getTime() + i * 24 * H).toISOString();
  const rows = [{ t: new Date(start.getTime() + 30 * H).toISOString(), n: 5, v: 2, s: 1 }, { t: at(0), n: 3, v: 1, s: 1 }, { t: new Date(start.getTime() - H).toISOString(), n: 99, v: 9, s: 1 }, { t: new Date(start.getTime() + 168 * H).toISOString(), n: 77, v: 7, s: 1 }];
  const b = SL.buckets(rows, "7d", start, now, "scaled");
  assert.equal(b.length, 7); assert.equal(b[0].n, 3); assert.equal(b[1].n, 5); assert.equal(b.reduce((a, x) => a + x.n, 0), 8, "rows outside the window are left out, both sides");
  const prevRow = [{ t: new Date(start.getTime() - 168 * H + 6 * 24 * H).toISOString(), n: 4, v: 4, s: 2 }];
  assert.equal(SL.buckets(prevRow, "7d", start, now, "raw", SL.RANGE_MS["7d"])[6].n, 8, "the previous window lines up one window later");
  assert.equal(SL.buckets([], "24h", SL.rangeStart("24h", now), now, "raw").length, 24);
  assert.equal(SL.buckets([], "30d", SL.rangeStart("30d", now), now, "raw").length, 30);
  assert.equal(SL.buckets([], "365d", SL.rangeStart("365d", now), now, "raw").length, 365);
  assert.equal(SL.change(112, 100), "+12%"); assert.equal(SL.change(92, 100), "\u22128%"); assert.equal(SL.change(5, 0), "No earlier data"); assert.equal(SL.change(0, 0), "");
  const t = [{ k: "US", n: 50, v: 20, s: 1 }, { k: "DE", n: 10, v: 8, s: 1 }, { k: "", n: 30, v: 1, s: 1 }, { k: "BR", n: 30, v: 12, s: 1 }];
  assert.deepEqual(SL.tableRows(t, "country", "views", "scaled", 120).map((r) => r.name), ["United States", "Brazil", "Unknown", "Germany"]);
  assert.deepEqual(SL.tableRows(t, "country", "visits", "scaled", 41, "count", "asc").map((r) => r.k), ["", "DE", "BR", "US"]);
  assert.deepEqual(SL.tableRows(t, "country", "views", "scaled", 120, "name", "asc").map((r) => r.name), ["Brazil", "Germany", "United States", "Unknown"]);
  assert.equal(SL.tableRows(t, "country", "views", "scaled", 120)[0].share, 50 / 120);
  assert.equal(SL.label("referrer", ""), "Direct"); assert.equal(SL.label("path", ""), "/"); assert.equal(SL.label("device", "mobile"), "Mobile");
  assert.equal(SL.countryName("GB"), "United Kingdom"); assert.equal(SL.countryName("T1"), "Tor");
  assert.equal(SL.mapClass(0, 10), 0); assert.equal(SL.mapClass(10, 10), 5); assert.equal(SL.mapClass(1, 1000), 1);
  assert.equal(SL.loadMs(1500000), 1500); assert.equal(SL.loadMs(1500), 1500); assert.equal(SL.msText(1500), "1.50 s"); assert.equal(SL.msText(840), "840 ms");
});

test("flow: /api/owner/stats runs one query per panel with the filters as variables, survives a refused panel, caches, and Refresh skips the cache", async () => {
  const t = await boot();
  const realFetch = globalThis.fetch, realCaches = globalThis.caches, realErr = console.error;
  const sent = [], errors = [];
  const store = new Map();
  globalThis.caches = { default: { match: async (k) => (store.has(k.url) ? new Response(store.get(k.url)) : undefined), put: async (k, r) => { store.set(k.url, await r.text()); } } };
  console.error = (...a) => errors.push(a.join(" "));
  globalThis.fetch = async (url, init) => {
    const body = JSON.parse(init.body), q = body.query;
    sent.push(body);
    const ok = (rows) => new Response(JSON.stringify({ data: { viewer: { accounts: [{ rows }] } } }), { headers: { "content-type": "application/json" } });
    if (/userAgentOS/.test(q)) return new Response(JSON.stringify({ errors: [{ message: "unknown field userAgentOS" }] }));   // a refused panel
    if (/pageLoadTimeP50/.test(q)) return ok([{ count: 9, quantiles: { pageLoadTimeP50: 1234000 } }]);
    if (/datetimeHour/.test(q)) return ok([{ count: 3, sum: { visits: 2 }, avg: { sampleInterval: 1 }, dimensions: { datetimeHour: body.variables.from } }]);
    if (/dimensions \{ (\w+) \}/.test(q)) return ok([{ count: 7, sum: { visits: 3 }, avg: { sampleInterval: 1 }, dimensions: { [/dimensions \{ (\w+) \}/.exec(q)[1]]: "x" } }]);
    return ok([{ count: 10, sum: { visits: 4 }, avg: { sampleInterval: 1 }, confidence: { count: { estimate: 10, sampleSize: 10 }, sum: { visits: { estimate: 4 } } } }]);
  };
  try {
    await signIn(t);
    t.env.CF_ANALYTICS_TOKEN = "test-token"; t.env.CF_ACCOUNT_ID = "acc"; t.env.CF_SITE_TAG = "abcdef0123456789abcdef";
    assert.equal((await t.call("GET", "/api/owner/stats?range=7d&country=united")).status, 400);
    const r = await t.call("GET", "/api/owner/stats?range=7d&country=US&path=%2Fradar");
    assert.equal(r.status, 200);
    const d = r.json;
    assert.equal(d.connected, true); assert.equal(d.clean, true); assert.equal(d.sampled, true);
    assert.deepEqual(d.total, { n: 10, v: 4, s: 1, est: { n: 10, size: 10, v: 4 } });
    assert.equal(d.load.p50, 1234000); assert.equal(d.hours.length, 1); assert.equal(d.prev.length, 1);
    assert.deepEqual(Object.keys(d.tables).sort(), ["browser", "country", "device", "path", "referrer"]);
    assert.ok(d.errors.t_os && !d.tables.os, "the refused panel is empty, with its reason");
    assert.ok(errors.some((e) => /^owner stats t_os/.test(e)), "the failure is logged for wrangler tail");
    for (const b of sent) { assert.equal(b.variables.f_country, "US"); assert.equal(b.variables.f_path, "/radar"); assert.ok(!b.query.includes("/radar")); }
    assert.equal(new Date(d.prevTo).getTime(), new Date(d.to).getTime() - 7 * 86400e3, "the previous period is one range earlier");
    const n = sent.length;
    const again = await t.call("GET", "/api/owner/stats?range=7d&country=US&path=%2Fradar");
    assert.equal(sent.length, n, "the second load comes from the cache"); assert.equal(again.json.cached, true);
    await t.call("GET", "/api/owner/stats?range=7d&country=US&path=%2Fradar&fresh=1");
    assert.ok(sent.length > n, "Refresh asks Cloudflare again");
    t.env.SESSION_SECRET = randomBytes(32).toString("hex");
    assert.equal((await t.call("GET", "/api/owner/stats?range=7d&fresh=1")).status, 401, "no session, no stats, cached or not");
  } finally { globalThis.fetch = realFetch; globalThis.caches = realCaches; console.error = realErr; t.restore(); }
});

test("forecast: damped trend on the log of the daily visits; wide with little data, flat for flat data, never below zero", () => {
  assert.equal(SL.forecast([5, 6, 7, 8]), null, "fewer than 5 days: no forecast");
  const flat = SL.forecast(new Array(14).fill(100), 365);
  assert.ok(Math.abs(flat.med[0] - 100) < 5 && Math.abs(flat.med[364] - 100) < 10, "flat in, flat out");
  const grow = SL.forecast(Array.from({ length: 21 }, (_, i) => Math.round(20 * Math.pow(1.05, i))), 365);
  assert.ok(grow.med[0] > 20 * Math.pow(1.05, 20) * 0.9, "continues from the last day");
  assert.ok(grow.med[364] > grow.med[0], "growth continues");
  assert.ok(grow.med[364] - grow.med[300] < (grow.med[100] - grow.med[36]), "but the growth is damped, it slows down");
  for (let h = 1; h < 365; h++) { assert.ok(grow.lo[h] <= grow.med[h] && grow.med[h] <= grow.hi[h]); assert.ok(grow.lo[h] >= 0); }
  assert.ok(grow.hi[364] - grow.lo[364] > grow.hi[0] - grow.lo[0], "the band widens with the horizon");
  const noisy = SL.forecast([10, 40, 5, 60, 8, 30, 12, 50], 365);
  assert.ok((noisy.hi[100] + 1) / (noisy.lo[100] + 1) > (grow.hi[100] + 1) / (grow.lo[100] + 1), "noisy days give a wider band");
  assert.deepEqual(SL.forecast(new Array(7).fill(0), 3).med, [0, 0, 0]);
});

test("daily series: full local days from the first visit, today left out, gaps are zeros", () => {
  const now = new Date(2026, 11, 10, 14), day = (d, h) => new Date(2026, 11, d, h).toISOString();
  const rows = [{ t: day(5, 3), n: 4, v: 2, s: 1 }, { t: day(5, 9), n: 2, v: 1, s: 1 }, { t: day(7, 12), n: 6, v: 3, s: 1 }, { t: day(10, 9), n: 50, v: 20, s: 1 }, { t: day(3, 1), n: 0, v: 0, s: 1 }];
  const s = SL.dailySeries(rows, "none", now, "v");
  assert.deepEqual(s.values, [3, 0, 3, 0, 0], "Dec 5 .. Dec 9; today (Dec 10) and the empty Dec 3 are out");
  assert.equal(s.start.getDate(), 5);
  assert.deepEqual(SL.dailySeries(rows, "none", now, "n").values, [6, 0, 6, 0, 0]);
  assert.deepEqual(SL.dailySeries([], "none", now).values, []);
});

test("today so far: the whole hours of the running local day up to now", () => {
  const now = new Date(2026, 11, 10, 14), day = (d, h) => new Date(2026, 11, d, h).toISOString();
  const rows = [{ t: day(9, 23), n: 9, v: 9, s: 1 }, { t: day(10, 0), n: 4, v: 2, s: 1 }, { t: day(10, 9), n: 50, v: 20, s: 1 }, { t: day(10, 14), n: 7, v: 3, s: 1 }, { t: day(10, 15), n: 99, v: 99, s: 1 }];
  assert.equal(SL.todaySoFar(rows, "none", now, "v"), 25);
  assert.equal(SL.todaySoFar(rows, "none", now, "n"), 61);
  assert.equal(SL.todaySoFar([], "none", now), 0);
});

test("comparison tiles: Day, Week, Month and Year totals against the window right before, more / less / same", () => {
  const w = (hours, c, p) => ({ hours, cur: c == null ? null : { n: c * 2, v: c, s: 1 }, prev: p == null ? null : { n: p * 2, v: p, s: 1 } });
  const t = SL.compareTiles([w(24, 9, 4), w(168, 20, 30), w(720, 25, 25), w(8760, 40, 0)], "none", "v");
  assert.equal(t[0].text, "5 more"); assert.equal(t[0].label, "Last 24 hours"); assert.equal(t[0].than, "than the previous 24 hours (4)");
  assert.equal(t[1].text, "10 less"); assert.equal(t[2].text, "Same");
  assert.equal(t[3].text, "40 more", "an empty window before is still a comparison, never \"New\""); assert.equal(t[3].prev, 0);
  assert.equal(SL.compareTiles([w(24, 9, 4)], "none", "n")[0].text, "10 more", "page views use n");
  assert.ok(SL.compareTiles([{ hours: 8760, cur: null, prev: null, error: "too long" }], "none", "v")[0].off, "a window Cloudflare refused is marked, not shown as New");
  assert.equal(SL.compareTiles([w(24, 0, 0)], "none", "v")[0].text, "Same");
});

test("growth projection: own growth capped at 10% a week, fading to the internet's 19% a year; range the right way round", () => {
  const ok = (f) => f.med.every((v, i) => f.lo[i] <= v + 1e-9 && v <= f.hi[i] + 1e-9);
  assert.equal(SL.growthForecast([1, 2, 3, 4], 30), null, "fewer than 5 days: no projection");
  const flat = SL.growthForecast(new Array(28).fill(50), 365);
  assert.ok(flat.med[364] / 50 > 1.05 && flat.med[364] / 50 < 1.19, "a flat site drifts up toward the internet's growth: " + flat.med[364]);
  const ramp = SL.growthForecast(Array.from({ length: 28 }, (_, i) => 3 * Math.pow(2, i / 7)), 365);
  assert.ok(Math.abs(ramp.params.weekNow - 0.10) < 1e-9 && ramp.params.weekMeasured > 0.5, "doubling a week is held to 10% a week");
  assert.ok(ramp.med[364] > ramp.med[0] * 3, "a fast-growing site keeps growing for months");
  const fall = SL.growthForecast(Array.from({ length: 28 }, (_, i) => 60 - i), 365);
  assert.ok(fall.med[364] < fall.med[0] * 1.2 && ok(fall) && ok(ramp) && ok(flat), "falling site: no invented growth, range ordered");
});

test("demand projection: click rates, search lift, search share, seasons and the S-curve", async () => {
  assert.ok(Math.abs(SL.CTR_AT(1) - 0.09) < 1e-9 && SL.CTR_AT(3) < SL.CTR_AT(2) && SL.CTR_AT(10) < SL.CTR_AT(3) && SL.CTR_AT(30) < SL.CTR_AT(10), "click rate falls with rank");
  const gsc = { total: { c: 100, i: 20000 }, tables: { query: [{ c: 50, i: 10000, pos: 20 }, { c: 40, i: 400, pos: 1 }] } };
  const lo = SL.searchLift(gsc, 10), med = SL.searchLift(gsc, 3), hi = SL.searchLift(gsc, 1);
  assert.ok(lo >= 1 && lo <= med && med <= hi, "rank 10 <= rank 3 <= rank 1: " + [lo, med, hi]);
  assert.equal(SL.searchLift({ total: { c: 2, i: 50 }, tables: { query: [] } }, 3), null, "too few clicks: no ceiling");
  assert.equal(SL.searchLift(null, 3), null);
  const share = SL.searchShare([{ k: "www.google.com", v: 60 }, { k: "search.yahoo.co.jp", v: 20 }, { k: "", v: 20 }], "none");
  assert.ok(Math.abs(share - 0.8) < 1e-9, "google and yahoo are search, direct is not");
  const seasons = { months: { weather: new Array(12).fill(1), hazards: [1, 1, 1, 1, 1, 1, 1, 1, 2, 2, 1, 1] }, pages: { "typhoon-tracker": "hazards", radar: "weather" } };
  const se = SL.siteSeason(seasons, [{ k: "/typhoon-tracker", n: 50 }, { k: "/ja/radar/tokyo", n: 50 }], "none");
  assert.ok(Math.abs(se.months.reduce((a, b) => a + b, 0) / 12 - 1) < 1e-9 && se.months[9] > se.months[0], "weighted by page mix, mean 1, hurricane months higher");
  const today = new Date(2026, 11, 6), days = Array.from({ length: 35 }, (_, i) => 10 * Math.pow(1.08, i));
  const withC = SL.demandForecast(days, today, { share: 1, lift: { lo: 1.5, med: 2, hi: 4 } }), noC = SL.demandForecast(days, today, { share: 1, lift: null });
  const last = withC.med[364], start = withC.med[0];
  assert.ok(last > start * 1.8 && last < start * 2 * 1.25, "levels off near the ceiling (x2), then internet growth: " + start + " -> " + last);
  assert.ok(noC.med[364] > last, "without a ceiling it keeps the fading growth");
  assert.ok(withC.med.every((v, i) => withC.lo[i] <= v && v <= withC.hi[i]), "range ordered");
  assert.equal(SL.demandForecast([1, 2], today, {}), null);
});

test("damped trend: follows the last 7 days up or down, then flattens, capped by the plateau", () => {
  const K = Array.from({ length: 366 }, () => 2), run = (days) => SL.demandForecast(days, new Date("2026-12-07"), { horizon: 366, mult: { lo: K, med: K, hi: K }, age: 5 });
  const up = run([...Array(53).fill(0), 10, 10, 20, 20, 50, 60, 140]);
  assert.ok(up.med[6] > 140 && up.med[6] < 140 * 2.5, "a launch ramp (10 to 140 in a week) keeps rising, but modestly: " + up.med[6]);
  assert.ok(up.med[60] < 140 * 3 && up.med[60] / up.med[20] < 1.1 && up.med[350] / up.med[60] < 1.2, "the trend fades: nearly flat after two or three weeks, at most about 2x the level: " + up.med[60]);
  assert.ok(up.lo[350] <= up.med[350] && up.med[350] <= up.hi[350], "band the right way round");
  const down = run([...Array(53).fill(0), 300, 280, 250, 220, 200, 180, 160]);
  assert.ok(down.med[6] < 160 * 0.9, "a week of falling visits pulls the line down, not up: " + down.med[6]);
  assert.ok(down.med[60] < down.med[0] && down.params.weekNow < 0, "the loss shows as a negative weekly rate");
  const flat = run([...Array(53).fill(0), 200, 205, 198, 202, 200, 199, 201]);
  assert.ok(Math.abs(flat.med[30] / 201 - 1) < 0.1, "a flat week stays flat");
});

test("five scenarios: ordered, with a chance that follows them", () => {
  const days = Array.from({ length: 14 }, (_, i) => 100 + i * 8), K = Array.from({ length: 366 }, (_, d) => 1 + d / 100);
  const F = SL.demandForecast(days, new Date("2026-12-07"), { horizon: 366, mult: { poor: K, lo: K, exp: K, med: K, hi: K }, age: 14 });
  for (const d of [30, 180, 350]) assert.ok(F.poor[d] <= F.lo[d] && F.lo[d] <= F.med[d] && F.med[d] <= F.hi[d] && F.hi[d] <= F.great[d], "poor ≤ low ≤ expected ≤ good ≤ great on day " + d);
  assert.ok(F.great[350] > F.poor[350] * 3, "the extremes are well apart");
  const v = { poor: F.poor[350], lo: F.lo[350], med: F.med[350], hi: F.hi[350], great: F.great[350] };
  assert.ok(Math.abs(SL.chanceAbove(v, v.med) - 0.5) < 0.01, "50% at the expected line");
  assert.ok(Math.abs(SL.chanceAbove(v, v.hi) - 0.25) < 0.02 && Math.abs(SL.chanceAbove(v, v.poor) - 0.9) < 0.02, "25% above good, 90% above poor");
  assert.ok(SL.chanceAbove(v, v.lo / 100) > 0.99 && SL.chanceAbove(v, v.great * 100) < 0.01, "far outside: nearly certain / nearly none");
});

test("dayPace: today so far against the same hours of the last full days", () => {
  const rows = []; for (let d = 1; d <= 3; d++) for (let h = 0; h < 24; h++) rows.push({ t: new Date(2026, 11, 7 - d, h).toISOString(), v: 10, n: 10 });   // 240 a day, flat
  for (let h = 0; h < 12; h++) rows.push({ t: new Date(2026, 11, 7, h).toISOString(), v: 5, n: 5 });                                                      // today, 12 hours at half pace
  const P = SL.dayPace(rows, "none", new Date(2026, 11, 7, 12), "n");
  assert.equal(P.so, 60); assert.equal(P.hours, 12); assert.ok(Math.abs(P.share - 0.5) < 1e-9, "half a day's hours"); assert.ok(Math.abs(P.est - 120) < 1e-6, "the whole day at that pace");
  assert.equal(SL.dayPace(rows, "none", new Date(2026, 11, 7, 1), "n").est, null, "too early in the day to say");
});

test("one unusual last day moves the start level only part of the way", () => {
  const K = Array.from({ length: 366 }, () => 2), o = { horizon: 366, mult: { lo: K, med: K, hi: K }, age: 8 }, t = new Date("2026-12-08");
  const flat = SL.demandForecast([140, 150, 160, 150, 170, 160, 180], t, o), spike = SL.demandForecast([140, 150, 160, 150, 170, 160, 592], t, o);
  assert.ok(spike.params.level < 592 * 0.6, "the level is not the spike");
  assert.ok(spike.params.level > flat.params.level, "but it does move up");
});

/* ---------------------------------------------------------------- stats-lib: visits of a window made of pieces */
test("est: raw visits use the visit-weighted interval (sv), page views the page-view one (s)", async () => {
  const S = await import("../public/owner/stats-lib.js");
  // an old piece (n 100, v 50, s 10) and a recent one (n 900, v 300, s 1): page views 100x10+900 = 1900, visits 50x10+300 = 800
  const row = { n: 1000, v: 350, s: (100 * 10 + 900 * 1) / 1000, sv: (50 * 10 + 300 * 1) / 350 };
  assert.deepEqual(S.est(row, "raw"), { n: 1900, v: 800 });
  assert.deepEqual(S.est({ n: 1000, v: 350, s: 1.9 }, "raw"), { n: 1900, v: 665 }, "a row without sv keeps the old reading");
  assert.deepEqual(S.est(row, "scaled"), { n: 1000, v: 350 });
});

test("remember me: the session lasts 12 hours by default and 30 days when asked at the password step", async () => {
  const t = await boot();
  try {
    const age = (r) => { const c = r.headers.getSetCookie().find((x) => /^ed_owner=/.test(x)); return c && Number(/Max-Age=(\d+)/.exec(c)[1]); };
    for (const [remember, want] of [[undefined, 12 * 3600], [false, 12 * 3600], [true, 30 * 86400]]) {
      t.cookies = {};
      const ip = "198.51.100." + (remember === undefined ? 20 : remember ? 22 : 21);
      assert.equal((await t.call("POST", "/api/owner/login", { body: { password: t.password, ...(remember === undefined ? {} : { remember }) }, ip })).status, 200);
      const r = await t.call("POST", "/api/owner/code", { body: { code: t.codeFromLog() }, ip });
      assert.equal(r.status, 200);
      assert.equal(age(r), want);
      assert.equal((await t.call("GET", "/api/owner/session")).json.state, "in");
    }
  } finally { t.restore(); }
});
