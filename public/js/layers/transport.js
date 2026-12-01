/* Transport layers: live traffic cameras, traffic speeds and road incidents, ships, trains, EV charging stations.
   Everything is keyless and read by the browser: the camera pictures straight from the road agencies (hotlinked, never copied), Finland (Digitraffic) and
   Norway (Entur) live feeds directly, and four small files the GitHub Actions build into R2 (/data/cams, /data/traffic, /data/ev: pipeline/cams, traffic, ev).
   Licenses (the ads flags in the catalog follow them):
     Digitraffic (Finland roads, sea, trains): CC BY 4.0, "even commercially, as long as you credit the source" (digitraffic.fi/en/terms-of-service)
     Entur (Norway trains): NLOD, credit "Entur"        NDW (Netherlands speeds): open data, credit "NDW"
     California Highway Patrol incidents: public feed, terms not read        Transport for NSW: CC BY, credit in the feed
     Camera agencies: see pipeline/cams/build-cams.mjs.   Open Charge Map: CC BY 4.0 providers only. */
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
  const link = (E, u, text) => (/^https:\/\//.test(u || "") ? '<a href="' + E(u) + '" target="_blank" rel="noopener">' + E(text) + "</a>" : E(text));
  const src = (E, html) => '<div class="src">' + html + "</div>";
  /** is the view on a region box [w, s, e, n] (and zoomed in far enough that the box is a sensible part of it) */
  function inView(map, box, minZoom) {
    if (map.getZoom() < (minZoom == null ? 3 : minZoom)) return false;
    const b = map.getBounds(); let w = b.getWest(), e = b.getEast(); if (e < w) e += 360;
    return [-360, 0, 360].some((k) => w <= box[2] + k && e >= box[0] + k) && b.getSouth() <= box[3] && b.getNorth() >= box[1];
  }
  function icon(map, name, size, draw) {
    if (map.hasImage(name)) return name;
    const c = document.createElement("canvas"); c.width = c.height = size; const g = c.getContext("2d");
    g.lineJoin = "miter"; draw(g, size); map.addImage(name, g.getImageData(0, 0, size, size));
    return name;
  }
  /** a dock part: region tabs that fly to a region, and a readout */
  function regionDock(ctx, key, regions) {
    const root = ctx.dock(key);
    root.innerHTML = '<div class="tabs">' + regions.map((r, i) => '<button type="button" data-i="' + i + '">' + ctx.esc(r.label) + "</button>").join("") + '</div><div class="readout">--</div>';
    root.querySelector(".tabs").addEventListener("click", (e) => {
      const b = e.target.closest("button"); if (!b) return;
      const [w, s, ea, n] = regions[+b.dataset.i].box;
      ctx.map.fitBounds([[w, s], [ea, n]], { padding: 40, duration: 1200, maxZoom: 9 });
    });
    return root.querySelector(".readout");
  }
  const debounce = (f, ms) => { let t; return () => { clearTimeout(t); t = setTimeout(f, ms); }; };

  /* =====================================================================================================================================
     Traffic cameras: one registry (/data/cams/cams.json, built daily by pipeline/cams/build-cams.mjs), clustered; a click opens the agency's own picture.
     ===================================================================================================================================== */
  let camsFile = null;
  const SG_API = "https://api.data.gov.sg/v1/transport/traffic-images";
  function openCam(ctx, coords, cam, srcs) {
    const E = ctx.esc, sr = srcs[cam[2]], rels = Array.isArray(cam[4]) ? cam[4] : [cam[4]];
    let k = 0, busy = false, blobUrl = null;
    const pager = rels.length > 1 ? '<div class="tabs" role="group" aria-label="Camera view">' + rels.map((_, j) => '<button type="button" data-k="' + j + '" aria-pressed="' + (j === 0) + '">' + (j + 1) + "</button>").join("") + "</div>" : "";
    const p = ctx.popup(coords, '<div class="cam"><b>' + E(cam[3]) + "</b>" + pager + '<div class="pic"><img alt="" referrerpolicy="no-referrer"><span class="st">Loading</span></div><div class="m cap">&nbsp;</div>' +
      src(E, "Source: " + link(E, sr.url, sr.credit) + " · " + E(sr.lic)) + "</div>", "360px");
    const mh = ctx.map.getContainer().clientHeight; ctx.map.easeTo({ center: coords, offset: [0, Math.min(170, mh * 0.28)], duration: 350 });   // room above the point for the picture
    const el = p.getElement(), img = el.querySelector("img"), st = el.querySelector(".st"), cap = el.querySelector(".cap");
    const setCap = (t, tip) => { cap.textContent = t; cap.title = tip || ""; };
    function swap(url, onOk) { const im = new Image(); im.referrerPolicy = "no-referrer"; im.onload = () => { img.src = url; st.hidden = true; onOk(); }; im.onerror = () => { if (!img.getAttribute("src")) { st.hidden = false; st.textContent = "Picture unavailable"; } }; im.src = url; }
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
      } catch (e) { if (!img.getAttribute("src")) { st.hidden = false; st.textContent = "Picture unavailable"; } }
      busy = false;
    }
    el.addEventListener("click", (e) => {
      const b = e.target.closest("button[data-k]"); if (!b) return;
      k = +b.dataset.k; el.querySelectorAll("button[data-k]").forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
      img.removeAttribute("src"); st.hidden = false; st.textContent = "Loading"; refresh();
    });
    refresh();
    const timer = setInterval(refresh, 60000);   // every minute while the popup is open
    p.on("close", () => { clearInterval(timer); if (blobUrl) URL.revokeObjectURL(blobUrl); });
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
      ctx.dock("n").innerHTML = '<div class="readout"><b>' + f.cams.length.toLocaleString() + "</b>&nbsp;cameras</div>";
      s.un = [
        ctx.pointer("cams-pt", (e) => openCam(ctx, e.features[0].geometry.coordinates.slice(), f.cams[e.features[0].properties.i], f.src)),
        ctx.pointer("cams-cluster", (e) => {
          const c = e.features[0], at = c.geometry.coordinates.slice();
          Promise.resolve(map.getSource("cams").getClusterExpansionZoom(c.properties.cluster_id)).then((z) => map.easeTo({ center: at, zoom: Math.min(z + 0.3, 16), duration: 600 })).catch(() => {});
        }),
      ];
    },
    off(ctx) { (ctx.state.un || []).forEach((u) => u()); show(ctx.map, ["cams-cluster", "cams-count", "cams-pt"], false); },
  });

  /* =====================================================================================================================================
     Traffic: road speeds (Finland live, Netherlands) and incidents (Finland, California, New South Wales), only where the data exists.
     ===================================================================================================================================== */
  const TREG = [
    { id: "fi", label: "Finland", box: FI, every: 300 }, { id: "nl", label: "Netherlands", box: NL, every: 600 },
    { id: "ca", label: "California", box: CA, every: 600 }, { id: "nsw", label: "New South Wales", box: NSW, every: 600 },
  ];
  const humanize = (t) => { const s = String(t || "").toLowerCase().replace(/_/g, " "); return s.charAt(0).toUpperCase() + s.slice(1); };
  const pick = (a, l) => (a.find((x) => x.language === l) || a[0] || {});
  let fiStations = null;
  const TRAFFIC = {   // loaders return { speeds: [features], inc: [features] }
    async fi(ctx) {
      if (!fiStations) fiStations = ctx.getJSON("https://tie.digitraffic.fi/api/tms/v1/stations").then((d) => { const m = {}; d.features.forEach((f) => { if (f.properties.collectionStatus === "GATHERING") m[f.id] = { c: f.geometry.coordinates, n: String(f.properties.names && (f.properties.names.en || f.properties.names.fi) || f.properties.name || "").replace(/^[a-z]{1,3}\d+_/i, "").replace(/_/g, " ") }; }); return m; });
      const [st, data, msg] = await Promise.all([fiStations, ctx.getJSON("https://tie.digitraffic.fi/api/tms/v1/stations/data"), ctx.getJSON("https://tie.digitraffic.fi/api/traffic-message/v1/messages?inactiveHours=0&includeAreaGeometry=false&situationType=TRAFFIC_ANNOUNCEMENT")]);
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
      return { speeds, inc };
    },
    async nl(ctx) { const d = await ctx.getJSON("/data/traffic/nl.json"); return { speeds: d.d.map((r) => pt(r[0], r[1], { r: Math.max(0, Math.min(1, r[2] / 90)), v: r[2], s: "nl" })), inc: [] }; },
    async ca(ctx) { const d = await ctx.getJSON("/data/traffic/ca.json"); return { speeds: [], inc: d.d.map((r) => pt(r[0], r[1], { h: r[2], t: r[6], w: [r[3], r[4]].filter(Boolean).join(", "), tm: r[5], s: "ca" })) }; },
    async nsw(ctx) { const d = await ctx.getJSON("/data/traffic/nsw.json"); return { speeds: [], inc: d.d.map((r) => pt(r[0], r[1], { h: r[2], t: r[4], w: r[3], tm: r[5], s: "nsw" })) }; },
  };
  const TCREDIT = { fi: 'Source: <a href="https://www.digitraffic.fi/en/" target="_blank" rel="noopener">Fintraffic / digitraffic.fi</a>, CC BY 4.0', nl: 'Source: <a href="https://opendata.ndw.nu/" target="_blank" rel="noopener">NDW</a> (Nationale Databank Wegverkeersgegevens)',
    ca: 'Source: <a href="https://www.chp.ca.gov/" target="_blank" rel="noopener">California Highway Patrol</a>', nsw: 'Source: <a href="https://livetraffic.com/" target="_blank" rel="noopener">Transport for NSW</a>' };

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
      const out = regionDock(ctx, "traffic", TREG);
      s.data = {}; s.busy = {};
      async function load() {
        const near = TREG.filter((r) => inView(map, r.box, 3.2));
        if (!near.length) { out.textContent = map.getZoom() < 3.2 ? "Zoom in to a region" : "No data in view"; return; }
        await Promise.all(near.map(async (r) => {
          const d = s.data[r.id];
          if ((d && Date.now() - d.t < r.every * 1000) || s.busy[r.id]) return;
          s.busy[r.id] = true;
          try { s.data[r.id] = Object.assign(await TRAFFIC[r.id](ctx), { t: Date.now() }); ctx.notice(""); } catch (e) { ctx.notice(r.label + " traffic unavailable"); }
          s.busy[r.id] = false;
        }));
        if (!ctx.isOn()) return;
        const speeds = [], inc = []; let sn = 0, cn = 0;
        near.forEach((r) => { const d = s.data[r.id]; if (d) { speeds.push(...d.speeds); inc.push(...d.inc); } });
        sn = speeds.length; cn = inc.length;
        map.getSource("traffic").setData(fc(speeds)); map.getSource("traffic-inc").setData(fc(inc));
        out.innerHTML = "<b>" + sn.toLocaleString() + "</b>&nbsp;sensors · <b>" + cn + "</b>&nbsp;incidents";
      }
      s.moved = debounce(load, 500); map.on("moveend", s.moved); load(); s.refresh = setInterval(load, 60000);
      s.un = [
        ctx.pointer("traffic-pt", (e) => {
          const p = e.features[0].properties, E = ctx.esc;
          ctx.popup(e.features[0].geometry.coordinates, "<b>Road speed</b>" + (p.n ? E(p.n) : "") + "<div class='m'>" + kmh(p.v) + (p.s === "fi" ? "<br>" + p.fp + "% of free-flow speed" : "") + "</div>" + src(E, TCREDIT[p.s]));
        }),
        ctx.pointer("traffic-inc", (e) => {
          const p = e.features[0].properties, E = ctx.esc;
          ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.h || "Incident") + "</b>" + E(p.t || "") + "<div class='m'>" + E(p.w || "") + (p.tm ? "<br>" + E(when(typeof p.tm === "number" ? p.tm : p.tm)) : "") + "</div>" + src(E, TCREDIT[p.s]));
        }),
      ];
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); ctx.map.off("moveend", s.moved); (s.un || []).forEach((u) => u()); show(ctx.map, ["traffic-pt", "traffic-inc"], false); },
  });

  /* =====================================================================================================================================
     Ships: Digitraffic Marine AIS (Finland and the Baltic), refreshed every 30 s while you look at it. (aisstream.io ends on 2026-12-31: not used.)
     ===================================================================================================================================== */
  function shipClass(t) {
    if (t >= 60 && t < 70) return ["Passenger", "#ae3ec9"]; if (t >= 70 && t < 80) return ["Cargo", "#1971c2"]; if (t >= 80 && t < 90) return ["Tanker", "#e03131"];
    if (t === 30) return ["Fishing", "#f08c00"]; if (t === 36 || t === 37) return [t === 36 ? "Sailing" : "Pleasure craft", "#e64980"];
    if ((t >= 31 && t <= 35) || (t >= 50 && t <= 59)) return [{ 31: "Towing", 32: "Towing", 33: "Dredging", 34: "Diving", 35: "Military", 50: "Pilot", 51: "Search and rescue", 52: "Tug", 53: "Port tender", 54: "Anti-pollution", 55: "Law enforcement", 58: "Medical", 59: "Special craft" }[t] || "Special craft", "#0ca678"];
    if (t >= 40 && t < 50) return ["High-speed craft", "#ae3ec9"];
    return ["Other", "#868e96"];
  }
  const SHIP_COLORS = ["#ae3ec9", "#1971c2", "#e03131", "#f08c00", "#e64980", "#0ca678", "#868e96"];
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
      const out = regionDock(ctx, "ships", [{ label: "Finland and the Baltic", box: [17, 57, 31, 66.5] }]);
      let busy = false;
      async function load() {
        if (busy) return;
        if (!inView(map, BALTIC, 3.2)) { out.textContent = map.getZoom() < 3.2 ? "Zoom in to a region" : "No ship data in view"; return; }
        busy = true;
        try {
          if (!vessels || Date.now() - vesselsAt > 600000) { const v = await ctx.getJSON("https://meri.digitraffic.fi/api/ais/v1/vessels"); vessels = {}; v.forEach((x) => { vessels[x.mmsi] = x; }); vesselsAt = Date.now(); }
          const d = await ctx.getJSON("https://meri.digitraffic.fi/api/ais/v1/locations");
          if (!ctx.isOn()) { busy = false; return; }
          const feats = d.features.map((f) => {
            const p = f.properties, v = vessels[p.mmsi] || {}, c = shipClass(v.shipType), sog = p.sog < 102 ? p.sog : null, mv = sog != null && sog >= 0.5 && p.navStat !== 1 && p.navStat !== 5 ? 1 : 0;
            return pt(f.geometry.coordinates[0], f.geometry.coordinates[1], { mmsi: p.mmsi, name: v.name || "", type: c[0], col: c[1], dest: v.destination || "", sog, hd: p.heading != null && p.heading < 360 ? p.heading : p.cog || 0, mv, t: p.timestampExternal || 0, imo: v.imo || 0 });
          });
          map.getSource("ships").setData(fc(feats)); ctx.notice("");
          out.innerHTML = "<b>" + feats.length.toLocaleString() + "</b>&nbsp;ships";
        } catch (e) { ctx.notice("Ships unavailable"); }
        busy = false;
      }
      s.moved = debounce(load, 500); map.on("moveend", s.moved); load(); s.refresh = setInterval(load, 30000);
      const click = (e) => {
        const p = e.features[0].properties, E = ctx.esc;
        ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.name || "MMSI " + p.mmsi) + "</b>" + E(p.type) + "<div class='m'>" + (p.sog != null ? Math.round(p.sog * 10) / 10 + " kn (" + Math.round(p.sog * 1.852) + " km/h)" : "speed unknown") + (p.dest ? "<br>To " + E(p.dest) : "") + (p.t ? "<br>Position " + E(hhmm(p.t)) : "") + "</div>" +
          src(E, 'Source: <a href="https://www.digitraffic.fi/en/marine-traffic/" target="_blank" rel="noopener">Fintraffic / digitraffic.fi</a>, CC BY 4.0'));
      };
      s.un = [ctx.pointer("ships", click), ctx.pointer("ships-still", click)];
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); ctx.map.off("moveend", s.moved); (s.un || []).forEach((u) => u()); show(ctx.map, ["ships", "ships-still"], false); },
  });

  /* =====================================================================================================================================
     Trains: Finland (Digitraffic) and Norway (Entur), refreshed every 20 s.
     ===================================================================================================================================== */
  let fiStationNames = null;
  const TRAIN_Q = '{"query":"{vehicles(mode:RAIL){line{publicCode} lastUpdated location{latitude longitude} speed originName destinationName vehicleId}}"}';
  Earthdar.register({
    id: "trains", cat: "transport", label: "Trains", title: "Live Trains", kind: "points", help: "Trains in Finland and Norway; a filled square is moving, an empty one is standing",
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
      const out = regionDock(ctx, "trains", [{ label: "Finland", box: FI }, { label: "Norway", box: NO }]);
      let busy = false;
      async function load() {
        if (busy) return;
        const wantFI = inView(map, FI, 3.2), wantNO = inView(map, NO, 3.2);
        if (!wantFI && !wantNO) { out.textContent = map.getZoom() < 3.2 ? "Zoom in to a region" : "No train data in view"; return; }
        busy = true;
        const feats = []; let failed = 0;
        await Promise.all([
          wantFI && ctx.getJSON("https://rata.digitraffic.fi/api/v1/train-locations/latest/").then((a) => a.forEach((t) => feats.push(pt(t.location.coordinates[0], t.location.coordinates[1], { c: "fi", n: t.trainNumber, dd: t.departureDate, lb: String(t.trainNumber), mv: t.speed > 0 ? 1 : 0, sp: t.speed, t: t.timestamp })))).catch(() => failed++),
          wantNO && fetch("https://api.entur.io/realtime/v1/vehicles/graphql", { method: "POST", headers: { "content-type": "application/json", "ET-Client-Name": "earthdar-site" }, body: TRAIN_Q }).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
            .then((j) => j.data.vehicles.forEach((v) => feats.push(pt(v.location.longitude, v.location.latitude, { c: "no", n: v.vehicleId, lb: (v.line && v.line.publicCode) || "", mv: v.speed == null ? 1 : v.speed > 0 ? 1 : 0, sp: -1, t: v.lastUpdated, o: v.originName || "", d: v.destinationName || "" })))).catch(() => failed++),
        ]);
        if (ctx.isOn()) {
          map.getSource("trains").setData(fc(feats));
          out.innerHTML = "<b>" + feats.length.toLocaleString() + "</b>&nbsp;trains"; ctx.notice(failed ? "Some train data is unavailable" : "");
        }
        busy = false;
      }
      s.moved = debounce(load, 500); map.on("moveend", s.moved); load(); s.refresh = setInterval(load, 20000);
      s.un = [ctx.pointer("trains", async (e) => {
        const p = e.features[0].properties, E = ctx.esc, at = e.features[0].geometry.coordinates.slice();
        const speed = p.sp >= 0 ? "<br>" + kmh(p.sp) : "";
        if (p.c === "no") {
          ctx.popup(at, "<b>Line " + E(p.lb || "?") + "</b>" + E(p.o && p.d ? p.o + " to " + p.d : "Norway") + "<div class='m'>Updated " + E(hhmm(p.t)) + speed + "</div>" + src(E, 'Source: <a href="https://developer.entur.org/" target="_blank" rel="noopener">Entur</a>, NLOD'));
          return;
        }
        const credit = src(E, 'Source: <a href="https://www.digitraffic.fi/en/railway-traffic/" target="_blank" rel="noopener">Fintraffic / digitraffic.fi</a>, CC BY 4.0');
        const pop = ctx.popup(at, "<b>Train " + E(p.n) + "</b>Finland<div class='m'>Updated " + E(hhmm(p.t)) + speed + "</div>" + credit);
        try {   // what train it is and where it goes: the timetable of this one train, and the station names (once)
          if (!fiStationNames) fiStationNames = ctx.getJSON("https://rata.digitraffic.fi/api/v1/metadata/stations").then((a) => { const m = {}; a.forEach((x) => { m[x.stationShortCode] = x.stationName.replace(/ asema$/, ""); }); return m; });
          const [tr, names] = await Promise.all([ctx.getJSON("https://rata.digitraffic.fi/api/v1/trains/" + p.dd + "/" + p.n), fiStationNames]);
          const t = tr[0]; if (!t || !pop.isOpen()) return;
          const rows = t.timeTableRows || [], a = rows[0], z = rows[rows.length - 1];
          const name = t.commuterLineID ? "Commuter line " + t.commuterLineID : t.trainType + " " + p.n;
          pop.setHTML("<b>" + E(name) + "</b>" + (a && z ? E((names[a.stationShortCode] || a.stationShortCode) + " to " + (names[z.stationShortCode] || z.stationShortCode)) : "Finland") + "<div class='m'>Train " + E(p.n) + " · updated " + E(hhmm(p.t)) + speed + "</div>" + credit);
        } catch (err) { /* the short card stays */ }
      })];
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); ctx.map.off("moveend", s.moved); (s.un || []).forEach((u) => u()); show(ctx.map, ["trains", "trains-lbl"], false); },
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
      const root = ctx.dock("ev"); root.innerHTML = '<div class="readout">--</div>'; const out = root.querySelector(".readout");
      let man;
      try { man = await ctx.getJSON("/data/ev/manifest.json"); } catch (e) { out.textContent = "Charging station data is not published yet"; return; }
      if (!ctx.isOn()) return;
      const have = new Set(man.cells), got = {}; let busy = false;
      async function load() {
        if (busy) return;
        if (map.getZoom() < 5) { out.textContent = "Zoom in to see charging stations"; map.getSource("ev").setData(fc([])); s.shown = ""; return; }
        const b = map.getBounds(), x0 = Math.floor((b.getWest() + 180) / 5), x1 = Math.floor((b.getEast() + 180) / 5), y0 = Math.floor((Math.max(-90, b.getSouth()) + 90) / 5), y1 = Math.floor((Math.min(89.99, b.getNorth()) + 90) / 5);
        const keys = []; for (let x = x0; x <= x1 && keys.length < 40; x++) for (let y = y0; y <= y1; y++) { const k = ((x % 72) + 72) % 72 + "_" + y; if (have.has(k)) keys.push(k); }
        const sig = keys.join(","); if (sig === s.shown) return;
        busy = true;
        try {
          await Promise.all(keys.filter((k) => !got[k]).map(async (k) => { got[k] = await ctx.getJSON("/data/ev/cells/" + k + ".json"); }));
          if (!ctx.isOn()) { busy = false; return; }
          const feats = []; keys.forEach((k) => got[k].forEach((r) => feats.push(pt(r[0], r[1], { id: r[5], t: r[6], kw: r[2], ct: r[3].join(","), op: r[4] }))));
          map.getSource("ev").setData(fc(feats)); s.shown = sig;
          out.innerHTML = "<b>" + feats.length.toLocaleString() + "</b>&nbsp;stations"; ctx.notice("");
        } catch (e) { ctx.notice("Charging stations unavailable"); }
        busy = false;
      }
      s.moved = debounce(load, 400); map.on("moveend", s.moved); load();
      s.un = [
        ctx.pointer("ev-pt", (e) => {
          const p = e.features[0].properties, E = ctx.esc, types = String(p.ct || "").split(",").filter(Boolean).map((i) => man.ct[i]).filter(Boolean);
          ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.t || "Charging station") + "</b>" + E(man.op[p.op] && p.op ? man.op[p.op] : "") + "<div class='m'>" + (p.kw ? "Up to " + Math.round(p.kw) + " kW" : "Power unknown") + (types.length ? "<br>" + E(types.slice(0, 4).join(", ")) : "") + "</div>" +
            src(E, 'Source: <a href="https://openchargemap.org/site/poi/details/' + Number(p.id) + '" target="_blank" rel="noopener">Open Charge Map</a> contributors, CC BY 4.0'));
        }),
        ctx.pointer("ev-cluster", (e) => { const c = e.features[0], at = c.geometry.coordinates.slice(); Promise.resolve(map.getSource("ev").getClusterExpansionZoom(c.properties.cluster_id)).then((z) => map.easeTo({ center: at, zoom: Math.min(z + 0.3, 16), duration: 600 })).catch(() => {}); }),
      ];
    },
    off(ctx) { const s = ctx.state; ctx.map.off("moveend", s.moved); (s.un || []).forEach((u) => u()); show(ctx.map, ["ev-cluster", "ev-count", "ev-pt"], false); },
  });
})();
