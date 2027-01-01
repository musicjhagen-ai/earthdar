// Visits every map page of the live site (or a dev server) and writes what a visitor sees, as JSON (one file per page) plus a small screenshot, for the map audit.
//   node tools/map-audit.mjs [--base=https://earthdar.com] [--out=<folder>] [--only=slug,slug] [--cut: pages that are not out yet too] [--cat=hazards] [--wait=7000] [--par=3] [--phone] [--overlap]
// Needs Playwright from ../webedit/node_modules with the installed Microsoft Edge (as tools/og-images.mjs does). Read-only: nothing is clicked or changed.
// Per page: title, h1, the layers the page opens with and its extras, the layer list rows, every control of the bottom bar (filter groups with their options,
// range sliders, selects, timeline), the legend text, notices, the active base map, how many features each GeoJSON source holds, the side list, console
// errors and failed requests. A reviewer reads the JSON next to <slug>.jpg.
import fs from "node:fs";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { PAGES, ALL_PAGES } from "../src/catalog.js";

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), "..");
const require = createRequire(path.join(root, "package.json"));
const { chromium } = require(path.join(root, "../webedit/node_modules/playwright"));
const arg = (k) => (process.argv.find((a) => a.startsWith("--" + k + "=")) || "").split("=").slice(1).join("=");
const base = arg("base") || "https://earthdar.com", out = arg("out") || path.join(root, "research/audit"), wait = Number(arg("wait")) || 7000, par = Number(arg("par")) || 3;
const overlapSrc = process.argv.includes("--overlap") ? fs.readFileSync(path.join(root, "../tools/overlap-check.js"), "utf8") : null;   // --overlap: also run Joe's overlap check (tools/overlap-check.js) in every page: overlaps, spills, sideways scroll
const only = arg("only") ? arg("only").split(",") : null, cat = arg("cat") || null, phone = process.argv.includes("--phone");
const list = (process.argv.includes("--cut") ? ALL_PAGES : PAGES).filter((p) => (!only || only.includes(p.slug)) && (!cat || p.cat === cat) && !p.tool);
fs.mkdirSync(out, { recursive: true });

/** runs in the page */
function read() {
  const q = (s, r = document) => r.querySelector(s), qa = (s, r = document) => [...r.querySelectorAll(s)];
  const vis = (e) => !!(e && (e.offsetWidth || e.offsetHeight || e.getClientRects().length) && getComputedStyle(e).visibility !== "hidden");
  const txt = (e) => (e ? (e.innerText || "").replace(/\s+/g, " ").trim() : "");
  const E = window.Earthdar || {}, map = E.map, o = { h1: txt(q("h1")), title: document.title };
  o.page = E.page ? { layers: E.page.layers, extras: E.page.extras, view: E.page.view, params: E.page.params ? Object.keys(E.page.params) : [], base: E.page.base || null } : null;
  o.layerRows = qa("#layers button, #layers label, #layers select, #layers summary").filter(vis).map((e) => ({ tag: e.tagName.toLowerCase(), text: txt(e).slice(0, 60), pressed: e.getAttribute("aria-pressed") || (e.checked ? "checked" : null) })).slice(0, 60);
  o.layersText = txt(q("#layers")).slice(0, 400);
  o.groups = qa("#bar .tabs[data-g], #legend .tabs[data-g], #layers .tabs[data-g]").filter(vis).map((g) => ({ g: g.dataset.g, label: g.getAttribute("aria-label") || g.title || "", options: qa("button", g).map((b) => txt(b) + (b.getAttribute("aria-pressed") === "true" ? "*" : "")) }));
  o.otherTabs = qa("#bar .tabs:not([data-g]) button, #legend .tabs:not([data-g]) button, #legend button").filter(vis).map((b) => txt(b) + (b.getAttribute("aria-pressed") === "true" ? "*" : "")).slice(0, 30);
  o.ranges = qa("#bar input[type=range], #legend input[type=range], #layers input[type=range], #panel input[type=range]").filter((e) => vis(e) || true).map((e) => ({ label: e.getAttribute("aria-label") || e.title || "", min: e.min, max: e.max, value: e.value, where: e.closest("#bar") ? "bar" : e.closest("#layers") ? "layers" : e.closest("#panel") ? "panel" : "legend" }));
  o.selects = qa("#bar select, #legend select, #layers select, #panel select").map((e) => ({ label: e.getAttribute("aria-label") || e.title || "", options: qa("option", e).map((x) => txt(x)).slice(0, 12) }));
  o.timeline = vis(q("#bar .slot-time")) && !!txt(q("#bar .slot-time"));
  o.timelineText = txt(q("#bar .slot-time")).slice(0, 80);
  o.legend = txt(q("#legend")).slice(0, 200);
  o.notice = txt(q("#notice")).slice(0, 200);
  o.bar = txt(q("#bar")).slice(0, 300);
  o.panel = txt(q("#panel")).slice(0, 300);
  o.mapControls = qa(".maplibregl-ctrl-top-right button, .maplibregl-ctrl-bottom-right button, #map ~ * .ctl button").filter(vis).map((b) => b.title || b.getAttribute("aria-label") || txt(b)).filter(Boolean).slice(0, 20);
  o.sources = [];
  if (map && map.getStyle) {
    const st = map.getStyle();
    o.style = st.name || null;
    for (const [id, s] of Object.entries(st.sources || {})) {
      if (id === "openmaptiles" || id === "ed-satellite" || /^ed-sat/.test(id)) continue;
      let n = null; if (s.type === "geojson") { try { n = map.querySourceFeatures(id).length; } catch (e) { n = null; } }
      o.sources.push({ id, type: s.type, n });
    }
    o.nLayers = (st.layers || []).length;
    try { o.base = window.EarthdarBase ? window.EarthdarBase.current() : null; o.dark = !!(window.EarthdarBase && window.EarthdarBase.isDark()); } catch (e) {}
  }
  o.baseButtons = qa(".maplibregl-ctrl button, .ctl button, [data-base]").filter((b) => /map|light|dark|satellite|streets|bright/i.test(txt(b) + (b.title || "")) && b.getAttribute("aria-pressed") != null).map((b) => (b.title || txt(b)) + (b.getAttribute("aria-pressed") === "true" ? "*" : ""));
  o.globe = E.isGlobe ? E.isGlobe() : null;
  o.related = qa("#related a").length;
  o.adSlots = qa(".ad-slot, ins.adsbygoogle").length;
  return o;
}

