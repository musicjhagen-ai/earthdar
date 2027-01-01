/* The search box of a map page: pages, places and coordinates (site-search.js); a place or point moves this map there. */
(function () {
  "use strict";
  const form = document.getElementById("search"); if (!form || !window.EarthdarSearch) return;
  let pin = null;
  window.EarthdarSearch.wire(form, {
    near: () => { const c = Earthdar.map.getCenter(); return { lat: c.lat, lon: c.lng }; },
    pick(lat, lon, label, f) {
      if (window.EarthdarRadar) return window.EarthdarRadar.go(lat, lon, label, f);   // the main radar: the place becomes the page's place (js/radar-ui.js)
      const m = Earthdar.map, e = f && f.properties.extent;
      if (pin) { pin.remove(); pin = null; }
      if (!f && window.maplibregl) pin = new maplibregl.Marker({ color: "#1d2b36" }).setLngLat([lon, lat]).addTo(m);   // a bare point has nothing on the map to show where it is
      if (e && e[0] !== e[2]) m.fitBounds([[e[0], e[3]], [e[2], e[1]]], { padding: 40, maxZoom: 11, duration: 900 });
      else m.flyTo({ center: [lon, lat], zoom: f ? 10 : 12, duration: 900 });
    },
  });
})();
