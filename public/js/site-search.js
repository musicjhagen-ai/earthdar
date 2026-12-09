/* The search box of the top bar on every page (and the Best matches of the maps filter, finder.js).
   One box finds three things, in this order:
   - a point: coordinates in any common form ("40.7128, -74.006", "40.7128N 74.006W", "40°42'46"N 74°0'22"W", a map link with @lat,lon);
   - pages: every English page of the site (public/search-index.json, built by src/search-index.js), ranked by how well the words match,
     forgiving a typo ("hurricain", "earthquak") and a missing word, so there is always a closest result;
   - places: cities, streets and points of interest from Photon (OpenStreetMap data).
   window.EarthdarSearch.wire(form, { pick(lat, lon, label, feature) }) wires a box; without pick a place opens the radar map there. */
(function () {
  "use strict";
  const base = () => (window.t && window.t.base) || "";

  /* ---------- the page index ---------- */
  let rows = null, vocab = null, loading = null;
  const norm = (s) => (s || "").toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/&/g, " and ").replace(/[^a-z0-9]+/g, " ").trim();
  function load() {
    if (loading) return loading;
    loading = fetch("/search-index.json").then((r) => r.json()).then((d) => {
      const voc = new Map();
      rows = d.map((r, i) => {
        const name = norm(r[1]).split(" ").filter(Boolean), extra = (r[3] || "").split(" ").filter(Boolean);
        name.forEach((w) => { let e = voc.get(w); if (!e) voc.set(w, (e = [])); e.push(i * 2 + 1); });   // odd: in the name
        extra.forEach((w) => { let e = voc.get(w); if (!e) voc.set(w, (e = [])); e.push(i * 2); });
        return { u: r[0], n: r[1], t: r[2], len: r[1].length };
      });
      vocab = [...voc.entries()];
    }).catch(() => { loading = null; });
    return loading;
  }

  // words a search may carry that name no page: they never count as missing
  const STOP = new Set("a an the of in on at for to and or near me my map maps live today now tonight show find where what is are current".split(" "));
  // Damerau-Levenshtein distance, stopping early past max
  function dist(a, b, max) {
    if (Math.abs(a.length - b.length) > max) return max + 1;
    let p2 = null, p1 = Array.from({ length: b.length + 1 }, (_, j) => j);
    for (let i = 1; i <= a.length; i++) {
      const c = [i]; let low = i;
      for (let j = 1; j <= b.length; j++) {
        let v = Math.min(p1[j] + 1, c[j - 1] + 1, p1[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
        if (p2 && i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) v = Math.min(v, p2[j - 2] + 1);
        c.push(v); if (v < low) low = v;
      }
      if (low > max) return max + 1;
      p2 = p1; p1 = c;
    }
    return p1[b.length];
  }
  const PRIO = { Map: 6, Maps: 5, Page: 5, Radar: 4, Time: 3, Sunrise: 3, Sky: 3, Aurora: 3, ISS: 3, Eclipse: 3, Meteors: 3 };
  /** the pages for a query, best first: [{u, n, t, full}] where full = every word matched (else a closest result) */
  function find(q, n) {
    if (!rows) return [];
    let ws = norm(q).split(" ").filter(Boolean);
    const real = ws.filter((w) => !STOP.has(w)); if (real.length) ws = real;
    if (!ws.length) return [];
    const score = new Map();   // row -> [score, words matched]
    ws.forEach((w, k) => {
      const best = new Map();
      const max = w.length >= 7 ? 2 : w.length >= 4 ? 1 : 0;
      for (const [tok, list] of vocab) {
        let wt = 0;
        if (tok === w) wt = 1;
        else if (w.length >= 2 && tok.startsWith(w)) wt = 0.55 + 0.4 * (w.length / tok.length);
        else if (max && tok.length >= 3 && dist(w, tok, max) <= max) wt = 0.45;
        else if (w.length >= 5 && w.startsWith(tok) && tok.length >= 4) wt = 0.4;   // "earthquakes" finds "earthquake"
        if (!wt) continue;
        for (const x of list) { const r = x >> 1, v = wt * (x & 1 ? 1 : 0.6); if ((best.get(r) || 0) < v) best.set(r, v); }
      }
      for (const [r, v] of best) { const s = score.get(r) || [0, 0]; s[0] += v; s[1]++; score.set(r, s); }
    });
    const out = [...score.entries()].map(([r, s]) => ({ row: rows[r], s: s[0], hit: s[1] }));
    out.sort((a, b) => b.hit - a.hit || b.s - a.s || (PRIO[b.row.t] || 1) - (PRIO[a.row.t] || 1) || a.row.len - b.row.len);
    return out.slice(0, n || 8).map((o) => ({ u: o.row.u, n: o.row.n, t: o.row.t, full: o.hit === ws.length }));
  }

  /* ---------- coordinates ---------- */
  /** {lat, lon} from "40.7, -74", "40.7N 74W", "N 40° 42' 46\" W 74° 0' 22\"", "...maps/@40.7,-74.0,12z", or null */
  function coords(q) {
    let s = (q || "").trim(); if (!s) return null;
    const at = /@(-?\d+(?:\.\d+)?),\s*(-?\d+(?:\.\d+)?)/.exec(s); if (at) return check(+at[1], +at[2]);
    s = s.toUpperCase().replace(/LATITUDE|LONGITUDE|LAT|LONG|LNG|LON/g, " ").replace(/[°º˚]/g, " ° ").replace(/[′’‘`]|''/g, " ' ").replace(/[″”“"]/g, ' " ').replace(/'(?!')/g, " ' ");
    if (/[^0-9NSEW.,;°'"\s+-]/.test(s)) return null;
    const toks = s.match(/[NSEW]|[+-]?\d+(?:\.\d+)?|[,;]/g); if (!toks) return null;
    const parts = []; let cur = null;
    const close = () => { if (cur && cur.n.length) parts.push(cur); cur = null; };
    for (const t of toks) {
      if (t === "," || t === ";") { close(); continue; }
      if (/^[NSEW]$/.test(t)) {
        if (cur && cur.n.length && !cur.h) { cur.h = t; close(); } else { close(); cur = { n: [], h: t }; }
        continue;
      }
      if (!cur) cur = { n: [], h: null };
      if (cur.n.length === 3) { close(); cur = { n: [], h: null }; }
      // without separators "40.7 -74.0" is two numbers, not degrees and minutes: a decimal or signed number starts a new part
      if (cur.n.length && (/[.]/.test(cur.n[cur.n.length - 1].s) || /^[+-]/.test(t)) && !cur.h) { close(); cur = { n: [], h: null }; }
      cur.n.push({ s: t, v: parseFloat(t) });
    }
    close();
    // "40 42 46 74 0 22": six numbers in one part are two in degrees, minutes, seconds
    if (parts.length === 1 && !parts[0].h) { const n = parts[0].n; if (n.length % 2 === 0 && n.length >= 2) { const h = n.length / 2; parts.splice(0, 1, { n: n.slice(0, h) }, { n: n.slice(h) }); } }
    if (parts.length !== 2) return null;
    const val = (p) => {
      const [d, m = { v: 0 }, x = { v: 0 }] = p.n; if (m.v >= 60 || x.v >= 60 || m.v < 0 || x.v < 0) return NaN;
      const v = Math.abs(d.v) + m.v / 60 + x.v / 3600; return (d.v < 0 || d.s[0] === "-" || p.h === "S" || p.h === "W") ? -v : v;
    };
    let a = val(parts[0]), b = val(parts[1]);
    if (/[EW]/.test(parts[0].h || "") || /[NS]/.test(parts[1].h || "")) [a, b] = [b, a];
    return check(a, b);
  }
  const check = (lat, lon) => (isFinite(lat) && isFinite(lon) && Math.abs(lat) <= 90 && Math.abs(lon) <= 180 ? { lat, lon } : null);
  const fmt = (c) => c.lat.toFixed(5) + ", " + c.lon.toFixed(5);

  /* ---------- places ---------- */
  const KIND = { city: "City", town: "Town", village: "Village", hamlet: "Village", suburb: "District", neighbourhood: "District", borough: "District",
    country: "Country", state: "State", county: "County", island: "Island", street: "Street", house: "Address", airport: "Airport", aerodrome: "Airport",
    peak: "Peak", volcano: "Volcano", lake: "Lake", river: "River", beach: "Beach", park: "Park", national_park: "Park", museum: "Museum",
    attraction: "Sight", stadium: "Stadium", university: "University", school: "School", hospital: "Hospital", station: "Station", hotel: "Hotel",
    restaurant: "Restaurant", cafe: "Cafe", bay: "Bay", glacier: "Glacier", mountain_range: "Mountains", locality: "Place", district: "District" };
  // a short tag from a known kind; anything else (a building, a shop, "yes") is just a place
  const placeKind = (p) => KIND[p.osm_value] || (p.osm_key === "highway" ? "Street" : (p.osm_key === "place" || p.osm_key === "boundary") && KIND[p.type]) || "Place";
  const placeLabel = (f) => { const p = f.properties; return [p.name || p.street, p.city && p.city !== p.name ? p.city : null, p.state && p.state !== p.name ? p.state : null, p.country !== p.name ? p.country : null].filter(Boolean).join(", "); };
  async function places(q, near) {
    const r = await fetch("https://photon.komoot.io/api/?limit=8&lang=en" + (near ? "&lat=" + near.lat.toFixed(2) + "&lon=" + near.lon.toFixed(2) : "") + "&q=" + encodeURIComponent(q));
    const d = await r.json(); return d.features || [];
  }

  /* ---------- the list under a box ---------- */
  function rowLink(list, href, name, tag) {
    const li = document.createElement("li"), a = document.createElement("a"); a.href = href; a.className = "hit-map";
    a.appendChild(document.createTextNode(name)); const k = document.createElement("span"); k.className = "k"; k.textContent = tag; a.appendChild(k);
    li.appendChild(a); list.appendChild(li);
  }
  function rowButton(list, name, tag, fn) {
    const li = document.createElement("li"), b = document.createElement("button"); b.type = "button"; b.className = "hit-place";
    b.appendChild(document.createTextNode(name)); if (tag) { const k = document.createElement("span"); k.className = "k"; k.textContent = tag; b.appendChild(k); }
    b.onclick = fn; li.appendChild(b); list.appendChild(li);
  }
  /** fill the list: the point, the pages that match every word, the places, then the closest pages (pending: places still coming) */
  function render(list, q, feats, pending, pickPoint, pickPlace) {
    list.innerHTML = "";
    const c = coords(q), here = location.pathname.replace(/\.html$/, "");
    if (c) rowButton(list, fmt(c), "Point", () => pickPoint(c));
    // a point is the answer on its own: numbers match no page by meaning
    const pages = c ? [] : find(q, 40).filter((p) => p.u !== here), full = pages.filter((p) => p.full), near = pages.filter((p) => !p.full).slice(0, 8);
    // one page of each kind first ("london": its radar, time, sunrise, sky ... before a third time-difference page), then the rest
    const kinds = new Set(), first = [], rest = [];
    full.forEach((p) => (kinds.has(p.t) ? rest : first).push(p) && kinds.add(p.t));
    const top = first.concat(rest).slice(0, 5);
    top.forEach((p) => rowLink(list, p.u, p.n, p.t));
    const seen = new Set(), maxPlaces = top.length && q.trim().split(/\s+/).length > 1 ? 3 : 5;
    (feats || []).forEach((f) => { const t = placeLabel(f); if (!t || seen.has(t) || seen.size >= maxPlaces) return; seen.add(t); rowButton(list, t, placeKind(f.properties), () => pickPlace(f, t)); });
    // the closest pages (not every word matched) only when little else was found, so a landmark is not followed by unrelated maps
    if (!top.length && seen.size < 3) near.slice(0, 4).forEach((p) => rowLink(list, p.u, p.n, p.t));
    if (!list.children.length && !pending) { const li = document.createElement("li"); li.className = "none"; li.textContent = "No results"; list.appendChild(li); }
    list.hidden = !list.children.length;
  }

  /** wire a search form (input + ul): typing, Enter, arrows, Escape, the phone magnifier */
  function wire(form, opts) {
    opts = opts || {};
    const input = form.querySelector("input"), list = form.querySelector("ul"), toggle = form.querySelector(".search-toggle");
    if (!input || !list) return;
    let timer = 0, seq = 0, last = "";
    const close = () => { list.hidden = true; list.innerHTML = ""; };
    const done = (label) => { close(); input.value = label; input.blur(); form.classList.remove("open"); };
    const go = (lat, lon, zoom) => { location.href = base() + "/radar#view=" + zoom + "/" + lat.toFixed(4) + "/" + lon.toFixed(4); };
    const pickPoint = (c) => { done(fmt(c)); if (opts.pick) opts.pick(c.lat, c.lon, fmt(c), null); else go(c.lat, c.lon, 12); };
    const pickPlace = (f, label) => { const g = f.geometry.coordinates; done(label); if (opts.pick) opts.pick(g[1], g[0], label, f); else go(g[1], g[0], 10); };
    const show = (q, feats, pending) => render(list, q, feats, pending, pickPoint, pickPlace);
    function update() {
      const q = input.value.trim(); clearTimeout(timer);
      if (q.length < 2) { last = ""; return close(); }
      if (q === last) return; last = q;
      const my = ++seq;
      load().then(() => { if (my === seq) show(q, null, !coords(q)); });
      if (coords(q)) return;
      timer = setTimeout(async () => {
        let feats = [];
        try { feats = await places(q, opts.near ? opts.near() : null); } catch (e) { /* offline: pages only */ }
        await load(); if (my === seq) show(q, feats, false);
      }, 280);
    }
    input.addEventListener("focus", load, { once: true });
    input.addEventListener("input", update);
    form.addEventListener("submit", (e) => { e.preventDefault(); const b = list.querySelector("a, button"); if (b) b.click(); });
    document.addEventListener("click", (e) => { if (!form.contains(e.target)) close(); });
    form.addEventListener("keydown", (e) => {
      if (e.key === "Escape") { close(); input.blur(); form.classList.remove("open"); return; }
      if (e.key !== "ArrowDown" && e.key !== "ArrowUp") return;
      const items = [...list.querySelectorAll("a, button")]; if (!items.length) return;
      e.preventDefault();
      const i = items.indexOf(document.activeElement), n = e.key === "ArrowDown" ? (i + 1) % items.length : i <= 0 ? -1 : i - 1;
      if (n < 0) input.focus(); else items[n].focus();
    });
    if (toggle) toggle.addEventListener("click", () => { const open = !form.classList.contains("open"); form.classList.toggle("open", open); if (open) input.focus(); else { close(); input.blur(); } });
    form.dataset.wired = "1";
  }

  window.EarthdarSearch = { load, find, coords, fmt, places, placeLabel, placeKind, wire, ready: () => !!rows };

  // a page with a top-bar box and no script of its own for it (hubs, tools, city pages without a map) opens places on the radar map
  document.addEventListener("DOMContentLoaded", () => { const f = document.getElementById("search"); if (f && !f.dataset.wired) wire(f); });
})();
