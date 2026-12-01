/* Earthdar ads: fills the page's <aside class="ad-slot" data-slot="..."> placeholders with Google AdSense units, when (and only when) the owner has switched
   ads on for this page. Loaded with defer. Without placeholders it does nothing at all, not even a request.
     landing page   landing-top, landing-bottom   a clean full-width slot between sections
     category page  category                      the same
     map page       map-corner                    a small square collapsible box under the map controls, never over the map's own controls
   Rules enforced here (the Worker enforces them too, in /data/site.json):
     - ads must be On globally, with a publisher ID and a slot ID for this placement
     - a map page shows ads only if its catalog flag (page.ads in <script id="earthdar-page">) is true AND the owner listed its slug
     - on a map page, ads hide while a layer whose data does not allow ads is switched on (regional layers carry their own flag; site.ads.block lists them)
   Consent: the AdSense script brings Google's own consent message (AdSense > Privacy & messaging) for visitors in the EEA, UK and Switzerland; nothing here
   replaces it. A visitor who sends the Global Privacy Control signal gets non-personalized ads. */
(function () {
  "use strict";
  if (window.__edAds) return; window.__edAds = 1;
  const asides = Array.prototype.slice.call(document.querySelectorAll("aside.ad-slot[data-slot]"));
  if (!asides.length) return;   // no placeholder on this page: nothing to do

  let page = null;
  try { const c = document.getElementById("earthdar-page"); page = c ? JSON.parse(c.textContent) : null; } catch (e) { page = null; }
  const isMap = !!page;
  if (isMap && page.ads !== true) return;   // the catalog says one of this page's data sources does not allow ads

  const site = window.__edSite || (window.__edSite = fetch("/data/site.json", { credentials: "omit" }).then((r) => (r.ok ? r.json() : null)).catch(() => null));
  site.then((c) => {
    const ads = c && c.ads;
    if (!ads || ads.on !== true || !/^ca-pub-\d{10,20}$/.test(ads.pub || "")) return;
    if (isMap && (ads.pages || []).indexOf(page.slug) < 0) return;
    const mine = asides.filter((a) => {
      const n = a.getAttribute("data-slot");
      return (isMap ? n === "map-corner" : n !== "map-corner") && /^\d{6,20}$/.test((ads.slots || {})[n] || "");
    });
    if (mine.length) start(ads, mine);
  });

  function start(ads, mine) {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "/css/ads.css"; document.head.appendChild(css);
    let loaded = false;
    function loadScript() {
      if (loaded) return; loaded = true;
      const w = window; w.adsbygoogle = w.adsbygoogle || [];
      if (navigator.globalPrivacyControl === true) w.adsbygoogle.requestNonPersonalizedAds = 1;
      const s = document.createElement("script");
      s.async = true; s.crossOrigin = "anonymous"; s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(ads.pub);
      document.head.appendChild(s);
    }
    const stored = (k) => { try { return localStorage.getItem("earthdar." + k); } catch (e) { return null; } };
    const keep = (k, v) => { try { localStorage.setItem("earthdar." + k, v); } catch (e) { /* private mode */ } };

    mine.forEach((aside) => {
      const name = aside.getAttribute("data-slot"), corner = name === "map-corner";
      aside.hidden = false; aside.textContent = "";
      const bar = document.createElement("div"); bar.className = "ad-bar";
      const label = document.createElement("span"); label.textContent = "Ad"; bar.appendChild(label);
      const box = document.createElement("div"); box.className = "ad-box";
      aside.appendChild(bar); aside.appendChild(box);
      let requested = false;
      const blocked = () => aside.classList.contains("blocked");
      const wanted = () => !blocked() && !aside.classList.contains("collapsed");
      function request() {
        if (requested || !wanted()) return;
        requested = true;
        const ins = document.createElement("ins");
        ins.className = "adsbygoogle";
        ins.setAttribute("data-ad-client", ads.pub);
        ins.setAttribute("data-ad-slot", ads.slots[name]);
        ins.setAttribute("data-ad-format", corner ? "rectangle" : "auto");
        ins.setAttribute("data-full-width-responsive", corner ? "false" : "true");
        box.appendChild(ins);
        // an empty answer removes the whole slot; a filled one reveals it
        new MutationObserver(() => {
          const st = ins.getAttribute("data-ad-status");
          if (st === "filled") { aside.classList.remove("pending"); aside.classList.add("on"); }
          else if (st === "unfilled") { aside.hidden = true; }
        }).observe(ins, { attributes: true, attributeFilter: ["data-ad-status"] });
        loadScript();
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { aside.hidden = true; }
      }

      if (corner) {
        const stage = document.querySelector(".stage");
        if (stage && !stage.contains(aside)) stage.appendChild(aside);
        // collapsible; remembered; on a phone it starts collapsed and asks Google for nothing until it is opened
        const phone = window.matchMedia && window.matchMedia("(max-width: 640px)").matches;
        const was = stored("ad.map");
        const collapsed = was === null ? phone : was === "1";
        const btn = document.createElement("button"); btn.type = "button";
        const paint = () => {
          const c = aside.classList.contains("collapsed");
          btn.textContent = c ? "+" : "−"; btn.setAttribute("aria-expanded", String(!c)); btn.title = c ? "Show ad" : "Hide ad"; btn.setAttribute("aria-label", btn.title);
        };
        btn.addEventListener("click", () => { aside.classList.toggle("collapsed"); keep("ad.map", aside.classList.contains("collapsed") ? "1" : "0"); paint(); request(); });
        bar.appendChild(btn);
        if (collapsed) aside.classList.add("collapsed"); else aside.classList.add("pending");
        paint();
        // sit just under the map's own controls (zoom, globe/flat, locate), whatever their height
        const place = () => {
          const ctl = document.querySelector(".maplibregl-ctrl-top-right");
          if (ctl && stage) aside.style.top = Math.round(ctl.getBoundingClientRect().bottom - stage.getBoundingClientRect().top + 10) + "px";
        };
        place(); window.addEventListener("resize", place); setTimeout(place, 600); setTimeout(place, 2500);
        // hide while a layer whose data does not allow ads is on
        const bad = {}; (ads.block || []).forEach((id) => { if (page.defs && page.defs[id]) bad[page.defs[id].label] = 1; });
        const strip = document.getElementById("strip");
        if (strip && Object.keys(bad).length) {
          const check = () => {
            const hit = Array.prototype.some.call(strip.querySelectorAll('button[aria-pressed="true"]'), (b) => bad[b.textContent]);
            aside.classList.toggle("blocked", hit);
            if (!hit) request();
          };
          new MutationObserver(check).observe(strip, { childList: true, subtree: true, attributes: true });
          check();
        }
      } else aside.classList.add("pending");
      request();
    });
  }
})();
