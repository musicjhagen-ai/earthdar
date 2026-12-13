// Makes the link-preview picture and the tile thumbnail of every map page by screenshotting the live page with its default layers.
//   node tools/og-images.mjs [--base=http://localhost:8960] [--only=radar,wind] [--missing] [--live-data] [--wait=6000] [--par=3] [--min=1]
// Writes public/og/<slug>.png (1200x630, for og:image and twitter:image) and public/og/thumbs/<slug>.webp (360x189, for the tiles), plus
// public/og/index.png and default.png (a copy of the world radar picture). Run `node build-pages.mjs` afterwards: the pages link to the pictures that exist.
// Needs the dev server (node ../open.cjs earthdar) and Playwright from ../webedit/node_modules with the installed Microsoft Edge (a Chromium).
// Layers that need the GFS files (wind, temperature, ...) only show data on the live site: use --base=https://earthdar.com (or --live-data with the dev server).
// A picture must SHOW DATA (Joe, 2026-12-11: no blank tiles): after the screenshot every layer that is not the base map is hidden and the map is photographed again;
// the share of the picture that changes is the data share. Below --min (percent, default 1) the page is loaded again and given more time, twice; if it is still
// empty, --keep-old leaves the picture already in public/og alone (a tile that once showed data beats a blank one); a page with no picture yet gets the empty one.
// What happened to every page is written to public/og/thumbs/_data.json (data share, whether the old picture was kept), which tools/page-data-report.mjs reads.
// Several pages at once: --par=3 (three browsers).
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
const par = Math.max(1, Number(arg("par")) || 1), minDiff = arg("min") !== "" ? Number(arg("min")) : 1;
const og = path.join(root, "public/og"); fs.mkdirSync(path.join(og, "thumbs"), { recursive: true });
const manifestFile = path.join(og, "thumbs", "_data.json");
const manifest = fs.existsSync(manifestFile) ? JSON.parse(fs.readFileSync(manifestFile, "utf8")) : {};
const list = PAGES.filter((p) => (!only || only.includes(p.slug)) && !(missing && fs.existsSync(path.join(og, p.slug + ".png"))));
const HIDE = ".maplibregl-ctrl-top-right,.maplibregl-ctrl-bottom-right,.maplibregl-ctrl-bottom-left,.dock,#layers,#bottom,#panel,#menu,.notice,.ad-slot{display:none!important}";
const launch = () => chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });

/** runs in the page: hide every layer, marker and canvas that is not the base map; returns how many layers were hidden (null: no map) */
function hideData() {
  const E = window.Earthdar, map = E && E.map, B = window.EarthdarBase; if (!map || !map.getStyle) return null;
  let n = 0;
  for (const l of map.getStyle().layers || []) {
    let base = false; try { base = B ? B.isBaseLayer(l) : false; } catch (e) {}
    if (base || l.type === "background") continue;
    try { map.setLayoutProperty(l.id, "visibility", "none"); n++; } catch (e) {}
  }
  for (const m of document.querySelectorAll(".maplibregl-marker, .mk, .marker")) m.style.visibility = "hidden";
  for (const c of document.querySelectorAll("canvas:not(.maplibregl-canvas)")) c.style.visibility = "hidden";
  return n;
}

/** the percent of the picture that changes when the data layers are hidden; null when the page has no data layers to hide */
async function dataShare(page, shotA) {
  const hidden = await page.evaluate(hideData);
  if (!hidden) return hidden === 0 ? 0 : null;
  await page.waitForTimeout(1500);
  await page.evaluate(() => new Promise((res) => { const m = Earthdar.map, stop = setTimeout(res, 6000); (function chk() { if (m.loaded()) { clearTimeout(stop); res(); } else setTimeout(chk, 200); })(); })).catch(() => {});
  const shotB = await page.screenshot({ type: "png" });
  const a = await sharp(shotA).raw().toBuffer({ resolveWithObject: true }), b = await sharp(shotB).raw().toBuffer({ resolveWithObject: true });
  if (a.info.width !== b.info.width || a.info.height !== b.info.height) return null;
  const ch = a.info.channels, n = a.info.width * a.info.height; let changed = 0;
  for (let i = 0; i < n; i++) { const o = i * ch; if (Math.abs(a.data[o] - b.data[o]) > 14 || Math.abs(a.data[o + 1] - b.data[o + 1]) > 14 || Math.abs(a.data[o + 2] - b.data[o + 2]) > 14) changed++; }
  return Math.round(changed / n * 10000) / 100;
}

