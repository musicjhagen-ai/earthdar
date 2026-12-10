/* Australia and New Zealand.
   au-fires    NSW Rural Fire Service, Emergency Victoria, EmergencyWA (DFES) and Queensland Fire Department incidents and warnings
               (NSW, Vic and WA direct, Queensland through the Worker: /api/region/au-qld)
   au-quakes   Geoscience Australia earthquakes, last 7 days (CC BY 4.0, WFS)
   nz-quakes   GeoNet New Zealand earthquakes (CC BY 3.0 NZ)
   nz-volcano  GeoNet volcanic alert levels (CC BY 3.0 NZ)
   nz-alerts   MetService New Zealand CAP warnings and watches with polygons (CC BY 4.0; Worker: /api/region/nz-alerts)
   Every layer: items in the panel list (R.list), a click or a row = the detail in the panel with the source as a row, modes = the tabs in the bar, legend above the bar.
   Needs regions.js loaded first. */
(function () {
  "use strict";
  const R = window.EarthdarRegions;
  const GN = "GeoNet / Earth Sciences New Zealand, CC BY 3.0 NZ";

  /* ---------- Australia: fires and emergency warnings ---------- */
  const LV = { emergency: ["#e03131", 11, "Emergency warning", 3], watch: ["#f76707", 9, "Watch and act", 2], advice: ["#f59f00", 8, "Advice", 1], info: ["#4dabf7", 6, "Information", 0], burn: ["#868e96", 5, "Planned burn", 0] };
  const STATE = { NSW: ["New South Wales", "NSW Rural Fire Service", "https://www.rfs.nsw.gov.au/fire-information/fires-near-me"], VIC: ["Victoria", "Emergency Victoria", "https://emergency.vic.gov.au/respond/"],
    WA: ["Western Australia", "Emergency WA (Department of Fire and Emergency Services)", "https://www.emergency.wa.gov.au/"], QLD: ["Queensland", "Queensland Fire Department", "https://www.qld.gov.au/emergency/dealing-disasters/disaster-warnings"] };
  const level = (t) => { t = String(t || "").toLowerCase(); return /emergency/.test(t) ? "emergency" : /watch/.test(t) ? "watch" : /advice|warning/.test(t) ? "advice" : /burn/.test(t) ? "burn" : "info"; };
  const isFire = (t) => /fire|burn|smoke/i.test(t || "");
  const strip = (h) => String(h || "").replace(/<br\s*\/?>/gi, " · ").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();

  function mk(geom, state, lv, p) {
    const f = R.flat(geom), v = LV[lv], out = [], c = R.center(geom);
    if (!c) return out;
    const props = Object.assign({ state, lv, color: v[0], r: v[1], lvName: v[2], rank: v[3], cx: c[0], cy: c[1], iid: "au-fires:" + state + "-" + (p.title || p.kind) + "-" + c[0].toFixed(2) + "," + c[1].toFixed(2) }, p);
    f.points.slice(0, 1).forEach((pt) => out.push({ type: "Feature", geometry: { type: "Point", coordinates: pt.slice(0, 2) }, properties: props }));
    f.polys.forEach((g) => out.push({ type: "Feature", geometry: g, properties: props }));
    return out;
  }
  function fromNSW(d) {
    return d.features.flatMap((f) => {
      const p = f.properties, m = (k) => ((p.description || "").match(new RegExp(k + ":\\s*([^<]*)", "i")) || [])[1] || "";
      return mk(f.geometry, "NSW", level(p.category), { title: p.title, kind: m("TYPE").trim() || "Incident", status: m("STATUS").trim(), size: m("SIZE").trim(), fire: 1, agency: m("RESPONSIBLE AGENCY").trim(), updated: m("UPDATED").trim(), text: "" });
    });
  }
  function fromVIC(d) {
    return d.features.flatMap((f) => {
      const p = f.properties, cat = p.category1 || p.sourceTitle || "", ev = (p.cap && p.cap.event) || p.category2 || "";
      const lv = /planned burn/i.test(cat + ev) ? "burn" : level(cat);
      const fire = isFire(cat + " " + ev + " " + (p.name || ""));
      if (!fire && lv === "info") return [];   // road crashes, trees down and the like
      return mk(f.geometry, "VIC", lv, { title: (p.location || p.name || "").toString(), kind: ev || cat, status: p.status || "", size: p.size || "", fire: fire ? 1 : 0, agency: p.sourceOrg || "", updated: p.updated || "", text: strip(p.webBody || p.webHeadline || "") });
    });
  }
  function fromWA(d) {   // the DFES warning texts are shown unaltered (tags removed, nothing shortened)
    return (d.warnings || []).flatMap((w) => {
      const t = w["warning-type"] || w.title || "", fire = isFire(t + " " + (w["cap-event-type"] || []).join(" "));
      return ((w["geo-source"] && w["geo-source"].features) || []).flatMap((f) => mk(f.geometry, "WA", level(t), { title: w.title || w.name || t, kind: t, status: "", size: "", fire: fire ? 1 : 0, agency: "DFES", updated: w["published-date-time"] || "", text: strip(w["alert-line"] || w.headline) }));
    });
  }
  function fromQLD(d) {
    // the Worker gives lon/lat (and converts the feed when it sends Web Mercator)
    return d.features.filter((f) => f.geometry).flatMap((f) => mk(f.geometry, "QLD", level(f.properties.level), { title: f.properties.title, kind: "Bushfire", status: f.properties.level, size: "", fire: 1, agency: "Queensland Fire Department", updated: f.properties.updated || "", text: strip(f.properties.text) }));
  }

  Earthdar.register({
    id: "au-fires", cat: "hazards", label: "Australia Fires", title: "Australia Bushfires and Warnings", kind: "points", help: "Australia: bushfires and emergency warnings from New South Wales, Victoria, Western Australia and Queensland",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.mode = ctx.store.get("au.fires", "fire"); s.byId = {};
      R.ensure(map, "au-fires", [
        { id: "au-fires-fill", type: "fill", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": ["get", "color"], "fill-opacity": 0.3 } },
        { id: "au-fires-line", type: "line", filter: ["==", ["geometry-type"], "Polygon"], paint: { "line-color": "#000", "line-width": 1 } },
        { id: "au-fires", type: "circle", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": ["get", "r"], "circle-color": ["get", "color"], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 1.5 } },
      ], null, "NSW Rural Fire Service, Emergency Victoria, Emergency WA (DFES), Queensland Fire Department");
      R.show(map, ["au-fires-fill", "au-fires-line", "au-fires"], true);
      s.legend = ctx.legend({ key: "au-fire-level", lo: "Burn", hi: "Emergency", grad: R.stops([LV.burn[0], LV.info[0], LV.advice[0], LV.watch[0], LV.emergency[0]]) });
      s.state = "all"; s.lvl = "0";
      s.bar = ctx.filters([
        { key: "mode", label: "Show", value: s.mode, options: [["fire", "Fires"], ["all", "All Hazards"]], onChange: (v) => { s.mode = v; ctx.store.set("au.fires", v); draw(); } },
        { key: "state", label: "State", value: "all", options: [["all", "All"], ["NSW", "NSW", { title: "New South Wales" }], ["VIC", "VIC", { title: "Victoria" }], ["QLD", "QLD", { title: "Queensland" }], ["WA", "WA", { title: "Western Australia" }]], onChange: (v) => { s.state = v; draw(); } },
        { key: "lvl", label: "Warning level", value: "0", options: [["0", "All"], ["2", "Watch and Act+", { title: "Watch and Act and Emergency Warning" }], ["3", "Emergency", { title: "Emergency Warning only" }]], onChange: (v) => { s.lvl = v; draw(); } },
      ]);
      s.all = {};
      function draw() {
        const feats = Object.values(s.all).flat().filter((f) => (s.mode === "all" || f.properties.fire) && (s.state === "all" || f.properties.state === s.state) && (f.properties.rank || 0) >= Number(s.lvl));
        R.set(map, "au-fires", feats);
        s.byId = {}; const list = [];
        feats.forEach((f) => {
          const p = f.properties; if (s.byId[p.iid]) return;
          const st = STATE[p.state], when = Date.parse(p.updated);
          const it = R.item("au-fires", { id: p.iid.slice(9), lngLat: [p.cx, p.cy], time: when, rank: p.rank, color: p.color, title: p.title || p.kind, sub: p.lvName + " · " + st[0] + (p.kind ? " · " + p.kind : ""),
            dTitle: p.lvName, dSub: p.title,
            rows: [["State", st[0]], ["Type", p.kind], ["Status", p.status], ["Size", p.size], ["Details", p.text], ["Updated", isNaN(when) ? p.updated : R.when(when)], ["Source", p.agency || st[1]]],
            link: R.link(st[2], st[1].replace(/ \(.*/, "")) });
          s.byId[it.id] = it; list.push(it);
        });
        R.list(ctx, list, { noun: s.mode === "all" ? "incidents" : "fires", empty: s.mode === "all" ? "No incidents or warnings right now" : "No fires reported right now" });
      }
      async function load() {
        const jobs = [["NSW", "https://www.rfs.nsw.gov.au/feeds/majorIncidents.json", fromNSW], ["VIC", R.api("au-vic"), fromVIC], ["WA", "https://api.emergency.wa.gov.au/v1/warnings", fromWA], ["QLD", R.api("au-qld"), fromQLD]];
        await Promise.all(jobs.map(async ([k, u, fn]) => { try { const d = await R.json(u); if (ctx.isOn()) s.all[k] = fn(d); } catch (e) { delete s.all[k]; } }));
        if (!ctx.isOn()) return;
        draw();
        const miss = Object.keys(STATE).filter((k) => !s.all[k]).map((k) => STATE[k][0]);
        ctx.notice(!miss.length ? "" : miss.length === 4 ? "Australian feeds unavailable" : miss.join(", ") + " unavailable");
      }
      load(); s.refresh = setInterval(load, 180000);
      const click = (e) => R.open(ctx, s.byId[e.features[0].properties.iid], e.lngLat);
      s.un = [ctx.pointer("au-fires", click), ctx.pointer("au-fires-fill", click)];
    },
    off(ctx) {
      const s = ctx.state; clearInterval(s.refresh); (s.un || []).forEach((u) => u()); if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove();
      R.show(ctx.map, ["au-fires-fill", "au-fires-line", "au-fires"], false); R.unlist(ctx);
    },
  });

  /* ---------- Australia: earthquakes (Geoscience Australia) ---------- */
  const GA = "https://earthquakes.ga.gov.au/geoserver/earthquakes/wfs?service=WFS&version=2.0.0&request=GetFeature&typeName=earthquakes:earthquakes_seven_days&outputFormat=application/json&srsName=EPSG:4326&propertyName=geometry,description,preferred_magnitude,preferred_magnitude_type,depth,origin_time,located_in_australia,felt_report_url,event_id";
  const GA_CREDIT = "Geoscience Australia, CC BY 4.0";
  const quakePaint = { "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "mag"], 0], 1, 3, 3, 7, 5, 15, 7, 30],
    "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "depth"], 0], 0, "#ffd000", 70, "#ff7a00", 300, "#d1001f", 700, "#6a0013"],
    "circle-opacity": 0.85, "circle-stroke-color": "#000", "circle-stroke-width": 1 };
  const depthLegend = () => ({ key: "quake-depth", lo: "Depth 0 km", hi: "700 km", grad: R.DEPTH });
  Earthdar.register({
    id: "au-quakes", cat: "hazards", label: "Australia Quakes", title: "Australia Earthquakes", kind: "points", help: "Australia: earthquakes of the last 7 days (Geoscience Australia)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.mode = ctx.store.get("au.quakes", "au"); s.byId = {};
      R.ensure(map, "au-quakes", [{ id: "au-quakes", type: "circle", paint: quakePaint }], null, GA_CREDIT);
      R.show(map, ["au-quakes"], true);
      s.legend = ctx.legend(depthLegend());
      s.bar = ctx.filters([{ key: "mode", label: "Region", value: s.mode, options: [["au", "Australia"], ["world", "World"]], onChange: (v) => { s.mode = v; ctx.store.set("au.quakes", v); load(); } }]);
      async function load() {
        try {
          const d = await R.json(GA + (s.mode === "au" ? "&cql_filter=located_in_australia%3D%27Y%27" : ""));
          if (!ctx.isOn()) return;
          const feats = [], list = []; s.byId = {};
          d.features.forEach((f, k) => {
            const p = f.properties, when = Date.parse(p.origin_time), mag = Number(p.preferred_magnitude), c = f.geometry.coordinates;
            const q = R.item("au-quakes", { id: p.event_id || k, lngLat: c, time: when, mag, badge: isFinite(mag) ? mag.toFixed(1) : "?", color: R.depthColor(p.depth || 0), title: p.description || "Unknown place", sub: (R.ago(when) || R.when(when)) + " · " + Math.round(p.depth || 0) + " km deep",
              dTitle: "M" + (isFinite(mag) ? mag.toFixed(1) : "?") + (p.preferred_magnitude_type ? " " + p.preferred_magnitude_type : ""), dSub: p.description || "",
              rows: [["Time", R.when(when)], ["Depth", Math.round(p.depth || 0) + " km"], ["Location", c[1].toFixed(2) + ", " + c[0].toFixed(2)], ["Source", "Geoscience Australia"], ["Credit", GA_CREDIT]],
              link: R.link(p.felt_report_url, "Felt Report") });
            s.byId[q.id] = q; list.push(q);
            feats.push({ type: "Feature", geometry: f.geometry, properties: { mag: p.preferred_magnitude, depth: p.depth, iid: q.id } });
          });
          R.set(map, "au-quakes", feats);
          R.list(ctx, list, { noun: "quakes", empty: s.mode === "au" ? "No quakes in Australia in the last 7 days" : "No quakes in the last 7 days", quakes: true }); ctx.notice("");
        } catch (e) { ctx.notice("Geoscience Australia unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("au-quakes", (e) => R.open(ctx, s.byId[e.features[0].properties.iid]));
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["au-quakes"], false); R.unlist(ctx); },
  });

  /* ---------- New Zealand: GeoNet earthquakes ---------- */
  Earthdar.register({
    id: "nz-quakes", cat: "hazards", label: "New Zealand Quakes", title: "New Zealand Earthquakes", kind: "points", help: "New Zealand: earthquakes sized by magnitude, with felt intensity (GeoNet)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.mmi = ctx.store.get("nz.mmi", "3"); s.byId = {};
      R.ensure(map, "nz-quakes", [{ id: "nz-quakes", type: "circle", paint: quakePaint }], null, GN);
      R.show(map, ["nz-quakes"], true);
      s.legend = ctx.legend(depthLegend());
      s.bar = ctx.filters([{ key: "mmi", label: "Felt intensity", value: s.mmi, options: [["-1", "All"], ["3", "Felt"], ["5", "Strong"]], onChange: (v) => { s.mmi = v; ctx.store.set("nz.mmi", v); load(); } }]);
      async function load() {
        try {
          const d = await ctx.getJSON("https://api.geonet.org.nz/quake?MMI=" + s.mmi);
          if (!ctx.isOn()) return;
          const feats = [], list = []; s.byId = {};
          d.features.forEach((f) => {
            const p = f.properties, when = Date.parse(p.time), mag = Number(p.magnitude), c = f.geometry.coordinates;
            const q = R.item("nz-quakes", { id: p.publicID, lngLat: c, time: when, mag, badge: isFinite(mag) ? mag.toFixed(1) : "?", color: R.depthColor(p.depth || 0), title: p.locality || "Unknown place", sub: (R.ago(when) || R.when(when)) + " · " + Math.round(p.depth || 0) + " km deep",
              dTitle: "M" + (isFinite(mag) ? mag.toFixed(1) : "?"), dSub: p.locality || "",
              rows: [["Time", R.when(when) + (R.ago(when) ? " (" + R.ago(when) + ")" : "")], ["Depth", Math.round(p.depth || 0) + " km"], ["Intensity", "MMI " + p.mmi], ["Location", c[1].toFixed(2) + ", " + c[0].toFixed(2)], ["Source", "GeoNet"], ["Credit", GN]],
              link: R.link("https://www.geonet.org.nz/earthquake/" + encodeURIComponent(p.publicID), "GeoNet") });
            s.byId[q.id] = q; list.push(q);
            feats.push({ type: "Feature", geometry: f.geometry, properties: { mag: p.magnitude, depth: p.depth, iid: q.id } });
          });
          R.set(map, "nz-quakes", feats);
          R.list(ctx, list, { noun: "quakes", empty: s.mmi === "-1" ? "No recent quakes in New Zealand" : "No felt quakes right now. Try All.", quakes: true }); ctx.notice("");
        } catch (e) { ctx.notice("GeoNet unavailable"); }
      }
      load(); s.refresh = setInterval(load, 60000);
      s.un = ctx.pointer("nz-quakes", (e) => R.open(ctx, s.byId[e.features[0].properties.iid]));
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.bar) s.bar.remove(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["nz-quakes"], false); R.unlist(ctx); },
  });

  /* ---------- New Zealand: volcanic alert levels ---------- */
  const VCOL = ["#2f9e44", "#f59f00", "#f76707", "#e03131", "#c2255c", "#7d0b7d"];
  Earthdar.register({
    id: "nz-volcano", cat: "hazards", label: "New Zealand Volcanoes", title: "New Zealand Volcano Alert Levels", kind: "points", help: "New Zealand: volcanic alert levels (GeoNet)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.byId = {};
      R.ensure(map, "nz-volcano", [
        { id: "nz-volcano", type: "circle", paint: { "circle-radius": 11, "circle-color": ["get", "color"], "circle-opacity": 0.95, "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
        { id: "nz-volcano-level", type: "symbol", layout: { "text-field": ["to-string", ["get", "level"]], "text-font": ["Noto Sans Bold"], "text-size": 13, "text-allow-overlap": true, "text-ignore-placement": true }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 1.5 } },
        { id: "nz-volcano-name", type: "symbol", minzoom: 4, layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-offset": [0, 1.6], "text-allow-overlap": false }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 2 } },
      ], null, GN);
      R.show(map, ["nz-volcano", "nz-volcano-level", "nz-volcano-name"], true);
      try {
        const d = await ctx.getJSON("https://api.geonet.org.nz/volcano/val");
        if (!ctx.isOn()) return;
        const feats = [], list = [];
        d.features.forEach((f) => {
          const p = f.properties, lv = Number(p.level);
          const it = R.item("nz-volcano", { id: p.volcanoID || p.volcanoTitle, lngLat: f.geometry.coordinates, rank: lv, badge: String(lv), color: VCOL[lv] || "#666", title: p.volcanoTitle, sub: p.activity,
            dTitle: p.volcanoTitle, dSub: "",
            rows: [["Alert level", lv + (p.acc ? " (" + p.acc + ")" : "")], ["Activity", p.activity], ["Hazards", p.hazards], ["Source", "GeoNet"], ["Credit", GN]],
            link: R.link("https://www.geonet.org.nz/volcano/" + encodeURIComponent(p.volcanoID || ""), "GeoNet") });
          s.byId[it.id] = it; list.push(it);
          feats.push({ type: "Feature", geometry: f.geometry, properties: { name: p.volcanoTitle, level: lv, color: VCOL[lv] || "#666", iid: it.id } });
        });
        R.set(map, "nz-volcano", feats);
        R.list(ctx, list, { noun: "volcanoes", empty: "No volcano data right now" }); ctx.notice("");
        s.un = ctx.pointer("nz-volcano", (e) => R.open(ctx, s.byId[e.features[0].properties.iid]));
      } catch (e) { ctx.notice("GeoNet unavailable"); }
    },
    off(ctx) { const s = ctx.state; if (s.un) s.un(); R.show(ctx.map, ["nz-volcano", "nz-volcano-level", "nz-volcano-name"], false); R.unlist(ctx); },
  });

  /* ---------- New Zealand: MetService warnings and watches (CAP polygons) ---------- */
  const NZC = { Extreme: "#e03131", Severe: "#f76707", Moderate: "#f59f00", Minor: "#4dabf7" };
  const NZ_CREDIT = "MetService New Zealand, CC BY 4.0";
  Earthdar.register({
    id: "nz-alerts", cat: "hazards", label: "New Zealand Warnings", title: "New Zealand Weather Warnings", kind: "overlay", help: "New Zealand: weather warnings and watches (MetService)",
    on(ctx) {
      const map = ctx.map, s = ctx.state;
      s.byId = {};
      R.ensure(map, "nz-alerts", [
        { id: "nz-alerts-fill", type: "fill", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.55 } },
        { id: "nz-alerts-line", type: "line", paint: { "line-color": "#000", "line-width": 1 } },
      ], null, NZ_CREDIT);
      R.show(map, ["nz-alerts-fill", "nz-alerts-line"], true);
      s.legend = ctx.legend(R.alertLegend());
      async function load() {
        try {
          const d = await R.json(R.api("nz-alerts"));
          if (!ctx.isOn()) return;
          const list = []; s.byId = {};
          d.features.forEach((f, k) => {
            const p = f.properties, c = R.center(f.geometry); if (!c) return;
            const color = NZC[p.severity] || "#f59f00";
            const it = R.item("nz-alerts", { id: p.id || k, lngLat: c, time: Date.parse(p.sent), rank: { Extreme: 3, Severe: 2, Moderate: 1 }[p.severity] || 0, color, title: p.headline || R.cap(p.event), sub: [p.area, "until " + R.when(p.expires)].filter(Boolean).join(" · "),
              dTitle: p.headline || R.cap(p.event), dSub: p.area || "",
              rows: [["Area", p.area], ["Severity", p.severity], ["Urgency", p.urgency], ["From", R.when(p.onset)], ["Until", R.when(p.expires)], ["Details", p.description], ["Action", String(p.instruction || "").replace(/^Action:\s*/i, "")], ["Source", "MetService New Zealand"], ["Credit", NZ_CREDIT]],
              link: R.link("https://www.metservice.com/warnings/home", "MetService") });
            s.byId[it.id] = it; list.push(it);
            f.properties = { iid: it.id, color };
          });
          R.set(map, "nz-alerts", d.features.filter((f) => f.properties.iid));
          R.list(ctx, list, { noun: "warnings", empty: "No MetService warnings or watches" }); ctx.notice("");
        } catch (e) { ctx.notice("MetService alerts unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("nz-alerts-fill", (e) => R.open(ctx, s.byId[e.features[0].properties.iid], e.lngLat));
    },
    off(ctx) { const s = ctx.state; clearInterval(s.refresh); if (s.un) s.un(); if (s.legend) s.legend.remove(); R.show(ctx.map, ["nz-alerts-fill", "nz-alerts-line"], false); R.unlist(ctx); },
  });
})();
