/* Earthdar meeting planner (/meeting-planner) and the grid of every /time-difference/<a>-<b> page. Nothing is fetched: every hour comes from Intl (the browser's time zone
   database), so daylight saving is followed on the chosen date. Markup, the city list and the pair: src/timediff-pages.js (#mp-data, JSON).
   The grid: one row per city (a column per hour of the FIRST city's day; a phone gets the turned grid, a column per city), each hour colored by the local time there:
   work 9 to 17, early or late 7 to 9 and 17 to 22, night. A column where every city is in work hours is "best". The state is in the URL: ?c=new-york-city,london,tokyo&d=2026-12-10
   (a city that is not on the list is tz:Area/City). Pair pages (mode "pair") have the two cities fixed, live clocks ([data-clock]) and the live difference ([data-now]). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const dataEl = $("mp-data");
  if (!dataEl) return;
  let D; try { D = JSON.parse(dataEl.textContent); } catch (e) { return; }
  const PAIR = D.mode === "pair", MAX = 6, MIN_N = 2;
  const pad = (n) => String(n).padStart(2, "0");
  const fm = {};
  const parts = (tz, ms) => {
    const f = fm[tz] || (fm[tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }));
    const o = {}; f.formatToParts(new Date(ms)).forEach((p) => { o[p.type] = +p.value; });
    o.hour %= 24; return o;
  };
  const offset = (tz, ms) => { const o = parts(tz, ms); return Math.round((Date.UTC(o.year, o.month - 1, o.day, o.hour, o.minute, o.second) - Math.floor(ms / 1000) * 1000) / 60000); };
  const utc = (m) => "UTC" + (m < 0 ? "-" : "+") + Math.floor(Math.abs(m) / 60) + (Math.abs(m) % 60 ? ":" + pad(Math.abs(m) % 60) : "");
  const dur = (m) => { const a = Math.abs(m), h = Math.floor(a / 60), r = a % 60; return h && !r ? h + (h === 1 ? " hour" : " hours") : (h ? h + " h " : "") + r + " min"; };
  const abbr = (tz, ms) => { const f = fm["a" + tz] || (fm["a" + tz] = new Intl.DateTimeFormat("en-US", { timeZone: tz, timeZoneName: "short" })); const p = f.formatToParts(new Date(ms)).find((x) => x.type === "timeZoneName"); return p && !/^GMT[+-]/.test(p.value) ? p.value : ""; };
  const validTz = (tz) => { try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch (e) { return false; } };
  let h12 = D.h12 != null ? !!D.h12 : (new Intl.DateTimeFormat(undefined, { hour: "numeric" }).resolvedOptions().hourCycle || "h12").indexOf("12") > 0;
  const hm = (o, sec) => { const h = h12 ? (o.hour % 12) || 12 : pad(o.hour); return h + ":" + pad(o.minute) + (sec ? ":" + pad(o.second) : "") + (h12 ? (o.hour < 12 ? " AM" : " PM") : ""); };
  const hmShort = (o) => { const h = h12 ? (o.hour % 12) || 12 : pad(o.hour); return h + (o.minute ? ":" + pad(o.minute) : "") + (h12 ? (o.hour < 12 ? " AM" : " PM") : ""); };

  /* ---------- the cities ---------- */
  const list = D.cities.map((c) => ({ slug: c[0], name: c[1], label: c[2], tz: c[3] }));
  const bySlug = {}; list.forEach((c) => { bySlug[c.slug] = c; });
  const myTz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || ""; } catch (e) { return ""; } })();
  const own = (() => {
    const hit = list.find((c) => c.tz === myTz);   // the list is biggest city first
    if (hit) return hit;
    return myTz && validTz(myTz) ? { slug: "tz:" + myTz, name: "My time", label: myTz.replace(/_/g, " "), tz: myTz } : null;
  })();
  const find = (token) => {
    if (bySlug[token]) return bySlug[token];
    if (token.indexOf("tz:") === 0 && validTz(token.slice(3))) { const tz = token.slice(3); return { slug: token, name: token === (own && own.slug) ? "My time" : tz.split("/").pop().replace(/_/g, " "), label: tz.replace(/_/g, " "), tz }; }
    return null;
  };
  const q = new URLSearchParams(location.search);
  let sel = [];
  if (PAIR) sel = (D.pair || []).map(find).filter(Boolean);
  else {
    sel = (q.get("c") || "").split(",").map(find).filter(Boolean).filter((c, i, a) => a.findIndex((x) => x.slug === c.slug) === i).slice(0, MAX);
    if (sel.length < 1) sel = [own].filter(Boolean);
    if (sel.length < MIN_N) for (const s of D.pre || ["new-york-city", "london", "tokyo"]) { const c = bySlug[s]; if (c && !sel.some((x) => x.slug === c.slug) && sel.length < 3) sel.push(c); }
  }
  const todayIn = (tz) => { const o = parts(tz, Date.now()); return o.year + "-" + pad(o.month) + "-" + pad(o.day); };
  let dateStr = /^\d{4}-\d{2}-\d{2}$/.test(q.get("d") || "") && !isNaN(Date.parse(q.get("d"))) ? q.get("d") : todayIn(sel[0].tz);

  /* ---------- one day of the grid ---------- */
  // the instant at which the wall clock of `tz` reads Y-M-D h:00 (two passes settle the offset next to a clock change)
  function instant(tz, Y, M, Dd, h) {
    let t = Date.UTC(Y, M - 1, Dd, h);
    for (let i = 0; i < 3; i++) t = Date.UTC(Y, M - 1, Dd, h) - offset(tz, t) * 60000;
    return t;
  }
  const cls = (x) => (x >= 9 && x < 17 ? "w" : (x >= 7 && x < 9) || (x >= 17 && x < 22) ? "e" : "n");
  function compute() {
    const [Y, M, Dd] = dateStr.split("-").map(Number), base = Date.UTC(Y, M - 1, Dd), hours = [];
    for (let h = 0; h < 24; h++) {
      const t = instant(sel[0].tz, Y, M, Dd, h);
      const cells = sel.map((c) => {
        const o = parts(c.tz, t), x = o.hour + o.minute / 60, day = Math.round((Date.UTC(o.year, o.month - 1, o.day) - base) / 86400000);
        return { o, k: cls(x), day };
      });
      hours.push({ t, cells, best: cells.every((c) => c.k === "w"), fair: cells.every((c) => c.k !== "n") });
    }
    return hours;
  }
  const runs = (hours, key) => { const out = []; let cur = null; hours.forEach((h, i) => { if (h[key]) { if (cur && cur.to === i - 1) cur.to = i; else out.push((cur = { from: i, to: i })); } }); return out; };
  function summary(hours) {
    const text = (rs) => rs.map((r) => sel.map((c) => { const a = parts(c.tz, hours[r.from].t), b = parts(c.tz, hours[r.to].t + 3600000); return c.name + " " + hmShort(a) + " to " + hmShort(b); }).join(" · ")).join("; ");
    const best = runs(hours, "best"), fair = runs(hours, "fair");
    if (best.length) return ["Best", text(best)];
    if (fair.length) return ["No overlap", "Fair: " + text(fair)];
    return ["No overlap", "Someone is asleep at every hour"];
  }

  /* ---------- drawing ---------- */
  const grid = $("mp-grid");
  const esc = (s) => String(s).replace(/[&<>"]/g, (m) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[m]));
  const narrow = window.matchMedia ? window.matchMedia("(max-width: 760px)") : { matches: false };
  const cellText = (c) => {
    const o = c.o, h = h12 ? (o.hour % 12) || 12 : pad(o.hour), ap = h12 ? (o.hour < 12 ? "a" : "p") : "";
    const sub = (c.day ? (c.day > 0 ? "+" : "-") + Math.abs(c.day) + "d" : "") + (o.minute ? (c.day ? " " : "") + ":" + pad(o.minute) : "");
    return h + ap + (sub ? "<small>" + sub + "</small>" : "");
  };
  const cellTitle = (c, city) => city.name + " " + hm(c.o) + (c.day ? (c.day > 0 ? ", next day" : ", previous day") : "");
  function draw() {
    const hours = compute();
    const [lab, txt] = summary(hours), b = $("mp-best");
    b.innerHTML = "<strong>" + esc(lab) + "</strong> " + esc(txt);
    let html;
    if (narrow.matches) {
      html = '<table class="mp-t mp-v"><thead><tr>' + sel.map((c, i) => '<th scope="col" title="' + esc(c.name + ", " + utc(offset(c.tz, hours[0].t))) + '">' + esc(c.name) + "</th>").join("") + "</tr></thead><tbody>" +
        hours.map((h) => '<tr class="' + (h.best ? "best" : "") + '">' + h.cells.map((c, i) => '<td class="' + c.k + '" title="' + esc(cellTitle(c, sel[i])) + '">' + cellText(c) + "</td>").join("") + "</tr>").join("") + "</tbody></table>";
    } else {
      html = '<table class="mp-t mp-h"><tbody>' + sel.map((city, i) => '<tr><th scope="row" title="' + esc(city.label) + '"><span class="n">' + esc(city.name) + '</span><span class="u">' + esc(utc(offset(city.tz, hours[0].t)) + " " + abbr(city.tz, hours[0].t)) + "</span></th>" +
        hours.map((h) => '<td class="' + h.cells[i].k + (h.best ? " best" : "") + '" title="' + esc(cellTitle(h.cells[i], city)) + '">' + cellText(h.cells[i]) + "</td>").join("") + "</tr>").join("") + "</tbody></table>";
    }
    grid.innerHTML = html;
    if (!PAIR) { drawChips(); writeUrl(); }
  }

  /* ---------- chips, search, url (the planner) ---------- */
  function drawChips() {
    const chips = $("mp-chips"), t = Date.now();
    chips.innerHTML = sel.map((c, i) => '<span class="chip' + (i === 0 ? " first" : "") + '"><button type="button" class="nm" data-first="' + i + '" title="' + (i === 0 ? "First city" : "Make first") + '">' + esc(c.name) + "</button><i>" + esc(utc(offset(c.tz, t))) + "</i>" +
      '<button type="button" class="x" data-rm="' + i + '" aria-label="Remove ' + esc(c.name) + '"' + (sel.length <= MIN_N ? " disabled" : "") + ">&times;</button></span>").join("");
    const full = sel.length >= MAX, qin = $("mp-q");
    qin.disabled = full; qin.placeholder = full ? "6 cities" : "Add a city";
  }
  function writeUrl() {
    const qs = "?c=" + sel.map((c) => c.slug.replace(/[&#? ]/g, "")).join(",") + "&d=" + dateStr;
    history.replaceState(null, "", location.pathname + qs + location.hash);
    const a = $("mp-share"); if (a) a.setAttribute("data-url", location.origin + location.pathname + qs);
  }
  function suggestions(text) {
    const s = text.trim().toLowerCase(), have = new Set(sel.map((c) => c.slug));
    let out = [];
    if (!s) { out = [own].concat(list.slice(0, 40)); out = out.filter((c) => c && !have.has(c.slug)); }
    else {
      const starts = [], inside = [];
      for (const c of list) { if (have.has(c.slug)) continue; const n = c.name.toLowerCase(); if (n.indexOf(s) === 0) starts.push(c); else if (n.indexOf(s) > 0 || c.label.toLowerCase().indexOf(s) >= 0 || c.tz.toLowerCase().replace(/_/g, " ").indexOf(s) >= 0) inside.push(c); }
      out = starts.concat(inside);
    }
    return out.slice(0, 8);
  }
  let active = -1, shown = [];
  function openList(text) {
    const ul = $("mp-list"); shown = suggestions(text); active = shown.length && text ? 0 : -1;
    ul.innerHTML = shown.map((c, i) => '<li role="option" id="mp-o' + i + '" data-i="' + i + '"' + (i === active ? ' class="on" aria-selected="true"' : "") + "><b>" + esc(c.name) + "</b> <span>" + esc(c.label) + "</span></li>").join("");
    ul.hidden = !shown.length; $("mp-q").setAttribute("aria-expanded", String(!ul.hidden));
  }
  function closeList() { $("mp-list").hidden = true; $("mp-q").setAttribute("aria-expanded", "false"); }
  function add(c) { if (!c || sel.length >= MAX || sel.some((x) => x.slug === c.slug)) return; sel.push(c); $("mp-q").value = ""; closeList(); draw(); $("mp-q").focus(); }

  if (!PAIR) {
    const qin = $("mp-q"), ul = $("mp-list");
    qin.addEventListener("input", () => openList(qin.value));
    qin.addEventListener("focus", () => openList(qin.value));
    qin.addEventListener("keydown", (e) => {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        if (ul.hidden) openList(qin.value);
        if (!shown.length) return; e.preventDefault();
        active = (active + (e.key === "ArrowDown" ? 1 : -1) + shown.length) % shown.length;
        ul.querySelectorAll("li").forEach((li, i) => { li.classList.toggle("on", i === active); if (i === active) li.setAttribute("aria-selected", "true"); else li.removeAttribute("aria-selected"); });
      } else if (e.key === "Enter") { e.preventDefault(); add(shown[active >= 0 ? active : 0]); }
      else if (e.key === "Escape") closeList();
    });
    ul.addEventListener("mousedown", (e) => { const li = e.target.closest("li"); if (li) { e.preventDefault(); add(shown[+li.dataset.i]); } });
    document.addEventListener("click", (e) => { if (!e.target.closest(".mp-add")) closeList(); });
    $("mp-chips").addEventListener("click", (e) => {
      const rm = e.target.closest("[data-rm]"), fi = e.target.closest("[data-first]");
      if (rm && sel.length > MIN_N) { sel.splice(+rm.dataset.rm, 1); draw(); }
      else if (fi && +fi.dataset.first > 0) { const [c] = sel.splice(+fi.dataset.first, 1); sel.unshift(c); draw(); }
    });
    const share = $("mp-share");
    if (share) share.addEventListener("click", () => {
      const u = share.getAttribute("data-url") || location.href;
      const done = () => { share.textContent = "Copied"; setTimeout(() => { share.textContent = "Copy link"; }, 1600); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(u).then(done, () => {}); else { const t = document.createElement("textarea"); t.value = u; document.body.appendChild(t); t.select(); try { document.execCommand("copy"); done(); } catch (er) { /* no copy */ } t.remove(); }
    });
  }
  const dateIn = $("mp-date");
  dateIn.value = dateStr;
  dateIn.addEventListener("change", () => { if (/^\d{4}-\d{2}-\d{2}$/.test(dateIn.value)) { dateStr = dateIn.value; draw(); } });
  const fmt = $("mp-fmt");
  const paintFmt = () => { fmt.textContent = h12 ? "12 h" : "24 h"; fmt.setAttribute("aria-pressed", String(!h12)); };
  fmt.addEventListener("click", () => { h12 = !h12; paintFmt(); draw(); });
  paintFmt();
  if (narrow.addEventListener) narrow.addEventListener("change", draw);
  draw();

  /* ---------- pair pages: the two live clocks and the difference now ---------- */
  const clocks = Array.prototype.slice.call(document.querySelectorAll("[data-clock]"));
  const nowEl = document.querySelector("[data-now]");
  function tick() {
    const ms = Date.now();
    clocks.forEach((el) => {
      const tz = el.dataset.clock, o = parts(tz, ms), h = el.dataset.h12 === "1";
      const hh = h ? (o.hour % 12) || 12 : pad(o.hour);
      el.textContent = hh + ":" + pad(o.minute) + ":" + pad(o.second) + (h ? (o.hour < 12 ? " AM" : " PM") : "");
      const sub = el.parentNode.querySelector("[data-date]");
      if (sub) sub.textContent = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric" }).format(new Date(ms)) + ", " + utc(offset(tz, ms)) + " " + abbr(tz, ms);
    });
    if (nowEl) {
      const a = nowEl.dataset.a, b = nowEl.dataset.b, d = offset(a, ms) - offset(b, ms);
      nowEl.textContent = d === 0 ? nowEl.dataset.an + " and " + nowEl.dataset.bn + " are on the same time right now." : nowEl.dataset.an + " is " + dur(d) + (d > 0 ? " ahead of " : " behind ") + nowEl.dataset.bn + " right now.";
    }
    setTimeout(tick, 1000 - (ms % 1000) + 5);
  }
  if (clocks.length || nowEl) tick();
})();
