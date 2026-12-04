// The R2 bucket earthdar-gfs for the GitHub Action scripts: the Cloudflare REST API (CLOUDFLARE_API_TOKEN + CLOUDFLARE_ACCOUNT_ID, as the events build and
// the push sender use it), or a folder laid out like the bucket for local tests (--dir). Keys are the bucket's keys: "aurora/state.json", "<run>/cloud_f003.png".
//   list(prefix) -> [{ key, etag }]   get(key) -> parsed JSON | null   getBytes(key) -> Uint8Array | null   put(key, obj, cacheControl?)   del(key)
import { readFileSync, writeFileSync, existsSync, mkdirSync, readdirSync, statSync, unlinkSync } from "node:fs";
import { join, dirname } from "node:path";

export const UA = "Earthdar/1.0 (+https://earthdar.com)";

/** fetch with three tries; 404 is an answer, not an error */
export async function http(url, opts = {}) {
  for (let i = 0; ; i++) {
    try {
      const r = await fetch(url, { ...opts, headers: { "user-agent": UA, ...(opts.headers || {}) }, signal: AbortSignal.timeout(60000) });
      if (r.ok || r.status === 404 || i === 2) return r;
    } catch (e) { if (i === 2) throw e; }
    await new Promise((res) => setTimeout(res, 2000 * (i + 1)));
  }
}

export function apiStore() {
  const t = process.env.CLOUDFLARE_API_TOKEN, a = process.env.CLOUDFLARE_ACCOUNT_ID;
  if (!t || !a) throw new Error("CLOUDFLARE_API_TOKEN and CLOUDFLARE_ACCOUNT_ID are needed (or --dir)");
  const base = "https://api.cloudflare.com/client/v4/accounts/" + a + "/r2/buckets/earthdar-gfs/objects", auth = { authorization: "Bearer " + t };
  const url = (key) => base + "/" + encodeURIComponent(key);
  return {
    async list(prefix) {
      const out = []; let cursor = "";
      for (let n = 0; n < 100; n++) {
        const r = await http(base + "?prefix=" + encodeURIComponent(prefix) + "&per_page=1000" + (cursor ? "&cursor=" + encodeURIComponent(cursor) : ""), { headers: auth });
        if (!r.ok) throw new Error("R2 list " + prefix + ": " + r.status + " " + (await r.text()).slice(0, 200));
        const j = await r.json();
        for (const o of j.result || []) out.push({ key: o.key, etag: o.etag || o.last_modified || "" });
        cursor = j.result_info && j.result_info.is_truncated ? j.result_info.cursor : "";
        if (!cursor) break;
      }
      return out;
    },
    async get(key) {
      const r = await http(url(key), { headers: auth });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("R2 read " + key + ": " + r.status);
      return r.json();
    },
    async getBytes(key) {
      const r = await http(url(key), { headers: auth });
      if (r.status === 404) return null;
      if (!r.ok) throw new Error("R2 read " + key + ": " + r.status);
      return new Uint8Array(await r.arrayBuffer());
    },
    async put(key, obj, cacheControl) {
      const r = await http(url(key), { method: "PUT", headers: { ...auth, "content-type": "application/json", ...(cacheControl ? { "cache-control": cacheControl } : {}) }, body: JSON.stringify(obj) });
      if (!r.ok) throw new Error("R2 write " + key + ": " + r.status);
    },
    async del(key) { await http(url(key), { method: "DELETE", headers: auth }); },
  };
}

export function dirStore(root) {
  const f = (k) => join(root, k);
  return {
    async list(prefix) {
      const d = dirname(f(prefix + "x"));
      if (!existsSync(d)) return [];
      return readdirSync(d).map((n) => prefix + n).filter((k) => k.endsWith(".json")).map((k) => { const s = statSync(f(k)); return { key: k, etag: s.mtimeMs + ":" + s.size }; });
    },
    async get(k) { return existsSync(f(k)) ? JSON.parse(readFileSync(f(k), "utf8")) : null; },
    async getBytes(k) { return existsSync(f(k)) ? new Uint8Array(readFileSync(f(k))) : null; },
    async put(k, o) { mkdirSync(dirname(f(k)), { recursive: true }); writeFileSync(f(k), JSON.stringify(o)); },
    async del(k) { if (existsSync(f(k))) unlinkSync(f(k)); },
  };
}

/** a read-only store over a public address: the live site's /data/gfs/ (local runs without R2 credentials) */
export function urlStore(base) {
  const url = (k) => base.replace(/\/+$/, "") + "/" + k;
  return {
    async list() { return []; },
    async get(k) { const r = await http(url(k)); return r.ok ? r.json() : null; },
    async getBytes(k) { const r = await http(url(k)); return r.ok ? new Uint8Array(await r.arrayBuffer()) : null; },
    async put() { throw new Error("read-only store"); },
    async del() { throw new Error("read-only store"); },
  };
}
