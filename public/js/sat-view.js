/* The visible-pass pages: /satellite-passes (the hub), /satellite-passes/<city> and /starlink-train. The page is a static file; this script loads the small orbit file
   (/api/orbits, written by pipeline/sats/build-orbits.mjs; the committed /data/static/orbits-seed.json when that is not there), asks public/js/sat-engine.js for the
   passes of the place (everything is computed in the browser) and draws the list, the next pass and the sky path of each pass.
   The place is never saved: not in storage, not in the address, not sent anywhere. "Locate" reads the device position once into this page's memory only. */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const root = $("passes"), cfgEl = $("passes-page");
  if (!root || !cfgEl) return;
  const E = window.SatEngine, CFG = JSON.parse(cfgEl.textContent), MODE = CFG.mode;
  const list = $("pp-list"), nextEl = $("pp-next"), whereEl = $("pp-where"), dataEl = $("pp-data"), tabsEl = $("pp-tabs"), q = $("pp-q"), res = $("pp-res");
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const MINUS = "−", ARROW = "→", APPROX = "≈";
  const browserTz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (e) { return "UTC"; } })();
  const NOUN = { iss: "ISS", tiangong: "Tiangong", hubble: "Hubble", starlink: "Starlink" };
  const SITES = CFG.sites || {};

  if (!E || !window.satellite) { list.innerHTML = '<p class="pp-wait">The satellite math did not load</p>'; return; }
  E.use(window.satellite);

  /* ---------- formatting ---------- */
  const fm = {};
  const fmt = (tz, key, o) => fm[tz + "|" + key] || (fm[tz + "|" + key] = new Intl.DateTimeFormat([], Object.assign({ timeZone: tz }, o)));
  const tHM = (ms, tz) => fmt(tz, "hm", { hour: "numeric", minute: "2-digit" }).format(ms);
  const tHMS = (ms, tz) => fmt(tz, "hms", { hour: "numeric", minute: "2-digit", second: "2-digit" }).format(ms);
  const dLong = (ms, tz) => fmt(tz, "dl", { weekday: "short", month: "short", day: "numeric" }).format(ms);
  const dKey = (ms, tz) => fmt(tz, "dk", { year: "numeric", month: "2-digit", day: "2-digit" }).format(ms);
  const dShort = (ms, tz) => fmt(tz, "ds", { month: "short", day: "numeric" }).format(ms);
  const dTime = (ms, tz) => fmt(tz, "dt", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }).format(ms);
  const mag = (m, est) => (est ? APPROX : "") + (m < 0 ? MINUS : "+") + Math.abs(m).toFixed(1);
  const dur = (ms) => { const s = Math.round(ms / 1000); return s < 90 ? s + " s" : Math.floor(s / 60) + " min" + (s % 60 >= 5 && s < 600 ? " " + (s % 60) + " s" : ""); };
  const inText = (ms) => { const m = Math.round(ms / 60000); if (m < 1) return "now"; if (m < 60) return m + " min"; const h = Math.floor(m / 60); if (h < 24) return h + " h " + (m % 60) + " min"; const d = Math.round(m / 1440); return d + (d === 1 ? " day" : " days"); };
  const deg = (v) => Math.round(v) + "°";
  const coordText = (lat, lon) => Math.abs(lat).toFixed(2) + "° " + (lat >= 0 ? "N" : "S") + ", " + Math.abs(lon).toFixed(2) + "° " + (lon >= 0 ? "E" : "W");

  /* ---------- state ---------- */
  let place = CFG.place ? Object.assign({ kind: "city" }, CFG.place) : null;
  let data = null, passes = [], filter = "all", job = 0, running = false, note = "";
  const openSet = new Set();   // the rows the visitor has opened (kept while the list is drawn again)
  const cities = (CFG.cities || []).map((c) => ({ slug: c[0], name: c[1], sub: c[2], lat: c[3], lon: c[4], alt: c[5], tz: c[6], k: (c[1] + " " + c[2]).toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "") }));
  const cityOf = (slug) => cities.find((c) => c.slug === slug);

  /* ---------- the sky drawing ---------- */
  // Seen looking up: north at the top, east on the left (the way a sky chart is held over your head), the zenith in the middle, the horizon the outer ring.
  function skyPlot(p, big) {
    const S = big ? 300 : 56, c = S / 2, R = big ? 124 : 25, w = big ? 2.4 : 1.5;
    const pt = (az, el) => { const r = (R * (90 - Math.max(0, el))) / 90, a = (az * Math.PI) / 180; return [c - r * Math.sin(a), c - r * Math.cos(a)]; };
    const f1 = (n) => Math.round(n * 10) / 10;
    const line = (t) => t.map((x) => { const q2 = pt(x[0], x[1]); return f1(q2[0]) + "," + f1(q2[1]); }).join(" ");
    const tracks = p.tracks && p.tracks.length ? p.tracks : [p.track];
    let g = "";
    if (big) {
      g += '<rect x=".5" y=".5" width="' + (S - 1) + '" height="' + (S - 1) + '" fill="var(--paper)" stroke="var(--ink)"/>';
      g += '<circle cx="' + c + '" cy="' + c + '" r="' + R + '" fill="#fff" stroke="var(--ink)" stroke-width="1.5"/>';
      g += '<circle cx="' + c + '" cy="' + c + '" r="' + (R * 2) / 3 + '" fill="none" stroke="var(--ink)" stroke-width=".6" stroke-dasharray="3 3" opacity=".55"/><circle cx="' + c + '" cy="' + c + '" r="' + R / 3 + '" fill="none" stroke="var(--ink)" stroke-width=".6" stroke-dasharray="3 3" opacity=".55"/>';
      g += '<path d="M' + (c - R) + " " + c + "H" + (c + R) + "M" + c + " " + (c - R) + "V" + (c + R) + '" stroke="var(--ink)" stroke-width=".6" opacity=".4"/>';
      g += '<g font-family="var(--font-mono)" font-size="12" font-weight="600" text-anchor="middle" fill="var(--ink)"><text x="' + c + '" y="14">N</text><text x="' + c + '" y="' + (S - 5) + '">S</text><text x="9" y="' + (c + 4) + '">E</text><text x="' + (S - 9) + '" y="' + (c + 4) + '">W</text></g>';
      g += '<g font-family="var(--font-mono)" font-size="9" fill="var(--ink)" opacity=".7"><text x="' + (c + 3) + '" y="' + (c - R / 3 + 10) + '">60°</text><text x="' + (c + 3) + '" y="' + (c - (R * 2) / 3 + 10) + '">30°</text></g>';
    } else {
      g += '<circle cx="' + c + '" cy="' + c + '" r="' + R + '" fill="#fff" stroke="var(--ink)" stroke-width="1"/><circle cx="' + c + '" cy="' + c + '" r="' + R / 2 + '" fill="none" stroke="var(--ink)" stroke-width=".5" opacity=".45"/>';
    }
    tracks.forEach((t, i) => { g += '<polyline points="' + line(t) + '" fill="none" stroke="var(--ink)" stroke-width="' + (tracks.length > 1 && t !== p.track ? w * 0.6 : w) + '" stroke-linejoin="round" stroke-linecap="round"' + (tracks.length > 1 && t !== p.track ? ' opacity=".6"' : "") + "/>"; });
    // the satellites of a train at its busiest moment
    if (p.dots) p.dots.forEach((d) => { const q2 = pt(d[0], d[1]); g += '<circle cx="' + f1(q2[0]) + '" cy="' + f1(q2[1]) + '" r="' + (big ? 3.4 : 1.6) + '" fill="#fff" stroke="var(--ink)" stroke-width="' + (big ? 1.4 : 0.8) + '"/>'; });
    // start: a green dot; end: an arrow along the last stretch; highest: a white square
    const first = tracks[0][0], lastT = tracks[tracks.length - 1], last = lastT[lastT.length - 1], prev = lastT[Math.max(0, lastT.length - 2)];
    const a = pt(first[0], first[1]), b = pt(last[0], last[1]), b0 = pt(prev[0], prev[1]);
    g += '<circle cx="' + f1(a[0]) + '" cy="' + f1(a[1]) + '" r="' + (big ? 5.5 : 2.6) + '" fill="var(--green)" stroke="var(--ink)" stroke-width="' + (big ? 1.5 : 0.9) + '"/>';
    const ang = Math.atan2(b[1] - b0[1], b[0] - b0[0]), L = big ? 11 : 5.5, W = big ? 6 : 3;
    const tip = [b[0] + Math.cos(ang) * L * 0.5, b[1] + Math.sin(ang) * L * 0.5], base = [b[0] - Math.cos(ang) * L * 0.5, b[1] - Math.sin(ang) * L * 0.5];
    g += '<polygon points="' + f1(tip[0]) + "," + f1(tip[1]) + " " + f1(base[0] - Math.sin(ang) * W) + "," + f1(base[1] + Math.cos(ang) * W) + " " + f1(base[0] + Math.sin(ang) * W) + "," + f1(base[1] - Math.cos(ang) * W) + '" fill="var(--ink)"/>';
    if (big) { const m = pt(p.max.az, p.max.el); g += '<rect x="' + f1(m[0] - 5) + '" y="' + f1(m[1] - 5) + '" width="10" height="10" fill="#fff" stroke="var(--ink)" stroke-width="1.6"><title>Highest ' + deg(p.max.el) + "</title></rect>"; }
    const label = "Path across the sky from " + E.compass(p.start.az) + " to " + E.compass(p.end.az) + ", highest " + deg(p.max.el) + " in the " + E.compass(p.max.az);
    return '<svg class="' + (big ? "sky-big" : "sky-mini") + '" viewBox="0 0 ' + S + " " + S + '" width="' + S + '" height="' + S + '" role="img" aria-label="' + esc(label) + '">' + g + "</svg>";
  }

  /* ---------- the list ---------- */
  const kindName = (p) => (p.kind === "starlink" ? (p.mode === "train" ? "Starlink train" : "Starlink") : p.name);
  const launchText = (b) => { if (!b) return ""; const when = b.date ? dShort(Date.parse(b.date + "T12:00:00Z"), "UTC") : ""; const site = b.site ? SITES[b.site] || b.site : ""; return [when, site].filter(Boolean).join(" · "); };
  const batchOf = (p) => (data && p.batch ? data.batches.find((b) => b.id === p.batch) : null);
  const tzOf = () => (place && place.tz) || browserTz;

  function row(p, i) {
    const tz = tzOf(), now = Date.now(), live = p.start.t <= now && p.end.t >= now;
    const est = p.kind === "starlink";
    const open = openSet.has(i);
    return '<article class="pass' + (live ? " is-now" : "") + (open ? " is-open" : "") + '" data-i="' + i + '" data-kind="' + p.kind + (p.mode ? " " + p.mode : "") + '">' +
      '<button type="button" class="pass-h" aria-expanded="' + open + '" title="Show the path across the sky">' +
      '<span class="pc-k"><span class="ptag">' + esc(kindName(p)) + "</span>" + (MODE === "train" && batchOf(p) ? '<small class="pc-l">' + esc(launchText(batchOf(p))) + "</small>" : "") + "</span>" +
      '<span class="pc-t"><b>' + (live ? "Now" : tHM(p.start.t, tz)) + "</b><small>" + dur(p.dur) + (p.count > 1 ? " · " + p.count + " sats" : "") + "</small></span>" +
      '<span class="pc-r"><span class="pc-m"><b>' + deg(p.max.el) + "</b><small>" + E.compass(p.max.az) + "</small></span>" +
      '<span class="pc-d">' + E.compass(p.start.az) + " " + ARROW + " " + E.compass(p.end.az) + "</span>" +
      '<span class="pc-b" title="Brightness (magnitude): lower is brighter' + (est ? "; a Starlink figure is a rough estimate" : "") + '">' + mag(p.mag, est) + "</span></span>" +
      '<span class="pc-s">' + skyPlot(p, false) + "</span></button>" +
      '<div class="pass-x"' + (open ? ">" + detail(p) : " hidden>") + "</div></article>";
  }
  function detail(p) {
    const tz = tzOf(), est = p.kind === "starlink", b = batchOf(p);
    const r = (label, t, o) => "<tr><th scope=\"row\">" + label + "</th><td>" + tHMS(t, tz) + "</td><td>" + E.compass(o.az) + " " + deg(o.az) + "</td><td>" + deg(o.el) + "</td></tr>";
    let kv = '<table class="pp-kv"><thead><tr><th></th><th>Time</th><th>Direction</th><th>Height</th></tr></thead><tbody>' + r("Start", p.start.t, p.start) + r("Highest", p.max.t, p.max) + r("End", p.end.t, p.end) + "</tbody></table>";
    const rows = [["Brightness", mag(p.mag, est)], ["Duration", dur(p.dur)]];
    if (p.max.range) rows.push(["Distance", Math.round(p.max.range).toLocaleString() + " km"]);
    if (p.mode) rows.push(["Satellites", String(p.count) + (p.mode === "train" ? " in a line, " + Math.round(p.spread) + "° long" : " one after another")]);
    if (b) rows.push(["Launch", '<a href="/starlink-train">' + esc(launchText(b)) + "</a>"]);
    kv += '<dl class="pp-dl">' + rows.map((x) => "<dt>" + x[0] + "</dt><dd>" + (x[0] === "Launch" ? x[1] : esc(x[1])) + "</dd>").join("") + "</dl>";
    return '<div class="pass-big">' + skyPlot(p, true) + '<div class="pass-kv">' + kv + "</div></div>";
  }

  // a pass that never climbs above 15 degrees is mostly haze and rooftops: left out (the engine still finds it, as Heavens-Above lists it)
  const peak = (p) => (p.max.top == null ? p.max.el : p.max.top);
  // far north (or south) the ISS never climbs that high: when fewer than three passes reach 15 degrees the limit falls back to the 10 degrees the engine works with
  const minPeak = () => { const now = Date.now(); return passes.filter((p) => p.end.t >= now && peak(p) >= 15).length >= 3 ? 15 : 10; };
  function visible() {
    const now = Date.now(), lim = minPeak(), tz = tzOf();
    let v = passes.filter((p) => p.end.t >= now && peak(p) >= lim && (filter === "all" || (filter === "starlink" ? p.kind === "starlink" : p.kind === filter)));
    // All: a night keeps its two brightest strings of single Starlinks (the Starlink tab lists every one), so the ISS stays easy to find; trains always stay
    if (filter === "all" && MODE !== "train") {
      const nights = {}, keep = new Set();
      v.filter((p) => p.mode === "string").forEach((p) => { (nights[dKey(p.start.t, tz)] = nights[dKey(p.start.t, tz)] || []).push(p); });
      Object.values(nights).forEach((l) => l.sort((a, b) => a.mag - b.mag).slice(0, 2).forEach((p) => keep.add(p)));
      v = v.filter((p) => p.mode !== "string" || keep.has(p));
    }
    return v.sort((a, b) => a.t - b.t);
  }

  function render() {
    const tz = tzOf(), now = Date.now(), v = visible();
    const today = dKey(now, tz);
    let tm = now + 24 * 36e5; if (dKey(tm, tz) === today) tm += 3 * 36e5;   // a 25-hour day
    const tomorrow = dKey(tm, tz);
    let html = "", day = "";
    html += '<div class="pass-cols" aria-hidden="true"><span>Object</span><span>Start</span><span>Highest</span><span>Path</span><span>Mag</span><span>Sky</span></div>';
    v.forEach((p) => {
      const k = dKey(p.start.t, tz);
      if (k !== day) { day = k; html += '<h3 class="pass-day">' + (k === today ? "Today" : k === tomorrow ? "Tomorrow" : "") + (k === today || k === tomorrow ? " · " : "") + dLong(p.start.t, tz) + "</h3>"; }
      html += row(p, passes.indexOf(p));
    });
    if (!v.length) html = running ? '<p class="pp-wait">Computing</p>' : '<p class="pp-wait">No passes in the next ' + (MODE === "train" ? CFG.trainDays : CFG.days) + " nights</p>";
    else if (running) html += '<p class="pp-wait">Computing</p>';
    list.innerHTML = html;
    renderNext(v);
  }
  function renderNext(v) {
    if (!nextEl) return;
    v = v || visible();
    const tz = tzOf(), now = Date.now(), p = v[0];
    if (!p) { nextEl.hidden = true; return; }
    const live = p.start.t <= now;
    nextEl.hidden = false;
    nextEl.className = "pp-next" + (live ? " is-now" : "");
    nextEl.innerHTML = '<span class="nx-l">' + (live ? "Now" : "Next") + '</span><span class="nx-b"><b>' + esc(kindName(p)) + "</b> " + (live ? "until " + tHM(p.end.t, tz) : "in " + inText(p.start.t - now) + " · " + dTime(p.start.t, tz)) +
      " · " + deg(p.max.el) + " " + E.compass(p.max.az) + " · " + E.compass(p.start.az) + " " + ARROW + " " + E.compass(p.end.az) + " · " + mag(p.mag, p.kind === "starlink") + "</span>";
  }
  list.addEventListener("click", (e) => {
    const h = e.target.closest(".pass-h"); if (!h) return;
    const art = h.parentNode, x = art.querySelector(".pass-x"), i = Number(art.dataset.i), open = h.getAttribute("aria-expanded") !== "true";
    h.setAttribute("aria-expanded", String(open));
    if (open && !x.innerHTML) x.innerHTML = detail(passes[i]);
    x.hidden = !open; art.classList.toggle("is-open", open);
    if (open) openSet.add(i); else openSet.delete(i);
  });

  /* ---------- the launches table (Starlink train page) ---------- */
  function renderLaunches() {
    const el = $("pp-launches"); if (!el || !data) return;
    const now = Date.now();
    const rows = data.batches.slice().sort((a, b) => (b.date || "").localeCompare(a.date || "")).map((b) => {
      let shape = "";
      try { shape = E.tight(b, now, E.DEFAULTS) ? "Train" : "Spread"; } catch (e) { shape = ""; }
      const age = b.date ? Math.max(0, Math.round((now - Date.parse(b.date + "T00:00:00Z")) / 864e5)) : null;
      return "<tr" + (shape === "Train" ? ' class="is-train"' : "") + "><td>" + (b.date ? dShort(Date.parse(b.date + "T12:00:00Z"), "UTC") : b.id) + "</td><td>" + (age === null ? "" : age + (age === 1 ? " day" : " days")) + "</td><td>" + esc(b.site ? SITES[b.site] || b.site : "") + "</td><td>" + b.sats.length + "</td><td>" + Math.round(b.alt) + " km</td><td>" + shape + "</td></tr>";
    });
    el.innerHTML = '<table class="sky-table pp-launch"><thead><tr><th>Launch</th><th>Ago</th><th>From</th><th>Sats</th><th>Height</th><th>Now</th></tr></thead><tbody>' + rows.join("") + "</tbody></table>";
  }

  /* ---------- computing ---------- */
  const tick = () => new Promise((r) => setTimeout(r, 0));
  async function compute() {
    if (!data || !place) return;
    const my = ++job; running = true; passes = []; openSet.clear();
    const obs = E.observer(place.lat, place.lon, place.alt || 0), now = Date.now();
    const t0 = now - 10 * 60000, t1 = now + CFG.days * 864e5, tS = now + CFG.trainDays * 864e5;
    render();
    await tick();
    const grid = E.makeGrid(obs, t0, t1, {});
    const gridS = E.makeGrid(obs, t0, tS, { coarse: 60000 });   // a pass of a low Starlink lasts minutes: a minute is fine enough, and half the work
    const cache = new Map();   // sky states shared by the satellites of the launches
    const add = (arr) => { arr.forEach((p) => passes.push(p)); };
    if (MODE !== "train") for (const o of data.fixed) { add(E.predict(o, obs, t0, t1, { grid })); if (my !== job) return; render(); await tick(); if (my !== job) return; }
    for (const b of data.batches) { add(E.predictBatch(b, obs, t0, tS, { grid: gridS, coarse: 60000, cache })); if (my !== job) return; await tick(); if (my !== job) return; }
    running = false; render();
  }

  /* ---------- the place ---------- */
  function nearestCity(lat, lon) {
    let best = null, bd = 1e9; const r = Math.PI / 180;
    for (const c of cities) { const d = Math.acos(Math.min(1, Math.sin(lat * r) * Math.sin(c.lat * r) + Math.cos(lat * r) * Math.cos(c.lat * r) * Math.cos((lon - c.lon) * r))); if (d < bd) { bd = d; best = c; } }
    return best;
  }
  function paintPlace() {
    if (!whereEl || !place) return;
    let sub = place.sub || "";
    if (place.kind === "geo") { const n = nearestCity(place.lat, place.lon); sub = coordText(place.lat, place.lon) + (n ? " · near " + n.name : ""); }
    else if (place.kind === "guess") sub = "From your time zone";
    whereEl.innerHTML = "<b>" + esc(place.name) + "</b><span>" + esc(sub) + "</span>";
    const loc = $("pp-loc"); if (loc) loc.setAttribute("aria-pressed", String(place.kind === "geo"));
  }
  function setPlace(p) { place = p; paintPlace(); compute(); }
  function say(text) { note = text; paintData(); if (text) setTimeout(() => { if (note === text) { note = ""; paintData(); } }, 4000); }
  function locate() {
    if (!navigator.geolocation) { say("Location is not available"); return; }
    say("Locating");
    navigator.geolocation.getCurrentPosition((pos) => {
      setPlace({ kind: "geo", name: "Your location", lat: pos.coords.latitude, lon: pos.coords.longitude, alt: Math.max(0, pos.coords.altitude || 0), tz: browserTz });
      say("");
    }, (err) => say(err && err.code === 1 ? "Location is blocked in this browser" : "Location is not available"), { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
  }
  $("pp-loc") && $("pp-loc").addEventListener("click", locate);

  /* the time zone's biggest listed city: the place of a visitor who has not shared one */
  function guess() {
    const t = CFG.guess || {};
    let g = t[browserTz];
    if (!g) {   // a zone that is not listed: the biggest city that keeps the same clock right now
      const now = Date.now(), off = (tz) => { const p = {}; new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(now).forEach((x) => { p[x.type] = x.value; }); return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(now / 1000) * 1000; };
      let mine = null; try { mine = off(browserTz); } catch (e) { mine = null; }
      let pool = Object.entries(t).filter(([tz]) => { try { return mine !== null && off(tz) === mine; } catch (e) { return false; } });
      const pre = browserTz.split("/")[0], same = pool.filter(([tz]) => tz.split("/")[0] === pre);
      if (same.length) pool = same;
      if (pool.length) g = pool.sort((a, b) => b[1][5] - a[1][5])[0][1];
    }
    if (!g) g = t["America/New_York"] || Object.values(t)[0];
    if (!g) return null;
    const c = cityOf(g[0]);
    return { kind: "guess", slug: g[0], name: g[1], lat: g[2], lon: g[3], alt: g[4], tz: c ? c.tz : browserTz };
  }

  /* ---------- the search box ---------- */
  function find(text) {
    const words = text.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").split(/\s+/).filter(Boolean);
    if (!words.length) return [];
    return cities.filter((c) => words.every((w) => (" " + c.k).indexOf(" " + w) >= 0)).sort((a, b) => (a.name.toLowerCase().startsWith(words[0]) ? 0 : 1) - (b.name.toLowerCase().startsWith(words[0]) ? 0 : 1)).slice(0, 8);
  }
  let sel = -1;
  function paintResults(items) {
    if (!res) return;
    sel = -1;
    res.innerHTML = items.map((c) => '<li><button type="button" data-slug="' + c.slug + '"><b>' + esc(c.name) + "</b> <span>" + esc(c.sub) + "</span></button></li>").join("");
    res.hidden = !items.length;
  }
  function choose(slug) {
    const c = cityOf(slug); if (!c) return;
    res.hidden = true; q.value = "";
    setPlace({ kind: "city", slug: c.slug, name: c.name, sub: c.sub, lat: c.lat, lon: c.lon, alt: c.alt, tz: c.tz });   // the city pages are cut (src/keep.js): every page shows the passes in place
  }
  if (q && res) {
    q.addEventListener("input", () => paintResults(find(q.value)));
    q.addEventListener("keydown", (e) => {
      const b = [...res.querySelectorAll("button")];
      if (e.key === "ArrowDown" || e.key === "ArrowUp") { if (!b.length) return; e.preventDefault(); sel = (sel + (e.key === "ArrowDown" ? 1 : -1) + b.length) % b.length; b.forEach((x, i) => x.classList.toggle("on", i === sel)); }
      else if (e.key === "Enter") { e.preventDefault(); const t = b[sel >= 0 ? sel : 0]; if (t) choose(t.dataset.slug); }
      else if (e.key === "Escape") { res.hidden = true; }
    });
    res.addEventListener("click", (e) => { const b = e.target.closest("button"); if (b) choose(b.dataset.slug); });
    document.addEventListener("click", (e) => { if (!e.target.closest(".pp-place")) res.hidden = true; });
  }

  /* ---------- the tabs ---------- */
  if (tabsEl) tabsEl.addEventListener("click", (e) => {
    const b = e.target.closest("button"); if (!b) return;
    filter = b.dataset.f;
    tabsEl.querySelectorAll("button").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
    render();
  });

  /* ---------- the orbit file ---------- */
  async function getJson(url) { const r = await fetch(url, { credentials: "omit" }); if (!r.ok) throw new Error(url + " " + r.status); return r.json(); }
  async function loadOrbits() {
    let a = null, b = null;
    try { a = await getJson("/api/orbits"); } catch (e) { a = null; }
    // the committed copy is the fallback, and wins when the live file is missing or older
    if (!a || Date.now() - Date.parse(a.made) > 3 * 864e5) { try { b = await getJson("/data/static/orbits-seed.json"); } catch (e) { b = null; } }
    const pick = a && b ? (Date.parse(b.made) > Date.parse(a.made) ? b : a) : a || b;
    if (!pick) throw new Error("no orbit data");
    return pick;
  }
  function paintData() {
    if (!dataEl) return;
    if (note) { dataEl.textContent = note; dataEl.classList.remove("old"); return; }
    if (!data) { dataEl.textContent = ""; return; }
    const iss = data.fixed.find((o) => o.kind === "iss") || data.fixed[0], age = iss ? (Date.now() - iss.epoch) / 864e5 : 0, tz = browserTz;
    dataEl.classList.toggle("old", age > 7);
    dataEl.textContent = age > 7 ? "Orbit data is " + Math.round(age) + " days old: passes can be off" : "Orbits: CelesTrak, " + dTime(Date.parse(data.made), tz);
  }

  /* ---------- start ---------- */
  (async function start() {
    if (MODE !== "city") { place = place || guess(); paintPlace(); }
    try {
      const json = await loadOrbits();
      data = E.load(json);
    } catch (e) { list.innerHTML = '<p class="pp-wait">Orbit data is not available</p>'; return; }
    paintData(); renderLaunches();
    compute();
    // the clock: the "Next" card and the live row stay current
    setInterval(() => {
      if (running) return;
      const now = Date.now();
      list.querySelectorAll(".pass").forEach((a) => { const p = passes[Number(a.dataset.i)]; if (p) { a.classList.toggle("is-now", p.start.t <= now && p.end.t >= now); a.classList.toggle("is-past", p.end.t < now); } });
      renderNext();
    }, 30000);
  })();
})();
