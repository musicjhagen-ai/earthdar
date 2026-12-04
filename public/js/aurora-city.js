/* Earthdar aurora city pages (/northern-lights/<city>, /southern-lights/<city>) and their hubs: fills the live card under the small map and the
   live labels on the place tiles. Needs public/js/aurora-calc.js first (the same maths the data job and the push sender run).
   Data: ONE small file per page view, /data/aurora/state.json (written hourly by pipeline/aurora/build-aurora.mjs from NOAA SWPC and NOAA GFS; the Worker
   serves it from R2, the browser keeps it 5 minutes). Nothing is fetched from a third party here. The map's own OVATION grid (public/js/layers/space.js
   publishes it as window.EarthdarAurora) makes "Aurora now" fresher than the hourly file whenever the map has loaded.
   City card markup: src/aurora-pages.js (card()). A hub or the "Nearby places" list: <a class="tile" data-au="slug" data-lat data-lon>. */
(function () {
  "use strict";
  const A = window.AuroraCalc;
  if (!A) return;
  const $ = (id) => document.getElementById(id);
  const HOUR = 36e5;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
  const card = $("tonight"), tiles = Array.prototype.slice.call(document.querySelectorAll("a.tile[data-au]"));
  if (!card && !tiles.length) return;
  let P = null;
  try { P = card ? JSON.parse($("aurora-place").textContent) : null; } catch (e) { /* no card */ }

  /* ---------- formatting in the place's own time ---------- */
  const fmt = {};
  const clock = (ms, tz, h12) => {
    const k = tz + h12; const f = fmt[k] || (fmt[k] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: h12 ? "numeric" : "2-digit", minute: "2-digit", hour12: !!h12 }));
    return f.format(new Date(ms)).replace(/^24:/, "00:");
  };
  const hourLabel = (ms, tz, h12) => {
    const f = fmt["h" + tz + h12] || (fmt["h" + tz + h12] = new Intl.DateTimeFormat("en-US", { timeZone: tz, hour: "numeric", hour12: !!h12 }));
    const t = f.format(new Date(ms));
    return h12 ? t.replace(/\s?([AP])M/, (m, x) => x.toLowerCase()) : String(parseInt(t, 10) % 24).padStart(2, "0");
  };
  const dayName = (ms, tz) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(new Date(ms));
  const hoursText = (h) => Math.floor(h) + " h " + String(Math.round((h % 1) * 60)).padStart(2, "0") + " min";
  const skyWord = (c) => (c == null ? "" : c < 30 ? "clear" : c < 60 ? "partly cloudy" : "cloudy");

  /* ---------- OVATION: the map's fresh grid when it is there ---------- */
  function ovationAt(g, lat, lon) {   // g: 361 columns from longitude 0 (the first repeated), rows from latitude -90
    const x = ((lon % 360) + 360) % 360, y = Math.min(179.9999, Math.max(0, lat + 90)), x0 = Math.floor(x), y0 = Math.floor(y), fx = x - x0, fy = y - y0, W = 361;
    return (g[y0 * W + x0] * (1 - fx) + g[y0 * W + x0 + 1] * fx) * (1 - fy) + (g[(y0 + 1) * W + x0] * (1 - fx) + g[(y0 + 1) * W + x0 + 1] * fx) * fy;
  }

  /* ---------- the card ---------- */
  function paintCard(state, now) {
    const o = A.outlook(P, state, now), tz = P.tz, h12 = P.h12, need = P.need;
    const set = (id, html) => { const e = $(id); if (e) e.innerHTML = html; };
    const tag = $("au-tag");
    if (tag) { tag.textContent = o.label; tag.hidden = false; tag.setAttribute("data-i", String(o.idx)); tag.title = "Chance of seeing the " + P.kind.toLowerCase() + " here tonight"; }
    // an aurora storm now or forecast (the alert state of the data job: Kp 6+, a G2 watch, a power surge)
    const sr = $("au-storm-row"), al = state.alert;
    if (sr) { sr.hidden = !(al && al.active && al.headline); if (!sr.hidden) set("au-storm", "<b>" + esc(al.headline) + "</b>"); }
    const sky = o.cloud == null ? "" : " · " + skyWord(o.cloud);
    set("au-chance", o.mode === "none" ? "None · no darkness tonight" : o.label === "Unknown" ? "Unknown" : "<b>" + esc(o.label) + "</b>" + sky);

    // Kp forecast: the peak tonight and when
    if (o.kpPeak != null) {
      const peakRow = A.kpRows(state).filter((r) => r.kp === o.kpPeak && r.t < (o.b || now + 12 * HOUR) && r.t + 3 * HOUR > Math.max(o.a || now, now)).pop();
      set("au-kp", "<b>" + o.kpPeak.toFixed(1) + "</b> peak" + (peakRow ? " · " + esc(hourLabel(peakRow.t, tz, h12) + " to " + hourLabel(peakRow.t + 3 * HOUR, tz, h12)) : ""));
    } else set("au-kp", o.mode === "none" ? "" : "Unavailable");

    // OVATION now: the fresh grid of the map, else the hourly file
    const live = window.EarthdarAurora && window.EarthdarAurora.grid;
    const now0 = live ? Math.round(ovationAt(window.EarthdarAurora.grid, P.lat, P.lon)) : o.now;
    const obs = live ? window.EarthdarAurora.obs : state.ovation && state.ovation.obs;
    set("au-now", now0 == null ? "Unavailable" : "<b>" + now0 + "%</b>" + (obs ? " at " + esc(clock(Date.parse(obs), tz, h12)) : ""));

    // dark hours
    if (o.mode === "none") set("au-dark", "No darkness tonight");
    else if (o.mode === "all") set("au-dark", "Dark all day");
    else set("au-dark", (o.a <= now && now < o.b ? "Dark now, until " + esc(clock(o.b, tz, h12)) : esc(clock(o.a, tz, h12)) + " to " + esc(clock(o.b, tz, h12))) + " · " + hoursText((o.b - o.a) / HOUR));
    set("au-moon", Math.round(o.moon * 100) + "% lit");

    // clouds: the average over the dark hours and the clearest 3-hour block in them
    const slots = o.slots.filter((s) => s.dark && s.cloud != null && s.t + 3 * HOUR > Math.max(o.a || 0, now));
    if (o.cloud == null) set("au-cloud", o.mode === "none" ? "" : "Unavailable");
    else {
      const clear = slots.slice().sort((a, b) => a.cloud - b.cloud)[0];
      set("au-cloud", "<b>" + o.cloud + "%</b> average" + (clear && slots.length > 1 ? " · clearest " + esc(hourLabel(clear.t + 1.5 * HOUR, tz, h12)) + " (" + (Math.round(+clear.cloud) || 0) + "%)" : ""));
    }

    // where to look
    const arrow = $("au-arrow"); if (arrow) arrow.setAttribute("transform", "rotate(" + Math.round(o.look.bearing) + " 20 20)");
    const how = o.look.mode === "overhead" ? "overhead and all around" : o.look.mode === "equator" ? "toward the " + (P.south ? "north" : "south") + " in a storm" : "low on the horizon";
    set("au-look-t", esc(cap(o.look.dir)) + " (" + Math.round(o.look.bearing) + "°) · " + how);

    paintSlots(o, tz, h12);
    paintChart(state, o, now);
    const src = $("au-src");
    if (src) {
      const age = Math.max(0, Math.round((now - Date.parse(state.updated)) / 6e4));
      src.textContent = "Updated " + clock(Date.parse(state.updated), tz, h12) + " (" + (age < 90 ? age + " min" : Math.round(age / 60) + " h") + " ago) · NOAA SWPC, NOAA GFS";
    }
    return o;
  }

  /** the next 24 hours in the 3-hour blocks of the Kp forecast: time, Kp, cloud, dark */
  function paintSlots(o, tz, h12) {
    const box = $("au-slots");
    if (!box || !o.slots.length) { if (box) box.innerHTML = ""; return; }
    const th = (s) => "<th scope=\"col\">" + esc(hourLabel(s.t, tz, h12)) + "</th>";
    const kp = (s) => "<td class=\"" + (A.kpInt(s.kp) >= P.raw ? "hit" : "") + "\">" + s.kp.toFixed(1) + "</td>";
    const cl = (s) => "<td>" + (s.cloud == null ? "" : Math.round(+s.cloud) || 0) + "</td>";
    const dk = (s) => "<td class=\"" + (s.dark ? "d" : "") + "\">" + (s.dark ? "Dark" : "") + "</td>";
    box.innerHTML = '<table class="fc au-slot-table" aria-label="Next 24 hours"><thead><tr><th scope="col">Hour</th>' + o.slots.map(th).join("") + "</tr></thead><tbody>" +
      "<tr><th scope=\"row\">Kp</th>" + o.slots.map(kp).join("") + "</tr><tr><th scope=\"row\">Cloud %</th>" + o.slots.map(cl).join("") + "</tr><tr><th scope=\"row\">Sky</th>" + o.slots.map(dk).join("") + "</tr></tbody></table>";
  }

  /** the Kp forecast of the next three days against the Kp needed here: one bar per 3 hours, green when it reaches the line */
  function paintChart(state, o, now) {
    const box = $("au-chart"); if (!box) return;
    const rows = A.kpRows(state).filter((r) => r.t + 3 * HOUR > now - 3 * HOUR);
    if (rows.length < 4) { box.innerHTML = ""; return; }
    const W = 720, Hh = 200, L = 38, R = 8, T = 14, B = 48, bw = (W - L - R) / rows.length, y = (k) => T + (Hh - T - B) * (1 - Math.min(9, k) / 9);
    let s = '<svg viewBox="0 0 ' + W + " " + Hh + '" role="img" aria-label="Kp forecast for the next three days, peak ' + Math.max.apply(null, rows.map((r) => r.kp)).toFixed(1) + (P.need > 0 ? ", " + P.need + ' needed here">' : '">');
    for (const k of [0, 3, 6, 9]) s += '<line class="g" x1="' + L + '" x2="' + (W - R) + '" y1="' + y(k) + '" y2="' + y(k) + '"/><text class="a" x="' + (L - 6) + '" y="' + (y(k) + 6) + '" text-anchor="end">' + k + "</text>";
    rows.forEach((r, i) => {
      const hit = A.kpInt(r.kp) >= P.raw, x = L + i * bw, top = y(r.kp), cur = r.t <= now && r.t + 3 * HOUR > now;
      s += '<rect class="' + (hit ? "b hit" : "b") + (r.src === "p" ? " p" : "") + '" x="' + (x + 1.5) + '" y="' + top + '" width="' + (bw - 3) + '" height="' + Math.max(1, y(0) - top) + '"><title>' + esc(dayName(r.t, P.tz) + " " + hourLabel(r.t, P.tz, P.h12) + ": Kp " + r.kp.toFixed(1)) + "</title></rect>";
      if (cur) s += '<path class="n" d="M' + (x + bw / 2) + " " + (T - 2) + "V" + y(0) + '"/>';
      const dh = new Intl.DateTimeFormat("en-US", { timeZone: P.tz, hour: "numeric", hourCycle: "h23" }).format(new Date(r.t + 1));
      if (parseInt(dh, 10) < 3 && (i === 0 || parseInt(new Intl.DateTimeFormat("en-US", { timeZone: P.tz, hour: "numeric", hourCycle: "h23" }).format(new Date(rows[i - 1].t + 1)), 10) >= 21))
        s += '<path class="t" d="M' + x + " " + (y(0)) + "V" + (y(0) + 8) + '"/><text class="a" x="' + (x + 5) + '" y="' + (Hh - 12) + '">' + esc(dayName(r.t + 3 * HOUR, P.tz)) + "</text>";
    });
    if (P.need > 0 && P.need <= 9) s += '<path class="l" d="M' + L + " " + y(P.need - 0.5) + "H" + (W - R) + '"/><text class="a l" x="' + (W - R - 4) + '" y="' + (y(P.need - 0.5) - 6) + '" text-anchor="end">Kp ' + P.need + " needed</text>";
    box.innerHTML = s + "</svg>";
  }

  /* ---------- tiles: the chance next to each place name ---------- */
  function paintTiles(state, now) {
    const list = [];
    tiles.forEach((t) => {
      const slug = t.getAttribute("data-au"), lat = parseFloat(t.getAttribute("data-lat")), lon = parseFloat(t.getAttribute("data-lon"));
      if (!isFinite(lat) || !isFinite(lon) || !state.places[slug]) return;
      const o = A.outlook({ slug, lat, lon }, state, now);
      let l = t.querySelector(".au-live");
      if (!l) { l = document.createElement("span"); l.className = "au-live"; const tag = t.querySelector(".tag"); if (tag) tag.appendChild(l); }
      l.textContent = o.label; l.setAttribute("data-i", String(o.idx)); l.title = "Chance tonight: " + o.label + (o.kpPeak != null ? ", Kp " + o.kpPeak.toFixed(1) + " forecast, " + o.need + " needed" : "");
      list.push([t, o]);
    });
    const best = $("best");
    if (best) {
      const top = list.filter(([, o]) => o.mode !== "none" && o.kpPeak != null && o.idx >= 2)
        .sort((a, b) => b[1].idx - a[1].idx || (b[1].kpPeak - b[1].need) - (a[1].kpPeak - a[1].need) || (a[1].cloud || 0) - (b[1].cloud || 0)).slice(0, 6);
      const box = best.querySelector(".tiles"); box.textContent = "";
      top.forEach(([t]) => { const c = t.cloneNode(true); c.removeAttribute("data-au"); box.appendChild(c); });
      const n = $("best-n"); if (n) n.textContent = String(top.length);
      best.hidden = !top.length;
    }
  }

  /* ---------- the Aurora alerts button (the bell's own choice, "Aurora tonight") ---------- */
  function alertsButton() {
    const b = $("au-alert"); if (!b) return;
    const sync = () => { const A2 = window.EarthdarAlerts; if (!A2) return; b.hidden = false; b.setAttribute("aria-pressed", String(A2.has("aurora"))); b.textContent = A2.has("aurora") ? "Aurora alerts on" : "Aurora alerts"; };
    const hook = () => { const A2 = window.EarthdarAlerts; if (!A2 || b.__hooked) return; b.__hooked = true; A2.onChange(sync); b.addEventListener("click", () => A2.toggle("aurora")); sync(); };
    if (window.EarthdarAlerts) hook(); else document.addEventListener("earthdar:alerts", hook, { once: true });
  }

  /* ---------- run ---------- */
  let STATE = null;
  const run = () => { if (!STATE) return; const now = Date.now(); if (card && P) paintCard(STATE, now); paintTiles(STATE, now); };
  fetch("/data/aurora/state.json", { credentials: "omit" }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).then((s) => { STATE = s; run(); })
    .catch(() => { const c = $("au-chance"); if (c) c.textContent = "Unavailable"; });
  document.addEventListener("earthdar:aurora", () => { if (STATE && card && P) paintCard(STATE, Date.now()); });
  setInterval(run, 5 * 60000);
  if (card) alertsButton();
})();
