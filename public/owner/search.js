/* Owner dashboard, Search tab: Google Search Console numbers from /api/owner/search (src/gsc.js). Same look as the Stats tab:
   KPI tiles, a bar per day (click a bar to pin its numbers), and a sortable breakdown by query, page, country or device. */
export function createSearch(h) {
  const { $, el, api, kpi, fmt, showTip, hideTip } = h;
  let range = "28d", metric = "c", dim = "query", sortBy = "c", sortDir = "desc", showAll = false, data = null, seq = 0;
  const M = { c: "Clicks", i: "Impressions", pos: "Position" };
  const DIMS = { query: "Query", page: "Page", country: "Country", device: "Device" };
  const pct = (x) => (x == null ? "-" : (x * 100).toFixed(x < 0.1 ? 1 : 0) + "%");
  const posTxt = (x) => (x == null ? "-" : x.toFixed(1));
  const val = (x, k) => (k === "ctr" ? pct(x) : k === "pos" ? posTxt(x) : fmt(x));
  const change = (c, p, lowerBetter) => {
    if (c == null || p == null || !p) return null;
    const d = (c - p) / p * 100; if (Math.abs(d) < 0.5) return "±0%";
    return (d > 0 ? "+" : "") + d.toFixed(Math.abs(d) < 10 ? 1 : 0) + "%" + (lowerBetter ? (d < 0 ? " better" : " worse") : "");
  };
  // Search Console names countries by their 3-letter ISO code ("irq", "mex"); the first two letters are often another country (IR = Iran, ME = Montenegro)
  const ISO3 = "AFG AF ALA AX ALB AL DZA DZ ASM AS AND AD AGO AO AIA AI ATA AQ ATG AG ARG AR ARM AM ABW AW AUS AU AUT AT AZE AZ BHS BS BHR BH BGD BD BRB BB BLR BY BEL BE BLZ BZ BEN BJ BMU BM BTN BT BOL BO BES BQ BIH BA BWA BW BVT BV BRA BR IOT IO BRN BN BGR BG BFA BF BDI BI CPV CV KHM KH CMR CM CAN CA CYM KY CAF CF TCD TD CHL CL CHN CN CXR CX CCK CC COL CO COM KM COG CG COD CD COK CK CRI CR CIV CI HRV HR CUB CU CUW CW CYP CY CZE CZ DNK DK DJI DJ DMA DM DOM DO ECU EC EGY EG SLV SV GNQ GQ ERI ER EST EE SWZ SZ ETH ET FLK FK FRO FO FJI FJ FIN FI FRA FR GUF GF PYF PF ATF TF GAB GA GMB GM GEO GE DEU DE GHA GH GIB GI GRC GR GRL GL GRD GD GLP GP GUM GU GTM GT GGY GG GIN GN GNB GW GUY GY HTI HT HMD HM VAT VA HND HN HKG HK HUN HU ISL IS IND IN IDN ID IRN IR IRQ IQ IRL IE IMN IM ISR IL ITA IT JAM JM JPN JP JEY JE JOR JO KAZ KZ KEN KE KIR KI PRK KP KOR KR KWT KW KGZ KG LAO LA LVA LV LBN LB LSO LS LBR LR LBY LY LIE LI LTU LT LUX LU MAC MO MDG MG MWI MW MYS MY MDV MV MLI ML MLT MT MHL MH MTQ MQ MRT MR MUS MU MYT YT MEX MX FSM FM MDA MD MCO MC MNG MN MNE ME MSR MS MAR MA MOZ MZ MMR MM NAM NA NRU NR NPL NP NLD NL NCL NC NZL NZ NIC NI NER NE NGA NG NIU NU NFK NF MKD MK MNP MP NOR NO OMN OM PAK PK PLW PW PSE PS PAN PA PNG PG PRY PY PER PE PHL PH PCN PN POL PL PRT PT PRI PR QAT QA REU RE ROU RO RUS RU RWA RW BLM BL SHN SH KNA KN LCA LC MAF MF SPM PM VCT VC WSM WS SMR SM STP ST SAU SA SEN SN SRB RS SYC SC SLE SL SGP SG SXM SX SVK SK SVN SI SLB SB SOM SO ZAF ZA SGS GS SSD SS ESP ES LKA LK SDN SD SUR SR SJM SJ SWE SE CHE CH SYR SY TWN TW TJK TJ TZA TZ THA TH TLS TL TGO TG TKL TK TON TO TTO TT TUN TN TUR TR TKM TM TCA TC TUV TV UGA UG UKR UA ARE AE GBR GB USA US UMI UM URY UY UZB UZ VUT VU VEN VE VNM VN VGB VG VIR VI WLF WF ESH EH YEM YE ZMB ZM ZWE ZW XKK XK".split(" ");
  const TWO = {}; for (let i = 0; i < ISO3.length; i += 2) TWO[ISO3[i]] = ISO3[i + 1];
  const country = (code) => { const c = String(code).toUpperCase(), two = TWO[c] || (c.length === 2 ? c : null); if (!two) return code; try { return new Intl.DisplayNames(["en"], { type: "region" }).of(two) || code; } catch (e) { return code; } };
  const name = (k) => (dim === "country" ? country(k) : dim === "page" ? k.replace(/^https?:\/\/(www\.)?earthdar\.com/, "") || "/" : dim === "device" ? k.charAt(0) + k.slice(1).toLowerCase() : k);

  function paintKpis() {
    const box = $("g-kpis"), s = data || {}; box.replaceChildren();
    const off = s.connected !== true, t = s.total || {}, p = s.prev || {};
    const msg = off ? (s.need ? "Not connected" : "Not available") : null, tip = off ? (s.need ? "Needs the Worker secret " + s.need.join(", ") : s.error || "") : null;
    const vs = "vs the previous " + { "7d": "7 days", "28d": "28 days", "3m": "90 days" }[range];
    const mk = (label, k, v, pv, lower, t2) => kpi(label, msg || val(v, k), off ? null : change(v, pv, lower), { off, tip: tip || t2, subTip: off || pv == null ? null : vs + ": " + val(pv, k), active: metric === k, click: off || k === "ctr" ? null : () => setMetric(k) });
    box.append(mk("Clicks", "c", t.c, p.c, false, "Clicks from Google Search"), mk("Impressions", "i", t.i, p.i, false, "Times earthdar.com showed up in Google results"),
      mk("CTR", "ctr", t.ctr, p.ctr, false, "Clicks divided by impressions"), mk("Position", "pos", t.pos, p.pos, true, "Average position in results; 1 is the top"));
  }

  /* A basic prediction of the next 7 days from the actual days: the level of the last 7 full days, the usual weekday pattern (half-strength, needs 2 weeks),
     and the week-on-week trend (half-strength, kept between 0.7 and 1.4). The range is the day-to-day scatter (80%). Google's newest two days are never shown (still being counted), so the prediction starts from the last complete day.
     Position is the average of the last 7 days. Fewer than 7 usable days: no prediction. */
  const HORIZON = 7, DAY = 86400e3;
  function predict(days, m) {
    const base = days.slice(-28), n = base.length;
    if (n < 7) return null;
    const dow = (k) => new Date(k + "T12:00:00Z").getUTCDay(), addDay = (k, i) => new Date(Date.parse(k + "T12:00:00Z") + i * DAY).toISOString().slice(0, 10);
    const lastKey = days[days.length - 1].d;   // the first predicted day is the one after the newest day
    if (m === "pos") {
      const v = base.slice(-7).map((d) => d.pos).filter((x) => x != null);
      if (v.length < 3) return null;
      const mean = v.reduce((a, b) => a + b, 0) / v.length, sd = Math.sqrt(v.reduce((a, b) => a + (b - mean) * (b - mean), 0) / v.length);
      return Array.from({ length: HORIZON }, (_, i) => ({ d: addDay(lastKey, i + 1), v: mean, lo: Math.max(1, mean - 1.28 * sd), hi: mean + 1.28 * sd }));
    }
    const y = base.map((d) => d[m] || 0), mean = (a) => a.reduce((p, q) => p + q, 0) / a.length;
    if (!y.some((v) => v > 0)) return Array.from({ length: HORIZON }, (_, i) => ({ d: addDay(lastKey, i + 1), v: 0, lo: 0, hi: 0 }));
    const level = mean(y.slice(-7)), all = mean(y), f = new Array(7).fill(1);
    if (n >= 14 && all > 0) for (let w = 0; w < 7; w++) { const xs = base.filter((d) => dow(d.d) === w).map((d) => d[m] || 0); if (xs.length >= 2) f[w] = 1 + (mean(xs) / all - 1) * 0.5; }
    const prev = n >= 14 ? mean(y.slice(-14, -7)) : 0, r = prev > 0 && level > 0 ? Math.max(0.7, Math.min(1.4, level / prev)) : 1;
    const at = (k, h) => Math.max(0, level * f[dow(k)] * Math.pow(r, 0.5 * (h + 3.5) / 7));
    const res = base.slice(-14).map((d) => (d[m] || 0) - level * f[dow(d.d)]), sd = Math.sqrt(res.reduce((p, q) => p + q * q, 0) / Math.max(1, res.length));
    return Array.from({ length: HORIZON }, (_, i) => { const k = addDay(lastKey, i + 1), v = at(k, i + 1); return { d: k, v, lo: Math.max(0, v - 1.28 * sd), hi: v + 1.28 * sd }; });
  }

  function paintChart() {
    const box = $("g-chart"), s = data || {}; box.replaceChildren();
    $("g-series-h").textContent = (metric === "pos" ? "Average position" : M[metric]) + " per day";
    if (s.connected !== true) { box.append(el("p", { class: "none-line", text: s.need ? "Not connected" : s.error || "Not available" })); return; }
    // one bar per day of the range, zero-filled (Google leaves out days without data)
    const by = {}; (s.days || []).forEach((d) => { by[d.d] = d; });
    const days = []; for (let t = Date.parse(s.from + "T00:00:00Z"); t <= Date.parse(s.to + "T00:00:00Z"); t += 86400e3) { const k = new Date(t).toISOString().slice(0, 10); days.push(by[k] || { d: k, c: 0, i: 0, ctr: 0, pos: null }); }
    if (!days.length) { box.append(el("p", { class: "none-line", text: "No data yet" })); return; }
    const A = days.length, pr = predict(days, metric);
    if (pr) pr.forEach((x) => days.push({ d: x.d, fc: true, v: x.v, lo: x.lo, hi: x.hi }));
    const vals = days.map((d) => (d.fc ? d.v : d[metric])), real = vals.filter((v) => v != null);
    const max = Math.max(1, ...real), worst = Math.max(1, ...real);
    const height = (v) => (v == null || v === 0 ? 0 : metric === "pos" ? Math.max(4, (worst + 1 - v) / worst * 100) : Math.max(1.5, v / max * 100));
    const label = (k) => new Date(k + "T12:00:00Z").toLocaleDateString("en-US", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" });
    const fc1 = (d, k) => val(metric === "pos" ? d[k] : Math.round(d[k]), metric);
    const bars = el("div", { class: "cbars" + (days.length > 45 ? " dense" : "") });
    days.forEach((d, j) => { const v = d.fc ? d.v : d[metric], i = el("i"); const hgt = height(v); if (hgt) { i.style.height = hgt + "%"; i.append(el("b", { text: val(d.fc && metric !== "pos" ? Math.round(v) : v, metric) })); } else i.className = "zero"; if (d.fc) { i.classList.add("fc"); if (j === A) i.classList.add("first"); } bars.append(i); });
    const plot = el("div", { class: "plot" }, bars);
    const pick = (ev) => { const r = bars.getBoundingClientRect(); return Math.max(0, Math.min(days.length - 1, Math.floor((ev.clientX - r.left) / r.width * days.length))); };
    let lit = null;
    plot.addEventListener("pointermove", (ev) => {
      const i = pick(ev), d = days[i];
      if (lit) lit.classList.remove("hi"); lit = bars.children[i]; lit.classList.add("hi");
      showTip(ev, d.fc ? label(d.d) + "\nPredicted " + M[metric].toLowerCase() + " " + fc1(d, "v") + "\nLikely " + fc1(d, "lo") + " to " + fc1(d, "hi")
        : label(d.d) + "\nClicks " + fmt(d.c) + "\nImpressions " + fmt(d.i) + "\nCTR " + pct(d.ctr) + "\nPosition " + posTxt(d.pos));
    });
    plot.addEventListener("pointerleave", () => { if (lit) lit.classList.remove("hi"); lit = null; hideTip(); });
    const pin = el("div", { class: "cpin", "aria-live": "polite" });
    let pinned = -1;
    const t = s.total || {};
    const paintPin = () => {
      const d = pinned < 0 ? null : days[pinned];
      const sumFc = pr && metric !== "pos" ? pr.reduce((a, b) => a + b.v, 0) : null;
      const rows = d && d.fc ? [[label(d.d) + " (predicted)", ""], [M[metric], fc1(d, "v")], ["Likely range", fc1(d, "lo") + " to " + fc1(d, "hi")]]
        : d ? [[label(d.d), ""], ["Clicks", fmt(d.c)], ["Impressions", fmt(d.i)], ["CTR", pct(d.ctr)], ["Position", posTxt(d.pos)]]
        : [["Total clicks", fmt(t.c)], ["Impressions", fmt(t.i)], ["Avg clicks per day", (t.c / A).toFixed(t.c / A < 10 ? 1 : 0)], ["Avg per week", fmt(Math.round(t.c / A * 7))],
          ...(sumFc != null ? [["Next 7 days (predicted)", fmt(Math.round(sumFc)) + " " + M[metric].toLowerCase()]] : [])];
      pin.replaceChildren(...rows.map((r) => el("span", {}, el("em", { text: r[0] }), r[1] ? el("b", { text: r[1] }) : null)));
      Array.prototype.forEach.call(bars.children, (c, j) => c.classList.toggle("on", j === pinned));
    };
    plot.addEventListener("click", (ev) => { const i = pick(ev); pinned = pinned === i ? -1 : i; paintPin(); });
    paintPin();
    const axis = el("div", { class: "xaxis" }, el("span", { text: label(days[0].d) }), el("span", { text: label(days[Math.floor((days.length - 1) / 2)].d) }), el("span", { text: label(days[days.length - 1].d) }));
    const note = el("p", { class: "pj-sub", text: pr ? "Striped bars: a basic prediction of the next 7 days, from the level of the last 7 full days, the weekday pattern and the weekly trend. Hover a bar for its likely range. Google's newest two days are left out until they are complete." : "A 7-day prediction appears after 7 days of data." });
    box.append(el("div", { class: "ymax", text: metric === "pos" ? "Top = better" : fmt(Math.ceil(max)) }), plot, axis, pin, note);
    const need = Math.max(...days.map((d) => val(d.fc ? Math.round(d.v) : d[metric], metric).length)) * 7 + 8, fit = () => bars.classList.toggle("tight", bars.clientWidth / days.length < need);
    fit(); if (window.ResizeObserver) new ResizeObserver(fit).observe(bars);
  }

  function paintTable() {
    $("g-dims").querySelectorAll("[data-dim]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.dim === dim)));
    const head = $("g-thead"), body = $("g-tbody"), s = data || {};
    const arrow = (k) => (sortBy === k ? (sortDir === "asc" ? " ▲" : " ▼") : "");
    const th = (k, text, cls) => el("th", { class: cls }, el("button", { type: "button", class: "sort", text: text + arrow(k), title: "Sort", on: { click: () => { if (sortBy === k) sortDir = sortDir === "asc" ? "desc" : "asc"; else { sortBy = k; sortDir = k === "name" || k === "pos" ? "asc" : "desc"; } paintTable(); } } }));
    head.replaceChildren(th("name", DIMS[dim], "name"), th("c", "Clicks", "num"), th("i", "Impr.", "num"), th("ctr", "CTR", "num"), th("pos", "Pos.", "num"));
    body.replaceChildren(); $("g-more-wrap").hidden = true; $("g-table-note").textContent = "";
    const rows = s.tables && s.tables[dim];
    if (s.connected !== true || !rows) { body.append(el("tr", {}, el("td", { colspan: "5", class: "none-line", text: s.connected === true ? (s.errors && s.errors[dim]) || "Not available" : "" }))); return; }
    if (!rows.length) { body.append(el("tr", {}, el("td", { colspan: "5", class: "none-line", text: "No searches yet" }))); return; }
    const list = rows.map((r) => Object.assign({ name: name(r.k) }, r));
    const dir = sortDir === "asc" ? 1 : -1;
    list.sort((a, b) => (sortBy === "name" ? a.name.localeCompare(b.name) : (a[sortBy] == null ? Infinity : a[sortBy]) - (b[sortBy] == null ? Infinity : b[sortBy])) * dir || b.i - a.i);
    const shown = showAll ? list : list.slice(0, 15);
    for (const r of shown) {
      const link = dim === "page" ? el("a", { href: r.k, target: "_blank", rel: "noopener", text: r.name }) : el("span", { text: r.name });
      body.append(el("tr", {}, el("td", { class: "name" }, link), el("td", { class: "num", text: fmt(r.c) }), el("td", { class: "num", text: fmt(r.i) }), el("td", { class: "num", text: pct(r.ctr) }), el("td", { class: "num", text: posTxt(r.pos) })));
    }
    if (list.length > 15) { $("g-more-wrap").hidden = false; $("g-more").textContent = showAll ? "Show fewer" : "Show all"; }
    $("g-table-note").textContent = shown.length + " of " + list.length + (dim === "query" ? " · Google hides rare searches" : "");
  }

  function paintAll() {
    paintKpis(); paintChart(); paintTable();
    const s = data || {};
    $("g-note").textContent = s.connected === true ? s.from + " to " + s.to + " · " + s.site.replace(/^sc-domain:/, "") : "";
  }
  function setMetric(m) { metric = m; $("g-metric").querySelectorAll("[data-metric]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.metric === m))); paintAll(); }

  async function load(fresh) {
    const my = ++seq;
    $("g-ranges").querySelectorAll("[data-range]").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.range === range)));
    const btn = $("g-refresh"); btn.disabled = true; $("v-search").classList.add("loading");
    let d; try { d = await api("search?range=" + range + (fresh ? "&fresh=1" : "")); } catch (e) { d = { connected: false, error: e.message }; }
    if (my !== seq) return;
    btn.disabled = false; $("v-search").classList.remove("loading");
    if (d.error === "Signed out") return;
    data = d;
    $("g-updated").textContent = d.connected === true ? "Updated " + new Date(Date.parse(d.at) || Date.now()).toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" }) : "";
    paintAll();
  }

  $("g-ranges").addEventListener("click", (e) => { const b = e.target.closest("[data-range]"); if (b && b.dataset.range !== range) { range = b.dataset.range; load(); } });
  $("g-metric").addEventListener("click", (e) => { const b = e.target.closest("[data-metric]"); if (b) setMetric(b.dataset.metric); });
  $("g-dims").addEventListener("click", (e) => { const b = e.target.closest("[data-dim]"); if (b) { dim = b.dataset.dim; showAll = false; sortBy = "c"; sortDir = "desc"; paintTable(); } });
  $("g-more").addEventListener("click", () => { showAll = !showAll; paintTable(); });
  $("g-refresh").addEventListener("click", () => load(true));
  return { load };
}