/** one try: load the page, wait, photograph, measure. Returns { shot, share, hasMap } */
async function shoot(browser, p, wait) {
  const page = await browser.newPage({ viewport: { width: 1200, height: 630 }, deviceScaleFactor: 1 });
  try {
    // the picture is the map alone: no top bar, layer strip or page text, so the map fills the whole frame from the start
    await page.addInitScript(() => {
      const s = document.createElement("style");
      s.textContent = ".bar,.strip,.below,.noscript{display:none!important} :root{--bar:0px!important} html,body{height:100%!important;overflow:hidden!important} .stage{height:100vh!important}";
      const add = () => document.documentElement.appendChild(s);
      if (document.documentElement) add();
      else new MutationObserver((_, o) => { if (document.documentElement) { add(); o.disconnect(); } }).observe(document, { childList: true });
    });
    if (live) await page.route(/\/(data|api)\//, async (route) => { const u = new URL(route.request().url()); if (u.hostname !== "localhost") return route.continue(); try { await route.fulfill({ response: await route.fetch({ url: "https://earthdar.com" + u.pathname + u.search }) }); } catch (e) { await route.abort(); } });
    await page.goto(base + "/" + p.slug + "?og=1", { waitUntil: "load", timeout: 45000 });
    const hasMap = await page.waitForFunction(() => window.Earthdar && Earthdar.map, null, { timeout: 12000 }).then(() => true, () => false);
    if (!hasMap) {   // a page without the shared map (the satellite pass pages): the picture is the page itself
      await page.waitForTimeout(4000);
      return { shot: await page.screenshot({ type: "png" }), share: null, hasMap: false };
    }
    await page.evaluate(() => new Promise((res) => { const m = Earthdar.map, stop = setTimeout(res, 30000); (function chk() { if (m.loaded() && !m.isMoving()) { clearTimeout(stop); res(); } else setTimeout(chk, 300); })(); }));
    // close the side panel (list pages open it on load) so the map is centered in the picture
    await page.keyboard.press("Escape"); await page.keyboard.press("Escape"); await page.waitForTimeout(600);
    // whole-globe views: zoom in a little so the Earth fills the picture
    await page.evaluate(() => { const m = Earthdar.map; m.resize(); m.setPadding({ top: 0, right: 0, bottom: 0, left: 0 }); if (m.getZoom() < 2.6) m.jumpTo({ zoom: m.getZoom() + 0.9 }); });
    await page.waitForTimeout(wait);   // frames, tiles and the radar smoothing arrive after the map is idle
    await page.addStyleTag({ content: HIDE });
    await page.waitForTimeout(400);
    const shot = await page.screenshot({ type: "png" });
    return { shot, share: await dataShare(page, shot).catch(() => null), hasMap: true };
  } finally { await page.close().catch(() => {}); }
}

async function save(p, shot) {
  await sharp(shot).png({ palette: true, quality: 82, compressionLevel: 9 }).toFile(path.join(og, p.slug + ".png"));
  await sharp(shot).resize(360, 189).webp({ quality: 72 }).toFile(path.join(og, "thumbs", p.slug + ".webp"));
}

const queue = [...list]; let finished = 0;
async function worker() {
  let browser = await launch(), used = 0;
  while (queue.length) {
    const p = queue.shift();
    if (used && used % 12 === 0) { await browser.close(); browser = await launch(); }   // a fresh browser now and then keeps memory low
    used++;
    const t0 = Date.now(); let best = null, tries = 0;
    try {
      for (const mult of [1, 2.5, 4]) {
        tries++;
        const r = await shoot(browser, p, extraWait * mult);
        if (!best || (r.share || 0) > (best.share || 0)) best = r;
        if (!r.hasMap || r.share == null || r.share >= minDiff) break;   // data on the picture (or a page the test cannot judge)
        if (mult !== 4) { await browser.close(); browser = await launch(); used = 0; }   // start the next try clean
      }
      const empty = best.hasMap && best.share != null && best.share < minDiff;
      const hadOld = fs.existsSync(path.join(og, "thumbs", p.slug + ".webp"));
      const keepOld = empty && hadOld && process.argv.includes("--keep-old");
      if (!keepOld) await save(p, best.shot);
      manifest[p.slug] = { share: best.share, empty: !!empty, keptOld: !!keepOld, tries, on: new Date().toISOString().slice(0, 10) };
      console.log((empty ? (keepOld ? "EMPTY-kept-old " : "EMPTY ") : "ok ") + p.slug, best.hasMap ? "data " + best.share + "%" : "(page)", Math.round((Date.now() - t0) / 1000) + "s", "tries " + tries);
    } catch (e) { console.log("FAIL", p.slug, String(e.message).slice(0, 100)); manifest[p.slug] = Object.assign({}, manifest[p.slug], { fail: String(e.message).slice(0, 100) }); }
    finished++;
  }
  await browser.close();
}
await Promise.all(Array.from({ length: par }, worker));
fs.writeFileSync(manifestFile, JSON.stringify(manifest, null, 1) + "\n");
if (fs.existsSync(path.join(og, "radar.png"))) for (const f of ["index.png", "default.png"]) fs.copyFileSync(path.join(og, "radar.png"), path.join(og, f));
console.log("done", finished);
