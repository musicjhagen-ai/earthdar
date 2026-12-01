/* City pages: the live forecast table below the map. One request to /api/point per page view (the Worker caches it for 10 minutes), MET Norway data.
   Temperature unit is shared with the map's Point Forecast layer (earthdar.u.t). */
(function () {
  "use strict";
  const sec = document.getElementById("forecast"), box = document.getElementById("fc-box");
  if (!sec || !box) return;
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const get = (k, d) => { try { return localStorage.getItem("earthdar." + k) || d; } catch (e) { return d; } };
  const set = (k, v) => { try { localStorage.setItem("earthdar." + k, v); } catch (e) {} };
  let unit = get("u.t", "C"), data = null;
  const T = (c) => (unit === "F" ? Math.round(c * 1.8 + 32) + "°F" : Math.round(c) + "°C");
  const sym = (x) => (x || "").replace(/_(day|night|polartwilight)$/, "").replace(/([a-z])and([a-z])/g, "$1 and $2").replace(/^(light|heavy)/, "$1 ").replace(/^(.)/, (c) => c.toUpperCase());
  function paint() {
    sec.querySelectorAll("#fc-units button").forEach((b) => b.setAttribute("aria-pressed", String(b.dataset.u === unit)));
    if (!data) return;
    const rows = data.series.filter((_, i) => i % 3 === 0).slice(0, 9);
    box.innerHTML = '<table class="fc"><thead><tr><th>Time</th><th>Temp</th><th>Sky</th><th>Wind</th><th>Rain</th></tr></thead><tbody>' +
      rows.map((r) => "<tr><td>" + esc(new Date(r.time).toLocaleString([], { weekday: "short", hour: "numeric" })) + "</td><td>" + T(r.temp) + "</td><td>" + esc(sym(r.symbol)) + "</td><td>" + Math.round(r.wind * 3.6) + " km/h</td><td>" + (r.precip ? r.precip.toFixed(1) + " mm" : "") + "</td></tr>").join("") +
      '</tbody></table><p class="m">' + esc(data.credit || "MET Norway") + "</p>";
  }
  sec.querySelector("#fc-units").addEventListener("click", (e) => { const u = e.target.dataset && e.target.dataset.u; if (!u) return; unit = u; set("u.t", u); paint(); });
  paint();
  // the forecast sits below the fold: fetch it when it is about to be seen, or after load, once per page view
  let done = false;
  function load() {
    if (done) return; done = true;
    fetch("/api/point?lat=" + sec.dataset.lat + "&lon=" + sec.dataset.lon).then((r) => { if (!r.ok) throw new Error(r.status); return r.json(); })
      .then((d) => { data = d; paint(); }).catch(() => { box.innerHTML = '<p class="m">Forecast unavailable</p>'; });
  }
  if ("requestIdleCallback" in window) requestIdleCallback(load, { timeout: 4000 }); else setTimeout(load, 1500);
})();
