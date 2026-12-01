/* Runs src/lightning.js buildLightning() twice in Node against an in-memory fake R2: the first run backfills, the second is incremental. */
import { buildLightning, serveLightning } from "../../src/lightning.js";
const store = new Map();
const env = { LIGHTNING_BACKFILL_MIN: process.argv[2] || "20", LIGHTNING: {
  async get(k) { if (!store.has(k)) return null; const s = store.get(k); return { json: async () => JSON.parse(s), body: s, httpEtag: '"x"' }; },
  async put(k, v) { store.set(k, v); },
} };
console.log("run 1", await buildLightning(env));
const a = JSON.parse(store.get("lightning/latest.json"));
console.log("sats", JSON.stringify(a.sats), "n", a.n, "oldest age", Math.max(...a.age));
await new Promise((r) => setTimeout(r, 25000));
console.log("run 2", await buildLightning(env));
const b = JSON.parse(store.get("lightning/latest.json"));
console.log("n", b.n, "gen +", b.gen - a.gen, "s");
const r = await serveLightning(new Request("https://x/api/lightning/density.json"), env);
console.log("serve density", r.status, r.headers.get("content-type"));
