/* Australia and New Zealand.
   au-fires    NSW Rural Fire Service, Emergency Victoria, EmergencyWA (DFES) and Queensland Fire Department incidents and warnings
               (NSW, Vic and WA direct, Queensland through the Worker: /api/region/au-qld)
   au-quakes   Geoscience Australia earthquakes, last 7 days (CC BY 4.0, WFS)
   nz-quakes   GeoNet New Zealand earthquakes (CC BY 3.0 NZ)
   nz-volcano  GeoNet volcanic alert levels (CC BY 3.0 NZ)
   nz-alerts   MetService New Zealand CAP warnings and watches with polygons (CC BY 4.0; Worker: /api/region/nz-alerts)
   Needs regions.js loaded first. */
(function () {
  "use strict";
  const R = window.EarthdarRegions;

  /* ---------- Australia: fires and emergency warnings ---------- */
  const LV = { emergency: ["#e03131", 11, "Emergency warning"], watch: ["#f76707", 9, "Watch and act"], advice: ["#f59f00", 8, "Advice"], info: ["#4dabf7", 6, "Information"], burn: ["#868e96", 5, "Planned burn"] };
  const level = (t) => { t = String(t || "").toLowerCase(); return /emergency/.test(t) ? "emergency" : /watch/.test(t) ? "watch" : /advice|warning/.test(t) ? "advice" : /burn/.test(t) ? "burn" : "info"; };
  const isFire = (t) => /fire|burn|smoke/i.test(t || "");
  const strip = (h) => String(h || "").replace(/<br\s*\/?>/gi, " · ").replace(/<[^>]*>/g, " ").replace(/&nbsp;/g, " ").replace(/\s+/g, " ").trim();
  const clean = (h, n) => strip(h).slice(0, n || 220);

  function mk(geom, state, lv, p) {
    const f = R.flat(geom), v = LV[lv], out = [];
    const props = Object.assign({ state, lv, color: v[0], r: v[1], lvName: v[2] }, p);
    f.points.slice(0, 1).forEach((c) => out.push({ type: "Feature", geometry: { type: "Point", coordinates: c.slice(0, 2) }, properties: props }));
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
      return mk(f.geometry, "VIC", lv, { title: (p.location || p.name || "").toString(), kind: ev || cat, status: p.status || "", size: p.size || "", fire: fire ? 1 : 0, agency: p.sourceOrg || "", updated: p.updated || "", text: clean(p.webBody || p.webHeadline || "") });
    });
  }
  function fromWA(d) {
    return (d.warnings || []).flatMap((w) => {
      const t = w["warning-type"] || w.title || "", fire = isFire(t + " " + (w["cap-event-type"] || []).join(" "));
      return ((w["geo-source"] && w["geo-source"].features) || []).flatMap((f) => mk(f.geometry, "WA", level(t), { title: w.title || w.name || t, kind: t, status: "", size: "", fire: fire ? 1 : 0, agency: "DFES", updated: w["published-date-time"] || "", text: clean(w["alert-line"] || w.headline) }));
    });
  }
  function fromQLD(d) {
    return d.features.flatMap((f) => mk(f.geometry, "QLD", level(f.properties.level), { title: f.properties.title, kind: "Bushfire", status: f.properties.level, size: "", fire: 1, agency: "Queensland Fire Department", updated: f.properties.updated || "", text: clean(f.properties.text) }));
  }

  Earthdar.register({
    id: "au-fires", cat: "hazards", label: "Australia Fires", title: "Australia Bushfires and Warnings", kind: "points", help: "Australia: bushfires and emergency warnings from New South Wales, Victoria, Western Australia and Queensland",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.mode = ctx.store.get("au.fires", "fire");
      R.ensure(map, "au-fires", [
        { id: "au-fires-fill", type: "fill", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": ["get", "color"], "fill-opacity": 0.3 } },
        { id: "au-fires-line", type: "line", filter: ["==", ["geometry-type"], "Polygon"], paint: { "line-color": "#000", "line-width": 1 } },
        { id: "au-fires", type: "circle", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": ["get", "r"], "circle-color": ["get", "color"], "circle-opacity": 0.9, "circle-stroke-color": "#000", "circle-stroke-width": 1.5 } },
      ]);
      R.show(map, ["au-fires-fill", "au-fires-line", "au-fires"], true);
      const root = ctx.dock("mode");
      root.innerHTML = '<div class="tabs"><button data-v="fire">Fires</button><button data-v="all">All hazards</button></div><div class="readout">--</div>';
      const out = root.querySelector(".readout");
      const marks = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === s.mode)));
      s.all = {};
      function draw() {
        const feats = Object.values(s.all).flat().filter((f) => s.mode === "all" || f.properties.fire);
        R.set(map, "au-fires", feats);
        const st = ["NSW", "VIC", "WA", "QLD"].map((k) => k + " " + (s.all[k] ? s.all[k].filter((f) => f.geometry.type === "Point" && (s.mode === "all" || f.properties.fire)).length : "-"));
        out.innerHTML = st.join(" · ");
      }
      async function load() {
        const jobs = [["NSW", "https://www.rfs.nsw.gov.au/feeds/majorIncidents.json", fromNSW], ["VIC", "https://emergency.vic.gov.au/public/events-geojson.json", fromVIC], ["WA", "https://api.emergency.wa.gov.au/v1/warnings", fromWA], ["QLD", R.api("au-qld"), fromQLD]];
        await Promise.all(jobs.map(async ([k, u, fn]) => { try { const d = await R.json(u); if (ctx.isOn()) s.all[k] = fn(d); } catch (e) { delete s.all[k]; } }));
        if (!ctx.isOn()) return;
        draw(); ctx.notice(Object.keys(s.all).length ? "" : "Australian feeds unavailable");
      }
      root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s.mode = v; ctx.store.set("au.fires", v); marks(); draw(); });
      marks(); load(); s.refresh = setInterval(load, 180000);
      const click = (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.lngLat, "<b>" + E(p.lvName) + " · " + E(p.state) + "</b>" + E(p.title) + "<div class='m'>" + E(p.kind) + (p.status ? " · " + E(p.status) : "") + (p.size ? " · " + E(p.size) : "") + (p.text ? "<br>" + E(p.text) : "") + (p.updated ? "<br>updated " + E(R.when(p.updated) || p.updated) : "") + "<br>Source: " + E(p.agency || p.state) + "</div>");
      };
      s.un = [ctx.pointer("au-fires", click), ctx.pointer("au-fires-fill", click)];
    },
    off(ctx) { clearInterval(ctx.state.refresh); (ctx.state.un || []).forEach((u) => u()); R.show(ctx.map, ["au-fires-fill", "au-fires-line", "au-fires"], false); },
  });

  /* ---------- Australia: earthquakes (Geoscience Australia) ---------- */
  const GA = "https://earthquakes.ga.gov.au/geoserver/earthquakes/wfs?service=WFS&version=2.0.0&request=GetFeature&typeName=earthquakes:earthquakes_seven_days&outputFormat=application/json&srsName=EPSG:4326&propertyName=geometry,description,preferred_magnitude,preferred_magnitude_type,depth,origin_time,located_in_australia,felt_report_url,event_id";
  Earthdar.register({
    id: "au-quakes", cat: "hazards", label: "Australia Quakes", title: "Australia Earthquakes", kind: "points", help: "Australia: earthquakes of the last 7 days (Geoscience Australia)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.mode = ctx.store.get("au.quakes", "au");
      R.ensure(map, "au-quakes", [{ id: "au-quakes", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "mag"], 0], 1, 3, 3, 7, 5, 15, 7, 30],
        "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "depth"], 0], 0, "#ffd000", 70, "#ff7a00", 300, "#d1001f", 700, "#6a0013"],
        "circle-opacity": 0.85, "circle-stroke-color": "#000", "circle-stroke-width": 1 } }]);
      R.show(map, ["au-quakes"], true);
      const root = ctx.dock("mode");
      root.innerHTML = '<div class="tabs"><button data-v="au">Australia</button><button data-v="world">World</button></div><div class="readout">--</div>';
      const out = root.querySelector(".readout");
      const marks = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === s.mode)));
      async function load() {
        try {
          const d = await R.json(GA + (s.mode === "au" ? "&cql_filter=located_in_australia%3D%27Y%27" : ""));
          if (!ctx.isOn()) return;
          const feats = d.features.map((f) => ({ type: "Feature", geometry: f.geometry, properties: { mag: f.properties.preferred_magnitude, mt: f.properties.preferred_magnitude_type, depth: f.properties.depth, place: f.properties.description, time: f.properties.origin_time, url: f.properties.felt_report_url } }));
          R.set(map, "au-quakes", feats);
          out.innerHTML = "<b>" + feats.length + "</b>&nbsp;quakes, 7 days"; ctx.notice("");
        } catch (e) { ctx.notice("Geoscience Australia unavailable"); }
      }
      root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s.mode = v; ctx.store.set("au.quakes", v); marks(); load(); });
      marks(); load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("au-quakes", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.features[0].geometry.coordinates, "<b>M" + Number(p.mag).toFixed(1) + " " + E(p.mt || "") + "</b>" + E(p.place) + "<div class='m'>" + E(R.when(p.time)) + "<br>depth " + Math.round(p.depth) + " km<br>Geoscience Australia, CC BY 4.0</div>" + R.link(E, p.url, "felt report"));
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["au-quakes"], false); },
  });

  /* ---------- New Zealand: GeoNet earthquakes ---------- */
  Earthdar.register({
    id: "nz-quakes", cat: "hazards", label: "New Zealand Quakes", title: "New Zealand Earthquakes", kind: "points", help: "New Zealand: earthquakes sized by magnitude, with felt intensity (GeoNet)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      s.mmi = ctx.store.get("nz.mmi", "3");
      R.ensure(map, "nz-quakes", [{ id: "nz-quakes", type: "circle", paint: {
        "circle-radius": ["interpolate", ["linear"], ["coalesce", ["get", "mag"], 0], 1, 3, 3, 7, 5, 15, 7, 30],
        "circle-color": ["interpolate", ["linear"], ["coalesce", ["get", "depth"], 0], 0, "#ffd000", 70, "#ff7a00", 300, "#d1001f", 700, "#6a0013"],
        "circle-opacity": 0.85, "circle-stroke-color": "#000", "circle-stroke-width": 1 } }]);
      R.show(map, ["nz-quakes"], true);
      const root = ctx.dock("mmi");
      root.innerHTML = '<div class="tabs"><button data-v="-1">All</button><button data-v="3">Felt</button><button data-v="5">Strong</button></div><div class="readout">--</div>';
      const out = root.querySelector(".readout");
      const marks = () => root.querySelectorAll("button").forEach((b) => b.setAttribute("aria-selected", String(b.dataset.v === s.mmi)));
      async function load() {
        try {
          const d = await ctx.getJSON("https://api.geonet.org.nz/quake?MMI=" + s.mmi);
          if (!ctx.isOn()) return;
          const feats = d.features.map((f) => ({ type: "Feature", geometry: f.geometry, properties: { mag: f.properties.magnitude, depth: f.properties.depth, mmi: f.properties.mmi, place: f.properties.locality, time: f.properties.time, id: f.properties.publicID } }));
          R.set(map, "nz-quakes", feats);
          out.innerHTML = "<b>" + feats.length + "</b>&nbsp;recent quakes"; ctx.notice("");
        } catch (e) { ctx.notice("GeoNet unavailable"); }
      }
      root.addEventListener("click", (e) => { const v = e.target.dataset && e.target.dataset.v; if (!v) return; s.mmi = v; ctx.store.set("nz.mmi", v); marks(); load(); });
      marks(); load(); s.refresh = setInterval(load, 60000);
      s.un = ctx.pointer("nz-quakes", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.features[0].geometry.coordinates, "<b>M" + Number(p.mag).toFixed(1) + "</b>" + E(p.place) + "<div class='m'>" + E(R.when(p.time)) + " (" + E(R.ago(p.time)) + ")<br>depth " + Math.round(p.depth) + " km · intensity MMI " + E(p.mmi) + "<br>GeoNet / Earth Sciences New Zealand, CC BY 3.0 NZ</div>" + R.link(E, "https://www.geonet.org.nz/earthquake/" + encodeURIComponent(p.id), "details"));
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["nz-quakes"], false); },
  });

  /* ---------- New Zealand: volcanic alert levels ---------- */
  const VCOL = ["#2f9e44", "#f59f00", "#f76707", "#e03131", "#c2255c", "#7d0b7d"];
  Earthdar.register({
    id: "nz-volcano", cat: "hazards", label: "New Zealand Volcanoes", title: "New Zealand Volcano Alert Levels", kind: "points", help: "New Zealand: volcanic alert levels (GeoNet)",
    async on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      R.ensure(map, "nz-volcano", [
        { id: "nz-volcano", type: "circle", paint: { "circle-radius": ["match", ["get", "level"], 0, 7, 10], "circle-color": ["get", "color"], "circle-opacity": 0.95, "circle-stroke-color": "#000", "circle-stroke-width": 2 } },
        { id: "nz-volcano-name", type: "symbol", minzoom: 4, layout: { "text-field": ["get", "name"], "text-font": ["Noto Sans Bold"], "text-size": 12, "text-offset": [0, 1.3], "text-allow-overlap": false }, paint: { "text-color": "#000", "text-halo-color": "#fff", "text-halo-width": 2 } },
      ]);
      R.show(map, ["nz-volcano", "nz-volcano-name"], true);
      try {
        const d = await ctx.getJSON("https://api.geonet.org.nz/volcano/val");
        if (!ctx.isOn()) return;
        const feats = d.features.map((f) => ({ type: "Feature", geometry: f.geometry, properties: { name: f.properties.volcanoTitle, level: f.properties.level, color: VCOL[f.properties.level] || "#666", acc: f.properties.acc, activity: f.properties.activity, hazards: f.properties.hazards } }));
        R.set(map, "nz-volcano", feats);
        const up = feats.filter((f) => f.properties.level > 0).length;
        ctx.dock("n").innerHTML = '<div class="readout"><b>' + feats.length + "</b>&nbsp;volcanoes · <b>" + up + "</b>&nbsp;above level 0</div>";
        s.un = ctx.pointer("nz-volcano", (e) => {
          const p = e.features[0].properties;
          ctx.popup(e.features[0].geometry.coordinates, "<b>" + E(p.name) + " · level " + E(p.level) + "</b>" + E(p.activity) + "<div class='m'>" + E(p.hazards) + "<br>GeoNet / Earth Sciences New Zealand, CC BY 3.0 NZ</div>");
        });
      } catch (e) { ctx.notice("GeoNet unavailable"); }
    },
    off(ctx) { if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["nz-volcano", "nz-volcano-name"], false); },
  });

  /* ---------- New Zealand: MetService warnings and watches (CAP polygons) ---------- */
  const NZC = { Extreme: "#e03131", Severe: "#f76707", Moderate: "#f59f00", Minor: "#4dabf7" };
  Earthdar.register({
    id: "nz-alerts", cat: "hazards", label: "New Zealand Warnings", title: "New Zealand Weather Warnings", kind: "overlay", help: "New Zealand: weather warnings and watches (MetService)",
    on(ctx) {
      const map = ctx.map, s = ctx.state, E = ctx.esc;
      R.ensure(map, "nz-alerts", [
        { id: "nz-alerts-fill", type: "fill", paint: { "fill-color": ["get", "color"], "fill-opacity": 0.35 } },
        { id: "nz-alerts-line", type: "line", paint: { "line-color": "#000", "line-width": 1 } },
      ]);
      R.show(map, ["nz-alerts-fill", "nz-alerts-line"], true);
      const root = ctx.dock("n"); root.innerHTML = '<div class="readout">New Zealand · <b>--</b></div>';
      async function load() {
        try {
          const d = await R.json(R.api("nz-alerts"));
          if (!ctx.isOn()) return;
          d.features.forEach((f) => { f.properties.color = NZC[f.properties.severity] || "#f59f00"; });
          R.set(map, "nz-alerts", d.features);
          root.innerHTML = '<div class="readout">New Zealand · <b>' + d.features.length + "</b>&nbsp;" + (d.features.length === 1 ? "alert" : "alerts") + "</div>"; ctx.notice("");
        } catch (e) { ctx.notice("MetService alerts unavailable"); }
      }
      load(); s.refresh = setInterval(load, 300000);
      s.un = ctx.pointer("nz-alerts-fill", (e) => {
        const p = e.features[0].properties;
        ctx.popup(e.lngLat, "<b>" + E(p.event) + "</b>" + E(p.headline) + "<div class='m'>" + E(p.description) + "<br>" + E(R.when(p.onset)) + " to " + E(R.when(p.expires)) + "<br>MetService New Zealand, CC BY 4.0</div>");
      });
    },
    off(ctx) { clearInterval(ctx.state.refresh); if (ctx.state.un) ctx.state.un(); R.show(ctx.map, ["nz-alerts-fill", "nz-alerts-line"], false); },
  });
})();
