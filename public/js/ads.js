/* Earthdar ads: fills the page's <aside class="ad-slot" data-slot="..."> placeholders with Google AdSense units, when (and only when) the owner has switched
   ads on for this page. Loaded with defer. Without placeholders it does nothing at all, not even a request.
     landing page   landing-top, landing-bottom   a clean full-width slot between sections
     category page  category                      the same
     tool page      category                      (Moon Phase) a full-width slot between two sections; tool pages with a sky stage use map-corner
     map page       map-corner                    a small square collapsible box at the bottom-left of the map above the bar (a tab at the top-left on a phone), never over the map's own controls
     map page       map-strip                     phones only (up to 640 px wide): a 320x50 banner in a fixed strip under the map and its bar, like Zoom Earth; the map is shortened by the strip,
                                                  so nothing is covered. It needs its own ad unit ID (Ads tab, "Map strip (phone)"); without one the phone keeps the corner tab.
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
      return (isMap ? n === "map-corner" || (page.tool && n === "category") : n !== "map-corner") &&/^\d{6,20}$/.test((ads.slots || {})[n] || "");
    });
    const phone = !!(window.matchMedia && window.matchMedia("(max-width: 640px)").matches);
    const strip = isMap && phone && /^\d{6,20}$/.test((ads.slots || {})["map-strip"] || "") && !!document.querySelector(".stage");
    if (strip || mine.length) start(ads, strip ? [] : mine, strip);
  });

  function start(ads, mine, strip) {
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

    /* the phone strip: its own box after the map (the map is shortened by its height through html.has-adstrip), a fixed 320x50 unit, no collapse; it goes away when
       Google has no ad, and while a layer whose data does not allow ads is on */
    if (strip) {
      const stage = document.querySelector(".stage"), root = document.documentElement;
      const aside = document.createElement("aside"); aside.className = "ad-slot"; aside.setAttribute("data-slot", "map-strip");
      const label = document.createElement("span"); label.className = "ad-tag"; label.textContent = "Ad"; aside.appendChild(label);
      stage.insertAdjacentElement("afterend", aside);
      const resize = () => { const fire = () => { try { const m = window.Earthdar && window.Earthdar.map; if (m && m.resize) m.resize(); else window.dispatchEvent(new Event("resize")); } catch (e) { /* old browser */ } }; requestAnimationFrame(fire); setTimeout(fire, 400); };   // the map sizes itself on a window resize
      const reserve = (yes) => { if (root.classList.contains("has-adstrip") === yes) return; root.classList.toggle("has-adstrip", yes); resize(); };
      let requested = false;
      const request = () => {
        if (requested) return; requested = true;
        const ins = document.createElement("ins");
        ins.className = "adsbygoogle"; ins.style.cssText = "display:inline-block;width:320px;height:50px";
        ins.setAttribute("data-ad-client", ads.pub); ins.setAttribute("data-ad-slot", ads.slots["map-strip"]);
        aside.appendChild(ins);
        new MutationObserver(() => {
          const st = ins.getAttribute("data-ad-status");
          if (st === "unfilled") { aside.hidden = true; reserve(false); }
          else if (st === "filled") aside.classList.add("on");
        }).observe(ins, { attributes: true, attributeFilter: ["data-ad-status"] });
        loadScript();
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { aside.hidden = true; reserve(false); }
      };
      const bad = {}; (ads.block || []).forEach((id) => { if (page.defs && page.defs[id]) bad[page.defs[id].label] = 1; });
      const layers = document.getElementById("layers");
      const check = () => {
        const hit = !!layers && Object.keys(bad).length > 0 && Array.prototype.some.call(layers.querySelectorAll('button[aria-pressed="true"]'), (b) => bad[b.textContent]);
        aside.classList.toggle("blocked", hit); reserve(!hit && !aside.hidden);
        if (!hit) request();
      };
      if (layers && Object.keys(bad).length) new MutationObserver(check).observe(layers, { childList: true, subtree: true, attributes: true });
      reserve(true); check();
      return;
    }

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
        // Google refuses a unit whose box has no width yet ("No slot size for availableWidth=0"): ask when the box has one
        const go = () => { loadScript(); try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { aside.hidden = true; } };
        if (box.clientWidth > 0 || !window.ResizeObserver) go();
        else { const ro = new ResizeObserver(() => { if (box.clientWidth > 0) { ro.disconnect(); go(); } }); ro.observe(box); }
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
        // hide while a layer whose data does not allow ads is on
        const bad = {}; (ads.block || []).forEach((id) => { if (page.defs && page.defs[id]) bad[page.defs[id].label] = 1; });
        const strip = document.getElementById("layers");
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
