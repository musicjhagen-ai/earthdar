/* Weather Warnings Worldwide: the official warnings of the national weather services, from the Earthdar warnings store (src/warnings.js: one file
   per feed, an index with a dot for every alert) plus the US (NWS) and Canada (ECCC), which are open to browsers and read directly.
   - zoomed out: the dots of the index (one request); zoomed in (or on a click): the files of the countries in view, with polygons where the alert has them
     and one marker per area (with a count) where it has none
   - colors: Extreme red, Severe orange, Moderate yellow, Minor blue; black outlines; the tabs keep that severity and everything above it
   - alert texts are shown as the agency published them (some licences forbid changes); every popup names the issuing agency and links to the official source
   Test against another host with window.EARTHDAR_WARNINGS_BASE = "http://host:port/data/warnings/". */
(function () {
  "use strict";
  const BASE = window.EARTHDAR_WARNINGS_BASE || "/data/warnings/";
  const NAME = { 4: "Extreme", 3: "Severe", 2: "Moderate", 1: "Minor" };
  const COL = { 4: "#e03131", 3: "#f76707", 2: "#fcc419", 1: "#74c0fc" };
  const DETAIL_ZOOM = 2.6, MAX_FILES = 20;
  const empty = () => ({ type: "FeatureCollection", features: [] });
  const direct = [
    { id: "us-nws", cc: "US", ag: "NOAA National Weather Service", box: [-170, 17, -64, 72], ads: true, lic: "NOAA/NWS data are in the public domain", url: "https://www.weather.gov/" },
    { id: "ca-eccc", cc: "CA", ag: "Environment and Climate Change Canada", box: [-142, 41, -52, 84], ads: true, lic: "ECCC licence: commercial use allowed, with attribution", url: "https://weather.gc.ca/" },
  ];

  if (!document.querySelector('link[href="/css/warnings.css"]')) {
    const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/css/warnings.css"; document.head.appendChild(l);
  }
  const jget = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.json(); };
  const when = (t) => (t ? new Date(t).toLocaleString([], { weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "");
  const pairs = (r) => { const o = []; for (let i = 0; i < r.length; i += 2) o.push([r[i], r[i + 1]]); const a = o[0], z = o[o.length - 1]; if (a[0] !== z[0] || a[1] !== z[1]) o.push(a); return o; };
  const inView = (b, box) => {          // does the view (west, south, east, north) touch box [w, s, e, n]? longitudes may wrap
    if (!box || b.s > box[3] || b.n < box[1]) return false;
    return [-360, 0, 360].some((k) => b.w + k <= box[2] && b.e + k >= box[0]);
  };
  const viewBox = (map) => {
    const b = map.getBounds(), c = map.getCenter();
    let w = b.getWest(), e = b.getEast();
    if (e < w) e += 360;
    if (e - w > 340 || map.getZoom() < 2) return { w: -180, e: 180, s: -90, n: 90 };
    const pad = 0.15 * (e - w);
    return { w: w - pad, e: e + pad, s: Math.max(-90, b.getSouth() - pad), n: Math.min(90, b.getNorth() + pad), c };
  };
  const bboxOf = (geo) => {
    let w = 1e9, s = 1e9, e = -1e9, n = -1e9;
    (function walk(a) { if (typeof a[0] === "number") { if (a[0] < w) w = a[0]; if (a[0] > e) e = a[0]; if (a[1] < s) s = a[1]; if (a[1] > n) n = a[1]; } else a.forEach(walk); })(geo.coordinates);
    return [(w + e) / 2, (s + n) / 2];
  };

  /* ---------- direct sources: NWS (US) and ECCC (Canada) -> the same alert objects the store uses ---------- */
  async function loadUS(minSev) {
    const sv = ["Extreme", "Severe", "Moderate", "Minor"].slice(0, 5 - minSev).join(",");
    const d = await jget("https://api.weather.gov/alerts/active?status=actual&severity=" + sv);
    return d.features.filter((f) => f.geometry).map((f) => {
      const p = f.properties;
      return { i: f.id, ev: p.event, hl: p.headline || "", sv: { Extreme: 4, Severe: 3, Moderate: 2 }[p.severity] || 1, ef: Date.parse(p.effective) || 0, on: Date.parse(p.onset) || 0, ex: Date.parse(p.ends || p.expires) || Date.now() + 36e5,
        ar: p.areaDesc || "", ds: p.description || "", in: p.instruction || "", sd: p.senderName || "", u: "https://www.weather.gov/", geo: f.geometry, c: bboxOf(f.geometry) };
    });
  }
  async function loadCA() {
    const d = await jget("https://api.weather.gc.ca/collections/weather-alerts/items?f=json&limit=1000");
    const LV = { red: 4, orange: 3, yellow: 2 };
    return d.features.filter((f) => f.geometry && f.properties.status_en !== "ended").map((f) => {
      const p = f.properties;
      return { i: String(p.id || f.id), ev: p.alert_name_en || "", hl: p.alert_short_name_en || "", sv: LV[p.risk_colour_en] || 1, ef: Date.parse(p.publication_datetime) || 0, on: Date.parse(p.event_onset_datetime) || 0, ex: Date.parse(p.expiration_datetime) || Date.now() + 36e5,
        ar: p.feature_name_en || "", ds: String(p.alert_text_en || ""), in: "", sd: "Environment and Climate Change Canada", u: "https://weather.gc.ca/warnings/index_e.html", geo: f.geometry, c: bboxOf(f.geometry) };
    });
  }

  Earthdar.register({
    id: "warnings", cat: "hazards", label: "World Warnings", title: "Weather Warnings Worldwide", kind: "overlay", help: "Official weather warnings from national weather services in more than 100 countries",
    on(ctx) {
      const map = ctx.map, E = ctx.esc, s = ctx.state;
      s.sev = Math.max(1, Math.min(4, Number(ctx.store.get("warnings.sev", "2")) || 2));
      s.idx = null; s.files = {}; s.dir = {}; s.byKey = new Map(); s.busy = new Set();
      const page = (window.Earthdar && Earthdar.page) || {};
      const adsOnly = !!(page.ads || ctx.params.adsOnly);

      if (!map.getSource("warn-poly")) {
        map.addSource("warn-poly", { type: "geojson", data: empty() });
        map.addSource("warn-pt", { type: "geojson", data: empty() });
        const col = ["match", ["get", "sv"], 4, COL[4], 3, COL[3], 2, COL[2], COL[1]];
        const R = ["+", 4.5, ["min", 8, ["*", 1.7, ["sqrt", ["get", "n"]]]]];
        map.addLayer({ id: "warn-fill", type: "fill", source: "warn-poly", paint: { "fill-color": col, "fill-opacity": 0.4 } });
        map.addLayer({ id: "warn-line", type: "line", source: "warn-poly", paint: { "line-color": "#000", "line-width": ["interpolate", ["linear"], ["zoom"], 2, 0.8, 8, 1.6] } });
        map.addLayer({ id: "warn-dot", type: "circle", source: "warn-pt", filter: ["any", ["!=", ["get", "d"], 1], ["<", ["zoom"], 6]],
          paint: { "circle-color": col, "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, ["*", 0.8, R], 8, ["*", 1.3, R]], "circle-stroke-color": "#000", "circle-stroke-width": 1.5, "circle-opacity": 0.95 } });
        map.addLayer({ id: "warn-n", type: "symbol", source: "warn-pt", filter: [">", ["get", "n"], 1],
          layout: { "text-field": ["to-string", ["get", "n"]], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": true, "text-ignore-placement": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } });
      }
      const show = (on) => ["warn-fill", "warn-line", "warn-dot", "warn-n"].forEach((i) => map.getLayer(i) && map.setLayoutProperty(i, "visibility", on ? "visible" : "none"));
      show(true);

      /* ---- dock: severity tabs and the count ---- */
      const root = ctx.dock("sev");
      root.innerHTML = '<div class="tabs w-tabs">' + [4, 3, 2, 1].map((v) => '<button type="button" data-v="' + v + '" title="' + (v === 4 ? "Extreme only" : v === 1 ? "All warnings, Minor and above" : NAME[v] + " and above") + '"><i style="background:' + COL[v] + '"></i>' + (v === 1 ? "All" : NAME[v]) + "</button>").join("") + "</div>";
      const out = ctx.dock("n"); out.innerHTML = '<div class="readout w-count">--</div><div class="readout w-credit"></div>';
      const cnt = out.querySelector(".w-count"), credit = out.querySelector(".w-credit");
      const marks = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(Number(b.dataset.v) === s.sev)));
      root.addEventListener("click", (e) => {
        const b = e.target.closest("button"); if (!b) return;
        s.sev = Number(b.dataset.v); ctx.store.set("warnings.sev", String(s.sev)); marks(); render(); moved();
      });
      marks();

      /* ---- data ---- */
      const feedOk = (f) => f.n > 0 && (!adsOnly || f.ads);
      async function loadIndex() {
        try { s.idx = await jget(BASE + "index.json"); } catch (e) { if (!s.idx) ctx.notice("Warnings unavailable"); return; }
        ctx.notice(""); s.dir = {}; s.idx.feeds.forEach((f) => { s.dir[f.id] = f; });
        render(); moved();
      }
      async function loadFile(f) {
        const have = s.files[f.id];
        if ((have && have.up === f.up) || s.busy.has(f.id)) return;
        s.busy.add(f.id);
        try {
          const j = await jget(BASE + f.id + ".json");
          if (!ctx.isOn()) return;
          s.files[f.id] = { up: f.up, ag: j.ag || f.ag, lic: j.lic || "", ads: j.ads, alerts: j.alerts || [] };
        } catch (e) { /* the index dots stay */ } finally { s.busy.delete(f.id); }
      }
      async function loadDirect() {
        const v = viewBox(map);
        for (const d of direct) {
          const near = inView(v, d.box) && map.getZoom() >= 1.5;
          if (!near) continue;
          if (s.files[d.id] && Date.now() - s.files[d.id].t < 150000 && s.files[d.id].sev === s.sev) continue;
          if (s.busy.has(d.id)) continue;
          s.busy.add(d.id);
          (d.id === "us-nws" ? loadUS(s.sev) : loadCA()).then((alerts) => { if (ctx.isOn()) { s.files[d.id] = { t: Date.now(), sev: s.sev, up: 0, ag: d.ag, lic: d.lic, ads: d.ads, alerts, url: d.url }; render(); } })
            .catch(() => {}).finally(() => s.busy.delete(d.id));
        }
      }
      /** the files of the feeds in view (when zoomed in), the most severe first */
      async function moved() {
        if (!s.idx) return;
        loadDirect();
        if (map.getZoom() < DETAIL_ZOOM) return;
        const v = viewBox(map);
        const want = s.idx.feeds.filter((f) => feedOk(f) && f.sv >= s.sev && f.bb && inView(v, f.bb)).sort((a, b) => b.sv - a.sv || b.n - a.n).slice(0, MAX_FILES);
        const todo = want.filter((f) => !s.files[f.id] || s.files[f.id].up !== f.up);
        for (let i = 0; i < todo.length; i += 4) { await Promise.all(todo.slice(i, i + 4).map(loadFile)); if (!ctx.isOn()) return; render(); }
      }

      /* ---- drawing ---- */
      function render() {
        if (!ctx.isOn() || !s.idx) return;
        const now = Date.now(), polys = [], pts = [], byKey = new Map(), agencies = new Map(), ccs = new Set();
        let total = 0;
        const note = (cc, ag, n) => { ccs.add(cc); if (ag) agencies.set(ag, (agencies.get(ag) || 0) + (n || 1)); };
        for (const f of s.idx.feeds) {
          if (!feedOk(f)) continue;
          const file = s.files[f.id];
          if (file && file.alerts) {
            // loaded: every alert, polygons where there are
            const groups = new Map();
            file.alerts.forEach((a, i) => {
              if (a.sv < s.sev || a.ex < now) return;
              total++; note(f.cc, file.ag);
              if (a.g || a.geo) {
                const k = "p|" + f.id + "|" + i;
                const geometry = a.geo || { type: "MultiPolygon", coordinates: a.g.map((r) => [pairs(r)]) };
                polys.push({ type: "Feature", geometry, properties: { sv: a.sv, k } });
                byKey.set(k, [a]);
                if (a.c) pts.push({ type: "Feature", geometry: { type: "Point", coordinates: a.c }, properties: { sv: a.sv, n: 1, d: 1, k } });
              } else if (a.c) {
                const gk = "g|" + f.id + "|" + a.c[0] + "|" + a.c[1];
                let g = groups.get(gk); if (!g) groups.set(gk, (g = { c: a.c, list: [], sv: 0 }));
                g.list.push(a); if (a.sv > g.sv) g.sv = a.sv;
              }
            });
            groups.forEach((g, k) => { g.list.sort((x, y) => y.sv - x.sv); byKey.set(k, g.list); pts.push({ type: "Feature", geometry: { type: "Point", coordinates: g.c }, properties: { sv: g.sv, n: g.list.length, k } }); });
          } else if (f.pt) {
            // not loaded yet: the dots of the index
            for (let i = 0; i < f.pt.length; i += 4) {
              if (f.pt[i] < s.sev) continue;
              const n = f.pt[i + 3]; total += n; note(f.cc, f.ag, n);
              pts.push({ type: "Feature", geometry: { type: "Point", coordinates: [f.pt[i + 1] / 100, f.pt[i + 2] / 100] }, properties: { sv: f.pt[i], n, k: "i|" + f.id + "|" + f.pt[i + 1] + "|" + f.pt[i + 2] } });
            }
          }
        }
        // the US and Canada, read directly
        for (const d of direct) {
          const file = s.files[d.id]; if (!file) continue;
          file.alerts.forEach((a, i) => {
            if (a.sv < s.sev || a.ex < now) return;
            total++; note(d.cc, d.ag);
            const k = "p|" + d.id + "|" + i;
            polys.push({ type: "Feature", geometry: a.geo, properties: { sv: a.sv, k } }); byKey.set(k, [a]);
            pts.push({ type: "Feature", geometry: { type: "Point", coordinates: a.c }, properties: { sv: a.sv, n: 1, d: 1, k } });
          });
        }
        polys.sort((x, y) => x.properties.sv - y.properties.sv);
        pts.sort((x, y) => x.properties.sv - y.properties.sv);
        s.byKey = byKey;
        map.getSource("warn-poly").setData({ type: "FeatureCollection", features: polys });
        map.getSource("warn-pt").setData({ type: "FeatureCollection", features: pts });
        cnt.innerHTML = "<span><b>" + total.toLocaleString() + "</b>&nbsp;" + (total === 1 ? "warning" : "warnings") + " &middot; <b>" + ccs.size + "</b>&nbsp;" + (ccs.size === 1 ? "country" : "countries") + "</span>";
        const list = [...agencies].sort((a, b) => b[1] - a[1]).map((x) => x[0]), shown = list.length > 3 ? list.slice(0, 3).join(", ") + " +" + (list.length - 3) : list.join(", ");
        credit.innerHTML = "<span></span>"; credit.firstChild.textContent = list.length ? shown : "";
        credit.title = list.length ? "Official sources: " + list.join(", ") : "";
        credit.hidden = !list.length;
      }

      /* ---- popup ---- */
      function alertHtml(a, ag, lic, url, open) {
        const t0 = when(a.on || a.ef), t1 = when(a.ex), who = a.sd || ag;
        const link = /^https?:\/\//.test(a.u || url || "") ? '<a href="' + E(a.u || url) + '" target="_blank" rel="noopener">Official source</a>' : "";
        return '<details class="w-a"' + (open ? " open" : "") + '><summary><i class="w-chip" style="background:' + COL[a.sv] + '"></i><b dir="auto">' + E(a.ev || a.hl || "Warning") + "</b><span>" + NAME[a.sv] + "</span></summary>" +
          '<div class="w-body">' + (a.hl && a.hl !== a.ev ? '<p dir="auto">' + E(a.hl) + "</p>" : "") +
          (a.ar ? '<p class="m" dir="auto">' + E(a.ar.length > 300 ? a.ar.slice(0, 299) + "…" : a.ar) + (a.ap ? " (place approximate)" : "") + "</p>" : "") +
          '<p class="m">' + (t0 ? E(t0) + " &ndash; " : "until ") + E(t1) + "</p>" +
          (a.ds ? '<div class="w-text" dir="auto">' + E(a.ds) + "</div>" : "") + (a.in ? '<div class="w-text" dir="auto">' + E(a.in) + "</div>" : "") +
          '<p class="m">Issued by ' + E(who) + (who !== ag && ag ? " (" + E(ag) + ")" : "") + "</p>" + (lic ? '<p class="m w-lic" title="' + E(lic) + '">' + E(lic.length > 110 ? lic.slice(0, 109) + "…" : lic) + "</p>" : "") + link + "</div></details>";
      }
      function open(lngLat, list, ag, lic, url) {
        const shown = list.slice(0, 8);
        ctx.popup(lngLat, '<div class="w-pop">' + shown.map((a, i) => alertHtml(a, ag, lic, url, shown.length <= 2 || i === 0)).join("") + (list.length > shown.length ? '<p class="m">+ ' + (list.length - shown.length) + " more</p>" : "") + "</div>", "340px");
      }
      async function click(e) {
        const fs = map.queryRenderedFeatures(e.point, { layers: ["warn-dot", "warn-fill"] });
        if (!fs.length) return;
        // the most severe thing under the pointer first; polygons under one dot are all listed
        const keys = [], seen = new Set();
        fs.sort((a, b) => b.properties.sv - a.properties.sv).forEach((f) => { if (!seen.has(f.properties.k)) { seen.add(f.properties.k); keys.push(f.properties.k); } });
        const k0 = keys[0], parts = k0.split("|");
        if (parts[0] === "i") {                                    // a dot of the index: load that country's file first
          const f = s.dir[parts[1]];
          if (f) { await loadFile(f); render(); }
          const file = s.files[parts[1]];
          if (file) {
            const x = Number(parts[2]) / 100, y = Number(parts[3]) / 100;
            const list = file.alerts.filter((a) => a.sv >= s.sev && a.ex > Date.now() && a.c && Math.abs(a.c[0] - x) < 0.02 && Math.abs(a.c[1] - y) < 0.02).sort((a, b) => b.sv - a.sv);
            if (list.length) open(e.lngLat, list, file.ag, file.lic);
          }
          return;
        }
        let list = [], ag = "", lic = "", url = "";
        const feed = parts[1], file = s.files[feed];
        keys.forEach((k) => { if (k.split("|")[1] === feed) list = list.concat(s.byKey.get(k) || []); });
        if (file) { ag = file.ag; lic = file.lic; url = file.url || ""; }
        if (list.length) open(e.lngLat, list, ag, lic, url);
      }
      map.on("click", click);
      const hand = () => { map.getCanvas().style.cursor = "pointer"; }, unhand = () => { map.getCanvas().style.cursor = ""; };
      ["warn-dot", "warn-fill"].forEach((l) => { map.on("mouseenter", l, hand); map.on("mouseleave", l, unhand); });
      let timer = null;
      const onMove = () => { clearTimeout(timer); timer = setTimeout(moved, 350); };
      map.on("moveend", onMove);
      s.off = () => { map.off("click", click); map.off("moveend", onMove); ["warn-dot", "warn-fill"].forEach((l) => { map.off("mouseenter", l, hand); map.off("mouseleave", l, unhand); }); clearTimeout(timer); };

      loadIndex();
      s.refresh = setInterval(() => { loadIndex(); }, 180000);
      s.tick = setInterval(render, 60000);       // alerts that ended drop out
      s.show = show;
    },
    off(ctx) {
      const s = ctx.state;
      clearInterval(s.refresh); clearInterval(s.tick); if (s.off) s.off();
      if (s.show) s.show(false);
    },
  });
})();
