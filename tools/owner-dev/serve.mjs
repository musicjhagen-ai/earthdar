// DEV ONLY: serves earthdar/public with the owner page opened without signing in (fake /api/owner answers from _mock.js). node serve.mjs
import http from "node:http"; import { fileURLToPath } from "node:url"; import fs from "node:fs"; import path from "node:path";
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../public"), here = path.dirname(fileURLToPath(import.meta.url));
const types = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
http.createServer((req, res) => {
  const u = new URL(req.url, "http://x"); let p = decodeURIComponent(u.pathname);
  const send = (buf, ext) => { res.writeHead(200, { "content-type": types[ext] || "application/octet-stream", "cache-control": "no-store" }); res.end(buf); };
  if (p === "/_mock.js" || p === "/_oc.js" || p === "/_sweep.js") return send(fs.readFileSync(path.join(here, p)), ".js");
  if (p === "/_dev.html") { let h = fs.readFileSync(path.join(root, "owner/index.html"), "utf8"); h = h.replace("</head>", '<script src="/_mock.js"></script></head>'); return send(h, ".html"); }
  const f = path.join(root, p.endsWith("/") ? p + "index.html" : p);
  if (!f.startsWith(root) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end("404"); }
  send(fs.readFileSync(f), path.extname(f));
}).listen(8991, () => console.log("mock on 8991"));
