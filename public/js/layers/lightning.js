/* Lightning: NOAA GOES GLM flashes for the Americas and the Pacific (GOES-East and GOES-West, public domain), plus ready-made density maps
   from Environment Canada (Canada) and Deutscher Wetterdienst (Germany).
   GOES data is rebuilt every 2 minutes by src/lightning.js (Worker cron, R2) and read from /api/lightning/latest.json and density.json;
   in development it falls back to the static copy in /data/lightning/ made by pipeline/lightning/build-lightning.mjs. */
Earthdar.register({
  id: "lightning", cat: "hazards", label: "Lightning", title: "Live Lightning Map", kind: "points", help: "Lightning flashes from the GOES satellites, last 5, 15 or 60 minutes; Canada and Germany as density maps",
  on(ctx) {
    const map = ctx.map, s = ctx.state, E = ctx.esc, tr = window.t || ((k, en, v) => (v ? en.replace(/\{(\w+)\}/g, (m, x) => (x in v ? v[x] : m)) : en));
    const SRC = { goes: "Americas & Pacific", ca: "Canada", de: "Germany" };
    const WMS = {
      ca: { url: "https://geo.weather.gc.ca/geomet?service=WMS&version=1.3.0&request=GetMap&layers=Lightning_2.5km_Density&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&format=image/png&transparent=true",
        bounds: [-156.1, 31.5, -38.7, 73.7], every: 600, attr: "Environment and Climate Change Canada, Open Government Licence - Canada", note: "Canada, last 10 minutes" },
      de: { url: "https://maps.dwd.de/geoserver/dwd/wms?service=WMS&version=1.3.0&request=GetMap&layers=dwd:Blitzdichte&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&format=image/png&transparent=true",
        bounds: [1.7, 46.9, 18.5, 54.95], every: 300, attr: "Quelle: Deutscher Wetterdienst", note: "Germany, last 15 minutes" },
    };
    s.src = ctx.store.get("lt.src", "goes"); if (!SRC[s.src]) s.src = "goes";
    s.win = Number(ctx.store.get("lt.win", "60")); if (![5, 15, 60].includes(s.win)) s.win = 60;   // the file holds the last hour and a scheduled run can be minutes late: the hour is the default
    s.data = null; s.grid = null; s.base = null;

    /* ---- map layers ---- */
    const empty = { type: "FeatureCollection", features: [] };
    if (!map.getSource("lightning")) {
      map.addSource("lightning", { type: "geojson", data: empty });
      map.addSource("lightning-grid", { type: "geojson", data: empty });
      const fac = ["interpolate", ["linear"], ["coalesce", ["get", "e"], 0], 0, 0.8, 600, 1, 3000, 1.6];
      const rad = (k) => ["interpolate", ["linear"], ["zoom"], 1, ["*", 1.6 * k, fac], 6, ["*", 3.4 * k, fac], 10, ["*", 5.5 * k, fac]];
      map.addLayer({ id: "lightning-grid", type: "circle", source: "lightning-grid", maxzoom: 3.5, paint: {
        "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, ["min", 7, ["+", 1.4, ["*", 0.22, ["sqrt", ["get", "n"]]]]], 3.5, ["min", 13, ["+", 2.5, ["*", 0.5, ["sqrt", ["get", "n"]]]]]],
        "circle-color": ["interpolate", ["linear"], ["get", "n"], 1, "#ffe600", 15, "#ffa000", 60, "#ff4d00", 250, "#c2000b"],
        "circle-opacity": 0.8, "circle-stroke-color": "rgba(0,0,0,0.5)", "circle-stroke-width": 0.5 } });
      // four age bands, newest brightest; their filters move with the clock
      [["#fff04a", 1, 1.15], ["#ffc21a", 0.9, 1], ["#ff7a00", 0.75, 0.9], ["#d1380a", 0.55, 0.8]].forEach((b, i) => {
        map.addLayer({ id: "lightning-" + i, type: "circle", source: "lightning", minzoom: 3.5, paint: {
          "circle-radius": rad(b[2]), "circle-color": b[0], "circle-opacity": b[1],
          "circle-stroke-color": "rgba(0,0,0,0.6)", "circle-stroke-width": 0.6 } });
      });
    }
    const PT = [0, 1, 2, 3].map((i) => "lightning-" + i);
    const vis = (ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });

    /* ---- the bar: source tabs, time window tabs and a readout; the legend carries the age colors ---- */
    const SRC_TIP = { goes: "NOAA GOES satellites: every flash of the Americas and the Pacific, 55 S to 55 N", ca: "Environment Canada: flash density, last 10 minutes", de: "Deutscher Wetterdienst: flash density, last 15 minutes" };
    const fil = ctx.filters([
      { key: "src", label: "Lightning source", value: s.src, options: Object.keys(SRC).map((k) => [k, SRC[k], { title: SRC_TIP[k] }]), onChange: (v) => pick("src", v) },
      { key: "win", label: "How far back", value: String(s.win), options: [["5", "5 min"], ["15", "15 min"], ["60", "60 min"]], onChange: (v) => pick("win", v) },
    ], { readout: true });
    s.fil = fil;
    const legend = (on) => { if (on && !s.leg) s.leg = ctx.legend({ key: "lightning-age", lo: "Older", hi: "Newest", grad: "linear-gradient(90deg,#d1380a,#ff7a00,#ffc21a,#fff04a)" }); if (!on && s.leg) { s.leg.remove(); s.leg = null; } };   // the age colors are for the flashes; the density maps bring their own colors
    const winTabs = fil.el.querySelector('[data-g="win"]');
    const readout = { set innerHTML(h) { fil.readout(h); }, style: {} };   // the status line below writes here
    const marks = () => { fil.set("src", s.src); fil.set("win", String(s.win)); };

    /* ---- GOES coverage: GOES-East and GOES-West together see about 55 S to 55 N and from 160 E over the Pacific and Americas to 20 W ---- */
    function lonHit(w, e, a, b) { for (let k = -2; k <= 2; k++) if (w < b + 360 * k && e > a + 360 * k) return true; return false; }
    function inCoverage() {
      const b = map.getBounds(), w = b.getWest(), e = b.getEast();
      if (b.getNorth() < -55 || b.getSouth() > 55) return false;
      return e - w >= 360 || lonHit(w, e, -180, -20) || lonHit(w, e, 160, 180);
    }

    /* ---- GOES flashes ---- */
    async function getFile(name) {
      const bases = s.base ? [s.base] : ["/api/lightning/", "/data/lightning/"];
      for (const b of bases) {
        try { const r = await fetch(b + name, { cache: "no-cache" }); if (r.ok) { const j = await r.json(); if (j && j.gen) { s.base = b; return j; } } } catch (e) { /* try the next place */ }
      }
      throw new Error("no lightning data");
    }
    const now = () => Date.now() / 1000;
    function drawGoes() {
      const d = s.data; if (!d) return;
      const feats = [];
      s.times = [];
      for (let i = 0; i < d.n; i++) {     // ages are measured at d.gen, so a file that is a few minutes old simply ages on
        const t = d.gen - d.age[i];
        if (now() - t > s.win * 60) continue;
        feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [d.lon[i] / 100, d.lat[i] / 100] }, properties: { t, e: d.e[i] } });
        s.times.push(t);
      }
      map.getSource("lightning").setData({ type: "FeatureCollection", features: feats });
      const g = s.grid, key = "n" + s.win, gf = [];
      if (g) for (let i = 0; i < g.x.length; i++) if (g[key][i] > 0) gf.push({ type: "Feature", geometry: { type: "Point", coordinates: [(g.x[i] + 0.5) * g.res - 180, (g.y[i] + 0.5) * g.res - 90] }, properties: { n: g[key][i] } });
      map.getSource("lightning-grid").setData({ type: "FeatureCollection", features: gf });
      fade();
    }
    // newest quarter bright, oldest quarter faint: the filters follow the clock
    function fade() {
      if (s.src !== "goes" || !s.data) return;
      const W = s.win * 60, t = now(), cut = [0.12, 0.35, 0.65, 1.001];
      PT.forEach((id, i) => { if (map.getLayer(id)) map.setFilter(id, ["all", [">=", ["get", "t"], t - W * cut[i]], ["<", ["get", "t"], i ? t - W * cut[i - 1] : t + 3600]]); });
    }
    function status() {
      if (s.src !== "goes") { readout.innerHTML = E(WMS[s.src].note); return; }
      const parts = [];
      if (s.data) { const lim = now() - s.win * 60, n = s.times.reduce((a, t) => a + (t >= lim ? 1 : 0), 0); parts.push("<b>" + n.toLocaleString() + "</b>&nbsp;flashes"); const old = Math.round((now() - s.data.gen) / 60); if (old >= 6) parts.push(old + " min old"); }
      else parts.push(s.failed ? "Lightning unavailable" : "--");
      const out = !inCoverage();
      if (out) parts.push("Outside coverage: Americas and Pacific only");
      readout.innerHTML = "<span>" + parts.join(" &middot; ") + "</span>";
      readout.style.whiteSpace = out ? "normal" : "";   // the note wraps instead of running off a phone screen
      readout.style.maxWidth = out ? "100vw" : "";
    }
    async function loadGoes() {
      try {
        const [d, g] = await Promise.all([getFile("latest.json"), getFile("density.json").catch(() => null)]);
        if (!ctx.isOn()) return;
        s.data = d; s.grid = g; s.failed = false;
        // the job that makes the file can be hours late: then an empty map would read as "no lightning"
        const old = now() - d.gen; ctx.notice(old > s.win * 60 ? tr("ui.lightning_old", "No lightning data since {time}", { time: new Date(d.gen * 1000).toLocaleTimeString((window.t && window.t.locale) || [], { weekday: "short", hour: "numeric", minute: "2-digit" }) }) : "");
      } catch (e) { s.failed = true; ctx.notice("Lightning unavailable"); }
      drawGoes(); status();
    }

    /* ---- ready-made density maps (Canada, Germany) ---- */
    function dropWms() { if (map.getLayer("lightning-wms")) map.removeLayer("lightning-wms"); if (map.getSource("lightning-wms")) map.removeSource("lightning-wms"); }
    function showWms(k) {
      dropWms();
      const w = WMS[k], bucket = Math.floor(Date.now() / 1000 / w.every);
      map.addSource("lightning-wms", { type: "raster", tiles: [w.url + "&_=" + bucket], tileSize: 256, bounds: w.bounds, maxzoom: 10, attribution: w.attr });
      map.addLayer({ id: "lightning-wms", type: "raster", source: "lightning-wms", paint: { "raster-opacity": 0.9, "raster-fade-duration": 0 } }, ctx.firstSymbol());
    }

    /* ---- switch between sources ---- */
    function apply() {
      const goes = s.src === "goes";
      vis(PT, goes); vis(["lightning-grid"], goes);
      winTabs.hidden = !goes; legend(goes);
      if (goes) { dropWms(); drawGoes(); } else { showWms(s.src); }
      marks(); status();
    }
    function pick(g, v) {
      s[g] = g === "win" ? Number(v) : v; ctx.store.set("lt." + g, String(s[g]));
      if (g === "src" && s.src !== "goes") { const w = WMS[s.src]; map.fitBounds([[w.bounds[0], w.bounds[1]], [w.bounds[2], w.bounds[3]]], { padding: 40, duration: 800 }); }
      apply();
    }

    /* ---- popups, timers ---- */
    const unbind = PT.map((id) => ctx.pointer(id, popup));
    s.un = () => unbind.forEach((u) => u());
    function popup(e) {
      const f = e.features[0], t = f.properties.t, mins = Math.max(0, Math.round((now() - t) / 60));
      ctx.popup(f.geometry.coordinates, "<b>Flash</b>" + (mins < 1 ? "just now" : mins + " min ago") + "<div class='m'>" + new Date(t * 1000).toLocaleTimeString() + "</div>");
    }
    s.onMove = () => status();
    map.on("moveend", s.onMove);
    s.clock = setInterval(() => { fade(); status(); }, 15000);
    s.refresh = setInterval(() => { if (s.src === "goes") loadGoes(); else showWms(s.src); }, 60000);
    apply(); loadGoes();
  },
  off(ctx) {
    const s = ctx.state, map = ctx.map;
    clearInterval(s.clock); clearInterval(s.refresh);
    if (s.fil) s.fil.remove(); if (s.leg) s.leg.remove();
    if (s.un) s.un();
    if (s.onMove) map.off("moveend", s.onMove);
    ["lightning-0", "lightning-1", "lightning-2", "lightning-3", "lightning-grid"].forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", "none"); });
    if (map.getLayer("lightning-wms")) map.removeLayer("lightning-wms");
    if (map.getSource("lightning-wms")) map.removeSource("lightning-wms");
  },
});