async function visit(browser, p) {
  const ctx = await browser.newContext({ viewport: phone ? { width: 375, height: 812 } : { width: 1400, height: 900 }, deviceScaleFactor: 1 });
  const page = await ctx.newPage();
  const errs = [], bad = [];
  page.on("console", (m) => { if (m.type() === "error") errs.push(m.text().slice(0, 200)); });
  page.on("pageerror", (e) => errs.push("pageerror: " + String(e).slice(0, 200)));
  page.on("response", (r) => { const s = r.status(); if (s >= 400) { const u = new URL(r.url()); bad.push(s + " " + u.host + u.pathname.slice(0, 80)); } });
  page.on("requestfailed", (r) => { try { const u = new URL(r.url()); bad.push("FAIL " + u.host + u.pathname.slice(0, 80)); } catch (e) {} });
  const t0 = Date.now(); let res = { slug: p.slug, cat: p.cat, url: base + "/" + p.slug };
  try {
    await page.goto(base + "/" + p.slug, { waitUntil: "load", timeout: 45000 });
    await page.waitForFunction(() => window.Earthdar && Earthdar.map && Earthdar.map.loaded && Earthdar.map.loaded(), null, { timeout: 25000 }).catch(() => {});
    await page.waitForTimeout(wait);
    Object.assign(res, await page.evaluate(read));
    if (overlapSrc) res.overlap = await page.evaluate(overlapSrc + ";window.overlapCheck()").catch((e) => ["check failed: " + String(e).slice(0, 100)]);
    await page.screenshot({ path: path.join(out, p.slug + (phone ? ".phone" : "") + ".jpg"), type: "jpeg", quality: 55 });
  } catch (e) { res.error = String(e).slice(0, 300); }
  res.errors = [...new Set(errs)].slice(0, 8); res.bad = [...new Set(bad)].filter((x) => !/googlesyndication|google|doubleclick|cloudflareinsights|gstatic/.test(x)).slice(0, 12); res.ms = Date.now() - t0;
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
fs.writeFileSync(path.join(out, "_all.json"), JSON.stringify(results, null, 1));
console.log("done", results.length, "pages ->", out);
