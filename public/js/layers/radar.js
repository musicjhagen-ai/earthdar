/* Weather radar: LibreWXR composite (ground radar where it exists, satellite estimate elsewhere), 512 px tiles, frames loaded only when needed. */
// The frame list and the tiles come straight from LibreWXR (it sends CORS headers), so radar traffic never touches our Worker.
const RADAR_ORIGIN = "https://api.librewxr.net";
Earthdar.register({
  id: "radar", cat: "weather", label: "Radar", title: "Live Weather Radar", kind: "field", help: "Rain and snow radar: the last 2 hours and the next 30 minutes",
  async on(ctx) {
    const d = await ctx.getJSON(RADAR_ORIGIN + "/public/weather-maps.json");
    if (!ctx.isOn()) return;
    const raw = ((d.radar && d.radar.past) || []).concat((d.radar && d.radar.nowcast) || []).slice(-16);
    const now = Date.now() / 1000, C = window.EarthdarRadarColors, storm = !!C && Earthdar.page.ui === "radar";   // the main radar page: hard color steps, one color bar
    // The next 30 minutes are forecast again with every new radar picture, and a real picture later takes over the forecast's address. Tiles cached from two runs side by side
    // showed as a straight seam in the rain (Joe, 2027-01-01), so the newest frames carry the run they belong to.
    const past = (d.radar && d.radar.past) || [], run = past.length ? past[past.length - 1].time : 0;
    const frames = raw.map((f) => ({
      time: f.time, label: f.time > now + 60 ? "forecast" : "",
      tiles: ["wxr://" + RADAR_ORIGIN + f.path + "/512/{z}/{x}/{y}" + (f.time > run - 900 ? "?run=" + run : "") + (storm ? "#storm" : "")],   // smoothed in radar-smooth-worker.js
    }));
    let start = frames.length - 1;
    for (let i = 0; i < frames.length; i++) if (frames[i].time <= now) start = i;
    ctx.state.tl = ctx.timeline("radar", frames, {
      tileSize: 512, maxzoom: 7, opacity: storm ? 0.94 : 0.9, start, ends: storm,
      attribution: 'Weather data via <a href="https://librewxr.net" target="_blank" rel="noopener">LibreWXR (librewxr.net)</a>',
      fmt: (t) => new Date(t * 1000).toLocaleTimeString((storm && window.t && window.t.locale) || [], Object.assign({ hour: "numeric", minute: "2-digit" }, storm ? { weekday: "short" } : {})),
    });
    const tr = window.t || ((k, en) => en);
    if (storm) {
      ctx.state.legend = ctx.legend({ key: "rain", lo: tr("ui.rain", "Rain"), hi: "", grad: C.bar(C.storm.rain) });
      ctx.state.snow = ctx.legend({ key: "snow", lo: tr("ui.snow", "Snow"), hi: "", grad: C.bar(C.storm.snow) });
    } else {
    ctx.state.legend = ctx.legend({ key: "rain", lo: "Light", hi: "Heavy", grad: "linear-gradient(90deg,#8fd97a,#4cbb3f 10%,#127a22 26%,#f5e23a 36%,#ff8c00 50%,#e01b12 64%,#a8070b 74%,#f23cc4 86%,#6e0080)" });
    ctx.state.snow = ctx.legend({ key: "snow", lo: "Snow", hi: "", grad: "linear-gradient(90deg,#c9d6ff,#6c8bff 35%,#2a40c4 65%,#070a50)" });   // the colors of radar-smooth-worker.js
    }
    ctx.state.refresh = setInterval(() => Earthdar.reload("radar"), 10 * 60 * 1000);
  },
  off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.legend) ctx.state.legend.remove(); if (ctx.state.snow) ctx.state.snow.remove(); if (ctx.state.tl) ctx.state.tl.destroy(); },
});
