/* Aviation: airports with live flight categories (VFR, MVFR, IFR, LIFR) from the METAR reports of the NOAA Aviation Weather Center.
   Airports: OurAirports (public domain), static file /data/static/airports.json. Reports: our Worker route /api/metar (src/aviation.js), which turns NOAA's bulk file into one compact JSON,
   cached 10 minutes. The browser asks for it at most once every 10 minutes (window.EarthdarMetar.get() is shared: other layers can use the same call). */
(function () {
  "use strict";
  const empty = () => ({ type: "FeatureCollection", features: [] });
  const CAT = { VFR: "#2fb457", MVFR: "#1c7ed6", IFR: "#e03131", LIFR: "#c2188c" };
  const CATS = ["VFR", "MVFR", "IFR", "LIFR"];

  /* one shared, throttled fetch of the whole world's reports */
  const Metar = window.EarthdarMetar || (window.EarthdarMetar = (function () {
    let cur = null, at = 0, prom = null;
    return {
      async get(force) {
        if (cur && !force && Date.now() - at < 10 * 60000) return cur;
        if (prom) return prom;
        prom = (async () => {
          const r = await fetch("/api/metar"); if (!r.ok) throw new Error(r.status);
          const d = await r.json(), I = {}; d.fields.forEach((f, i) => { I[f] = i; });
          cur = { time: d.time, rows: d.rows, I, at: Date.now() }; at = Date.now(); return cur;
        })().finally(() => { prom = null; });
        return prom;
      },
    };
  })());

  /* a few words of METAR, decoded */
  const WX = { "-": "light ", "+": "heavy ", VC: "nearby ", MI: "shallow ", PR: "partial ", BC: "patches of ", DR: "drifting ", BL: "blowing ", SH: "showers of ", TS: "thunderstorm ", FZ: "freezing ",
    DZ: "drizzle", RA: "rain", SN: "snow", SG: "snow grains", IC: "ice crystals", PL: "ice pellets", GR: "hail", GS: "small hail", UP: "unknown precipitation", BR: "mist", FG: "fog", FU: "smoke", VA: "volcanic ash",
    DU: "dust", SA: "sand", HZ: "haze", PY: "spray", PO: "dust whirls", SQ: "squalls", FC: "funnel cloud", SS: "sandstorm", DS: "duststorm" };
  function wxText(s) {
    return String(s || "").split(/\s+/).filter(Boolean).map((tok) => {
      let t = tok, out = "";
      if (t[0] === "+" || t[0] === "-") { out += WX[t[0]]; t = t.slice(1); }
      while (t.length >= 2) { const k = t.slice(0, 2); if (!WX[k]) return tok; out += WX[k]; t = t.slice(2); }
      return out.trim();
    }).join(", ");
  }
  const SKY = { FEW: "few", SCT: "scattered", BKN: "broken", OVC: "overcast", VV: "sky obscured" };
  function skyText(raw) {
    const m = [...String(raw).matchAll(/\b(FEW|SCT|BKN|OVC|VV)(\d{3})/g)];
    if (!m.length) return /CAVOK/.test(raw) ? "clear (CAVOK)" : /\b(CLR|SKC|NSC|NCD)\b/.test(raw) ? "clear" : "";
    return m.map((x) => SKY[x[1]] + " at " + (Number(x[2]) * 100).toLocaleString() + " ft").join(", ");
  }
  const F = (c) => Math.round((c * 9) / 5 + 32);
  const ago = (t) => { const m = Math.round((Date.now() - t) / 60000); return m < 90 ? m + " min ago" : Math.round(m / 60) + " h ago"; };

  Earthdar.register({
    id: "airports", cat: "transport", label: "Airports", title: "Airports and Flight Conditions", kind: "points", help: "Airports colored by live flight category: VFR, MVFR, IFR, LIFR (METAR, NOAA Aviation Weather Center)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      if (!map.getSource("airports")) {
        map.addSource("airports", { type: "geojson", data: empty() });
        const color = ["match", ["get", "cat"], "VFR", CAT.VFR, "MVFR", CAT.MVFR, "IFR", CAT.IFR, "LIFR", CAT.LIFR, "#adb5bd"];
        map.addLayer({ id: "airports-small", type: "circle", source: "airports", filter: ["==", ["get", "sz"], 0], minzoom: 3.5,
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 3.5, 2.5, 8, 6], "circle-color": color, "circle-stroke-color": "#000", "circle-stroke-width": 0.8, "circle-opacity": 0.9 } });
        map.addLayer({ id: "airports", type: "circle", source: "airports", filter: ["==", ["get", "sz"], 1],
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 3.5, 5, 6, 9, 9], "circle-color": color, "circle-stroke-color": "#000", "circle-stroke-width": 1.4, "circle-opacity": 0.95 } });
        map.addLayer({ id: "airports-big", type: "circle", source: "airports", filter: ["==", ["get", "sz"], 2],
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 5, 5, 8, 9, 11], "circle-color": color, "circle-stroke-color": "#000", "circle-stroke-width": 1.8 } });
        map.addLayer({ id: "airports-name", type: "symbol", source: "airports", minzoom: 5.5, filter: [">=", ["get", "sz"], 1],
          layout: { "text-field": ["get", "code"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-offset": [0, 1.2], "text-optional": true },
          paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.6 } });
      }
      const ids = ["airports-small", "airports", "airports-big", "airports-name"];
      ids.forEach((i) => map.setLayoutProperty(i, "visibility", "visible"));
      s.filter = ctx.store.get("airports.cat", "all"); if (s.filter !== "all" && !CATS.includes(s.filter)) s.filter = "all";
      const apply = () => { ["airports-small", "airports", "airports-big"].forEach((id, i) => { const base = ["==", ["get", "sz"], i]; map.setFilter(id, s.filter === "all" ? base : ["all", base, ["==", ["get", "cat"], s.filter]]); }); };
      const bar = ctx.filters([{ key: "cat", label: "Flight category", value: s.filter, options: [["all", "All"]].concat(CATS.map((c) => [c, c, { color: CAT[c] }])), onChange: (v) => { s.filter = v; ctx.store.set("airports.cat", v); apply(); } }], { readout: true });
      s.bar = bar; bar.readout("--");
      apply();

      const [ap] = await Promise.all([ctx.getJSON("/data/static/airports.json")]);
      if (!ctx.isOn()) return;
      const info = {}; ap.rows.forEach((r) => { info[r[0]] = r; });
      s.info = info;
      async function load(force) {
        let m = null;
        try { m = await Metar.get(force); ctx.notice(""); } catch (e) { ctx.notice("Flight conditions unavailable"); }
        if (!ctx.isOn()) return;
        const I = m ? m.I : null; s.I = I; const seen = new Set(), feats = [];
        s.metar = {};
        if (m) m.rows.forEach((r) => {
          const id = r[I.id]; s.metar[id] = r; seen.add(id);
          const a = info[id];
          feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [r[I.lon], r[I.lat]] }, properties: { id, code: a && a[1] ? a[1] : id, cat: r[I.cat] || "", sz: a ? (a[6] === "L" ? 2 : 1) : 0 } });
        });
        ap.rows.forEach((a) => { if (!seen.has(a[0])) feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [a[4], a[3]] }, properties: { id: a[0], code: a[1] || a[0], cat: "", sz: a[6] === "L" ? 2 : 1 } }); });
        map.getSource("airports").setData({ type: "FeatureCollection", features: feats });
        const counts = {}; feats.forEach((f) => { if (f.properties.cat) counts[f.properties.cat] = (counts[f.properties.cat] || 0) + 1; });
        const n = Object.values(counts).reduce((x, y) => x + y, 0);
        bar.readout(m ? "<b>" + n.toLocaleString() + "</b>&nbsp;reports&nbsp;·&nbsp;" + new Date(m.time).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) : "<b>" + ap.rows.length.toLocaleString() + "</b>&nbsp;airports");
      }
      await load(false);
      s.refresh = setInterval(() => load(false), 10 * 60000 + 5000);
      const click = (e) => {
        const p = e.features[0].properties, a = info[p.id], r = s.metar && s.metar[p.id], title = a ? a[2] : p.id;
        let rows = [];
        if (r) {
          const g = (k) => r[s.I[k]];
          const wind = g("wspd") == null ? "" : g("wspd") === 0 ? "calm" : (g("wdir") == null ? "variable" : "from " + g("wdir") + "°") + " at " + g("wspd") + " kt" + (g("wgst") ? ", gusts " + g("wgst") + " kt" : "");
          rows = [
            p.cat && ["Category", p.cat],
            wind && ["Wind", wind.charAt(0).toUpperCase() + wind.slice(1)],
            g("vis") != null && ["Visibility", (g("vis") >= 10 ? "10+" : g("vis")) + " mi"],
            g("wx") && ["Weather", wxText(g("wx"))],
            skyText(g("raw")) && ["Sky", skyText(g("raw"))],
            g("t") != null && ["Temperature", g("t") + "°C (" + F(g("t")) + "°F)"],
            g("td") != null && ["Dew point", g("td") + "°C (" + F(g("td")) + "°F)"],
            g("alt") != null && ["Pressure", g("alt") + " hPa (" + (g("alt") / 33.8639).toFixed(2) + " inHg)"],
            ["Observed", ago(Date.parse(g("obs")))],
            ["METAR", g("raw")],
          ].filter(Boolean);
        } else rows = [["Report", "None recent"]];
        ctx.detail({ lngLat: e.features[0].geometry.coordinates, fly: false, title, sub: [a && a[1], p.id, a && a[8]].filter(Boolean).join(" · "), rows,
          link: { href: "https://aviationweather.gov/data/metar/?id=" + encodeURIComponent(p.id) + "&hours=0&decoded=yes&include_taf=yes", label: "METAR and TAF" } });
      };
      s.un = ["airports-small", "airports", "airports-big"].map((id) => ctx.pointer(id, click));
    },
    off(ctx) {
      clearInterval(ctx.state.refresh); (ctx.state.un || []).forEach((f) => f()); if (ctx.state.bar) ctx.state.bar.remove();
      ["airports-small", "airports", "airports-big", "airports-name"].forEach((i) => { if (ctx.map.getLayer(i)) ctx.map.setLayoutProperty(i, "visibility", "none"); });
    },
  });
})();
