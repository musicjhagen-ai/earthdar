#!/usr/bin/env node
/* Local stand-in for the Worker routes of src/radio.js and the ducting data, so the radio layers can be tried before worker.js is wired.
   node pipeline/radio/dev-server.mjs [port=8961]
     /api/radio/*          -> src/radio.js (live PSK Reporter / NOAA / SatNOGS)
     /data/radio/duct/*    -> pipeline/radio/out/duct/ (written by build-duct.mjs)
   CORS is open, so a page on localhost:8960 can call it; see test-redirect.js for the fetch shim used in the Browser pane. */
import http from "node:http";
import fs from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { radio } from "../../src/radio.js";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.join(here, "out");
const port = +(process.argv[2] || 8961);
const TYPES = { ".json": "application/json", ".png": "image/png" };

http.createServer(async (req, res) => {
  const url = new URL(req.url, `http://localhost:${port}`);
  const cors = { "access-control-allow-origin": "*" };
  try {
    if (url.pathname.startsWith("/api/radio/")) {
      const r = await radio(url, {}, null);
      res.writeHead(r.status, Object.fromEntries(r.headers)); res.end(Buffer.from(await r.arrayBuffer())); return;
    }
    if (url.pathname.startsWith("/data/radio/")) {
      const file = path.join(root, url.pathname.slice("/data/radio/".length));
      if (!file.startsWith(root)) throw new Error("bad path");
      const buf = await fs.readFile(file);
      res.writeHead(200, { ...cors, "content-type": TYPES[path.extname(file)] || "application/octet-stream", "cache-control": "no-cache" }); res.end(buf); return;
    }
    res.writeHead(404, cors); res.end("not found");
  } catch (e) { res.writeHead(404, cors); res.end(String(e.message)); }
}).listen(port, () => console.log(`radio dev server on http://localhost:${port}`));
