/* United Kingdom and Ireland.
   uk-floods    Environment Agency flood alerts and warnings, England (OGL v3, keyless, CORS open)
   uk-quakes    British Geological Survey, recent UK earthquakes (GeoRSS, CORS open)
   uk-warnings  Met Office weather warnings, by warning region (RSS through the Worker: /api/region/uk-warnings)
   ie-warnings  Met Eireann weather warnings, by county (CC BY 4.0, warnings are shown unaltered)
   Every layer: items in the panel list (R.list), a click or a row = the detail in the panel with the source as its last row, legend above the bar.
   Needs regions.js loaded first. */
(function () {
  "use strict";
  const R = window.EarthdarRegions;
  const D = R.dot;

  /* ---------- England: flood alerts and warnings ---------- */
  const EA = "https://environment.data.gov.uk/flood-monitoring/id/";
  const EA_CREDIT = "Contains Environment Agency data, Open Government Licence v3.0";
  const SEV = { 1: ["#e03131", "Severe flood warning", 12], 2: ["#f76707", "Flood warning", 10], 3: ["#f59f00", "Flood alert", 8] };
  const areaCache = new Map();   // flood area id -> [lon, lat] (the areas never move)
  async function areaPoint(id) {
    if (areaCache.has(id)) return areaCache.get(id);
    const j = await R.json(EA + "floodAreas/" + id);
    const it = j.items || j;
    const p = it && isFinite(it.long) && isFinite(it.lat) ? [it.long, it.lat] : null;
    areaCache.set(id, p); return p;
  }
  async function pool(items, n, fn) {
    const out = new Array(items.length); let i = 0;
    await Promise.all(Array.from({ length: Math.min(n, items.length) }, async () => { while (i < items.length) { const k = i++; try { out[k] = await fn(items[k]); } catch (e) { out[k] = null; } } }));
    return out;
  }
  Earthdar.register({
    id: "uk-floods", cat: "hazards", label: "UK Floods", title: "UK Flood Warnings (England)", kind: "points", help: "England: flood alerts and warnings (Environment Agency)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      R.ensure(map, "uk-floods", [{ id: "uk-floods", type: "circle", paint: Object.assign(D(9), { "circle-radius": ["get", "r"] }) }], null, "Environment Agency flood data (OGL v3)");
      R.show(map, ["uk-floods"], true);
      s.byId = {};
      s.legend = ctx.legend(R.alertLegend());
      async function load() {
        try {
          const d = await R.json(EA + "floods");
          const items = (d.items || []).filter((i) => i.severityLevel >= 1 && i.severityLevel <= 3);
          const pts = await pool(items, 6, (i) => areaPoint(i.floodAreaID));
          if (!ctx.isOn()) return;
          const feats = [], list = []; s.byId = {};
          items.forEach((i, k) => {
            if (!pts[k]) return;
            const v = SEV[i.severityLevel], fa = i.floodArea || {};
            const it = R.item("uk-floods", { id: i.floodAreaID, lngLat: pts[k], time: Date.parse(i.timeSeverityChanged), rank: 4 - i.severityLevel, color: v[0], title: i.description, sub: v[1] + " · " + (R.ago(i.timeSeverityChanged) || R.when(i.timeSeverityChanged)),
              dTitle: v[1], dSub: i.description,
              rows: [["River or sea", fa.riverOrSea], ["County", fa.county], ["Changed", R.when(i.timeSeverityChanged)], ["Message", String(i.message || "").replace(/\s+/g, " ").trim()], ["Source", "Environment Agency"], ["Credit", EA_CREDIT]],
              link: R.link("https://check-for-flooding.service.gov.uk/target-area/" + encodeURIComponent(i.floodAreaID), "Check for Flooding") });
            s.byId[it.id] = it; list.push(it);
            feats.push({ type: "Feature", geometry: { type: "Point", coordinates: pts[k] }, properties: { color: v[0], r: v[2], iid: it.id } });
          });
          R.set(map, "uk-floods", feats);
          R.list(ctx, list, { noun: "flood alerts", empty: "No flood alerts in England" }); ctx.notice("");
        } catch (e) { ctx.notice("UK flood data unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("uk-floods", (e) => R.open(ctx, s.byId[e.features[0].properties.iid]));
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["uk-floods"], false); R.unlist(ctx); },
  });

  /* ---------- UK earthquakes: British Geological Survey ---------- */
  const BGS = "Contains British Geological Survey materials, UKRI";
  Earthdar.register({
    id: "uk-quakes", cat: "hazards", label: "UK Quakes", title: "UK Earthquakes", kind: "points", help: "United Kingdom: recent earthquakes (British Geological Survey)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      R.ensure(map, "uk-quakes", [{ id: "uk-quakes", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "mag"], 0], 0, 4, 2, 8, 4, 16, 6, 30],
        "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "depth"], 0], 0, "#ffd000", 10, "#ff7a00", 30, "#d1001f"],
        "circle-opacity": 0.85, "circle-stroke-color": "#000", "circle-stroke-width": 1 } }], null, "British Geological Survey, UKRI");
      R.show(map, ["uk-quakes"], true);
      s.byId = {};
      s.legend = ctx.legend({ key: "uk-quake-depth", lo: "Depth 0 km", hi: "30 km", grad: "linear-gradient(90deg,#ffd000,#ff7a00 33%,#d1001f)" });
      const color = (d) => (d < 10 ? "#ffd000" : d < 30 ? "#ff7a00" : "#d1001f");
      async function load() {
        try {
          const xml = new DOMParser().parseFromString(await R.text("https://www.earthquakes.bgs.ac.uk/feeds/MhSeismology.xml"), "text/xml");
          if (!ctx.isOn()) return;
          const g = (it, n) => { const x = it.getElementsByTagName(n)[0]; return x ? x.textContent : ""; };
          const feats = [], list = []; s.byId = {};
          [...xml.getElementsByTagName("item")].forEach((it, k) => {
            const d = g(it, "description"), m = d.match(/Magnitude:\s*(-?[\d.]+)/), dep = d.match(/Depth:\s*([\d.]+)/), loc = d.match(/Location:\s*([^;]+)/), t = d.match(/Origin date\/time:\s*([^;]+)/);
            const lat = Number(g(it, "geo:lat")), lon = Number(g(it, "geo:long"));
            if (!isFinite(lat) || !isFinite(lon)) return;
            const mag = m ? Number(m[1]) : null, depth = dep ? Number(dep[1]) : null, when = Date.parse((t ? t[1].trim() : g(it, "pubDate")) + " UTC");
            const place = R.cap((loc ? loc[1].trim() : "").toLowerCase().replace(/,\s*/g, ", ")) || "Unknown place";
            const q = R.item("uk-quakes", { id: k + "-" + (g(it, "link").split("/").pop() || k), lngLat: [lon, lat], time: when, mag: mag || 0, badge: mag === null ? "?" : mag.toFixed(1), color: color(depth || 0), title: place, sub: (R.ago(when) || R.when(when)) + " · " + Math.round(depth || 0) + " km deep",
              dTitle: "M" + (mag === null ? "?" : mag.toFixed(1)), dSub: place,
              rows: [["Time", R.when(when)], ["Depth", depth === null ? "" : Math.round(depth) + " km"], ["Location", lat.toFixed(2) + ", " + lon.toFixed(2)], ["Source", "British Geological Survey"], ["Credit", BGS]],
              link: R.link(g(it, "link").replace(/^http:/, "https:"), "Details") });
            s.byId[q.id] = q; list.push(q);
            feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: { mag, depth, iid: q.id } });
          });
          R.set(map, "uk-quakes", feats);
          R.list(ctx, list, { noun: "quakes", empty: "No recent quakes in the UK", quakes: true }); ctx.notice("");
        } catch (e) { ctx.notice("UK earthquakes unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("uk-quakes", (e) => R.open(ctx, s.byId[e.features[0].properties.iid]));
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["uk-quakes"], false); R.unlist(ctx); },
  });

  /* ---------- UK: Met Office weather warnings (placed at the middle of each warning region) ---------- */
  const UK_REGIONS = {
    "south west england": [-3.7, 50.85], "london & south east england": [-0.4, 51.3], "east of england": [0.6, 52.3], "east midlands": [-0.9, 52.9], "west midlands": [-2.2, 52.5],
    "yorkshire & humber": [-1.2, 53.8], "north east england": [-1.7, 55.0], "north west england": [-2.7, 54.2], "wales": [-3.7, 52.3], "northern ireland": [-6.7, 54.6],
    "central, tayside & fife": [-3.7, 56.4], "strathclyde": [-4.9, 55.8], "dumfries, galloway, lothian & borders": [-3.4, 55.4], "grampian": [-2.9, 57.3],
    "highlands & eilean siar": [-5.0, 57.5], "orkney & shetland": [-2.0, 59.5], "channel islands": [-2.3, 49.3],
  };
  const RANK = { yellow: 1, amber: 2, red: 3 };
  const UKCOL = { yellow: "#f59f00", amber: "#f76707", red: "#e03131" };
  const regionPoint = (name) => { const k = name.toLowerCase(); return UK_REGIONS[k] || UK_REGIONS[Object.keys(UK_REGIONS).find((x) => k.includes(x) || x.includes(k))]; };
  Earthdar.register({
    id: "uk-warnings", cat: "hazards", label: "UK Warnings", title: "UK Weather Warnings", kind: "points", help: "United Kingdom: Met Office weather warnings, one circle per warning region",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      R.ensure(map, "uk-warnings", [{ id: "uk-warnings", type: "circle", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 12, 6, 26], "circle-color": ["get", "color"], "circle-opacity": 0.55, "circle-stroke-color": "#000", "circle-stroke-width": 2 } }], null, "Met Office");
      R.show(map, ["uk-warnings"], true);
      s.byId = {};
      s.legend = ctx.legend(R.alertLegend());
      async function load() {
        try {
          const d = await R.json(R.api("uk-warnings"));
          if (!ctx.isOn()) return;
          const by = {}; s.byId = {};
          d.items.forEach((w) => { const p = regionPoint(w.region); if (!p) return; (by[w.region] = by[w.region] || { p, list: [] }).list.push(w); });
          const feats = [], list = [];
          Object.entries(by).forEach(([region, v]) => {
            v.list.sort((a, b) => RANK[b.level] - RANK[a.level]);
            const ids = v.list.map((w, k) => {
              const others = v.list.filter((x) => x !== w).map((x) => R.cap(x.level) + " " + R.cap(x.type));
              const it = R.item("uk-warnings", { id: region + "-" + k, lngLat: v.p, rank: RANK[w.level] || 1, color: UKCOL[w.level] || UKCOL.yellow, title: R.cap(w.level) + " " + R.cap(w.type), sub: region + (w.valid ? " · " + w.valid : ""),
                dTitle: R.cap(w.level) + " " + R.cap(w.type) + " Warning", dSub: region,
                rows: [["Region", region], ["Level", R.cap(w.level)], ["Type", R.cap(w.type)], ["Valid", w.valid], ["Details", w.desc], ["Also here", others.join(", ")], ["Source", "Met Office"]],
                link: R.link(w.link, "Met Office") });
              s.byId[it.id] = it; list.push(it); return it.id;
            });
            const top = v.list[0].level;
            feats.push({ type: "Feature", geometry: { type: "Point", coordinates: v.p }, properties: { region, color: UKCOL[top] || UKCOL.yellow, iid: ids[0] } });
          });
          R.set(map, "uk-warnings", feats);
          R.list(ctx, list, { noun: "warnings", empty: "No Met Office warnings in force" }); ctx.notice("");
        } catch (e) { ctx.notice("UK warnings unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("uk-warnings", (e) => R.open(ctx, s.byId[e.features[0].properties.iid]));
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["uk-warnings"], false); R.unlist(ctx); },
  });

  /* ---------- Ireland: Met Eireann warnings (county centers; the headline names the counties) ---------- */
  const IE = { carlow: [-6.84, 52.72], cavan: [-7.1, 53.98], clare: [-9.0, 52.85], cork: [-8.7, 51.95], donegal: [-7.9, 54.9], dublin: [-6.27, 53.35], galway: [-8.9, 53.4], kerry: [-9.6, 52.1], kildare: [-6.8, 53.2], kilkenny: [-7.25, 52.6], laois: [-7.35, 53.0], leitrim: [-8.0, 54.1], limerick: [-8.7, 52.5], longford: [-7.7, 53.7], louth: [-6.5, 53.9], mayo: [-9.3, 53.9], meath: [-6.65, 53.6], monaghan: [-6.95, 54.2], offaly: [-7.6, 53.2], roscommon: [-8.2, 53.7], sligo: [-8.5, 54.15], tipperary: [-7.9, 52.65], waterford: [-7.6, 52.2], westmeath: [-7.45, 53.5], wexford: [-6.5, 52.4], wicklow: [-6.4, 52.98],
    ireland: [-7.8, 53.3], connacht: [-8.8, 53.8], munster: [-8.6, 52.3], leinster: [-6.9, 53.1], ulster: [-7.4, 54.5] };
  const IECOL = { yellow: "#f59f00", orange: "#f76707", red: "#e03131" };
  const IE_CREDIT = "Copyright Met Éireann, met.ie, CC BY 4.0";
  const strip = (h) => String(h || "").replace(/<\/(p|li)>/gi, " ").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  Earthdar.register({
    id: "ie-warnings", cat: "hazards", label: "Ireland Warnings", title: "Ireland Weather Warnings", kind: "points", help: "Ireland: weather warnings from Met Eireann, shown at the counties they cover",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      R.ensure(map, "ie-warnings", [{ id: "ie-warnings", type: "circle", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 8, 6, 22], "circle-color": ["get", "color"], "circle-opacity": 0.55, "circle-stroke-color": "#000", "circle-stroke-width": 2 } }], null, IE_CREDIT);
      R.show(map, ["ie-warnings"], true);
      s.byId = {};
      s.legend = ctx.legend(R.alertLegend());
      async function load() {
        try {
          const d = await R.json("https://www.met.ie/Open_Data/json/warning_IRELAND.json");
          if (!ctx.isOn()) return;
          const now = Date.now(), feats = [], list = []; s.byId = {};
          d.filter((w) => !w.expiry || Date.parse(w.expiry) > now).forEach((w, k) => {
            const tail = (w.headline || "").split(/ for /i).pop();
            const names = tail.split(/,| and /i).map((x) => x.trim().toLowerCase().replace(/^(co\.?|county)\s+/, "")).filter((x) => IE[x]);
            const at = names.length ? names : ["ireland"], color = IECOL[w.level] || IECOL.yellow;
            const it = R.item("ie-warnings", { id: k, lngLat: IE[at[0]], time: Date.parse(w.onset), rank: { yellow: 1, orange: 2, red: 3 }[w.level] || 1, color, title: w.headline || R.cap(w.level) + " warning", sub: R.when(w.onset) + " to " + R.when(w.expiry),
              dTitle: R.cap(w.level) + " " + R.cap(w.type) + " Warning", dSub: w.headline || "",
              rows: [["Level", R.cap(w.level)], ["Type", R.cap(w.type)], ["From", R.when(w.onset)], ["Until", R.when(w.expiry)], ["Details", strip(w.description)], ["Source", "Met Éireann"], ["Credit", IE_CREDIT]],
              link: R.link("https://www.met.ie/warnings-today.html", "Met Éireann") });
            s.byId[it.id] = it; list.push(it);
            at.forEach((n) => feats.push({ type: "Feature", geometry: { type: "Point", coordinates: IE[n] }, properties: { color, iid: it.id } }));
          });
          R.set(map, "ie-warnings", feats);
          R.list(ctx, list, { noun: "warnings", empty: "No Met Éireann warnings in force" }); ctx.notice("");
        } catch (e) { ctx.notice("Irish warnings unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("ie-warnings", (e) => R.open(ctx, s.byId[e.features[0].properties.iid]));
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["ie-warnings"], false); R.unlist(ctx); },
  });
})();
