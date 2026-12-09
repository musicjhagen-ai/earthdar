/* Earthdar ticker: the thin news strip under the header of the home and category pages. Reads the site's own Atom feed (/feeds/events.xml: the newest
   earthquake and storm pages) and scrolls the headlines, each a link to its page, with "Latest ... ago" on the right. Nothing shows until the feed
   answers, and nothing breaks when it does not. The strip pauses on hover and focus, and does not move at all for visitors who ask for reduced motion
   (they get a plain row they can scroll). One small request per page view; the feed is cached by the Worker.
   Red headlines (.hot): the newest one, everything of the last 24 hours, and the big events whenever they were: an earthquake of magnitude 6.5 or
   more (from the title) and a storm that reached major-hurricane winds, 111 mph or more (from the feed's summary line). */
(function () {
  "use strict";
  const box = document.getElementById("ticker");
  if (!box || window.__edTicker) return; window.__edTicker = 1;
  const track = document.getElementById("tk-track"), upd = document.getElementById("tk-upd");
  // "Latest" is its own span, so a phone can drop the word and keep the age
  const setUpd = (t) => { upd.replaceChildren(); const w = document.createElement("span"); w.className = "tk-w"; w.textContent = "Latest "; upd.append(w, document.createTextNode(ago(t))); };
  const ago = (ms) => {
    const s = Math.max(0, (Date.now() - ms) / 1000);
    return s < 90 ? "just now" : s < 5400 ? Math.round(s / 60) + " min ago" : s < 129600 ? Math.round(s / 3600) + " h ago" : Math.round(s / 86400) + " d ago";
  };
  fetch("/feeds/events.xml", { cache: "no-cache", credentials: "omit" }).then((r) => (r.ok ? r.text() : Promise.reject(new Error(r.status)))).then((txt) => {
    const doc = new DOMParser().parseFromString(txt, "application/xml");
    if (doc.querySelector("parsererror")) throw new Error("bad feed");
    const items = [];
    doc.querySelectorAll("entry").forEach((e) => {
      const title = (e.querySelector("title") || {}).textContent || "", link = e.querySelector("link[rel=alternate]") || e.querySelector("link");
      let href = link && link.getAttribute("href") || "";
      try { const u = new URL(href, location.origin); href = u.hostname === location.hostname || /(^|\.)earthdar\.com$/.test(u.hostname) ? u.pathname : ""; } catch (x) { href = ""; }
      const t = Date.parse((e.querySelector("published") || e.querySelector("updated") || {}).textContent || "");
      const mag = /^M(\d+(?:\.\d+)?)/.exec(title.trim()), mph = /(\d+)\s*mph/.exec((e.querySelector("summary") || {}).textContent || "");
      if (title && href && t) items.push({ title: title.trim(), href, t, big: !!((mag && Number(mag[1]) >= 6.5) || (mph && Number(mph[1]) >= 111)) });
    });
    items.sort((a, b) => b.t - a.t);
    const top = items.slice(0, 12);
    if (!top.length) return;
    const frag = () => {
      const f = document.createDocumentFragment();
      top.forEach((it, n) => {
        const a = document.createElement("a"); a.href = it.href; a.textContent = it.title;
        const t = document.createElement("span"); t.className = "tk-t"; t.textContent = ago(it.t);
        const i = document.createElement("span"); i.className = n === 0 || it.big || Date.now() - it.t < 864e5 ? "tk-i hot" : "tk-i"; i.appendChild(a); i.appendChild(t);
        f.appendChild(i);
      });
      return f;
    };
    track.appendChild(frag());
    const copy = document.createElement("span"); copy.className = "tk-copy"; copy.setAttribute("aria-hidden", "true");
    copy.appendChild(frag()); copy.querySelectorAll("a").forEach((a) => a.setAttribute("tabindex", "-1"));
    track.appendChild(copy);   // a second copy so the loop has no gap
    setUpd(top[0].t);
    upd.title = "Newest event page: " + new Date(top[0].t).toLocaleString();
    box.hidden = false;
    // a speed that does not depend on how many headlines there are: about 40 pixels a second
    requestAnimationFrame(() => { const w = track.scrollWidth / 2; if (w > 0) track.style.setProperty("--tk-s", Math.max(30, Math.round(w / 40)) + "s"); });
    setInterval(() => setUpd(top[0].t), 60000);
  }).catch(() => { /* no feed: the strip stays hidden */ });
})();
