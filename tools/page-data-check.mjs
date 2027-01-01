// Does every page on the home page show data? Visits every catalog page of the live site (or a dev server) and records the evidence, one JSON and one screenshot per page.
//   node tools/page-data-check.mjs [--base=https://earthdar.com] [--out=<folder>] [--only=slug,slug] [--cut: pages that are not out yet too] [--cat=hazards] [--wait=8000] [--par=3] [--phone] [--no-diff]
// Then: node tools/page-data-report.mjs <folder>   (classifies every page, writes REPORT.md and contact sheets of the screenshots).
// Needs Playwright from ../webedit/node_modules with the installed Microsoft Edge (as tools/map-audit.mjs does). Read-only: nothing is clicked or changed.
// Per page: the status of the page; every /data/ and /api/ answer with its status, size and how many items it holds (0 = empty); GeoJSON features in view; the notice, legend, bottom
// bar and side panel text; failed requests and console errors; and the DIFF TEST: every layer that is not the base map is hidden and the map is photographed again, so
// "how much of the picture is data" is a number (0 = the data layers draw nothing in this view).
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { PAGES, ALL_PAGES } from "../src/catalog.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "package.json"));
const { chromium } = require(path.join(root, "../webedit/node_modules/playwright"));
const sharp = require("sharp");
const arg = (k) => (process.argv.find((a) => a.startsWith("--" + k + "=")) || "").split("=").slice(1).join("=");
const base = arg("base") || "https://earthdar.com", wait = Number(arg("wait")) || 8000, par = Number(arg("par")) || 3, phone = process.argv.includes("--phone"), doDiff = !process.argv.includes("--no-diff");
const out = arg("out") || path.join(root, "research/audit/pages-" + new Date().toISOString().slice(0, 10));
const only = arg("only") ? arg("only").split(",") : null, cat = arg("cat") || null;
const list = (process.argv.includes("--cut") ? ALL_PAGES : PAGES).filter((p) => (!only || only.includes(p.slug)) && (!cat || p.cat === cat));
fs.mkdirSync(out, { recursive: true });

/** how many items a JSON answer holds: a list's length, the features of a collection, else the largest list inside it, else the number of keys */
function countItems(j) {
  if (Array.isArray(j)) return j.length;
  if (j && typeof j === "object") {
    if (Array.isArray(j.features)) return j.features.length;
    let best = -1;
    for (const v of Object.values(j)) { if (Array.isArray(v)) best = Math.max(best, v.length); else if (v && typeof v === "object") { if (Array.isArray(v.features)) best = Math.max(best, v.features.length); } }
    return best >= 0 ? best : Object.keys(j).length;
  }
  return j == null ? 0 : 1;
}

/** runs in the page: what a visitor sees */
function read() {
  const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
  const vis = (e) => !!(e && (e.offsetWidth || e.offsetHeight || e.getClientRects().length) && getComputedStyle(e).visibility !== "hidden");
  const txt = (e) => (e ? (e.innerText || "").replace(/\s+/g, " ").trim() : "");
  const E = window.Earthdar || {}, map = E.map, o = { h1: txt(q("h1")), title: document.title, hasMap: !!(map && map.getStyle) };
  o.layers = E.page ? E.page.layers : null; o.extras = E.page ? E.page.extras : null;
  o.notice = vis(q("#notice")) ? txt(q("#notice")).slice(0, 240) : "";
  o.legend = vis(q("#legend")) ? txt(q("#legend")).slice(0, 240) : "";
  o.bar = vis(q("#bar")) ? txt(q("#bar")).slice(0, 300) : "";
  o.panel = vis(q("#panel")) ? txt(q("#panel")).slice(0, 400) : "";
  o.panelRows = qa("#panel li, #panel .row, #panel tr, #panel .item").length;
  o.layersText = txt(q("#layers")).slice(0, 300);
  o.bodyText = txt(q("main") || document.body).slice(0, 300);
  o.mainRows = qa("main table tr, main li, main .tile, main .card").length;
  if (map && map.getStyle) {
    const st = map.getStyle(), B = window.EarthdarBase, isBase = (l) => { try { return B ? B.isBaseLayer(l) : false; } catch (e) { return false; } };
    o.loaded = map.loaded(); o.zoom = Math.round(map.getZoom() * 10) / 10; o.center = map.getCenter().toArray().map((x) => Math.round(x * 10) / 10);
    const data = (st.layers || []).filter((l) => l.type !== "background" && !isBase(l));
    o.dataLayers = data.length; o.customLayers = data.filter((l) => l.type === "custom").length;
    o.dataTypes = [...new Set(data.map((l) => l.type))];
    o.sources = [];
    for (const [id, s] of Object.entries(st.sources || {})) {
      if (B && B.sources().has(id)) continue;
      if (/^gfs-attr-|-sel$|-hl$/.test(id)) continue;   // click helpers, empty by design
      let n = null; if (s.type === "geojson") { try { n = map.querySourceFeatures(id).length; } catch (e) { n = null; } }
      o.sources.push({ id, type: s.type, n });
    }
    o.canvases = qa("canvas").filter((c) => !c.classList.contains("maplibregl-canvas") && vis(c)).length;
  }
  o.markers = qa(".maplibregl-marker, .mk, .marker").filter(vis).length;
  return o;
}

