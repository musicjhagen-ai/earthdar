/* Earthdar ticker: the thin live strip under the header of the home and hub pages. It lists the newest earthquakes of magnitude 4.5 and up, read
   straight from the U.S. Geological Survey's public feed (earthquake.usgs.gov, open to any page) by the visitor's browser: no request reaches our
   server, so the strip costs nothing however many people look at it. Each headline links to the earthquake map, zoomed on that quake, with
   "Latest ... ago" on the right. Nothing shows until the feed answers, and nothing breaks when it does not. The strip pauses on hover and focus,
   and does not move at all for visitors who ask for reduced motion (they get a plain row they can scroll). It looks again every 5 minutes while the
   page is in view (the USGS feed itself is cached for a minute).
   Red headlines (.hot): the newest one, everything of the last 24 hours, and the big ones whenever they happened (magnitude 6.5 or more). */
(function () {
  "use strict";
  const box = document.getElementById("ticker");
  if (!box || window.__edTicker) return; window.__edTicker = 1;
  const track = document.getElementById("tk-track"), upd = document.getElementById("tk-upd");
  const FEED = "https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/4.5_", MAX = 12, EVERY = 300000;
  const base = () => (window.t && window.t.base) || "";   // a translated page links to its own language's map
  let items = [];
  const ago = (ms) => {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    return s < 90 ? "just now" : s < 5400 ? Math.round(s / 60) + " min ago" : s < 129600 ? Math.round(s / 3600) + " h ago" : Math.round(s / 86400) + " d ago";
  };
  // "Latest" is its own span, so a phone can drop the word and keep the age
  const setUpd = () => {
    if (!items.length) return;
    upd.replaceChildren(); const w = document.createElement("span"); w.className = "tk-w"; w.textContent = "Latest ";
    upd.append(w, document.createTextNode(ago(items[0].t)));
    upd.title = "Newest earthquake: " + new Date(items[0].t).toLocaleString();
  };
  const parse = (d) => {
    const out = [];
    ((d && d.features) || []).forEach((f) => {
      const p = f.properties || {}, c = (f.geometry && f.geometry.coordinates) || [];
      if (typeof p.mag !== "number" || !p.time || typeof c[0] !== "number" || typeof c[1] !== "number") return;
      const place = String(p.place || "").trim() || "an unnamed area";
      out.push({ title: "M" + p.mag.toFixed(1) + " " + place, t: p.time, big: p.mag >= 6.5, lat: c[1], lon: c[0] });
    });
    return out.sort((a, b) => b.t - a.t).slice(0, MAX);
  };
  const get = (range) => fetch(FEED + range + ".geojson", { credentials: "omit", referrerPolicy: "no-referrer" }).then((r) => (r.ok ? r.json() : Promise.reject(new Error(r.status))));
  const frag = () => {
    const f = document.createDocumentFragment(), b = base();
    items.forEach((it, n) => {
      const a = document.createElement("a");
      a.href = b + "/earthquakes#view=5/" + it.lat.toFixed(2) + "/" + it.lon.toFixed(2); a.textContent = it.title;
      const t = document.createElement("span"); t.className = "tk-t"; t.textContent = ago(it.t);
      const i = document.createElement("span"); i.className = n === 0 || it.big || Date.now() - it.t < 864e5 ? "tk-i hot" : "tk-i"; i.appendChild(a); i.appendChild(t);
      f.appendChild(i);
    });
    return f;
  };
  const draw = () => {
    track.replaceChildren(frag());
    const copy = document.createElement("span"); copy.className = "tk-copy"; copy.setAttribute("aria-hidden", "true");
    copy.appendChild(frag()); copy.querySelectorAll("a").forEach((a) => a.setAttribute("tabindex", "-1"));
    track.appendChild(copy);   // a second copy so the loop has no gap
    setUpd();
    box.hidden = false;
    // a speed that does not depend on how many headlines there are: about 40 pixels a second
    requestAnimationFrame(() => { const w = track.scrollWidth / 2; if (w > 0) track.style.setProperty("--tk-s", Math.max(30, Math.round(w / 40)) + "s"); });
  };
  const load = () => get("day").then((d) => {
    const day = parse(d);
    return day.length >= 6 ? day : get("week").then(parse).catch(() => day);   // a quiet day: reach back over the week
  }).then((list) => {
    if (!list.length) return;   // no data: keep what is shown (or stay hidden)
    items = list; draw();
  }).catch(() => { /* the feed is down: the strip stays as it is, or hidden */ });
  load();
  setInterval(() => { if (document.visibilityState === "visible") load(); }, EVERY);
  setInterval(() => { if (items.length) { setUpd(); track.querySelectorAll(".tk-t").forEach((el, n) => { const it = items[n % items.length]; if (it) el.textContent = ago(it.t); }); } }, 60000);
})();
