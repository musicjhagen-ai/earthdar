/* Transport layers: live traffic cameras, traffic speeds and road incidents, ships, trains, EV charging stations.
   Everything is keyless and read by the browser: the camera pictures straight from the road agencies (hotlinked, never copied), Finland (Digitraffic) and
   Norway (Entur) live feeds directly, and four small files the GitHub Actions build into R2 (/data/cams, /data/traffic, /data/ev: pipeline/cams, traffic, ev).
   Licenses (the ads flags in the catalog follow them):
     Digitraffic (Finland roads, sea, trains): CC BY 4.0, "even commercially, as long as you credit the source" (digitraffic.fi/en/terms-of-service)
     Entur (Norway trains): NLOD, credit "Entur"        NDW (Netherlands speeds): open data, credit "NDW"
     California Highway Patrol incidents: public feed, terms not read        Transport for NSW: CC BY, credit in the feed
     Camera agencies: see pipeline/cams/build-cams.mjs.   Open Charge Map: CC BY 4.0 providers only.

   The map-page interface (core.js) draws everything but the map layer itself:
     bottom bar  ctx.filters: region tabs (fly to a region, the tab of the region you are looking at is green), one filter group, and a count
     side panel  ctx.setItems: the list of what is in view (cameras, incidents, ships, trains, stations); a click on a row or on the map opens its detail
                 (key / value rows, a link, and for a camera the picture with its agency credit and time, reloaded every 60 s), with the square frame on the map
     legend      ctx.legend (traffic speeds)
   Every layer has its own list (ctx.setItems); the core merges the lists of the layers that are on. */
