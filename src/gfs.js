/* Worker-side GFS builder: the same job as pipeline/build-wind.mjs, but running inside a Cloudflare Worker and writing to R2.
   It shares the decoder, PNG encoder and product definitions with the Node script (pipeline/lib/*), so there is one implementation.

   Wire-up (not done here, see pipeline/README.md):
     wrangler.toml:   [triggers] crons = ["35 4,10,16,22 * * *"]      (GFS 00/06/12/18z runs are complete about 3.5 h later)
                      [[r2_buckets]] binding = "GFS", bucket_name = "earthdar-gfs"
                      [limits] cpu_ms = 120000                           (needs the Workers Paid plan; a free Worker gets 10 ms)
     worker.js:       import { updateGfs, serveGfs } from "./gfs.js";
                      scheduled(event, env, ctx) { ctx.waitUntil(updateGfs(env)); }
                      in fetch(): if (url.pathname.startsWith("/data/gfs/")) return serveGfs(request, env);

   Cost of one full run, measured in Node with a stand-in R2 (V8 is the same engine): about 13 s of CPU, 44 s of wall time (one hour at a time),
   about 150 MB downloaded from NOAA, 18 MB written. That fits a Workers Paid Worker with cpu_ms raised. NOT proven: the 128 MB memory limit
   (Node's own process measured 190 MB peak, of which the runtime itself is a good part) and the subrequest count (about 200 fetches plus 150 R2 writes).
   Tested here only against a fake R2 object; never deployed. A GitHub Action (free, no CPU or memory limit) is the safer home, see pipeline/README.md. */
import { buildRun, findRun } from "../pipeline/lib/gfs-core.mjs";

// zlib stream, as PNG wants it. CompressionStream is native in Workers (and in Node 18+).
async function deflate(raw) {
  const cs = new CompressionStream("deflate");
  const w = cs.writable.getWriter();
  w.write(raw); w.close();
  return new Uint8Array(await new Response(cs.readable).arrayBuffer());
}

/** Build the newest GFS run into R2 (env.GFS). Returns { runId, skipped?, bytes }. opts: { hours, run, force, keep, parallel, log }. */
export async function updateGfs(env, opts = {}) {
  const hours = opts.hours || Array.from({ length: 25 }, (_, i) => i * 3);
  const log = opts.log || (() => {});
  const id = await findRun(fetch, hours[hours.length - 1], new Date(), opts.run, log);
  const cur = await env.GFS.get("latest.json");
  if (cur && !opts.force) { const m = await cur.json(); if (m.runId === id) return { runId: id, skipped: true }; }

  const imm = "public, max-age=31536000, immutable";
  const manifest = await buildRun({
    fetch, deflate, id, hours, log,
    parallel: opts.parallel || 1,      // one hour at a time keeps the Worker under its 128 MB memory limit
    put: (path, data, type) => env.GFS.put(`${id}/${path}`, data, { httpMetadata: { contentType: type, cacheControl: imm } }),
  });
  // publish: the manifest goes last, so the browser never sees a half-built run
  await env.GFS.put("latest.json", JSON.stringify(manifest), { httpMetadata: { contentType: "application/json", cacheControl: "public, max-age=300" } });

  // keep the newest `keep` runs
  const keep = opts.keep || 2, seen = new Set();
  let cursor;
  do {
    const page = await env.GFS.list({ delimiter: "/", cursor });
    (page.delimitedPrefixes || []).forEach((p) => /^\d{10}\/$/.test(p) && seen.add(p.slice(0, -1)));
    cursor = page.truncated ? page.cursor : undefined;
  } while (cursor);
  for (const old of [...seen].sort().reverse().slice(keep)) {
    let c2;
    do { const page = await env.GFS.list({ prefix: old + "/", cursor: c2 }); await env.GFS.delete(page.objects.map((o) => o.key)); c2 = page.truncated ? page.cursor : undefined; } while (c2);
  }
  return { runId: id, bytes: Object.values(manifest.products).reduce((n, p) => n + p.bytes, 0) };
}

/** GET /data/gfs/<path> from R2 (frames are immutable, so they get a year of caching; latest.json 5 minutes). */
export async function serveGfs(request, env) {
  const path = decodeURIComponent(new URL(request.url).pathname);
  // /data/<prefix>/... is stored under the key <prefix>/... in the same bucket (radio/duct/..., cams/cams.json, air/..., waves/<run>/...); /data/gfs/... under the bare key (<run>/..., latest.json)
  const key = /^\/data\/(radio|cams|traffic|ev|air|airfc|waves|aurora|water|space|warnings|ecmwf|icon|lightning)\//.test(path) ? path.slice("/data/".length) : path.replace(/^\/data\/gfs\//, "");
  if (!key || key.includes("..")) return new Response("Not found", { status: 404 });
  const obj = await env.GFS.get(key);
  if (!obj) return new Response("Not found", { status: 404 });
  const h = new Headers();
  obj.writeHttpMetadata(h);
  h.set("etag", obj.httpEtag);
  h.set("access-control-allow-origin", "*");
  if (!h.get("cache-control")) h.set("cache-control", "public, max-age=300");   // an object stored without a cache header (the air files) is kept 5 minutes
  return new Response(obj.body, { headers: h });
}
