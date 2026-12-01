/* Live flights: adsb.lol through our /api/flights. Needs zoom 5+. */
Earthdar.register({
  id: "flights", cat: "transport", label: "Flights", title: "Live Flight Tracker", kind: "points", help: "Aircraft broadcasting ADS-B; zoom in to a region",
  on(ctx) {
    const map = ctx.map, s = ctx.state;
    if (!map.getSource("flights")) {
      const c = document.createElement("canvas"); c.width = c.height = 32; const g = c.getContext("2d");
      g.translate(16, 16); g.fillStyle = "#000"; g.strokeStyle = "#fff"; g.lineWidth = 2;
      g.beginPath(); g.moveTo(0, -13); g.lineTo(3, -4); g.lineTo(13, 3); g.lineTo(13, 6); g.lineTo(3, 3); g.lineTo(2, 10); g.lineTo(6, 13); g.lineTo(6, 14); g.lineTo(0, 12); g.lineTo(-6, 14); g.lineTo(-6, 13); g.lineTo(-2, 10); g.lineTo(-3, 3); g.lineTo(-13, 6); g.lineTo(-13, 3); g.lineTo(-3, -4); g.closePath(); g.stroke(); g.fill();
      map.addImage("plane", g.getImageData(0, 0, 32, 32));
      map.addSource("flights", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "flights", type: "symbol", source: "flights", layout: { "icon-image": "plane", "icon-size": 0.7, "icon-rotate": ["get", "track"], "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true } });
    }
    map.setLayoutProperty("flights", "visibility", "visible");
    const root = ctx.dock("flights"); root.innerHTML = '<div class="readout">Zoom in to see aircraft</div>';
    const out = root.querySelector(".readout"); let busy = false;
    async function load() {
      if (busy) return;
      if (map.getZoom() < 5) { out.textContent = "Zoom in to see aircraft"; map.getSource("flights").setData({ type: "FeatureCollection", features: [] }); return; }
      busy = true;
      try {
        const c = map.getCenter(), b = map.getBounds();
        const nm = Math.min(250, Math.max(20, Math.round(c.distanceTo(b.getNorthEast()) / 1852)));
        const d = await ctx.getJSON("/api/flights?lat=" + c.lat.toFixed(1) + "&lon=" + c.lng.toFixed(1) + "&dist=" + nm);
        map.getSource("flights").setData({ type: "FeatureCollection", features: d.aircraft.map((a) => ({ type: "Feature", geometry: { type: "Point", coordinates: [a.lon, a.lat] }, properties: a })) });
        out.innerHTML = "<b>" + d.count.toLocaleString() + "</b>&nbsp;aircraft"; ctx.notice("");
      } catch (e) { ctx.notice("Flights unavailable"); }
      busy = false;
    }
    let t = null; s.moved = () => { clearTimeout(t); t = setTimeout(load, 600); };
    map.on("moveend", s.moved); load(); s.refresh = setInterval(load, 15000);
    s.un = ctx.pointer("flights", (e) => {
      const p = e.features[0].properties, E = ctx.esc;
      ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.flight || p.hex) + "</b>" + E([p.type, p.reg].filter(Boolean).join(" · ")) +
        "<div class='m'>" + (p.alt != null ? Number(p.alt).toLocaleString() + " ft" : "alt --") + " · " + (p.gs != null ? Math.round(p.gs) + " kt" : "-- kt") + "</div>");
    });
  },
  off(ctx) {
    clearInterval(ctx.state.refresh); ctx.map.off("moveend", ctx.state.moved); if (ctx.state.un) ctx.state.un();
    if (ctx.map.getLayer("flights")) ctx.map.setLayoutProperty("flights", "visibility", "none");
  },
});