/** runs in the page: hide every layer that is not the base map; returns what was hidden so it can be shown again */
function hideData() {
  const E = window.Earthdar, map = E && E.map, B = window.EarthdarBase; if (!map || !map.getStyle) return null;
  const hid = [];
  for (const l of map.getStyle().layers || []) {
    let base = false; try { base = B ? B.isBaseLayer(l) : false; } catch (e) {}
    if (base || l.type === "background") continue;
    try { map.setLayoutProperty(l.id, "visibility", "none"); hid.push(l.id); } catch (e) {}
  }
  for (const m of document.querySelectorAll(".maplibregl-marker, .mk, .marker")) m.style.visibility = "hidden";
  for (const c of document.querySelectorAll("canvas:not(.maplibregl-canvas)")) c.style.visibility = "hidden";
  return hid.length;
}

/** the share of the map's pixels that change when the data layers are hidden (0 to 100) */
async function diffTest(page) {
  const clip = await page.evaluate(() => { const c = window.Earthdar && Earthdar.map && Earthdar.map.getContainer(); if (!c) return null; const r = c.getBoundingClientRect(); return { x: Math.max(0, Math.round(r.left)), y: Math.max(0, Math.round(r.top)), width: Math.round(Math.min(r.width, innerWidth)), height: Math.round(Math.min(r.height, innerHeight)) }; });
  if (!clip || clip.width < 50 || clip.height < 50) return null;
  const a = await page.screenshot({ type: "png", clip });
  const hidden = await page.evaluate(hideData);
  await page.waitForTimeout(1500);
  await page.evaluate(() => new Promise((res) => { const m = Earthdar.map, stop = setTimeout(res, 6000); (function chk() { if (m.loaded()) { clearTimeout(stop); res(); } else setTimeout(chk, 200); })(); })).catch(() => {});
  const b = await page.screenshot({ type: "png", clip });
  const ra = await sharp(a).raw().toBuffer({ resolveWithObject: true }), rb = await sharp(b).raw().toBuffer({ resolveWithObject: true });
  const ch = ra.info.channels, n = ra.info.width * ra.info.height; let changed = 0;
  if (ra.info.width !== rb.info.width || ra.info.height !== rb.info.height) return { hidden, diffPct: null };
  for (let i = 0; i < n; i++) { const o = i * ch; if (Math.abs(ra.data[o] - rb.data[o]) > 14 || Math.abs(ra.data[o + 1] - rb.data[o + 1]) > 14 || Math.abs(ra.data[o + 2] - rb.data[o + 2]) > 14) changed++; }
  return { hidden, diffPct: Math.round(changed / n * 10000) / 100 };
}

async function visit(browser, p) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 375, height: 812 } : { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [], bad = [], answers = [], pending = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
  page.on("pageerror", (e) => errs.push("pageerror: " + String(e).slice(0, 200)));
  page.on("requestfailed", (r) => { try { const u = new URL(r.url()); bad.push("FAIL " + u.host + u.pathname.slice(0, 90)); } catch (e) {} });
  page.on("response", (r) => {
    let u; try { u = new URL(r.url()); } catch (e) { return; }
    const s = r.status();
    if (s >= 400) bad.push(s + " " + u.host + u.pathname.slice(0, 90));
    if (u.host.endsWith("earthdar.com") && /^\/(data|api)\//.test(u.pathname)) {
      const rec = { url: u.pathname + (u.search ? u.search.slice(0, 40) : ""), status: s };
      answers.push(rec);
      if (s < 400 && /json/i.test(r.headers()["content-type"] || "")) pending.push(r.text().then((t) => { rec.bytes = t.length; if (t.length < 4e6) { try { rec.n = countItems(JSON.parse(t)); } catch (e) { rec.n = null; } } }).catch(() => {}));
    }
  });
  const t0 = Date.now(); const res = { slug: p.slug, cat: p.cat, tool: !!p.tool, url: base + "/" + p.slug };
  try {
    const nav = await page.goto(base + "/" + p.slug, { waitUntil: "load", timeout: 45000 });
    res.status = nav ? nav.status() : null;
    await page.waitForFunction(() => window.Earthdar && Earthdar.map && Earthdar.map.loaded && Earthdar.map.loaded(), null, { timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(wait);
    Object.assign(res, await page.evaluate(read));
    await page.screenshot({ path: path.join(out, p.slug + (phone ? ".phone" : "") + ".jpg"), type: "jpeg", quality: 60 });
    if (doDiff && res.hasMap && res.dataLayers) res.diff = await diffTest(page).catch((e) => ({ error: String(e).slice(0, 100) }));
  } catch (e) { res.error = String(e).slice(0, 300); }
  await Promise.allSettled(pending);
  res.answers = answers.slice(0, 40);
  res.errors = [...new Set(errs)].slice(0, 8);
  res.bad = [...new Set(bad)].filter((x) => !/googlesyndication|google|doubleclick|cloudflareinsights|gstatic|openfreemap/.test(x)).slice(0, 12);
  res.ms = Date.now() - t0;
  fs.writeFileSync(path.join(out, p.slug + (phone ? ".phone" : "") + ".json"), JSON.stringify(res, null, 1));
  await ctx.close();
  return res;
}

const browser = await chromium.launch({ channel: "msedge", args: ["--enable-unsafe-swiftshader", "--ignore-gpu-blocklist"] });
let i = 0, done = 0; const results = [];
async function worker() {
  while (i < list.length) { const p = list[i++]; const r = await visit(browser, p); results.push(r); done++; if (done % 10 === 0 || done === list.length) console.log(done + "/" + list.length, p.slug, r.error ? "ERROR " + r.error : ""); }
}
await Promise.all(Array.from({ length: par }, worker));
await browser.close();
results.sort((a, b) => a.slug.localeCompare(b.slug));
fs.writeFileSync(path.join(out, "_all.json"), JSON.stringify(results, null, 1));
console.log("done", results.length, "pages ->", out);
