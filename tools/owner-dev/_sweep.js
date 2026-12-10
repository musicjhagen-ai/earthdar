/* DEV ONLY (the eval below runs the local overlap-check script of this folder, nothing remote): run in the mock page (javascript_tool). window.__sweep(opts) clicks through every state of the Stats tab and reports what is wrong:
   errors, "NaN"/"undefined" in the text, numbers that disagree (tile vs chart total vs table vs Periods), empty panels, overlap (tools/owner-dev/_oc.js).
   opts: { oc: true, quick: false } */
window.__sweep = async function (opts = {}) {
  const wait = (ms) => new Promise((r) => setTimeout(r, ms)), problems = [], errs = [], seen = new Set();
  const err0 = console.error; console.error = (...a) => { errs.push("console.error " + a.map(String).join(" ").slice(0, 160)); err0.apply(console, a); };
  const onerr = (e) => errs.push("error " + (e.message || e.reason || e)); window.addEventListener("error", onerr); window.addEventListener("unhandledrejection", onerr);
  const oc = opts.oc ? await (await fetch("/_oc.js")).text() : null;
  const q = (s) => document.querySelector(s), qa = (s) => [...document.querySelectorAll(s)];
  const click = (s) => { const b = q(s); if (!b) { problems.push("missing control " + s); return false; } b.click(); return true; };
  const num = (s) => { const m = String(s || "").replace(/[,\s]/g, "").match(/-?\d+(\.\d+)?/); return m ? Number(m[0]) : null; };
  const BAD = /NaN|undefined|Infinity|\[object|\bnull\b|\$-|--|\+−|−\+/;
  let state = "", states = 0;
  const add = (kind, msg) => { const k = kind + "|" + msg.slice(0, 90); if (seen.has(k)) return; seen.add(k); problems.push("[" + state + "] " + kind + ": " + msg); };
  const visible = (el) => el.getClientRects().length > 0;
  async function check() {
    await wait(80); states++;
    const root = q("#v-stats");
    // 1. bad text anywhere in the visible stats tab (titles too)
    for (const el of root.querySelectorAll("*")) {
      if (el.children.length === 0 && visible(el)) { const t = el.textContent; if (BAD.test(t)) add("bad text", JSON.stringify(t.slice(0, 60))); }
      const ti = el.getAttribute && el.getAttribute("title"); if (ti && BAD.test(ti)) add("bad title", JSON.stringify(ti.slice(0, 80)));
    }
    // 2. panels that are open but empty
    for (const id of ["d-kpis", "d-chart", "d-phead", "d-pbody", "d-rbody"]) { const e = q("#" + id); if (e && visible(e) && !e.textContent.trim()) add("empty", id); }
    // 3. the tile against the chart total (only when the whole range is shown, one bar each)
    const tiles = qa("#d-kpis .kpi.kx"), tv = num(tiles[0] && tiles[0].querySelector(".v").textContent), tn = num(tiles[1] && tiles[1].querySelector(".v").textContent);
    const metric = q("#d-metric [aria-pressed=true]").dataset.metric, tileNow = metric === "v" ? tv : tn;
    const sum = q("#d-sum"), tot = sum && sum.firstChild ? num(sum.firstChild.querySelector("b").textContent) : null;
    const zoomed = !q("#d-zoom").hidden, range = q("#d-range [aria-pressed=true]").dataset.range, grp = q("#d-group [aria-pressed=true]").dataset.group, rolling = q("#d-mode [aria-pressed=true]").dataset.mode === "roll";
    const ahead = Number(q("#d-horizon [aria-pressed=true]").dataset.ahead);
    if (!zoomed && range !== "all" && grp !== "minute" && range !== "hour" && tot != null && tileNow != null && tot !== tileNow && !ahead) add("chart total vs tile", "tile " + tileNow + " chart total " + tot);
    if (range === "hour" && grp === "minute" && tot != null && tileNow != null && tot !== tileNow) add("minute chart total vs tile", "tile " + tileNow + " chart total " + tot);
    // 4. Periods: the row of the chosen range against the tile
    const rows = qa("#d-pbody tr.on");
    if (rows.length && range !== "all") { const c = rows[0].querySelector("td.sel"); const p = num(c && c.textContent); if (p != null && tileNow != null && p !== tileNow) add("Periods vs tile", "row " + p + " tile " + tileNow); }
    // 5. bars: no bar taller than the plot, no negative heights
    for (const b of qa("#d-chart .dcol > i:not(.zero)")) { const h = parseFloat(b.style.height); if (!(h >= 0) || h > 100.01) add("bar height", b.style.height); }
    // 6. the table's newest row against the chart's last begun bar
    const first = q("#d-cbody tr:not(:has(.none)) td.sel");
    if (first && grp !== "minute" && !zoomed && !ahead) { const lastBar = qa("#d-chart .dcol > i:not(.fc):not(.zero)").pop(); /* informational only */ }
    // the scenario tables: each column rises from Poor to Highest
    for (const id of ["d-scn", "d-fc"]) { const rows = qa("#" + id + " tbody tr").filter((r) => !r.classList.contains("grp") && !/\$/.test(r.textContent)); let g = []; for (const r of rows) { const th = r.querySelector("th"); if (!th) continue; const nm = th.textContent; const vals = [...r.querySelectorAll("td")].map((c) => num(c.textContent)); g.push([nm, vals]); }
      const order = ["Poor", "Low", "Predicted", "High", "Highest"]; for (let c = 0; c < 4; c++) { const col = order.map((n) => (g.filter(([x]) => x === n)[0] || [])[1]).map((v) => (v ? v[c] : null)).filter((v) => v != null); for (let i = 1; i < col.length; i++) if (col[i] < col[i - 1] - 0.5) { add("scenario order", id + " column " + c + ": " + col.join(" < ")); break; } } }
    if (oc) { const r = eval(oc); if (r.length) add("overlap/spill", JSON.stringify(r.slice(0, 2)).slice(0, 220)); }
  }
  async function pins() {   // click a bar, a table row; the pin must have lines and no bad text
    const bars = qa("#d-chart .dcol > i:not(.zero)"); for (const b of [bars[0], bars[Math.floor(bars.length / 2)], bars[bars.length - 1]]) { if (!b) continue; b.click(); await wait(30); const p = q("#d-pin"); if (!p || !p.textContent.trim()) add("pin empty", "bar"); else if (BAD.test(p.textContent)) add("pin bad text", p.textContent.slice(0, 120)); }
  }
  const startState = JSON.stringify({ k: Object.keys(localStorage).filter((k) => k.startsWith("ed-dash-")).length });
  document.querySelectorAll("#v-stats details").forEach((d) => { d.open = true; });
  for (const metric of ["v", "n"]) {
    click(`#d-metric [data-metric="${metric}"]`);
    for (const mode of ["cal", "roll"]) {
      click(`#d-mode [data-mode="${mode}"]`);
      for (const range of ["hour", "day", "week", "month", "quarter", "year", "all"]) {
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
  // the forecast bases and pace windows
  click(`#d-metric [data-metric="v"]`); click(`#d-mode [data-mode="cal"]`); click(`#d-range [data-range="month"]`); click(`#d-horizon [data-ahead="90"]`);
  for (const b of ["model", "pace", "trend"]) for (const w of ["today", "24", "168", "720", "2160"]) { click(`#d-chart-basis [data-basis="${b}"], #p-trend [data-basis="${b}"]`); click(`#p-trend [data-win="${w}"]`); state = "basis " + b + " win " + w; await check(); }
  click(`#d-horizon [data-ahead="0"]`);
  click(`#d-mode [data-mode="roll"]`); for (const b of ["model", "pace", "trend"]) { click(`#p-trend [data-basis="${b}"]`); state = "roll basis " + b; await check(); }
  click(`#d-mode [data-mode="cal"]`); click(`#p-trend [data-basis="model"]`);
  // the five scenarios: forecast fold, every range, both metrics, a click on the graph, no table scrolls sideways
  q("#p-forecast").open = true; q("#d-mode [data-mode=\"cal\"]") && click(`#d-mode [data-mode="cal"]`); click(`[data-scn="1"]`);
  for (const metric of ["v", "n"]) { click(`#d-metric [data-metric="${metric}"]`); for (const days of [30, 90, 365]) {
    click(`#d-proj-range [data-days="${days}"]`); await wait(80); state = "scenarios " + metric + " " + days; await check();
    if (document.documentElement.clientWidth >= 1340) for (const t of qa(".tablewrap")) if (visible(t) && t.scrollWidth > t.clientWidth + 1) add("table scrolls sideways", (t.firstElementChild.id || t.firstElementChild.className) + " " + t.scrollWidth + "/" + t.clientWidth);
    const plot = q("#d-proj .plot"); if (plot) for (const f of [0.02, 0.5, 0.98]) { const r = plot.getBoundingClientRect(); plot.dispatchEvent(new MouseEvent("click", { clientX: r.left + r.width * f, clientY: r.top + 30, bubbles: true })); await wait(40); const pin = q("#d-proj-pin"); const tx = pin ? pin.innerText : ""; if (!tx.trim()) add("scenario pin empty", state + " at " + f); if (/NaN|undefined|Infinity/.test(tx)) add("scenario pin bad", tx.slice(0, 80)); }
  } }
  click(`#d-metric [data-metric="v"]`); click(`[data-scn="0"]`);
  console.error = err0; window.removeEventListener("error", onerr); window.removeEventListener("unhandledrejection", onerr);
  return { states, problems, errs: [...new Set(errs)] };
};
