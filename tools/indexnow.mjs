// Tells Bing (and the other IndexNow engines: Yandex, Seznam, Naver; DuckDuckGo and Yahoo use Bing's index) which pages are new or changed.
//   node tools/indexnow.mjs            the pages whose content changed since they were last sent (run after a deploy: npm run deploy does it)
//   node tools/indexnow.mjs --all      every page in the built sitemaps (once, for a new site)
//   node tools/indexnow.mjs --dry      list what would be sent
//   node tools/indexnow.mjs --mark     record every page as sent without sending (to start the record)
// What was sent is remembered in indexnow-sent.json (a page's content hash from seo-lastmod.json, or its <lastmod> for pages made by the Worker): a page is
// sent again only when its content changed, so a second deploy on the same day does not send the first one's pages again.
// The key is the file public/<KEY>.txt (its own name as content); IndexNow fetches it from earthdar.com to check the request is ours.
// Only page addresses are sent, nothing about visitors. The Worker-made sitemaps (events, today) are not included.
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PUB = path.join(ROOT, "public");
const KEY = "a210153ddc1ddf0a68e6c643d036d5bd";
const HOST = "earthdar.com";
const all = process.argv.includes("--all"), dry = process.argv.includes("--dry"), mark = process.argv.includes("--mark");
const readJson = (f) => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, f), "utf8")); } catch (e) { return {}; } };
const lastmod = readJson("seo-lastmod.json"), SENT_FILE = path.join(ROOT, "indexnow-sent.json"), sent = readJson("indexnow-sent.json");
/** the built file of an address (a key of seo-lastmod.json), or null for a page the build does not hash */
const relOf = (u) => { const p = new URL(u).pathname; const cands = p === "/" ? ["index.html"] : p.endsWith("/") ? [p.slice(1) + "index.html"] : [p.slice(1) + ".html", p.slice(1) + "/index.html"]; return cands.find((c) => lastmod[c]) || null; };

if (!fs.existsSync(path.join(PUB, KEY + ".txt"))) throw new Error("the key file public/" + KEY + ".txt is missing");
const urls = new Map();   // address -> [record key, record value]
for (const f of fs.readdirSync(PUB).filter((f) => /^sitemap.*\.xml$/.test(f))) {
  const xml = fs.readFileSync(path.join(PUB, f), "utf8");
  for (const m of xml.matchAll(/<url>\s*<loc>([^<]+)<\/loc>(?:\s*<lastmod>([^<]+)<\/lastmod>)?/g)) {
    const loc = m[1].trim(), rel = relOf(loc), key = rel || loc, val = rel ? lastmod[rel].h : (m[2] || "").slice(0, 10);
    if (mark || all || sent[key] !== val) urls.set(loc, [key, val]);
  }
}
const list = [...urls.keys()].filter((u) => u.startsWith("https://" + HOST + "/"));
const remember = (us) => { for (const u of us) sent[urls.get(u)[0]] = urls.get(u)[1]; fs.writeFileSync(SENT_FILE, "{" + Object.entries(sent).map(([k, v]) => JSON.stringify(k) + ":" + JSON.stringify(v)).join("," + String.fromCharCode(10)) + "}" + String.fromCharCode(10)); };
console.log((all ? "all pages: " : mark ? "marked as sent: " : "changed since last sent: ") + list.length);
if (mark) { remember(list); process.exit(0); }
if (dry || !list.length) process.exit(0);
for (let i = 0; i < list.length; i += 10000) {
  const res = await fetch("https://api.indexnow.org/indexnow", {
    method: "POST", headers: { "content-type": "application/json; charset=utf-8" },
    body: JSON.stringify({ host: HOST, key: KEY, keyLocation: "https://" + HOST + "/" + KEY + ".txt", urlList: list.slice(i, i + 10000) }),
  });
  console.log("IndexNow: " + res.status + " " + res.statusText + " (" + Math.min(10000, list.length - i) + " addresses)");
  if (res.status < 400) remember(list.slice(i, i + 10000));   // 200/202: taken
  if (res.status >= 400 && res.status !== 429) process.exitCode = 1;   // 200/202 = taken; 422 = an address not on the host or the key not found yet
}
