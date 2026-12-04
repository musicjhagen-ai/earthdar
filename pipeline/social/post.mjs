// The Earthdar bots for Bluesky and Mastodon. Runs in .github/workflows/events.yml after the events build and the digest (hourly), as its own step.
//   node pipeline/social/post.mjs [--dry] [--dir <folder>] [--only bluesky|mastodon] [--setup] [--now <iso>] [--fresh]
//                                 [--per-hour N] [--per-day N] [--digest] [--digest-hour H] [--aurora-min-g N] [--check-links]
// A platform is ON only when its secrets exist: Bluesky BLUESKY_HANDLE + BLUESKY_APP_PASSWORD, Mastodon MASTODON_INSTANCE + MASTODON_TOKEN. With no secrets
// the step does nothing. --dry prints what would be posted (both platforms) and posts, writes and fetches nothing from the platforms.
// What it says: pipeline/social/collect.mjs (quakes M6+, strongly felt M5s, new storms and higher categories, aurora alerts, meteor and eclipse peaks, one daily
// digest) in the words of texts.mjs, each with the page address and a link card. Rules: plan.mjs (never twice, caps per hour and per day).
// State: R2 social/state.json (or <folder>/social/state.json with --dir). --setup (workflow social-setup.yml) sets name, bio, picture and the bot flag once.
import { readFileSync, existsSync } from "node:fs";
import { join, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { openStore, http, log } from "../lib/r2store-digest.mjs";
import { collect } from "./collect.mjs";
import { DEFAULT_CAPS, emptyState, reasonToSkip, sortCandidates, begin, success, failure, prune } from "./plan.mjs";
import { Bluesky, buildPost, graphemes, LIMIT } from "./bluesky.mjs";
import { Mastodon, buildStatus, idempotencyKey } from "./mastodon.mjs";
import { PROFILE } from "./profile.mjs";

const arg = (k, d) => { const i = process.argv.indexOf("--" + k); return i < 0 ? d : process.argv[i + 1] && !process.argv[i + 1].startsWith("--") ? process.argv[i + 1] : true; };
const env = process.env;
const DRY = !!arg("dry", false), SETUP = !!arg("setup", false), DIR = arg("dir", null), ONLY = arg("only", null), NOFETCH = !!arg("no-fetch", false);   // --no-fetch: tests only (no page check, no picture)
const now = arg("now", null) ? Date.parse(arg("now")) : Date.now();
const caps = { perHour: Number(arg("per-hour", env.SOCIAL_PER_HOUR)) || DEFAULT_CAPS.perHour, perDay: Number(arg("per-day", env.SOCIAL_PER_DAY)) || DEFAULT_CAPS.perDay };
const root = join(dirname(fileURLToPath(import.meta.url)), "../..");

const wanted = (p) => !ONLY || ONLY === p;
const platforms = [];
if (wanted("bluesky") && (DRY || (env.BLUESKY_HANDLE && env.BLUESKY_APP_PASSWORD))) platforms.push("bluesky");
if (wanted("mastodon") && (DRY || (env.MASTODON_INSTANCE && env.MASTODON_TOKEN))) platforms.push("mastodon");
if (!DRY) for (const [p, ok] of [["bluesky", env.BLUESKY_HANDLE && env.BLUESKY_APP_PASSWORD], ["mastodon", env.MASTODON_INSTANCE && env.MASTODON_TOKEN]]) if (!ok && wanted(p)) log(p + ": off (secrets " + (p === "bluesky" ? "BLUESKY_HANDLE and BLUESKY_APP_PASSWORD" : "MASTODON_INSTANCE and MASTODON_TOKEN") + " are not set)");
if (!platforms.length) { log("nothing to do: no platform is on"); process.exit(0); }

const avatarFile = join(root, "public/icons/icon-512.png"), avatar = () => (existsSync(avatarFile) ? { bytes: readFileSync(avatarFile), type: "image/png" } : null);

/* ---------------------------------------------------------------- setup: the profile of each account, once */
if (SETUP) {
  for (const p of platforms) {
    if (DRY) { console.log(p + ": would set name " + JSON.stringify(PROFILE.name) + ", bio (" + graphemes(PROFILE[p]) + " characters) " + JSON.stringify(PROFILE[p]) + (p === "mastodon" ? ", fields " + JSON.stringify(PROFILE.fields) + ", bot flag on, discoverable" : ", self-label bot") + ", picture public/icons/icon-512.png"); continue; }
    try {
      if (p === "bluesky") { const b = new Bluesky({ handle: env.BLUESKY_HANDLE, password: env.BLUESKY_APP_PASSWORD, service: env.BLUESKY_SERVICE }); await b.login(); await b.setupProfile({ name: PROFILE.name, description: PROFILE.bluesky, avatar: avatar() }); log("bluesky: profile set (name, bio, picture, bot label)"); }
      else { const m = new Mastodon({ instance: env.MASTODON_INSTANCE, token: env.MASTODON_TOKEN }); const me = await m.setupProfile({ name: PROFILE.name, note: PROFILE.mastodon, fields: PROFILE.fields, avatar: avatar() }); log("mastodon: profile set (name, bio, fields, picture), bot flag " + me.bot); }
    } catch (e) { console.log("::error::" + p + " setup: " + e.message); process.exitCode = 1; }
  }
  process.exit(process.exitCode || 0);
}

/* ---------------------------------------------------------------- the store and the state */
let store;
try { store = openStore({ dir: DIR, upload: !DIR }); } catch (e) { console.log("::error::" + e.message); process.exit(1); }
const state = (await store.get("social/state.json")) || emptyState();
state.sent = state.sent || {}; state.posts = state.posts || {};
const num = (v, d) => (v == null || v === true || v === "" || !Number.isFinite(Number(v)) ? d : Number(v));   // 0 is a value
const cfg = { platforms, digest: !!arg("digest", env.SOCIAL_DIGEST === "1"), digestHour: num(arg("digest-hour", env.SOCIAL_DIGEST_HOUR), 14), auroraMinG: num(arg("aurora-min-g", env.SOCIAL_AURORA_MIN_G), 1) };
if (arg("fresh", false)) state.baseline = state.baseline || "fresh";   // for a dry run: act as if the baseline run had happened long ago
log("bots: " + platforms.join(" + ") + (DRY ? " (dry run)" : "") + " · caps " + caps.perHour + "/hour " + caps.perDay + "/day · digest " + (cfg.digest ? "from " + cfg.digestHour + ":00 UTC" : "off") + " · store " + store.kind);

const persist = async () => { prune(state, now); await store.put("social/state.json", state, 60); };
const { candidates, baseKeys, baseline } = await collect({ store, now, state, cfg });
if (baseline) {
  for (const k of baseKeys) if (!state.posts[k]) state.posts[k] = { t: now, base: 1 };
  state.baseline = new Date(now).toISOString();
  if (!DRY) await persist();   // the baseline is saved first: a failure later never makes it run twice
}
const list = sortCandidates(candidates);

/* ---------------------------------------------------------------- posting */
const imageCache = new Map();
async function thumb(c) {
  const u = new URL(c.image, c.url).toString();
  if (!imageCache.has(u)) {
    let v = null;
    try { const r = await http(u, { timeout: 20000 }); if (r.ok) { const b = new Uint8Array(await r.arrayBuffer()); if (b.length < 950000) v = { bytes: b, type: r.headers.get("content-type") || "image/png" }; } } catch (e) { log("::warning::picture " + u + ": " + e.message); }
    imageCache.set(u, v);
  }
  return imageCache.get(u);
}
async function pageIsLive(c) {
  try { const r = await http(c.url, { timeout: 20000 }); return r.status === 200 ? null : "page answers " + r.status; } catch (e) { return "page not reachable: " + e.message; }
}
const ago = (c) => { const h = (now - c.t) / 3600e3; return h < 1 ? Math.round(h * 60) + " min old" : Math.round(h * 10) / 10 + " h old"; };

function describe(p, c, createdAt) {
  if (p === "bluesky") {
    const rec = buildPost(c, createdAt, null), bytesOf = (f) => f.index.byteStart + "-" + f.index.byteEnd;
    return "    text (" + graphemes(rec.text) + " of " + LIMIT + " graphemes):\n" + rec.text.split("\n").map((l) => "      " + l).join("\n") + "\n    facets: " + rec.facets.map((f) => f.features[0].$type.split("#")[1] + " bytes " + bytesOf(f)).join(", ") +
      "\n    link card: " + JSON.stringify(rec.embed.external.title) + " | " + JSON.stringify(rec.embed.external.description) + " | picture " + new URL(c.image, c.url).toString();
  }
  const s = buildStatus(c);
  return "    status (" + (graphemes(s) - graphemes(c.url) + 23) + " of 500 characters, the address counts 23; bot flag on; visibility public):\n" + s.split("\n").map((l) => "      " + l).join("\n") + "\n    link card: made by the instance from " + c.url;
}

for (const p of platforms) {
  let client, mastoLimits = { max: 500, urlLen: 23 };
  const todo = [], skipped = [];
  for (const c of list) { const why = reasonToSkip(state, p, c, now, caps); (why ? skipped : todo).push([c, why]); }
  const interesting = skipped.filter(([, w]) => w !== "already posted");
  log(p + ": " + todo.length + " to post, " + skipped.length + " skipped" + (interesting.length ? " (" + interesting.map(([c, w]) => c.key + ": " + w).join("; ") + ")" : ""));
  if (!todo.length) continue;
  try {
    if (!DRY) {
      if (p === "bluesky") { client = new Bluesky({ handle: env.BLUESKY_HANDLE, password: env.BLUESKY_APP_PASSWORD, service: env.BLUESKY_SERVICE }); await client.login(); }
      else {
        client = new Mastodon({ instance: env.MASTODON_INSTANCE, token: env.MASTODON_TOKEN });
        const me = await client.verify();
        if (!me.bot) { console.log("::error::mastodon: the account " + me.acct + " has no bot flag: set it (Preferences > Profile > Automated account) or run the workflow Social profile; nothing is posted"); continue; }
        mastoLimits = await client.limits();
      }
    }
  } catch (e) { console.log("::warning::" + p + " login: " + e.message); continue; }
  let failures = 0;
  for (const [c] of todo) {
    const why = reasonToSkip(state, p, c, now, caps);   // the caps may have been reached by the posts of this run
    if (why) { log(p + ": " + c.key + " not posted: " + why); continue; }
    if (DRY) {
      console.log("\n" + p + ": WOULD POST [" + c.key + "] " + c.kind + ", " + ago(c) + ", priority " + c.prio + "\n" + describe(p, c, new Date(now).toISOString()));
      begin(state, p, c, now); success(state, p, c, now, "dry");   // so the caps apply to the rest of the list as they would for real
      continue;
    }
    const down = NOFETCH ? null : await pageIsLive(c);   // a post whose page is not live yet (a new page, an undeployed site) waits for the next run
    if (down) { log(p + ": " + c.key + " waits: " + down); continue; }
    begin(state, p, c, now);
    try { await persist(); } catch (e) { console.log("::error::state not saved, nothing more is posted: " + e.message); process.exit(1); }   // saved BEFORE the post: a crash cannot lead to a second post
    try {
      let ref;
      if (p === "bluesky") { const t = NOFETCH ? null : await thumb(c); let blob = null; if (t) { try { blob = await client.uploadImage(t.bytes, t.type); } catch (e) { log("::warning::bluesky picture upload: " + e.message); } } ref = await client.post(buildPost(c, new Date().toISOString(), blob)); }
      else ref = await client.post(buildStatus(c, mastoLimits.max, mastoLimits.urlLen), idempotencyKey(c.key, client.base));
      success(state, p, c, now, ref); failures = 0;
      log(p + ": posted [" + c.key + "] " + ref);
      await persist().catch((e) => log("::warning::state not saved after the post (it stays pending, which counts as posted): " + e.message));
    } catch (e) {
      console.log("::warning::" + p + " " + c.key + ": " + e.message);
      if (e.definite) { failure(state, p, c, now); await persist().catch(() => {}); failures++; if (e.status === 429 || failures >= 2) break; }
      else break;   // the outcome is not known: it stays pending (counted as posted) and this platform rests until the next run
    }
  }
}
if (DRY) console.log("\ndry run: nothing was posted, nothing was written");
else await persist().catch((e) => log("::warning::state not saved at the end: " + e.message));
log("done");
