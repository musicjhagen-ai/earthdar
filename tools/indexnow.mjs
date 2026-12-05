// Tells Bing (and the other IndexNow engines: Yandex, Seznam, Naver; DuckDuckGo and Yahoo use Bing's index) which pages are new or changed.
//   node tools/indexnow.mjs            the pages whose <lastmod> in the built sitemaps is today (run after a deploy: npm run deploy does it)
//   node tools/indexnow.mjs --all      every page in the built sitemaps (once, for a new site)
//   node tools/indexnow.mjs --dry      list what would be sent
// The key is the file public/<KEY>.txt (its own name as content); IndexNow fetches it from earthdar.com to check the request is ours.
// Only page addresses are sent, nothing about visitors. The Worker-made sitemaps (events, today) are not included.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUB = path.join(ROOT, "public");
const KEY = "a210153ddc1ddf0a68e6c643d036d5bd";
const HOST = "earthdar.com";
const all = process.argv.includes("--all"), dry = process.argv.includes("--dry");
const today = new Date().toISOString().slice(0, 10);

if (!fs.existsSync(path.join(PUB, KEY + ".txt"))) throw new Error("the key file public/" + KEY + ".txt is missing");
const urls = new Set();
for (const f of fs.readdirSync(PUB).filter((f) => /^sitemap.*\.xml$/.test(f))) {
  const xml = fs.readFileSync(path.join(PUB, f), "utf8");
  for (const m of xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g)) {
    if (all || (m[2] || "").slice(0, 10) === today) urls.add(m[1].trim());
  }
}
const list = [...urls].filter((u) => u.startsWith("https://" + HOST + "/"));
console.log((all ? "all pages: " : "changed today: ") + list.length);
if (dry || !list.length) process.exit(0);
for (let i = 0; i < list.length; i += 10000) {
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST", headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: "https://" + HOST + "/" + KEY + ".txt", urlList: list.slice(i, i + 10000) }),
  });
  console.log("IndexNow: " + res.status + " " + res.statusText + " (" + Math.min(10000, list.length - i) + " addresses)");
  if (res.status >= 400 && res.status !== 429) process.exitCode = 1;   // 200/202 = taken; 422 = an address not on the host or the key not found yet
}
