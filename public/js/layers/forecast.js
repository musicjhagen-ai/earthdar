/* Forecast: switch it on, then click anywhere on Earth for the next 24 hours there (MET Norway, global). */
Earthdar.register({
  id: "forecast", cat: "weather", label: "Point Forecast", title: "Weather Forecast for Any Place", kind: "overlay", help: "Click anywhere on Earth for the next 24 hours there (MET Norway)",
  on(ctx) {
    const map = ctx.map, s = ctx.state, E = ctx.esc;
    s.t = ctx.store.get("u.t", "C"); s.w = ctx.store.get("u.w", "kmh");
    const root = ctx.dock("u");
    root.innerHTML =
      '<div class="tabs" data-g="t"><button data-v="C">°C</button><button data-v="F">°F</button></div>' +
      '<div class="tabs" data-g="w"><button data-v="kmh">km/h</button><button data-v="mph">mph</button><button data-v="kt">kt</button><button data-v="ms">m/s</button></div>' +
      '<div class="readout">Click the map</div>';
    const marks = () => root.querySelectorAll(".tabs").forEach((g) => g.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === s[g.dataset.g]))));
    const T = (c) => (s.t === "F" ? Math.round(c * 1.8 + 32) + "°F" : Math.round(c) + "°C");
    const W = (m) => { const f = { kmh: [3.6, "km/h"], mph: [2.23694, "mph"], kt: [1.94384, "kt"], ms: [1, "m/s"] }[s.w]; return Math.round(m * f[0]) + " " + f[1]; };
    const sym = (x) => (x || "").replace(/_(day|night|polartwilight)$/, "").replace(/([a-z])and([a-z])/g, "$1 and $2").replace(/^(light|heavy)/, "$1 ").replace(/^(.)/, (c) => c.toUpperCase());
    let last = null, popup = null;
    async function show(lngLat) {
      last = lngLat;
      s.mk = s.mk || (s.mk = new maplibregl.Marker({ color: "#000" }));
      s.mk.setLngLat(lngLat).addTo(map);
      ctx.notice("Loading forecast");
      try {
        const d = await ctx.getJSON("/api/point?lat=" + lngLat.lat.toFixed(2) + "&lon=" + lngLat.lng.toFixed(2));
        if (!ctx.isOn()) return;
        ctx.notice("");
        const now = d.series[0], rows = d.series.filter((_, i) => i % 3 === 0).slice(0, 9);
        const html = "<b>" + T(now.temp) + " · " + E(sym(now.symbol)) + "</b>" +
          "<div class='m'>wind " + W(now.wind) + " · humidity " + Math.round(now.rh) + "% · " + Math.round(now.pres) + " hPa · cloud " + Math.round(now.cloud) + "%</div>" +
          "<table class='fc'>" + rows.map((r) => "<tr><td>" + new Date(r.time).toLocaleTimeString([], { hour: "numeric" }) + "</td><td>" + T(r.temp) + "</td><td>" + W(r.wind) + "</td><td>" + (r.precip ? r.precip.toFixed(1) + " mm" : "") + "</td></tr>").join("") + "</table>" +
          "<div class='m'>" + lngLat.lat.toFixed(2) + ", " + lngLat.lng.toFixed(2) + " · " + E(d.credit) + "</div>";
        if (popup) popup.remove();
        popup = ctx.popup(lngLat, html, "320px");
        root.querySelector(".readout").textContent = lngLat.lat.toFixed(2) + ", " + lngLat.lng.toFixed(2);
      } catch (e) { ctx.notice("Forecast unavailable here"); }
    }
    root.addEventListener("click", (e) => {
      const v = e.target.dataset && e.target.dataset.v; if (!v) return;
      const g = e.target.parentElement.dataset.g; s[g] = v; ctx.store.set("u." + g, v); marks(); if (last) show(last);
    });
    marks();
    s.click = (e) => { if (map.queryRenderedFeatures(e.point, { layers: ["quakes", "flights", "events", "gdacs", "storms-pts", "sats", "alerts-fill"].filter((l) => map.getLayer(l)) }).length) return; show(e.lngLat); };
    map.on("click", s.click);
    map.getCanvas().style.cursor = "crosshair";
  },
  off(ctx) {
    ctx.map.off("click", ctx.state.click); if (ctx.state.mk) ctx.state.mk.remove(); ctx.map.getCanvas().style.cursor = "";
  },
});
