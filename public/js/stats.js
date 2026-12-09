/* Earthdar statistics: loads Cloudflare Web Analytics (cookieless: no cookie, no local storage, no fingerprinting) on every page that includes this file.
   The beacon token is the owner's, saved in the dashboard and published in /data/site.json; with no token nothing loads. Not loaded from a local address,
   so development does not count as a visit. Add to every template with:  <script defer src="/js/stats.js"></script> */
(function () {
  "use strict";
  if (window.__edStats) return; window.__edStats = 1;
  // inside the Android app (Trusted Web Activity) only the first page has an android-app:// referrer: remember it for this window, gear.js reads it
  try { if (String(document.referrer).indexOf("android-app://") === 0) sessionStorage.setItem("earthdar.app", "1"); } catch (e) { /* storage blocked */ }
  if (/^(localhost|127\.\d+\.\d+\.\d+|\[::1\]|.*\.localhost)$/.test(location.hostname)) return;
  const site = window.__edSite || (window.__edSite = fetch("/data/site.json", { credentials: "omit" }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  site.then((c) => {
    const token = c && c.stats && c.stats.token;
    if (!/^[A-Za-z0-9]{16,64}$/.test(token || "")) return;
    const s = document.createElement("script");
    s.defer = true; s.src = "https://static.cloudflareinsights.com/beacon.min.js";
    // spa: false = one page view per page load. By default the beacon also counts every same-page address change, and a map page rewrites its
    // #view=... on every move, so one visitor dragging the map was counted as hundreds of page views (616 in one hour, 2026-12-07).
    s.setAttribute("data-cf-beacon", JSON.stringify({ token: token, spa: false }));
    document.head.appendChild(s);
  });
})();
