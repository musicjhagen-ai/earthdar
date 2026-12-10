/* US and Canada weather and disaster maps from two public services (builder W7c, 2026-12-10).
   NOAA ArcGIS map services (mapservices.weather.noaa.gov): keyless, send CORS headers, NOAA / NWS public domain ("may be used without charge for any lawful purpose", weather.gov/disclaimer).
     us-precip-totals    rain and melted snow that fell in the last 1 h to 30 days: MRMS radar estimate (obs/mrms_qpe) and the River Forecast Centers' gauge-corrected totals (obs/rfc_qpe)
     us-snow-depth       NOHRSC snow analysis: snow depth and the water in the snow (snow/NOHRSC_Snow_Analysis)
     us-winter-severity  WPC Winter Storm Severity Index, days 1-3 (outlooks/wpc_wssi)
     us-flash-flood      flash flood guidance: the rain in 1 to 24 h that would flood small streams (precip/rfc_gridded_ffg)
     us-outlooks         CPC 6-10 and 8-14 day temperature / precipitation outlooks, the CPC drought outlook, SPC mesoscale discussions
     us-nhc              National Hurricane Center: forecast cone and track, wind field, arrival time, storm surge, 7-day outlook (tropical/NHC_tropical_weather) + active storms (/api/nhc-storms)
   ECCC GeoMet WMS (geo.weather.gc.ca/geomet; open data, ECCC licence allows commercial use). Layer names are from the GeoMet layer list / each layer's own GetCapabilities
   (https://eccc-msc.github.io/open-data/msc-geomet/readme_en/ and ".../geomet?service=WMS&request=GetCapabilities&layer=<name>"; the full GetCapabilities times out):
     canada-lightning    Lightning_2.5km_Density, 10-minute frames of the last 3 hours
     ca-hrdps            HRDPS.CONTINENTAL_TT (temperature), _PR (precipitation), _UU (wind at 10 m): 2.5 km model, hourly, about 48 hours
     ca-aq-forecast      RAQDPS.SFC_PM2.5: PM2.5 air quality forecast, 10 km, hourly, about 72 hours
   FAA: us-airport-delays   nasstatus.faa.gov through /api/faa-delays (src/noaa-services.js), airports from /data/static/airports.json.
   Pure helpers are at the end and exported for tools/noaa-services.test.mjs. */
