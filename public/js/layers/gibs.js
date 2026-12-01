/* NASA GIBS satellite layers (keyless, open): GOES East/West and Himawari satellite pictures, satellite rain, daily true color, snow, sea surface temperature, smoke and dust, fires, night lights.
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
  const fmtTime = (t) => new Date(t * 1000).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
  const fmtDay = (t) => new Date(t * 1000).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

  function frames(src, dates, subDaily) {
    return dates.map((d) => ({
      time: d.getTime() / 1000,
      tiles: [BASE + src.layer + "/default/" + (subDaily ? iso(d) : day(d)) + "/GoogleMapsCompatible_Level" + src.level + "/{z}/{y}/{x}." + (src.ext || "png")],
    }));
  }

  // One layer, one or more sources (shown as tabs in the dock), one timeline.
  function make(def) {
    Earthdar.register({
      id: def.id, cat: def.cat, label: def.label, title: def.title, kind: def.kind || "overlay", help: def.help,
      on(ctx) {
        const s = ctx.state;
        const dates = def.stepMin ? stepped(def.stepMin, def.lagMin, def.count || 12) : daily(def.lagDays || 1, def.count || 14);
        const sources = def.sources;
        s.idx = Math.max(0, Number(ctx.store.get("gibs." + def.id, "0")) || 0);
        if (typeof ctx.params.source === "number") s.idx = ctx.params.source;   // a page can open on a given source (Smoke and Dust opens on the OMI aerosol index)
        if (s.idx >= sources.length) s.idx = 0;
        function build() {
          if (s.tl) s.tl.destroy();
          const src = sources[s.idx];
          s.tl = ctx.timeline(def.id + s.idx, frames(src, dates, !!def.stepMin), {
            tileSize: 256, maxzoom: src.level, opacity: def.opacity || 0.9, fmt: def.stepMin ? fmtTime : fmtDay, attribution: ATTR,
          });
          if (def.note) ctx.notice(def.note); else ctx.notice("");
        }
        if (sources.length > 1) {
          const root = ctx.dock("src");
          root.innerHTML = '<div class="tabs">' + sources.map((x, i) => '<button data-i="' + i + '" aria-selected="' + (i === s.idx) + '">' + ctx.esc(x.name) + "</button>").join("") + "</div>";
          root.addEventListener("click", (e) => {
            const i = e.target.dataset && e.target.dataset.i; if (i == null) return;
            s.idx = Number(i); ctx.store.set("gibs." + def.id, String(s.idx));
            root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.i === i)));
            build();
          });
        }
        build();
        s.refresh = setInterval(() => Earthdar.reload(def.id), (def.stepMin || 360) * 60000);
      },
      off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.tl) ctx.state.tl.destroy(); },
    });
  }

  make({ id: "satellite", cat: "weather", label: "Satellite", title: "Live Satellite Imagery", kind: "field", help: "Live satellite pictures of the last 2 hours (GOES and Himawari)", stepMin: 10, lagMin: 60, count: 12, opacity: 1,
    sources: [
      { name: "Americas", layer: "GOES-East_ABI_GeoColor", level: 7 },
      { name: "Pacific", layer: "GOES-West_ABI_GeoColor", level: 7 },
      { name: "Asia", layer: "Himawari_AHI_Band3_Red_Visible_1km", level: 7 },
    ] });
  make({ id: "infrared", cat: "weather", label: "Infrared", title: "Infrared Satellite Imagery", kind: "field", help: "Cloud-top temperature from GOES and Himawari, day and night", stepMin: 10, lagMin: 60, count: 12, opacity: 1,
    sources: [
      { name: "Americas", layer: "GOES-East_ABI_Band13_Clean_Infrared", level: 6 },
      { name: "Pacific", layer: "GOES-West_ABI_Band13_Clean_Infrared", level: 6 },
      { name: "Asia", layer: "Himawari_AHI_Band13_Clean_Infrared", level: 6 },
    ] });
  make({ id: "satrain", cat: "weather", label: "Satellite Rain", title: "Satellite Rain Rate (IMERG)", kind: "overlay", help: "Satellite rain rate worldwide, about 10 km (NASA IMERG)", stepMin: 30, lagMin: 360, count: 12, opacity: 0.85,
    sources: [{ name: "IMERG", layer: "IMERG_Precipitation_Rate_30min", level: 6 }] });
  make({ id: "snow", cat: "weather", label: "Snow Cover", title: "Snow Cover from Satellite", kind: "overlay", help: "Snow cover from the MODIS satellite, daily", lagDays: 1, count: 14, opacity: 0.85,
    sources: [{ name: "MODIS", layer: "MODIS_Terra_NDSI_Snow_Cover", level: 8 }] });
  make({ id: "clouds", cat: "weather", label: "Observed Clouds", title: "Observed Cloud Cover from Satellite", kind: "overlay", help: "Cloud fraction the satellites measured, daily", lagDays: 1, count: 14, opacity: 0.8,
    sources: [{ name: "AIRS", layer: "AIRS_L2_Total_Cloud_Fraction_Day", level: 6 }, { name: "MODIS night", layer: "MODIS_Terra_Cloud_Fraction_Night", level: 6 }] });

  make({ id: "fires", cat: "hazards", label: "Fires Worldwide", title: "Active Fires Worldwide (Satellite)", kind: "overlay", help: "Active fire hotspots from the VIIRS and MODIS satellites, daily", lagDays: 0, count: 10, opacity: 1,
    sources: [
      { name: "VIIRS", layer: "VIIRS_NOAA20_Thermal_Anomalies_375m_All", level: 8 },
      { name: "MODIS", layer: "MODIS_Combined_Thermal_Anomalies_All", level: 6 },
    ] });

  make({ id: "sst", cat: "ocean", label: "Sea Temperature", title: "Sea Surface Temperature", kind: "field", help: "Sea surface temperature at 1 km, daily; Anomaly shows warm and cold water against normal", lagDays: 2, count: 14, opacity: 0.9,
    sources: [{ name: "Temperature", layer: "GHRSST_L4_MUR_Sea_Surface_Temperature", level: 7 }, { name: "Anomaly", layer: "GHRSST_L4_MUR_Sea_Surface_Temperature_Anomalies", level: 7 }] });

  make({ id: "aerosol", cat: "air", label: "Smoke & Dust", title: "Smoke, Dust and Haze from Satellite", kind: "overlay", help: "Smoke, dust and haze from satellites, daily", lagDays: 1, count: 14, opacity: 0.85,
    sources: [{ name: "MODIS", layer: "MODIS_Terra_Aerosol_Optical_Depth_3km", level: 6 }, { name: "OMI", layer: "OMI_Aerosol_Index", level: 6 }] });

  make({ id: "truecolor", cat: "earth", label: "True Color", title: "True Color Earth Imagery", kind: "field", help: "The Earth as the satellite saw it yesterday, in natural color", lagDays: 1, count: 14, opacity: 1,
    sources: [
      { name: "VIIRS", layer: "VIIRS_NOAA20_CorrectedReflectance_TrueColor", level: 9, ext: "jpg" },
      { name: "MODIS Terra", layer: "MODIS_Terra_CorrectedReflectance_TrueColor", level: 9, ext: "jpg" },
      { name: "MODIS Aqua", layer: "MODIS_Aqua_CorrectedReflectance_TrueColor", level: 9, ext: "jpg" },
    ] });
  make({ id: "nightlights", cat: "earth", label: "Night Lights", title: "Earth at Night (City Lights)", kind: "field", help: "City lights at night from the VIIRS satellite, daily", lagDays: 2, count: 10, opacity: 1,
    sources: [{ name: "Day/Night band", layer: "VIIRS_NOAA20_DayNightBand_At_Sensor_Radiance", level: 8 }] });
})();
