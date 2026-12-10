// Overlap check (Joe, 2026-11-22: "Always check for text/element overlap ... never skip this step").
// Run the whole file in the browser (Claude: javascript_tool, pasting it, or `await (await fetch(URL)).text()` and eval) on every changed page, at
// ~1400 and 375 wide, with every state that matters open (menus, editors, dialogs, each tab, "Show more"). It returns a list of problems; an
// empty list means none were found:
//   overlap  two pieces of text (or controls) drawn over each other: a quarter or more of the smaller one is covered
//   spill    text wider than its own box, running out of it
//   wide     the page scrolls sideways
// It is a check, not a proof: it cannot see text inside a canvas or a picture, and an overlap that is on purpose (a badge on a corner) is
// reported too, so look at each one (and at a screenshot) before calling it fine.
(window.overlapCheck = () => {
  const W = document.documentElement.clientWidth;
  const visible = (e) =>
    e.checkVisibility ? e.checkVisibility({ checkOpacity: true, checkVisibilityCSS: true }) : getComputedStyle(e).visibility !== 'hidden';
  const name = (e) => {
    const t = (e.innerText || e.value || e.getAttribute('aria-label') || '').trim().replace(/\s+/g, ' ').slice(0, 50);
    const c = typeof e.className === 'string' && e.className.trim() ? '.' + e.className.trim().split(/\s+/).join('.') : '';
    return `${e.tagName.toLowerCase()}${c} "${t}"`;
  };
  // fixed and sticky layers sit over the page on purpose: what they cover is not a fault
  const layerOf = (e) => {
    for (let x = e; x && x !== document.body; x = x.parentElement) {
      const p = getComputedStyle(x).position;
      if (p === 'fixed' || p === 'sticky') return x;
    }
    return null;
  };
  const CONTROLS = new Set(['INPUT', 'BUTTON', 'SELECT', 'TEXTAREA']);
  // what of a box can be seen: cut by every box around it that hides its overflow (a table's hidden headings, a scrolling row)
  const clipOf = (e) => {
    let c = { left: -1e9, top: -1e9, right: 1e9, bottom: 1e9 };
    for (let x = e; x && x !== document.documentElement; x = x.parentElement) { // its own box too (a title cut with "...")
      const s = getComputedStyle(x);
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible' || s.clipPath !== 'none' || (s.clip && s.clip !== 'auto')) {
        const r = x.getBoundingClientRect();
        c = { left: Math.max(c.left, r.left), top: Math.max(c.top, r.top), right: Math.min(c.right, r.right), bottom: Math.min(c.bottom, r.bottom) };
      }
    }
    return c;
  };
  const cut = (r, c) => {
    const o = { left: Math.max(r.left, c.left), top: Math.max(r.top, c.top), right: Math.min(r.right, c.right), bottom: Math.min(r.bottom, c.bottom) };
    o.width = o.right - o.left; o.height = o.bottom - o.top;
    return o;
  };
  const items = [];
  for (const e of document.querySelectorAll('body *')) {
    if (e.closest('svg, script, style, noscript, template, .sr-only, .visually-hidden')) continue; // text for screen readers only is not drawn
    const textNodes = [...e.childNodes].filter((n) => n.nodeType === 3 && n.textContent.trim());
    if (!textNodes.length && !CONTROLS.has(e.tagName)) continue;
    if (!visible(e)) continue;
    let rects;
    if (CONTROLS.has(e.tagName)) rects = [e.getBoundingClientRect()];
    else {
      rects = [];
      for (const n of textNodes) {
        const rg = document.createRange();
        rg.selectNodeContents(n);
        rects.push(...[...rg.getClientRects()].filter((r) => r.width > 1 && r.height > 1));
      }
    }
    const c = clipOf(e);
    rects = rects.map((r) => cut(r, c)).filter((r) => r.width > 1 && r.height > 1);
    if (!rects.length) continue;
    items.push({ e, rects, layer: layerOf(e) });
  }
  const cover = (a, b) => {
    const ix = Math.min(a.right, b.right) - Math.max(a.left, b.left);
    const iy = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
    if (ix <= 0 || iy <= 0) return 0;
    return (ix * iy) / Math.min(a.width * a.height, b.width * b.height);
  };
  const out = [];
  for (let i = 0; i < items.length; i++) {
    for (let j = i + 1; j < items.length; j++) {
      const a = items[i], b = items[j];
      if (a.e.contains(b.e) || b.e.contains(a.e) || a.layer !== b.layer) continue;
      let worst = 0, at = null;
      for (const ra of a.rects) for (const rb of b.rects) { const c = cover(ra, rb); if (c > worst) { worst = c; at = ra; } }
      if (worst >= 0.25) out.push({ kind: 'overlap', a: name(a.e), b: name(b.e), covered: `${Math.round(worst * 100)}%`, at: [Math.round(at.left), Math.round(at.top + scrollY)] });
    }
  }
  for (const { e } of items) {
    if (CONTROLS.has(e.tagName)) continue;
    const s = getComputedStyle(e);
    if (s.overflowX === 'visible' && s.display !== 'inline' && e.clientWidth > 0 && e.scrollWidth > e.clientWidth + 2)
      out.push({ kind: 'spill', a: name(e), by: e.scrollWidth - e.clientWidth });
  }
  if (document.documentElement.scrollWidth > W + 1) out.push({ kind: 'wide', a: 'the page scrolls sideways', width: document.documentElement.scrollWidth, window: W });
  return out.slice(0, 40);
})();
