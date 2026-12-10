/* DEV ONLY (never committed): fake /api/owner/* answers so the dashboard can be looked at without signing in. ?s=young (9 days, like the live site) or ?s=long (150 days) */
(function () {
  const H = 3600e3, long = /s=long/.test(location.search), real = window.fetch.bind(window);
  const nowH = Math.floor(Date.now() / H);
  let seed = 7; const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
  // per local day totals, then spread over hours with a daily curve
  const dayTotals = long ? Array.from({ length: 150 }, (_, i) => Math.round((40 + i * 9 + 60 * Math.sin(i / 9)) * ([0.8, 1.05, 1.1, 1.1, 1.05, 1, 0.85][i % 7]) * (0.9 + rnd() * 0.2))) : [10, 12, 35, 51, 85, 196, 319, 305, 330];
  const hoursBack = (dayTotals.length - 1) * 24 + new Date().getHours() + (long ? 0 : -22);
  const h0 = nowH - hoursBack, n = [], vis = [];
  for (let h = h0; h < nowH; h++) {
    const d = new Date(h * H), dayIdx = dayTotals.length - 1 - Math.round((new Date(nowH * H).setHours(0, 0, 0, 0) - new Date(h * H).setHours(0, 0, 0, 0)) / 86400e3);
    const curve = 0.6 + 0.8 * Math.sin((d.getHours() - 6) / 24 * Math.PI) ** 2, v = Math.max(0, Math.round((dayTotals[Math.max(0, dayIdx)] || 0) / 24 * curve * (0.7 + rnd() * 0.6)));
    vis.push(v); n.push(Math.round(v * (d.getTime() < Date.parse("2026-12-10T08:00:00Z") ? 6 + rnd() * 6 : 1.4 + rnd() * 0.5)));
  }
  const table = (keys, total) => { let left = total; return keys.map((k, i) => { const v = i === keys.length - 1 ? left : Math.round(left * 0.42); left -= v; return { k, n: Math.round(v * 1.7), v, s: 1 }; }); };
  const statsFor = (fromH, toH) => {
    let tv = 0, tn = 0; const hours = [];
    for (let h = Math.max(fromH, h0); h < Math.min(toH, nowH); h++) { const i = h - h0; tv += vis[i]; tn += n[i]; hours.push({ t: new Date(h * H).toISOString(), n: n[i], v: vis[i], s: 1 }); }
    const mk = (keys) => table(keys, tv);
    return { connected: true, clean: true, sampled: true, at: new Date().toISOString(), total: { n: tn, v: tv, s: 1 }, hours, prev: [], load: { p50: 987000, n: 100 }, loadPrev: null, errors: {},
      tables: { path: mk(["/", "/radar", "/hottest-place-on-earth", "/ja/radar", "/day-night", "/sunrise-sunset/san-francisco-california-united-states", "/earthquakes", "/hurricanes"]), country: mk(["US", "JP", "BR", "SA", "CA", "GB", "DE", "AU", "IN"]),
        referrer: mk(["", "www.google.com", "chatgpt.com", "search.yahoo.co.jp", "m.facebook.com", "duckduckgo.com"]), device: mk(["mobile", "desktop", "tablet"]), browser: mk(["ChromeMobile", "MobileSafari", "Chrome", "Edge", "Firefox", "ChromeDerivative"]), os: mk(["Android", "iOS", "Windows", "Linux", "MacOSX"]) } };
  };
  const gscDays = () => { const out = [], end = new Date(Date.now() - 2 * 86400e3 - 8 * H); const count = long ? 148 : 7; for (let i = count - 1; i >= 0; i--) { const d = new Date(end.getTime() - i * 86400e3).toISOString().slice(0, 10), c = Math.round((long ? 20 + (count - i) * 3 : [0, 1, 12, 11, 71, 105, 139][count - 1 - i]) * (long ? 0.8 + rnd() * 0.4 : 1)); out.push({ d, c, i: c * 70 + 100, ctr: 0.013, pos: 28 - (count - i) * (long ? 0.1 : 1.3) }); } return out; };
  const answers = (path, url) => {
    if (path === "session") return { state: "in", configured: true };
    if (path === "site") return { site: { v: 1, ads: { on: false, pub: "", slots: {}, pages: ["radar"] }, aff: {}, stats: { token: "", tag: "" } }, placements: ["landing-top", "landing-bottom", "category", "map-corner", "map-strip"], fallback: false,
      pages: [{ slug: "radar", title: "Weather Radar", cat: "weather", ads: true, blockedBy: [] }, { slug: "hottest-place-on-earth", title: "Hottest Place on Earth", cat: "weather", ads: true, blockedBy: [] }, { slug: "earthquakes", title: "Earthquakes", cat: "hazards", ads: true, blockedBy: [] }, { slug: "ships", title: "Ships", cat: "transport", ads: false, blockedBy: ["x"] }] };
    if (path === "history") return { connected: true, h0, n, vis, to: nowH, more: false, sampling: 1.06, clean: true, live: url.searchParams.has("country") || url.searchParams.has("path"), at: new Date().toISOString() };
    if (path === "minutes") { const res = /res=5/.test(location.search) ? 5 : 1, to = Math.floor(Date.now() / (res * 60e3)), s0 = to - 200 / res, vis = [], nn = []; let sd = 7; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
      for (let s = s0; s <= to; s++) { const v = Math.floor(rnd() * 3.2 * res * (0.7 + 0.5 * Math.sin(s / 9))); vis.push(v); nn.push(v + Math.floor(rnd() * 2 * v)); } return { connected: true, res, s0, n: nn, vis, to, at: new Date().toISOString() }; }
    if (path === "stats") return statsFor(Number(url.searchParams.get("fromH")), Number(url.searchParams.get("toH")));
    if (path === "search") { seed = 11; const r = url.searchParams.get("range") || "28d", n = { "7d": 7, "28d": 28, "3m": 90, "16m": 486 }[r], all = gscDays(), d = all.slice(-n), end = all[all.length - 1].d; const tc = d.reduce((a, x) => a + x.c, 0), ti = d.reduce((a, x) => a + x.i, 0); return { connected: true, site: "sc-domain:earthdar.com", range: r, from: new Date(Date.parse(end) - (n - 1) * 86400e3).toISOString().slice(0, 10), to: end, at: new Date().toISOString(), total: { c: tc, i: ti, ctr: tc / ti, pos: 21 }, prev: { c: 0, i: 0, ctr: 0, pos: null }, days: d, tables: { query: [{ k: "hottest place on earth right now", c: 12, i: 573, ctr: 0.02, pos: 7.6 }], page: [], country: [], device: [], ...(url.searchParams.get("pages") === "all" ? { allPages: ["/", "/radar", "/hottest-place-on-earth", "/earthquakes", "/hurricanes", "/day-night", "/sunrise-sunset/san-francisco-california-united-states", "/radar/tokyo", "/radar/london", "/radar/new-york", "/radar/paris", "/ships"].map((k, i) => ({ k: "https://earthdar.com" + k, c: Math.round(40 / (i + 1)), i: Math.round(2200 / (i + 1)), ctr: 0.02, pos: 4 + i * 2.5 })) } : {}) }, errors: {} }; }
    if (path === "usage") return { connected: true, limit: 100000, r2Limit: 10737418240, requests: 31250, errors: 2, r2: 2.1e9, r2Own: 1.9e9, buckets: [{ name: "earthdar-gfs", bytes: 1.9e9 }] };
    if (path === "jobs") return { jobs: [{ name: "Weather model", key: "latest.json", at: new Date(Date.now() - 2 * H).toISOString(), detail: "run 2026120900" }] };
    return { error: "Not found" };
  };
  window.fetch = (input, init) => {
    const u = new URL(typeof input === "string" ? input : input.url, location.href);
    if (!u.pathname.startsWith("/api/owner/")) return real(input, init);
    return Promise.resolve(new Response(JSON.stringify(answers(u.pathname.slice(11), u)), { status: 200, headers: { "content-type": "application/json" } }));
  };
})();
