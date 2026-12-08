/* Live flights: adsb.lol through our /api/flights (one request covers a circle of at most 250 nautical miles around the center of the view, so the map must be zoomed in until the view fits
   that circle; the first load zooms in by itself, later zooming out shows "Zoom in"). Click an aircraft: its detail opens in the side panel with a frame on the map. */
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
    const bar = ctx.filters([], { readout: true });
    bar.readout("Zoom in"); s.bar = bar;
    let busy = false, first = true, sel = null;
    const rows = (p) => [["Altitude", p.alt != null ? Number(p.alt).toLocaleString() + " ft" : "--"], ["Speed", p.gs != null ? Math.round(p.gs) + " kt" : "--"], ["Heading", p.track != null ? Math.round(p.track) + "°" : "--"], ["Type", p.type || "--"], ["Registration", p.reg || "--"], ["Hex", String(p.hex || "").toUpperCase()]];
    const show = (p, ll, fly) => ctx.detail({ lngLat: ll, fly, onClose: () => { sel = null; }, title: p.flight || p.hex, sub: [p.type, p.reg].filter(Boolean).join(" · "), rows: rows(p) });
    const empty = { type: "FeatureCollection", features: [] };
    async function load() {
      if (busy) return;
      const c = map.getCenter(), b = map.getBounds();
      const need = Math.round(c.distanceTo(b.getNorthEast()) / 1852);
      if (need > 250 && first && map.getZoom() >= 3) { first = false; map.easeTo({ zoom: map.getZoom() + Math.log2(need / 235), duration: 600 }); return; }
      first = false;
      if (need > 250 || map.getZoom() < 3) { bar.readout("Zoom in"); map.getSource("flights").setData(empty); return; }
      busy = true;
      try {
        const d = await ctx.getJSON("/api/flights?lat=" + c.lat.toFixed(1) + "&lon=" + c.lng.toFixed(1) + "&dist=" + Math.min(250, Math.ceil(Math.max(20, need) / 25) * 25));   // steps of 25 nautical miles: nearby viewers share one cached answer
        map.getSource("flights").setData({ type: "FeatureCollection", features: d.aircraft.map((a) => ({ type: "Feature", geometry: { type: "Point", coordinates: [a.lon, a.lat] }, properties: a })) });
        bar.readout("<b>" + d.count.toLocaleString() + "</b>&nbsp;aircraft"); ctx.notice("");
        if (sel) { const a = d.aircraft.find((x) => x.hex === sel); if (a) show(a, [a.lon, a.lat], false); }
      } catch (e) { ctx.notice("Flights unavailable"); }
      busy = false;
    }
    let t = null; s.moved = () => { clearTimeout(t); t = setTimeout(load, 600); };
    map.on("moveend", s.moved); load(); s.refresh = setInterval(() => { if (!document.hidden) load(); }, 15000);   // a tab nobody is looking at asks for nothing (adsb.lol allows 500 requests a day without a key)
    s.un = ctx.pointer("flights", (e) => { const p = e.features[0].properties; sel = p.hex; show(p, e.features[0].geometry.coordinates, true); });
  },
  off(ctx) {
    clearInterval(ctx.state.refresh); if (ctx.state.bar) ctx.state.bar.remove(); ctx.map.off("moveend", ctx.state.moved); if (ctx.state.un) ctx.state.un();
    if (ctx.map.getLayer("flights")) ctx.map.setLayoutProperty("flights", "visibility", "none");
  },
});
