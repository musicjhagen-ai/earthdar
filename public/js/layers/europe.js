/* Europe layers (UK, Ireland and the rest of Europe): satellite, lightning, fire danger and burnt areas, avalanche danger, river / rain / tide / wave gauges.
     eu-satellite   Meteosat and MTG pictures (natural color, infrared, dust, fog, air mass, storms) with a 4-hour loop. EUMETSAT EUMETView WMS through /api/eu/sat (src/europe.js)
     eu-lightning   MTG Lightning Imager flash areas, a 1-hour loop, same proxy
     eu-firedanger  EFFIS (Copernicus) Fire Weather Index with a 7-day loop (3 days back, 3 days forecast), and burnt areas with a two-handle date range; EFFIS sends CORS, so the browser calls it directly
     eu-avalanche   EAWS avalanche danger (levels 1 to 5) by region, one day at a time; regions from the avalanche.report vector tiles, levels merged by /api/eu/avalanche
     eu-gauges      one layer, four types: river level (France), rainfall and tide (England), wave buoys (Ireland); filter by type and by how fresh the reading is; /api/eu/gauges
   The pure helpers are at the end (exported for tools/europe.test.mjs). */
(function () {
  "use strict";
  const DAY = 86400000;
  const EUMETSAT = 'Contains modified <a href="https://view.eumetsat.int" target="_blank" rel="noopener">EUMETSAT</a> data';
  const EFFIS_URL = "https://maps.effis.emergency.copernicus.eu/effis";
  const EFFIS = 'Fire data: <a href="https://effis.jrc.ec.europa.eu" target="_blank" rel="noopener">EFFIS</a>, Copernicus Emergency Management Service';
  const EAWS = 'Avalanche bulletins: <a href="https://avalanche.report" target="_blank" rel="noopener">EAWS</a> services (CC BY 4.0)';

  const SAT_VIEWS = [
    ["color", "Natural color", "Daylight picture of the clouds and land (night: infrared)"],
    ["ir", "Infrared", "Cloud-top temperature, day and night"],
    ["dust", "Dust", "Saharan dust shows pink and magenta"],
    ["fog", "Fog", "Low cloud and fog at night"],
    ["airmass", "Air mass", "Warm, cold, dry and moist air masses"],
    ["storms", "Storms", "Strong updrafts: thunderstorm cells"],
  ];
  const LEVELS = [
    [1, "Low", "#ccff66"], [2, "Moderate", "#ffff00"], [3, "Considerable", "#ff9900"], [4, "High", "#ff0000"], [5, "Very high", "#3d0008"],
  ];
  const GAUGE_TYPES = [["river", "River level", "France"], ["rain", "Rainfall", "England"], ["tide", "Tide", "England"], ["wave", "Waves", "Ireland"]];
  const GAUGE_BOX = { river: [-5.5, 41.2, 9.8, 51.2], rain: [-6.2, 49.8, 2, 55.9], tide: [-6.2, 49.8, 2, 55.9], wave: [-16.5, 50.5, -4.5, 55.8] };
  const GAUGE_AGE = [["3", "3 h"], ["6", "6 h"], ["24", "24 h"], ["0", "Any"]];

  // ---------------------------------------------------------------- pure helpers
  const pad = (n) => String(n).padStart(2, "0");
  /** "2026-12-10T16:40:00Z" -> "20261210T1640" (the time part of a /api/eu/sat tile URL). */
  function compactTime(ms) { const d = new Date(ms); return d.getUTCFullYear() + pad(d.getUTCMonth() + 1) + pad(d.getUTCDate()) + "T" + pad(d.getUTCHours()) + pad(d.getUTCMinutes()); }
  /** Frame times (ms), oldest first, ending at `latestMs`, `count` frames `spacing` seconds apart; spacing is rounded up to a multiple of the picture step. */
  function frameTimes(latestMs, stepSec, spacingSec, count) {
    const sp = Math.max(stepSec, Math.ceil(spacingSec / stepSec) * stepSec) * 1000, out = [];
    for (let i = count - 1; i >= 0; i--) out.push(latestMs - i * sp);
    return out;
  }
  const dayKey = (ms) => new Date(ms).toISOString().slice(0, 10);
  /** The days of the avalanche date control: `back` days before today up to tomorrow, as "YYYY-MM-DD". */
  function avaDays(nowMs, back) { const out = []; for (let i = -back; i <= 1; i++) out.push(dayKey(nowMs + i * DAY)); return out; }
  /** A MapLibre expression: fill color by the EAWS level of the region id; levels not in `show` and regions with no rating are transparent. */
  function levelExpr(ratings, show) {
    const by = {};
    for (const id of Object.keys(ratings || {})) { const v = ratings[id]; if (v >= 1 && v <= 5 && (!show || show.includes(v))) (by[v] = by[v] || []).push(id); }
    const e = ["match", ["get", "id"]];
    for (const [v, , color] of LEVELS) if (by[v]) e.push(by[v], color);
    if (e.length === 2) return "rgba(0,0,0,0)";
    e.push("rgba(0,0,0,0)");
    return e;
  }
  /** FWI frames: UTC day strings from 3 days back to 3 days ahead. */
  function fwiDays(nowMs) { const out = []; for (let i = -3; i <= 3; i++) out.push(dayKey(nowMs + i * DAY)); return out; }
  /** EFFIS GetMap tile template (the tile bbox is filled in by MapLibre). */
  function effisUrl(layer, time) {
    return EFFIS_URL + "?service=WMS&version=1.3.0&request=GetMap&layers=" + layer + "&styles=&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=256&height=256&format=image/png&transparent=true" + (time ? "&time=" + time : "");
  }
  /** Gauges with a reading at most `hours` old (0 = any age). */
  function withinAge(items, nowSec, hours) { return !hours ? items : items.filter((g) => nowSec - g.t <= hours * 3600); }
  function fmtAgo(sec, nowSec) {
    const m = Math.max(0, Math.round((nowSec - sec) / 60));
    return m < 2 ? "just now" : m < 90 ? m + " min ago" : m < 2880 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " days ago";
  }
  const dayText = (d, withYear) => new Date(d * DAY).toLocaleDateString([], withYear ? { year: "numeric", month: "short", day: "numeric", timeZone: "UTC" } : { month: "short", day: "numeric", timeZone: "UTC" });
  const num = (v, d) => (Math.round(v * 10 ** d) / 10 ** d).toLocaleString();

  const E = typeof window !== "undefined" ? window.Earthdar : null;
  if (E) {
    const origin = () => location.origin;
    async function jget(url) { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.json(); }
    const clear = (map, ids, srcs) => { (ids || []).forEach((i) => { if (map.getLayer(i)) map.removeLayer(i); }); (srcs || []).forEach((i) => { if (map.getSource(i)) map.removeSource(i); }); };

    /* ================= eu-satellite ================= */
    E.register({
      id: "eu-satellite", cat: "weather", label: "Europe Satellite", title: "Europe Satellite: Meteosat and MTG", kind: "field",
      help: "Live pictures of Europe and Africa from the European Meteosat and MTG satellites, with a 4-hour loop: natural color, infrared, dust, fog, air mass and storms",
      async on(ctx) {
        const s = ctx.state;
        s.view = ctx.store.get("eu.sat.view", "color"); if (!SAT_VIEWS.some((v) => v[0] === s.view)) s.view = "color";
        s.times = null;
        const build = () => {
          if (s.tl) { s.tl.destroy(); s.tl = null; }
          const t = s.times && s.times[s.view];
          if (!t) { ctx.notice("Europe satellite unavailable"); return; }
          ctx.notice("");
          const frames = frameTimes(Date.parse(t.latest), t.step, 1800, 8).map((ms) => ({ time: ms / 1000, tiles: [origin() + "/api/eu/sat/" + s.view + "/" + compactTime(ms) + "/{z}/{x}/{y}.png"] }));
          s.tl = ctx.timeline("eusat-" + s.view, frames, { tileSize: 256, maxzoom: 6, opacity: 1, attribution: EUMETSAT });
        };
        s.filters = ctx.filters([{ key: "view", label: "View", value: s.view, options: SAT_VIEWS.map((v) => [v[0], v[1], { title: v[2] }]), onChange: (v) => { s.view = v; ctx.store.set("eu.sat.view", v); build(); } }]);
        try { s.times = (await jget("/api/eu/sat/times")).layers; } catch (e) { s.times = null; }
        if (!ctx.isOn()) return;
        build();
        s.refresh = setInterval(() => { if (!document.hidden) E.reload("eu-satellite"); }, 600000);
      },
      off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.tl) s.tl.destroy(); if (s.filters) s.filters.remove(); ctx.notice(""); },
    });

    /* ================= eu-lightning ================= */
    E.register({
      id: "eu-lightning", cat: "hazards", label: "Europe Lightning", title: "Europe Lightning: Last Hour", kind: "overlay", base: "dark",
      help: "Lightning over Europe and Africa seen by the MTG satellite, 5-minute pictures for the last hour",
      async on(ctx) {
        const s = ctx.state;
        try {
          const t = (await jget("/api/eu/sat/times")).layers.lightning;
          if (!ctx.isOn()) return;
          const frames = frameTimes(Date.parse(t.latest), t.step, 300, 12).map((ms) => ({ time: ms / 1000, tiles: [origin() + "/api/eu/sat/lightning/" + compactTime(ms) + "/{z}/{x}/{y}.png"] }));
          s.tl = ctx.timeline("eulightning", frames, { tileSize: 256, maxzoom: 6, opacity: 0.95, attribution: EUMETSAT });
          ctx.notice("");
        } catch (e) { ctx.notice("Europe lightning unavailable"); }
        s.refresh = setInterval(() => { if (!document.hidden) E.reload("eu-lightning"); }, 300000);
      },
      off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.tl) s.tl.destroy(); ctx.notice(""); },
    });

    /* ================= eu-firedanger ================= */
    const BA0 = Math.floor(Date.UTC(2001, 0, 1) / DAY);
    E.register({
      id: "eu-firedanger", cat: "hazards", label: "Europe Fire Danger", title: "Europe Fire Danger and Burnt Areas", kind: "overlay",
      help: "Fire Weather Index for Europe (3 days back to 3 days ahead) and the areas burnt since 2001, from the European Forest Fire Information System",
      on(ctx) {
        const s = ctx.state, map = ctx.map;
        s.mode = ctx.store.get("eu.fire.mode", "fwi"); if (s.mode !== "fwi" && s.mode !== "burnt") s.mode = "fwi";
        const today = Math.floor(Date.now() / DAY), jan1 = Math.floor(Date.UTC(new Date().getUTCFullYear(), 0, 1) / DAY);
        s.span = [jan1, today];
        const drop = () => {
          if (s.tl) { s.tl.destroy(); s.tl = null; }
          if (s.range) { s.range.destroy(); s.range = null; }
          if (s.leg) { s.leg.remove(); s.leg = null; }
          clear(map, ["eu-burnt"], ["eu-burnt"]);
        };
        const burnt = () => {
          clear(map, ["eu-burnt"], ["eu-burnt"]);
          const t = dayKey(s.span[0] * DAY) + "/" + dayKey(s.span[1] * DAY);
          map.addSource("eu-burnt", { type: "raster", tiles: [effisUrl("modis.ba", t)], tileSize: 256, maxzoom: 9, attribution: EFFIS });
          map.addLayer({ id: "eu-burnt", type: "raster", source: "eu-burnt", paint: { "raster-opacity": 0.9, "raster-fade-duration": 0 } }, ctx.firstSymbol());
        };
        const show = () => {
          drop();
          if (s.mode === "fwi") {
            const days = fwiDays(Date.now());
            s.tl = ctx.timeline("eufwi", days.map((d) => ({ time: Date.parse(d + "T12:00:00Z") / 1000, tiles: [effisUrl("mf010.fwi", d)] })), {
              tileSize: 256, maxzoom: 8, opacity: 0.8, start: 3, attribution: EFFIS,
              fmt: (t) => new Date(t * 1000).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }) });
            s.leg = ctx.legend({ key: "eu-fwi", lo: "Low", hi: "Very extreme", unit: "Fire Weather Index",
              grad: "linear-gradient(90deg,#aaf5c7 0 20%,#d9e84e 20% 40%,#f7a823 40% 60%,#e0462b 60% 80%,#a31216 80% 90%,#4a0a14 90%)" });
          } else {
            burnt();
            s.range = ctx.range({ min: BA0, max: today, step: 1, value: s.span, label: "Dates", from: "From", to: "To", fmt: (d) => dayText(d, true),
              sub: (a, b) => (b - a + 1).toLocaleString() + " days",
              onChange: (v, final) => { s.span = [v[0], v[1]]; if (final) burnt(); } });
          }
          s.readout && s.readout(s.mode === "fwi" ? "Fire danger index, daily" : "Burnt areas from satellite, 250 m");
        };
        s.filters = ctx.filters([{ key: "mode", label: "View", value: s.mode, options: [["fwi", "Fire danger", { title: "Fire Weather Index: how easily a fire starts and spreads (Low to Very extreme)" }], ["burnt", "Burnt areas", { title: "Areas burnt, seen by the MODIS satellite (from 2001)" }]],
          onChange: (v) => { s.mode = v; ctx.store.set("eu.fire.mode", v); show(); } }], { readout: true });
        s.readout = (h) => s.filters.readout(h);
        show();
        s.drop = drop;
      },
      off(ctx) { const s = ctx.state; if (s.drop) s.drop(); if (s.filters) s.filters.remove(); },
    });

    /* ================= eu-avalanche ================= */
    E.register({
      id: "eu-avalanche", cat: "hazards", label: "Avalanche Danger", title: "Europe Avalanche Danger", kind: "overlay",
      help: "European avalanche danger, levels 1 to 5, by region: the Alps, Pyrenees, Scotland, Norway and more, one day at a time",
      on(ctx) {
        const s = ctx.state, map = ctx.map;
        s.days = avaDays(Date.now(), 13); s.idx = 13; s.cache = {}; s.show = LEVELS.map((l) => l[0]);
        map.addSource("eu-ava", { type: "vector", tiles: ["https://static.avalanche.report/eaws_pbf/{z}/{x}/{y}.pbf"], minzoom: 0, maxzoom: 10, attribution: EAWS });
        map.addLayer({ id: "eu-ava-fill", type: "fill", source: "eu-ava", "source-layer": "micro-regions", paint: { "fill-color": "rgba(0,0,0,0)", "fill-opacity": 0.72 } }, ctx.firstSymbol());
        map.addLayer({ id: "eu-ava-line", type: "line", source: "eu-ava", "source-layer": "micro-regions", paint: { "line-color": "rgba(60,60,60,0.55)", "line-width": ["interpolate", ["linear"], ["zoom"], 3, 0.2, 8, 1] } }, ctx.firstSymbol());
        const paint = () => {
          const r = s.cache[s.days[s.idx]];
          if (map.getLayer("eu-ava-fill")) map.setPaintProperty("eu-ava-fill", "fill-color", levelExpr(r && r.ratings, s.show));
          const n = r ? Object.values(r.ratings).filter((v) => v >= 1 && s.show.includes(v)).length : 0;
          s.filters.readout(r ? (n ? "<b>" + n.toLocaleString() + "</b>&nbsp;regions" : "No bulletin for this day") : "Loading");
        };
        const sync = () => s.tr.update({ index: s.idx, playing: !!s.timer, text: new Date(s.days[s.idx] + "T12:00:00Z").toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }), sub: s.idx === 13 ? "Today" : s.idx > 13 ? "Tomorrow" : (13 - s.idx) + (13 - s.idx === 1 ? " day ago" : " days ago") });
        async function load() {
          const d = s.days[s.idx];
          if (!s.cache[d]) { try { s.cache[d] = await jget("/api/eu/avalanche?date=" + d); } catch (e) { s.cache[d] = { ratings: {} }; ctx.notice("Avalanche bulletins unavailable"); } }
          if (!ctx.isOn() || s.days[s.idx] !== d) return;
          paint();
        }
        const go = (i) => { s.idx = Math.max(0, Math.min(s.days.length - 1, i)); sync(); paint(); load(); };
        const stop = () => { clearInterval(s.timer); s.timer = null; sync(); };
        s.stop = stop;
        s.tr = ctx.transport({ count: s.days.length, nowIndex: 13,
          onScrub: (i) => { stop(); go(i); }, onStep: (d) => { stop(); go(s.idx + d); }, onNow: () => { stop(); go(13); },
          onToggle: () => { if (s.timer) return stop(); s.timer = setInterval(() => go(s.idx >= s.days.length - 1 ? 0 : s.idx + 1), 1400); sync(); } });
        s.filters = ctx.filters([{ key: "lv", label: "Danger level", multi: true, value: s.show.map(String), options: LEVELS.map((l) => [String(l[0]), l[0] + " " + l[1], { color: l[2] }]),
          onChange: (v, on, all) => { s.show = all.lv.map(Number); paint(); } }], { readout: true });
        s.leg = ctx.legend({ key: "eu-ava", lo: "1 Low", hi: "5 Very high", unit: "Danger level", grad: "linear-gradient(90deg,#ccff66 0 20%,#ffff00 20% 40%,#ff9900 40% 60%,#ff0000 60% 80%,#3d0008 80%)" });
        s.un = ctx.pointer("eu-ava-fill", (e) => {
          const f = e.features && e.features[0]; if (!f) return;
          const r = s.cache[s.days[s.idx]], v = r && r.ratings[f.properties.id], lv = LEVELS.find((l) => l[0] === v);
          ctx.detail({ lngLat: e.lngLat, fly: false, title: lv ? "Danger level " + lv[0] + ": " + lv[1] : "No danger rating", sub: new Date(s.days[s.idx] + "T12:00:00Z").toLocaleDateString([], { dateStyle: "long", timeZone: "UTC" }),
            rows: [["Region", f.properties.id]], link: { href: "https://avalanche.report/", label: "Avalanche bulletins" } });
        });
        sync(); load();
      },
      off(ctx) {
        const s = ctx.state, map = ctx.map;
        if (s.stop) s.stop();
        if (s.un) s.un(); if (s.tr) s.tr.destroy(); if (s.filters) s.filters.remove(); if (s.leg) s.leg.remove();
        clear(map, ["eu-ava-line", "eu-ava-fill"], ["eu-ava"]); ctx.notice("");
      },
    });

    /* ================= eu-gauges ================= */
    const GCFG = {
      river: { noun: "gauges", paint: ["case", ["!", ["has", "d"]], "#8aa3b5", [">=", ["get", "d"], 0.1], "#e03131", [">=", ["get", "d"], 0.02], "#f76707", ["<=", ["get", "d"], -0.02], "#12b886", "#1c8fd6"],
        legend: { lo: "Falling", hi: "Rising fast", unit: "30 min change", grad: "linear-gradient(90deg,#12b886,#1c8fd6,#f76707,#e03131)" } },
      rain: { noun: "gauges", paint: ["interpolate", ["linear"], ["get", "v"], 0, "#aab7c2", 0.2, "#74c0fc", 1, "#228be6", 3, "#7048e8", 8, "#c2255c"],
        legend: { lo: "0", hi: "8+", unit: "mm / 15 min", grad: "linear-gradient(90deg,#aab7c2,#74c0fc,#228be6,#7048e8,#c2255c)" } },
      tide: { noun: "gauges", paint: "#0c8599", legend: null },
      wave: { noun: "buoys", paint: ["interpolate", ["linear"], ["get", "v"], 0, "#4dabf7", 1, "#228be6", 2.5, "#f59f00", 4, "#e8590c", 6, "#c2255c", 9, "#6741d9"],
        legend: { lo: "0", hi: "9+", unit: "m wave height", grad: "linear-gradient(90deg,#4dabf7,#228be6,#f59f00,#e8590c,#c2255c,#6741d9)" } },
    };
    E.register({
      id: "eu-gauges", cat: "hazards", label: "Europe Gauges", title: "Europe Gauges: Rivers, Rain, Tides and Waves", kind: "points", base: "light",
      help: "Live gauges: river levels in France, rainfall and tide gauges in England, wave buoys around Ireland",
      on(ctx) {
        const s = ctx.state, map = ctx.map;
        s.type = ctx.store.get("eu.gauges.type", "river"); if (!GCFG[s.type]) s.type = "river";
        s.age = ctx.store.get("eu.gauges.age", "6"); if (!GAUGE_AGE.some((a) => a[0] === s.age)) s.age = "6";
        s.data = {}; s.first = true;
        const empty = { type: "FeatureCollection", features: [] };
        map.addSource("eu-gauges", { type: "geojson", data: empty });
        map.addLayer({ id: "eu-gauges", type: "circle", source: "eu-gauges", paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 3, 7, 5, 11, 8], "circle-color": GCFG[s.type].paint, "circle-opacity": 0.9, "circle-stroke-color": "rgba(255,255,255,0.9)", "circle-stroke-width": 0.8 } }, ctx.firstSymbol());
        const unitOf = (d) => (d.type === "rain" ? " mm" : " m");
        const detail = (g, d) => {
          const now = Date.now() / 1000, rows = [[d.label, num(g.v, d.type === "rain" ? 1 : 2) + unitOf(d)], ["Updated", fmtAgo(g.t, now)]];
          if (g.u === "mAOD") rows.push(["Datum", "Ordnance Datum Newlyn"]);
          if (d.type === "river" && g.d !== null && g.d !== undefined) rows.push(["Change, last 30 min", (g.d > 0 ? "+" : "") + num(g.d * 100, 0) + " cm"]);
          if (g.x && g.x.river) rows.push(["River", g.x.river]);
          if (d.type === "wave" && g.x) {
            if (g.x.hmax !== undefined) rows.push(["Highest wave", num(g.x.hmax, 1) + " m"]);
            if (g.x.tp !== undefined) rows.push(["Wave period", num(g.x.tp, 1) + " s"]);
            if (g.x.wind !== undefined) rows.push(["Wind", g.x.wind + " kt"]);
            if (g.x.sst !== undefined) rows.push(["Water temperature", num(g.x.sst, 1) + " °C"]);
          }
          rows.push(["Source", d.credit]);
          return { lngLat: [g.lo, g.la], title: g.n, sub: d.label, rows };
        };
        const draw = () => {
          const d = s.data[s.type]; if (!d) return;
          const list = withinAge(d.items, Date.now() / 1000, Number(s.age));
          map.getSource("eu-gauges").setData({ type: "FeatureCollection", features: list.map((g) => ({ type: "Feature", geometry: { type: "Point", coordinates: [g.lo, g.la] }, properties: { id: g.i, v: g.v, t: g.t, ...(g.d !== null && g.d !== undefined ? { d: g.d } : {}) } })) });
          s.byId = Object.fromEntries(list.map((g) => [g.i, g]));
          const cov = GAUGE_TYPES.find((t) => t[0] === s.type)[2], noun = GCFG[s.type].noun;
          s.filters.readout(list.length ? "<b>" + list.length.toLocaleString() + "</b>&nbsp;" + noun + "&nbsp;·&nbsp;" + cov : "No " + noun + " this fresh", cov + " only");
          const top = list.slice().sort((a, b) => (s.type === "river" ? Math.abs(b.d || 0) - Math.abs(a.d || 0) : b.v - a.v)).slice(0, 300);
          const bad = d.type === "rain" ? 1 : d.type === "river" ? 2 : 1;
          ctx.setItems(top.map((g) => ({ id: "eug:" + g.i, g, lngLat: [g.lo, g.la], badge: num(g.v, bad), badgeColor: "#1c7ed6", title: g.n, sub: fmtAgo(g.t, Date.now() / 1000), detail: () => detail(g, d) })),
            { noun: GCFG[s.type].noun, empty: "No " + GCFG[s.type].noun + " this fresh", sorts: [
              [s.type === "river" ? "Biggest change" : s.type === "rain" ? "Wettest" : s.type === "wave" ? "Highest waves" : "Highest", (a, b) => (s.type === "river" ? Math.abs(b.g.d || 0) - Math.abs(a.g.d || 0) : b.g.v - a.g.v)],
              ["Newest", (a, b) => b.g.t - a.g.t], ["Name", (a, b) => a.title.localeCompare(b.title)]] });
          if (s.leg) { s.leg.remove(); s.leg = null; }
          const L = GCFG[s.type].legend; if (L) s.leg = ctx.legend({ key: "eug-" + s.type, ...L });
        };
        const load = async () => {
          const t = s.type;
          try { s.data[t] = await jget("/api/eu/gauges?type=" + t); ctx.notice(""); } catch (e) { if (!s.data[t]) { ctx.notice("Gauges unavailable"); s.filters.readout("--"); return; } }
          if (ctx.isOn() && s.type === t) draw();
        };
        s.filters = ctx.filters([
          { key: "type", label: "Type", value: s.type, options: GAUGE_TYPES.map((t) => [t[0], t[1], { title: t[2] }]), onChange: (v) => {
            s.type = v; ctx.store.set("eu.gauges.type", v); map.setPaintProperty("eu-gauges", "circle-color", GCFG[v].paint);
            const b = GAUGE_BOX[v]; if (!s.first) map.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 40, duration: 800 });
            s.first = false; map.getSource("eu-gauges").setData(empty); s.filters.readout("Loading"); load(); } },
          { key: "age", label: "Reading age: only gauges that reported within", value: s.age, options: GAUGE_AGE, onChange: (v) => { s.age = v; ctx.store.set("eu.gauges.age", v); draw(); } },
        ], { readout: true });
        s.filters.readout("Loading");
        s.un = ctx.pointer("eu-gauges", (e) => { const f = e.features && e.features[0]; const g = f && s.byId && s.byId[f.properties.id]; if (g) ctx.detail({ ...detail(g, s.data[s.type]), fly: false }); });
        load();
        s.refresh = setInterval(() => { if (!document.hidden) load(); }, 600000);
      },
      off(ctx) {
        const s = ctx.state, map = ctx.map;
        clearInterval(s.refresh); if (s.un) s.un(); if (s.filters) s.filters.remove(); if (s.leg) s.leg.remove();
        clear(map, ["eu-gauges"], ["eu-gauges"]); ctx.notice("");
      },
    });
  }

  // for tools/europe.test.mjs
  if (typeof module !== "undefined" && module.exports) module.exports = { compactTime, frameTimes, avaDays, levelExpr, fwiDays, effisUrl, withinAge, fmtAgo, dayKey, LEVELS, SAT_VIEWS };
})();
