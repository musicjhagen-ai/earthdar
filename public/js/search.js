/* Place search (Photon geocoder over OpenStreetMap data). Results are a connected list under the box. */
(function () {
  "use strict";
  const form = document.getElementById("search"), input = form.querySelector("input"), list = form.querySelector("ul");
  let timer = null, seq = 0;
  function close() { list.hidden = true; list.innerHTML = ""; }
  function go(f) {
    const m = Earthdar.map, p = f.properties, e = p.extent;
    close(); input.value = [p.name, p.state || p.country].filter(Boolean).join(", "); input.blur();
    if (e && e[0] !== e[2]) m.fitBounds([[e[0], e[3]], [e[2], e[1]]], { padding: 40, maxZoom: 11, duration: 900 });
    else m.flyTo({ center: f.geometry.coordinates, zoom: 10, duration: 900 });
  }
  async function find(q) {
    const my = ++seq;
    try {
      const c = Earthdar.map.getCenter();
      const r = await fetch("https://photon.komoot.io/api/?limit=6&lang=en&lat=" + c.lat.toFixed(2) + "&lon=" + c.lng.toFixed(2) + "&q=" + encodeURIComponent(q));
      const d = await r.json(); if (my !== seq) return;
      list.innerHTML = "";
      d.features.forEach((f) => {
        const p = f.properties, li = document.createElement("li"), b = document.createElement("button");
        b.type = "button"; b.textContent = [p.name, p.state, p.country].filter(Boolean).join(", ");
        b.onclick = () => go(f); li.appendChild(b); list.appendChild(li);
      });
      list.hidden = !d.features.length;
    } catch (e) { close(); }
  }
  input.addEventListener("input", () => { clearTimeout(timer); const q = input.value.trim(); if (q.length < 2) return close(); timer = setTimeout(() => find(q), 300); });
  form.addEventListener("submit", (e) => { e.preventDefault(); const b = list.querySelector("button"); if (b) b.click(); });
  document.addEventListener("click", (e) => { if (!form.contains(e.target)) close(); });
  input.addEventListener("keydown", (e) => { if (e.key === "Escape") { close(); input.blur(); form.classList.remove("open"); } });
  // on a phone the box is a magnifier button that opens a search bar over the top bar
  const toggle = form.querySelector(".search-toggle");
  if (toggle) toggle.addEventListener("click", () => { const open = !form.classList.contains("open"); form.classList.toggle("open", open); if (open) input.focus(); else { close(); input.blur(); } });
})();
