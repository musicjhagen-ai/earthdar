/* Weather radar: LibreWXR composite (ground radar where it exists, satellite estimate elsewhere), 512 px tiles, frames loaded only when needed. */
// The frame list and the tiles come straight from LibreWXR (it sends CORS headers), so radar traffic never touches our Worker.
const RADAR_ORIGIN = "https://api.librewxr.net";
Earthdar.register({
  id: "radar", cat: "weather", label: "Radar", title: "Live Weather Radar", kind: "field", help: "Rain and snow radar: the last 2 hours and the next 30 minutes",
  async on(ctx) {
    const d = await ctx.getJSON(RADAR_ORIGIN + "/public/weather-maps.json");
    if (!ctx.isOn()) return;
    const raw = ((d.radar && d.radar.past) || []).concat((d.radar && d.radar.nowcast) || []).slice(-16);
    const now = Date.now() / 1000;
    const frames = raw.map((f) => ({
      time: f.time, label: f.time > now + 60 ? "forecast" : "",
      tiles: ["wxr://" + RADAR_ORIGIN + f.path + "/512/{z}/{x}/{y}"],   // smoothed in radar-smooth-worker.js
    }));
    let start = frames.length - 1;
    for (let i = 0; i < frames.length; i++) if (frames[i].time <= now) start = i;
    ctx.state.tl = ctx.timeline("radar", frames, {
      tileSize: 512, maxzoom: 7, opacity: 0.9, start,
      attribution: 'Weather data via <a href="https://librewxr.net" target="_blank" rel="noopener">LibreWXR (librewxr.net)</a>',
      fmt: (t) => new Date(t * 1000).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }),
    });
    ctx.state.refresh = setInterval(() => Earthdar.reload("radar"), 10 * 60 * 1000);
  },
  off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.tl) ctx.state.tl.destroy(); },
});
