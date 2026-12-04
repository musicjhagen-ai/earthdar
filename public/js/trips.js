/* Earthdar Tours: fills <section class="trips" data-trips hidden> boxes with GetYourGuide search links carrying the owner's partner ID.
   Markup (written by build-pages.mjs or a page):
     <section class="part trips" data-trips hidden><h2>Tours</h2><div class="tiles"></div></section>
     each search is a child of .tiles written ahead of time:  <a data-q="northern lights tour Tromso">Tromsø northern lights tours</a>
   Nothing shows until the owner saves a GetYourGuide partner ID in /owner (published as aff.gyg in /data/site.json), so no rebuild is needed.
   The box carries a "Paid links" label like the Gear strip. Not shown inside an installed app (PWA window or the Android app). */
(function () {
  "use strict";
  if (window.__edTrips) return; window.__edTrips = 1;
  const boxes = Array.prototype.slice.call(document.querySelectorAll("[data-trips]"));
  if (!boxes.length) return;
  try { if (window.matchMedia("(display-mode: standalone)").matches || String(document.referrer).indexOf("android-app://") === 0 || sessionStorage.getItem("earthdar.app") === "1") return; } catch (e) { /* old browser */ }
  const site = window.__edSite || (window.__edSite = fetch("/data/site.json", { credentials: "omit" }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  site.then((c) => {
    const id = c && c.aff && c.aff.gyg;
    if (!/^[A-Za-z0-9]{4,20}$/.test(id || "")) return;
    boxes.forEach((box) => {
      const links = box.querySelectorAll("a[data-q]");
      if (!links.length) return;
      Array.prototype.forEach.call(links, (a) => {
        a.href = "https://www.getyourguide.com/s/?q=" + encodeURIComponent(a.getAttribute("data-q")) + "&partner_id=" + encodeURIComponent(id) + "&utm_medium=online_publisher";
        a.rel = "sponsored noopener"; a.target = "_blank";
      });
      const h = box.querySelector("h2");
      if (h && !h.querySelector(".paid")) { const s = document.createElement("span"); s.className = "paid"; s.textContent = "Paid links"; s.title = "Earthdar may earn a commission from bookings"; h.appendChild(s); }
      box.hidden = false;
    });
  });
})();
