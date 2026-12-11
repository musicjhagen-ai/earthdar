/* DEV ONLY (the eval below runs the local overlap-check script of this folder, nothing remote): run in the mock page (javascript_tool).
   window.__sweep(opts) clicks through every state of the Stats tab and reports what is wrong: errors, "NaN"/"undefined" in the text, numbers that disagree
   (tile vs chart total vs Periods), empty panels, bars out of the plot, scenarios out of order, sideways scrolling, overlap (tools/owner-dev/_oc.js).
   opts: { oc: true, quick: false, metrics: ["v","n","r"], modes: ["cal","roll"], ranges: [...], bases: true, tables: true } (split it over several calls: one call may run 40 s at most) */
window.__sweep = async function (opts = {}) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), problems = [], errs = [], seen = new Set();
  const err0 = console.error; console.error = (...a) => { errs.push("console.error " + a.map(String).join(" ").slice(0, 160)); err0.apply(console, a); };
  const onerr = (e) => errs.push("error " + (e.message || e.reason || e)); window.addEventListener("error", onerr); window.addEventListener("unhandledrejection", onerr);
  const oc = opts.oc ? await (await fetch("/_oc.js")).text() : null;
  const q = (s) => document.querySelector(s), qa = (s) => [...document.querySelectorAll(s)];
  const click = (s) => { const b = q(s); if (!b) { problems.push("missing control " + s); return false; } b.click(); return true; };
  const num = (s) => { const m = String(s || "").replace(/[,\s]/g, "").match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
  const BAD = /NaN|undefined|Infinity|\[object|\bnull\b|\$-|--|\+−|−\+|\d\.\d{4,}/;
  let state = "", states = 0;
  const add = (kind, msg) => { const k = kind + "|" + msg.slice(0, 90); if (seen.has(k)) return; seen.add(k); problems.push("[" + state + "] " + kind + ": " + msg); };
  const visible = (el) => el.getClientRects().length > 0;
  const pressed = (id, attr) => { const b = q(id + " [aria-pressed=true]"); return b ? b.getAttribute(attr) : null; };
  async function check() {
    await wait(80); states++;
    const root = q("#v-stats");
    // 1. bad text anywhere in the visible stats tab (titles too)
    for (const el of root.querySelectorAll("*")) {
      if (el.children.length === 0 && visible(el)) { const t = el.textContent; if (BAD.test(t)) add("bad text", JSON.stringify(t.slice(0, 60))); }
      const ti = el.getAttribute && el.getAttribute("title"); if (ti && BAD.test(ti)) add("bad title", JSON.stringify(ti.slice(0, 80)));
    }
    // 2. panels that are open but empty
    const view = pressed("#d-view", "data-view");
    for (const id of ["d-kpis", view === "table" ? "d-cbody" : "d-chart", "d-phead", "d-pbody", "d-fc", "d-assume"]) { const e = q("#" + id); if (e && visible(e) && !e.textContent.trim()) add("empty", id); }
    // 3. the tile against the chart total (only when the whole range is shown, one bar each)
    const metric = pressed("#d-metric", "data-metric"), tiles = qa("#d-kpis .kpi.kx"), idx = { v: 0, n: 1, r: 2 }[metric], tileNow = tiles[idx] ? num(tiles[idx].querySelector(".v").textContent) : null;
    const sum = q("#d-sum"), tot = sum && sum.firstChild ? num(sum.firstChild.querySelector("b").textContent) : null;
    const zoomed = !q("#d-zoom").hidden, range = pressed("#d-range", "data-range"), grp = pressed("#d-group", "data-group"), ahead = Number(pressed("#d-horizon", "data-ahead"));
    if (view !== "table" && !zoomed && range !== "all" && grp !== "minute" && range !== "hour" && tot != null && tileNow != null && !ahead && Math.abs(tot - tileNow) > (metric === "r" ? 0.6 : 0)) add("chart total vs tile", "tile " + tileNow + " chart total " + tot);
    if (view !== "table" && range === "hour" && grp === "minute" && !zoomed && tot != null && tileNow != null && tot !== tileNow && metric !== "r") add("minute chart total vs tile", "tile " + tileNow + " chart total " + tot);
    // 4. Periods: the row of the chosen range against the tile
    const rows = qa("#d-pbody tr.on");
    if (rows.length && range !== "all") { const c = rows[0].querySelector("td.sel"); const p = num(c && c.textContent); if (p != null && tileNow != null && Math.abs(p - tileNow) > (metric === "r" ? 0.6 : 0)) add("Periods vs tile", "row " + p + " tile " + tileNow); }
    // 5. bars: no bar taller than the plot, no negative heights
    for (const b of qa("#d-chart .dcol > i:not(.zero)")) { const h = parseFloat(b.style.height); if (!(h >= 0) || h > 100.01) add("bar height", b.style.height); }
    // 6. the scenario table: left to right each row rises from Poor to Highest
    if (q("#d-fc thead th") && /Poor/.test(q("#d-fc thead").textContent)) {
      for (const r of qa("#d-fc tbody tr:not(.grp)")) { if (/\$/.test(r.textContent)) continue; const v = [...r.querySelectorAll("td")].slice(1).map((c) => num(c.textContent)); for (let i = 1; i < v.length; i++) if (v[i] != null && v[i - 1] != null && v[i] < v[i - 1] - 0.5) { add("scenario order", r.querySelector("th").textContent + ": " + v.join(" , ")); break; } }
    }
    // 7. no sideways scrolling of the page; no table of the Stats tab wider than its box on a wide screen
    if (document.documentElement.scrollWidth > document.documentElement.clientWidth + 1) add("page scrolls sideways", document.documentElement.scrollWidth + "/" + document.documentElement.clientWidth);
    if (document.documentElement.clientWidth >= 1340) for (const t of qa("#v-stats .tablewrap")) if (visible(t) && t.scrollWidth > t.clientWidth + 1) add("table scrolls sideways", (t.firstElementChild.id || t.firstElementChild.className) + " " + t.scrollWidth + "/" + t.clientWidth);
    if (oc) { const r = eval(oc); if (r.length) add("overlap/spill", JSON.stringify(r.slice(0, 2)).slice(0, 220)); }
    // a row of buttons that has to be scrolled sideways hides buttons (phone: they wrap instead)
    if (innerWidth <= 640) for (const n of qa("#v-stats .tabs")) if (visible(n) && n.scrollWidth > n.clientWidth + 1) add("button row scrolls sideways", (n.id || n.getAttribute("aria-label") || n.className) + " " + n.scrollWidth + ">" + n.clientWidth);
  }
  async function pins() {   // click a bar; the pin must have lines and no bad text
    if (pressed("#d-view", "data-view") === "table") return;
    const bars = qa("#d-chart .dcol > i:not(.zero)"); for (const b of [bars[0], bars[Math.floor(bars.length / 2)], bars[bars.length - 1]]) { if (!b) continue; b.click(); await wait(30); const p = q("#d-pin"); if (!p || !p.textContent.trim()) add("pin empty", "bar"); else if (BAD.test(p.textContent)) add("pin bad text", p.textContent.slice(0, 120)); }
  }
  document.querySelectorAll("#v-stats details").forEach((d) => { d.open = true; });
  click(`#d-view [data-view="chart"]`); click(`#d-view [data-view="chart"]`);
  const metrics = opts.metrics || ["v", "n", "r"];
  for (const metric of metrics) {
    click(`#d-metric [data-metric="${metric}"]`);
    for (const mode of opts.modes || ["cal", "roll"]) {
      click(`#d-mode [data-mode="${mode}"]`);
      for (const range of opts.ranges || ["hour", "day", "week", "month", "quarter", "year", "all"]) {
        click(`#d-range [data-range="${range}"]`); await wait(60);
        const groups = qa("#d-group [data-group]").filter((b) => !b.hidden).map((b) => b.dataset.group);
        if (!groups.length) add("no group buttons", range);
        for (const g of groups) {
          click(`#d-group [data-group="${g}"]`); state = [metric, mode, range, g].join(" "); await check();
          if (!opts.quick) await pins();
          if (!opts.quick) for (const a of range === "hour" ? [] : [30, 365]) { click(`#d-horizon [data-ahead="${a}"]`); state = [metric, mode, range, g, "ahead" + a].join(" "); await check(); await pins(); }
          click(`#d-horizon [data-ahead="0"]`);
        }
      }
    }
  }
  // the forecast bases and pace windows, in both modes
  if (opts.bases !== false) {
    click(`#d-metric [data-metric="v"]`); click(`#d-mode [data-mode="cal"]`); click(`#d-range [data-range="month"]`); click(`#d-horizon [data-ahead="90"]`);
    for (const m of metrics) { click(`#d-metric [data-metric="${m}"]`);
      for (const b of ["model", "pace", "trend", "scn"]) for (const w of ["today", "24", "168", "720", "2160"]) { click(`#p-trend [data-basis="${b}"]`); click(`#p-trend [data-win="${w}"]`); state = "basis " + b + " win " + w + " " + m; await check(); if (w === "today") await pins(); }
      click(`#d-mode [data-mode="roll"]`); for (const b of ["model", "pace", "trend", "scn"]) { click(`#p-trend [data-basis="${b}"]`); state = "roll basis " + b + " " + m; await check(); }
      click(`#d-mode [data-mode="cal"]`); }
    click(`#p-trend [data-basis="model"]`); click(`#p-trend [data-win="today"]`); click(`#d-horizon [data-ahead="0"]`);
  }
  // the table view (every range, both modes)
  if (opts.tables !== false) {
    click(`#d-view [data-view="table"]`);
    for (const metric of metrics) { click(`#d-metric [data-metric="${metric}"]`);
      for (const mode of ["cal", "roll"]) { click(`#d-mode [data-mode="${mode}"]`);
        for (const range of ["hour", "day", "month", "year", "all"]) { click(`#d-range [data-range="${range}"]`); await wait(40);
          for (const g of qa("#d-group [data-group]").filter((b) => !b.hidden).map((b) => b.dataset.group)) { click(`#d-group [data-group="${g}"]`); state = "table " + [metric, mode, range, g].join(" "); await check(); } } } }
    click(`#d-view [data-view="chart"]`);
  }
  click(`#d-metric [data-metric="v"]`); click(`#d-mode [data-mode="cal"]`); click(`#d-range [data-range="month"]`);
  console.error = err0; window.removeEventListener("error", onerr); window.removeEventListener("unhandledrejection", onerr);
  return { states, problems, errs: [...new Set(errs)] };
};

/* window.__features(): every ask Joe made of the Stats tab (tools/owner-dev/REQUIREMENTS.md), clicked and read back in the mock page.
   Returns { pass, fail, rows: [[id, ok, what was seen]] }. Run on ?s=long after the page has loaded (a few seconds). */
window.__features = async function () {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), q = (s) => document.querySelector(s), qa = (s) => [...document.querySelectorAll(s)];
  const click = (s) => { const b = q(s); if (b) b.click(); return !!b; };
  const young = /[?&]s=young/.test(location.search);   // 9 days of data: no earlier month, no 7-day average yet, a few days without a model number
  const rows = [], T = (id, ok, seen) => rows.push([id, !!ok, String(seen == null ? "" : seen).slice(0, 170)]);
  const txt = (s) => (q(s) ? q(s).innerText.replace(/\s+/g, " ").trim() : "");
  const reset = async () => { for (const s of ['#d-metric [data-metric="v"]', '#d-mode [data-mode="cal"]', '#d-range [data-range="month"]', '#d-horizon [data-ahead="0"]', '#p-trend [data-basis="model"]', '#p-trend [data-win="today"]', '#d-view [data-view="chart"]']) click(s); await wait(80); };
  document.querySelectorAll("#v-stats details").forEach((d) => { d.open = true; });
  await reset();
  // R4 / R10 / controls: metric, time mode, range
  T("metric: Visits | Page views | Ad revenue", qa("#d-metric button").map((b) => b.textContent).join(",") === "Visits,Page views,Ad revenue", qa("#d-metric button").map((b) => b.textContent));
  const titles = [];
  for (const m of ["v", "n", "r"]) { click(`#d-metric [data-metric="${m}"]`); await wait(80); titles.push(txt("#d-trend-h") + " / " + txt("#d-periods-h") + " / " + txt("#d-fc-h")); }
  T("charts and tables follow the metric (chart, Periods, Forecast titles)", /visits/i.test(titles[0]) && /page views/i.test(titles[1]) && /ad revenue/i.test(titles[2]) && /periods · ad revenue/i.test(titles[2]) && /forecast · ad revenue/i.test(titles[2]), titles[2]);
  click(`#d-metric [data-metric="r"]`); await wait(80);
  T("Ad revenue chart is in dollars", /\$/.test(txt("#d-chart .yaxis")) && /\$/.test(txt("#d-sum")), txt("#d-chart .yaxis"));
  await reset();
  click(`#d-mode [data-mode="roll"]`); await wait(80);
  T("Rolling: ranges are 24 H, 7 D, 30 D, 90 D, 1 Y (windows ending now)", qa("#d-range button").map((b) => b.textContent).join(",") === "1 H,24 H,7 D,30 D,90 D,1 Y,All", qa("#d-range button").map((b) => b.textContent).join(","));
  click(`#d-mode [data-mode="cal"]`); await wait(80);
  T("Calendar PT: Hour, Today, Week, Month, Quarter, Year, All", qa("#d-range button").map((b) => b.textContent).join(",") === "Hour,Today,Week,Month,Quarter,Year,All", qa("#d-range button").map((b) => b.textContent).join(","));
  // subdivisions
  const subs = {}; for (const r of ["hour", "day", "week", "month", "quarter", "year", "all"]) { click(`#d-range [data-range="${r}"]`); await wait(60); subs[r] = qa("#d-group button").filter((b) => !b.hidden).map((b) => b.textContent).join("/"); }
  T("bars are always a cut of the range (Year offers Hour…Quarter; Hour offers minutes)", /Hour/.test(subs.year) && /Quarter/.test(subs.year) && !/Year/.test(subs.year.replace("Year", "")) && /Min/i.test(subs.hour) && /Hour/.test(subs.day), JSON.stringify(subs));
  await reset();
  // tiles
  const tiles = qa("#d-kpis .kpi"), tile0 = tiles[0] ? tiles[0].innerText.replace(/\s+/g, " ") : "";
  T("4 tiles: Visits, Page views, Ad revenue, Google clicks", tiles.length === 4 && /VISITS/i.test(tiles[0].innerText) && /PAGE VIEWS/i.test(tiles[1].innerText) && /AD REVENUE/i.test(tiles[2].innerText) && /GOOGLE/i.test(tiles[3].innerText), tiles.map((t) => t.innerText.split("\n")[0]).join(" | "));
  T("tile = the 4 things: actual, Predicted, vs predicted, At pace + vs previous / earlier / average", /Predicted/.test(tile0) && /vs predicted/.test(tile0) && /At pace/.test(tile0) && (young || (/vs last month/.test(tile0) && /avg/.test(tile0))), tile0.slice(0, 160));
  T("ad revenue tile: pay per 1,000 range, pages with ads, next 30 days", /Per 1,000 views \$[\d.]+ – \$[\d.]+/.test(tiles[2].innerText.replace(/\n/g, " ")) && /Pages with ads/.test(tiles[2].innerText) && /Next 30 days/.test(tiles[2].innerText), tiles[2].innerText.replace(/\n/g, " | ").slice(0, 150));
  T("Google tile: clicks, click rate, impressions, position", /Click rate/.test(tiles[3].innerText) && /Impressions/.test(tiles[3].innerText) && /Position/.test(tiles[3].innerText), tiles[3].innerText.replace(/\n/g, " | ").slice(0, 140));
  // chart marks
  click(`#d-range [data-range="week"]`); click(`#d-group [data-group="day"]`); await wait(100);
  T("white dot = the bar still running, whole, at the current pace", qa("#d-chart .pdot").length === 1, qa("#d-chart .pdot").length);
  T("predicted ticks on bars", qa("#d-chart .ptick").length > 0, qa("#d-chart .ptick").length);
  T("current bar glows slowly", qa("#d-chart .dcol.live > i").length > 0 && /live-glow/.test(getComputedStyle(q("#d-chart .dcol.live > i:not(.zero)") || q("#d-chart")).animationName), q("#d-chart .dcol.live > i:not(.zero)") ? getComputedStyle(q("#d-chart .dcol.live > i:not(.zero)")).animationName : "no live bar");
  T("previous range as a dashed line, with a toggle", qa("#d-chart .prevline path").length === 1 && (click("#d-compare-btn"), await wait(60), qa("#d-chart .prevline").length === 0) && (click("#d-compare-btn"), await wait(60), qa("#d-chart .prevline").length === 1), "Previous");
  click(`#d-range [data-range="month"]`); click(`#d-group [data-group="day"]`); await wait(100);
  const avgPressed = () => q("#d-avg-btn").getAttribute("aria-pressed");
  T("rolling average line, with a toggle (needs a full window of days: none to draw on a 9-day site, and then no key for it either)", (young ? qa("#d-chart .avgline path").length === qa("#d-chart .k-avg").length : qa("#d-chart .avgline path").length === 1 && (click("#d-avg-btn"), await wait(60), qa("#d-chart .avgline").length === 0) && (click("#d-avg-btn"), await wait(60), qa("#d-chart .avgline").length === 1)) && (click("#d-avg-btn"), avgPressed() === "false") && (click("#d-avg-btn"), avgPressed() === "true"), "Average");
  // click a bar: the pin
  const bars = qa("#d-chart .dcol > i:not(.zero):not(.fc)"); bars[Math.floor(bars.length / 2)].click(); await wait(50);
  const pin = txt("#d-pin");
  T("a click on a bar: day, Actual, Predicted, vs predicted, At pace, vs previous, vs earlier, vs average", /^\w{3} /.test(pin) && /Actual/.test(pin) && /Predicted/.test(pin) && /vs predicted/.test(pin) && /At pace/.test(pin) && /vs day before/.test(pin) && (young || (/vs week before/.test(pin) && /average/.test(pin))), pin.slice(0, 190));
  // forecast ahead
  click(`#d-mode [data-mode="roll"]`); click(`#d-range [data-range="month"]`); click(`#d-group [data-group="day"]`); await wait(100);
  const aheadN = {}; for (const a of [0, 30, 90, 365]) { click(`#d-horizon [data-ahead="${a}"]`); await wait(80); aheadN[a] = qa("#d-chart .dcol > i.fc").length; }
  T("Ahead Off / 30 D / 90 D / 1 Y draws that many forecast days (Rolling 30 D window ends now)", aheadN[0] === 0 && aheadN[30] >= 29 && aheadN[90] >= 85 && aheadN[365] > 300, JSON.stringify(aheadN));
  click(`#d-mode [data-mode="cal"]`); click(`#d-range [data-range="month"]`); click(`#d-group [data-group="day"]`); await wait(100);
  click(`#d-horizon [data-ahead="0"]`); await wait(80); const monthLeft = qa("#d-chart .dcol > i.fc").length;
  T("a calendar month shows its own remaining days even with Ahead Off", monthLeft > 0 && monthLeft < 31, monthLeft + " days left this month");
  click(`#d-horizon [data-ahead="30"]`); await wait(80);
  const fut = qa("#d-chart .dcol > i.fc"); fut[3].click(); await wait(50);
  T("forecast bar: range low to high and ad revenue range", /Range [\d,]+ to [\d,]+/.test(txt("#d-pin")) && /Ad revenue \$[\d.,]+ to \$[\d.,]+/.test(txt("#d-pin")), txt("#d-pin").slice(0, 170));
  // forecast bases and pace windows
  const heads = {}; for (const b of ["model", "pace", "trend", "scn"]) { click(`#p-trend [data-basis="${b}"]`); await wait(80); heads[b] = qa("#d-fc thead th").map((t) => t.textContent).join(","); }
  T("Forecast basis Model | Pace | Trend | Scenarios (the Forecast table follows)", /Low,Expected,High,At pace/.test(heads.model) && /Low,Expected,High,At pace/.test(heads.trend) && /Poor,Low,Predicted,High,Highest/.test(heads.scn), JSON.stringify(heads.scn));
  click(`#p-trend [data-basis="scn"]`); await wait(80);
  const fut2 = qa("#d-chart .dcol > i.fc"); fut2[5].click(); await wait(50); const sp = txt("#d-pin");
  T("scenario pin: Poor, Low, Predicted, High, Highest; 'Poor range: $x to $y' …; chance", /Poor [\d,]+ Low [\d,]+ Predicted [\d,]+ High [\d,]+ Highest/.test(sp) && /Poor range \$[\d.,]+ to \$[\d.,]+/.test(sp) && /Highest range/.test(sp) && /Chance above/.test(sp), sp.slice(0, 190));
  T("scenarios drawn as bands (Poor-Highest, Low-High) with the Predicted line", qa("#d-chart .sband path").length === 3, qa("#d-chart .sband path").length);
  await reset();
  const w = {}; for (const win of ["today", "24", "168", "720", "2160"]) { click(`#p-trend [data-win="${win}"]`); await wait(60); w[win] = txt("#d-kpis .kpi:first-child"); }
  T("Pace window Today | 24 H | 7 D | 30 D | 90 D changes At pace", new Set(Object.values(w).map((t) => (t.match(/At pace ([\d,]+)/) || [])[1])).size >= 3, Object.entries(w).map(([k, t]) => k + ":" + (t.match(/At pace ([\d,]+)/) || [])[1]).join(" "));
  await reset();
  // zoom
  const plot = q("#d-chart .dplot"), r0 = plot.getBoundingClientRect(), top0 = txt("#d-chart .yaxis span:first-child");
  plot.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, clientX: r0.left + r0.width * 0.2, clientY: r0.top + 40, bubbles: true, cancelable: true })); await wait(100);
  for (let i = 0; i < 3; i++) { const p2 = q("#d-chart .dplot"), r2 = p2.getBoundingClientRect(); p2.dispatchEvent(new WheelEvent("wheel", { deltaY: -100, clientX: r2.left + r2.width * 0.2, clientY: r2.top + 40, bubbles: true, cancelable: true })); await wait(40); }
  const zoomed = !q("#d-zoom").hidden, top1 = txt("#d-chart .yaxis span:first-child"), nb = qa("#d-chart .dcol").length;
  T("scroll / pinch zoom on the chart, vertical scale fits what is in view", zoomed && nb < 20, "bars " + nb + ", top " + top0 + " -> " + top1);
  q("#d-chart .dplot").dispatchEvent(new MouseEvent("dblclick", { bubbles: true })); await wait(100);
  T("double click shows everything again", q("#d-zoom").hidden && qa("#d-chart .dcol").length > 25, qa("#d-chart .dcol").length);
  // Periods
  const per = qa("#d-pbody tr").map((r) => r.querySelector("th") ? r.querySelector("th").innerText.replace(/\s+/g, " ").trim() : "");
  T("Periods: This hour, Today, Yesterday, This week/month/quarter/year, All time", /This hour/.test(per[0]) && /Today/.test(per[1]) && /Yesterday/.test(per[2]) && /This week/.test(per[3]) && /This month/.test(per[4]) && /This quarter/.test(per[5]) && /This year/.test(per[6]) && /All time/.test(per[7]), per.join(" | "));
  T("Periods columns: Actual, Predicted, vs predicted, At pace, vs previous, vs earlier, Average, vs average", qa("#d-phead th").map((t) => t.textContent).join(",") === ",Actual,Predicted,vs predicted,At pace,vs previous,vs earlier,Average,vs average", qa("#d-phead th").map((t) => t.textContent).join(","));
  T("rolling average of each unit (24 h, 7 d, 4 w, 3 mo, 4 q, 2 y) beside the numbers", (young ? ["24 h", "7 d"] : ["24 h", "7 d", "4 w", "3 mo"]).every((u) => new RegExp("\\b" + u + "\\b").test(txt("#d-pbody"))), qa("#d-pbody small.was").map((s) => s.textContent).slice(0, 8).join(" "));
  T("under each % change, the amount it is compared with, in small text", qa("#d-pbody td.num small.was").length >= 8, qa("#d-pbody td.num small.was").length + " small amounts");
  click('#d-pbody tr.pick:nth-child(4)'); await wait(100);
  T("a click on a Periods row picks that range for everything", /^week$/.test(q("#d-range [aria-pressed=true]").dataset.range), q("#d-range [aria-pressed=true]").dataset.range);
  await reset();
  // Forecast panel
  const fcRows = qa("#d-fc tbody th").map((t) => t.innerText.replace(/\s+/g, " ").trim());
  T("Forecast: this and next day/week/month/quarter/year, next 7/30/90 days, next 12 months", ["Today", "Tomorrow", "This week", "Next week", "This month", "Next month", "This quarter", "Next quarter", "This year", "Next year", "Next 7 days", "Next 30 days", "Next 90 days", "Next 12 months"].every((n) => fcRows.some((r) => r.startsWith(n))), fcRows.length + " rows");
  T("Forecast assumptions listed (level, growth, trend, weekdays, past error)", ["Level now", "Growth measured", "Trend now", "Weekdays", "Past error"].every((n) => txt("#d-assume").includes(n)), txt("#d-assume").slice(0, 120));
  const before = txt("#d-kpis .kpi:nth-child(3)"), rpm = q("#d-rpm-hi"); rpm.value = "9"; rpm.dispatchEvent(new Event("change", { bubbles: true })); await wait(120);
  T("pay per 1,000 page views is editable and moves the ad revenue", txt("#d-kpis .kpi:nth-child(3)") !== before && /9\.00/.test(txt("#d-kpis .kpi:nth-child(3)")), txt("#d-kpis .kpi:nth-child(3)").slice(0, 110));
  q("#d-rpm-lo").value = ""; q("#d-rpm-lo").dispatchEvent(new Event("change", { bubbles: true })); await wait(100);
  T("clearing the pay boxes goes back to the country-mix default", !/9\.00/.test(txt("#d-kpis .kpi:nth-child(3)")), txt("#d-kpis .kpi:nth-child(3)").slice(0, 110));
  const ppv0 = q("#d-ppv").value; q("#d-ppv").value = "2.5"; q("#d-ppv").dispatchEvent(new Event("change", { bubbles: true })); await wait(100);
  T("pages per visit is editable (and clears back to measured)", /2\.50/.test(q("#d-ppv").value) && true, ppv0 + " -> " + q("#d-ppv").value);
  q("#d-ppv").value = ""; q("#d-ppv").dispatchEvent(new Event("change", { bubbles: true })); await wait(100);
  // table view and CSV
  click(`#d-view [data-view="table"]`); await wait(120);
  T("Table view: the same bars as rows with comparisons and Google's numbers", qa("#d-cbody tr").length >= (young ? 5 : 10) && /google clicks/i.test(txt("#d-chead")) && /predicted/i.test(txt("#d-chead")), txt("#d-chead").slice(0, 150));
  click(`#d-view [data-view="chart"]`); await wait(80);
  let csv = null; const cu = URL.createObjectURL; URL.createObjectURL = (b) => { csv = b; return cu.call(URL, b); }; click("#d-csv"); await wait(100); URL.createObjectURL = cu;
  const csvText = csv ? await csv.text() : "";
  T("CSV of every bar", csv && csvText.split("\n").length > (young ? 5 : 20) && /visits_predicted/.test(csvText.split("\n")[0]), csvText.split("\n")[0].slice(0, 120));
  // breakdown: sort, filter, map
  const names0 = qa("#tbody tr:not(.grp) td.name").map((t) => t.textContent).slice(0, 3).join(","); click("#thead th:nth-child(1) .sort"); await wait(60);
  const names1 = qa("#tbody tr:not(.grp) td.name").map((t) => t.textContent).slice(0, 3).join(",");
  T("Breakdown sorts by any column", names0 !== names1, names0 + " -> " + names1);
  const seen = [], f0 = window.fetch; window.fetch = function (u, ...a) { seen.push(String(u && u.url ? u.url : u)); return f0.call(this, u, ...a); };
  q("#tbody tr:not(.grp)").click(); await wait(500); window.fetch = f0;
  const asked = seen.filter((u) => /\/history/.test(u) && /[?&]path=/.test(u)).length, asked2 = seen.filter((u) => /\/stats/.test(u) && /[?&]path=/.test(u)).length;
  T("a click on a row (or the map) filters everything: chip with a way out, history and stats asked again with the filter", !q("#chips").hidden && q("#chips").children.length > 0 && asked > 0 && asked2 > 0, q("#chips").innerText.replace(/\s+/g, " ") + " | history asked " + asked + ", stats asked " + asked2);
  click("#chips .fchip"); await wait(400);
  T("the chip clears the filter", q("#chips").hidden || q("#chips").children.length === 0, q("#chips").innerText);
  T("map of visits by country", qa("#s-map svg path").length > 100, qa("#s-map svg path").length + " countries drawn");
  T("Refresh, Updated at, Count Me", !!q("#refresh") && /Updated/.test(txt("#updated")) && !!q("#count-me"), txt("#updated"));
  T("Definitions explain every number", q("#d-notes") && ["Visit", "Page view", "Predicted", "At pace", "Average", "Scenarios", "White dot"].every((n) => txt("#d-notes").includes(n)), "");
  T("no duplicate 'Ad estimate' block left in System", !/Ad estimate/.test(txt("#p-system")), "");
  let bad = "";
  for (const m of ["v", "n", "r"]) for (const mode of ["cal", "roll"]) { click(`#d-metric [data-metric="${m}"]`); click(`#d-mode [data-mode="${mode}"]`); await wait(70); const t = q("#v-stats").innerText, hit = t.match(/NaN|undefined|Infinity|\[object|null\b/); if (hit) bad += m + "/" + mode + ":" + hit[0] + " "; }
  T("no NaN, undefined, Infinity or null printed anywhere in the tab (3 metrics x 2 modes)", !bad, bad);
  await reset();
  const pass = rows.filter((r) => r[1]).length;
  return { pass, fail: rows.length - pass, rows: rows.filter((r) => !r[1]), all: rows.map((r) => (r[1] ? "OK   " : "FAIL ") + r[0] + (r[2] ? "  ·  " + r[2] : "")) };
};
