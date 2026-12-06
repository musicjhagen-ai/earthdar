/* Earthdar Gear: fills the "Gear" strip below some maps (<section data-gear="kit" hidden>, written by build-pages.mjs) with Amazon search links.
   Nothing shows until the owner saves an Amazon Associates tag in /owner (published as aff.amazon in /data/site.json), so changing the tag needs no
   rebuild. The strip carries a "Paid links" label (Amazon Associates and FTC disclosure; the full sentence is in /terms).
   Shown only to visitors in the United States (and its territories): the tag belongs to the Amazon.com program, so a link followed from another country earns
   nothing and sends the visitor to the wrong store. The country comes from /api/geo (Cloudflare's own answer); when it is unknown the strip stays hidden.
   Not shown inside an installed app (PWA window or the Android app): Amazon allows Associate links in apps only with its written approval. */
(function () {
  "use strict";
  if (window.__edGear) return; window.__edGear = 1;
  const boxes = Array.prototype.slice.call(document.querySelectorAll("[data-gear]"));
  if (!boxes.length) return;
  try { if (window.matchMedia("(display-mode: standalone)").matches || String(document.referrer).indexOf("android-app://") === 0 || sessionStorage.getItem("earthdar.app") === "1") return; } catch (e) { /* old browser */ }

  // [name on the tile, Amazon search words]
  const KITS = {
    eclipse: [["Eclipse Glasses ISO 12312-2", "solar eclipse glasses ISO 12312-2"], ["Solar Filter", "solar filter for telescope"], ["Pinhole Viewer", "pinhole solar eclipse viewer"]],
    sky: [["Binoculars", "astronomy binoculars"], ["Star Chart", "planisphere star chart"], ["Red Flashlight", "red flashlight astronomy"]],
    storm: [["NOAA Weather Radio", "NOAA weather radio"], ["Power Bank", "power bank"], ["Generator", "portable generator"]],
    quake: [["Emergency Kit", "earthquake emergency kit"], ["Water Storage", "emergency water storage"]],
    radio: [["Handheld Ham Radio", "handheld ham radio"], ["Antenna", "ham radio antenna"]],
    station: [["Home Weather Station", "home weather station"]],
    aurora: [["Night Camera", "mirrorless camera low light astrophotography"], ["Camera Tripod", "camera tripod"], ["Hand Warmers", "hand warmers"], ["Thermal Layers", "thermal base layer"]],   // the northern and southern lights city pages
    winter: [["Snow Shovel", "snow shovel"], ["Ice Melt", "ice melt for driveway"], ["Snow Chains", "snow chains for tires"], ["Ice Scraper", "ice scraper snow brush"], ["Winter Emergency Car Kit", "winter emergency car kit"]],
  };
  KITS.hurricanes = KITS.storm; KITS.earthquakes = KITS.quake;   // the Worker-served hubs name their section

  const site = window.__edSite || (window.__edSite = fetch("/data/site.json", { credentials: "omit" }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  site.then((c) => {
    const tag = c && c.aff && c.aff.amazon;
    if (!/^[A-Za-z0-9][A-Za-z0-9-]{0,62}-\d{2}$/.test(tag || "")) return;
    fetch("/api/geo", { credentials: "same-origin" }).then((r) => (r.ok ? r.json() : null)).catch(() => null).then((g) => {
    if (!g || !/^(US|PR|GU|VI|AS|MP)$/.test(g.cc || "")) return;   // outside the Amazon.com zone: no Amazon links
    boxes.forEach((box) => {
      const kit = KITS[box.getAttribute("data-gear")], tiles = box.querySelector(".tiles");
      if (!kit || !tiles) return;
      tiles.textContent = "";
      kit.forEach(([name, words]) => {
        const a = document.createElement("a");
        a.className = "tile"; a.target = "_blank"; a.rel = "sponsored noopener";
        a.href = "https://www.amazon.com/s?k=" + encodeURIComponent(words) + "&tag=" + encodeURIComponent(tag);
        a.title = name + " on Amazon (paid link)";
        const t = document.createElement("span"); t.className = "tag"; t.textContent = "Amazon";
        const n = document.createElement("span"); n.className = "name"; n.textContent = name;
        a.append(t, n); tiles.appendChild(a);
      });
      box.hidden = false;
    });
    });
  });
})();