(function () {
  "use strict";
  if (!document.querySelector('link[href="/css/transport.css"]')) { const l = document.createElement("link"); l.rel = "stylesheet"; l.href = "/css/transport.css"; document.head.appendChild(l); }

  const FI = [19.5, 59.5, 32, 70.2], NO = [4, 57.5, 31.5, 71.5], NL = [3.2, 50.7, 7.3, 53.6], CA = [-124.6, 32.4, -114, 42.1], NSW = [140.9, -37.6, 154, -28.1], BALTIC = [16, 56, 32, 70];
  const fc = (features) => ({ type: "FeatureCollection", features });
  const pt = (lon, lat, props) => ({ type: "Feature", geometry: { type: "Point", coordinates: [lon, lat] }, properties: props });
  const show = (map, ids, on) => ids.forEach((i) => { if (map.getLayer(i)) map.setLayoutProperty(i, "visibility", on ? "visible" : "none"); });
  const hhmm = (t) => new Date(t).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
  const when = (t) => { const d = new Date(t); return isFinite(d) ? (Date.now() - d < 864e5 ? hhmm(d) : d.toLocaleString([], { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" })) : ""; };
  const kmh = (k) => Math.round(k) + " km/h (" + Math.round(k / 1.609) + " mph)";
  const num = (n) => Number(n).toLocaleString();
  const phone = () => window.matchMedia("(max-width: 640px)").matches;
  const debounce = (f, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(f, ms); }; };
  const readLL = (ll) => Math.abs(ll[1]).toFixed(3) + (ll[1] >= 0 ? "° N, " : "° S, ") + Math.abs(ll[0]).toFixed(3) + (ll[0] >= 0 ? "° E" : "° W");
  /** is the view on a region box [w, s, e, n] (and zoomed in far enough that the box is a sensible part of it) */
  function inView(map, box, minZoom) {
    if (map.getZoom() < (minZoom == null ? 3 : minZoom)) return false;
    const b = map.getBounds(); let w = b.getWest(), e = b.getEast(); if (e < w) e += 360;
    return [-360, 0, 360].some((k) => w <= box[2] + k && e >= box[0] + k) && b.getSouth() <= box[3] && b.getNorth() >= box[1];
  }
  /** the points of a list that are in the map view (west / east may run past +-180) */
  function inBounds(map) {
    const b = map.getBounds(), w = b.getWest(), e = b.getEast(), s = b.getSouth(), n = b.getNorth();
    return (lon, lat) => lat >= s && lat <= n && (e - w >= 360 || [-360, 0, 360].some((k) => lon + k >= w && lon + k <= e));
  }
  /** squared distance from the view center, for "Nearest" */
  function fromCenter(map) {
    const c = map.getCenter(), k = Math.cos(c.lat * Math.PI / 180);
    return (lon, lat) => { let dx = Math.abs(lon - c.lng); if (dx > 180) dx = 360 - dx; return (dx * k) * (dx * k) + (lat - c.lat) * (lat - c.lat); };
  }
  function icon(map, name, size, draw) {
    if (map.hasImage(name)) return name;
    const c = document.createElement("canvas"); c.width = c.height = size; const g = c.getContext("2d");
    g.lineJoin = "miter"; draw(g, size); map.addImage(name, g.getImageData(0, 0, size, size));
    return name;
  }
  const fit = (map, box, maxZoom) => map.fitBounds([[box[0], box[1]], [box[2], box[3]]], { padding: 40, duration: 1200, maxZoom: maxZoom || 9 });
  /** region tabs: a click flies to the region; the tab of the region in the middle of the view is the green one */
  function regionGroup(map, regions, maxZoom) {
    return { key: "region", label: "Region", options: regions.map((r) => [r.id, (phone() && r.short) || r.label]), value: "", onChange(v) { const r = regions.find((x) => x.id === v); if (r) fit(map, r.box, maxZoom); } };
  }
  function trackRegion(map, bar, regions) {
    return () => {
      const c = map.getCenter(), r = map.getZoom() >= 3 && regions.find((x) => c.lng >= x.box[0] && c.lng <= x.box[2] && c.lat >= x.box[1] && c.lat <= x.box[3]);
      bar.set("region", r ? r.id : "");
    };
  }

  /* ---------- items: the lists are the core's (one per layer, merged); a detail is built when the item is opened ---------- */
  /** an item whose detail is built when it is opened: build() returns the detail (rows, link, render ...); s.sel = the id of the item the panel shows */
  function lazyItem(s, base, build) {
    base.detail = () => { const d = build(); if (d.rows) d.rows = d.rows.filter((r) => r[1] !== "--"); s.sel = base.id; return Object.assign({}, d, { onClose: () => { if (s.sel === base.id) s.sel = null; } }); };
    return base;
  }
  /** open an item from the map: in the list when it is there (the panel then has a back cell), else as a plain detail */
  function openIt(ctx, it) { if (!ctx.openItem(it.id)) ctx.detail(Object.assign({ lngLat: it.lngLat, key: it.id }, it.detail())); }
  /** a live item that moves (ship, train): after new data the frame follows it and the open detail is updated in place */
  function follow(ctx, s, items) {
    if (!s.sel || ctx.panel.key() !== s.sel) return;
    const it = items.find((x) => x.id === s.sel); if (!it) return;
    if (!ctx.openItem(it.id, { move: false })) ctx.detail(Object.assign({ fly: false, lngLat: it.lngLat, key: it.id }, it.detail()));
  }

  /* =====================================================================================================================================
     Traffic cameras: one registry (/data/cams/cams.json, built daily by pipeline/cams/build-cams.mjs), clustered; the list is the cameras in view; a click opens
     the agency's own picture in the panel.
     ===================================================================================================================================== */
  let camsFile = null;
  const SG_API = "https://api.data.gov.sg/v1/transport/traffic-images";
  const CAM_PLACE = { caltrans: ["California", "CA"], digitraffic: ["Finland", "FI"], tfl: ["London", "UK"], nzta: ["New Zealand", "NZ"], hk: ["Hong Kong", "HK"], sg: ["Singapore", "SG"], drivebc: ["British Columbia", "BC"], austin: ["Austin", "TX"], calgary: ["Calgary", "AB"] };
  /** the box around the cameras of one agency (the middle 98 percent, so one stray camera does not stretch it) */
  function agencyBoxes(f) {
    return f.src.map((sr, k) => {
      const xs = [], ys = []; f.cams.forEach((c) => { if (c[2] === k) { xs.push(c[0]); ys.push(c[1]); } });
      if (!xs.length) return null;
      xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
      const lo = Math.floor(xs.length * 0.01), hi = Math.ceil(xs.length * 0.99) - 1;
      const place = CAM_PLACE[sr.id] || [sr.name, sr.name.slice(0, 2).toUpperCase()];
      return { id: sr.id, label: place[0], short: place[1], box: [xs[lo], ys[lo], xs[hi], ys[hi]] };
    }).filter(Boolean);
  }
  /** the picture block at the top of the panel (the detail's render(el) with first: true): view tabs, the picture, the time of the picture and the agency credit; reloads every 60 s while the panel shows it */
  function camPicture(ctx, cam, sr, host) {
    const E = ctx.esc, rels = Array.isArray(cam[4]) ? cam[4] : [cam[4]];
    let k = 0, busy = false, blobUrl = null;
    const node = document.createElement("div"); node.className = "campic";
    node.innerHTML = (rels.length > 1 ? '<div class="tabs" role="group" aria-label="Camera view" title="Camera view">' + rels.map((_, j) => '<button type="button" data-k="' + j + '" aria-pressed="' + (j === 0) + '">' + (j + 1) + "</button>").join("") + "</div>" : "") +
      '<div class="pic"><img alt="' + E(cam[3]) + '" referrerpolicy="no-referrer"><span class="st">Loading</span></div><div class="cap">&nbsp;</div>' +
      '<div class="by">' + (/^https:\/\//.test(sr.url || "") ? '<a href="' + E(sr.url) + '" target="_blank" rel="noopener">' + E(sr.credit) + "</a>" : E(sr.credit)) + "</div>";
    host.appendChild(node);
    const img = node.querySelector("img"), st = node.querySelector(".st"), cap = node.querySelector(".cap");
    const setCap = (t, tip) => { cap.textContent = t; cap.title = tip || ""; };
    const fail = () => { if (!img.getAttribute("src")) { st.hidden = false; st.textContent = "Picture unavailable"; } };
    function swap(url, onOk) { const im = new Image(); im.referrerPolicy = "no-referrer"; im.onload = () => { img.src = url; st.hidden = true; onOk(); }; im.onerror = fail; im.src = url; }
    async function refresh() {
      if (busy || (document.hidden && img.getAttribute("src"))) return; busy = true;
      try {
        let url = sr.base + rels[k], stamp = "";
        if (sr.live === "sg") {   // Singapore: the picture address changes every minute, so ask the API for it
          const d = await (await fetch(SG_API)).json(), c = d.items[0].cameras.find((x) => String(x.camera_id) === rels[k]);
          if (!c) throw new Error("gone"); url = c.image; stamp = c.timestamp;
        }
        let read = false;
        if (sr.cors) {   // the agency allows reading its picture, so its own Last-Modified time can be shown
          try {
            const r = await fetch(url + (url.includes("?") ? "&" : "?") + "_=" + Date.now(), { cache: "no-store", referrerPolicy: "no-referrer" });
            if (!r.ok) throw new Error(r.status);
            const lm = r.headers.get("last-modified"), b = await r.blob(), u = URL.createObjectURL(b);
            swap(u, () => { if (blobUrl) URL.revokeObjectURL(blobUrl); blobUrl = u; setCap(lm ? "Image " + hhmm(lm) : "Checked " + new Date().toLocaleTimeString(), "Time of the picture, from the agency"); });
            read = true;
          } catch (e) { /* no CORS after all: show the picture without its time */ }
        }
        if (!read) swap(sr.live ? url : url + "?_=" + Date.now(), () => setCap(stamp ? "Image " + hhmm(stamp) : "Checked " + new Date().toLocaleTimeString(), stamp ? "Time of the picture, from the agency" : "This agency does not report the time of its picture: this is when it was loaded"));
      } catch (e) { fail(); }
      busy = false;
    }
    node.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-k]"); if (!b) return;
      k = +b.dataset.k; node.querySelectorAll("button[data-k]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      img.removeAttribute("src"); st.hidden = false; st.textContent = "Loading"; refresh();
    });
    refresh();
    const timer = setInterval(() => { if (!node.isConnected) { clearInterval(timer); if (blobUrl) URL.revokeObjectURL(blobUrl); return; } refresh(); }, 60000);   // every minute while the panel shows it
  }

  Earthdar.register({
    id: "traffic-cams", cat: "transport", label: "Traffic Cams", title: "Live Traffic Cameras", kind: "points", help: "Road-agency cameras worldwide; click one for the live picture",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      icon(map, "cam", 28, (g, w) => { g.fillStyle = "#000"; g.fillRect(3, 7, 22, 15); g.fillRect(8, 4, 8, 4); g.fillStyle = "#fff"; g.beginPath(); g.arc(14, 14.5, 4.6, 0, 7); g.fill(); g.fillStyle = "#000"; g.beginPath(); g.arc(14, 14.5, 2.2, 0, 7); g.fill(); });
      if (!map.getSource("cams")) {
        map.addSource("cams", { type: "geojson", data: fc([]), cluster: true, clusterRadius: 48, clusterMaxZoom: 10 });
        map.addLayer({ id: "cams-cluster", type: "circle", source: "cams", filter: ["has", "point_count"], paint: {
          "circle-color": "#eaf6ff", "circle-stroke-color": "#000", "circle-stroke-width": 2, "circle-radius": ["step", ["get", "point_count"], 12, 30, 15, 300, 19, 1500, 23] } });
        map.addLayer({ id: "cams-count", type: "symbol", source: "cams", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": true }, paint: { "text-color": "#000" } });
        map.addLayer({ id: "cams-pt", type: "symbol", source: "cams", filter: ["!", ["has", "point_count"]], layout: { "icon-image": "cam", "icon-size": ["interpolate", ["linear"], ["zoom"], 3, 0.55, 10, 0.8], "icon-allow-overlap": true } });
      }
      show(map, ["cams-cluster", "cams-count", "cams-pt"], true);
      if (!camsFile) camsFile = ctx.getJSON("/data/cams/cams.json");
      let f;
      try { f = await camsFile; } catch (e) { camsFile = null; throw e; }
      if (!ctx.isOn()) return;
      s.f = f;
      map.getSource("cams").setData(fc(f.cams.map((c, i) => pt(c[0], c[1], { i }))));
      const regions = agencyBoxes(f);
      s.bar = ctx.filters([regionGroup(map, regions, 10)], { readout: true });
      const track = trackRegion(map, s.bar, regions);

      // one camera as a list item; its panel is the key / value rows plus the picture block
      const itemOf = (i) => {
        const cam = f.cams[i], sr = f.src[cam[2]], views = Array.isArray(cam[4]) ? cam[4].length : 1, place = CAM_PLACE[sr.id] || [sr.name, sr.name.slice(0, 2).toUpperCase()];
        return lazyItem(s, { id: "c" + i, lngLat: [cam[0], cam[1]], badge: place[1], title: cam[3], sub: sr.name + (views > 1 ? " · " + views + " views" : "") },
          () => ({ title: cam[3], sub: "", first: true, render: (el) => camPicture(ctx, cam, sr, el), rows: [["Agency", sr.name], ["License", sr.lic], ["Updates", sr.every >= 120 ? "Every " + Math.round(sr.every / 60) + " min" : "Every " + sr.every + " s"]].concat(views > 1 ? [["Views", String(views)]] : []), link: /^https:\/\//.test(sr.url || "") ? { href: sr.url, label: "Agency site" } : null }));
      };
      s.items = [];
      function update() {
        if (!ctx.isOn()) return;
        const inside = inBounds(map), dist = fromCenter(map), idx = [];
        for (let i = 0; i < f.cams.length; i++) if (inside(f.cams[i][0], f.cams[i][1])) idx.push(i);
        s.bar.readout(idx.length ? "<b>" + num(idx.length) + "</b>&nbsp;in view" : "No cameras here");
        const items = idx.map(itemOf); items.forEach((it, j) => { it.d = dist(it.lngLat[0], it.lngLat[1]); it.i = idx[j]; });
        s.items = items;
        ctx.setItems(items, { noun: items.length === 1 ? "camera" : "cameras", empty: "No cameras here: zoom to a covered area", sorts: items.length > 1 ? [["Nearest", (a, b) => a.d - b.d], ["A to Z", (a, b) => a.title.localeCompare(b.title)]] : undefined });
        track();
      }
      s.moved = debounce(update, 250); map.on("moveend", s.moved); update();
      s.un = [
        ctx.pointer("cams-pt", (e) => { const it = itemOf(e.features[0].properties.i); openIt(ctx, it); }),
        ctx.pointer("cams-cluster", (e) => {
          const c = e.features[0], at = c.geometry.coordinates.slice();
          Promise.resolve(map.getSource("cams").getClusterExpansionZoom(c.properties.cluster_id)).then((z) => map.easeTo({ center: at, zoom: Math.min(z + 0.3, 16), duration: 600 })).catch(() => {});
        }),
      ];
    },
    off(ctx) {
      const s = ctx.state; (s.un || []).forEach((u) => u()); if (s.moved) ctx.map.off("moveend", s.moved); if (s.bar) s.bar.remove();
      show(ctx.map, ["cams-cluster", "cams-count", "cams-pt"], false);
    },
  });

  /* =====================================================================================================================================
     Traffic: road speeds (Finland live, Netherlands) and incidents (Finland, California, New South Wales), only where the data exists.
     The list is the incidents in view; a road-speed sensor opens its detail from the map.
     ===================================================================================================================================== */
  const TREG = [
    { id: "fi", label: "Finland", short: "FI", box: FI, every: 300 }, { id: "nl", label: "Netherlands", short: "NL", box: NL, every: 600 },
    { id: "ca", label: "California", short: "CA", box: CA, every: 600 }, { id: "nsw", label: "New South Wales", short: "NSW", box: NSW, every: 600 },
  ];
  const humanize = (t) => { const s = String(t || "").toLowerCase().replace(/_/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); };
  const pick = (a, l) => (a.find((x) => x.language === l) || a[0] || {});
  let fiStations = null;
  const TRAFFIC = {   // loaders return { speeds: [features], inc: [features] }
    async fi(ctx) {
      if (!fiStations) fiStations = ctx.getJSON("https://tie.digitraffic.fi/api/tms/v1/stations").then((d) => { const m = {}; d.features.forEach((f) => { if (f.properties.collectionStatus === "GATHERING") m[f.id] = { c: f.geometry.coordinates, n: String(f.properties.names && (f.properties.names.en || f.properties.names.fi) || f.properties.name || "").replace(/^[a-z]{1,3}\d+_/i, "").replace(/_/g, " ") }; }); return m; });
      // three separate requests: when one fails (Digitraffic sometimes answers 5xx or is slow) the others still draw, and the failed one is tried once more
      const again = (f) => f().catch(() => new Promise((ok) => setTimeout(ok, 1500)).then(f));
      if (fiStations) fiStations = fiStations.catch((e) => { fiStations = null; throw e; });
      const [stR, dataR, msgR] = await Promise.allSettled([fiStations, again(() => ctx.getJSON("https://tie.digitraffic.fi/api/tms/v1/stations/data")), again(() => ctx.getJSON("https://tie.digitraffic.fi/api/traffic-message/v1/messages?inactiveHours=0&includeAreaGeometry=false&situationType=TRAFFIC_ANNOUNCEMENT"))]);
      if (stR.status === "rejected" && dataR.status === "rejected" && msgR.status === "rejected") throw new Error("Finland");
      const st = stR.status === "fulfilled" ? stR.value : {}, data = dataR.status === "fulfilled" ? dataR.value : { stations: [] }, msg = msgR.status === "fulfilled" ? msgR.value : { features: [] };
      const part = [dataR.status === "rejected" || stR.status === "rejected" ? "road speeds" : "", msgR.status === "rejected" ? "incidents" : ""].filter(Boolean).join(" and ");
      const speeds = [];
      data.stations.forEach((s) => {
        const S = st[s.id]; if (!S) return;
        const v = {}; s.sensorValues.forEach((x) => { v[x.name] = x.value; });
        const d = [1, 2].map((k) => ({ kmh: v["KESKINOPEUS_5MIN_LIUKUVA_SUUNTA" + k], pct: v["KESKINOPEUS_5MIN_LIUKUVA_SUUNTA" + k + "_VVAPAAS" + k] })).filter((x) => x.kmh != null && x.kmh >= 0 && x.pct != null && x.pct >= 0);
        if (!d.length) return;
        const w = d.reduce((a, b) => (b.pct < a.pct ? b : a));
        speeds.push(pt(S.c[0], S.c[1], { r: Math.min(1, w.pct / 100), v: Math.round(w.kmh), fp: Math.round(w.pct), n: S.n || "", s: "fi" }));
      });
      const inc = msg.features.map((f) => {
        const a = pick(f.properties.announcements || [], "EN"), g = f.geometry, c = g.type === "Point" ? g.coordinates : g.type === "MultiLineString" ? g.coordinates[0][0] : g.coordinates[0];
        if (!c) return null;
        return pt(c[0], c[1], { h: humanize(f.properties.trafficAnnouncementType), t: String(a.title || "").trim().slice(0, 220), w: "", tm: a.timeAndDuration && a.timeAndDuration.startTime || f.properties.releaseTime, s: "fi" });
      }).filter(Boolean);
      return { speeds, inc, part };
    },
    async nl(ctx) { const d = await ctx.getJSON("/data/traffic/nl.json"); return { speeds: d.d.map((r) => pt(r[0], r[1], { r: Math.max(0, Math.min(1, r[2] / 90)), v: r[2], s: "nl" })), inc: [] }; },
    async ca(ctx) { const d = await ctx.getJSON("/data/traffic/ca.json"); return { speeds: [], inc: d.d.map((r) => pt(r[0], r[1], { h: r[2], t: r[6], w: [r[3], r[4]].filter(Boolean).join(", "), tm: r[5], s: "ca" })) }; },
    async nsw(ctx) { const d = await ctx.getJSON("/data/traffic/nsw.json"); return { speeds: [], inc: d.d.map((r) => pt(r[0], r[1], { h: r[2], t: r[4], w: r[3], tm: r[5], s: "nsw" })) }; },
  };
  const TCREDIT = {
    fi: { text: "Fintraffic / digitraffic.fi, CC BY 4.0", href: "https://www.digitraffic.fi/en/" }, nl: { text: "NDW (Nationale Databank Wegverkeersgegevens)", href: "https://opendata.ndw.nu/" },
    ca: { text: "California Highway Patrol", href: "https://www.chp.ca.gov/" }, nsw: { text: "Transport for NSW", href: "https://livetraffic.com/" },
  };
  const tms = (v) => { if (typeof v === "number") return v; const t = Date.parse(String(v || "").replace(/(\d)(AM|PM)$/i, "$1 $2")); return isFinite(t) ? t : 0; };   // CHP writes "Nov 30 2026 7:34PM"

  Earthdar.register({
    id: "traffic", cat: "transport", label: "Traffic", title: "Traffic and Road Incidents", kind: "points", help: "Road speeds and incidents where agencies publish them: Finland, the Netherlands, California, New South Wales",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      icon(map, "inc", 28, (g) => { g.fillStyle = "#f5c400"; g.strokeStyle = "#000"; g.lineWidth = 2.4; g.fillRect(4, 4, 20, 20); g.strokeRect(4, 4, 20, 20); g.fillStyle = "#000"; g.fillRect(12.6, 8, 2.8, 8.5); g.fillRect(12.6, 18.5, 2.8, 2.8); });
      if (!map.getSource("traffic")) {
        map.addSource("traffic", { type: "geojson", data: fc([]) }); map.addSource("traffic-inc", { type: "geojson", data: fc([]) });
        map.addLayer({ id: "traffic-pt", type: "circle", source: "traffic", paint: {
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 3, 2.2, 8, 4.5, 12, 7], "circle-stroke-color": "#000", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 3, 0.3, 9, 1],
          "circle-color": ["step", ["get", "r"], "#e03131", 0.4, "#f76707", 0.6, "#f5c400", 0.8, "#2f9e44"] } });
        map.addLayer({ id: "traffic-inc", type: "symbol", source: "traffic-inc", layout: { "icon-image": "inc", "icon-size": ["interpolate", ["linear"], ["zoom"], 3, 0.5, 9, 0.8], "icon-allow-overlap": true } });
      }
      show(map, ["traffic-pt", "traffic-inc"], true);
      s.legend = ctx.legend({ lo: "Slow", hi: "Free flow", grad: "linear-gradient(90deg,#e03131 0 40%,#f76707 40% 60%,#f5c400 60% 80%,#2f9e44 80%)" });
      const bar = ctx.filters([regionGroup(map, TREG)], { readout: true }); s.bar = bar;
      const track = trackRegion(map, bar, TREG);
      s.data = {}; s.busy = {}; s.items = []; s.sNum = 0; s.cNum = 0; s.incAll = [];
      const itemOf = (f) => {
        const p = f.properties, ll = f.geometry.coordinates.slice(), cr = TCREDIT[p.s], tm = tms(p.tm);
        return lazyItem(s, { id: "i" + p.s + ll[0].toFixed(4) + "," + ll[1].toFixed(4) + String(p.t || "").length + String(p.h || "").length, lngLat: ll, badge: "!", badgeColor: "#f5c400", title: p.h || "Incident", sub: [p.w || String(p.t || "").slice(0, 60), tm ? when(tm) : ""].filter(Boolean).join(" · "), time: tm },
          () => ({ title: p.h || "Incident", sub: p.t || "", rows: [].concat(p.w ? [["Where", p.w]] : [], tm ? [["Time", when(tm)]] : [], [["Position", readLL(ll)], ["Source", cr.text]]), link: { href: cr.href, label: "Source site" } }));
      };
      function update() {   // what is in view: counts, the list of incidents
        if (!ctx.isOn()) return;
        const near = TREG.filter((r) => inView(map, r.box, 3.2)), inside = inBounds(map), dist = fromCenter(map);
        const items = []; let sn = 0;
        near.forEach((r) => { const d = s.data[r.id]; if (!d) return; d.speeds.forEach((f) => { if (inside(f.geometry.coordinates[0], f.geometry.coordinates[1])) sn++; }); d.inc.forEach((f) => { if (inside(f.geometry.coordinates[0], f.geometry.coordinates[1])) items.push(itemOf(f)); }); });
        items.forEach((it) => { it.d = dist(it.lngLat[0], it.lngLat[1]); });
        s.items = items;
        bar.readout(!near.length ? (map.getZoom() < 3.2 ? "Zoom in to a region" : "No data here") : "<b>" + num(sn) + "</b>&nbsp;sensors · <b>" + num(items.length) + "</b>&nbsp;incidents");
        ctx.setItems(items, { noun: items.length === 1 ? "incident" : "incidents", empty: near.length ? "No incidents here" : "No incidents here: zoom to a covered area", sorts: items.length > 1 ? [["Newest", (a, b) => b.time - a.time], ["Nearest", (a, b) => a.d - b.d]] : undefined });
        track();
      }
      async function load() {
        const near = TREG.filter((r) => inView(map, r.box, 3.2));
        if (!near.length) { update(); return; }
        await Promise.all(near.map(async (r) => {
          const d = s.data[r.id];
          if ((d && Date.now() - d.t < r.every * 1000) || s.busy[r.id]) return;
          s.busy[r.id] = true;
          try { const d = await TRAFFIC[r.id](ctx); s.data[r.id] = Object.assign(d, { t: Date.now() }); ctx.notice(d.part ? r.label + ": " + d.part + " unavailable" : ""); } catch (e) { ctx.notice(r.label + " traffic unavailable"); if (s.data[r.id]) s.data[r.id].t = Date.now() - (r.every - 30) * 1000; }
          s.busy[r.id] = false;
        }));
        if (!ctx.isOn()) return;
        const speeds = [], inc = [];
        near.forEach((r) => { const d = s.data[r.id]; if (d) { speeds.push(...d.speeds); inc.push(...d.inc); } });
        map.getSource("traffic").setData(fc(speeds)); map.getSource("traffic-inc").setData(fc(inc));
        update();
      }
      s.moved = debounce(load, 500); map.on("moveend", s.moved); load(); s.refresh = setInterval(load, 60000);
      s.un = [
        ctx.pointer("traffic-pt", (e) => {
          const p = e.features[0].properties, ll = e.features[0].geometry.coordinates.slice(), cr = TCREDIT[p.s];
          ctx.detail({ lngLat: ll, title: "Road speed", sub: p.n || "", rows: [["Speed", kmh(p.v)]].concat(p.s === "fi" ? [["Free flow", p.fp + "%"]] : [], [["Position", readLL(ll)], ["Source", cr.text]]), link: { href: cr.href, label: "Source site" } });
        }),
        ctx.pointer("traffic-inc", (e) => {
          const f = e.features[0], it = itemOf({ properties: f.properties, geometry: { coordinates: f.geometry.coordinates.slice() } });
          const mine = s.items.find((x) => x.id === it.id); openIt(ctx, mine || it);
        }),
      ];
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); ctx.map.off("moveend", s.moved); (s.un || []).forEach((u) => u()); if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove(); show(ctx.map, ["traffic-pt", "traffic-inc"], false); },
  });

  /* =====================================================================================================================================
     Ships: Digitraffic Marine AIS (Finland and the Baltic), refreshed every 30 s while you look at it. (aisstream.io ends on 2026-12-31: not used.)
     ===================================================================================================================================== */
  function shipClass(t) {   // [name, map color, group, badge color]
    if (t >= 60 && t < 70) return ["Passenger", "#ae3ec9", "Passenger", "#da77f2"]; if (t >= 70 && t < 80) return ["Cargo", "#1971c2", "Cargo", "#74c0fc"]; if (t >= 80 && t < 90) return ["Tanker", "#e03131", "Tanker", "#ff8787"];
    if (t === 30) return ["Fishing", "#f08c00", "Other", "#ffc078"]; if (t === 36 || t === 37) return [t === 36 ? "Sailing" : "Pleasure craft", "#e64980", "Other", "#faa2c1"];
    if ((t >= 31 && t <= 35) || (t >= 50 && t <= 59)) return [{ 31: "Towing", 32: "Towing", 33: "Dredging", 34: "Diving", 35: "Military", 50: "Pilot", 51: "Search and rescue", 52: "Tug", 53: "Port tender", 54: "Anti-pollution", 55: "Law enforcement", 58: "Medical", 59: "Special craft" }[t] || "Special craft", "#0ca678", "Other", "#63e6be"];
    if (t >= 40 && t < 50) return ["High-speed craft", "#ae3ec9", "Passenger", "#da77f2"];
    return ["Other", "#868e96", "Other", "#ced4da"];
  }
  const SHIP_COLORS = ["#ae3ec9", "#1971c2", "#e03131", "#f08c00", "#e64980", "#0ca678", "#868e96"];
  const NAV_STATUS = { 0: "Under way", 1: "At anchor", 2: "Not under command", 3: "Restricted maneuverability", 4: "Constrained by draft", 5: "Moored", 6: "Aground", 7: "Fishing", 8: "Under sail" };
  let vessels = null, vesselsAt = 0;
  Earthdar.register({
    id: "ships", cat: "transport", label: "Ships", title: "Live Ships", kind: "points", help: "Ships on the Baltic Sea and around Finland (AIS): cargo blue, tanker red, passenger purple, fishing orange",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      SHIP_COLORS.forEach((col) => icon(map, "ship" + col, 32, (g) => { g.translate(16, 16); g.fillStyle = col; g.strokeStyle = "#000"; g.lineWidth = 2; g.beginPath(); g.moveTo(0, -12); g.lineTo(7, 11); g.lineTo(0, 6.5); g.lineTo(-7, 11); g.closePath(); g.fill(); g.stroke(); }));
      if (!map.getSource("ships")) {
        map.addSource("ships", { type: "geojson", data: fc([]) });
        map.addLayer({ id: "ships-still", type: "circle", source: "ships", filter: ["==", ["get", "mv"], 0], paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 2.5, 10, 5], "circle-color": ["get", "col"], "circle-stroke-color": "#000", "circle-stroke-width": 1 } });
        map.addLayer({ id: "ships", type: "symbol", source: "ships", filter: ["==", ["get", "mv"], 1], layout: { "icon-image": ["concat", "ship", ["get", "col"]], "icon-size": ["interpolate", ["linear"], ["zoom"], 4, 0.4, 10, 0.75], "icon-rotate": ["get", "hd"], "icon-rotation-alignment": "map", "icon-allow-overlap": true, "icon-ignore-placement": true } });
      }
      show(map, ["ships", "ships-still"], true);
      const regions = [{ id: "baltic", label: "Baltic Sea", box: [17, 57, 31, 66.5] }];
      s.type = "all"; s.feats = []; s.at = 0; s.items = [];
      s.bar = ctx.filters((phone() ? [] : [regionGroup(map, regions)]).concat([{ key: "type", label: "Ship type", options: [["all", "All"], ["Cargo", "Cargo"], ["Tanker", "Tanker"], ["Passenger", "Passenger"], ["Other", "Other"]], value: "all", onChange(v) { s.type = v; applyType(); update(); } }]), { readout: true });
      const track = trackRegion(map, s.bar, regions);
      function applyType() {
        const t = s.type === "all" ? null : ["==", ["get", "grp"], s.type];
        map.setFilter("ships", t ? ["all", ["==", ["get", "mv"], 1], t] : ["==", ["get", "mv"], 1]);
        map.setFilter("ships-still", t ? ["all", ["==", ["get", "mv"], 0], t] : ["==", ["get", "mv"], 0]);
      }
      applyType();
      const itemOf = (f) => {
        const p = f.properties, ll = f.geometry.coordinates, v = vessels && vessels[p.mmsi] || {}, nm = p.name || "MMSI " + p.mmsi, ship = p.cls;
        const spd = p.sog != null ? Math.round(p.sog * 10) / 10 + " kn" : "";
        return lazyItem(s, { id: "s" + p.mmsi, lngLat: ll.slice(), badge: ship.slice(0, 1), badgeColor: p.bcol, title: nm, sub: [p.type, spd, p.dest && "to " + p.dest].filter(Boolean).join(" · "), sog: p.sog == null ? -1 : p.sog, grp: p.grp },
          () => ({ title: nm, sub: p.type, rows: [
            ["Speed", p.sog != null ? Math.round(p.sog * 10) / 10 + " kn (" + Math.round(p.sog * 1.852) + " km/h)" : "--"], ["Course", p.cog != null && p.cog < 360 ? Math.round(p.cog) + "°" : "--"], ["Heading", p.hd != null && p.hdv ? Math.round(p.hd) + "°" : "--"],
            ["Destination", p.dest || "--"], ["Status", NAV_STATUS[p.nav] || "--"],
            ["Length", v.referencePointA != null && v.referencePointA + v.referencePointB > 0 ? (v.referencePointA + v.referencePointB) + " m" : "--"], ["Draft", v.draught ? (v.draught / 10).toFixed(1) + " m" : "--"],
            ["MMSI", String(p.mmsi)], ["IMO", p.imo ? String(p.imo) : "--"], ["Position", p.t ? hhmm(p.t) : "--"], ["Source", "Fintraffic / digitraffic.fi, CC BY 4.0"]],
            link: { href: "https://www.digitraffic.fi/en/marine-traffic/", label: "Source site" } }));
      };
      let busy = false;
      function update() {   // what is in view, after the filter: the count and the list
        if (!ctx.isOn()) return;
        if (!inView(map, BALTIC, 3.2)) {
          s.bar.readout(map.getZoom() < 3.2 ? "Zoom in to a region" : "No ships here"); s.items = [];
          ctx.setItems([], { noun: "ships", empty: "No ships here: zoom to the Baltic Sea" }); track(); return;
        }
        const inside = inBounds(map), items = [];
        s.feats.forEach((f) => { const p = f.properties; if ((s.type === "all" || p.grp === s.type) && inside(f.geometry.coordinates[0], f.geometry.coordinates[1])) items.push(itemOf(f)); });
        s.items = items;
        s.bar.readout("<b>" + num(items.length) + "</b>&nbsp;ships");
        ctx.setItems(items, { noun: items.length === 1 ? "ship" : "ships", empty: "No ships here", sorts: items.length > 1 ? [["Fastest", (a, b) => b.sog - a.sog], ["A to Z", (a, b) => a.title.localeCompare(b.title)]] : undefined });
        follow(ctx, s, items); track();
      }
      async function load() {
        if (busy) return;
        if (!inView(map, BALTIC, 3.2)) { update(); return; }
        busy = true;
        try {
          if (!vessels || Date.now() - vesselsAt > 600000) { const v = await ctx.getJSON("https://meri.digitraffic.fi/api/ais/v1/vessels"); vessels = {}; v.forEach((x) => { vessels[x.mmsi] = x; }); vesselsAt = Date.now(); }
          const d = await ctx.getJSON("https://meri.digitraffic.fi/api/ais/v1/locations");
          if (!ctx.isOn()) { busy = false; return; }
          s.feats = d.features.map((f) => {
            const p = f.properties, v = vessels[p.mmsi] || {}, c = shipClass(v.shipType), sog = p.sog < 102 ? p.sog : null, mv = sog != null && sog >= 0.5 && p.navStat !== 1 && p.navStat !== 5 ? 1 : 0, hdv = p.heading != null && p.heading < 360;
            return pt(f.geometry.coordinates[0], f.geometry.coordinates[1], { mmsi: p.mmsi, name: v.name || "", type: c[0], cls: c[0], col: c[1], grp: c[2], bcol: c[3], dest: String(v.destination || "").replace(/\s*[<>=]+\s*/g, " - ").trim(), sog, cog: p.cog, nav: p.navStat, hd: hdv ? p.heading : p.cog || 0, hdv, mv, t: p.timestampExternal || 0, imo: v.imo || 0 });
          });
          s.at = Date.now();
          map.getSource("ships").setData(fc(s.feats)); ctx.notice("");
        } catch (e) { ctx.notice("Ships unavailable"); }
        busy = false; update();
      }
      s.moved = debounce(() => { if (Date.now() - s.at > 20000) load(); else update(); }, 400); map.on("moveend", s.moved); load(); s.refresh = setInterval(load, 30000);
      const click = (e) => {
        const f = e.features[0], it = itemOf({ properties: f.properties, geometry: { coordinates: f.geometry.coordinates } });
        openIt(ctx, s.items.find((x) => x.id === it.id) || it);
      };
      s.un = [ctx.pointer("ships", click), ctx.pointer("ships-still", click)];
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); ctx.map.off("moveend", s.moved); (s.un || []).forEach((u) => u()); if (s.bar) s.bar.remove(); ctx.map.setFilter("ships", ["==", ["get", "mv"], 1]); ctx.map.setFilter("ships-still", ["==", ["get", "mv"], 0]); show(ctx.map, ["ships", "ships-still"], false); },
  });

  /* =====================================================================================================================================
     Shared by Live Trains and Live Transit: the transit feeds of src/transit-feeds.js (GTFS-Realtime through the Worker, Amtraker JSON, Entur GraphQL),
     the vehicle reader for each, and the picker of the bottom bar: a Country select and a City select (every feed is in them), a line / operator
     search and an Operator select that shows up when the vehicles in view have more than one.
     ===================================================================================================================================== */
  const MODE = { 0: ["Tram", "#f59f00"], 1: ["Metro", "#e03131"], 2: ["Train", "#2f9e44"], 3: ["Bus", "#339af0"], 4: ["Ferry", "#15aabf"], 5: ["Cable tram", "#f59f00"], 6: ["Gondola", "#15aabf"], 7: ["Funicular", "#f59f00"], 11: ["Trolleybus", "#339af0"], 12: ["Monorail", "#e03131"] };
  const MODE_COL = { Train: "#2f9e44", Bus: "#339af0", Tram: "#f59f00", Metro: "#e03131", Ferry: "#15aabf" };
  const modeOf = (t) => (t >= 100 && t < 200 ? 2 : t >= 200 && t < 300 ? 3 : t >= 400 && t < 500 ? 1 : t >= 700 && t < 800 ? 3 : t >= 900 && t < 1000 ? 0 : t >= 1000 && t < 1100 ? 4 : t);
  const STATUS = { 0: "Arriving at a stop", 1: "Stopped at a stop", 2: "On the way" };
  const COUNTRY = { NL: ["Netherlands", "Europe"], CZ: ["Czechia", "Europe"], PL: ["Poland", "Europe"], FI: ["Finland", "Europe"], NO: ["Norway", "Europe"], ES: ["Spain", "Europe"], FR: ["France", "Europe"], US: ["United States", "North America"], CA: ["Canada", "North America"], JP: ["Japan", "Asia"], MY: ["Malaysia", "Asia"], AU: ["Australia", "Oceania"] };
  const CONTINENTS = ["Europe", "North America", "Asia", "Oceania"];
  const ENTUR_OP = { VYG: "Vy", FLT: "Flytoget", GOA: "Go-Ahead", SJN: "SJ Nord", ATB: "AtB", RUT: "Ruter", KOL: "Kolumbus", SKY: "Skyss", BRA: "Brakar", INN: "Innlandstrafikk", NSB: "Vy", FIN: "Troms Fylkestrafikk", NOR: "Nordland", AKT: "Agder Kollektivtrafikk", VKT: "Vestfold og Telemark", TRO: "Troms", MOR: "Møre og Romsdal" };
  const ENTUR_Q_ALL = '{"query":"{vehicles{mode vehicleId line{publicCode lineName} lastUpdated location{latitude longitude} speed delay originName destinationName codespace{codespaceId}}}"}';
  const ENTUR_MODE = { RAIL: "Train", BUS: "Bus", COACH: "Bus", TRAM: "Tram", METRO: "Metro", WATER: "Ferry", FERRY: "Ferry" };
  let gtfsrtLoad = null, transitFeeds = null;
  const loadGtfsrt = () => window.GtfsRt ? Promise.resolve() : (gtfsrtLoad = gtfsrtLoad || new Promise((ok, no) => { const s = document.createElement("script"); s.src = "/js/gtfsrt.js"; s.onload = ok; s.onerror = no; document.head.appendChild(s); }));
  /** the feed list the Worker serves (/api/transit/feeds) and the GTFS-Realtime reader, loaded once */
  async function loadTransitFeeds(ctx) { await loadGtfsrt(); transitFeeds = transitFeeds || (await ctx.getJSON("/api/transit/feeds")); return transitFeeds; }
  const feedBox = (f) => [f.bbox[1], f.bbox[0], f.bbox[3], f.bbox[2]];
  const feedHit = (map, f) => inView(map, feedBox(f), f.minZoom || (f.kind === "amtraker" ? 3 : 4.5));
  const delayText = (m) => (m == null ? "--" : m >= 1 ? m + " min late" : m <= -1 ? -m + " min early" : "On time");
  const statCache = {};
  const stat = (ctx, id) => (statCache[id] = statCache[id] || ctx.getJSON("/data/transit/" + id + ".json").catch(() => null));

  /** Amtraker: minutes late of a train, from its stops (the last stop it left, else the next one): scheduled time against expected time */
  function amtrakDelay(t) {
    const st = t.stations || []; let x = null;
    for (const y of st) if (/^departed$/i.test(y.status)) x = y;
    x = x || st.find((y) => !/^departed$/i.test(y.status));
    if (!x) return null;
    const a = Date.parse(x.dep || x.arr), b = Date.parse(x.schDep || x.schArr);
    return isFinite(a) && isFinite(b) ? Math.round((a - b) / 60000) : null;
  }
  // Amtrak, VIA Rail and Brightline: the Amtraker JSON { trainNumber: [train, ...] }, CORS open, read here directly; the dot color is Amtrak's own (green on time to red late)
  async function readAmtraker(f) {
    const r = await fetch("https://api.amtraker.com/v3/trains"); if (!r.ok) throw new Error(r.status);
    const d = await r.json(), out = [];
    Object.values(d).forEach((a) => a.forEach((t) => {
      if (t.trainState && t.trainState !== "Active" || !isFinite(t.lat) || !isFinite(t.lon)) return;
      const v = t.velocity == null ? -1 : t.velocity * 0.44704;   // mph to m/s
      out.push(pt(t.lon, t.lat, { f: f.id, id: t.trainID || t.trainNum, vl: t.providerShort || "", op: t.providerShort || "", dl: amtrakDelay(t), lb: String(t.trainNum), nm: t.routeName || "", dst: [t.origName, t.destName].filter(Boolean).join(" to "), sm: [t.trainTimely, t.statusMsg].map((x) => String(x || "").trim()).filter(Boolean).join(" · "), nx: t.eventName || "", mode: "Train", col: t.iconColor || "#2f9e44", mv: v > 0.5 ? 1 : 0, sp: v, st: null, t: t.updatedAt ? Math.floor(Date.parse(t.updatedAt) / 1000) : 0 }));
    }));
    return out;
  }
  // Norway, every mode: Entur's GraphQL (about 3,700 vehicles, 1.2 MB), CORS open
  async function readEntur(f) {
    const r = await fetch("https://api.entur.io/realtime/v1/vehicles/graphql", { method: "POST", headers: { "content-type": "application/json", "ET-Client-Name": "earthdar-site" }, body: ENTUR_Q_ALL });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json(), out = [];
    j.data.vehicles.forEach((v) => {
      if (!v.location || !isFinite(v.location.latitude)) return;
      const md = ENTUR_MODE[v.mode] || "", cs = v.codespace && v.codespace.codespaceId || "", sp = v.speed == null ? -1 : v.speed;
      out.push(pt(v.location.longitude, v.location.latitude, { f: f.id, id: v.vehicleId, vl: v.vehicleId, op: ENTUR_OP[cs] || cs, dl: v.delay == null ? null : Math.round(v.delay / 60), lb: (v.line && v.line.publicCode) || "", nm: (v.line && v.line.lineName) || "", dst: [v.originName, v.destinationName].filter(Boolean).join(" to "), mode: md, col: MODE_COL[md] || "#c0c8d0", mv: sp < 0 ? 1 : sp > 0.5 ? 1 : 0, sp, st: null, t: v.lastUpdated ? Math.floor(Date.parse(v.lastUpdated) / 1000) : 0 }));
    });
    return out;
  }
  /** the vehicles of one feed as map points (properties: f feed, id, vl label, lb line, nm route name, dst, op operator, dl delay in minutes or null, mode, col, mv, sp m/s or -1, st, t seconds) */
  async function readFeed(ctx, f) {
    if (f.kind === "amtraker") return readAmtraker(f);
    if (f.kind === "entur") return readEntur(f);
    const r = await fetch("/api/transit/" + f.id); if (!r.ok) throw new Error(r.status);
    const d = window.GtfsRt.vehicles(new Uint8Array(await r.arrayBuffer())), st = await stat(ctx, f.id), routes = (st && st.routes) || {}, now = Date.now() / 1000, out = [];
    d.vehicles.forEach((v) => {
      if (Math.abs(v.lat) < 1 && Math.abs(v.lon) < 1 || Math.abs(v.lon) > 180 || Math.abs(v.lat) > 90) return;
      if (v.time && now - v.time > 600) return;   // a stale position: the vehicle left the feed
      const ro = routes[v.route] || routes[v.trip && st && st.trips && st.trips[v.trip]] || null, md = ro ? MODE[modeOf(ro[2])] : null, col = ro && ro[3] ? "#" + ro[3] : md ? md[1] : "#c0c8d0";
      out.push(pt(v.lon, v.lat, { f: f.id, id: v.id, vl: v.label, op: "", dl: null, lb: ro ? ro[0] || ro[1] || "" : String(v.route || "").length <= 4 ? v.route : "", nm: ro ? ro[1] || "" : "", mode: md ? md[0] : "", col, mv: v.status === 1 || (v.speed != null && v.speed < 0.5) ? 0 : 1, sp: v.speed == null ? -1 : v.speed, st: v.status, t: v.time }));
    });
    return out;
  }

  /* the picker of the bottom bar. items: [{ id, label, cc (country code), box [w, s, e, n] }]. A change flies the map; track() follows the map back into the selects. */
  const PICK_CSS = ".tr-pick{display:flex;flex-wrap:nowrap;align-items:stretch}.tr-pick>select,.tr-pick>input{min-height:47px;height:auto;border:0;border-left:1px solid var(--ink);border-radius:0;background:var(--paper);color:var(--ink);font:700 .85rem/1 var(--font-head,inherit);padding:0 10px;max-width:190px;min-width:0}.tr-pick>:first-child{border-left:0}.tr-pick>input{font-weight:400;width:150px}.tr-pick>[hidden]{display:none}" +
    "#bar .slot-ctl:has(.tr-pick){flex-wrap:nowrap;overflow-x:auto;scrollbar-width:thin}#bar .slot-ctl:has(.tr-pick) .dock-part{flex:none;flex-wrap:nowrap;border-top:0;margin-top:0;border-left:1px solid var(--ink)}#bar .slot-ctl:has(.tr-pick) .dock-part:first-child{border-left:0}" +
    ".tr-bar{flex-wrap:nowrap}.tr-bar .tabs{flex-wrap:nowrap}.tr-bar .tabs>button{min-width:0!important;padding:0 10px!important;white-space:nowrap}#bar .slot-ctl .tr-bar .readout{order:-1;flex:none;white-space:nowrap;overflow-wrap:normal;min-width:104px;padding:0 12px;border-right:1px solid var(--ink)}";
  function pickerCss() { if (document.getElementById("tr-pick-css")) return; const st = document.createElement("style"); st.id = "tr-pick-css"; st.textContent = PICK_CSS; document.head.appendChild(st); }
  function geoPicker(ctx, map, o) {
    pickerCss();
    const E = ctx.esc, el = ctx.dock("filters"); el.classList.add("tr-pick");
    el.innerHTML = '<select class="cc" aria-label="Country" title="Country"></select><select class="ct" aria-label="City" title="City"></select>' +
      (o.search ? '<input class="q" type="search" placeholder="Line or operator" aria-label="Search lines and operators" title="Search by line, route, vehicle or operator" autocomplete="off" spellcheck="false">' : "") +
      '<select class="op" aria-label="Operator" title="Operator" hidden></select>';
    const cc = el.querySelector(".cc"), ct = el.querySelector(".ct"), q = el.querySelector(".q"), op = el.querySelector(".op");
    let items = [];
    const ccName = (c) => (COUNTRY[c] ? COUNTRY[c][0] : c);
    const union = (list) => list.reduce((b, i) => (b ? [Math.min(b[0], i.box[0]), Math.min(b[1], i.box[1]), Math.max(b[2], i.box[2]), Math.max(b[3], i.box[3])] : i.box.slice()), null);
    const opt = (v, t) => '<option value="' + E(v) + '">' + E(t) + "</option>";
    function fillCountries() {
      const codes = [...new Set(items.map((i) => i.cc))], by = {};
      codes.forEach((c) => { const k = (COUNTRY[c] || [])[1] || "Other"; (by[k] = by[k] || []).push(c); });
      cc.innerHTML = opt("", "Country") + Object.keys(by).sort((a, b) => (CONTINENTS.indexOf(a) + 1 || 99) - (CONTINENTS.indexOf(b) + 1 || 99)).map((k) => '<optgroup label="' + E(k) + '">' + by[k].sort((a, b) => ccName(a).localeCompare(ccName(b))).map((c) => opt(c, ccName(c))).join("") + "</optgroup>").join("");
    }
    function fillCities(code) {
      const list = items.filter((i) => !code || i.cc === code).sort((a, b) => a.label.localeCompare(b.label));
      if (code) ct.innerHTML = opt("", "City") + (list.length > 1 ? opt("*" + code, "All of " + ccName(code)) : "") + list.map((i) => opt(i.id, i.label)).join("");
      else {
        const codes = [...new Set(list.map((i) => i.cc))].sort((a, b) => ccName(a).localeCompare(ccName(b)));
        ct.innerHTML = opt("", "City") + codes.map((c) => '<optgroup label="' + E(ccName(c)) + '">' + list.filter((i) => i.cc === c).map((i) => opt(i.id, i.label)).join("") + "</optgroup>").join("");
      }
    }
    cc.addEventListener("change", () => {
      fillCities(cc.value); ct.value = "";
      if (!cc.value) return;
      const list = items.filter((i) => i.cc === cc.value); ct.value = list.length > 1 ? "*" + cc.value : list[0].id;
      fit(map, union(list), list.length > 1 ? 7 : 12);
    });
    ct.addEventListener("change", () => {
      const v = ct.value; if (!v) return;
      if (v[0] === "*") { fit(map, union(items.filter((i) => i.cc === v.slice(1))), 7); return; }
      const i = items.find((x) => x.id === v); if (!i) return;
      if (cc.value !== i.cc) { cc.value = i.cc; fillCities(i.cc); ct.value = i.id; }
      fit(map, i.box, 12);
    });
    let tq; if (q) q.addEventListener("input", () => { clearTimeout(tq); tq = setTimeout(() => o.onQuery && o.onQuery(q.value.trim().toLowerCase()), 200); });
    op.addEventListener("change", () => o.onOperator && o.onOperator(op.value));
    return {
      el,
      setItems(list) { items = list; const c0 = cc.value; fillCountries(); cc.value = c0; fillCities(c0); },
      /** the select that follows the map: the smallest item box around the middle of the view */
      track() {
        if (!items.length) return;
        const c = map.getCenter(); if (map.getZoom() < 3) return;
        if (ct.value && ct.value[0] === "*") { const b = union(items.filter((i) => i.cc === ct.value.slice(1))); if (b && c.lng >= b[0] && c.lng <= b[2] && c.lat >= b[1] && c.lat <= b[3]) return; }
        const hit = items.filter((i) => c.lng >= i.box[0] && c.lng <= i.box[2] && c.lat >= i.box[1] && c.lat <= i.box[3]).sort((a, b) => (a.box[2] - a.box[0]) * (a.box[3] - a.box[1]) - (b.box[2] - b.box[0]) * (b.box[3] - b.box[1]))[0];
        if (!hit) return;
        if (cc.value !== hit.cc) { cc.value = hit.cc; fillCities(hit.cc); }
        ct.value = hit.id;
      },
      /** operators of the vehicles in view: [[value, count]]; the select is shown when there are two or more */
      setOperators(list) {
        const keep = op.value, sorted = list.slice().sort((a, b) => b[1] - a[1]);
        if (sorted.length < 2) { const had = op.value; op.hidden = true; op.innerHTML = ""; if (had && o.onOperator) o.onOperator(""); return; }
        op.innerHTML = opt("", "Operator") + sorted.slice(0, 60).map((r) => opt(r[0], r[0] + " (" + num(r[1]) + ")")).join("");
        op.value = sorted.some((r) => r[0] === keep) ? keep : ""; op.hidden = false;
        if (op.value !== keep && o.onOperator) o.onOperator(op.value);
      },
      remove() { el.remove(); },
    };
  }
  const hayOf = (p) => ((p.lb || "") + " " + (p.nm || "") + " " + (p.vl || "") + " " + (p.op || "") + " " + (p.dst || "")).toLowerCase();

  /* =====================================================================================================================================
     Trains: Finland (Digitraffic) and Norway (Entur), positions every 20 s, plus every rail feed of src/transit-feeds.js (Amtrak, VIA Rail and Brightline, Spain,
     the Netherlands, Czechia, Brisbane, Adelaide, Boston, Denver, Utah, Cleveland, Minneapolis). Finland's line, route and delay come from one query of all running trains (every 60 s).
     Filters: Region (country and city), line / operator search, Operator, Trains (all or moving), Delay (all or 5 minutes and more late), Type (passenger or freight).
     ===================================================================================================================================== */
  const TRAIN_Q = '{"query":"{vehicles(mode:RAIL){codespace{codespaceId} line{publicCode lineName} lastUpdated location{latitude longitude} speed delay originName destinationName vehicleId}}"}';
  const FI_Q = '{"query":"{ currentlyRunningTrains { trainNumber commuterLineid cancelled trainType { name } timeTableRows { station { name } actualTime differenceInMinutes } } }"}';
  const FI_TYPE = { IC: "InterCity", S: "Pendolino", PYO: "Night train", P: "Express", H: "Regional", HDM: "Regional", HSM: "Regional", HL: "Commuter", HLV: "Commuter", T: "Freight", MV: "Empty stock", VET: "Locomotive", LIV: "Locomotive", MUV: "Work train", TYO: "Work train" };
  const FI_OTHER = new Set(["T", "MV", "VET", "LIV", "MUV", "TYO"]);   // freight and service runs: not passenger trains
  const LATE_MIN = 5;
  const stationName = (s) => String(s && s.name || "").replace(/ asema$/, "");
  let fiTrains = null, fiTrainsAt = 0;
  async function loadFiTrains(ctx) {   // { trainNumber: { line, type, from, to, delay, cancelled } }
    if (fiTrains && Date.now() - fiTrainsAt < 60000) return fiTrains;
    const r = await fetch("https://rata.digitraffic.fi/api/v2/graphql/graphql", { method: "POST", headers: { "content-type": "application/json", "Digitraffic-User": "earthdar-site" }, body: FI_Q });
    if (!r.ok) throw new Error(r.status);
    const j = await r.json(), m = {};
    j.data.currentlyRunningTrains.forEach((t) => {
      const rows = t.timeTableRows || [], done = rows.filter((x) => x.actualTime), last = done[done.length - 1];
      m[t.trainNumber] = { line: t.commuterLineid || "", type: t.trainType && t.trainType.name || "", from: stationName(rows[0] && rows[0].station), to: stationName(rows[rows.length - 1] && rows[rows.length - 1].station), delay: last && last.differenceInMinutes != null ? last.differenceInMinutes : null, cancelled: !!t.cancelled };
    });
    fiTrains = m; fiTrainsAt = Date.now(); return m;
  }
  const BASE_TRAIN_REGIONS = [{ id: "fi", label: "Finland", cc: "FI", box: FI }, { id: "no", label: "Norway", cc: "NO", box: NO }];
  Earthdar.register({
    id: "trains", cat: "transport", label: "Trains", title: "Live Trains", kind: "points", help: "Live trains: Finland, Norway, Spain, the Netherlands, Czechia, Australia, the US and Canada (Amtrak, VIA Rail); a filled square is moving, an empty one is standing",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      const sq = (fill) => (g) => { g.fillStyle = fill; g.strokeStyle = "#000"; g.lineWidth = 2.4; g.fillRect(5, 5, 18, 18); g.strokeRect(5, 5, 18, 18); };
      icon(map, "train-mv", 28, sq("#2fb457")); icon(map, "train-st", 28, sq("#eaf6ff"));
      if (!map.getSource("trains")) {
        map.addSource("trains", { type: "geojson", data: fc([]) });
        map.addLayer({ id: "trains", type: "symbol", source: "trains", layout: { "icon-image": ["case", ["==", ["get", "mv"], 1], "train-mv", "train-st"], "icon-size": ["interpolate", ["linear"], ["zoom"], 3, 0.4, 9, 0.8], "icon-allow-overlap": true, "icon-ignore-placement": true } });
        map.addLayer({ id: "trains-lbl", type: "symbol", source: "trains", minzoom: 7, layout: { "text-field": ["get", "lb"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-offset": [0, 1.5], "text-allow-overlap": false }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.6 } });
      }
      show(map, ["trains", "trains-lbl"], true);
      s.mode = "all"; s.late = "all"; s.kind = "all"; s.q = ""; s.op = ""; s.feats = []; s.at = 0; s.items = []; s.fi = {}; s.kit = []; s.kitById = {}; s.kitVs = {};
      s.pick = geoPicker(ctx, map, { search: true, onQuery(v) { s.q = v; render(); update(); }, onOperator(v) { s.op = v; render(); update(); } });
      s.pick.setItems(BASE_TRAIN_REGIONS);
      const tabs = (key, label, options, onChange) => ({ key, label, options, value: "all", onChange });
      s.bar = ctx.filters([
        tabs("mode", "Show trains", [["all", "All"], ["moving", "Moving"]], (v) => { s.mode = v; render(); update(); }),
        tabs("late", "Delay: trains running " + LATE_MIN + " minutes or more late", [["all", "Any delay"], ["late", "Late"]], (v) => { s.late = v; render(); update(); }),
        tabs("kind", "Train type", [["all", "All types"], ["pass", "Passenger"], ["other", "Freight"]], (v) => { s.kind = v; render(); update(); }),
      ], { readout: true });
      s.bar.el.classList.add("tr-bar");
      // kit feeds (the rail feeds of src/transit-feeds.js) come after the feed list is loaded
      loadTransitFeeds(ctx).then((list) => {
        if (!ctx.isOn()) return;
        s.kit = list.filter((f) => f.trains && f.kind !== "entur"); s.kit.forEach((f) => { s.kitById[f.id] = f; });
        s.pick.setItems(BASE_TRAIN_REGIONS.concat(s.kit.map((f) => ({ id: f.id, label: f.name, cc: f.country, box: feedBox(f) }))));
        s.pick.track(); load();
      }).catch(() => {});
      const visible = (p) => {
        if (s.mode === "moving" && p.mv !== 1) return false;
        if (s.late === "late" && !(p.dl != null && p.dl >= LATE_MIN)) return false;
        if (s.kind !== "all" && p.ty !== s.kind) return false;
        if (s.op && p.op !== s.op) return false;
        if (s.q && hayOf(p).indexOf(s.q) < 0 && String(p.n).toLowerCase().indexOf(s.q) < 0) return false;
        return true;
      };
      const itemOf = (f) => {
        const p = f.properties, ll = f.geometry.coordinates.slice(), no = p.c === "no", kit = p.c === "x", fi = !no && !kit && s.fi[p.n] || {};
        if (kit) {
          const fd = s.kitById[p.f] || {}, title = (p.lb ? "Train " + p.lb : "Train") + (p.nm ? " · " + p.nm : ""), sub = [p.dst, p.dl != null ? delayText(p.dl) : p.sm].filter(Boolean).join(" · ") || fd.name || "";
          return lazyItem(s, { id: "tx" + p.f + "|" + p.n, lngLat: ll, badge: String(p.lb || p.op || "?").slice(0, 4), badgeColor: p.mv ? "#2fb457" : "#eaf6ff", title, sub, late: p.dl == null ? -999 : p.dl },
            () => ({ title, sub: fd.name || "", rows: [["Line", p.lb || "--"], ["Route", p.nm || p.dst || "--"], ["Operator", p.op || "--"], ["Delay", p.dl != null ? delayText(p.dl) : p.sm || "--"], ["Next stop", p.nx || "--"], ["Speed", p.sp >= 0 ? kmh(p.sp * 3.6) : "--"], ["Status", p.mv ? "Moving" : "Standing"], ["Updated", p.t ? hhmm(p.t * 1000) : "--"], ["Source", (fd.credit || "") + (fd.licence ? ", " + fd.licence : "")]] }));
        }
        const line = no ? p.lb : fi.line || fi.type || "", title = no ? "Line " + (p.lb || "?") : fi.line ? "Commuter " + fi.line : (FI_TYPE[fi.type] || fi.type || "Train") + " " + p.n;
        const route = no ? p.rt || "" : fi.from && fi.to ? fi.from + " to " + fi.to : "";
        const dm = no ? p.dl : fi.delay;
        const sub = [route, fi.cancelled ? "Canceled" : dm != null ? delayText(dm) : ""].filter(Boolean).join(" · ") || (no ? "Norway" : "Finland");
        return lazyItem(s, { id: "t" + p.c + p.n, lngLat: ll, badge: String(line || (no ? "NO" : "FI")).slice(0, 4), badgeColor: p.mv ? "#2fb457" : "#eaf6ff", title, sub, late: fi.cancelled ? 999 : dm == null ? -999 : dm },
          () => ({ title, sub: no ? "Norway" : "Finland", rows: [["Line", no ? p.lb || "--" : fi.line || FI_TYPE[fi.type] || fi.type || "--"]].concat(no ? [["Operator", p.op || "--"]] : [["Train", String(p.n)]], [["Route", route || "--"], ["Delay", fi.cancelled ? "Canceled" : delayText(dm)], ["Speed", p.sp >= 0 ? kmh(p.sp) : "--"]], no ? [] : [["Status", p.mv ? "Moving" : "Standing"]], [["Updated", p.t ? hhmm(p.t) : "--"], ["Source", no ? "Entur, NLOD" : "Fintraffic / digitraffic.fi, CC BY 4.0"]]),
            link: no ? { href: "https://developer.entur.org/", label: "Source site" } : { href: "https://www.digitraffic.fi/en/railway-traffic/", label: "Source site" } }));
      };
      const wantNow = () => ({ fi: inView(map, FI, 3.2), no: inView(map, NO, 3.2), kit: s.kit.filter((f) => feedHit(map, f)) });
      let shown = [];
      function render() {   // the map shows what the filters let through
        shown = s.feats.filter((f) => visible(f.properties));
        map.getSource("trains").setData(fc(shown));
      }
      let busy = false;
      function update() {
        if (!ctx.isOn()) return;
        const w = wantNow();
        if (!w.fi && !w.no && !w.kit.length) {
          s.bar.readout(map.getZoom() < 3 ? "Zoom in to a region" : "No trains here"); s.items = []; s.pick.setOperators([]);
          ctx.setItems([], { noun: "trains", empty: "No live trains here: pick a region" }); s.pick.track(); return;
        }
        const inside = inBounds(map), items = [], ops = {};
        s.feats.forEach((f) => { const p = f.properties; if (inside(f.geometry.coordinates[0], f.geometry.coordinates[1])) { if (p.op) ops[p.op] = (ops[p.op] || 0) + 1; } });
        shown.forEach((f) => { if (inside(f.geometry.coordinates[0], f.geometry.coordinates[1])) items.push(itemOf(f)); });
        s.items = items.slice(0, 600);
        s.pick.setOperators(Object.entries(ops));
        s.bar.readout("<b>" + num(items.length) + "</b>&nbsp;trains");
        ctx.setItems(s.items, { noun: items.length === 1 ? "train" : "trains", empty: "No trains here", sorts: items.length > 1 ? [["Late first", (a, b) => b.late - a.late], ["A to Z", (a, b) => a.title.localeCompare(b.title)]] : undefined });
        follow(ctx, s, s.items); s.pick.track();
      }
      async function load() {
        if (busy) return;
        const w = wantNow();
        if (!w.fi && !w.no && !w.kit.length) { update(); return; }
        busy = true;
        const feats = [], kitFeats = {}; let failed = 0;
        await Promise.all([
          w.fi && Promise.all([ctx.getJSON("https://rata.digitraffic.fi/api/v1/train-locations/latest/"), loadFiTrains(ctx).catch(() => s.fi)]).then(([a, info]) => { s.fi = info; a.forEach((t) => { const i = info[t.trainNumber] || {}, other = FI_OTHER.has(i.type); feats.push(pt(t.location.coordinates[0], t.location.coordinates[1], { c: "fi", n: t.trainNumber, dd: t.departureDate, lb: String(t.trainNumber), mv: t.speed > 0 ? 1 : 0, sp: t.speed, t: t.timestamp, dl: i.cancelled ? null : i.delay == null ? null : i.delay, ty: other ? "other" : "pass", op: other ? "" : "VR" })); }); }).catch(() => failed++),
          w.no && fetch("https://api.entur.io/realtime/v1/vehicles/graphql", { method: "POST", headers: { "content-type": "application/json", "ET-Client-Name": "earthdar-site" }, body: TRAIN_Q }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
            .then((j) => j.data.vehicles.forEach((v) => { const cs = v.codespace && v.codespace.codespaceId || ""; feats.push(pt(v.location.longitude, v.location.latitude, { c: "no", n: v.vehicleId, lb: (v.line && v.line.publicCode) || "", rt: (v.line && v.line.lineName) || "", dl: v.delay == null ? null : Math.round(v.delay / 60), mv: v.speed == null ? 1 : v.speed > 0 ? 1 : 0, sp: v.speed == null ? -1 : Math.round(v.speed * 3.6), t: v.lastUpdated, ty: "pass", op: ENTUR_OP[cs] || cs })); })).catch(() => failed++),
          ...w.kit.map((f) => readFeed(ctx, f).then((a) => { kitFeats[f.id] = a.filter((x) => f.trains === "only" || x.properties.mode === "Train"); }).catch(() => failed++)),
        ]);
        if (ctx.isOn()) {
          Object.assign(s.kitVs, kitFeats);
          Object.keys(s.kitVs).forEach((id) => s.kitVs[id].forEach((x) => { const p = x.properties; feats.push(pt(x.geometry.coordinates[0], x.geometry.coordinates[1], { c: "x", f: p.f, n: p.f + "|" + p.id, lb: String(p.lb || ""), nm: p.nm, dst: p.dst, op: p.op, dl: p.dl, mv: p.mv, sp: p.sp, sm: p.sm, nx: p.nx, vl: p.vl, t: p.t, ty: "pass" })); }));
          s.feats = feats; s.at = Date.now(); render(); ctx.notice(failed ? "Some train data is unavailable" : "");
        }
        busy = false; update();
      }
      s.moved = debounce(() => { if (Date.now() - s.at > 15000) load(); else update(); }, 400); map.on("moveend", s.moved); load(); s.refresh = setInterval(load, 20000);
      s.un = [ctx.pointer("trains", (e) => {
        const f = e.features[0], it = itemOf({ properties: f.properties, geometry: { coordinates: f.geometry.coordinates } });
        openIt(ctx, s.items.find((x) => x.id === it.id) || it);
      })];
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); ctx.map.off("moveend", s.moved); (s.un || []).forEach((u) => u()); if (s.bar) s.bar.remove(); if (s.pick) s.pick.remove(); ctx.map.setFilter("trains", null); ctx.map.setFilter("trains-lbl", null); show(ctx.map, ["trains", "trains-lbl"], false); },
  });

  /* =====================================================================================================================================
     Live Transit: buses, trams, metro, trains and ferries from the open feeds of src/transit-feeds.js (research/transit-feeds*.md), every 20 s.
     The Worker relays a GTFS-Realtime feed's bytes (/api/transit/<id>, cached 15 s); public/js/gtfsrt.js decodes them here. Route names, colors and vehicle types come from
     /data/transit/<id>.json (pipeline/transit: the agency's own timetable file), and the route lines from /data/transit/<id>-lines.json. Both are optional:
     without them a vehicle is a plain dot with the route code the feed gives.
     Bar: Country and City selects (every feed), line / operator search, Operator select (when the vehicles in view have several), Type tabs, the count first.
     ===================================================================================================================================== */
  Earthdar.register({
    id: "transit", cat: "transport", label: "Transit", title: "Live Public Transport", kind: "points", help: "Buses, trams, metro, trains and ferries in cities with open live data; pick a city or zoom in",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      if (!map.getSource("transit")) {
        map.addSource("transit-lines", { type: "geojson", data: fc([]) });
        map.addLayer({ id: "transit-lines", type: "line", source: "transit-lines", minzoom: 9, layout: { "line-join": "round", "line-cap": "round" }, paint: { "line-color": ["get", "col"], "line-opacity": 0.75, "line-width": ["interpolate", ["linear"], ["zoom"], 9, 0.8, 13, 2.2, 16, 4] } });
        map.addSource("transit", { type: "geojson", data: fc([]) });
        map.addLayer({ id: "transit", type: "circle", source: "transit", paint: { "circle-color": ["get", "col"], "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 2.5, 9, 4.5, 14, 8], "circle-stroke-color": "#000", "circle-stroke-width": ["interpolate", ["linear"], ["zoom"], 4, 0.6, 12, 1.4], "circle-opacity": ["case", ["==", ["get", "mv"], 1], 1, 0.6] } });
        map.addLayer({ id: "transit-lbl", type: "symbol", source: "transit", minzoom: 12, layout: { "text-field": ["get", "lb"], "text-font": ["Noto Sans Bold"], "text-size": 11, "text-offset": [0, 1.4], "text-allow-overlap": false }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.6 } });
      }
      show(map, ["transit-lines", "transit", "transit-lbl"], true);
      s.mode = "all"; s.q = ""; s.op = ""; s.vs = {}; s.items = []; s.at = 0; s.shown = [];
      s.pick = geoPicker(ctx, map, { search: true, onQuery(v) { s.q = v; render(); update(); }, onOperator(v) { s.op = v; render(); update(); } });
      s.bar = ctx.filters([{ key: "mode", label: "Type", options: [["all", "All"], ["Bus", "Bus"], ["Tram", "Tram"], ["Metro", "Metro"], ["Train", "Train"], ["Ferry", "Ferry"]], value: "all", onChange(v) { s.mode = v; applyMode(); render(); update(); } }], { readout: true });
      s.bar.el.classList.add("tr-bar"); s.bar.readout("Loading");
      function applyMode() { const f = s.mode === "all" ? null : ["==", ["get", "mode"], s.mode]; map.setFilter("transit-lines", f); }
      applyMode();
      try { await loadTransitFeeds(ctx); } catch (e) { if (ctx.isOn()) { s.bar.readout("Unavailable"); ctx.notice("Transit data is unavailable"); } return; }
      if (!ctx.isOn()) return;
      const feedById = Object.fromEntries(transitFeeds.map((f) => [f.id, f]));
      s.pick.setItems(transitFeeds.map((f) => ({ id: f.id, label: f.name, cc: f.country, box: feedBox(f) })));
      const visible = (p) => (s.mode === "all" || p.mode === s.mode) && (!s.op || p.op === s.op) && (!s.q || hayOf(p).indexOf(s.q) >= 0);
      const itemOf = (p, ll) => {
        const f = feedById[p.f] || {}, m = p.mode || "Transit";
        const title = (p.lb ? m + " " + p.lb : m) + (p.nm ? " · " + p.nm : "");
        return lazyItem(s, { id: "v" + p.f + "|" + p.id, lngLat: ll, badge: String(p.lb || "?").slice(0, 4), badgeColor: p.col, title, sub: [p.op || f.name, p.dl != null ? delayText(p.dl) : p.mv ? (p.sp >= 0 ? Math.round(p.sp * 3.6) + " km/h" : "Moving") : "Stopped"].filter(Boolean).join(" · "), sp: p.sp >= 0 ? p.sp : 0 },
          () => ({ title, sub: f.name || "", rows: [["Type", m], ["Route", p.nm || p.lb || "--"], ["Trip", p.dst || "--"], ["Operator", p.op || "--"], ["Delay", p.dl != null ? delayText(p.dl) : "--"], ["Next stop", p.nx || "--"], ["Vehicle", p.vl || "--"], ["Status", p.sm || (p.st != null ? STATUS[p.st] || "--" : "--")], ["Speed", p.sp >= 0 ? kmh(p.sp * 3.6) : "--"], ["Updated", p.t ? hhmm(p.t * 1000) : "--"], ["Data", (f.credit || "") + (f.licence ? ", " + f.licence : "")]] }));
      };
      function render() {   // what the filters let through goes on the map
        const all = []; Object.values(s.vs).forEach((a) => a.forEach((f) => { if (visible(f.properties)) all.push(f); }));
        s.shown = all; map.getSource("transit").setData(fc(all));
      }
      function update() {
        if (!ctx.isOn()) return;
        const inside = inBounds(map), items = [], dist = fromCenter(map), want = transitFeeds.filter((f) => feedHit(map, f)), ops = {};
        if (!want.length) { s.bar.readout(map.getZoom() < 4.5 ? "Zoom in to a city" : "No live transit here"); s.items = []; s.pick.setOperators([]); ctx.setItems([], { noun: "vehicles", empty: "No live transit data here yet: pick a city" }); s.pick.track(); return; }
        Object.values(s.vs).forEach((arr) => arr.forEach((f) => { const p = f.properties; if (inside(f.geometry.coordinates[0], f.geometry.coordinates[1]) && (s.mode === "all" || p.mode === s.mode) && p.op) ops[p.op] = (ops[p.op] || 0) + 1; }));
        s.shown.forEach((f) => { if (inside(f.geometry.coordinates[0], f.geometry.coordinates[1])) { const it = itemOf(f.properties, f.geometry.coordinates.slice()); it.d = dist(it.lngLat[0], it.lngLat[1]); items.push(it); } });
        items.sort((a, b) => a.d - b.d); s.items = items.slice(0, 400);
        s.pick.setOperators(Object.entries(ops));
        s.bar.readout("<b>" + num(items.length) + "</b>&nbsp;vehicles");
        ctx.setItems(s.items, { noun: items.length === 1 ? "vehicle" : "vehicles", empty: "No vehicles here", sorts: items.length > 1 ? [["Nearest", (a, b) => a.d - b.d], ["Fastest", (a, b) => b.sp - a.sp], ["A to Z", (a, b) => a.title.localeCompare(b.title)]] : undefined });
        follow(ctx, s, s.items); s.pick.track();
      }
      // the route lines of the feeds in view (zoom 9 and closer): /data/transit/<id>-lines.json, kept once loaded
      s.lines = {};
      async function loadLines() {
        if (map.getZoom() < 9) return;
        const want = transitFeeds.filter((f) => feedHit(map, f) && !(f.id in s.lines)).slice(0, 4);
        if (!want.length) return;
        want.forEach((f) => { s.lines[f.id] = null; });
        await Promise.all(want.map(async (f) => {
          const d = await ctx.getJSON("/data/transit/" + f.id + "-lines.json").catch(() => null); if (!d) return;
          d.features.forEach((x) => { const p = x.properties, md = MODE[modeOf(p.m)]; p.mode = md ? md[0] : ""; p.col = p.c ? "#" + p.c : md ? md[1] : "#8a949e"; });
          s.lines[f.id] = d.features;
        }));
        if (!ctx.isOn()) return;
        const all = []; Object.values(s.lines).forEach((a) => { if (a) all.push(...a); });
        map.getSource("transit-lines").setData(fc(all));
      }
      let busy = false;
      async function load() {
        if (busy) return;
        loadLines();
        const want = transitFeeds.filter((f) => feedHit(map, f)).slice(0, 8);
        if (!want.length) { update(); return; }
        busy = true; let failed = 0;
        await Promise.all(want.map((f) => readFeed(ctx, f).then((a) => { s.vs[f.id] = a; }).catch(() => { failed++; })));
        if (ctx.isOn()) { s.at = Date.now(); render(); ctx.notice(failed ? "Some transit data is unavailable" : ""); }
        busy = false; update();
      }
      s.moved = debounce(() => { loadLines(); if (Date.now() - s.at > 15000) load(); else update(); }, 400); map.on("moveend", s.moved); load(); s.refresh = setInterval(load, 20000);
      s.un = [ctx.pointer("transit", (e) => {
        const f = e.features[0], p = f.properties, ll = f.geometry.coordinates.slice(), it = itemOf(p, ll);
        openIt(ctx, s.items.find((x) => x.id === it.id) || it);
      })];
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.moved) ctx.map.off("moveend", s.moved); (s.un || []).forEach((u) => u()); if (s.bar) s.bar.remove(); if (s.pick) s.pick.remove(); ctx.map.setFilter("transit", null); ctx.map.setFilter("transit-lbl", null); ctx.map.setFilter("transit-lines", null); show(ctx.map, ["transit-lines", "transit", "transit-lbl"], false); },
  });

  /* =====================================================================================================================================
     EV charging stations: Open Charge Map (CC BY providers only), 5-degree cell files built weekly by pipeline/ev/build-ev.mjs.
     STUB until OCM_API_KEY exists: without /data/ev/manifest.json the layer says so and draws nothing.
     ===================================================================================================================================== */
  Earthdar.register({
    id: "ev-chargers", cat: "transport", label: "EV Chargers", title: "EV Charging Stations", kind: "points", help: "Electric car charging stations (Open Charge Map); zoom in to a region",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      if (!map.getSource("ev")) {
        map.addSource("ev", { type: "geojson", data: fc([]), cluster: true, clusterRadius: 40, clusterMaxZoom: 11 });
        map.addLayer({ id: "ev-cluster", type: "circle", source: "ev", filter: ["has", "point_count"], paint: { "circle-color": "#eaf6ff", "circle-stroke-color": "#000", "circle-stroke-width": 2, "circle-radius": ["step", ["get", "point_count"], 12, 30, 15, 300, 19, 3000, 23] } });
        map.addLayer({ id: "ev-count", type: "symbol", source: "ev", filter: ["has", "point_count"], layout: { "text-field": ["get", "point_count_abbreviated"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-allow-overlap": true }, paint: { "text-color": "#000" } });
        map.addLayer({ id: "ev-pt", type: "circle", source: "ev", filter: ["!", ["has", "point_count"]], paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 4, 3, 12, 7], "circle-stroke-color": "#000", "circle-stroke-width": 1.2,
          "circle-color": ["step", ["get", "kw"], "#74c0fc", 22, "#339af0", 50, "#f76707", 150, "#c2255c"] } });
      }
      show(map, ["ev-cluster", "ev-count", "ev-pt"], true);
      s.bar = ctx.filters([], { readout: true }); s.bar.readout("--"); s.items = [];
      let man;
      try { man = await ctx.getJSON("/data/ev/manifest.json"); } catch (e) { if (ctx.isOn()) { const gone = String(e && e.message) === "404"; s.bar.readout(gone ? "Not published yet" : "Unavailable"); ctx.setItems([], { noun: "stations", empty: gone ? "Charging station data is not published yet" : "Charging station data is unavailable" }); } return; }
      if (!ctx.isOn()) return;
      const have = new Set(man.cells), got = {}; let busy = false;
      const kwColor = (kw) => (kw >= 150 ? "#f06595" : kw >= 50 ? "#ffa94d" : kw >= 22 ? "#74c0fc" : "#a5d8ff");
      const itemOf = (r) => {   // r = [lon, lat, kw, connector type ids, operator id, OCM id, title]
        const types = r[3].map((i) => man.ct[i]).filter(Boolean), op = r[4] && man.op[r[4]] || "", ll = [r[0], r[1]], nm = r[6] || "Charging station";
        return lazyItem(s, { id: "e" + r[5], lngLat: ll, badge: r[2] ? String(Math.round(r[2])) : "?", badgeColor: kwColor(r[2]), title: nm, sub: [op, r[2] ? "up to " + Math.round(r[2]) + " kW" : ""].filter(Boolean).join(" · ") || "Power unknown", kw: r[2] || 0 },
          () => ({ title: nm, sub: op, rows: [["Power", r[2] ? "Up to " + Math.round(r[2]) + " kW" : "--"], ["Connectors", types.slice(0, 4).join(", ") || "--"], ["Operator", op || "--"], ["Position", readLL(ll)], ["Source", "Open Charge Map contributors, CC BY 4.0"]], link: { href: "https://openchargemap.org/site/poi/details/" + Number(r[5]), label: "Open Charge Map" } }));
      };
      function update() {
        if (!ctx.isOn()) return;
        if (map.getZoom() < 5) { s.bar.readout("Zoom in to a region"); s.items = []; ctx.setItems([], { noun: "stations", empty: "No stations here: zoom in to a region" }); return; }
        const inside = inBounds(map), items = [];
        (s.rows || []).forEach((r) => { if (inside(r[0], r[1])) items.push(itemOf(r)); });
        const dist = fromCenter(map); items.forEach((it) => { it.d = dist(it.lngLat[0], it.lngLat[1]); });
        s.items = items; s.bar.readout("<b>" + num(items.length) + "</b>&nbsp;stations");
        ctx.setItems(items, { noun: items.length === 1 ? "station" : "stations", empty: "No stations here", sorts: items.length > 1 ? [["Nearest", (a, b) => a.d - b.d], ["Fastest", (a, b) => b.kw - a.kw]] : undefined });
      }
      async function load() {
        if (busy) return;
        if (map.getZoom() < 5) { map.getSource("ev").setData(fc([])); s.shown = ""; s.rows = []; update(); return; }
        const b = map.getBounds(), x0 = Math.floor((b.getWest() + 180) / 5), x1 = Math.floor((b.getEast() + 180) / 5), y0 = Math.floor((Math.max(-90, b.getSouth()) + 90) / 5), y1 = Math.floor((Math.min(89.99, b.getNorth()) + 90) / 5);
        const keys = []; for (let x = x0; x <= x1 && keys.length < 40; x++) for (let y = y0; y <= y1; y++) { const k = ((x % 72) + 72) % 72 + "_" + y; if (have.has(k)) keys.push(k); }
        const sig = keys.join(","); if (sig === s.shown) { update(); return; }
        busy = true;
        try {
          await Promise.all(keys.filter((k) => !got[k]).map(async (k) => { got[k] = await ctx.getJSON("/data/ev/cells/" + k + ".json"); }));
          if (!ctx.isOn()) { busy = false; return; }
          const feats = [], rows = []; keys.forEach((k) => got[k].forEach((r) => { rows.push([r[0], r[1], r[2], r[3], r[4], r[5], r[6]]); feats.push(pt(r[0], r[1], { id: r[5], t: r[6], kw: r[2], ct: r[3].join(","), op: r[4] })); }));
          s.rows = rows; map.getSource("ev").setData(fc(feats)); s.shown = sig; ctx.notice("");
        } catch (e) { ctx.notice("Charging stations unavailable"); }
        busy = false; update();
      }
      s.moved = debounce(load, 400); map.on("moveend", s.moved); load();
      s.un = [
        ctx.pointer("ev-pt", (e) => {
          const id = Number(e.features[0].properties.id), r = (s.rows || []).find((x) => x[5] === id); if (!r) return;
          const it = itemOf(r); openIt(ctx, s.items.find((x) => x.id === it.id) || it);
        }),
        ctx.pointer("ev-cluster", (e) => { const c = e.features[0], at = c.geometry.coordinates.slice(); Promise.resolve(map.getSource("ev").getClusterExpansionZoom(c.properties.cluster_id)).then((z) => map.easeTo({ center: at, zoom: Math.min(z + 0.3, 16), duration: 600 })).catch(() => {}); }),
      ];
    },
    off(ctx) { const s = ctx.state; if (s.moved) ctx.map.off("moveend", s.moved); (s.un || []).forEach((u) => u()); if (s.bar) s.bar.remove(); show(ctx.map, ["ev-cluster", "ev-count", "ev-pt"], false); },
  });
  if (typeof module !== "undefined" && module.exports) module.exports = { amtrakDelay, hayOf, delayText, modeOf, feedBox, FI_OTHER, ENTUR_MODE };   // for tools/transport.test.mjs
})();
