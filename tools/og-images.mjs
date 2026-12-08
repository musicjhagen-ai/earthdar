// Makes the link-preview picture and the tile thumbnail of every map page by screenshotting the live page with its default layers.
//   node tools/og-images.mjs [--base=http://localhost:8960] [--only=radar,wind] [--missing] [--live-data]
// Writes public/og/<slug>.png (1200x630, for og:image and twitter:image) and public/og/thumbs/<slug>.webp (360x189, for the tiles), plus
// public/og/index.png and default.png (a copy of the world radar picture). Run `node build-pages.mjs` afterwards: the pages link to the pictures that exist.
// Needs the dev server (node ../open.cjs earthdar) and Playwright from ../webedit/node_modules with the installed Microsoft Edge (a Chromium).
// Layers that need the GFS files (wind, temperature, ...) only show data on the live site: use --base=https://earthdar.com --only=<those slugs>.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { PAGES } from "../src/catalog.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "package.json"));
const { chromium } = require(path.join(root, "../webedit/node_modules/playwright"));
const sharp = require("sharp");
const arg = (k) => (process.argv.find((a) => a.startsWith("--" + k + "=")) || "").split("=").slice(1).join("=");
const extraWait = Number(arg("wait")) || 6000;   // ms to wait after the map is idle (slow layers: --wait=15000)
const live = process.argv.includes("--live-data");   // fetch /data/* and /api/* from earthdar.com (the GFS files are not on the dev server)
const base = arg("base") || "http://localhost:8960", only = arg("only") ? arg("only").split(",") : null, missing = process.argv.includes("--missing");
const og = path.join(root, "public/og"); fs.mkdirSync(path.join(og, "thumbs"), { recursive: true });
const list = PAGES.filter((p) => (!only || only.includes(p.slug)) && !(missing && fs.existsSync(path.join(og, p.slug + ".png"))));
const HIDE = ".maplibregl-ctrl-top-right,.maplibregl-ctrl-bottom-right,.maplibregl-ctrl-bottom-left,.dock,#layers,#bottom,#panel,#menu,.notice,.ad-slot{display:none!important}";

let browser;
const launch = async () => { browser = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] }); };
await launch();
let n = 0;
for (const p of list) {
  if (n && n % 12 === 0) { await browser.close(); await launch(); }   // a fresh browser now and then keeps memory low
  n++;
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  // the picture is the map alone: no top bar, layer strip or page text, so the map fills the whole frame from the start
  await page.addInitScript(() => {
    const s = document.createElement("style");
    s.textContent = ".bar,.strip,.below,.noscript{display:none!important} :root{--bar:0px!important} html,body{height:100%!important;overflow:hidden!important} .stage{height:100vh!important}";
    const add = () => document.documentElement.appendChild(s);
    if (document.documentElement) add();
    else new MutationObserver((_, o) => { if (document.documentElement) { add(); o.disconnect(); } }).observe(document, { childList: true });
  });
  const t0 = Date.now();
  if (live) await page.route(/\/(data|api)\//, async (route) => { const u = new URL(route.request().url()); if (u.hostname !== "localhost") return route.continue(); try { await route.fulfill({ response: await route.fetch({ url: "https://earthdar.com" + u.pathname + u.search }) }); } catch (e) { await route.abort(); } });
  try {
    await page.goto(base + "/" + p.slug + "?og=1", { waitUntil: "load", timeout: 45000 });
    const hasMap = await page.waitForFunction(() => window.Earthdar && Earthdar.map, null, { timeout: 12000 }).then(() => true, () => false);
    if (!hasMap) {   // a page without the shared map (the satellite pass pages): the picture is the page itself
      await page.waitForTimeout(4000);
      const shot = await page.screenshot({ type: "png" });
      await sharp(shot).png({ palette: true, quality: 82, compressionLevel: 9 }).toFile(path.join(og, p.slug + ".png"));
      await sharp(shot).resize(360, 189).webp({ quality: 72 }).toFile(path.join(og, "thumbs", p.slug + ".webp"));
      console.log("ok (page)", p.slug); await page.close(); continue;
    }
    await page.evaluate(() => new Promise((res) => { const m = Earthdar.map, stop = setTimeout(res, 30000); (function chk() { if (m.loaded() && !m.isMoving()) { clearTimeout(stop); res(); } else setTimeout(chk, 300); })(); }));
    // close the side panel (list pages open it on load) so the map is centered in the picture
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(600);
    // whole-globe views: zoom in a little so the Earth fills the picture
    await page.evaluate(() => { const m = Earthdar.map; m.resize(); m.setPadding({ top: 0, right: 0, bottom: 0, left: 0 }); if (m.getZoom() < 2.6) m.jumpTo({ zoom: m.getZoom() + 0.9 }); });
    await page.waitForTimeout(extraWait);   // frames, tiles and the radar smoothing arrive after the map is idle
    await page.addStyleTag({ content: HIDE });
    await page.waitForTimeout(400);
    const shot = await page.screenshot({ type: "png" });
    await sharp(shot).png({ palette: true, quality: 82, compressionLevel: 9 }).toFile(path.join(og, p.slug + ".png"));
    await sharp(shot).resize(360, 189).webp({ quality: 72 }).toFile(path.join(og, "thumbs", p.slug + ".webp"));
    console.log("ok", p.slug, Math.round((Date.now() - t0) / 1000) + "s");
  } catch (e) { console.log("FAIL", p.slug, String(e.message).slice(0, 100)); }
  await page.close();
}
await browser.close();
if (fs.existsSync(path.join(og, "radar.png"))) for (const f of ["index.png", "default.png"]) fs.copyFileSync(path.join(og, "radar.png"), path.join(og, f));
console.log("done", n);
