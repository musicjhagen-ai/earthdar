/* White Christmas odds: a dot per city, colored by the chance of at least 1 inch (2.5 cm) of snow on the ground on Dec 25, and the same cities as a list.
   Normal odds: /data/static/white-christmas.json (NOAA NCEI 1991-2020 normals for the US, station records and an estimate elsewhere; pipeline/xmas/build-climatology.mjs).
   Forecast: /data/gfs/xmas/latest.json (the share of the 31 NOAA GEFS ensemble members with snow on the ground, pipeline/xmas/build-forecast.mjs; it exists from Dec 9, when
   Dec 25 comes within the model's 16 days). With both, the dot shows one of them (the Forecast | Normal tabs) and the list and the detail show both side by side. */
Earthdar.register({
  id: "xmas", cat: "weather", label: "White Christmas", title: "White Christmas Odds", kind: "points", help: "The chance of snow on the ground on Dec 25 for hundreds of cities: normal odds and forecast",
  on(ctx) {
    const map = ctx.map, s = ctx.state, E = ctx.esc;
    const US = /^en-US/i.test(navigator.language || "");
    const cmText = (cm) => (US ? Math.round(cm / 2.54) + " in" : cm + " cm");
    const RAMP = [[0, "#f4f7fb"], [10, "#d3e3f6"], [30, "#98bdec"], [50, "#6094e0"], [70, "#3c63c8"], [90, "#26308f"], [100, "#1a1f6b"]];
    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const colorOf = (p) => {
      for (let i = 1; i < RAMP.length; i++) if (p <= RAMP[i][0]) { const a = hex(RAMP[i - 1][1]), b = hex(RAMP[i][1]), t = (p - RAMP[i - 1][0]) / (RAMP[i][0] - RAMP[i - 1][0]); return "#" + a.map((x, k) => Math.round(x + (b[k] - x) * t).toString(16).padStart(2, "0")).join(""); }
      return RAMP[RAMP.length - 1][1];
    };
    const lum = (h) => { const c = hex(h); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; };
    const BASIS = { ncei: "NOAA 1991-2020 normals", ghcn: "Station records 1991-2020", estimate: "Estimate from December temperature" };
    const dayText = (iso) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    s.mode = ctx.store.get("xmas.mode", "fc");
    s.cities = []; s.fc = null;

    const SRC = "xmas", DOTS = "xmas-dots", LAB = "xmas-labels";
    if (!map.getSource(SRC)) {
      map.addSource(SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: DOTS, type: "circle", source: SRC, paint: { "circle-radius": ["interpolate", ["linear"], ["get", "pop"], 1e5, 6, 3e6, 12], "circle-color": ["get", "color"], "circle-opacity": 0.95, "circle-stroke-color": "#000", "circle-stroke-width": 1.2 } });
      map.addLayer({ id: LAB, type: "symbol", source: SRC, minzoom: 3.4, layout: { "text-field": ["get", "label"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-offset": [0, 1.1], "text-anchor": "top", "text-optional": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 2 } });
    }
    [DOTS, LAB].forEach((id) => map.setLayoutProperty(id, "visibility", "visible"));
    s.un = ctx.pointer(DOTS, (e) => ctx.openItem(e.features[0].properties.id));
    s.leg = ctx.legend({ key: "xmas", lo: "0% chance", hi: "100%", grad: "linear-gradient(90deg," + RAMP.map((r) => r[1] + " " + r[0] + "%").join(",") + ")" });

    const fcOf = (c) => (s.fc && s.fc.available && s.fc.cities[c.id] ? s.fc.cities[c.id] : null);
    const avail = () => !!(s.fc && s.fc.available);
    const shown = (c) => { if (s.mode !== "fc" || !avail()) return c.p; const f = fcOf(c); return f ? f[0] : null; };   // null: no forecast for this city (the model grid is a mountain next to it)
    const GRAY = "#d6dbe2";
    function draw() {
      const feats = s.cities.map((c) => { const v = shown(c); return { type: "Feature", geometry: { type: "Point", coordinates: [c.lon, c.lat] }, properties: { id: c.id, pop: c.pop, color: v == null ? GRAY : colorOf(v), label: v == null ? c.name : c.name + " " + v + "%" } }; });
      map.getSource(SRC).setData({ type: "FeatureCollection", features: feats });
      const items = s.cities.map((c) => {
        const f = fcOf(c), v = shown(c), col = v == null ? GRAY : colorOf(v);
        const rows = [["Normal odds", c.p + "% of years, 1991-2020"]];
        if (f) rows.unshift(["Forecast", f[0] + "% of " + s.fc.members + " model runs" + (f[1] ? " · median " + cmText(f[1]) : "")]);
        else if (avail()) rows.unshift(["Forecast", "Not for this place (the model grid is a mountain next to it)"]);
        else if (s.fc && s.fc.season) rows.push(["Forecast", "From " + new Date(s.fc.firstRun).toLocaleDateString([], { month: "short", day: "numeric" })]);
        if (c.cm) rows.push(["Typical depth", cmText(c.cm) + " when it snows"]);
        if (c.last) rows.push(["Last white Christmas", String(c.last)]);
        rows.push(["Basis", BASIS[c.m] + (c.stName ? ": " + c.stName.toLowerCase().replace(/\b\w/g, (x) => x.toUpperCase()) + ", " + c.km + " km away" : "")]);
        return { id: c.id, lngLat: [c.lon, c.lat], val: v == null ? -1 : v, norm: c.p, fcv: f ? f[0] : null, name: c.name, pop: c.pop, badge: v == null ? "n/a" : v + "%", badgeColor: col, badgeText: lum(col) > 0.55 ? "#000" : "#fff",
          title: c.name, sub: [c.region && c.cc !== "GB" ? c.region : "", c.cc].filter(Boolean).join(", ") + (f ? " · normal odds " + c.p + "%" : ""),
          detail: { title: c.name, sub: [c.region, c.cc].filter(Boolean).join(", "), rows, body: '<a class="ext" href="/radar/' + E(c.id) + '">Weather radar</a>' } };
      });
      const sorts = [["Chance", (a, b) => b.val - a.val || b.pop - a.pop], ["A to Z", (a, b) => a.name.localeCompare(b.name)], ["Biggest", (a, b) => b.pop - a.pop]];
      if (s.fc && s.fc.available) sorts.splice(1, 0, ["Change", (a, b) => (b.fcv == null ? -99 : b.fcv - b.norm) - (a.fcv == null ? -99 : a.fcv - a.norm)]);
      ctx.setItems(items, { noun: "cities", label: "White Christmas", empty: "No cities", sorts });
    }
    function bar() {
      if (s.filters) s.filters.remove();
      const fc = s.fc, avail = !!(fc && fc.available), groups = [];
      if (avail) groups.push({ key: "mode", label: "Dot shows", value: s.mode, options: [["fc", "Forecast", { title: "Share of the 31 NOAA GEFS model runs with snow on the ground on Dec 25" }], ["norm", "Normal", { title: "Share of years with at least 1 inch of snow on the ground on Dec 25, 1991-2020" }]], onChange: (v) => { s.mode = v; ctx.store.set("xmas.mode", v); draw(); } });
      s.filters = ctx.filters(groups, { readout: true });
      const first = fc && fc.firstRun ? new Date(fc.firstRun).toLocaleDateString([], { month: "short", day: "numeric" }) : "";
      s.filters.readout(avail ? "Dec 25 forecast · run&nbsp;<b>" + E(dayText(fc.run)) + "</b>" : fc && fc.season && first ? "Normal odds · forecast from&nbsp;<b>" + E(first) + "</b>" : "Normal odds", "At least 1 inch (2.5 cm) of snow on the ground on Dec 25");
    }
    async function load() {
      try {
        const [clim, fc] = await Promise.all([ctx.getJSON("/data/static/white-christmas.json"), ctx.getJSON("/data/gfs/xmas/latest.json").catch(() => null)]);
        s.cities = clim.cities; s.fc = fc;
        ctx.notice(""); bar(); draw();
      } catch (e) { ctx.notice("The odds are not available right now"); }
    }
    load();
    s.refresh = setInterval(load, 1800000);
  },
  off(ctx) {
    const s = ctx.state, map = ctx.map;
    clearInterval(s.refresh); if (s.un) s.un(); if (s.filters) s.filters.remove(); if (s.leg) s.leg.remove();
    ["xmas-labels", "xmas-dots"].forEach((id) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none"); });
  },
});
