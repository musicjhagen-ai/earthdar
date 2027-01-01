/* Extremes right now: a live top 10 on the map and in the list (the hottest, coldest, windiest, rainiest and snowiest places, the highest waves, the biggest earthquakes of the week).
   One layer for seven pages (src/seasonal.js): params.kind = hottest | coldest | windiest | rainiest | snowiest | waves | quakes.
   Data: /data/gfs/extremes/latest.json, written every hour by pipeline/extremes/build-extremes.mjs (schema and sources: the top of that file). The same list is also drawn
   as a table under the map (the box <div id="xt"> that build-pages.mjs puts there), so the page reads like a page without the map. Nothing is computed here but units. */
// was there a view in the address when the page OPENED (a shared link)? core.js writes the view into the address as soon as the map loads, so this is read now
var OPENED_WITH_VIEW = typeof window.EARTHDAR_LINK_VIEW === "boolean" ? window.EARTHDAR_LINK_VIEW : /view=/.test(location.hash);
Earthdar.register({
  id: "extremes", cat: "weather", label: "Extremes", title: "Weather Extremes Right Now", kind: "points", help: "The top 10 of the hottest, coldest, windiest, rainiest and snowiest places, the highest waves and the biggest quakes",
  on(ctx) {
    const map = ctx.map, s = ctx.state, E = ctx.esc, kind = (ctx.params && ctx.params.kind) || "hottest";
    const US = /^en-US/i.test(navigator.language || "");
    s.units = ctx.store.get("x.units", US ? "us" : "metric");
    const num = (n, d) => Number(n).toLocaleString(undefined, { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 });
    const F = (c) => c * 9 / 5 + 32;
    const us = () => s.units === "us";
    const fmt = {
      temp: (c) => (us() ? num(F(c)) + " °F" : num(c, 1) + " °C"), tempBoth: (c) => num(c, 1) + " °C · " + num(F(c)) + " °F",
      wind: (ms) => (us() ? num(ms * 2.23694) + " mph" : num(ms * 3.6) + " km/h"), windBoth: (ms) => num(ms * 3.6) + " km/h · " + num(ms * 2.23694) + " mph",
      rain: (mm) => (us() ? num(mm / 25.4, mm < 25 ? 2 : 1) + " in" : num(mm) + " mm"), rainBoth: (mm) => num(mm) + " mm · " + num(mm / 25.4, mm < 25 ? 2 : 1) + " in",
      snow: (cm) => (us() ? num(cm / 2.54) + " in" : num(cm) + " cm"), snowBoth: (cm) => num(cm) + " cm · " + num(cm / 2.54) + " in",
      wave: (m) => (us() ? num(m * 3.28084) + " ft" : num(m, 1) + " m"), waveBoth: (m) => num(m, 1) + " m · " + num(m * 3.28084) + " ft",
      quake: (m) => "M" + Number(m).toFixed(1), quakeBoth: (m) => "Magnitude " + Number(m).toFixed(1),
      len: (m) => (us() ? num(m * 3.28084) + " ft" : num(m) + " m"), km: (k) => (us() ? num(k * 0.621371) + " mi" : num(k) + " km"),
    };
    const day = (iso) => new Date(iso).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
    const ago = (t) => { const m = Math.max(0, Math.round((Date.now() - t) / 60000)); return m < 60 ? m + " min ago" : m < 2880 ? Math.round(m / 60) + " h ago" : Math.round(m / 1440) + " d ago"; };
    const compass = (d) => ["N", "NNE", "NE", "ENE", "E", "ESE", "SE", "SSE", "S", "SSW", "SW", "WSW", "W", "WNW", "NW", "NNW"][Math.round(d / 22.5) % 16];
    const pos = (x) => Math.abs(x.lat).toFixed(2) + (x.lat >= 0 ? "° N, " : "° S, ") + Math.abs(x.lon).toFixed(2) + (x.lon >= 0 ? "° E" : "° W");

    // what each page shows: the lists of the data file, their names, the value format, the colors (weak to strong) and the rows of a detail
    const K = {
      hottest: { sets: [["model", "Forecast model", "NOAA weather model (GFS, 25 km grid), every place on land"], ["observed", "Stations", "Real thermometers at airports and weather stations"]], pick: (d, set) => d.hottest[set], f: "temp", c: ["#ffe08a", "#c4261d"], label: "Hottest",
        rows: (x, set) => (set === "observed" ? [["Measured", fmt.tempBoth(x.v)], x.dew != null ? ["Dew point", fmt.tempBoth(x.dew)] : null, ["Station", x.station + (x.elev != null ? " · " + fmt.len(x.elev) : "")], ["Reported", ago(Date.parse(x.time))]] : [["Model", fmt.tempBoth(x.v)], ["Terrain", fmt.len(x.elev)]]) },
      coldest: { sets: [["model", "Forecast model", "NOAA weather model (GFS, 25 km grid), every place on land"], ["observed", "Stations", "Real thermometers at airports and weather stations"]], pick: (d, set) => d.coldest[set], f: "temp", c: ["#cfe6fb", "#2a3fa8"], label: "Coldest",
        rows: (x, set) => (set === "observed" ? [["Measured", fmt.tempBoth(x.v)], x.dew != null ? ["Dew point", fmt.tempBoth(x.dew)] : null, ["Station", x.station + (x.elev != null ? " · " + fmt.len(x.elev) : "")], ["Reported", ago(Date.parse(x.time))]] : [["Model", fmt.tempBoth(x.v)], ["Terrain", fmt.len(x.elev)]]) },
      windiest: { sets: [["land", "Land", "NOAA forecast model (GFS, 25 km grid) over land"], ["sea", "Sea", "NOAA forecast model (GFS, 25 km grid) over the oceans"], ["observed", "Stations", "Real anemometers: airports, mountains, offshore platforms"]], pick: (d, set) => d.windiest[set], f: "wind", c: ["#c9ecd0", "#0b5a37"], label: "Windiest",
        rows: (x, set) => (set === "observed" ? [["Wind", fmt.windBoth(x.v)], x.gust != null ? ["Gust", fmt.windBoth(x.gust)] : null, ["Station", x.station + (x.elev != null ? " · " + fmt.len(x.elev) : "")], ["Reported", ago(Date.parse(x.time))]] : [["Wind", fmt.windBoth(x.v)], ["Gust", fmt.windBoth(x.gust)]].concat(x.elev != null ? [["Terrain", fmt.len(x.elev)]] : [])) },
      rainiest: { sets: null, pick: (d) => d.rainiest.items, f: "rain", c: ["#c7e8d3", "#0c4a9e"], label: "Rainiest", rows: (x) => [["Rain, next 24 h", fmt.rainBoth(x.rain)], x.snow ? ["Of it snow", fmt.snowBoth(x.snow)] : null] },
      snowiest: { sets: null, pick: (d) => d.snowiest.items, f: "snow", c: ["#dcdcf7", "#3b1a85"], label: "Snowiest", rows: (x) => [["Snow, next 24 h", fmt.snowBoth(x.snow)], ["Water in it", fmt.rainBoth(x.snow)], ["Precipitation", fmt.rainBoth(x.rain)]] },
      waves: { sets: null, pick: (d) => d.waves.items, f: "wave", c: ["#bfe1f5", "#0a3a7a"], label: "Highest waves",
        rows: (x) => [["Significant height", fmt.waveBoth(x.v)], ["Period", x.period + " s"], ["Coming from", compass(x.dir) + " (" + x.dir + "°)"]] },
      quakes: { sets: null, pick: (d) => d.quakes.items, f: "quake", c: ["#ffd000", "#a1000e"], label: "Biggest quakes",
        rows: (x) => [["Magnitude", Number(x.v).toFixed(1)], ["Depth", fmt.km(x.depth)], ["Time", new Date(x.time).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) + " · " + ago(x.time)], ["Tsunami message", x.tsunami ? "Yes" : "No"]] },
    };
    const cfg = K[kind] || K.hottest;
    s.set = cfg.sets ? ctx.store.get("x." + kind + ".set", cfg.sets[0][0]) : null;
    if (cfg.sets && !cfg.sets.some((x) => x[0] === s.set)) s.set = cfg.sets[0][0];

    const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
    const mix = (a, b, t) => { const A = hex(a), B = hex(b); return "#" + A.map((x, i) => Math.round(x + (B[i] - x) * t).toString(16).padStart(2, "0")).join(""); };
    const lum = (h) => { const c = hex(h); return (0.299 * c[0] + 0.587 * c[1] + 0.114 * c[2]) / 255; };
    const quakeColor = (d) => (d < 70 ? "#ffd000" : d < 300 ? "#ff7a00" : d < 700 ? "#d1001f" : "#6a0013");

    s.data = null; s.items = []; s.hadView = OPENED_WITH_VIEW;   // a link that carries its own view is not moved the first time
    const SRC = "extremes", DOTS = "extremes-dots", NUM = "extremes-num", RING = "extremes-ring", VAL = "extremes-val";
    if (!map.getSource(SRC)) {
      map.addSource(SRC, { type: "geojson", data: { type: "FeatureCollection", features: [] } });
      map.addLayer({ id: RING, type: "circle", source: SRC, filter: ["==", ["get", "rank"], 1], paint: { "circle-radius": 21, "circle-opacity": 0, "circle-stroke-color": "#2fb457", "circle-stroke-width": 3 } });
      map.addLayer({ id: DOTS, type: "circle", source: SRC, paint: { "circle-radius": ["case", ["==", ["get", "rank"], 1], 15, 11], "circle-color": ["get", "color"], "circle-opacity": 0.95, "circle-stroke-color": "#000", "circle-stroke-width": 1.5 } });
      map.addLayer({ id: NUM, type: "symbol", source: SRC, layout: { "text-field": ["to-string", ["get", "rank"]], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": true, "text-ignore-placement": true }, paint: { "text-color": ["get", "ink"] } });
      map.addLayer({ id: VAL, type: "symbol", source: SRC, layout: { "text-field": ["get", "value"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-offset": [0, 1.9], "text-anchor": "top", "text-optional": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 2 } });
    }
    [RING, DOTS, NUM, VAL].forEach((id) => map.setLayoutProperty(id, "visibility", "visible"));
    s.un = ctx.pointer(DOTS, (e) => ctx.openItem(e.features[0].properties.id));

    const wrapLon = (x) => ((((x + 180) % 360) + 360) % 360) - 180;   // the map and the list agree on one longitude, whatever the file holds (0..360 or -180..180)
    function current() { return s.data ? (cfg.pick(s.data, s.set) || []) : []; }
    function itemsOf(list) {
      const vs = list.map((x) => x.v), lo = Math.min(...vs), hi = Math.max(...vs), span = hi - lo || 1;
      return list.map((x) => {
        const t = kind === "coldest" || kind === "hottest" ? (kind === "coldest" ? (hi - x.v) / span : (x.v - lo) / span) : (x.v - lo) / span;
        const color = kind === "quakes" ? quakeColor(x.depth || 0) : mix(cfg.c[0], cfg.c[1], Math.max(0, Math.min(1, t)));
        return { x, color, id: kind + ":" + (s.set || "") + ":" + x.rank, value: fmt[cfg.f](x.v) };
      });
    }
    function draw() {
      const list = current(), its = itemsOf(list);
      s.items = its;
      map.getSource(SRC).setData({ type: "FeatureCollection", features: its.map((i) => ({ type: "Feature", geometry: { type: "Point", coordinates: [wrapLon(i.x.lon), i.x.lat] }, properties: { rank: i.x.rank, color: i.color, ink: lum(i.color) > 0.55 ? "#000" : "#fff", value: i.value, id: i.id } })) });
      ctx.setItems(its.map((i) => ({
        id: i.id, lngLat: [wrapLon(i.x.lon), i.x.lat], rank: i.x.rank, badge: i.value, badgeColor: i.color, title: i.x.rank + ". " + i.x.place, sub: i.x.where || (kind === "quakes" ? ago(i.x.time) : ""),
        detail: { title: i.x.place, sub: i.x.where || "", rows: cfg.rows(i.x, s.set).filter(Boolean).concat([["Position", pos(i.x)]]),
          body: kind === "quakes" && i.x.page ? '<a class="ext" href="' + E(i.x.page) + '">Earthquake page</a>' : "",
          link: kind === "quakes" && /^https:\/\//.test(i.x.url || "") ? { href: i.x.url, label: "USGS details" } : null },
      })), { noun: "places", label: cfg.label, empty: "No data right now", sorts: [["Rank", (a, b) => a.rank - b.rank]] });
      legend(list); readout(); table();
    }
    function legend(list) {
      if (s.leg) { s.leg.remove(); s.leg = null; }
      if (!list.length || kind === "quakes") { if (kind === "quakes") s.leg = ctx.legend({ key: "quake-depth", lo: "0 km", hi: "700 km", grad: "linear-gradient(90deg,#ffd000,#ff7a00 10%,#d1001f 43%,#6a0013)" }); return; }
      const vs = list.map((x) => x.v), a = Math.min(...vs), b = Math.max(...vs), rev = kind === "coldest";
      s.leg = ctx.legend({ key: "extremes-" + kind, lo: fmt[cfg.f](rev ? b : a), hi: fmt[cfg.f](rev ? a : b), grad: "linear-gradient(90deg," + cfg.c[0] + "," + cfg.c[1] + ")" });
    }
    function readout() {
      if (!s.filters || !s.data) return;
      const d = s.data, m = d.model || {};
      let t = "";
      if (kind === "quakes") t = "Last 7 days";
      else if (kind === "waves") t = d.waves.at ? "Valid&nbsp;<b>" + E(day(d.waves.at)) + "</b>" : "";
      else if (kind === "rainiest" || kind === "snowiest") t = "<b>" + E(day(m.from)) + "</b>&nbsp;to&nbsp;<b>" + E(day(m.to)) + "</b>";
      else t = s.set === "observed" ? "Last 100 min" : "Valid&nbsp;<b>" + E(day(m.now)) + "</b>";
      s.filters.readout(t, kind === "quakes" ? "Magnitude 4.5 and larger, USGS" : "Times are in your time zone");
    }
    // the same list as a table under the map (and the tabs that choose the source)
    function table() {
      const box = document.getElementById("xt"); if (!box) return;
      const its = s.items, head = '<table class="fc xt-t"><thead><tr><th class="num">#</th><th>Place</th><th class="num">' + E(cfg.label === "Biggest quakes" ? "Magnitude" : "Value") + "</th><th>Details</th></tr></thead><tbody>";
      const det = (x) => (kind === "quakes" ? ago(x.time) + " · " + fmt.km(x.depth) + " deep" : kind === "waves" ? x.period + " s period" : kind === "windiest" ? "gust " + fmt.wind(x.gust != null ? x.gust : x.v) : kind === "rainiest" ? (x.snow ? "snow " + fmt.snow(x.snow) : "") : kind === "snowiest" ? "rain " + fmt.rain(x.rain) : s.set === "observed" ? x.station : x.elev != null ? fmt.len(x.elev) + " terrain" : "");
      const rows = its.map((i) => '<tr><td class="num">' + i.x.rank + "</td><td>" + (i.x.page ? '<a href="' + E(i.x.page) + '">' + E(i.x.place) + "</a>" : E(i.x.place)) + (i.x.where ? '<span class="sub">' + E(i.x.where) + "</span>" : "") + '</td><td class="num"><b>' + E(i.value) + "</b></td><td>" + E(det(i.x)) + "</td></tr>").join("");
      const tabs = cfg.sets ? '<div class="tabs xt-tabs" role="group" aria-label="Source">' + cfg.sets.map((x) => '<button type="button" data-set="' + x[0] + '" aria-pressed="' + (x[0] === s.set) + '" title="' + E(x[2]) + '">' + E(x[1]) + "</button>").join("") + "</div>" : "";
      const note = kind === "quakes" ? "Source: USGS, magnitude 4.5 and larger, last 7 days." : s.set === "observed" ? "Source: NOAA Aviation Weather Center, reports of the last 100 minutes." : kind === "waves" ? "Source: NOAA GFS-Wave model, 0.5 degree grid." : "Source: NOAA GFS model, 0.25 degree grid.";
      box.innerHTML = tabs + (its.length ? head + rows + "</tbody></table>" : '<p class="m">No data right now</p>') + '<p class="xt-note">' + E(note) + (s.data && s.data.generated ? " Updated " + E(day(s.data.generated)) + "." : "") + "</p>";
    }
    const tableClick = (e) => { const b = e.target.closest && e.target.closest("button[data-set]"); if (b) setSet(b.dataset.set); };
    const box = document.getElementById("xt"); if (box) box.addEventListener("click", tableClick);
    s.box = box; s.tableClick = tableClick;

    // the map goes to the number one place and its detail opens (a phone keeps the map clear: the List tab opens the list)
    function pin() {
      const top = s.items[0]; if (!top) return;
      const to = [wrapLon(top.x.lon), top.x.lat];
      if (!(s.hadView && !s.pinned)) {
        map.flyTo({ center: to, zoom: kind === "waves" || (kind === "windiest" && s.set === "sea") ? 2.6 : 3.4, duration: 1400 });
        // a fly that something else interrupts (the page's own opening view arriving late) leaves the map somewhere else than the popup: land on the place
        map.once("moveend", () => { const c = map.getCenter(); if (Math.abs(wrapLon(c.lng - to[0])) > 8 || Math.abs(c.lat - to[1]) > 8) map.jumpTo({ center: to }); });
      }
      s.pinned = true;
      if (window.innerWidth > 900) ctx.openItem(top.id, { move: false });
    }
    function setSet(v) { s.set = v; ctx.store.set("x." + kind + ".set", v); if (s.filters) s.filters.set("set", v); ctx.panel.close(); ctx.unmark(); draw(); pin(); }
    const groups = [];
    if (cfg.sets) groups.push({ key: "set", label: "Source", value: s.set, options: cfg.sets.map((x) => [x[0], x[1], { title: x[2] }]), onChange: (v) => setSet(v) });
    groups.push({ key: "units", label: "Units", value: s.units, options: [["metric", "Metric"], ["us", "US"]], onChange: (v) => { s.units = v; ctx.store.set("x.units", v); const k = ctx.panel.isOpen() && ctx.panel.key(); draw(); if (k) ctx.openItem(k, { move: false }); } });
    s.filters = ctx.filters(groups, { readout: true });

    let first = true;
    async function load() {
      try {
        s.data = await ctx.getJSON("/data/gfs/extremes/latest.json");
        ctx.notice("");
        draw();
        if (first) {
          first = false;
          pin();
        }
      } catch (e) {
        ctx.notice("The list is not available right now");
        const b = document.getElementById("xt"); if (b && !s.items.length) b.innerHTML = '<p class="m">The list is not available right now</p>';
      }
    }
    load();
    s.refresh = setInterval(load, 600000);
  },
  off(ctx) {
    const s = ctx.state, map = ctx.map;
    clearInterval(s.refresh); if (s.un) s.un();
    if (s.box && s.tableClick) s.box.removeEventListener("click", s.tableClick);
    if (s.filters) s.filters.remove(); if (s.leg) s.leg.remove();
    ["extremes-val", "extremes-num", "extremes-dots", "extremes-ring"].forEach((id) => { if (map.getLayer(id)) map.setLayoutProperty(id, "visibility", "none"); });
  },
});
