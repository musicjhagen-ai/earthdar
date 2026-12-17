/* NASA GIBS satellite layers (keyless, open): GOES East/West and Himawari satellite pictures, satellite rain, daily true color, snow, sea surface temperature, smoke and dust, fires, night lights.
   params: source (index of the source to open on), noTabs (true: no source tabs; the product's Source cell in core.js chooses the source).
   Tile URL: https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/{layer}/default/{time}/GoogleMapsCompatible_Level{n}/{z}/{y}/{x}.{ext}  (NASA EOSDIS, open data). */
(function () {
  "use strict";
  const BASE = "https://gibs.earthdata.nasa.gov/wmts/epsg3857/best/";
  const ATTR = 'Imagery: <a href="https://earthdata.nasa.gov/gibs" target="_blank" rel="noopener">NASA GIBS</a>';
  const pad = (n) => String(n).padStart(2, "0");
  const iso = (d) => d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate()) + "T" + pad(d.getUTCHours()) + ":" + pad(d.getUTCMinutes()) + ":00Z";
  const day = (d) => d.getUTCFullYear() + "-" + pad(d.getUTCMonth() + 1) + "-" + pad(d.getUTCDate());

  // newest-last list of Date objects
  function stepped(stepMin, lagMin, count) {
    const ms = stepMin * 60000, end = Math.floor((Date.now() - lagMin * 60000) / ms) * ms, out = [];
    for (let i = count - 1; i >= 0; i--) out.push(new Date(end - i * ms));
    return out;
  }
  function daily(lagDays, count) {
    const out = [], t = new Date(); t.setUTCHours(0, 0, 0, 0);
    for (let i = count - 1; i >= 0; i--) out.push(new Date(t.getTime() - (i + lagDays) * 86400000));
    return out;
  }

  /* ---------- the newest day that really has tiles (pure, tested in tools/gibs-dates.test.mjs) ---------- */
  /** Index of the newest date that probe(date) accepts, looking at most `depth` days back from the end of the list; -1 when none does.
      The newest date is asked alone first (the usual answer, one request); only when it fails are the older ones asked together. */
  async function findNewest(dates, probe, depth) {
    const n = dates.length; if (!n) return -1;
    const ask = async (d) => { try { return !!(await probe(d)); } catch (e) { return false; } };
    if (await ask(dates[n - 1])) return n - 1;
    const idx = []; for (let i = n - 2; i >= Math.max(0, n - 1 - depth); i--) idx.push(i);
    const res = await Promise.all(idx.map((i) => ask(dates[i])));
    for (let k = 0; k < idx.length; k++) if (res[k]) return idx[k];
    return -1;
  }
  /** The frames to show: the dates up to and including index `at` (the newest that has tiles), at most `count` of them, newest last. at < 0 (nothing answered): the list as it was. */
  function frameDates(dates, at, count) { const cut = at < 0 ? dates : dates.slice(0, at + 1); return cut.slice(Math.max(0, cut.length - count)); }
  /** What a search depth means for a layer: days to look back (default 3), never more than the list holds. */
  const searchDepth = (def) => Math.max(0, Math.min(def.depth == null ? 3 : def.depth, 40));

  const fmtTime = (t) => new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const fmtDay = (t) => new Date(t * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

  function frames(src, dates, subDaily) {
    return dates.map((d) => ({
      time: d.getTime() / 1000,
      tiles: [BASE + src.layer + "/default/" + (subDaily ? iso(d) : day(d)) + "/GoogleMapsCompatible_Level" + src.level + "/{z}/{y}/{x}." + (src.ext || "png")],
    }));
  }

  /* ---------- probe: does the tile of this day exist? (a small low-zoom tile of land, loaded as an image) ---------- */
  const known = {};   // layer|source -> { day: newest day that answered, at: when it was found }: remembered for the session (3 hours, then asked again)
  function probeTile(src, d, subDaily) {
    const z = 3, p = src.probe || [5, 2];   // z 3, x 5, y 2: Kazakhstan and Russia, 40 to 66 N: land with snow, aerosol, ozone and cloud data
    const url = BASE + src.layer + "/default/" + (subDaily ? iso(d) : day(d)) + "/GoogleMapsCompatible_Level" + src.level + "/" + z + "/" + p[1] + "/" + p[0] + "." + (src.ext || "png");
    return new Promise((ok) => { const im = new Image(), t = setTimeout(() => { im.src = ""; ok(false); }, 7000); im.onload = () => { clearTimeout(t); ok(true); }; im.onerror = () => { clearTimeout(t); ok(false); }; im.src = url; });
  }

  /* ---------- legends of our own where NASA's colormap has no unit or the wrong one ---------- */
  const maps = {};
  function colormap(name) {
    return maps[name] || (maps[name] = fetch("https://gibs.earthdata.nasa.gov/colormaps/v1.3/" + encodeURIComponent(name) + ".xml").then((r) => { if (!r.ok) throw new Error(r.status); return r.text(); }).then((t) => {
      const doc = new DOMParser().parseFromString(t, "text/xml"), cm = [...doc.getElementsByTagName("ColorMap")].sort((a, b) => b.getElementsByTagName("ColorMapEntry").length - a.getElementsByTagName("ColorMapEntry").length)[0];
      const es = [...cm.getElementsByTagName("ColorMapEntry")].filter((e) => e.getAttribute("transparent") !== "true" && e.getAttribute("nodata") !== "true");
      return es.map((e) => ({ v: (e.getAttribute("value") || "").replace(/[\[\]()]/g, "").split(",").map(Number).filter(isFinite)[0], rgb: e.getAttribute("rgb") })).filter((e) => e.v !== undefined && e.rgb);
    }));
  }
  const US = typeof navigator !== "undefined" && /^en-US/i.test(navigator.language || "");
  /** src.legend = { name, unit, range?: [lo, hi] (entries outside are left out: cloud and fill codes), temp?: true (the values are °C: a °C | °F button that follows the forecast pages' choice) } */
  async function ownLegend(ctx, src) {
    const L = src.legend, es = (await colormap(src.cm)).filter((e) => !L.range || (e.v >= L.range[0] && e.v <= L.range[1]));
    if (es.length < 2) throw new Error("colormap");
    const n = Math.min(es.length, 40), cols = []; for (let i = 0; i < n; i++) cols.push("rgb(" + es[Math.round(i * (es.length - 1) / (n - 1))].rgb + ")");
    const grad = "linear-gradient(90deg," + cols.join(",") + ")", lo = es[0].v, hi = es[es.length - 1].v;
    let f = L.temp ? ctx.store.get("gfs.temp", US ? "f" : "c") === "f" : false, h = null;
    const spec = () => {
      const v = (c) => String(Math.round(f ? c * 9 / 5 + 32 : c));
      return L.temp ? { grad, lo: (L.loName ? L.loName + " " : "") + v(lo), hi: v(hi) + (L.hiName ? " " + L.hiName : ""), unit: f ? "°F" : "°C", onUnit: () => { f = !f; ctx.store.set("gfs.temp", f ? "f" : "c"); h.update(spec()); } }
        : { grad, lo: (L.name ? L.name + " " : "") + lo + (L.unit === "%" ? "%" : ""), hi: hi + (L.unit === "%" ? "%" : L.unit ? " " + L.unit : "") };
    };
    h = ctx.legend(spec());
    return h;
  }

  // One layer, one or more sources (shown as tabs in the bar), one timeline.
  // A daily layer asks NASA which day has tiles before it draws: the newest candidate is tried and the search steps back up to def.depth days (a day that is not published yet
  // gave a blank map). The answer is remembered for 3 hours.
  function make(def) {
    Earthdar.register({
      id: def.id, cat: def.cat, label: def.label, title: def.title, kind: def.kind || "overlay", help: def.help,
      on(ctx) {
        const s = ctx.state; s.gen = 0; s.dead = false;
        const depth = searchDepth(def);
        const dates = def.stepMin ? stepped(def.stepMin, def.lagMin, def.count || 12) : daily(def.lagDays || 1, (def.count || 14) + depth);
        const sources = def.sources;
        s.idx = Math.max(0, Number(ctx.store.get("gibs." + def.id, "0")) || 0);
        if (typeof ctx.params.source === "number") s.idx = ctx.params.source;   // a page can open on a given source (Smoke and Dust opens on the OMI aerosol index)
        if (s.idx >= sources.length) s.idx = 0;
        async function build() {
          const my = ++s.gen, src = sources[s.idx];
          if (s.tl) { s.tl.destroy(); s.tl = null; }
          if (s.leg) { s.leg.remove(); s.leg = null; }
          let use;
          if (def.stepMin) use = dates;
          else {
            const key = def.id + "|" + s.idx, k = known[key];
            let at = k && Date.now() - k.at < 3 * 3600000 ? dates.findIndex((d) => day(d) === k.day) : -1;
            if (at < 0) { at = await findNewest(dates, (d) => probeTile(src, d, false), depth); if (at >= 0) known[key] = { day: day(dates[at]), at: Date.now() }; }
            if (my !== s.gen || s.dead || !ctx.isOn()) return;
            use = frameDates(dates, at, def.count || 14);
          }
          const sat = src.sat;
          s.tl = ctx.timeline(def.id + s.idx, frames(src, use, !!def.stepMin), {
            tileSize: 256, maxzoom: src.level, opacity: def.opacity || 0.9, fmt: sat ? (t) => (def.stepMin ? fmtTime(t) : fmtDay(t)) + " · " + sat : def.stepMin ? fmtTime : fmtDay, attribution: ATTR,
          });
          if (src.legend && src.cm) ownLegend(ctx, src).then((h) => { if (my !== s.gen || s.dead) h.remove(); else s.leg = h; }, () => { if (my === s.gen && !s.dead && src.cm) s.leg = ctx.legend({ gibs: src.cm }); });
          else if (src.cm) s.leg = ctx.legend({ gibs: src.cm });   // NASA's own colormap of the layer, as a color bar
          if (def.note) ctx.notice(def.note); else ctx.notice("");
        }
        if (sources.length > 1 && !ctx.params.noTabs) {   // a product's Source cell replaces these tabs
          s.filters = ctx.filters([{ key: "src", label: "Source", value: String(s.idx), options: sources.map((x, i) => [String(i), x.name]),
            onChange: (v) => { s.idx = Number(v); ctx.store.set("gibs." + def.id, v); build(); } }]);
        }
        build();
        s.refresh = setInterval(() => Earthdar.reload(def.id), (def.stepMin || 360) * 60000);
      },
      off(ctx) { const s = ctx.state; s.dead = true; s.gen++; clearInterval(s.refresh); if (s.leg) s.leg.remove(); if (s.tl) s.tl.destroy(); if (s.filters) s.filters.remove(); },
    });
  }

  const IR = { temp: true, loName: "Cold", hiName: "Warm" };   // cloud-top temperature: cold (blue and white) = high cloud, warm = ground and sea
  if (typeof module !== "undefined" && module.exports) module.exports = { findNewest, frameDates, searchDepth };
  if (typeof Earthdar === "undefined") return;   // loaded by a test: only the helpers above

  make({ id: "satellite", cat: "weather", label: "Satellite", title: "Live Satellite Imagery", kind: "field", help: "Live satellite pictures of the last 2 hours (GOES and Himawari)", stepMin: 10, lagMin: 60, count: 12, opacity: 1,
    sources: [
      { name: "Americas", sat: "GOES-East", layer: "GOES-East_ABI_GeoColor", level: 7 },
      { name: "Pacific", sat: "GOES-West", layer: "GOES-West_ABI_GeoColor", level: 7 },
      { name: "Asia", sat: "Himawari", layer: "Himawari_AHI_Band3_Red_Visible_1km", level: 7 },
    ] });
  make({ id: "infrared", cat: "weather", label: "Infrared", title: "Infrared Satellite Imagery", kind: "field", help: "Cloud-top temperature from GOES and Himawari, day and night", stepMin: 10, lagMin: 60, count: 12, opacity: 1,
    sources: [
      { name: "Americas", sat: "GOES-East", layer: "GOES-East_ABI_Band13_Clean_Infrared", cm: "Clean_Longwave_Infrared_Window_Band", level: 6, legend: IR },
      { name: "Pacific", sat: "GOES-West", layer: "GOES-West_ABI_Band13_Clean_Infrared", cm: "Clean_Longwave_Infrared_Window_Band", level: 6, legend: IR },
      { name: "Asia", sat: "Himawari", layer: "Himawari_AHI_Band13_Clean_Infrared", cm: "Clean_Longwave_Infrared_Window_Band", level: 6, legend: IR },
    ] });
  make({ id: "satrain", cat: "weather", label: "Satellite Rain", title: "Satellite Rain Rate (IMERG)", kind: "overlay", help: "Satellite rain rate worldwide, about 10 km (NASA IMERG)", stepMin: 30, lagMin: 360, count: 12, opacity: 0.85,
    sources: [{ name: "IMERG", layer: "IMERG_Precipitation_Rate_30min", cm: "GPM_Precipitation_Rate", level: 6 }] });
  make({ id: "snow", cat: "weather", label: "Snow Cover", title: "Snow Cover from Satellite", kind: "overlay", help: "Snow cover from the VIIRS and MODIS satellites, daily", lagDays: 1, depth: 10, count: 14, opacity: 0.85,
    // NOAA-20 VIIRS first, Aqua MODIS second. The Terra MODIS snow product stopped publishing in early December 2026 (tiles end after about Dec 2), which left this map blank.
    sources: [
      { name: "VIIRS", sat: "NOAA-20", layer: "VIIRS_NOAA20_NDSI_Snow_Cover", cm: "MODIS_NDSI_Snow_Cover", level: 8, legend: { name: "Snow cover", unit: "%", range: [0, 100] } },
      { name: "MODIS", sat: "Aqua", layer: "MODIS_Aqua_NDSI_Snow_Cover", cm: "MODIS_NDSI_Snow_Cover", level: 8, legend: { name: "Snow cover", unit: "%", range: [0, 100] } },
    ] });
  make({ id: "clouds", cat: "weather", label: "Observed Clouds", title: "Observed Cloud Cover from Satellite", kind: "overlay", help: "Cloud fraction the satellites measured, daily", lagDays: 1, depth: 4, count: 14, opacity: 0.8,
    sources: [{ name: "AIRS", layer: "AIRS_L2_Total_Cloud_Fraction_Day", cm: "AIRS_Total_Cloud_Fraction", level: 6 }, { name: "MODIS night", layer: "MODIS_Terra_Cloud_Fraction_Night", cm: "MODIS_Cloud_Fraction", level: 6 }] });

  make({ id: "fires", cat: "hazards", label: "Fires Worldwide", title: "Active Fires Worldwide (Satellite)", kind: "overlay", help: "Active fire hotspots from the VIIRS and MODIS satellites, daily", lagDays: 0, depth: 3, count: 10, opacity: 1,
    sources: [
      { name: "VIIRS", layer: "VIIRS_NOAA20_Thermal_Anomalies_375m_All", level: 8 },
      { name: "MODIS", layer: "MODIS_Combined_Thermal_Anomalies_All", level: 6 },
    ] });

  make({ id: "sst", cat: "ocean", label: "Sea Temperature", title: "Sea Surface Temperature", kind: "field", help: "Sea surface temperature at 1 km, daily; Anomaly shows warm and cold water against normal", lagDays: 2, depth: 4, count: 14, opacity: 0.9,
    sources: [{ name: "Temperature", layer: "GHRSST_L4_MUR_Sea_Surface_Temperature", cm: "GHRSST_Sea_Surface_Temperature", level: 7 }, { name: "Anomaly", layer: "GHRSST_L4_MUR_Sea_Surface_Temperature_Anomalies", cm: "GHRSST_Sea_Surface_Temperature_Anomalies", level: 7 }] });

  make({ id: "aerosol", cat: "air", label: "Smoke & Dust", title: "Smoke, Dust and Haze from Satellite", kind: "overlay", help: "Smoke, dust and haze from satellites, daily", lagDays: 1, depth: 14, count: 14, opacity: 0.85,
    sources: [{ name: "MODIS", layer: "MODIS_Terra_Aerosol_Optical_Depth_3km", cm: "MODIS_VIIRS_AOD", level: 6 }, { name: "OMI", layer: "OMI_Aerosol_Index", cm: "OMI_Aerosol_Index", level: 6 }] });

  make({ id: "ozone", cat: "space", label: "Ozone Layer", title: "Ozone Layer: Total Ozone from Satellite", kind: "field", help: "Total ozone in the column of air above each place, daily (NASA Aura OMI)", lagDays: 1, depth: 16, count: 14, opacity: 0.85,
    sources: [{ name: "OMI", layer: "OMI_Ozone_DOAS_Total_Column", cm: "OMI_Ozone_DOAS_Total_Column", level: 6 }] });
  make({ id: "stratosphere", cat: "space", label: "Stratosphere", title: "Stratosphere: Temperature and Ozone at 46 hPa", kind: "field", help: "Stratosphere temperature and ozone at about 21 km, daily: the polar vortex (NASA Aura MLS)", lagDays: 1, depth: 6, count: 14, opacity: 0.85,
    sources: [{ name: "Temperature", layer: "MLS_Temperature_46hPa_Day", cm: "MLS_Temperature_46hPa", level: 6 }, { name: "Ozone", layer: "MLS_O3_46hPa_Day", cm: "MLS_O3_46hPa", level: 6 }] });
  make({ id: "so2", cat: "hazards", label: "Volcanic SO2", title: "Volcanic Sulfur Dioxide from Satellite", kind: "overlay", help: "Sulfur dioxide from volcanoes high in the air, daily (NASA OMPS)", lagDays: 1, depth: 6, count: 14, opacity: 0.9,
    sources: [{ name: "OMPS", layer: "OMPS_NOAA20_SO2_Upper_Troposphere_and_Stratosphere", cm: "OMPS_SO2_Upper_Troposphere_and_Stratosphere", level: 6 }] });

  make({ id: "truecolor", cat: "earth", label: "True Color", title: "True Color Earth Imagery", kind: "field", help: "The Earth as the satellite saw it yesterday, in natural color", lagDays: 1, depth: 3, count: 14, opacity: 1,
    sources: [
      { name: "VIIRS", layer: "VIIRS_NOAA20_CorrectedReflectance_TrueColor", level: 9, ext: "jpg" },
      { name: "MODIS Terra", layer: "MODIS_Terra_CorrectedReflectance_TrueColor", level: 9, ext: "jpg" },
      { name: "MODIS Aqua", layer: "MODIS_Aqua_CorrectedReflectance_TrueColor", level: 9, ext: "jpg" },
    ] });
  make({ id: "nightlights", cat: "earth", label: "Night Lights", title: "Earth at Night (City Lights)", kind: "field", help: "City lights at night from the VIIRS satellite, daily", lagDays: 2, depth: 5, count: 10, opacity: 1,
    sources: [{ name: "Day/Night band", layer: "VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance", cm: "VIIRS_DayNightBand_At_Sensor_Radiance", level: 8 }] });
})();
