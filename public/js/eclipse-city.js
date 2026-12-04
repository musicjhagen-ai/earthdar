/* City pages of the total solar eclipse of August 2, 2027 (src/eclipse2027-pages.js builds the markup; every number in the page is already in the HTML).
   This file adds two things: the countdown (days, hours, minutes and seconds to totality or to the maximum, then to the end, then "over") and the small map:
   MapLibre (loaded by the page) on the OpenFreeMap Light style, the path of totality from /data/static/eclipse-2027-path.json (NASA GSFC, Fred Espenak: northern and
   southern limit and central line every 2 minutes), the city as a green square and, for a city outside the path, the nearest point of totality as a white square on a dashed line.
   Nothing here is needed to read the page; without JavaScript the map and the countdown stay empty. */
(function () {
  "use strict";
  const root = document.getElementById("ec");
  if (!root) return;
  const d = root.dataset;

  /* ---------- About opens from the address, Back to the top ---------- */
  const det = document.querySelector("#about details");
  if (det && location.hash === "#about") det.open = true;
  Array.prototype.forEach.call(document.querySelectorAll("[data-top]"), (a) => a.addEventListener("click", (e) => { e.preventDefault(); window.scrollTo({ top: 0, behavior: "smooth" }); }));

  /* ---------- countdown ---------- */
  const T = (k) => (d[k] ? Date.parse(d[k]) : NaN);
  const p4 = T("p4"), u1 = T("u1"), u4 = T("u4"), mx = T("mx"), total = !isNaN(u1);
  const lbl = document.getElementById("cd-lbl"), cell = { d: document.getElementById("cd-d"), h: document.getElementById("cd-h"), m: document.getElementById("cd-m"), s: document.getElementById("cd-s") };
  const pad = (n) => (n < 10 ? "0" : "") + n;
  function show(ms, label) {
    const s = Math.max(0, Math.floor(ms / 1000));
    lbl.textContent = label;
    cell.d.textContent = String(Math.floor(s / 86400)); cell.h.textContent = pad(Math.floor((s % 86400) / 3600)); cell.m.textContent = pad(Math.floor((s % 3600) / 60)); cell.s.textContent = pad(s % 60);
  }
  function tick() {
    const now = Date.now();
    if (now < (total ? u1 : mx)) show((total ? u1 : mx) - now, total ? "Totality in" : "Maximum in");
    else if (total && now < u4) show(u4 - now, "Totality ends in");
    else if (now < p4) show(p4 - now, "Eclipse ends in");
    else show(0, "Eclipse over");
  }
  if (lbl && cell.d && cell.s) { tick(); setInterval(() => { if (!document.hidden) tick(); }, 1000); }

  /* ---------- map ---------- */
  const el = document.getElementById("ec-map");
  if (!el || !window.maplibregl) return;
  const lat = Number(d.lat), lon = Number(d.lon), inPath = d.in === "1", edge = (d.edge || "").split(",").map(Number), edgeKm = Number(d.edgekm);
  const km = (x) => x / 111.2;   // degrees of latitude
  let view;
  if (inPath) {
    const r = Math.max(150, Math.min(edgeKm, 130) + 90);   // the whole width of the path (about 260 km) around the city
    view = [[lon - km(r) / Math.cos((lat * Math.PI) / 180), lat - km(r)], [lon + km(r) / Math.cos((lat * Math.PI) / 180), lat + km(r)]];
  } else {
    const w = Math.min(lon, edge[1]) - km(Math.max(120, edgeKm * 0.35)) / Math.cos((lat * Math.PI) / 180), e = Math.max(lon, edge[1]) + km(Math.max(120, edgeKm * 0.35)) / Math.cos((lat * Math.PI) / 180);
    view = [[w, Math.min(lat, edge[0]) - km(Math.max(120, edgeKm * 0.35))], [e, Math.max(lat, edge[0]) + km(Math.max(120, edgeKm * 0.35))]];
  }
  const map = new maplibregl.Map({ container: el, style: "https://tiles.openfreemap.org/styles/positron", bounds: view, fitBoundsOptions: { padding: 8 }, attributionControl: { compact: true }, cooperativeGestures: true, maxZoom: 12 });
  map.addControl(new maplibregl.NavigationControl({ showCompass: false }), "top-right");
  requestAnimationFrame(() => map.resize()); window.addEventListener("load", () => map.resize()); map.once("load", () => map.resize());   // the box gets its size from the grid: measure it again once the page has settled
  const pin = (cls, lngLat, title) => { const n = document.createElement("div"); n.className = cls; n.title = title; return new maplibregl.Marker({ element: n }).setLngLat(lngLat).addTo(map); };
  pin("ec-pin", [lon, lat], d.name);
  if (!inPath) pin("ec-edge", [edge[1], edge[0]], "Nearest point of totality");
  fetch("/data/static/eclipse-2027-path.json").then((r) => r.json()).then((P) => {
    const rows = P.rows, N = rows.map((r) => r.n), S = rows.map((r) => r.s), C = rows.map((r) => r.c);
    const ring = N.concat(S.slice().reverse()); ring.push(ring[0]);
    const add = () => {
      map.addSource("path", { type: "geojson", data: { type: "FeatureCollection", features: [
        { type: "Feature", properties: { g: "band" }, geometry: { type: "Polygon", coordinates: [ring] } },
        { type: "Feature", properties: { g: "center" }, geometry: { type: "LineString", coordinates: C } },
        { type: "Feature", properties: { g: "limit" }, geometry: { type: "MultiLineString", coordinates: [N, S] } },
      ].concat(inPath ? [] : [{ type: "Feature", properties: { g: "to" }, geometry: { type: "LineString", coordinates: [[lon, lat], [edge[1], edge[0]]] } }]) } });
      map.addLayer({ id: "band", type: "fill", source: "path", filter: ["==", ["get", "g"], "band"], paint: { "fill-color": "#7048e8", "fill-opacity": 0.2 } });
      map.addLayer({ id: "limit", type: "line", source: "path", filter: ["==", ["get", "g"], "limit"], paint: { "line-color": "#7048e8", "line-width": 1.5 } });
      map.addLayer({ id: "center", type: "line", source: "path", filter: ["==", ["get", "g"], "center"], paint: { "line-color": "#000", "line-width": 1.2, "line-dasharray": [3, 2] } });
      map.addLayer({ id: "to", type: "line", source: "path", filter: ["==", ["get", "g"], "to"], paint: { "line-color": "#000", "line-width": 1.5, "line-dasharray": [2, 2] } });
    };
    if (map.isStyleLoaded()) add(); else map.once("load", add);
  }).catch(() => { /* the map stays without the path */ });
})();
