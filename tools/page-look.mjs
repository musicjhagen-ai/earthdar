// Looks at built pages before they go out: the map, then the About sheet, at 1400 and 375 wide, with the overlap check and the one-word-last-line check, and pictures to look at.
//   node tools/page-look.mjs --base=http://localhost:8961 --out=<folder> /hong-kong-weather /sky-tonight/mumbai ...
// Writes <slug>.<width>.map.jpg, .table.jpg, .facts.jpg and prints what the checks found. Ads are off on the preview server (tools/preview.mjs). Uses Playwright from ../webedit.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), ".."), require = createRequire(path.join(root, "package.json"));
const { chromium } = require(path.join(root, "../webedit/node_modules/playwright"));
const arg = (k, d) => (process.argv.find((a) => a.startsWith("--" + k + "=")) || "--=" + d).split("=").slice(1).join("=");
const base = arg("base", "http://localhost:8961"), out = arg("out", path.join(root, "research/audit/look")), par = +arg("par", 3), list = process.argv.slice(2).filter((a) => a.startsWith("/"));
const overlap = fs.readFileSync(path.join(root, "../tools/overlap-check.js"), "utf8"), widow = fs.readFileSync(path.join(root, "../tools/widow-check.js"), "utf8");
fs.mkdirSync(out, { recursive: true });
const jobs = list.flatMap((p) => [[p, 1400, 900], [p, 375, 812]]), found = [];
const browser = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
async function look([p, width, height]) {
  const ctx = await browser.newContext({ viewport: { width, height } }), page = await ctx.newPage(), f = path.join(out, p.slice(1).replace(/\//g, "__") + "." + width), note = (k, x) => found.push([p, width, k, x]);
  page.on("pageerror", (e) => note("script error", String(e).slice(0, 160)));
  try {
    await page.goto(base + p, { waitUntil: "load", timeout: 60000 });
    await page.waitForTimeout(+arg("wait", 6000));
    const run = async (state) => {   // left out: the two handles of one date slider (drawn over each other on purpose); the cells of a table are narrow, so a last line of one word is normal there
      for (const o of await page.evaluate(overlap + ";window.overlapCheck()")) if (!(/^input\.lo/.test(o.a) && /^input\.hi/.test(o.b || ""))) note(state + ": " + o.kind, o.a + (o.b ? "  over  " + o.b : "") + " " + (o.covered || o.by || ""));
      for (const w of await page.evaluate(widow + ";widowCheck()")) if (state === "about" && !/^(td|th|span)/.test(w.tag)) note(state + ": one word on the last line", w.tag + ' "' + w.text + '" -> ' + w.word);
    };
    await run("map"); await page.screenshot({ path: f + ".map.jpg", type: "jpeg", quality: 60 });
    const sheet = await page.evaluate(() => { if (!window.EarthdarSheet) return false; window.EarthdarSheet.open(); return true; });
    if (!sheet) note("about", "no About sheet");
    await page.waitForTimeout(900);
    await page.screenshot({ path: f + ".about.jpg", type: "jpeg", quality: 60 });
    const t = await page.evaluate(() => { const b = document.querySelector(".clim-box"); if (!b) return null; b.scrollIntoView({ block: "start" }); return [b.scrollWidth, b.clientWidth]; });
    if (!t) note("about", "no climate table"); else if (t[0] > t[1] + 1) note("about", "the table is wider than the page: " + t.join(" > "));
    await page.waitForTimeout(200); await run("about"); await page.screenshot({ path: f + ".table.jpg", type: "jpeg", quality: 60 });
    const n = await page.evaluate(() => { const o = document.querySelector("ol.facts"); if (!o) return 0; o.scrollIntoView({ block: "start" }); return o.children.length; });
    if (n !== 10) note("about", n + " facts"); await page.screenshot({ path: f + ".facts.jpg", type: "jpeg", quality: 60 });
  } catch (e) { note("error", String(e).slice(0, 200)); }
  await ctx.close();
}
let i = 0; await Promise.all(Array.from({ length: par }, async () => { while (i < jobs.length) await look(jobs[i++]); }));
await browser.close();
for (const x of found) console.log(x.join(" | "));
console.log(list.length + " pages at 2 sizes, " + found.length + " things to look at -> " + out);
process.exit(found.length ? 1 : 0);
