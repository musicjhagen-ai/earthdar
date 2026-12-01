/* Earthquakes: USGS worldwide feed. */
Earthdar.register({
  id: "quakes", cat: "hazards", label: "Earthquakes", title: "Live Earthquake Map", kind: "points", help: "Earthquakes colored by depth and sized by magnitude (USGS or EMSC)",
  on(ctx) {
    const map = ctx.map, s = ctx.state;
    s.range = ctx.store.get("q.range", "day"); s.min = ctx.store.get("q.min", "2.5"); s.src = ctx.store.get("q.src", "usgs");
    if (!map.getSource("quakes")) {
      map.addSource("quakes", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: "quakes", type: "circle", source: "quakes", paint: {
        "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "mag"], 0], 1, 3, 3, 6, 5, 14, 7, 30],
        "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "depth"], 0], 0, "#ffd000", 70, "#ff7a00", 300, "#d1001f", 700, "#6a0013"],
        "circle-opacity": 0.8, "circle-stroke-color": "#000", "circle-stroke-width": 1 } });
    }
    map.setLayoutProperty("quakes", "visibility", "visible");
    const root = ctx.dock("quakes");
    root.innerHTML =
      '<div class="tabs" data-g="src"><button data-v="usgs">USGS</button><button data-v="emsc">EMSC</button></div>' +
      '<div class="tabs" data-g="range"><button data-v="hour">Hour</button><button data-v="day">Day</button><button data-v="week">Week</button><button data-v="month">Month</button></div>' +
      '<div class="tabs" data-g="min"><button data-v="all">All</button><button data-v="2.5">M2.5+</button><button data-v="4.5">M4.5+</button></div>' +
      '<div class="readout">--</div>';
    const count = root.querySelector(".readout");
    function marks() { root.querySelectorAll(".tabs").forEach((g) => g.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === s[g.dataset.g])))); }
    async function emsc(s) {
      const ms = { hour: 36e5, day: 864e5, week: 6048e5, month: 2592e6 }[s.range], mm = s.min === "all" ? 0 : s.min;
      const r = await ctx.getJSON("https://www.seismicportal.eu/fdsnws/event/1/query?format=json&limit=1000&orderby=time&minmag=" + mm + "&starttime=" + new Date(Date.now() - ms).toISOString().slice(0, 19));
      const features = r.features.map((f) => ({ type: "Feature", geometry: { type: "Point", coordinates: [f.geometry.coordinates[0], f.geometry.coordinates[1]] },
        properties: { mag: f.properties.mag, place: f.properties.flynn_region, time: Date.parse(f.properties.time), depth: f.properties.depth, tsunami: 0, url: "https://www.emsc-csem.org/Earthquake_information/earthquake.php?id=" + f.properties.source_id } }));
      return { type: "FeatureCollection", count: features.length, features };
    }
    // USGS answers browsers directly (CORS open, cached 60 s), so the quake feed never touches our Worker
    async function usgs(s) {
      const d = await ctx.getJSON("https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/" + s.min + "_" + s.range + ".geojson");
      const features = d.features.map((f) => ({ type: "Feature", id: f.id, geometry: f.geometry,
        properties: { mag: f.properties.mag, place: f.properties.place, time: f.properties.time, depth: f.geometry && f.geometry.coordinates ? f.geometry.coordinates[2] : null, tsunami: f.properties.tsunami || 0, url: f.properties.url } }));
      return { type: "FeatureCollection", count: features.length, features };
    }
    async function load() {
      try {
        const d = s.src === "emsc" ? await emsc(s) : await usgs(s);
        map.getSource("quakes").setData(d);
        count.innerHTML = "<b>" + d.count.toLocaleString() + "</b>&nbsp;quakes"; ctx.notice("");
      } catch (e) { ctx.notice("Earthquakes unavailable"); }
    }
    root.addEventListener("click", (e) => {
      const v = e.target.dataset && e.target.dataset.v; if (!v) return;
      const g = e.target.parentElement.dataset.g; s[g] = v; ctx.store.set("q." + g, v); marks(); load();
    });
    marks(); load();
    s.refresh = setInterval(load, 60000);
    s.un = ctx.pointer("quakes", (e) => {
      const f = e.features[0], p = f.properties, E = ctx.esc;
      ctx.popup(f.geometry.coordinates, "<b>M" + Number(p.mag).toFixed(1) + "</b>" + E(p.place || "") +
        "<div class='m'>" + new Date(p.time).toLocaleString() + "<br>depth " + Math.round(p.depth) + " km" + (Number(p.tsunami) ? "<br>tsunami message issued" : "") + "</div>" +
        (/^https:\/\//.test(p.url || "") ? "<a href='" + E(p.url) + "' target='_blank' rel='noopener'>details</a>" : ""));
    });
  },
  off(ctx) {
    clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un();
    if (ctx.map.getLayer("quakes")) ctx.map.setLayoutProperty("quakes", "visibility", "none");
  },
});