(function () {
  "use strict";
  const NOAA = "https://mapservices.weather.noaa.gov/", GEOMET = "https://geo.weather.gc.ca/geomet";
  const US_BOUNDS = [-130, 22, -62, 52], MM = 25.4, CM = 2.54;

  /* ============================== pure helpers ============================== */
  const sig = (v) => (v >= 100 ? Math.round(v) : v >= 10 ? Math.round(v * 10) / 10 : Math.round(v * 100) / 100);
  /** a color list as a stepped CSS gradient (every color gets the same width) */
  function stepGrad(colors) {
    const n = colors.length;
    return "linear-gradient(90deg," + colors.map((c, i) => c + " " + (i / n * 100).toFixed(1) + "%," + c + " " + ((i + 1) / n * 100).toFixed(1) + "%").join(",") + ")";
  }
  const smoothGrad = (colors) => "linear-gradient(90deg," + colors.join(",") + ")";
  /** a tile template for a MapServer: its export call with the sublayers to show */
  function mapExport(svc, ids) {
    return NOAA + svc + "/export?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&format=png32&transparent=true&f=image" + (ids && ids.length ? "&layers=show:" + ids.join(",") : "");
  }
  /** a tile template for an ImageServer mosaic: the rows whose name matches `where` */
  function imageExport(svc, where) {
    return NOAA + svc + "/exportImage?bbox={bbox-epsg-3857}&bboxSR=3857&imageSR=3857&size=512,512&format=png32&transparent=true&f=image&mosaicRule=" + encodeURIComponent(JSON.stringify({ mosaicMethod: "esriMosaicAttribute", where }));
  }
  const mercator = (lng, lat) => [lng * 20037508.34 / 180, Math.log(Math.tan((90 + lat) * Math.PI / 360)) / (Math.PI / 180) * 20037508.34 / 180];

  // ---- precipitation totals
  const MRMS_PERIODS = [[1, "1 h"], [3, "3 h"], [6, "6 h"], [12, "12 h"], [24, "24 h"], [48, "48 h"], [72, "72 h"]];
  // RFC "Image" sublayer of each "Last ... Observed (inches)" group of obs/rfc_qpe (the layer list of the service)
  const RFC_PERIODS = [["24", "24 h", 28], ["48", "48 h", 36], ["72", "72 h", 40], ["7d", "7 days", 56], ["14d", "14 days", 64], ["30d", "30 days", 68]];
  const MRMS_COLORS = ["#00ecec", "#00c8f0", "#00a0ff", "#003cff", "#00ff00", "#00dc00", "#00be00", "#008d00", "#ffff00", "#f0d200", "#e7b400", "#c87800", "#ffa0a0", "#ff3c3c", "#e60000", "#b40000", "#fa00ff", "#d900d9", "#a400a4", "#780078", "#ffffff", "#c0c0ff", "#c0ffff", "#ffffc0"];
  const RFC_COLORS = ["#14c8fa", "#3d85c6", "#001432", "#00fa14", "#00a00f", "#00640a", "#fafa00", "#ffd966", "#fa9600", "#fa0000", "#af0000", "#7d0000", "#fa00fa", "#7d4be1", "#dcdcdc"];
  const precipSource = (sel) => (sel.source === "gauge" ? "gauge" : "radar");
  const precipPeriods = (source) => (source === "gauge" ? RFC_PERIODS.map((p) => [p[0], p[1]]) : MRMS_PERIODS.map((p) => [String(p[0]), p[1]]));
  function precipFix(sel) {
    sel.source = precipSource(sel);
    if (!precipPeriods(sel.source).some((p) => p[0] === sel.period)) sel.period = "24";
    return sel;
  }
  function precipSpec(sel) {
    precipFix(sel);
    if (sel.source === "gauge") {
      const p = RFC_PERIODS.find((x) => x[0] === sel.period);
      return { tiles: mapExport("raster/rest/services/obs/rfc_qpe/MapServer", [p[2]]), bounds: [-125, 24, -66, 50], colors: RFC_COLORS, lo: 0.01, hi: 10, hiPlus: true, kind: "rain", name: "Rain and melted snow, past " + p[1],
        probe: { type: "map", svc: "raster/rest/services/obs/rfc_qpe/MapServer", layer: p[2] }, note: "Gauge-corrected totals, River Forecast Centers" };
    }
    const h = sel.period + "H";
    return { tiles: imageExport("raster/rest/services/obs/mrms_qpe/ImageServer", "name LIKE '%_QPE_" + h.padStart(3, "0") + "'"), bounds: [-180, 15, -60, 72], colors: MRMS_COLORS, lo: 0.01, hi: 8, hiPlus: true, kind: "rain",
      name: "Rain and melted snow, past " + MRMS_PERIODS.find((p) => String(p[0]) === sel.period)[1],
      probe: { type: "image", svc: "raster/rest/services/obs/mrms_qpe/ImageServer", where: "name LIKE '%_QPE_" + h.padStart(3, "0") + "'" }, note: "Radar estimate, MRMS, 1 km" };
  }

  // ---- snow
  const SNOW_DEPTH_COLORS = ["#abc1bf", "#66c1c4", "#63a9cb", "#5079c8", "#3c3fc2", "#5720c3", "#7d01bb", "#b404b1", "#a91377"];
  const SWE_COLORS = ["#80a5c0", "#5f7eb5", "#4448ab", "#462ca7", "#501490", "#8722a4", "#9b3394", "#bd589a"];
  function snowSpec(sel) {
    const swe = sel.product === "swe";
    return { tiles: mapExport("raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer", [swe ? 7 : 3]), bounds: [-126, 24, -66, 50], colors: swe ? SWE_COLORS : SNOW_DEPTH_COLORS, lo: swe ? 0.04 : 0.39, hi: swe ? 10 : 98, hiPlus: true, kind: "snow",
      name: swe ? "Water in the snow" : "Snow depth", probe: { type: "map", svc: "raster/rest/services/snow/NOHRSC_Snow_Analysis/MapServer", layer: swe ? 7 : 3 }, note: "NOHRSC snow analysis, updated every 6 hours" };
  }

  // ---- winter storm severity: sublayer ids of outlooks/wpc_wssi
  const WSSI_BASE = { overall: 1, snow: 6, ice: 16, load: 11, blowing: 24 };   // the "Day 1" layer of each product; Day 2, Day 3, Days 1-3 follow at +1, +2, +3
  const WSSI_DAYS = ["1", "2", "3", "all"];
  const WSSI_COLORS = ["#d2dfe7", "#faf5a3", "#f7962f", "#e61f26", "#7853a1"];
  const wssiLayer = (product, day) => (WSSI_BASE[product] || WSSI_BASE.overall) + Math.max(0, WSSI_DAYS.indexOf(day));
  function winterSpec(sel) {
    const id = wssiLayer(sel.product, sel.day);
    return { tiles: mapExport("vector/rest/services/outlooks/wpc_wssi/MapServer", [id]), bounds: US_BOUNDS, colors: WSSI_COLORS, lo: "Minor", hi: "Extreme", kind: "text", name: "Winter storm severity",
      probe: { type: "query", svc: "vector/rest/services/outlooks/wpc_wssi/MapServer", layer: id }, note: "WPC Winter Storm Severity Index" };
  }

  // ---- flash flood guidance: Image sublayer of each hour group
  const FFG_HOURS = [["1", "1 h", 3], ["3", "3 h", 7], ["6", "6 h", 11], ["12", "12 h", 15], ["24", "24 h", 19]];
  const FFG_COLORS = ["#ff0000", "#ffd700", "#ffff00", "#7fff00", "#008b00", "#1e90ff", "#00eeee", "#0000ff", "#902cee", "#8b008b"];
  function floodSpec(sel) {
    const p = FFG_HOURS.find((x) => x[0] === sel.period) || FFG_HOURS[2];
    return { tiles: mapExport("raster/rest/services/precip/rfc_gridded_ffg/MapServer", [p[2]]), bounds: [-125, 24, -66, 50], colors: FFG_COLORS, lo: 0.25, hi: 5, hiPlus: true, kind: "rain", name: "Flash flood guidance, " + p[1],
      probe: { type: "map", svc: "raster/rest/services/precip/rfc_gridded_ffg/MapServer", layer: p[2] }, note: "River Forecast Centers, 1 h to 24 h" };
  }

  // ---- outlooks
  const CPC_TEMP = ["#221852", "#2e216f", "#005da1", "#389fdc", "#77b5e2", "#a0c0df", "#bfcbe4", "#a0a0a0", "#e7b168", "#e38b4b", "#da5731", "#c93b1a", "#b32e05", "#912600", "#702100"];
  const CPC_PRECIP = ["#4f2f2f", "#804000", "#934639", "#9b5031", "#bb6d33", "#d8a74f", "#f0d493", "#a0a0a0", "#b3d9ab", "#95ce7f", "#48b430", "#009620", "#007814", "#28600a", "#285300"];
  const DROUGHT_COLORS = ["#b2ad69", "#ded4bc", "#9b634a", "#ffde63"];
  function outlookSpec(sel) {
    const w = sel.window === "8-14" ? "8_14" : "6_10";
    if (sel.product === "precip" || sel.product === "temp") {
      const svc = "vector/rest/services/outlooks/cpc_" + w + "_day_outlk/MapServer", id = sel.product === "temp" ? 0 : 1;
      return { tiles: mapExport(svc, [id]), bounds: [-180, 15, -60, 72], colors: sel.product === "temp" ? CPC_TEMP : CPC_PRECIP, lo: "Below", hi: "Above", kind: "text",
        name: (sel.window === "8-14" ? "8-14" : "6-10") + " day " + (sel.product === "temp" ? "temperature" : "precipitation") + " outlook", probe: { type: "query", svc, layer: id }, note: "Climate Prediction Center, chance of above or below normal" };
    }
    if (sel.product === "drought") {
      const seasonal = sel.dwindow === "seasonal", id = seasonal ? 4 : 1, svc = "vector/rest/services/outlooks/cpc_drought_outlk/MapServer";
      return { tiles: mapExport(svc, [id]), bounds: [-180, 15, -60, 72], colors: DROUGHT_COLORS, lo: "Ends", hi: "Starts", kind: "text", name: (seasonal ? "Seasonal" : "Monthly") + " drought outlook", probe: { type: "query", svc, layer: id }, note: "Climate Prediction Center" };
    }
    return { mcd: true, colors: ["#a900e5"], name: "Mesoscale discussions", note: "Storm Prediction Center" };
  }

  // ---- hurricanes: 15 storm slots (AT1-5, EP1-5, CP1-5), 26 sublayers each starting at 4; the offsets are in the layer list of the service
  function nhcLayerIds(product) {
    if (product === "outlook") return [1, 2, 3, 398];
    const out = [];
    for (let k = 0; k < 15; k++) {
      const g = 4 + 26 * k;
      if (product === "cone") out.push(g + 2, g + 3, g + 4, g + 5, g + 7, g + 8);    // points, track, cone, watches and warnings, past points, past track
      else if (product === "wind") out.push(g + 12, g + 13);                        // forecast wind radii, advisory wind field
      else if (product === "arrival") out.push(g + 15, g + 16);                     // earliest reasonable, most likely arrival of tropical-storm winds
      else if (product === "surge") out.push(g + 21);                               // inundation image
    }
    return out;
  }

  // ---- identify results -> rows
  function pixelValue(json) {
    if (!json) return null;
    const r = json.results && json.results[0], raw = r ? (r.attributes["Service Pixel Value"] != null ? r.attributes["Service Pixel Value"] : r.attributes["Classify.Pixel Value"]) : json.value;
    const v = parseFloat(raw);
    return Number.isFinite(v) ? v : null;
  }
  const ATTR_LABELS = { impact: "Impact", cat: "Outlook", prob: "Chance", outlook: "Outlook", target: "For", name: "Discussion", valid_time: "Valid", issue_time: "Issued", start_date: "From", end_date: "To", product: "Product" };
  const dateOfAttr = (v) => (typeof v === "number" ? new Date(v).toLocaleDateString([], { month: "short", day: "numeric" }) : String(v));
  /** a query result's attributes -> [[label, text]] (the fields that mean something to a visitor) */
  function attrRows(a) {
    if (!a) return [];
    const rows = [];
    if (a.impact) rows.push(["Impact", String(a.impact).replace(/_/g, " ")]);
    if (a.cat) rows.push(["Outlook", a.cat + (a.prob != null ? ", " + a.prob + "%" : "")]);
    if (a.outlook) rows.push(["Outlook", String(a.outlook).replace(/_/g, " ")]);
    for (const k of ["target", "valid_time", "issue_time", "start_date", "end_date"]) if (a[k] != null && a[k] !== "") rows.push([ATTR_LABELS[k], dateOfAttr(a[k])]);
    return rows;
  }
  const valueText = (v, kind) => (kind === "snow" ? sig(v) + " in (" + sig(v * CM) + " cm)" : sig(v) + " in (" + sig(v * MM) + " mm)");
  const legendNum = (v, kind, metric) => String(metric ? sig(v * (kind === "snow" ? CM : MM)) : sig(v));

  // ---- FAA
  const FAA_KINDS = { "ground-stop": { rank: 0, color: "#d7191c", label: "Ground stop", short: "GS" }, "ground-delay": { rank: 1, color: "#f46d43", label: "Ground delay program", short: "GD" },
    delay: { rank: 2, color: "#fdb913", label: "Delay", short: "D" }, closure: { rank: 3, color: "#6b6b6b", label: "Closure", short: "C" }, other: { rank: 4, color: "#9a9a9a", label: "Notice", short: "N" } };
  /** "WX:Wind" -> "Weather: wind" */
  function reasonText(r) {
    if (!r) return "";
    const first = r.split(":"), map = { WX: "Weather", VOL: "Volume", RWY: "Runway", EQ: "Equipment", "TM Initiatives": "Traffic management", OTHER: "Other", RUNWAY: "Runway" };
    const head = map[first[0]] || first[0];
    const rest = first.slice(1).map((x) => ({ MIT: "miles in trail", VOL: "volume", WX: "weather" }[x] || x));
    let t = rest.length ? head + ": " + rest.join(", ") : head;
    t = t.charAt(0).toUpperCase() + t.slice(1);
    return t.length > 80 ? t.slice(0, 77) + "..." : t;
  }
  /** "Thu Dec 10 17:20:19 2026 GMT" -> epoch ms (null when it does not read) */
  function parseFaaTime(s) {
    const m = /(\w{3}) (\d{1,2}) (\d{2}:\d{2}:\d{2}) (\d{4})/.exec(String(s || ""));
    if (!m) return null;
    const t = Date.parse(m[2] + " " + m[1] + " " + m[4] + " " + m[3] + " GMT");
    return Number.isFinite(t) ? t : null;
  }
  /** the FAA items joined to airport coordinates, one entry per airport with all its items: [{ arpt, iata, name, lng, lat, kinds, items, worst }] */
  function airportsWithDelays(status, rows) {
    const by = new Map();
    for (const r of rows) { if (r[1]) by.set(r[1], r); by.set(r[0], r); }
    const out = new Map();
    for (const it of status.items || []) {
      const r = by.get(it.arpt) || by.get("K" + it.arpt);
      if (!r) continue;
      let e = out.get(r[0]);
      if (!e) out.set(r[0], (e = { arpt: it.arpt, iata: r[1] || it.arpt, name: r[2], city: r[8] || "", lng: r[4], lat: r[3], kinds: [], items: [], worst: "other" }));
      e.items.push(it);
      if (!e.kinds.includes(it.kind)) e.kinds.push(it.kind);
      if ((FAA_KINDS[it.kind] || FAA_KINDS.other).rank < (FAA_KINDS[e.worst] || FAA_KINDS.other).rank || e.items.length === 1) e.worst = it.kind;
    }
    return [...out.values()];
  }
  function faaSummary(it) {
    const k = FAA_KINDS[it.kind] || FAA_KINDS.other, bits = [k.label];
    if (it.kind === "ground-delay" && it.avg) bits.push("average " + it.avg + " min");
    if (it.kind === "delay") { bits[0] = (it.dir ? it.dir : "") + (it.dir ? " delay" : "Delay"); if (it.min != null || it.max != null) bits.push((it.min != null ? it.min : "") + (it.max != null ? "-" + it.max : "") + " min"); if (it.trend) bits.push(it.trend.toLowerCase()); }
    if (it.kind === "closure" && it.reopen) bits.push("reopens " + it.reopen.replace(/\.$/, ""));
    if (it.kind === "ground-stop" && it.end) bits.push("until " + it.end);
    return bits.join(" · ");
  }

  // ---- GeoMet frames
  /** the time steps of a GeoMet layer { start, end, stepMin, def } -> [{ iso, t (s) }], at most `max` of them; for `latest` (an observation) the last `hours` before the end, else the whole forecast range */
  function geometFrames(info, opts) {
    const o = opts || {}, step = Math.max(1, info.stepMin) * 60000, a = Date.parse(info.start), b = Date.parse(o.latest ? (info.def || info.end) : info.end);
    if (!Number.isFinite(a) || !Number.isFinite(b) || b < a) return [];
    const from = o.latest && o.hours ? Math.max(a, b - o.hours * 3600000) : a, out = [];
    for (let t = from; t <= b && out.length < (o.max || 120); t += step) out.push({ iso: new Date(t).toISOString().replace(".000Z", "Z"), t: t / 1000 });
    return out;
  }
  /** index of the frame that is "now" (the last one not after `nowMs`); the last frame for observations */
  function nowIndex(frames, nowMs, latest) {
    if (latest || !frames.length) return Math.max(0, frames.length - 1);
    let k = 0;
    frames.forEach((f, i) => { if (f.t * 1000 <= nowMs) k = i; });
    return k;
  }
  function geometTiles(layer, style, iso) {
    return GEOMET + "?service=WMS&version=1.3.0&request=GetMap&layers=" + layer + "&styles=" + (style || "") + "&crs=EPSG:3857&bbox={bbox-epsg-3857}&width=512&height=512&format=image/png&transparent=true" + (iso ? "&time=" + encodeURIComponent(iso) : "");
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { sig, stepGrad, mapExport, imageExport, mercator, precipSpec, precipFix, precipPeriods, snowSpec, wssiLayer, winterSpec, floodSpec, outlookSpec, nhcLayerIds, pixelValue, attrRows, valueText, legendNum,
      reasonText, parseFaaTime, airportsWithDelays, faaSummary, geometFrames, nowIndex, geometTiles, FAA_KINDS };
  }
  const E = typeof window !== "undefined" ? window.Earthdar : null;
  if (!E) return;

  /* ============================== shared runtime ============================== */
  const get = async (url) => { const r = await fetch(url); if (!r.ok) throw new Error(r.status); return r.json(); };
  const timeText = (ms) => new Date(ms).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });

  /** a value read from a map service where the visitor clicked: [[label, text]] or null */
  async function probe(p, lngLat, kind) {
    const [x, y] = mercator(lngLat.lng, lngLat.lat), d = 1500;
    if (p.type === "map") {
      const j = await get(NOAA + p.svc + "/identify?geometry=" + x + "," + y + "&geometryType=esriGeometryPoint&sr=3857&layers=top:" + p.layer + "&tolerance=2&mapExtent=" + [x - d, y - d, x + d, y + d].join(",") + "&imageDisplay=100,100,96&returnGeometry=false&f=json");
      const v = pixelValue(j);
      return v == null ? null : [[kind === "snow" ? "Amount" : "Total", v < 0.005 ? "None" : valueText(v, kind)]];
    }
    if (p.type === "image") {
      const j = await get(NOAA + p.svc + "/identify?geometry=" + x + "," + y + "&geometryType=esriGeometryPoint&sr=3857&returnGeometry=false&returnCatalogItems=false&mosaicRule=" + encodeURIComponent(JSON.stringify({ mosaicMethod: "esriMosaicAttribute", where: p.where })) + "&f=json");
      const v = pixelValue(j);
      return v == null ? null : [["Total", v < 0.005 ? "None" : valueText(v, kind)]];
    }
    const j = await get(NOAA + p.svc + "/" + p.layer + "/query?geometry=" + lngLat.lng + "," + lngLat.lat + "&geometryType=esriGeometryPoint&inSR=4326&spatialRel=esriSpatialRelIntersects&outFields=*&returnGeometry=false&f=json");
    const f = j.features && j.features[0];
    return f ? attrRows(f.attributes) : null;
  }

  /** a layer made of one NOAA raster picture with filter groups (a selection `sel` decides the picture)
   *  def: { id, cat, label, title, help, defaults, groups(sel) -> [{ key, label, options: [[value, text, { title }]] }], fix(sel), spec(sel) -> spec, unit: "rain"|"snow"|null, attribution } */
  function noaaRaster(def) {
    const SRC = def.id + "-img", LYR = def.id + "-img";
    return {
      id: def.id, cat: def.cat, label: def.label, title: def.title, kind: def.kind || "field", help: def.help,
      on(ctx) {
        const s = ctx.state, map = ctx.map; s.dead = false;
        let sel = Object.assign({}, def.defaults);
        try { Object.assign(sel, JSON.parse(ctx.store.get(def.id + ".sel", "{}"))); } catch (e) { /* defaults */ }
        if (def.fix) def.fix(sel);
        const metric = () => ctx.store.get("noaa.metric", "0") === "1";
        let spec = null;
        function clear() { if (map.getLayer(LYR)) map.removeLayer(LYR); if (map.getSource(SRC)) map.removeSource(SRC); }
        function draw() {
          clear();
          spec = def.spec(sel);
          if (spec.mcd) { if (s.leg) { s.leg.remove(); s.leg = null; } } else {
            map.addSource(SRC, { type: "raster", tiles: [spec.tiles], tileSize: 512, maxzoom: 12, bounds: spec.bounds, attribution: def.attribution });
            map.addLayer({ id: LYR, type: "raster", source: SRC, paint: { "raster-opacity": 0.85, "raster-fade-duration": 0, "raster-resampling": "linear" } }, ctx.firstSymbol());
            legend();
          }
          if (s.f) s.f.readout("<b>" + ctx.esc(spec.name) + "</b>", spec.note);
          if (def.onDraw) def.onDraw(ctx, sel, spec, s);
        }
        function legend() {
          if (s.leg) s.leg.remove();
          const numeric = typeof spec.lo === "number", k = spec.kind;
          const u = !numeric ? "" : k === "snow" ? (metric() ? "cm" : "in") : (metric() ? "mm" : "in");
          s.leg = ctx.legend({ key: def.id + ":" + spec.name, lo: numeric ? legendNum(spec.lo, k, metric()) : spec.lo, hi: numeric ? legendNum(spec.hi, k, metric()) + (spec.hiPlus ? "+" : "") : spec.hi, grad: (def.smooth ? smoothGrad : stepGrad)(spec.colors), unit: u,
            onUnit: numeric ? () => { ctx.store.set("noaa.metric", metric() ? "0" : "1"); legend(); } : undefined });
        }
        function bar() {
          if (s.f) s.f.remove();
          s.f = ctx.filters(def.groups(sel).map((g) => ({ key: g.key, label: g.label, value: sel[g.key], options: g.options, onChange: (v) => {
            sel[g.key] = v; if (def.fix) def.fix(sel); ctx.store.set(def.id + ".sel", JSON.stringify(sel)); bar(); draw();
          } })), { readout: true });
        }
        const onClick = async (e) => {
          if (!spec || !spec.probe || map.queryRenderedFeatures(e.point).some((x) => x.source !== "openmaptiles" && x.source !== SRC && !/^(gfs-|noaa-)/.test(x.source))) return;
          try {
            const rows = await probe(spec.probe, e.lngLat, spec.kind);
            if (s.dead || !rows || !rows.length) return;
            ctx.popup(e.lngLat, "<b>" + ctx.esc(spec.name) + "</b><br>" + rows.map((r) => ctx.esc(r[0]) + ": " + ctx.esc(r[1])).join("<br>"));
          } catch (err) { /* no value at this point */ }
        };
        map.on("click", onClick);
        s.free = () => map.off("click", onClick);
        bar(); draw();
      },
      off(ctx) {
        const s = ctx.state; s.dead = true;
        if (s.free) s.free();
        if (def.onOff) def.onOff(ctx, s);
        if (s.leg) s.leg.remove(); if (s.f) s.f.remove();
        if (ctx.map.getLayer(SRC)) ctx.map.removeLayer(SRC); if (ctx.map.getSource(SRC)) ctx.map.removeSource(SRC);
      },
    };
  }
  const opt = (list) => list.map((p) => [p[0], p[1], p[2] ? { title: p[2] } : undefined].filter(Boolean));

  /* ============================== NOAA raster layers ============================== */
  E.register(noaaRaster({
    id: "us-precip-totals", cat: "weather", label: "Rain Totals", title: "US Rain and Snow Totals", help: "How much rain and melted snow fell in the last hour to 30 days (NOAA radar and gauges)",
    attribution: "Precipitation: NOAA / NWS", defaults: { source: "radar", period: "24" }, fix: precipFix, spec: precipSpec,
    groups: (sel) => [
      { key: "source", label: "Source", options: opt([["radar", "Radar", "Radar estimate (MRMS), 1 km, updated every hour"], ["gauge", "Gauges", "Radar corrected with rain gauges by the River Forecast Centers"]]) },
      { key: "period", label: "Period", options: precipPeriods(sel.source).map((p) => [p[0], p[1]]) },
    ],
  }));
  E.register(noaaRaster({
    id: "us-snow-depth", cat: "weather", label: "Snow Depth", title: "US Snow Depth Map", help: "Measured snow on the ground across the lower 48 (NOAA snow analysis)",
    attribution: "Snow: NOAA / NOHRSC", defaults: { product: "depth" }, spec: snowSpec,
    groups: () => [{ key: "product", label: "Measure", options: opt([["depth", "Depth", "How deep the snow is"], ["swe", "Water in snow", "The water the snow would make if melted"]]) }],
  }));
  E.register(noaaRaster({
    id: "us-winter-severity", cat: "weather", label: "Winter Severity", title: "US Winter Storm Severity", help: "How much a winter storm will disrupt travel and daily life, days 1 to 3 (NOAA WPC)",
    attribution: "Winter storm severity: NOAA / WPC", defaults: { product: "overall", day: "1" }, spec: winterSpec, kind: "overlay",
    groups: () => [
      { key: "product", label: "Hazard", options: opt([["overall", "Overall"], ["snow", "Snow"], ["ice", "Ice"], ["load", "Snow load"], ["blowing", "Blowing snow"]]) },
      { key: "day", label: "Day", options: opt([["1", "Day 1"], ["2", "Day 2"], ["3", "Day 3"], ["all", "Days 1-3"]]) },
    ],
  }));
  E.register(noaaRaster({
    id: "us-flash-flood", cat: "weather", label: "Flash Flood Risk", title: "US Flash Flood Guidance", help: "The rain that would start flash flooding in small streams (NOAA River Forecast Centers)",
    attribution: "Flash flood guidance: NOAA / NWS", defaults: { period: "6" }, spec: floodSpec,
    groups: () => [{ key: "period", label: "Rain in", options: opt(FFG_HOURS.map((p) => [p[0], p[1], "Inches of rain in " + p[1] + " that would start flash flooding. Lower means it floods more easily."])) }],
  }));

  /* ============================== outlooks (CPC) and mesoscale discussions (SPC) ============================== */
  const MCD = "noaa-mcd";
  function clearMcd(ctx, s) {
    const map = ctx.map;
    [MCD + "-fill", MCD + "-line"].forEach((id) => { if (map.getLayer(id)) map.removeLayer(id); });
    if (map.getSource(MCD)) map.removeSource(MCD);
    if (s.mcdUn) { s.mcdUn(); s.mcdUn = null; }
    if (s.mcdOn) { s.mcdOn = false; ctx.setItems([], { noun: "discussion", empty: "" }); ctx.notice(""); }
  }
  async function showMcd(ctx, s) {
    const map = ctx.map, mine = (s.mcdToken = (s.mcdToken || 0) + 1);
    clearMcd(ctx, s);
    s.mcdOn = true;
    try {
      const j = await get(NOAA + "vector/rest/services/outlooks/spc_mesoscale_discussion/MapServer/0/query?where=" + encodeURIComponent("name<>'NoArea'") + "&outFields=name,folderpath,popupinfo&outSR=4326&f=geojson");
      if (s.dead || mine !== s.mcdToken) return;
      const feats = (j.features || []).filter((f) => f.geometry).map((f, i) => Object.assign({}, f, { id: i }));
      map.addSource(MCD, { type: "geojson", data: { type: "FeatureCollection", features: feats } });
      map.addLayer({ id: MCD + "-fill", type: "fill", source: MCD, paint: { "fill-color": "#a900e5", "fill-opacity": 0.22 } });
      map.addLayer({ id: MCD + "-line", type: "line", source: MCD, paint: { "line-color": "#a900e5", "line-width": 2.5 } });
      if (!feats.length) { ctx.notice("No storm discussions right now"); return; }
      const href = (p) => { const m = /href=["']([^"']+)["']/.exec(p.popupinfo || ""); return m ? m[1] : /^https?:/.test(p.popupinfo || "") ? p.popupinfo : "https://www.spc.noaa.gov/products/md/"; };
      const center = (g) => { const ring = g.type === "Polygon" ? g.coordinates[0] : g.coordinates[0][0]; let x = 0, y = 0; ring.forEach((c) => { x += c[0]; y += c[1]; }); return [x / ring.length, y / ring.length]; };
      ctx.setItems(feats.map((f, i) => ({ id: "mcd:" + i, lngLat: center(f.geometry), badge: "MD", badgeColor: "#a900e5", badgeText: "#fff", title: f.properties.name || "Mesoscale discussion", sub: f.properties.folderpath || "Storm Prediction Center",
        detail: { title: f.properties.name || "Mesoscale discussion", sub: "Storm Prediction Center", rows: [["Area", f.properties.folderpath || "See the discussion"]], link: { href: href(f.properties), label: "Read the discussion" } } })), { noun: "discussion", label: "Storm discussions", empty: "No storm discussions right now" });
      s.mcdUn = ctx.pointer(MCD + "-fill", (e) => { const k = e.features[0].id; if (k != null) ctx.openItem("mcd:" + k, { move: false }); });
    } catch (e) { if (!s.dead) ctx.notice("Storm discussions are not available right now"); }
  }
  E.register(noaaRaster({
    id: "us-outlooks", cat: "weather", label: "Outlooks", title: "US Weather Outlooks", help: "Temperature, precipitation and drought outlooks for the next days to months, and storm discussions (NOAA CPC and SPC)",
    attribution: "Outlooks: NOAA / CPC", defaults: { product: "temp", window: "6-10", dwindow: "monthly" }, spec: outlookSpec, kind: "overlay",
    groups: (sel) => [{ key: "product", label: "Outlook", options: opt([["temp", "Temperature"], ["precip", "Precipitation"], ["drought", "Drought"], ["mcd", "Storm discussions", "Short notices from the Storm Prediction Center about storms starting in the next hours"]]) }]
      .concat(sel.product === "temp" || sel.product === "precip" ? [{ key: "window", label: "Days ahead", options: opt([["6-10", "6-10 days"], ["8-14", "8-14 days"]]) }] : [])
      .concat(sel.product === "drought" ? [{ key: "dwindow", label: "Outlook for", options: opt([["monthly", "Month"], ["seasonal", "Season"]]) }] : []),
    onDraw: (ctx, sel, spec, s) => { if (spec.mcd) { if (!s.mcdOn) showMcd(ctx, s); } else clearMcd(ctx, s); },
    onOff: (ctx, s) => { s.mcdToken = (s.mcdToken || 0) + 1; clearMcd(ctx, s); },
  }));

  /* ============================== hurricanes (NHC) ============================== */
  const NHC_BASE = "tropical/rest/services/tropical/NHC_tropical_weather/MapServer";
  E.register({
    id: "us-nhc", cat: "hazards", label: "Hurricane Cone", title: "Hurricane Forecast Cone and Surge", kind: "overlay", help: "The forecast track and cone, wind field, arrival time of storm winds and storm surge of every active storm (NOAA NHC)",
    on(ctx) {
      const s = ctx.state, map = ctx.map, ID = "noaa-nhc"; s.dead = false;
      let product = ctx.store.get("us-nhc.product", "cone"); if (!["cone", "wind", "arrival", "surge", "outlook"].includes(product)) product = "cone";
      const draw = () => {
        if (map.getLayer(ID)) map.removeLayer(ID); if (map.getSource(ID)) map.removeSource(ID);
        map.addSource(ID, { type: "raster", tiles: [mapExport(NHC_BASE, nhcLayerIds(product))], tileSize: 512, maxzoom: 12, attribution: "Hurricanes: NOAA / NHC" });
        map.addLayer({ id: ID, type: "raster", source: ID, paint: { "raster-opacity": 0.9, "raster-fade-duration": 0, "raster-resampling": "linear" } });
        if (s.f) s.f.readout(product === "outlook" ? "<b>Next 7 days</b>" : "<b>" + (s.n ? s.n + " active storm" + (s.n === 1 ? "" : "s") : "No active storms") + "</b>");
        ctx.notice(product !== "outlook" && s.n === 0 ? "No active storms right now" : "");
      };
      s.f = ctx.filters([{ key: "product", label: "Hurricane map", value: product, options: opt([["cone", "Track and cone"], ["wind", "Wind"], ["arrival", "Arrival time", "When tropical-storm winds are expected to arrive"], ["surge", "Storm surge", "How high the sea could rise above dry land"], ["outlook", "7-day outlook", "Where a storm may form in the next 7 days"]]),
        onChange: (v) => { product = v; ctx.store.set("us-nhc.product", v); draw(); } }], { readout: true });
      s.n = null; draw();
      (async () => {
        try {
          const j = await get("/api/nhc-storms");
          if (s.dead) return;
          s.n = j.storms.length; draw();
          ctx.setItems(j.storms.map((t) => ({ id: "nhc:" + t.id, lngLat: [t.lon, t.lat], badge: (t.classification || "").slice(0, 3), badgeColor: "#d7191c", badgeText: "#fff", title: t.name || t.id, sub: [t.intensity ? t.intensity + " kt" : "", t.pressure ? t.pressure + " mb" : ""].filter(Boolean).join(" · "),
            detail: { title: t.name || t.id, sub: t.classification || "", rows: [["Winds", t.intensity ? t.intensity + " kt" : "-"], ["Pressure", t.pressure ? t.pressure + " mb" : "-"], ["Moving", t.speed ? t.dir + "° at " + t.speed + " mph" : "-"], ["Updated", t.updated ? new Date(t.updated).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "-"]],
              link: { href: "https://www.nhc.noaa.gov/", label: "National Hurricane Center" } } })), { noun: "storm", label: "Active storms", empty: "No active storms right now", quiet: true });
        } catch (e) { s.n = null; }
      })();
    },
    off(ctx) {
      const s = ctx.state; s.dead = true;
      if (s.f) s.f.remove();
      ctx.notice("");
      if (ctx.map.getLayer("noaa-nhc")) ctx.map.removeLayer("noaa-nhc"); if (ctx.map.getSource("noaa-nhc")) ctx.map.removeSource("noaa-nhc");
    },
  });

  /* ============================== Canada: ECCC GeoMet ============================== */
  // a GeoMet raster with a timeline: the single newest frame appears at once, the timeline replaces it when the layer's time steps arrive from /api/geomet-times
  function geomet(def) {
    return {
      id: def.id, cat: def.cat, label: def.label, title: def.title, kind: def.kind || "overlay", help: def.help,
      on(ctx) {
        const s = ctx.state; s.dead = false; s.times = {};
        let product = def.products[0].key;
        const stored = ctx.store.get(def.id + ".product", product); if (def.products.some((p) => p.key === stored)) product = stored;
        const metric = () => ctx.store.get("noaa.cmetric", "1") === "1";
        const cur = () => def.products.find((p) => p.key === product);
        function legend() {
          if (s.leg) s.leg.remove();
          const p = cur(), l = p.legend(metric());
          s.leg = ctx.legend({ key: def.id + ":" + product, lo: l.lo, hi: l.hi, grad: smoothGrad(p.colors), unit: l.unit, onUnit: l.toggle ? () => { ctx.store.set("noaa.cmetric", metric() ? "0" : "1"); legend(); } : undefined });
        }
        async function show() {
          const p = cur(), mine = (s.token = (s.token || 0) + 1);
          if (s.tl) { s.tl.destroy(); s.tl = null; }
          legend();
          const draw = (info) => {
            if (s.dead || mine !== s.token) return;
            let frames;
            if (info) {
              const list = geometFrames(info, { latest: def.observed, hours: def.hours, max: 120 }), k = nowIndex(list, Date.now(), def.observed);
              frames = list.map((f) => ({ time: f.t, tiles: [geometTiles(p.layer, p.style, f.iso)] }));
              if (s.tl) s.tl.destroy();
              s.tl = ctx.timeline(def.id, frames, { tileSize: 512, maxzoom: 10, opacity: def.opacity || 0.8, start: k, attribution: "Environment and Climate Change Canada", fmt: (t) => new Date(t * 1000).toLocaleString([], def.observed ? { hour: "numeric", minute: "2-digit" } : { weekday: "short", hour: "numeric" }) });
            } else {
              frames = [{ time: Date.now() / 1000, tiles: [geometTiles(p.layer, p.style, "")] }];
              if (s.tl) s.tl.destroy();
              s.tl = ctx.timeline(def.id, frames, { tileSize: 512, maxzoom: 10, opacity: def.opacity || 0.8, start: 0, attribution: "Environment and Climate Change Canada", fmt: (t) => "Latest" });
            }
          };
          draw(null);                                              // the newest picture straight away
          try {
            const key = p.layer;
            if (!s.times[key]) s.times[key] = await get("/api/geomet-times?layer=" + encodeURIComponent(key));
            draw(s.times[key]);
          } catch (e) { /* the single latest frame stays */ }
        }
        if (def.products.length > 1) s.f = ctx.filters([{ key: "product", label: def.groupLabel || "Show", value: product, options: opt(def.products.map((p) => [p.key, p.label, p.tip])), onChange: (v) => { product = v; ctx.store.set(def.id + ".product", v); show(); } }], {});
        show();
      },
      off(ctx) {
        const s = ctx.state; s.dead = true;
        if (s.tl) s.tl.destroy(); if (s.leg) s.leg.remove(); if (s.f) s.f.remove();
      },
    };
  }
  const F = (c) => Math.round(c * 9 / 5 + 32);
  E.register(geomet({
    id: "canada-lightning", cat: "weather", label: "Canada Lightning", title: "Canada Lightning Map", help: "Lightning flashes over Canada in the last 3 hours, in 10-minute steps (Environment and Climate Change Canada)", observed: true, hours: 3, opacity: 0.85,
    products: [{ key: "density", label: "Density", layer: "Lightning_2.5km_Density", style: "", colors: ["#0000c1", "#0020f2", "#0079fd", "#08d7f5", "#43fcba", "#98fd65", "#ddee20", "#fdb600", "#fd6500", "#f21900", "#c10000", "#7f0000"], legend: () => ({ lo: "0", hi: "2", unit: "flash/km²/min" }) }],
  }));
  E.register(geomet({
    id: "ca-hrdps", cat: "weather", label: "Canada Model", title: "Canada High-Resolution Forecast (HRDPS)", help: "Temperature, precipitation and wind from the 2.5 km Canadian weather model for the next 48 hours (Environment and Climate Change Canada)", groupLabel: "Forecast", kind: "field", opacity: 0.75,
    products: [
      { key: "temp", label: "Temperature", layer: "HRDPS.CONTINENTAL_TT", style: "TEMPERATURE-LINEAR", colors: ["#000088", "#0012f2", "#005bfd", "#00b9fd", "#19f1c2", "#57fc86", "#a1fd5c", "#e7fe16", "#fdcb00", "#fd8500", "#fd3d00", "#ef0200", "#b60000", "#7f0000"],
        legend: (m) => ({ lo: m ? "-40" : String(F(-40)), hi: m ? "40" : String(F(40)), unit: m ? "°C" : "°F", toggle: true }) },
      { key: "precip", label: "Precipitation", layer: "HRDPS.CONTINENTAL_PR", style: "", tip: "Precipitation accumulated by the time shown", colors: ["#c2d9ff", "#5399fc", "#1bb5e1", "#33eac9", "#5cfea1", "#c2fe3c", "#fee800", "#fe7800", "#f31200", "#cf0000", "#8a0000", "#1a0000"],
        legend: (m) => ({ lo: m ? "0.1" : "0", hi: m ? "150" : "6", unit: m ? "mm" : "in", toggle: true }) },
      { key: "wind", label: "Wind", layer: "HRDPS.CONTINENTAL_UU", style: "WINDARROW", tip: "Wind at 10 m: arrows colored by speed", colors: ["#2020e0", "#20a0e0", "#20d8c0", "#60e060", "#e8e820", "#f0a020", "#e84818", "#900808"],
        legend: () => ({ lo: "0", hi: "55+", unit: "kt" }) },
    ],
  }));
  E.register(geomet({
    id: "ca-aq-forecast", cat: "air", label: "Canada Air Forecast", title: "Canada Air Quality Forecast (PM2.5)", help: "Fine particle (PM2.5) air pollution forecast for North America for the next 72 hours (Environment and Climate Change Canada)", kind: "field", opacity: 0.75,
    products: [{ key: "pm25", label: "PM2.5", layer: "RAQDPS.SFC_PM2.5", style: "PM2.5_0to100ugm3_Dis", colors: ["#21c5f4", "#1899c9", "#0d6796", "#fefc37", "#fecb2e", "#fd993f", "#fc6769", "#fe3b3b", "#fe0101", "#ca0713", "#650205"], legend: () => ({ lo: "1", hi: "100+", unit: "µg/m³" }) }],
  }));

  /* ============================== FAA airport delays ============================== */
  E.register({
    id: "us-airport-delays", cat: "transport", label: "Airport Delays", title: "US Airport Delays", kind: "points", help: "Ground stops, delay programs and closures at US airports right now (FAA)",
    async on(ctx) {
      const s = ctx.state, map = ctx.map, SRC = "noaa-faa"; s.dead = false;
      let show = ["ground-stop", "ground-delay", "delay"];
      try { const v = JSON.parse(ctx.store.get("us-airport-delays.show", "null")); if (Array.isArray(v)) show = v; } catch (e) { /* default */ }
      map.addSource(SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: SRC, type: "circle", source: SRC, paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 2, 6, 6, 9, 10, 12], "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 1.8 } });
      map.addLayer({ id: SRC + "-name", type: "symbol", source: SRC, layout: { "text-field": ["get", "code"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-offset": [0, 1.3], "text-optional": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.6 } });
      let rows = null, status = null;
      const options = ["ground-stop", "ground-delay", "delay", "closure"].map((k) => [k, { "ground-stop": "Ground stops", "ground-delay": "Ground delays", delay: "Delays", closure: "Closures" }[k], { color: FAA_KINDS[k].color, title: { "ground-stop": "Departures held at other airports until the problem clears", "ground-delay": "Flights held at their departure airports to ease arrivals here", delay: "Departure or arrival delays", closure: "Airport or runway closure notices (some last months)" }[k] }]);
      function render() {
        if (s.dead || !status || !rows) return;
        const list = airportsWithDelays(status, rows).map((a) => Object.assign({}, a, { items: a.items.filter((i) => show.includes(i.kind)) })).filter((a) => a.items.length);
        list.forEach((a) => { a.worst = a.items.slice().sort((x, y) => FAA_KINDS[x.kind].rank - FAA_KINDS[y.kind].rank)[0].kind; });
        list.sort((a, b) => FAA_KINDS[a.worst].rank - FAA_KINDS[b.worst].rank);
        map.getSource(SRC).setData({ type: "FeatureCollection", features: list.map((a) => ({ type: "Feature", geometry: { type: "Point", coordinates: [a.lng, a.lat] }, properties: { id: a.arpt, code: a.iata, color: FAA_KINDS[a.worst].color } })) });
        const when = parseFaaTime(status.updated);
        s.f.readout("<b>" + list.length + "</b>&nbsp;airport" + (list.length === 1 ? "" : "s") + (when ? "&nbsp;·&nbsp;" + timeText(when) : ""), "The FAA status page, updated every few minutes");
        ctx.setItems(list.map((a) => ({ id: "faa:" + a.arpt, lngLat: [a.lng, a.lat], badge: a.iata, badgeColor: FAA_KINDS[a.worst].color, title: a.name, sub: faaSummary(a.items[0]) + (a.items.length > 1 ? " +" + (a.items.length - 1) : ""),
          detail: { title: a.name, sub: [a.iata, a.city].filter(Boolean).join(" · "), rows: a.items.map((i) => [FAA_KINDS[i.kind].label, faaSummary(i).split(" · ").slice(1).join(" · ") + (i.reason ? (faaSummary(i).includes(" · ") ? " · " : "") + reasonText(i.reason) : "")]),
            link: { href: "https://nasstatus.faa.gov/", label: "FAA status page" } } })), { noun: "airports", label: "Airport delays", empty: "No delays reported" });
        ctx.notice(list.length ? "" : "No delays reported right now");
      }
      s.f = ctx.filters([{ key: "show", label: "Show", multi: true, value: show, options, onChange: (v) => { show = v; ctx.store.set("us-airport-delays.show", JSON.stringify(v)); render(); } }], { readout: true });
      s.un = ctx.pointer(SRC, (e) => { ctx.openItem("faa:" + e.features[0].properties.id, { move: false }); });
      async function load() {
        try {
          const [st, ap] = await Promise.all([get("/api/faa-delays"), rows ? null : get("/data/static/airports.json")]);
          if (s.dead) return;
          status = st; if (ap) rows = ap.rows;
          render();
        } catch (e) { if (!s.dead && !status) ctx.notice("Airport delays are not available right now"); }
      }
      await load();
      s.timer = setInterval(load, 120000);
    },
    off(ctx) {
      const s = ctx.state; s.dead = true; clearInterval(s.timer);
      if (s.un) s.un(); if (s.f) s.f.remove();
      ctx.notice(""); ctx.setItems([], { noun: "airports", empty: "" });
      ["noaa-faa-name", "noaa-faa"].forEach((id) => { if (ctx.map.getLayer(id)) ctx.map.removeLayer(id); });
      if (ctx.map.getSource("noaa-faa")) ctx.map.removeSource("noaa-faa");
    },
  });
})();
