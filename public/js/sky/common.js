/* Space tool pages (Solar System, Moon Phase): what both pages share. Everything is computed in the browser (astronomy-engine, MIT: the <script> before this file).
   window.EarthdarSky = { place, fmt, store, notice, ... }
   PLACE: the visitor's place for rise and set times. Order: the saved place (a search, a click on the map, or the last "Locate") -> "Locate" when the browser has
   already been allowed to share its position (no prompt appears on load) -> the biggest city of the browser's time zone (a guess, marked "from time zone",
   never saved) -> none. Searching uses the same Photon geocoder as the map pages; a place far from the visitor gets its time zone from the Time Zones file
   (timezone-boundary-builder, ODbL), loaded only then (1 MB, once). */
(function () {
  "use strict";
  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const store = {
    get(k, d) { try { const v = localStorage.getItem("earthdar." + k); return v === null ? d : v; } catch (e) { return d; } },
    set(k, v) { try { localStorage.setItem("earthdar." + k, v); } catch (e) { /* private mode */ } },
  };
  const browserTz = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC"; } catch (e) { return "UTC"; } })();
  const pad = (n) => String(n).padStart(2, "0");
  const MINUS = "−";

  /* ---------- time zones ---------- */
  function partsIn(tz, ms) {
    const p = {};
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; });
    return { y: +p.year, m: +p.month - 1, d: +p.day, h: +p.hour, mi: +p.minute, s: +p.second };
  }
  /** the zone's offset from UTC at that moment, in ms */
  function offsetMs(tz, ms) { const p = partsIn(tz, ms); return Date.UTC(p.y, p.m, p.d, p.h, p.mi, p.s) - Math.floor(ms / 1000) * 1000; }
  /** the moment a local calendar day starts in a zone (y, m (0-11), d) */
  function dayStart(tz, y, m, d) {
    const utc = Date.UTC(y, m, d);
    let t = utc - offsetMs(tz, utc + 12 * 36e5);
    t = utc - offsetMs(tz, t);
    return t;
  }
  /** local noon of a calendar day: a stable moment to describe that day by */
  const dayNoon = (tz, y, m, d) => dayStart(tz, y, m, d) + 12 * 36e5;
  const ymdKey = (tz, ms) => { const p = partsIn(tz, ms); return p.y + "-" + pad(p.m + 1) + "-" + pad(p.d); };
  const fmtTime = (ms, tz) => (ms == null ? "—" : new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: tz }));
  const fmtDay = (ms, tz, o) => new Date(ms).toLocaleDateString([], Object.assign({ month: "short", day: "numeric", timeZone: tz }, o || {}));
  const fmtStamp = (ms, tz) => fmtDay(ms, tz, { weekday: "short" }) + ", " + fmtTime(ms, tz);

  // the Time Zones file: a point-in-polygon lookup (the same data and method as the Sun and Moon map)
  const TZ = (function () {
    let data = null, prom = null;
    const bbox = (g) => { let w = 181, s = 91, e = -181, n = -91; (g.type === "Polygon" ? [g.coordinates] : g.coordinates).forEach((p) => p[0].forEach((c) => { if (c[0] < w) w = c[0]; if (c[0] > e) e = c[0]; if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1]; })); return [w, s, e, n]; };
    const inRing = (x, y, r) => { let o = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) o = !o; } return o; };
    const nominal = (lng) => { const n = Math.round((((lng + 540) % 360) - 180) / 15); return n === 0 ? "UTC" : "Etc/GMT" + (n > 0 ? "-" + n : "+" + -n); };
    return {
      load() { return prom || (prom = fetch("/data/static/timezones.json").then((r) => r.json()).then((d) => { d.features.forEach((f) => { f._bb = bbox(f.geometry); }); data = d; return d; }).catch(() => { prom = null; return null; })); },
      /** the zone name of a place; the nominal zone of the longitude when the file is not there */
      async of(lng, lat) {
        await this.load();
        if (!data) return nominal(lng);
        lng = ((lng + 540) % 360) - 180;
        for (const f of data.features) {
          const b = f._bb; if (lng < b[0] || lng > b[2] || lat < b[1] || lat > b[3]) continue;
          for (const p of f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates) if (inRing(lng, lat, p[0]) && !p.slice(1).some((h) => inRing(lng, lat, h))) return f.properties.tzid;
        }
        return nominal(lng);
      },
    };
  })();

  /* ---------- notice (a short message over the page) ---------- */
  let noticeTimer = 0;
  function notice(text, ms) {
    const el = $("sky-notice"); if (!el) return;
    clearTimeout(noticeTimer);
    el.textContent = text || ""; el.hidden = !text;
    if (text && ms !== 0) noticeTimer = setTimeout(() => { el.hidden = true; }, ms || 4000);
  }

  /* ---------- place ---------- */
  let guessTable = {};
  try { guessTable = JSON.parse($("sky-tz").textContent) || {}; } catch (e) { /* no guess table */ }
  const listeners = [];
  /** the biggest city of the visitor's time zone; a zone that is not in the table (Europe/Zagreb) gets the biggest city of its continent that keeps the same clock */
  function guess() {
    if (guessTable[browserTz]) return guessTable[browserTz];
    const pre = browserTz.split("/")[0], now = Date.now(); let best = null, off = null;
    try { off = offsetMs(browserTz, now); } catch (e) { return null; }
    for (const tz of Object.keys(guessTable)) { if (tz.split("/")[0] !== pre) continue; const v = guessTable[tz]; if ((!best || v[3] > best[3]) && offsetMs(tz, now) === off) best = v; }
    return best;
  }
  const place = {
    cur: null,
    /** { name, lat, lon, tz, src: "geo" | "search" | "map" | "tz" } or null */
    get() { return this.cur; },
    onChange(fn) { listeners.push(fn); },
    set(p, save) {
      this.cur = p;
      if (save !== false && p && p.src !== "tz") store.set("sky.place", JSON.stringify({ name: p.name, lat: p.lat, lon: p.lon, tz: p.tz, src: p.src }));
      const input = document.querySelector("#search input");
      if (input && p) input.value = p.src === "tz" ? "" : p.name;
      listeners.forEach((fn) => { try { fn(p); } catch (e) { console.error(e); } });
    },
    /** a place from coordinates, with its name looked up when the caller has none */
    async fromCoords(lat, lon, name, src, tz) {
      const zone = tz || (await TZ.of(lon, lat));
      this.set({ name: name || coordText(lat, lon), lat, lon, tz: zone, src });
    },
    async locate(silent) {
      if (!navigator.geolocation) { if (!silent) notice("Location is not available"); return; }
      return new Promise((res) => {
        navigator.geolocation.getCurrentPosition(async (pos) => {
          const lat = pos.coords.latitude, lon = pos.coords.longitude;
          // first the place at once (its name is the coordinates), then the name when the geocoder answers
          await this.fromCoords(lat, lon, null, "geo", browserTz);
          try {
            // the nearest city (not the building under the visitor); the open road has none, then the nearest named place
            const q = "https://photon.komoot.io/reverse?lang=en&lat=" + lat.toFixed(4) + "&lon=" + lon.toFixed(4);
            let d = await (await fetch(q + "&layer=city&layer=locality")).json();
            if (!d.features || !d.features.length) d = await (await fetch(q)).json();
            const p = d.features && d.features[0] && d.features[0].properties;
            const name = p && (p.name || p.city || p.county || p.state);
            if (name && this.cur && this.cur.src === "geo") this.set({ name: [name, p.state && p.state !== name ? p.state : p.country].filter(Boolean).join(", "), lat, lon, tz: browserTz, src: "geo" });
          } catch (e) { /* the coordinates stay as the name */ }
          res(true);
        }, (err) => { if (!silent) notice(err && err.code === 1 ? "Location is blocked in this browser" : "Location is not available"); res(false); }, { enableHighAccuracy: false, timeout: 10000, maximumAge: 600000 });
      });
    },
    /** at page start: saved place, else a granted Locate, else the time zone's biggest city */
    async init() {
      let saved = null;
      try { saved = JSON.parse(store.get("sky.place", "null")); } catch (e) { saved = null; }
      if (saved && isFinite(saved.lat) && isFinite(saved.lon) && saved.tz) this.set(saved, false);
      else { const g = guess(); if (g) this.set({ name: g[0], lat: g[1], lon: g[2], tz: browserTz, src: "tz" }, false); }
      try {
        if ((!saved || saved.src === "geo") && navigator.permissions && navigator.geolocation) {
          const st = await navigator.permissions.query({ name: "geolocation" });
          if (st.state === "granted") this.locate(true);
        }
      } catch (e) { /* the permissions API is not there: Locate stays a button */ }
    },
  };
  const coordText = (lat, lon) => Math.abs(lat).toFixed(2) + "° " + (lat >= 0 ? "N" : "S") + ", " + Math.abs(lon).toFixed(2) + "° " + (lon >= 0 ? "E" : "W");

  /* ---------- the search box and Locate button in the top bar ---------- */
  function wireSearch() {
    const form = $("search"); if (!form) return;
    const input = form.querySelector("input"), list = form.querySelector("ul"), toggle = form.querySelector(".search-toggle"), loc = form.querySelector(".locate");
    let timer = 0, seq = 0;
    const close = () => { list.hidden = true; list.innerHTML = ""; };
    async function go(f) {
      const p = f.properties, c = f.geometry.coordinates;
      close(); input.blur(); form.classList.remove("open");
      const name = [p.name, p.state && p.state !== p.name ? p.state : p.country].filter(Boolean).join(", ");
      input.value = name;
      await place.fromCoords(c[1], c[0], name, "search");
    }
    async function find(q) {
      const my = ++seq, cur = place.get();
      try {
        const r = await fetch("https://photon.komoot.io/api/?limit=6&lang=en" + (cur ? "&lat=" + cur.lat.toFixed(2) + "&lon=" + cur.lon.toFixed(2) : "") + "&q=" + encodeURIComponent(q));
        const d = await r.json(); if (my !== seq) return;
        list.innerHTML = "";
        d.features.forEach((f) => {
          const p = f.properties, li = document.createElement("li"), b = document.createElement("button");
          b.type = "button"; b.textContent = [p.name, p.state, p.country].filter(Boolean).join(", ");
          b.onclick = () => go(f); li.appendChild(b); list.appendChild(li);
        });
        list.hidden = !d.features.length;
      } catch (e) { close(); }
    }
    input.addEventListener("input", () => { clearTimeout(timer); const q = input.value.trim(); if (q.length < 2) return close(); timer = setTimeout(() => find(q), 300); });
    form.addEventListener("submit", (e) => { e.preventDefault(); const b = list.querySelector("button"); if (b) b.click(); });
    document.addEventListener("click", (e) => { if (!form.contains(e.target)) close(); });
    input.addEventListener("keydown", (e) => { if (e.key === "Escape") { close(); input.blur(); form.classList.remove("open"); } });
    if (toggle) toggle.addEventListener("click", () => { const open = !form.classList.contains("open"); form.classList.toggle("open", open); if (open) input.focus(); else { close(); input.blur(); } });
    if (loc) loc.addEventListener("click", () => { form.classList.remove("open"); place.locate(false); });
  }

  /* ---------- small formatters ---------- */
  const COMPASS = ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"];
  const compass = (az) => COMPASS[Math.round((((az % 360) + 360) % 360) / 22.5) % 16];
  const num = (n, d) => (n < 0 ? MINUS : "") + Math.abs(n).toLocaleString("en-US", { minimumFractionDigits: d || 0, maximumFractionDigits: d || 0 });
  const MI = 0.621371;
  /** 778 million km (484 million mi) | 384,400 km (238,855 mi) */
  const big = (v) => (v >= 1e9 ? (v / 1e9).toFixed(2) + " billion" : v >= 1e6 ? Math.round(v / 1e6).toLocaleString("en-US") + " million" : Math.round(v).toLocaleString("en-US"));
  const kmText = (km) => big(km) + " km (" + big(km * MI) + " mi)";
  /** ["797 million km", "495 million mi"] */
  const kmPair = (km) => [big(km) + " km", big(km * MI) + " mi"];
  const dur = (min) => { min = Math.abs(min); if (min < 1) return Math.round(min * 60) + " s"; if (min < 60) return Math.floor(min) + " min " + Math.round((min % 1) * 60) + " s"; const h = Math.floor(min / 60); return h + " h " + Math.round(min % 60) + " min"; };
  /** a time span in days as "3 d 4 h" */
  const span = (ms) => { const a = Math.abs(ms) / 36e5, d = Math.floor(a / 24), h = Math.floor(a % 24), m = Math.floor((a * 60) % 60); return d ? d + " d " + h + " h" : h ? h + " h " + m + " min" : m + " min"; };
  const icon = (d) => '<svg viewBox="0 0 20 20" aria-hidden="true"><path d="' + d + '"/></svg>';

  /* "About" link targets and the Back to the map link (about.js is a map-page file: it waits for the map's credits) */
  function wirePage() {
    const about = $("about"), det = about && about.querySelector("details");
    if (det && location.hash === "#about") det.open = true;
    document.querySelectorAll("[data-top]").forEach((a) => a.addEventListener("click", (e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }));
  }

  window.EarthdarSky = { $, esc, store, place, TZ, notice, browserTz, partsIn, offsetMs, dayStart, dayNoon, ymdKey, fmtTime, fmtDay, fmtStamp, compass, num, kmText, kmPair, dur, span, icon, pad, MINUS, MI, coordText };
  wireSearch(); wirePage();
  if (!window.Astronomy) notice("The astronomy library did not load", 0);
  else place.init();
})();
