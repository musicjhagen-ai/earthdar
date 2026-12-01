#!/usr/bin/env node
/* Test server for new GFS data: serves /data/gfs/* from a local folder (default pipeline/out/gfs-next) and sends everything else to the wrangler dev server.
   It also adds <script src="/js/layers/indices.js"> after wind.js in the page, so the new layers can be tried before index.html is changed.
   Usage: node pipeline/dev-server.mjs [--port 8962] [--data pipeline/out/gfs-next] [--upstream http://localhost:8960] */
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const args = Object.fromEntries(process.argv.slice(2).map((a, i, all) => (a.startsWith("--") ? [a.slice(2), all[i + 1]] : null)).filter(Boolean));
const port = Number(args.port || 8962), upstream = args.upstream || "http://localhost:8960", data = path.resolve(args.data || path.join(here, "out", "gfs-next"));

http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, "http://x");
    if (url.pathname.startsWith("/data/gfs/")) {
      const rel = decodeURIComponent(url.pathname.slice("/data/gfs/".length));
      if (rel.includes("..")) { res.writeHead(404).end(); return; }
      try {
        const buf = await fs.readFile(path.join(data, rel));
        res.writeHead(200, { "content-type": rel.endsWith(".png") ? "image/png" : "application/json", "access-control-allow-origin": "*", "cache-control": "no-store" }).end(buf);
      } catch (e) { res.writeHead(404).end("Not found"); }
      return;
    }
    const r = await fetch(upstream + req.url, { method: req.method, headers: { accept: req.headers.accept || "*/*" } });
    const headers = Object.fromEntries([...r.headers].filter(([k]) => !["content-encoding", "content-length", "transfer-encoding", "connection"].includes(k)));
    headers["cache-control"] = "no-store";
    let body = Buffer.from(await r.arrayBuffer());
    if ((headers["content-type"] || "").includes("text/html")) body = Buffer.from(body.toString("utf8").replace('<script src="/js/layers/wind.js"></script>', '<script src="/js/layers/wind.js"></script>\n<script src="/js/layers/indices.js"></script>'));
    res.writeHead(r.status, headers).end(body);
  } catch (e) { res.writeHead(502).end(String(e)); }
}).listen(port, () => console.log(`GFS test server on http://localhost:${port}  (data ${data}, rest from ${upstream})`));
