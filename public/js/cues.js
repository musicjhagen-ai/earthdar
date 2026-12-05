/* Scroll cues: a small triangle at either end of a sideways-scrolling row (the category menus, the radar time controls, the passes tabs) while
   more of the row is hidden that way; it fades out at the end of the scroll. Clicking a triangle scrolls the row most of a width.
   The triangles sit in the row's parent (made position:relative when it is static) so the row itself keeps its own layout. */
(function () {
  "use strict";
  if (window.__edCues) return; window.__edCues = 1;
  const SEL = ".bar .cats, .hero .cats, #bar .slot-ctl, .pp-tabs";
  const bgOf = (el) => {   // the first solid background behind the row, for the short fade under each triangle
    for (let x = el; x && x !== document.documentElement; x = x.parentElement) {
      const c = getComputedStyle(x).backgroundColor;
      if (c && c !== "transparent" && !/rgba\(.*,\s*0\)$/.test(c)) return c;
    }
    return getComputedStyle(document.body).backgroundColor;
  };
  const wire = (row) => {
    if (row.__cue) return; row.__cue = 1;
    const host = row.parentElement;
    if (getComputedStyle(host).position === "static") host.style.position = "relative";
    const mk = (side) => {
      const b = document.createElement("span");
      b.className = "cue cue-" + side; b.setAttribute("aria-hidden", "true");
      b.addEventListener("click", () => row.scrollBy({ left: (side === "l" ? -0.7 : 0.7) * row.clientWidth, behavior: "smooth" }));
      host.appendChild(b);
      return b;
    };
    const l = mk("l"), r = mk("r");
    const place = () => {
      const max = row.scrollWidth - row.clientWidth;
      // nothing to scroll (or the row is hidden): the triangles leave the layout, so an unseen one can never widen the page
      const need = max > 2 && !!row.offsetParent;
      l.style.display = r.style.display = need ? "" : "none";
      if (!need) return;
      const bg = bgOf(row);
      for (const b of [l, r]) {
        b.style.top = row.offsetTop + row.clientTop + "px"; b.style.height = row.clientHeight + "px"; b.style.setProperty("--cue-bg", bg);
      }
      // inside the row's border, so a framed row keeps its frame
      l.style.left = row.offsetLeft + row.clientLeft + "px";
      r.style.left = row.offsetLeft + row.clientLeft + row.clientWidth - r.offsetWidth + "px";
      l.classList.toggle("on", max > 2 && row.scrollLeft > 2);
      r.classList.toggle("on", max > 2 && row.scrollLeft < max - 2);
    };
    row.addEventListener("scroll", place, { passive: true });
    if (window.ResizeObserver) { const ro = new ResizeObserver(place); ro.observe(row); ro.observe(host); } else addEventListener("resize", place);
    place();
  };
  const scan = () => document.querySelectorAll(SEL).forEach(wire);
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", scan); else scan();
  addEventListener("load", scan);
  setTimeout(scan, 1500);   // rows a script fills in later (the radar time controls)
})();
