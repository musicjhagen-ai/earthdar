/* Japan, from the Japan Meteorological Agency (JMA). Source: "Japan Meteorological Agency website", JMA Public Data License v1.0 (compatible with CC BY 4.0).
   jma-warnings   weather warnings, advisories and emergency (special) warnings per forecast area, colored by level, with a level filter and a list.
                  The warnings come through the Worker (src/jma.js: /api/jma/warnings, which merges the reports with the English names of area.json); the area shapes
                  (class10s.json, 150 forecast areas with English names) are read from JMA directly (it sends CORS headers).
   jma-satellite  Himawari-9 over Japan, a new picture every 2.5 minutes, the last 2 hours as a loop: Infrared | Visible | True color (tiles direct from JMA).
   jma-risk       "Kikikuru" risk maps now and the last 6 hours: Landslide | Flood | Inundation (tiles direct from JMA; blank where there is no raised risk).
   Needs regions.js loaded first (for the list and detail helpers). */
(function () {
  "use strict";
  const JMA = "https://www.jma.go.jp/bosai/";
  const CREDIT = "Source: Japan Meteorological Agency website";
  const LINK = "https://www.jma.go.jp/bosai/warning/";

  /* ---------- pure helpers (tested in tools/jma-dea.test.mjs) ---------- */
  // JMA warning code -> [English name, level]; level 1 advisory, 2 warning, 3 urgent warning, 4 emergency warning (keep in step with src/jma.js)
  const WARNING = {
    "02": ["Blizzard", 2], "03": ["Heavy Rain", 2], "04": ["Flood", 2], "05": ["Storm", 2], "06": ["Heavy Snow", 2], "07": ["High Waves", 2], "08": ["Storm Surge", 2], "09": ["Landslide", 2],
    "10": ["Heavy Rain", 1], "12": ["Heavy Snow", 1], "13": ["Blowing Snow", 1], "14": ["Thunderstorm", 1], "15": ["Strong Wind", 1], "16": ["High Waves", 1], "17": ["Snow Melt", 1],
    "18": ["Flood", 1], "19": ["Storm Surge", 1], "20": ["Dense Fog", 1], "21": ["Dry Air", 1], "22": ["Avalanche", 1], "23": ["Low Temperature", 1], "24": ["Frost", 1],
    "25": ["Icing", 1], "26": ["Snow Accretion", 1], "27": ["Other", 1], "29": ["Landslide", 1],
    "43": ["Heavy Rain", 3], "48": ["Storm Surge", 3], "49": ["Landslide", 3],
    "32": ["Blizzard", 4], "33": ["Heavy Rain", 4], "35": ["Storm", 4], "36": ["Heavy Snow", 4], "37": ["High Waves", 4], "38": ["Storm Surge", 4], "39": ["Landslide", 4],
  };
  const LEVELS = { 1: { name: "Advisory", color: "#f2e700" }, 2: { name: "Warning", color: "#ff2800" }, 3: { name: "Urgent Warning", color: "#aa00aa" }, 4: { name: "Emergency Warning", color: "#0c000c" } };   // the colors JMA uses on its own map
  const STATUS = { "発表": "Issued", "継続": "In effect", "警報から注意報": "Lowered to advisory", "注意報から警報": "Raised to warning" };
  const levelOf1 = (code) => (WARNING[code] || [code, 1])[1];
  const nameOf = (code) => (WARNING[code] || ["Other", 1])[0];
  /** the highest level among [[code, status], ...] (0 for none) */
  const levelOf = (list) => list.reduce((m, w) => Math.max(m, levelOf1(w[0])), 0);
  /** the entries of a warning list that are at one of the shown levels */
  const shown = (list, lv) => list.filter((w) => lv.includes(levelOf1(w[0])));
  /** "20261210170000" -> epoch seconds (JMA times are UTC in these lists) */
  const stamp = (s) => Date.UTC(+s.slice(0, 4), +s.slice(4, 6) - 1, +s.slice(6, 8), +s.slice(8, 10), +s.slice(10, 12), +s.slice(12, 14)) / 1000;
  /** a JMA time list [{ basetime, validtime }] -> [{ base, valid, t }] oldest first */
  const parseTimes = (list) => (list || []).map((x) => (x.member ? { base: x.basetime, valid: x.validtime, t: stamp(x.validtime), member: x.member } : { base: x.basetime, valid: x.validtime, t: stamp(x.validtime) })).sort((a, b) => a.t - b.t);
  const jst = (t) => new Date(t * 1000).toLocaleString("en-US", { timeZone: "Asia/Tokyo", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " JST";
  const R = typeof window !== "undefined" ? window.EarthdarRegions : null;
  const E = typeof Earthdar !== "undefined" ? Earthdar : null;

  /* ---------- the weather warnings ---------- */
  let geoPromise = null;
  const areaShapes = () => (geoPromise = geoPromise || fetch(JMA + "common/const/geojson/class10s.json").then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); }).catch((e) => { geoPromise = null; throw e; }));

  if (E && R) E.register({
    id: "jma-warnings", cat: "hazards", label: "Japan Warnings", title: "Japan Weather Warnings", kind: "overlay", help: "Japan: weather warnings, advisories and emergency warnings from the Japan Meteorological Agency",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.byId = {}; s.data = null; s.shapes = null;
      let saved; try { saved = JSON.parse(ctx.store.get("jma.levels4", "[1,2,3,4]")); } catch (e) { saved = null; }
      s.lv = Array.isArray(saved) && saved.length ? saved.map(Number).filter((n) => LEVELS[n]) : [1, 2, 3, 4];
      R.ensure(map, "jma-warnings", [
        { id: "jma-warnings-fill", type: "fill", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.5 } },
        { id: "jma-warnings-line", type: "line", paint: { "line-color": "#000", "line-width": 0.8, "line-opacity": 0.6 } },
      ], null, CREDIT);
      R.show(map, ["jma-warnings-fill", "jma-warnings-line"], true);
      s.legend = ctx.legend({ key: "jma-level", lo: "Advisory", hi: "Emergency", grad: R.stops([LEVELS[1].color, LEVELS[2].color, LEVELS[3].color, LEVELS[4].color]) });
      s.bar = ctx.filters([{ key: "lv", label: "Warning level", multi: true, value: s.lv.map(String), options: [1, 2, 3, 4].map((n) => [String(n), LEVELS[n].name, { color: LEVELS[n].color }]),
        onChange: (v) => { s.lv = v.map(Number); ctx.store.set("jma.levels4", JSON.stringify(s.lv)); draw(); } }]);
      function draw() {
        if (!s.data || !s.shapes) return;
        const updated = Date.parse(s.data.updated), feats = [], list = []; s.byId = {};
        s.shapes.features.forEach((f) => {
          const a = s.data.areas[f.properties.code];
          if (!a) return;
          const w = shown(a.w, s.lv), top = levelOf(w);
          if (!w.length) return;
          const p = f.properties, en = p.enName || p.name, lv = LEVELS[top];
          const names = [];
          w.forEach((x) => { const t = nameOf(x[0]) + " " + LEVELS[levelOf1(x[0])].name; if (!names.includes(t)) names.push(t); });
          const muni = (a.m || []).map((m) => { const mw = shown(m[1].map((c) => [c, ""]), s.lv); return mw.length ? m[0] + ": " + [...new Set(mw.map((x) => nameOf(x[0])))].join(", ") : ""; }).filter(Boolean);
          const it = R.item("jma-warnings", { id: p.code, lngLat: R.center(f.geometry), time: updated, rank: top, color: lv.color, badge: String(w.length), title: en + (p.name && p.name !== en ? " (" + p.name + ")" : ""),
            sub: lv.name + " · " + [...new Set(w.map((x) => nameOf(x[0])))].join(", "), dTitle: en, dSub: p.name || "",
            rows: [["Level", lv.name], ["Active", names.join(" · ")], ["Status", [...new Set(w.map((x) => STATUS[x[1]] || "In effect"))].join(", ")], ["Towns", muni.slice(0, 14).join(" · ") + (muni.length > 14 ? " · +" + (muni.length - 14) + " more" : "")],
              ["Report", isNaN(updated) ? "" : jst(updated / 1000)], ["Source", "Japan Meteorological Agency"]], link: R.link(LINK, "JMA Warnings") });
          s.byId[it.id] = it; list.push(it);
          feats.push({ type: "Feature", geometry: f.geometry, properties: { iid: it.id, color: lv.color } });
        });
        R.set(map, "jma-warnings", feats);
        R.list(ctx, list, { noun: "areas", empty: s.lv.length === 4 ? "No warnings or advisories in effect in Japan" : "None at the chosen levels" });
        ctx.notice("");
      }
      async function load() {
        try {
          const [shapes, data] = await Promise.all([areaShapes(), ctx.getJSON("/api/jma/warnings")]);
          if (!ctx.isOn()) return;
          s.shapes = shapes; s.data = data; draw();
        } catch (e) { if (ctx.isOn()) ctx.notice("JMA warnings unavailable"); }   // the Worker also answers with an error when JMA's newest report is older than 36 hours
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("jma-warnings-fill", (e) => R.open(ctx, s.byId[e.features[0].properties.iid], e.lngLat));
    },
    off(ctx) {
      const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove();
      R.show(ctx.map, ["jma-warnings-fill", "jma-warnings-line"], false); R.unlist(ctx); ctx.notice("");
    },
  });

  /* ---------- Himawari-9 over Japan ---------- */
  const BANDS = { ir: ["B13/TBB", "Infrared", "Warmer", "Colder", "linear-gradient(90deg,#000,#fff)", "Clouds and ground by temperature: white = cold, high cloud"],
    vis: ["B03/ALBD", "Visible", "Dark", "Bright", "linear-gradient(90deg,#000,#fff)", "Sunlight reflected from clouds and ground (dark at night)"], true: ["REP/ETC", "True Color", "", "", "", "Natural color (dark at night)"] };
  if (E) E.register({
    id: "jma-satellite", cat: "weather", label: "Japan Satellite", title: "Himawari Satellite over Japan", kind: "field", help: "Himawari-9 satellite pictures of Japan every 2.5 minutes, the last 2 hours as a loop (Japan Meteorological Agency)",
    async on(ctx) {
      const s = ctx.state;
      s.band = ctx.store.get("jma.sat", "ir"); if (!BANDS[s.band]) s.band = "ir";
      const list = parseTimes(await ctx.getJSON(JMA + "himawari/data/satimg/targetTimes_jp.json"));
      if (!ctx.isOn()) return;
      const times = list.slice(-49);   // 2 hours at 2.5 minutes
      function build() {
        if (s.tl) s.tl.destroy(); if (s.leg) { s.leg.remove(); s.leg = null; }
        const b = BANDS[s.band];
        s.tl = ctx.timeline("jma-sat-" + s.band, times.map((x) => ({ time: x.t, tiles: [JMA + "himawari/data/satimg/" + x.base + "/jp/" + x.valid + "/" + b[0] + "/{z}/{x}/{y}.jpg"] })), {
          tileSize: 256, maxzoom: 6, opacity: 1, start: times.length - 1, attribution: "Himawari-9: Japan Meteorological Agency",
          fmt: (t) => new Date(t * 1000).toLocaleTimeString("en-US", { timeZone: "Asia/Tokyo", hour: "numeric", minute: "2-digit" }) + " JST" });
        if (b[2]) s.leg = ctx.legend({ key: "jma-sat-" + s.band, lo: b[2], hi: b[3], grad: b[4] });
      }
      s.bar = ctx.filters([{ key: "band", label: "Satellite picture", value: s.band, options: Object.keys(BANDS).map((k) => [k, BANDS[k][1], { title: BANDS[k][5] }]),
        onChange: (v) => { s.band = v; ctx.store.set("jma.sat", v); build(); } }]);
      build();
      s.refresh = setInterval(() => Earthdar.reload("jma-satellite"), 300000);
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.tl) s.tl.destroy(); if (s.leg) s.leg.remove(); if (s.bar) s.bar.remove(); },
  });

  /* ---------- Kikikuru: landslide, flood and inundation risk ---------- */
  const RISK = { land: ["Landslide", "Risk of landslides and mudslides from heavy rain"], flood: ["Flood", "Risk of flooding of small and medium rivers"], inund: ["Inundation", "Risk of flooding from rain that cannot drain (streets, low ground)"] };
  const RISK_COLORS = ["#f2e700", "#ff2800", "#aa00aa", "#000000"];   // JMA risk map: caution, warning, dangerous, disaster imminent
  if (E) E.register({
    id: "jma-risk", cat: "hazards", label: "Japan Rain Risk", title: "Japan Landslide and Flood Risk", kind: "overlay", help: "Japan: landslide, river flood and inundation risk now and over the last 6 hours (Japan Meteorological Agency 'Kikikuru'); blank where the risk is not raised",
    async on(ctx) {
      const s = ctx.state;
      s.el = ctx.store.get("jma.risk", "land"); if (!RISK[s.el]) s.el = "land";
      const list = parseTimes(await ctx.getJSON(JMA + "jmatile/data/risk/targetTimes.json"));
      if (!ctx.isOn()) return;
      function build() {
        if (s.tl) s.tl.destroy();
        s.tl = ctx.timeline("jma-risk-" + s.el, list.map((x) => ({ time: x.t, tiles: [JMA + "jmatile/data/risk/" + x.base + "/" + (x.member || "none") + "/" + x.valid + "/surf/" + s.el + "/{z}/{x}/{y}.png"] })), {
          tileSize: 256, maxzoom: 10, opacity: 0.85, start: list.length - 1, attribution: "Risk maps: Japan Meteorological Agency",
          fmt: (t) => new Date(t * 1000).toLocaleTimeString("en-US", { timeZone: "Asia/Tokyo", hour: "numeric", minute: "2-digit" }) + " JST" });
      }
      s.leg = ctx.legend({ key: "jma-risk", lo: "Caution", hi: "Imminent", grad: R ? R.stops(RISK_COLORS) : "linear-gradient(90deg,#f2e700,#ff2800,#aa00aa,#000)" });
      s.bar = ctx.filters([{ key: "el", label: "Risk type", value: s.el, options: Object.keys(RISK).map((k) => [k, RISK[k][0], { title: RISK[k][1] }]), onChange: (v) => { s.el = v; ctx.store.set("jma.risk", v); build(); } }]);
      build();
      s.refresh = setInterval(() => Earthdar.reload("jma-risk"), 600000);
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.tl) s.tl.destroy(); if (s.leg) s.leg.remove(); if (s.bar) s.bar.remove(); },
  });

  // for tools/jma-dea.test.mjs
  if (typeof module !== "undefined" && module.exports) module.exports = { levelOf, shown, parseTimes, stamp, nameOf };
})();
