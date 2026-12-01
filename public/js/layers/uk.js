/* United Kingdom and Ireland.
   uk-floods    Environment Agency flood alerts and warnings, England (OGL v3, keyless, CORS open)
   uk-quakes    British Geological Survey, recent UK earthquakes (GeoRSS, CORS open)
   uk-warnings  Met Office weather warnings, by warning region (RSS through the Worker: /api/region/uk-warnings)
   ie-warnings  Met Eireann weather warnings, by county (CC BY 4.0, warnings are shown unaltered)
   Needs regions.js loaded first. */
(function () {
  "use strict";
  const R = window.EarthdarRegions;
  const D = R.dot;

  /* ---------- England: flood alerts and warnings ---------- */
  const EA = "https://environment.data.gov.uk/flood-monitoring/id/";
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
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      R.ensure(map, "uk-floods", [{ id: "uk-floods", type: "circle", paint: Object.assign(D(9), { "circle-radius": ["get", "r"] }) }]);
      R.show(map, ["uk-floods"], true);
      const root = ctx.dock("n"); root.innerHTML = '<div class="readout">England · <b>--</b></div>';
      async function load() {
        try {
          const d = await R.json(EA + "floods");
          const items = (d.items || []).filter((i) => i.severityLevel >= 1 && i.severityLevel <= 3);
          const pts = await pool(items, 6, (i) => areaPoint(i.floodAreaID));
          if (!ctx.isOn()) return;
          const feats = [];
          items.forEach((i, k) => {
            if (!pts[k]) return;
            const v = SEV[i.severityLevel];
            feats.push({ type: "Feature", geometry: { type: "Point", coordinates: pts[k] }, properties: { color: v[0], r: v[2], sev: v[1], name: i.description, river: i.floodArea && i.floodArea.riverOrSea || "", county: i.floodArea && i.floodArea.county || "", msg: String(i.message || "").slice(0, 260), changed: i.timeSeverityChanged } });
          });
          R.set(map, "uk-floods", feats);
          const n = (x) => feats.filter((f) => f.properties.sev === x).length;
          root.innerHTML = '<div class="readout">England · <b>' + n(SEV[1][1]) + "</b>&nbsp;severe · <b>" + n(SEV[2][1]) + "</b>&nbsp;warnings · <b>" + n(SEV[3][1]) + "</b>&nbsp;alerts</div>";
          ctx.notice("");
        } catch (e) { ctx.notice("UK flood data unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("uk-floods", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.sev) + "</b>" + E(p.name) + "<div class='m'>" + E(p.river) + (p.county ? " · " + E(p.county) : "") + "<br>" + E(p.msg) + "<br>changed " + E(R.when(p.changed)) + "<br>This uses Environment Agency flood data (OGL v3)</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["uk-floods"], false); },
  });

  /* ---------- UK earthquakes: British Geological Survey ---------- */
  Earthdar.register({
    id: "uk-quakes", cat: "hazards", label: "UK Quakes", title: "UK Earthquakes", kind: "points", help: "United Kingdom: recent earthquakes (British Geological Survey)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      R.ensure(map, "uk-quakes", [{ id: "uk-quakes", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "mag"], 0], 0, 4, 2, 8, 4, 16, 6, 30],
        "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "depth"], 0], 0, "#ffd000", 10, "#ff7a00", 30, "#d1001f"],
        "circle-opacity": 0.85, "circle-stroke-color": "#000", "circle-stroke-width": 1 } }]);
      R.show(map, ["uk-quakes"], true);
      const root = ctx.dock("n"); root.innerHTML = '<div class="readout">UK · <b>--</b></div>';
      async function load() {
        try {
          const xml = new DOMParser().parseFromString(await R.text("https://www.earthquakes.bgs.ac.uk/feeds/MhSeismology.xml"), "text/xml");
          if (!ctx.isOn()) return;
          const g = (it, n) => { const x = it.getElementsByTagName(n)[0]; return x ? x.textContent : ""; };
          const feats = [...xml.getElementsByTagName("item")].map((it) => {
            const d = g(it, "description"), m = d.match(/Magnitude:\s*(-?[\d.]+)/), dep = d.match(/Depth:\s*([\d.]+)/), loc = d.match(/Location:\s*([^;]+)/), t = d.match(/Origin date\/time:\s*([^;]+)/);
            const lat = Number(g(it, "geo:lat")), lon = Number(g(it, "geo:long"));
            return isFinite(lat) && isFinite(lon) ? { type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: { mag: m ? Number(m[1]) : null, depth: dep ? Number(dep[1]) : null, place: loc ? loc[1].trim() : "", time: t ? t[1].trim() + " UTC" : g(it, "pubDate"), url: g(it, "link").replace(/^http:/, "https:") } } : null;
          }).filter(Boolean);
          R.set(map, "uk-quakes", feats);
          root.innerHTML = '<div class="readout">UK · <b>' + feats.length + "</b>&nbsp;recent quakes</div>"; ctx.notice("");
        } catch (e) { ctx.notice("UK earthquakes unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("uk-quakes", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.features[0].geometry.coordinates, "<b>M" + (p.mag === null ? "?" : Number(p.mag).toFixed(1)) + "</b>" + E(p.place) + "<div class='m'>" + E(p.time) + "<br>depth " + E(p.depth) + " km<br>Contains British Geological Survey materials, UKRI</div>" + R.link(E, p.url, "details"));
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["uk-quakes"], false); },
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
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      R.ensure(map, "uk-warnings", [{ id: "uk-warnings", type: "circle", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 12, 6, 26], "circle-color": ["get", "color"], "circle-opacity": 0.55, "circle-stroke-color": "#000", "circle-stroke-width": 2 } }]);
      R.show(map, ["uk-warnings"], true);
      const root = ctx.dock("n"); root.innerHTML = '<div class="readout">UK · <b>--</b></div>';
      async function load() {
        try {
          const d = await R.json(R.api("uk-warnings"));
          if (!ctx.isOn()) return;
          const by = {};
          d.items.forEach((w) => { const p = regionPoint(w.region); if (!p) return; (by[w.region] = by[w.region] || { p, list: [] }).list.push(w); });
          const feats = Object.entries(by).map(([region, v]) => {
            const top = v.list.reduce((a, w) => (RANK[w.level] > RANK[a] ? w.level : a), "yellow");
            return { type: "Feature", geometry: { type: "Point", coordinates: v.p }, properties: { region, color: UKCOL[top], top, html: v.list.map((w) => "<b>" + E(w.level.toUpperCase()) + " " + E(w.type) + "</b>" + E(w.valid ? "valid from " + w.valid : "")).join("<br>"), link: v.list[0].link } };
          });
          R.set(map, "uk-warnings", feats);
          root.innerHTML = '<div class="readout">UK · <b>' + d.items.length + "</b>&nbsp;warnings in <b>" + feats.length + "</b>&nbsp;regions</div>"; ctx.notice("");
        } catch (e) { ctx.notice("UK warnings unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("uk-warnings", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.region) + "</b><div class='m'>" + p.html + "<br>Source: Met Office</div>" + R.link(E, p.link, "Met Office details"));
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["uk-warnings"], false); },
  });

  /* ---------- Ireland: Met Eireann warnings (county centers; the headline names the counties) ---------- */
  const IE = { carlow: [-6.84, 52.72], cavan: [-7.1, 53.98], clare: [-9.0, 52.85], cork: [-8.7, 51.95], donegal: [-7.9, 54.9], dublin: [-6.27, 53.35], galway: [-8.9, 53.4], kerry: [-9.6, 52.1], kildare: [-6.8, 53.2], kilkenny: [-7.25, 52.6], laois: [-7.35, 53.0], leitrim: [-8.0, 54.1], limerick: [-8.7, 52.5], longford: [-7.7, 53.7], louth: [-6.5, 53.9], mayo: [-9.3, 53.9], meath: [-6.65, 53.6], monaghan: [-6.95, 54.2], offaly: [-7.6, 53.2], roscommon: [-8.2, 53.7], sligo: [-8.5, 54.15], tipperary: [-7.9, 52.65], waterford: [-7.6, 52.2], westmeath: [-7.45, 53.5], wexford: [-6.5, 52.4], wicklow: [-6.4, 52.98],
    ireland: [-7.8, 53.3], connacht: [-8.8, 53.8], munster: [-8.6, 52.3], leinster: [-6.9, 53.1], ulster: [-7.4, 54.5] };
  const IECOL = { yellow: "#f59f00", orange: "#f76707", red: "#e03131" };
  const strip = (h) => String(h || "").replace(/<\/(p|li)>/gi, " ").replace(/<[^>]*>/g, "").replace(/\s+/g, " ").trim();
  Earthdar.register({
    id: "ie-warnings", cat: "hazards", label: "Ireland Warnings", title: "Ireland Weather Warnings", kind: "points", help: "Ireland: weather warnings from Met Eireann, shown at the counties they cover",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      R.ensure(map, "ie-warnings", [{ id: "ie-warnings", type: "circle", paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 8, 6, 22], "circle-color": ["get", "color"], "circle-opacity": 0.55, "circle-stroke-color": "#000", "circle-stroke-width": 2 } }]);
      R.show(map, ["ie-warnings"], true);
      const root = ctx.dock("n"); root.innerHTML = '<div class="readout">Ireland · <b>--</b></div>';
      async function load() {
        try {
          const d = await R.json("https://www.met.ie/Open_Data/json/warning_IRELAND.json");
          if (!ctx.isOn()) return;
          const now = Date.now(), feats = [];
          d.filter((w) => !w.expiry || Date.parse(w.expiry) > now).forEach((w) => {
            const tail = (w.headline || "").split(/ for /i).pop();
            const names = tail.split(/,| and /i).map((x) => x.trim().toLowerCase().replace(/^(co\.?|county)\s+/, "")).filter((x) => IE[x]);
            (names.length ? names : ["ireland"]).forEach((n) => feats.push({ type: "Feature", geometry: { type: "Point", coordinates: IE[n] }, properties: { color: IECOL[w.level] || "#f59f00", level: w.level, kind: w.type, headline: w.headline, text: strip(w.description).slice(0, 240), onset: w.onset, expiry: w.expiry } }));
          });
          R.set(map, "ie-warnings", feats);
          root.innerHTML = '<div class="readout">Ireland · <b>' + d.length + "</b>&nbsp;" + (d.length === 1 ? "warning" : "warnings") + "</div>"; ctx.notice("");
        } catch (e) { ctx.notice("Irish warnings unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("ie-warnings", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.headline) + "</b><div class='m'>" + E(p.text) + "<br>" + E(R.when(p.onset)) + " to " + E(R.when(p.expiry)) + "<br>Copyright Met Eireann, met.ie, CC BY 4.0</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["ie-warnings"], false); },
  });
})();
