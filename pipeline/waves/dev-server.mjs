#!/usr/bin/env node
/* Test server for the ocean layers before they are merged into the catalog. Port 8975.
     /data/waves/*  from pipeline/out/waves (the output of build-waves.mjs)       /data/gfs/*  from pipeline/out/gfs (a GFS build, for the shared clock)
     /api/ocean/*   answered by src/ocean.js itself (with a stand-in for the Worker cache)
     /_t/<slug>     one of the pages of catalog-additions/ocean.mjs, made from the Sea Temperature page of the wrangler dev server (8960)
   Everything else goes to the wrangler dev server on 8960 (node open.cjs earthdar --quiet).  Usage: node pipeline/waves/dev-server.mjs [--port 8975] */
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url)), root = path.join(here, "..", "..");
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1]] : null)).filter(Boolean));
const port = Number(args.port || 8975), upstream = args.upstream || "http://localhost:8960";
globalThis.caches = { default: { match: async () => undefined, put: async () => {} } };
const { ocean } = await import(pathToFileURL(path.join(root, "src", "ocean.js")).href);
const { LAYERS, PAGES } = await import(pathToFileURL(path.join(root, "catalog-additions", "ocean.mjs")).href + "?" + Date.now());
const OTHER = { storms: { label: "Storm Tracks", title: "Hurricane, Typhoon and Cyclone Tracks" }, wind: { label: "Wind", title: "Wind Forecast Map" }, sst: { label: "Sea Temperature", title: "Sea Surface Temperature" } };
const type = (f) => (f.endsWith(".png") ? "image/png" : f.endsWith(".json") ? "application/json" : "application/octet-stream");

async function page(slug) {
  const p = PAGES.find((x) => x.slug === slug); if (!p) return null;
  const html = await (await fetch(upstream + "/sea-temperature")).text();
  const defs = {};
  for (const id of p.layers.concat(p.extras)) { const L = LAYERS[id] || OTHER[id]; defs[id] = { label: L.label, title: L.title }; if (L.region) defs[id].region = [L.region]; }
  const cfg = { slug: p.slug, title: p.title, cat: p.cat, layers: p.layers, extras: p.extras, view: p.view, params: p.params || {}, ads: true, defs };
  const scripts = ["gibs", "hazards", "wind", "ocean", "ocean-tides", "ocean-gibs"].map((f) => '<script src="/js/layers/' + f + '.js?v=' + (args.v || Date.now()) + '"></script>').join("\n");
  return html.replace(/<script type="application\/json" id="earthdar-page">[\s\S]*?<\/script>/, () => '<script type="application/json" id="earthdar-page">' + JSON.stringify(cfg).replace(/</g, "\u003c") + "</script>")
    .replace(/<script src="\/js\/layers\/gibs.js"><\/script>\s*<script src="\/js\/layers\/hazards.js"><\/script>/, () => scripts).replace(/<title>[^<]*<\/title>/, "<title>" + p.title + "</title>");
}

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x"), p = url.pathname;
    const files = [["/data/waves/", path.join(root, "pipeline", "out", "waves")], ["/data/gfs/", path.join(root, "pipeline", "out", "gfs")]];
    for (const [pre, dir] of files) if (p.startsWith(pre)) {
      const rel = decodeURIComponent(p.slice(pre.length));
      if (rel.includes("..")) { res.writeHead(404).end(); return; }
      try { res.writeHead(200, { "content-type": type(rel), "access-control-allow-origin": "*", "cache-control": "no-store" }).end(await fs.readFile(path.join(dir, rel))); } catch (e) { res.writeHead(404).end("Not found"); }
      return;
    }
    if (p.startsWith("/api/ocean/")) {
      const r = await ocean(new Request("http://x" + req.url), {}, { waitUntil() {} });
      if (!r) { res.writeHead(404).end(); return; }
      res.writeHead(r.status, { "content-type": "application/json", "access-control-allow-origin": "*", "cache-control": "no-store" }).end(Buffer.from(await r.arrayBuffer()));
      return;
    }
    if (p.startsWith("/_t/")) {
      const h = await page(p.slice(4));
      if (!h) { res.writeHead(404).end("unknown page"); return; }
      res.writeHead(200, { "content-type": "text/html; charset=utf-8", "cache-control": "no-store" }).end(h); return;
    }
    const r = await fetch(upstream + req.url, { headers: { accept: req.headers.accept || "*/*" } });
    const headers = Object.fromEntries([...r.headers].filter(([k]) => !["content-encoding", "content-length", "transfer-encoding", "connection"].includes(k)));
    headers["cache-control"] = "no-store";
    res.writeHead(r.status, headers).end(Buffer.from(await r.arrayBuffer()));
  } catch (e) { res.writeHead(502).end(String(e)); }
}).listen(port, () => console.log("ocean test server on http://localhost:" + port + "/_t/waves"));
