/* Earthdar ads: fills the page's <aside class="ad-slot" data-slot="..."> placeholders with Google AdSense units, when (and only when) the owner has switched
   ads on for this page. Loaded with defer. Without placeholders it does nothing at all, not even a request.
     landing page   landing-top, landing-bottom   a clean full-width slot between sections
     category page  category                      the same
     tool page      category                      (Moon Phase) a full-width slot between two sections
     map page       the map strip                 a banner in its own strip right under the map and its time bar, above the About tab, like WeatherBug (Joe, 2027-01-01): 728x90 from
                                                  800 px wide, 320x50 below that. The map is shortened by the strip, so the ad never covers the map or its controls. Only a phone held
                                                  sideways (under 430 px high) has no room for it: there the ad sits in the About sheet, after the article. The page's <aside data-slot="map-corner"> only says that the page takes a map ad;
                                                  the unit is the "map-strip" ID when the owner set one, otherwise the "map-corner" ID, shown at a fixed size.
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
    const id = (n) => (/^\d{6,20}$/.test((ads.slots || {})[n] || "") ? ads.slots[n] : "");
    const mine = asides.filter((a) => {
      const n = a.getAttribute("data-slot");
      return n !== "map-corner" && (!isMap || (page.tool && n === "category")) && !!id(n);
    });
    const wantsMapAd = asides.some((a) => a.getAttribute("data-slot") === "map-corner");
    const stripId = isMap && wantsMapAd && document.querySelector(".stage") ? id("map-strip") || id("map-corner") : "";
    if (stripId || mine.length) start(ads, mine, stripId);
  });

  function start(ads, mine, stripId) {
    const css = document.createElement("link"); css.rel = "stylesheet"; css.href = "/css/ads.css"; document.head.appendChild(css);
    let loaded = false, blocked = false; const onBlocked = [];   // an ad blocker or a VPN stops Google's script: no empty strip stays behind
    function loadScript() {
      if (loaded) return; loaded = true;
      const w = window; w.adsbygoogle = w.adsbygoogle || [];
      if (navigator.globalPrivacyControl === true) w.adsbygoogle.requestNonPersonalizedAds = 1;
      const s = document.createElement("script");
      s.async = true; s.crossOrigin = "anonymous"; s.src = "https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=" + encodeURIComponent(ads.pub);
      s.onerror = () => { blocked = true; onBlocked.forEach((f) => f()); };
      document.head.appendChild(s);
    }
    /* the map strip: its own box after the map (the map is shortened by its height through html.has-adstrip), a fixed-size unit, no collapse; it goes away when
       Google has no ad, and while a layer whose data does not allow ads is on */
    if (stripId) {
      const stage = document.querySelector(".stage"), root = document.documentElement;
      const wide = !!(window.matchMedia && window.matchMedia("(min-width: 800px) and (min-height: 600px)").matches);
      const aside = document.createElement("aside"); aside.className = "ad-slot"; aside.setAttribute("data-slot", "map-strip");
      const label = document.createElement("span"); label.className = "ad-tag"; label.textContent = "Ad"; aside.appendChild(label);
      const sheet = window.innerHeight < 430 ? document.getElementById("sheet") : null, art = sheet && sheet.querySelector(".about");   // in the sheet the ad is requested when the sheet opens
      if (sheet) { aside.classList.add("in-sheet"); if (art) art.insertAdjacentElement("afterend", aside); else sheet.querySelector(".sh-body").prepend(aside); } else stage.insertAdjacentElement("afterend", aside);
      const resize = () => { const fire = () => { try { const m = window.Earthdar && window.Earthdar.map; if (m && m.resize) m.resize(); else window.dispatchEvent(new Event("resize")); } catch (e) { /* old browser */ } }; requestAnimationFrame(fire); setTimeout(fire, 400); };   // the map sizes itself on a window resize
      const reserve = (yes) => { if (sheet) return; if (root.classList.contains("has-adstrip") === yes) return; root.classList.toggle("has-adstrip", yes); resize(); };
      let requested = false;
      const request = () => {
        if (requested) return; requested = true;
        const ins = document.createElement("ins");
        ins.className = "adsbygoogle"; ins.style.cssText = wide ? "display:inline-block;width:728px;height:90px" : "display:inline-block;width:320px;height:50px";
        ins.setAttribute("data-ad-client", ads.pub); ins.setAttribute("data-ad-slot", stripId);
        aside.appendChild(ins);
        new MutationObserver(() => {
          const st = ins.getAttribute("data-ad-status");
          if (st === "unfilled") { aside.hidden = true; reserve(false); }
          else if (st === "filled") aside.classList.add("on");
        }).observe(ins, { attributes: true, attributeFilter: ["data-ad-status"] });
        onBlocked.push(() => { aside.hidden = true; reserve(false); });
        loadScript();
        try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { aside.hidden = true; reserve(false); }
      };
      const bad = {}; (ads.block || []).forEach((id) => { if (page.defs && page.defs[id]) bad[page.defs[id].label] = 1; });
      const layers = document.getElementById("layers");
      const check = () => {
        const hit = !!layers && Object.keys(bad).length > 0 && Array.prototype.some.call(layers.querySelectorAll('button[aria-pressed="true"]'), (b) => bad[b.textContent]);
        aside.classList.toggle("blocked", hit); reserve(!hit && !aside.hidden);
        if (hit) return;
        if (sheet && !sheet.classList.contains("open")) window.addEventListener("earthdar:sheet", check, { once: true });
        else if (sheet || document.readyState === "complete") request(); else window.addEventListener("load", check, { once: true });   // the map and its data first, then the ad
      };
      if (layers && Object.keys(bad).length) new MutationObserver(check).observe(layers, { childList: true, subtree: true, attributes: true });
      reserve(true); check();
    }

    mine.forEach((aside) => {
      const name = aside.getAttribute("data-slot");
      aside.hidden = false; aside.textContent = "";
      const bar = document.createElement("div"); bar.className = "ad-bar";
      const label = document.createElement("span"); label.textContent = "Ad"; bar.appendChild(label);
      const box = document.createElement("div"); box.className = "ad-box";
      aside.appendChild(bar); aside.appendChild(box);
      let requested = false;
      function request() {
        if (requested) return;
        requested = true;
        const ins = document.createElement("ins");
        ins.className = "adsbygoogle";
        ins.setAttribute("data-ad-client", ads.pub);
        ins.setAttribute("data-ad-slot", ads.slots[name]);
        ins.style.display = "block";   // here, not only in ads.css: a cached Google script runs before that file is in, and a unit without a width gets no ad
        ins.setAttribute("data-ad-format", "auto");
        ins.setAttribute("data-full-width-responsive", "true");
        box.appendChild(ins);
        // an empty answer removes the whole slot; a filled one reveals it
        new MutationObserver(() => {
          const st = ins.getAttribute("data-ad-status");
          if (st === "filled") { aside.classList.remove("pending"); aside.classList.add("on"); }
          else if (st === "unfilled") { aside.hidden = true; }
        }).observe(ins, { attributes: true, attributeFilter: ["data-ad-status"] });
        // Google refuses a unit whose box has no width yet ("No slot size for availableWidth=0"): ask when the box has one
        onBlocked.push(() => { aside.hidden = true; }); if (blocked) { aside.hidden = true; return; }
        const go = () => { loadScript(); try { (window.adsbygoogle = window.adsbygoogle || []).push({}); } catch (e) { aside.hidden = true; } };
        if (box.clientWidth > 0 || !window.ResizeObserver) go();
        else { const ro = new ResizeObserver(() => { if (box.clientWidth > 0) { ro.disconnect(); go(); } }); ro.observe(box); }
      }

      aside.classList.add("pending");
      request();
    });
  }
})();
