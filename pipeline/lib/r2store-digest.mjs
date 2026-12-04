// The bucket the data jobs write to (R2 earthdar-gfs, Cloudflare REST API) or, for local runs, a folder laid out like it. Used by
//   pipeline/digest/build-digest.mjs   the daily "Today on Earth" data (today/*)
//   pipeline/social/post.mjs           the Bluesky and Mastodon bots (social/state.json)
// (pipeline/push/send-push.mjs and pipeline/events/build-events.mjs keep their own copies; nothing here changes them.)
//   const store = openStore({ dir })            a folder: get / put / del / list read and write <dir>/<key>
//   const store = openStore({ upload: true })   R2: needs CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";

export const UA = "Earthdar/1.0 (+https://earthdar.com)";
export const log = (...a) => console.log(new Date().toISOString().slice(11, 19), ...a);

/** fetch with 3 tries (network errors and 5xx are retried; 4xx is returned) */
export async function http(url, opts = {}) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { ...opts, headers: { "user-agent": UA, ...(opts.headers || {}) }, signal: AbortSignal.timeout(opts.timeout || 60000) });
      if (r.status < 500 || i === 2) return r;
    } catch (e) { if (i === 2) throw e; }
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
}

function apiStore() {
  const t = process.env.CLOUDFLARE_API_TOKEN, a = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!t || !a) throw new Error("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed (or --dir)");
  const base = "https://api.cloudflare.com/client/v4/accounts/" + a + "/r2/buckets/earthdar-gfs/objects", auth = { authorization: "Bearer " + t };
  const url = (key) => base + "/" + encodeURIComponent(key);
  return {
    kind: "R2",
    async get(key) {
      const r = await http(url(key), { headers: auth });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("R2 read " + key + ": " + r.status);
      return r.json();
    },
    async put(key, obj, maxAge = 300) {
      const r = await http(url(key), { method: "PUT", headers: { ...auth, "content-type": "application/json", "cache-control": "public, max-age=" + maxAge }, body: JSON.stringify(obj) });
      if (!r.ok) throw new Error("R2 write " + key + ": " + r.status + " " + (await r.text()).slice(0, 200));
    },
    async del(key) { await http(url(key), { method: "DELETE", headers: auth }); },
  };
}

function dirStore(root) {
  const f = (k) => join(root, k);
  return {
    kind: "folder " + root,
    async get(k) { return existsSync(f(k)) ? JSON.parse(readFileSync(f(k), "utf8")) : null; },
    async put(k, o) { mkdirSync(dirname(f(k)), { recursive: true }); writeFileSync(f(k), JSON.stringify(o)); },
    async del(k) { if (existsSync(f(k))) unlinkSync(f(k)); },
    list(prefix) { const d = dirname(f(prefix + "x")); return existsSync(d) ? readdirSync(d).map((n) => prefix + n) : []; },
  };
}

export function openStore({ dir, upload } = {}) { return upload ? apiStore() : dirStore(dir || "pipeline/out/events"); }

/** the first of several keys that holds a JSON file (an optional input of another feature: a missing file is not an error) */
export async function firstOf(store, keys) {
  for (const k of keys) {
    try { const v = await store.get(k); if (v) return { key: k, value: v }; } catch (e) { log("::warning::" + k + ": " + e.message); }
  }
  return null;
}

/** run jobs at most n at a time */
export async function pool(list, n, fn) { const q = list.slice(); await Promise.all(Array.from({ length: n }, async () => { while (q.length) await fn(q.shift()); })); }
