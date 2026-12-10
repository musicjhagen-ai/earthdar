/* Space layers, part 2: rocket launches (Launch Library 2, read straight from the browser), sun and moon times for any clicked place (astronomy-engine, MIT),
   solar eclipse paths (NASA GSFC, F. Espenak) and meteor showers (IMO table). The first four layers of space.js (aurora, day and night, satellites) are untouched. */
(function () {
  "use strict";
  const empty = () => ({ type: "FeatureCollection", features: [] });
  const RAD = Math.PI / 180;
  const ASTRO = { url: "https://cdn.jsdelivr.net/npm/astronomy-engine@2.1.19/astronomy.browser.min.js", sri: "sha384-LTVHvxfbG3XHla4Lu0C0s9U18B2sBOuzJIeOoVHm2t05SOOORvMbBMEVjXrGau9g" };
  function ensure(map, id, layers, before) {
    if (map.getSource(id)) return;
    map.addSource(id, { type: "geojson", data: empty() });
    layers.forEach((l) => map.addLayer(Object.assign({ source: id }, l), before));
  }
  function show(map, ids, on) { ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); }); }
  const link = (E, u, t) => (/^https:\/\//.test(u || "") ? "<a href='" + E(u) + "' target='_blank' rel='noopener'>" + (t || "Details") + "</a>" : "");
  const pad = (n) => String(n).padStart(2, "0");
  const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

  /* astronomy-engine, loaded once, pinned with an integrity hash */
  function loadAstro() {
    if (window.Astronomy) return Promise.resolve();
    return window.__earthdarAstro || (window.__earthdarAstro = new Promise((res, rej) => {
      const s = document.createElement("script");
      s.src = ASTRO.url; s.integrity = ASTRO.sri; s.crossOrigin = "anonymous"; s.onload = () => res(); s.onerror = () => { window.__earthdarAstro = null; rej(new Error("astronomy-engine failed to load")); };
      document.head.appendChild(s);
    }));
  }

  /* time zone of a place: the Time Zones file (timezone-boundary-builder, ODbL) is loaded on the first click, then the zone is a point-in-polygon lookup. */
  const TZ = window.EarthdarTZ || (window.EarthdarTZ = (function () {
    let data = null, prom = null;
    const bbox = (g) => { let w = 181, s = 91, e = -181, n = -91; (g.type === "Polygon" ? [g.coordinates] : g.coordinates).forEach((p) => p[0].forEach((c) => { if (c[0] < w) w = c[0]; if (c[0] > e) e = c[0]; if (c[1] < s) s = c[1]; if (c[1] > n) n = c[1]; })); return [w, s, e, n]; };
    const inRing = (x, y, r) => { let o = false; for (let i = 0, j = r.length - 1; i < r.length; j = i++) { if ((r[i][1] > y) !== (r[j][1] > y) && x < ((r[j][0] - r[i][0]) * (y - r[i][1])) / (r[j][1] - r[i][1]) + r[i][0]) o = !o; } return o; };
    return {
      load() { return prom || (prom = fetch("/data/static/timezones.json").then((r) => r.json()).then((d) => { d.features.forEach((f) => { f._bb = bbox(f.geometry); }); data = d; return d; }).catch(() => { prom = null; return null; })); },
      at(lng, lat) {
        if (!data) return null;
        lng = ((lng + 540) % 360) - 180;
        for (const f of data.features) {
          const b = f._bb; if (lng < b[0] || lng > b[2] || lat < b[1] || lat > b[3]) continue;
          for (const p of f.geometry.type === "Polygon" ? [f.geometry.coordinates] : f.geometry.coordinates) if (inRing(lng, lat, p[0]) && !p.slice(1).some((h) => inRing(lng, lat, h))) return f.properties.tzid;
        }
        return null;
      },
    };
  })());
  // a zone name that always works: the looked-up one, else the nominal zone of the longitude
  const zoneOf = (lng, lat) => TZ.at(lng, lat) || (() => { const n = Math.round((((lng + 540) % 360) - 180) / 15); return n === 0 ? "UTC" : "Etc/GMT" + (n > 0 ? "-" + n : "+" + -n); })();
  function offsetMs(tz, ms) {
    const p = {};
    new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(new Date(ms)).forEach((x) => { p[x.type] = x.value; });
    return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) - Math.floor(ms / 1000) * 1000;
  }
  const utcLabel = (tz, ms) => { const m = Math.round(offsetMs(tz, ms) / 60000), a = Math.abs(m); return "UTC" + (m < 0 ? "-" : "+") + Math.floor(a / 60) + (a % 60 ? ":" + pad(a % 60) : ""); };
  const hhmm = (date, tz) => (date ? date.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit", hour12: false, timeZone: tz }) : "--");

  /* ---------- rocket launches: Launch Library 2 (The Space Devs), 15 anonymous requests per hour per visitor; one request per 30 minutes, kept in localStorage ---------- */
  const LL2 = "https://ll.thespacedevs.com/2.3.0/launches/upcoming/?limit=30&mode=normal";
  const STATUS = { Go: "#2fb457", Success: "#2fb457", TBC: "#ffd43b", TBD: "#adb5bd", Hold: "#e03131", Failure: "#e03131", Partial: "#f59f00" };
  function slim(r) {
    const p = r.pad || {};
    return { id: r.id, name: r.name, slug: r.slug, net: r.net, prec: r.net_precision && r.net_precision.abbrev, st: r.status && r.status.abbrev, stName: r.status && r.status.name, ws: r.window_start, we: r.window_end,
      lsp: r.launch_service_provider && r.launch_service_provider.name, rocket: r.rocket && r.rocket.configuration && r.rocket.configuration.full_name,
      mission: r.mission && r.mission.name, orbit: r.mission && r.mission.orbit && r.mission.orbit.abbrev, live: !!r.webcast_live,
      pad: p.name, loc: p.location && p.location.name, lat: p.latitude == null ? null : Number(p.latitude), lon: p.longitude == null ? null : Number(p.longitude) };
  }
  async function launchData(ctx) {
    let saved = null;
    try { saved = JSON.parse(ctx.store.get("ll2", "null")); } catch (e) { /* none */ }
    if (saved && Date.now() - saved.t < 30 * 60000) return { rows: saved.rows, stale: false };
    try {
      const d = await ctx.getJSON(LL2), rows = d.results.map(slim);
      ctx.store.set("ll2", JSON.stringify({ t: Date.now(), rows }));
      return { rows, stale: false };
    } catch (e) {
      if (saved) return { rows: saved.rows, stale: true };
      throw e;
    }
  }
  const countdown = (ms) => {
    const neg = ms < 0, a = Math.abs(ms) / 1000, d = Math.floor(a / 86400), h = Math.floor((a % 86400) / 3600), m = Math.floor((a % 3600) / 60), s = Math.floor(a % 60);
    return "T" + (neg ? "+" : "-") + (d ? d + "d " : "") + pad(h) + ":" + pad(m) + ":" + pad(s);
  };
  const PROVIDERS = [["all", "All"], ["SpaceX", "SpaceX"], ["NASA", "NASA"], ["Rocket Lab", "Rocket Lab"], ["ULA", "ULA"], ["China", "China"], ["Europe", "Europe"], ["Other", "Other"]];
  function providerOf(name) {
    const n = String(name || "");
    if (/spacex/i.test(n)) return "SpaceX"; if (/national aeronautics|nasa/i.test(n)) return "NASA"; if (/rocket lab/i.test(n)) return "Rocket Lab"; if (/united launch/i.test(n)) return "ULA";
    if (/china|casc|casic|landspace|galactic energy|i-space|expace|orienspace/i.test(n)) return "China"; if (/arianespace|european space|avio|isar aerospace|rfa|ariane/i.test(n)) return "Europe";
    return "Other";
  }
  Earthdar.register({
    id: "launches", cat: "space", label: "Rocket Launches", title: "Rocket Launches and Launch Pads", kind: "points", help: "Upcoming rocket launches with a live countdown (Launch Library 2, The Space Devs)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      ensure(map, "launch-pads", [
        { id: "launch-halo", type: "circle", filter: ["==", ["get", "soon"], 1], paint: { "circle-radius": 20, "circle-color": ["get", "color"], "circle-opacity": 0.3, "circle-stroke-color": "#000", "circle-stroke-width": 1 } },
        { id: "launch-pads", type: "circle", paint: { "circle-radius": ["interpolate", ["linear"], ["get", "n"], 1, 8, 6, 13], "circle-color": ["get", "color"], "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
      ]);
      show(map, ["launch-halo", "launch-pads"], true);
      s.prov = "all";
      const bar = ctx.filters([{ key: "prov", label: "Launch provider", options: PROVIDERS, value: "all", onChange(v) { s.prov = v; render(); put(); } }], { readout: true }); s.bar = bar;
      let rows = [], list = [];
      const shown = () => (s.prov === "all" ? list : list.filter((r) => providerOf(r.lsp) === s.prov));
      const SORTS = [["Soonest", (a, b) => (a.time < Date.now() - 36e5) - (b.time < Date.now() - 36e5) || a.time - b.time], ["Latest", (a, b) => b.time - a.time]];   // upcoming first, the launches of the last hours after them
      const put = () => ctx.setItems(shown().map(item), { noun: "launches", empty: "No launches listed", sorts: SORTS });
      const when = (r) => Date.parse(r.net);
      const coarse = (ms) => { const neg = ms < 0, a = Math.abs(ms) / 1000, d = Math.floor(a / 86400), h = Math.floor((a % 86400) / 3600), m = Math.floor((a % 3600) / 60); return "T" + (neg ? "+" : "-") + (d ? d + "d " + h + "h" : h ? h + "h " + m + "m" : m + "m"); };
      const stamp = (r) => new Date(r.net).toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      const render = () => {
        const feats = {};
        shown().forEach((r) => { const k = r.lat + "," + r.lon; (feats[k] = feats[k] || { r: [], lat: r.lat, lon: r.lon }).r.push(r); });
        const out = Object.values(feats).map((g) => { const first = g.r[0], soon = g.r.some((r) => when(r) - Date.now() < 864e5 && when(r) - Date.now() > -432e5);
          return { type: "Feature", geometry: { type: "Point", coordinates: [g.lon, g.lat] }, properties: { color: STATUS[first.st] || "#adb5bd", n: g.r.length, soon: soon ? 1 : 0, pad: first.pad, loc: first.loc, ids: g.r.map((r) => r.id).join(",") } }; });
        map.getSource("launch-pads").setData({ type: "FeatureCollection", features: out });
      };
      // the next launch and its countdown, live, in the bar
      const tick = () => {
        const r = list.find((x) => when(x) > Date.now() - 36e5) || list[0], cut = window.innerWidth < 500 ? 18 : 34;
        bar.readout(r ? "<b>" + E(r.name.length > cut ? r.name.slice(0, cut - 1) + "…" : r.name) + "</b>&nbsp;" + countdown(when(r) - Date.now()) : "No launches");
      };
      const item = (r) => ({
        id: r.id, lngLat: [r.lon, r.lat], time: when(r), badge: r.st || "TBD", badgeColor: STATUS[r.st] || "#adb5bd", title: r.name, sub: coarse(when(r) - Date.now()) + " · " + stamp(r),
        detail: () => ({
          title: r.name, sub: [r.lsp, r.rocket].filter(Boolean).join(" · "), link: /^https:\/\//.test("https://spacelaunchnow.me/launch/" + r.slug) ? { href: "https://spacelaunchnow.me/launch/" + r.slug, label: "Launch page" } : null,
          rows: [["Provider", r.lsp || ""], ["Countdown", countdown(when(r) - Date.now())], ["Launch", stamp(r) + (r.prec && r.prec !== "MIN" && r.prec !== "SEC" ? " (" + r.prec + ")" : "")], ["Status", r.stName || r.st || ""], ["Pad", r.pad || ""], ["Location", r.loc || ""],
              ["Orbit", r.orbit && r.orbit !== "N/A" ? r.orbit : ""], ["Mission", r.mission && r.mission !== r.name ? r.mission : ""]].filter((x) => x[1]),
        }),
      });
      const refresh = async () => {
        try {
          const d = await launchData(ctx); if (!ctx.isOn()) return;
          rows = d.rows; ctx.notice(d.stale ? "Showing the saved launch list" : "");
          const cut = Date.now() - 12 * 36e5;
          list = rows.filter((r) => r.lat != null && r.lon != null && when(r) > cut).sort((a, b) => when(a) - when(b));
          render(); tick();
          put();
        } catch (e) { ctx.notice("Launch list unavailable"); }
      };
      await refresh();
      s.t = setInterval(tick, 1000); s.r = setInterval(refresh, 30 * 60000); s.soon = setInterval(() => { render(); if (list.length) put(); }, 60000);
      s.un = ctx.pointer("launch-pads", (e) => {
        const p = e.features[0].properties, ids = p.ids.split(","), here = list.filter((r) => ids.includes(r.id) && (s.prov === "all" || providerOf(r.lsp) === s.prov));
        if (here.length === 1) return ctx.openItem(here[0].id);
        const node = document.createElement("div");
        node.innerHTML = '<div class="rows">' + here.map((r) => '<button type="button" class="row" data-id="' + E(r.id) + '"><i class="badge" style="background:' + E(STATUS[r.st] || "#adb5bd") + '">' + E(r.st || "TBD") + '</i><span class="t">' + E(r.name) + '</span><span class="s">' + E(coarse(when(r) - Date.now()) + " · " + stamp(r)) + "</span></button>").join("") + "</div>";
        node.onclick = (ev) => { const b = ev.target.closest(".row"); if (b) ctx.openItem(b.dataset.id); };
        ctx.panel.open({ title: p.pad || "Launch pad", node, lngLat: e.features[0].geometry.coordinates });
      });
    },
    off(ctx) { const s = ctx.state; clearInterval(s.t); clearInterval(s.r); clearInterval(s.soon); if (s.un) s.un(); if (s.bar) s.bar.remove(); show(ctx.map, ["launch-halo", "launch-pads"], false); },
  });

  /* ---------- Sun and Moon: click any place ---------- */
  const PHASES = ["New moon", "Waxing crescent", "First quarter", "Waxing gibbous", "Full moon", "Waning gibbous", "Last quarter", "Waning crescent"];
  const phaseName = (deg) => PHASES[Math.round(deg / 45) % 8];
  function sunMoonRows(lat, lon, day, tz) {
    const A = Astronomy, obs = new A.Observer(lat, lon, 0), noon = Date.UTC(day.y, day.m, day.d, 12);
    const start = new Date(Date.UTC(day.y, day.m, day.d) - offsetMs(tz, noon));
    const ev = (fn) => { try { const r = fn(); return r ? r.date || r.time.date : null; } catch (e) { return null; } };
    const altAt = (body, date) => { const q = A.Equator(body, date, obs, true, true); return A.Horizon(date, obs, q.ra, q.dec, "normal").altitude; };
    const up = (body, dir, alt) => ev(() => A.SearchAltitude(body, obs, dir, start, 1, alt));
    const rise = ev(() => A.SearchRiseSet(A.Body.Sun, obs, +1, start, 1)), set = ev(() => A.SearchRiseSet(A.Body.Sun, obs, -1, start, 1));
    const noonT = ev(() => A.SearchHourAngle(A.Body.Sun, obs, 0, start, +1));
    const rows = [["Dawn", up(A.Body.Sun, +1, -6)], ["Sunrise", rise], ["Golden hour ends", up(A.Body.Sun, +1, 6)], ["Solar noon", noonT], ["Golden hour starts", up(A.Body.Sun, -1, 6)], ["Sunset", set], ["Dusk", up(A.Body.Sun, -1, -6)],
      ["Moonrise", ev(() => A.SearchRiseSet(A.Body.Moon, obs, +1, start, 1))], ["Moonset", ev(() => A.SearchRiseSet(A.Body.Moon, obs, -1, start, 1))]];
    let note = "";
    if (!rise && !set) note = altAt(A.Body.Sun, noonT || new Date(noon)) > 0 ? "The Sun does not set" : "The Sun does not rise";
    const mid = new Date(noon - offsetMs(tz, noon)), ph = A.MoonPhase(mid), il = A.Illumination(A.Body.Moon, mid).phase_fraction;
    const full = A.SearchMoonPhase(180, mid, 40), nw = A.SearchMoonPhase(0, mid, 40), dm = (t) => (t ? t.date.toLocaleDateString([], { month: "short", day: "numeric", timeZone: tz }) : "--");
    return rows.map((r) => [r[0], hhmm(r[1], tz)]).concat(note ? [["Note", note]] : [], [["Moon", Math.round(il * 100) + "% · " + phaseName(ph)], ["Full moon", dm(full)], ["New moon", dm(nw)]]);
  }
  function subPoint(body, date) {
    const A = Astronomy, t = A.MakeTime(date), v = A.GeoVector(body, t, true), q = A.EquatorFromVector(A.RotateVector(A.Rotation_EQJ_EQD(t), v));
    let lon = q.ra * 15 - A.SiderealTime(t) * 15; lon = ((lon + 540) % 360) - 180;
    return [lon, q.dec];
  }
  Earthdar.register({
    id: "sunmoon", cat: "space", label: "Sun and Moon", title: "Sun and Moon Times for Any Place", kind: "overlay", help: "Click a place for sunrise, sunset, golden hour, moonrise, moonset and the moon phase",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      ensure(map, "sunmoon", [
        { id: "sunmoon-moon", type: "circle", filter: ["==", ["get", "k"], "moon"], paint: { "circle-radius": 9, "circle-color": "#f1f3f5", "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
        { id: "sunmoon-sun", type: "circle", filter: ["==", ["get", "k"], "sun"], paint: { "circle-radius": 10, "circle-color": "#ffd43b", "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
      ]);
      show(map, ["sunmoon-moon", "sunmoon-sun"], true);
      const sameDay = () => s.day.toDateString() === new Date().toDateString();
      s.day = new Date(); s.day.setHours(12, 0, 0, 0);
      s.pick = null;
      const bar = ctx.filters([{ key: "day", label: "Day", value: "0", options: [["-1", "Previous"], ["0", "Today"], ["1", "Next"]], onChange: (v) => {
        if (v === "0") { s.day = new Date(); s.day.setHours(12, 0, 0, 0); } else s.day = new Date(s.day.getTime() + Number(v) * 864e5);
        bar.set("day", sameDay() ? "0" : ""); syncDate(); paintMap(); showPick();
      } }], { readout: true });
      s.bar = bar;
      // a date picker beside Previous / Today / Next
      if (!document.getElementById("sm-date-css")) { const st = document.createElement("style"); st.id = "sm-date-css"; st.textContent = ".sm-date{min-height:47px;border:0;border-left:1px solid var(--ink);border-radius:0;background:var(--paper);color:var(--ink);font:700 .85rem/1 var(--font-head,inherit);padding:0 10px}"; document.head.appendChild(st); }
      const dateIn = document.createElement("input"); dateIn.type = "date"; dateIn.className = "sm-date"; dateIn.title = "Pick a date"; dateIn.setAttribute("aria-label", "Date");
      const ymd = (d) => d.getFullYear() + "-" + pad(d.getMonth() + 1) + "-" + pad(d.getDate());
      const syncDate = () => { dateIn.value = ymd(s.day); };
      bar.el.insertBefore(dateIn, bar.el.querySelector(".readout")); syncDate();
      dateIn.addEventListener("change", () => {
        const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateIn.value); if (!m) return;
        s.day = new Date(+m[1], +m[2] - 1, +m[3], 12); bar.set("day", sameDay() ? "0" : ""); paintMap(); showPick();
      });
      await loadAstro().catch(() => ctx.notice("Sun and Moon math failed to load"));
      if (!window.Astronomy || !ctx.isOn()) return;
      const dayOf = () => ({ y: s.day.getFullYear(), m: s.day.getMonth(), d: s.day.getDate() });
      const feats = () => {
        const now = new Date(), f = [["sun", subPoint(Astronomy.Body.Sun, now)], ["moon", subPoint(Astronomy.Body.Moon, now)]].map((x) => ({ type: "Feature", geometry: { type: "Point", coordinates: x[1] }, properties: { k: x[0] } }));
        return { type: "FeatureCollection", features: f };
      };
      const moonNow = () => { const m = sameDay() ? new Date() : new Date(s.day), il = Astronomy.Illumination(Astronomy.Body.Moon, m).phase_fraction; bar.readout((sameDay() ? "" : E(s.day.toLocaleDateString([], { month: "short", day: "numeric", year: "numeric" })) + " · ") + "Moon <b>" + Math.round(il * 100) + "%</b> · " + phaseName(Astronomy.MoonPhase(m))); };
      const paintMap = () => { map.getSource("sunmoon").setData(feats()); moonNow(); };
      const showPick = async () => {
        if (!s.pick) return;
        await TZ.load();
        const [lng, lat] = s.pick, tz = zoneOf(lng, lat), noon = Date.UTC(dayOf().y, dayOf().m, dayOf().d, 12);
        let rows;
        try { rows = sunMoonRows(lat, lng, dayOf(), tz); } catch (e) { rows = [["Result", "None for this place"]]; }
        ctx.detail({ lngLat: [lng, lat], fly: false, onClose: () => { s.pick = null; }, title: Math.abs(lat).toFixed(2) + (lat >= 0 ? "° N, " : "° S, ") + Math.abs(lng).toFixed(2) + (lng >= 0 ? "° E" : "° W"), sub: s.day.toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" }) + " · " + utcLabel(tz, noon), rows });
      };
      s.click = (e) => { s.pick = [e.lngLat.lng, e.lngLat.lat]; showPick(); };
      map.on("click", s.click);
      paintMap(); s.t = setInterval(paintMap, 30000);
      TZ.load();   // fetched in the background so that the first click is quick
      // the page does not open empty: on a wide screen the times of the middle of the map are shown until a place is clicked
      if (!ctx.params.noPick && !window.matchMedia("(max-width: 640px)").matches) { const c = map.getCenter(); s.pick = [c.lng, c.lat]; showPick(); }
    },
    off(ctx) { const s = ctx.state; clearInterval(s.t); if (s.bar) s.bar.remove(); if (s.click) ctx.map.off("click", s.click); show(ctx.map, ["sunmoon-moon", "sunmoon-sun"], false); },
  });

  /* ---------- eclipse paths: NASA GSFC / Fred Espenak ---------- */
  const KIND = { total: "Total", annular: "Annular", partial: "Partial", hybrid: "Hybrid" };
  Earthdar.register({
    id: "eclipses", cat: "space", label: "Eclipse Paths", title: "Solar Eclipse Paths", kind: "overlay", help: "Paths of upcoming total and annular solar eclipses; click a place to see if you would see it (predictions by Fred Espenak, NASA GSFC)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      ensure(map, "eclipses", [
        { id: "ecl-band", type: "fill", filter: ["==", ["get", "g"], "band"], paint: { "fill-color": ["case", ["==", ["get", "k"], "annular"], "#f76707", "#7048e8"], "fill-opacity": ["case", ["==", ["get", "sel"], 1], 0.55, 0.16] } },
        { id: "ecl-line", type: "line", filter: ["==", ["get", "g"], "line"], paint: { "line-color": "#000", "line-width": ["case", ["==", ["get", "sel"], 1], 2.2, 0.8], "line-opacity": ["case", ["==", ["get", "sel"], 1], 1, 0.5] } },
        { id: "ecl-pt", type: "circle", filter: ["==", ["get", "g"], "pt"], paint: { "circle-radius": ["case", ["==", ["get", "sel"], 1], 9, 5], "circle-color": ["case", ["==", ["get", "sel"], 1], "#2fb457", "#fff"], "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
      ], ctx.firstSymbol());
      show(map, ["ecl-band", "ecl-line", "ecl-pt"], true);
      const bar = ctx.filters([{ key: "step", label: "Eclipse", value: "", options: [["-1", "Previous"], ["1", "Next"]], onChange: (v) => { bar.set("step", ""); select((s.i + Number(v) + s.list.length) % s.list.length); } }], { readout: true });
      s.bar = bar; bar.readout("--");
      s.legend = ctx.legend({ key: "eclipse-kind", lo: "Total", hi: "Partial", draw(cv) {   // three swatches with their names: total, annular, partial
        cv.width = 150; cv.height = 12; const g = cv.getContext("2d");
        [["Total", "#7048e8", "#fff", 0, 48], ["Annular", "#f76707", "#000", 48, 56], ["Partial", "#adb5bd", "#000", 104, 46]].forEach((x) => { g.fillStyle = x[1]; g.fillRect(x[3], 0, x[4], 12); g.fillStyle = x[2]; g.font = "700 9px sans-serif"; g.textAlign = "center"; g.textBaseline = "middle"; g.fillText(x[0], x[3] + x[4] / 2, 6.5); });
      } });
      const d = await ctx.getJSON("/data/static/eclipses.json");
      if (!ctx.isOn()) return;
      // an event page (/solar-eclipses/<date>) opens its own eclipse (params.id), also after it has passed
      const pid = ctx.params.id, list = d.eclipses.filter((x) => Date.parse(x.peak) > Date.now() - 864e5 || x.id === pid);
      s.list = list;
      s.i = Math.max(0, pid && list.some((x) => x.id === pid) ? list.findIndex((x) => x.id === pid) : list.findIndex((x) => x.path));
      const when = (x) => new Date(x.peak).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });
      const draw = () => {
        const f = [];
        list.forEach((x, n) => {
          const sel = n === s.i ? 1 : 0, base = { k: x.kind, sel, i: n };
          f.push({ type: "Feature", geometry: { type: "Point", coordinates: [x.lon, x.lat] }, properties: Object.assign({ g: "pt" }, base) });
          if (!x.path) return;
          x.path.band.forEach((p) => f.push({ type: "Feature", geometry: { type: "Polygon", coordinates: p }, properties: Object.assign({ g: "band" }, base) }));
          x.path.center.forEach((l) => f.push({ type: "Feature", geometry: { type: "LineString", coordinates: l }, properties: Object.assign({ g: "line" }, base) }));
        });
        map.getSource("eclipses").setData({ type: "FeatureCollection", features: f });
        const x = list[s.i];
        bar.readout(x ? "<b>" + E(when(x)) + "</b> · " + E(KIND[x.kind] || x.kind) + (x.durationSec ? " · " + Math.floor(x.durationSec / 60) + "m " + pad(x.durationSec % 60) + "s · " + Math.round(x.widthKm) + " km wide" : "") : "No eclipses");
      };
      const COLOR = { total: "#7048e8", annular: "#f76707", partial: "#adb5bd", hybrid: "#2fb457" };
      const select = (i) => { s.i = i; draw(); fly(); };
      const item = (x, n) => ({
        id: String(n), lngLat: [x.lon, x.lat], time: Date.parse(x.peak), badge: (KIND[x.kind] || x.kind).charAt(0), badgeColor: COLOR[x.kind] || "#adb5bd", title: when(x), sub: (KIND[x.kind] || x.kind) + (x.durationSec ? " · " + Math.floor(x.durationSec / 60) + "m " + pad(x.durationSec % 60) + "s" : ""),
        detail: () => {
          select(n);
          return {
            fly: false,   // the eclipse flies to its own path
            title: when(x), sub: (KIND[x.kind] || x.kind) + " solar eclipse",
            rows: [["Type", KIND[x.kind] || x.kind], ["Greatest", new Date(x.peak).toLocaleTimeString([], { hour: "numeric", minute: "2-digit", timeZone: "UTC" }) + " UTC"], ["Place", Math.abs(x.lat).toFixed(1) + "° " + (x.lat >= 0 ? "N" : "S") + ", " + Math.abs(x.lon).toFixed(1) + "° " + (x.lon >= 0 ? "E" : "W")],
            ["Sun covered", Math.round((x.obscuration || 0) * 100) + "%"]].concat(x.durationSec ? [["Duration", Math.floor(x.durationSec / 60) + "m " + pad(x.durationSec % 60) + "s"], ["Path width", Math.round(x.widthKm) + " km (" + Math.round(x.widthKm * 0.621371) + " mi)"]] : [["Path", "Partial only"]]),
          };
        },
      });
      const fly = () => { const x = list[s.i]; if (!x) return; const c = x.path ? x.path.center[Math.floor(x.path.center.length / 2)] : null, mid = c ? c[Math.floor(c.length / 2)] : [x.lon, x.lat]; map.flyTo({ center: mid, zoom: Math.min(map.getZoom(), 2.2) }); };
      draw();
      ctx.setItems(list.map(item), { noun: "eclipses", empty: "No eclipses listed", sorts: [["Soonest", (a, b) => a.time - b.time], ["Latest", (a, b) => b.time - a.time]] });
      s.click = async (e) => {
        const x = list[s.i]; if (!x) return;
        try { await loadAstro(); } catch (err) { return; }
        await TZ.load();
        const lat = e.lngLat.lat, lng = e.lngLat.lng, tz = zoneOf(lng, lat), obs = new Astronomy.Observer(lat, lng, 0), peak = Date.parse(x.peak);
        let info = null;
        try { info = Astronomy.SearchLocalSolarEclipse(new Date(peak - 2 * 864e5), obs); } catch (err) { /* none */ }
        const place = Math.abs(lat).toFixed(2) + (lat >= 0 ? "° N, " : "° S, ") + Math.abs(lng).toFixed(2) + (lng >= 0 ? "° E" : "° W"), show = (o) => ctx.detail(Object.assign({ lngLat: [lng, lat], fly: false }, o));
        if (!info || Math.abs(info.peak.time.date.getTime() - peak) > 864e5) show({ title: "No eclipse here", sub: when(x) + " · " + place, rows: [["Eclipse", (KIND[x.kind] || x.kind) + ", " + when(x)]] });
        else {
          const ph = info.peak, hh = (ev) => (ev ? hhmm(ev.time.date, tz) : "--"), up = ph.altitude > 0;
          show({ title: up ? (KIND[String(info.kind).toLowerCase()] || info.kind) + " eclipse" : "Sun below the horizon", sub: when(x) + " · " + utcLabel(tz, peak) + " · " + place,
            rows: [["Sun covered", Math.round(info.obscuration * 100) + "%"], ["Starts", hh(info.partial_begin)], ["Greatest", hhmm(ph.time.date, tz)], ["Ends", hh(info.partial_end)]].concat(info.total_begin ? [[x.kind === "total" ? "Totality" : "Central", hh(info.total_begin) + " to " + hh(info.total_end)]] : [], [["Sun height", Math.round(ph.altitude) + "°"]]) });
        }
      };
      map.on("click", s.click);
      if (list[s.i] && list[s.i].path) fly();
    },
    off(ctx) { const s = ctx.state; if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove(); if (s.click) ctx.map.off("click", s.click); show(ctx.map, ["ecl-band", "ecl-line", "ecl-pt"], false); },
  });

  /* ---------- meteor showers: IMO table, radiant visibility by latitude ---------- */
  const MM = (md) => { const a = md.split("-"); return MON[Number(a[0]) - 1] + " " + Number(a[1]); };
  Earthdar.register({
    id: "meteors", cat: "space", label: "Meteor Showers", title: "Meteor Showers and Where to See Them", kind: "overlay", help: "Meteor showers with their peak, hourly rate and the latitudes where the radiant climbs high (IMO)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      ensure(map, "meteors", [
        { id: "met-low", type: "fill", filter: ["==", ["get", "q"], 0], paint: { "fill-color": "#2fb457", "fill-opacity": 0.14 } },
        { id: "met-good", type: "fill", filter: ["==", ["get", "q"], 1], paint: { "fill-color": "#2fb457", "fill-opacity": 0.2 } },
        { id: "met-best", type: "fill", filter: ["==", ["get", "q"], 2], paint: { "fill-color": "#2fb457", "fill-opacity": 0.28 } },
      ], ctx.firstSymbol());
      show(map, ["met-low", "met-good", "met-best"], true);
      s.legend = ctx.legend({ key: "meteor-radiant", lo: "Low", hi: "High", grad: "linear-gradient(90deg,#d7efdf,#8fd6a6,#2fb457)" });
      const d = await ctx.getJSON("/data/static/meteors.json");
      if (!ctx.isOn()) return;
      try { await loadAstro(); } catch (e) { ctx.notice("Sun and Moon math failed to load"); }
      const now = Date.now(), y = new Date().getUTCFullYear();
      const peakOf = (sh) => { const a = Date.parse(sh.peaks[y]), b = sh.peaks[y + 1] ? Date.parse(sh.peaks[y + 1]) : a; return a > now - 3 * 864e5 ? a : b; };
      // the five showers coming up next (a shower within 3 days after its peak still counts)
      const everyShower = d.showers.map((sh) => Object.assign({ peak: peakOf(sh) }, sh)).filter((sh) => isFinite(sh.peak)).sort((a, b) => a.peak - b.peak);
      s.scope = ctx.store.get("meteor.scope", "next") === "all" ? "all" : "next";
      const pickList = () => (s.scope === "all" ? everyShower.slice() : everyShower.filter((sh) => sh.zhr >= 10 || sh.code === "GEM").slice(0, 5));
      let list = pickList();
      // an event page (/meteor-showers/perseids-2027) opens one shower on the peak of one year (params.code, params.year), also a past one
      const ev = ctx.params.code && d.showers.find((x) => x.code === ctx.params.code), evPeak = ev && ev.peaks[ctx.params.year] ? Date.parse(ev.peaks[ctx.params.year]) : null;
      if (evPeak) list = list.filter((x) => x.code !== ev.code).concat([Object.assign({}, ev, { peak: evPeak })]).sort((a, b) => a.peak - b.peak);
      const sel = { c: evPeak ? ev.code : ctx.store.get("meteor.sel", list[0].code) };
      if (!list.some((x) => x.code === sel.c)) sel.c = list[0].code;
      s.sel = sel;
      const withEvent = () => { list = pickList(); if (evPeak) list = list.filter((x) => x.code !== ev.code).concat([Object.assign({}, ev, { peak: evPeak })]).sort((a, b) => a.peak - b.peak); };
      let bar;
      const makeBar = () => {
        if (bar) bar.remove();
        bar = ctx.filters([{ key: "scope", label: "Showers listed: the next five, or every shower of the year", options: [["next", "Next 5"], ["all", "All year"]], value: s.scope, onChange: (v) => { s.scope = v; ctx.store.set("meteor.scope", v); withEvent(); if (!list.some((x) => x.code === sel.c)) sel.c = list[0].code; makeBar(); draw(); } },
          { key: "shower", label: "Meteor shower", value: sel.c, options: list.map((sh) => [sh.code, sh.name.replace("Southern ", "S. ")]), onChange: (v) => { sel.c = v; if (!evPeak) ctx.store.set("meteor.sel", v); draw(); } }], { readout: true });
        s.bar = bar;
      };
      makeBar();
      const band = (dec, a, q) => { const lo = Math.max(-90, dec - (90 - a)), hi = Math.min(90, dec + (90 - a)); return { type: "Feature", geometry: { type: "Polygon", coordinates: [[[-180, lo], [180, lo], [180, hi], [-180, hi], [-180, lo]]] }, properties: { q } }; };
      const draw = () => {
        const sh = list.find((x) => x.code === sel.c);
        bar.set("shower", sel.c);
        map.getSource("meteors").setData({ type: "FeatureCollection", features: [band(sh.dec, 1, 0), band(sh.dec, 30, 1), band(sh.dec, 60, 2)] });
        let moon = "";
        if (window.Astronomy) moon = " · Moon <b>" + Math.round(Astronomy.Illumination(Astronomy.Body.Moon, new Date(sh.peak)).phase_fraction * 100) + "%</b>";
        bar.readout("Peak <b>" + new Date(sh.peak).toLocaleDateString([], { month: "short", day: "numeric", year: evPeak ? "numeric" : undefined, timeZone: "UTC" }) + "</b> · " + sh.zhr + "/h" + moon);
      };
      draw();
      s.click = async (e) => {
        const sh = list.find((x) => x.code === sel.c), lat = e.lngLat.lat, lng = e.lngLat.lng, maxAlt = 90 - Math.abs(lat - sh.dec);
        let extra = null;
        if (window.Astronomy) {
          await TZ.load();
          const tz = zoneOf(lng, lat), obs = new Astronomy.Observer(lat, lng, 0), off = offsetMs(tz, sh.peak), lp = new Date(sh.peak + off), pDay = Date.UTC(lp.getUTCFullYear(), lp.getUTCMonth(), lp.getUTCDate(), 12);
          // 2 am local time on the night of the peak (the next morning when the peak is in the afternoon or evening), and the radiant's height then
          const t2 = new Date(Date.UTC(lp.getUTCFullYear(), lp.getUTCMonth(), lp.getUTCDate() + (lp.getUTCHours() >= 12 ? 1 : 0), 2) - off),
            alt = Astronomy.Horizon(t2, obs, sh.ra / 15, sh.dec, "normal").altitude;
          extra = ["At 2 am (" + utcLabel(tz, pDay) + ")", alt > 0 ? Math.round(alt) + "° high" : "Below the horizon"];
        }
        ctx.detail({ lngLat: [lng, lat], fly: false, title: sh.name, sub: Math.abs(lat).toFixed(2) + (lat >= 0 ? "° N, " : "° S, ") + Math.abs(lng).toFixed(2) + (lng >= 0 ? "° E" : "° W"),
          rows: [["Peak", new Date(sh.peak).toLocaleDateString([], { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" })], ["Rate", "up to " + sh.zhr + " per hour"], ["Active", MM(sh.start) + " to " + MM(sh.end)], ["Speed", sh.v + " km/s"],
            ["Radiant here", maxAlt > 0 ? "climbs to " + Math.round(maxAlt) + "°" : "never rises"]].concat(extra ? [extra] : []) });
      };
      map.on("click", s.click);
    },
    off(ctx) { const s = ctx.state; if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove(); if (s.click) ctx.map.off("click", s.click); show(ctx.map, ["met-low", "met-good", "met-best"], false); },
  });
})();
