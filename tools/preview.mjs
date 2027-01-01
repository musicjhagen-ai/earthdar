// A local look at the built pages with live data and without ads:  node tools/preview.mjs [folder with public/] [port]
// Static files come from <folder>/public (clean addresses, like the Worker); /api/* and /data/* that are not files are read from earthdar.com (GET only). Ads and visitor counts are off.
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
const root = path.resolve(process.argv[2] || path.join(path.dirname(fileURLToPath(import.meta.url)), "..")), pub = path.join(root, "public"), port = Number(process.argv[3]) || 8961;
const TYPE = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".mjs": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".webp": "image/webp", ".jpg": "image/jpeg", ".ico": "image/x-icon", ".ttf": "font/ttf", ".woff2": "font/woff2", ".xml": "application/xml", ".txt": "text/plain; charset=utf-8", ".webmanifest": "application/manifest+json", ".wasm": "application/wasm" };
http.createServer(async (q, r) => {
  const u = new URL(q.url, "http://localhost"), p = decodeURIComponent(u.pathname);
  const send = (code, type, body) => { r.writeHead(code, { "content-type": type, "cache-control": "no-store" }); r.end(body); };
  if (q.method !== "GET" && q.method !== "HEAD") return send(204, "text/plain", "");
  if (p === "/data/site.json") return send(200, "application/json", '{"v":1,"ads":{"on":false},"stats":{"token":""}}');
  for (const f of [p === "/" ? "/index.html" : p, p.replace(/\/$/, "") + ".html", p.replace(/\/$/, "") + "/index.html"]) {
    const abs = path.join(pub, f);
    if (abs.startsWith(pub + path.sep) && fs.existsSync(abs) && fs.statSync(abs).isFile()) return send(200, TYPE[path.extname(abs)] || "application/octet-stream", fs.readFileSync(abs));
  }
  if (/^\/(api|data)\//.test(p)) {
    try { const x = await fetch("https://earthdar.com" + q.url, { signal: AbortSignal.timeout(60000) }); return send(x.status, x.headers.get("content-type") || "application/octet-stream", Buffer.from(await x.arrayBuffer())); }
    catch (e) { return send(502, "text/plain", String(e)); }
  }
  send(404, TYPE[".html"], fs.readFileSync(path.join(pub, "404.html")));
}).listen(port, "127.0.0.1", () => console.log("http://localhost:" + port + "  " + pub));
